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

function countUnescapedQuotes(line: string, quote: '"' | "'"): number {
  let count = 0;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === quote) {
      count++;
    }
  }
  return count;
}

function stripCommentsAndStrings(line: string): string {
  let out = '';
  let inQuote: '"' | "'" | null = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inQuote) {
      if (ch === '\\') {
        escaped = true;
      } else if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      inQuote = ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function diagnoseSyntaxLine(lines: string[], lineNo: number): string {
  const idx = lineNo - 1;
  const currRaw = idx >= 0 && idx < lines.length ? lines[idx] : '';
  const prevRaw = idx > 0 && idx - 1 < lines.length ? lines[idx - 1] : '';
  const curr = currRaw.trim();
  const prev = prevRaw.trim();

  // Smart / curly quotes copied from Word/WhatsApp
  if (/[“”‘’]/.test(currRaw) || /[“”‘’]/.test(prevRaw)) {
    return 'Terdapat tanda kutip melengkung (“ ” ‘ ’). Ganti dengan tanda kutip lurus (" atau \').';
  }

  // Check previous line for unclosed brackets/parens or missing colon
  if (prev && !prev.startsWith('#')) {
    const prevClean = stripCommentsAndStrings(prev);
    const openParens = (prevClean.match(/\(/g) ?? []).length - (prevClean.match(/\)/g) ?? []).length;
    const openBrackets = (prevClean.match(/\[/g) ?? []).length - (prevClean.match(/\]/g) ?? []).length;
    const openBraces = (prevClean.match(/\{/g) ?? []).length - (prevClean.match(/\}/g) ?? []).length;
    if (openParens > 0) {
      return `Tanda kurung buka "(" pada baris ${lineNo - 1} belum ditutup dengan ")".`;
    }
    if (openBrackets > 0) {
      return `Tanda kurung siku "[" pada baris ${lineNo - 1} belum ditutup dengan "]".`;
    }
    if (openBraces > 0) {
      return `Tanda kurung kurawal "{" pada baris ${lineNo - 1} belum ditutup dengan "}".`;
    }
    if (/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(prevClean) && !prevClean.trimEnd().endsWith(':')) {
      return `Baris ${lineNo - 1} kurang tanda titik dua ":" di akhir blok pernyataan.`;
    }
  }

  if (curr) {
    // Unclosed string quotes on current line
    const noComment = currRaw.replace(/#.*$/, '');
    if (!noComment.includes('"""') && !noComment.includes("'''")) {
      const dbl = countUnescapedQuotes(noComment, '"');
      const sgl = countUnescapedQuotes(noComment, "'");
      if (dbl % 2 === 1 && sgl % 2 === 0) {
        return 'Tanda kutip ganda (") pada baris ini belum ditutup.';
      }
      if (sgl % 2 === 1 && dbl % 2 === 0) {
        return "Tanda kutip tunggal (') pada baris ini belum ditutup.";
      }
    }

    const clean = stripCommentsAndStrings(curr);

    // Unbalanced parens/brackets/braces on current line
    const pDiff = (clean.match(/\(/g) ?? []).length - (clean.match(/\)/g) ?? []).length;
    if (pDiff > 0) return 'Tanda kurung buka "(" pada baris ini belum ditutup dengan ")".';
    if (pDiff < 0) return 'Terdapat tanda kurung tutup ")" berlebih pada baris ini.';

    const bDiff = (clean.match(/\[/g) ?? []).length - (clean.match(/\]/g) ?? []).length;
    if (bDiff > 0) return 'Tanda kurung siku "[" pada baris ini belum ditutup dengan "]".';
    if (bDiff < 0) return 'Terdapat tanda kurung siku tutup "]" berlebih pada baris ini.';

    const cDiff = (clean.match(/\{/g) ?? []).length - (clean.match(/\}/g) ?? []).length;
    if (cDiff > 0) return 'Tanda kurung kurawal "{" pada baris ini belum ditutup dengan "}".';
    if (cDiff < 0) return 'Terdapat tanda kurung kurawal tutup "}" berlebih pada baris ini.';

    // Missing colon on block header
    if (/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(clean) && !clean.trimEnd().endsWith(':')) {
      return 'Kurang tanda titik dua ":" di akhir pernyataan blok (if/elif/else/for/while/def).';
    }

    // `else` with a condition
    if (/^else\s+[^:\s]/.test(clean)) {
      return 'Kata kunci "else" tidak boleh diikuti kondisi; gunakan "elif <kondisi>:" atau "else:" saja.';
    }

    // Single `=` inside if/elif/while condition
    if (/^(if|elif|while)\b[^=]*(?<![=!<>])=(?!=)/.test(clean)) {
      return 'Menggunakan tanda "=" (penugasan) di dalam kondisi; gunakan "==" untuk membandingkan nilai.';
    }

    // Python 2 style print without parentheses
    if (/^print\s+[^(=]/.test(clean)) {
      return 'Di Python 3, fungsi print wajib memakai tanda kurung, contoh: print("Halo").';
    }

    // Variable name starting with digit or containing space before =
    if (/^\d+[a-zA-Z_]\w*\s*=/.test(clean)) {
      return 'Nama variabel tidak boleh diawali dengan angka.';
    }
    if (/^[a-zA-Z_]\w*\s+[a-zA-Z_]\w*\s*=/.test(clean) && !/^(for|in|not|and|or|return|import|from|global|nonlocal)\b/.test(clean)) {
      return 'Nama variabel tidak boleh mengandung spasi; gunakan garis bawah (_) sebagai pemisah.';
    }
  }

  return 'Penulisan sintaks Python pada baris ini (atau akhir baris sebelumnya) tidak sesuai aturan. Periksa tanda kurung (), titik dua :, tanda kutip, koma, atau spasi.';
}

export function explainPythonErrorCause(
  rawMsg: string,
  code: string,
  lineNo?: number,
): string {
  const msg = rawMsg.trim();
  const lines = code.split(/\r?\n/);

  if (/^(SyntaxError|ParseError)\b/i.test(msg)) {
    return diagnoseSyntaxLine(lines, lineNo ?? 1);
  }
  if (/^(IndentationError|TabError)\b/i.test(msg)) {
    return 'Indentasi (spasi/tab di awal baris) tidak konsisten atau kurang menjorok ke dalam setelah tanda titik dua ":".';
  }
  const nameMatch = msg.match(/NameError:\s*name\s+['"]([^'"]+)['"]\s+is not defined/i);
  if (nameMatch) {
    return `Variabel atau fungsi "${nameMatch[1]}" belum didefinisikan (atau ada salah ketik / perbedaan huruf besar-kecil).`;
  }
  if (/^NameError\b/i.test(msg)) {
    return 'Variabel atau fungsi yang dipanggil belum didefinisikan sebelumnya.';
  }
  if (/^ZeroDivisionError\b/i.test(msg)) {
    return 'Terjadi pembagian dengan angka nol (0), yang tidak diperbolehkan dalam Python.';
  }
  if (/^ValueError\b/i.test(msg)) {
    if (/int\(\)|float\(\)|literal|convert/i.test(msg)) {
      return 'Gagal mengubah teks/input menjadi angka (int/float) karena nilai yang dimasukkan bukan angka yang valid.';
    }
    return 'Nilai yang diberikan ke fungsi atau konversi tidak sesuai dengan format yang diharapkan.';
  }
  if (/^TypeError\b/i.test(msg)) {
    if (/not callable/i.test(msg)) {
      return 'Mencoba memanggil variabel yang bukan fungsi menggunakan tanda kurung "()".';
    }
    if (/positional argument/i.test(msg)) {
      return 'Jumlah argumen yang dikirim saat memanggil fungsi tidak sesuai dengan definisinya.';
    }
    if (/not subscriptable/i.test(msg)) {
      return 'Mencoba mengakses indeks "[...]" pada tipe data yang bukan list/string/dict (misalnya angka).';
    }
    return 'Operasi melibatkan tipe data yang tidak cocok (misalnya menggabungkan teks str dengan angka int/float tanpa konversi str() atau int()).';
  }
  if (/^IndexError\b/i.test(msg)) {
    return 'Nomor indeks yang diakses melebihi jumlah elemen pada list atau string.';
  }
  if (/^KeyError\b/i.test(msg)) {
    return 'Kunci (key) yang dicari tidak ditemukan di dalam dictionary.';
  }
  if (/^AttributeError\b/i.test(msg)) {
    return 'Objek tidak memiliki method/atribut yang dipanggil (periksa ejaan nama method atau tipe datanya).';
  }
  if (/^(ImportError|ModuleNotFoundError)\b/i.test(msg)) {
    return 'Modul/library yang di-import tidak ditemukan atau belum didukung di lingkungan ini.';
  }
  if (/^EOFError\b/i.test(msg)) {
    return 'Program meminta input() tetapi tidak ada lagi data masukan yang tersedia.';
  }
  if (/^RecursionError\b/i.test(msg)) {
    return 'Fungsi memanggil dirinya sendiri terus-menerus tanpa berhenti (periksa kondisi berhenti rekursi).';
  }
  if (/^UnboundLocalError\b/i.test(msg)) {
    return 'Variabel lokal dipakai sebelum diberi nilai awal di dalam fungsi.';
  }
  return '';
}

function formatPythonErrorMessage(
  rawMsg: string,
  code: string,
  traceback?: Array<{ lineno?: number; colno?: number }>,
): string {
  const tb = Array.isArray(traceback) && traceback.length > 0 ? traceback[traceback.length - 1] : undefined;
  const lineMatch = rawMsg.match(/\bon line (\d+)\b/i) ?? rawMsg.match(/\bline (\d+)\b/i);
  const lineNo = tb?.lineno && tb.lineno > 0 ? tb.lineno : lineMatch ? Number(lineMatch[1]) : undefined;
  const colNo = typeof tb?.colno === 'number' && tb.colno >= 0 ? tb.colno : undefined;

  const parts: string[] = [rawMsg.trim()];
  const lines = code.split(/\r?\n/);

  if (lineNo && lineNo >= 1 && lineNo <= lines.length) {
    const lineText = lines[lineNo - 1];
    parts.push(`  Baris ${lineNo}: ${lineText}`);
    if (colNo !== undefined && colNo <= lineText.length) {
      const prefixLen = `  Baris ${lineNo}: `.length;
      parts.push(`${' '.repeat(prefixLen + colNo)}^`);
    }
  }

  const cause = explainPythonErrorCause(rawMsg, code, lineNo);
  if (cause) {
    parts.push(`Penyebab: ${cause}`);
  }

  return `${parts.join('\n')}\n`;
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
      const skErr = err as SkErrorLike;
      const rawMsg =
        err && typeof skErr.toString === 'function'
          ? skErr.toString()
          : String(err);
      const isStopped = cancelled || rawMsg.includes('__KK_STOPPED__');
      if (!isStopped) {
        callbacks.onStderr(formatPythonErrorMessage(rawMsg, code, skErr?.traceback));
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
      const lineNo = tb?.lineno && tb.lineno > 0 ? tb.lineno : 1;
      const errMsg = typeof skErr.toString === 'function' ? skErr.toString() : String(err);
      const cause = explainPythonErrorCause(errMsg, code, lineNo);
      diagnostics.push({
        line: lineNo,
        column: tb?.colno !== undefined ? tb.colno + 1 : 1,
        severity: 'error',
        message: errMsg,
        hint: cause || 'Periksa sintaks Python pada baris yang ditandai.',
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
