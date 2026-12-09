import { Lock, LogOut, Maximize2, Minimize2, ShieldAlert } from 'lucide-react';
import type { AppView, AuthSession } from '../types';

interface TopNavProps {
  activeView: AppView;
  authSession: AuthSession;
  isFullscreen: boolean;
  fullscreenSupported?: boolean;
  examActive: boolean;
  examModeEnabled?: boolean;
  studentLocked?: boolean;
  violations?: number;
  onNavigate: (view: AppView) => void;
  onToggleFullscreen: () => void;
  onLogout: () => void;
  onRequestTeacherUnlock?: () => void;
}

export default function TopNav({
  activeView,
  authSession,
  isFullscreen,
  fullscreenSupported = true,
  examActive,
  examModeEnabled = false,
  studentLocked = false,
  violations = 0,
  onNavigate,
  onToggleFullscreen,
  onLogout,
  onRequestTeacherUnlock,
}: TopNavProps) {
  const navItems: Array<{ id: AppView; label: string }> =
    authSession.role === 'admin'
      ? [
          { id: 'learn', label: 'Python Compiler' },
          { id: 'admin', label: 'Admin' },
        ]
      : examModeEnabled
        ? [{ id: 'learn', label: 'Ujian' }]
        : [
            { id: 'welcome', label: 'Beranda' },
            { id: 'learn', label: 'Roadmap Modul' },
            { id: 'compiler', label: 'Compiler Bebas' },
          ];
  const fullscreenLocked = (examActive || studentLocked) && isFullscreen;

  return (
    <header className="sticky top-0 z-40 h-16 w-full bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-6 sm:px-6">
        {/* Zone 1: Brand logo + wordmark */}
        <button
          type="button"
          onClick={() =>
            onNavigate(
              authSession.role === 'admin'
                ? 'admin'
                : examModeEnabled
                  ? 'learn'
                  : 'welcome',
            )
          }
          disabled={examActive || studentLocked}
          className="flex items-center gap-2.5 text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 disabled:hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center">
            <svg viewBox="0 0 64 64" className="h-9 w-9" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="kk-topnav-logo" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#4CA6FF" />
                  <stop offset="100%" stopColor="#1D4ED8" />
                </linearGradient>
              </defs>
              <path
                fill="url(#kk-topnav-logo)"
                d="M32 6C17.64 6 6 17.64 6 32c0 5.38 1.63 10.37 4.43 14.52L23.5 23.2c1.25-2.23 4.5-2.06 5.51.29l3.14 7.34 5.91-9.95c1.34-2.26 4.78-1.92 5.64.56l2.44 7.01 8.58-8.88C51.26 11.41 42.34 6 32 6Zm24.53 17.91L43.2 37.71c-1.41 1.46-3.85.85-4.43-1.1l-2.32-7.81-5.8 9.77c-1.35 2.27-4.73 2.02-5.73-.42l-2.99-7.28-9.73 17.34C16.84 54.17 24.01 58 32 58c14.36 0 26-11.64 26-26 0-2.83-.45-5.56-1.47-8.09Z"
              />
            </svg>
          </span>
          <span>Kang Koding</span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          className={`${studentLocked ? 'hidden sm:flex' : 'flex'} h-full items-center gap-4 sm:gap-6 shrink-0`}
          aria-label="Navigasi Utama"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const disabledDuringExam = examActive && item.id !== 'exam';
            const disabledForStudent = studentLocked && item.id !== 'learn';
            const isDisabled = disabledDuringExam || disabledForStudent;
            const displayLabel = item.label;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onNavigate(item.id)}
                className={`relative flex h-full items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isActive
                    ? 'text-blue-700'
                    : isDisabled
                      ? 'text-slate-300 cursor-not-allowed'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {displayLabel}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account info, Fullscreen CTA & Logout */}
        <div className="flex items-center gap-2.5 shrink-0">
          {studentLocked && violations > 0 && (
            <span
              title="Jumlah pelanggaran pindah tab atau keluar layar penuh"
              className="hidden sm:inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{violations}x</span>
            </span>
          )}

          <div className="hidden text-right leading-tight md:block">
            <p className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
              {authSession.nama}
            </p>
            <p className="font-mono text-[11px] text-slate-500">
              {authSession.role === 'admin'
                ? 'Admin Pengajar'
                : `${authSession.nis ?? ''} · ${authSession.kelas ?? ''}`}
            </p>
          </div>

          {fullscreenSupported && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              disabled={fullscreenLocked}
              title={
                fullscreenLocked
                  ? 'Layar penuh dikunci selama sesi berlangsung'
                  : isFullscreen
                    ? 'Keluar dari tampilan layar penuh'
                    : 'Aktifkan tampilan layar penuh'
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 sm:px-3.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-600 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {isFullscreen ? (
                <>
                  {fullscreenLocked ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{fullscreenLocked ? 'Terkunci' : 'Keluar Layar Penuh'}</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Layar Penuh</span>
                </>
              )}
            </button>
          )}

          {studentLocked ? (
            <button
              type="button"
              onClick={onRequestTeacherUnlock}
              title="Masukkan kata sandi (NISN) Anda untuk keluar sesi"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Lock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              disabled={examActive}
              title={examActive ? 'Tidak dapat keluar akun saat ujian sedang berlangsung' : 'Keluar akun'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

