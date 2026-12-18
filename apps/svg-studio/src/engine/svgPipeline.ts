/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import DOMPurify from 'dompurify';
import type {
  AuditIssue,
  AuditReport,
  CompressionMetrics,
  GpuCostReport,
  LangCode,
  NeutralizedItem,
  OimBatchDesignPayload,
  OimExportMetadata,
  OimShapePayload,
  PipelineOptions,
  PipelineResult,
} from '../types/oim';

export const DEFAULT_PIPELINE_OPTIONS: PipelineOptions = {
  maxBytes: 512 * 1024, // 512 KB
  decimalPrecision: 1,
  responsiveViewBox: true,
  enablePrefixIds: true,
};

const ALLOWED_XMLNS = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
  'http://www.w3.org/XML/1998/namespace',
  'http://www.w3.org/2000/xmlns/',
]);

const FORBID_TAGS = [
  'script',
  'style',
  'foreignObject',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'audio',
  'video',
  'animate',
  'set',
  'image',
  'feImage',
  'feimage',
  'link',
  'meta',
  'base',
];

const FORBID_ATTR = [
  'style',
  'onload',
  'onerror',
  'onclick',
  'onmouseover',
  'onfocus',
  'onbegin',
  'onend',
  'onmouseout',
  'onmouseenter',
  'onmouseleave',
  'onanimationstart',
  'onanimationend',
];

const SAFE_INTERNAL_FRAGMENT_RE = /^#[a-zA-Z0-9_-]+$/;
const STUDIO_TEXTURE_ID_RE = /^(?:oim-[0-9a-f]{4}-)?oim-(?:tex|pat)-[a-zA-Z0-9_-]+$/i;

const DEFS_CANONICAL_TAG_MAP: Record<string, string> = {
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  path: 'path',
  rect: 'rect',
  circle: 'circle',
  ellipse: 'ellipse',
  line: 'line',
  polygon: 'polygon',
  polyline: 'polyline',
  g: 'g',
};

const STUDIO_TEXTURE_CONTAINER_TAGS: Record<string, string> = {
  filter: 'filter',
  pattern: 'pattern',
};

const STUDIO_FILTER_PRIMITIVE_MAP: Record<string, string> = {
  feturbulence: 'feTurbulence',
  fecolormatrix: 'feColorMatrix',
  fecomposite: 'feComposite',
  feblend: 'feBlend',
  fediffuselighting: 'feDiffuseLighting',
  fedistantlight: 'feDistantLight',
  fedisplacementmap: 'feDisplacementMap',
  fegaussianblur: 'feGaussianBlur',
  fespecularlighting: 'feSpecularLighting',
  fepointlight: 'fePointLight',
  fedropshadow: 'feDropShadow',
  feoffset: 'feOffset',
  feflood: 'feFlood',
  femerge: 'feMerge',
  femergenode: 'feMergeNode',
};

const DEFS_ALLOWED_ATTRS = new Set([
  'id',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'fr',
  'dx',
  'dy',
  'width',
  'height',
  'points',
  'transform',
  'gradientunits',
  'gradienttransform',
  'spreadmethod',
  'offset',
  'stop-color',
  'stop-opacity',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'color',
  'color-interpolation',
  'color-interpolation-filters',
  'vector-effect',
  'paint-order',
  'shape-rendering',
  'href',
  'xlink:href',
  // Safe procedural filter/pattern attributes (used only for studio oim-tex-*/oim-pat-*)
  'filterunits',
  'primitiveunits',
  'patternunits',
  'patterncontentunits',
  'patterntransform',
  'type',
  'basefrequency',
  'numoctaves',
  'seed',
  'stitchtiles',
  'result',
  'in',
  'in2',
  'values',
  'operator',
  'k1',
  'k2',
  'k3',
  'k4',
  'mode',
  'stddeviation',
  'scale',
  'xchannelselector',
  'ychannelselector',
  'lighting-color',
  'surfacescale',
  'specularconstant',
  'specularexponent',
  'azimuth',
  'elevation',
  'z',
  'flood-color',
  'flood-opacity',
  'data-oim-pivot',
  'data-oim-glyph',
  'data-oim-role',
  'data-oim-layer-name',
  'data-oim-locked',
  'data-oim-extrusion',
  'data-oim-mode',
  'data-oim-texture-overlay',
  'data-oim-filter-wrap',
]);

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeXmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function hasExternalUrlReference(val: string): boolean {
  const matches = val.matchAll(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi);
  for (const m of matches) {
    const ref = (m[2] ?? '').trim();
    if (!SAFE_INTERNAL_FRAGMENT_RE.test(ref)) {
      return true;
    }
  }
  return false;
}

function stripExternalUrlReferences(val: string): string {
  return val.replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (full, _q: string, rawRef: string) => {
    const ref = (rawRef ?? '').trim();
    return SAFE_INTERNAL_FRAGMENT_RE.test(ref) ? full : '';
  });
}

interface ParsedXmlNode {
  tag: string;
  attrs: Array<[string, string]>;
  children: ParsedXmlNode[];
}

function parseDefsXmlNodes(xml: string): ParsedXmlNode[] {
  const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9:_-]+)\s*>|<([a-zA-Z0-9:_-]+)([^>]*?)(\/?)>/g;
  const root: ParsedXmlNode = { tag: '__root__', attrs: [], children: [] };
  const stack: ParsedXmlNode[] = [root];
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(xml)) !== null) {
    const full = match[0];
    if (full.startsWith('<!--')) continue;

    if (match[1]) {
      const closeTag = match[1].toLowerCase();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag.toLowerCase() === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const tag = match[2];
    const rawAttrs = match[3] || '';
    const selfClosing = match[4] === '/';
    const attrs: Array<[string, string]> = [];
    const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(rawAttrs)) !== null) {
      const name = am[1];
      const val = unescapeXmlAttr(am[2] ?? am[3] ?? am[4] ?? '');
      attrs.push([name, val]);
    }

    const node: ParsedXmlNode = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }

  return root.children;
}

