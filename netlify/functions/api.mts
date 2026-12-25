import fs from 'node:fs';
import path from 'node:path';
import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';

const BOOTSTRAPPED_ADMIN_EMAIL = 'pkbh.unsika20@gmail.com';
const VALID_ROLES = new Set(['ADMIN', 'PETUGAS', 'VIEWER']);
const VALID_STATUSES = new Set(['PENDING', 'ACTIVE', 'DISABLED', 'REJECTED']);
const VALID_CUSTOM_PERMS = new Set([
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
]);

interface FirebaseAppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '../../firebase-applet-config.json'),
  ];
  for (const configPath of candidates) {
    if (fs.existsSync(configPath)) {
      try {
        return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
      } catch {
        // continue checking fallback candidates
      }
    }
  }
  return {};
}

const fileConfig = loadFirebaseConfig();
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || fileConfig.projectId || '';
const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || fileConfig.firestoreDatabaseId || '';

let adminApp: App | null = null;
let adminAuth: Auth | null = null;
let adminDb: Firestore | null = null;
let adminInitMode: 'service-account' | 'adc' | 'unconfigured' = 'unconfigured';

function ensureAdminInitialized(): { auth: Auth; db: Firestore } {
  if (!PROJECT_ID || PROJECT_ID === 'remixed-project-id') {
    throw new Error('Firebase projectId belum terkonfigurasi.');
  }

  if (!adminApp) {
    const existingApps = getApps();
    if (existingApps.length > 0) {
      adminApp = getApp();
    } else {
      const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
      if (rawServiceAccount && rawServiceAccount.startsWith('{')) {
        const parsed = JSON.parse(rawServiceAccount);
        adminApp = initializeApp({
          credential: cert(parsed),
          projectId: PROJECT_ID,
        });
        adminInitMode = 'service-account';
      } else {
        adminApp = initializeApp({
          projectId: PROJECT_ID,
        });
        adminInitMode = 'adc';
      }
    }
  }

  if (!adminAuth) {
    adminAuth = getAuth(adminApp);
  }
  if (!adminDb) {
    adminDb =
      DATABASE_ID && DATABASE_ID !== '(default)' && DATABASE_ID !== 'remixed-firestore-database-id'
        ? getFirestore(adminApp, DATABASE_ID)
        : getFirestore(adminApp);
  }

  return { auth: adminAuth, db: adminDb };
}

function isValidUid(uid: unknown): uid is string {
  return typeof uid === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(uid);
}

function isValidEmail(email: unknown): email is string {
  return (
    typeof email === 'string' &&
    email.length >= 3 &&
    email.length <= 160 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function sanitizeCustomPermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const filtered = input.filter((p): p is string => typeof p === 'string' && VALID_CUSTOM_PERMS.has(p));
  return Array.from(new Set(filtered)).slice(0, 20);
}

function isPermissionDeniedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('7 PERMISSION_DENIED') ||
    msg.includes('Could not load the default credentials') ||
    msg.includes('insufficient') ||
    msg.includes('auth/insufficient-permission')
  );
}

interface VerifiedAdmin {
  uid: string;
  email: string;
  fullName: string;
}

