import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarClock, Headset, LayoutDashboard, LogOut, Package, ShoppingBag, Users } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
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

function AdminLayout() {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);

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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link to="/admin">
            <SofiaLogo />
          </Link>
          <nav className="flex items-center gap-1">
            <NavItem to="/admin" icon={<ShoppingBag className="h-4 w-4" />} label="Pedidos" />
            <NavItem to="/admin/atendimentos" icon={<Headset className="h-4 w-4" />} label="Atendimentos" />
            <NavItem to="/admin/dashboard" icon={<LayoutDashboard className="h-4 w-4" />} label="Dashboard" />
            <NavItem to="/admin/products" icon={<Package className="h-4 w-4" />} label="Produtos" />
            <NavItem to="/admin/producao" icon={<CalendarClock className="h-4 w-4" />} label="Produção" />
            <NavItem to="/admin/customers" icon={<Users className="h-4 w-4" />} label="Clientes" />
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">
              {email}
            </span>
            <Button size="sm" variant="ghost" onClick={signOut}>
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}

function NavItem({
  to,
  icon,
  label,
}: {
  to: "/admin" | "/admin/dashboard" | "/admin/products" | "/admin/producao" | "/admin/customers" | "/admin/atendimentos";
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
      )}
      activeProps={{ className: "bg-secondary text-foreground" }}
      activeOptions={{ exact: true }}
    >
      {icon}
      {label}
    </Link>
  );
}
