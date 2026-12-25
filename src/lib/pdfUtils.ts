import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ASSISTANCE_STATUS_LABELS,
  CASE_STAGE_LABELS,
  CASE_STATUS_LABELS,
  HEARING_STATUS_LABELS,
  type Hearing,
  type InstitutionSettings,
  type LegalCase,
} from '../types/ipp';
import { formatDateId, getCaseLawyers, todayIsoWib } from './caseUtils';

const DEFAULT_INSTITUTION = {
  institutionName: 'Pusat Kajian dan Bantuan Hukum (PKBH)',
  facultyName: 'Fakultas Hukum Universitas Singaperbangsa Karawang',
  tagline: 'Jl. HS. Ronggo Waluyo, Telukjambe Timur, Kab. Karawang · Telp/Email: pkbh.unsika20@gmail.com',
};

let cachedLogoPngDataUrl: string | null = null;

function preloadLogoPng(): void {
  if (typeof window === 'undefined' || cachedLogoPngDataUrl) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 220;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        cachedLogoPngDataUrl = canvas.toDataURL('image/png');
      }
    } catch {
      // Fallback vector badge will be used if canvas export fails
    }
  };
  img.src = '/logo-pkbh-unsika.svg';
}

preloadLogoPng();

function drawLetterhead(
  doc: jsPDF,
  title: string,
  subtitle: string,
  settings?: InstitutionSettings | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const instName = (settings?.institutionName || DEFAULT_INSTITUTION.institutionName).toUpperCase();
  const facName = (settings?.facultyName || DEFAULT_INSTITUTION.facultyName).toUpperCase();
  const tagline = settings?.tagline || DEFAULT_INSTITUTION.tagline;

  if (cachedLogoPngDataUrl) {
    doc.addImage(cachedLogoPngDataUrl, 'PNG', 14, 11.5, 19, 13.1);
  } else {
    doc.setFillColor(0, 18, 70);
    doc.roundedRect(14, 12, 16, 12, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(settings?.logoMonogram || 'PKBH', 22, 19.5, { align: 'center' });
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(instName, 36, 16);

  doc.setFontSize(10);
  doc.text(facName, 36, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(tagline, 36, 25.5);

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(14, 29, pageWidth - 14, 29);
  doc.setLineWidth(0.2);
  doc.line(14, 30, pageWidth - 14, 30);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title.toUpperCase(), pageWidth / 2, 37, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(subtitle, pageWidth / 2, 42, { align: 'center' });

  return 47;
}

function addFooterPageNumbers(doc: jsPDF): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dicetak dari IPP PKBH FH UNSIKA · Tanggal ${formatDateId(todayIsoWib())}`,
      14,
      pageHeight - 8
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - 14, pageHeight - 8, { align: 'right' });
  }
}

export function printSchedulePdf(
  hearings: Hearing[],
  cases: LegalCase[],
  periodLabel: string,
  settings?: InstitutionSettings | null
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawLetterhead(
    doc,
    'Jadwal Persidangan Perkara',
    `Periode: ${periodLabel} · Total Jadwal: ${hearings.length}`,
    settings
  );

  const caseMap = new Map(cases.map((c) => [c.id, c]));
  const body = hearings.map((h, idx) => {
    const parent = caseMap.get(h.caseId);
    const lawyers = parent ? getCaseLawyers(parent).join(', ') : '-';
    return [
      String(idx + 1),
      `${formatDateId(h.hearingDate)}\n${h.hearingTime || '-'}`,
      h.caseNumber,
      h.defendantsSummary || (parent?.defendants || []).join('; ') || '-',
      h.hearingAgenda,
      h.chiefJudge || parent?.chiefJudge || '-',
      h.assignedOfficer || lawyers || '-',
      HEARING_STATUS_LABELS[h.hearingStatus] || h.hearingStatus,
    ];
  });

  autoTable(doc, {
    startY,
    head: [['No', 'Tanggal / Jam', 'Nomor Perkara', 'Terdakwa', 'Agenda Sidang', 'Hakim Ketua', 'Advokat / Petugas', 'Status']],
    body,
    styles: { fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 28 },
      2: { cellWidth: 38 },
      3: { cellWidth: 42 },
      4: { cellWidth: 44 },
      5: { cellWidth: 36 },
      6: { cellWidth: 38 },
      7: { cellWidth: 25 },
    },
  });

  addFooterPageNumbers(doc);
  doc.save(`JADWAL_SIDANG_PKBH_UNSIKA_${todayIsoWib()}.pdf`);
}

export function printMonthlyCaseReportPdf(
  cases: LegalCase[],
  monthLabel: string,
  settings?: InstitutionSettings | null
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawLetterhead(
    doc,
    'Laporan Bulanan Perkembangan Perkara',
    `Periode: ${monthLabel} · Jumlah Perkara: ${cases.length}`,
    settings
  );

  const body = cases.map((c, idx) => [
    String(idx + 1),
    c.caseNumber,
    c.classification || 'Belum diklasifikasi',
    (c.defendants || []).join('; '),
    getCaseLawyers(c).join(', ') || '-',
    CASE_STAGE_LABELS[c.caseStage] || c.caseStage,
    CASE_STATUS_LABELS[c.caseStatus] || c.caseStatus,
    ASSISTANCE_STATUS_LABELS[c.assistanceStatus] || c.assistanceStatus,
    c.nextHearingDate ? `${formatDateId(c.nextHearingDate)} (${c.nextHearingAgenda || '-'})` : '-',
  ]);

  autoTable(doc, {
    startY,
    head: [['No', 'Nomor Register', 'Klasifikasi', 'Terdakwa', 'Advokat PKBH', 'Tahap', 'Status', 'Pendampingan', 'Sidang Berikutnya']],
    body,
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 9, halign: 'center' } },
  });

  addFooterPageNumbers(doc);
  doc.save(`LAPORAN_BULANAN_PERKARA_PKBH_UNSIKA_${todayIsoWib()}.pdf`);
}

export function printMonthlyMinutasiReportPdf(
  cases: LegalCase[],
  monthLabel: string,
  settings?: InstitutionSettings | null
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const sudahCount = cases.filter((c) => c.minutasiStatus === 'Sudah Minutasi').length;
  const belumCount = cases.length - sudahCount;

  const startY = drawLetterhead(
    doc,
    'Laporan Bulanan Status Minutasi Perkara',
    `Periode: ${monthLabel} · Sudah Minutasi: ${sudahCount} · Belum Minutasi: ${belumCount}`,
    settings
  );

  const body = cases.map((c, idx) => [
    String(idx + 1),
    c.caseNumber,
    (c.defendants || []).join('; '),
    c.chiefJudge || '-',
    c.clerk || '-',
    c.verdictDate ? formatDateId(c.verdictDate) : '-',
    c.minutasiStatus || 'Belum Minutasi',
    c.minutasiDate ? formatDateId(c.minutasiDate) : '-',
    c.minutasiUpdatedByName || '-',
    c.legalRemedyStatus || 'Belum Ada Upaya Hukum',
  ]);

  autoTable(doc, {
    startY,
    head: [
      [
        'No',
        'Nomor Register',
        'Terdakwa',
        'Hakim Ketua',
        'Panitera Pengganti',
        'Tgl Putusan',
        'Status Minutasi',
        'Tgl Minutasi',
        'Diperbarui Oleh',
        'Upaya Hukum',
      ],
    ],
    body,
    styles: { fontSize: 7.5, cellPadding: 2.2, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 9, halign: 'center' } },
  });

  addFooterPageNumbers(doc);
  doc.save(`LAPORAN_BULANAN_MINUTASI_PKBH_UNSIKA_${todayIsoWib()}.pdf`);
}

export function printGenericReportPdf(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  filePrefix: string,
  settings?: InstitutionSettings | null
): void {
  const orientation = headers.length > 6 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const startY = drawLetterhead(doc, title, subtitle, settings);

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows.map((r) => r.map((v) => String(v ?? '-'))),
    styles: { fontSize: 8, cellPadding: 2.3, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  addFooterPageNumbers(doc);
  doc.save(`${filePrefix}_${todayIsoWib()}.pdf`);
}
