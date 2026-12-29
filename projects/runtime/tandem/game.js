const $ = id => document.getElementById(id),
  show = (id, vis) => ($(id).hidden = !vis);
function text(id, value) {
  const el = $(id);
  if (el.textContent !== String(value)) el.textContent = String(value);
}
function ref(id, icon) {
  $(id)
    .querySelector('use')
    .setAttribute('href', '#' + icon);
}
const letters = [
  ['1111111', '1111111', '0011100', '0011100', '0011100', '0011100', '0011100', '0011100', '0011100'],
  ['0111110', '1111111', '1100011', '1100011', '1111111', '1111111', '1100011', '1100011', '1100011'],
  ['1100011', '1110011', '1111011', '1111011', '1101111', '1101111', '1100111', '1100011', '1100011'],
  ['1111100', '1111110', '1100111', '1100011', '1100011', '1100011', '1100111', '1111110', '1111100'],
  ['1111111', '1111111', '1100000', '1111110', '1111110', '1100000', '1100000', '1111111', '1111111'],
  [
    '110000011',
    '111000111',
    '111101111',
    '110111011',
    '110111011',
    '110010011',
    '110000011',
    '110000011',
    '110000011'
  ]
];
function glyph(rows, dx) {
  let d = '';
  rows.forEach((s, y) => {
    for (const m of s.matchAll(/1+/g))
      d += 'M' + (m.index + dx) + ' ' + y + 'h' + m[0].length + 'v1h-' + m[0].length + 'z';
  });
  return d;
}
$('word').innerHTML = '<path d="' + letters.map((l, i) => glyph(l, i * 9)).join('') + '"/>';
let lastTime = '';
const numbers = [
  ['011110', '111111', '110011', '110011', '110011', '110011', '110011', '111111', '011110'],
  ['001100', '011100', '111100', '001100', '001100', '001100', '001100', '111111', '111111'],
  ['111110', '111111', '000011', '001111', '011110', '110000', '110000', '111111', '111111'],
  ['111110', '111111', '000011', '011110', '011110', '000011', '000011', '111111', '111110'],
  ['110011', '110011', '110011', '110011', '111111', '111111', '000011', '000011', '000011'],
  ['111111', '111111', '110000', '111110', '111111', '000011', '000011', '111111', '111110'],
  ['011111', '111111', '110000', '111110', '111111', '110011', '110011', '111111', '011110'],
  ['111111', '111111', '000011', '000110', '001100', '011000', '011000', '011000', '011000'],
  ['011110', '111111', '110011', '011110', '111111', '110011', '110011', '111111', '011110'],
  ['011110', '111111', '110011', '110011', '111111', '011111', '000011', '111111', '111110']
];
const paths = numbers.map(n => [0, 8, 20, 28].map(dx => glyph(n, dx + 1)));
function timeHUD(t) {
  let a = (10 - t).toFixed(2).padStart(5, '0');
  if (a === lastTime) return;
  lastTime = a;
  $('digits').innerHTML =
    '<path d="' + paths[a[0]][0] + paths[a[1]][1] + 'M17 7h2v2h-2z' + paths[a[3]][2] + paths[a[4]][3] + '"/>';
  $('digits').setAttribute('aria-label', a + ' seconds remaining');
  $('digits').style.color = t > 8 ? '#ff9367' : '';
  $('timeStrip').style.setProperty('--value', String(1 - t / 10));
}
// One authoritative flight. The second browser receives observations and sends controls.
let s = newFlight(),
  role = 'solo',
  transport = '',
  link = null,
  pending = null,
  mode = '',
  partner = null;
let ready = [false, false],
  count = 0,
  seq = 1,
  lastHeard = 0,
  rtt = null,
  lastProbe = 0,
  lastPublish = 0,
  lastSend = 0;
let socketKey = '',
  waitTimer = 0,
  toastTimer = 0,
  localWindow = false;
