import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cert, getApps, initializeApp, type Credential, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type {
  ActivityLogEntry,
  CodeSubmission,
  ExamPackage,
  ExamSettings,
  LearningModule,
  StoreData,
  StudentRecord,
  TeacherAuthRecord,
} from './types.ts';

const COLLECTIONS = {
  config: 'kangkoding_config',
  students: 'kangkoding_students',
  logs: 'kangkoding_logs',
  submissions: 'kangkoding_submissions',
  examPackages: 'kangkoding_exam_packages',
  learningModules: 'kangkoding_learning_modules',
} as const;

const RTDB_ROOT = 'kangkoding';
const RTDB_TIMEOUT_MS = 8_000;

let firestoreDb: Firestore | null = null;
let rtdbConfig: {
  url: string;
  credential: Credential;
  cachedToken: string | null;
  tokenExpiresAt: number;
} | null = null;
let activeProjectId: string | undefined;
let activeDatabaseUrl: string | undefined;
let initError: string | undefined;
let derivedSecretSeed: string | undefined;
const pendingSyncs = new Set<Promise<void>>();

export function getDeterministicSecretSeed(): string | undefined {
  return derivedSecretSeed;
}

export async function flushFirebaseSyncs(): Promise<void> {
  if (pendingSyncs.size === 0) return;
  await Promise.allSettled(Array.from(pendingSyncs));
}

function toSafeDocId(raw: string): string {
  // RTDB keys cannot contain '.', '$', '#', '[', ']', '/'
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return cleaned || 'default';
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  // 1. Inline JSON or base64 JSON in FIREBASE_SERVICE_ACCOUNT_JSON
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const jsonStr = rawJson.startsWith('{')
        ? rawJson
        : Buffer.from(rawJson, 'base64').toString('utf-8');
      const parsed = JSON.parse(jsonStr) as ServiceAccount & {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      return {
        projectId: parsed.projectId || parsed.project_id,
        clientEmail: parsed.clientEmail || parsed.client_email,
        privateKey: (parsed.privateKey || parsed.private_key)?.replace(/\\n/g, '\n'),
      };
    } catch (err) {
      initError = `FIREBASE_SERVICE_ACCOUNT_JSON tidak valid: ${err instanceof Error ? err.message : String(err)}`;
      return null;
    }
  }

  // 2. Service Account JSON file path via FIREBASE_SERVICE_ACCOUNT_PATH or GOOGLE_APPLICATION_CREDENTIALS
  const filePath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim() ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (filePath) {
    try {
      const resolved = path.isAbsolute(filePath)
        ? filePath
        : path.resolve(process.cwd(), filePath);
      const rawFile = fs.readFileSync(resolved, 'utf-8');
      const parsed = JSON.parse(rawFile) as ServiceAccount & {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      return {
        projectId: parsed.projectId || parsed.project_id,
        clientEmail: parsed.clientEmail || parsed.client_email,
        privateKey: (parsed.privateKey || parsed.private_key)?.replace(/\\n/g, '\n'),
      };
    } catch (err) {
      initError = `Gagal membaca file Service Account (${filePath}): ${err instanceof Error ? err.message : String(err)}`;
      return null;
    }
  }

  // 3. Individual environment variables
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

async function getRtdbAccessToken(config: NonNullable<typeof rtdbConfig>): Promise<string> {
  if (config.cachedToken && Date.now() < config.tokenExpiresAt) {
    return config.cachedToken;
  }
  const tokenRes = await config.credential.getAccessToken();
  config.cachedToken = tokenRes.access_token;
  config.tokenExpiresAt = Date.now() + Math.max(60, (tokenRes.expires_in ?? 3600) - 120) * 1000;
  return config.cachedToken;
}

async function rtdbRequest<T = unknown>(
  config: NonNullable<typeof rtdbConfig>,
  method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
  subPath: string,
  body?: unknown,
): Promise<T> {
  const token = await getRtdbAccessToken(config);
  const cleanPath = subPath.replace(/^\/+/, '');
  const endpoint = `${config.url}/${RTDB_ROOT}${cleanPath ? `/${cleanPath}` : ''}.json`;
  const resp = await fetch(endpoint, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    ...(body !== undefined ? { body: JSON.stringify(stripUndefined(body)) } : {}),
    signal: AbortSignal.timeout(RTDB_TIMEOUT_MS),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`RTDB ${method} ${endpoint} gagal (${resp.status}): ${errText.slice(0, 240)}`);
  }

  if (method === 'DELETE') {
    return null as T;
  }
  return (await resp.json()) as T;
}

