import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FastForward,
  FileCode2,
  Play,
  RotateCcw,
  Send,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AnalysisResult,
  AuthSession,
  DebugResult,
  DebugStep,
  UiPreviewPayload,
} from '../types';
import {
  analyzeBrowserPython,
  debugBrowserPython,
  startBrowserPythonInteractive,
  type BrowserPythonController,
  type BrowserUiOptions,
} from '../utils/browserPython';
import { triggerCrossTabSyncNotice, useRealtimeSync } from '../utils/realtimeSync';
import CodeEditor from './CodeEditor';
import UiPreviewPanel from './UiPreviewPanel';

type FontSizeOption = 'sm' | 'base' | 'lg';
type TerminalStatus = 'idle' | 'running' | 'waiting_input' | 'success' | 'error';

interface OutputSegment {
  id: number;
  kind: 'stdout' | 'stderr' | 'info';
  text: string;
}

interface PythonCompilerViewProps {
  authSession?: AuthSession;
  violations?: number;
  defaultSubmissionTitle?: string;
  activeExamQuestion?: string;
  examMode?: boolean;
  freePracticeMode?: boolean;
  initialCode?: string;
  resetCode?: string;
  examLocked?: boolean;
  blockClipboard?: boolean;
  allowVisualize?: boolean;
  onCodeChange?: (code: string) => void;
  onClipboardViolation?: (action: string) => void;
}

const DEFAULT_PYTHON_CODE = '';

