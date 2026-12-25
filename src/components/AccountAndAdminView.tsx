import React, { useState } from 'react';
import {
  Check,
  DatabaseBackup,
  KeyRound,
  Lock,
  Shield,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  FEATURE_PERMISSIONS,
  MASTER_PERMISSIONS,
  type AccountStatus,
  type AuditLog,
  type CustomPermission,
  type InstitutionSettings,
  type LegalCase,
  type UserProfile,
  type UserRole,
} from '../types/ipp';
import { formatTimestampId } from '../lib/caseUtils';

interface AccountAndAdminViewProps {
  profile: UserProfile | null;
  isAdmin: boolean;
  users: UserProfile[];
  auditLogs: AuditLog[];
  settings: InstitutionSettings | null;
  onChangeOwnPassword: (currentPass: string, newPass: string) => Promise<void>;
  onUpdateUserByAdmin: (
    target: UserProfile,
    updates: {
      role: UserRole;
      accountStatus: AccountStatus;
      customPermissions: CustomPermission[];
    }
  ) => Promise<void>;
  onAdminCreateUser: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    position: string;
    role: UserRole;
    accountStatus: AccountStatus;
    customPermissions: CustomPermission[];
  }) => Promise<unknown>;
  onAdminSetPassword: (uid: string, newPass: string) => Promise<unknown>;
  onAdminSyncStatus: (uid: string, status: AccountStatus) => Promise<unknown>;
  onCheckAdminBackend: () => Promise<{ ready: boolean; mode?: string; error?: string }>;
  onSaveSettings: (payload: {
    institutionName: string;
    facultyName: string;
    appTitle: string;
    tagline: string;
    logoMonogram: string;
    logoSubtitle: string;
  }) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onRestoreBackup: (
    raw: { cases?: LegalCase[] },
    overwrite: boolean
  ) => Promise<{ restoredCases: number; skippedCases: number }>;
  initialSection?: 'profile' | 'users' | 'settings' | 'logs';
}

