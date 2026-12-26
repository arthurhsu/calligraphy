/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Compact Font Format (CFF v1.0) + Type 2 CharStrings encoder for OTF output.
 */

import type { FontGenConfig } from '../config.js';
import type { BBox, CubicContour, FontGlyph } from '../model.js';
import { computeCubicBBox } from '../geometry/winding.js';
import { ByteWriter } from './binary.js';

const STANDARD_STRING_COUNT = 391; // CFF spec standard strings 0..390

export interface CffBuildResult {
  readonly cff: Buffer;
  readonly bboxes: readonly (BBox | null)[];
}

export function buildCffTable(config: FontGenConfig, glyphs: readonly FontGlyph[]): CffBuildResult {
  const bboxes = glyphs.map((g) => computeCubicBBox(g.cubicContours));
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const b of bboxes) {
    if (!b) continue;
    if (b.xMin < xMin) xMin = b.xMin;
    if (b.yMin < yMin) yMin = b.yMin;
    if (b.xMax > xMax) xMax = b.xMax;
    if (b.yMax > yMax) yMax = b.yMax;
  }
  const fontBBox: [number, number, number, number] = Number.isFinite(xMin)
    ? [xMin, yMin, xMax, yMax]
    : [0, 0, 0, 0];

  // String table (SID >= 391). Standard SIDs: 1 = 'space', 0 = '.notdef'.
  const customStrings: string[] = [];
  const stringMap = new Map<string, number>();
  const getSid = (str: string): number => {
    if (str === '.notdef') return 0;
    if (str === 'space') return 1;
    let sid = stringMap.get(str);
    if (sid === undefined) {
      sid = STANDARD_STRING_COUNT + customStrings.length;
      stringMap.set(str, sid);
      customStrings.push(str);
    }
    return sid;
  };

  const versionSid = getSid(config.version);
  const copyrightSid = getSid(config.copyright);
  const fullNameSid = getSid(`${config.familyNameEn} ${config.subfamilyNameEn}`);
  const familyNameSid = getSid(config.familyNameEn);
  const weightSid = getSid(config.subfamilyNameEn);

  const charsetSids: number[] = [];
  for (let i = 1; i < glyphs.length; i++) {
    charsetSids.push(getSid(glyphs[i]!.name));
  }

  const defaultWidthX = config.unitsPerEm;
  const nominalWidthX = config.unitsPerEm;
  const charStrings = glyphs.map((g) => encodeType2CharString(g, defaultWidthX, nominalWidthX));

  const header = Buffer.from([1, 0, 4, 4]);
  const nameIndex = encodeIndex([Buffer.from(config.postScriptName, 'ascii')]);
  const stringIndex = encodeIndex(customStrings.map((s) => Buffer.from(s, 'ascii')));
  const globalSubrIndex = encodeIndex([]);
  const charsetBuf = encodeCharsetFormat0(charsetSids);
  const charStringsIndex = encodeIndex(charStrings);
  const privateDict = encodePrivateDict(defaultWidthX, nominalWidthX);

  // Two-pass Top DICT assembly using fixed 5-byte int32 placeholders for offsets.
  const buildTopDict = (
    charsetOff: number,
    charStringsOff: number,
    privateOff: number,
  ): Buffer => {
    const w = new ByteWriter(128);
    writeDictInt(w, versionSid);
    w.writeUInt8(0); // version
    writeDictInt(w, copyrightSid);
    w.writeUInt8(12);
    w.writeUInt8(0); // Copyright
    writeDictInt(w, fullNameSid);
    w.writeUInt8(2); // FullName
    writeDictInt(w, familyNameSid);
    w.writeUInt8(3); // FamilyName
    writeDictInt(w, weightSid);
    w.writeUInt8(4); // Weight
    for (const v of fontBBox) writeDictInt(w, v);
    w.writeUInt8(5); // FontBBox
    writeDictInt32(w, charsetOff);
    w.writeUInt8(15); // charset
    writeDictInt32(w, charStringsOff);
    w.writeUInt8(17); // CharStrings
    writeDictInt32(w, privateDict.length);
    writeDictInt32(w, privateOff);
    w.writeUInt8(18); // Private
    return w.toBuffer();
  };

  const dummyTopDictIndex = encodeIndex([buildTopDict(0, 0, 0)]);
  const prefixSize =
    header.length +
    nameIndex.length +
    dummyTopDictIndex.length +
    stringIndex.length +
    globalSubrIndex.length;

  const charsetOffset = prefixSize;
  const charStringsOffset = charsetOffset + charsetBuf.length;
  const privateOffset = charStringsOffset + charStringsIndex.length;

  const finalTopDictIndex = encodeIndex([
    buildTopDict(charsetOffset, charStringsOffset, privateOffset),
  ]);
  if (finalTopDictIndex.length !== dummyTopDictIndex.length) {
    throw new Error('Internal CFF Top DICT size mismatch.');
  }

  return {
    cff: Buffer.concat([
      header,
      nameIndex,
      finalTopDictIndex,
      stringIndex,
      globalSubrIndex,
      charsetBuf,
      charStringsIndex,
      privateDict,
    ]),
    bboxes,
  };
}

