/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  hydrateDocumentFromSvg,
  serializeDocumentToSvg,
  normalizeDocumentCanonical,
  convertLayerToPath,
  groupLayersInTree,
  ungroupLayerInTree,
  createNewDocument,
  resizeCanvasDocument,
  reorderLayerExtremeInTree,
  flipLayersInTree,
  alignLayersToCanvas,
  cloneLayersForClipboard,
  pasteClipboardLayers,
  computeLayerBBox,
  getLayerLocalPivot,
  layerLocalToWorldPoint,
  worldToLayerLocalPoint,
  exportCleanSvg,
} from './document';

test('hydrateDocumentFromSvg and serializeDocumentToSvg round-trip global <svg> attributes accurately', () => {
  const input = `<svg xmlns="http://www.w3.org/2000/svg" id="root-logo" viewBox="0 0 300 120" width="300" height="120" preserveAspectRatio="xMidYMid slice" overflow="hidden" shape-rendering="geometricPrecision" color-interpolation-filters="sRGB" color="var(--oim-primary, #E8FF00)" role="img"><title>OIM Badge</title><desc>Editable graphic</desc><path id="p1" data-oim-role="accent" data-oim-pivot="50 50" d="M10 10L90 10L90 90Z" fill="currentColor" stroke="#38BDF8" stroke-width="2" paint-order="stroke fill"/></svg>`;

  const doc = hydrateDocumentFromSvg(input);
  assert.equal(doc.global.id, 'root-logo');
  assert.deepEqual(doc.global.viewBox, { minX: 0, minY: 0, width: 300, height: 120 });
  assert.equal(doc.global.responsiveMode, false);
  assert.equal(doc.global.preserveAspectRatioAlign, 'xMidYMid');
  assert.equal(doc.global.preserveAspectRatioMeetOrSlice, 'slice');
  assert.equal(doc.global.overflow, 'hidden');
  assert.equal(doc.global.shapeRendering, 'geometricPrecision');
  assert.equal(doc.global.title, 'OIM Badge');
  assert.equal(doc.global.desc, 'Editable graphic');
  assert.equal(doc.layers.length, 1);
  assert.deepEqual(doc.layers[0].pivot, { x: 50, y: 50 });

  const out = serializeDocumentToSvg(doc, { decimalPrecision: 1 });
  assert.ok(out.includes('preserveAspectRatio="xMidYMid slice"'));
  assert.ok(out.includes('overflow="hidden"'));
  assert.ok(out.includes('shape-rendering="geometricPrecision"'));
  assert.ok(out.includes('data-oim-pivot="50 50"'));
  assert.ok(out.includes('<title>OIM Badge</title>'));
  assert.ok(out.includes('<desc>Editable graphic</desc>'));
  assert.ok(out.includes('paint-order="stroke fill"'));
});

test('normalizeDocumentCanonical produces integer 0 0 W H viewBox, baked transforms, and real BBox data-oim-pivot', () => {
  const input = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -20 120 80"><path id="shape-a" d="M-20 -10 L40 -10 L40 30 L-20 30 Z" transform="translate(10 5)" fill="#E8FF00"/></svg>`;
  const doc = hydrateDocumentFromSvg(input);
  const canonical = normalizeDocumentCanonical(doc, { padding: 10, decimalPrecision: 1 });

  assert.equal(canonical.global.viewBox.minX, 0);
  assert.equal(canonical.global.viewBox.minY, 0);
  assert.equal(Number.isInteger(canonical.global.viewBox.width), true);
  assert.equal(Number.isInteger(canonical.global.viewBox.height), true);

  const shape = canonical.layers[0];
  assert.equal(shape.tx, 0);
  assert.equal(shape.ty, 0);
  assert.ok(shape.pivot !== undefined);
  assert.ok(shape.pivot!.x > 0 && shape.pivot!.y > 0);
});

