/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Synthesizes mandatory font glyphs (.notdef, spaces) and core Traditional
 * Chinese full-width punctuation in the same 512x512 monoline stroke style.
 */

import type { CanvasKit } from 'canvaskit-wasm';
import type { FontGenConfig } from './config.js';
import type { FontGlyph, Pt } from './model.js';
import {
  type StrokeExpandOptions,
  expandClosedSkiaPath,
  expandStrokesToOutlines,
} from './geometry/skia.js';
import { computeQuadBBox } from './geometry/winding.js';

interface PunctuationSpec {
  readonly unicode: number;
  readonly name: string;
  readonly strokes: readonly (readonly Pt[])[];
}

const CORE_CJK_PUNCTUATION: readonly PunctuationSpec[] = [
  // 、 U+3001 Ideographic Comma (centered for zh-TW horizontal & vertical layout)
  {
    unicode: 0x3001,
    name: 'uni3001',
    strokes: [
      [
        { x: 222, y: 228 },
        { x: 256, y: 254 },
        { x: 286, y: 286 },
      ],
    ],
  },
  // 。 U+3002 Ideographic Full Stop (open circle centered)
  {
    unicode: 0x3002,
    name: 'uni3002',
    strokes: [circlePts(256, 256, 48, 12)],
  },
  // 「 U+300C Left Corner Bracket
  {
    unicode: 0x300c,
    name: 'uni300C',
    strokes: [
      [
        { x: 356, y: 120 },
        { x: 244, y: 120 },
        { x: 184, y: 120 },
      ],
      [
        { x: 184, y: 120 },
        { x: 184, y: 210 },
        { x: 184, y: 310 },
      ],
    ],
  },
  // 」 U+300D Right Corner Bracket
  {
    unicode: 0x300d,
    name: 'uni300D',
    strokes: [
      [
        { x: 328, y: 202 },
        { x: 328, y: 300 },
        { x: 328, y: 392 },
      ],
      [
        { x: 328, y: 392 },
        { x: 256, y: 392 },
        { x: 156, y: 392 },
      ],
    ],
  },
  // 『 U+300E Left White Corner Bracket
  {
    unicode: 0x300e,
    name: 'uni300E',
    strokes: [
      [
        { x: 364, y: 112 },
        { x: 240, y: 112 },
        { x: 168, y: 112 },
      ],
      [
        { x: 168, y: 112 },
        { x: 168, y: 214 },
        { x: 168, y: 316 },
      ],
      [
        { x: 364, y: 164 },
        { x: 280, y: 164 },
        { x: 220, y: 164 },
      ],
      [
        { x: 220, y: 164 },
        { x: 220, y: 240 },
        { x: 220, y: 316 },
      ],
      [
        { x: 364, y: 112 },
        { x: 364, y: 164 },
      ],
      [
        { x: 168, y: 316 },
        { x: 220, y: 316 },
      ],
    ],
  },
  // 』 U+300F Right White Corner Bracket
  {
    unicode: 0x300f,
    name: 'uni300F',
    strokes: [
      [
        { x: 344, y: 196 },
        { x: 344, y: 298 },
        { x: 344, y: 400 },
      ],
      [
        { x: 344, y: 400 },
        { x: 246, y: 400 },
        { x: 148, y: 400 },
      ],
      [
        { x: 292, y: 196 },
        { x: 292, y: 272 },
        { x: 292, y: 348 },
      ],
      [
        { x: 292, y: 348 },
        { x: 220, y: 348 },
        { x: 148, y: 348 },
      ],
      [
        { x: 292, y: 196 },
        { x: 344, y: 196 },
      ],
      [
        { x: 148, y: 348 },
        { x: 148, y: 400 },
      ],
    ],
  },
  // 《 U+300A Left Double Angle Bracket
  {
    unicode: 0x300a,
    name: 'uni300A',
    strokes: [
      [
        { x: 296, y: 104 },
        { x: 224, y: 180 },
        { x: 152, y: 256 },
      ],
      [
        { x: 152, y: 256 },
        { x: 224, y: 332 },
        { x: 296, y: 408 },
      ],
      [
        { x: 380, y: 104 },
        { x: 308, y: 180 },
        { x: 236, y: 256 },
      ],
      [
        { x: 236, y: 256 },
        { x: 308, y: 332 },
        { x: 380, y: 408 },
      ],
    ],
  },
  // 》 U+300B Right Double Angle Bracket
  {
    unicode: 0x300b,
    name: 'uni300B',
    strokes: [
      [
        { x: 132, y: 104 },
        { x: 204, y: 180 },
        { x: 276, y: 256 },
      ],
      [
        { x: 276, y: 256 },
        { x: 204, y: 332 },
        { x: 132, y: 408 },
      ],
      [
        { x: 216, y: 104 },
        { x: 288, y: 180 },
        { x: 360, y: 256 },
      ],
      [
        { x: 360, y: 256 },
        { x: 288, y: 332 },
        { x: 216, y: 408 },
      ],
    ],
  },
  // ， U+FF0C Fullwidth Comma (centered for zh-TW)
  {
    unicode: 0xff0c,
    name: 'uniFF0C',
    strokes: [
      [
        { x: 252, y: 232 },
        { x: 266, y: 252 },
        { x: 258, y: 278 },
        { x: 232, y: 306 },
      ],
    ],
  },
  // ： U+FF1A Fullwidth Colon
  {
    unicode: 0xff1a,
    name: 'uniFF1A',
    strokes: [
      [
        { x: 256, y: 186 },
        { x: 256, y: 204 },
      ],
      [
        { x: 256, y: 308 },
        { x: 256, y: 326 },
      ],
    ],
  },
  // ； U+FF1B Fullwidth Semicolon
  {
    unicode: 0xff1b,
    name: 'uniFF1B',
    strokes: [
      [
        { x: 256, y: 184 },
        { x: 256, y: 202 },
      ],
      [
        { x: 256, y: 292 },
        { x: 264, y: 316 },
        { x: 248, y: 344 },
        { x: 228, y: 366 },
      ],
    ],
  },
  // ！ U+FF01 Fullwidth Exclamation Mark
  {
    unicode: 0xff01,
    name: 'uniFF01',
    strokes: [
      [
        { x: 256, y: 96 },
        { x: 256, y: 210 },
        { x: 256, y: 320 },
      ],
      [
        { x: 256, y: 392 },
        { x: 256, y: 412 },
      ],
    ],
  },
  // ？ U+FF1F Fullwidth Question Mark
  {
    unicode: 0xff1f,
    name: 'uniFF1F',
    strokes: [
      [
        { x: 184, y: 154 },
        { x: 206, y: 112 },
        { x: 256, y: 98 },
        { x: 312, y: 118 },
        { x: 328, y: 170 },
        { x: 298, y: 224 },
        { x: 258, y: 268 },
        { x: 256, y: 320 },
      ],
      [
        { x: 256, y: 392 },
        { x: 256, y: 412 },
      ],
    ],
  },
  // （ U+FF08 Fullwidth Left Parenthesis
  {
    unicode: 0xff08,
    name: 'uniFF08',
    strokes: [
      [
        { x: 328, y: 76 },
        { x: 258, y: 162 },
        { x: 236, y: 256 },
        { x: 258, y: 350 },
        { x: 328, y: 436 },
      ],
    ],
  },
  // ） U+FF09 Fullwidth Right Parenthesis
  {
    unicode: 0xff09,
    name: 'uniFF09',
    strokes: [
      [
        { x: 184, y: 76 },
        { x: 254, y: 162 },
        { x: 276, y: 256 },
        { x: 254, y: 350 },
        { x: 184, y: 436 },
      ],
    ],
  },
  // — U+2014 Em Dash
  {
    unicode: 0x2014,
    name: 'uni2014',
    strokes: [
      [
        { x: 24, y: 256 },
        { x: 256, y: 256 },
        { x: 488, y: 256 },
      ],
    ],
  },
  // … U+2026 Horizontal Ellipsis
  {
    unicode: 0x2026,
    name: 'uni2026',
    strokes: [
      [
        { x: 104, y: 256 },
        { x: 120, y: 256 },
      ],
      [
        { x: 248, y: 256 },
        { x: 264, y: 256 },
      ],
      [
        { x: 392, y: 256 },
        { x: 408, y: 256 },
      ],
    ],
  },
  // ‧ U+2027 Hyphenation Point (Taiwan middle dot)
  {
    unicode: 0x2027,
    name: 'uni2027',
    strokes: [
      [
        { x: 248, y: 256 },
        { x: 264, y: 256 },
      ],
    ],
  },
];

