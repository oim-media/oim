/**
 * @license
 * Copyright (c) 2026 Xue Studios LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import type { KerningData } from '../schema/types.js';

class BinaryWriter {
  private buf: number[] = [];

  get length(): number {
    return this.buf.length;
  }

  uint16(v: number): void {
    if (!Number.isInteger(v) || v < 0 || v > 0xffff) {
      throw new RangeError(`uint16 out of range: ${v}`);
    }
    this.buf.push((v >>> 8) & 0xff, v & 0xff);
  }

  int16(v: number): void {
    if (!Number.isInteger(v) || v < -0x8000 || v > 0x7fff) {
      throw new RangeError(`int16 out of range: ${v}`);
    }
    const u = v < 0 ? v + 0x10000 : v;
    this.buf.push((u >>> 8) & 0xff, u & 0xff);
  }

  uint32(v: number): void {
    if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) {
      throw new RangeError(`uint32 out of range: ${v}`);
    }
    this.buf.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  tag(s: string): void {
    if (s.length !== 4) throw new Error(`OpenType tag must be 4 ASCII chars, got "${s}"`);
    for (let i = 0; i < 4; i++) {
      this.buf.push(s.charCodeAt(i) & 0xff);
    }
  }

  bytes(data: Uint8Array): void {
    for (let i = 0; i < data.length; i++) {
      this.buf.push(data[i]);
    }
  }

  patchUint16(offset: number, v: number): void {
    if (!Number.isInteger(v) || v < 0 || v > 0xffff) {
      throw new RangeError(`GPOS 16-bit offset overflow: ${v} at byte ${offset}`);
    }
    this.buf[offset] = (v >>> 8) & 0xff;
    this.buf[offset + 1] = v & 0xff;
  }

  toUint8Array(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

function buildCoverageFormat1(sortedGlyphIds: readonly number[]): Uint8Array {
  const w = new BinaryWriter();
  w.uint16(1); // coverageFormat = 1
  w.uint16(sortedGlyphIds.length);
  for (const gid of sortedGlyphIds) {
    w.uint16(gid);
  }
  return w.toUint8Array();
}

function buildClassDefFormat2(glyphToClass: ReadonlyMap<number, number>): Uint8Array {
  const entries = [...glyphToClass.entries()]
    .filter(([, cls]) => cls > 0)
    .sort((a, b) => a[0] - b[0]);

  const ranges: Array<{ start: number; end: number; cls: number }> = [];
  for (const [gid, cls] of entries) {
    const last = ranges[ranges.length - 1];
    if (last && last.cls === cls && gid === last.end + 1) {
      last.end = gid;
    } else {
      ranges.push({ start: gid, end: gid, cls });
    }
  }

  const w = new BinaryWriter();
  w.uint16(2); // classFormat = 2
  w.uint16(ranges.length);
  for (const r of ranges) {
    w.uint16(r.start);
    w.uint16(r.end);
    w.uint16(r.cls);
  }
  return w.toUint8Array();
}

/**
 * Build one or more PairPos Format 1 subtables (individual glyph pairs),
 * automatically chunking before any internal 16-bit offset can exceed 65535.
 */
