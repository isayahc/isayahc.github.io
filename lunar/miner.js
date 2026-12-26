// Input, display and sound for the in-page MA-07 mission. Rust owns the run.
(function (L, T) {
  'use strict';
  const { min, max, hypot, atan2, PI } = Math;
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
  function decode(ptr) {
    if (!ptr) throw new Error('Invalid mining input');
    const row = read(ptr, 52);
    return {
      x: row[0], z: row[1], heading: row[2], elapsed: row[3], cargo: row[4], target: row[5],
      distance: row[6], near: !!row[7], beam: !!row[8], launch: row[9], won: !!row[10],
      started: !!row[11], reach: row[12], dock: row[13], limit: row[14], grade: row[15], edge: !!row[16], phase: row[17],
      y: row[30], vy: row[31], vx: row[32], vz: row[33], fuel: row[34], mass: row[35],
      lift: row[36], fx: row[37], left: row[38], right: row[39], manual: !!row[40],
      alt: row[41], spin: row[42], landed: !!row[43], loss: row[44], braking: !!row[45],
      stop: row[46], setHeight: row[47], speed: row[48],
      sites: [18, 21, 24, 27].map(i => ({ x: row[i], z: row[i + 1], fraction: row[i + 2] }))
    };
  }
  const radarScale = 6.85;
  function radar(ctx, s) {
    const r = 144, scale = radarScale;
    ctx.clearRect(0, 0, 288, 288);
    ctx.save();
    ctx.translate(r, r);
    const ring = (x, y, radius, stroke, fill) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, PI * 2);
      ctx.strokeStyle = stroke;
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      ctx.stroke();
    };
    ctx.lineWidth = 2;
    ring(0, 0, 141, '#e4f6ff99', '#08101ddc');
    ring(0, 0, 97, '#dfedff25');
    ring(0, 0, 49, '#dfedff25');
    ctx.fillStyle = '#e4f6ff32';
    ctx.fillRect(-137, -1, 274, 2);
    ctx.fillRect(-1, -137, 2, 274);
    ctx.beginPath();
    ctx.moveTo(-7, -124); ctx.lineTo(0, -136); ctx.lineTo(7, -124);
    ctx.fillStyle = '#e4f6ff';
    ctx.fill();
    s.sites.forEach((site, i) => {
      const x = site.x * scale, z = site.z * scale;
      const color = i === 3 ? '#ff893b' : '#6ef3ff';
      if (site.fraction >= 1) return;
      if (i === s.target) ring(x, z, 19, color);
      ctx.save();
      ctx.translate(x, z);
      if (i !== 3) ctx.rotate(PI / 4);
      ctx.fillStyle = color;
      ctx.fillRect(-8, -8, 16, 16);
      ctx.restore();
    });
    ctx.translate(s.x * scale, s.z * scale);
    ctx.rotate(-s.heading);
    ctx.fillStyle = 'white';
    ctx.strokeStyle = '#0b1522';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 18); ctx.lineTo(-12, -12); ctx.lineTo(0, -7); ctx.lineTo(12, -12);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function miner(host, canvas, switchMode, schedule) {
    const get = s => host.querySelector(s);
    const launch = get('#play-miner'), hud = get('#mining-hud'), sheet = get('.run-overlay');
    const stick = get('#flight-stick'), knob = get('#flight-stick i'), tool = get('#extract');
    const mark = get('#waypoint'), arrow = mark.querySelector('svg'), distance = mark.querySelector('span');
    const map = get('#radar').getContext('2d'), objective = get('#flight-objective');
    const pause = get('#pause-miner'), resume = get('#continue-miner'), sound = get('#game-sound');
    const slots = [...hud.querySelectorAll('#flight-cargo i')];
    const held = new Set(), touches = new Map();
    const assist = get('#height-mode'), brakeVector = get('#brake-vector');
    const commands = [...hud.querySelectorAll('[data-held]')];
    const isHeld = code => held.has(code) || [...touches.values()].includes(code);
    let manual = false;
    const keys = new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space',
      'KeyR','KeyF','KeyX','KeyQ','KeyE','KeyH']);
    const offstage = [...document.querySelectorAll('.site-head, .skip, main > :not(#lunar), footer')];
    const inert = new Map();
    let game = null, level = 0, ended = false, controls = [0, 0];
    let steerId = null, digId = null, pressing = false, origin;
    let audio, soundOn = false, nextPulse = 0, notification = '', until = 0;
    let camera = null, destination;
    const open = () => !!game && sheet.hidden;
    const heldDig = () => pressing || held.has('Space');
    const text = (s, v) => set(get(s), v);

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
      held.clear();
      touches.clear();
      steerId = digId = null;
      controls = [0, 0];
      destination = null;
      knob.style.transform = '';
      pressing = false;
    }
    function begin(sector) {
      clear();
      level = sector;
      manual = false;
      ended = false;
      notification = '';
      until = 0;
      nextPulse = 0;
      game = decode(L.api.miner_start(level));
      camera = null;
      hud.querySelectorAll('.flight-sector').forEach(el => set(el, '/ 0' + (level + 1)));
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
      ended = complete;
      clear();
      sheet.hidden = false;
      const failure = [
        null,
        ['Hard landing', 'Brake before touchdown. Keep your descent below 1 m/s and horizontal speed below 1.3 m/s.'],
        ['Out of fuel', 'Coast between burns. Hovering and braking both consume propellant.'],
        ['Collision', 'Keep the skids clear of the crystals and the lander during descent.'],
        ['Signal lost', 'Stay inside the survey area and below 9.5 m.']
      ][game.loss];
      get('#reset-miner').hidden = !!failure;
      if (failure) {
        text('#run-title', failure[0]);
        text('#run-result', failure[1]);
        set(resume, 'Retry sector');
        tone(265, 65, .54);
        resume.focus({ preventScroll: true });
        return;
      }
      text('#run-title', complete ? 'Cargo sent' : 'Paused');
      set(resume, complete ? (level === 2 ? 'Play sector 1' : 'Next sector') : 'Resume');
      text('#reset-miner', complete ? 'Retry' : 'Restart');
      if (complete) {
        let record = 0;
        try {
          const key = 'ma07.miner.v1.' + level;
          record = Number(localStorage.getItem(key)) || 0;
          if (!record || game.elapsed < record) localStorage.setItem(key, String(game.elapsed));
        } catch { /* Offline play also works without storage. */ }
        const suffix = !record ? '3 crystals delivered' : record > game.elapsed ? 'New personal best' : 'Best ' + clock(record);
        text('#run-result', clock(game.elapsed) + '  ·  ' + suffix);
        [523, 659, 784, 1046].forEach((n, i) => tone(n, n, .39, .108 * i));
      } else {
        text('#run-result', game.cargo === 3 ? 'Brake beside the orange lander to ship your cargo.' :
          'Tap a crystal to approach it or steer with thrust. Brake nearby, then hold Mine. Take all three crystals to the orange lander.');
      }
      resume.focus({ preventScroll: true });
    }
    function continueRun() {
      if (game.loss) begin(level);
      else if (ended) begin((level + 1) % 3);
      else {
        sheet.hidden = true;
        hud.focus({ preventScroll: true });
        switchMode(true);
      }
    }
    function altitudeMode() {
      if (!open() || game.won) return;
      manual = !manual;
      hud.focus({ preventScroll: true });
      schedule();
    }
    assist.addEventListener('click', altitudeMode);
    for (const button of commands) {
      button.addEventListener('pointerdown', e => {
        if (!open()) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        touches.set(e.pointerId, button.dataset.held);
        schedule();
      });
      for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(name, e => touches.delete(e.pointerId));
      }
    }
    launch.addEventListener('click', () => begin(0));
    get('#exit-miner').addEventListener('click', exit);
    get('#back-miner').addEventListener('click', exit);
    get('#reset-miner').addEventListener('click', () => begin(level));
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
      if (e.code === 'Space' && e.target.tagName === 'BUTTON' && e.target !== tool) return;
      e.preventDefault();
      if (e.code === 'KeyH') {
        if (!e.repeat) altitudeMode();
        return;
      }
      held.add(e.code);
      schedule();
    });
    document.addEventListener('keyup', e => held.delete(e.code));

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
      destination = null;
      const b = stick.getBoundingClientRect();
      origin = { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width * .326 };
      steerId = e.pointerId;
      stick.setPointerCapture(e.pointerId);
      steer(e);
    });
    stick.addEventListener('pointermove', steer);
    tool.addEventListener('pointerdown', e => {
      if (!open() || digId !== null) return;
      e.preventDefault();
      tool.setPointerCapture(e.pointerId);
      digId = e.pointerId;
      pressing = true;
    });
    function release(e) {
      if (e.pointerId === steerId) {
        steerId = null;
        controls = [0, 0];
        knob.style.transform = '';
      }
      if (e.pointerId === digId) { digId = null; pressing = false; }
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      stick.addEventListener(type, release);
      tool.addEventListener(type, release);
    }
    function approach(i) {
      const site = game.sites[i];
      const x = site.x - game.x, z = site.z - game.z;
      const radius = (i === 3 ? 5.2 : 4.65) / max(.01, hypot(x, z));
      destination = { x: site.x - x * radius, z: site.z - z * radius };
      hud.focus({ preventScroll: true });
    }
    mark.addEventListener('click', () => {
      if (open()) approach(game.target);
    });
    map.canvas.addEventListener('pointerdown', e => {
      if (!open() || e.button) return;
      const rect = map.canvas.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width - .5) * 288 / radarScale;
      const z = ((e.clientY - rect.top) / rect.height - .5) * 288 / radarScale;
      const nearest = game.sites.map((s, i) => ({ i, d: s.fraction < 1 ? hypot(s.x - x, s.z - z) : Infinity }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearest.d < 4.7) approach(nearest.i);
    });
    // A tap on the terrain also sets a destination. Resolve the ground point through
    // the current camera. The Rust guidance controller commands and brakes the jets.
    canvas.addEventListener('pointerdown', e => {
      if (!open() || e.button || !camera) return;
      e.preventDefault();
      hud.focus({ preventScroll: true });
      const b = canvas.getBoundingClientRect();
      const ray = new T.Vector3((e.clientX - b.left) * 2 / b.width - 1, 1 - (e.clientY - b.top) * 2 / b.height, .5);
      ray.unproject(camera).sub(camera.position).normalize();
      if (ray.y >= -.001) return;
      const point = camera.position.clone().addScaledVector(ray, -camera.position.y / ray.y);
      destination = { x: clamp(game.x + point.x, -14.5, 14.5), z: clamp(game.z + point.z, -14.5, 14.5) };
      // Stop beside a tapped object. Aim for the side nearest the pilot.
      game.sites.forEach((site, i) => {
        if (site.fraction === 1) return;
        const x = site.x - game.x, z = site.z - game.z;
        const aim = new T.Vector3(x, i === 3 ? 1.75 : .94, z).project(camera);
        const hit = hypot((aim.x + 1) * b.width / 2 - e.clientX + b.left,
          (1 - aim.y) * b.height / 2 - e.clientY + b.top);
        if (hit > 33 && hypot(site.x - destination.x, site.z - destination.z) > 3.4) return;
        approach(i);
      });
    });

    function tick(dt) {
      if (!open()) return game;
      const sign = (positive, negative) => Number(isHeld(positive)) - Number(isHeld(negative));
      const dx = sign('KeyD', 'KeyA') + sign('ArrowRight', 'ArrowLeft') + controls[0];
      const dz = sign('KeyS', 'KeyW') + sign('ArrowDown', 'ArrowUp') + controls[1];
      if (dx || dz || isHeld('KeyX')) destination = null;
      const flags = Number(heldDig()) | (isHeld('KeyX') ? 2 : 0) | (manual ? 4 : 0) | (destination ? 8 : 0);
      const before = game;
      game = decode(L.api.miner_update(dt, dx, dz, sign('KeyR', 'KeyF'), sign('KeyQ', 'KeyE'),
        flags, destination?.x || 0, destination?.z || 0));
      if (game.loss) { overlay(true); return game; }
      if (destination && (game.edge || (game.speed < .015 &&
          hypot(destination.x - game.x, destination.z - game.z) < .025))) destination = null;
      if (game.cargo !== before.cargo) {
        destination = null;
        notification = game.cargo === 3 ? 'Cargo full' : '+1 crystal';
        until = game.elapsed + 1.15;
        tone(587, 784, .14);
        tone(988, 1319, .31, .087);
      }
      if (game.beam && game.elapsed >= nextPulse) {
        nextPulse = game.elapsed + .105;
        tone(112 + game.sites[game.target].fraction * 190, 61, .17, 0, .032, 'triangle');
      }
      if (game.won && !before.won) tone(70, 360, 1.7, .35, .075, 'triangle');
      if (game.launch >= 2.18) overlay(true);
      return game;
    }

    function display(view, width, height) {
      camera = view;
      radar(map, game);
      const dock = game.target === 3;
      const target = game.sites[game.target];
      const progress = dock ? 0 : target.fraction;
      const right = target.x - game.x, down = target.z - game.z;
      const pin = new T.Vector3(right, dock ? 4.17 : 2.52, down).project(view);
      const x = (pin.x + 1) * width / 2, y = (1 - pin.y) * height / 2;
      const side = width < 720 ? 45 : 67;
      const top = width < 720 ? 105 : 38;
      const bottom = height - (width < 720 && height > 500 ? 153 : 114);
      const px = clamp(x, side + (dock ? 17 : 0), width - side - (dock ? 17 : 0));
      let py = clamp(y, min(top, height * .24), bottom);
      const leftEdge = get('.readout').getBoundingClientRect().right + 42;
      if (px < leftEdge && py < assist.getBoundingClientRect().bottom + 22) {
        py = min(height * .45, assist.getBoundingClientRect().bottom + 25);
      }
      if (px > width - (width < 720 ? 157 : width * .16 + 66) && py < 210) {
        py = min(height * .49, 116 + min(164, max(width * .11, 92)));
      }
      const direction = Math.abs(px - x) + Math.abs(py - y) > 8 ? atan2(px - x, y - py) : 0;
      mark.style.left = px + 'px';
      mark.style.top = py + 'px';
      mark.classList.toggle('dock', dock);
      mark.hidden = game.won;
      mark.setAttribute('aria-label', dock ? 'Approach the lander' : 'Approach marked crystal');
      mark.title = mark.getAttribute('aria-label');
      arrow.style.transform = 'rotate(' + direction + 'rad)';
      set(distance, (dock ? 'Base · ' : '') + game.distance.toFixed(1) + ' m');
      text('#ground-speed', game.speed.toFixed(1) + ' m/s');
      text('#skid-alt', max(0, game.alt).toFixed(1) + ' m');
      text('#fuel-left', Math.ceil(game.fuel * 100) + '%');
      get('#fuel-left').classList.toggle('low', game.fuel < .2);
      text('#climb', game.landed ? 'Landed' : (manual || Math.abs(game.vy) > .05) ?
        (game.vy >= 0 ? '↑ ' : '↓ ') + Math.abs(game.vy).toFixed(1) + ' m/s' : '');
      get('#climb').classList.toggle('low', game.vy < -.85);
      assist.setAttribute('aria-pressed', String(!manual));
      set(assist.querySelector('span'), manual ? 'Manual lift' : 'Alt hold');
      for (const el of commands) el.classList.toggle('burn', isHeld(el.dataset.held));
      // Project the stop distance at full horizontal braking thrust onto the surface.
      brakeVector.hidden = game.speed < .6 || game.won;
      if (!brakeVector.hidden) {
        const k = game.stop / game.speed;
        const point = new T.Vector3(game.vx * k, .1, game.vz * k).project(view);
        const endX = (point.x + 1) * width / 2, endY = (1 - point.y) * height / 2;
        const bx = clamp(endX, 49, width - 49);
        const by = clamp(endY, height * .26, height * .72);
        brakeVector.style.left = bx + 'px';
        brakeVector.style.top = by + 'px';
        brakeVector.firstElementChild.style.transform = 'rotate(' + atan2(game.vx, -game.vz) + 'rad)';
        set(brakeVector.lastElementChild, game.stop.toFixed(1) + ' m stop');
      }
      set(objective, game.won ? 'Launching' : dock ? 'Return to base' : 'Mine 3 crystals');
      text('#ore-count', game.cargo + '/3');
      text('.flight-clock', clock(game.elapsed));
      slots.forEach((el, i) => el.classList.toggle('full-slot', i < game.cargo));
      get('#flight-cargo').setAttribute('aria-label', game.cargo + ' of 3 crystals');
      tool.hidden = dock;
      tool.classList.toggle('ready', game.near);
      tool.style.setProperty('--progress', String(progress));
      set(tool.querySelector('span'), game.beam ? Math.floor(progress * 100) + '%' : 'Hold to mine');
      const close = game.near || (dock && game.distance <= game.dock);
      const braking = game.braking && game.speed > .03;
      const message = game.won ? 'Payload secured' : game.beam ? 'Extracting' :
        game.fuel <= 0 ? 'Fuel depleted' : game.edge ? 'Boundary · Auto brake' :
        manual && game.vy < -.8 ? 'Falling · Thrust up' :
        game.elapsed < until ? notification :
        close && game.y > 4.4 ? 'Descend to reach the surface' :
        close && Math.abs(game.vy) >= .55 ? 'Steady your altitude' :
        braking ? 'Braking' : close && dock ? 'Brake to unload' :
        game.near ? 'In range · Hold to mine' :
        heldDig() && !dock ? 'Move closer to a crystal' :
        game.landed ? 'On surface · Thrust up' :
        destination ? 'Flying to waypoint' :
        manual ? 'Manual lift · Release to fall' :
        dock ? 'Brake by the orange lander' :
        !game.started ? 'Tap a crystal or steer with thrust' :
        game.speed > .65 && Math.abs(game.fx) + Math.abs(game.left) + Math.abs(game.right) < .1 ? 'Coasting' : '';
      text('#miner-tip', message);
    }
    return { tick, display, exit, open, get active() { return !!game; } };
  }
  L.miner = miner;
})(window.Lunar, window.Cell3D);
