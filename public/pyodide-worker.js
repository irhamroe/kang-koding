/* eslint-disable no-undef */
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
let pyodideReady = null;
let shimsInstalled = false;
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

const SHIM_FILES = {
  'streamlit.py': `
import sys

class _SessionState(dict):
    def __getattr__(self, key):
        try:
            return self[key]
        except KeyError:
            raise AttributeError(key)
    def __setattr__(self, key, value):
        self[key] = value

session_state = _SessionState()

class _CtxProxy:
    def __init__(self, prefix=""):
        self._prefix = prefix
    def __enter__(self):
        return self
    def __exit__(self, exc_type, exc, tb):
        return False
    def __getattr__(self, name):
        target = globals().get(name)
        if callable(target):
            return target
        return lambda *a, **kw: None

sidebar = _CtxProxy("[Sidebar]")

def _fmt_val(v):
    if hasattr(v, "to_string"):
        try:
            return v.to_string()
        except Exception:
            pass
    return str(v)

def title(body, *args, **kwargs):
    print(f"\\n=== {body} ===")

def header(body, *args, **kwargs):
    print(f"\\n## {body}")

def subheader(body, *args, **kwargs):
    print(f"\\n### {body}")

def caption(body, *args, **kwargs):
    print(f"({body})")

def text(body, *args, **kwargs):
    print(body)

def markdown(body, *args, **kwargs):
    print(body)

def code(body, language=None, **kwargs):
    print(f"--- code ({language or 'text'}) ---\\n{body}\\n---")

def write(*args, **kwargs):
    print(" ".join(_fmt_val(a) for a in args))

def json(body, *args, **kwargs):
    import json as _json
    try:
        print(_json.dumps(body, indent=2, ensure_ascii=False, default=str))
    except Exception:
        print(body)

def dataframe(data=None, *args, **kwargs):
    print(_fmt_val(data))

def table(data=None, *args, **kwargs):
    print(_fmt_val(data))

def metric(label, value, delta=None, *args, **kwargs):
    d = f" ({delta})" if delta is not None else ""
    print(f"[Metric] {label}: {value}{d}")

def success(body, *args, **kwargs):
    print(f"[SUCCESS] {body}")

def info(body, *args, **kwargs):
    print(f"[INFO] {body}")

def warning(body, *args, **kwargs):
    print(f"[WARNING] {body}")

def error(body, *args, **kwargs):
    print(f"[ERROR] {body}")

def divider():
    print("-" * 40)

def text_input(label, value="", *args, **kwargs):
    print(f"[Input] {label} -> {repr(value)}")
    return value

def text_area(label, value="", *args, **kwargs):
    print(f"[TextArea] {label} -> {repr(value)}")
    return value

def number_input(label, min_value=None, max_value=None, value=0, *args, **kwargs):
    val = value if value is not None else (min_value if min_value is not None else 0)
    print(f"[NumberInput] {label} -> {val}")
    return val

def slider(label, min_value=0, max_value=100, value=None, *args, **kwargs):
    val = value if value is not None else min_value
    print(f"[Slider] {label} -> {val}")
    return val

def selectbox(label, options=(), index=0, *args, **kwargs):
    opts = list(options)
    val = opts[index] if 0 <= index < len(opts) else (opts[0] if opts else None)
    print(f"[Selectbox] {label} -> {val}")
    return val

def multiselect(label, options=(), default=None, *args, **kwargs):
    val = list(default) if default is not None else []
    print(f"[Multiselect] {label} -> {val}")
    return val

def radio(label, options=(), index=0, *args, **kwargs):
    opts = list(options)
    val = opts[index] if 0 <= index < len(opts) else (opts[0] if opts else None)
    print(f"[Radio] {label} -> {val}")
    return val

def checkbox(label, value=False, *args, **kwargs):
    print(f"[Checkbox] {label} -> {value}")
    return bool(value)

def button(label, *args, **kwargs):
    print(f"[Button] {label}")
    return False

def form_submit_button(label="Submit", *args, **kwargs):
    print(f"[SubmitButton] {label}")
    return False

def columns(spec, *args, **kwargs):
    count = spec if isinstance(spec, int) else len(spec)
    return [_CtxProxy(f"[Col {i+1}]") for i in range(max(1, count))]

def tabs(tab_names, *args, **kwargs):
    return [_CtxProxy(f"[Tab {name}]") for name in tab_names]

def expander(label, *args, **kwargs):
    print(f"\\n[Expander: {label}]")
    return _CtxProxy()

def form(key, *args, **kwargs):
    return _CtxProxy()

def container(*args, **kwargs):
    return _CtxProxy()

def spinner(text="Loading...", *args, **kwargs):
    return _CtxProxy()

def pyplot(fig=None, *args, **kwargs):
    print("[Chart] Matplotlib figure dirender (mode terminal).")

def line_chart(data=None, *args, **kwargs):
    print("[Chart] Line chart:", _fmt_val(data))

def bar_chart(data=None, *args, **kwargs):
    print("[Chart] Bar chart:", _fmt_val(data))

def set_page_config(*args, **kwargs):
    pass

def cache_data(func=None, **kwargs):
    if func is None:
        return lambda f: f
    return func

def cache_resource(func=None, **kwargs):
    if func is None:
        return lambda f: f
    return func

def stop():
    raise SystemExit(0)

def rerun():
    pass
`,
  'gradio.py': `
class _Component:
    def __init__(self, kind, *args, **kwargs):
        self.kind = kind
        self.label = kwargs.get("label") or (args[0] if args and isinstance(args[0], str) else kind)
        self.value = kwargs.get("value")
    def click(self, *args, **kwargs):
        return self
    def change(self, *args, **kwargs):
        return self
    def submit(self, *args, **kwargs):
        return self
    def __enter__(self):
        return self
    def __exit__(self, exc_type, exc, tb):
        return False

class Blocks(_Component):
    def __init__(self, title="Gradio App", *args, **kwargs):
        super().__init__("Blocks", *args, **kwargs)
        self.title = title
    def launch(self, *args, **kwargs):
        print(f"[Gradio] Blocks '{self.title}' siap (simulasi terminal browser).")
        return self

class Interface:
    def __init__(self, fn=None, inputs=None, outputs=None, title=None, description=None, **kwargs):
        self.fn = fn
        self.inputs = inputs
        self.outputs = outputs
        self.title = title or "Gradio Interface"
        self.description = description
    def launch(self, *args, **kwargs):
        print(f"[Gradio] Interface '{self.title}' siap (simulasi terminal browser).")
        if self.description:
            print(f"  Deskripsi: {self.description}")
        return self

def Row(*args, **kwargs): return _Component("Row", *args, **kwargs)
def Column(*args, **kwargs): return _Component("Column", *args, **kwargs)
def Tab(*args, **kwargs): return _Component("Tab", *args, **kwargs)
def Group(*args, **kwargs): return _Component("Group", *args, **kwargs)
def Textbox(*args, **kwargs): return _Component("Textbox", *args, **kwargs)
def Number(*args, **kwargs): return _Component("Number", *args, **kwargs)
def Slider(*args, **kwargs): return _Component("Slider", *args, **kwargs)
def Dropdown(*args, **kwargs): return _Component("Dropdown", *args, **kwargs)
def Checkbox(*args, **kwargs): return _Component("Checkbox", *args, **kwargs)
def Radio(*args, **kwargs): return _Component("Radio", *args, **kwargs)
def Dataframe(*args, **kwargs): return _Component("Dataframe", *args, **kwargs)
def Markdown(value="", *args, **kwargs):
    if value:
        print(value)
    return _Component("Markdown", value, *args, **kwargs)
def Button(*args, **kwargs): return _Component("Button", *args, **kwargs)
def Image(*args, **kwargs): return _Component("Image", *args, **kwargs)
def Plot(*args, **kwargs): return _Component("Plot", *args, **kwargs)
def JSON(*args, **kwargs): return _Component("JSON", *args, **kwargs)
def Label(*args, **kwargs): return _Component("Label", *args, **kwargs)

__version__ = "4.0.0-browser"
`,
};

