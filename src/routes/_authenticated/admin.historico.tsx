import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { listDeliveredOrders } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/historico")({
  head: () => ({ meta: [{ title: "Histórico — Painel Doce Sofia" }] }),
  component: HistoricoPage,
});

type Order = {
  id: string;
  order_number: number;
  customer_snapshot: { nome?: string; telefone?: string };
  items: Array<{ produto: string; sabor?: string; quantidade: number }>;
  total: number;
  delivered_at: string | null;
  created_at: string;
};

function fmtMoney(v: number) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function HistoricoPage() {
  const fn = useServerFn(listDeliveredOrders);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "orders", "delivered"],
    queryFn: () => fn({}),
    refetchInterval: 30_000,
  });
  const [q, setQ] = useState("");

  const orders = (data as unknown as Order[] | undefined) ?? [];

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return orders;
    return orders.filter((o) => {
      const hay = `${o.order_number} ${o.customer_snapshot?.nome ?? ""} ${o.customer_snapshot?.telefone ?? ""} ${o.delivered_at ?? ""} ${o.created_at}`.toLowerCase();
      return hay.includes(s);
    });
  }, [orders, q]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Histórico de Pedidos</h1>
        <p className="text-sm text-muted-foreground">
          Todos os pedidos entregues continuam disponíveis para consulta.
        </p>
      </div>

      <Input
        placeholder="Buscar por nome, nº, telefone ou data…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="max-w-md"
      />

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhum pedido entregue encontrado.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3">
          {filtered.map((o) => (
            <Card key={o.id}>
              <CardHeader className="flex flex-col gap-1 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <CardTitle className="font-display text-base">
                    Pedido #{o.order_number} · {o.customer_snapshot?.nome ?? "Cliente"}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Entregue em{" "}
                    {o.delivered_at
                      ? new Date(o.delivered_at).toLocaleString("pt-BR")
                      : "—"}
                    {" · "}Tel: {o.customer_snapshot?.telefone ?? "—"}
                  </p>
                </div>
                <span className="text-sm font-medium">{fmtMoney(o.total)}</span>
              </CardHeader>
              <CardContent>
                <ul className="text-sm text-muted-foreground">
                  {o.items?.map((i, idx) => (
                    <li key={idx}>
                      {i.quantidade}× {i.produto}
                      {i.sabor ? ` · ${i.sabor}` : ""}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
