import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { auth } from './firebase';

// Centralized OAuth scopes for Google Workspace integration (least privilege).
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export const DRIVE_ROOT_FOLDER_NAME = 'IPP PKBH FH UNSIKA - Dokumentasi';
const DRIVE_APP_TAG = 'ipp-pkbh-unsika';

export type PhotoCategory =
  | 'SIDANG'
  | 'PENDAMPINGAN'
  | 'KUNJUNGAN'
  | 'DOKUMEN_BUKTI'
  | 'KOORDINASI'
  | 'LAINNYA';

export const PHOTO_CATEGORY_LABELS: Record<PhotoCategory, string> = {
  SIDANG: 'Persidangan',
  PENDAMPINGAN: 'Pendampingan Klien',
  KUNJUNGAN: 'Kunjungan Rutan / Lapas',
  DOKUMEN_BUKTI: 'Dokumen / Bukti',
  KOORDINASI: 'Koordinasi',
  LAINNYA: 'Lainnya',
};

export interface DrivePhotoItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  createdTime: string;
  webViewLink: string;
  thumbnailLink?: string;
  parents?: string[];
  caseId: string;
  caseNumber: string;
  category: PhotoCategory;
  caption: string;
  photoDate: string;
  uploadedBy: string;
}

export interface DriveFolderInfo {
  id: string;
  name: string;
  webViewLink: string;
}

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

// Strictly in-memory token cache (never stored in localStorage / sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedRootFolder: DriveFolderInfo | null = null;

export function setDriveAccessToken(token: string | null): void {
  cachedDriveAccessToken = token && token.trim() ? token.trim() : null;
  if (!cachedDriveAccessToken) {
    cachedRootFolder = null;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedRootFolder = null;
}

export function buildDriveGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}

export async function requestDriveAccessToken(): Promise<string> {
  const provider = buildDriveGoogleProvider();
  const currentUser = auth.currentUser;

  if (!currentUser) {
    const result = await signInWithPopup(auth, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (!cred?.accessToken) {
      throw new Error('Gagal mendapatkan izin akses Google Drive dari popup Google.');
    }
    setDriveAccessToken(cred.accessToken);
    return cred.accessToken;
  }

  const hasGoogleProvider = currentUser.providerData.some((p) => p.providerId === 'google.com');
  try {
    const result = hasGoogleProvider
      ? await reauthenticateWithPopup(currentUser, provider)
      : await linkWithPopup(currentUser, provider);
    const cred = GoogleAuthProvider.credentialFromResult(result);
    if (!cred?.accessToken) {
      throw new Error('Izin akses Google Drive tidak diterima. Silakan coba kembali.');
    }
    setDriveAccessToken(cred.accessToken);
    return cred.accessToken;
  } catch (err) {
    const code = (err as { code?: string }).code || '';
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Jendela otorisasi Google Drive ditutup sebelum selesai.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Popup browser diblokir. Izinkan popup untuk situs ini lalu coba kembali.');
    }
    if (code === 'auth/credential-already-in-use') {
      throw new Error(
        'Akun Google tersebut sudah tertaut ke login lain. Silakan keluar lalu masuk langsung menggunakan akun Google tersebut.'
      );
    }
    if (code === 'auth/user-mismatch') {
      throw new Error(
        'Pilih akun Google yang sama dengan akun yang sedang Anda gunakan untuk login di aplikasi ini.'
      );
    }
    throw err instanceof Error ? err : new Error('Gagal menghubungkan ke Google Drive.');
  }
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function sanitizeFolderName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Tanpa_Nomor').slice(0, 100);
}

async function driveFetch(token: string, url: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearDriveAccessToken();
    throw new DriveAuthError('Sesi Google Drive telah berakhir. Silakan hubungkan kembali Google Drive.', 401);
  }
  if (!res.ok) {
    let message = `Permintaan Google Drive gagal (${res.status}).`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        message = errJson.error.message;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }
  return res;
}

export async function getOrCreateRootFolder(token: string): Promise<DriveFolderInfo> {
  if (cachedRootFolder) return cachedRootFolder;

  const q = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
    `appProperties has { key='app' and value='${DRIVE_APP_TAG}' }`,
    `appProperties has { key='kind' and value='root-folder' }`,
  ].join(' and ');

  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`;
  const searchRes = await driveFetch(token, searchUrl);
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string; webViewLink?: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    const f = searchData.files[0];
    cachedRootFolder = {
      id: f.id,
      name: f.name,
      webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
    };
    return cachedRootFolder;
  }

  const createRes = await driveFetch(
    token,
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: DRIVE_ROOT_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
        appProperties: {
          app: DRIVE_APP_TAG,
          kind: 'root-folder',
        },
      }),
    }
  );
  const created = (await createRes.json()) as { id: string; name: string; webViewLink?: string };
  cachedRootFolder = {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
  return cachedRootFolder;
}

export async function getOrCreateCaseFolder(
  token: string,
  rootFolderId: string,
  caseId: string,
  caseNumber: string
): Promise<DriveFolderInfo> {
  const q = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `trashed = false`,
    `'${escapeDriveQuery(rootFolderId)}' in parents`,
    `appProperties has { key='app' and value='${DRIVE_APP_TAG}' }`,
    `appProperties has { key='kind' and value='case-folder' }`,
    `appProperties has { key='caseId' and value='${escapeDriveQuery(caseId)}' }`,
  ].join(' and ');

  const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`;
  const searchRes = await driveFetch(token, searchUrl);
  const searchData = (await searchRes.json()) as { files?: { id: string; name: string; webViewLink?: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    const f = searchData.files[0];
    return {
      id: f.id,
      name: f.name,
      webViewLink: f.webViewLink || `https://drive.google.com/drive/folders/${f.id}`,
    };
  }

  const createRes = await driveFetch(
    token,
    'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: sanitizeFolderName(caseNumber),
        mimeType: 'application/vnd.google-apps.folder',
        parents: [rootFolderId],
        appProperties: {
          app: DRIVE_APP_TAG,
          kind: 'case-folder',
          caseId,
          caseNumber: caseNumber.slice(0, 80),
        },
      }),
    }
  );
  const created = (await createRes.json()) as { id: string; name: string; webViewLink?: string };
  return {
    id: created.id,
    name: created.name,
    webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
  };
}

