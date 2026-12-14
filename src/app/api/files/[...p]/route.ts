import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '@/lib/paths';

const TYPES: Record<string, string> = { '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.png': 'image/png', '.webp': 'image/webp' };

export async function GET(req: Request, { params }: { params: Promise<{ p: string[] }> }) {
  const { p } = await params;
  const file = path.resolve(DATA_DIR, ...p);
  if (!file.startsWith(DATA_DIR + path.sep) || !fs.existsSync(file)) return new Response('Not found', { status: 404 });
  const stat = fs.statSync(file);
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.get('range');
  if (range && type === 'video/mp4') {
    const [s, e] = range.replace('bytes=', '').split('-');
    const start = parseInt(s, 10);
    const end = e ? parseInt(e, 10) : stat.size - 1;
    const stream = fs.createReadStream(file, { start, end });
    return new Response(stream as unknown as ReadableStream, {
      status: 206,
      headers: { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) },
    });
  }
  return new Response(fs.readFileSync(file), { headers: { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': String(stat.size) } });
}
