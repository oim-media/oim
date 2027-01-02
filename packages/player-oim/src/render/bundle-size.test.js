/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * The player's main package must not load what it does not need.
 *
 * The player is embedded in third-party pages. Every kilobyte is paid by someone
 * who did not choose to use it, on a connection we do not control, and an extra
 * library is also attack surface on a foreign site.
 *
 * Today two weights are avoided, and both maneuvers are invisible when reading:
 *
 *   - **zod** comes in through the index of `@oim-media/core`, which re-exports
 *     `schema.js`. Two things avoid it, and it is worth not confusing them,
 *     because only one is indispensable: `binary.ts` and `groups.ts` import the
 *     module FILE instead of the package, and `@oim-media/core` declares
 *     `sideEffects: false`, which is what authorizes the bundler to prune what
 *     nobody uses.
 *
 *     Measured: importing the bare index does NOT bloat the package -pruning
 *     takes care of it-. But removing `sideEffects: false` as well, the package
 *     goes from 302,606 to 451,956 bytes, 49% more, with zod inside. The line in
 *     the manifest is the one that holds this up, and it was the one nobody watched.
 *   - **lottie-web**: a dynamic `import()` does NOT split it here. The CDN
 *     build is a single `iife`, which inlines every `import()`. It stays out
 *     because the package build aliases `lottie_light` to `lottie-external.ts`,
 *     which loads it as a separate file (vendor/) only when a .oim needs it.
 *
 * The two were held up only by a comment. A comment does not stop the next
 * change from writing `from '@oim-media/core'` and adding all of zod to the
 * package the CDN serves, with nothing objecting and nobody measuring it.
 *
 * In `.js` and not `.ts`, for the same reason as its neighbor `dist-up-to-date.test.js`:
 * this package has no `@types/node`, so an `import "node:fs"` in TypeScript adds
 * errors to the `typecheck`. It was first written in `.ts` and added FIVE errors,
 * which went unnoticed because the filter at the time only looked at the files
 * being touched.
 */

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(__dirname, "..");
const BUNDLE = join(__dirname, "..", "..", "dist", "oim-player.js");

function fontList(dir) {
  const output = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) output.push(...fontList(path));
    else if (path.endsWith(".ts") && !path.endsWith(".test.ts") && !path.endsWith(".d.ts")) {
      output.push(path);
    }
  }
  return output;
}

// The painting half lives in @oim-media/scene and is bundled into the player.
const SCENE_SRC = join(__dirname, "..", "..", "..", "scene", "src");
const FUENTES = [...fontList(SRC), ...fontList(SCENE_SRC)].map((path) => ({ path, text: readFileSync(path, "utf8") }));

