import ExcelJS from 'exceljs';
import type { ActivityLogEntry, CodeSubmission, ExamStatus, Language, LearningModule, StudentRecord } from './types.ts';

function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Prevent CSV/Excel formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (/[",\r\n;]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function parseCsvLines(content: string): string[][] {
  const cleaned = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = cleaned.split('\n')[0] ?? '';
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(current.trim());
        current = '';
      } else if (ch === '\n') {
        row.push(current.trim());
        if (row.some((c) => c.length > 0)) {
          rows.push(row);
        }
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }

  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

export interface ParsedStudentRow {
  nis: string;
  nama: string;
  kelas: string;
  bahasa?: Language;
  nilai?: number | null;
  status?: ExamStatus;
}

function normalizeLanguage(raw: string): Language {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('c++') || lower === 'cpp' || lower === 'c') return 'cpp';
  return 'python';
}

function normalizeStatus(raw: string, nilai: number | null | undefined): ExamStatus {
  const lower = raw.trim().toLowerCase();
  if (lower.includes('dihentikan') || lower.includes('pelanggaran')) {
    return 'Dihentikan (Pelanggaran)';
  }
  if (lower.includes('selesai') || lower.includes('lulus')) return 'Selesai';
  if (lower.includes('sedang')) return 'Sedang Ujian';
  if (typeof nilai === 'number' && !Number.isNaN(nilai)) return 'Selesai';
  return 'Belum Ujian';
}

function mapTableRowsToStudents(table: string[][]): ParsedStudentRow[] {
  if (table.length === 0) return [];

  const header = table[0].map((h) => h.toLowerCase().trim());
  const findCol = (keywords: string[], fallback: number): number => {
    const idx = header.findIndex((h) => keywords.some((k) => h.includes(k)));
    return idx >= 0 ? idx : fallback;
  };

  const hasHeader = header.some(
    (h) => h.includes('nis') || h.includes('nama') || h.includes('kelas') || h.includes('student'),
  );

  const nisIdx = hasHeader ? findCol(['nis', 'id', 'nomor'], 0) : 0;
  const namaIdx = hasHeader ? findCol(['nama', 'name', 'siswa'], 1) : 1;
  const kelasIdx = hasHeader ? findCol(['kelas', 'class', 'rombel'], 2) : 2;
  const bahasaIdx = hasHeader ? findCol(['bahasa', 'lang', 'pemrograman'], -1) : 3;
  const nilaiIdx = hasHeader ? findCol(['nilai', 'skor', 'score', 'grade'], -1) : 4;
  const statusIdx = hasHeader ? findCol(['status'], -1) : 5;

  const startRow = hasHeader ? 1 : 0;
  const parsed: ParsedStudentRow[] = [];

  for (let i = startRow; i < table.length; i++) {
    const cells = table[i];
    const nis = (cells[nisIdx] ?? '').trim();
    const nama = (cells[namaIdx] ?? '').trim();
    const kelas = (cells[kelasIdx] ?? 'X-A').trim() || 'X-A';

    if (!nis || !nama) continue;

    const rawBahasa = bahasaIdx >= 0 ? (cells[bahasaIdx] ?? '') : '';
    const rawNilai = nilaiIdx >= 0 ? (cells[nilaiIdx] ?? '').trim() : '';
    const rawStatus = statusIdx >= 0 ? (cells[statusIdx] ?? '') : '';

    let nilai: number | null | undefined = undefined;
    if (rawNilai !== '' && rawNilai !== '-') {
      const num = Number(rawNilai.replace(',', '.'));
      if (!Number.isNaN(num)) {
        nilai = Math.max(0, Math.min(100, Math.round(num)));
      }
    }

    parsed.push({
      nis,
      nama,
      kelas,
      bahasa: rawBahasa ? normalizeLanguage(rawBahasa) : 'python',
      nilai,
      status: rawStatus ? normalizeStatus(rawStatus, nilai) : undefined,
    });
  }

  return parsed;
}

