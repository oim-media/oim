# `@oim-media/font-studio`

DOM-free, network-free, filesystem-free TypeScript engine for designing, validating, previewing, checking, and exporting original OpenType display fonts (`.otf`, `.woff`, `.woff2`).

![Aldaba Display: the alphabet, figures and a line of text](https://raw.githubusercontent.com/oim-media/oim/main/packages/font-studio/samples/aldaba-display-sample.png)

*Aldaba Display, drawn from six parameters.*

![Gotera Display: heavy letters, some with drips](https://raw.githubusercontent.com/oim-media/oim/main/packages/font-studio/samples/gotera-display-sample.png)

*Gotera Display: the same engine with eight letters drawn by hand as SVG paths. Both fonts are in [`samples`](https://github.com/oim-media/oim/tree/main/packages/font-studio/samples) under the OFL.*

```bash
pnpm add @oim-media/font-studio
```

The package ships TypeScript source: use it with a bundler, `tsx` or Vite. It has no user interface.

## What it does

- **Schema & charsets (`src/schema/`)**: Versioned `FontProject` (`schemaVersion: 1`, 1000 UPM, Y-up) with `basic`, `spanish`, and `latin` (197 glyphs) character sets plus `.notdef`.
- **Parametric & custom geometry (`src/geometry/`)**: Generates an editable continuous-contour base alphabet directly from design parameters (`verticalStem`, `horizontalStem`, `contrast`, `serif`, `cornerRadius`, `slant`, `overshoot`), supports hand-drawn SVG `d` paths (`M L H V C S Q T A Z`) with a strict grammar validator, reusable anchored components (`n` -> `h`/`m`/`u`, diacritics), booleans (`path-bool`) with post-rounding validation, and stroke expansion. A hand-drawn `n` gives its stem and arch to `h`, `m` and `u`; a letter it cannot give keeps its generated shape, with a warning.
- **Sample image (`renderSamplePng`)**: the alphabet and a line of text as a grayscale PNG, drawn without a DOM or a browser.
- **Spacing & kerning (`src/spacing/`)**: Automatic silhouette-based sidebearings, optical pair/class kerning, and an exact 2D polygon anti-collision pass preventing touching glyph pairs.
- **Deterministic export (`src/export/`)**:
  - OpenType CFF (`.otf`) via `opentype.js` with a custom binary `GPOS` writer (`DFLT` + `latn`, `kern`, PairPos Format 1 & 2, Extension Positioning LookupType 9 past 16-bit offsets), `OS/2` (`fsType = 0`), fixed `head` timestamps, and full `name` records (no `meta` table).
  - WOFF 1.0 (`.woff`) via `fflate.zlibSync`.
  - Optional WOFF2 (`.woff2`) via `@oim-media/font-studio/woff2` (`woff2-encoder`, offline bundled WASM).
  - Mandatory explicit license choice (`private`, `OFL-1.1` with full `OFL.txt`, or `CC0-1.0` — no default) and PII-free, timestamp-free deterministic `provenance.json`.
- **Guardrails & similarity (`src/guardrails/`)**:
  - Content-based font file sniffing rejecting TTF/OTF/WOFF/WOFF2/TTC binaries, disguised `data:` URIs, SVG `<font>`, and `@font-face` embeds.
  - Extensible protected typeface name matcher (exact, suffix/prefix, homoglyph/Cyrillic folding, and edit distance).
  - Plug-in `ReferenceCatalog` similarity engine storing compact JSON signatures (`128x128` uniform + anisotropic masks, de-slanting, point-to-edge ICP global affine fit, bbox-aligned stroke equalization, Zhang-Suen supporting skeleton, and `16x16` packed pre-filter).
- **Validator & vector preview (`src/validate/`, `src/preview/`)**: Checks contour topology, local minimum stroke thickness, join steps/hairpins, unexpected curve kinks, tiny fragments, metrics clipping, and renders pure-vector SVG specimen sheets without external fonts.

## Usage

```ts
import {
  createFontProject,
  validateFont,
  renderSpecimenSheet,
  exportFontBundle,
  JsonReferenceCatalog,
  checkFontSimilarity,
} from '@oim-media/font-studio';
import { encodeWoff2 } from '@oim-media/font-studio/woff2'; // Browser & Node only
import references from '@oim-media/font-studio/reference-catalog.json' with { type: 'json' };

const project = createFontProject({
  familyName: 'Aldaba Display',
  charset: 'spanish',
  author: 'Xue Studios LLC',
  license: { type: 'OFL-1.1' },
  params: { verticalStem: 96, horizontalStem: 56, contrast: 0.42, serif: 28 },
});

// Letters drawn by hand go in `drawnGlyphs`, by glyph name: { n: parseSvgPathToContours('M 60 0 …') }.
const report = validateFont(project);
if (!report.ok) throw new Error(report.errors.map((e) => e.message).join('\n'));

const svg = renderSpecimenSheet(project);
const catalog = JsonReferenceCatalog.fromJSON(references);
const { report: match, provenance: similarity } = checkFontSimilarity(project, catalog);
if (match.status === 'near-identical') throw new Error(`Too close to ${match.topMatch?.fontName}`);

const bundle = await exportFontBundle(project, {
  similarity,
  woff2Encoder: encodeWoff2, // Omit in Cloudflare Workers
});
```

## Fonts built letter by letter

A `FontDesign` lists letters, and each one says where its shape comes from, so one font can mix styles and grow over many small steps. Letters that are not listed come from the shared parameters.

![Heavy drawn capitals, small letters with serifs and thin figures in one font](https://raw.githubusercontent.com/oim-media/oim/main/packages/font-studio/samples/mixed-sample.png)

```ts
import { compileFontDesign, type FontDesign } from '@oim-media/font-studio';

const design: FontDesign = {
  designVersion: 1,
  family: 'Mixed Sample',
  charset: 'spanish',
  params: { verticalStem: 104, horizontalStem: 26, contrast: 0.85, serif: 60 },
  letters: [
    // Drawn: an SVG path in font units, y up, with its own side bearings.
    { char: 'L', source: { kind: 'drawn', d: 'M 0 0 L 0 700 L 240 700 L 240 200 L 430 200 L 430 0 Z' }, left: 14, right: 14 },
    // Generated from other parameters than the rest.
    { char: '2', source: { kind: 'generated', params: { verticalStem: 36, horizontalStem: 32, contrast: 0, serif: 0 } } },
  ],
};
const { project, remaining } = compileFontDesign(design, { weight: 400, author: 'Xue Studios LLC', license: { type: 'private' } });
```

`project` is an ordinary `FontProject`; `remaining` lists the letters and figures that still come from the shared parameters.

- `left` and `right` replace the computed side bearings. A negative one overlaps the neighbour. Accented letters follow their base.
- `joined: true` is for scripts: the listed letters connect, so there is no kerning or minimum gap between two of them. `joins` changes it for one letter.
- `capitalsOnly: true` makes a small letter type its capital.
- `weight` on a letter limits it to that weight; without it, the letter is used in every weight that has none of its own.

![luna nueva, in joined letters](https://raw.githubusercontent.com/oim-media/oim/main/packages/font-studio/samples/joined-sample.png)

The designs of both images are in [`samples`](https://github.com/oim-media/oim/tree/main/packages/font-studio/samples) as `*.design.json`.

**Adding a way to make letters.** Every source ends as plain outlines, and spacing, joins and export only see those. A new one is a `kind` in `LetterSource` with its entry in `SOURCES`; designs already saved keep their meaning. A design with a `kind` or a field that the engine does not know is refused by name, never drawn without it. `designVersion` rises only if an existing design would mean something else.

## Runtime Limits & Notes

- **Cloudflare Workers**: The core entrypoint (`@oim-media/font-studio` — OTF, WOFF, validator, preview, guardrails, similarity) uses zero DOM, network, or filesystem APIs and runs in browsers, Node, and Cloudflare Workers.
- **`/woff2` entrypoint**: `@oim-media/font-studio/woff2` is **browser and Node.js only** (runs offline without network). `woff2-encoder@2.0.0` instantiates WASM from runtime bytes, which Cloudflare Workers disallows; web apps with strict CSP require `'wasm-unsafe-eval'` in `script-src`.
- **Upstream `@oim-media/svg-studio` parser note**: `parsePathToCommands` from `@oim-media/svg-studio` is permissive (silently accepts partial/malformed paths, allows `Infinity` via `1e999`, and attaches global-counter `id`s). `src/geometry/svg-path.ts` validates with a strict grammar first, expands compact arc flags, and strips all `id` fields before entering project data.
- **Max binary size**: Exported OTF, WOFF, and WOFF2 files are capped at 2 MB (OIM upload limit).

## Reference catalog

`@oim-media/font-studio/reference-catalog.json` (3.9 MB) holds the shape signatures of 98 popular OFL families, no font files. Load it with `JsonReferenceCatalog.fromJSON`; one check against it takes about 700 ms.

- Among its own 4,753 pairs, 10 are reported as near-identical. Most are relatives or derivatives: Noto Sans / Open Sans, Public Sans / Libre Franklin, Assistant / Source Sans 3, Cairo / Titillium Web, Fira Code / Fira Sans, Nunito Sans / Nunito, Roboto Condensed / Roboto. The other three (Nunito Sans / Mulish, Inter / Geist, Inter / Onest) are very close in shape. Another 243 ask for a review.
- Of 48 fonts built from very different parameters, none was refused and 2 asked for a review.
- It does not contain commercial fonts, and passing the check is not legal clearance.

## Similarity Thresholds & Calibration Data

Thresholds in `DEFAULT_SIMILARITY_THRESHOLDS` were frozen strictly from a 12-font OFL calibration set (`@fontsource/*`) and evaluated once on a disjoint 12-font held-out OFL evaluation set (24 fonts total, 32.83 MB installed as `devDependencies`, zero third-party font files committed).

- **Insufficient glyphs (`not-enough-glyphs`)**: When fewer than `12` comparable non-simple glyphs overlap between the candidate and catalog (e.g. a 5- or 11-glyph partial font), `checkFontSimilarity` returns `status: 'not-enough-glyphs'` (never `'no-match'`) and persists that status in `provenance.json`.
- **Blocking (`near-identical`)**: Requires `>= 12` comparable non-simple glyphs AND either `(anisotropicIoU >= 0.93 && globalAffineResidual <= 0.010)`, `(globalAffineResidual <= 0.009 && anisotropicIoU >= 0.88)`, or `(equalizedIoU >= 0.91 && globalAffineResidual <= 0.011)`. Zhang-Suen skeleton is strictly a supporting signal and **never** blocks alone.
- **Review (`review`)**: `anisotropicIoU >= 0.86`, `uniformIoU >= 0.85`, or `(equalizedIoU >= 0.88 && globalAffineResidual <= 0.022)`.
- **Catalog footprint & scaling**: `40,358 bytes/font` JSON (~77 MB for 2,000 fonts); about `190 ms` per 24-font query (~16 s estimated for 2,000 fonts in single-threaded JS). Every reference gets the full comparison: an earlier pre-filter that sampled 8 letters let a copy through when only those were redrawn.

### Measured Results (Calibration 12 fonts / Held-out Eval 12 fonts vs 24-font catalog)

| Scenario | Calibration (Blk/Rev/Miss) | Held-out Eval (Blk/Rev/Miss) | Mean Aniso IoU | Mean Eq IoU | Mean ICP Res |
| --- | --- | --- | ---: | ---: | ---: |
| Exact / Scaled 1.25x / Slanted +10deg / Added pts 2x | 12/0/0 each | 12/0/0 each | 1.000 | 1.000 | 0.000 |
| Stretched +3% / +8% / +20% | 12/0/0 each | 12/0/0 each | 1.000 | 1.000 | 0.001–0.004 |
| Jittered 4u | 12/0/0 | 12/0/0 | 0.954 | 0.954 | 0.003 |
| Combo (+8% & +10deg & jitter 4u & +pts) | 12/0/0 | 12/0/0 | 0.955 | 0.955 | 0.004 |
| Lighter (real 300 master vs 400) | 2/7/1 (10) | 2/6/2 (10) | 0.775 | 0.893 | 0.013 |
| Bolder (real 600/700 master vs 400) | 0/3/9 (12) | 0/3/9 (12) | 0.741 | 0.852 | 0.020 |
| Distinct font pairs (false positives) | **0 block**, 12 review / 132 | **0 block**, 25 review / 276 | — | — | — |

### Adversarial & Evasion Limits (10 OFL Fonts, Thresholds Unchanged)

Measured across 10 OFL fonts (`Inter`, `DM Sans`, `Archivo`, `Lato`, `Barlow`, `Jost`, `Lora`, `Libre Baskerville`, `Playfair Display`, `JetBrains Mono`) without lowering thresholds:

| Adversarial Transform | Blocked / Review / Escaped | Notes |
| --- | :---: | --- |
| Points jittered `±16 u` | **0 / 1 / 9** | High-amplitude random vertex perturbation drops anisotropic IoU to `0.76–0.85` and pushes ICP residual to `~0.010–0.012`. |
| Sinusoidal wave deformation (`16 u`) | **0 / 0 / 10** | Non-affine spatial warp defeats the single global 2×2 affine fit and drops anisotropic IoU to `0.70–0.82`. |
| Outline thickened (`+12 u` per edge) | **6 / 3 / 1** | Morphological stroke equalization recovers 6/10 sans/mono fonts; high-contrast serifs (`Lora`, `Libre Baskerville`, `Playfair Display`) drop to review/escape. |
| Partial copy (`15` of `30` glyphs copied, `15` from Aldaba Display) | **2 / 8 / 0** | Font-wide median aggregation across 30 glyphs lands right at the 50% boundary, so half-copied fonts mostly downgrade from `near-identical` to `review` (or escape when the remaining 15 glyphs are farther apart). |

Thresholds are intentionally **not** lowered to catch these evasions: doing so would cause false blocks on unrelated grotesques in the same genre (e.g. `DM Sans` vs `Karla` sits at `ICP res = 0.0158`, `EqIoU = 0.907`).

**Other known guardrail limits**:
- Real optically-drawn Bold masters (`600/700` vs `400`) reshape counters and proportions enough (`ICP res ~ 0.020`, `EqIoU ~ 0.85`) that they overlap with distinct same-genre grotesques (`DM Sans vs Karla`). Most real bold masters therefore escape hard blocking without causing false blocks on unrelated grotesques.
- Zhang-Suen skeleton thinning (`+/-1 px`) drops to `0.25–0.45` on real bold/light masters and saturates on distinct sans-serifs (`0.91` at `+/-1 px`, `0.999` at `+/-3 px`), so it is kept only as diagnostic metadata.
- **Font file sniffer (`sniffFontPayload`)**: detects raw SFNT/WOFF/WOFF2/TTC binaries, `data:` URIs (including multiline base64 and nested SVG data URIs), standalone base64 blocks, SVG `<font>`, and entity-encoded `@font-face` (`&#64;font-face`). It does **not** detect hex-encoded fonts, double-base64 payloads, URL-encoded text payloads, or font binaries with arbitrary prepended bytes.

## Scripts

- `pnpm --filter @oim-media/font-studio test` — fast unit test suite (no browser, no network).
- `pnpm --filter @oim-media/font-studio test:browser` — Chromium `@font-face` verification (writes to gitignored `.out/browser/`).
- `pnpm --filter @oim-media/font-studio calibrate` — full 24-font OFL similarity calibration and held-out evaluation.
- `pnpm --filter @oim-media/font-studio catalog <folder>` — rebuild `data/reference-catalog.json` from a folder of OFL `.ttf` files (`<slug>.ttf` + `<slug>.json` with the name). Only shape signatures are stored.
- `pnpm --filter @oim-media/font-studio typecheck` — strict TypeScript check.
