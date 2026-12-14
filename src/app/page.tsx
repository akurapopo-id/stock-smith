'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORIES } from '@/lib/categories';
import type { Asset, AssetType, Batch } from '@/lib/types';
import { DialogHost, askConfirm, askText } from './dialog';

type BatchRow = Batch & { asset_count: number; approved_count: number };
interface Status {
  claude: { installed: boolean; loggedIn: boolean; method: string };
  sftp: boolean;
  freeGb: number | null;
  exportsDir: string;
  defaultModel: string;
}

const TYPE_LABEL: Record<AssetType, string> = { vector: 'Vektor SVG', illustration: 'Ilustrasi', flow: 'Ilustrasi · Google Flow', motion: 'Motion graphic' };
const TYPE_SHORT: Record<AssetType, string> = { vector: 'Vektor', illustration: 'Ilustrasi', flow: 'Flow', motion: 'Motion' };
const FLOW_URL = 'https://labs.google/fx/tools/flow';
const STATUS_LABEL: Record<string, string> = {
  rendering: 'Memproses',
  awaiting: 'Menunggu gambar',
  ready: 'Perlu review',
  error: 'Gagal',
  approved: 'Approved',
  rejected: 'Rejected',
  exported: 'Diekspor',
  uploaded: 'Terupload',
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
type AdobeFilter = 'all' | 'pending' | 'uploaded';
const ADOBE_FILTER_KEY = 'stock-studio:adobe-filter';

const fileUrl = (p: string | null, v?: string) => (p ? `/api/files/${p.split('/data/').pop()}?v=${v ?? ''}` : '');

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' } });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Terjadi kesalahan');
  return j;
}

/** Unggah satu gambar hasil Google Flow ke aset Flow. */
async function uploadFlowImage(assetId: string, file: File): Promise<Asset> {
  const fd = new FormData();
  fd.append('file', file);
  const r = await fetch(`/api/assets/${assetId}/upload`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({ error: `Upload gagal (${r.status})` }));
  if (!r.ok) throw new Error(j.error || 'Upload gagal');
  return j;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Cadangan untuk browser tertanam yang memblokir Clipboard API
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

const imageFiles = (list: FileList | null) => Array.from(list || []).filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));

// Lebar panel kiri/kanan yang bisa diatur dengan drag, disimpan di localStorage
const PANEL_KEY = 'stock-studio:panels';
const PANEL_DEFAULT = { left: 320, right: 280 };
const PANEL_MIN = 200;
const PANEL_MAX = 560;
const MAIN_MIN = 360;

type Side = 'left' | 'right';
interface PanelState {
  left: number;
  right: number;
  hideLeft: boolean;
  hideRight: boolean;
}
const PANEL_INIT: PanelState = { ...PANEL_DEFAULT, hideLeft: false, hideRight: false };

function usePanels() {
  const [p, setP] = useState<PanelState>(PANEL_INIT);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PANEL_KEY) || 'null');
      if (saved && typeof saved.left === 'number' && typeof saved.right === 'number')
        setP({ left: saved.left, right: saved.right, hideLeft: !!saved.hideLeft, hideRight: !!saved.hideRight });
    } catch {}
  }, []);
  const save = (next: PanelState) => {
    try {
      localStorage.setItem(PANEL_KEY, JSON.stringify(next));
    } catch {}
    return next;
  };
  const resize = useCallback((side: Side, px: number | null) => {
    setP((prev) => {
      const otherHidden = side === 'left' ? prev.hideRight : prev.hideLeft;
      const other = otherHidden ? 0 : side === 'left' ? prev.right : prev.left;
      const maxByViewport = window.innerWidth - other - MAIN_MIN;
      const v = px === null ? PANEL_DEFAULT[side] : Math.round(Math.max(PANEL_MIN, Math.min(PANEL_MAX, maxByViewport, px)));
      return save({ ...prev, [side]: v });
    });
  }, []);
  const toggle = useCallback((side: Side) => {
    setP((prev) => save(side === 'left' ? { ...prev, hideLeft: !prev.hideLeft } : { ...prev, hideRight: !prev.hideRight }));
  }, []);
  return { panels: p, resize, toggle };
}

