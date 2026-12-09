import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bug,
  Code2,
  Maximize2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { LEARNING_MODULES } from '../data/curriculum';
import type { AppView, AuthSession, ExamSettings, Language, LearningModule } from '../types';

interface WelcomeViewProps {
  isFullscreen: boolean;
  authSession?: AuthSession;
  modules?: LearningModule[];
  examSettings?: ExamSettings;
  onStartLearn: (moduleId?: string, language?: Language) => void;
  onStartExam: () => void;
  onOpenAdmin: () => void;
  onEnterFullscreenAndNavigate: (view: AppView) => void;
}

const HERO_IMAGE_URL = '/src/assets/images/hero_coding_lab_1796120425822.jpg';

export default function WelcomeView({
  isFullscreen,
  authSession,
  modules = LEARNING_MODULES,
  examSettings,
  onStartLearn,
  onStartExam,
  onOpenAdmin,
  onEnterFullscreenAndNavigate,
}: WelcomeViewProps) {
  const [imgError, setImgError] = useState(false);

  // Tampilan Beranda Pilihan untuk Siswa (ketika mode ujian tidak aktif)
  if (authSession?.role === 'student') {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {!isFullscreen && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-950">
            <div className="flex items-center gap-2.5">
              <Maximize2 className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
              <span>
                Aktifkan mode layar penuh untuk pengalaman belajar dan koding yang lebih fokus.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onEnterFullscreenAndNavigate('welcome')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Aktifkan Layar Penuh</span>
            </button>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <p className="text-xs font-bold tracking-wider text-blue-700 uppercase">
            {examSettings?.schoolName || 'Kang Koding · Learning Programming System'}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Halo, {authSession.nama}
            {authSession.kelas ? (
              <span className="ml-2 inline-flex align-middle rounded-full bg-blue-50 px-3 py-0.5 text-xs font-semibold text-blue-700 border border-blue-200">
                {authSession.kelas}
              </span>
            ) : null}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Pilih menu di bawah untuk mulai belajar sesuai urutan materi modul atau berlatih menulis kode Python secara bebas di compiler.
          </p>

          <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Card 1: Roadmap Modul */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-gradient-to-br from-blue-50/70 to-white p-6 transition-all hover:border-blue-300 hover:shadow-md">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-700 text-white shadow-sm">
                  <BookOpen className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">Roadmap Modul Belajar</h2>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-800">
                    {modules.length} Modul
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Pelajari materi Python secara terstruktur, coba contoh kode, dan kumpulkan tugas latihan pada setiap tahap modul.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onStartLearn()}
                className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-800"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>Buka Roadmap Modul</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Card 2: Compiler Bebas */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-900 to-slate-800 p-6 text-white transition-all hover:border-sky-400/60 hover:shadow-md">
              <div>
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500 text-white shadow-sm">
                  <Code2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <h2 className="text-lg font-bold text-white">Compiler Bebas Python</h2>
                  <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[11px] font-bold text-sky-300 border border-sky-400/30">
                    Latihan Mandiri
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                  Ruang koding bebas untuk bereksperimen, mencoba algoritma sendiri, debug langkah demi langkah, atau berlatih materi di luar modul.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onEnterFullscreenAndNavigate('compiler')}
                className="mt-6 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0EA5E9] px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#0284C7]"
              >
                <Code2 className="h-4 w-4" aria-hidden="true" />
                <span>Buka Compiler Bebas</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-10 lg:py-14">
      {/* Fullscreen Welcome Prompt Bar if not yet in Fullscreen */}
      {!isFullscreen && (
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50/70 px-5 py-3.5">
          <div className="flex items-center gap-3 text-sm text-slate-800">
            <Maximize2 className="h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
            <span>
              Untuk pengalaman belajar dan ujian yang fokus tanpa gangguan, aktifkan tampilan layar penuh sekarang.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onEnterFullscreenAndNavigate('learn')}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800"
          >
            <span>Masuk Layar Penuh</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Hero 2-Column Split */}
      <section className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
        <div className="flex flex-col justify-between lg:col-span-6 lg:py-2">
          <div>
            <p className="text-sm font-medium text-blue-700">
              {authSession
                ? `Halo, ${authSession.nama}${authSession.kelas ? ` (${authSession.kelas})` : ''} · `
                : ''}
              {examSettings?.schoolName ? `${examSettings.schoolName} · ` : 'Platform Pemrograman SMA · '}
              Python 3 & C++ 17
            </p>
            <h1 className="mt-3 max-w-xl text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.15]">
              Belajar algoritma, debug kode langkah demi langkah, dan laksanakan ujian pemrograman dengan aman.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Dirancang khusus untuk siswa dan guru Informatika SMA. Tulis dan jalankan program Python maupun C++ langsung di peramban sekolah dengan analisis kesalahan real-time, debugger visual, pengawasan layar penuh anti pindah tab, serta halaman admin untuk mengelola soal, nilai, dan data siswa.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onEnterFullscreenAndNavigate('learn')}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
              <span>Masuk Layar Penuh & Mulai Belajar</span>
            </button>

            <button
              type="button"
              onClick={onStartExam}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              <ShieldCheck className="h-4 w-4 text-blue-700" aria-hidden="true" />
              <span>Mulai Mode Ujian</span>
            </button>

            {authSession?.role === 'admin' && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:text-blue-700"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                <span>Halaman Admin</span>
              </button>
            )}
          </div>
        </div>

        {/* Hero Editorial Image */}
        <div className="lg:col-span-6">
          <div className="relative h-full min-h-[300px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            {!imgError ? (
              <img
                src={HERO_IMAGE_URL}
                alt="Siswa SMA mengerjakan kode pemrograman di laptop pada ruang kelas Informatika yang terang"
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[300px] flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-blue-50 p-8 text-center">
                <Code2 className="h-12 w-12 text-blue-700" aria-hidden="true" />
                <p className="mt-3 text-base font-semibold text-slate-900">
                  Laboratorium Pemrograman SMA
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  Python 3.11 · C++17 · Analisis Real-Time · Debugger Terintegrasi
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Core Capabilities Strip */}
      <section className="mt-14 border-t border-slate-200 pt-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <Code2 className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h2 className="text-base font-semibold">Compiler & Analisis Real-Time</h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Kompilasi Python 3 dan C++17 langsung di server dengan pendeteksi kesalahan sintaks serta peringatan logika yang dijelaskan dalam bahasa Indonesia ramah pemula.
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <Bug className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h2 className="text-base font-semibold">Debugger Langkah demi Langkah</h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Pasang breakpoint di samping nomor baris, jalankan kode satu langkah demi satu, dan pantau perubahan nilai setiap variabel lokal secara langsung.
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2.5 text-slate-900">
              <ShieldCheck className="h-5 w-5 text-blue-700" aria-hidden="true" />
              <h2 className="text-base font-semibold">Ujian Ketat & Rekap CSV/Excel</h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
              Mode ujian otomatis mengaktifkan layar penuh, menghentikan sesi bila siswa berpindah tab, mencatat log aktivitas, serta mendukung impor siswa dan unduh nilai dalam format CSV dan Excel.
            </p>
          </div>
        </div>
      </section>

      {/* Guided Starter Modules */}
      <section className="mt-14 border-t border-slate-200 pt-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Modul Latihan Terpandu SMA
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Pilih topik kurikulum Informatika untuk langsung berlatih di editor Python atau C++.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartLearn(modules[0]?.id, 'python')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            <span>Buka Semua Modul</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {modules.slice(0, 3).map((mod) => (
            <div
              key={mod.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-blue-300"
            >
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <span>{mod.grade}</span>
                  <span aria-hidden="true">·</span>
                  <span>{mod.topic}</span>
                  <span aria-hidden="true">·</span>
                  <span>{mod.duration}</span>
                </div>
                <h3 className="mt-2 text-base font-semibold text-slate-900">{mod.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{mod.description}</p>
              </div>

              <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => onStartLearn(mod.id, 'python')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Latihan Python</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartLearn(mod.id, 'cpp')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50"
                >
                  <span>Latihan C++</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