function encodeType2CharString(
  glyph: FontGlyph,
  defaultWidthX: number,
  nominalWidthX: number,
): Buffer {
  const w = new ByteWriter(64);
  if (glyph.advanceWidth !== defaultWidthX) {
    writeCsInt(w, glyph.advanceWidth - nominalWidthX);
  }

  let curX = 0;
  let curY = 0;

  for (const contour of glyph.cubicContours) {
    encodeCubicContour(w, contour, {
      get x() {
        return curX;
      },
      set x(v: number) {
        curX = v;
      },
      get y() {
        return curY;
      },
      set y(v: number) {
        curY = v;
      },
    });
  }

  w.writeUInt8(14); // endchar
  return w.toBuffer();
}

function encodeCubicContour(
  w: ByteWriter,
  contour: CubicContour,
  cursor: { x: number; y: number },
): void {
  const mdx = contour.startX - cursor.x;
  const mdy = contour.startY - cursor.y;
  writeCsInt(w, mdx);
  writeCsInt(w, mdy);
  w.writeUInt8(21); // rmoveto
  cursor.x = contour.startX;
  cursor.y = contour.startY;

  for (const cmd of contour.cmds) {
    if (cmd.type === 'L') {
      const dx = cmd.x - cursor.x;
      const dy = cmd.y - cursor.y;
      if (dx === 0 && dy === 0) continue;
      writeCsInt(w, dx);
      writeCsInt(w, dy);
      w.writeUInt8(5); // rlineto
      cursor.x = cmd.x;
      cursor.y = cmd.y;
    } else {
      const dx1 = cmd.x1 - cursor.x;
      const dy1 = cmd.y1 - cursor.y;
      const dx2 = cmd.x2 - cmd.x1;
      const dy2 = cmd.y2 - cmd.y1;
      const dx3 = cmd.x - cmd.x2;
      const dy3 = cmd.y - cmd.y2;
      writeCsInt(w, dx1);
      writeCsInt(w, dy1);
      writeCsInt(w, dx2);
      writeCsInt(w, dy2);
      writeCsInt(w, dx3);
      writeCsInt(w, dy3);
      w.writeUInt8(8); // rrcurveto
      cursor.x = cmd.x;
      cursor.y = cmd.y;
    }
  }
}

function encodePrivateDict(defaultWidthX: number, nominalWidthX: number): Buffer {
  const w = new ByteWriter(16);
  writeDictInt(w, defaultWidthX);
  w.writeUInt8(20); // defaultWidthX
  writeDictInt(w, nominalWidthX);
  w.writeUInt8(21); // nominalWidthX
  return w.toBuffer();
}

function encodeCharsetFormat0(sids: readonly number[]): Buffer {
  const w = new ByteWriter(1 + sids.length * 2);
  w.writeUInt8(0); // format 0
  for (const sid of sids) {
    w.writeUInt16(sid);
  }
  return w.toBuffer();
}

function encodeIndex(items: readonly Buffer[]): Buffer {
  if (items.length === 0) {
    return Buffer.from([0, 0]);
  }
  let totalLen = 0;
  for (const it of items) totalLen += it.length;
  const maxOff = totalLen + 1;
  const offSize = maxOff <= 0xff ? 1 : maxOff <= 0xffff ? 2 : maxOff <= 0xffffff ? 3 : 4;

  const w = new ByteWriter(3 + (items.length + 1) * offSize + totalLen);
  w.writeUInt16(items.length);
  w.writeUInt8(offSize);

  let off = 1;
  writeOffset(w, off, offSize);
  for (const it of items) {
    off += it.length;
    writeOffset(w, off, offSize);
  }
  for (const it of items) {
    w.writeBytes(it);
  }
  return w.toBuffer();
}

function writeOffset(w: ByteWriter, value: number, offSize: number): void {
  for (let shift = (offSize - 1) * 8; shift >= 0; shift -= 8) {
    w.writeUInt8((value >>> shift) & 0xff);
  }
}

function writeDictInt(w: ByteWriter, v: number): void {
  if (v >= -107 && v <= 107) {
    w.writeUInt8(v + 139);
  } else if (v >= 108 && v <= 1131) {
    const adj = v - 108;
    w.writeUInt8((adj >> 8) + 247);
    w.writeUInt8(adj & 0xff);
  } else if (v >= -1131 && v <= -108) {
    const adj = -v - 108;
    w.writeUInt8((adj >> 8) + 251);
    w.writeUInt8(adj & 0xff);
  } else if (v >= -32768 && v <= 32767) {
    w.writeUInt8(28);
    w.writeInt16(v);
  } else {
    writeDictInt32(w, v);
  }
}

function writeDictInt32(w: ByteWriter, v: number): void {
  w.writeUInt8(29);
  w.writeInt32(v);
}

function writeCsInt(w: ByteWriter, v: number): void {
  if (v >= -107 && v <= 107) {
    w.writeUInt8(v + 139);
  } else if (v >= 108 && v <= 1131) {
    const adj = v - 108;
    w.writeUInt8((adj >> 8) + 247);
    w.writeUInt8(adj & 0xff);
  } else if (v >= -1131 && v <= -108) {
    const adj = -v - 108;
    w.writeUInt8((adj >> 8) + 251);
    w.writeUInt8(adj & 0xff);
  } else if (v >= -32768 && v <= 32767) {
    w.writeUInt8(28);
    w.writeInt16(v);
  } else {
    throw new Error(`Type 2 CharString integer out of int16 range: ${v}`);
  }
}
