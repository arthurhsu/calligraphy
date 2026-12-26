/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { FontGenConfig } from './config.js';
import type {
  LoadDatasetResult,
  LoadedCharacter,
  Pt,
  RawCharacter,
  RawGlyph,
  RawStroke,
  SkippedCharacter,
  VariantOnlyOffender,
} from './model.js';
import { deduplicateAdjacent } from './spline.js';

export class VariantOnlyGlyphError extends Error {
  readonly offenders: readonly VariantOnlyOffender[];

  constructor(offenders: readonly VariantOnlyOffender[]) {
    const lines = offenders.map(
      (o) =>
        `  - U+${o.code} (${o.text}) [${o.filePath}]: glyph tags = ${o.glyphTags
          .map((t) => `[${t.join(',')}]`)
          .join(', ')}`,
    );
    super(
      `Found ${offenders.length} character(s) with only variant ${'楷'} glyph(s) ` +
        `and no standard Traditional glyph. Please correct these files:\n${lines.join('\n')}`,
    );
    this.name = 'VariantOnlyGlyphError';
    this.offenders = offenders;
  }
}

export type CharacterSelectionResult =
  | { readonly kind: 'included'; readonly character: LoadedCharacter }
  | { readonly kind: 'skipped'; readonly skipped: SkippedCharacter }
  | { readonly kind: 'variant_only_error'; readonly offender: VariantOnlyOffender };

export function parseAndSelectCharacter(
  rawJson: string,
  filePath: string,
  config: FontGenConfig,
): CharacterSelectionResult {
  const raw = JSON.parse(rawJson) as RawCharacter;
  if (typeof raw.code !== 'string' || typeof raw.text !== 'string') {
    throw new Error(`Invalid character JSON (${filePath}): missing code or text.`);
  }
  const code = raw.code.trim().toUpperCase();
  const codePoints = Array.from(raw.text);
  if (codePoints.length !== 1) {
    throw new Error(`Invalid character JSON (${filePath}): text must be a single character, got "${raw.text}".`);
  }
  const cp = codePoints[0]!.codePointAt(0)!;
  const expectedCode = cp.toString(16).toUpperCase().padStart(4, '0');
  if (code !== expectedCode) {
    throw new Error(
      `Corrupted character JSON (${filePath}): code "${raw.code}" does not match text "${raw.text}" (${expectedCode}).`,
    );
  }

  const glyphs = Array.isArray(raw.glyphs) ? (raw.glyphs as RawGlyph[]) : [];
  const allGlyphTags = glyphs.map((g) => normalizeTags(g.tags));

  const excludeSet = new Set(config.excludeTags);
  const variantSet = new Set(config.variantTags);

  interface Candidate {
    readonly index: number;
    readonly tags: string[];
    readonly glyph: RawGlyph;
  }

  const kaiGlyphs: Candidate[] = [];
  for (let i = 0; i < glyphs.length; i++) {
    const tags = allGlyphTags[i]!;
    if (tags.includes(config.requiredStyleTag)) {
      kaiGlyphs.push({ index: i, tags, glyph: glyphs[i]! });
    }
  }

  if (kaiGlyphs.length === 0) {
    return {
      kind: 'skipped',
      skipped: { code, text: raw.text, filePath, reason: 'no_kai', glyphTags: allGlyphTags },
    };
  }

  const eligible = kaiGlyphs.filter((c) => !c.tags.some((t) => excludeSet.has(t)));
  if (eligible.length === 0) {
    return {
      kind: 'skipped',
      skipped: { code, text: raw.text, filePath, reason: 'only_gai', glyphTags: allGlyphTags },
    };
  }

  const plain = eligible.filter((c) => !c.tags.some((t) => variantSet.has(t)));
  if (plain.length === 0) {
    return {
      kind: 'variant_only_error',
      offender: { code, text: raw.text, filePath, glyphTags: allGlyphTags },
    };
  }

  const preferred = plain.find((c) => c.tags.includes(config.preferredQualityTag)) ?? plain[0]!;
  const strokes = parseStrokes(preferred.glyph.strokes, filePath);
  if (strokes.length === 0) {
    return {
      kind: 'skipped',
      skipped: { code, text: raw.text, filePath, reason: 'empty_strokes', glyphTags: allGlyphTags },
    };
  }

  return {
    kind: 'included',
    character: {
      code,
      codePoint: cp,
      text: raw.text,
      filePath,
      selectedGlyphIndex: preferred.index,
      tags: preferred.tags,
      strokes,
    },
  };
}

export function loadDataset(dataDir: string, config: FontGenConfig): LoadDatasetResult {
  const jsonFiles = collectJsonFiles(dataDir);
  const included: LoadedCharacter[] = [];
  const skipped: SkippedCharacter[] = [];
  const offenders: VariantOnlyOffender[] = [];

  for (const filePath of jsonFiles) {
    const rawJson = fs.readFileSync(filePath, 'utf-8');
    const result = parseAndSelectCharacter(rawJson, filePath, config);
    if (result.kind === 'included') {
      included.push(result.character);
    } else if (result.kind === 'skipped') {
      skipped.push(result.skipped);
    } else {
      offenders.push(result.offender);
    }
  }

  if (offenders.length > 0) {
    throw new VariantOnlyGlyphError(offenders);
  }

  included.sort((a, b) => a.codePoint - b.codePoint);
  skipped.sort((a, b) => a.code.localeCompare(b.code));

  return {
    totalFiles: jsonFiles.length,
    included,
    skipped,
  };
}

function collectJsonFiles(dataDir: string): string[] {
  if (!fs.existsSync(dataDir)) {
    throw new Error(`Data directory does not exist: ${dataDir}`);
  }
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        files.push(full);
      }
    }
  };
  walk(dataDir);
  files.sort();
  return files;
}

function normalizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return [];
  const out: string[] = [];
  for (const item of rawTags) {
    if (typeof item === 'string' && !out.includes(item)) {
      out.push(item);
    }
  }
  return out;
}

function parseStrokes(rawStrokes: unknown, filePath: string): Pt[][] {
  if (!Array.isArray(rawStrokes)) return [];
  const result: Pt[][] = [];
  for (const rawStroke of rawStrokes as RawStroke[]) {
    if (!rawStroke || !Array.isArray(rawStroke.dots)) continue;
    const flat = rawStroke.dots;
    if (flat.length % 2 !== 0) {
      throw new Error(`Invalid stroke dots length (${flat.length}) in ${filePath}.`);
    }
    const pts: Pt[] = [];
    for (let i = 0; i < flat.length; i += 2) {
      const x = flat[i];
      const y = flat[i + 1];
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error(`Non-finite stroke coordinate in ${filePath}.`);
      }
      pts.push({ x, y });
    }
    const clean = deduplicateAdjacent(pts);
    if (clean.length > 0) {
      result.push(clean);
    }
  }
  return result;
}
