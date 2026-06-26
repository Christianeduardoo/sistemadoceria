import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Printer, FileDown, ChefHat, Filter } from "lucide-react";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { listOrders, updateOrderStatus } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";

const STATUS_LABELS: Record<string, string> = {
  recebido: "Aguardando Produção",
  em_producao: "Em Produção",
  em_finalizacao: "Pronto para Retirada",
  saiu_para_entrega: "Pronto para Retirada",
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

const FILTERS = [
  { id: "todos", label: "Todos" },
  { id: "hoje", label: "Retirada Hoje" },
  { id: "amanha", label: "Retirada Amanhã" },
  { id: "semana", label: "Esta Semana" },
  { id: "atrasados", label: "Atrasados" },
  { id: "producao", label: "Em Produção" },
  { id: "prontos", label: "Prontos para Retirada" },
  { id: "entregues", label: "Entregues" },
] as const;

type FilterId = (typeof FILTERS)[number]["id"];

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
  pickup_date: string | null;
  pickup_time: string | null;
  cake_weight_kg: number | null;
  filling: string | null;
};

function fmtMoney(v: number) {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDaysStr(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtDate(s: string | null) {
  if (!s) return "—";
  const [y, m, d] = s.split("-");
  return `${d}/${m}/${y}`;
}
function fmtTime(s: string | null) {
  if (!s) return "—";
  return s.slice(0, 5);
}
function pickupTag(pickup: string | null): { label: string; cls: string } | null {
  if (!pickup) return null;
  const t = todayStr();
  const a = addDaysStr(1);
  if (pickup < t) return { label: "🔴 Atrasado", cls: "bg-red-100 text-red-700 border-red-200" };
  if (pickup === t) return { label: "🔴 Retirada Hoje", cls: "bg-red-100 text-red-700 border-red-200" };
  if (pickup === a) return { label: "🟠 Retirada Amanhã", cls: "bg-orange-100 text-orange-700 border-orange-200" };
  return { label: "🟢 Próximos Dias", cls: "bg-green-100 text-green-700 border-green-200" };
}

function OrdersPage() {
  const fetchOrders = useServerFn(listOrders);
  const updateStatus = useServerFn(updateOrderStatus);
  const qc = useQueryClient();
  const [filter, setFilter] = useState<FilterId>("todos");
  const [search, setSearch] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "orders"],
    queryFn: () => fetchOrders({}),
    refetchInterval: 15_000,
  });

  // Realtime: refresh on any order change
  useEffect(() => {
    const channel = supabase
      .channel("orders-admin")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        () => qc.invalidateQueries({ queryKey: ["admin", "orders"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  const mut = useMutation({
    mutationFn: (vars: { id: string; status: string }) =>
      updateStatus({ data: vars as never }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "orders"] });
      toast.success("Status atualizado");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const orders = (data as unknown as Order[] | undefined) ?? [];

  const filtered = useMemo(() => {
    const t = todayStr();
    const a = addDaysStr(1);
    const weekEnd = addDaysStr(7);
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      // exclude delivered from main list unless explicit filter
      if (filter !== "entregues" && o.status === "entregue") return false;
      if (filter === "hoje" && o.pickup_date !== t) return false;
      if (filter === "amanha" && o.pickup_date !== a) return false;
      if (filter === "semana" && !(o.pickup_date && o.pickup_date >= t && o.pickup_date <= weekEnd)) return false;
      if (filter === "atrasados" && !(o.pickup_date && o.pickup_date < t && o.status !== "entregue")) return false;
      if (filter === "producao" && !(o.status === "em_producao" || o.status === "recebido")) return false;
      if (filter === "prontos" && !(o.status === "em_finalizacao" || o.status === "saiu_para_entrega")) return false;
      if (filter === "entregues" && o.status !== "entregue") return false;
      if (q) {
        const hay = `${o.order_number} ${o.customer_snapshot?.nome ?? ""} ${o.customer_snapshot?.telefone ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orders, filter, search]);

  function handlePrint() {
    window.print();
  }

  async function handlePdf() {
    const list = filtered.filter((o) => o.status !== "entregue");
    if (list.length === 0) {
      toast.error("Nenhum pedido para gerar o PDF.");
      return;
    }
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 36;
    let y = margin;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.text("Doce Sofia — Produção", margin, y);
    y += 18;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Data: ${new Date().toLocaleString("pt-BR")}`, margin, y);
    doc.text(`Total de pedidos: ${list.length}`, pageW - margin, y, { align: "right" });
    y += 14;
    doc.setDrawColor(200);
    doc.line(margin, y, pageW - margin, y);
    y += 12;

    const weightCounts = new Map<string, number>();
    let totalCakes = 0;

    for (const o of list) {
      if (y > pageH - 120) {
        doc.addPage();
        y = margin;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(`Pedido #${o.order_number}`, margin, y);
      const tag = pickupTag(o.pickup_date);
      if (tag) doc.text(tag.label.replace(/^.\s/, ""), pageW - margin, y, { align: "right" });
      y += 14;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      const lines = [
        `Cliente: ${o.customer_snapshot?.nome ?? "—"}   Tel: ${o.customer_snapshot?.telefone ?? "—"}`,
        `Retirada: ${fmtDate(o.pickup_date)} às ${fmtTime(o.pickup_time)}`,
        `Peso: ${o.cake_weight_kg ?? "—"} kg   Recheio: ${o.filling ?? "—"}`,
      ];
      for (const ln of lines) {
        doc.text(ln, margin, y);
        y += 12;
      }
      if (o.items?.length) {
        for (const i of o.items) {
          const txt = `• ${i.quantidade}× ${i.produto}${i.sabor ? ` · ${i.sabor}` : ""}${i.tamanho ? ` · ${i.tamanho}` : ""}`;
          const split = doc.splitTextToSize(txt, pageW - margin * 2);
          doc.text(split, margin, y);
          y += 12 * split.length;
          totalCakes += Number(i.quantidade ?? 0);
        }
      }
      if (o.notes) {
        const split = doc.splitTextToSize(`Obs.: ${o.notes}`, pageW - margin * 2);
        doc.text(split, margin, y);
        y += 12 * split.length;
      }
      if (o.cake_weight_kg) {
        const key = `${o.cake_weight_kg} kg`;
        weightCounts.set(key, (weightCounts.get(key) ?? 0) + 1);
      }
      doc.setDrawColor(230);
      doc.line(margin, y + 2, pageW - margin, y + 2);
      y += 14;
    }

    if (y > pageH - 120) {
      doc.addPage();
      y = margin;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Resumo", margin, y);
    y += 16;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Total de pedidos: ${list.length}`, margin, y);
    y += 12;
    doc.text(`Total de bolos: ${totalCakes}`, margin, y);
    y += 12;
    for (const [k, v] of [...weightCounts.entries()].sort()) {
      doc.text(`${k} → ${v} bolo(s)`, margin, y);
      y += 12;
    }

    doc.save(`producao-${todayStr()}.pdf`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-display text-3xl text-foreground">Pedidos</h1>
          <p className="text-sm text-muted-foreground">
            Fila inteligente de produção, ordenada por data de retirada.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" /> Imprimir Lista
          </Button>
          <Button variant="outline" size="sm" onClick={handlePdf}>
            <FileDown className="mr-2 h-4 w-4" /> Gerar PDF
          </Button>
          <Button size="sm" onClick={() => setFilter("producao")}>
            <ChefHat className="mr-2 h-4 w-4" /> Lista da Cozinha
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Filter className="h-4 w-4 text-muted-foreground" />
        {FILTERS.map((f) => (
          <Button
            key={f.id}
            size="sm"
            variant={filter === f.id ? "default" : "outline"}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
        <Input
          placeholder="Buscar nº, nome, telefone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="ml-auto w-full sm:w-64"
        />
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Nenhum pedido nessa visão.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 print:gap-2">
          {filtered.map((o) => {
            const tag = pickupTag(o.pickup_date);
            return (
              <Card key={o.id} className="print:border print:shadow-none">
                <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="font-display text-lg">
                        Pedido #{o.order_number}
                      </CardTitle>
                      {tag && (
                        <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${tag.cls}`}>
                          {tag.label}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Encomendado em {new Date(o.created_at).toLocaleString("pt-BR")}
                    </p>
                    <p className="text-sm">
                      <span className="font-medium">{o.customer_snapshot?.nome ?? "Cliente"}</span>
                      {" · "}
                      {o.customer_snapshot?.telefone ?? "—"}
                    </p>
                    <p className="text-sm">
                      <span className="font-medium">Retirada:</span> {fmtDate(o.pickup_date)} às {fmtTime(o.pickup_time)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 print:hidden">
                    <Badge variant={STATUS_VARIANTS[o.status] ?? "default"}>
                      {STATUS_LABELS[o.status] ?? o.status}
                    </Badge>
                    <Select
                      value={o.status}
                      onValueChange={(v) => mut.mutate({ id: o.id, status: v })}
                    >
                      <SelectTrigger className="w-52">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="recebido">Aguardando Produção</SelectItem>
                        <SelectItem value="em_producao">Em Produção</SelectItem>
                        <SelectItem value="em_finalizacao">Pronto para Retirada</SelectItem>
                        <SelectItem value="entregue">Entregue</SelectItem>
                        <SelectItem value="cancelado">Cancelado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <span className="font-medium">Peso:</span> {o.cake_weight_kg ?? "—"} kg
                    </div>
                    <div>
                      <span className="font-medium">Recheio:</span> {o.filling ?? "—"}
                    </div>
                  </div>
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
                    <span className="text-muted-foreground">Total</span>
                    <span className="text-right font-medium">{fmtMoney(o.total)}</span>
                  </div>
                  {o.notes ? (
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">Obs.:</span> {o.notes}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
