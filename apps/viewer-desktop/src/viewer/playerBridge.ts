/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { OimPlayer, type OimPlayerInstance, type OimSecurityStatus } from "@oim-media/player-oim";
import {
  DYNAMIC_COLOR_ROLES,
  isSafeCssColor,
  isValidDynamicColorRole,
  permissionOf,
  type DynamicColorRole,
  type ReeditPermission,
} from "@oim-media/core";
import { isV2, palettesOf, type Layer, type OimDocument } from "@oim-media/core/v2";

export type ViewerSecurityStatus = OimSecurityStatus | "domain_blocked";

export interface StageSize {
  width: number;
  height: number;
}

export interface ColorRoleEntry {
  role: DynamicColorRole;
  authorColor: string | null;
}

export interface SuggestedPalette {
  id: string;
  /** [es, en] */
  name: [string, string];
  colors: Partial<Record<DynamicColorRole, string>>;
}

export interface PalettePreviewData {
  colorRoles: ColorRoleEntry[];
  palettes: SuggestedPalette[];
  available: boolean;
}

export interface OimCapabilities {
  hasLanguages: boolean;
  languages: string[];
  hasLottie: boolean;
  hasAnimations: boolean;
  slotsCount: number;
  slotTypes: Record<string, number>;
}

export interface OimSpecsSummary {
  fileName: string;
  fileSizeFormatted: string;
  dimensionsLabel: string;
  /** Null when the player gave no document: it does not vouch for an unsigned one. */
  schemaVersion: string | null;
  slotsCount: number;
  slotTypes: Record<string, number>;
  reeditPolicy: ReeditPermission;
  palettes: string[];
  defaultPalette: string | null;
  capabilities: OimCapabilities;
  palettePreview: PalettePreviewData;
}