let remoteBurn = false,
  shadowKeys = [false, false],
  remoteAt = 0;
const keys = new Set(),
  pressed = [new Set(), new Set()],
  step = 1 / 120;
const names = ['Tranquility', 'East Ridge', 'Far Horizon'];
const lessons = [
  'Coast to about 7.5 m, then hold both thrusters. If you start to rise, ease off.',
  'The pad is to your right. Lead with a two-second left burn, coast, then brake together.',
  'The pad is far left. Start on the right engine for about 2.6 seconds. Let the ship level before you brake.'
];
const idleTips = [
  'Land in 10 seconds. Fire both thrusters to slow down.',
  'Aim right. Lead with the left thruster, then brake together.',
  'Aim left. Lead with the right thruster, then brake together.'
];
const active = () => ['flying', 'count'].includes(s.phase);
const done = () => ['won', 'lost'].includes(s.phase);
const own = () => (role === 'guest' ? 1 : 0);
const modal = () => $('pair').open || $('info').open || $('invitePanel').open;
function hint(message, ms = 2700) {
  clearTimeout(toastTimer);
  text('toast', message);
  show('toast', !!message);
  toastTimer = setTimeout(() => show('toast', false), ms);
}
function act(name, fn) {
  $(name).addEventListener('click', fn);
}
let audioCtx,
  noiseGain,
  audible = true,
  noiseState = 0;
