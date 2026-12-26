// MA-07. All distances in scene units. Up is Y, the vehicle advances along +Z.
window.Lunar = window.Lunar || {};
window.Lunar.ready = (async function (L, T) {
  'use strict';
  if (!T) return;
  const { PI, sin, cos } = Math;
  const bundle = window.MA07;
  const unpack = data => Uint8Array.from(atob(data), c => c.charCodeAt(0));
  let api;
  try {
    api = new WebAssembly.Instance(new WebAssembly.Module(unpack(bundle.wasm))).exports;
  } catch (error) {
    // Same Rust binary translated ahead of time. Only request it if needed.
    if (window.offlineFlight) window.FlightCore = window.offlineFlight();
    if (!window.FlightCore) {
      await new Promise(resolve => {
        const script = document.createElement('script');
        script.src = 'lunar/flight-js.js?v=' + bundle.sha256;
        script.onload = script.onerror = resolve;
        document.head.appendChild(script);
      });
    }
    api = window.FlightCore;
    if (!api) {
      console.error('The MA-07 flight engine could not be loaded', error);
      return;
    }
  }
  const [length, rowSize, linkCount, output, ...layout] = new Float64Array(api.memory.buffer, api.model(), 8);
  if (linkCount !== bundle.nodes.length) throw new Error('Mismatched FormaRust snapshot and binary');
  const tau = 2 * PI;
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  function node(parent, x = 0, y = 0, z = 0) {
    const group = new T.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  }
  // One vertex stream per rigid link, with per-vertex metalness and roughness.
  // The beveled covers, mechanical hardware and hoses share a draw call.
  const coating = new T.MeshStandardMaterial({ vertexColors: true });
  coating.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 finish;\n' + shader.vertexShader
      .replace('#include <uv_vertex>', 'finish = uv;');
    shader.fragmentShader = 'varying vec2 finish;\n' + shader.fragmentShader
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = finish.x;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = finish.y;');
  };
  function paint(hex, metallic = .35, rough = .34) {
    return { color: new T.Color(hex), metallic, rough };
  }
  const orange = paint(0xff6108, .26, .29);
  const ochre = paint(0xc63604, .34, .32);
  const white = paint(0xf1ede1, .2, .39);
  const pearl = paint(0xb7bec2, .47, .32);
  const black = paint(0x101316, .24, .48);
  const rubber = paint(0x070a0c, .06, .63);
  const alloy = paint(0x3e484f, .73, .34);
  const graphite = paint(0x252c32, .66, .38);
  const steel = paint(0x9ba6b0, .88, .26);
  const silver = paint(0xe9e8e5, .94, .16);
  const gold = paint(0xe69438, .85, .25);
  const glass = paint(0x0c2441, .73, .08);
  const insulator = paint(0xfba71b, .24, .34);
  const dummy = new T.Object3D();
  const block = new T.BoxGeometry();
  const cache = new Map();
  function cached(key, create) {
    if (!cache.has(key)) cache.set(key, create());
    return cache.get(key);
  }
  function batch(parent, build) {
    const parts = [];
    function part(shape, mat, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      const geo = shape.index ? shape.toNonIndexed() : shape.clone();
      geo.applyMatrix4(dummy.matrix);
      const count = geo.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const finish = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        mat.color.toArray(colors, i * 3);
        finish[i * 2] = mat.metallic;
        finish[i * 2 + 1] = mat.rough;
      }
      geo.setAttribute('color', new T.BufferAttribute(colors, 3));
      geo.setAttribute('uv', new T.BufferAttribute(finish, 2));
      parts.push(geo);
    }
    function box(m, w, h, d, x, y, z, r = 0, rz = 0, ry = 0, rx = 0) {
      if (!r) return part(block, m, x, y, z, rx, ry, rz, w, h, d);
      const shape = cached([w, h, d, r].join(), () => new T.RoundedBoxGeometry(w, h, d, 1, r));
      part(shape, m, x, y, z, rx, ry, rz);
    }
    function drum(m, radius, length, x, y, z, axis = 'y', n = 24, taper = 1) {
      const shape = cached('c' + n + '/' + taper, () => new T.CylinderGeometry(taper, 1, 1, n));
      part(shape, m, x, y, z, axis === 'z' ? PI / 2 : 0, 0, axis === 'x' ? -PI / 2 : 0,
        radius, length, radius);
    }
    function ring(m, radius, thickness, x, y, z, axis = 'z', n = 32) {
      const shape = cached('r' + radius + '/' + thickness + '/' + n,
        () => new T.TorusGeometry(radius, thickness, 6, n));
      part(shape, m, x, y, z, axis === 'y' ? PI / 2 : 0, axis === 'x' ? PI / 2 : 0);
    }
    function cable(m, radius, points, steps = 16) {
      const curve = new T.CatmullRomCurve3(points.map(p => vec(...p)));
      part(new T.TubeGeometry(curve, steps, radius, 7), m, 0, 0, 0);
    }
    function fasteners(x, y, z, dist, size, n, side) {
      for (let i = 0; i < n; i++) {
        const a = (i + .5) * tau / n;
        const px = x + cos(a) * dist, py = y + sin(a) * dist;
        drum(steel, size, .012, px, py, z, 'z', 8);
        drum(black, size * .56, .004, px, py, z + side * .007, 'z', 6);
      }
    }
    build({ box, drum, ring, cable, fasteners, part });
    const mesh = new T.Mesh(T.mergeGeometries(parts), coating);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  const decals = new Map();
  function mark(parent, label, w, h, x, y, z, ry = 0, rx = 0, rz = 0, color = '#161c22') {
    const key = label + color;
    if (!decals.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = '900 106px Arial, sans-serif';
      ctx.fillText(label, 256, 70, 501);
      const map = new T.CanvasTexture(canvas);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      decals.set(key, new T.MeshStandardMaterial({
        map, transparent: true, depthWrite: false, roughness: .49, polygonOffset: true, polygonOffsetFactor: -1
      }));
    }
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), decals.get(key));
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz, 'YXZ');
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function lamp(parent, x, y, z, w, h, color, halo) {
    const light = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color, toneMapped: false }));
    light.position.set(x, y, z);
    if (z < 0) light.rotation.y = PI;
    parent.add(light);
    if (halo) {
      const flare = new T.Sprite(new T.SpriteMaterial({
        color, map: L.glow(), transparent: true, blending: T.AdditiveBlending,
        depthWrite: false, toneMapped: false, opacity: .69
      }));
      flare.scale.set(halo * 1.7, halo, 1);
      flare.position.set(x, y, z + .018);
      parent.add(flare);
    }
  }

  // Read the exact workbench tessellations, stored in integer micrometers.
  // The vertex shader also draws cosmetic fasteners, cable routing, lights and markings.
  function loadCad(group, name) {
    const palette = { black, steel, graphite, orange, white, rubber, alloy, ochre, gold, silver };
    batch(group, ({ part }) => {
      for (const item of bundle.groups[name]) {
        const bytes = unpack(item.mesh);
        const xyz = new Int32Array(bytes.buffer, 0, 3 * item.vertices);
        const indices = new Uint16Array(bytes.buffer, xyz.byteLength);
        const positions = new Float32Array(indices.length * 3);
        for (let i = 0; i < indices.length; i++) {
          for (let j = 0; j < 3; j++) positions[i * 3 + j] = xyz[indices[i] * 3 + j] / 1e6;
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(positions, 3));
        geo.computeVertexNormals();
        for (const [x, y, z] of item.centers) part(geo, palette[item.finish], x / 1000, y / 1000, z / 1000);
      }
    });
  }


  // Machined solids come from the workbench. The smaller hoses, instruments,
  // insulation and surface markings are visual details on the same rigid groups.
  function hardware(h) {
    batch(h.frame, ({ box, drum, cable, ring }) => {
      for (const s of [-1, 1]) {
        for (const side of [-1, 1]) {
          const z = side * .993;
          box(black, .388, .37, .389, 1.327 * s, .012, z, .035);
          for (const t of [-1, 1]) {
            const zz = z + t * .081;
            drum(silver, .038, .038, 1.35 * s, .208, zz, 'y', 8);
            drum(black, .019, .008, 1.35 * s, .228, zz, 'y', 6);
          }
          cable(alloy, .082, [[s * 1.06, -.22, .37 * side], [s * 1.38, -.26, .62 * side], [s * 1.8, -.17, z]], 5);
          for (const d of [-1, 1]) {
            cable(d < 0 ? black : gold, .032, [[s * 1.09, .082 + d * .058, side * .38],
              [s * 1.38, .206 + d * .051, side * .49],
              [s * 1.59, .245 + d * .051, side * .75], [s * 1.82, .126 + d * .06, z]], 11);
          }
          cable(graphite, .053, [[s * .77, -.226, 1.09 * side], [s * 1.28, -.206, 1.208 * side], [s * 1.69, .013, 1.18 * side]], 7);
        }
        box(black, .059, .391, .996, s * 1.28, .092, 0, .026);
        for (let j = -5; j <= 5; j++) {
          box(alloy, .081, .296, .031, s * 1.291, .095, j * .077, 0, 0, 0, -.29);
        }
        drum(steel, .125, 1.27, s * .676, -.454, -.11, 'z');
        drum(gold, .132, .81, s * .676, -.454, -.11, 'z');
        for (const z of [-.442, .249]) ring(black, .126, .024, s * .676, -.454, z);
      }
      for (let i = -4; i <= 4; i++) box(alloy, .066, .065, .47, i * .12, -.418, -.645);
    });
    batch(h.cap, ({ box, drum, cable }) => {
      box(black, 1.515, .212, .036, 0, .001, 1.133, .014);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) box(steel, .038, .129, .046, s * (.657 - i * .059), 0, 1.144, 0, -.3);
        for (const z of [-.83, .83]) drum(black, .048, .029, s * .81, .177, z, 'y', 8);
        box(orange, .107, .278, .974, s * 1.095, .02, -.015, .033);
        cable(steel, .024, [[s * .969, .126, .22], [s * 1.143, .246, .151],
          [s * 1.143, .246, -.151], [s * .969, .126, -.22]], 10);
      }
    });
    mark(h.cap, 'MAPPED ASSEMBLY', .846, .11, 0, .001, 1.154, 0, 0, 0, '#f5f5e8');
    for (const s of [-1, 1]) {
      mark(h.cap, 'MA · 07', .606, .132, s * 1.152, .011, 0, s * PI / 2);
    }
    batch(h.hatch, ({ box, drum, ring }) => {
      for (let i = -3; i <= 3; i++) for (let j = -4; j <= 4; j++) {
        box(glass, .116, .016, .128, i * .124, .117, -.085 + j * .134);
      }
      for (const s of [-1, 1]) {
        box(graphite, .245, .048, .613, s * .736, .092, .151, .018);
        for (let j = -5; j <= 5; j++) box(alloy, .209, .026, .018, s * .736, .126, .14 + j * .05);
        for (const z of [-.68, .68]) drum(silver, .048, .025, s * .652, .071, z, 'y', 6);
      }
      drum(black, .134, .091, .72, .116, -.473);
      ring(steel, .108, .019, .72, .162, -.473, 'y');
      drum(steel, .025, .531, .72, .422, -.473);
      drum(white, .019, .351, .72, .82, -.473);
      drum(orange, .039, .075, .72, .972, -.473);
    });
    mark(h.hatch, '07', .45, .244, 0, .069, .784, 0, -PI / 2);
    batch(h.antenna, ({ drum, ring, box }) => {
      drum(graphite, .077, .325, 0, .136, 0);
      box(black, .137, .168, .136, 0, .289, 0, .039);
      drum(pearl, .088, .146, 0, .412, 0, 'y', 28, 3.66);
      drum(white, .319, .019, 0, .492, 0, 'y', 32);
      ring(orange, .315, .018, 0, .49, 0, 'y');
      drum(graphite, .02, .225, 0, .592, 0);
      drum(silver, .054, .068, 0, .718, 0);
    });
    batch(h.optics, ({ drum, ring, fasteners, part, box }) => {
      ring(steel, .292, .022, 0, 0, .467);
      ring(black, .237, .046, 0, 0, .457);
      ring(gold, .203, .009, 0, 0, .477);
      drum(black, .219, .108, 0, 0, .403, 'z', 40);
      part(new T.SphereGeometry(1, 40, 20), glass, 0, 0, .438, 0, 0, 0, .196, .196, .095);
      fasteners(0, 0, .303, .337, .017, 12, 1);
      for (const s of [-1, 1]) {
        const x = s * .55;
        drum(black, .164, .116, x, 0, .202, 'z');
        ring(silver, .131, .017, x, 0, .259);
        ring(orange, .102, .009, x, 0, .266);
        drum(glass, .087, .029, x, 0, .262, 'z');
        box(graphite, .11, .279, .088, s * .755, 0, .186, .02);
        for (const y of [-.199, .199]) drum(steel, .018, .015, s * .557, y, .195, 'z', 6);
      }
    });
    for (const s of [-1, 1]) {
      for (const y of [-.079, 0, .079]) lamp(h.optics, s * .755, y, .234, .069, .035, 0xbdf6ff, y ? .089 : .293);
      lamp(h.optics, s * .55 - .018, .031, .28, .033, .024, 0x81ebff, .105);
    }
    lamp(h.optics, -.062, .073, .531, .032, .029, 0xc1ffff, .115);
    lamp(h.optics, -.021, .046, .537, .017, .017, 0x5edcff);
    batch(h.cargo, ({ box, drum }) => {
      for (const x of [-.511, 0, .511]) {
        box(black, .383, .035, .361, x, .43, 0, .023);
        for (const s of [-1, 1]) box(steel, .039, .618, .442, x + s * .146, .149, 0, .015);
        drum(black, .098, .15, x, 0, -.313, 'z');
        drum(steel, .061, .031, x, 0, -.391, 'z');
      }
    });
    for (const x of [-.51, 0, .51]) lamp(h.cargo, x, .192, -.305, .286, .039, 0xff491a, .211);
    batch(h.skids, ({ box, cable }) => {
      for (const x of [-.94, .94]) for (const s of [-1, 1]) {
        cable(steel, .051, [[x, 0, .91 * s], [x * .92, .24, .781 * s], [x * .733, .74, .628 * s]], 5);
        cable(graphite, .074, [[x * .933, .201, .802 * s], [x * .827, .489, .703 * s], [x * .729, .73, .63 * s]], 4);
        box(orange, .19, .139, .293, x, .017, .854 * s, .032);
        box(black, .137, .043, .667, x, .072, .264 * s);
      }
    });
    batch(h.laser, ({ ring, drum }) => {
      drum(steel, .144, .559, 0, -.216, .062, 'x');
      for (const s of [-1, 1]) ring(black, .119, .017, s * .284, -.216, .062, 'x');
    });
  }

  function pod(engine, bell) {
    batch(engine, ({ drum, box, ring, cable }) => {
      drum(black, .226, .078, 0, .585, 0);
      drum(steel, .131, .059, 0, .627, 0);
      drum(graphite, .079, .06, 0, .635, 0, 'y', 8);
      for (let i = 0; i < 12; i++) {
        const a = i * tau / 12;
        drum(silver, .022, .026, .315 * cos(a), .59, .315 * sin(a), 'y', 6);
      }
      ring(alloy, .399, .022, 0, .514, 0, 'y');
      for (const s of [-1, 1]) {
        box(black, .335, .314, .028, 0, .012, s * .465, .012);
        for (let j = -2; j <= 2; j++) box(alloy, .266, .021, .036, 0, .018 + .052 * j, s * .476);
        box(graphite, .021, .116, .337, s * .465, -.114, 0);
        cable(gold, .019, [[s * .278, .482, .341],[s * .397, .265, .349],[s * .399, -.264, .341],[s * .342, -.425, .263]], 8);
        for (let i = -1; i <= 1; i++) {
          box(black, .041, .143, .014, .078 * i, .373, s * .476, 0, -.43);
        }
      }
    });
    batch(bell, ({ drum, ring }) => {
      drum(graphite, .372, .305, 0, -.298, 0, 'y', 32, .604);
      for (let i = 0; i < 6; i++) ring(i % 2 ? steel : alloy, .25 + .023 * i, .011, 0, -.17 - i * .046, 0, 'y');
      drum(black, .348, .019, 0, -.475, 0);
      ring(gold, .352, .015, 0, -.471, 0, 'y');
      ring(graphite, .321, .022, 0, .064, 0, 'y');
    });
  }

  // The local +Y axis of a plume points toward its outlet.
  function exhaust(parent, position, out, radius, color) {
    const root = node(parent, ...position);
    const axis = vec(0, -1, 0);
    root.quaternion.setFromUnitVectors(axis, vec(...out));
    const cone = new T.CylinderGeometry(radius, radius * 1.52, 1, 20, 1, true);
    const gradient = document.createElement('canvas');
    gradient.width = 8; gradient.height = 128;
    const ctx = gradient.getContext('2d');
    const fall = ctx.createLinearGradient(0, 0, 0, 128);
    fall.addColorStop(0, '#ffffff');
    fall.addColorStop(.12, '#ffffff91');
    fall.addColorStop(.47, '#ffffff23');
    fall.addColorStop(1, '#ffffff00');
    ctx.fillStyle = fall; ctx.fillRect(0, 0, 8, 128);
    const plume = new T.Mesh(cone, new T.MeshBasicMaterial({
      color, map: new T.CanvasTexture(gradient), transparent: true, depthWrite: false,
      side: T.DoubleSide, blending: T.AdditiveBlending, toneMapped: false
    }));
    plume.position.y = -.5;
    root.add(plume);
    const core = new T.Mesh(new T.CylinderGeometry(radius * .83, radius * .72, .043, 24), new T.MeshBasicMaterial({
      color: 0xc2f7ff, toneMapped: false
    }));
    core.position.y = -.022;
    root.add(core);
    const flare = new T.Sprite(new T.SpriteMaterial({
      color, map: L.glow(), transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      toneMapped: false
    }));
    parent.add(flare);
    flare.position.copy(root.position).addScaledVector(vec(...out), radius * .31);
    flare.scale.setScalar(radius * 6.6);
    return function fire(power, length) {
      root.visible = flare.visible = power > .002;
      if (!root.visible) return;
      root.scale.y = length * (.27 + power * .87);
      plume.material.opacity = .24 + .51 * power;
      flare.material.opacity = .49 + .43 * power;
    };
  }

  function assemble(scene) {
    const map = new Map();
    const links = bundle.nodes.map(([id, asset, parent]) => {
      const g = node(parent ? map.get(parent) : scene);
      g.name = id;
      map.set(id, g);
      loadCad(g, asset);
      return g;
    });
    const hull = Object.fromEntries(map);
    hardware(hull);
    const jets = [];
    for (let i = 0; i < 4; i++) {
      const x = i % 2 ? 1 : -1, z = i < 2 ? 1 : -1;
      const engine = hull['engine-' + (i + 1)], bell = hull['bell-' + (i + 1)];
      pod(engine, bell);
      batch(engine, ({ drum }) => {
        for (const [axis, side] of [['x', x], ['z', z]]) {
          const nozzle = (m, radius, height, d) => drum(m, radius, height,
            axis === 'x' ? side * d : 0, 0, axis === 'z' ? side * d : 0, axis, 16);
          nozzle(black, .134, .109, .529);
          nozzle(steel, .109, .043, .598);
          nozzle(rubber, .075, .018, .621);
        }
      });
      if (z > 0) lamp(engine, .17 * x, -.303, .483, .083, .028, x < 0 ? 0xff4337 : 0x81faff, .18);
      mark(engine, '07', .227, .125, x * .468, .141, 0, x * PI / 2);
      const main = exhaust(bell, [0, -.49, 0], [0, -1, 0], .276, 0x719fff);
      const dorsal = exhaust(engine, [0, .674, 0], [0, 1, 0], .077, 0x86d9ff);
      const lateral = exhaust(engine, [x * .631, 0, 0], [x, 0, 0], .068, 0xa4dbff);
      const longitudinal = exhaust(engine, [0, 0, z * .631], [0, 0, z], .068, 0xa4dbff);
      // In the overhead view the engine bells hide the top of each plume.
      // Let the glow spill down the exhaust column so a short burn is still visible.
      const spill = new T.Sprite(new T.SpriteMaterial({
        color: 0x5fa7ff, map: L.glow(), transparent: true, depthWrite: false,
        blending: T.AdditiveBlending, toneMapped: false
      }));
      bell.add(spill);
      spill.position.y = -1.28;
      jets.push((lift, fx, left, right, yaw, pitch, roll) => {
        lift += 220 * (pitch*z + roll*x);
        spill.visible = lift > 1;
        spill.scale.setScalar(1.36 + lift / 610);
        spill.material.opacity = Math.min(.86, lift / 530);
        main(lift / 480, 2.56);
        dorsal(-lift / 480, 1.57);
        lateral(-x * fx / 480, 2.79);
        longitudinal(-z * ((x < 0 ? left : right) / 240 + yaw*x), 3.17);
      });
    }
    const status = { speed: 0, range: 0, shots: 0 };
    function pose(time, split, game, tour) {
      const ptr = game ? api.miner_inspect(split) : api.frame_at(time, split);
      if (!ptr) throw new Error('Invalid MA-07 flight pose');
      const rows = new Float64Array(api.memory.buffer, ptr, output);
      for (let i = 0; i < links.length; i++) {
        const p = 6 * i;
        links[i].position.fromArray(rows, p);
        links[i].rotation.set(rows[p + 3], rows[p + 4], rows[p + 5], 'XYZ');
      }
      if (!game) {
        status.speed = tour[7];
        status.range = Math.hypot(tour[2], tour[3]);
        status.shots = Math.min(5, Math.max(0, Math.floor((tour[1] - .36) / .55) + 1));
      }
      const enabled = Math.max(0, 1 - 4 * split);
      const power = game ? game.jets : [tour[8], 0, -tour[9] * 12, tour[9] * 12];
      const torque = game ? game.row.subarray(52,55) : [0,0,0];
      for (const fire of jets) fire(...power.map(value => value * enabled), ...torque);
    }
    cache.clear();
    return { pose, hull, status };
  }
  Object.assign(L, { assemble, api, length, rowSize, layout, revision: bundle.revision });
})(window.Lunar, window.Cell3D);
