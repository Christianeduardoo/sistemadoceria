import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { listOrders, updateOrderStatus } from "@/lib/admin.functions";

const STATUS_LABELS: Record<string, string> = {
  recebido: "Recebido",
  em_producao: "Em produção",
  em_finalizacao: "Em finalização",
  saiu_para_entrega: "Saiu para entrega",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  recebido: "secondary",
  em_producao: "default",
  em_finalizacao: "default",
  saiu_para_entrega: "default",
  entregue: "outline",
  cancelado: "destructive",
};

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({ meta: [{ title: "Pedidos — Painel Doce Sofia" }] }),
  component: OrdersPage,
});

type Order = {
  id: string;
  order_number: number;
  customer_snapshot: { nome?: string; telefone?: string };
  items: Array<{
    produto: string;
    sabor?: string;
    tamanho?: string;
    quantidade: number;
    preco_unitario: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  total: number;
  payment_method: string | null;
  delivery_address: string | null;
  status: string;
  notes: string | null;
  created_at: string;
};

function fmtMoney(v: number) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function OrdersPage() {
  const fetchOrders = useServerFn(listOrders);
  const updateStatus = useServerFn(updateOrderStatus);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => fetchOrders({}),
    refetchInterval: 10_000,
  });
  const mut = useMutation({
    mutationFn: (vars: { id: string; status: string }) =>
      updateStatus({ data: vars as never }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      toast.success("Status atualizado");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Pedidos</h1>
        <p className="text-sm text-muted-foreground">
          Acompanhe e atualize o status de produção e entrega.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : !data || data.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhum pedido por enquanto.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {(data as unknown as Order[]).map((o) => (
            <Card key={o.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
                <div>
                  <CardTitle className="font-display text-lg">
                    Pedido #{o.order_number}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {new Date(o.created_at).toLocaleString("pt-BR")} ·{" "}
                    {o.customer_snapshot?.nome ?? "Cliente"} ·{" "}
                    {o.customer_snapshot?.telefone ?? "—"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={STATUS_VARIANTS[o.status] ?? "default"}>
                    {STATUS_LABELS[o.status] ?? o.status}
                  </Badge>
                  <Select
                    value={o.status}
                    onValueChange={(v) => mut.mutate({ id: o.id, status: v })}
                  >
                    <SelectTrigger className="w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-1 text-sm">
                  {o.items?.map((i, idx) => (
                    <li key={idx} className="flex justify-between gap-3">
                      <span>
                        {i.quantidade}× {i.produto}
                        {i.sabor ? ` · ${i.sabor}` : ""}
                        {i.tamanho ? ` · ${i.tamanho}` : ""}
                      </span>
                      <span className="text-muted-foreground">
                        {fmtMoney(i.preco_unitario * i.quantidade)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="grid grid-cols-2 gap-y-0.5 border-t border-border pt-2 text-xs">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="text-right">{fmtMoney(o.subtotal)}</span>
                  <span className="text-muted-foreground">Taxa de entrega</span>
                  <span className="text-right">{fmtMoney(o.delivery_fee)}</span>
                  <span className="font-medium">Total</span>
                  <span className="text-right font-medium">{fmtMoney(o.total)}</span>
                </div>
                {o.delivery_address ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Entrega:</span>{" "}
                    {o.delivery_address}
                  </p>
                ) : null}
                {o.payment_method ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Pagamento:</span>{" "}
                    {o.payment_method}
                  </p>
                ) : null}
                {o.notes ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Obs.:</span> {o.notes}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
