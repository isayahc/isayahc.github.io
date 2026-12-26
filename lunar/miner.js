// Input, display and sound for the in-page MA-07 mission. Rust owns the run.
(function (L, T) {
  'use strict';
  const { min, max, hypot, PI } = Math;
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
    const attitude=identity.clone().fromArray(row,40);
    return {
      row, lens, attitude, inverse:attitude.clone().invert(), optics:lens[2]===0, range:row[50], speed: row[7], fuel: row[8], hull: row[9],
      elapsed: row[10], manualTime: row[55], preview: 0, quota: row[11], cargo: row[12], broken: row[13],
      started: !!row[14], won: !!row[15], loss: row[16], heat: row[17],
      cooling: !!row[18], damage: row[19], pulse: row[20], tractor: !!row[21],
      braking: !!row[22], target: row[23], shots: row[27], jets: row.subarray(31,35),
      loose: row[35], nearest: row[36], picked: row[37]
    };
  }
  // Project everything into the drone's axes, including during an inverted pass.
  // Vertical stems indicate how far each rock sits off the flight plane.
  const relative = T && new T.Vector3();
  const identity = T && new T.Object3D().quaternion.clone();
  function radar(ctx, game) {
    const scale = 1.45, r = 144;
    ctx.clearRect(0,0,288,288);
    ctx.save();
    ctx.translate(r,r);
    function circle(x,y,r,col,fill) {
      ctx.beginPath();
      ctx.arc(x,y,r,0,2*PI);
      ctx.lineWidth=2;
      ctx.strokeStyle=col;
      if(fill) { ctx.fillStyle=fill; ctx.fill(); }
      ctx.stroke();
    }
    circle(0,0,141,'#daeafe72','#020a17ba');
    ctx.clip();
    circle(0,0,72,'#d2ecff21');
    circle(0,0,game.range*scale,game.tractor?'#84f6ff':'#84f6ff6a',game.tractor?'#55e4ff22':null);
    ctx.beginPath();
    ctx.moveTo(-148*game.lens[0],-148);
    ctx.lineTo(0,0);ctx.lineTo(148*game.lens[0],-148);
    ctx.fillStyle='#c1e9ff13';ctx.fill();
    const data=game.row;
    function plot(j,size,color,fill,ore) {
      const p=relative.fromArray(data,j).applyQuaternion(game.inverse);
      if(p.lengthSq()>10000)return;
      const x=p.x*scale,y=p.z*scale,tip=y-p.y*.46;
      if(Math.abs(p.y)>6) {
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,tip);
        ctx.strokeStyle=ore?'#89fbff9a':'#909eb955';ctx.lineWidth=1.75;ctx.stroke();
      }
      circle(x,tip,size,color,fill);
    }
    let j=L.layout[0];
    for(let i=0;i<L.layout[1];i++,j+=10){
      if(!data[j+4])continue;
      plot(j,data[j+3]*.99,i===game.target?'#ffdc77':'#aabad5aa',
        i===game.target?'#ffb536':'#374c64',false);
    }
    for(let i=0;i<L.layout[2];i++,j+=6) {
      if(data[j+3]>0)plot(j,3.4,'#bfffff','#55f5ff',true);
    }
    const home=relative.fromArray(data).negate().applyQuaternion(game.inverse);
    if (home.length()>8) {
      const k=min(scale,128/max(.1,hypot(home.x,home.z)));
      ctx.strokeStyle='#fff';ctx.lineWidth=3;
      ctx.strokeRect(home.x*k-5,home.z*k-5,10,10);
    }
    if(game.speed>.25) {
      const k=min(4.8,120/game.speed);
      ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(data[47]*k,-data[49]*k);
      ctx.strokeStyle='#7dfce5';ctx.lineWidth=3;ctx.stroke();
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
    let steerId = null, origin, pointer = null, queued = false;
    let audio, soundOn = false, tally = 0;
    const open = () => !!game && sheet.hidden;
    const text = (s, v) => set(get(s), v);

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const automatic = get('#idle-auto');
    const demoLens = [.8,.5,13.6,3.2,0];
    let demo = null, idle = 0, watching = false, transition = 0;
    automatic.checked = !reduced.matches;
    reduced.addEventListener('change', () => { if(reduced.matches) automatic.checked=false; });
    function showcase(dt) {
      if(!demo)demo=decode(L.api.miner_showcase(),demoLens);
      else if(dt>0)demo=decode(L.api.miner_roam(dt),demoLens);
      return demo;
    }
    function blendCamera(amount) {
      transition=reduced.matches ? Number(watching) : clamp(amount,0,1);
      game.preview=transition*transition*(3-2*transition);
      hud.classList.toggle('switching',!watching && transition>.025);
    }

    // Menu and camera interactions count as activity even without a burn.
    hud.addEventListener('pointerdown',()=>{idle=0;},true);
    const locked = () => document.pointerLockElement === canvas;
    const viewButton = get('#view-miner');
    const pointerButton = get('#look-miner');
    let optics=false, mouseMode=true, mouseFire=false, mouseTractor=false;
    let turn=[0,0], drag=null, aimShot=null, zoom=0, sway=0, bob=0;
    const screenLook = () => !touch.matches && typeof canvas.requestPointerLock==='function';
    function selectView() {
      optics=!optics;
      const label=optics?'Chase camera (V)':'Nose camera (V)';
      viewButton.title=label;
      viewButton.setAttribute('aria-label',label);
      viewButton.setAttribute('aria-pressed',String(optics));
      hud.focus({preventScroll:true});
      schedule();
    }
    function syncMouse(){
      hud.classList.toggle('mouse-flight',locked());
      pointerButton.hidden=!screenLook();
      text('#input-label',locked()?'Mouse to steer':'Drag to steer');
      if(!locked()) mouseFire=mouseTractor=false;
    }
    function capture() {
      if(!open()||!screenLook()||!mouseMode||locked())return;
      try {
        canvas.requestPointerLock()?.catch(syncMouse);
      } catch {syncMouse();}
    }
    function release() {
      if(locked())document.exitPointerLock();
    }
    function toggleMouse(){
      mouseMode=!locked();
      if(mouseMode)capture();
      else release();
    }
    function turnBy(dx,dy,scale) {
      turn[0]+=dx*scale;
      turn[1]-=dy*scale;
      schedule();
    }
    viewButton.addEventListener('click',selectView);
    pointerButton.addEventListener('click',toggleMouse);
    document.addEventListener('pointerlockchange',()=>{
      const was=hud.classList.contains('mouse-flight');
      if((!open()||watching)&&locked()){release();return;}
      pointer=null;
      syncMouse();
      if(was&&!watching&&!locked()&&mouseMode&&open())overlay(false);
    });
    document.addEventListener('pointerlockerror',syncMouse);
    document.addEventListener('mousemove',e=>{
      if(!open()||watching||!locked())return;
      // A pointer lock warp can report the distance back to a viewport edge.
      // Reject single warp events, never the sum of a real sweeping turn.
      if(Math.abs(e.movementX) > innerWidth*.48 || Math.abs(e.movementY) > innerHeight*.48)return;
      turnBy(e.movementX,e.movementY,.0033);
    });
    canvas.addEventListener('contextmenu',e=>{if(open())e.preventDefault();});

    // Camera position follows the side-slip, with exactly the same origin and
    // screen projection passed to the Rust ray test. The nose view has no lag.
    function frustum(dt=0) {
      const aspect = host.clientWidth / max(1,host.clientHeight);
      const mobile = clamp((1.23-aspect)*1.4,0,1);
      const ease=1-Math.exp(-9*dt);
      const data=game?.row;
      if(data){
        zoom+=(min(game.speed/25,1)-zoom)*ease;
        sway+=(clamp(-data[47]*.108+data[44]*.48,-2.15,2.15)-sway)*ease;
        bob+=(clamp(-data[48]*.071+data[45]*.27,-1.17,1.17)-bob)*ease;
      }
      const ty=max(.50,.406/aspect)*(1+.14*zoom)*(optics?1.14:1);
      if(optics)return [ty*aspect,ty,0,0,0];
      const back=13.6-.84*mobile+1.65*zoom;
      return [ty*aspect,ty,back,ty*back*(.47-.134*mobile)+bob, sway];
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
      steerId=null; drag=aimShot=null; mouseFire=mouseTractor=false; turn=[0,0];
      controls=[0,0]; pointer=null; queued=false;
      knob.style.transform='';
    }
    function begin(sector,join=false) {
      clear(); level=sector; ended=false; tally=0; zoom=sway=bob=0;
      const taking = join && !!demo;
      game=decode(taking ? L.api.miner_handoff() : L.api.miner_start(level),frustum());
      demo=null;
      idle=0;
      watching=false;
      hud.classList.remove('watching');
      blendCamera(taking ? 1 : 0);
      const bar=get('#flight-cargo');
      bar.hidden=!game.quota;
      if(game.quota)bar.setAttribute('aria-valuemax',game.quota);
      hud.querySelectorAll('.flight-sector').forEach(el => set(el, game.quota ? '/ 0' + (level + 1) : '/ Free flight'));
      host.classList.add('mining');
      hud.hidden = false;
      sheet.hidden = true;
      for (const el of offstage) {
        if (!inert.has(el)) inert.set(el, el.inert);
        el.inert = true;
      }
      canvas.tabIndex = -1;
      hud.focus({ preventScroll: true });
      syncMouse();
      switchMode(true);
    }
    function exit() {
      if (!game) return;
      clear();
      demo=!game.quota && !game.loss ? decode(L.api.miner_roam(0),demoLens) : null;
      watching=false;
      hud.classList.remove('watching','switching');
      game = null;
      release();
      host.classList.remove('mining');
      hud.hidden = sheet.hidden = true;
      for (const [el, value] of inert) el.inert = value;
      inert.clear();
      canvas.tabIndex = 0;
      switchMode(false);
      const button = host.classList.contains('full') ? get('#full-pilot') : launch;
      button.focus({ preventScroll: true });
    }
    function watch() {
      if(!game || game.quota || game.loss || watching)return;
      const paused=!sheet.hidden;
      clear();
      idle=0;
      watching=true;
      mouseMode=false;
      if(optics)selectView();
      release();
      sheet.hidden=true;
      hud.classList.add('watching');
      hud.focus({preventScroll:true});
      if(paused)switchMode(true);
      schedule();
    }
    function takeControl(lockMouse=false) {
      if(!watching)return;
      watching=false;
      idle=0;
      game=decode(L.api.miner_handoff(),frustum());
      blendCamera(transition);
      hud.classList.remove('watching');
      hud.focus({preventScroll:true});
      mouseMode=lockMouse && screenLook();
      if(mouseMode)capture();
      schedule();
    }
    function overlay(complete) {
      if (!open()) return;
      takeControl();
      get('#watch-options').hidden=complete||!!game.quota;
      ended=complete;
      clear();
      sheet.hidden=false;
      release();
      get('#reset-miner').hidden=!!game.loss;
      const last=level===2 && game.won;
      set(resume,game.loss?(game.quota?'Retry sector':'Fly again'):complete?(last?'Free flight':'Next sector'):'Resume');
      text('#loop-miner',!game.quota||last?'Play sector 1':'Free flight');
      text('#reset-miner',complete?'Retry':'Restart');
      text('#run-title',game.loss===1?'Hull breached':game.loss?'Out of fuel':complete?'Cargo full':'Paused');
      if(game.loss&&!game.quota){
        let best=game.cargo;
        try {
          const key='ma07.free.endless';
          best=max(Number(localStorage.getItem(key))||0,best);
          localStorage.setItem(key,String(best));
        } catch { /* Keep the score in the result even if storage is blocked. */ }
        text('#run-result',game.cargo+' ore · '+game.broken+' asteroids · '+clock(game.manualTime)+' · Best haul '+best);
        tone(290,47,.61);
      }else if(game.loss){
        text('#run-result',game.cargo+' ore recovered. '+(game.loss===1?'Strafe past incoming rocks or break them before impact.':'Coast between burns and pull in loose ore with the tractor.'));
        tone(290,47,.61);
      } else if(complete){
        let best=0;
        try {
          const key='ma07.free.v1.'+level;
          best=Number(localStorage.getItem(key))||0;
          if(!best||game.elapsed<best)localStorage.setItem(key,String(game.elapsed));
        } catch { /* Local storage is optional. */ }
        const result=best&&best>game.elapsed?'New best':game.cargo+' ore';
        text('#run-result',result+' · '+game.broken+' asteroids · '+clock(game.manualTime));
        [523,659,784,1046].forEach((n,i)=>tone(n,n,.39,.108*i));
      }else{
        text('#run-result',touch.matches
          ? 'Drag the sky to turn. Fly with the stick. Tap a rock or hold Fire. Get within 16 m and hold Tractor. Brake stops your drift.'
          : 'Steer with the mouse or arrow keys. Use WASD for thrust, Q/E to roll, R/F to rise or descend, and X to brake. Shoot with Space. Hold Shift within 16 m of ore. V switches cameras. M toggles mouse control.');
      }
      resume.focus({preventScroll:true});
    }
    function continueRun(){
      idle=0;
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
        if(button.dataset.held==='Space'){queued=true;aimShot=pointer=null;}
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

    function launchFlight(e) {
      mouseMode=screenLook();
      optics=false;
      viewButton.title='Nose camera (V)';
      viewButton.setAttribute('aria-label',viewButton.title);
      viewButton.setAttribute('aria-pressed','false');
      begin(3,true);
      if(e.isTrusted && e.detail)capture();
    }
    launch.addEventListener('click',launchFlight);
    get('#full-pilot').addEventListener('click',launchFlight);
    get('#take-miner').addEventListener('click',e=>takeControl(e.isTrusted && e.detail));
    get('#watch-miner').addEventListener('click',watch);
    get('#leave-watch').addEventListener('click',exit);
    get('#exit-miner').addEventListener('click', exit);
    get('#back-miner').addEventListener('click', exit);
    get('#reset-miner').addEventListener('click', () => {begin(level);capture();});
    get('#loop-miner').addEventListener('click', () => {begin(level===3||game.won&&level===2?0:3);capture();});
    pause.addEventListener('click', () => overlay(false));
    resume.addEventListener('click', () => {continueRun();capture();});
    const loseFocus = () => { if (open() && !watching && !game.won) overlay(false); };
    window.addEventListener('blur', loseFocus);
    document.addEventListener('visibilitychange', () => { if (document.hidden) loseFocus(); });
    document.addEventListener('keydown', e => {
      if (!game || e.altKey || e.ctrlKey || e.metaKey) return;
      if(open() && e.code==='KeyT' && !game.quota) {
        e.preventDefault();
        if(!e.repeat){
          if(watching)takeControl(true);
          else watch();
        }
        return;
      }
      if(open() && (keys.has(e.code)||['KeyM','KeyV'].includes(e.code))) {
        if(e.code==='Space' && e.target.tagName==='BUTTON' && !e.target.dataset.held)return;
        takeControl();
        idle=0;
      }
      if(open()&&['KeyM','KeyV','KeyG'].includes(e.code)) {
        e.preventDefault();
        if(e.repeat)return;
        if(e.code==='KeyV')selectView();
        else if(e.code==='KeyG')get('#game-full').click();
        else toggleMouse();
        return;
      }
      if (e.key === 'Tab') {
        if(locked()){mouseMode=false;release();}
        const buttons = [...(open() ? hud : sheet).querySelectorAll('button,input')].filter(el => el.offsetWidth);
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
        else {continueRun();if(e.code==='KeyP')capture();}
        return;
      }
      if (!open() || !keys.has(e.code)) return;
      if(e.code==='Space' && e.target.tagName==='BUTTON' && !e.target.dataset.held)return;
      e.preventDefault();
      if(e.code==='Space'&&!e.repeat){queued=true;aimShot=pointer=null;}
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
        if(drag?.id!==e.pointerId)return;
        if(name==='pointerup'&&!drag.steering&&!drag.fired&&open()){
          aimShot=drag.sight;
          queued=true;
        }
        drag=null;
        if(e.pointerType!=='mouse')pointer=null;
        schedule();
      });
    }
    function screenPoint(e){
      const b=canvas.getBoundingClientRect();
      return [clamp(2*(e.clientX-b.left)/b.width-1,-1,1),clamp(1-2*(e.clientY-b.top)/b.height,-1,1)];
    }
    // A tap to leave the tracking camera should never discharge the cutter.
    canvas.addEventListener('pointerdown',e=>{
      if(!watching || !open() || e.button!==0)return;
      e.preventDefault();
      e.stopImmediatePropagation();
      takeControl(e.pointerType==='mouse');
    },true);
    // Use mouse events for locked control. Some browsers omit PointerEvents under lock.
    canvas.addEventListener('mousedown',e=>{
      if(!open())return;
      if(e.button===2)mouseTractor=true;
      if(locked()&&e.button===0){mouseFire=true;queued=true;aimShot=null;}
      schedule();
    });
    document.addEventListener('mouseup',e=>{
      if(e.button===0)mouseFire=false;
      if(e.button===2)mouseTractor=false;
    });
    canvas.addEventListener('pointerdown',e=>{
      if(!open()||locked()||e.button!==0||drag)return;
      hud.focus({preventScroll:true});
      canvas.setPointerCapture(e.pointerId);
      pointer=screenPoint(e);
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,sight:pointer,held:0,steering:false,fired:false};
      schedule();
    });
    canvas.addEventListener('pointermove',e=>{
      if(!open()||locked()||watching)return;
      if(e.movementX||e.movementY)idle=0;
      if(!drag){
        if(e.pointerType==='mouse')pointer=screenPoint(e);
        return;
      }
      if(e.pointerId!==drag.id)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.steering&&hypot(dx,dy)<5)return;
      drag.steering=true;pointer=null;
      turnBy(dx,dy,clamp(3.5/min(host.clientWidth,host.clientHeight),.004,.009));
      drag.x=e.clientX;drag.y=e.clientY;
    });
    canvas.addEventListener('pointerleave',()=>{if(!drag)pointer=null;});

    function tick(dt) {
      if(!open())return game;
      if(!watching) {
        const active=held.size || touches.size || drag || steerId!==null || queued ||
          mouseFire || mouseTractor || turn[0] || turn[1];
        idle=active ? 0 : idle+dt;
        if(!game.quota && automatic.checked && idle>=24)watch();
      }
      if(watching) {
        game=decode(L.api.miner_roam(dt),frustum(dt));
        blendCamera(transition+dt/1.2);
        return game;
      }
      const sign=(a,b)=>Number(down(a))-Number(down(b));
      const x=sign('KeyD','KeyA')+controls[0];
      const forward=sign('KeyW','KeyS')-controls[1];
      const up=sign('KeyR','KeyF');
      const yaw=sign('ArrowRight','ArrowLeft');
      const pitch=sign('ArrowUp','ArrowDown');
      const roll=sign('KeyE','KeyQ');
      if(drag)drag.held+=dt;
      const pressed=drag&&!drag.steering&&drag.held>.16;
      const direct=down('Space')||mouseFire;
      const cursor=locked()||direct?null:(aimShot||pointer);
      const flags=(queued||pressed||direct?1:0) | (down('KeyX')?2:0) |
        (down('ShiftLeft')||down('ShiftRight')||mouseTractor?4:0) | (cursor?8:0);
      const before=game,lens=frustum(dt);
      const [tx,ty,back,rise,side]=lens;
      const result=L.api.miner_update(dt,x,forward,up,yaw,flags,...(cursor||[0,0]),
        tx,ty,back,rise,pitch,roll,turn[0],turn[1],side);
      turn=[0,0];
      game=decode(result,lens);
      blendCamera((flags&1)||optics ? 0 : transition-dt*(idle ? 1 : 2.5));
      game.cursor=cursor;
      if(game.shots!==before.shots) {
        if(pressed)drag.fired=true;
        queued=false;aimShot=null;
        tone(1160,102,.136,0,.037,'triangle');
      }
      if(game.cooling){queued=false;aimShot=null;}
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

    const drift=get('#velocity-vector'), ore=get('#ore-guide'), originMark=get('#launch-guide');
    const point=new T.Vector3();
    function guides(width,height) {
      const data=game.row;
      const [tx,ty,back,rise,side]=game.lens;
      // Nose direction and actual travel are independent in a vacuum.
      drift.hidden=game.speed<.3;
      if(!drift.hidden) {
        const forward=data[49], d=max(forward,.12);
        const dx=data[47]/(tx*d), dy=-data[48]/(ty*d);
        const k=max(1,Math.abs(dx)/.84,Math.abs(dy)/.58);
        drift.style.left=(.5+.5*dx/k)*width+'px';
        drift.style.top=(.5+.5*dy/k)*height+'px';
        drift.classList.toggle('aft', forward<0);
        drift.classList.toggle('centered',hypot(dx,dy)<.078);
      }
      originMark.hidden=true;
      const distance=point.fromArray(data).length();
      point.negate().applyQuaternion(game.inverse);
      const d=back-point.z;
      if(distance>32 && d>0){
        const x=(point.x-side)/(d*tx), y=(point.y-rise)/(d*ty);
        if(Math.abs(x)<.79 && Math.abs(y)<.59 && hypot(x,y)>.18){
          originMark.hidden=false;
          set(originMark,'◇ Launch  '+Math.round(distance)+' m');
          originMark.style.left=(.5+.5*x)*width+'px';
          originMark.style.top=(.5-.5*y)*height+'px';
        }
      }
      ore.hidden=game.loose===0;
      if(!game.loose)return;
      let nearest=Infinity,first=0;
      let j=L.layout[0]+10*L.layout[1];
      for(let i=0;i<L.layout[2];i++,j+=6){
        if(data[j+3]<=0)continue;
        const r=point.fromArray(data,j).lengthSq();
        if(r<nearest){nearest=r;first=j;}
      }
      point.fromArray(data,first).applyQuaternion(game.inverse);
      const behind=point.z>0;
      const depth=max(.1,back-point.z);
      let x=(point.x-side)/(tx*depth), y=-(point.y-rise)/(ty*depth);
      if(behind){x=point.x;y=-point.y;if(!x&&!y)x=1;}
      const scale=max(.0001,Math.abs(x)/.72,Math.abs(y)/.47);
      const edge=behind||scale>1;
      if(edge){x/=scale;y/=scale;}
      ore.style.left=(.5+.5*x)*width+'px';
      ore.style.top=(.5+.5*y)*height+'px';
      ore.style.setProperty('--dir',Math.atan2(y,x)+'rad');
      ore.classList.toggle('edge',edge);
      ore.classList.toggle('pulling',game.nearest<game.range);
      set(ore.querySelector('span'),(behind?'Behind · ':'Ore ')+Math.ceil(game.nearest)+' m');
    }

    function display(view,width,height){
      if(watching)return;
      guides(width,height);
      radar(map,game);
      set(objective,game.quota?'Collect '+game.quota+' ore':game.cargo+' ore');
      text('#ore-count',game.quota?game.cargo+'/'+game.quota:game.broken+' mined');
      text('.flight-clock',clock(game.manualTime));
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
      const cursor=game.cursor, hit=game.target>=0;
      lock.hidden=!hit;
      let px=.5,py=.5;
      if(hit){
        const i=L.layout[0]+10*game.target,r=game.row;
        const target=new T.Vector3().fromArray(r,i);
        const meters=target.length(), pos=target.project(view);
        px=(1+pos.x)*.5; py=(1-pos.y)*.5;
        const distance=game.lens[2]-point.fromArray(r,i).applyQuaternion(game.inverse).z;
        const size=clamp(height*r[i+3]*1.28/(distance*game.lens[1]),48,width*.55);
        lock.style.width=lock.style.height=size+'px';
        lock.style.left=px*width+'px';lock.style.top=py*height+'px';
        lock.querySelector('i').style.setProperty('--hp',100*r[i+4]/r[i+5]+'%');
        set(lock.querySelector('span'),Math.round(meters)+' m');
        lock.classList.toggle('tag-below',py*height<size/2+47);
        lock.classList.toggle('hit',r[i+7]>.082);
      }
      sight.style.left=(cursor?(cursor[0]+1)*.5:.5)*width+'px';
      sight.style.top=(cursor?(1-cursor[1])*.5:.5)*height+'px';
      sight.classList.toggle('on-target',hit);
      const pickup=get('#pickup');
      pickup.hidden=!game.picked;
      if(game.picked)set(pickup,'+'+tally+' ore');
      const close=game.nearest<game.range;
      const tip=game.damage>1.02?'Impact · Hull damaged':game.cooling?'Laser cooling':
        game.braking?'Braking':game.tractor&&close?'Collecting ore':
        game.loose&&close?(touch.matches?'Hold Tractor to collect':'Hold Shift to collect'):
        game.loose?'Fly within 16 m of ore':
        !game.started||game.manualTime<3?(locked()?'Mouse to steer · Click to fire':touch.matches?'Drag to turn · Tap to fire':'Drag to turn · Click to fire'):
        game.tractor?'Tractor active · 16 m':'';
      const warning=!game.quota && automatic.checked && idle>=20;
      text('#miner-tip',warning ? 'Autopilot in '+Math.ceil(24-idle)+' s' : tip);
    }
    return {showcase,tick,display,exit,open,get active(){return !!game;}};
  }
  L.miner=miner;
})(window.Lunar,window.Cell3D);
