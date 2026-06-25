
-- Restore EXECUTE for authenticated on public.has_role to keep RLS working during transition
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

-- Create private schema not exposed via Data API
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO postgres, service_role;

-- Create private.has_role mirror
CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

REVOKE ALL ON FUNCTION private.has_role(uuid, public.app_role) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_role(uuid, public.app_role) TO postgres, service_role;

-- Rebuild all policies referencing public.has_role to use private.has_role.
-- We drop and recreate policies on every relevant table.

-- products
DROP POLICY IF EXISTS "admins manage products" ON public.products;
CREATE POLICY "admins manage products" ON public.products
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(),'admin'))
  WITH CHECK (private.has_role(auth.uid(),'admin'));

-- orders
DROP POLICY IF EXISTS "admins manage orders" ON public.orders;
DROP POLICY IF EXISTS "admins insert orders" ON public.orders;
CREATE POLICY "admins manage orders" ON public.orders
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(),'admin'))
  WITH CHECK (private.has_role(auth.uid(),'admin'));

-- customers
DROP POLICY IF EXISTS "admins manage customers" ON public.customers;
CREATE POLICY "admins manage customers" ON public.customers
  FOR ALL TO authenticated
  USING (private.has_role(auth.uid(),'admin'))
  WITH CHECK (private.has_role(auth.uid(),'admin'));

-- chat_threads
DROP POLICY IF EXISTS "admins read threads" ON public.chat_threads;
CREATE POLICY "admins read threads" ON public.chat_threads
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin'));

-- chat_messages
DROP POLICY IF EXISTS "admins read messages" ON public.chat_messages;
CREATE POLICY "admins read messages" ON public.chat_messages
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin'));

-- handoff_events (admin or agent)
DROP POLICY IF EXISTS "staff read handoff" ON public.handoff_events;
DROP POLICY IF EXISTS "staff write handoff" ON public.handoff_events;
CREATE POLICY "staff read handoff" ON public.handoff_events
  FOR SELECT TO authenticated
  USING (private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'agent'));
CREATE POLICY "staff write handoff" ON public.handoff_events
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role(auth.uid(),'admin') OR private.has_role(auth.uid(),'agent'));

-- production_settings
DROP POLICY IF EXISTS "admins read production_settings" ON public.production_settings;
DROP POLICY IF EXISTS "admins update production_settings" ON public.production_settings;
DROP POLICY IF EXISTS "admins insert production_settings" ON public.production_settings;
CREATE POLICY "admins read production_settings" ON public.production_settings
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin'));
CREATE POLICY "admins insert production_settings" ON public.production_settings
  FOR INSERT TO authenticated WITH CHECK (private.has_role(auth.uid(),'admin'));
CREATE POLICY "admins update production_settings" ON public.production_settings
  FOR UPDATE TO authenticated
  USING (private.has_role(auth.uid(),'admin'))
  WITH CHECK (private.has_role(auth.uid(),'admin'));

-- audit_logs
DROP POLICY IF EXISTS "admins read audit_logs" ON public.audit_logs;
CREATE POLICY "admins read audit_logs" ON public.audit_logs
  FOR SELECT TO authenticated USING (private.has_role(auth.uid(),'admin'));

-- user_roles explicit admin writes (using private)
DROP POLICY IF EXISTS "admins insert user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "admins update user_roles" ON public.user_roles;
DROP POLICY IF EXISTS "admins delete user_roles" ON public.user_roles;
CREATE POLICY "admins insert user_roles" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (private.has_role(auth.uid(),'admin'));
CREATE POLICY "admins update user_roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (private.has_role(auth.uid(),'admin'))
  WITH CHECK (private.has_role(auth.uid(),'admin'));
CREATE POLICY "admins delete user_roles" ON public.user_roles
  FOR DELETE TO authenticated
  USING (private.has_role(auth.uid(),'admin'));

-- Now revoke EXECUTE on public.has_role from authenticated/anon/PUBLIC
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon;
