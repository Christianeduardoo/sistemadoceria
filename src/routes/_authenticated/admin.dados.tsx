import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { listCleanupCandidates, purgeTestData } from "@/lib/data-cleanup.functions";

export const Route = createFileRoute("/_authenticated/admin/dados")({
  head: () => ({ meta: [{ title: "Gerenciamento de Dados — Painel Doce Sofia" }] }),
  component: DataPage,
});

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("pt-BR") : "—");

function useSel() {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSel((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  return { sel, toggle, setAll: (ids: string[]) => setSel(new Set(ids)), clear: () => setSel(new Set()) };
}

function DataPage() {
  const fetchList = useServerFn(listCleanupCandidates);
  const purge = useServerFn(purgeTestData);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "cleanup"],
    queryFn: () => fetchList({}),
  });
  const orders = useSel();
  const customers = useSel();
  const threads = useSel();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  const deliveredCount = useMemo(
    () => (data?.orders ?? []).filter((o) => orders.sel.has(o.id) && o.status === "entregue").length,
    [data, orders.sel],
  );
  const total = orders.sel.size + customers.sel.size + threads.sel.size;

  async function run() {
    setBusy(true);
    try {
      const r = await purge({
        data: {
          orderIds: [...orders.sel],
          customerIds: [...customers.sel],
          threadIds: [...threads.sel],
          confirmText: "EXCLUIR",
        },
      });
      toast.success(
        `Removidos: ${r.orders} pedidos, ${r.customers} clientes, ${r.threads} conversas.` +
          (r.customers_skipped ? ` ${r.customers_skipped} cliente(s) mantido(s) por terem pedidos.` : ""),
      );
      orders.clear();
      customers.clear();
      threads.clear();
      await qc.invalidateQueries();
    } catch {
      toast.error("Não foi possível concluir a limpeza.");
    } finally {
      setBusy(false);
      setStep(0);
      setConfirmText("");
    }
  }

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (error || !data) return <p className="text-sm text-destructive">Acesso restrito.</p>;

  return (
    <div className="space-y-6 pb-24">
      <div>
        <h1 className="font-display text-3xl text-foreground">Gerenciamento de Dados</h1>
        <p className="text-sm text-muted-foreground">
          Selecione os registros de teste que deseja remover. Produtos, configurações, usuários e
          permissões nunca são afetados. Nada é selecionado automaticamente.
        </p>
      </div>

      <Section
        title={`Pedidos (${data.orders.length})`}
        ids={data.orders.map((o) => o.id)}
        s={orders}
        rows={data.orders.map((o) => ({
          id: o.id,
          main: `#${o.order_number} · ${o.customer ?? "Sem nome"}`,
          sub: `${o.status} · retirada ${fmtDate(o.pickup_date)} · R$ ${o.total.toFixed(2)} · criado ${fmtDate(o.created_at)}`,
        }))}
      />
      <Section
        title={`Clientes (${data.customers.length})`}
        hint="Clientes com pedidos restantes serão mantidos automaticamente."
        ids={data.customers.map((c) => c.id)}
        s={customers}
        rows={data.customers.map((c) => ({
          id: c.id,
          main: c.name ?? "Sem nome",
          sub: `${c.phone} · criado ${fmtDate(c.created_at)}`,
        }))}
      />
      <Section
        title={`Atendimentos / conversas (${data.threads.length})`}
        ids={data.threads.map((t) => t.id)}
        s={threads}
        rows={data.threads.map((t) => ({
          id: t.id,
          main: t.customer_name ?? t.title,
          sub: `${t.customer_phone ?? "sem telefone"} · ${t.handoff_status} · ${fmtDate(t.created_at)}`,
        }))}
      />

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 p-3 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{total} registro(s) selecionado(s)</span>
          <Button variant="destructive" disabled={total === 0 || busy} onClick={() => setStep(1)} className="min-h-11">
            <Trash2 className="h-4 w-4" /> Limpar Dados de Teste
          </Button>
        </div>
      </div>

      <AlertDialog open={step === 1} onOpenChange={(o) => !o && setStep(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar limpeza</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <ul className="list-disc pl-5">
                  <li>{orders.sel.size} pedido(s) — dos quais {deliveredCount} no histórico (entregues)</li>
                  <li>{customers.sel.size} cliente(s)</li>
                  <li>{threads.sel.size} conversa(s) de atendimento</li>
                </ul>
                <p className="flex items-center gap-2 font-medium text-destructive">
                  <AlertTriangle className="h-4 w-4" /> Esta operação é irreversível.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); setStep(2); }}>Continuar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={step === 2} onOpenChange={(o) => !o && !busy && setStep(0)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmação final</AlertDialogTitle>
            <AlertDialogDescription>
              Digite <strong>EXCLUIR</strong> para remover definitivamente {total} registro(s).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="EXCLUIR" />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <Button variant="destructive" disabled={confirmText !== "EXCLUIR" || busy} onClick={run}>
              {busy ? "Excluindo…" : "Excluir definitivamente"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Section({
  title,
  hint,
  ids,
  s,
  rows,
}: {
  title: string;
  hint?: string;
  ids: string[];
  s: ReturnType<typeof useSel>;
  rows: { id: string; main: string; sub: string }[];
}) {
  const all = ids.length > 0 && ids.every((i) => s.sel.has(i));
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-lg">{title}</CardTitle>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <Button size="sm" variant="outline" disabled={!ids.length} onClick={() => (all ? s.clear() : s.setAll(ids))}>
          {all ? "Desmarcar todos" : "Marcar todos"}
        </Button>
      </CardHeader>
      <CardContent className="max-h-80 space-y-1 overflow-y-auto">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">Nenhum registro.</p>}
        {rows.map((r) => (
          <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent">
            <Checkbox checked={s.sel.has(r.id)} onCheckedChange={() => s.toggle(r.id)} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{r.main}</span>
              <span className="block truncate text-xs text-muted-foreground">{r.sub}</span>
            </span>
          </label>
        ))}
      </CardContent>
    </Card>
  );
}