async function verifyAdminCaller(req: Request): Promise<VerifiedAdmin> {
  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    const err = new Error('Token autentikasi Bearer tidak ditemukan.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    const err = new Error('Token autentikasi kosong.');
    (err as Error & { statusCode?: number }).statusCode = 401;
    throw err;
  }

  const { auth, db } = ensureAdminInitialized();
  const decoded = await auth.verifyIdToken(idToken);
  const email = (decoded.email || '').toLowerCase();
  const emailVerified = decoded.email_verified === true;

  if (!emailVerified) {
    const err = new Error('Email Administrator belum terverifikasi.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return {
      uid: decoded.uid,
      email,
      fullName: decoded.name || 'Administrator PKBH',
    };
  }

  const userSnap = await db.collection('users').doc(decoded.uid).get();
  if (!userSnap.exists) {
    const err = new Error('Profil pengguna tidak ditemukan di Firestore.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }
  const userData = userSnap.data() || {};
  if (userData.accountStatus !== 'ACTIVE' || userData.role !== 'ADMIN') {
    const err = new Error('Akses ditolak: hanya Administrator aktif yang diizinkan.');
    (err as Error & { statusCode?: number }).statusCode = 403;
    throw err;
  }

  return {
    uid: decoded.uid,
    email,
    fullName: typeof userData.fullName === 'string' && userData.fullName ? userData.fullName : email,
  };
}

async function getActiveAdminUids(db: Firestore, fallbackUid: string): Promise<string[]> {
  try {
    const snap = await db
      .collection('users')
      .where('role', '==', 'ADMIN')
      .where('accountStatus', '==', 'ACTIVE')
      .limit(20)
      .get();
    const uids = snap.docs.map((d) => d.id);
    if (!uids.includes(fallbackUid)) uids.push(fallbackUid);
    return uids.slice(0, 20);
  } catch {
    return [fallbackUid];
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const rawCors = process.env.CORS_ORIGINS || '';
  for (const item of rawCors.split(',')) {
    const trimmed = item.trim();
    if (trimmed) allowed.add(trimmed);
  }
  for (const envUrl of [process.env.APP_URL, process.env.URL, process.env.DEPLOY_PRIME_URL]) {
    const trimmed = envUrl?.trim();
    if (trimmed && trimmed.startsWith('http')) {
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // ignore invalid URL
      }
    }
  }
  return allowed;
}

function buildCorsHeaders(req: Request, reqUrl: URL): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowedOrigins = buildAllowedOrigins();
  if (origin && (origin === reqUrl.origin || allowedOrigins.has(origin))) {
    return {
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
  }
  return {};
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders,
    },
  });
}

async function parseJsonBody(req: Request): Promise<Record<string, unknown>> {
  const raw = await req.text();
  if (!raw) return {};
  if (raw.length > 1024 * 1024) {
    const err = new Error('Ukuran payload melebihi batas 1 MB.');
    (err as Error & { statusCode?: number }).statusCode = 413;
    throw err;
  }
  const parsed = JSON.parse(raw);
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
}

async function handleAdminStatus(req: Request, corsHeaders: Record<string, string>): Promise<Response> {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();
    await auth.getUser(caller.uid);
    await db.collection('settings').limit(1).get();
    return jsonResponse(
      {
        ready: true,
        mode: adminInitMode,
        projectId: PROJECT_ID,
        databaseId: DATABASE_ID,
        callerUid: caller.uid,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403) {
      return jsonResponse({ ready: false, error: (err as Error).message }, statusCode, corsHeaders);
    }
    if (isPermissionDeniedError(err)) {
      return jsonResponse(
        {
          ready: false,
          code: 'IAM_NOT_GRANTED',
          error:
            'Backend Admin SDK belum terkonfigurasi. Tambahkan environment variable FIREBASE_SERVICE_ACCOUNT_JSON pada pengaturan site Netlify.',
        },
        503,
        corsHeaders
      );
    }
    return jsonResponse(
      {
        ready: false,
        error: err instanceof Error ? err.message : 'Gagal memeriksa status Admin SDK.',
      },
      500,
      corsHeaders
    );
  }
}

