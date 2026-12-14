import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import { assetDir, FFMPEG_BIN } from './paths';
import type { Aspect } from './types';

export const FPS = 30;

export function motionSize(aspect: Aspect, resolution: '1080' | '2160'): [number, number] {
  const k = resolution === '2160' ? 2 : 1;
  if (aspect === '9:16') return [1080 * k, 1920 * k];
  return [1920 * k, 1080 * k];
}

function makeRand() {
  return (seed: number) => {
    // hash deterministik -> [0,1)
    let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    x = x - Math.floor(x);
    return x;
  };
}

const ease = {
  easeIn: (x: number) => x * x * x,
  easeOut: (x: number) => 1 - Math.pow(1 - x, 3),
  easeInOut: (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
};

/**
 * Menyiapkan fungsi render di sandbox vm.
 * Catatan: vm bukan batas keamanan penuh. Kode ini berasal dari Claude atas prompt kamu sendiri
 * dan semua tool Claude dimatikan, jadi risikonya rendah untuk pemakaian pribadi.
 */
function compile(code: string, W: number, H: number) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  const safeMath = Object.create(Math);
  safeMath.random = () => {
    throw new Error('Math.random tidak boleh dipakai (gunakan rand(seed)).');
  };
  const context = vm.createContext({ Math: safeMath, __ctx: ctx, __rand: makeRand(), __ease: ease, __W: W, __H: H });
  vm.runInContext(`var __render = function(ctx, t, W, H, D, rand, ease) {\n${code}\n};`, context, { timeout: 2000 });
  const frame = (t: number, D: number) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    vm.runInContext(`__render(__ctx, ${t}, __W, __H, ${D}, __rand, __ease)`, context, { timeout: 3000 });
  };
  return { canvas, frame };
}

export async function renderMotionAsset(
  assetId: string,
  code: string,
  aspect: Aspect,
  resolution: '1080' | '2160',
  duration: number,
  onProgress?: (p: number) => void
) {
  const dir = assetDir(assetId);
  const [W, H] = motionSize(aspect, resolution);
  const D = duration;
  const total = Math.round(D * FPS);
  const { canvas, frame } = compile(code, W, H);

  // Uji cepat beberapa frame dulu supaya error ketahuan sebelum render penuh
  for (const t of [0, D * 0.37, D * 0.73]) frame(t, D);

  // Poster/preview dari frame tengah
  frame(D / 2, D);
  const previewPath = path.join(dir, 'preview.jpg');
  const png = await canvas.encode('png');
  await sharp(png).resize({ width: 1400, height: 1400, fit: 'inside' }).jpeg({ quality: 85 }).toFile(previewPath);

  const outPath = path.join(dir, 'final.mp4');
  const ff = spawn(FFMPEG_BIN, [
    '-y', '-loglevel', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p',
    '-r', String(FPS), '-movflags', '+faststart', '-an', outPath,
  ]);
  let ffErr = '';
  ff.stderr.on('data', (d) => (ffErr += d));
  const done = new Promise<void>((resolve, reject) => {
    ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg gagal: ${ffErr.slice(0, 400)}`))));
    ff.on('error', reject);
  });

  try {
    for (let i = 0; i < total; i++) {
      frame(i / FPS, D);
      const buf = canvas.data();
      if (!ff.stdin.write(Buffer.from(buf))) await new Promise((r) => ff.stdin.once('drain', r));
      if (onProgress && i % 15 === 0) onProgress(i / total);
    }
  } catch (e) {
    ff.stdin.destroy();
    ff.kill('SIGKILL');
    throw e;
  }
  ff.stdin.end();
  await done;
  return { file_path: outPath, preview_path: previewPath, width: W, height: H, duration: total / FPS, size: fs.statSync(outPath).size };
}
