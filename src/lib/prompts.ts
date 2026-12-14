import { CATEGORY_LIST_TEXT } from './categories';
import type { Aspect, AssetType, GenItem, MotionEngine } from './types';

/** Ruang koordinat desain (viewBox). File akhir di-skala ke resolusi Adobe. */
export const DESIGN_SIZE: Record<Aspect, [number, number]> = {
  '16:9': [1600, 900],
  '3:2': [1500, 1000],
  '4:3': [1600, 1200],
  '1:1': [1200, 1200],
  '9:16': [900, 1600],
};

const META_RULES = `
METADATA RULES (Adobe Stock):
- TITLE: plain English description of the main subject, max 70 characters, NO commas, no words like "AI", "generative", "vector file", "4K", no prompt parameters.
- KEYWORDS: 30-45 English keywords, single words or short phrases, ordered by relevance (the 10 most important first), comma-separated, no duplicates, no technical data.
- Never use brand names, trademarks, logos, real people, celebrities, fictional characters, artist names ("in the style of ..."), government agencies, or newsworthy events in content, title or keywords.
- CATEGORY: one number from: ${CATEGORY_LIST_TEXT}.
`;

const FORMAT = `
OUTPUT FORMAT (strict, no other text, no markdown fences):
===ITEM===
CONCEPT: <one short sentence describing the design idea>
TITLE: <title>
KEYWORDS: <k1, k2, k3, ...>
CATEGORY: <number>
---BEGIN SOURCE---
<source>
---END SOURCE---
===END ITEM===
(repeat for every item)
`;

