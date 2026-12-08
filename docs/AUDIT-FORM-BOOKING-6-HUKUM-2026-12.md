# Audit form booking admin (/operations/new) — Enam Hukum Desain

Tanggal: 8 Desember 2026. Rujukan: "Enam Hukum Desain - Studio Konten.pdf" (Studio Konten, 6 Des 2026).
Bahan: halaman produksi dibuka dari invoice INV-TP-03-04122026 (Labiru Tour), lebar 1230 px dan HP 390 px.

Angka halaman: 12 bagian, 54 kolom isian, panjang ±6.350 px di desktop dan ±7.900 px di HP (±9 layar HP).

Tanda: ✅ sudah baik · 🔧 diperbaiki hari ini · ❌ belum, usulan

---

## 1. Jakob's Law — orang membawa kebiasaan dari tempat lain

- ✅ Polanya lazim: label di atas kolom, ringkasan + tombol simpan di kanan seperti halaman checkout.
- 🔧 Kata "Vendor" tidak sesuai kebiasaan Rama, yang menyebutnya "EO". Label sumber sekarang "EO / Vendor",
  bagian 2 "EO / WO / vendor yang booking", kolom "Nama EO / vendor (perusahaan)", "Nama orangnya (PIC)".
- ❌ Dua bentuk kontrol untuk pilihan yang sama: sebagian pakai pill (Boleh/Tidak, 1/2/3 unit), sebagian
  pakai 5 checkbox bawaan browser (Pembooking sama dengan klien, PIC sama dengan pembooking, flashdisk,
  pembooking = PIC EO, centang tiap add-on). Aturan Tetra Ops melarang checkbox bawaan. Usul: ganti ke pill/sakelar.
- ❌ Urutan bagian tidak mengikuti cara admin bercerita (siapa → kapan & di mana → apa → harga). Sekarang
  Lokasi (8) jauh dari Jadwal (4), dan Kontak/pembooking (9) jauh dari Klien (3) dan EO (2).

## 2. Hick's Law — makin banyak pilihan, makin lama memutuskan

- ✅ Pilihan sumber hanya 3; jumlah unit 1/2/3; kategori acara mengubah label kolom klien.
- 🔧 Dari invoice, sumber selalu "Direct" walau yang booking EO. Sekarang ada satu tombol jelas di bagian
  Klien: "Labiru Tour itu EO, bukan klien" → semua pindah sendiri, kursor langsung di kolom klien.
- ❌ Ke-54 kolom terbuka sekaligus, termasuk yang jarang dipakai (Sales Tetra + komisi, Bonus, Gross-up PPh,
  Tipe diskon, Instagram, izin foto). Usul: bagian opsional yang masih kosong ditutup dulu (satu baris
  "Tambah bonus", "Tambah sales"), Gross-up PPh hanya muncul untuk kategori kantor/instansi.

## 3. Miller's Law — ingatan kerja ±4 kelompok

- ✅ Panel kanan "Kelengkapan" sudah 4 kelompok (Sumber & Vendor, Detail acara, Paket, Kontak & harga).
- ❌ Badan form 12 bagian dan tidak mengikuti 4 kelompok panel kanan itu (Kontak di 9, Harga di 12, Add-on
  dan Bonus di antaranya). Usul: susun badan form jadi 4 kelompok yang sama dengan judul kelompok.
- 🔧 Identitas klien tercerai: nama perusahaan di bagian 3, nama orangnya cuma bisa ditulis di Pembooking
  (bagian 9). Sekarang "Nama kontak klien" + "WA kontak klien" berdampingan dengan kolom klien.
  Sisa: Pembooking masih di bagian 9.
- 🔧 Ruangan menempel di nama venue ("Pullman … — Kayu Manis Room"). Sekarang kolom sendiri "Ruangan /
  ballroom"; master venue tetap per gedung.
- ❌ Nomor WA tampil tanpa kelompok di panel kanan dan contoh ("082137137179", "081234567890").
  Usul: tampilkan 0821-3713-7179. Rupiah sudah berkelompok ✅.
