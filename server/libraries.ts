import fs from 'node:fs/promises';
import path from 'node:path';
import type { CustomLibrary, Language, LibraryCatalogItem } from './types.ts';

const SAFE_LIB_NAME_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{0,30}$/;

export const LIBRARY_CATALOG: LibraryCatalogItem[] = [
  // --- Python Extra Bundled Libraries ---
  {
    id: 'py-numpy',
    name: 'numpy',
    language: 'python',
    category: 'Tambahan',
    importStatement: 'import numpy as np',
    description: 'Array numerik, operasi matriks (dot, transpose, zeros, ones), linspace, mean, dan standar deviasi.',
    example: 'a = np.array([1, 2, 3])\nprint(np.mean(a))',
  },
  {
    id: 'py-tabulate',
    name: 'tabulate',
    language: 'python',
    category: 'Tambahan',
    importStatement: 'from tabulate import tabulate',
    description: 'Memformat daftar data menjadi tabel teks ASCII yang rapi untuk laporan di konsol.',
    example: 'print(tabulate([["Alya", 95], ["Bagas", 88]], headers=["Nama", "Nilai"]))',
  },
  {
    id: 'py-algoritma',
    name: 'algoritma',
    language: 'python',
    category: 'Tambahan',
    importStatement: 'import algoritma',
    description: 'Pustaka Informatika SMA: BFS, DFS, Dijkstra, Binary Search, Stack, dan Queue siap pakai.',
    example: 'print(algoritma.binary_search([2, 5, 8, 12], 8))',
  },
  {
    id: 'py-aljabar',
    name: 'aljabar',
    language: 'python',
    category: 'Tambahan',
    importStatement: 'import aljabar',
    description: 'Alat matematika SMA: akar persamaan kuadrat, faktorisasi prima, FPB/KPK, dan kombinasi.',
    example: 'print(aljabar.faktor_prima(84))',
  },
  // --- Python Standard Libraries ---
  {
    id: 'py-math',
    name: 'math',
    language: 'python',
    category: 'Standar',
    importStatement: 'import math',
    description: 'Fungsi matematika standar: sqrt, pow, sin, cos, gcd, factorial, pi.',
    example: 'print(math.sqrt(144))',
  },
  {
    id: 'py-statistics',
    name: 'statistics',
    language: 'python',
    category: 'Standar',
    importStatement: 'import statistics',
    description: 'Statistika dasar bawaan Python: mean, median, mode, stdev, variance.',
    example: 'print(statistics.mean([75, 80, 90]))',
  },
  {
    id: 'py-random',
    name: 'random',
    language: 'python',
    category: 'Standar',
    importStatement: 'import random',
    description: 'Pembangkit bilangan acak untuk simulasi dan permainan sederhana.',
    example: 'print(random.randint(1, 100))',
  },
  {
    id: 'py-collections',
    name: 'collections',
    language: 'python',
    category: 'Standar',
    importStatement: 'from collections import Counter, deque',
    description: 'Struktur data lanjutan seperti Counter, deque, dan defaultdict.',
    example: 'print(Counter("informatika"))',
  },
  {
    id: 'py-itertools',
    name: 'itertools',
    language: 'python',
    category: 'Standar',
    importStatement: 'import itertools',
    description: 'Kombinatorika efisien: permutations, combinations, product, accumulate.',
    example: 'print(list(itertools.combinations([1, 2, 3], 2)))',
  },
  // --- C++ Extra Bundled Header Libraries ---
  {
    id: 'cpp-bits',
    name: 'bits/stdc++.h',
    language: 'cpp',
    category: 'Tambahan',
    importStatement: '#include <bits/stdc++.h>',
    description: 'Header super-lengkap favorit OSN Informatika yang menyertakan seluruh STL C++ sekaligus.',
    example: 'vector<int> v = {3, 1, 2}; sort(v.begin(), v.end());',
  },
  {
    id: 'cpp-matriks',
    name: 'matriks.h',
    language: 'cpp',
    category: 'Tambahan',
    importStatement: '#include "matriks.h"',
    description: 'Operasi matriks 2D SMA: buat matriks, penjumlahan, perkalian, transpose, dan cetak rapi.',
    example: 'auto T = matriks::transpose({{1, 2}, {3, 4}}); matriks::cetak(T);',
  },
  {
    id: 'cpp-statistik',
    name: 'statistik.h',
    language: 'cpp',
    category: 'Tambahan',
    importStatement: '#include "statistik.h"',
    description: 'Fungsi statistik siap pakai untuk vector<double>: mean, median, varians, dan simpangan baku.',
    example: 'cout << statistik::mean({75, 80, 95}) << endl;',
  },
  {
    id: 'cpp-geometri',
    name: 'geometri.h',
    language: 'cpp',
    category: 'Tambahan',
    importStatement: '#include "geometri.h"',
    description: 'Struktur Titik 2D, jarak Euclidean, luas segitiga (Heron), dan luas lingkaran.',
    example: 'cout << geometri::jarak({0, 0}, {3, 4}) << endl;',
  },
  {
    id: 'cpp-algoritma',
    name: 'algoritma.h',
    language: 'cpp',
    category: 'Tambahan',
    importStatement: '#include "algoritma.h"',
    description: 'Utilitas algoritma SMA/OSN: cek bilangan prima, Sieve of Eratosthenes, FPB, dan KPK.',
    example: 'cout << algoritma::adalah_prima(97) << endl;',
  },
  // --- C++ Standard STL Headers ---
  {
    id: 'cpp-vector',
    name: 'vector',
    language: 'cpp',
    category: 'Standar',
    importStatement: '#include <vector>',
    description: 'Array dinamis C++ STL untuk menyimpan kumpulan data.',
    example: 'vector<int> angka = {10, 20, 30};',
  },
  {
    id: 'cpp-algorithm',
    name: 'algorithm',
    language: 'cpp',
    category: 'Standar',
    importStatement: '#include <algorithm>',
    description: 'Algoritma standar STL: sort, reverse, binary_search, min_element, max_element.',
    example: 'sort(v.begin(), v.end());',
  },
  {
    id: 'cpp-cmath',
    name: 'cmath',
    language: 'cpp',
    category: 'Standar',
    importStatement: '#include <cmath>',
    description: 'Fungsi matematika C++: sqrt, pow, abs, round, floor, ceil, sin, cos.',
    example: 'cout << sqrt(81) << endl;',
  },
  {
    id: 'cpp-iomanip',
    name: 'iomanip',
    language: 'cpp',
    category: 'Standar',
    importStatement: '#include <iomanip>',
    description: 'Pengaturan presisi angka desimal (fixed, setprecision) dan lebar kolom tabel.',
    example: 'cout << fixed << setprecision(2) << 3.14159 << endl;',
  },
];

