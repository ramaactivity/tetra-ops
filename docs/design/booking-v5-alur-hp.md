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