export function systemPrompt(type: AssetType, engine: MotionEngine = 'canvas') {
  const base = `You are a senior stock-content designer producing commercially useful, high-quality original assets for Adobe Stock. Buyers are designers, marketers and agencies: make assets that are versatile (copy space where it fits, clean composition, harmonious palettes), technically clean and clearly different from each other. Every item in a batch must differ in composition, palette and concept — no near-duplicates.`;
  if (type === 'flow') {
    return `${base}
You do NOT draw the image yourself. You write a text-to-image PROMPT that the user will paste into Google Flow (Google's image models such as Nano Banana / Imagen), plus the Adobe Stock metadata for the image that prompt will produce.
PROMPT RULES (the SOURCE is the prompt only, plain English, one paragraph of 60-140 words):
- Describe concretely: main subject, setting, composition and camera angle/framing, where the copy space is, lighting, color palette, mood, and the medium/rendering style (e.g. "photorealistic studio photograph", "soft 3D render", "flat vector-style illustration", "watercolor painting").
- Aim for what sells on Adobe Stock: clear focal subject, uncluttered backgrounds, realistic and diverse but generic people only when they help, natural poses, correct anatomy, believable lighting.
- Always end the prompt with: "No text, no letters, no logos, no watermark, no signature."
- Never mention brand names, trademarks, logos, real people, celebrities, fictional characters, artist names or "in the style of ...", copyrighted designs, or recognizable landmarks that need property releases. No prompt weights or parameters (no --ar, no "8k", no "trending on").
- The aspect ratio is set in Flow, so do not put it in the prompt.
${META_RULES}
- Title and keywords must describe what the prompt shows (the user can re-check them against the final image later).
${FORMAT}`;
  }
  if (type === 'motion' && engine === 'remotion') {
    return `${base}
You create motion graphics as a React component for Remotion (rendered frame by frame in headless Chrome, then encoded to MP4).
The SOURCE is the BODY of the component function (do not write the signature, imports or exports). It must end with a \`return (...)\` of JSX.
These are ALREADY DEFINED in scope — use them, never redeclare them:
  - frame (current frame number), fps (30), N (total frames), W, H (composition size in CSS px: 1920x1080 for 16:9, 1080x1920 for 9:16; 4K is an automatic 2x upscale, so always design in these px), D (duration in seconds), t (time in seconds = frame/fps)
  - phase = 2*Math.PI*frame/N (goes 0 -> 2π over the clip: use Math.sin/Math.cos of phase, or multiples of it, for loops)
  - React, useMemo, Fragment
  - Remotion: AbsoluteFill, Sequence, Loop, interpolate, interpolateColors, spring, Easing, random(seed) (deterministic, returns [0,1))
  - @remotion/noise: noise2D(seed, x, y), noise3D(seed, x, y, z), noise4D(seed, x, y, z, w) — smooth noise in [-1,1]. For a seamless loop sample noise on a circle, e.g. noise4D('s', x, y, Math.cos(phase)*0.6, Math.sin(phase)*0.6).
What you can use: inline styles, absolutely positioned <div>s, CSS gradients (linear/radial/conic), border-radius, box-shadow, CSS filter (blur, saturate, hue-rotate), mix-blend-mode, backdrop-filter, transforms incl. 3D (perspective, rotateX/Y, preserve-3d), and inline <svg> with paths, gradients, masks, clipPath and SVG filters (feTurbulence, feGaussianBlur, feDisplacementMap). Build lists of elements with arrays + .map() and stable keys.
Rules:
- Pure function of frame: no Math.random (use random(seed)), no Date, no state, no effects, no timers, no fetch, no external images/fonts/URLs.
- SEAMLESS LOOP: the frame at N must look identical to frame 0. Drive every motion by periodic functions of phase (integer multiples only), or by noise sampled on a circle of phase. Do not use spring/interpolate on raw frame unless the result is made periodic.
- Fill the whole frame every time (opaque background on the root AbsoluteFill).
- No text, letters or numbers on screen, no logos.
- Keep it renderable: at most ~300 DOM/SVG elements and at most a few large blur filters; prefer transforms and opacity for animation.
- Keep each SOURCE compact, under ~12 KB: reuse shapes via small helper components and .map(), symmetry and transforms instead of long hand-written path lists. For characters, build them from a few simple shapes (ellipses, rounded rects, short paths) and animate them with transforms.
- Aim for premium, polished motion: depth (layers with parallax), soft lighting, rich but harmonious palettes, smooth easing, subtle grain or glow where it helps. Leave calm areas usable as copy space when it fits.
${META_RULES}
- Keywords should also include motion terms (animation, loop, seamless, motion graphics, background...) where relevant.
${FORMAT}`;
  }
  if (type === 'motion') {
    return `${base}
You create motion graphics as JavaScript code that draws ONE FRAME on an HTML Canvas 2D context.
The SOURCE is the BODY of this function (do not write the signature):
  function render(ctx, t, W, H, D, rand, ease)
  - ctx: CanvasRenderingContext2D (standard 2D API only: paths, arcs, gradients, transforms, globalAlpha, globalCompositeOperation, shadowBlur, lineWidth, etc.). No ctx.filter, no images, no fonts/fillText.
  - t: time in seconds (0 <= t < D), W/H: canvas size in pixels (use RELATIVE sizes, e.g. W*0.1), D: duration in seconds.
  - rand(seed): deterministic pseudo-random in [0,1) for a given number seed. Math.random is NOT available.
  - ease: object with easeInOut(x), easeOut(x), easeIn(x) for x in [0,1].
Rules: the function must be a pure function of t (same t => same frame), must clear/paint the full background every frame, must be a SEAMLESS LOOP (frame at t=D equals frame at t=0, use periodic functions of 2*Math.PI*t/D), smooth motion without flicker, no text, max ~400 drawn shapes per frame for performance. No external variables except Math and the function arguments; you may define helper functions/consts inside the body.
${META_RULES}
- Keywords should also include motion terms (animation, loop, seamless, motion graphics, background...) where relevant.
${FORMAT}`;
  }
  const vectorRules =
    type === 'vector'
      ? `This is a VECTOR asset. Use only <path>, <rect>, <circle>, <ellipse>, <line>, <polyline>, <polygon>, <g>, <defs>, <linearGradient>, <radialGradient>, <stop>, <clipPath>. NO <text>, NO <image>, NO <filter>, NO <mask>, NO <foreignObject>, NO <script>, NO <style> blocks, NO CSS — use presentation attributes (fill, stroke, opacity...). RGB colors only.`
      : `This is a RASTER ILLUSTRATION that will be rendered to a high-resolution JPEG. You may use gradients, <filter> (feGaussianBlur, feTurbulence for texture, feDropShadow), masks, patterns and opacity for rich depth and texture. NO <text>, NO <image>, NO <foreignObject>, NO <script>, NO external references. Fill the entire canvas (no transparent background).`;
  return `${base}
You create artwork as hand-written SVG code.
${vectorRules}
The SOURCE is one complete <svg> element with xmlns="http://www.w3.org/2000/svg" and the exact viewBox given in the request. Keep each SVG under ~12 KB: use smart paths, symmetry via <g transform>, and reuse of gradients rather than thousands of elements. Make it look professional, detailed and polished — not clip-art.
${META_RULES}
${FORMAT}`;
}

