import {
  ASSISTANCE_STATUS_LABELS,
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  HEARING_STATUS_LABELS,
  type DocumentChecklist,
  type Hearing,
  type LegalAidService,
  type LegalCase,
  type MasterDataItem,
} from '../types/ipp';
import { computeChecklistStats, formatDateId, getCaseLawyers, getCaseParalegals } from './caseUtils';

export interface ReportDefinition {
  id: string;
  number: number;
  title: string;
  description: string;
  filePrefix: string;
}

export const TWELVE_REPORTS: ReportDefinition[] = [
  {
    id: 'monthly_cases',
    number: 1,
    title: 'Laporan Bulanan Perkembangan Perkara',
    description: 'Daftar perkara berdasarkan bulan/tahun beserta tahap, status pendampingan, dan jadwal berikutnya.',
    filePrefix: 'LAPORAN_BULANAN_PERKARA',
  },
  {
    id: 'monthly_minutasi',
    number: 2,
    title: 'Laporan Bulanan Status Minutasi',
    description: 'Rekapitulasi perkara Sudah Minutasi dan Belum Minutasi lengkap dengan tanggal serta panitera.',
    filePrefix: 'LAPORAN_BULANAN_MINUTASI',
  },
  {
    id: 'hearing_schedule',
    number: 3,
    title: 'Laporan Jadwal Persidangan',
    description: 'Daftar jadwal sidang pada periode terpilih lengkap dengan majelis, agenda, dan petugas.',
    filePrefix: 'JADWAL_SIDANG_PKBH',
  },
  {
    id: 'hearing_outcomes',
    number: 4,
    title: 'Laporan Hasil Persidangan Harian / Bulanan',
    description: 'Riwayat pelaksanaan sidang, status terlaksana/ditunda, serta catatan hasil persidangan.',
    filePrefix: 'HASIL_PERSIDANGAN',
  },
  {
    id: 'by_classification',
    number: 5,
    title: 'Rekapitulasi Berdasarkan Klasifikasi Perkara',
    description: 'Sebaran jumlah perkara aktif, selesai, dan belum diklasifikasi per jenis perkara.',
    filePrefix: 'REKAP_KLASIFIKASI',
  },
  {
    id: 'by_lawyer_paralegal',
    number: 6,
    title: 'Rekapitulasi Beban Perkara Advokat & Paralegal',
    description: 'Jumlah perkara yang ditangani oleh masing-masing Advokat PKBH dan Paralegal.',
    filePrefix: 'REKAP_ADVOKAT_PARALEGAL',
  },
  {
    id: 'assistance_status',
    number: 7,
    title: 'Rekapitulasi Status Pendampingan Hukum',
    description: 'Proporsi perkara Didampingi PKBH, Belum Didampingi, Tidak Didampingi, dan PH Lain.',
    filePrefix: 'REKAP_STATUS_PENDAMPINGAN',
  },
  {
    id: 'checklist_completeness',
    number: 8,
    title: 'Laporan Kelengkapan Checklist Dokumen Perkara',
    description: 'Rasio kelengkapan administrasi bantuan hukum dan dokumen persidangan tiap perkara (X/N).',
    filePrefix: 'KELENGKAPAN_DOKUMEN',
  },
  {
    id: 'legal_remedies',
    number: 9,
    title: 'Laporan Status Upaya Hukum & Putusan',
    description: 'Monitoring perkara Pikir-Pikir, Menerima Putusan, Banding, Kasasi, PK, dan Inkracht.',
    filePrefix: 'LAPORAN_UPAYA_HUKUM',
  },
  {
    id: 'legal_aid_services',
    number: 10,
    title: 'Laporan Layanan & Penerima Bantuan Hukum',
    description: 'Rekapitulasi konsultasi, pendampingan, dan layanan bantuan hukum PKBH FH UNSIKA.',
    filePrefix: 'LAYANAN_BANTUAN_HUKUM',
  },
  {
    id: 'juvenile_restricted',
    number: 11,
    title: 'Laporan Perkara Anak & Akses Terbatas',
    description: 'Daftar perkara dengan terdakwa anak di bawah umur atau berstatus akses terbatas.',
    filePrefix: 'PERKARA_ANAK_TERBATAS',
  },
  {
    id: 'annual_summary',
    number: 12,
    title: 'Rekapitulasi Tahunan Perkara PKBH FH UNSIKA',
    description: 'Ringkasan komparatif total perkara masuk, selesai, minutasi, dan aktif per tahun perkara.',
    filePrefix: 'REKAP_TAHUNAN_PKBH',
  },
];

