import { createFileRoute, notFound, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";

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

function OrderSummary({ data }: { data: Record<string, unknown> }) {
  const fmt = (v: unknown) =>
    typeof v === "number"
      ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
      : String(v);
  if (!data?.sucesso) return null;
  return (
    <div className="mt-2 rounded-lg border border-primary/30 bg-primary/5 p-4">
      <div className="font-display text-base font-semibold text-primary">
        Pedido #{String(data.numero_pedido)} confirmado 🍰
      </div>
      <div className="mt-2 grid grid-cols-2 gap-y-1 text-xs">
        <span className="text-muted-foreground">Subtotal</span>
        <span className="text-right">{fmt(data.subtotal)}</span>
        <span className="text-muted-foreground">Taxa de entrega</span>
        <span className="text-right">{fmt(data.taxa_entrega)}</span>
        <span className="font-medium">Total</span>
        <span className="text-right font-medium">{fmt(data.total)}</span>
      </div>
    </div>
  );
}

function WhatsappLink({ data }: { data: Record<string, unknown> }) {
  if (!data?.sucesso) return null;
  const msg = encodeURIComponent(
    `Olá! Confirmei meu pedido #${data.numero_pedido} na Doce Sofia. Total: R$ ${Number(
      data.total ?? 0,
    )
      .toFixed(2)
      .replace(".", ",")}.`,
  );
  return (
    <a
      href={`https://wa.me/?text=${msg}`}
      target="_blank"
      rel="noreferrer"
      className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
    >
      Enviar resumo no WhatsApp
    </a>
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

  const { messages, sendMessage, status } = useChat({
    id: threadId,
    messages: initialMessages,
    transport,
  });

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
                    const isOrder = p.type === "tool-criar_pedido";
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
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputTextarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pergunte sobre o cardápio, faça um pedido ou consulte uma entrega…"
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
    "Quais bolos vocês têm disponíveis hoje?",
    "Quero fazer um pedido de bolo de chocolate",
    "Qual o status do meu pedido?",
    "Vocês entregam no meu CEP 18000-000?",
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
