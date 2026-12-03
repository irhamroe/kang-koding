import { Lock, LogOut, Maximize2, Minimize2, ShieldAlert } from 'lucide-react';
import type { AppView, AuthSession } from '../types';

interface TopNavProps {
  activeView: AppView;
  authSession: AuthSession;
  isFullscreen: boolean;
  fullscreenSupported?: boolean;
  examActive: boolean;
  studentLocked?: boolean;
  violations?: number;
  onNavigate: (view: AppView) => void;
  onToggleFullscreen: () => void;
  onLogout: () => void;
  onRequestTeacherUnlock?: () => void;
}

const ALL_NAV_ITEMS: Array<{ id: AppView; label: string; adminOnly?: boolean }> = [
  { id: 'learn', label: 'Python Compiler' },
  { id: 'admin', label: 'Admin', adminOnly: true },
];

export default function TopNav({
  activeView,
  authSession,
  isFullscreen,
  fullscreenSupported = true,
  examActive,
  studentLocked = false,
  violations = 0,
  onNavigate,
  onToggleFullscreen,
  onLogout,
  onRequestTeacherUnlock,
}: TopNavProps) {
  const navItems = ALL_NAV_ITEMS.filter(
    (item) => !item.adminOnly || authSession.role === 'admin',
  );
  const fullscreenLocked = (examActive || studentLocked) && isFullscreen;

  return (
    <header className="sticky top-0 z-40 h-16 w-full bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-6 sm:px-6">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate(authSession.role === 'admin' ? 'admin' : 'learn')}
          disabled={examActive || studentLocked}
          className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-blue-700 disabled:hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          Kang Koding
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          className={`${studentLocked ? 'hidden sm:flex' : 'flex'} items-center gap-4 sm:gap-6 overflow-x-auto`}
          aria-label="Navigasi Utama"
        >
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            const disabledDuringExam = examActive && item.id !== 'exam';
            const disabledForStudent = studentLocked && item.id !== 'learn';
            const isDisabled = disabledDuringExam || disabledForStudent;
            return (
              <button
                key={item.id}
                type="button"
                disabled={isDisabled}
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded ${
                  isActive
                    ? 'text-blue-700'
                    : isDisabled
                      ? 'text-slate-300 cursor-not-allowed'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-blue-700"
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

