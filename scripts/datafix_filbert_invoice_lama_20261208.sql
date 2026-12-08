-- Datafix 8 Des 2026 — Filbert & Yuli (PRJ-20261212-6177) disamakan dengan invoice lama
-- TP-INV-11-10042026 (dikirim 10 Apr 2026, sebelum Tetra Ops):
--   Paket 3 jam 2.500.000 + 100 Photomagnet 700.000 + Charge Transport 150.000 = 3.350.000,
--   DP 1.675.000 (= 50%) → sisa 1.675.000.
-- Waktu input ke sistem dicatat 2× Photomagnet 50 @650rb − diskon 600rb dan transport hilang
-- (tidak ada add-on transport di katalog) → total 3.200.000, sisa 1.525.000 (kurang 150rb).
-- Undo: event_addons kembali ke Photomagnet ×2 @650.000, discount_amount 600000,
--       addons_total 1300000, grand_total 3200000, lalu recalculate_event_payment_status.
DO $$
DECLARE
	ev uuid := 'a06a9209-b74e-414d-b400-2f3762fcc7d0';
	pm100 uuid := '32c4e293-4ad5-42f2-bb19-f23d00c989ed'; -- Photomagnet 100 cetak
	tr uuid;
BEGIN
	-- Add-on internal (tidak tampil di portal). Harga master 0 = selalu diisi admin per acara;
	-- harga kesepakatan disimpan di event_addons.unit_price.
	SELECT id INTO tr FROM addons WHERE name = 'Charge Transport' AND deleted_at IS NULL;
	IF tr IS NULL THEN
		INSERT INTO addons (name, unit, price, category, requires_extra_crew, is_active, is_public, hpp)
		VALUES ('Charge Transport', '', 0, 'experience', false, true, false, 0)
		RETURNING id INTO tr;
	END IF;

	DELETE FROM event_addons WHERE event_id = ev;
	INSERT INTO event_addons (event_id, addon_id, quantity, unit_price, total_price) VALUES
		(ev, pm100, 1, 700000, 700000),
		(ev, tr, 1, 150000, 150000);

	UPDATE events SET
		addons_total = 850000,
		discount_amount = 0,
		grand_total = 3350000,
		crew_notes = 'Photomagnet 100 pcs. Backdrop disediakan klien (by decor).',
		updated_at = now()
	WHERE id = ev;

	PERFORM recalculate_event_payment_status(ev);

	-- Invoice ikut event (bentuk sama dengan itemsFromEvent); tanggal terbit = hari revisi,
	-- sama seperti syncDocNumbersFromEvent.
	UPDATE documents SET
		items = jsonb_build_array(
			jsonb_build_object('name', 'Polaroid Unlimited 3 Jam', 'includes', jsonb_build_array('Durasi 3 jam · Format Polaroid'), 'qty', 1, 'unit_price', 2500000),
			jsonb_build_object('name', 'Photomagnet 100 cetak', 'includes', jsonb_build_array('100 cetak'), 'qty', 1, 'unit_price', 700000),
			jsonb_build_object('name', 'Charge Transport', 'includes', '[]'::jsonb, 'qty', 1, 'unit_price', 150000)
		),
		discount = 0,
		event_info = event_info || jsonb_build_object('time', '17:00–20:00'),
		issued_at = (now() AT TIME ZONE 'Asia/Jakarta')::date,
		updated_at = now()
	WHERE id = '5e4cedf8-8529-44e6-b66f-5b28faa8c511';

	IF (SELECT remaining_balance FROM events WHERE id = ev) <> 1675000 THEN
		RAISE EXCEPTION 'sisa tagihan bukan 1.675.000 — dibatalkan';
	END IF;
END $$;