export function getFirebaseStatus(): {
  mode: 'realtime-database' | 'firestore' | 'local-json';
  projectId?: string;
  databaseUrl?: string;
  error?: string;
} {
  if (rtdbConfig) {
    return {
      mode: 'realtime-database',
      projectId: activeProjectId,
      databaseUrl: activeDatabaseUrl,
    };
  }
  if (firestoreDb) {
    return { mode: 'firestore', projectId: activeProjectId };
  }
  return { mode: 'local-json', error: initError };
}

async function commitBatchedWrites(
  firestore: Firestore,
  ops: Array<(batch: FirebaseFirestore.WriteBatch) => void>,
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = firestore.batch();
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function initializeFirebaseStore(fallbackSeed: StoreData): Promise<StoreData | null> {
  const serviceAccount = parseServiceAccountFromEnv();
  if (!serviceAccount || !serviceAccount.projectId) {
    return null;
  }

  const databaseUrl = process.env.FIREBASE_DATABASE_URL?.trim().replace(/\/+$/, '');
  if (serviceAccount.privateKey) {
    derivedSecretSeed = crypto
      .createHash('sha256')
      .update(`${serviceAccount.projectId}:${serviceAccount.privateKey}`)
      .digest('hex');
  }
  const credential = cert(serviceAccount);

  try {
    const app =
      getApps().length === 0
        ? initializeApp({
            credential,
            projectId: serviceAccount.projectId,
            ...(databaseUrl ? { databaseURL: databaseUrl } : {}),
          })
        : getApps()[0];

    // Prefer Firebase Realtime Database when FIREBASE_DATABASE_URL is configured
    if (databaseUrl) {
      const cfg: NonNullable<typeof rtdbConfig> = {
        url: databaseUrl,
        credential,
        cachedToken: null,
        tokenExpiresAt: 0,
      };

      const raw = await rtdbRequest<{
        config?: {
          teacherAuth?: TeacherAuthRecord | null;
          examSettings?: Partial<ExamSettings>;
        };
        students?: Record<string, StudentRecord>;
        logs?: Record<string, ActivityLogEntry>;
        submissions?: Record<string, CodeSubmission>;
        examPackages?: Record<string, ExamPackage>;
        learningModules?: Record<string, LearningModule>;
      } | null>(cfg, 'GET', '');

      rtdbConfig = cfg;
      firestoreDb = null;
      activeProjectId = serviceAccount.projectId;
      activeDatabaseUrl = databaseUrl;
      initError = undefined;

      if (!raw) {
        const studentsMap: Record<string, StudentRecord> = {};
        for (const st of fallbackSeed.students) {
          studentsMap[toSafeDocId(st.nis)] = stripUndefined(st);
        }
        const examPackagesMap: Record<string, ExamPackage> = {};
        for (const pkg of fallbackSeed.examPackages) {
          examPackagesMap[toSafeDocId(pkg.id)] = stripUndefined(pkg);
        }
        const learningModulesMap: Record<string, LearningModule> = {};
        for (const mod of fallbackSeed.learningModules) {
          learningModulesMap[toSafeDocId(mod.id)] = stripUndefined(mod);
        }
        const logsMap: Record<string, ActivityLogEntry> = {};
        for (const log of fallbackSeed.logs.slice(0, 200)) {
          logsMap[toSafeDocId(log.id)] = stripUndefined(log);
        }

        await rtdbRequest(cfg, 'PUT', '', {
          config: {
            teacherAuth: fallbackSeed.teacherAuth,
            examSettings: fallbackSeed.examSettings,
          },
          students: studentsMap,
          examPackages: examPackagesMap,
          learningModules: learningModulesMap,
          logs: logsMap,
        });
        return fallbackSeed;
      }

      const students = raw.students ? Object.values(raw.students) : [];
      const logs = raw.logs
        ? Object.values(raw.logs).sort(
            (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
          )
        : [];
      const submissions = raw.submissions
        ? Object.values(raw.submissions).sort(
            (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
          )
        : [];
      const examPackages = raw.examPackages
        ? Object.values(raw.examPackages)
        : fallbackSeed.examPackages;
      const learningModules = raw.learningModules
        ? Object.values(raw.learningModules)
        : fallbackSeed.learningModules;

      return {
        teacherAuth: raw.config?.teacherAuth ?? null,
        examSettings: {
          ...fallbackSeed.examSettings,
          ...(raw.config?.examSettings ?? {}),
        },
        students,
        logs,
        submissions,
        examPackages,
        learningModules,
      };
    }

    // Otherwise use Cloud Firestore
    const firestore = getFirestore(app);
    try {
      firestore.settings({ ignoreUndefinedProperties: true });
    } catch {
      // settings() may throw if already called in hot reload
    }

    const [
      teacherAuthSnap,
      examSettingsSnap,
      studentsSnap,
      logsSnap,
      submissionsSnap,
      examPkgSnap,
      modulesSnap,
    ] = await Promise.all([
      firestore.collection(COLLECTIONS.config).doc('teacherAuth').get(),
      firestore.collection(COLLECTIONS.config).doc('examSettings').get(),
      firestore.collection(COLLECTIONS.students).get(),
      firestore.collection(COLLECTIONS.logs).orderBy('timestamp', 'desc').limit(500).get(),
      firestore.collection(COLLECTIONS.submissions).orderBy('submittedAt', 'desc').limit(500).get(),
      firestore.collection(COLLECTIONS.examPackages).get(),
      firestore.collection(COLLECTIONS.learningModules).get(),
    ]);

    firestoreDb = firestore;
    rtdbConfig = null;
    activeProjectId = serviceAccount.projectId;
    activeDatabaseUrl = undefined;
    initError = undefined;

    const isFreshFirestore =
      !examSettingsSnap.exists &&
      studentsSnap.empty &&
      examPkgSnap.empty &&
      modulesSnap.empty;

    if (isFreshFirestore) {
      const seedOps: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];
      if (fallbackSeed.teacherAuth) {
        seedOps.push((batch) =>
          batch.set(
            firestore.collection(COLLECTIONS.config).doc('teacherAuth'),
            fallbackSeed.teacherAuth!,
          ),
        );
      }
      seedOps.push((batch) =>
        batch.set(
          firestore.collection(COLLECTIONS.config).doc('examSettings'),
          fallbackSeed.examSettings,
        ),
      );
      for (const st of fallbackSeed.students) {
        seedOps.push((batch) =>
          batch.set(firestore.collection(COLLECTIONS.students).doc(toSafeDocId(st.nis)), st),
        );
      }
      for (const pkg of fallbackSeed.examPackages) {
        seedOps.push((batch) =>
          batch.set(firestore.collection(COLLECTIONS.examPackages).doc(toSafeDocId(pkg.id)), pkg),
        );
      }
      for (const mod of fallbackSeed.learningModules) {
        seedOps.push((batch) =>
          batch.set(
            firestore.collection(COLLECTIONS.learningModules).doc(toSafeDocId(mod.id)),
            mod,
          ),
        );
      }
      for (const log of fallbackSeed.logs.slice(0, 200)) {
        seedOps.push((batch) =>
          batch.set(firestore.collection(COLLECTIONS.logs).doc(toSafeDocId(log.id)), log),
        );
      }
      await commitBatchedWrites(firestore, seedOps);
      return fallbackSeed;
    }

    const teacherAuth = teacherAuthSnap.exists
      ? (teacherAuthSnap.data() as TeacherAuthRecord)
      : null;

    const examSettings: ExamSettings = {
      ...fallbackSeed.examSettings,
      ...(examSettingsSnap.exists ? (examSettingsSnap.data() as Partial<ExamSettings>) : {}),
    };

    const students = studentsSnap.docs.map((d) => d.data() as StudentRecord);
    const logs = logsSnap.docs.map((d) => d.data() as ActivityLogEntry);
    const submissions = submissionsSnap.docs.map((d) => d.data() as CodeSubmission);
    const examPackages = examPkgSnap.empty
      ? fallbackSeed.examPackages
      : examPkgSnap.docs.map((d) => d.data() as ExamPackage);
    const learningModules = modulesSnap.empty
      ? fallbackSeed.learningModules
      : modulesSnap.docs.map((d) => d.data() as LearningModule);

    return {
      teacherAuth,
      students,
      logs,
      submissions,
      examPackages,
      learningModules,
      examSettings,
    };
  } catch (err) {
    firestoreDb = null;
    rtdbConfig = null;
    activeProjectId = undefined;
    activeDatabaseUrl = undefined;
    initError = err instanceof Error ? err.message : String(err);
    console.error('[Firebase] Gagal terhubung ke Firebase, memakai fallback JSON lokal:', err);
    return null;
  }
}

function trackPendingSync(promise: Promise<void>): void {
  pendingSyncs.add(promise);
  promise.finally(() => {
    pendingSyncs.delete(promise);
  });
}

function runSync(
  label: string,
  rtdbTask: (cfg: NonNullable<typeof rtdbConfig>) => Promise<void>,
  firestoreTask: (firestore: Firestore) => Promise<void>,
): void {
  if (rtdbConfig) {
    const task = rtdbTask(rtdbConfig).catch((err) => {
      console.error(`[Firebase RTDB] Gagal sinkronisasi (${label}):`, err);
    });
    trackPendingSync(task);
    return;
  }
  if (firestoreDb) {
    const task = firestoreTask(firestoreDb).catch((err) => {
      console.error(`[Firebase Firestore] Gagal sinkronisasi (${label}):`, err);
    });
    trackPendingSync(task);
  }
}

export function syncTeacherAuthToFirestore(teacherAuth: TeacherAuthRecord | null): void {
  runSync(
    'teacherAuth',
    async (cfg) => {
      if (teacherAuth) {
        await rtdbRequest(cfg, 'PUT', 'config/teacherAuth', teacherAuth);
      } else {
        await rtdbRequest(cfg, 'DELETE', 'config/teacherAuth');
      }
    },
    async (firestore) => {
      const ref = firestore.collection(COLLECTIONS.config).doc('teacherAuth');
      if (teacherAuth) {
        await ref.set(teacherAuth);
      } else {
        await ref.delete();
      }
    },
  );
}

export function syncExamSettingsToFirestore(examSettings: ExamSettings): void {
  runSync(
    'examSettings',
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', 'config/examSettings', examSettings);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.config).doc('examSettings').set(examSettings);
    },
  );
}

export function syncStudentToFirestore(student: StudentRecord): void {
  const key = toSafeDocId(student.nis);
  runSync(
    `student:${student.nis}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', `students/${key}`, student);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.students).doc(key).set(student);
    },
  );
}

export async function readSingleStudentFromFirebase(nis: string): Promise<StudentRecord | null> {
  const key = toSafeDocId(nis);
  if (rtdbConfig) {
    try {
      const data = await rtdbRequest<StudentRecord | null>(rtdbConfig, 'GET', `students/${key}`);
      return data && typeof data === 'object' ? data : null;
    } catch {
      return null;
    }
  }
  if (firestoreDb) {
    try {
      const snap = await firestoreDb.collection(COLLECTIONS.students).doc(key).get();
      return snap.exists ? (snap.data() as StudentRecord) : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function patchStudentFieldsInFirebase(
  nis: string,
  patch: Partial<StudentRecord>,
): void {
  const key = toSafeDocId(nis);
  const cleanPatch = stripUndefined(patch);
  runSync(
    `studentPatch:${nis}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PATCH', `students/${key}`, cleanPatch);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.students).doc(key).set(cleanPatch, { merge: true });
    },
  );
}