export default function PythonCompilerView({
  authSession,
  violations = 0,
  defaultSubmissionTitle,
  activeExamQuestion,
  examMode = false,
  freePracticeMode = false,
  initialCode,
  resetCode,
  examLocked = false,
  blockClipboard,
  allowVisualize = true,
  onCodeChange,
  onClipboardViolation,
}: PythonCompilerViewProps) {
  const [code, setCode] = useState<string>(initialCode ?? DEFAULT_PYTHON_CODE);
  const onCodeChangeRef = useRef(onCodeChange);
  onCodeChangeRef.current = onCodeChange;

  const updateCode = useCallback((nextCode: string) => {
    setCode(nextCode);
    onCodeChangeRef.current?.(nextCode);
  }, []);

  useEffect(() => {
    if (examMode && typeof initialCode === 'string') {
      setCode(initialCode);
      onCodeChangeRef.current?.(initialCode);
    }
  }, [examMode, initialCode]);
  const [fontSize, setFontSize] = useState<FontSizeOption>('base');
  const [mobilePane, setMobilePane] = useState<'editor' | 'output'>('editor');
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  // Kirim Jawaban modal & admin exam info state
  const [showSubmitModal, setShowSubmitModal] = useState<boolean>(false);
  const [adminExamTitle, setAdminExamTitle] = useState<string>(
    defaultSubmissionTitle?.trim() || 'Praktik Python',
  );
  const [examQuestionText, setExamQuestionText] = useState<string>(
    activeExamQuestion ?? '',
  );
  const [submitTitle, setSubmitTitle] = useState<string>(
    defaultSubmissionTitle?.trim() || 'Praktik Python',
  );
  const submitTitleRef = useRef<string>(submitTitle);
  submitTitleRef.current = submitTitle;
  const hasEditedSubmitTitleRef = useRef<boolean>(false);
  const [isSendingAnswer, setIsSendingAnswer] = useState<boolean>(false);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState<boolean>(false);
  const hasSubmittedRef = useRef<boolean>(false);
  const [submittedInfo, setSubmittedInfo] = useState<{
    judul: string;
    submittedAt: string;
  } | null>(null);
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Interactive terminal state
  const [status, setStatus] = useState<TerminalStatus>('idle');
  const [statusDetail, setStatusDetail] = useState<string>('');
  const [outputSegments, setOutputSegments] = useState<OutputSegment[]>([]);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState<string>('');
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [uiPreview, setUiPreview] = useState<UiPreviewPayload | null>(null);
  const [isUiUpdating, setIsUiUpdating] = useState<boolean>(false);

  // Visualize (step-by-step debugger) mode
  const [showVisualize, setShowVisualize] = useState<boolean>(false);
  const [isDebugging, setIsDebugging] = useState<boolean>(false);
  const [debugResult, setDebugResult] = useState<DebugResult | null>(null);
  const [debugStepIdx, setDebugStepIdx] = useState<number>(-1);
  const [breakpoints, setBreakpoints] = useState<number[]>([]);

  // Live syntax check
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  const uiSessionKeyRef = useRef<string>(`ui-${Date.now()}`);
  const browserRunnerRef = useRef<BrowserPythonController | null>(null);
  const useBrowserFallbackRef = useRef<boolean>(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const segmentSeqRef = useRef<number>(1);
  const analyzeTimerRef = useRef<number | null>(null);
  const runStartTimeRef = useRef<number>(0);
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const stdinHistoryRef = useRef<string[]>([]);

  const appendSegment = useCallback((kind: OutputSegment['kind'], text: string) => {
    if (!text) return;
    const nextId = segmentSeqRef.current++;
    setOutputSegments((prev) => [...prev, { id: nextId, kind, text }]);
  }, []);

  // Track mobile visualViewport height so virtual keyboard never covers editor/output
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return;
    const syncViewport = () => {
      if (window.innerWidth < 1024) {
        setViewportHeight(Math.round(vv.height));
        if (document.activeElement === promptInputRef.current) {
          requestAnimationFrame(() => {
            promptInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
      } else {
        setViewportHeight(null);
      }
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, []);

  // Auto-scroll terminal output & focus prompt input when Python waits for input()
  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [outputSegments, pendingPrompt]);

  useEffect(() => {
    if (status === 'waiting_input') {
      setMobilePane('output');
      requestAnimationFrame(() => {
        promptInputRef.current?.focus();
        promptInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [status, pendingPrompt]);

  // Update live elapsed timer while program is running
  useEffect(() => {
    if (status !== 'running' && status !== 'waiting_input') return;
    const interval = window.setInterval(() => {
      setElapsedMs(Date.now() - runStartTimeRef.current);
    }, 100);
    return () => window.clearInterval(interval);
  }, [status]);

  const closeActiveStream = useCallback(async (stopRemote = true) => {
    if (browserRunnerRef.current) {
      browserRunnerRef.current.stop();
      browserRunnerRef.current = null;
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    if (stopRemote && activeId) {
      try {
        await fetch('/api/compile/interactive/stop', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sessionId: activeId }),
        });
      } catch {
        // Ignore cleanup errors
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      closeActiveStream(true);
    };
  }, [closeActiveStream]);

  // Debounced live syntax check
  const triggerAnalysis = useCallback(async (source: string) => {
    if (!source.trim()) {
      setAnalysis(null);
      return;
    }
    try {
      const resp = await fetch('/api/compile/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: 'python',
          code: source,
          enabledLibraries: [],
          customLibraries: [],
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as AnalysisResult & { fallbackBrowserPython?: boolean };
        if (data.fallbackBrowserPython) {
          const browserRes = await analyzeBrowserPython(source);
          setAnalysis(browserRes);
        } else {
          setAnalysis(data);
        }
      }
    } catch {
      // Ignore transient errors while typing
    }
  }, []);

  useEffect(() => {
    if (analyzeTimerRef.current) {
      window.clearTimeout(analyzeTimerRef.current);
    }
    analyzeTimerRef.current = window.setTimeout(() => {
      triggerAnalysis(code);
    }, 450);
    return () => {
      if (analyzeTimerRef.current) {
        window.clearTimeout(analyzeTimerRef.current);
      }
    };
  }, [code, triggerAnalysis]);

  const runInBrowserPython = useCallback(
    (source: string, uiOptions?: BrowserUiOptions) => {
      browserRunnerRef.current = startBrowserPythonInteractive(
        source,
        {
          onStatus: (msg) => setStatusDetail(msg),
          onStdout: (text) => appendSegment('stdout', text),
          onStderr: (text) => appendSegment('stderr', text),
          onUiRender: (payload) => {
            setUiPreview(payload);
            setIsUiUpdating(false);
          },
          onInputRequest: (prompt) => {
            setPendingPrompt(prompt);
            setInputValue('');
            setStatus('waiting_input');
          },
          onDone: (res) => {
            browserRunnerRef.current = null;
            setStatusDetail('');
            setIsUiUpdating(false);
            setPendingPrompt(null);
            setElapsedMs(res.executionTimeMs);
            if (res.stopped) {
              appendSegment('info', '\n[Program dihentikan oleh pengguna]\n');
              setStatus('error');
            } else {
              setStatus(res.success ? 'success' : 'error');
            }
          },
        },
        uiOptions,
      );
    },
    [appendSegment],
  );

  const dismissMobileKeyboard = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const handleRunInteractive = async () => {
    if (examLocked) return;
    dismissMobileKeyboard();
    setMobilePane('output');
    await closeActiveStream(true);
    setShowVisualize(false);
    setDebugStepIdx(-1);
    setOutputSegments([]);
    stdinHistoryRef.current = [];
    setUiPreview(null);
    setIsUiUpdating(false);
    uiSessionKeyRef.current = `ui-${Date.now()}`;
    setPendingPrompt(null);
    setInputValue('');
    setStatusDetail('');

    if (!code.trim()) {
      appendSegment('stderr', 'Tulis kode Python terlebih dahulu sebelum menekan Jalankan.\n');
      setStatus('error');
      return;
    }

    runStartTimeRef.current = Date.now();
    setElapsedMs(0);
    setStatus('running');

    if (useBrowserFallbackRef.current) {
      runInBrowserPython(code, {
        uiSessionKey: uiSessionKeyRef.current,
        resetUiSession: true,
      });
      return;
    }

    try {
      const resp = await fetch('/api/compile/interactive/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code,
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
        useBrowserFallbackRef.current = true;
        runInBrowserPython(code, {
          uiSessionKey: uiSessionKeyRef.current,
          resetUiSession: true,
        });
        return;
      }

      if (!resp.ok || !data.sessionId) {
        if (resp.status >= 500) {
          useBrowserFallbackRef.current = true;
          runInBrowserPython(code, {
            uiSessionKey: uiSessionKeyRef.current,
            resetUiSession: true,
          });
          return;
        }
        appendSegment('stderr', data.error || 'Gagal menjalankan program Python.\n');
        setStatus('error');
        return;
      }

      const sessionId = String(data.sessionId);
      sessionIdRef.current = sessionId;

      let receivedAnyStreamEvent = false;
      const es = new EventSource(`/api/compile/interactive/stream/${encodeURIComponent(sessionId)}`);
      eventSourceRef.current = es;

      es.addEventListener('stdout', (event) => {
        receivedAnyStreamEvent = true;
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { text?: string };
          if (payload.text) {
            appendSegment('stdout', payload.text);
          }
        } catch {
          // Ignore malformed chunk
        }
      });

      es.addEventListener('stderr', (event) => {
        receivedAnyStreamEvent = true;
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { text?: string };
          if (payload.text) {
            appendSegment('stderr', payload.text);
          }
        } catch {
          // Ignore malformed chunk
        }
      });

      es.addEventListener('ui', (event) => {
        receivedAnyStreamEvent = true;
        try {
          const dataObj = JSON.parse((event as MessageEvent).data) as {
            payload?: UiPreviewPayload;
          };
          if (dataObj.payload) {
            setUiPreview(dataObj.payload);
            setIsUiUpdating(false);
          }
        } catch {
          // Ignore malformed UI payload
        }
      });

      es.addEventListener('ui_ready', (event) => {
        receivedAnyStreamEvent = true;
        setIsUiUpdating(false);
        setStatus('success');
        try {
          const dataObj = JSON.parse((event as MessageEvent).data) as {
            executionTimeMs?: number;
          };
          if (typeof dataObj.executionTimeMs === 'number') {
            setElapsedMs(dataObj.executionTimeMs);
          }
        } catch {
          // Ignore elapsed parse error
        }
      });

      es.addEventListener('input', (event) => {
        receivedAnyStreamEvent = true;
        try {
          const payload = JSON.parse((event as MessageEvent).data) as { prompt?: string };
          setPendingPrompt(payload.prompt ?? '');
          setInputValue('');
          setStatus('waiting_input');
        } catch {
          setPendingPrompt('');
          setStatus('waiting_input');
        }
      });

      es.addEventListener('done', (event) => {
        receivedAnyStreamEvent = true;
        es.close();
        if (eventSourceRef.current === es) {
          eventSourceRef.current = null;
        }
        sessionIdRef.current = null;
        setPendingPrompt(null);
        setIsUiUpdating(false);
        try {
          const payload = JSON.parse((event as MessageEvent).data) as {
            success?: boolean;
            executionTimeMs?: number;
            stopped?: boolean;
          };
          if (typeof payload.executionTimeMs === 'number') {
            setElapsedMs(payload.executionTimeMs);
          }
          if (payload.stopped) {
            appendSegment('info', '\n[Program dihentikan oleh pengguna]\n');
            setStatus('error');
          } else {
            setStatus(payload.success ? 'success' : 'error');
          }
        } catch {
          setStatus('success');
        }
      });

      es.onerror = () => {
        if (eventSourceRef.current === es) {
          es.close();
          eventSourceRef.current = null;
          sessionIdRef.current = null;
          setPendingPrompt(null);
          setIsUiUpdating(false);
          if (!receivedAnyStreamEvent) {
            useBrowserFallbackRef.current = true;
            runInBrowserPython(code, {
              uiSessionKey: uiSessionKeyRef.current,
              resetUiSession: true,
            });
            return;
          }
          setStatus((prev) => (prev === 'running' || prev === 'waiting_input' ? 'error' : prev));
        }
      };
    } catch {
      useBrowserFallbackRef.current = true;
      runInBrowserPython(code, {
        uiSessionKey: uiSessionKeyRef.current,
        resetUiSession: true,
      });
    }
  };

  const handleStreamlitUiAction = async (
    nextWidgetValues: Record<string, unknown>,
    clickedButtonId: string | null,
  ) => {
    setIsUiUpdating(true);
    if (useBrowserFallbackRef.current) {
      runInBrowserPython(code, {
        uiSessionKey: uiSessionKeyRef.current,
        widgetValues: nextWidgetValues,
        clickedButton: clickedButtonId,
        resetUiSession: false,
      });
      return;
    }

    const activeId = sessionIdRef.current;
    if (!activeId) {
      setIsUiUpdating(false);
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
      setIsUiUpdating(false);
    }
  };

  const handleGradioUiAction = async (
    nextWidgetValues: Record<string, unknown>,
    handlerId: string,
    inputIds: string[],
  ) => {
    setIsUiUpdating(true);
    const args = inputIds.map((id) => nextWidgetValues[id]);
    if (useBrowserFallbackRef.current) {
      runInBrowserPython(code, {
        uiSessionKey: uiSessionKeyRef.current,
        widgetValues: nextWidgetValues,
        resetUiSession: false,
        gradioAction: { handlerId, args },
      });
      return;
    }

    const activeId = sessionIdRef.current;
    if (!activeId) {
      setIsUiUpdating(false);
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
      setIsUiUpdating(false);
    }
  };

  const handleSubmitInteractiveInput = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pendingPrompt === null) return;

    const valueToSend = inputValue;
    stdinHistoryRef.current.push(valueToSend);
    const echoedLine = `${pendingPrompt}${valueToSend}\n`;
    appendSegment('stdout', echoedLine);
    setPendingPrompt(null);
    setInputValue('');
    setStatus('running');

    if (browserRunnerRef.current) {
      browserRunnerRef.current.submitInput(valueToSend);
      return;
    }

    const activeId = sessionIdRef.current;
    if (!activeId) return;

    try {
      const resp = await fetch('/api/compile/interactive/input', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: activeId, input: valueToSend }),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        appendSegment('stderr', data.error || 'Gagal mengirim input ke program.\n');
        setStatus('error');
      }
    } catch {
      appendSegment('stderr', 'Koneksi terputus saat mengirim input.\n');
      setStatus('error');
    }
  };

  const handleCancelInteractive = async () => {
    await closeActiveStream(true);
    setPendingPrompt(null);
    setInputValue('');
    appendSegment('info', '\n[Eksekusi dibatalkan]\n');
    setStatus('error');
  };

  const handleVisualize = async () => {
    dismissMobileKeyboard();
    setMobilePane('output');
    await closeActiveStream(true);
    setShowVisualize(true);
    setIsDebugging(true);
    try {
      const resp = await fetch('/api/compile/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: 'python',
          code,
          stdin: '',
          breakpoints,
          enabledLibraries: [],
          customLibraries: [],
        }),
      });
      const raw = (await resp.json()) as DebugResult & { fallbackBrowserPython?: boolean };
      const data = raw.fallbackBrowserPython
        ? await debugBrowserPython(code, breakpoints)
        : raw;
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
        stderr: 'Gagal memulai mode Visualize.',
        executionTimeMs: 0,
      });
      setDebugStepIdx(-1);
    } finally {
      setIsDebugging(false);
    }
  };

  const handleDownloadPy = () => {
    const blob = new Blob([code], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'main.py';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCycleFontSize = () => {
    setFontSize((prev) => (prev === 'base' ? 'lg' : prev === 'lg' ? 'sm' : 'base'));
  };

  const handleClearOutput = async () => {
    await closeActiveStream(true);
    setShowVisualize(false);
    setDebugStepIdx(-1);
    setOutputSegments([]);
    stdinHistoryRef.current = [];
    setUiPreview(null);
    setIsUiUpdating(false);
    setPendingPrompt(null);
    setInputValue('');
    setStatusDetail('');
    setElapsedMs(0);
    setStatus('idle');
  };

  const handleClearEditor = async () => {
    if (examLocked) return;
    await closeActiveStream(true);
    const nextCode = examMode ? (resetCode ?? initialCode ?? '') : '';
    updateCode(nextCode);
    setShowVisualize(false);
    setDebugStepIdx(-1);
    setOutputSegments([]);
    stdinHistoryRef.current = [];
    setUiPreview(null);
    setIsUiUpdating(false);
    setPendingPrompt(null);
    setInputValue('');
    setStatusDetail('');
    setElapsedMs(0);
    setStatus('idle');
  };

  const handleToggleBreakpoint = (line: number) => {
    setBreakpoints((prev) =>
      prev.includes(line) ? prev.filter((l) => l !== line) : [...prev, line].sort((a, b) => a - b),
    );
  };

  useEffect(() => {
    const resolved = defaultSubmissionTitle?.trim();
    if (resolved) {
      setAdminExamTitle(resolved);
      if (!hasEditedSubmitTitleRef.current) {
        setSubmitTitle(resolved);
      }
    }
  }, [defaultSubmissionTitle]);

  useEffect(() => {
    if (typeof activeExamQuestion === 'string') {
      setExamQuestionText(activeExamQuestion);
    }
  }, [activeExamQuestion]);

  const refreshSubmissionStatus = useCallback(async (): Promise<boolean> => {
    const studentNis = authSession?.nis?.trim();
    if (authSession?.role !== 'student' || !studentNis) {
      hasSubmittedRef.current = false;
      setHasSubmittedAnswer(false);
      setSubmittedInfo(null);
      return false;
    }

    try {
      const titleQuery =
        hasEditedSubmitTitleRef.current && submitTitleRef.current.trim()
          ? `&judul=${encodeURIComponent(submitTitleRef.current.trim())}`
          : '';
      const resp = await fetch(
        `/api/submissions/status?nis=${encodeURIComponent(studentNis)}${titleQuery}&_t=${Date.now()}`,
        { cache: 'no-store' },
      );
      if (!resp.ok) return hasSubmittedRef.current;
      const data = (await resp.json()) as {
        submitted?: boolean;
        defaultSubmissionTitle?: string;
        activeExamQuestion?: string;
        submission?: { judul: string; submittedAt: string } | null;
      };
      if (data.defaultSubmissionTitle) {
        setAdminExamTitle(data.defaultSubmissionTitle);
        if (!hasEditedSubmitTitleRef.current) {
          setSubmitTitle(data.defaultSubmissionTitle);
        }
      }
      if (typeof data.activeExamQuestion === 'string') {
        setExamQuestionText(data.activeExamQuestion);
      }
      if (data.submitted) {
        hasSubmittedRef.current = true;
        setHasSubmittedAnswer(true);
        setSubmittedInfo(data.submission ?? null);
        return true;
      }
      hasSubmittedRef.current = false;
      setHasSubmittedAnswer(false);
      setSubmittedInfo(null);
      return false;
    } catch {
      return hasSubmittedRef.current;
    }
  }, [authSession?.nis, authSession?.role]);

  useEffect(() => {
    if (examMode) return;
    const studentNis = authSession?.nis?.trim();
    if (authSession?.role !== 'student' || !studentNis) {
      setHasSubmittedAnswer(false);
      setSubmittedInfo(null);
      return;
    }

    void refreshSubmissionStatus();

    const handleFocusSync = () => {
      if (document.visibilityState === 'visible') {
        void refreshSubmissionStatus();
      }
    };
    window.addEventListener('focus', handleFocusSync);
    document.addEventListener('visibilitychange', handleFocusSync);

    return () => {
      window.removeEventListener('focus', handleFocusSync);
      document.removeEventListener('visibilitychange', handleFocusSync);
    };
  }, [examMode, authSession?.nis, authSession?.role, refreshSubmissionStatus]);

  useRealtimeSync(
    ['submissions', 'config'],
    () => {
      void refreshSubmissionStatus();
    },
    !examMode && authSession?.role === 'student' && Boolean(authSession?.nis?.trim()),
  );

  const handleOpenSubmitModal = async () => {
    setSubmitFeedback(null);
    const currentlySubmitted = await refreshSubmissionStatus();
    if (currentlySubmitted) {
      setSubmitFeedback({
        type: 'success',
        text: 'Anda sudah mengirimkan jawaban. Setiap siswa hanya dapat mengirim 1 kali.',
      });
    }
    setShowSubmitModal(true);
  };

  const handleConfirmSubmitAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingAnswer || hasSubmittedAnswer) return;
    if (!code.trim()) {
      setSubmitFeedback({
        type: 'error',
        text: 'Kode program masih kosong. Tulis kode terlebih dahulu.',
      });
      return;
    }

    setIsSendingAnswer(true);
    setSubmitFeedback(null);
    const hasSyntaxError = Boolean(analysis && !analysis.valid);
    const execStatus: 'Sukses' | 'Error' | 'Belum Dijalankan' =
      status === 'error' || hasSyntaxError
        ? 'Error'
        : status === 'success'
          ? 'Sukses'
          : 'Belum Dijalankan';
    const combinedOutput = outputSegments.map((s) => s.text).join('');

    try {
      const resp = await fetch('/api/submissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(authSession?.token ? { Authorization: `Bearer ${authSession.token}` } : {}),
        },
        body: JSON.stringify({
          nis: authSession?.nis || (authSession?.role === 'admin' ? 'ADMIN' : 'SISWA'),
          nama: authSession?.nama || 'Siswa',
          kelas: authSession?.kelas || (authSession?.role === 'admin' ? 'Pengajar' : '-'),
          judul: submitTitle.trim() || 'Praktik Python',
          code,
          stdin: stdinHistoryRef.current.join('\n'),
          output: combinedOutput,
          executionTimeMs: elapsedMs > 0 ? elapsedMs : undefined,
          status: execStatus,
          pelanggaran: violations,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        error?: string;
        alreadySubmitted?: boolean;
        submission?: { judul?: string; submittedAt?: string };
      };
      if (resp.status === 409 || data.alreadySubmitted) {
        hasSubmittedRef.current = true;
        setHasSubmittedAnswer(true);
        if (data.submission?.judul && data.submission?.submittedAt) {
          setSubmittedInfo({
            judul: data.submission.judul,
            submittedAt: data.submission.submittedAt,
          });
        }
        setSubmitFeedback({
          type: 'error',
          text:
            data.error ||
            'Anda sudah mengirimkan jawaban. Setiap siswa hanya dapat mengirim 1 kali.',
        });
        return;
      }
      if (!resp.ok) {
        setSubmitFeedback({
          type: 'error',
          text: data.error || `Gagal mengirim jawaban ke guru (HTTP ${resp.status}).`,
        });
        return;
      }

      hasSubmittedRef.current = true;
      setHasSubmittedAnswer(true);
      setSubmittedInfo({
        judul: data.submission?.judul || submitTitle.trim() || 'Praktik Python',
        submittedAt: data.submission?.submittedAt || new Date().toISOString(),
      });
      setSubmitFeedback({
        type: 'success',
        text: 'Jawaban berhasil dikirim ke guru untuk diperiksa! (Pengiriman hanya dapat dilakukan 1 kali)',
      });
      triggerCrossTabSyncNotice();
    } catch {
      setSubmitFeedback({
        type: 'error',
        text: 'Tidak dapat terhubung ke server saat mengirim jawaban.',
      });
    } finally {
      setIsSendingAnswer(false);
    }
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

  const isActiveExecution = status === 'running' || status === 'waiting_input';
  const isAdminUser = authSession?.role === 'admin';
  const isStudentUser = authSession?.role === 'student';
  const showStandaloneStudentBanners = isStudentUser && !examMode && !freePracticeMode;
  const effectiveBlockClipboard =
    typeof blockClipboard === 'boolean' ? blockClipboard : isStudentUser && !freePracticeMode;

  return (
    <div
      className={
        showStandaloneStudentBanners
          ? 'min-h-[calc(100dvh-64px)] w-full space-y-3 bg-[#F1F5F9] p-3 text-slate-900 sm:p-4 lg:p-5'
          : 'w-full'
      }
    >
      {showStandaloneStudentBanners && (
        <div className="space-y-3">
          {/* Banner 1: Status Mode Ujian Aktif (Tanpa Tombol) */}
          <div className="rounded-2xl border border-emerald-300 bg-[#ECFDF5] px-5 py-4 shadow-xs">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center rounded-full bg-emerald-600 px-3 py-0.5 text-[11px] font-bold tracking-wider text-white uppercase">
                    MODE UJIAN AKTIF
                  </span>
                  <span className="text-xs font-bold text-slate-800">
                    Peserta: {authSession?.nama ?? 'Siswa'} ({authSession?.kelas || authSession?.nis || '-'})
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-bold tracking-tight text-slate-900">
                  {adminExamTitle}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-emerald-950/80">
                  Anda sedang dalam sesi ujian pemrograman Python. Kerjakan soal di editor di bawah, uji dengan tombol Jalankan, lalu tekan tombol Kirim Jawaban ke Guru.
                </p>
              </div>
              <div className="shrink-0">
                <p className="text-[11px] font-bold tracking-wider text-emerald-800 uppercase">
                  JUDUL UJIAN
                </p>
                <div className="mt-1 rounded-xl border border-emerald-300 bg-emerald-100/70 px-4 py-2 text-xs font-bold text-slate-900">
                  {adminExamTitle}
                </div>
              </div>
            </div>
          </div>

          {/* Banner 2: Soal Ujian dari Admin (Tanpa Tombol) */}
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#0F4C81] px-3 py-0.5 text-[11px] font-bold tracking-wider text-white uppercase">
                SOAL UJIAN PYTHON
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-semibold text-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                Python 3.12 (CPython)
              </span>
            </div>
            <h2 className="mt-2.5 text-lg font-bold tracking-tight text-slate-900">
              Soal Ujian — {adminExamTitle}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
              {examQuestionText.trim()
                ? examQuestionText
                : 'Belum ada soal ujian yang diinput oleh admin/guru. Silakan ikuti instruksi ujian dari pengajar dan tuliskan kode Python Anda di editor di bawah.'}
            </p>
          </div>
        </div>
      )}

      <div
        style={
          viewportHeight !== null
            ? { height: `${Math.max(260, viewportHeight - 24)}px` }
            : undefined
        }
        className={`flex w-full flex-col gap-3 bg-[#0B1120] p-2.5 text-slate-100 lg:flex-row lg:gap-4 lg:p-4 ${
          examMode
            ? 'h-[72dvh] lg:h-[calc(100dvh-250px)] lg:min-h-[540px] rounded-2xl border border-slate-800 shadow-xl'
            : showStandaloneStudentBanners
              ? 'h-[78dvh] lg:h-[calc(100dvh-110px)] lg:min-h-[500px] rounded-2xl border border-slate-800 shadow-xl'
              : 'h-[calc(100dvh-64px)]'
        }`}
      >
      {/* Mobile Pane Switcher (Editor / Output) */}
      <div
        role="tablist"
        aria-label="Tampilan Editor atau Output"
        className="grid shrink-0 grid-cols-2 gap-1.5 rounded-xl border border-slate-800 bg-[#0F172A] p-1 lg:hidden"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'editor'}
          onClick={() => setMobilePane('editor')}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'editor'
              ? 'bg-[#0EA5E9] text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Coding</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'output'}
          onClick={() => {
            dismissMobileKeyboard();
            setMobilePane('output');
          }}
          className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
            mobilePane === 'output'
              ? 'bg-[#0EA5E9] text-white shadow-sm'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Output</span>
          {status === 'waiting_input' && (
            <span className="h-2 w-2 rounded-full bg-amber-300" />
          )}
          {status === 'error' && (
            <span className="h-2 w-2 rounded-full bg-rose-400" />
          )}
          {status === 'success' && (
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
          )}
        </button>
      </div>

      {/* ==================== LEFT CARD: CODE EDITOR ==================== */}
      <section
        className={`${
          mobilePane === 'editor' ? 'flex' : 'hidden lg:flex'
        } min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] shadow-2xl`}
      >
        {/* Card Top Window Bar */}
        <div className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0F172A] px-4">
          <div className="flex shrink-0 items-center gap-3">
            {/* macOS window dots */}
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-3 w-3 rounded-full bg-[#EF4444]" />
              <span className="h-3 w-3 rounded-full bg-[#F59E0B]" />
              <span className="h-3 w-3 rounded-full bg-[#10B981]" />
            </div>

            <div className="ml-1 flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-200">
              <FileCode2 className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>main.py</span>
            </div>
          </div>

          {/* Editor Toolbar Actions */}
          <div className="ml-auto flex min-w-0 items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={handleCycleFontSize}
              title="Ubah ukuran teks editor"
              className="hidden h-7 items-center rounded-md px-2 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white sm:inline-flex"
            >
              Teks: {fontSize.toUpperCase()}
            </button>

            <button
              type="button"
              onClick={handleDownloadPy}
              title="Unduh file main.py"
              className="hidden h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white md:inline-flex"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Unduh .py</span>
            </button>

            <button
              type="button"
              disabled={examLocked}
              onClick={handleClearEditor}
              title={examMode ? 'Reset kode ke template awal & bersihkan output' : 'Kosongkan editor'}
              aria-label={examMode ? 'Reset kode ke template awal' : 'Kosongkan editor'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {allowVisualize && (
              <button
                type="button"
                disabled={isDebugging || examLocked}
                onClick={handleVisualize}
                className="inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-800/70 px-2.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isDebugging ? 'Memuat...' : 'Visualize'}
              </button>
            )}
          </div>

          {isActiveExecution ? (
            <button
              type="button"
              onClick={handleCancelInteractive}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md bg-rose-600 px-3 text-[11px] font-semibold text-white transition-colors hover:bg-rose-700"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={examLocked}
              onClick={handleRunInteractive}
              className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-[#0EA5E9] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Jalankan</span>
            </button>
          )}
        </div>

        {/* Code Editor Area */}
        <div className="min-h-0 flex-1 overflow-hidden">
          <CodeEditor
            code={code}
            language="python"
            diagnostics={analysis?.diagnostics ?? []}
            breakpoints={breakpoints}
            activeDebugLine={showVisualize ? (currentStep?.line ?? null) : null}
            editorTheme="dark"
            fontSize={fontSize}
            readOnly={examLocked}
            blockClipboard={effectiveBlockClipboard}
            onChange={updateCode}
            onToggleBreakpoint={handleToggleBreakpoint}
            onClipboardViolation={onClipboardViolation}
          />
        </div>

        {/* Code Editor Bottom Action Bar */}
        <div className="relative z-20 flex shrink-0 items-center justify-between gap-3 border-t border-slate-800/80 bg-[#0B1120] px-4 py-2.5">
          <div className="flex items-center gap-3">
            {isActiveExecution ? (
              <button
                type="button"
                onClick={handleCancelInteractive}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-rose-700"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={examLocked}
                onClick={handleRunInteractive}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#0284C7] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Jalankan</span>
              </button>
            )}

            <span className="font-mono text-[11px] text-slate-400">
              {code.split('\n').length} baris
            </span>
          </div>

          {!isAdminUser && !examMode && !freePracticeMode && (
            <button
              type="button"
              disabled={!hasSubmittedAnswer && !code.trim()}
              onClick={handleOpenSubmitModal}
              title={
                hasSubmittedAnswer
                  ? 'Jawaban sudah terkirim. Klik untuk cek status terbaru dari guru.'
                  : 'Kirim hasil coding ke guru untuk diperiksa'
              }
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold shadow-sm transition-colors ${
                hasSubmittedAnswer
                  ? 'border border-emerald-500/40 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40'
              }`}
            >
              {hasSubmittedAnswer ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{hasSubmittedAnswer ? 'Jawaban Terkirim' : 'Kirim Jawaban'}</span>
            </button>
          )}
        </div>
      </section>

      {/* ==================== RIGHT CARD: TERMINAL OUTPUT / VISUALIZE ==================== */}
      <section
        className={`${
          mobilePane === 'output' ? 'flex' : 'hidden lg:flex'
        } min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#070B15] shadow-2xl`}
      >
        {/* Card Top Window Bar */}
        <div className="relative z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0F172A] px-4">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-200">
              {showVisualize ? 'Visualize Langkah Eksekusi' : 'Python 3.12 Terminal Output'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!showVisualize && (
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {elapsedMs > 0 ? `${elapsedMs} ms` : '0 ms'}
              </span>
            )}

            {showVisualize ? (
              <button
                type="button"
                onClick={() => {
                  setShowVisualize(false);
                  setDebugStepIdx(-1);
                }}
                title="Kembali ke Terminal Output"
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tutup</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClearOutput}
                title="Bersihkan Terminal Output"
                aria-label="Bersihkan Terminal Output"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Status Sub-Bar */}
        {!showVisualize && (
          <div className="flex items-center justify-between border-b border-slate-800/70 bg-[#090E1C] px-4 py-2 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 rounded-full ${
                  status === 'waiting_input'
                    ? 'bg-amber-400'
                    : status === 'running'
                      ? 'animate-pulse bg-sky-400'
                      : status === 'success'
                        ? 'bg-emerald-400'
                        : status === 'error'
                          ? 'bg-rose-400'
                          : 'bg-slate-500'
                }`}
              />
              <span
                className={`font-medium ${
                  status === 'waiting_input'
                    ? 'text-amber-300'
                    : status === 'running'
                      ? 'text-sky-300'
                      : status === 'success'
                        ? 'text-emerald-300'
                        : status === 'error'
                          ? 'text-rose-300'
                          : 'text-slate-400'
                }`}
              >
                {status === 'waiting_input'
                  ? 'Menunggu Input Pengguna (input()):'
                  : status === 'running'
                    ? statusDetail ||
                      (outputSegments.length === 0
                        ? 'Menjalankan program (menyiapkan Python 3.12...)'
                        : 'Menjalankan program...')
                    : status === 'success'
                      ? uiPreview
                        ? 'Eksekusi Berhasil (CPython 3.12):'
                        : 'Eksekusi selesai'
                      : status === 'error'
                        ? 'Program berhenti dengan error'
                        : 'Klik "Jalankan" untuk mengeksekusi kode'}
              </span>
            </div>

            <span className="font-mono text-[11px] tabular-nums text-slate-500">
              {elapsedMs > 0 ? `${elapsedMs} ms` : ''}
            </span>
          </div>
        )}

        {/* Main Body: Interactive Terminal Output OR Visualize */}
        {!showVisualize ? (
          <div
            style={{ touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}
            className="ide-scroll min-h-0 flex-1 overflow-y-auto overscroll-y-auto p-4 pb-44 lg:pb-6 font-mono text-[13.5px] leading-relaxed select-text"
          >
            {status === 'running' && outputSegments.length === 0 && !uiPreview && (
              <div className="flex items-center gap-2 text-xs text-sky-300/90">
                <span className="h-2 w-2 animate-ping rounded-full bg-sky-400" />
                <span>
                  {statusDetail || 'Menyiapkan runtime & mengeksekusi kode Python...'}
                </span>
              </div>
            )}

            {outputSegments.length > 0 && (
              <div className={uiPreview ? 'mb-4' : ''}>
                {outputSegments.map((seg) => (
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
              </div>
            )}

            {uiPreview && (
              <UiPreviewPanel
                payload={uiPreview}
                isUpdating={isUiUpdating}
                onStreamlitAction={handleStreamlitUiAction}
                onGradioAction={handleGradioUiAction}
              />
            )}

            {/* Inline Interactive input() Prompt Box matching Reference Image 2 */}
            {status === 'waiting_input' && pendingPrompt !== null && (
              <form
                onSubmit={handleSubmitInteractiveInput}
                className="mt-4 rounded-xl border border-sky-500/35 bg-[#0B1729] p-4 shadow-lg"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                  <label
                    htmlFor="interactive-python-input"
                    className="shrink-0 font-mono text-[13.5px] font-semibold text-amber-300 whitespace-pre-wrap"
                  >
                    {pendingPrompt || 'Input:'}
                  </label>
                  <input
                    ref={promptInputRef}
                    id="interactive-python-input"
                    type="text"
                    autoFocus
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="Ketik input lalu tekan Enter..."
                    className="h-10 w-full flex-1 rounded-lg border border-sky-400/75 bg-[#070C17] px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/25"
                  />
                </div>

                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCancelInteractive}
                    className="h-8 rounded-lg px-3 text-xs font-semibold text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-8 rounded-lg bg-[#0EA5E9] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0284C7]"
                  >
                    Kirim Input (Enter)
                  </button>
                </div>
              </form>
            )}

            <div ref={terminalEndRef} />
          </div>
        ) : (
          <div className="ide-scroll flex-1 space-y-4 overflow-auto p-4 select-text">
            {isDebugging && (
              <p className="font-mono text-xs text-slate-400">
                Menyiapkan eksekusi langkah demi langkah...
              </p>
            )}

            {!isDebugging && debugResult && (
              <>
                {(debugResult.compileError || debugResult.stderr) && (
                  <pre className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 font-mono text-xs text-rose-300 whitespace-pre-wrap">
                    {debugResult.compileError || debugResult.stderr}
                  </pre>
                )}

                {debugResult.steps.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0F172A] px-3.5 py-2.5">
                    <span className="font-mono text-xs font-semibold tabular-nums text-slate-200">
                      Langkah {debugStepIdx + 1} / {debugResult.steps.length}
                      {currentStep ? ` · Baris ${currentStep.line}` : ''}
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={debugStepIdx <= 0}
                        onClick={() => setDebugStepIdx((i) => Math.max(0, i - 1))}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-700 px-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mundur</span>
                      </button>
                      <button
                        type="button"
                        disabled={debugStepIdx >= debugResult.steps.length - 1}
                        onClick={() =>
                          setDebugStepIdx((i) => Math.min(debugResult.steps.length - 1, i + 1))
                        }
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-[#0EA5E9] px-2.5 text-xs font-semibold text-white hover:bg-[#0284C7] disabled:opacity-35"
                      >
                        <span>Maju</span>
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={debugStepIdx >= debugResult.steps.length - 1}
                        onClick={() => setDebugStepIdx(debugResult.steps.length - 1)}
                        title="Ke langkah terakhir"
                        className="inline-flex h-7 items-center justify-center rounded-md border border-slate-700 px-2 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-35"
                      >
                        <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}

                {currentStep && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold text-slate-400">
                        Variabel ({currentStep.funcName || 'global'})
                      </h3>
                      {currentStep.locals.length === 0 ? (
                        <p className="font-mono text-xs text-slate-500">
                          Belum ada variabel pada langkah ini.
                        </p>
                      ) : (
                        <div className="overflow-hidden rounded-xl border border-slate-800">
                          <table className="w-full text-left font-mono text-xs">
                            <thead className="bg-[#0F172A] text-slate-400">
                              <tr>
                                <th className="px-3 py-1.5 font-semibold">Nama</th>
                                <th className="px-3 py-1.5 font-semibold">Tipe</th>
                                <th className="px-3 py-1.5 font-semibold">Nilai</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/80">
                              {currentStep.locals.map((v) => {
                                const changed = prevVarMap.get(v.name) !== v.value;
                                return (
                                  <tr
                                    key={v.name}
                                    className={changed ? 'bg-sky-500/10' : 'bg-[#070B15]'}
                                  >
                                    <td className="px-3 py-1.5 font-semibold text-sky-300">
                                      {v.name}
                                    </td>
                                    <td className="px-3 py-1.5 text-slate-400">{v.type}</td>
                                    <td className="px-3 py-1.5 text-emerald-300">{v.value}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div>
                      <h3 className="mb-1.5 text-xs font-semibold text-slate-400">
                        Output Sampai Langkah Ini
                      </h3>
                      <pre className="min-h-[60px] rounded-xl border border-slate-800 bg-[#0B1120] p-3 font-mono text-xs text-slate-200 whitespace-pre-wrap">
                        {currentStep.stdout || '(belum ada output)'}
                      </pre>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Card Footer Bar */}
        <footer className="shrink-0 border-t border-slate-800/80 bg-[#0B1120] px-4 py-2.5 text-[11px] leading-snug">
          <p className="font-semibold text-slate-200">
            Kang Koding Online Compiler · CPython 3.12
          </p>
          <p className="mt-0.5 text-slate-400">
            Mendukung penuh: def, class, pandas, numpy, matplotlib, streamlit, gradio, math, random, dll.
          </p>
        </footer>
      </section>
      </div>

      {/* ==================== MODAL KIRIM JAWABAN KE GURU ==================== */}
      {!isAdminUser && showSubmitModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-answer-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0F172A] p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Send className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="submit-answer-title" className="text-base font-bold text-white">
                    Konfirmasi Kirim Jawaban
                  </h3>
                  <p className="text-xs text-slate-400">
                    {authSession?.nama ?? 'Siswa'}
                    {authSession?.kelas ? ` · ${authSession.kelas}` : ''}
                    {authSession?.nis ? ` (${authSession.nis})` : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {submitFeedback?.type !== 'success' && !hasSubmittedAnswer && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-amber-100">
                    Apakah Anda yakin untuk mengirim jawaban?
                  </p>
                  <p className="mt-0.5 text-amber-200/80">
                    Setiap siswa hanya dapat mengirim jawaban 1 kali. Periksa kembali kode dan hasil eksekusi Anda sebelum dikirim ke guru.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleConfirmSubmitAnswer} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="submit-answer-judul"
                  className="block text-xs font-semibold text-slate-300"
                >
                  Judul Tugas / Ulangan
                </label>
                <input
                  id="submit-answer-judul"
                  type="text"
                  required
                  disabled={hasSubmittedAnswer}
                  autoComplete="off"
                  maxLength={120}
                  value={submitTitle}
                  onChange={(e) => {
                    hasEditedSubmitTitleRef.current = true;
                    setSubmitTitle(e.target.value);
                  }}
                  placeholder="Contoh: Ulangan Harian Python"
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-700 bg-[#070B15] px-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 disabled:opacity-60"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Terisi otomatis sesuai judul tugas/ulangan dari admin.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800 bg-[#070B15] p-3 text-xs">
                <div>
                  <p className="text-slate-400">Status Eksekusi</p>
                  <p
                    className={`mt-0.5 font-semibold ${
                      status === 'error' || (analysis && !analysis.valid)
                        ? 'text-rose-400'
                        : status === 'success'
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                    }`}
                  >
                    {status === 'error' || (analysis && !analysis.valid)
                      ? 'Error'
                      : status === 'success'
                        ? 'Sukses'
                        : 'Belum Dijalankan'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-400">Jumlah Baris</p>
                  <p className="mt-0.5 font-mono font-semibold text-slate-200">
                    {code.split('\n').length} baris
                  </p>
                </div>
              </div>

              {submitFeedback && (
                <div
                  role="alert"
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    submitFeedback.type === 'success'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  {submitFeedback.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{submitFeedback.text}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="h-9 rounded-lg border border-slate-700 px-3.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                >
                  {submitFeedback?.type === 'success' || hasSubmittedAnswer ? 'Tutup' : 'Batal'}
                </button>
                {submitFeedback?.type !== 'success' && !hasSubmittedAnswer && (
                  <button
                    type="submit"
                    disabled={isSendingAnswer}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isSendingAnswer ? 'Mengirim...' : 'Ya, Kirim Jawaban'}</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
