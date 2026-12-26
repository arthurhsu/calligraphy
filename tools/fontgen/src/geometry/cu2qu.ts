/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Error-bounded cubic-to-quadratic Bezier spline conversion (cu2qu algorithm).
 */

import type { Pt } from '../model.js';
import type { QuadPiece } from './conic.js';

const CUBIC_QUAD_ERR_DIVISOR = 12 * Math.sqrt(3);
const MAX_SPLITS = 32;

/**
 * Converts cubic Bezier (p0, p1, p2, p3) into the minimum number of C1-smooth
 * quadratic Bezier segments whose max deviation is <= maxError.
 */
export function cubicToQuads(p0: Pt, p1: Pt, p2: Pt, p3: Pt, maxError: number = 1.0): QuadPiece[] {
  const safeErr = Math.max(maxError, 1e-3);
  const vx = p3.x - 3 * p2.x + 3 * p1.x - p0.x;
  const vy = p3.y - 3 * p2.y + 3 * p1.y - p0.y;
  const err1 = Math.hypot(vx, vy) / CUBIC_QUAD_ERR_DIVISOR;

  const n = Math.min(MAX_SPLITS, Math.max(1, Math.ceil(Math.cbrt(err1 / safeErr))));
  const out: QuadPiece[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const sub = sliceCubic(p0, p1, p2, p3, t0, t1);
    const cx = (3 * (sub.b.x + sub.c.x) - (sub.a.x + sub.d.x)) / 4;
    const cy = (3 * (sub.b.y + sub.c.y) - (sub.a.y + sub.d.y)) / 4;
    out.push({ cx, cy, x: sub.d.x, y: sub.d.y });
  }
  return out;
}

export function evalCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const b0 = uu * u;
  const b1 = 3 * uu * t;
  const b2 = 3 * u * tt;
  const b3 = tt * t;
  return {
    x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
  };
}

export function evalQuad(p0: Pt, p1: Pt, p2: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

function sliceCubic(
  p0: Pt,
  p1: Pt,
  p2: Pt,
  p3: Pt,
  t0: number,
  t1: number,
): { a: Pt; b: Pt; c: Pt; d: Pt } {
  // Split at t0 to obtain [t0, 1], then split at (t1 - t0) / (1 - t0) to obtain [t0, t1].
  const right = splitCubicRight(p0, p1, p2, p3, t0);
  const localT = t0 >= 1 ? 1 : (t1 - t0) / (1 - t0);
  return splitCubicLeft(right.a, right.b, right.c, right.d, localT);
}

function lerp(a: Pt, b: Pt, t: number): Pt {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function splitCubicRight(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): { a: Pt; b: Pt; c: Pt; d: Pt } {
  const p01 = lerp(p0, p1, t);
  const p12 = lerp(p1, p2, t);
  const p23 = lerp(p2, p3, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const p0123 = lerp(p012, p123, t);
  return { a: p0123, b: p123, c: p23, d: p3 };
}

function splitCubicLeft(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): { a: Pt; b: Pt; c: Pt; d: Pt } {
  const p01 = lerp(p0, p1, t);
  const p12 = lerp(p1, p2, t);
  const p23 = lerp(p2, p3, t);
  const p012 = lerp(p01, p12, t);
  const p123 = lerp(p12, p23, t);
  const p0123 = lerp(p012, p123, t);
  return { a: p0, b: p01, c: p012, d: p0123 };
}