- ❌ Hampir tiap kolom punya keterangan 1–2 baris di bawahnya → teks bertumpuk. Usul: pangkas jadi
  keterangan hanya untuk kolom yang sering salah isi; sisanya cukup ikon (?) yang sudah ada.

## 4. Postel's Law — longgar menerima, ketat mengirim

- ✅ Tempel link Google Maps → alamat & kota terisi; tempel alamat lengkap → dipecah ke alamat/kota/provinsi;
  nomor WA format apa pun dirapikan.
- 🔧 Teks venue dari dokumen ("Gedung — Ruangan") sekarang otomatis dipecah ke dua kolom; master venue tidak
  lagi terisi nama gedung + ruangan.
- 🔧 Data yang masuk di kolom yang salah (EO di kolom klien) bisa dibetulkan sekali klik, bukan diketik ulang.
- ❌ Status di keterangan masih pakai emoji (🔄 ✓ ⚠) di 11 tempat. Aturan desain: emoji bukan ikon.
  Usul: ikon lucide yang sudah dipakai di form (Check, AlertTriangle, Loader2).
- ❌ Tegas di fakta: kota dari invoice tertulis "Bogor", padahal Pullman Ciawi ada di Kabupaten Bogor.
  Kota dipakai untuk jeda perjalanan antar-acara. Usul: kota yang tidak menyebut "Kota/Kabupaten" diberi
  tanda minta dicek.
- ❌ Belum otomatis mengenali EO: kalau nama klien di dokumen sama dengan EO yang sudah ada di daftar
  rekanan, sumber bisa langsung terisi "EO / Vendor". Usul untuk tahap berikutnya.

## 5. Fitts's Law — target besar & dekat lebih cepat

- 🔧 **Temuan terbesar:** di HP tombol Simpan dan Batal tertutup menu bawah aplikasi — tidak bisa ditekan
  sampai halaman habis digulir. Sekarang bar simpan naik di atas menu, satu baris, tombol 44 px di zona jempol.
- 🔧 Tombol "itu EO, bukan klien" 44 px di HP.
- ✅ Desktop: tombol Simpan menempel di panel kanan, selalu dekat.
- ❌ Chip pill (komisi sales, izin foto, jumlah unit) tingginya 36 px di HP, di bawah 44 px.
- ❌ Halaman ±9 layar HP tanpa lompatan antarbagian (desktop punya, HP tidak). Usul: daftar bagian yang
  bisa diketuk di HP, atau bagian yang sudah lengkap otomatis menciut.

## 6. Peak-End Rule — dinilai dari puncak dan akhir

- ✅ Akhir yang menenangkan: di bagian Harga ada kotak hijau "Total di INV… sama — invoice & kuitansi akan
  cocok", lalu popup "Booking dibuat!".
- 🔧 Puncak negatif yang dicegah: panel kanan dulu menulis Labiru Tour sebagai KLIEN (fakta salah).
  Sekarang klien dan "Dibooking EO" ditulis terpisah; kalau klien belum diisi, tidak diganti nama acara.
- 🔧 Puncak negatif di hari H: crew ke ruangan yang salah. Ruangan sekarang ikut di halaman crew,
  briefing H-1/hari H, detail event, dan dokumen (invoice/BAST).
- ❌ "Kelengkapan" bisa centang hijau semua padahal klien acara EO masih kosong — rasa "beres" yang palsu.
  Usul: tampilkan "Klien belum diisi" di daftar kelengkapan untuk booking lewat EO.

---

## Urutan usulan (belum dikerjakan, tunggu keputusan Rama)

1. Ganti 5 checkbox bawaan ke pill/sakelar (Jakob) — kecil, aman.
2. Ganti emoji di keterangan ke ikon (Postel) — kecil, aman.
3. Kelengkapan: peringatan klien kosong untuk booking EO (Peak-End) — kecil.
4. Susun ulang badan form jadi 4 kelompok + bagian opsional menciut (Miller, Hick, Fitts) — besar, perlu
   persetujuan karena memindahkan letak yang sudah dihafal (Jakob: ubah bertahap).