test('convertLayerToPath, groupLayersInTree, and ungroupLayerInTree maintain tree integrity', () => {
  const doc = hydrateDocumentFromSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect id="r1" x="10" y="10" width="30" height="20" fill="#E8FF00"/><circle id="c1" cx="70" cy="50" r="15" fill="#38BDF8"/></svg>`
  );
  const asPath = convertLayerToPath(doc.layers[0]);
  assert.equal(asPath.kind, 'path');
  assert.ok((asPath.d ?? '').startsWith('M10 10'));

  const grouped = groupLayersInTree(doc.layers, ['r1', 'c1']);
  assert.equal(grouped.layers.length, 1);
  assert.equal(grouped.layers[0].kind, 'group');
  assert.equal(grouped.layers[0].children?.length, 2);

  const ungrouped = ungroupLayerInTree(grouped.layers, grouped.groupId!);
  assert.equal(ungrouped.length, 2);
});

test('createNewDocument creates clean empty or outline_template documents with exact integer viewBox', () => {
  const emptyDoc = createNewDocument({ preset: 'ui-icon-24', startMode: 'empty', id: 'my-icon' });
  assert.equal(emptyDoc.layers.length, 0);
  assert.equal(emptyDoc.defsXml, '');
  assert.deepEqual(emptyDoc.global.viewBox, { minX: 0, minY: 0, width: 24, height: 24 });
  assert.equal(emptyDoc.global.id, 'my-icon');
  assert.equal(emptyDoc.global.fill, '');

  const outlineDoc = createNewDocument({
    width: 64.4,
    height: 64.6,
    startMode: 'outline_template',
    responsiveMode: true,
  });
  assert.equal(outlineDoc.layers.length, 0);
  assert.deepEqual(outlineDoc.global.viewBox, { minX: 0, minY: 0, width: 64, height: 65 });
  assert.equal(outlineDoc.global.fill, 'none');
  assert.equal(outlineDoc.global.strokeWidth, '2');
  const xml = serializeDocumentToSvg(outlineDoc);
  assert.ok(xml.includes('viewBox="0 0 64 65"'));
  assert.ok(xml.includes('fill="none"'));
  assert.ok(xml.includes('stroke-width="2"'));
});

test('resizeCanvasDocument supports crop mode with 3x3 anchors and uniform aspect-preserving scale mode', () => {
  const doc = hydrateDocumentFromSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect id="box" x="20" y="20" width="40" height="40" data-oim-pivot="40 40" stroke="#E8FF00" stroke-width="2" fill="#38BDF8"/></svg>`
  );

  // Crop mode with center anchor: +100 width, +100 height => dx=+50, dy=+50
  const croppedCenter = resizeCanvasDocument(doc, {
    width: 200,
    height: 200,
    mode: 'crop',
    anchor: 'c',
  });
  assert.deepEqual(croppedCenter.global.viewBox, { minX: 0, minY: 0, width: 200, height: 200 });
  assert.equal(croppedCenter.layers[0].x, 70);
  assert.equal(croppedCenter.layers[0].y, 70);
  assert.equal(croppedCenter.layers[0].width, 40);
  assert.deepEqual(croppedCenter.layers[0].pivot, { x: 90, y: 90 });

  // Crop mode with SE anchor: dx=+100, dy=+100
  const croppedSE = resizeCanvasDocument(doc, {
    width: 200,
    height: 200,
    mode: 'crop',
    anchor: 'se',
  });
  assert.equal(croppedSE.layers[0].x, 120);
  assert.equal(croppedSE.layers[0].y, 120);

  // Scale mode: 100x100 -> 200x300 uses uniform scale=2 centered (padX=0, padY=50)
  const scaled = resizeCanvasDocument(doc, {
    width: 200,
    height: 300,
    mode: 'scale',
  });
  assert.deepEqual(scaled.global.viewBox, { minX: 0, minY: 0, width: 200, height: 300 });
  assert.equal(scaled.layers[0].x, 40);
  assert.equal(scaled.layers[0].y, 90);
  assert.equal(scaled.layers[0].width, 80);
  assert.equal(scaled.layers[0].height, 80);
  assert.equal(scaled.layers[0].strokeWidth, '4');
  assert.deepEqual(scaled.layers[0].pivot, { x: 80, y: 130 });
});

