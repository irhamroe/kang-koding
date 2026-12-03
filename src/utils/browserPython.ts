import skulptStdlibUrl from 'skulpt/dist/skulpt-stdlib.js?url';
import skulptUrl from 'skulpt/dist/skulpt.min.js?url';
import type { AnalysisResult, DebugResult, DiagnosticItem, UiPreviewPayload } from '../types';

export interface BrowserPythonController {
  submitInput: (value: string) => void;
  stop: () => void;
}

export interface BrowserUiOptions {
  uiSessionKey?: string;
  widgetValues?: Record<string, unknown>;
  clickedButton?: string | null;
  resetUiSession?: boolean;
  gradioAction?: { handlerId: string; args: unknown[] } | null;
}

interface InteractiveCallbacks {
  onStdout: (text: string) => void;
  onStderr: (text: string) => void;
  onInputRequest: (prompt: string) => void;
  onUiRender?: (payload: UiPreviewPayload) => void;
  onStatus?: (message: string) => void;
  onDone: (result: { success: boolean; executionTimeMs: number; stopped?: boolean }) => void;
}

interface SkErrorLike {
  toString: () => string;
  args?: { v?: Array<{ v?: string }> };
  traceback?: Array<{ lineno?: number; colno?: number }>;
}

interface SkGlobal {
  python3: Record<string, unknown>;
  builtinFiles?: { files?: Record<string, string> };
  configure: (opts: Record<string, unknown>) => void;
  parse: (filename: string, code: string) => unknown;
  importMainWithBody: (name: string, dumpJS: boolean, body: string, canSuspend: boolean) => unknown;
  misceval: {
    asyncToPromise: (
      suspendablefn: () => unknown,
      suspHandlers?: Record<string, (susp: unknown) => unknown>,
    ) => Promise<unknown>;
  };
}

let skulptLoadPromise: Promise<SkGlobal> | null = null;
let sharedPyodideWorker: Worker | null = null;
let jobSeq = 1;

function loadScriptSequential(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-kk-src="${src}"]`);
    if (existing?.dataset.kkLoaded === 'true') {
      resolve();
      return;
    }
    if (existing) {
      existing.remove();
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.kkSrc = src;
    script.onload = () => {
      script.dataset.kkLoaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Gagal memuat modul runtime Python (${src}).`));
    document.head.appendChild(script);
  });
}

async function ensureSkulpt(): Promise<SkGlobal> {
  const win = window as unknown as { Sk?: SkGlobal };
  if (win.Sk && win.Sk.builtinFiles?.files) {
    return win.Sk;
  }
  if (!skulptLoadPromise) {
    skulptLoadPromise = (async () => {
      try {
        await loadScriptSequential(skulptUrl);
        await loadScriptSequential(skulptStdlibUrl);
        if (!win.Sk) {
          throw new Error('Runtime Python (Skulpt) gagal diinisialisasi di browser.');
        }
        return win.Sk;
      } catch (err) {
        skulptLoadPromise = null;
        throw err;
      }
    })();
  }
  return skulptLoadPromise;
}

function readSkulptFile(Sk: SkGlobal, filename: string): string {
  const files = Sk.builtinFiles?.files;
  if (!files || files[filename] === undefined) {
    throw new Error(`Modul standar Python tidak ditemukan: '${filename}'`);
  }
  return files[filename];
}

const SKULPT_SAFE_MODULES = new Set([
  'math',
  'random',
  'time',
  'turtle',
  'string',
  're',
  'operator',
  'functools',
  'copy',
  'bisect',
  'heapq',
  'abc',
]);

function requiresPyodideRuntime(code: string): boolean {
  const importRegex = /^\s*(?:import|from)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gm;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(code)) !== null) {
    const topMod = match[1];
    if (!SKULPT_SAFE_MODULES.has(topMod)) {
      return true;
    }
  }
  return false;
}

