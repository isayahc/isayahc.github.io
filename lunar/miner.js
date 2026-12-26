// Input, display and sound for the in-page MA-06 mission. Rust owns the run.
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
    const row = read(ptr, 32);
    return {
      x: row[0], z: row[1], heading: row[2], elapsed: row[3], cargo: row[4], target: row[5],
      distance: row[6], near: !!row[7], beam: !!row[8], launch: row[9], won: !!row[10],
      started: !!row[11], reach: row[12], dock: row[13], limit: row[14], grade: row[15], edge: !!row[16], phase: row[17],
      sites: [18, 21, 24, 27].map(i => ({ x: row[i], z: row[i + 1], fraction: row[i + 2] }))
    };
  }
  function radar(ctx, s) {
    const r = 144, scale = 6.85;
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
    const held = new Set();
    const keys = new Set(['KeyW','KeyS','KeyA','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space']);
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
      steerId = digId = null;
      controls = [0, 0];
      destination = null;
      knob.style.transform = '';
      pressing = false;
    }
    function begin(sector) {
      clear();
      level = sector;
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
      text('#run-title', complete ? 'Cargo sent' : 'Paused');
      set(resume, complete ? (level === 2 ? 'Play sector 1' : 'Next sector') : 'Resume');
      text('#reset-miner', complete ? 'Retry' : 'Restart');
      if (complete) {
        let record = 0;
        try {
          const key = 'ma06.miner.v1.' + level;
          record = Number(localStorage.getItem(key)) || 0;
          if (!record || game.elapsed < record) localStorage.setItem(key, String(game.elapsed));
        } catch { /* Offline play also works without storage. */ }
        const suffix = !record ? '3 crystals delivered' : record > game.elapsed ? 'New personal best' : 'Best ' + clock(record);
        text('#run-result', clock(game.elapsed) + '  ·  ' + suffix);
        [523, 659, 784, 1046].forEach((n, i) => tone(n, n, .39, .108 * i));
      } else {
        text('#run-result', game.cargo === 3 ? 'Drive back to the orange lander to ship your cargo.' :
          'Drive close to each blue crystal and hold to mine. Return all three to the orange lander.');
      }
      resume.focus({ preventScroll: true });
    }
    function continueRun() {
      if (ended) begin((level + 1) % 3);
      else {
        sheet.hidden = true;
        hud.focus({ preventScroll: true });
        switchMode(true);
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
      if (e.code !== 'Space') destination = null;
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
    // A tap on the terrain also sets a destination. Resolve the ground point through
    // the current camera, then send the same direction inputs as the keyboard.
    canvas.addEventListener('pointerdown', e => {
      if (!open() || e.button || !camera) return;
      e.preventDefault();
      hud.focus({ preventScroll: true });
      const b = canvas.getBoundingClientRect();
      const ray = new T.Vector3((e.clientX - b.left) * 2 / b.width - 1, 1 - (e.clientY - b.top) * 2 / b.height, .5);
      ray.unproject(camera).sub(camera.position).normalize();
      if (ray.y >= -.001) return;
      const point = camera.position.clone().addScaledVector(ray, -camera.position.y / ray.y);
      destination = { x: game.x + point.x, z: game.z + point.z };
    });

    function tick(dt) {
      if (!open()) return game;
      const sign = (letter, arrow) => Number(held.has('Key' + letter) || held.has('Arrow' + arrow));
      let dx = sign('D', 'Right') - sign('A', 'Left') + controls[0];
      let dz = sign('S', 'Down') - sign('W', 'Up') + controls[1];
      if (destination && (dx || dz)) destination = null;
      if (destination) {
        const x = destination.x - game.x, z = destination.z - game.z, length = hypot(x, z);
        if (length < .23 || (game.near && heldDig())) destination = null;
        else { dx = x / length; dz = z / length; }
      }
      const before = game;
      game = decode(L.api.miner_update(dt, dx, dz, Number(heldDig())));
      if (destination && (game.edge || (game.near &&
          hypot(destination.x - game.sites[game.target].x, destination.z - game.sites[game.target].z) < 2.8))) {
        destination = null;
      }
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
      const top = width < 720 ? 112 : 60;
      const bottom = height - (width < 720 && height > 500 ? 153 : 114);
      const px = clamp(x, side + (dock ? 17 : 0), width - side - (dock ? 17 : 0));
      let py = clamp(y, min(top, height * .24), bottom);
      if (px < Math.min(width * .49, 242) && py < 140) py = Math.min(height * .43, 145);
      if (px > width - (width < 720 ? 157 : width * .16 + 66) && py < 210) {
        py = min(height * .49, 116 + min(164, max(width * .11, 92)));
      }
      const direction = Math.abs(px - x) + Math.abs(py - y) > 8 ? atan2(px - x, y - py) : 0;
      mark.style.left = px + 'px';
      mark.style.top = py + 'px';
      mark.classList.toggle('dock', dock);
      mark.hidden = game.won;
      arrow.style.transform = 'rotate(' + direction + 'rad)';
      set(distance, (dock ? 'Base · ' : '') + game.distance.toFixed(1) + ' m');
      set(objective, game.won ? 'Launching' : dock ? 'Return to base' : 'Mine 3 crystals');
      text('#ore-count', game.cargo + '/3');
      text('.flight-clock', clock(game.elapsed));
      slots.forEach((el, i) => el.classList.toggle('full-slot', i < game.cargo));
      get('#flight-cargo').setAttribute('aria-label', game.cargo + ' of 3 crystals');
      tool.hidden = dock;
      tool.classList.toggle('ready', game.near);
      tool.style.setProperty('--progress', String(progress));
      set(tool.querySelector('span'), game.beam ? Math.floor(progress * 100) + '%' : 'Hold to mine');
      const message = game.won ? 'Payload secured' : game.beam ? 'Extracting' :
        game.elapsed < until ? notification : game.near ? 'In range · Hold to mine' :
        heldDig() && !dock ? 'Move closer to a crystal' : game.edge ? 'Edge of the field' :
        dock ? 'Drive to the orange lander' : '';
      text('#miner-tip', message);
    }
    return { tick, display, exit, open, get active() { return !!game; } };
  }
  L.miner = miner;
})(window.Lunar, window.Cell3D);
