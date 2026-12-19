/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import {
  SUPPORTED_LANGS,
  type LangCode,
  type LetteringConfig,
  type OimPluginCommitMessage,
  type OimPluginLoadMessage,
  type OimStudioBridgeAPI,
  type TexturePresetId,
} from '../types/oim';
import type { SvgGlobalAttributes, SvgLayerNode } from './svgDocumentModel';
import type { EditablePathCommand } from './pathEditor';
import type { NewDocumentOptions, ResizeCanvasOptions } from './canvasPresets';
import { sanitizeSvgForOimPlayer } from './svgPipeline';

export type BridgeMethodName =
  | 'getDocument'
  | 'newDocument'
  | 'resizeCanvas'
  | 'setGlobalAttributes'
  | 'addLayer'
  | 'patchLayer'
  | 'updatePathNodes'
  | 'setPivot'
  | 'deleteLayer'
  | 'loadSvg'
  | 'setVectorText'
  | 'applyTexture'
  | 'normalizeCanonical'
  | 'renderSnapshotPng'
  | 'exportCleanSvg'
  // Backward-compatible aliases
  | 'getState'
  | 'generateLettering'
  | 'normalizeViewBox'
  | 'audit'
  | 'rasterizePng'
  | 'exportOimPayload';

export interface BridgeCommandRequest {
  type: 'OIM_SVG_STUDIO_CMD' | 'OIM_SVG_FORGE_CMD';
  requestId?: string;
  method: BridgeMethodName;
  params?: Record<string, unknown>;
}

export interface BridgeCommandResponse {
  type: 'OIM_SVG_STUDIO_RES' | 'OIM_SVG_FORGE_RES';
  requestId?: string;
  ok: boolean;
  data?: unknown;
  error?: string;
}

export async function executeBridgeCommand(
  cmd: Omit<BridgeCommandRequest, 'type'> & { type?: BridgeCommandRequest['type'] },
  api: OimStudioBridgeAPI
): Promise<BridgeCommandResponse> {
  const resType = cmd.type === 'OIM_SVG_FORGE_CMD' ? 'OIM_SVG_FORGE_RES' : 'OIM_SVG_STUDIO_RES';
  try {
    const params = cmd.params ?? {};
    let data: unknown;
    switch (cmd.method) {
      case 'getDocument':
        data = await api.getDocument();
        break;
      case 'newDocument':
        data = await api.newDocument(params as NewDocumentOptions);
        break;
      case 'resizeCanvas':
        if (typeof params.width !== 'number' || typeof params.height !== 'number') {
          throw new Error('params.width y params.height (números) son obligatorios para resizeCanvas.');
        }
        data = await api.resizeCanvas(params as unknown as ResizeCanvasOptions);
        break;
      case 'setGlobalAttributes':
        data = await api.setGlobalAttributes(params as Partial<SvgGlobalAttributes>);
        break;
      case 'addLayer':
        if (typeof params.kind !== 'string') {
          throw new Error('params.kind es obligatorio para addLayer (path | rect | circle | ellipse | line | polygon | group).');
        }
        data = await api.addLayer(params as Partial<SvgLayerNode> & { kind: SvgLayerNode['kind'] });
        break;
      case 'patchLayer':
        if (typeof params.id !== 'string') {
          throw new Error('params.id (string) es obligatorio para patchLayer.');
        }
        data = await api.patchLayer(params.id, (params.patch as Partial<SvgLayerNode>) ?? params);
        break;
      case 'updatePathNodes':
        if (typeof params.id !== 'string' || !Array.isArray(params.commands)) {
          throw new Error('params.id y params.commands[] son obligatorios para updatePathNodes.');
        }
        data = await api.updatePathNodes(params.id, params.commands as EditablePathCommand[]);
        break;
      case 'setPivot':
        if (typeof params.id !== 'string' || typeof params.cx !== 'number' || typeof params.cy !== 'number') {
          throw new Error('params.id, params.cx y params.cy son obligatorios para setPivot.');
        }
        data = await api.setPivot(params.id, params.cx, params.cy);
        break;
      case 'deleteLayer':
        if (typeof params.id !== 'string') {
          throw new Error('params.id (string) es obligatorio para deleteLayer.');
        }
        data = await api.deleteLayer(params.id);
        break;
      case 'loadSvg':
        if (typeof params.xml !== 'string') {
          throw new Error('params.xml (string) es obligatorio para loadSvg.');
        }
        data = await api.loadSvg(params.xml);
        break;
      case 'setVectorText':
        data = await api.setVectorText(
          typeof params.id === 'string' ? params.id : 'lettering',
          (params.textByLang as Partial<Record<LangCode, string>>) ?? { es: 'OIM' },
          params.style as Partial<LetteringConfig> | undefined
        );
        break;
      case 'applyTexture':
        if (typeof params.layerId === 'string' && typeof params.preset === 'string') {
          data = await api.applyTexture(params.layerId, params.preset as TexturePresetId);
        } else {
          data = await api.applyTexture(params);
        }
        break;
      case 'normalizeCanonical':
        data = await api.normalizeCanonical(typeof params.padding === 'number' ? params.padding : 16);
        break;
      case 'renderSnapshotPng':
        data = await api.renderSnapshotPng(
          typeof params.scale === 'number' ? params.scale : 2,
          params.background === 'dark' || params.background === 'light' ? params.background : 'checkerboard'
        );
        break;
      case 'exportCleanSvg':
        data = await api.exportCleanSvg();
        break;
      case 'getState':
        data = await api.getState();
        break;
      case 'generateLettering':
        data = await api.generateLettering(params);
        break;
      case 'normalizeViewBox':
        data = await api.normalizeViewBox(typeof params.padding === 'number' ? params.padding : 16);
        break;
      case 'audit':
        data = await api.audit();
        break;
      case 'rasterizePng':
        data = await api.rasterizePng(
          typeof params.width === 'number' ? params.width : 800,
          typeof params.height === 'number' ? params.height : 420,
          params.background === 'dark' || params.background === 'light'
            ? params.background
            : 'checkerboard'
        );
        break;
      case 'exportOimPayload':
        data = await api.exportOimPayload();
        break;
      default:
        throw new Error(`Método de puente no soportado: ${String(cmd.method)}`);
    }

    return {
      type: resType,
      requestId: cmd.requestId,
      ok: true,
      data,
    };
  } catch (err) {
    return {
      type: resType,
      requestId: cmd.requestId,
      ok: false,
      error: err instanceof Error ? err.message : 'Error ejecutando comando en puente OIM.',
    };
  }
}

