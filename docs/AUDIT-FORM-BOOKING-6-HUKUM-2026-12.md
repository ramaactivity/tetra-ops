# Audit form booking admin (/operations/new) — Enam Hukum Desain

Tanggal: 8 Desember 2026. Rujukan: "Enam Hukum Desain - Studio Konten.pdf" (Studio Konten, 6 Des 2026).
Bahan: halaman produksi dibuka dari invoice INV-TP-03-04122026 (Labiru Tour), lebar 1230 px dan HP 390 px.

Angka halaman: 12 bagian, 54 kolom isian, panjang ±6.350 px di desktop dan ±7.900 px di HP (±9 layar HP).

Tanda: ✅ sudah baik · 🔧 diperbaiki 8 Des 2026 · ⚪ dicek, tidak perlu diubah

Status: **semua usulan sudah dikerjakan** (Rama: "benerin semuanya", 8 Des 2026). Lihat DR-098.

---

## 1. Jakob's Law — orang membawa kebiasaan dari tempat lain

- ✅ Polanya lazim: label di atas kolom, ringkasan + tombol simpan di kanan seperti halaman checkout.
- 🔧 Kata "Vendor" tidak sesuai kebiasaan Rama, yang menyebutnya "EO". Label sumber sekarang "EO / Vendor",
  bagian 2 "EO / WO / vendor yang booking", kolom "Nama EO / vendor (perusahaan)", "Nama orangnya (PIC)".
- 🔧 Dua bentuk kontrol untuk pilihan yang sama: sebagian pakai pill (Boleh/Tidak, 1/2/3 unit), sebagian
  pakai 5 checkbox bawaan browser (Pembooking sama dengan klien, PIC sama dengan pembooking, flashdisk,
  pembooking = PIC EO, centang tiap add-on). Aturan Tetra Ops melarang checkbox bawaan. Sekarang: 4 sakelar
  (seluruh baris bisa diketuk) + kotak centang custom di daftar add-on.
- 🔧 Urutan bagian tidak mengikuti cara admin bercerita (siapa → kapan & di mana → apa → harga). Dulu
  Lokasi (8) jauh dari Jadwal (4), Kontak (9) jauh dari Klien (3). Sekarang Kontak tepat setelah Klien,
  Lokasi tepat setelah Jadwal.

## 2. Hick's Law — makin banyak pilihan, makin lama memutuskan

- ✅ Pilihan sumber hanya 3; jumlah unit 1/2/3; kategori acara mengubah label kolom klien.
- 🔧 Dari invoice, sumber selalu "Direct" walau yang booking EO. Sekarang ada satu tombol jelas di bagian
  Klien: "Labiru Tour itu EO, bukan klien" → semua pindah sendiri, kursor langsung di kolom klien.
- 🔧 Ke-54 kolom terbuka sekaligus, termasuk yang jarang dipakai (Sales Tetra + komisi, Bonus, Gross-up PPh,
  Tipe diskon, Instagram, izin foto). Sekarang Sales Tetra dan Bonus mulai tertutup kalau kosong (isinya
  tetap ikut tersimpan walau tertutup); Gross-up PPh hanya tampil untuk acara kantor/instansi, lainnya cukup
  tombol "+ Gross-up PPh".

## 3. Miller's Law — ingatan kerja ±4 kelompok

- 🔧 Badan form 12 bagian tidak mengikuti 4 kelompok panel kanan. Sekarang badan form dan panel kanan
  sama-sama 4 kelompok berjudul: Yang booking & klien · Jadwal & lokasi · Paket & perlengkapan · Harga.
  Nomor bagian dihitung dari yang tampil (tidak lompat dari 6 ke 8).
- 🔧 Identitas klien tercerai: nama perusahaan di bagian 3, nama orangnya cuma bisa ditulis di Pembooking
  (bagian 9). Sekarang "Nama kontak klien" + "WA kontak klien" berdampingan dengan kolom klien.
  Pembooking (Kontak) kini tepat di bawah Klien.
- 🔧 Ruangan menempel di nama venue ("Pullman … — Kayu Manis Room"). Sekarang kolom sendiri "Ruangan /
  ballroom"; master venue tetap per gedung.