export async function parseStudentsFile(
  fileName: string,
  buffer: Buffer,
): Promise<ParsedStudentRow[]> {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.xlsx')) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) return [];

    const table: string[][] = [];
    worksheet.eachRow((row) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        const val = cell.text ?? (cell.value !== null && cell.value !== undefined ? String(cell.value) : '');
        cells[colNumber - 1] = val.trim();
      });
      if (cells.some((c) => c && c.length > 0)) {
        table.push(cells.map((c) => c ?? ''));
      }
    });
    return mapTableRowsToStudents(table);
  }

  // CSV fallback
  const text = buffer.toString('utf-8');
  const table = parseCsvLines(text);
  return mapTableRowsToStudents(table);
}

function computeExportGrades(s: StudentRecord, modules: LearningModule[]) {
  const graded: number[] = [];
  for (const mod of modules) {
    const g = s.moduleGrades?.[mod.id];
    if (typeof g === 'number' && !Number.isNaN(g)) graded.push(g);
  }
  const totalMods = modules.length;
  const avgModules =
    graded.length > 0 && totalMods > 0
      ? Math.round((graded.reduce((a, b) => a + b, 0) / totalMods) * 10) / 10
      : null;
  const examScore = typeof s.nilai === 'number' && !Number.isNaN(s.nilai) ? s.nilai : null;
  const finalScore =
    avgModules === null && examScore === null
      ? null
      : Math.round((((avgModules ?? 0) + (examScore ?? 0)) / 2) * 10) / 10;
  return { avgModules, examScore, finalScore };
}

export function buildStudentsCsv(
  students: StudentRecord[],
  modules: LearningModule[] = [],
): Buffer {
  const sortedModules = [...modules].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const headers = [
    'NIS',
    'Nama Lengkap',
    'Kelas',
    'Bahasa',
    ...sortedModules.map((m, idx) => `M${idx + 1} - ${m.title}`),
    'Rata-Rata Modul',
    'Nilai Ujian',
    'Nilai Akhir',
    'Pelanggaran',
    'Status Ujian',
    'Paket Ujian',
    'Waktu Selesai',
  ];
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];

  for (const s of students) {
    const { avgModules, examScore, finalScore } = computeExportGrades(s, sortedModules);
    lines.push(
      [
        escapeCsvCell(s.nis),
        escapeCsvCell(s.nama),
        escapeCsvCell(s.kelas),
        escapeCsvCell(s.bahasa === 'cpp' ? 'C++' : 'Python'),
        ...sortedModules.map((m) => {
          const g = s.moduleGrades?.[m.id];
          return escapeCsvCell(typeof g === 'number' && !Number.isNaN(g) ? g : '-');
        }),
        escapeCsvCell(avgModules !== null ? avgModules : '-'),
        escapeCsvCell(examScore !== null ? examScore : '-'),
        escapeCsvCell(finalScore !== null ? finalScore : '-'),
        escapeCsvCell(s.pelanggaran),
        escapeCsvCell(s.status),
        escapeCsvCell(s.paketUjian ?? '-'),
        escapeCsvCell(s.waktuSelesai ? new Date(s.waktuSelesai).toLocaleString('id-ID') : '-'),
      ].join(','),
    );
  }

  // UTF-8 BOM for clean Excel opening in Indonesia
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}

