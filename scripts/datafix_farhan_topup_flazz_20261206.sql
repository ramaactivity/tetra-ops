-- datafix_farhan_topup_flazz_20261206.sql — event Yessi — Natal PT Framas (2 Des 2026).
-- Disetujui Rama 6 Des 2026 ("Flazz, jalankan").
--
-- "Tol Rp150.000 dibayar Farhan" di rekap sebenarnya top up kartu E-toll Flazz
-- BCA pakai uang Farhan; yang terpakai tol hanya 50rb. Farhan sudah diganti
-- 150rb lewat fee (3 Des) — itu benar, tidak diubah. Yang dikoreksi: sisa
-- 100rb bukan biaya event, melainkan saldo kartu. Settle menaruh tol di 5-210.
-- Ditautkan ke event supaya untung per event (monthly-pnl extra) ikut benar.
DO $$
DECLARE
	v_event UUID := '7ebae176-c55e-4be2-a4cf-b920826c59b3';
	v_rama  UUID := '19b5b17b-2da4-48b5-9c83-2343010c9f74';
	v_desc  TEXT := 'Koreksi: tol Rp150.000 dari Farhan = top up E-toll Flazz BCA, terpakai tol Rp50.000 — sisa Rp100.000 jadi saldo kartu (Yessi — Natal PT Framas)';
	v_entry UUID;
BEGIN
	IF EXISTS (SELECT 1 FROM journal_entries WHERE description = v_desc AND NOT is_reversed) THEN
		RETURN;
	END IF;
	IF NOT EXISTS (SELECT 1 FROM events WHERE id = v_event AND status = 'completed') THEN
		RAISE EXCEPTION 'Event Yessi tidak ditemukan / belum settle';
	END IF;
	INSERT INTO journal_entries (
		ref_id, entry_date, entry_type, description, source_type,
		source_event_id, total_amount, created_by
	) VALUES (
		generate_journal_reference('2026-12-02'), '2026-12-02', 'adjustment', v_desc, 'manual',
		v_event, 100000, v_rama
	) RETURNING id INTO v_entry;
	INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
	VALUES
		(v_entry, '1-140', 100000, 0, 'Sisa top up dari Farhan: saldo E-toll Flazz BCA', 0),
		(v_entry, '5-210', 0, 100000, 'Bukan biaya tol — sisa top up kartu', 1);
END $$;
