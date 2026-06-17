import { createFileRoute, notFound, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Send, Headset } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { getHandoffStatus, requestHandoff } from "@/lib/handoff.functions";

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputSubmit,
  PromptInputFooter,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import {
  Tool,
  ToolHeader,
  ToolContent,
  ToolInput,
  ToolOutput,
} from "@/components/ai-elements/tool";
import { Button } from "@/components/ui/button";
import { SofiaLogo } from "@/components/sofia-logo";
import { getThreadMessages } from "@/lib/chat.functions";

export const Route = createFileRoute("/chat/$threadId")({
  component: ChatThread,
});

type CakeOrder = {
  sucesso?: boolean;
  numero_pedido?: number | string;
  cliente?: { nome?: string; telefone?: string };
  bolo?: {
    tipo?: string;
    peso_kg?: number;
    sabores?: string;
    recheio?: string;
    decoracao?: string;
  };
  retirada?: { data?: string; horario?: string; local?: string };
  valor_total?: number;
  sinal_necessario?: boolean;
  valor_sinal?: number;
  forma_pagamento?: string | null;
  observacoes?: string | null;
  status?: string;
};

const BRL = (v: unknown) =>
  Number(v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function fmtDate(d?: string) {
  if (!d) return "";
  const [y, m, day] = d.split("-");
  return day && m && y ? `${day}/${m}/${y}` : d;
}

function OrderSummary({ data }: { data: Record<string, unknown> }) {
  const d = data as CakeOrder;
  if (!d?.sucesso) return null;
  return (
    <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
      <div className="font-display text-base font-semibold text-primary">
        Pedido #{String(d.numero_pedido)} 🍰
      </div>
      <div className="mt-2 space-y-1">
        {d.cliente?.nome ? <div><span className="text-muted-foreground">Cliente: </span>{d.cliente.nome}</div> : null}
        {d.bolo?.tipo ? <div><span className="text-muted-foreground">Bolo: </span>{d.bolo.tipo}</div> : null}
        {d.bolo?.peso_kg ? <div><span className="text-muted-foreground">Peso: </span>{d.bolo.peso_kg} kg</div> : null}
        {d.bolo?.sabores ? <div><span className="text-muted-foreground">Sabores: </span>{d.bolo.sabores}</div> : null}
        {d.bolo?.recheio ? <div><span className="text-muted-foreground">Recheio: </span>{d.bolo.recheio}</div> : null}
        {d.bolo?.decoracao ? <div><span className="text-muted-foreground">Decoração: </span>{d.bolo.decoracao}</div> : null}
        {d.retirada?.data ? (
          <div>
            <span className="text-muted-foreground">Retirada: </span>
            {fmtDate(d.retirada.data)} às {d.retirada.horario} (retirada na loja)
          </div>
        ) : null}
        <div><span className="text-muted-foreground">Valor total: </span><strong>{BRL(d.valor_total)}</strong></div>
        {d.sinal_necessario ? (
          <div className="text-amber-700">
            <span className="text-muted-foreground">Sinal (50%): </span>
            <strong>{BRL(d.valor_sinal)}</strong>
          </div>
        ) : null}
        <div><span className="text-muted-foreground">Status: </span>{d.status}</div>
      </div>
    </div>
  );
}

function buildOrderMessage(d: CakeOrder, audience: "cliente" | "loja") {
  const lines: string[] = [];
  lines.push(
    audience === "loja"
      ? `🍰 *Nova encomenda #${d.numero_pedido}* — Doce Sofia`
      : `Olá! Resumo da minha encomenda *#${d.numero_pedido}* na Doce Sofia 🍰`,
    "",
  );
  if (d.cliente?.nome) lines.push(`*Cliente:* ${d.cliente.nome}`);
  if (d.cliente?.telefone) lines.push(`*Telefone:* ${d.cliente.telefone}`);
  lines.push("", "*Bolo:*");
  if (d.bolo?.tipo) lines.push(`• Tipo: ${d.bolo.tipo}`);
  if (d.bolo?.peso_kg) lines.push(`• Peso: ${d.bolo.peso_kg} kg`);
  if (d.bolo?.sabores) lines.push(`• Sabores: ${d.bolo.sabores}`);
  if (d.bolo?.recheio) lines.push(`• Recheio: ${d.bolo.recheio}`);
  if (d.bolo?.decoracao) lines.push(`• Decoração: ${d.bolo.decoracao}`);
  if (d.retirada?.data)
    lines.push("", `*Retirada na loja:* ${fmtDate(d.retirada.data)} às ${d.retirada.horario}`);
  lines.push("", `*Valor total: ${BRL(d.valor_total)}*`);
  if (d.sinal_necessario) lines.push(`Sinal (50%): ${BRL(d.valor_sinal)}`);
  if (d.forma_pagamento) lines.push(`Pagamento: ${d.forma_pagamento}`);
  if (d.observacoes) lines.push(`Obs.: ${d.observacoes}`);
  return lines.join("\n");
}

function waLink(phoneDigits: string | undefined, text: string) {
  const t = encodeURIComponent(text);
  return phoneDigits ? `https://wa.me/${phoneDigits}?text=${t}` : `https://wa.me/?text=${t}`;
}

function WhatsappLink({ data }: { data: Record<string, unknown> }) {
  const d = data as CakeOrder;
  if (!d?.sucesso) return null;
  const storeRaw = (import.meta.env.VITE_STORE_WHATSAPP as string | undefined) ?? "";
  const storePhone = storeRaw.replace(/\D/g, "");
  const clientPhone = (d.cliente?.telefone ?? "").replace(/\D/g, "");
  const clientMsg = buildOrderMessage(d, "cliente");
  const storeMsg = buildOrderMessage(d, "loja");
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <a
        href={waLink(clientPhone, clientMsg)}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 rounded-md bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
      >
        Enviar resumo ao cliente
      </a>
      {storePhone ? (
        <a
          href={waLink(storePhone, storeMsg)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-[#25D366] px-3 py-1.5 text-xs font-medium text-[#128C7E] hover:bg-[#25D366]/10"
        >
          Enviar para a loja
        </a>
      ) : null}
    </div>
  );
}

function ChatThread() {
  const { threadId } = useParams({ from: "/chat/$threadId" });
  const fetchMessages = useServerFn(getThreadMessages);

  const initial = useQuery({
    queryKey: ["thread", threadId],
    queryFn: () => fetchMessages({ data: { threadId } }),
  });

  if (initial.isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Carregando conversa...
      </div>
    );
  }
  if (!initial.data) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Conversa não encontrada.
      </div>
    );
  }
  return <ChatWindow threadId={threadId} initialMessages={initial.data.messages as UIMessage[]} />;
}

