-- Bind the Stripe customer to the pay order it belongs to, so the buyer's
-- manage/cancel path (GET /api/pay/portal) can open their billing portal
-- without guessing an id from the provider.
ALTER TABLE shipsite_pay_orders ADD COLUMN customer TEXT;
