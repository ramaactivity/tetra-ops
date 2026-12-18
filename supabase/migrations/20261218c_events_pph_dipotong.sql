-- DR-115: PPh dipotong klien.
-- Klien korporat memotong PPh 23 dari pembayaran dan menyetorkannya ke kantor
-- pajak atas nama Tetra. Bagian itu tidak pernah masuk kas, tapi tagihannya
-- dianggap lunas.
--   • events.pph_dipotong / pph_dipotong_date — dicatat owner di halaman
--     Pembayaran event (0 = tidak ada).
--   • recalculate_event_payment_status: total_paid = pembayaran + PPh, jadi
--     sisa tagihan & status lunas ikut benar di semua tempat yang membaca
--     total_paid / remaining_balance.
--   • settle_event_impl: revenue_net = grand_total − PPh (kontra-pendapatan).
--     Jurnal kas tidak berubah: 4-100 memang hanya menerima uang yang masuk.
-- Definisi fungsi di bawah = pg_get_functiondef produksi 18 Des 2026 + satu
-- perubahan masing-masing (ditandai DR-115).

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS pph_dipotong bigint NOT NULL DEFAULT 0
    CHECK (pph_dipotong >= 0),
  ADD COLUMN IF NOT EXISTS pph_dipotong_date date;

COMMENT ON COLUMN public.events.pph_dipotong IS
  'PPh yang dipotong klien dan disetor ke kantor pajak atas nama Tetra (DR-115). Dihitung terbayar; dikurangkan dari revenue_net saat settle.';

