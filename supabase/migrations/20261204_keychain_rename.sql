-- DR-076 lanjutan (Rama 4 Des): "Station" di nama add-on keychain bikin crew mengira
-- ada spot booth keychain; yang dimaksud barang fisiknya. Hanya ganti nama. Idempotent.
UPDATE addons SET name = 'Keychain Photobooth'
WHERE name = 'Keychain Photobooth Station' AND deleted_at IS NULL;
