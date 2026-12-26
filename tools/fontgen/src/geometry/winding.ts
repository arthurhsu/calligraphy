/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Coordinate transformation (512x512 Y-down -> UPM Y-up), contour nesting-depth
 * winding enforcement, integer snapping, and bounding-box calculation.
 */

import type { BBox, CubicCmd, CubicContour, Pt, QuadCmd, QuadContour } from '../model.js';
import { evalCubic, evalQuad } from './cu2qu.js';

export type FloatSeg =
  | { readonly type: 'L'; readonly x: number; readonly y: number }
  | { readonly type: 'Q'; readonly x1: number; readonly y1: number; readonly x: number; readonly y: number }
  | {
      readonly type: 'C';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly x: number;
      readonly y: number;
    };

export interface FloatContour {
  readonly startX: number;
  readonly startY: number;
  readonly segs: readonly FloatSeg[];
}

export interface FontCoordTransform {
  readonly scale: number;
  readonly ascender: number;
}

const MIN_CONTOUR_AREA = 1.0;

export function transformContoursToFontSpace(
  contours: readonly FloatContour[],
  tx: FontCoordTransform,
): FloatContour[] {
  const mapX = (x: number): number => x * tx.scale;
  const mapY = (y: number): number => tx.ascender - y * tx.scale;
  return contours.map((c) => ({
    startX: mapX(c.startX),
    startY: mapY(c.startY),
    segs: c.segs.map((s) => {
      if (s.type === 'L') {
        return { type: 'L', x: mapX(s.x), y: mapY(s.y) };
      }
      if (s.type === 'Q') {
        return { type: 'Q', x1: mapX(s.x1), y1: mapY(s.y1), x: mapX(s.x), y: mapY(s.y) };
      }
      return {
        type: 'C',
        x1: mapX(s.x1),
        y1: mapY(s.y1),
        x2: mapX(s.x2),
        y2: mapY(s.y2),
        x: mapX(s.x),
        y: mapY(s.y),
      };
    }),
  }));
}

/**
 * Filters degenerate slivers and enforces exact winding based on contour
 * nesting depth in Y-up font coordinates.
 * - outerDirection = 'CCW' for OTF CFF (outer > 0, hole < 0)
 * - outerDirection = 'CW' for TTF glyf (outer < 0, hole > 0)
 */
export function normalizeWinding(
  contours: readonly FloatContour[],
  outerDirection: 'CCW' | 'CW',
): FloatContour[] {
  const withPolys = contours
    .map((contour) => {
      const poly = flattenContour(contour);
      const area = signedPolygonArea(poly);
      return { contour, poly, area };
    })
    .filter((item) => Math.abs(item.area) >= MIN_CONTOUR_AREA && item.poly.length >= 3);

  return withPolys.map((item, idx) => {
    const sample = item.poly[0]!;
    let depth = 0;
    for (let j = 0; j < withPolys.length; j++) {
      if (j === idx) continue;
      if (pointInPolygon(sample, withPolys[j]!.poly)) {
        depth++;
      }
    }
    const isOuter = depth % 2 === 0;
    const wantPositive = outerDirection === 'CCW' ? isOuter : !isOuter;
    const isPositive = item.area > 0;
    return wantPositive === isPositive ? item.contour : reverseFloatContour(item.contour);
  });
}

export function roundCubicContours(contours: readonly FloatContour[]): CubicContour[] {
  const out: CubicContour[] = [];
  for (const c of contours) {
    const startX = Math.round(c.startX);
    const startY = Math.round(c.startY);
    let curX = startX;
    let curY = startY;
    const cmds: CubicCmd[] = [];
    for (const s of c.segs) {
      if (s.type === 'L') {
        const x = Math.round(s.x);
        const y = Math.round(s.y);
        if (x !== curX || y !== curY) {
          cmds.push({ type: 'L', x, y });
          curX = x;
          curY = y;
        }
      } else if (s.type === 'C') {
        const x1 = Math.round(s.x1);
        const y1 = Math.round(s.y1);
        const x2 = Math.round(s.x2);
        const y2 = Math.round(s.y2);
        const x = Math.round(s.x);
        const y = Math.round(s.y);
        if (x === curX && y === curY && x1 === curX && y1 === curY && x2 === curX && y2 === curY) {
          continue;
        }
        cmds.push({ type: 'C', x1, y1, x2, y2, x, y });
        curX = x;
        curY = y;
      } else {
        throw new Error('Unexpected quadratic segment in cubic contour.');
      }
    }
    // Close contour if final endpoint differs from start.
    if (curX !== startX || curY !== startY) {
      cmds.push({ type: 'L', x: startX, y: startY });
    }
    if (cmds.length >= 2) {
      out.push({ startX, startY, cmds });
    }
  }
  return out;
}

