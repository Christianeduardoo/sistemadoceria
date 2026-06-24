import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type AppRole = "admin" | "agent";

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

async function logAudit(params: {
  actorUserId: string;
  actorEmail: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
}) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("audit_logs").insert({
    actor_user_id: params.actorUserId,
    actor_email: params.actorEmail,
    action: params.action,
    target_type: params.targetType ?? null,
    target_id: params.targetId ?? null,
    metadata: (params.metadata ?? {}) as never,
  });
}

/** Returns current user's roles. */
export const getMyRoles = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    const roles = (data ?? []).map((r) => r.role as AppRole);
    return {
      userId: context.userId,
      roles,
      isAdmin: roles.includes("admin"),
      isAgent: roles.includes("agent"),
      isAuthorized: roles.length > 0,
    };
  });

export const listStaffUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role, created_at");
    const userIds = Array.from(new Set((roles ?? []).map((r) => r.user_id)));
    const users = await Promise.all(
      userIds.map(async (id) => {
        const { data } = await supabaseAdmin.auth.admin.getUserById(id);
        return {
          id,
          email: data.user?.email ?? null,
          createdAt: data.user?.created_at ?? null,
          lastSignInAt: data.user?.last_sign_in_at ?? null,
        };
      }),
    );
    return users.map((u) => ({
      ...u,
      roles: (roles ?? [])
        .filter((r) => r.user_id === u.id)
        .map((r) => r.role as AppRole),
    }));
  });

const CreateUserInput = z.object({
  email: z.string().trim().email("E-mail inválido."),
  password: z
    .string()
    .min(8, "Senha precisa de pelo menos 8 caracteres.")
    .regex(/[A-Za-z]/, "Inclua ao menos uma letra.")
    .regex(/[0-9]/, "Inclua ao menos um número."),
  role: z.enum(["admin", "agent"]),
});

export const createStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => CreateUserInput.parse(input))
  .handler(async ({ context, data }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
    });
    if (error || !created.user) throw new Error(error?.message ?? "Falha ao criar usuário.");
    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: created.user.id, role: data.role });
    if (roleError) {
      await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      throw new Error(roleError.message);
    }
    await logAudit({
      actorUserId: context.userId,
      actorEmail: context.claims.email ?? null,
      action: "user.create",
      targetType: "user",
      targetId: created.user.id,
      metadata: { email: data.email, role: data.role },
    });
    return { id: created.user.id };
  });

export const deleteStaffUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ userId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    if (data.userId === context.userId)
      throw new Error("Você não pode remover sua própria conta.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    await logAudit({
      actorUserId: context.userId,
      actorEmail: context.claims.email ?? null,
      action: "user.delete",
      targetType: "user",
      targetId: data.userId,
    });
    return { ok: true };
  });

export const updateStaffRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({ userId: z.string().uuid(), role: z.enum(["admin", "agent"]) })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: data.userId, role: data.role });
    if (error) throw new Error(error.message);
    await logAudit({
      actorUserId: context.userId,
      actorEmail: context.claims.email ?? null,
      action: "user.role_update",
      targetType: "user",
      targetId: data.userId,
      metadata: { role: data.role },
    });
    return { ok: true };
  });

export const listAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await ensureAdmin(context.userId))) throw new Error("Acesso restrito.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    return data ?? [];
  });
