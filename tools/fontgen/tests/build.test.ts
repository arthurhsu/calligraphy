import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import * as fontkit from 'fontkit';
import opentype from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DATA_DIR, loadConfig } from '../src/config.js';
import { runBuildPipeline } from '../src/pipeline.js';
import { calcTableChecksum } from '../src/sfnt/binary.js';

const require = createRequire(import.meta.url);
const wawoff2 = require('wawoff2') as {
  decompress: (src: Uint8Array) => Promise<Uint8Array>;
};

function verifySfntChecksums(buf: Buffer): void {
  const numTables = buf.readUInt16BE(4);
  let headOffset = -1;
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = buf.toString('ascii', rec, rec + 4);
    const expectedSum = buf.readUInt32BE(rec + 4);
    const offset = buf.readUInt32BE(rec + 8);
    const length = buf.readUInt32BE(rec + 12);
    const tableBuf = Buffer.from(buf.subarray(offset, offset + length));
    if (tag === 'head') {
      headOffset = offset;
      tableBuf.writeUInt32BE(0, 8);
    }
    expect(calcTableChecksum(tableBuf), `checksum for ${tag}`).toBe(expectedSum);
  }
  expect(headOffset).toBeGreaterThan(0);
  const wholeSum = calcTableChecksum(buf);
  expect(wholeSum).toBe(0xb1b0afba);
}

describe('end-to-end OTF, TTF, and WOFF2 compilation', () => {
  it('builds valid OTF, TTF, and WOFF2 verified by opentype.js and fontkit', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fontgen-e2e-'));
    try {
      const dataDir = path.join(tmp, 'data');
      fs.mkdirSync(path.join(dataDir, '4'), { recursive: true });
      fs.mkdirSync(path.join(dataDir, '5'), { recursive: true });
      fs.mkdirSync(path.join(dataDir, '6'), { recursive: true });

      // Copy real calligraphy fixtures: 二 (4E8C), 口 (53E3), 永 (6C38).
      fs.copyFileSync(path.join(DEFAULT_DATA_DIR, '4', '4E8C.json'), path.join(dataDir, '4', '4E8C.json'));
      fs.copyFileSync(path.join(DEFAULT_DATA_DIR, '5', '53E3.json'), path.join(dataDir, '5', '53E3.json'));
      fs.copyFileSync(path.join(DEFAULT_DATA_DIR, '6', '6C38.json'), path.join(dataDir, '6', '6C38.json'));

      const config = loadConfig();
      const outDir = path.join(tmp, 'dist');
      const output = await runBuildPipeline({
        dataDir,
        outDir,
        config,
        writeFiles: true,
        timestampSeconds: 1700000000n,
      });

      expect(output.report.includedCjkCount).toBe(3);
      expect(output.report.skippedCount).toBe(0);

      // Verify SFNT binary checksums for both OTF and TTF.
      verifySfntChecksums(output.fonts.otf);
      verifySfntChecksums(output.fonts.ttf);

      // Verify OTF and TTF round-trip with opentype.js.
      for (const [label, buf] of [
        ['OTF', output.fonts.otf],
        ['TTF', output.fonts.ttf],
      ] as const) {
        const ab = Uint8Array.from(buf).buffer;
        const otFont = opentype.parse(ab);
        expect(otFont.supported, `${label} supported`).toBe(true);
        expect(otFont.unitsPerEm).toBe(1000);
        expect(otFont.ascender).toBe(880);
        expect(otFont.descender).toBe(-120);
        expect(otFont.names.fontFamily.en).toBe('ArthurHsuSkeletonKai');
        expect(otFont.names.fontFamily['zh-TW']).toBe('徐阿舍硬筆楷書體');
        expect(otFont.names.postScriptName.en).toBe('ArthurHsuSkeletonKai-Regular');
        expect(otFont.tables.os2.usWeightClass).toBe(400);
        // Bit 20 (0x100000) = Traditional Chinese Big5 CP950.
        expect(otFont.tables.os2.ulCodePageRange1 & 0x00100000).toBe(0x00100000);

        for (const ch of ['二', '口', '永', '。', '，', '「', '」']) {
          const glyph = otFont.charToGlyph(ch);
          expect(glyph.index, `${label} glyph for ${ch}`).toBeGreaterThan(0);
          expect(glyph.advanceWidth).toBe(1000);
          expect(glyph.path.commands.length, `${label} path cmds for ${ch}`).toBeGreaterThan(4);
        }
      }

      // Verify OTF and TTF round-trip with fontkit (including vertical vhea/vmtx).
      for (const [label, buf] of [
        ['OTF', output.fonts.otf],
        ['TTF', output.fonts.ttf],
      ] as const) {
        const fkFont = fontkit.create(buf) as fontkit.Font;
        expect(fkFont.postscriptName, `${label} PS name`).toBe('ArthurHsuSkeletonKai-Regular');
        expect(fkFont.unitsPerEm).toBe(1000);
        expect(fkFont.ascent).toBe(880);
        expect(fkFont.descent).toBe(-120);
        expect(fkFont.hasGlyphForCodePoint(0x6c38)).toBe(true);
        expect(fkFont.hasGlyphForCodePoint(0x4e8c)).toBe(true);
        expect(fkFont.hasGlyphForCodePoint(0x53e3)).toBe(true);
        const yong = fkFont.glyphForCodePoint(0x6c38);
        expect(yong.advanceWidth).toBe(1000);
        expect(yong.bbox.width).toBeGreaterThan(200);
        expect(yong.bbox.height).toBeGreaterThan(200);
      }

      // Verify WOFF2 decompresses back to a valid TTF parseable by fontkit.
      const decompressed = Buffer.from(await wawoff2.decompress(output.fonts.woff2));
      const woffFont = fontkit.create(decompressed) as fontkit.Font;
      expect(woffFont.postscriptName).toBe('ArthurHsuSkeletonKai-Regular');
      expect(woffFont.hasGlyphForCodePoint(0x6c38)).toBe(true);

      // Verify files written to disk.
      expect(fs.existsSync(path.join(outDir, 'ArthurHsuSkeletonKai-Regular.otf'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'ArthurHsuSkeletonKai-Regular.ttf'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'ArthurHsuSkeletonKai-Regular.woff2'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'specimen.html'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'build-report.json'))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
