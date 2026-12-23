# Contributing

- pnpm only; Node 24.
- Every change to the format, serialization or rendering must keep `pnpm conformance` green.
  A format change without a new or updated vector in `packages/spec/vectors` will not be merged.
- Conventional commits with a scope: `feat(player):`, `fix(core):`.
- New files carry the Apache-2.0 header used across `packages/`.

## The editors

SVG Studio (`apps/svg-studio`, `packages/svg-studio`) and Font Studio (`apps/font-studio`, `packages/font-studio`) are developed by the OIM team only. Pull requests to those folders from outside the team are closed without merging: our copies run on `oim.media`, next to people's accounts, so we write everything that ships there.

Suggestions are welcome. [Open an issue](https://github.com/oim-media/oim/issues/new/choose) with the problem or the idea, and we will build the ones that fit. The code is Apache-2.0: you can fork it, change it and run your own copy.
