import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  FilePlus2,
  Gavel,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASSISTANCE_STATUS_LABELS,
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  HEARING_STATUS_LABELS,
  LEGAL_REMEDY_OPTIONS,
  LOCKED_COURT_NAME,
  MINUTASI_OPTIONS,
  RECEIPT_STATUS_LABELS,
  VERIFICATION_STATUS_LABELS,
  type CaseStage,
  type CaseStatus,
  type DocumentCategory,
  type DocumentChecklist,
  type Hearing,
  type LegalAidService,
  type LegalCase,
  type MasterDataItem,
  type ReceiptStatus,
  type ServiceStatus,
  type VerificationStatus,
} from '../types/ipp';
import {
  computeChecklistStats,
  formatDateId,
  getCaseLawyers,
  getCaseParalegals,
  getExpectedStandardChecklists,
  todayIsoWib,
} from '../lib/caseUtils';
import { DocumentationView } from './DocumentationView';

interface CaseDetailModalProps {
  caseItem: LegalCase;
  hearings: Hearing[];
  checklists: DocumentChecklist[];
  services: LegalAidService[];
  masterItems: MasterDataItem[];
  agendaOptions: string[];
  permissions: {
    isAdmin: boolean;
    canEditIdentity: boolean;
    canInputOutcome: boolean;
    canManageChecklist: boolean;
    canUpdateStatus: boolean;
    canUpdateRemedy: boolean;
    canDelete: boolean;
  };
  onClose: () => void;
  onEditIdentity: () => void;
  onRecordOutcome: (hearing?: Hearing) => void;
  onScheduleHearing: (payload: {
    hearingDate: string;
    hearingTime: string;
    hearingAgenda: string;
    assignedOfficer: string;
    notes: string;
  }) => Promise<void>;
  onUpdateStatusAndMinutasi: (payload: {
    caseStage: CaseStage;
    caseStatus: CaseStatus;
    minutasiStatus: string;
    minutasiDate: string;
  }) => Promise<void>;
  onUpdateLegalRemedy: (remedy: string) => Promise<void>;
  onSoftDelete: () => Promise<void>;
  onRestore: () => Promise<void>;
  onUpdateChecklist: (
    docType: string,
    category: DocumentCategory,
    requiredStatus: boolean,
    updates: {
      receiptStatus: ReceiptStatus;
      verificationStatus: VerificationStatus;
      documentNumber?: string;
      notes?: string;
    },
    existing?: DocumentChecklist,
    allowMeta?: boolean
  ) => Promise<void>;
  onAddCustomChecklist: (payload: {
    documentType: string;
    documentCategory: DocumentCategory;
    documentNumber: string;
    requiredStatus: boolean;
    notes: string;
  }) => Promise<void>;
  onDeleteChecklist: (existing?: DocumentChecklist, stdDocType?: string) => Promise<void>;
  onCreateService: (payload: {
    beneficiaryName: string;
    serviceType: string;
    serviceDate: string;
    assignedOfficer: string;
    serviceResult: string;
    serviceStatus: ServiceStatus;
    notes: string;
  }) => Promise<void>;
  driveToken: string | null;
  uploaderName: string;
  onConnectDrive: () => Promise<string>;
  onDriveExpired: () => void;
  onAuditPhoto?: (action: string, targetId: string, summary: string) => Promise<void>;
}

