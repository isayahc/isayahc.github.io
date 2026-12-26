# Portfolio rendering dependency

The [MA-07 homepage](../lunar/README.md) and the [gripper](../gripper.html) use a local IIFE bundle of selected Three.js exports so the
animation can run without a CDN. The license is in three-LICENSE.txt.

Rebuild from the repository root with Node and npm installed.

```sh
npm install --no-save --no-package-lock three@0.180.0 esbuild@0.28.2
./node_modules/.bin/esbuild vendor/entry.js --bundle --minify --global-name=Cell3D --outfile=vendor/cell-three.js
```

The gripper code in `workcell.js` runs a twelve-second gear transfer with a scripted attachment and an indexed rotary table. The MA-07 flight controller runs in the embedded Rust module.
