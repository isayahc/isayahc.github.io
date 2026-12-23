// A kinematic WebGL illustration. The gear follows a prescribed grasp and release.
(() => {
  const T = window.Cell3D;
  const cell = document.querySelector('.cell');
  const canvas = cell.querySelector('canvas');
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context || !T) return;

  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 1, .1, 60);
  const env = new T.RoomEnvironment();
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, .025).texture;
  scene.environmentIntensity = .52;
  env.dispose();
  pmrem.dispose();
  scene.fog = new T.FogExp2(0x0c1722, .012);
  const key = new T.DirectionalLight(0xfff3dc, 3);
  key.position.set(-3, 7, 4);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: .1, far: 18 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .007;
  const rim = new T.DirectionalLight(0xbadfff, 2.2);
  rim.position.set(5, 2, -3);
  scene.add(key, rim, new T.HemisphereLight(0xc9e7ff, 0x524336, .55));

  const { sin, cos, PI } = Math;
  const tau = 2 * PI;
  const material = (color, metalness, roughness) => new T.MeshStandardMaterial({ color, metalness, roughness });
  const orange = material(0xff5100, .39, .24);
  const recess = material(0xb63402, .45, .32);
  const steel = material(0x94a2ae, .89, .28);
  const chrome = material(0xdde3ed, .96, .14);
  const graphite = material(0x27333e, .8, .32);
  const rubber = material(0x080e16, .18, .41);
  const guide = material(0x687888,.73,.27);
  const deck = material(0x17212d, .57, .56);
  const led = new T.MeshBasicMaterial({color: 0x64e9ff});
  function attach(parent, obj, x, y, z) {
    parent.add(obj);
    obj.position.set(x, y, z);
    return obj;
  }
  function group(parent, x=0, y=0, z=0) {
    return attach(parent, new T.Group(), x, y, z);
  }
  function mesh(parent, geo, mat, x, y, z) {
    const obj = attach(parent, new T.Mesh(geo, mat), x, y, z);
    obj.castShadow = obj.receiveShadow = true;
    return obj;
  }
  function box(parent, mat, w, h, d, x, y, z, r=.025) {
    const geo = r ? new T.RoundedBoxGeometry(w,h,d,2,r) : new T.BoxGeometry(w,h,d);
    return mesh(parent, geo, mat, x,y,z);
  }
  function drum(parent, mat, r, h, x,y,z, bottom=r, sides=64) {
    return mesh(parent, new T.CylinderGeometry(r,bottom,h,sides), mat, x,y,z);
  }
  function ring(parent, mat, radius, width, y) {
    const obj = mesh(parent,new T.TorusGeometry(radius,width,8,72),mat,0,y,0);
    obj.rotation.x = PI/2;
    return obj;
  }
  function bolts(parent, radius, y, size, count=8) {
    const heads = new T.InstancedMesh(new T.CylinderGeometry(size,size,size*.8,6),steel,count);
    const sockets = new T.InstancedMesh(new T.CylinderGeometry(size*.52,size*.52,size*.2,6),rubber,count);
    const pose = new T.Object3D();
    for (let i=0; i<count; i++) {
      const angle = tau*i/count;
      pose.position.set(radius*cos(angle),y,radius*sin(angle));
      pose.rotation.y = -angle;
      pose.updateMatrix();
      heads.setMatrixAt(i,pose.matrix);
      pose.position.y += size*.4;
      pose.updateMatrix();
      sockets.setMatrixAt(i,pose.matrix);
    }
    parent.add(heads,sockets);
  }

  // Perforated table, bolted rotary base and two gear locating fixtures.
  box(scene,deck,7.6,.23,5.6,0,-.115,0,.07);
  box(scene,graphite,7.4,.45,5.4,0,-.44,0);
  const holes = new T.InstancedMesh(new T.CylinderGeometry(.041,.041,.004,12),rubber,23*17);
  const stamp = new T.Object3D();
  for (let i=0; i<23*17; i++) {
    stamp.position.set((i%23-11)*.32,.001,(Math.floor(i/23)-8)*.32);
    stamp.updateMatrix();
    holes.setMatrixAt(i,stamp.matrix);
  }
  scene.add(holes);
  // Soft occlusion at the fixed mounting points.
  const shade = document.createElement('canvas');
  shade.width = shade.height = 128;
  const ink = shade.getContext('2d');
  const gradient = ink.createRadialGradient(64,64,0,64,64,64);
  gradient.addColorStop(0,'#000');
  gradient.addColorStop(.58,'#000c');
  gradient.addColorStop(1,'#0000');
  ink.fillStyle = gradient;
  ink.fillRect(0,0,128,128);
  const shadowTexture = new T.CanvasTexture(shade);
  function contact(parent, size) {
    const patch = new T.Mesh(new T.PlaneGeometry(size,size),
      new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}));
    patch.rotation.x=-PI/2;
    return attach(parent,patch,0,.005,0);
  }
  // A quarter-turn fills the pickup nest and presents the empty nest for placement.
  const hubX = -1.05, radius = 1.34, deckY = .15, step = PI/2;
  const stations = Array.from({length:4}, (_,i) => {
    const angle = PI+.35-i*step;
    return [hubX+radius*cos(angle),radius*sin(angle)];
  });
  const drive = group(scene,hubX,0,0);
  contact(drive,5.35);
  drum(drive,rubber,2.02,.078,0,.043,0);
  ring(drive,orange,2.016,.016,.056);
  const dial = group(drive);
  drum(dial,guide,2.08,.05,0,.104,0);
  drum(dial,deck,2.08,.022,0,.139,0);
  ring(dial,chrome,2.035,.006,deckY);
  drum(dial,graphite,.51,.075,0,.18,0);
  drum(dial,steel,.28,.05,0,.22,0);
  drum(dial,graphite,.21,.04,0,.24,0);
  bolts(dial,.405,.222,.033,12);
  for (const [x,z] of stations) {
    const jig = group(dial,x-hubX,deckY,z);
    drum(jig,graphite,.668,.1,0,.05,0);
    drum(jig,steel,.52,.06,0,.13,0);
    drum(jig,chrome,.136,.37,0,.33,0);
    drum(jig,steel,.105,.04,0,.535,0,.136);
    bolts(jig,.611,.105,.027,8);
    ring(jig,led,.556,.008,.101);
  }
  const base = group(scene,1.96,0,0);
  contact(base,2.76);
  const movingShadow=contact(scene,1.68);
  drum(base,steel,.84,.11,0,.06,0);
  drum(base,orange,.8,.09,0,.155,0);
  bolts(base,.73,.208,.044,12);
  drum(base,orange,.54,.37,0,.38,0,.66);
  drum(base,graphite,.56,.12,0,.61,0);
  ring(base,chrome,.55,.017,.61);
  const turret = group(base);
  drum(turret,orange,.51,.24,0,.78,0,.55);
  box(turret,orange,.93,.55,.85,0,.99,0,.13);
  box(turret,graphite,.26,.42,.61,.51,.98,0,.06);

  function joint(parent, radius, depth) {
    drum(parent,orange,radius,depth,0,0,0).rotation.x=PI/2;
    for (const sign of [-1,1]) {
      const cap = group(parent,0,0,sign*depth/2);
      cap.rotation.x = sign*PI/2;
      drum(cap,rubber,radius*.9,.06,0,.027,0);
      drum(cap,graphite,radius*.82,.055,0,.079,0);
      drum(cap,steel,radius*.62,.037,0,.113,0);
      ring(cap,chrome,radius*.58,.009,.134);
      ring(cap,graphite,radius*.39,.005,.133);
      bolts(cap,radius*.72,.114,radius*.064,10);
    }
  }
  function plate(parent, mat, length, start, end, depth, z, bevel) {
    const shape = new T.Shape();
    shape.moveTo(0,-start);
    shape.lineTo(length*.37,-start*.81);
    shape.lineTo(length,-end);
    shape.lineTo(length,end);
    shape.lineTo(length*.37,start*.81);
    shape.lineTo(0,start);
    shape.closePath();
    return mesh(parent,new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:4}),mat,0,0,z-depth/2);
  }
  function link(length, start, end, depth) {
    const arm = group(turret);
    plate(arm,orange,length,start,end,depth,0,.055);
    for (const sign of [-1,1]) {
      const side = group(arm,start*.97,0,sign*(depth/2+.056));
      const span = length-start-end;
      plate(side,recess,span,start*.54,end*.53,.008,0,.015);
      plate(side,orange,span,start*.36,end*.34,.012,sign*.018,.009);
    }
    // Hose follows the outer edge of the casting in its local frame.
    const path = new T.CatmullRomCurve3([
      new T.Vector3(0,-start*.84,0),new T.Vector3(.23,-start-.17,0),
      new T.Vector3(length*.52,-start-.12,0),new T.Vector3(length-.2,-end-.16,0),
      new T.Vector3(length,-end*.88,0)
    ]);
    mesh(arm,new T.TubeGeometry(path,50,.065,12,false),rubber,0,0,0);
    for (const t of [.22,.54,.79]) {
      const pos = path.getPointAt(t);
      box(arm,graphite,.09,.29,.17,pos.x,pos.y+.077,0);
    }
    return arm;
  }
  const upperLength=2.12, lowerLength=2.78, shoulderHeight=1.28;
  const upper = link(upperLength,.36,.28,.62);
  upper.position.y = shoulderHeight;
  joint(upper,.495,.96);
  const forearm = link(lowerLength,.302,.19,.42);
  joint(forearm,.4,.77);
  const wrist = group(turret);
  joint(wrist,.265,.52);
  drum(wrist,orange,.216,.32,0,-.21,0,.195);
  drum(wrist,graphite,.204,.12,0,-.40,0);
  drum(wrist,chrome,.19,.19,0,-.544,0);
  ring(wrist,rubber,.19,.018,-.53);
  drum(wrist,graphite,.256,.119,0,-.674,0);
  // The wrist turns on the flange. The rails and both shoes turn with the tool.
  const tool = group(wrist);
  drum(tool,steel,.254,.044,0,-.738,0);
  box(tool,graphite,1.38,.176,.39,0,-.83,0,.034);
  box(tool,graphite,.58,.082,.465,0,-.764,0,.026);
  const railHalf = .66, shoeHalf = .106, closed = .405, stroke = .14;
  const collarRadius = .49;

  function screw(parent,x,y,z) {
    const side=Math.sign(z);
    drum(parent,chrome,.021,.013,x,y,z).rotation.x=PI/2;
    drum(parent,rubber,.011,.004,x,y,z+side*.007,.011,6).rotation.x=PI/2;
  }
  for (const side of [-1,1]) {
    // Front and back guide lips capture the travelling carriage.
    box(tool,steel,railHalf*2,.052,.064,0,-.929,side*.104,.005);
    box(tool,rubber,1.22,.060,.014,0,-.841,side*.194,.005);
    box(tool,guide,1.09,.026,.012,0,-.841,side*.202,.004);
    box(tool,graphite,.29,.098,.033,0,-.838,side*.213,.008);
    box(tool,led,.107,.016,.008,0,-.838,side*.231,.003);
    box(tool,guide,.047,.168,.369,side*.682,-.831,0,.011);
    for (const end of [-1,1]) screw(tool,end*.641,-.827,side*.196);
  }
  box(tool,rubber,1.32,.037,.153,0,-.928,0,.004);

  // Single-piece dogleg fingers connect the inboard shoe to the outboard pad.
  // Coordinates below are relative to the centre of the right shoe.
  const finger = new T.Shape();
  finger.moveTo(-.096,-1.002);
  finger.lineTo(.148,-1.002);
  finger.quadraticCurveTo(.221,-1.002,.221,-1.077);
  finger.lineTo(.221,-1.225);
  finger.lineTo(.19,-1.386);
  finger.lineTo(.115,-1.386);
  finger.lineTo(.115,-1.15);
  finger.quadraticCurveTo(.115,-1.104,.069,-1.104);
  finger.lineTo(-.096,-1.104);
  finger.closePath();
  const fingerGeo = new T.ExtrudeGeometry(finger,{
    depth:.161, bevelSize:.008, bevelThickness:.008, bevelSegments:3
  });

  // Concave replaceable pads match the lower cylindrical land under the teeth.
  const pad = new T.Shape();
  const arc = .2;
  pad.absarc(-closed,0,collarRadius,-arc,arc,false);
  pad.lineTo(.128,.098);
  pad.lineTo(.128,-.098);
  pad.closePath();
  const padGeo = new T.ExtrudeGeometry(pad,{depth:.106,bevelEnabled:false,curveSegments:24});
  const jaws = [-1,1].map(sign => {
    const jaw = group(tool);
    if (sign<0) jaw.rotation.y=PI;
    box(jaw,graphite,shoeHalf*2,.063,.32,0,-.982,0,.008);
    for (const side of [-1,1]) {
      box(jaw,guide,shoeHalf*2,.064,.031,0,-.939,side*.151,.004);
      box(jaw,orange,.085,.018,.007,0,-.98,side*.16,.003);
      for (const x of [-.05,.054]) screw(jaw,x,-1.052,side*.09);
    }
    mesh(jaw,fingerGeo,steel,0,0,-.0805);
    mesh(jaw,padGeo,rubber,0,-1.294,0).rotation.x=PI/2;
    box(jaw,graphite,.068,.109,.188,.155,-1.347,0,.009);
    return jaw;
  });
  const gear = group(scene);
  function gearLayer(radius, y, depth, mat, teeth=false) {
    const profile = new T.Shape();
    if (teeth) {
      for (let i=0; i<24; i++) {
        for (const [offset,r] of [[0,.394],[.18,radius],[.54,radius],[.73,.394]]) {
          const a = tau*(i+offset)/24;
          if (!i && !offset) profile.moveTo(r,0);
          else profile.lineTo(r*cos(a),r*sin(a));
        }
      }
      profile.closePath();
    } else profile.absarc(0,0,radius,0,tau,false);
    const hole = new T.Path();
    hole.absarc(0,0,.156,0,tau,true);
    profile.holes.push(hole);
    if (teeth) {
      for (let i=0; i<8; i++) {
        const cut = new T.Path();
        cut.absarc(.298*cos(i*PI/4),.298*sin(i*PI/4),.058,0,tau,true);
        profile.holes.push(cut);
      }
    }
    const geo = new T.ExtrudeGeometry(profile,{depth:depth-.012,curveSegments:16,
      bevelThickness:.006,bevelSize:.006,bevelSegments:2});
    mesh(gear,geo,mat,0,y+.006,0).rotation.x=-PI/2;
  }
  gearLayer(collarRadius-.006,-.16,.14,steel);
  gearLayer(.46,-.02,.18,steel,true);
  gearLayer(.21,.16,.047,chrome);

  const rest = deckY+.32, period = 12;
  for (const [x,z] of stations.slice(2)) {
    const waiting = gear.clone();
    attach(dial,waiting,x-hubX,rest,z);
    contact(dial,1.68).position.set(x-hubX,deckY+.164,z);
  }

  function smooth(t) {
    const u=Math.max(0,Math.min(1,t));
    return u*u*u*(10+u*(-15+6*u));
  }
  const output = cell.querySelector('output');
  function pose(seconds) {
    const t = seconds%period;
    const [from,to] = stations;
    const ramp = (a,b) => smooth((t-a)/(b-a));
    const travel = ramp(3.55,6.05);
    const back = ramp(9.48,12);
    const lift = 1-ramp(0,1.4)+ramp(2.05,3.55)-ramp(6.05,7.45)+ramp(8.1,9.48);
    const grip = ramp(1.4,2.05)-ramp(7.45,8.1);
    const x = from[0]+(to[0]-from[0])*(travel-back);
    const z = from[1]+(to[1]-from[1])*(travel-back);
    const height = rest+lift*1.05;

    // The arm clears the pins before indexing. At the seam identical gears
    // exchange roles (back -> pickup, drop -> right, right -> back).
    const turn = -step*ramp(9.28,11.92);
    dial.rotation.y=-turn;
    const gx = from[0]+(to[0]-from[0])*travel-hubX;
    const gz = from[1]+(to[1]-from[1])*travel;
    gear.position.set(hubX+gx*cos(turn)-gz*sin(turn),
      t>=2.05 && t<=7.45 ? height : rest, gx*sin(turn)+gz*cos(turn));
    gear.rotation.y=-turn;
    movingShadow.position.set(gear.position.x,deckY+.164,gear.position.z);
    movingShadow.material.opacity=Math.max(0,1-(gear.position.y-rest)*2);
    jaws.forEach((jaw,i) => { jaw.position.x = (2*i-1)*(closed+stroke*(1-grip)); });

    // Solve the shoulder-elbow triangle in the turret's vertical plane.
    const dx = base.position.x-x;
    const reach = Math.hypot(dx,z);
    const dy = height+1.26-shoulderHeight;
    const d = Math.hypot(reach,dy);
    const cosine = (upperLength**2+d*d-lowerLength**2)/(2*upperLength*d);
    const angle = Math.atan2(dy,-reach)-Math.acos(Math.min(1,Math.max(-1,cosine)));
    turret.rotation.y=Math.atan2(z,dx);
    upper.rotation.z=angle;
    forearm.position.set(upperLength*cos(angle),shoulderHeight+upperLength*sin(angle),0);
    wrist.position.set(-reach,height+1.26,0);
    forearm.rotation.z=Math.atan2(wrist.position.y-forearm.position.y,-reach-forearm.position.x);
    tool.rotation.y=-turret.rotation.y;

    const stage = t<1.4?'Approach':t<2.05?'Grip':t<3.55?'Lift':t<6.05?'Transfer':
      t<7.45?'Seat':t<8.1?'Release':t<9.28?'Retract':'Index';
    if (output.value!==stage) output.value=stage;
  }

  const play = cell.querySelector('#play');
  const time = cell.querySelector('#time');
  const expand = cell.querySelector('#expand');
  let yaw=-.18, pitch=.27, zoom=1, view=0;
  const target = new T.Vector3();
  function frameCamera() {
    const aspect=camera.aspect;
    const detail = view===1;
    const distance=(detail ? Math.max(3.27,3.65/aspect) : Math.max(8.85,12.4/aspect))*zoom;
    if (detail) {
      tool.getWorldPosition(target);
      target.y-=.91;
    } else target.set(0,1.58,0);
    camera.position.set(distance*sin(yaw)*cos(pitch),distance*sin(pitch),distance*cos(yaw)*cos(pitch)).add(target);
    camera.lookAt(target);
  }
  let seconds=4.55;
  function draw() {
    pose(seconds);
    frameCamera();
    renderer.render(scene,camera);
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = cell;
    if (!w || !h) return;
    // Reserve space under the model for the timeline.
    const available = h-58;
    camera.aspect=w/available;
    camera.setViewOffset(w,available,0,0,w,h);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,1440/w));
    renderer.setSize(w,h,false);
    draw();
  }
  let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible=false, last=0, request=0;
  function tick(now) {
    request=0;
    if (!visible || !playing || document.hidden) return;
    if (last) seconds=(seconds+Math.min(.1,(now-last)/1000))%period;
    last=now;
    time.value=seconds;
    draw();
    request=requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(request);
    last=0;
    cell.classList.toggle('running',playing);
    play.textContent=playing?'Pause':'Play';
    if (visible && playing && !document.hidden) request=requestAnimationFrame(tick);
  }
  new IntersectionObserver(([entry]) => {
    visible=entry.isIntersecting;
    sync();
  }).observe(cell);
  document.addEventListener('visibilitychange',sync);
  play.onclick=() => { playing=!playing; sync(); };
  time.oninput=() => {
    playing=false;
    seconds=Number(time.value);
    sync();
    draw();
  };
  cell.querySelector('#view').onclick=() => {
    view=(view+1)%4;
    cell.querySelector('#view').textContent=['Grip','Side','Top','Reset'][view];
    [yaw,pitch,zoom]=[[-.18,.27,1],[-.36,.12,1],[-.78,.52,1.08],[0,1.45,1.16]][view];
    draw();
  };
  function toggleSize() {
    const large=cell.classList.toggle('expanded');
    expand.textContent=large?'Exit':'Expand';
    if (large) cell.scrollIntoView({block:'center'});
    resize();
  }
  expand.onclick=toggleSize;
  document.addEventListener('keydown', event => {
    if (event.key==='Escape' && cell.classList.contains('expanded')) toggleSize();
  });
  let drag;
  canvas.onpointerdown=e => {
    canvas.setPointerCapture(e.pointerId);
    drag=[e.clientX,e.clientY,yaw,pitch];
  };
  canvas.onlostpointercapture=() => { drag=null; };
  canvas.onpointermove=e => {
    if (!drag) return;
    yaw=drag[2]-(e.clientX-drag[0])*.008;
    pitch=Math.max(.05,Math.min(1.55,drag[3]+(e.clientY-drag[1])*.008));
    draw();
  };
  canvas.addEventListener('wheel', e => {
    if (!cell.classList.contains('expanded')) return;
    e.preventDefault();
    zoom=Math.max(.57,Math.min(1.7,zoom*Math.exp(e.deltaY*.001)));
    draw();
  }, {passive:false});

  resize();
  cell.querySelector('.poster').hidden=true;
  canvas.hidden=false;
  cell.querySelector('.controls').hidden=false;
  time.value=seconds;
  sync();
  new ResizeObserver(resize).observe(cell);
})();
