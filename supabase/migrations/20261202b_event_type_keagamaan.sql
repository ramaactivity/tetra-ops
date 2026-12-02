-- 20261202b_event_type_keagamaan.sql
-- Tipe acara baru "Keagamaan / Komunitas" (Rama 2 Des 2026, musim Natal: Yeki
-- HKBP Jatisampurna). Sebelumnya jatuh ke "event" → laporan per kategori kabur.
-- Bot mengirim jenis "Keagamaan/Komunitas" → guessCategory → 'keagamaan'.
-- Aditif & idempotent.

INSERT INTO event_types (code, label, is_active, display_order, notes)
SELECT 'keagamaan', 'Keagamaan / Komunitas', true,
	COALESCE((SELECT max(display_order) FROM event_types), 0) + 1,
	'Gereja, masjid, pengajian, komunitas'
WHERE NOT EXISTS (SELECT 1 FROM event_types WHERE code = 'keagamaan');
