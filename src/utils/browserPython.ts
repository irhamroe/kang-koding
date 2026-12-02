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

const WORKER_SOURCE = `
let pyodideReady = null;

async function ensurePyodide() {
  if (!pyodideReady) {
    importScripts('${PYODIDE_CDN}pyodide.js');
    pyodideReady = loadPyodide({ indexURL: '${PYODIDE_CDN}' });
  }
  return pyodideReady;
}

self.onmessage = async (e) => {
  const { id, mode, code, ctrlSab, dataSab, breakpoints } = e.data;
  const startedAt = Date.now();
  try {
    const pyodide = await ensurePyodide();
    const ctrl = ctrlSab ? new Int32Array(ctrlSab) : null;
    const dataBytes = dataSab ? new Uint8Array(dataSab) : null;

    if (mode === 'run') {
      pyodide.globals.set('__kk_emit_stdout', (s) => {
        self.postMessage({ id, type: 'stdout', text: String(s) });
      });
      pyodide.globals.set('__kk_emit_stderr', (s) => {
        self.postMessage({ id, type: 'stderr', text: String(s) });
      });
      pyodide.globals.set('__kk_wait_input', (prompt) => {
        if (!ctrl || !dataBytes) {
          throw new Error('Browser tidak mendukung SharedArrayBuffer untuk input interaktif.');
        }
        Atomics.store(ctrl, 0, 0);
        Atomics.store(ctrl, 1, 0);
        self.postMessage({ id, type: 'input', prompt: String(prompt ?? '') });
        Atomics.wait(ctrl, 0, 0);
        const state = Atomics.load(ctrl, 0);
        if (state === 2) {
          throw new Error('__KK_CANCELLED__');
        }
        const byteLen = Atomics.load(ctrl, 1);
        const slice = dataBytes.slice(0, byteLen);
        return new TextDecoder().decode(slice);
      });
      pyodide.globals.set('__kk_source', code);

      await pyodide.runPythonAsync(\`
import builtins, sys, traceback

class _KKStream:
    def __init__(self, fn):
        self.fn = fn
    def write(self, s):
        if s:
            self.fn(s)
    def flush(self):
        pass

sys.stdout = _KKStream(__kk_emit_stdout)
sys.stderr = _KKStream(__kk_emit_stderr)

def _kk_input(prompt=""):
    res = __kk_wait_input(str(prompt))
    return res

builtins.input = _kk_input

try:
    _compiled = compile(__kk_source, "main.py", "exec")
    exec(_compiled, {"__name__": "__main__", "__file__": "main.py", "__builtins__": builtins})
except Exception as _exc:
    if "__KK_CANCELLED__" in str(_exc):
        raise SystemExit(1)
    traceback.print_exc()
    raise SystemExit(1)
\`);

      self.postMessage({
        id,
        type: 'done',
        success: true,
        executionTimeMs: Date.now() - startedAt,
      });
    } else if (mode === 'debug') {
      pyodide.globals.set('__kk_source', code);
      pyodide.globals.set('__kk_bps', JSON.stringify(breakpoints || []));
      const jsonOut = await pyodide.runPythonAsync(\`
import io, json, sys, traceback

_bps = set(json.loads(__kk_bps))
_steps = []
_truncated = False
_stdout_buf = io.StringIO()
_stderr_buf = io.StringIO()
_MAX_STEPS = 350

def _fmt(val):
    try:
        r = repr(val)
        return r[:100] + "..." if len(r) > 100 else r
    except Exception:
        return "<objek>"

def _tracer(frame, event, arg):
    global _truncated
    if event != "line" or frame.f_code.co_filename != "main.py":
        return _tracer
    if len(_steps) >= _MAX_STEPS:
        _truncated = True
        return None
    locs = []
    for k, v in list(frame.f_locals.items())[:25]:
        if k.startswith("__") or callable(v) or type(v).__name__ == "module":
            continue
        locs.append({"name": k, "type": type(v).__name__, "value": _fmt(v)})
    _steps.append({
        "step": len(_steps) + 1,
        "line": frame.f_lineno,
        "funcName": "program utama" if frame.f_code.co_name == "<module>" else frame.f_code.co_name,
        "locals": locs,
        "stack": ["program utama"],
        "stdout": _stdout_buf.getvalue(),
        "hitBreakpoint": frame.f_lineno in _bps,
    })
    return _tracer

_old_out, _old_err = sys.stdout, sys.stderr
sys.stdout, sys.stderr = _stdout_buf, _stderr_buf
try:
    _compiled = compile(__kk_source, "main.py", "exec")
    sys.settrace(_tracer)
    exec(_compiled, {"__name__": "__main__", "__file__": "main.py"})
except Exception:
    traceback.print_exc()
finally:
    sys.settrace(None)
    sys.stdout, sys.stderr = _old_out, _old_err

json.dumps({
    "success": len(_stderr_buf.getvalue()) == 0,
    "steps": _steps,
    "stdout": _stdout_buf.getvalue(),
    "stderr": _stderr_buf.getvalue(),
    "truncated": _truncated,
})
\`);
      self.postMessage({
        id,
        type: 'debug_result',
        result: JSON.parse(String(jsonOut)),
        executionTimeMs: Date.now() - startedAt,
      });
    } else if (mode === 'analyze') {
      pyodide.globals.set('__kk_source', code);
      const jsonOut = await pyodide.runPythonAsync(\`
import ast, json
_diags = []
_metrics = {"totalLines": len(__kk_source.splitlines()), "nonEmptyLines": 0, "functions": 0, "loops": 0, "conditionals": 0}
try:
    ast.parse(__kk_source)
    _valid = True
except SyntaxError as e:
    _valid = False
    _diags.append({
        "line": e.lineno or 1,
        "column": e.offset or 1,
        "severity": "error",
        "message": f"SyntaxError: {e.msg}",
        "hint": "Periksa sintaks Python pada baris yang ditandai."
    })
json.dumps({"language": "python", "valid": _valid, "diagnostics": _diags, "metrics": _metrics})
\`);
      self.postMessage({
        id,
        type: 'analyze_result',
        result: JSON.parse(String(jsonOut)),
      });
    }
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    if (mode === 'run') {
      const isSysExit = msg.includes('SystemExit');
      self.postMessage({
        id,
        type: 'done',
        success: false,
        executionTimeMs: Date.now() - startedAt,
        stopped: !isSysExit && msg.includes('__KK_CANCELLED__'),
      });
      if (!isSysExit && !msg.includes('__KK_CANCELLED__')) {
        self.postMessage({ id, type: 'stderr', text: msg + '\\n' });
      }
    } else if (mode === 'debug') {
      self.postMessage({
        id,
        type: 'debug_result',
        result: { success: false, steps: [], stdout: '', stderr: msg },
        executionTimeMs: Date.now() - startedAt,
      });
    } else {
      self.postMessage({
        id,
        type: 'analyze_result',
        result: { language: 'python', valid: true, diagnostics: [] },
      });
    }
  }
};
`;

