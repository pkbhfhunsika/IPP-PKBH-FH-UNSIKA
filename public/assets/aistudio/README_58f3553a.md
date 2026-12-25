# IPP — Informasi Perkembangan Perkara (PKBH FH UNSIKA)

Aplikasi manajemen perkara hukum internal (**Database-Only Legal Case Management System**) untuk **Pusat Kajian dan Bantuan Hukum Fakultas Hukum Universitas Singaperbangsa Karawang (PKBH FH UNSIKA)**.

---

## 1. Batasan Ruang Lingkup & Arsitektur Zero-Cost (Rp0/bulan)

* **Database-Only (Tanpa DMS / Penyimpanan Berkas Fisik):** Aplikasi **tidak** menyediakan fitur unggah/simpan/pratinjau foto, PDF, Word, atau dokumen persidangan apa pun ke server. Kelengkapan berkas dikelola murni melalui catatan penerimaan dan checklist verifikasi digital (`BELUM_DICEK`, `BELUM_DITERIMA`, `SUDAH_DITERIMA`, `TERVERIFIKASI`, `PERLU_PERBAIKAN`, `TIDAK_DIPERLUKAN`).
* **Layanan Gratis (Firebase Spark Plan):** Menggunakan **Firebase Authentication** + **Cloud Firestore** (database ID `ai-studio-android-ipppkbhu-3c83e42e-0b69-4ac4-8e15-f502dd549339`) dengan *offline persistent cache* aktif.
* **Bebas Layanan Berbayar & Bebas AI Runtime:** Tidak menggunakan Blaze Plan, Cloud Functions, Cloud Storage, Cloud Run, atau panggilan Gemini API saat aplikasi berjalan.

---

## 2. Pengaturan Autentikasi & Administrator Awal

1. **Administrator Pertama (Bootstrapped):**
   * Email: `pkbh.unsika20@gmail.com` (`email_verified == true`).
   * Saat login pertama kali, profil Administrator dibuat otomatis di koleksi `users/{uid}` dengan peran `ADMIN` dan status `ACTIVE`.
2. **Alur Anggota Baru (Approval Workflow):**
   * Sistem di lingkungan AI Studio menggunakan **Google Sign-In via Jetpack Credential Manager**.
   * Setelah masuk dengan Google, pengguna baru mengisi nama lengkap, nomor HP, jabatan, serta memilih peran yang diminta (`PETUGAS` atau `VIEWER`).
   * Akun baru otomatis berstatus `PENDING` dan **tidak dapat membaca/menulis** database perkara sebelum disetujui Administrator di menu **Akun → Persetujuan & Peran Pengguna**.
   * *Opsional Email/Password:* Jika institusi ingin menambahkan login email/password selain Google Sign-In, aktifkan provider *Email/Password* di Firebase Console tanpa mengubah aturan RBAC Firestore.

---

## 3. Cara Migrasi Data Workbook Excel (`IPP TAHUN 2026 PKBH FH UNSIKA.xlsx`)

1. Masuk sebagai **Administrator** → buka tab **Akun** → pilih **Import / Migrasi Workbook Excel (.xlsx)**.
2. Pilih file `.xlsx` dari perangkat atau Google Drive melalui pemilih dokumen Android (tanpa izin penyimpanan luas).
3. Mesin parser OpenXML bawaan (`XlsxEngine`) membaca 4 struktur sheet standar IPP:
   * `DATA BASE PERKARA`
   * `JADWAL SIDANG MINGGUAN`
   * `MINUTASI BELUM DI PINDAHIN KE D`
   * `LAPORAN SIDANG HARIAN`
4. **Preview & Resolusi Konflik:** Periksa daftar perkara baru, jadwal yang terdeteksi, peringatan nama terdakwa kosong/format tanggal, serta status konflik nomor register. Baris yang sudah ada di database **tidak** ditimpa otomatis kecuali dicentang oleh Administrator.
5. Tekan **Konfirmasi & Import** untuk menyimpan ke Firestore beserta daftar checklist wajib standar dan mencatat entri pada `audit_logs`.

