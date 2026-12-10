import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Maximize2,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  ActiveExamParticipant,
  AuthSession,
  CustomLibrary,
  ExamPackage,
  ExamSettings,
  Language,
} from '../types';
import { usePresenceHeartbeat } from '../utils/presence';
import { triggerCrossTabSyncNotice, useRealtimeSync } from '../utils/realtimeSync';
import PythonCompilerView from './PythonCompilerView';

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface ExamSessionViewProps {
  isFullscreen: boolean;
  authSession?: AuthSession;
  examPackages?: ExamPackage[];
  examSettings?: ExamSettings;
  onRequestFullscreen: () => Promise<boolean>;
  onExamActiveChange: (active: boolean) => void;
  onExitToWelcome: () => void;
}

interface ExamAiGradeFeedback {
  score: number;
  summary: string;
  teacherFeedback?: string;
  strengths: string[];
  improvements: string[];
  criteria: Array<{
    label: string;
    score: number;
    maxScore: number;
    note: string;
  }>;
  model?: string;
  mode?: 'gemini' | 'local';
  warning?: string;
}

interface FinishedExamReport {
  terminated: boolean;
  timedOut?: boolean;
  reason: string;
  showResultDirectly: boolean;
  score: number | null;
  passedCount: number | null;
  totalTests: number;
  aiGrade?: ExamAiGradeFeedback | null;
  participant: ActiveExamParticipant;
}

