/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Shared OpenType / TrueType SFNT tables:
 * head, hhea, maxp, hmtx, vhea, vmtx, OS/2, name, cmap (Format 4 + 12), post.
 */

import type { FontGenConfig } from '../config.js';
import type { BBox, FontGlyph } from '../model.js';
import { ByteWriter, highestPowerOf2 } from './binary.js';

const MAC_EPOCH_OFFSET_SECONDS = 2082844800n; // 1904-01-01 to 1970-01-01

export interface GlobalMetrics {
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
  readonly advanceWidthMax: number;
  readonly minLsb: number;
  readonly minRsb: number;
  readonly xMaxExtent: number;
  readonly advanceHeightMax: number;
  readonly minTsb: number;
  readonly minBsb: number;
  readonly yMaxExtent: number;
  readonly xAvgCharWidth: number;
}

export function computeGlobalMetrics(
  glyphs: readonly FontGlyph[],
  bboxes: readonly (BBox | null)[],
  config: FontGenConfig,
): GlobalMetrics {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  let advanceWidthMax = 0;
  let minLsb = Infinity;
  let minRsb = Infinity;
  let xMaxExtent = -Infinity;
  let advanceHeightMax = 0;
  let minTsb = Infinity;
  let minBsb = Infinity;
  let yMaxExtent = -Infinity;
  let widthSum = 0;
  let widthCount = 0;

  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i]!;
    const b = bboxes[i] ?? null;
    if (g.advanceWidth > advanceWidthMax) advanceWidthMax = g.advanceWidth;
    if (g.advanceHeight > advanceHeightMax) advanceHeightMax = g.advanceHeight;
    if (g.advanceWidth > 0) {
      widthSum += g.advanceWidth;
      widthCount++;
    }
    if (b) {
      if (b.xMin < xMin) xMin = b.xMin;
      if (b.yMin < yMin) yMin = b.yMin;
      if (b.xMax > xMax) xMax = b.xMax;
      if (b.yMax > yMax) yMax = b.yMax;
      const lsb = b.xMin;
      const rsb = g.advanceWidth - b.xMax;
      if (lsb < minLsb) minLsb = lsb;
      if (rsb < minRsb) minRsb = rsb;
      if (b.xMax > xMaxExtent) xMaxExtent = b.xMax;

      const tsb = config.ascender - b.yMax;
      const bsb = g.advanceHeight - (tsb + (b.yMax - b.yMin));
      const yExt = tsb + (b.yMax - b.yMin);
      if (tsb < minTsb) minTsb = tsb;
      if (bsb < minBsb) minBsb = bsb;
      if (yExt > yMaxExtent) yMaxExtent = yExt;
    }
  }

  return {
    xMin: Number.isFinite(xMin) ? xMin : 0,
    yMin: Number.isFinite(yMin) ? yMin : 0,
    xMax: Number.isFinite(xMax) ? xMax : 0,
    yMax: Number.isFinite(yMax) ? yMax : 0,
    advanceWidthMax,
    minLsb: Number.isFinite(minLsb) ? minLsb : 0,
    minRsb: Number.isFinite(minRsb) ? minRsb : 0,
    xMaxExtent: Number.isFinite(xMaxExtent) ? xMaxExtent : 0,
    advanceHeightMax: Math.max(advanceHeightMax, config.unitsPerEm),
    minTsb: Number.isFinite(minTsb) ? minTsb : 0,
    minBsb: Number.isFinite(minBsb) ? minBsb : 0,
    yMaxExtent: Number.isFinite(yMaxExtent) ? yMaxExtent : 0,
    xAvgCharWidth: widthCount > 0 ? Math.round(widthSum / widthCount) : config.unitsPerEm,
  };
}

