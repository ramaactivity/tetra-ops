-- Kontrak kode_web (Hermes t_28b48c4d, disetujui Rama 5 Des 2026): bukti transfer & booking dari chat WA
-- ditempel ke booking web (client_bookings) yang sudah ada, bukan jadi kartu kedua.
-- Aturan uang (Rama): satu bukti hanya bisa dihitung sekali. Bukti WA yang ditempel diputuskan HANYA
-- lewat "Terima DP" di kartu web; draft WA-nya dikunci (status dibatalkan + portal_submission_id).

ALTER TABLE payment_submissions
	ADD COLUMN IF NOT EXISTS payment_draft_id uuid UNIQUE REFERENCES payment_drafts(id);
ALTER TABLE payment_drafts
	ADD COLUMN IF NOT EXISTS portal_submission_id uuid REFERENCES payment_submissions(id);
ALTER TABLE booking_inbox
	ADD COLUMN IF NOT EXISTS client_booking_id uuid REFERENCES client_bookings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS booking_inbox_client_booking_idx
	ON booking_inbox (client_booking_id) WHERE client_booking_id IS NOT NULL;

-- Atomik: kunci draft + booking, cek ulang syarat, buat pengajuan DP web, kunci draft, tahan slot.
-- Syarat yang butuh data luar (nomor cocok, DP minimal, slot, rekening) dicek di TS sebelum ini.
CREATE OR REPLACE FUNCTION tempel_draft_ke_web(
	p_draft_id uuid,
	p_booking_id uuid,
	p_bank_account_id uuid,
	p_amount bigint
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
	d payment_drafts%ROWTYPE;
	b client_bookings%ROWTYPE;
	sid uuid;
BEGIN
	SELECT * INTO d FROM payment_drafts WHERE id = p_draft_id FOR UPDATE;
	IF NOT FOUND THEN
		RETURN jsonb_build_object('ok', false, 'alasan', 'bukti tidak ditemukan');
	END IF;
	-- Kiriman ulang pesan yang sama: sudah ditempel → idempoten.
	IF d.portal_submission_id IS NOT NULL THEN
		RETURN jsonb_build_object('ok', true, 'submission_id', d.portal_submission_id);
	END IF;
	IF d.status <> 'menunggu' THEN
		RETURN jsonb_build_object('ok', false, 'alasan',
			format('bukti ini sudah diproses lewat jalur WA (status %s)', d.status));
	END IF;

	SELECT * INTO b FROM client_bookings WHERE id = p_booking_id FOR UPDATE;
	IF NOT FOUND OR b.is_demo OR b.event_id IS NOT NULL OR b.status <> 'draft' THEN
		RETURN jsonb_build_object('ok', false, 'alasan', 'booking web tidak lagi berstatus draf belum DP');
	END IF;
	IF EXISTS (
		SELECT 1 FROM payment_submissions WHERE booking_id = b.id AND status = 'menunggu'
	) THEN
		RETURN jsonb_build_object('ok', false, 'alasan', 'booking web sudah punya bukti lain yang menunggu dicek');
	END IF;

	INSERT INTO payment_submissions
		(booking_id, kind, method, amount, bank_account_id, proof_path, payment_draft_id)
	VALUES
		(b.id, 'dp', 'transfer', p_amount, p_bank_account_id, d.bukti_file_id, d.id)
	RETURNING id INTO sid;

	UPDATE payment_drafts
	SET status = 'dibatalkan',
		portal_submission_id = sid,
		catatan_posting = format(
			'Ditempel ke booking web %s — diputuskan lewat Terima DP di kartu web.', b.public_code)
	WHERE id = d.id;

	UPDATE client_bookings SET status = 'menunggu_konfirmasi' WHERE id = b.id;

	RETURN jsonb_build_object('ok', true, 'submission_id', sid);
END;
$$;

REVOKE ALL ON FUNCTION tempel_draft_ke_web(uuid, uuid, uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION tempel_draft_ke_web(uuid, uuid, uuid, bigint) TO service_role;
