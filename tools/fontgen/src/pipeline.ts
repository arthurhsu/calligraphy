/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * End-to-end build pipeline: load data/*.json -> expand strokes via Skia ->
 * assemble OTF/TTF/WOFF2 -> emit report and HTML specimen.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { FontGenConfig } from './config.js';
import {
  type StrokeExpandOptions,
  expandStrokesToOutlines,
  getCanvasKit,
} from './geometry/skia.js';
import { computeQuadBBox } from './geometry/winding.js';
import { loadDataset } from './loader.js';
import type { FontGlyph } from './model.js';
import { buildStandardGlyphs } from './punctuation.js';
import { type AssembledFonts, assembleAllFormats } from './sfnt/assemble.js';
import { type BuildReport, createBuildReport, generateSpecimenHtml } from './specimen.js';

export interface BuildOptions {
  readonly dataDir: string;
  readonly outDir?: string;
  readonly config: FontGenConfig;
  readonly writeFiles?: boolean;
  readonly timestampSeconds?: bigint;
}

export interface BuildOutput {
  readonly glyphs: readonly FontGlyph[];
  readonly fonts: AssembledFonts;
  readonly report: BuildReport;
  readonly specimenHtml: string;
}

export async function runBuildPipeline(options: BuildOptions): Promise<BuildOutput> {
  const { config, dataDir } = options;
  const dataset = loadDataset(dataDir, config);
  const ck = await getCanvasKit();

  const expandOpts: StrokeExpandOptions = {
    strokeWidth: config.strokeWidth,
    canvasSize: config.canvasSize,
    unitsPerEm: config.unitsPerEm,
    ascender: config.ascender,
    cu2quMaxError: config.cu2quMaxError,
  };

  const standardGlyphs = buildStandardGlyphs(ck, config);
  const existingCodes = new Set<number>();
  for (const g of standardGlyphs) {
    if (g.unicode !== null) existingCodes.add(g.unicode);
  }

  const cjkGlyphs: FontGlyph[] = [];
  for (const ch of dataset.included) {
    if (existingCodes.has(ch.codePoint)) {
      throw new Error(`Duplicate Unicode codepoint U+${ch.code} (${ch.text}).`);
    }
    existingCodes.add(ch.codePoint);

    const outlines = expandStrokesToOutlines(ck, ch.strokes, expandOpts);
    cjkGlyphs.push({
      name: `uni${ch.code}`,
      unicode: ch.codePoint,
      advanceWidth: config.unitsPerEm,
      advanceHeight: config.unitsPerEm,
      cubicContours: outlines.cubicContours,
      quadContours: outlines.quadContours,
      bbox: computeQuadBBox(outlines.quadContours),
    });
  }

  const glyphs: FontGlyph[] = [...standardGlyphs, ...cjkGlyphs];
  const fonts = await assembleAllFormats(config, glyphs, options.timestampSeconds);
  const report = createBuildReport(
    config,
    dataset.totalFiles,
    dataset.included,
    dataset.skipped,
    glyphs.length,
    {
      otfBytes: fonts.otf.length,
      ttfBytes: fonts.ttf.length,
      woff2Bytes: fonts.woff2.length,
    },
  );
  const specimenHtml = generateSpecimenHtml(config, dataset.included, report);

  if (options.writeFiles && options.outDir) {
    fs.mkdirSync(options.outDir, { recursive: true });
    const base = config.postScriptName;
    fs.writeFileSync(path.join(options.outDir, `${base}.otf`), fonts.otf);
    fs.writeFileSync(path.join(options.outDir, `${base}.ttf`), fonts.ttf);
    fs.writeFileSync(path.join(options.outDir, `${base}.woff2`), fonts.woff2);
    fs.writeFileSync(
      path.join(options.outDir, 'build-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf-8',
    );
    fs.writeFileSync(path.join(options.outDir, 'specimen.html'), specimenHtml, 'utf-8');
  }

  return { glyphs, fonts, report, specimenHtml };
}
