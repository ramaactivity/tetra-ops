-- Rama 4 Des: Keychain Photobooth = barang fisik per pcs, bukan booth dengan crew tambahan.
UPDATE addons SET requires_extra_crew = false
WHERE name = 'Keychain Photobooth' AND deleted_at IS NULL AND requires_extra_crew;