function startPyodideInteractive(
  code: string,
  callbacks: InteractiveCallbacks,
  uiOptions?: BrowserUiOptions,
): BrowserPythonController {
  const id = jobSeq++;
  let cancelled = false;
  let worker: Worker;

  try {
    worker = getPyodideWorker();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat runtime Python (Pyodide).';
    queueMicrotask(() => {
      callbacks.onStderr(`${msg}\n`);
      callbacks.onDone({ success: false, executionTimeMs: 0 });
    });
    return { submitInput: () => {}, stop: () => {} };
  }

  const hasSab = typeof SharedArrayBuffer !== 'undefined';
  const ctrlSab = hasSab ? new SharedArrayBuffer(8) : null;
  const dataSab = hasSab ? new SharedArrayBuffer(4096) : null;
  const ctrl = ctrlSab ? new Int32Array(ctrlSab) : null;
  const dataBytes = dataSab ? new Uint8Array(dataSab) : null;

  const cleanup = () => {
    worker.removeEventListener('message', handleMessage);
    worker.removeEventListener('error', handleError);
  };

  const handleMessage = (e: MessageEvent) => {
    const msg = e.data as {
      id: number;
      type: string;
      text?: string;
      prompt?: string;
      payload?: UiPreviewPayload;
      success?: boolean;
      executionTimeMs?: number;
      stopped?: boolean;
    };
    if (msg.id !== id) return;

    if (msg.type === 'status' && msg.text) {
      callbacks.onStatus?.(msg.text);
    } else if (msg.type === 'stdout' && msg.text) {
      callbacks.onStdout(msg.text);
    } else if (msg.type === 'stderr' && msg.text) {
      callbacks.onStderr(msg.text);
    } else if (msg.type === 'ui' && msg.payload) {
      callbacks.onUiRender?.(msg.payload);
    } else if (msg.type === 'input') {
      callbacks.onInputRequest(msg.prompt ?? '');
    } else if (msg.type === 'init_error') {
      cleanup();
      callbacks.onStderr(
        `${msg.text || 'Gagal menginisialisasi runtime Pyodide.'}\n`,
      );
      callbacks.onDone({ success: false, executionTimeMs: 0 });
    } else if (msg.type === 'done') {
      cleanup();
      callbacks.onDone({
        success: Boolean(msg.success),
        executionTimeMs: msg.executionTimeMs ?? 0,
        stopped: Boolean(msg.stopped),
      });
    }
  };

  const handleError = () => {
    cleanup();
    if (sharedPyodideWorker) {
      sharedPyodideWorker.terminate();
      sharedPyodideWorker = null;
    }
    callbacks.onStderr('Runtime Python (Pyodide) mengalami kesalahan tak terduga.\n');
    callbacks.onDone({ success: false, executionTimeMs: 0 });
  };

  worker.addEventListener('message', handleMessage);
  worker.addEventListener('error', handleError);
  worker.postMessage({
    id,
    mode: 'run',
    code,
    ctrlSab,
    dataSab,
    uiSessionKey: uiOptions?.uiSessionKey ?? 'default',
    widgetValues: uiOptions?.widgetValues ?? {},
    clickedButton: uiOptions?.clickedButton ?? null,
    resetUiSession: uiOptions?.resetUiSession ?? true,
    gradioAction: uiOptions?.gradioAction ?? null,
  });

  return {
    submitInput: (value: string) => {
      if (!ctrl || !dataBytes || cancelled) return;
      const encoded = new TextEncoder().encode(value);
      const len = Math.min(encoded.length, dataBytes.length);
      dataBytes.set(encoded.subarray(0, len), 0);
      Atomics.store(ctrl, 1, len);
      Atomics.store(ctrl, 0, 1);
      Atomics.notify(ctrl, 0, 1);
    },
    stop: () => {
      if (cancelled) return;
      cancelled = true;
      if (ctrl) {
        Atomics.store(ctrl, 0, 2);
        Atomics.notify(ctrl, 0, 1);
      }
      cleanup();
      if (sharedPyodideWorker) {
        sharedPyodideWorker.terminate();
        sharedPyodideWorker = null;
      }
      callbacks.onDone({ success: false, executionTimeMs: 0, stopped: true });
    },
  };
}

export function startBrowserPythonInteractive(
  code: string,
  callbacks: InteractiveCallbacks,
  uiOptions?: BrowserUiOptions,
): BrowserPythonController {
  if (requiresPyodideRuntime(code)) {
    return startPyodideInteractive(code, callbacks, uiOptions);
  }

  let cancelled = false;
  let pendingResolve: ((val: string) => void) | null = null;
  let pendingReject: ((err: Error) => void) | null = null;
  const startedAt = Date.now();

  (async () => {
    try {
      const Sk = await ensureSkulpt();
      if (cancelled) {
        callbacks.onDone({
          success: false,
          executionTimeMs: Date.now() - startedAt,
          stopped: true,
        });
        return;
      }

      Sk.configure({
        output: (text: string) => {
          if (!cancelled && text) {
            callbacks.onStdout(String(text));
          }
        },
        __future__: Sk.python3,
        yieldLimit: 50,
        killableWhile: true,
        killableFor: true,
        inputfunTakesPrompt: true,
        inputfun: (promptText: string) => {
          if (cancelled) {
            return Promise.reject(new Error('__KK_STOPPED__'));
          }
          callbacks.onInputRequest(String(promptText ?? ''));
          return new Promise<string>((resolve, reject) => {
            pendingResolve = resolve;
            pendingReject = reject;
          });
        },
        read: (x: string) => readSkulptFile(Sk, x),
      });

      await Sk.misceval.asyncToPromise(
        () => Sk.importMainWithBody('<stdin>', false, code, true),
        {
          '*': () => {
            if (cancelled) {
              throw new Error('__KK_STOPPED__');
            }
          },
        },
      );

      if (cancelled) {
        callbacks.onDone({
          success: false,
          executionTimeMs: Date.now() - startedAt,
          stopped: true,
        });
        return;
      }

      callbacks.onDone({
        success: true,
        executionTimeMs: Date.now() - startedAt,
      });
    } catch (err) {
      const rawMsg =
        err && typeof (err as SkErrorLike).toString === 'function'
          ? (err as SkErrorLike).toString()
          : String(err);
      const isStopped = cancelled || rawMsg.includes('__KK_STOPPED__');
      if (!isStopped) {
        callbacks.onStderr(`${rawMsg}\n`);
      }
      callbacks.onDone({
        success: false,
        executionTimeMs: Date.now() - startedAt,
        stopped: isStopped,
      });
    }
  })();

  return {
    submitInput: (value: string) => {
      if (pendingResolve) {
        const resolve = pendingResolve;
        pendingResolve = null;
        pendingReject = null;
        resolve(value);
      }
    },
    stop: () => {
      cancelled = true;
      if (pendingReject) {
        const reject = pendingReject;
        pendingResolve = null;
        pendingReject = null;
        reject(new Error('__KK_STOPPED__'));
      }
    },
  };
}

