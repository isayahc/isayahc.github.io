(function (L, T) {
  'use strict';
  if (!T) return;
  const { min, max, sin, cos, PI } = Math;
  const clamp = (v, lo, hi) => max(lo, min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  function stage(canvas) {
    const small = matchMedia('(max-width: 780px)').matches;
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, .09, 465);
    scene.environment = L.reflections();
    scene.environmentIntensity = .74;
    scene.fog = new T.FogExp2(0x121b37, .0051);
    const sun = new T.DirectionalLight(0xfff6e6, 4.33);
    sun.position.set(7, 4.5, -2.2);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -5.4, right: 5.4, top: 5.4, bottom: -5.4, near: .1, far: 21 });
    sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
    sun.shadow.bias = -.00017;
    sun.shadow.normalBias = .009;
    const rim = new T.DirectionalLight(0x97bbff, 1.61);
    rim.position.set(-3.8, 3.7, -6.7);
    const fill = new T.DirectionalLight(0xe1e9ff, .687);
    fill.position.set(-4, .8, 3);
    scene.add(sun, rim, fill, new T.HemisphereLight(0xc2d9ff, 0x846e5b, .25));
    const background = L.space(scene);
    const drone = L.assemble(scene);
    const target = new T.Vector3();
    const mine = L.miningField(scene, drone);
    let w = 0, h = 0, resolution = 1;
    function resize(width, height, quality = 1) {
      w = max(1, width);
      h = max(1, height);
      resolution = quality;
      const ratio = min(2, devicePixelRatio, Math.sqrt(2380000 / (w * h))) * quality;
      const x = Math.round(w * ratio), y = Math.round(h * ratio);
      if (canvas.width !== x || canvas.height !== y) renderer.setSize(x, y, false);
    }
    const follow=scene.quaternion.clone(), rotation=scene.quaternion.clone();
    const home={yaw:.416,pitch:.131,zoom:1,split:0,detail:0};
    let tracking=false, lastOrbit=0, boarding=null;
    let sweep=0, pullback=0;
    const shortest = x => Math.atan2(sin(x),cos(x));
    function liveCamera(state,game,blend){
      const aspect=w/h, mobile=clamp((1.23-aspect)*1.65,0,1);
      const [tx,ty,back,rise,side]=game.lens;
      camera.clearViewOffset();
      camera.aspect=tx/ty;
      camera.fov=360/PI*Math.atan(ty);
      camera.quaternion.copy(game.attitude);
      camera.position.set(side,rise,back).applyQuaternion(game.attitude);
      if(!blend){
        tracking=false;
        boarding=null;
        camera.updateProjectionMatrix();
        return;
      }
      // A tracking camera has its own smooth angular response. It can pull
      // back to reveal the route while keeping the drone in the frame.
      const page=!state.game, pose=page?state:home;
      const {yaw,pitch,zoom,split,detail=0}=pose;
      const auto=!page || state.tracking;
      const t=game.elapsed;
      const depart=clamp((t-.7)/6,0,1);
      const wide=auto ? depart*depart*(3-2*depart) : 0;
      // Keep a manual drag relative to the exact view the visitor grabbed.
      // A camera preset eases out of the orbit using the shorter arc.
      if(!page || !state.free) {
        const phase=wide*(.158*t+.27*sin(t*.38));
        const rate=!tracking || !page || state.instant ? 1 : 1-Math.exp(-8*(state.animationDt ?? .016));
        sweep=shortest(sweep+shortest(phase-sweep)*rate);
        pullback=lerp(pullback,wide,rate);
      }
      const theta=yaw+sweep;
      let orbit=Math.atan2(-sin(theta),-cos(theta));
      if(tracking && blend<1 && Math.abs(orbit-lastOrbit)>PI)orbit+=Math.sign(lastOrbit-orbit)*2*PI;
      lastOrbit=orbit;
      let pitchAngle=min(1.55,pitch+.099*split+mobile*.111*max(0,1-pitch*1.5)
        +pullback*(.206+.153*sin(.28*t)));
      let dist=lerp((10.94+pullback*(6.8+2.3*cos(.34*t)))*(1+split*(.438-.065*mobile)),3.91,detail)*zoom;
      let dx=lerp(.098,.078,mobile)*(1-split)*(1-detail);
      let dy=lerp(-.057,-.068,mobile)-.017*split;
      if(!page){dx*=.14;dy*=.14;}
      if(page || game.row[58]) {
        boarding={orbit:shortest(orbit),pitchAngle,dist,dx,dy};
      } else if(boarding) {
        ({orbit,pitchAngle,dist,dx,dy}=boarding);
      }
      const d=lerp(Math.hypot(side,back,rise),dist,blend);
      const el=lerp(Math.atan2(rise,Math.hypot(side,back)),pitchAngle,blend);
      const az=lerp(Math.atan2(side,back),orbit,blend);
      if(!tracking || state.instant)follow.copy(game.attitude);
      else {
        const elapsed=auto ? state.dt : state.animationDt;
        if(elapsed>0)follow.slerp(game.attitude,1-Math.exp(-elapsed*(auto?1.45:8)));
      }
      tracking=true;
      rotation.copy(game.attitude).slerp(follow,blend);
      camera.position.set(d*sin(az)*cos(el),d*sin(el),d*cos(az)*cos(el)).applyQuaternion(rotation);
      camera.up.set(0,1,0).applyQuaternion(rotation);
      target.set(side*(1-blend),lerp(rise,.14*split,blend),0).applyQuaternion(rotation);
      if(detail)target.lerp(drone.hull.optics.getWorldPosition(new T.Vector3()),detail*blend);
      camera.lookAt(target);
      const scale=max(1,(1.69-.12*mobile)/aspect);
      camera.fov=360/PI*Math.atan(lerp(ty,.3057*scale,blend));
      camera.setViewOffset(w,h,-w*dx*blend,-h*dy*blend,w,h);
      camera.updateProjectionMatrix();
    }
    function draw(state) {
      const {travel,yaw,pitch,zoom,detail=0}=state;
      const split=state.game?0:state.split;
      const game=state.game||state.demo;
      const ptr=game?0:L.api.miner_tour(travel);
      const tour=ptr?new Float64Array(L.api.memory.buffer,ptr,10).slice():null;
      drone.pose(travel,split,game,tour);
      drone.hull.frame.visible=!game||!game.optics;
      if(game){
        const blend=state.game?game.preview:1;
        liveCamera(state,game,blend);
        camera.updateMatrixWorld();
        mine.draw(game,null,game.elapsed,camera,blend,split);
        background(camera,true,clamp((1.23-w/h)*1.65,0,1),blend);
        renderer.render(scene,camera);
        return;
      }
      tracking=false;
      boarding=null;
      camera.up.set(0,1,0);
      mine.draw(null,!split&&!detail?tour:null,travel,camera);

      const aspect = w / h;
      const mobile = clamp((1.23 - aspect) * 1.65, 0, 1);
      const t = travel / 6;
      const angle = yaw + .045 * sin(t * PI / 4) * (1 - detail);
      const tilt = min(1.56, pitch + .008 * sin(t * PI / 4) + .099 * split
        + mobile * .111 * max(0, 1 - pitch * 1.5));
      // Widen the vertical field of view to frame the drone on a phone.
      const scale = max(1, (1.69 - .12 * mobile) / aspect);
      camera.fov = 360 / PI * Math.atan(.3057 * scale);
      const distance = lerp((10.66 + .29*cos(t*PI/2)) * (1 + split * (.438 - .065*mobile)), 3.91, detail) * zoom;
      target.set(0, 2.565 + split * .14, 0);
      if (detail) {
        const pod = drone.hull.optics.getWorldPosition(new T.Vector3());
        target.lerp(pod, detail);
      }
      camera.position.set(distance * sin(angle) * cos(tilt),
        distance * sin(tilt), distance * cos(angle) * cos(tilt)).add(target);
      camera.lookAt(target);
      const dx = lerp(.098, .078, mobile) * (1 - split) * (1 - detail);
      const dy = lerp(-.057, -.068, mobile) - .017 * split;
      camera.setViewOffset(w, h, -dx * w, -dy * h, w, h);
      camera.updateProjectionMatrix();
      background(camera,false,mobile);
      renderer.render(scene, camera);
    }
    return { resize, draw, drone, camera, renderer, get quality() { return resolution; } };
  }
  L.stage = stage;
})(window.Lunar, window.Cell3D);
