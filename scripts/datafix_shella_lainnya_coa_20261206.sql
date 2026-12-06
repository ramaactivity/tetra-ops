-- datafix_shella_lainnya_coa_20261206.sql — event Shella & Alfian (5 Des 2026).
-- Rama 6 Des 2026: "benerin" (kuota & biaya admin) + "jangan terulang"
-- (migration 20261206b_lainnya_coa.sql untuk settle berikutnya).
--
-- Settle 6 Des menaruh semua Lain-lain di Konsumsi (5-240), dan Makan yang
-- dibayar owner di Operasional lain (5-900). Diselaraskan dengan aturan baru:
--   • rekap: tiap item lainnya diberi coa (kuota 5-270, biaya admin 5-600,
--     sisanya 5-240) — sama dengan yang ditulis settleEvent;
--   • jurnal settle: 5-240 −17.500 → 5-270 15.000 + 5-600 2.500;
--   • jurnal Makan (dibayar owner): 5-900 → 5-240; antrean ikut kategori konsumsi.
-- Total untung tidak berubah. Idempotent.
DO $$
DECLARE
	v_event UUID := '2d89a267-f070-4670-a16a-f48483f29fd8';
	v_je    UUID;
	v_ord   INT;
	v_n     INT;
BEGIN
	UPDATE crew_rekap SET lainnya_items = (
		SELECT jsonb_agg(CASE
			WHEN it ? 'coa' THEN it
			WHEN it->>'note' ILIKE 'kuota%' THEN it || '{"coa":"5-270"}'
			WHEN it->>'note' ILIKE 'biaya admin%' THEN it || '{"coa":"5-600"}'
			ELSE it || '{"coa":"5-240"}' END ORDER BY o)
		FROM jsonb_array_elements(lainnya_items) WITH ORDINALITY t(it, o))
	WHERE event_id = v_event;

	SELECT journal_entry_id INTO v_je FROM event_settlements WHERE event_id = v_event;
	IF NOT EXISTS (SELECT 1 FROM journal_lines WHERE entry_id = v_je AND account_code = '5-270') THEN
		UPDATE journal_lines SET debit_amount = debit_amount - 17500
		WHERE entry_id = v_je AND account_code = '5-240' AND debit_amount = 86900;
		GET DIAGNOSTICS v_n = ROW_COUNT;
		IF v_n <> 1 THEN RAISE EXCEPTION 'baris 5-240 tidak cocok (%)', v_n; END IF;
		SELECT max(line_order) + 1 INTO v_ord FROM journal_lines WHERE entry_id = v_je;
		INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
		VALUES
			(v_je, '5-270', 15000, 0, 'Biaya lain-lain event: Beban Internet & Telekomunikasi', v_ord),
			(v_je, '5-600', 2500, 0, 'Biaya lain-lain event: Beban Administrasi Bank', v_ord + 1);
	END IF;

	UPDATE journal_lines SET account_code = '5-240'
	WHERE entry_id = (SELECT id FROM journal_entries WHERE ref_id = 'JE-20261206-D7DEDE5C')
	  AND account_code = '5-900';
	UPDATE event_settle_queue SET category_id = 'konsumsi'
	WHERE event_id = v_event AND kind = 'expense' AND rekap_key = 'lainnya:1'
	  AND category_id = 'operasional-lain';

	IF (SELECT sum(debit_amount) <> sum(credit_amount) FROM journal_lines WHERE entry_id = v_je) THEN
		RAISE EXCEPTION 'jurnal settle tidak seimbang';
	END IF;
END $$;
