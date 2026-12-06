-- ============================================================================
-- 20261206_titipan_sewa_mobil.sql — saldo titipan di pemilik mobil sewa.
--
-- Kasus 5 Des 2026: Mobil Singgih mogok pulang event Shella & Alfian, Tetra
-- menalangi servis Rp1.095.000 (BCA). Singgih menggantinya lewat sewa: tiap
-- sewa mobilnya tidak dibayar tunai, tapi memotong talangan itu. Owner:
-- 4x sewa (termasuk event 5 Des), sisa Rp95.000 dianggap lunas di sewa
-- terakhir.
--
-- Bentuknya meniru kartu e-toll (saldo diisi sekali, berkurang tiap dipakai),
-- tapi SENGAJA bukan baris bank_accounts: 27 pembaca bank_accounts (termasuk
-- pilihan rekening bayar klien & invoice) akan ikut menampilkannya. Saldo
-- menempel ke mobilnya:
--   transport_vehicles.saldo_coa  → akun aset 1-330 Titipan Sewa Mobil
--   events.transport_paid_by      → 'acct:<transport_vehicles.id>'
-- settle_event yang sudah ada mengkredit akun itu lewat paid_from_account_coa
-- (biaya sewa tetap masuk OpEx event), lengkap dengan penjaga saldonya.
--
-- Aditif + satu datafix bertanda (idempotent).
-- ============================================================================

INSERT INTO chart_of_accounts (code, name, account_type, parent_code, is_active, description)
VALUES ('1-330', 'Titipan Sewa Mobil', 'asset', '1-000', true,
	'Uang Tetra yang dititip di pemilik mobil sewa (mis. talangan servis). Berkurang tiap sewa mobil itu di-settle; sisa yang tak cukup untuk satu sewa lagi dianggap lunas (Dr 5-212).')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE transport_vehicles ADD COLUMN IF NOT EXISTS saldo_coa TEXT;
COMMENT ON COLUMN transport_vehicles.saldo_coa IS
	'Akun saldo titipan di pemilik mobil ini (1-330). Isi = sewa mobil ini bisa dibayar dengan memotong saldo (events.transport_paid_by = acct:<id mobil>).';

UPDATE transport_vehicles SET saldo_coa = '1-330'
WHERE id = '329ca399-46b2-4743-b59a-0095601699d1' AND saldo_coa IS NULL; -- Mobil Singgih

-- ---------------------------------------------------------------------------
-- paid_from_account_coa — 'acct:<uuid>' boleh menunjuk mobil bertitipan.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.paid_from_account_coa(p_val text)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
	v_id  UUID;
	v_coa TEXT;
BEGIN
	IF p_val IS NULL OR LEFT(p_val, 5) <> 'acct:' THEN
		RETURN NULL;
	END IF;
	BEGIN
		v_id := SUBSTRING(p_val FROM 6)::UUID;
	EXCEPTION WHEN others THEN
		RETURN NULL;
	END;
	SELECT coa_code INTO v_coa FROM bank_accounts WHERE id = v_id AND is_active;
	IF v_coa IS NULL THEN
		SELECT saldo_coa INTO v_coa FROM transport_vehicles
		WHERE id = v_id AND is_active AND saldo_coa IS NOT NULL;
	END IF;
	RETURN v_coa;
END;
$function$;

-- ---------------------------------------------------------------------------
-- lunaskan_sisa_titipan — dipanggil setelah settle. Kalau event ini memotong
-- titipan dan sisanya tinggal > 0 tapi < harga sewanya (tak cukup untuk satu
-- sewa lagi) dan tidak ada sewa lain yang masih menunggu titipan ini, sisa
-- itu dianggap lunas: Dr 5-212 Beban Sewa Mobil / Cr titipan.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lunaskan_sisa_titipan(p_event_id uuid, p_actor_id uuid)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
	v_ev      RECORD;
	v_veh     RECORD;
	v_id      UUID;
	v_balance BIGINT;
	v_date    DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
	v_entry   UUID;
