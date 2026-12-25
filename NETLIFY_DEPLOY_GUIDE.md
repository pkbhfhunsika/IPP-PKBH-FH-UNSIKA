# Panduan Publikasi Website IPP PKBH FH UNSIKA via Netlify

Seluruh fitur, tampilan, hak akses, database Firebase (`gen-lang-client-0967135937`), Database ID (`ai-studio-android-ipppkbhu-3c83e42e-0b69-4ac4-8e15-f502dd549339`), dan konfigurasi backend Cloud Run tetap dipertahankan tanpa diubah satupun. Berkas Netlify ditambahkan secara berdampingan agar aplikasi dapat dipublikasikan langsung melalui Netlify.

## Berkas yang Ditambahkan
- `netlify.toml` — konfigurasi build (`npm run build`), folder publish (`dist`), Node 20, bundler Netlify Functions (`firebase-admin` sebagai eksternal + `firebase-applet-config.json`), header keamanan aman untuk popup Google Auth, dan SPA fallback.
- `public/_redirects` — fallback SPA (`/* /index.html 200`) untuk deployment statis.
- `netlify/functions/api.mts` — fungsi serverless Netlify yang menjalankan seluruh endpoint backend Administrator (`/api/health`, `/health`, `/api/admin/status`, `/api/admin/users`, `/api/admin/users/:uid/password`, `/api/admin/users/:uid/status` beserta alias `/admin/*`) secara identik dengan `server.ts`.

## Langkah Publikasi ke Netlify

### Cara 1: Via GitHub / GitLab (Direkomendasikan agar API Admin ikut aktif)
1. Push seluruh kode proyek ini ke repositori GitHub Anda (jangan commit file `.env` atau file kunci service account).
2. Buka **https://app.netlify.com** → klik **Add new site** → **Import an existing project**.
3. Pilih repositori tersebut. Netlify akan otomatis membaca `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
4. Klik **Deploy site**.

### Cara 2: Via Netlify CLI
```bash
npm install -g netlify-cli
netlify login
netlify init
netlify deploy --prod
```

## Konfigurasi Wajib Setelah URL Netlify Terbit

### 1. Firebase Authorized Domains (Wajib untuk Google Sign-In)
1. Buka **Firebase Console** → proyek `gen-lang-client-0967135937`.
2. Masuk ke **Authentication → Settings → Authorized domains**.
3. Klik **Add domain** dan tambahkan domain Netlify Anda (contoh: `ipp-pkbh-unsika.netlify.app` dan custom domain jika digunakan).

### 2. Environment Variables di Netlify (Wajib untuk fitur Administrator membuat akun / reset sandi)
Di dashboard Netlify: **Site configuration → Environment variables**, tambahkan:
- `FIREBASE_PROJECT_ID` = `gen-lang-client-0967135937`
- `FIRESTORE_DATABASE_ID` = `ai-studio-android-ipppkbhu-3c83e42e-0b69-4ac4-8e15-f502dd549339`
- `FIREBASE_SERVICE_ACCOUNT_JSON` = isi JSON service account Firebase Admin Anda dalam **satu baris** (simpan sebagai secret, jangan pernah dimasukkan ke kode frontend atau GitHub).
- `CORS_ORIGINS` *(opsional, jika aplikasi Android memanggil endpoint Netlify)* = URL Netlify Anda dipisah koma.

Setelah menambahkan environment variables, lakukan **Trigger deploy → Deploy site** agar fungsi serverless membaca variabel terbaru.

### 3. Uji Fungsi Setelah Live
- Akses `https://<nama-site>.netlify.app/api/health` → harus mengembalikan `{"ok":true,"service":"ipp-pkbh-unsika","runtime":"netlify-functions",...}`.
- Login menggunakan akun Administrator (`pkbh.unsika20@gmail.com`) dan periksa sinkronisasi real-time perkara, ekspor/impor Excel, cetak PDF, serta panel **Akun & Admin**.
