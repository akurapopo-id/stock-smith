import type { AssetType, GenItem, MotionEngine } from './types';

// Contoh bawaan untuk menguji pipeline (render, cek aturan, ekspor) TANPA memakai kuota Claude.
const kw = 'abstract, background, geometric, pattern, modern, design, wallpaper, shape, colorful, minimal, banner, template, decoration, creative, graphic, layout, cover, poster, presentation, web, texture, art, bright, contemporary, element';

const svgA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f3d3e"/><stop offset="1" stop-color="#1c6758"/></linearGradient></defs>
<rect width="1600" height="900" fill="url(#g)"/>
<g fill="none" stroke="#e9c46a" stroke-width="6">
<circle cx="1180" cy="430" r="260"/><circle cx="1180" cy="430" r="190" opacity=".6"/><circle cx="1180" cy="430" r="120" opacity=".35"/></g>
<path d="M0 760 C300 650 520 860 820 760 S1300 640 1600 740 V900 H0Z" fill="#e76f51"/>
<path d="M0 820 C360 740 600 900 900 820 S1350 730 1600 800 V900 H0Z" fill="#f4a261"/>
<g fill="#e9c46a"><rect x="150" y="160" width="40" height="40" transform="rotate(45 170 180)"/><rect x="260" y="250" width="24" height="24" transform="rotate(45 272 262)"/><rect x="90" y="300" width="16" height="16" transform="rotate(45 98 308)"/></g>
</svg>`;

const svgB = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
<defs><radialGradient id="r" cx=".3" cy=".3" r=".9"><stop offset="0" stop-color="#ffe5d9"/><stop offset="1" stop-color="#9d8189"/></radialGradient>
<filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .08 0"/><feBlend in="SourceGraphic" mode="multiply"/></filter></defs>
<rect width="1600" height="900" fill="url(#r)"/>
<g filter="url(#n)"><circle cx="420" cy="450" r="300" fill="#d8e2dc"/><circle cx="1150" cy="300" r="220" fill="#ffcad4"/><circle cx="1250" cy="700" r="160" fill="#f4acb7"/></g>
</svg>`;

const motionA = `
const bg = ctx.createLinearGradient(0, 0, W, H);
bg.addColorStop(0, '#0b1d3a'); bg.addColorStop(1, '#3a0b3a');
ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
const p = (2 * Math.PI * t) / D;
for (let i = 0; i < 60; i++) {
  const a = (i / 60) * Math.PI * 2 + p;
  const r = Math.min(W, H) * (0.18 + 0.12 * Math.sin(p * 2 + i * 0.3));
  const x = W / 2 + Math.cos(a) * r * 1.6;
  const y = H / 2 + Math.sin(a) * r;
  ctx.beginPath();
  ctx.arc(x, y, Math.min(W, H) * (0.006 + 0.006 * rand(i)), 0, Math.PI * 2);
  ctx.fillStyle = 'hsla(' + (280 + 60 * Math.sin(a)) + ', 90%, 65%, 0.9)';
  ctx.shadowBlur = 20; ctx.shadowColor = ctx.fillStyle;
  ctx.fill();
}
ctx.shadowBlur = 0;
`;

