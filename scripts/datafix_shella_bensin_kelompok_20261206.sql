-- datafix_shella_bensin_kelompok_20261206.sql — event Shella & Alfian (5 Des 2026).
-- Rama 6 Des 2026: "benerin kelompoknya".
--
-- Kuku menulis bensin Rp100.000 di "Lain-lain" rekap, bukan di kolom Bensin.
-- Lain-lain masuk kelompok Konsumsi (5-240) saat settle, jadi bensin tercatat
-- konsumsi. Total untung tidak berubah — hanya kelompoknya:
--   • rekap: item "Bensin" pindah ke kolom bensin (nota ikut, pembayar tetap Kuku);
--   • jurnal settle: 5-240 −100.000, 5-210 +100.000 (diedit di jurnal settle
--     itu sendiri supaya reopen → settle ulang tetap konsisten);
--   • event_settlements: konsumsi −100.000, transport_bbm +100.000.
-- Satu kejadian (cek semua rekap 6 Des) → tanpa ubah aturan settle. Idempotent.
DO $$
DECLARE
	v_event UUID := '2d89a267-f070-4670-a16a-f48483f29fd8';
	v_je    UUID;
	v_nota  TEXT;
	v_n     INT;
BEGIN
	SELECT it->>'nota_url' INTO v_nota
	FROM crew_rekap r, jsonb_array_elements(r.lainnya_items) it
	WHERE r.event_id = v_event AND it->>'note' = 'Bensin' AND (it->>'amount')::numeric = 100000;
	IF NOT FOUND THEN RETURN; END IF; -- sudah dipindah

	UPDATE crew_rekap
	SET lainnya_items = (
			SELECT COALESCE(jsonb_agg(it ORDER BY ord), '[]'::jsonb)
			FROM jsonb_array_elements(lainnya_items) WITH ORDINALITY AS t(it, ord)
			WHERE NOT (it->>'note' = 'Bensin' AND (it->>'amount')::numeric = 100000)),
		bensin_cost = 100000,
		expense_nota_urls = COALESCE(expense_nota_urls, '{}'::jsonb) || jsonb_build_object('bensin', v_nota)
	WHERE event_id = v_event AND COALESCE(bensin_cost, 0) = 0;
	GET DIAGNOSTICS v_n = ROW_COUNT;
	IF v_n <> 1 THEN RAISE EXCEPTION 'rekap tidak terubah (%)', v_n; END IF;

	SELECT journal_entry_id INTO v_je FROM event_settlements
	WHERE event_id = v_event AND konsumsi = 186900 AND transport_bbm = 322000;
	IF v_je IS NULL THEN RAISE EXCEPTION 'settlement tidak cocok'; END IF;

	UPDATE journal_lines SET debit_amount = debit_amount - 100000
	WHERE entry_id = v_je AND account_code = '5-240' AND debit_amount = 186900;
	GET DIAGNOSTICS v_n = ROW_COUNT;
	IF v_n <> 1 THEN RAISE EXCEPTION 'baris 5-240 (%)', v_n; END IF;
	UPDATE journal_lines SET debit_amount = debit_amount + 100000
	WHERE entry_id = v_je AND account_code = '5-210' AND debit_amount = 322000;
	GET DIAGNOSTICS v_n = ROW_COUNT;
	IF v_n <> 1 THEN RAISE EXCEPTION 'baris 5-210 (%)', v_n; END IF;

	UPDATE event_settlements
	SET konsumsi = konsumsi - 100000, transport_bbm = transport_bbm + 100000
	WHERE event_id = v_event;
END $$;
