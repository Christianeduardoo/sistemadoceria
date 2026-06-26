import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ShoppingBag, Users, DollarSign, ChefHat, Cake, Package, Clock } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getDashboardStats } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Painel Doce Sofia" }] }),
  component: DashboardPage,
});

const STATUS_LABELS: Record<string, string> = {
  recebido: "Recebido",
  em_producao: "Em produção",
  em_finalizacao: "Em finalização",
  saiu_para_entrega: "Saiu para entrega",
};

const BRL = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function DashboardPage() {
  const fetchStats = useServerFn(getDashboardStats);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => fetchStats(),
    refetchInterval: 30_000,
  });

  if (isLoading || !data) {
    return <p className="text-sm text-muted-foreground">Carregando métricas…</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Dashboard</h1>
        <p className="text-sm text-muted-foreground">
          Visão geral da operação em tempo real.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pedidos hoje"
          value={String(data.pedidosHoje)}
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <StatCard
          label="Faturamento hoje"
          value={BRL(data.faturamentoHoje)}
          icon={<DollarSign className="h-4 w-4" />}
        />
        <StatCard
          label="Clientes cadastrados"
          value={String(data.totalClientes)}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Em produção"
          value={String(data.pedidosEmProducao ?? 0)}
          icon={<ChefHat className="h-4 w-4" />}
        />
        <StatCard
          label="🎂 Bolos para hoje"
          value={String(data.bolosHoje ?? 0)}
          icon={<Cake className="h-4 w-4" />}
        />
        <StatCard
          label="📦 Retiradas hoje"
          value={String(data.retiradasHoje ?? 0)}
          icon={<Package className="h-4 w-4" />}
        />
        <StatCard
          label="⏰ Próxima retirada"
          value={
            data.proximaRetirada
              ? `${data.proximaRetirada.date?.split("-").reverse().join("/") ?? ""} ${data.proximaRetirada.time ?? ""}`.trim() || "—"
              : "—"
          }
          icon={<Clock className="h-4 w-4" />}
        />
      </div>


      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Status da produção</CardTitle>
          </CardHeader>
          <CardContent>
            {Object.keys(data.producao).length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pedido em aberto.</p>
            ) : (
              <ul className="space-y-2">
                {Object.entries(data.producao).map(([status, count]) => (
                  <li key={status} className="flex items-center justify-between text-sm">
                    <span>{STATUS_LABELS[status] ?? status}</span>
                    <Badge variant="secondary">{count as number}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-lg">Produtos mais vendidos</CardTitle>
          </CardHeader>
          <CardContent>
            {data.topProdutos.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Ainda sem vendas registradas.
              </p>
            ) : (
              <ul className="space-y-2">
                {data.topProdutos.map((p) => (
                  <li key={p.nome} className="flex items-center justify-between text-sm">
                    <span className="truncate">{p.nome}</span>
                    <span className="flex items-center gap-3 text-xs text-muted-foreground">
                      <span>{p.quantidade} un.</span>
                      <span className="font-medium text-foreground">
                        {BRL(p.receita)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-xs font-medium text-muted-foreground">
          {label}
        </CardTitle>
        <span className="text-muted-foreground">{icon}</span>
      </CardHeader>
      <CardContent>
        <div className="font-display text-2xl text-foreground">{value}</div>
      </CardContent>
    </Card>
  );
}
