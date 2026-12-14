/** 'flow' = ilustrasi yang gambarnya dibuat di Google Flow (Claude menulis prompt + metadata). */
export type AssetType = 'vector' | 'illustration' | 'motion' | 'flow';
export type Aspect = '16:9' | '3:2' | '4:3' | '1:1' | '9:16';
/** Engine render motion: kode Canvas 2D (cepat) atau komponen React Remotion (visual lebih kaya). */
export type MotionEngine = 'canvas' | 'remotion';

export type BatchStatus = 'queued' | 'generating' | 'done' | 'error';
export type AssetStatus =
  | 'rendering'
  | 'awaiting'
  | 'ready'
  | 'error'
  | 'approved'
  | 'rejected'
  | 'exported'
  | 'uploaded';

export interface Check {
  level: 'error' | 'warn' | 'ok';
  msg: string;
}

export interface Batch {
  id: string;
  created_at: string;
  theme: string;
  type: AssetType;
  count: number;
  aspect: Aspect;
  style: string;
  model: string;
  duration: number;
  resolution: '1080' | '2160';
  engine: MotionEngine;
  status: BatchStatus;
  progress: string;
  error: string | null;
  /** Waktu batch ditandai manual "sudah diupload ke Adobe Stock" (null = belum). */
  adobe_uploaded_at: string | null;
}

export interface Asset {
  id: string;
  batch_id: string;
  idx: number;
  type: AssetType;
  status: AssetStatus;
  concept: string;
  title: string;
  keywords: string[];
  category: number;
  source: string;
  file_path: string | null;
  preview_path: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  dhash: string | null;
  /** Ukuran asli gambar sebelum upscale (khusus Flow). */
  src_width: number | null;
  src_height: number | null;
  /** Catatan cek visual dari Claude (khusus Flow). */
  notes: string | null;
  checks: Check[];
  error: string | null;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
}

export interface GenItem {
  concept: string;
  title: string;
  keywords: string[];
  category: number;
  source: string;
}
