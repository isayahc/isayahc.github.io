// The mission state comes from the same WASM instance that drives the six legs.
(function (L, T) {
  'use strict';
  if (!T) return;
  const { PI, sin, cos, min, max } = Math;
  const tau = 2 * PI;
  const vector = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = v => min(1, max(0, v));
  function group(parent) {
    const g = new T.Group();
    parent.add(g);
    return g;
  }
  function metal(color, metalness = .55, roughness = .38) {
    return new T.MeshStandardMaterial({ color, metalness, roughness });
  }
  function light(color) {
    return new T.MeshBasicMaterial({ color, toneMapped: false });
  }
  function mesh(parent, geometry, material, x, y, z) {
    const part = new T.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = !material.isMeshBasicMaterial;
    parent.add(part);
    return part;
  }
  function drum(parent, material, r, h, y, top = r, steps = 24) {
    return mesh(parent, new T.CylinderGeometry(top, r, h, steps), material, 0, y, 0);
  }
  function box(parent, material, w, h, d, x, y, z) {
    return mesh(parent, new T.BoxGeometry(w, h, d), material, x, y, z);
  }
  function hoop(parent, material, r, y, thickness = .019) {
    const m = mesh(parent, new T.TorusGeometry(r, thickness, 5, 64), material, 0, y, 0);
    m.rotation.x = PI / 2;
    return m;
  }
  function halo(parent, color, diameter, y, opacity, flat = false) {
    const options = {
      map: L.glow(), color, blending: T.AdditiveBlending, depthWrite: false,
      transparent: true, opacity, toneMapped: false
    };
    const m = flat
      ? mesh(parent, new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial(options), 0, y, 0)
      : new T.Sprite(new T.SpriteMaterial(options));
    if (flat) m.rotation.x = -PI / 2;
    else { parent.add(m); m.position.y = y; }
    m.scale.setScalar(diameter);
    return m;
  }

  // Each prismatic vein shares one mesh. A smooth emissive gradient still leaves
  // the individual faces legible against the sunlit terrain.
  function prismCluster() {
    const xyz = [], colors = [];
    const facet = (a, b, c, shade) => {
      for (const v of [a, b, c]) {
        xyz.push(...v.slice(0, 3));
        const h = v[3];
        colors.push(shade * (.014 + h ** 5 * .92), shade * (.12 + 1.07 * h), shade * (.33 + .89 * h));
      }
    };
    for (let i = 0; i < 12; i++) {
      const phi = 2.4 * i;
      const offset = i === 0 ? 0 : .28 + .046 * i;
      const height = i === 0 ? 2 : 1.48 - .075 * i + .14 * sin(i * 9);
      const wide = i === 0 ? .35 : .232 - .006 * i;
      const tilt = i === 0 ? .06 : .14 + .016 * i;
      function point(j, y, r) {
        const a = j * tau / 5 + phi;
        const d = offset + y * tilt;
        return [sin(phi) * d + cos(a) * r, y * height, cos(phi) * d + sin(a) * r, y];
      }
      for (let j = 0; j < 5; j++) {
        const a = point(j, 0, wide * .68), b = point(j + 1, 0, wide * .68);
        const c = point(j, .75, wide), d = point(j + 1, .75, wide);
        const tint = .68 + .32 * sin(phi + j * 1.9);
        facet(a, c, b, tint);
        facet(b, c, d, tint * 1.14);
        facet(c, point(0, 1, 0), d, .97 + .43 * cos(j * 4 + i));
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  // Combine fixed hardware by material once. The launcher and pad remain separate
  // so the loaded vehicle can lift off without rebuilding geometry.
  function combine(assembly) {
    const sets = new Map();
    const parts = [];
    assembly.updateMatrixWorld();
    const inv = assembly.matrixWorld.clone().invert();
    assembly.traverse(obj => {
      if (!obj.isMesh || obj.material.transparent) return;
      const geo = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      geo.applyMatrix4(inv.clone().multiply(obj.matrixWorld));
      if (!sets.has(obj.material)) sets.set(obj.material, []);
      sets.get(obj.material).push(geo);
      parts.push(obj);
    });
    for (const obj of parts) obj.removeFromParent();
    for (const [material, geometries] of sets) {
      mesh(assembly, T.mergeGeometries(geometries), material, 0, 0, 0);
      geometries.forEach(g => g.dispose());
    }
  }

  function miningField(scene, rover) {
    const steel = metal(0x627486), dark = metal(0x17202d);
    const ivory = metal(0xe2e4dd, .21), orange = metal(0xff5b0b, .28);
    const amber = light(0xff9c41), ice = light(0x82f9ff), white = light(0xfff3ca);
    const gem = prismCluster();
    const cut = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false });
    const basalt = new T.IcosahedronGeometry(1, 0);
    function deposit() {
      const root = group(scene), vein = group(root);
      for (let i = 0; i < 7; i++) {
        const a = i * tau / 7;
        const stone = mesh(root, basalt, i % 3 ? dark : steel, .68 * sin(a), -.07, .68 * cos(a));
        stone.scale.set(.5, .34 + .13 * sin(i * 4), .42);
        stone.rotation.y = a;
      }
      mesh(vein, gem, cut, 0, .045, 0);
      halo(vein, 0x00ceff, 5.8, .13, .65, true);
      halo(vein, 0x42dcff, 3.3, .87, .32);
      const ring = hoop(root, ice, 1.47, .08, .018);
      return { root, vein, ring };
    }
    const ores = Array.from({ length: 3 }, deposit);
    // A small three-legged return vehicle with a separate circular landing pad.
    const base = group(scene), rocket = group(base);
    drum(base, dark, 2.03, .28, .035, 1.94, 12);
    drum(base, steel, 1.87, .08, .21, 1.84, 12);
    drum(base, dark, 1.59, .04, .264, 1.55, 12);
    hoop(base, amber, 1.67, .288, .034);
    hoop(base, amber, 2.33, .08, .021);
    halo(base, 0xff6d12, 8.7, .12, .63, true);
    for (let i = 0; i < 12; i++) {
      const leg = group(base);
      leg.rotation.y = tau * i / 12;
      box(leg, i % 3 ? ivory : amber, .24, .038, .18, 0, .27, 1.74);
      if (i % 3 === 0) {
        box(leg, orange, .42, .34, .47, 0, .16, 2.04);
        box(leg, white, .24, .045, .17, 0, .348, 2.04);
      }
    }
    drum(rocket, dark, .54, .57, .69, .32);
    drum(rocket, orange, .62, .34, 1.04, .78);
    drum(rocket, ivory, .78, 1.07, 1.73);
    drum(rocket, orange, .79, .21, 2.15);
    drum(rocket, dark, .79, .35, 2.43, .69);
    drum(rocket, ivory, .69, .77, 2.99, .22);
    drum(rocket, orange, .23, .21, 3.47, .06);
    drum(rocket, white, .03, .36, 3.69);
    for (const y of [1.16, 1.25, 2.3, 2.62]) hoop(rocket, steel, y > 2.5 ? .68 : .79, y, .035);
    for (let i = 0; i < 3; i++) {
      const fin = group(rocket);
      fin.rotation.y = tau * i / 3 + PI;
      box(fin, orange, .19, 1.31, .45, 0, 1.24, .87).rotation.x = -.36;
      box(fin, steel, .105, 1.19, .11, 0, .846, 1.03).rotation.x = -.58;
      box(fin, dark, .52, .086, .32, 0, .34, 1.34);
      box(fin, amber, .34, .077, .044, 0, 2.45, .762);
    }
    rocket.removeFromParent();
    combine(base);
    combine(rocket);
    base.add(rocket);
    const exhaust = group(rocket);
    drum(exhaust, amber, .04, 2.9, -1.06, .48);
    drum(exhaust, white, .026, 1.86, -.53, .45);
    halo(exhaust, 0xff8f27, 4, -.46, .98);

    const bins = [0, 1, 2].map(i => {
      const tank = group(rover.hull.lid);
      tank.position.set((i - 1) * .22, .36, -.593);
      box(tank, dark, .218, .245, .642, 0, 0, 0);
      const bar = box(tank, ice, .15, .046, .485, 0, .128, 0);
      for (const side of [-1, 1]) box(tank, steel, .205, .286, .063, 0, 0, side * .27);
      return { tank, bar };
    });

    const head = group(rover.hull.scanner);
    drum(head, steel, .093, .79, .571);
    drum(head, orange, .149, .128, .924);
    const emitter = group(head);
    emitter.position.y = 1;
    box(emitter, dark, .29, .25, .53, 0, 0, .075);
    box(emitter, ice, .17, .15, .05, 0, 0, .35);
    const jet = group(scene);
    const shaft = group(jet);
    const core = drum(shaft, light(0xf5ffff), .032, 1, .5);
    const shell = drum(shaft, new T.MeshBasicMaterial({
      color: 0x22eeff, transparent: true, opacity: .38, blending: T.AdditiveBlending,
      depthWrite: false, toneMapped: false
    }), .108, 1, .5);
    const flare = halo(jet, 0x46efff, 3.86, 0, 1);
    const flash = halo(jet, 0xffffff, 1.07, 0, 1);
    const up = vector(0, 1, 0), aim = vector(), source = vector(), delta = vector();
    const dust = new T.BufferGeometry();
    const motes = new T.BufferAttribute(new Float32Array(3 * 58), 3);
    dust.setAttribute('position', motes);
    const sparks = new T.Points(dust, new T.PointsMaterial({
      size: .118, color: 0xb6ffff, blending: T.AdditiveBlending, transparent: true,
      depthWrite: false, toneMapped: false
    }));
    sparks.frustumCulled = false;
    jet.add(sparks);
    function beam(vein, time) {
      aim.copy(vein.root.position);
      aim.y += .99 * vein.vein.scale.y + .24 + .11 * sin(time * 8);
      aim.x += .14 * cos(time * 9);
      emitter.lookAt(aim);
      emitter.localToWorld(source.set(0, 0, .36));
      delta.subVectors(aim, source);
      shaft.position.copy(source);
      shaft.scale.y = delta.length();
      shaft.quaternion.setFromUnitVectors(up, delta.normalize());
      flare.position.copy(aim);
      flash.position.copy(aim);
      core.scale.x = core.scale.z = 1 + .23 * sin(time * 57);
      shell.material.opacity = .43 + .19 * sin(time * 37);
      for (let i = 0; i < motes.count; i++) {
        const t = (time * 1.63 + i * .38197) % 1;
        const a = i * 9.32, r = t * (.53 + .63 * (1 + cos(i * 441)));
        motes.setXYZ(i, aim.x + r * sin(a), aim.y + (1.7 + sin(a)) * t - 3.2 * t * t, aim.z + r * cos(a));
      }
      motes.needsUpdate = true;
    }
    function draw(game, tour, time) {
      base.visible = !!game;
      const flying = game && game.launch > .5;
      const target = game ? game.target : 0;
      jet.visible = !!(game ? game.beam : tour && tour[5]);
      const rise = game ? 1 : tour ? min(clamp(tour[1] / .2), clamp((1.94 - tour[1]) / .36)) : 0;
      head.visible = rise > 0;
      head.scale.setScalar(rise);
      for (const [i, bin] of bins.entries()) {
        bin.tank.visible = !!game;
        bin.bar.visible = !!game && i < game.cargo && game.launch < .5;
      }
      for (let i = 0; i < ores.length; i++) {
        const o = ores[i];
        const site = game?.sites[i];
        o.root.visible = !!game || (!!tour && i === 0);
        if (!o.root.visible) continue;
        const x = game ? site.x - game.x : tour[2], z = game ? site.z - game.z : tour[3];
        const y = game ? L.api.sample_height(site.x, site.z) * game.grade : L.api.sample_height(x, z + tour[0]);
        const fraction = game ? site.fraction : tour[4];
        o.root.position.set(x, y, z);
        const scale = game ? 1 : .82 * clamp((2.51 - Math.abs(z - .38)) / 1.45);
        o.root.visible = scale > 0;
        o.root.scale.setScalar(scale);
        o.vein.visible = fraction < 1;
        o.vein.scale.set(1 - .44 * fraction, 1 - .71 * fraction, 1 - .44 * fraction);
        o.ring.visible = !!game && target === i;
        o.ring.scale.setScalar(1 + .056 * sin(time * 4));
        if (game && fraction === 1) o.root.scale.y = .18;
      }
      if (game) {
        const dock = game.sites[3];
        base.position.set(dock.x - game.x, L.api.sample_height(dock.x, dock.z) * game.grade, dock.z - game.z);
        rocket.position.y = flying ? (game.launch - .5) ** 2 * 5.5 : 0;
        exhaust.visible = flying;
        exhaust.scale.y = .93 + .09 * sin(time * 49);
      }
      if (jet.visible) beam(ores[target], time);
      else emitter.rotation.set(0, 0, 0);
    }
    return { draw };
  }
  L.miningField = miningField;
})(window.Lunar, window.Cell3D);
