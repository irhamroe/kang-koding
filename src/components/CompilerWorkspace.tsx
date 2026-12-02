import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Bug,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eraser,
  FastForward,
  FileCode2,
  Info,
  Moon,
  Package,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Sun,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import { LEARNING_MODULES } from '../data/curriculum';
import type {
  ActiveExamParticipant,
  AnalysisResult,
  CustomLibrary,
  DebugResult,
  DebugStep,
  Language,
  LearningModule,
  LibraryCatalogItem,
  RunResult,
} from '../types';
import CodeEditor from './CodeEditor';

interface CompilerWorkspaceProps {
  mode: 'learn' | 'exam';
  pythonOnly?: boolean;
  modules?: LearningModule[];
  initialModuleId?: string;
  initialLanguage?: Language;
  examParticipant?: ActiveExamParticipant;
  examSecondsLeft?: number;
  examViolations?: number;
  examLocked?: boolean;
  blockClipboardInExam?: boolean;
  allowDebugInExam?: boolean;
  onCodeChangeForExam?: (code: string) => void;
  onLibrariesChangeForExam?: (payload: {
    enabledLibraries: string[];
    customLibraries: CustomLibrary[];
    cppStd: 'c++17' | 'c++20';
  }) => void;
  onClipboardViolation?: (action: string) => void;
  onSubmitExam?: (code: string) => void;
  isSubmittingExam?: boolean;
}

