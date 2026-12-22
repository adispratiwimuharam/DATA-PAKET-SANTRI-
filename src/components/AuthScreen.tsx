import { useState, type FormEvent } from 'react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import type { AuthUser, NeonHealthResult } from '../lib/types.ts';
import { Database, Lock, Package } from 'lucide-react';

interface AuthScreenProps {
  mode: 'login' | 'bootstrap';
  health: NeonHealthResult;
  onAuthenticated: (user: AuthUser) => void;
  onOpenSchemaGuide: () => void;
}

const CAMPUS_PHOTO_URL = '/src/assets/images/simpak_mailroom_campus_1797933375192.jpg';

export function AuthScreen({ mode, health, onAuthenticated, onOpenSchemaGuide }: AuthScreenProps) {
  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          username: username.trim() || undefined,
          phoneNumber: phoneNumber.trim() || undefined,
          password,
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun Administrator pertama.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Kolom Kiri — Formulir Autentikasi / Bootstrap */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-12 lg:p-16 bg-white border-r border-slate-200">
        <div className="flex items-center justify-between gap-4">
          <div className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0">
            SIMPAK
          </div>
          <button
            type="button"
            onClick={onOpenSchemaGuide}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-emerald-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            Skema Neon ({health.tablesFound}/{health.tablesExpected})
          </button>
        </div>

        <div className="my-10 max-w-md w-full mx-auto">
          <p className="text-xs font-medium text-emerald-800">
            {mode === 'bootstrap'
              ? 'Inisialisasi Sistem · Neon PostgreSQL Terhubung'
              : 'Autentikasi Pengguna · Neon PostgreSQL'}
          </p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900">
            {mode === 'bootstrap'
              ? 'Buat Akun Administrator Pertama'
              : 'Masuk ke SIMPAK'}
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            {mode === 'bootstrap'
              ? 'Database Neon sudah siap dan belum memiliki akun Administrator. Akun ini disimpan langsung ke tabel users dengan hash password scrypt dan mengunci formulir setup ini setelah selesai.'
              : 'Gunakan email atau username yang terdaftar pada tabel users Neon PostgreSQL.'}
          </p>

          {error && (
            <div className="mt-5 px-4 py-3 border border-red-200 bg-red-50 text-sm text-red-800 rounded-md">
              {error}
            </div>
          )}

          {mode === 'bootstrap' ? (
            <form onSubmit={handleBootstrap} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Contoh: Ahmad Fauzan"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@pesantren.id"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Username (opsional)
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="admin"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Nomor WhatsApp (opsional)
                </label>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kata Sandi (minimal 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Buat kata sandi yang kuat"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {submitting ? 'Menyimpan ke Neon...' : 'Simpan & Masuk sebagai Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email atau Username
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="nama@pesantren.id atau username"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kata Sandi
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-800/30 focus:border-emerald-800"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-emerald-900 rounded-md hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'Memverifikasi...' : 'Masuk'}
              </button>
            </form>
          )}
        </div>

        <div className="text-xs text-slate-500 flex items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <span>Sistem Informasi Manajemen Paket</span>
          <span>5 Peran · Admin · Petugas · Musyrif · Santri · Wali</span>
        </div>
      </div>

      {/* Kolom Kanan — Visual Ruang Pos Paket Pesantren */}
      <div className="hidden lg:block lg:col-span-6 relative bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src={CAMPUS_PHOTO_URL}
            alt="Ruang penerimaan paket pesantren modern dengan rak kayu dan cahaya alami"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-800 text-slate-200">
            <Package className="w-16 h-16 opacity-60" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent flex flex-col justify-end p-12 text-white">
          <p className="text-xs font-medium tracking-wide text-emerald-200">
            Alur Tercatat & Terverifikasi
          </p>
          <h2 className="mt-2 text-2xl font-semibold leading-snug max-w-md text-balance">
            Setiap paket santri terdokumentasi dari pos penerimaan hingga serah terima asrama.
          </h2>
          <p className="mt-3 text-sm text-slate-200/90 max-w-md leading-relaxed">
            Didukung skema relasional Neon PostgreSQL 15 tabel dengan kontrol akses ketat sesuai peran pengguna.
          </p>
        </div>
      </div>
    </div>
  );
}
