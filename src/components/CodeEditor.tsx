import React, { useMemo, useRef } from 'react';
import type { DiagnosticItem, Language } from '../types';

interface CodeEditorProps {
  code: string;
  language: Language;
  diagnostics: DiagnosticItem[];
  breakpoints: number[];
  activeDebugLine: number | null;
  editorTheme?: 'light' | 'dark';
  fontSize?: 'sm' | 'base' | 'lg';
  readOnly?: boolean;
  blockClipboard?: boolean;
  onChange: (value: string) => void;
  onToggleBreakpoint: (line: number) => void;
  onClipboardViolation?: (action: string) => void;
}

const PY_KEYWORDS = new Set([
  'def',
  'return',
  'if',
  'elif',
  'else',
  'for',
  'while',
  'in',
  'not',
  'and',
  'or',
  'break',
  'continue',
  'pass',
  'import',
  'from',
  'as',
  'class',
  'try',
  'except',
  'finally',
  'True',
  'False',
  'None',
]);

const PY_BUILTINS = new Set([
  'print',
  'input',
  'int',
  'float',
  'str',
  'len',
  'range',
  'list',
  'map',
  'sum',
  'min',
  'max',
  'round',
  'abs',
  'sorted',
]);

const CPP_KEYWORDS = new Set([
  'int',
  'long',
  'double',
  'float',
  'char',
  'bool',
  'void',
  'string',
  'auto',
  'const',
  'return',
  'if',
  'else',
  'for',
  'while',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'using',
  'namespace',
  'std',
  'true',
  'false',
  'vector',
  'struct',
  'inline',
]);

const CPP_BUILTINS = new Set(['cin', 'cout', 'endl', 'main', 'getline', 'min', 'max', 'sort']);

function highlightLine(
  line: string,
  language: Language,
  isDark: boolean,
): React.ReactNode[] {
  if (!line) return ['\u00A0'];

  if (language === 'cpp' && /^\s*#/.test(line)) {
    return [
      <span key="pp" className={isDark ? 'text-amber-300' : 'text-amber-700 font-medium'}>
        {line}
      </span>,
    ];
  }

  const tokens: React.ReactNode[] = [];
  const regex =
    language === 'python'
      ? /(#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g
      : /(\/\/.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(line.slice(lastIndex, match.index));
    }

    const [full, comment, str, num, ident] = match;
    if (comment) {
      tokens.push(
        <span key={keyIdx++} className={isDark ? 'text-slate-500 italic' : 'text-slate-400 italic'}>
          {full}
        </span>,
      );
    } else if (str) {
      tokens.push(
        <span key={keyIdx++} className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
          {full}
        </span>,
      );
    } else if (num) {
      tokens.push(
        <span key={keyIdx++} className={isDark ? 'text-amber-300' : 'text-orange-700'}>
          {full}
        </span>,
      );
    } else if (ident) {
      const keywords = language === 'python' ? PY_KEYWORDS : CPP_KEYWORDS;
      const builtins = language === 'python' ? PY_BUILTINS : CPP_BUILTINS;
      if (keywords.has(ident)) {
        tokens.push(
          <span
            key={keyIdx++}
            className={isDark ? 'text-sky-400 font-medium' : 'text-blue-700 font-semibold'}
          >
            {full}
          </span>,
        );
      } else if (builtins.has(ident)) {
        tokens.push(
          <span key={keyIdx++} className={isDark ? 'text-indigo-300' : 'text-indigo-700'}>
            {full}
          </span>,
        );
      } else {
        tokens.push(full);
      }
    }

    lastIndex = match.index + full.length;
  }

  if (lastIndex < line.length) {
    tokens.push(line.slice(lastIndex));
  }

  return tokens;
}

