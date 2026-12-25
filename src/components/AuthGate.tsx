import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { ShieldCheck, Mail, Lock, LogOut, RefreshCw, KeyRound } from 'lucide-react';
import type { UserProfile, UserRole } from '../types/ipp';
import { isBootstrappedAdmin } from '../lib/permissions';
import { PkbhLogo } from './PkbhLogo';

interface AuthGateProps {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  profileLoading: boolean;
  needsRegistration: boolean;
  onGoogleLogin: () => Promise<void>;
  onEmailLogin: (email: string, pass: string) => Promise<void>;
  onRegisterEmail: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    position: string;
    requestedRole: UserRole;
  }) => Promise<void>;
  onCompleteGoogleReg: (payload: {
    fullName: string;
    phone: string;
    position: string;
    requestedRole: UserRole;
  }) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onReloadUser: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function AuthGate({
  authReady,
  user,
  profile,
  profileLoading,
  needsRegistration,
  onGoogleLogin,
  onEmailLogin,
  onRegisterEmail,
  onCompleteGoogleReg,
  onSendPasswordReset,
  onResendVerification,
  onReloadUser,
  onLogout,
}: AuthGateProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('Advokat / Paralegal PKBH');
  const [requestedRole, setRequestedRole] = useState<UserRole>('PETUGAS');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Menghubungkan ke layanan autentikasi & Cloud Firestore...</p>
        </div>
      </div>
    );
  }

  // Case 1: Not signed in
  if (!user) {
    const handleSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      setInfo('');
      setBusy(true);
      try {
        if (mode === 'login') {
          await onEmailLogin(email, password);
        } else if (mode === 'register') {
          await onRegisterEmail({
            fullName,
            email,
            password,
            phone,
            position,
            requestedRole,
          });
          setInfo('Akun berhasil dibuat. Email verifikasi telah dikirim — silakan verifikasi email Anda dan tunggu persetujuan Administrator.');
        } else {
          await onSendPasswordReset(email);
          setInfo('Tautan atur ulang kata sandi telah dikirim ke email Anda.');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memproses autentikasi.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-8">
        <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="lg:col-span-5 bg-slate-900 text-white p-8 flex flex-col justify-between space-y-8">
            <div className="space-y-4">
              <PkbhLogo className="h-16 w-auto" />
              <div className="space-y-1">
                <p className="text-xs font-medium text-slate-300 tracking-wide">
                  PKBH FH UNSIKA
                </p>
                <h1 className="text-2xl font-bold tracking-tight text-balance">
                  Informasi Perkembangan Perkara
                </h1>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Sistem manajemen perkara hukum internal Pusat Kajian dan Bantuan Hukum Fakultas Hukum Universitas Singaperbangsa Karawang.
              </p>
            </div>
            <div className="pt-6 border-t border-slate-800 space-y-2 text-xs text-slate-300">
              <p className="font-medium text-white">Sinkronisasi Lintas Platform</p>
              <p>Terhubung secara real-time dengan aplikasi Android IPP PKBH FH UNSIKA pada proyek Firebase resmi institusi.</p>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-8 space-y-6">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              <button
                type="button"
                onClick={() => { setMode('login'); setError(''); setInfo(''); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => { setMode('register'); setError(''); setInfo(''); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daftar Anggota
              </button>
              <button
                type="button"
                onClick={() => { setMode('reset'); setError(''); setInfo(''); }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  mode === 'reset' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lupa Sandi
              </button>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {error}
              </div>
            )}
            {info && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                {info}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Contoh: Ahmad Fauzi, S.H."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">No. HP / WhatsApp</label>
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="0812xxxxxxxx"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Peran Diminta</label>
                      <select
                        value={requestedRole}
                        onChange={(e) => setRequestedRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900"
                      >
                        <option value="PETUGAS">Petugas / Advokat</option>
                        <option value="VIEWER">Viewer / Pimpinan</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Jabatan di PKBH FH UNSIKA</label>
                    <input
                      type="text"
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@unsika.ac.id"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
              >
                {busy
                  ? 'Memproses...'
                  : mode === 'login'
                    ? 'Masuk dengan Email'
                    : mode === 'register'
                      ? 'Daftar Akun Baru'
                      : 'Kirim Email Reset Sandi'}
              </button>
            </form>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-xs text-slate-400">atau</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setError('');
                setBusy(true);
                try {
                  await onGoogleLogin();
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Login Google gagal.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 px-4 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-red-700" />
              Masuk dengan Akun Google
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Signed in with Google but no Firestore /users/{uid} profile yet
  if (needsRegistration) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">Lengkapi Pendaftaran Anggota</h2>
            <p className="text-xs text-slate-500">
              Email: {user.email} · Menunggu persetujuan Administrator setelah dikirim.
            </p>
          </div>
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                await onCompleteGoogleReg({
                  fullName: fullName || user.displayName || '',
                  phone,
                  position,
                  requestedRole,
                });
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={fullName || user.displayName || ''}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">No. HP / WhatsApp</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jabatan</label>
              <input
                type="text"
                required
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Peran yang Diminta</label>
              <select
                value={requestedRole}
                onChange={(e) => setRequestedRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PETUGAS">Petugas / Advokat</option>
                <option value="VIEWER">Viewer / Pimpinan</option>
              </select>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 py-2 px-4 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800"
              >
                {busy ? 'Menyimpan...' : 'Kirim Permintaan Akun'}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="py-2 px-4 border border-slate-300 text-slate-700 text-sm rounded-lg hover:bg-slate-50"
              >
                Keluar
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Case 3: Unverified email (except admin-created accounts already have emailVerified: true from Admin SDK)
  if (!user.emailVerified && !isBootstrappedAdmin(user.email, user.emailVerified)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Verifikasi Email Diperlukan</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sesuai kebijakan keamanan Firestore IPP PKBH FH UNSIKA, akun dengan email belum terverifikasi (<span className="font-mono text-slate-800">{user.email}</span>) tidak dapat mengakses database perkara.
          </p>
          {info && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">{info}</div>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={async () => {
                await onResendVerification();
                setInfo('Email verifikasi ulang telah dikirim.');
              }}
              className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800"
            >
              Kirim Ulang Verifikasi
            </button>
            <button
              type="button"
              onClick={onReloadUser}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-slate-700 text-sm rounded-lg hover:bg-slate-50"
            >
              <RefreshCw className="w-4 h-4" />
              Saya Sudah Verifikasi
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 text-slate-700 text-sm rounded-lg hover:bg-slate-50"
            >
              <LogOut className="w-4 h-4" />
              Keluar
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 4: PENDING / DISABLED / REJECTED account
  if (profile && profile.accountStatus !== 'ACTIVE' && !isBootstrappedAdmin(user.email, user.emailVerified)) {
    const statusMap: Record<string, { title: string; desc: string }> = {
      PENDING: {
        title: 'Menunggu Persetujuan Administrator',
        desc: 'Profil Anda telah terdaftar dan email sudah terverifikasi. Administrator PKBH FH UNSIKA perlu mengaktifkan akun dan menetapkan peran Anda sebelum akses database dibuka.',
      },
      DISABLED: {
        title: 'Akun Dinonaktifkan',
        desc: 'Akun Anda saat ini berstatus nonaktif. Hubungi Administrator PKBH FH UNSIKA untuk aktivasi kembali.',
      },
      REJECTED: {
        title: 'Permintaan Akun Ditolak',
        desc: 'Permintaan akses untuk akun ini ditolak oleh Administrator PKBH FH UNSIKA.',
      },
    };
    const msg = statusMap[profile.accountStatus] || statusMap.PENDING;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-slate-900">
            <KeyRound className="w-5 h-5 text-amber-600" />
            <h2 className="text-lg font-semibold">{msg.title}</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">{msg.desc}</p>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1">
            <div>Nama: <span className="font-medium text-slate-900">{profile.fullName}</span></div>
            <div>Email: <span className="font-mono text-slate-900">{profile.email}</span></div>
            <div>Status: <span className="font-medium text-slate-900">{profile.accountStatus}</span></div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>
    );
  }

  return null;
}
