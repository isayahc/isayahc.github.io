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
    const camera = new T.PerspectiveCamera(34, 1, .07, 160);
    scene.environment = L.reflections();
    scene.environmentIntensity = .74;
    scene.fog = new T.FogExp2(0x1b293d, .013);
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
    const ground = L.terrain(scene);
    const drone = L.assemble(scene, ground);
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
    function draw(state) {
      const { travel, yaw, pitch, split, zoom, detail = 0 } = state;
      const game = state.game;
      const tour = game ? null : new Float64Array(L.api.memory.buffer, L.api.miner_tour(travel), 10).slice();
      ground.move(game ? game.z : tour[0], game);
      drone.pose(travel, split, game, tour);
      mine.draw(game, !split && !detail ? tour : null, game ? game.elapsed + game.launch : travel);
      if (game) {
        // North stays at the top. The drone can turn under the camera without rotating the inputs.
        const mobile = clamp(1.28 - w / h, 0, 1);
        const pitch = 1.065 + mobile * .085;
        const distance = 20.2 + mobile * 2.1;
        const zoom = Math.max(.435, .372 / (w / h));
        camera.clearViewOffset();
        camera.aspect = w / h;
        camera.fov = 360 / PI * Math.atan(zoom);
        const focus = Math.max(0, game.y - 1.72);
        camera.position.set(0, focus + distance * sin(pitch), distance * cos(pitch));
        camera.lookAt(0, focus, 0);
        camera.updateProjectionMatrix();
        ground.skyPosition(camera, .71, .11, 11);
        renderer.render(scene, camera);
        return;
      }
      const aspect = w / h;
      const mobile = clamp((1.23 - aspect) * 1.65, 0, 1);
      const t = travel / 6;
      const angle = yaw + .045 * sin(t * PI / 4) * (1 - detail);
      const tilt = min(1.56, pitch + .008 * sin(t * PI / 4) + .099 * split
        + mobile * .111 * max(0, 1 - pitch * 1.5));
      // Widen the vertical field of view on a phone instead of retreating into the hills.
      const scale = max(1, (1.69 - .295 * mobile) / aspect);
      camera.fov = 360 / PI * Math.atan(.3057 * scale);
      // Ease the tracking shot wider as the drone stops beside a deposit.
      const visit = tour && !split ? max(0, 1 - Math.abs(tour[3] - .70) / 2.55) : 0;
      const pullBack = visit * visit * (3 - 2 * visit);
      const distance = lerp((9.08 + 2.91 * pullBack) * (1 + split * (.62 - .066 * mobile)), 3.91, detail) * zoom;
      target.set(0, 2.565 + split * .14, 0);
      if (detail) {
        const pod = drone.hull.optics.getWorldPosition(new T.Vector3());
        target.lerp(pod, detail);
      }
      camera.position.set(distance * sin(angle) * cos(tilt),
        distance * sin(tilt), distance * cos(angle) * cos(tilt)).add(target);
      camera.lookAt(target);
      const dx = lerp(.065, .029, mobile) * (1 - split) * (1 - detail);
      const dy = lerp(-.057, -.068, mobile) - .017 * split;
      camera.setViewOffset(w, h, -dx * w, -dy * h, w, h);
      camera.updateProjectionMatrix();
      ground.skyPosition(camera, .416 + Math.atan((.13 + .063 * mobile) * clamp(aspect, 1.105, 2.1)),
        .063 + .14 * mobile, 9.65 + 6.8 * mobile);
      renderer.render(scene, camera);
    }
    return { resize, draw, drone, ground, camera, renderer, get quality() { return resolution; } };
  }
  L.stage = stage;
})(window.Lunar, window.Cell3D);
