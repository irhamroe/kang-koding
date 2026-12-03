/* eslint-disable no-undef */
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let pyodideReady = null;
let bridgeInstalled = false;
const installedMicropipPackages = new Set();

const PYODIDE_BUILTINS_PACKAGES = new Set([
  'numpy',
  'pandas',
  'matplotlib',
  'scipy',
  'scikit-learn',
  'sklearn',
  'sympy',
  'pillow',
  'PIL',
  'beautifulsoup4',
  'bs4',
  'requests',
  'openpyxl',
  'statsmodels',
  'networkx',
  'sqlite3',
  'lxml',
  'pytz',
  'dateutil',
  'packaging',
  'yaml',
  'pyyaml',
  'jinja2',
  'certifi',
  'urllib3',
  'httpx',
  'pydantic',
]);

const PYODIDE_PKG_ALIAS = {
  sklearn: 'scikit-learn',
  PIL: 'pillow',
  bs4: 'beautifulsoup4',
  yaml: 'pyyaml',
  dateutil: 'python-dateutil',
};

async function ensurePyodide() {
  if (!pyodideReady) {
    pyodideReady = (async () => {
      try {
        importScripts(`${PYODIDE_CDN}pyodide.js`);
        const pyodide = await loadPyodide({ indexURL: PYODIDE_CDN });
        if (!bridgeInstalled) {
          const bridgeResp = await fetch('/kk_ui_bridge.py?v=1');
          if (!bridgeResp.ok) {
            throw new Error('Gagal memuat modul UI bridge Python.');
          }
          const bridgeSource = await bridgeResp.text();
          pyodide.FS.writeFile('kk_ui_bridge.py', bridgeSource);
          await pyodide.runPythonAsync(`
import os, sys, warnings
os.environ["MPLBACKEND"] = "Agg"
warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")
if "." not in sys.path:
    sys.path.insert(0, ".")
`);
          bridgeInstalled = true;
        }
        return pyodide;
      } catch (err) {
        pyodideReady = null;
        bridgeInstalled = false;
        throw err;
      }
    })();
  }
  return pyodideReady;
}

async function ensurePackagesForCode(pyodide, id, code) {
  pyodide.globals.set('__kk_scan_src', code);
  const importsJson = await pyodide.runPythonAsync(`
import ast, json, sys
_mods = []
try:
    _tree = ast.parse(__kk_scan_src)
    for _node in ast.walk(_tree):
        if isinstance(_node, ast.Import):
            for _alias in _node.names:
                _mods.append(_alias.name.split(".")[0])
        elif isinstance(_node, ast.ImportFrom) and _node.module:
            _mods.append(_node.module.split(".")[0])
except SyntaxError:
    pass
_stdlib = getattr(sys, "stdlib_module_names", set())
_out = []
for _m in _mods:
    if _m not in _stdlib and _m not in ("streamlit", "gradio", "kk_ui_bridge") and _m not in _out:
        _out.append(_m)
json.dumps(_out)
`);
  const requested = JSON.parse(String(importsJson));
  if (!Array.isArray(requested) || requested.length === 0) return;

  const builtinToLoad = [];
  const micropipToLoad = [];

  for (const rawMod of requested) {
    const pkgName = PYODIDE_PKG_ALIAS[rawMod] || rawMod;
    if (PYODIDE_BUILTINS_PACKAGES.has(rawMod) || PYODIDE_BUILTINS_PACKAGES.has(pkgName)) {
      if (!pyodide.loadedPackages?.[pkgName]) {
        builtinToLoad.push(pkgName);
      }
    } else if (!installedMicropipPackages.has(pkgName)) {
      micropipToLoad.push(pkgName);
    }
  }

  if (builtinToLoad.length > 0 || micropipToLoad.length > 0) {
    const allNames = [...builtinToLoad, ...micropipToLoad];
    self.postMessage({
      id,
      type: 'status',
      text: `Memuat library Python (${allNames.join(', ')})...`,
    });
  }

  if (builtinToLoad.length > 0) {
    await pyodide.loadPackage(builtinToLoad);
  }

  if (micropipToLoad.length > 0) {
    if (!pyodide.loadedPackages?.micropip) {
      await pyodide.loadPackage(['micropip']);
    }
    const micropip = pyodide.pyimport('micropip');
    for (const pkg of micropipToLoad) {
      try {
        await micropip.install(pkg);
        installedMicropipPackages.add(pkg);
      } catch {
        // Ignore if module is local or unavailable on PyPI WASM; Python's import will report clearly
      }
    }
  }
}

