/* eslint-disable no-undef */
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let pyodideReady = null;

async function ensurePyodide() {
  if (!pyodideReady) {
    pyodideReady = (async () => {
      try {
        importScripts(`${PYODIDE_CDN}pyodide.js`);
        return await loadPyodide({ indexURL: PYODIDE_CDN });
      } catch (err) {
        pyodideReady = null;
        throw err;
      }
    })();
  }
  return pyodideReady;
}

self.onmessage = async (e) => {
  const { id, mode, code, ctrlSab, dataSab, breakpoints } = e.data;
  const startedAt = Date.now();
  let pyodide = null;

  try {
    pyodide = await ensurePyodide();
  } catch (err) {
    const msg = err && err.message ? String(err.message) : String(err);
    if (mode === 'run') {
      self.postMessage({ id, type: 'init_error', text: msg });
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
    return;
  }

  try {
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

      await pyodide.runPythonAsync(`
import builtins, sys, traceback

class _KKStream:
    def __init__(self, fn):
        self.fn = fn
    def write(self, s):
        if s:
            self.fn(s)
    def flush(self):
        pass

_old_out, _old_err = sys.stdout, sys.stderr
_old_input = builtins.input
sys.stdout = _KKStream(__kk_emit_stdout)
sys.stderr = _KKStream(__kk_emit_stderr)

def _kk_input(prompt=""):
    return __kk_wait_input(str(prompt))

builtins.input = _kk_input

try:
    _compiled = compile(__kk_source, "main.py", "exec")
    exec(_compiled, {"__name__": "__main__", "__file__": "main.py", "__builtins__": builtins})
except Exception as _exc:
    if "__KK_CANCELLED__" in str(_exc):
        raise SystemExit(1)
    traceback.print_exc()
    raise SystemExit(1)
finally:
    sys.stdout, sys.stderr = _old_out, _old_err
    builtins.input = _old_input
`);

      self.postMessage({
        id,
        type: 'done',
        success: true,
        executionTimeMs: Date.now() - startedAt,
      });
    } else if (mode === 'debug') {
      pyodide.globals.set('__kk_source', code);
      pyodide.globals.set('__kk_bps', JSON.stringify(breakpoints || []));
      const jsonOut = await pyodide.runPythonAsync(`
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
`);
      self.postMessage({
        id,
        type: 'debug_result',
        result: JSON.parse(String(jsonOut)),
        executionTimeMs: Date.now() - startedAt,
      });
    } else if (mode === 'analyze') {
      pyodide.globals.set('__kk_source', code);
      const jsonOut = await pyodide.runPythonAsync(`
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
`);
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
      const isCancelled = !isSysExit && msg.includes('__KK_CANCELLED__');
      if (!isSysExit && !isCancelled) {
        self.postMessage({ id, type: 'stderr', text: `${msg}\n` });
      }
      self.postMessage({
        id,
        type: 'done',
        success: false,
        executionTimeMs: Date.now() - startedAt,
        stopped: isCancelled,
      });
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
