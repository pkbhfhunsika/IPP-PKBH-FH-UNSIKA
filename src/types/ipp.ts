export const BOOTSTRAPPED_ADMIN_EMAIL = 'pkbh.unsika20@gmail.com';
export const ORGANIZATION_ID = 'pkbh_fh_unsika';
export const LOCKED_COURT_NAME = 'Pengadilan Negeri Karawang';

export type UserRole = 'ADMIN' | 'PETUGAS' | 'VIEWER';
export type AccountStatus = 'PENDING' | 'ACTIVE' | 'DISABLED' | 'REJECTED';

export const ALL_CUSTOM_PERMISSIONS = [
  'CREATE_CASE',
  'EDIT_CASE_IDENTITY',
  'INPUT_HEARING_OUTCOME',
  'MANAGE_DOCUMENT_CHECKLIST',
  'DELETE_CASE',
  'UPDATE_CASE_STATUS',
  'UPDATE_LEGAL_REMEDY',
  'ACCESS_MONTHLY_REPORTS',
  'IMPORT_CASES',
  'EXPORT_CASES',
  'MANAGE_MASTER_ALL',
  'MANAGE_MASTER_CLASSIFICATION',
  'MANAGE_MASTER_JUDGE',
  'MANAGE_MASTER_PROSECUTOR',
  'MANAGE_MASTER_CLERK',
  'MANAGE_MASTER_LAWYER',
  'MANAGE_MASTER_PARALEGAL',
  'MANAGE_MASTER_AGENDA',
] as const;

export type CustomPermission = (typeof ALL_CUSTOM_PERMISSIONS)[number];

export const FEATURE_PERMISSIONS: { key: CustomPermission; label: string; desc: string }[] = [
  { key: 'CREATE_CASE', label: 'Tambah Perkara', desc: 'Membuat perkara baru di database perkara' },
  { key: 'EDIT_CASE_IDENTITY', label: 'Edit Identitas Perkara', desc: 'Mengubah identitas perkara, majelis, JPU, dan operasional' },
  { key: 'INPUT_HEARING_OUTCOME', label: 'Input Hasil Sidang', desc: 'Mencatat hasil sidang & menyinkronkan jadwal sidang berikutnya' },
  { key: 'MANAGE_DOCUMENT_CHECKLIST', label: 'Kelola Checklist Dokumen', desc: 'Mengubah detail, menambah item kustom, dan menghapus checklist dokumen' },
  { key: 'DELETE_CASE', label: 'Hapus Perkara (Soft Delete)', desc: 'Menandai perkara sebagai terhapus (pemulihan khusus Admin)' },
  { key: 'UPDATE_CASE_STATUS', label: 'Ubah Status & Minutasi', desc: 'Mengubah status perkara, tahap, dan status minutasi' },
  { key: 'UPDATE_LEGAL_REMEDY', label: 'Ubah Status Upaya Hukum', desc: 'Memperbarui status upaya hukum perkara' },
  { key: 'ACCESS_MONTHLY_REPORTS', label: 'Akses Laporan Bulanan', desc: 'Membuka dan mencetak laporan rekapitulasi bulanan' },
  { key: 'IMPORT_CASES', label: 'Import Excel (.xlsx)', desc: 'Mengimpor perkara dari template Excel 6 kolom' },
  { key: 'EXPORT_CASES', label: 'Export Excel (.xlsx)', desc: 'Mengekspor data perkara ke format Excel' },
];

export const MASTER_PERMISSIONS: { key: CustomPermission; label: string }[] = [
  { key: 'MANAGE_MASTER_ALL', label: 'Semua Master Data' },
  { key: 'MANAGE_MASTER_CLASSIFICATION', label: 'Master Klasifikasi Perkara' },
  { key: 'MANAGE_MASTER_JUDGE', label: 'Master Nama Hakim' },
  { key: 'MANAGE_MASTER_PROSECUTOR', label: 'Master Jaksa Penuntut Umum' },
  { key: 'MANAGE_MASTER_CLERK', label: 'Master Panitera Pengganti' },
  { key: 'MANAGE_MASTER_LAWYER', label: 'Master Advokat PKBH' },
  { key: 'MANAGE_MASTER_PARALEGAL', label: 'Master Paralegal' },
  { key: 'MANAGE_MASTER_AGENDA', label: 'Master Agenda Sidang' },
];

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  phone?: string;
  position?: string;
  role: UserRole;
  requestedRole?: UserRole;
  accountStatus: AccountStatus;
  adminUids?: string[];
  customPermissions?: CustomPermission[];
  createdByAdmin?: boolean;
  createdByAdminUid?: string;
  mustChangePassword?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CaseStage =
  | 'PENDATAAN_AWAL'
  | 'PERSIDANGAN'
  | 'PUTUSAN'
  | 'MINUTASI'
  | 'BANDING'
  | 'KASASI'
  | 'PK';

export type CaseStatus =
  | 'AKTIF'
  | 'MENUNGGU_TINDAK_LANJUT'
  | 'SELESAI_PENDAMPINGAN'
  | 'DIARSIPKAN';

