import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { transform } from 'esbuild';
import { bundle } from '@remotion/bundler';
import { ensureBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { assetDir, DATA_DIR, ROOT } from './paths';
import type { Aspect } from './types';

export const REMOTION_FPS = 30;
const ENTRY_DIR = path.join(ROOT, 'remotion');
const BUNDLE_DIR = path.join(DATA_DIR, 'remotion-bundle');

/** Ukuran desain komponen (piksel CSS). 4K dirender dengan scale 2. */
export function remotionDesignSize(aspect: Aspect): [number, number] {
  return aspect === '9:16' ? [1080, 1920] : [1920, 1080];
}

/**
 * Membungkus body komponen dari Claude menjadi fungsi `__make(React, R, noise)` lalu
 * mentranspile JSX → React.createElement. Error sintaks ketahuan di sini, sebelum Chrome dibuka.
 */
export async function compileRemotionCode(body: string) {
  const wrapped = `function __make(React, R, noise) {
  const Math = Object.create(globalThis.Math);
  Math.random = () => { throw new Error('Math.random tidak boleh dipakai (gunakan random(seed)).'); };
  const { AbsoluteFill, Sequence, Series, Loop, Freeze, useCurrentFrame, useVideoConfig, interpolate, interpolateColors, spring, Easing, random } = R;
  const { noise2D, noise3D, noise4D } = noise;
  const { useMemo, Fragment } = React;
  return function Scene() {
    const frame = useCurrentFrame();
    const { fps, width: W, height: H, durationInFrames: N } = useVideoConfig();
    const D = N / fps;
    const t = frame / fps;
    const phase = (2 * Math.PI * frame) / N;
${body}
  };
}`;
  try {
    const out = await transform(wrapped, { loader: 'jsx', jsxFactory: 'React.createElement', jsxFragment: 'React.Fragment', target: 'es2020' });
    return out.code;
  } catch (e) {
    const err = e as { errors?: { text: string; location?: { line: number } }[] };
    const first = err.errors?.[0];
    throw new Error(first ? `Kode Remotion tidak valid (baris ${(first.location?.line ?? 0) - 12}): ${first.text}` : (e as Error).message);
  }
}

// Bundle webpack dibuat sekali per proses (dan dibuat ulang hanya jika file di folder remotion/ berubah).
const g = globalThis as unknown as { __remotionBundle?: { key: string; url: Promise<string> } };

function bundleKey() {
  const h = crypto.createHash('sha1');
  for (const f of fs.readdirSync(ENTRY_DIR).sort()) h.update(f + fs.statSync(path.join(ENTRY_DIR, f)).mtimeMs);
  return h.digest('hex');
}

function getBundle(onStatus?: (msg: string) => void) {
  const key = bundleKey();
  if (g.__remotionBundle?.key === key) return g.__remotionBundle.url;
  onStatus?.('Menyiapkan engine Remotion…');
  const url = bundle({ entryPoint: path.join(ENTRY_DIR, 'index.ts'), outDir: BUNDLE_DIR, enableCaching: true });
  g.__remotionBundle = { key, url };
  url.catch(() => (g.__remotionBundle = undefined));
  return url;
}

let browserReady: Promise<unknown> | null = null;
function getBrowser(onStatus?: (msg: string) => void) {
  if (!browserReady) {
    browserReady = ensureBrowser({
      onBrowserDownload: () => ({
        version: null,
        onProgress: ({ percent, alreadyAvailable }) => {
          if (!alreadyAvailable) onStatus?.(`Mengunduh Chrome headless untuk Remotion (sekali saja): ${Math.round(percent * 100)}%`);
        },
      }),
    }).catch((e) => {
      browserReady = null;
      throw e;
    });
  }
  return browserReady;
}

export async function renderRemotionAsset(
  assetId: string,
  body: string,
  aspect: Aspect,
  resolution: '1080' | '2160',
  duration: number,
  onProgress?: (p: number) => void,
  onStatus?: (msg: string) => void
) {
  const dir = assetDir(assetId);
  const [w, h] = remotionDesignSize(aspect);
  const scale = resolution === '2160' ? 2 : 1;
  const durationInFrames = Math.round(duration * REMOTION_FPS);
  const code = await compileRemotionCode(body);
  await getBrowser(onStatus);
  const serveUrl = await getBundle(onStatus);
  const inputProps = { code, width: w, height: h, durationInFrames };
  const licenseKey = process.env.REMOTION_LICENSE_KEY || null;
  const composition = await selectComposition({ serveUrl, id: 'Stock', inputProps, logLevel: 'error' });

  // Frame tengah sebagai poster/preview (sekaligus uji cepat sebelum render penuh)
  const stillPath = path.join(dir, 'preview.png');
  await renderStill({ composition, serveUrl, inputProps, output: stillPath, frame: Math.floor(durationInFrames / 2), imageFormat: 'png', logLevel: 'error', licenseKey });
  const previewPath = path.join(dir, 'preview.jpg');
  await sharp(stillPath).resize({ width: 1400, height: 1400, fit: 'inside' }).jpeg({ quality: 85 }).toFile(previewPath);
  fs.rmSync(stillPath, { force: true });

  const outPath = path.join(dir, 'final.mp4');
  await renderMedia({
    composition,
    serveUrl,
    inputProps,
    codec: 'h264',
    outputLocation: outPath,
    overwrite: true,
    scale,
    crf: 17,
    x264Preset: 'medium',
    pixelFormat: 'yuv420p',
    imageFormat: 'jpeg',
    jpegQuality: 95,
    muted: true,
    logLevel: 'error',
    licenseKey,
    onProgress: ({ progress }) => onProgress?.(progress),
  });
  return { file_path: outPath, preview_path: previewPath, width: w * scale, height: h * scale, duration: durationInFrames / REMOTION_FPS, size: fs.statSync(outPath).size };
}
