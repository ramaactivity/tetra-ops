# Booking v5 — alur ujung ke ujung, HP dulu (rancangan 7 Des 2026)

Dasar: perintah Rama 7 Des ("halaman booking mobile first… rancang alur end to end pakai hukum desain biar ga banyak
revisi"), enam hukum (`~/.claude/HUKUM-DESAIN.md`), audit HERMES `AUDIT-6-HUKUM-BOOKING-WEB-2026-12-07.md`, dan kode
sekarang (`src/components/portal/booking/*`). Status: **RANCANGAN, menunggu ACC Rama** sebelum dibangun.

## Prinsip yang mengikat semua layar
1. **HP 390 px adalah desain utamanya.** Desktop = versi HP yang dilebarkan + panel konteks kiri, bukan sebaliknya.
2. **Satu layar satu keputusan** (Hick). Layar yang tidak menanyakan apa pun dihapus.
3. **Maks 3 lapis teks per layar** (Miller): judul · satu kalimat · isi. Fakta angka berkelompok (5 × 15 cm, Rp2.500.000).
4. **Tombol utama selalu di bar bawah, di zona jempol** (Fitts). Tidak ada yang mengambang di atas konten.
5. **Gambar menjelaskan, teks menegaskan.** Kalau gambar sudah menunjukkan, teks tidak mengulang (anti dobel).
6. **Puncak = "tanggalmu kami tahan", akhir = "bukti DP terkirim"** (Peak-End). Tiap layar ditutup dengan satu tindakan.
7. Konvensi cara pakai tetap (Jakob): tombol kembali kiri atas, bantuan kanan atas, tombol lanjut bawah, geser = pilih.

## Dua jalur masuk

### A. Dari link bot (sudah terisi) — target 5–8 ketukan
`Lanjutkan booking` → **Cek data dari chat** (satu layar: baris fakta + "Ubah", yang kurang ditanya di tempat) →
**Tambahan (opsional, satu baris)** → **Setuju & kirim** → **Bayar DP** (di layar sukses). Progres 3 kelompok:
Cek data · Setuju · Bayar DP. *(Sekarang: lompat ke layar kosong pertama lalu jalan biasa — ini diganti.)*

### B. Publik (website/IG) — tetap bertahap, tapi lebih pendek
Pembuka → Tanggal & jam → Jenis acara → Lokasi → Paket & durasi → **Ukuran cetak** → **Backdrop** → Tambahan →
Nama di cetakan → Kontak (+ kode WA) → Ringkasan → **Sukses + Bayar DP**.
Dihapus dari urutan: layar "info desain" dan "info dashboard" (tidak menanyakan apa pun → isinya pindah ke layar sukses).

## Perubahan per layar

| Layar | Masalah sekarang | Rancangan | Hukum |
|---|---|---|---|
| Ukuran cetak | Frame muncul 2× (kartu perbandingan + 3 kartu pilihan), ukuran tidak terasa | **Satu panggung interaktif**: cetakan terpilih digambar skala asli **di samping siluet HP (±15 cm)** di atas "meja". Di bawahnya 3 pil geser *Strip 2R · 4R · Polaroid* (≥44 px). Ganti pil → cetakan berubah ukuran halus (250 ms, ease-out; tanpa animasi kalau "kurangi gerak"). Satu baris fakta: *5 × 15 cm · 3 foto · muat di dompet*. "Belum tahu, nanti saja" = tautan teks. | Jakob (benda sehari-hari jadi pembanding), Hick, Miller, Fitts |
| Backdrop | Satu layar dengan ukuran cetak, tombol bawah bilang "Pilih format" padahal backdrop di bawah lipatan | Layar sendiri. "Sudah termasuk" (bukan "Gratis"), nama warna Indonesia | Hick, Jakob |
| Tambahan | "Apa ini?" 44×23 px, 12 buah rapat | Seluruh kartu bisa diketuk → lembar penjelasan dari bawah | Fitts |
| Nama di cetakan | Contoh "Rina & Dimas" adalah tombol pengisi | Contoh jadi teks abu-abu di kolom | Hick |
| Intip template | Membuka file gambar di tab baru (keluar wizard) | Lembar pratinjau besar di dalam halaman, geser kiri-kanan | Jakob |
| Kontak & venue | Venue "boleh menyusul" tapi DP dikunci sampai venue terisi | **Butuh keputusan Rama (#1)** | Postel |
| Sukses | "Booking terkirim!" lalu "Lengkapi 3 data" (selalu, walau sudah diisi); DP ada di dasbor → tab Pembayaran | Puncak: **"Tanggalmu kami tahan, tinggal DP"** + form DP langsung di layar itu (rekening, nominal terisi, unggah, *nama di rekening pengirim kalau beda*). Yang kurang dihitung sungguhan (`missingForDp`). Akhir: "Bukti terkirim, admin cek, kamu dikabari di WhatsApp". | Peak-End, Fitts, Postel |
| Header HP | (sudah) | Tanya admin kanan atas, titik progres | Jakob, Fitts |

## Keputusan yang perlu Rama
1. **Venue sebelum DP**: (a) *boleh menyusul, DP tidak dikunci* — admin menagih nama venue belakangan **(rekomendasi: klien sering belum pasti venue saat DP)**, atau (b) wajib diisi di wizard.
2. **Form DP langsung di layar sukses** (bukan di dasbor) — rekomendasi: ya.
3. **Siluet HP sebagai pembanding ukuran** di layar Ukuran cetak — rekomendasi: ya (paling dikenal klien; tinggi HP ≈ 15 cm = tinggi 4R & strip).
4. **Ukuran fisik polaroid**: dihitung dari kanvas template 900×1200 px pada 300 dpi = **7,6 × 10,2 cm**. Benar begitu cetakannya?

## Urutan kerja (1–2 milestone per sesi)
- **M1**: panggung Ukuran cetak + backdrop jadi layar sendiri + hapus 2 layar info + perbaikan kecil (Gratis, contoh nama, "Apa ini?").
- **M2**: jalur A "Cek data dari chat" + layar sukses = form DP + aturan venue + nama pengirim.
- **M3**: kartu Booking Masuk untuk link (status, edit isian admin, kirim ulang/cabut, penanda nyangkut) + baris corong.
Tiap milestone diuji di HP 390 & 360 dulu (ketuk sungguhan sampai kirim pakai nomor demo), baru desktop 1230.

---

# v5.1 — Audit ukuran & sistem huruf HP (7 Des 2026, menunggu ACC Rama)

Pemicu: Rama 7 Des — "chip dan pill terlalu besar untuk mobile, tidak proporsional, teks tidak punya hierarki & aturan
tipografi yang jelas, layout berantakan, AI slop; cek Atapura Ops". Acuan: `~/Proyek/Atapura Ops/DESIGN.md` (sistem HP yang
sudah lolos penilaian Rama setelah versi pertama dinilai 3/10 karena "huruf & komponen terlalu besar, memaksakan tampilan
desktop di HP") + enam hukum (`~/.claude/HUKUM-DESAIN.md`).

## Temuan (dihitung dari kode `src/components/portal/booking/*`, dipotret di 390 px)
| Hal | Sekarang | Masalah |
|---|---|---|
| Ukuran huruf | **19 ukuran** (10–76 px); 11 ukuran berdesakan di 12–20 | Selisih 1–2 px = tidak terbaca sebagai tingkat. Isi teks HP 15–19 px (Atapura: isi maks 15) |
| Bobot huruf | **600 dipakai 140×, 400 hanya 1×**, ada 800 | Semua tebal → tidak ada yang menonjol (Hick: mata harus memilih sendiri) |
| Tinggi kontrol | **11 tinggi** (40/44/46/48/50/52/54/56/58/60/64) | Tombol bawah 56, isian 54 (teks 17), chip jam 52 (teks 17), baris durasi 58, swatch 64 |
| Radius / jarak | **15 radius**, **17 nilai jarak** | Tidak ada token; tiap layar mengarang angkanya sendiri |
| Kepala layar HP | Pita pastel ±190 px (22% layar) + label fase kapital + judul 25 + sub + **thumbnail cetakan yang sama di 10 layar** | Dekorasi berulang memakan layar; thumbnail = frame tampil dobel (keluhan Rama sebelumnya) |
| Jenis acara | Kartu 2 kolom ±128 px, 8 pilihan → harus digulir | Hick/Fitts: pilihan terpotong di bawah lipatan |
| Kotak dalam kotak | Panel warna kain di dalam daftar kartu; tiap pilihan kartu bergaris sendiri | Atapura melarang; pakai grup daftar (gaya Pengaturan iOS) |
| Ringkasan | Link "Ubah" diulang 12× | Kebisingan; konvensi iOS = seluruh baris bisa diketuk + chevron |

## Usulan sistem (satu sumber: token di `steps-kit.ts`, semua layar memakainya)

### Huruf — hierarki dari ukuran & warna, bukan ketebalan (Miller, Hick)
| Token | HP (ukuran/baris, bobot) | Dipakai untuk |
|---|---|---|
| `judul` | 22 / 28, 600, −0,02em | Pertanyaan layar (maks 2 baris) |
| `bagian` | 17 / 22, 600 | Judul lembar bawah, judul kelompok besar, total |
| `baris` | 15 / 20, 500 | Nama pilihan (paket, jam, backdrop, tambahan) |
| `isi` | 14 / 20, 400 | Teks biasa, tombol kecil, chip pilihan |
| `sub` | 13 / 18, 400, abu #5A6166 | Keterangan di bawah nama pilihan |
| `kecil` | 12 / 16, 400–500 | Harga per jam, meta, label sumbu |
| `mini` | 11 / 14, 600 | Badge/chip status saja |
| isian | 16 px | Semua kolom ketik (iOS tidak zoom) |

Bobot: 400 teks · 500 label · 600 judul. **Tidak pernah 700+.** Angka uang tabular.

### Ukuran kontrol (Fitts: ±44 px area, zona jempol)
| Kontrol | Sekarang | Usulan |
|---|---|---|
| Tombol utama (bar bawah) | 56, teks 16 | **48**, teks 15/600 |
| Tombol kecil di kartu / Ubah | 38–44 | **36** pill, teks 14/500 (area sentuh 44 lewat jarak) |
| Kolom isian | 54, teks 17 | **48**, teks 16, radius 14 |
| Chip pilihan (jam, kota, jumlah tamu) | 40–52, teks 14–17 | **36**, teks 14/500, jarak antar-chip 8 |
| Kontrol bersegmen (ukuran cetak) | 48 | **36** (Atapura 32; ini keputusan utama layarnya) |
| Baris pilihan (durasi, backdrop, ringkasan) | kartu 58–76 bergaris | **baris 52** dalam satu grup putih bergaris rambut |
| Petak jenis acara | ±128 | **64** (ikon 20 di lingkaran 36 + label 14/500) → 8 pilihan muat tanpa gulir |
| Kotak ikon | 46 | **36** |
| Swatch warna kain | 64 | **44** |

### Bentuk & jarak (Gestalt kedekatan: jarak dalam kelompok ≤ separuh jarak antarkelompok)
- Radius **3 saja**: pill (tombol, chip) · 20 (lembar bawah, kartu utama) · 14 (grup daftar, isian, petak).
- Tepi layar 16 · antar bagian 24 · dalam kelompok 8–10 · padding kartu 14.
- Tanpa kotak di dalam kotak: di dalam grup, pemisah = garis rambut atau jarak.

### Kerangka layar HP
```
┌──────────────────────────────┐
│ ←      ● ━━ ○ ○   Tanya admin│ bilah 48 px (Jakob: kembali kiri, bantuan kanan)
│ Mau cetak ukuran apa?        │ judul 22, di latar halaman (tanpa pita pastel, tanpa thumbnail)
│ Harga sama untuk semua ukuran│ sub 13 — maks 3 lapis: judul · sub · isi
│                              │
│ [isi layar: satu keputusan]  │
│                              │
├──────────────────────────────┤
│ Total Rp2.500.000  DP Rp500rb│ 13 px
│ [        Lanjut         ]    │ 48 px, zona jempol (Fitts)
└──────────────────────────────┘
```
Kepala turun dari ±190 px ke ±110 px. Cetakan contoh hanya tampil di layar yang membahasnya (Ukuran cetak, Nama di cetakan),
bukan di setiap kepala (anti dobel).

### Per hukum
- **Jakob** — pola iOS yang sudah dihafal: bilah atas (kembali/bantuan), grup daftar ala Pengaturan, baris bisa diketuk + chevron
  di ringkasan, kontrol bersegmen, lembar dari bawah. Keunikan Tetra tetap di warna, foto, dan cetakan contoh.
- **Hick** — satu layar satu keputusan; judul jelas lebih besar dari isi; satu tombol utama gelap; pilihan lain netral.
- **Miller** — maks 3 lapis teks; 7 tingkat huruf saja (bukan 19); daftar panjang dikelompokkan.
- **Postel** — isian 16 px menerima format bebas (nomor WA dengan spasi/+62); layar tahan nama panjang (judul 2 baris, baris
  dipotong rapi) dan HP 360 px.
- **Fitts** — semua target ≥44 px area; aksi utama di bar bawah; yang jarang (Belum tahu, Ubah) dikecilkan tapi tetap ≥44 area.
- **Peak-End** — tidak berubah dari M2: puncak "tanggalmu kami tahan", akhir "bukti DP terkirim".

### Lingkup & batas
- Berlaku untuk semua layar wizard HP + layar sukses + lembar bawah. Desktop ikut token yang sama untuk komponen bersama;
  tata letak desktop (panel kiri) tidak dirombak di putaran ini.
- Tidak mengubah alur/urutan layar (itu M1/M2).
- Diverifikasi: potret sebelum/sesudah tiap layar di 390 & 360, ketuk sampai kirim, lalu 1230.

---

## v5.2 — Layar "Mau booth yang mana?" (keputusan Rama 7 Des 2026)

Keluhan: di HP terlalu padat dan terlalu banyak teks ("orang Indonesia males baca"), rawan bikin bingung.
Tanpa foto asli: cukup ilustrasi + ikon.

**Keputusan Rama**
1. Urutan tetap: Photobooth Cetak → Mingle Photobooth → Video 360° → Photo Stage.
2. Photo Stage = satu kartu; di dalamnya pilih "Plus photobooth cetak" (photostage_combo) atau
   "Foto pelaminan saja" (photostage_only).
3. Paket lain dibagi per kategori, bukan ditumpuk.
4. Kartu besar ke bawah; ilustrasi dirakit dari ikon + bentuk pastel (tanpa foto, tanpa gambar AI).

**Rancangan**
- Tiga bagian: *Paling sering dipesan* (4 kartu di atas) · *Spot foto tematik* (Magazine Box +
  Photobooth, Magazine Box) · *Tanpa booth di lokasi* (Snapbook, Mingle File Only).
- Kartu = ilustrasi ikon (tinggi ±96) + nama + "mulai Rp… · x–y jam" + 3 ikon "yang kamu dapat"
  berlabel 1–2 kata. Paragraf penjelasan & "Cocok untuk" dihapus dari HP (tetap di panel kiri desktop).
  Maks 3 lapis teks (Miller), ikon selalu berlabel (Hick).
- Label rekomendasi per jenis acara tetap muncul sebagai lencana di kartu yang cocok, tanpa
  mengubah urutan (Jakob: urutan yang sama tiap kali).
- Seluruh kartu = satu target ketuk (Fitts); terpilih = isian sage + cincin + centang.
- Fakta label ikon hanya dari isi paket yang sudah ada (Postel: tegas di fakta).

### v5.3 — revisi: pola menu GoFood + lembar varian (Rama ACC 7 Des 2026)

Audit v5.2: Hick ❌ (8 kartu × ±6 ikon ≈ 48 ikon, hampir 3 layar, lalu layar durasi terpisah),
Jakob ❌ (bentuk kartu bikinan sendiri). Diganti pola yang dipakai klien tiap hari:
- **Menu GoFood**: chip kategori menempel di atas (Terlaris · Spot tematik · Tanpa booth), satu baris
  per paket (nama · 1 baris keterangan · "mulai Rp…" · gambar ikon kanan + tombol **Pilih**).
  4 paket utama muat di layar pertama HP 390.
- **Lembar varian ala "Pilih variasi" Shopee**: 3 ikon fitur, pilihan (Photo Stage), chip durasi,
  jumlah booth, harga di tombol "Pilih paket · Rp…". **Layar durasi dihapus** dari alur
  (`dur` keluar dari SEQ; draf lama di layar durasi dilanjutkan dari layar paket).
- Terpilih: baris sage + tombol jadi "✓ Dipilih" + harga & durasi tampil di baris.

### v5.4 — Ringkasan jadi Checkout + layar Sukses jadi "Menunggu pembayaran" (Rama: "sesuai rekomendasi lu", 7 Des 2026)

Rama minta pola marketplace dipakai juga di halaman lain. Urutan yang gua pilih: B (checkout) + C
(sukses) dulu karena itu puncak & akhir alur (Peak-End), lalu D (halaman bayar DP di akun), lalu A
(Tambahan ala topping GoFood).

**B — Ringkasan → Checkout ala Shopee/Tokopedia**
- Blok "Detail acara" (jenis, tanggal & jam, lokasi, pemesan) dengan garis belang di bawah = tanda
  "alamat pengiriman" yang sudah dihafal (Jakob). Tiap baris bisa diketuk utuh untuk ubah (Fitts).
- Blok "Pesanan": baris item paket (ikon, nama, durasi · booth, harga) + ukuran cetak, backdrop, nama
  di cetakan, tambahan (×qty). Satu blok satu kelompok (Miller).
- Baris "Kode promo" membuka lembar, bukan kotak isian yang selalu terbuka (Hick).
- "Rincian pembayaran": subtotal paket, subtotal tambahan, potongan promo, total. "Cara bayar":
  DP minimal + pelunasan H-1.

**C — Sukses → "Menunggu pembayaran"**
- Pola halaman "Menunggu pembayaran" Shopee/Tokopedia: kode booking + tombol Salin, nominal DP
  besar, lalu **rekening tujuan + Salin** (pola Rekening BadminFun: "BCA a.n. …", nomor besar
  dikelompokkan `095 496 5224`, tombol pill 44px; komponen `Rekening` di ui.tsx dipakai ulang di
  halaman bayar DP). Data = bank_accounts default terima, sama dengan halaman akun.
- Revisi Rama 7 Des: **batas bayar tidak dicantumkan**. Gantinya ajakan persuasif yang faktual:
  "Tanggal acaramu dikunci begitu DP masuk. Sebelum itu, tanggal ini masih bisa dipesan orang lain."
  (draf memang tidak mengunci slot).
- Linimasa ala lacak pesanan: Booking terkirim → Lengkapi data & bayar DP → Tanggal terkunci →
  Lunasi sebelum acara. Satu ajakan utama: "Lengkapi data & bayar DP" (Hick, Peak-End).

### v5.5 — upload bukti DP langsung + perayaan DP diterima (Rama 7 Des 2026, pola BadminFun)

Rama: "foto cetak keluar dari printer paling atas di halaman terakhir jelek banget" · "harus ada
tombol upload buat kirim bukti DP via web, ga cuma lewat WA, kaya di BadminFun" · "setelah admin klik
konfirmasi harusnya ada halaman pemberitahuan bahwa sudah dikonfirmasi" · contoh nama pakai istilah
lucu ("Kamu & Dia"), bukan nama orang.

- **Layar sukses**: hero printer dihapus di HP (ruang untuk bayar, Hick); di laptop cetakan tampil
  sebagai kartu tenang tanpa printer. Urutan kartu ala BadminFun: kode → DP minimal → rekening + Salin
  → tombol utama **Upload bukti transfer** (pilih foto/PDF → pratinjau nama file → Kirim bukti).
  Selesai kirim: "Bukti DP terkirim, tinggal dicek admin", tombol jadi "Lihat booking saya".
  Tanpa sesi (klien lama lewat link bot) → pesan + tombol masuk. Chat WA tetap ada sebagai cadangan.
- Logika upload satu sumber (`proof.ts`): dipakai layar sukses dan kartu DP di halaman akun.
- **Perayaan DP diterima** (halaman akun): sekali per booking per HP (localStorage), hanya kalau
  booking resmi, acara belum lewat, dan pembayaran pertama event tercatat ≤ 14 hari lalu
  (`events.created_at` tidak dipakai: ikut ter-reset impor, event yang sudah selesai pun "dibuat 5 Des"). Isi: "DP diterima, tanggalmu terkunci!", tanggal
  & paket, ajakan berikutnya (pilih desain frame). Peak-End: momen puncak setelah bayar.
- Contoh nama "Rina & Dimas" → "Kamu & Dia".

### v5.6 — halaman bayar di akun klien (D), pola sama dengan layar sukses

- Kartu DP & kartu pelunasan = satu komponen (`DpCard kind="dp"|"pelunasan"`): judul + nominal besar →
  `Rekening` + Salin → tombol utama **Upload bukti transfer** → baris file (Ganti) → **Kirim bukti · Rp…**.
  Pelunasan boleh dicicil: kolom nominal `RupiahInput` (default = sisa). DpForm lama (kartu bank dobel,
  isian polos, jalur upload sendiri) dihapus; upload lewat `proof.ts` untuk keduanya.
- "Sedang dicek" → linimasa lacak pesanan: Bukti terkirim (tanggal · nominal) → Dicek admin → Tanggal
  terkunci (DP) / Kuitansi terbit (pelunasan). Jakob (pola lacak pesanan), Hick (satu tombol per keadaan).

### v5.7 — Tambahan pola topping GoFood (A)

- Satu daftar dikelompokkan (bukan kartu berbingkai per item). Baris: nama · manfaat (maks 2 baris) ·
  harga di kiri; gambar ikon 72 di kanan dengan pil **Tambah** yang berubah jadi stepper **− n +**.
- Ketuk teks baris → lembar detail (penjelasan "Apa ini?" pindah ke sini) + "Tambah · Rp…" / "Selesai"
  + "Hapus dari pesanan".
- Snapbook = satu baris, pil **Pilih** → lembar varian jumlah tamu (VarChips, sama dengan lembar paket)
  → "Pakai Snapbook · Rp…". Satu panggilan setAdd: pickAddon yang mengnolkan tier saudara.
- Jakob (pola topping GoFood), Fitts (seluruh teks baris = target), Hick (detail disembunyikan di lembar).
