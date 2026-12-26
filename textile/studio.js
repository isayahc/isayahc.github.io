// T–01. The Rust model supplies every electrical and thermal reading.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const lab = $('lab'), stage = $('stage'), canvas = $('model');
  const zones = [...$('zones').children], names = zones.map(b => b.firstElementChild.textContent);
  const modes = [...stage.querySelectorAll('[data-view]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const open = i => Boolean(mask & (1 << i));
  const two = n => String(n).padStart(2,'0');
  const icon = (id, glyph) => {
    const use=$(id).querySelector('use');
    if(use.getAttribute('href')!=='#'+glyph) use.setAttribute('href','#'+glyph);
  };
  const title = (id, label) => {
    $(id).title = label;
    $(id).setAttribute('aria-label', label);
  };
  const download = (file, type, bytes) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([bytes], {type}));
    link.download = file;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  $('cad').onclick = () => download('T01-inserts.zip','application/zip',
    Uint8Array.from(atob(VestModel.cad), c => c.charCodeAt(0)));

  function resizeIcon() {
    const expanded = document.fullscreenElement || lab.classList.contains('expanded');
    title('full',expanded ? 'Exit fullscreen' : 'Fullscreen');
    icon('full',expanded ? 'collapse' : 'expand');
  }
  $('full').onclick = async () => {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (lab.classList.contains('expanded')) lab.classList.remove('expanded');
    else {
      try { await lab.requestFullscreen(); }
      catch { lab.classList.add('expanded'); }
    }
    resizeIcon();
  };
  document.addEventListener('fullscreenchange',resizeIcon);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      lab.classList.remove('expanded');
      resizeIcon();
    }
  });

  let solver;
  try { solver = new VestModel(); }
  catch (error) {
    stage.classList.add('static');
    $('error').hidden = false;
    document.querySelectorAll('#lab button,#lab input,#trial').forEach(el => el.disabled = true);
    console.warn(error);
    return;
  }
  let selected=0, mask=0, enabled=true, running=!reduced.matches, speed=10;
  let mode='heat', isolated=false, state, stopAt=null, history=[], lastTick=0, visual=null, awaitingInput=false;
  const goal=$('goal'), air=$('air'), spread=$('spread');

  // Record input changes and samples at whole simulation seconds. Retain the
  // most recent hour for download and use only the last two minutes to draw.
  function sample(dt=0, record=true) {
    state=solver.step(dt,+goal.value,+air.value,enabled,mask);
    if (record) {
      history.push({state,goal:+goal.value,air:+air.value,enabled,mask});
      if (history.length>7500 || (history.length>3600 && history[0].state.time<state.time-3600))
        history=history.filter(h => h.state.time>=state.time-3600).slice(-7200);
    }
  }
  function advance(dt) {
    const end = Math.min(state.time + dt, stopAt ?? Infinity);
    while (state.time < end) {
      const next = Math.floor(state.time)+1;
      sample(Math.min(end,next)-state.time, next<=end);
    }
    if (stopAt!==null && state.time>=stopAt) {
      running=false;
      awaitingInput=true;
      stopAt=null;
      $('notice').textContent='Test complete. Left chest cooled to '+state.temps[0].toFixed(1)+' degrees Celsius.';
    }
  }
  $('csv').onclick = () => {
    const columns='time_s,target_C,air_C,power_enabled,left_open,right_open,back_open,left_C,right_C,back_C,left_W,right_W,back_W,total_W,remaining_Wh';
    const data=history.slice();
    if (data.at(-1)?.state.time!==state.time)
      data.push({state,goal:+goal.value,air:+air.value,enabled,mask});
    const rows=data.map(({state:s,goal,air,enabled,mask}) =>
      [s.time.toFixed(3),goal,air,+enabled,...[1,2,4].map(bit=>+(!!(bit&mask))),
        ...[...s.temps,...s.watts,s.totalW,s.batteryWh].map(n=>n.toFixed(5))].join(','));
    download('T01-readings.csv','text/csv;charset=utf-8',[columns,...rows].join('\r\n'));
  };

  function graph() {
    const points=[];
    const y = value => (91-1.8*value).toFixed(2);
    const zero=state.time-120;
    for(let i=history.length-1; i>=0; i--) {
      const s=history[i].state;
      if(s.time<zero) break;
      points.push([(30+355*(s.time-zero)/120).toFixed(2), y(s.temps[selected])]);
    }
    const last=y(state.temps[selected]);
    if(!points.length || points[0][0]!=='385.00') points.unshift([385,last]);
    points.reverse();
    const stroke='M'+points.map(p=>p.join(' ')).join('L');
    $('area').setAttribute('d',stroke+'V82H'+points[0][0]+'Z');
    $('line').setAttribute('d',stroke);
    $('setpoint').setAttribute('d','M30 '+y(+goal.value)+'H385');
    $('now').setAttribute('cx',385);
    $('now').setAttribute('cy',last);
  }

  function slider(input) {
    const pos=(+input.value - +input.min)/(+input.max- +input.min);
    input.style.setProperty('--level',(pos*100)+'%');
    const label = input===spread ? input.value+'%' : input.value.replace('-','−')+' °C';
    input.setAttribute('aria-valuetext',label);
    if(input!==spread) input.previousElementSibling.textContent=label;
  }

  function refresh(force=false) {
    const s=state, temp=s.temps[selected], broken=open(selected);
    const status = broken ? 'Open circuit' : !s.batteryWh ? 'Pack empty' : !enabled ? 'Power off'
      : Math.abs(+goal.value-temp)<.1 ? 'Holding target'
      : temp>+goal.value ? 'Cooling'
      : s.duty[selected]===1 && Math.abs(s.maxWatts[selected]/(.0001*s.areaCm2[selected])
        - 4.8*(temp-air.value) - 5.8*(temp-30))<1.2 ? 'Power limit' : 'Heating';
    $('clock').textContent=two(Math.floor(s.time/60))+':'+two(Math.floor(s.time%60));
    $('status').textContent=(running?'':'Paused · ')+status;
    $('status').parentNode.parentNode.classList.toggle('cold',broken||!s.watts[selected]);
    $('reading').textContent=names[selected]+' · °C';
    $('pack').textContent=s.batteryWh.toFixed(2)+' Wh';
    $('draw').textContent=s.totalW.toFixed(2)+' W';
    zones.forEach((button,i)=>{
      button.setAttribute('aria-pressed',i===selected);
      button.classList.toggle('broken',open(i));
      button.children[1].textContent=s.temps[i].toFixed(1)+'°';
      button.children[2].textContent=s.watts[i].toFixed(2)+' W';
      button.setAttribute('aria-label',names[i]+', '+s.temps[i].toFixed(1)+' degrees Celsius, '+
        s.watts[i].toFixed(2)+' watts'+(open(i)?', open circuit':''));
    });
    $('cut').classList.toggle('repair',broken);
    $('cut').lastElementChild.textContent=(broken?'Reconnect ':'Cut ')+names[selected].toLowerCase()+' thread';
    icon('cut',broken?'join':'scissors');
    icon('run',running?'pause':'play');
    title('run',running?'Pause simulation':'Resume simulation');
    $('speed').textContent=speed+'×';
    title('speed','Change speed, currently '+speed+' times');
    $('supply').setAttribute('aria-checked',enabled);
    $('supply').firstElementChild.textContent=enabled?'Power on':'Power off';
    graph();
    visual?.invalidate(force);
  }
  function change() {
    if(awaitingInput) {running=true;awaitingInput=false;lastTick=performance.now();}
    stopAt=null;
    sample();
    refresh(true);
  }
  function focusView() {
    modes.forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.view===mode));
    stage.classList.toggle('pieces',mode==='layers');
    $('explode').hidden=mode!=='layers';
    if(mode!=='layers') isolated=false;
    $('spacing').hidden=isolated;
    $('pattern').hidden=!isolated;
    $('isolate').setAttribute('aria-pressed',isolated);
    $('isolate').textContent=isolated?'All layers':'Isolate heater';
    $('pattern').textContent=(selected===2?'200':'120')+' × 160 mm · '+state.resistance[selected].toFixed(2)+' Ω';
    visual?.recenter();
    refresh(true);
  }
  function reset(trial=false) {
    selected=mask=0;
    enabled=true;
    speed=trial?5:10;
    stopAt=null;
    mode='heat';
    history=[];
    solver.reset();
    for(const input of [air,goal,spread]) { input.value=input.defaultValue;slider(input); }
    sample();
    if(trial) {
      advance(120);
      mask=1;
      sample();
      stopAt=150;
    }
    running=trial||!reduced.matches;
    awaitingInput=!running;
    lastTick=performance.now();
    focusView();
  }
  modes.forEach(btn=>btn.onclick=()=>{mode=btn.dataset.view;focusView();});
  zones.forEach((btn,i)=>btn.onclick=()=>{selected=i;focusView();});
  $('supply').onclick=()=>{enabled=!enabled;change();};
  $('cut').onclick=()=>{
    mask^=1<<selected;
    $('notice').textContent=names[selected]+(open(selected)?' circuit opened.':' circuit reconnected.');
    change();
  };
  $('run').onclick=()=>{awaitingInput=false;running=!running;lastTick=performance.now();refresh();};
  $('speed').onclick=()=>{speed=({1:5,5:10,10:20,20:1})[speed];refresh();};
  $('reset').onclick=()=>reset();
  $('trial').onclick=()=>{
    lab.scrollIntoView({block:'start'});
    reset(true);
    $('run').focus({preventScroll:true});
  };
  for(const input of [air,goal]) input.oninput=()=>{slider(input);change();};
  $('isolate').onclick=()=>{isolated=!isolated;focusView();};
  spread.oninput=()=>{slider(spread);visual?.invalidate(true);};

  function preview() {
    stage.classList.add('static');
    $('poster').hidden=false;
    $('fallback').hidden=false;
    visual=null;
  }
  reset();
  try {
    visual=viewer(window.Cell3D);
    focusView();
  } catch(error) {console.warn('3D preview unavailable',error);preview();}
  document.addEventListener('visibilitychange',()=>{lastTick=performance.now();});
  setInterval(()=>{
    const now=performance.now(),elapsed=now-lastTick;
    lastTick=now;
    if(running && !document.hidden) {
      advance(clamp(elapsed/1000,0,2)*speed);
      refresh(!running);
    }
  },100);

  // Orbit the fixed design. Only camera gestures and visible changes in the
  // calibrated readings request another WebGL frame.
  function viewer(T) {
    const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=1.13;
    // Skip the shadow pass and reduce redraws on CPU rasterizers.
    const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
    const software=!!info && /swiftshader|llvmpipe|software rasterizer|softpipe/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    renderer.shadowMap.enabled=!software;
    renderer.shadowMap.type=T.PCFShadowMap;
    renderer.shadowMap.autoUpdate=false;
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(31,1,.05,80);
    function lamp(color,intensity,x,y,z) {
      const light=new T.DirectionalLight(color,intensity);
      light.position.set(x,y,z);
      scene.add(light);
      return light;
    }
    const key=lamp(0xfff8ec,2.65,-4,7,5);
    key.castShadow=true;
    key.shadow.mapSize.setScalar(innerWidth<700?1024:1536);
    key.shadow.normalBias=.015;
    key.shadow.bias=-.00017;
    lamp(0xe6efff,3.4,1,4,-3);
    lamp(0xe6f1ff,1.12,5,1,3);
    scene.add(new T.HemisphereLight(0xfafcff,0xb7aca6,1.37));
    const vest=buildVest(T,software), inserts=[];
    scene.add(vest.root);
    const labels=['Ripstop shell','Loft insulation','Resistive yarn','Knit lining'];
    const anchors=labels.map(()=>{
      const label=document.createElement('div');
      label.className='callout';
      label.innerHTML='<i class="lead"></i><span class="tag"></span>';
      $('overlay').appendChild(label);
      return label;
    });

    let yaw=.36,pitch=.20,zoom=1,angleTo=null,drag=null;
    let pending=false,previous='',shadow='',lastDraw=0,visible=true;
    let width=0,height=0,dead=false,fence=null;
    const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
    function recenter() {
      const y=isolated?.28:mode==='layers'?.47:[.36,-.36,Math.PI+.34][selected];
      const p=isolated?1.04:mode==='layers'?.48:.20;
      zoom=1;
      drag=null;
      if (reduced.matches || software || Math.abs(wrap(y-yaw))<.02 || mode==='layers') {
        yaw=y;pitch=p;angleTo=null;
      } else angleTo={start:performance.now(),yaw,pitch,delta:wrap(y-yaw),p};
      invalidate(true);
    }
    function resize() {
      if(width===stage.clientWidth && height===stage.clientHeight) return;
      width=stage.clientWidth;height=stage.clientHeight;
      if(!width || !height) return;
      renderer.setPixelRatio(Math.min(devicePixelRatio,software?1:1.75,(software?850:1550)/Math.max(width,height)));
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
      camera.updateProjectionMatrix();
      invalidate(true);
    }
    function mark(index,point,side,caption,metric='') {
      const label=anchors[index], q=point.clone().project(camera);
      const x=(1+q.x)*width/2,y=(1-q.y)*height/2;
      const room=side===1?width-x:x;
      const end=width<550?5:14;
      const small=width<550;
      if(!metric && room<150) caption=['Shell','Loft','Heater','Lining'][index];
      const tag=label.lastChild;
      const key=caption+'|'+metric;
      if(tag.dataset.key!==key) {
        tag.dataset.key=key;
        tag.textContent=caption;
        if(metric) {
          const b=document.createElement('b');
          b.textContent=metric;
          tag.appendChild(b);
        }
      }
      label.hidden=false;
      const space=room-end-tag.offsetWidth-(small?5:10);
      if(y<63 || y>height-68 || space<2) {label.hidden=true;return;}
      label.classList.toggle('left',side<0);
      label.style.left=x+'px';label.style.top=y+'px';
      label.firstChild.style.width=Math.min(metric?Math.min(height*.218,200):110,space)+'px';
    }
    function annotations(layers) {
      anchors.forEach(label=>label.hidden=true);
      if (layers) {
        if(isolated) return;
        if(spread.value<42 || Math.abs(wrap(yaw-.47))>.45 || Math.abs(pitch-.48)>.34) return;
        layers.anchors.forEach((pt,i)=>mark(i,pt,i%2===0?-1:1,labels[i]));
      } else if (mode==='heat' && Math.abs(pitch)<.7) {
        const a=wrap(yaw-[.39,-.39,Math.PI][selected]);
        if(Math.abs(a)>.96) return;
        const side=selected===1?-1:1;
        mark(0,vest.zones[selected].anchor,side,names[selected],
          open(selected)?'Open circuit':state.watts[selected].toFixed(2)+' W');
      }
    }
    function draw(now) {
      pending=false;
      if(!width||!height||dead||!visible) return;
      // On CPU graphics, coalesce input while the previous frame is in flight.
      // Waiting asynchronously keeps simulation controls and CSV responsive.
      if(fence) {
        if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
          pending=true;
          setTimeout(()=>{pending=false;invalidate(true);},60);
          return;
        }
        gl.deleteSync(fence);
        fence=null;
      }
      if(angleTo) {
        const t=clamp((now-angleTo.start)/530,0,1), u=t*t*(3-2*t);
        yaw=angleTo.yaw+angleTo.delta*u;
        pitch=angleTo.pitch+(angleTo.p-angleTo.pitch)*u;
        if(t>=1)angleTo=null;
      }
      const exploded=mode==='layers',back=selected===2;
      if(exploded && !inserts[+back]) {
        const kit=buildLayers(T,back);
        inserts[+back]=kit;
        scene.add(kit.root);
      }
      const kit=exploded?inserts[+back]:null;
      for(const k of inserts) if(k) k.root.visible=k===kit;
      vest.root.visible=!exploded;
      if(exploded) kit.update(spread.value/100,state.temps[selected],state.watts[selected],open(selected),state.time,isolated);
      else vest.update(state,mask,mode);
      const casting=exploded?[back,spread.value,open(selected),isolated].join('/'):'vest';
      if(casting!==shadow) {renderer.shadowMap.needsUpdate=true;shadow=casting;}
      const aspect=width/height;
      const compact=width<550;
      const distance=(isolated ? Math.max(back?11:10.6,(back?9.7:7.2)/aspect)
        : exploded ? Math.max(back?13.25:12, (back?10.1:7.6)/aspect*width/Math.max(150,width-(compact?123:178)))
        : Math.max(compact?18.9:17.5,10.9/aspect))/zoom;
      const aim=exploded?(compact?-.48:-.28):(compact?-.015:-.15);
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),
        Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance);
      camera.lookAt(0,aim,0);
      renderer.render(scene,camera);
      if(software) {
        fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
        gl.flush();
      }
      canvas.dataset.view=isolated?'heater':mode;
      canvas.dataset.openMask=String(mask);
      annotations(kit);
      $('poster').hidden=true;
      lastDraw=now;
      if(angleTo) invalidate(true);
    }
    function invalidate(force=false) {
      // Readouts follow the solver even when WebGL is still submitting an older frame.
      if(dead||!visible) return;
      if(canvas.dataset.view==='heat' && mode==='heat' && !angleTo && !anchors[0].hidden) {
        const tag=anchors[0].lastChild;
        const metric=open(selected)?'Open circuit':state.watts[selected].toFixed(2)+' W';
        if(tag.dataset.key!==names[selected]+'|'+metric) {
          if(tag.lastChild.textContent.length!==metric.length || !tag.dataset.key.startsWith(names[selected])) {
            annotations(null);
          } else {
            tag.lastChild.textContent=metric;
            tag.dataset.key=names[selected]+'|'+metric;
          }
        }
      }
      if(pending) return;
      const stamp=mode==='shell' ? String(state.totalW>0) :
        [...state.temps.map(t=>Math.round(t*(software?.4:2))),
          ...state.watts.map(w=>Math.round(w*(software?.45:3)))].join('/');
      if(!force && !angleTo && (previous===stamp || performance.now()-lastDraw<(software?1800:175))) {
        return;
      }
      previous=stamp;
      pending=true;
      requestAnimationFrame(time=>{
        try { draw(time); }
        catch(error){console.error(error);dead=true;preview();}
      });
    }
    function scale(delta) {
      zoom=clamp(zoom*Math.exp(delta),.68,2.65);
      invalidate(true);
    }
    $('closer').onclick=()=>scale(.18);
    $('away').onclick=()=>scale(-.18);
    $('center').onclick=recenter;
    canvas.addEventListener('pointerdown',e=>{
      if(drag||e.button!==0) return;
      angleTo=null;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,pitch};
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove',e=>{
      if(drag?.id!==e.pointerId) return;
      yaw=drag.yaw-(e.clientX-drag.x)*5/width;
      pitch=clamp(drag.pitch+(e.clientY-drag.y)*3.2/height,-1.38,1.38);
      invalidate(true);
    });
    canvas.addEventListener('lostpointercapture',()=>{drag=null;});
    canvas.addEventListener('keydown',e=>{
      if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','+','=','-'].includes(e.key)) return;
      e.preventDefault();angleTo=null;
      if(e.key==='Home') recenter();
      else if(e.key==='+'||e.key==='=') scale(.15);
      else if(e.key==='-') scale(-.15);
      else {
        yaw+=e.key==='ArrowRight'?.18:e.key==='ArrowLeft'?-.18:0;
        pitch=clamp(pitch+(e.key==='ArrowUp'?.14:e.key==='ArrowDown'?-.14:0),-1.38,1.38);
        invalidate(true);
      }
    });
    canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();dead=true;preview();});
    canvas.addEventListener('webglcontextrestored',()=>{
      dead=false;fence=null;shadow='';width=0;stage.classList.remove('static');$('fallback').hidden=true;
      visual={invalidate,recenter};resize();recenter();
    });
    new ResizeObserver(resize).observe(stage);
    new IntersectionObserver(([entry])=>{
      if(!visible && entry.isIntersecting) {visible=true;invalidate(true);}
      visible=entry.isIntersecting;
    }).observe(stage);
    resize();
    return {invalidate,recenter};
  }
})();
