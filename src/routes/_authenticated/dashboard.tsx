import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { BarChart3, BookOpen, LogOut, PlugZap, QrCode, Receipt, Smartphone } from "lucide-react";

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
  { to: "/dashboard/integrations", label: "Integrasi & API", icon: PlugZap },
  { to: "/android", label: "Aplikasi APK", icon: Smartphone },
] as const;

const EXTRA_NAV = [
  { to: "/docs" as const, label: "Docs API", icon: BookOpen },
];

function DashboardLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  async function signOut() {
    await supabase.auth.signOut();
    void navigate({ to: "/auth" });
  }

  return (
    <div className="min-h-screen bg-background font-sans antialiased">
      <header className="sticky top-0 z-40 glass-nav">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="relative grid size-8 place-items-center rounded-xl overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-400 to-teal-500" />
              <QrCode className="relative size-4 text-white stroke-[2.5]" />
            </div>
            <span className="font-display font-bold text-foreground">
              Factqris<span className="gradient-text">Gateway</span>
            </span>
          </Link>

          <Button
            variant="ghost"
            size="sm"
            onClick={signOut}
            className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/8 transition-all rounded-lg"
          >
            <LogOut className="size-4" />
            Keluar
          </Button>
        </div>

        {/* Tab Navigation */}
        <div className="mx-auto max-w-6xl px-4 pb-0">
          <nav className="flex gap-1 overflow-x-auto scrollbar-none">
            {NAV.map((item) => {
              const active =
                item.to === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-2 relative px-3.5 py-3 text-sm font-medium whitespace-nowrap transition-all duration-150 border-b-2 -mb-px",
                    active
                      ? "text-primary border-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                  )}
                >
                  <item.icon className="size-4" />
                  {item.label}
                </Link>
              );
            })}
            {EXTRA_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center gap-2 relative px-3.5 py-3 text-sm font-medium whitespace-nowrap transition-all duration-150 border-b-2 -mb-px",
                  pathname.startsWith(item.to)
                    ? "text-primary border-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                )}
              >
                <item.icon className="size-4" />
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
