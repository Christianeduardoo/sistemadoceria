
CREATE TABLE public.production_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  morning_slots text[] NOT NULL DEFAULT ARRAY['09:00','10:00','11:00','12:00'],
  afternoon_slots text[] NOT NULL DEFAULT ARRAY['14:00','15:00','16:00','17:00','18:00'],
  morning_limit integer NOT NULL DEFAULT 15,
  afternoon_limit integer NOT NULL DEFAULT 25,
  per_slot_limit integer NOT NULL DEFAULT 4,
  sunday_production_blocked boolean NOT NULL DEFAULT true,
  sunday_cutoff_dow integer NOT NULL DEFAULT 6, -- 0=Sun..6=Sat
  sunday_cutoff_time text NOT NULL DEFAULT '15:00',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.production_settings TO anon, authenticated;
GRANT ALL ON public.production_settings TO service_role;

ALTER TABLE public.production_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read production settings"
  ON public.production_settings FOR SELECT
  USING (true);

CREATE POLICY "Admins can insert production settings"
  ON public.production_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Admins can update production settings"
  ON public.production_settings FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER production_settings_updated_at
  BEFORE UPDATE ON public.production_settings
  FOR EACH ROW EXECUTE FUNCTION public.tg_set_updated_at();

-- Seed singleton row
INSERT INTO public.production_settings DEFAULT VALUES;
