import type { ExamPackage, ExamSettings, LearningModule } from './types.ts';

export const DEFAULT_EXAM_SETTINGS: ExamSettings = {
  schoolName: 'SMA Negeri 1 Nusantara',
  academicYear: '2026/2027 · Semester Ganjil',
  kkm: 75,
  defaultSubmissionTitle: 'Praktik Python',
  activeExamQuestion: '',
  autoFullscreen: true,
  strictTabSwitch: true,
  blockClipboard: true,
  allowDebugInExam: true,
};

export const DEFAULT_LEARNING_MODULES: LearningModule[] = [
  {
    id: 'mod-luas-persegi',
    title: '01. Dasar Variabel & Luas Persegi Panjang',
    grade: 'Kelas X',
    topic: 'Input & Operasi Aritmetika',
    duration: '15 menit',
    description:
      'Pelajari cara menerima dua angka dari pengguna (panjang dan lebar), menghitung luas serta keliling, lalu mencetak hasilnya dengan format rapi.',
    objective:
      'Baca dua bilangan bulat (panjang dan lebar) dari input, lalu cetak luas pada baris pertama dan keliling pada baris kedua.',
    hints: [
      'Di Python, gunakan int(input()) untuk membaca bilangan bulat per baris.',
      'Di C++, gunakan cin >> panjang >> lebar; lalu hitung luas = panjang * lebar.',
      'Coba pasang breakpoint pada baris perhitungan untuk melihat nilai variabel di panel Debugger.',
    ],
    sampleInput: '12\n5',
    starterCode: {
      python: `# Modul 1: Menghitung Luas dan Keliling Persegi Panjang
panjang = int(input())
lebar = int(input())

luas = panjang * lebar
keliling = 2 * (panjang + lebar)

print(f"Luas: {luas}")
print(f"Keliling: {keliling}")
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int panjang, lebar;
    cin >> panjang >> lebar;

    int luas = panjang * lebar;
    int keliling = 2 * (panjang + lebar);

    cout << "Luas: " << luas << endl;
    cout << "Keliling: " << keliling << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'Uji 1 (12 x 5)', input: '12\n5', expectedOutput: 'Luas: 60\nKeliling: 34' },
      { id: 't2', label: 'Uji 2 (8 x 8)', input: '8\n8', expectedOutput: 'Luas: 64\nKeliling: 32' },
      { id: 't3', label: 'Uji 3 (25 x 4)', input: '25\n4', expectedOutput: 'Luas: 100\nKeliling: 58' },
    ],
  },
  {
    id: 'mod-predikat-nilai',
    title: '02. Percabangan Predikat Nilai Rapor',
    grade: 'Kelas X',
    topic: 'Struktur Kondisi if / else',
    duration: '20 menit',
    description:
      'Gunakan percabangan untuk menentukan predikat nilai siswa SMA secara otomatis berdasarkan rentang skor 0 hingga 100.',
    objective:
      'Terima satu bilangan bulat nilai (0–100). Cetak "A" jika >= 85, "B" jika >= 75, "C" jika >= 65, dan "D" jika di bawah 65.',
    hints: [
      'Periksa kondisi dari rentang tertinggi (>= 85) ke terendah agar logika tidak tumpang tindih.',
      'Pastikan output hanya huruf kapital predikat (A, B, C, atau D).',
    ],
    sampleInput: '82',
    starterCode: {
      python: `# Modul 2: Menentukan Predikat Nilai Rapor
nilai = int(input())

if nilai >= 85:
    predikat = "A"
elif nilai >= 75:
    predikat = "B"
elif nilai >= 65:
    predikat = "C"
else:
    predikat = "D"

print(predikat)
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    int nilai;
    cin >> nilai;
    string predikat;

    if (nilai >= 85) {
        predikat = "A";
    } else if (nilai >= 75) {
        predikat = "B";
    } else if (nilai >= 65) {
        predikat = "C";
    } else {
        predikat = "D";
    }

    cout << predikat << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'Nilai 92 -> A', input: '92', expectedOutput: 'A' },
      { id: 't2', label: 'Nilai 80 -> B', input: '80', expectedOutput: 'B' },
      { id: 't3', label: 'Nilai 68 -> C', input: '68', expectedOutput: 'C' },
      { id: 't4', label: 'Nilai 50 -> D', input: '50', expectedOutput: 'D' },
    ],
  },
  {
    id: 'mod-perulangan-genap',
    title: '03. Perulangan & Jumlah Bilangan Genap',
    grade: 'Kelas XI',
    topic: 'Perulangan for & Akumulator',
    duration: '25 menit',
    description:
      'Pahami pola akumulator dalam perulangan untuk menjumlahkan seluruh bilangan genap dari 1 sampai N.',
    objective:
      'Baca bilangan bulat positif N. Hitung dan cetak jumlah semua bilangan genap dari 1 sampai N (inklusif).',
    hints: [
      'Gunakan operator modulo (% 2 == 0) untuk mengecek bilangan genap.',
      'Aktifkan Debugger untuk mengamati perubahan variabel total pada setiap iterasi loop!',
    ],
    sampleInput: '10',
    starterCode: {
      python: `# Modul 3: Menjumlahkan Bilangan Genap dari 1 sampai N
n = int(input())
total = 0

for angka in range(1, n + 1):
    if angka % 2 == 0:
        total += angka

print(total)
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    int total = 0;

    for (int angka = 1; angka <= n; angka++) {
        if (angka % 2 == 0) {
            total += angka;
        }
    }

    cout << total << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'N = 10 -> 30', input: '10', expectedOutput: '30' },
      { id: 't2', label: 'N = 6 -> 12', input: '6', expectedOutput: '12' },
      { id: 't3', label: 'N = 1 -> 0', input: '1', expectedOutput: '0' },
    ],
  },
  {
    id: 'mod-statistik-kelas',
    title: '04. Statistik Nilai Kelas (Maksimum & Rata-Rata)',
    grade: 'Kelas XI',
    topic: 'Array / List & Pengolahan Data',
    duration: '30 menit',
    description:
      'Olah daftar nilai ujian satu kelas untuk menemukan nilai tertinggi dan rata-rata dibulatkan ke bilangan bulat terdekat.',
    objective:
      'Baris pertama berisi N (jumlah siswa). Baris kedua berisi N bilangan nilai dipisahkan spasi. Cetak "Tertinggi: X" dan "Rata-rata: Y".',
    hints: [
      'Di Python, list(map(int, input().split())) memudahkan pembacaan beberapa angka dalam satu baris.',
      'Gunakan pembagian integer sesuai format keluaran yang diminta.',
    ],
    sampleInput: '5\n70 85 90 80 75',
    starterCode: {
      python: `# Modul 4: Statistik Nilai Ujian Kelas
n = int(input())
daftar_nilai = list(map(int, input().split()))

tertinggi = daftar_nilai[0]
jumlah = 0

for skor in daftar_nilai:
    if skor > tertinggi:
        tertinggi = skor
    jumlah += skor

rata_rata = jumlah // n
print(f"Tertinggi: {tertinggi}")
print(f"Rata-rata: {rata_rata}")
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    int tertinggi = -1;
    int jumlah = 0;

    for (int i = 0; i < n; i++) {
        int skor;
        cin >> skor;
        if (i == 0 || skor > tertinggi) {
            tertinggi = skor;
        }
        jumlah += skor;
    }

    int rata_rata = jumlah / n;
    cout << "Tertinggi: " << tertinggi << endl;
    cout << "Rata-rata: " << rata_rata << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: '5 Siswa',
        input: '5\n70 85 90 80 75',
        expectedOutput: 'Tertinggi: 90\nRata-rata: 80',
      },
      {
        id: 't2',
        label: '4 Siswa',
        input: '4\n60 100 80 80',
        expectedOutput: 'Tertinggi: 100\nRata-rata: 80',
      },
    ],
  },
  {
    id: 'mod-fungsi-faktorial',
    title: '05. Fungsi & Rekursi Faktorial',
    grade: 'Kelas XII',
    topic: 'Fungsi Modular & Rekursi',
    duration: '30 menit',
    description:
      'Susun fungsi faktorial untuk memahami pemanggilan bertingkat (call stack) pada pemrograman terstruktur.',
    objective:
      'Baca bilangan bulat non-negatif N (0 <= N <= 12) lalu cetak nilai N! (faktorial).',
    hints: [
      'Basis rekursi adalah 0! = 1 dan 1! = 1.',
      'Jalankan Debugger pada Python untuk melihat tumpukan Call Stack tumbuh setiap kali fungsi memanggil dirinya sendiri.',
    ],
    sampleInput: '5',
    starterCode: {
      python: `# Modul 5: Menghitung Faktorial dengan Fungsi Rekursif
def faktorial(n):
    if n <= 1:
        return 1
    return n * faktorial(n - 1)

angka = int(input())
hasil = faktorial(angka)
print(hasil)
`,
      cpp: `#include <iostream>
using namespace std;

long long faktorial(int n) {
    if (n <= 1) return 1;
    return n * faktorial(n - 1);
}

int main() {
    int angka;
    cin >> angka;
    long long hasil = faktorial(angka);
    cout << hasil << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: '5! = 120', input: '5', expectedOutput: '120' },
      { id: 't2', label: '0! = 1', input: '0', expectedOutput: '1' },
      { id: 't3', label: '7! = 5040', input: '7', expectedOutput: '5040' },
    ],
  },
];

export const DEFAULT_EXAM_PACKAGES: ExamPackage[] = [
  {
    id: 'exam-uts-kelulusan',
    title: 'UTS — Pengolahan Nilai & Kelulusan',
    grade: 'Kelas X–XII',
    durationMinutes: 45,
    active: true,
    description:
      'Buat program yang menerima tiga nilai mata pelajaran (Matematika, Informatika, Bahasa Inggris), menghitung rata-rata bulat, dan menentukan status kelulusan siswa.',
    instructions: [
      'Input terdiri dari 3 bilangan bulat (0–100) masing-masing di baris terpisah.',
      'Hitung rata-rata menggunakan pembagian bilangan bulat: (a + b + c) / 3.',
      'Cetak baris pertama: "Rata-rata: <nilai>"',
      'Cetak baris kedua: "Status: Lulus" jika rata-rata >= 75, atau "Status: Remedial" jika < 75.',
    ],
    sampleInput: '80\n75\n85',
    sampleOutput: 'Rata-rata: 80\nStatus: Lulus',
    starterCode: {
      python: `# Ujian Praktik: Pengolahan Nilai & Kelulusan
a = int(input())
b = int(input())
c = int(input())

# Lengkapi perhitungan rata-rata dan penentuan status di bawah ini
rata = (a + b + c) // 3
status = "Lulus" if rata >= 75 else "Remedial"

print(f"Rata-rata: {rata}")
print(f"Status: {status}")
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    int a, b, c;
    cin >> a >> b >> c;

    // Lengkapi perhitungan rata-rata dan penentuan status di bawah ini
    int rata = (a + b + c) / 3;
    string status = (rata >= 75) ? "Lulus" : "Remedial";

    cout << "Rata-rata: " << rata << endl;
    cout << "Status: " << status << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 'ex1-1',
        label: 'Kasus Uji 1 (Lulus)',
        input: '80\n75\n85',
        expectedOutput: 'Rata-rata: 80\nStatus: Lulus',
      },
      {
        id: 'ex1-2',
        label: 'Kasus Uji 2 (Batas KKM 75)',
        input: '75\n75\n75',
        expectedOutput: 'Rata-rata: 75\nStatus: Lulus',
      },
      {
        id: 'ex1-3',
        label: 'Kasus Uji 3 (Remedial)',
        input: '60\n70\n65',
        expectedOutput: 'Rata-rata: 65\nStatus: Remedial',
      },
      {
        id: 'ex1-4',
        label: 'Kasus Uji 4 (Nilai Sempurna)',
        input: '100\n98\n99',
        expectedOutput: 'Rata-rata: 99\nStatus: Lulus',
      },
    ],
  },
  {
    id: 'exam-deret-aritmetika',
    title: 'Ujian Praktik — Pola & Deret Aritmetika',
    grade: 'Kelas XI',
    durationMinutes: 60,
    active: true,
    description:
      'Hitung jumlah N suku pertama dari deret aritmetika dengan suku awal A dan beda B, lalu tampilkan suku terakhir dan jumlah totalnya.',
    instructions: [
      'Input berisi 3 bilangan bulat dalam satu baris dipisahkan spasi: A (awal), B (beda), N (banyak suku).',
      'Cetak baris pertama: "Suku ke-N: <nilai>"',
      'Cetak baris kedua: "Jumlah Deret: <total>"',
    ],
    sampleInput: '3 2 5',
    sampleOutput: 'Suku ke-N: 11\nJumlah Deret: 35',
    starterCode: {
      python: `# Ujian Praktik: Deret Aritmetika
a, b, n = map(int, input().split())

# Tulis algoritma perhitungan di sini
suku_n = a + (n - 1) * b
total = 0
for i in range(n):
    total += a + i * b

print(f"Suku ke-N: {suku_n}")
print(f"Jumlah Deret: {total}")
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int a, b, n;
    cin >> a >> b >> n;

    // Tulis algoritma perhitungan di sini
    int suku_n = a + (n - 1) * b;
    int total = 0;
    for (int i = 0; i < n; i++) {
        total += a + i * b;
    }

    cout << "Suku ke-N: " << suku_n << endl;
    cout << "Jumlah Deret: " << total << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 'ex2-1',
        label: 'Kasus Uji 1 (3, 2, 5)',
        input: '3 2 5',
        expectedOutput: 'Suku ke-N: 11\nJumlah Deret: 35',
      },
      {
        id: 'ex2-2',
        label: 'Kasus Uji 2 (1, 1, 10)',
        input: '1 1 10',
        expectedOutput: 'Suku ke-N: 10\nJumlah Deret: 55',
      },
      {
        id: 'ex2-3',
        label: 'Kasus Uji 3 (5, 5, 4)',
        input: '5 5 4',
        expectedOutput: 'Suku ke-N: 20\nJumlah Deret: 50',
      },
    ],
  },
  {
    id: 'exam-analisis-suhu',
    title: 'UAS — Analisis Data Suhu Harian',
    grade: 'Kelas XII',
    durationMinutes: 60,
    active: true,
    description:
      'Diberikan catatan suhu harian selama N hari, tentukan suhu minimum, suhu maksimum, dan berapa hari suhu mencapai 30 derajat atau lebih.',
    instructions: [
      'Baris pertama berisi N (banyak hari).',
      'Baris kedua berisi N bilangan bulat suhu dipisahkan spasi.',
      'Cetak 3 baris: "Minimum: X", "Maksimum: Y", dan "Hari Panas: Z".',
    ],
    sampleInput: '5\n28 31 29 33 30',
    sampleOutput: 'Minimum: 28\nMaksimum: 33\nHari Panas: 3',
    starterCode: {
      python: `# UAS: Analisis Data Suhu Harian
n = int(input())
suhu = list(map(int, input().split()))

minimum = min(suhu)
maksimum = max(suhu)
hari_panas = sum(1 for s in suhu if s >= 30)

print(f"Minimum: {minimum}")
print(f"Maksimum: {maksimum}")
print(f"Hari Panas: {hari_panas}")
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    int minimum = 1000, maksimum = -1000, hari_panas = 0;

    for (int i = 0; i < n; i++) {
        int s;
        cin >> s;
        if (s < minimum) minimum = s;
        if (s > maksimum) maksimum = s;
        if (s >= 30) hari_panas++;
    }

    cout << "Minimum: " << minimum << endl;
    cout << "Maksimum: " << maksimum << endl;
    cout << "Hari Panas: " << hari_panas << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 'ex3-1',
        label: 'Kasus Uji 1 (5 Hari)',
        input: '5\n28 31 29 33 30',
        expectedOutput: 'Minimum: 28\nMaksimum: 33\nHari Panas: 3',
      },
      {
        id: 'ex3-2',
        label: 'Kasus Uji 2 (4 Hari Sejuk)',
        input: '4\n24 25 27 29',
        expectedOutput: 'Minimum: 24\nMaksimum: 29\nHari Panas: 0',
      },
      {
        id: 'ex3-3',
        label: 'Kasus Uji 3 (3 Hari Panas)',
        input: '3\n30 32 35',
        expectedOutput: 'Minimum: 30\nMaksimum: 35\nHari Panas: 3',
      },
    ],
  },
];
