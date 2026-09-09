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
    <div className="min-h-screen bg-background font-sans antialiased selection:bg-emerald-400 selection:text-slate-950">
      <header className="border-b-3 border-slate-950 dark:border-slate-800 bg-card/90 backdrop-blur-md sticky top-0 z-40">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 font-display font-black text-lg text-slate-950 dark:text-white">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000000]">
              <QrCode className="size-5 stroke-[2.5]" />
            </span>
            Factqris <span className="bg-amber-400 text-slate-950 px-1.5 py-0.5 rounded border border-slate-950 text-xs font-black uppercase shadow-[1px_1px_0px_0px_#000]">Gateway</span>
          </Link>
          <Button variant="outline" size="sm" onClick={signOut} className="font-extrabold border-2 border-slate-950 dark:border-emerald-500 shadow-[2px_2px_0px_0px_#000000] dark:shadow-[2px_2px_0px_0px_#10b981] hover:bg-red-500 hover:text-white transition-all">
            <LogOut className="size-4 stroke-[2.5]" /> Keluar
          </Button>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-2.5">
          <nav className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
            {NAV.map((item) => {
              const active =
                item.to === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-black whitespace-nowrap transition-all duration-150 border-2",
                    active
                      ? "bg-emerald-400 text-slate-950 border-slate-950 shadow-[3px_3px_0px_0px_#000000] dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400 dark:shadow-[3px_3px_0px_0px_#10b981]"
                      : "border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800 hover:border-slate-950 dark:hover:border-emerald-500",
                  )}
                >
                  <item.icon className="size-4 stroke-[2.5]" /> {item.label}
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