export async function buildStudentsXlsx(
  students: StudentRecord[],
  modules: LearningModule[] = [],
): Promise<Buffer> {
  const sortedModules = [...modules].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'KodeSMA';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Rekap Nilai Siswa');
  sheet.columns = [
    { header: 'NIS', key: 'nis', width: 14 },
    { header: 'Nama Lengkap', key: 'nama', width: 28 },
    { header: 'Kelas', key: 'kelas', width: 14 },
    { header: 'Bahasa', key: 'bahasa', width: 12 },
    ...sortedModules.map((_m, idx) => ({
      header: `M${idx + 1}`,
      key: `mod_${idx}`,
      width: 10,
    })),
    { header: 'Rata-Rata Modul', key: 'avgModules', width: 16 },
    { header: 'Nilai Ujian', key: 'examScore', width: 13 },
    { header: 'Nilai Akhir', key: 'finalScore', width: 13 },
    { header: 'Pelanggaran', key: 'pelanggaran', width: 14 },
    { header: 'Status Ujian', key: 'status', width: 26 },
    { header: 'Paket Ujian', key: 'paket', width: 32 },
    { header: 'Waktu Selesai', key: 'waktu', width: 22 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E293B' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 24;

  for (const s of students) {
    const { avgModules, examScore, finalScore } = computeExportGrades(s, sortedModules);
    const modCols: Record<string, string | number> = {};
    sortedModules.forEach((m, idx) => {
      const g = s.moduleGrades?.[m.id];
      modCols[`mod_${idx}`] = typeof g === 'number' && !Number.isNaN(g) ? g : '-';
    });
    sheet.addRow({
      nis: sanitizeSpreadsheetCell(s.nis),
      nama: sanitizeSpreadsheetCell(s.nama),
      kelas: sanitizeSpreadsheetCell(s.kelas),
      bahasa: s.bahasa === 'cpp' ? 'C++' : 'Python',
      ...modCols,
      avgModules: avgModules !== null ? avgModules : '-',
      examScore: examScore !== null ? examScore : '-',
      finalScore: finalScore !== null ? finalScore : '-',
      pelanggaran: s.pelanggaran,
      status: sanitizeSpreadsheetCell(s.status),
      paket: sanitizeSpreadsheetCell(s.paketUjian ?? '-'),
      waktu: s.waktuSelesai ? new Date(s.waktuSelesai).toLocaleString('id-ID') : '-',
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildTemplateCsv(): Buffer {
  const lines = [
    'NIS,Nama Lengkap,Kelas,Bahasa',
    '2026101,Nadia Kusuma Putri,XII IPA 1,Python',
    '2026102,Raka Pratama Putra,XII IPA 1,C++',
    '2026103,Siti Rahmawati,XI IPA 2,Python',
  ];
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}

export async function buildTemplateXlsx(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Template Siswa');
  sheet.columns = [
    { header: 'NIS', key: 'nis', width: 14 },
    { header: 'Nama Lengkap', key: 'nama', width: 28 },
    { header: 'Kelas', key: 'kelas', width: 14 },
    { header: 'Bahasa', key: 'bahasa', width: 12 },
  ];
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1D4ED8' },
  };
  sheet.addRow({ nis: '2026101', nama: 'Nadia Kusuma Putri', kelas: 'XII IPA 1', bahasa: 'Python' });
  sheet.addRow({ nis: '2026102', nama: 'Raka Pratama Putra', kelas: 'XII IPA 1', bahasa: 'C++' });
  sheet.addRow({ nis: '2026103', nama: 'Siti Rahmawati', kelas: 'XI IPA 2', bahasa: 'Python' });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export function buildLogsCsv(logs: ActivityLogEntry[]): Buffer {
  const headers = ['Waktu', 'NIS', 'Nama Siswa', 'Kelas', 'Aktivitas', 'Tingkat', 'Detail'];
  const lines = [headers.join(',')];
  for (const log of logs) {
    lines.push(
      [
        escapeCsvCell(new Date(log.timestamp).toLocaleString('id-ID')),
        escapeCsvCell(log.nis),
        escapeCsvCell(log.nama),
        escapeCsvCell(log.kelas),
        escapeCsvCell(log.aktivitas),
        escapeCsvCell(log.tingkat),
        escapeCsvCell(log.detail),
      ].join(','),
    );
  }
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}

export function buildSubmissionsCsv(submissions: CodeSubmission[]): Buffer {
  const headers = [
    'Waktu Kirim',
    'NISN',
    'Nama Siswa',
    'Kelas',
    'Judul',
    'Status',
    'Pelanggaran',
    'Nilai Guru',
    'Catatan Guru',
    'Kode Program',
    'Output',
  ];
  const lines = [headers.join(',')];
  for (const sub of submissions) {
    lines.push(
      [
        escapeCsvCell(new Date(sub.submittedAt).toLocaleString('id-ID')),
        escapeCsvCell(sub.nis),
        escapeCsvCell(sub.nama),
        escapeCsvCell(sub.kelas),
        escapeCsvCell(sub.judul),
        escapeCsvCell(sub.status),
        escapeCsvCell(sub.pelanggaran),
        escapeCsvCell(sub.nilaiGuru ?? 'Belum dinilai'),
        escapeCsvCell(sub.catatanGuru ?? ''),
        escapeCsvCell(sub.code),
        escapeCsvCell(sub.output),
      ].join(','),
    );
  }
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf-8');
}
