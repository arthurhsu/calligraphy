/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Skia WebAssembly (canvaskit-wasm) stroke expansion and boolean union engine.
 */

import { createRequire } from 'node:module';
import path from 'node:path';
import type { CanvasKit, Path as SkPath } from 'canvaskit-wasm';
import type { CubicContour, Pt, QuadContour } from '../model.js';
import { computeSegments } from '../spline.js';
import { conicToQuads, quadToCubicControls } from './conic.js';
import { cubicToQuads } from './cu2qu.js';
import {
  type FloatContour,
  type FloatSeg,
  type FontCoordTransform,
  normalizeWinding,
  roundCubicContours,
  roundQuadContours,
  transformContoursToFontSpace,
} from './winding.js';

export interface ExpandedOutlines {
  readonly cubicContours: readonly CubicContour[];
  readonly quadContours: readonly QuadContour[];
}

export interface StrokeExpandOptions {
  readonly strokeWidth: number;
  readonly canvasSize: number;
  readonly unitsPerEm: number;
  readonly ascender: number;
  readonly cu2quMaxError: number;
}

const require = createRequire(import.meta.url);
let canvasKitPromise: Promise<CanvasKit> | null = null;

export function getCanvasKit(): Promise<CanvasKit> {
  if (!canvasKitPromise) {
    const entryPath = require.resolve('canvaskit-wasm');
    const fullDir = path.join(path.dirname(entryPath), 'full');
    const init = require(path.join(fullDir, 'canvaskit.js')) as (opts: {
      locateFile: (file: string) => string;
    }) => Promise<CanvasKit>;
    canvasKitPromise = init({
      locateFile: (file: string) => path.join(fullDir, file),
    });
  }
  return canvasKitPromise;
}

/**
 * Expands open centerline strokes in 512x512 canvas space into closed,
 * non-overlapping, winding-normalized cubic (OTF) and quadratic (TTF) contours.
 */
export function expandStrokesToOutlines(
  ck: CanvasKit,
  strokes: readonly (readonly Pt[])[],
  opts: StrokeExpandOptions,
): ExpandedOutlines {
  if (strokes.length === 0) {
    return { cubicContours: [], quadContours: [] };
  }

  const expandedPaths: SkPath[] = [];
  const combined = new ck.Path();
  try {
    for (const stroke of strokes) {
      if (stroke.length === 0) continue;
      const p = buildExpandedStrokePath(ck, stroke, opts.strokeWidth);
      expandedPaths.push(p);
      combined.addPath(p);
    }

    const simplifyOk = Boolean(combined.simplify());
    let finalPath: SkPath = combined;
    if (!simplifyOk) {
      // Fallback: incremental pairwise PathOp.Union if single-pass simplify fails.
      finalPath = pairwiseUnion(ck, expandedPaths) ?? combined;
    }

    const cmds = finalPath.toCmds();
    if (finalPath !== combined) {
      finalPath.delete();
    }

    return convertSkiaCmdsToOutlines(ck, cmds, opts);
  } finally {
    for (const p of expandedPaths) {
      p.delete();
    }
    combined.delete();
  }
}

/**
 * Expands raw Skia Path commands (already in 512x512 Y-down space) into OTF and
 * TTF contours. Also used by parametric punctuation / .notdef builders.
 */
export function expandClosedSkiaPath(
  ck: CanvasKit,
  closedPath: SkPath,
  opts: StrokeExpandOptions,
): ExpandedOutlines {
  closedPath.simplify();
  const cmds = closedPath.toCmds();
  return convertSkiaCmdsToOutlines(ck, cmds, opts);
}

function buildExpandedStrokePath(ck: CanvasKit, stroke: readonly Pt[], strokeWidth: number): SkPath {
  const radius = strokeWidth * 0.5;
  const p = new ck.Path();
  if (stroke.length === 1) {
    const pt = stroke[0]!;
    p.addCircle(pt.x, pt.y, radius);
    return p;
  }

  const segs = computeSegments(stroke);
  if (segs.length === 0) {
    const pt = stroke[0]!;
    p.addCircle(pt.x, pt.y, radius);
    return p;
  }

  const first = segs[0]!;
  p.moveTo(first.x1, first.y1);
  for (const s of segs) {
    p.cubicTo(s.cx1, s.cy1, s.cx2, s.cy2, s.x2, s.y2);
  }

  const stroked = p.stroke({
    width: strokeWidth,
    cap: ck.StrokeCap.Round,
    join: ck.StrokeJoin.Round,
    miter_limit: 4,
    precision: 2,
  });
  if (!stroked) {
    p.reset();
    p.addCircle(first.x1, first.y1, radius);
  }
  return p;
}

function pairwiseUnion(ck: CanvasKit, paths: readonly SkPath[]): SkPath | null {
  if (paths.length === 0) return null;
  let acc = paths[0]!.copy();
  for (let i = 1; i < paths.length; i++) {
    const next = ck.Path.MakeFromOp(acc, paths[i]!, ck.PathOp.Union);
    if (next) {
      acc.delete();
      acc = next;
    } else {
      acc.addPath(paths[i]!);
    }
  }
  return acc;
}