export function roundQuadContours(contours: readonly FloatContour[]): QuadContour[] {
  const out: QuadContour[] = [];
  for (const c of contours) {
    const startX = Math.round(c.startX);
    const startY = Math.round(c.startY);
    let curX = startX;
    let curY = startY;
    const cmds: QuadCmd[] = [];
    for (const s of c.segs) {
      if (s.type === 'L') {
        const x = Math.round(s.x);
        const y = Math.round(s.y);
        if (x !== curX || y !== curY) {
          cmds.push({ type: 'L', x, y });
          curX = x;
          curY = y;
        }
      } else if (s.type === 'Q') {
        const x1 = Math.round(s.x1);
        const y1 = Math.round(s.y1);
        const x = Math.round(s.x);
        const y = Math.round(s.y);
        if (x === curX && y === curY && x1 === curX && y1 === curY) {
          continue;
        }
        if ((x1 === curX && y1 === curY) || (x1 === x && y1 === y)) {
          if (x !== curX || y !== curY) {
            cmds.push({ type: 'L', x, y });
          }
        } else {
          cmds.push({ type: 'Q', x1, y1, x, y });
        }
        curX = x;
        curY = y;
      } else {
        throw new Error('Unexpected cubic segment in quadratic contour.');
      }
    }
    if (curX !== startX || curY !== startY) {
      cmds.push({ type: 'L', x: startX, y: startY });
    }
    if (cmds.length >= 2) {
      out.push({ startX, startY, cmds });
    }
  }
  return out;
}

export function computeQuadBBox(contours: readonly QuadContour[]): BBox | null {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  const push = (x: number, y: number): void => {
    if (x < xMin) xMin = x;
    if (y < yMin) yMin = y;
    if (x > xMax) xMax = x;
    if (y > yMax) yMax = y;
  };
  for (const c of contours) {
    push(c.startX, c.startY);
    for (const cmd of c.cmds) {
      if (cmd.type === 'Q') push(cmd.x1, cmd.y1);
      push(cmd.x, cmd.y);
    }
  }
  return Number.isFinite(xMin) ? { xMin, yMin, xMax, yMax } : null;
}

export function computeCubicBBox(contours: readonly CubicContour[]): BBox | null {
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  const push = (x: number, y: number): void => {
    if (x < xMin) xMin = x;
    if (y < yMin) yMin = y;
    if (x > xMax) xMax = x;
    if (y > yMax) yMax = y;
  };
  for (const c of contours) {
    push(c.startX, c.startY);
    for (const cmd of c.cmds) {
      if (cmd.type === 'C') {
        push(cmd.x1, cmd.y1);
        push(cmd.x2, cmd.y2);
      }
      push(cmd.x, cmd.y);
    }
  }
  return Number.isFinite(xMin) ? { xMin, yMin, xMax, yMax } : null;
}

export function signedPolygonArea(pts: readonly Pt[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function flattenContour(contour: FloatContour, steps: number = 8): Pt[] {
  const pts: Pt[] = [];
  let cur: Pt = { x: contour.startX, y: contour.startY };
  pts.push(cur);
  for (const s of contour.segs) {
    if (s.type === 'L') {
      cur = { x: s.x, y: s.y };
      pts.push(cur);
    } else if (s.type === 'Q') {
      const p1 = { x: s.x1, y: s.y1 };
      const p2 = { x: s.x, y: s.y };
      for (let k = 1; k <= steps; k++) {
        pts.push(evalQuad(cur, p1, p2, k / steps));
      }
      cur = p2;
    } else {
      const p1 = { x: s.x1, y: s.y1 };
      const p2 = { x: s.x2, y: s.y2 };
      const p3 = { x: s.x, y: s.y };
      for (let k = 1; k <= steps; k++) {
        pts.push(evalCubic(cur, p1, p2, p3, k / steps));
      }
      cur = p3;
    }
  }
  return pts;
}

function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    const intersects = a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function reverseFloatContour(contour: FloatContour): FloatContour {
  const starts: Pt[] = [];
  let cur: Pt = { x: contour.startX, y: contour.startY };
  for (const s of contour.segs) {
    starts.push(cur);
    cur = { x: s.x, y: s.y };
  }
  const newStart = cur;
  const revSegs: FloatSeg[] = [];
  for (let i = contour.segs.length - 1; i >= 0; i--) {
    const s = contour.segs[i]!;
    const prev = starts[i]!;
    if (s.type === 'L') {
      revSegs.push({ type: 'L', x: prev.x, y: prev.y });
    } else if (s.type === 'Q') {
      revSegs.push({ type: 'Q', x1: s.x1, y1: s.y1, x: prev.x, y: prev.y });
    } else {
      revSegs.push({
        type: 'C',
        x1: s.x2,
        y1: s.y2,
        x2: s.x1,
        y2: s.y1,
        x: prev.x,
        y: prev.y,
      });
    }
  }
  return { startX: newStart.x, startY: newStart.y, segs: revSegs };
}
