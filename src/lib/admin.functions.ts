import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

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

/** Promotes current user to admin only if no admin exists yet (first-run bootstrap). */
export const claimAdminIfFirst = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin
      .from("user_roles")
      .select("id", { count: "exact", head: true })
      .eq("role", "admin");
    if ((count ?? 0) === 0) {
      await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: context.userId, role: "admin" });
      return { promoted: true };
    }
    return { promoted: false };
  });

export const checkIsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return { isAdmin: await ensureAdmin(context.userId) };
  });

export const listAllProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("products")
      .select("*")
      .order("category");
    if (error) throw new Error(error.message);
    return data ?? [];
  });

const ProductInput = z.object({
  id: z.string().uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "O nome do produto é obrigatório.")
    .max(120, "O nome deve ter no máximo 120 caracteres."),
  category: z.string().trim().min(1, "Informe uma categoria.").max(60),
  description: z.string().max(800).optional().nullable(),
  price: z.number().nonnegative(),
  flavors: z.array(z.string().max(60)).default([]),
  sizes: z.array(z.string().max(60)).default([]),
  weight: z.string().max(60).optional().nullable(),
  available: z.boolean().default(true),
  image_url: z
    .union([
      z
        .string()
        .trim()
        .regex(/^https?:\/\/.+/i, "A URL da imagem deve começar com http:// ou https://."),
      z.literal(""),
      z.null(),
      z.undefined(),
    ])
    .optional()
    .transform((v) => (v && v !== "" ? v : null)),
});

export const upsertProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ProductInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("products").upsert(data);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("products").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .order("pickup_date", { ascending: true, nullsFirst: false })
      .order("pickup_time", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const listDeliveredOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("*")
      .eq("status", "entregue")
      .order("delivered_at", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const updateOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: z.enum([
          "recebido",
          "em_producao",
          "em_finalizacao",
          "saiu_para_entrega",
          "entregue",
          "cancelado",
        ]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = { status: data.status };
    if (data.status === "entregue") {
      patch.delivered_at = new Date().toISOString();
      patch.delivered_by = context.userId;
    } else {
      patch.delivered_at = null;
      patch.delivered_by = null;
    }
    const { error } = await supabaseAdmin
      .from("orders")
      .update(patch as never)
      .eq("id", data.id);

    if (error) throw new Error(error.message);
    return { ok: true };
  });


export const listCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("customers")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getDashboardStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const iso = startOfDay.toISOString();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    const [todayRes, allCustomersRes, statusRes, recentRes, pickupTodayRes, nextPickupRes] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("id, total, status, items, created_at")
        .gte("created_at", iso),
      supabaseAdmin
        .from("customers")
        .select("id", { count: "exact", head: true }),
      supabaseAdmin
        .from("orders")
        .select("status")
        .not("status", "in", "(entregue,cancelado)"),
      supabaseAdmin
        .from("orders")
        .select("total, items, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("orders")
        .select("id, cake_weight_kg, items, pickup_time")
        .eq("pickup_date", todayStr)
        .neq("status", "entregue")
        .neq("status", "cancelado"),
      supabaseAdmin
        .from("orders")
        .select("pickup_date, pickup_time, customer_snapshot")
        .gte("pickup_date", todayStr)
        .neq("status", "entregue")
        .neq("status", "cancelado")
        .order("pickup_date", { ascending: true })
        .order("pickup_time", { ascending: true, nullsFirst: false })
        .limit(1),
    ]);

    const todayOrders = todayRes.data ?? [];
    const revenueToday = todayOrders.reduce((s, o) => s + Number(o.total ?? 0), 0);

    const inProduction = (statusRes.data ?? []).reduce<Record<string, number>>(
      (acc, r) => {
        const k = String(r.status);
        acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      },
      {},
    );

    const pickupToday = pickupTodayRes.data ?? [];
    const cakesToday = pickupToday.reduce((s, o) => {
      const items = (o.items as Array<{ quantidade?: number }>) ?? [];
      return s + items.reduce((ss, i) => ss + Number(i.quantidade ?? 0), 0);
    }, 0);

    const productCounts = new Map<string, { quantidade: number; receita: number }>();
    for (const o of recentRes.data ?? []) {
      const items = (o.items as Array<{ produto?: string; quantidade?: number; preco_unitario?: number }>) ?? [];
      for (const it of items) {
        const name = it.produto?.trim();
        if (!name) continue;
        const cur = productCounts.get(name) ?? { quantidade: 0, receita: 0 };
        cur.quantidade += Number(it.quantidade ?? 0);
        cur.receita += Number(it.quantidade ?? 0) * Number(it.preco_unitario ?? 0);
        productCounts.set(name, cur);
      }
    }
    const topProducts = [...productCounts.entries()]
      .map(([nome, v]) => ({ nome, ...v }))
      .sort((a, b) => b.quantidade - a.quantidade)
      .slice(0, 5);

    const next = nextPickupRes.data?.[0] ?? null;
    const nextPickup = next
      ? {
          date: next.pickup_date as string | null,
          time: (next.pickup_time as string | null)?.slice(0, 5) ?? null,
          customer: ((next.customer_snapshot as { nome?: string } | null)?.nome) ?? null,
        }
      : null;

    return {
      pedidosHoje: todayOrders.length,
      faturamentoHoje: revenueToday,
      totalClientes: allCustomersRes.count ?? 0,
      producao: inProduction,
      pedidosEmProducao: (inProduction["em_producao"] ?? 0) + (inProduction["recebido"] ?? 0),
      bolosHoje: cakesToday,
      retiradasHoje: pickupToday.length,
      proximaRetirada: nextPickup,
      topProdutos: topProducts,
    };
  });


const ProductionSettingsInput = z.object({
  morning_slots: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1),
  afternoon_slots: z.array(z.string().regex(/^\d{2}:\d{2}$/)).min(1),
  morning_limit: z.number().int().min(1).max(500),
  afternoon_limit: z.number().int().min(1).max(500),
  per_slot_limit: z.number().int().min(1).max(100),
  sunday_production_blocked: z.boolean(),
  sunday_cutoff_dow: z.number().int().min(0).max(6),
  sunday_cutoff_time: z.string().regex(/^\d{2}:\d{2}$/),
});

export const getProductionSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("production_settings")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

export const updateProductionSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => ProductionSettingsInput.parse(input))
  .handler(async ({ data, context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing } = await supabaseAdmin
      .from("production_settings")
      .select("id")
      .limit(1)
      .maybeSingle();
    if (existing) {
      const { error } = await supabaseAdmin
        .from("production_settings")
        .update(data)
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("production_settings")
        .insert(data);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });
