import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_EXAM_PACKAGES,
  DEFAULT_EXAM_SETTINGS,
  DEFAULT_LEARNING_MODULES,
} from './defaultCurriculum.ts';
import {
  clearLogsInFirestore,
  deleteExamPackageFromFirestore,
  deleteLearningModuleFromFirestore,
  deleteStudentFromFirestore,
  deleteSubmissionFromFirestore,
  deleteSubmissionsBatchFromFirestore,
  flushFirebaseSyncs,
  getDeterministicSecretSeed,
  getFirebaseStatus,
  initializeFirebaseStore,
  patchStudentFieldsInFirebase,
  readSingleStudentFromFirebase,
  syncExamPackageToFirestore,
  syncExamSettingsToFirestore,
  syncLearningModuleToFirestore,
  syncLogToFirestore,
  syncStudentsBatchToFirestore,
  syncStudentToFirestore,
  syncSubmissionToFirestore,
  syncTeacherAuthToFirestore,
} from './firebase.ts';
import type {
  ActivityLogEntry,
  CodeSubmission,
  ExamPackage,
  ExamSettings,
  ExamStatus,
  Language,
  LearningModule,
  LogSeverity,
  RoadmapModuleSubmission,
  StoreData,
  StoredAiGrade,
  StudentRecord,
} from './types.ts';

const DATA_DIR =
  process.env.KANGKODING_DATA_DIR?.trim() ||
  (process.env.VERCEL
    ? path.join(os.tmpdir(), 'kangkoding-data')
    : path.resolve(process.cwd(), 'data'));
const DATA_FILE = path.join(DATA_DIR, 'kodesma-store.json');

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  const firebaseSeed = getDeterministicSecretSeed();
  if (firebaseSeed) {
    return firebaseSeed;
  }
  return EPHEMERAL_FALLBACK_SECRET;
}

const DEFAULT_STUDENTS: StudentRecord[] = [
  {
    nis: '2026001',
    nama: 'Alya Putri Ramadhani',
    kelas: 'XII IPA 1',
    bahasa: 'python',
    nilai: 95,
    pelanggaran: 0,
    status: 'Selesai',
    paketUjian: 'UTS — Pengolahan Nilai & Kelulusan',
    waktuSelesai: '2026-12-01T08:42:15.000Z',
    kodeTerakhir: `a = int(input())\nb = int(input())\nc = int(input())\nrata = (a + b + c) // 3\nstatus = "Lulus" if rata >= 75 else "Remedial"\nprint(f"Rata-rata: {rata}")\nprint(f"Status: {status}")`,
  },
  {
    nis: '2026002',
    nama: 'Bagas Pratama Wijaya',
    kelas: 'XII IPA 1',
    bahasa: 'cpp',
    nilai: 88,
    pelanggaran: 0,
    status: 'Selesai',
    paketUjian: 'UTS — Pengolahan Nilai & Kelulusan',
    waktuSelesai: '2026-12-01T08:48:02.000Z',
    kodeTerakhir: `#include <iostream>\nusing namespace std;\nint main() {\n    int a, b, c;\n    cin >> a >> b >> c;\n    int rata = (a + b + c) / 3;\n    cout << "Rata-rata: " << rata << endl;\n    cout << "Status: " << (rata >= 75 ? "Lulus" : "Remedial") << endl;\n    return 0;\n}`,
  },
  {
    nis: '2026003',
    nama: 'Citra Dewi Lestari',
    kelas: 'XII IPA 1',
    bahasa: 'python',
    nilai: 40,
    pelanggaran: 1,
    status: 'Dihentikan (Pelanggaran)',
    paketUjian: 'UTS — Pengolahan Nilai & Kelulusan',
    waktuSelesai: '2026-12-01T08:31:44.000Z',
    kodeTerakhir: `a = int(input())\nb = int(input())\n# Belum selesai saat sesi dihentikan`,
  },
  {
    nis: '2026004',
    nama: 'Dimas Aditya Saputra',
    kelas: 'XI IPA 2',
    bahasa: 'cpp',
    nilai: null,
    pelanggaran: 0,
    status: 'Belum Ujian',
  },
  {
    nis: '2026005',
    nama: 'Eka Nabila Sari',
    kelas: 'XI IPA 2',
    bahasa: 'python',
    nilai: 92,
    pelanggaran: 0,
    status: 'Selesai',
    paketUjian: 'Ujian Praktik — Pola & Deret Aritmetika',
    waktuSelesai: '2026-12-01T09:15:10.000Z',
  },
  {
    nis: '2026006',
    nama: 'Farhan Hakim Nugroho',
    kelas: 'XI IPA 2',
    bahasa: 'cpp',
    nilai: null,
    pelanggaran: 0,
    status: 'Belum Ujian',
  },
  {
    nis: '2026007',
    nama: 'Gita Maharani Kusuma',
    kelas: 'X-A',
    bahasa: 'python',
    nilai: 85,
    pelanggaran: 0,
    status: 'Selesai',
    paketUjian: 'UTS — Pengolahan Nilai & Kelulusan',
    waktuSelesai: '2026-12-01T09:20:33.000Z',
  },
  {
    nis: '2026008',
    nama: 'Hendra Gunawan',
    kelas: 'X-A',
    bahasa: 'python',
    nilai: null,
    pelanggaran: 0,
    status: 'Belum Ujian',
  },
];

const DEFAULT_LOGS: ActivityLogEntry[] = [
  {
    id: 'log-seed-1',
    timestamp: '2026-12-01T08:15:00.000Z',
    nis: '2026001',
    nama: 'Alya Putri Ramadhani',
    kelas: 'XII IPA 1',
    aktivitas: 'Mulai Ujian',
    tingkat: 'normal',
    detail: 'Memasuki mode layar penuh untuk paket UTS — Pengolahan Nilai & Kelulusan (Python).',
  },
  {
    id: 'log-seed-2',
    timestamp: '2026-12-01T08:31:40.000Z',
    nis: '2026003',
    nama: 'Citra Dewi Lestari',
    kelas: 'XII IPA 1',
    aktivitas: 'Pindah Tab Browser',
    tingkat: 'critical',
    detail: 'Terdeteksi perpindahan tab atau jendela diminimalkan (visibilitychange: hidden).',
  },
  {
    id: 'log-seed-3',
    timestamp: '2026-12-01T08:31:44.000Z',
    nis: '2026003',
    nama: 'Citra Dewi Lestari',
    kelas: 'XII IPA 1',
    aktivitas: 'Sesi Dihentikan Otomatis',
    tingkat: 'critical',
    detail: 'Sesi ujian dikunci otomatis akibat pelanggaran pindah tab. Kode tersimpan dengan skor 40.',
  },
  {
    id: 'log-seed-4',
    timestamp: '2026-12-01T08:42:15.000Z',
    nis: '2026001',
    nama: 'Alya Putri Ramadhani',
    kelas: 'XII IPA 1',
    aktivitas: 'Ujian Selesai',
    tingkat: 'normal',
    detail: 'Mengumpulkan jawaban secara bersih tanpa pelanggaran. Nilai otomatis: 95.',
  },
];