// Bundled pure-Python educational extra library implementations
const BUNDLED_PYTHON_SOURCES: Record<string, string> = {
  'py-numpy': `
import builtins
import math

class ndarray(list):
    def __init__(self, data):
        if isinstance(data, ndarray):
            super().__init__(data)
        else:
            super().__init__(data)

    @property
    def shape(self):
        if len(self) == 0:
            return (0,)
        if isinstance(self[0], list):
            return (len(self), len(self[0]))
        return (len(self),)

    def _binary(self, other, fn):
        if isinstance(other, (int, float)):
            return ndarray([x._binary(other, fn) if isinstance(x, ndarray) else (ndarray([fn(v, other) for v in x]) if isinstance(x, list) else fn(x, other)) for x in self])
        if isinstance(other, list):
            return ndarray([fn(a, b) for a, b in zip(self, other)])
        raise TypeError("Operasi tidak didukung")

    def __add__(self, other): return self._binary(other, lambda a, b: a + b)
    def __sub__(self, other): return self._binary(other, lambda a, b: a - b)
    def __mul__(self, other): return self._binary(other, lambda a, b: a * b)
    def __truediv__(self, other): return self._binary(other, lambda a, b: a / b)
    def __repr__(self): return f"array({super().__repr__()})"

def array(data):
    return ndarray(data)

def zeros(shape):
    if isinstance(shape, int):
        return ndarray([0.0] * shape)
    r, c = shape
    return ndarray([[0.0] * c for _ in range(r)])

def ones(shape):
    if isinstance(shape, int):
        return ndarray([1.0] * shape)
    r, c = shape
    return ndarray([[1.0] * c for _ in range(r)])

def arange(start, stop=None, step=1):
    if stop is None:
        start, stop = 0, start
    res = []
    cur = start
    while (step > 0 and cur < stop) or (step < 0 and cur > stop):
        res.append(cur)
        cur += step
    return ndarray(res)

def linspace(start, stop, num=50):
    if num <= 1:
        return ndarray([float(start)])
    step = (stop - start) / (num - 1)
    return ndarray([start + i * step for i in range(num)])

def _flatten(a):
    out = []
    for x in a:
        if isinstance(x, list):
            out.extend(_flatten(x))
        else:
            out.append(x)
    return out

def sum(a): return builtins.sum(_flatten(a))
def mean(a):
    f = _flatten(a)
    return builtins.sum(f) / len(f) if f else 0.0
def std(a):
    f = _flatten(a)
    if not f: return 0.0
    m = mean(f)
    return math.sqrt(builtins.sum((x - m) ** 2 for x in f) / len(f))
def min(a): return builtins.min(_flatten(a))
def max(a): return builtins.max(_flatten(a))

def transpose(m):
    return ndarray([list(row) for row in zip(*m)])

def dot(a, b):
    if isinstance(a[0], list) and isinstance(b[0], list):
        cols_b = list(zip(*b))
        return ndarray([[__builtins__["sum"](x * y for x, y in zip(row, col)) for col in cols_b] for row in a])
    return __builtins__["sum"](x * y for x, y in zip(a, b))
`,
  'py-tabulate': `
def tabulate(rows, headers=(), tablefmt="grid"):
    str_rows = [[str(c) for c in r] for r in rows]
    str_headers = [str(h) for h in headers] if headers else []
    num_cols = max((len(r) for r in str_rows), default=len(str_headers))
    widths = [0] * num_cols
    for i, h in enumerate(str_headers):
        widths[i] = max(widths[i], len(h))
    for r in str_rows:
        for i, c in enumerate(r):
            widths[i] = max(widths[i], len(c))
    sep = "+" + "+".join("-" * (w + 2) for w in widths) + "+"
    head_sep = "+" + "+".join("=" * (w + 2) for w in widths) + "+"
    def fmt_row(r):
        padded = [r[i].ljust(widths[i]) if i < len(r) else " " * widths[i] for i in range(num_cols)]
        return "| " + " | ".join(padded) + " |"
    lines = [sep]
    if str_headers:
        lines.append(fmt_row(str_headers))
        lines.append(head_sep)
    for r in str_rows:
        lines.append(fmt_row(r))
        lines.append(sep)
    return "\\n".join(lines)
`,
  'py-algoritma': `
from collections import deque
import heapq

def binary_search(arr, target):
    lo, hi = 0, len(arr) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if arr[mid] == target:
            return mid
        elif arr[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1

def bfs(graph, start):
    visited = []
    seen = {start}
    q = deque([start])
    while q:
        node = q.popleft()
        visited.append(node)
        for nxt in graph.get(node, []):
            if nxt not in seen:
                seen.add(nxt)
                q.append(nxt)
    return visited

def dfs(graph, start):
    visited = []
    seen = set()
    def _go(u):
        seen.add(u)
        visited.append(u)
        for v in graph.get(u, []):
            if v not in seen:
                _go(v)
    _go(start)
    return visited

def dijkstra(graph, start):
    dist = {start: 0}
    pq = [(0, start)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, float("inf")):
            continue
        for v, w in graph.get(u, []):
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return dist

class Stack:
    def __init__(self): self._d = []
    def push(self, x): self._d.append(x)
    def pop(self): return self._d.pop()
    def peek(self): return self._d[-1]
    def is_empty(self): return len(self._d) == 0
    def __len__(self): return len(self._d)

class Queue:
    def __init__(self): self._d = deque()
    def enqueue(self, x): self._d.append(x)
    def dequeue(self): return self._d.popleft()
    def peek(self): return self._d[0]
    def is_empty(self): return len(self._d) == 0
    def __len__(self): return len(self._d)
`,
  'py-aljabar': `
import math

def adalah_prima(n):
    if n < 2: return False
    if n in (2, 3): return True
    if n % 2 == 0 or n % 3 == 0: return False
    i = 5
    while i * i <= n:
        if n % i == 0 or n % (i + 2) == 0:
            return False
        i += 6
    return True

def faktor_prima(n):
    res = []
    d = 2
    while d * d <= n:
        while n % d == 0:
            res.append(d)
            n //= d
        d += 1
    if n > 1:
        res.append(n)
    return res

def fpb(a, b): return math.gcd(a, b)
def kpk(a, b): return abs(a * b) // math.gcd(a, b) if a and b else 0
def kombinasi(n, r): return math.comb(n, r)
def permutasi(n, r): return math.perm(n, r)

def akar_kuadrat(a, b, c):
    d = b * b - 4 * a * c
    if d < 0:
        return ()
    if d == 0:
        return (-b / (2 * a),)
    s = math.sqrt(d)
    return ((-b + s) / (2 * a), (-b - s) / (2 * a))
`,
};

