-- Billing portal: remember the Stripe customer a settled checkout created,
-- so GET /api/pay/portal can open the provider's own subscription
-- management for the signed-in buyer.
ALTER TABLE shipsite_pay_orders ADD COLUMN stripe_customer TEXT;
