"use client";
/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
} from "react";
import type { OimPlayerInstance, OimSecurityStatus } from "@oim-media/player-oim";

export type { OimPlayerInstance, OimSecurityStatus };

export interface OimLoadedDetail {
  securityStatus?: OimSecurityStatus | null;
  languages?: string[];
  lang?: string;
  [key: string]: unknown;
}

export interface OimLangChangeDetail {
  lang: string;
}

export interface OimErrorDetail {
  code?: string;
  message?: string;
  [key: string]: unknown;
}

export interface OimPlayerProps
  extends Omit<HTMLAttributes<HTMLElement>, "onError" | "children"> {
  /** URL of the `.oim.png` / `.oim` file, or a client-side `Blob` / `File`. */
  src: string | Blob;
  /** Accessible description; also used on the SSR `<img>` fallback. */
  alt?: string;
  /** Active language code (e.g. `"es"`, `"en"`, `"fr"`). */
  lang?: string;
  /** Named colour palette defined in the `.oim` file (e.g. `"light"`, `"dark"`). */
  palette?: string;
  /** Player interaction mode. */
  mode?: "full" | "viewer" | "lite" | "static";
  /** How the composition fits inside its container. */
  fit?: "contain" | "cover";
  /** Alignment inside the container when letterboxed. */
  align?: "center" | "top" | "bottom";
  /** `"only"` renders only the base PNG (gallery mode); `"auto"` (default) mounts live layers. */
  poster?: "auto" | "only";
  /** Optional low-res placeholder URL shown while loading. */
  placeholder?: string;
  /** When the player activates its live layers. */
  activateOn?: "visible" | "hover" | "click" | "load";
  /** Enable Lottie animation layers. */
  allowLottie?: boolean;
  /** Automatically cycle through available languages (`true` or interval in ms). */
  autoRotateLang?: boolean | number;
  /** Pause/disable entrance and loop animations. */
  disableAnimations?: boolean;
  /** Disable interactive click/hover actions. */
  disableActions?: boolean;
  /** Show or hide live overlay layers (`false` reveals the base PNG). */
  showSlots?: boolean;
  /**
   * Render an inner `<img src={src} alt={alt} />` fallback when `src` is a URL string
   * (default: `true`). Ensures instant SSR HTML and zero layout shift before hydration.
   */
  fallback?: boolean;
  /**
   * Automatically import `@oim-media/player-oim` once on the client if `<oim-player>`
   * is not yet registered (default: `true`). Set `false` when loading via `cdn.oim.media`.
   */
  autoRegister?: boolean;
  /** Image loading hint for the SSR fallback `<img>`. */
  loading?: "eager" | "lazy";
  /** Image decoding hint for the SSR fallback `<img>`. */
  decoding?: "async" | "sync" | "auto";
  /** Fired when the `.oim` file is verified and mounted (`oim:loaded`). */
  onLoaded?: (detail: OimLoadedDetail, event: CustomEvent<OimLoadedDetail>) => void;
  /** Fired when the displayed language changes (`oim:langchange`). */
  onLangChange?: (lang: string, event: CustomEvent<OimLangChangeDetail>) => void;
  /** Fired on verification, chunk, or load errors (`oim:error` / `error`). */
  onError?: (detail: OimErrorDetail | unknown, event: Event) => void;
  /** Fired when the file is incomplete (`oim:incomplete`). */
  onIncomplete?: (detail: unknown, event: CustomEvent) => void;
  /** Fired when the file uses unsupported features (`oim:unsupported`). */
  onUnsupported?: (detail: unknown, event: CustomEvent) => void;
}

let registerPromise: Promise<unknown> | null = null;

function ensurePlayerRegistered(): Promise<unknown> {
  if (typeof window === "undefined" || typeof customElements === "undefined") {
    return Promise.resolve();
  }
  if (customElements.get("oim-player")) {
    return Promise.resolve();
  }
  if (!registerPromise) {
    registerPromise = import("@oim-media/player-oim").catch((err) => {
      registerPromise = null;
      throw err;
    });
  }
  return registerPromise;
}

function boolAttr(value: boolean | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value ? "true" : "false";
}

const FALLBACK_IMG_STYLE: CSSProperties = {
  display: "block",
  width: "100%",
  height: "auto",
};

/**
 * SSR-safe React wrapper around the `<oim-player>` Web Component.
 *
 * Renders a standard `<img>` fallback inside `<oim-player>` during SSR so search
 * engines and slow connections see the signed PNG immediately, then upgrades
 * seamlessly to the interactive player on the client.
 */