---

## 4. Backup & Restore Manual (Google Drive / Penyimpanan Perangkat)

* **Backup JSON Penuh:** Tab **Akun → Backup JSON** menyimpan seluruh snapshot `cases`, `hearings`, `document_checklists`, `legal_aid_services`, dan `settings` ke file `.json` melalui Android Storage Access Framework, atau pilih **Kirim Backup JSON ke Google Drive** untuk mengunggah langsung lewat share sheet Android.
* **Restore JSON:** Tab **Akun → Restore JSON** menampilkan ringkasan isi backup serta jumlah konflik sebelum Administrator memutuskan menimpa data yang sudah ada atau hanya mengimpor perkara baru.
* **Export Laporan Resmi:** Tab **Laporan** mendukung **12 jenis laporan rekapitulasi** yang dapat diekspor ke `.xlsx` atau `.csv` beserta kop PKBH FH UNSIKA dan dibagikan ke Google Drive atau WhatsApp.

---

## 5. Pengingat Jadwal Sidang Lokal (WorkManager)

* Aplikasi menjadwalkan pekerja berkala Android **WorkManager** (`HearingReminderWorker`) untuk memeriksa jadwal sidang **H-1 (besok)** dan **H-0 (hari ini)** di zona waktu `Asia/Jakarta` (WIB).
* **Keterbatasan Android Lokal (Transparan):** Karena aplikasi berjalan pada Spark Plan tanpa server push/Cloud Functions, ketepatan waktu notifikasi lokal bergantung pada izin `POST_NOTIFICATIONS` (Android 13+) serta kebijakan *Battery Optimization / Doze Mode* masing-masing merek ponsel.

---

## 6. Keamanan Data & Log Aktivitas

* **Aturan Firestore (`firestore.rules`):** Deny-by-default; seluruh koleksi utama memvalidasi status akun `ACTIVE`, peran (`ADMIN`, `PETUGAS`, `VIEWER`), keanggotaan `authorizedUids`, serta penguncian perkara `DIARSIPKAN` bagi non-admin.
* **Pengujian Aturan Keamanan:** 5 skenario pengujian otomatis terhadap Firestore Emulator (`firestore.test.js`) memverifikasi pemblokiran akun `PENDING`, pembatasan baca-saja bagi `VIEWER`, proteksi identitas/arsip oleh `PETUGAS`, isolasi koleksi `case_registry`, dan status append-only pada `audit_logs`.
* **Catatan Log Aktivitas:** `audit_logs` bersifat *append-only* di tingkat Firestore Rules (klien tidak dapat mengubah maupun menghapus log yang sudah tertulis). Karena dicatat dari sisi klien terautentikasi tanpa backend Cloud Functions, log merekam aksi dari aplikasi resmi PKBH secara transparan sesuai desain zero-cost.

---

## 7. Daftar Checklist Pengujian & Konfigurasi Manual

- [x] Firebase project & named Firestore database terhubung (`app/google-services.json`, `firebase_applet_config.xml`)
- [x] Firestore Security Rules diuji pada emulator lokal (5/5 skenario lulus) dan di-deploy
- [x] Unit test logika normalisasi, tanggal WIB/Excel serial, dan kalkulator checklist kelengkapan tahap
- [x] Test Robolectric untuk parser `.xlsx`, JSON backup/restore preview, dan tampilan autentikasi
- [ ] **Manual:** Pastikan akun Google `pkbh.unsika20@gmail.com` login pertama kali untuk aktivasi otomatis profil Administrator
- [ ] **Manual:** Lakukan import awal file `IPP TAHUN 2026 PKBH FH UNSIKA.xlsx` dari tab **Akun** jika sudah tersedia di perangkat
- [ ] **Manual:** Uji ekspor laporan `.xlsx` & backup `.json` ke Google Drive pada perangkat tujuan dan aktifkan pengecualian optimasi baterai jika dibutuhkan pengingat sidang rutin
