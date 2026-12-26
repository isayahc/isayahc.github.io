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
const spec = new Float64Array(api.memory.buffer, api.model(), 10);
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
