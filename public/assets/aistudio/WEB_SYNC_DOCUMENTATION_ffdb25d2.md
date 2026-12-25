# Dokumentasi Sinkronisasi Web (Netlify), Backend Admin Auth & Android — IPP PKBH FH UNSIKA

Dokumen ini merinci pembaruan skema Cloud Firestore, aturan keamanan (`firestore.rules`), sistem hak akses granular (`customPermissions`), spesifikasi Import/Export Microsoft Excel (`.xlsx`), serta endpoint Backend Firebase Admin SDK agar aplikasi **Web (Netlify)** dan **Android** tetap sinkron secara *real-time* menggunakan Firebase project `gen-lang-client-0967135937` dan Firestore database ID `ai-studio-android-ipppkbhu-3c83e42e-0b69-4ac4-8e15-f502dd549339` (Spark Plan).

---

## 1. Pembaruan Skema Cloud Firestore

### A. Koleksi `cases/{caseId}` dan `case_registry/{registryId}`
Field yang digunakan / diperbarui (kompatibel penuh dengan data lama):
- `court` (`string`): Dikunci permanen pada nilai `"Pengadilan Negeri Karawang"` untuk seluruh input baru, import Excel, maupun pembaruan Identitas Perkara.
- `classification` (`string`): Boleh bernilai kosong (`""`) khusus untuk perkara hasil import template Excel 6 kolom (`STATUS: Belum diklasifikasi` hingga dilengkapi operator/Admin), dan bernilai 1–80 karakter pada input formulir manual.
- `legalRemedyStatus` (`string`): Status upaya hukum (`Belum Ada Upaya Hukum`, `Masih Dalam Masa Pikir-Pikir`, `Menerima Putusan`, `Proses Banding`, `Proses Kasasi`, `Proses Peninjauan Kembali`, `Berkekuatan Hukum Tetap (Terverifikasi)`, atau `""` untuk perkara hasil import template 6 kolom).
- `assignedLawyers` (`string[]`) & `assignedParalegals` (`string[]`): Daftar multi-nilai, dengan fallback kompatibilitas `assignedLawyer` / `assignedParalegal`.
- `memberJudges` (`string[]`), `prosecutors` (`string[]`): Mendukung lebih dari satu nama dari Master Data.
- `nextHearingTime` (`string`): Jam sidang selanjutnya (contoh `"09:00 WIB"`).
- `minutasiStatus` (`string`): `"Belum Minutasi"` atau `"Sudah Minutasi"`.
- `minutasiDate` (`string`, ISO `YYYY-MM-DD`), `minutasiUpdatedBy` (`string`), `minutasiUpdatedByName` (`string`).
- `deleted` (`boolean`, default `false`), `deletedAt` (`timestamp?`), `deletedBy` (`string`), `deletedByName` (`string`): Penanda *Soft Delete*.

**Aturan Deduplikasi Perkara (Wajib Identik di Web & Android):**
- Kunci keunikan perkara adalah kombinasi **`normalizedCaseNumber` + himpunan nama `defendants` ternormalisasi** (bukan sekadar nomor register saja).
- ID dokumen `case_registry` dibentuk deterministik menggunakan `normalizedCaseNumber` dan hash `defendants`.
- Jika nomor register sama dengan terdakwa yang sama (termasuk pada perkara berstatus `deleted == true` atau baris lain dalam file Excel yang sama), sistem menandai **Duplikat** dan melewati input/import tanpa memulihkan data terhapus.
- Nomor register yang sama dengan **terdakwa berbeda** tetap diperbolehkan.

**Aturan Kompatibilitas Web:**
- Seluruh query/tampilan daftar perkara, jadwal sidang harian/kalender, dashboard metrik, export Excel, dan laporan **wajib memfilter `deleted !== true`**.
- Pengecekan duplikat import **wajib memeriksa seluruh dokumen termasuk `deleted === true`** serta `case_registry`.

