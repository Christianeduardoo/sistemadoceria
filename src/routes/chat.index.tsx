import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect } from "react";
import { SofiaLogo } from "@/components/sofia-logo";
import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";
import { createThread } from "@/lib/chat.functions";

export const Route = createFileRoute("/chat/")({
  component: ChatIndex,
});

const STORAGE_KEY = "sofia.chat.threads.v1";

function readLocalIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function writeLocalIds(ids: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
}

function ChatIndex() {
  const navigate = useNavigate();
  const createFn = useServerFn(createThread);

  async function startNew() {
    const t = await createFn({ data: {} });
    const ids = [t.id, ...readLocalIds().filter((x) => x !== t.id)];
    writeLocalIds(ids);
    navigate({ to: "/chat/$threadId", params: { threadId: t.id } });
  }

  // Auto-resume the most recent local thread if one exists
  useEffect(() => {
    const ids = readLocalIds();
    if (ids.length > 0) {
      navigate({ to: "/chat/$threadId", params: { threadId: ids[0] } });
    }
  }, [navigate]);

  return (
    <div className="flex flex-1 items-center justify-center px-6">
      <div className="max-w-md text-center">
        <SofiaLogo withWordmark={false} className="mx-auto mb-4 [&>img]:h-20 [&>img]:w-20" />
        <h1 className="font-display text-3xl font-semibold text-foreground">
          Oi, eu sou a Sofia 💕
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Sou atendente da <span className="font-medium">Doce Sofia Confeitaria</span>.
          Posso te mostrar o cardápio, ajudar a montar seu pedido e acompanhar a
          entrega. Vamos começar?
        </p>
        <Button onClick={startNew} className="mt-6 gap-2" size="lg">
          <Sparkles className="h-4 w-4" />
          Começar conversa
        </Button>
      </div>
    </div>
  );
}