BEGIN
	PERFORM require_owner_level_rpc('lunaskan_sisa_titipan');

	SELECT id, status, transport_paid_by, transport_rental_cost, client_name
	INTO v_ev FROM events WHERE id = p_event_id;
	IF NOT FOUND OR v_ev.status <> 'completed'
		OR COALESCE(v_ev.transport_paid_by, '') NOT LIKE 'acct:%' THEN
		RETURN 0;
	END IF;
	BEGIN
		v_id := SUBSTRING(v_ev.transport_paid_by FROM 6)::UUID;
	EXCEPTION WHEN others THEN
		RETURN 0;
	END;
	SELECT id, name, saldo_coa INTO v_veh FROM transport_vehicles
	WHERE id = v_id AND saldo_coa IS NOT NULL;
	IF NOT FOUND THEN RETURN 0; END IF;

	-- Sudah pernah dilunaskan dari event ini (mis. settle ulang setelah reopen).
	IF EXISTS (
		SELECT 1 FROM journal_entries
		WHERE source_type = 'titipan_sewa_lunas' AND source_id = p_event_id
		  AND NOT is_reversed
	) THEN RETURN 0; END IF;

	-- Masih ada sewa lain yang direncanakan memotong titipan ini.
	IF EXISTS (
		SELECT 1 FROM events
		WHERE transport_paid_by = v_ev.transport_paid_by AND id <> p_event_id
		  AND deleted_at IS NULL AND status NOT IN ('completed', 'cancelled')
	) THEN RETURN 0; END IF;

	SELECT COALESCE(SUM(debit_amount - credit_amount), 0) INTO v_balance
	FROM journal_lines WHERE account_code = v_veh.saldo_coa;
	IF v_balance <= 0 OR v_balance >= COALESCE(v_ev.transport_rental_cost, 0) THEN
		RETURN 0;
	END IF;

	INSERT INTO journal_entries (
		ref_id, entry_date, entry_type, description,
		source_type, source_id, total_amount, created_by
	) VALUES (
		generate_journal_reference(v_date), v_date, 'expense',
		'Sisa titipan ' || v_veh.name || ' dianggap lunas (sewa terakhir: ' ||
			COALESCE(v_ev.client_name, 'event') || ')',
		'titipan_sewa_lunas', p_event_id, v_balance, p_actor_id
	) RETURNING id INTO v_entry;

	INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
	VALUES
		(v_entry, '5-212', v_balance, 0, 'Sisa titipan ' || v_veh.name || ' dianggap lunas', 0),
		(v_entry, v_veh.saldo_coa, 0, v_balance, 'Titipan ' || v_veh.name || ' habis', 1);

	RETURN v_balance;
END;
$function$;

REVOKE ALL ON FUNCTION public.lunaskan_sisa_titipan(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lunaskan_sisa_titipan(uuid, uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Datafix 5 Des 2026 — talangan servis Mobil Singgih + event 5 Des memotong
-- titipan (owner 6 Des). Idempotent lewat source_type 'titipan_sewa'.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
	v_entry UUID;
	v_payer TEXT := 'acct:329ca399-46b2-4743-b59a-0095601699d1';
	v_event UUID := '2d89a267-f070-4670-a16a-f48483f29fd8';
BEGIN
	IF NOT EXISTS (SELECT 1 FROM journal_entries WHERE source_type = 'titipan_sewa') THEN
		INSERT INTO journal_entries (
			ref_id, entry_date, entry_type, description,
			source_type, total_amount, created_by, proof_url
		) VALUES (
			generate_journal_reference('2026-12-05'), '2026-12-05', 'transfer',
			'Talangan servis Mobil Singgih (mogok pulang event Shella & Alfian) — diganti lewat potong sewa',
			'titipan_sewa', 1095000, '19b5b17b-2da4-48b5-9c83-2343010c9f74',
			'https://team.tetraphoto.com/api/berkas/owner/arsip-nota/2026-12/a7c1e2d0-2026-12-05%20-%20Talangan%20servis%20Mobil%20Singgih%20-%20Rp1.095.000.jpeg'
		) RETURNING id INTO v_entry;

		INSERT INTO journal_lines (entry_id, account_code, debit_amount, credit_amount, description, line_order)
		VALUES
			(v_entry, '1-330', 1095000, 0, 'Titipan di Mobil Singgih (servis: part 895rb + jasa 200rb)', 0),
			(v_entry, '1-110', 0, 1095000, 'Transfer ke bengkel (Guntur Widyaprasetya)', 1);
	END IF;

	-- Event 5 Des: sewa 250rb dipotong dari titipan, bukan hutang ke Adit.
	UPDATE events SET transport_paid_by = v_payer, transport_reimburse_account = NULL
	WHERE id = v_event AND status <> 'completed'
	  AND transport_paid_by IS DISTINCT FROM v_payer;

	UPDATE crew_rekap
	SET expense_paid_by = COALESCE(expense_paid_by, '{}'::jsonb) || jsonb_build_object('transport', v_payer)
	WHERE event_id = v_event AND status <> 'settled';

	DELETE FROM event_settle_queue
	WHERE event_id = v_event AND kind = 'expense' AND rekap_key = 'transport'
	  AND posted_at IS NULL;
END $$;