### B. Koleksi `users/{userId}`
- `customPermissions` (`string[]`, maks. 20 elemen): Hak akses khusus yang diberikan dan dicabut secara individual oleh Administrator:
  - **Hak Akses Fitur Akun (10 kunci):**
    - `CREATE_CASE` (Tambah Perkara)
    - `EDIT_CASE_IDENTITY` (Edit Identitas Perkara & operasional sidang/checklist)
    - `INPUT_HEARING_OUTCOME` (Input Hasil Persidangan & Jadwal Sidang)
    - `DELETE_CASE` (Hapus Perkara — *Soft Delete*)
    - `UPDATE_CASE_STATUS` (Ubah Status Perkara / Minutasi)
    - `UPDATE_LEGAL_REMEDY` (Ubah Status Upaya Hukum)
    - `MANAGE_MASTER_ALL` (Kelola seluruh Master Data)
    - `ACCESS_MONTHLY_REPORTS` (Akses dan Unduh Laporan Bulanan)
    - `IMPORT_CASES` (Import Data Perkara `.xlsx`)
    - `EXPORT_CASES` (Export Data Perkara `.xlsx`)
  - **Hak Akses Kategori Master Data (7 kunci):**
    - `MANAGE_MASTER_CLASSIFICATION`, `MANAGE_MASTER_JUDGE`, `MANAGE_MASTER_PROSECUTOR`, `MANAGE_MASTER_CLERK`, `MANAGE_MASTER_LAWYER`, `MANAGE_MASTER_PARALEGAL`, `MANAGE_MASTER_AGENDA`.
- `createdByAdmin` (`boolean`): `true` jika akun dibuat langsung oleh Administrator melalui Backend Admin Auth SDK. Akun ini melewati verifikasi email ulang karena dibuat langsung dengan `emailVerified: true`.
- `createdByAdminUid` (`string`): UID Administrator pembuat akun.
- `mustChangePassword` (`boolean`): Bernilai `true` saat akun dibuat oleh Administrator atau setelah Administrator menetapkan kata sandi baru; otomatis diubah menjadi `false` oleh pemilik akun setelah berhasil mengganti kata sandi sendiri.
- **Keamanan Sandi:** Tidak boleh ada field kata sandi (`password`, `passwordHash`, `rawPassword`, `kataSandi`, `confirmPassword`) yang disimpan di Firestore.

**Aturan Hak Akses Default & Kompatibilitas:**
- `IMPORT_CASES` dan `EXPORT_CASES` secara default **hanya aktif untuk `ADMIN`**. Pemberian izin `IMPORT_CASES` pada `VIEWER` tidak pernah otomatis memberikan hak mengelola Master Data, mengedit perkara eksisting, menghapus perkara, maupun mengubah status perkara/upaya hukum.
- Untuk akun `VIEWER` baru (`createdByAdmin == true` atau memiliki `customPermissions`), akses **Laporan Bulanan** hanya aktif bila `ACCESS_MONTHLY_REPORTS` dicentang; akun `VIEWER` lama tanpa `customPermissions` tetap mempertahankan akses laporan bulanan untuk kompatibilitas mundur.

### C. Koleksi `master_data/{itemId}`
- Kategori aktif pada manajemen Master Data (`managementCategories`):
  - `CLASSIFICATION`, `JUDGE`, `PROSECUTOR`, `CLERK`, `LAWYER`, `PARALEGAL`, `HEARING_AGENDA`, `CHECKLIST_ADMIN`, `CHECKLIST_HEARING`.
- Kelengkapan dokumen perkara (`X/N`) dihitung secara dinamis berdasarkan item aktif kategori `CHECKLIST_ADMIN` + `CHECKLIST_HEARING` di `master_data` (dengan fallback ke 11 dokumen standar `IppDefaults.STANDARD_CHECKLIST_DOCS` jika Master Data checklist belum diisi).

---

## 2. Pembaruan Firestore Security Rules (`firestore.rules`)