self.onmessage = async (e) => {
  const {
    id,
    mode,
    code,
    ctrlSab,
    dataSab,
    breakpoints,
    uiSessionKey = 'default',
    widgetValues = {},
    clickedButton = null,
    resetUiSession = true,
    gradioAction = null,
  } = e.data;
  const startedAt = Date.now();
  let pyodide = null;

  try {
    if (mode === 'run') {
      self.postMessage({ id, type: 'status', text: 'Menyiapkan runtime CPython 3.12...' });
    }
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
      await ensurePackagesForCode(pyodide, id, code);
      self.postMessage({ id, type: 'status', text: 'Menjalankan program...' });

      pyodide.globals.set('__kk_emit_stdout', (s) => {
        self.postMessage({ id, type: 'stdout', text: String(s) });
      });
      pyodide.globals.set('__kk_emit_stderr', (s) => {
        self.postMessage({ id, type: 'stderr', text: String(s) });
      });
      pyodide.globals.set('__kk_emit_ui', (jsonStr) => {
        try {
          const payload = JSON.parse(String(jsonStr));
          self.postMessage({ id, type: 'ui', payload });
        } catch {
          // Ignore malformed UI payload
        }
      });
      pyodide.globals.set('__kk_wait_input', (prompt) => {
        if (!ctrl || !dataBytes) {
          throw new Error('Browser tidak mendukung SharedArrayBuffer untuk input() interaktif.');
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
      pyodide.globals.set(
        '__kk_ui_opts_json',
        JSON.stringify({
          sessionKey: uiSessionKey,
          widgetValues,
          clickedButton,
          resetSession: resetUiSession,
          gradioAction,
        }),
      );

      await pyodide.runPythonAsync(`
import builtins, json, sys, traceback, warnings
import kk_ui_bridge

warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")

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

_ui_opts = json.loads(__kk_ui_opts_json)

try:
    if _ui_opts.get("gradioAction"):
        _ga = _ui_opts["gradioAction"]
        kk_ui_bridge.invoke_gradio_handler(_ga.get("handlerId"), _ga.get("args", []))

    _compiled = compile(__kk_source, "main.py", "exec")
    _max_reruns = 3
    _clicked = _ui_opts.get("clickedButton")
    _reset = bool(_ui_opts.get("resetSession", True))

    for _attempt in range(_max_reruns):
        _finalize_ui = kk_ui_bridge.install_ui_bridges(
            session_key=_ui_opts.get("sessionKey", "default"),
            widget_values=_ui_opts.get("widgetValues") or {},
            clicked_button=_clicked,
            reset_session=_reset,
        )
        try:
            exec(_compiled, {"__name__": "__main__", "__file__": "main.py", "__builtins__": builtins})
            _ui_payload = _finalize_ui()
            if _ui_payload is not None:
                __kk_emit_ui(json.dumps(_ui_payload, ensure_ascii=False))
            break
        except kk_ui_bridge._KKRerunSignal:
            _clicked = None
            _reset = False
            continue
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
      await ensurePackagesForCode(pyodide, id, code);
      pyodide.globals.set('__kk_source', code);
      pyodide.globals.set('__kk_bps', JSON.stringify(breakpoints || []));
      const jsonOut = await pyodide.runPythonAsync(`
import io, json, sys, traceback, warnings
import kk_ui_bridge

warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")

_bps = set(json.loads(__kk_bps))
_steps = []
_truncated = False
_stdout_buf = io.StringIO()
_stderr_buf = io.StringIO()
_MAX_STEPS = 350

kk_ui_bridge.install_ui_bridges(session_key="debug", reset_session=True)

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