export type AssistanceStatus =
  | 'DIDAMPINGI'
  | 'BELUM_DIDAMPINGI'
  | 'TIDAK_DIDAMPINGI'
  | 'PH_LAIN'
  | 'BELUM_DIVERIFIKASI';

export const CASE_STAGE_LABELS: Record<CaseStage, string> = {
  PENDATAAN_AWAL: 'Pendataan Awal',
  PERSIDANGAN: 'Persidangan',
  PUTUSAN: 'Putusan',
  MINUTASI: 'Minutasi',
  BANDING: 'Banding',
  KASASI: 'Kasasi',
  PK: 'Peninjauan Kembali',
};

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  AKTIF: 'Aktif',
  MENUNGGU_TINDAK_LANJUT: 'Menunggu Tindak Lanjut',
  SELESAI_PENDAMPINGAN: 'Selesai Pendampingan',
  DIARSIPKAN: 'Diarsipkan',
};

export const ASSISTANCE_STATUS_LABELS: Record<AssistanceStatus, string> = {
  DIDAMPINGI: 'Didampingi PKBH',
  BELUM_DIDAMPINGI: 'Belum Didampingi',
  TIDAK_DIDAMPINGI: 'Tidak Didampingi',
  PH_LAIN: 'Penasihat Hukum Lain',
  BELUM_DIVERIFIKASI: 'Belum Diverifikasi',
};

export const LEGAL_REMEDY_OPTIONS = [
  'Belum Ada Upaya Hukum',
  'Masih Dalam Masa Pikir-Pikir',
  'Menerima Putusan',
  'Proses Banding',
  'Proses Kasasi',
  'Proses Peninjauan Kembali',
  'Berkekuatan Hukum Tetap (Terverifikasi)',
] as const;

export const MINUTASI_OPTIONS = ['Belum Minutasi', 'Sudah Minutasi'] as const;

export interface LegalCase {
  id: string;
  caseNumber: string;
  normalizedCaseNumber: string;
  court?: string;
  caseYear: number;
  classification: string;
  defendants: string[];
  prosecutors?: string[];
  chiefJudge?: string;
  memberJudges?: string[];
  clerk?: string;
  familyContact?: string;
  assignedUsers?: string[];
  authorizedUids: string[];
  assignedLawyer?: string;
  assignedLawyers?: string[];
  assignedParalegal?: string;
  assignedParalegals?: string[];
  indictmentArticles?: string;
  prosecutionArticles?: string;
  prosecutionDemand?: string;
  verdict?: string;
  firstHearingDate?: string;
  appointmentDate?: string;
  verdictDate?: string;
  lastHearingDate?: string;
  lastHearingAgenda?: string;
  lastHearingResult?: string;
  nextHearingDate?: string;
  nextHearingTime?: string;
  nextHearingAgenda?: string;
  assistanceStartDate?: string;
  caseStage: CaseStage;
  caseStatus: CaseStatus;
  assistanceStatus: AssistanceStatus;
  legalRemedyStatus?: string;
  minutasiStatus?: string;
  minutasiDate?: string;
  minutasiUpdatedBy?: string;
  minutasiUpdatedByName?: string;
  followUp?: string;
  notes?: string;
  removedStandardChecklists?: string[];
  juvenileDefendant?: boolean;
  restrictedAccess?: boolean;
  deleted?: boolean;
  deletedAt?: unknown;
  deletedBy?: string;
  deletedByName?: string;
  createdBy: string;
  createdByName?: string;
  updatedBy: string;
  updatedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  archivedAt?: unknown;
}

export interface CaseRegistryEntry {
  id: string;
  caseId: string;
  normalizedCaseNumber: string;
  caseYear: number;
  classification: string;
  createdBy: string;
  createdAt?: unknown;
}

export type HearingStatus =
  | 'TERJADWAL'
  | 'TERLAKSANA'
  | 'DITUNDA'
  | 'DIBATALKAN'
  | 'BELUM_DILAPORKAN'
  | 'MENUNGGU_JADWAL';

export const HEARING_STATUS_LABELS: Record<HearingStatus, string> = {
  TERJADWAL: 'Terjadwal',
  TERLAKSANA: 'Terlaksana',
  DITUNDA: 'Ditunda',
  DIBATALKAN: 'Dibatalkan',
  BELUM_DILAPORKAN: 'Belum Dilaporkan',
  MENUNGGU_JADWAL: 'Menunggu Jadwal',
};

