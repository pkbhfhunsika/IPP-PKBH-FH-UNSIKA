import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  LOCKED_COURT_NAME,
  ORGANIZATION_ID,
  type AccountStatus,
  type AuditLog,
  type CaseRegistryEntry,
  type CaseStage,
  type CaseStatus,
  type CustomPermission,
  type DocumentCategory,
  type DocumentChecklist,
  type Hearing,
  type HearingStatus,
  type InstitutionSettings,
  type LegalAidService,
  type LegalCase,
  type MasterDataCategory,
  type MasterDataItem,
  type ReceiptStatus,
  type ServiceStatus,
  type UserProfile,
  type UserRole,
  type VerificationStatus,
} from '../types/ipp';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildCaseRegistryId,
  generateDocId,
  getExpectedStandardChecklists,
  isDuplicateCase,
  normalizeCaseNumber,
  sanitizeFirestoreId,
  timestampToMillis,
  todayIsoWib,
} from '../lib/caseUtils';
import { isActiveApprovedUser, isAdminUser, isBootstrappedAdmin } from '../lib/permissions';
import type { ParsedImportRow } from '../lib/excelUtils';
import {
  DRIVE_SCOPES,
  clearDriveAccessToken,
  requestDriveAccessToken,
  setDriveAccessToken,
} from '../lib/googleDrive';

export interface AuthState {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  profileLoading: boolean;
  needsRegistration: boolean;
}

