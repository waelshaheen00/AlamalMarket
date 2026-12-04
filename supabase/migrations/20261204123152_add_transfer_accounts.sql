/*
# Add transfer accounts (bank/wallet accounts)

1. New Tables
- `transfer_accounts` — named accounts used for transfer payments (bank accounts, PalPay, Jawwal Pay wallets).
  Fields: name, kind (bank/wallet/other), details (free text, e.g. account number), is_default.
2. Changes to existing tables
- `sales`: add `transfer_account_id` linking a sale to the account the money was received into.
- `payments`: add `transfer_account_id` linking a payment (collected from customer / paid to supplier) to an account.
3. Security
- Enable RLS, grant CRUD to anon + authenticated (single-tenant shared app, consistent with the rest of the schema).
*/

CREATE TABLE IF NOT EXISTS transfer_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'bank' CHECK (kind IN ('bank','wallet','other')),
  details text,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed the default accounts from the payment methods list
INSERT INTO transfer_accounts (name, kind, is_default)
SELECT m.name, CASE WHEN m.name = 'بنك' THEN 'bank' ELSE 'wallet' END, m.is_default
FROM payment_methods m
WHERE m.name IN ('بنك', 'Palindrome Pay', 'Jawwal Pay')
  AND NOT EXISTS (SELECT 1 FROM transfer_accounts t WHERE t.name = m.name);

ALTER TABLE sales ADD COLUMN IF NOT EXISTS transfer_account_id uuid REFERENCES transfer_accounts(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS transfer_account_id uuid REFERENCES transfer_accounts(id) ON DELETE SET NULL;

ALTER TABLE transfer_accounts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON transfer_accounts TO anon, authenticated;

DROP POLICY IF EXISTS "ta_select" ON transfer_accounts;
CREATE POLICY "ta_select" ON transfer_accounts FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "ta_insert" ON transfer_accounts;
CREATE POLICY "ta_insert" ON transfer_accounts FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "ta_update" ON transfer_accounts;
CREATE POLICY "ta_update" ON transfer_accounts FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "ta_delete" ON transfer_accounts;
CREATE POLICY "ta_delete" ON transfer_accounts FOR DELETE TO anon, authenticated USING (true);