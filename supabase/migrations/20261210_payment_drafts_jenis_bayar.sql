-- 20261210_payment_drafts_jenis_bayar.sql
-- Rama 10 Des 2026: jenis bukti transfer (DP / Cicilan / Pelunasan) bisa dipilih
-- owner di dialog Ubah Uang Masuk. NULL = otomatis (jenisBayar: menutup sisa →
-- pelunasan, belum ada bayar → dp, selebihnya partial). Terisi = pilihan owner,
-- dipakai untuk label, Telegram, dan payments.payment_type saat masuk buku.
-- Aditif, nullable, idempotent.
ALTER TABLE payment_drafts
	ADD COLUMN IF NOT EXISTS jenis_bayar TEXT
	CHECK (jenis_bayar IN ('dp', 'partial', 'pelunasan'));

COMMENT ON COLUMN payment_drafts.jenis_bayar IS
	'Pilihan owner DP/Cicilan/Pelunasan; NULL = otomatis dari sisa tagihan.';