test('reorderLayerExtremeInTree, flipLayersInTree, alignLayersToCanvas, and clipboard paste work cleanly', () => {
  const doc = hydrateDocumentFromSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect id="a" x="10" y="10" width="20" height="20" fill="#fff"/><path id="b" d="M10 10L50 10L50 30Z" fill="#0f0"/><circle id="c" cx="150" cy="150" r="10" fill="#00f"/></svg>`
  );

  const frontA = reorderLayerExtremeInTree(doc.layers, 'a', 'front');
  assert.deepEqual(
    frontA.map((l) => l.id),
    ['b', 'c', 'a']
  );
  const backC = reorderLayerExtremeInTree(frontA, 'c', 'back');
  assert.deepEqual(
    backC.map((l) => l.id),
    ['c', 'b', 'a']
  );

  const flipped = flipLayersInTree(doc.layers, ['b'], 'h');
  assert.ok(flipped[1].d && flipped[1].d !== doc.layers[1].d);

  const aligned = alignLayersToCanvas(doc, ['a'], 'center-h');
  // a is x=10..30 (cx=20), canvas cx=100 => tx should shift by +80
  assert.equal(aligned.layers[0].tx, 80);

  const clip = cloneLayersForClipboard(doc.layers, ['a']);
  const pasted = pasteClipboardLayers(doc.layers, clip, undefined, { x: 100, y: 100 });
  assert.equal(pasted.layers.length, 4);
  assert.equal(pasted.pastedIds.length, 1);
  assert.notEqual(pasted.pastedIds[0], 'a');
  assert.equal(pasted.layers[3].tx, 80);
  assert.equal(pasted.layers[3].ty, 80);
});

test('pivot-centered scale, rotation, and translation round-trip losslessly and match computeLayerBBox', () => {
  const base = hydrateDocumentFromSvg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect id="sq" x="4" y="4" width="8" height="8" data-oim-pivot="8 8" fill="#38BDF8"/></svg>`
  );
  const transformed = {
    ...base,
    layers: [
      {
        ...base.layers[0],
        tx: 3,
        ty: -2,
        scaleX: 1.5,
        scaleY: 2,
        rotation: 30,
      },
    ],
  };

  const xml = serializeDocumentToSvg(transformed, { decimalPrecision: 3 });
  // Must emit pivot-centered transform rather than origin-centered scale
  assert.ok(xml.includes('translate(-8 -8)'));
  assert.ok(!xml.includes('rx="4"'));

  const rehydrated = hydrateDocumentFromSvg(xml);
  const layer = rehydrated.layers[0];
  assert.ok(Math.abs(layer.tx - 3) < 0.01);
  assert.ok(Math.abs(layer.ty - -2) < 0.01);
  assert.ok(Math.abs(layer.scaleX - 1.5) < 0.01);
  assert.ok(Math.abs(layer.scaleY - 2) < 0.01);
  assert.ok(Math.abs(layer.rotation - 30) < 0.01);

  // Verify local <-> world inverse and computeLayerBBox agreement
  const piv = getLayerLocalPivot(layer);
  assert.deepEqual(piv, { x: 8, y: 8 });
  const localPt = { x: 4, y: 12 };
  const worldPt = layerLocalToWorldPoint(localPt, layer, piv);
  const backLocal = worldToLayerLocalPoint(worldPt, layer, piv);
  assert.ok(Math.abs(backLocal.x - localPt.x) < 0.01);
  assert.ok(Math.abs(backLocal.y - localPt.y) < 0.01);

  // For unrotated scaled rect around pivot (8, 8):
  // x in [4, 12] -> scaled 1.5 around 8 -> [2, 14] -> +tx(3) -> [5, 17]
  // y in [4, 12] -> scaled 2.0 around 8 -> [0, 16] -> +ty(-2) -> [-2, 14]
  const unrotated = { ...layer, rotation: 0 };
  const bbox = computeLayerBBox(unrotated);
  assert.ok(Math.abs(bbox.minX - 5) < 0.01);
  assert.ok(Math.abs(bbox.maxX - 17) < 0.01);
  assert.ok(Math.abs(bbox.minY - -2) < 0.01);
  assert.ok(Math.abs(bbox.maxY - 14) < 0.01);
});



