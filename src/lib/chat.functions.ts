import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const ThreadIdInput = z.object({ threadId: z.string().uuid() });

export const createThread = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ title: z.string().min(1).max(120).optional() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin
      .from("chat_threads")
      .insert({ title: data.title ?? "Nova conversa" })
      .select("id, title, created_at, updated_at")
      .single();
    if (error) throw new Error(error.message);
    return row;
  });

export const listThreadsByIds = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ ids: z.array(z.string().uuid()).max(200) }).parse(input),
  )
  .handler(async ({ data }) => {
    if (data.ids.length === 0) return { threads: [] as Array<{ id: string; title: string; updated_at: string }> };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("chat_threads")
      .select("id, title, updated_at")
      .in("id", data.ids)
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { threads: rows ?? [] };
  });

export const getThreadMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ThreadIdInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: thread, error: threadErr } = await supabaseAdmin
      .from("chat_threads")
      .select("id, title")
      .eq("id", data.threadId)
      .maybeSingle();
    if (threadErr) throw new Error(threadErr.message);
    if (!thread) return null;

    const { data: rows, error } = await supabaseAdmin
      .from("chat_messages")
      .select("id, role, parts, created_at")
      .eq("thread_id", data.threadId)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return {
      thread,
      messages: (rows ?? []).map((r) => ({
        id: r.id as string,
        role: r.role as "user" | "assistant" | "system",
        parts: r.parts as Array<{ type: string; text?: string }>,
      })),
    };
  });

export const deleteThread = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ThreadIdInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("chat_threads").delete().eq("id", data.threadId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listProductsPublic = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("products")
    .select("id, name, category, description, price, flavors, sizes, available, image_url")
    .eq("available", true)
    .order("category", { ascending: true });
  if (error) throw new Error(error.message);
  return { products: data ?? [] };
});