const BUNDLED_PYTHON_FILENAMES: Record<string, string> = {
  'py-numpy': 'numpy.py',
  'py-tabulate': 'tabulate.py',
  'py-algoritma': 'algoritma.py',
  'py-aljabar': 'aljabar.py',
};

// Bundled C++ header-only educational libraries
const BUNDLED_CPP_SOURCES: Record<string, string> = {
  'cpp-matriks': `#pragma once
#include <iostream>
#include <vector>
#include <iomanip>

namespace matriks {
using Mat = std::vector<std::vector<double>>;

inline Mat buat(int baris, int kolom, double nilai = 0.0) {
    return Mat(baris, std::vector<double>(kolom, nilai));
}

inline Mat transpose(const Mat& a) {
    if (a.empty()) return {};
    int r = (int)a.size(), c = (int)a[0].size();
    Mat res = buat(c, r);
    for (int i = 0; i < r; ++i)
        for (int j = 0; j < c; ++j)
            res[j][i] = a[i][j];
    return res;
}

inline Mat tambah(const Mat& a, const Mat& b) {
    int r = (int)a.size(), c = (int)a[0].size();
    Mat res = buat(r, c);
    for (int i = 0; i < r; ++i)
        for (int j = 0; j < c; ++j)
            res[i][j] = a[i][j] + b[i][j];
    return res;
}

inline Mat kali(const Mat& a, const Mat& b) {
    int r = (int)a.size(), m = (int)a[0].size(), c = (int)b[0].size();
    Mat res = buat(r, c);
    for (int i = 0; i < r; ++i)
        for (int k = 0; k < m; ++k)
            for (int j = 0; j < c; ++j)
                res[i][j] += a[i][k] * b[k][j];
    return res;
}

inline void cetak(const Mat& a) {
    for (const auto& row : a) {
        for (size_t j = 0; j < row.size(); ++j) {
            if (j > 0) std::cout << " ";
            std::cout << row[j];
        }
        std::cout << "\\n";
    }
}
}
`,
  'cpp-statistik': `#pragma once
#include <vector>
#include <algorithm>
#include <cmath>
#include <numeric>

namespace statistik {
inline double mean(const std::vector<double>& v) {
    if (v.empty()) return 0.0;
    return std::accumulate(v.begin(), v.end(), 0.0) / v.size();
}

inline double median(std::vector<double> v) {
    if (v.empty()) return 0.0;
    std::sort(v.begin(), v.end());
    size_t n = v.size();
    return (n % 2 == 1) ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2.0;
}

inline double varians(const std::vector<double>& v) {
    if (v.empty()) return 0.0;
    double m = mean(v), sum = 0.0;
    for (double x : v) sum += (x - m) * (x - m);
    return sum / v.size();
}

inline double simpangan_baku(const std::vector<double>& v) {
    return std::sqrt(varians(v));
}
}
`,
  'cpp-geometri': `#pragma once
#include <cmath>

namespace geometri {
struct Titik {
    double x;
    double y;
};

inline double jarak(Titik a, Titik b) {
    double dx = a.x - b.x;
    double dy = a.y - b.y;
    return std::sqrt(dx * dx + dy * dy);
}

inline double luas_lingkaran(double r) {
    return 3.14159265358979323846 * r * r;
}

inline double luas_segitiga(double a, double b, double c) {
    double s = (a + b + c) / 2.0;
    double area2 = s * (s - a) * (s - b) * (s - c);
    return area2 > 0 ? std::sqrt(area2) : 0.0;
}
}
`,
  'cpp-algoritma': `#pragma once
#include <vector>
#include <numeric>

namespace algoritma {
inline long long fpb(long long a, long long b) {
    return std::gcd(a, b);
}

inline long long kpk(long long a, long long b) {
    return (a == 0 || b == 0) ? 0 : (a / std::gcd(a, b)) * b;
}

inline bool adalah_prima(long long n) {
    if (n < 2) return false;
    if (n == 2 || n == 3) return true;
    if (n % 2 == 0 || n % 3 == 0) return false;
    for (long long i = 5; i * i <= n; i += 6) {
        if (n % i == 0 || n % (i + 2) == 0) return false;
    }
    return true;
}

inline std::vector<int> sieve(int n) {
    if (n < 2) return {};
    std::vector<bool> prime(n + 1, true);
    prime[0] = prime[1] = false;
    for (int p = 2; p * p <= n; ++p) {
        if (prime[p]) {
            for (int i = p * p; i <= n; i += p) prime[i] = false;
        }
    }
    std::vector<int> res;
    for (int i = 2; i <= n; ++i) if (prime[i]) res.push_back(i);
    return res;
}
}
`,
};

