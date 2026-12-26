/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Assembles complete OTF (CFF), TTF (glyf), and WOFF2 binaries from FontGlyph IR.
 */

import { createRequire } from 'node:module';
import type { FontGenConfig } from '../config.js';
import type { FontGlyph } from '../model.js';
import { packSfnt } from './binary.js';
import { buildCffTable } from './cff.js';
import { buildGlyfAndLoca } from './glyf.js';
import {
  buildCmapTable,
  buildHeadTable,
  buildHheaTable,
  buildHmtxTable,
  buildMaxpCffTable,
  buildMaxpTtfTable,
  buildNameTable,
  buildOs2Table,
  buildPostFormat2Table,
  buildPostFormat3Table,
  buildVheaTable,
  buildVmtxTable,
  computeGlobalMetrics,
} from './tables.js';

const require = createRequire(import.meta.url);
const wawoff2 = require('wawoff2') as {
  compress: (src: Uint8Array) => Promise<Uint8Array>;
};

const SFNT_VERSION_TTF = 0x00010000;
const SFNT_VERSION_OTF = 0x4f54544f; // 'OTTO'

export interface AssembledFonts {
  readonly otf: Buffer;
  readonly ttf: Buffer;
  readonly woff2: Buffer;
}

export function buildOtfBuffer(
  config: FontGenConfig,
  glyphs: readonly FontGlyph[],
  timestampSeconds?: bigint,
): Buffer {
  const { cff, bboxes } = buildCffTable(config, glyphs);
  const metrics = computeGlobalMetrics(glyphs, bboxes, config);

  const tables = new Map<string, Buffer>([
    ['CFF ', cff],
    ['OS/2', buildOs2Table(config, glyphs, metrics)],
    ['cmap', buildCmapTable(glyphs)],
    ['head', buildHeadTable(config, metrics, 0, timestampSeconds)],
    ['hhea', buildHheaTable(config, metrics, glyphs.length)],
    ['hmtx', buildHmtxTable(glyphs, bboxes)],
    ['maxp', buildMaxpCffTable(glyphs.length)],
    ['name', buildNameTable(config)],
    ['post', buildPostFormat3Table()],
    ['vhea', buildVheaTable(config, metrics, glyphs.length)],
    ['vmtx', buildVmtxTable(glyphs, bboxes, config)],
  ]);

  return packSfnt(SFNT_VERSION_OTF, tables);
}

export function buildTtfBuffer(
  config: FontGenConfig,
  glyphs: readonly FontGlyph[],
  timestampSeconds?: bigint,
): Buffer {
  const { glyf, loca, bboxes, maxPoints, maxContours } = buildGlyfAndLoca(glyphs);
  const metrics = computeGlobalMetrics(glyphs, bboxes, config);

  const tables = new Map<string, Buffer>([
    ['OS/2', buildOs2Table(config, glyphs, metrics)],
    ['cmap', buildCmapTable(glyphs)],
    ['glyf', glyf],
    ['head', buildHeadTable(config, metrics, 1, timestampSeconds)],
    ['hhea', buildHheaTable(config, metrics, glyphs.length)],
    ['hmtx', buildHmtxTable(glyphs, bboxes)],
    ['loca', loca],
    ['maxp', buildMaxpTtfTable(glyphs.length, maxPoints, maxContours)],
    ['name', buildNameTable(config)],
    ['post', buildPostFormat2Table(glyphs)],
    ['vhea', buildVheaTable(config, metrics, glyphs.length)],
    ['vmtx', buildVmtxTable(glyphs, bboxes, config)],
  ]);

  return packSfnt(SFNT_VERSION_TTF, tables);
}

export async function assembleAllFormats(
  config: FontGenConfig,
  glyphs: readonly FontGlyph[],
  timestampSeconds?: bigint,
): Promise<AssembledFonts> {
  const otf = buildOtfBuffer(config, glyphs, timestampSeconds);
  const ttf = buildTtfBuffer(config, glyphs, timestampSeconds);
  const woff2Bytes = await wawoff2.compress(ttf);
  return {
    otf,
    ttf,
    woff2: Buffer.from(woff2Bytes),
  };
}
