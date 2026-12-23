/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Writes the licenses of a package's dependencies into its build output: MIT, ISC,
// Apache-2.0 and OFL require their notice to travel with the software.
// The filter takes pnpm's syntax: "<name>..." also covers the workspace packages it bundles.
// Usage: node tools/third-party-notices.mjs <filter> <outDir> [fileName]
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pnpm } from "./pnpm.mjs";

const [filter, outDir, fileName = "THIRD_PARTY_NOTICES"] = process.argv.slice(2);
const pkg = filter.replace(/\.\.\.$/, "");
const report = JSON.parse(
  pnpm(["licenses", "list", "--prod", "--json", "--filter", filter], { encoding: "utf8" }),
);

const sections = Object.entries(report).flatMap(([license, deps]) =>
  deps.map((d) => {
    const dir = d.paths[0];
    const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
    if (!file) throw new Error(`${d.name}: no LICENSE file in ${dir}`);
    // Notices of code a dependency bundles without naming it in its own LICENSE.
    const extra = new URL(`./notices/${d.name}.txt`, import.meta.url);
    return [
      `${d.name}@${d.versions.join(", ")} (${license})`,
      readFileSync(join(dir, file), "utf8").trim(),
      ...(existsSync(extra) ? [readFileSync(extra, "utf8").trim()] : []),
    ].join("\n\n");
  }),
);

// Hosts serve .txt without a charset: the byte order mark makes browsers read it as UTF-8.
const bom = fileName.endsWith(".txt") ? "\uFEFF" : "";
writeFileSync(
  join(outDir, fileName),
  `${bom}${pkg} includes the following third-party software.\n\n${sections.join(`\n\n${"-".repeat(72)}\n\n`)}\n`,
);
console.log(`${fileName}: ${sections.length} dependencies`);
