import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function ensureAgent(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "agent"]);
  return (data ?? []).length > 0;
}

async function getAgentName(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
  return data.user?.email ?? "Atendente";
}

/** Public: cliente solicita atendente humana. */
export const requestHandoff = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        threadId: z.string().uuid(),
        customerName: z.string().max(120).optional(),
        customerPhone: z.string().max(30).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: thread } = await supabaseAdmin
      .from("chat_threads")
      .select("id, handoff_status")
      .eq("id", data.threadId)
      .maybeSingle();
    if (!thread) throw new Error("Conversa não encontrada");
    if (thread.handoff_status === "em_atendimento" || thread.handoff_status === "aguardando") {
      return { ok: true, alreadyRequested: true };
    }

    const patch: {
      handoff_status: "aguardando";
      handoff_requested_at: string;
      handoff_taken_at: null;
      handoff_ended_at: null;
      assigned_agent_id: null;
      assigned_agent_name: null;
      customer_name?: string;
      customer_phone?: string;
    } = {
      handoff_status: "aguardando",
      handoff_requested_at: new Date().toISOString(),
      handoff_taken_at: null,
      handoff_ended_at: null,
      assigned_agent_id: null,
      assigned_agent_name: null,
    };
    if (data.customerName) patch.customer_name = data.customerName;
    if (data.customerPhone) patch.customer_phone = data.customerPhone.replace(/\D/g, "");

    await supabaseAdmin.from("chat_threads").update(patch).eq("id", data.threadId);

    await supabaseAdmin.from("chat_messages").insert({
      thread_id: data.threadId,
      role: "assistant",
      parts: [
        {
          type: "text",
          text:
            "Perfeito 😊 Uma de nossas atendentes irá continuar seu atendimento em instantes. Por favor, aguarde.",
        },
      ] as unknown as never,
    });

    return { ok: true };
  });

export const listHandoffQueue = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("chat_threads")
      .select(
        "id, title, customer_name, customer_phone, handoff_status, handoff_requested_at, handoff_taken_at, assigned_agent_id, assigned_agent_name, last_message_at, last_message_preview, updated_at",
      )
      .in("handoff_status", ["aguardando", "em_atendimento"])
      .order("handoff_requested_at", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const getThreadFull = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: thread } = await supabaseAdmin
      .from("chat_threads")
      .select("*")
      .eq("id", data.threadId)
      .maybeSingle();
    if (!thread) throw new Error("Conversa não encontrada");
    const { data: messages } = await supabaseAdmin
      .from("chat_messages")
      .select("id, role, parts, created_at")
      .eq("thread_id", data.threadId)
      .order("created_at", { ascending: true });

    type CustomerRow = { id: string; name: string | null; phone: string; address: string | null; cep: string | null; preferences: string | null } | null;
    type OrderItem = { produto?: string; quantidade?: number; preco_unitario?: number; peso_kg?: number; sabores?: string; recheio?: string; decoracao?: string };
    type OrderRow = { order_number: number; total: number; status: string; pickup_date: string | null; pickup_time: string | null; items: OrderItem[]; created_at: string };
    let customer: CustomerRow = null;
    let orders: OrderRow[] = [];
    if (thread.customer_phone) {
      const { data: c } = await supabaseAdmin
        .from("customers")
        .select("id, name, phone, address, cep, preferences")
        .eq("phone", thread.customer_phone)
        .maybeSingle();
      customer = (c as CustomerRow) ?? null;
      if (c?.id) {
        const { data: o } = await supabaseAdmin
          .from("orders")
          .select("order_number, total, status, pickup_date, pickup_time, items, created_at")
          .eq("customer_id", c.id)
          .order("created_at", { ascending: false })
          .limit(10);
        orders = (o ?? []) as OrderRow[];
      }
    }
    return { thread, messages: messages ?? [], customer, orders };
  });

export const takeHandoff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agentName = await getAgentName(context.userId);

    const { data: updated, error } = await supabaseAdmin
      .from("chat_threads")
      .update({
        handoff_status: "em_atendimento",
        handoff_taken_at: new Date().toISOString(),
        assigned_agent_id: context.userId,
        assigned_agent_name: agentName,
      })
      .eq("id", data.threadId)
      .eq("handoff_status", "aguardando")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("Esta conversa já foi assumida ou não está aguardando.");

    await supabaseAdmin.from("handoff_events").insert({
      thread_id: data.threadId,
      agent_id: context.userId,
      agent_name: agentName,
      event_type: "assumiu",
    });
    return { ok: true };
  });

export const sendAgentMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ threadId: z.string().uuid(), text: z.string().trim().min(1).max(4000) })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agentName = await getAgentName(context.userId);

    await supabaseAdmin.from("chat_messages").insert({
      thread_id: data.threadId,
      role: "assistant",
      parts: [
        { type: "text", text: data.text, agent: true, agent_name: agentName },
      ] as unknown as never,
    });

    await supabaseAdmin.from("handoff_events").insert({
      thread_id: data.threadId,
      agent_id: context.userId,
      agent_name: agentName,
      event_type: "mensagem",
      payload: { preview: data.text.slice(0, 200) },
    });
    return { ok: true };
  });

export const endHandoff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agentName = await getAgentName(context.userId);

    await supabaseAdmin
      .from("chat_threads")
      .update({
        handoff_status: "finalizado",
        handoff_ended_at: new Date().toISOString(),
      })
      .eq("id", data.threadId);

    await supabaseAdmin.from("handoff_events").insert({
      thread_id: data.threadId,
      agent_id: context.userId,
      agent_name: agentName,
      event_type: "finalizou",
    });

    await supabaseAdmin.from("chat_messages").insert({
      thread_id: data.threadId,
      role: "assistant",
      parts: [
        {
          type: "text",
          text: `Atendimento finalizado por ${agentName} 😊 Agradecemos o contato! Se precisar de algo, é só chamar novamente.`,
          agent: true,
        },
      ] as unknown as never,
    });
    return { ok: true };
  });

export const returnToBot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    if (!(await ensureAgent(context.userId))) throw new Error("Forbidden");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const agentName = await getAgentName(context.userId);

    await supabaseAdmin
      .from("chat_threads")
      .update({
        handoff_status: "bot",
        handoff_ended_at: new Date().toISOString(),
        assigned_agent_id: null,
        assigned_agent_name: null,
      })
      .eq("id", data.threadId);

    await supabaseAdmin.from("handoff_events").insert({
      thread_id: data.threadId,
      agent_id: context.userId,
      agent_name: agentName,
      event_type: "retornou_bot",
    });

    await supabaseAdmin.from("chat_messages").insert({
      thread_id: data.threadId,
      role: "assistant",
      parts: [
        {
          type: "text",
          text: "Você voltou a falar com a Sofia 😊 Como posso ajudar?",
        },
      ] as unknown as never,
    });
    return { ok: true };
  });

export const getHandoffStatus = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ threadId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("chat_threads")
      .select("handoff_status, assigned_agent_name, handoff_requested_at")
      .eq("id", data.threadId)
      .maybeSingle();
    return row;
  });
