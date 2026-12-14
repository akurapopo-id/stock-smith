import { NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { deleteAsset, getAsset, updateAsset } from '@/lib/db';
import { runChecks, sanitizeMeta } from '@/lib/compliance';
import { ASSETS_DIR } from '@/lib/paths';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = getAsset(id);
  if (!a) return NextResponse.json({ error: 'Tidak ditemukan' }, { status: 404 });
  const body = await req.json();

  if (body.title !== undefined || body.keywords !== undefined || body.category !== undefined) {
    const kw = Array.isArray(body.keywords) ? body.keywords : String(body.keywords ?? a.keywords.join(',')).split(',');
    const m = sanitizeMeta(String(body.title ?? a.title), kw);
    updateAsset(id, { title: m.title, keywords: m.keywords, category: Number(body.category ?? a.category) });
  }
  const fresh = getAsset(id)!;
  const checks = fresh.file_path ? runChecks(fresh) : fresh.checks;
  updateAsset(id, { checks });

  if (body.status) {
    const s = String(body.status);
    if (s === 'approved' && !fresh.file_path)
      return NextResponse.json({ error: fresh.type === 'flow' ? 'Unggah gambar dari Google Flow dulu sebelum approve.' : 'File hasil render belum ada.' }, { status: 400 });
    if (s === 'ready' && fresh.type === 'flow' && !fresh.file_path) {
      updateAsset(id, { status: 'awaiting' });
      return NextResponse.json(getAsset(id));
    }
    if (s === 'approved' && checks.some((c) => c.level === 'error'))
      return NextResponse.json({ error: 'Masih ada error aturan Adobe. Perbaiki dulu sebelum approve.' }, { status: 400 });
    if (!['approved', 'rejected', 'ready'].includes(s)) return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 });
    updateAsset(id, { status: s as 'approved' | 'rejected' | 'ready' });
  }
  return NextResponse.json(getAsset(id));
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  fs.rmSync(path.join(ASSETS_DIR, id), { recursive: true, force: true });
  deleteAsset(id);
  return NextResponse.json({ ok: true });
}
