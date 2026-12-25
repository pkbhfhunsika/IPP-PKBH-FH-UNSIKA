import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  LOCKED_COURT_NAME,
  type AssistanceStatus,
  type CaseStage,
  type CaseStatus,
  type LegalCase,
  type MasterDataCategory,
  type UserProfile,
} from '../types/ipp';
import { currentYearWib, getCaseLawyers, getCaseParalegals } from '../lib/caseUtils';

interface CaseFormModalProps {
  existingCase?: LegalCase;
  getMasterOptions: (cat: MasterDataCategory) => string[];
  users: UserProfile[];
  onClose: () => void;
  onSaveCreate?: (payload: {
    caseNumber: string;
    caseYear: number;
    classification: string;
    defendants: string[];
    prosecutors: string[];
    chiefJudge: string;
    memberJudges: string[];
    clerk: string;
    familyContact: string;
    assignedLawyers: string[];
    assignedParalegals: string[];
    indictmentArticles: string;
    prosecutionArticles: string;
    prosecutionDemand: string;
    verdict: string;
    firstHearingDate: string;
    appointmentDate: string;
    verdictDate: string;
    nextHearingDate: string;
    nextHearingTime: string;
    nextHearingAgenda: string;
    assistanceStartDate: string;
    caseStage: CaseStage;
    caseStatus: CaseStatus;
    assistanceStatus: AssistanceStatus;
    legalRemedyStatus: string;
    followUp: string;
    notes: string;
    juvenileDefendant: boolean;
    restrictedAccess: boolean;
    assignedUsers: string[];
  }) => Promise<unknown>;
  onSaveEdit?: (updates: Partial<LegalCase>) => Promise<void>;
}