1. **Otorisasi Granular Berbasis Fungsi Tunggal (`/cases/{caseId}`):**
   - `allow create`: Mengizinkan `ADMIN`, `PETUGAS`, atau pengguna `ACTIVE` ber-email terverifikasi yang memiliki `CREATE_CASE` atau `IMPORT_CASES`. Non-pemilik `UPDATE_CASE_STATUS` / `UPDATE_LEGAL_REMEDY` dibatasi hanya dapat membuat perkara `Belum Minutasi`, `deleted: false`, dan `legalRemedyStatus` kosong/default.
   - `allow update`: Menggunakan evaluasi satu kali (`get(users/{uid})`) agar tetap efisien, dengan validasi per kelompok field:
     - *Soft delete* (`deleted: true`): hanya `ADMIN` atau `DELETE_CASE` (pemulihan `deleted: false` tetap khusus `ADMIN`).
     - *Minutasi*: hanya `ADMIN` atau `UPDATE_CASE_STATUS`.
     - *Status Upaya Hukum* (`legalRemedyStatus`): hanya `ADMIN` atau `UPDATE_LEGAL_REMEDY`.
     - *Identitas / pihak perkara*: hanya `ADMIN`, `PETUGAS`, atau `EDIT_CASE_IDENTITY`. Pemegang izin `IMPORT_CASES` / `EXPORT_CASES` saja dilarang mengubah perkara yang sudah ada.
     - *Sinkronisasi hasil persidangan & jadwal sidang* (`firstHearingDate`, `lastHearingDate`, `lastHearingAgenda`, `lastHearingResult`, `nextHearingDate`, `nextHearingTime`, `nextHearingAgenda`, `followUp`, serta `caseStage` tanpa menandai `SELESAI_PENDAMPINGAN`): diizinkan bagi `ADMIN`, `PETUGAS` (Akun Biasa), `EDIT_CASE_IDENTITY`, maupun `INPUT_HEARING_OUTCOME` (Akun Izin Khusus).
2. **Keamanan Profil Pengguna (`/users/{userId}`):**
   - Menolak penulisan field kata sandi apa pun.
   - Klien dilarang mengatur `createdByAdmin: true` atau `mustChangePassword: true` saat registrasi mandiri (hanya Backend Admin SDK yang dapat menetapkannya).
   - Pemilik akun dapat menurunkan `mustChangePassword` menjadi `false` setelah mengganti sandi, namun tidak dapat menaikkan `role`, `accountStatus`, maupun `customPermissions`.
3. **Sub-koleksi Terkait Perkara:**
   - `allow get` pada `cases`, `hearings`, `document_checklists`, dan `legal_aid_services` mengizinkan pengecekan dokumen yang belum ada (`resource == null`) bagi pengguna aktif terverifikasi untuk mendukung transaksi deterministik `HRES_...` / `HR_...` / `HUPD_...`.
   - `case_registry` `create`: terbuka bagi `ADMIN`, `PETUGAS`, `CREATE_CASE`, atau `IMPORT_CASES` (tetap *immutable* pada `update`/`delete`).
   - `hearings`, `document_checklists`, dan `legal_aid_services`: `create` dan `update` terbuka bagi `ADMIN`, `PETUGAS`, `EDIT_CASE_IDENTITY`, serta `INPUT_HEARING_OUTCOME` (selain `create` checklist/service oleh pembuat/pengimport perkara).

---

## 3. Spesifikasi Import & Export Microsoft Excel (`.xlsx`)