export function userPrompt(opts: {
  type: AssetType;
  theme: string;
  style: string;
  aspect: Aspect;
  n: number;
  duration: number;
  avoid: string[];
  engine?: MotionEngine;
}) {
  const [w, h] = DESIGN_SIZE[opts.aspect];
  const kind =
    opts.type === 'vector' ? 'vector illustrations' : opts.type === 'illustration' ? 'illustrations' : opts.type === 'flow' ? 'Google Flow image prompts (each one a different stock image)' : 'looping motion graphics';
  const lines = [
    `Create ${opts.n} distinct ${kind} for Adobe Stock.`,
    `Theme / brief from the user (may be in Indonesian, write metadata in English): ${opts.theme}`,
  ];
  if (opts.style.trim()) lines.push(`Visual style: ${opts.style}`);
  if (opts.type === 'motion' && opts.engine === 'remotion') {
    const [cw, ch] = opts.aspect === '9:16' ? [1080, 1920] : [1920, 1080];
    lines.push(`Remotion component, aspect ratio ${opts.aspect} (W=${cw}, H=${ch}), duration D = ${opts.duration} seconds (N = ${opts.duration * 30} frames at 30 fps), seamless loop.`);
  } else if (opts.type === 'motion') lines.push(`Aspect ratio ${opts.aspect}, duration D = ${opts.duration} seconds, seamless loop.`);
  else if (opts.type === 'flow') lines.push(`The image will be generated at aspect ratio ${opts.aspect}; compose for that frame.`);
  else lines.push(`Use viewBox="0 0 ${w} ${h}" (aspect ${opts.aspect}).`);
  if (opts.avoid.length) lines.push(`Already made (do NOT repeat these concepts): ${opts.avoid.map((a) => `"${a}"`).join('; ')}`);
  lines.push(`Return exactly ${opts.n} items in the required format.`);
  return lines.join('\n');
}

export function parseItems(text: string): GenItem[] {
  const items: GenItem[] = [];
  const blocks = text.split('===ITEM===').slice(1);
  for (const raw of blocks) {
    const block = raw.split('===END ITEM===')[0];
    const field = (name: string) => {
      const m = block.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, 'mi'));
      return m ? m[1].trim() : '';
    };
    const src = block.match(/---BEGIN SOURCE---\s*([\s\S]*?)\s*---END SOURCE---/);
    if (!src) continue;
    let source = src[1].trim();
    source = source.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
    items.push({
      concept: field('CONCEPT'),
      title: field('TITLE'),
      keywords: field('KEYWORDS').split(',').map((k) => k.trim()).filter(Boolean),
      category: parseInt(field('CATEGORY'), 10) || 8,
      source,
    });
  }
  return items;
}

/** Prompt untuk Claude (dengan tool Read) agar menulis metadata dari gambar hasil Flow. */
export function describeImagePrompt(file: string, flowPrompt: string) {
  return `Use the Read tool to open the image file "${file}" (relative to the current directory) and look at it carefully.
It is a stock image generated from this prompt: """${flowPrompt}"""
Write Adobe Stock metadata for what is ACTUALLY visible in the image (not what the prompt asked for).
${META_RULES}
Also review the image like an Adobe Stock inspector. List any problems: visible text or letters, logos, watermarks, signatures, brand-like elements, recognizable real people or landmarks, distorted hands/faces/anatomy, melted or illogical objects, heavy artifacts, noise or blur.
OUTPUT FORMAT (strict, no other text, no markdown):
TITLE: <title>
KEYWORDS: <k1, k2, k3, ...>
CATEGORY: <number>
ISSUES: <short list of problems in Indonesian, separated by "; ", or "none">`;
}

export function parseDescribe(text: string) {
  const field = (name: string) => {
    const m = text.match(new RegExp(`^\\s*${name}:\\s*(.+)$`, 'mi'));
    return m ? m[1].trim() : '';
  };
  const issues = field('ISSUES');
  return {
    title: field('TITLE'),
    keywords: field('KEYWORDS').split(',').map((k) => k.trim()).filter(Boolean),
    category: parseInt(field('CATEGORY'), 10) || 0,
    issues: /^(none|tidak ada|-)\.?$/i.test(issues) ? '' : issues,
  };
}