const VALID_LANG_SET = new Set<string>(SUPPORTED_LANGS.map((l) => l.code));

export function isAllowedPostMessageOrigin(
  origin: string,
  allowedOrigins: string[],
  sameOrigin?: string
): boolean {
  if (!origin || origin === 'null' || origin === '*') return false;
  const currentOrigin =
    sameOrigin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  if (currentOrigin && origin === currentOrigin) {
    return true;
  }
  return allowedOrigins.some((allowed) => {
    const trimmed = allowed.trim();
    return Boolean(trimmed) && trimmed !== '*' && trimmed === origin;
  });
}

/**
 * Resolve the exact trusted parent origin for postMessage without ever returning '*'.
 * Uses exact URL origin matching (never startsWith) to prevent prefix-spoofing subdomains.
 */
export function resolveTrustedHostOrigin(options: {
  loadedOrigin?: string | null;
  referrer?: string;
  allowedOrigins: string[];
  sameOrigin?: string;
}): string | null {
  const { loadedOrigin, referrer, allowedOrigins, sameOrigin } = options;

  if (loadedOrigin && isAllowedPostMessageOrigin(loadedOrigin, allowedOrigins, sameOrigin)) {
    return loadedOrigin;
  }

  if (referrer) {
    try {
      const refOrigin = new URL(referrer).origin;
      if (isAllowedPostMessageOrigin(refOrigin, allowedOrigins, sameOrigin)) {
        return refOrigin;
      }
    } catch {
      // Malformed referrer ignored safely
    }
  }

  return null;
}

function parseLangStringMap(value: unknown): Partial<Record<LangCode, string>> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Partial<Record<LangCode, string>> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (VALID_LANG_SET.has(k) && typeof v === 'string' && v.trim()) {
      result[k as LangCode] = v;
    }
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Validate and normalize an incoming OIM_SVG_LOAD message from the host editor.
 */
export function parseOimSvgLoadMessage(data: unknown): OimPluginLoadMessage | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  if (rec.type !== 'OIM_SVG_LOAD' || typeof rec.svg !== 'string' || !rec.svg.trim()) {
    return null;
  }

  const layerId =
    typeof rec.layerId === 'string' && rec.layerId.trim() ? rec.layerId.trim() : undefined;
  const svgByLang = parseLangStringMap(rec.svgByLang);
  const alt = parseLangStringMap(rec.alt);

  return {
    type: 'OIM_SVG_LOAD',
    layerId,
    svg: rec.svg,
    svgByLang,
    isOutline: typeof rec.isOutline === 'boolean' ? rec.isOutline : undefined,
    alt,
    decorative: typeof rec.decorative === 'boolean' ? rec.decorative : undefined,
  };
}

