import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Plus, Upload, X } from 'lucide-react';
import type {
  CaseRegistryEntry,
  DocumentChecklist,
  LegalCase,
  MasterDataCategory,
  MasterDataItem,
  UserProfile,
} from '../types/ipp';
import {
  downloadImportReport,
  downloadImportTemplate,
  EXPORT_SCOPE_LABELS,
  exportCasesToExcel,
  filterCasesForExport,
  parseImportWorkbook,
  type ExportFormat,
  type ExportScope,
  type ParsedImportWorkbook,
  type UnmatchedMasterRef,
} from '../lib/excelUtils';
import { canManageMasterCategory } from '../lib/permissions';
import { currentYearWib, getCaseLawyers } from '../lib/caseUtils';

interface ExcelImportModalProps {
  existingCases: LegalCase[];
  existingRegistries: CaseRegistryEntry[];
  masterItems: MasterDataItem[];
  profile: UserProfile | null;
  email?: string | null;
  emailVerified?: boolean;
  onCreateMasterItem: (cat: MasterDataCategory, val: string) => Promise<unknown>;
  onImportRows: (
    rows: ParsedImportWorkbook['rows']
  ) => Promise<{
    importedCount: number;
    results: { rowNumber: number; caseNumber: string; defendants: string[]; result: string; note: string }[];
  }>;
  onClose: () => void;
}