export default function ExamSessionView({
  isFullscreen,
  authSession,
  examPackages = [],
  examSettings,
  onRequestFullscreen,
  onExamActiveChange,
  onExitToWelcome,
}: ExamSessionViewProps) {
  const strictTabSwitch = examSettings?.strictTabSwitch ?? true;
  const autoFullscreen = examSettings?.autoFullscreen ?? true;
  const blockClipboard = examSettings?.blockClipboard ?? true;
  const allowDebugInExam = examSettings?.allowDebugInExam ?? true;

  // Pre-exam form state (auto-populated from logged-in student session)
  const [nisInput, setNisInput] = useState(
    authSession?.role === 'student' && authSession.nis ? authSession.nis : '2026004',
  );
  const [namaInput, setNamaInput] = useState(
    authSession?.role === 'student' ? authSession.nama : '',
  );
  const [kelasInput, setKelasInput] = useState(
    authSession?.role === 'student' && authSession.kelas ? authSession.kelas : '',
  );
  const [verifiedInfo, setVerifiedInfo] = useState<{
    nis: string;
    nama: string;
    kelas: string;
    status: string;
    kodeTerakhir?: string;
    paketUjian?: string;
    paketUjianId?: string;
    sisaWaktuDetik?: number | null;
  } | null>(
    authSession?.role === 'student' && authSession.nis
      ? {
          nis: authSession.nis,
          nama: authSession.nama,
          kelas: authSession.kelas ?? '',
          status: authSession.examStatus ?? 'Belum Ujian',
        }
      : null,
  );
  const [verifyError, setVerifyError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [examTokenInput, setExamTokenInput] = useState('');

  const studentAuthHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = {};
    if (authSession?.token) h.Authorization = `Bearer ${authSession.token}`;
    return h;
  }, [authSession?.token]);
  const authTokenRef = useRef<string | undefined>(authSession?.token);
  authTokenRef.current = authSession?.token;

  const studentKelasNormalized = (verifiedInfo?.kelas || kelasInput || authSession?.kelas || '')
    .trim()
    .toLowerCase();
  const studentNisNormalized = (verifiedInfo?.nis || nisInput || authSession?.nis || '')
    .trim()
    .toLowerCase();

  const activePackages = useMemo(() => {
    const enabled = examPackages.filter((p) => p.active !== false);
    return enabled.filter((p) => {
      const targetStudents = Array.isArray(p.targetStudents)
        ? p.targetStudents.map((n) => n.trim().toLowerCase()).filter(Boolean)
        : [];
      if (targetStudents.length > 0) {
        return studentNisNormalized.length > 0 && targetStudents.includes(studentNisNormalized);
      }
      if (!studentKelasNormalized) return true;
      const targets = Array.isArray(p.targetClasses)
        ? p.targetClasses.map((c) => c.trim().toLowerCase()).filter(Boolean)
        : [];
      if (targets.length === 0) return true;
      return targets.includes(studentKelasNormalized);
    });
  }, [examPackages, studentKelasNormalized, studentNisNormalized]);

  const [selectedPaketId, setSelectedPaketId] = useState<string>('');
  const [selectedLanguage, setSelectedLanguage] = useState<Language>(
    authSession?.bahasa ?? 'python',
  );

  useEffect(() => {
    if (activePackages.length === 0) {
      setSelectedPaketId('');
      return;
    }
    if (!activePackages.some((p) => p.id === selectedPaketId)) {
      setSelectedPaketId(activePackages[0].id);
    }
  }, [activePackages, selectedPaketId]);

  // Refresh latest student status from server when opening exam lobby
  useEffect(() => {
    if (authSession?.role !== 'student' || !authSession.nis) return;
    let active = true;
    fetch('/api/exam/verify-student', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...studentAuthHeaders },
      cache: 'no-store',
      body: JSON.stringify({ nis: authSession.nis }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setVerifiedInfo(data);
        setNamaInput(data.nama);
        setKelasInput(data.kelas);
      })
      .catch(() => {
        // Keep cached session details if refresh fails
      });
    return () => {
      active = false;
    };
  }, [authSession]);

  // Active exam state
  const [participant, setParticipant] = useState<ActiveExamParticipant | null>(null);
  const [sessionInitialCode, setSessionInitialCode] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [violations, setViolations] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [violationAlert, setViolationAlert] = useState<{
    count: number;
    label: string;
    detail: string;
    needsFullscreen: boolean;
  } | null>(null);
  const [finishedReport, setFinishedReport] = useState<FinishedExamReport | null>(null);

  // Refs for anti-cheat event listeners so they always see latest state without rebinding flicker
  const latestCodeRef = useRef<string>('');
  const latestLibrariesRef = useRef<{
    enabledLibraries: string[];
    customLibraries: CustomLibrary[];
    cppStd: 'c++17' | 'c++20';
  }>({ enabledLibraries: [], customLibraries: [], cppStd: 'c++17' });
  const terminatingRef = useRef<boolean>(false);
  const armedRef = useRef<boolean>(false);
  const participantRef = useRef<ActiveExamParticipant | null>(null);
  const violationsRef = useRef<number>(0);
  const secondsLeftRef = useRef<number>(0);
  const lastViolationAtRef = useRef<number>(0);
  const syncTimerRef = useRef<number | null>(null);

  const syncExamStateToServer = useCallback((preferBeacon = false) => {
    const part = participantRef.current;
    if (!part || terminatingRef.current) return;
    const wallRemaining = Math.max(
      1,
      Math.ceil((part.startedAt + part.durationSeconds * 1000 - Date.now()) / 1000),
    );
    secondsLeftRef.current = wallRemaining;
    const payload = JSON.stringify({
      nis: part.nis,
      paketId: part.paket.id,
      paketUjian: part.paket.title,
      language: part.bahasa,
      code: latestCodeRef.current,
      remainingSeconds: wallRemaining,
      authToken: authTokenRef.current,
    });
    if (
      preferBeacon &&
      typeof navigator !== 'undefined' &&
      typeof navigator.sendBeacon === 'function'
    ) {
      try {
        if (navigator.sendBeacon('/api/exam/sync-state', new Blob([payload], { type: 'application/json' }))) {
          return;
        }
      } catch {
        // Fallback ke fetch keepalive
      }
    }
    void fetch('/api/exam/sync-state', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
      },
      cache: 'no-store',
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Abaikan kegagalan jaringan sementara
    });
  }, []);

  // Sinkronkan kode & sisa waktu ke server saat mulai, setiap 25 detik, saat tab disembunyikan, dan saat halaman ditutup
  useEffect(() => {
    if (!participant || finishedReport) return;
    participantRef.current = participant;
    syncExamStateToServer(false);
    const interval = window.setInterval(() => {
      syncExamStateToServer(false);
    }, 15_000);
    const handlePageHide = () => syncExamStateToServer(true);
    const handleHiddenSync = () => {
      if (document.hidden) {
        syncExamStateToServer(true);
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleHiddenSync);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleHiddenSync);
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [participant, finishedReport, syncExamStateToServer]);

  // Sinkronkan status kunci secara real-time saat berada di lobi atau layar terkunci
  useRealtimeSync(
    ['students'],
    () => {
      const nisToCheck = (verifiedInfo?.nis || nisInput || authSession?.nis || '').trim();
      if (!nisToCheck || participant) return;
      void fetch('/api/exam/verify-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...studentAuthHeaders },
        cache: 'no-store',
        body: JSON.stringify({ nis: nisToCheck }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((fresh) => {
          if (!fresh) return;
          setVerifiedInfo(fresh);
          if (fresh.status !== 'Dihentikan (Pelanggaran)') {
            setVerifyError('');
          }
        })
        .catch(() => {});
    },
    !participant,
  );

  useEffect(() => {
    violationsRef.current = violations;
  }, [violations]);

  useEffect(() => {
    secondsLeftRef.current = secondsLeft;
  }, [secondsLeft]);

  // Live presence heartbeat (Monitor Ujian) selama di lobi maupun saat ujian berlangsung
  const presenceNis = participant?.nis || (authSession?.role === 'student' ? authSession.nis : '') || '';
  const lobbyPaket = activePackages.find((p) => p.id === selectedPaketId) ?? activePackages[0];
  usePresenceHeartbeat(
    presenceNis
      ? {
          nis: presenceNis,
          nama: participant?.nama || authSession?.nama || 'Siswa',
          kelas: participant?.kelas || authSession?.kelas || '-',
          view: 'exam',
          moduleId: participant ? `exam:${participant.paket.id}` : undefined,
          moduleTitle: participant
            ? participant.paket.title
            : finishedReport
              ? finishedReport.terminated
                ? `${finishedReport.participant.paket.title} (Terkunci · Pelanggaran)`
                : `${finishedReport.participant.paket.title} (Selesai)`
              : lobbyPaket
                ? `Lobi: ${lobbyPaket.title}`
                : 'Lobi Persiapan Ujian',
          runStatus: participant ? (isSubmitting ? 'running' : 'idle') : undefined,
          codeLines: participant ? latestCodeRef.current.split('\n').length : undefined,
          codeSnippet: participant ? latestCodeRef.current.slice(0, 6000) : undefined,
          examStage: participant
            ? 'active'
            : finishedReport
              ? finishedReport.terminated
                ? 'locked'
                : 'finished'
              : verifiedInfo?.status === 'Dihentikan (Pelanggaran)'
                ? 'locked'
                : 'lobby',
          examSecondsLeft: participant ? secondsLeft : undefined,
          examViolations: participant || finishedReport ? violations : undefined,
          isFullscreen,
        }
      : null,
    Boolean(presenceNis),
  );

  useEffect(() => {
    participantRef.current = participant;
    onExamActiveChange(participant !== null && finishedReport === null);
  }, [participant, finishedReport, onExamActiveChange]);

  const logExamEvent = useCallback(
    async (
      part: { nis: string; nama: string; kelas: string },
      aktivitas: string,
      tingkat: 'normal' | 'warning' | 'critical',
      detail: string,
    ) => {
      try {
        await fetch('/api/exam/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nis: part.nis,
            nama: part.nama,
            kelas: part.kelas,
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

  const finalizeExam = useCallback(
    async (options: {
      terminated: boolean;
      timedOut?: boolean;
      reason: string;
      code: string;
      violationCount: number;
    }) => {
      const part = participantRef.current;
      if (!part || terminatingRef.current) return;
      terminatingRef.current = true;
      armedRef.current = false;
      setShowSubmitConfirm(false);
      setViolationAlert(null);
      setSubmitError(null);
      setIsSubmitting(true);

      const computedRemainingSeconds = options.timedOut
        ? 0
        : Math.max(
            1,
            Math.ceil((part.startedAt + part.durationSeconds * 1000 - Date.now()) / 1000),
          );
      secondsLeftRef.current = computedRemainingSeconds;

      try {
        const resp = await fetch('/api/exam/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authTokenRef.current ? { Authorization: `Bearer ${authTokenRef.current}` } : {}),
          },
          cache: 'no-store',
          ...(options.terminated ? { keepalive: true } : {}),
          body: JSON.stringify({
            nis: part.nis,
            nama: part.nama,
            kelas: part.kelas,
            language: part.bahasa,
            code: options.code,
            paketId: part.paket.id,
            paketUjian: part.paket.title,
            terminated: options.terminated,
            timedOut: Boolean(options.timedOut),
            remainingSeconds: computedRemainingSeconds,
            violationReason: options.reason,
            pelanggaran: options.violationCount,
            testCases: part.paket.testCases,
            enabledLibraries: latestLibrariesRef.current.enabledLibraries,
            customLibraries: latestLibrariesRef.current.customLibraries,
            cppStd: latestLibrariesRef.current.cppStd,
            authToken: authTokenRef.current,
          }),
        });

        const data = (await resp.json().catch(() => ({}))) as {
          error?: string;
          showResultDirectly?: boolean;
          score?: number | null;
          passedCount?: number | null;
          totalTests?: number;
          aiGrade?: ExamAiGradeFeedback | null;
        };

        if (!resp.ok && !options.terminated) {
          armedRef.current = true;
          setSubmitError(
            data.error ||
              'Gagal menyimpan jawaban ujian ke server. Jangan tutup halaman — tekan "Selesai & Kumpulkan" sekali lagi.',
          );
          return;
        }

        const showResultDirectly =
          typeof data.showResultDirectly === 'boolean'
            ? data.showResultDirectly
            : examSettings?.showExamResultDirectly !== false;

        setFinishedReport({
          terminated: options.terminated,
          timedOut: options.timedOut,
          reason: options.reason,
          showResultDirectly,
          score: showResultDirectly ? (data.score ?? 0) : null,
          passedCount: showResultDirectly ? (data.passedCount ?? 0) : null,
          totalTests: data.totalTests ?? part.paket.testCases.length,
          aiGrade: showResultDirectly ? (data.aiGrade ?? null) : null,
          participant: part,
        });
        setParticipant(null);
        triggerCrossTabSyncNotice();
      } catch {
        if (!options.terminated) {
          armedRef.current = true;
          setSubmitError(
            'Koneksi ke server terputus saat mengumpulkan jawaban. Kode Anda masih aman di layar — silakan tekan "Selesai & Kumpulkan" lagi.',
          );
          return;
        }
        const showResultDirectly = examSettings?.showExamResultDirectly !== false;
        setFinishedReport({
          terminated: options.terminated,
          timedOut: options.timedOut,
          reason: options.reason,
          showResultDirectly,
          score: showResultDirectly ? 0 : null,
          passedCount: showResultDirectly ? 0 : null,
          totalTests: part.paket.testCases.length,
          aiGrade: null,
          participant: part,
        });
        setParticipant(null);
      } finally {
        setIsSubmitting(false);
        terminatingRef.current = false;
      }
    },
    [examSettings?.showExamResultDirectly],
  );

  const recordViolation = useCallback(
    (eventLabel: string, detail: string, needsFullscreen = false) => {
      if (!armedRef.current || terminatingRef.current || !participantRef.current) return;
      const now = Date.now();
      // Cegah 1 aksi (misal Alt+Tab / Esc) terhitung ganda dari 2 event browser sekaligus
      if (now - lastViolationAtRef.current < 700) return;
      lastViolationAtRef.current = now;

      const part = participantRef.current;
      const nextCount = violationsRef.current + 1;
      violationsRef.current = nextCount;
      setViolations(nextCount);

      if (nextCount >= 4) {
        logExamEvent(
          part,
          `${eventLabel} (Pelanggaran ke-${nextCount} · Dikunci)`,
          'critical',
          `${detail} Batas 4 kali pelanggaran tercapai sehingga sesi ujian dikunci otomatis.`,
        );
        setViolationAlert(null);
        void finalizeExam({
          terminated: true,
          reason: `Mencapai ${nextCount} kali pelanggaran (${eventLabel}: ${detail}). Sesi ujian dikunci otomatis.`,
          code: latestCodeRef.current,
          violationCount: nextCount,
        });
      } else {
        logExamEvent(
          part,
          `${eventLabel} (Peringatan ${nextCount}/3)`,
          'warning',
          `${detail} (Peringatan ke-${nextCount} dari 3 sebelum ujian dikunci).`,
        );
        setViolationAlert({
          count: nextCount,
          label: eventLabel,
          detail,
          needsFullscreen,
        });
      }
    },
    [finalizeExam, logExamEvent],
  );

  // Anti-Cheat Listeners (Tab Switch, Window Blur, Fullscreen Exit, DevTools Shortcuts)
  useEffect(() => {
    if (!participant || finishedReport) return;

    // Give browser 900ms grace period right after entering fullscreen so initial focus settle doesn't false-trigger
    const armTimer = window.setTimeout(() => {
      armedRef.current = true;
    }, 900);

    const handleVisibilityChange = () => {
      if (document.hidden && strictTabSwitch) {
        recordViolation(
          'Pindah Tab Browser',
          'Siswa berpindah tab atau meminimalkan jendela peramban selama ujian berlangsung.',
        );
      }
    };

    const handleWindowBlur = () => {
      if (strictTabSwitch) {
        recordViolation(
          'Kehilangan Fokus Jendela',
          'Fokus berpindah ke aplikasi atau jendela lain di luar layar ujian.',
        );
      }
    };

    const isTouchOrMobile =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0);

    const handleFullscreenChange = () => {
      if (!armedRef.current || terminatingRef.current || !participantRef.current) return;
      if (autoFullscreen && !document.fullscreenElement) {
        // Di HP/tablet, kemunculan keyboard virtual sering memaksa browser keluar fullscreen otomatis
        const activeTag = document.activeElement?.tagName;
        const isTyping =
          activeTag === 'TEXTAREA' ||
          activeTag === 'INPUT' ||
          Boolean((document.activeElement as HTMLElement | null)?.isContentEditable);
        if (isTouchOrMobile && isTyping) {
          return;
        }
        recordViolation(
          'Keluar Layar Penuh',
          'Siswa keluar dari mode layar penuh wajib saat sesi ujian masih aktif.',
          true,
        );
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!armedRef.current || !participantRef.current) return;
      const isDevTools =
        e.key === 'F12' ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(e.key.toLowerCase())) ||
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'u');

      if (isDevTools) {
        e.preventDefault();
        recordViolation(
          'Percobaan DevTools / Inspect',
          `Tombol terlarang (${e.key}) ditekan saat ujian berlangsung.`,
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.clearTimeout(armTimer);
      armedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [participant, finishedReport, autoFullscreen, strictTabSwitch, recordViolation]);

  // Sesuaikan sisa waktu secara live jika admin mengubah durasi paket ujian saat sesi berlangsung
  useEffect(() => {
    if (!participant || finishedReport) return;
    const latestPkg = examPackages.find((p) => p.id === participant.paket.id);
    if (!latestPkg || latestPkg.durationMinutes === participant.paket.durationMinutes) return;
    const deltaSeconds = (latestPkg.durationMinutes - participant.paket.durationMinutes) * 60;
    const maxSeconds = latestPkg.durationMinutes * 60;
    setParticipant((prev) => {
      if (!prev || prev.paket.id !== latestPkg.id) return prev;
      const nextDuration = Math.max(1, Math.min(maxSeconds, prev.durationSeconds + deltaSeconds));
      return {
        ...prev,
        paket: latestPkg,
        durationSeconds: nextDuration,
      };
    });
  }, [examPackages, participant, finishedReport]);

  // Wall-clock countdown timer during active exam (auto-submits immediately when time expires)
  useEffect(() => {
    if (!participant || finishedReport) return;
    const deadlineMs = participant.startedAt + participant.durationSeconds * 1000;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      secondsLeftRef.current = remaining;
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        void finalizeExam({
          terminated: false,
          timedOut: true,
          reason: 'Waktu ujian telah habis. Jawaban otomatis terkirim dan ujian dianggap selesai.',
          code: latestCodeRef.current,
          violationCount: violationsRef.current,
        });
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [participant, finishedReport, finalizeExam]);

  const handleVerifyNis = async () => {
    setVerifyError('');
    setIsVerifying(true);
    try {
      const resp = await fetch('/api/exam/verify-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...studentAuthHeaders },
        cache: 'no-store',
        body: JSON.stringify({ nis: nisInput }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setVerifiedInfo(null);
        setVerifyError(data.error || 'NIS tidak ditemukan.');
        return;
      }
      setVerifiedInfo(data);
      setNamaInput(data.nama);
      setKelasInput(data.kelas);
      if (data.bahasa === 'python' || data.bahasa === 'cpp') {
        setSelectedLanguage(data.bahasa);
      }
    } catch {
      setVerifyError('Gagal memeriksa NIS ke server.');
    } finally {
      setIsVerifying(false);
    }
  };

  const selectedPaket: ExamPackage | undefined =
    activePackages.find((p) => p.id === selectedPaketId) ?? activePackages[0];

  const handleStartExam = async () => {
    const finalNis = (verifiedInfo?.nis || nisInput).trim();
    const finalNama = (verifiedInfo?.nama || namaInput).trim();
    const finalKelas = (verifiedInfo?.kelas || kelasInput || 'XII IPA 1').trim();

    if (!finalNis || !finalNama) {
      setVerifyError('Lengkapi NIS dan Nama Lengkap terlebih dahulu (atau klik Cek NIS).');
      return;
    }

    if (!selectedPaket) {
      setVerifyError(
        `Belum ada paket soal ujian yang diaktifkan untuk kelas ${finalKelas}. Hubungi guru/admin.`,
      );
      return;
    }

    let latestStatus = verifiedInfo?.status;
    let serverSavedCode = verifiedInfo?.kodeTerakhir ?? '';
    let serverSavedPaket = verifiedInfo?.paketUjian ?? '';
    let serverSavedPaketId = verifiedInfo?.paketUjianId ?? '';
    let serverSavedRemaining: number | null =
      typeof verifiedInfo?.sisaWaktuDetik === 'number' ? verifiedInfo.sisaWaktuDetik : null;

    const requiresExamToken = Boolean(
      selectedPaket.tokenRequired || examSettings?.examTokenRequired,
    );
    if (requiresExamToken && !examTokenInput.trim()) {
      setVerifyError('Masukkan kode Token Masuk Ujian dari pengawas/guru terlebih dahulu.');
      return;
    }

    try {
      const resp = await fetch('/api/exam/verify-student', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...studentAuthHeaders },
        cache: 'no-store',
        body: JSON.stringify({
          nis: finalNis,
          paketId: selectedPaket.id,
          requireTokenCheck: requiresExamToken,
          examToken: examTokenInput.trim(),
        }),
      });
      if (!resp.ok) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        setVerifyError(errData.error || 'Verifikasi ujian gagal. Periksa token atau status akun Anda.');
        return;
      }
      const fresh = await resp.json();
      latestStatus = fresh.status;
      serverSavedCode = typeof fresh.kodeTerakhir === 'string' ? fresh.kodeTerakhir : '';
      serverSavedPaket = typeof fresh.paketUjian === 'string' ? fresh.paketUjian : '';
      serverSavedPaketId = typeof fresh.paketUjianId === 'string' ? fresh.paketUjianId : '';
      serverSavedRemaining =
        typeof fresh.sisaWaktuDetik === 'number' && fresh.sisaWaktuDetik > 0
          ? fresh.sisaWaktuDetik
          : null;
      setVerifiedInfo((prev) =>
        prev
          ? {
              ...prev,
              status: fresh.status,
              kodeTerakhir: serverSavedCode,
              paketUjian: serverSavedPaket,
              paketUjianId: serverSavedPaketId,
              sisaWaktuDetik: serverSavedRemaining,
            }
          : fresh,
      );
    } catch {
      // Keep cached info when offline
    }

    const serverMatchesPaket =
      (Boolean(serverSavedPaketId) && serverSavedPaketId === selectedPaket.id) ||
      (!serverSavedPaketId && !serverSavedPaket) ||
      (Boolean(serverSavedPaket) &&
        serverSavedPaket.trim().toLowerCase() === selectedPaket.title.trim().toLowerCase());

    if (latestStatus === 'Dihentikan (Pelanggaran)') {
      setVerifyError(
        'Sesi ujian siswa ini sedang dikunci akibat pelanggaran sebelumnya. Minta admin membuka kunci di Halaman Admin.',
      );
      return;
    }

    if (latestStatus === 'Selesai' && serverMatchesPaket) {
      setVerifyError(
        'Anda sudah menyelesaikan ujian ini. Hubungi admin apabila perlu mengulang sesi ujian.',
      );
      return;
    }
    setVerifyError('');

    if (autoFullscreen) {
      await onRequestFullscreen();
    }

    const fullDurationSeconds = selectedPaket.durationMinutes * 60;
    const validServerRemaining =
      serverMatchesPaket &&
      serverSavedRemaining !== null &&
      serverSavedRemaining > 0 &&
      serverSavedRemaining <= fullDurationSeconds
        ? Math.round(serverSavedRemaining)
        : null;

    const resumedDurationSeconds = validServerRemaining ?? fullDurationSeconds;

    const active: ActiveExamParticipant = {
      nis: finalNis,
      nama: finalNama,
      kelas: finalKelas,
      paket: selectedPaket,
      bahasa: selectedLanguage,
      startedAt: Date.now(),
      durationSeconds: resumedDurationSeconds,
    };

    const starterCode =
      selectedPaket.starterCode[selectedLanguage] ?? selectedPaket.starterCode.python ?? '';
    const serverCodeMatchesPaket =
      Boolean(serverSavedCode.trim()) && serverMatchesPaket;
    const restoredCode = serverCodeMatchesPaket ? serverSavedCode : starterCode;

    latestCodeRef.current = restoredCode;
    secondsLeftRef.current = resumedDurationSeconds;
    setSessionInitialCode(restoredCode);
    terminatingRef.current = false;
    violationsRef.current = 0;
    lastViolationAtRef.current = 0;
    setViolationAlert(null);
    setViolations(0);
    setFinishedReport(null);
    setSecondsLeft(active.durationSeconds);
    setParticipant(active);

    logExamEvent(
      active,
      'Mulai Ujian',
      'normal',
      `Memulai ${selectedPaket.title} (${selectedLanguage === 'python' ? 'Python 3' : 'C++ 17'}) dalam mode layar penuh.`,
    );
  };

  // --- STATE 1: FINISHED OR TERMINATED REPORT ---
  if (finishedReport) {
    const kkm = examSettings?.kkm ?? 75;
    const aiGrade = finishedReport.aiGrade;

    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div
          className={`rounded-xl border bg-white p-8 ${
            finishedReport.terminated ? 'border-red-300' : 'border-emerald-300'
          }`}
        >
          <div className="flex items-start gap-4">
            {finishedReport.terminated ? (
              <ShieldAlert className="h-8 w-8 shrink-0 text-red-600" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-8 w-8 shrink-0 text-emerald-600" aria-hidden="true" />
            )}
            <div>
              <p
                className={`text-xs font-semibold ${
                  finishedReport.terminated ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {finishedReport.terminated
                  ? 'Peringatan Integritas Ujian · Akses Ujian Dikunci'
                  : finishedReport.timedOut
                    ? 'Waktu Ujian Habis · Terkirim Otomatis & Selesai'
                    : 'Pengumpulan Berhasil · Ujian Selesai'}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">
                {finishedReport.terminated
                  ? 'Akses Ujian Anda Sedang Dikunci'
                  : finishedReport.timedOut
                    ? 'Waktu Habis — Jawaban Terkirim Otomatis'
                    : 'Jawaban Ujian Berhasil Dikumpulkan'}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {finishedReport.terminated
                  ? 'Anda telah mencapai batas 4 kali pelanggaran selama ujian. Akses ujian dikunci sementara dan belum dinilai. Silakan hubungi pengawas/admin untuk membuka kunci akses ujian agar Anda dapat masuk kembali.'
                  : finishedReport.timedOut
                    ? 'Durasi ujian telah berakhir sehingga kode terakhir Anda otomatis dikirim ke server dan ujian dianggap selesai.'
                    : finishedReport.showResultDirectly
                      ? 'Seluruh kode sumber Anda telah dikoreksi secara otomatis dan direkap ke daftar nilai pengajar.'
                      : 'Jawaban Anda telah berhasil disimpan dan dikoreksi secara otomatis oleh sistem. Nilai akhir akan diumumkan oleh pengajar.'}
              </p>
            </div>
          </div>

          {finishedReport.terminated && (
            <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              <strong>Detail Pelanggaran:</strong> {finishedReport.reason}
            </div>
          )}

          {finishedReport.showResultDirectly ? (
            <>
              <div className="mt-6 grid grid-cols-2 gap-4 border-y border-slate-200 py-5 sm:grid-cols-4">
                <div>
                  <p className="text-xs text-slate-500">Peserta</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {finishedReport.participant.nama}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">NIS / Kelas</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                    {finishedReport.participant.nis} · {finishedReport.participant.kelas}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Status Ketuntasan</p>
                  <p className="mt-1.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        (finishedReport.score ?? 0) >= kkm
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {(finishedReport.score ?? 0) >= kkm
                        ? `Tuntas (≥ ${kkm})`
                        : `Belum Tuntas (< ${kkm})`}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Nilai Akhir</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-violet-700">
                    {finishedReport.score ?? 0}
                    <span className="ml-1 text-xs font-medium text-slate-400">/ 100</span>
                  </p>
                </div>
              </div>

              {aiGrade && (
                <div className="mt-6 space-y-4">
                  {aiGrade.summary && (
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed text-slate-700 shadow-2xs">
                      {aiGrade.summary}
                    </div>
                  )}

                  {aiGrade.criteria.length > 0 && (
                    <div className="overflow-hidden rounded-xl border border-violet-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-violet-100/70 text-[11px] font-bold tracking-wider text-violet-800 uppercase">
                          <tr>
                            <th className="px-4 py-2.5">Kriteria</th>
                            <th className="px-4 py-2.5 text-center">Nilai</th>
                            <th className="px-4 py-2.5">Catatan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {aiGrade.criteria.map((c, idx) => (
                            <tr key={idx}>
                              <td className="px-4 py-3 font-medium text-slate-800">{c.label}</td>
                              <td className="px-4 py-3 text-center font-mono font-bold tabular-nums text-violet-700">
                                {c.score}/{c.maxScore}
                              </td>
                              <td className="px-4 py-3 leading-relaxed text-slate-600">
                                {c.note || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5">
                      <p className="mb-1.5 text-[11px] font-bold tracking-wider text-emerald-700 uppercase">
                        Kelebihan
                      </p>
                      {aiGrade.strengths.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700">
                          {aiGrade.strengths.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs italic text-slate-500">
                          Belum ada poin kelebihan spesifik yang tercatat.
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3.5">
                      <p className="mb-1.5 text-[11px] font-bold tracking-wider text-amber-700 uppercase">
                        Perlu Diperbaiki
                      </p>
                      {aiGrade.improvements.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-slate-700">
                          {aiGrade.improvements.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs italic text-slate-500">
                          Tidak ada perbaikan besar yang diperlukan — pertahankan kerapian kode dan
                          uji kasus tepi lainnya.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 border-y border-slate-200 py-5 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Peserta</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {finishedReport.participant.nama}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">NIS / Kelas</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
                  {finishedReport.participant.nis} · {finishedReport.participant.kelas}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  {finishedReport.terminated ? 'Status Akses Ujian' : 'Status Nilai'}
                </p>
                <p
                  className={`mt-1 text-sm font-semibold ${
                    finishedReport.terminated ? 'text-red-700' : 'text-slate-700'
                  }`}
                >
                  {finishedReport.terminated
                    ? 'Dikunci · Menunggu Admin'
                    : 'Tersimpan di Pengajar'}
                </p>
              </div>
            </div>
          )}

          {finishedReport.terminated && verifiedInfo?.status === 'Belum Ujian' && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
              Kunci ujian Anda sudah dibuka oleh admin. Klik{' '}
              <strong>Kembali ke Pendaftaran Ujian</strong> untuk melanjutkan ujian dengan sisa
              waktu{' '}
              {typeof verifiedInfo.sisaWaktuDetik === 'number' && verifiedInfo.sisaWaktuDetik > 0
                ? formatTimer(verifiedInfo.sisaWaktuDetik)
                : 'tersimpan'}{' '}
              dan kode terakhir Anda.
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                const targetNis = (finishedReport.participant.nis || nisInput || authSession?.nis || '').trim();
                setFinishedReport(null);
                setVerifyError('');
                if (targetNis) {
                  void fetch('/api/exam/verify-student', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...studentAuthHeaders },
                    cache: 'no-store',
                    body: JSON.stringify({ nis: targetNis }),
                  })
                    .then((r) => (r.ok ? r.json() : null))
                    .then((fresh) => {
                      if (fresh) setVerifiedInfo(fresh);
                    })
                    .catch(() => {});
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Kembali ke Pendaftaran Ujian
            </button>
            <button
              type="button"
              onClick={onExitToWelcome}
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </main>
    );
  }

  // --- STATE 2: ACTIVE EXAM WORKSPACE ---
  if (participant) {
    const starterCode =
      participant.paket.starterCode[participant.bahasa] ??
      participant.paket.starterCode.python ??
      '';

    return (
      <div>
        {!isFullscreen && (
          <div className="flex flex-wrap items-center justify-center gap-3 bg-amber-600 px-6 py-2.5 text-center text-xs font-semibold text-white">
            <span>
              Peringatan: Layar penuh wajib aktif selama ujian
              {violations > 0 ? ` (${violations}/3 peringatan pelanggaran)` : ''}.
            </span>
            <button
              type="button"
              onClick={() => void onRequestFullscreen()}
              className="rounded-md bg-white/20 px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-white/30"
            >
              Kembali ke Layar Penuh
            </button>
          </div>
        )}

        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-4 pb-[45vh] sm:px-6 lg:pb-4">
          {/* Exam Header & Timer Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span className="font-semibold text-blue-700">Sesi Ujian Aktif</span>
                <span aria-hidden="true">·</span>
                <span>
                  {participant.nama} ({participant.nis})
                </span>
                <span aria-hidden="true">·</span>
                <span>{participant.kelas}</span>
                <span aria-hidden="true">·</span>
                <span>Python 3</span>
              </div>
              <h1 className="mt-0.5 text-base font-bold text-slate-900">
                {participant.paket.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <ShieldAlert
                  className={`h-4 w-4 ${violations > 0 ? 'text-red-600' : 'text-emerald-600'}`}
                  aria-hidden="true"
                />
                <span>
                  Pengawasan: {violations === 0 ? 'Aman' : `${violations} Peringatan`}
                </span>
              </div>

              <div className="flex items-center gap-2 border-l border-slate-200 pl-4 font-mono text-base font-semibold tabular-nums text-slate-900">
                <Clock
                  className={`h-4 w-4 ${secondsLeft <= 300 ? 'text-red-600' : 'text-blue-700'}`}
                  aria-hidden="true"
                />
                <span>{formatTimer(secondsLeft)}</span>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitConfirm(true)}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:bg-slate-300"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSubmitting ? 'Menilai & Mengumpulkan...' : 'Selesai & Kumpulkan'}</span>
              </button>
            </div>
          </div>

          {/* Exam Problem Description & Sample I/O */}
          {submitError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900"
            >
              <span>{submitError}</span>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowSubmitConfirm(true)}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                Coba Kumpulkan Lagi
              </button>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <p className="text-xs font-semibold text-slate-900">Soal & Ketentuan Program</p>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">
                  {participant.paket.description}
                </p>
                {participant.paket.instructions.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                    {participant.paket.instructions.map((ins, idx) => (
                      <li key={idx}>{ins}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Contoh Input</p>
                  <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-100 p-2 font-mono text-xs text-slate-800">
                    {participant.paket.sampleInput || '-'}
                  </pre>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Contoh Output</p>
                  <pre className="mt-1 whitespace-pre-wrap rounded bg-slate-100 p-2 font-mono text-xs text-slate-800">
                    {participant.paket.sampleOutput || '-'}
                  </pre>
                </div>
              </div>
            </div>
          </div>

          {/* Dark Interactive Python 3.12 Compiler */}
          <PythonCompilerView
            key={`${participant.nis}-${participant.paket.id}-${participant.startedAt}`}
            examMode
            authSession={authSession}
            violations={violations}
            initialCode={sessionInitialCode || starterCode}
            resetCode={starterCode}
            examLocked={isSubmitting}
            blockClipboard={blockClipboard}
            allowVisualize={allowDebugInExam}
            onCodeChange={(c) => {
              latestCodeRef.current = c;
              if (syncTimerRef.current !== null) {
                window.clearTimeout(syncTimerRef.current);
              }
              syncTimerRef.current = window.setTimeout(() => {
                syncTimerRef.current = null;
                syncExamStateToServer(false);
              }, 4500);
            }}
            onClipboardViolation={(action) => {
              recordViolation('Pelanggaran Clipboard', action);
            }}
          />
        </div>

        {/* Alert Peringatan Pelanggaran (Pelanggaran ke-1 s/d ke-3) */}
        {violationAlert && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="exam-violation-alert-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="exam-violation-alert-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Peringatan Pelanggaran ({violationAlert.count}/3)
                  </h2>
                  <p className="mt-1 text-xs font-semibold text-amber-800">
                    {violationAlert.label}
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {violationAlert.detail}
                  </p>
                  <p className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                    Perhatian: Apabila Anda melakukan pelanggaran ke-4, sesi ujian akan langsung{' '}
                    <strong>dikunci otomatis</strong> dan hanya dapat dibuka oleh pengawas/admin.
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={async () => {
                    if (autoFullscreen && (!isFullscreen || violationAlert.needsFullscreen)) {
                      await onRequestFullscreen();
                    }
                    setViolationAlert(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800"
                >
                  {autoFullscreen && (!isFullscreen || violationAlert.needsFullscreen) ? (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Kembali ke Layar Penuh &amp; Lanjut</span>
                    </>
                  ) : (
                    <span>Mengerti &amp; Lanjut Ujian</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Konfirmasi Selesai & Kumpulkan */}
        {showSubmitConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="exam-submit-confirm-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2
                    id="exam-submit-confirm-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Konfirmasi Selesai &amp; Kumpulkan
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    Apakah Anda yakin ingin mengakhiri sesi ujian dan mengumpulkan jawaban sekarang?
                    Setelah dikumpulkan, jawaban akan langsung dinilai dan Anda tidak dapat mengubah
                    kode kembali.
                  </p>
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <div className="flex items-center justify-between">
                      <span>Sisa Waktu:</span>
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        {formatTimer(secondsLeft)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowSubmitConfirm(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => {
                    setShowSubmitConfirm(false);
                    void finalizeExam({
                      terminated: false,
                      reason: 'Dikumpulkan oleh peserta',
                      code: latestCodeRef.current,
                      violationCount: violations,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:bg-slate-300"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSubmitting ? 'Mengumpulkan...' : 'Ya, Kumpulkan Sekarang'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- STATE 3: EXAM LOBBY & SECURITY BRIEFING ---
  return (
    <main className="mx-auto max-w-[1140px] px-6 py-10">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Participant Verification & Package Picker */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <p className="text-xs font-semibold text-blue-700">Ujian Berbasis Web · Pengawasan Ketat</p>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
            Persiapan Masuk Ruang Ujian
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Verifikasi identitas siswa menggunakan NIS terdaftar (misal <span className="font-mono font-semibold text-slate-800">2026004</span> atau <span className="font-mono font-semibold text-slate-800">2026006</span>), lalu pilih paket ujian dan bahasa pemrograman.
          </p>

          <div className="mt-6 space-y-5">
            <div>
              <label htmlFor="exam-nis" className="block text-xs font-semibold text-slate-700">
                Nomor Induk Siswa (NIS)
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="exam-nis"
                  type="text"
                  value={nisInput}
                  onChange={(e) => {
                    setNisInput(e.target.value);
                    setVerifiedInfo(null);
                    setVerifyError('');
                  }}
                  placeholder="Contoh: 2026004"
                  className="h-10 flex-1 rounded-lg border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={handleVerifyNis}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-4 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 hover:bg-slate-100"
                >
                  <UserCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>{isVerifying ? 'Memeriksa...' : 'Cek NIS'}</span>
                </button>
              </div>
            </div>

            {verifiedInfo && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs text-emerald-900">
                <div>
                  <span className="font-semibold">Terverifikasi:</span> {verifiedInfo.nama} ·{' '}
                  {verifiedInfo.kelas} · Status: <strong>{verifiedInfo.status}</strong>
                </div>
                {verifiedInfo.status !== 'Selesai' &&
                  ((typeof verifiedInfo.sisaWaktuDetik === 'number' &&
                    verifiedInfo.sisaWaktuDetik > 0) ||
                    Boolean(verifiedInfo.kodeTerakhir?.trim())) && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-blue-800">
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        Sesi Dilanjutkan
                        {typeof verifiedInfo.sisaWaktuDetik === 'number' &&
                        verifiedInfo.sisaWaktuDetik > 0
                          ? ` · Sisa waktu ${formatTimer(verifiedInfo.sisaWaktuDetik)}`
                          : ''}
                      </span>
                      {verifiedInfo.kodeTerakhir?.trim() && (
                        <span>· Kode terakhir tersimpan di server</span>
                      )}
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="exam-nama" className="block text-xs font-semibold text-slate-700">
                  Nama Lengkap Siswa
                </label>
                <input
                  id="exam-nama"
                  type="text"
                  value={namaInput}
                  onChange={(e) => setNamaInput(e.target.value)}
                  placeholder="Otomatis terisi setelah Cek NIS"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="exam-kelas" className="block text-xs font-semibold text-slate-700">
                  Kelas
                </label>
                <input
                  id="exam-kelas"
                  type="text"
                  value={kelasInput}
                  readOnly={authSession?.role === 'student'}
                  onChange={(e) => setKelasInput(e.target.value)}
                  placeholder="Contoh: XI IPA 2"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 read-only:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            <div>
              <label htmlFor="exam-paket" className="block text-xs font-semibold text-slate-700">
                Paket Soal Ujian {kelasInput ? `(Kelas ${kelasInput})` : ''}
              </label>
              {activePackages.length > 0 ? (
                <select
                  id="exam-paket"
                  value={selectedPaketId}
                  onChange={(e) => setSelectedPaketId(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  {activePackages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.durationMinutes} menit)
                    </option>
                  ))}
                </select>
              ) : (
                <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  Belum ada paket soal ujian yang diaktifkan untuk kelas{' '}
                  <strong>{kelasInput || 'Anda'}</strong>. Hubungi guru/admin untuk mengaktifkan soal ujian pada menu Kelola Soal.
                </div>
              )}
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700">Bahasa Pemrograman</span>
              <div className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setSelectedLanguage('python')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                    selectedLanguage === 'python'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Python 3
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLanguage('cpp')}
                  className={`rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                    selectedLanguage === 'cpp'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  C++ 17
                </button>
              </div>
            </div>

            {Boolean(selectedPaket?.tokenRequired || examSettings?.examTokenRequired) && (
              <div>
                <label htmlFor="exam-access-token" className="block text-xs font-semibold text-slate-700">
                  Token Masuk Ujian (Dari Guru / Pengawas)
                </label>
                <input
                  id="exam-access-token"
                  type="text"
                  value={examTokenInput}
                  onChange={(e) => {
                    setExamTokenInput(e.target.value.toUpperCase());
                    setVerifyError('');
                  }}
                  placeholder="Masukkan kode token ujian, misal: K8M4P2"
                  className="mt-1.5 h-10 w-full rounded-lg border border-blue-300 bg-blue-50/40 px-3 font-mono text-sm font-bold tracking-widest text-slate-900 uppercase focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}

            {verifyError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {verifyError}
              </div>
            )}

            <button
              type="button"
              onClick={handleStartExam}
              disabled={activePackages.length === 0}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
              <span>Aktifkan Layar Penuh &amp; Mulai Ujian</span>
            </button>
          </div>
        </section>

        {/* Right: Strict Anti-Cheat Rules Briefing */}
        <aside className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center gap-2.5 text-slate-900">
            <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h2 className="text-base font-bold">Sistem Keamanan & Integritas Ujian</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Untuk menjaga kejujuran akademik di laboratorium komputer sekolah, sistem keamanan berikut aktif otomatis begitu ujian dimulai:
          </p>

          <ul className="mt-5 space-y-4 text-sm text-slate-700">
            <li className="flex items-start gap-3">
              <Maximize2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span>
                <strong>Layar Penuh Otomatis:</strong> Peramban langsung masuk mode layar penuh. Keluar dari layar penuh (ESC) sebelum mengumpulkan jawaban dianggap pelanggaran.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <strong>Anti Pindah Tab & Fokus:</strong> Berpindah tab, membuka aplikasi lain, atau meminimalkan jendela langsung memicu peringatan dan <strong>menghentikan sesi ujian otomatis</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" aria-hidden="true" />
              <span>
                <strong>Blokir Copy-Paste & DevTools:</strong> Aksi menyalin/menempel kode eksternal, klik kanan, dan pintasan Inspect diblokir serta dicatat di Log Aktivitas Pengawas.
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </main>
  );
}
