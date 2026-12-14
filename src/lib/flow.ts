import fs from 'node:fs';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import { assetDir, SANDBOX_DIR } from './paths';
import { askClaude } from './claude';
import { describeImagePrompt, parseDescribe } from './prompts';
import { getAsset, getBatch, updateAsset } from './db';
import { runChecks, sanitizeMeta } from './compliance';

/** Halaman Google Flow (Google Labs). Flow tidak punya API resmi, jadi gambar dibuat manual di sana. */
export const FLOW_URL = 'https://labs.google/fx/tools/flow';

/** Adobe Stock mewajibkan ilustrasi AI minimal 4 MP. Gambar di bawah target ini di-upscale. */
export const FLOW_TARGET_MP = 4.4;

const ORIGINAL_RE = /^original\.(jpe?g|png|webp)$/i;

export function findOriginal(assetId: string): string | null {
  const dir = assetDir(assetId);
  const f = fs.readdirSync(dir).find((n) => ORIGINAL_RE.test(n));
  return f ? path.join(dir, f) : null;
}

export function clearOriginal(assetId: string) {
  const dir = assetDir(assetId);
  for (const n of fs.readdirSync(dir)) {
    if (ORIGINAL_RE.test(n) || n === 'final.jpg' || n === 'preview.jpg') fs.rmSync(path.join(dir, n), { force: true });
  }
}

/** Simpan gambar unggahan dari Flow sebagai original.<ext> (menggantikan yang lama). */
export async function saveOriginal(assetId: string, buf: Buffer) {
  let meta: Metadata;
  try {
    meta = await sharp(buf, { limitInputPixels: false }).metadata();
  } catch {
    throw new Error('File bukan gambar yang bisa dibaca. Pakai JPG, PNG, atau WebP.');
  }
  const ext = meta.format === 'jpeg' ? 'jpg' : meta.format;
  if (!ext || !['jpg', 'png', 'webp'].includes(ext)) throw new Error(`Format ${meta.format ?? '?'} tidak didukung. Pakai JPG, PNG, atau WebP.`);
  clearOriginal(assetId);
  const file = path.join(assetDir(assetId), `original.${ext}`);
  fs.writeFileSync(file, buf);
  return file;
}

/** Ubah gambar Flow jadi JPEG siap Adobe: sRGB, tanpa metadata lama, minimal ~4,4 MP. */
export async function processFlowImage(assetId: string, original: string) {
  const dir = assetDir(assetId);
  const meta = await sharp(original, { limitInputPixels: false }).rotate().metadata();
  // .rotate() mengikuti orientasi EXIF; lebar/tinggi tertukar untuk orientasi 5–8.
  const swap = (meta.orientation ?? 1) >= 5;
  const sw = (swap ? meta.height : meta.width) ?? 0;
  const sh = (swap ? meta.width : meta.height) ?? 0;
  if (!sw || !sh) throw new Error('Ukuran gambar tidak terbaca.');

  const mp = (sw * sh) / 1e6;
  const scale = mp < FLOW_TARGET_MP ? Math.sqrt(FLOW_TARGET_MP / mp) : 1;
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);

  let img = sharp(original, { limitInputPixels: false }).rotate().flatten({ background: '#ffffff' }).toColorspace('srgb');
  if (scale > 1) img = img.resize(w, h, { kernel: 'lanczos3' }).sharpen({ sigma: 0.6 });
  const filePath = path.join(dir, 'final.jpg');
  await img.jpeg({ quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true }).toFile(filePath);

  const previewPath = path.join(dir, 'preview.jpg');
  await sharp(filePath, { limitInputPixels: false }).resize(1400, 1400, { fit: 'inside' }).jpeg({ quality: 85 }).toFile(previewPath);

  const out = await sharp(filePath).metadata();
  return { file_path: filePath, preview_path: previewPath, width: out.width ?? w, height: out.height ?? h, src_width: sw, src_height: sh };
}

/**
 * Claude melihat gambar hasil Flow (tool Read, hanya di folder sandbox), lalu menulis ulang
 * judul/keyword/kategori sesuai isi gambar dan mencatat masalah visual yang bisa ditolak Adobe.
 */
export async function describeFlowAsset(assetId: string) {
  const a = getAsset(assetId);
  if (!a || a.type !== 'flow' || !a.preview_path || !fs.existsSync(a.preview_path)) throw new Error('Unggah gambar dari Flow dulu.');
  const b = getBatch(a.batch_id)!;
  const model = b.model === 'demo' ? process.env.CLAUDE_MODEL || 'sonnet' : b.model;

  const visionDir = path.join(SANDBOX_DIR, 'vision');
  fs.mkdirSync(visionDir, { recursive: true });
  const name = `${a.id}.jpg`;
  const tmp = path.join(visionDir, name);
  fs.copyFileSync(a.preview_path, tmp);
  try {
    const res = await askClaude(
      describeImagePrompt(`vision/${name}`, a.source),
      'You are an Adobe Stock metadata expert and content reviewer. Follow the output format exactly.',
      model,
      { readOnly: true, timeoutMs: 5 * 60 * 1000 }
    );
    const d = parseDescribe(res.text);
    if (!d.title || d.keywords.length < 5) throw new Error(`Claude tidak mengembalikan metadata yang valid. Awal respons: ${res.text.slice(0, 300)}`);
    const m = sanitizeMeta(d.title, d.keywords);
    updateAsset(a.id, { title: m.title, keywords: m.keywords, category: d.category || a.category, notes: d.issues || null });
    const fresh = getAsset(a.id)!;
    updateAsset(a.id, { checks: runChecks(fresh) });
    return getAsset(a.id)!;
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
