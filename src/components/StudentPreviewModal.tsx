import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Eye,
  FileText,
  Lightbulb,
  Monitor,
  Play,
  RotateCcw,
  Send,
  Smartphone,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type { ExamPackage, Language, LearningModule, RunResult } from '../types';
import { startBrowserPythonInteractive } from '../utils/browserPython';
import { isOutputMatching } from '../utils/outputMatch';
import MaterialContent from './MaterialContent';

export type StudentPreviewTarget =
  | { kind: 'module'; module: Omit<LearningModule, 'id'> & { id?: string } }
  | { kind: 'exam'; exam: Omit<ExamPackage, 'id'> & { id?: string } }
  | { kind: 'banner'; title: string; question: string };

interface StudentPreviewModalProps {
  target: StudentPreviewTarget | null;
  onClose: () => void;
}

export default function StudentPreviewModal({ target, onClose }: StudentPreviewModalProps) {
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [mobileTab, setMobileTab] = useState<'coding' | 'output'>('coding');
  const [lang, setLang] = useState<Language>('python');
  const [showHints, setShowHints] = useState(true);
  const [codeOverride, setCodeOverride] = useState<string | null>(null);
  const [runningPreview, setRunningPreview] = useState(false);
  const [previewOutput, setPreviewOutput] = useState<string>('');
  const [previewError, setPreviewError] = useState<string>('');
  const [previewPendingPrompt, setPreviewPendingPrompt] = useState<string | null>(null);
  const [previewInputValue, setPreviewInputValue] = useState<string>('');
  const [previewTestResults, setPreviewTestResults] = useState<RunResult['testResults']>(undefined);
  const previewBrowserCtrlRef = useRef<ReturnType<typeof startBrowserPythonInteractive> | null>(null);

  useEffect(() => {
    return () => {
      previewBrowserCtrlRef.current?.stop();
      previewBrowserCtrlRef.current = null;
    };
  }, []);

  if (!target) return null;

  const starterCode =
    target.kind === 'module'
      ? target.module.starterCode[lang] || ''
      : target.kind === 'exam'
        ? target.exam.starterCode[lang] || ''
        : '# Tulis jawaban Python di sini\n';
  const displayedCode = codeOverride !== null ? codeOverride : starterCode;
  const activeSampleInput =
    target.kind === 'module'
      ? target.module.sampleInput || ''
      : target.kind === 'exam'
        ? target.exam.sampleInput || ''
        : '';
  const activeTestCases =
    target.kind === 'module'
      ? target.module.testCases
      : target.kind === 'exam'
        ? target.exam.testCases
        : [];

  const handleSwitchLang = (nextLang: Language) => {
    setLang(nextLang);
    setCodeOverride(null);
    setPreviewOutput('');
    setPreviewError('');
    setPreviewTestResults(undefined);
  };

  const runInBrowserFallback = (source: string, stdinText: string): Promise<{ stdout: string; stderr: string }> =>
    new Promise((resolve) => {
      let stdout = '';
      let stderr = '';
      let settled = false;
      let ctrl: ReturnType<typeof startBrowserPythonInteractive> | null = null;
      const lines = stdinText ? stdinText.replace(/\r\n/g, '\n').split('\n') : [];
      let lineIdx = 0;

      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve({ stdout, stderr });
      };

      const timer = window.setTimeout(() => {
        stderr += '\nEksekusi melebihi batas waktu (4 detik).\n';
        try {
          ctrl?.stop();
        } catch {
          // Ignore stop error
        }
        finish();
      }, 4000);

      try {
        ctrl = startBrowserPythonInteractive(source, {
          onStatus: () => {},
          onStdout: (t) => {
            stdout += t;
          },
          onStderr: (t) => {
            stderr += t;
          },
          onInputRequest: () => {
            if (lineIdx < lines.length) {
              const val = lines[lineIdx++];
              queueMicrotask(() => {
                if (!settled) ctrl?.submitInput(val);
              });
            } else {
              stderr += '\nEOFError: Program meminta input() melebihi contoh input.\n';
              try {
                ctrl?.stop();
              } catch {
                // Ignore stop error
              }
              finish();
            }
          },
          onDone: () => finish(),
        });
      } catch (err) {
        stderr += `\n${err instanceof Error ? err.message : String(err)}\n`;
        finish();
      }
    });

  const handleSubmitPreviewInput = (e: React.FormEvent) => {
    e.preventDefault();
    if (previewPendingPrompt === null || !previewBrowserCtrlRef.current) return;
    const val = previewInputValue;
    setPreviewOutput((prev) => `${prev}${previewPendingPrompt}${val}\n`);
    setPreviewPendingPrompt(null);
    setPreviewInputValue('');
    previewBrowserCtrlRef.current.submitInput(val);
  };

  const handleStopPreviewRun = () => {
    previewBrowserCtrlRef.current?.stop();
    previewBrowserCtrlRef.current = null;
    setPreviewPendingPrompt(null);
    setPreviewInputValue('');
    setRunningPreview(false);
  };

  const handleRunPreviewCode = async (withTests: boolean) => {
    if (runningPreview) return;
    if (viewport === 'mobile') {
      setMobileTab('output');
    }
    previewBrowserCtrlRef.current?.stop();
    previewBrowserCtrlRef.current = null;
    setRunningPreview(true);
    setPreviewOutput('');
    setPreviewError('');
    setPreviewPendingPrompt(null);
    setPreviewInputValue('');
    setPreviewTestResults(undefined);

    if (!displayedCode.trim()) {
      setPreviewError('Kode masih kosong. Tulis kode terlebih dahulu.');
      setRunningPreview(false);
      return;
    }

    // Mode Jalankan interaktif untuk Python (mendukung input() secara langsung)
    if (!withTests && lang === 'python') {
      previewBrowserCtrlRef.current = startBrowserPythonInteractive(displayedCode, {
        onStatus: () => {},
        onStdout: (t) => setPreviewOutput((prev) => prev + t),
        onStderr: (t) => setPreviewError((prev) => prev + t),
        onInputRequest: (prompt) => {
          setPreviewPendingPrompt(prompt ?? '');
          setPreviewInputValue('');
        },
        onDone: () => {
          previewBrowserCtrlRef.current = null;
          setPreviewPendingPrompt(null);
          setRunningPreview(false);
        },
      });
      return;
    }

    try {
      const controller = new AbortController();
      const fetchTimer = window.setTimeout(() => controller.abort(), 8000);
      const resp = await fetch('/api/compile/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          language: lang,
          code: displayedCode,
          stdin: activeSampleInput,
          testCases: withTests ? activeTestCases : undefined,
        }),
      }).finally(() => window.clearTimeout(fetchTimer));
      const data = (await resp.json().catch(() => ({}))) as RunResult & {
        fallbackBrowserPython?: boolean;
      };

      if ((data.fallbackBrowserPython || !resp.ok) && lang === 'python') {
        if (withTests && activeTestCases.length > 0) {
          const results = [];
          for (const tc of activeTestCases) {
            const single = await runInBrowserFallback(displayedCode, tc.input);
            const actual = single.stdout.trim();
            results.push({
              id: tc.id,
              label: tc.label,
              passed: !single.stderr && isOutputMatching(single.stdout, tc.expectedOutput),
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              actualOutput: actual || single.stderr || '(tidak ada output)',
              error: single.stderr || undefined,
            });
          }
          setPreviewTestResults(results);
        } else {
          const single = await runInBrowserFallback(displayedCode, activeSampleInput);
          setPreviewOutput(single.stdout);
          setPreviewError(single.stderr);
        }
        return;
      }

      if (withTests && Array.isArray(data.testResults)) {
        setPreviewTestResults(data.testResults);
      } else {
        setPreviewOutput(data.stdout || '');
        setPreviewError(data.compileError || data.stderr || '');
      }
    } catch {
      if (lang === 'python') {
        if (withTests && activeTestCases.length > 0) {
          const results = [];
          for (const tc of activeTestCases) {
            const single = await runInBrowserFallback(displayedCode, tc.input);
            const actual = single.stdout.trim();
            results.push({
              id: tc.id,
              label: tc.label,
              passed: !single.stderr && isOutputMatching(single.stdout, tc.expectedOutput),
              input: tc.input,
              expectedOutput: tc.expectedOutput,
              actualOutput: actual || single.stderr || '(tidak ada output)',
              error: single.stderr || undefined,
            });
          }
          setPreviewTestResults(results);
        } else {
          const single = await runInBrowserFallback(displayedCode, activeSampleInput);
          setPreviewOutput(single.stdout);
          setPreviewError(single.stderr);
        }
      } else {
        setPreviewError('Gagal menghubungi server untuk menjalankan kode.');
      }
    } finally {
      setRunningPreview(false);
    }
  };

  const modeLabel =
    target.kind === 'module'
      ? 'Pratinjau Tampilan Siswa — Modul Roadmap'
      : target.kind === 'exam'
        ? 'Pratinjau Tampilan Siswa — Paket Soal Ujian'
        : 'Pratinjau Tampilan Siswa — Banner Soal Compiler';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={modeLabel}
      onClick={onClose}
    >
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#F8FAFC] shadow-2xl transition-all ${
          viewport === 'mobile' ? 'max-w-[430px]' : 'max-w-6xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Preview Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Eye className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold tracking-wider text-blue-700 uppercase">
                {modeLabel}
              </p>
              <p className="truncate text-xs text-slate-500">
                Simulasi tampilan yang dilihat siswa saat mengerjakan (perubahan di sini tidak memengaruhi data).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewport === 'desktop'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Tampilan Laptop / Desktop"
              >
                <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Laptop</span>
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                  viewport === 'mobile'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
                title="Tampilan HP / Mobile"
              >
                <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                <span>HP</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="Tutup pratinjau"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {target.kind === 'module' && (
            <div className="space-y-4">
              {/* Student Module Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-mono text-[11px] font-bold text-blue-800">
                      Urutan #{target.module.order ?? 1}
                    </span>
                    <span className="font-semibold text-slate-700">{target.module.grade}</span>
                    <span aria-hidden="true">·</span>
                    <span>{target.module.topic}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {target.module.duration}
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">
                    {target.module.title || '(Judul modul belum diisi)'}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sedang Dipelajari</span>
                </span>
              </div>

              <div
                className={`grid gap-4 ${
                  viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
                }`}
              >
                {/* Left: Materi & Tugas */}
                <div
                  className={`space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs ${
                    viewport === 'mobile' ? '' : 'lg:col-span-5'
                  }`}
                >
                  <div>
                    <h4 className="flex items-center gap-2 text-xs font-bold tracking-wider text-blue-700 uppercase">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>Materi Pembelajaran</span>
                    </h4>
                    <div className="mt-3">
                      {target.module.material?.trim() ? (
                        <MaterialContent text={target.module.material} />
                      ) : (
                        <p className="text-sm leading-relaxed text-slate-600">
                          {target.module.description || '(Belum ada penjelasan materi)'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-blue-900 uppercase">
                      <Sparkles className="h-3.5 w-3.5 text-blue-700" aria-hidden="true" />
                      <span>Tugas Latihan</span>
                    </h4>
                    <p className="mt-2 text-xs leading-relaxed text-slate-800 whitespace-pre-wrap">
                      {target.module.objective || target.module.description || '(Tugas belum diisi)'}
                    </p>
                    {target.module.sampleInput && (
                      <div className="mt-3 rounded-lg border border-blue-200/80 bg-white p-2.5">
                        <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                          Contoh Input
                        </p>
                        <pre className="mt-1 font-mono text-xs text-slate-700 whitespace-pre-wrap">
                          {target.module.sampleInput}
                        </pre>
                      </div>
                    )}
                  </div>

                  {target.module.hints.filter((h) => h.trim()).length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70">
                      <button
                        type="button"
                        onClick={() => setShowHints((v) => !v)}
                        className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-slate-700"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                          Petunjuk Belajar ({target.module.hints.filter((h) => h.trim()).length})
                        </span>
                        {showHints ? (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      {showHints && (
                        <ul className="list-disc space-y-1.5 border-t border-slate-200 py-3 pr-4 pl-8 text-xs leading-relaxed text-slate-700">
                          {target.module.hints
                            .filter((h) => h.trim())
                            .map((hint, idx) => (
                              <li key={idx}>{hint}</li>
                            ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {target.module.testCases.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                        Kasus Uji Otomatis ({target.module.testCases.length})
                      </h4>
                      <div className="space-y-2">
                        {target.module.testCases.map((tc, idx) => (
                          <div
                            key={tc.id || idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                          >
                            <p className="font-semibold text-slate-800">{tc.label || `Uji ${idx + 1}`}</p>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <div className="rounded border border-slate-200 bg-white p-2">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Input</p>
                                <pre className="mt-0.5 font-mono text-[11px] text-slate-700 whitespace-pre-wrap">
                                  {tc.input || '(kosong)'}
                                </pre>
                              </div>
                              <div className="rounded border border-slate-200 bg-white p-2">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Output Harapan</p>
                                <pre className="mt-0.5 font-mono text-[11px] text-emerald-700 whitespace-pre-wrap">
                                  {tc.expectedOutput || '(kosong)'}
                                </pre>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Simulated Student Code Editor */}
                <div
                  className={`space-y-3 ${
                    viewport === 'mobile' ? '' : 'lg:col-span-7'
                  }`}
                >
                  {viewport === 'mobile' && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] p-1">
                      <button
                        type="button"
                        onClick={() => setMobileTab('coding')}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileTab === 'coding'
                            ? 'bg-[#0EA5E9] text-white shadow-xs'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Coding</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileTab('output')}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileTab === 'output'
                            ? 'bg-[#0EA5E9] text-white shadow-xs'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Output</span>
                        {previewPendingPrompt !== null && (
                          <span className="h-2 w-2 animate-ping rounded-full bg-amber-300" />
                        )}
                      </button>
                    </div>
                  )}

                  <div
                    className={`flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg ${
                      viewport === 'mobile' && mobileTab !== 'coding' ? 'hidden' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Code2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-200">
                          Editor Kode Siswa
                        </span>
                        <div className="ml-2 inline-flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSwitchLang('python')}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              lang === 'python' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Python 3
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSwitchLang('cpp')}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              lang === 'cpp' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            C++ 17
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCodeOverride(null);
                            setPreviewOutput('');
                            setPreviewError('');
                            setPreviewTestResults(undefined);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                        <button
                          type="button"
                          disabled={runningPreview}
                          onClick={() => void handleRunPreviewCode(false)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-60"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>{runningPreview ? 'Menjalankan...' : 'Jalankan'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={runningPreview}
                          onClick={() => void handleRunPreviewCode(true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Uji &amp; Selesaikan</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      rows={14}
                      value={displayedCode}
                      onChange={(e) => setCodeOverride(e.target.value)}
                      spellCheck={false}
                      className="w-full resize-y bg-[#070B15] p-4 font-mono text-xs leading-relaxed text-sky-100 focus:outline-none"
                    />
                  </div>

                  <div
                    className={`overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg ${
                      viewport === 'mobile' && mobileTab !== 'output' ? 'hidden' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Terminal className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-200">
                          Terminal Output &amp; Hasil Kasus Uji
                        </span>
                      </div>
                      {runningPreview && (
                        <button
                          type="button"
                          onClick={handleStopPreviewRun}
                          className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-rose-700"
                        >
                          Hentikan
                        </button>
                      )}
                    </div>
                    <div className="min-h-[160px] p-4 font-mono text-xs space-y-2">
                      {previewError && (
                        <pre className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-rose-300 whitespace-pre-wrap">
                          {previewError}
                        </pre>
                      )}
                      {previewOutput && (
                        <pre className="rounded-lg border border-slate-700 bg-slate-900/80 p-3 text-emerald-200 whitespace-pre-wrap">
                          {previewOutput}
                        </pre>
                      )}
                      {previewPendingPrompt !== null && (
                        <form onSubmit={handleSubmitPreviewInput} className="flex flex-wrap items-center gap-2">
                          {previewPendingPrompt && (
                            <span className="text-amber-300 whitespace-pre-wrap">{previewPendingPrompt}</span>
                          )}
                          <input
                            type="text"
                            autoFocus
                            value={previewInputValue}
                            onChange={(e) => setPreviewInputValue(e.target.value)}
                            placeholder="Ketik input lalu Enter..."
                            className="min-w-[150px] flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                          />
                          <button
                            type="submit"
                            className="rounded bg-sky-600 px-2.5 py-1 font-sans text-[11px] font-semibold text-white hover:bg-sky-700"
                          >
                            Kirim
                          </button>
                        </form>
                      )}
                      {previewTestResults && previewTestResults.length > 0 && (
                        <div className="space-y-1.5">
                          {previewTestResults.map((tr) => (
                            <div
                              key={tr.id}
                              className={`rounded-lg border p-2.5 ${
                                tr.passed
                                  ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                                  : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                              }`}
                            >
                              <div className="font-bold">
                                {tr.passed ? '✓ LULUS' : '✗ GAGAL'} — {tr.label}
                              </div>
                              <div className="mt-1 text-[11px] text-slate-300">
                                Output: {tr.actualOutput} | Harapan: {tr.expectedOutput}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                      {!previewError && !previewOutput && !previewTestResults && (
                        <p className="text-slate-400">
                          Klik <strong>Jalankan</strong> untuk mengecek output dengan contoh input, atau klik{' '}
                          <strong>Uji &amp; Selesaikan</strong> untuk menguji seluruh {target.module.testCases.length} kasus uji modul.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {target.kind === 'exam' && (
            <div className="space-y-4">
              {/* Exam Header Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-white px-5 py-3.5 shadow-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        target.exam.active !== false
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {target.exam.active !== false ? 'Aktif untuk Ujian' : 'Disembunyikan'}
                    </span>
                    <span>{target.exam.grade}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                      {target.exam.durationMinutes} menit
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-bold text-slate-900">
                    {target.exam.title || '(Judul paket soal belum diisi)'}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-mono text-xs font-bold text-white tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span>{String(target.exam.durationMinutes).padStart(2, '0')}:00</span>
                </span>
              </div>

              <div
                className={`grid gap-4 ${
                  viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
                }`}
              >
                {/* Left: Exam Question & Test Cases */}
                <div
                  className={`space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs ${
                    viewport === 'mobile' ? '' : 'lg:col-span-5'
                  }`}
                >
                  <div>
                    <h4 className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-blue-700 uppercase">
                      <FileText className="h-4 w-4" aria-hidden="true" />
                      <span>Deskripsi Soal</span>
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
                      {target.exam.description || '(Deskripsi soal belum diisi)'}
                    </p>
                  </div>

                  {target.exam.instructions.filter((i) => i.trim()).length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <h4 className="text-xs font-bold tracking-wider text-slate-700 uppercase">
                        Instruksi Pengerjaan
                      </h4>
                      <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700">
                        {target.exam.instructions
                          .filter((i) => i.trim())
                          .map((ins, idx) => (
                            <li key={idx}>{ins}</li>
                          ))}
                      </ol>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[10px] font-bold tracking-wider text-slate-500 uppercase">
                        Contoh Input
                      </p>
                      <pre className="mt-1 font-mono text-xs text-slate-800 whitespace-pre-wrap">
                        {target.exam.sampleInput || '(kosong)'}
                      </pre>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                      <p className="text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                        Contoh Output
                      </p>
                      <pre className="mt-1 font-mono text-xs text-emerald-900 whitespace-pre-wrap">
                        {target.exam.sampleOutput || '(kosong)'}
                      </pre>
                    </div>
                  </div>

                  {target.exam.testCases.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
                        Kasus Uji Penilaian ({target.exam.testCases.length})
                      </h4>
                      <div className="space-y-2">
                        {target.exam.testCases.map((tc, idx) => (
                          <div
                            key={tc.id || idx}
                            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                          >
                            <p className="font-semibold text-slate-800">{tc.label || `Kasus Uji ${idx + 1}`}</p>
                            <div className="mt-2 grid grid-cols-2 gap-2">
                              <div className="rounded border border-slate-200 bg-white p-2">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Input</p>
                                <pre className="mt-0.5 font-mono text-[11px] text-slate-700 whitespace-pre-wrap">
                                  {tc.input || '(kosong)'}
                                </pre>
                              </div>
                              <div className="rounded border border-slate-200 bg-white p-2">
                                <p className="text-[10px] font-bold text-slate-400 uppercase">Output Harapan</p>
                                <pre className="mt-0.5 font-mono text-[11px] text-emerald-700 whitespace-pre-wrap">
                                  {tc.expectedOutput || '(kosong)'}
                                </pre>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right: Simulated Exam Code Editor */}
                <div className={`space-y-3 ${viewport === 'mobile' ? '' : 'lg:col-span-7'}`}>
                  {viewport === 'mobile' && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] p-1">
                      <button
                        type="button"
                        onClick={() => setMobileTab('coding')}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileTab === 'coding'
                            ? 'bg-[#0EA5E9] text-white shadow-xs'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Coding</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMobileTab('output')}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          mobileTab === 'output'
                            ? 'bg-[#0EA5E9] text-white shadow-xs'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Output</span>
                        {previewPendingPrompt !== null && (
                          <span className="h-2 w-2 animate-ping rounded-full bg-amber-300" />
                        )}
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Code2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                        <span className="text-xs font-semibold text-slate-200">
                          Lembar Jawaban Kode Ujian
                        </span>
                        <div className="ml-2 inline-flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSwitchLang('python')}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              lang === 'python' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Python 3
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSwitchLang('cpp')}
                            className={`rounded px-2 py-0.5 font-semibold ${
                              lang === 'cpp' ? 'bg-sky-600 text-white' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            C++ 17
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={runningPreview}
                          onClick={() => void handleRunPreviewCode(false)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-60"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                          <span>{runningPreview ? 'Menjalankan...' : 'Jalankan'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={runningPreview}
                          onClick={() => void handleRunPreviewCode(true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Uji Kasus</span>
                        </button>
                      </div>
                    </div>
                    {!(viewport === 'mobile' && mobileTab === 'output') && (
                      <textarea
                        rows={14}
                        value={displayedCode}
                        onChange={(e) => setCodeOverride(e.target.value)}
                        spellCheck={false}
                        className="w-full resize-y bg-[#070B15] p-4 font-mono text-xs leading-relaxed text-sky-100 focus:outline-none"
                      />
                    )}
                    {(viewport === 'mobile'
                      ? mobileTab === 'output'
                      : Boolean(
                          previewError ||
                            previewOutput ||
                            previewPendingPrompt !== null ||
                            (previewTestResults && previewTestResults.length > 0),
                        )) && (
                      <div className="min-h-[220px] border-t border-slate-800 bg-[#0B1120] p-4 font-mono text-xs space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>Terminal Output</span>
                          {runningPreview && (
                            <button
                              type="button"
                              onClick={handleStopPreviewRun}
                              className="rounded bg-rose-600 px-2 py-0.5 font-sans text-[11px] font-semibold text-white hover:bg-rose-700"
                            >
                              Hentikan
                            </button>
                          )}
                        </div>
                        {previewError && (
                          <pre className="rounded-lg border border-rose-500/40 bg-rose-950/40 p-3 text-rose-300 whitespace-pre-wrap">
                            {previewError}
                          </pre>
                        )}
                        {previewOutput && (
                          <pre className="rounded-lg border border-slate-700 bg-slate-900/80 p-3 text-emerald-200 whitespace-pre-wrap">
                            {previewOutput}
                          </pre>
                        )}
                        {previewPendingPrompt !== null && (
                          <form onSubmit={handleSubmitPreviewInput} className="flex flex-wrap items-center gap-2">
                            {previewPendingPrompt && (
                              <span className="text-amber-300 whitespace-pre-wrap">{previewPendingPrompt}</span>
                            )}
                            <input
                              type="text"
                              autoFocus
                              value={previewInputValue}
                              onChange={(e) => setPreviewInputValue(e.target.value)}
                              placeholder="Ketik input lalu Enter..."
                              className="min-w-[150px] flex-1 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                            />
                            <button
                              type="submit"
                              className="rounded bg-sky-600 px-2.5 py-1 font-sans text-[11px] font-semibold text-white hover:bg-sky-700"
                            >
                              Kirim
                            </button>
                          </form>
                        )}
                        {!previewError &&
                          !previewOutput &&
                          previewPendingPrompt === null &&
                          (!previewTestResults || previewTestResults.length === 0) && (
                            <p className="text-slate-500">
                              {runningPreview
                                ? 'Menjalankan kode Python...'
                                : 'Klik "Jalankan" untuk menjalankan kode atau "Uji Kasus" untuk menguji kasus uji.'}
                            </p>
                          )}
                        {previewTestResults && previewTestResults.length > 0 && (
                          <div className="space-y-1.5">
                            {previewTestResults.map((tr) => (
                              <div
                                key={tr.id}
                                className={`rounded-lg border p-2.5 ${
                                  tr.passed
                                    ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                                    : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                                }`}
                              >
                                <div className="font-bold">
                                  {tr.passed ? '✓ LULUS' : '✗ GAGAL'} — {tr.label}
                                </div>
                                <div className="mt-1 text-[11px] text-slate-300">
                                  Output: {tr.actualOutput} | Harapan: {tr.expectedOutput}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {target.kind === 'banner' && (
            <div className="mx-auto max-w-3xl space-y-4">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
                <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                  Judul Ujian / Ulangan
                </p>
                <div className="mt-1.5 inline-flex rounded-full border border-emerald-300 bg-white px-4 py-1.5 text-sm font-bold text-slate-900">
                  {target.title || 'Praktik Python'}
                </div>

                <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4">
                  <p className="text-[11px] font-bold tracking-wider text-blue-700 uppercase">
                    Soal Ujian untuk Siswa
                  </p>
                  {target.question.trim() ? (
                    <div className="mt-2">
                      <MaterialContent text={target.question} />
                    </div>
                  ) : (
                    <p className="mt-2 text-xs italic text-slate-500">
                      (Soal ujian belum diisi di Pengaturan. Jika kosong, banner soal tidak akan muncul di compiler siswa.)
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] text-slate-100 shadow-lg">
                <div className="flex items-center justify-between border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Code2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                    Python Compiler Siswa (di bawah banner soal)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1 text-xs font-semibold text-white">
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    Kirim Jawaban
                  </span>
                </div>
                <div className="p-4 font-mono text-xs text-slate-400">
                  # Area editor Python siswa tampil tepat di bawah banner soal di atas...
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