function sanitizeDefsAttrs(
  attrs: Array<[string, string]>,
  neutralized: NeutralizedItem[]
): string[] {
  const out: string[] = [];
  for (const [rawName, rawValue] of attrs) {
    const lower = rawName.toLowerCase();
    if (lower.startsWith('on')) {
      neutralized.push({
        stage: 'dompurify',
        kind: 'attribute',
        detail: `Atributo de evento ${rawName} eliminado en <defs>`,
      });
      continue;
    }
    if (lower === 'style') {
      neutralized.push({
        stage: 'dompurify',
        kind: 'attribute',
        detail: 'Atributo style eliminado en <defs>',
      });
      continue;
    }
    if (!DEFS_ALLOWED_ATTRS.has(lower)) {
      continue;
    }
    if (lower === 'href' || lower === 'xlink:href') {
      if (!SAFE_INTERNAL_FRAGMENT_RE.test(rawValue.trim())) {
        neutralized.push({
          stage: 'dompurify',
          kind: 'url',
          detail: `${rawName} externo o inseguro bloqueado en <defs>`,
        });
        continue;
      }
      out.push(`${rawName}="${escapeXmlAttr(rawValue.trim())}"`);
      continue;
    }
    if (hasExternalUrlReference(rawValue)) {
      neutralized.push({
        stage: 'dompurify',
        kind: 'url',
        detail: `Referencia url(...) externa bloqueada en ${rawName} (<defs>)`,
      });
      const cleaned = stripExternalUrlReferences(rawValue).trim();
      if (!cleaned) continue;
      out.push(`${rawName}="${escapeXmlAttr(cleaned)}"`);
      continue;
    }
    if (/\b(?:javascript:|vbscript:|expression\s*\()/i.test(rawValue)) {
      neutralized.push({
        stage: 'dompurify',
        kind: 'url',
        detail: `Valor inseguro bloqueado en ${rawName} (<defs>)`,
      });
      continue;
    }
    out.push(`${rawName}="${escapeXmlAttr(rawValue)}"`);
  }
  return out;
}

function serializeAllowedDefsNode(
  node: ParsedXmlNode,
  context: 'root' | 'gradient' | 'filter' | 'pattern' | 'group',
  neutralized: NeutralizedItem[]
): string {
  const lower = node.tag.toLowerCase();

  if (context === 'filter') {
    const primTag = STUDIO_FILTER_PRIMITIVE_MAP[lower];
    if (!primTag) {
      neutralized.push({
        stage: 'dompurify',
        kind: 'tag',
        detail: `Elemento <${node.tag}> no permitido dentro de <filter> (<defs>)`,
      });
      return '';
    }
    const attrs = sanitizeDefsAttrs(node.attrs, neutralized);
    const children = node.children
      .map((ch) => serializeAllowedDefsNode(ch, 'filter', neutralized))
      .filter(Boolean)
      .join('');
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return children ? `<${primTag}${attrStr}>${children}</${primTag}>` : `<${primTag}${attrStr}/>`;
  }

  if (context === 'gradient') {
    if (lower !== 'stop') {
      neutralized.push({
        stage: 'dompurify',
        kind: 'tag',
        detail: `Elemento <${node.tag}> no permitido dentro de gradiente (<defs>)`,
      });
      return '';
    }
    const attrs = sanitizeDefsAttrs(node.attrs, neutralized);
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return `<stop${attrStr}/>`;
  }

  // Root of <defs> can hold studio procedural textures (oim-tex-* / oim-pat-*) with strictly allowlisted children
  if (context === 'root' && STUDIO_TEXTURE_CONTAINER_TAGS[lower]) {
    const idVal = node.attrs.find(([n]) => n.toLowerCase() === 'id')?.[1]?.trim() ?? '';
    if (!STUDIO_TEXTURE_ID_RE.test(idVal)) {
      neutralized.push({
        stage: 'dompurify',
        kind: 'tag',
        detail: `<${node.tag}${idVal ? ` id="${idVal}"` : ''}> descartado por allowlist de <defs>`,
      });
      return '';
    }
    const canonTag = STUDIO_TEXTURE_CONTAINER_TAGS[lower];
    const attrs = sanitizeDefsAttrs(node.attrs, neutralized);
    const childCtx = lower === 'filter' ? 'filter' : 'pattern';
    const children = node.children
      .map((ch) => serializeAllowedDefsNode(ch, childCtx, neutralized))
      .filter(Boolean)
      .join('');
    if (!children) return '';
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    return `<${canonTag}${attrStr}>${children}</${canonTag}>`;
  }

  const canon = DEFS_CANONICAL_TAG_MAP[lower];
  if (!canon) {
    neutralized.push({
      stage: 'dompurify',
      kind: 'tag',
      detail: `<${node.tag}> eliminado por allowlist de <defs>`,
    });
    return '';
  }

  // Inside <pattern> or <g>, disallow nested gradients
  if ((context === 'pattern' || context === 'group') && (lower === 'lineargradient' || lower === 'radialgradient' || lower === 'stop')) {
    return '';
  }

  const attrs = sanitizeDefsAttrs(node.attrs, neutralized);
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';

  if (lower === 'lineargradient' || lower === 'radialgradient') {
    const children = node.children
      .map((ch) => serializeAllowedDefsNode(ch, 'gradient', neutralized))
      .filter(Boolean)
      .join('');
    return `<${canon}${attrStr}>${children}</${canon}>`;
  }

  if (lower === 'g') {
    const children = node.children
      .map((ch) => serializeAllowedDefsNode(ch, 'group', neutralized))
      .filter(Boolean)
      .join('');
    return children ? `<g${attrStr}>${children}</g>` : '';
  }

  // Simple shapes & <stop>
  return `<${canon}${attrStr}/>`;
}

/**
 * Rebuild <defs> inner XML strictly from an explicit allowlist:
 * - Gradients (<linearGradient>, <radialGradient>, <stop>)
 * - Simple shapes (<path>, <rect>, <circle>, <ellipse>, <line>, <polygon>, <polyline>, <g>)
 * - Studio procedural textures (oim-tex-* / oim-pat-* only, with safe primitives and zero <feImage>)
 * Strips <script>, <style>, <foreignObject>, <image>, on*, style attributes, and external URLs.
 */
export function sanitizeDefsInnerWithAllowlist(rawDefsInner: string): {
  defsInner: string;
  neutralized: NeutralizedItem[];
} {
  const neutralized: NeutralizedItem[] = [];
  if (!rawDefsInner || !rawDefsInner.trim()) {
    return { defsInner: '', neutralized };
  }
  const nodes = parseDefsXmlNodes(rawDefsInner);
  const rebuilt = nodes
    .map((node) => serializeAllowedDefsNode(node, 'root', neutralized))
    .filter(Boolean)
    .join('');
  return { defsInner: rebuilt, neutralized };
}

/**
 * Rebuild every <defs>...</defs> block inside a full SVG document using the strict allowlist.
 */
export function rebuildSvgDefsAllowlist(svgXml: string): {
  xml: string;
  neutralized: NeutralizedItem[];
} {
  const allNeutralized: NeutralizedItem[] = [];
  const xml = svgXml.replace(/<defs\b[^>]*>([\s\S]*?)<\/defs>/gi, (_full, inner: string) => {
    const { defsInner, neutralized } = sanitizeDefsInnerWithAllowlist(inner);
    allNeutralized.push(...neutralized);
    return defsInner ? `<defs>${defsInner}</defs>` : '';
  });
  return { xml, neutralized: allNeutralized };
}

export function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

/**
 * Deterministic short hash for prefixIds (e.g., "oim-a7f3-")
 */
export function computeDeterministicPrefix(seed: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const hex = (h >>> 0).toString(16).padStart(8, '0').slice(0, 4);
  return `oim-${hex}-`;
}

/**
 * Stage 1: XML Anti-DoS & XXE / Billion Laughs Guard
 */
export function validateXmlSecurity(
  rawXml: string,
  maxBytes: number = DEFAULT_PIPELINE_OPTIONS.maxBytes
): { ok: boolean; blockedReason?: string; neutralized: NeutralizedItem[] } {
  const neutralized: NeutralizedItem[] = [];
  const bytes = utf8ByteLength(rawXml);

  if (!rawXml || !rawXml.trim()) {
    return { ok: false, blockedReason: 'El payload SVG está vacío.', neutralized };
  }

  if (bytes > maxBytes) {
    return {
      ok: false,
      blockedReason: `Payload rechazado por Guardia Anti-DoS: ${(bytes / 1024).toFixed(1)} KB supera el límite de ${(maxBytes / 1024).toFixed(0)} KB.`,
      neutralized: [
        {
          stage: 'xml_guard',
          kind: 'directive',
          detail: `Tamaño excedido (${bytes} bytes > ${maxBytes} bytes)`,
        },
      ],
    };
  }

  if (/<!\s*DOCTYPE\b/i.test(rawXml)) {
    return {
      ok: false,
      blockedReason: 'Bloqueado por Guardia XML: se detectó <!DOCTYPE (prevención XXE / Billion Laughs).',
      neutralized: [{ stage: 'xml_guard', kind: 'directive', detail: '<!DOCTYPE bloqueado' }],
    };
  }

  if (/<!\s*ENTITY\b/i.test(rawXml)) {
    return {
      ok: false,
      blockedReason: 'Bloqueado por Guardia XML: se detectó <!ENTITY (prevención Billion Laughs).',
      neutralized: [{ stage: 'xml_guard', kind: 'directive', detail: '<!ENTITY bloqueado' }],
    };
  }

  if (/<\?\s*xml-stylesheet\b/i.test(rawXml)) {
    return {
      ok: false,
      blockedReason: 'Bloqueado por Guardia XML: se detectó directiva <?xml-stylesheet.',
      neutralized: [{ stage: 'xml_guard', kind: 'directive', detail: '<?xml-stylesheet bloqueado' }],
    };
  }

  const xmlnsMatches = rawXml.matchAll(/\bxmlns(?::([a-zA-Z0-9_-]+))?\s*=\s*["']([^"']+)["']/g);
  for (const match of xmlnsMatches) {
    const prefix = match[1] ?? '';
    const uri = match[2].trim();
    const isBenignEditorNs =
      prefix === 'inkscape' ||
      prefix === 'sodipodi' ||
      prefix === 'dc' ||
      prefix === 'cc' ||
      prefix === 'rdf';
    if (!ALLOWED_XMLNS.has(uri) && !isBenignEditorNs) {
      return {
        ok: false,
        blockedReason: `Bloqueado por Guardia XML: namespace desconocido "${uri}"${prefix ? ` (xmlns:${prefix})` : ''}.`,
        neutralized: [
          {
            stage: 'xml_guard',
            kind: 'directive',
            detail: `Namespace desconocido bloqueado: ${uri}`,
          },
        ],
      };
    }
  }

  return { ok: true, neutralized };
}

export function isUnsafeHrefValue(value: string): boolean {
  const normalized = value.trim().toLowerCase().replace(/[\u0000-\u001F\s]+/g, '');
  if (!normalized) return false;
  if (normalized.startsWith('#')) return false;
  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html') ||
    normalized.startsWith('http://') ||
    normalized.startsWith('https://') ||
    normalized.startsWith('//')
  ) {
    return true;
  }
  return true;
}

/**
 * Pure regex/string sanitizer fallback for Node.js unit tests where browser DOMPurify window is absent
 */