test('hydrate refuses what the core refuses, naming it', () => {
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><mask id="m"/><rect width="9" height="9" mask="url(#m)"/></svg>';
  assert.throws(() => hydrateDocumentFromSvg(xml), /mask/);
});

test('exports an empty document as a valid SVG', () => {
  const svg = exportCleanSvg(createNewDocument({ width: 100, height: 50 } as any));
  assert.ok(!/NaN/.test(svg));
  assert.match(svg, /viewBox="0 0 100 50"/);
});

test('the clean export draws the same as the editing SVG', async () => {
  const { normalizeSvg } = await import('@oim-media/core/v2');
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(30 50 50)"><rect x="20" y="20" width="60" height="30" fill="#f00"/></g></svg>';
  const doc = hydrateDocumentFromSvg(xml);
  const before = normalizeSvg(serializeDocumentToSvg(doc));
  const after = normalizeSvg(exportCleanSvg(doc));
  assert.ok(before.ok && after.ok);
  if (!before.ok || !after.ok) return;
  assert.deepEqual(after.losses, []);
  const box = (r: typeof before) => r.ok ? r.value.paths.map((p) => p.d).join(' ').length > 0 : false;
  assert.ok(box(before) && box(after));
  assert.equal(after.value.paths.length, before.value.paths.length);
});

test('hydrate refuses an SVG the core reads but would partly drop (<text>)', () => {
  const xml = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="9" height="9"/><text x="1" y="5">Hi</text></svg>';
  assert.throws(() => hydrateDocumentFromSvg(xml), /cannot draw/);
});

test("imported defs are rebuilt: scripts, styles, handlers and outside links are dropped, gradients kept", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><script>alert(1)</script><style>*{}</style><linearGradient id="g" onload="alert(2)"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f" style="x:1"/></linearGradient><foreignObject><div/></foreignObject></defs><rect width="5" height="5" fill="url(#g)"/></svg>';
  const defs = hydrateDocumentFromSvg(svg).defsXml;
  assert.doesNotMatch(defs, /script|style|onload|javascript|foreignObject|alert/i);
  assert.ok(defs.includes('<linearGradient id="g">'), defs);
  assert.ok(defs.includes('<stop offset="1" stop-color="#00f"/>'), defs);
});

test("imported defs escape attribute values", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g&quot; onload=&quot;x"><stop offset="0" stop-color="#f00"/></linearGradient></defs><rect width="5" height="5" fill="#000"/></svg>';
  assert.doesNotMatch(hydrateDocumentFromSvg(svg).defsXml, /" onload="/);
});

test("serializer escapes enum-typed attribute values", () => {
  const doc = hydrateDocumentFromSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L5 5"/></svg>');
  const bad = '" onload="alert(1)';
  const evil = { ...doc, global: { ...doc.global, fillRule: bad, overflow: bad, role: bad }, layers: doc.layers.map((l) => ({ ...l, fillRule: bad, strokeLinecap: bad, paintOrder: bad })) } as unknown as typeof doc;
  const out = serializeDocumentToSvg(evil);
  assert.equal(out.includes(`onload="`), false);
});
