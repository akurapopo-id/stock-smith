import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import { CLAUDE_BIN, SANDBOX_DIR } from './paths';

export interface ClaudeResult {
  text: string;
  costUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

/**
 * Memanggil Claude Code CLI dalam mode headless (-p) memakai login akun Claude kamu.
 * Default semua tool dimatikan: Claude hanya menulis teks, tidak bisa membaca/menulis file atau menjalankan perintah.
 * `readOnly: true` hanya mengizinkan tool Read (untuk melihat gambar) di folder sandbox.
 */
export function askClaude(
  prompt: string,
  system: string,
  model: string,
  opts: { timeoutMs?: number; readOnly?: boolean } = {}
): Promise<ClaudeResult> {
  const timeoutMs = opts.timeoutMs ?? 15 * 60 * 1000;
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(CLAUDE_BIN)) {
      return reject(new Error(`Claude Code CLI tidak ditemukan di ${CLAUDE_BIN}`));
    }
    const args = [
      '-p',
      // stream-json: kalau output melewati batas token, Claude Code meminta model melanjutkan di pesan baru
      // dan `result` hanya berisi potongan terakhir. Dengan stream kita bisa menggabungkan semua potongan.
      '--output-format', 'stream-json',
      '--verbose',
      '--model', model,
      '--tools', opts.readOnly ? 'Read' : '',
      ...(opts.readOnly ? ['--allowedTools', 'Read'] : []),
      '--strict-mcp-config',
      '--no-session-persistence',
      '--setting-sources', 'project',
      '--system-prompt', system,
    ];
    const env = { ...process.env, CLAUDE_CODE_MAX_OUTPUT_TOKENS: '32000' };
    delete (env as Record<string, string | undefined>).ANTHROPIC_API_KEY; // pastikan pakai login akun Pro, bukan API key
    const child = spawn(CLAUDE_BIN, args, { cwd: SANDBOX_DIR, env });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error('Claude tidak merespons dalam batas waktu.'));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', () => {
      clearTimeout(timer);
      let parsed: Record<string, unknown> | null = null;
      const parts: string[] = [];
      for (const line of out.split('\n')) {
        if (!line.trim()) continue;
        let m: Record<string, unknown>;
        try {
          m = JSON.parse(line);
        } catch {
          continue;
        }
        if (m.type === 'assistant') {
          const content = ((m.message as { content?: { type: string; text?: string }[] })?.content) || [];
          // Teks sebelum pemakaian tool (mis. "Saya buka gambarnya dulu") bukan bagian jawaban akhir.
          if (content.some((c) => c.type === 'tool_use')) parts.length = 0;
          else for (const c of content) if (c.type === 'text' && c.text) parts.push(c.text);
        } else if (m.type === 'result') parsed = m;
      }
      if (!parsed) {
        const msg = (out + '\n' + err).trim();
        if (/not logged in|\/login/i.test(msg)) return reject(new Error('Claude Code belum login. Jalankan "claude" di Terminal lalu /login dengan akun Pro kamu.'));
        return reject(new Error(`Respons Claude tidak bisa dibaca: ${msg.slice(0, 500)}`));
      }
      const resultText = String(parsed.result ?? '');
      if (parsed.is_error) {
        if (/not logged in|\/login/i.test(resultText)) return reject(new Error('Claude Code belum login. Jalankan "claude" di Terminal lalu /login dengan akun Pro kamu.'));
        if (/limit|usage/i.test(resultText)) return reject(new Error(`Kuota Claude habis atau terbatas: ${resultText.slice(0, 300)}`));
        return reject(new Error(`Claude error: ${resultText.slice(0, 500)}`));
      }
      // Potongan lanjutan disambung langsung (model melanjutkan persis dari titik terpotong).
      const text = parts.length ? parts.join('') : resultText;
      const usage = (parsed.usage || {}) as Record<string, number>;
      resolve({
        text,
        costUsd: typeof parsed.total_cost_usd === 'number' ? parsed.total_cost_usd : null,
        inputTokens: usage.input_tokens ?? null,
        outputTokens: usage.output_tokens ?? null,
      });
    });
    child.stdin.write(prompt);
    child.stdin.end();
  });
}

export function claudeAuthStatus(): Promise<{ installed: boolean; loggedIn: boolean; method: string }> {
  return new Promise((resolve) => {
    if (!fs.existsSync(CLAUDE_BIN)) return resolve({ installed: false, loggedIn: false, method: 'none' });
    execFile(CLAUDE_BIN, ['auth', 'status'], { timeout: 20000 }, (_e, stdout) => {
      try {
        const j = JSON.parse(stdout);
        resolve({ installed: true, loggedIn: !!j.loggedIn, method: String(j.authMethod || 'none') });
      } catch {
        resolve({ installed: true, loggedIn: false, method: 'unknown' });
      }
    });
  });
}
