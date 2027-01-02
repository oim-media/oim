# Conformance vectors

Each vector is a real `.oim` with the result that a reader must produce when
opening it. The JSON Schema in `../schema/` says what **shape** a `.oim` has;
this says what **result** comes out of a specific one.

```
<name>.oim.png        the file, signed, exactly as the system produces it
<name>.expected.json  what a conforming reader must extract from it
```

## The Normative Vectors

A reduced suite cannot tell apart an implementation that **reads the format**
from one that **gets a simple case right by chance**. These 46 vectors cover the
initial 20-vector matrix plus every capability added since contract 1.10.0:

| # | Vector | What it covers |
|---|---|---|
| 1 | `basic-text` | The minimum: PNG container, `zTXt` chunk, zlib, two languages, geometry in `cqw` |
| 2 | `groups-and-parallax` | Simple hierarchy (`childIds` / `groupId`) and depth (`parallax`) |
| 3 | `interactive` | `isInteractive`, `states.active.actions`, per-side corners and `min_player` |
| 4 | `multilang-cjk-rtl` | Complex multilingual coverage: Spanish, Japanese (CJK: `こんにちは世界`) and Arabic (RTL: `مرحبا بالعالم`) |
| 5 | `typography-styling` | Advanced typography: `fontFamily`, `fontWeight`, `fontStyle: "italic"`, `textTransform`, `letterSpacing`, `lineHeight` |
| 6 | `nested-groups` | Multi-level hierarchy: a root group containing a subgroup with child elements |
| 7 | `asymmetric-borders` | Independent corner radii per corner (`borderRadius: "10px 25px 50px 0px"`) |
| 8 | `shadow-effects` | Shadow system: `shadowEnabled`, `shadowColor`, `shadowBlur`, `shadowOffsetX`, `shadowOffsetY`, `shadowOpacity` |
| 9 | `color-blending-opacity` | Visual composition: layer opacity (`opacity: 70`) and blend modes (`blendMode: "multiply"`) |
| 10 | `strokes-and-borders` | Vector stroke and outlines: `borderWidth`, `borderColor`, `strokeStyle: "dashed"` |
| 11 | `parallax-infinite` | Continuous horizontal looping parallax effect (`mode: "infinite_horizontal"`, `speed_px_sec`, `direction`) |
| 12 | `interactive-hover` | Cursor interactive state: `states.hover` with `scale`, `rotation`, `opacity` |
| 13 | `interactive-chained-actions` | Several interactive actions chained when a layer is activated (`toggle`, `hide`) |
| 14 | `filter-effects` | CSS visual filters: `filterBlur`, `filterBrightness`, `filterContrast`, `filterSaturate`, `filterHueRotate` |
| 15 | `text-runs-precalculated` | Precalculated layout for native non-web renderers (`textRuns` with `lines`, `width`, `yOffset`) |
| 16 | `multi-container-layout` | Several `container` slots organising the spatial layout of the document |
| 17 | `extreme-aspect-ratios` | Ultra-wide panoramic canvas (`1600x400`, 4:1 ratio) testing container consistency |
| 18 | `transparent-background` | Strictly transparent background (`fillColor: "transparent"`) under the normative colour rule |
| 19 | `layer-ordering-zindex` | Strict stacking sequence with slots overlapping at identical coordinates |
| 20 | `full-monty-composite` | Comprehensive master document combining multilingual content, active/hover interactivity, groups, parallax and shadows |
| 21 | `legacy-text-chunk` | The same document as `basic-text` in the legacy container: a `tEXt` chunk with base64 of raw deflate |
| 22 | `layer-blur` | Layer blur (`layerBlur`) on the style of a text and of a shape |
| 23 | `layer-grain` | Per-layer grain (contract 1.10.0): `grain`, `grainIntensity`, `grainSize` and `grainBlend` |
| 24 | `flip` | Layer flip (contract 1.14.0): `flipX` and `flipY` on rotated shapes |
| 25 | `crop` | Image crop (contract 1.15.0): `imageCrop` framing an image at x 20 %, y 70 % and zoom 2 |
| 26 | `accessibility` | Accessibility (contract 1.16.0): document `description`, per-language `alt` and `decorative` |
| 27 | `image-fill` | Image fill (contract 1.17.0): shapes filled with an embedded photo and `fillImageCrop` |
| 28 | `media-filters` | Media filters (contract 1.18.0): `filterPreset` on a photo and on a circular frame with blur and stroke |
| 29 | `frame-shapes` | Frame shapes (contract 1.19.0): a cloud, a custom SVG path (`svgViewBox`) and a star with a flipped photo |
| 30 | `palettes` | Named palettes (contract 1.20.0): `dark` and `light`, `defaultPalette: "dark"`, and colour roles |
| 31 | `pattern-color-roles` | Colour roles in patterns and shadows (contract 1.21.0) |
| 32 | `reveal-and-play` | Per-layer reveal and the `play` action (contract 1.22.0) |
| 33 | `reedit-english` | Re-edit permission in English (contract 1.23.0): `reedit: "public"`, signed by the production service |
| 34 | `embedded-font-woff` | Embedded font (contract 1.27.0): Inter bold as a static WOFF subset (`fonts[].format: "woff"`) |
| 35 | `background-pattern-order` | A pattern background listed last still paints under every layer; pattern tile size; unitless `letterSpacing` on centred text |
| 36 | `shape-shadows` | Hard shadows on a circle and on a circular photo frame: the shadow follows the shape, not its box |
| 37 | `artistic-text` | Artistic text (4.6): a curved 3D title with shaded extrusion, outer and inner strokes and a gradient, and a two-line word, drawn with the embedded Inter subset |
| 38 | `zone-group` | A 1.x zone becomes a 2.0 group: background, corners and backdrop blur kept; its layers keep their own x/y, the flex flow is retired (Decision 14 Nov) |
| 39 | `mask-window` | A window mask: a circle cut out of a dark cover with a white outline |
| 40 | `color-grade` | Colour grade effects: `warm-vintage` on a photo frame, `cool-cinema` on a solid shape |
| 41 | `duotone` | A duotone backdrop: a `filter` layer with `filterPreset: "duotone"` over half the base |
| 42 | `texture` | Texture effects: halftone dots in overlay and vintage paper multiplied at scale 2 |
| 43 | `generative-fill` | A generative fill: `stacked-waves`, seed 7, a two-stop palette over a visible background |
| 44 | `text-decorations` | A text mark with a highlight, an underline, a boxed whole-text highlight and a two-line drop cap |
| 45 | `mask-cutout` | A cutout mask: a star cut through the shape under it |
| 46 | `animation-presets` | Named presets at rest: a `pulse` loop, a `grow` hover and a `fade-chars` entrance |
| 47 | `svg-path-dash` | A dash per path (1.46.0): an SVG layer with two lines dashed differently and one solid |
| 48 | `svg-path-dash-zero` | A zero-length dash: dots with a round cap, squares with a square cap, nothing with a butt cap |
| 49 | `animation-loop-rotation` | A rotation that loops back to 0: a 2.x reader plays it forever, turning the same way all round |
| 50 | `svg-fill-gradient` | An SVG layer from the editor: a path gradient is kept, `fill="none"` stays hollow, the layer colour fills only `currentColor` |
| 51 | `parallax-vertical` | An endless vertical loop (1.51.0): a band going down and a triangle going up, each clipped to its own box |
| 52 | `pattern-spread` | A pattern over one tile and the same pattern with `fillPatternSpread: 4` (1.52.0): only the first repeats |
| 53 | `texture-image` | The author's own picture as a texture (1.54.0): multiplied in a star, at scale 2 and 60 % in a round-cornered box, and in the letters of a word |

