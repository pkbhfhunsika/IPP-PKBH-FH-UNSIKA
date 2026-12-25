import * as XLSX from 'xlsx';
import {
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  ASSISTANCE_STATUS_LABELS,
  LOCKED_COURT_NAME,
  type CaseRegistryEntry,
  type DocumentChecklist,
  type LegalCase,
  type MasterDataCategory,
  type MasterDataItem,
} from '../types/ipp';
import {
  buildCaseRegistryId,
  computeChecklistStats,
  currentYearWib,
  getCaseLawyers,
  getCaseParalegals,
  isDuplicateCase,
  normalizeCaseNumber,
  normalizeDefendantsKey,
  todayIsoWib,
} from './caseUtils';

export const IMPORT_TEMPLATE_HEADERS = [
  'Nomor Register Perkara',
  'Nama Terdakwa / Penerima Bantuan',
  'Hakim Ketua',
  'Panitera Pengganti',
  'Hakim Anggota',
  'Jaksa Penuntut Umum',
] as const;

export const FULL_EXPORT_HEADERS = [
  'No',
  'Nomor Register Perkara',
  'Pengadilan',
  'Tahun Perkara',
  'Klasifikasi Perkara',
  'Nama Terdakwa / Penerima Bantuan',
  'Kontak Keluarga',
  'Hakim Ketua',
  'Hakim Anggota',
  'Panitera Pengganti',
  'Jaksa Penuntut Umum',
  'Advokat PKBH',
  'Paralegal',
  'Tahap Perkara',
  'Status Perkara',
  'Status Pendampingan',
  'Status Minutasi',
  'Tanggal Minutasi',
  'Status Upaya Hukum',
  'Jadwal Sidang Berikutnya',
  'Jam & Agenda Sidang Berikutnya',
  'Kelengkapan Dokumen',
] as const;

export type ExportScope =
  | 'ALL_ACTIVE'
  | 'ONGOING'
  | 'MINUTASI_DONE'
  | 'MINUTASI_PENDING'
  | 'BY_CLASSIFICATION'
  | 'BY_LAWYER'
  | 'BY_YEAR'
  | 'CURRENT_SEARCH'
  | 'IMPORT_PREP';

export type ExportFormat = 'LENGKAP_22' | 'TEMPLATE_6';

export const EXPORT_SCOPE_LABELS: { value: ExportScope; label: string }[] = [
  { value: 'ALL_ACTIVE', label: '1. Semua Perkara Aktif (Non-Terhapus)' },
  { value: 'ONGOING', label: '2. Perkara Sedang Berjalan' },
  { value: 'MINUTASI_DONE', label: '3. Perkara Sudah Minutasi' },
  { value: 'MINUTASI_PENDING', label: '4. Perkara Belum Minutasi' },
  { value: 'BY_CLASSIFICATION', label: '5. Filter Berdasarkan Klasifikasi' },
  { value: 'BY_LAWYER', label: '6. Filter Berdasarkan Advokat PKBH' },
  { value: 'BY_YEAR', label: '7. Filter Berdasarkan Tahun Perkara' },
  { value: 'CURRENT_SEARCH', label: '8. Sesuai Hasil Pencarian / Filter Saat Ini' },
  { value: 'IMPORT_PREP', label: '9. Data Perkara untuk Persiapan Import' },
];

export interface UnmatchedMasterRef {
  category: 'JUDGE' | 'CLERK' | 'PROSECUTOR';
  value: string;
}

export interface ParsedImportRow {
  rowNumber: number;
  caseNumber: string;
  normalizedCaseNumber: string;
  caseYear: number;
  defendants: string[];
  chiefJudge: string;
  clerk: string;
  memberJudges: string[];
  prosecutors: string[];
  status: 'VALID' | 'DUPLICATE' | 'ERROR';
  errors: string[];
  unmatchedMasters: UnmatchedMasterRef[];
}

export interface ParsedImportWorkbook {
  headerValid: boolean;
  headerError?: string;
  rows: ParsedImportRow[];
  unmatchedMasters: UnmatchedMasterRef[];
}