export function buildHeadTable(
  config: FontGenConfig,
  metrics: GlobalMetrics,
  indexToLocFormat: 0 | 1,
  timestampSeconds: bigint = BigInt(Math.floor(Date.now() / 1000)),
): Buffer {
  const macTime = timestampSeconds + MAC_EPOCH_OFFSET_SECONDS;
  const rev = Number.parseFloat(config.version) || 1.0;
  const w = new ByteWriter(54);
  w.writeUInt16(1); // majorVersion
  w.writeUInt16(0); // minorVersion
  w.writeFixed(rev); // fontRevision
  w.writeUInt32(0); // checkSumAdjustment (patched during packSfnt)
  w.writeUInt32(0x5f0f3cf5); // magicNumber
  w.writeUInt16(0x000b); // flags: baseline=0, lsb=0, integer ppem
  w.writeUInt16(config.unitsPerEm);
  w.writeInt64(macTime); // created
  w.writeInt64(macTime); // modified
  w.writeInt16(metrics.xMin);
  w.writeInt16(metrics.yMin);
  w.writeInt16(metrics.xMax);
  w.writeInt16(metrics.yMax);
  w.writeUInt16(0); // macStyle (Regular)
  w.writeUInt16(8); // lowestRecPPEM
  w.writeInt16(2); // fontDirectionHint
  w.writeInt16(indexToLocFormat);
  w.writeInt16(0); // glyphDataFormat
  return w.toBuffer();
}

export function buildHheaTable(
  config: FontGenConfig,
  metrics: GlobalMetrics,
  numGlyphs: number,
): Buffer {
  const w = new ByteWriter(36);
  w.writeUInt16(1); // majorVersion
  w.writeUInt16(0); // minorVersion
  w.writeInt16(config.ascender);
  w.writeInt16(config.descender);
  w.writeInt16(0); // lineGap
  w.writeUInt16(metrics.advanceWidthMax);
  w.writeInt16(metrics.minLsb);
  w.writeInt16(metrics.minRsb);
  w.writeInt16(metrics.xMaxExtent);
  w.writeInt16(1); // caretSlopeRise
  w.writeInt16(0); // caretSlopeRun
  w.writeInt16(0); // caretOffset
  w.writeInt16(0); // reserved 1
  w.writeInt16(0); // reserved 2
  w.writeInt16(0); // reserved 3
  w.writeInt16(0); // reserved 4
  w.writeInt16(0); // metricDataFormat
  w.writeUInt16(numGlyphs); // numberOfHMetrics
  return w.toBuffer();
}

export function buildHmtxTable(
  glyphs: readonly FontGlyph[],
  bboxes: readonly (BBox | null)[],
): Buffer {
  const w = new ByteWriter(glyphs.length * 4);
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i]!;
    const b = bboxes[i] ?? null;
    w.writeUInt16(g.advanceWidth);
    w.writeInt16(b ? b.xMin : 0);
  }
  return w.toBuffer();
}

export function buildVheaTable(
  config: FontGenConfig,
  metrics: GlobalMetrics,
  numGlyphs: number,
): Buffer {
  const halfEm = Math.round(config.unitsPerEm / 2);
  const w = new ByteWriter(36);
  w.writeUInt32(0x00011000); // version 1.1
  w.writeInt16(halfEm); // vertTypoAscender
  w.writeInt16(-halfEm); // vertTypoDescender
  w.writeInt16(0); // vertTypoLineGap
  w.writeInt16(metrics.advanceHeightMax);
  w.writeInt16(metrics.minTsb);
  w.writeInt16(metrics.minBsb);
  w.writeInt16(metrics.yMaxExtent);
  w.writeInt16(0); // caretSlopeRise
  w.writeInt16(1); // caretSlopeRun
  w.writeInt16(0); // caretOffset
  w.writeInt16(0); // reserved 1
  w.writeInt16(0); // reserved 2
  w.writeInt16(0); // reserved 3
  w.writeInt16(0); // reserved 4
  w.writeInt16(0); // metricDataFormat
  w.writeUInt16(numGlyphs); // numOfLongVerMetrics
  return w.toBuffer();
}

