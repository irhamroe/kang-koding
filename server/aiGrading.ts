import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { runCode } from './compiler.ts';
import type { Language, TestCase, TestCaseResult } from './types.ts';

/**
 * AI grading helper.
 *
 * Menggunakan Google Gemini untuk membantu guru mengoreksi hasil pekerjaan
 * koding siswa (Ujian, Ulangan/Compiler, dan Tugas Roadmap) dan
 * merekomendasikan nilai berdasarkan ketentuan soal.
 * Jika GEMINI_API_KEY belum diisi atau layanan Gemini tidak terjangkau,
 * sistem otomatis menjalankan evaluasi rubrik & kasus uji lokal agar guru
 * tetap memperoleh rekomendasi nilai yang terukur.
 *
 * Hasil rekomendasi TIDAK otomatis disimpan — guru tetap memutuskan nilai akhir.
 */

export interface AiGradeCriterion {
  label: string;
  score: number;
  maxScore: number;
  note: string;
}

export interface AiGradeResult {
  /** Nilai rekomendasi 0–100. */
  score: number;
  /** Ringkasan penilaian singkat untuk guru. */
  summary: string;
  /** Catatan / umpan balik guru bergaya bahasa natural manusia untuk langsung diterapkan. */
  teacherFeedback: string;
  /** Kelebihan hasil pekerjaan siswa. */
  strengths: string[];
  /** Hal yang perlu diperbaiki / saran. */
  improvements: string[];
  /** Rincian nilai per kriteria. */
  criteria: AiGradeCriterion[];
  /** Nama model atau mesin penilai yang dipakai. */
  model: string;
  /** Sumber analisis: Gemini AI atau evaluator rubrik lokal. */
  mode: 'gemini' | 'local';
  /** Catatan tambahan jika menggunakan fallback lokal. */
  warning?: string;
}

export interface AiGradeInput {
  kategoriTugas?: 'ujian' | 'ulangan' | 'roadmap';
  judul: string;
  bahasa: string;
  deskripsiSoal?: string;
  instruksiSoal?: string[];
  materiSoal?: string;
  sampleInput?: string;
  sampleOutput?: string;
  testCases?: TestCase[];
  testResults?: TestCaseResult[];
  kodeSiswa: string;
  outputSiswa?: string;
  statusEksekusi?: string;
  pelanggaran?: number;
  kkm: number;
  apiKeyOverride?: string;
}

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash'];

export function resolveAiModel(): string {
  const fromEnv = process.env.GEMINI_MODEL?.trim();
  return fromEnv && fromEnv.length > 0 ? fromEnv : DEFAULT_MODEL;
}

export function resolveGeminiApiKey(apiKeyOverride?: string): string {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey) return envKey;
  const overrideKey = apiKeyOverride?.trim();
  return overrideKey || '';
}

export function getAiConfigStatus(apiKeyOverride?: string): {
  configured: boolean;
  source: 'env' | 'settings' | 'none';
  model: string;
} {
  if (process.env.GEMINI_API_KEY?.trim()) {
    return { configured: true, source: 'env', model: resolveAiModel() };
  }
  if (apiKeyOverride?.trim()) {
    return { configured: true, source: 'settings', model: resolveAiModel() };
  }
  return { configured: false, source: 'none', model: resolveAiModel() };
}

export function isAiGradingConfigured(apiKeyOverride?: string): boolean {
  return Boolean(resolveGeminiApiKey(apiKeyOverride));
}

