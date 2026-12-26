/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from "vitest";
import {
  buildPalettePreview,
  buildSpecsSummary,
  collectColorRoles,
  detectOimCapabilities,
  formatFileSize,
  pngSize,
} from "./playerBridge.js";
import { FloatingToolbar } from "../ui/toolbar.js";
import { renderDropzone } from "../ui/dropzone.js";

const paletteVariables = {
  modes: { palette: ["dark", "light", "bad", "unknown"] },
  defaults: { palette: "dark" },
  values: {
    primary: { dark: "#111111", light: "#fafafa", bad: "url(javascript:alert(1))" },
    surface: { dark: "#1e293b" },
    notARole: { unknown: "#ffffff" },
  },
};
const box = { x: 0, y: 0, w: 1, h: 1 };

describe("viewer-desktop playerBridge & UI", () => {
  it("reads PNG IHDR dimensions accurately with pngSize", () => {
    const ihdr = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x07, 0x80, // 1920
      0x00, 0x00, 0x04, 0x38, // 1080
    ]);
    expect(pngSize(ihdr)).toEqual({ width: 1920, height: 1080 });
    expect(pngSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("extracts valid named palettes and rejects unsafe CSS payloads via @oim-media/core", () => {
    const specs = buildSpecsSummary({ oim: "2.0.0", variables: paletteVariables }, "a.oim.png", 1, null);
    expect(specs.palettes).toEqual(["dark", "light"]);
    expect(specs.defaultPalette).toBe("dark");
  });

  it("collects the colour roles of every paint, inside groups too, and builds the palette preview", () => {
    const meta = {
      oim: "2.0.0",
      variables: paletteVariables,
      layers: [
        {
          id: "g", type: "group", box,
          children: [
            {
              id: "s1", type: "shape", box,
              fills: [{ kind: "color", value: { var: "primary", fallback: "#2563eb" } }],
              strokes: [{ width: 1, paint: { kind: "color", value: { var: "outline", fallback: "#e2e8f0" } } }],
            },
          ],
        },
      ],
    };

    expect(collectColorRoles(meta)).toEqual([
      { role: "primary", authorColor: "#2563eb" },
      { role: "outline", authorColor: "#e2e8f0" },
      { role: "surface", authorColor: "#1e293b" },
    ]);

    const preview = buildPalettePreview(meta);
    expect(preview.available).toBe(true);
    expect(preview.palettes.map((p) => p.id)).toEqual([
      "original", "author:dark", "author:light", "hue-60", "hue-120", "hue-180", "hue-240", "mono",
    ]);
  });

  it("detects OIM capabilities accurately so controls only appear when supported", () => {
    const text = { id: "1", type: "text", box };
    const still = detectOimCapabilities({ oim: "2.0.0", languages: ["es"], layers: [text] });
    expect(still).toEqual({ hasLanguages: false, languages: ["es"], hasLottie: false, hasAnimations: false, slotsCount: 1, slotTypes: { text: 1 } });

    const rich = detectOimCapabilities({
      oim: "2.0.0",
      languages: ["es", "en"],
      layers: [{ id: "g", type: "group", box, children: [text, { id: "2", type: "lottie", box }] }],
    });
    expect(rich).toEqual({ hasLanguages: true, languages: ["es", "en"], hasLottie: true, hasAnimations: true, slotsCount: 3, slotTypes: { group: 1, text: 1, lottie: 1 } });

    const moves = (layer: object, rest: object = {}) =>
      detectOimCapabilities({ oim: "2.0.0", layers: [{ ...text, ...layer }], ...rest }).hasAnimations;
    expect(moves({ animations: [{ on: "load", preset: "fade-in", duration: 1 }] })).toBe(true);
    expect(moves({ motion: { loop: { speedPxSec: 20 } } })).toBe(true);
    expect(moves({ animations: [], motion: {} })).toBe(false);
    expect(moves({}, { resources: { a: { kind: "pattern", pattern: { motion: { direction: "left" } } } } })).toBe(true);
  });

  it("offers nothing to control in a 1.x file, which the player does not paint", () => {
    const old = detectOimCapabilities({ oim: "1.52.5", languages: ["es", "en"], layers: [{ id: "1", type: "lottie", box }] });
    expect(old).toMatchObject({ slotsCount: 0, hasLanguages: false, hasLottie: false, hasAnimations: false });
  });

  it("builds technical specs summary using @oim-media/core permissionOf", () => {
    const specs = buildSpecsSummary(
      {
        oim: "2.0.0",
        reedit: "sealed",
        canvas: { width: 1600, height: 900 },
        variables: paletteVariables,
        layers: [
          { id: "1", type: "text", box },
          { id: "2", type: "text", box },
          { id: "3", type: "lottie", box },
        ],
      },
      "poster.oim.png",
      512 * 1024,
      { width: 1200, height: 800 }
    );

    expect(specs.fileName).toBe("poster.oim.png");
    expect(specs.fileSizeFormatted).toBe(formatFileSize(512 * 1024));
    expect(specs.dimensionsLabel).toBe("1600 × 900 px");
    expect(specs.schemaVersion).toBe("2.0.0");
    expect(specs.slotsCount).toBe(3);
    expect(specs.slotTypes).toEqual({ text: 2, lottie: 1 });
    expect(specs.reeditPolicy).toBe("sealed");
    expect(specs.palettes).toEqual(["dark", "light"]);
    expect(specs.defaultPalette).toBe("dark");
    expect(specs.capabilities.hasLottie).toBe(true);
    expect(specs.palettePreview.available).toBe(true);
  });

  it("claims no version and no permission for an unsigned file", () => {
    const container = document.createElement("div");
    const noop = () => {};
    const toolbar = new FloatingToolbar(
      container,
      { onTogglePlay: noop, onToggleLayers: noop, onToggleFullscreen: noop, onSelectLang: noop, onToggleAutoRotateLang: noop, onSelectPalette: noop, onOpenFile: noop },
      "en"
    );
    toolbar.setSpecs(buildSpecsSummary({ layers: [] }, "a.oim.png", 1, { width: 10, height: 20 }));
    const text = container.querySelector("#inspector-drawer")!.textContent!;
    expect(text).toContain("10 × 20 px");
    expect(text).not.toContain("OIM Schema");
    expect(text).not.toContain("Author only");
  });

  it("renders official OIM brand mark (oim-marca.svg >= 32px) and error state in dropzone", () => {
    const container = document.createElement("div");
    const onOpen = vi.fn();
    renderDropzone(container, onOpen, {
      uiLang: "es",
      errorMessage: "La imagen de este archivo fue alterada",
    });

    expect(container.querySelector('svg[viewBox="0 0 256 256"]')).not.toBeNull();
    expect(container.querySelector("#dropzone-error")?.textContent).toContain("alterada");
    (container.querySelector("#btn-open-file") as HTMLButtonElement).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("renders clean bottom HUD (no logo, no signature text), compact top-bar signature toggle, and contextual inspector", () => {
    const container = document.createElement("div");
    const onSelectPalette = vi.fn();
    const onSelectPaletteOption = vi.fn();
    const onToggleAutoRotateLang = vi.fn();
    const toolbar = new FloatingToolbar(
      container,
      {
        onTogglePlay: vi.fn(),
        onToggleLayers: vi.fn(),
        onToggleFullscreen: vi.fn(),
        onSelectLang: vi.fn(),
        onToggleAutoRotateLang,
        onSelectPalette,
        onSelectPaletteOption,
        onOpenFile: vi.fn(),
      },
      "en"
    );

    const bottomHud = container.querySelector("#floating-toolbar")!;
    // Bottom bar must NOT contain OIM logo or signature badge
    expect(bottomHud.querySelector('svg[viewBox="0 0 64 64"]')).toBeNull();
    expect(bottomHud.querySelector("#security-badge")).toBeNull();

    // Compact signature badge lives in the top bar and starts collapsed (icon-only)
    const topBar = container.querySelector("#viewer-top-bar")!;
    toolbar.setSecurityStatus("verified");
    const badge = topBar.querySelector("#security-badge") as HTMLButtonElement;
    expect(badge).not.toBeNull();
    expect(badge.textContent).toContain("Signed with OIM");
    const badgeLabel = badge.querySelector(".security-badge-label") as HTMLElement;
    expect(badgeLabel.style.display).toBe("none");

    // Clicking the compact badge expands the signature text; clicking again hides it
    badge.click();
    expect(
      (topBar.querySelector("#security-badge .security-badge-label") as HTMLElement).style.display
    ).toBe("inline");
    (topBar.querySelector("#security-badge") as HTMLButtonElement).click();
    expect(
      (topBar.querySelector("#security-badge .security-badge-label") as HTMLElement).style.display
    ).toBe("none");

    toolbar.setSecurityStatus("expired_key");
    expect(topBar.querySelector("#security-badge")?.textContent).toContain("Expired key");

    toolbar.setSecurityStatus("image_mismatch");
    expect(topBar.querySelector("#security-badge")?.textContent).toContain("Image altered");

    // Contextual controls in Inspector & Bottom HUD
    const specs = buildSpecsSummary(
      {
        oim: "2.0.0",
        languages: ["es", "en"],
        reedit: "public",
        variables: paletteVariables,
        layers: [{ id: "1", type: "text", box, fills: [{ kind: "color", value: { var: "primary", fallback: "#2563eb" } }] }],
      },
      "sistema_de_tokens_dinamicos_temas_dynamic_color_roles_01_-_ui_dashboard_tema_claro.oim.png",
      24166,
      { width: 1080, height: 1080 }
    );

    toolbar.setLanguages(["es", "en"], "en");
    toolbar.setPalettes(specs.palettes, specs.defaultPalette);
    toolbar.setSpecs(specs);

    // Lottie toggle should NOT be rendered since slots have no lottie
    const inspector = container.querySelector("#inspector-drawer")!;
    expect(inspector.querySelector("#insp-btn-lottie")).toBeNull();
    // Language switcher and Dynamic Theme swatch cards SHOULD be rendered
    expect(inspector.querySelectorAll(".insp-lang-opt").length).toBe(2);
    const paletteCards = inspector.querySelectorAll(".insp-palette-card");
    expect(paletteCards.length).toBeGreaterThanOrEqual(3);

    (paletteCards[2] as HTMLButtonElement).click();
    expect(onSelectPaletteOption).toHaveBeenCalledTimes(1);

    (bottomHud.querySelector("#btn-auto-rotate") as HTMLButtonElement).click();
    expect(onToggleAutoRotateLang).toHaveBeenCalledTimes(1);
  });
});
