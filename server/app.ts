import express from 'express';
import crypto from 'node:crypto';
import {
  analyzeCode,
  debugCode,
  runCode,
  sendInteractiveInput,
  sendInteractiveUiAction,
  startInteractivePythonSession,
  stopInteractiveSession,
  subscribeInteractiveSession,
} from './compiler.ts';
import { LIBRARY_CATALOG, sanitizeCustomLibraries } from './libraries.ts';
import { generateAiGrade, getAiConfigStatus } from './aiGrading.ts';
import {
  buildLogsCsv,
  buildStudentsCsv,
  buildStudentsXlsx,
  buildSubmissionsCsv,
  buildTemplateCsv,
  buildTemplateXlsx,
  parseStudentsFile,
} from './spreadsheet.ts';
import {
  adjustExamRemainingTimeForPackage,
  appendActivityLog,
  bulkUpsertStudents,
  changeTeacherPasscode,
  clearActivityLogs,
  createSubmission,
  deleteExamPackage,
  deleteLearningModule,
  deleteStudentByNis,
  deleteSubmission,
  deleteSubmissionsBatch,
  findExamPackageById,
  findStudentByNis,
  findSubmissionByNis,
  flushStoreSyncs,
  getAuthStatus,
  getExamSettings,
  getSanitizedExamSettings,
  getStoreInfo,
  getSyncVersions,
  gradeSubmission,
  initStore,
  issueStudentToken,
  issueTeacherToken,
  listActivityLogs,
  listExamPackages,
  listLearningModules,
  listStudents,
  listSubmissions,
  getStudentModuleGrade,
  markStudentModuleCompleted,
  reorderLearningModules,
  setStudentActiveSessionId,
  setStudentModuleGrade,
  unmarkStudentModuleCompleted,
  resetStudentModules,
  resetStudentExamSession,
  resetAllStudentExamSessions,
  saveStudentExamProgressFast,
  saveStudentModuleDraftFast,
  saveSubmissionAiGrade,
  setupInitialTeacherPasscode,
  subscribeStoreChanges,
  updateExamSettings,
  updateStudentExamResult,
  upsertExamPackage,
  upsertLearningModule,
  upsertStudent,
  verifyStudentToken,
  verifyTeacherPasscode,
  verifyTeacherToken,
} from './store.ts';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  createApiRateLimiter,
  getClientIp,
  recordLoginFailure,
  securityHeadersMiddleware,
} from './security.ts';
import {
  PRESENCE_TTL_MS,
  listActivePresence,
  recordPresence,
  removePresence,
  sanitizePresenceInput,
} from './presence.ts';
import type {
  ExamPackage,
  ExamStatus,
  Language,
  LearningModule,
  LogSeverity,
  TestCase,
  TestCaseResult,
} from './types.ts';

function requireTeacherAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (!verifyTeacherToken(req.headers.authorization)) {
    res.status(401).json({ error: 'Sesi admin tidak valid atau sudah kedaluwarsa. Silakan login ulang.' });
    return;
  }
  next();
}

function requireStudentAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  if (verifyTeacherToken(req.headers.authorization)) {
    next();
    return;
  }
  const rawToken =
    req.headers.authorization ||
    (typeof req.body?.authToken === 'string' ? req.body.authToken : undefined);
  const verified = verifyStudentToken(rawToken);
  if (!verified) {
    res.status(401).json({
      error: 'Sesi login siswa tidak valid atau sudah kedaluwarsa. Silakan login kembali.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }

  const requestedNis =
    (typeof req.body?.nis === 'string' && req.body.nis.trim()) ||
    (typeof req.query?.nis === 'string' && req.query.nis.trim()) ||
    '';
  if (requestedNis && requestedNis.toLowerCase() !== verified.nis.trim().toLowerCase()) {
    res.status(403).json({
      error: 'Akses ditolak. Anda tidak diperbolehkan mengakses data NISN siswa lain.',
    });
    return;
  }

  // Cek sesi tunggal (anti login ganda di 2 perangkat sekaligus & reset login / kick dari admin).
  // Lewati pengecekan cache RAM pada endpoint lightweight (sync-state & learning/draft) yang tidak
  // memuat seluruh DB di Vercel agar instance hangat tidak menolak progres siswa dengan cache lama.
  const isLightweightSyncRoute =
    req.path === '/api/exam/sync-state' || req.path === '/api/learning/draft';
  if (verified.sid && !isLightweightSyncRoute) {
    const studentRecord = findStudentByNis(verified.nis);
    if (
      studentRecord?.activeSessionId &&
      studentRecord.activeSessionId !== verified.sid
    ) {
      const msg = studentRecord.activeSessionId.startsWith('kicked-')
        ? 'Anda telah dikeluarkan dari sesi ujian oleh admin/pengawas.'
        : studentRecord.activeSessionId.startsWith('reset-')
          ? 'Sesi login Anda telah direset oleh admin/pengawas. Silakan login kembali.'
          : 'Akun Anda baru saja login di perangkat lain. Sesi di perangkat ini otomatis dihentikan demi keamanan.';
      res.status(401).json({
        error: msg,
        code: 'SESSION_REPLACED',
      });
      return;
    }
  }

  next();
}

function isLanguage(val: unknown): val is Language {
  return val === 'python' || val === 'cpp';
}

function isSeverity(val: unknown): val is LogSeverity {
  return val === 'normal' || val === 'warning' || val === 'critical';
}

function sanitizeTestCases(raw: unknown): TestCase[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: TestCase[] = [];
  for (let i = 0; i < Math.min(raw.length, 20); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const expectedOutput = typeof item.expectedOutput === 'string' ? item.expectedOutput : '';
    const input = typeof item.input === 'string' ? item.input : '';
    const label =
      typeof item.label === 'string' && item.label.trim()
        ? item.label.trim().slice(0, 80)
        : `Kasus Uji ${i + 1}`;
    const id =
      typeof item.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 40)
        : `tc-${i + 1}-${crypto.randomBytes(2).toString('hex')}`;
    cleaned.push({ id, label, input, expectedOutput });
  }
  return cleaned;
}

function resolveEffectiveCompletedModules(
  student: {
    completedModules?: string[];
    moduleSubmissions?: Record<string, { code?: string }>;
    moduleGrades?: Record<string, number>;
  } | null | undefined,
  validModuleIds?: Set<string>,
): string[] {
  if (!student) return [];
  const merged: string[] = [];
  const seen = new Set<string>();
  const add = (id: string) => {
    const clean = id.trim();
    if (!clean || seen.has(clean)) return;
    if (validModuleIds && validModuleIds.size > 0 && !validModuleIds.has(clean)) return;
    seen.add(clean);
    merged.push(clean);
  };
  if (Array.isArray(student.completedModules)) {
    for (const id of student.completedModules) add(id);
  }
  if (student.moduleSubmissions && typeof student.moduleSubmissions === 'object') {
    for (const [id, sub] of Object.entries(student.moduleSubmissions)) {
      if (sub && typeof sub.code === 'string' && sub.code.trim().length > 0) {
        add(id);
      }
    }
  }
  if (student.moduleGrades && typeof student.moduleGrades === 'object') {
    for (const [id, grade] of Object.entries(student.moduleGrades)) {
      if (typeof grade === 'number' && !Number.isNaN(grade)) {
        add(id);
      }
    }
  }
  return merged;
}

function sanitizeStringArray(raw: unknown, maxItems = 15, maxLen = 240): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .slice(0, maxItems)
    .map((v) => v.trim().slice(0, maxLen));
}

