# HANDOVER — Tetra Ops Rekap & Settlement Module Refactor

**Last updated**: 2026-05-19 (post Prompt 4 — mobile crew UX polish)
**Status**: Owner end-to-end flow LIVE & verified. Crew mobile UX polished (draft auto-save, image compression, success page).
**Repo**: https://github.com/ramaactivity/tetra-ops
**Production**: https://tetra-ops.vercel.app
**Branch**: `main` (commit `6611456` deployed)

> **Update 2026-12-23 (2) — pricelist 2027 (DR-116):** extend hari H Classic & 360 Rp500rb → **Rp600rb** (add-on
> "Tambahan Durasi 1 Jam"), Photomagnet 50 cetak Rp650rb → **Rp750rb** (harga di DB). Quotation: jam tambahan yang dibooking
> dari awal tetap +500rb (`extraHourPrice` tidak baca add-on kecuali combo); catatan syarat quotation ikut 600rb. Event/dokumen
> lama tidak berubah. Kode e813cebc deploy sukses; harga add-on DB sudah diubah setelah deploy (600rb & 750rb, dicek ulang).
> Canva PRICELIST 2027: typo, narasi hal. 4/8/14, S&K hal. 23, format "Rp2.000.000" sudah diedit; hal. 20 (gambar) diedit Rama.
> **Belum:** skill bot WA (TETRA WA BOT/hermes-skills faq-tetra, cara-balas-wa, penjaga-cs test) & artikel
> website (sewa-360-video-booth, photobooth-unlimited, photobooth-murah-bogor, after-party-wedding, souvenir-pernikahan-unik).

> **Update 2026-12-23 — catatan bot tidak dicetak (3bcf0375):** `catatan` dari agent/bot WA (buat_quotation, invoice bot
> `perubahan.catatan`) kini disimpan di `documents.origin.catatan` → tampil di banner "Menunggu persetujuan" + kartu Telegram,
> **tidak** di PDF. `notes` quotation bot tinggal "Perkiraan tamu". Data: QUO-TP-05-23122026 (Indah) & QUO-TP-03-08122026
> (Weode) dipindah notes→origin.catatan. Quotation accepted lama (18 Nov, 13 Nov) tidak diubah.

> **Update 2026-12-21 (11) — bagi hasil + prive owner 2jt/orang (data saja):** tiap owner terima Rp2.000.000 dari BCA 1-110:
> bagi hasil s.d. Nov 1.050.000 lewat `record_all_owner_withdrawals` (JE-20261221-004..007, admin 0, sesama BCA) +
> **prive 950.000** (JE-20261221-008..011, Dr **3-300 Prive Owner** baru / Cr 1-110). Prive, bukan Laba Ditahan: untung buku
> sejak cutoff 9,38jt sudah habis dibagi (bagi hasil 9,0jt + dana cadangan 9,77jt via 3-200). Bukti transfer Adit/Iqbal/Fahmi
> di Arsip Nota (kategori "Bagi hasil owner") + proof_url kedua jurnal. **Bagian Rama tanpa bukti transfer** (lihat memori
> owner pool) — saldo BCA riil bisa lebih besar 2jt dari buku. Sisa 2-300 = 3,0jt
> (jatah Des 750rb × 4) = owner_earnings ✓. BCA buku 31.609.300.

> **Update 2026-12-21 (10) — beli barang Shopee 116.738 (data saja):** Catat "Beli alat/barang (bukan bahan jual)" 5-250 dari
> BCA 1-110, 21 Des, JE-20261221-9EFE6546, bukti QRIS di Arsip Nota. Barang = pouch tempat kabel (alat, bukan stok — Rama).

> **Update 2026-12-21 (9) — uang makan & kopi 21 Des (data saja):** dua Catat "Konsumsi rapat" (5-280) — makan & kopi
> saat owner rapat, tanpa event (sempat dipindah ke 5-240, Rama konfirmasi final = rapat; baris jurnal diubah di tempat) dari BCA 1-110
> tgl 21 Des + bukti di Arsip Nota: JE-20261221-5460C8CB uang makan 146.000 (transfer BCA → ShopeePay Iqbal) dan
> JE-20261221-18563CEB kopi ShopeeFood 79.400 (ShopeePay = BCA, lihat memori). Hutang ke Fahmi 250rb sudah dibayar Rama
> (JE-20261221-659FB48B).

> **Update 2026-12-21 (8) — hutang ke Fahmi jadi 450rb (data saja):** laporan WA Fahmi dicocokkan: GoPay Kuku 150rb
> (uang jalan Yeki) & isi etoll Fikri 50rb (= "Top up flazz" Ruang Raya) sudah tercatat. Baru dicatat (keputusan Rama):
> uang jalan Iqbal (crew 68575f7d) Pacific Indomas 200rb dari uang pribadi Fahmi tgl 19 Des (postUangJalan via tsx
> `--conditions=react-server`, dynamic import) — Iqbal juga sudah di-reimburse Gocar 155rb, jadi sisa uang jalan 200rb
> dipegang Iqbal dan **otomatis dipotong di bayar fee Iqbal berikutnya**; parkir Ciwaluya 40rb (5-214, JE-20261221-2DD14EE0)
> & konsumsi tunai 10rb (5-240, JE-20261221-3B89B211) sebagai talangan Fahmi. Admin bank 1rb + 2,5rb sengaja tidak
> dicatat (Rama hitung 450rb). Bukti dari WA dilampirkan ke R2: GoPay Iqbal → uang_jalan.proof_url, etoll Fikri →
> jurnal + antrean Top up flazz Ruang Raya, parkir → manual_notas (Arsip Nota) + jurnal. Konsumsi tunai 10rb tanpa bukti.
> **Koreksi Rama:** Iqbal sudah transfer balik ke Fahmi (sisa topup + reimburse Gocar) → dicatat `kembali` 200rb
> (postUangJalan, pribadi Fahmi, 21 Des: Dr 2-310 / Cr 1-320). Uang jalan Iqbal kini nol (fee Iqbal TIDAK dipotong);
> hutang ke Fahmi **250rb**. Iqbal transfer 250rb ke Fahmi — selisih 50rb urusan pribadi mereka, tidak dibukukan.

> **Update 2026-12-21 (7) — Ruang Raya: "Naik grab" 20rb dobel (data saja, tanpa kode):** crew isi rekap lainnya "Naik grab"
> 20rb dibayar Adit, Adit sendiri catat "Gojek anter mobil singgih" 21rb (ada bukti) = perjalanan yang sama → dua-duanya jadi hutang
> ke Adit. Jurnal JE-20261221-B74A552D dibalik (JE-20261221-0948E5CD, pola reverseJournalEntry, talangan ikut batal), item dibuang
> dari crew_rekap.lainnya_items, baris antrean settle dihapus + Top up flazz di-rekey lainnya:2→lainnya:1 (rekap_key berbasis
> indeks — wajib digeser kalau item rekap dihapus, kalau tidak settle ulang mengantre dobel). Catatan pelunasan 521rb diperbarui
> (printer 500rb + Gojek 21rb penuh). Saldo Adit 0. Celah: anti-dobel syncOwnerPaidQueue hanya cocokkan keterangan persis.