export function ExcelImportModal({
  existingCases,
  existingRegistries,
  masterItems,
  profile,
  email,
  emailVerified,
  onCreateMasterItem,
  onImportRows,
  onClose,
}: ExcelImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedImportWorkbook | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [importSummary, setImportSummary] = useState<{
    importedCount: number;
    results: { rowNumber: number; caseNumber: string; defendants: string[]; result: string; note: string }[];
  } | null>(null);

  const handleFileChange = async (file: File | null) => {
    setError('');
    setImportSummary(null);
    setSelectedFile(file);
    if (!file) {
      setParsed(null);
      return;
    }
    setBusy(true);
    try {
      const res = await parseImportWorkbook(file, existingCases, existingRegistries, masterItems);
      setParsed(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file Excel.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMasterWithConfirm = async (ref: UnmatchedMasterRef) => {
    if (!canManageMasterCategory(profile, ref.category, email, emailVerified)) return;
    setBusy(true);
    setError('');
    try {
      await onCreateMasterItem(ref.category, ref.value);
      if (selectedFile) {
        // Re-validate immediately using updated masterItems after snapshot or optimistic local merge
        const optimisticMasters: MasterDataItem[] = [
          ...masterItems,
          {
            id: `temp_${Date.now()}`,
            category: ref.category,
            value: ref.value,
            requiredByDefault: false,
            active: true,
            organizationId: 'pkbh_fh_unsika',
            createdBy: profile?.userId || '',
          },
        ];
        const res = await parseImportWorkbook(selectedFile, existingCases, existingRegistries, optimisticMasters);
        setParsed(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah Master Data.');
    } finally {
      setBusy(false);
    }
  };

  const validRows = parsed?.rows.filter((r) => r.status === 'VALID') || [];
  const dupRows = parsed?.rows.filter((r) => r.status === 'DUPLICATE') || [];
  const errRows = parsed?.rows.filter((r) => r.status === 'ERROR') || [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
            <div>
              <h3 className="text-base font-semibold text-slate-900">Import Data Perkara dari Excel (.xlsx)</h3>
              <p className="text-xs text-slate-500">Template baku 6 kolom dengan validasi Master Data &amp; deduplikasi</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-600 space-y-1">
              <p className="font-semibold text-slate-900">1. Gunakan Template Resmi (6 Kolom)</p>
              <p>Multi-nama pada Terdakwa, Hakim Anggota, dan JPU dipisahkan dengan titik koma (;).</p>
            </div>
            <button
              type="button"
              onClick={downloadImportTemplate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Template Import (.xlsx)
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">2. Pilih File Workbook Excel (.xlsx)</label>
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-900 file:text-white hover:file:bg-slate-800"
            />
          </div>

          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">{error}</div>}

          {parsed && !parsed.headerValid && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 space-y-1">
              <div className="font-semibold">Struktur Header Tidak Sesuai</div>
              <div>{parsed.headerError}</div>
            </div>
          )}

          {parsed && parsed.headerValid && (
            <div className="space-y-4">
              {/* Unmatched Master Data warnings */}
              {parsed.unmatchedMasters.length > 0 && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2.5">
                  <div className="text-xs font-semibold text-amber-900">
                    Ditemukan {parsed.unmatchedMasters.length} nama Hakim/Panitera/JPU yang belum terdaftar di Master Data aktif:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {parsed.unmatchedMasters.map((u) => {
                      const permitted = canManageMasterCategory(profile, u.category, email, emailVerified);
                      return (
                        <div
                          key={`${u.category}:${u.value}`}
                          className="inline-flex items-center gap-2 px-2.5 py-1 bg-white border border-amber-300 rounded-lg text-xs"
                        >
                          <span className="font-medium text-slate-800">
                            [{u.category}] {u.value}
                          </span>
                          {permitted ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleAddMasterWithConfirm(u)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-900 text-white rounded text-[11px] hover:bg-slate-800"
                            >
                              <Plus className="w-3 h-3" />
                              Tambah ke Master Data
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">Minta Admin menambahkannya</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Summary strip */}
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <div className="text-emerald-800 font-semibold tabular-nums">{validRows.length} Baris Siap Import</div>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <div className="text-amber-800 font-semibold tabular-nums">{dupRows.length} Duplikat (Dilewati)</div>
                </div>
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <div className="text-red-800 font-semibold tabular-nums">{errRows.length} Gagal Validasi</div>
                </div>
              </div>

              {/* Preview table */}
              <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Nomor Register</th>
                      <th className="py-2 px-3">Terdakwa</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsed.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-2 px-3 font-mono">{r.rowNumber}</td>
                        <td className="py-2 px-3 font-mono font-medium">{r.caseNumber || '-'}</td>
                        <td className="py-2 px-3">{r.defendants.join('; ') || '-'}</td>
                        <td className="py-2 px-3 font-semibold">
                          {r.status === 'VALID' ? (
                            <span className="text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> VALID
                            </span>
                          ) : r.status === 'DUPLICATE' ? (
                            <span className="text-amber-700">DUPLIKAT</span>
                          ) : (
                            <span className="text-red-700 inline-flex items-center gap-1">
                              <AlertCircle className="w-3.5 h-3.5" /> ERROR
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{r.errors.join('; ') || 'Siap diimpor'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {importSummary && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-emerald-900 font-medium">
                    Import selesai: {importSummary.importedCount} perkara baru berhasil disimpan dan disinkronkan.
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadImportReport(importSummary.results)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-800 text-white rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Laporan Import (.xlsx)
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  disabled={busy || validRows.length === 0}
                  onClick={async () => {
                    setBusy(true);
                    setError('');
                    try {
                      const summary = await onImportRows(parsed.rows);
                      setImportSummary(summary);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Gagal menjalankan import.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {busy ? 'Mengimpor...' : `Konfirmasi & Import (${validRows.length} Perkara)`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface ExcelExportModalProps {
  activeCases: LegalCase[];
  currentFilteredCases: LegalCase[];
  checklists: DocumentChecklist[];
  masterItems: MasterDataItem[];
  onLogExport: (count: number, scope: string, format: string) => Promise<void>;
  onClose: () => void;
}

export function ExcelExportModal({
  activeCases,
  currentFilteredCases,
  checklists,
  masterItems,
  onLogExport,
  onClose,
}: ExcelExportModalProps) {
  const [scope, setScope] = useState<ExportScope>('ALL_ACTIVE');
  const [format, setFormat] = useState<ExportFormat>('LENGKAP_22');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedLawyer, setSelectedLawyer] = useState('');
  const [selectedYear, setSelectedYear] = useState(currentYearWib());
  const [busy, setBusy] = useState(false);

  const classifications = useMemo(
    () => Array.from(new Set(activeCases.map((c) => c.classification || 'Belum diklasifikasi'))),
    [activeCases]
  );
  const lawyers = useMemo(
    () => Array.from(new Set(activeCases.flatMap((c) => getCaseLawyers(c)))),
    [activeCases]
  );
  const years = useMemo(
    () => Array.from(new Set(activeCases.map((c) => c.caseYear))).sort((a, b) => b - a),
    [activeCases]
  );

  const previewCases = useMemo(
    () =>
      filterCasesForExport(activeCases, scope, {
        classification: selectedClass === 'Belum diklasifikasi' ? '' : selectedClass,
        lawyer: selectedLawyer,
        year: selectedYear,
        currentFilteredCases,
      }),
    [activeCases, scope, selectedClass, selectedLawyer, selectedYear, currentFilteredCases]
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-slate-800" />
            <h3 className="text-base font-semibold text-slate-900">Export Data Perkara (.xlsx)</h3>
          </div>
          <button type="button" onClick={onClose} className="p-2 text-slate-500 hover:text-slate-900 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">1. Cakupan Data (9 Pilihan)</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as ExportScope)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {EXPORT_SCOPE_LABELS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {scope === 'BY_CLASSIFICATION' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Klasifikasi</label>
              <select
                value={selectedClass || classifications[0] || ''}
                onChange={(e) => setSelectedClass(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {classifications.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>
            </div>
          )}

          {scope === 'BY_LAWYER' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Advokat PKBH</label>
              <select
                value={selectedLawyer || lawyers[0] || ''}
                onChange={(e) => setSelectedLawyer(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {lawyers.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          )}

          {scope === 'BY_YEAR' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Tahun Perkara</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {years.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">2. Format Workbook Excel</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormat('LENGKAP_22')}
                className={`p-3 text-left border rounded-lg text-xs ${
                  format === 'LENGKAP_22' ? 'border-slate-900 bg-slate-50 font-semibold' : 'border-slate-200'
                }`}
              >
                <div>Format Lengkap (22 Kolom)</div>
                <div className="text-[11px] font-normal text-slate-500 mt-0.5">Rekapitulasi &amp; laporan lengkap</div>
              </button>
              <button
                type="button"
                onClick={() => setFormat('TEMPLATE_6')}
                className={`p-3 text-left border rounded-lg text-xs ${
                  format === 'TEMPLATE_6' ? 'border-slate-900 bg-slate-50 font-semibold' : 'border-slate-200'
                }`}
              >
                <div>Format Template Import (6 Kolom)</div>
                <div className="text-[11px] font-normal text-slate-500 mt-0.5">Siap untuk impor ulang / migrasi</div>
              </button>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            Jumlah perkara yang akan diekspor: <span className="font-semibold text-slate-900 tabular-nums">{previewCases.length}</span> (perkara terhapus dikecualikan otomatis).
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs border border-slate-300 rounded-lg">
              Batal
            </button>
            <button
              type="button"
              disabled={busy || previewCases.length === 0}
              onClick={async () => {
                setBusy(true);
                try {
                  const count = exportCasesToExcel(previewCases, checklists, masterItems, format);
                  await onLogExport(count, scope, format);
                  onClose();
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Excel (.xlsx)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
