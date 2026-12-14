import { NextResponse } from 'next/server';
import { regenerateAsset } from '@/lib/jobs';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  regenerateAsset(id, String(body.note || ''));
  return NextResponse.json({ ok: true });
}