async function ensurePyodide() {
  if (!pyodideReady) {
    pyodideReady = (async () => {
      try {
        importScripts(`${PYODIDE_CDN}pyodide.js`);
        const pyodide = await loadPyodide({ indexURL: PYODIDE_CDN });
        if (!shimsInstalled) {
          for (const [filename, content] of Object.entries(SHIM_FILES)) {
            pyodide.FS.writeFile(filename, content.trimStart());
          }
          await pyodide.runPythonAsync(`
import os, sys, warnings
os.environ["MPLBACKEND"] = "Agg"
warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")
if "." not in sys.path:
    sys.path.insert(0, ".")
`);
          shimsInstalled = true;
        }
        return pyodide;
      } catch (err) {
        pyodideReady = null;
        shimsInstalled = false;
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
    if _m not in _stdlib and _m not in ("streamlit", "gradio") and _m not in _out:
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
  const { id, mode, code, ctrlSab, dataSab, breakpoints } = e.data;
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

      await pyodide.runPythonAsync(`
import builtins, sys, traceback, warnings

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
      await ensurePackagesForCode(pyodide, id, code);
      pyodide.globals.set('__kk_source', code);
      pyodide.globals.set('__kk_bps', JSON.stringify(breakpoints || []));
      const jsonOut = await pyodide.runPythonAsync(`
import io, json, sys, traceback, warnings

warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")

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