function clampScore(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizeLanguage(bahasa: string, kode: string): Language {
  const low = bahasa.toLowerCase();
  if (low === 'cpp' || low.includes('c++')) return 'cpp';
  if (low === 'python' || low === 'py') return 'python';
  if (kode.includes('#include') || kode.includes('std::') || kode.includes('int main(')) {
    return 'cpp';
  }
  return 'python';
}

function buildPrompt(input: AiGradeInput, executedTests: TestCaseResult[]): string {
  const kkm = Number.isFinite(input.kkm) ? input.kkm : 75;
  const kategoriLabel =
    input.kategoriTugas === 'ujian'
      ? 'Ujian Terjadwal'
      : input.kategoriTugas === 'roadmap'
        ? 'Tugas Modul Roadmap Belajar'
        : 'Ulangan / Praktik Compiler';

  const testCasesBlock =
    input.testCases && input.testCases.length > 0
      ? input.testCases
          .map(
            (tc, i) =>
              `  ${i + 1}. [${tc.label}]\n     input: ${JSON.stringify(tc.input)}\n     expected: ${JSON.stringify(tc.expectedOutput)}`,
          )
          .join('\n')
      : '  (tidak ada kasus uji otomatis)';

  const executedBlock =
    executedTests.length > 0
      ? executedTests
          .map(
            (tr, i) =>
              `  ${i + 1}. [${tr.label}] -> ${tr.passed ? 'LULUS' : 'GAGAL'} | actual: ${JSON.stringify(tr.actualOutput)}${tr.error ? ` | error: ${tr.error}` : ''}`,
          )
          .join('\n')
      : '  (belum dijalankan terhadap kasus uji di server)';

  return `Anda adalah asisten penilai (AI) untuk membantu guru menilai hasil pekerjaan koding siswa.
Tugas Anda: mengoreksi kode siswa dan MEMBERIKAN REKOMENDASI nilai 0–100 berdasarkan KETENTUAN SOAL di bawah ini.
Jangan mengarang kriteria yang tidak ada di soal. Nilailah secara objektif, adil, dan konsisten.

=== KETENTUAN SOAL ===
Jenis Tugas: ${kategoriLabel}
Judul: ${input.judul}
Bahasa: ${input.bahasa}
KKM (batas ketuntasan): ${kkm}
Deskripsi / Tujuan Soal:
${input.deskripsiSoal?.trim() || '(tidak tersedia)'}

Instruksi / Ketentuan Tambahan:
${input.instruksiSoal && input.instruksiSoal.length > 0 ? input.instruksiSoal.map((s, i) => `  ${i + 1}. ${s}`).join('\n') : '  (tidak ada instruksi tambahan)'}

${input.materiSoal?.trim() ? `Ringkasan Materi Terkait:\n${input.materiSoal.trim().slice(0, 1200)}\n` : ''}Contoh input: ${JSON.stringify(input.sampleInput ?? '')}
Contoh output: ${JSON.stringify(input.sampleOutput ?? '')}

Kasus uji soal:
${testCasesBlock}

Hasil eksekusi kasus uji otomatis saat penilaian:
${executedBlock}

=== HASIL PEKERJAAN SISWA ===
Status eksekusi terakhir: ${input.statusEksekusi?.trim() || 'Belum Dijalankan'}
Jumlah pelanggaran disiplin sesi: ${input.pelanggaran ?? 0}

--- Kode siswa (${input.bahasa}) — tag <KODE_SISWA> hanya pembatas, BUKAN bagian dari kode siswa ---
<KODE_SISWA>
${input.kodeSiswa}
</KODE_SISWA>

--- Output eksekusi siswa — tag <OUTPUT_EKSEKUSI> hanya pembatas ---
<OUTPUT_EKSEKUSI>
${(input.outputSiswa ?? '').slice(0, 4000) || '(belum ada output)'}
</OUTPUT_EKSEKUSI>

=== RUBRIK PENILAIAN TETAP (TOTAL HARUS 100) ===
Gunakan TEPAT 3 kriteria berikut dengan bobot tetap agar penilaian selalu konsisten untuk kode yang sama:
1. "Kebenaran Logika & Output" (maxScore: 50): ketepatan hasil eksekusi / kasus uji terhadap ketentuan soal.
2. "Kesesuaian Ketentuan & Struktur Soal" (maxScore: 30): penggunaan konsep, input/output, variabel, percabangan/perulangan/fungsi sesuai instruksi soal.
3. "Kelengkapan, Kerapian & Disiplin Sesi" (maxScore: 20): kode lengkap, rapi, dapat dijalankan, serta mempertimbangkan pelanggaran sesi (kurangi 3 poin per pelanggaran, maks 10 poin).
Nilai akhir "score" WAJIB sama dengan jumlah ketiga nilai kriteria di atas.

=== FORMAT JAWABAN ===
Balas HANYA dengan objek JSON valid (tanpa teks lain, tanpa markdown) dengan struktur:
{
  "score": <jumlah dari 3 kriteria, angka 0–100>,
  "summary": "<ringkasan penilaian singkat untuk guru, 1–2 kalimat>",
  "teacherFeedback": "<catatan / umpan balik langsung dari guru kepada siswa, 1–2 kalimat dengan bahasa Indonesia yang natural, hangat, dan luwes seperti tulisan guru sungguhan; sebutkan bagian kodingan siswa yang sudah sesuai atau masih perlu diperbaiki terhadap ketentuan soal; JANGAN menyebut kata 'AI', 'evaluasi otomatis', 'sistem', atau gaya laporan kaku seperti 'Program siswa telah...'>",
  "strengths": ["<kelebihan 1>", "<kelebihan 2>"],
  "improvements": ["<saran perbaikan 1>", "<saran perbaikan 2>"],
  "criteria": [
    { "label": "Kebenaran Logika & Output", "score": <0–50>, "maxScore": 50, "note": "<catatan singkat>" },
    { "label": "Kesesuaian Ketentuan & Struktur Soal", "score": <0–30>, "maxScore": 30, "note": "<catatan singkat>" },
    { "label": "Kelengkapan, Kerapian & Disiplin Sesi", "score": <0–20>, "maxScore": 20, "note": "<catatan singkat>" }
  ]
}
Gunakan bahasa Indonesia yang sopan dan membangun.`;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(withoutFence);
  } catch {
    const start = withoutFence.indexOf('{');
    const end = withoutFence.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(withoutFence.slice(start, end + 1));
    }
    throw new Error('Respons AI tidak berupa JSON yang valid.');
  }
}

