// Test the actual embedded binary, with the native graph as reference.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
global.window = {};
require('../ma06.js');
const bundle = window.MA06;
const bytes = Buffer.from(bundle.wasm, 'base64');
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), bundle.sha256);
const module06 = new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(module06), []);
const api = new WebAssembly.Instance(module06).exports;
const buf = fs.readFileSync('target/cad/native.bin');
const reference = new Float64Array(buf.buffer, buf.byteOffset, buf.byteLength / 8);
const spec = new Float64Array(api.memory.buffer, api.model(), 10).slice();
const count = 6 * spec[8] + 6 * spec[9] + 2;
assert.equal(bundle.nodes.length, spec[8]);
assert.equal(reference.length, (count + 2) * 2049);
let peak = 0;
for (let i = 0; i < reference.length; i += count + 2) {
  const ptr = api.frame_at(reference[i], reference[i + 1]);
  assert.ok(ptr);
  const actual = new Float64Array(api.memory.buffer, ptr, count);
  for (let j = 0; j < count; j++) {
    peak = Math.max(peak, Math.abs(actual[j] - reference[i + 2 + j]));
  }
}
assert.ok(peak < 1e-7, 'Maximum difference ' + peak);
console.log('Native / WASM parity across 2,049 frames. Maximum absolute difference', peak);

// Drive all three maps through the actual WASM ABI used by the homepage.
function game(ptr) {
  assert.ok(ptr);
  return new Float64Array(api.memory.buffer, ptr, 32).slice();
}
function drive(level, hz) {
  let state = game(api.miner_start(level));
  assert.equal(state[4], 0);
  const offset = spec[8] * 6;
  for (let n = 0; n < hz * 60; n++) {
    const target = 18 + state[5] * 3;
    const dx = state[target] - state[0], dz = state[target + 1] - state[1];
    const r = Math.hypot(dx, dz);
    state = game(api.miner_update(1 / hz, dx / r, dz / r, 1));
    if (n % 4 === 0) {
      const ptr = api.miner_pose();
      assert.ok(ptr, 'No pose in sector ' + level);
      const pose = new Float64Array(api.memory.buffer, ptr, count);
      assert.ok(pose[count - 1] < .0005);
      assert.ok(pose[count - 2] >= 3);
      for (let leg = 0; leg < 6; leg++) {
        const i = offset + leg * spec[9];
        const y = api.sample_height(pose[i] + state[0], pose[i + 1] + state[1]) * state[15];
        assert.ok(Math.abs(y - pose[i + 2]) < 1e-8);
      }
    }
    if (state[10]) {
      assert.equal(state[4], 3);
      assert.equal(state[5], 3);
      assert.ok(state[6] <= state[13]);
      const after = game(api.miner_update(.25, 1, 0, 1));
      assert.equal(after[3], state[3]);
      return state[3];
    }
  }
  assert.fail('Did not reach the lander');
}
for (let i = 0; i < 3; i++) {
  const seconds = drive(i, 60);
  assert.ok(Math.abs(drive(i, 20) - seconds) < .3);
  console.log('Sector', i + 1, 'delivered 3 crystals and launched in', seconds.toFixed(2), 'seconds');
}
assert.equal(api.miner_update(NaN, 0, 0, 1), 0);
let travel = .428, dwell = 0, strikes = 0, beam = false;
for (let i = 0; i < 4400; i++) {
  const tour = new Float64Array(api.memory.buffer, api.miner_tour(travel, dwell, 1 / 60), 6);
  if (!beam && tour[5]) {
    strikes++;
    const ptr = api.frame_at(tour[0], 0);
    assert.ok(ptr);
    const pose = new Float64Array(api.memory.buffer, ptr, count);
    assert.equal(pose[count - 2], 6);
  }
  beam = !!tour[5];
  [travel, dwell] = tour;
  if (beam) assert.ok(tour[4] >= 0 && tour[4] <= 1);
}
assert.ok(strikes >= 6);
console.log('Showcase mined', strikes, 'deposits and crossed the terrain seam');
