# SVG Studio

A free vector editor whose only output is clean SVG: the subset OIM draws exactly. It runs entirely in the browser; the only network calls are to Google Fonts, for lettering.

```sh
pnpm --filter @oim-media/svg-studio-app dev   # http://localhost:5179
pnpm --filter @oim-media/svg-studio-app build
```

The engine lives in `packages/svg-studio`. Licence: Apache-2.0.
