import React, { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import {
  HEARING_STATUS_LABELS,
  type Hearing,
  type InstitutionSettings,
  type LegalCase,
} from '../types/ipp';
import { addDaysIso, formatDateId, todayIsoWib } from '../lib/caseUtils';
import { printSchedulePdf } from '../lib/pdfUtils';

interface HearingsViewProps {
  cases: LegalCase[];
  hearings: Hearing[];
  settings: InstitutionSettings | null;
  canInputOutcome: boolean;
  onSelectCase: (c: LegalCase) => void;
  onRecordOutcome: (c: LegalCase, h: Hearing) => void;
}

export function HearingsView({
  cases,
  hearings,
  settings,
  canInputOutcome,
  onSelectCase,
  onRecordOutcome,
}: HearingsViewProps) {
  const today = todayIsoWib();
  const tomorrow = addDaysIso(today, 1);
  const weekEnd = addDaysIso(today, 7);

  const [period, setPeriod] = useState<'upcoming' | 'today' | 'week' | 'all' | 'range'>('upcoming');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(weekEnd);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);

  const filtered = useMemo(() => {
    return hearings
      .filter((h) => {
        if (!caseMap.has(h.caseId)) return false;
        if (statusFilter !== 'ALL' && h.hearingStatus !== statusFilter) return false;
        if (period === 'today') return h.hearingDate === today || h.hearingDate === tomorrow;
        if (period === 'week') return h.hearingDate >= today && h.hearingDate <= weekEnd;
        if (period === 'upcoming') return h.hearingDate >= today && h.hearingStatus === 'TERJADWAL';
        if (period === 'range') {
          return (!fromDate || h.hearingDate >= fromDate) && (!toDate || h.hearingDate <= toDate);
        }
        return true;
      })
      .sort((a, b) => (a.hearingDate + (a.hearingTime || '')).localeCompare(b.hearingDate + (b.hearingTime || '')));
  }, [hearings, caseMap, statusFilter, period, today, tomorrow, weekEnd, fromDate, toDate]);

  const periodLabel =
    period === 'today'
      ? `Hari Ini & Besok (${formatDateId(today)} - ${formatDateId(tomorrow)})`
      : period === 'week'
        ? `7 Hari ke Depan (${formatDateId(today)} - ${formatDateId(weekEnd)})`
        : period === 'upcoming'
          ? `Sidang Terjadwal Mulai ${formatDateId(today)}`
          : period === 'range'
            ? `${formatDateId(fromDate)} s.d. ${formatDateId(toDate)}`
            : 'Seluruh Riwayat & Jadwal Sidang';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'upcoming', label: 'Terjadwal' },
              { id: 'today', label: 'H-0 & H-1' },
              { id: 'week', label: '7 Hari' },
              { id: 'range', label: 'Rentang Tanggal' },
              { id: 'all', label: 'Semua Riwayat' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id as typeof period)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  period === p.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => printSchedulePdf(filtered, cases, periodLabel, settings)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak PDF Jadwal Sidang ({filtered.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {period === 'range' && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <span className="text-xs text-slate-500">s.d.</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Status Sidang</option>
            {(Object.keys(HEARING_STATUS_LABELS) as Array<keyof typeof HEARING_STATUS_LABELS>).map((k) => (
              <option key={k} value={k}>
                {HEARING_STATUS_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Tidak ada jadwal persidangan pada filter periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Tanggal / Jam</th>
                  <th className="py-3 px-4">Nomor Perkara</th>
                  <th className="py-3 px-4">Terdakwa</th>
                  <th className="py-3 px-4">Agenda &amp; Hasil</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((h) => {
                  const parent = caseMap.get(h.caseId);
                  return (
                    <tr key={h.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900">{formatDateId(h.hearingDate)}</div>
                        <div className="text-slate-500">{h.hearingTime || '-'}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                        {h.caseNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 max-w-[200px] truncate">
                        {h.defendantsSummary || (parent?.defendants || []).join('; ') || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs max-w-[260px]">
                        <div className="font-medium text-slate-900">{h.hearingAgenda}</div>
                        {h.hearingResult && <div className="text-slate-500 truncate">{h.hearingResult}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {HEARING_STATUS_LABELS[h.hearingStatus] || h.hearingStatus}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                        {parent && (
                          <button
                            type="button"
                            onClick={() => onSelectCase(parent)}
                            className="px-2.5 py-1 text-xs border border-slate-300 text-slate-700 rounded-md hover:bg-white"
                          >
                            Perkara
                          </button>
                        )}
                        {parent && canInputOutcome && (
                          <button
                            type="button"
                            onClick={() => onRecordOutcome(parent, h)}
                            className="px-2.5 py-1 text-xs bg-slate-900 text-white rounded-md hover:bg-slate-800"
                          >
                            Hasil
                          </button>
                        )}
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