> **Update 2026-12-21 (6) — panel Transport baca isian rekap crew:** `loadTransportPlanProps` (halaman event + rekap)
> kini membaca crew_rekap → prop `dariRekap` {method online/rental, cost, payer, bukti}. Panel menulis
> "Transport online (Gocar/Grab) · Rp155.000 / dibayar Iqbal · Bukti berangkat · Bukti pulang". Owner belum atur tapi crew
> sudah isi → panel tetap tampil (belum teruji di data asli — tidak ada event seperti itu). Sewa owner tetap menimpa rekap.
>
> **Update 2026-12-21 (5) — Iqbal dua akun (data saja, tanpa kode):** owner Iqbal daftar 2 email: akun owner 47a93ee7
> dan akun crew 68575f7d (nickname "euybal" → diganti "Iqbal"). Pacific Indomas (PRJ-20261219-4695): transport 155rb
> dipindah dari "dibayar Iqbal (owner)" → "Ditalangi Iqbal" (crew) lewat Koreksi pembayar + "Isi sekarang" →
> Iqbal satu transfer Rp355rb (fee 200 + reimb 155), antrean hutang ke owner Iqbal terhapus otomatis.
>
> **Update 2026-12-21 (4) — koreksi komisi Yeki + settle ulang:** komisi sales Rama di Yeki (PRJ-20261219-3543)
> salah input 300rb → 100rb. Jalur UI asli: Batalkan bayar komisi (KOM-20261221-8412 dibalik, JE-…DD9C3D15) → Reopen →
> setujui ulang rekap → komisi 100rb → settle ulang dengan "Sekalian bayar" (KOM-20261221-1160, BCA, JE-…3DCDC7C5).
> Ketemu 3 bug, sudah diperbaiki: (a) `await confirm()` di dalam `startTransition(async)` bikin dialog tak pernah muncul
> (kartu komisi sales/relasi + transaksi lain); (b) `settleEvent` membaca antrean `commission_sales` yang SUDAH diposting
> dari settle pertama sebagai "sudah diatur" → settle ulang diam-diam tidak bayar komisi (kini `.is("posted_at", null)`);
> (c) dialog settle menjumlah fee crew yang sudah lunas (tertulis 793rb, yang keluar 100rb) — `crewTotal` kini lewati is_paid.
> Fee crew Kuku/Anisah tidak tersentuh (tetap lunas). Ruang Raya juga komisi sales Rama 300rb (KOM-20261221-6113) — dikonfirmasi benar oleh Rama.
> **DONE Ruang Raya (PRJ-20261220-5589):** klien bayar Rp6jt 18 Des ke BCA, PPh 23 Rp153.846 dipotong klien (gross-up).
> Reopen (izin Rama) → pph_dipotong 153.846 tgl 18 Des → pelunasan PAY-20261218-8623 Rp6jt BCA (logPaymentCore via tsx;
> kuitansi KWT-TP-17 + NOTA-TP-10 terbit; tawaran kirim ke klien via after() TIDAK jalan di luar request — sengaja tidak dikirim)
> → setujui ulang → settle ulang: revenue_net 6.000.000, net 4.073.869 (turun persis 153.846). Urutan PPh dulu = tanpa invoice sisa.
>
> **Update 2026-12-21 (3) — Transfer sekalian konsisten + dua tab sinkron:** `pratinjauBayarFee` kini memberi
> pemegang uang jalan yang belanja melebihi uang jalannya reimbursement = −sisa (sama dengan `reimbShown` kartu sendiri);
> Kuku Yeki+Ruang Raya kini Rp843rb dari kedua sisi. Bonus event lain bisa diisi di kotak gabungan (`fee_lain.bonus`).
> Kartu fee crew: BroadcastChannel "tetra-rekap" + refresh saat tab terlihat, isian disamakan hanya kalau tidak ada
> yang belum tersimpan (`useAutoSave.adopt`). Diuji 2 tab di build lokal (bonus diubah lalu dikembalikan ke 0).

> **Update 2026-12-21 (2) — pengeluaran lain dibagi rata ke beberapa event:** form "Pemasukan / pengeluaran lain" di
> rekap punya chip event lain di hari yang sama (sumber: `transportPlan.sameDay`). `queueEventExpense` + `share_event_ids`
> → `bagiRata` (sisa ke event ini), satu baris antrean per event, dicek aktif & tanggal sama. Kategori "Sewa alat" kini
> "Sewa alat (printer, TV, lampu)" + tebakan "sewa printer". Data: sewa printer Sabtu 19 Des Rp500rb sudah diantre di
> Yeki/Jamkrindo/Pacific Indomas (DP 250rb + pelunasan 250rb, 100% uang Adit → Hutang ke Adit 2-310), dibukukan saat masing-masing settle.

> **Update 2026-12-21 — Uang Masuk & Abaikan semua:** Konfirmasi bukti WA yang uangnya sudah dicatat manual (tagihan
> habis + pembayaran event bernominal sama ±3 hari belum bertaut ke bukti) kini menautkan bukti ke pembayaran itu
> (`pembayaranManualSama` di payment-drafts/server.ts), tidak mentok "melebihi sisa tagihan Rp0". Kasus Jamkrindo
> (draft e6621a9f → PAY-20261220-7800) sudah tertaut. Dokumen › Perlu persetujuan punya tombol "Abaikan semua"
> (`dismissAllSendApprovals`). Catat 21 Des: VPS Sumopod 90rb + Token AI 110rb (Des), konsumsi rapat 16 Des
> 130.340, makan crew 19 Des 211.350 (5-240, tanpa nota) — semua dari BCA.

> **Update 2026-12-18 (3) — PPh dipotong klien (DR-115):** `events.pph_dipotong` + tanggal (migrasi 20261218c, sudah
> diterapkan). Tombol "Catat PPh dipotong" di /operations/<id>/payments. total_paid = pembayaran + PPh (recalc SQL);
> settle & profit-preview: revenue_net = grand − PPh. Tanpa jurnal/baris payments. PENDING Ruangguru PRJ-20261220-5589:
> Rama catat pelunasan 6jt sendiri, lalu Catat PPh dipotong Rp153.846.

> **Update 2026-12-18 (2) — cara tampil gross-up (DR-114):** `documents.gross_up_view` tambah|potong|lebur (migrasi
> 20261218b, sudah diterapkan) → pilihan "Tampil di dokumen" di editor. Bruto per baris = `grossedItems`. PENDING:
> mode potong → klien transfer netto, PPh tersisa sebagai piutang di Billing (belum ada alur pencatatan PPh dipotong).

> **Update 2026-12-18 — sakelar e-meterai (DR-113):** PDF dokumen kini versi 1.7 (portal e-meterai menolak 1.3).
> `documents.meterai_enabled` (migrasi 20261218, sudah diterapkan) → ruang kosong di kiri tanda tangan
> (`PdfBottom meterai`). Sakelar + peringatan > Rp5 juta: `MeteraiToggle` di editor invoice/quotation dan halaman
> kuitansi/nota lunas (`setDocumentMeterai`). Invoice PT Ruang Raya INV-TP-08-14122026 sudah ditandai nyala.

> **Update 2026-12-14 (2) — flashdisk jadi add-on + kenang-kenangan (DR-105):** booking baru: flashdisk = add-on
> "Flashdisk + Box Custom" Rp150rb; keychain & photo magnet gratis per event (`events.souvenir_*_qty`, default 2);
> pouch selalu gratis. `include_flashdisk_pouch` = "dapat flashdisk" (booking lama ATAU add-on, diset server).
> Satu daftar `barangUntukKlien` (lib/events/souvenir.ts) di crew/detail/WA/briefing. Migrasi 20261214b sudah
> diterapkan. Judul event tidak lagi dobel ("Jamkrindo — Jamkrindo Culture Camp"). PENDING di luar repo: pricelist
> website & pengetahuan bot WA/Hermes masih bilang flashdisk termasuk.

> **Update 2026-12-14 — info klien & acara bisa Menyusul (DR-104):** tombol Menyusul di Klien / Nama acara / Instagram /
> Kontak klien → `events.info_menyusul` (migrasi 20261214, sudah diterapkan) → ikut `listMissingFields` (banner, chip,
> Minta data ke WO/EO, /api/bot/klien `kurang`, push H-7/H-3, ringkasan pagi). Gugur sendiri saat kolom terisi.
> Bukan untuk tampilan crew. Label baru di `kurang` bot: "nama klien (pemilik acara)", "nama acara",
> "kontak klien (nama & WA)", "Instagram klien" — kabari sesi HERMES kalau skill Minta data perlu tahu.

> **Update 2026-12-12 (4) — rekap gabungan (DR-103):** crew yang pegang 2+ acara sehari isi rekap sekali di
> `/crew/rekap-hari/<tanggal>` (produksi per acara, biaya jalan & uang jalan sekali → `bagiUangHari` di
> src/lib/rekap/gabung.ts, bagi rata + pill "Untuk" per biaya). Tetap satu crew_rekap per acara + `gabung_group`/
> `gabung_input` (migrasi 20261212b, sudah diterapkan). `RekapForm` punya mode `bagian="produksi"|"uang"`. Owner: kartu
> "Rekap gabungan" + setujui sekaligus. Satu pesan Telegram per gabungan.

> **Update 2026-12-12 (3) — rekap tersimpan otomatis (DR-102):** kartu Fee crew, Split add-on, Komisi sales tak punya
> tombol Simpan lagi; `useAutoSave` (src/components/rekap/use-auto-save.tsx) simpan ke DB 1,2 dtk setelah berhenti
> mengetik, status satu baris, isi tak sah (saldo kurang / paid+bonus≠total / komisi tanpa sales) ditahan + alasannya.
> Bayar/settle tetap manual. Diuji headless dengan dummy (dibersihkan).

> **Update 2026-12-12 (2) — hemat kuota Vercel (DR-101):** semua `<Link>` → `@/components/ui/intent-link` (prefetch saat
> hover/sentuh; buka halaman 58–66 → 1 request), proxy matcher melewatkan `/api/`, BotDownBanner tak lagi memanggil server
> action di tiap halaman, /api/mcp tak query users untuk ping. Link baru WAJIB dari intent-link.
> Supabase/R2: banner bot baca DB hanya saat tab terlihat; /api/berkas → 302 ke URL R2 bertanda tangan; compressImage
> selalu ubah HEIC → JPEG (8 HEIC lama tetap HEIC, tampil di Safari saja). Usulan ke sesi HERMES: liveConfig bot 60 dtk → 5 menit.

