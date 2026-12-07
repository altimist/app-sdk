# three.js 0.186.1, copied in for the kit's 3D board

- Source: https://registry.npmjs.org/three/-/three-0.186.1.tgz (MIT, `LICENSE` here, kept as it came; the package's `NOTICE` names it), fetched 22 Nov 2026.
- `three.core.js` and `three.module.js` are `build/` unchanged. `OrbitControls.js` is `examples/jsm/controls/OrbitControls.js` with one change: its `from 'three'` reads `from './three.module.js'`, so the three files load side by side with no import map.
- Each game serves its own copy from `<base>3d/` (`build.mjs` `gameAssets`) and loads it only when 3D is switched on. `test/kit.test.mjs` checks the files against the hashes there.
- To update: replace all three files from a new release, redo the one change, and update the hashes in `test/kit.test.mjs`.
