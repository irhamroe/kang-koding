import { Check, RefreshCw, Sparkles } from 'lucide-react';

export interface AiGradeCriterion {
  label: string;
  score: number;
  maxScore: number;
  note: string;
}

export interface AiGradeRecommendation {
  score: number;
  summary: string;
  teacherFeedback?: string;
  strengths: string[];
  improvements: string[];
  criteria: AiGradeCriterion[];
  model: string;
  mode?: 'gemini' | 'local';
  warning?: string;
}

interface AiGradingPanelProps {
  title?: string;
  description?: string;
  kkm: number;
  loading: boolean;
  error: string | null;
  recommendation: AiGradeRecommendation | null;
  onAnalyze: () => void;
  onApply: () => void;
  applyLabel?: string;
  applying?: boolean;
}

export default function AiGradingPanel({
  title = 'Rekomendasi Nilai AI',
  description = 'Minta AI mengoreksi kode siswa dan merekomendasikan nilai berdasarkan ketentuan soal. Rekomendasi tidak otomatis tersimpan — Anda tetap menentukan nilai akhir.',
  kkm,
  loading,
  error,
  recommendation,
  onAnalyze,
  onApply,
  applyLabel = 'Terapkan ke Nilai',
  applying = false,
}: AiGradingPanelProps) {
  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-violet-800 uppercase">
          <Sparkles className="h-4 w-4 text-violet-600" aria-hidden="true" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm hover:bg-violet-700 disabled:bg-violet-300"
        >
          {loading ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Menganalisis...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{recommendation ? 'Ulangi Analisis AI' : 'Analisis dengan AI'}</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <p className="mt-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {!recommendation && !error && !loading && (
        <p className="mt-2.5 text-xs text-slate-600">{description}</p>
      )}

      {recommendation && (
        <div className="mt-3 space-y-3">
          {recommendation.warning && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              {recommendation.warning}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-violet-200 bg-white px-3.5 py-2.5">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-violet-700">
                {recommendation.score}
              </span>
              <span className="text-[11px] font-medium text-slate-500">/ 100</span>
            </div>
            <span
              className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                recommendation.score >= kkm
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {recommendation.score >= kkm ? 'Tuntas (≥ KKM)' : 'Belum Tuntas (< KKM)'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {recommendation.mode === 'gemini' ? 'Gemini AI' : 'Rubrik Otomatis'} · {recommendation.model}
            </span>
            <button
              type="button"
              onClick={onApply}
              disabled={applying}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-violet-700 hover:bg-violet-50 disabled:opacity-60"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{applying ? 'Menyimpan...' : applyLabel}</span>
            </button>
          </div>

          {recommendation.summary && (
            <p className="rounded-lg border border-violet-100 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
              {recommendation.summary}
            </p>
          )}

          {recommendation.criteria.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-violet-200 bg-white">
              <table className="w-full text-left text-xs">
                <thead className="bg-violet-100/60 text-[10px] font-bold tracking-wider text-violet-800 uppercase">
                  <tr>
                    <th className="px-3 py-1.5">Kriteria</th>
                    <th className="px-3 py-1.5 text-center">Nilai</th>
                    <th className="px-3 py-1.5">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recommendation.criteria.map((c, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5 font-medium text-slate-700">{c.label}</td>
                      <td className="px-3 py-1.5 text-center font-mono font-semibold text-violet-700">
                        {c.score}/{c.maxScore}
                      </td>
                      <td className="px-3 py-1.5 text-slate-600">{c.note || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
              <p className="mb-1 text-[10px] font-bold tracking-wider text-emerald-700 uppercase">
                Kelebihan
              </p>
              {recommendation.strengths.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                  {recommendation.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500">
                  Belum ada kelebihan menonjol yang tercatat pada kode ini.
                </p>
              )}
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
              <p className="mb-1 text-[10px] font-bold tracking-wider text-amber-700 uppercase">
                Perlu Diperbaiki
              </p>
              {recommendation.improvements.length > 0 ? (
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-700">
                  {recommendation.improvements.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-600">
                  Tidak ada kekurangan signifikan — kode sudah memenuhi ketentuan soal dengan baik.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