function buildPairPosFormat1Subtables(
  pairSets: ReadonlyArray<{ firstGid: number; pairs: ReadonlyArray<{ secondGid: number; value: number }> }>
): Uint8Array[] {
  if (pairSets.length === 0) return [];

  // Keep every Format 1 subtable strictly below 56 KB so coverageOffset and every
  // pairSetOffset fit safely inside uint16 (<= 65535).
  const MAX_SUBTABLE_BYTES = 56000;
  const subtables: Uint8Array[] = [];

  let chunk: typeof pairSets extends ReadonlyArray<infer T> ? T[] : never = [];
  let estBytes = 10; // header

  const flush = () => {
    if (chunk.length === 0) return;
    const covBytes = buildCoverageFormat1(chunk.map((c) => c.firstGid));
    const pairSetBlobs = chunk.map((c) => {
      const pw = new BinaryWriter();
      pw.uint16(c.pairs.length);
      for (const p of c.pairs) {
        pw.uint16(p.secondGid);
        pw.int16(p.value); // valueFormat1 = 0x0004 (XAdvance)
      }
      return pw.toUint8Array();
    });

    const w = new BinaryWriter();
    w.uint16(1); // posFormat = 1
    const covOffsetPos = w.length;
    w.uint16(0); // coverageOffset placeholder
    w.uint16(0x0004); // valueFormat1 = XAdvance
    w.uint16(0x0000); // valueFormat2 = none
    w.uint16(chunk.length); // pairSetCount

    const pairSetOffsetPositions: number[] = [];
    for (let i = 0; i < chunk.length; i++) {
      pairSetOffsetPositions.push(w.length);
      w.uint16(0);
    }

    w.patchUint16(covOffsetPos, w.length);
    w.bytes(covBytes);

    for (let i = 0; i < pairSetBlobs.length; i++) {
      w.patchUint16(pairSetOffsetPositions[i], w.length);
      w.bytes(pairSetBlobs[i]);
    }

    subtables.push(w.toUint8Array());
    chunk = [];
    estBytes = 10;
  };

  for (const ps of pairSets) {
    // Cost of adding this PairSet: 2 (pairSetOffset) + 2 (coverage entry) + 2 + 4 * pairs.length
    const itemBytes = 2 + 2 + 2 + 4 * ps.pairs.length;
    if (chunk.length > 0 && estBytes + itemBytes > MAX_SUBTABLE_BYTES) {
      flush();
    }
    chunk.push(ps);
    estBytes += itemBytes;
  }
  flush();

  return subtables;
}

/**
 * Build a PairPos Format 2 subtable (class-based kerning matrix).
 */
function buildPairPosFormat2Subtable(
  kerning: KerningData,
  glyphIdMap: ReadonlyMap<string, number>
): Uint8Array | null {
  if (kerning.classPairs.length === 0) return null;

  // Map class names to 1-based class IDs (class 0 is the implicit "unclassed" class).
  const leftNameToId = new Map<string, number>();
  const leftGlyphToClass = new Map<number, number>();
  let nextLeft = 1;
  for (const cls of kerning.leftClasses) {
    const validGids = cls.members
      .map((m) => glyphIdMap.get(m))
      .filter((gid): gid is number => gid !== undefined && !leftGlyphToClass.has(gid));
    if (validGids.length === 0) continue;
    const id = nextLeft++;
    leftNameToId.set(cls.name, id);
    for (const gid of validGids) leftGlyphToClass.set(gid, id);
  }

  const rightNameToId = new Map<string, number>();
  const rightGlyphToClass = new Map<number, number>();
  let nextRight = 1;
  for (const cls of kerning.rightClasses) {
    const validGids = cls.members
      .map((m) => glyphIdMap.get(m))
      .filter((gid): gid is number => gid !== undefined && !rightGlyphToClass.has(gid));
    if (validGids.length === 0) continue;
    const id = nextRight++;
    rightNameToId.set(cls.name, id);
    for (const gid of validGids) rightGlyphToClass.set(gid, id);
  }

  const class1Count = nextLeft;
  const class2Count = nextRight;
  if (class1Count <= 1 || class2Count <= 1) return null;

  // Populate class1Count x class2Count int16 matrix
  const matrix = new Int16Array(class1Count * class2Count);
  let nonZero = 0;
  for (const cp of kerning.classPairs) {
    const c1 = leftNameToId.get(cp.leftClass);
    const c2 = rightNameToId.get(cp.rightClass);
    const val = Math.round(cp.value);
    if (c1 !== undefined && c2 !== undefined && val !== 0) {
      matrix[c1 * class2Count + c2] = val;
      nonZero++;
    }
  }
  if (nonZero === 0) return null;

  const coveredLeftGids = [...leftGlyphToClass.keys()].sort((a, b) => a - b);
  const covBytes = buildCoverageFormat1(coveredLeftGids);
  const classDef1Bytes = buildClassDefFormat2(leftGlyphToClass);
  const classDef2Bytes = buildClassDefFormat2(rightGlyphToClass);

  const w = new BinaryWriter();
  w.uint16(2); // posFormat = 2
  const covOffsetPos = w.length;
  w.uint16(0); // coverageOffset
  w.uint16(0x0004); // valueFormat1 = XAdvance
  w.uint16(0x0000); // valueFormat2 = none
  const cd1OffsetPos = w.length;
  w.uint16(0); // classDef1Offset
  const cd2OffsetPos = w.length;
  w.uint16(0); // classDef2Offset
  w.uint16(class1Count);
  w.uint16(class2Count);

  for (let i = 0; i < matrix.length; i++) {
    w.int16(matrix[i]);
  }

  w.patchUint16(covOffsetPos, w.length);
  w.bytes(covBytes);
  w.patchUint16(cd1OffsetPos, w.length);
  w.bytes(classDef1Bytes);
  w.patchUint16(cd2OffsetPos, w.length);
  w.bytes(classDef2Bytes);

  return w.toUint8Array();
}