export interface Hearing {
  id: string;
  caseId: string;
  caseNumber: string;
  defendantsSummary?: string;
  hearingDate: string;
  hearingTime?: string;
  hearingAgenda: string;
  hearingStatus: HearingStatus;
  hearingResult?: string;
  receivedDocumentTypes?: string[];
  nextHearingDate?: string;
  nextHearingAgenda?: string;
  chiefJudge?: string;
  clerk?: string;
  prosecutor?: string;
  assignedOfficer?: string;
  followUp?: string;
  notes?: string;
  authorizedUids: string[];
  createdBy: string;
  createdByName?: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DocumentCategory = 'ADMINISTRASI_BANTUAN_HUKUM' | 'DOKUMEN_PERSIDANGAN';
export type ReceiptStatus = 'BELUM_DICEK' | 'BELUM_DITERIMA' | 'SUDAH_DITERIMA' | 'TIDAK_DIPERLUKAN';
export type VerificationStatus = 'BELUM_DICEK' | 'PERLU_PERBAIKAN' | 'TERVERIFIKASI' | 'TIDAK_DIPERLUKAN';

export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = {
  BELUM_DICEK: 'Belum Dicek',
  BELUM_DITERIMA: 'Belum Diterima',
  SUDAH_DITERIMA: 'Sudah Diterima',
  TIDAK_DIPERLUKAN: 'Tidak Diperlukan',
};

export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  BELUM_DICEK: 'Belum Dicek',
  PERLU_PERBAIKAN: 'Perlu Perbaikan',
  TERVERIFIKASI: 'Terverifikasi',
  TIDAK_DIPERLUKAN: 'Tidak Diperlukan',
};

export interface DocumentChecklist {
  id: string;
  caseId: string;
  caseNumber?: string;
  beneficiaryName?: string;
  documentType: string;
  documentCategory: DocumentCategory;
  documentNumber?: string;
  requiredStatus: boolean;
  receiptStatus: ReceiptStatus;
  receivedDate?: string;
  receivedBy?: string;
  verificationStatus: VerificationStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  notes?: string;
  authorizedUids: string[];
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ServiceStatus = 'TERJADWAL' | 'BERJALAN' | 'SELESAI';

export interface LegalAidService {
  id: string;
  caseId: string;
  caseNumber?: string;
  beneficiaryId?: string;
  beneficiaryName: string;
  serviceType: string;
  serviceDate?: string;
  assignedOfficer?: string;
  serviceResult?: string;
  serviceStatus: ServiceStatus;
  notes?: string;
  authorizedUids: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MasterDataCategory =
  | 'PROSECUTOR'
  | 'JUDGE'
  | 'CLERK'
  | 'LAWYER'
  | 'PARALEGAL'
  | 'COURT'
  | 'CLASSIFICATION'
  | 'HEARING_AGENDA'
  | 'CHECKLIST_ADMIN'
  | 'CHECKLIST_HEARING';

export const MASTER_CATEGORY_LABELS: Record<MasterDataCategory, string> = {
  CLASSIFICATION: 'Klasifikasi Perkara',
  JUDGE: 'Hakim (Ketua / Anggota)',
  PROSECUTOR: 'Jaksa Penuntut Umum',
  CLERK: 'Panitera Pengganti',
  LAWYER: 'Advokat PKBH',
  PARALEGAL: 'Paralegal',
  HEARING_AGENDA: 'Agenda Sidang',
  CHECKLIST_ADMIN: 'Checklist Administrasi Bantuan Hukum',
  CHECKLIST_HEARING: 'Checklist Dokumen Persidangan',
  COURT: 'Pengadilan',
};

export const MANAGEMENT_MASTER_CATEGORIES: MasterDataCategory[] = [
  'CLASSIFICATION',
  'JUDGE',
  'PROSECUTOR',
  'CLERK',
  'LAWYER',
  'PARALEGAL',
  'HEARING_AGENDA',
  'CHECKLIST_ADMIN',
  'CHECKLIST_HEARING',
];

export interface MasterDataItem {
  id: string;
  category: MasterDataCategory;
  value: string;
  requiredByDefault: boolean;
  active?: boolean;
  organizationId: string;
  createdBy: string;
  updatedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName?: string;
  actorRole?: string;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  adminUids?: string[];
  createdAt?: unknown;
}

export interface InstitutionSettings {
  id: string;
  institutionName: string;
  facultyName: string;
  appTitle: string;
  tagline: string;
  logoMonogram: string;
  logoSubtitle?: string;
  lastBackupAt?: string;
  lastImportAt?: string;
  organizationId: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export const STANDARD_CHECKLIST_DOCS: {
  documentType: string;
  documentCategory: DocumentCategory;
  requiredStatus: boolean;
}[] = [
  { documentType: 'KTP Terdakwa / Pemohon', documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM', requiredStatus: true },
  { documentType: 'Kartu Keluarga (KK)', documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM', requiredStatus: true },
  { documentType: 'Surat Keterangan Tidak Mampu (SKTM)', documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM', requiredStatus: true },
  { documentType: 'Surat Kuasa Khusus', documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM', requiredStatus: true },
  { documentType: 'Surat Penunjukan Penasihat Hukum', documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM', requiredStatus: true },
  { documentType: 'Berita Acara Pemeriksaan (BAP)', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: true },
  { documentType: 'Surat Dakwaan', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: true },
  { documentType: 'Surat Tuntutan', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: true },
  { documentType: 'Nota Pembelaan (Pledoi)', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: true },
  { documentType: 'Putusan', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: true },
  { documentType: 'Petikan Putusan / Akta Upaya Hukum', documentCategory: 'DOKUMEN_PERSIDANGAN', requiredStatus: false },
];
