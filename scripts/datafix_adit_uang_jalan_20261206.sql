-- datafix_adit_uang_jalan_20261206.sql — event Shella & Alfian (5 Des 2026).
-- Disetujui Rama 6 Des 2026 ("jalankan").
--
-- Fakta (Rama): Adit memberi 300rb ke Kuku = 200rb uang jalan + 100rb untuk
-- top up kartu E-toll Flazz BCA. Yang tercatat salah dua kali:
--   • antrean "Bensin dan E-tol Rp300.000 ditalangi Adit" dobel dengan uang jalan;
--   • "Top up e tol Rp102.500" di rekap Kuku terhitung biaya acara, padahal
--     100rb-nya jadi saldo kartu (yang lalu terpakai tol 54rb + parkir 18rb).
-- Satu blok DO = satu transaksi. Idempotent.
DO $$
DECLARE
	v_event UUID := '2d89a267-f070-4670-a16a-f48483f29fd8';
	v_adit  UUID := '377c2a4c-0a59-4a65-9977-4c67ef88e0e5';
	v_rama  UUID := '19b5b17b-2da4-48b5-9c83-2343010c9f74';
	v_bukti TEXT := 'https://team.tetraphoto.com/api/berkas/tim/event/PRJ-20261226-3246/uang-jalan/1b032c9f-PRJ-20261226-3246%20-%20Screenshot_20261205_191259_GoPay.jpeg';
	v_desc  TEXT := 'Top up kartu E-toll Flazz BCA — uang pribadi Adit lewat Kuku (event Shella & Alfian)';
	v_entry UUID;
	v_n     INT;
BEGIN
	-- 1. Antrean dobel "Bensin dan E-tol" (belum dibukukan).
	DELETE FROM event_settle_queue
	WHERE id = 'd0e4542b-b07f-4eb3-a644-f94d77ba0dc1' AND posted_at IS NULL;

	-- 2. Top up Flazz 100rb pakai uang Adit → saldo kartu + hutang ke Adit.
	IF NOT EXISTS (SELECT 1 FROM journal_entries WHERE description = v_desc AND NOT is_reversed) THEN
		INSERT INTO journal_entries (
			ref_id, entry_date, entry_type, description, source_type,
			source_event_id, total_amount, created_by, proof_url
		) VALUES (
			generate_journal_reference('2026-12-05'), '2026-12-05', 'transfer', v_desc, 'manual',
			v_event, 100000, v_rama, v_bukti
		) RETURNING id INTO v_entry;
		INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
		VALUES
			(v_entry, '1-140', 100000, 0, 'Saldo masuk: E-toll Flazz BCA', 0),
			(v_entry, '2-310', 0, 100000, 'Hutang ke Adit (uang pribadi)', 1);
		INSERT INTO talangan_owner_bayar (owner_id, direction, amount, account_code, journal_id, event_id, note, created_by)
		VALUES (v_adit, 'talangan', 100000, '1-140', v_entry, v_event, v_desc, v_rama);
	END IF;

	-- 3. Rekap Kuku: top up 102.500 → hanya biaya admin 2.500.
	UPDATE crew_rekap
	SET lainnya_items = (
		SELECT jsonb_agg(
			CASE WHEN it->>'note' = 'Top up e tol' AND (it->>'amount')::numeric = 102500
				THEN it || jsonb_build_object('note', 'Biaya admin top up e-toll', 'amount', 2500)
				ELSE it END
			ORDER BY ord)
		FROM jsonb_array_elements(lainnya_items) WITH ORDINALITY AS t(it, ord)
	)
	WHERE event_id = v_event
	  AND lainnya_items @> '[{"note": "Top up e tol", "amount": 102500}]';

	-- 4. Laporan uang jalan Kuku: 200rb (100rb-nya top up kartu, dicatat di langkah 2).
	UPDATE crew_rekap
	SET uj_terima = 200000,
		uj_rincian = (
			SELECT jsonb_agg(it) FROM jsonb_array_elements(uj_rincian) it
			WHERE (it->>'amount')::numeric <> 100000
		)
	WHERE event_id = v_event AND uj_terima = 300000;

	-- Pengaman: semua langkah harus mengena.
	SELECT count(*) INTO v_n FROM crew_rekap
	WHERE event_id = v_event AND uj_terima = 200000
	  AND lainnya_items @> '[{"note": "Biaya admin top up e-toll", "amount": 2500}]';
	IF v_n <> 1 THEN RAISE EXCEPTION 'Rekap tidak terkoreksi (%), dibatalkan', v_n; END IF;
END $$;