interface RawDriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  parents?: string[];
  appProperties?: Record<string, string>;
}

function mapDriveFileToPhoto(f: RawDriveFile): DrivePhotoItem {
  const props = f.appProperties || {};
  const validCategories = Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[];
  const category: PhotoCategory = validCategories.includes(props.category as PhotoCategory)
    ? (props.category as PhotoCategory)
    : 'LAINNYA';
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: Number(f.size || 0),
    createdTime: f.createdTime || '',
    webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    thumbnailLink: f.thumbnailLink,
    parents: f.parents,
    caseId: props.caseId || '',
    caseNumber: props.caseNumber || '-',
    category,
    caption: props.caption || '',
    photoDate: props.photoDate || (f.createdTime ? f.createdTime.slice(0, 10) : ''),
    uploadedBy: props.uploadedBy || '',
  };
}

export async function listDocumentationPhotos(
  token: string,
  caseId?: string
): Promise<DrivePhotoItem[]> {
  const clauses = [
    `trashed = false`,
    `mimeType != 'application/vnd.google-apps.folder'`,
    `appProperties has { key='app' and value='${DRIVE_APP_TAG}' }`,
    `appProperties has { key='kind' and value='photo' }`,
  ];
  if (caseId) {
    clauses.push(`appProperties has { key='caseId' and value='${escapeDriveQuery(caseId)}' }`);
  }

  const fields =
    'files(id,name,mimeType,size,createdTime,webViewLink,thumbnailLink,parents,appProperties)';
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(clauses.join(' and '))}&fields=${encodeURIComponent(fields)}&orderBy=createdTime desc&pageSize=100`;
  const res = await driveFetch(token, url);
  const data = (await res.json()) as { files?: RawDriveFile[] };
  return (data.files || []).map(mapDriveFileToPhoto);
}

export interface UploadPhotoInput {
  file: File;
  caseId: string;
  caseNumber: string;
  category: PhotoCategory;
  caption: string;
  photoDate: string;
  uploadedBy: string;
}

export async function uploadDocumentationPhoto(
  token: string,
  input: UploadPhotoInput
): Promise<{ photo: DrivePhotoItem; rootFolder: DriveFolderInfo; caseFolder: DriveFolderInfo }> {
  const rootFolder = await getOrCreateRootFolder(token);
  const caseFolder = await getOrCreateCaseFolder(token, rootFolder.id, input.caseId, input.caseNumber);

  // Google Drive appProperties values are limited to 124 UTF-8 bytes per key+value.
  const safeCaption = input.caption.trim().slice(0, 90);
  const safeCaseNumber = input.caseNumber.trim().slice(0, 80);
  const safeUploader = input.uploadedBy.trim().slice(0, 70);

  const extMatch = input.file.name.match(/\.[a-zA-Z0-9]{1,8}$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : '.jpg';
  const cleanBase = input.file.name
    .replace(/\.[a-zA-Z0-9]{1,8}$/, '')
    .replace(/[^a-zA-Z0-9._ -]+/g, '_')
    .trim()
    .slice(0, 60);
  const uploadName = `${input.photoDate || 'foto'}_${input.category}_${cleanBase || 'dokumentasi'}${ext}`;

  const metadata = {
    name: uploadName,
    mimeType: input.file.type || 'image/jpeg',
    parents: [caseFolder.id],
    description: input.caption.trim() || `Dokumentasi perkara ${input.caseNumber}`,
    appProperties: {
      app: DRIVE_APP_TAG,
      kind: 'photo',
      caseId: input.caseId.slice(0, 100),
      caseNumber: safeCaseNumber,
      category: input.category,
      caption: safeCaption,
      photoDate: (input.photoDate || '').slice(0, 20),
      uploadedBy: safeUploader,
    },
  };

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', input.file, uploadName);

  const fields = 'id,name,mimeType,size,createdTime,webViewLink,thumbnailLink,parents,appProperties';
  const res = await driveFetch(
    token,
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${encodeURIComponent(fields)}`,
    {
      method: 'POST',
      body: form,
    }
  );
  const uploaded = (await res.json()) as RawDriveFile;
  return {
    photo: mapDriveFileToPhoto(uploaded),
    rootFolder,
    caseFolder,
  };
}

export async function fetchDriveImageBlobUrl(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(
    token,
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`
  );
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  await driveFetch(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
