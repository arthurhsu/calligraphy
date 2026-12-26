/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * Generates HTML visual proof specimen and structured JSON build report.
 */

import type { FontGenConfig } from './config.js';
import type { LoadedCharacter, SkippedCharacter } from './model.js';

export interface BuildReport {
  readonly fontFamilyZhTw: string;
  readonly fontFamilyEn: string;
  readonly postScriptName: string;
  readonly version: string;
  readonly generatedAt: string;
  readonly totalJsonFiles: number;
  readonly includedCjkCount: number;
  readonly totalGlyphCount: number;
  readonly skippedCount: number;
  readonly skippedByReason: Record<string, number>;
  readonly skippedCharacters: readonly {
    readonly code: string;
    readonly text: string;
    readonly reason: string;
    readonly glyphTags: readonly (readonly string[])[];
  }[];
  readonly outputs: {
    readonly otfBytes: number;
    readonly ttfBytes: number;
    readonly woff2Bytes: number;
  };
}

export function createBuildReport(
  config: FontGenConfig,
  totalJsonFiles: number,
  included: readonly LoadedCharacter[],
  skipped: readonly SkippedCharacter[],
  totalGlyphCount: number,
  sizes: { otfBytes: number; ttfBytes: number; woff2Bytes: number },
): BuildReport {
  const skippedByReason: Record<string, number> = {};
  for (const s of skipped) {
    skippedByReason[s.reason] = (skippedByReason[s.reason] ?? 0) + 1;
  }
  return {
    fontFamilyZhTw: config.familyNameZhTw,
    fontFamilyEn: config.familyNameEn,
    postScriptName: config.postScriptName,
    version: config.version,
    generatedAt: new Date().toISOString(),
    totalJsonFiles,
    includedCjkCount: included.length,
    totalGlyphCount,
    skippedCount: skipped.length,
    skippedByReason,
    skippedCharacters: skipped.map((s) => ({
      code: s.code,
      text: s.text,
      reason: s.reason,
      glyphTags: s.glyphTags,
    })),
    outputs: sizes,
  };
}

export function generateSpecimenHtml(
  config: FontGenConfig,
  included: readonly LoadedCharacter[],
  report: BuildReport,
): string {
  const ps = config.postScriptName;
  const availableSet = new Set(included.map((c) => c.text));
  const preferredSample = '永字八法，天地玄黃，宇宙洪荒。日月盈昃，辰宿列張。';
  const filteredSample = Array.from(preferredSample)
    .filter((ch) => availableSet.has(ch) || /[，。、；：！？「」]/.test(ch))
    .join('');
  const previewLine =
    filteredSample.length >= 8
      ? filteredSample
      : included
          .slice(0, 24)
          .map((c) => c.text)
          .join('');

  const gridItems = included
    .map(
      (c) =>
        `<div class="cell" title="U+${c.code} ${escapeHtml(c.text)}">` +
        `<span class="ch">${escapeHtml(c.text)}</span>` +
        `<span class="cp">${c.code}</span></div>`,
    )
    .join('\n');

  const waterfallSizes = [14, 18, 24, 36, 48, 72];
  const waterfallRows = waterfallSizes
    .map(
      (sz) =>
        `<div class="wf-row"><span class="wf-label">${sz}px</span>` +
        `<span class="wf-text" style="font-size:${sz}px">${escapeHtml(previewLine)}</span></div>`,
    )
    .join('\n');

  const verticalText = included
    .slice(0, 60)
    .map((c) => c.text)
    .join('');

  return `<!DOCTYPE html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>${escapeHtml(config.familyNameZhTw)} (${escapeHtml(config.familyNameEn)}) Specimen</title>
<style>
@font-face {
  font-family: 'SpecimenFont';
  src: url('./${ps}.woff2') format('woff2'),
       url('./${ps}.ttf') format('truetype'),
       url('./${ps}.otf') format('opentype');
  font-weight: 400;
  font-style: normal;
}
body {
  font-family: -apple-system, BlinkMacSystemFont, sans-serif;
  background: #fdfbf6;
  color: #152532;
  margin: 0;
  padding: 32px;
  line-height: 1.5;
}
h1, h2 { margin-top: 28px; }
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  padding: 12px 16px;
  background: #f2ede2;
  border-radius: 8px;
  font-size: 14px;
}
.wf-row { display: flex; align-items: baseline; gap: 16px; margin: 8px 0; }
.wf-label { width: 48px; color: #666; font-size: 12px; flex-shrink: 0; }
.wf-text, .playground, .vertical-box, .cell .ch { font-family: 'SpecimenFont', serif; }
.playground {
  width: 100%;
  min-height: 120px;
  font-size: 40px;
  padding: 12px;
  border: 1px solid #ccc;
  border-radius: 8px;
  background: #fff;
  box-sizing: border-box;
}
.vertical-box {
  writing-mode: vertical-rl;
  height: 360px;
  font-size: 36px;
  line-height: 1.6;
  letter-spacing: 0.1em;
  padding: 16px;
  border: 1px solid #d8cfc0;
  background: #fff;
  overflow-x: auto;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(72px, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px 4px;
  border: 1px solid #e5ded1;
  border-radius: 6px;
  background: #fff;
}
.cell .ch { font-size: 42px; line-height: 1.15; }
.cell .cp { font-size: 10px; color: #777; margin-top: 4px; font-family: monospace; }
</style>
</head>
<body>
<h1>${escapeHtml(config.familyNameZhTw)} <small>(${escapeHtml(config.familyNameEn)})</small></h1>
<div class="meta">
  <div><strong>PostScript:</strong> ${escapeHtml(ps)}</div>
  <div><strong>Version:</strong> ${escapeHtml(config.version)}</div>
  <div><strong>CJK Glyphs:</strong> ${report.includedCjkCount} / ${report.totalJsonFiles}</div>
  <div><strong>Total Glyphs:</strong> ${report.totalGlyphCount}</div>
  <div><strong>Skipped:</strong> ${report.skippedCount}</div>
  <div><strong>OTF:</strong> ${(report.outputs.otfBytes / 1024).toFixed(1)} KB</div>
  <div><strong>TTF:</strong> ${(report.outputs.ttfBytes / 1024).toFixed(1)} KB</div>
  <div><strong>WOFF2:</strong> ${(report.outputs.woff2Bytes / 1024).toFixed(1)} KB</div>
</div>

<h2>Interactive Preview</h2>
<textarea class="playground">${escapeHtml(previewLine)}</textarea>

<h2>Size Waterfall</h2>
${waterfallRows}

<h2>Vertical Writing (直排 vhea/vmtx)</h2>
<div class="vertical-box">${escapeHtml(verticalText)}</div>

<h2>Full Character Grid (${included.length} CJK glyphs)</h2>
<div class="grid">
${gridItems}
</div>
</body>
</html>
`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
