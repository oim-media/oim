# @oim-media/color-field

The colour picker shared by the OIM editor and SVG Studio. It offers:

- hex with alpha and an eyedropper;
- swatches, harmonies and colours already used on the canvas;
- optional dynamic colour roles.

```tsx
import { ColorField } from "@oim-media/color-field";

<ColorField value={fill} onChange={setFill} alphaInColor allowTransparent />
```

It is styled with Tailwind v4, so point Tailwind at it: `@source "../node_modules/@oim-media/color-field/src";`. The theme variables it reads (`--primary`, `--text`, `--border`, `--bg`, `--bg-elevated`) come from the host app.

Licence: Apache-2.0.
