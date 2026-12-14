import { NextResponse } from 'next/server';
import { execFileSync } from 'node:child_process';
import { claudeAuthStatus } from '@/lib/claude';
import { sftpConfigured } from '@/lib/deliver';
import { DATA_DIR, EXPORTS_DIR } from '@/lib/paths';

export const dynamic = 'force-dynamic';

export async function GET() {
  const claude = await claudeAuthStatus();
  let freeGb: number | null = null;
  try {
    const out = execFileSync('df', ['-k', DATA_DIR]).toString().trim().split('\n').pop()!.split(/\s+/);
    freeGb = Math.round((Number(out[3]) / 1024 / 1024) * 10) / 10;
  } catch {}
  return NextResponse.json({ claude, sftp: sftpConfigured(), freeGb, exportsDir: EXPORTS_DIR, defaultModel: process.env.CLAUDE_MODEL || 'sonnet' });
}
