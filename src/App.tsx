import { useCallback, useEffect, useRef, useState } from 'react';
import AdminDashboard from './components/AdminDashboard';
import ExamSessionView from './components/ExamSessionView';
import LoginView from './components/LoginView';
import PythonCompilerView from './components/PythonCompilerView';
import StudentLockOverlay from './components/StudentLockOverlay';
import StudentRoadmapView from './components/StudentRoadmapView';
import TopNav from './components/TopNav';
import WelcomeView from './components/WelcomeView';
import { EXAM_PACKAGES, LEARNING_MODULES } from './data/curriculum';
import { playViolationAlertSound, primeViolationAudio } from './utils/alertSound';
import { sendPresenceLeave } from './utils/presence';
import { useRealtimeSync } from './utils/realtimeSync';
import type {
  AppView,
  AuthSession,
  ExamPackage,
  ExamSettings,
  LearningModule,
} from './types';

const ADMIN_SESSION_STORAGE_KEY = 'kangkoding_admin_session';
const STUDENT_SESSION_STORAGE_KEY = 'kangkoding_student_session';

function checkFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenEnabled?: boolean };
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  return Boolean(
    (document.fullscreenEnabled || doc.webkitFullscreenEnabled) &&
      (el.requestFullscreen || el.webkitRequestFullscreen),
  );
}

function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return document.fullscreenElement || doc.webkitFullscreenElement || null;
}

