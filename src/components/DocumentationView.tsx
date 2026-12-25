import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  ExternalLink,
  FolderOpen,
  ImagePlus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LegalCase } from '../types/ipp';
import { formatDateId, todayIsoWib } from '../lib/caseUtils';
import {
  DRIVE_ROOT_FOLDER_NAME,
  DriveAuthError,
  PHOTO_CATEGORY_LABELS,
  deleteDriveFile,
  fetchDriveImageBlobUrl,
  formatFileSize,
  getOrCreateRootFolder,
  listDocumentationPhotos,
  uploadDocumentationPhoto,
  type DriveFolderInfo,
  type DrivePhotoItem,
  type PhotoCategory,
} from '../lib/googleDrive';

interface DocumentationViewProps {
  cases: LegalCase[];
  caseFilter?: LegalCase;
  mode?: 'page' | 'embedded';
  driveToken: string | null;
  uploaderName: string;
  canUpload: boolean;
  canDelete: boolean;
  onConnectDrive: () => Promise<string>;
  onDriveExpired: () => void;
  onAuditPhoto?: (action: string, targetId: string, summary: string) => Promise<void>;
}

const MAX_PHOTO_BYTES = 15 * 1024 * 1024; // 15 MB

function GoogleGIcon() {
  return (
    <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function DrivePhotoImage({
  token,
  fileId,
  alt,
  className,
  onAuthError,
}: {
  token: string;
  fileId: string;
  alt: string;
  className?: string;
  onAuthError: () => void;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setFailed(false);
    setSrc(null);

    fetchDriveImageBlobUrl(token, fileId)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setSrc(url);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof DriveAuthError) {
          onAuthError();
          return;
        }
        setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [token, fileId, onAuthError]);

  if (failed) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-100 text-xs text-slate-500 p-3 text-center">
        Pratinjau tidak dapat dimuat
      </div>
    );
  }
  if (!src) {
    return <div className="w-full h-full bg-slate-100 animate-pulse" />;
  }
  return <img src={src} alt={alt} className={className} />;
}