function buildScriptList(): Uint8Array {
  // Two ScriptRecords sorted alphabetically by tag: 'DFLT' then 'latn',
  // both pointing to a single DefaultLangSys referencing feature index 0 ('kern').
  const w = new BinaryWriter();
  w.uint16(2); // scriptCount

  // ScriptRecord 0: DFLT
  w.tag('DFLT');
  const dfltOffPos = w.length;
  w.uint16(0);

  // ScriptRecord 1: latn
  w.tag('latn');
  const latnOffPos = w.length;
  w.uint16(0);

  // Shared ScriptTable (defaultLangSysOffset = 4, langSysCount = 0) followed immediately by LangSysTable
  const scriptTableOff = w.length;
  w.patchUint16(dfltOffPos, scriptTableOff);
  w.patchUint16(latnOffPos, scriptTableOff);

  w.uint16(4); // defaultLangSysOffset (relative to ScriptTable)
  w.uint16(0); // langSysCount

  // LangSysTable
  w.uint16(0); // lookupOrderOffset (reserved = 0)
  w.uint16(0xffff); // requiredFeatureIndex (none)
  w.uint16(1); // featureIndexCount
  w.uint16(0); // featureIndices[0] = 0 ('kern')

  return w.toUint8Array();
}

function buildFeatureList(lookupCount: number): Uint8Array {
  const w = new BinaryWriter();
  w.uint16(1); // featureCount
  w.tag('kern');
  const featOffPos = w.length;
  w.uint16(0);

  w.patchUint16(featOffPos, w.length);
  w.uint16(0); // featureParamsOffset (NULL)
  w.uint16(lookupCount);
  for (let i = 0; i < lookupCount; i++) {
    w.uint16(i);
  }
  return w.toUint8Array();
}

/**
 * Build a LookupList containing a single PairPos lookup (LookupType 2), or
 * automatically promote to Extension Positioning (LookupType 9, 32-bit offsets)
 * when the total subtable payload would overflow uint16 subtableOffsets.
 */
function buildLookupList(subtables: readonly Uint8Array[]): { bytes: Uint8Array; usedExtension: boolean } {
  const headerSize = 6 + 2 * subtables.length;
  const totalPayload = subtables.reduce((sum, s) => sum + s.length, 0);
  // Check whether the last subtable offset fits comfortably inside uint16 (< 65000).
  const lastDirectOffset = headerSize + totalPayload - (subtables[subtables.length - 1]?.length ?? 0);
  const useExtension = lastDirectOffset > 64000;

  const w = new BinaryWriter();
  w.uint16(1); // lookupCount = 1
  w.uint16(4); // lookupOffsets[0] = 4 (right after count + offset)

  const lookupStart = w.length;
  if (!useExtension) {
    // Direct PairPos Lookup (LookupType = 2)
    w.uint16(2); // lookupType = PairPos
    w.uint16(0); // lookupFlag
    w.uint16(subtables.length); // subTableCount
    const offPositions: number[] = [];
    for (let i = 0; i < subtables.length; i++) {
      offPositions.push(w.length);
      w.uint16(0);
    }
    for (let i = 0; i < subtables.length; i++) {
      w.patchUint16(offPositions[i], w.length - lookupStart);
      w.bytes(subtables[i]);
    }
  } else {
    // Extension Positioning Lookup (LookupType = 9) with 32-bit extensionOffset per subtable.
    // All ExtensionPosFormat1 headers (8 bytes each) sit right after the Lookup header so
    // their uint16 subtableOffsets stay tiny, while each header jumps via uint32 to its PairPos subtable.
    w.uint16(9); // lookupType = Extension Positioning
    w.uint16(0); // lookupFlag
    w.uint16(subtables.length);
    const subtableOffPositions: number[] = [];
    for (let i = 0; i < subtables.length; i++) {
      subtableOffPositions.push(w.length);
      w.uint16(0);
    }

    const extHeaderStarts: number[] = [];
    const extOffsetPatchPositions: number[] = [];
    for (let i = 0; i < subtables.length; i++) {
      const extStart = w.length;
      extHeaderStarts.push(extStart);
      w.patchUint16(subtableOffPositions[i], extStart - lookupStart);
      w.uint16(1); // posFormat = 1
      w.uint16(2); // extensionLookupType = 2 (PairPos)
      extOffsetPatchPositions.push(w.length);
      w.uint32(0); // 32-bit extensionOffset relative to extStart
    }

    const outPrefix = w.toUint8Array();
    // Compute exact byte offsets for each subtable and patch 32-bit offsets.
    let cursor = outPrefix.length;
    const offsets: number[] = [];
    for (const s of subtables) {
      offsets.push(cursor);
      cursor += s.length;
    }

    const total = new Uint8Array(cursor);
    total.set(outPrefix, 0);
    const dv = new DataView(total.buffer, total.byteOffset, total.byteLength);
    for (let i = 0; i < subtables.length; i++) {
      const rel = offsets[i] - extHeaderStarts[i];
      dv.setUint32(extOffsetPatchPositions[i], rel, false);
      total.set(subtables[i], offsets[i]);
    }
    return { bytes: total, usedExtension: true };
  }

  return { bytes: w.toUint8Array(), usedExtension: false };
}

