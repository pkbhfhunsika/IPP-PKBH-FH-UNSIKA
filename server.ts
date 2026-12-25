import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return {};
  }
  try {
    return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
  } catch {
    return {};
  }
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
    throw new Error('Firebase projectId belum terkonfigurasi pada firebase-applet-config.json.');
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
  const authHeader = req.headers.authorization;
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

  const isBootAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL;
  if (isBootAdmin) {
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
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl.startsWith('http')) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // ignore invalid APP_URL
    }
  }
  return allowed;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const allowedOrigins = buildAllowedOrigins();
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const hostOrigin = req.headers.host ? `${req.protocol}://${req.headers.host}` : '';
  if (origin && (origin === hostOrigin || allowedOrigins.has(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get(['/api/health', '/health'], (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'ipp-pkbh-unsika',
    projectId: PROJECT_ID || null,
    databaseId: DATABASE_ID || '(default)',
  });
});

async function handleAdminStatus(req: Request, res: Response) {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();
    // Lightweight verify call to ensure IAM permissions are configured
    await auth.getUser(caller.uid);
    await db.collection('settings').limit(1).get();
    res.json({
      ready: true,
      mode: adminInitMode,
      projectId: PROJECT_ID,
      databaseId: DATABASE_ID,
      callerUid: caller.uid,
    });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403) {
      res.status(statusCode).json({ ready: false, error: (err as Error).message });
      return;
    }
    if (isPermissionDeniedError(err)) {
      res.status(503).json({
        ready: false,
        code: 'IAM_NOT_GRANTED',
        error:
          'Backend Admin SDK belum memiliki izin IAM pada proyek Firebase (roles/firebaseauth.admin dan roles/datastore.user), atau belum terkonfigurasi FIREBASE_SERVICE_ACCOUNT_JSON.',
      });
      return;
    }
    res.status(500).json({
      ready: false,
      error: err instanceof Error ? err.message : 'Gagal memeriksa status Admin SDK.',
    });
  }
}

async function handleCreateAdminUser(req: Request, res: Response) {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    const body = (req.body || {}) as Record<string, unknown>;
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
      res.status(400).json({ error: 'Nama lengkap wajib diisi (maksimal 120 karakter).' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Format email tidak valid.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi wajib minimal 6 karakter (maks. 128 karakter).' });
      return;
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
        position: position || (role === 'ADMIN' ? 'Administrator' : role === 'PETUGAS' ? 'Advokat / Petugas' : 'Anggota PKBH'),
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

      res.status(201).json({
        success: true,
        uid,
        email,
        fullName,
        role,
        accountStatus,
        customPermissions,
        createdByAdmin: true,
        mustChangePassword: true,
      });
    } catch (firestoreErr) {
      // Rollback Auth user if Firestore profile write fails
      await auth.deleteUser(uid).catch(() => undefined);
      throw firestoreErr;
    }
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403) {
      res.status(statusCode).json({ error: (err as Error).message });
      return;
    }
    const errCode = (err as { code?: string }).code || '';
    if (errCode === 'auth/email-already-exists') {
      res.status(409).json({ error: 'Email sudah terdaftar pada Firebase Authentication.' });
      return;
    }
    if (isPermissionDeniedError(err)) {
      res.status(503).json({
        code: 'IAM_NOT_GRANTED',
        error:
          'Pembuatan akun gagal karena backend belum memiliki izin IAM (roles/firebaseauth.admin & roles/datastore.user) atau FIREBASE_SERVICE_ACCOUNT_JSON.',
      });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.',
    });
  }
}

async function handleSetUserPassword(req: Request, res: Response) {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    const uid = req.params.uid;
    if (!isValidUid(uid)) {
      res.status(400).json({ error: 'UID pengguna tidak valid.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : typeof body.password === 'string' ? body.password : '';
    if (newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru wajib minimal 6 karakter.' });
      return;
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

    res.json({ success: true, uid, mustChangePassword: true });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403) {
      res.status(statusCode).json({ error: (err as Error).message });
      return;
    }
    if (isPermissionDeniedError(err)) {
      res.status(503).json({
        code: 'IAM_NOT_GRANTED',
        error:
          'Pengaturan kata sandi gagal karena backend belum memiliki izin IAM (roles/firebaseauth.admin & roles/datastore.user).',
      });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal mengatur kata sandi pengguna.',
    });
  }
}

async function handleUpdateUserStatus(req: Request, res: Response) {
  try {
    const caller = await verifyAdminCaller(req);
    const { auth, db } = ensureAdminInitialized();

    const uid = req.params.uid;
    if (!isValidUid(uid)) {
      res.status(400).json({ error: 'UID pengguna tidak valid.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const accountStatus = typeof body.accountStatus === 'string' ? body.accountStatus : '';
    if (!VALID_STATUSES.has(accountStatus)) {
      res.status(400).json({ error: 'Status akun tidak valid.' });
      return;
    }

    if (uid === caller.uid && accountStatus !== 'ACTIVE') {
      res.status(400).json({ error: 'Administrator tidak dapat menonaktifkan akunnya sendiri.' });
      return;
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

    res.json({ success: true, uid, accountStatus });
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode;
    if (statusCode === 401 || statusCode === 403) {
      res.status(statusCode).json({ error: (err as Error).message });
      return;
    }
    if (isPermissionDeniedError(err)) {
      res.status(503).json({
        code: 'IAM_NOT_GRANTED',
        error:
          'Sinkronisasi status Auth gagal karena backend belum memiliki izin IAM (roles/firebaseauth.admin & roles/datastore.user).',
      });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal memperbarui status akun.',
    });
  }
}

app.get(['/api/admin/status', '/admin/status'], handleAdminStatus);
app.post(['/api/admin/users', '/admin/users'], handleCreateAdminUser);
app.post(['/api/admin/users/:uid/password', '/admin/users/:uid/password'], handleSetUserPassword);
app.patch(['/api/admin/users/:uid/status', '/admin/users/:uid/status'], handleUpdateUserStatus);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`IPP PKBH FH UNSIKA server running on http://0.0.0.0:${port} (project: ${PROJECT_ID})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