export interface PlayerInstance {
  element: OimPlayerInstance;
  play: () => void;
  pause: () => void;
  setLang: (lang: string) => void;
  getCurrentLang: () => string;
  getLanguages: () => string[];
  setAutoRotateLang: (enabled: boolean) => void;
  setPalette: (paletteName: string | null) => void;
  applyPaletteColors: (colors: Partial<Record<DynamicColorRole, string>> | null, authorPaletteName?: string | null) => void;
  setAllowLottie: (enabled: boolean) => void;
  setDisableAnimations: (disabled: boolean) => void;
  toggleSlots: (show: boolean) => void;
  getMetadata: () => any;
  getSecurityStatus: () => ViewerSecurityStatus;
  destroy: () => void;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const HUE_TURNS = [60, 120, 180, 240];

type Hsl = [number, number, number];

/** Width and height from the PNG IHDR chunk (bytes 16..24), or null if not a PNG. */
export function pngSize(bytes: Uint8Array): StageSize | null {
  if (bytes.length < 24) return null;
  if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}

export function formatFileSize(bytes: number): string {
  if (!bytes || Number.isNaN(bytes) || bytes <= 0) return "0 KB";
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function toPickerHex(color: string | null | undefined): string {
  if (!color) return "#000000";
  const c = color.trim().toLowerCase();
  let m = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/.exec(c);
  if (m) return `#${m[1]}`;
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])[0-9a-f]?$/.exec(c);
  if (m) return `#${m[1]}${m[1]}${m[2]}${m[2]}${m[3]}${m[3]}`;
  m = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/.exec(c);
  if (m) {
    return "#" + [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("");
  }
  return "#000000";
}

function hexToHsl(color: string): Hsl | null {
  const hex = toPickerHex(color);
  if (hex === "#000000" && !/^(#0{3,8}|rgba?\(\s*0\s*,\s*0\s*,\s*0)/i.test(color.trim())) return null;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === r
      ? ((g - b) / d + (g < b ? 6 : 0)) * 60
      : max === g
        ? ((b - r) / d + 2) * 60
        : ((r - g) / d + 4) * 60;
  return [h, s, l];
}

function hslToHex([h, s, l]: Hsl): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}

type Metadata = Record<string, unknown> | null | undefined;

/** The player paints 2.0 only: of any other file the viewer has nothing to control. */
function documentOf(metadata: Metadata): OimDocument | null {
  return isV2(metadata) ? (metadata as unknown as OimDocument) : null;
}

/** Every layer, those inside groups too. */
function allLayers(layers: Layer[] | undefined): Layer[] {
  return (layers ?? []).flatMap((layer) => [layer, ...allLayers(layer.children)]);
}

/** Visits every object of a value: a colour or a moving pattern can sit in any paint, stroke or effect. */
function visitObjects(value: unknown, visit: (o: Record<string, unknown>) => void): void {
  if (!value || typeof value !== "object") return;
  if (!Array.isArray(value)) visit(value as Record<string, unknown>);
  for (const child of Object.values(value)) visitObjects(child, visit);
}

function paintedParts(doc: OimDocument): unknown[] {
  return [doc.canvas, doc.resources, doc.layers];
}

/** The roles bound in the document, `{ var, fallback }`, and those only its palettes name. */
export function collectColorRoles(metadata: Metadata): ColorRoleEntry[] {
  const doc = documentOf(metadata);
  if (!doc) return [];
  const byRole = new Map<DynamicColorRole, string | null>();
  const add = (role: unknown, color: unknown) => {
    if (!isValidDynamicColorRole(role) || byRole.get(role)) return;
    byRole.set(role, typeof color === "string" && isSafeCssColor(color) ? color.trim() : null);
  };
  visitObjects(paintedParts(doc), (o) => add(o.var, o.fallback));
  for (const colors of Object.values(palettesOf(doc.variables) ?? {})) {
    for (const [role, color] of Object.entries(colors)) add(role, color);
  }
  return [...byRole].map(([role, authorColor]) => ({ role, authorColor }));
}

export function suggestPalettes(entries: ColorRoleEntry[]): SuggestedPalette[] {
  const parsed = entries
    .map((e) => ({ role: e.role, hsl: e.authorColor ? hexToHsl(e.authorColor) : null }))
    .filter((e): e is { role: DynamicColorRole; hsl: Hsl } => e.hsl !== null);

  const build = (map: (c: Hsl) => Hsl) =>
    Object.fromEntries(parsed.map(({ role, hsl }) => [role, hslToHex(map(hsl))]));

  return [
    { id: "original", name: ["Original", "Original"], colors: {} },
    ...HUE_TURNS.map((deg) => ({
      id: `hue-${deg}`,
      name: [`Tono +${deg}°`, `Hue +${deg}°`] as [string, string],
      colors: build(([h, s, l]) => [(h + deg) % 360, s, l]),
    })),
    { id: "mono", name: ["Monocromo", "Monochrome"], colors: build(([, , l]) => [0, 0, l]) },
  ];
}

export function extractAuthorPalettes(metadata: Metadata): SuggestedPalette[] {
  const result: SuggestedPalette[] = [];
  for (const [paletteName, rawColors] of Object.entries(palettesOf(documentOf(metadata)?.variables) ?? {})) {
    const colors: Partial<Record<DynamicColorRole, string>> = {};
    for (const [role, val] of Object.entries(rawColors)) {
      if (isValidDynamicColorRole(role) && isSafeCssColor(val)) {
        colors[role] = val.trim();
      }
    }
    if (Object.keys(colors).length > 0) {
      const label = paletteName.charAt(0).toUpperCase() + paletteName.slice(1);
      result.push({
        id: `author:${paletteName}`,
        name: [label, label],
        colors,
      });
    }
  }
  return result;
}

export function buildPalettePreview(
  metadata: Record<string, unknown> | null | undefined
): PalettePreviewData {
  const colorRoles = collectColorRoles(metadata);
  const suggested = suggestPalettes(colorRoles);
  const author = extractAuthorPalettes(metadata);
  const palettes = author.length === 0 ? suggested : [suggested[0], ...author, ...suggested.slice(1)];
  const available = palettes.some((p) => Object.keys(p.colors).length > 0);
  return { colorRoles, palettes, available };
}

export function detectOimCapabilities(metadata: Metadata): OimCapabilities {
  const doc = documentOf(metadata);
  const layers = allLayers(doc?.layers);
  const languages = doc?.languages ?? [];
  const slotTypes: Record<string, number> = {};
  for (const { type } of layers) slotTypes[type] = (slotTypes[type] ?? 0) + 1;

  const hasLottie = layers.some((l) => l.type === "lottie");
  let hasAnimations = hasLottie || layers.some((l) => l.animations?.length);
  // `motion` moves a pattern, or a layer when it holds a loop.
  if (doc) visitObjects(paintedParts(doc), (o) => (hasAnimations ||= !!o.motion && Object.keys(o.motion).length > 0));

  return {
    hasLanguages: languages.length > 1,
    languages,
    hasLottie,
    hasAnimations,
    slotsCount: layers.length,
    slotTypes,
  };
}

/**
 * Builds the technical specifications summary directly from the parsed metadata
 * and `@oim-media/core` helpers, avoiding duplicate contract logic in the UI.
 */
export function buildSpecsSummary(
  metadata: Record<string, unknown> | null | undefined,
  fileName: string,
  fileSizeBytes: number,
  stageSize: StageSize | null
): OimSpecsSummary {
  const capabilities = detectOimCapabilities(metadata);
  const palettePreview = buildPalettePreview(metadata);

  const canvas = documentOf(metadata)?.canvas;
  const size = Number.isFinite(canvas?.width) && Number.isFinite(canvas?.height) ? canvas : stageSize;
  const palettes = extractAuthorPalettes(metadata).map((p) => p.id.slice("author:".length));
  const preferred = documentOf(metadata)?.variables?.defaults?.palette;
  const defaultPalette = preferred && palettes.includes(preferred) ? preferred : null;

  return {
    fileName,
    fileSizeFormatted: formatFileSize(fileSizeBytes),
    dimensionsLabel: size?.width && size.height ? `${size.width} × ${size.height} px` : "Responsive",
    schemaVersion: typeof metadata?.oim === "string" ? metadata.oim : null,
    slotsCount: capabilities.slotsCount,
    slotTypes: capabilities.slotTypes,
    reeditPolicy: permissionOf((metadata ?? {}) as { reedit?: unknown }),
    palettes,
    defaultPalette,
    capabilities,
    palettePreview,
  };
}

export function mountOimPlayer(
  container: HTMLElement,
  source: Blob | string,
  options?: {
    onLoaded?: (meta: any, security: ViewerSecurityStatus, player: PlayerInstance) => void;
    onLangChange?: (lang: string) => void;
    onError?: (err: any, security: ViewerSecurityStatus) => void;
  }
): PlayerInstance {
  const playerEl = OimPlayer.mount(container, source, {
    allowZoom: true,
    showLanguageSelector: false,
    showSlots: true,
    fit: "contain",
    align: "center",
    allowLottie: true,
    allowDynamicColors: true,
    disableAnimations: false,
    disableActions: false,
  });

  if (!playerEl) {
    throw new Error("Could not mount <oim-player> into container");
  }

  playerEl.style.width = "100%";
  playerEl.style.height = "100%";
  playerEl.style.display = "block";
  playerEl.setAttribute("mode", "full");
  playerEl.setAttribute("disable-animations", "false");
  playerEl.setAttribute("disable-actions", "false");

  const instance: PlayerInstance = {
    element: playerEl,
    play: () => {
      playerEl.play();
      const eng = (playerEl as any)._engine;
      if (eng && typeof eng.play === "function") {
        eng.play();
      }
    },
    pause: () => playerEl.pause(),
    setLang: (lang: string) => playerEl.setLang(lang),
    getCurrentLang: () => playerEl.currentLang || "es",
    getLanguages: () => (playerEl.languages || []).filter((l) => l && l !== "*"),
    setAutoRotateLang: (enabled: boolean) => {
      if (enabled) {
        playerEl.setAttribute("auto-rotate-lang", "3000");
      } else {
        playerEl.removeAttribute("auto-rotate-lang");
      }
    },
    setPalette: (paletteName: string | null) => {
      for (const role of DYNAMIC_COLOR_ROLES) {
        playerEl.style.removeProperty(`--oim-color-${role}`);
      }
      if (paletteName) {
        playerEl.setAttribute("palette", paletteName);
      } else {
        playerEl.removeAttribute("palette");
      }
    },
    applyPaletteColors: (colors, authorPaletteName) => {
      for (const role of DYNAMIC_COLOR_ROLES) {
        playerEl.style.removeProperty(`--oim-color-${role}`);
      }
      if (authorPaletteName) {
        playerEl.setAttribute("palette", authorPaletteName);
      } else {
        playerEl.removeAttribute("palette");
      }
      if (colors) {
        for (const [role, color] of Object.entries(colors)) {
          if (color && isValidDynamicColorRole(role) && isSafeCssColor(color)) {
            playerEl.style.setProperty(`--oim-color-${role}`, color);
          }
        }
      }
    },
    setAllowLottie: (enabled: boolean) => {
      playerEl.setAttribute("allow-lottie", enabled ? "true" : "false");
    },
    setDisableAnimations: (disabled: boolean) => {
      playerEl.setAttribute("disable-animations", disabled ? "true" : "false");
      const eng = (playerEl as any)._engine;
      if (eng) {
        eng.disableAnimations = disabled;
        if (typeof eng.renderSlots === "function") {
          eng.renderSlots();
        }
      }
    },
    toggleSlots: (show: boolean) => {
      playerEl.setAttribute("show-slots", show ? "true" : "false");
    },
    getMetadata: () => playerEl.getMetadata(),
    getSecurityStatus: () => (playerEl.getSecurityStatus() || "unsigned") as ViewerSecurityStatus,
    destroy: () => playerEl.destroy(),
  };

  playerEl.addEventListener("oim:loaded", ((e: CustomEvent) => {
    const meta = e.detail?.metadata ?? playerEl.getMetadata();
    const security = (e.detail?.security ?? playerEl.getSecurityStatus() ?? "unsigned") as ViewerSecurityStatus;
    options?.onLoaded?.(meta, security, instance);
  }) as EventListener);

  playerEl.addEventListener("oim:langchange", ((e: CustomEvent) => {
    if (e.detail?.lang) {
      options?.onLangChange?.(String(e.detail.lang).toLowerCase());
    }
  }) as EventListener);

  playerEl.addEventListener("error", ((e: CustomEvent) => {
    const msg = String(e.detail?.message ?? e.detail ?? "");
    let security: ViewerSecurityStatus = "corrupt";
    if (msg.startsWith("OIM_ALTERED")) {
      security = msg.includes("image_mismatch") ? "image_mismatch" : "invalid_signature";
    } else if (msg.includes("no_metadata")) {
      security = "no_metadata";
    }
    options?.onError?.(e.detail, security);
  }) as EventListener);

  return instance;
}
