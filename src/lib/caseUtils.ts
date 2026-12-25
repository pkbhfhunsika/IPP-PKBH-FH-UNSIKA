import {
  STANDARD_CHECKLIST_DOCS,
  type CaseRegistryEntry,
  type DocumentChecklist,
  type LegalCase,
  type MasterDataItem,
} from '../types/ipp';

export function normalizeCaseNumber(input: string): string {
  return (input || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export function normalizePersonName(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeDefendantsKey(defendants: string[]): string {
  return defendants
    .map(normalizePersonName)
    .filter(Boolean)
    .sort()
    .join('|');
}

function stableHash(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).toUpperCase();
}

export function buildCaseRegistryId(caseNumber: string, defendants: string[]): string {
  const normCase = normalizeCaseNumber(caseNumber).slice(0, 64);
  const defKey = normalizeDefendantsKey(defendants);
  const hash = stableHash(defKey || 'NO_DEFENDANT');
  return `REG_${normCase}_${hash}`.slice(0, 120);
}

export function isDuplicateCase(
  caseNumber: string,
  defendants: string[],
  existingCases: LegalCase[],
  existingRegistries: CaseRegistryEntry[],
  excludeCaseId?: string
): boolean {
  const normCase = normalizeCaseNumber(caseNumber);
  const defKey = normalizeDefendantsKey(defendants);
  if (!normCase) return false;

  // Check ALL cases including soft-deleted (deleted === true) per WEB_SYNC_DOCUMENTATION
  const matchInCases = existingCases.some((c) => {
    if (excludeCaseId && c.id === excludeCaseId) return false;
    if (normalizeCaseNumber(c.normalizedCaseNumber || c.caseNumber) !== normCase) return false;
    return normalizeDefendantsKey(c.defendants || []) === defKey;
  });
  if (matchInCases) return true;

  // Also check case_registry deterministic IDs
  const targetRegId = buildCaseRegistryId(caseNumber, defendants);
  const matchInRegistry = existingRegistries.some((r) => {
    if (excludeCaseId && r.caseId === excludeCaseId) return false;
    return r.id === targetRegId;
  });
  return matchInRegistry;
}

export function sanitizeFirestoreId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_');
  return cleaned.slice(0, 120) || `doc_${Date.now()}`;
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeFirestoreId(`${prefix}_${Date.now()}_${rand}`);
}

export function todayIsoWib(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts; // YYYY-MM-DD
}

export function currentYearWib(): number {
  return Number(todayIsoWib().slice(0, 4)) || new Date().getFullYear();
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatDateId(iso?: string | null): string {
  if (!iso) return '-';
  const clean = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return iso;
  const [y, m, d] = clean.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const monthIdx = Number(m) - 1;
  return `${d} ${months[monthIdx] ?? m} ${y}`;
}

export function formatTimestampId(ts: unknown): string {
  if (!ts) return '-';
  let date: Date | null = null;
  if (ts instanceof Date) {
    date = ts;
  } else if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function timestampToMillis(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
  }
  return 0;
}

export function getExpectedStandardChecklists(masterItems: MasterDataItem[]) {
  const activeAdmin = masterItems.filter((m) => m.category === 'CHECKLIST_ADMIN' && m.active !== false);
  const activeHearing = masterItems.filter((m) => m.category === 'CHECKLIST_HEARING' && m.active !== false);

  if (activeAdmin.length > 0 || activeHearing.length > 0) {
    return [
      ...activeAdmin.map((m) => ({
        documentType: m.value,
        documentCategory: 'ADMINISTRASI_BANTUAN_HUKUM' as const,
        requiredStatus: m.requiredByDefault,
      })),
      ...activeHearing.map((m) => ({
        documentType: m.value,
        documentCategory: 'DOKUMEN_PERSIDANGAN' as const,
        requiredStatus: m.requiredByDefault,
      })),
    ];
  }
  return STANDARD_CHECKLIST_DOCS;
}

export function computeChecklistStats(
  caseItem: LegalCase,
  caseChecklists: DocumentChecklist[],
  masterItems: MasterDataItem[]
): { completed: number; total: number } {
  const removed = new Set((caseItem.removedStandardChecklists || []).map((s) => s.toLowerCase().trim()));
  const expectedStandard = getExpectedStandardChecklists(masterItems).filter(
    (s) => !removed.has(s.documentType.toLowerCase().trim())
  );

  // Merge standard items + any custom checklist docs already attached to this case
  const byType = new Map<string, DocumentChecklist>();
  for (const chk of caseChecklists) {
    byType.set(chk.documentType.toLowerCase().trim(), chk);
  }

  let total = 0;
  let completed = 0;

  for (const std of expectedStandard) {
    total += 1;
    const found = byType.get(std.documentType.toLowerCase().trim());
    if (found && (found.receiptStatus === 'SUDAH_DITERIMA' || found.receiptStatus === 'TIDAK_DIPERLUKAN')) {
      completed += 1;
    }
  }

  // Add custom items that aren't in expectedStandard
  const stdKeys = new Set(expectedStandard.map((s) => s.documentType.toLowerCase().trim()));
  for (const chk of caseChecklists) {
    const key = chk.documentType.toLowerCase().trim();
    if (!stdKeys.has(key)) {
      total += 1;
      if (chk.receiptStatus === 'SUDAH_DITERIMA' || chk.receiptStatus === 'TIDAK_DIPERLUKAN') {
        completed += 1;
      }
    }
  }

  return { completed, total };
}

export function getCaseLawyers(c: LegalCase): string[] {
  if (Array.isArray(c.assignedLawyers) && c.assignedLawyers.length > 0) return c.assignedLawyers;
  if (c.assignedLawyer) return [c.assignedLawyer];
  return [];
}

export function getCaseParalegals(c: LegalCase): string[] {
  if (Array.isArray(c.assignedParalegals) && c.assignedParalegals.length > 0) return c.assignedParalegals;
  if (c.assignedParalegal) return [c.assignedParalegal];
  return [];
}
