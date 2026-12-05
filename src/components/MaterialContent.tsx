import React from 'react';

function renderInlineFormatting(text: string): React.ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] font-semibold text-blue-800"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function renderTextChunk(chunk: string, keyPrefix: string): React.ReactNode[] {
  const lines = chunk.replace(/\r\n/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      nodes.push(
        <h5 key={`${keyPrefix}-h3-${i}`} className="pt-2 text-xs font-bold tracking-wide text-slate-900 uppercase">
          {renderInlineFormatting(line.slice(4))}
        </h5>,
      );
      i++;
      continue;
    }

    if (line.startsWith('## ')) {
      nodes.push(
        <h4
          key={`${keyPrefix}-h2-${i}`}
          className="border-b border-slate-100 pt-3 pb-1 text-sm font-bold text-slate-900"
        >
          {renderInlineFormatting(line.slice(3))}
        </h4>,
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      nodes.push(
        <ul key={`${keyPrefix}-ul-${startIdx}`} className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      nodes.push(
        <ol key={`${keyPrefix}-ol-${startIdx}`} className="list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-700">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('## ') &&
      !lines[i].trim().startsWith('### ') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    nodes.push(
      <p key={`${keyPrefix}-p-${startIdx}`} className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
        {renderInlineFormatting(paraLines.join('\n'))}
      </p>,
    );
  }

  return nodes;
}

export default function MaterialContent({ text }: { text: string }) {
  const segments = text.split(/```(?:python|cpp|py|text)?\r?\n([\s\S]*?)```/g);
  return (
    <div className="space-y-2.5">
      {segments.map((part, idx) => {
        if (idx % 2 === 1) {
          return (
            <pre
              key={`code-${idx}`}
              className="my-2 overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1120] p-3.5 font-mono text-xs leading-relaxed text-sky-200"
            >
              {part.trim()}
            </pre>
          );
        }
        return <React.Fragment key={`txt-${idx}`}>{renderTextChunk(part, `c${idx}`)}</React.Fragment>;
      })}
    </div>
  );
}