export function sanitizeSvgPureFallback(rawXml: string): {
  sanitized: string;
  neutralized: NeutralizedItem[];
} {
  const neutralized: NeutralizedItem[] = [];
  let out = rawXml;

  for (const tag of FORBID_TAGS) {
    const pairedRe = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    const selfRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    if (pairedRe.test(out)) {
      neutralized.push({ stage: 'dompurify', kind: 'tag', detail: `<${tag}> eliminado` });
      out = out.replace(pairedRe, '');
    }
    if (selfRe.test(out)) {
      neutralized.push({ stage: 'dompurify', kind: 'tag', detail: `<${tag}> eliminado` });
      out = out.replace(selfRe, '');
    }
  }

  out = out.replace(/\s+(on[a-z]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (_m, attr: string) => {
    neutralized.push({ stage: 'dompurify', kind: 'attribute', detail: `Atributo evento ${attr} eliminado` });
    return '';
  });

  out = out.replace(/\s+style\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, () => {
    neutralized.push({ stage: 'dompurify', kind: 'attribute', detail: 'Atributo style eliminado' });
    return '';
  });

  out = out.replace(
    /\s+(xlink:href|href|src)\s*=\s*["']([^"']*)["']/gi,
    (full, attr: string, val: string) => {
      if (isUnsafeHrefValue(val)) {
        neutralized.push({
          stage: 'dompurify',
          kind: 'url',
          detail: `${attr}="${val.slice(0, 48)}" bloqueado (solo referencias internas #id)`,
        });
        return '';
      }
      return full;
    }
  );

  out = out.replace(
    /\s+([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*["']([^"']*url\([^"']*)["']/gi,
    (full, attr: string, val: string) => {
      if (hasExternalUrlReference(val)) {
        neutralized.push({
          stage: 'dompurify',
          kind: 'url',
          detail: `URL externa en ${attr} bloqueada (solo referencias internas #id)`,
        });
        const cleaned = stripExternalUrlReferences(val).trim();
        return cleaned ? ` ${attr}="${cleaned}"` : '';
      }
      return full;
    }
  );

  if (/backdrop-filter\s*:\s*url\(/i.test(out)) {
    neutralized.push({
      stage: 'dompurify',
      kind: 'attribute',
      detail: 'backdrop-filter: url(...) eliminado (prohibido en OIM/WebKit)',
    });
    out = out.replace(/backdrop-filter\s*:\s*url\([^)]*\)\s*;?/gi, '');
  }

  return { sanitized: out, neutralized };
}

/**
 * Stage 2: Strict XSS Sanitization with DOMPurify + custom hooks
 */
export function sanitizeSvgWithDomPurify(rawXml: string): {
  sanitized: string;
  neutralized: NeutralizedItem[];
} {
  if (typeof window === 'undefined' || typeof DOMPurify.sanitize !== 'function') {
    return sanitizeSvgPureFallback(rawXml);
  }

  const neutralized: NeutralizedItem[] = [];
  const seenNeutralized = new Set<string>();

  const record = (kind: NeutralizedItem['kind'], detail: string) => {
    const key = `${kind}:${detail}`;
    if (!seenNeutralized.has(key)) {
      seenNeutralized.add(key);
      neutralized.push({ stage: 'dompurify', kind, detail });
    }
  };

  for (const tag of FORBID_TAGS) {
    const re = new RegExp(`<${tag}\\b`, 'i');
    if (re.test(rawXml)) {
      record('tag', `Etiqueta prohibida <${tag}> neutralizada`);
    }
  }
  for (const attr of FORBID_ATTR) {
    const re = new RegExp(`\\b${attr}\\s*=`, 'i');
    if (re.test(rawXml)) {
      record('attribute', `Handler de evento ${attr} neutralizado`);
    }
  }

  const hookAttr = (node: Element, data: { attrName: string; attrValue: string; keepAttr: boolean }) => {
    const name = (data.attrName || '').toLowerCase();
    const val = data.attrValue || '';

    if (name.startsWith('on')) {
      data.keepAttr = false;
      record('attribute', `Handler de evento ${name} neutralizado`);
      return;
    }

    if (name === 'style') {
      data.keepAttr = false;
      record('attribute', 'Atributo style eliminado por política de seguridad');
      return;
    }

    if (name === 'href' || name === 'xlink:href' || name === 'src') {
      if (isUnsafeHrefValue(val)) {
        data.keepAttr = false;
        record('url', `URL externa o peligrosa bloqueada en ${name}="${val.slice(0, 56)}"`);
        return;
      }
    }

    if (hasExternalUrlReference(val)) {
      const cleaned = stripExternalUrlReferences(val).trim();
      record('url', `Referencia url(...) externa bloqueada en ${name}`);
      if (!cleaned) {
        data.keepAttr = false;
        return;
      }
      data.attrValue = cleaned;
    }

    if (node.tagName?.toLowerCase() === 'feimage' && (name === 'href' || name === 'xlink:href')) {
      if (isUnsafeHrefValue(val)) {
        data.keepAttr = false;
        record('url', `<feImage> con URL externa bloqueado (${val.slice(0, 48)})`);
      }
    }
  };

  DOMPurify.addHook('uponSanitizeAttribute', hookAttr);
  let sanitized = '';
  try {
    sanitized = DOMPurify.sanitize(rawXml, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS,
      FORBID_ATTR,
      ADD_TAGS: ['use', 'feDropShadow', 'title', 'desc'],
      ADD_ATTR: [
        'href',
        'xlink:href',
        'preserveAspectRatio',
        'shape-rendering',
        'color-rendering',
        'color-interpolation',
        'color-interpolation-filters',
        'vector-effect',
        'paint-order',
        'role',
        'aria-hidden',
        'xmlns',
        'xmlns:xlink',
        'data-oim-pivot',
        'data-oim-glyph',
        'data-oim-role',
        'data-oim-layer-name',
        'data-oim-locked',
        'data-oim-extrusion',
        'data-oim-mode',
        'data-oim-texture-overlay',
        'data-oim-filter-wrap',
      ],
      KEEP_CONTENT: false,
    });
  } finally {
    DOMPurify.removeHook('uponSanitizeAttribute');
  }

  if (/backdrop-filter\s*:\s*url\(/i.test(sanitized)) {
    sanitized = sanitized.replace(/backdrop-filter\s*:\s*url\([^)]*\)\s*;?/gi, '');
    record('attribute', 'backdrop-filter: url(#...) eliminado de <style>');
  }

  return { sanitized, neutralized };
}

/**
 * Stage 3: Deterministic ID Namespacing (prefixIds)
 */
export function prefixSvgIds(
  xml: string,
  prefix: string
): { xml: string; renamedCount: number; prefix: string } {
  const idSet = new Set<string>();
  const idAttrRe = /\bid\s*=\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = idAttrRe.exec(xml)) !== null) {
    const id = match[1].trim();
    if (id) idSet.add(id);
  }

  if (idSet.size === 0) {
    return { xml, renamedCount: 0, prefix };
  }

  const idMap = new Map<string, string>();
  for (const id of idSet) {
    const cleanBase = id.replace(/^oim-[0-9a-f]{4}-/i, '');
    idMap.set(id, `${prefix}${cleanBase}`);
  }

  let out = xml;

  out = out.replace(/\bid\s*=\s*(["'])([^"']+)\1/g, (full, quote: string, id: string) => {
    const mapped = idMap.get(id.trim());
    return mapped ? `id=${quote}${mapped}${quote}` : full;
  });

  out = out.replace(/url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)/g, (full, _q: string, ref: string) => {
    const mapped = idMap.get(ref.trim());
    return mapped ? `url(#${mapped})` : full;
  });

  out = out.replace(
    /\b(xlink:href|href)\s*=\s*(["'])#([^"']+)\2/g,
    (full, attr: string, quote: string, ref: string) => {
      const mapped = idMap.get(ref.trim());
      return mapped ? `${attr}=${quote}#${mapped}${quote}` : full;
    }
  );

  out = out.replace(
    /\b(aria-labelledby|aria-describedby)\s*=\s*(["'])([^"']+)\2/g,
    (_full, attr: string, quote: string, refs: string) => {
      const updated = refs
        .split(/\s+/)
        .map((r) => idMap.get(r) ?? r)
        .join(' ');
      return `${attr}=${quote}${updated}${quote}`;
    }
  );

  return { xml: out, renamedCount: idMap.size, prefix };
}

export function roundNumberToken(numStr: string, precision: number): string {
  const num = Number(numStr);
  if (!Number.isFinite(num)) return numStr;
  const factor = 10 ** precision;
  const rounded = Math.round(num * factor) / factor;
  if (Object.is(rounded, -0) || rounded === 0) return '0';
  return String(rounded);
}

/**
 * Round & compact numeric coordinates inside SVG path `d` strings:
 * - Rounds to configured decimal precision (1-2 decimals)
 * - Removes redundant spaces after command letters, before command letters, and before negative signs
 */
export function roundSvgPathData(d: string, precision: number): string {
  const rounded = d
    .replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (token) => roundNumberToken(token, precision))
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Compact whitespace around path commands & negative signs cleanly
  return rounded
    .replace(/\s*([MmLlHhVvCcSsQqTtAaZz])\s*/g, '$1')
    .replace(/\s+-/g, '-');
}

const PATH_CMD_ARITY: Record<string, number> = {
  M: 2,
  m: 2,
  L: 2,
  l: 2,
  H: 1,
  h: 1,
  V: 1,
  v: 1,
  C: 6,
  c: 6,
  S: 4,
  s: 4,
  Q: 4,
  q: 4,
  T: 2,
  t: 2,
  A: 7,
  a: 7,
  Z: 0,
  z: 0,
};

/**
 * Translate absolute coordinates in an SVG path `d` string by (dx, dy)
 * Handles M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a, Z/z including implicit repeated segments
 */
export function translateSvgPathData(
  d: string,
  dx: number,
  dy: number,
  precision = 2
): string {
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return d;

  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return d;

  const fmt = (n: number) => roundNumberToken(String(n), precision);
  const out: string[] = [];
  let i = 0;
  let currentCmd = '';
  let isFirstCommand = true;

  while (i < tokens.length) {
    const tok = tokens[i];
    if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(tok)) {
      currentCmd = tok;
      i++;
      if (currentCmd === 'Z' || currentCmd === 'z') {
        out.push(currentCmd);
        isFirstCommand = false;
        continue;
      }
      out.push(currentCmd);
    }

    const arity = PATH_CMD_ARITY[currentCmd];
    if (arity === undefined || arity === 0) {
      i++;
      continue;
    }

    if (i + arity > tokens.length) break;
    const nums = tokens.slice(i, i + arity).map(Number);
    i += arity;

    if (currentCmd === 'M' || currentCmd === 'L' || currentCmd === 'T') {
      out.push(`${fmt(nums[0] + dx)} ${fmt(nums[1] + dy)}`);
    } else if (currentCmd === 'm' && isFirstCommand) {
      // Initial relative 'm' behaves like absolute move from (0,0)
      out.push(`${fmt(nums[0] + dx)} ${fmt(nums[1] + dy)}`);
    } else if (currentCmd === 'H') {
      out.push(fmt(nums[0] + dx));
    } else if (currentCmd === 'V') {
      out.push(fmt(nums[0] + dy));
    } else if (currentCmd === 'C') {
      out.push(
        `${fmt(nums[0] + dx)} ${fmt(nums[1] + dy)} ${fmt(nums[2] + dx)} ${fmt(nums[3] + dy)} ${fmt(nums[4] + dx)} ${fmt(nums[5] + dy)}`
      );
    } else if (currentCmd === 'S' || currentCmd === 'Q') {
      out.push(
        `${fmt(nums[0] + dx)} ${fmt(nums[1] + dy)} ${fmt(nums[2] + dx)} ${fmt(nums[3] + dy)}`
      );
    } else if (currentCmd === 'A') {
      out.push(
        `${fmt(nums[0])} ${fmt(nums[1])} ${fmt(nums[2])} ${nums[3]} ${nums[4]} ${fmt(nums[5] + dx)} ${fmt(nums[6] + dy)}`
      );
    } else {
      // Relative commands (l, h, v, c, s, q, t, a, subsequent m) remain relative
      out.push(nums.map((n) => fmt(n)).join(' '));
    }

    isFirstCommand = false;
    // Implicit commands following M/m are L/l
    if (currentCmd === 'M') currentCmd = 'L';
    else if (currentCmd === 'm') currentCmd = 'l';
  }

  return roundSvgPathData(out.join(' '), precision);
}

/**
 * Translate all geometry coordinates inside an SVG document by (dx, dy) so viewBox can start at 0 0
 * Preserves <pattern>, <filter>, <clipPath>, <mask> internals and updates overlay rect to 0 0 vbW vbH
 */
export function translateSvgCoordinates(
  svgXml: string,
  dx: number,
  dy: number,
  newWidth: number,
  newHeight: number,
  precision = 2
): string {
  const fmt = (n: number) => roundNumberToken(String(n), precision);
  const shiftAttr = (tagStr: string, attr: string, delta: number) =>
    tagStr.replace(
      new RegExp(`(\\b${attr}\\s*=\\s*["'])(-?\\d*\\.?\\d+)(["'])`, 'i'),
      (_m, pre: string, val: string, post: string) => `${pre}${fmt(Number(val) + delta)}${post}`
    );

  // Temporarily mask <pattern>, <filter>, <clipPath>, <mask> so their internal coordinates are not shifted
  const protectedBlocks: string[] = [];
  let working = svgXml.replace(
    /<(pattern|filter|clipPath|mask)\b[^>]*>[\s\S]*?<\/\1>/gi,
    (block) => {
      const idx = protectedBlocks.length;
      protectedBlocks.push(block);
      return `__OIM_PROT_${idx}__`;
    }
  );

  // Shift <path d="..."> (including reusable <path id="..."> inside <defs> — <use> keeps its relative x/y offsets!)
  working = working.replace(/<path\b([^>]*?)>/gi, (tag) =>
    tag.replace(/\bd\s*=\s*(["'])([\s\S]*?)\1/i, (_m, q: string, dVal: string) => {
      return `d=${q}${translateSvgPathData(dVal, dx, dy, precision)}${q}`;
    })
  );

  // Shift <polygon points="..."> and <polyline points="...">
  working = working.replace(/<(polygon|polyline)\b([^>]*?)>/gi, (tag) =>
    tag.replace(/\bpoints\s*=\s*(["'])([\s\S]*?)\1/i, (_m, q: string, pts: string) => {
      const nums = pts.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
      if (!nums) return `points=${q}${pts}${q}`;
      const shifted: string[] = [];
      for (let i = 0; i < nums.length; i += 2) {
        const x = Number(nums[i]) + dx;
        const y = i + 1 < nums.length ? Number(nums[i + 1]) + dy : 0;
        shifted.push(`${fmt(x)},${fmt(y)}`);
      }
      return `points=${q}${shifted.join(' ')}${q}`;
    })
  );

  // Shift <rect> (update texture overlay rect to 0 0 newWidth newHeight)
  working = working.replace(/<rect\b([^>]*?)>/gi, (tag) => {
    if (/data-oim-texture-overlay\s*=\s*["']true["']/i.test(tag)) {
      let next = tag.replace(/\bx\s*=\s*["'][^"']*["']/i, 'x="0"');
      next = next.replace(/\by\s*=\s*["'][^"']*["']/i, 'y="0"');
      next = next.replace(/\bwidth\s*=\s*["'][^"']*["']/i, `width="${fmt(newWidth)}"`);
      next = next.replace(/\bheight\s*=\s*["'][^"']*["']/i, `height="${fmt(newHeight)}"`);
      return next;
    }
    let next = /\bx\s*=/i.test(tag) ? shiftAttr(tag, 'x', dx) : tag.replace(/<rect\b/i, `<rect x="${fmt(dx)}"`);
    next = /\by\s*=/i.test(next) ? shiftAttr(next, 'y', dy) : next.replace(/<rect\b/i, `<rect y="${fmt(dy)}"`);
    return next;
  });

  // Shift <circle> and <ellipse>
  working = working.replace(/<(circle|ellipse)\b([^>]*?)>/gi, (tag) => {
    let next = shiftAttr(tag, 'cx', dx);
    next = shiftAttr(next, 'cy', dy);
    return next;
  });

  // Shift <line>
  working = working.replace(/<line\b([^>]*?)>/gi, (tag) => {
    let next = shiftAttr(tag, 'x1', dx);
    next = shiftAttr(next, 'y1', dy);
    next = shiftAttr(next, 'x2', dx);
    next = shiftAttr(next, 'y2', dy);
    return next;
  });

  // Restore protected blocks
  working = working.replace(/__OIM_PROT_(\d+)__/g, (_m, idxStr: string) => protectedBlocks[Number(idxStr)] ?? '');

  // Rewrite viewBox to start cleanly at 0 0
  const vbStr = `0 0 ${fmt(newWidth)} ${fmt(newHeight)}`;
  working = /\bviewBox\s*=/i.test(working)
    ? working.replace(/\bviewBox\s*=\s*["'][^"']*["']/i, `viewBox="${vbStr}"`)
    : working.replace(/<svg\b/i, `<svg viewBox="${vbStr}"`);

  return working;
}

/**
 * Count REAL SVG path command nodes (M/L/H/V/C/S/Q/T/A/Z) and Bezier curve commands (C/S/Q)
 * instead of DOM element tags
 */
export function countSvgPathNodes(xml: string): {
  pathNodeCount: number;
  bezierCurveCount: number;
  visibleStrokeCount: number;
  domNodeCount: number;
} {
  // Remove <pattern>, <filter>, <clipPath>, <mask> so we only inspect primary vector geometry
  const stripped = xml.replace(/<(pattern|filter|clipPath|mask)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  let pathNodeCount = 0;
  let bezierCurveCount = 0;

  // Deduplicate identical `d` strings so reused paths are counted once for their true geometric node complexity
  const seenDs = new Set<string>();
  for (const m of stripped.matchAll(/<path\b[^>]*\bd\s*=\s*["']([\s\S]*?)["']/gi)) {
    const d = m[1].trim();
    if (!d || seenDs.has(d)) continue;
    seenDs.add(d);

    const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens) continue;

    let i = 0;
    let cmd = '';
    while (i < tokens.length) {
      if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(tokens[i])) {
        cmd = tokens[i];
        i++;
        if (cmd === 'Z' || cmd === 'z') {
          pathNodeCount++;
          continue;
        }
      }
      const arity = PATH_CMD_ARITY[cmd];
      if (!arity) {
        i++;
        continue;
      }
      if (i + arity > tokens.length) break;
      i += arity;
      pathNodeCount++;
      if (cmd === 'C' || cmd === 'c' || cmd === 'S' || cmd === 's' || cmd === 'Q' || cmd === 'q') {
        bezierCurveCount++;
      }
      if (cmd === 'M') cmd = 'L';
      else if (cmd === 'm') cmd = 'l';
    }
  }

  // Count vertices in <polygon> / <polyline>
  for (const m of stripped.matchAll(/<(?:polygon|polyline)\b[^>]*\bpoints\s*=\s*["']([\s\S]*?)["']/gi)) {
    const nums = m[1].match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
    if (nums) pathNodeCount += Math.floor(nums.length / 2);
  }
  // Primitive shapes outside defs
  const bodyNoDefs = stripped
    .replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, '')
    .replace(/<g\b[^>]*data-oim-extrusion\s*=\s*["']true["'][^>]*>[\s\S]*?<\/g>/gi, '')
    .replace(/<rect\b[^>]*data-oim-texture-overlay\s*=\s*["']true["'][^>]*\/?>/gi, '');

  const rectCount = (bodyNoDefs.match(/<rect\b/gi) ?? []).length;
  const circleCount = (bodyNoDefs.match(/<(?:circle|ellipse)\b/gi) ?? []).length;
  const lineCount = (bodyNoDefs.match(/<line\b/gi) ?? []).length;
  pathNodeCount += rectCount * 4 + circleCount * 4 + lineCount * 2;
  bezierCurveCount += circleCount * 4;

  // Visible drawable primary paths/shapes/uses (excluding extrusion & overlays)
  const visibleElements =
    bodyNoDefs.match(/<(?:path|circle|rect|line|polyline|polygon|ellipse|use)\b/gi) ?? [];
  // Deduplicate <use href="#id"> pointing to the same glyph path so fill+stroke on the same glyph counts as 1 contour
  const uniqueUseTargets = new Set<string>();
  let nonUseShapes = 0;
  for (const m of bodyNoDefs.matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse|use)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    if (tag === 'use') {
      const ref = m[2].match(/\b(?:xlink:)?href\s*=\s*["']#([^"']+)["']/i)?.[1];
      if (ref) uniqueUseTargets.add(ref);
      else nonUseShapes++;
    } else {
      nonUseShapes++;
    }
  }

  const visibleStrokeCount = nonUseShapes + uniqueUseTargets.size || visibleElements.length;
  const domNodeCount = (xml.match(/<[a-zA-Z][a-zA-Z0-9:-]*\b/g) ?? []).length;

  return {
    pathNodeCount,
    bezierCurveCount,
    visibleStrokeCount,
    domNodeCount,
  };
}

export function parseViewBox(
  xml: string
): { x: number; y: number; width: number; height: number } | null {
  const m = xml.match(/\bviewBox\s*=\s*["']\s*([^"']+)\s*["']/i);
  if (!m) return null;
  const parts = m[1]
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return null;
  return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
}

/**
 * Deduplicate identical repeated <path d="..."> strings (>80 chars appearing >=2 times) into <defs> + <use>
 */
function deduplicateRepeatedPaths(
  xml: string,
  neutralized: NeutralizedItem[]
): string {
  const withoutDefs = xml.replace(/<defs\b[^>]*>[\s\S]*?<\/defs>/gi, '');
  const dCounts = new Map<string, number>();

  for (const m of withoutDefs.matchAll(/<path\b[^>]*\bd\s*=\s*["']([^"']{80,})["'][^>]*\/?>/gi)) {
    const d = m[1];
    dCounts.set(d, (dCounts.get(d) ?? 0) + 1);
  }

  const duplicates = [...dCounts.entries()].filter(([, count]) => count >= 2);
  if (duplicates.length === 0) return xml;

  let out = xml;
  const defsEntries: string[] = [];

  duplicates.forEach(([dVal, count], idx) => {
    const id = `oim-dedup-${idx + 1}`;
    defsEntries.push(`<path id="${id}" d="${dVal}"/>`);
    const escaped = dVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`<path\\b([^>]*?)\\bd\\s*=\\s*["']${escaped}["']([^>]*?)\\/?>`, 'g');
    out = out.replace(re, (_m, pre: string, post: string) => `<use href="#${id}"${pre}${post}/>`);
    neutralized.push({
      stage: 'ast_cleaner',
      kind: 'tag',
      detail: `Path duplicado (${count}×) consolidado en <defs> + <use href="#${id}">`,
    });
  });

  if (/<defs\b[^>]*>/i.test(out)) {
    out = out.replace(/<defs\b([^>]*)>/i, `<defs$1>${defsEntries.join('')}`);
  } else {
    out = out.replace(/<svg\b([^>]*)>/i, `<svg$1><defs>${defsEntries.join('')}</defs>`);
  }

  return out;
}

/**
 * Stage 4: AST Optimizer (1-2 decimal precision compaction, default attr removal, path deduplication,
 * metadata/editor stripping, unreferenced defs & empty <g> removal)
 */
export function optimizeSvgAst(
  xml: string,
  options: Pick<PipelineOptions, 'decimalPrecision' | 'responsiveViewBox'>
): { optimizedXml: string; neutralized: NeutralizedItem[] } {
  const neutralized: NeutralizedItem[] = [];
  const precision = Math.max(0, Math.min(4, Math.round(options.decimalPrecision)));
  let out = xml.trim();

  if (/<!--[\s\S]*?-->/.test(out)) {
    neutralized.push({ stage: 'ast_cleaner', kind: 'directive', detail: 'Comentarios XML eliminados' });
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }
  out = out.replace(/<\?xml\b[^>]*\?>/gi, '');

  if (/<metadata\b/i.test(out)) {
    neutralized.push({ stage: 'ast_cleaner', kind: 'tag', detail: '<metadata> eliminado' });
    out = out.replace(/<metadata\b[^>]*>[\s\S]*?<\/metadata>/gi, '');
  }
  out = out.replace(/<sodipodi:namedview\b[^>]*\/?>(?:[\s\S]*?<\/sodipodi:namedview>)?/gi, '');

  const editorAttrRe =
    /\s+(?:inkscape:[a-zA-Z0-9_-]+|sodipodi:[a-zA-Z0-9_-]+|data-name|xmlns:inkscape|xmlns:sodipodi|xmlns:dc|xmlns:cc|xmlns:rdf)\s*=\s*(?:"[^"]*"|'[^']*')/gi;
  if (editorAttrRe.test(out)) {
    neutralized.push({
      stage: 'ast_cleaner',
      kind: 'attribute',
      detail: 'Atributos de editor (inkscape/sodipodi/data-name) eliminados',
    });
    out = out.replace(editorAttrRe, '');
  }

  // Strip redundant default SVG attributes
  const defaultAttrsRe =
    /\s+(?:version\s*=\s*["']1\.[01]["']|fill-opacity\s*=\s*["']1(?:\.0+)?["']|stroke-opacity\s*=\s*["']1(?:\.0+)?["']|stop-opacity\s*=\s*["']1(?:\.0+)?["']|opacity\s*=\s*["']1(?:\.0+)?["']|stroke-dashoffset\s*=\s*["']0(?:\.0+)?["']|stroke-dasharray\s*=\s*["']none["']|stroke-miterlimit\s*=\s*["']4(?:\.0+)?["']|fill-rule\s*=\s*["']nonzero["']|clip-rule\s*=\s*["']nonzero["']|transform\s*=\s*["']translate\(0(?:[,\s]+0)?\)["'])/gi;
  out = out.replace(defaultAttrsRe, '');

  // Round & compact d="..." and points="..."
  out = out.replace(/\bd\s*=\s*(["'])([\s\S]*?)\1/g, (_m, q: string, dVal: string) => {
    return `d=${q}${roundSvgPathData(dVal, precision)}${q}`;
  });
  out = out.replace(/\bpoints\s*=\s*(["'])([\s\S]*?)\1/g, (_m, q: string, pts: string) => {
    const roundedPts = pts
      .replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (tok) => roundNumberToken(tok, precision))
      .replace(/\s+/g, ' ')
      .trim();
    return `points=${q}${roundedPts}${q}`;
  });

  // Deduplicate identical long paths if any exist outside <defs>
  out = deduplicateRepeatedPaths(out, neutralized);

  // Round numeric geometry attributes (percentages like 120% are preserved untouched)
  const numAttrs =
    'x|y|width|height|cx|cy|r|rx|ry|x1|y1|x2|y2|dx|dy|stroke-width|stroke-dashoffset|opacity|fill-opacity|stroke-opacity|stdDeviation|scale|baseFrequency';
  const numAttrRe = new RegExp(`\\b(${numAttrs})\\s*=\\s*(["'])([^"']+)\\2`, 'g');
  out = out.replace(numAttrRe, (_m, attr: string, q: string, val: string) => {
    if (/%$/.test(val.trim())) return `${attr}=${q}${val.trim()}${q}`;
    const rounded = val.replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (tok) =>
      roundNumberToken(tok, precision)
    );
    return `${attr}=${q}${rounded}${q}`;
  });

  // Remove unreferenced items inside <defs>
  out = out.replace(/<defs\b([^>]*)>([\s\S]*?)<\/defs>/gi, (_fullDefs, attrs: string, inner: string) => {
    const referenced = new Set<string>();
    for (const m of out.matchAll(/url\(\s*['"]?#([^)'"\s]+)['"]?\s*\)/g)) {
      referenced.add(m[1]);
    }
    for (const m of out.matchAll(/\b(?:xlink:)?href\s*=\s*["']#([^"']+)["']/g)) {
      referenced.add(m[1]);
    }

    const cleanedInner = inner.replace(
      /<(linearGradient|radialGradient|filter|pattern|clipPath|mask|path)\b([^>]*)\bid\s*=\s*["']([^"']+)["']([^>]*)(?:\/>|>[\s\S]*?<\/\1>)/gi,
      (block, tag: string, _a: string, id: string) => {
        if (!referenced.has(id)) {
          neutralized.push({
            stage: 'ast_cleaner',
            kind: 'tag',
            detail: `<${tag} id="${id}"> no referenciado en <defs> eliminado`,
          });
          return '';
        }
        return block;
      }
    );

    if (!cleanedInner.trim()) {
      return '';
    }
    return `<defs${attrs}>${cleanedInner}</defs>`;
  });

  // Iteratively strip empty <g> elements
  let prev = '';
  let guard = 0;
  while (out !== prev && guard < 5) {
    prev = out;
    out = out.replace(/<g\b[^>]*>\s*<\/g>/gi, '');
    guard++;
  }

  // Ensure root <svg> has xmlns and valid viewBox
  out = out.replace(/<svg\b([^>]*)>/i, (_match, rawAttrs: string) => {
    let attrs = rawAttrs;
    if (!/\bxmlns\s*=/i.test(attrs)) {
      attrs = ` xmlns="http://www.w3.org/2000/svg"${attrs}`;
    }

    const wMatch = attrs.match(/\bwidth\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);
    const hMatch = attrs.match(/\bheight\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);

    if (!/\bviewBox\s*=/i.test(attrs)) {
      const vw = wMatch ? roundNumberToken(wMatch[1], precision) : '600';
      const vh = hMatch ? roundNumberToken(hMatch[1], precision) : '240';
      attrs += ` viewBox="0 0 ${vw} ${vh}"`;
    } else {
      attrs = attrs.replace(/\bviewBox\s*=\s*(["'])([^"']+)\1/i, (_vm, q: string, vb: string) => {
        const roundedVb = vb
          .replace(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi, (tok) => roundNumberToken(tok, precision))
          .replace(/\s+/g, ' ')
          .trim();
        return `viewBox=${q}${roundedVb}${q}`;
      });
    }

    if (options.responsiveViewBox) {
      attrs = attrs.replace(/\s+\bwidth\s*=\s*["'][^"']*["']/gi, '');
      attrs = attrs.replace(/\s+\bheight\s*=\s*["'][^"']*["']/gi, '');
    }

    return `<svg${attrs}>`;
  });

  out = out.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();

  return { optimizedXml: out, neutralized };
}

/**
 * Browser CompressionStream('deflate') + Base64 estimator (simulating .oim tEXt chunk)
 */
export async function estimateDeflateBase64Bytes(xml: string): Promise<number> {
  const rawBytes = new TextEncoder().encode(xml);
  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('deflate');
      const writer = cs.writable.getWriter();
      const [, compressedBuf] = await Promise.all([
        writer.write(rawBytes).then(() => writer.close()),
        new Response(cs.readable).arrayBuffer(),
      ]);
      return Math.ceil(compressedBuf.byteLength / 3) * 4;
    } catch {
      // Fallback below
    }
  }
  const estimatedDeflate = Math.max(32, Math.round(rawBytes.byteLength * 0.42));
  return Math.ceil(estimatedDeflate / 3) * 4;
}

/**
 * Analyze Safari/WebKit GPU filter cost & hardening compliance
 */
export function analyzeGpuCost(xml: string): GpuCostReport {
  const turbulenceMatches = [...xml.matchAll(/<feTurbulence\b([^>]*)/gi)];
  const displacementMatches = [...xml.matchAll(/<feDisplacementMap\b([^>]*)/gi)];
  const blurMatches = [...xml.matchAll(/<feGaussianBlur\b([^>]*)/gi)];
  const lightingMatches = [...xml.matchAll(/<fe(?:Diffuse|Specular)Lighting\b([^>]*)/gi)];

  let maxOctaves = 0;
  for (const m of turbulenceMatches) {
    const oct = m[1].match(/\bnumOctaves\s*=\s*["'](\d+)["']/i);
    maxOctaves = Math.max(maxOctaves, oct ? Number(oct[1]) : 1);
  }

  let maxBlurStdDev = 0;
  for (const m of blurMatches) {
    const sd = m[1].match(/\bstdDeviation\s*=\s*["']([0-9.\s]+)["']/i);
    if (sd) {
      const vals = sd[1]
        .trim()
        .split(/\s+/)
        .map(Number)
        .filter(Number.isFinite);
      if (vals.length) {
        maxBlurStdDev = Math.max(maxBlurStdDev, ...vals);
      }
    }
  }

  let score = 0;
  score += turbulenceMatches.length * 18;
  if (maxOctaves > 3) score += (maxOctaves - 3) * 16;
  score += displacementMatches.length * 22;
  score += lightingMatches.length * 20;
  if (maxBlurStdDev > 0) score += Math.min(35, Math.round(maxBlurStdDev * 3.5));

  const level: GpuCostReport['level'] =
    score >= 55 ? 'Alto' : score >= 22 ? 'Medio' : 'Bajo';

  return {
    level,
    score: Math.min(100, score),
    turbulenceCount: turbulenceMatches.length,
    displacementCount: displacementMatches.length,
    maxBlurStdDev,
    maxOctaves,
    lightingCount: lightingMatches.length,
  };
}

/**
 * Full OIM Compliance & Security Auditor
 */
export function auditSvgForOim(
  xml: string,
  rawBytes: number,
  deflateBase64Bytes: number,
  neutralized: NeutralizedItem[],
  prefixUsed: string
): AuditReport {
  const issues: AuditIssue[] = [];
  const optimizedBytes = utf8ByteLength(xml);
  const savedPercent =
    rawBytes > 0 ? Math.max(0, Math.round(((rawBytes - optimizedBytes) / rawBytes) * 100)) : 0;

  const metrics: CompressionMetrics = {
    rawBytes,
    optimizedBytes,
    savedPercent,
    deflateBase64Bytes,
  };

  const hasTextTags = /<(?:text|tspan)\b/i.test(xml);
  if (hasTextTags) {
    issues.push({
      id: 'oim-no-text',
      severity: 'error',
      category: 'oim_contract',
      title: 'Etiqueta <text> o <tspan> detectada',
      detail:
        'OIM prohíbe <text> porque las fuentes no viajan incrustadas en .oim y fallan en Android/Linux. Usa Lettering Vectorial (opentype.js) para convertir a <path>.',
    });
  }

  const viewBox = parseViewBox(xml);
  if (!viewBox || viewBox.width <= 0 || viewBox.height <= 0) {
    issues.push({
      id: 'oim-viewbox',
      severity: 'error',
      category: 'geometry',
      title: 'viewBox faltante o inválido',
      detail: 'Todo activo OIM requiere un atributo viewBox explícito con ancho y alto positivos.',
      autoFixable: true,
    });
  } else if (Math.abs(viewBox.x) > 0.01 || Math.abs(viewBox.y) > 0.01) {
    issues.push({
      id: 'oim-viewbox-origin',
      severity: 'warning',
      category: 'geometry',
      title: `viewBox no empieza en 0 0 (${viewBox.x} ${viewBox.y})`,
      detail:
        'Normaliza el viewBox trasladando las coordenadas de los paths para que el origen sea siempre 0 0.',
      autoFixable: true,
    });
  }

  if (!/\bxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(xml)) {
    issues.push({
      id: 'oim-xmlns',
      severity: 'error',
      category: 'oim_contract',
      title: 'Falta xmlns="http://www.w3.org/2000/svg"',
      detail: 'Necesario para renderizado standalone y rasterización en Canvas 2D.',
    });
  }

  const filterTags = [...xml.matchAll(/<filter\b([^>]*)>/gi)];
  for (let i = 0; i < filterTags.length; i++) {
    const attrs = filterTags[i][1];
    if (!/\bcolor-interpolation-filters\s*=\s*["']sRGB["']/i.test(attrs)) {
      issues.push({
        id: `safari-srgb-${i}`,
        severity: 'error',
        category: 'safari_gpu',
        title: 'Filtro sin color-interpolation-filters="sRGB"',
        detail:
          'Safari/WebKit produce desviaciones de color y banding sin sRGB explícito en <filter>.',
        autoFixable: true,
      });
    }
    const hasBounds =
      /\bx\s*=/i.test(attrs) &&
      /\by\s*=/i.test(attrs) &&
      /\bwidth\s*=/i.test(attrs) &&
      /\bheight\s*=/i.test(attrs);
    if (!hasBounds) {
      issues.push({
        id: `safari-bounds-${i}`,
        severity: 'warning',
        category: 'safari_gpu',
        title: 'Región de filtro no acotada',
        detail:
          'Define explícitamente x, y, width y height en <filter> (ej. -10% / 120%) para evitar recortes y desperdicio de memoria GPU.',
        autoFixable: true,
      });
    }
  }

  const gpuCost = analyzeGpuCost(xml);
  if (gpuCost.maxOctaves > 3) {
    issues.push({
      id: 'safari-octaves',
      severity: 'warning',
      category: 'safari_gpu',
      title: `numOctaves=${gpuCost.maxOctaves} supera el máximo móvil (3)`,
      detail:
        'Limita numOctaves entre 1 y 3 para evitar caídas de FPS en dispositivos móviles y WebKit.',
      autoFixable: true,
    });
  }

  if (gpuCost.level === 'Alto') {
    issues.push({
      id: 'gpu-high',
      severity: 'warning',
      category: 'safari_gpu',
      title: `Coste GPU Alto (${gpuCost.score}/100)`,
      detail:
        'Cadena pesada de turbulencia/desplazamiento/blur. Reduce stdDeviation o simplifica primitivas de filtro.',
    });
  }

  if (/<feImage\b[^>]*(?:https?:|\/\/)/i.test(xml)) {
    issues.push({
      id: 'sec-feimage',
      severity: 'error',
      category: 'security',
      title: '<feImage> con recurso externo prohibido',
      detail: 'Los activos OIM deben ser 100% autocontenidos sin peticiones externas.',
    });
  }

  if (/backdrop-filter\s*:\s*url\(/i.test(xml)) {
    issues.push({
      id: 'safari-backdrop',
      severity: 'error',
      category: 'safari_gpu',
      title: 'backdrop-filter: url(#...) prohibido',
      detail: 'Incompatibilidad severa en Safari/WebKit y el reproductor OIM.',
    });
  }

  const playerUnsupported = detectOimPlayerUnsupported(xml);
  if (playerUnsupported.length > 0) {
    issues.push({
      id: 'oim-player-unsupported',
      severity: 'warning',
      category: 'oim_contract',
      title: 'No soportado por el player de OIM',
      detail: `Detectado: ${playerUnsupported.join(', ')}. El player de OIM no dibuja estos efectos; la exportación no debe depender de ellos.`,
    });
  }

  const lottieBlockers: string[] = [];
  if (/<filter\b/i.test(xml)) lottieBlockers.push('Filtros raster (<filter>)');
  if (/<pattern\b/i.test(xml)) lottieBlockers.push('Patrones vectoriales (<pattern>)');
  if (/<(?:linearGradient|radialGradient)\b/i.test(xml)) {
    lottieBlockers.push('Gradientes complejos (<linearGradient>/<radialGradient>)');
  }
  const lottieCompatible = lottieBlockers.length === 0 && !hasTextTags;

  if (!lottieCompatible && lottieBlockers.length > 0) {
    issues.push({
      id: 'lottie-compat',
      severity: 'info',
      category: 'lottie',
      title: 'No horneable directamente en iconAnimation (Lottie)',
      detail: `Detectado: ${lottieBlockers.join(', ')}. Usa "Simplificar a Hex limpio" en Iconos & Trim si exportarás para Lottie.`,
      autoFixable: true,
    });
  }

  if (neutralized.length > 0) {
    issues.push({
      id: 'sec-neutralized',
      severity: 'info',
      category: 'security',
      title: `${neutralized.length} elemento(s) sanitizado(s)/optimizado(s)`,
      detail: neutralized.map((n) => n.detail).slice(0, 3).join(' · '),
    });
  }

  const geometryCounts = countSvgPathNodes(xml);

  let score = 100;
  for (const issue of issues) {
    if (issue.severity === 'error') score -= 30;
    else if (issue.severity === 'warning') score -= 12;
  }
  score = Math.max(0, Math.min(100, score));

  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning');
  const status: AuditReport['status'] = hasError ? 'red' : hasWarning ? 'amber' : 'green';

  return {
    score,
    status,
    issues,
    neutralized,
    gpuCost,
    metrics,
    nodeCount: geometryCounts.pathNodeCount,
    bezierCurveCount: geometryCounts.bezierCurveCount,
    domNodeCount: geometryCounts.domNodeCount,
    pathCount: geometryCounts.visibleStrokeCount,
    hasTextTags,
    lottieCompatible,
    lottieBlockers,
    viewBox,
    prefixUsed,
  };
}

/**
 * Full 4-Stage Deterministic Security & Optimization Pipeline
 */
export async function runSvgSecurityPipeline(
  rawXml: string,
  options: Partial<PipelineOptions> = {}
): Promise<PipelineResult> {
  const opts: PipelineOptions = { ...DEFAULT_PIPELINE_OPTIONS, ...options };
  const rawBytes = utf8ByteLength(rawXml);

  const guard = validateXmlSecurity(rawXml, opts.maxBytes);
  if (!guard.ok) {
    const emptyAudit = auditSvgForOim('', rawBytes, 0, guard.neutralized, '');
    emptyAudit.status = 'red';
    emptyAudit.score = 0;
    emptyAudit.issues.unshift({
      id: 'xml-guard-blocked',
      severity: 'error',
      category: 'security',
      title: 'Payload bloqueado por Guardia XML',
      detail: guard.blockedReason ?? 'Payload inválido.',
    });
    return {
      ok: false,
      blockedReason: guard.blockedReason,
      rawXml,
      sanitizedXml: '',
      optimizedXml: '',
      prefixUsed: '',
      neutralized: guard.neutralized,
      audit: emptyAudit,
    };
  }

  const { sanitized, neutralized: purifyNeutralized } = sanitizeSvgWithDomPurify(rawXml);
  const { xml: defsSafeXml, neutralized: defsNeutralized } = rebuildSvgDefsAllowlist(sanitized);
  if (!defsSafeXml || !/<svg\b/i.test(defsSafeXml)) {
    const allNeutralized = [...guard.neutralized, ...purifyNeutralized, ...defsNeutralized];
    const failAudit = auditSvgForOim('', rawBytes, 0, allNeutralized, '');
    failAudit.status = 'red';
    failAudit.score = 0;
    failAudit.issues.unshift({
      id: 'no-svg-root',
      severity: 'error',
      category: 'security',
      title: 'Sin raíz <svg> válida tras sanitización',
      detail: 'El contenido proporcionado no contiene un elemento raíz <svg> seguro.',
    });
    return {
      ok: false,
      blockedReason: 'El XML no contiene un nodo raíz <svg> válido después de la sanitización.',
      rawXml,
      sanitizedXml: defsSafeXml,
      optimizedXml: '',
      prefixUsed: '',
      neutralized: allNeutralized,
      audit: failAudit,
    };
  }

  const prefix = opts.customPrefix || computeDeterministicPrefix(defsSafeXml);
  const prefixed = opts.enablePrefixIds
    ? prefixSvgIds(defsSafeXml, prefix)
    : { xml: defsSafeXml, renamedCount: 0, prefix: '' };

  const { optimizedXml, neutralized: astNeutralized } = optimizeSvgAst(prefixed.xml, {
    decimalPrecision: opts.decimalPrecision,
    responsiveViewBox: opts.responsiveViewBox,
  });

  const deflateBase64Bytes = await estimateDeflateBase64Bytes(optimizedXml);
  const allNeutralized = [
    ...guard.neutralized,
    ...purifyNeutralized,
    ...defsNeutralized,
    ...astNeutralized,
  ];
  const audit = auditSvgForOim(
    optimizedXml,
    rawBytes,
    deflateBase64Bytes,
    allNeutralized,
    prefixed.prefix
  );

  return {
    ok: true,
    rawXml,
    sanitizedXml: defsSafeXml,
    optimizedXml,
    prefixUsed: prefixed.prefix,
    neutralized: allNeutralized,
    audit,
  };
}

export type OimPlayerUnsupportedFeature =
  | '<filter>'
  | '<pattern>'
  | '<mask>'
  | '<clipPath>'
  | 'stroke-dasharray'
  | 'mix-blend-mode';

const PLAYER_UNSUPPORTED_STYLE_PROPS = new Set([
  'filter',
  'mask',
  'clip-path',
  'stroke-dasharray',
  'stroke-dashoffset',
  'mix-blend-mode',
]);

function hasActiveStyleProp(styleText: string, propName: string, ignoredValues: string[]): boolean {
  const decls = styleText.split(';');
  const ignored = new Set(ignoredValues.map((v) => v.toLowerCase()));
  for (const decl of decls) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const key = decl.slice(0, colonIdx).trim().toLowerCase();
    if (key !== propName) continue;
    const val = decl
      .slice(colonIdx + 1)
      .replace(/!important/i, '')
      .trim()
      .toLowerCase();
    if (val && !ignored.has(val)) return true;
  }
  return false;
}

function collectStyleDeclarations(xml: string): string {
  const chunks: string[] = [];
  for (const m of xml.matchAll(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    chunks.push(m[1] ?? m[2] ?? '');
  }
  for (const m of xml.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = m[1] ?? '';
    for (const block of css.matchAll(/\{([^}]*)\}/g)) {
      chunks.push(block[1] ?? '');
    }
  }
  return chunks.join(';');
}

/**
 * Detect SVG features not rendered by the OIM player:
 * <filter>, <pattern>, <mask>, <clipPath>, stroke-dasharray, and mix-blend-mode.
 * Inspects both XML attributes and inline/embedded CSS style declarations.
 */
export function detectOimPlayerUnsupported(xml: string): OimPlayerUnsupportedFeature[] {
  if (!xml) return [];
  const source = xml.replace(/<!--[\s\S]*?-->/g, '');
  const styleText = collectStyleDeclarations(source);
  const found: OimPlayerUnsupportedFeature[] = [];

  if (
    /<filter\b/i.test(source) ||
    /\sfilter\s*=\s*(?:"(?!\s*none\s*")[^"]+"|'(?!\s*none\s*')[^']+')/i.test(source) ||
    hasActiveStyleProp(styleText, 'filter', ['none', 'initial', 'inherit', 'unset'])
  ) {
    found.push('<filter>');
  }

  if (/<pattern\b/i.test(source)) {
    found.push('<pattern>');
  }

  if (
    /<mask\b/i.test(source) ||
    /\smask\s*=\s*(?:"(?!\s*none\s*")[^"]+"|'(?!\s*none\s*')[^']+')/i.test(source) ||
    hasActiveStyleProp(styleText, 'mask', ['none', 'initial', 'inherit', 'unset'])
  ) {
    found.push('<mask>');
  }

  if (
    /<clipPath\b/i.test(source) ||
    /\sclip-path\s*=\s*(?:"(?!\s*none\s*")[^"]+"|'(?!\s*none\s*')[^']+')/i.test(source) ||
    hasActiveStyleProp(styleText, 'clip-path', ['none', 'initial', 'inherit', 'unset'])
  ) {
    found.push('<clipPath>');
  }

  if (
    /\sstroke-dasharray\s*=\s*(?:"(?!\s*(?:none|0(?:\.0+)?)\s*")[^"\s][^"]*"|'(?!\s*(?:none|0(?:\.0+)?)\s*')[^'\s][^']*')/i.test(
      source
    ) ||
    hasActiveStyleProp(styleText, 'stroke-dasharray', ['none', '0', 'initial', 'inherit', 'unset'])
  ) {
    found.push('stroke-dasharray');
  }

  if (
    /\smix-blend-mode\s*=\s*(?:"(?!\s*normal\s*")[^"]+"|'(?!\s*normal\s*')[^']+')/i.test(source) ||
    hasActiveStyleProp(styleText, 'mix-blend-mode', ['normal', 'initial', 'inherit', 'unset'])
  ) {
    found.push('mix-blend-mode');
  }

  return found;
}

function escapeRegexChars(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Produce an OIM-player-compatible SVG copy without mutating the editor document.
 * Removes unsupported <filter>, <pattern>, <mask>, <clipPath>, stroke-dasharray,
 * stroke-dashoffset, and mix-blend-mode definitions/attributes/inline styles while
 * keeping gradients, vector paths, fills, strokes, opacity, and transforms intact.
 */
export function sanitizeSvgForOimPlayer(xml: string): {
  xml: string;
  removed: OimPlayerUnsupportedFeature[];
} {
  const removed = detectOimPlayerUnsupported(xml);
  if (!xml || removed.length === 0) {
    return { xml, removed };
  }

  let out = xml;

  // Collect IDs of <pattern> definitions before removing them so we only clear url(#patId) refs
  const removedPatternIds = new Set<string>();
  const patternBlockRe = /<pattern\b(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>[\s\S]*?<\/pattern>)/gi;
  out = out.replace(patternBlockRe, (block) => {
    const idMatch = block.match(/\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const id = (idMatch?.[1] ?? idMatch?.[2] ?? '').trim();
    if (id) removedPatternIds.add(id);
    return '';
  });

  // Remove studio pattern overlay rects so they never collapse into opaque boxes
  out = out.replace(
    /<rect\b(?:[^>"']|"[^"]*"|'[^']*')*data-oim-texture-overlay\s*=\s*(?:"true"|'true')(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>\s*<\/rect>)/gi,
    ''
  );

  // Remove unsupported definition elements (self-closing or paired)
  out = out.replace(/<filter\b(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>[\s\S]*?<\/filter>)/gi, '');
  out = out.replace(/<mask\b(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>[\s\S]*?<\/mask>)/gi, '');
  out = out.replace(/<clipPath\b(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>[\s\S]*?<\/clipPath>)/gi, '');

  // Strip unsupported attributes from tags (leaving geometry, gradients, opacity, etc. intact)
  out = out.replace(
    /\s+(?:filter|mask|clip-path|stroke-dasharray|stroke-dashoffset|mix-blend-mode|data-oim-filter-wrap)\s*=\s*(?:"[^"]*"|'[^']*')/gi,
    ''
  );

  // Clear fill/stroke references pointing solely at removed <pattern> IDs (preserve gradients!)
  for (const patId of removedPatternIds) {
    const escaped = escapeRegexChars(patId);
    const fillPatRe = new RegExp(`\\bfill\\s*=\\s*(?:"url\\(#${escaped}\\)"|'url\\(#${escaped}\\)')`, 'gi');
    const strokePatRe = new RegExp(`\\s+stroke\\s*=\\s*(?:"url\\(#${escaped}\\)"|'url\\(#${escaped}\\)')`, 'gi');
    out = out.replace(fillPatRe, 'fill="none"');
    out = out.replace(strokePatRe, '');
  }

  // Strip only unsupported declarations inside inline style="..." attributes
  out = out.replace(/\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi, (_full, dq?: string, sq?: string) => {
    const raw = dq ?? sq ?? '';
    const kept = raw
      .split(';')
      .map((part) => part.trim())
      .filter((part) => {
        if (!part) return false;
        const colonIdx = part.indexOf(':');
        if (colonIdx === -1) return false;
        const key = part.slice(0, colonIdx).trim().toLowerCase();
        return !PLAYER_UNSUPPORTED_STYLE_PROPS.has(key);
      });
    if (kept.length === 0) return '';
    return ` style="${kept.join(';')}"`;
  });

  // Clean empty <defs> left behind
  out = out.replace(/<defs\b[^>]*>\s*<\/defs>/gi, '');

  return { xml: out, removed };
}

export function simplifySvgForLottie(xml: string, fallbackHex = '#E8FF00'): string {
  let out = xml;
  out = out.replace(/<filter\b[^>]*>[\s\S]*?<\/filter>/gi, '');
  out = out.replace(/<pattern\b[^>]*>[\s\S]*?<\/pattern>/gi, '');
  out = out.replace(
    /<(?:linearGradient|radialGradient)\b[^>]*>[\s\S]*?<\/(?:linearGradient|radialGradient)>/gi,
    ''
  );
  out = out.replace(/\s+filter\s*=\s*["']url\([^)]*\)["']/gi, '');
  out = out.replace(/\bfill\s*=\s*["']url\([^)]*\)["']/gi, `fill="${fallbackHex}"`);
  out = out.replace(/\bstroke\s*=\s*["']url\([^)]*\)["']/gi, `stroke="${fallbackHex}"`);
  out = out.replace(/<defs\b[^>]*>\s*<\/defs>/gi, '');
  return out;
}

export function hardenSvgFiltersForSafari(xml: string): string {
  let out = xml.replace(/<filter\b([^>]*)>/gi, (_full, attrs: string) => {
    let next = attrs;
    if (!/\bcolor-interpolation-filters\s*=/i.test(next)) {
      next += ' color-interpolation-filters="sRGB"';
    } else {
      next = next.replace(
        /\bcolor-interpolation-filters\s*=\s*["'][^"']*["']/i,
        'color-interpolation-filters="sRGB"'
      );
    }
    if (!/\bx\s*=/i.test(next)) next += ' x="-10%"';
    if (!/\by\s*=/i.test(next)) next += ' y="-10%"';
    if (!/\bwidth\s*=/i.test(next)) next += ' width="120%"';
    if (!/\bheight\s*=/i.test(next)) next += ' height="120%"';
    return `<filter${next}>`;
  });

  out = out.replace(/\bnumOctaves\s*=\s*["'](\d+)["']/gi, (_full, n: string) => {
    const clamped = Math.max(1, Math.min(3, Number(n)));
    return `numOctaves="${clamped}"`;
  });

  return out;
}

export function validateOimAccessibility(
  alt: Partial<Record<LangCode, string>>,
  activeLangs: LangCode[],
  decorative: boolean
): { valid: boolean; errors: string[] } {
  if (decorative) {
    return { valid: true, errors: [] };
  }

  const errors: string[] = [];
  const langsToCheck: LangCode[] = activeLangs.length > 0 ? activeLangs : ['es'];

  for (const lang of langsToCheck) {
    const text = (alt[lang] ?? '').trim();
    if (!text) {
      errors.push(
        `Falta descripción accesible (alt) para el idioma "${lang.toUpperCase()}" (o activa decorative: true).`
      );
    } else if (text.length > 300) {
      errors.push(
        `La descripción alt de "${lang.toUpperCase()}" excede 300 caracteres (${text.length}/300).`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export function buildOimExportPayload(
  svgRawXml: string,
  meta: OimExportMetadata,
  svgRawXmlByLang?: Partial<Record<LangCode, string>>,
  primaryLang: LangCode = 'es',
  activeLangs?: LangCode[]
): OimShapePayload {
  const payload: OimShapePayload = {
    id: meta.id.trim() || 'svg-layer-oim',
    type: 'svg',
    x: meta.x,
    y: meta.y,
    width: meta.width,
    height: meta.height,
    svgRawXml,
  };

  // STRICT RULE: Only emit fillColor/strokeColor/strokeWidth/strokeColorRole/trim* when marked as Outline icon
  if (meta.isOutline) {
    payload.fillColor = 'transparent';
    payload.strokeColor = meta.strokeColor;
    payload.strokeWidth = meta.strokeWidth;
    if (meta.strokeColorRole && meta.strokeColorRole !== 'none') {
      payload.strokeColorRole = meta.strokeColorRole;
    }
    payload.trimStart = meta.trimStart;
    payload.trimEnd = meta.trimEnd;
    payload.trimDuration = meta.trimDuration;
  }

  // Filter multilingual variants to active languages (excluding primaryLang in secondary map if desired, keeping non-empty)
  if (svgRawXmlByLang) {
    const allowedSet = activeLangs && activeLangs.length > 0 ? new Set(activeLangs) : null;
    const secondaryByLang: Partial<Record<LangCode, string>> = {};
    const mediaPropio: Partial<Record<LangCode, boolean>> = {};

    for (const lang of Object.keys(svgRawXmlByLang) as LangCode[]) {
      if (allowedSet && !allowedSet.has(lang)) continue;
      const xml = svgRawXmlByLang[lang];
      if (!xml) continue;
      if (lang !== primaryLang) {
        secondaryByLang[lang] = xml;
        mediaPropio[lang] = true;
      }
    }

    if (Object.keys(secondaryByLang).length > 0) {
      payload.svgRawXmlByLang = secondaryByLang;
      payload.mediaPropioPorIdioma = mediaPropio;
    }
  }

  // Accessibility: only include alt for active languages; omit if decorative
  if (meta.decorative) {
    payload.decorative = true;
  } else {
    const langs = activeLangs && activeLangs.length > 0 ? activeLangs : ([primaryLang] as LangCode[]);
    const filteredAlt: Partial<Record<LangCode, string>> = {};
    for (const lang of langs) {
      const text = (meta.alt[lang] ?? '').trim();
      if (text) filteredAlt[lang] = text;
    }
    payload.alt = filteredAlt;
  }

  return payload;
}

/**
 * Build strictly valid OIM MCP `oim_batch_design` payload:
 * { project_id: "<PROJECT_UUID>", creates: [ { id, type: "svg", ... } ] }
 */
export function buildOimBatchDesignPayload(
  svgRawXml: string,
  meta: OimExportMetadata,
  svgRawXmlByLang?: Partial<Record<LangCode, string>>,
  primaryLang: LangCode = 'es',
  activeLangs?: LangCode[]
): OimBatchDesignPayload {
  const shape = buildOimExportPayload(svgRawXml, meta, svgRawXmlByLang, primaryLang, activeLangs);
  return {
    project_id: meta.projectId?.trim() || '<PROJECT_UUID>',
    creates: [shape],
  };
}
