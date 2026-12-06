-- datafix_batal_farhan_topup_flazz_20261206.sql — batalkan JE-20261202-004.
-- Rama 6 Des 2026: "batalin aja, tolnya emang 150 ribu". Tol Yessi 150rb
-- (dibayar Farhan) memang biaya tol, bukan top up kartu. Pola sama dengan
-- reverseJournalEntry (journal-entries.ts): jurnal pembalik bertanggal hari
-- ini + jurnal asli ditandai is_reversed. Idempotent.
DO $$
DECLARE
	v_orig UUID;
	v_rev  UUID;
	v_date DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
	v_rama UUID := '19b5b17b-2da4-48b5-9c83-2343010c9f74';
BEGIN
	SELECT id INTO v_orig FROM journal_entries
	WHERE ref_id = 'JE-20261202-004' AND description LIKE 'Koreksi: tol Rp150.000 dari Farhan%'
	  AND NOT is_reversed;
	IF v_orig IS NULL THEN RETURN; END IF;

	INSERT INTO journal_entries (ref_id, entry_date, entry_type, description, source_type, total_amount, created_by)
	VALUES (generate_journal_reference(v_date), v_date, 'reversal',
		'Pembatalan JE-20261202-004 — tol Yessi Rp150.000 memang biaya tol, bukan top up kartu (Rama 6 Des)',
		'manual', 100000, v_rama)
	RETURNING id INTO v_rev;

	INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
	SELECT v_rev, account_code, credit_amount, debit_amount, 'REV: ' || COALESCE(description, ''), line_order
	FROM journal_lines WHERE entry_id = v_orig;

	UPDATE journal_entries
	SET is_reversed = true, reversed_by_entry_id = v_rev, reversed_at = now()
	WHERE id = v_orig;
END $$;
