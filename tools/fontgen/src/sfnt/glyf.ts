/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * TrueType glyf and loca (long format 1) binary table encoder.
 */

import type { BBox, FontGlyph, QuadContour } from '../model.js';
import { computeQuadBBox } from '../geometry/winding.js';
import { ByteWriter } from './binary.js';

const FLAG_ON_CURVE = 0x01;
const FLAG_X_SHORT = 0x02;
const FLAG_Y_SHORT = 0x04;
const FLAG_X_SAME_OR_POS = 0x10;
const FLAG_Y_SAME_OR_POS = 0x20;

export interface GlyfBuildResult {
  readonly glyf: Buffer;
  readonly loca: Buffer;
  readonly bboxes: readonly (BBox | null)[];
  readonly maxPoints: number;
  readonly maxContours: number;
}

interface TtfPoint {
  readonly x: number;
  readonly y: number;
  readonly onCurve: boolean;
}

export function buildGlyfAndLoca(glyphs: readonly FontGlyph[]): GlyfBuildResult {
  const glyfWriter = new ByteWriter(glyphs.length * 256);
  const offsets: number[] = [];
  const bboxes: Array<BBox | null> = [];
  let maxPoints = 0;
  let maxContours = 0;

  for (const glyph of glyphs) {
    offsets.push(glyfWriter.length);
    if (glyph.quadContours.length === 0) {
      bboxes.push(null);
      continue;
    }

    const encoded = encodeSimpleGlyph(glyph.quadContours);
    if (!encoded) {
      bboxes.push(null);
      continue;
    }

    if (encoded.totalPoints > maxPoints) maxPoints = encoded.totalPoints;
    if (encoded.contourCount > maxContours) maxContours = encoded.contourCount;
    bboxes.push(encoded.bbox);
    glyfWriter.writeBytes(encoded.data);
    glyfWriter.pad4();
  }
  offsets.push(glyfWriter.length);

  const locaWriter = new ByteWriter(offsets.length * 4);
  for (const off of offsets) {
    locaWriter.writeUInt32(off);
  }

  return {
    glyf: glyfWriter.toBuffer(),
    loca: locaWriter.toBuffer(),
    bboxes,
    maxPoints,
    maxContours,
  };
}

function encodeSimpleGlyph(
  contours: readonly QuadContour[],
): { data: Buffer; bbox: BBox; totalPoints: number; contourCount: number } | null {
  const allPoints: TtfPoint[] = [];
  const endPts: number[] = [];

  for (const contour of contours) {
    const pts = contourToTtfPoints(contour);
    if (pts.length < 2) continue;
    for (const p of pts) allPoints.push(p);
    endPts.push(allPoints.length - 1);
  }

  if (endPts.length === 0) return null;
  const bbox = computeQuadBBox(contours);
  if (!bbox) return null;

  const flags: number[] = [];
  const xBytes: number[] = [];
  const yBytes: number[] = [];
  let prevX = 0;
  let prevY = 0;

  for (const pt of allPoints) {
    const dx = pt.x - prevX;
    const dy = pt.y - prevY;
    prevX = pt.x;
    prevY = pt.y;

    let flag = pt.onCurve ? FLAG_ON_CURVE : 0;

    if (dx === 0) {
      flag |= FLAG_X_SAME_OR_POS;
    } else if (dx >= -255 && dx <= 255) {
      flag |= FLAG_X_SHORT;
      if (dx > 0) flag |= FLAG_X_SAME_OR_POS;
      xBytes.push(Math.abs(dx));
    } else {
      xBytes.push((dx >> 8) & 0xff, dx & 0xff);
    }

    if (dy === 0) {
      flag |= FLAG_Y_SAME_OR_POS;
    } else if (dy >= -255 && dy <= 255) {
      flag |= FLAG_Y_SHORT;
      if (dy > 0) flag |= FLAG_Y_SAME_OR_POS;
      yBytes.push(Math.abs(dy));
    } else {
      yBytes.push((dy >> 8) & 0xff, dy & 0xff);
    }

    flags.push(flag);
  }

  const w = new ByteWriter(12 + endPts.length * 2 + flags.length + xBytes.length + yBytes.length);
  w.writeInt16(endPts.length);
  w.writeInt16(bbox.xMin);
  w.writeInt16(bbox.yMin);
  w.writeInt16(bbox.xMax);
  w.writeInt16(bbox.yMax);
  for (const endIdx of endPts) {
    w.writeUInt16(endIdx);
  }
  w.writeUInt16(0); // instructionLength
  for (const f of flags) w.writeUInt8(f);
  for (const b of xBytes) w.writeUInt8(b);
  for (const b of yBytes) w.writeUInt8(b);

  return {
    data: w.toBuffer(),
    bbox,
    totalPoints: allPoints.length,
    contourCount: endPts.length,
  };
}

function contourToTtfPoints(contour: QuadContour): TtfPoint[] {
  const pts: TtfPoint[] = [{ x: contour.startX, y: contour.startY, onCurve: true }];
  for (let i = 0; i < contour.cmds.length; i++) {
    const cmd = contour.cmds[i]!;
    const isLast = i === contour.cmds.length - 1;
    if (cmd.type === 'L') {
      if (isLast && cmd.x === contour.startX && cmd.y === contour.startY) {
        continue;
      }
      pts.push({ x: cmd.x, y: cmd.y, onCurve: true });
    } else {
      pts.push({ x: cmd.x1, y: cmd.y1, onCurve: false });
      if (isLast && cmd.x === contour.startX && cmd.y === contour.startY) {
        continue;
      }
      pts.push({ x: cmd.x, y: cmd.y, onCurve: true });
    }
  }
  return pts;
}
