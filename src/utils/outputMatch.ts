/**
 * Pembanding output uji kode yang toleran terhadap perbedaan format minor:
 * - Selisih spasi / tab / baris kosong / huruf besar-kecil
 * - Spasi di sekitar tanda baca (misal `Nama  : Alya` vs `Nama: Alya`)
 * - Garis pemisah dekoratif (`====`, `----`, `****`, dll.)
 * - Angka desimal `.0` yang setara bilangan bulat (`80.0` vs `80`)
 * - Teks prompt `input(...)` tambahan di awal/tengah output
 * - Satuan opsional setelah angka pada pasangan `Label: Nilai` (misal `Umur: 16` vs `Umur : 16 tahun`)
 *
 * Tetap menilai GAGAL apabila angka hasil perhitungan salah, nilai teks berbeda
 * (misal `Lulus` vs `Remedial`), atau ada data wajib yang tidak tercetak.
 */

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
  return normalized.match(/-?\d+(?:\.\d+)?/g) ?? [];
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

  // 1. Cocok langsung setelah normalisasi spasi, huruf, titik dua, garis dekoratif, dan .0
  if (
    expectedLines.length === actualLines.length &&
    expectedLines.every((line, idx) => line === actualLines[idx])
  ) {
    return true;
  }

  // 2. Semua baris harapan muncul berurutan di dalam output aktual (toleran prompt input())
  const actualJoined = actualLines.join('\n');
  if (containsOrderedSubsequence(actualJoined, expectedLines)) {
    // Pastikan angka pada expected tetap cocok agar tidak lolos bila ada angka salah
    const expNums = extractNumbers(expectedLines.join(' '));
    const actNums = extractNumbers(actualJoined);
    if (expNums.length === 0 || containsOrderedSubsequence(actNums.join('|'), expNums)) {
      return true;
    }
  }

  // 3. Pencocokan fleksibel per baris untuk format `Label: Nilai` (toleran spasi/simbol/satuan opsional)
  const expectedCoreTokens: string[] = [];
  for (const line of expectedLines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0 && colonIdx < line.length - 1) {
      const val = line.slice(colonIdx + 1).trim();
      const coreVal = stripOptionalUnitAfterNumber(val);
      if (coreVal) expectedCoreTokens.push(coreVal);
    } else {
      expectedCoreTokens.push(line);
    }
  }

  if (expectedCoreTokens.length > 0) {
    const expNums = extractNumbers(expectedLines.join(' '));
    const actNums = extractNumbers(actualJoined);
    const numbersOk =
      expNums.length === 0 ||
      (actNums.length >= expNums.length &&
        (() => {
          let cursor = 0;
          for (const n of expNums) {
            const found = actNums.indexOf(n, cursor);
            if (found < 0) return false;
            cursor = found + 1;
          }
          return true;
        })());

    if (numbersOk && containsOrderedSubsequence(actualJoined, expectedCoreTokens)) {
      return true;
    }
  }

  return false;
}
