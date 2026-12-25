import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Camera,
  Database,
  FolderKanban,
  HandHeart,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCog,
  X,
} from 'lucide-react';
import { useIppData } from './hooks/useIppData';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PkbhLogo } from './components/PkbhLogo';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { CaseListView } from './components/CaseListView';
import { HearingsView } from './components/HearingsView';
import { ServicesView } from './components/ServicesView';
import { DocumentationView } from './components/DocumentationView';
import { ReportsView } from './components/ReportsView';
import { MasterDataView } from './components/MasterDataView';
import { AccountAndAdminView } from './components/AccountAndAdminView';
import { CaseFormModal } from './components/CaseFormModal';
import { CaseDetailModal } from './components/CaseDetailModal';
import { HearingOutcomeModal } from './components/HearingOutcomeModal';
import { ExcelExportModal, ExcelImportModal } from './components/ExcelModals';
import {
  canAccessAnyMasterManagement,
  canAccessMonthlyReports,
  canCreateCase,
  canDeleteCase,
  canEditCaseIdentity,
  canExportCases,
  canImportCases,
  canInputHearingOutcome,
  canManageDocumentChecklist,
  canUpdateCaseStatus,
  canUpdateLegalRemedy,
} from './lib/permissions';
import type { Hearing, LegalCase } from './types/ipp';

type NavTab = 'dashboard' | 'cases' | 'hearings' | 'services' | 'docs' | 'reports' | 'master' | 'account';