export function DocumentationView({
  cases,
  caseFilter,
  mode = 'page',
  driveToken,
  uploaderName,
  canUpload,
  canDelete,
  onConnectDrive,
  onDriveExpired,
  onAuditPhoto,
}: DocumentationViewProps) {
  const isEmbedded = mode === 'embedded' && Boolean(caseFilter);

  const [photos, setPhotos] = useState<DrivePhotoItem[]>([]);
  const [rootFolder, setRootFolder] = useState<DriveFolderInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [filterCaseId, setFilterCaseId] = useState(caseFilter?.id || 'ALL');
  const [filterCategory, setFilterCategory] = useState<string>('ALL');

  // Upload form state
  const [showUpload, setShowUpload] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState(caseFilter?.id || cases[0]?.id || '');
  const [category, setCategory] = useState<PhotoCategory>('SIDANG');
  const [photoDate, setPhotoDate] = useState(todayIsoWib());
  const [caption, setCaption] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  // Lightbox & Delete confirmation modals
  const [previewPhoto, setPreviewPhoto] = useState<DrivePhotoItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DrivePhotoItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (caseFilter) {
      setFilterCaseId(caseFilter.id);
      setSelectedCaseId(caseFilter.id);
    } else if (!selectedCaseId && cases.length > 0) {
      setSelectedCaseId(cases[0].id);
    }
  }, [caseFilter, cases, selectedCaseId]);

  useEffect(() => {
    const urls = selectedFiles.map((f) => URL.createObjectURL(f));
    setFilePreviews(urls);
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [selectedFiles]);

  const loadDriveData = useCallback(
    async (token: string) => {
      setLoading(true);
      setError('');
      try {
        const [folder, items] = await Promise.all([
          getOrCreateRootFolder(token),
          listDocumentationPhotos(token, caseFilter?.id),
        ]);
        setRootFolder(folder);
        setPhotos(items);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          onDriveExpired();
          setError(err.message);
        } else {
          setError(err instanceof Error ? err.message : 'Gagal memuat dokumentasi dari Google Drive.');
        }
      } finally {
        setLoading(false);
      }
    },
    [caseFilter?.id, onDriveExpired]
  );

  useEffect(() => {
    if (driveToken) {
      void loadDriveData(driveToken);
    } else {
      setPhotos([]);
      setRootFolder(null);
    }
  }, [driveToken, loadDriveData]);

  const handleConnect = async () => {
    setConnecting(true);
    setError('');
    setNotice('');
    try {
      await onConnectDrive();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungkan ke Google Drive.');
    } finally {
      setConnecting(false);
    }
  };

  const handleFilesSelected = (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    setError('');
    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(incoming)) {
      if (!file.type.startsWith('image/')) {
        rejected.push(`${file.name} (bukan berkas foto)`);
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        rejected.push(`${file.name} (melebihi 15 MB)`);
        continue;
      }
      accepted.push(file);
    }

    if (rejected.length > 0) {
      setError(`Sebagian berkas dilewati: ${rejected.join(', ')}.`);
    }
    if (accepted.length > 0) {
      setSelectedFiles((prev) => [...prev, ...accepted].slice(0, 10));
      setShowUpload(true);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveToken) {
      setError('Hubungkan Google Drive terlebih dahulu sebelum mengunggah foto.');
      return;
    }
    const targetCase = caseFilter || cases.find((c) => c.id === selectedCaseId);
    if (!targetCase) {
      setError('Pilih perkara tujuan untuk dokumentasi foto ini.');
      return;
    }
    if (selectedFiles.length === 0) {
      setError('Pilih minimal satu foto untuk diunggah.');
      return;
    }

    setUploading(true);
    setError('');
    setNotice('');
    const uploadedItems: DrivePhotoItem[] = [];

    try {
      for (let i = 0; i < selectedFiles.length; i += 1) {
        const file = selectedFiles[i];
        setUploadProgress(`Mengunggah ${i + 1} dari ${selectedFiles.length}: ${file.name}`);
        const result = await uploadDocumentationPhoto(driveToken, {
          file,
          caseId: targetCase.id,
          caseNumber: targetCase.caseNumber,
          category,
          caption,
          photoDate: photoDate || todayIsoWib(),
          uploadedBy: uploaderName,
        });
        setRootFolder(result.rootFolder);
        uploadedItems.push(result.photo);
      }

      if (onAuditPhoto) {
        void onAuditPhoto(
          'UPLOAD_DOC_PHOTO',
          targetCase.id,
          `Mengunggah ${uploadedItems.length} foto dokumentasi ke Google Drive untuk perkara ${targetCase.caseNumber}`
        ).catch(() => undefined);
      }

      setPhotos((prev) => [...uploadedItems.reverse(), ...prev]);
      setSelectedFiles([]);
      setCaption('');
      setShowUpload(false);
      setNotice(`${uploadedItems.length} foto berhasil disimpan ke Google Drive (${DRIVE_ROOT_FOLDER_NAME} / ${targetCase.caseNumber}).`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal mengunggah foto ke Google Drive.');
    } finally {
      setUploading(false);
      setUploadProgress('');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !driveToken) return;
    setDeleting(true);
    setError('');
    try {
      await deleteDriveFile(driveToken, deleteTarget.id);
      setPhotos((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      if (previewPhoto?.id === deleteTarget.id) {
        setPreviewPhoto(null);
      }
      if (onAuditPhoto) {
        void onAuditPhoto(
          'DELETE_DOC_PHOTO',
          deleteTarget.caseId || deleteTarget.id,
          `Menghapus foto dokumentasi "${deleteTarget.name}" dari Google Drive (${deleteTarget.caseNumber})`
        ).catch(() => undefined);
      }
      setNotice(`Foto "${deleteTarget.name}" berhasil dihapus dari Google Drive.`);
      setDeleteTarget(null);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal menghapus foto dari Google Drive.');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownloadPhoto = async (item: DrivePhotoItem) => {
    if (!driveToken) return;
    try {
      const url = await fetchDriveImageBlobUrl(driveToken, item.id);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        onDriveExpired();
      }
      setError(err instanceof Error ? err.message : 'Gagal mengunduh foto.');
    }
  };

  const caseMap = useMemo(() => new Map(cases.map((c) => [c.id, c])), [cases]);

  const filteredPhotos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return photos.filter((p) => {
      if (!isEmbedded && filterCaseId !== 'ALL' && p.caseId !== filterCaseId) return false;
      if (filterCategory !== 'ALL' && p.category !== filterCategory) return false;
      if (q) {
        const hay = `${p.name} ${p.caseNumber} ${p.caption} ${p.uploadedBy} ${PHOTO_CATEGORY_LABELS[p.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [photos, isEmbedded, filterCaseId, filterCategory, search]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className={`${isEmbedded ? 'text-sm' : 'text-lg'} font-semibold text-slate-900`}>
            {isEmbedded ? 'Dokumentasi Foto Perkara (Google Drive)' : 'Dokumentasi Foto Perkara'}
          </h2>
          <p className="text-xs text-slate-500">
            Foto disimpan terstruktur di Google Drive pada folder <span className="font-medium text-slate-700">{DRIVE_ROOT_FOLDER_NAME}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {driveToken && rootFolder && (
            <a
              href={rootFolder.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Buka Folder Drive
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </a>
          )}
          {driveToken && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDriveData(driveToken)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Muat Ulang
            </button>
          )}
          {driveToken && canUpload && (
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Input Foto
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} className="text-red-700 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Not Connected Gate */}
      {!driveToken ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
            <Camera className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-slate-900">Hubungkan Penyimpanan Google Drive</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Aplikasi memerlukan izin Google Drive Anda untuk membuat folder perkara, mengunggah foto dokumentasi, dan menampilkan galeri foto secara langsung. Akses dibatasi hanya untuk berkas dan folder yang dibuat oleh aplikasi ini.
            </p>
          </div>
          <button
            type="button"
            disabled={connecting}
            onClick={() => void handleConnect()}
            className="inline-flex items-center justify-center gap-2.5 px-5 py-2.5 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 shadow-sm disabled:opacity-60"
          >
            <GoogleGIcon />
            {connecting ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
          </button>
        </div>
      ) : (
        <>
          {/* Upload Panel */}
          {showUpload && canUpload && (
            <form
              onSubmit={handleUploadSubmit}
              className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
                  Unggah Foto Dokumentasi ke Google Drive
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setShowUpload(false);
                    setSelectedFiles([]);
                  }}
                  className="text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {!isEmbedded && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Perkara *</label>
                    <select
                      required
                      value={selectedCaseId}
                      onChange={(e) => setSelectedCaseId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="">-- Pilih Perkara --</option>
                      {cases.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.caseNumber} — {(c.defendants || [])[0] || 'Tanpa Nama'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kategori Dokumentasi</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PhotoCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).map((k) => (
                      <option key={k} value={k}>
                        {PHOTO_CATEGORY_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Foto</label>
                  <input
                    type="date"
                    value={photoDate}
                    onChange={(e) => setPhotoDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Keterangan Foto</label>
                <input
                  type="text"
                  maxLength={90}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Contoh: Foto pendampingan sidang pemeriksaan saksi di PN Karawang"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>

              {/* Hidden file inputs */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Pilih Foto (Maks. 10)
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Ambil dari Kamera
                </button>
                <span className="text-[11px] text-slate-500">JPG, PNG, WEBP · maks. 15 MB per foto</span>
              </div>

              {selectedFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 pt-1">
                  {selectedFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="relative bg-white border border-slate-200 rounded-lg overflow-hidden"
                    >
                      <img
                        src={filePreviews[idx]}
                        alt={file.name}
                        className="w-full h-24 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 p-1 bg-slate-900/75 text-white rounded-full hover:bg-red-700"
                        aria-label={`Hapus ${file.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                      <div className="px-2 py-1 text-[10px] text-slate-600 truncate">
                        {file.name} · {formatFileSize(file.size)}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <span className="text-xs text-slate-600">{uploadProgress}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => {
                      setShowUpload(false);
                      setSelectedFiles([]);
                    }}
                    className="px-3.5 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-white"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={uploading || selectedFiles.length === 0}
                    className="px-4 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60"
                  >
                    {uploading ? 'Mengunggah...' : `Simpan ${selectedFiles.length || ''} Foto ke Drive`}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari keterangan, nomor perkara, atau nama file..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            {!isEmbedded && (
              <select
                value={filterCaseId}
                onChange={(e) => setFilterCaseId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white max-w-[260px]"
              >
                <option value="ALL">Semua Perkara</option>
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.caseNumber}
                  </option>
                ))}
              </select>
            )}
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Kategori</option>
              {(Object.keys(PHOTO_CATEGORY_LABELS) as PhotoCategory[]).map((k) => (
                <option key={k} value={k}>
                  {PHOTO_CATEGORY_LABELS[k]}
                </option>
              ))}
            </select>
            <div className="text-xs text-slate-500 tabular-nums ml-auto">
              {filteredPhotos.length} foto
            </div>
          </div>

          {/* Gallery */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="aspect-[4/3] bg-slate-100 animate-pulse" />
                  <div className="p-3 space-y-2">
                    <div className="h-3 bg-slate-100 rounded w-2/3 animate-pulse" />
                    <div className="h-2.5 bg-slate-100 rounded w-1/2 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredPhotos.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <Camera className="w-7 h-7 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-800">Belum ada foto dokumentasi</p>
              <p className="text-xs text-slate-500">
                {canUpload
                  ? 'Klik tombol "Input Foto" untuk mengunggah foto dokumentasi langsung ke Google Drive.'
                  : 'Belum ada foto yang diunggah pada filter ini.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredPhotos.map((item) => {
                const parentCase = caseMap.get(item.caseId);
                return (
                  <div
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewPhoto(item)}
                      className="block aspect-[4/3] w-full bg-slate-100 overflow-hidden focus:outline-none focus:ring-2 focus:ring-slate-900"
                    >
                      <DrivePhotoImage
                        token={driveToken}
                        fileId={item.id}
                        alt={item.caption || item.name}
                        className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                        onAuthError={onDriveExpired}
                      />
                    </button>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                          <span className="font-medium text-slate-700">
                            {PHOTO_CATEGORY_LABELS[item.category]}
                          </span>
                          <span className="tabular-nums">{formatDateId(item.photoDate)}</span>
                        </div>
                        {!isEmbedded && (
                          <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                            {parentCase?.caseNumber || item.caseNumber}
                          </div>
                        )}
                        <p className="text-xs text-slate-700 line-clamp-2">
                          {item.caption || item.name}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                        <span className="tabular-nums truncate">{formatFileSize(item.size)}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Buka di Google Drive"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void handleDownloadPhoto(item)}
                            title="Unduh foto"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              title="Hapus foto dari Google Drive"
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Lightbox Preview Modal */}
      {previewPhoto && driveToken && (
        <div className="fixed inset-0 z-[60] bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                  {previewPhoto.caseNumber} · {PHOTO_CATEGORY_LABELS[previewPhoto.category]}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {previewPhoto.caption || previewPhoto.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-slate-950 flex items-center justify-center min-h-[280px]">
              <DrivePhotoImage
                token={driveToken}
                fileId={previewPhoto.id}
                alt={previewPhoto.caption || previewPhoto.name}
                className="max-h-[65vh] w-auto object-contain"
                onAuthError={onDriveExpired}
              />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="space-y-0.5">
                <div>
                  Tanggal: <span className="font-medium text-slate-900">{formatDateId(previewPhoto.photoDate)}</span> · Ukuran:{' '}
                  <span className="font-medium text-slate-900 tabular-nums">{formatFileSize(previewPhoto.size)}</span>
                </div>
                {previewPhoto.uploadedBy && (
                  <div>
                    Diunggah oleh: <span className="font-medium text-slate-900">{previewPhoto.uploadedBy}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={previewPhoto.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka di Google Drive
                </a>
                <button
                  type="button"
                  onClick={() => void handleDownloadPhoto(previewPhoto)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(previewPhoto)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Delete Confirmation Modal (Mandatory per Workspace API guidelines) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Hapus Foto dari Google Drive?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Foto <span className="font-semibold text-slate-900">{deleteTarget.name}</span> pada perkara{' '}
              <span className="font-mono font-semibold text-slate-900">{deleteTarget.caseNumber}</span> akan dihapus secara permanen dari Google Drive Anda. Tindakan ini tidak dapat dibatalkan.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 text-xs font-medium bg-red-700 text-white rounded-lg hover:bg-red-800 disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Konfirmasi Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
