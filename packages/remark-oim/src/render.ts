/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

export interface OimMarkdownOptions {
  /** Default language code passed to `<oim-player lang="...">` (e.g. "es", "en"). */
  lang?: string;
  /** Default palette name passed to `<oim-player palette="...">` (e.g. "dark", "light"). */
  palette?: string;
  /** Enables dynamic theme color adaptation on `<oim-player>`. */
  allowDynamicColors?: boolean;
  /** Disables animations on `<oim-player>`. */
  disableAnimations?: boolean;
  /** Extra CSS class name(s) applied to `<oim-player>`. */
  className?: string;
  /** Custom element tag name. Defaults to `"oim-player"`. */
  playerTag?: string;
  /**
   * When true (default), renders a nested `<img src="..." alt="..." loading="lazy" />`
   * inside `<oim-player>` so browsers without JS or RSS readers still display the PNG.
   */
  fallbackImg?: boolean;
  /** File extensions matched as OIM assets. Defaults to `[".oim.png", ".oim"]`. */
  matchExtensions?: string[];
  /** Optional prefix prepended to relative (non-http, non-slash) image URLs. */
  baseUrl?: string;
}

export interface ParsedOimTitle {
  lang?: string;
  palette?: string;
  width?: string;
  height?: string;
  className?: string;
  disableAnimations?: boolean;
  allowDynamicColors?: boolean;
  /** Remaining plain title text if the title was not composed solely of directives. */
  plainTitle?: string;
}

const DEFAULT_EXTENSIONS = [".oim.png", ".oim"];
const SAFE_TAG_RE = /^[a-z][a-z0-9-]*-[a-z0-9-]+$/;
const SAFE_DIM_RE = /^\d+(?:\.\d+)?(?:px|%|vw|rem|em)?$/;
const SAFE_TOKEN_RE = /^[a-zA-Z0-9_-]{1,32}$/;

/** Escapes special HTML characters for safe attribute values. */
export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Returns true if the URL pathname ends with an OIM extension (default `.oim.png` or `.oim`),
 * ignoring query parameters and hash fragments.
 */
export function isOimUrl(url: string, extensions: readonly string[] = DEFAULT_EXTENSIONS): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  // Reject dangerous or non-http(s) URL schemes (e.g. javascript:, data:, vbscript:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return false;
  }
  const withoutHash = trimmed.split("#", 1)[0];
  const pathname = withoutHash.split("?", 1)[0].toLowerCase();
  return extensions.some((ext) => pathname.endsWith(ext.toLowerCase()));
}

/**
 * Parses optional inline OIM directives from a Markdown image title, e.g.:
 * `![Arch](./arch.oim.png "lang=es palette=dark width=720 disable-animations")`
 *
 * Plain titles with no recognized directives are preserved in `plainTitle`.
 */
export function parseOimTitleOptions(title?: string | null): ParsedOimTitle {
  if (!title || typeof title !== "string") return {};
  const trimmed = title.trim();
  if (!trimmed) return {};

  const parsed: ParsedOimTitle = {};
  const leftover: string[] = [];
  let matchedAny = false;

  for (const token of trimmed.split(/\s+/)) {
    if (token === "disable-animations") {
      parsed.disableAnimations = true;
      matchedAny = true;
      continue;
    }
    if (token === "allow-dynamic-colors") {
      parsed.allowDynamicColors = true;
      matchedAny = true;
      continue;
    }
    const eq = token.indexOf("=");
    if (eq > 0) {
      const key = token.slice(0, eq).toLowerCase();
      const val = token.slice(eq + 1);
      if (key === "lang" && SAFE_TOKEN_RE.test(val)) {
        parsed.lang = val;
        matchedAny = true;
        continue;
      }
      if (key === "palette" && SAFE_TOKEN_RE.test(val)) {
        parsed.palette = val;
        matchedAny = true;
        continue;
      }
      if (key === "width" && SAFE_DIM_RE.test(val)) {
        parsed.width = val;
        matchedAny = true;
        continue;
      }
      if (key === "height" && SAFE_DIM_RE.test(val)) {
        parsed.height = val;
        matchedAny = true;
        continue;
      }
      if (key === "class" && SAFE_TOKEN_RE.test(val)) {
        parsed.className = val;
        matchedAny = true;
        continue;
      }
    }
    leftover.push(token);
  }

  if (!matchedAny) {
    return { plainTitle: trimmed };
  }
  if (leftover.length > 0) {
    parsed.plainTitle = leftover.join(" ");
  }
  return parsed;
}

