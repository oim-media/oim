/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { describe, expect, it } from "vitest";
import { baseArrived } from "./ImageEngine";

// Reading the file while the <img> still downloads it fetched every work twice.
describe("the file is read after the base arrives", () => {
  it("waits for the base image to load", async () => {
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", { value: false });
    let done = false;
    const wait = baseArrived(img, "https://cdn.example/w.oim.png").then(() => { done = true; });
    await new Promise((r) => setTimeout(r, 20));
    expect(done).toBe(false);
    img.dispatchEvent(new Event("load"));
    await wait;
    expect(done).toBe(true);
  });

  it("does not wait when the base failed or the source is a Blob", async () => {
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", { value: false });
    const wait = baseArrived(img, "x.png");
    img.dispatchEvent(new Event("error"));
    await expect(wait).resolves.toBeUndefined();
    await expect(baseArrived(img, new Blob([]))).resolves.toBeUndefined();
  });
});