export const OimPlayer = forwardRef<OimPlayerInstance | null, OimPlayerProps>(
  function OimPlayer(props, ref) {
    const {
      src,
      alt = "",
      lang,
      palette,
      mode,
      fit,
      align,
      poster,
      placeholder,
      activateOn,
      allowLottie,
      autoRotateLang,
      disableAnimations,
      disableActions,
      showSlots,
      fallback = true,
      autoRegister = true,
      loading = "lazy",
      decoding = "async",
      onLoaded,
      onLangChange,
      onError,
      onIncomplete,
      onUnsupported,
      className,
      style,
      ...rest
    } = props;

    const hostRef = useRef<OimPlayerInstance | null>(null);
    useImperativeHandle(ref, () => hostRef.current as OimPlayerInstance, []);

    // Keep latest callbacks in refs so event listeners never detach/re-attach on every render.
    const callbacksRef = useRef({ onLoaded, onLangChange, onError, onIncomplete, onUnsupported });
    callbacksRef.current = { onLoaded, onLangChange, onError, onIncomplete, onUnsupported };

    // Lazily register `<oim-player>` on the client (never during SSR).
    useEffect(() => {
      if (!autoRegister) return;
      void ensurePlayerRegistered();
    }, [autoRegister]);

    // When `src` is a Blob/File, assign it via the DOM property (CSP-safe, no fetch needed).
    useEffect(() => {
      const el = hostRef.current;
      if (!el || typeof src === "string") return;
      let cancelled = false;
      const apply = () => {
        if (!cancelled && hostRef.current) {
          hostRef.current.src = src;
        }
      };
      if (typeof customElements !== "undefined" && !customElements.get("oim-player")) {
        void customElements.whenDefined("oim-player").then(apply);
      } else {
        apply();
      }
      return () => {
        cancelled = true;
      };
    }, [src]);

    // Subscribe to `<oim-player>` custom events.
    useEffect(() => {
      const el = hostRef.current;
      if (!el) return;

      const handleLoaded = (e: Event) => {
        const ce = e as CustomEvent<OimLoadedDetail>;
        callbacksRef.current.onLoaded?.(ce.detail ?? {}, ce);
      };
      const handleLangChange = (e: Event) => {
        const ce = e as CustomEvent<OimLangChangeDetail>;
        callbacksRef.current.onLangChange?.(ce.detail?.lang ?? "", ce);
      };
      const handleError = (e: Event) => {
        const ce = e as CustomEvent<OimErrorDetail>;
        callbacksRef.current.onError?.(ce.detail, e);
      };
      const handleIncomplete = (e: Event) => {
        const ce = e as CustomEvent;
        callbacksRef.current.onIncomplete?.(ce.detail, ce);
      };
      const handleUnsupported = (e: Event) => {
        const ce = e as CustomEvent;
        callbacksRef.current.onUnsupported?.(ce.detail, ce);
      };

      el.addEventListener("oim:loaded", handleLoaded);
      el.addEventListener("oim:langchange", handleLangChange);
      el.addEventListener("oim:error", handleError);
      el.addEventListener("error", handleError);
      el.addEventListener("oim:incomplete", handleIncomplete);
      el.addEventListener("oim:unsupported", handleUnsupported);

      return () => {
        el.removeEventListener("oim:loaded", handleLoaded);
        el.removeEventListener("oim:langchange", handleLangChange);
        el.removeEventListener("oim:error", handleError);
        el.removeEventListener("error", handleError);
        el.removeEventListener("oim:incomplete", handleIncomplete);
        el.removeEventListener("oim:unsupported", handleUnsupported);
      };
    }, []);

    const isStringSrc = typeof src === "string";
    const elementProps: Record<string, unknown> = {
      ...rest,
      ref: hostRef,
      class: className,
      className,
      style,
      src: isStringSrc ? src : undefined,
      alt: alt || undefined,
      lang,
      palette,
      mode,
      fit,
      align,
      poster,
      placeholder,
      "activate-on": activateOn,
      "allow-lottie": boolAttr(allowLottie),
      "auto-rotate-lang":
        autoRotateLang === undefined
          ? undefined
          : typeof autoRotateLang === "number"
            ? String(autoRotateLang)
            : autoRotateLang
              ? "true"
              : "false",
      "disable-animations": disableAnimations ? "" : undefined,
      "disable-actions": disableActions ? "" : undefined,
      "show-slots": boolAttr(showSlots),
    };

    const child =
      fallback && isStringSrc
        ? createElement("img", {
            src,
            alt,
            loading,
            decoding,
            style: FALLBACK_IMG_STYLE,
          })
        : null;

    return createElement("oim-player", elementProps, child);
  }
);

export default OimPlayer;
