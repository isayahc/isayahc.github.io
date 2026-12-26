// Generated with FormaRust by textile/engine/build.py. See engine/README.md.
(function (host) {
  'use strict';
  const bytes = Uint8Array.from(atob('@WASM@'), ch => ch.charCodeAt(0));
  let module;
  class VestModel {
    constructor() {
      module ||= new WebAssembly.Module(bytes);
      this.api = new WebAssembly.Instance(module).exports;
      this.reset();
    }
    reset() {
      this.api.reset();
      return this.step(0);
    }
    step(dtSeconds, targetC = 36, ambientC = -5, enabled = true, brokenMask = 0) {
      const ptr = this.api.step(dtSeconds, targetC, ambientC, +!!enabled, brokenMask);
      if (!ptr) throw new RangeError('Expected finite time and temperature inputs');
      const data = new Float64Array(this.api.memory.buffer, ptr, 22);
      const three = start => [data[start], data[start + 1], data[start + 2]];
      return {
        temps: three(0), watts: three(3), duty: three(6), maxWatts: three(9),
        areaCm2: three(12), resistance: three(15), totalW: data[3] + data[4] + data[5],
        batteryWh: data[18], time: data[19], capacityWh: data[20], voltage: data[21]
      };
    }
  }
  VestModel.cad = '@CAD@';
  VestModel.revision = '@REV@';
  host.VestModel = VestModel;
})(window);