function MultiSelectChips({
  label,
  options,
  selected,
  onChange,
  placeholder,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const [customVal, setCustomVal] = useState('');

  const addValue = (val: string) => {
    const clean = val.trim();
    if (!clean || selected.includes(clean)) return;
    onChange([...selected, clean]);
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-slate-700">{label}</label>
      <div className="flex gap-2">
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) addValue(e.target.value);
          }}
          className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">{options.length > 0 ? `-- Pilih dari Master Data (${options.length}) --` : placeholder}</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={customVal}
          onChange={(e) => setCustomVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addValue(customVal);
              setCustomVal('');
            }
          }}
          placeholder="Atau ketik & Enter"
          className="w-40 px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
        />
      </div>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {selected.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-xs text-slate-800"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(selected.filter((x) => x !== item))}
                className="text-slate-500 hover:text-red-700"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function CaseFormModal({
  existingCase,
  getMasterOptions,
  users,
  onClose,
  onSaveCreate,
  onSaveEdit,
}: CaseFormModalProps) {
  const isEdit = Boolean(existingCase);

  const [caseNumber, setCaseNumber] = useState(existingCase?.caseNumber || '');
  const [caseYear, setCaseYear] = useState(existingCase?.caseYear || currentYearWib());
  const [classification, setClassification] = useState(existingCase?.classification || '');
  const [defendantsText, setDefendantsText] = useState((existingCase?.defendants || []).join('; '));
  const [familyContact, setFamilyContact] = useState(existingCase?.familyContact || '');
  const [chiefJudge, setChiefJudge] = useState(existingCase?.chiefJudge || '');
  const [memberJudges, setMemberJudges] = useState<string[]>(existingCase?.memberJudges || []);
  const [clerk, setClerk] = useState(existingCase?.clerk || '');
  const [prosecutors, setProsecutors] = useState<string[]>(existingCase?.prosecutors || []);
  const [assignedLawyers, setAssignedLawyers] = useState<string[]>(
    existingCase ? getCaseLawyers(existingCase) : []
  );
  const [assignedParalegals, setAssignedParalegals] = useState<string[]>(
    existingCase ? getCaseParalegals(existingCase) : []
  );
  const [indictmentArticles, setIndictmentArticles] = useState(existingCase?.indictmentArticles || '');
  const [prosecutionArticles, setProsecutionArticles] = useState(existingCase?.prosecutionArticles || '');
  const [prosecutionDemand, setProsecutionDemand] = useState(existingCase?.prosecutionDemand || '');
  const [verdict, setVerdict] = useState(existingCase?.verdict || '');
  const [appointmentDate, setAppointmentDate] = useState(existingCase?.appointmentDate || '');
  const [verdictDate, setVerdictDate] = useState(existingCase?.verdictDate || '');
  const [nextHearingDate, setNextHearingDate] = useState(existingCase?.nextHearingDate || '');
  const [nextHearingAgenda, setNextHearingAgenda] = useState(existingCase?.nextHearingAgenda || '');
  const [notes, setNotes] = useState(existingCase?.notes || '');
  const [juvenileDefendant, setJuvenileDefendant] = useState(Boolean(existingCase?.juvenileDefendant));
  const [restrictedAccess, setRestrictedAccess] = useState(Boolean(existingCase?.restrictedAccess));
  const [assignedUsers, setAssignedUsers] = useState<string[]>(existingCase?.assignedUsers || []);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const classifications = getMasterOptions('CLASSIFICATION');
  const judges = getMasterOptions('JUDGE');
  const clerks = getMasterOptions('CLERK');
  const prosecutorOpts = getMasterOptions('PROSECUTOR');
  const lawyers = getMasterOptions('LAWYER');
  const paralegals = getMasterOptions('PARALEGAL');
  const agendas = getMasterOptions('HEARING_AGENDA');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const defendants = defendantsText
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!caseNumber.trim() || defendants.length === 0) {
      setError('Nomor Register Perkara dan minimal 1 Nama Terdakwa wajib diisi.');
      return;
    }
    if (!isEdit && !classification.trim()) {
      setError('Klasifikasi Perkara wajib diisi pada input formulir manual.');
      return;
    }

    setSaving(true);
    try {
      if (isEdit && onSaveEdit) {
        await onSaveEdit({
          caseNumber: caseNumber.trim(),
          caseYear: Number(caseYear),
          classification: classification.trim(),
          defendants,
          prosecutors,
          chiefJudge,
          memberJudges,
          clerk,
          familyContact,
          assignedLawyers,
          assignedParalegals,
          indictmentArticles,
          prosecutionArticles,
          prosecutionDemand,
          verdict,
          appointmentDate,
          verdictDate,
          nextHearingDate,
          nextHearingAgenda,
          notes,
          juvenileDefendant,
          restrictedAccess,
          assignedUsers,
        });
      } else if (onSaveCreate) {
        await onSaveCreate({
          caseNumber: caseNumber.trim(),
          caseYear: Number(caseYear),
          classification: classification.trim(),
          defendants,
          prosecutors,
          chiefJudge,
          memberJudges,
          clerk,
          familyContact,
          assignedLawyers,
          assignedParalegals,
          indictmentArticles,
          prosecutionArticles,
          prosecutionDemand,
          verdict,
          firstHearingDate: '',
          appointmentDate,
          verdictDate,
          nextHearingDate,
          nextHearingTime: '',
          nextHearingAgenda,
          assistanceStartDate: '',
          caseStage: 'PENDATAAN_AWAL',
          caseStatus: 'AKTIF',
          assistanceStatus: 'DIDAMPINGI',
          legalRemedyStatus: 'Belum Ada Upaya Hukum',
          followUp: '',
          notes,
          juvenileDefendant,
          restrictedAccess,
          assignedUsers,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data perkara.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {isEdit ? 'Edit Identitas & Data Perkara' : 'Tambah Perkara Baru'}
            </h3>
            <p className="text-xs text-slate-500">
              Pengadilan dikunci ke {LOCKED_COURT_NAME} sesuai standar aplikasi Android
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}

          {/* Identitas Utama */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Nomor Register Perkara *</label>
              <input
                type="text"
                required
                value={caseNumber}
                onChange={(e) => setCaseNumber(e.target.value)}
                placeholder="Contoh: 101/Pid.B/2026/PN Kwg"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tahun Perkara *</label>
              <input
                type="number"
                required
                min={1990}
                max={2100}
                value={caseYear}
                onChange={(e) => setCaseYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pengadilan (Terkunci)</label>
              <input
                type="text"
                readOnly
                value={LOCKED_COURT_NAME}
                className="w-full px-3 py-2 text-sm border border-slate-200 bg-slate-100 text-slate-600 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Klasifikasi Perkara {!isEdit && '*'}
              </label>
              <input
                type="text"
                list="cls-master-list"
                required={!isEdit}
                value={classification}
                onChange={(e) => setClassification(e.target.value)}
                placeholder="Contoh: Pidana Biasa"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="cls-master-list">
                {classifications.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Terdakwa / Penerima Bantuan * (pisahkan dengan titik koma ; jika lebih dari satu)
              </label>
              <input
                type="text"
                required
                value={defendantsText}
                onChange={(e) => setDefendantsText(e.target.value)}
                placeholder="Contoh: Budi Santoso; Andi Wijaya"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Majelis & Aparat */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Hakim Ketua</label>
              <input
                type="text"
                list="judge-master-list"
                value={chiefJudge}
                onChange={(e) => setChiefJudge(e.target.value)}
                placeholder="Pilih atau ketik nama hakim"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="judge-master-list">
                {judges.map((j) => (
                  <option key={j} value={j} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Panitera Pengganti</label>
              <input
                type="text"
                list="clerk-master-list"
                value={clerk}
                onChange={(e) => setClerk(e.target.value)}
                placeholder="Pilih atau ketik nama panitera"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="clerk-master-list">
                {clerks.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kontak Keluarga Terdakwa</label>
              <input
                type="text"
                value={familyContact}
                onChange={(e) => setFamilyContact(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <MultiSelectChips
              label="Hakim Anggota (Multi-Nilai)"
              options={judges}
              selected={memberJudges}
              onChange={setMemberJudges}
              placeholder="-- Belum ada Master Data Hakim --"
            />
            <MultiSelectChips
              label="Jaksa Penuntut Umum (Multi-Nilai)"
              options={prosecutorOpts}
              selected={prosecutors}
              onChange={setProsecutors}
              placeholder="-- Belum ada Master Data Jaksa --"
            />
            <MultiSelectChips
              label="Advokat PKBH Pendamping (Multi-Nilai)"
              options={lawyers}
              selected={assignedLawyers}
              onChange={setAssignedLawyers}
              placeholder="-- Belum ada Master Data Advokat --"
            />
            <MultiSelectChips
              label="Paralegal Pendamping (Multi-Nilai)"
              options={paralegals}
              selected={assignedParalegals}
              onChange={setAssignedParalegals}
              placeholder="-- Belum ada Master Data Paralegal --"
            />
          </div>

          {/* Pasal, Tuntutan, Putusan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pasal Dakwaan</label>
              <input
                type="text"
                value={indictmentArticles}
                onChange={(e) => setIndictmentArticles(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pasal Tuntutan</label>
              <input
                type="text"
                value={prosecutionArticles}
                onChange={(e) => setProsecutionArticles(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Isi Tuntutan JPU</label>
              <input
                type="text"
                value={prosecutionDemand}
                onChange={(e) => setProsecutionDemand(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amar Putusan</label>
              <input
                type="text"
                value={verdict}
                onChange={(e) => setVerdict(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* Tanggal & Jadwal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tgl Penunjukan</label>
              <input
                type="date"
                value={appointmentDate}
                onChange={(e) => setAppointmentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Putusan</label>
              <input
                type="date"
                value={verdictDate}
                onChange={(e) => setVerdictDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Jadwal Sidang Berikutnya</label>
              <input
                type="date"
                value={nextHearingDate}
                onChange={(e) => setNextHearingDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Agenda Sidang Berikutnya</label>
              <input
                type="text"
                list="agenda-form-list"
                value={nextHearingAgenda}
                onChange={(e) => setNextHearingAgenda(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="agenda-form-list">
                {agendas.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Catatan Perkara</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={juvenileDefendant}
                onChange={(e) => setJuvenileDefendant(e.target.checked)}
                className="rounded border-slate-300"
              />
              Terdakwa Anak di Bawah Umur
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={restrictedAccess}
                onChange={(e) => setRestrictedAccess(e.target.checked)}
                className="rounded border-slate-300"
              />
              Perkara Akses Terbatas (Hanya Petugas Terpilih &amp; Admin)
            </label>
          </div>

          {restrictedAccess && users.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="text-xs font-medium text-slate-700">Pilih Pengguna Berwenang untuk Perkara Terbatas:</div>
              <div className="flex flex-wrap gap-3">
                {users
                  .filter((u) => u.accountStatus === 'ACTIVE')
                  .map((u) => (
                    <label key={u.userId} className="flex items-center gap-1.5 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={assignedUsers.includes(u.userId)}
                        onChange={(e) =>
                          setAssignedUsers((prev) =>
                            e.target.checked ? [...prev, u.userId] : prev.filter((x) => x !== u.userId)
                          )
                        }
                      />
                      {u.fullName} ({u.role})
                    </label>
                  ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Simpan Perkara'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