export function buildStandardGlyphs(ck: CanvasKit, config: FontGenConfig): FontGlyph[] {
  const opts: StrokeExpandOptions = {
    strokeWidth: config.strokeWidth,
    canvasSize: config.canvasSize,
    unitsPerEm: config.unitsPerEm,
    ascender: config.ascender,
    cu2quMaxError: config.cu2quMaxError,
  };

  const glyphs: FontGlyph[] = [
    buildNotdefGlyph(ck, config, opts),
    buildEmptySpaceGlyph('space', 0x0020, Math.round(config.unitsPerEm * 0.5), config.unitsPerEm),
    buildEmptySpaceGlyph('uni00A0', 0x00a0, Math.round(config.unitsPerEm * 0.5), config.unitsPerEm),
    buildEmptySpaceGlyph('uni3000', 0x3000, config.unitsPerEm, config.unitsPerEm),
  ];

  for (const spec of CORE_CJK_PUNCTUATION) {
    const outlines = expandStrokesToOutlines(ck, spec.strokes, opts);
    glyphs.push({
      name: spec.name,
      unicode: spec.unicode,
      advanceWidth: config.unitsPerEm,
      advanceHeight: config.unitsPerEm,
      cubicContours: outlines.cubicContours,
      quadContours: outlines.quadContours,
      bbox: computeQuadBBox(outlines.quadContours),
    });
  }

  return glyphs;
}

function buildEmptySpaceGlyph(
  name: string,
  unicode: number,
  advanceWidth: number,
  advanceHeight: number,
): FontGlyph {
  return {
    name,
    unicode,
    advanceWidth,
    advanceHeight,
    cubicContours: [],
    quadContours: [],
    bbox: null,
  };
}

function buildNotdefGlyph(ck: CanvasKit, config: FontGenConfig, opts: StrokeExpandOptions): FontGlyph {
  const outer = new ck.Path();
  const inner = new ck.Path();
  let frame = null;
  try {
    outer.addRect(ck.LTRBRect(64, 48, 448, 464));
    inner.addRect(ck.LTRBRect(96, 80, 416, 432));
    frame = ck.Path.MakeFromOp(outer, inner, ck.PathOp.Difference);
    const outlines = expandClosedSkiaPath(ck, frame ?? outer, opts);
    return {
      name: '.notdef',
      unicode: null,
      advanceWidth: config.unitsPerEm,
      advanceHeight: config.unitsPerEm,
      cubicContours: outlines.cubicContours,
      quadContours: outlines.quadContours,
      bbox: computeQuadBBox(outlines.quadContours),
    };
  } finally {
    outer.delete();
    inner.delete();
    if (frame) frame.delete();
  }
}

function circlePts(cx: number, cy: number, r: number, segments: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = (2 * Math.PI * i) / segments;
    pts.push({ x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
  }
  return pts;
}
