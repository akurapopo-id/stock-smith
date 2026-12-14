import { NextResponse } from 'next/server';
import { getAsset, getBatch, updateAsset } from '@/lib/db';
import { saveOriginal } from '@/lib/flow';
import { renderAndCheck } from '@/lib/jobs';

export const dynamic = 'force-dynamic';

/** Unggah gambar hasil Google Flow untuk satu aset Flow, lalu proses (upscale + cek aturan). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = getAsset(id);
  if (!a) return NextResponse.json({ error: 'Aset tidak ditemukan' }, { status: 404 });
  if (a.type !== 'flow') return NextResponse.json({ error: 'Unggah gambar hanya untuk aset Google Flow.' }, { status: 400 });
  if (a.status === 'exported' || a.status === 'uploaded') return NextResponse.json({ error: 'Aset ini sudah dikirim.' }, { status: 409 });
  if (a.status === 'rendering') return NextResponse.json({ error: 'Aset sedang diproses.' }, { status: 409 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'Tidak ada file gambar.' }, { status: 400 });
  if (file.size > 60 * 1024 * 1024) return NextResponse.json({ error: 'File terlalu besar (maks 60 MB).' }, { status: 400 });

  try {
    await saveOriginal(id, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
  // Gambar baru: status kembali ke review dan catatan cek visual lama dihapus.
  updateAsset(id, { status: 'rendering', notes: null, error: null });
  await renderAndCheck(id, getBatch(a.batch_id)!);
  return NextResponse.json(getAsset(id));
}
