/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// The testing hook must exist only in dist/oim-player.testing.js. Needs `pnpm build` first.
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dist = (f) => fileURLToPath(new URL(`../packages/player-oim/dist/${f}`, import.meta.url));
const built = existsSync(dist("oim-player.js")) && existsSync(dist("oim-player.testing.js"));

describe.skipIf(!built)("testing build", () => {
  it("the production bundle and ESM build have no trace of the hook", () => {
    expect(readFileSync(dist("oim-player.js"), "utf8")).not.toContain("__OIM_TEST_TRUSTED_KEYS__");
    expect(readFileSync(dist("esm/index.js"), "utf8")).not.toContain("__OIM_TEST_TRUSTED_KEYS__");
  });
  it("the testing bundle has it", () => {
    expect(readFileSync(dist("oim-player.testing.js"), "utf8")).toContain("__OIM_TEST_TRUSTED_KEYS__");
  });
});
