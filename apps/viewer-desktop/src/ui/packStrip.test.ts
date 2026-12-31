// @vitest-environment happy-dom
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from "vitest";
import { PackStrip } from "./packStrip.js";

const page = (n: number) => ({ media_url: `https://x/${n}`, thumbnail_url: `https://x/${n}.webp`, aspect_ratio: "4/5" });

describe("PackStrip", () => {
  it("opens the page chosen and goes round with the arrows", () => {
    const open = vi.fn();
    const strip = new PackStrip("en", open);
    strip.show([page(1), page(2), page(3)]);
    const click = (label: string) => strip.el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click();
    const pressed = () => [...strip.el.querySelectorAll("[data-page]")].map((b) => b.getAttribute("aria-pressed"));

    expect(pressed()).toEqual(["true", "false", "false"]);
    click("Page 2 of 3");
    expect(pressed()).toEqual(["false", "true", "false"]);
    click("Page 2 of 3");
    click("Next page");
    click("Next page");
    click("Previous page");
    expect(open.mock.calls).toEqual([[1], [2], [0], [2]]);
  });

  it("is not there for a work on its own, nor in full screen", () => {
    const open = vi.fn();
    const strip = new PackStrip("es", open);
    strip.show([page(1), page(2)]);
    expect(strip.el.style.display).toBe("flex");
    strip.setVisible(false);
    strip.turn(1);
    expect(strip.el.style.display).toBe("none");
    strip.setVisible(true);
    expect(strip.el.style.display).toBe("flex");
    open.mockClear();
    for (const pages of [undefined, [page(1)]]) {
      strip.show(pages);
      expect(strip.el.style.display).toBe("none");
      strip.turn(1);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it("text from the server is never markup", () => {
    const strip = new PackStrip("en", () => {});
    const hostile = `x"><img class="planted" src="x">'`;
    strip.show([{ media_url: hostile, thumbnail_url: hostile, aspect_ratio: hostile }, page(2)]);
    expect(strip.el.querySelectorAll(".planted")).toHaveLength(0);
    expect(strip.el.querySelectorAll("img")).toHaveLength(2);
  });
});
