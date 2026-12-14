import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import SftpClient from 'ssh2-sftp-client';
import { EXIFTOOL_BIN, EXPORTS_DIR } from './paths';
import { updateAsset } from './db';
import type { Asset } from './types';

const run = promisify(execFile);

export function deliverName(a: Asset) {
  const ext = path.extname(a.file_path || '').toLowerCase() || '.jpg';
  return `asg_${a.id}${ext}`; // <= 30 karakter sesuai aturan CSV Adobe
}

/** Tanam judul & keyword ke file (JPEG: IPTC + XMP, MP4: XMP). SVG tidak didukung exiftool → pakai CSV. */
async function embedMeta(file: string, a: Asset) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.svg') return;
  const args = ['-overwrite_original', '-charset', 'iptc=UTF8', '-codedcharacterset=utf8', `-XMP-dc:Title=${a.title}`, `-XMP-dc:Description=${a.title}`];
  for (const k of a.keywords) args.push(`-XMP-dc:Subject=${k}`);
  if (ext === '.jpg' || ext === '.jpeg') {
    args.push(`-IPTC:ObjectName=${a.title.slice(0, 64)}`, `-IPTC:Caption-Abstract=${a.title}`);
    for (const k of a.keywords) args.push(`-IPTC:Keywords=${k.slice(0, 64)}`);
  }
  args.push(file);
  await run(EXIFTOOL_BIN, args);
}

function csvCell(s: string | number) {
  const v = String(s);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildCsv(assets: Asset[]) {
  const rows = [['Filename', 'Title', 'Keywords', 'Category', 'Releases']];
  for (const a of assets) rows.push([deliverName(a), a.title, a.keywords.join(', '), String(a.category), '']);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Siapkan folder berisi file final + metadata.csv. */
export async function prepareFolder(assets: Asset[], label: string) {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const dir = path.join(EXPORTS_DIR, `${stamp}_${label}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const a of assets) {
    const dest = path.join(dir, deliverName(a));
    fs.copyFileSync(a.file_path!, dest);
    await embedMeta(dest, a);
  }
  fs.writeFileSync(path.join(dir, 'metadata.csv'), buildCsv(assets), 'utf8');
  fs.writeFileSync(
    path.join(dir, 'CARA-SUBMIT.txt'),
    [
      'LANGKAH SUBMIT DI ADOBE STOCK CONTRIBUTOR',
      '',
      '1. (Mode folder) Buka contributor.stock.adobe.com > Upload, lalu drag semua file (kecuali .csv dan .txt) ke halaman.',
      '   (Mode SFTP) File sudah terkirim otomatis, tunggu muncul di tab "New".',
      '2. Di tab Uploaded Files > New, klik "Upload CSV" dan pilih metadata.csv dari folder ini.',
      '3. Pilih semua aset, centang "Created using generative AI tools" (WAJIB).',
      '   Jika ada orang/properti fiktif, centang juga "People and Property are fictional".',
      '4. Untuk vektor: pastikan jenis file = Vector. Untuk ilustrasi: centang "Illustration".',
      '   Gambar dari Google Flow juga WAJIB ditandai "Illustration", meskipun terlihat seperti foto (aturan konten AI Adobe).',
      '5. Periksa judul & keyword sekilas, lalu klik Submit.',
      '',
    ].join('\n')
  );
  return dir;
}

export async function exportAssets(assets: Asset[]) {
  const dir = await prepareFolder(assets, 'folder');
  const t = new Date().toISOString();
  for (const a of assets) updateAsset(a.id, { status: 'exported', delivered_at: t });
  execFile('open', [dir]);
  return dir;
}

export function sftpConfigured() {
  return !!(process.env.ADOBE_SFTP_USER && process.env.ADOBE_SFTP_PASSWORD);
}

export async function uploadAssetsSftp(assets: Asset[], onProgress?: (done: number, total: number) => void) {
  if (!sftpConfigured()) throw new Error('Kredensial SFTP belum diisi di .env.local.');
  const dir = await prepareFolder(assets, 'sftp');
  const sftp = new SftpClient();
  const uploaded: string[] = [];
  try {
    await sftp.connect({
      host: process.env.ADOBE_SFTP_HOST || 'sftp.contributor.adobestock.com',
      port: Number(process.env.ADOBE_SFTP_PORT || 22),
      username: process.env.ADOBE_SFTP_USER,
      password: process.env.ADOBE_SFTP_PASSWORD,
      readyTimeout: 30000,
    });
    let i = 0;
    for (const a of assets) {
      const name = deliverName(a);
      await sftp.fastPut(path.join(dir, name), name);
      updateAsset(a.id, { status: 'uploaded', delivered_at: new Date().toISOString() });
      uploaded.push(a.id);
      onProgress?.(++i, assets.length);
    }
  } finally {
    await sftp.end().catch(() => {});
  }
  execFile('open', [dir]);
  return { dir, uploaded };
}
