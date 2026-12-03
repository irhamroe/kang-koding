import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { UiNode, UiPreviewPayload } from '../types';

interface UiPreviewPanelProps {
  payload: UiPreviewPayload;
  isUpdating?: boolean;
  onStreamlitAction: (
    nextWidgetValues: Record<string, unknown>,
    clickedButtonId: string | null,
  ) => void;
  onGradioAction: (
    nextWidgetValues: Record<string, unknown>,
    handlerId: string,
    inputIds: string[],
  ) => void;
}

function countComponents(nodes: UiNode[]): number {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.kind === 'columns') {
      for (const col of node.columns) {
        total += countComponents(col);
      }
    } else if (node.kind === 'container') {
      total += countComponents(node.children);
    } else if (node.kind === 'tabs') {
      for (const tabChildren of node.children) {
        total += countComponents(tabChildren);
      }
    }
  }
  return total;
}

function collectInitialValues(nodes: UiNode[], out: Record<string, unknown>) {
  for (const node of nodes) {
    if (
      node.kind === 'text_input' ||
      node.kind === 'text_area' ||
      node.kind === 'number_input' ||
      node.kind === 'slider' ||
      node.kind === 'selectbox' ||
      node.kind === 'radio' ||
      node.kind === 'checkbox'
    ) {
      out[node.id] = node.value;
    } else if (node.kind === 'columns') {
      for (const col of node.columns) {
        collectInitialValues(col, out);
      }
    } else if (node.kind === 'container') {
      collectInitialValues(node.children, out);
    } else if (node.kind === 'tabs') {
      for (const tabChildren of node.children) {
        collectInitialValues(tabChildren, out);
      }
    }
  }
}

