/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { parseViewBox, translateSvgCoordinates } from './svgPipeline';

/**
 * Measure actual rendered bounding box in DOM including stroke widths and <use> extrusion offsets,
 * translate path/shape coordinates so viewBox ALWAYS starts at 0 0
 */
export function normalizeSvgViewBoxInDom(
  svgXml: string,
  padding = 16
): { xml: string; viewBox: { x: number; y: number; width: number; height: number } | null } {
  if (typeof document === 'undefined' || !svgXml.trim()) {
    return { xml: svgXml, viewBox: parseViewBox(svgXml) };
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '-99999px';
  host.style.width = '1200px';
  host.style.height = '1200px';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgXml, 'image/svg+xml');
    const svgEl = doc.documentElement as unknown as SVGSVGElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
      return { xml: svgXml, viewBox: parseViewBox(svgXml) };
    }

    const imported = document.importNode(svgEl, true) as unknown as SVGSVGElement;
    host.appendChild(imported);
    document.body.appendChild(host);

    const graphics = imported.querySelectorAll(
      'path, circle, ellipse, rect, polygon, polyline, line, use'
    );
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    graphics.forEach((el) => {
      if (el.closest('defs, pattern, clipPath, mask')) return;
      if (el.getAttribute('data-oim-texture-overlay') === 'true') return;
      try {
        const gEl = el as unknown as SVGGraphicsElement;
        const bbox = gEl.getBBox();
        if (bbox.width === 0 && bbox.height === 0) return;

        // Account for <use x="" y=""> offsets (browsers vary on whether getBBox includes x/y)
        let ux = 0;
        let uy = 0;
        if (el.tagName.toLowerCase() === 'use') {
          const attrX = parseFloat(el.getAttribute('x') || '0') || 0;
          const attrY = parseFloat(el.getAttribute('y') || '0') || 0;
          // Detect whether getBBox already included x/y by comparing with referenced target bbox
          const ref = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').replace(/^#/, '');
          const target = ref ? imported.getElementById(ref) : null;
          if (target) {
            const tBox = (target as unknown as SVGGraphicsElement).getBBox();
            if (Math.abs(bbox.x - tBox.x) < 0.01 && Math.abs(attrX) > 0.01) ux = attrX;
            if (Math.abs(bbox.y - tBox.y) < 0.01 && Math.abs(attrY) > 0.01) uy = attrY;
          }
        }

        const swAttr = el.getAttribute('stroke-width');
        const sw = swAttr ? parseFloat(swAttr) || 0 : 0;
        const strokePad = sw > 0 ? sw * 0.75 : 0;

        minX = Math.min(minX, bbox.x + ux - strokePad);
        minY = Math.min(minY, bbox.y + uy - strokePad);
        maxX = Math.max(maxX, bbox.x + ux + bbox.width + strokePad);
        maxY = Math.max(maxY, bbox.y + uy + bbox.height + strokePad);
      } catch {
        // Skip unmeasurable nodes
      }
    });

    if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX || maxY <= minY) {
      return { xml: svgXml, viewBox: parseViewBox(svgXml) };
    }

    const hasFilter = Boolean(imported.querySelector('filter'));
    const extraFilterPad = hasFilter ? 8 : 0;
    const totalPad = Math.max(0, padding) + extraFilterPad;

    const dx = -(minX - totalPad);
    const dy = -(minY - totalPad);
    const width = Math.round((maxX - minX + totalPad * 2) * 100) / 100;
    const height = Math.round((maxY - minY + totalPad * 2) * 100) / 100;

    // Translate all coordinates so viewBox ALWAYS starts at 0 0
    const updatedXml = translateSvgCoordinates(svgXml, dx, dy, width, height, 3);
    return {
      xml: updatedXml,
      viewBox: { x: 0, y: 0, width, height },
    };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

function hasVisibleStroke(el: Element): boolean {
  const stroke = (el.getAttribute('stroke') || '').trim().toLowerCase();
  if (!stroke || stroke === 'none' || stroke === 'transparent') return false;
  const swAttr = el.getAttribute('stroke-width');
  if (swAttr !== null && parseFloat(swAttr) <= 0) return false;
  const opacityAttr = el.getAttribute('stroke-opacity');
  if (opacityAttr !== null && parseFloat(opacityAttr) <= 0) return false;
  return true;
}

/**
 * Measure ONLY visible real strokes with getTotalLength(), deduplicating <use> references
 * and ignoring extrusion shadows, <defs> unreferenced paths, and texture overlays
 */
