/*
# Add product dates, shekel currency, and logo storage bucket

1. Modified tables
- `products`: add optional `production_date` (date) and `expiry_date` (date).
- `settings`: set currency to the shekel symbol "₪" and make it the default.
2. Storage
- Create a public bucket `logos` for the store logo image uploads.
- Allow anon + authenticated to read/write objects in that bucket (single-tenant app).
3. Notes
- Idempotent: conditional column adds, bucket insert uses ON CONFLICT, policies drop-first.
*/

ALTER TABLE products ADD COLUMN IF NOT EXISTS production_date date;
ALTER TABLE products ADD COLUMN IF NOT EXISTS expiry_date date;

UPDATE settings SET currency = '₪' WHERE id = 1 AND currency = 'ج.م';

INSERT INTO storage.buckets (id, name, public)
VALUES ('logos', 'logos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "logos_read" ON storage.objects;
CREATE POLICY "logos_read" ON storage.objects
FOR SELECT TO anon, authenticated
USING (bucket_id = 'logos');

DROP POLICY IF EXISTS "logos_insert" ON storage.objects;
CREATE POLICY "logos_insert" ON storage.objects
FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id = 'logos');

DROP POLICY IF EXISTS "logos_update" ON storage.objects;
CREATE POLICY "logos_update" ON storage.objects
FOR UPDATE TO anon, authenticated
USING (bucket_id = 'logos')
WITH CHECK (bucket_id = 'logos');