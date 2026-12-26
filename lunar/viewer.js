(function (L, T) {
  'use strict';
  const host = document.getElementById('lunar');
  const find = selector => host.querySelector(selector);
  const canvas = find('.viewport');
  const panel = find('.pilot');
  const run = find('#run'), split = find('#split'), full = find('#fullscreen');
  const camera = find('#camera'), options = find('#cameras');
  const labels = find('.anatomy');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const home = { yaw: .416, pitch: .082, zoom: 1, detail: 0 };
  const presets = {
    track: home,
    orbit: { ...home, pitch: .278, zoom: 1.14 },
    gait: { ...home, yaw: .748, pitch: 1.028, zoom: 1.418 },
    top: { ...home, yaw: 0, pitch: 1.527, zoom: 1.392 },
    side: { ...home, yaw: Math.PI / 2, pitch: .149, zoom: 1.125 },
    pod: { ...home, yaw: .348, pitch: .146, detail: 1 }
  };
  const state = { ...home, travel: .428, split: 0 };
  const target = { ...home, split: 0 };
  let stage, width, height, active = false, visible = false;
  let playing = !reduced.matches, view = 'track', raf = 0, last = 0;
  let frames = 0, total = 0, inspected = false;
  function description(button, message) {
    button.title = message;
    button.setAttribute('aria-label', message);
  }
  function reflect() {
    host.classList.toggle('stopped', !playing || !!target.split);
    description(run, target.split ? 'Reassemble and play' : playing ? 'Pause' : 'Play');
    split.setAttribute('aria-pressed', String(!!target.split));
    split.querySelector('span').textContent = target.split ? 'Assemble' : 'Explode';
    const analyzing = view === 'gait';
    host.classList.toggle('gait', analyzing);
    find('.stride-line').hidden = !analyzing;
    find('#mode').textContent = target.split ? 'Exploded view' : analyzing ? 'Tripod gait' : 'FormaRust · WASM';
    find('#cad-parts').hidden = !target.split;
    for (const button of options.children) {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }
    find('.hint').hidden = analyzing || !options.hidden || !!target.split || inspected;
  }

  // Attach leader lines to the projected joints. Split the two columns after an orbit
  // so a label stays on the same side of the screen as its part.
  const tags = [...labels.querySelectorAll('[data-part]')].map(label => {
    const create = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
    const path = create('path'), dot = create('circle');
    dot.setAttribute('r', '4');
    find('.leaders').append(path, dot);
    return { label, path, dot, name: label.dataset.part };
  });
  function annotate() {
    labels.hidden = state.split < .94 || !target.split;
    if (labels.hidden) return;
    const { head, battery, scanner } = stage.rover.hull;
    const parts = { head, battery, scanner, leg: stage.rover.legs[4].shin };
    const small = width < 670;
    const shown = [];
    for (const t of tags) {
      const pos = parts[t.name].getWorldPosition(new T.Vector3()).project(stage.camera);
      t.x = (pos.x + 1) * width / 2;
      t.y = (1 - pos.y) * height / 2;
      const hide = (small && (t.name === 'leg' || t.name === 'scanner')) ||
        pos.z > 1 || Math.abs(pos.y) > .93 || Math.abs(pos.x) > .97 || !options.hidden;
      for (const el of [t.path, t.dot, t.label]) el.style.display = hide ? 'none' : '';
      if (!hide) shown.push(t);
    }
    shown.sort((a, b) => a.x - b.x);
    const left = shown.splice(0, Math.ceil(shown.length / 2));
    for (const group of [left, shown]) {
      const edge = Math.max(16, width * .058);
      let lastY = height > 520 ? 48 : 15;
      group.sort((a, b) => a.y - b.y);
      group.forEach((t, i) => {
        const w = t.label.offsetWidth, h = t.label.offsetHeight;
        const x = group === left ? edge : width - w - edge;
        const upper = height * .64 - 46 * (group.length - i - 1);
        const y = small ? height * .221 + i * 39 : clamp(t.y - 43, lastY + 46, upper);
        lastY = y;
        t.label.style.transform = 'translate(' + x + 'px,' + (y - h / 2) + 'px)';
        const start = small ? x + w / 2 : group === left ? x + w : x;
        const elbow = small ? start : start + (group === left ? 28 : -28);
        t.path.setAttribute('d', 'M' + start + ' ' + y + ' L' + elbow + ' ' + (small ? y + 25 : y) + ' L' + t.x + ' ' + t.y);
        t.dot.setAttribute('cx', t.x);
        t.dot.setAttribute('cy', t.y);
      });
    }
  }
  // Project the same joints used by the meshes. Nothing is interpolated in screen space.
  const overlay = find('.skeleton');
  const dial = find('#stride');
  const count = find('#contacts'), swinging = find('#swinging');
  const paths = Array.from({ length: 6 }, () => {
    const create = tag => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      overlay.append(el);
      return el;
    };
    return { chain: create('path'), joints: [create('circle'), create('circle'), create('circle'), create('circle')] };
  });
  function gait() {
    if (view !== 'gait') return;
    const { rover, camera } = stage;
    const point = new T.Vector3();
    const planted = rover.status.planted;
    rover.legs.forEach((leg, i) => {
      const { chain, joints } = paths[i];
      const stance = leg.stance;
      const color = stance ? '#ff8a43' : '#87e6ff';
      const lines = [leg.pivot, leg.femur, leg.shin, leg.shoe].map((object, j) => {
        object.getWorldPosition(point).project(camera);
        const x = (point.x + 1) * width / 2, y = (1 - point.y) * height / 2;
        const dot = joints[j];
        dot.setAttribute('cx', x);
        dot.setAttribute('cy', y);
        dot.setAttribute('r', j === 3 ? 6 : 3);
        dot.setAttribute('stroke', color);
        dot.setAttribute('fill', j === 3 && stance ? color : '#0b1721');
        return x + ' ' + y;
      });
      chain.setAttribute('d', 'M' + lines.join(' L'));
      chain.setAttribute('stroke', color);
    });
    find('#ik-error').textContent = 'Max IK error ' + (rover.status.residual * 1000).toFixed(3) + ' mm';
    count.textContent = planted + ' planted';
    swinging.textContent = 6 - planted + ' swing';
    dial.value = (state.travel / L.step % 1) * 1000;
  }
  let strideOrigin = null;
  dial.addEventListener('pointerdown', () => {
    playing = false;
    strideOrigin = Math.floor(state.travel / L.step) * L.step;
    reflect();
  });
  dial.addEventListener('lostpointercapture', () => { strideOrigin = null; });
  dial.addEventListener('input', () => {
    playing = false;
    const start = strideOrigin ?? Math.floor(state.travel / L.step) * L.step;
    state.travel = start + Math.min(.99999, dial.valueAsNumber / 1000) * L.step;
    reflect();
    schedule();
  });

  function schedule() {
    if (!raf && active && visible && !document.hidden) raf = requestAnimationFrame(tick);
  }
  const miner = L.miner(host, canvas, enabled => {
    menu(false);
    cancelAnimationFrame(raf);
    raf = last = 0;
    if (!enabled) {
      state.game = null;
      reflect();
    }
    if (active) resize();
    schedule();
  }, schedule);
  let dwell = 0;
  state.seconds = 0;
  let slowFrames = 0, redraw = true;
  function resize(quality = stage.quality) {
    width = host.clientWidth;
    height = host.clientHeight;
    stage.resize(width, height, quality);
    redraw = true;
    schedule();
  }
  function tick(now) {
    raf = 0;
    if (!active || !visible || document.hidden) { last = 0; return; }
    const elapsed = last ? (now - last) / 1000 : 0;
    const dt = clamp(elapsed, 0, .086);
    if (miner.active) {
      const game = miner.tick(Math.min(elapsed, .25));
      if (elapsed > .046 && stage.quality > .65 && miner.open()) {
        // Keep the HUD at native pixel density when reducing only the 3D resolution.
        if (++slowFrames >= 12) {
          slowFrames = 0;
          resize(Math.max(.62, stage.quality * .8));
        }
      } else slowFrames = Math.max(0, slowFrames - 1);
      if (game) {
        const prior = state.game;
        state.game = game;
        if (miner.open()) state.seconds += dt;
        // The HUD clock can advance without resubmitting an unchanged 3D scene.
        if (redraw || !prior || game.won || game.beam || prior.beam ||
            game.cargo !== prior.cargo || game.phase !== prior.phase ||
            game.x !== prior.x || game.z !== prior.z || game.heading !== prior.heading) {
          stage.draw(state);
          redraw = false;
        }
        miner.display(stage.camera, width, height);
      }
      last = now;
      if (miner.open()) schedule();
      return;
    }
    const walking = playing && !target.split && state.split < .002;
    if (walking) state.seconds += dt;
    if (view === 'track' && !target.split && state.split < .002) {
      const ptr = L.api.miner_tour(state.travel, dwell, walking ? dt : 0);
      state.tour = new Float64Array(L.api.memory.buffer, ptr, 6).slice();
      [state.travel, dwell] = state.tour;
    } else {
      state.tour = null;
      dwell = 0;
      if (walking) {
        state.travel = L.api.advance(state.travel, dt);
        if (view === 'orbit') target.yaw += dt * .247;
      }
    }
    // Allow time for shader compilation, then downsample on slower GPUs.
    if (walking && elapsed > 0 && ++frames > 5 && frames <= 35) {
      total += elapsed;
      if (frames === 35 && total > .96) resize(total > 1.8 ? .60 : .81);
    }
    let moving = false;
    for (const key of Object.keys(target)) {
      const gap = target[key] - state[key];
      if (reduced.matches || Math.abs(gap) < .00025) state[key] = target[key];
      else {
        const rate = key === 'split' ? 5.6 : 9.6;
        state[key] = lerp(state[key], target[key], 1 - Math.exp(-Math.max(dt, .016) * rate));
        moving = true;
      }
    }
    stage.draw(state);
    annotate();
    gait();
    last = now;
    if (walking || moving || (playing && !target.split)) schedule();
    else last = 0;
  }
  function sync() {
    last = 0;
    if (document.hidden || !visible || !active) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else schedule();
  }
  function select(name) {
    const pose = presets[name];
    view = name;
    if (['pod', 'orbit', 'gait'].includes(name)) target.split = 0;
    const turn = (pose.yaw - state.yaw) % (2 * Math.PI);
    Object.assign(target, pose, { yaw: state.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) });
    if (name === 'orbit' && !target.split) playing = true;
    reflect();
    schedule();
  }
  function togglePlay() {
    if (target.split) { explode(); playing = true; }
    else playing = !playing;
    reflect();
    schedule();
  }
  let previous;
  function explode() {
    if (!target.split) {
      previous = { ...target, view };
      target.split = 1;
      view = 'assembly';
      const turn = 1.06 - state.yaw;
      Object.assign(target, { pitch: .176, yaw: state.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)), zoom: 1.04, detail: 0 });
    } else {
      if (view === 'assembly') {
        view = previous.view;
        for (const key of Object.keys(target)) target[key] = previous[key];
      }
      target.split = 0;
    }
    reflect();
    schedule();
  }
  function menu(open) {
    options.hidden = !open;
    camera.setAttribute('aria-expanded', String(open));
    reflect();
    schedule();
  }
  function expand(on) {
    host.classList.toggle('full', on);
    description(full, on ? 'Exit full screen' : 'Full screen');
    if (active) resize();
  }
  async function fullscreen() {
    const open = !host.classList.contains('full');
    expand(open);
    try {
      if (open) await host.requestFullscreen?.();
      else if (document.fullscreenElement === host) await document.exitFullscreen();
    } catch {
      // Use a fixed, viewport-sized panel where native full screen is restricted.
    }
  }
  find('#cad-parts').addEventListener('click', () => {
    const bytes = Uint8Array.from(atob(window.MA06.cad), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MA-06-CAD.zip';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  });
  run.addEventListener('click', togglePlay);
  split.addEventListener('click', explode);
  full.addEventListener('click', fullscreen);
  document.addEventListener('fullscreenchange', () => expand(document.fullscreenElement === host));
  camera.addEventListener('click', () => menu(options.hidden));
  options.addEventListener('click', e => {
    const name = e.target.dataset.view;
    if (!name) return;
    menu(false);
    select(name);
    camera.focus({ preventScroll: true });
  });
  document.addEventListener('click', e => {
    if (!options.hidden && !e.target.closest('.view-menu')) menu(false);
  });
  find('.view-menu').addEventListener('focusout', e => {
    if (!options.hidden && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) menu(false);
  });
  // One finger orbits horizontally on the page. Native vertical page scrolling remains available.
  const pointers = new Map();
  let drag;
  const separation = () => {
    const [a, b] = [...pointers.values()];
    return Math.max(.1, Math.hypot(a.x - b.x, a.y - b.y));
  };
  function startDrag() {
    if (!pointers.size) { drag = null; return; }
    const first = pointers.values().next().value;
    drag = { ...first, ...target, distance: pointers.size > 1 ? separation() : 0 };
  }
  function freeView() {
    if (view === 'free' || view === 'gait') return;
    view = 'free';
    inspected = true;
    reflect();
  }
  canvas.addEventListener('pointerdown', e => {
    if (miner.active || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startDrag();
  });
  canvas.addEventListener('lostpointercapture', e => {
    pointers.delete(e.pointerId);
    startDrag();
  });
  canvas.addEventListener('pointermove', e => {
    if (miner.active || !drag || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) target.zoom = clamp(drag.zoom * drag.distance / separation(), .71, 1.79);
    else {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) < 3) return;
      target.yaw = drag.yaw - dx * .007;
      target.pitch = clamp(drag.pitch + dy * .005, -.039, 1.55);
    }
    freeView();
    schedule();
  });
  canvas.addEventListener('wheel', e => {
    if (!host.classList.contains('full')) return;
    e.preventDefault();
    target.zoom = clamp(target.zoom * Math.exp(e.deltaY * .001), .71, 1.79);
    schedule();
  }, { passive: false });
  document.addEventListener('keydown', e => {
    if (miner.active || !active || !visible || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape') {
      if (!options.hidden) { menu(false); camera.focus({ preventScroll: true }); }
      else if (host.classList.contains('full')) fullscreen();
      else if (target.split) explode();
      return;
    }
    if (e.target !== canvas) return;
    switch (e.key.toLowerCase()) {
      case 'arrowleft': target.yaw -= .14; freeView(); break;
      case 'arrowright': target.yaw += .14; freeView(); break;
      case 'arrowup': target.pitch = Math.min(1.55, target.pitch + .1); freeView(); break;
      case 'arrowdown': target.pitch = Math.max(-.039, target.pitch - .1); freeView(); break;
      case '+': case '=': target.zoom = Math.max(.71, target.zoom - .09); break;
      case '-': target.zoom = Math.min(1.79, target.zoom + .09); break;
      case 'r': target.split = 0; select('track'); break;
      case ' ': togglePlay(); break;
      case 'e': explode(); break;
      default: return;
    }
    e.preventDefault();
    schedule();
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) playing = false;
    reflect();
    schedule();
  });
  function fallback() {
    active = false;
    miner.exit();
    find('#play-miner').hidden = true;
    sync();
    if (host.classList.contains('full')) fullscreen();
    panel.hidden = labels.hidden = true;
    find('#mode').textContent = 'Kinematic study';
    host.classList.remove('ready', 'gait');
    canvas.tabIndex = -1;
    find('.no-webgl').hidden = false;
  }
  function start() {
    if (!T || !L.api || !canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })) {
      fallback();
      return;
    }
    try {
      stage = L.stage(canvas);
      resize(1);
      stage.draw(state);
      find('.no-webgl').hidden = true;
      active = true;
      canvas.tabIndex = 0;
      panel.hidden = false;
      find('#play-miner').hidden = false;
      host.classList.add('ready');
      reflect();
      sync();
    } catch (error) {
      console.error('Could not initialize the rover', error);
      fallback();
    }
  }
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); fallback(); });
  canvas.addEventListener('webglcontextrestored', () => requestAnimationFrame(start));
  document.addEventListener('visibilitychange', sync);
  new ResizeObserver(() => {
    if (active && (width !== host.clientWidth || height !== host.clientHeight)) resize();
  }).observe(host);
  let attempted = false;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible && !attempted) {
      attempted = true;
      requestAnimationFrame(start);
    } else sync();
  }).observe(host);
})(window.Lunar, window.Cell3D);