export interface ComputedReportTable {
  headers: string[];
  rows: (string | number)[][];
  subtitle: string;
}

export function buildReportTable(
  reportId: string,
  params: {
    cases: LegalCase[];
    hearings: Hearing[];
    checklists: DocumentChecklist[];
    services: LegalAidService[];
    masterItems: MasterDataItem[];
    month: string; // 'ALL' or '01'..'12'
    year: number | 'ALL';
  }
): ComputedReportTable {
  const activeCases = params.cases.filter((c) => c.deleted !== true);

  const filterByPeriod = (c: LegalCase): boolean => {
    if (params.year !== 'ALL' && c.caseYear !== params.year) return false;
    if (params.month === 'ALL') return true;
    const prefix = params.year === 'ALL' ? `-${params.month}-` : `${params.year}-${params.month}`;
    const refDates = [c.firstHearingDate, c.lastHearingDate, c.nextHearingDate, c.minutasiDate, c.appointmentDate].filter(Boolean) as string[];
    if (refDates.some((d) => d.includes(prefix))) return true;
    // Fallback to createdAt ISO if no hearing dates yet
    if (c.createdAt && typeof c.createdAt === 'object' && 'toDate' in c.createdAt) {
      const iso = (c.createdAt as { toDate: () => Date }).toDate().toISOString().slice(0, 7);
      if (params.year === 'ALL') return iso.slice(5, 7) === params.month;
      return iso === `${params.year}-${params.month}`;
    }
    return false;
  };

  const filterHearingByPeriod = (h: Hearing): boolean => {
    if (!h.hearingDate) return params.month === 'ALL' && params.year === 'ALL';
    const yOk = params.year === 'ALL' || h.hearingDate.startsWith(String(params.year));
    const mOk = params.month === 'ALL' || h.hearingDate.slice(5, 7) === params.month;
    return yOk && mOk;
  };

  const periodLabel = `${params.month === 'ALL' ? 'Semua Bulan' : `Bulan ${params.month}`} · ${params.year === 'ALL' ? 'Semua Tahun' : params.year}`;
  const periodCases = activeCases.filter(filterByPeriod);
  const periodHearings = params.hearings.filter((h) => {
    const parent = activeCases.find((c) => c.id === h.caseId);
    return Boolean(parent) && filterHearingByPeriod(h);
  });

  switch (reportId) {
    case 'monthly_cases':
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodCases.length} perkara`,
        headers: ['No', 'Nomor Register', 'Klasifikasi', 'Terdakwa', 'Advokat', 'Tahap', 'Status', 'Sidang Berikutnya'],
        rows: periodCases.map((c, i) => [
          i + 1,
          c.caseNumber,
          c.classification || 'Belum diklasifikasi',
          (c.defendants || []).join('; '),
          getCaseLawyers(c).join(', ') || '-',
          CASE_STAGE_LABELS[c.caseStage] || c.caseStage,
          CASE_STATUS_LABELS[c.caseStatus] || c.caseStatus,
          c.nextHearingDate ? `${formatDateId(c.nextHearingDate)} (${c.nextHearingAgenda || '-'})` : '-',
        ]),
      };

    case 'monthly_minutasi':
      return {
        subtitle: `Periode: ${periodLabel} · Sudah Minutasi: ${periodCases.filter((c) => c.minutasiStatus === 'Sudah Minutasi').length} · Belum: ${periodCases.filter((c) => c.minutasiStatus !== 'Sudah Minutasi').length}`,
        headers: ['No', 'Nomor Register', 'Terdakwa', 'Hakim Ketua', 'Panitera', 'Status Minutasi', 'Tgl Minutasi', 'Petugas Update'],
        rows: periodCases.map((c, i) => [
          i + 1,
          c.caseNumber,
          (c.defendants || []).join('; '),
          c.chiefJudge || '-',
          c.clerk || '-',
          c.minutasiStatus || 'Belum Minutasi',
          c.minutasiDate ? formatDateId(c.minutasiDate) : '-',
          c.minutasiUpdatedByName || '-',
        ]),
      };

    case 'hearing_schedule':
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodHearings.length} jadwal sidang`,
        headers: ['No', 'Tanggal', 'Jam', 'Nomor Register', 'Terdakwa', 'Agenda Sidang', 'Hakim Ketua', 'Status'],
        rows: periodHearings.map((h, i) => [
          i + 1,
          formatDateId(h.hearingDate),
          h.hearingTime || '-',
          h.caseNumber,
          h.defendantsSummary || '-',
          h.hearingAgenda,
          h.chiefJudge || '-',
          HEARING_STATUS_LABELS[h.hearingStatus] || h.hearingStatus,
        ]),
      };

    case 'hearing_outcomes':
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodHearings.length} catatan sidang`,
        headers: ['No', 'Tanggal', 'Nomor Register', 'Agenda', 'Status', 'Hasil Sidang', 'Tindak Lanjut'],
        rows: periodHearings.map((h, i) => [
          i + 1,
          formatDateId(h.hearingDate),
          h.caseNumber,
          h.hearingAgenda,
          HEARING_STATUS_LABELS[h.hearingStatus] || h.hearingStatus,
          h.hearingResult || '-',
          h.followUp || '-',
        ]),
      };

    case 'by_classification': {
      const counts = new Map<string, { total: number; active: number; minutasi: number }>();
      for (const c of periodCases) {
        const key = c.classification?.trim() || 'Belum Diklasifikasi';
        const cur = counts.get(key) || { total: 0, active: 0, minutasi: 0 };
        cur.total += 1;
        if (c.caseStatus === 'AKTIF') cur.active += 1;
        if (c.minutasiStatus === 'Sudah Minutasi') cur.minutasi += 1;
        counts.set(key, cur);
      }
      return {
        subtitle: `Periode: ${periodLabel} · Total Kategori: ${counts.size}`,
        headers: ['No', 'Klasifikasi Perkara', 'Total Perkara', 'Status Aktif', 'Sudah Minutasi'],
        rows: Array.from(counts.entries()).map(([cls, stat], i) => [
          i + 1,
          cls,
          stat.total,
          stat.active,
          stat.minutasi,
        ]),
      };
    }

    case 'by_lawyer_paralegal': {
      const counts = new Map<string, { role: string; total: number; active: number }>();
      for (const c of periodCases) {
        for (const l of getCaseLawyers(c)) {
          const k = `Advokat::${l}`;
          const cur = counts.get(k) || { role: 'Advokat PKBH', total: 0, active: 0 };
          cur.total += 1;
          if (c.caseStatus === 'AKTIF') cur.active += 1;
          counts.set(k, cur);
        }
        for (const p of getCaseParalegals(c)) {
          const k = `Paralegal::${p}`;
          const cur = counts.get(k) || { role: 'Paralegal', total: 0, active: 0 };
          cur.total += 1;
          if (c.caseStatus === 'AKTIF') cur.active += 1;
          counts.set(k, cur);
        }
      }
      return {
        subtitle: `Periode: ${periodLabel} · Total Personel Bertugas: ${counts.size}`,
        headers: ['No', 'Nama Personel', 'Peran', 'Total Perkara Ditangani', 'Perkara Aktif'],
        rows: Array.from(counts.entries()).map(([key, stat], i) => [
          i + 1,
          key.split('::')[1],
          stat.role,
          stat.total,
          stat.active,
        ]),
      };
    }

    case 'assistance_status': {
      const counts = new Map<string, number>();
      for (const c of periodCases) {
        const label = ASSISTANCE_STATUS_LABELS[c.assistanceStatus] || c.assistanceStatus;
        counts.set(label, (counts.get(label) || 0) + 1);
      }
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodCases.length} perkara`,
        headers: ['No', 'Status Pendampingan', 'Jumlah Perkara', 'Persentase'],
        rows: Array.from(counts.entries()).map(([label, count], i) => [
          i + 1,
          label,
          count,
          periodCases.length > 0 ? `${Math.round((count / periodCases.length) * 100)}%` : '0%',
        ]),
      };
    }

    case 'checklist_completeness':
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodCases.length} perkara`,
        headers: ['No', 'Nomor Register', 'Terdakwa', 'Dokumen Lengkap', 'Total Wajib/Standar', 'Persentase'],
        rows: periodCases.map((c, i) => {
          const caseChks = params.checklists.filter((chk) => chk.caseId === c.id);
          const stat = computeChecklistStats(c, caseChks, params.masterItems);
          const pct = stat.total > 0 ? Math.round((stat.completed / stat.total) * 100) : 0;
          return [i + 1, c.caseNumber, (c.defendants || []).join('; '), stat.completed, stat.total, `${pct}%`];
        }),
      };

    case 'legal_remedies':
      return {
        subtitle: `Periode: ${periodLabel} · Total: ${periodCases.length} perkara`,
        headers: ['No', 'Nomor Register', 'Terdakwa', 'Tgl Putusan', 'Amar Putusan', 'Status Upaya Hukum'],
        rows: periodCases.map((c, i) => [
          i + 1,
          c.caseNumber,
          (c.defendants || []).join('; '),
          c.verdictDate ? formatDateId(c.verdictDate) : '-',
          c.verdict || '-',
          c.legalRemedyStatus || 'Belum Ada Upaya Hukum',
        ]),
      };

    case 'legal_aid_services': {
      const activeIds = new Set(activeCases.map((c) => c.id));
      const filteredServices = params.services.filter((s) => activeIds.has(s.caseId));
      return {
        subtitle: `Total Layanan Bantuan Hukum Tercatat: ${filteredServices.length}`,
        headers: ['No', 'Nomor Perkara', 'Penerima Bantuan', 'Jenis Layanan', 'Tanggal', 'Petugas', 'Status'],
        rows: filteredServices.map((s, i) => [
          i + 1,
          s.caseNumber || '-',
          s.beneficiaryName,
          s.serviceType,
          s.serviceDate ? formatDateId(s.serviceDate) : '-',
          s.assignedOfficer || '-',
          s.serviceStatus,
        ]),
      };
    }

    case 'juvenile_restricted': {
      const specialCases = periodCases.filter((c) => c.juvenileDefendant || c.restrictedAccess);
      return {
        subtitle: `Periode: ${periodLabel} · Total Perkara Anak/Terbatas: ${specialCases.length}`,
        headers: ['No', 'Nomor Register', 'Terdakwa', 'Terdakwa Anak', 'Akses Terbatas', 'Status Perkara', 'Advokat'],
        rows: specialCases.map((c, i) => [
          i + 1,
          c.caseNumber,
          (c.defendants || []).join('; '),
          c.juvenileDefendant ? 'Ya' : 'Tidak',
          c.restrictedAccess ? 'Ya' : 'Tidak',
          CASE_STATUS_LABELS[c.caseStatus] || c.caseStatus,
          getCaseLawyers(c).join(', ') || '-',
        ]),
      };
    }

    case 'annual_summary':
    default: {
      const byYear = new Map<number, { total: number; aktif: number; selesai: number; minutasi: number }>();
      for (const c of activeCases) {
        const cur = byYear.get(c.caseYear) || { total: 0, aktif: 0, selesai: 0, minutasi: 0 };
        cur.total += 1;
        if (c.caseStatus === 'AKTIF') cur.aktif += 1;
        if (c.caseStatus === 'SELESAI_PENDAMPINGAN' || c.caseStatus === 'DIARSIPKAN') cur.selesai += 1;
        if (c.minutasiStatus === 'Sudah Minutasi') cur.minutasi += 1;
        byYear.set(c.caseYear, cur);
      }
      const sortedYears = Array.from(byYear.entries()).sort((a, b) => b[0] - a[0]);
      return {
        subtitle: `Ringkasan Lintas Tahun · Total Perkara Aktif Non-Terhapus: ${activeCases.length}`,
        headers: ['No', 'Tahun Perkara', 'Total Masuk', 'Masih Aktif', 'Selesai / Arsip', 'Sudah Minutasi'],
        rows: sortedYears.map(([yr, s], i) => [i + 1, yr, s.total, s.aktif, s.selesai, s.minutasi]),
      };
    }
  }
}
