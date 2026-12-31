// @vitest-environment happy-dom
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSpecsSummary } from "../viewer/playerBridge.js";
import { LibraryModal } from "./libraryModal.js";
import { FloatingToolbar } from "./toolbar.js";

const HOSTILE = `x"><img class="planted" src="x">'`;

describe("text from a file or the server is never markup", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("in the toolbar and the inspector", () => {
    const container = document.createElement("div");
    const noop = () => {};
    const toolbar = new FloatingToolbar(
      container,
      {
        onTogglePlay: noop, onToggleLayers: noop, onToggleLottie: noop, onToggleFullscreen: noop,
        onSelectLang: noop, onToggleAutoRotateLang: noop, onSelectPalette: noop, onOpenFile: noop, onOpenLibrary: noop,
      },
      "en"
    );
    const specs = buildSpecsSummary(
      { oim: `2.${HOSTILE}`, languages: ["en", HOSTILE], variables: { modes: { palette: [HOSTILE] }, values: { primary: { [HOSTILE]: "#111111" } } }, canvas: { width: HOSTILE, height: HOSTILE }, layers: [{ id: "1", type: HOSTILE }] },
      HOSTILE, 1, null
    );
    toolbar.setLanguages(["en", HOSTILE], HOSTILE);
    toolbar.setPalettes(specs.palettes, specs.defaultPalette);
    toolbar.setActivePaletteId(`author:${HOSTILE}`);
    toolbar.setSpecs(specs);
    toolbar.show();
    expect(container.querySelectorAll(".insp-lang-opt").length).toBe(2);
    expect(container.querySelectorAll(".planted").length).toBe(0);
    expect(container.textContent).toContain(HOSTILE);
  });

  it("in the library, which shows the loading veil on the card alone", async () => {
    const item = { id: HOSTILE, title: HOSTILE, media_url: `https://x/${HOSTILE}`, thumbnail_url: "", aspect_ratio: HOSTILE, type: "image", created_at: "2026-11-06T12:00:00Z" };
    const page = { media_url: "https://x/1", thumbnail_url: "", aspect_ratio: "1/1" };
    const fetched = vi.fn(async (url: string) =>
      String(url).includes("showcase") ? Response.json({ items: [item, { ...item, id: "b", pages: [page, page, page] }], next_cursor: null }) : new Promise(() => {}));
    vi.stubGlobal("fetch", fetched);
    const container = document.createElement("div");
    await new LibraryModal(container, { onSelectItem: () => {} }, "en").open();
    const cards = container.querySelectorAll<HTMLElement>(".library-card");
    expect(cards.length).toBe(2);
    expect(container.querySelectorAll(".planted").length).toBe(0);
    // Only the pack says how many pages it has.
    expect([...cards].map((card) => card.querySelector(".card-pages")?.textContent)).toEqual([undefined, "3"]);
    expect(cards[0].querySelector("img")?.dataset.full).toBe(item.media_url);
    cards[0].click();
    expect(container.querySelectorAll(".card-loading").length).toBe(1);
    expect(container.querySelector(".library-card")).toBe(cards[0]);
    // The download starts after the click returns; the test must not end before it takes the stub.
    await vi.waitFor(() => expect(fetched.mock.lastCall?.[0]).toBe(item.media_url));
  });
});
