CREATE OR REPLACE FUNCTION public.purge_test_data(_order_ids uuid[], _customer_ids uuid[], _thread_ids uuid[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o int := 0; c int := 0; t int := 0; m int := 0; h int := 0; skipped int := 0;
BEGIN
  DELETE FROM public.orders WHERE id = ANY(coalesce(_order_ids,'{}'));
  GET DIAGNOSTICS o = ROW_COUNT;
  SELECT count(*) INTO skipped FROM public.customers cu WHERE cu.id = ANY(coalesce(_customer_ids,'{}'))
    AND EXISTS (SELECT 1 FROM public.orders WHERE customer_id = cu.id);
  DELETE FROM public.customers cu WHERE cu.id = ANY(coalesce(_customer_ids,'{}'))
    AND NOT EXISTS (SELECT 1 FROM public.orders WHERE customer_id = cu.id);
  GET DIAGNOSTICS c = ROW_COUNT;
  DELETE FROM public.handoff_events WHERE thread_id = ANY(coalesce(_thread_ids,'{}'));
  GET DIAGNOSTICS h = ROW_COUNT;
  DELETE FROM public.chat_messages WHERE thread_id = ANY(coalesce(_thread_ids,'{}'));
  GET DIAGNOSTICS m = ROW_COUNT;
  DELETE FROM public.chat_threads WHERE id = ANY(coalesce(_thread_ids,'{}'));
  GET DIAGNOSTICS t = ROW_COUNT;
  RETURN jsonb_build_object('orders',o,'customers',c,'customers_skipped',skipped,'threads',t,'messages',m,'handoff_events',h);
END $$;
REVOKE ALL ON FUNCTION public.purge_test_data(uuid[],uuid[],uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_test_data(uuid[],uuid[],uuid[]) TO service_role;