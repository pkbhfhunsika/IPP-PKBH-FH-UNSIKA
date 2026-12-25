const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ADMIN_UID = "admin_unsika_1";
const PETUGAS_UID = "petugas_advokat_1";
const VIEWER_UID = "viewer_pimpinan_1";
const PENDING_UID = "pending_user_1";
const OUTSIDER_UID = "outsider_user_1";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

function pastTime(offsetMs = 2000) {
  return new Date(Date.now() - offsetMs);
}

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

async function seedUsers() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const ts = pastTime(10000);
    await db.collection("users").doc(ADMIN_UID).set({
      userId: ADMIN_UID,
      fullName: "Admin PKBH",
      email: "pkbh.unsika20@gmail.com",
      phone: "081200000001",
      position: "Administrator",
      role: "ADMIN",
      requestedRole: "ADMIN",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(PETUGAS_UID).set({
      userId: PETUGAS_UID,
      fullName: "Advokat Contoh",
      email: "advokat@unsika.ac.id",
      phone: "081200000002",
      position: "Advokat",
      role: "PETUGAS",
      requestedRole: "PETUGAS",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(VIEWER_UID).set({
      userId: VIEWER_UID,
      fullName: "Pimpinan PKBH",
      email: "pimpinan@unsika.ac.id",
      phone: "081200000003",
      position: "Ketua PKBH",
      role: "VIEWER",
      requestedRole: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(PENDING_UID).set({
      userId: PENDING_UID,
      fullName: "Calon Paralegal",
      email: "calon@unsika.ac.id",
      phone: "081200000004",
      position: "Paralegal",
      role: "VIEWER",
      requestedRole: "PETUGAS",
      accountStatus: "PENDING",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
  });
}

test("Unauthenticated user cannot read or write any collection", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("cases").get());
  await assertFails(unauthDb.collection("users").doc(ADMIN_UID).get());
  await assertFails(
    unauthDb.collection("cases").doc("case_1").set({
      caseNumber: "1/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "1/PID.B/2026/PNKWG",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Simulasi"],
      authorizedUids: [ADMIN_UID],
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: pastTime(),
      updatedAt: pastTime(),
    })
  );
});

test("User self-registration enforces PENDING VIEWER and blocks privilege escalation", async () => {
  const newDb = testEnv.authenticatedContext("new_user_1", {
    email: "newuser@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const ts = pastTime();

  // Attempt to self-assign ADMIN or ACTIVE must fail
  await assertFails(
    newDb.collection("users").doc("new_user_1").set({
      userId: "new_user_1",
      fullName: "Penyerang",
      email: "newuser@unsika.ac.id",
      role: "ADMIN",
      accountStatus: "ACTIVE",
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Valid registration as PENDING VIEWER succeeds
  await assertSucceeds(
    newDb.collection("users").doc("new_user_1").set({
      userId: "new_user_1",
      fullName: "Paralegal Baru",
      email: "newuser@unsika.ac.id",
      phone: "081234567890",
      position: "Paralegal",
      role: "VIEWER",
      requestedRole: "PETUGAS",
      accountStatus: "PENDING",
      adminUids: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // User cannot escalate own role via update
  await assertFails(
    newDb.collection("users").doc("new_user_1").update({
      role: "ADMIN",
      accountStatus: "ACTIVE",
      updatedAt: pastTime(500),
    })
  );
});

test("Bootstrapped Admin can approve user and Petugas cannot read other users PII", async () => {
  await seedUsers();

  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "pkbh.unsika20@gmail.com",
    email_verified: true,
  }).firestore();
  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Admin can list users and approve PENDING user
  await assertSucceeds(adminDb.collection("users").get());
  await assertSucceeds(
    adminDb.collection("users").doc(PENDING_UID).update({
      role: "PETUGAS",
      accountStatus: "ACTIVE",
      updatedAt: pastTime(500),
    })
  );

  // Petugas cannot read another user's profile or list all users without filter
  await assertFails(petugasDb.collection("users").doc(VIEWER_UID).get());
  await assertFails(petugasDb.collection("users").get());
  // Petugas can read own profile
  await assertSucceeds(petugasDb.collection("users").doc(PETUGAS_UID).get());
});

test("Cases: Petugas creates case + registry, Viewer reads only, Pending/Outsider denied", async () => {
  await seedUsers();
  const ts = pastTime();

  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const viewerDb = testEnv.authenticatedContext(VIEWER_UID, {
    email: "pimpinan@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const pendingDb = testEnv.authenticatedContext(PENDING_UID, {
    email: "calon@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID, {
    email: "outsider@example.com",
    email_verified: true,
  }).firestore();

  const casePayload = {
    caseNumber: "101/Pid.B/2026/PN Kwg",
    normalizedCaseNumber: "101PIDB2026PNKWG",
    court: "PN Karawang",
    caseYear: 2026,
    classification: "Pidana Biasa",
    defendants: ["Budi Santoso alias Ujang (Fiktif)"],
    prosecutors: ["Jaksa Simulasi, S.H."],
    chiefJudge: "Hakim Simulasi, S.H., M.H.",
    memberJudges: [],
    clerk: "Panitera Simulasi, S.H.",
    familyContact: "081299990001",
    assignedUsers: [PETUGAS_UID],
    authorizedUids: [ADMIN_UID, PETUGAS_UID, VIEWER_UID],
    assignedLawyer: "Advokat Contoh",
    caseStage: "PERSIDANGAN",
    caseStatus: "AKTIF",
    assistanceStatus: "DIDAMPINGI",
    createdBy: PETUGAS_UID,
    createdByName: "Advokat Contoh",
    updatedBy: PETUGAS_UID,
    updatedByName: "Advokat Contoh",
    createdAt: ts,
    updatedAt: ts,
  };

  // Pending user cannot create case
  await assertFails(
    pendingDb.collection("cases").doc("case_p").set({
      ...casePayload,
      createdBy: PENDING_UID,
      updatedBy: PENDING_UID,
      authorizedUids: [PENDING_UID],
    })
  );

  // Petugas creates case and registry entry
  await assertSucceeds(petugasDb.collection("cases").doc("case_101").set(casePayload));
  await assertSucceeds(
    petugasDb.collection("case_registry").doc("REG_101PIDB2026PNKWG").set({
      caseId: "case_101",
      normalizedCaseNumber: "101PIDB2026PNKWG",
      caseYear: 2026,
      classification: "Pidana Biasa",
      createdBy: PETUGAS_UID,
      createdAt: ts,
    })
  );

  // Duplicate registry entry update/overwrite fails at rule level
  await assertFails(
    petugasDb.collection("case_registry").doc("REG_101PIDB2026PNKWG").set({
      caseId: "case_102",
      normalizedCaseNumber: "101PIDB2026PNKWG",
      caseYear: 2026,
      classification: "Pidana Biasa",
      createdBy: PETUGAS_UID,
      createdAt: pastTime(500),
    })
  );

  // Viewer can list using array-contains authorizedUids and get single doc, but cannot update
  await assertSucceeds(
    viewerDb.collection("cases").where("authorizedUids", "array-contains", VIEWER_UID).get()
  );
  await assertFails(viewerDb.collection("cases").get()); // unfiltered list rejected
  await assertFails(
    viewerDb.collection("cases").doc("case_101").update({
      notes: "Viewer dilarang ubah",
      updatedBy: VIEWER_UID,
      updatedAt: pastTime(500),
    })
  );

  // Petugas can update active case
  await assertSucceeds(
    petugasDb.collection("cases").doc("case_101").update({
      notes: "Catatan perkembangan sidang terbaru",
      updatedBy: PETUGAS_UID,
      updatedByName: "Advokat Contoh",
      updatedAt: pastTime(400),
    })
  );

  // Outsider cannot read single doc, unfiltered collection, or even filtered list
  await assertFails(outsiderDb.collection("cases").doc("case_101").get());
  await assertFails(outsiderDb.collection("cases").get());
  await assertFails(
    outsiderDb.collection("cases").where("authorizedUids", "array-contains", OUTSIDER_UID).get()
  );
});

test("Hearings, Checklists, and Audit Logs enforce parent existence, immutability, and role rules", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "pkbh.unsika20@gmail.com",
    email_verified: true,
  }).firestore();

  // Seed parent case
  await petugasDb.collection("cases").doc("case_101").set({
    caseNumber: "101/Pid.B/2026/PN Kwg",
    normalizedCaseNumber: "101PIDB2026PNKWG",
    caseYear: 2026,
    classification: "Pidana Biasa",
    defendants: ["Terdakwa Simulasi"],
    authorizedUids: [ADMIN_UID, PETUGAS_UID, VIEWER_UID],
    caseStage: "PERSIDANGAN",
    caseStatus: "AKTIF",
    assistanceStatus: "DIDAMPINGI",
    createdBy: PETUGAS_UID,
    updatedBy: PETUGAS_UID,
    createdAt: ts,
    updatedAt: ts,
  });

  // Orphan hearing fails because parent case does not exist
  await assertFails(
    petugasDb.collection("hearings").doc("h_orphan").set({
      caseId: "nonexistent_case",
      caseNumber: "999/Pid.B/2026",
      hearingDate: "2026-12-15",
      hearingAgenda: "Pembacaan dakwaan",
      hearingStatus: "TERJADWAL",
      authorizedUids: [ADMIN_UID, PETUGAS_UID],
      createdBy: PETUGAS_UID,
      updatedBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Valid hearing and checklist succeed
  await assertSucceeds(
    petugasDb.collection("hearings").doc("h_1").set({
      caseId: "case_101",
      caseNumber: "101/Pid.B/2026/PN Kwg",
      defendantsSummary: "Terdakwa Simulasi",
      hearingDate: "2026-12-15",
      hearingTime: "09:00 WIB",
      hearingAgenda: "Pemeriksaan saksi",
      hearingStatus: "TERJADWAL",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, VIEWER_UID],
      createdBy: PETUGAS_UID,
      createdByName: "Advokat Contoh",
      updatedBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  await assertSucceeds(
    petugasDb.collection("document_checklists").doc("chk_1").set({
      caseId: "case_101",
      caseNumber: "101/Pid.B/2026/PN Kwg",
      beneficiaryName: "Terdakwa Simulasi",
      documentType: "Surat Keterangan Tidak Mampu (SKTM)",
      documentCategory: "ADMINISTRASI_BANTUAN_HUKUM",
      requiredStatus: true,
      receiptStatus: "SUDAH_DITERIMA",
      receivedDate: "2026-12-12",
      receivedBy: "Advokat Contoh",
      verificationStatus: "TERVERIFIKASI",
      verifiedBy: "Advokat Contoh",
      verifiedAt: "2026-12-12",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, VIEWER_UID],
      createdBy: PETUGAS_UID,
      updatedBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Audit log is append-only; update and delete fail even for Admin
  await assertSucceeds(
    petugasDb.collection("audit_logs").doc("log_1").set({
      actorUid: PETUGAS_UID,
      actorName: "Advokat Contoh",
      actorRole: "PETUGAS",
      action: "CREATE_CASE",
      targetCollection: "cases",
      targetId: "case_101",
      summary: "Menambahkan perkara simulasi 101",
      adminUids: [ADMIN_UID],
      createdAt: ts,
    })
  );
  await assertFails(adminDb.collection("audit_logs").doc("log_1").update({ summary: "Diubah" }));
  await assertFails(adminDb.collection("audit_logs").doc("log_1").delete());

  // Reject future timestamp
  await assertFails(
    petugasDb.collection("audit_logs").doc("log_future").set({
      actorUid: PETUGAS_UID,
      action: "CREATE_CASE",
      targetCollection: "cases",
      targetId: "case_101",
      summary: "Future",
      createdAt: new Date(Date.now() + 60000),
    })
  );
});

test("Unverified email and PENDING/REJECTED/DISABLED accounts cannot read or write database perkara", async () => {
  await seedUsers();
  const ts = pastTime(5000);

  const UNVERIFIED_ACTIVE_UID = "unverified_active_1";
  const DISABLED_UID = "disabled_user_1";
  const REJECTED_UID = "rejected_user_1";

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    // Even if accountStatus were somehow ACTIVE, unverified email must still be blocked
    await db.collection("users").doc(UNVERIFIED_ACTIVE_UID).set({
      userId: UNVERIFIED_ACTIVE_UID,
      fullName: "Belum Verifikasi Email",
      email: "unverified@unsika.ac.id",
      role: "PETUGAS",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(DISABLED_UID).set({
      userId: DISABLED_UID,
      fullName: "Akun Nonaktif",
      email: "disabled@unsika.ac.id",
      role: "PETUGAS",
      accountStatus: "DISABLED",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(REJECTED_UID).set({
      userId: REJECTED_UID,
      fullName: "Akun Ditolak",
      email: "rejected@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "REJECTED",
      adminUids: [ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("cases").doc("case_202").set({
      caseNumber: "202/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "202PIDB2026PNKWG",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Rahasia"],
      authorizedUids: [ADMIN_UID, UNVERIFIED_ACTIVE_UID, PENDING_UID, DISABLED_UID, REJECTED_UID],
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("master_data").doc("md_1").set({
      category: "CLASSIFICATION",
      value: "Pidana Biasa",
      requiredByDefault: false,
      organizationId: "pkbh_fh_unsika",
      createdBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const unverifiedDb = testEnv.authenticatedContext(UNVERIFIED_ACTIVE_UID, {
    email: "unverified@unsika.ac.id",
    email_verified: false,
  }).firestore();
  const pendingDb = testEnv.authenticatedContext(PENDING_UID, {
    email: "calon@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const disabledDb = testEnv.authenticatedContext(DISABLED_UID, {
    email: "disabled@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const rejectedDb = testEnv.authenticatedContext(REJECTED_UID, {
    email: "rejected@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Unverified email blocked on ALL case & master data reads and writes
  await assertFails(unverifiedDb.collection("cases").doc("case_202").get());
  await assertFails(unverifiedDb.collection("cases").where("authorizedUids", "array-contains", UNVERIFIED_ACTIVE_UID).get());
  await assertFails(unverifiedDb.collection("master_data").where("organizationId", "==", "pkbh_fh_unsika").get());
  await assertFails(
    unverifiedDb.collection("cases").doc("case_202").update({ notes: "Bypass unverified", updatedBy: UNVERIFIED_ACTIVE_UID, updatedAt: pastTime() })
  );

  // Verified PENDING, DISABLED, and REJECTED accounts also blocked on all reads & writes even if UID is in authorizedUids
  for (const [uid, dbCtx] of [
    [PENDING_UID, pendingDb],
    [DISABLED_UID, disabledDb],
    [REJECTED_UID, rejectedDb],
  ]) {
    await assertFails(dbCtx.collection("cases").doc("case_202").get());
    await assertFails(dbCtx.collection("cases").where("authorizedUids", "array-contains", uid).get());
    await assertFails(dbCtx.collection("master_data").where("organizationId", "==", "pkbh_fh_unsika").get());
  }

  // Disabled & rejected users cannot even update their own profile
  await assertFails(disabledDb.collection("users").doc(DISABLED_UID).update({ fullName: "Hack", updatedAt: pastTime() }));
  await assertFails(rejectedDb.collection("users").doc(REJECTED_UID).update({ fullName: "Hack", updatedAt: pastTime() }));
});

test("Password fields cannot be saved to Firestore and promoted Admin can approve/reject/disable users", async () => {
  await seedUsers();
  const ts = pastTime(5000);

  // Reject storing password in /users/{userId}
  const emailRegDb = testEnv.authenticatedContext("email_reg_1", {
    email: "anggota.baru@unsika.ac.id",
    email_verified: false,
  }).firestore();

  await assertFails(
    emailRegDb.collection("users").doc("email_reg_1").set({
      userId: "email_reg_1",
      fullName: "Anggota Baru",
      email: "anggota.baru@unsika.ac.id",
      password: "rahasia123",
      role: "VIEWER",
      accountStatus: "PENDING",
      adminUids: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Valid password-free PENDING profile succeeds even before email verification
  await assertSucceeds(
    emailRegDb.collection("users").doc("email_reg_1").set({
      userId: "email_reg_1",
      fullName: "Anggota Baru",
      email: "anggota.baru@unsika.ac.id",
      phone: "",
      position: "Anggota PKBH FH UNSIKA",
      role: "VIEWER",
      requestedRole: "PETUGAS",
      accountStatus: "PENDING",
      adminUids: [],
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Promoted verified Admin (non-bootstrapped email) can list all users and approve/reject/disable
  const PROMOTED_ADMIN_UID = "promoted_admin_1";
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("users").doc(PROMOTED_ADMIN_UID).set({
      userId: PROMOTED_ADMIN_UID,
      fullName: "Wakil Admin PKBH",
      email: "wakiladmin@unsika.ac.id",
      role: "ADMIN",
      requestedRole: "ADMIN",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID, PROMOTED_ADMIN_UID],
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const promotedAdminDb = testEnv.authenticatedContext(PROMOTED_ADMIN_UID, {
    email: "wakiladmin@unsika.ac.id",
    email_verified: true,
  }).firestore();

  await assertSucceeds(promotedAdminDb.collection("users").get());
  await assertSucceeds(
    promotedAdminDb.collection("users").doc("email_reg_1").update({
      role: "PETUGAS",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID, PROMOTED_ADMIN_UID],
      updatedAt: pastTime(200),
    })
  );
  await assertSucceeds(
    promotedAdminDb.collection("users").doc("email_reg_1").update({
      accountStatus: "DISABLED",
      updatedAt: pastTime(100),
    })
  );
});

test("Minutasi Status and Soft Delete are strictly Admin-only and cannot be forged by Petugas", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "pkbh.unsika20@gmail.com",
    email_verified: true,
  }).firestore();
  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();

  const baseCase = {
    caseNumber: "301/Pid.B/2026/PN Kwg",
    normalizedCaseNumber: "301PIDB2026PNKWG",
    court: "Pengadilan Negeri Karawang",
    caseYear: 2026,
    classification: "Pidana Biasa",
    defendants: ["Terdakwa Uji"],
    authorizedUids: [ADMIN_UID, PETUGAS_UID, VIEWER_UID],
    caseStage: "PERSIDANGAN",
    caseStatus: "AKTIF",
    assistanceStatus: "DIDAMPINGI",
    minutasiStatus: "Belum Minutasi",
    deleted: false,
    createdBy: PETUGAS_UID,
    updatedBy: PETUGAS_UID,
    createdAt: ts,
    updatedAt: ts,
  };

  // Petugas cannot create case directly with Sudah Minutasi or deleted=true
  await assertFails(
    petugasDb.collection("cases").doc("case_forged_min").set({
      ...baseCase,
      minutasiStatus: "Sudah Minutasi",
    })
  );
  await assertFails(
    petugasDb.collection("cases").doc("case_forged_del").set({
      ...baseCase,
      deleted: true,
    })
  );

  // Valid create by Petugas succeeds
  await assertSucceeds(petugasDb.collection("cases").doc("case_301").set(baseCase));

  // Petugas cannot change minutasiStatus or soft-delete
  await assertFails(
    petugasDb.collection("cases").doc("case_301").update({
      minutasiStatus: "Sudah Minutasi",
      minutasiDate: "2026-12-13",
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(500),
    })
  );
  await assertFails(
    petugasDb.collection("cases").doc("case_301").update({
      deleted: true,
      deletedBy: PETUGAS_UID,
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(500),
    })
  );

  // Admin can update Minutasi, revert Minutasi, soft-delete, and restore
  await assertSucceeds(
    adminDb.collection("cases").doc("case_301").update({
      minutasiStatus: "Sudah Minutasi",
      minutasiDate: "2026-12-13",
      minutasiUpdatedBy: ADMIN_UID,
      minutasiUpdatedByName: "Admin PKBH",
      caseStatus: "SELESAI_PENDAMPINGAN",
      caseStage: "MINUTASI",
      updatedBy: ADMIN_UID,
      updatedAt: pastTime(400),
    })
  );
  await assertSucceeds(
    adminDb.collection("cases").doc("case_301").update({
      deleted: true,
      deletedAt: pastTime(300),
      deletedBy: ADMIN_UID,
      deletedByName: "Admin PKBH",
      updatedBy: ADMIN_UID,
      updatedAt: pastTime(300),
    })
  );
  // Petugas blocked from modifying soft-deleted case
  await assertFails(
    petugasDb.collection("cases").doc("case_301").update({
      notes: "Coba ubah perkara terhapus",
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(200),
    })
  );
  // Admin can restore soft-deleted case
  await assertSucceeds(
    adminDb.collection("cases").doc("case_301").update({
      deleted: false,
      deletedAt: null,
      deletedBy: "",
      deletedByName: "",
      updatedBy: ADMIN_UID,
      updatedAt: pastTime(100),
    })
  );
});

test("Custom Master Data permissions scope access strictly by category and block self-elevation", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "pkbh.unsika20@gmail.com",
    email_verified: true,
  }).firestore();
  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Petugas without customPermissions cannot create or edit Master Data
  await assertFails(
    petugasDb.collection("master_data").doc("md_judge_1").set({
      category: "JUDGE",
      value: "Hakim Test, S.H.",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Petugas cannot self-grant customPermissions
  await assertFails(
    petugasDb.collection("users").doc(PETUGAS_UID).update({
      customPermissions: ["MANAGE_MASTER_ALL"],
      updatedAt: pastTime(300),
    })
  );

  // Admin grants MANAGE_MASTER_JUDGE to Petugas
  await assertSucceeds(
    adminDb.collection("users").doc(PETUGAS_UID).update({
      customPermissions: ["MANAGE_MASTER_JUDGE"],
      updatedAt: pastTime(250),
    })
  );

  // Now Petugas can manage JUDGE (including HEARING_AGENDA still denied!)
  await assertSucceeds(
    petugasDb.collection("master_data").doc("md_judge_1").set({
      category: "JUDGE",
      value: "Hakim Test, S.H.",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: PETUGAS_UID,
      updatedBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    petugasDb.collection("master_data").doc("md_judge_1").update({
      category: "JUDGE",
      value: "Hakim Test, S.H., M.H.",
      requiredByDefault: false,
      active: false,
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(150),
    })
  );
  await assertFails(
    petugasDb.collection("master_data").doc("md_agenda_1").set({
      category: "HEARING_AGENDA",
      value: "Agenda Kustom",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Admin grants MANAGE_MASTER_ALL -> Petugas can manage HEARING_AGENDA too
  await assertSucceeds(
    adminDb.collection("users").doc(PETUGAS_UID).update({
      customPermissions: ["MANAGE_MASTER_ALL"],
      updatedAt: pastTime(100),
    })
  );
  await assertSucceeds(
    petugasDb.collection("master_data").doc("md_agenda_1").set({
      category: "HEARING_AGENDA",
      value: "Pembacaan Dakwaan",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
});

test("IMPORT_CASES permission creates cases with empty classification + checklists, without delete/edit/master access", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const IMPORTER_UID = "viewer_importer_1";
  const EXPORT_ONLY_UID = "viewer_exporter_1";

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc(IMPORTER_UID).set({
      userId: IMPORTER_UID,
      fullName: "Staf Import Khusus",
      email: "importer@unsika.ac.id",
      role: "VIEWER",
      requestedRole: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["IMPORT_CASES"],
      createdByAdmin: true,
      createdByAdminUid: ADMIN_UID,
      mustChangePassword: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(EXPORT_ONLY_UID).set({
      userId: EXPORT_ONLY_UID,
      fullName: "Staf Export Khusus",
      email: "exporter@unsika.ac.id",
      role: "VIEWER",
      requestedRole: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["EXPORT_CASES"],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("cases").doc("case_existing_1").set({
      caseNumber: "400/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "400PIDB2026PNKWG",
      court: "Pengadilan Negeri Karawang",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Lama"],
      authorizedUids: [ADMIN_UID, IMPORTER_UID, EXPORT_ONLY_UID],
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      legalRemedyStatus: "Belum Ada Upaya Hukum",
      minutasiStatus: "Belum Minutasi",
      deleted: false,
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const importerDb = testEnv.authenticatedContext(IMPORTER_UID, {
    email: "importer@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const exporterDb = testEnv.authenticatedContext(EXPORT_ONLY_UID, {
    email: "exporter@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Importer can create a case from 6-col template with empty classification + registry + checklist
  await assertSucceeds(
    importerDb.collection("cases").doc("case_imp_1").set({
      caseNumber: "501/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "501PIDB2026PNKWG",
      court: "Pengadilan Negeri Karawang",
      caseYear: 2026,
      classification: "",
      defendants: ["Terdakwa Hasil Import"],
      prosecutors: ["Jaksa A, S.H."],
      chiefJudge: "Hakim A, S.H., M.H.",
      memberJudges: ["Hakim B, S.H."],
      clerk: "Panitera A, S.H.",
      assignedUsers: [IMPORTER_UID],
      authorizedUids: [ADMIN_UID, IMPORTER_UID],
      caseStage: "PENDATAAN_AWAL",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      legalRemedyStatus: "",
      minutasiStatus: "Belum Minutasi",
      deleted: false,
      createdBy: IMPORTER_UID,
      updatedBy: IMPORTER_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    importerDb.collection("case_registry").doc("REG_501PIDB2026PNKWG").set({
      caseId: "case_imp_1",
      normalizedCaseNumber: "501PIDB2026PNKWG",
      caseYear: 2026,
      classification: "",
      createdBy: IMPORTER_UID,
      createdAt: ts,
    })
  );
  await assertSucceeds(
    importerDb.collection("document_checklists").doc("chk_imp_1").set({
      caseId: "case_imp_1",
      caseNumber: "501/Pid.B/2026/PN Kwg",
      beneficiaryName: "Terdakwa Hasil Import",
      documentType: "KTP Terdakwa",
      documentCategory: "ADMINISTRASI_BANTUAN_HUKUM",
      requiredStatus: true,
      receiptStatus: "BELUM_DITERIMA",
      verificationStatus: "BELUM_DICEK",
      authorizedUids: [ADMIN_UID, IMPORTER_UID],
      createdBy: IMPORTER_UID,
      updatedBy: IMPORTER_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Importer CANNOT edit existing case identity, soft-delete, change minutasi/legalRemedy, update/delete master_data, or create checklist master_data
  await assertFails(
    importerDb.collection("cases").doc("case_existing_1").update({
      notes: "Coba ubah perkara tanpa EDIT_CASE_IDENTITY",
      updatedBy: IMPORTER_UID,
      updatedAt: pastTime(200),
    })
  );
  await assertFails(
    importerDb.collection("cases").doc("case_existing_1").update({
      deleted: true,
      deletedBy: IMPORTER_UID,
      updatedBy: IMPORTER_UID,
      updatedAt: pastTime(200),
    })
  );
  await assertFails(
    importerDb.collection("cases").doc("case_existing_1").update({
      legalRemedyStatus: "Proses Banding",
      updatedBy: IMPORTER_UID,
      updatedAt: pastTime(200),
    })
  );
  // Importer CAN create Master Data from imported Excel categories (JUDGE/CLERK/PROSECUTOR)
  await assertSucceeds(
    importerDb.collection("master_data").doc("md_imp_judge").set({
      category: "JUDGE",
      value: "Hakim Dari Excel, S.H.",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: IMPORTER_UID,
      updatedBy: IMPORTER_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(
    importerDb.collection("master_data").doc("md_imp_judge").update({
      value: "Diubah Importer",
      updatedBy: IMPORTER_UID,
      updatedAt: pastTime(200),
    })
  );
  await assertFails(
    importerDb.collection("master_data").doc("md_imp_chk_forbid").set({
      category: "CHECKLIST_ADMIN",
      value: "Checklist Ilegal",
      requiredByDefault: false,
      active: true,
      organizationId: "pkbh_fh_unsika",
      createdBy: IMPORTER_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  // Exporter (EXPORT_CASES only) CANNOT create case or modify existing cases
  await assertFails(
    exporterDb.collection("cases").doc("case_exp_forbid").set({
      caseNumber: "502/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "502PIDB2026PNKWG",
      caseYear: 2026,
      classification: "",
      defendants: ["Terdakwa Dilarang"],
      authorizedUids: [ADMIN_UID, EXPORT_ONLY_UID],
      caseStage: "PENDATAAN_AWAL",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      createdBy: EXPORT_ONLY_UID,
      updatedBy: EXPORT_ONLY_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    exporterDb.collection("audit_logs").doc("log_export_1").set({
      actorUid: EXPORT_ONLY_UID,
      actorName: "Staf Export Khusus",
      actorRole: "VIEWER",
      action: "EXPORT_CASES",
      targetCollection: "cases",
      targetId: "excel_export",
      summary: "Export Excel: 1 perkara",
      adminUids: [ADMIN_UID],
      createdAt: ts,
    })
  );
});

test("Granular permissions (DELETE_CASE, UPDATE_CASE_STATUS, UPDATE_LEGAL_REMEDY) & user mustChangePassword rules", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const REMEDY_UID = "viewer_remedy_1";
  const STATUS_UID = "viewer_status_1";
  const DELETE_UID = "viewer_delete_1";

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc(REMEDY_UID).set({
      userId: REMEDY_UID,
      fullName: "Staf Upaya Hukum",
      email: "remedy@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["UPDATE_LEGAL_REMEDY"],
      createdByAdmin: true,
      mustChangePassword: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(STATUS_UID).set({
      userId: STATUS_UID,
      fullName: "Staf Minutasi",
      email: "status@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["UPDATE_CASE_STATUS"],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(DELETE_UID).set({
      userId: DELETE_UID,
      fullName: "Staf Hapus",
      email: "delete@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["DELETE_CASE"],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("cases").doc("case_perm_1").set({
      caseNumber: "601/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "601PIDB2026PNKWG",
      court: "Pengadilan Negeri Karawang",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Granular"],
      authorizedUids: [ADMIN_UID, REMEDY_UID, STATUS_UID, DELETE_UID],
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      legalRemedyStatus: "Belum Ada Upaya Hukum",
      minutasiStatus: "Belum Minutasi",
      deleted: false,
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const remedyDb = testEnv.authenticatedContext(REMEDY_UID, {
    email: "remedy@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const statusDb = testEnv.authenticatedContext(STATUS_UID, {
    email: "status@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const deleteDb = testEnv.authenticatedContext(DELETE_UID, {
    email: "delete@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Owner can clear mustChangePassword = false, cannot escalate customPermissions or createdByAdmin
  await assertSucceeds(
    remedyDb.collection("users").doc(REMEDY_UID).update({
      mustChangePassword: false,
      updatedAt: pastTime(200),
    })
  );
  await assertFails(
    remedyDb.collection("users").doc(REMEDY_UID).update({
      customPermissions: ["IMPORT_CASES"],
      updatedAt: pastTime(150),
    })
  );

  // UPDATE_LEGAL_REMEDY can update legalRemedyStatus only (fails on minutasi/deleted/identity)
  await assertSucceeds(
    remedyDb.collection("cases").doc("case_perm_1").update({
      legalRemedyStatus: "Proses Banding",
      updatedBy: REMEDY_UID,
      updatedByName: "Staf Upaya Hukum",
      updatedAt: pastTime(150),
    })
  );
  await assertFails(
    remedyDb.collection("cases").doc("case_perm_1").update({
      minutasiStatus: "Sudah Minutasi",
      updatedBy: REMEDY_UID,
      updatedAt: pastTime(140),
    })
  );

  // UPDATE_CASE_STATUS can update minutasi + caseStatus/caseStage
  await assertSucceeds(
    statusDb.collection("cases").doc("case_perm_1").update({
      minutasiStatus: "Sudah Minutasi",
      minutasiDate: "2026-12-15",
      minutasiUpdatedBy: STATUS_UID,
      minutasiUpdatedByName: "Staf Minutasi",
      caseStatus: "SELESAI_PENDAMPINGAN",
      caseStage: "MINUTASI",
      updatedBy: STATUS_UID,
      updatedByName: "Staf Minutasi",
      updatedAt: pastTime(120),
    })
  );

  // DELETE_CASE can soft delete, CANNOT restore (restore is Admin-only)
  await assertSucceeds(
    deleteDb.collection("cases").doc("case_perm_1").update({
      deleted: true,
      deletedAt: pastTime(100),
      deletedBy: DELETE_UID,
      deletedByName: "Staf Hapus",
      updatedBy: DELETE_UID,
      updatedByName: "Staf Hapus",
      updatedAt: pastTime(100),
    })
  );
  await assertFails(
    deleteDb.collection("cases").doc("case_perm_1").update({
      deleted: false,
      deletedAt: null,
      deletedBy: "",
      deletedByName: "",
      updatedBy: DELETE_UID,
      updatedAt: pastTime(50),
    })
  );
});

test("Akun Biasa (PETUGAS) and Akun Izin Khusus (INPUT_HEARING_OUTCOME) can read non-existent hearing IDs, record hearing outcomes, and sync schedules without modifying case identity", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const HEARING_SPEC_UID = "viewer_hearing_spec_1";
  const IMPORTER_ONLY_UID = "viewer_importer_only_2";

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc(HEARING_SPEC_UID).set({
      userId: HEARING_SPEC_UID,
      fullName: "Advokat Izin Sidang",
      email: "adv.meganfahlevi@gmail.com",
      role: "VIEWER",
      requestedRole: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["INPUT_HEARING_OUTCOME"],
      createdByAdmin: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("users").doc(IMPORTER_ONLY_UID).set({
      userId: IMPORTER_ONLY_UID,
      fullName: "Staf Import Saja",
      email: "imp.only@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "ACTIVE",
      adminUids: [ADMIN_UID],
      customPermissions: ["IMPORT_CASES"],
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("cases").doc("case_hearing_1").set({
      caseNumber: "701/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "701PIDB2026PNKWG",
      court: "Pengadilan Negeri Karawang",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Sidang"],
      chiefJudge: "Hakim Ketua, S.H.",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, HEARING_SPEC_UID, IMPORTER_ONLY_UID],
      caseStage: "PENDATAAN_AWAL",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      minutasiStatus: "Belum Minutasi",
      deleted: false,
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("document_checklists").doc("chk_hearing_1").set({
      caseId: "case_hearing_1",
      caseNumber: "701/Pid.B/2026/PN Kwg",
      beneficiaryName: "Terdakwa Sidang",
      documentType: "Dakwaan",
      documentCategory: "DOKUMEN_PERSIDANGAN",
      requiredStatus: true,
      receiptStatus: "BELUM_DITERIMA",
      verificationStatus: "BELUM_DICEK",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, HEARING_SPEC_UID, IMPORTER_ONLY_UID],
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const hearingSpecDb = testEnv.authenticatedContext(HEARING_SPEC_UID, {
    email: "adv.meganfahlevi@gmail.com",
    email_verified: true,
  }).firestore();
  const importOnlyDb = testEnv.authenticatedContext(IMPORTER_ONLY_UID, {
    email: "imp.only@unsika.ac.id",
    email_verified: true,
  }).firestore();

  // Both PETUGAS and INPUT_HEARING_OUTCOME can get() non-existent hearing doc IDs (no resource==null crash)
  await assertSucceeds(
    petugasDb.collection("hearings").doc("HRES_case_hearing_1_nonce1").get()
  );
  await assertSucceeds(
    hearingSpecDb.collection("hearings").doc("HRES_case_hearing_1_nonce2").get()
  );
  await assertSucceeds(
    hearingSpecDb.collection("hearings").doc("HR_case_hearing_1_20261222_123").get()
  );

  // INPUT_HEARING_OUTCOME can record outcome, create next hearing, sync parent case, and update checklist
  await assertSucceeds(
    hearingSpecDb.collection("hearings").doc("HRES_case_hearing_1_nonce2").set({
      caseId: "case_hearing_1",
      caseNumber: "701/Pid.B/2026/PN Kwg",
      defendantsSummary: "Terdakwa Sidang",
      hearingDate: "2026-12-16",
      hearingTime: "09:00 WIB",
      hearingAgenda: "Pembacaan Dakwaan",
      hearingStatus: "TERLAKSANA",
      hearingResult: "Dakwaan telah dibacakan oleh JPU.",
      receivedDocumentTypes: ["Dakwaan"],
      nextHearingDate: "2026-12-23",
      nextHearingAgenda: "Pemeriksaan Saksi",
      chiefJudge: "Hakim Ketua, S.H.",
      clerk: "",
      prosecutor: "",
      assignedOfficer: "Advokat Izin Sidang",
      followUp: "Koordinasi saksi meringankan",
      notes: "",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, HEARING_SPEC_UID],
      createdBy: HEARING_SPEC_UID,
      createdByName: "Advokat Izin Sidang",
      updatedBy: HEARING_SPEC_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    hearingSpecDb.collection("hearings").doc("HR_case_hearing_1_20261223_next").set({
      caseId: "case_hearing_1",
      caseNumber: "701/Pid.B/2026/PN Kwg",
      defendantsSummary: "Terdakwa Sidang",
      hearingDate: "2026-12-23",
      hearingTime: "09:00 WIB",
      hearingAgenda: "Pemeriksaan Saksi",
      hearingStatus: "TERJADWAL",
      hearingResult: "",
      receivedDocumentTypes: [],
      nextHearingDate: "",
      nextHearingAgenda: "",
      chiefJudge: "Hakim Ketua, S.H.",
      clerk: "",
      prosecutor: "",
      assignedOfficer: "Advokat Izin Sidang",
      followUp: "Koordinasi saksi meringankan",
      notes: "",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, HEARING_SPEC_UID],
      createdBy: HEARING_SPEC_UID,
      createdByName: "Advokat Izin Sidang",
      updatedBy: HEARING_SPEC_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    hearingSpecDb.collection("cases").doc("case_hearing_1").update({
      firstHearingDate: "2026-12-16",
      lastHearingDate: "2026-12-16",
      lastHearingAgenda: "Pembacaan Dakwaan",
      lastHearingResult: "Dakwaan telah dibacakan oleh JPU.",
      nextHearingDate: "2026-12-23",
      nextHearingTime: "09:00 WIB",
      nextHearingAgenda: "Pemeriksaan Saksi",
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      followUp: "Koordinasi saksi meringankan",
      updatedBy: HEARING_SPEC_UID,
      updatedByName: "Advokat Izin Sidang",
      updatedAt: pastTime(400),
    })
  );
  await assertSucceeds(
    hearingSpecDb.collection("document_checklists").doc("chk_hearing_1").update({
      receiptStatus: "SUDAH_DITERIMA",
      receivedDate: "2026-12-16",
      receivedBy: "Advokat Izin Sidang",
      updatedBy: HEARING_SPEC_UID,
      updatedAt: pastTime(400),
    })
  );

  // PETUGAS (Akun Biasa) can also record hearing outcome and sync schedule
  await assertSucceeds(
    petugasDb.collection("hearings").doc("HRES_case_hearing_1_nonce1").set({
      caseId: "case_hearing_1",
      caseNumber: "701/Pid.B/2026/PN Kwg",
      defendantsSummary: "Terdakwa Sidang",
      hearingDate: "2026-12-23",
      hearingTime: "10:00 WIB",
      hearingAgenda: "Pemeriksaan Saksi",
      hearingStatus: "TERLAKSANA",
      hearingResult: "2 saksi diperiksa",
      receivedDocumentTypes: [],
      nextHearingDate: "2026-12-30",
      nextHearingAgenda: "Pembacaan Tuntutan",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, HEARING_SPEC_UID],
      createdBy: PETUGAS_UID,
      createdByName: "Advokat Contoh",
      updatedBy: PETUGAS_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    petugasDb.collection("cases").doc("case_hearing_1").update({
      lastHearingDate: "2026-12-23",
      lastHearingAgenda: "Pemeriksaan Saksi",
      lastHearingResult: "2 saksi diperiksa",
      nextHearingDate: "2026-12-30",
      nextHearingTime: "10:00 WIB",
      nextHearingAgenda: "Pembacaan Tuntutan",
      updatedBy: PETUGAS_UID,
      updatedByName: "Advokat Contoh",
      updatedAt: pastTime(300),
    })
  );

  // INPUT_HEARING_OUTCOME alone CANNOT edit identity fields, minutasi, or finish status
  await assertFails(
    hearingSpecDb.collection("cases").doc("case_hearing_1").update({
      defendants: ["Terdakwa Diubah Ilegal"],
      updatedBy: HEARING_SPEC_UID,
      updatedAt: pastTime(200),
    })
  );
  await assertFails(
    hearingSpecDb.collection("cases").doc("case_hearing_1").update({
      caseStatus: "SELESAI_PENDAMPINGAN",
      updatedBy: HEARING_SPEC_UID,
      updatedAt: pastTime(200),
    })
  );

  // IMPORT_CASES only user CANNOT create hearings or update hearing sync fields
  await assertFails(
    importOnlyDb.collection("hearings").doc("HRES_case_hearing_1_illegal").set({
      caseId: "case_hearing_1",
      caseNumber: "701/Pid.B/2026/PN Kwg",
      hearingDate: "2026-12-16",
      hearingAgenda: "Pembacaan Dakwaan",
      hearingStatus: "TERLAKSANA",
      authorizedUids: [ADMIN_UID, IMPORTER_ONLY_UID],
      createdBy: IMPORTER_ONLY_UID,
      updatedBy: IMPORTER_ONLY_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertFails(
    importOnlyDb.collection("cases").doc("case_hearing_1").update({
      nextHearingDate: "2026-12-25",
      updatedBy: IMPORTER_ONLY_UID,
      updatedAt: pastTime(100),
    })
  );
});

test("MANAGE_DOCUMENT_CHECKLIST allows editing metadata and deleting checklist docs while blocking non-permitted accounts", async () => {
  await seedUsers();
  const ts = pastTime(5000);
  const CHK_MGR_UID = "chk_mgr_spec_1";

  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.collection("users").doc(CHK_MGR_UID).set({
      userId: CHK_MGR_UID,
      fullName: "Staf Checklist Khusus",
      email: "checklist@unsika.ac.id",
      role: "VIEWER",
      accountStatus: "ACTIVE",
      customPermissions: ["MANAGE_DOCUMENT_CHECKLIST"],
      createdByAdmin: true,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("cases").doc("case_chk_1").set({
      caseNumber: "801/Pid.B/2026/PN Kwg",
      normalizedCaseNumber: "801PIDB2026PNKWG",
      court: "Pengadilan Negeri Karawang",
      caseYear: 2026,
      classification: "Pidana Biasa",
      defendants: ["Terdakwa Dokumen"],
      authorizedUids: [ADMIN_UID, PETUGAS_UID, CHK_MGR_UID],
      caseStage: "PERSIDANGAN",
      caseStatus: "AKTIF",
      assistanceStatus: "DIDAMPINGI",
      minutasiStatus: "Belum Minutasi",
      deleted: false,
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
    await db.collection("document_checklists").doc("chk_item_1").set({
      caseId: "case_chk_1",
      caseNumber: "801/Pid.B/2026/PN Kwg",
      beneficiaryName: "Terdakwa Dokumen",
      documentType: "KTP Terdakwa",
      documentCategory: "ADMINISTRASI_BANTUAN_HUKUM",
      documentNumber: "",
      requiredStatus: true,
      receiptStatus: "BELUM_DITERIMA",
      verificationStatus: "BELUM_DICEK",
      notes: "",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, CHK_MGR_UID],
      createdBy: ADMIN_UID,
      updatedBy: ADMIN_UID,
      createdAt: ts,
      updatedAt: ts,
    });
  });

  const petugasDb = testEnv.authenticatedContext(PETUGAS_UID, {
    email: "advokat@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const chkMgrDb = testEnv.authenticatedContext(CHK_MGR_UID, {
    email: "checklist@unsika.ac.id",
    email_verified: true,
  }).firestore();
  const adminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "pkbh.unsika20@gmail.com",
    email_verified: true,
  }).firestore();

  // Regular PETUGAS can toggle receiptStatus, but CANNOT edit documentType/notes, delete checklist, or modify removedStandardChecklists
  await assertSucceeds(
    petugasDb.collection("document_checklists").doc("chk_item_1").update({
      receiptStatus: "SUDAH_DITERIMA",
      receivedDate: "2026-12-16",
      receivedBy: "Advokat Contoh",
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(400),
    })
  );
  await assertFails(
    petugasDb.collection("document_checklists").doc("chk_item_1").update({
      documentType: "Diubah Petugas Biasa",
      updatedBy: PETUGAS_UID,
      updatedAt: pastTime(350),
    })
  );
  await assertFails(
    petugasDb.collection("document_checklists").doc("chk_item_1").delete()
  );
  await assertFails(
    petugasDb.collection("cases").doc("case_chk_1").update({
      removedStandardChecklists: ["Putusan"],
      updatedBy: PETUGAS_UID,
      updatedByName: "Advokat Contoh",
      updatedAt: pastTime(350),
    })
  );

  // Special-permission user (MANAGE_DOCUMENT_CHECKLIST) CAN edit checklist metadata, add custom doc, update removedStandardChecklists, and delete checklist doc
  await assertSucceeds(
    chkMgrDb.collection("document_checklists").doc("chk_item_1").update({
      documentType: "KTP Terdakwa (Legalisir)",
      documentNumber: "3215-KTP-99",
      notes: "Sudah dicocokkan dengan asli",
      updatedBy: CHK_MGR_UID,
      updatedAt: pastTime(300),
    })
  );
  await assertSucceeds(
    chkMgrDb.collection("cases").doc("case_chk_1").update({
      removedStandardChecklists: ["Putusan"],
      updatedBy: CHK_MGR_UID,
      updatedByName: "Staf Checklist Khusus",
      updatedAt: pastTime(250),
    })
  );
  await assertSucceeds(
    chkMgrDb.collection("document_checklists").doc("chk_item_custom").set({
      caseId: "case_chk_1",
      caseNumber: "801/Pid.B/2026/PN Kwg",
      beneficiaryName: "Terdakwa Dokumen",
      documentType: "Surat Kuasa Khusus",
      documentCategory: "ADMINISTRASI_BANTUAN_HUKUM",
      documentNumber: "",
      requiredStatus: true,
      receiptStatus: "BELUM_DICEK",
      receivedDate: "",
      receivedBy: "",
      verificationStatus: "BELUM_DICEK",
      verifiedBy: "",
      verifiedAt: "",
      notes: "",
      authorizedUids: [ADMIN_UID, PETUGAS_UID, CHK_MGR_UID],
      createdBy: CHK_MGR_UID,
      updatedBy: CHK_MGR_UID,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  await assertSucceeds(
    chkMgrDb.collection("document_checklists").doc("chk_item_1").delete()
  );

  // MANAGE_DOCUMENT_CHECKLIST alone CANNOT modify case identity fields
  await assertFails(
    chkMgrDb.collection("cases").doc("case_chk_1").update({
      defendants: ["Terdakwa Diubah Ilegal"],
      updatedBy: CHK_MGR_UID,
      updatedAt: pastTime(200),
    })
  );

  // Admin can also delete custom checklist doc
  await assertSucceeds(
    adminDb.collection("document_checklists").doc("chk_item_custom").delete()
  );
});



