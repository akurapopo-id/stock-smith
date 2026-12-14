import { NextResponse } from 'next/server';
import { rerenderAsset } from '@/lib/jobs';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  rerenderAsset(id);
  return NextResponse.json({ ok: true });
}