export async function createApiApp(): Promise<express.Express> {
  const dbInfo = await initStore();
  console.log(
    dbInfo.mode === 'realtime-database'
      ? `[Database] Terhubung ke Firebase Realtime Database (${dbInfo.databaseUrl})`
      : dbInfo.mode === 'firestore'
        ? `[Database] Terhubung ke Cloud Firestore (project: ${dbInfo.projectId})`
        : `[Database] Menggunakan fallback JSON lokal (${dbInfo.error ?? 'konfigurasi Firebase belum diisi'})`,
  );

  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use('/api/', createApiRateLimiter(2000));
  app.use('/api/compile/', createApiRateLimiter(300));
  app.use(express.json({ limit: '6mb' }));

  // In serverless environments (Vercel), sync latest DB state & flush writes before response ends
  if (process.env.VERCEL) {
    app.use(async (req, res, next) => {
      const needsStore =
        req.path.startsWith('/api/') &&
        !req.path.startsWith('/api/compile/') &&
        !req.path.startsWith('/api/presence/') &&
        req.path !== '/api/exam/sync-state' &&
        req.path !== '/api/learning/draft' &&
        req.path !== '/api/sync/stream';
      if (needsStore) {
        // Request baca (GET) memakai cache hangat hingga 8 detik agar tidak mengunduh seluruh DB di setiap polling;
        // Request tulis, verifikasi ujian, dan cek sesi tunggal tetap memuat data terbaru langsung dari Firebase.
        const isReadOnlyGet = req.method === 'GET' && req.path !== '/api/auth/session-check';
        if (isReadOnlyGet) {
          await initStore(false, 8_000);
        } else {
          await initStore(true);
        }
      }
      const origJson = res.json.bind(res);
      res.json = ((body?: unknown) => {
        flushStoreSyncs().finally(() => {
          origJson(body);
        });
        return res;
      }) as typeof res.json;
      next();
    });
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: getStoreInfo(), serverless: Boolean(process.env.VERCEL) });
  });

  // --- Cross-Device Real-Time Sync Endpoints ---
  app.get('/api/sync/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.json({
      realtimeMode: process.env.VERCEL ? 'poll' : 'sse',
      ...getSyncVersions(),
    });
  });

  app.get('/api/sync/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, payload: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    if (process.env.VERCEL) {
      sendEvent('mode', { realtimeMode: 'poll', ...getSyncVersions() });
      res.end();
      return;
    }

    sendEvent('sync', { realtimeMode: 'sse', ...getSyncVersions() });

    const unsubscribe = subscribeStoreChanges((versions) => {
      sendEvent('sync', { realtimeMode: 'sse', ...versions });
    });

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 20_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // --- Public App Config & Library Catalog ---
  app.get('/api/public/config', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const isTeacher = verifyTeacherToken(req.headers.authorization);
    const examPackages = listExamPackages(true).map((pkg) => {
      const cleanToken = typeof pkg.accessToken === 'string' ? pkg.accessToken.trim() : '';
      if (isTeacher) {
        return { ...pkg, accessToken: cleanToken, tokenRequired: cleanToken.length > 0 };
      }
      const { accessToken: _hiddenToken, ...safePkg } = pkg;
      return {
        ...safePkg,
        testCases: [],
        tokenRequired: cleanToken.length > 0,
      };
    });
    res.json({
      examSettings: getSanitizedExamSettings(isTeacher),
      learningModules: listLearningModules(),
      examPackages,
      libraries: LIBRARY_CATALOG,
    });
  });

  app.get('/api/libraries', (_req, res) => {
    res.json({ libraries: LIBRARY_CATALOG });
  });

  // --- Live Student Presence (Monitor Siswa Online) ---
  app.post('/api/presence/heartbeat', async (req, res) => {
    const input = sanitizePresenceInput(req.body);
    if (!input) {
      res.status(400).json({ error: 'Data heartbeat siswa tidak lengkap.' });
      return;
    }
    await recordPresence(input);
    res.json({ ok: true });
  });

  app.post('/api/presence/leave', async (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    if (nis) {
      await removePresence(nis);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/presence', requireTeacherAuth, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const active = await listActivePresence();
    const modules = listLearningModules();
    const validModuleIds = new Set(modules.map((m) => m.id));
    const moduleTitleById = new Map(modules.map((m) => [m.id, m.title]));
    const allStudents = listStudents();
    const studentsByNis = new Map(allStudents.map((s) => [s.nis.toLowerCase(), s]));
    const now = Date.now();

    const mapped = active.map((p) => {
      const student = studentsByNis.get(p.nis.toLowerCase());
      const completedCount = student
        ? resolveEffectiveCompletedModules(student, validModuleIds).length
        : (p.completedCount ?? 0);
      const secondsSinceSeen = Math.max(0, Math.round((now - new Date(p.lastSeen).getTime()) / 1000));
      const examViolations =
        p.view === 'exam'
          ? Math.max(p.examViolations ?? 0, student?.pelanggaran ?? 0)
          : p.examViolations;
      const examStage =
        p.view === 'exam' && student?.status === 'Dihentikan (Pelanggaran)'
          ? 'locked'
          : p.examStage;
      const examSecondsLeft =
        p.view === 'exam'
          ? (p.examSecondsLeft ?? (typeof student?.sisaWaktuDetik === 'number' ? student.sisaWaktuDetik : undefined))
          : p.examSecondsLeft;
      const codeSnippet =
        p.codeSnippet !== undefined
          ? p.codeSnippet
          : p.view === 'exam' && typeof student?.kodeTerakhir === 'string'
            ? student.kodeTerakhir.slice(0, 6000)
            : undefined;
      return {
        ...p,
        kelas: student?.kelas || p.kelas,
        moduleTitle: p.moduleTitle || (p.moduleId ? moduleTitleById.get(p.moduleId) : undefined),
        completedCount,
        totalModules: modules.length,
        examViolations,
        examStage,
        examSecondsLeft,
        codeSnippet,
        secondsSinceSeen,
        status: secondsSinceSeen <= 75 && p.tabVisible ? 'online' : 'idle',
      };
    });

    // Pastikan seluruh siswa berstatus 'Sedang Ujian' atau 'Dihentikan (Pelanggaran)' pada paket ujian
    // yang MASIH AKTIF tetap tampil di Monitor Ujian meskipun sinyal heartbeat sempat terputus/tertunda.
    const activeExamPackages = listExamPackages(true);
    const activePkgIds = new Set(activeExamPackages.map((pkg) => pkg.id));
    const activePkgTitles = new Set(
      activeExamPackages.map((pkg) => pkg.title.trim().toLowerCase()),
    );
    const seenNis = new Set(mapped.map((item) => item.nis.toLowerCase()));
    for (const st of allStudents) {
      if (st.status !== 'Sedang Ujian' && st.status !== 'Dihentikan (Pelanggaran)') continue;
      const pkgActive =
        (st.paketUjianId && activePkgIds.has(st.paketUjianId)) ||
        (st.paketUjian && activePkgTitles.has(st.paketUjian.trim().toLowerCase()));
      if (!pkgActive) continue;
      const key = st.nis.toLowerCase();
      if (seenNis.has(key)) continue;
      seenNis.add(key);
      const completedCount = resolveEffectiveCompletedModules(st, validModuleIds).length;
      const savedCode = typeof st.kodeTerakhir === 'string' ? st.kodeTerakhir : '';
      mapped.push({
        nis: st.nis,
        nama: st.nama,
        kelas: st.kelas,
        view: 'exam',
        moduleId: st.paketUjianId ? `exam:${st.paketUjianId}` : 'exam:active',
        moduleTitle: st.paketUjian || 'Ujian Aktif',
        runStatus: 'idle',
        codeLines: savedCode ? savedCode.split('\n').length : 0,
        codeSnippet: savedCode.slice(0, 6000),
        completedCount,
        totalModules: modules.length,
        examStage: st.status === 'Dihentikan (Pelanggaran)' ? 'locked' : 'active',
        examSecondsLeft: typeof st.sisaWaktuDetik === 'number' ? st.sisaWaktuDetik : undefined,
        examViolations: st.pelanggaran ?? 0,
        isFullscreen: undefined,
        tabVisible: false,
        startedAt: st.waktuSelesai || new Date(now).toISOString(),
        moduleStartedAt: st.waktuSelesai || new Date(now).toISOString(),
        lastSeen: st.waktuSelesai || new Date(now).toISOString(),
        userAgent: undefined,
        secondsSinceSeen: 90,
        status: 'idle',
      });
    }

    res.json({
      serverTime: new Date(now).toISOString(),
      ttlMs: PRESENCE_TTL_MS,
      totalModules: modules.length,
      presence: mapped,
    });
  });

  // --- Admin / Teacher Auth Endpoints ---
  app.get('/api/auth/status', (_req, res) => {
    res.json(getAuthStatus());
  });

  app.post('/api/auth/setup', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = setupInitialTeacherPasscode(passcode);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = issueTeacherToken();
    res.json({ ok: true, token });
  });

  app.post('/api/auth/login', (req, res) => {
    const rateKey = `admin:${getClientIp(req)}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${Math.ceil(limit.retryAfterSec / 60)} menit.`,
      });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!verifyTeacherPasscode(passcode)) {
      recordLoginFailure(rateKey);
      res.status(401).json({ error: 'Kata sandi admin tidak valid.' });
      return;
    }
    clearLoginFailures(rateKey);
    const token = issueTeacherToken();
    res.json({ ok: true, token });
  });

  app.post('/api/auth/change-password', requireTeacherAuth, (req, res) => {
    const currentPasscode =
      typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode : '';
    const newPasscode = typeof req.body?.newPasscode === 'string' ? req.body.newPasscode : '';
    const result = changeTeacherPasscode(currentPasscode, newPasscode);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/auth/student-login', (req, res) => {
    const rawNis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const rateKey = `student:${getClientIp(req)}:${rawNis.toLowerCase() || 'unknown'}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan login gagal untuk akun ini. Coba lagi dalam ${Math.ceil(limit.retryAfterSec / 60)} menit.`,
      });
      return;
    }

    if (!rawNis || rawNis.length < 3 || rawNis.length > 32 || !/^[a-zA-Z0-9._-]+$/.test(rawNis)) {
      res.status(400).json({
        error: 'Format NISN tidak valid. Gunakan 3–32 karakter angka/huruf.',
      });
      return;
    }

    if (!rawPassword) {
      res.status(400).json({
        error: 'Kata sandi wajib diisi (gunakan NISN Anda).',
      });
      return;
    }

    const student = findStudentByNis(rawNis);
    if (!student) {
      recordLoginFailure(rateKey);
      res.status(404).json({
        error: 'NISN tidak terdaftar di daftar siswa. Periksa kembali NISN Anda atau hubungi pengajar.',
      });
      return;
    }

    if (rawPassword.toLowerCase() !== student.nis.toLowerCase()) {
      recordLoginFailure(rateKey);
      res.status(401).json({
        error: 'Kata sandi salah. Siswa wajib menggunakan NISN sebagai Username dan Kata Sandi.',
      });
      return;
    }

    clearLoginFailures(rateKey);
    const sid = crypto.randomBytes(8).toString('hex');
    setStudentActiveSessionId(student.nis, sid);

    const token = issueStudentToken({
      nis: student.nis,
      nama: student.nama,
      kelas: student.kelas,
      sid,
    });

    appendActivityLog({
      nis: student.nis,
      nama: student.nama,
      kelas: student.kelas,
      aktivitas: 'Login Aplikasi',
      tingkat: 'normal',
      detail: `Siswa masuk ke Kang Koding melalui halaman login (${student.kelas}).`,
    });

    res.json({
      ok: true,
      token,
      student: {
        nis: student.nis,
        nama: student.nama,
        kelas: student.kelas,
        bahasa: student.bahasa,
        status: student.status,
      },
    });
  });

  app.get('/api/auth/session-check', requireStudentAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // --- Compiler, Real-Time Analysis & Debugger Endpoints ---
  const extractExtraOptions = (body: Record<string, unknown> | undefined) => {
    const enabledLibraries = Array.isArray(body?.enabledLibraries)
      ? body.enabledLibraries.filter((v): v is string => typeof v === 'string').slice(0, 20)
      : [];
    const customLibraries = sanitizeCustomLibraries(body?.customLibraries);
    const cppStd: 'c++17' | 'c++20' = body?.cppStd === 'c++20' ? 'c++20' : 'c++17';
    return { enabledLibraries, customLibraries, cppStd };
  };

  app.post('/api/compile/run', async (req, res) => {
    const language = req.body?.language;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
    const testCases = Array.isArray(req.body?.testCases)
      ? (req.body.testCases as TestCase[]).slice(0, 15)
      : undefined;

    if (!isLanguage(language)) {
      res.status(400).json({ error: 'Bahasa pemrograman tidak didukung (pilih python atau cpp).' });
      return;
    }
    if (!code.trim()) {
      res.status(400).json({ error: 'Kode sumber tidak boleh kosong.' });
      return;
    }
    if (process.env.VERCEL && language === 'python') {
      res.json({ fallbackBrowserPython: true });
      return;
    }

    const result = await runCode(language, code, stdin, testCases, extractExtraOptions(req.body));
    res.json(result);
  });

  app.post('/api/compile/analyze', async (req, res) => {
    const language = req.body?.language;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';

    if (!isLanguage(language)) {
      res.status(400).json({ error: 'Bahasa pemrograman tidak valid.' });
      return;
    }
    if (process.env.VERCEL && language === 'python') {
      res.json({ fallbackBrowserPython: true, valid: true, diagnostics: [] });
      return;
    }

    const result = await analyzeCode(language, code, extractExtraOptions(req.body));
    res.json(result);
  });

  app.post('/api/compile/debug', async (req, res) => {
    const language = req.body?.language;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
    const breakpoints = Array.isArray(req.body?.breakpoints)
      ? req.body.breakpoints.filter((n: unknown): n is number => typeof n === 'number' && n > 0)
      : [];

    if (!isLanguage(language)) {
      res.status(400).json({ error: 'Bahasa pemrograman tidak valid.' });
      return;
    }
    if (!code.trim()) {
      res.status(400).json({ error: 'Kode sumber tidak boleh kosong.' });
      return;
    }
    if (process.env.VERCEL && language === 'python') {
      res.json({ fallbackBrowserPython: true });
      return;
    }

    const result = await debugCode(language, code, stdin, breakpoints, extractExtraOptions(req.body));
    res.json(result);
  });

  // --- Interactive Python Terminal Streaming Endpoints ---
  app.post('/api/compile/interactive/start', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!code.trim()) {
      res.status(400).json({ error: 'Kode sumber tidak boleh kosong.' });
      return;
    }
    if (process.env.VERCEL) {
      res.json({ fallbackBrowserPython: true });
      return;
    }

    const started = await startInteractivePythonSession(code, extractExtraOptions(req.body));
    if (!started.sessionId) {
      res.status(400).json({ error: started.error || 'Gagal memulai eksekusi Python.' });
      return;
    }
    res.json({ sessionId: started.sessionId });
  });

  app.get('/api/compile/interactive/stream/:sessionId', (req, res) => {
    const { sessionId } = req.params;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const unsubscribe = subscribeInteractiveSession(sessionId, (event) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      if (event.type === 'done') {
        res.end();
      }
    });

    if (!unsubscribe) {
      res.write(
        `event: done\ndata: ${JSON.stringify({
          type: 'done',
          success: false,
          exitCode: 1,
          executionTimeMs: 0,
        })}\n\n`,
      );
      res.end();
      return;
    }

    req.on('close', () => {
      unsubscribe();
    });
  });

  app.post('/api/compile/interactive/input', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    const input = typeof req.body?.input === 'string' ? req.body.input : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID tidak valid.' });
      return;
    }
    const result = sendInteractiveInput(sessionId, input);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/compile/interactive/ui-action', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID tidak valid.' });
      return;
    }
    const result = sendInteractiveUiAction(sessionId, {
      action: typeof req.body?.action === 'string' ? req.body.action : 'rerun',
      widgetValues:
        req.body?.widgetValues && typeof req.body.widgetValues === 'object'
          ? (req.body.widgetValues as Record<string, unknown>)
          : {},
      clickedButton: typeof req.body?.clickedButton === 'string' ? req.body.clickedButton : null,
      resetSession: Boolean(req.body?.resetSession),
      gradioAction:
        req.body?.gradioAction && typeof req.body.gradioAction === 'object'
          ? (req.body.gradioAction as { handlerId: string; args: unknown[] })
          : null,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/compile/interactive/stop', (req, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
    if (sessionId) {
      stopInteractiveSession(sessionId);
    }
    res.json({ ok: true });
  });

  // --- Student Exam Verification, Logging & Auto-Graded Submission ---
  app.post('/api/exam/verify-student', requireStudentAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    if (!nis) {
      res.status(400).json({ error: 'Nomor Induk Siswa (NIS) wajib diisi.' });
      return;
    }
    const requireTokenCheck = Boolean(req.body?.requireTokenCheck);
    const reqPaketId = typeof req.body?.paketId === 'string' ? req.body.paketId.trim() : '';
    const targetPkg = reqPaketId ? findExamPackageById(reqPaketId) : undefined;
    const pkgToken = (targetPkg?.accessToken ?? '').trim().toUpperCase();
    const fallbackGlobalToken = (getExamSettings().examAccessToken ?? '').trim().toUpperCase();
    const configuredExamToken = pkgToken || fallbackGlobalToken;
    if (requireTokenCheck && configuredExamToken && !verifyTeacherToken(req.headers.authorization)) {
      const providedToken =
        typeof req.body?.examToken === 'string' ? req.body.examToken.trim().toUpperCase() : '';
      if (!providedToken || providedToken !== configuredExamToken) {
        res.status(403).json({
          error: 'Token masuk ujian tidak valid. Minta kode token ujian kepada guru/pengawas.',
          code: 'INVALID_EXAM_TOKEN',
        });
        return;
      }
    }
    let found = findStudentByNis(nis);
    if (!found) {
      res.status(404).json({
        error: 'NIS tidak ditemukan di daftar siswa. Hubungi admin/pengajar atau lengkapi data di bawah.',
      });
      return;
    }
    // Jika status siswa 'Selesai' namun hasil ujiannya sudah dihapus oleh admin dari daftar Hasil Ujian,
    // otomatis reset statusnya menjadi 'Belum Ujian' agar siswa dapat langsung mengulang ujian.
    if (found.status === 'Selesai') {
      const hasSubmission = found.paketUjian
        ? Boolean(findSubmissionByNis(found.nis, found.paketUjian))
        : listSubmissions().some(
            (s) => s.nis.trim().toLowerCase() === found!.nis.trim().toLowerCase(),
          );
      if (!hasSubmission) {
        const reset = resetStudentExamSession(found.nis);
        if (reset) found = reset;
      }
    }
    res.json({
      nis: found.nis,
      nama: found.nama,
      kelas: found.kelas,
      status: found.status,
      bahasa: found.bahasa,
      kodeTerakhir: found.kodeTerakhir ?? '',
      paketUjian: found.paketUjian ?? '',
      paketUjianId: found.paketUjianId ?? '',
      sisaWaktuDetik: typeof found.sisaWaktuDetik === 'number' ? found.sisaWaktuDetik : null,
    });
  });

  app.post('/api/exam/sync-state', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    if (!nis) {
      res.status(400).json({ error: 'NIS wajib diisi.' });
      return;
    }
    const paketId = typeof req.body?.paketId === 'string' ? req.body.paketId.trim() : undefined;
    const serverPkg = paketId ? findExamPackageById(paketId) : undefined;
    const paketUjian =
      serverPkg?.title ||
      (typeof req.body?.paketUjian === 'string' && req.body.paketUjian.trim()
        ? req.body.paketUjian.trim()
        : undefined);
    const bahasa = isLanguage(req.body?.language) ? req.body.language : undefined;
    const kodeTerakhir = typeof req.body?.code === 'string' ? req.body.code : undefined;
    const rawRemaining = req.body?.remainingSeconds;
    const sisaWaktuDetik =
      typeof rawRemaining === 'number' && Number.isFinite(rawRemaining) && rawRemaining >= 0
        ? Math.max(1, Math.round(rawRemaining))
        : undefined;

    const updated = await saveStudentExamProgressFast({
      nis,
      paketUjian,
      paketUjianId: serverPkg?.id || paketId,
      bahasa,
      kodeTerakhir,
      sisaWaktuDetik,
    });

    res.json({
      ok: Boolean(updated),
      status: updated?.status ?? null,
      sisaWaktuDetik: typeof updated?.sisaWaktuDetik === 'number' ? updated.sisaWaktuDetik : null,
    });
  });

  app.post('/api/exam/log', (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis : 'TAMU';
    const nama = typeof req.body?.nama === 'string' ? req.body.nama : 'Siswa';
    const kelas = typeof req.body?.kelas === 'string' ? req.body.kelas : '-';
    const aktivitas = typeof req.body?.aktivitas === 'string' ? req.body.aktivitas : 'Aktivitas';
    const tingkat: LogSeverity = isSeverity(req.body?.tingkat) ? req.body.tingkat : 'normal';
    const detail = typeof req.body?.detail === 'string' ? req.body.detail : '';

    const saved = appendActivityLog({ nis, nama, kelas, aktivitas, tingkat, detail });
    res.json({ ok: true, log: saved });
  });

  app.post('/api/exam/submit', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
    const kelas = typeof req.body?.kelas === 'string' ? req.body.kelas.trim() : 'Umum';
    const language = req.body?.language;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const paketId = typeof req.body?.paketId === 'string' ? req.body.paketId.trim() : '';
    const paketUjianFallback =
      typeof req.body?.paketUjian === 'string' ? req.body.paketUjian : 'Ujian Pemrograman';
    const terminated = Boolean(req.body?.terminated);
    const rawRemainingSeconds = req.body?.remainingSeconds;
    const remainingSeconds =
      typeof rawRemainingSeconds === 'number' && Number.isFinite(rawRemainingSeconds) && rawRemainingSeconds >= 0
        ? Math.max(1, Math.round(rawRemainingSeconds))
        : null;
    const violationReason =
      typeof req.body?.violationReason === 'string' ? req.body.violationReason : '';
    const pelanggaran =
      typeof req.body?.pelanggaran === 'number' && req.body.pelanggaran >= 0
        ? Math.round(req.body.pelanggaran)
        : terminated
          ? 1
          : 0;

    if (!nis || !nama || !isLanguage(language)) {
      res.status(400).json({ error: 'Data peserta ujian tidak lengkap.' });
      return;
    }

    const serverPkg = paketId ? findExamPackageById(paketId) : undefined;
    const paketUjian = serverPkg ? serverPkg.title : paketUjianFallback;
    const testCases: TestCase[] = serverPkg
      ? serverPkg.testCases
      : sanitizeTestCases(req.body?.testCases);

    // Jika dihentikan karena mencapai batas pelanggaran (4x):
    // Cukup kunci akses ujian siswa tanpa dianggap selesai atau dinilai sampai admin membuka kunci.
    if (terminated) {
      const status: ExamStatus = 'Dihentikan (Pelanggaran)';
      const updatedStudent = updateStudentExamResult({
        nis,
        nama,
        kelas,
        bahasa: language,
        nilai: null,
        pelanggaran,
        status,
        paketUjian,
        paketUjianId: serverPkg?.id || paketId || undefined,
        kodeTerakhir: code,
        sisaWaktuDetik: remainingSeconds,
      });

      appendActivityLog({
        nis,
        nama,
        kelas,
        aktivitas: 'Akses Ujian Dikunci (Pelanggaran)',
        tingkat: 'critical',
        detail: `Akses ujian dikunci karena mencapai batas pelanggaran (${violationReason || 'Pelanggaran keamanan'}). Ujian belum dianggap selesai/dinilai dan menunggu admin membuka kunci.`,
      });

      res.json({
        ok: true,
        showResultDirectly: false,
        score: null,
        passedCount: null,
        totalTests: testCases.length,
        status,
        aiGrade: null,
        student: updatedStudent,
      });
      return;
    }

    let score = 0;
    let passedCount = 0;
    const totalTests = testCases.length;
    let executionOutput = typeof req.body?.output === 'string' ? req.body.output : '';
    let execStatus: 'Sukses' | 'Error' | 'Belum Dijalankan' = code.trim() ? 'Sukses' : 'Belum Dijalankan';
    let evaluatedTestResults: TestCaseResult[] | undefined;

    if (code.trim() && testCases.length > 0 && !process.env.VERCEL) {
      const runResult = await runCode(
        language,
        code,
        '',
        testCases,
        extractExtraOptions(req.body),
      );
      if (runResult.testResults) {
        evaluatedTestResults = runResult.testResults;
        passedCount = runResult.testResults.filter((t) => t.passed).length;
        score = Math.round((passedCount / testCases.length) * 100);
        executionOutput = runResult.testResults
          .map((t) => `[${t.passed ? 'LULUS' : 'GAGAL'}] ${t.label}: ${t.actualOutput}`)
          .join('\n');
        execStatus = passedCount === testCases.length ? 'Sukses' : runResult.compileError || runResult.stderr ? 'Error' : 'Sukses';
      } else if (runResult.compileError || runResult.stderr) {
        executionOutput = runResult.compileError || runResult.stderr;
        execStatus = 'Error';
      }
    }

    // Koreksi otomatis oleh AI (dengan batas waktu ketat 5 detik di Vercel agar fungsi serverless
    // tidak pernah timeout 10 detik sebelum jawaban tersimpan ke Firebase & Hasil Ujian!)
    const examSettings = getExamSettings();
    let aiGrade = null;
    try {
      const aiPromise = generateAiGrade({
        kategoriTugas: 'ujian',
        judul: paketUjian,
        bahasa: language,
        deskripsiSoal: serverPkg?.description,
        instruksiSoal: serverPkg?.instructions,
        sampleInput: serverPkg?.sampleInput,
        sampleOutput: serverPkg?.sampleOutput,
        testCases,
        testResults: evaluatedTestResults,
        kodeSiswa: code,
        outputSiswa: executionOutput,
        statusEksekusi: execStatus,
        pelanggaran,
        kkm: examSettings.kkm,
        apiKeyOverride: examSettings.geminiApiKey,
      });
      if (process.env.VERCEL) {
        aiGrade = await Promise.race([
          aiPromise,
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 5_000)),
        ]);
      } else {
        aiGrade = await aiPromise;
      }
      if (aiGrade && typeof aiGrade.score === 'number' && !Number.isNaN(aiGrade.score)) {
        score = Math.max(0, Math.min(100, Math.round(aiGrade.score)));
      }
    } catch {
      // Tetap gunakan skor fallback apabila evaluator AI gagal tak terduga
      aiGrade = null;
    }

    const status: ExamStatus = terminated ? 'Dihentikan (Pelanggaran)' : 'Selesai';
    const updatedStudent = updateStudentExamResult({
      nis,
      nama,
      kelas,
      bahasa: language,
      nilai: score,
      pelanggaran,
      status,
      paketUjian,
      paketUjianId: serverPkg?.id || paketId || undefined,
      kodeTerakhir: code,
      sisaWaktuDetik: null,
    });

    // Simpan juga ke daftar Hasil Ujian bila belum ada kiriman untuk ujian ini
    if (!findSubmissionByNis(nis, paketUjian)) {
      createSubmission({
        nis,
        nama,
        kelas,
        judul: paketUjian,
        code: code || '# (Tidak ada kode yang ditulis sebelum waktu ujian berakhir)',
        output: executionOutput,
        status: execStatus,
        pelanggaran,
        nilaiGuru: score,
        catatanGuru: aiGrade?.teacherFeedback || aiGrade?.summary || undefined,
        aiGrade: aiGrade ?? undefined,
      });
    }

    const isTimeout = Boolean(req.body?.timedOut);
    appendActivityLog({
      nis,
      nama,
      kelas,
      aktivitas: terminated
        ? 'Sesi Dihentikan Otomatis'
        : isTimeout
          ? 'Waktu Ujian Habis (Terkirim Otomatis)'
          : 'Ujian Selesai',
      tingkat: terminated ? 'critical' : isTimeout ? 'warning' : 'normal',
      detail: terminated
        ? `Ujian dihentikan otomatis (${violationReason || 'Pelanggaran keamanan'}). Nilai koreksi otomatis: ${score}.`
        : isTimeout
          ? `Waktu ujian habis untuk ${paketUjian}. Jawaban terkirim otomatis dan dikoreksi AI dengan nilai: ${score}.`
          : `Peserta menyelesaikan ${paketUjian}. Nilai koreksi otomatis AI: ${score}.`,
    });

    const showResultDirectly = examSettings.showExamResultDirectly !== false;
    res.json({
      ok: true,
      showResultDirectly,
      score: showResultDirectly ? score : null,
      passedCount: showResultDirectly ? passedCount : null,
      totalTests,
      status,
      aiGrade: showResultDirectly ? aiGrade : null,
      student: updatedStudent,
    });
  });

  // --- Protected Admin Overview & Management Endpoints ---
  app.get('/api/admin/overview', requireTeacherAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const rawSettings = getExamSettings();
    res.json({
      students: listStudents(),
      logs: listActivityLogs(),
      submissions: listSubmissions(),
      examPackages: listExamPackages(false),
      learningModules: listLearningModules(),
      examSettings: getSanitizedExamSettings(true),
      aiStatus: getAiConfigStatus(rawSettings.geminiApiKey),
      database: getStoreInfo(),
    });
  });

  // --- Self-Learning Roadmap Progress Endpoints ---
  app.get('/api/learning/progress', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    const nis = typeof req.query?.nis === 'string' ? req.query.nis.trim() : '';
    if (!nis) {
      res.json({ found: false, completedModules: [] });
      return;
    }
    const student = findStudentByNis(nis);
    const validModuleIds = new Set(listLearningModules().map((m) => m.id));
    res.json({
      found: Boolean(student),
      completedModules: resolveEffectiveCompletedModules(student, validModuleIds),
      moduleSubmissions: student?.moduleSubmissions ?? {},
      moduleDrafts: student?.moduleDrafts ?? {},
    });
  });

  app.post('/api/learning/draft', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NISN siswa dan ID modul wajib diisi.' });
      return;
    }
    const result = await saveStudentModuleDraftFast(nis, moduleId, code);
    res.json({
      ok: Boolean(result.student),
      savedAt: result.savedAt,
    });
  });

  app.post('/api/learning/complete', requireStudentAuth, (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
    const moduleTitle =
      typeof req.body?.moduleTitle === 'string' ? req.body.moduleTitle.trim() : moduleId;
    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NISN siswa dan ID modul wajib diisi.' });
      return;
    }
    const code = typeof req.body?.code === 'string' ? req.body.code : undefined;
    const output = typeof req.body?.output === 'string' ? req.body.output : undefined;
    const passedTests =
      typeof req.body?.passedTests === 'number' ? req.body.passedTests : undefined;
    const totalTests =
      typeof req.body?.totalTests === 'number' ? req.body.totalTests : undefined;

    const result = markStudentModuleCompleted(
      nis,
      moduleId,
      code !== undefined ? { code, output, passedTests, totalTests } : undefined,
    );
    if (result.student) {
      appendActivityLog({
        nis: result.student.nis,
        nama: result.student.nama,
        kelas: result.student.kelas,
        aktivitas: 'Selesai Modul Roadmap',
        tingkat: 'normal',
        detail: `Menyelesaikan modul belajar "${moduleTitle}" (${result.completedModules.length} modul selesai).`,
      });
    }
    res.json({ ok: true, completedModules: result.completedModules });
  });

  // --- Admin Roadmap Progress Monitoring & Control ---
  app.get('/api/admin/learning/progress', requireTeacherAuth, (_req, res) => {
    const students = listStudents();
    const modules = listLearningModules();
    const validModuleIds = new Set(modules.map((m) => m.id));
    const totalModules = modules.length;

    const progress = students.map((s) => {
      const completed = resolveEffectiveCompletedModules(s, validModuleIds);
      const completedCount = completed.length;
      const percent =
        totalModules > 0 ? Math.round((completedCount / totalModules) * 100) : 0;
      const lastId = completed[completed.length - 1];
      const lastCompletedTitle = lastId
        ? modules.find((m) => m.id === lastId)?.title ?? lastId
        : '-';
      return {
        nis: s.nis,
        nama: s.nama,
        kelas: s.kelas,
        bahasa: s.bahasa,
        completedModules: completed,
        completedCount,
        totalModules,
        progressPercent: percent,
        lastCompletedTitle,
        status: s.status,
        nilai: s.nilai,
        moduleGrades: s.moduleGrades ?? {},
        moduleSubmissions: s.moduleSubmissions ?? {},
      };
    });

    progress.sort((a, b) => b.progressPercent - a.progressPercent || a.nama.localeCompare(b.nama));

    res.json({
      ok: true,
      totalStudents: students.length,
      totalModules,
      progress,
    });
  });

  app.post('/api/admin/learning/module', requireTeacherAuth, (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
    const action = req.body?.action === 'unmark' ? 'unmark' : 'mark';
    const moduleTitle =
      typeof req.body?.moduleTitle === 'string' ? req.body.moduleTitle.trim() : moduleId;

    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NIS siswa dan ID modul wajib diisi.' });
      return;
    }

    let result;
    if (action === 'unmark') {
      result = unmarkStudentModuleCompleted(nis, moduleId);
      appendActivityLog({
        nis,
        nama: (result.student?.nama ?? 'Siswa'),
        kelas: (result.student?.kelas ?? '-'),
        aktivitas: 'Buka Kembali Modul Roadmap',
        tingkat: 'normal',
        detail: `Admin membuka kembali modul \"${moduleTitle}\" (${result.completedModules.length} modul selesai).`,
      });
    } else {
      result = markStudentModuleCompleted(nis, moduleId);
      appendActivityLog({
        nis,
        nama: (result.student?.nama ?? 'Siswa'),
        kelas: (result.student?.kelas ?? '-'),
        aktivitas: 'Tandai Selesai Modul Roadmap (Admin)',
        tingkat: 'normal',
        detail: `Admin menandai modul \"${moduleTitle}\" sebagai selesai (${result.completedModules.length} modul selesai).`,
      });
    }

    if (!result.student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, completedModules: result.completedModules, student: result.student });
  });

  app.post('/api/admin/learning/reset', requireTeacherAuth, (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    if (!nis) {
      res.status(400).json({ error: 'NIS siswa wajib diisi.' });
      return;
    }
    const result = resetStudentModules(nis);
    if (!result.student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    appendActivityLog({
      nis,
      nama: result.student.nama,
      kelas: result.student.kelas,
      aktivitas: 'Reset Progres Modul Roadmap (Admin)',
      tingkat: 'warning',
      detail: `Admin mereset seluruh progres modul roadmap untuk siswa ${result.student.nama} (${result.student.nis}).`,
    });
    res.json({ ok: true, completedModules: result.completedModules, student: result.student });
  });

  // --- Admin Roadmap Module Grade Endpoints ---

  app.get('/api/admin/learning/module-grade', requireTeacherAuth, (req, res) => {
    const nis = typeof req.query?.nis === 'string' ? req.query.nis.trim() : '';
    const moduleId = typeof req.query?.moduleId === 'string' ? req.query.moduleId.trim() : '';
    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NIS siswa dan ID modul wajib diisi.' });
      return;
    }
    const result = getStudentModuleGrade(nis, moduleId);
    if (!result.student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, grade: result.grade, moduleId, nis });
  });

  app.post('/api/admin/learning/module-grade', requireTeacherAuth, (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
    const grade =
      req.body?.grade === null || req.body?.grade === undefined || req.body?.grade === ''
        ? null
        : Number(req.body.grade);
    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NIS siswa dan ID modul wajib diisi.' });
      return;
    }
    if (grade !== null && (Number.isNaN(grade) || grade < 0 || grade > 100)) {
      res.status(400).json({ error: 'Nilai harus berupa angka antara 0 sampai 100.' });
      return;
    }
    const moduleTitle = typeof req.body?.moduleTitle === 'string' ? req.body.moduleTitle.trim() : moduleId;
    const result = setStudentModuleGrade(nis, moduleId, grade);
    if (!result.student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    appendActivityLog({
      nis,
      nama: result.student.nama,
      kelas: result.student.kelas,
      aktivitas: 'Nilai Modul Roadmap (Admin)',
      tingkat: 'normal',
      detail: grade === null
        ? `Admin menghapus nilai modul "${moduleTitle}" untuk siswa ${result.student.nama}.`
        : `Admin memberi nilai ${grade} pada modul "${moduleTitle}" untuk siswa ${result.student.nama}.`,
    });
    res.json({
      ok: true,
      grade: result.grade,
      moduleId,
      completedModules: result.student.completedModules ?? [],
      student: result.student,
    });
  });

  // --- Student Code Submissions (Kirim Jawaban & Periksa Guru) ---
  app.get('/api/submissions/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const nis = typeof req.query?.nis === 'string' ? req.query.nis.trim() : '';
    const currentSettings = getExamSettings();
    const defaultSubmissionTitle =
      currentSettings.defaultSubmissionTitle?.trim() || 'Praktik Python';
    const activeExamQuestion = currentSettings.activeExamQuestion ?? '';
    const requestedTitle =
      typeof req.query?.judul === 'string' && req.query.judul.trim()
        ? req.query.judul.trim()
        : defaultSubmissionTitle;
    if (!nis) {
      res.json({
        submitted: false,
        submission: null,
        defaultSubmissionTitle,
        activeExamQuestion,
      });
      return;
    }
    const existing = findSubmissionByNis(nis, requestedTitle);
    res.json({
      submitted: Boolean(existing),
      defaultSubmissionTitle,
      activeExamQuestion,
      submission: existing
        ? {
            id: existing.id,
            judul: existing.judul,
            submittedAt: existing.submittedAt,
          }
        : null,
    });
  });

  app.post('/api/submissions', requireStudentAuth, (req, res) => {
    const defaultTitle = getExamSettings().defaultSubmissionTitle?.trim() || 'Praktik Python';
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
    const kelas = typeof req.body?.kelas === 'string' ? req.body.kelas.trim() : '-';
    const judul = typeof req.body?.judul === 'string' && req.body.judul.trim()
      ? req.body.judul.trim()
      : defaultTitle;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const stdin = typeof req.body?.stdin === 'string' ? req.body.stdin : '';
    const output = typeof req.body?.output === 'string' ? req.body.output : '';
    const executionTimeMs =
      typeof req.body?.executionTimeMs === 'number' && req.body.executionTimeMs >= 0
        ? Math.round(req.body.executionTimeMs)
        : undefined;
    const rawStatus = req.body?.status;
    const status: 'Sukses' | 'Error' | 'Belum Dijalankan' =
      rawStatus === 'Sukses' || rawStatus === 'Error' ? rawStatus : 'Belum Dijalankan';
    const pelanggaran =
      typeof req.body?.pelanggaran === 'number' && req.body.pelanggaran >= 0
        ? Math.round(req.body.pelanggaran)
        : 0;

    if (!nis || !nama) {
      res.status(400).json({ error: 'Identitas siswa tidak lengkap.' });
      return;
    }
    if (!code.trim()) {
      res.status(400).json({ error: 'Kode program masih kosong. Tulis kode terlebih dahulu sebelum mengirim.' });
      return;
    }

    const existing = findSubmissionByNis(nis, judul);
    if (existing) {
      res.status(409).json({
        error: 'Anda sudah mengirimkan jawaban. Setiap siswa hanya dapat mengirim 1 kali.',
        alreadySubmitted: true,
        submission: {
          id: existing.id,
          judul: existing.judul,
          submittedAt: existing.submittedAt,
        },
      });
      return;
    }

    const saved = createSubmission({
      nis,
      nama,
      kelas,
      judul: judul || 'Praktik Python',
      code,
      stdin,
      output,
      executionTimeMs,
      status,
      pelanggaran,
    });

    appendActivityLog({
      nis: saved.nis,
      nama: saved.nama,
      kelas: saved.kelas,
      aktivitas: 'Kirim Jawaban Coding',
      tingkat: saved.status === 'Error' ? 'warning' : 'normal',
      detail: `Mengirim hasil pekerjaan "${saved.judul}" (Status: ${saved.status}, Pelanggaran: ${saved.pelanggaran}).`,
    });

    res.json({ ok: true, submission: saved });
  });

  app.patch('/api/admin/submissions/:id', requireTeacherAuth, (req, res) => {
    const id = req.params.id;
    let nilaiGuru: number | null = null;
    if (req.body?.nilaiGuru !== null && req.body?.nilaiGuru !== undefined && req.body?.nilaiGuru !== '') {
      const num = Number(req.body.nilaiGuru);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        res.status(400).json({ error: 'Nilai harus berupa angka antara 0 sampai 100.' });
        return;
      }
      nilaiGuru = Math.round(num);
    }
    const catatanGuru = typeof req.body?.catatanGuru === 'string' ? req.body.catatanGuru : undefined;
    const updated = gradeSubmission(id, nilaiGuru, catatanGuru);
    if (!updated) {
      res.status(404).json({ error: 'Kiriman jawaban tidak ditemukan.' });
      return;
    }
    res.json({
      ok: true,
      submission: updated,
      submissions: listSubmissions(),
      students: listStudents(),
    });
  });

  // --- AI-Assisted Grading Recommendation (Ulangan / Compiler, Ujian Terjadwal, Tugas Roadmap) ---
  app.post('/api/admin/submissions/:id/ai-grade', requireTeacherAuth, async (req, res) => {
    const submission = listSubmissions().find((s) => s.id === req.params.id);
    if (!submission) {
      res.status(404).json({ error: 'Kiriman jawaban tidak ditemukan.' });
      return;
    }

    const forceReanalyze = Boolean(req.body?.force);
    if (!forceReanalyze && submission.aiGrade) {
      res.json({ ok: true, recommendation: submission.aiGrade, cached: true });
      return;
    }

    const normalizedJudul = submission.judul.trim().toLowerCase();
    const examPkg = listExamPackages(false).find(
      (p) => p.title.trim().toLowerCase() === normalizedJudul,
    );
    const matchedMod = listLearningModules().find(
      (m) => m.title.trim().toLowerCase() === normalizedJudul,
    );
    const currentSettings = getExamSettings();
    const student = findStudentByNis(submission.nis);
    const detectedLang: Language =
      submission.code.includes('#include') || submission.code.includes('std::') || submission.code.includes('int main(')
        ? 'cpp'
        : student?.bahasa === 'cpp'
          ? 'cpp'
          : 'python';

    const deskripsiSoal = examPkg?.description
      ?? (matchedMod ? `${matchedMod.description}\nTugas: ${matchedMod.objective}` : undefined)
      ?? (currentSettings.activeExamQuestion || '');
    const instruksiSoal = examPkg?.instructions ?? matchedMod?.hints ?? [];
    const cleanOutput = submission.output.startsWith('Catatan sesi:') ? '' : submission.output;

    try {
      const recommendation = await generateAiGrade({
        kategoriTugas: examPkg ? 'ujian' : matchedMod ? 'roadmap' : 'ulangan',
        judul: submission.judul,
        bahasa: detectedLang,
        deskripsiSoal,
        instruksiSoal,
        materiSoal: matchedMod?.material,
        sampleInput: examPkg?.sampleInput ?? matchedMod?.sampleInput ?? '',
        sampleOutput: examPkg?.sampleOutput ?? '',
        testCases: examPkg?.testCases ?? matchedMod?.testCases ?? [],
        kodeSiswa: submission.code,
        outputSiswa: cleanOutput,
        statusEksekusi: submission.status,
        pelanggaran: submission.pelanggaran,
        kkm: currentSettings.kkm,
        apiKeyOverride: currentSettings.geminiApiKey,
      });

      saveSubmissionAiGrade(submission.id, recommendation);

      appendActivityLog({
        nis: submission.nis,
        nama: submission.nama,
        kelas: submission.kelas,
        aktivitas: 'Rekomendasi Nilai AI',
        tingkat: 'normal',
        detail: `AI merekomendasikan nilai ${recommendation.score} untuk kiriman "${submission.judul}" (${recommendation.model}). Menunggu keputusan guru.`,
      });

      res.json({ ok: true, recommendation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/admin/students/:nis/ai-grade', requireTeacherAuth, async (req, res) => {
    const student = findStudentByNis(req.params.nis);
    if (!student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    const code =
      typeof req.body?.code === 'string' && req.body.code.trim()
        ? req.body.code
        : student.kodeTerakhir ?? '';
    if (!code.trim()) {
      res.status(400).json({ error: 'Siswa belum memiliki jawaban kode ujian untuk dinilai.' });
      return;
    }

    const currentSettings = getExamSettings();
    const paketTitle = (student.paketUjian || currentSettings.defaultSubmissionTitle || 'Ujian Pemrograman').trim();
    const examPkg = listExamPackages(false).find(
      (p) => p.title.trim().toLowerCase() === paketTitle.toLowerCase(),
    );

    try {
      const recommendation = await generateAiGrade({
        kategoriTugas: 'ujian',
        judul: paketTitle,
        bahasa: student.bahasa || 'python',
        deskripsiSoal: examPkg?.description ?? currentSettings.activeExamQuestion ?? '',
        instruksiSoal: examPkg?.instructions ?? [],
        sampleInput: examPkg?.sampleInput ?? '',
        sampleOutput: examPkg?.sampleOutput ?? '',
        testCases: examPkg?.testCases ?? [],
        kodeSiswa: code,
        outputSiswa: '',
        statusEksekusi: student.status === 'Selesai' ? 'Sukses' : student.status,
        pelanggaran: student.pelanggaran,
        kkm: currentSettings.kkm,
        apiKeyOverride: currentSettings.geminiApiKey,
      });

      appendActivityLog({
        nis: student.nis,
        nama: student.nama,
        kelas: student.kelas,
        aktivitas: 'Rekomendasi Nilai AI (Ujian)',
        tingkat: 'normal',
        detail: `AI merekomendasikan nilai ${recommendation.score} untuk ujian "${paketTitle}" (${recommendation.model}).`,
      });

      res.json({ ok: true, recommendation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menganalisis jawaban ujian dengan AI.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/admin/learning/ai-grade', requireTeacherAuth, async (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const moduleId = typeof req.body?.moduleId === 'string' ? req.body.moduleId.trim() : '';
    if (!nis || !moduleId) {
      res.status(400).json({ error: 'NIS siswa dan ID modul wajib diisi.' });
      return;
    }
    const student = findStudentByNis(nis);
    if (!student) {
      res.status(404).json({ error: 'Siswa tidak ditemukan.' });
      return;
    }
    const mod = listLearningModules().find((m) => m.id === moduleId);
    if (!mod) {
      res.status(404).json({ error: 'Modul roadmap tidak ditemukan.' });
      return;
    }

    const savedSub = student.moduleSubmissions?.[moduleId];
    const code =
      typeof req.body?.code === 'string' && req.body.code.trim()
        ? req.body.code
        : savedSub?.code ?? '';
    if (!code.trim()) {
      res.status(400).json({
        error: 'Belum ada kode tugas roadmap tersimpan untuk modul ini. Minta siswa menyelesaikan uji modul atau tempel kode secara manual.',
      });
      return;
    }

    const currentSettings = getExamSettings();
    try {
      const recommendation = await generateAiGrade({
        kategoriTugas: 'roadmap',
        judul: mod.title,
        bahasa: 'python',
        deskripsiSoal: `${mod.description}\n\nTugas Latihan: ${mod.objective}`,
        instruksiSoal: mod.hints ?? [],
        materiSoal: mod.material,
        sampleInput: mod.sampleInput ?? '',
        sampleOutput: mod.testCases?.[0]?.expectedOutput ?? '',
        testCases: mod.testCases ?? [],
        kodeSiswa: code,
        outputSiswa: savedSub?.output ?? '',
        statusEksekusi:
          savedSub?.totalTests && savedSub.passedTests === savedSub.totalTests
            ? 'Sukses'
            : savedSub?.output
              ? 'Sukses'
              : 'Belum Dijalankan',
        pelanggaran: 0,
        kkm: currentSettings.kkm,
        apiKeyOverride: currentSettings.geminiApiKey,
      });

      appendActivityLog({
        nis: student.nis,
        nama: student.nama,
        kelas: student.kelas,
        aktivitas: 'Rekomendasi Nilai AI (Roadmap)',
        tingkat: 'normal',
        detail: `AI merekomendasikan nilai ${recommendation.score} untuk tugas roadmap "${mod.title}" (${recommendation.model}).`,
      });

      res.json({ ok: true, recommendation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menganalisis tugas roadmap dengan AI.';
      res.status(502).json({ error: message });
    }
  });

  app.delete('/api/admin/submissions/:id', requireTeacherAuth, (req, res) => {
    const deleted = deleteSubmission(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Kiriman jawaban tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, submissions: listSubmissions(), students: listStudents() });
  });

  app.post('/api/admin/submissions/bulk-delete', requireTeacherAuth, (req, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const removedCount = deleteSubmissionsBatch(ids);
    res.json({ ok: true, removedCount, submissions: listSubmissions(), students: listStudents() });
  });

  app.get('/api/admin/submissions/export', requireTeacherAuth, (_req, res) => {
    const csvBuf = buildSubmissionsCsv(listSubmissions());
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="hasil-codingan-siswa.csv"');
    res.send(csvBuf);
  });

  app.post('/api/admin/exams', requireTeacherAuth, (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const grade = typeof req.body?.grade === 'string' ? req.body.grade.trim() : 'Kelas X–XII';
    const durationMinutes =
      typeof req.body?.durationMinutes === 'number' && req.body.durationMinutes > 0
        ? Math.min(240, Math.round(req.body.durationMinutes))
        : 45;
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (!title || !description) {
      res.status(400).json({ error: 'Judul soal dan deskripsi wajib diisi.' });
      return;
    }

    const testCases = sanitizeTestCases(req.body?.testCases);
    if (testCases.length === 0) {
      res.status(400).json({ error: 'Tambahkan minimal satu kasus uji otomatis (test case).' });
      return;
    }

    const pkg: ExamPackage = {
      id: `exam-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      title: title.slice(0, 120),
      grade: grade.slice(0, 32),
      targetClasses: sanitizeStringArray(req.body?.targetClasses, 50, 60),
      targetStudents: sanitizeStringArray(req.body?.targetStudents, 500, 40),
      accessToken:
        typeof req.body?.accessToken === 'string'
          ? req.body.accessToken.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16)
          : '',
      durationMinutes,
      active: req.body?.active !== false,
      description: description.slice(0, 20000),
      instructions: sanitizeStringArray(req.body?.instructions, 100, 2000),
      sampleInput: typeof req.body?.sampleInput === 'string' ? req.body.sampleInput : '',
      sampleOutput: typeof req.body?.sampleOutput === 'string' ? req.body.sampleOutput : '',
      starterCode: {
        python:
          typeof req.body?.starterCode?.python === 'string' ? req.body.starterCode.python : '',
        cpp: typeof req.body?.starterCode?.cpp === 'string' ? req.body.starterCode.cpp : '',
      },
      testCases,
    };

    const saved = upsertExamPackage(pkg);
    if (saved.active && !getExamSettings().examModeEnabled) {
      updateExamSettings({ examModeEnabled: true });
    }
    appendActivityLog({
      nis: 'ADMIN',
      nama: 'Admin Sekolah',
      kelas: 'Sistem',
      aktivitas: 'Tambah Soal Ujian',
      tingkat: 'normal',
      detail: `Menambahkan paket ujian "${saved.title}" dengan ${saved.testCases.length} kasus uji.`,
    });
    res.json({
      ok: true,
      examPackage: saved,
      examPackages: listExamPackages(false),
      examSettings: getSanitizedExamSettings(),
    });
  });

  app.put('/api/admin/exams/:id', requireTeacherAuth, (req, res) => {
    const id = req.params.id;
    const existing = findExamPackageById(id);
    if (!existing) {
      res.status(404).json({ error: 'Paket soal ujian tidak ditemukan.' });
      return;
    }

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim()
        ? req.body.title.trim().slice(0, 120)
        : existing.title;
    const testCases =
      req.body?.testCases !== undefined ? sanitizeTestCases(req.body.testCases) : existing.testCases;
    if (testCases.length === 0) {
      res.status(400).json({ error: 'Paket ujian harus memiliki minimal satu kasus uji.' });
      return;
    }

    const updated: ExamPackage = {
      ...existing,
      title,
      grade:
        typeof req.body?.grade === 'string' && req.body.grade.trim()
          ? req.body.grade.trim().slice(0, 32)
          : existing.grade,
      targetClasses:
        req.body?.targetClasses !== undefined
          ? sanitizeStringArray(req.body.targetClasses, 50, 60)
          : existing.targetClasses ?? [],
      targetStudents:
        req.body?.targetStudents !== undefined
          ? sanitizeStringArray(req.body.targetStudents, 500, 40)
          : existing.targetStudents ?? [],
      accessToken:
        typeof req.body?.accessToken === 'string'
          ? req.body.accessToken.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16)
          : existing.accessToken ?? '',
      durationMinutes:
        typeof req.body?.durationMinutes === 'number' && req.body.durationMinutes > 0
          ? Math.min(240, Math.round(req.body.durationMinutes))
          : existing.durationMinutes,
      active: typeof req.body?.active === 'boolean' ? req.body.active : existing.active,
      description:
        typeof req.body?.description === 'string'
          ? req.body.description.trim().slice(0, 20000)
          : existing.description,
      instructions:
        req.body?.instructions !== undefined
          ? sanitizeStringArray(req.body.instructions, 100, 2000)
          : existing.instructions,
      sampleInput:
        typeof req.body?.sampleInput === 'string' ? req.body.sampleInput : existing.sampleInput,
      sampleOutput:
        typeof req.body?.sampleOutput === 'string' ? req.body.sampleOutput : existing.sampleOutput,
      starterCode: {
        python:
          typeof req.body?.starterCode?.python === 'string'
            ? req.body.starterCode.python
            : existing.starterCode.python,
        cpp:
          typeof req.body?.starterCode?.cpp === 'string'
            ? req.body.starterCode.cpp
            : existing.starterCode.cpp,
      },
      testCases,
    };

    const saved = upsertExamPackage(updated);
    if (updated.durationMinutes !== existing.durationMinutes) {
      adjustExamRemainingTimeForPackage({
        paketId: saved.id,
        oldTitle: existing.title,
        newTitle: saved.title,
        deltaSeconds: (updated.durationMinutes - existing.durationMinutes) * 60,
        maxDurationSeconds: updated.durationMinutes * 60,
      });
    }
    if (saved.active && !getExamSettings().examModeEnabled) {
      updateExamSettings({ examModeEnabled: true });
    }
    res.json({
      ok: true,
      examPackage: saved,
      examPackages: listExamPackages(false),
      examSettings: getSanitizedExamSettings(),
    });
  });

  app.delete('/api/admin/exams/:id', requireTeacherAuth, (req, res) => {
    const deleted = deleteExamPackage(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Paket soal ujian tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, examPackages: listExamPackages(false) });
  });

  app.post('/api/admin/modules', requireTeacherAuth, (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const objectiveRaw =
      typeof req.body?.objective === 'string' ? req.body.objective.trim() : '';
    const materialRaw =
      typeof req.body?.material === 'string' ? req.body.material.trim() : '';
    const descriptionRaw =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const description = descriptionRaw || objectiveRaw || materialRaw || title;
    if (!title) {
      res.status(400).json({ error: 'Judul modul wajib diisi.' });
      return;
    }

    const existingModules = listLearningModules();
    const maxOrder = existingModules.reduce((max, m) => Math.max(max, m.order ?? 0), 0);
    const parsedOrder =
      typeof req.body?.order === 'number' && Number.isFinite(req.body.order) && req.body.order > 0
        ? Math.round(req.body.order)
        : maxOrder + 1;

    const mod: LearningModule = {
      id: `mod-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      order: parsedOrder,
      title: title.slice(0, 120),
      grade:
        typeof req.body?.grade === 'string' && req.body.grade.trim()
          ? req.body.grade.trim().slice(0, 32)
          : 'Kelas X',
      topic:
        typeof req.body?.topic === 'string' && req.body.topic.trim()
          ? req.body.topic.trim().slice(0, 60)
          : 'Algoritma Dasar',
      duration:
        typeof req.body?.duration === 'string' && req.body.duration.trim()
          ? req.body.duration.trim().slice(0, 30)
          : '20 menit',
      description: description.slice(0, 20000),
      material:
        typeof req.body?.material === 'string' && req.body.material.trim()
          ? req.body.material.trim().slice(0, 100000)
          : undefined,
      objective:
        typeof req.body?.objective === 'string' && req.body.objective.trim()
          ? req.body.objective.trim().slice(0, 20000)
          : description.slice(0, 20000),
      hints: sanitizeStringArray(req.body?.hints, 100, 2000),
      sampleInput: typeof req.body?.sampleInput === 'string' ? req.body.sampleInput : '',
      starterCode: {
        python:
          typeof req.body?.starterCode?.python === 'string' ? req.body.starterCode.python : '',
        cpp: typeof req.body?.starterCode?.cpp === 'string' ? req.body.starterCode.cpp : '',
      },
      testCases: sanitizeTestCases(req.body?.testCases),
      unlockedClasses: sanitizeStringArray(req.body?.unlockedClasses, 50, 60),
      unlockedStudents: sanitizeStringArray(req.body?.unlockedStudents, 500, 40),
    };

    const saved = upsertLearningModule(mod);
    res.json({ ok: true, module: saved, learningModules: listLearningModules() });
  });

  app.put('/api/admin/modules/reorder', requireTeacherAuth, (req, res) => {
    const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'Daftar urutan modul wajib diisi.' });
      return;
    }
    const updated = reorderLearningModules(orderedIds);
    res.json({ ok: true, learningModules: updated });
  });

  app.put('/api/admin/modules/:id', requireTeacherAuth, (req, res) => {
    const id = req.params.id;
    const existing = listLearningModules().find((m) => m.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Modul pembelajaran tidak ditemukan.' });
      return;
    }

    const updated: LearningModule = {
      ...existing,
      order:
        typeof req.body?.order === 'number' && Number.isFinite(req.body.order) && req.body.order > 0
          ? Math.round(req.body.order)
          : existing.order ?? 999,
      title:
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 120)
          : existing.title,
      grade:
        typeof req.body?.grade === 'string' && req.body.grade.trim()
          ? req.body.grade.trim().slice(0, 32)
          : existing.grade,
      topic:
        typeof req.body?.topic === 'string' && req.body.topic.trim()
          ? req.body.topic.trim().slice(0, 60)
          : existing.topic,
      duration:
        typeof req.body?.duration === 'string' && req.body.duration.trim()
          ? req.body.duration.trim().slice(0, 30)
          : existing.duration,
      description:
        typeof req.body?.description === 'string'
          ? req.body.description.trim().slice(0, 20000)
          : existing.description,
      material:
        typeof req.body?.material === 'string'
          ? req.body.material.trim().slice(0, 100000)
          : existing.material,
      objective:
        typeof req.body?.objective === 'string'
          ? req.body.objective.trim().slice(0, 20000)
          : existing.objective,
      hints: req.body?.hints !== undefined ? sanitizeStringArray(req.body.hints, 100, 2000) : existing.hints,
      sampleInput:
        typeof req.body?.sampleInput === 'string' ? req.body.sampleInput : existing.sampleInput,
      starterCode: {
        python:
          typeof req.body?.starterCode?.python === 'string'
            ? req.body.starterCode.python
            : existing.starterCode.python,
        cpp:
          typeof req.body?.starterCode?.cpp === 'string'
            ? req.body.starterCode.cpp
            : existing.starterCode.cpp,
      },
      testCases:
        req.body?.testCases !== undefined ? sanitizeTestCases(req.body.testCases) : existing.testCases,
      unlockedClasses:
        req.body?.unlockedClasses !== undefined
          ? sanitizeStringArray(req.body.unlockedClasses, 50, 60)
          : existing.unlockedClasses ?? [],
      unlockedStudents:
        req.body?.unlockedStudents !== undefined
          ? sanitizeStringArray(req.body.unlockedStudents, 500, 40)
          : existing.unlockedStudents ?? [],
    };

    const saved = upsertLearningModule(updated);
    res.json({ ok: true, module: saved, learningModules: listLearningModules() });
  });

  app.delete('/api/admin/modules/:id', requireTeacherAuth, (req, res) => {
    const deleted = deleteLearningModule(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Modul pembelajaran tidak ditemukan.' });
      return;
    }
    res.json({ ok: true, learningModules: listLearningModules() });
  });

  app.put('/api/admin/settings', requireTeacherAuth, (req, res) => {
    const updated = updateExamSettings({
      schoolName: req.body?.schoolName,
      academicYear: req.body?.academicYear,
      kkm: typeof req.body?.kkm === 'number' ? req.body.kkm : Number(req.body?.kkm),
      defaultSubmissionTitle: req.body?.defaultSubmissionTitle,
      activeExamQuestion: req.body?.activeExamQuestion,
      examModeEnabled: req.body?.examModeEnabled,
      autoFullscreen: req.body?.autoFullscreen,
      strictTabSwitch: req.body?.strictTabSwitch,
      blockClipboard: req.body?.blockClipboard,
      blockClipboardInModules: req.body?.blockClipboardInModules,
      allowDebugInExam: req.body?.allowDebugInExam,
      showExamResultDirectly: req.body?.showExamResultDirectly,
      examAccessToken:
        typeof req.body?.examAccessToken === 'string' ? req.body.examAccessToken : undefined,
      geminiApiKey: typeof req.body?.geminiApiKey === 'string' ? req.body.geminiApiKey : undefined,
      clearGeminiApiKey: Boolean(req.body?.clearGeminiApiKey),
    });
    appendActivityLog({
      nis: 'ADMIN',
      nama: 'Admin Sekolah',
      kelas: 'Sistem',
      aktivitas: 'Perbarui Pengaturan Ujian',
      tingkat: 'normal',
      detail: `KKM diatur ke ${updated.kkm}, Anti Pindah Tab: ${updated.strictTabSwitch ? 'Aktif' : 'Nonaktif'}.`,
    });
    res.json({
      ok: true,
      examSettings: getSanitizedExamSettings(true),
      aiStatus: getAiConfigStatus(updated.geminiApiKey),
    });
  });

  app.post('/api/admin/students/:nis/reset-login', requireTeacherAuth, async (req, res) => {
    const existing = findStudentByNis(req.params.nis);
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    setStudentActiveSessionId(existing.nis, `reset-${crypto.randomBytes(6).toString('hex')}`);
    await removePresence(existing.nis);
    appendActivityLog({
      nis: existing.nis,
      nama: existing.nama,
      kelas: existing.kelas,
      aktivitas: 'Reset Login oleh Admin',
      tingkat: 'warning',
      detail: 'Admin mereset sesi login siswa sehingga siswa dapat login ulang di perangkat baru.',
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/students/:nis/force-finish', requireTeacherAuth, async (req, res) => {
    const existing = findStudentByNis(req.params.nis);
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    const paketUjian = existing.paketUjian || getExamSettings().defaultSubmissionTitle || 'Ujian Pemrograman';
    const code = (existing.kodeTerakhir ?? '').trim();
    updateStudentExamResult({
      nis: existing.nis,
      nama: existing.nama,
      kelas: existing.kelas,
      bahasa: existing.bahasa || 'python',
      nilai: existing.nilai,
      pelanggaran: existing.pelanggaran ?? 0,
      status: 'Selesai',
      paketUjian,
      paketUjianId: existing.paketUjianId,
      kodeTerakhir: code,
      sisaWaktuDetik: null,
    });
    if (!findSubmissionByNis(existing.nis, paketUjian)) {
      createSubmission({
        nis: existing.nis,
        nama: existing.nama,
        kelas: existing.kelas,
        judul: paketUjian,
        code: code || '# (Kode belum tersinkron sebelum sesi diakhiri oleh admin)',
        output: '',
        status: code ? 'Sukses' : 'Belum Dijalankan',
        pelanggaran: existing.pelanggaran ?? 0,
        nilaiGuru: existing.nilai,
      });
    }
    await removePresence(existing.nis);
    appendActivityLog({
      nis: existing.nis,
      nama: existing.nama,
      kelas: existing.kelas,
      aktivitas: 'Sesi Ujian Diselesaikan oleh Admin',
      tingkat: 'normal',
      detail: `Admin menarik kode terakhir siswa ke Hasil Ujian ("${paketUjian}") dan menandai ujian selesai.`,
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/students/:nis/kick-exam', requireTeacherAuth, async (req, res) => {
    const existing = findStudentByNis(req.params.nis);
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    resetStudentExamSession(existing.nis);
    setStudentActiveSessionId(existing.nis, `kicked-${crypto.randomBytes(6).toString('hex')}`);
    await removePresence(existing.nis);
    appendActivityLog({
      nis: existing.nis,
      nama: existing.nama,
      kelas: existing.kelas,
      aktivitas: 'Dikeluarkan dari Ujian oleh Admin',
      tingkat: 'warning',
      detail: 'Admin mengeluarkan siswa dari sesi ujian dan mereset status ujian siswa.',
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/students/reset-all', requireTeacherAuth, (_req, res) => {
    const count = resetAllStudentExamSessions();
    appendActivityLog({
      nis: 'ADMIN',
      nama: 'Admin Sekolah',
      kelas: 'Semua Kelas',
      aktivitas: 'Reset Massal Sesi Ujian',
      tingkat: 'warning',
      detail: `Mereset status ujian dan nilai untuk ${count} siswa untuk periode ujian baru.`,
    });
    res.json({ ok: true, resetCount: count, students: listStudents() });
  });

  app.get('/api/students', requireTeacherAuth, (_req, res) => {
    res.json({ students: listStudents() });
  });

  app.post('/api/students', requireTeacherAuth, (req, res) => {
    const nis = typeof req.body?.nis === 'string' ? req.body.nis.trim() : '';
    const nama = typeof req.body?.nama === 'string' ? req.body.nama.trim() : '';
    const kelas = typeof req.body?.kelas === 'string' ? req.body.kelas.trim() : '';
    const bahasa: Language = req.body?.bahasa === 'cpp' ? 'cpp' : 'python';

    if (!nis || !nama || !kelas) {
      res.status(400).json({ error: 'NIS, Nama Lengkap, dan Kelas wajib diisi.' });
      return;
    }

    const student = upsertStudent({ nis, nama, kelas, bahasa });
    res.json({ ok: true, student });
  });

  app.patch('/api/students/:nis', requireTeacherAuth, (req, res) => {
    const nis = req.params.nis;
    const existing = findStudentByNis(nis);
    if (!existing) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }

    let nilai: number | null | undefined = undefined;
    if (req.body?.nilai === null) {
      nilai = null;
    } else if (typeof req.body?.nilai === 'number' && !Number.isNaN(req.body.nilai)) {
      nilai = Math.max(0, Math.min(100, Math.round(req.body.nilai)));
    }

    const allowedStatuses: ExamStatus[] = [
      'Belum Ujian',
      'Sedang Ujian',
      'Selesai',
      'Dihentikan (Pelanggaran)',
    ];
    const status = allowedStatuses.includes(req.body?.status)
      ? (req.body.status as ExamStatus)
      : undefined;

    const pelanggaran =
      typeof req.body?.pelanggaran === 'number' && req.body.pelanggaran >= 0
        ? Math.round(req.body.pelanggaran)
        : undefined;

    const updated = upsertStudent({
      nis: existing.nis,
      nama: typeof req.body?.nama === 'string' ? req.body.nama : existing.nama,
      kelas: typeof req.body?.kelas === 'string' ? req.body.kelas : existing.kelas,
      bahasa: isLanguage(req.body?.bahasa) ? req.body.bahasa : existing.bahasa,
      nilai,
      status,
      pelanggaran,
    });

    if (existing.status === 'Dihentikan (Pelanggaran)' && status === 'Belum Ujian') {
      appendActivityLog({
        nis: updated.nis,
        nama: updated.nama,
        kelas: updated.kelas,
        aktivitas: 'Reset Sesi oleh Admin',
        tingkat: 'warning',
        detail: 'Admin membuka kembali akses ujian siswa setelah sesi sebelumnya dihentikan.',
      });
    }

    res.json({ ok: true, student: updated });
  });

  app.delete('/api/students/:nis', requireTeacherAuth, (req, res) => {
    const deleted = deleteStudentByNis(req.params.nis);
    if (!deleted) {
      res.status(404).json({ error: 'Data siswa tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/students/import', requireTeacherAuth, async (req, res) => {
    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName : 'siswa.csv';
    const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : '';

    if (!fileBase64) {
      res.status(400).json({ error: 'Berkas CSV atau Excel tidak ditemukan.' });
      return;
    }

    try {
      const buffer = Buffer.from(fileBase64, 'base64');
      if (buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Ukuran berkas melebihi batas maksimal 5 MB.' });
        return;
      }

      const rows = await parseStudentsFile(fileName, buffer);
      if (rows.length === 0) {
        res.status(400).json({
          error: 'Tidak ada baris siswa yang valid. Pastikan kolom NIS, Nama, dan Kelas terisi.',
        });
        return;
      }

      const summary = bulkUpsertStudents(rows);
      appendActivityLog({
        nis: 'ADMIN',
        nama: 'Admin Sekolah',
        kelas: 'Semua Kelas',
        aktivitas: 'Impor Massal Siswa',
        tingkat: 'normal',
        detail: `Mengunggah ${fileName}: ${summary.inserted} siswa baru ditambahkan, ${summary.updated} data diperbarui.`,
      });

      res.json({ ok: true, ...summary, students: listStudents() });
    } catch (err) {
      res.status(400).json({
        error:
          err instanceof Error
            ? `Gagal membaca berkas: ${err.message}`
            : 'Gagal memproses berkas CSV/Excel.',
      });
    }
  });

  app.get('/api/students/export', requireTeacherAuth, async (req, res) => {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    const students = listStudents();
    const modules = listLearningModules();

    if (format === 'xlsx') {
      const buf = await buildStudentsXlsx(students, modules);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="rekap-nilai-kodesma.xlsx"');
      res.send(buf);
      return;
    }

    const csvBuf = buildStudentsCsv(students, modules);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rekap-nilai-kodesma.csv"');
    res.send(csvBuf);
  });

  app.get('/api/students/template', requireTeacherAuth, async (req, res) => {
    const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
    if (format === 'xlsx') {
      const buf = await buildTemplateXlsx();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="template-siswa-kodesma.xlsx"');
      res.send(buf);
      return;
    }
    const csvBuf = buildTemplateCsv();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="template-siswa-kodesma.csv"');
    res.send(csvBuf);
  });

  app.get('/api/logs', requireTeacherAuth, (_req, res) => {
    res.json({ logs: listActivityLogs() });
  });

  app.delete('/api/logs', requireTeacherAuth, (_req, res) => {
    clearActivityLogs();
    res.json({ ok: true });
  });

  app.get('/api/logs/export', requireTeacherAuth, (_req, res) => {
    const csvBuf = buildLogsCsv(listActivityLogs());
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="log-aktivitas-kodesma.csv"');
    res.send(csvBuf);
  });

  return app;
}
