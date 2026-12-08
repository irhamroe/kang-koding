import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { materializeLibraries } from './libraries.ts';
import type {
  AnalysisResult,
  CodeMetrics,
  CompileExtraOptions,
  DebugResult,
  DebugStep,
  DebugVariable,
  DiagnosticItem,
  Language,
  RunResult,
  TestCase,
  TestCaseResult,
} from './types.ts';

const MAX_CODE_BYTES = 50_000;
const MAX_OUTPUT_BYTES = 64_000;
const EXEC_TIMEOUT_MS = 20_000;
const COMPILE_TIMEOUT_MS = 8_000;

let cachedPythonBin: string | null = null;

function isWorkingExecutable(binPath: string, args: string[]): boolean {
  try {
    const res = spawnSync(binPath, args, {
      timeout: 2500,
      windowsHide: true,
      stdio: 'ignore',
    });
    return res.status === 0;
  } catch {
    return false;
  }
}

function collectSubdirExecutables(baseDir: string, exeName: string): string[] {
  if (!baseDir || !fsSync.existsSync(baseDir)) return [];
  try {
    const entries = fsSync.readdirSync(baseDir, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(baseDir, entry.name, exeName))
      .filter((fullPath) => fsSync.existsSync(fullPath));
  } catch {
    return [];
  }
}

function resolvePythonExecutable(): string {
  if (cachedPythonBin) return cachedPythonBin;

  const envBin = process.env.PYTHON_BIN?.trim();
  if (envBin && isWorkingExecutable(envBin, ['--version'])) {
    cachedPythonBin = envBin;
    return cachedPythonBin;
  }

  const candidates: string[] = [];

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA ?? '';
    const localAppData = process.env.LOCALAPPDATA ?? '';

    // 0. Project-local virtual environment (.venv) with preinstalled libraries
    candidates.push(path.resolve(process.cwd(), '.venv', 'Scripts', 'python.exe'));

    // 1. uv-managed Python installations
    candidates.push(...collectSubdirExecutables(path.join(appData, 'uv', 'python'), 'python.exe'));
    candidates.push(
      ...collectSubdirExecutables(path.join(localAppData, 'uv', 'python'), 'python.exe'),
    );

    // 2. Standard per-user and system-wide Windows Python installations
    candidates.push(
      ...collectSubdirExecutables(path.join(localAppData, 'Programs', 'Python'), 'python.exe'),
    );
    for (const ver of ['314', '313', '312', '311', '310', '39']) {
      candidates.push(`C:\\Python${ver}\\python.exe`);
      candidates.push(`C:\\Program Files\\Python${ver}\\python.exe`);
    }

    // 3. PATH entries (skip broken WindowsApps Store aliases unless they actually execute)
    const pathEntries = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
    for (const dir of pathEntries) {
      candidates.push(path.join(dir, 'python.exe'));
      candidates.push(path.join(dir, 'python3.exe'));
    }
    candidates.push('python', 'python3');
  } else {
    candidates.push(
      path.resolve(process.cwd(), '.venv', 'bin', 'python'),
      '/usr/bin/python3',
      '/usr/local/bin/python3',
      'python3',
      'python',
    );
  }

  for (const candidate of candidates) {
    if (isWorkingExecutable(candidate, ['--version'])) {
      cachedPythonBin = candidate;
      return cachedPythonBin;
    }
  }

  return process.platform === 'win32' ? 'python' : '/usr/bin/python3';
}

function buildProcessEnv(
  command: string,
  cwd: string,
  pythonPath?: string,
): Record<string, string> {
  const isWin = process.platform === 'win32';
  const winRoot = process.env.SYSTEMROOT || process.env.WINDIR || 'C:\\Windows';
  const cmdDir = path.isAbsolute(command) ? path.dirname(command) : '';
  const mplConfigDir = path.join(os.tmpdir(), 'kk-mplconfig');
  fsSync.mkdirSync(mplConfigDir, { recursive: true });
  const env: Record<string, string> = isWin
    ? {
        PATH: [cmdDir, path.join(winRoot, 'System32'), winRoot].filter(Boolean).join(path.delimiter),
        SYSTEMROOT: winRoot,
        WINDIR: winRoot,
        TEMP: os.tmpdir(),
        TMP: os.tmpdir(),
        USERPROFILE: cwd,
        HOME: cwd,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1',
        MPLBACKEND: 'Agg',
        MPLCONFIGDIR: mplConfigDir,
        GRADIO_ANALYTICS_ENABLED: 'False',
        STREAMLIT_BROWSER_GATHER_USAGE_STATS: 'false',
      }
    : {
        PATH: [cmdDir, '/usr/bin', '/bin', '/usr/local/bin'].filter(Boolean).join(':'),
        HOME: cwd,
        PYTHONIOENCODING: 'utf-8',
        LC_ALL: 'C.UTF-8',
        MPLBACKEND: 'Agg',
        MPLCONFIGDIR: mplConfigDir,
        GRADIO_ANALYTICS_ENABLED: 'False',
        STREAMLIT_BROWSER_GATHER_USAGE_STATS: 'false',
      };
  if (pythonPath) {
    env.PYTHONPATH = pythonPath;
  }
  return env;
}

function cleanDirPrefix(text: string, dir: string): string {
  return text
    .replaceAll(dir + path.sep, '')
    .replaceAll(dir + '/', '');
}

interface SpawnResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
}

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs?: number; pythonPath?: string },
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const timeoutMs = options.timeoutMs ?? EXEC_TIMEOUT_MS;
    const env = buildProcessEnv(command, options.cwd, options.pythonPath);
    const child = spawn(command, args, {
      cwd: options.cwd,
      shell: false,
      windowsHide: true,
      env,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stdout.length);
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf-8').slice(0, MAX_OUTPUT_BYTES - stderr.length);
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: stderr || err.message,
        exitCode: 1,
        timedOut,
        durationMs: Date.now() - start,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode: code,
        timedOut,
        durationMs: Date.now() - start,
      });
    });

    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kodesma-'));
  try {
    return await fn(dir);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

function translateCppMessageToIndonesian(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("expected ';'") || m.includes("expected ';' before")) {
    return 'Titik koma (;) kemungkinan terlewat di akhir pernyataan sebelumnya.';
  }
  if (m.includes('was not declared in this scope')) {
    return 'Variabel atau fungsi belum dideklarasikan, atau lupa menambahkan #include / using namespace std.';
  }
  if (m.includes('unused variable')) {
    return 'Variabel sudah dideklarasikan tetapi belum pernah digunakan.';
  }
  if (m.includes('expected primary-expression')) {
    return 'Ekspresi tidak lengkap. Periksa operator atau tanda kurung pada baris ini.';
  }
  if (m.includes('no match for operator')) {
    return 'Tipe data tidak cocok untuk operator tersebut (misal mencampur teks dan angka tanpa konversi).';
  }
  if (m.includes('control reaches end of non-void function')) {
    return 'Fungsi dengan nilai balik (seperti int) harus diakhiri dengan pernyataan return.';
  }
  if (m.includes('division by zero')) {
    return 'Terdeteksi pembagian dengan nol yang dapat menyebabkan program berhenti mendadak.';
  }
  if (m.includes('uninitialized')) {
    return 'Variabel digunakan sebelum diberi nilai awal.';
  }
  if (m.includes("expected '}'")) {
    return 'Kurung kurawal penutup (}) kurang atau tidak berpasangan.';
  }
  return 'Periksa kembali sintaks, tipe data, dan tanda baca C++ pada baris yang ditandai.';
}