export function buildVmtxTable(
  glyphs: readonly FontGlyph[],
  bboxes: readonly (BBox | null)[],
  config: FontGenConfig,
): Buffer {
  const w = new ByteWriter(glyphs.length * 4);
  for (let i = 0; i < glyphs.length; i++) {
    const g = glyphs[i]!;
    const b = bboxes[i] ?? null;
    w.writeUInt16(g.advanceHeight);
    w.writeInt16(b ? config.ascender - b.yMax : 0);
  }
  return w.toBuffer();
}

export function buildMaxpCffTable(numGlyphs: number): Buffer {
  const w = new ByteWriter(6);
  w.writeUInt32(0x00005000); // version 0.5
  w.writeUInt16(numGlyphs);
  return w.toBuffer();
}

export function buildMaxpTtfTable(numGlyphs: number, maxPoints: number, maxContours: number): Buffer {
  const w = new ByteWriter(32);
  w.writeUInt32(0x00010000); // version 1.0
  w.writeUInt16(numGlyphs);
  w.writeUInt16(maxPoints);
  w.writeUInt16(maxContours);
  w.writeUInt16(0); // maxCompositePoints
  w.writeUInt16(0); // maxCompositeContours
  w.writeUInt16(1); // maxZones
  w.writeUInt16(0); // maxTwilightPoints
  w.writeUInt16(0); // maxStorage
  w.writeUInt16(0); // maxFunctionDefs
  w.writeUInt16(0); // maxInstructionDefs
  w.writeUInt16(0); // maxStackElements
  w.writeUInt16(0); // maxSizeOfInstructions
  w.writeUInt16(0); // maxComponentElements
  w.writeUInt16(0); // maxComponentDepth
  return w.toBuffer();
}

export function buildOs2Table(
  config: FontGenConfig,
  glyphs: readonly FontGlyph[],
  metrics: GlobalMetrics,
): Buffer {
  const codePoints = glyphs
    .map((g) => g.unicode)
    .filter((u): u is number => u !== null && u >= 0);
  const bmpCodes = codePoints.filter((cp) => cp <= 0xffff);
  const firstChar = bmpCodes.length > 0 ? Math.min(...bmpCodes) : 0x0020;
  const lastChar = bmpCodes.length > 0 ? Math.max(...bmpCodes) : 0x0020;
  const [ur1, ur2, ur3, ur4] = computeUnicodeRanges(codePoints);

  const winAscent = Math.max(config.ascender, metrics.yMax, 0);
  const winDescent = Math.max(-config.descender, -metrics.yMin, 0);
  const vendId = config.vendorId.padEnd(4, ' ').slice(0, 4);

  const w = new ByteWriter(96);
  w.writeUInt16(4); // version 4
  w.writeInt16(metrics.xAvgCharWidth);
  w.writeUInt16(400); // usWeightClass (Regular)
  w.writeUInt16(5); // usWidthClass (Medium)
  w.writeUInt16(0); // fsType (Installable embedding)
  w.writeInt16(650); // ySubscriptXSize
  w.writeInt16(600); // ySubscriptYSize
  w.writeInt16(0); // ySubscriptXOffset
  w.writeInt16(75); // ySubscriptYOffset
  w.writeInt16(650); // ySuperscriptXSize
  w.writeInt16(600); // ySuperscriptYSize
  w.writeInt16(0); // ySuperscriptXOffset
  w.writeInt16(350); // ySuperscriptYOffset
  w.writeInt16(50); // yStrikeoutSize
  w.writeInt16(300); // yStrikeoutPosition
  w.writeInt16(0); // sFamilyClass
  // PANOSE (10 bytes): Latin Text, Regular, Monospaced
  for (const b of [2, 0, 5, 9, 0, 0, 0, 0, 0, 0]) {
    w.writeUInt8(b);
  }
  w.writeUInt32(ur1);
  w.writeUInt32(ur2);
  w.writeUInt32(ur3);
  w.writeUInt32(ur4);
  w.writeTag(vendId);
  w.writeUInt16(0x00c0); // fsSelection: REGULAR (bit 6) | USE_TYPO_METRICS (bit 7)
  w.writeUInt16(firstChar);
  w.writeUInt16(lastChar);
  w.writeInt16(config.ascender); // sTypoAscender
  w.writeInt16(config.descender); // sTypoDescender
  w.writeInt16(0); // sTypoLineGap
  w.writeUInt16(winAscent); // usWinAscent
  w.writeUInt16(winDescent); // usWinDescent
  // ulCodePageRange1: Bit 0 (Latin 1 CP1252) | Bit 20 (Traditional Chinese Big5 CP950)
  w.writeUInt32(0x00100001);
  w.writeUInt32(0x00000000); // ulCodePageRange2
  w.writeInt16(500); // sxHeight
  w.writeInt16(720); // sCapHeight
  w.writeUInt16(0); // usDefaultChar (.notdef)
  w.writeUInt16(0x0020); // usBreakChar (space)
  w.writeUInt16(0); // usMaxContext
  return w.toBuffer();
}