const LEGACY_DEFAULT_MODULE_IDS = new Set([
  'mod-intro-python',
  'mod-luas-persegi',
  'mod-predikat-nilai',
  'mod-perulangan-genap',
  'mod-statistik-kelas',
  'mod-fungsi-faktorial',
  'mod-dict-siswa',
]);

function upgradeLegacyModulesIfNeeded(modules: LearningModule[] | undefined): LearningModule[] {
  if (!Array.isArray(modules) || modules.length === 0) {
    return structuredClone(DEFAULT_LEARNING_MODULES);
  }
  const isAllLegacySeed = modules.every((m) => LEGACY_DEFAULT_MODULE_IDS.has(m.id));
  if (isAllLegacySeed) {
    return structuredClone(DEFAULT_LEARNING_MODULES);
  }
  const richMod1 = DEFAULT_LEARNING_MODULES.find((m) => m.id === 'mod-variabel-tipe-data');
  const richMod4 = DEFAULT_LEARNING_MODULES.find((m) => m.id === 'mod-percabangan-python');
  return modules
    .map((m, idx) => {
      const normalizedOrder =
        typeof m.order === 'number' && Number.isFinite(m.order) && m.order > 0 ? m.order : idx + 1;
      if (
        richMod1 &&
        m.id === 'mod-variabel-tipe-data' &&
        typeof m.material === 'string' &&
        m.material.startsWith('Di Python, variabel berfungsi sebagai wadah untuk menyimpan data')
      ) {
        return { ...structuredClone(richMod1), order: normalizedOrder };
      }
      if (
        richMod4 &&
        m.id === 'mod-percabangan-python' &&
        typeof m.material === 'string' &&
        m.material.startsWith('Percabangan di Python menggunakan kata kunci')
      ) {
        return { ...structuredClone(richMod4), order: normalizedOrder };
      }
      return {
        ...m,
        order: normalizedOrder,
      };
    })
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

let cache: StoreData | null = null;

function ensureStoreLoaded(): StoreData {
  if (cache) return cache;
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      cache = {
        teacherAuth: parsed.teacherAuth ?? null,
        students: Array.isArray(parsed.students) ? parsed.students : [...DEFAULT_STUDENTS],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [...DEFAULT_LOGS],
        submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
        examPackages:
          Array.isArray(parsed.examPackages) && parsed.examPackages.length > 0
            ? parsed.examPackages
            : structuredClone(DEFAULT_EXAM_PACKAGES),
        learningModules: upgradeLegacyModulesIfNeeded(parsed.learningModules),
        examSettings: {
          ...DEFAULT_EXAM_SETTINGS,
          ...(parsed.examSettings ?? {}),
        },
      };
      return cache;
    }
  } catch {
    // Fall back to defaults if file is corrupted
  }
  cache = {
    teacherAuth: null,
    students: [...DEFAULT_STUDENTS],
    logs: [...DEFAULT_LOGS],
    submissions: [],
    examPackages: structuredClone(DEFAULT_EXAM_PACKAGES),
    learningModules: structuredClone(DEFAULT_LEARNING_MODULES),
    examSettings: { ...DEFAULT_EXAM_SETTINGS },
  };
  persistStore(cache);
  return cache;
}

export interface SyncVersions {
  config: string;
  students: string;
  submissions: string;
  logs: string;
  updatedAt: string;
}

type StoreChangeListener = (versions: SyncVersions) => void;
const storeListeners = new Set<StoreChangeListener>();
let lastStoreUpdatedAt = new Date().toISOString();

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

function computeSyncVersions(data: StoreData, updatedAt = lastStoreUpdatedAt): SyncVersions {
  return {
    config: fnv1aHash(
      JSON.stringify({
        examSettings: data.examSettings,
        examPackages: data.examPackages,
        learningModules: data.learningModules,
      }),
    ),
    students: fnv1aHash(
      JSON.stringify(
        data.students.map((s) => [
          s.nis,
          s.nama,
          s.kelas,
          s.bahasa,
          s.nilai,
          s.status,
          s.pelanggaran,
          s.paketUjian,
          s.waktuSelesai,
          s.completedModules,
          s.moduleGrades,
          s.moduleSubmissions,
        ]),
      ),
    ),
    submissions: fnv1aHash(
      JSON.stringify(
        data.submissions.map((sub) => [
          sub.id,
          sub.nis,
          sub.judul,
          sub.submittedAt,
          sub.nilaiGuru,
          sub.catatanGuru,
          sub.gradedAt,
          sub.status,
        ]),
      ),
    ),
    logs: fnv1aHash(
      `${data.logs.length}:${data.logs[0]?.id ?? ''}:${data.logs[0]?.timestamp ?? ''}`,
    ),
    updatedAt,
  };
}

export function getSyncVersions(): SyncVersions {
  return computeSyncVersions(ensureStoreLoaded());
}

export function subscribeStoreChanges(listener: StoreChangeListener): () => void {
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

function notifyStoreListeners(data: StoreData): void {
  lastStoreUpdatedAt = new Date().toISOString();
  if (storeListeners.size === 0) return;
  const versions = computeSyncVersions(data, lastStoreUpdatedAt);
  for (const listener of storeListeners) {
    try {
      listener(versions);
    } catch {
      // Ignore individual subscriber delivery errors
    }
  }
}

function persistStore(data: StoreData): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
  notifyStoreListeners(data);
}

let activeInitPromise: Promise<{
  mode: 'realtime-database' | 'firestore' | 'local-json';
  projectId?: string;
  databaseUrl?: string;
  error?: string;
}> | null = null;
let lastFirebaseSyncAt = 0;

export async function initStore(
  forceRefresh = false,
  maxAgeMs = 0,
): Promise<{
  mode: 'realtime-database' | 'firestore' | 'local-json';
  projectId?: string;
  databaseUrl?: string;
  error?: string;
}> {
  const isRemote = getFirebaseStatus().mode !== 'local-json';
  if (cache && isRemote) {
    if (!forceRefresh && maxAgeMs <= 0) {
      return getFirebaseStatus();
    }
    if (maxAgeMs > 0 && Date.now() - lastFirebaseSyncAt < maxAgeMs) {
      return getFirebaseStatus();
    }
  }
  if (activeInitPromise) {
    return activeInitPromise;
  }
  activeInitPromise = (async () => {
    await flushFirebaseSyncs();
    const localSeed = ensureStoreLoaded();
    const firebaseData = await initializeFirebaseStore(localSeed);
    if (firebaseData) {
      firebaseData.learningModules = upgradeLegacyModulesIfNeeded(firebaseData.learningModules);
      cache = firebaseData;
      lastFirebaseSyncAt = Date.now();
    }
    return getFirebaseStatus();
  })().finally(() => {
    activeInitPromise = null;
  });
  return activeInitPromise;
}

export async function flushStoreSyncs(): Promise<void> {
  await flushFirebaseSyncs();
}

