import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Lightbulb,
  Lock,
  Maximize2,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Terminal,
  Trophy,
  Unlock,
} from 'lucide-react';
import { LEARNING_MODULES } from '../data/curriculum';
import type {
  AuthSession,
  LearningModule,
  RunResult,
  TestCaseResult,
  UiPreviewPayload,
} from '../types';
import { playViolationAlertSound } from '../utils/alertSound';
import {
  startBrowserPythonInteractive,
  type BrowserPythonController,
  type BrowserUiOptions,
} from '../utils/browserPython';
import { isOutputMatching } from '../utils/outputMatch';
import { usePresenceHeartbeat } from '../utils/presence';
import { triggerCrossTabSyncNotice, useRealtimeSync } from '../utils/realtimeSync';
import CodeEditor from './CodeEditor';
import MaterialContent from './MaterialContent';
import UiPreviewPanel from './UiPreviewPanel';

interface StudentRoadmapViewProps {
  authSession: AuthSession;
  modules: LearningModule[];
  initialModuleId?: string;
  isFullscreen?: boolean;
  onRequestFullscreen?: () => Promise<boolean>;
  blockClipboardInModules?: boolean;
}

interface OutputSegment {
  id: number;
  kind: 'stdout' | 'stderr' | 'info';
  text: string;
}

async function runBrowserTestCases(
  source: string,
  testCases: LearningModule['testCases'],
): Promise<RunResult> {
  const results: TestCaseResult[] = [];
  let totalMs = 0;

  for (const tc of testCases) {
    const lines = tc.input ? tc.input.replace(/\r\n/g, '\n').split('\n') : [];
    let cursor = 0;
    let out = '';
    let err = '';
    const t0 = Date.now();

    const single = await new Promise<{ success: boolean; ms: number }>((resolve) => {
      let settled = false;
      let ctrl: BrowserPythonController | null = null;
      const finish = (value: { success: boolean; ms: number }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(value);
      };

      const timer = window.setTimeout(() => {
        err += '\nEksekusi melebihi batas waktu (4 detik).\n';
        try {
          ctrl?.stop();
        } catch {
          // Ignore stop error
        }
        finish({ success: false, ms: Date.now() - t0 });
      }, 4000);

      try {
        ctrl = startBrowserPythonInteractive(source, {
          onStdout: (txt) => {
            out += txt;
          },
          onStderr: (txt) => {
            err += txt;
          },
          onInputRequest: () => {
            if (cursor < lines.length) {
              const nextVal = lines[cursor++];
              queueMicrotask(() => {
                if (!settled) ctrl?.submitInput(nextVal);
              });
            } else {
              err += '\nEOFError: Program meminta input() melebihi data uji.\n';
              try {
                ctrl?.stop();
              } catch {
                // Ignore stop error
              }
              finish({ success: false, ms: Date.now() - t0 });
            }
          },
          onDone: (res) => {
            finish({ success: res.success && !res.stopped, ms: res.executionTimeMs });
          },
        });
      } catch (e) {
        err += `\n${e instanceof Error ? e.message : String(e)}\n`;
        finish({ success: false, ms: Date.now() - t0 });
      }
    });

    totalMs += single.ms;
    const passed = single.success && isOutputMatching(out, tc.expectedOutput);
    results.push({
      id: tc.id,
      label: tc.label,
      passed,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      actualOutput: out.trim() || (err ? err.trim() : '(tidak ada output)'),
      error: !single.success && err ? err.trim() : undefined,
    });
  }

  return {
    success: results.every((r) => r.passed),
    stdout: '',
    stderr: '',
    executionTimeMs: totalMs,
    exitCode: results.every((r) => r.passed) ? 0 : 1,
    testResults: results,
  };
}