const PYTHON_ANALYZER_SCRIPT = `
import ast, json, sys, builtins

source = sys.stdin.read()
lines = source.splitlines()
diagnostics = []
metrics = {
    "totalLines": len(lines),
    "nonEmptyLines": sum(1 for l in lines if l.strip() and not l.strip().startswith("#")),
    "functions": 0,
    "loops": 0,
    "conditionals": 0
}

def translate_syntax_error(msg):
    low = (msg or "").lower()
    if "expected ':'" in low:
        return "Lupa menambahkan tanda titik dua (:) di akhir pernyataan if, for, while, atau def."
    if "unexpected indent" in low or "expected an indented block" in low or "unindent" in low:
        return "Periksa spasi indentasi (gunakan 4 spasi secara konsisten untuk blok kode)."
    if "unterminated string" in low or "eol while scanning string" in low:
        return "Tanda kutip string (' atau \\") belum ditutup."
    if "was never closed" in low or "unexpected eof" in low:
        return "Tanda kurung (), [], atau {} belum ditutup dengan benar."
    if "invalid syntax" in low:
        return "Sintaks Python tidak valid. Cek tanda sama dengan (= vs ==), titik dua (:), atau tanda kurung."
    return "Periksa struktur sintaks Python pada baris dan kolom yang ditandai."

try:
    tree = ast.parse(source)
except SyntaxError as e:
    diagnostics.append({
        "line": e.lineno or 1,
        "column": e.offset or 1,
        "severity": "error",
        "message": f"SyntaxError: {e.msg}",
        "hint": translate_syntax_error(e.msg)
    })
    print(json.dumps({"valid": False, "diagnostics": diagnostics, "metrics": metrics}))
    sys.exit(0)

assigned = {}
used = set()
builtin_names = set(dir(builtins))
imported = set()

for node in ast.walk(tree):
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        metrics["functions"] += 1
        assigned[node.name] = node.lineno
        for arg in node.args.args:
            assigned[arg.arg] = node.lineno
    elif isinstance(node, (ast.For, ast.While)):
        metrics["loops"] += 1
        if isinstance(node, ast.While) and isinstance(node.test, ast.Constant) and node.test.value is True:
            has_break = any(isinstance(sub, (ast.Break, ast.Return)) for sub in ast.walk(node))
            if not has_break:
                diagnostics.append({
                    "line": node.lineno,
                    "column": node.col_offset + 1,
                    "severity": "warning",
                    "message": "Perulangan 'while True' tanpa pernyataan 'break'.",
                    "hint": "Tambahkan kondisi berhenti dengan 'break' agar program tidak terjebak infinite loop."
                })
    elif isinstance(node, ast.If):
        metrics["conditionals"] += 1
    elif isinstance(node, (ast.Import, ast.ImportFrom)):
        for alias in node.names:
            imported.add(alias.asname or alias.name.split(".")[0])
    elif isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)):
        if isinstance(node.right, ast.Constant) and node.right.value == 0:
            diagnostics.append({
                "line": node.lineno,
                "column": node.col_offset + 1,
                "severity": "error",
                "message": "Pembagian dengan nol (ZeroDivisionError).",
                "hint": "Angka pembagi tidak boleh bernilai 0."
            })
    elif isinstance(node, ast.Name):
        if isinstance(node.ctx, ast.Store):
            if node.id not in assigned:
                assigned[node.id] = node.lineno
            if node.id in ("list", "dict", "str", "int", "sum", "max", "min", "len", "input", "print"):
                diagnostics.append({
                    "line": node.lineno,
                    "column": node.col_offset + 1,
                    "severity": "warning",
                    "message": f"Nama variabel '{node.id}' menimpa fungsi bawaan Python.",
                    "hint": f"Gunakan nama lain seperti 'data_{node.id}' agar fungsi bawaan {node.id}() tetap bisa dipakai."
                })
        elif isinstance(node.ctx, ast.Load):
            used.add(node.id)

for name, lineno in assigned.items():
    if not name.startswith("_") and name not in used and name not in imported:
        # Ignore function definitions that might be helpers, focus on variables
        is_func = any(isinstance(n, ast.FunctionDef) and n.name == name for n in ast.walk(tree))
        if not is_func:
            diagnostics.append({
                "line": lineno,
                "column": 1,
                "severity": "info",
                "message": f"Variabel '{name}' diberi nilai tetapi belum digunakan.",
                "hint": "Hapus variabel yang tidak terpakai atau gunakan dalam perhitungan/output."
            })

# Sort by line
diagnostics.sort(key=lambda d: (d["line"], 0 if d["severity"] == "error" else 1))
has_error = any(d["severity"] == "error" for d in diagnostics)
print(json.dumps({"valid": not has_error, "diagnostics": diagnostics[:25], "metrics": metrics}))
`;