const BUNDLED_CPP_FILENAMES: Record<string, string> = {
  'cpp-matriks': 'matriks.h',
  'cpp-statistik': 'statistik.h',
  'cpp-geometri': 'geometri.h',
  'cpp-algoritma': 'algoritma.h',
};

export function sanitizeCustomLibraries(raw: unknown): CustomLibrary[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomLibrary[] = [];
  for (const item of raw.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawName = typeof rec.name === 'string' ? rec.name.trim() : '';
    // Strip optional .py or .h suffix before strict identifier validation
    const baseName = rawName.replace(/\.(py|h|hpp)$/i, '');
    if (!SAFE_LIB_NAME_REGEX.test(baseName)) continue;
    const lang = rec.language === 'cpp' ? 'cpp' : 'python';
    const code = typeof rec.code === 'string' ? rec.code.slice(0, 20_000) : '';
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim().slice(0, 40) : `custom-${baseName}`;
    out.push({
      id,
      name: baseName,
      language: lang,
      code,
    });
  }
  return out;
}

/**
 * Writes enabled bundled extra libraries and validated custom libraries strictly inside `libsDir`.
 */
export async function materializeLibraries(
  baseTempDir: string,
  language: Language,
  enabledLibraryIds: string[] = [],
  customLibraries: CustomLibrary[] = [],
): Promise<string> {
  const libsDir = path.resolve(baseTempDir, 'libs');
  await fs.mkdir(libsDir, { recursive: true });

  const writeSafe = async (fileName: string, content: string) => {
    const resolved = path.resolve(libsDir, fileName);
    if (!resolved.startsWith(libsDir + path.sep)) {
      throw new Error('Nama berkas pustaka tidak valid.');
    }
    await fs.writeFile(resolved, content, 'utf-8');
  };

  const enabledSet = new Set(enabledLibraryIds);

  if (language === 'python') {
    for (const [id, fileName] of Object.entries(BUNDLED_PYTHON_FILENAMES)) {
      if (enabledSet.has(id)) {
        await writeSafe(fileName, BUNDLED_PYTHON_SOURCES[id]);
      }
    }
    for (const custom of customLibraries) {
      if (custom.language === 'python' && SAFE_LIB_NAME_REGEX.test(custom.name)) {
        await writeSafe(`${custom.name}.py`, custom.code);
      }
    }
  } else {
    for (const [id, fileName] of Object.entries(BUNDLED_CPP_FILENAMES)) {
      if (enabledSet.has(id)) {
        await writeSafe(fileName, BUNDLED_CPP_SOURCES[id]);
      }
    }
    for (const custom of customLibraries) {
      if (custom.language === 'cpp' && SAFE_LIB_NAME_REGEX.test(custom.name)) {
        await writeSafe(`${custom.name}.h`, custom.code);
      }
    }
  }

  return libsDir;
}
