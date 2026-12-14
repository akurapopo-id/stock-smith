import { NextResponse } from 'next/server';
import { createBatch, listBatches } from '@/lib/db';
import { startBatch } from '@/lib/jobs';
import type { Aspect, AssetType } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(listBatches());
}

export async function POST(req: Request) {
  const body = await req.json();
  const theme = String(body.theme || '').trim();
  if (!theme) return NextResponse.json({ error: 'Tema wajib diisi.' }, { status: 400 });
  const type = (['vector', 'illustration', 'motion', 'flow'].includes(body.type) ? body.type : 'vector') as AssetType;
  let aspect = (['16:9', '3:2', '4:3', '1:1', '9:16'].includes(body.aspect) ? body.aspect : '16:9') as Aspect;
  if (type === 'motion' && aspect !== '9:16') aspect = '16:9';
  if (type === 'flow' && aspect === '3:2') aspect = '16:9'; // rasio yang tersedia di Google Flow
  const count = Math.max(1, Math.min(20, parseInt(body.count, 10) || 4));
  const duration = Math.max(5, Math.min(30, parseInt(body.duration, 10) || 10));
  const model = ['sonnet', 'opus', 'haiku', 'demo'].includes(body.model) ? body.model : process.env.CLAUDE_MODEL || 'sonnet';
  const b = createBatch({
    theme,
    type,
    aspect,
    count,
    style: String(body.style || ''),
    model,
    duration,
    resolution: body.resolution === '2160' ? '2160' : '1080',
    engine: type === 'motion' && body.engine === 'remotion' ? 'remotion' : 'canvas',
  });
  startBatch(b.id);
  return NextResponse.json(b);
}