export function syncStudentsBatchToFirestore(students: StudentRecord[]): void {
  if (students.length === 0) return;
  runSync(
    'studentsBatch',
    async (cfg) => {
      const updates: Record<string, StudentRecord> = {};
      for (const st of students) {
        updates[toSafeDocId(st.nis)] = stripUndefined(st);
      }
      await rtdbRequest(cfg, 'PATCH', 'students', updates);
    },
    async (firestore) => {
      await commitBatchedWrites(
        firestore,
        students.map((st) => (batch) => {
          batch.set(firestore.collection(COLLECTIONS.students).doc(toSafeDocId(st.nis)), st);
        }),
      );
    },
  );
}

export function deleteStudentFromFirestore(nis: string): void {
  const key = toSafeDocId(nis);
  runSync(
    `deleteStudent:${nis}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'DELETE', `students/${key}`);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.students).doc(key).delete();
    },
  );
}

export function syncExamPackageToFirestore(pkg: ExamPackage): void {
  const key = toSafeDocId(pkg.id);
  runSync(
    `examPackage:${pkg.id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', `examPackages/${key}`, pkg);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.examPackages).doc(key).set(pkg);
    },
  );
}

export function deleteExamPackageFromFirestore(id: string): void {
  const key = toSafeDocId(id);
  runSync(
    `deleteExamPackage:${id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'DELETE', `examPackages/${key}`);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.examPackages).doc(key).delete();
    },
  );
}

export function syncLearningModuleToFirestore(mod: LearningModule): void {
  const key = toSafeDocId(mod.id);
  runSync(
    `learningModule:${mod.id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', `learningModules/${key}`, mod);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.learningModules).doc(key).set(mod);
    },
  );
}