export function buildNameTable(config: FontGenConfig): Buffer {
  const uniqueId = `ArthurHsu:${config.postScriptName}:v${config.version}`;
  const fullNameEn = `${config.familyNameEn} ${config.subfamilyNameEn}`;
  const versionStr = `Version ${config.version}`;

  interface NameEntry {
    platformID: number;
    encodingID: number;
    languageID: number;
    nameID: number;
    bytes: Buffer;
  }

  const addWin = (langID: number, nameID: number, text: string): NameEntry => ({
    platformID: 3,
    encodingID: 1,
    languageID: langID,
    nameID,
    bytes: encodeUtf16Be(text),
  });

  const entries: NameEntry[] = [
    // Traditional Chinese (Taiwan, 0x0404)
    addWin(0x0404, 0, config.copyright),
    addWin(0x0404, 1, config.familyNameZhTw),
    addWin(0x0404, 2, config.subfamilyNameZhTw),
    addWin(0x0404, 3, uniqueId),
    addWin(0x0404, 4, config.fullNameZhTw),
    addWin(0x0404, 5, versionStr),
    addWin(0x0404, 6, config.postScriptName),
    addWin(0x0404, 8, config.designerZhTw),
    addWin(0x0404, 9, config.designerZhTw),
    addWin(0x0404, 11, config.vendorUrl),
    addWin(0x0404, 13, config.license),
    addWin(0x0404, 14, config.licenseUrl),
    // English (US, 0x0409)
    addWin(0x0409, 0, config.copyright),
    addWin(0x0409, 1, config.familyNameEn),
    addWin(0x0409, 2, config.subfamilyNameEn),
    addWin(0x0409, 3, uniqueId),
    addWin(0x0409, 4, fullNameEn),
    addWin(0x0409, 5, versionStr),
    addWin(0x0409, 6, config.postScriptName),
    addWin(0x0409, 8, config.designerEn),
    addWin(0x0409, 9, config.designerEn),
    addWin(0x0409, 11, config.vendorUrl),
    addWin(0x0409, 13, config.license),
    addWin(0x0409, 14, config.licenseUrl),
  ];

  entries.sort(
    (a, b) =>
      a.platformID - b.platformID ||
      a.encodingID - b.encodingID ||
      a.languageID - b.languageID ||
      a.nameID - b.nameID,
  );

  const stringData = new ByteWriter(512);
  const recordOffsets: number[] = [];
  for (const e of entries) {
    recordOffsets.push(stringData.length);
    stringData.writeBytes(e.bytes);
  }
  const storageBuf = stringData.toBuffer();

  const headerAndRecordsSize = 6 + entries.length * 12;
  const w = new ByteWriter(headerAndRecordsSize + storageBuf.length);
  w.writeUInt16(0); // format 0
  w.writeUInt16(entries.length);
  w.writeUInt16(headerAndRecordsSize); // stringOffset
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    w.writeUInt16(e.platformID);
    w.writeUInt16(e.encodingID);
    w.writeUInt16(e.languageID);
    w.writeUInt16(e.nameID);
    w.writeUInt16(e.bytes.length);
    w.writeUInt16(recordOffsets[i]!);
  }
  w.writeBytes(storageBuf);
  return w.toBuffer();
}

