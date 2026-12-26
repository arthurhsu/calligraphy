/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Natural cubic Bezier spline solver matching arthurhsu/calligraphy stroke.js
 * and CharEditor2 SplineMath.kt (Thomas tridiagonal algorithm).
 */

import type { CubicSegment, Pt } from './model.js';

const ZERO_EPSILON = 0.005;

export function deduplicateAdjacent(dots: readonly Pt[]): Pt[] {
  if (dots.length <= 1) return [...dots];
  const out: Pt[] = [dots[0]!];
  for (let i = 1; i < dots.length; i++) {
    const prev = out[out.length - 1]!;
    const curr = dots[i]!;
    if (curr.x !== prev.x || curr.y !== prev.y) {
      out.push(curr);
    }
  }
  return out;
}

export function computeSegments(dots: readonly Pt[]): CubicSegment[] {
  const pts = deduplicateAdjacent(dots);
  if (pts.length < 2) return [];
  if (pts.length === 2) {
    const a = pts[0]!;
    const b = pts[1]!;
    return [
      {
        x1: a.x,
        y1: a.y,
        cx1: a.x,
        cy1: a.y,
        cx2: b.x,
        cy2: b.y,
        x2: b.x,
        y2: b.y,
      },
    ];
  }

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const px = computeControlPoints(xs);
  const py = computeControlPoints(ys);

  const segments: CubicSegment[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segments.push({
      x1: xs[i]!,
      y1: ys[i]!,
      cx1: px.p1[i]!,
      cy1: py.p1[i]!,
      cx2: px.p2[i]!,
      cy2: py.p2[i]!,
      x2: xs[i + 1]!,
      y2: ys[i + 1]!,
    });
  }
  return segments;
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new Error(`Spline coordinate must be finite, got ${value}`);
  }
  if (Math.abs(value) < ZERO_EPSILON) return '0';
  const rounded = (Math.round((value + Number.EPSILON) * 100) / 100).toFixed(2);
  return rounded.replace(/\.?0+$/, '');
}

export function computeSvgSplines(dots: readonly Pt[]): string[] {
  return computeSegments(dots).map(
    (seg) =>
      `M ${formatNumber(seg.x1)} ${formatNumber(seg.y1)} ` +
      `C ${formatNumber(seg.cx1)} ${formatNumber(seg.cy1)} ` +
      `${formatNumber(seg.cx2)} ${formatNumber(seg.cy2)} ` +
      `${formatNumber(seg.x2)} ${formatNumber(seg.y2)}`,
  );
}

function computeControlPoints(k: readonly number[]): { p1: number[]; p2: number[] } {
  const n = k.length - 1;
  const p1 = new Array<number>(n);
  const p2 = new Array<number>(n);
  const a = new Array<number>(n);
  const b = new Array<number>(n);
  const c = new Array<number>(n);
  const r = new Array<number>(n);

  // Left-most segment.
  a[0] = 0;
  b[0] = 2;
  c[0] = 1;
  r[0] = k[0]! + 2 * k[1]!;

  // Internal segments.
  for (let i = 1; i < n - 1; i++) {
    a[i] = 1;
    b[i] = 4;
    c[i] = 1;
    r[i] = 4 * k[i]! + 2 * k[i + 1]!;
  }

  // Right-most segment.
  a[n - 1] = 2;
  b[n - 1] = 7;
  c[n - 1] = 0;
  r[n - 1] = 8 * k[n - 1]! + k[n]!;

  // Forward elimination.
  for (let i = 1; i < n; i++) {
    const m = a[i]! / b[i - 1]!;
    b[i] = b[i]! - m * c[i - 1]!;
    r[i] = r[i]! - m * r[i - 1]!;
  }

  // Back substitution.
  p1[n - 1] = r[n - 1]! / b[n - 1]!;
  for (let i = n - 2; i >= 0; i--) {
    p1[i] = (r[i]! - c[i]! * p1[i + 1]!) / b[i]!;
  }

  for (let i = 0; i < n - 1; i++) {
    p2[i] = 2 * k[i + 1]! - p1[i + 1]!;
  }
  p2[n - 1] = 0.5 * (k[n]! + p1[n - 1]!);

  return { p1, p2 };
}