function computeCppMetrics(code: string): CodeMetrics {
  const lines = code.split('\n');
  const nonEmptyLines = lines.filter((l) => {
    const t = l.trim();
    return t.length > 0 && !t.startsWith('//');
  }).length;
  const functions = (
    code.match(/\b(?:int|void|double|float|bool|char|string|std::string|long)\s+[a-zA-Z_]\w*\s*\([^;]*\)\s*\{/g) ||
    []
  ).length;
  const loops = (code.match(/\b(for|while|do)\s*(\(|\{)/g) || []).length;
  const conditionals = (code.match(/\b(if|switch)\s*\(/g) || []).length;
  return {
    totalLines: lines.length,
    nonEmptyLines,
    functions,
    loops,
    conditionals,
  };
}

export async function analyzeCode(
  language: Language,
  code: string,
  extra: CompileExtraOptions = {},
): Promise<AnalysisResult> {
  if (code.length > MAX_CODE_BYTES) {
    return {
      language,
      valid: false,
      diagnostics: [
        {
          line: 1,
          column: 1,
          severity: 'error',
          message: 'Ukuran kode melebihi batas maksimal 50 KB.',
          hint: 'Ringkas kode Anda sebelum menganalisis ulang.',
        },
      ],
      metrics: { totalLines: 0, nonEmptyLines: 0, functions: 0, loops: 0, conditionals: 0 },
      analyzedAt: new Date().toISOString(),
    };
  }

  return withTempDir(async (dir) => {
    const libsDir = await materializeLibraries(
      dir,
      language,
      extra.enabledLibraries,
      extra.customLibraries,
    );

    if (language === 'python') {
      const res = await runProcess(resolvePythonExecutable(), ['-s', '-B', '-c', PYTHON_ANALYZER_SCRIPT], {
        cwd: dir,
        stdin: code,
        timeoutMs: 4_000,
        pythonPath: libsDir,
      });
      try {
        const parsed = JSON.parse(res.stdout) as {
          valid: boolean;
          diagnostics: DiagnosticItem[];
          metrics: CodeMetrics;
        };
        return {
          language: 'python',
          valid: parsed.valid,
          diagnostics: parsed.diagnostics,
          metrics: parsed.metrics,
          analyzedAt: new Date().toISOString(),
        };
      } catch {
        return {
          language: 'python',
          valid: false,
          diagnostics: [
            {
              line: 1,
              column: 1,
              severity: 'error',
              message: res.stderr.trim() || 'Gagal menganalisis kode Python.',
              hint: 'Periksa kembali sintaks kode Python Anda.',
            },
          ],
          metrics: {
            totalLines: code.split('\n').length,
            nonEmptyLines: code.split('\n').filter((l) => l.trim()).length,
            functions: 0,
            loops: 0,
            conditionals: 0,
          },
          analyzedAt: new Date().toISOString(),
        };
      }
    }

    // C++ real-time g++ syntax & warning analysis
    const srcPath = path.join(dir, 'main.cpp');
    const stdFlag = extra.cppStd === 'c++20' ? '-std=c++20' : '-std=c++17';
    await fs.writeFile(srcPath, code, 'utf-8');
    const res = await runProcess(
      '/usr/bin/g++',
      [stdFlag, '-fsyntax-only', '-Wall', '-Wextra', '-I', libsDir, srcPath],
      { cwd: dir, timeoutMs: COMPILE_TIMEOUT_MS },
    );

    const diagnostics: DiagnosticItem[] = [];
    const seen = new Set<string>();
    const diagRegex = /main\.cpp:(\d+):(\d+):\s+(error|warning|fatal error):\s+(.+)/g;

    let match: RegExpExecArray | null;
    while ((match = diagRegex.exec(res.stderr)) !== null) {
      const line = Number(match[1]) || 1;
      const column = Number(match[2]) || 1;
      const rawSeverity = match[3];
      const message = match[4].trim();
      const key = `${line}:${column}:${message}`;
      if (seen.has(key)) continue;
      seen.add(key);

      diagnostics.push({
        line,
        column,
        severity: rawSeverity === 'warning' ? 'warning' : 'error',
        message,
        hint: translateCppMessageToIndonesian(message),
      });
    }

    const hasError = diagnostics.some((d) => d.severity === 'error') || res.exitCode !== 0;
    if (hasError && diagnostics.length === 0 && res.stderr.trim()) {
      diagnostics.push({
        line: 1,
        column: 1,
        severity: 'error',
        message: res.stderr.trim().slice(0, 240),
        hint: 'Periksa struktur kode C++ dan pastikan fungsi main() tersedia.',
      });
    }

    return {
      language: 'cpp',
      valid: !hasError,
      diagnostics: diagnostics.slice(0, 25),
      metrics: computeCppMetrics(code),
      analyzedAt: new Date().toISOString(),
    };
  });
}

const NUMBER_RE = /-?\d+(?:\.\d+)?/g;
const OPTIONAL_UNIT_WORDS = new Set([
  'tahun',
  'thn',
  'cm',
  'mm',
  'km',
  'kg',
  'gr',
  'gram',
  'meter',
  'rp',
  'rupiah',
  'poin',
  'nilai',
  'buah',
  'pcs',
  'unit',
  'orang',
  'siswa',
  'hari',
  'jam',
  'menit',
  'detik',
  'derajat',
  'persen',
]);

function isDecorativeLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return /^[=\-*_#~.+|]+$/.test(trimmed);
}

function isSectionHeaderLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed) return true;
  if (isDecorativeLine(trimmed)) return true;
  if (/^[=\-*_#~]{2,}.+[=\-*_#~]{2,}$/.test(trimmed)) return true;
  if (
    !/[:=?]/.test(trimmed) &&
    !/\d/.test(trimmed) &&
    trimmed.length >= 4 &&
    trimmed === trimmed.toUpperCase() &&
    /[A-Z]/.test(trimmed)
  ) {
    return true;
  }
  return false;
}

function normalizeTextLoose(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(\d+)\.0+\b/g, '$1')
    .replace(/\s*([:=,\-|/?])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLines(raw: string): string[] {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !isDecorativeLine(line))
    .map((line) => normalizeTextLoose(line))
    .filter(Boolean);
}

function extractNumbers(text: string): string[] {
  const normalized = text.replace(/\b(\d+)\.0+\b/g, '$1');
  return normalized.match(NUMBER_RE) ?? [];
}

function decimalPlaces(numStr: string): number {
  const dot = numStr.indexOf('.');
  return dot >= 0 ? numStr.length - dot - 1 : 0;
}

function numbersApproximatelyEqual(aStr: string, bStr: string): boolean {
  if (aStr === bStr) return true;
  const a = Number(aStr);
  const b = Number(bStr);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;

  const aDec = decimalPlaces(aStr);
  const bDec = decimalPlaces(bStr);
  if (aDec === 0 && bDec === 0) return a === b;
  if (Math.abs(a - b) <= 1e-4) return true;

  const minDec = Math.min(aDec, bDec);
  if (minDec >= 2) {
    return Number(a.toFixed(minDec)) === Number(b.toFixed(minDec));
  }
  return false;
}

function numbersContainOrdered(actualNums: string[], expectedNums: string[]): boolean {
  if (expectedNums.length === 0) return true;
  if (actualNums.length < expectedNums.length) return false;
  let cursor = 0;
  for (const expNum of expectedNums) {
    let found = -1;
    for (let i = cursor; i < actualNums.length; i++) {
      if (numbersApproximatelyEqual(actualNums[i], expNum)) {
        found = i;
        break;
      }
    }
    if (found < 0) return false;
    cursor = found + 1;
  }
  return true;
}

function numbersContainBag(actualNums: string[], expectedNums: string[]): boolean {
  if (expectedNums.length === 0) return true;
  if (actualNums.length < expectedNums.length) return false;
  const used = new Array<boolean>(actualNums.length).fill(false);
  for (const expNum of expectedNums) {
    let matchedIdx = -1;
    for (let i = 0; i < actualNums.length; i++) {
      if (!used[i] && numbersApproximatelyEqual(actualNums[i], expNum)) {
        matchedIdx = i;
        break;
      }
    }
    if (matchedIdx < 0) return false;
    used[matchedIdx] = true;
  }
  return true;
}

function maskNumbers(text: string): string {
  return text.replace(NUMBER_RE, '<num>');
}

function linesMatchLoose(actualLine: string, expectedLine: string): boolean {
  if (actualLine === expectedLine) return true;
  if (maskNumbers(actualLine) !== maskNumbers(expectedLine)) return false;
  const aNums = extractNumbers(actualLine);
  const eNums = extractNumbers(expectedLine);
  if (aNums.length !== eNums.length) return false;
  return eNums.every((eNum, idx) => numbersApproximatelyEqual(aNums[idx], eNum));
}

function containsOrderedSubsequence(haystack: string, needles: string[]): boolean {
  let pos = 0;
  for (const needle of needles) {
    if (!needle) continue;
    const idx = haystack.indexOf(needle, pos);
    if (idx < 0) return false;
    pos = idx + needle.length;
  }
  return true;
}

function stripOptionalUnitAfterNumber(value: string): string {
  const m = value.match(/^(-?\d+(?:\.\d+)?)\s+([a-z]{2,12})$/i);
  if (m && OPTIONAL_UNIT_WORDS.has(m[2].toLowerCase())) {
    return m[1];
  }
  return value;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeWord(text: string, word: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9_])${escapeRegExp(word)}($|[^a-z0-9_])`, 'i');
  return re.test(text);
}

function countWholeWord(text: string, word: string): number {
  const re = new RegExp(`(^|[^a-z0-9_])${escapeRegExp(word)}(?=$|[^a-z0-9_])`, 'gi');
  return (text.match(re) ?? []).length;
}

function isOutputMatching(actualRaw: string, expectedRaw: string): boolean {
  const expectedTrimmed = expectedRaw.trim();
  const actualTrimmed = actualRaw.trim();
  if (!expectedTrimmed) return true;
  if (!actualTrimmed) return false;

  const expectedLines = normalizeLines(expectedRaw);
  const actualLines = normalizeLines(actualRaw);
  if (expectedLines.length === 0) return true;
  if (actualLines.length === 0) return false;

  if (
    expectedLines.length === actualLines.length &&
    expectedLines.every((line, idx) => linesMatchLoose(actualLines[idx], line))
  ) {
    return true;
  }

  const actualJoined = actualLines.join('\n');
  const maskedActualJoined = maskNumbers(actualJoined);
  const maskedExpectedLines = expectedLines.map(maskNumbers);
  const expNumsAll = extractNumbers(expectedLines.join(' '));
  const actNumsAll = extractNumbers(actualJoined);

  if (
    containsOrderedSubsequence(maskedActualJoined, maskedExpectedLines) &&
    numbersContainOrdered(actNumsAll, expNumsAll)
  ) {
    return true;
  }

  const rawExpectedLines = expectedRaw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => !isSectionHeaderLine(line));

  const contentExpectedNormalized = rawExpectedLines
    .map((line) => normalizeTextLoose(line))
    .filter(Boolean);

  if (contentExpectedNormalized.length === 0) {
    return actualLines.length > 0;
  }

  const requiredNums = extractNumbers(contentExpectedNormalized.join(' '));
  if (!numbersContainBag(actNumsAll, requiredNums)) {
    return false;
  }

  const requiredTextValues: string[] = [];
  let expectedTrueCount = 0;
  let expectedFalseCount = 0;
  let hasStructuredLines = false;

  for (const rawLine of rawExpectedLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const sepMatch = trimmed.match(/^[^:=?]+[:=?]\s*(.+)$/);
    if (sepMatch) {
      hasStructuredLines = true;
      const rhsRaw = sepMatch[1].trim();
      const rhsNorm = stripOptionalUnitAfterNumber(normalizeTextLoose(rhsRaw));
      if (!rhsNorm) continue;

      if (rhsNorm === 'true') {
        expectedTrueCount++;
        continue;
      }
      if (rhsNorm === 'false') {
        expectedFalseCount++;
        continue;
      }
      if (/^-?\d+(?:\.\d+)?$/.test(rhsNorm)) {
        continue;
      }

      const textOnly = rhsNorm
        .replace(NUMBER_RE, ' ')
        .split(/\s+/)
        .filter((w) => w && !OPTIONAL_UNIT_WORDS.has(w))
        .join(' ')
        .trim();
      if (textOnly) {
        requiredTextValues.push(textOnly);
      }
    }
  }

  const actualPlainLower = actualRaw.toLowerCase().replace(/\s+/g, ' ').trim();

  if (expectedTrueCount > 0 && countWholeWord(actualPlainLower, 'true') < expectedTrueCount) {
    return false;
  }
  if (expectedFalseCount > 0 && countWholeWord(actualPlainLower, 'false') < expectedFalseCount) {
    return false;
  }

  if (hasStructuredLines) {
    return requiredTextValues.every((val) => {
      if (val.length <= 2) {
        return hasWholeWord(actualPlainLower, val);
      }
      return actualPlainLower.includes(val) || actualJoined.includes(val);
    });
  }

  const significantWords = Array.from(
    new Set(
      contentExpectedNormalized
        .join(' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !OPTIONAL_UNIT_WORDS.has(w)),
    ),
  );

  if (significantWords.length === 0) {
    return requiredNums.length > 0 || actualLines.length > 0;
  }

  const matchedWords = significantWords.filter((w) => actualPlainLower.includes(w)).length;
  return matchedWords / significantWords.length >= 0.6;
}

export async function runCode(
  language: Language,
  code: string,
  stdin = '',
  testCases?: TestCase[],
  extra: CompileExtraOptions = {},
): Promise<RunResult> {
  if (code.length > MAX_CODE_BYTES) {
    return {
      success: false,
      stdout: '',
      stderr: 'Ukuran kode melebihi batas maksimal 50 KB.',
      executionTimeMs: 0,
      exitCode: 1,
    };
  }

  return withTempDir(async (dir) => {
    const libsDir = await materializeLibraries(
      dir,
      language,
      extra.enabledLibraries,
      extra.customLibraries,
    );
    let command = '';
    let args: string[] = [];
    let pythonPath: string | undefined;

    if (language === 'python') {
      const pyFile = path.join(dir, 'main.py');
      await fs.writeFile(pyFile, code, 'utf-8');
      command = resolvePythonExecutable();
      args = ['-B', pyFile];
      pythonPath = libsDir;
    } else {
      const cppFile = path.join(dir, 'main.cpp');
      const binFile = path.join(dir, 'main_bin');
      const stdFlag = extra.cppStd === 'c++20' ? '-std=c++20' : '-std=c++17';
      await fs.writeFile(cppFile, code, 'utf-8');
      const compile = await runProcess(
        '/usr/bin/g++',
        [stdFlag, '-O1', '-Wall', '-I', libsDir, cppFile, '-o', binFile, '-lm'],
        { cwd: dir, timeoutMs: COMPILE_TIMEOUT_MS },
      );

      if (compile.exitCode !== 0) {
        return {
          success: false,
          stdout: '',
          stderr: compile.stderr.replaceAll(dir + '/', ''),
          compileError: compile.stderr.replaceAll(dir + '/', ''),
          executionTimeMs: compile.durationMs,
          exitCode: compile.exitCode,
        };
      }
      command = binFile;
      args = [];
    }

    // If test cases are supplied, execute each test case cleanly
    if (testCases && testCases.length > 0) {
      const results: TestCaseResult[] = [];
      let totalDuration = 0;

      for (const tc of testCases) {
        const res = await runProcess(command, args, {
          cwd: dir,
          stdin: tc.input,
          timeoutMs: EXEC_TIMEOUT_MS,
          pythonPath,
        });
        totalDuration += res.durationMs;
        const passed =
          !res.timedOut && res.exitCode === 0 && isOutputMatching(res.stdout, tc.expectedOutput);

        results.push({
          id: tc.id,
          label: tc.label,
          passed,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          actualOutput: res.timedOut ? '[Waktu eksekusi habis (>5 detik)]' : res.stdout,
          error: res.stderr ? cleanDirPrefix(res.stderr, dir) : undefined,
        });
      }

      const allPassed = results.every((r) => r.passed);
      return {
        success: allPassed,
        stdout: results[0]?.actualOutput ?? '',
        stderr: results.find((r) => r.error)?.error ?? '',
        executionTimeMs: totalDuration,
        exitCode: allPassed ? 0 : 1,
        testResults: results,
      };
    }

    // Standard single run
    const exec = await runProcess(command, args, {
      cwd: dir,
      stdin,
      timeoutMs: EXEC_TIMEOUT_MS,
      pythonPath,
    });

    const cleanStderr = cleanDirPrefix(exec.stderr, dir);
    return {
      success: !exec.timedOut && exec.exitCode === 0,
      stdout: exec.stdout,
      stderr: exec.timedOut
        ? 'Eksekusi dihentikan karena melebihi batas waktu 20 detik (kemungkinan infinite loop).'
        : cleanStderr,
      executionTimeMs: exec.durationMs,
      exitCode: exec.exitCode,
      timedOut: exec.timedOut,
    };
  });
}

const PYTHON_DEBUG_HARNESS = `
import io, json, sys, os, traceback

target_file = sys.argv[1]
trace_out = sys.argv[2]
bp_json = sys.argv[3]
breakpoints = set(json.loads(bp_json))

MAX_STEPS = 350
steps = []
truncated = False
stdout_buf = io.StringIO()
orig_stdout = sys.stdout
sys.stdout = stdout_buf

def format_val(v):
    try:
        r = repr(v)
        if len(r) > 80:
            r = r[:77] + "..."
        return r
    except Exception:
        return "<tidak terbaca>"

def tracer(frame, event, arg):
    global truncated
    if os.path.abspath(frame.f_code.co_filename) != os.path.abspath(target_file):
        return tracer
    if event == "line":
        if len(steps) >= MAX_STEPS:
            truncated = True
            return None
        locals_list = []
        for k, v in frame.f_locals.items():
            if k.startswith("__"):
                continue
            tname = type(v).__name__
            if tname in ("module", "function", "builtin_function_or_method"):
                continue
            locals_list.append({
                "name": str(k),
                "type": tname,
                "value": format_val(v)
            })
        stack = []
        cur = frame
        while cur is not None:
            if os.path.abspath(cur.f_code.co_filename) == os.path.abspath(target_file):
                fn = cur.f_code.co_name
                stack.append("program utama" if fn == "<module>" else fn + "()")
            cur = cur.f_back
        stack.reverse()
        lineno = frame.f_lineno
        steps.append({
            "step": len(steps) + 1,
            "line": lineno,
            "funcName": stack[-1] if stack else "program utama",
            "locals": locals_list[:20],
            "stack": stack[:8],
            "stdout": stdout_buf.getvalue(),
            "hitBreakpoint": lineno in breakpoints
        })
    return tracer

err_msg = ""
try:
    with open(target_file, "r", encoding="utf-8") as f:
        code_str = f.read()
    compiled = compile(code_str, target_file, "exec")
    sys.settrace(tracer)
    exec(compiled, {"__name__": "__main__", "__file__": target_file})
except Exception:
    err_msg = traceback.format_exc()
finally:
    sys.settrace(None)
    sys.stdout = orig_stdout

# Capture final variable snapshot on the last step if stdout grew
if steps and steps[-1]["stdout"] != stdout_buf.getvalue():
    steps.append({
        "step": len(steps) + 1,
        "line": steps[-1]["line"],
        "funcName": steps[-1]["funcName"],
        "locals": steps[-1]["locals"],
        "stack": steps[-1]["stack"],
        "stdout": stdout_buf.getvalue(),
        "hitBreakpoint": False
    })

with open(trace_out, "w", encoding="utf-8") as tf:
    json.dump({
        "steps": steps,
        "stdout": stdout_buf.getvalue(),
        "stderr": err_msg,
        "truncated": truncated
    }, tf)
`;

function instrumentCppForDebug(
  code: string,
  tracePath: string,
  breakpoints: number[],
): string {
  const escapedTracePath = tracePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const bpSetInit = breakpoints.length > 0 ? breakpoints.join(', ') : '';

  const headerInjection = `
#include <fstream>
#include <sstream>
#include <string>
#include <tuple>
#include <vector>
#include <set>
#include <typeinfo>
namespace __kodesma_dbg {
  static std::ofstream __tf("${escapedTracePath}");
  static int __step = 0;
  static const int __max_steps = 300;
  static std::set<int> __bps = {${bpSetInit}};
  static std::string __esc(const std::string& s) {
    std::string out;
    for (char c : s) {
      if (c == '\\\\') out += "\\\\\\\\";
      else if (c == '"') out += "\\\\\\"";
      else if (c == '\\n') out += "\\\\n";
      else if (c == '\\r') out += "\\\\r";
      else if (c == '\\t') out += "\\\\t";
      else out += c;
    }
    return out;
  }
  template<typename T>
  static std::string __to_str(const T& v) {
    std::ostringstream oss;
    oss << v;
    return oss.str();
  }
  static std::string __to_str(const bool& v) { return v ? "true" : "false"; }
  static void __emit(int line, const std::vector<std::tuple<std::string,std::string,std::string>>& vars) {
    if (__step >= __max_steps) return;
    __step++;
    __tf << "{\\"step\\":" << __step << ",\\"line\\":" << line
         << ",\\"funcName\\":\\"main()\\",\\"hitBreakpoint\\":" << (__bps.count(line) ? "true" : "false")
         << ",\\"locals\\":[";
    for (size_t i = 0; i < vars.size(); ++i) {
      if (i > 0) __tf << ",";
      __tf << "{\\"name\\":\\"" << __esc(std::get<0>(vars[i]))
           << "\\",\\"type\\":\\"" << __esc(std::get<1>(vars[i]))
           << "\\",\\"value\\":\\"" << __esc(std::get<2>(vars[i])) << "\\"}";
    }
    __tf << "]}\\n";
    __tf.flush();
  }
}
`;

  const lines = code.split('\n');
  const outLines: string[] = [];

  // Track brace depth inside main() and visible scalar/string variables declared in main
  let inMain = false;
  let mainBraceDepth = 0;
  const scopeStack: Array<Array<{ name: string; type: string }>> = [];

  const getActiveVars = (): Array<{ name: string; type: string }> => {
    const map = new Map<string, string>();
    for (const frame of scopeStack) {
      for (const v of frame) {
        map.set(v.name, v.type);
      }
    }
    return Array.from(map.entries()).map(([name, type]) => ({ name, type }));
  };

  const makeEmitStmt = (lineNum: number): string => {
    const vars = getActiveVars();
    const tupleList = vars
      .map(
        (v) =>
          `std::make_tuple(std::string("${v.name}"), std::string("${v.type}"), __kodesma_dbg::__to_str(${v.name}))`,
      )
      .join(', ');
    return `__kodesma_dbg::__emit(${lineNum}, {${tupleList}});`;
  };

  // Place helper header right after last #include or at top
  let lastIncludeIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*#\s*include\b/.test(lines[i])) {
      lastIncludeIdx = i;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lineNum = i + 1;
    const trimmed = line.trim();

    if (!inMain && /\bint\s+main\s*\(/.test(trimmed)) {
      inMain = true;
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;
      mainBraceDepth = opens - closes;
      if (opens > 0) {
        scopeStack.push([]);
      }
      outLines.push(line);
      if (i === lastIncludeIdx) outLines.push(headerInjection);
      continue;
    }

    if (inMain) {
      const opens = (line.match(/\{/g) || []).length;
      const closes = (line.match(/\}/g) || []).length;

      // Check if we can safely trace before this line
      const isControlOrEmpty =
        trimmed === '' ||
        trimmed.startsWith('//') ||
        trimmed.startsWith('/*') ||
        trimmed.startsWith('*') ||
        trimmed.startsWith('#') ||
        trimmed.startsWith('else') ||
        trimmed.startsWith('case ') ||
        trimmed.startsWith('default:') ||
        trimmed === '{' ||
        trimmed === '}' ||
        trimmed === '};';

      const prevLine = i > 0 ? lines[i - 1].trim() : '';
      const prevUnfinished =
        prevLine.endsWith('(') ||
        prevLine.endsWith(',') ||
        prevLine.endsWith('<<') ||
        prevLine.endsWith('>>') ||
        prevLine.endsWith('+') ||
        prevLine.endsWith('&&') ||
        prevLine.endsWith('||') ||
        /^if\s*\(.*\)$/.test(prevLine) ||
        /^for\s*\(.*\)$/.test(prevLine) ||
        /^while\s*\(.*\)$/.test(prevLine) ||
        prevLine === 'else';

      if (mainBraceDepth > 0 && !isControlOrEmpty && !prevUnfinished && !trimmed.startsWith('return ')) {
        outLines.push(`  ${makeEmitStmt(lineNum)}`);
      }

      if (trimmed.startsWith('return ') && mainBraceDepth > 0 && !prevUnfinished) {
        outLines.push(`  ${makeEmitStmt(lineNum)}`);
      }

      outLines.push(line);

      // Track newly opened blocks
      for (let b = 0; b < opens; b++) {
        scopeStack.push([]);
      }

      // Detect simple scalar/string declarations in current scope (not arrays/pointers/for-init)
      if (
        mainBraceDepth > 0 &&
        !trimmed.startsWith('for') &&
        !trimmed.startsWith('return') &&
        !trimmed.includes('[') &&
        !/\b(?:int|long|double|float|char|bool|std::string|string)\s*\*/.test(trimmed) &&
        trimmed.endsWith(';')
      ) {
        const declMatch = trimmed.match(
          /^(?:const\s+)?(int|long\s+long|long|double|float|char|bool|std::string|string)\s+([a-zA-Z_]\w*)\s*(?:=|;)/,
        );
        if (declMatch && scopeStack.length > 0) {
          const vType = declMatch[1];
          const vName = declMatch[2];
          scopeStack[scopeStack.length - 1].push({ name: vName, type: vType });
        }
      }

      mainBraceDepth += opens - closes;
      for (let b = 0; b < closes; b++) {
        scopeStack.pop();
      }
      if (mainBraceDepth <= 0 && (opens > 0 || closes > 0)) {
        inMain = false;
      }
    } else {
      outLines.push(line);
    }

    if (i === lastIncludeIdx) {
      outLines.push(headerInjection);
    }
  }

  if (lastIncludeIdx === -1) {
    return headerInjection + '\n' + outLines.join('\n');
  }
  return outLines.join('\n');
}

export async function debugCode(
  language: Language,
  code: string,
  stdin = '',
  breakpoints: number[] = [],
  extra: CompileExtraOptions = {},
): Promise<DebugResult> {
  if (code.length > MAX_CODE_BYTES) {
    return {
      success: false,
      steps: [],
      stdout: '',
      stderr: 'Ukuran kode melebihi batas maksimal 50 KB.',
      executionTimeMs: 0,
    };
  }

  return withTempDir(async (dir) => {
    const start = Date.now();
    const libsDir = await materializeLibraries(
      dir,
      language,
      extra.enabledLibraries,
      extra.customLibraries,
    );
    const stdFlag = extra.cppStd === 'c++20' ? '-std=c++20' : '-std=c++17';

    if (language === 'python') {
      const pyFile = path.join(dir, 'main.py');
      const harnessFile = path.join(dir, 'harness.py');
      const traceFile = path.join(dir, 'trace.json');
      await fs.writeFile(pyFile, code, 'utf-8');
      await fs.writeFile(harnessFile, PYTHON_DEBUG_HARNESS, 'utf-8');

      const exec = await runProcess(
        resolvePythonExecutable(),
        ['-s', '-B', harnessFile, pyFile, traceFile, JSON.stringify(breakpoints)],
        { cwd: dir, stdin, timeoutMs: EXEC_TIMEOUT_MS, pythonPath: libsDir },
      );

      if (exec.timedOut) {
        return {
          success: false,
          steps: [],
          stdout: '',
          stderr: 'Debugging dihentikan karena melebihi batas waktu 5 detik.',
          executionTimeMs: Date.now() - start,
        };
      }

      try {
        const raw = await fs.readFile(traceFile, 'utf-8');
        const parsed = JSON.parse(raw) as {
          steps: DebugStep[];
          stdout: string;
          stderr: string;
          truncated: boolean;
        };
        const cleanErr = cleanDirPrefix(parsed.stderr || exec.stderr || '', dir);
        return {
          success: cleanErr.length === 0,
          steps: parsed.steps,
          stdout: parsed.stdout,
          stderr: cleanErr,
          truncated: parsed.truncated,
          executionTimeMs: Date.now() - start,
        };
      } catch {
        return {
          success: false,
          steps: [],
          stdout: exec.stdout,
          stderr: cleanDirPrefix(exec.stderr, dir) || 'Gagal menjalankan debugger Python.',
          executionTimeMs: Date.now() - start,
        };
      }
    }

    // C++ instrumented step-by-step debugger
    const rawCppFile = path.join(dir, 'raw.cpp');
    const instCppFile = path.join(dir, 'inst.cpp');
    const binFile = path.join(dir, 'debug_bin');
    const traceFile = path.join(dir, 'trace.jsonl');

    // First verify raw C++ compiles cleanly so student sees accurate line numbers on syntax errors
    await fs.writeFile(rawCppFile, code, 'utf-8');
    const syntaxCheck = await runProcess(
      '/usr/bin/g++',
      [stdFlag, '-fsyntax-only', '-I', libsDir, rawCppFile],
      { cwd: dir, timeoutMs: COMPILE_TIMEOUT_MS },
    );
    if (syntaxCheck.exitCode !== 0) {
      return {
        success: false,
        steps: [],
        stdout: '',
        stderr: syntaxCheck.stderr.replaceAll(rawCppFile, 'main.cpp'),
        compileError: syntaxCheck.stderr.replaceAll(rawCppFile, 'main.cpp'),
        executionTimeMs: Date.now() - start,
      };
    }

    const instrumented = instrumentCppForDebug(code, traceFile, breakpoints);
    await fs.writeFile(instCppFile, instrumented, 'utf-8');

    const compileInst = await runProcess(
      '/usr/bin/g++',
      [stdFlag, '-O0', '-I', libsDir, instCppFile, '-o', binFile, '-lm'],
      { cwd: dir, timeoutMs: COMPILE_TIMEOUT_MS },
    );

    if (compileInst.exitCode !== 0) {
      // Fallback: compile raw code without instrumentation so student still gets execution result
      const fallbackBin = path.join(dir, 'fallback_bin');
      await runProcess('/usr/bin/g++', [stdFlag, '-I', libsDir, rawCppFile, '-o', fallbackBin, '-lm'], {
        cwd: dir,
        timeoutMs: COMPILE_TIMEOUT_MS,
      });
      const fallbackExec = await runProcess(fallbackBin, [], {
        cwd: dir,
        stdin,
        timeoutMs: EXEC_TIMEOUT_MS,
      });
      return {
        success: fallbackExec.exitCode === 0,
        steps: [
          {
            step: 1,
            line: 1,
            funcName: 'main()',
            locals: [],
            stack: ['main()'],
            stdout: fallbackExec.stdout,
            hitBreakpoint: false,
          },
        ],
        stdout: fallbackExec.stdout,
        stderr: fallbackExec.stderr,
        executionTimeMs: Date.now() - start,
      };
    }

    const exec = await runProcess(binFile, [], {
      cwd: dir,
      stdin,
      timeoutMs: EXEC_TIMEOUT_MS,
    });

    const steps: DebugStep[] = [];
    try {
      const rawTrace = await fs.readFile(traceFile, 'utf-8');
      const traceLines = rawTrace.split('\n').filter((l) => l.trim().length > 0);
      for (const tl of traceLines) {
        const parsed = JSON.parse(tl) as {
          step: number;
          line: number;
          funcName: string;
          hitBreakpoint: boolean;
          locals: DebugVariable[];
        };
        steps.push({
          step: parsed.step,
          line: parsed.line,
          funcName: parsed.funcName,
          locals: parsed.locals,
          stack: ['main()'],
          stdout: exec.stdout,
          hitBreakpoint: parsed.hitBreakpoint,
        });
      }
    } catch {
      // No trace lines emitted
    }

    return {
      success: !exec.timedOut && exec.exitCode === 0,
      steps,
      stdout: exec.stdout,
      stderr: exec.timedOut
        ? 'Debugging dihentikan karena melebihi batas waktu 5 detik.'
        : exec.stderr.replaceAll(dir + '/', ''),
      truncated: steps.length >= 300,
      executionTimeMs: Date.now() - start,
    };
  });
}

// --- Interactive Python Terminal Streaming Session ---
export type InteractiveEvent =
  | { type: 'stdout'; text: string }
  | { type: 'stderr'; text: string }
  | { type: 'input'; prompt: string }
  | { type: 'ui'; payload: unknown }
  | { type: 'ui_ready'; executionTimeMs: number }
  | {
      type: 'done';
      success: boolean;
      exitCode: number | null;
      executionTimeMs: number;
      timedOut?: boolean;
      stopped?: boolean;
    };

interface InteractiveSession {
  id: string;
  dir: string;
  child: ChildProcessWithoutNullStreams;
  startedAt: number;
  events: InteractiveEvent[];
  subscribers: Set<(event: InteractiveEvent) => void>;
  stdoutBuffer: string;
  totalOutputBytes: number;
  waitingForInput: boolean;
  finished: boolean;
  computeTimer: NodeJS.Timeout | null;
  idleTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

const INTERACTIVE_COMPUTE_TIMEOUT_MS = 25_000;
const INTERACTIVE_INPUT_IDLE_TIMEOUT_MS = 300_000;
const MAX_INTERACTIVE_STREAM_BYTES = 2_000_000;
const INTERACTIVE_MARKER_PREFIX = '\x00__KK_INPUT_REQ__:';
const INTERACTIVE_UI_PREFIX = '\x00__KK_UI_EVENT__:';
const INTERACTIVE_UI_READY_PREFIX = '\x00__KK_UI_READY__:';
const interactiveSessions = new Map<string, InteractiveSession>();

const PYTHON_INTERACTIVE_RUNNER = `
import builtins, json, os, sys, time, traceback, warnings

warnings.filterwarnings("ignore", category=DeprecationWarning)
warnings.filterwarnings("ignore", category=DeprecationWarning, message=r"(?s).*Pyarrow.*")

target = sys.argv[1]
target_dir = os.path.dirname(os.path.abspath(target))
if target_dir not in sys.path:
    sys.path.insert(0, target_dir)

import kk_ui_bridge

def _kk_input(prompt=""):
    sys.stdout.flush()
    sys.stderr.flush()
    payload = json.dumps(str(prompt), ensure_ascii=False)
    sys.__stdout__.write("\\x00__KK_INPUT_REQ__:" + payload + "\\x00\\n")
    sys.__stdout__.flush()
    line = sys.stdin.readline()
    if line == "":
        raise EOFError("EOF when reading a line")
    return line.rstrip("\\r\\n")

builtins.input = _kk_input

with open(target, "r", encoding="utf-8") as _f:
    _src = _f.read()

_compiled = compile(_src, "main.py", "exec")

def _run_once(widget_values=None, clicked_button=None, reset_session=True, gradio_action=None):
    t0 = time.time()
    if gradio_action:
        kk_ui_bridge.invoke_gradio_handler(gradio_action.get("handlerId"), gradio_action.get("args", []))
    _clicked = clicked_button
    _reset = reset_session
    for _ in range(3):
        _finalize_ui = kk_ui_bridge.install_ui_bridges(
            session_key="local",
            widget_values=widget_values or {},
            clicked_button=_clicked,
            reset_session=_reset,
        )
        try:
            exec(_compiled, {"__name__": "__main__", "__file__": "main.py", "__builtins__": builtins})
            ui_payload = _finalize_ui()
            sys.stdout.flush()
            sys.stderr.flush()
            if ui_payload is not None:
                sys.__stdout__.write("\\x00__KK_UI_EVENT__:" + json.dumps(ui_payload, ensure_ascii=False) + "\\x00\\n")
                sys.__stdout__.write("\\x00__KK_UI_READY__:" + json.dumps({"executionTimeMs": int((time.time() - t0) * 1000)}) + "\\x00\\n")
                sys.__stdout__.flush()
                return True
            return False
        except kk_ui_bridge._KKRerunSignal:
            _clicked = None
            _reset = False
            continue
    return False

try:
    _has_ui = _run_once(reset_session=True)
    while _has_ui:
        _line = sys.stdin.readline()
        if not _line:
            break
        _line = _line.strip()
        if not _line:
            continue
        try:
            _cmd = json.loads(_line)
        except Exception:
            continue
        if _cmd.get("action") == "stop":
            break
        _run_once(
            widget_values=_cmd.get("widgetValues") or {},
            clicked_button=_cmd.get("clickedButton"),
            reset_session=bool(_cmd.get("resetSession", False)),
            gradio_action=_cmd.get("gradioAction"),
        )
except SystemExit:
    raise
except BaseException:
    traceback.print_exc()
    sys.exit(1)
`;

function emitInteractiveEvent(session: InteractiveSession, event: InteractiveEvent): void {
  session.events.push(event);
  for (const listener of session.subscribers) {
    listener(event);
  }
}

function clearInteractiveTimers(session: InteractiveSession): void {
  if (session.computeTimer) {
    clearTimeout(session.computeTimer);
    session.computeTimer = null;
  }
  if (session.idleTimer) {
    clearTimeout(session.idleTimer);
    session.idleTimer = null;
  }
}

function armInteractiveComputeTimer(session: InteractiveSession): void {
  clearInteractiveTimers(session);
  session.computeTimer = setTimeout(() => {
    if (session.finished || session.waitingForInput) return;
    emitInteractiveEvent(session, {
      type: 'stderr',
      text: '\n[Eksekusi dihentikan karena melebihi batas waktu 25 detik tanpa input]\n',
    });
    finishInteractiveSession(session, false, null, true, false);
    try {
      session.child.kill();
    } catch {
      // Ignore kill errors
    }
  }, INTERACTIVE_COMPUTE_TIMEOUT_MS);
}

function armInteractiveIdleTimer(session: InteractiveSession): void {
  clearInteractiveTimers(session);
  session.idleTimer = setTimeout(() => {
    if (session.finished) return;
    emitInteractiveEvent(session, {
      type: 'stderr',
      text: '\n[Sesi dihentikan karena menunggu input terlalu lama]\n',
    });
    finishInteractiveSession(session, false, null, true, false);
    try {
      session.child.kill();
    } catch {
      // Ignore kill errors
    }
  }, INTERACTIVE_INPUT_IDLE_TIMEOUT_MS);
}

function finishInteractiveSession(
  session: InteractiveSession,
  success: boolean,
  exitCode: number | null,
  timedOut: boolean,
  stopped: boolean,
): void {
  if (session.finished) return;
  session.finished = true;
  session.waitingForInput = false;
  clearInteractiveTimers(session);

  if (session.stdoutBuffer.length > 0) {
    const cleanLeftover = session.stdoutBuffer.replaceAll('\x00', '');
    session.stdoutBuffer = '';
    if (cleanLeftover) {
      emitInteractiveEvent(session, { type: 'stdout', text: cleanLeftover });
    }
  }

  emitInteractiveEvent(session, {
    type: 'done',
    success,
    exitCode,
    executionTimeMs: Date.now() - session.startedAt,
    timedOut,
    stopped,
  });

  session.subscribers.clear();
  session.cleanupTimer = setTimeout(() => {
    interactiveSessions.delete(session.id);
    fs.rm(session.dir, { recursive: true, force: true }).catch(() => {});
  }, 60_000);
  session.cleanupTimer.unref?.();
}

function processInteractiveStdoutChunk(session: InteractiveSession, chunkText: string): void {
  session.stdoutBuffer += chunkText;
  const markers = [
    INTERACTIVE_MARKER_PREFIX,
    INTERACTIVE_UI_PREFIX,
    INTERACTIVE_UI_READY_PREFIX,
  ];

  while (session.stdoutBuffer.length > 0) {
    let earliestIdx = -1;
    let matchedPrefix = '';
    for (const prefix of markers) {
      const idx = session.stdoutBuffer.indexOf(prefix);
      if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
        earliestIdx = idx;
        matchedPrefix = prefix;
      }
    }

    if (earliestIdx === -1) {
      const lastNull = session.stdoutBuffer.lastIndexOf('\x00');
      if (lastNull !== -1) {
        const safeText = session.stdoutBuffer.slice(0, lastNull);
        session.stdoutBuffer = session.stdoutBuffer.slice(lastNull);
        if (safeText) {
          emitInteractiveEvent(session, { type: 'stdout', text: safeText });
        }
        break;
      }
      const out = session.stdoutBuffer;
      session.stdoutBuffer = '';
      if (out) {
        emitInteractiveEvent(session, { type: 'stdout', text: out });
      }
      break;
    }

    if (earliestIdx > 0) {
      const before = session.stdoutBuffer.slice(0, earliestIdx);
      session.stdoutBuffer = session.stdoutBuffer.slice(earliestIdx);
      if (before) {
        emitInteractiveEvent(session, { type: 'stdout', text: before });
      }
    }

    const endIdx = session.stdoutBuffer.indexOf('\x00', matchedPrefix.length);
    if (endIdx === -1) {
      break;
    }

    const jsonRaw = session.stdoutBuffer.slice(matchedPrefix.length, endIdx);
    let afterEnd = endIdx + 1;
    if (session.stdoutBuffer.startsWith('\r\n', afterEnd)) {
      afterEnd += 2;
    } else if (session.stdoutBuffer[afterEnd] === '\n') {
      afterEnd += 1;
    }
    session.stdoutBuffer = session.stdoutBuffer.slice(afterEnd);

    if (matchedPrefix === INTERACTIVE_MARKER_PREFIX) {
      let prompt = '';
      try {
        prompt = String(JSON.parse(jsonRaw));
      } catch {
        prompt = '';
      }
      session.waitingForInput = true;
      armInteractiveIdleTimer(session);
      emitInteractiveEvent(session, { type: 'input', prompt });
    } else if (matchedPrefix === INTERACTIVE_UI_PREFIX) {
      try {
        const payload = JSON.parse(jsonRaw);
        emitInteractiveEvent(session, { type: 'ui', payload });
      } catch {
        // Ignore malformed UI payload
      }
    } else if (matchedPrefix === INTERACTIVE_UI_READY_PREFIX) {
      let executionTimeMs = Date.now() - session.startedAt;
      try {
        const parsed = JSON.parse(jsonRaw) as { executionTimeMs?: number };
        if (typeof parsed.executionTimeMs === 'number') {
          executionTimeMs = parsed.executionTimeMs;
        }
      } catch {
        // Use fallback elapsed
      }
      session.waitingForInput = true;
      armInteractiveIdleTimer(session);
      emitInteractiveEvent(session, { type: 'ui_ready', executionTimeMs });
    }
  }
}

export async function startInteractivePythonSession(
  code: string,
  extra: CompileExtraOptions = {},
): Promise<{ sessionId?: string; error?: string }> {
  if (code.length > MAX_CODE_BYTES) {
    return { error: 'Ukuran kode melebihi batas maksimal 50 KB.' };
  }

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'kodesma-int-'));
  const libsDir = await materializeLibraries(
    dir,
    'python',
    extra.enabledLibraries,
    extra.customLibraries,
  );

  const pyFile = path.join(dir, 'main.py');
  const runnerFile = path.join(dir, 'kk_runner.py');
  const bridgeSrcPath = path.resolve(process.cwd(), 'public', 'kk_ui_bridge.py');
  const bridgeDestPath = path.join(dir, 'kk_ui_bridge.py');
  await fs.writeFile(pyFile, code, 'utf-8');
  await fs.writeFile(runnerFile, PYTHON_INTERACTIVE_RUNNER, 'utf-8');
  await fs.copyFile(bridgeSrcPath, bridgeDestPath);

  const pythonBin = resolvePythonExecutable();
  const env = buildProcessEnv(pythonBin, dir, libsDir);

  const child = spawn(pythonBin, ['-u', '-B', runnerFile, pyFile], {
    cwd: dir,
    shell: false,
    windowsHide: true,
    env,
  });

  const sessionId = crypto.randomUUID();
  const session: InteractiveSession = {
    id: sessionId,
    dir,
    child,
    startedAt: Date.now(),
    events: [],
    subscribers: new Set(),
    stdoutBuffer: '',
    totalOutputBytes: 0,
    waitingForInput: false,
    finished: false,
    computeTimer: null,
    idleTimer: null,
    cleanupTimer: null,
  };

  interactiveSessions.set(sessionId, session);
  armInteractiveComputeTimer(session);

  child.stdout.on('data', (chunk: Buffer) => {
    if (session.finished) return;
    if (session.totalOutputBytes >= MAX_INTERACTIVE_STREAM_BYTES) return;
    const text = chunk
      .toString('utf-8')
      .slice(0, MAX_INTERACTIVE_STREAM_BYTES - session.totalOutputBytes);
    session.totalOutputBytes += text.length;
    processInteractiveStdoutChunk(session, text);
  });

  child.stderr.on('data', (chunk: Buffer) => {
    if (session.finished) return;
    const text = cleanDirPrefix(chunk.toString('utf-8'), dir);
    if (text) {
      emitInteractiveEvent(session, { type: 'stderr', text });
    }
  });

  child.on('error', (err) => {
    emitInteractiveEvent(session, { type: 'stderr', text: err.message });
    finishInteractiveSession(session, false, 1, false, false);
  });

  child.on('close', (exitCode) => {
    finishInteractiveSession(session, exitCode === 0, exitCode, false, false);
  });

  return { sessionId };
}

export function subscribeInteractiveSession(
  sessionId: string,
  listener: (event: InteractiveEvent) => void,
): (() => void) | null {
  const session = interactiveSessions.get(sessionId);
  if (!session) return null;

  for (const pastEvent of session.events) {
    listener(pastEvent);
  }
  if (session.finished) {
    return () => {};
  }

  session.subscribers.add(listener);
  return () => {
    session.subscribers.delete(listener);
  };
}

export function sendInteractiveInput(
  sessionId: string,
  inputText: string,
): { ok: boolean; error?: string } {
  const session = interactiveSessions.get(sessionId);
  if (!session) {
    return { ok: false, error: 'Sesi eksekusi tidak ditemukan atau sudah berakhir.' };
  }
  if (session.finished) {
    return { ok: false, error: 'Program sudah selesai berjalan.' };
  }

  session.waitingForInput = false;
  armInteractiveComputeTimer(session);
  try {
    session.child.stdin.write(inputText + '\n');
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal mengirim input ke proses Python.' };
  }
}

export function sendInteractiveUiAction(
  sessionId: string,
  actionPayload: {
    action?: string;
    widgetValues?: Record<string, unknown>;
    clickedButton?: string | null;
    resetSession?: boolean;
    gradioAction?: { handlerId: string; args: unknown[] } | null;
  },
): { ok: boolean; error?: string } {
  const session = interactiveSessions.get(sessionId);
  if (!session) {
    return { ok: false, error: 'Sesi UI tidak ditemukan atau sudah berakhir.' };
  }
  if (session.finished) {
    return { ok: false, error: 'Program UI sudah berhenti.' };
  }

  session.waitingForInput = false;
  armInteractiveComputeTimer(session);
  try {
    session.child.stdin.write(JSON.stringify(actionPayload) + '\n');
    return { ok: true };
  } catch {
    return { ok: false, error: 'Gagal mengirim aksi UI ke Python.' };
  }
}

export function stopInteractiveSession(sessionId: string): { ok: boolean } {
  const session = interactiveSessions.get(sessionId);
  if (!session) return { ok: false };
  if (!session.finished) {
    finishInteractiveSession(session, false, null, false, true);
    try {
      session.child.kill();
    } catch {
      // Ignore kill errors
    }
  }
  return { ok: true };
}