export function CaseDetailModal({
  caseItem,
  hearings,
  checklists,
  services,
  masterItems,
  agendaOptions,
  permissions,
  onClose,
  onEditIdentity,
  onRecordOutcome,
  onScheduleHearing,
  onUpdateStatusAndMinutasi,
  onUpdateLegalRemedy,
  onSoftDelete,
  onRestore,
  onUpdateChecklist,
  onAddCustomChecklist,
  onDeleteChecklist,
  onCreateService,
  driveToken,
  uploaderName,
  onConnectDrive,
  onDriveExpired,
  onAuditPhoto,
}: CaseDetailModalProps) {
  const [tab, setTab] = useState<'summary' | 'hearings' | 'checklist' | 'services' | 'photos'>('summary');
  const [busy, setBusy] = useState(false);

  // Status & Minutasi local form
  const [stageVal, setStageVal] = useState<CaseStage>(caseItem.caseStage);
  const [statusVal, setStatusVal] = useState<CaseStatus>(caseItem.caseStatus);
  const [minutasiVal, setMinutasiVal] = useState(caseItem.minutasiStatus || 'Belum Minutasi');
  const [minutasiDateVal, setMinutasiDateVal] = useState(caseItem.minutasiDate || todayIsoWib());
  const [remedyVal, setRemedyVal] = useState(caseItem.legalRemedyStatus || 'Belum Ada Upaya Hukum');

  // Schedule hearing inline form
  const [showSchedForm, setShowSchedForm] = useState(false);
  const [schedDate, setSchedDate] = useState(todayIsoWib());
  const [schedTime, setSchedTime] = useState('09:00 WIB');
  const [schedAgenda, setSchedAgenda] = useState(agendaOptions[0] || 'Pemeriksaan Saksi');
  const [schedNotes, setSchedNotes] = useState('');

  // Custom checklist inline form
  const [showCustomChk, setShowCustomChk] = useState(false);
  const [newDocType, setNewDocType] = useState('');
  const [newDocCat, setNewDocCat] = useState<DocumentCategory>('DOKUMEN_PERSIDANGAN');
  const [newDocNum, setNewDocNum] = useState('');
  const [newDocNotes, setNewDocNotes] = useState('');

  // Service inline form
  const [showSvcForm, setShowSvcForm] = useState(false);
  const [svcBeneficiary, setSvcBeneficiary] = useState((caseItem.defendants || [])[0] || '');
  const [svcType, setSvcType] = useState('Konsultasi & Pendampingan Persidangan');
  const [svcDate, setSvcDate] = useState(todayIsoWib());
  const [svcOfficer, setSvcOfficer] = useState(getCaseLawyers(caseItem)[0] || '');
  const [svcResult, setSvcResult] = useState('');
  const [svcStatus, setSvcStatus] = useState<ServiceStatus>('BERJALAN');

  const caseHearings = useMemo(
    () => hearings.filter((h) => h.caseId === caseItem.id),
    [hearings, caseItem.id]
  );
  const caseChecklists = useMemo(
    () => checklists.filter((c) => c.caseId === caseItem.id),
    [checklists, caseItem.id]
  );
  const caseServices = useMemo(
    () => services.filter((s) => s.caseId === caseItem.id),
    [services, caseItem.id]
  );

  const checklistStats = useMemo(
    () => computeChecklistStats(caseItem, caseChecklists, masterItems),
    [caseItem, caseChecklists, masterItems]
  );

  // Merge standard checklist definitions + saved docs
  const mergedChecklists = useMemo(() => {
    const removed = new Set((caseItem.removedStandardChecklists || []).map((s) => s.toLowerCase().trim()));
    const expected = getExpectedStandardChecklists(masterItems).filter(
      (s) => !removed.has(s.documentType.toLowerCase().trim())
    );
    const byName = new Map<string, DocumentChecklist>();
    for (const c of caseChecklists) {
      byName.set(c.documentType.toLowerCase().trim(), c);
    }

    const rows: {
      documentType: string;
      documentCategory: DocumentCategory;
      requiredStatus: boolean;
      isStandard: boolean;
      saved?: DocumentChecklist;
    }[] = [];

    for (const std of expected) {
      rows.push({
        documentType: std.documentType,
        documentCategory: std.documentCategory,
        requiredStatus: std.requiredStatus,
        isStandard: true,
        saved: byName.get(std.documentType.toLowerCase().trim()),
      });
    }
    const stdKeys = new Set(expected.map((s) => s.documentType.toLowerCase().trim()));
    for (const c of caseChecklists) {
      if (!stdKeys.has(c.documentType.toLowerCase().trim())) {
        rows.push({
          documentType: c.documentType,
          documentCategory: c.documentCategory,
          requiredStatus: c.requiredStatus,
          isStandard: false,
          saved: c,
        });
      }
    }
    return rows;
  }, [caseItem.removedStandardChecklists, masterItems, caseChecklists]);

  const isLockedArchive = caseItem.caseStatus === 'DIARSIPKAN' && !permissions.isAdmin;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 bg-white">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-900 text-sm">{caseItem.caseNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{caseItem.court || LOCKED_COURT_NAME}</span>
              <span aria-hidden="true">·</span>
              <span>{caseItem.classification || 'Belum diklasifikasi'}</span>
              {caseItem.deleted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-red-700 font-semibold">TERHAPUS (SOFT DELETE)</span>
                </>
              )}
            </div>
            <h3 className="text-base font-semibold text-slate-900 truncate">
              Terdakwa: {(caseItem.defendants || []).join('; ')}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 rounded-lg shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-1.5">
          {[
            { id: 'summary', label: 'Identitas & Status' },
            { id: 'hearings', label: `Persidangan (${caseHearings.length})` },
            { id: 'checklist', label: `Checklist Dokumen (${checklistStats.completed}/${checklistStats.total})` },
            { id: 'services', label: `Layanan Bantuan (${caseServices.length})` },
            { id: 'photos', label: 'Dokumentasi Foto' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {tab === 'summary' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-500">
                  Tahap: <span className="font-semibold text-slate-900">{CASE_STAGE_LABELS[caseItem.caseStage]}</span> · Status:{' '}
                  <span className="font-semibold text-slate-900">{CASE_STATUS_LABELS[caseItem.caseStatus]}</span> · Pendampingan:{' '}
                  <span className="font-semibold text-slate-900">{ASSISTANCE_STATUS_LABELS[caseItem.assistanceStatus]}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {permissions.canEditIdentity && !caseItem.deleted && !isLockedArchive && (
                    <button
                      type="button"
                      onClick={onEditIdentity}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Identitas Perkara
                    </button>
                  )}
                  {permissions.canInputOutcome && !caseItem.deleted && !isLockedArchive && (
                    <button
                      type="button"
                      onClick={() => onRecordOutcome()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      <Gavel className="w-3.5 h-3.5" />
                      Input Hasil Sidang
                    </button>
                  )}
                  {permissions.canDelete && !caseItem.deleted && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onSoftDelete();
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Perkara
                    </button>
                  )}
                  {permissions.isAdmin && caseItem.deleted && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await onRestore();
                          onClose();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Pulihkan Perkara
                    </button>
                  )}
                </div>
              </div>

              {/* Detail Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-slate-200 text-sm">
                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Aparat &amp; Tim Pendamping</h4>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Hakim Ketua</dt>
                      <dd className="font-medium text-slate-900 text-right">{caseItem.chiefJudge || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Hakim Anggota</dt>
                      <dd className="font-medium text-slate-900 text-right">{(caseItem.memberJudges || []).join('; ') || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Panitera Pengganti</dt>
                      <dd className="font-medium text-slate-900 text-right">{caseItem.clerk || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Jaksa Penuntut Umum</dt>
                      <dd className="font-medium text-slate-900 text-right">{(caseItem.prosecutors || []).join('; ') || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Advokat PKBH</dt>
                      <dd className="font-medium text-slate-900 text-right">{getCaseLawyers(caseItem).join('; ') || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Paralegal</dt>
                      <dd className="font-medium text-slate-900 text-right">{getCaseParalegals(caseItem).join('; ') || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1">
                      <dt className="text-slate-500">Kontak Keluarga</dt>
                      <dd className="font-mono text-slate-900 text-right">{caseItem.familyContact || '-'}</dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Kronologi, Pasal &amp; Putusan</h4>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Pasal Dakwaan</dt>
                      <dd className="font-medium text-slate-900 text-right">{caseItem.indictmentArticles || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Pasal &amp; Isi Tuntutan</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {[caseItem.prosecutionArticles, caseItem.prosecutionDemand].filter(Boolean).join(' · ') || '-'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Amar &amp; Tgl Putusan</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {caseItem.verdict || '-'} {caseItem.verdictDate ? `(${formatDateId(caseItem.verdictDate)})` : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Sidang Terakhir</dt>
                      <dd className="font-medium text-slate-900 text-right">
                        {caseItem.lastHearingDate ? `${formatDateId(caseItem.lastHearingDate)} · ${caseItem.lastHearingAgenda || '-'}` : '-'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Sidang Berikutnya</dt>
                      <dd className="font-medium text-red-700 text-right">
                        {caseItem.nextHearingDate
                          ? `${formatDateId(caseItem.nextHearingDate)} ${caseItem.nextHearingTime || ''} · ${caseItem.nextHearingAgenda || '-'}`
                          : '-'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
                      <dt className="text-slate-500">Tindak Lanjut</dt>
                      <dd className="font-medium text-slate-900 text-right">{caseItem.followUp || '-'}</dd>
                    </div>
                    <div className="flex justify-between gap-4 py-1">
                      <dt className="text-slate-500">Catatan</dt>
                      <dd className="font-medium text-slate-900 text-right">{caseItem.notes || '-'}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Granular Governance Controls: Minutasi/Status & Upaya Hukum */}
              {!caseItem.deleted && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900">Status Perkara &amp; Minutasi</h4>
                      {!permissions.canUpdateStatus && (
                        <span className="text-[11px] text-slate-500">Khusus Admin / Izin UPDATE_CASE_STATUS</span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        disabled={!permissions.canUpdateStatus || isLockedArchive}
                        value={stageVal}
                        onChange={(e) => setStageVal(e.target.value as CaseStage)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      >
                        {(Object.keys(CASE_STAGE_LABELS) as CaseStage[]).map((k) => (
                          <option key={k} value={k}>{CASE_STAGE_LABELS[k]}</option>
                        ))}
                      </select>
                      <select
                        disabled={!permissions.canUpdateStatus || isLockedArchive}
                        value={statusVal}
                        onChange={(e) => setStatusVal(e.target.value as CaseStatus)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      >
                        {(Object.keys(CASE_STATUS_LABELS) as CaseStatus[]).map((k) => (
                          <option key={k} value={k}>{CASE_STATUS_LABELS[k]}</option>
                        ))}
                      </select>
                      <select
                        disabled={!permissions.canUpdateStatus || isLockedArchive}
                        value={minutasiVal}
                        onChange={(e) => setMinutasiVal(e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      >
                        {MINUTASI_OPTIONS.map((m) => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                      <input
                        type="date"
                        disabled={!permissions.canUpdateStatus || minutasiVal !== 'Sudah Minutasi' || isLockedArchive}
                        value={minutasiDateVal}
                        onChange={(e) => setMinutasiDateVal(e.target.value)}
                        className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                      />
                    </div>
                    {permissions.canUpdateStatus && !isLockedArchive && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onUpdateStatusAndMinutasi({
                              caseStage: stageVal,
                              caseStatus: statusVal,
                              minutasiStatus: minutasiVal,
                              minutasiDate: minutasiDateVal,
                            });
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Simpan Status &amp; Minutasi
                      </button>
                    )}
                  </div>

                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-semibold text-slate-900">Status Upaya Hukum</h4>
                      {!permissions.canUpdateRemedy && (
                        <span className="text-[11px] text-slate-500">Khusus Admin / Izin UPDATE_LEGAL_REMEDY</span>
                      )}
                    </div>
                    <select
                      disabled={!permissions.canUpdateRemedy || isLockedArchive}
                      value={remedyVal}
                      onChange={(e) => setRemedyVal(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                    >
                      {LEGAL_REMEDY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    {permissions.canUpdateRemedy && !isLockedArchive && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await onUpdateLegalRemedy(remedyVal);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Simpan Upaya Hukum
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === 'hearings' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">Riwayat &amp; Jadwal Persidangan</h4>
                {permissions.canInputOutcome && !caseItem.deleted && !isLockedArchive && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSchedForm((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      Jadwalkan Sidang
                    </button>
                    <button
                      type="button"
                      onClick={() => onRecordOutcome()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Input Hasil Sidang
                    </button>
                  </div>
                )}
              </div>

              {showSchedForm && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await onScheduleHearing({
                        hearingDate: schedDate,
                        hearingTime: schedTime,
                        hearingAgenda: schedAgenda,
                        assignedOfficer: getCaseLawyers(caseItem)[0] || '',
                        notes: schedNotes,
                      });
                      setShowSchedForm(false);
                      setSchedNotes('');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="date"
                      required
                      value={schedDate}
                      onChange={(e) => setSchedDate(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      placeholder="09:00 WIB"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      required
                      list="sched-agenda-list"
                      value={schedAgenda}
                      onChange={(e) => setSchedAgenda(e.target.value)}
                      placeholder="Agenda Sidang"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <datalist id="sched-agenda-list">
                      {agendaOptions.map((a) => (
                        <option key={a} value={a} />
                      ))}
                    </datalist>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={schedNotes}
                      onChange={(e) => setSchedNotes(e.target.value)}
                      placeholder="Catatan jadwal (opsional)"
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg"
                    >
                      Simpan Jadwal
                    </button>
                  </div>
                </form>
              )}

              {caseHearings.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 border border-slate-200 rounded-xl">
                  Belum ada jadwal maupun riwayat sidang untuk perkara ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {caseHearings.map((h) => (
                    <div key={h.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-900">
                            {formatDateId(h.hearingDate)} {h.hearingTime || ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-slate-800">{HEARING_STATUS_LABELS[h.hearingStatus]}</span>
                        </div>
                        <div className="text-sm font-medium text-slate-900">{h.hearingAgenda}</div>
                        {h.hearingResult && (
                          <div className="text-xs text-slate-600">Hasil: {h.hearingResult}</div>
                        )}
                        {h.followUp && (
                          <div className="text-xs text-slate-500">Tindak lanjut: {h.followUp}</div>
                        )}
                      </div>
                      {permissions.canInputOutcome && !caseItem.deleted && !isLockedArchive && (
                        <button
                          type="button"
                          onClick={() => onRecordOutcome(h)}
                          className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 shrink-0"
                        >
                          Perbarui Hasil
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'checklist' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-900">
                    Checklist Penerimaan &amp; Verifikasi Dokumen ({checklistStats.completed}/{checklistStats.total})
                  </h4>
                  <p className="text-xs text-slate-500">
                    Mode Database-Only: mencatat status penerimaan &amp; verifikasi tanpa unggah berkas fisik.
                  </p>
                </div>
                {permissions.canManageChecklist && !caseItem.deleted && (
                  <button
                    type="button"
                    onClick={() => setShowCustomChk((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    Tambah Item Dokumen
                  </button>
                )}
              </div>

              {showCustomChk && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newDocType.trim()) return;
                    setBusy(true);
                    try {
                      await onAddCustomChecklist({
                        documentType: newDocType,
                        documentCategory: newDocCat,
                        documentNumber: newDocNum,
                        requiredStatus: true,
                        notes: newDocNotes,
                      });
                      setNewDocType('');
                      setNewDocNum('');
                      setNewDocNotes('');
                      setShowCustomChk(false);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-4 gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newDocType}
                    onChange={(e) => setNewDocType(e.target.value)}
                    placeholder="Nama Dokumen Baru"
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <select
                    value={newDocCat}
                    onChange={(e) => setNewDocCat(e.target.value as DocumentCategory)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ADMINISTRASI_BANTUAN_HUKUM">Administrasi Bantuan Hukum</option>
                    <option value="DOKUMEN_PERSIDANGAN">Dokumen Persidangan</option>
                  </select>
                  <input
                    type="text"
                    value={newDocNum}
                    onChange={(e) => setNewDocNum(e.target.value)}
                    placeholder="No. Surat (opsional)"
                    className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newDocNotes}
                      onChange={(e) => setNewDocNotes(e.target.value)}
                      placeholder="Catatan"
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button type="submit" disabled={busy} className="px-3 py-2 text-xs bg-slate-900 text-white rounded-lg">
                      Tambah
                    </button>
                  </div>
                </form>
              )}

              <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
                {mergedChecklists.map((row) => {
                  const receipt = row.saved?.receiptStatus || 'BELUM_DITERIMA';
                  const verif = row.saved?.verificationStatus || 'BELUM_DICEK';
                  const canToggle = permissions.canInputOutcome || permissions.canManageChecklist;
                  return (
                    <div
                      key={row.documentType}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white hover:bg-slate-50"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              receipt === 'SUDAH_DITERIMA'
                                ? 'text-emerald-600'
                                : receipt === 'TIDAK_DIPERLUKAN'
                                  ? 'text-slate-400'
                                  : 'text-amber-500'
                            }`}
                          />
                          <span className="text-sm font-medium text-slate-900 truncate">{row.documentType}</span>
                        </div>
                        <div className="text-xs text-slate-500 pl-6">
                          {row.documentCategory === 'ADMINISTRASI_BANTUAN_HUKUM'
                            ? 'Administrasi Bantuan Hukum'
                            : 'Dokumen Persidangan'}
                          {row.saved?.receivedDate ? ` · Diterima ${formatDateId(row.saved.receivedDate)}` : ''}
                          {row.saved?.documentNumber ? ` · No: ${row.saved.documentNumber}` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 pl-6 sm:pl-0">
                        <select
                          disabled={!canToggle || isLockedArchive}
                          value={receipt}
                          onChange={(e) =>
                            onUpdateChecklist(
                              row.documentType,
                              row.documentCategory,
                              row.requiredStatus,
                              {
                                receiptStatus: e.target.value as ReceiptStatus,
                                verificationStatus: verif,
                              },
                              row.saved,
                              permissions.canManageChecklist
                            )
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        >
                          {(Object.keys(RECEIPT_STATUS_LABELS) as ReceiptStatus[]).map((k) => (
                            <option key={k} value={k}>{RECEIPT_STATUS_LABELS[k]}</option>
                          ))}
                        </select>

                        <select
                          disabled={!canToggle || isLockedArchive}
                          value={verif}
                          onChange={(e) =>
                            onUpdateChecklist(
                              row.documentType,
                              row.documentCategory,
                              row.requiredStatus,
                              {
                                receiptStatus: receipt,
                                verificationStatus: e.target.value as VerificationStatus,
                              },
                              row.saved,
                              permissions.canManageChecklist
                            )
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                        >
                          {(Object.keys(VERIFICATION_STATUS_LABELS) as VerificationStatus[]).map((k) => (
                            <option key={k} value={k}>{VERIFICATION_STATUS_LABELS[k]}</option>
                          ))}
                        </select>

                        {permissions.canManageChecklist && (
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteChecklist(row.saved, row.isStandard ? row.documentType : undefined)
                            }
                            title="Hapus item checklist dari perkara ini"
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'services' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-slate-900">Catatan Layanan Bantuan Hukum</h4>
                {permissions.canInputOutcome && !caseItem.deleted && (
                  <button
                    type="button"
                    onClick={() => setShowSvcForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Layanan
                  </button>
                )}
              </div>

              {showSvcForm && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    try {
                      await onCreateService({
                        beneficiaryName: svcBeneficiary,
                        serviceType: svcType,
                        serviceDate: svcDate,
                        assignedOfficer: svcOfficer,
                        serviceResult: svcResult,
                        serviceStatus: svcStatus,
                        notes: '',
                      });
                      setShowSvcForm(false);
                      setSvcResult('');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={svcBeneficiary}
                      onChange={(e) => setSvcBeneficiary(e.target.value)}
                      placeholder="Nama Penerima Bantuan"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="text"
                      required
                      value={svcType}
                      onChange={(e) => setSvcType(e.target.value)}
                      placeholder="Jenis Layanan"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <input
                      type="date"
                      value={svcDate}
                      onChange={(e) => setSvcDate(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={svcOfficer}
                      onChange={(e) => setSvcOfficer(e.target.value)}
                      placeholder="Petugas / Advokat"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <select
                      value={svcStatus}
                      onChange={(e) => setSvcStatus(e.target.value as ServiceStatus)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="TERJADWAL">Terjadwal</option>
                      <option value="BERJALAN">Berjalan</option>
                      <option value="SELESAI">Selesai</option>
                    </select>
                    <input
                      type="text"
                      value={svcResult}
                      onChange={(e) => setSvcResult(e.target.value)}
                      placeholder="Hasil Layanan"
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg">
                    Simpan Layanan
                  </button>
                </form>
              )}

              {caseServices.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500 border border-slate-200 rounded-xl">
                  Belum ada catatan layanan bantuan hukum pada perkara ini.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {caseServices.map((s) => (
                    <div key={s.id} className="p-4 bg-white space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>{formatDateId(s.serviceDate)} · {s.assignedOfficer || '-'}</span>
                        <span className="font-semibold text-slate-900">{s.serviceStatus}</span>
                      </div>
                      <div className="text-sm font-medium text-slate-900">{s.serviceType}</div>
                      <div className="text-xs text-slate-600">
                        Penerima: {s.beneficiaryName} {s.serviceResult ? `· Hasil: ${s.serviceResult}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'photos' && (
            <DocumentationView
              cases={[caseItem]}
              caseFilter={caseItem}
              mode="embedded"
              driveToken={driveToken}
              uploaderName={uploaderName}
              canUpload={
                !caseItem.deleted &&
                !isLockedArchive &&
                (permissions.isAdmin || permissions.canEditIdentity || permissions.canInputOutcome)
              }
              canDelete={
                !caseItem.deleted &&
                !isLockedArchive &&
                (permissions.isAdmin || permissions.canDelete || permissions.canInputOutcome)
              }
              onConnectDrive={onConnectDrive}
              onDriveExpired={onDriveExpired}
              onAuditPhoto={onAuditPhoto}
            />
          )}
        </div>
      </div>
    </div>
  );
}
