/**
 * @vitest-environment happy-dom
 */
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from "vitest";
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { OimPlayer, type OimPlayerInstance } from "./index.js";

// Silence React act environment warning in Vitest
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("OimPlayer SSR", () => {
  it("renders <oim-player> with kebab-case attributes and an <img> fallback without touching DOM globals", () => {
    const html = renderToStaticMarkup(
      <OimPlayer
        src="/cards/solar.oim.png"
        alt="Solar System diagram"
        lang="es"
        palette="dark"
        mode="full"
        fit="cover"
        activateOn="visible"
        allowLottie={true}
        disableAnimations={true}
        showSlots={false}
        className="hero-card"
      />
    );

    expect(html).toContain("<oim-player");
    expect(html).toContain('src="/cards/solar.oim.png"');
    expect(html).toContain('lang="es"');
    expect(html).toContain('palette="dark"');
    expect(html).toContain('mode="full"');
    expect(html).toContain('fit="cover"');
    expect(html).toContain('activate-on="visible"');
    expect(html).toContain('allow-lottie="true"');
    // The player only honours the value "true" (scene/runtime/modes.ts).
    expect(html).toContain('disable-animations="true"');
    expect(html).toContain('show-slots="false"');
    expect(html).toContain('<img src="/cards/solar.oim.png" alt="Solar System diagram"');
  });

  it("omits the <img> fallback when fallback={false}", () => {
    const html = renderToStaticMarkup(
      <OimPlayer src="/cards/solar.oim.png" alt="Solar" fallback={false} />
    );
    expect(html).toContain("<oim-player");
    expect(html).not.toContain("<img");
  });
});

describe("OimPlayer client behavior", () => {
  it("forwards ref, wires oim:* custom events, and assigns Blob src directly as a DOM property", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    const onLoaded = vi.fn();
    const onLangChange = vi.fn();
    const onError = vi.fn();
    const ref = createRef<OimPlayerInstance | null>();
    const blob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });

    // Stub custom element registration so autoRegister does not try to load external bundle
    if (!customElements.get("oim-player")) {
      customElements.define("oim-player", class extends HTMLElement {
        _src: unknown = null;
        get src() { return this._src; }
        set src(v: unknown) { this._src = v; }
      });
    }

    await act(async () => {
      root.render(
        <OimPlayer
          ref={ref}
          src={blob}
          lang="en"
          autoRegister={false}
          onLoaded={onLoaded}
          onLangChange={onLangChange}
          onError={onError}
        />
      );
    });

    const el = container.querySelector("oim-player") as any;
    expect(el).toBeTruthy();
    expect(ref.current).toBe(el);
    expect(el.src).toBe(blob);
    expect(container.querySelector("img")).toBeNull();

    el.dispatchEvent(new CustomEvent("oim:loaded", { detail: { securityStatus: "verified", languages: ["es", "en"] } }));
    el.dispatchEvent(new CustomEvent("oim:langchange", { detail: { lang: "es" } }));
    el.dispatchEvent(new CustomEvent("oim:error", { detail: { code: "chunk", message: "bad" } }));

    expect(onLoaded).toHaveBeenCalledWith(
      { securityStatus: "verified", languages: ["es", "en"] },
      expect.any(CustomEvent)
    );
    expect(onLangChange).toHaveBeenCalledWith("es", expect.any(CustomEvent));
    expect(onError).toHaveBeenCalledWith({ code: "chunk", message: "bad" }, expect.any(Event));

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