export async function analyzeBrowserPython(code: string): Promise<AnalysisResult> {
  const lines = code.split('\n');
  const diagnostics: DiagnosticItem[] = [];
  let valid = true;

  if (code.trim()) {
    try {
      const Sk = await ensureSkulpt();
      Sk.configure({
        output: () => {},
        __future__: Sk.python3,
        read: (x: string) => readSkulptFile(Sk, x),
      });
      Sk.parse('<stdin>', code);
    } catch (err) {
      valid = false;
      const skErr = err as SkErrorLike;
      const tb = Array.isArray(skErr.traceback) ? skErr.traceback[0] : undefined;
      diagnostics.push({
        line: tb?.lineno && tb.lineno > 0 ? tb.lineno : 1,
        column: tb?.colno !== undefined ? tb.colno + 1 : 1,
        severity: 'error',
        message: typeof skErr.toString === 'function' ? skErr.toString() : String(err),
        hint: 'Periksa sintaks Python pada baris yang ditandai.',
      });
    }
  }

  return {
    language: 'python',
    valid,
    diagnostics,
    metrics: {
      totalLines: lines.length,
      nonEmptyLines: lines.filter((l) => l.trim().length > 0).length,
      functions: lines.filter((l) => /^\s*def\s+/.test(l)).length,
      loops: lines.filter((l) => /^\s*(for|while)\b/.test(l)).length,
      conditionals: lines.filter((l) => /^\s*(if|elif)\b/.test(l)).length,
    },
    analyzedAt: new Date().toISOString(),
  };
}

function getPyodideWorker(): Worker {
  if (!sharedPyodideWorker) {
    sharedPyodideWorker = new Worker('/pyodide-worker.js?v=5');
  }
  return sharedPyodideWorker;
}

export async function debugBrowserPython(
  code: string,
  breakpoints: number[],
): Promise<DebugResult> {
  const id = jobSeq++;
  let worker: Worker;
  try {
    worker = getPyodideWorker();
  } catch (err) {
    return {
      success: false,
      steps: [],
      stdout: '',
      stderr: err instanceof Error ? err.message : 'Gagal memulai worker debugger.',
      executionTimeMs: 0,
    };
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      if (sharedPyodideWorker) {
        sharedPyodideWorker.terminate();
        sharedPyodideWorker = null;
      }
      resolve({
        success: false,
        steps: [],
        stdout: '',
        stderr: 'Mode Visualize membutuhkan waktu muat terlalu lama atau runtime CDN tidak terjangkau.',
        executionTimeMs: 0,
      });
    }, 20_000);

    const cleanup = () => {
      window.clearTimeout(timer);
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
    };
    const handleMessage = (e: MessageEvent) => {
      const msg = e.data as {
        id: number;
        type: string;
        result?: Omit<DebugResult, 'executionTimeMs'>;
        executionTimeMs?: number;
      };
      if (msg.id !== id || msg.type !== 'debug_result' || settled) return;
      settled = true;
      cleanup();
      resolve({
        success: Boolean(msg.result?.success),
        steps: msg.result?.steps ?? [],
        stdout: msg.result?.stdout ?? '',
        stderr: msg.result?.stderr ?? '',
        truncated: msg.result?.truncated,
        executionTimeMs: msg.executionTimeMs ?? 0,
      });
    };
    const handleError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (sharedPyodideWorker) {
        sharedPyodideWorker.terminate();
        sharedPyodideWorker = null;
      }
      resolve({
        success: false,
        steps: [],
        stdout: '',
        stderr: 'Gagal memuat debugger Python di browser.',
        executionTimeMs: 0,
      });
    };
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);
    worker.postMessage({ id, mode: 'debug', code, breakpoints });
  });
}