const remotionA = `
const blobs = useMemo(() => Array.from({ length: 7 }, (_, i) => ({
  hue: 190 + random('h' + i) * 120,
  size: 0.35 + random('s' + i) * 0.35,
  k: 1 + Math.floor(random('k' + i) * 2),
})), []);
const dots = useMemo(() => Array.from({ length: 70 }, (_, i) => i), []);
return (
  <AbsoluteFill style={{ background: 'radial-gradient(circle at 30% 20%, #1b2a6b 0%, #0a0f2c 55%, #05060f 100%)', overflow: 'hidden' }}>
    <AbsoluteFill style={{ filter: 'blur(60px)', mixBlendMode: 'screen' }}>
      {blobs.map((b, i) => {
        const x = W * (0.5 + 0.32 * noise4D('x' + i, i, 0, Math.cos(phase * b.k) * 0.5, Math.sin(phase * b.k) * 0.5));
        const y = H * (0.5 + 0.32 * noise4D('y' + i, 0, i, Math.cos(phase * b.k) * 0.5, Math.sin(phase * b.k) * 0.5));
        const s = Math.min(W, H) * b.size;
        return <div key={i} style={{ position: 'absolute', left: x - s / 2, top: y - s / 2, width: s, height: s, borderRadius: '50%', background: 'radial-gradient(circle, hsla(' + b.hue + ',90%,60%,0.9) 0%, hsla(' + b.hue + ',90%,50%,0) 70%)' }} />;
      })}
    </AbsoluteFill>
    {dots.map((i) => {
      const a = random('a' + i) * Math.PI * 2 + phase;
      const r = Math.min(W, H) * (0.15 + random('r' + i) * 0.4);
      const x = W / 2 + Math.cos(a) * r * 1.4;
      const y = H / 2 + Math.sin(a) * r * 0.8;
      const o = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(phase * 2 + i));
      return <div key={i} style={{ position: 'absolute', left: x, top: y, width: 4, height: 4, borderRadius: 2, background: '#fff', opacity: o, boxShadow: '0 0 12px #9cf' }} />;
    })}
  </AbsoluteFill>
);
`;

export function demoItems(type: AssetType, n: number, start: number, engine: MotionEngine = 'canvas'): GenItem[] {
  const out: GenItem[] = [];
  for (let i = 0; i < n; i++) {
    const k = start + i;
    if (type === 'flow') {
      out.push({
        concept: k % 2 ? 'Demo: meja kerja minimalis dengan ruang kosong' : 'Demo: daun monstera dengan cahaya pagi',
        title: k % 2 ? `Minimal home office desk with laptop and copy space ${k}` : `Monstera leaves in soft morning sunlight on beige wall ${k}`,
        keywords: (k % 2
          ? 'home office, desk, workspace, minimal, copy space, laptop, interior, modern, clean, workplace, table, business, remote work, background, top view, coffee, plant, neutral, bright, lifestyle, freelance, study, room, nobody, scandinavian'
          : 'monstera, leaves, plant, sunlight, shadow, beige, wall, tropical, botanical, nature, background, minimal, morning, light, green, natural, decor, interior, copy space, calm, aesthetic, organic, summer, leaf, foliage'
        ).split(', '),
        category: k % 2 ? 3 : 14,
        source:
          k % 2
            ? 'Photorealistic top-down photograph of a minimal light oak desk with a closed silver laptop, a ceramic coffee cup and a small potted plant arranged in the lower right, large empty area on the left for copy space, soft diffused daylight from a window, neutral warm palette of beige, white and sage green, calm and clean mood, shallow shadows. No text, no letters, no logos, no watermark, no signature.'
            : 'Photorealistic close-up of large monstera leaves casting long soft shadows on a smooth beige plaster wall, early morning golden sunlight from the left, leaves entering the frame from the right edge, generous empty wall space on the left, warm natural palette of deep green and sand, serene minimal mood, fine natural texture. No text, no letters, no logos, no watermark, no signature.',
      });
    } else if (type === 'motion' && engine === 'remotion') {
      out.push({ concept: 'Demo Remotion: aurora blur dengan partikel orbit', title: `Glowing aurora blobs with orbiting particles seamless loop ${k}`, keywords: (kw + ', animation, loop, seamless, motion graphics, aurora, glow').split(', '), category: 8, source: remotionA });
    } else if (type === 'motion') {
      out.push({ concept: 'Demo: partikel neon berputar seamless loop', title: `Neon particle orbit seamless loop background ${k}`, keywords: (kw + ', animation, loop, seamless, motion graphics, neon').split(', '), category: 8, source: motionA });
    } else {
      out.push({
        concept: k % 2 ? 'Demo: lanskap geometris senja' : 'Demo: bentuk pastel bertekstur',
        title: k % 2 ? `Geometric sunset landscape with golden circles ${k}` : `Soft pastel circles textured abstract background ${k}`,
        keywords: kw.split(', '),
        category: 8,
        source: type === 'vector' || k % 2 ? svgA : svgB,
      });
    }
  }
  return out;
}
