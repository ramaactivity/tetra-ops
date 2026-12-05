# Audit booking.tetraphoto.com — 5 Desember 2026

Pembaca: Rama (owner) + sesi AI berikutnya yang mengerjakan perbaikannya.
Cara audit: jalan langsung di situs live (simulasi iPhone 13 + desktop 1280), baca data asli di DB
(baca-saja), baca kode tetra-ops + website + bot + Booth, dan bandingkan dengan gaya v4 Booth.

---

## 0. Ringkasan satu menit

**Mesinnya bagus, tapi halamannya terisolasi.** Sejak live 7 Okt 2026, **belum ada satu pun klien asli
yang booking lewat wizard**. Penyebab utamanya bukan fiturnya kurang, tapi:

1. **Hampir semua pintu masuk mengarah ke WhatsApp.** Website punya 13 komponen tombol WA, sedangkan link
   booking cuma ada di menu header, menu HP, dan satu tombol kedua di halaman pricelist. Invoice, kuitansi,
   quotation, pesan galeri, dan pengingat acara tidak memuat link dashboard.
2. **Dashboard klien bisa menampilkan data basi.** Kalau owner mengubah tanggal/paket/add-on/membatalkan
   acara di Ops, dashboard klien tetap menampilkan data saat pertama dibuat. Klien yang lihat data salah
   akan balik ke WA, dan kepercayaan turun.
