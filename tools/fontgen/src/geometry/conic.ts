/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Converts Skia rational quadratic Bezier (conic) curves into plain quadratic
 * Bezier segments using Skia's exact subdivision formula.
 */

import type { Pt } from '../model.js';

export interface QuadPiece {
  readonly cx: number;
  readonly cy: number;
  readonly x: number;
  readonly y: number;
}

const MAX_CONIC_POW2 = 5;

/**
 * Splits conic (p0, p1, p2, w) into 2^k quadratic Bezier curves whose max
 * deviation from the true conic is <= tol.
 */
export function conicToQuads(p0: Pt, p1: Pt, p2: Pt, w: number, tol: number = 0.1): QuadPiece[] {
  if (!Number.isFinite(w) || w <= 0) {
    return [{ cx: p1.x, cy: p1.y, x: p2.x, y: p2.y }];
  }
  const pow2 = computeConicPow2(p0, p1, p2, w, tol);
  const out: QuadPiece[] = [];
  subdivideConic(p0, p1, p2, w, pow2, out);
  return out;
}

function computeConicPow2(p0: Pt, p1: Pt, p2: Pt, w: number, tol: number): number {
  const safeTol = Math.max(tol, 1e-4);
  const a = w - 1;
  const k = a / (4 * (2 + a));
  const x = k * (p0.x - 2 * p1.x + p2.x);
  const y = k * (p0.y - 2 * p1.y + p2.y);
  let error = Math.hypot(x, y);
  let pow2 = 0;
  while (error > safeTol && pow2 < MAX_CONIC_POW2) {
    error *= 0.25;
    pow2++;
  }
  return pow2;
}

function subdivideConic(p0: Pt, p1: Pt, p2: Pt, w: number, level: number, out: QuadPiece[]): void {
  if (level <= 0) {
    out.push({ cx: p1.x, cy: p1.y, x: p2.x, y: p2.y });
    return;
  }
  const denom = 1 + w;
  const q0: Pt = {
    x: (p0.x + w * p1.x) / denom,
    y: (p0.y + w * p1.y) / denom,
  };
  const q1: Pt = {
    x: (w * p1.x + p2.x) / denom,
    y: (w * p1.y + p2.y) / denom,
  };
  const mid: Pt = {
    x: 0.5 * (q0.x + q1.x),
    y: 0.5 * (q0.y + q1.y),
  };
  const wSub = Math.sqrt(0.5 * (1 + w));
  subdivideConic(p0, q0, mid, wSub, level - 1, out);
  subdivideConic(mid, q1, p2, wSub, level - 1, out);
}

/**
 * Exact degree elevation of quadratic Bezier (p0, q, p2) to cubic Bezier
 * control points (c1, c2). Zero geometric error.
 */
export function quadToCubicControls(p0: Pt, q: Pt, p2: Pt): { x1: number; y1: number; x2: number; y2: number } {
  return {
    x1: p0.x + (2 / 3) * (q.x - p0.x),
    y1: p0.y + (2 / 3) * (q.y - p0.y),
    x2: p2.x + (2 / 3) * (q.x - p2.x),
    y2: p2.y + (2 / 3) * (q.y - p2.y),
  };
}
