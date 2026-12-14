'use client';

import { useEffect, useRef, useState } from 'react';

// Dialog di dalam halaman sebagai pengganti confirm()/prompt() bawaan browser,
// yang diblokir di beberapa browser tertanam (mis. panel browser aplikasi Claude).

type Req = {
  kind: 'confirm' | 'prompt';
  message: string;
  okLabel: string;
  danger?: boolean;
  placeholder?: string;
  resolve: (v: string | null) => void;
};

let push: ((r: Req) => void) | null = null;

export function askConfirm(message: string, opts: { okLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    if (!push) return resolve(false);
    push({ kind: 'confirm', message, okLabel: opts.okLabel || 'Ya', danger: opts.danger, resolve: (v) => resolve(v !== null) });
  });
}

export function askText(message: string, opts: { okLabel?: string; placeholder?: string } = {}): Promise<string | null> {
  return new Promise((resolve) => {
    if (!push) return resolve(null);
    push({ kind: 'prompt', message, okLabel: opts.okLabel || 'OK', placeholder: opts.placeholder, resolve });
  });
}

export function DialogHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    push = (r) => {
      setText('');
      setReq(r);
    };
    return () => {
      push = null;
    };
  }, []);

  useEffect(() => {
    if (!req) return;
    (req.kind === 'prompt' ? inputRef.current : okRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]); // eslint-disable-line react-hooks/exhaustive-deps

  function close(v: string | null) {
    req?.resolve(v);
    setReq(null);
  }

  if (!req) return null;
  return (
    <div className="modal-bg" onClick={() => close(null)}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <p>{req.message}</p>
        {req.kind === 'prompt' && (
          <textarea ref={inputRef} rows={3} value={text} placeholder={req.placeholder} onChange={(e) => setText(e.target.value)} />
        )}
        <div className="modal-actions">
          <button className="btn" onClick={() => close(null)}>
            Batal
          </button>
          <button ref={okRef} className={`btn primary ${req.danger ? 'danger' : ''}`} onClick={() => close(req.kind === 'prompt' ? text : '')}>
            {req.okLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
