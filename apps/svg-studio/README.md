# SVG Studio

A free vector editor that runs entirely in the browser. Whatever you draw, its only output is clean SVG: flat paths, the subset OIM draws exactly.

- **Layers:** groups, renaming, hide, lock, reordering.
- **Inspector:** document `viewBox`, transforms, fill and stroke, accessibility.
- **Create:** vector lettering, where text becomes outlines from a Google Font, and parametric icons.
- **Import:** an SVG is sanitised first. Anything OIM cannot draw, such as `<text>` or masks, is refused with the reason.
- **Export:** download or copy, always through `exportCleanSvg`.

Network use: Google Fonts and the `@fontsource` files on jsDelivr, only for lettering. The app has no account and no backend. Our copy at [svg.oim.media](https://svg.oim.media) asks for an OIM account; your own copy does not.

## With the OIM editor

The editor opens `/?from=oim` with `window.open`. The two windows then exchange `postMessage` calls:

1. SVG Studio announces it is ready: `OIM_SVG_PLUGIN_READY`.
2. The editor sends the layer: `OIM_SVG_LOAD`.
3. «Cargar en OIM» sends the clean SVG back: `OIM_SVG_COMMIT`.

Only the window that opened the app is listened to, and only at an exact editor origin: `https://studio.oim.media`, plus `http://localhost:3000` in development.

## Run

```sh
pnpm --filter @oim-media/svg-studio-app dev     # http://localhost:5179
pnpm --filter @oim-media/svg-studio-app test
pnpm --filter @oim-media/svg-studio-app build
```

The engine lives in `packages/svg-studio`. Licence: Apache-2.0. The interface fonts (Asap, JetBrains Mono) are under the SIL Open Font License.

Ideas and bug reports go in an [issue](https://github.com/oim-media/oim/issues/new/choose); pull requests to this app are [not accepted](../../CONTRIBUTING.md#the-editors).
