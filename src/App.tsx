import { useCallback, useEffect, useRef, useState } from 'react';
import AdminDashboard from './components/AdminDashboard';
import ExamSessionView from './components/ExamSessionView';
import LoginView from './components/LoginView';
import PythonCompilerView from './components/PythonCompilerView';
import StudentLockOverlay from './components/StudentLockOverlay';
import TopNav from './components/TopNav';
import WelcomeView from './components/WelcomeView';
import { EXAM_PACKAGES, LEARNING_MODULES } from './data/curriculum';
import type {
  AppView,
  AuthSession,
  ExamPackage,
  ExamSettings,
  Language,
  LearningModule,
} from './types';

export default function App() {
  // Authentication session held strictly in React memory (never localStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [activeView, setActiveView] = useState<AppView>('learn');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [examActive, setExamActive] = useState<boolean>(false);

  // Student fullscreen + anti-tab-switch lock state
  const [studentLockReason, setStudentLockReason] = useState<string | null>(null);
  const [studentViolations, setStudentViolations] = useState<number>(0);
  const [studentResetKey, setStudentResetKey] = useState<number>(0);
  const [showTeacherUnlockModal, setShowTeacherUnlockModal] = useState<boolean>(false);

  const studentArmedRef = useRef<boolean>(false);
  const studentLockedOverlayRef = useRef<boolean>(false);
  const armTimerRef = useRef<number | null>(null);

  // Live server-managed curriculum, exam packages & security settings
  const [learningModules, setLearningModules] = useState<LearningModule[]>(LEARNING_MODULES);
  const [examPackages, setExamPackages] = useState<ExamPackage[]>(EXAM_PACKAGES);
  const [examSettings, setExamSettings] = useState<ExamSettings>({
    schoolName: 'SMA Negeri 1 Nusantara',
    academicYear: '2026/2027 · Semester Ganjil',
    kkm: 75,
    autoFullscreen: true,
    strictTabSwitch: true,
    blockClipboard: true,
    allowDebugInExam: true,
  });

  // Selected learning module & language
  const [learnModuleId, setLearnModuleId] = useState<string>(LEARNING_MODULES[0].id);
  const [learnLanguage, setLearnLanguage] = useState<Language>('python');

  // Admin auth token stored strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const refreshPublicConfig = useCallback(async () => {
    try {
      const resp = await fetch('/api/public/config');
      if (!resp.ok) return;
      const data = await resp.json();
      if (Array.isArray(data.learningModules) && data.learningModules.length > 0) {
        setLearningModules(data.learningModules);
      }
      if (Array.isArray(data.examPackages) && data.examPackages.length > 0) {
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

  const requestFullscreen = useCallback(async (): Promise<boolean> => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
        return true;
      }
      return Boolean(document.fullscreenElement);
    } catch {
      // Browser may block automatic fullscreen before first user gesture
      return false;
    }
  }, []);

  const exitFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen exit errors
    }
  }, []);

  // Track real browser fullscreen state
  useEffect(() => {
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  const studentLocked = authSession?.role === 'student';

  const armStudentProtection = useCallback(() => {
    studentArmedRef.current = false;
    if (armTimerRef.current !== null) {
      window.clearTimeout(armTimerRef.current);
    }
    armTimerRef.current = window.setTimeout(() => {
      studentArmedRef.current = true;
    }, 900);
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
    studentLockedOverlayRef.current = !isFullscreen || studentLockReason !== null;
  }, [isFullscreen, studentLockReason]);

  useEffect(() => {
    if (!authSession || authSession.role !== 'student') {
      studentArmedRef.current = false;
      return;
    }

    armStudentProtection();

    let blurTimer: number | null = null;
    let lastInAppPointerAt = 0;

    const triggerLock = (aktivitas: string, reason: string) => {
      if (!studentArmedRef.current || studentLockedOverlayRef.current) return;
      studentLockedOverlayRef.current = true;
      setStudentViolations((prev) => prev + 1);
      setStudentResetKey((prev) => prev + 1);
      setStudentLockReason(`${reason} Isi kode pada compiler telah dikosongkan otomatis.`);
      logStudentViolation(authSession, aktivitas, 'critical', reason);
    };

    const handleInAppPointer = () => {
      lastInAppPointerAt = Date.now();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (blurTimer !== null) {
          window.clearTimeout(blurTimer);
          blurTimer = null;
        }
        triggerLock(
          'Pindah Tab Browser',
          'Terdeteksi perpindahan tab atau jendela diminimalkan saat sesi Python Compiler berlangsung.',
        );
      }
    };

    const handleWindowBlur = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      // Verify focus actually left the browser window and wasn't caused by an immediate in-app click/UI shift
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        const recentlyClickedInFullscreen =
          Boolean(document.fullscreenElement) && Date.now() - lastInAppPointerAt < 1800;
        if (!document.hasFocus() && !document.hidden && !recentlyClickedInFullscreen) {
          triggerLock(
            'Kehilangan Fokus Jendela',
            'Fokus berpindah ke aplikasi atau jendela lain di luar Python Compiler.',
          );
        }
      }, 500);
    };

    const handleWindowFocus = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        if (blurTimer !== null) {
          window.clearTimeout(blurTimer);
          blurTimer = null;
        }
        triggerLock(
          'Keluar Layar Penuh',
          'Anda keluar dari mode layar penuh. Aktifkan kembali layar penuh untuk melanjutkan.',
        );
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const isBlockedShortcut =
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        ((e.ctrlKey || e.metaKey) && ['u', 't', 'w', 'n'].includes(key));

      if (isBlockedShortcut) {
        e.preventDefault();
        setStudentViolations((prev) => prev + 1);
        logStudentViolation(
          authSession,
          'Pintasan Terlarang',
          'warning',
          `Siswa menekan pintasan terlarang (${e.key}) pada Python Compiler.`,
        );
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };

    window.addEventListener('pointerdown', handleInAppPointer, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      if (armTimerRef.current !== null) {
        window.clearTimeout(armTimerRef.current);
      }
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      studentArmedRef.current = false;
      window.removeEventListener('pointerdown', handleInAppPointer, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [authSession, armStudentProtection, logStudentViolation]);

  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    setStudentLockReason(null);
    setStudentViolations(0);
    setShowTeacherUnlockModal(false);
    if (session.role === 'admin') {
      setAdminToken(session.token);
      setActiveView('admin');
    } else {
      setAdminToken(null);
      setLearnLanguage('python');
      setActiveView('learn');
    }
  };

  const handleLogout = () => {
    if (examActive || studentLocked) return;
    setAuthSession(null);
    setAdminToken(null);
    setActiveView('learn');
    exitFullscreen();
  };

  const handleTeacherUnlockLogout = () => {
    setShowTeacherUnlockModal(false);
    setStudentLockReason(null);
    setStudentViolations(0);
    setAuthSession(null);
    setAdminToken(null);
    setActiveView('learn');
    exitFullscreen();
  };

  const handleReturnToFullscreen = async (): Promise<boolean> => {
    const ok = await requestFullscreen();
    if (ok || Boolean(document.fullscreenElement)) {
      setStudentLockReason(null);
      armStudentProtection();
      return true;
    }
    return false;
  };

  const handleAdminTokenChange = (nextToken: string | null) => {
    setAdminToken(nextToken);
    if (!nextToken && authSession?.role === 'admin') {
      setAuthSession(null);
      setActiveView('learn');
    }
  };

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
    if (moduleId) setLearnModuleId(moduleId);
    setLearnLanguage('python');
    await requestFullscreen();
    setActiveView('learn');
  };

  // Always show Login screen first when the app opens
  if (!authSession) {
    return (
      <LoginView
        examSettings={examSettings}
        onLoginSuccess={handleLoginSuccess}
        onRequestFullscreen={requestFullscreen}
      />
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
          examActive={examActive}
          studentLocked={studentLocked}
          violations={studentViolations}
          onNavigate={handleNavigate}
          onToggleFullscreen={handleToggleFullscreen}
          onLogout={handleLogout}
          onRequestTeacherUnlock={() => setShowTeacherUnlockModal(true)}
        />
      )}

      {studentLocked && (
        <StudentLockOverlay
          isFullscreen={isFullscreen}
          lockReason={studentLockReason}
          violations={studentViolations}
          studentNis={authSession.nis}
          studentName={authSession.nama}
          showUnlockModal={showTeacherUnlockModal}
          onEnterFullscreen={handleReturnToFullscreen}
          onOpenUnlockModal={() => setShowTeacherUnlockModal(true)}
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

      {activeView === 'learn' && (
        <PythonCompilerView
          key={
            authSession.role === 'admin'
              ? 'admin-compiler'
              : `student-compiler-${authSession.nis ?? authSession.nama}-${studentResetKey}`
          }
          authSession={authSession}
          violations={studentViolations}
        />
      )}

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

