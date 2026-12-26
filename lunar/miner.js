// Input, display and sound for the in-page MA-07 mission. Rust owns the run.
(function (L, T) {
  'use strict';
  const { min, max, hypot, sin, cos, PI } = Math;
  const clamp = (v, a, b) => min(b, max(a, v));
  const read = (ptr, size) => new Float64Array(L.api.memory.buffer, ptr, size);
  const clock = seconds => {
    const tenths = Math.floor(seconds * 10 + 1e-7);
    const digits = n => String(n).padStart(2, '0');
    return digits(Math.floor(tenths / 600)) + ':' + digits(Math.floor(tenths / 10) % 60) + '.' + tenths % 10;
  };
  const set = (node, value) => {
    if (node.textContent !== value) node.textContent = value;
  };
  function decode(ptr, lens) {
    if (!ptr) throw new Error('Invalid flight input');
    const row = read(ptr, L.rowSize).slice();
    return {
      row, lens, heading: row[3], speed: row[7], fuel: row[8], hull: row[9],
      elapsed: row[10], quota: row[11], cargo: row[12], broken: row[13],
      started: !!row[14], won: !!row[15], loss: row[16], heat: row[17],
      cooling: !!row[18], damage: row[19], pulse: row[20], tractor: !!row[21],
      braking: !!row[22], target: row[23], shots: row[27], jets: row.subarray(31,35),
      loose: row[35], nearest: row[36], picked: row[37]
    };
  }
  function radar(ctx, game) {
    const r = 144, scale = 1.72;
    const a = game.heading, cs = cos(a), sn = sin(a);
    ctx.clearRect(0, 0, 288, 288);
    ctx.save();
    ctx.translate(r,r);
    const circle = (x,y,r,col,fill) => {
      ctx.beginPath(); ctx.arc(x,y,r,0,2*PI);
      ctx.lineWidth=2;
      ctx.strokeStyle=col;
      if(fill) {ctx.fillStyle=fill;ctx.fill();}
      ctx.stroke();
    };
    circle(0,0,141,'#daeafe72','#020a17ba');
    ctx.clip();
    circle(0,0,46*scale,game.tractor?'#84f6ff':'#84f6ff4a',game.tractor?'#55e4ff22':null);
    ctx.beginPath();
    ctx.moveTo(-148*game.lens[0],-148);ctx.lineTo(0,0);ctx.lineTo(148*game.lens[0],-148);
    ctx.fillStyle='#c1e9ff13';ctx.fill();
    const data=game.row;
    let j=L.layout[0];
    for(let i=0;i<L.layout[1];i++,j+=10){
      if(!data[j+4])continue;
      const x=(data[j]*cs+data[j+2]*sn)*scale,y=(-data[j]*sn+data[j+2]*cs)*scale;
      circle(x,y,data[j+3]*scale,i===game.target?'#ffdc77':'#d0dbecaa',i===game.target?'#ffb536':'#374c64');
    }
    for(let i=0;i<L.layout[2];i++,j+=6){
      if(data[j+3]<=0)continue;
      const x=(data[j]*cs+data[j+2]*sn)*scale,y=(-data[j]*sn+data[j+2]*cs)*scale;
      circle(x,y,2.75,'#89fbff','#89fbff');
    }
    ctx.beginPath();ctx.moveTo(0,-15);ctx.lineTo(10,10);ctx.lineTo(0,6);ctx.lineTo(-10,10);
    ctx.fillStyle='white';ctx.fill();ctx.restore();
  }

  function miner(host, canvas, switchMode, schedule) {
    const get = s => host.querySelector(s);
    const touch = matchMedia('(any-pointer: coarse), (max-width: 720px)');
    const launch = get('#play-miner'), hud = get('#mining-hud'), sheet = get('.run-overlay');
    const stick = get('#flight-stick'), knob = get('#flight-stick i');
    const lock = get('#lock'), sight = get('#sight');
    const map = get('#radar').getContext('2d'), objective = get('#flight-objective');
    const pause = get('#pause-miner'), resume = get('#continue-miner'), sound = get('#game-sound');
    const held = new Set(), touches = new Map();
    const commands = [...hud.querySelectorAll('[data-held]')];
    const down = code => held.has(code) || [...touches.values()].includes(code);
    const keys = new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
      'Space','KeyR','KeyF','KeyX','KeyQ','KeyE','ShiftLeft','ShiftRight']);
    const offstage = [...document.querySelectorAll('.site-head, .skip, main > :not(#lunar), footer')];
    const inert = new Map();
    let game = null, level = 0, ended = false, controls = [0, 0];
    let steerId = null, aimId = null, origin, pointer = null, queued = false;
    let audio, soundOn = false, tally = 0;
    const open = () => !!game && sheet.hidden;
    const text = (s, v) => set(get(s), v);

    // Keep the camera and the Rust hit test on one projection, even in portrait.
    function frustum() {
      const aspect = host.clientWidth / max(1,host.clientHeight);
      const mobile = clamp((1.23-aspect)*1.4,0,1);
      const ty = max(.487,.398/aspect);
      const back = 13.65 - .8*mobile;
      return [ty*aspect,ty,back,ty*back*(.49-.14*mobile)];
    }

    // Short synthesized tones are opt-in. No soundtrack is started on page load.
    function tone(from, to, duration = .16, delay = 0, volume = .048, type = 'sine') {
      if (!soundOn || !audio || audio.state !== 'running') return;
      const oscillator = audio.createOscillator(), envelope = audio.createGain();
      const start = audio.currentTime + delay;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(from, start);
      oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
      envelope.gain.setValueAtTime(.0001, start);
      envelope.gain.exponentialRampToValueAtTime(volume, start + .014);
      envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
      oscillator.connect(envelope).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + .03);
    }
    sound.hidden = !window.AudioContext;
    sound.addEventListener('click', async () => {
      try {
        audio ||= new AudioContext();
        await audio.resume();
        soundOn = !soundOn;
        sound.setAttribute('aria-pressed', String(soundOn));
        if (soundOn) tone(620, 940);
      } catch { sound.hidden = true; }
      hud.focus({ preventScroll: true });
    });

    function clear() {
      held.clear(); touches.clear();
      steerId=aimId=null;
      controls=[0,0]; pointer=null; queued=false;
      knob.style.transform='';
    }
    function begin(sector) {
      clear(); level=sector; ended=false; tally=0;
      game=decode(L.api.miner_start(level),frustum());
      const bar=get('#flight-cargo');
      bar.hidden=!game.quota;
      if(game.quota)bar.setAttribute('aria-valuemax',game.quota);
      hud.querySelectorAll('.flight-sector').forEach(el => set(el, game.quota ? '/ 0' + (level + 1) : '/ Endless'));
      host.classList.add('mining');
      hud.hidden = false;
      sheet.hidden = true;
      for (const el of offstage) {
        if (!inert.has(el)) inert.set(el, el.inert);
        el.inert = true;
      }
      canvas.tabIndex = -1;
      hud.focus({ preventScroll: true });
      switchMode(true);
    }
    function exit() {
      if (!game) return;
      clear();
      game = null;
      host.classList.remove('mining');
      hud.hidden = sheet.hidden = true;
      for (const [el, value] of inert) el.inert = value;
      inert.clear();
      canvas.tabIndex = 0;
      switchMode(false);
      launch.focus({ preventScroll: true });
    }
    function overlay(complete) {
      if (!open()) return;
      ended=complete;
      clear();
      sheet.hidden=false;
      get('#reset-miner').hidden=!!game.loss;
      const last=level===2 && game.won;
      set(resume,game.loss?(game.quota?'Retry sector':'Fly again'):complete?(last?'Play endless':'Next sector'):'Resume');
      text('#loop-miner',!game.quota||last?'Play sector 1':'Play endless');
      text('#reset-miner',complete?'Retry':'Restart');
      text('#run-title',game.loss===1?'Hull breached':game.loss?'Out of fuel':complete?'Cargo full':'Paused');
      if(game.loss&&!game.quota){
        let best=game.cargo;
        try {
          const key='ma07.belt.endless';
          best=max(Number(localStorage.getItem(key))||0,best);
          localStorage.setItem(key,String(best));
        } catch { /* Keep the score in the result even if storage is blocked. */ }
        text('#run-result',game.cargo+' ore · '+game.broken+' asteroids · '+clock(game.elapsed)+' · Best haul '+best);
        tone(290,47,.61);
      }else if(game.loss){
        text('#run-result',game.cargo+' ore recovered. '+(game.loss===1?'Strafe past incoming rocks or break them before impact.':'Coast between burns and pull in loose ore with the tractor.'));
        tone(290,47,.61);
      } else if(complete){
        let best=0;
        try {
          const key='ma07.belt.v1.'+level;
          best=Number(localStorage.getItem(key))||0;
          if(!best||game.elapsed<best)localStorage.setItem(key,String(game.elapsed));
        } catch { /* Local storage is optional. */ }
        const result=best&&best>game.elapsed?'New best':game.cargo+' ore';
        text('#run-result',result+' · '+game.broken+' asteroids · '+clock(game.elapsed));
        [523,659,784,1046].forEach((n,i)=>tone(n,n,.39,.108*i));
      }else{
        text('#run-result','Aim and fire at an asteroid, or hold Fire for assisted targeting. Fly through the fragments or hold Tractor within 46 m. Brake to cancel drift.');
      }
      resume.focus({preventScroll:true});
    }
    function continueRun(){
      if(game.loss)begin(level);
      else if(ended)begin(level+1);
      else {sheet.hidden=true;hud.focus({preventScroll:true});switchMode(true);}
    }
    for(const button of commands){
      button.addEventListener('pointerdown', e=>{
        if(!open())return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        touches.set(e.pointerId,button.dataset.held);
        if(button.dataset.held==='Space'){queued=true;pointer=null;}
        schedule();
      });
      // Keyboard activation of an on-screen button gives a short control input.
      button.addEventListener('click', e=>{
        if(e.detail || !open())return;
        const code=button.dataset.held;
        touches.set(code,code);
        setTimeout(()=>touches.delete(code),code==='ShiftLeft'?2000:220);
        hud.focus({preventScroll:true});
      });
      for(const name of ['pointerup','pointercancel','lostpointercapture']){
        button.addEventListener(name,e=>touches.delete(e.pointerId));
      }
    }

    launch.addEventListener('click', () => begin(0));
    get('#exit-miner').addEventListener('click', exit);
    get('#back-miner').addEventListener('click', exit);
    get('#reset-miner').addEventListener('click', () => begin(level));
    get('#loop-miner').addEventListener('click', () => begin(level===3||game.won&&level===2?0:3));
    pause.addEventListener('click', () => overlay(false));
    resume.addEventListener('click', continueRun);
    const loseFocus = () => { if (open() && !game.won) overlay(false); };
    window.addEventListener('blur', loseFocus);
    document.addEventListener('visibilitychange', () => { if (document.hidden) loseFocus(); });
    document.addEventListener('keydown', e => {
      if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Tab') {
        const buttons = [...(open() ? hud : sheet).querySelectorAll('button')].filter(el => el.offsetWidth);
        const i = buttons.indexOf(document.activeElement);
        e.preventDefault();
        buttons[(i + (e.shiftKey ? (i < 0 ? 0 : -1) : 1) + buttons.length) % buttons.length].focus();
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (e.repeat) return;
        if (open()) overlay(false);
        else if (ended) exit();
        else continueRun();
        return;
      }
      if (!open() || !keys.has(e.code)) return;
      if(e.code==='Space' && e.target.tagName==='BUTTON' && !e.target.dataset.held)return;
      e.preventDefault();
      if(e.code==='Space'&&!e.repeat){queued=true;pointer=null;}
      held.add(e.code);schedule();
    });
    document.addEventListener('keyup',e=>held.delete(e.code));
    function steer(e) {
      if (steerId !== e.pointerId) return;
      const dx = e.clientX - origin.x, dz = e.clientY - origin.y;
      const scale = max(hypot(dx, dz), origin.r);
      controls = [dx / scale, dz / scale];
      knob.style.transform = 'translate(' + controls[0] * origin.r + 'px,' + controls[1] * origin.r + 'px)';
    }
    stick.addEventListener('pointerdown', e => {
      if (!open() || steerId !== null) return;
      e.preventDefault();
      const b = stick.getBoundingClientRect();
      origin = { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width * .326 };
      steerId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      steer(e);
    });
    stick.addEventListener('pointermove', steer);
    for (const name of ['pointerup','pointercancel','lostpointercapture']) {
      stick.addEventListener(name,e=>{
        if(e.pointerId!==steerId)return;
        steerId=null; controls=[0,0]; knob.style.transform='';
      });
      canvas.addEventListener(name,e=>{
        if(e.pointerId!==aimId)return;
        aimId=null;
        if(name==='pointercancel')queued=false;
        if(e.pointerType!=='mouse'&&!queued)pointer=null;
      });
    }
    function aimAt(e) {
      const b=canvas.getBoundingClientRect();
      pointer=[clamp(2*(e.clientX-b.left)/b.width-1,-1,1),clamp(1-2*(e.clientY-b.top)/b.height,-1,1)];
    }
    canvas.addEventListener('pointerdown',e=>{
      if(!open()||e.button!==0||aimId!==null)return;
      e.preventDefault();
      aimId=e.pointerId;
      hud.focus({preventScroll:true});
      canvas.setPointerCapture(aimId);
      aimAt(e); queued=true; schedule();
    });
    canvas.addEventListener('pointermove',e=>{
      if(open()&&(aimId===e.pointerId||(aimId===null&&e.pointerType==='mouse')))aimAt(e);
    });
    canvas.addEventListener('pointerleave',()=>{if(aimId===null&&!queued)pointer=null;});

    function tick(dt) {
      if(!open())return game;
      const sign=(a,b)=>Number(down(a))-Number(down(b));
      const x=sign('KeyD','KeyA')+controls[0];
      const forward=sign('KeyW','KeyS')+sign('ArrowUp','ArrowDown')-controls[1];
      const up=sign('KeyR','KeyF');
      const yaw=sign('KeyE','KeyQ')+sign('ArrowRight','ArrowLeft');
      const assisted=down('Space');
      const cursor=assisted?null:pointer;
      const flags=(queued||aimId!==null||assisted?1:0) | (down('KeyX')?2:0) |
        (down('ShiftLeft')||down('ShiftRight')?4:0) | (cursor?8:0);
      const before=game,lens=frustum();
      game=decode(L.api.miner_update(dt,x,forward,up,yaw,flags,...(cursor||[0,0]),...lens),lens);
      if(game.shots!==before.shots) {
        queued=false;
        tone(1160,102,.136,0,.037,'triangle');
      }
      if(game.cooling)queued=false;
      if(game.broken!==before.broken) {
        tone(139,30,.39,0,.084,'sawtooth');
        tone(283,43,.24,.06,.036);
      }
      if(game.hull<before.hull)tone(92,29,.44,0,.09,'square');
      if(game.cargo!==before.cargo) {
        tally=(before.picked>0?tally:0)+game.cargo-before.cargo;
        tone(612+game.cargo%28*21,1100+game.cargo%28*21,.16);
      }
      if(game.won||game.loss)overlay(true);
      return game;
    }

    function display(view,width,height){
      radar(map,game);
      set(objective,game.quota?'Collect '+game.quota+' ore':game.cargo+' ore');
      text('#ore-count',game.quota?game.cargo+'/'+game.quota:game.broken+' broken');
      text('.flight-clock',clock(game.elapsed));
      if(game.quota){
        get('#flight-cargo').setAttribute('aria-valuenow',game.cargo);
        get('#flight-cargo i').style.transform='scaleX('+game.cargo/game.quota+')';
      }
      text('#ground-speed',game.speed.toFixed(1)+' m/s');
      text('#fuel-left',Math.ceil(game.fuel*100)+'% fuel');
      get('#hull').setAttribute('aria-label','Hull '+game.hull+' of 4');
      [...get('#hull').children].forEach((el,i)=>el.classList.toggle('lost',i>=game.hull));
      get('#damage').style.opacity=clamp((game.damage-.94)*1.54,0,1);
      get('.heat i').style.transform='scaleX('+game.heat+')';
      get('.heat').classList.toggle('hot',game.cooling);
      text('.heat span',game.cooling?'Cooling':'Heat');
      for(const el of commands)el.classList.toggle('burn',down(el.dataset.held) ||
        (el.id==='tractor' && game.tractor) || (el.id==='extract'&&game.pulse>.08));
      const cursor=down('Space')?null:pointer, hit=game.target>=0;
      lock.hidden=!hit;
      let px=.5,py=.5;
      if(hit){
        const i=L.layout[0]+10*game.target,r=game.row;
        const target=new T.Vector3().fromArray(r,i);
        const meters=target.length(), pos=target.project(view);
        px=(1+pos.x)*.5; py=(1-pos.y)*.5;
        const distance=r[i]*sin(game.heading)-r[i+2]*cos(game.heading)+game.lens[2];
        const size=clamp(height*r[i+3]*1.28/(distance*game.lens[1]),48,width*.55);
        lock.style.width=lock.style.height=size+'px';
        lock.style.left=px*width+'px';lock.style.top=py*height+'px';
        lock.querySelector('i').style.setProperty('--hp',100*r[i+4]/r[i+5]+'%');
        set(lock.querySelector('span'),Math.round(meters)+' m');
        lock.classList.toggle('tag-below',py*height<size/2+47);
        lock.classList.toggle('hit',r[i+7]>.082);
      }
      sight.style.left=(cursor?(cursor[0]+1)*.5:px)*width+'px';
      sight.style.top=(cursor?(1-cursor[1])*.5:py)*height+'px';
      sight.classList.toggle('on-target',hit);
      const pickup=get('#pickup');
      pickup.hidden=!game.picked;
      if(game.picked)set(pickup,'+'+tally+' ore');
      const close=game.nearest<46;
      const tip=game.damage>1.02?'Impact · Hull damaged':game.cooling?'Laser cooling':
        game.braking?'Braking':game.tractor&&close?'Collecting ore':
        game.loose&&close?(touch.matches?'Fly through ore or hold Tractor':'Fly through ore or hold Shift'):
        game.loose?'Ore '+Math.ceil(game.nearest)+' m away · Close to 46 m':
        !game.started?(touch.matches?'Tap a rock or hold Fire':'Click to shoot · Space to auto-aim'):
        game.tractor?'Tractor active · 46 m':game.target<0&&!cursor?'Turn to find a target':'';
      text('#miner-tip',tip);
    }
    return {tick,display,exit,open,get active(){return !!game;}};
  }
  L.miner=miner;
})(window.Lunar,window.Cell3D);
