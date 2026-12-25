import React, { useMemo } from 'react';
import { Calendar, FileCheck2, FolderKanban, Printer, ArrowRight } from 'lucide-react';
import {
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  HEARING_STATUS_LABELS,
  type DocumentChecklist,
  type Hearing,
  type InstitutionSettings,
  type LegalCase,
  type MasterDataItem,
} from '../types/ipp';
import { addDaysIso, computeChecklistStats, formatDateId, getCaseLawyers, todayIsoWib } from '../lib/caseUtils';
import { printSchedulePdf } from '../lib/pdfUtils';

interface DashboardViewProps {
  cases: LegalCase[];
  hearings: Hearing[];
  checklists: DocumentChecklist[];
  masterItems: MasterDataItem[];
  settings: InstitutionSettings | null;
  canInputOutcome: boolean;
  onOpenCase: (c: LegalCase) => void;
  onRecordOutcome: (c: LegalCase, h?: Hearing) => void;
  onNavigateTab: (tab: 'cases' | 'hearings' | 'reports') => void;
}

export function DashboardView({
  cases,
  hearings,
  checklists,
  masterItems,
  settings,
  canInputOutcome,
  onOpenCase,
  onRecordOutcome,
  onNavigateTab,
}: DashboardViewProps) {
  const today = todayIsoWib();
  const tomorrow = addDaysIso(today, 1);

  const activeCaseIds = useMemo(() => new Set(cases.map((c) => c.id)), [cases]);
  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);

  const upcomingReminders = useMemo(() => {
    return hearings
      .filter(
        (h) =>
          activeCaseIds.has(h.caseId) &&
          (h.hearingDate === today || h.hearingDate === tomorrow) &&
          h.hearingStatus !== 'DIBATALKAN'
      )
      .sort((a, b) => (a.hearingDate + (a.hearingTime || '')).localeCompare(b.hearingDate + (b.hearingTime || '')));
  }, [hearings, activeCaseIds, today, tomorrow]);

  const stats = useMemo(() => {
    const ongoing = cases.filter((c) => c.caseStatus === 'AKTIF' || c.caseStatus === 'MENUNGGU_TINDAK_LANJUT').length;
    const belumMinutasi = cases.filter((c) => c.minutasiStatus !== 'Sudah Minutasi').length;
    let totalDocs = 0;
    let doneDocs = 0;
    for (const c of cases) {
      const chks = checklists.filter((chk) => chk.caseId === c.id);
      const s = computeChecklistStats(c, chks, masterItems);
      totalDocs += s.total;
      doneDocs += s.completed;
    }
    const pct = totalDocs > 0 ? Math.round((doneDocs / totalDocs) * 100) : 0;
    return {
      totalActive: cases.length,
      ongoing,
      belumMinutasi,
      remindersCount: upcomingReminders.length,
      docCompletenessPct: pct,
    };
  }, [cases, checklists, masterItems, upcomingReminders.length]);

  const recentCases = useMemo(() => cases.slice(0, 8), [cases]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Perkara Aktif</span>
            <FolderKanban className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">{stats.totalActive}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {stats.ongoing} perkara sedang berjalan
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pengingat Sidang (H-0 / H-1)</span>
            <Calendar className="w-4 h-4 text-red-700" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">{stats.remindersCount}</div>
          <div className="text-xs text-slate-500">
            {formatDateId(today)} &amp; {formatDateId(tomorrow)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Belum Minutasi</span>
            <FileCheck2 className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">{stats.belumMinutasi}</div>
          <div className="text-xs text-slate-500 tabular-nums">
            {cases.length - stats.belumMinutasi} perkara sudah minutasi
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Kelengkapan Berkas</span>
            <FileCheck2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">{stats.docCompletenessPct}%</div>
          <div className="text-xs text-slate-500">Rata-rata checklist terverifikasi/diterima</div>
        </div>
      </div>

      {/* Hearing Reminders Today & Tomorrow */}
      <div className="bg-white border border-slate-200 rounded-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Jadwal Sidang Hari Ini &amp; Besok (WIB)
            </h2>
            <p className="text-xs text-slate-500">
              Pengingat otomatis H-0 dan H-1 untuk pendampingan persidangan PKBH FH UNSIKA
            </p>
          </div>
          <div className="flex items-center gap-2">
            {upcomingReminders.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  printSchedulePdf(
                    upcomingReminders,
                    cases,
                    `H-0 & H-1 (${formatDateId(today)} - ${formatDateId(tomorrow)})`,
                    settings
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-xs font-medium text-slate-700 rounded-lg hover:bg-slate-50"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigateTab('hearings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 px-2 py-1.5"
            >
              Semua Jadwal
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {upcomingReminders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Tidak ada jadwal sidang terjadwal untuk hari ini ({formatDateId(today)}) maupun besok ({formatDateId(tomorrow)}).
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {upcomingReminders.map((h) => {
              const parent = caseMap.get(h.caseId);
              const isToday = h.hearingDate === today;
              return (
                <div
                  key={h.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className={`font-semibold ${isToday ? 'text-red-700' : 'text-amber-700'}`}>
                        {isToday ? 'HARI INI' : 'BESOK'} · {formatDateId(h.hearingDate)} {h.hearingTime || ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-medium text-slate-900">{h.caseNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>{HEARING_STATUS_LABELS[h.hearingStatus] || h.hearingStatus}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {h.hearingAgenda} — {h.defendantsSummary || (parent?.defendants || []).join('; ')}
                    </div>
                    <div className="text-xs text-slate-500">
                      Hakim Ketua: {h.chiefJudge || parent?.chiefJudge || '-'} · Advokat:{' '}
                      {parent ? getCaseLawyers(parent).join(', ') || '-' : h.assignedOfficer || '-'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {parent && (
                      <button
                        type="button"
                        onClick={() => onOpenCase(parent)}
                        className="px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                      >
                        Detail Perkara
                      </button>
                    )}
                    {parent && canInputOutcome && (
                      <button
                        type="button"
                        onClick={() => onRecordOutcome(parent, h)}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                      >
                        Input Hasil Sidang
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recent Cases Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Pembaruan Perkara Terakhir</h2>
            <p className="text-xs text-slate-500">Tersinkronisasi langsung dengan aplikasi Android PKBH FH UNSIKA</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('cases')}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
          >
            Buka Database Perkara
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentCases.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada data perkara aktif yang dapat ditampilkan untuk akun Anda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Nomor Register</th>
                  <th className="py-3 px-4">Terdakwa / Penerima Bantuan</th>
                  <th className="py-3 px-4">Klasifikasi</th>
                  <th className="py-3 px-4">Tahap &amp; Status</th>
                  <th className="py-3 px-4">Sidang Berikutnya</th>
                  <th className="py-3 px-4 text-right">Berkas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {recentCases.map((c) => {
                  const chks = checklists.filter((chk) => chk.caseId === c.id);
                  const stat = computeChecklistStats(c, chks, masterItems);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onOpenCase(c)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {c.caseNumber}
                      </td>
                      <td className="py-3 px-4 text-slate-800 max-w-xs truncate">
                        {(c.defendants || []).join('; ')}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {c.classification || 'Belum diklasifikasi'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {CASE_STAGE_LABELS[c.caseStage] || c.caseStage} ·{' '}
                        <span className="font-medium">{CASE_STATUS_LABELS[c.caseStatus] || c.caseStatus}</span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                        {c.nextHearingDate ? `${formatDateId(c.nextHearingDate)} (${c.nextHearingAgenda || '-'})` : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {stat.completed}/{stat.total}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
