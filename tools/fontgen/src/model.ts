/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 */

export interface Pt {
  readonly x: number;
  readonly y: number;
}

export interface CubicSegment {
  readonly x1: number;
  readonly y1: number;
  readonly cx1: number;
  readonly cy1: number;
  readonly cx2: number;
  readonly cy2: number;
  readonly x2: number;
  readonly y2: number;
}

export interface RawStroke {
  dots?: unknown;
  splines?: unknown;
}

export interface RawGlyph {
  tags?: unknown;
  strokes?: unknown;
}

export interface RawCharacter {
  code?: unknown;
  text?: unknown;
  glyphs?: unknown;
}

export interface LoadedCharacter {
  readonly code: string;
  readonly codePoint: number;
  readonly text: string;
  readonly filePath: string;
  readonly selectedGlyphIndex: number;
  readonly tags: readonly string[];
  readonly strokes: readonly (readonly Pt[])[];
}

export type SkipReason = 'only_gai' | 'no_kai' | 'empty_strokes';

export interface SkippedCharacter {
  readonly code: string;
  readonly text: string;
  readonly filePath: string;
  readonly reason: SkipReason;
  readonly glyphTags: readonly (readonly string[])[];
}

export interface VariantOnlyOffender {
  readonly code: string;
  readonly text: string;
  readonly filePath: string;
  readonly glyphTags: readonly (readonly string[])[];
}

export interface LoadDatasetResult {
  readonly totalFiles: number;
  readonly included: readonly LoadedCharacter[];
  readonly skipped: readonly SkippedCharacter[];
}

export type CubicCmd =
  | { readonly type: 'L'; readonly x: number; readonly y: number }
  | {
      readonly type: 'C';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly x: number;
      readonly y: number;
    };

export interface CubicContour {
  readonly startX: number;
  readonly startY: number;
  readonly cmds: readonly CubicCmd[];
}

export type QuadCmd =
  | { readonly type: 'L'; readonly x: number; readonly y: number }
  | {
      readonly type: 'Q';
      readonly x1: number;
      readonly y1: number;
      readonly x: number;
      readonly y: number;
    };

export interface QuadContour {
  readonly startX: number;
  readonly startY: number;
  readonly cmds: readonly QuadCmd[];
}

export interface BBox {
  readonly xMin: number;
  readonly yMin: number;
  readonly xMax: number;
  readonly yMax: number;
}

export interface FontGlyph {
  readonly name: string;
  readonly unicode: number | null;
  readonly advanceWidth: number;
  readonly advanceHeight: number;
  readonly cubicContours: readonly CubicContour[];
  readonly quadContours: readonly QuadContour[];
  readonly bbox: BBox | null;
}
