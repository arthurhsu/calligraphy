import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DATA_DIR } from '../src/config.js';
import type { Pt } from '../src/model.js';
import { computeSegments, computeSvgSplines, deduplicateAdjacent } from '../src/spline.js';

function flatToPts(flat: number[]): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    pts.push({ x: flat[i]!, y: flat[i + 1]! });
  }
  return pts;
}

describe('spline solver parity with calligraphy data', () => {
  it('matches golden splines in data/4/4E8C.json (二) within 0.01', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, '4', '4E8C.json'), 'utf-8'),
    ) as { glyphs: Array<{ strokes: Array<{ dots: number[]; splines: string[] }> }> };

    for (const stroke of raw.glyphs[0]!.strokes) {
      const computed = computeSvgSplines(flatToPts(stroke.dots));
      expect(computed.length).toBe(stroke.splines.length);
      for (let i = 0; i < computed.length; i++) {
        const expectedNums = stroke.splines[i]!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        const actualNums = computed[i]!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        expect(actualNums.length).toBe(expectedNums.length);
        for (let k = 0; k < expectedNums.length; k++) {
          expect(actualNums[k]).toBeCloseTo(expectedNums[k]!, 2);
        }
      }
    }
  });

  it('matches golden splines in data/6/6C38.json (永) with float dots', () => {
    const raw = JSON.parse(
      fs.readFileSync(path.join(DEFAULT_DATA_DIR, '6', '6C38.json'), 'utf-8'),
    ) as { glyphs: Array<{ strokes: Array<{ dots: number[]; splines: string[] }> }> };

    for (const stroke of raw.glyphs[0]!.strokes) {
      const computed = computeSvgSplines(flatToPts(stroke.dots));
      expect(computed.length).toBe(stroke.splines.length);
      for (let i = 0; i < computed.length; i++) {
        const expectedNums = stroke.splines[i]!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        const actualNums = computed[i]!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        for (let k = 0; k < expectedNums.length; k++) {
          expect(actualNums[k]).toBeCloseTo(expectedNums[k]!, 2);
        }
      }
    }
  });

  it('handles deduplication, 1-dot, and 2-dot strokes cleanly', () => {
    expect(
      deduplicateAdjacent([
        { x: 10, y: 20 },
        { x: 10, y: 20 },
        { x: 30, y: 40 },
      ]),
    ).toEqual([
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ]);
    expect(computeSegments([{ x: 100, y: 100 }])).toEqual([]);
    expect(
      computeSegments([
        { x: 100, y: 100 },
        { x: 200, y: 300 },
      ]),
    ).toEqual([
      {
        x1: 100,
        y1: 100,
        cx1: 100,
        cy1: 100,
        cx2: 200,
        cy2: 300,
        x2: 200,
        y2: 300,
      },
    ]);
  });
});
