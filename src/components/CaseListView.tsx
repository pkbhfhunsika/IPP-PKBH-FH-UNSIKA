import React, { useMemo, useState } from 'react';
import { Download, Plus, Search, Upload } from 'lucide-react';
import {
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  type DocumentChecklist,
  type LegalCase,
  type MasterDataItem,
} from '../types/ipp';
import { computeChecklistStats, formatDateId, getCaseLawyers } from '../lib/caseUtils';

interface CaseListViewProps {
  activeCases: LegalCase[];
  deletedCases: LegalCase[];
  checklists: DocumentChecklist[];
  masterItems: MasterDataItem[];
  isAdmin: boolean;
  canCreate: boolean;
  canImport: boolean;
  canExport: boolean;
  onSelectCase: (c: LegalCase) => void;
  onNewCase: () => void;
  onOpenImport: () => void;
  onOpenExport: (filteredCases: LegalCase[]) => void;
}

export function CaseListView({
  activeCases,
  deletedCases,
  checklists,
  masterItems,
  isAdmin,
  canCreate,
  canImport,
  canExport,
  onSelectCase,
  onNewCase,
  onOpenImport,
  onOpenExport,
}: CaseListViewProps) {
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [minutasiFilter, setMinutasiFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  const years = useMemo(() => {
    const s = new Set<number>();
    activeCases.forEach((c) => s.add(c.caseYear));
    return Array.from(s).sort((a, b) => b - a);
  }, [activeCases]);

  const sourceList = viewMode === 'trash' && isAdmin ? deletedCases : activeCases;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sourceList.filter((c) => {
      if (statusFilter !== 'ALL' && c.caseStatus !== statusFilter) return false;
      if (minutasiFilter === 'SUDAH' && c.minutasiStatus !== 'Sudah Minutasi') return false;
      if (minutasiFilter === 'BELUM' && c.minutasiStatus === 'Sudah Minutasi') return false;
      if (yearFilter !== 'ALL' && String(c.caseYear) !== yearFilter) return false;
      if (!q) return true;
      const hay = [
        c.caseNumber,
        c.classification,
        ...(c.defendants || []),
        c.chiefJudge,
        c.clerk,
        ...(c.prosecutors || []),
        ...getCaseLawyers(c),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [sourceList, search, statusFilter, minutasiFilter, yearFilter]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {isAdmin && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('active')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === 'active' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Perkara Aktif ({activeCases.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('trash')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    viewMode === 'trash' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Terhapus ({deletedCases.length})
                </button>
              </div>
            )}
            {!isAdmin && (
              <h2 className="text-sm font-semibold text-slate-900">
                Database Perkara ({filtered.length})
              </h2>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canImport && (
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Excel
              </button>
            )}
            {canExport && (
              <button
                type="button"
                onClick={() => onOpenExport(filtered)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export Excel
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={onNewCase}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Perkara
              </button>
            )}
          </div>
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor perkara, terdakwa, hakim, advokat, JPU..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Status Perkara</option>
            <option value="AKTIF">Aktif</option>
            <option value="MENUNGGU_TINDAK_LANJUT">Menunggu Tindak Lanjut</option>
            <option value="SELESAI_PENDAMPINGAN">Selesai Pendampingan</option>
            <option value="DIARSIPKAN">Diarsipkan</option>
          </select>
          <select
            value={minutasiFilter}
            onChange={(e) => setMinutasiFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Minutasi</option>
            <option value="BELUM">Belum Minutasi</option>
            <option value="SUDAH">Sudah Minutasi</option>
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">Semua Tahun</option>
            {years.map((y) => (
              <option key={y} value={String(y)}>
                Tahun {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">Tidak ada perkara yang sesuai filter.</p>
            <p className="text-xs text-slate-500">Ubah kata kunci pencarian atau tambahkan perkara baru.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Nomor Register</th>
                    <th className="py-3 px-4">Terdakwa / Penerima Bantuan</th>
                    <th className="py-3 px-4">Majelis &amp; Advokat</th>
                    <th className="py-3 px-4">Status &amp; Minutasi</th>
                    <th className="py-3 px-4">Sidang Berikutnya</th>
                    <th className="py-3 px-4 text-right">Berkas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((c) => {
                    const chks = checklists.filter((chk) => chk.caseId === c.id);
                    const stat = computeChecklistStats(c, chks, masterItems);
                    const lawyers = getCaseLawyers(c);
                    return (
                      <tr
                        key={c.id}
                        onClick={() => onSelectCase(c)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 align-top">
                          <div className="font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {c.caseNumber}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {c.classification || 'Belum diklasifikasi'} · {c.caseYear}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top max-w-[230px]">
                          <div className="text-xs font-medium text-slate-900">
                            {(c.defendants || []).join('; ')}
                          </div>
                          {c.juvenileDefendant && (
                            <div className="text-[11px] text-amber-700 mt-0.5">Terdakwa Anak</div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-xs text-slate-600 max-w-[220px]">
                          <div className="truncate">Hakim: {c.chiefJudge || '-'}</div>
                          <div className="truncate">Advokat: {lawyers.join(', ') || '-'}</div>
                        </td>
                        <td className="py-3 px-4 align-top text-xs whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {CASE_STAGE_LABELS[c.caseStage]} · {CASE_STATUS_LABELS[c.caseStatus]}
                          </div>
                          <div
                            className={`mt-0.5 ${
                              c.minutasiStatus === 'Sudah Minutasi' ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {c.minutasiStatus || 'Belum Minutasi'}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {c.nextHearingDate ? (
                            <div>
                              <div className="font-medium text-slate-900">{formatDateId(c.nextHearingDate)}</div>
                              <div className="text-slate-500 truncate max-w-[170px]">{c.nextHearingAgenda || '-'}</div>
                            </div>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-mono text-xs text-slate-700 tabular-nums">
                          {stat.completed}/{stat.total}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-200">
              {filtered.map((c) => {
                const chks = checklists.filter((chk) => chk.caseId === c.id);
                const stat = computeChecklistStats(c, chks, masterItems);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCase(c)}
                    className="w-full text-left p-4 space-y-1.5 hover:bg-slate-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">{c.caseNumber}</span>
                      <span className="font-mono text-xs text-slate-500 tabular-nums">
                        Berkas {stat.completed}/{stat.total}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900">{(c.defendants || []).join('; ')}</div>
                    <div className="text-xs text-slate-500">
                      {c.classification || 'Belum diklasifikasi'} · {CASE_STATUS_LABELS[c.caseStatus]} ·{' '}
                      {c.minutasiStatus || 'Belum Minutasi'}
                    </div>
                    {c.nextHearingDate && (
                      <div className="text-xs text-red-700">
                        Sidang: {formatDateId(c.nextHearingDate)} · {c.nextHearingAgenda || '-'}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
