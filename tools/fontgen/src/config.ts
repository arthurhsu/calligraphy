/**
 * @license
 * Copyright 2026 Arthur Hsu. Distributed under Creative Commons BY-NC-SA 4.0.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface FontGenConfig {
  familyNameEn: string;
  subfamilyNameEn: string;
  postScriptName: string;
  familyNameZhTw: string;
  subfamilyNameZhTw: string;
  fullNameZhTw: string;
  designerEn: string;
  designerZhTw: string;
  version: string;
  copyright: string;
  vendorId: string;
  vendorUrl: string;
  license: string;
  licenseUrl: string;
  unitsPerEm: number;
  ascender: number;
  descender: number;
  canvasSize: number;
  strokeWidth: number;
  cu2quMaxError: number;
  requiredStyleTag: string;
  excludeTags: string[];
  variantTags: string[];
  preferredQualityTag: string;
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
export const TOOL_ROOT = path.resolve(MODULE_DIR, '..');
export const REPO_ROOT = path.resolve(TOOL_ROOT, '..', '..');
export const DEFAULT_CONFIG_PATH = path.join(TOOL_ROOT, 'config', 'arthurhsuskeletonkai.json');
export const DEFAULT_DATA_DIR = path.join(REPO_ROOT, 'data');
export const DEFAULT_OUT_DIR = path.join(TOOL_ROOT, 'dist');

export function loadConfig(configPath: string = DEFAULT_CONFIG_PATH): FontGenConfig {
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as FontGenConfig;
  if (!parsed.familyNameEn || !parsed.postScriptName || !parsed.familyNameZhTw) {
    throw new Error(`Invalid font config at ${configPath}: missing required font names.`);
  }
  if (!/^[\x21-\x7E]{1,63}$/.test(parsed.postScriptName)) {
    throw new Error(`PostScript name must be 1-63 printable ASCII chars without spaces: ${parsed.postScriptName}`);
  }
  if (parsed.unitsPerEm <= 0 || parsed.canvasSize <= 0 || parsed.strokeWidth <= 0) {
    throw new Error('unitsPerEm, canvasSize, and strokeWidth must be positive numbers.');
  }
  if (parsed.ascender - parsed.descender !== parsed.unitsPerEm) {
    throw new Error(
      `ascender (${parsed.ascender}) - descender (${parsed.descender}) must equal unitsPerEm (${parsed.unitsPerEm}).`,
    );
  }
  return parsed;
}
