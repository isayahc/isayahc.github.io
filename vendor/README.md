# Workcell rendering dependency

The homepage uses a local IIFE bundle of selected Three.js exports so the
animation can run without a CDN. The license is in three-LICENSE.txt.

Rebuild from the repository root with Node and npm installed.

```sh
npm install --no-save --no-package-lock three@0.180.0 esbuild@0.28.2
./node_modules/.bin/esbuild vendor/entry.js --bundle --minify --global-name=Cell3D --outfile=vendor/cell-three.js
```

The application code is in workcell.js. The pose solver uses a prescribed
24-second round trip and kinematic attachment. There is no contact solver.
