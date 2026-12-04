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
    id: 'mod-variabel-tipe-data',
    title: '01. Mengenal Variabel dan Tipe Data',
    grade: 'Tahap 1 · Fondasi',
    topic: 'Variabel, str, int, float & bool',
    duration: '15 menit',
    order: 1,
    description:
      'Pahami cara menyimpan data ke dalam variabel dan mengenal tipe data dasar di Python seperti teks (str), bilangan bulat (int), desimal (float), dan logika (bool).',
    material: `Di Python, variabel berfungsi sebagai wadah untuk menyimpan data menggunakan tanda \`=\` tanpa perlu mendeklarasikan tipe datanya terlebih dahulu:

\`\`\`python
nama = "Alya"       # str (teks)
umur = 16           # int (bilangan bulat)
tinggi = 162.5      # float (bilangan desimal)
status_aktif = True # bool (True atau False)
\`\`\`

Anda dapat memeriksa tipe data variabel menggunakan fungsi \`type(variabel)\`, dan mengubah teks angka menjadi bilangan bulat memakai \`int()\`.`,
    objective:
      'Baca nama (str) di baris pertama dan umur (int) di baris kedua dari input(). Buat variabel status_aktif = True, lalu cetak tepat 3 baris: "Nama: <nama>", "Umur: <umur>", dan "Aktif: True".',
    hints: [
      'Gunakan nama = input().strip() untuk membaca teks nama.',
      'Gunakan umur = int(input()) untuk membaca umur sebagai bilangan bulat.',
      'Cetak dengan print(f"Nama: {nama}"), print(f"Umur: {umur}"), dan print(f"Aktif: {status_aktif}").',
    ],
    sampleInput: 'Alya\n16',
    starterCode: {
      python: `# Tahap 1: Mengenal Variabel dan Tipe Data
nama = input().strip()
umur = int(input())
status_aktif = True

# Cetak ketiga variabel sesuai format pada tugas di bawah ini:
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string nama;
    int umur;
    getline(cin, nama);
    cin >> umur;
    cout << "Nama: " << nama << endl;
    cout << "Umur: " << umur << endl;
    cout << "Aktif: True" << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Data Alya (16)',
        input: 'Alya\n16',
        expectedOutput: 'Nama: Alya\nUmur: 16\nAktif: True',
      },
      {
        id: 't2',
        label: 'Data Bagas (17)',
        input: 'Bagas\n17',
        expectedOutput: 'Nama: Bagas\nUmur: 17\nAktif: True',
      },
    ],
  },
  {
    id: 'mod-input-output',
    title: '02. Fungsi input dan output di Python',
    grade: 'Tahap 2 · Dasar',
    topic: 'input(), print() & f-string',
    duration: '15 menit',
    order: 2,
    description:
      'Pelajari cara membaca masukan interaktif dari pengguna menggunakan fungsi input() dan menampilkan keluaran yang rapi dengan print() serta f-string.',
    material: `Fungsi \`input()\` selalu membaca satu baris teks dari pengguna, sedangkan \`print()\` menampilkannya ke layar:

\`\`\`python
nama = input().strip()
kelas = input().strip()
print(f"Siswa {nama} berada di kelas {kelas}.")
\`\`\`

Tips penting:
- Gunakan \`.strip()\` agar spasi berlebih di awal atau akhir input ikut terhapus.
- Pakai \`f"..."\` (*f-string*) untuk menyisipkan variabel langsung ke dalam teks output.`,
    objective:
      'Baca nama pada baris pertama dan kelas pada baris kedua dari input(). Cetak tepat satu baris berbunyi: "Siswa <nama> berada di kelas <kelas>."',
    hints: [
      'Pastikan titik di akhir kalimat ikut dicetak.',
      'Gunakan print(f"Siswa {nama} berada di kelas {kelas}.").',
    ],
    sampleInput: 'Habibah\nX-9',
    starterCode: {
      python: `# Tahap 2: Fungsi input dan output di Python
nama = input().strip()
kelas = input().strip()

# Tampilkan kalimat output sesuai tugas di bawah ini:
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string nama, kelas;
    getline(cin, nama);
    getline(cin, kelas);
    cout << "Siswa " << nama << " berada di kelas " << kelas << "." << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Habibah (X-9)',
        input: 'Habibah\nX-9',
        expectedOutput: 'Siswa Habibah berada di kelas X-9.',
      },
      {
        id: 't2',
        label: 'Dimas (XI-2)',
        input: 'Dimas\nXI-2',
        expectedOutput: 'Siswa Dimas berada di kelas XI-2.',
      },
    ],
  },
  {
    id: 'mod-operator-python',
    title: '03. Operator di Python',
    grade: 'Tahap 3 · Dasar',
    topic: 'Operator Aritmetika & Perbandingan',
    duration: '20 menit',
    order: 3,
    description:
      'Kuasai penggunaan operator aritmetika (+, -, *, /, //, %, **) dan ekspresi perhitungan matematis di Python.',
    material: `Python menyediakan operator aritmetika untuk mengolah data angka:

- \`+\` Penjumlahan, \`-\` Pengurangan, \`*\` Perkalian
- \`/\` Pembagian desimal, \`//\` Pembagian bulat, \`%\` Sisa bagi (modulo), \`**\` Pangkat

Contoh menghitung luas dan keliling:
\`\`\`python
luas = panjang * lebar
keliling = 2 * (panjang + lebar)
\`\`\``,
    objective:
      'Baca dua bilangan bulat (panjang dan lebar) dari input(), hitung luas dan kelilingnya, lalu cetak "Luas: <luas>" pada baris pertama dan "Keliling: <keliling>" pada baris kedua.',
    hints: [
      'Gunakan tanda kurung pada 2 * (panjang + lebar) agar penjumlahan dikerjakan lebih dulu.',
      'Pastikan panjang dan lebar sudah dikonversi dengan int(input()).',
    ],
    sampleInput: '12\n5',
    starterCode: {
      python: `# Tahap 3: Operator di Python
panjang = int(input())
lebar = int(input())

# Hitung luas dan keliling menggunakan operator aritmetika:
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
    id: 'mod-percabangan-python',
    title: '04. Percabangan di Python',
    grade: 'Tahap 4 · Logika',
    topic: 'if / elif / else',
    duration: '20 menit',
    order: 4,
    description:
      'Gunakan struktur percabangan untuk mengambil keputusan secara otomatis berdasarkan kondisi nilai tertentu.',
    material: `Percabangan di Python menggunakan kata kunci \`if\`, \`elif\`, dan \`else\` disertai **indentasi (4 spasi)** di dalam setiap bloknya:

\`\`\`python
if nilai >= 85:
    predikat = "A"
elif nilai >= 75:
    predikat = "B"
elif nilai >= 65:
    predikat = "C"
else:
    predikat = "D"
\`\`\`

Python mengevaluasi syarat dari atas ke bawah dan hanya mengeksekusi cabang pertama yang bernilai \`True\`.`,
    objective:
      'Terima satu bilangan bulat nilai (0–100). Cetak "A" jika >= 85, "B" jika >= 75, "C" jika >= 65, dan "D" jika di bawah 65.',
    hints: [
      'Periksa syarat dari nilai tertinggi (>= 85) ke terendah agar kondisi tidak tertukar.',
      'Pastikan output hanya satu huruf kapital: A, B, C, atau D.',
    ],
    sampleInput: '82',
    starterCode: {
      python: `# Tahap 4: Percabangan di Python
nilai = int(input())

# Tulis logika if / elif / else di bawah ini:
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
    id: 'mod-perulangan-python',
    title: '05. Perulangan di Python',
    grade: 'Tahap 5 · Iterasi',
    topic: 'for, range() & while',
    duration: '25 menit',
    order: 5,
    description:
      'Pelajari cara mengulang blok kode menggunakan for/range dan pola akumulator untuk menjumlahkan bilangan genap dari 1 sampai N.',
    material: `Untuk mengulang dari \`1\` hingga \`n\`, gunakan \`range(1, n + 1)\`. Kombinasikan dengan operator modulo \`%\` untuk memeriksa bilangan genap:

\`\`\`python
total = 0
for angka in range(1, n + 1):
    if angka % 2 == 0:
        total += angka
\`\`\`

Ingat bahwa nilai batas atas \`range(awal, batas)\` tidak ikut dihitung, jadi tuliskan \`n + 1\` agar \`n\` ikut diproses.`,
    objective:
      'Baca bilangan bulat positif N. Hitung dan cetak jumlah semua bilangan genap dari 1 sampai N (inklusif).',
    hints: [
      'Siapkan variabel total = 0 sebelum perulangan dimulai.',
      'Gunakan kondisi if angka % 2 == 0: di dalam loop for.',
    ],
    sampleInput: '10',
    starterCode: {
      python: `# Tahap 5: Perulangan di Python
n = int(input())
total = 0

# Tulis perulangan for untuk menjumlahkan bilangan genap 1..n:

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
    id: 'mod-struktur-list',
    title: '06. Struktur Data List',
    grade: 'Tahap 6 · Struktur Data',
    topic: 'List, Indexing & Iterasi Elemen',
    duration: '30 menit',
    order: 6,
    description:
      'Gunakan struktur data list untuk menyimpan sekumpulan nilai dalam satu variabel, lalu cari nilai tertinggi dan rata-ratanya.',
    material: `\`list\` memungkinkan penyimpanan banyak elemen berurutan dalam satu variabel:

\`\`\`python
daftar_nilai = list(map(int, input().split()))
print(daftar_nilai[0])  # Elemen pertama
\`\`\`

Anda dapat menelusuri setiap elemen list memakai \`for skor in daftar_nilai:\` atau memanfaatkan fungsi \`max(daftar_nilai)\` dan \`sum(daftar_nilai)\`.`,
    objective:
      'Baris pertama berisi N (jumlah data). Baris kedua berisi N bilangan nilai dipisahkan spasi. Cetak "Tertinggi: X" dan "Rata-rata: Y" (pembagian bulat // N).',
    hints: [
      'Gunakan max(daftar_nilai) atau bandingkan satu per satu dalam perulangan.',
      'Gunakan sum(daftar_nilai) // n untuk menghitung rata-rata bilangan bulat.',
    ],
    sampleInput: '5\n70 85 90 80 75',
    starterCode: {
      python: `# Tahap 6: Struktur Data List
n = int(input())
daftar_nilai = list(map(int, input().split()))

# Olah list untuk mencari nilai tertinggi dan rata-rata bulat:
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
        label: '5 Nilai',
        input: '5\n70 85 90 80 75',
        expectedOutput: 'Tertinggi: 90\nRata-rata: 80',
      },
      {
        id: 't2',
        label: '4 Nilai',
        input: '4\n60 100 80 80',
        expectedOutput: 'Tertinggi: 100\nRata-rata: 80',
      },
    ],
  },
  {
    id: 'mod-fungsi-python',
    title: '07. Fungsi di Python',
    grade: 'Tahap 7 · Modularitas',
    topic: 'def Fungsi, Parameter & return',
    duration: '30 menit',
    order: 7,
    description:
      'Bangun fungsi modular sendiri menggunakan def dan return untuk memecah logika perhitungan menjadi blok kode yang rapi.',
    material: `Fungsi didefinisikan dengan kata kunci \`def\` dan mengembalikan hasil dengan \`return\`:

\`\`\`python
def faktorial(n):
    if n <= 1:
        return 1
    return n * faktorial(n - 1)
\`\`\`

Dengan fungsi, logika program menjadi terstruktur, mudah dibaca, dan dapat dipanggil berulang kali dengan parameter berbeda.`,
    objective:
      'Baca bilangan bulat non-negatif N (0 <= N <= 12). Lengkapi fungsi faktorial(n) menggunakan def & return, lalu cetak hasil N!.',
    hints: [
      'Jika n <= 1, kembalikan 1 karena 0! = 1 dan 1! = 1.',
      'Untuk n > 1, Anda bisa memakai rekursi (n * faktorial(n - 1)) atau perulangan for.',
    ],
    sampleInput: '5',
    starterCode: {
      python: `# Tahap 7: Fungsi di Python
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
