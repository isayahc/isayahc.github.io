// Rebuild the on-demand JS version from the exact embedded flight binary.
const {execFileSync} = require('node:child_process');
const {mkdtempSync, writeFileSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const path = require('node:path');
global.window = {};
require('../ma07.js');
const temp = mkdtempSync(path.join(tmpdir(), 'ma07-'));
const run = (tool, ...args) => execFileSync(tool, args, {cwd:temp, stdio:'inherit'});
try {
  writeFileSync(path.join(temp, 'core.wasm'), Buffer.from(window.MA07.wasm, 'base64'));
  run('wasm-opt','core.wasm','--all-features','--alignment-lowering','-o','aligned.wasm');
  run('wasm2js','aligned.wasm','--all-features','-o','core.js');
  run('esbuild','core.js','--minify','--format=iife','--global-name=FlightCore',
      '--outfile=' + path.join(__dirname,'../flight-js.js'));
} finally {
  rmSync(temp, {recursive:true,force:true});
}
