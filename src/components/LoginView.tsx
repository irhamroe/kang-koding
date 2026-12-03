import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  User,
} from 'lucide-react';
import type { AuthSession, ExamSettings } from '../types';

interface LoginViewProps {
  examSettings: ExamSettings;
  onLoginSuccess: (session: AuthSession) => void;
  onRequestFullscreen: () => Promise<boolean>;
}

const ADMIN_USERNAMES = new Set(['admin', 'guru', 'pengajar', 'operator']);

export default function LoginView({
  examSettings,
  onLoginSuccess,
  onRequestFullscreen,
}: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Student first-time registration fallback when NIS is not in roster
  const [nama, setNama] = useState('');
  const [kelas, setKelas] = useState('');
  const [needsRegistration, setNeedsRegistration] = useState(false);

  // Server auth state
  const [adminConfigured, setAdminConfigured] = useState<boolean | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setAdminConfigured(Boolean(data.isConfigured));
          setServerOnline(true);
        } else {
          setServerOnline(false);
        }
      })
      .catch(() => {
        if (active) {
          setAdminConfigured(true);
          setServerOnline(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const normalizedUsername = username.trim().toLowerCase();
  const isAdminLogin = ADMIN_USERNAMES.has(normalizedUsername);
  const isFirstTimeAdminSetup = isAdminLogin && adminConfigured === false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanUser = username.trim();
    const cleanPass = password.trim();

    if (!cleanUser) {
      setErrorMsg('Masukkan username terlebih dahulu.');
      return;
    }

    if (!cleanPass) {
      setErrorMsg('Masukkan kata sandi terlebih dahulu.');
      return;
    }

    if (isAdminLogin) {
      if (cleanPass.length < 4) {
        setErrorMsg('Kata sandi admin minimal 4 karakter.');
        return;
      }

      if (isFirstTimeAdminSetup && cleanPass !== confirmPassword.trim()) {
        setErrorMsg('Konfirmasi kata sandi admin tidak cocok.');
        return;
      }

      setIsSubmitting(true);
      try {
        const endpoint = isFirstTimeAdminSetup ? '/api/auth/setup' : '/api/auth/login';
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: cleanPass }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.token) {
          setErrorMsg(data.error || 'Username atau kata sandi admin tidak valid.');
          return;
        }

        onLoginSuccess({
          role: 'admin',
          token: data.token,
          nama: 'Admin Pengajar',
        });
      } catch {
        setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Student login using Username (NIS)
    setIsSubmitting(true);
    try {
      const resp = await fetch('/api/auth/student-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nis: cleanUser,
          password: cleanPass,
          ...(needsRegistration ? { nama: nama.trim(), kelas: kelas.trim() } : {}),
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        if (data.needsRegistration) {
          setNeedsRegistration(true);
        }
        setErrorMsg(data.error || 'Gagal masuk ke akun.');
        return;
      }

      if (examSettings?.examModeEnabled) {
        await onRequestFullscreen();
      }

      onLoginSuccess({
        role: 'student',
        token: data.token,
        nis: data.student.nis,
        nama: data.student.nama,
        kelas: data.student.kelas,
        bahasa: data.student.bahasa,
        examStatus: data.student.status,
      });
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server. Periksa koneksi jaringan Anda.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center px-4 py-10"
      style={{
        background:
          'radial-gradient(circle at 50% 30%, #0284C7 0%, #016BA8 48%, #01558B 100%)',
      }}
    >
      {/* Top App Icon & Brand Title */}
      <div className="flex flex-col items-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-[22px] bg-white shadow-[0_14px_34px_rgba(0,25,60,0.22)]">
          <svg
            viewBox="0 0 64 64"
            className="h-12 w-12"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="kk-logo-grad" x1="10" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#4CA6FF" />
                <stop offset="100%" stopColor="#267CE6" />
              </linearGradient>
            </defs>
            <path
              fill="url(#kk-logo-grad)"
              d="M32 6C17.64 6 6 17.64 6 32c0 5.38 1.63 10.37 4.43 14.52L23.5 23.2c1.25-2.23 4.5-2.06 5.51.29l3.14 7.34 5.91-9.95c1.34-2.26 4.78-1.92 5.64.56l2.44 7.01 8.58-8.88C51.26 11.41 42.34 6 32 6Zm24.53 17.91L43.2 37.71c-1.41 1.46-3.85.85-4.43-1.1l-2.32-7.81-5.8 9.77c-1.35 2.27-4.73 2.02-5.73-.42l-2.99-7.28-9.73 17.34C16.84 54.17 24.01 58 32 58c14.36 0 26-11.64 26-26 0-2.83-.45-5.56-1.47-8.09Z"
            />
          </svg>
        </div>

        <h1 className="mt-4 text-[30px] font-bold tracking-tight text-white sm:text-[32px]">
          Kang Koding
        </h1>
        <p className="mt-0.5 text-[13.5px] font-normal text-white/90">
          Learning Programming System
        </p>
      </div>

      {/* Centered White Login Card */}
      <main className="mt-7 w-full max-w-[420px] rounded-[24px] bg-white p-7 shadow-[0_24px_60px_rgba(0,22,52,0.28)] sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <KeyRound
              className="h-5 w-5 -rotate-45 text-[#0EA5E9]"
              strokeWidth={2.2}
              aria-hidden="true"
            />
            <h2 className="text-[19px] font-bold tracking-tight text-slate-900">
              Masuk ke Akun
            </h2>
          </div>

          <span
            title={
              serverOnline === false
                ? 'Server tidak terjangkau'
                : serverOnline === true
                  ? 'Sistem siap digunakan'
                  : 'Memeriksa status server'
            }
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              serverOnline === false
                ? 'bg-rose-500'
                : serverOnline === true
                  ? 'bg-emerald-500'
                  : 'bg-amber-400'
            }`}
          />
        </div>

        <p className="mt-1.5 text-[13px] text-slate-500">
          Gunakan Username dan Kata Sandi Anda
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {/* Username */}
          <div>
            <label
              htmlFor="login-username"
              className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"
            >
              <User className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Username</span>
            </label>
            <input
              id="login-username"
              type="text"
              autoFocus
              autoComplete="username"
              required
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setNeedsRegistration(false);
                setErrorMsg('');
              }}
              placeholder="Masukkan username / NISN..."
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
            />
          </div>

          {/* Kata Sandi */}
          <div>
            <label
              htmlFor="login-password"
              className="flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-800"
            >
              <Lock className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
              <span>Kata Sandi</span>
            </label>
            <div className="relative mt-1.5">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isFirstTimeAdminSetup ? 'new-password' : 'current-password'}
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Masukkan kata sandi..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/90 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#0277BD] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition-colors hover:text-slate-600"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* First-time Admin Password Confirmation (only shown when typing admin on fresh install) */}
          {isFirstTimeAdminSetup && (
            <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
              <p className="text-xs font-semibold text-sky-900">
                Pengaturan Awal Kata Sandi Admin
              </p>
              <input
                id="login-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={4}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setErrorMsg('');
                }}
                placeholder="Konfirmasi kata sandi admin..."
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
              />
            </div>
          )}

          {/* Student Registration Fields (only shown if NIS not yet registered) */}
          {needsRegistration && !isAdminLogin && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3.5">
              <p className="text-xs font-semibold text-sky-900">
                Username/NIS belum terdaftar. Lengkapi data singkat untuk mendaftar:
              </p>
              <div>
                <label
                  htmlFor="login-nama"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Nama Lengkap
                </label>
                <input
                  id="login-nama"
                  type="text"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder="Contoh: Rizky Pratama"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
                />
              </div>
              <div>
                <label
                  htmlFor="login-kelas"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Kelas
                </label>
                <input
                  id="login-kelas"
                  type="text"
                  required
                  value={kelas}
                  onChange={(e) => setKelas(e.target.value)}
                  placeholder="Contoh: XI IPA 1"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#0272B2] px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#026199] active:bg-[#015282] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0277BD] focus-visible:ring-offset-2"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>
              {isSubmitting
                ? 'Memproses...'
                : needsRegistration && !isAdminLogin
                  ? 'Daftar & Masuk'
                  : 'Masuk'}
            </span>
          </button>

          <p className="pt-1 text-center text-[11.5px] text-slate-400">
            Siswa: gunakan <span className="font-semibold text-slate-500">NISN</span> sebagai
            Username dan Kata Sandi.
          </p>
        </form>
      </main>
    </div>
  );
}
