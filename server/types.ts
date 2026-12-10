export type Language = 'python' | 'cpp';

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
  paketUjianId?: string;
  waktuSelesai?: string;
  kodeTerakhir?: string;
  sisaWaktuDetik?: number | null;
  completedModules?: string[];
  moduleGrades?: Record<string, number>;
  moduleSubmissions?: Record<string, RoadmapModuleSubmission>;
  moduleDrafts?: Record<string, { code: string; savedAt: string }>;
  activeSessionId?: string;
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
  order: number;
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
  active: boolean;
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
  geminiApiKey?: string;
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

export interface CompileExtraOptions {
  enabledLibraries?: string[];
  customLibraries?: CustomLibrary[];
  cppStd?: 'c++17' | 'c++20';
}

export interface TeacherAuthRecord {
  salt: string;
  hash: string;
  createdAt: string;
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

export interface StoreData {
  teacherAuth: TeacherAuthRecord | null;
  students: StudentRecord[];
  logs: ActivityLogEntry[];
  submissions: CodeSubmission[];
  examPackages: ExamPackage[];
  learningModules: LearningModule[];
  examSettings: ExamSettings;
}
