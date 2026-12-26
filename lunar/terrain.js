// A repeating strip under the rover and a distant, non-translating mountain ring.
(function (L, T) {
  'use strict';
  if (!T) return;
  const { cos, sin, PI, floor, abs, hypot, min, max } = Math;
  const tau = PI * 2;
  const mix = (a, b, t) => a + (b - a) * t;
  const fade = v => v * v * (3 - 2 * v);
  const clamp = x => max(0, min(1, x));
  function random(seed) {
    return () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296;
  }
  const rng = random(27183);
  const field = Float32Array.from({ length: 65536 }, () => rng() * 2 - 1);
  function noise(x, y, period = 256) {
    const ix = floor(x), iy = floor(y);
    const fx = fade(x - ix), fy = fade(y - iy);
    const a = ix & (period - 1), b = ix + 1 & (period - 1);
    const c = (iy & (period - 1)) << 8, d = (iy + 1 & (period - 1)) << 8;
    return mix(mix(field[a + c], field[b + c], fx), mix(field[a + d], field[b + d], fx), fy);
  }
  function texture(w, h, draw) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  let glowMap;
  function glow() {
    return glowMap ||= texture(128, 128, ctx => {
      const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, '#fff');
      gradient.addColorStop(.13, '#ffffffaa');
      gradient.addColorStop(.33, '#ffffff3e');
      gradient.addColorStop(.65, '#ffffff0f');
      gradient.addColorStop(1, '#ffffff00');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 128, 128);
    });
  }
  // Broad soft sources for the metal, a black sky and a cool, low bounce from the dust.
  function reflections() {
    const tex = texture(512, 256, (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      for (const [t, col] of [[0, '#747a83'], [.22, '#b1c5da'], [.46, '#1a2026'],
        [.54, '#a4a2a0'], [.69, '#777575'], [1, '#27282a']]) sky.addColorStop(t, col);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(20, 20, 92, 86);
      ctx.fillRect(195, 7, 163, 52);
      ctx.fillRect(389, 68, 21, 79);
      ctx.fillRect(220, 111, 158, 4);
      ctx.fillStyle = '#05080c';
      ctx.fillRect(99, 87, 102, 63);
      ctx.fillRect(216, 146, 120, 54);
    });
    tex.mapping = T.EquirectangularReflectionMapping;
    return tex;
  }

  // The Earth is an illustration. Cloud bands and coastlines are procedurally shaded.
  function earthMap() {
    const n = 512;
    return texture(n, n, ctx => {
      const image = ctx.createImageData(n, n);
      const data = image.data;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const x = (i - n / 2) / 191, y = (n / 2 - j) / 191;
          const r = hypot(x, y), at = 4 * (j * n + i);
          if (r > 1.335) continue;
          const z = Math.sqrt(max(0, 1 - r * r));
          const sun = .714 * x + .632 * y - .30 * z;
          const halo = Math.exp(-abs(r - 1) * 15);
          const scattering = (clamp(sun * 2 + .3) + .02) * halo;
          if (r > 1) {
            data[at] = 62 + 131 * halo;
            data[at + 1] = 137 + 88 * halo;
            data[at + 2] = 255;
            data[at + 3] = 246 * scattering * (halo * .72 + .19);
            continue;
          }
          const lon = Math.atan2(x, z) * 1.65 - 4.7;
          const lat = Math.asin(y) * 2.76 + 4.1;
          const a = lon + .32 * noise(lon, lat) + .069 * noise(lon * 4, lat * 4);
          const b = lat + sin(lon * 3) * .27 + .257 * noise(lon + 12, lat) + .114 * noise(lon * 5, lat * 5);
          const terrain = noise(1.55 * a, 1.21 * lat) + .35 * noise(5 * lon, 4 * lat) + .19 * noise(14 * a, 9 * lat);
          const land = clamp((terrain - .39) * 22);
          let weather = 0;
          for (let k = 1; k <= 64; k *= 2) weather += noise(1.3 * k * a, 3.7 * k * b) / Math.sqrt(k);
          const cloud = clamp(weather * 1.18 + .012 + noise(i, j) * .082 + max(0, abs(y) - .79) * 6);
          const light = Math.pow(clamp(sun * 1.7 + .075), .69);
          const rim = (1 - z) ** 2 * light;
          data[at] = 3 + mix(12 + land * 79, 243, cloud) * light + 168 * rim + 124 * scattering;
          data[at + 1] = 7 + mix(71 + land * 29, 247, cloud) * light + 164 * rim + 152 * scattering;
          data[at + 2] = 14 + mix(143 - land * 62, 253, cloud) * light + 143 * rim + 198 * scattering;
          data[at + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
    });
  }
  function sky(scene) {
    const stars = texture(1024, 512, (ctx, w, h) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, h);
      gradient.addColorStop(0, '#010207');
      gradient.addColorStop(.65, '#010309');
      gradient.addColorStop(.867, '#070f1d');
      gradient.addColorStop(.945, '#203550');
      gradient.addColorStop(1, '#354c65');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    });
    const dome = new T.Mesh(new T.SphereGeometry(124, 64, 32, 0, tau, 0, PI * .55),
      new T.MeshBasicMaterial({ map: stars, side: T.DoubleSide, fog: false, toneMapped: false, depthWrite: false }));
    dome.renderOrder = -10;
    scene.add(dome);
    const field = new T.Group();
    scene.add(field);
    const next = random(512);
    const density = matchMedia("(max-aspect-ratio: 1/1)").matches ? .285 : 1;
    for (const [size, count] of [[.95, 17200], [1.65, 1350], [2.05, 231]]) {
      const positions = [], colors = [];
      for (let i = 0; i < count * density; i++) {
        const az = next() * tau, el = next() ** 1.52 * 1.32, r = cos(el) * 113;
        positions.push(sin(az) * r, sin(el) * 113, cos(az) * r);
        const intensity = .03 + next() ** 3 * .95;
        colors.push(intensity * .86, intensity * .91, intensity);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
      const points = new T.Points(g, new T.PointsMaterial({
        size, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true,
        depthWrite: false, blending: T.AdditiveBlending, toneMapped: false
      }));
      points.renderOrder = -6;
      field.add(points);
    }
    const earth = new T.Sprite(new T.SpriteMaterial({ map: earthMap(), depthWrite: false, fog: false, toneMapped: false }));
    earth.renderOrder = -4;
    scene.add(earth);
    function follow(camera, azimuth, elevation, diameter) {
      dome.position.copy(camera.position);
      field.position.copy(camera.position);
      earth.position.set(-sin(azimuth) * cos(elevation), sin(elevation), -cos(azimuth) * cos(elevation));
      earth.position.multiplyScalar(99).add(camera.position);
      earth.scale.setScalar(diameter);
    }
    return follow;
  }

  function regolith() {
    const n = 512;
    const map = texture(n, n, ctx => {
      const pixels = ctx.createImageData(n, n);
      const data = pixels.data;
      const next = random(362);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          let value = 0;
          for (let k = 4; k <= 256; k *= 2) value += noise(i * k / n, j * k / n, k) * (12 + k * .027);
          const grain = (next() - .5) * 41;
          const shade = 145 + value + grain;
          const p = 4 * (j * n + i);
          data[p] = shade; data[p + 1] = shade + 1; data[p + 2] = shade + 4; data[p + 3] = 255;
        }
      }
      ctx.putImageData(pixels, 0, 0);
      for (let i = 0; i < 6200; i++) {
        const x = next() * n, y = next() * n, r = next() ** 5 * 1.74 + .27;
        ctx.fillStyle = 'rgba(16,17,18,.42)';
        ctx.beginPath(); ctx.ellipse(x - r * .72, y, r * 1.23, r * .78, 0, 0, tau); ctx.fill();
        ctx.fillStyle = 'rgba(232,232,232,.49)';
        ctx.beginPath(); ctx.ellipse(x, y, r * .7, r * .64, 0, 0, tau); ctx.fill();
      }
    });
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return map;
  }

  // The geometry, rock positions and inverse kinematics use the same periodic height field.
  const { length, divisions } = L;
  const cell = length / divisions;
  const height = (x, z) => L.api.sample_height(x, z);
  function makeGround(map) {
    const geo = new T.PlaneGeometry(length, length, divisions, divisions);
    geo.rotateX(-PI / 2);
    const position = geo.attributes.position;
    const ptr = L.api.grid();
    const heights = new Float32Array(L.api.memory.buffer, ptr, position.count);
    const colors = [];
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), z = position.getZ(i);
      const y = heights[i];
      position.setY(i, y);
      const shade = .275 + noise(x * .215, z / 6, 8) * .087 + noise(x * .8, z / 1.5, 32) * .048 + y * .08;
      colors.push(shade * .728, shade * .823, shade);
      geo.attributes.uv.setXY(i, x / 4, z / 4);
    }
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const surface = new T.MeshStandardMaterial({
      map, bumpMap: map, bumpScale: .012, vertexColors: true, roughness: 1, envMapIntensity: .32
    });
    const ground = new T.Mesh(geo, surface);
    ground.receiveShadow = true;
    return ground;
  }
  function ridges(scene, map) {
    const count = 420, depths = 74;
    const pos = [], uv = [], faces = [], colors = [];
    for (let j = 0; j <= depths; j++) {
      const r = 12 + j * .72;
      for (let i = 0; i <= count; i++) {
        const theta = tau * i / count;
        const x = r * sin(theta), z = r * cos(theta);
        const wide = noise(x * .075, z * .075) * .49 + .64;
        const peaks = (1 - abs(noise(x * .094 + 14, z * .094))) ** 2;
        let rocks = 0;
        for (let k = .24; k <= 2; k *= 2) rocks += (1 - abs(noise(k * x, k * z))) / k;
        const small = fade(clamp((r - 12) / 11));
        const large = fade(clamp((r - 22) / 24));
        const summit = (wide * 2.8 + .71 * peaks + rocks * .34 - 1.8) * large;
        const h = -.86 + small * (1.12 + .28 * peaks + .116 * rocks) + summit;
        pos.push(x, h, z);
        uv.push(x / 7, z / 7);
        const brightness = .046 + wide * .062 + rocks * .01;
        colors.push(brightness * .59, brightness * .71, brightness);
        const v = j * (count + 1) + i;
        if (i < count && j < depths) faces.push(v, v + count + 1, v + 1, v + 1, v + count + 1, v + count + 2);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    const material = new T.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, envMapIntensity: .16 });
    scene.add(new T.Mesh(g, material));
  }

  function scatter(tile, ground, map) {
    const next = random(3781);
    const base = new T.IcosahedronGeometry(1, 1);
    const pos = base.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const d = .995 + .27 * noise(5 * x + z, 7 * y);
      pos.setXYZ(i, x * d, y * d, z * d);
    }
    base.computeVertexNormals();
    const soil = ground.geometry.attributes.color;
    function darken(x, z, radius) {
      const a = Math.round((x + length * .5) / cell);
      const b = Math.round((z + length * .5) / cell);
      const reach = Math.ceil(radius * 1.8 / cell);
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
        const v = (b + j + divisions) % divisions * (divisions + 1) + a + i;
        const k = 1 - .8 * clamp(1.45 - hypot(i * .9 + .31, j) * cell / radius);
        soil.setXYZ(v, soil.getX(v) * k, soil.getY(v) * k, soil.getZ(v) * k);
      }
    }
    const mat = new T.MeshStandardMaterial({ roughness: 1, map, bumpMap: map, bumpScale: .004 });
    const stones = new T.InstancedMesh(base, mat, 1100);
    const pose = new T.Object3D();
    const tint = new T.Color();
    for (let i = 0; i < stones.count; i++) {
      const x = (next() - .5) * 30, z = (next() - .5) * length;
      const r = .016 + next() ** 4 * (.044 + clamp((abs(x) - 4.12) * .6) * .58);
      if (r > .075) darken(x, z, r);
      pose.position.set(x, height(x, z) - r * .27, z);
      pose.rotation.set(next() * .85, next() * 6, next() * .927);
      pose.scale.set(r * (1.16 + next() * .42), r * (.54 + next() * .52), r);
      pose.updateMatrix();
      stones.setMatrixAt(i, pose.matrix);
      const c = .053 + next() * .371;
      stones.setColorAt(i, tint.setRGB(c * .78, c * .849, c));
    }
    stones.castShadow = stones.receiveShadow = true;
    stones.name = 'field-stones';
    tile.add(stones);
  }


  function terrain(scene) {
    const map = regolith();
    const tile = new T.Group();
    const ground = makeGround(map);
    tile.add(ground);
    scatter(tile, ground, map);
    // The second strip always covers the edge visible ahead or behind the rover.
    const tiles = [tile, tile.clone()];
    // The play camera sees these pebbles from overhead. Use twenty triangles
    // instead of eighty per pebble and keep the more detailed ones for close-ups.
    const pebbleSets = tiles.map(t => t.getObjectByName('field-stones'));
    const pebbles = pebbleSets[0].geometry;
    const distant = new T.IcosahedronGeometry(1, 0);
    scene.add(...tiles);
    ridges(scene, map);
    const skyPosition = sky(scene);
    const plane = new T.PlaneGeometry(1, 1);
    const shadow = texture(64, 64, ctx => {
      const shade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      shade.addColorStop(0, '#000');
      shade.addColorStop(.34, '#000c');
      shade.addColorStop(.7, '#0004');
      shade.addColorStop(1, '#0000');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 64, 64);
    });
    function contact(size) {
      const patch = new T.Mesh(plane, new T.MeshBasicMaterial({
        map: shadow, transparent: true, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -1
      }));
      patch.scale.setScalar(size);
      patch.rotation.x = -PI / 2;
      scene.add(patch);
      return patch;
    }
    const sole = texture(64, 64, ctx => {
      ctx.beginPath();
      ctx.arc(32, 32, 27, 0, tau);
      ctx.fillStyle = '#080a0d88';
      ctx.fill();
      ctx.strokeStyle = '#050509cc';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.clip();
      for (let x = 5; x < 64; x += 11) ctx.fillRect(x, 0, 5, 64);
    });
    const imprint = new T.MeshBasicMaterial({ map: sole, transparent: true, opacity: .52, depthWrite: false });
    const dustSprite = new T.PointsMaterial({
      color: 0xd1cdc4, map: glow(), size: .096, transparent: true, opacity: .55, depthWrite: false
    });
    function tracks() {
      const marks = new T.InstancedMesh(plane, imprint, 9);
      marks.frustumCulled = false;
      scene.add(marks);
      const dummy = new T.Object3D(), up = new T.Vector3(0, 1, 0), normal = new T.Vector3();
      const particles = new T.BufferGeometry();
      const points = new T.BufferAttribute(new Float32Array(28 * 3), 3);
      particles.setAttribute('position', points);
      const cloud = new T.Points(particles, dustSprite);
      cloud.frustumCulled = false;
      scene.add(cloud);
      const seed = Array.from({ length: points.count }, () => [rng() - .5, rng(), rng()]);
      let anchor;
      function update(x, origin, travel, u, split, game) {
        marks.visible = !game;
        if (game) {
          cloud.visible = false;
          return;
        }
        if (anchor !== origin) {
          for (let i = 0; i < marks.count; i++) {
            const z = origin - i * L.step, y = height(x, z);
            dummy.position.set(x, y + .008, -i * L.step);
            normal.set(height(x - .14, z) - height(x + .14, z), .28,
              height(x, z - .14) - height(x, z + .14)).normalize();
            dummy.quaternion.setFromUnitVectors(up, normal);
            dummy.rotateX(-PI / 2);
            dummy.scale.setScalar(.425);
            dummy.updateMatrix();
            marks.setMatrixAt(i, dummy.matrix);
          }
          marks.instanceMatrix.needsUpdate = true;
          anchor = origin;
        }
        marks.position.z = origin - travel;
        const phase = (u + 1 - L.stance) % 1;
        cloud.visible = phase < .49 && split < .25;
        if (!cloud.visible) return;
        const from = origin - (u < L.stance ? L.step : 0);
        for (let i = 0; i < points.count; i++) {
          const [a, b, c] = seed[i];
          const dt = phase - .12 * c;
          const h = (b * 1.91 + .22) * dt - 5.8 * dt * dt;
          points.setXYZ(i, x + a * (.26 + dt * 1.47), height(x, from) + min(h, .29) - (dt < 0 ? 1 : 0),
            from - travel - dt * (c + .53) - .105);
        }
        points.needsUpdate = true;
      }
      return { update };
    }
    function move(travel, game) {
      for (const stones of pebbleSets) {
        stones.geometry = game ? distant : pebbles;
        stones.castShadow = !game;
      }
      for (const t of tiles) {
        t.position.x = game ? -game.x : 0;
        t.scale.y = game ? game.grade : 1;
      }
      const z = travel - length * Math.round(travel / length);
      // The horizon masks the seam while it is more than 21 meters away.
      tiles[1].visible = Math.abs(z) > 3;
      tiles[0].position.z = -z;
      tiles[1].position.z = -z + (z > 0 ? length : -length);
    }
    return { height, contact, tracks, move, skyPosition };
  }

  Object.assign(L, { terrain, glow, reflections, length });
})(window.Lunar, window.Cell3D);