export interface GposBuildResult {
  bytes: Uint8Array;
  format1SubtableCount: number;
  hasFormat2Subtable: boolean;
  usedExtension: boolean;
}

/**
 * Compile `KerningData` (individual pairs + class pairs) into a spec-compliant
 * binary OpenType `GPOS` v1.0 table with `DFLT` and `latn` scripts and `kern` feature.
 *
 * Format 1 subtables (individual pair exceptions) precede Format 2 (class pairs) inside
 * the same PairPos lookup so individual pairs override class pairs without double-kerning.
 */
export function buildGposTable(
  kerning: KerningData,
  glyphIdMap: ReadonlyMap<string, number>
): GposBuildResult | null {
  // Group individual pairs by firstGid, deduplicating and sorting strictly by glyph ID.
  const byFirst = new Map<number, Map<number, number>>();
  for (const p of kerning.pairs) {
    const val = Math.round(p.value);
    if (val === 0 && !p.manual) continue;
    const g1 = glyphIdMap.get(p.left);
    const g2 = glyphIdMap.get(p.right);
    if (g1 === undefined || g2 === undefined) continue;
    let inner = byFirst.get(g1);
    if (!inner) {
      inner = new Map<number, number>();
      byFirst.set(g1, inner);
    }
    inner.set(g2, val);
  }

  const pairSets = [...byFirst.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([firstGid, inner]) => ({
      firstGid,
      pairs: [...inner.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([secondGid, value]) => ({ secondGid, value })),
    }));

  const format1Subtables = buildPairPosFormat1Subtables(pairSets);
  const format2Subtable = buildPairPosFormat2Subtable(kerning, glyphIdMap);

  const subtables: Uint8Array[] = [...format1Subtables];
  if (format2Subtable) subtables.push(format2Subtable);

  if (subtables.length === 0) return null;

  const scriptList = buildScriptList();
  const featureList = buildFeatureList(1);
  const { bytes: lookupList, usedExtension } = buildLookupList(subtables);

  const w = new BinaryWriter();
  w.uint16(1); // majorVersion
  w.uint16(0); // minorVersion
  const scriptOffPos = w.length;
  w.uint16(0);
  const featureOffPos = w.length;
  w.uint16(0);
  const lookupOffPos = w.length;
  w.uint16(0);

  w.patchUint16(scriptOffPos, w.length);
  w.bytes(scriptList);
  w.patchUint16(featureOffPos, w.length);
  w.bytes(featureList);
  w.patchUint16(lookupOffPos, w.length);
  w.bytes(lookupList);

  return {
    bytes: w.toUint8Array(),
    format1SubtableCount: format1Subtables.length,
    hasFormat2Subtable: format2Subtable !== null,
    usedExtension,
  };
}
