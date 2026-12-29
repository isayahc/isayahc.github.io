'use strict';

// World coordinates are meters, +Y up. Positive rotation tips the bow right.
function flightPad(level) {
  return level === 3 ? -6 : level === 2 ? 5 : 0;
}

function newFlight(level = 1) {
  return {
    level,
    t: 0,
    x: level === 3 ? 4 : level === 2 ? -2 : 0,
    y: 19.2,
    vx: level === 3 ? 0.3 : 0,
    vy: -1,
    a: 0,
    w: 0,
    fuel: 100,
    left: false,
    right: false,
    phase: 'ready',
    reason: ''
  };
}

// A sole spans 3.1 to 4.1 m from the centerline at body Y = -2.2 m.
function flightRead(s) {
  return {
    alt: Math.max(0, s.y - 2.2 * Math.cos(s.a) - 4.1 * Math.abs(Math.sin(s.a))),
    speed: -s.vy,
    tilt: (s.a * 180) / Math.PI,
    drift: s.vx
  };
}

// Fixed 120 Hz. Pitch assistance is a damped spring about the upright axis.
function stepFlight(s, left, right, dt) {
  if (s.phase !== 'flying') return;
  dt = Math.min(dt, 10 - s.t);
  const l = +!!left,
    r = +!!right;
  const cost = (l + r) * 10 * dt;
  const power = cost > 0 ? Math.min(1, s.fuel / cost) : 0;
  s.fuel = Math.max(0, s.fuel - cost);
  s.left = !!l && power > 0;
  s.right = !!r && power > 0;
  // Each nozzle delivers 1.8 m/s² at a 4.9 m lever. Effective radius of gyration² ≈ 3.27 m².
  s.w += ((l - r) * 2.7 * power - 6 * s.a - 4.2 * s.w) * dt;
  s.a += s.w * dt;
  const thrust = 1.8 * (l + r) * power;
  const sin = Math.sin(s.a),
    cos = Math.cos(s.a);
  s.vx += thrust * sin * dt;
  s.vy += (thrust * cos - 1.62) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.t += dt;
  const ground = 2.2 * cos + 4.1 * Math.abs(sin);
  if (s.y <= ground) {
    s.y = ground;
    const feet = Math.abs(s.x - 2.2 * sin - flightPad(s.level)) + 4.1 * cos;
    if (feet > 9) s.reason = 'Off the pad';
    else if (Math.abs(s.a) > Math.PI / 18) s.reason = 'Too much tilt';
    else if (Math.abs(s.vx) > 1.5) s.reason = 'Sideways drift';
    else if (-s.vy > 3) s.reason = 'Hard landing';
    s.phase = s.reason ? 'lost' : 'won';
  } else if (Math.abs(s.x) > 15 || s.y > 27) {
    s.phase = 'lost';
    s.reason = 'Out of range';
  } else if (s.t >= 10 - 1e-9) {
    s.phase = 'lost';
    s.t = 10;
    s.reason = 'Time expired';
  }
  if (s.phase !== 'flying') s.left = s.right = false;
}