export function AccountAndAdminView({
  profile,
  isAdmin,
  users,
  auditLogs,
  settings,
  onChangeOwnPassword,
  onUpdateUserByAdmin,
  onAdminCreateUser,
  onAdminSetPassword,
  onAdminSyncStatus,
  onCheckAdminBackend,
  onSaveSettings,
  onExportBackup,
  onRestoreBackup,
  initialSection = 'profile',
}: AccountAndAdminViewProps) {
  const [section, setSection] = useState<'profile' | 'users' | 'settings' | 'logs'>(initialSection);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Change own password form
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  // Admin Create User Modal
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [cuName, setCuName] = useState('');
  const [cuEmail, setCuEmail] = useState('');
  const [cuPassword, setCuPassword] = useState('');
  const [cuPhone, setCuPhone] = useState('');
  const [cuPosition, setCuPosition] = useState('Advokat PKBH FH UNSIKA');
  const [cuRole, setCuRole] = useState<UserRole>('VIEWER');
  const [cuPerms, setCuPerms] = useState<CustomPermission[]>([]);

  // Admin Edit User Permissions / Role Modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [euRole, setEuRole] = useState<UserRole>('VIEWER');
  const [euStatus, setEuStatus] = useState<AccountStatus>('ACTIVE');
  const [euPerms, setEuPerms] = useState<CustomPermission[]>([]);

  // Admin Set Password Modal
  const [pwTarget, setPwTarget] = useState<UserProfile | null>(null);
  const [pwNew, setPwNew] = useState('');

  // Settings form
  const [instName, setInstName] = useState(
    settings?.institutionName || 'Pusat Kajian dan Bantuan Hukum (PKBH)'
  );
  const [facName, setFacName] = useState(
    settings?.facultyName || 'Fakultas Hukum Universitas Singaperbangsa Karawang'
  );
  const [appTitle, setAppTitle] = useState(settings?.appTitle || 'IPP PKBH FH UNSIKA');
  const [tagline, setTagline] = useState(
    settings?.tagline || 'Jl. HS. Ronggo Waluyo, Telukjambe Timur, Kab. Karawang'
  );
  const [monogram, setMonogram] = useState(settings?.logoMonogram || 'PKBH');
  const [logoSub, setLogoSub] = useState(settings?.logoSubtitle || 'FH UNSIKA');

  // Restore JSON preview
  const [restoreData, setRestoreData] = useState<{ cases?: LegalCase[] } | null>(null);
  const [overwriteRestore, setOverwriteRestore] = useState(false);

  const togglePerm = (list: CustomPermission[], p: CustomPermission): CustomPermission[] =>
    list.includes(p) ? list.filter((x) => x !== p) : [...list, p];

  return (
    <div className="space-y-4">
      {/* Sub-navigation */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setSection('profile')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
            section === 'profile' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Profil &amp; Keamanan Akun
        </button>
        {isAdmin && (
          <>
            <button
              type="button"
              onClick={() => setSection('users')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                section === 'users' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Manajemen Pengguna ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('settings')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                section === 'settings' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              Identitas &amp; Backup JSON
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setSection('logs')}
          className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
            section === 'logs' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
          }`}
        >
          Log Aktivitas ({auditLogs.length})
        </button>
      </div>

      {msg && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">{msg}</div>}
      {errMsg && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-900">{errMsg}</div>}

      {/* 1. PROFILE & PASSWORD */}
      {section === 'profile' && profile && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-slate-800" />
              <h3 className="text-base font-semibold text-slate-900">Informasi Akun Terdaftar</h3>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Nama Lengkap</dt>
                <dd className="font-medium text-slate-900">{profile.fullName}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Email</dt>
                <dd className="font-mono text-slate-900">{profile.email}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Jabatan</dt>
                <dd className="text-slate-900">{profile.position || '-'}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <dt className="text-slate-500">Peran &amp; Status</dt>
                <dd className="font-semibold text-slate-900">
                  {profile.role} · {profile.accountStatus}
                </dd>
              </div>
              <div className="pt-1">
                <dt className="text-slate-500 mb-1.5">Izin Khusus Aktif</dt>
                <dd className="text-slate-800">
                  {(profile.customPermissions || []).length > 0
                    ? (profile.customPermissions || []).join(', ')
                    : 'Mengikuti peran standar (' + profile.role + ')'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-slate-800" />
              <h3 className="text-base font-semibold text-slate-900">Ubah Kata Sandi Akun Email</h3>
            </div>
            {profile.mustChangePassword && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                Demi keamanan, akun Anda menggunakan kata sandi awal/reset dari Administrator. Segera perbarui kata sandi Anda di bawah ini.
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMsg('');
                setErrMsg('');
                if (newPass !== confirmPass) {
                  setErrMsg('Konfirmasi kata sandi baru tidak cocok.');
                  return;
                }
                setBusy(true);
                try {
                  await onChangeOwnPassword(currPass, newPass);
                  setCurrPass('');
                  setNewPass('');
                  setConfirmPass('');
                  setMsg('Kata sandi berhasil diperbarui dan tanda mustChangePassword telah dinonaktifkan.');
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Gagal mengubah kata sandi (pastikan akun menggunakan login Email/Password).');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi Saat Ini</label>
                <input
                  type="password"
                  required
                  value={currPass}
                  onChange={(e) => setCurrPass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi Baru (min. 6 karakter)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Konfirmasi Kata Sandi Baru</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPass}
                  onChange={(e) => setConfirmPass(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
              >
                {busy ? 'Memproses...' : 'Perbarui Kata Sandi'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 2. ADMIN: USER & PERMISSIONS MANAGEMENT */}
      {section === 'users' && isAdmin && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-slate-800" />
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Persetujuan, Peran &amp; Izin Khusus Pengguna</h3>
                <p className="text-xs text-slate-500">
                  Berlaku identik secara real-time di aplikasi Android &amp; Website
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setMsg('');
                  setErrMsg('');
                  try {
                    const st = await onCheckAdminBackend();
                    setMsg(
                      st.ready
                        ? `Backend Admin SDK siap (mode: ${st.mode || 'active'}).`
                        : st.error || 'Backend Admin SDK belum siap.'
                    );
                  } catch (e) {
                    setErrMsg(e instanceof Error ? e.message : 'Gagal memeriksa backend Admin SDK.');
                  }
                }}
                className="px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
              >
                Cek Status Admin Backend
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCreateUser(true);
                  setErrMsg('');
                  setMsg('');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Buat Akun Pengguna
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Nama &amp; Jabatan</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Peran &amp; Status</th>
                    <th className="py-3 px-4">Izin Khusus</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.userId} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-slate-500">{u.position || '-'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        <div>{u.email}</div>
                        {u.createdByAdmin && (
                          <div className="text-[11px] font-sans text-slate-500">
                            Dibuat Admin{u.mustChangePassword ? ' · Wajib ganti sandi' : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-slate-900">{u.role}</span> ·{' '}
                        <span
                          className={
                            u.accountStatus === 'ACTIVE'
                              ? 'text-emerald-700 font-medium'
                              : u.accountStatus === 'PENDING'
                                ? 'text-amber-700 font-medium'
                                : 'text-red-700 font-medium'
                          }
                        >
                          {u.accountStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 max-w-xs text-slate-600">
                        {(u.customPermissions || []).length > 0
                          ? `${u.customPermissions!.length} izin: ${u.customPermissions!.slice(0, 3).join(', ')}${u.customPermissions!.length > 3 ? '...' : ''}`
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(u);
                            setEuRole(u.role);
                            setEuStatus(u.accountStatus);
                            setEuPerms(u.customPermissions || []);
                          }}
                          className="px-2.5 py-1 border border-slate-300 text-slate-800 rounded hover:bg-white"
                        >
                          Atur Peran &amp; Izin
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPwTarget(u);
                            setPwNew('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 text-slate-800 rounded hover:bg-white"
                        >
                          <KeyRound className="w-3 h-3" />
                          Sandi
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3. ADMIN: INSTITUTION SETTINGS & BACKUP/RESTORE */}
      {section === 'settings' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Identitas &amp; Kop Lembaga (PKBH FH UNSIKA)</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setMsg('');
                setErrMsg('');
                try {
                  await onSaveSettings({
                    institutionName: instName,
                    facultyName: facName,
                    appTitle,
                    tagline,
                    logoMonogram: monogram,
                    logoSubtitle: logoSub,
                  });
                  setMsg('Pengaturan identitas lembaga berhasil disimpan.');
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lembaga</label>
                <input
                  type="text"
                  required
                  value={instName}
                  onChange={(e) => setInstName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Fakultas / Universitas</label>
                <input
                  type="text"
                  required
                  value={facName}
                  onChange={(e) => setFacName(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Judul Aplikasi</label>
                  <input
                    type="text"
                    required
                    value={appTitle}
                    onChange={(e) => setAppTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Monogram Logo</label>
                  <input
                    type="text"
                    required
                    maxLength={12}
                    value={monogram}
                    onChange={(e) => setMonogram(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Alamat / Tagline Kop PDF</label>
                <input
                  type="text"
                  required
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                Simpan Pengaturan Lembaga
              </button>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <DatabaseBackup className="w-5 h-5 text-slate-800" />
              <h3 className="text-base font-semibold text-slate-900">Backup &amp; Restore Snapshot JSON</h3>
            </div>
            <div className="space-y-2">
              <p className="text-xs text-slate-600">
                Ekspor seluruh data perkara, jadwal sidang, checklist, layanan bantuan, dan master data ke file JSON.
              </p>
              <button
                type="button"
                onClick={() => void onExportBackup()}
                className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
              >
                Unduh Backup JSON Penuh
              </button>
              {settings?.lastBackupAt && (
                <div className="text-[11px] text-slate-500">Backup terakhir: {settings.lastBackupAt}</div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="text-xs font-semibold text-slate-900">Restore dari File Backup JSON</div>
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const text = await f.text();
                    setRestoreData(JSON.parse(text));
                    setErrMsg('');
                  } catch {
                    setErrMsg('File JSON tidak valid.');
                  }
                }}
                className="block w-full text-xs text-slate-600"
              />
              {restoreData && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                  <div>Ditemukan {(restoreData.cases || []).length} data perkara dalam file backup.</div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={overwriteRestore}
                      onChange={(e) => setOverwriteRestore(e.target.checked)}
                    />
                    Timpa perkara yang sudah ada (jika tidak dicentang, hanya menambah perkara baru)
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await onRestoreBackup(restoreData, overwriteRestore);
                        setMsg(
                          `Restore selesai: ${res.restoredCases} perkara dipulihkan, ${res.skippedCases} dilewati.`
                        );
                        setRestoreData(null);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-700 text-white rounded-lg"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Jalankan Restore JSON
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. AUDIT LOGS */}
      {section === 'logs' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
            <h3 className="text-sm font-semibold text-slate-900">Riwayat Aktivitas Sistem (Append-Only)</h3>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">Belum ada catatan aktivitas.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{log.actorName || log.actorUid}</span>{' '}
                    <span className="text-slate-500">({log.actorRole || '-'})</span> ·{' '}
                    <span className="font-mono text-slate-700">{log.action}</span>
                    <div className="text-slate-700 mt-0.5">{log.summary}</div>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                    {formatTimestampId(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: Admin Create User (Backend) */}
      {showCreateUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h3 className="text-base font-semibold text-slate-900">Buat Akun Pengguna Baru (Backend Admin SDK)</h3>
              <button type="button" onClick={() => setShowCreateUser(false)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setErrMsg('');
                try {
                  await onAdminCreateUser({
                    fullName: cuName,
                    email: cuEmail,
                    password: cuPassword,
                    phone: cuPhone,
                    position: cuPosition,
                    role: cuRole,
                    accountStatus: 'ACTIVE',
                    customPermissions: cuPerms,
                  });
                  setShowCreateUser(false);
                  setCuName('');
                  setCuEmail('');
                  setCuPassword('');
                  setCuPerms([]);
                  setMsg(`Akun ${cuEmail} berhasil dibuat via Backend Admin SDK.`);
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Gagal membuat akun via Backend.');
                } finally {
                  setBusy(false);
                }
              }}
              className="p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap *</label>
                  <input
                    type="text"
                    required
                    value={cuName}
                    onChange={(e) => setCuName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Login *</label>
                  <input
                    type="email"
                    required
                    value={cuEmail}
                    onChange={(e) => setCuEmail(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kata Sandi Awal * (min. 6)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={cuPassword}
                    onChange={(e) => setCuPassword(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Peran Utama</label>
                  <select
                    value={cuRole}
                    onChange={(e) => setCuRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="VIEWER">VIEWER (Akun Izin Khusus / Pimpinan)</option>
                    <option value="PETUGAS">PETUGAS (Akun Biasa / Advokat)</option>
                    <option value="ADMIN">ADMIN (Administrator)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">No. HP</label>
                  <input
                    type="text"
                    value={cuPhone}
                    onChange={(e) => setCuPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={cuPosition}
                    onChange={(e) => setCuPosition(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="text-xs font-semibold text-slate-900">Izin Khusus Fitur &amp; Master Data</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 border border-slate-200 rounded-lg bg-slate-50">
                  {FEATURE_PERMISSIONS.map((p) => (
                    <label key={p.key} className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cuPerms.includes(p.key)}
                        onChange={() => setCuPerms((prev) => togglePerm(prev, p.key))}
                        className="mt-0.5"
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                  {MASTER_PERMISSIONS.map((p) => (
                    <label key={p.key} className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cuPerms.includes(p.key)}
                        onChange={() => setCuPerms((prev) => togglePerm(prev, p.key))}
                        className="mt-0.5"
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setShowCreateUser(false)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                  Batal
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg">
                  {busy ? 'Membuat Akun...' : 'Buat Akun Sekarang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Edit User Role & Custom Permissions */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Atur Peran &amp; Izin Khusus</h3>
                <p className="text-xs text-slate-500">{editingUser.fullName} ({editingUser.email})</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="p-2 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Peran</label>
                  <select
                    value={euRole}
                    onChange={(e) => setEuRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="PETUGAS">PETUGAS (Akun Biasa)</option>
                    <option value="VIEWER">VIEWER (Akun Izin Khusus / Viewer)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status Akun</label>
                  <select
                    value={euStatus}
                    onChange={(e) => setEuStatus(e.target.value as AccountStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="DISABLED">DISABLED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900">Hak Akses Granular (Custom Permissions)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 border border-slate-200 rounded-lg bg-slate-50 max-h-64 overflow-y-auto">
                  {FEATURE_PERMISSIONS.map((p) => (
                    <label key={p.key} className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={euPerms.includes(p.key)}
                        onChange={() => setEuPerms((prev) => togglePerm(prev, p.key))}
                        className="mt-0.5"
                      />
                      <div>
                        <div className="font-medium text-slate-900">{p.label}</div>
                        <div className="text-[11px] text-slate-500">{p.desc}</div>
                      </div>
                    </label>
                  ))}
                  {MASTER_PERMISSIONS.map((p) => (
                    <label key={p.key} className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={euPerms.includes(p.key)}
                        onChange={() => setEuPerms((prev) => togglePerm(prev, p.key))}
                        className="mt-0.5"
                      />
                      <div className="font-medium text-slate-900">{p.label}</div>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                  Batal
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrMsg('');
                    try {
                      await onUpdateUserByAdmin(editingUser, {
                        role: euRole,
                        accountStatus: euStatus,
                        customPermissions: euPerms,
                      });
                      // Best-effort sync to Firebase Auth disabled flag if backend IAM is available
                      if (euStatus !== editingUser.accountStatus) {
                        await onAdminSyncStatus(editingUser.userId, euStatus).catch(() => undefined);
                      }
                      setEditingUser(null);
                      setMsg(`Akses untuk ${editingUser.fullName} berhasil diperbarui.`);
                    } catch (err) {
                      setErrMsg(err instanceof Error ? err.message : 'Gagal memperbarui pengguna.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
                >
                  <Check className="w-3.5 h-3.5" />
                  Simpan Hak Akses
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Admin Set Password */}
      {pwTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Atur Sandi Baru</h3>
              <button type="button" onClick={() => setPwTarget(null)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Menetapkan kata sandi baru untuk <span className="font-semibold text-slate-900">{pwTarget.fullName}</span> ({pwTarget.email}) melalui Backend Admin SDK.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setErrMsg('');
                try {
                  await onAdminSetPassword(pwTarget.userId, pwNew);
                  setPwTarget(null);
                  setMsg(`Kata sandi baru untuk ${pwTarget.fullName} berhasil ditetapkan.`);
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Gagal mengatur kata sandi.');
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="password"
                required
                minLength={6}
                value={pwNew}
                onChange={(e) => setPwNew(e.target.value)}
                placeholder="Kata sandi baru (minimal 6 karakter)"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPwTarget(null)} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
                  Batal
                </button>
                <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg">
                  {busy ? 'Menyimpan...' : 'Tetapkan Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
