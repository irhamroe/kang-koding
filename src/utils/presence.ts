import { useEffect, useRef } from 'react';

export interface PresencePayload {
  nis: string;
  nama: string;
  kelas: string;
  view: 'roadmap' | 'module' | 'exam' | 'compiler';
  moduleId?: string;
  moduleTitle?: string;
  runStatus?: 'idle' | 'running' | 'waiting_input' | 'success' | 'error';
  codeLines?: number;
  codeSnippet?: string;
  completedCount?: number;
  totalModules?: number;
  examStage?: 'lobby' | 'active' | 'finished' | 'locked';
  examSecondsLeft?: number;
  examViolations?: number;
  isFullscreen?: boolean;
}

const HEARTBEAT_INTERVAL_MS = 35_000;
const CHANGE_DEBOUNCE_MS = 800;

function postJson(url: string, body: unknown, preferBeacon = false): void {
  const json = JSON.stringify(body);
  if (preferBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const ok = navigator.sendBeacon(url, new Blob([json], { type: 'application/json' }));
      if (ok) return;
    } catch {
      // Fallback ke fetch keepalive
    }
  }
  void fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: json,
    keepalive: true,
  }).catch(() => {
    // Abaikan kegagalan jaringan sementara
  });
}

/**
 * Mengirim heartbeat kehadiran siswa ke server agar admin dapat memantau
 * siswa yang sedang login & modul yang sedang dikerjakan secara live.
 */
export function usePresenceHeartbeat(payload: PresencePayload | null, enabled = true): void {
  const payloadRef = useRef<PresencePayload | null>(payload);
  payloadRef.current = payload;

  // Kunci perubahan penting (tanpa isi kode) untuk memicu heartbeat cepat saat aktivitas berubah
  const changeKey = payload
    ? [
        payload.nis,
        payload.view,
        payload.moduleId ?? '',
        payload.runStatus ?? '',
        payload.completedCount ?? 0,
        payload.examStage ?? '',
        payload.examViolations ?? 0,
        payload.isFullscreen ? '1' : '0',
      ].join('|')
    : '';

  const send = (beacon = false) => {
    const current = payloadRef.current;
    if (!current || !current.nis) return;
    postJson(
      '/api/presence/heartbeat',
      {
        ...current,
        tabVisible: typeof document === 'undefined' ? true : document.visibilityState === 'visible',
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      },
      beacon,
    );
  };

  // Heartbeat periodik + saat tab berganti visibilitas
  useEffect(() => {
    if (!enabled || !payloadRef.current?.nis) return;
    send();
    const interval = window.setInterval(() => send(), HEARTBEAT_INTERVAL_MS);
    const handleVisibility = () => send(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, payload?.nis]);

  // Heartbeat cepat saat siswa membuka modul / menjalankan kode / menyelesaikan modul
  useEffect(() => {
    if (!enabled || !changeKey) return;
    const timer = window.setTimeout(() => send(), CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, changeKey]);
}

/** Memberi tahu server bahwa siswa keluar / logout. */
export function sendPresenceLeave(nis: string | undefined | null): void {
  const clean = nis?.trim();
  if (!clean) return;
  postJson('/api/presence/leave', { nis: clean }, true);
}
