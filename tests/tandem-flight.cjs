// Exercise the standalone browser flight code in Node with deterministic 120 Hz input streams.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { newFlight, stepFlight, flightPad, flightRead } = Function(
  fs.readFileSync(require('node:path').join(__dirname, '../projects/runtime/tandem/flight.js'), 'utf8') +
    ';return {newFlight,stepFlight,flightPad,flightRead}'
)();
const dt = 1 / 120;
function run(level, segments, init = {}) {
  const s = Object.assign(newFlight(level), { phase: 'flying' }, init);
  for (const [time, mask] of segments.concat([[11, 0]])) {
    for (let i = 0; i < Math.round(time * 120); i++) {
      stepFlight(s, mask & 1, mask & 2, dt);
      if (s.phase !== 'flying') {
        const snapshot = structuredClone(s);
        stepFlight(s, true, true, dt);
        assert.deepEqual(s, snapshot);
        assert(s.fuel >= 0 && s.fuel <= 100);
        assert(s.t <= 10);
        assert.equal(s.left || s.right, false);
        return s;
      }
    }
  }
  throw Error('No end state');
}
const ready = newFlight(1);
const match = structuredClone(ready);
stepFlight(ready, 1, 1, dt);
assert.deepEqual(ready, match);
for (let [level, blocks] of [
  [
    1,
    [
      [2.9, 0],
      [10, 3]
    ]
  ],
  [
    2,
    [
      [2.25, 1],
      [2.825, 0],
      [10, 3]
    ]
  ],
  [
    3,
    [
      [2.65, 2],
      [2.8, 0],
      [10, 3]
    ]
  ]
]) {
  const win = run(level, blocks);
  assert.equal(win.phase, 'won');
  assert.equal(flightRead(win).alt, 0);
  assert(-win.vy <= 3 && Math.abs(win.vx) <= 1.5 && Math.abs(flightRead(win).tilt) <= 10);
  const again = run(level, blocks);
  assert.deepEqual(win, again);
  console.log(
    'Valid landing L' + level,
    win.t.toFixed(2) + 's',
    win.x.toFixed(2) + 'm',
    win.vy.toFixed(2) + 'm/s',
    win.fuel.toFixed(2) + '%'
  );
}
for (const [inputs, state, want] of [
  [[], {}, 'Hard landing'],
  [[[10, 3]], {}, 'Out of range'],
  [[[10, 1]], {}, 'Out of range'],
  [[[10, 2]], {}, 'Out of range'],
  [
    [
      [2.9, 0],
      [10, 3]
    ],
    { fuel: 0 },
    'Hard landing'
  ],
  [[], { y: 2.201, x: 4.901 }, 'Off the pad'],
  [[], { y: 2.201, x: -4.901 }, 'Off the pad'],
  [[], { y: 2.201, vx: 1.501 }, 'Sideways drift'],
  [[], { y: 2.201, vx: -1.501 }, 'Sideways drift'],
  [[], { y: 2.201, vy: -3 }, 'Hard landing'],
  [[], { y: 3.175, a: 0.26 }, 'Too much tilt'],
  [[], { y: 3.175, a: -0.26 }, 'Too much tilt'],
  [[], { t: 10 - 1 / 120 }, 'Time expired']
]) {
  const lost = run(1, inputs, state);
  assert.equal(lost.phase, 'lost');
  assert.equal(lost.reason, want);
}
const lowFuel = { ...newFlight(), phase: 'flying', fuel: 0.01 };
stepFlight(lowFuel, true, true, dt);
assert.equal(lowFuel.fuel, 0);
assert.equal(lowFuel.left && lowFuel.right, true);
stepFlight(lowFuel, true, true, dt);
assert.equal(lowFuel.left || lowFuel.right, false);
for (let l = 2; l <= 3; l++)
  assert.equal(
    run(l, [
      [2.9, 0],
      [10, 3]
    ]).reason,
    'Off the pad'
  );
for (const side of [1, -1]) {
  const fly = { ...newFlight(), phase: 'flying' };
  for (let i = 0; i < 100; i++) stepFlight(fly, side > 0, side < 0, dt);
  assert(fly.a * side > 0 && fly.vx * side > 0);
  for (let i = 0; i < 290; i++) stepFlight(fly, false, false, dt);
  assert(Math.abs(fly.a) < 0.01);
}
console.log('L1 safe firing window (coast and then hold both until contact):');
const safe = [];
for (let n = 0; n <= 500; n++) {
  if (
    run(1, [
      [n / 120, 0],
      [10, 3]
    ]).phase === 'won'
  )
    safe.push(n / 120);
}
console.log(Math.min(...safe), Math.max(...safe));
console.log('All flight checks passed');
