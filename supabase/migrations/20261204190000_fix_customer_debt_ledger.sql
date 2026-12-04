/*
# Fix customer debt ledger (double deduction on approved payment requests)

1. Problem
- Approving a payment request inserted a row in `payments` AND the request stayed 'approved',
  and the UI subtracted both → the amount was deducted twice.
2. Changes
- `payments.payment_request_id` links a payment to the request that produced it (unique → one payment per request).
- Backfill: link existing payments to their approved requests; create the missing payment for any
  approved request that never produced one, so old data is counted exactly once.
- Customers can read payments (needed by the portal to show the real balance) — already allowed by existing policy.
*/

ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_request_id uuid REFERENCES payment_requests(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_request ON payments(payment_request_id) WHERE payment_request_id IS NOT NULL;

-- link existing electronic payments to the matching approved request (closest in time, one-to-one)
WITH match AS (
  SELECT DISTINCT ON (r.id) r.id AS req_id, p.id AS pay_id
  FROM payment_requests r
  JOIN payments p
    ON p.customer_id = r.customer_id
   AND p.direction = 'in'
   AND p.amount = r.amount
   AND p.method = 'سداد إلكتروني'
   AND p.payment_request_id IS NULL
  WHERE r.status = 'approved'
  ORDER BY r.id, abs(extract(epoch FROM (p.created_at - COALESCE(r.reviewed_at, r.created_at))))
)
UPDATE payments p SET payment_request_id = m.req_id
FROM match m WHERE p.id = m.pay_id
  AND NOT EXISTS (SELECT 1 FROM payments x WHERE x.payment_request_id = m.req_id);

-- approved requests that never produced a payment → create it once
INSERT INTO payments (direction, customer_id, amount, method, transfer_account_id, notes, payment_request_id, created_at)
SELECT 'in', r.customer_id, r.amount, 'سداد إلكتروني', r.transfer_account_id, 'موافقة على طلب سداد (تصحيح)', r.id, COALESCE(r.reviewed_at, r.created_at)
FROM payment_requests r
WHERE r.status = 'approved'
  AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.payment_request_id = r.id);
