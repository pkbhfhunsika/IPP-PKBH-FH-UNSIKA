# Dokumentasi Sinkronisasi Android–Web, Deployment Cloud Run, & Keamanan — IPP PKBH FH UNSIKA

## 1. Arsitektur Single Database & Single Authentication

Website **IPP PKBH FH UNSIKA** dan aplikasi **Android IPP PKBH FH UNSIKA** terhubung langsung ke proyek dan database yang sama:

- **Firebase Project ID:** `gen-lang-client-0967135937`
- **Cloud Firestore Database ID:** `ai-studio-android-ipppkbhu-3c83e42e-0b69-4ac4-8e15-f502dd549339`
- **Authentication:** Firebase Authentication (Google Sign-In & Email/Password) dengan `pkbh.unsika20@gmail.com` sebagai Administrator utama.
- **Koleksi Tersinkronisasi Real-Time (`onSnapshot`):**
  - `users/{userId}` (profil, peran `ADMIN`/`PETUGAS`/`VIEWER`, status `PENDING`/`ACTIVE`/`DISABLED`/`REJECTED`, dan 18 kunci `customPermissions`)
  - `cases/{caseId}` (induk perkara, `court` terkunci ke `"Pengadilan Negeri Karawang"`, `deleted` soft-delete, `minutasiStatus`, `legalRemedyStatus`)
  - `case_registry/{registryId}` (penjaga keunikan kombinasi `normalizedCaseNumber` + hash himpunan `defendants`)
  - `hearings/{hearingId}` (jadwal & hasil sidang, sinkron otomatis dengan `cases`)
  - `document_checklists/{checklistId}` (checklist penerimaan & verifikasi dokumen tanpa penyimpanan file fisik)
  - `legal_aid_services/{serviceId}` (layanan & penerima bantuan hukum)
  - `master_data/{itemId}` (master nama hakim, jaksa, panitera, advokat, paralegal, klasifikasi, agenda, templat checklist)
  - `audit_logs/{logId}` (riwayat aktivitas append-only)
  - `settings/{settingId}` (identitas lembaga & kop PDF PKBH FH UNSIKA)

Tidak ada data produksi maupun `firestore.rules` yang diubah atau dihapus secara otomatis.

---

## 2. Panduan Deployment Google Cloud Run & Subdomain

### A. Publish melalui Google AI Studio
1. Klik tombol **Publish** pada panel Google AI Studio untuk mendeploy container website ke Google Cloud Run.
2. AI Studio akan membangun container menggunakan `Dockerfile` / `npm run build` dan menjalankannya pada port `3000` (`npm start` -> `node server.ts`).

### B. Konfigurasi Custom Domain (`ipp-pkbh-unsika.ai.studio` / Domain Resmi)
1. Untuk subdomain `ai.studio`, ajukan/konfigurasikan nama aplikasi melalui pengaturan **Publish / Share** di Google AI Studio sesuai ketersediaan domain pada proyek Anda.
2. Apabila menggunakan Google Cloud Run langsung (`gcloud run deploy`):
   ```bash
   gcloud run deploy ipp-pkbh-unsika \
     --source . \
     --region asia-southeast1 \
     --platform managed \
     --allow-unauthenticated
   ```
3. Setelah URL publik Cloud Run terbit, tambahkan domain/subdomain pada **Cloud Run → Manage Custom Domains**.

### C. Wajib: Konfigurasi Firebase Authorized Domains
Agar **Google Sign-In (`signInWithPopup`)** dan **Reset Password** berjalan pada domain website baru:
1. Buka **Firebase Console** → proyek `gen-lang-client-0967135937`.
2. Masuk ke **Authentication → Settings → Authorized domains**.
3. Klik **Add domain** dan tambahkan:
   - Domain Cloud Run / AI Studio Anda (misalnya `ipp-pkbh-unsika.ai.studio` serta host `.run.app` yang aktif).

---

## 3. Otorisasi Backend Admin SDK (Pembuatan Akun oleh Administrator)

Endpoint backend pada `server.ts` (`/api/admin/users`, `/api/admin/users/:uid/password`, `/api/admin/users/:uid/status` beserta alias `/admin/*` untuk Android `ADMIN_AUTH_API_URL`) memverifikasi ID Token Bearer Administrator sebelum memanggil Firebase Admin SDK.

Agar endpoint tersebut memiliki izin membuat user Auth dan menulis profil `/users/{uid}` pada proyek `gen-lang-client-0967135937`:
1. Pastikan proyek `gen-lang-client-0967135937` adalah proyek Google Cloud milik institusi dengan IAM aktif.
2. Berikan peran IAM berikut **hanya** kepada Service Account runtime Cloud Run / AI Studio preview (bukan Owner/Editor):
   - `roles/firebaseauth.admin` (mengelola pengguna Firebase Auth)
   - `roles/datastore.user` (membaca & menulis Cloud Firestore)
3. Untuk environment Cloud Run eksternal yang tidak memakai ADC IAM, Anda dapat menyetel secret `FIREBASE_SERVICE_ACCOUNT_JSON` dan `CORS_ORIGINS`.

---

## 4. Ringkasan Verifikasi Fungsi & Keamanan
- **Single Database & Rules Compatibility:** Seluruh operasi CRUD frontend mematuhi daftar field yang diizinkan pada `firestore.rules` (termasuk pembatasan `deleted == false`, penguncian `court`, serta pemisahan izin `INPUT_HEARING_OUTCOME`, `MANAGE_DOCUMENT_CHECKLIST`, `UPDATE_CASE_STATUS`, `UPDATE_LEGAL_REMEDY`, `DELETE_CASE`, `IMPORT_CASES`, `EXPORT_CASES`, `ACCESS_MONTHLY_REPORTS`, dan `MANAGE_MASTER_*`).
- **Impor & Ekspor Excel + PDF:** Mendukung template Excel 6 kolom dengan validasi formula & Master Data, ekspor Excel 9 cakupan / 2 format (22 kolom & 6 kolom), serta cetak PDF berkop PKBH FH UNSIKA untuk Jadwal Sidang, Laporan Bulanan Perkara, Laporan Bulanan Minuta, dan 12 Laporan Resmi.
- **Keamanan Backend:** Seluruh rute `/api/admin/*` dan `/admin/*` memverifikasi token JWT Firebase (`verifyIdToken`), status `email_verified`, peran `ADMIN` aktif di Firestore, validasi tipe input ketat, serta *rollback* otomatis jika penulisan Firestore gagal.