function readStoredAuthSession(): AuthSession | null {
  try {
    const adminRaw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (adminRaw) {
      const parsed = JSON.parse(adminRaw) as AuthSession;
      if (parsed && parsed.role === 'admin' && typeof parsed.token === 'string' && parsed.token) {
        return parsed;
      }
    }
    const studentRaw = window.sessionStorage.getItem(STUDENT_SESSION_STORAGE_KEY);
    if (studentRaw) {
      const parsed = JSON.parse(studentRaw) as AuthSession;
      if (parsed && parsed.role === 'student' && typeof parsed.nama === 'string' && parsed.nama) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeStoredAuthSession(session: AuthSession | null): void {
  try {
    if (session && session.role === 'admin' && session.token) {
      window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, JSON.stringify(session));
      window.sessionStorage.removeItem(STUDENT_SESSION_STORAGE_KEY);
    } else if (session && session.role === 'student' && session.nama) {
      window.sessionStorage.setItem(STUDENT_SESSION_STORAGE_KEY, JSON.stringify(session));
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } else {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(STUDENT_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  // Persist active tab login session in sessionStorage only (no localStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => readStoredAuthSession());
  const [activeView, setActiveView] = useState<AppView>(() =>
    readStoredAuthSession()?.role === 'admin' ? 'admin' : 'welcome',
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [fullscreenSupported] = useState<boolean>(() => checkFullscreenSupported());
  const [examActive, setExamActive] = useState<boolean>(false);

  // Student fullscreen + anti-tab-switch lock state
  const [studentLockReason, setStudentLockReason] = useState<string | null>(null);
  const [studentViolations, setStudentViolations] = useState<number>(0);
  const [studentResetKey, setStudentResetKey] = useState<number>(0);
  const [showTeacherUnlockModal, setShowTeacherUnlockModal] = useState<boolean>(false);

  const studentArmedRef = useRef<boolean>(false);
  const studentLockedOverlayRef = useRef<boolean>(false);
  const wasFullscreenRef = useRef<boolean>(false);
  const armTimerRef = useRef<number | null>(null);

  // Live server-managed curriculum, exam packages & security settings
  const [learningModules, setLearningModules] = useState<LearningModule[]>(LEARNING_MODULES);
  const [examPackages, setExamPackages] = useState<ExamPackage[]>(EXAM_PACKAGES);
  const [examSettings, setExamSettings] = useState<ExamSettings>({
    schoolName: 'SMA Negeri 1 Nusantara',
    academicYear: '2026/2027 · Semester Ganjil',
    kkm: 75,
    defaultSubmissionTitle: 'Praktik Python',
    activeExamQuestion: '',
    examModeEnabled: false,
    autoFullscreen: true,
    strictTabSwitch: true,
    blockClipboard: true,
    blockClipboardInModules: true,
    allowDebugInExam: true,
  });

  // Optional pre-selected learning module
  const [learnModuleId, setLearnModuleId] = useState<string | undefined>(undefined);

  // Admin auth token restored across refreshes from sessionStorage when valid
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    const stored = readStoredAuthSession();
    return stored?.role === 'admin' ? stored.token : null;
  });

  const refreshPublicConfig = useCallback(async () => {
    try {
      const resp = await fetch(`/api/public/config?_t=${Date.now()}`, { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (Array.isArray(data.learningModules) && data.learningModules.length > 0) {
        setLearningModules(data.learningModules);
      }
      if (Array.isArray(data.examPackages)) {
        setExamPackages(data.examPackages);
      }
      if (data.examSettings) {
        setExamSettings(data.examSettings);
      }
    } catch {
      // Keep local fallback curriculum if server fetch temporarily fails
    }
  }, []);

  useEffect(() => {
    refreshPublicConfig();
  }, [refreshPublicConfig]);

  useRealtimeSync(['config'], () => {
    void refreshPublicConfig();
  });

  // Cegah login ganda siswa (1 akun = 1 perangkat aktif): cek saat ada perubahan daftar siswa
  const [sessionReplacedMsg, setSessionReplacedMsg] = useState<string | null>(null);
  useRealtimeSync(
    ['students'],
    () => {
      if (authSession?.role !== 'student' || !authSession.token) return;
      void fetch(`/api/auth/session-check?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${authSession.token}` },
      })
        .then(async (resp) => {
          if (resp.status === 401) {
            const data = (await resp.json().catch(() => ({}))) as { code?: string; error?: string };
            if (data.code === 'SESSION_REPLACED') {
              writeStoredAuthSession(null);
              setAuthSession(null);
              setStudentLockReason(null);
              setSessionReplacedMsg(
                data.error ||
                  'Akun Anda baru saja login di perangkat lain. Sesi di perangkat ini otomatis dihentikan.',
              );
              void exitFullscreen();
            }
          }
        })
        .catch(() => {});
    },
    authSession?.role === 'student',
  );

  const requestFullscreen = useCallback(async (): Promise<boolean> => {
    primeViolationAudio();
    if (!fullscreenSupported) {
      return false;
    }
    try {
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!getFullscreenElement()) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        }
        wasFullscreenRef.current = Boolean(getFullscreenElement());
        setIsFullscreen(wasFullscreenRef.current);
        return wasFullscreenRef.current;
      }
      wasFullscreenRef.current = true;
      return true;
    } catch {
      // Browser may block automatic fullscreen before first user gesture
      return false;
    }
  }, [fullscreenSupported]);

  const exitFullscreen = useCallback(async () => {
    wasFullscreenRef.current = false;
    try {
      const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
      if (getFullscreenElement()) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }, []);

  // Track real browser fullscreen state
  useEffect(() => {
    const syncFullscreen = () => {
      const active = Boolean(getFullscreenElement());
      if (active) {
        wasFullscreenRef.current = true;
      }
      setIsFullscreen(active);
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const isStudentExamMode = (() => {
    if (authSession?.role !== 'student') return false;
    const studentKelas = (authSession.kelas ?? '').trim().toLowerCase();
    const studentNis = (authSession.nis ?? '').trim().toLowerCase();
    const activeExams = examPackages.filter((p) => p.active !== false);
    if (activeExams.length === 0) return false;
    return activeExams.some((p) => {
      const targetStudents = Array.isArray(p.targetStudents)
        ? p.targetStudents.map((n) => n.trim().toLowerCase()).filter(Boolean)
        : [];
      if (targetStudents.length > 0) {
        return studentNis.length > 0 && targetStudents.includes(studentNis);
      }
      const targets = Array.isArray(p.targetClasses)
        ? p.targetClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
        : [];
      if (targets.length === 0) return true; // Semua Kelas
      return studentKelas.length > 0 && targets.includes(studentKelas);
    });
  })();
  const studentLocked = authSession?.role === 'student' && isStudentExamMode;

  const armStudentProtection = useCallback(() => {
    studentArmedRef.current = false;
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
    }
    armTimerRef.current = window.setTimeout(() => {
      studentArmedRef.current = true;
    }, 1600);
  }, []);

  const logStudentViolation = useCallback(
    async (
      session: AuthSession,
      aktivitas: string,
      tingkat: 'warning' | 'critical',
      detail: string,
    ) => {
      try {
        await fetch('/api/exam/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nis: session.nis ?? 'SISWA',
            nama: session.nama,
            kelas: session.kelas ?? '-',
            aktivitas,
            tingkat,
            detail,
          }),
        });
      } catch {
        // Ignore network errors while recording violation
      }
    },
    [],
  );

  // Enforce fullscreen, prevent tab switching / window blur / accidental exit for students
  useEffect(() => {
    studentLockedOverlayRef.current =
      (fullscreenSupported && !isFullscreen) || studentLockReason !== null;
  }, [fullscreenSupported, isFullscreen, studentLockReason]);

  useEffect(() => {
    if (!authSession || authSession.role !== 'student' || !isStudentExamMode) {
      studentArmedRef.current = false;
      setStudentLockReason(null);
      return;
    }

    armStudentProtection();
    if (getFullscreenElement()) {
      wasFullscreenRef.current = true;
    }

    let lastEscViolationAt = 0;

    const recordViolation = (
      aktivitas: string,
      reason: string,
      tingkat: 'warning' | 'critical' = 'critical',
    ) => {
      playViolationAlertSound();
      setStudentViolations((prev) => prev + 1);
      setStudentLockReason((prev) => prev ?? reason);
      logStudentViolation(authSession, aktivitas, tingkat, reason);
    };

    const triggerLock = (aktivitas: string, reason: string) => {
      if (!studentArmedRef.current) return;
      studentLockedOverlayRef.current = true;
      recordViolation(aktivitas, reason, 'critical');
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        triggerLock(
          'Pindah Tab Browser',
          'Terdeteksi perpindahan tab atau jendela diminimalkan saat sesi atau jendela konfirmasi berlangsung.',
        );
      }
    };

    const isTouchOrMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0);

    const handleFullscreenChange = () => {
      if (!fullscreenSupported) return;
      if (getFullscreenElement()) {
        wasFullscreenRef.current = true;
        return;
      }
      if (!wasFullscreenRef.current) {
        return;
      }
      const activeTag = document.activeElement?.tagName;
      const isTyping =
        activeTag === 'TEXTAREA' ||
        activeTag === 'INPUT' ||
        Boolean((document.activeElement as HTMLElement | null)?.isContentEditable);
      if (isTouchOrMobile && isTyping) {
        wasFullscreenRef.current = false;
        return;
      }
      wasFullscreenRef.current = false;

      const justCountedEsc = Date.now() - lastEscViolationAt <= 600;
      lastEscViolationAt = Date.now();
      studentLockedOverlayRef.current = true;
      const reason =
        'Anda keluar dari mode layar penuh (ESC). Aktifkan kembali layar penuh untuk melanjutkan.';
      if (justCountedEsc) {
        setStudentLockReason((prev) => prev ?? reason);
        return;
      }
      recordViolation('Keluar Layar Penuh (ESC)', reason, 'critical');
    };

    const isUnlockPasswordTarget = (target: EventTarget | null): boolean => {
      if (target instanceof HTMLElement && target.id === 'student-unlock-pass') {
        return true;
      }
      return (
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement &&
        document.activeElement.id === 'student-unlock-pass'
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      primeViolationAudio();
      if (e.key === 'Escape') {
        e.preventDefault();
        if (Date.now() - lastEscViolationAt > 600) {
          lastEscViolationAt = Date.now();
          wasFullscreenRef.current = false;
          studentLockedOverlayRef.current = true;
          recordViolation(
            'Menekan Tombol ESC',
            'Terdeteksi penekanan tombol ESC untuk keluar dari mode layar penuh atau saat sesi berlangsung.',
            'critical',
          );
        }
        return;
      }

      const key = e.key.toLowerCase();
      const isBlockedPaste =
        ((e.ctrlKey || e.metaKey) && key === 'v') || (e.shiftKey && e.key === 'Insert');
      if (isBlockedPaste) {
        if (isUnlockPasswordTarget(e.target)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const isBlockedShortcut =
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        ((e.ctrlKey || e.metaKey) && ['u', 't', 'w', 'n'].includes(key));

      if (isBlockedShortcut) {
        e.preventDefault();
        playViolationAlertSound();
        setStudentViolations((prev) => prev + 1);
        logStudentViolation(
          authSession,
          'Pintasan Terlarang',
          'warning',
          `Siswa menekan pintasan terlarang (${e.key}) pada Python Compiler.`,
        );
      }
    };

    const handlePointerDown = () => {
      primeViolationAudio();
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isUnlockPasswordTarget(e.target)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (isUnlockPasswordTarget(e.target)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('drop', handleDrop, true);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      if (armTimerRef.current !== null) {
        window.clearTimeout(armTimerRef.current);
      }
      studentArmedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('drop', handleDrop, true);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [authSession, armStudentProtection, fullscreenSupported, isStudentExamMode, logStudentViolation]);

  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    setStudentLockReason(null);
    setStudentViolations(0);
    setStudentResetKey((prev) => prev + 1);
    setShowTeacherUnlockModal(false);
    if (session.role === 'admin') {
      writeStoredAuthSession(session);
      setAdminToken(session.token);
      setActiveView('admin');
    } else {
      writeStoredAuthSession(session);
      setAdminToken(null);
      setLearnModuleId(undefined);
      setActiveView('welcome');
      if (examSettings.autoFullscreen !== false) {
        void requestFullscreen();
      }
    }
  };

  // Otomatis arahkan siswa ke ruang ujian jika mode ujian aktif untuk kelas/NISN-nya
  useEffect(() => {
    if (authSession?.role === 'student' && isStudentExamMode && activeView !== 'learn') {
      setActiveView('learn');
    }
  }, [authSession?.role, isStudentExamMode, activeView]);

  // Kirim sinyal keluar saat siswa menutup tab browser (kecuali saat ujian aktif agar tidak hilang dari Monitor Ujian)
  useEffect(() => {
    if (authSession?.role !== 'student' || !authSession.nis) return;
    const nis = authSession.nis;
    const handlePageHide = () => {
      if (!examActive && !isStudentExamMode) {
        sendPresenceLeave(nis);
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [authSession?.role, authSession?.nis, examActive, isStudentExamMode]);

  const handleLogout = () => {
    if (examActive || studentLocked) return;
    if (authSession?.role === 'student' && authSession.nis) {
      sendPresenceLeave(authSession.nis);
    }
    writeStoredAuthSession(null);
    setAuthSession(null);
    setAdminToken(null);
    setStudentResetKey((prev) => prev + 1);
    setActiveView('learn');
    exitFullscreen();
  };

  const handleTeacherUnlockLogout = () => {
    if (authSession?.role === 'student' && authSession.nis) {
      sendPresenceLeave(authSession.nis);
    }
    setShowTeacherUnlockModal(false);
    setStudentLockReason(null);
    setStudentViolations(0);
    setStudentResetKey((prev) => prev + 1);
    writeStoredAuthSession(null);
    setAuthSession(null);
    setAdminToken(null);
    setActiveView('learn');
    exitFullscreen();
  };

  const handleAttemptStudentExit = () => {
    if (!authSession || authSession.role !== 'student') return;
    primeViolationAudio();
    playViolationAlertSound();
    const reason = 'Siswa menekan tombol Keluar saat sesi sedang terkunci.';
    setStudentViolations((prev) => prev + 1);
    setStudentLockReason((prev) => prev ?? reason);
    logStudentViolation(authSession, 'Percobaan Keluar Sesi', 'critical', reason);
    setShowTeacherUnlockModal(true);
  };

  const handleReturnToFullscreen = async (): Promise<boolean> => {
    if (!fullscreenSupported) {
      setStudentLockReason(null);
      armStudentProtection();
      return true;
    }
    const ok = await requestFullscreen();
    if (ok || Boolean(getFullscreenElement())) {
      setStudentLockReason(null);
      armStudentProtection();
      return true;
    }
    return false;
  };

  const handleAdminTokenChange = useCallback(
    (nextToken: string | null) => {
      setAdminToken(nextToken);
      if (!nextToken && authSession?.role === 'admin') {
        writeStoredAuthSession(null);
        setAuthSession(null);
        setActiveView('learn');
      } else if (nextToken && authSession?.role === 'admin') {
        writeStoredAuthSession({ ...authSession, token: nextToken });
      }
    },
    [authSession],
  );

  const handleToggleFullscreen = () => {
    if (isFullscreen) {
      if (!examActive && !studentLocked) {
        exitFullscreen();
      }
    } else {
      requestFullscreen();
    }
  };

  const handleNavigate = (view: AppView) => {
    if (examActive && view !== 'exam') return;
    if (studentLocked && view !== 'learn') return;
    if (view === 'admin' && authSession?.role !== 'admin') return;
    setActiveView(view);
  };

  const handleEnterFullscreenAndNavigate = async (view: AppView) => {
    if (view === 'admin' && authSession?.role !== 'admin') return;
    await requestFullscreen();
    setActiveView(view);
  };

  const handleStartLearn = async (moduleId?: string) => {
    setLearnModuleId(moduleId);
    if (isStudentExamMode) {
      await requestFullscreen();
    }
    setActiveView('learn');
  };

  // Always show Login screen first when the app opens
  if (!authSession) {
    return (
      <>
        {sessionReplacedMsg && (
          <div className="fixed inset-x-0 top-4 z-50 mx-auto max-w-md px-4">
            <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950 shadow-lg">
              <span>{sessionReplacedMsg}</span>
              <button
                type="button"
                onClick={() => setSessionReplacedMsg(null)}
                className="shrink-0 font-bold text-amber-800 hover:text-amber-950"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
        <LoginView
          examSettings={examSettings}
          onLoginSuccess={(session) => {
            setSessionReplacedMsg(null);
            handleLoginSuccess(session);
          }}
          onRequestFullscreen={requestFullscreen}
        />
      </>
    );
  }

  const isAdminDashboardView = activeView === 'admin' && authSession.role === 'admin';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {!isAdminDashboardView && (
        <TopNav
          activeView={activeView}
          authSession={authSession}
          isFullscreen={isFullscreen}
          fullscreenSupported={fullscreenSupported}
          examActive={examActive}
          examModeEnabled={isStudentExamMode}
          studentLocked={studentLocked}
          violations={studentViolations}
          onNavigate={handleNavigate}
          onToggleFullscreen={handleToggleFullscreen}
          onLogout={handleLogout}
          onRequestTeacherUnlock={handleAttemptStudentExit}
        />
      )}

      {studentLocked && (!examActive || showTeacherUnlockModal) && (
        <StudentLockOverlay
          isFullscreen={isFullscreen}
          fullscreenSupported={fullscreenSupported}
          lockReason={studentLockReason}
          violations={studentViolations}
          studentNis={authSession.nis}
          studentName={authSession.nama}
          showUnlockModal={showTeacherUnlockModal}
          onEnterFullscreen={handleReturnToFullscreen}
          onOpenUnlockModal={handleAttemptStudentExit}
          onCloseUnlockModal={() => setShowTeacherUnlockModal(false)}
          onTeacherUnlockLogout={handleTeacherUnlockLogout}
        />
      )}

      {activeView === 'welcome' && (
        <WelcomeView
          isFullscreen={isFullscreen}
          authSession={authSession}
          modules={learningModules}
          examSettings={examSettings}
          onStartLearn={handleStartLearn}
          onStartExam={() => handleEnterFullscreenAndNavigate('exam')}
          onOpenAdmin={() => handleNavigate('admin')}
          onEnterFullscreenAndNavigate={handleEnterFullscreenAndNavigate}
        />
      )}

      {activeView === 'compiler' && authSession.role === 'student' && !isStudentExamMode && (
        <PythonCompilerView
          key={`student-free-compiler-${authSession.nis ?? authSession.nama}-${studentResetKey}`}
          authSession={authSession}
          freePracticeMode
          allowVisualize
          blockClipboard={false}
        />
      )}

      {activeView === 'learn' &&
        (authSession.role === 'student' && !isStudentExamMode ? (
          <StudentRoadmapView
            key={`student-roadmap-${authSession.nis ?? authSession.nama}-${studentResetKey}`}
            authSession={authSession}
            modules={learningModules}
            initialModuleId={learnModuleId}
            isFullscreen={isFullscreen}
            onRequestFullscreen={requestFullscreen}
            blockClipboardInModules={examSettings.blockClipboardInModules !== false}
          />
        ) : authSession.role === 'student' && isStudentExamMode ? (
          <ExamSessionView
            key={`student-exam-${authSession.nis ?? authSession.nama}-${studentResetKey}`}
            isFullscreen={isFullscreen}
            authSession={authSession}
            examPackages={examPackages}
            examSettings={examSettings}
            onRequestFullscreen={requestFullscreen}
            onExamActiveChange={setExamActive}
            onExitToWelcome={handleLogout}
          />
        ) : (
          <PythonCompilerView
            key="admin-compiler"
            authSession={authSession}
            violations={studentViolations}
            defaultSubmissionTitle={examSettings.defaultSubmissionTitle}
            activeExamQuestion={examSettings.activeExamQuestion}
          />
        ))}

      {activeView === 'exam' && (
        <ExamSessionView
          isFullscreen={isFullscreen}
          authSession={authSession}
          examPackages={examPackages}
          examSettings={examSettings}
          onRequestFullscreen={requestFullscreen}
          onExamActiveChange={setExamActive}
          onExitToWelcome={() => setActiveView('welcome')}
        />
      )}

      {isAdminDashboardView && (
        <AdminDashboard
          token={adminToken}
          onTokenChange={handleAdminTokenChange}
          onConfigUpdated={refreshPublicConfig}
          onOpenCompiler={() => setActiveView('learn')}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}