> **Update 2026-12-12 — bayar fee crew sekalian lintas tanggal (DR-100):** `loadFeeSekalian` kini mengambil fee crew
> yang sama yang belum dibayar dari tanggal mana pun (cutoff s/d hari ini, atau s/d tanggal event kalau lebih maju; query
> dari crew_assignments + embed events!inner, tanpa daftar id raksasa). Event ter-settle yang tak bisa dibayar (pre-cutoff/
> reopen) dibuang. `payCrewFeesSekalian` & `aturFeeGabungan` tak lagi menolak beda tanggal. UI: beda hari tampil tanggal
> ("Sel, 28 Des") di baris kedua, bawaan "Tidak"; hari sama tetap bawaan "Ikut". Diuji `next start` + headless pakai dummy
> PRJ-20271230-TEST + PRJ-20271228-TEST (Crew Uji, keduanya disembunyikan lagi): sama hari / beda hari / Simpan grup lintas
> tanggal tersimpan. Mode bayar sesudah settle belum diuji klik (akan menulis jurnal).

> **Update 2026-12-11 (3) — API Studio Konten (DR-099):** `GET /api/studio-konten/{acara,jadwal,ringkasan,katalog,desain}`
> Bearer `STUDIO_KONTEN_TOKEN` (Vercel prod + .env.local Ops & Studio Konten). Nama klien jadi inisial, tanpa kontak/nominal/crew.
> + `foto?kode=` (semua foto galeri publik dari Booth #378) + `arsip` (GET lihat / POST simpan 5–15 foto terbaik ke R2 Ops + ditahan di Booth #379
> `stok-foto/`, tabel `foto_arsip`); cron `/api/cron/arsip-foto` = jaring pengaman 10 foto 14 hari sebelum galeri dihapus.
> Pemilih utama: jadwal cloud Senin 09.00 WIB https://claude.ai/code/routines/trig_01YNcQzhDxtN7swGUoRXhdXW (token STUDIO_KONTEN_CLOUD_TOKEN di variabel environment cloud).