export function buildCmapTable(glyphs: readonly FontGlyph[]): Buffer {
  const mappings: Array<{ cp: number; gid: number }> = [];
  for (let gid = 0; gid < glyphs.length; gid++) {
    const u = glyphs[gid]!.unicode;
    if (u !== null && u >= 0) {
      mappings.push({ cp: u, gid });
    }
  }
  mappings.sort((a, b) => a.cp - b.cp);

  const format4 = buildCmapFormat4(mappings.filter((m) => m.cp <= 0xffff));
  const format12 = buildCmapFormat12(mappings);

  // 4 encoding records sharing the 2 subtables:
  // (0, 3) -> Format 4, (0, 4) -> Format 12, (3, 1) -> Format 4, (3, 10) -> Format 12
  const headerSize = 4 + 4 * 8;
  const f4Offset = headerSize;
  const f12Offset = f4Offset + format4.length;

  const w = new ByteWriter(f12Offset + format12.length);
  w.writeUInt16(0); // version
  w.writeUInt16(4); // numTables

  w.writeUInt16(0);
  w.writeUInt16(3);
  w.writeUInt32(f4Offset);

  w.writeUInt16(0);
  w.writeUInt16(4);
  w.writeUInt32(f12Offset);

  w.writeUInt16(3);
  w.writeUInt16(1);
  w.writeUInt32(f4Offset);

  w.writeUInt16(3);
  w.writeUInt16(10);
  w.writeUInt32(f12Offset);

  w.writeBytes(format4);
  w.writeBytes(format12);
  return w.toBuffer();
}

export function buildPostFormat3Table(): Buffer {
  const w = new ByteWriter(32);
  w.writeUInt32(0x00030000); // version 3.0
  w.writeFixed(0); // italicAngle
  w.writeInt16(-100); // underlinePosition
  w.writeInt16(50); // underlineThickness
  w.writeUInt32(0); // isFixedPitch (0 because space is half-width)
  w.writeUInt32(0);
  w.writeUInt32(0);
  w.writeUInt32(0);
  w.writeUInt32(0);
  return w.toBuffer();
}

export function buildPostFormat2Table(glyphs: readonly FontGlyph[]): Buffer {
  const w = new ByteWriter(32 + glyphs.length * 10);
  w.writeUInt32(0x00020000); // version 2.0
  w.writeFixed(0); // italicAngle
  w.writeInt16(-100); // underlinePosition
  w.writeInt16(50); // underlineThickness
  w.writeUInt32(0); // isFixedPitch
  w.writeUInt32(0);
  w.writeUInt32(0);
  w.writeUInt32(0);
  w.writeUInt32(0);

  w.writeUInt16(glyphs.length);
  const extraNames: string[] = [];
  const extraMap = new Map<string, number>();

  for (const g of glyphs) {
    if (g.name === '.notdef') {
      w.writeUInt16(0);
    } else if (g.name === 'space') {
      w.writeUInt16(3);
    } else {
      let idx = extraMap.get(g.name);
      if (idx === undefined) {
        idx = 258 + extraNames.length;
        extraMap.set(g.name, idx);
        extraNames.push(g.name);
      }
      w.writeUInt16(idx);
    }
  }

  for (const name of extraNames) {
    const ascii = Buffer.from(name, 'ascii');
    if (ascii.length > 255) {
      throw new Error(`Glyph name exceeds 255 bytes: ${name}`);
    }
    w.writeUInt8(ascii.length);
    w.writeBytes(ascii);
  }
  return w.toBuffer();
}