function warm() {
  if (!audible || typeof AudioContext === 'undefined') return;
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return;
  }
  try {
    const a = (audioCtx = new AudioContext()),
      buf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate),
      arr = buf.getChannelData(0);
    for (let i = 0; i < arr.length; i++) arr[i] = Math.random() * 2 - 1;
    const noise = a.createBufferSource(),
      eq = a.createBiquadFilter();
    noiseGain = a.createGain();
    noiseGain.gain.value = 0;
    noise.buffer = buf;
    noise.loop = true;
    eq.type = 'lowpass';
    eq.frequency.value = 590;
    noise.connect(eq).connect(noiseGain).connect(a.destination);
    noise.start();
  } catch {}
}
function tone(f, len = 0.09, delay = 0, vol = 0.045, end = f) {
  if (!audioCtx || !audible) return;
  const a = audioCtx,
    osc = a.createOscillator(),
    v = a.createGain(),
    start = a.currentTime + delay;
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(f, start);
  osc.frequency.exponentialRampToValueAtTime(end, start + len);
  v.gain.setValueAtTime(0.001, start);
  v.gain.linearRampToValueAtTime(vol, start + 0.012);
  v.gain.exponentialRampToValueAtTime(0.001, start + len);
  osc.connect(v).connect(a.destination);
  osc.start(start);
  osc.stop(start + len + 0.025);
}
function rumble() {
  const thrust = audible && !document.hidden && (!localWindow || document.hasFocus()) ? +s.left + +s.right : 0;
  if (noiseGain && thrust !== noiseState) {
    noiseState = thrust;
    noiseGain.gain.setTargetAtTime(thrust * 0.13, audioCtx.currentTime, 0.027);
  }
}
act('sound', () => {
  audible = !audible;
  if (audible) {
    warm();
    tone(640);
  }
  ref('sound', audible ? 'audio' : 'muted');
  $('sound').title = audible ? 'Mute sound' : 'Enable sound';
  $('sound').setAttribute('aria-label', $('sound').title);
  rumble();
});
act('full', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    hint('Fullscreen is unavailable in this browser.');
  }
});
document.addEventListener('fullscreenchange', () => {
  ref('full', document.fullscreenElement ? 'shrink' : 'expand');
  $('full').setAttribute(
    'aria-label',
    ($('full').title = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen')
  );
});
act('guide', () => {
  if (!active()) $('info').showModal();
});
for (const dlg of [$('info'), $('pair')]) {
  dlg.querySelectorAll('.close').forEach(btn => (btn.onclick = () => dlg.close()));
  dlg.onclick = event => {
    const r = dlg.getBoundingClientRect();
    if (
      event.target === dlg &&
      (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
    )
      dlg.close();
  };
}
// A key is held until release, lost capture or a window switch. Local paired
// windows also pass the other pilot's physical key through to its owner.
function held(i) {
  return (
    pressed[i].size > 0 ||
    keys.has(i ? 'KeyD' : 'KeyA') ||
    keys.has(i ? 'ArrowRight' : 'ArrowLeft') ||
    (keys.has('Space') && (role === 'solo' || own() === i))
  );
}
function clearInput(emit = true) {
  pressed.forEach(set => set.clear());
  keys.clear();
  shadowKeys = [false, false];
  if (emit) sendInput();
}
function sendInput() {
  if (!link) return;
  if (role === 'guest') link.send({ k: 'thrust', seq, on: held(1) || shadowKeys[1], pass: localWindow && held(0) });
  if (role === 'host' && localWindow) link.send({ k: 'keys', seq, on: held(1) });
  lastSend = performance.now();
}
function release() {
  clearInput();
  rumble();
}
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', release);
let keyboardFocus = false;
window.addEventListener(
  'pointerdown',
  () => {
    keyboardFocus = false;
  },
  { capture: true }
);
window.addEventListener('keydown', e => {
  if (e.code === 'Tab') keyboardFocus = true;
  if (e.ctrlKey || e.metaKey || e.altKey || modal()) return;
  const k = e.code;
  if (k === 'Enter' || k === 'NumpadEnter') {
    if (document.activeElement?.matches('button:focus-visible:not(#go)') && e.code === 'Enter' && keyboardFocus)
      return;
    e.preventDefault();
    if (!e.repeat) go();
    return;
  }
  if (k === 'KeyR' && role !== 'guest' && !e.repeat) {
    e.preventDefault();
    resetFlight(s.level);
    return;
  }
  if (!['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) return;
  e.preventDefault();
  if (e.repeat) return;
  warm();
  keys.add(k);
  if (!active() && role === 'solo' && s.phase === 'ready') hint('Start descent first, then hold to fire.', 1700);
  sendInput();
});
window.addEventListener('keyup', e => {
  if (keys.delete(e.code)) sendInput();
});
for (let i = 0; i <= 1; i++) {
  const el = $(i ? 'right' : 'left');
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.button !== 0 || el.disabled || modal()) return;
    warm();
    el.setPointerCapture(e.pointerId);
    pressed[i].add(e.pointerId);
    sendInput();
    if (!active())
      hint(
        role === 'solo' ? 'Start descent first, then hold to fire.' : 'Both pilots need to ready up first.',
        1700
      );
  });
  for (let event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    el.addEventListener(event, e => {
      if (pressed[i].delete(e.pointerId)) sendInput();
    });
  el.addEventListener('contextmenu', e => e.preventDefault());
}
function resetFlight(level) {
  s = newFlight(level);
  seq++;
  ready = [false, false];
  count = 0;
  clearInput(false);
  remoteBurn = false;
  hint('');
  publish();
}
function start() {
  const level = s.phase === 'won' && s.level < 3 ? s.level + 1 : s.level;
  s = newFlight(level);
  seq++;
  remoteBurn = false;
  shadowKeys = [false, false];
  ready = [false, false];
  count = role === 'host' ? 3 : 0;
  s.phase = count ? 'count' : 'flying';
  accum = 0;
  lastStep = performance.now();
  hint('');
  publish();
}
function signalReady(i, flag) {
  if (active()) return;
  ready[i] = flag;
  if (ready[0] && ready[1]) start();
  else publish();
}
function go() {
  if (modal()) return;
  warm();
  $('go').blur();
  if (active()) {
    if (role !== 'guest') resetFlight(s.level);
    return;
  }
  if (role === 'solo') start();
  else if (role === 'host') signalReady(0, !ready[0]);
  else link?.send({ k: 'ready', seq, value: !ready[1] });
}
act('go', go);
for (let dir of [-1, 1])
  act(dir === 1 ? 'next' : 'prev', () => {
    if (role === 'guest' || active()) return;
    resetFlight(((s.level + dir + 2) % 3) + 1);
  });

// The guest never updates the game clock or runs a second physics simulation.
function publish() {
  if (role !== 'host' || !link) return;
  link.send({ k: 'world', seq, s, count, ready });
  lastPublish = performance.now();
}
function validState(p) {
  const f = p.s;
  return (
    f &&
    [1, 2, 3].includes(f.level) &&
    ['ready', 'count', 'flying', 'won', 'lost'].includes(f.phase) &&
    ['x', 'y', 'vx', 'vy', 'a', 'w', 't', 'fuel'].every(
      field => Number.isFinite(f[field]) && Math.abs(f[field]) <= 101
    ) &&
    f.t >= 0 &&
    f.t <= 10.001 &&
    typeof f.reason === 'string' &&
    f.reason.length <= 48 &&
    typeof f.left === 'boolean' &&
    typeof f.right === 'boolean' &&
    Number.isFinite(p.count) &&
    p.count >= 0 &&
    p.count <= 3 &&
    Array.isArray(p.ready) &&
    p.ready.length === 2 &&
    p.ready.every(x => typeof x === 'boolean') &&
    Number.isSafeInteger(p.seq)
  );
}
function receive(p) {
  if (!link || !p || typeof p !== 'object') return;
  const n = performance.now();
  lastHeard = n;
  if (p.k === 'bye') {
    leave('Your co-pilot disconnected.');
    return;
  }
  if (p.k === 'ping') {
    if (Number.isFinite(p.n)) link.send({ k: 'pong', n: p.n });
    return;
  }
  if (p.k === 'pong' && p.n === lastProbe) {
    rtt = Math.max(0, Math.round(n - p.n));
    return;
  }
  if (role === 'guest' && p.k === 'world' && validState(p)) {
    const fresh = seq !== p.seq;
    s = p.s;
    count = p.count;
    ready = p.ready;
    seq = p.seq;
    if (fresh) {
      shadowKeys = [false, false];
      if (!active()) clearInput(false);
      sendInput();
    }
    if (active() && modal()) {
      if ($('pair').open) $('pair').close();
      if ($('info').open) $('info').close();
    }
    return;
  }
  if (p.seq !== seq) return;
  if (role === 'host' && p.k === 'ready' && typeof p.value === 'boolean') signalReady(1, p.value);
  if (role === 'host' && p.k === 'thrust' && typeof p.on === 'boolean') {
    remoteAt = n;
    remoteBurn = p.on;
    shadowKeys[0] = localWindow && p.pass === true;
  }
  if (role === 'guest' && localWindow && p.k === 'keys' && shadowKeys[1] !== p.on) {
    shadowKeys[1] = p.on === true;
    sendInput();
  }
}
function changeConnection(t, r, kind) {
  closePending(t);
  transport = kind;
  link = t;
  role = r;
  localWindow = kind === 'Window';
  lastHeard = performance.now();
  lastProbe = 0;
  rtt = null;
  seq = 0;
  ready = [false, false];
  clearInput(false);
  s = newFlight(s.level);
  if ($('pair').open) $('pair').close();
  if ($('info').open) $('info').close();
  if (role === 'host') resetFlight(s.level);
  else sendInput();
  hint('Connected · You fly the ' + (own() ? 'right' : 'left') + ' thruster', 2100);
  tone(520);
  tone(780, 0.14, 0.09);
}
function leave(reason = 'Disconnected. Both engines are yours.', announce = false) {
  if (announce) link?.send({ k: 'bye' });
  if ($('pair').open) $('pair').close();
  const old = link;
  role = 'solo';
  link = null;
  localWindow = false;
  transport = '';
  partner = null;
  old?.close();
  closePending();
  resetFlight(s.level);
  hint(reason, 3300);
}
function closePending(keep = null) {
  clearQR();
  clearTimeout(waitTimer);
  socketKey = '';
  if (pending && keep !== pending) pending.close();
  pending = null;
  mode = '';
  $('outgoing').value = '';
  $('incoming').value = '';
}
function networkStep(n) {
  if (!link) return;
  if ((localWindow && partner?.closed) || n - lastHeard > 8500) {
    leave('Co-pilot offline. Back to solo control.');
    return;
  }
  if (n - lastProbe > 1100) {
    lastProbe = n;
    link.send({ k: 'ping', n });
  }
  if (n - lastSend > 110) sendInput();
  if (role === 'host') {
    if (n - remoteAt > 450) {
      remoteBurn = false;
      shadowKeys[0] = false;
    }
    if (n - lastPublish > (active() ? 28 : 210)) publish();
  }
}
// A one-time browser window handshake transfers a dedicated MessagePort.
// The randomized fragment and the expected Window object identify the peer,
// in addition to checking the portfolio origin.
function portLink(port, side) {
  const t = {
    send(p) {
      try {
        port.postMessage(p);
        return true;
      } catch {
        return false;
      }
    },
    close() {
      port.close();
    }
  };
  port.onmessage = e => {
    if (link === t) receive(e.data);
  };
  changeConnection(t, side, 'Window');
}
const autoKey = location.hash.match(/^#tandem-([a-f0-9]{32})$/)?.[1];
window.addEventListener('message', e => {
  if (e.origin !== location.origin || !e.data || e.data.game !== 'tandem-v1' || role !== 'solo') return;
  if (e.source === partner && partner && socketKey && e.data.key === socketKey && e.data.kind === 'join') {
    const ch = new MessageChannel();
    partner.postMessage({ game: 'tandem-v1', kind: 'open', key: socketKey }, location.origin, [ch.port2]);
    portLink(ch.port1, 'host');
  } else if (
    autoKey &&
    window.opener &&
    e.source === window.opener &&
    e.data.key === autoKey &&
    e.data.kind === 'open' &&
    e.ports[0]
  ) {
    partner = e.source;
    portLink(e.ports[0], 'guest');
  }
});
if (autoKey && window.opener) {
  window.opener.postMessage({ game: 'tandem-v1', kind: 'join', key: autoKey }, location.origin);
}
act('popout', () => {
  closePending();
  warm();
  socketKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
  const url = new URL(location.href);
  url.hash = 'tandem-' + socketKey;
  partner = window.open(url.href, '_blank', 'popup,width=885,height=695,resizable=yes');
  if (!partner) {
    text('message', 'Allow the second window in your browser and try again.');
    return;
  }
  text('message', 'Opening the second station…');
  waitTimer = setTimeout(() => {
    socketKey = '';
    text('message', 'Could not connect the second window. Try Host flight and Join flight in two copies.');
  }, 6000);
});
addEventListener('pagehide', () => {
  if (link) leave('Disconnected.', true);
  else closePending();
});

// WebRTC signaling. QR and text exchange the same invite and reply.
function pickMode(which) {
  closePending();
  mode = which;
  text('message', '');
  show('pickMode', !which);
  show('exchange', !!which);
  show('back', !!which);
  text('pairTitle', !which ? 'Multiplayer' : which === 'host' ? 'Host flight' : 'Join flight');
  if (!which) return;
  const h = mode === 'host';
  text(
    'intro',
    h
      ? 'Use the scanner inside Tandem on both devices. Scan your co-pilot’s reply to connect.'
      : 'Scan the host’s QR code here. Then show your reply QR to the host.'
  );
  text(
    'sendLabel',
    h
      ? 'Ask Pilot 2 to open Join flight and scan this code. Then scan their reply.'
      : 'Show this reply to the host. Keep it open until both pilots connect.'
  );
  text('receiveLabel', h ? 'Paste reply instead' : 'Paste invite instead');
  $('copy').querySelector('span').textContent = h ? 'Copy invite' : 'Copy reply';
  $('scan').querySelector('span').textContent = h ? 'Scan reply' : 'Scan invite';
  $('incoming').placeholder = h ? 'Paste reply…' : 'Paste invite…';
  show('setup', true);
  show('outgoing', false);
  show('saveCode', true);
  show('makeOffer', h);
  show('makeAnswer', !h);
  show('sendBlock', false);
  show('receiveBlock', !h);
  show('accept', h);
  $('pair').scrollTop = 0;
}
function createPending() {
  pending?.close();
  const r = mode;
  const t = new PeerLink({
    onMessage: p => {
      if (link === t) receive(p);
    },
    onOpen: () => {
      if (t === pending) changeConnection(t, r, 'WebRTC');
    },
    onClose: reason => {
      if (link === t) leave(reason);
      else if (pending === t) {
        pickMode(mode);
        text('message', reason);
      }
    },
    onProgress: m => {
      if (pending === t) text('message', m);
    }
  });
  pending = t;
  return t;
}
async function generateOfferAnswer(host) {
  if (scanBusy) return;
  const t = createPending();
  setPairBusy(true);
  text('message', 'Preparing your code…');
  try {
    const incoming = host ? '' : expandQR($('incoming').value);
    const val = host ? await t.offer($('stun').checked) : await t.answer(incoming, $('stun').checked);
    if (t !== pending) return;
    $('outgoing').value = val;
    $('incoming').value = '';
    $('manual').open = false;
    text('pairTitle', host ? 'Your invite' : 'Your reply');
    show('setup', false);
    show('receiveBlock', host);
    text('message', '');
    show('zoomCode', true);
    try {
      drawCode(val);
    } catch {
      show('zoomCode', false);
      show('saveCode', false);
      show('outgoing', true);
      text(
        'sendLabel',
        host
          ? 'QR unavailable. Copy the invite to your co-pilot, then scan or paste their reply.'
          : 'QR unavailable. Copy this reply to the host.'
      );
    }
    show('sendBlock', true);
    setPairBusy(false);
    $('pair').scrollTop = 0;
  } catch (e) {
    if (t === pending) {
      text('message', e.message || 'Check the invite or try again.');
      setPairBusy(false);
    }
  }
}
act('makeOffer', () => generateOfferAnswer(true));
act('makeAnswer', () => generateOfferAnswer(false));
async function acceptReply() {
  const t = pending;
  if (!t || scanBusy) return;
  setPairBusy(true);
  text('message', 'Connecting to Pilot 2…');
  try {
    await t.accept(expandQR($('incoming').value));
  } catch (e) {
    if (pending === t) {
      text('message', e.message || 'Check the reply, then try again.');
      setPairBusy(false);
    }
  }
}
act('accept', acceptReply);
act('copy', async () => {
  const el = $('outgoing');
  let copied = false;
  try {
    await navigator.clipboard.writeText(el.value);
    copied = true;
  } catch {
    show('outgoing', true);
    el.focus();
    el.select();
    try {
      copied = document.execCommand('copy');
    } catch {}
    if (copied) show('outgoing', false);
  }
  $('copy').querySelector('span').textContent = copied ? 'Copied!' : 'Select and copy';
  if (!copied) text('message', 'Use your device’s Copy command on the selected text.');
});
act('hostMode', () => pickMode('host'));
act('joinMode', () => pickMode('guest'));
act('back', () => pickMode(''));
act('leave', () => leave(undefined, true));
$('pair').addEventListener('close', () => {
  closePending();
});
function otherMultiplayer() {
  if (active()) return;
  warm();
  pickMode('');
  show('lobby', !link);
  show('paired', !!link);
  if (link) {
    text('linkType', localWindow ? 'Linked windows' : 'WebRTC connected');
    text(
      'roleDetail',
      role === 'host'
        ? 'You are Pilot 1. Control the left thruster with A. You select the mission.'
        : 'You are Pilot 2. Control the right thruster with D. The host selects the mission.'
    );
    text(
      'linkDetail',
      localWindow
        ? 'Click Ready in both windows. Use A and D together from either window to test the two stations.'
        : 'Click Ready on both devices. Each pilot can also hold Space or the lit button to fire their engine.'
    );
  }
  $('pair').showModal();
}
let hudKey = '',
  lastCount = -1,
  phaseKey = '',
  lastNet = '';
function sceneStatus() {
  const u = flightRead(s);
  timeHUD(s.t);
  text('alt', u.alt.toFixed(1));
  text('vel', Math.abs(u.speed).toFixed(1));
  text('direction', u.speed < 0 ? 'Ascent' : 'Descent');
  text('tilt', Math.round(u.tilt));
  text('fuel', Math.ceil(s.fuel));
  $('tilt').classList.toggle('warn', Math.abs(u.tilt) > 10);
  $('vel').classList.toggle('warn', u.speed > 3);
  $('fuel').classList.toggle('warn', s.fuel < 16);
  for (let i = 0; i < 2; i++) {
    const down =
      (i ? s.right : s.left) ||
      (s.phase !== 'flying' && !done() && held(i) && (role === 'solo' || own() === i || localWindow));
    $(i ? 'right' : 'left').classList.toggle('on', down);
  }
  if (link) {
    const status =
      (localWindow ? 'Linked windows' : 'WebRTC') +
      '  ·  P' +
      (own() + 1) +
      (rtt === null ? '' : '  ·  ' + rtt + ' ms');
    if (status !== lastNet) {
      text('network', status);
      lastNet = status;
    }
  }
  const key = [s.phase, role, ready[0], ready[1], s.level, transport].join('|');
  if (key !== hudKey) {
    hudKey = key;
    const linked = role !== 'solo',
      mine = ready[own()],
      theirs = ready[1 - own()],
      host = role === 'host',
      won = s.phase === 'won';
    const running = active();
    document.title = 'Tandem · ' + (linked ? (host ? 'P1 · Left' : 'P2 · Right') : 'Lunar Lander');
    text('mission', 'Mission 0' + s.level);
    text('location', names[s.level - 1]);
    text('lesson', lessons[s.level - 1]);
    $('prev').disabled = $('next').disabled = running || role === 'guest';
    $('guide').disabled = $('multi').disabled = running;
    $('multi').classList.toggle('active', linked);
    $('multi').querySelector('span').textContent = linked ? 'Connected' : 'Invite pilot';
    show('network', linked);
    for (let i = 0; i < 2; i++) {
      const el = $(i ? 'right' : 'left'),
        remote = linked && own() !== i;
      el.disabled = remote;
      el.classList.toggle('remote', remote);
      text('pilot' + (i + 1), linked ? (remote ? 'Co-pilot' : 'You · P' + (i + 1)) : 'Pilot ' + (i + 1));
      el.querySelector('kbd').textContent = remote ? 'P' + (i + 1) : i ? 'D' : 'A';
      el.setAttribute('aria-label', (remote ? 'Remote ' : '') + (i ? 'Right thruster, D' : 'Left thruster, A'));
    }
    let label = won ? (s.level < 3 ? 'Next mission' : 'Fly again') : done() ? 'Try again' : 'Start descent',
      icon = done() && !won ? 'again' : 'play',
      tip = idleTips[s.level - 1];
    if (running) {
      label = role === 'guest' ? 'In flight' : host ? 'Abort flight' : 'Reset flight';
      icon = role === 'guest' ? 'play' : 'again';
    } else if (linked) {
      label = mine ? 'Cancel ready' : won && s.level < 3 ? 'Ready · Next' : 'Ready';
      icon = mine ? 'x' : 'yes';
      tip = mine
        ? 'Waiting for Pilot ' + (2 - own()) + ' to ready up.'
        : theirs
          ? 'Your co-pilot is ready. Press Ready to launch.'
          : localWindow
            ? 'Press Ready in both windows. Use A and D from either window.'
            : 'Press Ready on both devices. Hold Space or your thruster to fire.';
    } else if (done())
      tip = won
        ? s.level < 3
          ? 'Touchdown confirmed. Ready for the next landing?'
          : 'All clear. Use the mission arrows to fly another site.'
        : lessons[s.level - 1];
    $('go').querySelector('span').textContent = label;
    $('go').querySelector('kbd').textContent = running ? 'R' : '↵';
    $('go').querySelector('kbd').hidden = running && role === 'guest';
    $('go').disabled = running && role === 'guest';
    ref('go', icon);
    $('go').classList.toggle('flying', running);
    $('go').classList.toggle('waiting', linked && mine);
    if (!running) text('tip', tip);
    show('banner', done() || s.phase === 'count');
    $('banner').className = s.phase;
    if (done()) {
      text('status', won ? 'Touchdown · ' + s.t.toFixed(2) + ' s' : 'Mission failed');
      text('result', won ? 'Safe landing' : s.reason);
      text(
        'detail',
        Math.abs(u.speed).toFixed(2) +
          ' m/s ' +
          (u.speed < 0 ? 'up' : 'down') +
          ' · ' +
          Math.abs(u.drift).toFixed(2) +
          ' m/s drift · ' +
          Math.abs(u.tilt).toFixed(1) +
          '° tilt'
      );
    }
    if (phaseKey !== s.phase) {
      if ((running || done()) && !$('toast').hidden) hint('');
      phaseKey = s.phase;
      if (won) {
        [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 0.11 * i));
      }
      if (s.phase === 'lost') {
        tone(159, 0.44, 0, 0.1, 41);
        tone(93, 0.52, 0.08, 0.07, 28);
      }
      if (s.phase === 'flying') tone(830, 0.18);
      if (s.phase !== 'count') lastCount = -1;
    }
  }
  if (s.phase === 'count') {
    const n = Math.ceil(count);
    if (n !== lastCount) {
      tone(430);
      lastCount = n;
      text('status', 'Launching in');
      text('result', n);
      text('detail', '');
    }
    text('tip', idleTips[s.level - 1]);
  }
  if (s.phase === 'flying') {
    const drift = Math.abs(u.drift);
    text('tip', 'Touchdown ≤ 3 m/s   ·   Drift ' + drift.toFixed(1) + ' / 1.5 m/s   ·   Tilt ≤ 10°');
  }
  rumble();
}
let lastStep = performance.now(),
  accum = 0;
function simulate() {
  const n = performance.now();
  const elapsed = Math.min(0.25, (n - lastStep) / 1000);
  lastStep = n;
  if (role !== 'guest') {
    const prior = s.phase;
    if (s.phase === 'count') {
      count = Math.max(0, count - elapsed);
      if (count === 0) {
        s.phase = 'flying';
        accum = 0;
      }
    } else if (s.phase === 'flying') {
      accum += elapsed;
      while (accum >= step && s.phase === 'flying') {
        stepFlight(s, held(0) || shadowKeys[0], role === 'host' ? remoteBurn : held(1), step);
        accum -= step;
      }
    }
    if (prior !== s.phase) publish();
  }
  networkStep(n);
}
function draw(n) {
  simulate();
  sceneStatus();
  renderScene(s, n);
  requestAnimationFrame(draw);
}
// Keep a background window receiving input even when the browser throttles animation.
setInterval(() => {
  if (document.hidden || performance.now() - lastStep > 60) simulate();
}, 24);
sceneStatus();
requestAnimationFrame(draw);
