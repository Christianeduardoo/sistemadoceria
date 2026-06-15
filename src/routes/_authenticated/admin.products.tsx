import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  deleteProduct,
  listAllProducts,
  upsertProduct,
} from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/products")({
  head: () => ({ meta: [{ title: "Produtos — Painel Doce Sofia" }] }),
  component: ProductsPage,
});

type Product = {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  flavors: string[];
  sizes: string[];
  weight: string | null;
  available: boolean;
  image_url: string | null;
};

function emptyProduct(): Partial<Product> {
  return {
    name: "",
    category: "Bolos",
    description: "",
    price: 0,
    flavors: [],
    sizes: [],
    weight: "",
    available: true,
    image_url: "",
  };
}

function ProductsPage() {
  const fetchProducts = useServerFn(listAllProducts);
  const upsert = useServerFn(upsertProduct);
  const remove = useServerFn(deleteProduct);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "products"],
    queryFn: () => fetchProducts({}),
  });
  const [editing, setEditing] = useState<Partial<Product> | null>(null);

  const save = useMutation({
    mutationFn: (p: Partial<Product>) => {
      const name = (p.name ?? "").trim();
      if (!name) {
        throw new Error("Por favor, informe o nome do produto antes de salvar.");
      }
      const rawImg = (p.image_url ?? "").toString().trim();
      const image_url = rawImg === "" ? null : rawImg;
      const payload = { ...p, name, image_url };
      return upsert({ data: payload as never });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
      toast.success("Produto salvo");
      setEditing(null);
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const del = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "products"] });
      toast.success("Produto removido");
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-foreground">Produtos</h1>
          <p className="text-sm text-muted-foreground">
            Gerencie o cardápio que a Sofia oferece aos clientes.
          </p>
        </div>
        <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
          <DialogTrigger asChild>
            <Button onClick={() => setEditing(emptyProduct())}>
              <Plus className="h-4 w-4" />
              Novo produto
            </Button>
          </DialogTrigger>
          <ProductDialog
            value={editing}
            onChange={setEditing}
            onSave={(p) => save.mutate(p)}
            saving={save.isPending}
          />
        </Dialog>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {(data ?? []).map((p) => (
            <Card key={p.id}>
              <CardHeader className="flex flex-row items-start justify-between space-y-0">
                <div>
                  <CardTitle className="font-display text-base">{p.name}</CardTitle>
                  <p className="text-xs text-muted-foreground">{p.category}</p>
                </div>
                <Badge variant={p.available ? "default" : "outline"}>
                  {p.available ? "Disponível" : "Indisponível"}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {p.description ? (
                  <p className="text-xs text-muted-foreground">{p.description}</p>
                ) : null}
                <div className="text-base font-medium text-primary">
                  {Number(p.price).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })}
                </div>
                {p.flavors?.length ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Sabores:</span>{" "}
                    {p.flavors.join(", ")}
                  </p>
                ) : null}
                {p.sizes?.length ? (
                  <p className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Tamanhos:</span>{" "}
                    {p.sizes.join(", ")}
                  </p>
                ) : null}
                <div className="flex gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEditing(p as Partial<Product>)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (confirm(`Excluir ${p.name}?`)) del.mutate(p.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductDialog({
  value,
  onChange,
  onSave,
  saving,
}: {
  value: Partial<Product> | null;
  onChange: (v: Partial<Product> | null) => void;
  onSave: (v: Partial<Product>) => void;
  saving: boolean;
}) {
  if (!value) return null;
  const set = (patch: Partial<Product>) => onChange({ ...value, ...patch });
  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>{value.id ? "Editar produto" : "Novo produto"}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5 col-span-2">
            <Label>Nome</Label>
            <Input value={value.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria</Label>
            <Input
              value={value.category ?? ""}
              onChange={(e) => set({ category: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Preço (R$)</Label>
            <Input
              type="number"
              step="0.01"
              value={value.price ?? 0}
              onChange={(e) => set({ price: Number(e.target.value) })}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Descrição</Label>
          <Textarea
            value={value.description ?? ""}
            onChange={(e) => set({ description: e.target.value })}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Sabores (separe por vírgula)</Label>
            <Input
              value={(value.flavors ?? []).join(", ")}
              onChange={(e) =>
                set({
                  flavors: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Tamanhos (separe por vírgula)</Label>
            <Input
              value={(value.sizes ?? []).join(", ")}
              onChange={(e) =>
                set({
                  sizes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                })
              }
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Peso</Label>
          <Input
            value={value.weight ?? ""}
            onChange={(e) => set({ weight: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label>URL da imagem (opcional)</Label>
          <Input
            type="url"
            placeholder="https://… (deixe em branco para usar imagem padrão)"
            value={value.image_url ?? ""}
            onChange={(e) => set({ image_url: e.target.value })}
          />
        </div>
        <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
          <Label className="text-sm">Disponível no cardápio</Label>
          <Switch
            checked={value.available ?? true}
            onCheckedChange={(c) => set({ available: c })}
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="ghost" onClick={() => onChange(null)}>
          Cancelar
        </Button>
        <Button onClick={() => onSave(value)} disabled={saving}>
          {saving ? "Salvando…" : "Salvar"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
