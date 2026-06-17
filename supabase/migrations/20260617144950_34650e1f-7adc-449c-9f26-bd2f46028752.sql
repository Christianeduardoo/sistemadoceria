
DO $$ BEGIN
  CREATE TYPE public.handoff_status AS ENUM ('bot','aguardando','em_atendimento','finalizado','retornado_bot');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.chat_threads
  ADD COLUMN IF NOT EXISTS handoff_status public.handoff_status NOT NULL DEFAULT 'bot',
  ADD COLUMN IF NOT EXISTS handoff_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS handoff_taken_at timestamptz,
  ADD COLUMN IF NOT EXISTS handoff_ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_agent_id uuid,
  ADD COLUMN IF NOT EXISTS assigned_agent_name text,
  ADD COLUMN IF NOT EXISTS customer_name text,
  ADD COLUMN IF NOT EXISTS last_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_message_preview text;

CREATE INDEX IF NOT EXISTS idx_chat_threads_handoff_status ON public.chat_threads(handoff_status);
CREATE INDEX IF NOT EXISTS idx_chat_threads_handoff_requested_at ON public.chat_threads(handoff_requested_at);

CREATE OR REPLACE FUNCTION public.tg_update_thread_last_message()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  preview text;
BEGIN
  BEGIN
    preview := (SELECT (p->>'text') FROM jsonb_array_elements(NEW.parts) p WHERE p->>'type' = 'text' LIMIT 1);
  EXCEPTION WHEN OTHERS THEN preview := NULL;
  END;
  UPDATE public.chat_threads
    SET last_message_at = NEW.created_at,
        last_message_preview = LEFT(COALESCE(preview, ''), 200),
        updated_at = NEW.created_at
    WHERE id = NEW.thread_id;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS chat_messages_update_thread ON public.chat_messages;
CREATE TRIGGER chat_messages_update_thread
AFTER INSERT ON public.chat_messages
FOR EACH ROW EXECUTE FUNCTION public.tg_update_thread_last_message();

CREATE TABLE IF NOT EXISTS public.handoff_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  agent_id uuid,
  agent_name text,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.handoff_events TO authenticated;
GRANT ALL ON public.handoff_events TO service_role;

ALTER TABLE public.handoff_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "agents read handoff events" ON public.handoff_events;
CREATE POLICY "agents read handoff events" ON public.handoff_events
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'agent'));

DROP POLICY IF EXISTS "agents insert handoff events" ON public.handoff_events;
CREATE POLICY "agents insert handoff events" ON public.handoff_events
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'agent'));

CREATE INDEX IF NOT EXISTS idx_handoff_events_thread ON public.handoff_events(thread_id, created_at DESC);

DROP POLICY IF EXISTS "agents read threads" ON public.chat_threads;
CREATE POLICY "agents read threads" ON public.chat_threads
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'agent'));

DROP POLICY IF EXISTS "agents read messages" ON public.chat_messages;
CREATE POLICY "agents read messages" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'agent'));

ALTER TABLE public.chat_threads REPLICA IDENTITY FULL;
ALTER TABLE public.chat_messages REPLICA IDENTITY FULL;
ALTER TABLE public.handoff_events REPLICA IDENTITY FULL;

DO $$ BEGIN
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_threads; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages; EXCEPTION WHEN duplicate_object THEN NULL; END;
  BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.handoff_events; EXCEPTION WHEN duplicate_object THEN NULL; END;
END $$;
