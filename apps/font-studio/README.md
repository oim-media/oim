# Font Studio

A free browser editor to design, adjust, inspect, and export original OpenType fonts. Everything runs locally in the browser inside a Web Worker; the app has no backend and no sign-in, and makes no requests outside its own address.

- **Design:** live proof text, full glyph grid (`spanish` charset), six parametric controls (vertical stem, horizontal stem, contrast, serifs, corners, slant), Regular and Bold weights, and 50-step undo/redo.
- **Glyph editor:** move anchor points and Bezier handles, add/delete/toggle points, drag sidebearings with flanking neighbors, paste SVG paths, and edit or detach accented composites (`ñ`, `á`, `i`, …).
- **Kerning:** click between any pair in the live proof line to adjust manual kerning (including `0`) or reset to automatic.
- **Export & storage:** automatic browser storage (IndexedDB), save/open `.fontstudio.json` copies with strict 5 MB schema validation, and ZIP export with OTF, WOFF, WOFF2, `provenance` per weight, `OFL.txt` when SIL OFL 1.1 is selected, protected-name blocking, and similarity checking against 98 open-source families (lazy-loaded only on export).

- **Fonts from agents:** in our copy, fonts an agent builds in your OIM account (`oim_font_draft`) appear in the font menu, open at `?draft=<id>` and update live, with undo. The app still has no sign-in: it asks its own address (`/api/agent-fonts`), where the server in front of `font.oim.media` answers for whoever is signed in. Where nothing answers, as in a copy you run yourself, it asks once and stays hidden.

## Run

```sh
pnpm --filter @oim-media/font-studio-app dev     # http://localhost:5180
pnpm --filter @oim-media/font-studio-app test
pnpm --filter @oim-media/font-studio-app build
```

The engine lives in `packages/font-studio`. License: Apache-2.0. The interface font (Asap) is under the SIL Open Font License.