function ChatWindow({
  threadId,
  initialMessages,
}: {
  threadId: string;
  initialMessages: UIMessage[];
}) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: { threadId },
      }),
    [threadId],
  );

  const { messages, sendMessage, status, setMessages } = useChat({
    id: threadId,
    messages: initialMessages,
    transport,
  });

  const queryClient = useQueryClient();
  const requestHandoffFn = useServerFn(requestHandoff);
  const getHandoff = useServerFn(getHandoffStatus);

  const handoffQuery = useQuery({
    queryKey: ["handoff-status", threadId],
    queryFn: () => getHandoff({ data: { threadId } }),
    refetchInterval: 8000,
  });
  const handoffStatus = handoffQuery.data?.handoff_status ?? "bot";
  const handoffActive = handoffStatus === "aguardando" || handoffStatus === "em_atendimento";
  const agentName = handoffQuery.data?.assigned_agent_name;
  const waitingTooLong =
    handoffStatus === "aguardando" &&
    handoffQuery.data?.handoff_requested_at &&
    Date.now() - new Date(handoffQuery.data.handoff_requested_at).getTime() > 3 * 60 * 1000;

  // Realtime: receive agent messages for this thread
  useEffect(() => {
    const channel = supabase
      .channel(`thread:${threadId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "chat_messages", filter: `thread_id=eq.${threadId}` },
        (payload) => {
          const row = payload.new as { id: string; role: string; parts: unknown };
          // Only inject assistant agent messages we don't already have
          if (row.role !== "assistant") return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === row.id)) return prev;
            const parts = Array.isArray(row.parts) ? row.parts : [];
            const isAgent = parts.some(
              (p) => typeof p === "object" && p !== null && (p as { agent?: boolean }).agent,
            );
            if (!isAgent) return prev;
            return [
              ...prev,
              { id: row.id, role: "assistant", parts: parts as never } as UIMessage,
            ];
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "chat_threads", filter: `id=eq.${threadId}` },
        () => {
          queryClient.invalidateQueries({ queryKey: ["handoff-status", threadId] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [threadId, setMessages, queryClient]);

  async function handleRequestHandoff() {
    try {
      await requestHandoffFn({ data: { threadId } });
      toast.success("Solicitação enviada — uma atendente vai assumir em instantes.");
      queryClient.invalidateQueries({ queryKey: ["handoff-status", threadId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao solicitar atendente.");
    }
  }

  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, [threadId, status]);

  const isLoading = status === "submitted" || status === "streaming";

  async function handleSubmit(
    message: { text?: string },
    e?: React.FormEvent,
  ) {
    e?.preventDefault();
    const text = (message?.text ?? input).trim();
    if (!text || isLoading) return;
    setInput("");
    await sendMessage({ text });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Conversation className="flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? <EmptyState onPick={(t) => setInput(t)} /> : null}
          {messages.map((m) => (
            <Message key={m.id} from={m.role}>
              <MessageContent>
                {m.parts.map((part, i) => {
                  if (part.type === "text") {
                    return m.role === "assistant" ? (
                      <MessageResponse key={i}>{part.text}</MessageResponse>
                    ) : (
                      <p key={i} className="whitespace-pre-wrap">{part.text}</p>
                    );
                  }
                  if (part.type?.startsWith("tool-")) {
                    const p = part as unknown as {
                      type: string;
                      state: string;
                      input?: unknown;
                      output?: unknown;
                      errorText?: string;
                    };
                    const isOrder =
                      p.type === "tool-criar_encomenda_bolo" || p.type === "tool-criar_pedido";
                    return (
                      <div key={i} className="w-full">
                        <Tool defaultOpen={false}>
                          <ToolHeader
                            type={p.type as `tool-${string}`}
                            state={p.state as never}
                          />
                          <ToolContent>
                            <ToolInput input={p.input} />
                            <ToolOutput output={p.output as never} errorText={p.errorText} />
                          </ToolContent>
                        </Tool>
                        {isOrder && p.output ? (
                          <>
                            <OrderSummary data={p.output as Record<string, unknown>} />
                            <WhatsappLink data={p.output as Record<string, unknown>} />
                          </>
                        ) : null}
                      </div>
                    );
                  }
                  return null;
                })}
              </MessageContent>
            </Message>
          ))}
          {status === "submitted" ? (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>Sofia está digitando…</Shimmer>
              </MessageContent>
            </Message>
          ) : null}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="mx-auto w-full max-w-3xl border-t border-border bg-background/80 px-4 py-3 backdrop-blur">
        {handoffActive ? (
          <div className="mb-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
            {handoffStatus === "aguardando" ? (
              waitingTooLong ? (
                <>
                  No momento nossas atendentes estão ocupadas 😊 Deixe sua mensagem
                  e seus dados que retornaremos assim que possível.
                </>
              ) : (
                <>Aguardando uma atendente assumir o atendimento…</>
              )
            ) : (
              <>Você está sendo atendido(a){agentName ? ` por ${agentName}` : ""} 😊</>
            )}
          </div>
        ) : (
          <div className="mb-2 flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRequestHandoff}
              className="gap-1.5"
            >
              <Headset className="h-3.5 w-3.5" />
              Falar com uma Atendente
            </Button>
          </div>
        )}
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputTextarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              handoffActive
                ? "Envie sua mensagem para a atendente…"
                : "Pergunte sobre o cardápio ou encomende um bolo para retirar na loja…"
            }
            disabled={isLoading}
          />
          <PromptInputFooter className="justify-end">
            <PromptInputSubmit
              status={status}
              disabled={isLoading || !input.trim()}
            >
              <Send className="h-4 w-4" />
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}

function EmptyState({ onPick }: { onPick: (t: string) => void }) {
  const examples = [
    "Quais bolos vocês têm no cardápio?",
    "Quero encomendar um bolo de chocolate para sábado",
    "Quais horários têm disponíveis amanhã para retirada?",
    "Falar com uma atendente, por favor",
  ];
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
      <SofiaLogo withWordmark={false} className="mb-3 [&>img]:h-16 [&>img]:w-16" />
      <h2 className="font-display text-2xl text-foreground">
        Como posso ajudar você hoje? 😊
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Pergunte sobre nossos doces, monte um pedido ou consulte o status.
      </p>
      <div className="mt-5 grid w-full gap-2 sm:grid-cols-2">
        {examples.map((ex) => (
          <Button
            key={ex}
            variant="outline"
            size="sm"
            className="h-auto whitespace-normal py-2 text-left text-xs leading-snug"
            onClick={() => onPick(ex)}
          >
            {ex}
          </Button>
        ))}
      </div>
    </div>
  );
}

// suppress unused import warnings in some checkers
void notFound;
