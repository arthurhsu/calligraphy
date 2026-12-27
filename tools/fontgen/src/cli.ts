#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 *
 * CLI entry point for generating 徐阿舍硬筆楷書體 (ArthurHsuSkeletonKai) fonts.
 */

import path from 'node:path';
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_DATA_DIR,
  DEFAULT_OUT_DIR,
  type FontGenConfig,
  loadConfig,
} from './config.js';
import { VariantOnlyGlyphError, loadDataset } from './loader.js';
import { runBuildPipeline } from './pipeline.js';

interface ParsedArgs {
  command: 'build' | 'report' | 'help';
  configPath: string;
  dataDir: string;
  outDir: string;
  strokeWidthOverride?: number;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const args = argv.slice(2);
  let command: 'build' | 'report' | 'help' = 'build';
  let configPath = DEFAULT_CONFIG_PATH;
  let dataDir = DEFAULT_DATA_DIR;
  let outDir = DEFAULT_OUT_DIR;
  let strokeWidthOverride: number | undefined;

  let i = 0;
  if (args[0] === 'build' || args[0] === 'report' || args[0] === 'help') {
    command = args[0];
    i = 1;
  }

  while (i < args.length) {
    const flag = args[i]!;
    if (flag === '--help' || flag === '-h') {
      command = 'help';
      i++;
    } else if (flag === '--config' && args[i + 1]) {
      configPath = path.resolve(args[i + 1]!);
      i += 2;
    } else if (flag === '--data' && args[i + 1]) {
      dataDir = path.resolve(args[i + 1]!);
      i += 2;
    } else if (flag === '--out' && args[i + 1]) {
      outDir = path.resolve(args[i + 1]!);
      i += 2;
    } else if (flag === '--stroke-width' && args[i + 1]) {
      const parsed = Number.parseFloat(args[i + 1]!);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error(`Invalid --stroke-width: ${args[i + 1]}`);
      }
      strokeWidthOverride = parsed;
      i += 2;
    } else {
      throw new Error(`Unknown CLI argument: ${flag}`);
    }
  }

  return { command, configPath, dataDir, outDir, strokeWidthOverride };
}

function printHelp(): void {
  console.log(
    [
      'Usage: tsx src/cli.ts <build|report> [options]',
      '',
      'Commands:',
      '  build    Generate .otf, .ttf, .woff2, build-report.json, and specimen.html',
      '  report   Validate data/*.json tags and print inclusion/skip summary only',
      '',
      'Options:',
      `  --config <path>         Path to font JSON config (default: ${DEFAULT_CONFIG_PATH})`,
      `  --data <dir>            Path to calligraphy data/ dir (default: ${DEFAULT_DATA_DIR})`,
      `  --out <dir>             Output directory (default: ${DEFAULT_OUT_DIR})`,
      '  --stroke-width <num>    Override stroke width in 512x512 canvas units (default: 16)',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv);
  if (parsed.command === 'help') {
    printHelp();
    return;
  }

  const baseConfig = loadConfig(parsed.configPath);
  const config: FontGenConfig =
    parsed.strokeWidthOverride !== undefined
      ? { ...baseConfig, strokeWidth: parsed.strokeWidthOverride }
      : baseConfig;

  if (parsed.command === 'report') {
    const dataset = loadDataset(parsed.dataDir, config);
    console.log(
      `Dataset validated: ${dataset.included.length} included, ` +
        `${dataset.skipped.length} skipped out of ${dataset.totalFiles} JSON files.`,
    );
    for (const s of dataset.skipped) {
      console.log(
        `  [skipped:${s.reason}] U+${s.code} (${s.text}) tags=${s.glyphTags
          .map((t) => `[${t.join(',')}]`)
          .join(', ')}`,
      );
    }
    return;
  }

  const t0 = performance.now();
  const output = await runBuildPipeline({
    dataDir: parsed.dataDir,
    outDir: parsed.outDir,
    config,
    writeFiles: true,
  });
  const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
  const r = output.report;

  console.log(
    `Built ${config.familyNameZhTw} (${config.postScriptName} v${config.version}) in ${elapsedSec}s:`,
  );
  console.log(
    `  CJK glyphs: ${r.includedCjkCount}/${r.totalJsonFiles} ` +
      `(total glyphs: ${r.totalGlyphCount}, skipped: ${r.skippedCount})`,
  );
  console.log(
    `  Outputs in ${parsed.outDir}:\n` +
      `    - ${config.postScriptName}.otf (${(r.outputs.otfBytes / 1024).toFixed(1)} KB)\n` +
      `    - ${config.postScriptName}.ttf (${(r.outputs.ttfBytes / 1024).toFixed(1)} KB)\n` +
      `    - ${config.postScriptName}.woff2 (${(r.outputs.woff2Bytes / 1024).toFixed(1)} KB)\n` +
      `    - build-report.json & specimen.html`,
  );

  if (r.skippedCharacters.length > 0) {
    console.log('  Skipped characters:');
    for (const s of r.skippedCharacters) {
      console.log(`    - [${s.reason}] U+${s.code} (${s.text})`);
    }
  }
}

main().catch((err: unknown) => {
  if (err instanceof VariantOnlyGlyphError) {
    console.error(`\nERROR: ${err.message}\n`);
    process.exit(2);
  }
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
