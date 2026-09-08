import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { BarChart3, LogOut, PlugZap, QrCode, Receipt, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardLayout,
});

const NAV = [
  { to: "/dashboard", label: "Ringkasan", icon: BarChart3 },
  { to: "/dashboard/qris", label: "QRIS", icon: QrCode },
  { to: "/dashboard/transactions", label: "Transaksi", icon: Receipt },
  { to: "/dashboard/integrations", label: "Integrasi", icon: PlugZap },
  { to: "/android", label: "Aplikasi APK", icon: Smartphone },
] as const;

function DashboardLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  async function signOut() {
    await supabase.auth.signOut();
    void navigate({ to: "/auth" });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60 bg-card/40">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 font-display font-bold">
            <span className="grid size-8 place-items-center rounded-lg brand-gradient text-primary-foreground">
              <QrCode className="size-4" />
            </span>
            Factqris Gateway
          </Link>
          <Button variant="ghost" size="sm" onClick={signOut}>
            <LogOut className="size-4" /> Keluar
          </Button>
        </div>
        <div className="mx-auto max-w-6xl px-4">
          <nav className="grid grid-cols-2 gap-1 pb-2 sm:flex sm:flex-wrap">

            {NAV.map((item) => {
              const active =
                item.to === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-all duration-300 hover:-translate-y-0.5",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  )}
                >
                  <item.icon className="size-4" /> {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
