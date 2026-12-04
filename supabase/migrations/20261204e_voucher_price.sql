-- Pricelist Voucher Photobooth Rp25.000 → Rp35.000 (Rama 4 Des 2026).
-- Event lama menyimpan unit_price sendiri, tidak ikut berubah.
UPDATE public.addons SET price = 35000, updated_at = now()
WHERE name = 'Voucher Photobooth' AND price = 25000;
