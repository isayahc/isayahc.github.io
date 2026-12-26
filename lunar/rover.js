// MA-06. All distances in scene units. Up is Y, the vehicle advances along +Z.
(function (L, T) {
  'use strict';
  if (!T) return;
  const { PI, sin, cos, atan2, hypot, acos, sqrt } = Math;
  const tau = 2 * PI;
  const vec = (x, y, z) => new T.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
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
    // Contoured plates are extruded in local Z. Coordinates refer to the bevel center.
    function plate(m, outline, depth, z = 0, r = .015, rx = 0, y = 0, x = 0) {
      const shape = new T.Shape();
      outline.forEach(([a, b], i) => i ? shape.lineTo(a, b) : shape.moveTo(a, b));
      shape.closePath();
      const geo = new T.ExtrudeGeometry(shape, {
        depth: depth - r * 2, bevelEnabled: r > 0, bevelSegments: 1, bevelSize: r, bevelThickness: r
      });
      geo.translate(0, 0, r - depth / 2);
      part(geo, m, x, y, z, rx);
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
    function bearing(x, r, depth, finish = graphite) {
      for (const s of [-1, 1]) {
        drum(alloy, r * 1.022, .088, x, 0, s * (depth / 2 - .072), 'z', 32);
        ring(steel, r * 1.013, .005, x, 0, s * (depth / 2 - .057));
        ring(black, r * 1.02, .007, x, 0, s * (depth / 2 - .092));
        ring(orange, r * 1.01, .006, x, 0, s * .086);
      }
      for (let i = -3; i <= 3; i++) {
        const a = i * .202;
        box(graphite, .023, .014, .153, x - sin(a) * r, cos(a) * r, 0, 0, a);
      }
      drum(black, r, depth, x, 0, 0, 'z', 32);
      for (const s of [-1, 1]) {
        const end = d => s * (depth * .5 + d);
        drum(steel, r * .94, .019, x, 0, end(.006), 'z', 32);
        drum(finish, r * .9, .04, x, 0, end(.029), 'z', 32);
        drum(black, r * .67, .018, x, 0, end(.05), 'z');
        drum(alloy, r * .53, .024, x, 0, end(.057), 'z');
        ring(silver, r * .54, .006, x, 0, end(.07));
        drum(black, r * .29, .008, x, 0, end(.072), 'z', 12);
        drum(gold, r * .16, .012, x, 0, end(.079), 'z', 6);
        fasteners(x, 0, end(.05), r * .77, .014, 8, s);
      }
    }
    build({ box, plate, drum, ring, cable, bearing, fasteners, part });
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

  const coxa = .43, upper = 1.08, lower = 1.877, ankle = .173;
  function legParts() {
    const pivot = new T.Group(), femur = new T.Group(), shin = new T.Group();
    const cover = new T.Group(), shoe = new T.Group();
    batch(pivot, ({ box, drum, ring, cable }) => {
      drum(graphite, .275, .37, 0, 0, 0);
      drum(steel, .25, .037, 0, .194, 0);
      drum(orange, .214, .053, 0, .225, 0);
      ring(black, .164, .011, 0, .252, 0, 'y');
      drum(alloy, .133, .013, 0, .258, 0, 'y', 12);
      for (const s of [-1, 1]) {
        box(alloy, .44, .25, .065, .22, .011, s * .181, .022);
        box(black, .18, .097, .019, .195, 0, s * .221, .01);
        cable(rubber, .025, [[-.15, .06, s * .16], [.04, .26, s * .19],
          [.23, .276, s * .227], [.405, .115, s * .21]]);
      }
      drum(black, .202, .29, .25, 0, 0, 'x', 12);
    });
    batch(femur, ({ plate, box, cable, bearing, drum }) => {
      bearing(0, .222, .456);
      plate(alloy, [[.02, -.16], [.29, -.19], [.88, -.125], [1.1, -.1],
        [1.09, .119], [.88, .183], [.245, .196], [.07, .125]], .292, 0, .022);
      plate(orange, [[.096, .163], [.21, .245], [.745, .245], [.961, .174],
        [.853, .057], [.33, .003], [.21, .025]], .395, 0, .027);
      for (const s of [-1, 1]) {
        plate(ochre, [[.19, -.101], [.306, -.169], [.9, -.116], [.855, .033],
          [.36, -.022], [.225, -.017]], .045, s * .16, .011);
        box(black, .33, .048, .008, .55, -.076, s * .185, 0, .085);
        for (let i = 0; i < 4; i++)
          box(white, .027, .114, .008, .294 + .044 * i, .144, s * .2, 0, -.31);
        cable(rubber, .023, [[.032, .171, s * .135], [.21, .286, s * .122],
          [.38, .303, s * .122], [.783, .302, s * .12], [1.06, .233, s * .17], [1.18, .07, s * .195]]);
        drum(steel, .023, .012, .798, .136, s * .201, 'z', 6);
      }
      box(black, .087, .094, .35, .52, .263, 0, .013);
      box(steel, .05, .012, .269, .52, .314, 0);
      drum(black, .053, .468, .44, -.186, 0, 'x', 14);
      drum(steel, .033, .272, .802, -.186, 0, 'x', 12);
    });
    for (const s of [-1, 1])
      mark(femur, 'MA', .43, .126, .607, .141, s * .201, s < 0 ? PI : 0);
    batch(shin, ({ plate, box, drum, cable, bearing }) => {
      bearing(0, .245, .5, alloy);
      // Carbon spine, encoder conduit and twin exposed damper rails.
      plate(graphite, [[.05, -.167], [.28, -.192], [1.432, -.09], [1.87, -.055],
        [1.87, .06], [.58, .143], [.13, .145]], .206, 0, .018);
      for (const s of [-1, 1]) {
        drum(alloy, .058, .56, .464, -.124, s * .129, 'x', 12);
        drum(black, .069, .08, .73, -.124, s * .129, 'x', 12);
        drum(silver, .036, .724, 1.116, -.124, s * .129, 'x', 12);
        drum(steel, .05, .11, 1.43, -.124, s * .129, 'x', 12);
        cable(black, .022, [[-.108, -.15, s * .173], [.16, -.25, s * .169],
          [.49, -.222, s * .114], [1.156, -.18, s * .098], [1.494, -.098, s * .1]]);
        cable(orange, .011, [[.06, -.167, s * .181], [.139, -.199, s * .186],
          [.436, -.2, s * .165], [1.304, -.165, s * .13], [1.46, -.07, s * .12]]);
      }
      box(black, .093, .302, .33, 1.444, -.024, 0, .039);
      drum(orange, .134, .121, 1.536, 0, 0, 'x', 12, .88);
      drum(silver, .078, .252, 1.714, 0, 0, 'x', 16);
      for (let i = 0; i < 5; i++)
        drum(rubber, .1 - i * .003, .024, 1.629 + .033 * i, 0, 0, 'x', 12);
      drum(black, .09, .199, lower, 0, 0, 'z', 16);
      drum(steel, .052, .208, lower, 0, 0, 'z', 12);
    });
    batch(cover, ({ plate, box, drum }) => {
      const skin = [[.178, .145], [.272, .236], [.548, .227], [1.238, .144],
        [1.417, .081], [1.356, -.012], [.98, -.011], [.353, -.051]];
      plate(white, skin, .326, 0, .022);
      plate(orange, [[.274, .222], [.459, .214], [.52, -.02], [.365, -.046], [.175, .142]],
        .344, 0, .014);
      for (const s of [-1, 1]) {
        plate(graphite, [[.574, .112], [.626, .155], [1.213, .091], [1.18, .051],
          [.642, .044]], .009, s * .166, .003);
        for (let i = 0; i < 5; i++)
          box(steel, .014, .048, .008, .663 + i * .038, .096, s * .174, 0, -.36);
        for (const x of [.355, 1.295]) drum(alloy, .018, .012, x, .075, s * .176, 'z', 6);
      }
      box(orange, .056, .008, .301, 1.099, .187, 0, 0, -.12);
    });
    batch(cover, ({ box, drum }) => {
      for (const sign of [-1, 1]) {
        const z = .114 * sign;
        for (const x of [.611, .981]) {
          const y = .318 - x * .12;
          drum(alloy, .017, .012, x, y, z, 'y', 8);
          drum(rubber, .009, .017, x, y, z, 'y', 6);
        }
      }
      box(black, .011, .005, .217, .927, .21, 0, 0, -.12);
      for (let i = 0; i < 9; i++)
        box(graphite, .038, .004, i % 3 ? .006 : .013, .973, .203, -.071 + i * .018, 0, -.121);
    });
    batch(shoe, ({ drum, box }) => {
      drum(rubber, .186, .055, 0, .0275, 0, 'y', 12);
      drum(alloy, .181, .047, 0, .076, 0, 'y', 12, .73);
      drum(steel, .107, .036, 0, .114, 0, 'y', 12, .81);
      for (const s of [-1, 1]) box(black, .13, .11, .028, 0, .147, s * .082, .013);
      for (let i = 0; i < 8; i++) {
        const a = tau * i / 8;
        box(graphite, .052, .044, .064, .171 * cos(a), .023, .171 * sin(a), 0, 0, -a);
      }
    });
    return { pivot, femur, shin, cover, shoe };
  }

  function hullParts(scene) {
    const frame = node(scene);
    const deck = node(frame), lid = node(frame), mast = node(frame), head = node(frame);
    const scanner = node(frame), battery = node(frame);
    const deckOutline = [[-.83, -.904], [-.556, -1.291], [.556, -1.291], [.83, -.904],
      [.907, .167], [.79, .87], [.51, 1.292], [-.51, 1.292], [-.79, .87], [-.907, .167]];
    batch(frame, ({ plate, box, drum, cable }) => {
      plate(black, deckOutline, .266, 0, .052, PI / 2, -.082);
      box(alloy, 1.038, .314, 2.344, 0, -.21, .012, .141);
      box(steel, .835, .076, 1.97, 0, -.379, .03, .034);
      for (const s of [-1, 1]) {
        for (const z of [-.49, .49]) {
          box(alloy, .344, .39, .436, s * .756, -.043, z, .05);
          for (let i = -3; i <= 3; i++)
            box(black, .028, .28, .024, s * .938, -.056, z + i * .046, 0, 0, 0, -.123);
          drum(silver, .037, .444, s * .832, -.247, z, 'z', 12);
        }
        cable(ochre, .037, [[s * .7, -.103, -1.015], [s * .638, -.273, -.68],
          [s * .673, -.291, .214], [s * .653, -.296, .932], [s * .414, -.218, 1.23]]);
        box(graphite, .207, .171, .333, s * .371, -.176, 1.195, .04);
        box(black, .17, .062, .028, s * .371, -.149, 1.368, .013);
      }
      plate(steel, deckOutline, .056, 0, .018, PI / 2, .08);
      box(black, .621, .159, .224, 0, -.021, 1.225, .05);
      for (let i = -3; i <= 3; i++) box(alloy, .018, .098, .05, i * .061, -.031, 1.323);
    });
    for (const s of [-1, 1]) lamp(frame, .371 * s, -.149, 1.384, .135, .025, 0xbae9ff, .44);
    batch(deck, ({ plate, drum, box, ring, cable }) => {
      plate(graphite, deckOutline.map(([x, z]) => [x * .928, z * .954]), .196, 0, .028, PI / 2, .103);
      plate(orange, deckOutline.map(([x, z]) => [x * .91, z * .957]), .085, 0, .019, PI / 2, .209);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 8; i++) {
          const z = -.985 + i * .267;
          drum(silver, .032, .02, s * (.756 - z * z * .17), .256, z, 'y', 8);
        }
        box(black, .186, .078, 1.386, s * .552, .27, -.147, .028);
        cable(gold, .018, [[s * .183, .26, .45], [s * .382, .31, .363],
          [s * .504, .344, -.332], [s * .351, .26, -.871]]);
      }
      drum(black, .33, .168, 0, .3, .819);
      ring(steel, .305, .014, 0, .371, .819, 'y');
    });
    batch(battery, ({ box, drum }) => {
      box(alloy, .749, .231, 1.203, 0, 0, -.29, .054);
      for (let i = -3; i <= 3; i++) {
        drum(graphite, .059, 1.014, i * .099, .109, -.292, 'z', 12);
        drum(insulator, .047, .127, i * .099, .109, .123, 'z', 12);
      }
      for (const z of [-.636, -.037]) box(steel, .742, .032, .05, 0, .174, z);
    });
    batch(lid, ({ box, plate, drum, cable }) => {
      plate(white, [[-.472, -1.143], [.472, -1.143], [.651, -.871], [.679, .236],
        [.503, .506], [-.503, .506], [-.679, .236], [-.651, -.871]], .331, 0, .049, PI / 2, .024);
      for (const s of [-1, 1]) {
        box(orange, .225, .185, 1.246, .59 * s, .119, -.359, .058);
        box(black, .175, .042, .762, .53 * s, .209, -.381, .016);
        for (let i = 0; i < 11; i++) box(alloy, .137, .026, .026, .53 * s, .237, -.707 + i * .062);
        cable(steel, .022, [[s * .37, .198, -1.016], [s * .438, .277, -.99],
          [s * .471, .289, -.862], [s * .506, .193, -.773]], 9);
        box(graphite, .21, .121, .081, s * .293, .011, -1.185, .024);
      }
      box(graphite, .752, .055, .772, 0, .209, -.555, .028);
      box(black, .706, .015, .724, 0, .24, -.555);
      for (let i = -3; i <= 3; i++) {
        for (let j = -3; j <= 3; j++)
          box(glass, .091, .008, .095, i * .099, .25, -.555 + j * .102);
      }
      for (const x of [-.301, .301]) {
        drum(black, .053, .118, x, .221, -1.016, 'y', 12);
        const top = x > 0 ? .997 : .786;
        cable(graphite, .013, [[x, .289, -1.016], [x, .36, -1.03], [x, top, -1.193]], 5);
        drum(orange, .023, .051, x, top, -1.193, 'y', 10);
      }
    });
    mark(lid, 'MAPPED ASSEMBLY', .79, .119, 0, .191, .369, 0, -PI / 2);
    for (const s of [-1, 1]) lamp(lid, s * .293, .021, -1.228, .126, .046, 0xff390e, .195);
    batch(mast, ({ drum, ring, box, cable }) => {
      drum(steel, .25, .185, 0, .09, 0);
      drum(black, .22, .245, 0, .191, 0);
      drum(steel, .186, .128, 0, .299, 0);
      drum(orange, .224, .026, 0, .259, 0);
      for (let i = 0; i < 4; i++) ring(alloy, .226, .016, 0, .108 + i * .037, 0, 'y');
      box(graphite, .928, .101, .408, 0, .353, .029, .046);
      for (const s of [-1, 1]) {
        box(alloy, .117, .251, .339, s * .403, .419, .043, .04);
        cable(black, .033, [[s * .147, .021, .124], [s * .204, .095, .231],
          [s * .324, .205, .24], [s * .338, .413, .095]]);
      }
    });
    batch(head, ({ drum, ring, plate, box, fasteners }) => {
      // Chamfered, weather-sealed binocular pod with a recessed optical bench.
      const outline = [[-.65, -.125], [-.5, -.264], [.5, -.264], [.65, -.125],
        [.65, .161], [.53, .259], [-.53, .259], [-.65, .161]];
      plate(orange, outline, .632, 0, .039);
      plate(black, outline.map(([x, y]) => [x * .958, y * .887]), .098, .331, .018);
      plate(alloy, outline.map(([x, y]) => [x * .927, y * .797]), .028, .377, .009);
      plate(black, outline.map(([x, y]) => [x * .897, y * .745]), .034, .386, .009);
      box(orange, 1.158, .073, .297, 0, .263, .229, .031);
      box(ochre, 1.078, .019, .123, 0, .23, .331);
      for (const s of [-1, 1]) {
        const x = s * .224;
        drum(graphite, .197, .048, x, 0, .408, 'z', 40);
        ring(steel, .171, .008, x, 0, .438, 'z');
        drum(black, .152, .063, x, 0, .437, 'z', 40);
        ring(alloy, .143, .011, x, 0, .468, 'z');
        drum(glass, .132, .024, x, 0, .47, 'z', 40, .878);
        ring(gold, .103, .004, x, 0, .484, 'z');
        drum(black, .087, .01, x, 0, .484, 'z', 32);
        drum(glass, .063, .012, x, 0, .49, 'z', 32);
        fasteners(x, 0, .433, .186, .01, 8, 1);
        for (const y of [-.068, 0, .068]) box(steel, .102, .039, .016, s * .49, y, .413, .007);
        for (let i = 0; i < 6; i++) box(black, .013, .136, .024, s * .692, -.014, -.213 + i * .04, 0, 0, 0, -.216);
        drum(black, .032, .027, s * .151, -.019, -.331, 'z', 10);
      }
      box(black, .42, .069, .295, 0, .266, -.106, .021);
      box(pearl, .285, .019, .065, 0, .305, -.207);
    });
    mark(head, 'MA–06', .643, .135, 0, .296, .15, 0, -PI / 2);
    for (const s of [-1, 1]) {
      for (const y of [-.068, 0, .068]) lamp(head, s * .49, y, .423, .086, .024, 0xcbf4ff, y ? .116 : .443);
      lamp(head, s * .224 - .032, .035, .498, .019, .015, 0x7adfff, .16);
      lamp(head, s * .224 - .071, .07, .488, .034, .014, 0xcbebff);
    }
    batch(scanner, ({ drum, box }) => {
      drum(graphite, .196, .056, 0, 0, 0);
      drum(steel, .148, .053, 0, .05, 0);
      drum(black, .165, .126, 0, .13, 0);
      drum(white, .171, .064, 0, .223, 0, 'y', 32, .912);
      drum(orange, .076, .025, 0, .259, 0);
      box(glass, .175, .079, .034, 0, .133, .148, .012);
    });
    lamp(scanner, 0, .129, .168, .117, .013, 0xff5721, .187);
    return { frame, lid, battery, scanner, mast, head, deck };
  }


  const step = 1.5, stance = .60;
  const smooth = x => x * x * x * (10 + x * (6 * x - 15));
  const lerp = (a, b, x) => a + (b - a) * x;
  // Quintic swing has zero endpoint velocity and acceleration relative to the ground.
  // In stance, z + travel is constant. Heights are sampled at the actual landing sites.
  function footprint(z, shift, travel) {
    const phase = travel / step + shift;
    const u = phase - Math.floor(phase);
    const swing = clamp((u - stance) / (1 - stance), 0, 1);
    const origin = z + (Math.floor(phase) - shift + stance / 2) * step;
    return { u, origin, swing, reach: origin + step * smooth(swing) - travel };
  }
  function solveLeg(dx, dy, dz) {
    const x = hypot(dx, dz) - coxa;
    const d = hypot(x, dy);
    const alpha = acos(clamp((upper * upper + d * d - lower * lower) / (2 * upper * d), -1, 1));
    const pitch = atan2(dy, x) + alpha;
    return {
      yaw: -atan2(dz, dx), pitch,
      knee: atan2(dy - upper * sin(pitch), x - upper * cos(pitch))
    };
  }
  function assemble(scene, terrain) {
    const hull = hullParts(scene);
    const { frame, deck, battery, lid, mast, head, scanner } = hull;
    const models = legParts();
    const legs = [];
    for (const side of [-1, 1]) {
      for (const row of [-1, 0, 1]) {
        const pivot = models.pivot.clone(), femur = models.femur.clone(), shin = models.shin.clone();
        const shoe = models.shoe.clone(), cover = models.cover.clone();
        const id = (side < 0 ? 2 : 5) + row * (side < 0 ? -1 : 1);
        const tag = mark(cover, '0' + id, .454, .154, .767, .226, 0);
        tag.rotation.set(-PI / 2, 0, PI / 2);
        tag.rotateOnWorldAxis(vec(0, 0, 1), -.119);
        const mount = node(frame, side * (row ? .747 : .904), 0, row * .91);
        scene.add(pivot, shoe);
        pivot.add(femur, shin);
        shin.add(cover);
        const foot = terrain.contact(.886);
        const track = terrain.tracks();
        const x = side * (row ? 2.048 : 2.962), z = row * 2.466;
        const shift = (row === 0) === (side > 0) ? 0 : .5;
        const normal = vec(0, 1, 0);
        legs.push({ mount, pivot, femur, shin, cover, shoe, foot, track, x, z, shift, normal });
      }
    }
    const shadow = terrain.contact(5.3);
    const up = vec(0, 1, 0);
    const joint = vec(0, 0, 0);
    function pose(travel, split) {
      const time = travel / step;
      const ground = (x, z) => terrain.height(x, z + travel);
      const a = ground(-1.7, 1.56), b = ground(1.7, 1.56);
      const c = ground(-1.7, -1.56), d = ground(1.7, -1.56);
      const surface = (a + b + c + d) * .25;
      const rock = sin(tau * time);
      const height = 1.265 + .033 * cos(tau * (2 * time + .12)) + surface;
      frame.position.set(.052 * rock, height + .56 * split, .025 * sin(2 * tau * time));
      frame.rotation.set((c + d - a - b) * .12 + .016 * sin(2 * tau * time),
        .022 * rock, (b + d - a - c) * .11 - .028 * rock);
      frame.updateMatrixWorld(true);
      shadow.position.set(0, ground(0, 0) + .035, 0);
      shadow.material.opacity = .84 - .56 * split;
      deck.position.y = .33 * split;
      battery.position.y = .324 + .996 * split;
      lid.position.y = .423 + 1.684 * split;
      scanner.position.set(0, .655 + 2.255 * split, .059);
      scanner.rotation.y = time * tau * 1.5;
      mast.position.set(0, .357 + .724 * split, .839 + .462 * split);
      const gaze = .136 + .23 * cos(tau * time / 4) + .067 * sin(tau * time / 2);
      mast.rotation.y = gaze;
      head.position.set(.08 * sin(gaze), .962 + 1.433 * split, .912 + 1.263 * split);
      head.rotation.set(.033 + .075 * sin(tau * time / 4) - frame.rotation.x, gaze, -frame.rotation.z);
      for (const leg of legs) {
        const { x, z, shift, mount, pivot, femur, shin, shoe, cover, normal, track, foot } = leg;
        const { origin, swing, reach, u } = footprint(z, shift, travel);
        const start = terrain.height(x, origin), end = terrain.height(x, origin + step);
        const lift = .422 * sin(PI * swing) ** 2;
        const y = lerp(start, end, smooth(swing)) + lift;
        normal.set(ground(x - .15, reach) - ground(x + .15, reach),
          .30, ground(x, reach - .15) - ground(x, reach + .15)).normalize();
        mount.getWorldPosition(joint);
        const { pitch, knee, yaw } = solveLeg(
          x + ankle * normal.x - joint.x,
          y + ankle * normal.y - joint.y + .56 * split,
          reach + ankle * normal.z - joint.z
        );
        pivot.rotation.y = yaw;
        pivot.position.copy(joint);
        pivot.translateX(.515 * split);
        femur.position.set(coxa + .217 * split, 0, 0);
        femur.rotation.z = pitch;
        shin.position.set(coxa + upper * cos(pitch) + .594 * split, upper * sin(pitch), 0);
        shin.rotation.z = knee;
        cover.position.y = split * .586;
        shoe.position.set(x + cos(yaw) * split * 1.109, y, reach - sin(yaw) * split * 1.109);
        shoe.quaternion.setFromUnitVectors(up, normal);
        shoe.rotateY(yaw);
        foot.position.set(x, ground(x, reach) + .009, reach);
        foot.quaternion.setFromUnitVectors(up, normal);
        foot.rotateX(-PI / 2);
        foot.material.opacity = .89 * (1 - lift * 2.2) * (1 - split);
        track.update(x, origin, travel, u, split);
      }
    }
    cache.clear();
    return { pose, hull, legs };
  }
  Object.assign(L, { assemble, solveLeg, footprint, step, stance, upper, lower, coxa, ankle });
})(window.Lunar = window.Lunar || {}, window.Cell3D);