let sharedWorker: Worker | null = null;
let mainPyodidePromise: Promise<{
  globals: { set: (k: string, v: unknown) => void };
  runPythonAsync: (s: string) => Promise<unknown>;
}> | null = null;
let jobSeq = 1;

function getWorker(): Worker {
  if (!sharedWorker) {
    const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    sharedWorker = new Worker(url);
  }
  return sharedWorker;
}

function resetWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate();
    sharedWorker = null;
  }
}

export function startBrowserPythonInteractive(
  code: string,
  callbacks: InteractiveCallbacks,
): BrowserPythonController {
  const id = jobSeq++;
  const hasSab = typeof SharedArrayBuffer !== 'undefined';

  // Fallback for browsers without SharedArrayBuffer: replay-based async input via terminal UI (never uses window.prompt)
  if (!hasSab) {
    let cancelled = false;
    const collectedInputs: string[] = [];
    const totalStartAt = Date.now();

    const ensureMainPyodide = async () => {
      if (!mainPyodidePromise) {
        mainPyodidePromise = (async () => {
          if (!(window as unknown as { loadPyodide?: unknown }).loadPyodide) {
            await new Promise<void>((resolve, reject) => {
              const script = document.createElement('script');
              script.src = `${PYODIDE_CDN}pyodide.js`;
              script.onload = () => resolve();
              script.onerror = () => reject(new Error('Gagal memuat Pyodide runtime.'));
              document.head.appendChild(script);
            });
          }
          const win = window as unknown as {
            loadPyodide: (opts: { indexURL: string }) => Promise<{
              globals: { set: (k: string, v: unknown) => void };
              runPythonAsync: (s: string) => Promise<unknown>;
            }>;
          };
          return win.loadPyodide({ indexURL: PYODIDE_CDN });
        })();
      }
      return mainPyodidePromise;
    };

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
            callbacks.onStdout(s);
          }
        });
        pyodide.globals.set('__kk_err', (s: string) => {
          if (consumedCount >= targetInputs) {
            callbacks.onStderr(s);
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
      } catch {
        if (!waitingForInput) {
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

  const ctrlSab = new SharedArrayBuffer(8);
  const dataSab = new SharedArrayBuffer(16 * 1024);
  const ctrl = new Int32Array(ctrlSab);
  const dataBytes = new Uint8Array(dataSab);

  const worker = getWorker();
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
    if (msg.type === 'stdout' && msg.text) {
      callbacks.onStdout(msg.text);
    } else if (msg.type === 'stderr' && msg.text) {
      callbacks.onStderr(msg.text);
    } else if (msg.type === 'input') {
      callbacks.onInputRequest(msg.prompt ?? '');
    } else if (msg.type === 'done') {
      worker.removeEventListener('message', handleMessage);
      callbacks.onDone({
        success: Boolean(msg.success),
        executionTimeMs: msg.executionTimeMs ?? 0,
        stopped: msg.stopped,
      });
    }
  };

  worker.addEventListener('message', handleMessage);
  worker.postMessage({ id, mode: 'run', code, ctrlSab, dataSab });

  return {
    submitInput: (value: string) => {
      const encoded = new TextEncoder().encode(value);
      const len = Math.min(encoded.length, dataBytes.length);
      dataBytes.set(encoded.subarray(0, len), 0);
      Atomics.store(ctrl, 1, len);
      Atomics.store(ctrl, 0, 1);
      Atomics.notify(ctrl, 0);
    },
    stop: () => {
      worker.removeEventListener('message', handleMessage);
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
  const worker = getWorker();
  return new Promise((resolve) => {
    const handleMessage = (e: MessageEvent) => {
      const msg = e.data as {
        id: number;
        type: string;
        result?: Omit<DebugResult, 'executionTimeMs'>;
        executionTimeMs?: number;
      };
      if (msg.id !== id || msg.type !== 'debug_result') return;
      worker.removeEventListener('message', handleMessage);
      resolve({
        success: Boolean(msg.result?.success),
        steps: msg.result?.steps ?? [],
        stdout: msg.result?.stdout ?? '',
        stderr: msg.result?.stderr ?? '',
        truncated: msg.result?.truncated,
        executionTimeMs: msg.executionTimeMs ?? 0,
      });
    };
    worker.addEventListener('message', handleMessage);
    worker.postMessage({ id, mode: 'debug', code, breakpoints });
  });
}

export async function analyzeBrowserPython(code: string): Promise<AnalysisResult> {
  const id = jobSeq++;
  const worker = getWorker();
  return new Promise((resolve) => {
    const handleMessage = (e: MessageEvent) => {
      const msg = e.data as {
        id: number;
        type: string;
        result?: AnalysisResult;
      };
      if (msg.id !== id || msg.type !== 'analyze_result') return;
      worker.removeEventListener('message', handleMessage);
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
    worker.addEventListener('message', handleMessage);
    worker.postMessage({ id, mode: 'analyze', code });
  });
}