## How to use it from another language

1. Open the `.oim` as a PNG and look for the metadata chunk: `zTXt` (key `OIM_Data`; the one written since 29 Oct 2026), or `tEXt` / `iTXt` (keys `OIM_Data` or `OIM_JSON_DATA`).
2. Decompress the payload: if it comes in base64, decode it first; decompression is **raw deflate** (no zlib header, RFC 1951) or standard zlib.
3. Interpret the result as UTF-8 JSON: these are the document's metadata.
4. Compare with `<name>.expected.json`, ignoring its `description` field.

What is compared is what two implementations can genuinely disagree on: the
geometry **already normalised** to `cqw` or user units, the hierarchy, the depth,
the typography and the declared interactivity. Not the whole metadata — a full
dump breaks every time the compiler adds a field, and then it gets regenerated
without a look, which is a vector that no longer checks anything.

## The signature

All 39 vectors are signed with the public key published in `packages/spec/keys.json`.
The signature covers the canonical serialisation
of the metadata and the cryptographic hash of the pixels (`image_hash` over the `IDAT` chunks).
A reader that verifies must rebuild that canonical form following the seven rules
specified in the `README.md` at the root of `packages/spec`; one that only reads the format
may ignore it, but then it must not claim to validate authorship.

## How they were generated

The vectors are generated by Xue Studios' signing service, through the same
production pipeline that signs every published `.oim`: the slots are normalised
to `cqw`, the file is sanitised, signed and embedded. The generator is not part
of this repository; the output is committed here as-is, so every implementation
reads the same files.

`interactive` is the exception: it comes from a real editor export, and that is
why it carries things the normalisation pipeline alone does not produce.

The base image weighs about 3 KB and is reused across vectors. A published
`.oim` weighs megabytes because it carries its rasterised canvas inside; the
image is not what these vectors check.

## Keeping them from rotting

`packages/core/src/conformance-vectors.test.ts` runs them in every suite: if the
reference implementation changes what it produces, the vectors fail. It is
circular on purpose and in one direction — the reference defines the result, and
the test prevents it from moving without the vectors moving with it.

The day a second reader exists and disagrees, there is a concrete file to discuss
instead of two opinions.