function convertSkiaCmdsToOutlines(
  ck: CanvasKit,
  cmds: Float32Array,
  opts: StrokeExpandOptions,
): ExpandedOutlines {
  const rawContours = parseSkiaCmds(ck, cmds);
  const tx: FontCoordTransform = {
    scale: opts.unitsPerEm / opts.canvasSize,
    ascender: opts.ascender,
  };
  const fontContours = transformContoursToFontSpace(rawContours, tx);

  // Convert mixed contours (L / Q / C) into pure cubic (OTF) and pure quadratic (TTF).
  const pureCubic = fontContours.map(toPureCubicContour);
  const pureQuad = fontContours.map((c) => toPureQuadContour(c, opts.cu2quMaxError));

  const cffWound = normalizeWinding(pureCubic, 'CCW');
  const ttfWound = normalizeWinding(pureQuad, 'CW');

  return {
    cubicContours: roundCubicContours(cffWound),
    quadContours: roundQuadContours(ttfWound),
  };
}

function parseSkiaCmds(ck: CanvasKit, cmds: Float32Array): FloatContour[] {
  const contours: FloatContour[] = [];
  let startX = 0;
  let startY = 0;
  let curX = 0;
  let curY = 0;
  let segs: FloatSeg[] = [];
  let open = false;

  const flush = (): void => {
    if (!open || segs.length === 0) {
      segs = [];
      open = false;
      return;
    }
    if (Math.hypot(curX - startX, curY - startY) > 1e-4) {
      segs.push({ type: 'L', x: startX, y: startY });
    }
    contours.push({ startX, startY, segs });
    segs = [];
    open = false;
  };

  let i = 0;
  while (i < cmds.length) {
    const verb = cmds[i++]!;
    if (verb === ck.MOVE_VERB) {
      flush();
      startX = cmds[i++]!;
      startY = cmds[i++]!;
      curX = startX;
      curY = startY;
      open = true;
    } else if (verb === ck.LINE_VERB) {
      const x = cmds[i++]!;
      const y = cmds[i++]!;
      segs.push({ type: 'L', x, y });
      curX = x;
      curY = y;
    } else if (verb === ck.QUAD_VERB) {
      const x1 = cmds[i++]!;
      const y1 = cmds[i++]!;
      const x = cmds[i++]!;
      const y = cmds[i++]!;
      segs.push({ type: 'Q', x1, y1, x, y });
      curX = x;
      curY = y;
    } else if (verb === ck.CONIC_VERB) {
      const x1 = cmds[i++]!;
      const y1 = cmds[i++]!;
      const x = cmds[i++]!;
      const y = cmds[i++]!;
      const w = cmds[i++]!;
      const quads = conicToQuads({ x: curX, y: curY }, { x: x1, y: y1 }, { x, y }, w, 0.08);
      for (const q of quads) {
        segs.push({ type: 'Q', x1: q.cx, y1: q.cy, x: q.x, y: q.y });
      }
      curX = x;
      curY = y;
    } else if (verb === ck.CUBIC_VERB) {
      const x1 = cmds[i++]!;
      const y1 = cmds[i++]!;
      const x2 = cmds[i++]!;
      const y2 = cmds[i++]!;
      const x = cmds[i++]!;
      const y = cmds[i++]!;
      segs.push({ type: 'C', x1, y1, x2, y2, x, y });
      curX = x;
      curY = y;
    } else if (verb === ck.CLOSE_VERB) {
      flush();
    } else {
      throw new Error(`Unsupported Skia path verb: ${verb}`);
    }
  }
  flush();
  return contours;
}

function toPureCubicContour(contour: FloatContour): FloatContour {
  const segs: FloatSeg[] = [];
  let cur: Pt = { x: contour.startX, y: contour.startY };
  for (const s of contour.segs) {
    if (s.type === 'L' || s.type === 'C') {
      segs.push(s);
    } else {
      const c = quadToCubicControls(cur, { x: s.x1, y: s.y1 }, { x: s.x, y: s.y });
      segs.push({ type: 'C', x1: c.x1, y1: c.y1, x2: c.x2, y2: c.y2, x: s.x, y: s.y });
    }
    cur = { x: s.x, y: s.y };
  }
  return { startX: contour.startX, startY: contour.startY, segs };
}

function toPureQuadContour(contour: FloatContour, maxError: number): FloatContour {
  const segs: FloatSeg[] = [];
  let cur: Pt = { x: contour.startX, y: contour.startY };
  for (const s of contour.segs) {
    if (s.type === 'L' || s.type === 'Q') {
      segs.push(s);
    } else {
      const quads = cubicToQuads(
        cur,
        { x: s.x1, y: s.y1 },
        { x: s.x2, y: s.y2 },
        { x: s.x, y: s.y },
        maxError,
      );
      for (const q of quads) {
        segs.push({ type: 'Q', x1: q.cx, y1: q.cy, x: q.x, y: q.y });
      }
    }
    cur = { x: s.x, y: s.y };
  }
  return { startX: contour.startX, startY: contour.startY, segs };
}
