import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Headset, Send, CheckCircle2, RotateCcw, UserRoundCheck } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  endHandoff,
  getThreadFull,
  listHandoffQueue,
  returnToBot,
  sendAgentMessage,
  takeHandoff,
} from "@/lib/handoff.functions";

export const Route = createFileRoute("/_authenticated/admin/atendimentos")({
  component: AtendimentosPage,
});

type QueueRow = {
  id: string;
  title: string;
  customer_name: string | null;
  customer_phone: string | null;
  handoff_status: "aguardando" | "em_atendimento" | string;
  handoff_requested_at: string | null;
  assigned_agent_name: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
};

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s`;
  if (diff < 3600) return `${Math.floor(diff / 60)}min`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return new Date(iso).toLocaleDateString("pt-BR");
}

function StatusBadge({ s }: { s: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    aguardando: { label: "Aguardando", cls: "bg-amber-100 text-amber-800 animate-pulse" },
    em_atendimento: { label: "Em Atendimento", cls: "bg-emerald-100 text-emerald-800" },
    finalizado: { label: "Finalizado", cls: "bg-zinc-200 text-zinc-700" },
    retornado_bot: { label: "Retornado ao Chatbot", cls: "bg-blue-100 text-blue-800" },
    bot: { label: "Bot", cls: "bg-zinc-100 text-zinc-600" },
  };
  const m = map[s] ?? { label: s, cls: "bg-zinc-100 text-zinc-700" };
  return <Badge className={cn("font-normal", m.cls)}>{m.label}</Badge>;
}

function AtendimentosPage() {
  const queryClient = useQueryClient();
  const listFn = useServerFn(listHandoffQueue);
  const queueQ = useQuery({
    queryKey: ["handoff-queue"],
    queryFn: () => listFn(),
    refetchInterval: 10000,
  });

  // Realtime invalidation on any thread change
  useEffect(() => {
    const ch = supabase
      .channel("admin-handoff")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_threads" },
        () => queryClient.invalidateQueries({ queryKey: ["handoff-queue"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [queryClient]);

  const queue = (queueQ.data ?? []) as QueueRow[];
  const aguardando = queue.filter((q) => q.handoff_status === "aguardando").length;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedId && queue.length > 0) setSelectedId(queue[0].id);
  }, [queue, selectedId]);

  return (
    <div className="flex h-[calc(100dvh-160px)] min-h-[480px] flex-col gap-4">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 sm:flex sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-xl sm:text-2xl">Atendimentos</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Fila e conversas em andamento.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Headset className="h-5 w-5 text-muted-foreground" />
          <span className="text-sm">
            <strong>{aguardando}</strong> aguardando
          </span>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-4">
        <aside
          className={cn(
            "col-span-12 min-h-0 overflow-y-auto rounded-lg border border-border bg-card md:col-span-4",
            selectedId && "hidden md:block",
          )}
        >
          {queue.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              Nenhum atendimento na fila no momento.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {queue.map((t) => (
                <li key={t.id}>
                  <button
                    onClick={() => setSelectedId(t.id)}
                    className={cn(
                      "flex w-full flex-col gap-1 px-4 py-3 text-left text-sm transition hover:bg-accent",
                      selectedId === t.id && "bg-accent",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">
                        {t.customer_name || t.customer_phone || "Cliente sem nome"}
                      </span>
                      <StatusBadge s={t.handoff_status} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="truncate">{t.customer_phone || "—"}</span>
                      <span className="shrink-0">{timeAgo(t.handoff_requested_at)}</span>
                    </div>
                    {t.last_message_preview ? (
                      <p className="truncate text-xs text-muted-foreground">
                        {t.last_message_preview}
                      </p>
                    ) : null}
                    {t.assigned_agent_name ? (
                      <p className="text-[10px] text-muted-foreground">
                        Atendente: {t.assigned_agent_name}
                      </p>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section
          className={cn(
            "col-span-12 min-h-0 rounded-lg border border-border bg-card md:col-span-8",
            !selectedId && "hidden md:block",
          )}
        >
          {selectedId ? (
            <ConversationPanel threadId={selectedId} onBack={() => setSelectedId(null)} />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Selecione uma conversa.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function ConversationPanel({ threadId, onBack }: { threadId: string; onBack?: () => void }) {
  const queryClient = useQueryClient();
  const getFull = useServerFn(getThreadFull);
  const takeFn = useServerFn(takeHandoff);
  const sendFn = useServerFn(sendAgentMessage);
  const endFn = useServerFn(endHandoff);
  const returnFn = useServerFn(returnToBot);

  const dataQ = useQuery({
    queryKey: ["thread-full", threadId],
    queryFn: () => getFull({ data: { threadId } }),
  });

  // Realtime: refetch on new messages or thread updates
  useEffect(() => {
    const ch = supabase
      .channel(`admin-thread:${threadId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `thread_id=eq.${threadId}` },
        () => queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] }),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "chat_threads", filter: `id=eq.${threadId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] });
          queryClient.invalidateQueries({ queryKey: ["handoff-queue"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [threadId, queryClient]);

  const take = useMutation({
    mutationFn: () => takeFn({ data: { threadId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] });
      queryClient.invalidateQueries({ queryKey: ["handoff-queue"] });
    },
  });
  const end = useMutation({
    mutationFn: () => endFn({ data: { threadId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] });
      queryClient.invalidateQueries({ queryKey: ["handoff-queue"] });
    },
  });
  const back = useMutation({
    mutationFn: () => returnFn({ data: { threadId } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] });
      queryClient.invalidateQueries({ queryKey: ["handoff-queue"] });
    },
  });

  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: (t: string) => sendFn({ data: { threadId, text: t } }),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({ queryKey: ["thread-full", threadId] });
    },
  });

  const scrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [dataQ.data?.messages?.length]);

  if (dataQ.isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Carregando…
      </div>
    );
  }
  if (!dataQ.data) return null;

  const { thread, messages, customer, orders } = dataQ.data;
  const status = (thread as { handoff_status: string }).handoff_status;
  const phone = (thread as { customer_phone: string | null }).customer_phone;
  const canTake = status === "aguardando";
  const isActive = status === "em_atendimento";

  return (
    <div className="grid h-full grid-cols-12">
      <div className="col-span-12 flex h-full min-h-0 flex-col md:col-span-8">
        <header className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2 border-b border-border px-3 py-3 sm:flex sm:items-center sm:justify-between sm:px-4">
          {onBack ? (
            <Button size="sm" variant="ghost" className="md:hidden min-h-11" onClick={onBack} aria-label="Voltar">
              ←
            </Button>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-medium">
              <span className="truncate">{(thread as { customer_name: string | null }).customer_name || phone || "Cliente"}</span>
              <StatusBadge s={status} />
            </div>
            <p className="truncate text-xs text-muted-foreground">{phone || "Telefone não informado"}</p>
          </div>
          <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-1">
            {canTake ? (
              <Button size="sm" onClick={() => take.mutate()} disabled={take.isPending}>
                <UserRoundCheck className="h-4 w-4" /> Assumir Atendimento
              </Button>
            ) : null}
            {isActive ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => back.mutate()}
                  disabled={back.isPending}
                >
                  <RotateCcw className="h-4 w-4" /> Retornar ao Chatbot
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => end.mutate()}
                  disabled={end.isPending}
                >
                  <CheckCircle2 className="h-4 w-4" /> Finalizar
                </Button>
              </>
            ) : null}
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-4 text-sm">
          {messages.map((m) => {
            const isUser = m.role === "user";
            const parts = (m.parts as Array<{ type: string; text?: string; agent?: boolean }>) ?? [];
            const text = parts.find((p) => p.type === "text")?.text ?? "";
            const agent = parts.some((p) => p.agent);
            if (!text) return null;
            return (
              <div
                key={m.id}
                className={cn(
                  "flex",
                  isUser ? "justify-start" : "justify-end",
                )}
              >
                <div
                  className={cn(
                    "max-w-[75%] whitespace-pre-wrap rounded-lg px-3 py-2",
                    isUser
                      ? "bg-muted text-foreground"
                      : agent
                        ? "bg-emerald-600 text-white"
                        : "bg-primary text-primary-foreground",
                  )}
                >
                  {!isUser && agent ? (
                    <div className="text-[10px] uppercase tracking-wide opacity-80">
                      Atendente
                    </div>
                  ) : null}
                  {text}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-border px-4 py-3">
          <div className="flex gap-2">
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                isActive
                  ? "Digite sua mensagem para o cliente…"
                  : "Assuma o atendimento para responder."
              }
              disabled={!isActive || send.isPending}
              rows={2}
              className="resize-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && text.trim() && isActive) {
                  e.preventDefault();
                  send.mutate(text.trim());
                }
              }}
            />
            <Button
              onClick={() => text.trim() && send.mutate(text.trim())}
              disabled={!isActive || !text.trim() || send.isPending}
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <aside className="col-span-12 hidden border-l border-border md:col-span-4 md:block">
        <div className="space-y-4 p-4 text-sm">
          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Cliente
            </h3>
            {customer ? (
              <div className="space-y-0.5">
                <div>{customer.name || "—"}</div>
                <div className="text-xs text-muted-foreground">{customer.phone}</div>
                {customer.address ? (
                  <div className="text-xs text-muted-foreground">{customer.address}</div>
                ) : null}
                {customer.preferences ? (
                  <div className="text-xs text-muted-foreground">
                    Pref.: {customer.preferences}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">
                Cliente ainda não cadastrado.
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Pedidos recentes
            </h3>
            {orders.length === 0 ? (
              <div className="text-xs text-muted-foreground">Sem pedidos.</div>
            ) : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li key={o.order_number} className="rounded border border-border p-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">#{o.order_number}</span>
                      <span>{o.status}</span>
                    </div>
                    <div className="text-muted-foreground">
                      {Number(o.total).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                      {o.pickup_date ? ` • Retira ${o.pickup_date} ${o.pickup_time ?? ""}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
