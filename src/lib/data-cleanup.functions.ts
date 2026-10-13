import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function ensureAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return Boolean(data);
}

export const listCleanupCandidates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [o, c, t] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("id, order_number, customer_id, customer_snapshot, total, status, pickup_date, created_at")
        .order("created_at", { ascending: false })
        .limit(1000),
      supabaseAdmin
        .from("customers")
        .select("id, name, phone, created_at")
        .order("created_at", { ascending: false })
        .limit(1000),
      supabaseAdmin
        .from("chat_threads")
        .select("id, title, customer_name, customer_phone, handoff_status, created_at")
        .order("created_at", { ascending: false })
        .limit(1000),
    ]);
    if (o.error || c.error || t.error) throw new Error("Falha ao carregar registros.");
    return {
      orders: (o.data ?? []).map((r) => ({
        id: r.id,
        order_number: r.order_number,
        customer_id: r.customer_id,
        customer: (r.customer_snapshot as { nome?: string } | null)?.nome ?? null,
        total: Number(r.total),
        status: String(r.status),
        pickup_date: r.pickup_date,
        created_at: r.created_at,
      })),
      customers: c.data ?? [],
      threads: t.data ?? [],
    };
  });

const PurgeInput = z.object({
  orderIds: z.array(z.string().uuid()).max(1000),
  customerIds: z.array(z.string().uuid()).max(1000),
  threadIds: z.array(z.string().uuid()).max(1000),
  confirmText: z.literal("EXCLUIR"),
});

export const purgeTestData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => PurgeInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await supabaseAdmin.rpc("purge_test_data", {
      _order_ids: data.orderIds,
      _customer_ids: data.customerIds,
      _thread_ids: data.threadIds,
    });
    if (error) throw new Error("Não foi possível concluir a limpeza.");
    const email = (context.claims as { email?: string } | undefined)?.email ?? null;
    await supabaseAdmin.from("audit_logs").insert({
      actor_user_id: context.userId,
      actor_email: email,
      action: "data.purge_test",
      target_type: "test_data",
      metadata: {
        categorias: [
          data.orderIds.length ? "pedidos" : null,
          data.customerIds.length ? "clientes" : null,
          data.threadIds.length ? "atendimentos" : null,
        ].filter(Boolean),
        removidos: result,
      } as never,
    });
    return result as Record<string, number>;
  });
