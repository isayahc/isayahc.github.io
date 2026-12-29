// Reproduce the browser bundles locally. Serving the site requires no build step.
import { readFileSync, writeFileSync } from 'node:fs';
import { minify } from 'terser';

const vendor = new URL('../../projects/runtime/tandem/vendor/', import.meta.url);
const read = name => readFileSync(new URL('node_modules/' + name, import.meta.url), 'utf8');
const save = (file, data) => writeFileSync(new URL(file, vendor), data.trimEnd() + '\n');

save('peerjs.min.js', read('peerjs/dist/peerjs.min.js').split('//# sourceMappingURL=')[0]);
const notices = ['peerjs', 'eventemitter3', 'peerjs-js-binarypack', 'webrtc-adapter', 'sdp', '@msgpack/msgpack'];
save(
  'peerjs-LICENSE.txt',
  notices
    .map(name => {
      const license = name === 'webrtc-adapter' ? 'LICENSE.md' : 'LICENSE';
      return name + '\n\n' + read(name + '/' + license).trim();
    })
    .join('\n\n')
);

// The manual two-code fallback needs only the synchronous compression functions.
const codec = read('fflate/esm/browser.js')
  .replace(/^export {.*};/gm, '')
  .replace(/^export (?:default )?/gm, '');
const modules = [
  read('qrcode-generator/qrcode.js'),
  read('jsqr/dist/jsQR.js'),
  '(function(){' + codec + '\nwindow.qrCodec={deflateSync,inflateSync};})();'
];
const mit = read('fflate/LICENSE');
const banner = [
  'Minified jsQR 1.4.0 (Cosmo Wolfe, Jefff Nelson and contributors, Apache 2.0), qrcode-generator 1.4.4 and parts of fflate 0.8.2 (MIT).',
  mit.replace('2023 Arjun Barrett', '2009 Kazuhiko Arase'),
  mit,
  read('jsqr/LICENSE')
].join('\n\n');
const bundles = await Promise.all(
  modules.map((source, index) => minify(source, { compress: { passes: index === 2 ? 3 : 1 }, mangle: true }))
);
save('qr.min.js', '/* ' + banner + ' */\n' + bundles.map(bundle => bundle.code).join(';\n'));
