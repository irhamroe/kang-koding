import type { ExamPackage, ExamSettings, LearningModule } from './types.ts';

export const DEFAULT_EXAM_SETTINGS: ExamSettings = {
  schoolName: 'SMA Negeri 1 Nusantara',
  academicYear: '2026/2027 · Semester Ganjil',
  kkm: 75,
  defaultSubmissionTitle: 'Praktik Python',
  activeExamQuestion: '',
  examModeEnabled: false,
  autoFullscreen: true,
  strictTabSwitch: true,
  blockClipboard: true,
  allowDebugInExam: true,
};

export const DEFAULT_LEARNING_MODULES: LearningModule[] = [
  {
    id: 'mod-intro-python',
    title: '01. Pengenalan Variabel, Input & Output',
    grade: 'Tahap 1 · Dasar',
    topic: 'print(), Variabel & input()',
    duration: '15 menit',
    description:
      'Langkah pertama memahami Python: menyimpan data teks ke dalam variabel, membaca input pengguna, dan menampilkan kalimat dengan f-string.',
    material: `Di Python, kita menggunakan fungsi \`print()\` untuk menampilkan teks ke layar dan \`input()\` untuk membaca masukan pengguna.

Variabel dibuat langsung dengan tanda \`=\` tanpa perlu menentukan tipe data:

\`\`\`python
nama = input()
print(f"Halo, {nama}! Selamat belajar Python.")
\`\`\`

Gunakan huruf \`f\` sebelum tanda kutip (\`f"..."\`) agar nilai variabel di dalam \`{ }\` otomatis digabungkan ke dalam kalimat.`,
    objective:
      'Baca satu baris nama siswa dari input(), lalu cetak persis dengan format: "Halo, <nama>! Selamat belajar Python."',
    hints: [
      'Gunakan nama = input().strip() untuk membaca satu baris teks nama.',
      'Gunakan print(f"Halo, {nama}! Selamat belajar Python.") agar spasi dan tanda baca sesuai.',
    ],
    sampleInput: 'Alya',
    starterCode: {
      python: `# Tahap 1: Pengenalan Variabel & Output
nama = input().strip()

# Tulis perintah print menggunakan f-string di bawah ini:
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string nama;
    getline(cin, nama);
    cout << "Halo, " << nama << "! Selamat belajar Python." << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Nama Alya',
        input: 'Alya',
        expectedOutput: 'Halo, Alya! Selamat belajar Python.',
      },
      {
        id: 't2',
        label: 'Nama Budi Santoso',
        input: 'Budi Santoso',
        expectedOutput: 'Halo, Budi Santoso! Selamat belajar Python.',
      },
    ],
  },
  {
    id: 'mod-luas-persegi',
    title: '02. Input Angka & Operasi Aritmetika',
    grade: 'Tahap 2 · Dasar',
    topic: 'int(input()) & Operator Matematika',
    duration: '15 menit',
    description:
      'Pelajari cara mengonversi input teks menjadi bilangan bulat menggunakan int(), lalu menghitung luas dan keliling persegi panjang.',
    material: `Semua hasil dari \`input()\` bertipe teks (\`str\`). Untuk menghitung matematika, konversi ke bilangan bulat memakai \`int()\`:

\`\`\`python
panjang = int(input())
lebar = int(input())
luas = panjang * lebar
\`\`\`

Operator aritmetika dasar di Python:
- \`+\` penjumlahan, \`-\` pengurangan
- \`*\` perkalian, \`/\` pembagian desimal, \`//\` pembagian bulat, \`%\` sisa bagi`,
    objective:
      'Baca dua bilangan bulat (panjang dan lebar) dari input, lalu cetak "Luas: <luas>" pada baris pertama dan "Keliling: <keliling>" pada baris kedua.',
    hints: [
      'Rumus luas = panjang * lebar.',
      'Rumus keliling = 2 * (panjang + lebar).',
      'Cetak dua baris menggunakan print(f"Luas: {luas}") dan print(f"Keliling: {keliling}").',
    ],
    sampleInput: '12\n5',
    starterCode: {
      python: `# Tahap 2: Menghitung Luas dan Keliling Persegi Panjang
panjang = int(input())
lebar = int(input())

# Hitung luas dan keliling di bawah ini:
luas = 0
keliling = 0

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
    title: '03. Percabangan & Logika Keputusan',
    grade: 'Tahap 3 · Logika',
    topic: 'Struktur if / elif / else',
    duration: '20 menit',
    description:
      'Gunakan percabangan untuk menentukan predikat nilai siswa secara otomatis berdasarkan rentang skor 0 hingga 100.',
    material: `Percabangan di Python memakai \`if\`, \`elif\`, dan \`else\` dengan **indentasi (spasi 4 ketuk)** di dalamnya:

\`\`\`python
if nilai >= 85:
    predikat = "A"
elif nilai >= 75:
    predikat = "B"
else:
    predikat = "C"
\`\`\`

Python memeriksa kondisi dari atas ke bawah dan langsung masuk ke blok pertama yang bernilai \`True\`.`,
    objective:
      'Terima satu bilangan bulat nilai (0–100). Cetak "A" jika >= 85, "B" jika >= 75, "C" jika >= 65, dan "D" jika di bawah 65.',
    hints: [
      'Periksa kondisi dari rentang tertinggi (>= 85) ke terendah agar logika tidak tumpang tindih.',
      'Pastikan output hanya huruf kapital predikat (A, B, C, atau D).',
    ],
    sampleInput: '82',
    starterCode: {
      python: `# Tahap 3: Menentukan Predikat Nilai Rapor
nilai = int(input())

# Lengkapi logika if / elif / else di bawah ini:
predikat = ""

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
    title: '04. Perulangan & Pola Akumulator',
    grade: 'Tahap 4 · Iterasi',
    topic: 'Perulangan for & range()',
    duration: '25 menit',
    description:
      'Pahami pola akumulator dalam perulangan untuk menjumlahkan seluruh bilangan genap dari 1 sampai N.',
    material: `Untuk mengulang dari \`1\` hingga \`n\`, gunakan \`range(1, n + 1)\`. Operator modulo \`%\` mencari sisa pembagian:

\`\`\`python
total = 0
for angka in range(1, n + 1):
    if angka % 2 == 0:
        total += angka
\`\`\`

Perhatikan bahwa batas akhir \`range(start, stop)\` tidak ikut dihitung, sehingga kita menulis \`n + 1\`.`,
    objective:
      'Baca bilangan bulat positif N. Hitung dan cetak jumlah semua bilangan genap dari 1 sampai N (inklusif).',
    hints: [
      'Inisialisasi variabel total = 0 sebelum loop for.',
      'Gunakan syarat if angka % 2 == 0: untuk mengecek bilangan genap.',
    ],
    sampleInput: '10',
    starterCode: {
      python: `# Tahap 4: Menjumlahkan Bilangan Genap dari 1 sampai N
n = int(input())
total = 0

# Tulis perulangan for dari 1 hingga n di bawah ini:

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
    title: '05. List & Pengolahan Statistik Data',
    grade: 'Tahap 5 · Struktur Data',
    topic: 'List, map() & Nilai Maksimum',
    duration: '30 menit',
    description:
      'Olah daftar nilai ujian satu kelas untuk menemukan nilai tertinggi dan rata-rata bulat.',
    material: `\`list\` menyimpan banyak data dalam satu variabel. Untuk membaca deretan angka dalam satu baris dipisahkan spasi:

\`\`\`python
daftar_nilai = list(map(int, input().split()))
\`\`\`

Anda dapat menelusuri setiap elemen list dengan \`for skor in daftar_nilai:\` atau memakai fungsi bawaan seperti \`max(daftar_nilai)\` dan \`sum(daftar_nilai)\`.`,
    objective:
      'Baris pertama berisi N (jumlah siswa). Baris kedua berisi N bilangan nilai dipisahkan spasi. Cetak "Tertinggi: X" dan "Rata-rata: Y" (pembagian bulat // N).',
    hints: [
      'Gunakan list(map(int, input().split())) untuk membaca daftar nilai.',
      'Gunakan pembagian bulat jumlah // n untuk menghitung rata-rata.',
    ],
    sampleInput: '5\n70 85 90 80 75',
    starterCode: {
      python: `# Tahap 5: Statistik Nilai Ujian Kelas
n = int(input())
daftar_nilai = list(map(int, input().split()))

# Hitung nilai tertinggi dan rata-rata bulat di bawah ini:
tertinggi = 0
rata_rata = 0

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
    title: '06. Fungsi Modular (def) & Rekursi',
    grade: 'Tahap 6 · Modularitas',
    topic: 'def Fungsi & return',
    duration: '30 menit',
    description:
      'Susun fungsi terstruktur menggunakan def dan return untuk menghitung nilai faktorial N!.',
    material: `Fungsi membuat kode rapi dan dapat dipakai ulang. Gunakan kata kunci \`def\` dan \`return\`:

\`\`\`python
def faktorial(n):
    if n <= 1:
        return 1
    return n * faktorial(n - 1)
\`\`\`

Setiap fungsi rekursif wajib memiliki kondisi berhenti (*base case*) agar tidak memanggil dirinya tanpa henti.`,
    objective:
      'Baca bilangan bulat non-negatif N (0 <= N <= 12), lalu buat fungsi faktorial(n) dan cetak hasil N!.',
    hints: [
      'Basis rekursi (atau nilai awal iterasi) adalah 0! = 1 dan 1! = 1.',
      'Pastikan fungsi mengembalikan nilai dengan return, lalu cetak dengan print().',
    ],
    sampleInput: '5',
    starterCode: {
      python: `# Tahap 6: Menghitung Faktorial dengan Fungsi
def faktorial(n):
    # Lengkapi isi fungsi faktorial di bawah ini:
    return 1

angka = int(input())
print(faktorial(angka))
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
  {
    id: 'mod-dict-siswa',
    title: '07. Dictionary & Kamus Data Mapel',
    grade: 'Tahap 7 · Lanjutan',
    topic: 'Dictionary (dict) & .get()',
    duration: '30 menit',
    description:
      'Gunakan struktur data dictionary (key-value) untuk menyimpan pasangan nama mata pelajaran dan nilainya, lalu lakukan pencarian data.',
    material: `\`dict\` (dictionary) memetakan kunci (\`key\`) ke sebuah nilai (\`value\`):

\`\`\`python
nilai_mapel = {}
nilai_mapel["Matematika"] = 90
print(nilai_mapel.get("Fisika", "Tidak ditemukan"))
\`\`\`

Metode \`.get(kunci, default)\` aman dipakai karena mengembalikan nilai \`default\` jika kunci tidak ada tanpa menimbulkan \`KeyError\`.`,
    objective:
      'Baris pertama berisi N. N baris berikutnya masing-masing berisi "<mapel> <nilai>". Baris terakhir berisi nama mapel yang dicari. Cetak nilainya, atau "Tidak ditemukan" jika tidak ada.',
    hints: [
      'Gunakan bagian = input().split() lalu simpan data[bagian[0]] = int(bagian[1]).',
      'Cetak dengan print(data.get(cari, "Tidak ditemukan")).',
    ],
    sampleInput: '3\nMatematika 90\nInformatika 95\nFisika 85\nInformatika',
    starterCode: {
      python: `# Tahap 7: Kamus Nilai Mata Pelajaran dengan Dictionary
n = int(input())
data = {}

for _ in range(n):
    mapel, skor = input().split()
    data[mapel] = int(skor)

cari = input().strip()
# Cetak nilai mapel yang dicari atau "Tidak ditemukan" di bawah ini:
`,
      cpp: `#include <iostream>
#include <map>
#include <string>
using namespace std;

int main() {
    int n;
    cin >> n;
    map<string, int> data;
    for (int i = 0; i < n; i++) {
        string mapel;
        int skor;
        cin >> mapel >> skor;
        data[mapel] = skor;
    }
    string cari;
    cin >> cari;
    if (data.count(cari)) cout << data[cari] << endl;
    else cout << "Tidak ditemukan" << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Mapel Ditemukan',
        input: '3\nMatematika 90\nInformatika 95\nFisika 85\nInformatika',
        expectedOutput: '95',
      },
      {
        id: 't2',
        label: 'Mapel Tidak Ada',
        input: '2\nMatematika 88\nBiologi 80\nKimia',
        expectedOutput: 'Tidak ditemukan',
      },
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
