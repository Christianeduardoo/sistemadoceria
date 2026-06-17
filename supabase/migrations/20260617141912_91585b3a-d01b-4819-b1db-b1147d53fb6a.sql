
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_date date,
  ADD COLUMN IF NOT EXISTS pickup_time time,
  ADD COLUMN IF NOT EXISTS cake_weight_kg numeric,
  ADD COLUMN IF NOT EXISTS filling text,
  ADD COLUMN IF NOT EXISTS decoration text,
  ADD COLUMN IF NOT EXISTS deposit_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deposit_paid boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS handoff_requested boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS orders_pickup_slot_idx
  ON public.orders (pickup_date, pickup_time);
