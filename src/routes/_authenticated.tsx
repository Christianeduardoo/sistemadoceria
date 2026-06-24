import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarClock, Headset, LayoutDashboard, LogOut, Menu, Package, ShoppingBag, Users } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { SofiaLogo } from "@/components/sofia-logo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AdminLayout,
});

const NAV_ITEMS = [
  { to: "/admin", icon: ShoppingBag, label: "Pedidos" },
  { to: "/admin/atendimentos", icon: Headset, label: "Atendimentos" },
  { to: "/admin/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/admin/products", icon: Package, label: "Produtos" },
  { to: "/admin/producao", icon: CalendarClock, label: "Produção" },
  { to: "/admin/customers", icon: Users, label: "Clientes" },
] as const;

function AdminLayout() {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  async function signOut() {
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-2">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Abrir menu" className="min-h-11 min-w-11 lg:hidden">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[80vw] max-w-xs p-0">
                <SheetHeader className="border-b border-border p-4 text-left">
                  <SheetTitle>
                    <SofiaLogo />
                  </SheetTitle>
                </SheetHeader>
                <nav className="flex flex-col gap-1 p-3">
                  {NAV_ITEMS.map((item) => (
                    <NavItem
                      key={item.to}
                      to={item.to}
                      icon={<item.icon className="h-4 w-4" />}
                      label={item.label}
                      onClick={() => setMenuOpen(false)}
                      mobile
                    />
                  ))}
                </nav>
              </SheetContent>
            </Sheet>
            <Link to="/admin" className="truncate">
              <SofiaLogo />
            </Link>
          </div>
          <nav className="hidden items-center gap-1 lg:flex">
            {NAV_ITEMS.map((item) => (
              <NavItem
                key={item.to}
                to={item.to}
                icon={<item.icon className="h-4 w-4" />}
                label={item.label}
              />
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <span className="hidden max-w-[160px] truncate text-xs text-muted-foreground md:inline">
              {email}
            </span>
            <Button size="sm" variant="ghost" onClick={signOut} aria-label="Sair" className="min-h-11">
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}

function NavItem({
  to,
  icon,
  label,
  onClick,
  mobile,
}: {
  to: "/admin" | "/admin/dashboard" | "/admin/products" | "/admin/producao" | "/admin/customers" | "/admin/atendimentos";
  icon: React.ReactNode;
  label: string;
  onClick?: () => void;
  mobile?: boolean;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        mobile ? "min-h-11 px-3 py-2" : "px-3 py-1.5",
      )}
      activeProps={{ className: "bg-secondary text-foreground" }}
      activeOptions={{ exact: true }}
    >
      {icon}
      {label}
    </Link>
  );
}