function resolveSrc(url: string, baseUrl?: string): string {
  if (!baseUrl) return url;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(url)) return url;
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanUrl = url.replace(/^\.\//, "");
  return `${cleanBase}/${cleanUrl}`;
}

export interface RenderOimHtmlInput {
  src: string;
  alt?: string | null;
  title?: string | null;
  options?: OimMarkdownOptions;
}

/** The `<oim-player>` element as data: shared by the HTML string and the remark tree. */
export interface OimPlayerElement {
  tag: string;
  attributes: Record<string, string>;
  /** The `<img>` shown before the player runs, or null when disabled. */
  fallback: { src: string; alt: string } | null;
}

export const FALLBACK_IMG_STYLE = "display:block;max-width:100%;height:auto";

/** Resolves the tag, attributes and fallback of an `<oim-player>` (values unescaped). */
export function buildOimPlayer({ src, alt, title, options = {} }: RenderOimHtmlInput): OimPlayerElement {
  const tag = options.playerTag && SAFE_TAG_RE.test(options.playerTag)
    ? options.playerTag
    : "oim-player";
  const resolvedSrc = resolveSrc(src.trim(), options.baseUrl);
  const inline = parseOimTitleOptions(title);

  const lang = inline.lang ?? options.lang;
  const palette = inline.palette ?? options.palette;
  const disableAnimations = inline.disableAnimations ?? options.disableAnimations ?? false;
  const allowDynamicColors = inline.allowDynamicColors ?? options.allowDynamicColors ?? false;
  const classNames = [options.className, inline.className].filter(Boolean).join(" ").trim();

  const attributes: Record<string, string> = { src: resolvedSrc };
  if (alt) attributes.alt = alt;
  if (lang) attributes.lang = lang;
  if (palette) attributes.palette = palette;
  // The player only honours the value "true" (scene/runtime/modes.ts).
  if (allowDynamicColors) attributes["allow-dynamic-colors"] = "true";
  if (disableAnimations) attributes["disable-animations"] = "true";
  if (classNames) attributes.class = classNames;
  if (inline.plainTitle) attributes.title = inline.plainTitle;

  const styles: string[] = ["display:block", "max-width:100%"];
  if (inline.width) {
    styles.push(`width:${/^\d+(?:\.\d+)?$/.test(inline.width) ? `${inline.width}px` : inline.width}`);
  }
  if (inline.height) {
    styles.push(`height:${/^\d+(?:\.\d+)?$/.test(inline.height) ? `${inline.height}px` : inline.height}`);
  }
  attributes.style = styles.join(";");

  const fallback = options.fallbackImg !== false ? { src: resolvedSrc, alt: alt ?? "" } : null;
  return { tag, attributes, fallback };
}

/**
 * Renders an `<oim-player>` HTML snippet with an optional progressive-enhancement `<img>` fallback.
 */
export function renderOimHtml(input: RenderOimHtmlInput): string {
  const { tag, attributes, fallback } = buildOimPlayer(input);
  const attrs = Object.entries(attributes).map(([k, v]) => `${k}="${escapeHtmlAttr(v)}"`);
  const img = fallback
    ? `<img src="${escapeHtmlAttr(fallback.src)}" alt="${escapeHtmlAttr(fallback.alt)}" loading="lazy" style="${FALLBACK_IMG_STYLE}" />`
    : "";
  return `<${tag} ${attrs.join(" ")}>${img}</${tag}>`;
}