function PanelToggle({ side, hidden, onToggle }: { side: Side; hidden: boolean; onToggle: (side: Side) => void }) {
  const name = side === 'left' ? 'panel kiri' : 'panel Batch';
  // Panah menunjuk ke arah gerakan panel: kiri disembunyikan ke kiri, kanan ke kanan
  const arrow = side === 'left' ? (hidden ? '›' : '‹') : hidden ? '‹' : '›';
  return (
    <button
      className={`ptoggle ${side} ${hidden ? 'collapsed' : ''}`}
      onClick={() => onToggle(side)}
      title={`${hidden ? 'Tampilkan' : 'Sembunyikan'} ${name}`}
      aria-label={`${hidden ? 'Tampilkan' : 'Sembunyikan'} ${name}`}
      aria-expanded={!hidden}
    >
      {arrow}
    </button>
  );
}

function Resizer({ side, width, onResize }: { side: Side; width: number; onResize: (side: Side, px: number | null) => void }) {
  const [drag, setDrag] = useState(false);
  const start = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = width;
    setDrag(true);
    document.body.classList.add('resizing');
    const move = (ev: PointerEvent) => onResize(side, side === 'left' ? w0 + (ev.clientX - x0) : w0 - (ev.clientX - x0));
    const up = () => {
      setDrag(false);
      document.body.classList.remove('resizing');
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 40 : 10;
    if (e.key === 'ArrowLeft') onResize(side, width + (side === 'left' ? -step : step));
    else if (e.key === 'ArrowRight') onResize(side, width + (side === 'left' ? step : -step));
    else return;
    e.preventDefault();
  };
  return (
    <div
      className={`resizer ${side} ${drag ? 'on' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={side === 'left' ? 'Ubah lebar panel kiri' : 'Ubah lebar panel Batch'}
      aria-valuenow={width}
      tabIndex={0}
      title="Geser untuk mengubah lebar · klik dua kali untuk reset"
      onPointerDown={start}
      onDoubleClick={() => onResize(side, null)}
      onKeyDown={key}
    />
  );
}

export default function Page() {
  const [status, setStatus] = useState<Status | null>(null);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ batch: Batch; assets: Asset[] } | null>(null);
  const [msg, setMsg] = useState<string>('');
  const [adobeFilter, setAdobeFilterState] = useState<AdobeFilter>('all');
  const { panels, resize: resizePanel, toggle: togglePanel } = usePanels();

  const loadBatches = useCallback(async () => setBatches(await api<BatchRow[]>('/api/batches')), []);
  const loadDetail = useCallback(async (id: string) => setDetail(await api(`/api/batches/${id}`)), []);

  useEffect(() => {
    api<Status>('/api/status').then(setStatus).catch(() => {});
    loadBatches();
  }, [loadBatches]);

  useEffect(() => {
    const f = localStorage.getItem(ADOBE_FILTER_KEY);
    if (f === 'pending' || f === 'uploaded') setAdobeFilterState(f);
  }, []);
  const setAdobeFilter = (f: AdobeFilter) => {
    setAdobeFilterState(f);
    try {
      localStorage.setItem(ADOBE_FILTER_KEY, f);
    } catch {}
  };
  const uploadedCount = batches.filter((b) => b.adobe_uploaded_at).length;
  const shownBatches = batches.filter((b) => (adobeFilter === 'all' ? true : adobeFilter === 'uploaded' ? !!b.adobe_uploaded_at : !b.adobe_uploaded_at));

  useEffect(() => {
    if (!sel) return setDetail(null);
    loadDetail(sel);
  }, [sel, loadDetail]);

  // Polling selama ada pekerjaan berjalan
  const busy = detail?.batch.status === 'generating' || detail?.batch.status === 'queued' || detail?.assets.some((a) => a.status === 'rendering');
  const anyBusy = batches.some((b) => b.status === 'generating' || b.status === 'queued');
  useEffect(() => {
    if (!busy && !anyBusy) return;
    const t = setInterval(() => {
      if (sel) loadDetail(sel);
      loadBatches();
    }, 2000);
    return () => clearInterval(t);
  }, [busy, anyBusy, sel, loadDetail, loadBatches]);

  return (
    <div
      className="app"
      style={{ '--lw': `${panels.hideLeft ? 0 : panels.left}px`, '--rw': `${panels.hideRight ? 0 : panels.right}px` } as React.CSSProperties}
    >
      <DialogHost />
      {!panels.hideLeft && <Resizer side="left" width={panels.left} onResize={resizePanel} />}
      {!panels.hideRight && <Resizer side="right" width={panels.right} onResize={resizePanel} />}
      <PanelToggle side="left" hidden={panels.hideLeft} onToggle={togglePanel} />
      <PanelToggle side="right" hidden={panels.hideRight} onToggle={togglePanel} />
      <aside className={`side left ${panels.hideLeft ? 'collapsed' : ''}`}>
        <div className="brand">
          Stock Studio
          <small>Generator aset Adobe Stock · lokal</small>
        </div>
        <StatusChips s={status} />
        <NewBatch
          defaultModel={status?.defaultModel || 'sonnet'}
          disabled={!status?.claude.loggedIn}
          onCreated={(b) => {
            loadBatches();
            setSel(b.id);
          }}
        />
      </aside>

      <main className="main">
        {msg && (
          <div className="error-box" style={{ color: 'var(--ink)', background: 'var(--chip)' }} onClick={() => setMsg('')}>
            {msg}
          </div>
        )}
        {status && !status.claude.loggedIn && <LoginHelp installed={status.claude.installed} />}
        {!detail ? (
          <div className="empty">
            <h2>Mulai dengan membuat batch</h2>
            <p>Tulis tema di panel kiri, pilih jenis aset dan jumlah variasi, lalu klik Generate.</p>
          </div>
        ) : (
          <BatchView
            data={detail}
            sftp={!!status?.sftp}
            reload={() => {
              loadDetail(detail.batch.id);
              loadBatches();
            }}
            onDeleted={() => {
              setSel(null);
              loadBatches();
            }}
            notify={setMsg}
          />
        )}
      </main>

      <aside className={`side right ${panels.hideRight ? 'collapsed' : ''}`}>
        <div className="batches">
          <h3>Batch</h3>
          {batches.length > 0 && (
            <div className="seg bfilter" role="group" aria-label="Filter status upload Adobe Stock">
              <button className={adobeFilter === 'all' ? 'on' : ''} onClick={() => setAdobeFilter('all')}>
                Semua {batches.length}
              </button>
              <button className={adobeFilter === 'pending' ? 'on' : ''} onClick={() => setAdobeFilter('pending')} title="Batch yang belum ditandai sudah diupload ke Adobe Stock">
                Belum {batches.length - uploadedCount}
              </button>
              <button className={adobeFilter === 'uploaded' ? 'on' : ''} onClick={() => setAdobeFilter('uploaded')} title="Batch yang sudah ditandai diupload ke Adobe Stock">
                Sudah {uploadedCount}
              </button>
            </div>
          )}
          {batches.length === 0 && <span className="hint">Belum ada batch.</span>}
          {batches.length > 0 && shownBatches.length === 0 && (
            <span className="hint">{adobeFilter === 'uploaded' ? 'Belum ada batch yang ditandai sudah diupload.' : 'Semua batch sudah diupload ke Adobe Stock.'}</span>
          )}
          {shownBatches.map((b) => (
            <button key={b.id} className={`bitem ${sel === b.id ? 'on' : ''} ${b.adobe_uploaded_at ? 'adobe-done' : ''}`} onClick={() => setSel(b.id)}>
              <span className="t">
                {b.adobe_uploaded_at && (
                  <span className="adobe-tag" title={`Diupload ke Adobe Stock ${fmtDate(b.adobe_uploaded_at)}`}>
                    ✓ Adobe
                  </span>
                )}
                {b.theme}
              </span>
              <span className="m">
                {TYPE_LABEL[b.type]} · {b.asset_count}/{b.count}
                {b.approved_count ? ` · ${b.approved_count} approved` : ''}
                {b.status === 'generating' || b.status === 'queued' ? ' · berjalan…' : b.status === 'error' ? ' · gagal' : ''}
              </span>
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

function StatusChips({ s }: { s: Status | null }) {
  if (!s) return <div className="status"><span className="chip">Memeriksa…</span></div>;
  return (
    <div className="status">
      <span className={`chip ${s.claude.loggedIn ? 'ok' : 'bad'}`}>
        Claude: {s.claude.loggedIn ? 'login' : s.claude.installed ? 'belum login' : 'tidak terinstal'}
      </span>
      <span className={`chip ${s.sftp ? 'ok' : ''}`}>SFTP: {s.sftp ? 'siap' : 'tidak diatur'}</span>
      {s.freeGb !== null && <span className={`chip ${s.freeGb < 10 ? 'warn' : ''}`}>Disk: {s.freeGb} GB</span>}
    </div>
  );
}

function LoginHelp({ installed }: { installed: boolean }) {
  return (
    <div className="error-box" style={{ color: 'var(--ink)' }}>
      <b>Claude Code belum {installed ? 'login' : 'terinstal'}.</b>
      {'\n'}Buka Terminal lalu jalankan: <code>~/.local/bin/claude</code>, ketik <code>/login</code>, pilih akun Claude (Pro). Setelah selesai, muat ulang halaman ini.
    </div>
  );
}

function NewBatch({ onCreated, disabled, defaultModel }: { onCreated: (b: Batch) => void; disabled: boolean; defaultModel: string }) {
  const [type, setType] = useState<AssetType>('vector');
  const [theme, setTheme] = useState('');
  const [style, setStyle] = useState('');
  const [count, setCount] = useState(4);
  const [aspect, setAspect] = useState('16:9');
  const [duration, setDuration] = useState(10);
  const [resolution, setResolution] = useState('1080');
  const [engine, setEngine] = useState<'canvas' | 'remotion'>('canvas');
  const [model, setModel] = useState(defaultModel);
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => setModel(defaultModel), [defaultModel]);
  const aspects = type === 'motion' ? ['16:9', '9:16'] : type === 'flow' ? ['16:9', '4:3', '1:1', '9:16'] : ['16:9', '3:2', '4:3', '1:1', '9:16'];
  useEffect(() => {
    if (!aspects.includes(aspect)) setAspect('16:9');
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps

  const calls = Math.ceil(count / (type === 'motion' ? (engine === 'remotion' ? 2 : 4) : type === 'flow' ? 8 : 3));

  async function submit() {
    setErr('');
    setSending(true);
    try {
      const b = await api<Batch>('/api/batches', { method: 'POST', body: JSON.stringify({ type, theme, style, count, aspect, duration, resolution, engine, model }) });
      setTheme('');
      onCreated(b);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="form">
      <h3 className="section-title">Batch baru</h3>
      <div className="seg">
        {(Object.keys(TYPE_LABEL) as AssetType[]).map((t) => (
          <button key={t} className={type === t ? 'on' : ''} onClick={() => setType(t)}>
            {TYPE_SHORT[t]}
          </button>
        ))}
      </div>
      {type === 'flow' && (
        <span className="hint">
          Claude menulis prompt + metadata. Gambarnya kamu buat di{' '}
          <a href={FLOW_URL} target="_blank" rel="noreferrer">
            Google Flow
          </a>{' '}
          (pakai langganan Google-mu), lalu unggah hasilnya ke sini.
        </span>
      )}
      <label>
        Tema / brief
        <textarea rows={4} value={theme} onChange={(e) => setTheme(e.target.value)} placeholder="cth: pola geometris Ramadan dengan bulan sabit dan lentera, warna emas dan hijau zamrud" />
      </label>
      <label>
        Gaya visual (opsional)
        <input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="cth: flat minimalis, isometrik, line art" />
      </label>
      <div className="row">
        <label>
          Jumlah
          <input type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value))))} />
        </label>
        <label>
          Rasio
          <select value={aspect} onChange={(e) => setAspect(e.target.value)}>
            {aspects.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
      </div>
      {type === 'motion' && (
        <label>
          Engine
          <select value={engine} onChange={(e) => setEngine(e.target.value as 'canvas' | 'remotion')}>
            <option value="canvas">Canvas (cepat, loop abstrak)</option>
            <option value="remotion">Remotion (visual lebih kaya, render lebih lama)</option>
          </select>
        </label>
      )}
      {type === 'motion' && engine === 'remotion' && (
        <span className="hint">Render pertama mengunduh Chrome headless (~100 MB) dan menyiapkan engine, jadi agak lama. Berikutnya lebih cepat.</span>
      )}
      {type === 'motion' && (
        <div className="row">
          <label>
            Durasi (detik)
            <input type="number" min={5} max={30} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
          </label>
          <label>
            Resolusi
            <select value={resolution} onChange={(e) => setResolution(e.target.value)}>
              <option value="1080">Full HD</option>
              <option value="2160">4K (lambat)</option>
            </select>
          </label>
        </div>
      )}
      <label>
        Model Claude
        <select value={model} onChange={(e) => setModel(e.target.value)}>
          <option value="sonnet">Sonnet (seimbang)</option>
          <option value="opus">Opus (terbaik, kuota cepat habis)</option>
          <option value="haiku">Haiku (hemat, kualitas lebih rendah)</option>
          <option value="demo">Demo tanpa Claude (uji pipeline)</option>
        </select>
      </label>
      <button className="btn primary" disabled={(disabled && model !== 'demo') || sending || !theme.trim()} onClick={submit}>
        {sending ? 'Mengirim…' : type === 'flow' ? `Buat ${count} prompt Flow` : `Generate ${count} aset`}
      </button>
      <span className="hint">≈ {calls} panggilan Claude untuk batch ini.</span>
      {err && <div className="error-box">{err}</div>}
    </div>
  );
}

function BatchView({ data, sftp, reload, onDeleted, notify }: { data: { batch: Batch; assets: Asset[] }; sftp: boolean; reload: () => void; onDeleted: () => void; notify: (m: string) => void }) {
  const { batch, assets } = data;
  const [delivering, setDelivering] = useState(false);
  const approved = useMemo(() => assets.filter((a) => a.status === 'approved'), [assets]);
  const ready = assets.filter((a) => a.status === 'ready');
  const running = batch.status === 'generating' || batch.status === 'queued';
  const isFlow = batch.type === 'flow';
  const awaiting = assets.filter((a) => a.status === 'awaiting');
  const [importing, setImporting] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  /** Impor banyak gambar sekaligus: dipasang berurutan ke aset yang masih menunggu (#1, #2, …). */
  async function bulkImport(files: File[]) {
    if (!files.length) return;
    const targets = [...awaiting].sort((x, y) => x.idx - y.idx);
    if (!targets.length) return notify('Tidak ada aset yang menunggu gambar. Untuk mengganti gambar, pakai tombol di kartunya.');
    files.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
    const pairs = targets.slice(0, files.length).map((a, i) => [a, files[i]] as const);
    const errs: string[] = [];
    for (const [i, [a, f]] of pairs.entries()) {
      setImporting(`Memproses ${i + 1}/${pairs.length}…`);
      try {
        await uploadFlowImage(a.id, f);
      } catch (e) {
        errs.push(`#${a.idx} (${f.name}): ${(e as Error).message}`);
      }
      reload();
    }
    setImporting('');
    const extra = files.length - pairs.length;
    const lines = [`${pairs.length - errs.length} gambar dipasang ke aset #${pairs.map(([a]) => a.idx).join(', #')} (urut nama file).`];
    if (extra > 0) lines.push(`${extra} file tidak dipakai karena tidak ada aset lain yang menunggu.`);
    notify([...lines, ...errs].join('\n'));
  }

  async function bulk(status: 'approved' | 'rejected') {
    const errs: string[] = [];
    for (const a of ready) {
      try {
        await api(`/api/assets/${a.id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
      } catch (e) {
        errs.push(`#${a.idx}: ${(e as Error).message}`);
      }
    }
    if (errs.length) notify(errs.join('\n'));
    reload();
  }

  async function deliver(mode: 'folder' | 'sftp') {
    if (mode === 'sftp' && !(await askConfirm(`Upload ${approved.length} aset ke Adobe Stock lewat SFTP?`, { okLabel: 'Upload' }))) return;
    setDelivering(true);
    try {
      const r = await api<{ dir: string; count: number }>('/api/deliver', { method: 'POST', body: JSON.stringify({ mode, ids: approved.map((a) => a.id) }) });
      notify(
        mode === 'sftp'
          ? `✅ ${r.count} aset terupload via SFTP. Folder berisi metadata.csv dibuka di Finder: ${r.dir}\nLanjutkan di portal Adobe: Upload CSV → centang "Created using generative AI tools" → Submit.`
          : `✅ ${r.count} aset disiapkan di: ${r.dir}\nDrag file ke portal Adobe, lalu Upload CSV → centang "Created using generative AI tools" → Submit. Panduan lengkap ada di CARA-SUBMIT.txt.`
      );
      reload();
    } catch (e) {
      notify(`Gagal: ${(e as Error).message}`);
    } finally {
      setDelivering(false);
    }
  }

  const [marking, setMarking] = useState(false);
  async function toggleAdobe() {
    const next = !batch.adobe_uploaded_at;
    if (!next && !(await askConfirm('Hapus tanda "sudah diupload ke Adobe Stock" dari batch ini?', { okLabel: 'Hapus tanda' }))) return;
    setMarking(true);
    try {
      await api(`/api/batches/${batch.id}`, { method: 'PATCH', body: JSON.stringify({ adobe_uploaded: next }) });
      reload();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setMarking(false);
    }
  }

  async function removeBatch() {
    if (!(await askConfirm('Hapus batch ini beserta semua file lokalnya? File yang sudah diekspor di folder exports tidak ikut terhapus.', { okLabel: 'Hapus', danger: true }))) return;
    try {
      await api(`/api/batches/${batch.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  return (
    <>
      <div className="head">
        <div>
          <h1>{batch.theme}</h1>
          <p>
            {TYPE_LABEL[batch.type]} · {batch.aspect}
            {batch.type === 'motion' ? ` · ${batch.engine === 'remotion' ? 'Remotion' : 'Canvas'} · ${batch.duration}s · ${batch.resolution === '2160' ? '4K' : 'Full HD'}` : ''} · {batch.model === 'demo' ? 'demo' : `Claude ${batch.model}`}
            {batch.style ? ` · ${batch.style}` : ''}
          </p>
          {running && (
            <div className="progress">
              <span className="spin" /> {batch.progress}
            </div>
          )}
          {batch.status === 'error' && <div className="error-box">{batch.error}</div>}
          {batch.adobe_uploaded_at && <div className="adobe-banner">✓ Sudah diupload ke Adobe Stock · {fmtDate(batch.adobe_uploaded_at)}</div>}
        </div>
        <div className="toolbar">
          <button
            className={`btn sm ${batch.adobe_uploaded_at ? '' : 'ok'}`}
            disabled={marking || running}
            onClick={toggleAdobe}
            title={batch.adobe_uploaded_at ? 'Hapus tanda sudah diupload' : 'Tandai batch ini sudah kamu upload/submit ke Adobe Stock'}
          >
            {batch.adobe_uploaded_at ? 'Batalkan tanda Adobe' : '✓ Tandai sudah upload ke Adobe'}
          </button>
          {isFlow && (
            <>
              <a className="btn sm" href={FLOW_URL} target="_blank" rel="noreferrer">
                Buka Google Flow ↗
              </a>
              <button className="btn sm primary" disabled={!awaiting.length || !!importing || running} onClick={() => importRef.current?.click()}>
                {importing || `Impor gambar (${awaiting.length} menunggu)`}
              </button>
              <input
                ref={importRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                onChange={(e) => {
                  bulkImport(imageFiles(e.target.files));
                  e.target.value = '';
                }}
              />
            </>
          )}
          <button className="btn sm ok" disabled={!ready.length} onClick={() => bulk('approved')}>
            Approve semua yang lolos
          </button>
          <button className="btn sm bad" disabled={!ready.length} onClick={() => bulk('rejected')}>
            Reject sisa
          </button>
          <button className="btn sm" disabled={running} onClick={removeBatch}>
            Hapus batch
          </button>
        </div>
      </div>

      {isFlow && assets.length > 0 && <FlowSteps aspect={batch.aspect} />}
      {assets.length === 0 && running && <div className="empty">{isFlow ? 'Claude sedang menulis prompt…' : 'Claude sedang menulis desain pertama…'}</div>}
      <div className="grid">
        {assets.map((a) => (
          <AssetCard key={a.id + a.updated_at} a={a} reload={reload} notify={notify} locked={running} />
        ))}
      </div>

      <div className="dock">
        <div className="info">
          <b>{approved.length}</b> aset approved siap dikirim.{' '}
          {!sftp && <span>SFTP belum diatur, jadi gunakan mode folder dan drag-and-drop.</span>}
        </div>
        <button className="btn" disabled={!approved.length || delivering} onClick={() => deliver('folder')}>
          Siapkan folder + CSV
        </button>
        <button className="btn primary" disabled={!approved.length || delivering || !sftp} onClick={() => deliver('sftp')}>
          {delivering ? 'Mengirim…' : 'Upload via SFTP'}
        </button>
      </div>
    </>
  );
}

function AssetCard({ a, reload, notify, locked }: { a: Asset; reload: () => void; notify: (m: string) => void; locked: boolean }) {
  const [title, setTitle] = useState(a.title);
  const [kw, setKw] = useState(a.keywords.join(', '));
  const [cat, setCat] = useState(a.category);
  const dirty = title !== a.title || kw !== a.keywords.join(', ') || cat !== a.category;
  const kwCount = kw.split(',').map((k) => k.trim()).filter(Boolean).length;
  const delivered = a.status === 'exported' || a.status === 'uploaded';

  async function patch(body: Record<string, unknown>) {
    try {
      await api(`/api/assets/${a.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      reload();
    } catch (e) {
      notify((e as Error).message);
      reload();
    }
  }
  async function regen() {
    const note = await askText('Ada catatan revisi untuk Claude? (opsional)', { okLabel: 'Regenerate', placeholder: 'mis. warna lebih cerah, komposisi lebih lega' });
    if (note === null) return;
    await api(`/api/assets/${a.id}/regenerate`, { method: 'POST', body: JSON.stringify({ note }) });
    reload();
  }
  async function del() {
    if (!(await askConfirm('Hapus aset ini dari aplikasi?', { okLabel: 'Hapus', danger: true }))) return;
    await api(`/api/assets/${a.id}`, { method: 'DELETE' });
    reload();
  }

  const isFlow = a.type === 'flow';
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [work, setWork] = useState('');
  const [copied, setCopied] = useState(false);

  async function upload(files: File[]) {
    const f = files[0];
    if (!f) return notify('Pilih file JPG, PNG, atau WebP.');
    setWork('Memproses gambar…');
    try {
      await uploadFlowImage(a.id, f);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setWork('');
      reload();
    }
  }
  async function describe() {
    setWork('Claude melihat gambar…');
    try {
      await api(`/api/assets/${a.id}/describe`, { method: 'POST' });
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setWork('');
      reload();
    }
  }
  async function copyPrompt() {
    if (await copyText(a.source)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } else notify('Gagal menyalin. Pilih teks prompt lalu salin manual (⌘C).');
  }
  const dropProps = isFlow && !delivered
    ? {
        onDragOver: (e: React.DragEvent) => {
          e.preventDefault();
          setDrag(true);
        },
        onDragLeave: () => setDrag(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setDrag(false);
          if (!work && a.status !== 'rendering') upload(imageFiles(e.dataTransfer.files));
        },
      }
    : {};

  const preview = fileUrl(a.preview_path, a.updated_at);
  const spec =
    a.width && a.height
      ? `${a.width}×${a.height}px · ${((a.width * a.height) / 1e6).toFixed(1)} MP${a.duration ? ` · ${a.duration}s` : ''} · ${a.type === 'vector' ? 'SVG' : a.type === 'motion' ? 'MP4' : 'JPEG'}${
          a.src_width && a.src_height && a.src_width !== a.width ? ` · asli ${a.src_width}×${a.src_height}` : ''
        }`
      : '';

  return (
    <div className={`card ${a.status}`}>
      {isFlow && (
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            upload(imageFiles(e.target.files));
            e.target.value = '';
          }}
        />
      )}
      <div className={`thumb ${drag ? 'drag' : ''}`} {...dropProps}>
        {work || a.status === 'rendering' ? (
          <span className="thumb-msg">
            <span className="spin" /> {work}
          </span>
        ) : isFlow && a.status === 'awaiting' ? (
          <button className="dropzone" onClick={() => fileRef.current?.click()} disabled={locked}>
            <b>Tarik gambar dari Flow ke sini</b>
            <span>atau klik untuk memilih file (JPG/PNG/WebP)</span>
          </button>
        ) : a.type === 'motion' && a.file_path ? (
          <video src={fileUrl(a.file_path, a.updated_at)} poster={preview} muted loop playsInline autoPlay controls />
        ) : preview ? (
          <a href={fileUrl(a.type === 'vector' ? a.file_path : a.preview_path, a.updated_at)} target="_blank" rel="noreferrer">
            <img src={preview} alt={a.title} />
          </a>
        ) : null}
        <span className={`badge ${a.status}`}>
          #{a.idx} · {STATUS_LABEL[a.status]}
        </span>
      </div>
      <div className="body">
        {a.concept && <div className="concept">{a.concept}</div>}
        {isFlow && (
          <details className="prompt" open={a.status === 'awaiting'}>
            <summary>
              Prompt Flow
              <button className="btn sm" onClick={(e) => (e.preventDefault(), copyPrompt())}>
                {copied ? 'Tersalin ✓' : 'Salin prompt'}
              </button>
            </summary>
            <p>{a.source}</p>
          </details>
        )}
        {spec && <div className="spec">{spec}</div>}
        <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} disabled={delivered} placeholder="Judul" />
        <textarea rows={3} value={kw} onChange={(e) => setKw(e.target.value)} disabled={delivered} placeholder="keyword, dipisah koma" />
        <div className="row" style={{ alignItems: 'center' }}>
          <select value={cat} onChange={(e) => setCat(Number(e.target.value))} disabled={delivered}>
            {Object.entries(CATEGORIES).map(([n, name]) => (
              <option key={n} value={n}>
                {n}. {name}
              </option>
            ))}
          </select>
          <span className="kwcount" style={{ color: kwCount > 49 ? 'var(--err)' : undefined }}>
            {title.length}/70 · {kwCount}/49 kw
          </span>
        </div>
        {a.error && <div className="error-box">{a.error}</div>}
        <ul className="checks">
          {a.checks.map((c, i) => (
            <li key={i} className={c.level}>
              {c.level === 'error' ? '✕' : c.level === 'warn' ? '!' : '✓'} {c.msg}
            </li>
          ))}
        </ul>
        {!delivered && (
          <div className="actions">
            {dirty && (
              <button className="btn sm primary" onClick={() => patch({ title, keywords: kw, category: cat })}>
                Simpan metadata
              </button>
            )}
            {a.status !== 'approved' && a.status !== 'rendering' && a.status !== 'error' && a.status !== 'awaiting' && (
              <button className="btn sm ok" disabled={dirty} onClick={() => patch({ status: 'approved' })}>
                Approve
              </button>
            )}
            {a.status === 'approved' && (
              <button className="btn sm" onClick={() => patch({ status: 'ready' })}>
                Batal approve
              </button>
            )}
            {a.status !== 'rejected' && a.status !== 'rendering' && (
              <button className="btn sm bad" onClick={() => patch({ status: 'rejected' })}>
                Reject
              </button>
            )}
            {isFlow && a.file_path && (
              <button className="btn sm" disabled={!!work || a.status === 'rendering'} onClick={describe} title="Claude melihat gambar lalu menulis ulang judul & keyword serta mencari masalah visual (memakai kuota)">
                Metadata dari gambar
              </button>
            )}
            {isFlow && a.status !== 'awaiting' && (
              <button className="btn sm" disabled={!!work || locked || a.status === 'rendering'} onClick={() => fileRef.current?.click()}>
                Ganti gambar
              </button>
            )}
            <button
              className="btn sm"
              disabled={locked || a.status === 'rendering' || !!work}
              onClick={regen}
              title={isFlow ? 'Minta Claude menulis prompt baru (gambar lama dihapus, memakai kuota)' : 'Minta Claude membuat ulang (memakai kuota)'}
            >
              {isFlow ? 'Prompt baru' : 'Regenerate'}
            </button>
            <button className="btn sm" disabled={a.status === 'rendering'} onClick={del}>
              Hapus
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FlowSteps({ aspect }: { aspect: string }) {
  return (
    <ol className="flow-steps">
      <li>
        <b>Salin prompt</b> dari kartu, lalu buka{' '}
        <a href={FLOW_URL} target="_blank" rel="noreferrer">
          Google Flow
        </a>{' '}
        dan pilih mode gambar.
      </li>
      <li>
        Set rasio <b>{aspect}</b>, tempel prompt, lalu generate. Pilih variasi terbaik yang bebas teks, logo, watermark, dan cacat anatomi.
      </li>
      <li>
        Download dalam ukuran <b>2K/4K</b> kalau tersedia. Gambar di bawah 4 MP akan di-upscale otomatis, tapi hasilnya kurang tajam.
      </li>
      <li>
        Tarik gambarnya ke kartu yang sesuai, atau pakai <b>Impor gambar</b> untuk beberapa file sekaligus (dipasang ke #1, #2, … sesuai urutan nama file).
      </li>
      <li>
        Klik <b>Metadata dari gambar</b> agar Claude mencocokkan judul dan keyword dengan isi gambar sekaligus mengecek cacat visual. Setelah itu review, lalu Approve.
      </li>
    </ol>
  );
}
