import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getProductionSettings,
  updateProductionSettings,
} from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/producao")({
  head: () => ({ meta: [{ title: "Produção — Painel Doce Sofia" }] }),
  component: ProductionSettingsPage,
});

const DOW_LABELS = [
  "Domingo",
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
];

type Form = {
  morning_slots: string;
  afternoon_slots: string;
  morning_limit: number;
  afternoon_limit: number;
  per_slot_limit: number;
  sunday_production_blocked: boolean;
  sunday_cutoff_dow: number;
  sunday_cutoff_time: string;
};

function ProductionSettingsPage() {
  const getSettings = useServerFn(getProductionSettings);
  const saveSettings = useServerFn(updateProductionSettings);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["admin", "production-settings"],
    queryFn: () => getSettings({}),
  });

  const [form, setForm] = useState<Form | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      morning_slots: (data.morning_slots ?? []).join(", "),
      afternoon_slots: (data.afternoon_slots ?? []).join(", "),
      morning_limit: data.morning_limit ?? 15,
      afternoon_limit: data.afternoon_limit ?? 25,
      per_slot_limit: data.per_slot_limit ?? 4,
      sunday_production_blocked: data.sunday_production_blocked ?? true,
      sunday_cutoff_dow: data.sunday_cutoff_dow ?? 6,
      sunday_cutoff_time: data.sunday_cutoff_time ?? "15:00",
    });
  }, [data]);

  const mut = useMutation({
    mutationFn: (payload: Form) => {
      const parse = (s: string) =>
        s
          .split(/[,\s]+/)
          .map((t) => t.trim())
          .filter(Boolean);
      return saveSettings({
        data: {
          morning_slots: parse(payload.morning_slots),
          afternoon_slots: parse(payload.afternoon_slots),
          morning_limit: Number(payload.morning_limit),
          afternoon_limit: Number(payload.afternoon_limit),
          per_slot_limit: Number(payload.per_slot_limit),
          sunday_production_blocked: payload.sunday_production_blocked,
          sunday_cutoff_dow: Number(payload.sunday_cutoff_dow),
          sunday_cutoff_time: payload.sunday_cutoff_time,
        } as never,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "production-settings"] });
      toast.success("Configurações de produção atualizadas");
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (isLoading || !form) {
    return <p className="text-sm text-muted-foreground">Carregando…</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl text-foreground">Produção</h1>
        <p className="text-sm text-muted-foreground">
          Configure a capacidade diária de bolos, horários disponíveis e o prazo de
          domingo. Mudanças se aplicam imediatamente ao chatbot.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Período da manhã</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Horários (separe por vírgula)</Label>
            <Input
              value={form.morning_slots}
              onChange={(e) =>
                setForm({ ...form, morning_slots: e.target.value })
              }
              placeholder="09:00, 10:00, 11:00, 12:00"
            />
          </div>
          <div className="space-y-2">
            <Label>Limite total de bolos da manhã</Label>
            <Input
              type="number"
              min={1}
              value={form.morning_limit}
              onChange={(e) =>
                setForm({ ...form, morning_limit: Number(e.target.value) })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Período da tarde</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Horários (separe por vírgula)</Label>
            <Input
              value={form.afternoon_slots}
              onChange={(e) =>
                setForm({ ...form, afternoon_slots: e.target.value })
              }
              placeholder="14:00, 15:00, 16:00, 17:00, 18:00"
            />
          </div>
          <div className="space-y-2">
            <Label>Limite total de bolos da tarde</Label>
            <Input
              type="number"
              min={1}
              value={form.afternoon_limit}
              onChange={(e) =>
                setForm({ ...form, afternoon_limit: Number(e.target.value) })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Limite por horário</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="max-w-xs space-y-2">
            <Label>Máximo de bolos em um único horário</Label>
            <Input
              type="number"
              min={1}
              value={form.per_slot_limit}
              onChange={(e) =>
                setForm({ ...form, per_slot_limit: Number(e.target.value) })
              }
            />
            <p className="text-xs text-muted-foreground">
              Ao atingir esse número, o horário é ocultado para novos clientes.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Domingo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-md border border-border p-3">
            <div>
              <Label className="text-sm">Bloquear produção aos domingos</Label>
              <p className="text-xs text-muted-foreground">
                Quando ativo, pedidos para retirada no domingo só são aceitos até o
                prazo abaixo (produção feita no sábado).
              </p>
            </div>
            <Switch
              checked={form.sunday_production_blocked}
              onCheckedChange={(v) =>
                setForm({ ...form, sunday_production_blocked: v })
              }
            />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Dia limite para pedidos de domingo</Label>
              <Select
                value={String(form.sunday_cutoff_dow)}
                onValueChange={(v) =>
                  setForm({ ...form, sunday_cutoff_dow: Number(v) })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOW_LABELS.map((label, i) => (
                    <SelectItem key={i} value={String(i)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Horário limite (HH:MM)</Label>
              <Input
                value={form.sunday_cutoff_time}
                onChange={(e) =>
                  setForm({ ...form, sunday_cutoff_time: e.target.value })
                }
                placeholder="15:00"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={() => mut.mutate(form)}
          disabled={mut.isPending}
        >
          {mut.isPending ? "Salvando…" : "Salvar configurações"}
        </Button>
      </div>
    </div>
  );
}
