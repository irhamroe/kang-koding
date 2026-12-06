import {
  deletePresenceRecord,
  isRemotePresenceAvailable,
  readPresenceRecords,
  writePresenceRecord,
} from './firebase.ts';

/**
 * Presence (kehadiran live) siswa.
 * Siswa mengirim heartbeat berkala berisi aktivitas terkini (roadmap / modul / ujian),
 * lalu admin dapat memantau siapa saja yang sedang login dan apa yang sedang dikerjakan.
 */

export type PresenceView = 'roadmap' | 'module' | 'exam' | 'compiler';
export type PresenceRunStatus = 'idle' | 'running' | 'waiting_input' | 'success' | 'error';
export type PresenceExamStage = 'lobby' | 'active' | 'finished' | 'locked';

export interface PresenceRecord {
  nis: string;
  nama: string;
  kelas: string;
  view: PresenceView;
  moduleId?: string;
  moduleTitle?: string;
  runStatus?: PresenceRunStatus;
  codeLines?: number;
  codeSnippet?: string;
  completedCount?: number;
  totalModules?: number;
  examStage?: PresenceExamStage;
  examSecondsLeft?: number;
  examViolations?: number;
  isFullscreen?: boolean;
  tabVisible: boolean;
  startedAt: string;
  moduleStartedAt?: string;
  lastSeen: string;
  userAgent?: string;
}

/** Heartbeat dianggap kedaluwarsa (offline) setelah 3 menit tanpa sinyal. */
export const PRESENCE_TTL_MS = 3 * 60 * 1000;

const memoryPresence = new Map<string, PresenceRecord>();

function keyOf(nis: string): string {
  return nis.trim().toLowerCase();
}

function str(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function num(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

const VIEWS: PresenceView[] = ['roadmap', 'module', 'exam', 'compiler'];
const RUN_STATUSES: PresenceRunStatus[] = ['idle', 'running', 'waiting_input', 'success', 'error'];
const EXAM_STAGES: PresenceExamStage[] = ['lobby', 'active', 'finished', 'locked'];

export function sanitizePresenceInput(raw: Record<string, unknown> | undefined): Omit<
  PresenceRecord,
  'startedAt' | 'lastSeen'
> | null {
  if (!raw) return null;
  const nis = str(raw.nis, 32);
  const nama = str(raw.nama, 100);
  if (!nis || !nama) return null;
  const view = VIEWS.includes(raw.view as PresenceView) ? (raw.view as PresenceView) : 'roadmap';
  const runStatus = RUN_STATUSES.includes(raw.runStatus as PresenceRunStatus)
    ? (raw.runStatus as PresenceRunStatus)
    : undefined;
  const examStage = EXAM_STAGES.includes(raw.examStage as PresenceExamStage)
    ? (raw.examStage as PresenceExamStage)
    : undefined;
  return {
    nis,
    nama,
    kelas: str(raw.kelas, 32) || '-',
    view,
    moduleId: str(raw.moduleId, 80) || undefined,
    moduleTitle: str(raw.moduleTitle, 160) || undefined,
    runStatus,
    codeLines: num(raw.codeLines),
    codeSnippet: typeof raw.codeSnippet === 'string' ? raw.codeSnippet.slice(0, 6000) : undefined,
    completedCount: num(raw.completedCount),
    totalModules: num(raw.totalModules),
    examStage,
    examSecondsLeft: num(raw.examSecondsLeft),
    examViolations: num(raw.examViolations),
    isFullscreen: typeof raw.isFullscreen === 'boolean' ? raw.isFullscreen : undefined,
    tabVisible: raw.tabVisible !== false,
    userAgent: str(raw.userAgent, 200) || undefined,
  };
}

export async function recordPresence(
  input: Omit<PresenceRecord, 'startedAt' | 'lastSeen'>,
): Promise<PresenceRecord> {
  const key = keyOf(input.nis);
  const prev = memoryPresence.get(key);
  const now = new Date().toISOString();
  const prevIsFresh = prev && Date.now() - new Date(prev.lastSeen).getTime() < PRESENCE_TTL_MS;
  const sameModule = prevIsFresh && prev?.moduleId === input.moduleId && prev?.view === input.view;

  const record: PresenceRecord = {
    ...input,
    startedAt: prevIsFresh && prev ? prev.startedAt : now,
    moduleStartedAt:
      input.view === 'module' || input.view === 'exam'
        ? sameModule && prev?.moduleStartedAt
          ? prev.moduleStartedAt
          : now
        : undefined,
    lastSeen: now,
  };
  memoryPresence.set(key, record);
  await writePresenceRecord(key, record);
  return record;
}

export async function removePresence(nis: string): Promise<void> {
  const key = keyOf(nis);
  memoryPresence.delete(key);
  await deletePresenceRecord(key);
}

function isPresenceRecord(value: unknown): value is PresenceRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return typeof v.nis === 'string' && typeof v.lastSeen === 'string';
}

export async function listActivePresence(): Promise<PresenceRecord[]> {
  const merged = new Map<string, PresenceRecord>();

  if (isRemotePresenceAvailable()) {
    const remote = await readPresenceRecords();
    if (remote) {
      for (const item of remote) {
        if (isPresenceRecord(item)) merged.set(keyOf(item.nis), item);
      }
    }
  }

  // Data memori lokal (instance server yang sama) lebih baru → timpa bila lebih segar
  for (const [key, rec] of memoryPresence) {
    const existing = merged.get(key);
    if (!existing || new Date(rec.lastSeen).getTime() >= new Date(existing.lastSeen).getTime()) {
      merged.set(key, rec);
    }
  }

  const now = Date.now();
  const active: PresenceRecord[] = [];
  const expiredKeys: string[] = [];
  for (const [key, rec] of merged) {
    if (now - new Date(rec.lastSeen).getTime() <= PRESENCE_TTL_MS) {
      active.push(rec);
    } else {
      expiredKeys.push(key);
    }
  }

  // Bersihkan presence yang sudah kedaluwarsa (tanpa menunggu agar respons tetap cepat)
  for (const key of expiredKeys) {
    memoryPresence.delete(key);
    if (expiredKeys.length <= 50) void deletePresenceRecord(key);
  }

  return active.sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime());
}
