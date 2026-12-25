import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type CustomPermission,
  type MasterDataCategory,
  type UserProfile,
} from '../types/ipp';

export function isBootstrappedAdmin(email?: string | null, emailVerified?: boolean): boolean {
  return (
    Boolean(email) &&
    email!.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
    emailVerified === true
  );
}

export function isActiveApprovedUser(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (isBootstrappedAdmin(email, emailVerified)) return true;
  if (!emailVerified) return false;
  return profile?.accountStatus === 'ACTIVE';
}

export function isAdminUser(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (isBootstrappedAdmin(email, emailVerified)) return true;
  return isActiveApprovedUser(profile, email, emailVerified) && profile?.role === 'ADMIN';
}

export function isPetugasOrAdmin(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (isBootstrappedAdmin(email, emailVerified)) return true;
  return (
    isActiveApprovedUser(profile, email, emailVerified) &&
    (profile?.role === 'ADMIN' || profile?.role === 'PETUGAS')
  );
}

export function hasCustomPermission(
  profile: UserProfile | null,
  perm: CustomPermission,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (!isActiveApprovedUser(profile, email, emailVerified)) return false;
  return Array.isArray(profile?.customPermissions) && profile!.customPermissions!.includes(perm);
}

export function canCreateCase(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isPetugasOrAdmin(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'CREATE_CASE', email, emailVerified)
  );
}

export function canEditCaseIdentity(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isPetugasOrAdmin(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'EDIT_CASE_IDENTITY', email, emailVerified)
  );
}

export function canInputHearingOutcome(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    canEditCaseIdentity(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'INPUT_HEARING_OUTCOME', email, emailVerified)
  );
}

export function canManageDocumentChecklist(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'MANAGE_DOCUMENT_CHECKLIST', email, emailVerified)
  );
}

export function canDeleteCase(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'DELETE_CASE', email, emailVerified)
  );
}

export function canUpdateCaseStatus(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'UPDATE_CASE_STATUS', email, emailVerified)
  );
}

export function canUpdateLegalRemedy(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'UPDATE_LEGAL_REMEDY', email, emailVerified)
  );
}

export function canImportCases(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'IMPORT_CASES', email, emailVerified)
  );
}

export function canExportCases(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  return (
    isAdminUser(profile, email, emailVerified) ||
    hasCustomPermission(profile, 'EXPORT_CASES', email, emailVerified)
  );
}

export function canAccessMonthlyReports(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (!isActiveApprovedUser(profile, email, emailVerified)) return false;
  if (isPetugasOrAdmin(profile, email, emailVerified)) return true;
  if (hasCustomPermission(profile, 'ACCESS_MONTHLY_REPORTS', email, emailVerified)) return true;
  // Backward compatibility: legacy VIEWER accounts without createdByAdmin or customPermissions retain report access
  const isLegacyViewer =
    profile?.role === 'VIEWER' &&
    profile?.createdByAdmin !== true &&
    (!profile?.customPermissions || profile.customPermissions.length === 0);
  return isLegacyViewer;
}

export function customPermissionKeyForMasterCategory(cat: MasterDataCategory): CustomPermission | null {
  switch (cat) {
    case 'CLASSIFICATION':
      return 'MANAGE_MASTER_CLASSIFICATION';
    case 'JUDGE':
      return 'MANAGE_MASTER_JUDGE';
    case 'PROSECUTOR':
      return 'MANAGE_MASTER_PROSECUTOR';
    case 'CLERK':
      return 'MANAGE_MASTER_CLERK';
    case 'LAWYER':
      return 'MANAGE_MASTER_LAWYER';
    case 'PARALEGAL':
      return 'MANAGE_MASTER_PARALEGAL';
    case 'HEARING_AGENDA':
      return 'MANAGE_MASTER_AGENDA';
    default:
      return null;
  }
}

export function canManageMasterCategory(
  profile: UserProfile | null,
  category: MasterDataCategory,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (isAdminUser(profile, email, emailVerified)) return true;
  if (!isActiveApprovedUser(profile, email, emailVerified)) return false;
  if (hasCustomPermission(profile, 'MANAGE_MASTER_ALL', email, emailVerified)) return true;
  const catKey = customPermissionKeyForMasterCategory(category);
  return catKey ? hasCustomPermission(profile, catKey, email, emailVerified) : false;
}

export function canAccessAnyMasterManagement(
  profile: UserProfile | null,
  email?: string | null,
  emailVerified?: boolean
): boolean {
  if (isAdminUser(profile, email, emailVerified)) return true;
  if (!isActiveApprovedUser(profile, email, emailVerified)) return false;
  const perms = profile?.customPermissions || [];
  return perms.some((p) => p.startsWith('MANAGE_MASTER_'));
}
