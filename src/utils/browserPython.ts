import type { AnalysisResult, DebugResult } from '../types';

const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';

export interface BrowserPythonController {
  submitInput: (value: string) => void;
  stop: () => void;
}

interface InteractiveCallbacks {
  onStdout: (text: string) => void;
  onStderr: (text: string) => void;
  onInputRequest: (prompt: string) => void;
  onDone: (result: { success: boolean; executionTimeMs: number; stopped?: boolean }) => void;
}

interface PyodideInstance {
  globals: { set: (k: string, v: unknown) => void };
  runPythonAsync: (s: string) => Promise<unknown>;
}

let sharedWorker: Worker | null = null;
let mainPyodidePromise: Promise<PyodideInstance> | null = null;
let jobSeq = 1;

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker('/pyodide-worker.js');
  }
  return sharedWorker;
}

function resetWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

async function ensureMainPyodide(): Promise<PyodideInstance> {
  if (!mainPyodidePromise) {
    mainPyodidePromise = (async () => {
      try {
        if (!(window as unknown as { loadPyodide?: unknown }).loadPyodide) {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = `${PYODIDE_CDN}pyodide.js`;
            script.crossOrigin = 'anonymous';
            const timer = window.setTimeout(() => {
              reject(new Error('Waktu muat runtime Python (Pyodide) habis. Periksa koneksi internet Anda.'));
            }, 25_000);
            script.onload = () => {
              window.clearTimeout(timer);
              resolve();
            };
            script.onerror = () => {
              window.clearTimeout(timer);
              reject(
                new Error('Gagal mengunduh runtime Python (Pyodide) dari CDN. Periksa koneksi internet Anda.'),
              );
            };
            document.head.appendChild(script);
          });
        }
        const win = window as unknown as {
          loadPyodide: (opts: { indexURL: string }) => Promise<PyodideInstance>;
        };
        return await win.loadPyodide({ indexURL: PYODIDE_CDN });
      } catch (err) {
        mainPyodidePromise = null;
        throw err;
      }
    })();
  }
  return mainPyodidePromise;
}

function startMainThreadInteractive(
  code: string,
  callbacks: InteractiveCallbacks,
): BrowserPythonController {
  let cancelled = false;
  const collectedInputs: string[] = [];
  const totalStartAt = Date.now();

  const runPass = async () => {
    if (cancelled) return;
    let waitingForInput = false;
    try {
      const pyodide = await ensureMainPyodide();
      if (cancelled) return;

      let consumedCount = 0;
      const targetInputs = collectedInputs.length;

      pyodide.globals.set('__kk_out', (s: string) => {
        if (consumedCount >= targetInputs) {
          callbacks.onStdout(String(s));
        }
      });
      pyodide.globals.set('__kk_err', (s: string) => {
        if (consumedCount >= targetInputs) {
          callbacks.onStderr(String(s));
        }
      });
      pyodide.globals.set('__kk_next_input', (p: string) => {
        if (consumedCount < collectedInputs.length) {
          const val = collectedInputs[consumedCount];
          consumedCount += 1;
          return val;
        }
        waitingForInput = true;
        callbacks.onInputRequest(p || '');
        return '__KK_NEED_INPUT_SENTINEL__';
      });
      pyodide.globals.set('__kk_source', code);

      await pyodide.runPythonAsync(`
import builtins, sys, traceback

class _KKNeedInput(BaseException):
    pass

class _S:
    def __init__(self, f):
        self.f = f
    def write(self, s):
        if s:
            self.f(s)
    def flush(self):
        pass

def _kk_input_replay(p=""):
    res = __kk_next_input(str(p))
    if res == "__KK_NEED_INPUT_SENTINEL__":
        raise _KKNeedInput()
    return res

_old_out, _old_err = sys.stdout, sys.stderr
_old_input = builtins.input
sys.stdout = _S(__kk_out)
sys.stderr = _S(__kk_err)
builtins.input = _kk_input_replay
try:
    exec(compile(__kk_source, "main.py", "exec"), {"__name__": "__main__", "__file__": "main.py", "__builtins__": builtins})
except _KKNeedInput:
    pass
except Exception:
    traceback.print_exc()
    raise SystemExit(1)
finally:
    sys.stdout, sys.stderr = _old_out, _old_err
    builtins.input = _old_input
`);

      if (cancelled) {
        callbacks.onDone({
          success: false,
          executionTimeMs: Date.now() - totalStartAt,
          stopped: true,
        });
        return;
      }
      if (!waitingForInput) {
        callbacks.onDone({ success: true, executionTimeMs: Date.now() - totalStartAt });
      }
    } catch (err) {
      if (!waitingForInput) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg && !msg.includes('SystemExit')) {
          callbacks.onStderr(`${msg}\n`);
        }
        callbacks.onDone({
          success: false,
          executionTimeMs: Date.now() - totalStartAt,
          stopped: cancelled,
        });
      }
    }
  };

  void runPass();

  return {
    submitInput: (value: string) => {
      if (cancelled) return;
      collectedInputs.push(value);
      void runPass();
    },
    stop: () => {
      cancelled = true;
    },
  };
}