> **Update 2026-12-11 (2) — pesan kuitansi DP/cicilan + sisa tagihan (06c78feb):** `defaultClientMessage` receipt
> menambah "Sisa tagihannya tinggal Rp…, jatuh tempo …" dari `buildPdfData` (remainingAfter/dueDate = angka PDF);
> pelunasan tanpa kalimat ini. Diuji lokal: kuitansi Febi & Rifki → Rp 2.700.000; Filbert (pelunasan) tanpa sisa.
>
> **Update 2026-12-11 — fix dialog kirim terima kasih Uang Masuk hilang sekejap:** dialog dulu dirender di baris
> bukti; `revalidate` di `konfirmasiDraft` memindah baris ke "Sudah diproses" (dan seksi "Perlu dicek" hilang kalau
> kosong) → dialog ikut unmount, dokumen tidak terkirim DAN tidak ditawarkan (Filbert & Yuli NOTA-TP-05-11122026 +
> KWT-TP-09 menggantung). Sekarang `bukaDialogKirim()` + `<DialogKirimHost/>` di `(owner)/layout.tsx` (store modul,
> tahan refresh/navigasi; diuji headless). Tutup tanpa terkirim/gagal → `tawarkanDokumenBukti` → `tawarkanDokumenDraft`
> (issuePaymentDocs idempoten → tawarkanKeOwner: Perlu persetujuan + kartu Telegram). Nota Filbert dikirim manual
> oleh Rama dari halaman dokumen.
>
> **Update 2026-12-10 (3) — "Konfirmasi & kirim terima kasih" bisa sunting pesan LIVE (e42e18e1):** `SendToClientDialog`
> dipisah dari `SendToClientButton` (send-to-client.tsx) dan dipakai Uang Masuk/Booking Masuk. `konfirmasiDraft(kirim)` →
> `konfirmasiCore({editDulu})` → `PostOpts.editDulu` mengumpulkan dokumen terima kasih (nota lunas / kuitansi) tanpa
> kirim/tawar → `kirimDoc` → dialog terbuka, tujuan bawaan pengirim bukti (`penerimaKirim(id, nomorAwal)`). Dialog
> diuji headless di halaman dokumen; alur Konfirmasi belum diuji ujung-ke-ujung (tak ada bukti menunggu, tidak mau
> menulis jurnal palsu). Tutup dialog tanpa kirim = tidak ada tawaran owner; kirim nanti dari dokumen di event.
>
> **Update 2026-12-10 (2) — jenis bukti bisa dipilih LIVE (6d93be08):** kolom `payment_drafts.jenis_bayar` (migrasi
> 20261210, sudah diterapkan; NULL = otomatis). `jenisBayar({..., pilihan})` — pilihan owner selalu menang → label kartu,
> Telegram, payments.payment_type. Dialog Ubah: dropdown "Jenis pembayaran" (Otomatis (tebakan) / DP / Cicilan / Pelunasan).
> Draft Riky & Ita `22e84596` sudah dipindah ke event 0380d3c0 (sisa 1,8jt, syarat tinggal "bacaan AI kurang yakin").
> Belum dicek di browser (ekstensi Chrome tidak tersambung) — build + 429 test hijau.
>
> **Update 2026-12-10 — Uang Masuk: bukti tidak lagi nyangkut ke acara lunas LIVE (c9dd5343):** `resolveDraftTarget`
> melewati dokumen/Booking Masuk yang event-nya `payment_status=paid` (kasus Dea/Primera: pelunasan Riky & Ita 12 Des
> 1,8jt tertaut ke Hidayat & Uci Agustus). DATA BELUM BERES: event Riky & Ita TIDAK PERNAH dibuat — cuma invoice lepas
> `INV-TP-05-08122026` (draft, event_id null, tidak ada jejak event dibuat/dihapus di audit_log). Langkah Rama: invoice itu →
> "DP masuk → Buat event" → lalu draft `22e84596` di Uang Masuk → Ubah → pilih event Riky & Ita → Konfirmasi.
>
> **Update 2026-12-08 (3) — Charge Transport LIVE:** add-on internal "Charge Transport" (harga master 0, tidak publik) =
> biaya transport kasus khusus (Jabodetabek gratis; mis. Puncak weekend satu arah), harga selalu kesepakatan.
> `quotationToBookingDefaults` menggabung baris quotation berawalan "Transport" tanpa addon_id jadi satu baris add-on ini
> saat Deal (dulu dibuang → tagihan event kurang). Datafix event legacy Filbert & Yuli: `scripts/datafix_filbert_invoice_lama_20261208.sql`
> (total 3.350.000, sisa 1.675.000, invoice tersinkron). Memory: project_charge_transport.
>
> **Update 2026-12-08 (2) — form booking 4 kelompok + semua usulan audit (DR-098) LIVE:** urutan bagian baru
> (Kontak setelah Klien, Lokasi setelah Jadwal), `stepOf` untuk nomor, `GroupHeading`/`MobileGroupNav`/`ToggleRow`/
> `HintStatus` di akhir booking-form.tsx, `CollapsibleCard keepMounted`. Uji berpasangan FormData produksi sebelum/sesudah:
> identik (3 halaman). Skrip uji tidak disimpan; pola ada di memory reference_mobile_overflow_audit.
>
> **Update 2026-12-08 — form booking: EO dipisah dari klien + kontak klien + ruangan (DR-097) LIVE:** migration
> `20261208b` (events.venue_room, events.klien_name). Bagian Klien punya tombol "<nama> itu EO, bukan klien" (switchToEo di
> booking-form.tsx) → pindah ke channel vendor + PIC + WA + tagihan ke EO. Ruangan tampil lewat `venueWithRoom` (format.ts) di
> detail event, crew jadwal, briefing, dokumen/PDF; teks dokumen dipecah balik `splitVenueRoom`. Bar Simpan HP dulu ketutup
> menu bawah → sekarang di atas nav. Audit 6 hukum: `docs/AUDIT-FORM-BOOKING-6-HUKUM-2026-12.md` (4 usulan menunggu Rama).
> Belum: ruangan di portal booking klien, kontrak bot/MCP (sengaja tidak diubah), saran ruangan dari event lama.
>
> **Update 2026-12-07 (6) — booking v5.6 + v5.7 + pengingat tagihan LIVE (0eea9dac, a2979c61, 68ff82d8):** D halaman
> akun klien: `DpCard` (portal-view.tsx) = pola layar sukses (nominal peach, `Rekening` + Salin, upload bukti via proof.ts;
> pelunasan pakai kartu yang sama + RupiahInput nominal); "Sedang dicek" = linimasa `Track` (ui.tsx, diangkat dari done.tsx);
> dp-form.tsx dihapus. A layar Tambahan = pola topping GoFood (steps-paket.tsx AddStep: satu daftar, thumb, pill Tambah →
> Stepper, lembar detail; Snapbook = satu `setAdd` karena pickAddon menolkan saudara). Pengingat tagihan rutin ke **grup WA**
> kini cuma H-3, hari jatuh tempo, lalu tiap Senin selama telat (`waGroupRemindOn` + `waReminderText` di
> recurring-bills.ts, test 7/7); lonceng & digest Telegram tak berubah. Simulasi data asli: 3 kirim/14 hari, berikutnya Sen
> 14 Des. Contoh hermes-7e "Sab, 1 Nov" salah hari → sistem tulis "Min, 1 Nov". Sesi hermes-7e sudah tak bisa dihubungi,
> laporan lewat Rama. NEXT: M3 kartu Booking Masuk (tunggu hermes-f3 pasang bot).
>
> **Update 2026-12-07 (5) — booking v5.4 + v5.5 LIVE (7350300c, d25673be, ccf63038):** B Ringkasan = checkout ala
> Shopee (Detail acara bergaris belang, Pesanan, kode promo di lembar, Rincian pembayaran, Cara bayar). C layar sukses =
> "Menunggu pembayaran": kode + Salin, DP minimal, **rekening DP (bank_accounts default terima, BCA a.n. Muhamad Ramadan
> Saputra) + Salin** lewat komponen `Rekening` (ui.tsx, pola BadminFun), batas bayar sengaja TIDAK ditampilkan (Rama), ajakan
> "tanggal dikunci begitu DP masuk". Hero printer dihapus (HP), cetakan = kartu tenang (laptop). **Upload bukti DP langsung
> dari layar sukses** (proof.ts = satu jalur dengan kartu DP halaman akun; tanpa sesi → tombol masuk). Halaman akun:
> **popup "Tanggalmu sudah terkunci!"** (dp-diterima.tsx) sekali per booking per HP kalau resmi + acara belum lewat +
> pembayaran pertama ≤14 hari — events.created_at jangan dipakai (ter-reset impor). Contoh nama "Kamu & Dia". Uji upload
> asli di produksi (R2 tolak localhost) pakai demo 6289900009901: sesi/link/pengajuan uji sudah dihapus, AWWBTB dibalikkan
> ke draf; 1 file bukti uji tertinggal di R2 (bookings/b752f988…/bukti/). Batas 10 draf/orang/hari sudah habis untuk demo
> …9902 hari ini. NEXT: D sisa (halaman akun: kartu DP pakai Rekening + ukuran v5.1, linimasa lacak), A Tambahan → topping
> GoFood, lalu tugas hermes-7e (pengingat tagihan rutin) dan M3 (tunggu hermes-f3).
>
> **Update 2026-12-07 (4) — booking v5.1 + v5.3 LIVE (274af0f5, 39c13f16, c9c86cce, a19aca4e):** DR-095 izin foto
> (events.photo_consent, tampil + bisa diisi admin; crash detail event tanpa venue diperbaiki). v5.1: token ukuran HP
> T/H/R di steps-kit (acuan Atapura), grup daftar ala iOS, berat 700/800 hilang, Sheet bersama di ui.tsx; ringkasan
> uang dikelompokkan + baris **Pelunasan paling lambat H-1** (x.lunasStr), layar sukses langkah 4 "Lunasi sebelum acara",
> S&K jadi lembar di halaman (SYARAT di content.ts = sumber yang sama dengan /booking/syarat). v5.3 layar paket = **menu
> GoFood** (chip kategori Terlaris/Spot tematik/Tanpa booth, urutan tetap Photobooth Cetak → Mingle → Video 360 → Photo
> Stage) + **lembar varian ala Shopee** (fitur, pilihan Photo Stage gabung/saja, chip durasi, jumlah booth, harga di tombol)
> — **layar durasi dihapus dari alur**. Rama minta pola marketplace juga di halaman lain; keputusannya "sesuai rekomendasi":
> NEXT berurutan B Ringkasan → Checkout ala Shopee/Tokopedia, C Sukses → "Menunggu pembayaran", D halaman bayar DP/lunas di
> /akun/booking/[kode] (pilih rekening ala metode bayar + status ala lacak pesanan; belum kena v5.1), A Tambahan → topping
> GoFood. Rancangan: docs/design/booking-v5-alur-hp.md (v5.2/v5.3). Pertanyaan terbuka ke Rama: target pelunasan internal
> H-3 (kartu kesiapan/digest) vs H-1 klien; S&K website §8 opt-out vs centang opt-in. Booking demo 846R9W/MHJ3Y6 dibiarkan.
>
> **Update 2026-12-07 (3) — booking v5 M1 LIVE (a8dcf38a, 9dfc09f7):** layar Ukuran cetak = satu alas bergaris cm (cetakan
> terpilih skala asli di pojok 0, ukuran lain garis putus-putus di bawahnya, angka cm di sumbu; pil bersegmen; "Lihat N contoh
> desain" membuka lembar bawah). Backdrop jadi layar sendiri untuk semua booth; layar info desain & dashboard dihapus dari
> urutan (SEQ). Thumbnail cetakan di kepala HP disembunyikan di layar ukuran. "Gratis" → "Sudah termasuk"; warna kain tampil
> bahasa Indonesia (BD_COLORS[3]) tapi nama DB tetap dikirim (backdrop_warna "Emerald Green"); contoh nama di Nama di cetakan
> tinggal placeholder; seluruh teks kartu tambahan bisa diketuk. Polaroid 7,6 × 10,2 cm (asumsi dari kanvas). Teks centang
> izin foto diperjelas (promosi, Instagram) — tapi `detail.izin_portofolio` TIDAK ditampilkan di admin dan TIDAK ikut ke event
> saat booking dikonversi (bookingFormData) → keputusan Rama. NEXT: v5.1 sistem ukuran & huruf HP (audit + usulan ala
> Atapura Ops di docs/design/booking-v5-alur-hp.md bagian v5.1) MENUNGGU ACC, lalu M2 (cek data dari chat + form DP di layar
> sukses) dan M3 (kartu Booking Masuk untuk link). Booking demo MR9EZP & 2MECBW (nomor demo, is_demo) dibiarkan.
>
> **Update 2026-12-07 (2) — link booking terisi per nomor WA (DR-094) + rapikan portal:** POST /api/bot/booking-link →
> /booking?t= (48 jam, sekali pakai, tanpa OTP; migrasi 20261207_portal_booking_links SUDAH diterapkan). Kontrak dikirim ke
> sesi HERMES. NEXT: kartu Booking Masuk (status link, admin edit isian & kirim ulang/cabut, penanda nyangkut). Portal:
> kartu katalog ikut bentuk frame (tanpa crop), perbandingan ukuran skala asli (polaroid 7,6 × 10 cm dari kanvas 900×1200
> @300 dpi — minta Rama konfirmasi ukuran fisik), Tanya admin HP di header, judul "Booking Tetra Photobooth di sini.".
> Sisa audit 6 hukum HERMES (docs HERMES AUDIT-6-HUKUM-BOOKING-WEB-2026-12-07.md): venue "Boleh menyusul" vs missingForDp,
> done.tsx "Lengkapi 3 data", nama pengirim di form DP, copy "Gratis".
>
> **Update 2026-12-08 — kategori frame + chip jenis acara di galeri (DR-096):** tabel `design_categories` +
> `design_template_categories` (migrasi 20261208 sudah jalan). Template Frame: "Kelola kategori" (tambah/ganti
> nama/hapus), filter kategori + "Tanpa kategori", label kategori di kartu = tombol atur, form edit/unggah pilih banyak
> (`components/design/category-chips.tsx`). Galeri `/katalog/<token>`: chip per ukuran, default Semua. Isi awal:
> Pernikahan 131, Ulang tahun 11, Wisuda 10, Kantor & instansi 4, Natal 9, Umum 9. `design_templates.category` tetap
> milik sync Booth (jangan dipakai untuk filter). Diuji jalur asli (owner login lokal: tambah/rename/hapus, 2R-01 dua
> kategori → muncul di dua chip, lalu dikembalikan) + galeri produksi 390/360/1230.
>
> **Update 2026-12-07 (larut) — rapikan katalog dari keluhan HP Rama (add5ed26):** logo gepeng di iPhone = `width:
> max-content` di img dalam kolom flex (Safari pakai lebar asli 900px) → width auto + aspect-ratio 900/454; galeri pakai
> `Logo` yang sama (emulasi WebKit Playwright TIDAK memunculkan bug ini — cek akhirnya di iPhone asli). Contoh berisi
> foto: `FOKUS` di fill-preview.ts = kotak wajah per foto (Vision macOS); pilihFoto pilih rombongan yang muat di bentuk
> slot, `potong()` crop di tengah wajah (garis wajah ±40% dari atas, zoom ≤1,3×). Foto baru di `_contoh` wajib didaftarkan
> di FOKUS (tanpa itu jatuh ke crop tengah biasa). Data: 51 frame dibersihkan (sisa background di slot 4R-01..10,
> 4R-44..67, 2R-30/43, PL-17; bayangan mockup kanan-bawah 2R-51..62; placeholder biru PL-04/05/06/07/14; 2R-77 oval
> ketiga) → preview_path baru, file asli di R2 `templates/_asli/<kode>.png`; 173 contoh dibuat ulang (2R-10 tetap manual).
> Sisa: 4R-64 ada coretan ungu dekat QR (dari desainnya, dibiarkan); PDF bot di VPS masih lama (perlu sesi HERMES).
>
> **Update 2026-12-07 (malam) — sisa katalog dibereskan (3374d0b7):** template baru otomatis dibuatkan contoh berisi
> foto (src/lib/design/fill-preview.ts via after() di createDesignTemplate; slot = area transparan; foto dari R2
> `templates/_contoh/<sesi>_<n>.jpg`, daftar sesi & tema di file itu; tema dari kode katalog → kategori → kata di nama;
> sudah diuji unggah asli di produksi). Menu template: "Ganti foto contoh" + "Masukkan ke katalog" (kode berikutnya per
> ukuran); chip "Belum masuk katalog" (16 template). PDF katalog dari sistem: `/katalog/<token>/pdf` (15 hlm A4, ±4,7 MB,
> cache R2 `templates/_katalog/`, dingin ±17 dtk), tombol PDF di Template Frame — PDF bot di VPS masih versi lama, perlu
> diganti sesi HERMES (atau bot kirim link galeri). 2R-10 diisi manual (kotak foto berwarna, bukan transparan).
>
> **Update 2026-12-07 (sore) — katalog frame selesai + galeri online + contoh berisi foto:** 49 kode gambar PDF diperbesar
> ulang pakai AI (Real-ESRGAN animevideov3; tagline mungil tetap tak terbaca, di sumber pun begitu). Saklar
> `design.katalog_kode_lengkap` ON. Galeri rahasia `booking.tetraphoto.com/katalog/<token>` (30d08650, 12dce33c): token di
> system_config `design.katalog_link_token` (ganti nilai = link lama mati), link disalin owner dari halaman Template Frame;
> tidak ditautkan di website. Contoh desain kini berisi foto booth klien asli sesuai acara (a515443f, migrasi 20261207c
> kolom `preview_filled_path`, 173/174 terisi; 2R-10 tanpa slot transparan). Semua permukaan klien baca `shownPath()`
> (src/lib/design/template-name.ts). Belum: template yang diunggah baru TIDAK otomatis dibuatkan versi berisi foto; foto
> wisuda/ultah asli tidak ada lagi (galeri Booth terhapus ~3 bulan) → pakai foto grup muda / pesta. NEXT tetap: tab
> "desain belum masuk katalog" + PDF katalog di-generate sistem.
>
> **Update 2026-12-07 — katalog frame berkode (174 kode) masuk Template Frame:** semua kode katalog PDF aktif di
> design_templates (sort = urutan katalog). Sumber gambar: 93 file Drive, 31 template lama diberi kode, PL-15 dari overlay
> Booth, 49 kode masih gambar PDF yang diperbesar (nama "(gambar PDF)"). Daftar 49 kode ada di
> `~/Downloads/FRAME TETRA DIRAPIKAN/BELUM ADA FILE ASLINYA.txt`; file asli dari desainer → ganti barisnya per kode. 16
> template non-katalog disembunyikan (is_active false). Saklar `design.katalog_kode_lengkap` tetap OFF. PDF bot (katalog
> 2,3 MB + Mingle 1,8 MB) sudah diganti oleh Hermes. Portal: 8 contoh per ukuran (f10d774c). Masalah di PDF katalog: 2R-29
> kosong; 2R-06=2R-44 dan 2R-78=2R-80 kembar. NEXT (dicatat, belum dikerjakan): galeri katalog online ber-link rahasia; tab
> "desain belum masuk katalog" + PDF katalog di-generate sistem.
>
> **Update 2026-12-06 — rekap owner lebih kebaca:** nama crew = nama panggilan (getRekapContext; owner sudah), label
> pembayar seragam (Uang jalan Kuku · Kartu E-toll Flazz · Saldo titipan … · Fahmi (owner)); Kesiapan settle mengelompokkan
> biaya per sumber uang; rincian Fee crew per baris; catatan uang jalan batal dilipat. Koreksi data Adit 300rb (200rb uang
> jalan + 100rb top-up e-toll) SUDAH dijalankan 6 Des (scripts/datafix_adit_uang_jalan_20261206.sql): hutang Adit 300rb,
> Kuku sisa 13.100 dipotong fee, untung event 777.593, saldo catatan Flazz 148.900 (−72rb saat settle). Event belum di-settle.
> Koreksi Yessi 2 Des (scripts/datafix_farhan_topup_flazz_20261206.sql, JE-20261202-004): tol 150rb Farhan dianggap top up
> Flazz, terpakai 50rb → +100rb saldo kartu. DIBATALKAN 6 Des (Rama: "tolnya emang 150 ribu") lewat JE-20261206-001
> (scripts/datafix_batal_farhan_topup_flazz_20261206.sql). Saldo catatan Flazz kembali 148.900. Catatan: jurnal
> entry_type 'adjustment' tidak ikut dihitung kartu untung di rekap (profit-preview hanya expense/revenue) — hanya GL &
> laporan bulanan per event.
> Shella & Alfian SUDAH di-settle 6 Des (untung 714.493 setelah makan owner 44rb; titipan Singgih 845.000; Flazz 76.900;
> bonus Kuku 13.100 = sisa uang jalan, disengaja Rama). Bensin 100rb yang ditulis crew di Lain-lain dipindah ke kelompok
> Transport (scripts/datafix_shella_bensin_kelompok_20261206.sql: rekap, jurnal settle 5-240→5-210, event_settlements).
> DR-093: item Lain-lain rekap kini masuk akunnya saat settle (kuota → 5-270, admin → 5-600, gojek/bensin → transport,
> sisanya Konsumsi): settleEvent menandai lainnya_items[].coa (kategoriBiayaLain), migration 20261206b_lainnya_coa.sql
> (sudah dijalankan). Shella diselaraskan (scripts/datafix_shella_lainnya_coa_20261206.sql; makan owner 5-900 → 5-240).
> Panel "Transport & sewa mobil" (EventTransportPlan, termasuk Saldo titipan) kini juga di halaman rekap owner
> (#transport, sebelum settle); data panel satu loader `src/lib/events/transport-plan-props.ts` dipakai detail + rekap.

> **Update 2026-12-06 — saldo titipan sewa mobil (DR-092):** talangan servis Mobil Singgih Rp1.095.000 = aset 1-330
> (jurnal 5 Des, bukti di arsip-nota). Kartu Transport → "Dibayar oleh: Saldo titipan"; event Shella & Alfian 5 Des sudah
> memotong titipan (hutang 250rb ke Adit dihapus). Sisa < satu sewa dilunaskan otomatis setelah settle (RPC
> `lunaskan_sisa_titipan`). Migration `20261206_titipan_sewa_mobil.sql` sudah dijalankan di produksi.

> **Update 2026-12-06 — portal booking (booking.tetraphoto.com):** audit DR-091 selesai kecuali yang butuh Rama.
> Status per temuan, keputusan, dan sisa ⏳ ada di `docs/AUDIT-BOOKING-PORTAL-2026-12.md` (baca itu, bukan dokumen ini,
> untuk kerjaan portal). Sisa butuh Rama: ulasan Google asli untuk website, akun Sentry, akun QRIS Midtrans.
> Link booking berprefill di bot Hermes LIVE sejak 6 Des (penanda `[LINK_BOOKING tanggal= paket=]`, URL dibangun Node).

---

## Tujuan dokumen ini

Konteks untuk AI lain yang bantu user `ramaactivity` membuat prompt untuk Claude Code di project Tetra Ops. Hindari user perlu re-explain konteks tiap session. Tunjukkan:
- Apa yang sudah dibangun & live (jangan minta build ulang)
- Konvensi & naming aktual yang dipakai (jangan asumsi nama lain)
- User preferences yang sudah surface (jangan tabrak)
- Outstanding items yang siap di-pick up

---

## 1. Project context

**Tetra Ops** = aplikasi management bisnis photobooth Indonesia. Single-tenant, single-business.

**Stack**:
- Next.js 16.2.4 App Router · React 19 · Tailwind v4 · shadcn/ui
- Supabase (Postgres + Auth + Storage proxied via Google Drive)
- Vercel deploy (auto on push to `main`)
- TypeScript strict
- Zod 4.4.3 (note: `z.iso.date()` IS valid Zod v4 — don't flag as bug)
- pnpm (lockfile) tapi mixed dengan ad-hoc npm install

**Roles**:
- `super_admin` — saya/owner pemilik akun yang bisa lakukan semua + reopen settlement
- `owner` — owner-level access, manajemen
- `crew` — field crew submit rekap dari HP
- `pending_approval` — registered tapi belum approved

**Layout groups (App Router)**:
- `src/app/(auth)/` — login, register, pending
- `src/app/(crew)/crew/` — mobile-first crew portal; routes: `/`, `/jadwal`, `/jadwal/[projectId]`, `/jadwal/[projectId]/rekap`, `/jadwal/[projectId]/rekap/success` (Prompt 4), `/alat`, `/fee`, `/profile`
- `src/app/(owner)/` — desktop-first owner panel (sidebar) with mobile bottom-nav fallback

---

## 2. Module yang baru di-refactor: Rekap & Settlement

**Domain**: Setelah event selesai, crew submit rekap (recap konsumsi material event), owner review, lalu owner settle event yang tutup buku dan commit ke ledger.

**Lifecycle**: 
1. Event status `confirmed` → cron auto-transit ke `upcoming` (H-7) → `in_progress` (H) → `awaiting_settlement` (H+1)
2. Crew (atau owner retroaktif) submit rekap via `/crew/jadwal/[projectId]/rekap` atau `/operations/[projectId]/rekap`
3. Owner review di `/operations/[projectId]/rekap` — bisa approve atau reject
4. Owner set fee crew + upload bukti transfer per crew
5. Owner klik Settle → atomic RPC `settle_event` jalankan: stock deduction, journal entries (double-entry GL), sinking funds + owner pool allocation, lock event
6. Event jadi `completed`, crew_rekap.locked=true
7. Super_admin bisa Reopen settlement → reverse semua

**Status berhasil verified end-to-end di production** dengan event `PRJ-20260509-41226` (Little Builder Party Arsya): Revenue Rp 2.250.000, HPP Rp 130.047, OpEx Rp 500.000, Net profit Rp 1.619.953, allocations balanced.

---

## 3. ⚠️ Naming convention — pakai nama AKTUAL, JANGAN naming generic

Project memilih strategi **EXTEND existing Indonesian-named schema** (bukan replace dengan English-named). Banyak prompt template generic pakai naming yang BERBEDA. Tolong always cross-reference:

| Generic name yang sering di-spec | Nama AKTUAL di Tetra Ops |
|---|---|
| `event_recaps` | `crew_rekap` |
| `audit_event_logs` / `audit_logs` | `audit_log` (singular) |
| `inventory_movements` | `stock_movements` |
| `crew_wages` | `crew_assignments` (fee/bonus/reimbursement per assignment row, NO separate wages table) |
| `finance_journals` | `journal_entries` + `journal_lines` (split untuk double-entry) |
| `sinking_fund_allocations` | `sinking_fund_movements` (deposit + withdrawal) |
| `event_recap_save_v3` | App-side `submitRekap` di `src/lib/actions/rekap.ts` (BUKAN RPC) |
| `event_recap_settle` | RPC `settle_event` |
| `event_recap_reopen` | RPC `reopen_settlement` |
| `recap_status_update` | UPDATE column directly + audit_log (no separate RPC) |

Tables baru yang sama-nama:
- `event_recap_proofs` (foto bukti per row, dengan enum `event_recap_proof_type`)
- `event_recap_misc_expenses` (lain-lain per row)
- `frame_size_mapping` (frame_size → mediaset_type + ratios)
- `package_items_mapping` (package → consumable items)

Plus `chart_of_accounts` (PK: `code TEXT` format "X-NNN", not UUID), `event_settlements`, `owner_earnings`, `sinking_funds`.

Detail mapping lengkap: [VERIFICATION_DATABASE.md](VERIFICATION_DATABASE.md).

---

## 4. Architecture key decisions (jangan tabrak)

### 4.1. Strategi extend, bukan replace
Saat user minta tabel/RPC baru yang overlap dengan existing, **selalu cek dulu** apakah sudah ada dengan nama berbeda. Kalau ya, prefer EXTEND (add column/method) over create-new. Hindari duplicate.

### 4.2. RPC SECURITY DEFINER bypass RLS
`settle_event`, `reopen_settlement`, `calculate_recap_hpp/opex`, `_validate_recap_stock_sufficient`, `_create_settlement_journal`, `generate_journal_reference`, `admin_exec_sql` semua pakai `SECURITY DEFINER` dengan `SET search_path = public, extensions`. Ini bypass RLS — penting untuk:
- DDL via admin_exec_sql
- Settle/reopen atomic flow yang tulis ke banyak tabel sekaligus
- HPP/OpEx calc lookup mapping & inventory

### 4.3. Double-entry journal layout
Dr/Cr layout sudah fixed di `_create_settlement_journal` ([supabase/migrations/20260520_settle_event_wrappers.sql](supabase/migrations/20260520_settle_event_wrappers.sql), updated in pass 3):

**Debits**:
- `1-100` Cash = revenue_net − opex_total (net cash inflow; HPP tidak touch cash)
- `5-1xx, 5-411, 5-109` HPP per bucket
- `5-2/3/4xx` OpEx per bucket
- `3-200` Retained Earnings = sinking + owner_pool (transfer ke liability)

**Credits**:
- `4-100` Revenue
- `1-200..1-205, 1-209` Inventory per HPP bucket (asset reduction)
- `2-200..2-203` Sinking liabilities split per fund
- `2-300` Owner pool liability

Sum Dr = Sum Cr = `revenue_net + hpp_total + sinking_total + owner_pool_total`. Verified balanced di production.

**JANGAN ubah ini** kecuali user explicitly minta. Ledger integrity tergantung pada konsistensi.

### 4.4. Stock allowed to go NEGATIVE (user direction)
User explicit: "Stok tidak cukup tidak perlu ada blokir, gunakan mekanisme minus saja. Cukup berikan warning. Nanti kalau ada restock lagi tinggal dikurangi dari minus tersebut."

`settle_event` RPC tidak RAISE EXCEPTION pada shortage — hanya log warning ke `audit_log` (action='stock_warning'). UI SettleButton dialog show warning tapi confirm button tetap enabled.

### 4.5. Locking via `crew_rekap.locked` boolean + `is_reopened` flag
Bukan partial unique index. After settle: `locked=true`. RPC `reopen_settlement` reset `locked=false`. App code dan RLS policy (sejak 20260521 fix) double-enforce.

### 4.6. Frame size snapshot vs live
`crew_rekap.frame_size_snapshot` di-populate saat rekap submit (sudah app code fix di pass 4). `calculate_recap_hpp` pakai `COALESCE(snapshot, event.frame_size)`. Owner ubah event.frame_size nanti tidak affect historical HPP calc.

### 4.7. Reimbursement: per-item attribution, bukan auto-divide
User explicit: "Satu mobil online kan mereka langsung naik bersamaan tidak pisah-pisah" + "biaya mobile online oleh mou dan biaya makan oleh ceca".

UI di CrewFeeForm: tampilkan breakdown info box di top section. Per crew dapat chip buttons "+ Transport Rp 75k", "+ Konsumsi Rp 50k" yang ADDITIVE (klik di crew yang sebenarnya bayar item itu). Plus "reset 0" chip.

Hindari design yang auto-divide total / N crew.

---

## 5. File inventory (jangan lupa cek existing sebelum create new)

### Server actions (`src/lib/actions/`)
- `rekap.ts` (1000+ LOC) — `submitRekap`, `getRekapContext`, `approveRekap`, `rejectRekap`, `planRekapDeduction`
- `settle-event.ts` (new pass 2) — `settleEvent`, `reopenSettlement` (wraps RPC + humanizeRpcError)
- `profit-preview.ts` (new pass 2) — `getProfitPreview`, `checkRecapStock`
- `crew-fees.ts` (new pass 2, updated pass 4) — `saveCrewFees` (accepts `payment_proof_url`), `saveAddonSplit`
- `settlements.ts` (legacy v4) — masih ada, dipakai `/settle` & `/tutup-buku` route lama. Untuk `/rekap` unified pakai `settle-event.ts`.
- `bookings.ts` — `createBooking`
- Lain-lain: rekap-mapping, settlement-prefill, tutup-buku, stock-movements, stock-takes, sinking-funds, dst

### UI components (`src/components/rekap/`)
- `profit-preview-card.tsx` — real-time P&L card collapsible
- `settle-button.tsx` — stock check + confirm dialog (warning mode pass 4)
- `reopen-button.tsx` — super_admin warning modal + reason
- `crew-fee-form.tsx` — per-crew fee input + per-item chip buttons + PaymentProofUpload component
- `addon-split-form.tsx` — photomagnet/keychain paid vs bonus split
- `settled-banner.tsx` — sticky top banner post-settle + View journal + Reopen
- `rekap-form.tsx` — input form (sama untuk crew + owner retroaktif); Prompt 4 added: useRekapDraft hook wiring, draft restored banner, success redirect via useRouter
- `needs-rekap-section.tsx` (Prompt 4) — server component surface event past yang butuh submit/revisi rekap, di-render di `/crew` home + `/crew/jadwal`
- `use-rekap-draft.ts` (Prompt 4) — React hook: load/save draft, beforeunload warning, return restored values + age
- `rekap-proof-upload.tsx` + `single-file-upload.tsx` — Prompt 4 added: client-side image compression via `compressImage()` sebelum Drive upload
- `rekap-hero-card.tsx`, `rekap-summary-tab.tsx`, `rekap-audit-tab.tsx`, `approval-preview.tsx`, `review-buttons.tsx`, dll

### Crew utilities (`src/lib/crew/`) — Prompt 4
- `image-compression.ts` — native Canvas API resize+re-encode, target ≤1MB, JPEG quality 0.82, max 1920px longest edge
- `recap-draft-storage.ts` — localStorage CRUD dengan 7-day TTL, safe storage check (handles disabled cookies)

### Page
- `src/app/(owner)/operations/[projectId]/rekap/page.tsx` (411 LOC) — Server Component yang fetch event + recap + assignments + settlement, dan render state machine (no-rekap → review → pre-settle → settled)
- `src/app/(owner)/operations/[projectId]/settle/page.tsx` — LEGACY (jangan modify, bisa di-deprecate suatu hari)
- `src/app/(owner)/operations/[projectId]/tutup-buku/page.tsx` — LEGACY mega-form (jangan modify)

### Migration files (`supabase/migrations/`)
Latest applied (semua via auto-script setelah 20260521_install_admin_exec_sql):
- `20260520_*` — pass 1 schema foundation (9 files)
- `20260521_install_admin_exec_sql.sql` — auto-apply infrastructure
- `20260521_fix_crew_rekap_rls.sql` — RLS hotfix owner submit retroaktif
- `20260521_set_consumable_prices.sql` — purchase_price_avg seed
- `20260521_backfill_events_frame_size.sql` — fix events.frame_size mismatch
- `20260521_backfill_recap_frame_snapshot.sql` — populate frame_size_snapshot
- `20260522_stock_warning_not_block.sql` — settle_event allow negative stock
- `20260522_crew_payment_proof.sql` — payment_proof_url column

### Scripts (`scripts/`)
- `verify-rekap.ts` — CLI: check, list-events, demo, settle, inspect, reopen, cleanup-reopened, test-rls
- `verify-comprehensive.ts` — Phase 1.1 DB verification driver
- `apply-migration.ts` — Auto-apply migration via admin_exec_sql RPC (smart SQL splitter)

### Docs (project root)
- `AUDIT_REKAP_MODULE.md` — original audit baseline (~45 KB) + Section 13 pass 1 docs
- `REPORT_REKAP_REFACTOR.md` — chronological pass 1-3 progress
- `VERIFICATION_DATABASE.md` / `_INTEGRATION.md` / `_RPC.md` / `_MOBILE_BUG.md` / `_EDGE_CASES.md` / `_FINAL_REPORT.md` — comprehensive verification
- `RLS_DIAGNOSTIC.md` / `RLS_FIX_REPORT.md` — RLS hotfix specific
- `HANDOVER.md` (this file)
- `DESIGN.md` (~50 KB) — design system Vercel-style ink monochrome + Vercel blue links, NO gradients

---

## 6. ⭐ Auto-apply migration workflow (penting buat tahu)

**Tools sudah installed di production**:
1. RPC `admin_exec_sql(p_sql TEXT) RETURNS JSONB` — `SECURITY DEFINER`, restricted to `service_role`, audit_log every call.
2. Script `scripts/apply-migration.ts` — Smart SQL splitter (respects $$, '', --, /* */) + admin_exec_sql RPC caller.

**Workflow**:
```bash
# Write migration:
vi supabase/migrations/YYYYMMDD_<name>.sql

# Apply (one command):
node --experimental-strip-types --env-file=.env.local --no-warnings \
  scripts/apply-migration.ts supabase/migrations/YYYYMMDD_<name>.sql
```

Output: per-statement progress + summary. Stops on first error.

**Saat instructing Claude**: untuk migrasi DDL, sudah tidak perlu suruh user paste manual ke SQL editor. Claude bisa auto-apply via apply-migration.ts. Hemat banyak waktu.

**Catatan**: ada batasan — multi-statement file dengan complex dollar-quoting bisa miss-split. Kalau ada masalah, fall back ke manual paste. Rare edge case.

---

## 7. User preferences / conventions yang sudah surface

Cantumkan di setiap prompt — jangan minta Claude lakukan sebaliknya:

1. **Naming**: Indonesian untuk domain (crew, rekap, sinking, dll). English untuk technical (settle, journal, audit).
2. **Design**: NO gradients. Pakai surface ladder + hairline borders. Ink monochrome (CTA = #171717) + Vercel blue link only. NO red/orange (warning pakai amber subtle).
3. **Stock**: Allowed to go NEGATIVE. Warning ya, block tidak.
4. **Reimbursement**: Per-item attribution, BUKAN auto-divide.
5. **Auto-apply migration**: Pakai `scripts/apply-migration.ts`, jangan suruh user paste manual.
6. **Commit + push**: Setelah feature/fix, push ke main langsung (Vercel auto-deploy). User authorized via permission rules di `.claude/settings.local.json`. JANGAN local merge `git merge feat/...`, pakai `git push origin <branch>:main` kalau perlu fast-forward.
7. **Verification**: Setelah change yang impact production, ALWAYS prove via:
   - typecheck (`npx tsc --noEmit`)
   - apply-migration output (kalau ada DDL)
   - inspect script untuk verify state (`scripts/verify-rekap.ts inspect <project-id>`)
8. **Bahasa user-facing**: Indonesian friendly. Toast messages, error messages, button labels, dll.
9. **Code style**: TypeScript strict, no console.log di production code, follow existing patterns (useTransition + router.refresh pattern, useState + onChange for forms, dll).
10. **MEMORY system di Claude Code**: user punya auto-memory di `~/.claude/projects/-Users-masrampc-Desktop-tetra-ops/memory/` yang sudah store reference workflow (admin_exec_sql, OAuth config, dll). Claude future sessions akan baca otomatis.

---

## 8. Production state snapshot (per 2026-05-19 16:10)

### Database
- 15 inti tabel + 4 new tabel ada (`event_recap_proofs`, `event_recap_misc_expenses`, `frame_size_mapping`, `package_items_mapping`)
- 7 RPC functions ada (settle_event, reopen_settlement, calculate_recap_hpp/opex, _validate_recap_stock_sufficient, _create_settlement_journal, generate_journal_reference)
- 1 admin function: `admin_exec_sql`
- RLS enabled di semua tabel relevan (post 20260521 RLS hotfix include owner INSERT path)
- 68 chart_of_accounts seeded (17 baru di pass 1)
- 3 frame_size_mapping seeded (4R, 2R, polaroid)
- 9 consumable purchase_price_avg di-set (MEDIA-BASIC Rp 941, dll)

### Code (commit `6611456` deployed)
- Owner UI unified rekap+settlement live di `/operations/[projectId]/rekap`
- Stock warning mode (not block)
- Reimbursement per-item chips
- Payment proof upload per crew
- SettledBanner + Reopen flow working
- /settle dan /tutup-buku legacy routes masih exist (bisa di-deprecate di pass berikutnya)
- **Crew mobile UX polished (Prompt 4)**:
  - "Perlu submit rekap" surface di `/crew` home + `/crew/jadwal` (server component `NeedsRekapSection`)
  - Client-side image compression (native Canvas API, no extra dep) di `RekapProofUpload` + `SingleFileUpload` — ~10-20× lebih kecil payload
  - localStorage draft auto-save (7-day TTL) + beforeunload warning + restored notice banner di `RekapForm`
  - Dedicated success page `/crew/jadwal/[projectId]/rekap/success` with summary + back CTAs

### Verified working end-to-end
- `PRJ-20260515-36078` Naurah & Sahil — settled, journal balanced Rp 2.351.500 (early demo)
- `PRJ-20260509-41226` Little Builder Party Arsya — settled, Net profit Rp 1.619.953 (live UI test)

### Production limitations / known data anomalies
- Beberapa event historical punya `frame_size = 'none'` walaupun package 2R/4R. Migration 20260521_backfill_events_frame_size sudah fix 8 events. Future events via booking form should be OK.
- `event_settlements.event_id` masih UNIQUE constraint (not partial). Re-settle setelah reopen butuh manual cleanup. Workaround tersedia via `scripts/verify-rekap.ts cleanup-reopened <project-id>`.

---

## 9. Outstanding items / recommended next prompts

### Quick wins (effort: S, no design discussion needed)
- **Set purchase_price_avg untuk EQ-* items**: equipment items yang belum di-set harga (untuk depreciation calc nanti)
- **Min-length validation di reject notes**: saat ini bisa "asdf" lolos (5 char min cukup)
- **Aria-label hidden inputs**: SettlementForm punya hidden input tanpa aria-label
- **Deprecate `/settle` & `/tutup-buku` legacy routes**: redirect ke `/rekap`, atau hapus

### Medium effort (M)
- ~~**Mobile Crew UI improvement**~~ — ✅ **DONE Prompt 4** (commit `6611456`). Detail di [REPORT_MOBILE_CREW.md](REPORT_MOBILE_CREW.md).
- **Frame Size Mapping settings UI** — tabel `frame_size_mapping` sudah seeded (4R/2R/polaroid) tapi belum ada CRUD UI. Owner butuh ini untuk adjust ratio per frame size tanpa SQL.
- **Package Items Mapping settings UI** — tabel `package_items_mapping` sudah ada tapi belum ada CRUD UI. Owner butuh untuk define paket include item apa.
- **PWA offline draft submit** — draft sudah persisted di localStorage, tapi submit butuh online. Tambah service worker + background sync queue untuk truly offline submission.
- **Concurrency lock di submitRekap** — UPSERT race condition kalau 2 crew submit bersamaan. Add `FOR UPDATE` di server action.
- **Notification trigger ke owner saat rekap submitted** — currently silent. Wire ke push notification system (infra `push-subscriptions` sudah ada).
- **View Journal page**: SettledBanner punya tombol "View journal" link ke `/finance?journal=...`. Build dedicated journal detail view yang nampilkan double-entry lines.
- **Equipment depreciation**: Beban Penyusutan 5-500 sudah ada di COA. Build flow untuk monthly depreciation auto-allocation.
- **Owner pool withdrawal flow**: ada di finance dashboard tapi UX bisa di-polish (saat ini tombol "Record withdrawal" + investor share link).
- **Re-settle after reopen support**: ubah `event_settlements.event_id` constraint ke partial unique `WHERE is_reopened = false`.

### Larger effort (L)
- **Recurring/scheduled events**: support template booking yang generate event series
- **Multi-tenant prep**: kalau Tetra mau franchise atau open-up untuk photobooth lain
- **Financial reports**: P&L per period, balance sheet, cash flow dari journal_entries (currently hanya event_settlements view)
- **Inventory restock workflow**: receive PO, batch costing (FIFO/avg), supplier mgmt

### Anti-patterns / DO NOT
- Jangan minta Claude buat **tabel baru** kalau ada existing yang bisa di-extend
- Jangan minta **schema rename** (mis. crew_rekap → event_recaps) — semua app code references break, butuh refactor besar
- Jangan kembali ke **stock-block-on-shortage** behavior (user explicit lawan)
- Jangan minta **auto-divide reimbursement** (user explicit lawan)
- Jangan modify `_create_settlement_journal` double-entry layout kecuali ada bug nyata

---

## 10. Cara prompting Claude yang efektif untuk Tetra Ops

Saat user kasih kamu task description, prompt Claude dengan:

1. **Reference existing docs**: "lihat AUDIT_REKAP_MODULE.md / REPORT_REKAP_REFACTOR.md / HANDOVER.md sebelum mulai"
2. **Explicit naming**: pakai nama tabel/RPC AKTUAL (crew_rekap bukan event_recaps)
3. **Mention auto-apply tool**: "untuk migration, pakai scripts/apply-migration.ts"
4. **Mention permissions**: ".claude/settings.local.json sudah punya permission git push/merge/gh"
5. **Tell Claude to verify**: "setelah selesai, run typecheck + commit + push + Vercel deploy"
6. **Production safety**: untuk perubahan destructive (settle, deletion, schema change), wajib explicit confirmation user di awal
7. **User maunya seminim mungkin manual**: kalau ada cara auto via script, prioritize itu

**Example good prompt**:
> Tetra Ops task: tambah field `payment_due_date` ke crew_assignments untuk track kapan fee harus dibayar.
> 
> Reference HANDOVER.md untuk konteks lengkap. Pakai `scripts/apply-migration.ts` untuk apply migration. Update saveCrewFees server action dan CrewFeeForm UI. Setelah selesai: typecheck → commit → push ke main.

**Example bad prompt** (jangan):
> Add `payment_due_date` to event_recaps table  — wrong table name (it's `crew_rekap` / `crew_assignments`)
> 
> Generate migration SQL for me to paste manually — user gak mau manual (pakai apply-migration.ts)
> 
> Make sure stock check blocks if insufficient — user explicit lawan, sudah warning only

---

## 11. Refs file untuk konteks deeper

| File | Buat baca kalau... |
|---|---|
| [AUDIT_REKAP_MODULE.md](AUDIT_REKAP_MODULE.md) | Original audit + DB schema + state machine + integrations + recommendations |
| [REPORT_REKAP_REFACTOR.md](REPORT_REKAP_REFACTOR.md) | Chronological pass 1-3 (foundation + UI + bugfixes) |
| [REPORT_MOBILE_CREW.md](REPORT_MOBILE_CREW.md) | Prompt 4 deliverable — mobile crew UX polish (needs-rekap surface, image compression, draft auto-save, success page) |
| [VERIFICATION_FINAL_REPORT.md](VERIFICATION_FINAL_REPORT.md) | Executive summary post-verification |
| [VERIFICATION_DATABASE.md](VERIFICATION_DATABASE.md) | Full spec→actual mapping |
| [VERIFICATION_RPC.md](VERIFICATION_RPC.md) | settle_event 16-step trace + atomicity proof |
| [RLS_FIX_REPORT.md](RLS_FIX_REPORT.md) | RLS history + auto-apply infra documentation |
| [DESIGN.md](DESIGN.md) | Design system invariants |
| `~/.claude/projects/-Users-masrampc-Desktop-tetra-ops/memory/` | Claude auto-memory (workflow refs, OAuth config, design rules) |

---

## 12. Git history snapshot

```
* 6611456 (HEAD -> main, origin/main) feat(crew): mobile UX polish — needs-rekap surface, image compression, draft auto-save, success page
* 31e2afe docs: HANDOVER.md untuk AI prompt assistant
* 31c2998 feat(rekap): stock warning + reimbursement UX + payment proof upload
* 5b26188 fix(rekap): consumable prices + frame_size data backfill + snapshot population
* 40b5a42 feat(rekap): verification reports + RLS hotfix for owner retroactive insert
* 31341de feat(infra): admin_exec_sql RPC + apply-migration.ts auto-apply workflow
* 6f89a5a docs(rekap): add chronological refactor progress report
* 79c9565 fix(rekap): pass 3 — settle_event bugfixes from e2e verification
* a64d695 feat(rekap): pass 2 — unified owner rekap & settlement UI
* 13591fd feat(rekap): pass 1 — DB schema refactor foundation
* c2290a8 fix(operations): pass icons as ReactNode to CollapsibleCard
```

Total session work cumulative: ~10 commits, ~7000+ lines code added, ~35 files baru, e2e verified live.

---

## 13. Pending action items untuk user (manual)

Hanya kalau perlu:
- [ ] Set inventory `purchase_price_avg` untuk equipment items (Beban Penyusutan calc nanti)
- [ ] (Optional) Cleanup demo data dari early testing (crew_rekap row dari demo PRJ-20260515-36078, 2 buggy journal entries pre pass-3 fix)
- [ ] (Optional) Rotate Supabase service role key periodically (best practice security)

---

**End of handover.** Pekerjaan paused di state stabil. Resume dengan prompt selanjutnya kapan saja.