export function measureSvgTotalPathLength(svgXml: string): {
  totalLength: number;
  segmentCount: number;
  maxPathLength: number;
} {
  if (typeof document === 'undefined' || !svgXml.trim()) {
    return { totalLength: 0, segmentCount: 0, maxPathLength: 0 };
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.visibility = 'hidden';

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgXml, 'image/svg+xml');
    const svgEl = doc.documentElement as unknown as SVGSVGElement;
    if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
      return { totalLength: 0, segmentCount: 0, maxPathLength: 0 };
    }

    const imported = document.importNode(svgEl, true) as unknown as SVGSVGElement;
    host.appendChild(imported);
    document.body.appendChild(host);

    const visibleCandidates = Array.from(
      imported.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line, use')
    ).filter((el) => {
      if (el.closest('defs, pattern, clipPath, mask')) return false;
      if (el.closest('[data-oim-extrusion="true"], [data-role="extrusion"]')) return false;
      if (el.getAttribute('data-oim-texture-overlay') === 'true') return false;
      const disp = el.getAttribute('display');
      const vis = el.getAttribute('visibility');
      if (disp === 'none' || vis === 'hidden') return false;
      return true;
    });

    // Prefer visibly stroked elements; fall back to primary filled contours only if no visible strokes exist
    const strokedCandidates = visibleCandidates.filter(hasVisibleStroke);
    const targetsToMeasure = strokedCandidates.length > 0 ? strokedCandidates : visibleCandidates;

    let totalLength = 0;
    let maxPathLength = 0;
    let segmentCount = 0;
    const measuredDefIds = new Set<string>();

    for (const el of targetsToMeasure) {
      let geom: SVGGeometryElement | null = null;
      if (el.tagName.toLowerCase() === 'use') {
        const ref = (el.getAttribute('href') || el.getAttribute('xlink:href') || '').replace(/^#/, '');
        if (!ref || measuredDefIds.has(ref)) continue;
        measuredDefIds.add(ref);
        const refNode = imported.getElementById(ref);
        if (refNode && typeof (refNode as unknown as SVGGeometryElement).getTotalLength === 'function') {
          geom = refNode as unknown as SVGGeometryElement;
        }
      } else if (typeof (el as unknown as SVGGeometryElement).getTotalLength === 'function') {
        geom = el as unknown as SVGGeometryElement;
      }

      if (!geom) continue;
      try {
        const len = geom.getTotalLength();
        if (Number.isFinite(len) && len > 0) {
          totalLength += len;
          maxPathLength = Math.max(maxPathLength, len);
          segmentCount++;
        }
      } catch {
        // ignore unmeasurable element
      }
    }

    return {
      totalLength: Math.round(totalLength * 10) / 10,
      segmentCount,
      maxPathLength: Math.round(maxPathLength * 10) / 10,
    };
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

/**
 * Rasterize current SVG to PNG on an offscreen Canvas 2D and inspect 4 edges for clipping
 */
export async function rasterizeSvgToPng(
  svgXml: string,
  width = 800,
  height = 420,
  background: 'checkerboard' | 'dark' | 'light' = 'checkerboard'
): Promise<{
  dataUrl: string;
  base64: string;
  width: number;
  height: number;
  edgeWarnings: string[];
}> {
  const vb = parseViewBox(svgXml);
  const aspect = vb && vb.height > 0 ? vb.width / vb.height : width / height;
  const targetW = width;
  const targetH = Math.max(240, Math.min(800, Math.round(targetW / Math.max(0.4, Math.min(4.5, aspect)))));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D no disponible en este navegador.');
  }

  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = targetW;
  alphaCanvas.height = targetH;
  const alphaCtx = alphaCanvas.getContext('2d');

  let renderXml = svgXml;
  if (!/\bxmlns\s*=/i.test(renderXml)) {
    renderXml = renderXml.replace(/<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  renderXml = renderXml.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const cleaned = attrs
      .replace(/\s+\bwidth\s*=\s*["'][^"']*["']/gi, '')
      .replace(/\s+\bheight\s*=\s*["'][^"']*["']/gi, '');
    return `<svg${cleaned} width="${targetW}" height="${targetH}">`;
  });

  const blob = new Blob([renderXml], { type: 'image/svg+xml;charset=utf-8' });
  const blobUrl = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo rasterizar el SVG en Canvas 2D.'));
      el.src = blobUrl;
    });

    if (background === 'dark') {
      ctx.fillStyle = '#0B0D12';
      ctx.fillRect(0, 0, targetW, targetH);
    } else if (background === 'light') {
      ctx.fillStyle = '#F4F6FA';
      ctx.fillRect(0, 0, targetW, targetH);
    } else {
      const tile = 16;
      for (let y = 0; y < targetH; y += tile) {
        for (let x = 0; x < targetW; x += tile) {
          ctx.fillStyle = (x / tile + y / tile) % 2 === 0 ? '#151924' : '#1E2434';
          ctx.fillRect(x, y, tile, tile);
        }
      }
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    const edgeWarnings: string[] = [];
    if (alphaCtx) {
      alphaCtx.clearRect(0, 0, targetW, targetH);
      alphaCtx.drawImage(img, 0, 0, targetW, targetH);
      const data = alphaCtx.getImageData(0, 0, targetW, targetH).data;
      const alphaAt = (x: number, y: number) => data[(y * targetW + x) * 4 + 3];

      let topTouch = false;
      let bottomTouch = false;
      let leftTouch = false;
      let rightTouch = false;

      for (let x = 0; x < targetW; x += 2) {
        if (alphaAt(x, 1) > 20) topTouch = true;
        if (alphaAt(x, targetH - 2) > 20) bottomTouch = true;
      }
      for (let y = 0; y < targetH; y += 2) {
        if (alphaAt(1, y) > 20) leftTouch = true;
        if (alphaAt(targetW - 2, y) > 20) rightTouch = true;
      }

      if (topTouch) edgeWarnings.push('Posible recorte en borde SUPERIOR');
      if (bottomTouch) edgeWarnings.push('Posible recorte en borde INFERIOR');
      if (leftTouch) edgeWarnings.push('Posible recorte en borde IZQUIERDO');
      if (rightTouch) edgeWarnings.push('Posible recorte en borde DERECHO');
    }

    if (edgeWarnings.length > 0) {
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, targetW - 4, targetH - 4);
    }

    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
    return { dataUrl, base64, width: targetW, height: targetH, edgeWarnings };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