export default function StudentRoadmapView({
  authSession,
  modules,
  initialModuleId,
  isFullscreen = false,
  onRequestFullscreen,
  blockClipboardInModules = true,
}: StudentRoadmapViewProps) {
  const studentNis = authSession.nis?.trim() || authSession.nama.trim();

  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [serverModuleCodes, setServerModuleCodes] = useState<Record<string, string>>({});
  const [serverModuleDrafts, setServerModuleDrafts] = useState<
    Record<string, { code: string; savedAt: string }>
  >({});

  const [activeModuleId, setActiveModuleId] = useState<string | null>(initialModuleId ?? null);
  const [lockedNotice, setLockedNotice] = useState<string | null>(null);

  // Active lesson workspace state
  const [code, setCode] = useState<string>('');
  const [mobileCompilerTab, setMobileCompilerTab] = useState<'coding' | 'output'>('coding');
  const [showHints, setShowHints] = useState<boolean>(false);
  const [runStatus, setRunStatus] = useState<
    'idle' | 'running' | 'waiting_input' | 'success' | 'error'
  >('idle');
  const [runDetail, setRunDetail] = useState<string>('');
  const [outputSegments, setOutputSegments] = useState<OutputSegment[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [uiPreview, setUiPreview] = useState<UiPreviewPayload | null>(null);
  const [isUiUpdating, setIsUiUpdating] = useState<boolean>(false);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState<boolean>(false);
  const [testRunResult, setTestRunResult] = useState<RunResult | null>(null);
  const [justUnlockedTitle, setJustUnlockedTitle] = useState<string | null>(null);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [moduleFocusWarning, setModuleFocusWarning] = useState<{
    label: string;
    detail: string;
    needsFullscreen: boolean;
  } | null>(null);
  const clipboardNoticeTimerRef = useRef<number | null>(null);
  const draftNoticeTimerRef = useRef<number | null>(null);
  const moduleArmedRef = useRef<boolean>(false);
  const intentionalExitRef = useRef<boolean>(false);
  const lastModuleWarningAtRef = useRef<number>(0);

  const handleModuleClipboardBlocked = useCallback(() => {
    setClipboardNotice('Copy-paste dan klik kanan dinonaktifkan oleh guru pada modul ini. Silakan ketik kode secara mandiri.');
    if (clipboardNoticeTimerRef.current !== null) {
      window.clearTimeout(clipboardNoticeTimerRef.current);
    }
    clipboardNoticeTimerRef.current = window.setTimeout(() => {
      setClipboardNotice(null);
      clipboardNoticeTimerRef.current = null;
    }, 3500);
  }, []);

  const sessionIdRef = useRef<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const browserRunnerRef = useRef<BrowserPythonController | null>(null);
  const useFallbackRef = useRef<boolean>(false);
  const uiSessionKeyRef = useRef<string>(`roadmap-ui-${Date.now()}`);
  const segSeqRef = useRef<number>(1);
  const runStartRef = useRef<number>(0);

  // Sync progress & saved module code directly from server (online-only, no localStorage)
  const syncProgressFromServer = useCallback(async () => {
    if (!studentNis) return;
    try {
      const resp = await fetch(`/api/learning/progress?nis=${encodeURIComponent(studentNis)}&_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (!resp.ok) return;
      const data = (await resp.json()) as {
        found?: boolean;
        completedModules?: string[];
        moduleSubmissions?: Record<string, { code?: string }>;
        moduleDrafts?: Record<string, { code?: string; savedAt?: string }>;
      };
      if (!Array.isArray(data.completedModules)) return;
      if (data.found === false) return;
      setCompletedIds(data.completedModules);
      if (data.moduleSubmissions && typeof data.moduleSubmissions === 'object') {
        const nextCodes: Record<string, string> = {};
        for (const [modId, sub] of Object.entries(data.moduleSubmissions)) {
          if (sub && typeof sub.code === 'string' && sub.code.trim()) {
            nextCodes[modId] = sub.code;
          }
        }
        setServerModuleCodes(nextCodes);
      }
      if (data.moduleDrafts && typeof data.moduleDrafts === 'object') {
        const nextDrafts: Record<string, { code: string; savedAt: string }> = {};
        for (const [modId, draft] of Object.entries(data.moduleDrafts)) {
          if (draft && typeof draft.code === 'string' && draft.code.trim()) {
            nextDrafts[modId] = {
              code: draft.code,
              savedAt: typeof draft.savedAt === 'string' ? draft.savedAt : new Date().toISOString(),
            };
          }
        }
        setServerModuleDrafts(nextDrafts);
      }
    } catch {
      // Keep current online state if temporarily offline
    }
  }, [studentNis]);

  useEffect(() => {
    void syncProgressFromServer();
  }, [syncProgressFromServer]);

  useRealtimeSync(
    ['students', 'config'],
    () => {
      void syncProgressFromServer();
    },
    Boolean(studentNis),
  );

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);

  const sortedModules = useMemo(() => [...modules].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)), [modules]);

  const studentKelasNormalized = (authSession.kelas ?? '').trim().toLowerCase();
  const studentNisNormalized = (authSession.nis ?? '').trim().toLowerCase();

  const moduleStates = useMemo(() => {
    let foundCurrent = false;
    return sortedModules.map((mod, idx) => {
      const completed = completedSet.has(mod.id);
      const prevCompleted = idx === 0 || completedSet.has(sortedModules[idx - 1]?.id);
      const unlockedByClass =
        studentKelasNormalized.length > 0 &&
        Array.isArray(mod.unlockedClasses) &&
        mod.unlockedClasses.some((c) => c.trim().toLowerCase() === studentKelasNormalized);
      const unlockedByStudent =
        studentNisNormalized.length > 0 &&
        Array.isArray(mod.unlockedStudents) &&
        mod.unlockedStudents.some((n) => n.trim().toLowerCase() === studentNisNormalized);
      const unlockedByAdmin = unlockedByClass || unlockedByStudent;
      const unlocked = completed || prevCompleted || unlockedByAdmin;
      const isCurrent = unlocked && !completed && !foundCurrent;
      if (isCurrent) {
        foundCurrent = true;
      }
      return {
        module: mod,
        index: idx,
        completed,
        unlocked,
        unlockedByAdmin,
        isCurrent,
      };
    });
  }, [sortedModules, completedSet, studentKelasNormalized, studentNisNormalized]);

  const completedCount = useMemo(
    () => moduleStates.filter((m) => m.completed).length,
    [moduleStates],
  );
  const progressPercent =
    modules.length > 0 ? Math.round((completedCount / modules.length) * 100) : 0;

  const currentNextModule = useMemo(
    () => moduleStates.find((m) => m.isCurrent)?.module ?? (sortedModules[0] ?? null),
    [moduleStates, sortedModules],
  );

  const activeEntry = useMemo(
    () => moduleStates.find((m) => m.module.id === activeModuleId) ?? null,
    [moduleStates, activeModuleId],
  );

  const appendSegment = useCallback((kind: OutputSegment['kind'], text: string) => {
    if (!text) return;
    const nextId = segSeqRef.current++;
    setOutputSegments((prev) => [...prev, { id: nextId, kind, text }]);
  }, []);

  // Live presence heartbeat untuk Monitor Siswa di halaman admin
  usePresenceHeartbeat(
    authSession.role === 'student' && studentNis
      ? {
          nis: studentNis,
          nama: authSession.nama,
          kelas: authSession.kelas ?? '-',
          view: activeEntry ? 'module' : 'roadmap',
          moduleId: activeEntry?.module.id ?? currentNextModule?.id,
          moduleTitle: activeEntry?.module.title ?? currentNextModule?.title,
          runStatus: activeEntry ? (isTesting ? 'running' : runStatus) : undefined,
          codeLines: activeEntry ? code.split('\n').length : undefined,
          codeSnippet: activeEntry ? code.slice(0, 6000) : undefined,
          completedCount,
          totalModules: modules.length,
        }
      : null,
    authSession.role === 'student',
  );

  const closeStream = useCallback(async (stopBackend = false) => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (browserRunnerRef.current) {
      browserRunnerRef.current.stop();
      browserRunnerRef.current = null;
    }
    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    if (stopBackend && activeId) {
      try {
        await fetch('/api/compile/interactive/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: activeId }),
        });
      } catch {
        // Ignore cleanup failure
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      void closeStream(true);
    };
  }, [closeStream]);

  const openModuleWorkspace = async (modId: string) => {
    const target = moduleStates.find((m) => m.module.id === modId);
    if (!target) return;
    if (!target.unlocked) {
      const prevTitle = target.index > 0 ? modules[target.index - 1]?.title : 'sebelumnya';
      setLockedNotice(
        `Materi "${target.module.title}" masih terkunci. Selesaikan tugas pada "${prevTitle}" terlebih dahulu.`,
      );
      return;
    }

    await closeStream(true);
    setLockedNotice(null);
    setJustUnlockedTitle(null);
    setShowHints(false);
    setMobileCompilerTab('coding');
    setOutputSegments([]);
    setUiPreview(null);
    setPendingPrompt(null);
    setRunStatus('idle');
    setTestRunResult(null);

    const savedDraft = serverModuleDrafts[modId]?.code || '';
    const savedCode = serverModuleCodes[modId] || '';
    setCode(savedDraft || savedCode || target.module.starterCode.python || '');
    setDraftSavedNotice(
      savedDraft ? 'Draf kode terakhir berhasil dipulihkan. Anda dapat melanjutkan pengerjaan.' : null,
    );
    setModuleFocusWarning(null);
    intentionalExitRef.current = false;
    setActiveModuleId(modId);
    if (!isFullscreen && onRequestFullscreen) {
      void onRequestFullscreen();
    }
  };

  const saveCurrentDraftToServer = useCallback(
    async (modId: string, sourceCode: string): Promise<boolean> => {
      if (!studentNis || !modId) return false;
      try {
        const resp = await fetch('/api/learning/draft', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authSession.token ? { Authorization: `Bearer ${authSession.token}` } : {}),
          },
          keepalive: true,
          body: JSON.stringify({
            nis: studentNis,
            moduleId: modId,
            code: sourceCode,
            authToken: authSession.token,
          }),
        });
        if (!resp.ok) return false;
        const data = (await resp.json().catch(() => ({}))) as { savedAt?: string };
        const savedAt = data.savedAt || new Date().toISOString();
        setServerModuleDrafts((prev) => ({
          ...prev,
          [modId]: { code: sourceCode, savedAt },
        }));
        return true;
      } catch {
        return false;
      }
    },
    [studentNis],
  );

  const handleSaveDraft = async (exitToRoadmap = false) => {
    if (!activeEntry || isSavingDraft) return;
    setIsSavingDraft(true);
    try {
      const ok = await saveCurrentDraftToServer(activeEntry.module.id, code);
      if (exitToRoadmap) {
        intentionalExitRef.current = true;
        setModuleFocusWarning(null);
        await closeStream(true);
        setActiveModuleId(null);
        return;
      }
      setDraftSavedNotice(
        ok
          ? 'Progres kode berhasil disimpan ke server. Anda dapat keluar dan melanjutkan lagi nanti.'
          : 'Gagal menyimpan progres ke server. Periksa koneksi internet Anda.',
      );
      if (draftNoticeTimerRef.current !== null) {
        window.clearTimeout(draftNoticeTimerRef.current);
      }
      draftNoticeTimerRef.current = window.setTimeout(() => {
        setDraftSavedNotice(null);
        draftNoticeTimerRef.current = null;
      }, 4500);
    } finally {
      setIsSavingDraft(false);
    }
  };

  // Peringatan saat siswa sedang mengerjakan modul tetapi keluar dari layar penuh atau berpindah tab
  useEffect(() => {
    if (!activeEntry || authSession.role !== 'student') {
      moduleArmedRef.current = false;
      setModuleFocusWarning(null);
      return;
    }

    const armTimer = window.setTimeout(() => {
      moduleArmedRef.current = true;
    }, 1000);

    const triggerModuleWarning = (
      label: string,
      detail: string,
      needsFullscreen: boolean,
    ) => {
      if (!moduleArmedRef.current || intentionalExitRef.current) return;
      const now = Date.now();
      if (now - lastModuleWarningAtRef.current < 800) return;
      lastModuleWarningAtRef.current = now;

      playViolationAlertSound();
      setModuleFocusWarning({ label, detail, needsFullscreen });

      void fetch('/api/exam/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          nis: studentNis,
          nama: authSession.nama,
          kelas: authSession.kelas ?? '-',
          aktivitas: `Peringatan Modul: ${label}`,
          tingkat: 'warning',
          detail: `${detail} (Modul: ${activeEntry.module.title})`,
        }),
      }).catch(() => {});
    };

    const handleVisibility = () => {
      if (document.hidden) {
        triggerModuleWarning(
          'Pindah Tab / Aplikasi',
          'Anda terdeteksi berpindah tab atau keluar dari jendela browser saat sedang mengerjakan modul.',
          false,
        );
      }
    };

    const isTouchOrMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0);

    const handleFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const inFs = Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
      if (!inFs) {
        // Di HP/tablet (Android/iPad), browser otomatis keluar dari fullscreen saat keyboard virtual muncul.
        // Jangan anggap itu sebagai pelanggaran keluar layar penuh agar siswa bisa mengetik dengan lancar.
        const activeTag = document.activeElement?.tagName;
        const isTyping =
          activeTag === 'TEXTAREA' ||
          activeTag === 'INPUT' ||
          Boolean((document.activeElement as HTMLElement | null)?.isContentEditable);
        if (isTouchOrMobile || isTyping) {
          return;
        }
        triggerModuleWarning(
          'Keluar dari Layar Penuh',
          'Anda keluar dari mode layar penuh saat sedang mengerjakan modul latihan.',
          true,
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);

    return () => {
      window.clearTimeout(armTimer);
      moduleArmedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
    };
  }, [activeEntry, authSession.role, authSession.nama, authSession.kelas, studentNis]);

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
  };

  const handleResetStarterCode = () => {
    if (!activeEntry) return;
    const starter = activeEntry.module.starterCode.python || '';
    handleCodeChange(starter);
    setTestRunResult(null);
    setJustUnlockedTitle(null);
  };

  const markModuleCompleted = useCallback(
    async (
      mod: LearningModule,
      submissionInfo?: {
        code: string;
        output?: string;
        passedTests?: number;
        totalTests?: number;
      },
    ) => {
      const modIdx = sortedModules.findIndex((m) => m.id === mod.id);
      const nextMod = modIdx >= 0 && modIdx + 1 < sortedModules.length ? sortedModules[modIdx + 1] : null;

      setCompletedIds((prev) => (prev.includes(mod.id) ? prev : [...prev, mod.id]));
      if (submissionInfo?.code) {
        setServerModuleCodes((prev) => ({ ...prev, [mod.id]: submissionInfo.code }));
      }

      if (nextMod) {
        setJustUnlockedTitle(nextMod.title);
      } else {
        setJustUnlockedTitle('SEMUA_SELESAI');
      }

      try {
        const resp = await fetch('/api/learning/complete', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authSession.token ? { Authorization: `Bearer ${authSession.token}` } : {}),
          },
          body: JSON.stringify({
            nis: studentNis,
            moduleId: mod.id,
            moduleTitle: mod.title,
            code: submissionInfo?.code,
            output: submissionInfo?.output,
            passedTests: submissionInfo?.passedTests,
            totalTests: submissionInfo?.totalTests,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { completedModules?: string[] };
          if (Array.isArray(data.completedModules)) {
            setCompletedIds(data.completedModules);
          }
        }
        triggerCrossTabSyncNotice();
      } catch {
        // Keep current completion state cleanly
      }
    },
    [sortedModules, studentNis],
  );

  const runInBrowser = useCallback(
    (source: string, uiOptions?: BrowserUiOptions) => {
      browserRunnerRef.current = startBrowserPythonInteractive(
        source,
        {
          onStatus: (msg) => setRunDetail(msg),
          onStdout: (txt) => appendSegment('stdout', txt),
          onStderr: (txt) => appendSegment('stderr', txt),
          onUiRender: (payload) => {
            setUiPreview(payload);
            setIsUiUpdating(false);
          },
          onInputRequest: (promptText) => {
            setPendingPrompt(promptText);
            setInputValue('');
            setRunStatus('waiting_input');
          },
          onDone: (res) => {
            browserRunnerRef.current = null;
            setRunDetail('');
            setIsUiUpdating(false);
            setPendingPrompt(null);
            setElapsedMs(res.executionTimeMs);
            if (res.stopped) {
              appendSegment('info', '\n[Program dihentikan]\n');
              setRunStatus('error');
            } else {
              setRunStatus(res.success ? 'success' : 'error');
            }
          },
        },
        uiOptions,
      );
    },
    [appendSegment],
  );

  const handleRunInteractive = async () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setMobileCompilerTab('output');
    await closeStream(true);
    setOutputSegments([]);
    setUiPreview(null);
    setIsUiUpdating(false);
    setTestRunResult(null);
    uiSessionKeyRef.current = `roadmap-ui-${Date.now()}`;
    setPendingPrompt(null);
    setInputValue('');
    setRunDetail('');

    if (!code.trim()) {
      appendSegment('stderr', 'Tulis kode Python terlebih dahulu sebelum menekan Jalankan.\n');
      setRunStatus('error');
      return;
    }

    runStartRef.current = Date.now();
    setElapsedMs(0);
    setRunStatus('running');

    if (useFallbackRef.current) {
      runInBrowser(code, { uiSessionKey: uiSessionKeyRef.current, resetUiSession: true });
      return;
    }

    try {
      const resp = await fetch('/api/compile/interactive/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, enabledLibraries: [], customLibraries: [] }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        fallbackBrowserPython?: boolean;
        sessionId?: string;
        error?: string;
      };
      if (resp.ok && data.fallbackBrowserPython) {
        useFallbackRef.current = true;
        runInBrowser(code, { uiSessionKey: uiSessionKeyRef.current, resetUiSession: true });
        return;
      }
      if (!resp.ok || !data.sessionId) {
        if (resp.status >= 500) {
          useFallbackRef.current = true;
          runInBrowser(code, { uiSessionKey: uiSessionKeyRef.current, resetUiSession: true });
          return;
        }
        appendSegment('stderr', data.error || 'Gagal menjalankan kode Python.\n');
        setRunStatus('error');
        return;
      }

      const sessionId = String(data.sessionId);
      sessionIdRef.current = sessionId;
      const es = new EventSource(`/api/compile/interactive/stream/${encodeURIComponent(sessionId)}`);
      eventSourceRef.current = es;

      es.addEventListener('stdout', (ev) => {
        try {
          const p = JSON.parse((ev as MessageEvent).data) as { text?: string };
          if (p.text) appendSegment('stdout', p.text);
        } catch {
          // Ignore malformed chunk
        }
      });
      es.addEventListener('stderr', (ev) => {
        try {
          const p = JSON.parse((ev as MessageEvent).data) as { text?: string };
          if (p.text) appendSegment('stderr', p.text);
        } catch {
          // Ignore malformed chunk
        }
      });
      es.addEventListener('ui', (ev) => {
        try {
          const p = JSON.parse((ev as MessageEvent).data) as UiPreviewPayload;
          if (p && Array.isArray(p.components)) {
            setUiPreview(p);
            setIsUiUpdating(false);
          }
        } catch {
          // Ignore malformed UI payload
        }
      });
      es.addEventListener('ui_ready', () => {
        setIsUiUpdating(false);
        setElapsedMs(Math.max(1, Date.now() - runStartRef.current));
        setRunStatus('success');
      });
      es.addEventListener('input', (ev) => {
        try {
          const p = JSON.parse((ev as MessageEvent).data) as { prompt?: string };
          setPendingPrompt(p.prompt ?? '');
          setInputValue('');
          setRunStatus('waiting_input');
        } catch {
          // Ignore malformed prompt
        }
      });
      es.addEventListener('done', (ev) => {
        try {
          const p = JSON.parse((ev as MessageEvent).data) as {
            success?: boolean;
            executionTimeMs?: number;
          };
          setElapsedMs(p.executionTimeMs ?? 0);
          setPendingPrompt(null);
          setIsUiUpdating(false);
          setRunStatus(p.success ? 'success' : 'error');
        } catch {
          setRunStatus('error');
        } finally {
          void closeStream(false);
        }
      });
      es.onerror = () => {
        setPendingPrompt(null);
        setIsUiUpdating(false);
        setRunStatus((prev) => (prev === 'running' || prev === 'waiting_input' ? 'error' : prev));
        void closeStream(false);
      };
    } catch {
      useFallbackRef.current = true;
      runInBrowser(code, { uiSessionKey: uiSessionKeyRef.current, resetUiSession: true });
    }
  };

  const handleStopRun = async () => {
    await closeStream(true);
    setPendingPrompt(null);
    setIsUiUpdating(false);
    appendSegment('info', '\n[Program dihentikan]\n');
    setRunStatus('error');
  };

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingPrompt === null) return;
    const val = inputValue;
    appendSegment('stdout', `${pendingPrompt}${val}\n`);
    setPendingPrompt(null);
    setInputValue('');
    setRunStatus('running');

    if (browserRunnerRef.current) {
      browserRunnerRef.current.submitInput(val);
      return;
    }

    const activeId = sessionIdRef.current;
    if (!activeId) return;
    try {
      await fetch('/api/compile/interactive/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeId, input: val }),
      });
    } catch {
      appendSegment('stderr', '\nKoneksi ke terminal terputus.\n');
      setRunStatus('error');
    }
  };

  const handleRequestSubmitTask = () => {
    if (!activeEntry || isTesting) return;
    if (!code.trim()) {
      setOutputSegments([
        {
          id: segSeqRef.current++,
          kind: 'stderr',
          text: 'Kode program masih kosong. Tulis kode terlebih dahulu sebelum mengumpulkan tugas.\n',
        },
      ]);
      setRunStatus('error');
      return;
    }
    setShowSubmitConfirm(true);
  };

  const handleVerifyAndComplete = async () => {
    if (!activeEntry) return;
    const mod = activeEntry.module;
    setShowSubmitConfirm(false);
    if (!code.trim()) {
      setOutputSegments([
        { id: segSeqRef.current++, kind: 'stderr', text: 'Kode program masih kosong.\n' },
      ]);
      setRunStatus('error');
      return;
    }

    await closeStream(true);
    setMobileCompilerTab('output');
    setIsTesting(true);
    setTestRunResult(null);
    setJustUnlockedTitle(null);

    const existingTerminalOutput = outputSegments.map((s) => s.text).join('').trim();

    try {
      const testCases = mod.testCases ?? [];
      let result: RunResult | null = null;

      try {
        const controller = new AbortController();
        const fetchTimer = window.setTimeout(() => controller.abort(), 8000);
        const resp = await fetch('/api/compile/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            language: 'python',
            code,
            stdin: mod.sampleInput || '',
            ...(testCases.length > 0 ? { testCases } : {}),
          }),
        }).finally(() => window.clearTimeout(fetchTimer));
        const raw = (await resp.json().catch(() => ({}))) as RunResult & {
          fallbackBrowserPython?: boolean;
        };
        if (raw.fallbackBrowserPython || !resp.ok) {
          result = await runBrowserTestCases(
            code,
            testCases.length > 0
              ? testCases
              : [
                  {
                    id: 'run',
                    label: 'Eksekusi Program',
                    input: mod.sampleInput || '',
                    expectedOutput: '',
                  },
                ],
          );
        } else {
          result = raw;
        }
      } catch {
        result = await runBrowserTestCases(
          code,
          testCases.length > 0
            ? testCases
            : [
                {
                  id: 'run',
                  label: 'Eksekusi Program',
                  input: mod.sampleInput || '',
                  expectedOutput: '',
                },
              ],
        );
      }

      if (result) {
        setTestRunResult(result);
      }

      const testResults = Array.isArray(result?.testResults) ? result.testResults : [];
      const passedTests = testResults.filter((t) => t.passed).length;
      const totalTests = testResults.length > 0 ? testResults.length : testCases.length;
      const outText =
        (testResults.length > 0
          ? testResults
              .map(
                (t) =>
                  `[${t.passed ? 'SELESAI' : 'CATATAN'}] ${t.label}: ${t.actualOutput || t.error || '(tanpa output)'}`,
              )
              .join('\n')
          : result?.stdout || result?.stderr || result?.compileError || existingTerminalOutput) ||
        '';

      await markModuleCompleted(mod, {
        code,
        output: outText,
        passedTests,
        totalTests,
      });
    } finally {
      setIsTesting(false);
    }
  };

  // ==================== VIEW 1: SEQUENTIAL ROADMAP OVERVIEW ====================
  if (!activeEntry) {
    return (
      <main className="min-h-[calc(100dvh-64px)] w-full bg-[#F8FAFC] px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl space-y-6">
          {/* Progress Header Banner */}
          <section className="overflow-hidden rounded-2xl border border-blue-200 bg-gradient-to-br from-[#0F2744] via-[#133B6B] to-[#0B66A8] p-6 text-white shadow-lg sm:p-7">
            <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold tracking-wider text-sky-200 uppercase backdrop-blur">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Roadmap Belajar Mandiri Python</span>
                </div>
                <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                  Halo, {authSession.nama}!
                </h1>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-sky-100/90">
                  Pelajari setiap materi Python secara berurutan dan selesaikan tugas kodenya untuk membuka kunci tahap berikutnya.
                </p>
              </div>

              <div className="shrink-0 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur md:min-w-[230px]">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-100">
                  <span>Progres Roadmap</span>
                  <span className="font-mono text-white">
                    {completedCount}/{modules.length} Materi
                  </span>
                </div>
                <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] text-sky-100/90">
                  <span>{progressPercent}% Selesai</span>
                  {currentNextModule && completedCount < modules.length ? (
                    <button
                      type="button"
                      onClick={() => openModuleWorkspace(currentNextModule.id)}
                      className="inline-flex items-center gap-1 font-bold text-emerald-300 hover:text-emerald-200"
                    >
                      <span>Lanjut Belajar</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  ) : (
                    modules.length > 0 && (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-300">
                        <Trophy className="h-3.5 w-3.5" />
                        <span>Tamat!</span>
                      </span>
                    )
                  )}
                </div>
              </div>
            </div>
          </section>

          {!isFullscreen && onRequestFullscreen && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
              <div className="flex items-center gap-2.5">
                <Maximize2 className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                <span>
                  <strong>Mode Layar Penuh disarankan</strong> selama belajar dan mengerjakan modul agar tetap fokus.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void onRequestFullscreen()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aktifkan Layar Penuh</span>
              </button>
            </div>
          )}

          {lockedNotice && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>{lockedNotice}</span>
            </div>
          )}

          {/* Vertical Sequential Roadmap Path */}
          <section aria-label="Daftar Materi Roadmap Python" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                Jalur Pembelajaran Berurutan ({modules.length} Tahap)
              </h2>
              <span className="text-xs text-slate-500">
                Selesaikan seluruh kasus uji pada tiap materi untuk membuka tahap berikutnya
              </span>
            </div>

            {modules.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                Belum ada materi belajar yang ditambahkan oleh pengajar/admin.
              </div>
            ) : (
              <div className="relative space-y-4">
                {moduleStates.map(({ module: mod, index, completed, unlocked, unlockedByAdmin, isCurrent }) => {
                  const prevTitle = index > 0 ? modules[index - 1]?.title : '';
                  return (
                    <div
                      key={mod.id}
                      className={`relative rounded-2xl border p-5 transition-all ${
                        completed
                          ? 'border-emerald-200 bg-white shadow-xs'
                          : isCurrent
                            ? 'border-blue-400 bg-white ring-2 ring-blue-500/15 shadow-md'
                            : 'border-slate-200 bg-slate-50/80 opacity-85'
                      }`}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-4">
                          {/* Step Node Badge */}
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${
                              completed
                                ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-300'
                                : isCurrent
                                  ? 'bg-blue-700 text-white shadow-sm'
                                  : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {completed ? (
                              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                            ) : unlocked ? (
                              <span>{index + 1}</span>
                            ) : (
                              <Lock className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                                {mod.grade}
                              </span>
                              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
                                {mod.topic}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {mod.duration}
                              </span>
                              {completed ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                  Selesai
                                </span>
                              ) : isCurrent ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                                  Materi Aktif
                                </span>
                              ) : unlockedByAdmin ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                                  Dibuka oleh Guru
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                  Terkunci
                                </span>
                              )}
                              {!completed && Boolean(serverModuleDrafts[mod.id]?.code) && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                                  <Save className="h-3 w-3" aria-hidden="true" />
                                  Draf Tersimpan
                                </span>
                              )}
                            </div>

                            <h3 className="mt-2 text-base font-bold text-slate-900">{mod.title}</h3>
                            <p className="mt-1 text-sm leading-relaxed text-slate-600">
                              {mod.description}
                            </p>

                            {!unlocked && prevTitle && (
                              <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                                <span>Selesaikan &ldquo;{prevTitle}&rdquo; untuk membuka materi ini.</span>
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 sm:pl-4">
                          {unlocked ? (
                            <button
                              type="button"
                              onClick={() => openModuleWorkspace(mod.id)}
                              className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-4 text-xs font-semibold whitespace-nowrap transition-colors sm:w-auto ${
                                completed
                                  ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'bg-blue-700 text-white shadow-sm hover:bg-blue-800'
                              }`}
                            >
                              {completed ? (
                                <>
                                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Pelajari Ulang</span>
                                </>
                              ) : (
                                <>
                                  <span>Mulai Belajar &amp; Kerjakan</span>
                                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </>
                              )}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openModuleWorkspace(mod.id)}
                              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-400 sm:w-auto"
                            >
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Terkunci</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    );
  }

  // ==================== VIEW 2: MODULE LESSON + TASK + COMPILER ====================
  const activeMod = activeEntry.module;
  const activeIdx = activeEntry.index;
  const nextModule =
    activeIdx + 1 < modules.length ? modules[activeIdx + 1] : null;
  const materialContent =
    activeMod.material?.trim() ||
    LEARNING_MODULES.find((m) => m.id === activeMod.id)?.material?.trim() ||
    activeMod.description;

  return (
    <div className="min-h-[calc(100dvh-64px)] w-full bg-[#F8FAFC] p-3 pb-[45vh] text-slate-900 sm:p-5 sm:pb-[45vh] lg:pb-5">
      <div className="mx-auto max-w-[1440px] space-y-4">
        {/* Top Module Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isSavingDraft}
              onClick={() => void handleSaveDraft(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSavingDraft ? 'Menyimpan...' : 'Simpan & Keluar'}</span>
            </button>
            <div>
              <p className="text-[11px] font-bold tracking-wider text-blue-700 uppercase">
                Materi {activeIdx + 1} dari {modules.length} · {activeMod.topic}
              </p>
              <h1 className="text-base font-bold text-slate-900 sm:text-lg">
                {activeMod.title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isFullscreen && onRequestFullscreen && (
              <button
                type="button"
                onClick={() => void onRequestFullscreen()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Layar Penuh</span>
              </button>
            )}
            {activeEntry.completed ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Materi Selesai</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sedang Dipelajari</span>
              </span>
            )}
          </div>
        </div>

        {/* Success / Unlock Celebration Banner */}
        {justUnlockedTitle && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 py-4 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Award className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-emerald-950">
                  {justUnlockedTitle === 'SEMUA_SELESAI'
                    ? 'Selamat! Semua Materi Roadmap Python Telah Diselesaikan!'
                    : `Hebat! Tugas Selesai & "${justUnlockedTitle}" Kini Terbuka!`}
                </h2>
                <p className="mt-0.5 text-xs text-emerald-800">
                  {justUnlockedTitle === 'SEMUA_SELESAI'
                    ? 'Anda telah menuntaskan seluruh jalur belajar mandiri Python.'
                    : 'Anda dapat melanjutkan langsung ke materi berikutnya atau tetap bereksperimen di editor.'}
                </p>
              </div>
            </div>
            {nextModule && (
              <button
                type="button"
                onClick={() => openModuleWorkspace(nextModule.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                <span>Lanjut ke Materi Berikutnya</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {/* Main 2-Column Workspace: Left (Material & Task) | Right (Editor & Tests) */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT: Lesson Material, Objective, Hints & Test Cases */}
          <aside className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-slate-500 uppercase">
                <BookOpen className="h-4 w-4 text-blue-700" aria-hidden="true" />
                <span>Materi Pembelajaran</span>
              </div>
              <div className="mt-3">
                <MaterialContent text={materialContent} />
              </div>

              <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                <p className="text-xs font-bold tracking-wider text-blue-900 uppercase">
                  Tugas yang Harus Diselesaikan
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-800">
                  {activeMod.objective}
                </p>
                {activeMod.sampleInput && (
                  <div className="mt-3 rounded-lg border border-blue-200/80 bg-white p-2.5 font-mono text-xs text-slate-700">
                    <span className="block text-[10px] font-bold text-slate-500 uppercase">
                      Contoh Input:
                    </span>
                    <pre className="mt-1 whitespace-pre-wrap">{activeMod.sampleInput}</pre>
                  </div>
                )}
              </div>

              {activeMod.hints.length > 0 && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70">
                  <button
                    type="button"
                    onClick={() => setShowHints((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100/70"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                      <span>Petunjuk Pengerjaan ({activeMod.hints.length})</span>
                    </span>
                    {showHints ? (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    )}
                  </button>
                  {showHints && (
                    <ul className="space-y-1.5 border-t border-slate-200 px-4 py-3 text-xs leading-relaxed text-slate-700 list-disc pl-8">
                      {activeMod.hints.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {activeMod.testCases.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                    Target Kasus Uji ({activeMod.testCases.length})
                  </p>
                  <div className="space-y-2">
                    {activeMod.testCases.map((tc) => (
                      <div
                        key={tc.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                      >
                        <p className="font-semibold text-slate-800">{tc.label}</p>
                        <div className="mt-1.5 grid grid-cols-2 gap-2 font-mono text-[11px]">
                          <div className="rounded bg-white p-2 border border-slate-200">
                            <span className="block text-[10px] font-sans font-semibold text-slate-400 uppercase">
                              Input
                            </span>
                            <pre className="mt-0.5 whitespace-pre-wrap text-slate-700">
                              {tc.input || '(kosong)'}
                            </pre>
                          </div>
                          <div className="rounded bg-white p-2 border border-slate-200">
                            <span className="block text-[10px] font-sans font-semibold text-slate-400 uppercase">
                              Output Harapan
                            </span>
                            <pre className="mt-0.5 whitespace-pre-wrap text-emerald-700">
                              {tc.expectedOutput}
                            </pre>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* RIGHT: Code Editor, Actions & Output/Verification */}
          <section className="flex flex-col gap-3 lg:col-span-7">
            {/* Mobile 2-Tab Switcher (Coding / Output) */}
            <div
              role="tablist"
              aria-label="Tampilan Coding atau Output"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] p-1 lg:hidden"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mobileCompilerTab === 'coding'}
                onClick={() => setMobileCompilerTab('coding')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileCompilerTab === 'coding'
                    ? 'bg-[#0EA5E9] text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Coding</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobileCompilerTab === 'output'}
                onClick={() => setMobileCompilerTab('output')}
                className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  mobileCompilerTab === 'output'
                    ? 'bg-[#0EA5E9] text-white shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Output</span>
                {runStatus === 'waiting_input' && (
                  <span className="h-2 w-2 animate-ping rounded-full bg-amber-300" />
                )}
                {runStatus === 'error' && <span className="h-2 w-2 rounded-full bg-rose-400" />}
                {runStatus === 'success' && <span className="h-2 w-2 rounded-full bg-emerald-400" />}
              </button>
            </div>

            <div
              className={`flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg ${
                mobileCompilerTab === 'coding' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {/* Editor Top Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-200">
                  <Code2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>latihan.py</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetStarterCode}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Template</span>
                  </button>

                  {runStatus === 'running' || runStatus === 'waiting_input' ? (
                    <button
                      type="button"
                      onClick={handleStopRun}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>Hentikan</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRunInteractive}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3.5 text-xs font-semibold text-white hover:bg-[#0284C7]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      <span>Jalankan</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={handleRequestSubmitTask}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isTesting ? 'Mengumpulkan Tugas...' : 'Kumpulkan Tugas'}</span>
                  </button>
                </div>
              </div>

              {draftSavedNotice && (
                <div className="flex items-center gap-2 border-b border-emerald-500/30 bg-emerald-950/60 px-4 py-2 text-xs font-medium text-emerald-200">
                  <Save className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{draftSavedNotice}</span>
                </div>
              )}

              {clipboardNotice && (
                <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-950/60 px-4 py-2 text-xs font-medium text-amber-200">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                  <span>{clipboardNotice}</span>
                </div>
              )}

              <div className="h-[46dvh] min-h-[240px] max-h-[380px] lg:h-[380px]">
                <CodeEditor
                  code={code}
                  language="python"
                  diagnostics={[]}
                  breakpoints={[]}
                  activeDebugLine={null}
                  editorTheme="dark"
                  blockClipboard={blockClipboardInModules}
                  onClipboardViolation={handleModuleClipboardBlocked}
                  onChange={handleCodeChange}
                  onToggleBreakpoint={() => {}}
                />
              </div>
            </div>

            {/* Interactive Terminal / Test Results Output */}
            <div
              className={`overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg ${
                mobileCompilerTab === 'output' ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Terminal className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>Terminal Output &amp; Hasil Pengujian</span>
                </div>
                {elapsedMs > 0 && (
                  <span className="font-mono text-[11px] text-slate-400">{elapsedMs} ms</span>
                )}
              </div>

              <div
                style={{ touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}
                className="min-h-[240px] max-h-[60dvh] lg:max-h-[380px] overflow-y-auto overscroll-y-auto p-4 pb-36 lg:pb-4 font-mono text-xs leading-relaxed"
              >
                {testRunResult && (
                  <div className="mb-4 space-y-2.5">
                    {testRunResult.compileError && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-rose-300 whitespace-pre-wrap">
                        {testRunResult.compileError}
                      </div>
                    )}
                    {testRunResult.stderr && (
                      <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-rose-300 whitespace-pre-wrap">
                        {testRunResult.stderr}
                      </div>
                    )}
                    {Array.isArray(testRunResult.testResults) &&
                      testRunResult.testResults.map((tr) => (
                        <div
                          key={tr.id}
                          className={`rounded-xl border p-3 ${
                            tr.passed
                              ? 'border-emerald-500/40 bg-emerald-950/30'
                              : 'border-rose-500/40 bg-rose-950/30'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-sans text-xs font-bold text-white">
                              {tr.label}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 font-sans text-[10px] font-bold ${
                                tr.passed
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-rose-500/20 text-rose-300'
                              }`}
                            >
                              {tr.passed ? 'SELESAI' : 'GAGAL'}
                            </span>
                          </div>
                          {!tr.passed && (
                            <div className="mt-2 grid grid-cols-1 gap-2 text-[11px] sm:grid-cols-2">
                              <div className="rounded bg-black/30 p-2">
                                <span className="block text-slate-400">Output Harapan:</span>
                                <pre className="mt-0.5 whitespace-pre-wrap text-emerald-300">
                                  {tr.expectedOutput}
                                </pre>
                              </div>
                              <div className="rounded bg-black/30 p-2">
                                <span className="block text-slate-400">Output Program Anda:</span>
                                <pre className="mt-0.5 whitespace-pre-wrap text-rose-300">
                                  {tr.actualOutput}
                                </pre>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                )}

                {uiPreview && (
                  <div className="mb-3">
                    <UiPreviewPanel
                      payload={uiPreview}
                      isUpdating={isUiUpdating}
                      onStreamlitAction={() => {}}
                      onGradioAction={() => {}}
                    />
                  </div>
                )}

                {outputSegments.length > 0 && (
                  <div className="whitespace-pre-wrap">
                    {outputSegments.map((seg) => (
                      <span
                        key={seg.id}
                        className={
                          seg.kind === 'stderr'
                            ? 'text-rose-400'
                            : seg.kind === 'info'
                              ? 'text-slate-400'
                              : 'text-slate-100'
                        }
                      >
                        {seg.text}
                      </span>
                    ))}
                  </div>
                )}

                {pendingPrompt !== null && (
                  <form
                    onSubmit={handleSubmitPrompt}
                    className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5"
                  >
                    {pendingPrompt && <span className="text-amber-300">{pendingPrompt}</span>}
                    <input
                      type="text"
                      autoFocus
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      placeholder="Ketik input lalu tekan Enter..."
                      className="min-w-[180px] flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded bg-sky-600 px-3 py-1 font-sans text-[11px] font-semibold text-white hover:bg-sky-700"
                    >
                      Kirim
                    </button>
                  </form>
                )}

                {!testRunResult &&
                  outputSegments.length === 0 &&
                  !uiPreview &&
                  pendingPrompt === null && (
                    <div className="flex items-center gap-2 text-slate-400">
                      <AlertCircle className="h-4 w-4 text-slate-500" aria-hidden="true" />
                      <span>
                        {runDetail ||
                          'Tekan "Jalankan" untuk mencoba kode, atau "Kumpulkan Tugas" untuk mengirim jawaban ke pengajar & membuka materi berikutnya.'}
                      </span>
                    </div>
                  )}
              </div>
            </div>

            {/* Bottom Compiler Action Bar: Simpan & Simpan & Keluar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
              <p className="text-xs text-slate-600">
                Ingin melanjutkan tugas di lain waktu? Simpan progres agar kode tidak hilang.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingDraft}
                  onClick={() => void handleSaveDraft(false)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-4 text-xs font-semibold text-indigo-800 transition-colors hover:bg-indigo-100 disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSavingDraft ? 'Menyimpan...' : 'Simpan'}</span>
                </button>
                <button
                  type="button"
                  disabled={isSavingDraft}
                  onClick={() => void handleSaveDraft(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-slate-800 disabled:opacity-60"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSavingDraft ? 'Menyimpan...' : 'Simpan & Keluar'}</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Modal Peringatan Keluar Layar Penuh / Pindah Tab saat Mengerjakan Modul */}
      {moduleFocusWarning && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="roadmap-focus-warning-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="roadmap-focus-warning-title"
                  className="text-base font-bold text-slate-900"
                >
                  Peringatan: {moduleFocusWarning.label}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {moduleFocusWarning.detail}
                </p>
                <p className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Tetap berada dalam mode layar penuh selama mengerjakan modul. Jika ingin berhenti
                  sejenak dan melanjutkan di lain waktu, gunakan tombol{' '}
                  <strong>Simpan &amp; Keluar</strong> agar kode Anda tidak hilang.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingDraft}
                onClick={() => void handleSaveDraft(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSavingDraft ? 'Menyimpan...' : 'Simpan & Keluar'}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (onRequestFullscreen && (!isFullscreen || moduleFocusWarning.needsFullscreen)) {
                    await onRequestFullscreen();
                  }
                  setModuleFocusWarning(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kembali ke Layar Penuh &amp; Lanjut</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Alert Konfirmasi Kumpulkan Tugas */}
      {showSubmitConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="roadmap-submit-confirm-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="roadmap-submit-confirm-title"
                  className="text-base font-bold text-slate-900"
                >
                  Konfirmasi Kumpulkan Tugas
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Apakah Anda yakin ingin mengumpulkan jawaban tugas untuk modul{' '}
                  <strong className="text-slate-900">{activeMod.title}</strong> ke pengajar?
                </p>
                <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  Pastikan Anda sudah mencoba menjalankan kode dengan tombol <strong>Jalankan</strong> terlebih dahulu. Setelah dikumpulkan, jawaban akan tersimpan di halaman admin dan modul berikutnya akan terbuka.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isTesting}
                onClick={() => setShowSubmitConfirm(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isTesting}
                onClick={() => void handleVerifyAndComplete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isTesting ? 'Mengumpulkan...' : 'Ya, Kumpulkan Tugas'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