export function startBrowserPythonInteractive(
  code: string,
  callbacks: InteractiveCallbacks,
): BrowserPythonController {
  const hasSab = typeof SharedArrayBuffer !== 'undefined';
  if (!hasSab) {
    return startMainThreadInteractive(code, callbacks);
  }

  let worker: Worker;
  try {
    worker = getWorker();
  } catch {
    return startMainThreadInteractive(code, callbacks);
  }

  const id = jobSeq++;
  const ctrlSab = new SharedArrayBuffer(8);
  const dataSab = new SharedArrayBuffer(16 * 1024);
  const ctrl = new Int32Array(ctrlSab);
  const dataBytes = new Uint8Array(dataSab);

  let fallbackController: BrowserPythonController | null = null;
  let stopped = false;
  let workerResponded = false;
  const startupTimer = window.setTimeout(() => {
    if (!workerResponded && !stopped) {
      switchToMainThread();
    }
  }, 10_000);

  const switchToMainThread = () => {
    window.clearTimeout(startupTimer);
    worker.removeEventListener('message', handleMessage);
    worker.removeEventListener('error', handleError);
    resetWorker();
    if (!stopped && !fallbackController) {
      fallbackController = startMainThreadInteractive(code, callbacks);
    }
  };

  const handleMessage = (e: MessageEvent) => {
    const msg = e.data as {
      id: number;
      type: string;
      text?: string;
      prompt?: string;
      success?: boolean;
      executionTimeMs?: number;
      stopped?: boolean;
    };
    if (msg.id !== id) return;
    workerResponded = true;
    window.clearTimeout(startupTimer);
    if (msg.type === 'init_error') {
      switchToMainThread();
      return;
    }
    if (msg.type === 'stdout' && msg.text) {
      callbacks.onStdout(msg.text);
    } else if (msg.type === 'stderr' && msg.text) {
      callbacks.onStderr(msg.text);
    } else if (msg.type === 'input') {
      callbacks.onInputRequest(msg.prompt ?? '');
    } else if (msg.type === 'done') {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      callbacks.onDone({
        success: Boolean(msg.success),
        executionTimeMs: msg.executionTimeMs ?? 0,
        stopped: msg.stopped,
      });
    }
  };

  const handleError = () => {
    switchToMainThread();
  };

  worker.addEventListener('message', handleMessage);
  worker.addEventListener('error', handleError);
  worker.postMessage({ id, mode: 'run', code, ctrlSab, dataSab });

  return {
    submitInput: (value: string) => {
      if (fallbackController) {
        fallbackController.submitInput(value);
        return;
      }
      const encoded = new TextEncoder().encode(value);
      const len = Math.min(encoded.length, dataBytes.length);
      dataBytes.set(encoded.subarray(0, len), 0);
      Atomics.store(ctrl, 1, len);
      Atomics.store(ctrl, 0, 1);
      Atomics.notify(ctrl, 0);
    },
    stop: () => {
      stopped = true;
      window.clearTimeout(startupTimer);
      if (fallbackController) {
        fallbackController.stop();
        return;
      }
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      Atomics.store(ctrl, 0, 2);
      Atomics.notify(ctrl, 0);
      resetWorker();
    },
  };
}

export async function debugBrowserPython(
  code: string,
  breakpoints: number[],
): Promise<DebugResult> {
  const id = jobSeq++;
  let worker: Worker;
  try {
    worker = getWorker();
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
    const cleanup = () => {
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
      if (msg.id !== id || msg.type !== 'debug_result') return;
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
      cleanup();
      resetWorker();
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

export async function analyzeBrowserPython(code: string): Promise<AnalysisResult> {
  const id = jobSeq++;
  let worker: Worker;
  try {
    worker = getWorker();
  } catch {
    return {
      language: 'python',
      valid: true,
      diagnostics: [],
      metrics: {
        totalLines: code.split('\n').length,
        nonEmptyLines: 0,
        functions: 0,
        loops: 0,
        conditionals: 0,
      },
      analyzedAt: new Date().toISOString(),
    };
  }
  return new Promise((resolve) => {
    const cleanup = () => {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
    };
    const handleMessage = (e: MessageEvent) => {
      const msg = e.data as {
        id: number;
        type: string;
        result?: AnalysisResult;
      };
      if (msg.id !== id || msg.type !== 'analyze_result') return;
      cleanup();
      resolve({
        language: 'python',
        valid: msg.result?.valid ?? true,
        diagnostics: msg.result?.diagnostics ?? [],
        metrics: msg.result?.metrics ?? {
          totalLines: code.split('\n').length,
          nonEmptyLines: 0,
          functions: 0,
          loops: 0,
          conditionals: 0,
        },
        analyzedAt: new Date().toISOString(),
      });
    };
    const handleError = () => {
      cleanup();
      resetWorker();
      resolve({
        language: 'python',
        valid: true,
        diagnostics: [],
        metrics: {
          totalLines: code.split('\n').length,
          nonEmptyLines: 0,
          functions: 0,
          loops: 0,
          conditionals: 0,
        },
        analyzedAt: new Date().toISOString(),
      });
    };
    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);
    worker.postMessage({ id, mode: 'analyze', code });
  });
}
