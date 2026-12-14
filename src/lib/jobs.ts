import { askClaude } from './claude';
import { parseItems, systemPrompt, userPrompt } from './prompts';
import { renderSvgAsset } from './render-svg';
import { renderMotionAsset } from './render-motion';
import { renderRemotionAsset } from './render-remotion';
import { dhash, runChecks, sanitizeMeta } from './compliance';
import { getAsset, getBatch, insertAsset, listAssets, nextIdx, updateAsset, updateBatch } from './db';
import { demoItems } from './demo';
import { clearOriginal, findOriginal, processFlowImage } from './flow';
import type { Batch, GenItem } from './types';

// Antrean sederhana: satu pekerjaan berjalan pada satu waktu supaya Mac & kuota Claude tidak terbebani.
const g = globalThis as unknown as { __queue?: Promise<unknown> };
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const prev = g.__queue || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  g.__queue = next;
  return next;
}

/** Jumlah item per panggilan Claude (agar respons tidak terpotong). */
const CHUNK = { vector: 3, illustration: 3, motion: 4, flow: 8 } as const;

export async function renderAndCheck(assetId: string, b: Batch) {
  const a = getAsset(assetId)!;
  try {
    let r: { file_path: string; preview_path: string; width: number; height: number; duration?: number; svg?: string; src_width?: number; src_height?: number };
    if (a.type === 'flow') {
      // Gambar dibuat user di Google Flow; tanpa file, aset menunggu unggahan.
      const original = findOriginal(a.id);
      if (!original) {
        updateAsset(a.id, {
          status: 'awaiting',
          file_path: null,
          preview_path: null,
          width: null,
          height: null,
          src_width: null,
          src_height: null,
          dhash: null,
          error: null,
          checks: [{ level: 'warn', msg: 'Menunggu gambar dari Google Flow: salin prompt, buat di Flow, lalu unggah hasilnya.' }],
        });
        return;
      }
      r = await processFlowImage(a.id, original);
    } else if (a.type === 'motion' && b.engine === 'remotion') {
      r = await renderRemotionAsset(
        a.id,
        a.source,
        b.aspect,
        b.resolution,
        b.duration,
        (p) => updateBatch(b.id, { progress: `Render video #${a.idx} (Remotion): ${Math.round(p * 100)}%` }),
        (msg) => updateBatch(b.id, { progress: msg })
      );
    } else if (a.type === 'motion') {
      r = await renderMotionAsset(a.id, a.source, b.aspect, b.resolution, b.duration, (p) =>
        updateBatch(b.id, { progress: `Render video #${a.idx}: ${Math.round(p * 100)}%` })
      );
    } else {
      r = await renderSvgAsset(a.id, a.type, a.source, b.aspect);
    }
    const hash = await dhash(r.preview_path);
    updateAsset(a.id, {
      file_path: r.file_path,
      preview_path: r.preview_path,
      width: r.width,
      height: r.height,
      duration: r.duration ?? null,
      src_width: r.src_width ?? null,
      src_height: r.src_height ?? null,
      source: r.svg ?? a.source,
      dhash: hash,
      status: 'ready',
      error: null,
    });
    const fresh = getAsset(a.id)!;
    updateAsset(a.id, { checks: runChecks(fresh) });
  } catch (e) {
    const hint = a.type === 'flow' ? 'Gambar gagal diproses — coba unggah ulang.' : 'Render gagal — klik Regenerate.';
    updateAsset(a.id, { status: 'error', error: (e as Error).message, checks: [{ level: 'error', msg: hint }] });
  }
}

async function generate(b: Batch, n: number, avoid: string[]): Promise<GenItem[]> {
  if (b.model === 'demo') return demoItems(b.type, n, avoid.length + 1, b.engine).map((it) => ({ ...it, ...sanitizeMeta(it.title, it.keywords) }));
  const out = await askClaude(
    userPrompt({ type: b.type, theme: b.theme, style: b.style, aspect: b.aspect, n, duration: b.duration, avoid, engine: b.engine }),
    systemPrompt(b.type, b.engine),
    b.model
  );
  const items = parseItems(out.text);
  if (!items.length) throw new Error(`Claude tidak mengembalikan item yang valid. Awal respons: ${out.text.slice(0, 300)}`);
  return items.map((it) => ({ ...it, ...sanitizeMeta(it.title, it.keywords) }));
}

export function startBatch(batchId: string) {
  return enqueue(async () => {
    const b = getBatch(batchId);
    if (!b) return;
    updateBatch(b.id, { status: 'generating', progress: 'Meminta Claude membuat desain…', error: null });
    try {
      // Komponen Remotion lebih panjang dari kode canvas, jadi per panggilan lebih sedikit.
      const chunk = b.type === 'motion' && b.engine === 'remotion' ? 2 : CHUNK[b.type];
      let made = listAssets(b.id).length;
      while (made < b.count) {
        const n = Math.min(chunk, b.count - made);
        updateBatch(b.id, { progress: `Claude menulis desain ${made + 1}–${made + n} dari ${b.count}…` });
        const avoid = listAssets(b.id).map((a) => a.title);
        const items = await generate(b, n, avoid);
        for (const it of items.slice(0, n)) {
          const a = insertAsset({ batch_id: b.id, idx: nextIdx(b.id), type: b.type, ...it });
          if (b.type !== 'flow') updateBatch(b.id, { progress: `Merender aset #${a.idx}…` });
          await renderAndCheck(a.id, b);
          made++;
        }
      }
      updateBatch(b.id, { status: 'done', progress: b.type === 'flow' ? 'Prompt siap — buat gambarnya di Google Flow' : 'Selesai' });
    } catch (e) {
      updateBatch(b.id, { status: 'error', error: (e as Error).message, progress: 'Gagal' });
    }
  });
}

/** Buat ulang satu aset (mis. yang ditolak atau gagal render) dengan satu panggilan Claude kecil. */
export function regenerateAsset(assetId: string, note: string) {
  const a = getAsset(assetId);
  if (!a) throw new Error('Aset tidak ditemukan');
  const b = getBatch(a.batch_id)!;
  updateAsset(a.id, { status: 'rendering', error: null, checks: [] });
  return enqueue(async () => {
    updateBatch(b.id, { status: 'generating', progress: `Membuat ulang aset #${a.idx}…` });
    try {
      const avoid = listAssets(b.id).map((x) => x.title);
      const brief = note.trim() ? { ...b, theme: `${b.theme}\nRevision request for this one: ${note}` } : b;
      const [it] = await generate(brief, 1, avoid);
      if (a.type === 'flow') clearOriginal(a.id); // prompt baru → gambar lama tidak berlaku lagi
      updateAsset(a.id, { concept: it.concept, title: it.title, keywords: it.keywords, category: it.category, source: it.source, dhash: null, notes: null });
      await renderAndCheck(a.id, b);
      updateBatch(b.id, { status: 'done', progress: 'Selesai' });
    } catch (e) {
      updateAsset(a.id, { status: 'error', error: (e as Error).message });
      updateBatch(b.id, { status: 'done', progress: `Gagal membuat ulang #${a.idx}` });
    }
  });
}

/** Re-render dari kode yang sudah ada (tanpa memanggil Claude, gratis). */
export function rerenderAsset(assetId: string) {
  const a = getAsset(assetId)!;
  const b = getBatch(a.batch_id)!;
  updateAsset(a.id, { status: 'rendering', error: null });
  return enqueue(() => renderAndCheck(a.id, b));
}
