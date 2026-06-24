import { createFileRoute, Link, Outlet, useNavigate, useParams } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Plus, Trash2, MessageCircle, Settings, Menu } from "lucide-react";
import { SofiaLogo } from "@/components/sofia-logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import {
  createThread,
  deleteThread,
  listThreadsByIds,
} from "@/lib/chat.functions";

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

export const Route = createFileRoute("/chat")({
  head: () => ({
    meta: [
      { title: "Sofia — Doce Sofia Confeitaria" },
      {
        name: "description",
        content:
          "Converse com a Sofia, atendente da Doce Sofia Confeitaria. Veja o cardápio, faça pedidos e acompanhe entregas.",
      },
    ],
  }),
  component: ChatLayout,
});

function ChatLayout() {
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { threadId?: string };
  const activeId = params.threadId;
  const listFn = useServerFn(listThreadsByIds);
  const createFn = useServerFn(createThread);
  const deleteFn = useServerFn(deleteThread);
  const [mobileOpen, setMobileOpen] = useState(false);

  const [threads, setThreads] = useState<
    Array<{ id: string; title: string; updated_at: string }>
  >([]);

  useEffect(() => {
    const ids = readLocalIds();
    if (ids.length === 0) {
      setThreads([]);
      return;
    }
    listFn({ data: { ids } })
      .then((r) => setThreads(r.threads))
      .catch(() => setThreads([]));
  }, [listFn, activeId]);

  async function handleNew() {
    const t = await createFn({ data: {} });
    const ids = [t.id, ...readLocalIds().filter((x) => x !== t.id)];
    writeLocalIds(ids);
    setMobileOpen(false);
    navigate({ to: "/chat/$threadId", params: { threadId: t.id } });
  }

  async function handleDelete(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    await deleteFn({ data: { threadId: id } }).catch(() => {});
    const next = readLocalIds().filter((x) => x !== id);
    writeLocalIds(next);
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeId === id) navigate({ to: "/chat" });
  }

  const ThreadList = (
    <>
      <div className="px-3 py-3">
        <Button onClick={handleNew} className="w-full justify-start gap-2 min-h-11">
          <Plus className="h-4 w-4" />
          Nova conversa
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-2 pb-3">
        {threads.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            Comece uma nova conversa com a Sofia.
          </p>
        ) : (
          <ul className="space-y-1">
            {threads.map((t) => {
              const active = t.id === activeId;
              return (
                <li key={t.id}>
                  <div
                    className={cn(
                      "group flex items-center gap-2 rounded-md px-2 py-2 text-sm transition-colors",
                      active
                        ? "bg-sidebar-accent text-sidebar-accent-foreground"
                        : "hover:bg-sidebar-accent/60",
                    )}
                  >
                    <Link
                      to="/chat/$threadId"
                      params={{ threadId: t.id }}
                      onClick={() => setMobileOpen(false)}
                      className="flex min-w-0 flex-1 items-center gap-2 py-1"
                    >
                      <MessageCircle className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="truncate">{t.title}</span>
                    </Link>
                    <button
                      onClick={(e) => handleDelete(t.id, e)}
                      className="p-1 opacity-60 transition-opacity hover:text-destructive md:opacity-0 md:group-hover:opacity-100"
                      aria-label="Excluir conversa"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="border-t border-border px-3 py-3">
        <Link
          to="/auth"
          className="flex items-center gap-2 rounded-md px-2 py-2 text-xs text-muted-foreground hover:bg-sidebar-accent/60"
        >
          <Settings className="h-3.5 w-3.5" />
          Painel administrativo
        </Link>
      </div>
    </>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      <aside className="hidden md:flex w-72 flex-col border-r border-border bg-sidebar/80 backdrop-blur">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-4">
          <Link to="/chat" className="block">
            <SofiaLogo />
          </Link>
        </div>
        {ThreadList}
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-2 border-b border-border bg-background/70 px-3 py-2 backdrop-blur md:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="Abrir menu" className="min-h-11 min-w-11">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-[85vw] max-w-sm flex-col p-0">
              <SheetHeader className="border-b border-border p-4 text-left">
                <SheetTitle>
                  <SofiaLogo />
                </SheetTitle>
              </SheetHeader>
              {ThreadList}
            </SheetContent>
          </Sheet>
          <Link to="/chat" className="flex-1 text-center">
            <SofiaLogo />
          </Link>
          <Button size="icon" variant="ghost" onClick={handleNew} aria-label="Nova conversa" className="min-h-11 min-w-11">
            <Plus className="h-5 w-5" />
          </Button>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