/**
 * Build an OIM_SVG_COMMIT message preserving the originating layerId and emitting
 * an OIM-player-compatible SVG copy by default (omitting unsupported effects).
 */
export function buildOimSvgCommitMessage(input: {
  layerId?: string;
  svg: string;
  svgByLang?: Partial<Record<LangCode, string>>;
  viewBox: { width: number; height: number };
  isOutline: boolean;
  bytesRaw: number;
  bytesDeflateB64: number;
  alt?: Partial<Record<LangCode, string>>;
  decorative: boolean;
  playerCompatible?: boolean;
}): OimPluginCommitMessage {
  const usePlayerCompat = input.playerCompatible !== false;
  const mainResult = usePlayerCompat
    ? sanitizeSvgForOimPlayer(input.svg)
    : { xml: input.svg, removed: [] };

  const removedSet = new Set<string>(mainResult.removed);
  let nextByLang: Partial<Record<LangCode, string>> | undefined;
  if (input.svgByLang && Object.keys(input.svgByLang).length > 1) {
    const map: Partial<Record<LangCode, string>> = {};
    for (const [lang, xml] of Object.entries(input.svgByLang) as [LangCode, string | undefined][]) {
      if (!xml) continue;
      if (usePlayerCompat) {
        const res = sanitizeSvgForOimPlayer(xml);
        map[lang] = res.xml;
        for (const r of res.removed) removedSet.add(r);
      } else {
        map[lang] = xml;
      }
    }
    if (Object.keys(map).length > 1) {
      nextByLang = map;
    }
  }

  const trimmedLayerId = input.layerId?.trim() || undefined;
  const removedList = [...removedSet];

  return {
    type: 'OIM_SVG_COMMIT',
    ...(trimmedLayerId ? { layerId: trimmedLayerId } : {}),
    svg: mainResult.xml,
    svgByLang: nextByLang,
    viewBox: {
      width: Math.round(input.viewBox.width),
      height: Math.round(input.viewBox.height),
    },
    meta: {
      isOutline: input.isOutline,
      hasFilters: /<filter\b/i.test(mainResult.xml),
      ...(removedList.length > 0 ? { playerUnsupportedRemoved: removedList } : {}),
      bytesRaw: input.bytesRaw,
      bytesDeflateB64: input.bytesDeflateB64,
      alt: input.decorative ? undefined : input.alt,
      decorative: input.decorative,
    },
  };
}

export const EXTERNAL_BRIDGE_SCHEMA = {
  globalObjects: ['window.OIM_SVG_STUDIO', 'window.OIM_SVG_FORGE (alias)'],
  atomicMethods: [
    'getDocument()',
    'newDocument({ width?, height?, preset?, startMode?, id?, responsiveMode? })',
    'resizeCanvas({ width, height, mode?: "crop"|"scale", anchor?: "nw".."se" })',
    'setGlobalAttributes(attrs)',
    'addLayer(spec)',
    'patchLayer(id, patch)',
    'updatePathNodes(id, commands)',
    'setPivot(id, cx, cy)',
    'deleteLayer(id)',
    'loadSvg(xml)',
    'setVectorText(id, textByLang, style)',
    'applyTexture(layerId, preset)',
    'normalizeCanonical(padding?)',
    'renderSnapshotPng(scale?)',
    'exportCleanSvg()',
  ],
  pluginProtocol: {
    readyEvent: { type: 'OIM_SVG_PLUGIN_READY', version: '2.0.0' },
    loadEvent: {
      type: 'OIM_SVG_LOAD',
      layerId: 'svg-layer-123',
      svg: '<svg ...>',
      svgByLang: { en: '<svg ...>' },
      isOutline: false,
      alt: { es: '...' },
      decorative: false,
    },
    commitEvent: {
      type: 'OIM_SVG_COMMIT',
      layerId: 'svg-layer-123',
      svg: '<svg ...>',
      svgByLang: { en: '<svg ...>' },
      viewBox: { width: 512, height: 140 },
      meta: {
        isOutline: false,
        hasFilters: false,
        playerUnsupportedRemoved: [],
        bytesRaw: 4200,
        bytesDeflateB64: 1800,
        alt: { es: '...' },
        decorative: false,
      },
    },
  },
  security: {
    originValidation:
      'Strict exact-match event.origin allowlist (never targetOrigin "*"; exact URL origin matching for document.referrer and host origins such as https://studio.oim.media)',
    svgPipeline:
      'All incoming SVG strings pass through Anti-DoS XML guard + DOMPurify + prefixIds + AST optimizer; OIM_SVG_COMMIT returns the player-compatible SVG copy by default',
  },
};
