export type Language = 'python' | 'cpp';

export type AppView = 'welcome' | 'learn' | 'compiler' | 'exam' | 'admin';

export type ExamStatus =
  | 'Belum Ujian'
  | 'Sedang Ujian'
  | 'Selesai'
  | 'Dihentikan (Pelanggaran)';

export type LogSeverity = 'normal' | 'warning' | 'critical';

export interface RoadmapModuleSubmission {
  code: string;
  output?: string;
  passedTests?: number;
  totalTests?: number;
  submittedAt: string;
}

export interface StudentRecord {
  nis: string;
  nama: string;
  kelas: string;
  bahasa: Language;
  nilai: number | null;
  pelanggaran: number;
  status: ExamStatus;
  paketUjian?: string;
  waktuSelesai?: string;
  kodeTerakhir?: string;
  sisaWaktuDetik?: number | null;
  completedModules?: string[];
  moduleGrades?: Record<string, number>;
  moduleSubmissions?: Record<string, RoadmapModuleSubmission>;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  nis: string;
  nama: string;
  kelas: string;
  aktivitas: string;
  tingkat: LogSeverity;
  detail: string;
}

export interface DiagnosticItem {
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  hint: string;
}

export interface CodeMetrics {
  totalLines: number;
  nonEmptyLines: number;
  functions: number;
  loops: number;
  conditionals: number;
}

export interface AnalysisResult {
  language: Language;
  valid: boolean;
  diagnostics: DiagnosticItem[];
  metrics: CodeMetrics;
  analyzedAt: string;
}

export interface TestCase {
  id: string;
  label: string;
  input: string;
  expectedOutput: string;
}

export interface TestCaseResult {
  id: string;
  label: string;
  passed: boolean;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  error?: string;
}

export interface RunResult {
  success: boolean;
  stdout: string;
  stderr: string;
  compileError?: string;
  executionTimeMs: number;
  exitCode: number | null;
  timedOut?: boolean;
  testResults?: TestCaseResult[];
}

export interface DebugVariable {
  name: string;
  type: string;
  value: string;
}

export interface DebugStep {
  step: number;
  line: number;
  funcName: string;
  locals: DebugVariable[];
  stack: string[];
  stdout: string;
  hitBreakpoint: boolean;
}

export interface DebugResult {
  success: boolean;
  steps: DebugStep[];
  stdout: string;
  stderr: string;
  compileError?: string;
  truncated?: boolean;
  executionTimeMs: number;
}

export interface LearningModule {
  id: string;
  title: string;
  grade: string;
  topic: string;
  duration: string;
  description: string;
  material?: string;
  objective: string;
  hints: string[];
  sampleInput: string;
  starterCode: Record<Language, string>;
  testCases: TestCase[];
  order: number;
  unlockedClasses?: string[];
  unlockedStudents?: string[];
}

export interface ExamPackage {
  id: string;
  title: string;
  grade: string;
  targetClasses?: string[];
  targetStudents?: string[];
  accessToken?: string;
  tokenRequired?: boolean;
  durationMinutes: number;
  active?: boolean;
  description: string;
  instructions: string[];
  sampleInput: string;
  sampleOutput: string;
  starterCode: Record<Language, string>;
  testCases: TestCase[];
}

export interface ExamSettings {
  schoolName: string;
  academicYear: string;
  kkm: number;
  defaultSubmissionTitle?: string;
  activeExamQuestion?: string;
  examModeEnabled?: boolean;
  autoFullscreen: boolean;
  strictTabSwitch: boolean;
  blockClipboard: boolean;
  blockClipboardInModules?: boolean;
  allowDebugInExam: boolean;
  showExamResultDirectly?: boolean;
  examAccessToken?: string;
  examTokenRequired?: boolean;
}

export interface LibraryCatalogItem {
  id: string;
  name: string;
  language: Language;
  category: 'Standar' | 'Tambahan';
  importStatement: string;
  description: string;
  example: string;
}

export interface CustomLibrary {
  id: string;
  name: string;
  language: Language;
  code: string;
}

export interface ActiveExamParticipant {
  nis: string;
  nama: string;
  kelas: string;
  paket: ExamPackage;
  bahasa: Language;
  startedAt: number;
  durationSeconds: number;
}

export interface AuthSession {
  role: 'student' | 'admin';
  token: string;
  nama: string;
  nis?: string;
  kelas?: string;
  bahasa?: Language;
  examStatus?: ExamStatus;
}

export interface RoadmapProgressEntry {
  nis: string;
  nama: string;
  kelas: string;
  bahasa: Language;
  completedModules: string[];
  completedCount: number;
  totalModules: number;
  progressPercent: number;
  lastCompletedTitle: string;
  status: ExamStatus;
  nilai: number | null;
  moduleGrades?: Record<string, number | null>;
  moduleSubmissions?: Record<string, RoadmapModuleSubmission>;
}

export interface StoredAiGrade {
  score: number;
  summary: string;
  teacherFeedback: string;
  strengths: string[];
  improvements: string[];
  criteria: Array<{
    label: string;
    score: number;
    maxScore: number;
    note: string;
  }>;
  model: string;
  mode: 'gemini' | 'local';
  warning?: string;
}

export interface CodeSubmission {
  id: string;
  submittedAt: string;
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
  nilaiGuru: number | null;
  catatanGuru?: string;
  gradedAt?: string;
  aiGrade?: StoredAiGrade;
}

export type UiNode =
  | {
      id: string;
      kind: 'title' | 'header' | 'subheader' | 'text' | 'markdown' | 'caption';
      text: string;
    }
  | { id: string; kind: 'code'; code: string; language?: string }
  | { id: string; kind: 'alert'; variant: 'success' | 'info' | 'warning' | 'error'; text: string }
  | { id: string; kind: 'divider' }
  | { id: string; kind: 'metric'; label: string; value: string; delta?: string }
  | { id: string; kind: 'table'; columns: string[]; rows: string[][] }
  | { id: string; kind: 'json'; value: unknown }
  | { id: string; kind: 'image'; src: string; caption?: string }
  | { id: string; kind: 'columns'; columns: UiNode[][] }
  | {
      id: string;
      kind: 'container';
      title?: string;
      variant?: 'sidebar' | 'expander' | 'box' | 'row' | 'column';
      children: UiNode[];
    }
  | { id: string; kind: 'tabs'; labels: string[]; children: UiNode[][] }
  | { id: string; kind: 'text_input'; label: string; value: string; placeholder?: string }
  | { id: string; kind: 'text_area'; label: string; value: string; placeholder?: string }
  | {
      id: string;
      kind: 'number_input';
      label: string;
      value: number;
      min?: number;
      max?: number;
      step?: number;
    }
  | {
      id: string;
      kind: 'slider';
      label: string;
      value: number;
      min: number;
      max: number;
      step?: number;
    }
  | { id: string; kind: 'selectbox'; label: string; options: string[]; value: string }
  | { id: string; kind: 'radio'; label: string; options: string[]; value: string }
  | { id: string; kind: 'checkbox'; label: string; value: boolean }
  | {
      id: string;
      kind: 'button';
      label: string;
      primary?: boolean;
      handlerId?: string;
      inputIds?: string[];
      outputIds?: string[];
    }
  | {
      id: string;
      kind: 'output_box';
      label: string;
      value?: string;
      table?: { columns: string[]; rows: string[][] };
      image?: string;
    };

export interface UiPreviewPayload {
  framework: 'streamlit' | 'gradio' | 'chart';
  components: UiNode[];
}

