import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import type {
  DocumentChecklist,
  Hearing,
  InstitutionSettings,
  LegalAidService,
  LegalCase,
  MasterDataItem,
} from '../types/ipp';
import { currentYearWib } from '../lib/caseUtils';
import { buildReportTable, TWELVE_REPORTS } from '../lib/reportsEngine';
import { exportReportToCsv, exportReportToExcel } from '../lib/excelUtils';
import {
  printGenericReportPdf,
  printMonthlyCaseReportPdf,
  printMonthlyMinutasiReportPdf,
  printSchedulePdf,
} from '../lib/pdfUtils';

interface ReportsViewProps {
  cases: LegalCase[];
  hearings: Hearing[];
  checklists: DocumentChecklist[];
  services: LegalAidService[];
  masterItems: MasterDataItem[];
  settings: InstitutionSettings | null;
}

const MONTHS = [
  { value: 'ALL', label: 'Semua Bulan' },
  { value: '01', label: 'Januari' },
  { value: '02', label: 'Februari' },
  { value: '03', label: 'Maret' },
  { value: '04', label: 'April' },
  { value: '05', label: 'Mei' },
  { value: '06', label: 'Juni' },
  { value: '07', label: 'Juli' },
  { value: '08', label: 'Agustus' },
  { value: '09', label: 'September' },
  { value: '10', label: 'Oktober' },
  { value: '11', label: 'November' },
  { value: '12', label: 'Desember' },
];

export function ReportsView({
  cases,
  hearings,
  checklists,
  services,
  masterItems,
  settings,
}: ReportsViewProps) {
  const [selectedReportId, setSelectedReportId] = useState(TWELVE_REPORTS[0].id);
  const [month, setMonth] = useState('ALL');
  const [year, setYear] = useState<number | 'ALL'>(currentYearWib());

  const availableYears = useMemo(() => {
    const s = new Set<number>([currentYearWib()]);
    cases.forEach((c) => s.add(c.caseYear));
    return Array.from(s).sort((a, b) => b - a);
  }, [cases]);

  const activeDef = TWELVE_REPORTS.find((r) => r.id === selectedReportId) || TWELVE_REPORTS[0];

  const computed = useMemo(
    () =>
      buildReportTable(selectedReportId, {
        cases,
        hearings,
        checklists,
        services,
        masterItems,
        month,
        year,
      }),
    [selectedReportId, cases, hearings, checklists, services, masterItems, month, year]
  );

  const periodLabel = `${MONTHS.find((m) => m.value === month)?.label || 'Semua Bulan'} ${year === 'ALL' ? 'Semua Tahun' : year}`;

  const handlePrintPdf = () => {
    if (selectedReportId === 'monthly_cases') {
      const filtered = cases.filter((c) => {
        if (year !== 'ALL' && c.caseYear !== year) return false;
        if (month === 'ALL') return true;
        const prefix = year === 'ALL' ? `-${month}-` : `${year}-${month}`;
        return [c.firstHearingDate, c.lastHearingDate, c.nextHearingDate, c.minutasiDate, c.appointmentDate].some(
          (d) => d && d.includes(prefix)
        );
      });
      printMonthlyCaseReportPdf(filtered, periodLabel, settings);
      return;
    }
    if (selectedReportId === 'monthly_minutasi') {
      const filtered = cases.filter((c) => (year === 'ALL' ? true : c.caseYear === year));
      printMonthlyMinutasiReportPdf(filtered, periodLabel, settings);
      return;
    }
    if (selectedReportId === 'hearing_schedule') {
      const activeIds = new Set(cases.map((c) => c.id));
      const filteredH = hearings.filter((h) => {
        if (!activeIds.has(h.caseId)) return false;
        if (year !== 'ALL' && !h.hearingDate?.startsWith(String(year))) return false;
        if (month !== 'ALL' && h.hearingDate?.slice(5, 7) !== month) return false;
        return true;
      });
      printSchedulePdf(filteredH, cases, periodLabel, settings);
      return;
    }
    printGenericReportPdf(
      activeDef.title,
      computed.subtitle,
      computed.headers,
      computed.rows,
      activeDef.filePrefix,
      settings
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left column: 12 Official Reports Directory */}
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden h-fit">
        <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50">
          <h2 className="text-sm font-semibold text-slate-900">12 Jenis Laporan Resmi PKBH</h2>
          <p className="text-xs text-slate-500">Siap cetak PDF berkop &amp; ekspor Excel/CSV</p>
        </div>
        <div className="divide-y divide-slate-100">
          {TWELVE_REPORTS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedReportId(r.id)}
              className={`w-full text-left px-4 py-3 transition-colors ${
                selectedReportId === r.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-800'
              }`}
            >
              <div className="text-xs font-semibold">
                {String(r.number).padStart(2, '0')}. {r.title}
              </div>
              <div
                className={`text-[11px] mt-0.5 line-clamp-2 ${
                  selectedReportId === r.id ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {r.description}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right column: Filter, Print/Export Actions & Preview Table */}
      <div className="lg:col-span-8 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">{activeDef.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{computed.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak PDF Resmi
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportToExcel(
                    `${activeDef.title} (${periodLabel})`,
                    computed.headers,
                    computed.rows,
                    activeDef.filePrefix
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() =>
                  exportReportToCsv(computed.headers, computed.rows, activeDef.filePrefix)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
              >
                <FileText className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          </div>

          {/* Period Selectors */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Bulan</label>
              <select
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Tahun</label>
              <select
                value={String(year)}
                onChange={(e) => setYear(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Tahun</option>
                {availableYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Report Table Preview */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {computed.rows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Tidak ada data yang cocok untuk periode {periodLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    {computed.headers.map((h) => (
                      <th key={h} className="py-3 px-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {computed.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2.5 px-3 text-slate-800 tabular-nums">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
