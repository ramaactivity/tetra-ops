-- DR-075 tahap 3 (Rama 2 Des): biaya vendor Backdrop Custom per event.
-- Klien bayar penuh ke Tetra; Tetra bayar vendor rangka (dipotong komisi) +
-- percetakan banner (+ ongkir). Dicatat dari kartu "Pengeluaran lain" di rekap
-- event (kategori vendor-backdrop) → akun ini, menempel ke event. Margin backdrop
-- = add-on backdrop yang dijual − biaya akun ini. Aditif & idempotent.
INSERT INTO chart_of_accounts (code, name, account_type, parent_code, is_active, description)
VALUES ('5-290', 'Beban Vendor Backdrop Custom', 'expense', '5-000', true,
	'Biaya vendor backdrop custom per event: rangka & pasang (setelah komisi) + cetak banner & ongkir.')
ON CONFLICT (code) DO NOTHING;