type InspectorTab = 'output' | 'analysis' | 'debugger' | 'libraries';

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function CompilerWorkspace({
  mode,
  pythonOnly = false,
  modules = LEARNING_MODULES,
  initialModuleId,
  initialLanguage = 'python',
  examParticipant,
  examSecondsLeft = 0,
  examViolations = 0,
  examLocked = false,
  blockClipboardInExam = true,
  allowDebugInExam = true,
  onCodeChangeForExam,
  onLibrariesChangeForExam,
  onClipboardViolation,
  onSubmitExam,
  isSubmittingExam = false,
}: CompilerWorkspaceProps) {
  const effectiveModules = modules.length > 0 ? modules : LEARNING_MODULES;
  const [selectedModuleId, setSelectedModuleId] = useState<string>(
    initialModuleId || effectiveModules[0].id,
  );
  const [language, setLanguage] = useState<Language>(
    pythonOnly ? 'python' : mode === 'exam' && examParticipant ? examParticipant.bahasa : initialLanguage,
  );
  const [editorTheme, setEditorTheme] = useState<'light' | 'dark'>('light');
  const [showModuleBar, setShowModuleBar] = useState<boolean>(mode === 'learn');
  const [showHints, setShowHints] = useState(false);

  const activeModule = useMemo(
    () => effectiveModules.find((m) => m.id === selectedModuleId) ?? effectiveModules[0],
    [effectiveModules, selectedModuleId],
  );

  const [code, setCode] = useState<string>(() => {
    const startLang: Language = pythonOnly ? 'python' : initialLanguage;
    if (mode === 'exam' && examParticipant) {
      return examParticipant.paket.starterCode[pythonOnly ? 'python' : examParticipant.bahasa];
    }
    return activeModule.starterCode[startLang];
  });

  const [stdin, setStdin] = useState<string>(() => {
    if (mode === 'exam' && examParticipant) {
      return examParticipant.paket.sampleInput;
    }
    return activeModule.sampleInput;
  });

  // Programiz right-pane tab
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('output');

  // Additional Libraries state
  const [libraryCatalog, setLibraryCatalog] = useState<LibraryCatalogItem[]>([]);
  const [enabledLibraries, setEnabledLibraries] = useState<string[]>([
    'py-numpy',
    'py-tabulate',
    'py-algoritma',
    'cpp-bits',
    'cpp-matriks',
    'cpp-statistik',
  ]);
  const [customLibraries, setCustomLibraries] = useState<CustomLibrary[]>([]);
  const [activeFileTab, setActiveFileTab] = useState<'main' | string>('main');
  const [libSearch, setLibSearch] = useState('');
  const [cppStd, setCppStd] = useState<'c++17' | 'c++20'>('c++17');

  // New custom library creator
  const [showNewLibForm, setShowNewLibForm] = useState(false);
  const [newLibName, setNewLibName] = useState('');
  const [newLibCode, setNewLibCode] = useState('');
  const [newLibError, setNewLibError] = useState('');

  // Execution state
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState<RunResult | null>(null);

  // Real-time code analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  // Integrated debugger state
  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const [isDebugging, setIsDebugging] = useState(false);
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null);
  const [debugStepIdx, setDebugStepIdx] = useState<number>(-1);

  const analyzeTimerRef = useRef<number | null>(null);

  // Load available library catalog from server
  useEffect(() => {
    fetch('/api/libraries')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.libraries)) {
          setLibraryCatalog(d.libraries);
        }
      })
      .catch(() => {});
  }, []);

  // Sync exam code & libraries upward
  useEffect(() => {
    if (mode === 'exam' && onCodeChangeForExam) {
      onCodeChangeForExam(code);
    }
  }, [mode, code, onCodeChangeForExam]);

  useEffect(() => {
    if (mode === 'exam' && onLibrariesChangeForExam) {
      onLibrariesChangeForExam({ enabledLibraries, customLibraries, cppStd });
    }
  }, [mode, enabledLibraries, customLibraries, cppStd, onLibrariesChangeForExam]);

  const langCustomLibraries = useMemo(
    () => customLibraries.filter((l) => l.language === language),
    [customLibraries, language],
  );

  const langCatalog = useMemo(
    () => libraryCatalog.filter((l) => l.language === language),
    [libraryCatalog, language],
  );

  const activeLibraryCount = useMemo(() => {
    const builtInCount = langCatalog.filter(
      (l) => l.category === 'Tambahan' && enabledLibraries.includes(l.id),
    ).length;
    return builtInCount + langCustomLibraries.length;
  }, [langCatalog, enabledLibraries, langCustomLibraries]);

  const activeCustomLib = useMemo(
    () =>
      activeFileTab === 'main'
        ? null
        : langCustomLibraries.find((l) => l.id === activeFileTab) ?? null,
    [activeFileTab, langCustomLibraries],
  );

  const handleSelectModule = (modId: string) => {
    const found = effectiveModules.find((m) => m.id === modId);
    if (!found) return;
    setSelectedModuleId(modId);
    setCode(found.starterCode[language]);
    setStdin(found.sampleInput);
    setActiveFileTab('main');
    setRunResult(null);
    setDebugResult(null);
    setDebugStepIdx(-1);
    setBreakpoints([]);
    setShowHints(false);
  };

  const handleSelectLanguage = (nextLang: Language) => {
    if (mode === 'exam' || pythonOnly) return;
    setLanguage(nextLang);
    setCode(activeModule.starterCode[nextLang]);
    setActiveFileTab('main');
    setRunResult(null);
    setDebugResult(null);
    setDebugStepIdx(-1);
    setBreakpoints([]);
  };

  const handleResetCode = () => {
    if (activeCustomLib) return;
    if (mode === 'exam' && examParticipant) {
      setCode(examParticipant.paket.starterCode[examParticipant.bahasa]);
      setStdin(examParticipant.paket.sampleInput);
    } else {
      setCode(activeModule.starterCode[language]);
      setStdin(activeModule.sampleInput);
    }
    setRunResult(null);
    setDebugResult(null);
    setDebugStepIdx(-1);
  };

  const insertImportStatement = (statement: string) => {
    setCode((prev) => {
      if (prev.includes(statement)) return prev;
      return `${statement}\n${prev}`;
    });
    setActiveFileTab('main');
  };

  const handleToggleLibrary = (lib: LibraryCatalogItem, alsoInsert = false) => {
    const isEnabled = enabledLibraries.includes(lib.id);
    if (lib.category === 'Tambahan') {
      if (!isEnabled) {
        setEnabledLibraries((prev) => [...prev, lib.id]);
      } else if (!alsoInsert) {
        setEnabledLibraries((prev) => prev.filter((id) => id !== lib.id));
      }
    }
    if (alsoInsert) {
      insertImportStatement(lib.importStatement);
    }
  };

  const handleCreateCustomLibrary = (e: React.FormEvent) => {
    e.preventDefault();
    setNewLibError('');
    const cleanName = newLibName.trim().replace(/\.(py|h|hpp)$/i, '');
    if (!/^[a-zA-Z_][a-zA-Z0-9_]{0,30}$/.test(cleanName)) {
      setNewLibError(
        'Nama library harus huruf/angka/underscore tanpa spasi (contoh: rumus_fisika atau vektor2d).',
      );
      return;
    }
    if (langCustomLibraries.some((l) => l.name.toLowerCase() === cleanName.toLowerCase())) {
      setNewLibError(`Library "${cleanName}" sudah ada.`);
      return;
    }

    const defaultTemplate =
      language === 'python'
        ? `# Library kustom: ${cleanName}.py\ndef sapa(nama):\n    return f"Halo, {nama}!"\n`
        : `#pragma once\n#include <string>\n\nnamespace ${cleanName} {\n    inline int kuadrat(int x) {\n        return x * x;\n    }\n}\n`;

    const created: CustomLibrary = {
      id: `custom-${Date.now()}`,
      name: cleanName,
      language,
      code: newLibCode.trim() ? newLibCode : defaultTemplate,
    };

    setCustomLibraries((prev) => [...prev, created]);
    insertImportStatement(
      language === 'python' ? `import ${cleanName}` : `#include "${cleanName}.h"`,
    );
    setActiveFileTab(created.id);
    setNewLibName('');
    setNewLibCode('');
    setShowNewLibForm(false);
  };

  const handleUpdateCustomLibCode = (libId: string, nextCode: string) => {
    setCustomLibraries((prev) =>
      prev.map((item) => (item.id === libId ? { ...item, code: nextCode } : item)),
    );
  };

  const handleDeleteCustomLib = (libId: string) => {
    setCustomLibraries((prev) => prev.filter((item) => item.id !== libId));
    if (activeFileTab === libId) {
      setActiveFileTab('main');
    }
  };

  // Real-time debounced static code analysis
  const triggerAnalysis = useCallback(
    async (
      lang: Language,
      source: string,
      enabledLibs: string[],
      customLibs: CustomLibrary[],
      std: 'c++17' | 'c++20',
    ) => {
      if (!source.trim()) {
        setAnalysis(null);
        return;
      }
      setIsAnalyzing(true);
      try {
        const resp = await fetch('/api/compile/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language: lang,
            code: source,
            enabledLibraries: enabledLibs,
            customLibraries: customLibs,
            cppStd: std,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as AnalysisResult;
          setAnalysis(data);
        }
      } catch {
        // Ignore transient network errors while typing
      } finally {
        setIsAnalyzing(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (analyzeTimerRef.current) {
      window.clearTimeout(analyzeTimerRef.current);
    }
    analyzeTimerRef.current = window.setTimeout(() => {
      triggerAnalysis(language, code, enabledLibraries, langCustomLibraries, cppStd);
    }, 450);

    return () => {
      if (analyzeTimerRef.current) {
        window.clearTimeout(analyzeTimerRef.current);
      }
    };
  }, [code, language, enabledLibraries, langCustomLibraries, cppStd, triggerAnalysis]);

  const handleRun = async (withTests = false) => {
    if (examLocked) return;
    setIsRunning(true);
    setInspectorTab('output');
    setDebugStepIdx(-1);
    try {
      const testCases = withTests
        ? mode === 'exam' && examParticipant
          ? examParticipant.paket.testCases.slice(0, 2)
          : activeModule.testCases
        : undefined;

      const resp = await fetch('/api/compile/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          code,
          stdin,
          testCases,
          enabledLibraries,
          customLibraries: langCustomLibraries,
          cppStd,
        }),
      });
      const data = (await resp.json()) as RunResult;
      setRunResult(data);
    } catch {
      setRunResult({
        success: false,
        stdout: '',
        stderr: 'Gagal terhubung ke server compiler.',
        executionTimeMs: 0,
        exitCode: 1,
      });
    } finally {
      setIsRunning(false);
    }
  };

  const handleStartDebug = async () => {
    if (examLocked) return;
    setIsDebugging(true);
    setInspectorTab('debugger');
    setActiveFileTab('main');
    try {
      const resp = await fetch('/api/compile/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          code,
          stdin,
          breakpoints,
          enabledLibraries,
          customLibraries: langCustomLibraries,
          cppStd,
        }),
      });
      const data = (await resp.json()) as DebugResult;
      setDebugResult(data);
      if (data.steps.length > 0) {
        const firstBpIdx = data.steps.findIndex((s) => s.hitBreakpoint);
        setDebugStepIdx(firstBpIdx >= 0 ? firstBpIdx : 0);
      } else {
        setDebugStepIdx(-1);
      }
    } catch {
      setDebugResult({
        success: false,
        steps: [],
        stdout: '',
        stderr: 'Gagal memulai sesi debugger.',
        executionTimeMs: 0,
      });
      setDebugStepIdx(-1);
    } finally {
      setIsDebugging(false);
    }
  };

  const handleToggleBreakpoint = (line: number) => {
    if (activeFileTab !== 'main') return;
    setBreakpoints((prev) =>
      prev.includes(line) ? prev.filter((l) => l !== line) : [...prev, line].sort((a, b) => a - b),
    );
  };

  const currentStep: DebugStep | null =
    debugResult && debugStepIdx >= 0 && debugStepIdx < debugResult.steps.length
      ? debugResult.steps[debugStepIdx]
      : null;

  const prevStep: DebugStep | null =
    debugResult && debugStepIdx > 0 ? debugResult.steps[debugStepIdx - 1] : null;

  const prevVarMap = useMemo(() => {
    const map = new Map<string, string>();
    if (prevStep) {
      for (const v of prevStep.locals) {
        map.set(v.name, v.value);
      }
    }
    return map;
  }, [prevStep]);

  const errorCount = analysis?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const warningCount = analysis?.diagnostics.filter((d) => d.severity === 'warning').length ?? 0;

  const filteredCatalog = langCatalog.filter((item) => {
    const q = libSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  });

  const isDark = editorTheme === 'dark';

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-4 py-4 sm:px-6">
      {/* Contextual Top Banner: Exam Header OR Collapsible Learning Module Bar */}
      {mode === 'exam' && examParticipant ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                <span className="font-semibold text-blue-700">Sesi Ujian Aktif</span>
                <span aria-hidden="true">·</span>
                <span>
                  {examParticipant.nama} ({examParticipant.nis})
                </span>
                <span aria-hidden="true">·</span>
                <span>{examParticipant.kelas}</span>
                <span aria-hidden="true">·</span>
                <span>{language === 'python' ? 'Python 3' : cppStd.toUpperCase()}</span>
              </div>
              <h1 className="mt-0.5 text-base font-bold text-slate-900">
                {examParticipant.paket.title}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <ShieldAlert
                  className={`h-4 w-4 ${examViolations > 0 ? 'text-red-600' : 'text-emerald-600'}`}
                  aria-hidden="true"
                />
                <span>
                  Pengawasan: {examViolations === 0 ? 'Aman' : `${examViolations} Peringatan`}
                </span>
              </div>

              <div className="flex items-center gap-2 border-l border-slate-200 pl-4 font-mono text-base font-semibold tabular-nums text-slate-900">
                <Clock
                  className={`h-4 w-4 ${examSecondsLeft <= 300 ? 'text-red-600' : 'text-blue-700'}`}
                  aria-hidden="true"
                />
                <span>{formatTimer(examSecondsLeft)}</span>
              </div>

              <button
                type="button"
                disabled={examLocked || isSubmittingExam}
                onClick={() => onSubmitExam?.(code)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-emerald-800 disabled:bg-slate-300"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSubmittingExam ? 'Mengumpulkan...' : 'Selesai & Kumpulkan'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <p className="text-xs font-semibold text-slate-900">Soal & Ketentuan Program</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {examParticipant.paket.description}
                </p>
                <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                  {examParticipant.paket.instructions.map((ins, idx) => (
                    <li key={idx}>{ins}</li>
                  ))}
                </ul>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-4 lg:pt-0">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Contoh Input</p>
                  <pre className="mt-1 rounded bg-slate-100 p-2 font-mono text-xs text-slate-800 whitespace-pre-wrap">
                    {examParticipant.paket.sampleInput}
                  </pre>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">Contoh Output</p>
                  <pre className="mt-1 rounded bg-slate-100 p-2 font-mono text-xs text-slate-800 whitespace-pre-wrap">
                    {examParticipant.paket.sampleOutput}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        showModuleBar && (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
                  <span>{activeModule.grade}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeModule.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeModule.duration}</span>
                </div>
                <h1 className="mt-0.5 text-base font-bold text-slate-900">{activeModule.title}</h1>
                <p className="mt-0.5 text-xs text-slate-600">{activeModule.objective}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Pilih Modul Pembelajaran"
                  value={selectedModuleId}
                  onChange={(e) => handleSelectModule(e.target.value)}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  {effectiveModules.map((mod) => (
                    <option key={mod.id} value={mod.id}>
                      {mod.title} ({mod.grade})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowHints((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <BookOpen className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                  <span>{showHints ? 'Tutup Petunjuk' : 'Petunjuk'}</span>
                </button>
              </div>
            </div>

            {showHints && (
              <ul className="mt-3 list-disc space-y-1 border-t border-slate-100 pt-3 pl-5 text-xs text-slate-700">
                {activeModule.hints.map((hint, idx) => (
                  <li key={idx}>{hint}</li>
                ))}
              </ul>
            )}
          </div>
        )
      )}

      {/* ==================== PROGRAMIZ-STYLE COMPILER SHELL ==================== */}
      <div
        className={`flex min-h-[600px] flex-col overflow-hidden rounded-xl border lg:h-[calc(100vh-190px)] lg:flex-row ${
          isDark
            ? 'border-slate-700 bg-[#151926] text-slate-100'
            : 'border-slate-200 bg-white text-slate-900'
        }`}
      >
        {/* 1. Programiz Left Vertical Tool & Language Rail */}
        <aside
          aria-label="Pilih Bahasa dan Alat Compiler"
          className={`flex shrink-0 flex-row items-center justify-between border-b px-2 py-2 lg:w-14 lg:flex-col lg:border-b-0 lg:border-r lg:px-0 lg:py-3 ${
            isDark
              ? 'border-slate-700/80 bg-[#111521]'
              : 'border-slate-200 bg-[#F5F7FA]'
          }`}
        >
          {/* Language Rail Buttons */}
          <div className="flex flex-row items-center gap-1.5 lg:flex-col">
            <button
              type="button"
              disabled={mode === 'exam' && language !== 'python'}
              onClick={() => handleSelectLanguage('python')}
              title="Python 3 Compiler"
              className={`relative flex h-10 w-10 items-center justify-center rounded-lg font-mono text-xs font-bold transition-colors disabled:opacity-35 ${
                language === 'python'
                  ? 'bg-blue-700 text-white'
                  : isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              Py
            </button>

            {!pythonOnly && (
              <button
                type="button"
                disabled={mode === 'exam' && language !== 'cpp'}
                onClick={() => handleSelectLanguage('cpp')}
                title="C++ 17 / C++ 20 Compiler"
                className={`relative flex h-10 w-10 items-center justify-center rounded-lg font-mono text-xs font-bold transition-colors disabled:opacity-35 ${
                  language === 'cpp'
                    ? 'bg-blue-700 text-white'
                    : isDark
                      ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                C++
              </button>
            )}

            <div
              className={`mx-1 h-5 w-px lg:mx-0 lg:my-1 lg:h-px lg:w-7 ${
                isDark ? 'bg-slate-700' : 'bg-slate-300'
              }`}
            />

            <button
              type="button"
              onClick={() => setInspectorTab('libraries')}
              title="Kelola Pustaka / Library Tambahan"
              className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                inspectorTab === 'libraries'
                  ? isDark
                    ? 'bg-slate-800 text-sky-400'
                    : 'bg-blue-50 text-blue-700'
                  : isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              <Package className="h-4 w-4" aria-hidden="true" />
              {activeLibraryCount > 0 && (
                <span className="absolute right-1 top-1 font-mono text-[9px] font-bold text-blue-600">
                  {activeLibraryCount}
                </span>
              )}
            </button>

            {mode === 'learn' && (
              <button
                type="button"
                onClick={() => setShowModuleBar((v) => !v)}
                title={showModuleBar ? 'Sembunyikan Panel Modul' : 'Tampilkan Panel Modul'}
                className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
                  showModuleBar
                    ? isDark
                      ? 'bg-slate-800 text-sky-400'
                      : 'bg-blue-50 text-blue-700'
                    : isDark
                      ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Theme Toggle at bottom of rail (Programiz signature dark/light switch) */}
          <button
            type="button"
            onClick={() => setEditorTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            title={isDark ? 'Ganti ke Tema Terang (Programiz Light)' : 'Ganti ke Tema Gelap (Programiz Dark)'}
            className={`flex h-10 w-10 items-center justify-center rounded-lg transition-colors ${
              isDark
                ? 'text-amber-300 hover:bg-slate-800'
                : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
            }`}
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </aside>

        {/* 2. Left 50% Pane: Programiz File Tab Header + Code Editor + Run Button */}
        <section
          className={`flex min-h-[460px] flex-1 flex-col border-b lg:w-1/2 lg:border-b-0 lg:border-r ${
            isDark ? 'border-slate-700/80' : 'border-slate-200'
          }`}
        >
          {/* Programiz Editor Header Bar */}
          <div
            className={`flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3 ${
              isDark
                ? 'border-slate-700/80 bg-[#181D2B]'
                : 'border-slate-200 bg-[#F8FAFC]'
            }`}
          >
            {/* File Tabs (main.py / main.cpp + custom libraries) */}
            <div className="flex h-full items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveFileTab('main')}
                className={`inline-flex h-full items-center gap-1.5 border-b-2 px-3 font-mono text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeFileTab === 'main'
                    ? isDark
                      ? 'border-blue-500 bg-[#1C2130] text-white'
                      : 'border-blue-700 bg-white text-slate-900'
                    : isDark
                      ? 'border-transparent text-slate-400 hover:text-slate-200'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                <span>{language === 'python' ? 'main.py' : 'main.cpp'}</span>
              </button>

              {langCustomLibraries.map((lib) => (
                <button
                  key={lib.id}
                  type="button"
                  onClick={() => setActiveFileTab(lib.id)}
                  className={`inline-flex h-full items-center gap-1.5 border-b-2 px-3 font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    activeFileTab === lib.id
                      ? isDark
                        ? 'border-blue-500 bg-[#1C2130] text-white'
                        : 'border-blue-700 bg-white text-slate-900'
                      : isDark
                        ? 'border-transparent text-slate-400 hover:text-slate-200'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span>
                    {lib.name}.{language === 'python' ? 'py' : 'h'}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => {
                  setInspectorTab('libraries');
                  setShowNewLibForm(true);
                }}
                title="Tambah library / modul baru"
                className={`ml-1 inline-flex h-7 items-center gap-1 rounded px-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Library</span>
              </button>
            </div>

            {/* Right Editor Actions (Programiz Run button prominent at far right) */}
            <div className="flex items-center gap-1.5 shrink-0">
              {!(mode === 'exam' && !allowDebugInExam) && (
                <button
                  type="button"
                  disabled={isDebugging || examLocked}
                  onClick={handleStartDebug}
                  title="Mulai Debugger Langkah demi Langkah"
                  className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                    isDark
                      ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Bug className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                  <span className="hidden sm:inline">{isDebugging ? 'Trace...' : 'Debug'}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isRunning || examLocked}
                onClick={() => handleRun(true)}
                title="Uji kode terhadap kasus uji otomatis"
                className={`inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 ${
                  isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                <span className="hidden sm:inline">{mode === 'exam' ? 'Uji' : 'Uji Kasus'}</span>
              </button>

              <button
                type="button"
                disabled={examLocked || activeFileTab !== 'main'}
                onClick={handleResetCode}
                title="Reset kode ke templat awal"
                className={`inline-flex h-8 items-center justify-center rounded-md px-2 text-xs transition-colors disabled:opacity-35 ${
                  isDark
                    ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                disabled={isRunning || examLocked}
                onClick={() => handleRun(false)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#2563EB] px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-700 disabled:bg-slate-400"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>{isRunning ? 'Running...' : 'Run'}</span>
              </button>
            </div>
          </div>

          {/* Code Editor Canvas */}
          <div className="min-h-[380px] flex-1 overflow-hidden">
            <CodeEditor
              code={activeCustomLib ? activeCustomLib.code : code}
              language={language}
              diagnostics={activeFileTab === 'main' ? (analysis?.diagnostics ?? []) : []}
              breakpoints={activeFileTab === 'main' ? breakpoints : []}
              activeDebugLine={activeFileTab === 'main' ? (currentStep?.line ?? null) : null}
              editorTheme={editorTheme}
              readOnly={examLocked}
              blockClipboard={mode === 'exam' && blockClipboardInExam}
              onChange={(val) => {
                if (activeCustomLib) {
                  handleUpdateCustomLibCode(activeCustomLib.id, val);
                } else {
                  setCode(val);
                }
              }}
              onToggleBreakpoint={handleToggleBreakpoint}
              onClipboardViolation={onClipboardViolation}
            />
          </div>

          {/* Subtle Editor Utility Bar (Real-time analysis & Active libraries) */}
          <div
            className={`flex h-9 shrink-0 items-center justify-between gap-3 border-t px-3 text-xs ${
              isDark
                ? 'border-slate-700/80 bg-[#151926] text-slate-400'
                : 'border-slate-200 bg-[#F8FAFC] text-slate-600'
            }`}
          >
            <button
              type="button"
              onClick={() => setInspectorTab('analysis')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap hover:underline"
            >
              {isAnalyzing ? (
                <span>Menganalisis kode...</span>
              ) : errorCount > 0 ? (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
                  <span className="font-semibold text-red-600 tabular-nums">
                    {errorCount} Error · {warningCount} Peringatan
                  </span>
                </>
              ) : warningCount > 0 ? (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                  <span className="font-semibold text-amber-600 tabular-nums">
                    Sintaks Valid · {warningCount} Peringatan
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Analisis Real-Time: Bersih</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setInspectorTab('libraries')}
              className="truncate font-mono text-[11px] hover:underline"
            >
              Pustaka tambahan aktif: {activeLibraryCount}
              {language === 'cpp' ? ` · ${cppStd.toUpperCase()}` : ' · Python 3.11'}
            </button>
          </div>
        </section>

        {/* 3. Right 50% Pane: Programiz Output / Analisis / Debugger / Pustaka Shell */}
        <section className="flex min-h-[420px] flex-1 flex-col lg:w-1/2">
          {/* Programiz Right Header Bar */}
          <div
            className={`flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3 ${
              isDark
                ? 'border-slate-700/80 bg-[#181D2B]'
                : 'border-slate-200 bg-[#F8FAFC]'
            }`}
          >
            <div className="flex h-full items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'output', label: 'Output', icon: Terminal },
                  {
                    id: 'analysis',
                    label: `Analisis (${analysis?.diagnostics.length ?? 0})`,
                    icon: AlertCircle,
                  },
                  { id: 'debugger', label: 'Debugger', icon: Bug },
                  { id: 'libraries', label: `Pustaka (${activeLibraryCount})`, icon: Package },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = inspectorTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInspectorTab(tab.id)}
                    className={`inline-flex h-full items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? isDark
                          ? 'border-blue-500 text-white'
                          : 'border-blue-700 text-blue-700'
                        : isDark
                          ? 'border-transparent text-slate-400 hover:text-slate-200'
                          : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Signature Programiz Clear button on Output tab */}
            {inspectorTab === 'output' && (
              <button
                type="button"
                onClick={() => setRunResult(null)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isDark
                    ? 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {/* Right Pane Content */}
          <div
            className={`ide-scroll flex-1 overflow-y-auto p-4 ${
              isDark ? 'bg-[#151926]' : 'bg-white'
            }`}
          >
            {/* ================= TAB 1: PROGRAMIZ OUTPUT & STDIN ================= */}
            {inspectorTab === 'output' && (
              <div className="flex h-full flex-col gap-4">
                {/* Console Output Area (Primary Programiz Shell) */}
                <div className="flex flex-1 flex-col">
                  <div className="flex items-center justify-between text-xs">
                    <span className={isDark ? 'font-semibold text-slate-300' : 'font-semibold text-slate-700'}>
                      Keluaran Konsol
                    </span>
                    {runResult && (
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {runResult.success ? 'Selesai (exit 0)' : 'Error'} · {runResult.executionTimeMs} ms
                      </span>
                    )}
                  </div>

                  <div
                    className={`mt-2 min-h-[210px] flex-1 overflow-auto rounded-lg border p-3.5 font-mono text-[13px] leading-relaxed ${
                      isDark
                        ? 'border-slate-700/80 bg-[#0E111A] text-slate-100'
                        : 'border-slate-200 bg-[#FAFBFD] text-slate-900'
                    }`}
                  >
                    {!runResult ? (
                      <p className="text-xs text-slate-400">
                        Klik tombol <strong>Run</strong> untuk menjalankan kode{' '}
                        {language === 'python' ? 'main.py' : 'main.cpp'} dan melihat hasil di sini.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {runResult.stdout && (
                          <pre className="whitespace-pre-wrap">{runResult.stdout}</pre>
                        )}
                        {runResult.stderr && (
                          <pre
                            className={`rounded p-2.5 text-xs whitespace-pre-wrap ${
                              isDark
                                ? 'bg-red-950/60 text-red-300'
                                : 'bg-red-50 text-red-800 border border-red-200'
                            }`}
                          >
                            {runResult.stderr}
                          </pre>
                        )}
                        {!runResult.stdout && !runResult.stderr && !runResult.testResults && (
                          <p className="text-xs text-slate-500">
                            === Program selesai tanpa keluaran ===
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Automated Test Results (when Uji Kasus is clicked) */}
                {runResult?.testResults && runResult.testResults.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className={isDark ? 'font-semibold text-slate-200' : 'font-semibold text-slate-800'}>
                        Hasil Uji Otomatis
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-blue-600">
                        {runResult.testResults.filter((t) => t.passed).length} /{' '}
                        {runResult.testResults.length} Lulus
                      </span>
                    </div>
                    <div
                      className={`divide-y rounded-lg border ${
                        isDark ? 'divide-slate-700 border-slate-700' : 'divide-slate-200 border-slate-200'
                      }`}
                    >
                      {runResult.testResults.map((tc) => (
                        <div key={tc.id} className="p-2.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold">{tc.label}</span>
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                tc.passed ? 'text-emerald-600' : 'text-red-600'
                              }`}
                            >
                              {tc.passed ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Lulus</span>
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Gagal</span>
                                </>
                              )}
                            </span>
                          </div>
                          {!tc.passed && (
                            <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
                              <div className={isDark ? 'rounded bg-slate-800 p-2' : 'rounded bg-slate-100 p-2'}>
                                <p className="text-slate-400">Harapan:</p>
                                <pre className="mt-0.5 whitespace-pre-wrap">{tc.expectedOutput}</pre>
                              </div>
                              <div className={isDark ? 'rounded bg-red-950/50 p-2 text-red-200' : 'rounded bg-red-50 p-2 text-red-900'}>
                                <p className="text-red-500">Keluaran Anda:</p>
                                <pre className="mt-0.5 whitespace-pre-wrap">
                                  {tc.actualOutput || tc.error || '(kosong)'}
                                </pre>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Compact Standard Input (stdin) */}
                <div>
                  <label
                    htmlFor="programiz-stdin"
                    className={`block text-xs font-semibold ${
                      isDark ? 'text-slate-300' : 'text-slate-700'
                    }`}
                  >
                    Input Program (stdin)
                  </label>
                  <textarea
                    id="programiz-stdin"
                    rows={3}
                    value={stdin}
                    onChange={(e) => setStdin(e.target.value)}
                    placeholder="Masukkan data untuk input() / cin >> di sini..."
                    className={`mt-1.5 w-full rounded-lg border px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none ${
                      isDark
                        ? 'border-slate-700 bg-[#0E111A] text-slate-100'
                        : 'border-slate-300 bg-slate-50 text-slate-900 focus:bg-white'
                    }`}
                  />
                </div>
              </div>
            )}

            {/* ================= TAB 2: REAL-TIME ANALYSIS ================= */}
            {inspectorTab === 'analysis' && (
              <div className="space-y-4">
                {analysis && (
                  <div
                    className={`grid grid-cols-4 gap-2 rounded-lg border p-3 text-center ${
                      isDark
                        ? 'border-slate-700 bg-[#1C2130]'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div>
                      <p className="font-mono text-base font-bold tabular-nums">
                        {analysis.metrics.nonEmptyLines}
                      </p>
                      <p className="text-[11px] text-slate-500">Baris Aktif</p>
                    </div>
                    <div>
                      <p className="font-mono text-base font-bold tabular-nums">
                        {analysis.metrics.functions}
                      </p>
                      <p className="text-[11px] text-slate-500">Fungsi</p>
                    </div>
                    <div>
                      <p className="font-mono text-base font-bold tabular-nums">
                        {analysis.metrics.loops}
                      </p>
                      <p className="text-[11px] text-slate-500">Loop</p>
                    </div>
                    <div>
                      <p className="font-mono text-base font-bold tabular-nums">
                        {analysis.metrics.conditionals}
                      </p>
                      <p className="text-[11px] text-slate-500">Kondisi</p>
                    </div>
                  </div>
                )}

                {!analysis || analysis.diagnostics.length === 0 ? (
                  <div
                    className={`rounded-lg border p-4 text-xs ${
                      isDark
                        ? 'border-emerald-800 bg-emerald-950/40 text-emerald-200'
                        : 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                      <span>Tidak ditemukan kesalahan sintaks atau peringatan</span>
                    </div>
                    <p className="mt-1.5 opacity-90">
                      Kode {language === 'python' ? 'Python 3' : cppStd.toUpperCase()} beserta pustaka aktif Anda sudah valid.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {analysis.diagnostics.map((d, idx) => (
                      <div
                        key={`${d.line}-${idx}`}
                        className={`rounded-lg border p-3 text-xs ${
                          d.severity === 'error'
                            ? isDark
                              ? 'border-red-800 bg-red-950/40 text-red-200'
                              : 'border-red-200 bg-red-50/70 text-red-900'
                            : d.severity === 'warning'
                              ? isDark
                                ? 'border-amber-800 bg-amber-950/40 text-amber-200'
                                : 'border-amber-200 bg-amber-50/70 text-amber-900'
                              : isDark
                                ? 'border-slate-700 bg-slate-800/50 text-slate-200'
                                : 'border-slate-200 bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            {d.severity === 'error' ? (
                              <AlertCircle className="h-3.5 w-3.5 text-red-500" aria-hidden="true" />
                            ) : d.severity === 'warning' ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                            ) : (
                              <Info className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                            )}
                            <span>
                              {d.severity === 'error'
                                ? 'Kesalahan'
                                : d.severity === 'warning'
                                  ? 'Peringatan'
                                  : 'Saran'}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] tabular-nums opacity-80">
                            Baris {d.line}, Kolom {d.column}
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-[11.5px] break-words">{d.message}</p>
                        <p className="mt-1.5 leading-relaxed opacity-90">
                          <strong>Saran perbaikan:</strong> {d.hint}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 3: INTEGRATED STEP DEBUGGER ================= */}
            {inspectorTab === 'debugger' && (
              <div className="space-y-4">
                <div
                  className={`flex flex-wrap items-center gap-1.5 rounded-lg border p-2.5 ${
                    isDark ? 'border-slate-700 bg-[#1C2130]' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    disabled={isDebugging || examLocked}
                    onClick={handleStartDebug}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:bg-slate-400"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    <span>{debugResult ? 'Ulangi' : 'Mulai'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={!debugResult || debugStepIdx <= 0}
                    onClick={() => setDebugStepIdx((i) => Math.max(0, i - 1))}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                      isDark
                        ? 'border-slate-600 bg-slate-800 text-slate-200'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mundur</span>
                  </button>
                  <button
                    type="button"
                    disabled={!debugResult || debugStepIdx >= debugResult.steps.length - 1}
                    onClick={() =>
                      setDebugStepIdx((i) =>
                        debugResult ? Math.min(debugResult.steps.length - 1, i + 1) : i,
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-40 ${
                      isDark
                        ? 'border-slate-600 bg-slate-800 text-slate-200'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <span>Maju</span>
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!debugResult || debugStepIdx >= debugResult.steps.length - 1}
                    onClick={() => {
                      if (!debugResult) return;
                      const nextBp = debugResult.steps.findIndex(
                        (s, i) => i > debugStepIdx && s.hitBreakpoint,
                      );
                      setDebugStepIdx(nextBp >= 0 ? nextBp : debugResult.steps.length - 1);
                    }}
                    title="Lompat ke Breakpoint Berikutnya"
                    className={`inline-flex items-center rounded-md border px-2 py-1.5 text-xs disabled:opacity-40 ${
                      isDark
                        ? 'border-slate-600 bg-slate-800 text-slate-200'
                        : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {debugResult && (
                    <button
                      type="button"
                      onClick={() => {
                        setDebugResult(null);
                        setDebugStepIdx(-1);
                      }}
                      title="Hentikan Debugger"
                      className="inline-flex items-center rounded-md px-2 py-1.5 text-xs text-red-600 hover:bg-red-500/10"
                    >
                      <Square className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {!debugResult ? (
                  <div
                    className={`rounded-lg border border-dashed p-4 text-xs leading-relaxed ${
                      isDark
                        ? 'border-slate-700 bg-[#1C2130] text-slate-300'
                        : 'border-slate-300 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <p className="font-semibold">Cara Menggunakan Debugger Terintegrasi</p>
                    <ol className="mt-2 list-decimal space-y-1 pl-4">
                      <li>Klik nomor baris di sisi kiri editor untuk memasang titik henti (breakpoint merah).</li>
                      <li>Isi input pada tab <strong>Output</strong> bila program memerlukan stdin.</li>
                      <li>Klik <strong>Mulai</strong> untuk melihat nilai setiap variabel lokal per baris.</li>
                    </ol>
                  </div>
                ) : debugResult.compileError ||
                  (debugResult.stderr && debugResult.steps.length === 0) ? (
                  <pre className="rounded-lg border border-red-200 bg-red-50 p-3 font-mono text-xs text-red-800 whitespace-pre-wrap">
                    {debugResult.compileError || debugResult.stderr}
                  </pre>
                ) : currentStep ? (
                  <div className="space-y-4">
                    <div
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                        isDark
                          ? 'border-sky-800 bg-sky-950/40 text-sky-200'
                          : 'border-sky-200 bg-sky-50 text-sky-950'
                      }`}
                    >
                      <span className="font-semibold tabular-nums">
                        Langkah {debugStepIdx + 1} / {debugResult.steps.length} · Baris{' '}
                        {currentStep.line}
                      </span>
                      <span className="font-mono text-[11px]">
                        {currentStep.funcName}
                        {currentStep.hitBreakpoint ? ' · Breakpoint' : ''}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold">Variabel Lokal</h3>
                      {currentStep.locals.length === 0 ? (
                        <p className="mt-1.5 text-xs text-slate-500">
                          Belum ada variabel lokal pada baris ini.
                        </p>
                      ) : (
                        <div
                          className={`mt-1.5 overflow-hidden rounded-lg border ${
                            isDark ? 'border-slate-700' : 'border-slate-200'
                          }`}
                        >
                          <table className="w-full text-left text-xs">
                            <thead
                              className={
                                isDark
                                  ? 'bg-[#1C2130] text-[11px] text-slate-400'
                                  : 'bg-slate-50 text-[11px] text-slate-600'
                              }
                            >
                              <tr>
                                <th className="px-3 py-2">Nama</th>
                                <th className="px-3 py-2">Tipe</th>
                                <th className="px-3 py-2 text-right">Nilai</th>
                              </tr>
                            </thead>
                            <tbody
                              className={`divide-y font-mono text-[11.5px] ${
                                isDark ? 'divide-slate-700' : 'divide-slate-200'
                              }`}
                            >
                              {currentStep.locals.map((v) => {
                                const changed =
                                  prevStep !== null && prevVarMap.get(v.name) !== v.value;
                                return (
                                  <tr
                                    key={v.name}
                                    className={
                                      changed
                                        ? isDark
                                          ? 'bg-amber-900/30'
                                          : 'bg-amber-50'
                                        : ''
                                    }
                                  >
                                    <td className="px-3 py-2 font-semibold">{v.name}</td>
                                    <td className="px-3 py-2 text-slate-500">{v.type}</td>
                                    <td className="px-3 py-2 text-right tabular-nums text-blue-600 break-all">
                                      {v.value}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold">Keluaran Hingga Langkah Ini</h3>
                      <pre className="mt-1.5 max-h-32 overflow-auto rounded-lg bg-[#0E111A] p-2.5 font-mono text-xs text-emerald-300 whitespace-pre-wrap">
                        {currentStep.stdout || '(belum ada keluaran)'}
                      </pre>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* ================= TAB 4: LIBRARY / PUSTAKA TAMBAHAN ================= */}
            {inspectorTab === 'libraries' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold">
                      Pustaka {language === 'python' ? 'Python 3' : 'C++'} & Library Tambahan
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Aktifkan pustaka tambahan siap pakai atau buat modul kustom (
                      {language === 'python' ? '.py' : '.h'}) Anda sendiri.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowNewLibForm((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 hover:bg-blue-800"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Buat Library Kustom</span>
                  </button>
                </div>

                {/* C++ Standard Version Selector */}
                {language === 'cpp' && (
                  <div
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      isDark ? 'border-slate-700 bg-[#1C2130]' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <span className="font-medium">Standar Compiler C++ (-lm aktif)</span>
                    <div
                      className={`flex items-center gap-1 rounded-md p-0.5 ${
                        isDark ? 'bg-slate-800' : 'bg-slate-200/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setCppStd('c++17')}
                        className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold ${
                          cppStd === 'c++17'
                            ? 'bg-blue-700 text-white'
                            : isDark
                              ? 'text-slate-300'
                              : 'text-slate-600'
                        }`}
                      >
                        C++17
                      </button>
                      <button
                        type="button"
                        onClick={() => setCppStd('c++20')}
                        className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold ${
                          cppStd === 'c++20'
                            ? 'bg-blue-700 text-white'
                            : isDark
                              ? 'text-slate-300'
                              : 'text-slate-600'
                        }`}
                      >
                        C++20
                      </button>
                    </div>
                  </div>
                )}

                {/* Create Custom Library Form */}
                {showNewLibForm && (
                  <form
                    onSubmit={handleCreateCustomLibrary}
                    className={`space-y-3 rounded-lg border p-3.5 ${
                      isDark
                        ? 'border-blue-800 bg-[#1C2130]'
                        : 'border-blue-200 bg-blue-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold">
                        Tambah Library Kustom ({language === 'python' ? 'Modul .py' : 'Header .h'})
                      </span>
                    </div>
                    <div>
                      <label
                        className={`block text-[11px] font-semibold ${
                          isDark ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        Nama Library (tanpa ekstensi)
                      </label>
                      <input
                        type="text"
                        required
                        value={newLibName}
                        onChange={(e) => setNewLibName(e.target.value)}
                        placeholder={language === 'python' ? 'contoh: rumus_fisika' : 'contoh: vektor2d'}
                        className={`mt-1 h-9 w-full rounded-md border px-2.5 font-mono text-xs ${
                          isDark
                            ? 'border-slate-600 bg-[#0E111A] text-white'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    <div>
                      <label
                        className={`block text-[11px] font-semibold ${
                          isDark ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        Kode Awal Library (opsional — bisa diedit di tab editor)
                      </label>
                      <textarea
                        rows={4}
                        value={newLibCode}
                        onChange={(e) => setNewLibCode(e.target.value)}
                        placeholder={
                          language === 'python'
                            ? 'def kecepatan(jarak, waktu):\n    return jarak / waktu'
                            : '#pragma once\ninline double luas_segitiga(double a, double t) { return 0.5 * a * t; }'
                        }
                        className={`mt-1 w-full rounded-md border px-2.5 py-2 font-mono text-xs ${
                          isDark
                            ? 'border-slate-600 bg-[#0E111A] text-white'
                            : 'border-slate-300 bg-white text-slate-900'
                        }`}
                      />
                    </div>
                    {newLibError && <p className="text-xs text-red-600">{newLibError}</p>}
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNewLibForm(false)}
                        className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-500 hover:underline"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        className="rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                      >
                        Tambah & Sisipkan
                      </button>
                    </div>
                  </form>
                )}

                {/* Active Custom Libraries List */}
                {langCustomLibraries.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Library Kustom Anda ({langCustomLibraries.length})
                    </p>
                    {langCustomLibraries.map((lib) => (
                      <div
                        key={lib.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs ${
                          isDark ? 'border-slate-700 bg-[#1C2130]' : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold">
                            {lib.name}.{language === 'python' ? 'py' : 'h'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {language === 'python'
                              ? `import ${lib.name}`
                              : `#include "${lib.name}.h"`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setActiveFileTab(lib.id)}
                            className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                              isDark
                                ? 'border-slate-600 text-slate-200 hover:bg-slate-700'
                                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            Edit Kode
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              insertImportStatement(
                                language === 'python'
                                  ? `import ${lib.name}`
                                  : `#include "${lib.name}.h"`,
                              )
                            }
                            className="rounded bg-blue-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-800"
                          >
                            Sisipkan
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomLib(lib.id)}
                            title="Hapus library kustom"
                            className="rounded p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Search Catalog */}
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder={`Cari pustaka ${language === 'python' ? 'Python (numpy, tabulate, algoritma...)' : 'C++ (bits/stdc++.h, matriks.h, statistik.h...)'}`}
                    className={`h-9 w-full rounded-lg border pl-8 pr-3 text-xs ${
                      isDark
                        ? 'border-slate-700 bg-[#0E111A] text-white'
                        : 'border-slate-300 bg-white text-slate-900'
                    }`}
                  />
                </div>

                {/* Curated Library Catalog List */}
                <div className="space-y-2.5">
                  {filteredCatalog.map((lib) => {
                    const isExtra = lib.category === 'Tambahan';
                    const isEnabled = !isExtra || enabledLibraries.includes(lib.id);
                    const alreadyImported = code.includes(lib.importStatement);

                    return (
                      <div
                        key={lib.id}
                        className={`rounded-lg border p-3 text-xs ${
                          isDark
                            ? 'border-slate-700/80 bg-[#1C2130]'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold">{lib.name}</span>
                              <span className="text-[11px] text-slate-500">· {lib.category}</span>
                            </div>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                              {lib.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isExtra && (
                              <button
                                type="button"
                                onClick={() => handleToggleLibrary(lib, false)}
                                className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                                  isEnabled
                                    ? isDark
                                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                      : 'border-emerald-600/40 bg-emerald-600/10 text-emerald-700'
                                    : isDark
                                      ? 'border-slate-600 text-slate-300'
                                      : 'border-slate-300 text-slate-600'
                                }`}
                              >
                                {isEnabled && <Check className="h-3 w-3" aria-hidden="true" />}
                                <span>{isEnabled ? 'Aktif' : 'Aktifkan'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleToggleLibrary(lib, true)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                                alreadyImported
                                  ? isDark
                                    ? 'bg-slate-700 text-slate-300'
                                    : 'bg-slate-200 text-slate-600'
                                  : 'bg-blue-700 text-white hover:bg-blue-800'
                              }`}
                            >
                              {alreadyImported ? 'Terpasang' : 'Sisipkan'}
                            </button>
                          </div>
                        </div>

                        <pre
                          className={`mt-2 overflow-x-auto rounded px-2.5 py-1.5 font-mono text-[11px] ${
                            isDark
                              ? 'bg-[#0E111A] text-sky-300'
                              : 'bg-slate-50 text-slate-700'
                          }`}
                        >
                          {lib.importStatement}
                          {'\n'}
                          {lib.example}
                        </pre>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
