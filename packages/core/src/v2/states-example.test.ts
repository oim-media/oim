/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { documentSchema } from "./schema.js";
import { readStates } from "./states.js";

it("the spec's states example is a valid document with valid states", () => {
  const doc = JSON.parse(readFileSync(new URL("../../../spec/examples/states-button.json", import.meta.url), "utf8"));
  expect(documentSchema.safeParse(doc).success).toBe(true);
  expect(readStates(doc)?.initial).toBe("idle");
});