function splitSemicolon(raw: string): string[] {
  return raw
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

function extractCaseYear(caseNumber: string): number {
  const match = caseNumber.match(/\b(19\d{2}|20\d{2})\b/);
  if (match) {
    const yr = Number(match[1]);
    if (yr >= 1990 && yr <= 2100) return yr;
  }
  return currentYearWib();
}

export function downloadImportTemplate(): void {
  const wb = XLSX.utils.book_new();

  // Sheet 1: DATA PERKARA (header row only, zero dummy rows, Column A formatted as Text '@')
  const wsData = XLSX.utils.aoa_to_sheet([[...IMPORT_TEMPLATE_HEADERS]]);
  wsData['!cols'] = [
    { wch: 30 },
    { wch: 38 },
    { wch: 28 },
    { wch: 28 },
    { wch: 36 },
    { wch: 36 },
  ];
  if (wsData['A1']) {
    wsData['A1'].z = '@';
  }
  // Pre-format A2:A200 as Text '@' so Excel does not coerce case numbers to dates
  for (let r = 2; r <= 200; r += 1) {
    const ref = `A${r}`;
    wsData[ref] = { t: 's', v: '', z: '@' };
  }
  wsData['!ref'] = 'A1:F1';
  XLSX.utils.book_append_sheet(wb, wsData, 'DATA PERKARA');

  // Sheet 2: PETUNJUK PENGISIAN
  const guideRows = [
    ['PETUNJUK PENGISIAN TEMPLATE IMPORT PERKARA — IPP PKBH FH UNSIKA'],
    [''],
    ['1. Struktur Kolom Wajib (Jangan mengubah urutan atau nama header pada baris 1 sheet DATA PERKARA):'],
    ['   - Kolom A: Nomor Register Perkara (Wajib, format Teks, misal: 101/Pid.B/2026/PN Kwg)'],
    ['   - Kolom B: Nama Terdakwa / Penerima Bantuan (Wajib. Jika lebih dari 1, pisahkan dengan titik koma ;)'],
    ['   - Kolom C: Hakim Ketua (Harus sesuai Master Data Hakim aktif)'],
    ['   - Kolom D: Panitera Pengganti (Harus sesuai Master Data Panitera aktif)'],
    ['   - Kolom E: Hakim Anggota (Opsional/multi-nama, pisahkan dengan titik koma ;)'],
    ['   - Kolom F: Jaksa Penuntut Umum (Opsional/multi-nama, pisahkan dengan titik koma ;)'],
    [''],
    ['2. Aturan Pemisah Multi-Nama:'],
    ['   - WAJIB menggunakan tanda titik koma (;) agar koma pada gelar akademik/profesi (mis. S.H., M.H.) tidak terpecah.'],
    [''],
    ['3. Aturan Keamanan & Validasi:'],
    ['   - Dilarang mengisi sel dengan rumus/formula Excel (=...).'],
    ['   - Pengadilan otomatis dikunci ke: Pengadilan Negeri Karawang.'],
    ['   - Duplikasi dicek berdasarkan kombinasi Nomor Register Perkara ternormalisasi + himpunan Nama Terdakwa.'],
    ['   - Perkara hasil import masuk sebagai perkara aktif (Belum Minutasi, Belum Diklasifikasi, 0 jadwal sidang).'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(guideRows);
  wsGuide['!cols'] = [{ wch: 105 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'PETUNJUK PENGISIAN');

  XLSX.writeFile(wb, 'TEMPLATE_IMPORT_PERKARA_IPP_PKBH_UNSIKA.xlsx');
}

export async function parseImportWorkbook(
  file: File,
  existingCases: LegalCase[],
  existingRegistries: CaseRegistryEntry[],
  masterItems: MasterDataItem[]
): Promise<ParsedImportWorkbook> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellFormula: true, cellText: true });

  const sheetName =
    wb.SheetNames.find((n) => n.trim().toUpperCase() === 'DATA PERKARA') || wb.SheetNames[0];
  if (!sheetName) {
    return {
      headerValid: false,
      headerError: 'Workbook Excel tidak memiliki worksheet.',
      rows: [],
      unmatchedMasters: [],
    };
  }

  const ws = wb.Sheets[sheetName];
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:F1');

  const readCell = (r: number, c: number): { text: string; hasFormula: boolean } => {
    const addr = XLSX.utils.encode_cell({ r, c });
    const cell = ws[addr];
    if (!cell) return { text: '', hasFormula: false };
    const hasFormula = Boolean(cell.f) || (typeof cell.v === 'string' && cell.v.trim().startsWith('='));
    const text = cell.w !== undefined ? String(cell.w).trim() : cell.v !== undefined ? String(cell.v).trim() : '';
    return { text, hasFormula };
  };

  // Validate header row strictly
  const headers = IMPORT_TEMPLATE_HEADERS.map((_, c) => readCell(range.s.r, c).text);
  const headerMismatch = IMPORT_TEMPLATE_HEADERS.some(
    (expected, idx) => headers[idx]?.toLowerCase() !== expected.toLowerCase()
  );
  if (headerMismatch) {
    return {
      headerValid: false,
      headerError: `Header kolom wajib berurutan: ${IMPORT_TEMPLATE_HEADERS.join(' | ')}. Ditemukan: ${headers.join(' | ')}`,
      rows: [],
      unmatchedMasters: [],
    };
  }

  // Build active master lookup sets (case-insensitive trimmed)
  const buildMasterMap = (cat: MasterDataCategory) => {
    const map = new Map<string, string>();
    for (const item of masterItems) {
      if (item.category === cat && item.active !== false) {
        map.set(item.value.trim().toLowerCase(), item.value.trim());
      }
    }
    return map;
  };
  const judgeMap = buildMasterMap('JUDGE');
  const clerkMap = buildMasterMap('CLERK');
  const prosecutorMap = buildMasterMap('PROSECUTOR');

  const seenInFile = new Set<string>();
  const unmatchedMap = new Map<string, UnmatchedMasterRef>();
  const rows: ParsedImportRow[] = [];

  for (let r = range.s.r + 1; r <= range.e.r; r += 1) {
    const cells = [0, 1, 2, 3, 4, 5].map((c) => readCell(r, c));
    if (cells.every((cell) => !cell.text && !cell.hasFormula)) {
      continue; // skip empty trailing rows
    }

    const errors: string[] = [];
    const rowUnmatched: UnmatchedMasterRef[] = [];

    if (cells.some((c) => c.hasFormula)) {
      errors.push('Sel mengandung formula (=) yang dilarang.');
    }

    const caseNumber = cells[0].text;
    const defendants = splitSemicolon(cells[1].text);
    const chiefJudgeRaw = cells[2].text;
    const clerkRaw = cells[3].text;
    const memberJudgesRaw = splitSemicolon(cells[4].text);
    const prosecutorsRaw = splitSemicolon(cells[5].text);

    if (!caseNumber) errors.push('Nomor Register Perkara kosong.');
    if (defendants.length === 0) errors.push('Nama Terdakwa / Penerima Bantuan wajib diisi.');

    const matchMaster = (
      raw: string,
      map: Map<string, string>,
      cat: 'JUDGE' | 'CLERK' | 'PROSECUTOR'
    ): string => {
      if (!raw) return '';
      const canonical = map.get(raw.toLowerCase());
      if (canonical) return canonical;
      const ref: UnmatchedMasterRef = { category: cat, value: raw };
      rowUnmatched.push(ref);
      unmatchedMap.set(`${cat}::${raw.toLowerCase()}`, ref);
      return raw;
    };

    const chiefJudge = chiefJudgeRaw ? matchMaster(chiefJudgeRaw, judgeMap, 'JUDGE') : '';
    const clerk = clerkRaw ? matchMaster(clerkRaw, clerkMap, 'CLERK') : '';
    const memberJudges = memberJudgesRaw.map((j) => matchMaster(j, judgeMap, 'JUDGE'));
    const prosecutors = prosecutorsRaw.map((p) => matchMaster(p, prosecutorMap, 'PROSECUTOR'));

    if (rowUnmatched.length > 0) {
      errors.push(
        `Nilai belum ada di Master Data aktif: ${rowUnmatched.map((u) => u.value).join(', ')}`
      );
    }

    const normCase = normalizeCaseNumber(caseNumber);
    const fileKey = `${normCase}::${normalizeDefendantsKey(defendants)}`;
    const isFileDup = Boolean(normCase && defendants.length > 0 && seenInFile.has(fileKey));
    if (normCase && defendants.length > 0) {
      seenInFile.add(fileKey);
    }

    const isDbDup =
      Boolean(normCase && defendants.length > 0) &&
      isDuplicateCase(caseNumber, defendants, existingCases, existingRegistries);

    let status: 'VALID' | 'DUPLICATE' | 'ERROR' = 'VALID';
    if (isFileDup || isDbDup) {
      status = 'DUPLICATE';
      errors.push(
        isDbDup
          ? 'Duplikat dengan perkara/registry di database (termasuk perkara terhapus).'
          : 'Duplikat dengan baris lain dalam file Excel ini.'
      );
    } else if (errors.length > 0) {
      status = 'ERROR';
    }

    rows.push({
      rowNumber: r + 1,
      caseNumber,
      normalizedCaseNumber: normCase,
      caseYear: extractCaseYear(caseNumber),
      defendants,
      chiefJudge,
      clerk,
      memberJudges,
      prosecutors,
      status,
      errors,
      unmatchedMasters: rowUnmatched,
    });
  }

  return {
    headerValid: true,
    rows,
    unmatchedMasters: Array.from(unmatchedMap.values()),
  };
}

export function downloadImportReport(
  importedRows: { rowNumber: number; caseNumber: string; defendants: string[]; result: string; note: string }[]
): void {
  const wb = XLSX.utils.book_new();
  const data = [
    ['No Baris', 'Nomor Register Perkara', 'Terdakwa / Penerima Bantuan', 'Hasil', 'Keterangan'],
    ...importedRows.map((r) => [
      r.rowNumber,
      r.caseNumber,
      r.defendants.join('; '),
      r.result,
      r.note,
    ]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 10 }, { wch: 28 }, { wch: 34 }, { wch: 16 }, { wch: 50 }];
  XLSX.utils.book_append_sheet(wb, ws, 'LAPORAN IMPORT');
  XLSX.writeFile(wb, `LAPORAN_IMPORT_PERKARA_IPP_PKBH_UNSIKA_${todayIsoWib()}.xlsx`);
}

export function filterCasesForExport(
  cases: LegalCase[],
  scope: ExportScope,
  options: {
    classification?: string;
    lawyer?: string;
    year?: number;
    currentFilteredCases?: LegalCase[];
  }
): LegalCase[] {
  const activeOnly = cases.filter((c) => c.deleted !== true);
  switch (scope) {
    case 'ALL_ACTIVE':
    case 'IMPORT_PREP':
      return activeOnly;
    case 'ONGOING':
      return activeOnly.filter((c) => c.caseStatus === 'AKTIF' || c.caseStatus === 'MENUNGGU_TINDAK_LANJUT');
    case 'MINUTASI_DONE':
      return activeOnly.filter((c) => c.minutasiStatus === 'Sudah Minutasi');
    case 'MINUTASI_PENDING':
      return activeOnly.filter((c) => c.minutasiStatus !== 'Sudah Minutasi');
    case 'BY_CLASSIFICATION':
      return activeOnly.filter((c) => (c.classification || '') === (options.classification || ''));
    case 'BY_LAWYER':
      return activeOnly.filter((c) =>
        getCaseLawyers(c).some((l) => l.toLowerCase() === (options.lawyer || '').toLowerCase())
      );
    case 'BY_YEAR':
      return activeOnly.filter((c) => c.caseYear === options.year);
    case 'CURRENT_SEARCH':
      return (options.currentFilteredCases || activeOnly).filter((c) => c.deleted !== true);
    default:
      return activeOnly;
  }
}

export function exportCasesToExcel(
  cases: LegalCase[],
  checklists: DocumentChecklist[],
  masterItems: MasterDataItem[],
  format: ExportFormat
): number {
  const activeCases = cases.filter((c) => c.deleted !== true);
  const wb = XLSX.utils.book_new();

  if (format === 'TEMPLATE_6') {
    const aoa = [
      [...IMPORT_TEMPLATE_HEADERS],
      ...activeCases.map((c) => [
        c.caseNumber,
        (c.defendants || []).join('; '),
        c.chiefJudge || '',
        c.clerk || '',
        (c.memberJudges || []).join('; '),
        (c.prosecutors || []).join('; '),
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 28 }, { wch: 36 }, { wch: 28 }, { wch: 26 }, { wch: 32 }, { wch: 32 }];
    XLSX.utils.book_append_sheet(wb, ws, 'DATA PERKARA');
  } else {
    const aoa = [
      [...FULL_EXPORT_HEADERS],
      ...activeCases.map((c, idx) => {
        const caseChks = checklists.filter((chk) => chk.caseId === c.id);
        const stats = computeChecklistStats(c, caseChks, masterItems);
        const nextHearingDetail = c.nextHearingDate
          ? `${c.nextHearingTime || '-'} · ${c.nextHearingAgenda || '-'}`
          : '-';
        return [
          idx + 1,
          c.caseNumber,
          c.court || LOCKED_COURT_NAME,
          c.caseYear,
          c.classification || 'Belum diklasifikasi',
          (c.defendants || []).join('; '),
          c.familyContact || '-',
          c.chiefJudge || '-',
          (c.memberJudges || []).join('; ') || '-',
          c.clerk || '-',
          (c.prosecutors || []).join('; ') || '-',
          getCaseLawyers(c).join('; ') || '-',
          getCaseParalegals(c).join('; ') || '-',
          CASE_STAGE_LABELS[c.caseStage] || c.caseStage,
          CASE_STATUS_LABELS[c.caseStatus] || c.caseStatus,
          ASSISTANCE_STATUS_LABELS[c.assistanceStatus] || c.assistanceStatus,
          c.minutasiStatus || 'Belum Minutasi',
          c.minutasiDate || '-',
          c.legalRemedyStatus || 'Belum Ada Upaya Hukum',
          c.nextHearingDate || '-',
          nextHearingDetail,
          `${stats.completed}/${stats.total}`,
        ];
      }),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 6 },
      { wch: 26 },
      { wch: 26 },
      { wch: 12 },
      { wch: 22 },
      { wch: 32 },
      { wch: 18 },
      { wch: 26 },
      { wch: 30 },
      { wch: 24 },
      { wch: 30 },
      { wch: 28 },
      { wch: 26 },
      { wch: 18 },
      { wch: 20 },
      { wch: 20 },
      { wch: 18 },
      { wch: 14 },
      { wch: 26 },
      { wch: 16 },
      { wch: 30 },
      { wch: 14 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'DATA PERKARA LENGKAP');
  }

  XLSX.writeFile(wb, `DATA_PERKARA_IPP_PKBH_UNSIKA_${todayIsoWib()}.xlsx`);
  return activeCases.length;
}

export function exportReportToExcel(
  title: string,
  headers: string[],
  rows: (string | number)[][],
  filePrefix: string
): void {
  const wb = XLSX.utils.book_new();
  const aoa = [
    ['PUSAT KAJIAN DAN BANTUAN HUKUM (PKBH) FAKULTAS HUKUM UNSIKA'],
    [title],
    [`Tanggal Unduh: ${todayIsoWib()}`],
    [],
    headers,
    ...rows,
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 6) }));
  XLSX.utils.book_append_sheet(wb, ws, 'LAPORAN');
  XLSX.writeFile(wb, `${filePrefix}_${todayIsoWib()}.xlsx`);
}

export function exportReportToCsv(
  headers: string[],
  rows: (string | number)[][],
  filePrefix: string
): void {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n;]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const lines = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filePrefix}_${todayIsoWib()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export { buildCaseRegistryId };
