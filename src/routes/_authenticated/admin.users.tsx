import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  createStaffUser,
  deleteStaffUser,
  getMyRoles,
  listAuditLogs,
  listStaffUsers,
  updateStaffRole,
} from "@/lib/users.functions";

export const Route = createFileRoute("/_authenticated/admin/users")({
  component: UsersPage,
});

type StaffUser = {
  id: string;
  email: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
  roles: ("admin" | "agent")[];
};
type AuditLog = {
  id: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

function UsersPage() {
  const navigate = useNavigate();
  const rolesFn = useServerFn(getMyRoles);
  const listFn = useServerFn(listStaffUsers);
  const createFn = useServerFn(createStaffUser);
  const deleteFn = useServerFn(deleteStaffUser);
  const updateFn = useServerFn(updateStaffRole);
  const logsFn = useServerFn(listAuditLogs);

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "agent">("agent");
  const [saving, setSaving] = useState(false);

  async function refresh() {
    const [u, l] = await Promise.all([listFn({}), logsFn({})]);
    setUsers(u as StaffUser[]);
    setLogs(l as AuditLog[]);
  }

  useEffect(() => {
    rolesFn({}).then((r) => {
      if (!r.isAdmin) {
        toast.error("Você não possui permissão para acessar esta área.");
        navigate({ to: "/admin" });
        return;
      }
      setAllowed(true);
      refresh().catch((e) => toast.error(e instanceof Error ? e.message : "Erro"));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createFn({ data: { email, password, role } });
      toast.success("Usuário criado.");
      setEmail("");
      setPassword("");
      setRole("agent");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao criar usuário.");
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id: string) {
    if (!confirm("Remover este usuário? Esta ação é permanente.")) return;
    try {
      await deleteFn({ data: { userId: id } });
      toast.success("Usuário removido.");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao remover.");
    }
  }

  async function onChangeRole(id: string, newRole: "admin" | "agent") {
    try {
      await updateFn({ data: { userId: id, role: newRole } });
      toast.success("Papel atualizado.");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao atualizar.");
    }
  }

  if (allowed === null) {
    return <div className="text-sm text-muted-foreground">Carregando…</div>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl text-foreground">Usuários e permissões</h1>
        <p className="text-sm text-muted-foreground">
          Apenas o proprietário pode cadastrar e gerenciar usuários do painel.
        </p>
      </div>

      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
          <ShieldCheck className="h-4 w-4" /> Criar novo usuário
        </h2>
        <form onSubmit={onCreate} className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>E-mail</Label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Senha (mín. 8, letras e números)</Label>
            <Input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Papel</Label>
            <Select value={role} onValueChange={(v) => setRole(v as "admin" | "agent")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="agent">Atendente</SelectItem>
                <SelectItem value="admin">Proprietário (acesso total)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={saving} className="w-full sm:w-auto">
              {saving ? "Criando…" : "Criar usuário"}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="mb-4 text-base font-semibold">Equipe ({users.length})</h2>
        <div className="space-y-2">
          {users.map((u) => (
            <div
              key={u.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm"
            >
              <div className="min-w-0">
                <div className="truncate font-medium">{u.email ?? u.id}</div>
                <div className="text-xs text-muted-foreground">
                  Último acesso: {u.lastSignInAt ? new Date(u.lastSignInAt).toLocaleString("pt-BR") : "nunca"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={u.roles[0] ?? "agent"}
                  onValueChange={(v) => onChangeRole(u.id, v as "admin" | "agent")}
                >
                  <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="agent">Atendente</SelectItem>
                    <SelectItem value="admin">Proprietário</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Remover"
                  onClick={() => onDelete(u.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
          {users.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum usuário cadastrado.</p>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="mb-4 text-base font-semibold">Logs de auditoria</h2>
        <div className="max-h-[420px] space-y-1 overflow-auto">
          {logs.map((log) => (
            <div key={log.id} className="rounded-md border border-border/60 p-2 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{log.action}</span>
                <span className="text-muted-foreground">
                  {new Date(log.created_at).toLocaleString("pt-BR")}
                </span>
              </div>
              <div className="text-muted-foreground">
                {log.actor_email ?? "—"}
                {log.target_id ? ` · alvo: ${log.target_id}` : ""}
              </div>
            </div>
          ))}
          {logs.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum evento registrado ainda.</p>
          )}
        </div>
      </section>
    </div>
  );
}
