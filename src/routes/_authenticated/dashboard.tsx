import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Code2,
  ExternalLink,
  FileCheck2,
  Globe,
  LayoutDashboard,
  LogOut,
  QrCode,
  Send,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getWorkspace } from "@/lib/dashboard.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardLayout,
});

const NAV = [
  { to: "/dashboard", label: "Ringkasan", icon: LayoutDashboard },
  { to: "/dashboard/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { to: "/dashboard/reconciliation", label: "Rekonsiliasi", icon: FileCheck2 },
  { to: "/dashboard/qris", label: "QRIS Gateway", icon: QrCode },
  { to: "/dashboard/intelligence", label: "Joy Intelligence", icon: Sparkles },
  { to: "/dashboard/telegram", label: "Bot Telegram", icon: Send },
  { to: "/dashboard/integrations", label: "Developer & API", icon: Code2 },
  { to: "/dashboard/status", label: "Kelola Status", icon: Activity },
  { to: "/dashboard/settings", label: "Pengaturan", icon: Settings },
] as const;

const SECONDARY_NAV = [
  { to: "/status" as const, label: "Status Publik", icon: Globe },
  { to: "/android" as const, label: "Aplikasi Forwarder", icon: Smartphone },
  { to: "/docs" as const, label: "Dokumentasi API", icon: BookOpen },
];

function DashboardLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const fetchWorkspace = useServerFn(getWorkspace);

  const workspace = useQuery({
    queryKey: ["workspace"],
    queryFn: () => fetchWorkspace({}),
    refetchInterval: 12_000,
  });

  async function signOut() {
    await supabase.auth.signOut();
    void navigate({ to: "/auth" });
  }

  const storeName = workspace.data?.merchant?.storeName ?? "Merchant";

  return (
    <div className="min-h-screen bg-slate-50/60 dark:bg-slate-950 font-sans antialiased text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-6">
            <Link to="/dashboard" className="flex items-center gap-2.5 group">
              <div className="grid size-8 place-items-center rounded-lg bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 shadow-sm transition-transform group-hover:scale-105">
                <QrCode className="size-4.5 stroke-[2.2]" />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-base tracking-tight text-slate-900 dark:text-white">
                    Factqris
                  </span>
                  <Badge
                    variant="outline"
                    className="px-1.5 py-0 text-[10px] font-medium border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/5"
                  >
                    Live
                  </Badge>
                </div>
              </div>
            </Link>

            <div className="hidden lg:flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60">
              <Store className="size-3.5 text-slate-400" />
              <span className="truncate max-w-[140px]">{storeName}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pr-2 border-r border-slate-200 dark:border-slate-800">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span>Gateway Aktif</span>
            </div>

            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors h-8 px-2.5"
            >
              <LogOut className="size-3.5" />
              <span>Keluar</span>
            </Button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex items-center justify-between overflow-x-auto scrollbar-none border-t border-slate-100 dark:border-slate-800/70 pt-0.5">
            <nav className="flex gap-1">
              {NAV.map((item) => {
                const active =
                  item.to === "/dashboard"
                    ? pathname === "/dashboard" || pathname === "/dashboard/"
                    : pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "flex items-center gap-2 relative px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px",
                      active
                        ? "text-emerald-600 dark:text-emerald-400 border-emerald-600 dark:border-emerald-400 font-semibold"
                        : "border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-700",
                    )}
                  >
                    <item.icon className="size-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="hidden md:flex items-center gap-1">
              {SECONDARY_NAV.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors rounded-md hover:bg-slate-100 dark:hover:bg-slate-800/60",
                    pathname.startsWith(item.to) &&
                      "text-emerald-600 dark:text-emerald-400 font-semibold",
                  )}
                >
                  <item.icon className="size-3.5" />
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}
