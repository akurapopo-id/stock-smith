import { NextResponse } from 'next/server';
import { describeFlowAsset } from '@/lib/flow';

export const dynamic = 'force-dynamic';
export const maxDuration = 600;

/** Claude melihat gambar Flow lalu menulis ulang metadata + mencatat masalah visual. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await describeFlowAsset(id));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
