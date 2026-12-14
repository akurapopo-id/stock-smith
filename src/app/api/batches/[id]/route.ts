import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { deleteBatch, getBatch, listAssets, updateBatch } from '@/lib/db';
import { ASSETS_DIR } from '@/lib/paths';

export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = getBatch(id);
  if (!b) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });
  return NextResponse.json({ batch: b, assets: listAssets(id) });
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = getBatch(id);
  if (!b) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });
  if (b.status === 'generating' || b.status === 'queued') return NextResponse.json({ error: 'Batch masih berjalan.' }, { status: 409 });
  for (const a of listAssets(id)) fs.rmSync(path.join(ASSETS_DIR, a.id), { recursive: true, force: true });
  deleteBatch(id);
  return NextResponse.json({ ok: true });
}

/** Tandai / batalkan tanda "sudah diupload ke Adobe Stock" untuk batch ini. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = getBatch(id);
  if (!b) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  if (typeof body.adobe_uploaded !== 'boolean') return NextResponse.json({ error: 'Field adobe_uploaded wajib boolean.' }, { status: 400 });
  updateBatch(id, { adobe_uploaded_at: body.adobe_uploaded ? new Date().toISOString() : null });
  return NextResponse.json(getBatch(id));
}