async function handleCreateAdminUser(req: Request, corsHeaders: Record<string, string>): Promise<Response> {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    const body = await parseJsonBody(req);
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
    const position = typeof body.position === 'string' ? body.position.trim().slice(0, 80) : '';
    const role = typeof body.role === 'string' && VALID_ROLES.has(body.role) ? body.role : 'VIEWER';
    const accountStatus =
      typeof body.accountStatus === 'string' && VALID_STATUSES.has(body.accountStatus)
        ? body.accountStatus
        : 'ACTIVE';
    const customPermissions = sanitizeCustomPermissions(body.customPermissions);

    if (!fullName || fullName.length > 120) {
      return jsonResponse({ error: 'Nama lengkap wajib diisi (maksimal 120 karakter).' }, 400, corsHeaders);
    }
    if (!isValidEmail(email)) {
      return jsonResponse({ error: 'Format email tidak valid.' }, 400, corsHeaders);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Kata sandi wajib minimal 6 karakter (maks. 128 karakter).' }, 400, corsHeaders);
    }

    const userRecord = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
      disabled: accountStatus === 'DISABLED' || accountStatus === 'REJECTED',
    });

    const uid = userRecord.uid;
    try {
      const adminUids = await getActiveAdminUids(db, caller.uid);
      if (role === 'ADMIN' && accountStatus === 'ACTIVE' && !adminUids.includes(uid)) {
        adminUids.push(uid);
      }

      const profileDoc = {
        userId: uid,
        fullName,
        email,
        phone,
        position:
          position || (role === 'ADMIN' ? 'Administrator' : role === 'PETUGAS' ? 'Advokat / Petugas' : 'Anggota PKBH'),
        role,
        requestedRole: role,
        accountStatus,
        adminUids: adminUids.slice(0, 20),
        customPermissions,
        createdByAdmin: true,
        createdByAdminUid: caller.uid,
        mustChangePassword: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await db.collection('users').doc(uid).set(profileDoc);

      await db.collection('audit_logs').add({
        actorUid: caller.uid,
        actorName: caller.fullName,
        actorRole: 'ADMIN',
        action: 'ADMIN_CREATE_USER',
        targetCollection: 'users',
        targetId: uid,
        summary: `Administrator membuat akun baru: ${fullName} (${email}) [${role} / ${accountStatus}]`,
        adminUids: adminUids.slice(0, 20),
        createdAt: FieldValue.serverTimestamp(),
      });

      return jsonResponse(
        {
          success: true,
          uid,
          email,
          fullName,
          role,
          accountStatus,
          customPermissions,
          createdByAdmin: true,
          mustChangePassword: true,
        },
        201,
        corsHeaders
      );
    } catch (firestoreErr) {
      await auth.deleteUser(uid).catch(() => undefined);
      throw firestoreErr;
    }
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403 || statusCode === 413) {
      return jsonResponse({ error: (err as Error).message }, statusCode, corsHeaders);
    }
    const errCode = (err as { code?: string }).code || '';
    if (errCode === 'auth/email-already-exists') {
      return jsonResponse({ error: 'Email sudah terdaftar pada Firebase Authentication.' }, 409, corsHeaders);
    }
    if (isPermissionDeniedError(err)) {
      return jsonResponse(
        {
          code: 'IAM_NOT_GRANTED',
          error:
            'Pembuatan akun gagal karena FIREBASE_SERVICE_ACCOUNT_JSON belum terkonfigurasi atau tidak memiliki izin IAM.',
        },
        503,
        corsHeaders
      );
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.' },
      500,
      corsHeaders
    );
  }
}

