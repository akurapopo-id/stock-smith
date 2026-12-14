import { NextResponse } from 'next/server';
import { getAsset } from '@/lib/db';
import { exportAssets, uploadAssetsSftp } from '@/lib/deliver';

export const dynamic = 'force-dynamic';
export const maxDuration = 3600;

export async function POST(req: Request) {
  const body = await req.json();
  const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
  const assets = ids.map(getAsset).filter((a) => a && a.status === 'approved' && a.file_path) as NonNullable<ReturnType<typeof getAsset>>[];
  if (!assets.length) return NextResponse.json({ error: 'Tidak ada aset berstatus Approved yang dipilih.' }, { status: 400 });
  try {
    if (body.mode === 'sftp') {
      const r = await uploadAssetsSftp(assets);
      return NextResponse.json({ ok: true, dir: r.dir, count: r.uploaded.length });
    }
    const dir = await exportAssets(assets);
    return NextResponse.json({ ok: true, dir, count: assets.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
