import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { VariantOnlyGlyphError, loadDataset, parseAndSelectCharacter } from '../src/loader.js';

const config = loadConfig();

const SAMPLE_STROKE = { dots: [100, 100, 200, 200, 300, 200], splines: [] };

describe('loader and strict glyph filtering', () => {
  it('prefers 楷+優 over untagged 楷 and ignores 改 and 異', () => {
    const json = JSON.stringify({
      code: '4E8C',
      text: '二',
      glyphs: [
        { tags: ['楷', '改'], strokes: [SAMPLE_STROKE] },
        { tags: ['楷', '異'], strokes: [SAMPLE_STROKE] },
        { tags: ['楷'], strokes: [SAMPLE_STROKE] },
        { tags: ['楷', '優'], strokes: [SAMPLE_STROKE] },
      ],
    });
    const res = parseAndSelectCharacter(json, '4E8C.json', config);
    expect(res.kind).toBe('included');
    if (res.kind === 'included') {
      expect(res.character.selectedGlyphIndex).toBe(3);
      expect(res.character.tags).toContain('優');
    }
  });

  it('excludes characters whose only 楷 glyph is tagged 改', () => {
    const json = JSON.stringify({
      code: '4E8C',
      text: '二',
      glyphs: [{ tags: ['楷', '改'], strokes: [SAMPLE_STROKE] }],
    });
    const res = parseAndSelectCharacter(json, '4E8C.json', config);
    expect(res.kind).toBe('skipped');
    if (res.kind === 'skipped') {
      expect(res.skipped.reason).toBe('only_gai');
    }
  });

  it('skips characters with no 楷 tag', () => {
    const json = JSON.stringify({
      code: '5E37',
      text: '帷',
      glyphs: [{ tags: [], strokes: [SAMPLE_STROKE] }],
    });
    const res = parseAndSelectCharacter(json, '5E37.json', config);
    expect(res.kind).toBe('skipped');
    if (res.kind === 'skipped') {
      expect(res.skipped.reason).toBe('no_kai');
    }
  });

  it('highlights all variant-only offenders and throws VariantOnlyGlyphError', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fontgen-variant-'));
    try {
      fs.mkdirSync(path.join(tmp, '4'));
      fs.mkdirSync(path.join(tmp, '6'));
      fs.writeFileSync(
        path.join(tmp, '4', '4E8C.json'),
        JSON.stringify({
          code: '4E8C',
          text: '二',
          glyphs: [{ tags: ['楷', '異'], strokes: [SAMPLE_STROKE] }],
        }),
      );
      fs.writeFileSync(
        path.join(tmp, '6', '6C38.json'),
        JSON.stringify({
          code: '6C38',
          text: '永',
          glyphs: [{ tags: ['楷', '日'], strokes: [SAMPLE_STROKE] }],
        }),
      );

      let caught: unknown;
      try {
        loadDataset(tmp, config);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(VariantOnlyGlyphError);
      const err = caught as VariantOnlyGlyphError;
      expect(err.offenders.map((o) => o.code)).toEqual(['4E8C', '6C38']);
      expect(err.message).toContain('U+4E8C');
      expect(err.message).toContain('U+6C38');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('rejects code/text mismatch', () => {
    const json = JSON.stringify({
      code: '4E00',
      text: '二',
      glyphs: [{ tags: ['楷'], strokes: [SAMPLE_STROKE] }],
    });
    expect(() => parseAndSelectCharacter(json, 'bad.json', config)).toThrow(/does not match/);
  });
});
