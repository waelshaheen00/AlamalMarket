/*
# Add expenses, expense categories, payment requests, purchase payment methods

1. New Tables
- `expense_categories` — user-manageable expense categories (rent, salaries, ...), seeded with defaults.
- `expenses` — expense records with category, amount, payment method / transfer account used.
- `payment_requests` — payment amounts submitted by customers from the public portal; pending until an admin approves.
2. Modified tables
- `supplier_purchases`: add `payment_method_id` and `transfer_account_id` so a supply can be paid (cash/bank/wallet) or on debt; paid supplies are mirrored into expenses under "شراء أصناف".
3. Security
- Enable RLS on the new tables, grant CRUD to anon + authenticated.
- payment_requests allows anon INSERT (customers submit from home without logging in) and SELECT/UPDATE so the app and admin can read/review them.
- Seed default expense categories: إيجار، رواتب، شراء أصناف، كهرباء ومياه، صيانة، نقل ومواصلات، أخرى.
*/

CREATE TABLE IF NOT EXISTS expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO expense_categories (name) VALUES
  ('إيجار'), ('رواتب'), ('شراء أصناف'), ('كهرباء ومياه'), ('صيانة'), ('نقل ومواصلات'), ('أخرى')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES expense_categories(id) ON DELETE SET NULL,
  amount numeric NOT NULL DEFAULT 0,
  notes text,
  payment_method_id uuid REFERENCES payment_methods(id) ON DELETE SET NULL,
  transfer_account_id uuid REFERENCES transfer_accounts(id) ON DELETE SET NULL,
  user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_expenses_created ON expenses(created_at);

CREATE TABLE IF NOT EXISTS payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  amount numeric NOT NULL DEFAULT 0,
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  transfer_account_id uuid REFERENCES transfer_accounts(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payreq_customer ON payment_requests(customer_id);

ALTER TABLE supplier_purchases ADD COLUMN IF NOT EXISTS payment_method_id uuid REFERENCES payment_methods(id) ON DELETE SET NULL;
ALTER TABLE supplier_purchases ADD COLUMN IF NOT EXISTS transfer_account_id uuid REFERENCES transfer_accounts(id) ON DELETE SET NULL;

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON expenses, expense_categories TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON payment_requests TO anon, authenticated;

DROP POLICY IF EXISTS "exp_select" ON expenses;
CREATE POLICY "exp_select" ON expenses FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "exp_insert" ON expenses;
CREATE POLICY "exp_insert" ON expenses FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "exp_update" ON expenses;
CREATE POLICY "exp_update" ON expenses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "exp_delete" ON expenses;
CREATE POLICY "exp_delete" ON expenses FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "expcat_select" ON expense_categories;
CREATE POLICY "expcat_select" ON expense_categories FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "expcat_insert" ON expense_categories;
CREATE POLICY "expcat_insert" ON expense_categories FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "expcat_update" ON expense_categories;
CREATE POLICY "expcat_update" ON expense_categories FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "expcat_delete" ON expense_categories;
CREATE POLICY "expcat_delete" ON expense_categories FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "payreq_select" ON payment_requests;
CREATE POLICY "payreq_select" ON payment_requests FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "payreq_insert" ON payment_requests;
CREATE POLICY "payreq_insert" ON payment_requests FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "payreq_update" ON payment_requests;
CREATE POLICY "payreq_update" ON payment_requests FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);