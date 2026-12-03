import { useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Lock,
  LogOut,
  Maximize2,
  ShieldAlert,
} from 'lucide-react';

interface StudentLockOverlayProps {
  isFullscreen: boolean;
  fullscreenSupported?: boolean;
  lockReason: string | null;
  violations: number;
  studentNis?: string;
  studentName?: string;
  showUnlockModal: boolean;
  onEnterFullscreen: () => Promise<boolean>;
  onOpenUnlockModal: () => void;
  onCloseUnlockModal: () => void;
  onTeacherUnlockLogout: () => void;
}

export default function StudentLockOverlay({
  isFullscreen,
  fullscreenSupported = true,
  lockReason,
  violations,
  studentNis,
  studentName,
  showUnlockModal,
  onEnterFullscreen,
  onOpenUnlockModal,
  onCloseUnlockModal,
  onTeacherUnlockLogout,
}: StudentLockOverlayProps) {
  const [studentPassword, setStudentPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');

  const needsFullscreenLock = (fullscreenSupported && !isFullscreen) || lockReason !== null;

  const handleStudentUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    const clean = studentPassword.trim();
    const expectedNis = (studentNis ?? '').trim();
    if (!clean) {
      setUnlockError('Masukkan kata sandi (NISN) Anda terlebih dahulu.');
      return;
    }

    if (!expectedNis || clean.toLowerCase() !== expectedNis.toLowerCase()) {
      setUnlockError('Kata sandi tidak sesuai. Masukkan NISN akun Anda sendiri.');
      return;
    }

    setStudentPassword('');
    setUnlockError('');
    onTeacherUnlockLogout();
  };

  if (!needsFullscreenLock && !showUnlockModal) {
    return null;
  }

  return (
    <>
      {/* Fullscreen & Anti-Tab-Switch Blocking Gate */}
      {needsFullscreenLock && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-lock-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 px-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 text-center text-white shadow-2xl">
            <div
              className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
                lockReason
                  ? 'bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30'
                  : 'bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30'
              }`}
            >
              {lockReason ? (
                <ShieldAlert className="h-7 w-7" aria-hidden="true" />
              ) : (
                <Maximize2 className="h-7 w-7" aria-hidden="true" />
              )}
            </div>

            <h2 id="student-lock-title" className="mt-4 text-xl font-bold tracking-tight">
              {lockReason ? 'Aktivitas Terdeteksi — Sesi Dikunci' : 'Wajib Mode Layar Penuh'}
            </h2>

            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {lockReason
                ? lockReason
                : 'Untuk menjaga fokus di Python Compiler, aplikasi wajib dijalankan dalam mode layar penuh.'}
            </p>

            {violations > 0 && (
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/10 px-3.5 py-1 text-xs font-semibold text-rose-300">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pelanggaran Tercatat: {violations} kali (dilaporkan ke log pengajar)</span>
              </div>
            )}

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                onClick={onEnterFullscreen}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0272B2] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0284C7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
                <span>
                  {fullscreenSupported
                    ? 'Aktifkan Layar Penuh & Lanjutkan'
                    : 'Lanjutkan ke Python Compiler'}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenUnlockModal}
                className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/60 px-4 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Keluar Sesi (Konfirmasi NISN)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Student Password (NISN) Modal for Exiting Locked Session */}
      {showUnlockModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-unlock-title"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 px-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-[#0272B2]">
                <KeyRound className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <h3 id="student-unlock-title" className="text-base font-bold text-slate-900">
                  Konfirmasi Keluar Sesi
                </h3>
                <p className="text-xs text-slate-500">
                  Masukkan kata sandi (NISN) {studentName ? studentName : 'Anda'} untuk keluar.
                </p>
              </div>
            </div>

            <form onSubmit={handleStudentUnlock} className="mt-5 space-y-3.5">
              {violations > 0 && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                  <span>
                    Peringatan Pelanggaran ({violations}x): Percobaan keluar sesi telah dicatat ke
                    log pengajar.
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="student-unlock-pass"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Kata Sandi Siswa (NISN)
                </label>
                <input
                  id="student-unlock-pass"
                  type="password"
                  autoFocus
                  required
                  value={studentPassword}
                  onChange={(e) => {
                    setStudentPassword(e.target.value);
                    setUnlockError('');
                  }}
                  placeholder="Masukkan NISN Anda..."
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
                />
              </div>

              {unlockError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" aria-hidden="true" />
                  <span>{unlockError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStudentPassword('');
                    setUnlockError('');
                    onCloseUnlockModal();
                  }}
                  className="h-9 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Akhiri Sesi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