function buildCmapFormat4(bmp: readonly { cp: number; gid: number }[]): Buffer {
  interface Seg {
    start: number;
    end: number;
    delta: number;
  }
  const segs: Seg[] = [];
  for (const m of bmp) {
    const prev = segs[segs.length - 1];
    if (prev && m.cp === prev.end + 1 && ((m.cp + prev.delta) & 0xffff) === m.gid) {
      prev.end = m.cp;
    } else {
      segs.push({ start: m.cp, end: m.cp, delta: (m.gid - m.cp) & 0xffff });
    }
  }
  // Mandatory terminating sentinel segment.
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });

  const segCount = segs.length;
  const segCountX2 = segCount * 2;
  const maxPow2 = highestPowerOf2(segCount);
  const searchRange = maxPow2 * 2;
  const entrySelector = Math.round(Math.log2(maxPow2));
  const rangeShift = segCountX2 - searchRange;
  const length = 16 + segCount * 8;

  const w = new ByteWriter(length);
  w.writeUInt16(4); // format
  w.writeUInt16(length);
  w.writeUInt16(0); // language
  w.writeUInt16(segCountX2);
  w.writeUInt16(searchRange);
  w.writeUInt16(entrySelector);
  w.writeUInt16(rangeShift);

  for (const s of segs) w.writeUInt16(s.end);
  w.writeUInt16(0); // reservedPad
  for (const s of segs) w.writeUInt16(s.start);
  for (const s of segs) w.writeUInt16(s.delta);
  for (let i = 0; i < segCount; i++) w.writeUInt16(0); // idRangeOffset
  return w.toBuffer();
}

function buildCmapFormat12(mappings: readonly { cp: number; gid: number }[]): Buffer {
  interface Group {
    startCp: number;
    endCp: number;
    startGid: number;
  }
  const groups: Group[] = [];
  for (const m of mappings) {
    const prev = groups[groups.length - 1];
    if (prev && m.cp === prev.endCp + 1 && m.gid === prev.startGid + (m.cp - prev.startCp)) {
      prev.endCp = m.cp;
    } else {
      groups.push({ startCp: m.cp, endCp: m.cp, startGid: m.gid });
    }
  }

  const length = 16 + groups.length * 12;
  const w = new ByteWriter(length);
  w.writeUInt16(12); // format
  w.writeUInt16(0); // reserved
  w.writeUInt32(length);
  w.writeUInt32(0); // language
  w.writeUInt32(groups.length);
  for (const g of groups) {
    w.writeUInt32(g.startCp);
    w.writeUInt32(g.endCp);
    w.writeUInt32(g.startGid);
  }
  return w.toBuffer();
}

function encodeUtf16Be(text: string): Buffer {
  const buf = Buffer.alloc(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    buf.writeUInt16BE(text.charCodeAt(i), i * 2);
  }
  return buf;
}

function computeUnicodeRanges(codePoints: readonly number[]): [number, number, number, number] {
  const bits = [0, 0, 0, 0];
  const setBit = (bit: number): void => {
    const idx = Math.floor(bit / 32);
    const shift = bit % 32;
    bits[idx] = (bits[idx]! | (1 << shift)) >>> 0;
  };
  for (const cp of codePoints) {
    if (cp <= 0x007f) setBit(0); // Basic Latin
    else if (cp <= 0x00ff) setBit(1); // Latin-1 Supplement
    else if (cp >= 0x2000 && cp <= 0x206f) setBit(31); // General Punctuation
    else if (cp >= 0x3000 && cp <= 0x303f) setBit(48); // CJK Symbols and Punctuation
    else if (cp >= 0x3400 && cp <= 0x4dbf) setBit(59); // CJK Unified Ideographs Ext A
    else if (cp >= 0x4e00 && cp <= 0x9fff) setBit(59); // CJK Unified Ideographs
    else if (cp >= 0xff00 && cp <= 0xffef) setBit(68); // Halfwidth and Fullwidth Forms
  }
  return [bits[0]!, bits[1]!, bits[2]!, bits[3]!];
}
