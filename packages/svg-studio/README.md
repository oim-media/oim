# @oim-media/svg-studio

The engine behind SVG Studio: open an SVG as editable layers, move nodes and curve handles, add lettering (text turned into outlines with any TrueType font) and parametric icons, and export **clean SVG paths** — the subset OIM draws exactly, written by `pathsToSvg` from `@oim-media/core`.

It has no DOM dependency, so it runs in browsers, Node and Workers.

```ts
import { openVector, vectorReducer, exportCleanSvg } from "@oim-media/svg-studio";

let state = openVector(svgText);           // throws, naming the parts OIM cannot draw
state = vectorReducer(state, { type: "moveNode", layerId, index: 1, x: 40, y: 12 });
const svg = exportCleanSvg(state.doc);     // throws on anything the export would lose
```

The test font `src/__fixtures__/Bangers-Regular.ttf` is under the SIL Open Font License (`src/__fixtures__/OFL.txt`).

Licence: Apache-2.0.