function AppShell() {
  const ipp = useIppData();
  const { authState, activeApproved, isAdmin } = ipp;

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Modals state
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingCase, setEditingCase] = useState<LegalCase | null>(null);
  const [outcomeTarget, setOutcomeTarget] = useState<{ caseItem: LegalCase; hearing?: Hearing } | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportFilteredCases, setExportFilteredCases] = useState<LegalCase[] | null>(null);

  const email = authState.user?.email ?? null;
  const emailVerified = authState.user?.emailVerified ?? false;
  const profile = authState.profile;

  const perms = useMemo(
    () => ({
      isAdmin,
      canCreate: canCreateCase(profile, email, emailVerified),
      canEditIdentity: canEditCaseIdentity(profile, email, emailVerified),
      canInputOutcome: canInputHearingOutcome(profile, email, emailVerified),
      canManageChecklist: canManageDocumentChecklist(profile, email, emailVerified),
      canDelete: canDeleteCase(profile, email, emailVerified),
      canUpdateStatus: canUpdateCaseStatus(profile, email, emailVerified),
      canUpdateRemedy: canUpdateLegalRemedy(profile, email, emailVerified),
      canImport: canImportCases(profile, email, emailVerified),
      canExport: canExportCases(profile, email, emailVerified),
      canReports: canAccessMonthlyReports(profile, email, emailVerified),
      canMaster: canAccessAnyMasterManagement(profile, email, emailVerified),
    }),
    [isAdmin, profile, email, emailVerified]
  );

  const selectedCase = useMemo(
    () => (selectedCaseId ? ipp.cases.find((c) => c.id === selectedCaseId) || null : null),
    [selectedCaseId, ipp.cases]
  );

  // Gate unauthenticated, unregistered, unverified, or non-ACTIVE accounts
  if (!authState.authReady || authState.profileLoading || !activeApproved) {
    return (
      <AuthGate
        authReady={authState.authReady}
        user={authState.user}
        profile={authState.profile}
        profileLoading={authState.profileLoading}
        needsRegistration={authState.needsRegistration}
        onGoogleLogin={ipp.signInWithGoogle}
        onEmailLogin={ipp.signInWithEmail}
        onRegisterEmail={ipp.registerWithEmail}
        onCompleteGoogleReg={ipp.completeGoogleRegistration}
        onSendPasswordReset={ipp.sendPasswordReset}
        onResendVerification={ipp.resendVerificationEmail}
        onReloadUser={ipp.reloadAuthUser}
        onLogout={ipp.logout}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; visible: boolean }[] = [
    { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard, visible: true },
    { id: 'cases', label: 'Database Perkara', icon: FolderKanban, visible: true },
    { id: 'hearings', label: 'Jadwal Sidang', icon: Calendar, visible: true },
    { id: 'services', label: 'Layanan Bantuan', icon: HandHeart, visible: true },
    { id: 'docs', label: 'Dokumentasi', icon: Camera, visible: true },
    { id: 'reports', label: 'Laporan', icon: BarChart3, visible: perms.canReports },
    { id: 'master', label: 'Master Data', icon: Database, visible: perms.canMaster },
    { id: 'account', label: 'Akun & Admin', icon: UserCog, visible: true },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  const appTitle = ipp.settings?.appTitle || 'IPP PKBH FH UNSIKA';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Bar (Clean 3-Zone Contract on Desktop) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:bg-slate-100 rounded-lg min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Buka menu navigasi"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <PkbhLogo className="h-9 w-auto shrink-0" />
              <span className="font-display font-bold text-base tracking-tight text-slate-900">
                {appTitle}
              </span>
            </div>
          </div>

          <nav className="hidden lg:flex items-center gap-4 text-xs font-medium text-slate-600">
            {visibleNav.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-2 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-slate-900 text-slate-900 font-semibold'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold text-slate-900 max-w-[160px] truncate">
                {profile?.fullName || authState.user?.email}
              </div>
              <div className="text-[11px] text-slate-500">{profile?.role || 'ADMIN'}</div>
            </div>
            <button
              type="button"
              onClick={() => void ipp.logout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-2 space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-3 text-sm rounded-lg min-h-[44px] ${
                    activeTab === item.id ? 'bg-slate-900 text-white font-medium' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {/* Password Change Security Reminder Banner */}
      {profile?.mustChangePassword && activeTab !== 'account' && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              Pengingat Keamanan: Akun Anda menggunakan kata sandi awal/reset dari Administrator. Segera ganti kata sandi Anda.
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className="px-3 py-1 bg-amber-900 text-white rounded-md font-medium"
            >
              Ubah Kata Sandi
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {ipp.dataLoading && ipp.cases.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-600">Menyinkronkan data perkara secara real-time dari Cloud Firestore...</p>
          </div>
        ) : (
          <>
            {activeTab === 'dashboard' && (
              <DashboardView
                cases={ipp.activeCases}
                hearings={ipp.hearings}
                checklists={ipp.checklists}
                masterItems={ipp.masterItems}
                settings={ipp.settings}
                canInputOutcome={perms.canInputOutcome}
                onOpenCase={(c) => setSelectedCaseId(c.id)}
                onRecordOutcome={(c, h) => setOutcomeTarget({ caseItem: c, hearing: h })}
                onNavigateTab={(t) => setActiveTab(t)}
              />
            )}

            {activeTab === 'cases' && (
              <CaseListView
                activeCases={ipp.activeCases}
                deletedCases={ipp.deletedCases}
                checklists={ipp.checklists}
                masterItems={ipp.masterItems}
                isAdmin={isAdmin}
                canCreate={perms.canCreate}
                canImport={perms.canImport}
                canExport={perms.canExport}
                onSelectCase={(c) => setSelectedCaseId(c.id)}
                onNewCase={() => setShowCreateModal(true)}
                onOpenImport={() => setShowImportModal(true)}
                onOpenExport={(filtered) => setExportFilteredCases(filtered)}
              />
            )}

            {activeTab === 'hearings' && (
              <HearingsView
                cases={ipp.activeCases}
                hearings={ipp.hearings}
                settings={ipp.settings}
                canInputOutcome={perms.canInputOutcome}
                onSelectCase={(c) => setSelectedCaseId(c.id)}
                onRecordOutcome={(c, h) => setOutcomeTarget({ caseItem: c, hearing: h })}
              />
            )}

            {activeTab === 'services' && (
              <ServicesView
                cases={ipp.activeCases}
                services={ipp.services}
                canInput={perms.canInputOutcome}
                onCreateService={ipp.createLegalAidService}
                onUpdateService={ipp.updateLegalAidService}
              />
            )}

            {activeTab === 'docs' && (
              <DocumentationView
                cases={ipp.activeCases}
                driveToken={ipp.driveToken}
                uploaderName={profile?.fullName || email || ''}
                canUpload={isAdmin || perms.canCreate || perms.canEditIdentity || perms.canInputOutcome}
                canDelete={isAdmin || perms.canDelete || perms.canInputOutcome}
                onConnectDrive={ipp.connectGoogleDrive}
                onDriveExpired={ipp.clearDriveSession}
                onAuditPhoto={(action, targetId, summary) =>
                  ipp.appendAuditLog(action, 'drive_docs', targetId, summary)
                }
              />
            )}

            {activeTab === 'reports' && perms.canReports && (
              <ReportsView
                cases={ipp.activeCases}
                hearings={ipp.hearings}
                checklists={ipp.checklists}
                services={ipp.services}
                masterItems={ipp.masterItems}
                settings={ipp.settings}
              />
            )}

            {activeTab === 'master' && perms.canMaster && (
              <MasterDataView
                masterItems={ipp.masterItems}
                profile={profile}
                email={email}
                emailVerified={emailVerified}
                onCreate={ipp.createMasterDataItem}
                onUpdate={ipp.updateMasterDataItem}
                onDelete={ipp.deleteMasterDataItem}
              />
            )}

            {activeTab === 'account' && (
              <AccountAndAdminView
                profile={profile}
                isAdmin={isAdmin}
                users={ipp.users}
                auditLogs={ipp.auditLogs}
                settings={ipp.settings}
                onChangeOwnPassword={ipp.changeOwnPassword}
                onUpdateUserByAdmin={ipp.updateUserProfileByAdmin}
                onAdminCreateUser={ipp.adminCreateUserBackend}
                onAdminSetPassword={ipp.adminSetUserPasswordBackend}
                onAdminSyncStatus={ipp.adminSyncUserStatusBackend}
                onCheckAdminBackend={ipp.checkAdminBackendStatus}
                onSaveSettings={ipp.saveInstitutionSettings}
                onExportBackup={ipp.exportBackupJson}
                onRestoreBackup={ipp.restoreBackupJson}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 px-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>
            {ipp.settings?.institutionName || 'Pusat Kajian dan Bantuan Hukum (PKBH)'} ·{' '}
            {ipp.settings?.facultyName || 'Fakultas Hukum UNSIKA'}
          </span>
          <span>Single Database · Sinkronisasi Real-Time Android &amp; Web</span>
        </div>
      </footer>

      {/* MODALS */}
      {showCreateModal && (
        <CaseFormModal
          getMasterOptions={ipp.getMasterOptions}
          users={ipp.users}
          onClose={() => setShowCreateModal(false)}
          onSaveCreate={ipp.createCase}
        />
      )}

      {editingCase && (
        <CaseFormModal
          existingCase={editingCase}
          getMasterOptions={ipp.getMasterOptions}
          users={ipp.users}
          onClose={() => setEditingCase(null)}
          onSaveEdit={(updates) => ipp.updateCaseIdentity(editingCase, updates)}
        />
      )}

      {selectedCase && (
        <CaseDetailModal
          caseItem={selectedCase}
          hearings={ipp.hearings}
          checklists={ipp.checklists}
          services={ipp.services}
          masterItems={ipp.masterItems}
          agendaOptions={ipp.getMasterOptions('HEARING_AGENDA')}
          permissions={perms}
          onClose={() => setSelectedCaseId(null)}
          onEditIdentity={() => setEditingCase(selectedCase)}
          onRecordOutcome={(h) => setOutcomeTarget({ caseItem: selectedCase, hearing: h })}
          onScheduleHearing={(payload) => ipp.scheduleHearing(selectedCase, payload)}
          onUpdateStatusAndMinutasi={(payload) => ipp.updateCaseStatusAndMinutasi(selectedCase, payload)}
          onUpdateLegalRemedy={(remedy) => ipp.updateCaseLegalRemedy(selectedCase, remedy)}
          onSoftDelete={() => ipp.softDeleteCase(selectedCase)}
          onRestore={() => ipp.restoreCase(selectedCase)}
          onUpdateChecklist={(docType, cat, req, upd, existing, allowMeta) =>
            ipp.updateChecklistStatus(selectedCase, docType, cat, req, upd, existing, allowMeta)
          }
          onAddCustomChecklist={(payload) => ipp.addCustomChecklistItem(selectedCase, payload)}
          onDeleteChecklist={(existing, stdDoc) =>
            ipp.deleteChecklistItem(selectedCase, existing, stdDoc)
          }
          onCreateService={(payload) => ipp.createLegalAidService(selectedCase, payload)}
          driveToken={ipp.driveToken}
          uploaderName={profile?.fullName || email || ''}
          onConnectDrive={ipp.connectGoogleDrive}
          onDriveExpired={ipp.clearDriveSession}
          onAuditPhoto={(action, targetId, summary) =>
            ipp.appendAuditLog(action, 'drive_docs', targetId, summary)
          }
        />
      )}

      {outcomeTarget && (
        <HearingOutcomeModal
          caseItem={outcomeTarget.caseItem}
          existingHearing={outcomeTarget.hearing}
          checklists={ipp.checklists}
          masterItems={ipp.masterItems}
          agendaOptions={ipp.getMasterOptions('HEARING_AGENDA')}
          onClose={() => setOutcomeTarget(null)}
          onSave={(payload) => ipp.recordHearingOutcome(outcomeTarget.caseItem, payload)}
        />
      )}

      {showImportModal && (
        <ExcelImportModal
          existingCases={ipp.cases}
          existingRegistries={ipp.caseRegistries}
          masterItems={ipp.masterItems}
          profile={profile}
          email={email}
          emailVerified={emailVerified}
          onCreateMasterItem={(cat, val) => ipp.createMasterDataItem(cat, val, false)}
          onImportRows={ipp.importValidatedCases}
          onClose={() => setShowImportModal(false)}
        />
      )}

      {exportFilteredCases && (
        <ExcelExportModal
          activeCases={ipp.activeCases}
          currentFilteredCases={exportFilteredCases}
          checklists={ipp.checklists}
          masterItems={ipp.masterItems}
          onLogExport={(count, scope, format) =>
            ipp.appendAuditLog(
              'EXPORT_CASES',
              'cases',
              'excel_export',
              `Export Excel (${scope}, ${format}): ${count} perkara`
            )
          }
          onClose={() => setExportFilteredCases(null)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
