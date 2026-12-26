const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
global.window = {};
require('../ma07.js');
const bundle = window.MA07;
const bytes = Buffer.from(bundle.wasm, 'base64');
assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), bundle.sha256);
const mod = new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(mod), []);
const context = {};
require('node:vm').runInNewContext(fs.readFileSync('../flight-js.js','utf8'), context);
for (const [label, api] of [['WebAssembly',new WebAssembly.Instance(mod).exports],['JS',context.FlightCore]]) {
  console.log(label);
  function read(ptr, size) {
    assert(ptr);
    return new Float64Array(api.memory.buffer, ptr, size).slice();
  }
  const data = fs.readFileSync('target/drone/native.bin');
  const native = new Float64Array(data.buffer, data.byteOffset, data.byteLength / 8);
  const [, rows, groups, size] = read(api.model(), 4);
  assert.equal(groups, bundle.nodes.length);
  assert.equal(native.length, 513 * (size + 2));
  let worst = 0;
  for (let i = 0; i < native.length; i += size + 2) {
    const frame = read(api.frame_at(native[i], native[i + 1]), size);
    for (let j = 0; j < size; j++) worst = Math.max(worst, Math.abs(frame[j] - native[i + 2 + j]));
  }
  assert.ok(worst < 1e-8);
  console.log('Native and browser inspection frames', 513, 'maximum difference', worst);
  const flight = fs.readFileSync('target/drone/flight.bin');
  const series = new Float64Array(flight.buffer, flight.byteOffset, flight.byteLength / 8);
  const width = 17 + rows + size;
  assert.equal(series.length, 720 * width);
  api.miner_start(0);
  worst = 0;
  for (let i = 0; i < series.length; i += width) {
    const telemetry = read(api.miner_update(...series.subarray(i, i + 17)), rows);
    assert.equal(telemetry[16], 0, 'Unexpected flight loss');
    const row = [...telemetry, ...read(api.miner_pose(), size)];
    row.forEach((value, j) => { worst = Math.max(worst, Math.abs(value - series[i + 17 + j])); });
  }
  assert.ok(worst < 1e-8);
  console.log('Native and browser pilot frames', 720, 'maximum difference', worst);
}
