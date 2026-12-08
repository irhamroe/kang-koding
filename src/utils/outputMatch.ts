/**
 * Pembanding output uji kode yang toleran terhadap perbedaan format minor:
 * - Selisih spasi / tab / baris kosong / huruf besar-kecil
 * - Spasi di sekitar tanda baca (misal `Nama  : Alya` vs `Nama: Alya`)
 * - Garis pemisah dekoratif (`====`, `----`, `****`, dll.)
 * - Angka desimal `.0` yang setara bilangan bulat (`80.0` vs `80`)
 * - Perbedaan presisi desimal floating-point (misal `3.3333333333333335` vs `3.333333333333333` atau `3.33`)
 * - Teks prompt `input(...)` tambahan di awal/tengah output
 * - Satuan opsional setelah angka pada pasangan `Label: Nilai` (misal `Umur: 16` vs `Umur : 16 tahun`)
 *
 * Tetap menilai GAGAL apabila angka hasil perhitungan salah, nilai teks berbeda
 * (misal `Lulus` vs `Remedial`), atau ada data wajib yang tidak tercetak.
 */

const NUMBER_RE = /-?\d+(?:\.\d+)?/g;

function isDecorativeLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  return /^[=\-*_#~.+|]+$/.test(trimmed);
}

function normalizeTextLoose(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b(\d+)\.0+\b/g, '$1')
    .replace(/\s*([:=,\-|/])\s*/g, '$1')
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

  // Bilangan bulat harus sama persis
  if (aDec === 0 && bDec === 0) {
    return a === b;
  }

  // Toleransi presisi floating-point (CPython vs Skulpt/JS, misal 3.3333333333333335 vs 3.333333333333333)
  if (Math.abs(a - b) <= 1e-4) {
    return true;
  }

  // Toleransi pembulatan siswa (misal output siswa 3.33 vs harapan 3.3333333333333335)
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
  // Contoh: "16 tahun" -> "16", "50 cm" -> "50", "80 poin" -> "80"
  const m = value.match(/^(-?\d+(?:\.\d+)?)\s+[a-z]{2,12}$/i);
  return m ? m[1] : value;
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

  // 3. Pencocokan fleksibel per baris untuk format `Label: Nilai` (toleran spasi/simbol/satuan opsional & float)
  const expectedCoreTokens: string[] = [];
  for (const line of expectedLines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < line.length - 1) {
      const val = line.slice(colonIdx + 1).trim();
      const coreVal = stripOptionalUnitAfterNumber(val);
      if (coreVal) expectedCoreTokens.push(maskNumbers(coreVal));
    } else {
      expectedCoreTokens.push(maskNumbers(line));
    }
  }

  if (
    expectedCoreTokens.length > 0 &&
    numbersContainOrdered(actNumsAll, expNumsAll) &&
    containsOrderedSubsequence(maskedActualJoined, expectedCoreTokens)
  ) {
    return true;
  }

  return false;
}
