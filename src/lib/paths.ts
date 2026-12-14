import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';

export const ROOT = process.cwd();
export const DATA_DIR = path.join(ROOT, 'data');
export const ASSETS_DIR = path.join(DATA_DIR, 'assets');
export const SANDBOX_DIR = path.join(DATA_DIR, 'claude-sandbox');
export const EXPORTS_DIR = path.join(ROOT, 'exports');
export const DB_PATH = path.join(DATA_DIR, 'app.db');

export const CLAUDE_BIN = process.env.CLAUDE_BIN || path.join(os.homedir(), '.local/bin/claude');
export const FFMPEG_BIN = process.env.FFMPEG_BIN || '/opt/homebrew/bin/ffmpeg';
export const EXIFTOOL_BIN = process.env.EXIFTOOL_BIN || '/opt/homebrew/bin/exiftool';

for (const d of [DATA_DIR, ASSETS_DIR, SANDBOX_DIR, EXPORTS_DIR]) fs.mkdirSync(d, { recursive: true });

export function assetDir(assetId: string) {
  const d = path.join(ASSETS_DIR, assetId);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Path relatif terhadap DATA_DIR, untuk disajikan lewat /api/files */
export function rel(p: string) {
  return path.relative(DATA_DIR, p);
}