CREATE OR REPLACE FUNCTION public.recalculate_event_payment_status(p_event_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET "TimeZone" TO 'Asia/Jakarta'
AS $function$
DECLARE
  v_grand_total BIGINT;
  v_billable BIGINT;
  v_total_paid BIGINT;
  v_event_date DATE;
  v_due_date DATE;
  v_new_status payment_status;
BEGIN
  -- Tagihan efektif: potongan langsung vendor dipotong di muka dari payment
  -- flow, jadi kas yang ditunggu memang cuma sisanya ("Tetra terima").
  SELECT
    grand_total,
    grand_total - CASE
      WHEN vendor_commission_mode = 'upfront_cut'
      THEN COALESCE(vendor_commission_amount, 0)
      ELSE 0
    END,
    event_date, due_date
    INTO v_grand_total, v_billable, v_event_date, v_due_date
  FROM events WHERE id = p_event_id;

  v_billable := GREATEST(0, COALESCE(v_billable, 0));

  -- PPh dipotong klien (DR-115) ikut dihitung terbayar: klien menyetorkannya
  -- ke kantor pajak atas nama Tetra, jadi bagian tagihan itu sudah lunas.
  SELECT COALESCE(SUM(amount), 0)
       + COALESCE((SELECT pph_dipotong FROM events WHERE id = p_event_id), 0)
    INTO v_total_paid
  FROM payments
  WHERE event_id = p_event_id AND is_reversed = false;

  IF v_total_paid = 0 AND v_billable > 0 THEN
    IF v_due_date IS NOT NULL AND v_due_date < CURRENT_DATE THEN
      v_new_status := 'overdue';
    ELSE
      v_new_status := 'unpaid';
    END IF;
  ELSIF v_total_paid >= v_billable THEN
    v_new_status := 'paid';
  ELSE
    IF v_due_date IS NOT NULL AND v_due_date < CURRENT_DATE THEN
      v_new_status := 'overdue';
    ELSE
      v_new_status := 'partial';
    END IF;
  END IF;

  UPDATE events
  SET total_paid = v_total_paid,
      remaining_balance = v_billable - v_total_paid,
      payment_status = v_new_status
  WHERE id = p_event_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_event_impl(p_event_id uuid, p_owner_user_id uuid, p_overrides jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_event           RECORD;
  v_old_settlement  RECORD;
  v_recap           RECORD;
  v_settlement_id   UUID;
  v_batch_id        UUID;
  v_journal_id      UUID;

  v_hpp             JSONB;
  v_opex            JSONB;
  v_hpp_auto        JSONB;
  v_opex_auto       JSONB;
  v_guard           RECORD;
  v_guard_balance   BIGINT;
  v_was_override    BOOLEAN := false;

  v_revenue_gross   BIGINT;
  v_discount        BIGINT;
  v_revenue_net     BIGINT;
  v_hpp_total       BIGINT;
  v_opex_total      BIGINT;
  v_total_biaya     BIGINT;
  v_net_profit      BIGINT;
  v_margin          NUMERIC(5,2);
  v_is_loss         BOOLEAN;

  v_addon_total     BIGINT;

  v_stock_check     JSONB;
  v_actor_role      TEXT;
  v_owner_pool_pp   BIGINT;
  v_owner_count     INTEGER;
  v_owner_pool_tot  BIGINT;
  v_owner_id        UUID;
  v_owner_share     NUMERIC;
  v_dist_mode       TEXT;
  v_share_total     NUMERIC;

  v_fund            RECORD;
  v_alloc           BIGINT;
  v_sink_total      BIGINT := 0;
  v_sink_eq         BIGINT := 0;
  v_sink_mt         BIGINT := 0;
  v_sink_cr         BIGINT := 0;
  v_sink_em         BIGINT := 0;
  v_operating_cash  BIGINT;
  -- Aturan pembagian 29 Sep 2026 (lihat src/lib/finance/profit-allocation.ts).
  v_extra_net       BIGINT := 0;
  v_available       BIGINT;
  v_room            BIGINT;
  v_alloc_map       JSONB := '{}'::jsonb;
  -- Tunggakan bagi hasil (subsidi silang antar event, 29 Sep 2026).
  v_arrears_created BIGINT := 0;
  v_arrears_paid    BIGINT := 0;
  v_arrears_left    BIGINT;
  v_arr             RECORD;
  v_pay             BIGINT;
  v_arr_share       NUMERIC;
  v_arr_valid       BOOLEAN;
BEGIN
  -- 1. Validate actor & event
  SELECT role INTO v_actor_role FROM users WHERE id = p_owner_user_id;
  IF v_actor_role NOT IN ('owner', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: actor % is not owner/super_admin (role=%)', p_owner_user_id, v_actor_role
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_event FROM events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found: %', p_event_id USING ERRCODE = 'P0002';
  END IF;
  IF v_event.status NOT IN ('in_progress', 'awaiting_settlement') THEN
    RAISE EXCEPTION 'Event status must be in_progress or awaiting_settlement (got %)', v_event.status
      USING ERRCODE = '42P01';
  END IF;
  IF EXISTS (SELECT 1 FROM event_settlements
             WHERE event_id = p_event_id AND is_reopened = false) THEN
    RAISE EXCEPTION 'Event % already settled', p_event_id USING ERRCODE = '23505';
  END IF;
  -- Settlement lama yang sudah di-reopen (efeknya sudah dibalik oleh
  -- reopen_settlement) diarsipkan ke audit_log lalu dilepas, supaya
  -- UNIQUE(event_id) bisa diisi settlement baru. Turunannya tetap ada
  -- (net nol, masih tertaut lewat source_event_id).
  SELECT * INTO v_old_settlement FROM event_settlements
   WHERE event_id = p_event_id AND is_reopened = true;
  IF FOUND THEN
    INSERT INTO audit_log (entity_type, entity_id, action, changes, actor_id)
    VALUES ('event_settlement', v_old_settlement.id, 'archive_reopened',
            jsonb_build_object('before', to_jsonb(v_old_settlement)), p_owner_user_id);
    UPDATE sinking_fund_movements SET source_settlement_id = NULL
     WHERE source_settlement_id = v_old_settlement.id;
    UPDATE owner_earnings SET source_settlement_id = NULL
     WHERE source_settlement_id = v_old_settlement.id;
    UPDATE owner_pool_arrears SET source_settlement_id = NULL
     WHERE source_settlement_id = v_old_settlement.id;
    UPDATE owner_pool_arrears_payments SET paid_by_settlement_id = NULL
     WHERE paid_by_settlement_id = v_old_settlement.id;
    DELETE FROM event_settlements WHERE id = v_old_settlement.id;
  END IF;

  -- 2. Validate recap exists & approved
  SELECT * INTO v_recap FROM crew_rekap WHERE event_id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rekap belum di-submit untuk event %', p_event_id USING ERRCODE = 'P0002';
  END IF;
  IF v_recap.status NOT IN ('reviewed', 'settled') AND v_recap.is_approved IS NOT TRUE THEN
    RAISE EXCEPTION 'Rekap belum di-review/approve. Status saat ini: %', v_recap.status USING ERRCODE = '42P01';
  END IF;

  -- 2b. Single-engine invariant: stok WAJIB sudah di-commit saat approval.
  IF v_recap.stock_committed_at IS NULL THEN
    RAISE EXCEPTION 'Rekap belum commit stok. Approve ulang rekap dulu sebelum settle (single engine).'
      USING ERRCODE = '42P01';
  END IF;

  -- 3. Stock sufficiency CHECK — warning only, NOT blocking
  v_stock_check := _validate_recap_stock_sufficient(v_recap.id);
  IF NOT (v_stock_check->>'sufficient')::BOOLEAN THEN
    INSERT INTO audit_log (entity_type, entity_id, action, changes, actor_id)
    VALUES (
      'event_settlement',
      NULL,
      'stock_warning',
      jsonb_build_object(
        'event_id', p_event_id,
        'recap_id', v_recap.id,
        'shortages', v_stock_check->'shortages',
        'note', 'Stock akan minus setelah deduction. Restock untuk recover balance.'
      ),
      p_owner_user_id
    );
  END IF;

  -- 4. HPP & OpEx. HPP dari snapshot kanonik (di-tulis saat approval). Fallback
  --    ke calculate_recap_hpp cuma buat rekap lama tanpa snapshot (transisi).
  v_hpp_auto  := COALESCE(v_recap.hpp_snapshot, calculate_recap_hpp(v_recap.id));
  v_opex_auto := calculate_recap_opex(v_recap.id);

  IF p_overrides IS NOT NULL AND p_overrides ? 'hpp' THEN
    v_hpp := p_overrides->'hpp';
    v_was_override := true;
  ELSE
    v_hpp := v_hpp_auto;
  END IF;

  IF p_overrides IS NOT NULL AND p_overrides ? 'opex' THEN
    v_opex := p_overrides->'opex';
  ELSE
    v_opex := jsonb_build_object(
      'fee_lead',            COALESCE((v_opex_auto->>'fee_lead')::BIGINT, 0),
      'fee_asisten',         COALESCE((v_opex_auto->>'fee_asisten')::BIGINT, 0),
      'fee_crew_c',          COALESCE((v_opex_auto->>'fee_crew_c')::BIGINT, 0),
      'fee_extra',           COALESCE((v_opex_auto->>'fee_extra')::BIGINT, 0)
                              + COALESCE((v_opex_auto->>'reimbursement')::BIGINT, 0),
      'transport_bbm',       COALESCE((v_opex_auto->>'transport')::BIGINT, 0)
                              + COALESCE((v_opex_auto->>'bensin')::BIGINT, 0)
                              + COALESCE((v_opex_auto->>'toll')::BIGINT, 0)
                              + COALESCE((v_opex_auto->>'parking')::BIGINT, 0),
      'sewa_alat',           0,
      'perawatan',           0,
      'konsumsi',            COALESCE((v_opex_auto->>'konsumsi')::BIGINT, 0)
                              + COALESCE((v_opex_auto->>'misc')::BIGINT, 0),
      -- Peta {kode COA: nominal} biaya lapangan yang dibayar dari saldo
      -- perusahaan. Hanya ikut di jalur otomatis: kalau owner meng-override
      -- angka OpEx manual, pembayarnya kembali dianggap talangan crew supaya
      -- jurnal tidak pernah lebih besar dari bebannya.
      'account_paid',        COALESCE(v_opex_auto->'account_paid', '{}'::jsonb),
      -- Bagian lain-lain yang punya akun sendiri (bukan Konsumsi) — dipecah
      -- _create_settlement_journal dari baris Konsumsi.
      'misc_coa',            COALESCE(v_opex_auto->'misc_coa', '{}'::jsonb),
      -- FIX: komisi dari kolom event (sebelumnya hardcoded 0 → laba lebih-saji).
      'komisi_vendor',       COALESCE(v_event.vendor_commission_amount, 0),
      'komisi_relasi',       COALESCE(v_event.referrer_commission, 0),
      'komisi_sales_direct', COALESCE(v_event.direct_sales_commission, 0),
      'platform_fee',        0,
      'diskon_tambahan',     0
    );
  END IF;

  -- 4b. Penjaga saldo rekening pembayar. Dicek SEBELUM apa pun ditulis supaya
  --     owner dapat pesan yang jelas, bukan jurnal minus yang baru ketahuan
  --     berminggu-minggu kemudian.
  FOR v_guard IN
    SELECT e.key AS coa, e.value::TEXT::BIGINT AS amount
    FROM jsonb_each(COALESCE(v_opex->'account_paid', '{}'::jsonb)) e
  LOOP
    IF v_guard.amount > 0 THEN
      SELECT COALESCE(SUM(debit_amount - credit_amount), 0) INTO v_guard_balance
      FROM journal_lines WHERE account_code = v_guard.coa;
      IF v_guard_balance < v_guard.amount THEN
        RAISE EXCEPTION 'Saldo % menurut catatan cuma %, sedangkan pemakaiannya %. Kalau kartunya sebenarnya masih terisi, pakai Cocokkan saldo dulu — mungkin ada topup yang belum dicatat.',
          COALESCE((SELECT name FROM chart_of_accounts WHERE code = v_guard.coa), v_guard.coa),
          v_guard_balance, v_guard.amount
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END LOOP;

  -- 5. Revenue from grand_total
  v_addon_total := COALESCE(v_event.addons_total, 0)::BIGINT;

  IF p_overrides IS NOT NULL AND p_overrides ? 'revenue_gross' THEN
    v_revenue_gross := (p_overrides->>'revenue_gross')::BIGINT;
  ELSE
    v_revenue_gross :=
      COALESCE(v_event.custom_package_price, v_event.base_price, 0)::BIGINT
      + v_addon_total;
  END IF;

  IF p_overrides IS NOT NULL AND p_overrides ? 'discount_total' THEN
    v_discount := (p_overrides->>'discount_total')::BIGINT;
  ELSE
    v_discount := COALESCE(v_event.discount_amount, 0)::BIGINT;
  END IF;

  -- PPh yang dipotong klien (DR-115) tidak pernah masuk kas — pendapatan
  -- event = yang benar-benar diterima, sama dengan kas di 4-100.
  v_revenue_net := COALESCE(
    NULLIF(v_event.grand_total, 0)::BIGINT,
    v_revenue_gross - v_discount
  ) - COALESCE(v_event.pph_dipotong, 0)::BIGINT;

  -- 6. Compute totals
  v_hpp_total :=
      COALESCE((v_hpp->>'mediaset')::BIGINT, 0)
    + COALESCE((v_hpp->>'sleeve')::BIGINT, 0)
    + COALESCE((v_hpp->>'flashdisk')::BIGINT, 0)
    + COALESCE((v_hpp->>'pouch')::BIGINT, 0)
    + COALESCE((v_hpp->>'photomagnet')::BIGINT, 0)
    + COALESCE((v_hpp->>'keychain')::BIGINT, 0)
    + COALESCE((v_hpp->>'bonus')::BIGINT, 0)
    + COALESCE((v_hpp->>'other')::BIGINT, 0);

  v_opex_total :=
      COALESCE((v_opex->>'fee_lead')::BIGINT, 0)
    + COALESCE((v_opex->>'fee_asisten')::BIGINT, 0)
    + COALESCE((v_opex->>'fee_crew_c')::BIGINT, 0)
    + COALESCE((v_opex->>'fee_extra')::BIGINT, 0)
    + COALESCE((v_opex->>'transport_bbm')::BIGINT, 0)
    + COALESCE((v_opex->>'sewa_alat')::BIGINT, 0)
    + COALESCE((v_opex->>'perawatan')::BIGINT, 0)
    + COALESCE((v_opex->>'konsumsi')::BIGINT, 0)
    + COALESCE((v_opex->>'komisi_vendor')::BIGINT, 0)
    + COALESCE((v_opex->>'komisi_relasi')::BIGINT, 0)
    + COALESCE((v_opex->>'komisi_sales_direct')::BIGINT, 0)
    + COALESCE((v_opex->>'platform_fee')::BIGINT, 0)
    + COALESCE((v_opex->>'diskon_tambahan')::BIGINT, 0);

  v_total_biaya := v_hpp_total + v_opex_total;
  v_net_profit  := v_revenue_net - v_total_biaya;
  v_is_loss     := v_net_profit <= 0;
  v_margin := CASE WHEN v_revenue_net > 0
    THEN ROUND((v_net_profit::NUMERIC / v_revenue_net::NUMERIC) * 100, 2)
    ELSE 0 END;

  -- 7. Dasar pembagian = untung settle − pengeluaran lain + pemasukan lain
  --    (jurnal manual tertaut event + antrean kartu yang belum diposting),
  --    maksimal sebesar untung settle supaya jurnal settle tetap seimbang.
  -- Pemasukan manual = entry_type 'revenue' (enum tidak punya 'income');
  -- reversal/adjustment bukan pemasukan maupun pengeluaran lain.
  SELECT COALESCE(SUM(CASE
           WHEN entry_type::text = 'expense' THEN total_amount
           WHEN entry_type::text = 'revenue' THEN -total_amount
           ELSE 0 END), 0)
  INTO v_extra_net
  FROM journal_entries
  WHERE source_event_id = p_event_id
    AND source_type = 'manual'
    AND is_reversed = false;
  v_extra_net := v_extra_net + COALESCE((
    SELECT SUM(CASE WHEN direction = 'keluar' THEN amount ELSE -amount END)
    FROM event_settle_queue
    WHERE event_id = p_event_id AND kind = 'expense' AND posted_at IS NULL
  ), 0);
  v_available := LEAST(v_net_profit, v_net_profit - v_extra_net);

  -- 8. Target bagi hasil owner
  SELECT COALESCE(value::TEXT::BIGINT, 50000)
  INTO v_owner_pool_pp
  FROM system_config WHERE key = 'settlement.owner_pool_per_person';
  IF v_owner_pool_pp IS NULL THEN v_owner_pool_pp := 50000; END IF;

  SELECT COALESCE(value::TEXT, 'equal')
  INTO v_dist_mode
  FROM system_config WHERE key = 'settlement.owner_pool_distribution_mode';
  v_dist_mode := COALESCE(v_dist_mode, 'equal');

  SELECT COUNT(*) INTO v_owner_count FROM users WHERE role = 'owner' AND is_active = true;
  v_owner_pool_tot := v_owner_count * v_owner_pool_pp;
  -- Bagi hasil owner dimatikan untuk acara ini (mis. compliment): tidak ada
  -- bagi hasil, tidak jadi tunggakan.
  IF NOT COALESCE(v_event.owner_pool_enabled, true) THEN
    v_owner_pool_tot := 0;
  END IF;

  -- 8b. Pembagian bertingkat (Rama 29 Sep 2026):
  --   untung < bagi hasil (atau rugi) → bagi hasil & dana cadangan 0;
  --   selain itu bagi hasil penuh, dana cadangan diisi dari sisa sesuai
  --   display_order (dikurangi seperlunya). % dari untung setelah pengeluaran lain.
  IF v_available <= 0 OR v_available < v_owner_pool_tot THEN
    -- Tidak dibagikan sekarang → jadi tunggakan, dilunasi event berikutnya.
    v_arrears_created := v_owner_pool_tot;
    v_owner_pool_tot := 0;
  ELSE
    v_room := v_available - v_owner_pool_tot;
    FOR v_fund IN SELECT * FROM sinking_funds WHERE is_active = true ORDER BY display_order LOOP
      IF v_fund.allocation_type = 'percentage' THEN
        v_alloc := FLOOR(v_available * v_fund.allocation_value / 100)::BIGINT;
      ELSE
        v_alloc := v_fund.allocation_value::BIGINT;
      END IF;
      v_alloc := GREATEST(0, LEAST(v_alloc, v_room));
      IF v_alloc > 0 THEN
        v_room := v_room - v_alloc;
        v_sink_total := v_sink_total + v_alloc;
        v_alloc_map := v_alloc_map || jsonb_build_object(v_fund.id::text, v_alloc);
        CASE v_fund.code
          WHEN 'equipment'     THEN v_sink_eq := v_alloc;
          WHEN 'maintenance'   THEN v_sink_mt := v_alloc;
          WHEN 'crew_reserve'  THEN v_sink_cr := v_alloc;
          WHEN 'emergency'     THEN v_sink_em := v_alloc;
          ELSE NULL;
        END CASE;
      END IF;
    END LOOP;
    -- 8c. Sisa kas melunasi tunggakan bagi hasil event sebelumnya (tertua dulu).
    SELECT COALESCE(SUM(remaining), 0) INTO v_arrears_paid
    FROM owner_pool_arrears
    WHERE voided_at IS NULL AND remaining > 0 AND source_event_id <> p_event_id;
    v_arrears_paid := GREATEST(0, LEAST(v_arrears_paid, v_room));
  END IF;

  -- 9. Operating cash (pelunasan tunggakan ikut keluar sebagai bagi hasil)
  v_operating_cash := GREATEST(v_net_profit - v_sink_total - v_owner_pool_tot - v_arrears_paid, 0);

  -- 10. INSERT event_settlements
  INSERT INTO event_settlements (
    event_id, revenue_gross, discount_total, revenue_net,
    hpp_mediaset, hpp_sleeve, hpp_flashdisk, hpp_pouch,
    hpp_photomagnet, hpp_keychain, hpp_bonus, hpp_other, hpp_total,
    fee_lead, fee_asisten, fee_crew_c, fee_extra,
    transport_bbm, sewa_alat, perawatan, konsumsi,
    komisi_vendor, komisi_relasi, komisi_sales_direct,
    platform_fee, diskon_tambahan, opex_total,
    total_biaya, net_profit, margin_percentage, is_loss,
    sinking_equipment, sinking_maintenance, sinking_crew_reserve, sinking_emergency, sinking_total,
    owner_pool_total, owner_pool_per_person, operating_cash_kept,
    hpp_auto_snapshot, hpp_was_overridden,
    closed_by
  ) VALUES (
    p_event_id, v_revenue_gross, v_discount, v_revenue_net,
    COALESCE((v_hpp->>'mediaset')::BIGINT, 0),
    COALESCE((v_hpp->>'sleeve')::BIGINT, 0),
    COALESCE((v_hpp->>'flashdisk')::BIGINT, 0),
    COALESCE((v_hpp->>'pouch')::BIGINT, 0),
    COALESCE((v_hpp->>'photomagnet')::BIGINT, 0),
    COALESCE((v_hpp->>'keychain')::BIGINT, 0),
    COALESCE((v_hpp->>'bonus')::BIGINT, 0),
    COALESCE((v_hpp->>'other')::BIGINT, 0),
    v_hpp_total,
    COALESCE((v_opex->>'fee_lead')::BIGINT, 0),
    COALESCE((v_opex->>'fee_asisten')::BIGINT, 0),
    COALESCE((v_opex->>'fee_crew_c')::BIGINT, 0),
    COALESCE((v_opex->>'fee_extra')::BIGINT, 0),
    COALESCE((v_opex->>'transport_bbm')::BIGINT, 0),
    COALESCE((v_opex->>'sewa_alat')::BIGINT, 0),
    COALESCE((v_opex->>'perawatan')::BIGINT, 0),
    COALESCE((v_opex->>'konsumsi')::BIGINT, 0),
    COALESCE((v_opex->>'komisi_vendor')::BIGINT, 0),
    COALESCE((v_opex->>'komisi_relasi')::BIGINT, 0),
    COALESCE((v_opex->>'komisi_sales_direct')::BIGINT, 0),
    COALESCE((v_opex->>'platform_fee')::BIGINT, 0),
    COALESCE((v_opex->>'diskon_tambahan')::BIGINT, 0),
    v_opex_total,
    v_total_biaya, v_net_profit, v_margin, v_is_loss,
    v_sink_eq, v_sink_mt, v_sink_cr, v_sink_em, v_sink_total,
    v_owner_pool_tot, v_owner_pool_pp, v_operating_cash,
    v_hpp_auto, v_was_override,
    p_owner_user_id
  ) RETURNING id INTO v_settlement_id;

  -- 11. Stok SUDAH di-deduct saat rekap approval (source 'rekap_consumption').
  v_batch_id := v_recap.stock_movement_batch_id;

  -- 12. Sinking fund movements — persis jumlah hasil pembagian di 8b.
  IF v_sink_total > 0 THEN
    FOR v_fund IN SELECT * FROM sinking_funds WHERE is_active = true LOOP
      v_alloc := COALESCE((v_alloc_map ->> v_fund.id::text)::BIGINT, 0);
      IF v_alloc > 0 THEN
        INSERT INTO sinking_fund_movements (
          fund_id, movement_type, amount,
          source_type, source_event_id, source_settlement_id,
          description, performed_by
        ) VALUES (
          v_fund.id, 'deposit', v_alloc,
          'settlement', p_event_id, v_settlement_id,
          'Setoran otomatis saat tutup event — ' || COALESCE(NULLIF(TRIM(v_event.client_name), ''), 'tanpa nama klien'), p_owner_user_id
        );
      END IF;
    END LOOP;
  END IF;

  -- 13. Owner pool earnings
  IF v_owner_pool_tot > 0 THEN
    IF v_dist_mode = 'proportional' THEN
      SELECT COALESCE(SUM(share_pct), 0) INTO v_share_total
      FROM users WHERE role = 'owner' AND is_active = true;
      IF ABS(v_share_total - 100) > 0.01 OR EXISTS (
        SELECT 1 FROM users WHERE role = 'owner' AND is_active = true AND share_pct IS NULL
      ) THEN
        v_dist_mode := 'equal';
        INSERT INTO audit_log (entity_type, entity_id, action, changes, actor_id)
        VALUES ('event_settlement', v_settlement_id, 'fallback',
                jsonb_build_object('reason', 'invalid share_pct; fallback to equal distribution'),
                p_owner_user_id);
      END IF;
    END IF;

    FOR v_owner_id, v_owner_share IN
      SELECT id, COALESCE(share_pct, 0) FROM users
      WHERE role = 'owner' AND is_active = true
    LOOP
      INSERT INTO owner_earnings (
        owner_user_id, earning_type, amount,
        source_event_id, source_settlement_id,
        description, performed_by
      ) VALUES (
        v_owner_id, 'profit_share',
        CASE WHEN v_dist_mode = 'proportional'
          THEN FLOOR(v_owner_pool_tot * v_owner_share / 100)::BIGINT
          ELSE v_owner_pool_pp
        END,
        p_event_id, v_settlement_id,
        'Bagi hasil otomatis saat tutup event — ' || COALESCE(NULLIF(TRIM(v_event.client_name), ''), 'tanpa nama klien'), p_owner_user_id
      );
    END LOOP;
  END IF;

  -- 13b. Tunggakan: catat (event kurang) / lunasi (event surplus).
  IF v_arrears_created > 0 THEN
    v_arr_valid := v_dist_mode = 'proportional'
      AND ABS((SELECT COALESCE(SUM(share_pct), 0) FROM users
               WHERE role = 'owner' AND is_active = true) - 100) <= 0.01
      AND NOT EXISTS (SELECT 1 FROM users
                      WHERE role = 'owner' AND is_active = true AND share_pct IS NULL);
    FOR v_owner_id, v_arr_share IN
      SELECT id, COALESCE(share_pct, 0) FROM users WHERE role = 'owner' AND is_active = true
    LOOP
      v_pay := CASE WHEN v_arr_valid
        THEN FLOOR(v_arrears_created * v_arr_share / 100)::BIGINT
        ELSE v_owner_pool_pp END;
      IF v_pay > 0 THEN
        INSERT INTO owner_pool_arrears (
          owner_user_id, source_event_id, source_settlement_id, amount, remaining
        ) VALUES (v_owner_id, p_event_id, v_settlement_id, v_pay, v_pay);
      END IF;
    END LOOP;
  END IF;

  IF v_arrears_paid > 0 THEN
    v_arrears_left := v_arrears_paid;
    FOR v_arr IN
      SELECT a.*, COALESCE(NULLIF(TRIM(e.client_name), ''), 'event lain') AS src_name
      FROM owner_pool_arrears a
      JOIN events e ON e.id = a.source_event_id
      WHERE a.voided_at IS NULL AND a.remaining > 0 AND a.source_event_id <> p_event_id
      ORDER BY a.created_at, a.id
    LOOP
      EXIT WHEN v_arrears_left <= 0;
      v_pay := LEAST(v_arr.remaining, v_arrears_left);
      UPDATE owner_pool_arrears SET remaining = remaining - v_pay,
        cleared_at = CASE WHEN remaining - v_pay = 0 THEN NOW() ELSE NULL END
      WHERE id = v_arr.id;
      INSERT INTO owner_pool_arrears_payments (arrears_id, paid_by_settlement_id, paid_by_event_id, amount)
      VALUES (v_arr.id, v_settlement_id, p_event_id, v_pay);
      INSERT INTO owner_earnings (
        owner_user_id, earning_type, amount, source_event_id, source_settlement_id,
        description, performed_by
      ) VALUES (
        v_arr.owner_user_id, 'profit_share', v_pay, p_event_id, v_settlement_id,
        'Pelunasan bagi hasil tertunda — ' || v_arr.src_name || ' (dari ' ||
          COALESCE(NULLIF(TRIM(v_event.client_name), ''), 'event ini') || ')',
        p_owner_user_id
      );
      v_arrears_left := v_arrears_left - v_pay;
    END LOOP;
  END IF;

  UPDATE event_settlements
  SET arrears_created = v_arrears_created, arrears_paid = v_arrears_paid
  WHERE id = v_settlement_id;

  -- 14. Journal entry
  v_journal_id := _create_settlement_journal(
    v_settlement_id, p_event_id, v_hpp, v_opex,
    v_revenue_net, v_sink_total, v_owner_pool_tot + v_arrears_paid, v_operating_cash,
    p_owner_user_id, v_event.event_date
  );

  UPDATE event_settlements SET journal_entry_id = v_journal_id WHERE id = v_settlement_id;

  -- 15. Lock event + recap
  UPDATE events SET status = 'completed', updated_at = NOW() WHERE id = p_event_id;
  UPDATE crew_rekap
  SET status = 'settled', locked = true, locked_at = NOW(), settled_at = NOW()
  WHERE id = v_recap.id;

  -- 16. Audit log
  INSERT INTO audit_log (entity_type, entity_id, action, changes, actor_id)
  VALUES (
    'event_settlement', v_settlement_id, 'settle',
    jsonb_build_object(
      'after', jsonb_build_object(
        'event_id', p_event_id,
        'revenue_net', v_revenue_net,
        'net_profit', v_net_profit,
        'is_loss', v_is_loss,
        'sink_total', v_sink_total,
        'owner_pool_total', v_owner_pool_tot,
        'allocation_base', v_available,
        'arrears_created', v_arrears_created,
        'arrears_paid', v_arrears_paid,
        'extra_net', v_extra_net,
        'stock_shortage_warning', NOT (v_stock_check->>'sufficient')::BOOLEAN
      )
    ),
    p_owner_user_id
  );

  RETURN jsonb_build_object(
    'settlement_id',     v_settlement_id,
    'journal_entry_id',  v_journal_id,
    'stock_batch_id',    v_batch_id,
    'revenue_net',       v_revenue_net,
    'hpp_total',         v_hpp_total,
    'opex_total',        v_opex_total,
    'net_profit',        v_net_profit,
    'margin_pct',        v_margin,
    'is_loss',           v_is_loss,
    'sinking_total',     v_sink_total,
    'owner_pool_total',  v_owner_pool_tot,
    'arrears_created',   v_arrears_created,
    'arrears_paid',      v_arrears_paid,
    'operating_cash',    v_operating_cash,
    'stock_shortages',   v_stock_check->'shortages'
  );
END;
$function$;
