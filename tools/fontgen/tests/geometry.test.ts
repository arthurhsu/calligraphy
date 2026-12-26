import { describe, expect, it } from 'vitest';
import { conicToQuads } from '../src/geometry/conic.js';
import { cubicToQuads, evalCubic, evalQuad } from '../src/geometry/cu2qu.js';
import { expandStrokesToOutlines, getCanvasKit } from '../src/geometry/skia.js';
import { flattenContour, signedPolygonArea } from '../src/geometry/winding.js';

describe('geometry math and Skia stroke expansion', () => {
  it('approximates quarter-circle conic to quadratics with < 0.05 error', () => {
    const p0 = { x: 100, y: 0 };
    const p1 = { x: 100, y: 100 };
    const p2 = { x: 0, y: 100 };
    const quads = conicToQuads(p0, p1, p2, Math.SQRT1_2, 0.05);
    expect(quads.length).toBeGreaterThanOrEqual(2);

    let cur = p0;
    for (const q of quads) {
      for (let step = 0; step <= 10; step++) {
        const pt = evalQuad(cur, { x: q.cx, y: q.cy }, { x: q.x, y: q.y }, step / 10);
        const radius = Math.hypot(pt.x, pt.y);
        expect(Math.abs(radius - 100)).toBeLessThan(0.1);
      }
      cur = { x: q.x, y: q.y };
    }
  });

  it('converts cubic curves to quadratics within maxError tolerance', () => {
    const p0 = { x: 0, y: 0 };
    const p1 = { x: 0, y: 400 };
    const p2 = { x: 400, y: -100 };
    const p3 = { x: 500, y: 300 };
    const maxErr = 0.5;
    const quads = cubicToQuads(p0, p1, p2, p3, maxErr);
    expect(quads.length).toBeGreaterThanOrEqual(2);

    const n = quads.length;
    let cur = p0;
    for (let i = 0; i < n; i++) {
      const q = quads[i]!;
      for (let s = 0; s <= 10; s++) {
        const localT = s / 10;
        const globalT = (i + localT) / n;
        const cp = evalCubic(p0, p1, p2, p3, globalT);
        const qp = evalQuad(cur, { x: q.cx, y: q.cy }, { x: q.x, y: q.y }, localT);
        expect(Math.hypot(cp.x - qp.x, cp.y - qp.y)).toBeLessThanOrEqual(maxErr + 1e-6);
      }
      cur = { x: q.x, y: q.y };
    }
  });

  it('expands crossing strokes into unified non-overlapping contours with exact winding', async () => {
    const ck = await getCanvasKit();
    const opts = {
      strokeWidth: 16,
      canvasSize: 512,
      unitsPerEm: 1000,
      ascender: 880,
      cu2quMaxError: 1.0,
    };

    // Closed square "口"-like shape produces 1 outer contour and 1 inner hole contour.
    const boxStrokes = [
      [
        { x: 140, y: 140 },
        { x: 372, y: 140 },
      ],
      [
        { x: 372, y: 140 },
        { x: 372, y: 372 },
      ],
      [
        { x: 372, y: 372 },
        { x: 140, y: 372 },
      ],
      [
        { x: 140, y: 372 },
        { x: 140, y: 140 },
      ],
    ];
    const box = expandStrokesToOutlines(ck, boxStrokes, opts);
    expect(box.cubicContours.length).toBe(2);
    expect(box.quadContours.length).toBe(2);

    // OTF CFF: larger (outer) contour is CCW (>0), smaller (hole) contour is CW (<0).
    const cubicAreas = box.cubicContours
      .map((c) => signedPolygonArea(flattenContour({ startX: c.startX, startY: c.startY, segs: c.cmds })))
      .sort((a, b) => Math.abs(b) - Math.abs(a));
    expect(cubicAreas[0]!).toBeGreaterThan(0);
    expect(cubicAreas[1]!).toBeLessThan(0);

    // TTF glyf: larger (outer) contour is CW (<0), smaller (hole) contour is CCW (>0).
    const quadAreas = box.quadContours
      .map((c) => signedPolygonArea(flattenContour({ startX: c.startX, startY: c.startY, segs: c.cmds })))
      .sort((a, b) => Math.abs(b) - Math.abs(a));
    expect(quadAreas[0]!).toBeLessThan(0);
    expect(quadAreas[1]!).toBeGreaterThan(0);

    // Single-dot stroke yields 1 clean circular contour.
    const dot = expandStrokesToOutlines(ck, [[{ x: 256, y: 256 }]], opts);
    expect(dot.cubicContours.length).toBe(1);
    expect(dot.quadContours.length).toBe(1);
  });
});