export function useIppData() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [needsRegistration, setNeedsRegistration] = useState(false);

  const [cases, setCases] = useState<LegalCase[]>([]);
  const [caseRegistries, setCaseRegistries] = useState<CaseRegistryEntry[]>([]);
  const [hearings, setHearings] = useState<Hearing[]>([]);
  const [checklists, setChecklists] = useState<DocumentChecklist[]>([]);
  const [services, setServices] = useState<LegalAidService[]>([]);
  const [masterItems, setMasterItems] = useState<MasterDataItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<InstitutionSettings | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [driveToken, setDriveToken] = useState<string | null>(null);

  // 1. Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (!u) {
        setProfile(null);
        setProfileLoading(false);
        setNeedsRegistration(false);
        setCases([]);
        setCaseRegistries([]);
        setHearings([]);
        setChecklists([]);
        setServices([]);
        setMasterItems([]);
        setUsers([]);
        setAuditLogs([]);
        setSettings(null);
        clearDriveAccessToken();
        setDriveToken(null);
      } else {
        setProfileLoading(true);
      }
    });
    return unsub;
  }, []);

  // 2. Own profile listener + Bootstrapped Admin auto-creation
  useEffect(() => {
    if (!authReady || !user) return;
    const userRef = doc(db, 'users', user.uid);
    const unsub = onSnapshot(
      userRef,
      async (snap) => {
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile({ ...data, userId: snap.id });
          setNeedsRegistration(false);
          setProfileLoading(false);
        } else {
          // If bootstrapped admin signs in first time, auto-create ACTIVE ADMIN profile
          if (isBootstrappedAdmin(user.email, user.emailVerified)) {
            try {
              const bootProfile = {
                userId: user.uid,
                fullName: user.displayName || 'Administrator PKBH FH UNSIKA',
                email: (user.email || BOOTSTRAPPED_ADMIN_EMAIL).toLowerCase(),
                phone: '',
                position: 'Administrator',
                role: 'ADMIN' as UserRole,
                requestedRole: 'ADMIN' as UserRole,
                accountStatus: 'ACTIVE' as AccountStatus,
                adminUids: [user.uid],
                customPermissions: [],
                createdByAdmin: false,
                mustChangePassword: false,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              };
              await setDoc(userRef, bootProfile);
              setNeedsRegistration(false);
            } catch (err) {
              handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
            }
          } else {
            setProfile(null);
            setNeedsRegistration(true);
            setProfileLoading(false);
          }
        }
      },
      (err) => {
        setProfileLoading(false);
        handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
      }
    );
    return unsub;
  }, [authReady, user]);

  const email = user?.email ?? null;
  const emailVerified = user?.emailVerified ?? false;
  const uid = user?.uid ?? null;
  const activeApproved = useMemo(
    () => isActiveApprovedUser(profile, email, emailVerified),
    [profile, email, emailVerified]
  );
  const adminFlag = useMemo(
    () => isAdminUser(profile, email, emailVerified),
    [profile, email, emailVerified]
  );

  // 3. Real-time Firestore collections sync (strictly gated on authReady + activeApproved)
  useEffect(() => {
    if (!authReady || !uid || !activeApproved) {
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    // Cases
    const casesQ = adminFlag
      ? query(collection(db, 'cases'), limit(500))
      : query(collection(db, 'cases'), where('authorizedUids', 'array-contains', uid), limit(500));
    unsubs.push(
      onSnapshot(
        casesQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<LegalCase, 'id'>), id: d.id }))
            .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
          setCases(list);
          setDataLoading(false);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'cases')
      )
    );

    // Case Registry (Admin lists all; non-admin queries own created entries + does getDoc during creation)
    const regQ = adminFlag
      ? query(collection(db, 'case_registry'), limit(500))
      : query(collection(db, 'case_registry'), where('createdBy', '==', uid), limit(500));
    unsubs.push(
      onSnapshot(
        regQ,
        (snap) => {
          setCaseRegistries(
            snap.docs.map((d) => ({ ...(d.data() as Omit<CaseRegistryEntry, 'id'>), id: d.id }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'case_registry')
      )
    );

    // Hearings
    const hearingsQ = adminFlag
      ? query(collection(db, 'hearings'), limit(500))
      : query(collection(db, 'hearings'), where('authorizedUids', 'array-contains', uid), limit(500));
    unsubs.push(
      onSnapshot(
        hearingsQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<Hearing, 'id'>), id: d.id }))
            .sort((a, b) => (b.hearingDate || '').localeCompare(a.hearingDate || ''));
          setHearings(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'hearings')
      )
    );

    // Document Checklists
    const chkQ = adminFlag
      ? query(collection(db, 'document_checklists'), limit(500))
      : query(
          collection(db, 'document_checklists'),
          where('authorizedUids', 'array-contains', uid),
          limit(500)
        );
    unsubs.push(
      onSnapshot(
        chkQ,
        (snap) => {
          setChecklists(
            snap.docs.map((d) => ({ ...(d.data() as Omit<DocumentChecklist, 'id'>), id: d.id }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'document_checklists')
      )
    );

    // Legal Aid Services
    const svcQ = adminFlag
      ? query(collection(db, 'legal_aid_services'), limit(500))
      : query(
          collection(db, 'legal_aid_services'),
          where('authorizedUids', 'array-contains', uid),
          limit(500)
        );
    unsubs.push(
      onSnapshot(
        svcQ,
        (snap) => {
          setServices(
            snap.docs.map((d) => ({ ...(d.data() as Omit<LegalAidService, 'id'>), id: d.id }))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'legal_aid_services')
      )
    );

    // Master Data
    const masterQ = query(
      collection(db, 'master_data'),
      where('organizationId', '==', ORGANIZATION_ID),
      limit(500)
    );
    unsubs.push(
      onSnapshot(
        masterQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<MasterDataItem, 'id'>), id: d.id }))
            .sort((a, b) => a.value.localeCompare(b.value, 'id'));
          setMasterItems(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'master_data')
      )
    );

    // Institution Settings
    const settingsQ = query(
      collection(db, 'settings'),
      where('organizationId', '==', ORGANIZATION_ID),
      limit(10)
    );
    unsubs.push(
      onSnapshot(
        settingsQ,
        (snap) => {
          if (!snap.empty) {
            const first = snap.docs[0];
            setSettings({ ...(first.data() as Omit<InstitutionSettings, 'id'>), id: first.id });
          } else {
            setSettings(null);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'settings')
      )
    );

    // Users list (Admin only)
    if (adminFlag) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(200)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ ...(d.data() as UserProfile), userId: d.id }))
              .sort((a, b) => a.fullName.localeCompare(b.fullName, 'id'));
            setUsers(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );
    } else {
      setUsers([]);
    }

    // Audit Logs
    const logsQ = adminFlag
      ? query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(200))
      : query(collection(db, 'audit_logs'), where('actorUid', '==', uid), limit(100));
    unsubs.push(
      onSnapshot(
        logsQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ ...(d.data() as Omit<AuditLog, 'id'>), id: d.id }))
            .sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
          setAuditLogs(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'audit_logs')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, uid, activeApproved, adminFlag]);

  // Helper to get active admin UIDs for audit logs & authorizedUids
  const getAdminUidsForWrite = useCallback((): string[] => {
    const set = new Set<string>();
    if (users.length > 0) {
      for (const u of users) {
        if (u.role === 'ADMIN' && u.accountStatus === 'ACTIVE') set.add(u.userId);
      }
    }
    for (const a of profile?.adminUids || []) {
      set.add(a);
    }
    if (adminFlag && uid) set.add(uid);
    return Array.from(set).slice(0, 20);
  }, [users, profile?.adminUids, adminFlag, uid]);

  const getDefaultAuthorizedUids = useCallback(
    (restrictedAccess?: boolean, assignedUsers?: string[]): string[] => {
      const set = new Set<string>();
      if (uid) set.add(uid);
      for (const a of getAdminUidsForWrite()) set.add(a);
      for (const u of assignedUsers || []) if (u) set.add(u);
      if (!restrictedAccess && users.length > 0) {
        // Include active internal users so non-restricted cases are visible across team members on Web & Android
        for (const u of users) {
          if (u.accountStatus === 'ACTIVE') set.add(u.userId);
        }
      }
      return Array.from(set).slice(0, 50);
    },
    [uid, getAdminUidsForWrite, users]
  );

  const appendAuditLog = useCallback(
    async (action: string, targetCollection: string, targetId: string, summary: string) => {
      if (!uid) return;
      const logId = generateDocId('LOG');
      try {
        await setDoc(doc(db, 'audit_logs', logId), {
          actorUid: uid,
          actorName: profile?.fullName || user?.displayName || email || uid,
          actorRole: profile?.role || (adminFlag ? 'ADMIN' : 'VIEWER'),
          action: action.slice(0, 80),
          targetCollection: targetCollection.slice(0, 60),
          targetId: sanitizeFirestoreId(targetId),
          summary: summary.slice(0, 500),
          adminUids: getAdminUidsForWrite(),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `audit_logs/${logId}`);
      }
    },
    [uid, profile?.fullName, profile?.role, user?.displayName, email, adminFlag, getAdminUidsForWrite]
  );

  // ================= AUTHENTICATION ACTIONS =================
  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    for (const scope of DRIVE_SCOPES) {
      provider.addScope(scope);
    }
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (cred?.accessToken) {
      setDriveAccessToken(cred.accessToken);
      setDriveToken(cred.accessToken);
    }
  }, []);

  const connectGoogleDrive = useCallback(async () => {
    const token = await requestDriveAccessToken();
    setDriveToken(token);
    return token;
  }, []);

  const clearDriveSession = useCallback(() => {
    clearDriveAccessToken();
    setDriveToken(null);
  }, []);

  const signInWithEmail = useCallback(async (emailInput: string, passwordInput: string) => {
    await signInWithEmailAndPassword(auth, emailInput.trim(), passwordInput);
  }, []);

  const registerWithEmail = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      position: string;
      requestedRole: UserRole;
    }) => {
      const cred = await createUserWithEmailAndPassword(
        auth,
        payload.email.trim(),
        payload.password
      );
      await sendEmailVerification(cred.user).catch(() => undefined);
      const newUid = cred.user.uid;
      try {
        await setDoc(doc(db, 'users', newUid), {
          userId: newUid,
          fullName: payload.fullName.trim().slice(0, 120),
          email: payload.email.trim().toLowerCase(),
          phone: payload.phone.trim().slice(0, 30),
          position: payload.position.trim().slice(0, 80),
          role: 'VIEWER',
          requestedRole: payload.requestedRole,
          accountStatus: 'PENDING',
          adminUids: [],
          customPermissions: [],
          createdByAdmin: false,
          mustChangePassword: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${newUid}`);
      }
    },
    []
  );

  const completeGoogleRegistration = useCallback(
    async (payload: {
      fullName: string;
      phone: string;
      position: string;
      requestedRole: UserRole;
    }) => {
      if (!user) throw new Error('Pengguna belum login.');
      try {
        await setDoc(doc(db, 'users', user.uid), {
          userId: user.uid,
          fullName: payload.fullName.trim().slice(0, 120),
          email: (user.email || '').toLowerCase(),
          phone: payload.phone.trim().slice(0, 30),
          position: payload.position.trim().slice(0, 80),
          role: isBootstrappedAdmin(user.email, user.emailVerified) ? 'ADMIN' : 'VIEWER',
          requestedRole: payload.requestedRole,
          accountStatus: isBootstrappedAdmin(user.email, user.emailVerified) ? 'ACTIVE' : 'PENDING',
          adminUids: [],
          customPermissions: [],
          createdByAdmin: false,
          mustChangePassword: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
      }
    },
    [user]
  );

  const sendPasswordReset = useCallback(async (emailInput: string) => {
    await sendPasswordResetEmail(auth, emailInput.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const reloadAuthUser = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    setUser(auth.currentUser);
  }, []);

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!auth.currentUser || !auth.currentUser.email) {
        throw new Error('Akun email/password aktif tidak ditemukan.');
      }
      const cred = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, cred);
      await updatePassword(auth.currentUser, newPassword);
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          mustChangePassword: false,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
      }
    },
    []
  );

  const logout = useCallback(async () => {
    clearDriveAccessToken();
    setDriveToken(null);
    await signOut(auth);
  }, []);

  // ================= CASE CRUD & WORKFLOWS =================
  const createCase = useCallback(
    async (input: {
      caseNumber: string;
      caseYear: number;
      classification: string;
      defendants: string[];
      prosecutors: string[];
      chiefJudge: string;
      memberJudges: string[];
      clerk: string;
      familyContact: string;
      assignedLawyers: string[];
      assignedParalegals: string[];
      indictmentArticles: string;
      prosecutionArticles: string;
      prosecutionDemand: string;
      verdict: string;
      firstHearingDate: string;
      appointmentDate: string;
      verdictDate: string;
      nextHearingDate: string;
      nextHearingTime: string;
      nextHearingAgenda: string;
      assistanceStartDate: string;
      caseStage: CaseStage;
      caseStatus: CaseStatus;
      assistanceStatus: LegalCase['assistanceStatus'];
      legalRemedyStatus: string;
      followUp: string;
      notes: string;
      juvenileDefendant: boolean;
      restrictedAccess: boolean;
      assignedUsers: string[];
    }) => {
      if (!uid) throw new Error('Sesi belum aktif.');
      const cleanNumber = input.caseNumber.trim();
      const normNumber = normalizeCaseNumber(cleanNumber);
      const defs = input.defendants.map((d) => d.trim()).filter(Boolean);
      if (!cleanNumber || defs.length === 0) {
        throw new Error('Nomor Register Perkara dan minimal 1 Terdakwa wajib diisi.');
      }

      if (isDuplicateCase(cleanNumber, defs, cases, caseRegistries)) {
        throw new Error('Duplikat terdeteksi: perkara dengan nomor register dan terdakwa ini sudah ada.');
      }

      const regId = buildCaseRegistryId(cleanNumber, defs);
      // Server-side existence check on case_registry
      const existingReg = await getDoc(doc(db, 'case_registry', regId));
      if (existingReg.exists()) {
        throw new Error('Duplikat database: nomor register dan terdakwa sudah terdaftar di case_registry.');
      }

      const caseId = generateDocId('CASE');
      const authorizedUids = getDefaultAuthorizedUids(input.restrictedAccess, input.assignedUsers);
      const actorName = profile?.fullName || email || uid;

      const batch = writeBatch(db);
      batch.set(doc(db, 'cases', caseId), {
        caseNumber: cleanNumber,
        normalizedCaseNumber: normNumber,
        court: LOCKED_COURT_NAME,
        caseYear: input.caseYear,
        classification: input.classification.trim(),
        defendants: defs,
        prosecutors: input.prosecutors,
        chiefJudge: input.chiefJudge,
        memberJudges: input.memberJudges,
        clerk: input.clerk,
        familyContact: input.familyContact,
        assignedUsers: input.assignedUsers,
        authorizedUids,
        assignedLawyer: input.assignedLawyers[0] || '',
        assignedLawyers: input.assignedLawyers,
        assignedParalegal: input.assignedParalegals[0] || '',
        assignedParalegals: input.assignedParalegals,
        indictmentArticles: input.indictmentArticles,
        prosecutionArticles: input.prosecutionArticles,
        prosecutionDemand: input.prosecutionDemand,
        verdict: input.verdict,
        firstHearingDate: input.firstHearingDate,
        appointmentDate: input.appointmentDate,
        verdictDate: input.verdictDate,
        lastHearingDate: '',
        lastHearingAgenda: '',
        lastHearingResult: '',
        nextHearingDate: input.nextHearingDate,
        nextHearingTime: input.nextHearingTime,
        nextHearingAgenda: input.nextHearingAgenda,
        assistanceStartDate: input.assistanceStartDate,
        caseStage: input.caseStage,
        caseStatus: input.caseStatus,
        assistanceStatus: input.assistanceStatus,
        legalRemedyStatus: input.legalRemedyStatus || 'Belum Ada Upaya Hukum',
        minutasiStatus: 'Belum Minutasi',
        minutasiDate: '',
        minutasiUpdatedBy: '',
        minutasiUpdatedByName: '',
        followUp: input.followUp,
        notes: input.notes,
        removedStandardChecklists: [],
        juvenileDefendant: input.juvenileDefendant,
        restrictedAccess: input.restrictedAccess,
        deleted: false,
        createdBy: uid,
        createdByName: actorName,
        updatedBy: uid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'case_registry', regId), {
        caseId,
        normalizedCaseNumber: normNumber,
        caseYear: input.caseYear,
        classification: input.classification.trim(),
        createdBy: uid,
        createdAt: serverTimestamp(),
      });

      // Seed standard checklist documents
      const standardDocs = getExpectedStandardChecklists(masterItems);
      standardDocs.forEach((std, idx) => {
        const chkId = sanitizeFirestoreId(`CHK_${caseId}_${idx}`);
        batch.set(doc(db, 'document_checklists', chkId), {
          caseId,
          caseNumber: cleanNumber,
          beneficiaryName: defs[0] || '',
          documentType: std.documentType,
          documentCategory: std.documentCategory,
          documentNumber: '',
          requiredStatus: std.requiredStatus,
          receiptStatus: 'BELUM_DITERIMA',
          receivedDate: '',
          receivedBy: '',
          verificationStatus: 'BELUM_DICEK',
          verifiedBy: '',
          verifiedAt: '',
          notes: '',
          authorizedUids,
          createdBy: uid,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      // If nextHearingDate is provided, create initial scheduled hearing
      if (input.nextHearingDate && input.nextHearingAgenda) {
        const hearingId = sanitizeFirestoreId(`HR_${caseId}_${input.nextHearingDate.replace(/-/g, '')}_1`);
        batch.set(doc(db, 'hearings', hearingId), {
          caseId,
          caseNumber: cleanNumber,
          defendantsSummary: defs.join('; ').slice(0, 300),
          hearingDate: input.nextHearingDate,
          hearingTime: input.nextHearingTime || '09:00 WIB',
          hearingAgenda: input.nextHearingAgenda,
          hearingStatus: 'TERJADWAL',
          hearingResult: '',
          receivedDocumentTypes: [],
          nextHearingDate: '',
          nextHearingAgenda: '',
          chiefJudge: input.chiefJudge || '',
          clerk: input.clerk || '',
          prosecutor: input.prosecutors.join('; ').slice(0, 200),
          assignedOfficer: input.assignedLawyers[0] || actorName,
          followUp: input.followUp || '',
          notes: '',
          authorizedUids,
          createdBy: uid,
          createdByName: actorName,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        await appendAuditLog(
          'CREATE_CASE',
          'cases',
          caseId,
          `Menambahkan perkara ${cleanNumber} (${defs.join(', ')})`
        );
        return caseId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `cases/${caseId}`);
      }
    },
    [uid, cases, caseRegistries, getDefaultAuthorizedUids, profile?.fullName, email, masterItems, appendAuditLog]
  );

  const updateCaseIdentity = useCallback(
    async (
      caseItem: LegalCase,
      updates: Partial<LegalCase>
    ) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      const payload: Record<string, unknown> = {
        ...updates,
        court: LOCKED_COURT_NAME,
        updatedBy: uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      };
      if (typeof updates.caseNumber === 'string') {
        payload.normalizedCaseNumber = normalizeCaseNumber(updates.caseNumber);
      }
      if (Array.isArray(updates.assignedLawyers)) {
        payload.assignedLawyer = updates.assignedLawyers[0] || '';
      }
      if (Array.isArray(updates.assignedParalegals)) {
        payload.assignedParalegal = updates.assignedParalegals[0] || '';
      }
      try {
        await updateDoc(doc(db, 'cases', caseItem.id), payload);
        await appendAuditLog(
          'UPDATE_CASE_IDENTITY',
          'cases',
          caseItem.id,
          `Memperbarui identitas/operasional perkara ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cases/${caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  const updateCaseStatusAndMinutasi = useCallback(
    async (
      caseItem: LegalCase,
      payload: {
        caseStage: CaseStage;
        caseStatus: CaseStatus;
        minutasiStatus: string;
        minutasiDate: string;
      }
    ) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      try {
        await updateDoc(doc(db, 'cases', caseItem.id), {
          caseStage: payload.caseStage,
          caseStatus: payload.caseStatus,
          minutasiStatus: payload.minutasiStatus,
          minutasiDate: payload.minutasiStatus === 'Sudah Minutasi' ? payload.minutasiDate || todayIsoWib() : '',
          minutasiUpdatedBy: uid,
          minutasiUpdatedByName: actorName,
          updatedBy: uid,
          updatedByName: actorName,
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'UPDATE_CASE_STATUS',
          'cases',
          caseItem.id,
          `Mengubah status perkara ${caseItem.caseNumber}: ${payload.caseStatus}, ${payload.minutasiStatus}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cases/${caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  const updateCaseLegalRemedy = useCallback(
    async (caseItem: LegalCase, legalRemedyStatus: string) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      try {
        await updateDoc(doc(db, 'cases', caseItem.id), {
          legalRemedyStatus,
          updatedBy: uid,
          updatedByName: actorName,
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'UPDATE_LEGAL_REMEDY',
          'cases',
          caseItem.id,
          `Mengubah status upaya hukum ${caseItem.caseNumber} menjadi "${legalRemedyStatus}"`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cases/${caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  const softDeleteCase = useCallback(
    async (caseItem: LegalCase) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      try {
        await updateDoc(doc(db, 'cases', caseItem.id), {
          deleted: true,
          deletedAt: serverTimestamp(),
          deletedBy: uid,
          deletedByName: actorName,
          updatedBy: uid,
          updatedByName: actorName,
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'DELETE_CASE',
          'cases',
          caseItem.id,
          `Menghapus perkara (soft delete): ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cases/${caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  const restoreCase = useCallback(
    async (caseItem: LegalCase) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      try {
        await updateDoc(doc(db, 'cases', caseItem.id), {
          deleted: false,
          deletedAt: null,
          deletedBy: '',
          deletedByName: '',
          updatedBy: uid,
          updatedByName: actorName,
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'RESTORE_CASE',
          'cases',
          caseItem.id,
          `Memulihkan perkara terhapus: ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cases/${caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  // ================= HEARINGS & OUTCOMES =================
  const recordHearingOutcome = useCallback(
    async (
      caseItem: LegalCase,
      input: {
        existingHearingId?: string;
        hearingDate: string;
        hearingTime: string;
        hearingAgenda: string;
        hearingStatus: HearingStatus;
        hearingResult: string;
        receivedDocumentTypes: string[];
        nextHearingDate: string;
        nextHearingTime: string;
        nextHearingAgenda: string;
        followUp: string;
        notes: string;
      }
    ) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      const authorizedUids = Array.from(new Set([...(caseItem.authorizedUids || []), uid])).slice(0, 50);
      const batch = writeBatch(db);

      const hId = input.existingHearingId || generateDocId(`HRES_${caseItem.id}`);
      const hRef = doc(db, 'hearings', hId);

      if (input.existingHearingId) {
        batch.update(hRef, {
          hearingDate: input.hearingDate,
          hearingTime: input.hearingTime,
          hearingAgenda: input.hearingAgenda,
          hearingStatus: input.hearingStatus,
          hearingResult: input.hearingResult,
          receivedDocumentTypes: input.receivedDocumentTypes,
          nextHearingDate: input.nextHearingDate,
          nextHearingAgenda: input.nextHearingAgenda,
          followUp: input.followUp,
          notes: input.notes,
          authorizedUids,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(hRef, {
          caseId: caseItem.id,
          caseNumber: caseItem.caseNumber,
          defendantsSummary: (caseItem.defendants || []).join('; ').slice(0, 300),
          hearingDate: input.hearingDate,
          hearingTime: input.hearingTime,
          hearingAgenda: input.hearingAgenda,
          hearingStatus: input.hearingStatus,
          hearingResult: input.hearingResult,
          receivedDocumentTypes: input.receivedDocumentTypes,
          nextHearingDate: input.nextHearingDate,
          nextHearingAgenda: input.nextHearingAgenda,
          chiefJudge: caseItem.chiefJudge || '',
          clerk: caseItem.clerk || '',
          prosecutor: (caseItem.prosecutors || []).join('; ').slice(0, 200),
          assignedOfficer: actorName,
          followUp: input.followUp,
          notes: input.notes,
          authorizedUids,
          createdBy: uid,
          createdByName: actorName,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // If next hearing scheduled, add/create next hearing row
      if (input.nextHearingDate && input.nextHearingAgenda) {
        const nextId = sanitizeFirestoreId(
          `HR_${caseItem.id}_${input.nextHearingDate.replace(/-/g, '')}_${Date.now().toString().slice(-4)}`
        );
        batch.set(doc(db, 'hearings', nextId), {
          caseId: caseItem.id,
          caseNumber: caseItem.caseNumber,
          defendantsSummary: (caseItem.defendants || []).join('; ').slice(0, 300),
          hearingDate: input.nextHearingDate,
          hearingTime: input.nextHearingTime || '09:00 WIB',
          hearingAgenda: input.nextHearingAgenda,
          hearingStatus: 'TERJADWAL',
          hearingResult: '',
          receivedDocumentTypes: [],
          nextHearingDate: '',
          nextHearingAgenda: '',
          chiefJudge: caseItem.chiefJudge || '',
          clerk: caseItem.clerk || '',
          prosecutor: (caseItem.prosecutors || []).join('; ').slice(0, 200),
          assignedOfficer: actorName,
          followUp: input.followUp,
          notes: '',
          authorizedUids,
          createdBy: uid,
          createdByName: actorName,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      // Sync parent case fields (strictly within INPUT_HEARING_OUTCOME allowed fields!)
      const nextStage: CaseStage =
        caseItem.caseStage === 'PENDATAAN_AWAL' ? 'PERSIDANGAN' : caseItem.caseStage;
      batch.update(doc(db, 'cases', caseItem.id), {
        firstHearingDate: caseItem.firstHearingDate || input.hearingDate,
        lastHearingDate: input.hearingDate,
        lastHearingAgenda: input.hearingAgenda,
        lastHearingResult: input.hearingResult,
        nextHearingDate: input.nextHearingDate,
        nextHearingTime: input.nextHearingTime,
        nextHearingAgenda: input.nextHearingAgenda,
        caseStage: nextStage,
        followUp: input.followUp,
        updatedBy: uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });

      // Mark received checklist documents from hearing outcome
      if (input.receivedDocumentTypes.length > 0) {
        const caseChks = checklists.filter((c) => c.caseId === caseItem.id);
        for (const docType of input.receivedDocumentTypes) {
          const existingChk = caseChks.find(
            (c) => c.documentType.toLowerCase() === docType.toLowerCase()
          );
          if (existingChk) {
            batch.update(doc(db, 'document_checklists', existingChk.id), {
              receiptStatus: 'SUDAH_DITERIMA',
              receivedDate: input.hearingDate,
              receivedBy: actorName,
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            const newChkId = generateDocId(`CHK_${caseItem.id}`);
            batch.set(doc(db, 'document_checklists', newChkId), {
              caseId: caseItem.id,
              caseNumber: caseItem.caseNumber,
              beneficiaryName: (caseItem.defendants || [])[0] || '',
              documentType: docType,
              documentCategory: 'DOKUMEN_PERSIDANGAN',
              documentNumber: '',
              requiredStatus: true,
              receiptStatus: 'SUDAH_DITERIMA',
              receivedDate: input.hearingDate,
              receivedBy: actorName,
              verificationStatus: 'BELUM_DICEK',
              verifiedBy: '',
              verifiedAt: '',
              notes: '',
              authorizedUids,
              createdBy: uid,
              updatedBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      try {
        await batch.commit();
        await appendAuditLog(
          'INPUT_HEARING_OUTCOME',
          'hearings',
          hId,
          `Mencatat hasil sidang ${caseItem.caseNumber} (${input.hearingAgenda}) tgl ${input.hearingDate}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `hearings/${hId}`);
      }
    },
    [uid, profile?.fullName, email, checklists, appendAuditLog]
  );

  const scheduleHearing = useCallback(
    async (
      caseItem: LegalCase,
      input: {
        hearingDate: string;
        hearingTime: string;
        hearingAgenda: string;
        assignedOfficer: string;
        notes: string;
      }
    ) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      const authorizedUids = Array.from(new Set([...(caseItem.authorizedUids || []), uid])).slice(0, 50);
      const hId = generateDocId(`HR_${caseItem.id}`);
      const batch = writeBatch(db);

      batch.set(doc(db, 'hearings', hId), {
        caseId: caseItem.id,
        caseNumber: caseItem.caseNumber,
        defendantsSummary: (caseItem.defendants || []).join('; ').slice(0, 300),
        hearingDate: input.hearingDate,
        hearingTime: input.hearingTime || '09:00 WIB',
        hearingAgenda: input.hearingAgenda,
        hearingStatus: 'TERJADWAL',
        hearingResult: '',
        receivedDocumentTypes: [],
        nextHearingDate: '',
        nextHearingAgenda: '',
        chiefJudge: caseItem.chiefJudge || '',
        clerk: caseItem.clerk || '',
        prosecutor: (caseItem.prosecutors || []).join('; ').slice(0, 200),
        assignedOfficer: input.assignedOfficer || actorName,
        followUp: '',
        notes: input.notes,
        authorizedUids,
        createdBy: uid,
        createdByName: actorName,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, 'cases', caseItem.id), {
        nextHearingDate: input.hearingDate,
        nextHearingTime: input.hearingTime || '09:00 WIB',
        nextHearingAgenda: input.hearingAgenda,
        caseStage: caseItem.caseStage === 'PENDATAAN_AWAL' ? 'PERSIDANGAN' : caseItem.caseStage,
        updatedBy: uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        await appendAuditLog(
          'SCHEDULE_HEARING',
          'hearings',
          hId,
          `Menjadwalkan sidang ${caseItem.caseNumber} tgl ${input.hearingDate} (${input.hearingAgenda})`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `hearings/${hId}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  // ================= DOCUMENT CHECKLISTS =================
  const updateChecklistStatus = useCallback(
    async (
      caseItem: LegalCase,
      documentType: string,
      documentCategory: DocumentCategory,
      requiredStatus: boolean,
      updates: {
        receiptStatus: ReceiptStatus;
        verificationStatus: VerificationStatus;
        documentNumber?: string;
        notes?: string;
      },
      existingItem?: DocumentChecklist,
      allowMetadataEdit?: boolean
    ) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      const authorizedUids = Array.from(new Set([...(caseItem.authorizedUids || []), uid])).slice(0, 50);

      if (existingItem) {
        const payload: Record<string, unknown> = {
          receiptStatus: updates.receiptStatus,
          receivedDate: updates.receiptStatus === 'SUDAH_DITERIMA' ? existingItem.receivedDate || todayIsoWib() : '',
          receivedBy: updates.receiptStatus === 'SUDAH_DITERIMA' ? existingItem.receivedBy || actorName : '',
          verificationStatus: updates.verificationStatus,
          verifiedBy: updates.verificationStatus === 'TERVERIFIKASI' ? actorName : '',
          verifiedAt: updates.verificationStatus === 'TERVERIFIKASI' ? todayIsoWib() : '',
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        };
        if (allowMetadataEdit) {
          if (updates.documentNumber !== undefined) payload.documentNumber = updates.documentNumber;
          if (updates.notes !== undefined) payload.notes = updates.notes;
        }
        try {
          await updateDoc(doc(db, 'document_checklists', existingItem.id), payload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `document_checklists/${existingItem.id}`);
        }
      } else {
        const chkId = generateDocId(`CHK_${caseItem.id}`);
        try {
          await setDoc(doc(db, 'document_checklists', chkId), {
            caseId: caseItem.id,
            caseNumber: caseItem.caseNumber,
            beneficiaryName: (caseItem.defendants || [])[0] || '',
            documentType,
            documentCategory,
            documentNumber: updates.documentNumber || '',
            requiredStatus,
            receiptStatus: updates.receiptStatus,
            receivedDate: updates.receiptStatus === 'SUDAH_DITERIMA' ? todayIsoWib() : '',
            receivedBy: updates.receiptStatus === 'SUDAH_DITERIMA' ? actorName : '',
            verificationStatus: updates.verificationStatus,
            verifiedBy: updates.verificationStatus === 'TERVERIFIKASI' ? actorName : '',
            verifiedAt: updates.verificationStatus === 'TERVERIFIKASI' ? todayIsoWib() : '',
            notes: updates.notes || '',
            authorizedUids,
            createdBy: uid,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `document_checklists/${chkId}`);
        }
      }
    },
    [uid, profile?.fullName, email]
  );

  const addCustomChecklistItem = useCallback(
    async (
      caseItem: LegalCase,
      input: {
        documentType: string;
        documentCategory: DocumentCategory;
        documentNumber: string;
        requiredStatus: boolean;
        notes: string;
      }
    ) => {
      if (!uid) return;
      const authorizedUids = Array.from(new Set([...(caseItem.authorizedUids || []), uid])).slice(0, 50);
      const chkId = generateDocId(`CHK_${caseItem.id}`);
      try {
        await setDoc(doc(db, 'document_checklists', chkId), {
          caseId: caseItem.id,
          caseNumber: caseItem.caseNumber,
          beneficiaryName: (caseItem.defendants || [])[0] || '',
          documentType: input.documentType.trim(),
          documentCategory: input.documentCategory,
          documentNumber: input.documentNumber.trim(),
          requiredStatus: input.requiredStatus,
          receiptStatus: 'BELUM_DITERIMA',
          receivedDate: '',
          receivedBy: '',
          verificationStatus: 'BELUM_DICEK',
          verifiedBy: '',
          verifiedAt: '',
          notes: input.notes.trim(),
          authorizedUids,
          createdBy: uid,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'ADD_CHECKLIST_DOC',
          'document_checklists',
          chkId,
          `Menambah item checklist "${input.documentType}" pada perkara ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `document_checklists/${chkId}`);
      }
    },
    [uid, appendAuditLog]
  );

  const deleteChecklistItem = useCallback(
    async (caseItem: LegalCase, checklistItem?: DocumentChecklist, standardDocType?: string) => {
      if (!uid) return;
      const actorName = profile?.fullName || email || uid;
      try {
        if (checklistItem) {
          await deleteDoc(doc(db, 'document_checklists', checklistItem.id));
        }
        if (standardDocType) {
          const nextRemoved = Array.from(
            new Set([...(caseItem.removedStandardChecklists || []), standardDocType])
          ).slice(0, 30);
          await updateDoc(doc(db, 'cases', caseItem.id), {
            removedStandardChecklists: nextRemoved,
            updatedBy: uid,
            updatedByName: actorName,
            updatedAt: serverTimestamp(),
          });
        }
        await appendAuditLog(
          'DELETE_CHECKLIST_DOC',
          'document_checklists',
          checklistItem?.id || caseItem.id,
          `Menghapus item checklist "${standardDocType || checklistItem?.documentType}" pada ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `document_checklists/${checklistItem?.id || caseItem.id}`);
      }
    },
    [uid, profile?.fullName, email, appendAuditLog]
  );

  // ================= LEGAL AID SERVICES =================
  const createLegalAidService = useCallback(
    async (
      caseItem: LegalCase,
      input: {
        beneficiaryName: string;
        serviceType: string;
        serviceDate: string;
        assignedOfficer: string;
        serviceResult: string;
        serviceStatus: ServiceStatus;
        notes: string;
      }
    ) => {
      if (!uid) return;
      const svcId = generateDocId(`SVC_${caseItem.id}`);
      const authorizedUids = Array.from(new Set([...(caseItem.authorizedUids || []), uid])).slice(0, 50);
      try {
        await setDoc(doc(db, 'legal_aid_services', svcId), {
          caseId: caseItem.id,
          caseNumber: caseItem.caseNumber,
          beneficiaryId: '',
          beneficiaryName: input.beneficiaryName.trim(),
          serviceType: input.serviceType.trim(),
          serviceDate: input.serviceDate,
          assignedOfficer: input.assignedOfficer.trim(),
          serviceResult: input.serviceResult.trim(),
          serviceStatus: input.serviceStatus,
          notes: input.notes.trim(),
          authorizedUids,
          createdBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'CREATE_SERVICE',
          'legal_aid_services',
          svcId,
          `Menambah layanan "${input.serviceType}" untuk ${caseItem.caseNumber}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `legal_aid_services/${svcId}`);
      }
    },
    [uid, appendAuditLog]
  );

  const updateLegalAidService = useCallback(
    async (svc: LegalAidService, updates: Partial<LegalAidService>) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'legal_aid_services', svc.id), {
          ...updates,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `legal_aid_services/${svc.id}`);
      }
    },
    [uid]
  );

  // ================= MASTER DATA =================
  const createMasterDataItem = useCallback(
    async (category: MasterDataCategory, value: string, requiredByDefault = false) => {
      if (!uid) return;
      const itemId = generateDocId(`MD_${category}`);
      try {
        await setDoc(doc(db, 'master_data', itemId), {
          category,
          value: value.trim().slice(0, 160),
          requiredByDefault,
          active: true,
          organizationId: ORGANIZATION_ID,
          createdBy: uid,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'CREATE_MASTER_DATA',
          'master_data',
          itemId,
          `Menambah Master Data [${category}]: ${value.trim()}`
        );
        return itemId;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `master_data/${itemId}`);
      }
    },
    [uid, appendAuditLog]
  );

  const updateMasterDataItem = useCallback(
    async (item: MasterDataItem, updates: { value: string; requiredByDefault: boolean; active: boolean }) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'master_data', item.id), {
          category: item.category,
          value: updates.value.trim().slice(0, 160),
          requiredByDefault: updates.requiredByDefault,
          active: updates.active,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'UPDATE_MASTER_DATA',
          'master_data',
          item.id,
          `Memperbarui Master Data [${item.category}]: ${updates.value.trim()}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `master_data/${item.id}`);
      }
    },
    [uid, appendAuditLog]
  );

  const deleteMasterDataItem = useCallback(
    async (item: MasterDataItem) => {
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'master_data', item.id));
        await appendAuditLog(
          'DELETE_MASTER_DATA',
          'master_data',
          item.id,
          `Menghapus Master Data [${item.category}]: ${item.value}`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `master_data/${item.id}`);
      }
    },
    [uid, appendAuditLog]
  );

  // ================= EXCEL IMPORT BATCH =================
  const importValidatedCases = useCallback(
    async (validRows: ParsedImportRow[]) => {
      if (!uid) throw new Error('Sesi belum aktif.');
      const actorName = profile?.fullName || email || uid;
      const authorizedUids = getDefaultAuthorizedUids(false, []);
      const standardDocs = getExpectedStandardChecklists(masterItems);

      const results: {
        rowNumber: number;
        caseNumber: string;
        defendants: string[];
        result: string;
        note: string;
      }[] = [];

      let importedCount = 0;

      for (const row of validRows) {
        if (row.status !== 'VALID') {
          results.push({
            rowNumber: row.rowNumber,
            caseNumber: row.caseNumber,
            defendants: row.defendants,
            result: row.status === 'DUPLICATE' ? 'DILEWATI (DUPLIKAT)' : 'GAGAL',
            note: row.errors.join('; '),
          });
          continue;
        }

        const regId = buildCaseRegistryId(row.caseNumber, row.defendants);
        const existingReg = await getDoc(doc(db, 'case_registry', regId));
        if (existingReg.exists()) {
          results.push({
            rowNumber: row.rowNumber,
            caseNumber: row.caseNumber,
            defendants: row.defendants,
            result: 'DILEWATI (DUPLIKAT)',
            note: 'Nomor register + terdakwa sudah terdaftar di case_registry.',
          });
          continue;
        }

        const caseId = generateDocId(`IMP_${row.rowNumber}`);
        const batch = writeBatch(db);
        batch.set(doc(db, 'cases', caseId), {
          caseNumber: row.caseNumber,
          normalizedCaseNumber: row.normalizedCaseNumber,
          court: LOCKED_COURT_NAME,
          caseYear: row.caseYear,
          classification: '', // Blank for 6-col template import per WEB_SYNC_DOCUMENTATION
          defendants: row.defendants,
          prosecutors: row.prosecutors,
          chiefJudge: row.chiefJudge,
          memberJudges: row.memberJudges,
          clerk: row.clerk,
          familyContact: '',
          assignedUsers: [uid],
          authorizedUids,
          assignedLawyer: '',
          assignedLawyers: [],
          assignedParalegal: '',
          assignedParalegals: [],
          indictmentArticles: '',
          prosecutionArticles: '',
          prosecutionDemand: '',
          verdict: '',
          firstHearingDate: '',
          appointmentDate: '',
          verdictDate: '',
          lastHearingDate: '',
          lastHearingAgenda: '',
          lastHearingResult: '',
          nextHearingDate: '',
          nextHearingTime: '',
          nextHearingAgenda: '',
          assistanceStartDate: '',
          caseStage: 'PENDATAAN_AWAL',
          caseStatus: 'AKTIF',
          assistanceStatus: 'DIDAMPINGI',
          legalRemedyStatus: '',
          minutasiStatus: 'Belum Minutasi',
          minutasiDate: '',
          minutasiUpdatedBy: '',
          minutasiUpdatedByName: '',
          followUp: '',
          notes: '',
          removedStandardChecklists: [],
          juvenileDefendant: false,
          restrictedAccess: false,
          deleted: false,
          createdBy: uid,
          createdByName: actorName,
          updatedBy: uid,
          updatedByName: actorName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'case_registry', regId), {
          caseId,
          normalizedCaseNumber: row.normalizedCaseNumber,
          caseYear: row.caseYear,
          classification: '',
          createdBy: uid,
          createdAt: serverTimestamp(),
        });

        standardDocs.forEach((std, idx) => {
          const chkId = sanitizeFirestoreId(`CHK_${caseId}_${idx}`);
          batch.set(doc(db, 'document_checklists', chkId), {
            caseId,
            caseNumber: row.caseNumber,
            beneficiaryName: row.defendants[0] || '',
            documentType: std.documentType,
            documentCategory: std.documentCategory,
            documentNumber: '',
            requiredStatus: std.requiredStatus,
            receiptStatus: 'BELUM_DITERIMA',
            receivedDate: '',
            receivedBy: '',
            verificationStatus: 'BELUM_DICEK',
            verifiedBy: '',
            verifiedAt: '',
            notes: '',
            authorizedUids,
            createdBy: uid,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        try {
          await batch.commit();
          importedCount += 1;
          results.push({
            rowNumber: row.rowNumber,
            caseNumber: row.caseNumber,
            defendants: row.defendants,
            result: 'BERHASIL',
            note: `Tersimpan (ID: ${caseId}) · 0 jadwal sidang · ${standardDocs.length} checklist awal.`,
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `cases/${caseId}`);
        }
      }

      if (importedCount > 0) {
        await appendAuditLog(
          'IMPORT_CASES',
          'cases',
          'excel_import',
          `Import Excel: ${importedCount} perkara baru ditambahkan.`
        );
      }
      return { importedCount, results };
    },
    [uid, profile?.fullName, email, getDefaultAuthorizedUids, masterItems, appendAuditLog]
  );

  // ================= INSTITUTION SETTINGS & BACKUP/RESTORE =================
  const saveInstitutionSettings = useCallback(
    async (input: {
      institutionName: string;
      facultyName: string;
      appTitle: string;
      tagline: string;
      logoMonogram: string;
      logoSubtitle: string;
      lastBackupAt?: string;
      lastImportAt?: string;
    }) => {
      if (!uid) return;
      const targetId = settings?.id || 'pkbh_fh_unsika_default';
      try {
        await setDoc(
          doc(db, 'settings', targetId),
          {
            institutionName: input.institutionName.trim(),
            facultyName: input.facultyName.trim(),
            appTitle: input.appTitle.trim(),
            tagline: input.tagline.trim(),
            logoMonogram: input.logoMonogram.trim(),
            logoSubtitle: input.logoSubtitle.trim(),
            lastBackupAt: input.lastBackupAt ?? settings?.lastBackupAt ?? '',
            lastImportAt: input.lastImportAt ?? settings?.lastImportAt ?? '',
            organizationId: ORGANIZATION_ID,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await appendAuditLog(
          'UPDATE_SETTINGS',
          'settings',
          targetId,
          'Memperbarui pengaturan identitas lembaga PKBH FH UNSIKA.'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `settings/${targetId}`);
      }
    },
    [uid, settings, appendAuditLog]
  );

  const exportBackupJson = useCallback(async () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      projectId: 'gen-lang-client-0967135937',
      organizationId: ORGANIZATION_ID,
      cases,
      hearings,
      document_checklists: checklists,
      legal_aid_services: services,
      master_data: masterItems,
      settings,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BACKUP_IPP_PKBH_UNSIKA_${todayIsoWib()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    if (adminFlag && settings) {
      await saveInstitutionSettings({
        institutionName: settings.institutionName,
        facultyName: settings.facultyName,
        appTitle: settings.appTitle,
        tagline: settings.tagline,
        logoMonogram: settings.logoMonogram,
        logoSubtitle: settings.logoSubtitle || '',
        lastBackupAt: todayIsoWib(),
      });
    }
    await appendAuditLog('BACKUP_JSON', 'cases', 'json_backup', `Ekspor Backup JSON (${cases.length} perkara).`);
  }, [cases, hearings, checklists, services, masterItems, settings, adminFlag, saveInstitutionSettings, appendAuditLog]);

  const restoreBackupJson = useCallback(
    async (
      rawJson: {
        cases?: LegalCase[];
        hearings?: Hearing[];
        document_checklists?: DocumentChecklist[];
        legal_aid_services?: LegalAidService[];
      },
      overwriteExisting: boolean
    ) => {
      if (!uid) throw new Error('Sesi belum aktif.');
      const existingCaseIds = new Set(cases.map((c) => c.id));
      let restoredCases = 0;
      let skippedCases = 0;

      for (const c of rawJson.cases || []) {
        if (!c.id || !c.caseNumber) continue;
        const exists = existingCaseIds.has(c.id);
        if (exists && !overwriteExisting) {
          skippedCases += 1;
          continue;
        }
        try {
          await setDoc(doc(db, 'cases', sanitizeFirestoreId(c.id)), {
            ...c,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
          });
          const regId = buildCaseRegistryId(c.caseNumber, c.defendants || []);
          await setDoc(
            doc(db, 'case_registry', regId),
            {
              caseId: sanitizeFirestoreId(c.id),
              normalizedCaseNumber: normalizeCaseNumber(c.caseNumber),
              caseYear: c.caseYear || 2026,
              classification: c.classification || '',
              createdBy: uid,
              createdAt: serverTimestamp(),
            },
            { merge: false }
          ).catch(() => undefined);
          restoredCases += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `cases/${c.id}`);
        }
      }

      await appendAuditLog(
        'RESTORE_JSON',
        'cases',
        'json_restore',
        `Restore JSON: ${restoredCases} perkara dipulihkan, ${skippedCases} dilewati.`
      );
      return { restoredCases, skippedCases };
    },
    [uid, cases, appendAuditLog]
  );

  // ================= ADMIN USER & ROLE MANAGEMENT =================
  const updateUserProfileByAdmin = useCallback(
    async (
      targetUser: UserProfile,
      updates: {
        role: UserRole;
        accountStatus: AccountStatus;
        customPermissions: CustomPermission[];
        fullName?: string;
        phone?: string;
        position?: string;
      }
    ) => {
      if (!uid) return;
      const adminUids = getAdminUidsForWrite();
      if (updates.role === 'ADMIN' && updates.accountStatus === 'ACTIVE' && !adminUids.includes(targetUser.userId)) {
        adminUids.push(targetUser.userId);
      }
      try {
        await updateDoc(doc(db, 'users', targetUser.userId), {
          fullName: updates.fullName ?? targetUser.fullName,
          phone: updates.phone ?? targetUser.phone ?? '',
          position: updates.position ?? targetUser.position ?? '',
          role: updates.role,
          accountStatus: updates.accountStatus,
          customPermissions: updates.customPermissions,
          adminUids: adminUids.slice(0, 20),
          updatedAt: serverTimestamp(),
        });
        await appendAuditLog(
          'UPDATE_USER_ACCESS',
          'users',
          targetUser.userId,
          `Admin memperbarui peran/izin ${targetUser.fullName}: ${updates.role} (${updates.accountStatus}), ${updates.customPermissions.length} izin khusus`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.userId}`);
      }
    },
    [uid, getAdminUidsForWrite, appendAuditLog]
  );

  const callAdminBackend = useCallback(
    async <T,>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown): Promise<T> => {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Token autentikasi tidak tersedia.');
      const res = await fetch(path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json().catch(() => ({}))) as T & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `Request gagal (HTTP ${res.status})`);
      }
      return json;
    },
    []
  );

  const adminCreateUserBackend = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      position: string;
      role: UserRole;
      accountStatus: AccountStatus;
      customPermissions: CustomPermission[];
    }) => {
      return callAdminBackend<{ success: boolean; uid: string }>('/api/admin/users', 'POST', payload);
    },
    [callAdminBackend]
  );

  const adminSetUserPasswordBackend = useCallback(
    async (targetUid: string, newPassword: string) => {
      return callAdminBackend<{ success: boolean }>(`/api/admin/users/${targetUid}/password`, 'POST', {
        newPassword,
      });
    },
    [callAdminBackend]
  );

  const adminSyncUserStatusBackend = useCallback(
    async (targetUid: string, accountStatus: AccountStatus) => {
      return callAdminBackend<{ success: boolean }>(`/api/admin/users/${targetUid}/status`, 'PATCH', {
        accountStatus,
      });
    },
    [callAdminBackend]
  );

  const checkAdminBackendStatus = useCallback(async () => {
    return callAdminBackend<{ ready: boolean; mode?: string; error?: string }>('/api/admin/status', 'GET');
  }, [callAdminBackend]);

  // Helper to get active master options by category
  const getMasterOptions = useCallback(
    (category: MasterDataCategory): string[] => {
      return masterItems
        .filter((m) => m.category === category && m.active !== false)
        .map((m) => m.value);
    },
    [masterItems]
  );

  // Active (non-deleted) cases list
  const activeCases = useMemo(() => cases.filter((c) => c.deleted !== true), [cases]);
  const deletedCases = useMemo(() => cases.filter((c) => c.deleted === true), [cases]);

  // Suppress unused import warning on getDocs if needed later
  void getDocs;

  return {
    authState: {
      authReady,
      user,
      profile,
      profileLoading,
      needsRegistration,
    } as AuthState,
    activeApproved,
    isAdmin: adminFlag,
    dataLoading,
    cases,
    activeCases,
    deletedCases,
    caseRegistries,
    hearings,
    checklists,
    services,
    masterItems,
    users,
    auditLogs,
    settings,
    getMasterOptions,
    // Auth
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    completeGoogleRegistration,
    sendPasswordReset,
    resendVerificationEmail,
    reloadAuthUser,
    changeOwnPassword,
    logout,
    // Cases
    createCase,
    updateCaseIdentity,
    updateCaseStatusAndMinutasi,
    updateCaseLegalRemedy,
    softDeleteCase,
    restoreCase,
    // Hearings & Checklists & Services
    recordHearingOutcome,
    scheduleHearing,
    updateChecklistStatus,
    addCustomChecklistItem,
    deleteChecklistItem,
    createLegalAidService,
    updateLegalAidService,
    // Master & Settings & Excel & Backup
    createMasterDataItem,
    updateMasterDataItem,
    deleteMasterDataItem,
    importValidatedCases,
    saveInstitutionSettings,
    exportBackupJson,
    restoreBackupJson,
    // Users & Admin Backend
    updateUserProfileByAdmin,
    adminCreateUserBackend,
    adminSetUserPasswordBackend,
    adminSyncUserStatusBackend,
    checkAdminBackendStatus,
    appendAuditLog,
    // Google Drive Documentation
    driveToken,
    connectGoogleDrive,
    clearDriveSession,
  };
}