describe("where the weight can creep in", () => {
  it("there are fonts to review", () => {
    // Without this, the test would pass green if the folder moved.
    expect(FUENTES.length).toBeGreaterThan(10);
  });

  /**
   * `@oim-media/core` bare drags in `schema.js`, and with it all of zod. The
   * paths to the module file and the `/api` subpath are the two safe forms.
   */
  it("nadie importa el indice de @oim-media/core", () => {
    const offenders = [];
    for (const { path, text } of FUENTES) {
      // Only the bare package: `@oim-media/core/api` and `@oim-media/core/loQueSea` (a placeholder name) are not.
      if (/from\s+["']@oim\/core["']/.test(text)) offenders.push(path);
      if (/import\s*\(\s*["']@oim\/core["']\s*\)/.test(text)) offenders.push(path);
    }
    expect(offenders).toEqual([]);
  });

  /**
   * The line that everything above depends on. Without it, the bundler cannot
   * prune what the index re-exports, and it takes just ONE import of the package
   * -which the rule above prevents, but rules get edited- to put all of zod
   * into what the CDN serves.
   */
  it("@oim-media/core still declares sideEffects: false", () => {
    const manifiesto = JSON.parse(
      readFileSync(join(__dirname, "..", "..", "..", "core", "package.json"), "utf8"),
    );
    expect(manifiesto.sideEffects).toBe(false);
  });

  /**
   * A static `import` of lottie pulls it into the main package even if no
   * `.oim` ever uses it. Dynamic, it travels in its own chunk.
   */
  it("lottie is only imported dynamically", () => {
    const offenders = [];
    for (const { path, text } of FUENTES) {
      for (const line of text.split("\n")) {
        if (!/lottie/i.test(line)) continue;
        // The rule is about the LIBRARY: a static import of lottie-web puts it
        // in the bundle. Our own lottie-loader.ts is the gate to it and must be
        // importable statically, so match the package name, not any path that
        // happens to contain "lottie".
        if (/^\s*import\s+[^(]*from\s+["']lottie-web/.test(line)) offenders.push(`${path}: ${line.trim()}`);
        if (/^\s*import\s+["']lottie-web/.test(line)) offenders.push(`${path}: ${line.trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

/**
 * The check on the artifact. It is secondary on purpose: an old `dist` can pass
 * while the source is already broken, which is why the rules above take
 * precedence. But if the built package carries zod inside, that is true no
 * matter what passes.
 */
describe("el paquete construido, si existe", () => {
  const hasBundle = existsSync(BUNDLE);
  const bundle = hasBundle ? readFileSync(BUNDLE, "utf8") : "";

  it.skipIf(!hasBundle)("no contiene zod", () => {
    // Several fingerprints: class names can be minified, error-code strings cannot.
    const huellas = ["ZodError", "invalid_union_discriminator", "too_big", "$ZodType"];
    const encontradas = huellas.filter((h) => bundle.includes(h));
    expect(encontradas).toEqual([]);
  });

  it.skipIf(!hasBundle)("no contiene lottie en el trozo principal", () => {
    // `bodymovin` is Lottie's own runtime name and survives minification: it
    // appears twice in lottie_light.min.js. The previous fingerprint,
    // `AnimationItem`, appears zero times even in Lottie itself, so this test
    // stayed green while Lottie made up half of the bundle.
    expect(bundle.includes("bodymovin")).toBe(false);
  });
});

describe("lottie ships apart from the player", () => {
  const DIST = join(__dirname, "..", "..", "dist");
  const hasBundle = existsSync(BUNDLE);

  // A budget, not a target: each raise is a deliberate decision recorded in
  // the commit that makes it. Last raise: 59 KB for reveal and play (1.22.0).
  // Back to 59 KB once the renderer painted only from 2.0 (`upgrade` lives in
  // its own file, vendor/oim-upgrade-*.js, 12.6 KB).
  // 60 KB (feat(scene): the player paints a 2.0 document): the 2.0 view
  // (legacy-view.ts, resolveRefs, the palette and size fields the renderer reads)
  // is in the main package; 58.87 KB at HEAD, 59.66 KB with it.
  // 62 KB (approved 14 Nov): 60.09 KB at 1.29.0 (image src by ref). Moving the
  // 2.0 view to a lazy chunk belongs to the player 2.0 API phase (7b).
  // 57 KB (18 Nov, approved by Josué): scene paints texture fills (textureCss from core).
  // 56 KB (17 Nov, approved by Josué): a looping shape carries its silhouette in each track piece.
  // 55 KB (15 Nov, player 2.0 step 2): generative fills and pattern tiles moved
  // to vendor/ (oim-generative-*.js, oim-patterns-*.js); 53.1 KB at that commit.
  // 52 KB (19 Nov): +0.35 KB for the SRI hashes of the on-demand scripts.
  // 53 KB (20 Nov): +0.75 KB for the loop and pattern keyframes the shadow root now carries; 52.49 KB at that commit.
  // 54 KB (21 Nov): +0.5 KB for presetPath, preset shapes drawn at their real size; 53.5 KB at that commit.
  // 51 KB (18 Nov, phase 3 plan: measured + 1 KB): the scene paints every document and the
  // 1.x renderer is gone; 50.50 KB at that commit (the vite alias also missed the
  // scene/src/runtime path, which had inlined `upgrade` and the features).
  // 55 KB (1 Jan 2027, approved by Josué): a texture takes the author's own picture; 54.65 KB at that commit.
  it.skipIf(!hasBundle)("the player fits in 55 KB gzip", async () => {
    const { gzipSync } = await import("node:zlib");
    const kb = gzipSync(readFileSync(BUNDLE)).length / 1024;
    expect(Math.round(kb)).toBeLessThanOrEqual(55);
  });

  it.skipIf(!hasBundle)("generative fills and pattern tiles ship apart, next to both player paths", () => {
    const bundle = readFileSync(BUNDLE, "utf8");
    // A generator id from the catalog and the path of the `clouds` preset survive minification.
    expect(bundle.includes("stacked-waves")).toBe(false);
    expect(bundle.includes("M17.5 19A5.5")).toBe(false);
    for (const [part, mark] of [["generative", "stacked-waves"], ["patterns", "M17.5 19A5.5"]]) {
      for (const dir of [join(DIST, "vendor"), join(DIST, "player", "v1", "vendor")]) {
        const file = readdirSync(dir).find((f) => f.startsWith(`oim-${part}-`));
        expect(file, `${part} in ${dir}`).toBeTruthy();
        expect(readFileSync(join(dir, file), "utf8").includes(mark)).toBe(true);
      }
    }
  });

  it.skipIf(!hasBundle)("the lottie file sits next to both player paths", () => {
    const version = JSON.parse(readFileSync(join(__dirname, "..", "..", "node_modules", "lottie-web", "package.json"), "utf8")).version;
    for (const dir of [join(DIST, "vendor"), join(DIST, "player", "v1", "vendor")]) {
      const file = join(dir, `lottie_light-${version}.js`);
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8").includes("bodymovin")).toBe(true);
    }
  });
});

