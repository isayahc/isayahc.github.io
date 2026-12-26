// Compare the shipped JS interface with native Rust, including unit conversions.
const assert = require('node:assert/strict');
global.window = {};
require('../panel.js');
const make = () => new window.VestModel();
const model = make();
const baseline = make().step(0);
let peak = 0;
const samples = JSON.parse(require('node:fs').readFileSync(process.argv[2], 'utf8'));
for (const {inputs, outputs} of samples) {
  const sample = model.step(...inputs);
  const fields = [...sample.temps, ...sample.watts, ...sample.duty, ...sample.maxWatts,
    ...sample.areaCm2, ...sample.resistance, sample.batteryWh, sample.time,
    sample.capacityWh, sample.voltage];
  assert.equal(fields.length, outputs.length);
  fields.forEach((x, i) => { peak = Math.max(peak, Math.abs(x - outputs[i])); });
  assert(Math.abs(sample.totalW - outputs[3] - outputs[4] - outputs[5]) < 1e-9);
}
assert(peak < 1e-8);
assert.equal(model.step(0).batteryWh, 0);
assert.deepEqual(model.reset(), baseline);
assert.throws(() => model.step(NaN), RangeError);
console.log('Native and WebAssembly matched', samples.length, 'samples. Maximum absolute difference', peak);
