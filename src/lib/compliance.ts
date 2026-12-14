import sharp from 'sharp';
import fs from 'node:fs';
import { allHashes } from './db';
import { CATEGORIES } from './categories';
import type { Asset, Check } from './types';

// Kata yang tidak boleh ada di judul/keyword (merek, tokoh, seniman, istilah AI/teknis).
// Daftar ini tidak lengkap — tetap baca ulang metadata sebelum submit.
const BANNED = [
  // istilah AI / teknis
  'ai generated', 'generative', 'midjourney', 'stable diffusion', 'dall-e', 'dalle', 'firefly', 'chatgpt', 'claude', 'openai',
  'prompt', 'in the style of', 'style of', '4k', '8k', 'uhd', 'hdr', '--ar', 'unreal engine', 'octane render', 'trending on',
  // merek
  'apple', 'iphone', 'ipad', 'macbook', 'google', 'android', 'microsoft', 'windows', 'samsung', 'nike', 'adidas', 'puma',
  'coca-cola', 'coca cola', 'pepsi', 'starbucks', 'mcdonald', 'kfc', 'disney', 'marvel', 'pixar', 'dc comics', 'ghibli',
  'pokemon', 'pikachu', 'mickey', 'hello kitty', 'lego', 'barbie', 'star wars', 'harry potter', 'netflix', 'spotify',
  'facebook', 'instagram', 'tiktok', 'youtube', 'twitter', 'whatsapp', 'telegram', 'amazon', 'tesla', 'bmw', 'mercedes',
  'ferrari', 'lamborghini', 'toyota', 'honda', 'adobe', 'photoshop', 'playstation', 'xbox', 'nintendo', 'mario', 'minecraft',
  'fortnite', 'bitcoin logo', 'olympic', 'fifa', 'nba', 'nfl', 'ikea', 'louis vuitton', 'gucci', 'chanel', 'rolex',
  // seniman
  'van gogh', 'picasso', 'monet', 'banksy', 'dali', 'warhol', 'mucha', 'hokusai', 'klimt', 'rembrandt', 'da vinci',
  'michelangelo', 'kandinsky', 'mondrian', 'basquiat', 'kusama', 'haring', 'magritte', 'frida kahlo', 'miyazaki',
];

