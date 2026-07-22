
-- 1. Drop the public read policy on production_settings
DROP POLICY IF EXISTS "Anyone can read production settings" ON public.production_settings;

-- 2. Drop duplicate/legacy policies that reference public.has_role
DROP POLICY IF EXISTS "Admins can read audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "agents read threads" ON public.chat_threads;
DROP POLICY IF EXISTS "agents read messages" ON public.chat_messages;
DROP POLICY IF EXISTS "agents insert handoff events" ON public.handoff_events;
DROP POLICY IF EXISTS "agents read handoff events" ON public.handoff_events;
DROP POLICY IF EXISTS "Admins can insert production settings" ON public.production_settings;
DROP POLICY IF EXISTS "Admins can update production settings" ON public.production_settings;

-- 3. Add private.has_role-based replacements for the staff read policies on threads/messages
CREATE POLICY "staff read threads" ON public.chat_threads
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::app_role) OR private.has_role(auth.uid(), 'agent'::app_role));

CREATE POLICY "staff read messages" ON public.chat_messages
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(), 'admin'::app_role) OR private.has_role(auth.uid(), 'agent'::app_role));

-- 4. Drop the public.has_role function so it cannot be used to bypass RLS
DROP FUNCTION IF EXISTS public.has_role(uuid, app_role);
