import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Route,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  TrendingUp,
  Unlock,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ActivityLogEntry,
  CodeSubmission,
  ExamPackage,
  ExamSettings,
  Language,
  LearningModule,
  RoadmapProgressEntry,
  StudentRecord,
  TestCase,
  UiPreviewPayload,
} from '../types';
import {
  startBrowserPythonInteractive,
  type BrowserPythonController,
  type BrowserUiOptions,
} from '../utils/browserPython';
import {
  triggerCrossTabSyncNotice,
  useRealtimeSync,
  useRealtimeSyncStatus,
} from '../utils/realtimeSync';
import AiGradingPanel, { type AiGradeRecommendation } from './AiGradingPanel';
import StudentPreviewModal, { type StudentPreviewTarget } from './StudentPreviewModal';
import UiPreviewPanel from './UiPreviewPanel';

interface AdminDashboardProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onConfigUpdated: () => void;
  onOpenCompiler?: () => void;
  onLogout?: () => void;
}

type AdminSection =
  | 'overview'
  | 'exam-monitor'
  | 'submissions'
  | 'questions'
  | 'grades'
  | 'students'
  | 'roadmap'
  | 'live'
  | 'logs'
  | 'settings';
type QuestionKind = 'exam' | 'module';

interface LiveStudentPresence {
  nis: string;
  nama: string;
  kelas: string;
  view: 'roadmap' | 'module' | 'exam' | 'compiler';
  moduleId?: string;
  moduleTitle?: string;
  runStatus?: 'idle' | 'running' | 'waiting_input' | 'success' | 'error';
  codeLines?: number;
  codeSnippet?: string;
  completedCount: number;
  totalModules: number;
  examStage?: 'lobby' | 'active' | 'finished' | 'locked';
  examSecondsLeft?: number;
  examViolations?: number;
  isFullscreen?: boolean;
  tabVisible: boolean;
  startedAt: string;
  moduleStartedAt?: string;
  lastSeen: string;
  secondsSinceSeen: number;
  status: 'online' | 'idle';
}

function formatExamClock(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '-';
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function TablePagination({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
}: {
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  if (totalItems === 0) return null;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  const pageNumbers: Array<number | 'ellipsis'> = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (safePage > 3) pageNumbers.push('ellipsis');
    const from = Math.max(2, safePage - 1);
    const to = Math.min(totalPages - 1, safePage + 1);
    for (let i = from; i <= to; i++) pageNumbers.push(i);
    if (safePage < totalPages - 2) pageNumbers.push('ellipsis');
    pageNumbers.push(totalPages);
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
      <div className="flex flex-wrap items-center gap-3">
        <span>
          Menampilkan <strong className="text-slate-900">{startIdx}–{endIdx}</strong> dari{' '}
          <strong className="text-slate-900">{totalItems}</strong> data
        </span>
        <label className="inline-flex items-center gap-1.5">
          <span>Per halaman:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="h-7 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800"
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            className="h-7 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Sebelumnya
          </button>
          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-slate-400">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`h-7 min-w-[1.75rem] rounded-md px-2 text-xs font-semibold transition-colors ${
                  item === safePage
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item}
              </button>
            ),
          )}
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            className="h-7 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
          >
            Berikutnya
          </button>
        </div>
      )}
    </div>
  );
}

function formatRelativeSeconds(seconds: number): string {
  if (seconds < 10) return 'Baru saja';
  if (seconds < 60) return `${seconds} dtk lalu`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem > 0 ? `${mins} mnt ${rem} dtk lalu` : `${mins} mnt lalu`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
    reader.readAsDataURL(file);
  });
}

const DEFAULT_EXAM_DRAFT: Omit<ExamPackage, 'id'> = {
  title: '',
  grade: 'Kelas XI',
  targetClasses: [],
  targetStudents: [],
  accessToken: '',
  durationMinutes: 45,
  active: true,
  description: '',
  instructions: ['Baca input sesuai format.', 'Cetak hasil perhitungan dengan tepat.'],
  sampleInput: '10\n20',
  sampleOutput: '30',
  starterCode: {
    python: '# Tulis jawaban Python di sini\na = int(input())\nb = int(input())\nprint(a + b)\n',
    cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int a, b;\n    cin >> a >> b;\n    cout << a + b << endl;\n    return 0;\n}\n',
  },
  testCases: [
    { id: 'tc-1', label: 'Kasus Uji 1', input: '10\n20', expectedOutput: '30' },
  ],
};

const DEFAULT_MODULE_DRAFT: Omit<LearningModule, 'id'> = {
  order: 1,
  title: '',
  grade: 'Kelas X',
  topic: 'Algoritma Dasar',
  duration: '20 menit',
  description: '',
  material: '',
  objective: '',
  hints: ['Pecah masalah menjadi langkah input, proses, dan output.'],
  sampleInput: '5',
  starterCode: {
    python: '# Latihan Python\nn = int(input())\nprint(n * 2)\n',
    cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    int n;\n    cin >> n;\n    cout << n * 2 << endl;\n    return 0;\n}\n',
  },
  testCases: [{ id: 'tc-1', label: 'Uji 1', input: '5', expectedOutput: '10' }],
};