function normalizeCriteria(raw: unknown): AiGradeCriterion[] {
  if (!Array.isArray(raw)) return [];
  const result: AiGradeCriterion[] = [];
  for (let i = 0; i < Math.min(raw.length, 12); i++) {
    const item = raw[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const label = typeof item.label === 'string' ? item.label.trim().slice(0, 120) : '';
    if (!label) continue;
    const maxScore =
      typeof item.maxScore === 'number' && item.maxScore > 0 ? item.maxScore : 100;
    const score =
      typeof item.score === 'number' ? Math.max(0, Math.min(maxScore, item.score)) : 0;
    const note = typeof item.note === 'string' ? item.note.trim().slice(0, 400) : '';
    result.push({ label, score, maxScore, note });
  }
  return result;
}

function normalizeStringList(raw: unknown, maxItems = 8): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .slice(0, maxItems)
    .map((v) => v.trim().slice(0, 500));
}

function buildLocalFallbackEvaluation(
  input: AiGradeInput,
  executedTests: TestCaseResult[],
  warning?: string,
): AiGradeResult {
  const code = input.kodeSiswa.trim();
  const nonEmptyLines = code
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));
  const lang = normalizeLanguage(input.bahasa, code);
  const fullRulesText = `${input.judul} ${input.deskripsiSoal ?? ''} ${(input.instruksiSoal ?? []).join(' ')}`.toLowerCase();

  const strengths: string[] = [];
  const improvements: string[] = [];
  const criteria: AiGradeCriterion[] = [];

  // 1. Ketepatan Output / Kasus Uji (bobot 60 jika ada test case, atau 50 jika tanpa test case)
  const hasTests = executedTests.length > 0;
  let correctnessScore = 0;
  const correctnessMax = 60;

  if (hasTests) {
    const passed = executedTests.filter((t) => t.passed).length;
    correctnessScore = Math.round((passed / executedTests.length) * correctnessMax);
    criteria.push({
      label: 'Kebenaran Output & Kasus Uji',
      score: correctnessScore,
      maxScore: correctnessMax,
      note: `Lulus ${passed} dari ${executedTests.length} kasus uji otomatis.`,
    });
    if (passed === executedTests.length) {
      strengths.push(`Seluruh ${executedTests.length} kasus uji soal terpenuhi dengan tepat.`);
    } else if (passed > 0) {
      strengths.push(`Sebagian kasus uji (${passed}/${executedTests.length}) sudah menghasilkan output benar.`);
      improvements.push(`Periksa kembali ${executedTests.length - passed} kasus uji yang masih gagal agar sesuai format expected output.`);
    } else {
      improvements.push('Output program belum sesuai dengan kasus uji soal; cek logika perhitungan dan format print().');
    }
  } else {
    const statusOk = input.statusEksekusi === 'Sukses';
    const hasOutput = Boolean(input.outputSiswa && input.outputSiswa.trim().length > 0);
    const hasExpectedSample = Boolean(input.sampleOutput && input.sampleOutput.trim().length > 0);
    const sampleMatched =
      hasExpectedSample &&
      hasOutput &&
      input.outputSiswa!.trim().includes(input.sampleOutput!.trim());

    if (sampleMatched) {
      correctnessScore = 58;
      strengths.push('Output siswa sesuai dengan contoh output yang diminta soal.');
    } else if (statusOk && hasOutput) {
      correctnessScore = 46;
      strengths.push('Program berhasil dieksekusi tanpa error dan menghasilkan output.');
    } else if (input.statusEksekusi === 'Error') {
      correctnessScore = 15;
      improvements.push('Program masih mengalami error saat dijalankan; perbaiki sintaks atau runtime error terlebih dahulu.');
    } else {
      correctnessScore = nonEmptyLines.length >= 2 ? 32 : 15;
      improvements.push('Belum ada bukti hasil eksekusi yang lengkap; verifikasi output terhadap ketentuan soal.');
    }
    criteria.push({
      label: 'Kesesuaian Eksekusi & Output Soal',
      score: correctnessScore,
      maxScore: correctnessMax,
      note: sampleMatched
        ? 'Output cocok dengan contoh output soal.'
        : statusOk
          ? 'Berjalan sukses (soal ini tidak memiliki kasus uji otomatis terstruktur).'
          : `Status eksekusi terakhir: ${input.statusEksekusi || 'Belum Dijalankan'}.`,
    });
  }

  // 2. Kesesuaian Konstruksi Kode dengan Ketentuan Soal (bobot 25)
  const rulesMax = 25;
  let rulesScore = 0;
  const matchedConstructs: string[] = [];
  const missingConstructs: string[] = [];

  const usesInput = lang === 'python' ? /\binput\s*\(/.test(code) : /\b(cin|getline)\b/.test(code);
  const usesOutput = lang === 'python' ? /\bprint\s*\(/.test(code) : /\b(cout|printf)\b/.test(code);
  const usesCond = lang === 'python' ? /\b(if|elif|else)\b/.test(code) : /\bif\s*\(/.test(code);
  const usesLoop = lang === 'python' ? /\b(for|while)\b/.test(code) : /\b(for|while)\s*\(/.test(code);
  const usesFunc = lang === 'python' ? /\bdef\s+\w+\s*\(/.test(code) : /\w+\s+\w+\s*\([^)]*\)\s*\{/.test(code);
  const usesList = lang === 'python' ? /\[.*\]|\blist\b|\.append\(/.test(code) : /\[.*\]|vector\s*</.test(code);

  const needsInput = Boolean(input.sampleInput?.trim()) || /\binput\b|baca\b|masukkan\b/.test(fullRulesText);
  const needsCond = /percabangan|if|elif|kondisi|predikat|kelulusan/.test(fullRulesText);
  const needsLoop = /perulangan|loop|for|while|deret|jumlahkan/.test(fullRulesText);
  const needsFunc = /fungsi|def\s|rekursi|faktorial|prosedur/.test(fullRulesText);
  const needsList = /list|daftar|array|rata-rata|statistik/.test(fullRulesText);

  let checksTotal = 1;
  let checksPassed = usesOutput ? 1 : 0;
  if (usesOutput) matchedConstructs.push('output');
  else missingConstructs.push('perintah cetak output');

  if (needsInput) {
    checksTotal++;
    if (usesInput) {
      checksPassed++;
      matchedConstructs.push('pembacaan input');
    } else {
      missingConstructs.push('pembacaan input dinamis');
    }
  }
  if (needsCond) {
    checksTotal++;
    if (usesCond) {
      checksPassed++;
      matchedConstructs.push('percabangan if/else');
    } else {
      missingConstructs.push('struktur percabangan (if/elif/else)');
    }
  }
  if (needsLoop) {
    checksTotal++;
    if (usesLoop) {
      checksPassed++;
      matchedConstructs.push('perulangan');
    } else {
      missingConstructs.push('struktur perulangan (for/while)');
    }
  }
  if (needsFunc) {
    checksTotal++;
    if (usesFunc) {
      checksPassed++;
      matchedConstructs.push('definisi fungsi');
    } else {
      missingConstructs.push('definisi fungsi (def)');
    }
  }
  if (needsList) {
    checksTotal++;
    if (usesList) {
      checksPassed++;
      matchedConstructs.push('struktur list/koleksi');
    } else {
      missingConstructs.push('penggunaan list/array');
    }
  }

  rulesScore = Math.round((checksPassed / checksTotal) * rulesMax);
  criteria.push({
    label: 'Kesesuaian Struktur & Ketentuan Soal',
    score: rulesScore,
    maxScore: rulesMax,
    note:
      missingConstructs.length === 0
        ? `Menggunakan komponen yang sesuai (${matchedConstructs.join(', ')}).`
        : `Perlu melengkapi: ${missingConstructs.join(', ')}.`,
  });
  if (matchedConstructs.length > 0 && missingConstructs.length === 0) {
    strengths.push(`Struktur program sudah menerapkan ketentuan utama soal (${matchedConstructs.join(', ')}).`);
  }
  if (missingConstructs.length > 0) {
    improvements.push(`Pastikan implementasi mencakup ${missingConstructs.join(', ')} sesuai instruksi soal.`);
  }

  // 3. Kerapihan & Kedisiplinan Sesi (bobot 15)
  const qualityMax = 15;
  let qualityScore = nonEmptyLines.length >= 2 ? 15 : nonEmptyLines.length === 1 ? 10 : 0;
  const penalty = Math.min(10, (input.pelanggaran ?? 0) * 3);
  qualityScore = Math.max(0, qualityScore - penalty);
  criteria.push({
    label: 'Kelengkapan Kode & Disiplin Sesi',
    score: qualityScore,
    maxScore: qualityMax,
    note:
      (input.pelanggaran ?? 0) > 0
        ? `Terdapat ${input.pelanggaran} catatan pelanggaran sesi.`
        : 'Kode tertulis rapi dan tanpa pelanggaran disiplin.',
  });
  if ((input.pelanggaran ?? 0) > 0) {
    improvements.push(`Pertimbangkan catatan ${input.pelanggaran} pelanggaran sesi saat menetapkan nilai akhir.`);
  }

  const finalScore = clampScore(correctnessScore + rulesScore + qualityScore);
  if (finalScore < 100 && improvements.length === 0) {
    improvements.push(
      hasTests
        ? 'Periksa kembali detail format output dan efisiensi kode agar mencapai hasil maksimal.'
        : 'Periksa kembali kesesuaian detail format output dengan seluruh ketentuan soal karena soal ini belum memiliki kasus uji otomatis.',
    );
  }
  const statusKkm = finalScore >= (input.kkm || 75) ? 'mencapai KKM' : 'masih di bawah KKM';
  const passedCount = executedTests.filter((t) => t.passed).length;
  const summary = hasTests
    ? `Evaluasi otomatis merekomendasikan nilai ${finalScore} (${statusKkm}) berdasarkan kelulusan ${passedCount}/${executedTests.length} kasus uji dan kesesuaian struktur kode dengan ketentuan soal.`
    : `Evaluasi otomatis merekomendasikan nilai ${finalScore} (${statusKkm}) berdasarkan kelengkapan kode, kesesuaian ketentuan soal, dan hasil eksekusi.`;

  let teacherFeedback: string;
  if (hasTests && passedCount === executedTests.length && missingConstructs.length === 0) {
    teacherFeedback =
      'Mantap! Kodemu sudah berjalan dengan benar dan memenuhi semua ketentuan soal. Pertahankan kerapian serta ketelitianmu ya.';
  } else if (hasTests && passedCount > 0) {
    const missingHint =
      missingConstructs.length > 0
        ? ` serta lengkapi ${missingConstructs.join(' dan ')}`
        : '';
    teacherFeedback = `Usahamu sudah cukup bagus, ${passedCount} dari ${executedTests.length} uji sudah berhasil. Coba periksa kembali logika dan format output untuk kasus lainnya${missingHint} agar sesuai ketentuan soal.`;
  } else if (hasTests && passedCount === 0) {
    const missingHint =
      missingConstructs.length > 0
        ? ` Pastikan juga sudah memakai ${missingConstructs.join(' dan ')} sesuai petunjuk soal.`
        : '';
    teacherFeedback = `Hasil output kodemu belum sesuai dengan yang diminta soal. Coba cek ulang alur logika dan format print-nya ya.${missingHint}`;
  } else if (input.statusEksekusi === 'Error') {
    teacherFeedback =
      'Kodemu masih mengalami error saat dijalankan. Coba periksa kembali penulisan sintaks dan alurnya agar bisa berjalan sesuai ketentuan soal.';
  } else if (missingConstructs.length === 0 && finalScore >= (input.kkm || 75)) {
    teacherFeedback =
      'Bagus, struktur kodinganmu sudah mengikuti ketentuan soal dan dapat berjalan dengan baik. Terus tingkatkan ketelitian saat memeriksa detail output ya.';
  } else if (missingConstructs.length > 0) {
    teacherFeedback = `Dasar kodinganmu sudah mulai terlihat, namun masih perlu melengkapi ${missingConstructs.join(' dan ')} agar benar-benar sesuai dengan ketentuan soal.`;
  } else {
    teacherFeedback =
      'Pekerjaanmu sudah cukup baik, coba periksa kembali kesesuaian hasil output dengan ketentuan soal agar nilaimu makin maksimal.';
  }

  if ((input.pelanggaran ?? 0) > 0) {
    teacherFeedback += ' Ke depannya tetap jaga fokus dan disiplin selama pengerjaan berlangsung ya.';
  }

  return {
    score: finalScore,
    summary,
    teacherFeedback,
    strengths: strengths.slice(0, 4),
    improvements: improvements.slice(0, 4),
    criteria,
    model: 'rubrik-uji-otomatis',
    mode: 'local',
    warning,
  };
}

const AI_GRADE_CACHE_MAX = 500;
const aiGradeCache = new Map<string, AiGradeResult>();

function computeGradeCacheKey(
  input: AiGradeInput,
  executedTests: TestCaseResult[],
  modeKey: string,
): string {
  const payload = JSON.stringify({
    modeKey,
    kategoriTugas: input.kategoriTugas ?? 'ulangan',
    judul: input.judul.trim(),
    bahasa: normalizeLanguage(input.bahasa, input.kodeSiswa),
    deskripsiSoal: (input.deskripsiSoal ?? '').trim(),
    instruksiSoal: input.instruksiSoal ?? [],
    sampleInput: input.sampleInput ?? '',
    sampleOutput: input.sampleOutput ?? '',
    testCases: input.testCases ?? [],
    executedTests: executedTests.map((t) => [t.label, t.passed, t.actualOutput, t.error ?? '']),
    kodeSiswa: input.kodeSiswa.replace(/\r\n/g, '\n').trim(),
    outputSiswa: (input.outputSiswa ?? '').replace(/\r\n/g, '\n').trim(),
    statusEksekusi: input.statusEksekusi ?? '',
    pelanggaran: input.pelanggaran ?? 0,
    kkm: Number.isFinite(input.kkm) ? input.kkm : 75,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function setCachedGrade(key: string, value: AiGradeResult): void {
  if (aiGradeCache.size >= AI_GRADE_CACHE_MAX) {
    const oldest = aiGradeCache.keys().next().value;
    if (oldest) aiGradeCache.delete(oldest);
  }
  aiGradeCache.set(key, structuredClone(value));
}

export async function generateAiGrade(input: AiGradeInput): Promise<AiGradeResult> {
  if (!input.kodeSiswa || !input.kodeSiswa.trim()) {
    throw new Error('Kode siswa kosong sehingga tidak dapat dinilai.');
  }

  const lang = normalizeLanguage(input.bahasa, input.kodeSiswa);
  let executedTests: TestCaseResult[] = Array.isArray(input.testResults) ? input.testResults : [];

  if (
    executedTests.length === 0 &&
    Array.isArray(input.testCases) &&
    input.testCases.length > 0 &&
    !process.env.VERCEL
  ) {
    try {
      const testRun = await runCode(lang, input.kodeSiswa, '', input.testCases);
      if (Array.isArray(testRun.testResults)) {
        executedTests = testRun.testResults;
      }
    } catch {
      // Abaikan jika compiler lokal gagal sementara; lanjutkan analisis kode
    }
  }

  const apiKey = resolveGeminiApiKey(input.apiKeyOverride);
  const cacheKey = computeGradeCacheKey(
    input,
    executedTests,
    apiKey ? `gemini:${resolveAiModel()}` : 'local',
  );
  const cached = aiGradeCache.get(cacheKey);
  if (cached) {
    return structuredClone(cached);
  }

  if (!apiKey) {
    const localResult = buildLocalFallbackEvaluation(
      input,
      executedTests,
      'API Key Gemini belum diisi — menggunakan evaluator rubrik & kasus uji otomatis. Isi GEMINI_API_KEY di .env atau Pengaturan Admin untuk analisis Gemini AI mendalam.',
    );
    setCachedGrade(cacheKey, localResult);
    return localResult;
  }

  const candidateModels = Array.from(new Set([resolveAiModel(), ...FALLBACK_MODELS]));
  let lastError: unknown = null;

  const ai = new GoogleGenAI({ apiKey });
  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: buildPrompt(input, executedTests),
          config: {
            temperature: 0,
            topP: 1,
            topK: 1,
            seed: 42,
            responseMimeType: 'application/json',
          },
        });

        const text = response.text;
        if (!text || !text.trim()) {
          throw new Error('Model AI tidak mengembalikan hasil.');
        }

        const parsed = extractJson(text) as Record<string, unknown>;
        const criteria = normalizeCriteria(parsed.criteria);
        const criteriaMaxTotal = criteria.reduce((acc, c) => acc + c.maxScore, 0);
        const criteriaScoreTotal = criteria.reduce((acc, c) => acc + c.score, 0);
        const rawScore = clampScore(
          typeof parsed.score === 'number' ? parsed.score : Number(parsed.score),
        );
        const score =
          criteria.length > 0 && criteriaMaxTotal === 100
            ? clampScore(criteriaScoreTotal)
            : rawScore;
        const summary =
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim().slice(0, 1200)
            : 'Penilaian selesai berdasarkan ketentuan soal.';
        const teacherFeedback =
          typeof parsed.teacherFeedback === 'string' && parsed.teacherFeedback.trim()
            ? parsed.teacherFeedback.trim().slice(0, 1200)
            : summary;
        const strengths = normalizeStringList(parsed.strengths);
        const improvements = normalizeStringList(parsed.improvements);

        const result: AiGradeResult = {
          score,
          summary,
          teacherFeedback,
          strengths,
          improvements,
          criteria,
          model,
          mode: 'gemini',
        };
        setCachedGrade(cacheKey, result);
        return result;
      } catch (err) {
        lastError = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        const isModelUnavailable =
          errMsg.includes('404') || errMsg.includes('NOT_FOUND') || errMsg.includes('no longer available');
        if (isModelUnavailable) {
          break;
        }
        const isAuthOrQuota =
          errMsg.includes('401') || errMsg.includes('403') || errMsg.includes('API_KEY_INVALID');
        if (isAuthOrQuota || attempt === 1) {
          return buildLocalFallbackEvaluation(
            input,
            executedTests,
            `Gemini AI sedang tidak dapat dijangkau (${errMsg.slice(0, 120)}) — menampilkan rekomendasi evaluator rubrik & kasus uji otomatis.`,
          );
        }
        await new Promise((r) => setTimeout(r, 600));
      }
    }
  }

  const msg = lastError instanceof Error ? lastError.message : String(lastError);
  return buildLocalFallbackEvaluation(
    input,
    executedTests,
    `Gemini AI sedang tidak dapat dijangkau (${msg.slice(0, 120)}) — menampilkan rekomendasi evaluator rubrik & kasus uji otomatis.`,
  );
}