export function getStoreInfo(): {
  mode: 'realtime-database' | 'firestore' | 'local-json';
  projectId?: string;
  databaseUrl?: string;
  error?: string;
} {
  return getFirebaseStatus();
}

export function getAuthStatus(): { isConfigured: boolean; isEnvManaged: boolean } {
  const envPass = process.env.TEACHER_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return { isConfigured: true, isEnvManaged: true };
  }
  const store = ensureStoreLoaded();
  return { isConfigured: store.teacherAuth !== null, isEnvManaged: false };
}

function hashPasscode(passcode: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function setupInitialTeacherPasscode(passcode: string): { ok: boolean; error?: string } {
  const status = getAuthStatus();
  if (status.isConfigured) {
    return { ok: false, error: 'Kata sandi admin sudah dikonfigurasi.' };
  }
  const clean = passcode.trim();
  if (clean.length < 4 || clean.length > 64) {
    return { ok: false, error: 'Kata sandi admin harus antara 4 hingga 64 karakter.' };
  }
  const store = ensureStoreLoaded();
  const { salt, hash } = hashPasscode(clean);
  store.teacherAuth = {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  persistStore(store);
  syncTeacherAuthToFirestore(store.teacherAuth);
  return { ok: true };
}

export function changeTeacherPasscode(
  currentPasscode: string,
  newPasscode: string,
): { ok: boolean; error?: string } {
  const envPass = process.env.TEACHER_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return {
      ok: false,
      error: 'Kata sandi dikelola melalui variabel lingkungan TEACHER_PASSCODE.',
    };
  }
  if (!verifyTeacherPasscode(currentPasscode)) {
    return { ok: false, error: 'Kata sandi saat ini tidak sesuai.' };
  }
  const clean = newPasscode.trim();
  if (clean.length < 4 || clean.length > 64) {
    return { ok: false, error: 'Kata sandi baru harus antara 4 hingga 64 karakter.' };
  }
  const store = ensureStoreLoaded();
  const { salt, hash } = hashPasscode(clean);
  store.teacherAuth = {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
  persistStore(store);
  syncTeacherAuthToFirestore(store.teacherAuth);
  return { ok: true };
}

export function verifyTeacherPasscode(passcode: string): boolean {
  const clean = passcode.trim();
  if (!clean) return false;

  const envPass = process.env.TEACHER_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    const a = Buffer.from(clean, 'utf-8');
    const b = Buffer.from(envPass, 'utf-8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const store = ensureStoreLoaded();
  if (!store.teacherAuth) return false;
  const computed = hashPasscode(clean, store.teacherAuth.salt);
  const a = Buffer.from(computed.hash, 'hex');
  const b = Buffer.from(store.teacherAuth.hash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function issueTeacherToken(): string {
  const payload = {
    role: 'teacher',
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyTeacherToken(authHeader?: string): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return payload.role === 'teacher' && typeof payload.exp === 'number' && payload.exp > Date.now();
  } catch {
    return false;
  }
}

export function issueStudentToken(student: {
  nis: string;
  nama: string;
  kelas: string;
  sid?: string;
}): string {
  const payload = {
    role: 'student',
    nis: student.nis,
    nama: student.nama,
    kelas: student.kelas,
    sid: student.sid,
    iat: Date.now(),
    exp: Date.now() + 8 * 60 * 60 * 1000,
    jti: crypto.randomBytes(8).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyStudentToken(
  authHeaderOrToken?: string,
): { nis: string; nama: string; kelas: string; sid?: string } | null {
  if (!authHeaderOrToken) return null;
  const token = authHeaderOrToken.startsWith('Bearer ')
    ? authHeaderOrToken.slice(7).trim()
    : authHeaderOrToken.trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      role?: string;
      nis?: string;
      nama?: string;
      kelas?: string;
      sid?: string;
      exp?: number;
    };
    if (
      payload.role === 'student' &&
      typeof payload.nis === 'string' &&
      typeof payload.nama === 'string' &&
      typeof payload.kelas === 'string' &&
      typeof payload.exp === 'number' &&
      payload.exp > Date.now()
    ) {
      return {
        nis: payload.nis,
        nama: payload.nama,
        kelas: payload.kelas,
        sid: typeof payload.sid === 'string' ? payload.sid : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setStudentActiveSessionId(nis: string, sid: string): void {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) return;
  const updated: StudentRecord = {
    ...store.students[idx],
    activeSessionId: sid,
  };
  store.students[idx] = updated;
  if (process.env.VERCEL && getFirebaseStatus().mode !== 'local-json') {
    patchStudentFieldsInFirebase(updated.nis, { activeSessionId: sid });
  } else {
    persistStore(store);
    syncStudentToFirestore(updated);
  }
}

// --- Students ---
export function listStudents(): StudentRecord[] {
  return [...ensureStoreLoaded().students].sort(
    (a, b) =>
      a.nama.localeCompare(b.nama, 'id', { numeric: true, sensitivity: 'base' }) ||
      a.nis.localeCompare(b.nis, 'id', { numeric: true, sensitivity: 'base' }),
  );
}

export function findStudentByNis(nis: string): StudentRecord | undefined {
  const clean = nis.trim();
  return ensureStoreLoaded().students.find((s) => s.nis.toLowerCase() === clean.toLowerCase());
}

export function upsertStudent(input: {
  nis: string;
  nama: string;
  kelas: string;
  bahasa?: Language;
  nilai?: number | null;
  status?: ExamStatus;
  pelanggaran?: number;
}): StudentRecord {
  const store = ensureStoreLoaded();
  const cleanNis = input.nis.trim().slice(0, 32);
  const cleanNama = input.nama.trim().slice(0, 100);
  const cleanKelas = input.kelas.trim().slice(0, 32);
  const bahasa: Language = input.bahasa === 'cpp' ? 'cpp' : 'python';

  const existingIndex = store.students.findIndex(
    (s) => s.nis.toLowerCase() === cleanNis.toLowerCase(),
  );

  if (existingIndex >= 0) {
    const existing = store.students[existingIndex];
    const updated: StudentRecord = {
      ...existing,
      nama: cleanNama || existing.nama,
      kelas: cleanKelas || existing.kelas,
      bahasa: input.bahasa ?? existing.bahasa,
      nilai: input.nilai !== undefined ? input.nilai : existing.nilai,
      status: input.status ?? existing.status,
      pelanggaran: input.pelanggaran !== undefined ? input.pelanggaran : existing.pelanggaran,
    };
    store.students[existingIndex] = updated;
    persistStore(store);
    syncStudentToFirestore(updated);
    return updated;
  }

  const created: StudentRecord = {
    nis: cleanNis,
    nama: cleanNama,
    kelas: cleanKelas,
    bahasa,
    nilai: input.nilai !== undefined ? input.nilai : null,
    pelanggaran: input.pelanggaran ?? 0,
    status: input.status ?? 'Belum Ujian',
    completedModules: [],
  };
  store.students.push(created);
  persistStore(store);
  syncStudentToFirestore(created);
  return created;
}

export function markStudentModuleCompleted(
  nis: string,
  moduleId: string,
  submission?: Omit<RoadmapModuleSubmission, 'submittedAt'> & { submittedAt?: string },
): { completedModules: string[]; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const cleanMod = moduleId.trim().slice(0, 120);
  if (!cleanNis || !cleanMod) {
    return { completedModules: [], student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { completedModules: [], student: null };
  }
  const existing = store.students[idx];
  const prev = Array.isArray(existing.completedModules) ? existing.completedModules : [];
  const nextCompleted = prev.includes(cleanMod) ? prev : [...prev, cleanMod];
  const nextSubmissions = { ...(existing.moduleSubmissions ?? {}) };

  if (submission && typeof submission.code === 'string') {
    nextSubmissions[cleanMod] = {
      code: submission.code.slice(0, 50_000),
      output: typeof submission.output === 'string' ? submission.output.slice(0, 10_000) : undefined,
      passedTests:
        typeof submission.passedTests === 'number' ? Math.max(0, Math.round(submission.passedTests)) : undefined,
      totalTests:
        typeof submission.totalTests === 'number' ? Math.max(0, Math.round(submission.totalTests)) : undefined,
      submittedAt: submission.submittedAt || new Date().toISOString(),
    };
  } else if (prev.includes(cleanMod)) {
    return { completedModules: prev, student: existing };
  }

  const nextDrafts = { ...(existing.moduleDrafts ?? {}) };
  delete nextDrafts[cleanMod];

  const updated: StudentRecord = {
    ...existing,
    completedModules: nextCompleted,
    moduleSubmissions: nextSubmissions,
    moduleDrafts: nextDrafts,
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return { completedModules: nextCompleted, student: updated };
}

export function saveStudentModuleDraft(
  nis: string,
  moduleId: string,
  code: string,
): { savedAt: string; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const cleanMod = moduleId.trim().slice(0, 120);
  const savedAt = new Date().toISOString();
  if (!cleanNis || !cleanMod) {
    return { savedAt, student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { savedAt, student: null };
  }
  const existing = store.students[idx];
  const nextDrafts = {
    ...(existing.moduleDrafts ?? {}),
    [cleanMod]: {
      code: code.slice(0, 50_000),
      savedAt,
    },
  };
  const updated: StudentRecord = {
    ...existing,
    moduleDrafts: nextDrafts,
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return { savedAt, student: updated };
}

export async function saveStudentModuleDraftFast(
  nis: string,
  moduleId: string,
  code: string,
): Promise<{ savedAt: string; student: StudentRecord | null }> {
  if (!process.env.VERCEL || getFirebaseStatus().mode === 'local-json') {
    return saveStudentModuleDraft(nis, moduleId, code);
  }
  const cleanMod = moduleId.trim().slice(0, 120);
  const savedAt = new Date().toISOString();
  if (!nis.trim() || !cleanMod) {
    return { savedAt, student: null };
  }
  const existing = await readSingleStudentFromFirebase(nis);
  if (!existing) {
    return saveStudentModuleDraft(nis, moduleId, code);
  }
  const nextDrafts = {
    ...(existing.moduleDrafts ?? {}),
    [cleanMod]: {
      code: code.slice(0, 50_000),
      savedAt,
    },
  };
  const updated: StudentRecord = {
    ...existing,
    moduleDrafts: nextDrafts,
  };
  patchStudentFieldsInFirebase(existing.nis, { moduleDrafts: nextDrafts });
  if (cache) {
    const idx = cache.students.findIndex(
      (s) => s.nis.trim().toLowerCase() === existing.nis.trim().toLowerCase(),
    );
    if (idx >= 0) {
      cache.students[idx] = updated;
    }
  }
  return { savedAt, student: updated };
}

export function unmarkStudentModuleCompleted(
  nis: string,
  moduleId: string,
): { completedModules: string[]; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const cleanMod = moduleId.trim().slice(0, 120);
  if (!cleanNis || !cleanMod) {
    return { completedModules: [], student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { completedModules: [], student: null };
  }
  const existing = store.students[idx];
  const prev = Array.isArray(existing.completedModules) ? existing.completedModules : [];
  if (!prev.includes(cleanMod)) {
    return { completedModules: prev, student: existing };
  }
  const nextCompleted = prev.filter((m) => m !== cleanMod);
  const updated: StudentRecord = {
    ...existing,
    completedModules: nextCompleted,
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return { completedModules: nextCompleted, student: updated };
}

export function getStudentModuleGrade(
  nis: string,
  moduleId: string,
): { grade: number | null; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const cleanMod = moduleId.trim().slice(0, 120);
  if (!cleanNis || !cleanMod) {
    return { grade: null, student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { grade: null, student: null };
  }
  const existing = store.students[idx];
  const grade = existing.moduleGrades?.[cleanMod] ?? null;
  return { grade, student: existing };
}

export function setStudentModuleGrade(
  nis: string,
  moduleId: string,
  grade: number | null,
): { grade: number | null; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const cleanMod = moduleId.trim().slice(0, 120);
  if (!cleanNis || !cleanMod) {
    return { grade: null, student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { grade: null, student: null };
  }
  const existing = store.students[idx];
  const nextGrades = { ...(existing.moduleGrades ?? {}) };
  if (grade === null) {
    delete nextGrades[cleanMod];
  } else {
    nextGrades[cleanMod] = Math.max(0, Math.min(100, Math.round(grade)));
  }
  const existingCompleted = Array.isArray(existing.completedModules)
    ? existing.completedModules
    : [];
  const nextCompleted =
    grade !== null && !existingCompleted.includes(cleanMod)
      ? [...existingCompleted, cleanMod]
      : existingCompleted;
  const updated: StudentRecord = {
    ...existing,
    moduleGrades: nextGrades,
    completedModules: nextCompleted,
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return { grade: nextGrades[cleanMod] ?? null, student: updated };
}

export function resetStudentModules(nis: string): { completedModules: string[]; student: StudentRecord | null } {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  if (!cleanNis) {
    return { completedModules: [], student: null };
  }
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) {
    return { completedModules: [], student: null };
  }
  const existing = store.students[idx];
  const updated: StudentRecord = {
    ...existing,
    completedModules: [],
    moduleGrades: {},
    moduleSubmissions: {},
    moduleDrafts: {},
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return { completedModules: [], student: updated };
}

export function bulkUpsertStudents(
  rows: Array<{
    nis: string;
    nama: string;
    kelas: string;
    bahasa?: Language;
    nilai?: number | null;
    status?: ExamStatus;
  }>,
): { inserted: number; updated: number; total: number } {
  const store = ensureStoreLoaded();
  let inserted = 0;
  let updated = 0;
  const touched: StudentRecord[] = [];

  for (const row of rows) {
    const cleanNis = row.nis.trim().slice(0, 32);
    const cleanNama = row.nama.trim().slice(0, 100);
    const cleanKelas = row.kelas.trim().slice(0, 32) || 'X-A';
    if (!cleanNis || !cleanNama) continue;

    const idx = store.students.findIndex(
      (s) => s.nis.toLowerCase() === cleanNis.toLowerCase(),
    );
    if (idx >= 0) {
      store.students[idx] = {
        ...store.students[idx],
        nama: cleanNama,
        kelas: cleanKelas,
        bahasa: row.bahasa ?? store.students[idx].bahasa,
        nilai: row.nilai !== undefined ? row.nilai : store.students[idx].nilai,
        status: row.status ?? store.students[idx].status,
      };
      touched.push(store.students[idx]);
      updated++;
    } else {
      const created: StudentRecord = {
        nis: cleanNis,
        nama: cleanNama,
        kelas: cleanKelas,
        bahasa: row.bahasa ?? 'python',
        nilai: row.nilai !== undefined ? row.nilai : null,
        pelanggaran: 0,
        status: row.status ?? 'Belum Ujian',
      };
      store.students.push(created);
      touched.push(created);
      inserted++;
    }
  }

  persistStore(store);
  syncStudentsBatchToFirestore(touched);
  return { inserted, updated, total: store.students.length };
}

export function saveStudentExamProgress(params: {
  nis: string;
  paketUjian?: string;
  paketUjianId?: string;
  bahasa?: Language;
  kodeTerakhir?: string;
  sisaWaktuDetik?: number;
}): StudentRecord | null {
  const store = ensureStoreLoaded();
  const idx = store.students.findIndex(
    (s) => s.nis.toLowerCase() === params.nis.trim().toLowerCase(),
  );
  if (idx < 0) return null;
  const existing = store.students[idx];
  if (existing.status === 'Selesai' || existing.status === 'Dihentikan (Pelanggaran)') {
    return existing;
  }
  const samePackage =
    (params.paketUjianId && existing.paketUjianId && params.paketUjianId === existing.paketUjianId) ||
    (!existing.paketUjian && !existing.paketUjianId) ||
    (params.paketUjian &&
      existing.paketUjian &&
      params.paketUjian.trim().toLowerCase() === existing.paketUjian.trim().toLowerCase());

  let nextRemaining: number | undefined;
  if (
    typeof params.sisaWaktuDetik === 'number' &&
    Number.isFinite(params.sisaWaktuDetik) &&
    params.sisaWaktuDetik >= 0
  ) {
    const incoming = Math.max(1, Math.round(params.sisaWaktuDetik));
    if (
      samePackage &&
      typeof existing.sisaWaktuDetik === 'number' &&
      existing.sisaWaktuDetik > 0
    ) {
      nextRemaining = Math.min(existing.sisaWaktuDetik, incoming);
    } else {
      nextRemaining = incoming;
    }
  }

  const updated: StudentRecord = {
    ...existing,
    status: 'Sedang Ujian',
    ...(params.bahasa ? { bahasa: params.bahasa } : {}),
    ...(params.paketUjian ? { paketUjian: params.paketUjian.slice(0, 120) } : {}),
    ...(params.paketUjianId ? { paketUjianId: params.paketUjianId.slice(0, 120) } : {}),
    ...(typeof params.kodeTerakhir === 'string'
      ? { kodeTerakhir: params.kodeTerakhir.slice(0, 12000) }
      : {}),
    ...(nextRemaining !== undefined ? { sisaWaktuDetik: nextRemaining } : {}),
  };
  store.students[idx] = updated;
  persistStore(store);
  syncStudentToFirestore(updated);
  return updated;
}

export async function saveStudentExamProgressFast(params: {
  nis: string;
  paketUjian?: string;
  paketUjianId?: string;
  bahasa?: Language;
  kodeTerakhir?: string;
  sisaWaktuDetik?: number;
}): Promise<StudentRecord | null> {
  if (!process.env.VERCEL || getFirebaseStatus().mode === 'local-json') {
    return saveStudentExamProgress(params);
  }
  const existing = await readSingleStudentFromFirebase(params.nis);
  if (!existing) {
    return saveStudentExamProgress(params);
  }
  if (existing.status === 'Selesai' || existing.status === 'Dihentikan (Pelanggaran)') {
    return existing;
  }
  const samePackage =
    (params.paketUjianId && existing.paketUjianId && params.paketUjianId === existing.paketUjianId) ||
    (!existing.paketUjian && !existing.paketUjianId) ||
    (params.paketUjian &&
      existing.paketUjian &&
      params.paketUjian.trim().toLowerCase() === existing.paketUjian.trim().toLowerCase());

  let nextRemaining: number | undefined;
  if (
    typeof params.sisaWaktuDetik === 'number' &&
    Number.isFinite(params.sisaWaktuDetik) &&
    params.sisaWaktuDetik >= 0
  ) {
    const incoming = Math.max(1, Math.round(params.sisaWaktuDetik));
    if (
      samePackage &&
      typeof existing.sisaWaktuDetik === 'number' &&
      existing.sisaWaktuDetik > 0
    ) {
      nextRemaining = Math.min(existing.sisaWaktuDetik, incoming);
    } else {
      nextRemaining = incoming;
    }
  }

  const patch: Partial<StudentRecord> = {
    status: 'Sedang Ujian',
    ...(params.bahasa ? { bahasa: params.bahasa } : {}),
    ...(params.paketUjian ? { paketUjian: params.paketUjian.slice(0, 120) } : {}),
    ...(params.paketUjianId ? { paketUjianId: params.paketUjianId.slice(0, 120) } : {}),
    ...(typeof params.kodeTerakhir === 'string'
      ? { kodeTerakhir: params.kodeTerakhir.slice(0, 12000) }
      : {}),
    ...(nextRemaining !== undefined ? { sisaWaktuDetik: nextRemaining } : {}),
  };

  const updated: StudentRecord = { ...existing, ...patch };
  patchStudentFieldsInFirebase(existing.nis, patch);

  if (cache) {
    const idx = cache.students.findIndex(
      (s) => s.nis.toLowerCase() === existing.nis.toLowerCase(),
    );
    if (idx >= 0) {
      cache.students[idx] = updated;
    }
  }
  return updated;
}

export function updateStudentExamResult(params: {
  nis: string;
  nama: string;
  kelas: string;
  bahasa: Language;
  nilai: number | null;
  pelanggaran: number;
  status: ExamStatus;
  paketUjian: string;
  paketUjianId?: string;
  kodeTerakhir: string;
  sisaWaktuDetik?: number | null;
}): StudentRecord {
  const store = ensureStoreLoaded();
  const idx = store.students.findIndex(
    (s) => s.nis.toLowerCase() === params.nis.trim().toLowerCase(),
  );
  const now = new Date().toISOString();

  if (idx >= 0) {
    const existing = store.students[idx];
    const samePackage =
      (params.paketUjianId && existing.paketUjianId && params.paketUjianId === existing.paketUjianId) ||
      (!existing.paketUjian && !existing.paketUjianId) ||
      (existing.paketUjian &&
        params.paketUjian.trim().toLowerCase() === existing.paketUjian.trim().toLowerCase());

    const incomingCode = params.kodeTerakhir.slice(0, 12000);
    const preservedCode =
      params.status === 'Dihentikan (Pelanggaran)' &&
      !incomingCode.trim() &&
      samePackage &&
      typeof existing.kodeTerakhir === 'string' &&
      existing.kodeTerakhir.trim()
        ? existing.kodeTerakhir
        : incomingCode;

    let resolvedRemaining: number | null | undefined = params.sisaWaktuDetik;
    if (params.status === 'Dihentikan (Pelanggaran)') {
      const existingRem =
        samePackage && typeof existing.sisaWaktuDetik === 'number' && existing.sisaWaktuDetik > 0
          ? existing.sisaWaktuDetik
          : null;
      if (typeof params.sisaWaktuDetik === 'number' && params.sisaWaktuDetik > 0) {
        resolvedRemaining =
          existingRem !== null
            ? Math.min(existingRem, Math.max(1, Math.round(params.sisaWaktuDetik)))
            : Math.max(1, Math.round(params.sisaWaktuDetik));
      } else if (existingRem !== null) {
        resolvedRemaining = existingRem;
      }
    }

    const updated: StudentRecord = {
      ...existing,
      bahasa: params.bahasa,
      nilai: params.nilai,
      pelanggaran: params.pelanggaran,
      status: params.status,
      paketUjian: params.paketUjian,
      ...(params.paketUjianId ? { paketUjianId: params.paketUjianId.slice(0, 120) } : {}),
      waktuSelesai: now,
      kodeTerakhir: preservedCode,
      ...(resolvedRemaining !== undefined ? { sisaWaktuDetik: resolvedRemaining } : {}),
    };
    store.students[idx] = updated;
    persistStore(store);
    syncStudentToFirestore(updated);
    return updated;
  }

  const created: StudentRecord = {
    nis: params.nis.trim().slice(0, 32),
    nama: params.nama.trim().slice(0, 100),
    kelas: params.kelas.trim().slice(0, 32) || 'Umum',
    bahasa: params.bahasa,
    nilai: params.nilai,
    pelanggaran: params.pelanggaran,
    status: params.status,
    paketUjian: params.paketUjian,
    ...(params.paketUjianId ? { paketUjianId: params.paketUjianId.slice(0, 120) } : {}),
    waktuSelesai: now,
    kodeTerakhir: params.kodeTerakhir.slice(0, 12000),
    ...(params.sisaWaktuDetik !== undefined ? { sisaWaktuDetik: params.sisaWaktuDetik } : {}),
  };
  store.students.push(created);
  persistStore(store);
  syncStudentToFirestore(created);
  return created;
}

export function deleteStudentByNis(nis: string): boolean {
  const store = ensureStoreLoaded();
  const before = store.students.length;
  store.students = store.students.filter(
    (s) => s.nis.toLowerCase() !== nis.trim().toLowerCase(),
  );
  if (store.students.length !== before) {
    persistStore(store);
    deleteStudentFromFirestore(nis);
    return true;
  }
  return false;
}

export function resetStudentExamSession(nis: string): StudentRecord | null {
  const store = ensureStoreLoaded();
  const cleanNis = nis.trim().toLowerCase();
  const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
  if (idx < 0) return null;
  const reset: StudentRecord = {
    ...store.students[idx],
    status: 'Belum Ujian',
    nilai: null,
    pelanggaran: 0,
    paketUjian: undefined,
    paketUjianId: undefined,
    waktuSelesai: undefined,
    kodeTerakhir: undefined,
    sisaWaktuDetik: null,
  };
  store.students[idx] = reset;
  persistStore(store);
  syncStudentToFirestore(reset);
  return reset;
}

export function adjustExamRemainingTimeForPackage(params: {
  paketId: string;
  oldTitle: string;
  newTitle: string;
  deltaSeconds: number;
  maxDurationSeconds: number;
}): number {
  if (params.deltaSeconds === 0) return 0;
  const store = ensureStoreLoaded();
  const oldNorm = params.oldTitle.trim().toLowerCase();
  const newNorm = params.newTitle.trim().toLowerCase();
  const touched: StudentRecord[] = [];

  for (let i = 0; i < store.students.length; i++) {
    const st = store.students[i];
    if (st.status === 'Selesai') continue;
    if (typeof st.sisaWaktuDetik !== 'number' || st.sisaWaktuDetik <= 0) continue;
    const stTitle = (st.paketUjian ?? '').trim().toLowerCase();
    const matches =
      (st.paketUjianId && st.paketUjianId === params.paketId) ||
      (stTitle && (stTitle === oldNorm || stTitle === newNorm));
    if (!matches) continue;

    const nextRemaining = Math.max(
      1,
      Math.min(params.maxDurationSeconds, Math.round(st.sisaWaktuDetik + params.deltaSeconds)),
    );
    const updated: StudentRecord = {
      ...st,
      paketUjian: params.newTitle,
      paketUjianId: params.paketId,
      sisaWaktuDetik: nextRemaining,
    };
    store.students[i] = updated;
    touched.push(updated);
  }

  if (touched.length > 0) {
    persistStore(store);
    syncStudentsBatchToFirestore(touched);
  }
  return touched.length;
}

export function resetAllStudentExamSessions(): number {
  const store = ensureStoreLoaded();
  let count = 0;
  store.students = store.students.map((s) => {
    count++;
    return {
      ...s,
      nilai: null,
      pelanggaran: 0,
      status: 'Belum Ujian',
      paketUjian: undefined,
      paketUjianId: undefined,
      waktuSelesai: undefined,
      kodeTerakhir: undefined,
      sisaWaktuDetik: null,
    };
  });
  persistStore(store);
  syncStudentsBatchToFirestore(store.students);
  return count;
}

// --- Exam Packages (Soal Ujian) ---
export function listExamPackages(onlyActive = false): ExamPackage[] {
  const list = ensureStoreLoaded().examPackages;
  return onlyActive ? list.filter((p) => p.active) : list;
}

export function findExamPackageById(id: string): ExamPackage | undefined {
  return ensureStoreLoaded().examPackages.find((p) => p.id === id);
}

export function upsertExamPackage(pkg: ExamPackage): ExamPackage {
  const store = ensureStoreLoaded();
  const idx = store.examPackages.findIndex((p) => p.id === pkg.id);
  if (idx >= 0) {
    store.examPackages[idx] = pkg;
  } else {
    store.examPackages.unshift(pkg);
  }
  persistStore(store);
  syncExamPackageToFirestore(pkg);
  return pkg;
}

export function deleteExamPackage(id: string): boolean {
  const store = ensureStoreLoaded();
  const before = store.examPackages.length;
  store.examPackages = store.examPackages.filter((p) => p.id !== id);
  if (store.examPackages.length !== before) {
    persistStore(store);
    deleteExamPackageFromFirestore(id);
    return true;
  }
  return false;
}

// --- Learning Modules (Modul Latihan) ---
export function listLearningModules(): LearningModule[] {
  return ensureStoreLoaded().learningModules;
}

export function upsertLearningModule(mod: LearningModule): LearningModule {
  const store = ensureStoreLoaded();
  const idx = store.learningModules.findIndex((m) => m.id === mod.id);
  if (idx >= 0) {
    store.learningModules[idx] = mod;
  } else {
    store.learningModules.push(mod);
  }
  // Re-sort modules by order after upsert
  store.learningModules.sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  persistStore(store);
  syncLearningModuleToFirestore(mod);
  return mod;
}

export function deleteLearningModule(id: string): boolean {
  const store = ensureStoreLoaded();
  const before = store.learningModules.length;
  store.learningModules = store.learningModules.filter((m) => m.id !== id);
  if (store.learningModules.length !== before) {
    persistStore(store);
    deleteLearningModuleFromFirestore(id);
    return true;
  }
  return false;
}

export function reorderLearningModules(orderedIds: string[]): LearningModule[] {
  const store = ensureStoreLoaded();
  const byId = new Map(store.learningModules.map((m) => [m.id, m]));
  const seen = new Set<string>();
  const reordered: LearningModule[] = [];

  for (const rawId of orderedIds) {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    const mod = byId.get(id);
    if (mod && !seen.has(id)) {
      seen.add(id);
      reordered.push(mod);
    }
  }
  for (const mod of store.learningModules) {
    if (!seen.has(mod.id)) {
      seen.add(mod.id);
      reordered.push(mod);
    }
  }

  store.learningModules = reordered.map((mod, idx) => ({
    ...mod,
    order: idx + 1,
  }));

  persistStore(store);
  store.learningModules.forEach((mod) => syncLearningModuleToFirestore(mod));
  return store.learningModules;
}

// --- Exam Settings ---
export function getExamSettings(): ExamSettings {
  return ensureStoreLoaded().examSettings;
}

export function getSanitizedExamSettings(includeAdminSecrets = false): ExamSettings {
  const { geminiApiKey: _hiddenKey, examAccessToken, ...safe } = ensureStoreLoaded().examSettings;
  const cleanToken = typeof examAccessToken === 'string' ? examAccessToken.trim() : '';
  return {
    ...safe,
    examTokenRequired: cleanToken.length > 0,
    ...(includeAdminSecrets ? { examAccessToken: cleanToken } : {}),
  };
}

export function updateExamSettings(
  partial: Partial<ExamSettings> & { clearGeminiApiKey?: boolean },
): ExamSettings {
  const store = ensureStoreLoaded();
  const nextGeminiKey = partial.clearGeminiApiKey
    ? undefined
    : typeof partial.geminiApiKey === 'string' && partial.geminiApiKey.trim()
      ? partial.geminiApiKey.trim().slice(0, 256)
      : store.examSettings.geminiApiKey;

  store.examSettings = {
    schoolName:
      typeof partial.schoolName === 'string' && partial.schoolName.trim()
        ? partial.schoolName.trim().slice(0, 100)
        : store.examSettings.schoolName,
    academicYear:
      typeof partial.academicYear === 'string' && partial.academicYear.trim()
        ? partial.academicYear.trim().slice(0, 60)
        : store.examSettings.academicYear,
    kkm:
      typeof partial.kkm === 'number' && !Number.isNaN(partial.kkm)
        ? Math.max(0, Math.min(100, Math.round(partial.kkm)))
        : store.examSettings.kkm,
    defaultSubmissionTitle:
      typeof partial.defaultSubmissionTitle === 'string' && partial.defaultSubmissionTitle.trim()
        ? partial.defaultSubmissionTitle.trim().slice(0, 120)
        : store.examSettings.defaultSubmissionTitle || 'Praktik Python',
    activeExamQuestion:
      typeof partial.activeExamQuestion === 'string'
        ? partial.activeExamQuestion.slice(0, 8000)
        : store.examSettings.activeExamQuestion ?? '',
    examModeEnabled:
      typeof partial.examModeEnabled === 'boolean'
        ? partial.examModeEnabled
        : Boolean(store.examSettings.examModeEnabled),
    autoFullscreen:
      typeof partial.autoFullscreen === 'boolean'
        ? partial.autoFullscreen
        : store.examSettings.autoFullscreen,
    strictTabSwitch:
      typeof partial.strictTabSwitch === 'boolean'
        ? partial.strictTabSwitch
        : store.examSettings.strictTabSwitch,
    blockClipboard:
      typeof partial.blockClipboard === 'boolean'
        ? partial.blockClipboard
        : store.examSettings.blockClipboard,
    blockClipboardInModules:
      typeof partial.blockClipboardInModules === 'boolean'
        ? partial.blockClipboardInModules
        : store.examSettings.blockClipboardInModules !== false,
    allowDebugInExam:
      typeof partial.allowDebugInExam === 'boolean'
        ? partial.allowDebugInExam
        : store.examSettings.allowDebugInExam,
    showExamResultDirectly:
      typeof partial.showExamResultDirectly === 'boolean'
        ? partial.showExamResultDirectly
        : store.examSettings.showExamResultDirectly !== false,
    examAccessToken:
      typeof partial.examAccessToken === 'string'
        ? partial.examAccessToken.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16)
        : store.examSettings.examAccessToken ?? '',
    geminiApiKey: nextGeminiKey,
  };
  persistStore(store);
  syncExamSettingsToFirestore(store.examSettings);
  return store.examSettings;
}

// --- Activity Logs ---
export function listActivityLogs(): ActivityLogEntry[] {
  return ensureStoreLoaded().logs;
}

export function appendActivityLog(entry: {
  nis: string;
  nama: string;
  kelas: string;
  aktivitas: string;
  tingkat: LogSeverity;
  detail: string;
}): ActivityLogEntry {
  const store = ensureStoreLoaded();
  const created: ActivityLogEntry = {
    id: `log-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    nis: entry.nis.trim().slice(0, 32) || 'TAMU',
    nama: entry.nama.trim().slice(0, 100) || 'Siswa',
    kelas: entry.kelas.trim().slice(0, 32) || '-',
    aktivitas: entry.aktivitas.trim().slice(0, 80),
    tingkat: entry.tingkat,
    detail: entry.detail.trim().slice(0, 300),
  };
  store.logs.unshift(created);
  if (store.logs.length > 500) {
    store.logs = store.logs.slice(0, 500);
  }
  persistStore(store);
  syncLogToFirestore(created);
  return created;
}

export function clearActivityLogs(): void {
  const store = ensureStoreLoaded();
  store.logs = [];
  persistStore(store);
  clearLogsInFirestore();
}

// --- Student Code Submissions (Hasil Pekerjaan Siswa) ---
export function listSubmissions(): CodeSubmission[] {
  return [...ensureStoreLoaded().submissions].sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
  );
}

export function findSubmissionByNis(nis: string, judul?: string): CodeSubmission | null {
  const normalizedNis = nis.trim().toLowerCase();
  if (!normalizedNis) return null;
  const normalizedTitle = (judul ?? '').trim().toLowerCase();
  const found = ensureStoreLoaded().submissions.find((s) => {
    if (s.nis.trim().toLowerCase() !== normalizedNis) return false;
    if (!normalizedTitle) return true;
    return s.judul.trim().toLowerCase() === normalizedTitle;
  });
  return found ?? null;
}

export function createSubmission(input: {
  nis: string;
  nama: string;
  kelas: string;
  judul: string;
  code: string;
  stdin?: string;
  output: string;
  executionTimeMs?: number;
  status: 'Sukses' | 'Error' | 'Belum Dijalankan';
  pelanggaran: number;
  nilaiGuru?: number | null;
  catatanGuru?: string;
  aiGrade?: StoredAiGrade;
}): CodeSubmission {
  const store = ensureStoreLoaded();
  const created: CodeSubmission = {
    id: `sub-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    submittedAt: new Date().toISOString(),
    nis: input.nis.trim().slice(0, 32) || 'SISWA',
    nama: input.nama.trim().slice(0, 100) || 'Siswa',
    kelas: input.kelas.trim().slice(0, 32) || '-',
    judul: input.judul.trim().slice(0, 120) || 'Praktik Python',
    code: input.code.slice(0, 30000),
    stdin: input.stdin ? input.stdin.slice(0, 10000) : '',
    output: input.output.slice(0, 12000),
    executionTimeMs:
      typeof input.executionTimeMs === 'number' && input.executionTimeMs >= 0
        ? Math.round(input.executionTimeMs)
        : undefined,
    status: input.status,
    pelanggaran: Math.max(0, Math.round(input.pelanggaran)),
    nilaiGuru:
      typeof input.nilaiGuru === 'number' && !Number.isNaN(input.nilaiGuru)
        ? Math.max(0, Math.min(100, Math.round(input.nilaiGuru)))
        : null,
    catatanGuru:
      typeof input.catatanGuru === 'string' && input.catatanGuru.trim()
        ? input.catatanGuru.trim().slice(0, 2000)
        : undefined,
    aiGrade: input.aiGrade,
  };

  store.submissions.unshift(created);
  if (store.submissions.length > 1000) {
    store.submissions = store.submissions.slice(0, 1000);
  }

  // Also keep student's latest submitted code synced on StudentRecord
  const idx = store.students.findIndex(
    (s) => s.nis.toLowerCase() === created.nis.toLowerCase(),
  );
  if (idx >= 0) {
    const updatedStudent: StudentRecord = {
      ...store.students[idx],
      kodeTerakhir: created.code.slice(0, 12000),
      paketUjian: created.judul,
      pelanggaran: Math.max(store.students[idx].pelanggaran, created.pelanggaran),
    };
    store.students[idx] = updatedStudent;
    syncStudentToFirestore(updatedStudent);
  }

  persistStore(store);
  syncSubmissionToFirestore(created);
  return created;
}

export function saveSubmissionAiGrade(
  id: string,
  aiGrade: StoredAiGrade,
): CodeSubmission | null {
  const store = ensureStoreLoaded();
  const idx = store.submissions.findIndex((s) => s.id === id);
  if (idx < 0) return null;
  const updated: CodeSubmission = {
    ...store.submissions[idx],
    aiGrade,
  };
  store.submissions[idx] = updated;
  persistStore(store);
  syncSubmissionToFirestore(updated);
  return updated;
}

export function gradeSubmission(
  id: string,
  nilaiGuru: number | null,
  catatanGuru?: string,
): CodeSubmission | null {
  const store = ensureStoreLoaded();
  const idx = store.submissions.findIndex((s) => s.id === id);
  if (idx < 0) return null;

  const cleanScore =
    nilaiGuru === null
      ? null
      : Math.max(0, Math.min(100, Math.round(nilaiGuru)));
  const updated: CodeSubmission = {
    ...store.submissions[idx],
    nilaiGuru: cleanScore,
    catatanGuru:
      typeof catatanGuru === 'string' && catatanGuru.trim()
        ? catatanGuru.trim().slice(0, 500)
        : undefined,
    gradedAt: cleanScore !== null ? new Date().toISOString() : undefined,
  };
  store.submissions[idx] = updated;

  // Sync score to StudentRecord as well so Daftar Nilai reflects it automatically
  const stIdx = store.students.findIndex(
    (s) => s.nis.toLowerCase() === updated.nis.toLowerCase(),
  );
  if (stIdx >= 0 && cleanScore !== null) {
    const updatedStudent: StudentRecord = {
      ...store.students[stIdx],
      nilai: cleanScore,
      status: 'Selesai',
      paketUjian: updated.judul,
      waktuSelesai: updated.gradedAt,
      kodeTerakhir: updated.code.slice(0, 12000),
    };
    store.students[stIdx] = updatedStudent;
    syncStudentToFirestore(updatedStudent);
  }

  persistStore(store);
  syncSubmissionToFirestore(updated);
  return updated;
}

function resetStudentsForDeletedSubmissions(
  store: StoreData,
  removedSubs: CodeSubmission[],
): StudentRecord[] {
  const touched: StudentRecord[] = [];
  for (const sub of removedSubs) {
    const cleanNis = sub.nis.trim().toLowerCase();
    const cleanTitle = sub.judul.trim().toLowerCase();
    const idx = store.students.findIndex((s) => s.nis.trim().toLowerCase() === cleanNis);
    if (idx < 0) continue;
    const student = store.students[idx];
    const studentPaket = (student.paketUjian ?? '').trim().toLowerCase();
    const matchesExam = !studentPaket || studentPaket === cleanTitle || student.status === 'Selesai';
    if (!matchesExam) continue;

    const reset: StudentRecord = {
      ...student,
      status: 'Belum Ujian',
      nilai: null,
      pelanggaran: 0,
      paketUjian: undefined,
      paketUjianId: undefined,
      waktuSelesai: undefined,
      kodeTerakhir: undefined,
      sisaWaktuDetik: null,
    };
    store.students[idx] = reset;
    touched.push(reset);
  }
  return touched;
}

export function deleteSubmission(id: string): boolean {
  const store = ensureStoreLoaded();
  const target = store.submissions.find((s) => s.id === id);
  if (!target) return false;
  store.submissions = store.submissions.filter((s) => s.id !== id);
  const touchedStudents = resetStudentsForDeletedSubmissions(store, [target]);
  persistStore(store);
  deleteSubmissionFromFirestore(id);
  for (const st of touchedStudents) {
    syncStudentToFirestore(st);
  }
  return true;
}

export function deleteSubmissionsBatch(ids: string[]): number {
  const store = ensureStoreLoaded();
  const idSet = new Set(ids);
  const removedSubs = store.submissions.filter((s) => idSet.has(s.id));
  if (removedSubs.length === 0) return 0;
  const removedIds = removedSubs.map((s) => s.id);
  store.submissions = store.submissions.filter((s) => !idSet.has(s.id));
  const touchedStudents = resetStudentsForDeletedSubmissions(store, removedSubs);
  persistStore(store);
  deleteSubmissionsBatchFromFirestore(removedIds);
  if (touchedStudents.length > 0) {
    syncStudentsBatchToFirestore(touchedStudents);
  }
  return removedIds.length;
}