- 🔧 Nomor WA tampil tanpa kelompok. Panel kanan dan contoh kolom sekarang 0821-3713-7179
  (helper groupPhone). Keterangan "Format: 08xxxxxxxxxx" diganti "Format bebas, dirapikan otomatis".
- 🔧 Keterangan bertumpuk dan berjargon (auto-fill, override, base price, default). ±30 keterangan
  dipendekkan ke bahasa sehari-hari; 4 yang hanya mengulang label dihapus.

## 4. Postel's Law — longgar menerima, ketat mengirim

- ✅ Tempel link Google Maps → alamat & kota terisi; tempel alamat lengkap → dipecah ke alamat/kota/provinsi;
  nomor WA format apa pun dirapikan.
- 🔧 Teks venue dari dokumen ("Gedung — Ruangan") sekarang otomatis dipecah ke dua kolom; master venue tidak
  lagi terisi nama gedung + ruangan.
- 🔧 Data yang masuk di kolom yang salah (EO di kolom klien) bisa dibetulkan sekali klik, bukan diketik ulang.
- 🔧 Status di keterangan pakai emoji di 11 tempat. Sekarang ikon (centang, segitiga peringatan, putaran).
- ⚪ **Koreksi:** audit awal menyebut "Bogor" vs "Kabupaten Bogor" bisa salah hitung jeda perjalanan.
  Setelah dicek, sistem jarak membuang kata Kota/Kabupaten sebelum membandingkan (availability.ts
  normalizeCity), jadi keduanya dianggap sama. Tidak ada peringatan yang dipasang.
- 🔧 EO dikenali otomatis: dokumen yang ditujukan ke nama yang ada di daftar EO/rekanan langsung masuk
  bagian EO saat form dibuka (Labiru Tour belum ada di daftar; masuk setelah booking ini disimpan).

## 5. Fitts's Law — target besar & dekat lebih cepat

- 🔧 **Temuan terbesar:** di HP tombol Simpan dan Batal tertutup menu bawah aplikasi — tidak bisa ditekan
  sampai halaman habis digulir. Sekarang bar simpan naik di atas menu, satu baris, tombol 44 px di zona jempol.
- 🔧 Tombol "itu EO, bukan klien" 44 px di HP.
- ✅ Desktop: tombol Simpan menempel di panel kanan, selalu dekat.
- 🔧 Tombol pill (komisi sales, izin foto, jumlah unit, tagihan ke, desain frame) dulu 36 px di HP,
  sekarang 44 px di HP (desktop tetap).
- 🔧 Halaman ±9 layar HP tanpa lompatan. Sekarang deretan tombol Klien · Jadwal · Paket · Harga (dengan
  titik status) menempel di atas saat digulir.

## 6. Peak-End Rule — dinilai dari puncak dan akhir

- ✅ Akhir yang menenangkan: di bagian Harga ada kotak hijau "Total di INV… sama — invoice & kuitansi akan
  cocok", lalu popup "Booking dibuat!".
- 🔧 Puncak negatif yang dicegah: panel kanan dulu menulis Labiru Tour sebagai KLIEN (fakta salah).
  Sekarang klien dan "Dibooking EO" ditulis terpisah; kalau klien belum diisi, tidak diganti nama acara.
- 🔧 Puncak negatif di hari H: crew ke ruangan yang salah. Ruangan sekarang ikut di halaman crew,
  briefing H-1/hari H, detail event, dan dokumen (invoice/BAST).
- 🔧 "Kelengkapan" bisa centang hijau semua padahal klien acara EO masih kosong. Sekarang item pertama
  berbunyi "Klien belum diisi" tanpa centang, dan ringkasan klien menulisnya dengan warna oranye.

---

## Cara memastikan pemindahan bagian tidak menghilangkan data

Sebelum dan sesudah deploy, semua isian yang terkirim saat Simpan direkam dari 3 halaman produksi (dari
invoice, booking kosong, edit event EO) lalu dibandingkan: nama kolom dan nilainya identik (70/69/69 isian).
Satu-satunya beda: Gross-up PPh kosong → "0" (server membaca keduanya sebagai 0). Kolom Sales dan Bonus
tetap terkirim walau kartunya tertutup.

## Yang sengaja belum
- Kolom ruangan di booking portal klien.
- Kontrak data bot WA / Hermes (tidak diubah).