const wordRe = (w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
const BANNED_RE = BANNED.map((w) => ({ w, re: wordRe(w) }));

export function findBanned(text: string): string[] {
  return BANNED_RE.filter(({ re }) => re.test(text)).map(({ w }) => w);
}

/** Bersihkan judul & keyword supaya sesuai aturan Adobe. */
export function sanitizeMeta(title: string, keywords: string[]) {
  let t = title.replace(/[,\n\r"]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/\b(ai|generative ai|ai generated)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (t.length > 70) {
    t = t.slice(0, 70);
    const sp = t.lastIndexOf(' ');
    if (sp > 40) t = t.slice(0, sp);
  }
  const seen = new Set<string>();
  const kws: string[] = [];
  for (let k of keywords) {
    k = k.toLowerCase().replace(/[";]/g, '').replace(/\s+/g, ' ').trim();
    if (!k || k.length > 40 || seen.has(k)) continue;
    if (findBanned(k).length) continue;
    if (/^(ai|vector file|eps|svg|jpeg|jpg|mp4)$/.test(k)) continue;
    seen.add(k);
    kws.push(k);
    if (kws.length >= 49) break;
  }
  return { title: t, keywords: kws };
}

export async function dhash(imagePath: string): Promise<string> {
  const px = await sharp(imagePath).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? '1' : '0';
  return BigInt('0b' + bits).toString(16).padStart(16, '0');
}

function hamming(a: string, b: string) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/** Jalankan semua pengecekan untuk satu aset. Error = memblokir Approve. */
export function runChecks(a: Asset): Check[] {
  const c: Check[] = [];
  const err = (msg: string) => c.push({ level: 'error', msg });
  const warn = (msg: string) => c.push({ level: 'warn', msg });

  // Metadata
  if (!a.title) err('Judul kosong.');
  else if (a.title.length > 70) err(`Judul ${a.title.length} karakter (maks 70).`);
  if (a.title.includes(',')) err('Judul tidak boleh mengandung koma.');
  const bannedTitle = findBanned(a.title);
  if (bannedTitle.length) err(`Judul mengandung kata terlarang: ${bannedTitle.join(', ')}`);
  if (a.keywords.length < 7) err(`Keyword terlalu sedikit (${a.keywords.length}). Minimal 7, idealnya 25–49.`);
  else if (a.keywords.length < 20) warn(`Keyword hanya ${a.keywords.length}. Disarankan 25–49.`);
  if (a.keywords.length > 49) err(`Keyword ${a.keywords.length} (maks 49).`);
  const bannedKw = a.keywords.flatMap(findBanned);
  if (bannedKw.length) err(`Keyword mengandung kata terlarang: ${[...new Set(bannedKw)].join(', ')}`);
  if (!CATEGORIES[a.category]) err(`Kategori ${a.category} tidak valid.`);

  // File
  if (!a.file_path || !fs.existsSync(a.file_path)) {
    err('File hasil render tidak ada.');
    return c;
  }
  const size = fs.statSync(a.file_path).size;
  if (a.type === 'vector') {
    const svg = a.source;
    const forbidden = ['<text', '<image', '<foreignObject', '<script', '<filter', '<mask', '<style'];
    const found = forbidden.filter((f) => svg.toLowerCase().includes(f.toLowerCase()));
    if (found.length) err(`Elemen tidak diizinkan untuk vektor: ${found.join(' ')}`);
    if (/href\s*=\s*["']https?:/i.test(svg)) err('SVG memuat referensi eksternal.');
    if (size > 45 * 1024 * 1024) err('File vektor > 45 MB.');
    const mp = ((a.width ?? 0) * (a.height ?? 0)) / 1e6;
    if (mp < 15) warn(`Artboard ${mp.toFixed(1)} MP (target ≥15 MP).`);
  }
  if (a.type === 'illustration') {
    const mp = ((a.width ?? 0) * (a.height ?? 0)) / 1e6;
    if (mp < 4) err(`Resolusi ${mp.toFixed(1)} MP (min 4 MP).`);
    if (size > 45 * 1024 * 1024) err('File JPEG > 45 MB.');
    if (/<text|<image|<script|<foreignObject/i.test(a.source)) err('Ilustrasi berisi teks/gambar/script yang tidak diizinkan.');
  }
  if (a.type === 'flow') {
    const mp = ((a.width ?? 0) * (a.height ?? 0)) / 1e6;
    if (mp < 4) err(`Resolusi ${mp.toFixed(1)} MP (min 4 MP).`);
    if (size > 45 * 1024 * 1024) err('File JPEG > 45 MB.');
    if (a.src_width && a.src_height && a.width) {
      const up = a.width / a.src_width;
      if (up > 1.6)
        warn(`Di-upscale ${up.toFixed(1)}× dari ${a.src_width}×${a.src_height}px. Kalau bisa, download versi 2K/4K dari Flow supaya lebih tajam.`);
    }
    if (a.notes) warn(`Cek visual Claude: ${a.notes}`);
  }
  if (a.type === 'motion') {
    const d = a.duration ?? 0;
    if (d < 5 || d > 60) err(`Durasi ${d}s (harus 5–60 detik).`);
    if (Math.min(a.width ?? 0, a.height ?? 0) < 1080) err('Resolusi video di bawah 1920×1080.');
    if (size > 3.9 * 1024 * 1024 * 1024) err('File video > 3,9 GB.');
  }

  // Duplikat (perceptual hash)
  if (a.dhash) {
    const similar = allHashes(a.id)
      .map((h) => ({ ...h, d: hamming(a.dhash!, h.dhash) }))
      .filter((h) => h.d <= 5)
      .sort((x, y) => x.d - y.d);
    if (similar.length) warn(`Sangat mirip dengan aset lain: "${similar[0].title}" — Adobe bisa menolak konten yang mirip.`);
  }

  if (!c.some((x) => x.level !== 'ok')) c.push({ level: 'ok', msg: 'Lolos semua pengecekan.' });
  return c;
}