export function deleteLearningModuleFromFirestore(id: string): void {
  const key = toSafeDocId(id);
  runSync(
    `deleteLearningModule:${id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'DELETE', `learningModules/${key}`);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.learningModules).doc(key).delete();
    },
  );
}

export function syncLogToFirestore(log: ActivityLogEntry): void {
  const key = toSafeDocId(log.id);
  runSync(
    `log:${log.id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', `logs/${key}`, log);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.logs).doc(key).set(log);
    },
  );
}

export function clearLogsInFirestore(): void {
  runSync(
    'clearLogs',
    async (cfg) => {
      await rtdbRequest(cfg, 'DELETE', 'logs');
    },
    async (firestore) => {
      const snap = await firestore.collection(COLLECTIONS.logs).get();
      if (snap.empty) return;
      await commitBatchedWrites(
        firestore,
        snap.docs.map((d) => (batch) => batch.delete(d.ref)),
      );
    },
  );
}

export function syncSubmissionToFirestore(submission: CodeSubmission): void {
  const key = toSafeDocId(submission.id);
  runSync(
    `submission:${submission.id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'PUT', `submissions/${key}`, submission);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.submissions).doc(key).set(submission);
    },
  );
}

export function deleteSubmissionFromFirestore(id: string): void {
  const key = toSafeDocId(id);
  runSync(
    `deleteSubmission:${id}`,
    async (cfg) => {
      await rtdbRequest(cfg, 'DELETE', `submissions/${key}`);
    },
    async (firestore) => {
      await firestore.collection(COLLECTIONS.submissions).doc(key).delete();
    },
  );
}

export function deleteSubmissionsBatchFromFirestore(ids: string[]): void {
  if (ids.length === 0) return;
  runSync(
    'deleteSubmissionsBatch',
    async (cfg) => {
      const updates: Record<string, null> = {};
      for (const id of ids) {
        updates[toSafeDocId(id)] = null;
      }
      await rtdbRequest(cfg, 'PATCH', 'submissions', updates);
    },
    async (firestore) => {
      await commitBatchedWrites(
        firestore,
        ids.map((id) => (batch) => {
          batch.delete(firestore.collection(COLLECTIONS.submissions).doc(toSafeDocId(id)));
        }),
      );
    },
  );
}

// --- Live Student Presence (disimpan di bawah RTDB_ROOT/presence agar berbagi izin RTDB yang sama) ---
const PRESENCE_COLLECTION = 'kangkoding_presence';

export function isRemotePresenceAvailable(): boolean {
  return Boolean(rtdbConfig || firestoreDb);
}

export async function writePresenceRecord(id: string, record: object): Promise<void> {
  const key = toSafeDocId(id);
  try {
    if (rtdbConfig) {
      await rtdbRequest(rtdbConfig, 'PUT', `presence/${key}`, record);
      return;
    }
    if (firestoreDb) {
      await firestoreDb.collection(PRESENCE_COLLECTION).doc(key).set(stripUndefined(record));
    }
  } catch (err) {
    console.error('[Firebase] Gagal menyimpan presence siswa:', err);
  }
}

export async function deletePresenceRecord(id: string): Promise<void> {
  const key = toSafeDocId(id);
  try {
    if (rtdbConfig) {
      await rtdbRequest(rtdbConfig, 'DELETE', `presence/${key}`);
      return;
    }
    if (firestoreDb) {
      await firestoreDb.collection(PRESENCE_COLLECTION).doc(key).delete();
    }
  } catch (err) {
    console.error('[Firebase] Gagal menghapus presence siswa:', err);
  }
}

export async function readPresenceRecords(): Promise<Record<string, unknown>[] | null> {
  try {
    if (rtdbConfig) {
      const raw = await rtdbRequest<Record<string, Record<string, unknown>> | null>(
        rtdbConfig,
        'GET',
        'presence',
      );
      return raw ? Object.values(raw) : [];
    }
    if (firestoreDb) {
      const snap = await firestoreDb.collection(PRESENCE_COLLECTION).get();
      return snap.docs.map((d) => d.data() as Record<string, unknown>);
    }
  } catch (err) {
    console.error('[Firebase] Gagal membaca presence siswa:', err);
  }
  return null;
}
