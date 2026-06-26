
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_by uuid;
CREATE INDEX IF NOT EXISTS orders_pickup_idx ON public.orders (pickup_date, pickup_time, created_at);

DO $$ BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.orders; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.orders REPLICA IDENTITY FULL;