3. **Kebiasaan klien (Jakob's Law):** klien vendor acara di Indonesia terbiasa "chat WA → minta pricelist →
   quotation → transfer DP". Wizard self-checkout untuk jasa Rp2–5 jt dengan desain custom adalah pola yang
   asing bagi mereka. Portal lebih cocok diposisikan sebagai **pendamping WA** (tempat lihat status, bayar,
   desain, dokumen, galeri) ketimbang pengganti WA.
4. **Desainnya masih gaya Booth v2** (garis hitam tebal, bayangan kaku, font mono untuk harga), padahal
   Booth sudah pindah ke **v4 "Lembut"** sejak 30 Nov (DECISIONS Booth #342). Wizard yang dulu dinamai
   "booking-v4" itu v4 milik handoff booking, isinya bergaya Booth v2.
5. Ada **2 celah keamanan nyata** → **sudah gua tambal** di sesi ini (lihat §8).

---

## 1. Angka pemakaian (data asli DB, 5 Des 2026)

| Data | Jumlah | Artinya |
|---|---|---|
| Booking dari wizard oleh klien asli | **0** | 1 draf 7 Okt (kemungkinan uji), kedaluwarsa |
| `client_bookings` total | 25 | 19 dibuat otomatis untuk 1 WO (9 Okt), 5 dashboard klien dari undangan owner, 1 draf uji |
| Bukti DP lewat portal (`payment_submissions`) | 0 | |
| Permintaan ganti jadwal/batal (`booking_requests`) | 0 | |
| Orang yang verifikasi lalu pergi (`booking_leads`) | 0 | |
| Desain lewat portal (`design_versions`) | 0 versi, 3 permintaan | |
| Akun portal (`portal_people`) | 11 orang, 7 pernah login, 3 selesai panduan | Kebanyakan login hari peluncuran |
| Undangan vendor/WO | 3 dikirim, **0 dipakai** | WO belum pernah membuka dasbornya |
| Undangan klien | 5 dikirim, 2 dipakai | |
| Acara bertanggal ≥ 1 Okt | 40 (19 direct, 20 vendor, 1 relasi) | Hanya ±5 yang punya dashboard klien |
| Booking via bot WA (`booking_inbox`) | 7 → 6 jadi event | **Bot adalah kanal booking yang hidup** |

Kesimpulan: kanal nyata = WA + bot + WO. Portal belum disambungkan ke kanal itu.

---

## 2. Yang sudah bagus (jangan dibongkar)

- **Satu jalur pembuatan event.** DP dari portal, Booking Masuk bot, dan form owner semuanya lewat
  `createBooking()` yang sama → invoice, kuitansi, jurnal, Drive konsisten.
- **Mesin ketersediaan tunggal** (`availability-load.ts`) dipakai portal dan `/api/availability` bot.
- **Harga dari DB** (`packages`/`addons` `is_public`), aturan add-on dipakai bersama wizard & form owner.
- **Login WA terbalik** (klien kirim kode TP- ke nomor Tetra) aman: kode terikat ke browser, nomor
  pengirim harus cocok, sekali pakai. Sesi: token 256-bit, hanya hash yang disimpan, cookie httpOnly.
- **Rate limiter sudah ada** (`hit_rate_limit` di Postgres, gagal = tolak). Catatan memori lama "tidak ada
  limiter" sudah basi.
- **Upload ke R2** bertanda tangan (tipe + ukuran), cek header PNG untuk desain sendiri.
- **Akses tunggal** `portalAccess`/`bookingAccess` (canPay ≠ seeMoney), dicek ulang di server.
- **Wizard-nya sendiri** enak diikuti: 4 langkah jelas, kalender dengan tanggal penuh, total + DP selalu
  terlihat di bawah, preview frame dengan nama acara klien, perbandingan ukuran cetak asli, tombol yang
  menjelaskan apa yang kurang ("Pilih durasi dulu").
- **Fitur dashboard lengkap**: anggota/undangan keluarga, dashboard bersama WO↔klien (DR-043), dasbor
  rekanan + rekap komisi (DR-044), desain frame + katalog template, galeri Booth, dokumen.
- Halaman cepat: 0,6–1 detik di desktop, tidak ada error console.

---

## 3. Audit per sudut pandang

### 3.1 Calon klien yang baru mau booking

| Temuan | Dampak |
|---|---|
| Landing **tanpa foto asli, tanpa harga, tanpa contoh hasil**. Isinya ilustrasi frame kosong bermuka senyum + "Nama acaramu". | Calon klien tidak punya alasan percaya. Kelihatan seperti template. |
| Tidak ada tombol **"Chat admin"** di mana pun di wizard. | Begitu ragu (hampir pasti untuk jasa jutaan rupiah), klien keluar ke WA dan wizard ditinggal tanpa jejak. |
| Langkah 1 minta jenis acara dulu, **tanggal baru setelahnya**. Pertanyaan nomor satu klien di WA adalah "tanggal X kosong?". | Jawaban yang paling dicari baru muncul setelah 2 ketukan. |
| Kartu jenis acara di HP setinggi ±330 px per kartu untuk satu kata. | 8 pilihan = 4 layar scroll. |
| Snapbook tampil sebagai **5 kartu add-on terpisah** (100/200/300/500/tak terbatas). | Daftar tambahan terasa panjang dan membingungkan; pola umumnya satu kartu + pilih varian. |
| Harga & tanggal pakai **font mono** (`Rp4.000.000` ala kode program). | Terlihat teknis, bukan premium. |
| Label "15 cm" terpotong di perbandingan ukuran (HP). | Bug kecil visual. |
| Backdrop ditulis "**Gratis**". | Aturan copy Tetra: pakai "Sudah termasuk". |
| **Katalog template publik memuat nama pasangan/klien asli** sebagai judul template (±25 template) dan bisa dilihat siapa pun **sebelum** verifikasi. | Risiko privasi/UU PDP. Nama klien lama dipajang tanpa izin. |
| Verifikasi WA di akhir (kirim kode) — sebenarnya familier, tapi baru diminta setelah klien mengisi semuanya. | Wajar; asal ada jalan keluar "kirim rincian ini ke admin" untuk yang belum siap DP. |

### 3.2 Klien yang sudah booking (lewat WA/bot/admin)

- **Tidak pernah tahu dashboardnya ada**, kecuali owner menekan tombol undang. Invoice/kuitansi/quotation
  (PDF dan teks WA) tidak memuat link atau QR dashboard.
- **Data basi**: tanggal, jam, paket, durasi, add-on, venue di dashboard dibaca dari salinan saat booking
  dibuat (`client_bookings`), bukan dari event. `updateBookingCore` tidak pernah menulis ke situ. Event
  yang dibuat admin/bot lalu ditautkan otomatis (DR-087) **tidak menampilkan add-on sama sekali**.
  Acara yang dibatalkan di Ops tetap tampil "resmi".
- Info yang dipelajari bot dari chat (`event_bot_updates`) masuk ke event, tapi tab "Data acara" di
  dashboard membaca tempat lain → klien tidak melihatnya.
- **Draf desain untuk acara dari bot/admin tidak memberi tahu siapa pun**: booking otomatis dibuat tanpa
  anggota, sehingga WA "draf siap" di `design-admin.ts` tidak terkirim ke siapa-siapa.
- Instagram tersimpan di dua tempat (`detail.instagram` portal vs `events.client_instagram`), tidak saling
  menyalin.
- Tidak ada **garis status** ala "Pesanan saya" (Belum DP → DP diterima → Desain → Hari H → Galeri).

### 3.3 WO / rekanan

- 19 acara satu WO sudah punya dasbor sejak 9 Okt, tapi **undangan vendor 0 kali dibuka**. Partner
  Organizer (19 event) belum diundang (catatan 9 Okt).
- Halaman `/rekanan/daftar` bagus dan jelas manfaatnya (komisi 10%/potongan 10%, semua klien di satu
  dasbor). Yang kurang: tidak ada yang mendorong WO ke sana (bot/owner tidak rutin mengirim).
- Undangan klien oleh WO lewat jalur kirim WA transaksional bot — bisa disalahgunakan untuk spam (lihat §3.8).

### 3.4 Owner

- **Dua antrean masuk terpisah**: Booking Masuk (bot) dan Booking Portal; **dua antrean bukti bayar**:
  Billing › Uang Masuk (`payment_drafts`) dan `/operations/portal` (`payment_submissions`). Bot tidak bisa
  melihat draf web, sehingga satu klien di dua jalur bisa dihitung memegang slot dua kali.
- Draf web baru **hanya** memberi kabar ke grup WA admin — tidak ada lonceng, badge, atau Telegram.
  Kalau notifikasi grup gagal, kegagalannya tidak tercatat (`notifyAdminWaGroup` mengabaikan error).
- **Tidak ada angka**: tidak ada pelacak kunjungan, langkah wizard, atau klik "Booking online". Owner tidak
  bisa tahu orang berhenti di langkah mana.
- Setelan `portal.gallery_enabled` (sekarang **true** di DB) dan `booking.cancellation_fee` (diisi tapi
  **tidak pernah dibaca kode**) hanya bisa diubah lewat SQL, tidak ada di halaman Pengaturan.
- Saat menerima permintaan ganti tanggal, owner harus mengedit event manual dulu; saat menerima
  pembatalan, booking jadi batal tapi **event tidak ikut batal**.

### 3.5 Jakob's Law

> "Pengguna menghabiskan sebagian besar waktunya di situs lain. Artinya mereka ingin situsmu bekerja
> seperti situs-situs yang sudah mereka kenal." — Jakob Nielsen (2000)

Model mental klien Tetra dibentuk oleh: **WhatsApp** (cara pesan vendor acara), **Shopee/Tokopedia**
(pilih varian, "Pesanan saya", bayar QRIS/VA), **Traveloka/tiket.com** (cari tanggal dulu, baru pilih),
dan **web vendor wedding lokal** (galeri hasil + tombol WA mengambang).

| Pola yang sudah mereka kenal | Kondisi portal | Saran |
|---|---|---|
| Kotak "cek tanggal" di hero (Traveloka) | Tanggal baru di langkah 1b | Hero landing: "Cek tanggal acaramu" → langsung tahu kosong/penuh |
| Tombol WA mengambang di web vendor | Tidak ada | Tombol "Tanya admin" di semua halaman portal, membawa ringkasan pilihan + kode |
| Pilih varian dalam satu kartu (Shopee) | Snapbook 5 kartu terpisah | Satu kartu Snapbook + pilih jumlah tamu |
| Halaman produk menampilkan foto hasil | Ilustrasi kosong | Foto acara & cetakan asli Tetra |
| "Pesanan saya" dengan garis status | Dashboard bergaya panel admin Booth (sidebar) | Garis status + "langkah berikutnya" di atas |
| Bayar QRIS/VA otomatis | Transfer manual + unggah bukti (juga familier untuk vendor kecil) | Pertahankan; QRIS Midtrans nanti (fase 4) |
| Link di invoice untuk cek status (marketplace) | Invoice tanpa link | Link + QR dashboard di semua dokumen |
| Login OTP | Login WA terbalik (kirim kode) | Sudah cukup familier (mirip klik-untuk-chat). Pertahankan. |

Catatan: Jakob's Law bukan larangan berinovasi. Yang bagus dan boleh tetap unik: preview frame dengan nama
acara klien dan perbandingan ukuran cetak asli. Yang perlu diubah adalah hal-hal yang membuat klien
"berpikir dulu" padahal di aplikasi lain sudah otomatis.

### 3.6 UI / visual — v2 vs v4 Booth

Portal sekarang (gaya Booth v2): kertas `#F8F7F4`, garis tinta 1,5 px di semua kartu, bayangan geser
kaku, CTA kuning butter tebal (800), mint untuk pilihan, panel warna berganti per langkah
(lavender/peach/biru/mint), garis putus-putus, font mono Geist untuk angka.

Booth v4 "Lembut" (spec `TETRA BOOTH APP/tetra-booth/docs/design/v4/DESIGN.md`, token
`packages/ui/src/tokens.css`): kanvas `#F2F3EF`, kartu `#FCFCFA` **tanpa garis** dengan bayangan lembut,
radius 20/24/32, CTA **pill grafit** `#23272B`, aksen sage `#D9E8DF`/`#3C705B`, peringatan blush, hanya
Plus Jakarta Sans (berat 400/500/600, tanpa 700/800), angka sans + `tabular-nums`, gerak lembut
`cubic-bezier(.23,1,.32,1)`, tekan = mengecil 0,97.

| Bagian | Sekarang | v4 |
|---|---|---|
| Latar | `#F8F7F4` + panel warna per langkah | `#F2F3EF` polos, satu kanvas |
| Kartu | putih + garis tinta + bayangan geser | `#FCFCFA`, tanpa garis, bayangan lembut |
| CTA utama | kuning, tebal 800 | pill grafit, 500–600 |
| Pilihan aktif | mint + bayangan mint | isi sage / cincin sage-deep |
| Pemisah & ikon | putus-putus | garis rambut 1 px, lingkaran sage |
| Angka | Geist Mono | Jakarta + tabular-nums |
| Sukses/peringatan | hijau `#5DB978` / coral | sage-deep / blush |

Skala kerja: ±355 kode warna v2 ditulis langsung di 11 file (steps.tsx 96, wizard.tsx 43,
portal-view.tsx 31, akun/booking/[code] 29, booking/ui.tsx 25, dll.) + ±70 pemakaian `layered()`/`SEL`/dashed.
Cara termurah meniru Booth #349: ganti nilai variabel `.tp` + konstanta di `booking/ui.tsx` ke nilai v4,
lalu ganti massal kode warna v2→v4, lalu rapikan struktur (hapus panel warna & garis).
Komponen Booth yang bisa langsung dipinjam: `Button`, `MetaList`, `HourTabs`, toggle & dialog dari
`GallerySettings.tsx`, tab pill `GalleryView.tsx`, `DaysRing` (cocok untuk hitung mundur DP/hari H).

### 3.7 Frontend

- **Wizard memuat polyfill kripto Node ke browser**: `src/lib/portal/core.ts` meng-import `node:crypto`
  dan dipakai komponen klien → `/booking` ±268 KB gzip (satu chunk 130 KB gz berisi crypto-browserify).
  Berat di paket data HP. Perbaikan: pindahkan `randomCode/newToken/sha256` ke modul khusus server.
- `wizard.tsx` (3.074 baris) dan `steps.tsx` (3.303 baris) terlalu besar untuk dirawat; pecah saat
  migrasi v4, bukan sebagai proyek terpisah.
- Tidak ada `error.tsx`/`loading.tsx` khusus portal → kalau error, klien melihat halaman error bertuliskan
  "**Tetra Ops** ngga bisa load".
- Kontrol native yang dilarang aturan proyek: `<textarea>` polos di `portal-view.tsx`, `design-section.tsx`,
  `change-request.tsx`; `type=color`/`type=range` di `own-design-upload.tsx`.
- Host booking mewarisi judul PWA "Tetra Ops" dan ikon Ops.
- **Tidak ada gambar OG**: link booking yang dikirim lewat WA tampil tanpa gambar pratinjau.
- Halaman diberi `noindex` (termasuk landing). Ini wajar kalau website utama yang jadi pintu SEO —
  **pertahankan**, tapi tambahkan gambar OG.

### 3.8 Backend & keamanan

| # | Prioritas | Temuan | Status |
|---|---|---|---|
| 1 | **Kritis** | Masuk lewat email bisa mengambil alih acara nomor orang lain: ketik nomor WA klien + email sendiri → `/akun` menautkan semua acara nomor itu (DR-087) → lihat venue/tagihan, ubah venue/PIC yang ikut tersinkron ke event (kru bisa ke lokasi salah). | ✅ **Ditambal** |
| 2 | Tinggi | `?tab=pembayaran` tetap menampilkan tagihan & riwayat untuk klien yang tidak boleh lihat harga (klien WO potongan langsung) → harga Tetra = modal WO bocor. | ✅ **Ditambal** |
| 3 | Tinggi | Terima bukti DP tidak atomik: klik dobel / dua owner / coba ulang → event dobel + jurnal DP dobel (kelas insiden Juni). | ✅ |
| 4 | Tinggi | Slot ditahan tanpa batas waktu oleh `menunggu_konfirmasi`; bukti DP gambar apa pun diterima; saat owner menerima, ketersediaan tidak dicek ulang → dua DP bersamaan untuk satu slot bisa sama-sama diterima. | ✅ |
| 5 | Sedang | Undang anggota lewat jalur WA transaksional bot (lepas dari batas 15/hari) → nomor Tetra bisa dipakai spam dan berisiko diblokir WhatsApp. | ✅ |
| 6 | Sedang | Hitungan percobaan kode email dibaca-lalu-ditulis (race) dan tanpa batas per IP. | ✅ 6 Des: penghitung atomik `hit_rate_limit` per kode (5x) + per IP (30x/jam) |
| 7 | Sedang | Tiga mesin harga (wizard, pembuatan event, quotation bot). Event memakai harga termurah untuk durasi itu; selisih baru terlihat sebagai catatan setelah diterima. `quoted_total` bisa beku 30 hari. | ✅ lewat P1 #11 (`hargaDurasi()` satu aturan + test lintas-mesin). `quoted_total` beku **dibiarkan sengaja**: harga yang dijanjikan ke klien dipegang; selisih muncul sebagai catatan saat DP diterima |
| 8 | Sedang | Error ditelan jadi data kosong: `loadCatalog`, `loadMyBookings` → DB tersendat = wizard kosong / "Belum ada booking". | ✅ 6 Des: `loadCatalog`, `loadMyBookings`, `vendorForPhone`, `paidBeyondDp` melempar error → halaman error portal / pesan "coba lagi" (form batal/pindah tanggal tidak lagi macet) |
| 9 | Sedang | `/akun` menulis ke DB setiap dibuka (sinkron vendor + tautan klien) dengan pencarian `like '%NNNN'` tanpa index → makin lambat seiring data. | ✅ dicek 6 Des: hanya menulis saat ada tautan baru (sisanya baca). Index ditunda: 191 event, scan <1 ms; pasang trigram/kolom tail-9 kalau event sudah ribuan |
| 10 | Rendah | Link undangan bisa dipakai ulang 14 hari & tidak bisa dicabut; kode booking bisa ditebak keberadaannya dari pesan error; tanpa header keamanan (halaman bisa di-frame); kunci tanda tangan PDF = `MCP_API_TOKEN`; perbandingan token bot tidak constant-time. | ✅ 6 Des: link undangan dicabut saat anggota dikeluarkan / akses vendor dicabut (`cabutUndangan`; pakai ulang di HP lain tetap, DR-045); kode salah & kode orang lain = layar yang sama; header `frame-ancestors 'self'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy` di semua rute; token Bearer bot & cron dibandingkan constant-time (`bearerMatches`). Kunci PDF tetap turunan `MCP_API_TOKEN` (HMAC berprefix `pdf-link:`, umur pendek) — sengaja, tercatat di kode |
| 11 | Sedang | Nama klien asli di katalog template publik (lihat §3.1). | ✅ label; gambar preview dibiarkan (keputusan Rama) |

### 3.9 DevOps

- **Tanpa pemantauan**: tidak ada Sentry/analytics; hanya `console.error`, log Vercel Hobby singkat.
- Test hanya untuk logika murni (39 test); tidak ada test untuk login, cek akses aksi, dan persetujuan DP.
  ✅ 6 Des: test regresi celah kritis #1 (`src/lib/portal/link-guard.test.ts`: akun tanpa verifikasi WA tidak
  menautkan acara), terbukti gagal kalau penjaganya dicabut. Uji jalur asli (sesi portal sementara + Playwright,
  sesi dihapus sesudahnya) dipakai untuk #10. Persetujuan DP diuji lewat RPC atomik (#3).
  ⏳ Pemantauan error (Sentry gratis) butuh Rama membuat akun; sampai itu, log Vercel + toast/halaman error.
- Fase 4 Midtrans belum ada kodenya (kolomnya sudah ada di DB); bucket Supabase `portal-private` tidak dipakai.
- Pengambilan data Booth di halaman booking berurutan 2× dengan timeout 5 detik → kalau Booth lambat,
  halaman bisa menunggu sampai 10 detik.

---

## 4. Peta sinkronisasi sekarang

```
tetraphoto.com (13 tombol WA; link booking hanya di menu) ─┐        Chat WA ─► bot ─► POST /api/bot/booking
Booth landing / ?promo= ───────────────────────────────────┤                              │
                                                           ▼                              ▼
                    booking.tetraphoto.com (wizard)                                 booking_inbox
                    verifikasi WA (kode TP-) ──► booking_leads (0)                        │
                                 ▼                                                        │
                  client_bookings draf ──► hanya grup WA admin                            │
                                 ▼ unggah bukti DP                                        │
                  payment_submissions ──► Telegram + lonceng + badge                      │
                                 ▼ owner "Terima" (/operations/portal)                    ▼ owner (Booking Masuk)
                                 └──────────► createBooking() ◄── form booking owner ─────┘
                                                   │ invoice · kuitansi · jurnal · Drive
                                                   ▼
                                                 events ──► Antrean Desain ──► Booth (webhook/outbox)
                                                   │            └► WA "draf siap" (tak terkirim kalau booking tanpa anggota)
                                                   ✗ perubahan event TIDAK kembali ke dashboard klien
```

---

## 5. Daftar perbaikan, urut prioritas

**P0 — keamanan & uang (kerjakan dulu)**
1. ✅ Celah login email (sudah).
2. ✅ Tab Pembayaran bocor (sudah).
3. ✅ Persetujuan DP berklaim (anti-dobel) + `event_id` dijaga (6a4bd65e).
4. ✅ 1 bukti DP menunggu per orang (WO 5), draf kedaluwarsa ditolak, slot dicek ulang saat diterima.
   Sengaja **tanpa** kedaluwarsa 48 jam: klien yang sudah transfer jangan kehilangan slot karena admin telat cek.
5. ✅ Undang anggota & WA klien dari draf WO hanya untuk akun terverifikasi WA + batas 60/hari total.
6. ✅ Label template ke klien = kode katalog / "Template 3 · 4R" (angka di depan supaya tidak terbaca bot
   sebagai kode). Nama di gambar preview **dibiarkan** — keputusan Rama 5 Des: itu hanya contoh preview.

**P1 — data benar & tersambung**
7. ✅ Dashboard membaca tanggal/jam/paket/add-on/venue/status **langsung dari event**; batal di Ops = batal di portal
   (abd8879e, `overlayEvent`). Terbukti di produksi: VNJ87C 2→3 jam, MMM3B9 add-on Break Time muncul.
8. ✅ Draf desain untuk booking tanpa anggota dikirim ke nomor klien utama acara; membuka link dari WA langsung
   menautkan acara (DR-087). Sengaja tanpa membuat akun anggota yang belum terverifikasi.
9. ✅ Info bot yang masuk ke event (venue/maps/nama acara) ikut tampil lewat overlay. ⏳ Instagram dua kolom dibiarkan:
   `detail.instagram` dikirim ke Booth, `events.client_instagram` tidak (beda izin, DR-083).
10. ✅ Booking Masuk = antrean tunggal: bukti bayar, permintaan, dan draf web tampil di atas kartu bot (komponen
    `WebQueue`, dipakai juga di Booking Portal). Klien yang sama di dua jalur ditandai di kedua kartu. Badge, lonceng,
    dan Telegram portal mengarah ke Booking Masuk. Bot: `POST /api/bot/klien` → `booking_web` (kontrak §21)
    (dacc7703, 5f9fd99b). ✅ Kontrak `kode_web` (fedfe6ed, API spec §26): bukti WA & booking chat untuk klien yang
    punya booking web ditempel ke kartu web — satu bukti hanya lewat Terima DP (RPC atomik `tempel_draft_ke_web`).
    ⏳ Klien tanpa booking web tetap memakai alur bukti WA (`payment_drafts`, Billing › Uang Masuk) — memang terpisah.
11. ✅ `hargaDurasi()` (src/lib/pricing/paket.ts) dipakai wizard, event, dan quotation; tarif tambahan durasi quotation
    dari harga add-on extend di katalog (ad673f70). Dicek ke DB: tidak ada selisih harga antar-mesin hari ini. Test
    lintas-mesin terbukti gagal kalau aturan kembali berbeda. ⏳ `quoted_total` draf tetap beku (catatan selisih saat
    DP diterima sudah ada).

- ✅ Bonus: kartu Data acara melebar 30px di HP (bug lama, fieldset) diperbaiki (2f3f9918).

**P2 — pintu masuk & pengukuran**
12. ✅ Link dashboard di invoice, kuitansi, dan nota lunas yang tertaut acara: footer PDF + satu baris di pesan WA
    bawaan (8cf80729), hanya kalau penerima = nomor klien utama (401b0f62, masukan hermes-c4: WO/PIC dapat dashboard
    kosong). Quotation tidak (belum ada acara), render API merek lain tidak. ⏳ QR dilewati: PDF dibaca di
    HP yang sama, QR tidak bisa dipindai dari layar sendiri. ❌ Pesan galeri sengaja tidak ditambah link dashboard
    (5 Des): pesannya sudah membawa link galeri + ulasan Google (teks Rama hari itu); dashboard sesudah acara hanya
    berisi galeri yang sama → link ketiga cuma memanjangkan pesan. Pengingat H-1 ke klien sebelum acara tidak ada
    (H-1 yang ada = briefing crew). Bilang kalau tetap mau ditambah.
13. ✅ Gambar OG 1200×630 palet Booth v4 + `og:*` lengkap, tetap noindex (a68d95f1). Terlihat di produksi.
14. ✅ Website (repo website 39a333b): hero "Lihat Galeri" → "Booking Online"; semua tautan booking (header, menu HP,
    pricelist, hero) membawa `utm_source=website` dan dicatat. ⏳ Kartu paket & tab bar HP tidak diubah (tab bar
    5 slot penuh; Booking online sudah ada di Menu). ✅ Wizard membaca `?tanggal=YYYY-MM-DD&paket=<kategori>`
    (selain `?promo=`): tanggal terisi di kalender & lembar cek tanggal, paket terpilih; tanggal lewat/ngawur dan
    paket tak dikenal diabaikan; kalau data bulan masuk dan tanggalnya penuh, kalender dibuka lagi bertanda penuh.
    Bisa dipakai bot/CS sekarang, mis. `booking.tetraphoto.com/booking?tanggal=2027-01-13&paket=photobooth_classic`.
    ✅ Pemilih tanggal di website **sengaja tidak dibuat** (6 Des): tombol Booking Online di website langsung membuka
    pembuka booking yang tombol utamanya "Cek tanggal acaramu" dengan kalender ketersediaan asli; kalender kedua di
    website tidak punya data ketersediaan dan hanya menambah satu layar. Parameter tetap dipakai bot/CS.
15. ✅ Corong booking di Website › Pengunjung: `website_events` dapat `klik-booking` (dari website) dan `wizard`
    (tiap layar, `POST /api/portal/langkah`, publik + saring robot + 120/jam per pengunjung). Migrasi
    `20261205f_booking_corong.sql` sudah jalan (60ac57c0, 6590111e). Diuji ujung-ke-ujung di produksi, baris uji dihapus.
16. ✅ Draf web baru → grup WA + Telegram grup owner + lonceng; error insert dicatat (edd6594e).

**P3 — tampilan & kebiasaan klien**
17. ✅ Migrasi ke v4 "Lembut" (bc3e02b2): token v4 di `portal.css` + jembatan nama v2 → nilai v4 (pola tetra-booth
    #349); ~630 kode warna v2 di 26 file dipetakan (warna kain backdrop & kunci kroma tidak); garis tinta/putus-putus →
    hairline, bayangan berlapis → bayangan lembut; tombol pill (utama graphite, tekan scale .97 160 ms); terpilih = sage +
    cincin sage-deep; Geist Mono dibuang (angka Plus Jakarta tabular); dekorasi lingkaran & emoji halaman masuk dibuang.
    Diperiksa screenshot HP 390 + desktop 1230: pembuka, tanggal, lokasi, paket, dashboard (ringkasan/data/desain),
    daftar booking, undangan.
    ✅ Foto asli (7def3a32): 5 Des Rama — semua klien setuju fotonya dipakai. PrintPreview kini memakai potongan foto
    galeri tetraphoto.com (`public/portal/contoh/*.webp`, hanya area foto, tanpa nama/QR klien). Butuh foto lebih
    banyak/baru → ambil dari galeri klien di R2 Tetra Booth (izin Rama).
    ✅ Memecah file (lihat #20).
18. ✅ Tanggal dulu + Tanya admin + Snapbook satu kartu (c03ee7e3). Tombol utama pembuka = "Cek tanggal acaramu" →
    lembar kalender ketersediaan (bottom sheet di HP, dialog di desktop; komponen `MonthCal` sama dengan langkah
    tanggal) → "Booking tanggal ini" masuk wizard dengan tanggal terisi; "Belum tahu tanggalnya? Mulai booking" tetap
    ada. "Masuk" pindah ke pojok kanan atas HP. Tombol "Tanya admin" melayang di HP (di atas bar bawah, hilang di
    langkah OTP) + link panel kiri desktop → WA berisi ringkasan acara/tanggal/kota/paket. Lima tier Snapbook jadi
    satu kartu + pilihan jumlah tamu (fieldset, satu tier lewat `pickAddon`). Kalender terkunci saat ketersediaan
    dimuat dan menulis "belum bisa dicek, admin yang memastikan" kalau gagal (dulu diam = semua tampak kosong).
19. ✅ Garis status ala "Pesanan saya" (dashboard ringkasan). Kartu "Langkah berikutnya" + stepper sudah ada sejak
    awal; sekarang stepper jadi garis 6 tahap Booking → DP → Desain → Lunas → Hari H → Galeri (titik + label,
    satu baris di HP 390; dulu chip yang patah dua baris dan tanpa Galeri). Sesudah acara tanpa galeri → tahap
    Galeri (dulu berhenti di Hari H). Booking batal/kedaluwarsa tidak menampilkan garis. Grid 4 kartu angka
    seragam diganti satu kartu berisi baris (label kiri, nilai kanan, ketuk = buka tab), sejalan dengan "Detail acara".
20. ✅ Diet bundle + kerapian teknis (7b0f9984, cbd05bca): `randomCode/newWaCode/newToken/sha256` pindah ke
    `src/lib/portal/crypto.ts` (hanya server); guard test menjaga `core.ts` bebas `node:crypto`. JS halaman booking di
    produksi **439 → 308 KB gzip**, chunk kripto 130 KB hilang. `(portal)/error.tsx` (bahasa klien + kode gangguan) dan
    `loading.tsx` (kerangka tenang). 6 textarea → `TextArea` portal (tumbuh mengikuti isi + hitungan karakter dari 80%);
    `type=color` → pilihan warna (tebakan dari desain di depan, ketuk-di-gambar tetap ada); `type=range` → slider Radix.
    Shortcut layar utama iOS kini "Tetra Photobooth". Ikon tab tetap logo "tetra." (itu merek Tetra, bukan khusus Ops).
    ✅ `wizard.tsx` (3.278 baris) dan `steps.tsx` (3.463) dipecah tanpa mengubah kode: `use-booking.tsx` (state &
    aksi), `intro.tsx`, `done.tsx`, `left-panel.tsx`, `steps-acara.tsx` (fase 1), `steps-paket.tsx` (fase 2–3),
    `steps-data.tsx` (fase 4–5), `steps-kit.ts` (gaya bersama). Isi dibandingkan baris per baris dengan aslinya
    (hanya beda pemenggalan formatter); diuji jalur pembuka → tambahan HP+desktop, layar judul/desain/kontak/
    dashboard/verifikasi/cek.
    ✅ Reset data demo (`clearDemo`) tidak lagi diam saat gagal. Akar masalah: 2 event uji "bayar fee crew sekaligus"
    (30 Nov) bertanda demo punya jurnal (sudah dibalik, netto Rp0); FK jurnal menggagalkan seluruh hapus event,
    errornya ditelan → semua event demo lama tertinggal. Sekarang event demo berjurnal dibiarkan (jejak buku utuh),
    setiap langkah dicek dan gagal = toast berisi tabelnya. Diuji lewat tombol Reset: 4 event demo lama terganti,
    2 event uji berjurnal tetap ada.

---

## 6. Fitur / halaman baru yang layak (setelah P0–P2 beres)

| Ide | Kenapa |
|---|---|
| ✅ **"Kirim rincian ke admin"** (5 Des) — kartu "Belum siap isi data?" di langkah Data kamu → WA admin berisi nama, acara, tanggal & jam, lokasi, paket, backdrop, tambahan, nama cetakan, perkiraan total. Tanpa kode draf: draf baru ada setelah verifikasi WA, dan pesannya datang dari nomor klien sendiri. Klik dicatat di corong (`website_events` label `rincian`). Tombol "Tanya admin" melayang disembunyikan di langkah ini (satu ajakan WA). Format dikabarkan ke sesi Hermes. | Jembatan wizard ↔ WA. Klien yang belum siap DP tidak hilang; wizard jadi "kalkulator harga" yang menyuplai bot. |
| ✅ **Cek tanggal publik** — lewat P3 #18: tombol utama pembuka booking.tetraphoto.com "Cek tanggal acaramu" → kalender ketersediaan → "Booking tanggal ini". Pemilih tanggal di website: lihat P2 #14. | Menjawab pertanyaan nomor satu tanpa chat. |
| ✅ **Kartu galeri + "Pesan lagi" setelah acara** (6 Des) — kartu Langkah berikutnya sesudah hari H: ada galeri → "Lihat galeri" + tautan "Pesan Tetra lagi untuk acara berikutnya"; belum ada galeri → "Terima kasih sudah memakai Tetra" + tombol "Pesan lagi". Keduanya ke `/booking?paket=<paket acara ini>`. Sekalian membetulkan teks lama yang masih bilang "Tim desain sedang menyiapkan frame-mu" sesudah acara lewat. Kartu galeri sendiri sudah ada (tab Galeri foto, kontrak Booth §5). | Klien lama & referensi teman; dashboard tetap berguna setelah hari H. |
| ⏳ **Minta ulasan setelah acara** → testimoni asli di landing. Permintaan ulasan sudah jalan: pesan terima kasih + galeri ke klien sesudah acara membawa link ulasan Google (saklar `gallery_thanks_enabled` nyala). Testimoni placeholder di website sudah dicabut 4 Des. **Sisa = Rama**: pilih 3–5 ulasan Google asli (dengan izin klien) untuk dipasang di website; ambil otomatis dari Google butuh API berbayar (billing Google gagal, kebijakan gratis dulu). | Website memakai testimoni placeholder; ini sumber yang jujur. |
| ✅ **Halaman angka portal untuk owner** (6 Des) — bukan halaman baru: kartu "Booking online" di Website › Pengunjung dapat daftar **Hasil**: kirim rincian ke admin (WA), booking web masuk, kirim bukti DP, DP diterima jadi acara, dalam periode yang sama (7/30/90 hari). Booking web = `client_bookings` non-demo, bukan salinan event admin (`undangan-admin`). Persen terhadap orang yang membuka halaman booking; disembunyikan selama data langkah belum ada. Data per 6 Des masih tipis: 90 hari = 1 booking web (kedaluwarsa), data langkah baru terkumpul sejak 5 Des. | Supaya keputusan berikutnya pakai data. |
| ✅ **Setelan portal di Pengaturan** (6 Des) — bukan halaman baru: Pengaturan › System Configuration punya kategori **Portal booking** (DP minimum, masa berlaku draf, batas revisi desain, saklar Acara & Galeri, versi syarat) dengan keterangan bahasa awam. Biaya batal **sengaja tidak** dijadikan setelan: mengikuti teks kebijakan refund publik di tetraphoto.com (`refundEstimate`), kalau bisa diubah di sini angkanya bisa beda dengan teks website. `booking.cancellation_fee` ditandai "Tidak dipakai sistem". Catatan: `default_dp_minimum` (Financial) ≠ `booking.dp_minimum` (portal); keduanya Rp500.000. | Tanpa SQL. |
| QRIS Midtrans (fase 4) | Butuh akun produksi; nanti. |

---

## 7. Usulan urutan kerja (1–2 milestone per sesi)

1. **M1** ✅ celah keamanan kritis (sesi ini).
2. **M2** P0 sisa: DP atomik, tahan slot, undangan, nama template.
3. **M3** Sinkron Ops → dashboard (P1 #7–9).
4. **M4** Pintu masuk: link/QR di dokumen + gambar OG + pelacak (P2 #12, 13, 15, 16).
5. **M5** Website: CTA booking & cek tanggal (repo website, P2 #14).
6. **M6** Migrasi v4 tahap token + foto asli + diet bundle (P3 #17, 20).
7. **M7** UX Jakob: cek tanggal di hero, tombol tanya admin, garis status, "Kirim rincian ke admin".
8. **M8** Owner: antrean masuk tunggal + halaman angka + setelan portal.

---

## 8. Yang sudah dikerjakan di sesi audit ini

Commit `29362907` — `fix(portal): masuk lewat email tidak lagi membuka acara nomor orang lain`:
- `linkClientEvents` hanya berjalan untuk nomor yang sudah diverifikasi lewat WA
  (`src/lib/portal/event-booking.ts`), `wa_verified_at` ikut dimuat di sesi (`src/lib/portal/auth.ts`).
- Verifikasi WA pertama atas akun "email saja" memutus sesi lamanya (`src/lib/actions/portal-auth.ts`).
- `?tab=pembayaran` dialihkan ke Ringkasan bila `!seeMoney` (`src/app/(portal)/akun/booking/[code]/page.tsx`).
- Efek ke pengguna asli: tidak ada — semua 8 verifikasi yang pernah berhasil lewat WA; orang yang masuk
  lewat link undangan tetap melihat booking yang diundang (ditautkan langsung).

## 9. Keputusan Rama (5 Des 2026: "sesuai rekomendasi kamu semua" → DR-091)

1. **Posisi portal**: pendamping WA (disarankan) atau mesin booking utama?
2. **Desain v4**: langsung ikuti spec Booth v4 yang sudah ada (disarankan, tanpa handoff baru) atau bikin
   desain baru di Claude Design dulu?
3. **Nama di katalog template**: ganti jadi kode/nama generik (disarankan) atau minta izin klien?
4. **Website**: boleh tambah tombol "Cek tanggal / Booking online" sejajar WA di hero & tab bar?
