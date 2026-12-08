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
  blockClipboardInModules: true,
  allowDebugInExam: true,
  showExamResultDirectly: true,
};

export const DEFAULT_LEARNING_MODULES: LearningModule[] = [
  {
    id: 'mod-variabel-tipe-data',
    title: '01. Mengenal Variabel dan Tipe Data',
    grade: 'Tahap 1 · Fondasi',
    topic: 'Variabel, Tipe Data & Konversi',
    duration: '20 menit',
    order: 1,
    description:
      'Pelajari cara membuat dan menghapus variabel di Python, aturan penulisan nama variabel, jenis-jenis tipe data (str, int, float, bool), serta konversi tipe data.',
    material: `## 1. Mengenal Variabel di Python
**Variabel** adalah tempat di dalam memori komputer untuk menyimpan data sementara selama program berjalan. Nilai di dalam variabel bersifat *mutable*, artinya nilainya dapat diubah kapan saja.

Di Python, kamu tidak perlu menuliskan tipe data secara eksplisit (*dynamic typing*). Cukup gunakan tanda \`=\` dengan format \`nama_variabel = nilai\`:

\`\`\`python
nama = "Alya"
umur = 16
tinggi = 162.5
status_aktif = True

print(nama)
print(umur)
\`\`\`

Jika sebuah variabel sudah tidak dipakai lagi, kamu bisa menghapusnya dari memori dengan perintah \`del()\`:

\`\`\`python
sementara = "uji coba"
del(sementara)
\`\`\`

## 2. Aturan Penulisan Nama Variabel
Agar program tidak mengalami *error*, penulisan nama variabel di Python wajib mengikuti aturan berikut:
1. **Karakter pertama** harus berupa **huruf** atau **garis bawah (\`_\`)**. Contoh benar: \`nama\`, \`_nilai\`, \`nama_siswa\`.
2. **Karakter selanjutnya** boleh berupa huruf, garis bawah (\`_\`), atau angka. Contoh benar: \`nilai1\`, \`skor_2\`, \`__data\`.
3. **Case-sensitive** (peka terhadap huruf besar/kecil). Variabel \`Nama\` dan \`nama\` dianggap sebagai dua variabel yang berbeda.
4. **Tidak boleh menggunakan kata kunci (keyword)** bawaan Python seperti \`if\`, \`else\`, \`for\`, \`while\`, \`def\`, atau \`class\`.

## 3. Mengenal Tipe Data di Python
**Tipe data** adalah jenis data yang disimpan di dalam variabel. Berikut 4 tipe data dasar yang paling sering digunakan:
- **String (\`str\`)**: Teks atau kumpulan karakter, diapit tanda kutip \`"..."\` atau \`'...'\`. Contoh: \`"Python"\`, \`"Alya"\`.
- **Integer (\`int\`)**: Bilangan bulat positif, nol, atau negatif. Contoh: \`16\`, \`0\`, \`-5\`.
- **Float (\`float\`)**: Bilangan pecahan / desimal menggunakan tanda titik. Contoh: \`162.5\`, \`3.14\`.
- **Boolean (\`bool\`)**: Nilai kebenaran logika, hanya terdiri dari \`True\` atau \`False\`.

Untuk memeriksa tipe data sebuah variabel, gunakan fungsi bawaan \`type()\`:

\`\`\`python
nama = "Budi"
umur = 17
tinggi = 170.5
lulus = True

print(type(nama))    # <class 'str'>
print(type(umur))    # <class 'int'>
print(type(tinggi))  # <class 'float'>
print(type(lulus))   # <class 'bool'>
\`\`\`

## 4. Konversi Tipe Data
Fungsi \`input()\` selalu menghasilkan data bertipe **String (\`str\`)**. Jika kamu ingin menghitung angka dari input pengguna, ubah terlebih dahulu tipe datanya memakai fungsi konversi berikut:
- \`int()\` — mengubah ke bilangan bulat (*integer*).
- \`float()\` — mengubah ke bilangan desimal (*float*).
- \`str()\` — mengubah ke teks (*string*).
- \`bool()\` — mengubah ke nilai logika (*boolean*).

\`\`\`python
umur_teks = input()          # masih bertipe str, misal "16"
umur = int(umur_teks)        # dikonversi menjadi int (16)
tinggi = float(input())      # dikonversi menjadi float (162.5)
umur_tahun_depan = umur + 1
print(umur_tahun_depan)      # 17
\`\`\`

Referensi materi: Petani Kode — *Belajar Pemrograman Python: Mengenal Variabel dan Tipe Data*.`,
    objective:
      'Buat program biodata siswa yang membaca 3 baris input: (1) nama (str), (2) umur (konversi ke int), dan (3) tinggi badan dalam cm (konversi ke float). Buat variabel status_aktif = True (bool) dan hitung umur_tahun_depan = umur + 1. Cetak tepat 4 baris dengan format:\nNama: <nama>\nUmur Tahun Depan: <umur_tahun_depan>\nTinggi: <tinggi> cm\nAktif: True',
    hints: [
      'Gunakan nama = input().strip() untuk membaca teks nama (str).',
      'Konversi input baris ke-2 menjadi bilangan bulat dengan umur = int(input()) dan baris ke-3 menjadi desimal dengan tinggi = float(input()).',
      'Buat variabel status_aktif = True dan umur_tahun_depan = umur + 1.',
      'Cetak keempat baris menggunakan f-string: print(f"Nama: {nama}"), print(f"Umur Tahun Depan: {umur_tahun_depan}"), print(f"Tinggi: {tinggi} cm"), dan print(f"Aktif: {status_aktif}").',
    ],
    sampleInput: 'Alya\n16\n162.5',
    starterCode: {
      python: `# Modul 1: Mengenal Variabel dan Tipe Data
# 1. Baca input nama (str), umur (int), dan tinggi (float)
nama = input().strip()
umur = int(input())
tinggi = float(input())

# 2. Buat variabel status_aktif (bool) dan hitung umur_tahun_depan
status_aktif = True
umur_tahun_depan = umur + 1

# 3. Cetak hasil tepat 4 baris sesuai ketentuan Tugas Latihan:
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string nama;
    int umur;
    double tinggi;
    getline(cin, nama);
    cin >> umur >> tinggi;
    cout << "Nama: " << nama << endl;
    cout << "Umur Tahun Depan: " << (umur + 1) << endl;
    cout << "Tinggi: " << tinggi << " cm" << endl;
    cout << "Aktif: True" << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Uji 1 — Alya (16 th, 162.5 cm)',
        input: 'Alya\n16\n162.5',
        expectedOutput: 'Nama: Alya\nUmur Tahun Depan: 17\nTinggi: 162.5 cm\nAktif: True',
      },
      {
        id: 't2',
        label: 'Uji 2 — Bagas (17 th, 170.0 cm)',
        input: 'Bagas\n17\n170.0',
        expectedOutput: 'Nama: Bagas\nUmur Tahun Depan: 18\nTinggi: 170.0 cm\nAktif: True',
      },
      {
        id: 't3',
        label: 'Uji 3 — Citra (15 th, 155.4 cm)',
        input: 'Citra\n15\n155.4',
        expectedOutput: 'Nama: Citra\nUmur Tahun Depan: 16\nTinggi: 155.4 cm\nAktif: True',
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
    topic: 'if, elif, else & Indentasi',
    duration: '25 menit',
    order: 4,
    description:
      'Pelajari cara mengambil keputusan di Python menggunakan percabangan if, if/else, dan if/elif/else beserta aturan indentasi blok kode.',
    material: `## 1. Apa itu Percabangan?
**Percabangan** (*conditional statement*) adalah struktur kontrol yang membuat program dapat memilih langkah berbeda berdasarkan suatu kondisi bernilai **benar (\`True\`)** atau **salah (\`False\`)**.

Dengan percabangan, program bisa mengambil keputusan otomatis — misalnya menentukan apakah seorang siswa lulus ujian atau harus remedial.

## 2. Aturan Indentasi dan Blok Kode
Berbeda dengan C++ atau Java yang memakai kurung kurawal \`{ }\`, **Python menandai blok kode menggunakan tanda titik dua (\`:\`) dan indentasi (4 spasi atau 1 tab)**.
- Setiap baris di dalam blok \`if\`, \`elif\`, atau \`else\` **wajib menjorok ke dalam** secara konsisten.
- Jika lupa memberi indentasi, Python akan menampilkan error **\`IndentationError\`**.

\`\`\`python
# Contoh BENAR (memakai indentasi 4 spasi)
status = "aktif"
if status == "aktif":
    print("Akun dapat digunakan")

# Contoh SALAH (tidak ada indentasi -> IndentationError)
# if status == "aktif":
# print("Akun dapat digunakan")
\`\`\`

## 3. Percabangan \`if\` (Satu Kondisi)
Digunakan saat perintah hanya perlu dijalankan jika kondisi bernilai \`True\`. Jika \`False\`, blok kode dilewati begitu saja.

\`\`\`python
umur = 18
if umur >= 17:
    print("Sudah boleh membuat KTP")
\`\`\`

## 4. Percabangan \`if / else\` (Dua Pilihan)
Digunakan jika ada dua kemungkinan: satu aksi saat kondisi \`True\`, dan aksi alternatif saat kondisi \`False\`.

\`\`\`python
nilai = 68
if nilai >= 70:
    print("Selamat, kamu lulus!")
else:
    print("Tetap semangat, silakan remedial.")
\`\`\`

## 5. Percabangan \`if / elif / else\` (Banyak Pilihan)
Digunakan apabila terdapat lebih dari dua pilihan keputusan. Kata kunci **\`elif\`** (*else if*) memeriksa kondisi berikutnya jika kondisi sebelumnya bernilai \`False\`. Python mengevaluasi syarat **dari atas ke bawah** dan hanya menjalankan cabang pertama yang cocok.

\`\`\`python
nilai = 82

if nilai >= 90:
    grade = "A"
elif nilai >= 80:
    grade = "B"
elif nilai >= 70:
    grade = "C"
elif nilai >= 60:
    grade = "D"
else:
    grade = "E"

print(f"Grade: {grade}")
\`\`\`

Referensi materi: Petani Kode — *Belajar Pemrograman Python: Memahami Percabangan untuk Membuat Logika Program*.`,
    objective:
      'Buat program penentu grade dan status kelulusan! Baca satu bilangan bulat nilai (0–100) dari input(). Tentukan grade dengan if/elif/else: A jika nilai >= 90, B jika >= 80, C jika >= 70, D jika >= 60, dan E jika < 60. Tentukan juga status dengan if/else: "Lulus" jika nilai >= 70, selain itu "Remedial". Cetak tepat 2 baris:\nGrade: <grade>\nStatus: <status>',
    hints: [
      'Baca input sebagai bilangan bulat dengan nilai = int(input()).',
      'Susun syarat if/elif/else mulai dari nilai tertinggi (>= 90, >= 80, >= 70, >= 60, else) agar kondisi tidak tertukar.',
      'Gunakan percabangan if/else terpisah untuk menentukan status = "Lulus" jika nilai >= 70, selain itu status = "Remedial".',
      'Cetak tepat 2 baris: print(f"Grade: {grade}") dan print(f"Status: {status}").',
    ],
    sampleInput: '82',
    starterCode: {
      python: `# Modul 4: Percabangan di Python (if / elif / else)
nilai = int(input())

# 1. Tentukan grade (A, B, C, D, atau E) menggunakan if / elif / else:
grade = ""

# 2. Tentukan status ("Lulus" jika nilai >= 70, selain itu "Remedial"):
status = ""

# 3. Cetak hasil tepat 2 baris sesuai ketentuan Tugas Latihan:
print(f"Grade: {grade}")
print(f"Status: {status}")
`,
      cpp: `#include <iostream>
#include <string>
using namespace std;

int main() {
    int nilai;
    cin >> nilai;
    string grade;

    if (nilai >= 90) {
        grade = "A";
    } else if (nilai >= 80) {
        grade = "B";
    } else if (nilai >= 70) {
        grade = "C";
    } else if (nilai >= 60) {
        grade = "D";
    } else {
        grade = "E";
    }

    string status = (nilai >= 70) ? "Lulus" : "Remedial";
    cout << "Grade: " << grade << endl;
    cout << "Status: " << status << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'Uji 1 — Nilai 95 (A / Lulus)', input: '95', expectedOutput: 'Grade: A\nStatus: Lulus' },
      { id: 't2', label: 'Uji 2 — Nilai 82 (B / Lulus)', input: '82', expectedOutput: 'Grade: B\nStatus: Lulus' },
      { id: 't3', label: 'Uji 3 — Nilai 70 (C / Lulus)', input: '70', expectedOutput: 'Grade: C\nStatus: Lulus' },
      { id: 't4', label: 'Uji 4 — Nilai 64 (D / Remedial)', input: '64', expectedOutput: 'Grade: D\nStatus: Remedial' },
      { id: 't5', label: 'Uji 5 — Nilai 45 (E / Remedial)', input: '45', expectedOutput: 'Grade: E\nStatus: Remedial' },
    ],
  },
  {
    id: 'mod-perulangan-python',
    title: '05. Perulangan di Python',
    grade: 'Dasar Python',
    topic: 'for, range(), while, break & continue',
    duration: '25 menit',
    order: 5,
    description:
      'Pelajari cara mengulang blok kode secara otomatis di Python menggunakan for, fungsi range(), while, serta kontrol alur break dan continue.',
    material: `## 1. Apa itu Perulangan?
**Perulangan** (*looping*) memungkinkan program menjalankan satu blok kode berkali-kali secara otomatis tanpa harus menulis ulang kode yang sama. Di Python terdapat dua jenis perulangan:
- **Counted Loop (\`for\`)**: jumlah perulangannya sudah diketahui pasti.
- **Uncounted Loop (\`while\`)**: jumlah perulangannya bergantung pada syarat/kondisi tertentu.

## 2. Perulangan \`for\` dan Fungsi \`range()\`
Perulangan \`for\` sering dipasangkan dengan fungsi \`range()\` untuk menghasilkan deretan angka otomatis:
- \`range(5)\` menghasilkan \`0, 1, 2, 3, 4\`.
- \`range(1, 6)\` menghasilkan \`1, 2, 3, 4, 5\` (batas akhir tidak ikut).
- \`range(2, 11, 2)\` menghasilkan \`2, 4, 6, 8, 10\` (dengan langkah 2).

\`\`\`python
for i in range(1, 6):
    print(f"Perulangan ke-{i}")

# Perulangan juga bisa langsung menelusuri isi list
buah = ["apel", "mangga", "jeruk"]
for item in buah:
    print(item)
\`\`\`

## 3. Perulangan \`while\`
Perulangan \`while\` terus berjalan selama kondisinya bernilai \`True\`. Pastikan selalu mengubah variabel kondisi di dalam blok \`while\` agar tidak terjadi *infinite loop* (perulangan tanpa henti).

\`\`\`python
hitung = 1
while hitung <= 5:
    print(f"Hitungan ke-{hitung}")
    hitung += 1
\`\`\`

## 4. Kontrol Alur: \`break\` dan \`continue\`
- **\`break\`**: menghentikan perulangan secara paksa sebelum selesai.
- **\`continue\`**: melompati sisa kode pada iterasi saat ini dan langsung lanjut ke iterasi berikutnya.

\`\`\`python
for angka in range(1, 10):
    if angka == 6:
        break          # berhenti total saat angka == 6
    if angka % 2 == 0:
        continue       # lewati angka genap
    print(angka)       # hanya mencetak 1, 3, 5
\`\`\`

Referensi materi: Petani Kode — *Belajar Pemrograman Python: Memahami Perulangan*.`,
    objective:
      'Baca satu bilangan bulat positif N dari input(). Gunakan perulangan for dengan range(1, N + 1) untuk menghitung: (1) total_genap yaitu jumlah semua bilangan genap dari 1 sampai N, dan (2) jumlah_ganjil yaitu banyaknya bilangan ganjil dari 1 sampai N. Cetak tepat 2 baris:\nTotal Genap: <total_genap>\nJumlah Ganjil: <jumlah_ganjil>',
    hints: [
      'Siapkan variabel awal total_genap = 0 dan jumlah_ganjil = 0 sebelum perulangan dimulai.',
      'Gunakan for angka in range(1, n + 1): agar angka 1 sampai N ikut diproses.',
      'Di dalam loop, cek if angka % 2 == 0: lalu tambahkan total_genap += angka, sedangkan else: tambahkan jumlah_ganjil += 1.',
      'Cetak tepat 2 baris: print(f"Total Genap: {total_genap}") dan print(f"Jumlah Ganjil: {jumlah_ganjil}").',
    ],
    sampleInput: '10',
    starterCode: {
      python: `# Modul 5: Perulangan di Python (for, range, while)
n = int(input())
total_genap = 0
jumlah_ganjil = 0

# Tulis perulangan for dari 1 sampai n (inklusif) di bawah ini:


print(f"Total Genap: {total_genap}")
print(f"Jumlah Ganjil: {jumlah_ganjil}")
`,
      cpp: `#include <iostream>
using namespace std;

int main() {
    int n;
    cin >> n;
    int total_genap = 0;
    int jumlah_ganjil = 0;

    for (int angka = 1; angka <= n; angka++) {
        if (angka % 2 == 0) {
            total_genap += angka;
        } else {
            jumlah_ganjil++;
        }
    }

    cout << "Total Genap: " << total_genap << endl;
    cout << "Jumlah Ganjil: " << jumlah_ganjil << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'Uji 1 — N = 10', input: '10', expectedOutput: 'Total Genap: 30\nJumlah Ganjil: 5' },
      { id: 't2', label: 'Uji 2 — N = 6', input: '6', expectedOutput: 'Total Genap: 12\nJumlah Ganjil: 3' },
      { id: 't3', label: 'Uji 3 — N = 5', input: '5', expectedOutput: 'Total Genap: 6\nJumlah Ganjil: 3' },
      { id: 't4', label: 'Uji 4 — N = 1', input: '1', expectedOutput: 'Total Genap: 0\nJumlah Ganjil: 1' },
    ],
  },
  {
    id: 'mod-struktur-list',
    title: '06. Struktur Data List',
    grade: 'Dasar Python',
    topic: 'List, Indeks, append, insert, remove, del & Slicing',
    duration: '30 menit',
    order: 6,
    description:
      'Pelajari struktur data List di Python: indeks, menghitung panjang dengan len(), menambah elemen (append/insert), menghapus (remove/del), slicing, dan pengolahan data.',
    material: `## 1. Mengenal List dan Indeks
**List** adalah struktur data di Python untuk menyimpan banyak nilai sekaligus dalam satu variabel menggunakan kurung siku \`[ ]\`. List bersifat **berurutan** dan **mutable** (isinya dapat diubah).

Setiap elemen list memiliki nomor posisi bernama **indeks** yang selalu dimulai dari \`0\`. Kamu juga bisa memakai indeks negatif seperti \`-1\` untuk mengambil elemen terakhir.

\`\`\`python
buah = ["jeruk", "apel", "mangga", "duren"]
print(buah[0])   # jeruk (elemen pertama)
print(buah[2])   # mangga
print(buah[-1])  # duren (elemen terakhir)
\`\`\`

## 2. Menghitung Panjang List dengan \`len()\`
Gunakan fungsi \`len(nama_list)\` untuk mengetahui jumlah elemen di dalam list:

\`\`\`python
buah = ["jeruk", "apel", "mangga", "duren"]
print(len(buah))  # Output: 4
\`\`\`

## 3. Menambah Elemen: \`append()\` dan \`insert()\`
- **\`append(nilai)\`**: menambahkan elemen baru di **akhir** list.
- **\`insert(indeks, nilai)\`**: menyisipkan elemen pada **indeks tertentu**.

\`\`\`python
buah = ["jeruk", "apel", "mangga"]
buah.append("manggis")    # ['jeruk', 'apel', 'mangga', 'manggis']
buah.insert(1, "duku")    # ['jeruk', 'duku', 'apel', 'mangga', 'manggis']
\`\`\`

## 4. Menghapus Elemen: \`remove()\` dan \`del\`
- **\`remove(nilai)\`**: menghapus elemen berdasarkan **nilainya**.
- **\`del list[indeks]\`**: menghapus elemen berdasarkan **nomor indeksnya**.

\`\`\`python
buah = ["jeruk", "apel", "mangga", "duren"]
buah.remove("apel")   # menghapus 'apel'
del buah[0]           # menghapus elemen indeks ke-0 ('jeruk')
\`\`\`

## 5. Mengiris List (*Slicing*) & Fungsi Statistik
Gunakan \`list[awal:akhir]\` untuk mengambil sebagian elemen (indeks \`akhir\` tidak ikut). Untuk list berisi angka, Python menyediakan \`max()\`, \`min()\`, dan \`sum()\`.

\`\`\`python
nilai = [70, 85, 90, 80, 75]
print(nilai[1:4])          # [85, 90, 80]
print(max(nilai))          # 90
print(sum(nilai) // len(nilai))  # 80
\`\`\`

Referensi materi: Petani Kode — *Belajar Pemrograman Python: Memahami Struktur Data List*.`,
    objective:
      'Baris pertama input berisi daftar nilai ujian (bilangan bulat dipisahkan spasi). Baris kedua berisi satu nilai tambahan (bilangan bulat). Tambahkan nilai tambahan ke akhir list menggunakan .append(), lalu hitung jumlah data dengan len(), nilai tertinggi dengan max(), dan rata-rata bilangan bulat (sum // len). Cetak tepat 3 baris:\nJumlah Data: <jumlah>\nTertinggi: <tertinggi>\nRata-rata: <rata_rata>',
    hints: [
      'Ubah baris pertama menjadi list bilangan bulat dengan daftar_nilai = list(map(int, input().split())).',
      'Baca nilai tambahan dengan tambahan = int(input()), lalu masukkan ke akhir list memakai daftar_nilai.append(tambahan).',
      'Hitung jumlah = len(daftar_nilai), tertinggi = max(daftar_nilai), dan rata_rata = sum(daftar_nilai) // jumlah.',
      'Cetak tepat 3 baris sesuai format: Jumlah Data, Tertinggi, dan Rata-rata.',
    ],
    sampleInput: '70 85 90 80\n75',
    starterCode: {
      python: `# Modul 6: Struktur Data List di Python
daftar_nilai = list(map(int, input().split()))
tambahan = int(input())

# 1. Tambahkan nilai tambahan ke akhir daftar_nilai menggunakan .append():


# 2. Hitung jumlah data, nilai tertinggi, dan rata-rata bulat:
jumlah = 0
tertinggi = 0
rata_rata = 0

print(f"Jumlah Data: {jumlah}")
print(f"Tertinggi: {tertinggi}")
print(f"Rata-rata: {rata_rata}")
`,
      cpp: `#include <iostream>
#include <sstream>
#include <string>
#include <vector>
using namespace std;

int main() {
    string line;
    getline(cin, line);
    istringstream iss(line);
    vector<int> daftar;
    int x;
    while (iss >> x) daftar.push_back(x);
    int tambahan;
    cin >> tambahan;
    daftar.push_back(tambahan);

    int tertinggi = daftar[0];
    int total = 0;
    for (int v : daftar) {
        if (v > tertinggi) tertinggi = v;
        total += v;
    }
    cout << "Jumlah Data: " << daftar.size() << endl;
    cout << "Tertinggi: " << tertinggi << endl;
    cout << "Rata-rata: " << (total / (int)daftar.size()) << endl;
    return 0;
}
`,
    },
    testCases: [
      {
        id: 't1',
        label: 'Uji 1 — 4 nilai + 75',
        input: '70 85 90 80\n75',
        expectedOutput: 'Jumlah Data: 5\nTertinggi: 90\nRata-rata: 80',
      },
      {
        id: 't2',
        label: 'Uji 2 — 3 nilai + 80',
        input: '60 100 80\n80',
        expectedOutput: 'Jumlah Data: 4\nTertinggi: 100\nRata-rata: 80',
      },
      {
        id: 't3',
        label: 'Uji 3 — 3 nilai + 100',
        input: '50 60 70\n100',
        expectedOutput: 'Jumlah Data: 4\nTertinggi: 100\nRata-rata: 70',
      },
    ],
  },
  {
    id: 'mod-fungsi-python',
    title: '07. Fungsi di Python',
    grade: 'Dasar Python',
    topic: 'def, Parameter, return & Scope Variabel',
    duration: '30 menit',
    order: 7,
    description:
      'Pelajari cara membuat fungsi modular di Python menggunakan def, mengirim parameter, mengembalikan nilai dengan return, serta memahami variabel global dan lokal.',
    material: `## 1. Membuat dan Memanggil Fungsi dengan \`def\`
**Fungsi** adalah blok kode terstruktur yang diberi nama agar bisa dipanggil berulang kali tanpa menulis ulang kode yang sama. Di Python, fungsi dibuat menggunakan kata kunci **\`def\`** diikuti nama fungsi dan tanda kurung \`()\`.

\`\`\`python
def salam():
    print("Halo, Selamat Belajar Python!")

# Memanggil fungsi
salam()
\`\`\`

## 2. Fungsi dengan Parameter dan Argumen
**Parameter** adalah variabel di dalam tanda kurung saat mendefinisikan fungsi untuk menerima data masukan. Nilai yang dikirim saat memanggil fungsi disebut **argumen**.

\`\`\`python
def sapa_siswa(nama):
    print(f"Halo, {nama}! Semangat belajar ya.")

sapa_siswa("Alya")
sapa_siswa("Bagas")
\`\`\`

## 3. Mengembalikan Nilai dengan \`return\`
Agar hasil perhitungan dari sebuah fungsi bisa disimpan ke dalam variabel atau diolah kembali, gunakan kata kunci **\`return\`**:

\`\`\`python
def luas_persegi_panjang(panjang, lebar):
    luas = panjang * lebar
    return luas

hasil = luas_persegi_panjang(10, 5)
print(hasil)  # Output: 50
\`\`\`

## 4. Variabel Global dan Variabel Lokal
Ruang lingkup (*scope*) variabel menentukan di mana variabel dapat diakses:
- **Variabel Lokal**: dibuat di dalam fungsi, hanya bisa diakses di dalam fungsi tersebut.
- **Variabel Global**: dibuat di luar fungsi, dapat dibaca oleh seluruh fungsi di dalam program.

\`\`\`python
nama_sekolah = "SMAN 1 Nusantara"  # variabel global

def tampilkan_info():
    kelas = "XI"                   # variabel lokal
    print(f"{nama_sekolah} - Kelas {kelas}")

tampilkan_info()
\`\`\`

Referensi materi: Petani Kode — *Belajar Python: Memahami Fungsi dan Prosedur pada Python*.`,
    objective:
      'Lengkapi dua fungsi menggunakan def dan return: (1) hitung_luas(panjang, lebar) yang mengembalikan panjang * lebar, dan (2) hitung_keliling(panjang, lebar) yang mengembalikan 2 * (panjang + lebar). Program membaca panjang (baris 1) dan lebar (baris 2) sebagai bilangan bulat, lalu mencetak tepat 2 baris:\nLuas: <luas>\nKeliling: <keliling>',
    hints: [
      'Di dalam def hitung_luas(panjang, lebar): kembalikan hasil dengan return panjang * lebar.',
      'Di dalam def hitung_keliling(panjang, lebar): kembalikan hasil dengan return 2 * (panjang + lebar).',
      'Panggil kedua fungsi tersebut setelah membaca p = int(input()) dan l = int(input()), lalu cetak hasilnya sesuai format.',
    ],
    sampleInput: '10\n5',
    starterCode: {
      python: `# Modul 7: Fungsi di Python (def, Parameter & return)
def hitung_luas(panjang, lebar):
    # Kembalikan luas persegi panjang:
    return 0

def hitung_keliling(panjang, lebar):
    # Kembalikan keliling persegi panjang:
    return 0

p = int(input())
l = int(input())

print(f"Luas: {hitung_luas(p, l)}")
print(f"Keliling: {hitung_keliling(p, l)}")
`,
      cpp: `#include <iostream>
using namespace std;

int hitung_luas(int panjang, int lebar) {
    return panjang * lebar;
}

int hitung_keliling(int panjang, int lebar) {
    return 2 * (panjang + lebar);
}

int main() {
    int p, l;
    cin >> p >> l;
    cout << "Luas: " << hitung_luas(p, l) << endl;
    cout << "Keliling: " << hitung_keliling(p, l) << endl;
    return 0;
}
`,
    },
    testCases: [
      { id: 't1', label: 'Uji 1 — 10 x 5', input: '10\n5', expectedOutput: 'Luas: 50\nKeliling: 30' },
      { id: 't2', label: 'Uji 2 — 8 x 8', input: '8\n8', expectedOutput: 'Luas: 64\nKeliling: 32' },
      { id: 't3', label: 'Uji 3 — 12 x 4', input: '12\n4', expectedOutput: 'Luas: 48\nKeliling: 32' },
      { id: 't4', label: 'Uji 4 — 7 x 3', input: '7\n3', expectedOutput: 'Luas: 21\nKeliling: 20' },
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