export default function UiPreviewPanel({
  payload,
  isUpdating = false,
  onStreamlitAction,
  onGradioAction,
}: UiPreviewPanelProps) {
  const initialWidgetValues = useMemo(() => {
    const map: Record<string, unknown> = {};
    collectInitialValues(payload.components, map);
    return map;
  }, [payload]);

  const [widgetValues, setWidgetValues] = useState<Record<string, unknown>>(initialWidgetValues);
  const [activeTabs, setActiveTabs] = useState<Record<string, number>>({});
  const [openExpanders, setOpenExpanders] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setWidgetValues((prev) => ({ ...prev, ...initialWidgetValues }));
  }, [initialWidgetValues]);

  const componentCount = useMemo(() => countComponents(payload.components), [payload.components]);
  const isGradio = payload.framework === 'gradio';
  const isChart = payload.framework === 'chart';

  const setFieldValue = (id: string, val: unknown, triggerImmediateRerun = false) => {
    const next = { ...widgetValues, [id]: val };
    setWidgetValues(next);
    if (triggerImmediateRerun && !isGradio) {
      onStreamlitAction(next, null);
    }
  };

  const handleButtonPress = (node: Extract<UiNode, { kind: 'button' }>) => {
    if (node.handlerId) {
      const args = (node.inputIds ?? []).map((inputId) => widgetValues[inputId]);
      onGradioAction(widgetValues, node.handlerId, node.inputIds ?? []);
      void args;
      return;
    }
    if (!isGradio) {
      onStreamlitAction(widgetValues, node.id);
    }
  };

  const renderNode = (node: UiNode): React.ReactNode => {
    switch (node.kind) {
      case 'title':
        return (
          <h2 key={node.id} className="text-xl font-bold tracking-tight text-slate-900">
            {node.text}
          </h2>
        );
      case 'header':
        return (
          <h3 key={node.id} className="pt-1 text-lg font-bold tracking-tight text-slate-900">
            {node.text}
          </h3>
        );
      case 'subheader':
        return (
          <h4 key={node.id} className="pt-1 text-[15px] font-bold text-slate-900">
            {node.text}
          </h4>
        );
      case 'text':
      case 'markdown':
        return (
          <p key={node.id} className="text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">
            {node.text}
          </p>
        );
      case 'caption':
        return (
          <p key={node.id} className="text-xs text-slate-500">
            {node.text}
          </p>
        );
      case 'code':
        return (
          <pre
            key={node.id}
            className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-xs text-slate-100"
          >
            {node.code}
          </pre>
        );
      case 'divider':
        return <hr key={node.id} className="border-slate-200" />;
      case 'alert': {
        const cls =
          node.variant === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : node.variant === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-800'
              : node.variant === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-sky-200 bg-sky-50 text-sky-800';
        return (
          <div key={node.id} className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>
            {node.text}
          </div>
        );
      }
      case 'metric':
        return (
          <div
            key={node.id}
            className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs"
          >
            <p className="text-xs font-medium text-slate-500">{node.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">
              {node.value}
            </p>
            {node.delta && (
              <p
                className={`mt-1 text-xs font-semibold ${
                  node.delta.trim().startsWith('-') ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {node.delta}
              </p>
            )}
          </div>
        );
      case 'table':
        return (
          <div
            key={node.id}
            className="overflow-x-auto rounded-xl border border-slate-200 bg-white"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  {node.columns.map((col, idx) => (
                    <th key={idx} className="px-3.5 py-2.5 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {node.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/80">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3.5 py-2 text-slate-800 whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {node.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={Math.max(1, node.columns.length)}
                      className="px-3.5 py-4 text-center text-slate-400"
                    >
                      (Tabel kosong)
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );
      case 'json':
        return (
          <pre
            key={node.id}
            className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800"
          >
            {JSON.stringify(node.value, null, 2)}
          </pre>
        );
      case 'image':
        return (
          <div key={node.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
            <img
              src={node.src}
              alt={node.caption || 'Visualisasi Grafik Python'}
              className="mx-auto max-h-[380px] w-auto rounded-lg object-contain"
            />
            {node.caption && (
              <p className="mt-1.5 text-center text-xs text-slate-500">{node.caption}</p>
            )}
          </div>
        );
      case 'columns': {
        const colGridClass =
          node.columns.length === 2
            ? 'sm:grid-cols-2'
            : node.columns.length === 3
              ? 'sm:grid-cols-3'
              : node.columns.length >= 4
                ? 'sm:grid-cols-2 lg:grid-cols-4'
                : 'grid-cols-1';
        return (
          <div key={node.id} className={`grid grid-cols-1 gap-3 ${colGridClass}`}>
            {node.columns.map((colChildren, idx) => (
              <div key={idx} className="space-y-3">
                {colChildren.map((child) => renderNode(child))}
              </div>
            ))}
          </div>
        );
      }
      case 'container': {
        if (node.variant === 'expander') {
          const isOpen = openExpanders[node.id] ?? false;
          return (
            <div key={node.id} className="rounded-xl border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setOpenExpanders((prev) => ({ ...prev, [node.id]: !isOpen }))}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                <span>{node.title || 'Detail'}</span>
                {isOpen ? (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                )}
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-slate-100 p-4">
                  {node.children.map((c) => renderNode(c))}
                </div>
              )}
            </div>
          );
        }
        if (!node.title && node.children.length === 0) {
          return null;
        }
        return (
          <div
            key={node.id}
            className={`space-y-3 rounded-xl border p-4 ${
              node.variant === 'sidebar'
                ? 'border-slate-200 bg-slate-50/90'
                : 'border-slate-200 bg-white'
            }`}
          >
            {node.title && (
              <p className="text-xs font-bold tracking-wider text-slate-500 uppercase">
                {node.title}
              </p>
            )}
            <div
              className={
                node.variant === 'row'
                  ? 'grid grid-cols-1 gap-3 sm:grid-cols-2'
                  : 'space-y-3'
              }
            >
              {node.children.map((c) => renderNode(c))}
            </div>
          </div>
        );
      }
      case 'tabs': {
        const activeIdx = activeTabs[node.id] ?? 0;
        return (
          <div key={node.id} className="space-y-3">
            <div className="flex gap-2 border-b border-slate-200">
              {node.labels.map((lbl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveTabs((prev) => ({ ...prev, [node.id]: idx }))}
                  className={`border-b-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeIdx === idx
                      ? 'border-[#FF4B4B] text-[#FF4B4B]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {(node.children[activeIdx] ?? []).map((c) => renderNode(c))}
            </div>
          </div>
        );
      }
      case 'text_input':
        return (
          <div key={node.id}>
            <label className="block text-xs font-semibold text-slate-700">{node.label}</label>
            <input
              type="text"
              value={String(widgetValues[node.id] ?? node.value ?? '')}
              placeholder={node.placeholder}
              onChange={(e) => setFieldValue(node.id, e.target.value, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isGradio) {
                  e.preventDefault();
                  onStreamlitAction(widgetValues, null);
                }
              }}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4B4B] focus:outline-none focus:ring-2 focus:ring-[#FF4B4B]/20"
            />
          </div>
        );
      case 'text_area':
        return (
          <div key={node.id}>
            <label className="block text-xs font-semibold text-slate-700">{node.label}</label>
            <textarea
              rows={3}
              value={String(widgetValues[node.id] ?? node.value ?? '')}
              placeholder={node.placeholder}
              onChange={(e) => setFieldValue(node.id, e.target.value, false)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#FF4B4B] focus:outline-none focus:ring-2 focus:ring-[#FF4B4B]/20"
            />
          </div>
        );
      case 'number_input':
        return (
          <div key={node.id}>
            <label className="block text-xs font-semibold text-slate-700">{node.label}</label>
            <input
              type="number"
              min={node.min}
              max={node.max}
              step={node.step ?? 'any'}
              value={String(widgetValues[node.id] ?? node.value ?? 0)}
              onChange={(e) => setFieldValue(node.id, e.target.value, false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !isGradio) {
                  e.preventDefault();
                  onStreamlitAction(widgetValues, null);
                }
              }}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4B4B] focus:outline-none focus:ring-2 focus:ring-[#FF4B4B]/20"
            />
          </div>
        );
      case 'slider':
        return (
          <div key={node.id}>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>{node.label}</span>
              <span className="font-mono text-[#FF4B4B]">
                {String(widgetValues[node.id] ?? node.value)}
              </span>
            </div>
            <input
              type="range"
              min={node.min}
              max={node.max}
              step={node.step ?? 1}
              value={Number(widgetValues[node.id] ?? node.value)}
              onChange={(e) => setFieldValue(node.id, Number(e.target.value), false)}
              onMouseUp={() => !isGradio && onStreamlitAction(widgetValues, null)}
              onTouchEnd={() => !isGradio && onStreamlitAction(widgetValues, null)}
              className="mt-1.5 w-full accent-[#FF4B4B]"
            />
          </div>
        );
      case 'selectbox':
        return (
          <div key={node.id}>
            <label className="block text-xs font-semibold text-slate-700">{node.label}</label>
            <select
              value={String(widgetValues[node.id] ?? node.value ?? '')}
              onChange={(e) => setFieldValue(node.id, e.target.value, true)}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#FF4B4B] focus:outline-none focus:ring-2 focus:ring-[#FF4B4B]/20"
            >
              {node.options.map((opt, idx) => (
                <option key={idx} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        );
      case 'radio':
        return (
          <div key={node.id}>
            <p className="text-xs font-semibold text-slate-700">{node.label}</p>
            <div className="mt-1.5 flex flex-wrap gap-3">
              {node.options.map((opt, idx) => {
                const checked = String(widgetValues[node.id] ?? node.value) === opt;
                return (
                  <label
                    key={idx}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-800"
                  >
                    <input
                      type="radio"
                      name={node.id}
                      checked={checked}
                      onChange={() => setFieldValue(node.id, opt, true)}
                      className="accent-[#FF4B4B]"
                    />
                    <span>{opt}</span>
                  </label>
                );
              })}
            </div>
          </div>
        );
      case 'checkbox':
        return (
          <label
            key={node.id}
            className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800"
          >
            <input
              type="checkbox"
              checked={Boolean(widgetValues[node.id] ?? node.value)}
              onChange={(e) => setFieldValue(node.id, e.target.checked, true)}
              className="h-4 w-4 rounded accent-[#FF4B4B]"
            />
            <span>{node.label}</span>
          </label>
        );
      case 'button':
        return (
          <button
            key={node.id}
            type="button"
            disabled={isUpdating}
            onClick={() => handleButtonPress(node)}
            className={`inline-flex h-9 items-center justify-center rounded-lg px-4 text-xs font-semibold text-white shadow-xs transition-colors disabled:opacity-60 ${
              isGradio
                ? 'bg-[#F97316] hover:bg-[#EA580C]'
                : 'bg-[#FF4B4B] hover:bg-[#EB3B3B]'
            }`}
          >
            {isUpdating ? 'Memproses...' : node.label}
          </button>
        );
      case 'output_box':
        return (
          <div
            key={node.id}
            className="rounded-xl border border-slate-200 bg-slate-50 p-3.5"
          >
            <p className="text-xs font-semibold text-slate-500">{node.label}</p>
            {node.table ? (
              <div className="mt-2">
                {renderNode({ id: `${node.id}-tbl`, kind: 'table', ...node.table })}
              </div>
            ) : node.image ? (
              <img
                src={node.image}
                alt={node.label}
                className="mt-2 max-h-72 rounded-lg object-contain"
              />
            ) : (
              <p className="mt-1.5 min-h-[24px] font-mono text-sm text-slate-900 whitespace-pre-wrap">
                {node.value || '-'}
              </p>
            )}
          </div>
        );
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg">
      {/* Preview Top Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 py-2.5">
        <span
          className={`inline-flex items-center rounded-md px-2.5 py-1 text-[10px] font-bold tracking-wider uppercase ${
            isGradio
              ? 'bg-orange-50 text-orange-600'
              : isChart
                ? 'bg-sky-50 text-sky-700'
                : 'bg-rose-50 text-rose-600'
          }`}
        >
          {isGradio
            ? 'Gradio Interactive Preview'
            : isChart
              ? 'Matplotlib / Chart Preview'
              : 'Streamlit Interactive Preview'}
        </span>

        <span className="text-[11px] font-medium text-slate-400">
          {componentCount} komponen
        </span>
      </div>

      {/* Rendered Components Body */}
      <div className="space-y-3.5 p-5">
        {payload.components.map((node) => renderNode(node))}
      </div>
    </div>
  );
}