export default function CodeEditor({
  code,
  language,
  diagnostics,
  breakpoints,
  activeDebugLine,
  editorTheme = 'light',
  fontSize = 'base',
  readOnly = false,
  blockClipboard = false,
  onChange,
  onToggleBreakpoint,
  onClipboardViolation,
}: CodeEditorProps) {
  const isDark = editorTheme === 'dark';
  const fontClass =
    fontSize === 'sm'
      ? 'text-[12px]'
      : fontSize === 'lg'
        ? 'text-[15px]'
        : 'text-[13.5px]';
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => code.split('\n'), [code]);

  const diagByLine = useMemo(() => {
    const map = new Map<number, DiagnosticItem>();
    for (const d of diagnostics) {
      const existing = map.get(d.line);
      if (!existing || d.severity === 'error') {
        map.set(d.line, d);
      }
    }
    return map;
  }, [diagnostics]);

  const bpSet = useMemo(() => new Set(breakpoints), [breakpoints]);

  const handleScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const top = Math.max(0, ta.scrollTop);
    const left = Math.max(0, ta.scrollLeft);
    if (overlayRef.current) {
      overlayRef.current.scrollTop = top;
      overlayRef.current.scrollLeft = left;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = top;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;

    if (
      blockClipboard &&
      (((e.ctrlKey || e.metaKey) && ['c', 'v', 'x'].includes(e.key.toLowerCase())) ||
        (e.shiftKey && e.key === 'Insert'))
    ) {
      e.preventDefault();
      onClipboardViolation?.(`Shortcut ${e.shiftKey ? 'Shift+Insert' : `Ctrl+${e.key.toUpperCase()}`} diblokir saat ujian`);
      return;
    }

    const ta = e.currentTarget;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;

    if (e.key === 'Tab') {
      e.preventDefault();
      const next = code.slice(0, start) + '    ' + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 4;
      });
      return;
    }

    if (e.key === 'Enter') {
      const currentLineStart = code.lastIndexOf('\n', start - 1) + 1;
      const currentLine = code.slice(currentLineStart, start);
      const indentMatch = currentLine.match(/^(\s*)/);
      let indent = indentMatch ? indentMatch[1] : '';
      const trimmed = currentLine.trim();
      if (
        (language === 'python' && trimmed.endsWith(':')) ||
        (language === 'cpp' && trimmed.endsWith('{'))
      ) {
        indent += '    ';
      }
      e.preventDefault();
      const insertion = '\n' + indent;
      const next = code.slice(0, start) + insertion + code.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + insertion.length;
      });
    }
  };

  return (
    <div
      className={`relative flex h-full min-h-0 w-full overflow-hidden ${
        isDark ? 'bg-[#070B15] text-slate-100' : 'bg-white text-slate-900'
      }`}
    >
      {/* Line Number & Breakpoint Gutter */}
      <div
        ref={gutterRef}
        className={`w-12 shrink-0 select-none overflow-hidden pt-3 pb-40 lg:pb-3 text-right font-mono text-[12.5px] leading-6 ${
          isDark
            ? 'bg-[#070B15] text-slate-600'
            : 'border-r border-slate-200 bg-slate-50/90 text-slate-400'
        }`}
        aria-label="Nomor baris dan breakpoint"
      >
        {lines.map((_, idx) => {
          const lineNum = idx + 1;
          const hasBp = bpSet.has(lineNum);
          const diag = diagByLine.get(lineNum);
          const isDebugHere = activeDebugLine === lineNum;
          return (
            <button
              key={lineNum}
              type="button"
              onClick={() => onToggleBreakpoint(lineNum)}
              title={
                diag
                  ? `Baris ${lineNum}: ${diag.message}`
                  : hasBp
                    ? `Hapus breakpoint di baris ${lineNum}`
                    : `Pasang breakpoint di baris ${lineNum}`
              }
              className={`group flex h-6 w-full items-center justify-between px-2 transition-colors ${
                isDark ? 'hover:bg-slate-800/70' : 'hover:bg-slate-200/70'
              } ${
                isDebugHere
                  ? isDark
                    ? 'bg-sky-500/20 text-sky-300 font-semibold'
                    : 'bg-blue-100 text-blue-800 font-semibold'
                  : ''
              }`}
            >
              <span className="flex h-3 w-3 items-center justify-center">
                {hasBp ? (
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
                ) : diag?.severity === 'error' ? (
                  <span className="h-2 w-2 rounded-sm bg-red-500" />
                ) : diag?.severity === 'warning' ? (
                  <span className="h-2 w-2 rounded-sm bg-amber-500" />
                ) : (
                  <span className="h-2 w-2 rounded-full bg-slate-400 opacity-0 group-hover:opacity-60" />
                )}
              </span>
              <span className="tabular-nums">{lineNum}</span>
            </button>
          );
        })}
      </div>

      {/* Synchronized Highlight Overlay + Editable Textarea */}
      <div className="relative flex-1 overflow-hidden">
        <div
          ref={overlayRef}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 overflow-hidden pt-3 pb-40 lg:pb-3 font-mono ${fontClass} leading-6 whitespace-pre`}
        >
          {lines.map((line, idx) => {
            const lineNum = idx + 1;
            const diag = diagByLine.get(lineNum);
            const isDebugHere = activeDebugLine === lineNum;
            return (
              <div
                key={idx}
                className={`min-h-[24px] px-4 ${
                  isDebugHere
                    ? isDark
                      ? 'bg-sky-500/20'
                      : 'bg-blue-100/80'
                    : diag?.severity === 'error'
                      ? isDark
                        ? 'bg-red-500/15'
                        : 'bg-red-50'
                      : diag?.severity === 'warning'
                        ? isDark
                          ? 'bg-amber-500/10'
                          : 'bg-amber-50/70'
                        : ''
                }`}
              >
                {highlightLine(line, language, isDark)}
              </div>
            );
          })}
        </div>

        <textarea
          ref={textareaRef}
          value={code}
          readOnly={readOnly}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-label={`Editor kode ${language === 'python' ? 'Python' : 'C++'}`}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => {
            if (typeof window !== 'undefined' && window.innerWidth < 1024) {
              window.setTimeout(() => {
                textareaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 260);
            }
          }}
          onScroll={handleScroll}
          onKeyDown={handleKeyDown}
          onPaste={(e) => {
            if (blockClipboard) {
              e.preventDefault();
              onClipboardViolation?.('Percobaan menempel teks (Paste) saat ujian');
            }
          }}
          onDrop={(e) => {
            if (blockClipboard) {
              e.preventDefault();
            }
          }}
          onCopy={(e) => {
            if (blockClipboard) {
              e.preventDefault();
              onClipboardViolation?.('Percobaan menyalin kode (Copy) diblokir');
            }
          }}
          onCut={(e) => {
            if (blockClipboard) {
              e.preventDefault();
              onClipboardViolation?.('Percobaan memotong kode (Cut) diblokir');
            }
          }}
          onContextMenu={(e) => {
            if (blockClipboard) {
              e.preventDefault();
              onClipboardViolation?.('Percobaan membuka klik kanan saat ujian');
            }
          }}
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          className={`code-input ide-scroll relative z-10 h-full w-full resize-none overflow-auto overscroll-auto bg-transparent px-4 pt-3 pb-40 lg:pb-3 font-mono ${fontClass} leading-6 text-transparent outline-none whitespace-pre ${
            isDark ? 'caret-sky-300' : 'caret-blue-700'
          }`}
        />
      </div>
    </div>
  );
}