1. **Template Import (`TEMPLATE_IMPORT_PERKARA_IPP_PKBH_UNSIKA.xlsx`):**
   - Terdiri atas 2 worksheet: **`DATA PERKARA`** (baris 1 header baku, tanpa baris contoh/dummy, kolom A berformat Teks `@`) dan **`PETUNJUK PENGISIAN`**.
   - Urutan header wajib:
     `Nomor Register Perkara | Nama Terdakwa / Penerima Bantuan | Hakim Ketua | Panitera Pengganti | Hakim Anggota | Jaksa Penuntut Umum`.
   - Pemisah multi-nama (Terdakwa, Hakim Anggota, Jaksa) wajib titik koma **`;`** agar koma pada gelar (mis. `Dr. Hendra Putra, S.H., M.H.`) tidak terpecah.
   - Menolak baris dengan sel formula (`=...`), sel wajib kosong, nama kolom tidak cocok, maupun entri Hakim Ketua / Hakim Anggota / Panitera / Jaksa yang belum tersedia di Master Data aktif tanpa auto-create. Jika user memiliki izin pengelolaan kategori Master Data terkait, tersedia tombol `+ Tambah ke Master Data` dengan dialog konfirmasi eksplisit; jika tidak berizin, hanya pemetaan ke opsi Master Data aktif yang tersedia.
   - Perkara hasil import masuk sebagai perkara aktif `Belum Minutasi`, `classification: ""`, `legalRemedyStatus: ""`, checklist dokumen awal berstatus `BELUM_DITERIMA`, dan `0` jadwal sidang.
   - Pasca import menghasilkan laporan ringkasan & file `.xlsx` (`LAPORAN_IMPORT_PERKARA_IPP_PKBH_UNSIKA_YYYY-MM-DD.xlsx`) serta Audit Log aksi `IMPORT_CASES`.
2. **Export Excel (`DATA_PERKARA_IPP_PKBH_UNSIKA_YYYY-MM-DD.xlsx`):**
   - Mendukung **9 cakupan data** (Semua Perkara Aktif, Perkara Berjalan, Sudah Minutasi, Belum Minutasi, Filter Klasifikasi, Filter Advokat, Periode Tahun, Hasil Pencarian Saat Ini, dan Data Perkara untuk Persiapan Import) serta 2 pilihan format: **Format Lengkap (22 Kolom)** dan **Format Template Import (6 Kolom)**.
   - Selalu mengecualikan perkara `deleted == true` dan mencatat Audit Log aksi `EXPORT_CASES`.

---

## 4. Backend Firebase Admin SDK (`/backend`) & Manajemen Akun

Aplikasi Spark Plan tidak dapat memanggil `createUserWithEmailAndPassword` dari SDK klien tanpa mengganti sesi Administrator yang sedang login. Oleh karena itu disediakan layanan ringan Express + `firebase-admin` di direktori `/backend`:

- **`POST /admin/users`**: Memverifikasi ID token Firebase Auth & status `ADMIN` pemanggil, membuat user Firebase Authentication (`emailVerified: true`), menulis dokumen `/users/{uid}` (`createdByAdmin: true`, `createdByAdminUid`, `mustChangePassword: true`), dan mencatat Audit Log `ADMIN_CREATE_USER`. Apabila penulisan Firestore gagal, akun Auth otomatis di-*rollback* (`adminAuth.deleteUser`).
- **`POST /admin/users/:uid/password`**: Mengatur kata sandi baru secara langsung via Admin SDK tanpa melihat/menyimpan sandi lama, menandai `mustChangePassword: true`, dan mencatat Audit Log `ADMIN_SET_PASSWORD`.
- **`PATCH /admin/users/:uid/status`**: Menyinkronkan status `disabled` di Firebase Authentication ketika akun dinonaktifkan/ditolak/diaktifkan kembali di Manajemen Pengguna.

### Konfigurasi pada Android & Web
- **Backend (`/backend`):** Set env `FIREBASE_PROJECT_ID`, `FIRESTORE_DATABASE_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON`, dan (opsional) `CORS_ORIGINS`. Jalankan dengan `npm start`.
- **Android (`Secrets` AI Studio):** Isi secret **`ADMIN_AUTH_API_URL`** dengan URL HTTPS backend tersebut (`BuildConfig.ADMIN_AUTH_API_URL`). Jika belum dikonfigurasi, aplikasi tetap berjalan normal untuk fitur non-backend dan menampilkan instruksi konfigurasi yang jelas pada dialog Administrator.
- **Web (Netlify):** Gunakan URL backend yang sama pada konfigurasi runtime/env Web untuk tombol **`+ Buat Akun Pengguna`**, **`Atur Sandi Baru`**, **`Reset Sandi`** (tetap memakai `sendPasswordResetEmail` bawaan Firebase Auth), dan dialog **`Ubah Kata Sandi`** (`reauthenticateWithCredential` + `updatePassword` + set `mustChangePassword: false`).
