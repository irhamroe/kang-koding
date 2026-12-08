/**
 * Pembanding output uji kode yang fleksibel untuk semua modul latihan & ujian:
 * - Toleran terhadap selisih spasi, tab, baris kosong, huruf besar/kecil, dan tanda baca (`:` vs `=` vs `-`)
 * - Toleran terhadap garis dekoratif (`====`, `----`, `****`) dan judul/header bagian (`=== OPERATOR ===`)
 * - Toleran terhadap teks label berbeda atau teks prompt `input(...)` tambahan
 * - Toleran terhadap angka `.0` (`80.0` vs `80`), pemisah ribuan, presisi floating-point (`3.3333333333333335` vs `3.333333333333333`),
 *   dan pembulatan desimal minimal 2 digit (`3.33`)
 * - Toleran terhadap satuan opsional setelah angka (`Umur: 16` vs `Umur : 16 tahun`) dan urutan baris
 *
 * Tetap menilai GAGAL apabila program error, output kosong, angka hasil perhitungan salah,
 * nilai boolean/status/grade berbeda (misal `Lulus` vs `Remedial`, `True` vs `False`),
 * atau data jawaban wajib tidak muncul di output.
 */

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
  // Baris judul yang diapit simbol dekoratif, misal `=== OPERATOR ARITMATIKA ===` atau `--- HASIL ---`
  if (/^[=\-*_#~]{2,}.+[=\-*_#~]{2,}$/.test(trimmed)) return true;
  // Baris judul huruf kapital semua tanpa tanda baca key:value dan tanpa angka (misal `KARTU IDENTITAS SISWA`)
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

  if (aDec === 0 && bDec === 0) {
    return a === b;
  }

  if (Math.abs(a - b) <= 1e-4) {
    return true;
  }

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

/** Pencocokan multiset angka (tidak bergantung urutan baris, tapi setiap angka wajib ada) */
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

export function isOutputMatching(actualRaw: string, expectedRaw: string): boolean {
  const expectedTrimmed = expectedRaw.trim();
  const actualTrimmed = actualRaw.trim();
  if (!expectedTrimmed) return true;
  if (!actualTrimmed) return false;

  const expectedLines = normalizeLines(expectedRaw);
  const actualLines = normalizeLines(actualRaw);

  if (expectedLines.length === 0) return true;
  if (actualLines.length === 0) return false;

  // 1. Cocok langsung per baris setelah normalisasi spasi, huruf, titik dua, garis dekoratif, .0, & presisi float
  if (
    expectedLines.length === actualLines.length &&
    expectedLines.every((line, idx) => linesMatchLoose(actualLines[idx], line))
  ) {
    return true;
  }

  // 2. Semua baris harapan muncul berurutan di dalam output aktual (toleran prompt input() & presisi float)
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

  // 3. Pencocokan nilai inti berbasis semantik (abaikan header/judul dekoratif & perbedaan teks label)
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

  // Ekstrak angka wajib (hanya dari baris konten, abaikan angka di header)
  const requiredNums = extractNumbers(contentExpectedNormalized.join(' '));
  if (!numbersContainBag(actNumsAll, requiredNums)) {
    return false;
  }

  // Ekstrak nilai teks wajib dari sisi kanan pasangan `Label: Nilai` / `Pertanyaan? Nilai` / `Label = Nilai`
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

      // Jika hanya berupa angka, sudah divalidasi oleh requiredNums di atas
      if (/^-?\d+(?:\.\d+)?$/.test(rhsNorm)) {
        continue;
      }

      // Hapus angka & satuan opsional, cek teks intinya (misal "Alya", "XI", "SMA Negeri 1 Batu", "Lulus", "A")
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

  // Validasi jumlah True / False apabila soal mengharapkan output boolean
  if (expectedTrueCount > 0 && countWholeWord(actualPlainLower, 'true') < expectedTrueCount) {
    return false;
  }
  if (expectedFalseCount > 0 && countWholeWord(actualPlainLower, 'false') < expectedFalseCount) {
    return false;
  }

  // Validasi seluruh nilai teks inti muncul di output siswa
  if (hasStructuredLines) {
    const allTextValuesPresent = requiredTextValues.every((val) => {
      if (val.length <= 2) {
        return hasWholeWord(actualPlainLower, val);
      }
      return actualPlainLower.includes(val) || actualJoined.includes(val);
    });
    if (allTextValuesPresent) {
      return true;
    }
    return false;
  }

  // 4. Untuk output bebas (bukan format `Label: Nilai`):
  // Jika semua angka cocok dan minimal 60% kata penting (panjang >= 3) muncul di output siswa, anggap lulus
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
    // Hanya berisi angka / kata sangat pendek: angka sudah lolos di atas
    return requiredNums.length > 0 || actualLines.length > 0;
  }

  const matchedWords = significantWords.filter((w) => actualPlainLower.includes(w)).length;
  return matchedWords / significantWords.length >= 0.6;
}
