import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { assetDir } from './paths';
import { DESIGN_SIZE } from './prompts';
import type { Aspect, AssetType } from './types';

/** Ukuran output akhir (>= 15 MP, target aman untuk vektor & ilustrasi Adobe Stock) */
export const OUTPUT_SIZE: Record<Aspect, [number, number]> = {
  '16:9': [5200, 2925],
  '3:2': [4800, 3200],
  '4:3': [4500, 3375],
  '1:1': [4000, 4000],
  '9:16': [2925, 5200],
};

/** Rapikan root <svg>: xmlns, viewBox, dan width/height sesuai ukuran artboard akhir. */
export function normalizeSvg(svg: string, aspect: Aspect): string {
  const m = svg.match(/<svg\b[^>]*>/i);
  if (!m) throw new Error('Kode tidak berisi elemen <svg>.');
  const start = svg.indexOf(m[0]);
  const end = svg.lastIndexOf('</svg>');
  if (end < 0) throw new Error('SVG tidak lengkap (tidak ada </svg>). Kemungkinan respons terpotong.');
  let open = m[0];
  const [dw, dh] = DESIGN_SIZE[aspect];
  const [ow, oh] = OUTPUT_SIZE[aspect];
  open = open.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '');
  if (!/viewBox=/i.test(open)) open = open.replace(/<svg/i, `<svg viewBox="0 0 ${dw} ${dh}"`);
  if (!/xmlns=/i.test(open)) open = open.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  open = open.replace(/<svg/i, `<svg width="${ow}" height="${oh}"`);
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + open + svg.slice(start + m[0].length, end) + '</svg>\n';
}

export async function renderSvgAsset(assetId: string, type: AssetType, source: string, aspect: Aspect) {
  const dir = assetDir(assetId);
  const svg = normalizeSvg(source, aspect);
  const [ow, oh] = OUTPUT_SIZE[aspect];
  const svgPath = path.join(dir, 'source.svg');
  fs.writeFileSync(svgPath, svg);

  // Preview kecil untuk galeri (dan deteksi duplikat)
  const previewPath = path.join(dir, 'preview.jpg');
  const scale = 1400 / Math.max(ow, oh);
  const previewSvg = svg.replace(/width="\d+" height="\d+"/, `width="${Math.round(ow * scale)}" height="${Math.round(oh * scale)}"`);
  await sharp(Buffer.from(previewSvg), { limitInputPixels: false })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85 })
    .toFile(previewPath);

  let filePath = svgPath;
  if (type === 'illustration') {
    filePath = path.join(dir, 'final.jpg');
    await sharp(Buffer.from(svg), { limitInputPixels: false })
      .flatten({ background: '#ffffff' })
      .toColorspace('srgb')
      .jpeg({ quality: 93, chromaSubsampling: '4:4:4', mozjpeg: true })
      .toFile(filePath);
  }
  const meta = await sharp(filePath === svgPath ? Buffer.from(svg) : filePath, { limitInputPixels: false }).metadata();
  return {
    file_path: filePath,
    preview_path: previewPath,
    width: meta.width ?? ow,
    height: meta.height ?? oh,
    svg,
  };
}