async function handleSetUserPassword(
  req: Request,
  uid: string,
  corsHeaders: Record<string, string>
): Promise<Response> {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    if (!isValidUid(uid)) {
      return jsonResponse({ error: 'UID pengguna tidak valid.' }, 400, corsHeaders);
    }

    const body = await parseJsonBody(req);
    const newPassword =
      typeof body.newPassword === 'string'
        ? body.newPassword
        : typeof body.password === 'string'
          ? body.password
          : '';
    if (newPassword.length < 6 || newPassword.length > 128) {
      return jsonResponse({ error: 'Kata sandi baru wajib minimal 6 karakter.' }, 400, corsHeaders);
    }

    await auth.updateUser(uid, { password: newPassword });

    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const targetName = userSnap.exists ? String(userSnap.data()?.fullName || uid) : uid;
    if (userSnap.exists) {
      await userRef.update({
        mustChangePassword: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const adminUids = await getActiveAdminUids(db, caller.uid);
    await db.collection('audit_logs').add({
      actorUid: caller.uid,
      actorName: caller.fullName,
      actorRole: 'ADMIN',
      action: 'ADMIN_SET_PASSWORD',
      targetCollection: 'users',
      targetId: uid,
      summary: `Administrator menetapkan kata sandi baru untuk akun ${targetName} (wajib ganti sandi saat login).`,
      adminUids,
      createdAt: FieldValue.serverTimestamp(),
    });

    return jsonResponse({ success: true, uid, mustChangePassword: true }, 200, corsHeaders);
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403 || statusCode === 413) {
      return jsonResponse({ error: (err as Error).message }, statusCode, corsHeaders);
    }
    if (isPermissionDeniedError(err)) {
      return jsonResponse(
        {
          code: 'IAM_NOT_GRANTED',
          error:
            'Pengaturan kata sandi gagal karena FIREBASE_SERVICE_ACCOUNT_JSON belum terkonfigurasi atau tidak memiliki izin IAM.',
        },
        503,
        corsHeaders
      );
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Gagal mengatur kata sandi pengguna.' },
      500,
      corsHeaders
    );
  }
}

async function handleUpdateUserStatus(
  req: Request,
  uid: string,
  corsHeaders: Record<string, string>
): Promise<Response> {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    if (!isValidUid(uid)) {
      return jsonResponse({ error: 'UID pengguna tidak valid.' }, 400, corsHeaders);
    }

    const body = await parseJsonBody(req);
    const accountStatus = typeof body.accountStatus === 'string' ? body.accountStatus : '';
    if (!VALID_STATUSES.has(accountStatus)) {
      return jsonResponse({ error: 'Status akun tidak valid.' }, 400, corsHeaders);
    }

    if (uid === caller.uid && accountStatus !== 'ACTIVE') {
      return jsonResponse({ error: 'Administrator tidak dapat menonaktifkan akunnya sendiri.' }, 400, corsHeaders);
    }

    await auth.updateUser(uid, {
      disabled: accountStatus === 'DISABLED' || accountStatus === 'REJECTED',
    });

    const updates: Record<string, unknown> = {
      accountStatus,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (typeof body.role === 'string' && VALID_ROLES.has(body.role)) {
      updates.role = body.role;
    }
    if (Array.isArray(body.customPermissions)) {
      updates.customPermissions = sanitizeCustomPermissions(body.customPermissions);
    }

    await db.collection('users').doc(uid).update(updates);

    const adminUids = await getActiveAdminUids(db, caller.uid);
    await db.collection('audit_logs').add({
      actorUid: caller.uid,
      actorName: caller.fullName,
      actorRole: 'ADMIN',
      action: 'ADMIN_UPDATE_USER_STATUS',
      targetCollection: 'users',
      targetId: uid,
      summary: `Administrator mengubah status Auth & profil akun ${uid} menjadi ${accountStatus}.`,
      adminUids,
      createdAt: FieldValue.serverTimestamp(),
    });

    return jsonResponse({ success: true, uid, accountStatus }, 200, corsHeaders);
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403 || statusCode === 413) {
      return jsonResponse({ error: (err as Error).message }, statusCode, corsHeaders);
    }
    if (isPermissionDeniedError(err)) {
      return jsonResponse(
        {
          code: 'IAM_NOT_GRANTED',
          error:
            'Sinkronisasi status Auth gagal karena FIREBASE_SERVICE_ACCOUNT_JSON belum terkonfigurasi atau tidak memiliki izin IAM.',
        },
        503,
        corsHeaders
      );
    }
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Gagal memperbarui status akun.' },
      500,
      corsHeaders
    );
  }
}

export default async function handler(req: Request): Promise<Response> {
  const reqUrl = new URL(req.url);
  const corsHeaders = buildCorsHeaders(req, reqUrl);

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const pathname = reqUrl.pathname.replace(/\/+$/, '') || '/';

  if ((pathname === '/api/health' || pathname === '/health') && req.method === 'GET') {
    return jsonResponse(
      {
        ok: true,
        service: 'ipp-pkbh-unsika',
        runtime: 'netlify-functions',
        projectId: PROJECT_ID || null,
        databaseId: DATABASE_ID || '(default)',
      },
      200,
      corsHeaders
    );
  }

  if ((pathname === '/api/admin/status' || pathname === '/admin/status') && req.method === 'GET') {
    return handleAdminStatus(req, corsHeaders);
  }

  if ((pathname === '/api/admin/users' || pathname === '/admin/users') && req.method === 'POST') {
    return handleCreateAdminUser(req, corsHeaders);
  }

  const userActionMatch = pathname.match(/^\/(?:api\/)?admin\/users\/([^/]+)\/(password|status)$/);
  if (userActionMatch) {
    const uid = decodeURIComponent(userActionMatch[1]);
    const action = userActionMatch[2];
    if (action === 'password' && req.method === 'POST') {
      return handleSetUserPassword(req, uid, corsHeaders);
    }
    if (action === 'status' && req.method === 'PATCH') {
      return handleUpdateUserStatus(req, uid, corsHeaders);
    }
  }

  return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404, corsHeaders);
}

export const config = {
  path: [
    '/api/health',
    '/health',
    '/api/admin/status',
    '/admin/status',
    '/api/admin/users',
    '/admin/users',
    '/api/admin/users/*',
    '/admin/users/*',
  ],
};
