import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { DB_PATH } from './paths';
import type { Asset, Batch } from './types';

const g = globalThis as unknown as { __db?: DatabaseSync };

function open() {
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS batches (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL,
      theme TEXT NOT NULL,
      type TEXT NOT NULL,
      count INTEGER NOT NULL,
      aspect TEXT NOT NULL,
      style TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL,
      duration INTEGER NOT NULL DEFAULT 10,
      resolution TEXT NOT NULL DEFAULT '1080',
      status TEXT NOT NULL,
      progress TEXT NOT NULL DEFAULT '',
      error TEXT
    );
    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      batch_id TEXT NOT NULL,
      idx INTEGER NOT NULL,
      type TEXT NOT NULL,
      status TEXT NOT NULL,
      concept TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL DEFAULT '',
      keywords TEXT NOT NULL DEFAULT '[]',
      category INTEGER NOT NULL DEFAULT 8,
      source TEXT NOT NULL DEFAULT '',
      file_path TEXT,
      preview_path TEXT,
      width INTEGER,
      height INTEGER,
      duration REAL,
      dhash TEXT,
      checks TEXT NOT NULL DEFAULT '[]',
      error TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      delivered_at TEXT
    );
    CREATE INDEX IF NOT EXISTS assets_batch ON assets(batch_id);
  `);
  // Migrasi kolom baru (untuk database lama)
  const cols = new Set((db.prepare('PRAGMA table_info(assets)').all() as { name: string }[]).map((c) => c.name));
  for (const [name, def] of [['src_width', 'INTEGER'], ['src_height', 'INTEGER'], ['notes', 'TEXT']]) {
    if (!cols.has(name)) db.exec(`ALTER TABLE assets ADD COLUMN ${name} ${def}`);
  }
  const bcols = new Set((db.prepare('PRAGMA table_info(batches)').all() as { name: string }[]).map((c) => c.name));
  if (!bcols.has('engine')) db.exec(`ALTER TABLE batches ADD COLUMN engine TEXT NOT NULL DEFAULT 'canvas'`);
  if (!bcols.has('adobe_uploaded_at')) db.exec(`ALTER TABLE batches ADD COLUMN adobe_uploaded_at TEXT`);
  return db;
}

export function db() {
  if (!g.__db) g.__db = open();
  return g.__db;
}

export const newId = () => crypto.randomBytes(5).toString('hex'); // 10 karakter
const now = () => new Date().toISOString();

type Row = Record<string, unknown>;

function toBatch(r: Row): Batch {
  return r as unknown as Batch;
}
function toAsset(r: Row): Asset {
  return {
    ...(r as unknown as Asset),
    keywords: JSON.parse(String(r.keywords || '[]')),
    checks: JSON.parse(String(r.checks || '[]')),
  };
}

export function createBatch(b: Omit<Batch, 'id' | 'created_at' | 'status' | 'progress' | 'error' | 'adobe_uploaded_at'>): Batch {
  const id = newId();
  db()
    .prepare(
      `INSERT INTO batches (id, created_at, theme, type, count, aspect, style, model, duration, resolution, engine, status, progress)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, 'queued', 'Menunggu antrean')`
    )
    .run(id, now(), b.theme, b.type, b.count, b.aspect, b.style, b.model, b.duration, b.resolution, b.engine);
  return getBatch(id)!;
}

export function getBatch(id: string): Batch | null {
  const r = db().prepare('SELECT * FROM batches WHERE id = ?').get(id) as Row | undefined;
  return r ? toBatch(r) : null;
}

export function listBatches(): (Batch & { asset_count: number; approved_count: number })[] {
  return db()
    .prepare(
      `SELECT b.*,
        (SELECT COUNT(*) FROM assets a WHERE a.batch_id = b.id) AS asset_count,
        (SELECT COUNT(*) FROM assets a WHERE a.batch_id = b.id AND a.status = 'approved') AS approved_count
       FROM batches b ORDER BY created_at DESC`
    )
    .all() as unknown as (Batch & { asset_count: number; approved_count: number })[];
}

export function updateBatch(id: string, fields: Partial<Batch>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  db()
    .prepare(`UPDATE batches SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...(keys.map((k) => (fields as Row)[k]) as (string | number | null)[]), id);
}

export function deleteBatch(id: string) {
  db().prepare('DELETE FROM assets WHERE batch_id = ?').run(id);
  db().prepare('DELETE FROM batches WHERE id = ?').run(id);
}

export function insertAsset(a: Pick<Asset, 'batch_id' | 'idx' | 'type' | 'concept' | 'title' | 'keywords' | 'category' | 'source'>): Asset {
  const id = newId();
  const t = now();
  db()
    .prepare(
      `INSERT INTO assets (id, batch_id, idx, type, status, concept, title, keywords, category, source, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(id, a.batch_id, a.idx, a.type, a.type === 'flow' ? 'awaiting' : 'rendering', a.concept, a.title, JSON.stringify(a.keywords), a.category, a.source, t, t);
  return getAsset(id)!;
}

export function getAsset(id: string): Asset | null {
  const r = db().prepare('SELECT * FROM assets WHERE id = ?').get(id) as Row | undefined;
  return r ? toAsset(r) : null;
}

export function listAssets(batchId: string): Asset[] {
  return (db().prepare('SELECT * FROM assets WHERE batch_id = ? ORDER BY idx').all(batchId) as Row[]).map(toAsset);
}

export function listAssetsByStatus(statuses: string[]): Asset[] {
  const q = `SELECT * FROM assets WHERE status IN (${statuses.map(() => '?').join(',')}) ORDER BY created_at`;
  return (db().prepare(q).all(...statuses) as Row[]).map(toAsset);
}

export function allHashes(excludeId: string): { id: string; dhash: string; title: string }[] {
  return db()
    .prepare(`SELECT id, dhash, title FROM assets WHERE dhash IS NOT NULL AND id != ? AND status != 'rejected'`)
    .all(excludeId) as unknown as { id: string; dhash: string; title: string }[];
}

export function updateAsset(id: string, fields: Partial<Asset>) {
  const row: Row = { ...fields, updated_at: now() };
  if (fields.keywords) row.keywords = JSON.stringify(fields.keywords);
  if (fields.checks) row.checks = JSON.stringify(fields.checks);
  const keys = Object.keys(row);
  db()
    .prepare(`UPDATE assets SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .run(...(keys.map((k) => row[k]) as (string | number | null)[]), id);
}

export function deleteAsset(id: string) {
  db().prepare('DELETE FROM assets WHERE id = ?').run(id);
}

export function nextIdx(batchId: string) {
  const r = db().prepare('SELECT COALESCE(MAX(idx), 0) + 1 AS n FROM assets WHERE batch_id = ?').get(batchId) as { n: number };
  return r.n;
}