export default function AdminDashboard({
  token,
  onTokenChange,
  onConfigUpdated,
  onOpenCompiler,
  onLogout,
}: AdminDashboardProps) {
  // Auth state
  const [authStatus, setAuthStatus] = useState<{
    loaded: boolean;
    isConfigured: boolean;
    isEnvManaged: boolean;
  }>({ loaded: false, isConfigured: false, isEnvManaged: false });
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Navigation & data state
  const [section, setSection] = useState<AdminSection>('overview');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [submissions, setSubmissions] = useState<CodeSubmission[]>([]);
  const [examPackages, setExamPackages] = useState<ExamPackage[]>([]);
  const [learningModules, setLearningModules] = useState<LearningModule[]>([]);
  const [settings, setSettings] = useState<ExamSettings>({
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
    showExamResultDirectly: true,
  });

  const [loadingData, setLoadingData] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!banner) return;
    const delay = banner.type === 'error' ? 5000 : 3000;
    const timer = window.setTimeout(() => {
      setBanner(null);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [banner]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [kkmFilter, setKkmFilter] = useState<'all' | 'pass' | 'remedial' | 'ungraded'>('all');

  // Roadmap progress state
  const [roadmapProgress, setRoadmapProgress] = useState<RoadmapProgressEntry[]>([]);
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapSearch, setRoadmapSearch] = useState('');
  const [roadmapClassFilter, setRoadmapClassFilter] = useState('ALL');
  const [inspectingRoadmapStudent, setInspectingRoadmapStudent] = useState<RoadmapProgressEntry | null>(null);
  const [roadmapActionLoading, setRoadmapActionLoading] = useState<Record<string, boolean>>({});
  const [moduleGradeInput, setModuleGradeInput] = useState<Record<string, string>>({});
  const [savingModuleGrade, setSavingModuleGrade] = useState<Record<string, boolean>>({});
  const [logSeverityFilter, setLogSeverityFilter] = useState<
    'all' | 'critical' | 'warning' | 'normal'
  >('all');

  // Question editor state
  const [questionKind, setQuestionKind] = useState<QuestionKind>('exam');
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examDraft, setExamDraft] = useState<Omit<ExamPackage, 'id'> | null>(null);
  const [examStudentSearch, setExamStudentSearch] = useState('');
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [moduleDraft, setModuleDraft] = useState<Omit<LearningModule, 'id'> | null>(null);
  const [moduleUnlockClassFilter, setModuleUnlockClassFilter] = useState('ALL');
  const [moduleUnlockStudentSearch, setModuleUnlockStudentSearch] = useState('');
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<StudentPreviewTarget | null>(null);

  // Student CRUD & Grade state
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newNis, setNewNis] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newKelas, setNewKelas] = useState('XII IPA 1');
  const [newBahasa, setNewBahasa] = useState<Language>('python');

  const [editingStudentNis, setEditingStudentNis] = useState<string | null>(null);
  const [editStudentForm, setEditStudentForm] = useState<{
    nama: string;
    kelas: string;
    bahasa: Language;
  }>({ nama: '', kelas: '', bahasa: 'python' });

  const [editingGradeNis, setEditingGradeNis] = useState<string | null>(null);
  const [editGradeVal, setEditGradeVal] = useState('');
  const [inspectingStudent, setInspectingStudent] = useState<StudentRecord | null>(null);

  // Student code submissions review & grading state
  const [selectedSubmissionIds, setSelectedSubmissionIds] = useState<string[]>([]);
  const [submissionStatusFilter, setSubmissionStatusFilter] = useState<
    'all' | 'Sukses' | 'Error' | 'ungraded'
  >('all');
  const [inspectingSubmission, setInspectingSubmission] = useState<CodeSubmission | null>(null);
  const [subScoreInput, setSubScoreInput] = useState('');
  const [subNoteInput, setSubNoteInput] = useState('');
  const [savingSubmissionGrade, setSavingSubmissionGrade] = useState(false);
  const [copiedSubCode, setCopiedSubCode] = useState(false);
  const [testRunStatus, setTestRunStatus] = useState<
    'idle' | 'running' | 'waiting_input' | 'success' | 'error'
  >('idle');
  const [testRunSegments, setTestRunSegments] = useState<
    Array<{ id: number; kind: 'stdout' | 'stderr' | 'info'; text: string }>
  >([]);
  const [testRunElapsedMs, setTestRunElapsedMs] = useState(0);
  const [testRunPrompt, setTestRunPrompt] = useState<string | null>(null);
  const [testRunInputVal, setTestRunInputVal] = useState('');
  const [testRunUiPreview, setTestRunUiPreview] = useState<UiPreviewPayload | null>(null);
  const [testRunUiUpdating, setTestRunUiUpdating] = useState(false);
  const [testRunStatusDetail, setTestRunStatusDetail] = useState('');

  // AI-assisted grading recommendation state
  const [aiGradeLoading, setAiGradeLoading] = useState(false);
  const [aiRecommendation, setAiRecommendation] = useState<AiGradeRecommendation | null>(null);
  const [aiGradeError, setAiGradeError] = useState<string | null>(null);

  // AI-assisted grading for scheduled exam (inspectingStudent)
  const [examAiLoading, setExamAiLoading] = useState(false);
  const [examAiRec, setExamAiRec] = useState<AiGradeRecommendation | null>(null);
  const [examAiError, setExamAiError] = useState<string | null>(null);
  const [applyingExamAiGrade, setApplyingExamAiGrade] = useState(false);

  // AI-assisted grading for roadmap module (inspectingRoadmapStudent)
  const [inspectingRoadmapModuleId, setInspectingRoadmapModuleId] = useState<string | null>(null);
  const [roadmapManualCode, setRoadmapManualCode] = useState('');
  const [roadmapAiLoading, setRoadmapAiLoading] = useState(false);
  const [roadmapAiRec, setRoadmapAiRec] = useState<AiGradeRecommendation | null>(null);
  const [roadmapAiError, setRoadmapAiError] = useState<string | null>(null);

  // Live student presence monitor state
  const [livePresence, setLivePresence] = useState<LiveStudentPresence[]>([]);
  const [livePresenceLoading, setLivePresenceLoading] = useState(false);
  const [livePresenceUpdatedAt, setLivePresenceUpdatedAt] = useState<string | null>(null);
  const [liveSearch, setLiveSearch] = useState('');
  const [liveClassFilter, setLiveClassFilter] = useState('ALL');
  const [liveViewFilter, setLiveViewFilter] = useState<'all' | 'module' | 'roadmap'>('all');
  const [examMonitorSearch, setExamMonitorSearch] = useState('');
  const [examMonitorClassFilter, setExamMonitorClassFilter] = useState('ALL');
  const [examMonitorStageFilter, setExamMonitorStageFilter] = useState<
    'all' | 'active' | 'lobby' | 'finished' | 'locked'
  >('all');
  const [inspectingLiveStudent, setInspectingLiveStudent] = useState<LiveStudentPresence | null>(
    null,
  );

  // Server AI configuration status
  const [aiStatus, setAiStatus] = useState<{
    configured: boolean;
    source: 'env' | 'settings' | 'none';
    model: string;
  }>({ configured: false, source: 'none', model: 'gemini-3.5-flash-lite' });
  const [geminiApiKeyInput, setGeminiApiKeyInput] = useState('');
  const [savingAiKey, setSavingAiKey] = useState(false);

  const testSessionIdRef = useRef<string | null>(null);
  const testEventSourceRef = useRef<EventSource | null>(null);
  const testBrowserRunnerRef = useRef<BrowserPythonController | null>(null);
  const testUseFallbackRef = useRef(false);
  const testUiSessionKeyRef = useRef(`admin-ui-${Date.now()}`);
  const testSegmentSeqRef = useRef(1);
  const testRunStartRef = useRef(0);

  // Confirmation toggles (avoid window.confirm)
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [confirmResetRoadmap, setConfirmResetRoadmap] = useState<{
    nis: string;
    nama: string;
  } | null>(null);
  const [confirmDeleteSubmission, setConfirmDeleteSubmission] = useState<
    | { mode: 'single'; sub: CodeSubmission }
    | { mode: 'bulk'; count: number }
    | null
  >(null);
  const [deletingSubmission, setDeletingSubmission] = useState(false);

  // Pagination states for large tables
  const [submissionsPage, setSubmissionsPage] = useState(1);
  const [submissionsPageSize, setSubmissionsPageSize] = useState(20);
  const [roadmapPage, setRoadmapPage] = useState(1);
  const [roadmapPageSize, setRoadmapPageSize] = useState(20);
  const [gradesPage, setGradesPage] = useState(1);
  const [gradesPageSize, setGradesPageSize] = useState(20);
  const [studentsPage, setStudentsPage] = useState(1);
  const [studentsPageSize, setStudentsPageSize] = useState(20);
  const [logsPage, setLogsPage] = useState(1);
  const [logsPageSize, setLogsPageSize] = useState(20);

  // Settings password change state
  const [savingSettings, setSavingSettings] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadLivePresence = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) setLivePresenceLoading(true);
      try {
        const resp = await fetch(`/api/admin/presence?_t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          presence?: LiveStudentPresence[];
          serverTime?: string;
        };
        const list = Array.isArray(data.presence) ? data.presence : [];
        setLivePresence(list);
        setLivePresenceUpdatedAt(data.serverTime ?? new Date().toISOString());
        setInspectingLiveStudent((prev) =>
          prev ? list.find((item) => item.nis === prev.nis) ?? prev : null,
        );
      } catch {
        // Abaikan error sementara saat polling presence
      } finally {
        if (!silent) setLivePresenceLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (!token) {
      setLivePresence([]);
      return;
    }
    const isLiveSection = section === 'live' || section === 'exam-monitor';
    void loadLivePresence(!isLiveSection);
    if (!isLiveSection) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLivePresence(true);
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [token, section, loadLivePresence]);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((d) =>
        setAuthStatus({
          loaded: true,
          isConfigured: Boolean(d.isConfigured),
          isEnvManaged: Boolean(d.isEnvManaged),
        }),
      )
      .catch(() =>
        setAuthStatus({ loaded: true, isConfigured: false, isEnvManaged: false }),
      );
  }, []);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }, [token]);

  const onTokenChangeRef = useRef(onTokenChange);
  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  const syncStatus = useRealtimeSyncStatus(Boolean(token));

  const loadAdminOverview = useCallback(
    async (options?: { silent?: boolean; includeSettings?: boolean }) => {
      if (!token) return;
      const silent = Boolean(options?.silent);
      const includeSettings = options?.includeSettings ?? true;
      if (!silent) {
        setLoadingData(true);
      }
      try {
        const resp = await fetch(`/api/admin/overview?_t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (resp.status === 401) {
          onTokenChangeRef.current(null);
          return;
        }
        if (!resp.ok) return;
        const data = await resp.json();
        const nextSubmissions: CodeSubmission[] = Array.isArray(data.submissions)
          ? data.submissions
          : [];
        setStudents(Array.isArray(data.students) ? data.students : []);
        setLogs(Array.isArray(data.logs) ? data.logs : []);
        setSubmissions(nextSubmissions);
        setInspectingSubmission((prev) =>
          prev ? nextSubmissions.find((s) => s.id === prev.id) ?? null : null,
        );
        setExamPackages(Array.isArray(data.examPackages) ? data.examPackages : []);
        setLearningModules(Array.isArray(data.learningModules) ? data.learningModules : []);
        if (data.examSettings && includeSettings) {
          setSettings(data.examSettings);
        }
        if (data.aiStatus) {
          setAiStatus(data.aiStatus);
        }
      } catch {
        if (!silent) {
          setBanner({ type: 'error', text: 'Gagal memuat data admin dari server.' });
        }
      } finally {
        if (!silent) {
          setLoadingData(false);
        }
      }
    },
    [token],
  );

  useEffect(() => {
    if (token) {
      void loadAdminOverview();
    }
  }, [token, loadAdminOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const endpoint = authStatus.isConfigured ? '/api/auth/login' : '/api/auth/setup';
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setAuthError(data.error || 'Autentikasi gagal.');
        return;
      }
      setPasscode('');
      setAuthStatus((prev) => ({ ...prev, isConfigured: true }));
      onTokenChange(data.token);
    } catch {
      setAuthError('Gagal menghubungi server autentikasi.');
    } finally {
      setAuthLoading(false);
    }
  };

  const appendTestSegment = useCallback(
    (kind: 'stdout' | 'stderr' | 'info', text: string) => {
      if (!text) return;
      const nextId = testSegmentSeqRef.current++;
      setTestRunSegments((prev) => [...prev, { id: nextId, kind, text }]);
    },
    [],
  );

  const closeTestRunStream = useCallback(async (stopBackend = false) => {
    if (testEventSourceRef.current) {
      testEventSourceRef.current.close();
      testEventSourceRef.current = null;
    }
    if (testBrowserRunnerRef.current) {
      testBrowserRunnerRef.current.stop();
      testBrowserRunnerRef.current = null;
    }
    const activeId = testSessionIdRef.current;
    testSessionIdRef.current = null;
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
      void closeTestRunStream(true);
    };
  }, [closeTestRunStream]);

  const resetTestRunState = useCallback(async () => {
    await closeTestRunStream(true);
    setTestRunStatus('idle');
    setTestRunSegments([]);
    setTestRunElapsedMs(0);
    setTestRunPrompt(null);
    setTestRunInputVal('');
    setTestRunUiPreview(null);
    setTestRunUiUpdating(false);
    setTestRunStatusDetail('');
  }, [closeTestRunStream]);

  const runTestInBrowserPython = useCallback(
    (source: string, uiOptions?: BrowserUiOptions) => {
      testBrowserRunnerRef.current = startBrowserPythonInteractive(
        source,
        {
          onStatus: (msg) => setTestRunStatusDetail(msg),
          onStdout: (text) => appendTestSegment('stdout', text),
          onStderr: (text) => appendTestSegment('stderr', text),
          onUiRender: (payload) => {
            setTestRunUiPreview(payload);
            setTestRunUiUpdating(false);
          },
          onInputRequest: (prompt) => {
            setTestRunPrompt(prompt);
            setTestRunInputVal('');
            setTestRunStatus('waiting_input');
          },
          onDone: (res) => {
            testBrowserRunnerRef.current = null;
            setTestRunStatusDetail('');
            setTestRunUiUpdating(false);
            setTestRunPrompt(null);
            setTestRunElapsedMs(res.executionTimeMs);
            if (res.stopped) {
              appendTestSegment('info', '\n[Program dihentikan oleh guru]\n');
              setTestRunStatus('error');
            } else {
              setTestRunStatus(res.success ? 'success' : 'error');
            }
          },
        },
        uiOptions,
      );
    },
    [appendTestSegment],
  );

  const handleRunSubmittedCode = async (sourceOverride?: string) => {
    const source =
      typeof sourceOverride === 'string'
        ? sourceOverride
        : (inspectingSubmission?.code ?? '');
    if (typeof sourceOverride !== 'string' && !inspectingSubmission) return;
    await closeTestRunStream(true);
    setTestRunSegments([]);
    setTestRunUiPreview(null);
    setTestRunUiUpdating(false);
    testUiSessionKeyRef.current = `admin-ui-${Date.now()}`;
    setTestRunPrompt(null);
    setTestRunInputVal('');
    setTestRunStatusDetail('');

    if (!source.trim()) {
      appendTestSegment('stderr', 'Kode program kosong dan tidak dapat dijalankan.\n');
      setTestRunStatus('error');
      return;
    }

    testRunStartRef.current = Date.now();
    setTestRunElapsedMs(0);
    setTestRunStatus('running');

    if (testUseFallbackRef.current) {
      runTestInBrowserPython(source, {
        uiSessionKey: testUiSessionKeyRef.current,
        resetUiSession: true,
      });
      return;
    }

    try {
      const resp = await fetch('/api/compile/interactive/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: source,
          enabledLibraries: [],
          customLibraries: [],
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        fallbackBrowserPython?: boolean;
        sessionId?: string;
        error?: string;
      };

      if (resp.ok && data.fallbackBrowserPython) {
        testUseFallbackRef.current = true;
        runTestInBrowserPython(source, {
          uiSessionKey: testUiSessionKeyRef.current,
          resetUiSession: true,
        });
        return;
      }

      if (!resp.ok || !data.sessionId) {
        if (resp.status >= 500) {
          testUseFallbackRef.current = true;
          runTestInBrowserPython(source, {
            uiSessionKey: testUiSessionKeyRef.current,
            resetUiSession: true,
          });
          return;
        }
        appendTestSegment('stderr', data.error || 'Gagal menjalankan kode siswa.\n');
        setTestRunStatus('error');
        return;
      }

      const sessionId = String(data.sessionId);
      testSessionIdRef.current = sessionId;

      const es = new EventSource(`/api/compile/interactive/stream/${encodeURIComponent(sessionId)}`);
      testEventSourceRef.current = es;

      es.addEventListener('stdout', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { text?: string };
          if (payload.text) appendTestSegment('stdout', payload.text);
        } catch {
          // Ignore malformed chunk
        }
      });

      es.addEventListener('stderr', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { text?: string };
          if (payload.text) appendTestSegment('stderr', payload.text);
        } catch {
          // Ignore malformed chunk
        }
      });

      es.addEventListener('ui', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as UiPreviewPayload;
          if (payload && Array.isArray(payload.components)) {
            setTestRunUiPreview(payload);
            setTestRunUiUpdating(false);
          }
        } catch {
          // Ignore malformed UI payload
        }
      });

      es.addEventListener('ui_ready', () => {
        setTestRunUiUpdating(false);
        setTestRunElapsedMs(Math.max(1, Date.now() - testRunStartRef.current));
        setTestRunStatus('success');
      });

      es.addEventListener('input_request', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { prompt?: string };
          setTestRunPrompt(payload.prompt ?? '');
          setTestRunInputVal('');
          setTestRunStatus('waiting_input');
        } catch {
          // Ignore malformed event
        }
      });

      es.addEventListener('done', (event) => {
        try {
          const payload = JSON.parse((event as MessageEvent).data) as {
            success?: boolean;
            executionTimeMs?: number;
            timedOut?: boolean;
          };
          setTestRunElapsedMs(payload.executionTimeMs ?? 0);
          setTestRunPrompt(null);
          setTestRunUiUpdating(false);
          if (payload.timedOut) {
            appendTestSegment('stderr', '\nProgram dihentikan karena melebihi batas waktu eksekusi.\n');
          }
          setTestRunStatus(payload.success ? 'success' : 'error');
        } catch {
          setTestRunStatus('error');
        } finally {
          void closeTestRunStream(false);
        }
      });

      es.onerror = () => {
        setTestRunPrompt(null);
        setTestRunUiUpdating(false);
        setTestRunStatus((prev) => (prev === 'running' || prev === 'waiting_input' ? 'error' : prev));
        void closeTestRunStream(false);
      };
    } catch {
      testUseFallbackRef.current = true;
      runTestInBrowserPython(source, {
        uiSessionKey: testUiSessionKeyRef.current,
        resetUiSession: true,
      });
    }
  };

  const handleStopSubmittedCodeRun = async () => {
    await closeTestRunStream(true);
    setTestRunPrompt(null);
    setTestRunUiUpdating(false);
    appendTestSegment('info', '\n[Program dihentikan oleh guru]\n');
    setTestRunStatus('error');
  };

  const handleSubmitTestInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (testRunPrompt === null) return;
    const valueToSend = testRunInputVal;
    appendTestSegment('stdout', `${testRunPrompt}${valueToSend}\n`);
    setTestRunPrompt(null);
    setTestRunInputVal('');
    setTestRunStatus('running');

    if (testBrowserRunnerRef.current) {
      testBrowserRunnerRef.current.submitInput(valueToSend);
      return;
    }

    const activeId = testSessionIdRef.current;
    if (!activeId) return;
    try {
      const resp = await fetch('/api/compile/interactive/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeId, input: valueToSend }),
      });
      if (!resp.ok) {
        appendTestSegment('stderr', '\nGagal mengirim input ke sesi program.\n');
        setTestRunStatus('error');
      }
    } catch {
      appendTestSegment('stderr', '\nKoneksi ke terminal program terputus.\n');
      setTestRunStatus('error');
    }
  };

  const handleTestUiStreamlitAction = async (
    nextWidgetValues: Record<string, unknown>,
    clickedButtonId: string | null,
  ) => {
    if (!inspectingSubmission) return;
    setTestRunUiUpdating(true);
    if (testUseFallbackRef.current) {
      runTestInBrowserPython(inspectingSubmission.code || '', {
        uiSessionKey: testUiSessionKeyRef.current,
        widgetValues: nextWidgetValues,
        clickedButton: clickedButtonId,
        resetUiSession: false,
      });
      return;
    }
    const activeId = testSessionIdRef.current;
    if (!activeId) {
      setTestRunUiUpdating(false);
      return;
    }
    try {
      await fetch('/api/compile/interactive/ui-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeId,
          action: 'rerun',
          widgetValues: nextWidgetValues,
          clickedButton: clickedButtonId,
          resetSession: false,
        }),
      });
    } catch {
      setTestRunUiUpdating(false);
    }
  };

  const handleTestUiGradioAction = async (
    nextWidgetValues: Record<string, unknown>,
    handlerId: string,
    inputIds: string[],
  ) => {
    if (!inspectingSubmission) return;
    setTestRunUiUpdating(true);
    const args = inputIds.map((id) => nextWidgetValues[id]);
    if (testUseFallbackRef.current) {
      runTestInBrowserPython(inspectingSubmission.code || '', {
        uiSessionKey: testUiSessionKeyRef.current,
        widgetValues: nextWidgetValues,
        resetUiSession: false,
        gradioAction: { handlerId, args },
      });
      return;
    }
    const activeId = testSessionIdRef.current;
    if (!activeId) {
      setTestRunUiUpdating(false);
      return;
    }
    try {
      await fetch('/api/compile/interactive/ui-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: activeId,
          action: 'gradio',
          widgetValues: nextWidgetValues,
          resetSession: false,
          gradioAction: { handlerId, args },
        }),
      });
    } catch {
      setTestRunUiUpdating(false);
    }
  };

  const handleCloseInspectSubmission = () => {
    void resetTestRunState();
    setInspectingSubmission(null);
    setAiRecommendation(null);
    setAiGradeError(null);
    setAiGradeLoading(false);
  };

  const handleOpenInspectSubmission = (sub: CodeSubmission) => {
    void resetTestRunState();
    setInspectingSubmission(sub);
    setSubScoreInput(sub.nilaiGuru !== null ? String(sub.nilaiGuru) : '');
    setSubNoteInput(sub.catatanGuru ?? '');
    setCopiedSubCode(false);
    setAiRecommendation(sub.aiGrade ? (sub.aiGrade as AiGradeRecommendation) : null);
    setAiGradeError(null);
    setAiGradeLoading(false);
  };

  const handleRequestAiGrade = async () => {
    if (!token || !inspectingSubmission) return;
    const force = Boolean(aiRecommendation);
    setAiGradeLoading(true);
    setAiGradeError(null);
    if (force) setAiRecommendation(null);
    try {
      const resp = await fetch(
        `/api/admin/submissions/${encodeURIComponent(inspectingSubmission.id)}/ai-grade`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ force }),
        },
      );
      const data = await resp.json();
      if (!resp.ok) {
        setAiGradeError(data.error || 'Gagal mendapatkan rekomendasi nilai dari AI.');
        return;
      }
      setAiRecommendation(data.recommendation as AiGradeRecommendation);
    } catch {
      setAiGradeError('Gagal menghubungi server saat meminta rekomendasi nilai AI.');
    } finally {
      setAiGradeLoading(false);
    }
  };

  const handleApplyAiRecommendation = () => {
    if (!aiRecommendation) return;
    setSubScoreInput(String(aiRecommendation.score));
    const naturalNote = (aiRecommendation.teacherFeedback || aiRecommendation.summary || '').trim();
    if (naturalNote) {
      setSubNoteInput(naturalNote);
    }
  };

  const handleOpenInspectStudentExam = (student: StudentRecord) => {
    setInspectingStudent(student);
    setExamAiRec(null);
    setExamAiError(null);
    setExamAiLoading(false);
  };

  const handleRequestExamAiGrade = async () => {
    if (!token || !inspectingStudent) return;
    setExamAiLoading(true);
    setExamAiError(null);
    setExamAiRec(null);
    try {
      const resp = await fetch(
        `/api/admin/students/${encodeURIComponent(inspectingStudent.nis)}/ai-grade`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ code: inspectingStudent.kodeTerakhir }),
        },
      );
      const data = await resp.json();
      if (!resp.ok) {
        setExamAiError(data.error || 'Gagal mendapatkan rekomendasi nilai AI.');
        return;
      }
      setExamAiRec(data.recommendation as AiGradeRecommendation);
    } catch {
      setExamAiError('Gagal menghubungi server saat meminta rekomendasi nilai AI.');
    } finally {
      setExamAiLoading(false);
    }
  };

  const handleApplyExamAiGrade = async () => {
    if (!token || !inspectingStudent || !examAiRec) return;
    setApplyingExamAiGrade(true);
    try {
      const resp = await fetch(`/api/students/${encodeURIComponent(inspectingStudent.nis)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ nilai: examAiRec.score }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setExamAiError(data.error || 'Gagal menyimpan nilai ujian siswa.');
        return;
      }
      if (data.student) {
        setStudents((prev) => prev.map((s) => (s.nis === data.student.nis ? data.student : s)));
        setInspectingStudent(data.student as StudentRecord);
      }
      setBanner({
        type: 'success',
        text: `Nilai ujian ${inspectingStudent.nama} disimpan ke ${examAiRec.score} sesuai rekomendasi AI.`,
      });
    } catch {
      setExamAiError('Gagal menghubungi server saat menyimpan nilai ujian.');
    } finally {
      setApplyingExamAiGrade(false);
    }
  };

  const handleSelectRoadmapAiModule = (student: RoadmapProgressEntry, modId: string) => {
    void resetTestRunState();
    if (inspectingRoadmapModuleId === modId) {
      setInspectingRoadmapModuleId(null);
      setRoadmapAiRec(null);
      setRoadmapAiError(null);
      return;
    }
    setInspectingRoadmapModuleId(modId);
    setRoadmapManualCode(student.moduleSubmissions?.[modId]?.code ?? '');
    setRoadmapAiRec(null);
    setRoadmapAiError(null);
  };

  const handleRequestRoadmapAiGrade = async (mod: LearningModule) => {
    if (!token || !inspectingRoadmapStudent) return;
    setRoadmapAiLoading(true);
    setRoadmapAiError(null);
    setRoadmapAiRec(null);
    try {
      const resp = await fetch('/api/admin/learning/ai-grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          nis: inspectingRoadmapStudent.nis,
          moduleId: mod.id,
          code: roadmapManualCode,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setRoadmapAiError(data.error || 'Gagal mendapatkan rekomendasi nilai AI untuk modul.');
        return;
      }
      setRoadmapAiRec(data.recommendation as AiGradeRecommendation);
    } catch {
      setRoadmapAiError('Gagal menghubungi server saat menganalisis modul dengan AI.');
    } finally {
      setRoadmapAiLoading(false);
    }
  };

  const handleApplyRoadmapAiGrade = async (mod: LearningModule) => {
    if (!inspectingRoadmapStudent || !roadmapAiRec) return;
    const key = `${inspectingRoadmapStudent.nis}:${mod.id}`;
    setModuleGradeInput((prev) => ({ ...prev, [key]: String(roadmapAiRec.score) }));
    await handleSaveModuleGrade(inspectingRoadmapStudent.nis, mod.id, mod.title, roadmapAiRec.score);
  };

  const inspectingViolationLogs = useMemo(() => {
    if (!inspectingSubmission) return [];
    const targetNis = inspectingSubmission.nis.trim().toLowerCase();
    return logs.filter(
      (entry) =>
        entry.nis.trim().toLowerCase() === targetNis &&
        (entry.tingkat === 'warning' || entry.tingkat === 'critical'),
    );
  }, [inspectingSubmission, logs]);

  const handleSaveSubmissionGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !inspectingSubmission) return;
    setSavingSubmissionGrade(true);
    setBanner(null);
    try {
      const resp = await fetch(
        `/api/admin/submissions/${encodeURIComponent(inspectingSubmission.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({
            nilaiGuru: subScoreInput.trim() === '' ? null : Number(subScoreInput),
            catatanGuru: subNoteInput.trim(),
          }),
        },
      );
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan nilai jawaban.' });
        return;
      }
      setSubmissions(data.submissions);
      if (Array.isArray(data.students)) {
        setStudents(data.students);
      }
      handleCloseInspectSubmission();
      setBanner({
        type: 'success',
        text: `Nilai untuk ${inspectingSubmission.nama} berhasil disimpan.`,
      });
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat menyimpan nilai.' });
    } finally {
      setSavingSubmissionGrade(false);
    }
  };

  const handleConfirmDeleteSubmission = async () => {
    if (!token || !confirmDeleteSubmission) return;
    setDeletingSubmission(true);
    try {
      if (confirmDeleteSubmission.mode === 'single') {
        const sub = confirmDeleteSubmission.sub;
        const resp = await fetch(`/api/admin/submissions/${encodeURIComponent(sub.id)}`, {
          method: 'DELETE',
          headers: authHeaders,
        });
        if (!resp.ok) {
          setBanner({ type: 'error', text: 'Gagal menghapus kiriman jawaban.' });
          return;
        }
        const data = await resp.json();
        setSubmissions(data.submissions);
        if (Array.isArray(data.students)) setStudents(data.students);
        setSelectedSubmissionIds((prev) => prev.filter((item) => item !== sub.id));
        if (inspectingSubmission?.id === sub.id) {
          handleCloseInspectSubmission();
        }
        setConfirmDeleteSubmission(null);
        setBanner({
          type: 'success',
          text: `Hasil pekerjaan milik ${sub.nama} berhasil dihapus.`,
        });
      } else {
        const resp = await fetch('/api/admin/submissions/bulk-delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ ids: selectedSubmissionIds }),
        });
        if (!resp.ok) {
          setBanner({ type: 'error', text: 'Gagal menghapus kiriman terpilih.' });
          return;
        }
        const data = await resp.json();
        setSubmissions(data.submissions);
        if (Array.isArray(data.students)) setStudents(data.students);
        setSelectedSubmissionIds([]);
        setConfirmDeleteSubmission(null);
        setBanner({
          type: 'success',
          text: `${data.removedCount ?? 0} kiriman jawaban berhasil dihapus.`,
        });
      }
    } catch {
      setBanner({
        type: 'error',
        text:
          confirmDeleteSubmission.mode === 'single'
            ? 'Gagal menghapus kiriman jawaban.'
            : 'Gagal menghapus kiriman terpilih.',
      });
    } finally {
      setDeletingSubmission(false);
    }
  };

  const handleExportSubmissionsCsv = async () => {
    if (!token) return;
    try {
      const resp = await fetch('/api/admin/submissions/export', {
        headers: authHeaders,
      });
      if (!resp.ok) return;
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'hasil-codingan-siswa.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setBanner({ type: 'error', text: 'Gagal mengunduh CSV codingan.' });
    }
  };

  // --- Exam & Module Question Handlers ---
  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !examDraft) return;
    setSavingQuestion(true);
    setBanner(null);
    try {
      const url = editingExamId ? `/api/admin/exams/${encodeURIComponent(editingExamId)}` : '/api/admin/exams';
      const method = editingExamId ? 'PUT' : 'POST';
      const resp = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(examDraft),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan paket soal ujian.' });
        return;
      }
      setExamPackages(data.examPackages);
      if (data.examSettings) {
        setSettings(data.examSettings);
      }
      setExamDraft(null);
      setEditingExamId(null);
      setBanner({ type: 'success', text: 'Paket soal ujian berhasil disimpan dan langsung aktif.' });
      onConfigUpdated();
    } catch {
      setBanner({ type: 'error', text: 'Terjadi kesalahan saat menyimpan soal ujian.' });
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleToggleExamActive = async (pkg: ExamPackage) => {
    if (!token) return;
    const resp = await fetch(`/api/admin/exams/${encodeURIComponent(pkg.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ active: !pkg.active }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setExamPackages(data.examPackages);
      if (data.examSettings) {
        setSettings(data.examSettings);
      }
      onConfigUpdated();
    }
  };

  const handleDeleteExam = async (id: string) => {
    if (!token) return;
    const resp = await fetch(`/api/admin/exams/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (resp.ok) {
      const data = await resp.json();
      setExamPackages(data.examPackages);
      setBanner({ type: 'success', text: 'Paket soal ujian berhasil dihapus.' });
      onConfigUpdated();
    }
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !moduleDraft) return;
    setSavingQuestion(true);
    setBanner(null);
    try {
      const url = editingModuleId
        ? `/api/admin/modules/${encodeURIComponent(editingModuleId)}`
        : '/api/admin/modules';
      const method = editingModuleId ? 'PUT' : 'POST';
      const resp = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(moduleDraft),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan modul belajar.' });
        return;
      }
      setLearningModules(data.learningModules);
      setModuleDraft(null);
      setEditingModuleId(null);
      setBanner({ type: 'success', text: 'Modul latihan berhasil disimpan.' });
      onConfigUpdated();
    } catch {
      setBanner({ type: 'error', text: 'Terjadi kesalahan saat menyimpan modul latihan.' });
    } finally {
      setSavingQuestion(false);
    }
  };

  const handleDeleteModule = async (id: string) => {
    if (!token) return;
    const resp = await fetch(`/api/admin/modules/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (resp.ok) {
      const data = await resp.json();
      setLearningModules(data.learningModules);
      setBanner({ type: 'success', text: 'Modul latihan berhasil dihapus.' });
      onConfigUpdated();
    }
  };

  const [reorderingModules, setReorderingModules] = useState(false);

  const sortedLearningModules = useMemo(
    () => [...learningModules].sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    [learningModules],
  );

  const handleMoveModuleOrder = async (targetId: string, direction: 'up' | 'down') => {
    if (!token || reorderingModules) return;
    const current = [...sortedLearningModules];
    const index = current.findIndex((m) => m.id === targetId);
    if (index < 0) return;
    const swapIndex = direction === 'up' ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= current.length) return;

    const reordered = [...current];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIndex, 0, moved);
    const orderedIds = reordered.map((m) => m.id);

    setLearningModules(reordered.map((m, i) => ({ ...m, order: i + 1 })));
    setReorderingModules(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/admin/modules/reorder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ orderedIds }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setLearningModules(current);
        setBanner({ type: 'error', text: data.error || 'Gagal memperbarui urutan modul.' });
        return;
      }
      if (Array.isArray(data.learningModules)) {
        setLearningModules(data.learningModules);
      }
      setBanner({
        type: 'success',
        text: `Urutan modul "${moved.title}" dipindahkan ke urutan #${swapIndex + 1}.`,
      });
      onConfigUpdated();
    } catch {
      setLearningModules(current);
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat mengatur urutan modul.' });
    } finally {
      setReorderingModules(false);
    }
  };

  // --- Student & Grade Handlers ---
  const handleBulkUpload = async (file: File | undefined) => {
    if (!file || !token) return;
    setBanner(null);
    try {
      const base64 = await readFileAsBase64(file);
      const resp = await fetch('/api/students/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ fileName: file.name, fileBase64: base64 }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal mengimpor file.' });
        return;
      }
      setStudents(data.students);
      setBanner({
        type: 'success',
        text: `Berhasil mengimpor ${file.name}: ${data.inserted} siswa baru ditambahkan, ${data.updated} data diperbarui.`,
      });
      loadAdminOverview();
    } catch {
      setBanner({ type: 'error', text: 'Gagal membaca berkas CSV/Excel.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownloadProtectedFile = async (url: string, fallbackName: string) => {
    if (!token) return;
    try {
      const resp = await fetch(url, { headers: authHeaders });
      if (!resp.ok) {
        setBanner({ type: 'error', text: 'Gagal mengunduh berkas.' });
        return;
      }
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch {
      setBanner({ type: 'error', text: 'Gagal mengunduh berkas.' });
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const resp = await fetch('/api/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({ nis: newNis, nama: newNama, kelas: newKelas, bahasa: newBahasa }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      setBanner({ type: 'error', text: data.error || 'Gagal menambah siswa.' });
      return;
    }
    setNewNis('');
    setNewNama('');
    setShowAddStudent(false);
    setBanner({ type: 'success', text: `Siswa ${data.student.nama} berhasil ditambahkan.` });
    loadAdminOverview();
  };

  const handleSaveStudentInfo = async (nis: string) => {
    if (!token) return;
    const resp = await fetch(`/api/students/${encodeURIComponent(nis)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify(editStudentForm),
    });
    if (resp.ok) {
      setEditingStudentNis(null);
      loadAdminOverview();
    }
  };

  const handleSaveGrade = async (nis: string) => {
    if (!token) return;
    const numeric = editGradeVal.trim() === '' ? null : Number(editGradeVal);
    const resp = await fetch(`/api/students/${encodeURIComponent(nis)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...authHeaders },
      body: JSON.stringify({
        nilai: numeric !== null && !Number.isNaN(numeric) ? numeric : null,
      }),
    });
    if (resp.ok) {
      setEditingGradeNis(null);
      loadAdminOverview();
    }
  };

  const [unlockingNis, setUnlockingNis] = useState<string | null>(null);
  const [unlockingAllLocked, setUnlockingAllLocked] = useState<boolean>(false);
  const [actingMonitorNis, setActingMonitorNis] = useState<string | null>(null);

  const handleResetStudentLogin = async (nis: string, nama?: string) => {
    if (!token || actingMonitorNis) return;
    setActingMonitorNis(nis);
    try {
      const resp = await fetch(`/api/admin/students/${encodeURIComponent(nis)}/reset-login`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (resp.ok) {
        setBanner({
          type: 'success',
          text: `Sesi login ${nama ? `${nama} (${nis})` : nis} berhasil direset. Siswa dapat login kembali.`,
        });
        triggerCrossTabSyncNotice();
        await Promise.all([loadLivePresence(true), loadAdminOverview()]);
      } else {
        const data = await resp.json().catch(() => ({}));
        setBanner({ type: 'error', text: data.error || 'Gagal mereset login siswa.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal terhubung ke server saat mereset login siswa.' });
    } finally {
      setActingMonitorNis(null);
    }
  };

  const handleForceFinishExam = async (nis: string, nama?: string) => {
    if (!token || actingMonitorNis) return;
    setActingMonitorNis(nis);
    try {
      const resp = await fetch(`/api/admin/students/${encodeURIComponent(nis)}/force-finish`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (resp.ok) {
        setBanner({
          type: 'success',
          text: `Jawaban terakhir ${nama ? `${nama} (${nis})` : nis} berhasil ditarik ke Hasil Ujian dan ditandai Selesai.`,
        });
        triggerCrossTabSyncNotice();
        await Promise.all([loadLivePresence(true), loadAdminOverview()]);
      } else {
        const data = await resp.json().catch(() => ({}));
        setBanner({ type: 'error', text: data.error || 'Gagal menarik jawaban ke Hasil Ujian.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal terhubung ke server.' });
    } finally {
      setActingMonitorNis(null);
    }
  };

  const handleKickStudentFromExam = async (nis: string, nama?: string) => {
    if (!token || actingMonitorNis) return;
    setActingMonitorNis(nis);
    try {
      const resp = await fetch(`/api/admin/students/${encodeURIComponent(nis)}/kick-exam`, {
        method: 'POST',
        headers: authHeaders,
      });
      if (resp.ok) {
        setBanner({
          type: 'success',
          text: `${nama ? `${nama} (${nis})` : nis} berhasil dikeluarkan dari ujian dan sesi ujiannya direset.`,
        });
        triggerCrossTabSyncNotice();
        await Promise.all([loadLivePresence(true), loadAdminOverview()]);
      } else {
        const data = await resp.json().catch(() => ({}));
        setBanner({ type: 'error', text: data.error || 'Gagal mengeluarkan siswa dari ujian.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal terhubung ke server saat mengeluarkan siswa.' });
    } finally {
      setActingMonitorNis(null);
    }
  };

  const handleUnlockExam = async (nis: string, nama?: string) => {
    if (!token || unlockingNis) return;
    setUnlockingNis(nis);
    try {
      const resp = await fetch(`/api/students/${encodeURIComponent(nis)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ status: 'Belum Ujian', pelanggaran: 0 }),
      });
      if (resp.ok) {
        setBanner({
          type: 'success',
          text: `Kunci ujian ${nama ? `${nama} (NIS ${nis})` : `siswa NIS ${nis}`} berhasil dibuka kembali.`,
        });
        triggerCrossTabSyncNotice();
        await loadAdminOverview();
      } else {
        const data = await resp.json().catch(() => ({}));
        setBanner({
          type: 'error',
          text: data.error || `Gagal membuka kunci ujian siswa NIS ${nis}.`,
        });
      }
    } catch {
      setBanner({
        type: 'error',
        text: 'Gagal terhubung ke server saat membuka kunci ujian.',
      });
    } finally {
      setUnlockingNis(null);
    }
  };

  const handleUnlockAllLockedExams = async () => {
    if (!token || unlockingAllLocked) return;
    const locked = students.filter((s) => s.status === 'Dihentikan (Pelanggaran)');
    if (locked.length === 0) return;
    setUnlockingAllLocked(true);
    let successCount = 0;
    try {
      for (const s of locked) {
        const resp = await fetch(`/api/students/${encodeURIComponent(s.nis)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify({ status: 'Belum Ujian', pelanggaran: 0 }),
        });
        if (resp.ok) successCount += 1;
      }
      setBanner({
        type: successCount > 0 ? 'success' : 'error',
        text:
          successCount > 0
            ? `Kunci ujian untuk ${successCount} siswa berhasil dibuka kembali.`
            : 'Gagal membuka kunci ujian siswa.',
      });
      if (successCount > 0) {
        triggerCrossTabSyncNotice();
        await loadAdminOverview();
      }
    } catch {
      setBanner({
        type: 'error',
        text: 'Terjadi kesalahan saat membuka kunci semua sesi ujian.',
      });
    } finally {
      setUnlockingAllLocked(false);
    }
  };

  const handleDeleteStudent = async (nis: string) => {
    if (!token) return;
    const resp = await fetch(`/api/students/${encodeURIComponent(nis)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (resp.ok) {
      setStudents((prev) => prev.filter((s) => s.nis !== nis));
    }
  };

  const handleResetAllSessions = async () => {
    if (!token) return;
    const resp = await fetch('/api/admin/students/reset-all', {
      method: 'POST',
      headers: authHeaders,
    });
    if (resp.ok) {
      const data = await resp.json();
      setStudents(data.students);
      setConfirmResetAll(false);
      setBanner({
        type: 'success',
        text: `Status ujian dan nilai untuk ${data.resetCount} siswa berhasil direset.`,
      });
      loadAdminOverview();
    }
  };

  const handleClearLogs = async () => {
    if (!token) return;
    const resp = await fetch('/api/logs', {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (resp.ok) {
      setLogs([]);
      setConfirmClearLogs(false);
      setBanner({ type: 'success', text: 'Seluruh log aktivitas telah dibersihkan.' });
    }
  };

  // --- Roadmap Progress Handlers ---
  const loadRoadmapProgress = useCallback(
    async (silent = false) => {
      if (!token) return;
      if (!silent) {
        setRoadmapLoading(true);
      }
      try {
        const resp = await fetch(`/api/admin/learning/progress?_t=${Date.now()}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (resp.status === 401) {
          onTokenChangeRef.current(null);
          return;
        }
        const data = await resp.json();
        if (data.ok && Array.isArray(data.progress)) {
          const nextProgress = data.progress as RoadmapProgressEntry[];
          setRoadmapProgress(nextProgress);
          setInspectingRoadmapStudent((prev) =>
            prev ? nextProgress.find((p) => p.nis === prev.nis) ?? null : null,
          );
        } else if (!silent) {
          setRoadmapProgress([]);
          setBanner({ type: 'error', text: 'Gagal memuat progres roadmap siswa.' });
        }
      } catch {
        if (!silent) {
          setBanner({ type: 'error', text: 'Gagal menghubungi server saat memuat progres roadmap.' });
        }
      } finally {
        if (!silent) {
          setRoadmapLoading(false);
        }
      }
    },
    [token],
  );

  const handleToggleRoadmapModule = async (nis: string, moduleId: string, moduleTitle: string, currentlyCompleted: boolean) => {
    if (!token) return;
    setRoadmapActionLoading((prev) => ({ ...prev, [nis]: true }));
    const action = currentlyCompleted ? 'unmark' : 'mark';
    try {
      const resp = await fetch('/api/admin/learning/module', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ nis, moduleId, moduleTitle, action }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        const updateEntry = (p: RoadmapProgressEntry): RoadmapProgressEntry => {
          const nextCompleted = Array.isArray(data.completedModules)
            ? (data.completedModules as string[])
            : action === 'mark'
              ? Array.from(new Set([...p.completedModules, moduleId]))
              : p.completedModules.filter((m) => m !== moduleId);
          const total = p.totalModules || learningModules.length;
          return {
            ...p,
            completedModules: nextCompleted,
            completedCount: nextCompleted.length,
            progressPercent: total > 0 ? Math.round((nextCompleted.length / total) * 100) : 0,
          };
        };
        setRoadmapProgress((prev) => prev.map((p) => (p.nis === nis ? updateEntry(p) : p)));
        setInspectingRoadmapStudent((prev) => (prev && prev.nis === nis ? updateEntry(prev) : prev));
        setBanner({
          type: 'success',
          text:
            action === 'mark'
              ? `Modul "${moduleTitle}" ditandai selesai untuk NIS ${nis}.`
              : `Modul "${moduleTitle}" dibuka kembali untuk NIS ${nis}.`,
        });
      } else {
        setBanner({ type: 'error', text: data.error || 'Gagal memperbarui progres modul.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat memperbarui modul.' });
    } finally {
      setRoadmapActionLoading((prev) => ({ ...prev, [nis]: false }));
    }
  };

  const handleResetRoadmapModules = (nis: string, nama: string) => {
    setConfirmResetRoadmap({ nis, nama });
  };

  const handleConfirmResetRoadmap = async () => {
    if (!token || !confirmResetRoadmap) return;
    const { nis, nama } = confirmResetRoadmap;
    setRoadmapActionLoading((prev) => ({ ...prev, [nis]: true }));
    try {
      const resp = await fetch('/api/admin/learning/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ nis }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        setRoadmapProgress((prev) =>
          prev.map((p) => (p.nis === nis ? { ...p, completedModules: [], completedCount: 0, progressPercent: 0 } : p)),
        );
        setModuleGradeInput((prev) => {
          const next = { ...prev };
          Object.keys(next).forEach((k) => {
            if (k.startsWith(`${nis}:`)) delete next[k];
          });
          return next;
        });
        setConfirmResetRoadmap(null);
        setBanner({
          type: 'success',
          text: `Progres roadmap untuk NIS ${nis} (${nama}) telah direset dan nilai modul dihapus.`,
        });
      } else {
        setBanner({ type: 'error', text: data.error || 'Gagal mereset progres roadmap.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat mereset progres roadmap.' });
    } finally {
      setRoadmapActionLoading((prev) => ({ ...prev, [nis]: false }));
    }
  };

  const loadModuleGrade = useCallback(
    async (nis: string, moduleId: string) => {
      if (!token) return;
      try {
        const resp = await fetch(`/api/admin/learning/module-grade?nis=${encodeURIComponent(nis)}&moduleId=${encodeURIComponent(moduleId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data.grade !== null && data.grade !== undefined) {
            setModuleGradeInput((prev) => ({ ...prev, [`${nis}:${moduleId}`]: String(data.grade) }));
          }
        }
      } catch {
        // Ignore grade load failures silently
      }
    },
    [token],
  );

  const handleSaveModuleGrade = async (
    nis: string,
    moduleId: string,
    moduleTitle: string,
    gradeOverride?: number | null,
  ) => {
    if (!token) return;
    const key = `${nis}:${moduleId}`;
    const raw = moduleGradeInput[key] ?? '';
    const grade = gradeOverride !== undefined ? gradeOverride : raw.trim() === '' ? null : Number(raw);
    if (grade !== null && (Number.isNaN(grade) || grade < 0 || grade > 100)) {
      setBanner({ type: 'error', text: 'Nilai harus berupa angka antara 0 sampai 100.' });
      return;
    }
    setSavingModuleGrade((prev) => ({ ...prev, [key]: true }));
    setBanner(null);
    try {
      const resp = await fetch('/api/admin/learning/module-grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ nis, moduleId, moduleTitle, grade }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        setModuleGradeInput((prev) => ({
          ...prev,
          [key]: grade === null ? '' : String(grade),
        }));
        if (grade !== null) {
          const updatedCompleted: string[] = Array.isArray(data.completedModules)
            ? data.completedModules
            : [];
          setInspectingRoadmapStudent((prev) => {
            if (!prev || prev.nis !== nis) return prev;
            const nextCompleted =
              updatedCompleted.length > 0
                ? updatedCompleted
                : prev.completedModules.includes(moduleId)
                  ? prev.completedModules
                  : [...prev.completedModules, moduleId];
            const completedCount = nextCompleted.length;
            const totalModules = prev.totalModules || learningModules.length;
            const progressPercent =
              totalModules > 0 ? Math.round((completedCount / totalModules) * 100) : 0;
            return {
              ...prev,
              completedModules: nextCompleted,
              completedCount,
              progressPercent,
            };
          });
          triggerCrossTabSyncNotice();
          void loadRoadmapProgress(true);
        }
        setBanner({
          type: 'success',
          text:
            grade !== null
              ? `Nilai modul "${moduleTitle}" (${grade}) untuk NIS ${nis} berhasil disimpan dan otomatis ditandai selesai.`
              : `Nilai modul "${moduleTitle}" untuk NIS ${nis} berhasil dihapus.`,
        });
      } else {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan nilai modul.' });
      }
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat menyimpan nilai modul.' });
    } finally {
      setSavingModuleGrade((prev) => ({ ...prev, [key]: false }));
    }
  };

  useEffect(() => {
    if (token) {
      void loadRoadmapProgress();
    }
  }, [token, loadRoadmapProgress]);

  useRealtimeSync(
    ['config', 'students', 'submissions', 'logs'],
    (changed) => {
      void loadAdminOverview({
        silent: true,
        includeSettings: changed.includes('config'),
      });
      if (changed.includes('students') || changed.includes('config')) {
        void loadRoadmapProgress(true);
      }
    },
    Boolean(token),
  );

  useEffect(() => {
    if (!token || !inspectingRoadmapStudent) return;
    const { nis, completedModules, moduleSubmissions } = inspectingRoadmapStudent;
    const idsToLoad = new Set<string>([
      ...completedModules,
      ...Object.keys(moduleSubmissions ?? {}),
      ...learningModules.map((m) => m.id),
    ]);
    idsToLoad.forEach((moduleId) => {
      loadModuleGrade(nis, moduleId);
    });
  }, [token, inspectingRoadmapStudent, learningModules, loadModuleGrade]);

  // --- Settings Handlers ---
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(settings),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan pengaturan.' });
        return;
      }
      setSettings(data.examSettings);
      if (data.aiStatus) {
        setAiStatus(data.aiStatus);
      }
      setBanner({ type: 'success', text: 'Pengaturan sekolah, KKM, dan keamanan ujian tersimpan.' });
      onConfigUpdated();
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveGeminiApiKey = async (clear = false) => {
    if (!token) return;
    if (!clear && !geminiApiKeyInput.trim()) {
      setBanner({ type: 'error', text: 'Masukkan Gemini API Key terlebih dahulu.' });
      return;
    }
    setSavingAiKey(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify(
          clear
            ? { clearGeminiApiKey: true }
            : { geminiApiKey: geminiApiKeyInput.trim() },
        ),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal menyimpan konfigurasi AI.' });
        return;
      }
      setGeminiApiKeyInput('');
      if (data.aiStatus) {
        setAiStatus(data.aiStatus);
      }
      setBanner({
        type: 'success',
        text: clear
          ? 'API Key Gemini dari pengaturan telah dihapus.'
          : 'API Key Gemini AI berhasil disimpan dan siap digunakan untuk koreksi otomatis.',
      });
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server saat menyimpan kunci AI.' });
    } finally {
      setSavingAiKey(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setChangingPass(true);
    setBanner(null);
    try {
      const resp = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ currentPasscode: curPass, newPasscode: nextPass }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setBanner({ type: 'error', text: data.error || 'Gagal mengganti kata sandi.' });
        return;
      }
      setCurPass('');
      setNextPass('');
      setBanner({ type: 'success', text: 'Kata sandi admin berhasil diperbarui.' });
    } catch {
      setBanner({ type: 'error', text: 'Gagal menghubungi server.' });
    } finally {
      setChangingPass(false);
    }
  };

  // --- AUTH GATE ---
  if (!token) {
    return (
      <main className="mx-auto max-w-md px-6 py-14">
        <div className="rounded-xl border border-slate-200 bg-white p-7">
          <div className="flex items-center gap-2.5 text-slate-900">
            <KeyRound className="h-5 w-5 text-blue-700" aria-hidden="true" />
            <h1 className="text-xl font-bold">Halaman Admin KodeSMA</h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {!authStatus.loaded
              ? 'Memeriksa konfigurasi keamanan...'
              : authStatus.isConfigured
                ? 'Masuk dengan kata sandi admin untuk mengelola bank soal ujian, modul belajar, nilai siswa, data peserta, log kecurangan, dan pengaturan sistem.'
                : 'Pengaturan awal: buat kata sandi admin (minimal 4 karakter) untuk mengamankan halaman pengelolaan soal, nilai, dan data siswa.'}
          </p>

          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="admin-passcode" className="block text-xs font-semibold text-slate-700">
                {authStatus.isConfigured ? 'Kata Sandi Admin' : 'Buat Kata Sandi Admin Baru'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={4}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Minimal 4 karakter"
                className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authLoading || !authStatus.loaded}
              className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-300"
            >
              {authLoading
                ? 'Memproses...'
                : authStatus.isConfigured
                  ? 'Masuk ke Halaman Admin'
                  : 'Simpan Kata Sandi & Buka Admin'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // --- Computed Analytics ---
  const compareNatural = (a: string, b: string) =>
    a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' });
  const classes = Array.from(new Set(students.map((s) => s.kelas))).sort(compareNatural);
  const gradedStudents = students.filter((s) => typeof s.nilai === 'number');
  const avgScore =
    gradedStudents.length > 0
      ? Math.round(
          gradedStudents.reduce((acc, s) => acc + (s.nilai ?? 0), 0) / gradedStudents.length,
        )
      : 0;
  const passedKkmCount = gradedStudents.filter((s) => (s.nilai ?? 0) >= settings.kkm).length;
  const lockedStudents = useMemo(
    () => students.filter((s) => s.status === 'Dihentikan (Pelanggaran)'),
    [students],
  );
  const terminatedCount = lockedStudents.length;
  const activeExamCount = examPackages.filter((p) => p.active !== false).length;

  const classSummary = classes.map((kelas) => {
    const members = students.filter((s) => s.kelas === kelas);
    const graded = members.filter((s) => typeof s.nilai === 'number');
    const avg =
      graded.length > 0
        ? Math.round(graded.reduce((acc, s) => acc + (s.nilai ?? 0), 0) / graded.length)
        : null;
    const passCount = graded.filter((s) => (s.nilai ?? 0) >= settings.kkm).length;
    const violationsTotal = members.reduce((acc, s) => acc + s.pelanggaran, 0);
    return {
      kelas,
      total: members.length,
      graded: graded.length,
      avg,
      passCount,
      violationsTotal,
    };
  });

  const filteredStudents = students
    .filter((s) => {
      const matchesClass = classFilter === 'ALL' || s.kelas === classFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        s.nis.toLowerCase().includes(q) ||
        s.nama.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q);
      return matchesClass && matchesSearch;
    })
    .sort((a, b) => compareNatural(a.nama, b.nama) || compareNatural(a.nis, b.nis));

  const computeGradeSummary = useCallback(
    (s: StudentRecord) => {
      const gradedModScores: number[] = [];
      for (const mod of sortedLearningModules) {
        const g = s.moduleGrades?.[mod.id];
        if (typeof g === 'number' && !Number.isNaN(g)) {
          gradedModScores.push(g);
        }
      }
      const totalMods = sortedLearningModules.length;
      const avgModules =
        gradedModScores.length > 0 && totalMods > 0
          ? Math.round((gradedModScores.reduce((a, b) => a + b, 0) / totalMods) * 10) / 10
          : null;
      const examScore = typeof s.nilai === 'number' && !Number.isNaN(s.nilai) ? s.nilai : null;
      const finalScore =
        avgModules === null && examScore === null
          ? null
          : Math.round((((avgModules ?? 0) + (examScore ?? 0)) / 2) * 10) / 10;
      return {
        avgModules,
        gradedModulesCount: gradedModScores.length,
        examScore,
        finalScore,
      };
    },
    [sortedLearningModules],
  );

  const filteredGrades = filteredStudents.filter((s) => {
    const { finalScore } = computeGradeSummary(s);
    if (kkmFilter === 'pass') return finalScore !== null && finalScore >= settings.kkm;
    if (kkmFilter === 'remedial') return finalScore !== null && finalScore < settings.kkm;
    if (kkmFilter === 'ungraded') return finalScore === null;
    return true;
  });

  const filteredLogs = logs.filter((l) => {
    const matchesSeverity = logSeverityFilter === 'all' || l.tingkat === logSeverityFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      l.nis.toLowerCase().includes(q) ||
      l.nama.toLowerCase().includes(q) ||
      l.aktivitas.toLowerCase().includes(q) ||
      l.detail.toLowerCase().includes(q);
    return matchesSeverity && matchesSearch;
  });

  const filteredRoadmap = roadmapProgress
    .filter((s) => {
      const matchesClass = roadmapClassFilter === 'ALL' || s.kelas === roadmapClassFilter;
      const q = roadmapSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        s.nis.toLowerCase().includes(q) ||
        s.nama.toLowerCase().includes(q) ||
        s.kelas.toLowerCase().includes(q);
      return matchesClass && matchesSearch;
    })
    .sort((a, b) => b.progressPercent - a.progressPercent || a.nama.localeCompare(b.nama));

  const filteredSubmissions = submissions
    .filter((sub) => {
      const matchesClass = classFilter === 'ALL' || sub.kelas === classFilter;
      const matchesStatus =
        submissionStatusFilter === 'all'
          ? true
          : submissionStatusFilter === 'ungraded'
            ? sub.nilaiGuru === null
            : sub.status === submissionStatusFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (sub.nis || '').toLowerCase().includes(q) ||
        (sub.nama || '').toLowerCase().includes(q) ||
        (sub.kelas || '').toLowerCase().includes(q) ||
        (sub.judul || '').toLowerCase().includes(q);
      return matchesClass && matchesStatus && matchesSearch;
    })
    .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const SIDEBAR_ITEMS: Array<{
    id: AdminSection;
    label: string;
    tag: string;
    subtitle: string;
    icon: React.ComponentType<{ className?: string }>;
    iconTone: string;
    activeIconTone: string;
    count?: number;
  }> = [
    {
      id: 'overview',
      label: 'Dashboard',
      tag: 'Ringkasan',
      subtitle: 'Pusat kontrol dan informasi aktivitas akademik',
      icon: LayoutDashboard,
      iconTone: 'bg-blue-50 text-blue-600',
      activeIconTone: 'bg-blue-600 text-white shadow-sm shadow-blue-600/30',
    },
    {
      id: 'exam-monitor',
      label: 'Monitor Ujian',
      tag: 'Live Ujian',
      subtitle: 'Pantau aktivitas peserta yang sedang login dan mengerjakan ujian secara real-time',
      icon: Activity,
      iconTone: 'bg-sky-50 text-sky-600',
      activeIconTone: 'bg-sky-600 text-white shadow-sm shadow-sky-600/30',
      count: livePresence.filter((p) => p.view === 'exam').length,
    },
    {
      id: 'submissions',
      label: 'Hasil Ujian',
      tag: 'Evaluasi',
      subtitle: 'Daftar hasil kiriman ujian siswa, status eksekusi, pelanggaran, dan penilaian guru',
      icon: Code2,
      iconTone: 'bg-cyan-50 text-cyan-600',
      activeIconTone: 'bg-cyan-600 text-white shadow-sm shadow-cyan-600/30',
      count: submissions.length,
    },
    {
      id: 'students',
      label: 'Data Siswa',
      tag: 'Peserta Didik',
      subtitle: 'Kelola daftar siswa, kelas, dan impor/ekspor Excel & CSV',
      icon: Users,
      iconTone: 'bg-emerald-50 text-emerald-600',
      activeIconTone: 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30',
      count: students.length,
    },
    {
      id: 'grades',
      label: 'Daftar Nilai',
      tag: 'Penilaian',
      subtitle: 'Rekap hasil pengerjaan dan kelulusan KKM siswa',
      icon: Award,
      iconTone: 'bg-amber-50 text-amber-600',
      activeIconTone: 'bg-amber-500 text-white shadow-sm shadow-amber-500/30',
      count: gradedStudents.length,
    },
    {
      id: 'questions',
      label: 'Kelola Soal',
      tag: 'Bank Soal',
      subtitle: 'Atur paket soal ujian dan modul latihan pemrograman',
      icon: FileText,
      iconTone: 'bg-teal-50 text-teal-600',
      activeIconTone: 'bg-teal-600 text-white shadow-sm shadow-teal-600/30',
      count: examPackages.length + learningModules.length,
    },
    {
      id: 'roadmap',
      label: 'Progres Roadmap',
      tag: 'Kemajuan Belajar',
      subtitle: 'Pantau dan kontrol progres modul belajar setiap siswa dalam roadmap Python',
      icon: Route,
      iconTone: 'bg-indigo-50 text-indigo-600',
      activeIconTone: 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30',
      count: roadmapProgress.length,
    },
    {
      id: 'live',
      label: 'Monitor Siswa',
      tag: 'Live Aktivitas',
      subtitle: 'Pantau siswa yang sedang login dan modul roadmap yang sedang dikerjakan secara real-time',
      icon: Activity,
      iconTone: 'bg-emerald-50 text-emerald-600',
      activeIconTone: 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30',
      count: livePresence.filter((p) => p.view !== 'exam').length,
    },
    {
      id: 'logs',
      label: 'Log Aktivitas',
      tag: 'Keamanan',
      subtitle: 'Pantau pelanggaran pindah tab, keluar layar penuh, dan sesi siswa',
      icon: ShieldAlert,
      iconTone: 'bg-rose-50 text-rose-600',
      activeIconTone: 'bg-rose-600 text-white shadow-sm shadow-rose-600/30',
      count: logs.length,
    },
    {
      id: 'settings',
      label: 'Pengaturan',
      tag: 'Konfigurasi',
      subtitle: 'Identitas sekolah, kebijakan layar penuh, dan kata sandi admin',
      icon: Settings,
      iconTone: 'bg-violet-50 text-violet-600',
      activeIconTone: 'bg-violet-600 text-white shadow-sm shadow-violet-600/30',
    },
  ];

  const activeMeta = SIDEBAR_ITEMS.find((item) => item.id === section) ?? SIDEBAR_ITEMS[0];

  // Helper to edit test cases inside examDraft or moduleDraft
  const updateDraftTestCases = (
    kind: QuestionKind,
    updater: (prev: TestCase[]) => TestCase[],
  ) => {
    if (kind === 'exam' && examDraft) {
      setExamDraft({ ...examDraft, testCases: updater(examDraft.testCases) });
    } else if (kind === 'module' && moduleDraft) {
      setModuleDraft({ ...moduleDraft, testCases: updater(moduleDraft.testCases) });
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* ==================== LEFT ADMIN SIDEBAR ==================== */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white lg:flex">
        <div>
          {/* Brand Header */}
          <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center">
              <svg viewBox="0 0 64 64" className="h-11 w-11" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="kk-admin-logo" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#4CA6FF" />
                    <stop offset="100%" stopColor="#1D4ED8" />
                  </linearGradient>
                </defs>
                <path
                  fill="url(#kk-admin-logo)"
                  d="M32 6C17.64 6 6 17.64 6 32c0 5.38 1.63 10.37 4.43 14.52L23.5 23.2c1.25-2.23 4.5-2.06 5.51.29l3.14 7.34 5.91-9.95c1.34-2.26 4.78-1.92 5.64.56l2.44 7.01 8.58-8.88C51.26 11.41 42.34 6 32 6Zm24.53 17.91L43.2 37.71c-1.41 1.46-3.85.85-4.43-1.1l-2.32-7.81-5.8 9.77c-1.35 2.27-4.73 2.02-5.73-.42l-2.99-7.28-9.73 17.34C16.84 54.17 24.01 58 32 58c14.36 0 26-11.64 26-26 0-2.83-.45-5.56-1.47-8.09Z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[16px] font-bold tracking-tight text-slate-900">
                Kang Koding
              </h1>
              <p className="truncate text-[9.5px] font-bold tracking-wider text-slate-400 uppercase">
                Learning Programming System
              </p>
            </div>
          </div>

          {/* Menu List */}
          <div className="px-3 py-5">
            <p className="mb-2.5 px-3 text-[10.5px] font-bold tracking-wider text-slate-400 uppercase">
              Menu Utama
            </p>
            <nav className="space-y-1" aria-label="Navigasi Halaman Admin">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setBanner(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] transition-all ${
                      active
                        ? 'bg-blue-50/90 font-semibold text-blue-700'
                        : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                          active ? item.activeIconTone : item.iconTone
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                          active ? 'bg-blue-100 text-blue-700' : 'text-slate-400'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}

              {onOpenCompiler && (
                <button
                  type="button"
                  onClick={onOpenCompiler}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13px] font-medium text-slate-600 transition-all hover:bg-slate-50 hover:text-slate-900"
                >
                  <span className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                      <Code2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>Python Compiler</span>
                  </span>
                </button>
              )}
            </nav>
          </div>
        </div>

        <div className="border-t border-slate-100 p-4 text-[11px] text-slate-400">
          <p className="font-semibold text-slate-600 truncate">{settings.schoolName}</p>
          <p className="mt-0.5 truncate">{settings.academicYear}</p>
        </div>
      </aside>

      {/* ==================== RIGHT WORKSPACE COLUMN ==================== */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar Header */}
        <header className="sticky top-0 z-30 flex h-[72px] shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6">
          <div className="min-w-0">
            <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[10.5px] font-bold text-blue-600">
              {activeMeta.tag}
            </span>
            <h2 className="truncate text-lg font-bold tracking-tight text-slate-900">
              {section === 'overview' ? 'Dashboard Utama' : activeMeta.label}
            </h2>
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              {activeMeta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`hidden items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-semibold md:inline-flex ${
                syncStatus.connected
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-700'
              }`}
              title={
                syncStatus.connected
                  ? `Sinkronisasi otomatis lintas perangkat aktif (${syncStatus.mode === 'sse' ? 'Real-Time Stream' : 'Live Sync'})`
                  : 'Menghubungkan sinkronisasi otomatis...'
              }
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  syncStatus.connected ? 'animate-pulse bg-emerald-500' : 'bg-amber-500'
                }`}
                aria-hidden="true"
              />
              <span>{syncStatus.connected ? 'Sinkron Otomatis' : 'Menghubungkan...'}</span>
            </div>

            <div className="hidden items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 sm:flex">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-blue-700">
                AD
              </div>
              <div className="leading-tight">
                <p className="text-xs font-bold text-slate-900">Administrator</p>
                <p className="text-[10px] font-bold tracking-wide text-blue-600 uppercase">
                  Administrator
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => (onLogout ? onLogout() : onTokenChange(null))}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-100"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        {/* Mobile Quick Nav Pills */}
        <nav
          className="flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-4 py-2.5 lg:hidden"
          aria-label="Navigasi Admin Mobile"
        >
          {SIDEBAR_ITEMS.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setBanner(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                  active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Main Admin Content Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 space-y-6 p-6">
        {/* Global Feedback Banner */}
        {banner && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
              banner.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-700" aria-hidden="true" />
              )}
              <span>{banner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-semibold underline"
            >
              Tutup
            </button>
          </div>
        )}

        {/* ==================== 1. RINGKASAN (OVERVIEW) ==================== */}
        {section === 'overview' && (
          <div className="space-y-6">
            {/* Hero Banner matching Reference Screenshot */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#3B82F6] p-6 text-white shadow-lg shadow-blue-900/10 sm:p-8">
              {/* Subtle Decorative Right Watermark */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-8 -top-8 h-56 w-56 rounded-full bg-white/10"
              />
              <Sparkles
                aria-hidden="true"
                className="pointer-events-none absolute right-8 top-6 h-16 w-16 text-white/15"
              />

              <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
                <div className="max-w-2xl">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-sm">
                      <svg viewBox="0 0 64 64" className="h-6 w-6" fill="none" aria-hidden="true">
                        <path
                          fill="#2563EB"
                          d="M32 6C17.64 6 6 17.64 6 32c0 5.38 1.63 10.37 4.43 14.52L23.5 23.2c1.25-2.23 4.5-2.06 5.51.29l3.14 7.34 5.91-9.95c1.34-2.26 4.78-1.92 5.64.56l2.44 7.01 8.58-8.88C51.26 11.41 42.34 6 32 6Zm24.53 17.91L43.2 37.71c-1.41 1.46-3.85.85-4.43-1.1l-2.32-7.81-5.8 9.77c-1.35 2.27-4.73 2.02-5.73-.42l-2.99-7.28-9.73 17.34C16.84 54.17 24.01 58 32 58c14.36 0 26-11.64 26-26 0-2.83-.45-5.56-1.47-8.09Z"
                        />
                      </svg>
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-medium text-white backdrop-blur-xs">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tahun Pelajaran {settings.academicYear}</span>
                    </span>
                  </div>

                  <h3 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
                    Halo, Administrator! 👋
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-blue-100">
                    Kelola data siswa, pantau log aktivitas &amp; pelanggaran keamanan, atur daftar
                    nilai, serta akses Python Compiler secara langsung.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => (onOpenCompiler ? onOpenCompiler() : setSection('logs'))}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-xs font-bold text-blue-700 shadow-sm transition-colors hover:bg-blue-50"
                  >
                    <Code2 className="h-4 w-4" aria-hidden="true" />
                    <span>Buka Python Compiler</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadAdminOverview()}
                    title="Segarkan data terbaru"
                    className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-4 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Segarkan</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4 Pastel KPI Cards matching Reference Screenshot */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30">
                  <Users className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                    Total Siswa
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-emerald-950">
                    {students.length} Siswa
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-emerald-700">
                    {classes.length} rombongan belajar
                  </p>
                </div>
              </div>

              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/30">
                  <BookOpen className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-wider text-blue-800 uppercase">
                    Bank Soal &amp; Modul
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-blue-950">
                    {activeExamCount} / {learningModules.length}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-blue-700">
                    Ujian aktif · Modul belajar
                  </p>
                </div>
              </div>

              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-br from-[#FFFBEB] to-[#FEF3C7]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-sm shadow-amber-500/30">
                  <Award className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-wider text-amber-800 uppercase">
                    Rata-Rata Nilai
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-amber-950">
                    {gradedStudents.length > 0 ? avgScore : '-'}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-amber-700 tabular-nums">
                    {passedKkmCount} dari {gradedStudents.length} lulus KKM ({settings.kkm})
                  </p>
                </div>
              </div>

              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-purple-200/80 bg-gradient-to-br from-[#F5F3FF] to-[#EDE9FE]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm shadow-violet-600/30">
                  <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-wider text-purple-800 uppercase">
                    Log &amp; Pelanggaran
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-purple-950">
                    {terminatedCount} Sesi
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-purple-700">
                    {logs.length} total log tercatat
                  </p>
                </div>
              </div>
            </div>

            {/* Active Exam Classes Info Banner */}
            {(() => {
              const activeExams = examPackages.filter((p) => p.active !== false);
              if (activeExams.length === 0) return null;
              const hasAllClasses = activeExams.some(
                (p) => !p.targetClasses || p.targetClasses.length === 0,
              );
              const targetedClasses = Array.from(
                new Set(activeExams.flatMap((p) => p.targetClasses ?? [])),
              );
              return (
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/70 px-5 py-4">
                  <div className="min-w-[240px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-700 px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                        Mode Ujian Aktif
                      </span>
                      <h3 className="text-sm font-bold text-slate-900">
                        {hasAllClasses
                          ? 'Berlaku untuk Semua Kelas'
                          : `Aktif untuk ${targetedClasses.length} Kelas`}
                      </h3>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700">
                      {hasAllClasses
                        ? 'Semua siswa yang login akan langsung diarahkan ke halaman Ujian sesuai paket soal aktif.'
                        : 'Siswa dari kelas berikut otomatis masuk ke Mode Ujian saat login, sedangkan kelas lainnya tetap melanjutkan Roadmap Belajar:'}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {hasAllClasses ? (
                        <span className="inline-flex items-center rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-xs font-bold text-blue-800">
                          Semua Kelas
                        </span>
                      ) : (
                        targetedClasses.map((kelas) => (
                          <span
                            key={kelas}
                            className="inline-flex items-center rounded-lg border border-blue-300 bg-white px-2.5 py-1 text-xs font-bold text-blue-800"
                          >
                            {kelas}
                          </span>
                        ))
                      )}
                      <span className="text-xs text-slate-500">
                        · {activeExams.length} paket soal aktif (
                        {activeExams.map((p) => `${p.title} · ${p.durationMinutes} mnt`).join(', ')})
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionKind('exam');
                      setSection('questions');
                    }}
                    className="shrink-0 rounded-lg border border-blue-300 bg-white px-3.5 py-2 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100"
                  >
                    Atur di Kelola Soal
                  </button>
                </div>
              );
            })()}

            {/* Locked Exam Sessions Alert & Quick Unlock */}
            {lockedStudents.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <ShieldAlert className="h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                    <div>
                      <h3 className="text-sm font-bold text-amber-950">
                        Sesi Ujian Terkunci Akibat Pelanggaran ({lockedStudents.length} Siswa)
                      </h3>
                      <p className="text-xs text-amber-900/80">
                        Klik tombol <strong>Buka Kunci</strong> agar siswa dapat mengikuti ujian kembali.
                      </p>
                    </div>
                  </div>
                  {lockedStudents.length > 1 && (
                    <button
                      type="button"
                      disabled={unlockingAllLocked}
                      onClick={() => void handleUnlockAllLockedExams()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-700 disabled:opacity-50"
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {unlockingAllLocked
                          ? 'Membuka Semua...'
                          : `Buka Kunci Semua (${lockedStudents.length})`}
                      </span>
                    </button>
                  )}
                </div>
                <div className="divide-y divide-amber-200/70">
                  {lockedStudents.map((s) => (
                    <div
                      key={s.nis}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {s.nama}{' '}
                          <span className="font-mono font-normal text-slate-600">
                            ({s.nis} · {s.kelas})
                          </span>
                        </p>
                        <p className="mt-0.5 text-amber-900/80">
                          Status: <strong className="text-red-700">{s.status}</strong> · Total
                          pelanggaran: {s.pelanggaran}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={unlockingNis === s.nis || unlockingAllLocked}
                        onClick={() => void handleUnlockExam(s.nis, s.nama)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 shadow-xs transition-colors hover:bg-amber-100 disabled:opacity-50"
                      >
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{unlockingNis === s.nis ? 'Membuka...' : 'Buka Kunci'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Class Performance Table */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h3 className="text-sm font-bold text-slate-900">Rekap Performa per Kelas</h3>
                <button
                  type="button"
                  onClick={() => setSection('grades')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Buka Kelola Nilai
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Kelas</th>
                      <th className="px-5 py-3 text-right">Jumlah Siswa</th>
                      <th className="px-5 py-3 text-right">Sudah Dinilai</th>
                      <th className="px-5 py-3 text-right">Lulus KKM ({settings.kkm})</th>
                      <th className="px-5 py-3 text-right">Rata-Rata</th>
                      <th className="px-5 py-3 text-right">Pelanggaran</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {classSummary.map((row) => (
                      <tr key={row.kelas} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-semibold text-slate-900">{row.kelas}</td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {row.total}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700">
                          {row.graded}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums text-emerald-700">
                          {row.passCount}
                        </td>
                        <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {row.avg !== null ? row.avg : '-'}
                        </td>
                        <td className="px-5 py-3 text-right font-mono tabular-nums">
                          <span className={row.violationsTotal > 0 ? 'font-bold text-red-700' : 'text-slate-500'}>
                            {row.violationsTotal}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Recent Security Events */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <h3 className="text-sm font-bold text-slate-900">Aktivitas & Peringatan Terbaru</h3>
                <button
                  type="button"
                  onClick={() => setSection('logs')}
                  className="text-xs font-semibold text-blue-700 hover:underline"
                >
                  Lihat Semua Log
                </button>
              </div>
              <div className="divide-y divide-slate-200">
                {logs.slice(0, 5).map((log) => (
                  <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 px-5 py-3.5 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {log.aktivitas} · <span className="font-normal text-slate-600">{log.nama} ({log.kelas})</span>
                      </p>
                      <p className="mt-0.5 text-slate-600">{log.detail}</p>
                    </div>
                    <div className="text-right">
                      <p
                        className={`font-semibold ${
                          log.tingkat === 'critical'
                            ? 'text-red-700'
                            : log.tingkat === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {log.tingkat === 'critical'
                          ? 'Pelanggaran Berat'
                          : log.tingkat === 'warning'
                            ? 'Peringatan'
                            : 'Normal'}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                        {new Date(log.timestamp).toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>
                ))}
                {logs.length === 0 && (
                  <p className="px-5 py-6 text-center text-xs text-slate-500">Belum ada log tercatat.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== 1A. MONITOR UJIAN LIVE ==================== */}
        {section === 'exam-monitor' && (() => {
          const examPresence = livePresence.filter((p) => p.view === 'exam');
          const activeWorkingCount = examPresence.filter(
            (p) => p.examStage === 'active' || (!p.examStage && Boolean(p.moduleId)),
          ).length;
          const lobbyOrDoneCount = examPresence.length - activeWorkingCount;
          const filteredExamLive = examPresence.filter((p) => {
            if (examMonitorClassFilter !== 'ALL' && p.kelas !== examMonitorClassFilter) return false;
            const stage =
              p.examStage ?? (p.moduleId ? 'active' : 'lobby');
            if (examMonitorStageFilter !== 'all' && stage !== examMonitorStageFilter) return false;
            const q = examMonitorSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              p.nama.toLowerCase().includes(q) ||
              p.nis.toLowerCase().includes(q) ||
              p.kelas.toLowerCase().includes(q) ||
              (p.moduleTitle ?? '').toLowerCase().includes(q)
            );
          });

          return (
            <div className="space-y-5">
              {/* Header & Auto-Refresh Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                    <Activity className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        Monitor Aktivitas Ujian Real-Time
                      </h2>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-800 uppercase">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        Auto-Refresh 6 dtk
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Pantau peserta yang sedang masuk ruang ujian, sisa waktu, status layar penuh, pelanggaran, dan kode yang sedang diketik secara langsung.
                      {livePresenceUpdatedAt
                        ? ` · Diperbarui ${new Date(livePresenceUpdatedAt).toLocaleTimeString('id-ID')}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSection('submissions')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buka Hasil Ujian ({submissions.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadLivePresence(false)}
                    disabled={livePresenceLoading}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${livePresenceLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Segarkan</span>
                  </button>
                </div>
              </div>

              {/* Locked Exam Sessions Quick Unlock (if any) */}
              {lockedStudents.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-amber-950">
                      Peserta Terkunci Pelanggaran ({lockedStudents.length}):
                    </p>
                    {lockedStudents.length > 1 && (
                      <button
                        type="button"
                        disabled={unlockingAllLocked}
                        onClick={() => void handleUnlockAllLockedExams()}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                        <span>Buka Kunci Semua</span>
                      </button>
                    )}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {lockedStudents.map((s) => (
                      <div
                        key={s.nis}
                        className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                      >
                        <span className="font-semibold text-slate-900">
                          {s.nama} ({s.kelas})
                        </span>
                        <button
                          type="button"
                          disabled={unlockingNis === s.nis || unlockingAllLocked}
                          onClick={() => void handleUnlockExam(s.nis, s.nama)}
                          className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                        >
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          <span>{unlockingNis === s.nis ? '...' : 'Buka Kunci'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="flex items-center gap-4 rounded-2xl border border-sky-200/80 bg-gradient-to-br from-[#F0F9FF] to-[#E0F2FE]/60 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm shadow-sky-600/30">
                    <Users className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-sky-800 uppercase">
                      Peserta Ujian Online
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-sky-950">
                      {examPresence.length}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]/55 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/30">
                    <Code2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                      Sedang Mengerjakan
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-emerald-950">
                      {activeWorkingCount}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-[#EEF2FF] to-[#E0E7FF]/55 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
                    <Clock className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-indigo-800 uppercase">
                      Di Lobi / Selesai
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-indigo-950">
                      {lobbyOrDoneCount}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-2xl border border-rose-200/80 bg-gradient-to-br from-[#FFF1F2] to-[#FFE4E6]/60 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm shadow-rose-600/30">
                    <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-rose-800 uppercase">
                      Terkunci Pelanggaran
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-rose-950">
                      {lockedStudents.length}
                    </p>
                  </div>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={examMonitorSearch}
                      onChange={(e) => setExamMonitorSearch(e.target.value)}
                      placeholder="Cari peserta, NIS, atau paket ujian..."
                      className="h-10 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
                    />
                  </div>
                  <select
                    value={examMonitorClassFilter}
                    onChange={(e) => setExamMonitorClassFilter(e.target.value)}
                    className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="ALL">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'active', label: 'Sedang Ujian' },
                      { id: 'locked', label: 'Terkunci' },
                      { id: 'lobby', label: 'Di Lobi' },
                      { id: 'finished', label: 'Selesai' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setExamMonitorStageFilter(f.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        examMonitorStageFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Exam Participants Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Peserta &amp; Status</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Paket Soal &amp; Tahap</th>
                      <th className="px-4 py-3 text-center">Sisa Waktu</th>
                      <th className="px-4 py-3 text-center">Pengawasan</th>
                      <th className="px-4 py-3 text-right">Terakhir Aktif</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredExamLive.map((p) => {
                      const isOnline = p.status === 'online';
                      const stage = p.examStage ?? (p.moduleId ? 'active' : 'lobby');
                      const viol = p.examViolations ?? 0;
                      return (
                        <tr key={p.nis} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  isOnline
                                    ? 'bg-emerald-500 ring-4 ring-emerald-100'
                                    : 'bg-amber-400 ring-4 ring-amber-100'
                                }`}
                              />
                              <div>
                                <div className="font-semibold text-slate-900">{p.nama}</div>
                                <div className="flex items-center gap-1.5 font-mono text-xs text-slate-500">
                                  <span>{p.nis}</span>
                                  <span>·</span>
                                  <span
                                    className={`font-sans text-[11px] font-semibold ${
                                      isOnline ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {isOnline ? 'Online' : 'Tab di belakang'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-700">
                            {p.kelas}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  stage === 'active'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : stage === 'locked'
                                      ? 'bg-rose-100 text-rose-800'
                                      : stage === 'finished'
                                        ? 'bg-blue-100 text-blue-800'
                                        : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {stage === 'active'
                                  ? 'Sedang Ujian'
                                  : stage === 'locked'
                                    ? 'Terkunci'
                                    : stage === 'finished'
                                      ? 'Selesai'
                                      : 'Lobi Persiapan'}
                              </span>
                              {typeof p.codeLines === 'number' && stage === 'active' && (
                                <span className="font-mono text-[11px] text-slate-500">
                                  {p.codeLines} baris kode
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-800">
                              {p.moduleTitle || 'Ruang Ujian'}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs font-bold tabular-nums text-slate-800">
                            {stage === 'active' ? (
                              <span
                                className={
                                  (p.examSecondsLeft ?? 999) <= 300
                                    ? 'text-rose-600'
                                    : 'text-slate-900'
                                }
                              >
                                {formatExamClock(p.examSecondsLeft)}
                              </span>
                            ) : (
                              <span className="font-normal text-slate-400">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                              {stage === 'active' && (
                                <span
                                  className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    p.isFullscreen === false
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-emerald-100 text-emerald-700'
                                  }`}
                                >
                                  {p.isFullscreen === false ? 'Non-Fullscreen' : 'Fullscreen'}
                                </span>
                              )}
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  viol > 0
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {viol} pelanggaran
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>{formatRelativeSeconds(p.secondsSinceSeen)}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {p.codeSnippet !== undefined && stage === 'active' && (
                                <button
                                  type="button"
                                  onClick={() => setInspectingLiveStudent(p)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                                >
                                  <Eye className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                                  <span>Lihat Kode</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={actingMonitorNis === p.nis}
                                onClick={() => void handleForceFinishExam(p.nis, p.nama)}
                                title="Tarik kode terakhir siswa ke menu Hasil Ujian dan tandai Selesai"
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Tarik ke Hasil</span>
                              </button>
                              <button
                                type="button"
                                disabled={actingMonitorNis === p.nis}
                                onClick={() => void handleResetStudentLogin(p.nis, p.nama)}
                                title="Reset sesi login siswa agar bisa login ulang (kode & sisa waktu tetap tersimpan)"
                                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Reset Login</span>
                              </button>
                              <button
                                type="button"
                                disabled={actingMonitorNis === p.nis}
                                onClick={() => void handleKickStudentFromExam(p.nis, p.nama)}
                                title="Keluarkan siswa dari ujian dan reset sesi ujiannya dari awal"
                                className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
                              >
                                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Keluarkan</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredExamLive.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-4 py-12 text-center">
                          <p className="text-sm font-semibold text-slate-700">
                            {examPresence.length === 0
                              ? 'Belum ada peserta yang sedang berada di ruang ujian saat ini.'
                              : 'Tidak ada peserta ujian yang cocok dengan filter pencarian.'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Peserta akan otomatis muncul di sini saat login dan membuka halaman Ujian. Untuk melihat jawaban yang sudah dikumpulkan, buka menu <strong>Hasil Ujian</strong>.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* ==================== 1B. HASIL PEKERJAAN SISWA ==================== */}
        {section === 'submissions' && (
          <div className="space-y-4">
            {/* Header & Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Monitor Ujian &amp; Kiriman Kode ({filteredSubmissions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Periksa kode Python siswa, lihat output eksekusi &amp; pelanggaran, serta berikan nilai guru.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedSubmissionIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteSubmission({
                        mode: 'bulk',
                        count: selectedSubmissionIds.length,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Terpilih ({selectedSubmissionIds.length})
                  </button>
                )}
                <button
                  onClick={() => void loadAdminOverview()}
                  disabled={loadingData}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  onClick={handleExportSubmissionsCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Codingan
                </button>
              </div>
            </div>

            {/* Exam Source Info Banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3 text-xs text-blue-900">
              <p>
                Soal yang diujikan kepada siswa, pilihan <strong>kelas tujuan</strong>, serta{' '}
                <strong>durasi waktu ujian</strong> dikelola melalui menu{' '}
                <strong>Kelola Soal → tab Soal Ujian</strong>.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSection('questions');
                  setQuestionKind('exam');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 shrink-0"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Atur Soal Ujian</span>
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <div className="relative min-w-[240px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama siswa, kelas, NISN, atau judul..."
                  className="w-full rounded-lg border border-slate-300 py-2 pr-3 pl-9 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="ALL">Semua Kelas</option>
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
              <select
                value={submissionStatusFilter}
                onChange={(e) =>
                  setSubmissionStatusFilter(e.target.value as 'all' | 'Sukses' | 'Error' | 'ungraded')
                }
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="all">Semua Status</option>
                <option value="Sukses">Sukses</option>
                <option value="Error">Error</option>
                <option value="ungraded">Belum Dinilai</option>
              </select>
            </div>

            {/* Submissions Table */}
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={
                            filteredSubmissions.length > 0 &&
                            filteredSubmissions.every((s) => selectedSubmissionIds.includes(s.id))
                          }
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedSubmissionIds(filteredSubmissions.map((s) => s.id));
                            } else {
                              setSelectedSubmissionIds([]);
                            }
                          }}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                      </th>
                      <th className="px-3 py-3">Waktu Kirim</th>
                      <th className="px-3 py-3">Nama Siswa</th>
                      <th className="px-3 py-3">Kelas</th>
                      <th className="px-3 py-3">NISN</th>
                      <th className="px-3 py-3">Judul</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-center">Pelanggaran</th>
                      <th className="px-3 py-3 text-center">Nilai Guru</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredSubmissions
                      .slice(
                        (Math.min(
                          submissionsPage,
                          Math.max(1, Math.ceil(filteredSubmissions.length / submissionsPageSize)),
                        ) -
                          1) *
                          submissionsPageSize,
                        Math.min(
                          submissionsPage,
                          Math.max(1, Math.ceil(filteredSubmissions.length / submissionsPageSize)),
                        ) * submissionsPageSize,
                      )
                      .map((sub) => {
                      const isChecked = selectedSubmissionIds.includes(sub.id);
                      const formattedTime = new Date(sub.submittedAt).toLocaleString('id-ID');
                      return (
                        <tr
                          key={sub.id}
                          className={`transition-colors hover:bg-slate-50/80 ${
                            isChecked ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedSubmissionIds((prev) =>
                                    prev.includes(sub.id) ? prev : [...prev, sub.id]
                                  );
                                } else {
                                  setSelectedSubmissionIds((prev) =>
                                    prev.filter((id) => id !== sub.id)
                                  );
                                }
                              }}
                              className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-slate-600">{formattedTime}</td>
                          <td className="px-3 py-3 font-semibold text-slate-900">{sub.nama}</td>
                          <td className="px-3 py-3">
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                              {sub.kelas}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono text-slate-600">
                            {sub.nis}
                          </td>
                          <td className="px-3 py-3 font-medium text-slate-800">{sub.judul}</td>
                          <td className="px-3 py-3">
                            {sub.status === 'Sukses' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                                <CheckCircle2 className="h-3 w-3" />
                                Sukses
                              </span>
                            ) : sub.status === 'Error' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-red-200">
                                <XCircle className="h-3 w-3" />
                                Error
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
                                <AlertCircle className="h-3 w-3" />
                                Belum Dijalankan
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            {sub.pelanggaran > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700 ring-1 ring-red-200">
                                <ShieldAlert className="h-3 w-3" />
                                {sub.pelanggaran}
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-500">
                                0
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center">
                            {sub.nilaiGuru === null ? (
                              <span className="text-[11px] italic text-slate-400">Belum dinilai</span>
                            ) : (
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  sub.nilaiGuru >= settings.kkm
                                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                                    : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                                }`}
                              >
                                {sub.nilaiGuru}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenInspectSubmission(sub)}
                                className="rounded-full bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-blue-700"
                              >
                                Periksa &amp; Nilai
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDeleteSubmission({ mode: 'single', sub })
                                }
                                title="Hapus kiriman"
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {filteredSubmissions.length === 0 && (
                <div className="px-6 py-10 text-center text-xs text-slate-500">
                  Belum ada kiriman hasil pekerjaan siswa yang sesuai filter.
                </div>
              )}
              <TablePagination
                totalItems={filteredSubmissions.length}
                currentPage={submissionsPage}
                pageSize={submissionsPageSize}
                onPageChange={setSubmissionsPage}
                onPageSizeChange={setSubmissionsPageSize}
              />
            </div>
          </div>
        )}

        {/* ==================== 2. KELOLA SOAL (UJIAN & MODUL) ==================== */}
        {section === 'questions' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Kelola Bank Soal & Modul Latihan
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Buat, ubah, aktifkan, atau hapus paket soal ujian dan modul pembelajaran lengkap dengan kasus uji otomatis Python & C++.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionKind('exam');
                      setModuleDraft(null);
                      setEditingModuleId(null);
                    }}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      questionKind === 'exam'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Soal Ujian ({examPackages.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionKind('module');
                      setExamDraft(null);
                      setEditingExamId(null);
                    }}
                    className={`rounded-md px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      questionKind === 'module'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Modul Belajar ({learningModules.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (questionKind === 'exam') {
                      setEditingExamId(null);
                      setExamDraft(structuredClone(DEFAULT_EXAM_DRAFT));
                    } else {
                      setEditingModuleId(null);
                      setModuleDraft({
                        ...structuredClone(DEFAULT_MODULE_DRAFT),
                        order: sortedLearningModules.length + 1,
                      });
                    }
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{questionKind === 'exam' ? 'Tambah Soal Ujian' : 'Tambah Modul Belajar'}</span>
                </button>
              </div>
            </div>

            {/* EXAM PACKAGE FORM */}
            {questionKind === 'exam' && examDraft && (
              <form
                onSubmit={handleSaveExam}
                className="space-y-5 rounded-xl border border-blue-200 bg-white p-6"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <h3 className="text-base font-bold text-slate-900">
                    {editingExamId ? 'Ubah Paket Soal Ujian' : 'Buat Paket Soal Ujian Baru'}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewTarget({ kind: 'exam', exam: examDraft })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview Tampilan Siswa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExamDraft(null);
                        setEditingExamId(null);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-semibold text-slate-700">Judul Soal Ujian</label>
                    <input
                      type="text"
                      required
                      value={examDraft.title}
                      onChange={(e) => setExamDraft({ ...examDraft, title: e.target.value })}
                      placeholder="Contoh: Ujian Praktik — Konversi Suhu Celcius"
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700">Tingkat / Kelas</label>
                    <input
                      type="text"
                      value={examDraft.grade}
                      onChange={(e) => setExamDraft({ ...examDraft, grade: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700">Durasi (menit)</label>
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={examDraft.durationMinutes}
                      onChange={(e) =>
                        setExamDraft({
                          ...examDraft,
                          durationMinutes: Math.max(1, Math.min(240, Number(e.target.value) || 45)),
                        })
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                    />
                  </div>
                </div>

                {/* Target Classes Selector */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-bold text-indigo-950">
                        Kelas Tujuan Ujian
                      </label>
                      <p className="text-[11px] text-slate-600">
                        Pilih kelas mana saja yang akan menerima soal ini. Kosongkan untuk menampilkan ke <strong>Semua Kelas</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExamDraft({ ...examDraft, targetClasses: [] })}
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                        (examDraft.targetClasses ?? []).length === 0
                          ? 'bg-indigo-600 text-white'
                          : 'border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50'
                      }`}
                    >
                      Semua Kelas
                    </button>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {Array.from(new Set([...classes, ...(examDraft.targetClasses ?? [])])).map((cls) => {
                      const selected = (examDraft.targetClasses ?? []).includes(cls);
                      return (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => {
                            const current = examDraft.targetClasses ?? [];
                            const next = selected
                              ? current.filter((c) => c !== cls)
                              : [...current, cls];
                            setExamDraft({ ...examDraft, targetClasses: next });
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                          <span>{cls}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Target Siswa Tertentu (Opsional) */}
                  <div className="mt-4 border-t border-indigo-200/80 pt-3.5">
                    {(() => {
                      const selectedClassesNorm = (examDraft.targetClasses ?? []).map((c) =>
                        c.trim().toLowerCase(),
                      );
                      const selectedStudents = examDraft.targetStudents ?? [];
                      const selectedStudentsSet = new Set(
                        selectedStudents.map((n) => n.trim().toLowerCase()),
                      );
                      const q = examStudentSearch.trim().toLowerCase();
                      const candidateStudents = students.filter((s) => {
                        if (
                          selectedClassesNorm.length > 0 &&
                          !selectedClassesNorm.includes(s.kelas.trim().toLowerCase())
                        ) {
                          return false;
                        }
                        if (!q) return true;
                        return (
                          s.nama.toLowerCase().includes(q) ||
                          s.nis.toLowerCase().includes(q) ||
                          s.kelas.toLowerCase().includes(q)
                        );
                      });
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <label className="block text-xs font-bold text-indigo-950">
                                Siswa Tertentu Saja (Opsional)
                              </label>
                              <p className="text-[11px] text-slate-600">
                                Kosongkan agar semua siswa di kelas terpilih ikut ujian. Centang
                                siswa tertentu jika hanya sebagian siswa yang ujian (siswa lain di
                                kelas yang sama tetap mengerjakan modul).
                              </p>
                            </div>
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 border border-indigo-200">
                              {selectedStudents.length > 0
                                ? `${selectedStudents.length} siswa dipilih`
                                : 'Semua siswa di kelas tujuan'}
                            </span>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={examStudentSearch}
                              onChange={(e) => setExamStudentSearch(e.target.value)}
                              placeholder="Cari nama / NISN siswa..."
                              className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const merged = Array.from(
                                  new Set([
                                    ...selectedStudents,
                                    ...candidateStudents.map((s) => s.nis),
                                  ]),
                                );
                                setExamDraft({ ...examDraft, targetStudents: merged });
                              }}
                              className="h-8 rounded-lg border border-indigo-300 bg-white px-2.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                            >
                              Pilih Semua ({candidateStudents.length})
                            </button>
                            {selectedStudents.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setExamDraft({ ...examDraft, targetStudents: [] })}
                                className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Kosongkan
                              </button>
                            )}
                          </div>

                          <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-indigo-200/80 bg-white p-2">
                            {candidateStudents.length === 0 ? (
                              <p className="py-3 text-center text-xs text-slate-400">
                                Tidak ada siswa yang cocok dengan filter kelas / pencarian.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                                {candidateStudents.map((st) => {
                                  const checked = selectedStudentsSet.has(
                                    st.nis.trim().toLowerCase(),
                                  );
                                  return (
                                    <label
                                      key={st.nis}
                                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                        checked
                                          ? 'border-indigo-500 bg-indigo-50 text-indigo-950'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          const next = checked
                                            ? selectedStudents.filter(
                                                (n) =>
                                                  n.trim().toLowerCase() !==
                                                  st.nis.trim().toLowerCase(),
                                              )
                                            : [...selectedStudents, st.nis];
                                          setExamDraft({ ...examDraft, targetStudents: next });
                                        }}
                                        className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                                      />
                                      <span className="min-w-0 truncate font-medium">
                                        {st.nama}
                                      </span>
                                      <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
                                        {st.kelas}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                  {/* Token Akses Masuk Ujian (Per Paket Soal) */}
                  <div className="mt-4 border-t border-indigo-200/80 pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <label className="block text-xs font-bold text-indigo-950">
                          Token Masuk Ujian untuk Soal Ini (Opsional)
                        </label>
                        <p className="text-[11px] text-slate-600">
                          Jika diisi, siswa wajib memasukkan kode token ini sebelum bisa masuk ke
                          ujian ini. Setiap paket soal bisa memiliki token berbeda. Kosongkan jika
                          tidak perlu token.
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          examDraft.accessToken?.trim()
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {examDraft.accessToken?.trim() ? 'Token Aktif' : 'Tanpa Token'}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={examDraft.accessToken ?? ''}
                        onChange={(e) =>
                          setExamDraft({
                            ...examDraft,
                            accessToken: e.target.value
                              .toUpperCase()
                              .replace(/[^A-Z0-9-]/g, '')
                              .slice(0, 16),
                          })
                        }
                        placeholder="Kosongkan atau buat token, misal: K8M4P2"
                        className="h-9 min-w-[200px] flex-1 rounded-lg border border-indigo-300 bg-white px-3 font-mono text-sm font-bold tracking-widest text-slate-900 uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
                          let generated = '';
                          for (let i = 0; i < 6; i++) {
                            generated += chars[Math.floor(Math.random() * chars.length)];
                          }
                          setExamDraft({ ...examDraft, accessToken: generated });
                        }}
                        className="h-9 rounded-lg border border-indigo-300 bg-white px-3 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                      >
                        Buat Token Acak
                      </button>
                      {examDraft.accessToken?.trim() && (
                        <button
                          type="button"
                          onClick={() => setExamDraft({ ...examDraft, accessToken: '' })}
                          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Nonaktifkan
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Deskripsi Soal</label>
                  <textarea
                    rows={2}
                    required
                    value={examDraft.description}
                    onChange={(e) => setExamDraft({ ...examDraft, description: e.target.value })}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Instruksi & Ketentuan (satu poin per baris)
                  </label>
                  <textarea
                    rows={3}
                    value={examDraft.instructions.join('\n')}
                    onChange={(e) =>
                      setExamDraft({
                        ...examDraft,
                        instructions: e.target.value.split('\n'),
                      })
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Contoh Input</label>
                    <textarea
                      rows={2}
                      value={examDraft.sampleInput}
                      onChange={(e) => setExamDraft({ ...examDraft, sampleInput: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Contoh Output</label>
                    <textarea
                      rows={2}
                      value={examDraft.sampleOutput}
                      onChange={(e) => setExamDraft({ ...examDraft, sampleOutput: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Kode Awal Python 3
                    </label>
                    <textarea
                      rows={6}
                      value={examDraft.starterCode.python}
                      onChange={(e) =>
                        setExamDraft({
                          ...examDraft,
                          starterCode: { ...examDraft.starterCode, python: e.target.value },
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Kode Awal C++ 17
                    </label>
                    <textarea
                      rows={6}
                      value={examDraft.starterCode.cpp}
                      onChange={(e) =>
                        setExamDraft({
                          ...examDraft,
                          starterCode: { ...examDraft.starterCode, cpp: e.target.value },
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                </div>

                {/* Test Cases Builder */}
                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800">
                      Kasus Uji Penilaian Otomatis ({examDraft.testCases.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftTestCases('exam', (prev) => [
                          ...prev,
                          {
                            id: `tc-${Date.now()}`,
                            label: `Kasus Uji ${prev.length + 1}`,
                            input: '',
                            expectedOutput: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tambah Kasus Uji</span>
                    </button>
                  </div>

                  <div className="mt-3 space-y-3">
                    {examDraft.testCases.map((tc, idx) => (
                      <div
                        key={tc.id}
                        className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-12"
                      >
                        <div className="md:col-span-3">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Label Uji
                          </label>
                          <input
                            type="text"
                            value={tc.label}
                            onChange={(e) =>
                              updateDraftTestCases('exam', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, label: e.target.value } : item,
                                ),
                              )
                            }
                            className="mt-1 h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Input (stdin)
                          </label>
                          <textarea
                            rows={2}
                            value={tc.input}
                            onChange={(e) =>
                              updateDraftTestCases('exam', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, input: e.target.value } : item,
                                ),
                              )
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Output Harapan
                          </label>
                          <textarea
                            rows={2}
                            required
                            value={tc.expectedOutput}
                            onChange={(e) =>
                              updateDraftTestCases('exam', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expectedOutput: e.target.value } : item,
                                ),
                              )
                            }
                            className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-end justify-end md:col-span-1">
                          <button
                            type="button"
                            disabled={examDraft.testCases.length <= 1}
                            onClick={() =>
                              updateDraftTestCases('exam', (prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-200 pt-4">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={examDraft.active !== false}
                      onChange={(e) => setExamDraft({ ...examDraft, active: e.target.checked })}
                      className="h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>Tampilkan paket ini di halaman Ujian siswa</span>
                  </label>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExamDraft(null);
                        setEditingExamId(null);
                      }}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingQuestion}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300"
                    >
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{savingQuestion ? 'Menyimpan...' : 'Simpan Paket Soal'}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* LEARNING MODULE FORM */}
            {questionKind === 'module' && moduleDraft && (
              <form
                onSubmit={handleSaveModule}
                className="space-y-5 rounded-xl border border-blue-200 bg-white p-6"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <h3 className="text-base font-bold text-slate-900">
                    {editingModuleId ? 'Ubah Modul Latihan' : 'Buat Modul Latihan Baru'}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewTarget({ kind: 'module', module: moduleDraft })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Preview Tampilan Siswa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModuleDraft(null);
                        setEditingModuleId(null);
                      }}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="md:col-span-4">
                    <label className="block text-xs font-semibold text-slate-700">Judul Modul</label>
                    <input
                      type="text"
                      required
                      value={moduleDraft.title}
                      onChange={(e) => setModuleDraft({ ...moduleDraft, title: e.target.value })}
                      placeholder="Contoh: 06. Pencarian Linier pada Daftar"
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="md:col-span-1">
                    <label className="block text-xs font-semibold text-slate-700">Urutan</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={moduleDraft.order ?? 1}
                      onChange={(e) =>
                        setModuleDraft({
                          ...moduleDraft,
                          order: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-2.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700">Kelas</label>
                    <input
                      type="text"
                      value={moduleDraft.grade}
                      onChange={(e) => setModuleDraft({ ...moduleDraft, grade: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-xs font-semibold text-slate-700">Topik</label>
                    <input
                      type="text"
                      value={moduleDraft.topic}
                      onChange={(e) => setModuleDraft({ ...moduleDraft, topic: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700">Estimasi</label>
                    <input
                      type="text"
                      value={moduleDraft.duration}
                      onChange={(e) => setModuleDraft({ ...moduleDraft, duration: e.target.value })}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">
                      Penjelasan Materi Pembelajaran (Mendukung blok ```python ... ```)
                    </label>
                    <span className="font-mono text-[10px] text-slate-400">
                      {(moduleDraft.material ?? '').length.toLocaleString('id-ID')} karakter
                    </span>
                  </div>
                  <textarea
                    rows={10}
                    value={moduleDraft.material ?? ''}
                    onChange={(e) => setModuleDraft({ ...moduleDraft, material: e.target.value })}
                    placeholder="Tuliskan penjelasan konsep Python dan contoh kode agar siswa memahami materi sebelum mengerjakan tugas..."
                    className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold text-slate-700">
                        Petunjuk Belajar (satu per baris)
                      </label>
                      <span className="font-mono text-[10px] text-slate-400">
                        {moduleDraft.hints.join('\n').length.toLocaleString('id-ID')} karakter
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={moduleDraft.hints.join('\n')}
                      onChange={(e) =>
                        setModuleDraft({ ...moduleDraft, hints: e.target.value.split('\n') })
                      }
                      className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Contoh Input</label>
                    <textarea
                      rows={2}
                      value={moduleDraft.sampleInput}
                      onChange={(e) => setModuleDraft({ ...moduleDraft, sampleInput: e.target.value })}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-slate-700">Tugas Latihan</label>
                    <span className="font-mono text-[10px] text-slate-400">
                      {moduleDraft.objective.length.toLocaleString('id-ID')} karakter
                    </span>
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={moduleDraft.objective}
                    onChange={(e) =>
                      setModuleDraft({
                        ...moduleDraft,
                        objective: e.target.value,
                        description: e.target.value,
                      })
                    }
                    placeholder="Tuliskan instruksi tugas latihan yang harus dikerjakan siswa pada modul ini..."
                    className="mt-1.5 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Kode Awal Python 3</label>
                    <textarea
                      rows={6}
                      value={moduleDraft.starterCode.python}
                      onChange={(e) =>
                        setModuleDraft({
                          ...moduleDraft,
                          starterCode: { ...moduleDraft.starterCode, python: e.target.value },
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Kode Awal C++ 17</label>
                    <textarea
                      rows={6}
                      value={moduleDraft.starterCode.cpp}
                      onChange={(e) =>
                        setModuleDraft({
                          ...moduleDraft,
                          starterCode: { ...moduleDraft.starterCode, cpp: e.target.value },
                        })
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 bg-[#0F172A] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </div>
                </div>

                {/* Test Cases for Module */}
                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-800">
                      Kasus Uji Modul ({moduleDraft.testCases.length})
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftTestCases('module', (prev) => [
                          ...prev,
                          {
                            id: `tc-${Date.now()}`,
                            label: `Uji ${prev.length + 1}`,
                            input: '',
                            expectedOutput: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Tambah Uji</span>
                    </button>
                  </div>

                  <div className="mt-3 space-y-3">
                    {moduleDraft.testCases.map((tc, idx) => (
                      <div
                        key={tc.id}
                        className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-12"
                      >
                        <div className="md:col-span-3">
                          <input
                            type="text"
                            value={tc.label}
                            placeholder="Label"
                            onChange={(e) =>
                              updateDraftTestCases('module', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, label: e.target.value } : item,
                                ),
                              )
                            }
                            className="h-9 w-full rounded border border-slate-300 bg-white px-2.5 text-xs"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <textarea
                            rows={2}
                            value={tc.input}
                            placeholder="Input"
                            onChange={(e) =>
                              updateDraftTestCases('module', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, input: e.target.value } : item,
                                ),
                              )
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <textarea
                            rows={2}
                            value={tc.expectedOutput}
                            placeholder="Output Harapan"
                            onChange={(e) =>
                              updateDraftTestCases('module', (prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expectedOutput: e.target.value } : item,
                                ),
                              )
                            }
                            className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-center justify-end md:col-span-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraftTestCases('module', (prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Buka Akses Modul Langsung (Bypass Urutan Modul) */}
                <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-bold text-violet-950">
                        Buka Akses Modul Langsung (Lewati Modul Sebelumnya)
                      </label>
                      <p className="text-[11px] text-slate-600">
                        Kelas atau siswa yang dipilih di sini dapat langsung mengerjakan modul ini
                        meskipun belum menyelesaikan modul sebelumnya.
                      </p>
                    </div>
                    {((moduleDraft.unlockedClasses?.length ?? 0) > 0 ||
                      (moduleDraft.unlockedStudents?.length ?? 0) > 0) && (
                      <button
                        type="button"
                        onClick={() =>
                          setModuleDraft({
                            ...moduleDraft,
                            unlockedClasses: [],
                            unlockedStudents: [],
                          })
                        }
                        className="rounded-lg border border-violet-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-50"
                      >
                        Reset ke Urutan Normal
                      </button>
                    )}
                  </div>

                  <div>
                    <p className="text-[11px] font-semibold text-slate-700">
                      Buka untuk Seluruh Siswa di Kelas:
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {Array.from(
                        new Set([...classes, ...(moduleDraft.unlockedClasses ?? [])]),
                      ).map((cls) => {
                        const selected = (moduleDraft.unlockedClasses ?? []).includes(cls);
                        return (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => {
                              const current = moduleDraft.unlockedClasses ?? [];
                              const next = selected
                                ? current.filter((c) => c !== cls)
                                : [...current, cls];
                              setModuleDraft({ ...moduleDraft, unlockedClasses: next });
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                              selected
                                ? 'border-violet-600 bg-violet-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {selected && <Check className="h-3 w-3" aria-hidden="true" />}
                            <span>{cls}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t border-violet-200/70 pt-3">
                    {(() => {
                      const unlockedStudents = moduleDraft.unlockedStudents ?? [];
                      const unlockedSet = new Set(
                        unlockedStudents.map((n) => n.trim().toLowerCase()),
                      );
                      const q = moduleUnlockStudentSearch.trim().toLowerCase();
                      const filtered = students.filter((s) => {
                        if (
                          moduleUnlockClassFilter !== 'ALL' &&
                          s.kelas.trim().toLowerCase() !==
                            moduleUnlockClassFilter.trim().toLowerCase()
                        ) {
                          return false;
                        }
                        if (!q) return true;
                        return (
                          s.nama.toLowerCase().includes(q) ||
                          s.nis.toLowerCase().includes(q) ||
                          s.kelas.toLowerCase().includes(q)
                        );
                      });
                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-semibold text-slate-700">
                              Buka untuk Siswa Tertentu ({unlockedStudents.length} dipilih):
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                value={moduleUnlockClassFilter}
                                onChange={(e) => setModuleUnlockClassFilter(e.target.value)}
                                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700"
                              >
                                <option value="ALL">Semua Kelas</option>
                                {classes.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={moduleUnlockStudentSearch}
                                onChange={(e) => setModuleUnlockStudentSearch(e.target.value)}
                                placeholder="Cari nama / NISN..."
                                className="h-8 w-44 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const merged = Array.from(
                                    new Set([
                                      ...unlockedStudents,
                                      ...filtered.map((s) => s.nis),
                                    ]),
                                  );
                                  setModuleDraft({ ...moduleDraft, unlockedStudents: merged });
                                }}
                                className="h-8 rounded-lg border border-violet-300 bg-white px-2.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-50"
                              >
                                Pilih Semua ({filtered.length})
                              </button>
                            </div>
                          </div>

                          <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-violet-200/80 bg-white p-2">
                            {filtered.length === 0 ? (
                              <p className="py-3 text-center text-xs text-slate-400">
                                Tidak ada siswa yang cocok.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                                {filtered.map((st) => {
                                  const checked = unlockedSet.has(st.nis.trim().toLowerCase());
                                  return (
                                    <label
                                      key={st.nis}
                                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                        checked
                                          ? 'border-violet-500 bg-violet-50 text-violet-950'
                                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() => {
                                          const next = checked
                                            ? unlockedStudents.filter(
                                                (n) =>
                                                  n.trim().toLowerCase() !==
                                                  st.nis.trim().toLowerCase(),
                                              )
                                            : [...unlockedStudents, st.nis];
                                          setModuleDraft({
                                            ...moduleDraft,
                                            unlockedStudents: next,
                                          });
                                        }}
                                        className="h-3.5 w-3.5 rounded border-slate-300 text-violet-600"
                                      />
                                      <span className="min-w-0 truncate font-medium">
                                        {st.nama}
                                      </span>
                                      <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-500">
                                        {st.kelas}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setModuleDraft(null);
                      setEditingModuleId(null);
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuestion}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingQuestion ? 'Menyimpan...' : 'Simpan Modul'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* LIST OF EXAM PACKAGES */}
            {questionKind === 'exam' && (
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {examPackages.map((pkg) => (
                  <div
                    key={pkg.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span
                          className={`font-semibold ${
                            pkg.active !== false ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {pkg.active !== false ? 'Aktif untuk Ujian' : 'Disembunyikan'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{pkg.grade}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{pkg.durationMinutes} menit</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{pkg.testCases.length} kasus uji</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-slate-500">Kelas:</span>
                        {pkg.targetClasses && pkg.targetClasses.length > 0 ? (
                          pkg.targetClasses.map((cls) => (
                            <span
                              key={cls}
                              className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200"
                            >
                              {cls}
                            </span>
                          ))
                        ) : (
                          <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            Semua Kelas
                          </span>
                        )}
                        {pkg.targetStudents && pkg.targetStudents.length > 0 && (
                          <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">
                            Khusus {pkg.targetStudents.length} Siswa Tertentu
                          </span>
                        )}
                        {pkg.accessToken && pkg.accessToken.trim() && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-amber-900">
                            Token: {pkg.accessToken.trim()}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-base font-semibold text-slate-900">{pkg.title}</h3>
                      <p className="mt-1 text-sm text-slate-600">{pkg.description}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewTarget({ kind: 'exam', exam: pkg })}
                        title="Lihat tampilan soal seperti siswa"
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleExamActive(pkg)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {pkg.active !== false ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExamId(pkg.id);
                          const { id: _id, ...rest } = pkg;
                          setExamDraft(structuredClone(rest));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(pkg.id)}
                        title="Hapus soal ujian"
                        className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
                {examPackages.length === 0 && (
                  <p className="px-5 py-10 text-center text-sm text-slate-500">
                    Belum ada paket soal ujian. Klik <strong>Tambah Soal Ujian</strong> untuk memulai.
                  </p>
                )}
              </div>
            )}

            {/* LIST OF LEARNING MODULES */}
            {questionKind === 'module' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-900">
                  <span>
                    Urutan modul di bawah ini menentukan urutan belajar dan pembukaan kunci materi siswa di Roadmap.
                  </span>
                  <span className="font-semibold">
                    {reorderingModules ? 'Menyimpan urutan...' : `${sortedLearningModules.length} Modul`}
                  </span>
                </div>
                <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                  {sortedLearningModules.map((mod, idx) => (
                    <div
                      key={mod.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="inline-flex items-center rounded-md bg-blue-100 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                            #{idx + 1}
                          </span>
                          <BookOpen className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                          <span>{mod.grade}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mod.topic}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mod.duration}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{mod.testCases.length} uji</span>
                        </div>
                        <h3 className="mt-1 text-base font-semibold text-slate-900">{mod.title}</h3>
                        <p className="mt-1 text-sm text-slate-600">{mod.description}</p>
                        {((mod.unlockedClasses && mod.unlockedClasses.length > 0) ||
                          (mod.unlockedStudents && mod.unlockedStudents.length > 0)) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-violet-700">
                              Dibuka langsung:
                            </span>
                            {(mod.unlockedClasses ?? []).map((cls) => (
                              <span
                                key={cls}
                                className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700"
                              >
                                Kelas {cls}
                              </span>
                            ))}
                            {mod.unlockedStudents && mod.unlockedStudents.length > 0 && (
                              <span className="inline-flex items-center rounded-md border border-fuchsia-200 bg-fuchsia-50 px-2 py-0.5 text-[11px] font-semibold text-fuchsia-700">
                                {mod.unlockedStudents.length} Siswa Tertentu
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="mr-1 inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveModuleOrder(mod.id, 'up')}
                            disabled={idx === 0 || reorderingModules}
                            title="Pindahkan ke atas"
                            aria-label={`Pindahkan ${mod.title} ke atas`}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveModuleOrder(mod.id, 'down')}
                            disabled={idx === sortedLearningModules.length - 1 || reorderingModules}
                            title="Pindahkan ke bawah"
                            aria-label={`Pindahkan ${mod.title} ke bawah`}
                            className="rounded-md p-1.5 text-slate-600 hover:bg-white hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewTarget({ kind: 'module', module: mod })}
                          title="Lihat tampilan modul seperti siswa"
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingModuleId(mod.id);
                            const { id: _id, ...rest } = mod;
                            setModuleDraft(structuredClone(rest));
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteModule(mod.id)}
                          title="Hapus modul"
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {sortedLearningModules.length === 0 && (
                    <p className="px-5 py-10 text-center text-sm text-slate-500">
                      Belum ada modul belajar. Klik <strong>Tambah Modul Belajar</strong> untuk memulai.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== ROADMAP PROGRESS ==================== */}
        {section === 'roadmap' && (
          <div className="space-y-5">
            {/* Header & Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div>
                <h2 className="text-base font-bold text-slate-900">Progres Roadmap Belajar Siswa</h2>
                <p className="text-xs text-slate-500">Pantau kemajuan modul Python setiap siswa, tandai selesai, buka kembali, atau reset progres secara manual.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadRoadmapProgress()}
                  disabled={roadmapLoading}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${roadmapLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/30"><Users className="h-6 w-6" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="text-[11px] font-bold tracking-wider text-blue-800 uppercase">Total Siswa</p><p className="mt-0.5 text-2xl font-extrabold tabular-nums text-blue-950">{roadmapProgress.length}</p></div>
              </div>
              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-[#EEF2FF] to-[#E0E7FF]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30"><Route className="h-6 w-6" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="text-[11px] font-bold tracking-wider text-indigo-800 uppercase">Total Modul</p><p className="mt-0.5 text-2xl font-extrabold tabular-nums text-indigo-950">{roadmapProgress.length > 0 ? roadmapProgress[0].totalModules : 0}</p></div>
              </div>
              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-sm shadow-emerald-500/30"><TrendingUp className="h-6 w-6" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">Rata-Rata Progres</p><p className="mt-0.5 text-2xl font-extrabold tabular-nums text-emerald-950">{roadmapProgress.length > 0 ? Math.round(roadmapProgress.reduce((a, b) => a + b.progressPercent, 0) / roadmapProgress.length) : 0}%</p></div>
              </div>
              <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-rose-200/80 bg-gradient-to-br from-[#FFF1F2] to-[#FFF1F2]/55 p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-rose-500 text-white shadow-sm shadow-rose-500/30"><Lock className="h-6 w-6" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="text-[11px] font-bold tracking-wider text-rose-800 uppercase">Belum Memulai</p><p className="mt-0.5 text-2xl font-extrabold tabular-nums text-rose-950">{roadmapProgress.filter((p) => p.completedCount === 0).length}</p></div>
              </div>
            </div>
            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input type="search" value={roadmapSearch} onChange={(e) => setRoadmapSearch(e.target.value)} placeholder="Cari NIS atau nama siswa..." className="h-10 w-60 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm" />
                </div>
                <select value={roadmapClassFilter} onChange={(e) => setRoadmapClassFilter(e.target.value)} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                  <option value="ALL">Semua Kelas</option>
                  {classes.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Progress Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Siswa &amp; NIS</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Bahasa</th>
                    <th className="px-4 py-3 text-right">Selesai</th>
                    <th className="px-4 py-3 text-right">Progres</th>
                    <th className="px-4 py-3">Status Ujian</th>
                    <th className="px-4 py-3 text-right">Terakhir Selesai</th>
                    <th className="px-4 py-3">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredRoadmap
                    .slice(
                      (Math.min(
                        roadmapPage,
                        Math.max(1, Math.ceil(filteredRoadmap.length / roadmapPageSize)),
                      ) -
                        1) *
                        roadmapPageSize,
                      Math.min(
                        roadmapPage,
                        Math.max(1, Math.ceil(filteredRoadmap.length / roadmapPageSize)),
                      ) * roadmapPageSize,
                    )
                    .map((p) => {
                    const lastTitle = p.completedModules.length > 0 ? learningModules.find((m) => p.completedModules.includes(m.id))?.title ?? p.lastCompletedTitle : '-';
                    return (
                      <tr key={p.nis} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3"><div className="font-medium text-slate-900">{p.nama}</div><div className="font-mono text-xs text-slate-500">{p.nis}</div></td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{p.kelas}</td>
                        <td className="px-4 py-3">{p.bahasa === 'cpp' ? 'C++' : 'Python'}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">{p.completedCount} / {p.totalModules}</td>
                        <td className="px-4 py-3"><div className="w-full bg-slate-200 rounded-full h-2"><div className="bg-indigo-600 h-2 rounded-full transition-all duration-300" style={{ width: `${p.progressPercent}%` }}></div></div><div className="text-[10px] font-mono text-slate-500 mt-0.5">{p.progressPercent}%</div></td>
                        <td className="px-4 py-3"><span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${p.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' : p.status === 'Dihentikan (Pelanggaran)' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'}`}>{p.status}</span></td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-slate-600">{lastTitle}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectingRoadmapStudent(p);
                                setInspectingRoadmapModuleId(null);
                                setRoadmapManualCode('');
                                setRoadmapAiRec(null);
                                setRoadmapAiError(null);
                              }}
                              disabled={roadmapLoading}
                              className="rounded-md p-1.5 text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800"
                              title="Detail modul"
                            >
                              <Route className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button type="button" onClick={() => handleResetRoadmapModules(p.nis, p.nama)} disabled={roadmapLoading || roadmapActionLoading[p.nis]} className="rounded-md p-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-800" title="Reset progres"><RotateCcw className="h-4 w-4" aria-hidden="true" /></button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRoadmap.length === 0 && (
                    <tr><td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-500">Belum ada data progres roadmap. Klik Segarkan untuk memuat data.</td></tr>
                  )}
                </tbody>
              </table>
              <TablePagination
                totalItems={filteredRoadmap.length}
                currentPage={roadmapPage}
                pageSize={roadmapPageSize}
                onPageChange={setRoadmapPage}
                onPageSizeChange={setRoadmapPageSize}
              />
            </div>
          </div>
        )}
        {/* Detail Modal */}
        {inspectingRoadmapStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" onClick={() => setInspectingRoadmapStudent(null)}>
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Detail Progres: {inspectingRoadmapStudent.nama}</h3>
                  <p className="text-xs text-slate-500">{inspectingRoadmapStudent.nis} · {inspectingRoadmapStudent.kelas}</p>
                </div>
                <button type="button" onClick={() => setInspectingRoadmapStudent(null)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X className="h-4 w-4" aria-hidden="true" /></button>
              </div>
              <div className="p-6 overflow-y-auto max-h-[75vh]">
                {/* Ringkasan */}
                <div className="mb-6">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">Progres Ringkasan</h4>
                  <div className="flex items-center gap-4">
                    <div className="flex-1"><div className="w-full bg-slate-200 rounded-full h-3"><div className="bg-indigo-600 h-3 rounded-full" style={{ width: `${inspectingRoadmapStudent.progressPercent}%` }}></div></div><div className="text-xs font-semibold text-slate-900 mt-1">{inspectingRoadmapStudent.progressPercent}% selesai</div></div>
                    <div className="text-right"><div className="text-2xl font-bold tabular-nums text-indigo-600">{inspectingRoadmapStudent.completedCount}</div><div className="text-xs text-slate-500">dari {inspectingRoadmapStudent.totalModules} modul</div></div>
                  </div>
                </div>

                {/* Daftar Modul */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50">
                      <tr>
                        <th className="px-4 py-3 text-xs font-semibold text-slate-600">Modul</th>
                        <th className="px-4 py-3 text-xs font-semibold text-slate-600 text-right">Selesai</th>
                        <th className="px-4 py-3 text-xs font-semibold text-slate-600 text-right">Nilai</th>
                        <th className="px-4 py-3 text-xs font-semibold text-slate-600 text-right">Aksi &amp; Koreksi AI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sortedLearningModules.map((mod) => {
                        const done = inspectingRoadmapStudent.completedModules.includes(mod.id);
                        const hasCode = Boolean(inspectingRoadmapStudent.moduleSubmissions?.[mod.id]?.code);
                        const isInspectingMod = inspectingRoadmapModuleId === mod.id;
                        return (
                          <tr key={mod.id} className={isInspectingMod ? 'bg-violet-50/40' : 'hover:bg-slate-50'}>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900">{mod.title}</div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                                <span>{mod.topic} · {mod.duration}</span>
                                {hasCode && (
                                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                    Kode Tersimpan
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${done ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                                {done ? 'Selesai' : 'Belum'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={moduleGradeInput[`${inspectingRoadmapStudent.nis}:${mod.id}`] ?? ''}
                                  onChange={(e) =>
                                    setModuleGradeInput((prev) => ({
                                      ...prev,
                                      [`${inspectingRoadmapStudent.nis}:${mod.id}`]: e.target.value,
                                    }))
                                  }
                                  placeholder="–"
                                  className="h-7 w-16 rounded border border-slate-300 px-2 text-right text-xs font-mono font-semibold text-slate-800 focus:border-blue-500 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSaveModuleGrade(inspectingRoadmapStudent.nis, mod.id, mod.title)
                                  }
                                  disabled={savingModuleGrade[`${inspectingRoadmapStudent.nis}:${mod.id}`]}
                                  className="rounded bg-indigo-600 px-2 py-1 text-[10px] font-semibold text-white disabled:opacity-60 hover:bg-indigo-700"
                                >
                                  Simpan
                                </button>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSelectRoadmapAiModule(inspectingRoadmapStudent, mod.id)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                    isInspectingMod
                                      ? 'bg-violet-600 text-white'
                                      : 'border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100'
                                  }`}
                                  title="Lihat kode siswa & koreksi dengan AI"
                                >
                                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{isInspectingMod ? 'Tutup' : 'Periksa & Nilai'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleRoadmapModule(inspectingRoadmapStudent.nis, mod.id, mod.title, done)}
                                  disabled={roadmapActionLoading[inspectingRoadmapStudent.nis]}
                                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${done ? 'bg-rose-50 text-rose-700 hover:bg-rose-100' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
                                >
                                  {done ? 'Buka Kembali' : 'Tandai Selesai'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {inspectingRoadmapModuleId && (() => {
                  const selectedMod = sortedLearningModules.find((m) => m.id === inspectingRoadmapModuleId);
                  if (!selectedMod) return null;
                  const savedSub = inspectingRoadmapStudent.moduleSubmissions?.[selectedMod.id];
                  return (
                    <div className="mt-4 space-y-3 rounded-xl border border-violet-200 bg-slate-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h5 className="text-xs font-bold text-slate-900">
                            Koreksi Tugas Roadmap: {selectedMod.title}
                          </h5>
                          <p className="text-[11px] text-slate-600">
                            Ketentuan: {selectedMod.objective || selectedMod.description}
                          </p>
                        </div>
                        {savedSub && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {savedSub.totalTests ? `Lulus ${savedSub.passedTests ?? 0}/${savedSub.totalTests} uji` : 'Terkirim'}{' '}
                            · {new Date(savedSub.submittedAt).toLocaleString('id-ID')}
                          </span>
                        )}
                      </div>

                      <div>
                        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            {savedSub
                              ? 'Kode Jawaban Siswa (dapat disesuaikan sebelum analisis jika perlu)'
                              : 'Belum ada kode tersimpan otomatis untuk modul ini — tempel kode siswa di bawah untuk dianalisis AI'}
                          </label>
                          <div className="flex items-center gap-1.5">
                            {(testRunStatus !== 'idle' || testRunSegments.length > 0) && (
                              <button
                                type="button"
                                onClick={() => void resetTestRunState()}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition-colors hover:bg-slate-100"
                              >
                                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                <span>Reset Output</span>
                              </button>
                            )}
                            {testRunStatus === 'running' || testRunStatus === 'waiting_input' ? (
                              <button
                                type="button"
                                onClick={handleStopSubmittedCodeRun}
                                className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rose-700"
                              >
                                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                                <span>Hentikan</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!roadmapManualCode.trim()}
                                onClick={() => void handleRunSubmittedCode(roadmapManualCode)}
                                className="inline-flex items-center gap-1.5 rounded-md bg-[#0284C7] px-3 py-1 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-[#0369A1] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                <span>Jalankan</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <textarea
                          rows={6}
                          value={roadmapManualCode}
                          onChange={(e) => setRoadmapManualCode(e.target.value)}
                          placeholder="# Kode Python siswa untuk modul ini..."
                          className="w-full rounded-lg border border-slate-300 bg-[#0F172A] p-3 font-mono text-xs text-slate-100 focus:border-violet-500 focus:outline-none"
                        />
                      </div>

                      {/* Live Teacher Execution Output for Roadmap Code */}
                      {(testRunStatus !== 'idle' ||
                        testRunSegments.length > 0 ||
                        testRunUiPreview !== null) && (
                        <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] shadow-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#11192C] px-3.5 py-2">
                            <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                              <Terminal className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                              <span>Hasil Uji Jalankan Kode</span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  testRunStatus === 'success'
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : testRunStatus === 'error'
                                      ? 'bg-rose-500/20 text-rose-300'
                                      : testRunStatus === 'waiting_input'
                                        ? 'bg-amber-500/20 text-amber-300'
                                        : 'bg-sky-500/20 text-sky-300'
                                }`}
                              >
                                {testRunStatus === 'success'
                                  ? 'Sukses'
                                  : testRunStatus === 'error'
                                    ? 'Error'
                                    : testRunStatus === 'waiting_input'
                                      ? 'Menunggu Input'
                                      : 'Menjalankan...'}
                              </span>
                            </div>
                            {testRunElapsedMs > 0 && (
                              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                                {testRunElapsedMs} ms
                              </span>
                            )}
                          </div>
                          <div className="max-h-52 overflow-auto p-3.5 font-mono text-xs leading-relaxed text-slate-100">
                            {testRunStatus === 'running' &&
                              testRunSegments.length === 0 &&
                              !testRunUiPreview && (
                                <p className="text-sky-300">
                                  {testRunStatusDetail || 'Menjalankan kode Python...'}
                                </p>
                              )}
                            {testRunSegments.map((seg) => (
                              <span
                                key={seg.id}
                                className={`whitespace-pre-wrap break-words ${
                                  seg.kind === 'stderr'
                                    ? 'text-rose-400'
                                    : seg.kind === 'info'
                                      ? 'text-slate-400'
                                      : 'text-slate-100'
                                }`}
                              >
                                {seg.text}
                              </span>
                            ))}
                            {testRunStatus === 'waiting_input' && testRunPrompt !== null && (
                              <form
                                onSubmit={handleSubmitTestInput}
                                className="mt-2 flex flex-wrap items-center gap-2"
                              >
                                {testRunPrompt && (
                                  <span className="whitespace-pre-wrap text-amber-300">
                                    {testRunPrompt}
                                  </span>
                                )}
                                <input
                                  type="text"
                                  autoFocus
                                  value={testRunInputVal}
                                  onChange={(e) => setTestRunInputVal(e.target.value)}
                                  placeholder="Ketik input lalu Enter..."
                                  className="min-w-[160px] flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-sky-600 px-2.5 py-1 font-sans text-[11px] font-semibold text-white hover:bg-sky-700"
                                >
                                  Kirim
                                </button>
                              </form>
                            )}
                          </div>
                        </div>
                      )}

                      {savedSub?.output && (
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                          <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                            Output Eksekusi Tersimpan
                          </p>
                          <pre className="mt-1 max-h-24 overflow-auto font-mono text-[11px] text-slate-700 whitespace-pre-wrap">
                            {savedSub.output}
                          </pre>
                        </div>
                      )}

                      <AiGradingPanel
                        title={`Rekomendasi Nilai — ${selectedMod.title}`}
                        description="Sistem akan memeriksa kode tugas roadmap terhadap tujuan soal, petunjuk, dan kasus uji modul ini."
                        kkm={settings.kkm}
                        loading={roadmapAiLoading}
                        error={roadmapAiError}
                        recommendation={roadmapAiRec}
                        onAnalyze={() => void handleRequestRoadmapAiGrade(selectedMod)}
                        onApply={() => void handleApplyRoadmapAiGrade(selectedMod)}
                        applyLabel="Terapkan & Simpan Nilai"
                        applying={Boolean(savingModuleGrade[`${inspectingRoadmapStudent.nis}:${selectedMod.id}`])}
                      />
                    </div>
                  );
                })()}

                <div className="mt-4 flex items-center gap-2">
                  <button type="button" onClick={() => { handleResetRoadmapModules(inspectingRoadmapStudent.nis, inspectingRoadmapStudent.nama); setInspectingRoadmapStudent(null); }} disabled={roadmapActionLoading[inspectingRoadmapStudent.nis]} className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /><span>Reset Semua Progres</span></button>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* ==================== MONITOR SISWA LIVE ==================== */}
        {section === 'live' && (() => {
          const learningPresence = livePresence.filter((p) => p.view !== 'exam');
          const onlineCount = learningPresence.length;
          const workingModuleCount = learningPresence.filter((p) => p.view === 'module').length;
          const browsingRoadmapCount = learningPresence.filter((p) => p.view === 'roadmap').length;
          const filteredLive = learningPresence.filter((p) => {
            if (liveClassFilter !== 'ALL' && p.kelas !== liveClassFilter) return false;
            if (liveViewFilter !== 'all' && p.view !== liveViewFilter) return false;
            const q = liveSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              p.nama.toLowerCase().includes(q) ||
              p.nis.toLowerCase().includes(q) ||
              p.kelas.toLowerCase().includes(q) ||
              (p.moduleTitle ?? '').toLowerCase().includes(q)
            );
          });

          const renderRunBadge = (runStatus?: LiveStudentPresence['runStatus']) => {
            if (!runStatus || runStatus === 'idle') return null;
            if (runStatus === 'running') {
              return (
                <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                  <span className="h-1.5 w-1.5 animate-ping rounded-full bg-sky-500" />
                  Menjalankan
                </span>
              );
            }
            if (runStatus === 'waiting_input') {
              return (
                <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  Menunggu Input
                </span>
              );
            }
            if (runStatus === 'success') {
              return (
                <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  Eksekusi Sukses
                </span>
              );
            }
            return (
              <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                Ada Error
              </span>
            );
          };

          return (
            <div className="space-y-5">
              {/* Header & Live Refresh Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                    <Activity className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900">
                        Monitor Aktivitas Siswa Live
                      </h2>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-emerald-800 uppercase">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                        Auto-Refresh 6 dtk
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Menampilkan siswa yang sedang login dan modul roadmap yang sedang dibuka/dikerjakan secara real-time.
                      {livePresenceUpdatedAt
                        ? ` · Diperbarui ${new Date(livePresenceUpdatedAt).toLocaleTimeString('id-ID')}`
                        : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadLivePresence(false)}
                  disabled={livePresenceLoading}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${livePresenceLoading ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Segarkan</span>
                </button>
              </div>

              {/* KPI Cards */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="flex items-center gap-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5]/55 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-600/30">
                    <Users className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                      Siswa Online (Belajar)
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-emerald-950">
                      {onlineCount}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-2xl border border-blue-200/80 bg-gradient-to-br from-[#EFF6FF] to-[#DBEAFE]/55 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-600/30">
                    <Code2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-blue-800 uppercase">
                      Mengerjakan Modul
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-blue-950">
                      {workingModuleCount}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-4 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-[#EEF2FF] to-[#E0E7FF]/55 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
                    <Route className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-indigo-800 uppercase">
                      Di Halaman Roadmap
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-indigo-950">
                      {browsingRoadmapCount}
                    </p>
                  </div>
                </div>
              </div>

              {/* Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={liveSearch}
                      onChange={(e) => setLiveSearch(e.target.value)}
                      placeholder="Cari siswa, NIS, atau modul..."
                      className="h-10 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
                    />
                  </div>
                  <select
                    value={liveClassFilter}
                    onChange={(e) => setLiveClassFilter(e.target.value)}
                    className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="ALL">Semua Kelas</option>
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'module', label: 'Mengerjakan Modul' },
                      { id: 'roadmap', label: 'Di Roadmap' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setLiveViewFilter(f.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                        liveViewFilter === f.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Student Presence Table */}
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Siswa &amp; Status</th>
                      <th className="px-4 py-3">Kelas</th>
                      <th className="px-4 py-3">Aktivitas &amp; Modul Saat Ini</th>
                      <th className="px-4 py-3">Progres Roadmap</th>
                      <th className="px-4 py-3 text-right">Terakhir Aktif</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredLive.map((p) => {
                      const pct =
                        p.totalModules > 0
                          ? Math.round((p.completedCount / p.totalModules) * 100)
                          : 0;
                      const isOnline = p.status === 'online';
                      return (
                        <tr key={p.nis} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                  isOnline
                                    ? 'bg-emerald-500 ring-4 ring-emerald-100'
                                    : 'bg-amber-400 ring-4 ring-amber-100'
                                }`}
                                title={isOnline ? 'Aktif di halaman' : 'Idle / Tab di latar belakang'}
                              />
                              <div>
                                <div className="font-semibold text-slate-900">{p.nama}</div>
                                <div className="flex items-center gap-1.5 font-mono text-xs text-slate-500">
                                  <span>{p.nis}</span>
                                  <span>·</span>
                                  <span
                                    className={`font-sans text-[11px] font-semibold ${
                                      isOnline ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    {isOnline ? 'Online' : 'Tab di belakang'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-slate-700 font-medium">
                            {p.kelas}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                                  p.view === 'module'
                                    ? 'bg-blue-100 text-blue-800'
                                    : p.view === 'exam'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-indigo-100 text-indigo-800'
                                }`}
                              >
                                {p.view === 'module'
                                  ? 'Mengerjakan Modul'
                                  : p.view === 'exam'
                                    ? 'Mode Ujian'
                                    : 'Melihat Roadmap'}
                              </span>
                              {renderRunBadge(p.runStatus)}
                              {typeof p.codeLines === 'number' && p.view !== 'roadmap' && (
                                <span className="font-mono text-[11px] text-slate-500">
                                  {p.codeLines} baris kode
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs font-semibold text-slate-800">
                              {p.moduleTitle ||
                                (p.view === 'roadmap'
                                  ? 'Menjelajahi daftar modul roadmap'
                                  : '-')}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <div className="w-32">
                              <div className="flex items-center justify-between text-[11px] font-mono text-slate-600">
                                <span>
                                  {p.completedCount}/{p.totalModules} modul
                                </span>
                                <span className="font-bold text-indigo-700">{pct}%</span>
                              </div>
                              <div className="mt-1 h-2 w-full rounded-full bg-slate-200">
                                <div
                                  className="h-2 rounded-full bg-indigo-600 transition-all duration-300"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                              <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                              <span>{formatRelativeSeconds(p.secondsSinceSeen)}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {p.codeSnippet !== undefined && p.view !== 'roadmap' ? (
                              <button
                                type="button"
                                onClick={() => setInspectingLiveStudent(p)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                              >
                                <Eye className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                                <span>Lihat Kode Live</span>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filteredLive.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-12 text-center">
                          <p className="text-sm font-semibold text-slate-700">
                            {learningPresence.length === 0
                              ? 'Belum ada siswa yang sedang belajar di Roadmap saat ini.'
                              : 'Tidak ada siswa online yang cocok dengan filter pencarian.'}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            Siswa akan otomatis muncul di daftar ini beberapa detik setelah login dan membuka halaman Roadmap atau Modul Belajar.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}

        {/* Modal Cuplikan Kode Live Siswa (dipakai bersama oleh Monitor Ujian & Monitor Siswa) */}
        {inspectingLiveStudent && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            onClick={() => setInspectingLiveStudent(null)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    <h3 className="text-base font-bold text-slate-900">
                      Kode Live — {inspectingLiveStudent.nama}
                    </h3>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    NIS {inspectingLiveStudent.nis} · {inspectingLiveStudent.kelas} ·{' '}
                    {inspectingLiveStudent.moduleTitle || 'Aktivitas Belajar'} · Diperbarui{' '}
                    {formatRelativeSeconds(inspectingLiveStudent.secondsSinceSeen)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectingLiveStudent(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="overflow-y-auto p-5">
                <pre className="max-h-[55vh] overflow-auto rounded-xl bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {inspectingLiveStudent.codeSnippet?.trim()
                    ? inspectingLiveStudent.codeSnippet
                    : '# (Editor siswa saat ini masih kosong)'}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 3. KELOLA NILAI (GRADEBOOK) ==================== */}
        {section === 'grades' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Kelola Nilai & Pemeriksaan Kode
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Evaluasi nilai otomatis terhadap KKM ({settings.kkm}), ubah skor manual, tinjau jawaban kode siswa, dan unduh rekap CSV/Excel.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProtectedFile(
                      '/api/students/export?format=xlsx',
                      'rekap-nilai-kodesma.xlsx',
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-emerald-800"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unduh Nilai (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProtectedFile(
                      '/api/students/export?format=csv',
                      'rekap-nilai-kodesma.csv',
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-700 bg-white px-3.5 text-xs font-semibold text-emerald-800 whitespace-nowrap shrink-0 hover:bg-emerald-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unduh Nilai (.csv)</span>
                </button>
              </div>
            </div>

            {/* Filters */}
            {lockedStudents.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-950">
                    Siswa Terkunci Saat Ini ({lockedStudents.length}):
                  </p>
                  {lockedStudents.length > 1 && (
                    <button
                      type="button"
                      disabled={unlockingAllLocked}
                      onClick={() => void handleUnlockAllLockedExams()}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      <Unlock className="h-3 w-3" aria-hidden="true" />
                      <span>Buka Kunci Semua</span>
                    </button>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {lockedStudents.map((s) => (
                    <div
                      key={s.nis}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-slate-900">
                        {s.nama} ({s.kelas})
                      </span>
                      <button
                        type="button"
                        disabled={unlockingNis === s.nis || unlockingAllLocked}
                        onClick={() => void handleUnlockExam(s.nis, s.nama)}
                        className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                        <span>{unlockingNis === s.nis ? '...' : 'Buka Kunci'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari NIS atau nama siswa..."
                    className="h-10 w-60 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
                  />
                </div>
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="ALL">Semua Kelas</option>
                  {classes.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'pass', label: `Lulus (>=${settings.kkm})` },
                    { id: 'remedial', label: 'Remedial' },
                    { id: 'ungraded', label: 'Belum Dinilai' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setKkmFilter(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      kkmFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Module Legend & Final Score Formula */}
            {sortedLearningModules.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-600">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="font-bold text-slate-800">Keterangan Modul:</span>
                  {sortedLearningModules.map((mod, idx) => (
                    <span key={mod.id} className="inline-flex items-center gap-1">
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-800">
                        M{idx + 1}
                      </span>
                      <span className="text-slate-700">{mod.title}</span>
                    </span>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  <strong>Rata²</strong> = jumlah nilai modul dibagi total {sortedLearningModules.length} modul ·{' '}
                  <strong>Akhir</strong> ={' '}
                  <span className="font-mono font-semibold text-slate-700">
                    (Rata² + Ujian) / 2
                  </span>{' '}
                  (komponen yang belum dinilai dihitung 0).
                </p>
              </div>
            )}

            {/* Gradebook Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3 whitespace-nowrap">Siswa</th>
                    <th className="px-2.5 py-3 whitespace-nowrap" title="Kelas">
                      Kls
                    </th>
                    {sortedLearningModules.map((mod, idx) => (
                      <th
                        key={mod.id}
                        title={mod.title}
                        className="px-2 py-3 text-center whitespace-nowrap font-mono text-[11px] text-indigo-700"
                      >
                        M{idx + 1}
                      </th>
                    ))}
                    <th
                      className="px-2.5 py-3 text-right whitespace-nowrap text-indigo-800"
                      title={`Rata-Rata Semua Modul (dibagi ${sortedLearningModules.length} modul)`}
                    >
                      Rata²
                    </th>
                    <th
                      className="px-2.5 py-3 text-right whitespace-nowrap text-blue-800"
                      title="Nilai Ujian"
                    >
                      Ujian
                    </th>
                    <th
                      className="px-2.5 py-3 text-right whitespace-nowrap text-slate-900"
                      title="Nilai Akhir = (Rata-Rata Modul + Nilai Ujian) / 2"
                    >
                      Akhir
                    </th>
                    <th className="px-2.5 py-3 whitespace-nowrap" title="Ketuntasan KKM">
                      KKM
                    </th>
                    <th className="px-3 py-3 whitespace-nowrap" title="Status Ujian">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredGrades
                    .slice(
                      (Math.min(
                        gradesPage,
                        Math.max(1, Math.ceil(filteredGrades.length / gradesPageSize)),
                      ) -
                        1) *
                        gradesPageSize,
                      Math.min(
                        gradesPage,
                        Math.max(1, Math.ceil(filteredGrades.length / gradesPageSize)),
                      ) * gradesPageSize,
                    )
                    .map((s) => {
                    const { avgModules, gradedModulesCount, examScore, finalScore } =
                      computeGradeSummary(s);
                    const kkmStatus =
                      finalScore === null
                        ? 'Belum Dinilai'
                        : finalScore >= settings.kkm
                          ? 'Lulus KKM'
                          : 'Remedial';
                    return (
                      <tr key={s.nis} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-900">{s.nama}</div>
                          <div className="font-mono text-xs text-slate-500">
                            {s.nis} · {s.bahasa === 'cpp' ? 'C++' : 'Python'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{s.kelas}</td>
                        {sortedLearningModules.map((mod) => {
                          const mg = s.moduleGrades?.[mod.id];
                          const hasGrade = typeof mg === 'number' && !Number.isNaN(mg);
                          return (
                            <td
                              key={mod.id}
                              title={`${mod.title}: ${hasGrade ? mg : 'Belum dinilai'}`}
                              className="px-2.5 py-3 text-center font-mono text-xs tabular-nums"
                            >
                              {hasGrade ? (
                                <span
                                  className={`inline-flex min-w-[2rem] justify-center rounded-md px-1.5 py-0.5 font-semibold ${
                                    mg >= settings.kkm
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {mg}
                                </span>
                              ) : (
                                <span className="text-slate-300">-</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-2.5 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                          {avgModules !== null ? (
                            <span
                              title={`Total nilai dari ${gradedModulesCount}/${sortedLearningModules.length} modul dibagi ${sortedLearningModules.length} modul`}
                              className="inline-flex rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-800"
                            >
                              {avgModules}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {editingGradeNis === s.nis ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={editGradeVal}
                                onChange={(e) => setEditGradeVal(e.target.value)}
                                className="h-8 w-16 rounded border border-blue-500 px-2 text-right text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveGrade(s.nis)}
                                className="rounded bg-blue-700 px-2 py-1 text-[11px] text-white"
                              >
                                Simpan
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingGradeNis(s.nis);
                                setEditGradeVal(examScore !== null ? String(examScore) : '');
                              }}
                              title="Klik untuk ubah nilai ujian"
                              className="text-blue-700 hover:text-blue-900 hover:underline"
                            >
                              {examScore !== null ? examScore : '-'}
                            </button>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-sm font-extrabold tabular-nums whitespace-nowrap">
                          {finalScore !== null ? (
                            <span
                              title={`(${avgModules ?? 0} + ${examScore ?? 0}) / 2 = ${finalScore}`}
                              className={`inline-flex rounded-lg px-2.5 py-0.5 ${
                                finalScore >= settings.kkm
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {finalScore}
                            </span>
                          ) : (
                            <span className="font-normal text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              kkmStatus === 'Lulus KKM'
                                ? 'text-emerald-700'
                                : kkmStatus === 'Remedial'
                                  ? 'text-amber-700'
                                  : 'text-slate-500'
                            }
                          >
                            {kkmStatus}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              s.status === 'Dihentikan (Pelanggaran)'
                                ? 'text-red-700'
                                : s.status === 'Selesai'
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                            }
                          >
                            {s.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredGrades.length === 0 && (
                    <tr>
                      <td
                        colSpan={7 + sortedLearningModules.length}
                        className="px-4 py-10 text-center text-sm text-slate-500"
                      >
                        Tidak ada data nilai sesuai filter yang dipilih.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <TablePagination
                totalItems={filteredGrades.length}
                currentPage={gradesPage}
                pageSize={gradesPageSize}
                onPageChange={setGradesPage}
                onPageSizeChange={setGradesPageSize}
              />
            </div>

            {/* Code Inspection & AI Grading Modal */}
            {inspectingStudent && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
                role="dialog"
                aria-modal="true"
              >
                <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Jawaban Ujian — {inspectingStudent.nama}
                      </h3>
                      <p className="text-xs text-slate-500">
                        NIS {inspectingStudent.nis} · {inspectingStudent.kelas} ·{' '}
                        {inspectingStudent.paketUjian || 'Ujian Pemrograman'} ·{' '}
                        {inspectingStudent.bahasa === 'cpp' ? 'C++ 17' : 'Python 3'} · Nilai:{' '}
                        <strong className="text-slate-800">{inspectingStudent.nilai ?? '-'}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectingStudent(null)}
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="space-y-4 overflow-y-auto p-5">
                    <pre className="max-h-72 overflow-auto rounded-lg bg-[#0F172A] p-4 font-mono text-xs leading-relaxed text-slate-100 whitespace-pre-wrap">
                      {inspectingStudent.kodeTerakhir}
                    </pre>

                    <AiGradingPanel
                      title="Rekomendasi Nilai (Ujian)"
                      description="Periksa kode jawaban ujian siswa berdasarkan deskripsi, instruksi, dan kasus uji paket soal terkait."
                      kkm={settings.kkm}
                      loading={examAiLoading}
                      error={examAiError}
                      recommendation={examAiRec}
                      onAnalyze={() => void handleRequestExamAiGrade()}
                      onApply={() => void handleApplyExamAiGrade()}
                      applyLabel="Terapkan & Simpan Nilai"
                      applying={applyingExamAiGrade}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== 4. DATA SISWA ==================== */}
        {section === 'students' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">Data Siswa</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Unggah data siswa secara massal dari CSV/Excel, ubah biodata, buka kunci sesi ujian, atau reset sesi kelas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!confirmResetAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmResetAll(true)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Semua Ujian</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs">
                    <span className="font-semibold text-red-900">Reset semua nilai & status?</span>
                    <button
                      type="button"
                      onClick={handleResetAllSessions}
                      className="rounded bg-red-700 px-2.5 py-1 font-semibold text-white hover:bg-red-800"
                    >
                      Ya, Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetAll(false)}
                      className="font-semibold text-slate-700 underline"
                    >
                      Batal
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowAddStudent((v) => !v)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tambah Siswa</span>
                </button>
              </div>
            </div>

            {/* Bulk CSV/Excel Import Card */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Impor Massal CSV / Excel</h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Mendukung file <span className="font-mono">.csv</span> dan{' '}
                  <span className="font-mono">.xlsx</span> dengan kolom NIS, Nama Lengkap, Kelas, dan Bahasa.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx"
                  className="hidden"
                  onChange={(e) => handleBulkUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-800"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unggah CSV / Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProtectedFile(
                      '/api/students/template?format=xlsx',
                      'template-siswa-kodesma.xlsx',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Template Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProtectedFile(
                      '/api/students/template?format=csv',
                      'template-siswa-kodesma.csv',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <span>Template CSV</span>
                </button>
              </div>
            </div>

            {showAddStudent && (
              <form
                onSubmit={handleAddStudent}
                className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  placeholder="NIS (misal: 2026099)"
                  value={newNis}
                  onChange={(e) => setNewNis(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 px-3 font-mono text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Nama Lengkap"
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2"
                />
                <input
                  type="text"
                  required
                  placeholder="Kelas"
                  value={newKelas}
                  onChange={(e) => setNewKelas(e.target.value)}
                  className="h-10 rounded-lg border border-slate-300 px-3 text-sm"
                />
                <div className="flex gap-2">
                  <select
                    value={newBahasa}
                    onChange={(e) => setNewBahasa(e.target.value as Language)}
                    className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
                  >
                    <option value="python">Python</option>
                    <option value="cpp">C++</option>
                  </select>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-800"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            )}

            {/* Filter Row */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari NIS atau nama siswa..."
                  className="h-10 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
                />
              </div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL">Semua Kelas</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Students Table */}
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">NIS</th>
                    <th className="px-4 py-3">Nama Lengkap</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Bahasa</th>
                    <th className="px-4 py-3">Roadmap</th>
                    <th className="px-4 py-3">Status Ujian</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredStudents
                    .slice(
                      (Math.min(
                        studentsPage,
                        Math.max(1, Math.ceil(filteredStudents.length / studentsPageSize)),
                      ) -
                        1) *
                        studentsPageSize,
                      Math.min(
                        studentsPage,
                        Math.max(1, Math.ceil(filteredStudents.length / studentsPageSize)),
                      ) * studentsPageSize,
                    )
                    .map((s) => (
                    <tr key={s.nis} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono text-xs font-medium tabular-nums text-slate-700">
                        {s.nis}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {editingStudentNis === s.nis ? (
                          <input
                            type="text"
                            value={editStudentForm.nama}
                            onChange={(e) =>
                              setEditStudentForm({ ...editStudentForm, nama: e.target.value })
                            }
                            className="h-8 w-full rounded border border-blue-500 px-2 text-xs"
                          />
                        ) : (
                          s.nama
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {editingStudentNis === s.nis ? (
                          <input
                            type="text"
                            value={editStudentForm.kelas}
                            onChange={(e) =>
                              setEditStudentForm({ ...editStudentForm, kelas: e.target.value })
                            }
                            className="h-8 w-24 rounded border border-blue-500 px-2 text-xs"
                          />
                        ) : (
                          s.kelas
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">
                        {editingStudentNis === s.nis ? (
                          <select
                            value={editStudentForm.bahasa}
                            onChange={(e) =>
                              setEditStudentForm({
                                ...editStudentForm,
                                bahasa: e.target.value as Language,
                              })
                            }
                            className="h-8 rounded border border-blue-500 bg-white px-2 text-xs"
                          >
                            <option value="python">Python</option>
                            <option value="cpp">C++</option>
                          </select>
                        ) : s.bahasa === 'cpp' ? (
                          'C++'
                        ) : (
                          'Python'
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                        {s.completedModules?.length ?? 0}/{learningModules.length} Modul
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold">
                        <span
                          className={
                            s.status === 'Dihentikan (Pelanggaran)'
                              ? 'text-red-700'
                              : s.status === 'Selesai'
                                ? 'text-emerald-700'
                                : 'text-slate-600'
                          }
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {editingStudentNis === s.nis ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveStudentInfo(s.nis)}
                                className="rounded bg-blue-700 px-2.5 py-1 text-xs font-semibold text-white"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStudentNis(null)}
                                className="text-xs text-slate-500 hover:underline"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <>
                              {s.status === 'Dihentikan (Pelanggaran)' && (
                                <button
                                  type="button"
                                  disabled={unlockingNis === s.nis || unlockingAllLocked}
                                  onClick={() => void handleUnlockExam(s.nis, s.nama)}
                                  className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  <Unlock className="h-3 w-3" aria-hidden="true" />
                                  <span>{unlockingNis === s.nis ? 'Membuka...' : 'Buka Kunci'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStudentNis(s.nis);
                                  setEditStudentForm({
                                    nama: s.nama,
                                    kelas: s.kelas,
                                    bahasa: s.bahasa,
                                  });
                                }}
                                title="Ubah biodata siswa"
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Edit3 className="h-4 w-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(s.nis)}
                                title="Hapus siswa"
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <TablePagination
                totalItems={filteredStudents.length}
                currentPage={studentsPage}
                pageSize={studentsPageSize}
                onPageChange={setStudentsPage}
                onPageSizeChange={setStudentsPageSize}
              />
            </div>
          </div>
        )}

        {/* ==================== 5. LOG AKTIVITAS ==================== */}
        {section === 'logs' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                  Log Aktivitas & Pemantauan Kecurangan
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Rekaman real-time aktivitas ujian, perpindahan tab, keluar layar penuh, dan aksi administratif.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!confirmClearLogs ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearLogs(true)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Bersihkan Log</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs">
                    <span className="font-semibold text-red-900">Hapus semua log?</span>
                    <button
                      type="button"
                      onClick={handleClearLogs}
                      className="rounded bg-red-700 px-2.5 py-1 font-semibold text-white"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearLogs(false)}
                      className="font-semibold text-slate-700 underline"
                    >
                      Batal
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() =>
                    handleDownloadProtectedFile('/api/logs/export', 'log-aktivitas-kodesma.csv')
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Unduh Log (.csv)</span>
                </button>
              </div>
            </div>

            {lockedStudents.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 px-5 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-950">
                    Siswa Terkunci Saat Ini ({lockedStudents.length}):
                  </p>
                  {lockedStudents.length > 1 && (
                    <button
                      type="button"
                      disabled={unlockingAllLocked}
                      onClick={() => void handleUnlockAllLockedExams()}
                      className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      <Unlock className="h-3 w-3" aria-hidden="true" />
                      <span>Buka Kunci Semua</span>
                    </button>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {lockedStudents.map((s) => (
                    <div
                      key={s.nis}
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs"
                    >
                      <span className="font-semibold text-slate-900">
                        {s.nama} ({s.kelas})
                      </span>
                      <button
                        type="button"
                        disabled={unlockingNis === s.nis || unlockingAllLocked}
                        onClick={() => void handleUnlockExam(s.nis, s.nama)}
                        className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        <Unlock className="h-3 w-3" aria-hidden="true" />
                        <span>{unlockingNis === s.nis ? '...' : 'Buka Kunci'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari siswa atau jenis pelanggaran..."
                  className="h-10 w-64 rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'critical', label: 'Pelanggaran Berat' },
                    { id: 'warning', label: 'Peringatan' },
                    { id: 'normal', label: 'Normal' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setLogSeverityFilter(f.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      logSeverityFilter === f.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Siswa & NIS</th>
                    <th className="px-4 py-3">Kelas</th>
                    <th className="px-4 py-3">Aktivitas</th>
                    <th className="px-4 py-3">Tingkat</th>
                    <th className="px-4 py-3">Detail Kejadian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">
                        Belum ada log aktivitas untuk filter yang dipilih.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs
                      .slice(
                        (Math.min(
                          logsPage,
                          Math.max(1, Math.ceil(filteredLogs.length / logsPageSize)),
                        ) -
                          1) *
                          logsPageSize,
                        Math.min(
                          logsPage,
                          Math.max(1, Math.ceil(filteredLogs.length / logsPageSize)),
                        ) * logsPageSize,
                      )
                      .map((log) => (
                      <tr
                        key={log.id}
                        className={log.tingkat === 'critical' ? 'bg-red-50/40' : 'hover:bg-slate-50'}
                      >
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {new Date(log.timestamp).toLocaleString('id-ID')}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{log.nama}</div>
                          <div className="font-mono text-xs text-slate-500">{log.nis}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap">
                          {log.kelas}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {log.aktivitas}
                        </td>
                        <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              log.tingkat === 'critical'
                                ? 'text-red-700'
                                : log.tingkat === 'warning'
                                  ? 'text-amber-700'
                                  : 'text-emerald-700'
                            }
                          >
                            {log.tingkat === 'critical'
                              ? 'Pelanggaran Berat'
                              : log.tingkat === 'warning'
                                ? 'Peringatan'
                                : 'Normal'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs leading-relaxed text-slate-600">
                          {log.detail}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              <TablePagination
                totalItems={filteredLogs.length}
                currentPage={logsPage}
                pageSize={logsPageSize}
                onPageChange={setLogsPage}
                onPageSizeChange={setLogsPageSize}
              />
            </div>
          </div>
        )}

        {/* ==================== 6. PENGATURAN SISTEM & KEAMANAN ==================== */}
        {section === 'settings' && (
          <div className="space-y-6">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Pengaturan Sekolah & Keamanan Ujian
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Sesuaikan identitas sekolah, batas KKM, aturan pengawasan anti-kecurangan, dan kata sandi admin.
              </p>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="space-y-6 rounded-xl border border-slate-200 bg-white p-6"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Nama Sekolah</label>
                  <input
                    type="text"
                    required
                    value={settings.schoolName}
                    onChange={(e) => setSettings({ ...settings, schoolName: e.target.value })}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Tahun Ajaran</label>
                  <input
                    type="text"
                    required
                    value={settings.academicYear}
                    onChange={(e) => setSettings({ ...settings, academicYear: e.target.value })}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Nilai KKM (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    required
                    value={settings.kkm}
                    onChange={(e) =>
                      setSettings({ ...settings, kkm: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <h3 className="text-sm font-bold text-slate-900">Kebijakan Keamanan Mode Ujian</h3>
                <div className="mt-4 space-y-3.5">
                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.autoFullscreen}
                      onChange={(e) =>
                        setSettings({ ...settings, autoFullscreen: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Wajib Layar Penuh (Auto Fullscreen):</strong> Mengaktifkan layar penuh otomatis saat ujian dimulai dan menandai keluar layar penuh sebagai pelanggaran.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.strictTabSwitch}
                      onChange={(e) =>
                        setSettings({ ...settings, strictTabSwitch: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Hentikan Sesi Otomatis saat Pindah Tab / Fokus:</strong> Langsung menghentikan ujian, menyimpan nilai terakhir, dan mencatat ke Log Aktivitas bila siswa berpindah tab.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.blockClipboard}
                      onChange={(e) =>
                        setSettings({ ...settings, blockClipboard: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Blokir Copy-Paste &amp; Klik Kanan saat Ujian:</strong> Mencegah penyalinan kode dari luar selama sesi ujian berlangsung.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.blockClipboardInModules !== false}
                      onChange={(e) =>
                        setSettings({ ...settings, blockClipboardInModules: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Blokir Copy-Paste &amp; Klik Kanan di Modul Latihan Siswa:</strong> Mencegah siswa menempel (paste) atau menyalin kode di editor saat mengerjakan modul belajar.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.allowDebugInExam}
                      onChange={(e) =>
                        setSettings({ ...settings, allowDebugInExam: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Izinkan Fitur Debugger saat Ujian:</strong> Membolehkan siswa menelusuri langkah variabel pada kode mereka sendiri saat mengerjakan soal ujian.
                    </span>
                  </label>

                  <label className="flex items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.showExamResultDirectly !== false}
                      onChange={(e) =>
                        setSettings({ ...settings, showExamResultDirectly: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-700"
                    />
                    <span>
                      <strong>Tampilkan Nilai &amp; Rubrik Langsung Setelah Ujian:</strong> Jika aktif, siswa langsung melihat nilai akhir, rubrik penilaian, kelebihan, dan hal yang perlu diperbaiki segera setelah mengumpulkan ujian. Jika nonaktif, jawaban tetap dikoreksi otomatis dan tersimpan di halaman admin, namun tidak ditampilkan kepada siswa.
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end border-t border-slate-200 pt-4">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-300"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                </button>
              </div>
            </form>

            {/* Change Admin Passcode Card */}
            {!authStatus.isEnvManaged && (
              <form
                onSubmit={handleChangePassword}
                className="space-y-4 rounded-xl border border-slate-200 bg-white p-6"
              >
                <div className="flex items-center gap-2 text-slate-900">
                  <KeyRound className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <h3 className="text-sm font-bold">Ubah Kata Sandi Admin</h3>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Kata Sandi Saat Ini
                    </label>
                    <input
                      type="password"
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Kata Sandi Baru (min. 4 karakter)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={nextPass}
                      onChange={(e) => setNextPass(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={changingPass}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
                  >
                    {changingPass ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
                  </button>
                </div>
              </form>
            )}

            {/* AI Assistant Configuration Card */}
            <div className="space-y-4 rounded-xl border border-violet-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-slate-900">
                  <Sparkles className="h-4 w-4 text-violet-600" aria-hidden="true" />
                  <h3 className="text-sm font-bold">Konfigurasi Asisten Penilai AI (Gemini)</h3>
                </div>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    aiStatus.configured
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {aiStatus.configured
                    ? `Gemini AI Aktif (${aiStatus.source === 'env' ? 'Env Server' : 'Pengaturan'} · ${aiStatus.model})`
                    : 'Mode Rubrik & Kasus Uji Otomatis (Gemini Key belum diisi)'}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-slate-600">
                Fitur koreksi AI aktif otomatis pada halaman <strong>Hasil Pekerjaan</strong> (ulangan/compiler),{' '}
                <strong>Rekap Nilai / Lihat Kode</strong> (ujian), dan <strong>Progres Roadmap</strong> (tugas modul).
                Tanpa API key, sistem tetap menilai lewat evaluator rubrik &amp; kasus uji otomatis; isi{' '}
                <strong>Gemini API Key</strong> untuk analisis kode lebih mendalam.
              </p>

              {aiStatus.source !== 'env' && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="password"
                    value={geminiApiKeyInput}
                    onChange={(e) => setGeminiApiKeyInput(e.target.value)}
                    placeholder="Tempel GEMINI_API_KEY (AIza... atau AQ....)"
                    className="h-10 min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveGeminiApiKey(false)}
                    disabled={savingAiKey}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-violet-600 px-4 text-xs font-semibold text-white hover:bg-violet-700 disabled:bg-violet-300"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingAiKey ? 'Menyimpan...' : 'Simpan Kunci Gemini'}</span>
                  </button>
                  {aiStatus.source === 'settings' && (
                    <button
                      type="button"
                      onClick={() => void handleSaveGeminiApiKey(true)}
                      disabled={savingAiKey}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-60"
                    >
                      Hapus Kunci
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Modal Periksa & Nilai Kiriman Siswa */}
        {inspectingSubmission && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-sm">
            <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              {/* Modal Header */}
              <div className="flex items-start justify-between border-b border-slate-200 bg-white px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                      {inspectingSubmission.kelas}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(inspectingSubmission.submittedAt).toLocaleString('id-ID')}
                    </span>
                    {typeof inspectingSubmission.executionTimeMs === 'number' && (
                      <span className="font-mono text-[11px] text-slate-500">
                        ({inspectingSubmission.executionTimeMs} ms)
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900">
                    {inspectingSubmission.nama} • No. {inspectingSubmission.nis}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-blue-700">
                    {inspectingSubmission.judul}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCloseInspectSubmission}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Tutup jendela periksa"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                {/* 1. Source Code Window (jawaban_siswa.py) */}
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] shadow-sm">
                  <div className="flex items-center justify-between border-b border-slate-800 bg-[#11192C] px-4 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                      <FileCode2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                      <span className="font-mono">jawaban_siswa.py</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(inspectingSubmission.code);
                          setCopiedSubCode(true);
                          setTimeout(() => setCopiedSubCode(false), 1800);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        {copiedSubCode ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedSubCode ? 'Tersalin' : 'Salin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([inspectingSubmission.code || ''], {
                            type: 'text/x-python;charset=utf-8',
                          });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `jawaban_${inspectingSubmission.nis || 'siswa'}.py`;
                          document.body.appendChild(a);
                          a.click();
                          a.remove();
                          URL.revokeObjectURL(url);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        <Download className="h-3 w-3" />
                        Unduh .py
                      </button>
                      {testRunStatus === 'running' || testRunStatus === 'waiting_input' ? (
                        <button
                          type="button"
                          onClick={handleStopSubmittedCodeRun}
                          className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          Hentikan
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleRunSubmittedCode()}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0284C7] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0369A1]"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Jalankan Kode
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="max-h-64 overflow-auto py-3 font-mono text-xs leading-6 text-slate-100">
                    {(inspectingSubmission.code || '# (Kode kosong)').split('\n').map((lineText, idx) => (
                      <div key={idx} className="flex px-4 hover:bg-white/5">
                        <span className="w-9 shrink-0 select-none pr-4 text-right text-slate-500">
                          {idx + 1}
                        </span>
                        <span className="whitespace-pre text-slate-100">{lineText || ' '}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Teacher Execution Result */}
                {(testRunStatus !== 'idle' ||
                  testRunSegments.length > 0 ||
                  testRunUiPreview !== null) && (
                  <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0B1120] shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#11192C] px-4 py-2">
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
                        <Terminal className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                        <span>Hasil Eksekusi Uji Kode</span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            testRunStatus === 'success'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : testRunStatus === 'error'
                                ? 'bg-rose-500/15 text-rose-300'
                                : testRunStatus === 'waiting_input'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {testRunStatus === 'success'
                            ? 'Eksekusi Berhasil'
                            : testRunStatus === 'error'
                              ? 'Terdapat Error'
                              : testRunStatus === 'waiting_input'
                                ? 'Menunggu Input'
                                : testRunStatusDetail || 'Sedang Berjalan...'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {testRunElapsedMs > 0 && (
                          <span className="font-mono text-[11px] text-slate-400">
                            {testRunElapsedMs} ms
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={resetTestRunState}
                          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                          title="Tutup hasil uji kode"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-72 overflow-auto p-4 font-mono text-xs leading-relaxed">
                      {testRunUiPreview && (
                        <div className="mb-3">
                          <UiPreviewPanel
                            payload={testRunUiPreview}
                            isUpdating={testRunUiUpdating}
                            onStreamlitAction={handleTestUiStreamlitAction}
                            onGradioAction={handleTestUiGradioAction}
                          />
                        </div>
                      )}

                      {testRunSegments.length > 0 && (
                        <div className="whitespace-pre-wrap">
                          {testRunSegments.map((seg) => (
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

                      {testRunStatus === 'running' &&
                        testRunSegments.length === 0 &&
                        !testRunUiPreview && (
                          <span className="text-slate-400">
                            {testRunStatusDetail || 'Menjalankan program Python...'}
                          </span>
                        )}

                      {testRunStatus === 'success' &&
                        testRunSegments.length === 0 &&
                        !testRunUiPreview && (
                          <span className="text-slate-400 italic">
                            (Program selesai dijalankan tanpa output teks)
                          </span>
                        )}

                      {testRunPrompt !== null && (
                        <form
                          onSubmit={handleSubmitTestInput}
                          className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-2.5"
                        >
                          {testRunPrompt && (
                            <span className="text-amber-300">{testRunPrompt}</span>
                          )}
                          <input
                            type="text"
                            autoFocus
                            value={testRunInputVal}
                            onChange={(e) => setTestRunInputVal(e.target.value)}
                            placeholder="Ketik input lalu tekan Enter..."
                            className="min-w-[180px] flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                          >
                            Kirim
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. Output & Error Siswa */}
                <div
                  className={`flex flex-col rounded-xl border p-4 ${
                    inspectingSubmission.status === 'Error'
                      ? 'border-red-200 bg-red-50/20'
                      : inspectingSubmission.status === 'Sukses'
                        ? 'border-emerald-200 bg-emerald-50/20'
                        : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold tracking-wider text-slate-700 uppercase">
                      OUTPUT &amp; ERROR SISWA
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inspectingSubmission.status === 'Sukses'
                          ? 'bg-emerald-100 text-emerald-700'
                          : inspectingSubmission.status === 'Error'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-700'
                      }`}
                    >
                      {inspectingSubmission.status}
                    </span>
                  </div>
                  <pre className="mt-2.5 max-h-64 flex-1 overflow-auto font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {inspectingSubmission.output || '(Belum ada output eksekusi)'}
                  </pre>
                </div>

                {/* 3. PELANGGARAN DISIPLIN SESI INI */}
                <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-red-700 uppercase">
                      <AlertCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
                      <span>PELANGGARAN DISIPLIN SESI INI</span>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        inspectingSubmission.pelanggaran > 0
                          ? 'bg-red-600 text-white'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {inspectingSubmission.pelanggaran} Pelanggaran
                    </span>
                  </div>

                  {inspectingViolationLogs.length > 0 ? (
                    <div className="mt-3 max-h-40 space-y-2 overflow-y-auto pr-1">
                      {inspectingViolationLogs.map((logItem) => (
                        <div
                          key={logItem.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="mr-1.5 font-mono font-bold text-red-700">
                              [{logItem.aktivitas.toUpperCase().replace(/\s+/g, '_')}]
                            </span>
                            <span className="text-slate-700">{logItem.detail}</span>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] text-red-600">
                            {new Date(logItem.timestamp).toLocaleTimeString('id-ID')}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2.5 text-xs text-slate-600">
                      {inspectingSubmission.pelanggaran > 0
                        ? `Tercatat ${inspectingSubmission.pelanggaran} pelanggaran sesi pada kiriman ini.`
                        : 'Tidak ada pelanggaran disiplin yang tercatat pada sesi ini.'}
                    </p>
                  )}
                </div>

                {/* 3B. Rekomendasi Nilai AI */}
                <AiGradingPanel
                  title="Rekomendasi Nilai"
                  description="Koreksi kode siswa dan dapatkan rekomendasi nilai berdasarkan ketentuan soal. Rekomendasi tidak otomatis tersimpan — Anda tetap menentukan nilai akhir."
                  kkm={settings.kkm}
                  loading={aiGradeLoading}
                  error={aiGradeError}
                  recommendation={aiRecommendation}
                  onAnalyze={handleRequestAiGrade}
                  onApply={handleApplyAiRecommendation}
                  applyLabel="Terapkan ke Nilai"
                />
                {/* 4. Penilaian Guru (Bottom Section) */}
                <form
                  onSubmit={handleSaveSubmissionGrade}
                  className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
                >
                  <h4 className="text-sm font-bold text-emerald-900">Penilaian Guru</h4>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                        NILAI (0 - 100)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        required
                        value={subScoreInput}
                        onChange={(e) => setSubScoreInput(e.target.value)}
                        placeholder="0 - 100"
                        className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1.5 block text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                        CATATAN / UMPAN BALIK GURU
                      </label>
                      <input
                        type="text"
                        value={subNoteInput}
                        onChange={(e) => setSubNoteInput(e.target.value)}
                        placeholder="Contoh: Logika percabangan sudah tepat, perhatikan format output."
                        className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCloseInspectSubmission}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Tutup
                    </button>
                    <button
                      type="submit"
                      disabled={savingSubmissionGrade}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:bg-emerald-300"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingSubmissionGrade ? 'Menyimpan...' : 'Simpan Nilai'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Alert Konfirmasi Reset Progres Roadmap Siswa */}
        {confirmResetRoadmap && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-reset-roadmap-title"
          >
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-2xl">
              <div className="flex items-start gap-3 border-b border-rose-100 bg-rose-50/70 px-5 py-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 id="confirm-reset-roadmap-title" className="text-sm font-bold text-slate-900">
                    Konfirmasi Reset Progres Roadmap
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Anda yakin ingin mereset seluruh progres modul roadmap untuk{' '}
                    <span className="font-semibold text-slate-900">{confirmResetRoadmap.nama}</span>{' '}
                    (NIS {confirmResetRoadmap.nis})? Data nilai modul juga akan dihapus. Tindakan ini
                    tidak dapat dibatalkan.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 bg-white px-5 py-3.5">
                <button
                  type="button"
                  disabled={roadmapActionLoading[confirmResetRoadmap.nis]}
                  onClick={() => setConfirmResetRoadmap(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={roadmapActionLoading[confirmResetRoadmap.nis]}
                  onClick={handleConfirmResetRoadmap}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700 disabled:bg-rose-300"
                >
                  {roadmapActionLoading[confirmResetRoadmap.nis] ? (
                    <span>Mereset...</span>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ya, Reset</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* Alert Konfirmasi Hapus Hasil Pekerjaan Siswa */}
        {confirmDeleteSubmission && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-delete-submission-title"
          >
            <div className="w-full max-w-md overflow-hidden rounded-2xl border border-red-200 bg-white shadow-2xl">
              <div className="flex items-start gap-3 border-b border-red-100 bg-red-50/70 px-5 py-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600">
                  <AlertCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3
                    id="confirm-delete-submission-title"
                    className="text-sm font-bold text-slate-900"
                  >
                    Konfirmasi Hapus Hasil Pekerjaan
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {confirmDeleteSubmission.mode === 'single' ? (
                      <>
                        Anda yakin ingin menghapus kiriman jawaban milik{' '}
                        <span className="font-semibold text-slate-900">
                          {confirmDeleteSubmission.sub.nama}
                        </span>{' '}
                        ({confirmDeleteSubmission.sub.kelas}) untuk judul{' '}
                        <span className="font-semibold text-slate-900">
                          &ldquo;{confirmDeleteSubmission.sub.judul}&rdquo;
                        </span>
                        ? Tindakan ini tidak dapat dibatalkan.
                      </>
                    ) : (
                      <>
                        Anda yakin ingin menghapus{' '}
                        <span className="font-semibold text-slate-900">
                          {confirmDeleteSubmission.count} hasil pekerjaan siswa
                        </span>{' '}
                        yang terpilih secara permanen? Tindakan ini tidak dapat dibatalkan.
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 bg-white px-5 py-3.5">
                <button
                  type="button"
                  disabled={deletingSubmission}
                  onClick={() => setConfirmDeleteSubmission(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={deletingSubmission}
                  onClick={handleConfirmDeleteSubmission}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-red-700 disabled:bg-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {deletingSubmission ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </div>
          </div>
        )}
        <StudentPreviewModal
          target={previewTarget}
          onClose={() => setPreviewTarget(null)}
        />
        </main>
      </div>
    </div>
  );
}
