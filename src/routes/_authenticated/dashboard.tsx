import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  ArrowLeftRight,
  BookOpen,
  Code2,
  CreditCard,
  DatabaseBackup,
  Download,
  FileCheck2,
  FileText,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  QrCode,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  Store,
  Users,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FalyzxBrand } from "@/components/FalyzxLogo";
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
  { to: "/dashboard/devices", label: "Perangkat", icon: Smartphone },
  { to: "/dashboard/intelligence", label: "Joy Intelligence AI", icon: Sparkles },
  { to: "/dashboard/reports", label: "Pusat Laporan", icon: FileText },
  { to: "/dashboard/telegram", label: "Bot Telegram", icon: Send },
  { to: "/dashboard/integrations", label: "Developer & API", icon: Code2 },
  { to: "/dashboard/status", label: "Kelola Status", icon: Activity },
  { to: "/dashboard/team", label: "Tim", icon: Users },
  { to: "/dashboard/subscription", label: "Paket", icon: CreditCard },
  { to: "/dashboard/support", label: "Bantuan", icon: LifeBuoy },
  { to: "/dashboard/backup", label: "Backup", icon: DatabaseBackup },
  { to: "/dashboard/updates", label: "Pembaruan", icon: Download },
  { to: "/dashboard/settings", label: "Pengaturan", icon: Settings },
] as const;

const SECONDARY_NAV = [
  { to: "/status" as const, label: "Status", icon: Globe },
  { to: "/android" as const, label: "Forwarder", icon: Smartphone },
  { to: "/docs" as const, label: "Docs API", icon: BookOpen },
];

/* Menu bawah HP: maksimal 5 item. Sisanya masuk "Lainnya". */
const MOBILE_NAV = [
  { to: "/dashboard", label: "Ringkasan", icon: LayoutDashboard },
  { to: "/dashboard/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { to: "/dashboard/qris", label: "QRIS", icon: QrCode },
  { to: "/dashboard/intelligence", label: "Laporan", icon: Sparkles },
] as const;

const MORE_NAV = NAV.filter((item) => !MOBILE_NAV.some((mobile) => mobile.to === item.to));

function isActive(pathname: string, to: string) {
  return to === "/dashboard"
    ? pathname === "/dashboard" || pathname === "/dashboard/"
    : pathname.startsWith(to);
}

function DashboardLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const fetchWorkspace = useServerFn(getWorkspace);
  const queryClient = useQueryClient();
  const [moreOpen, setMoreOpen] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  // Sesi kedaluwarsa / berganti user: cache merchant lama dibuang dan
  // pengguna diarahkan ke login, bukan error "coba lagi" selamanya.
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      userIdRef.current = data.session?.user.id ?? null;
      setUserId(userIdRef.current);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user.id ?? null;
      if (event === "SIGNED_OUT" || (userIdRef.current && nextUserId !== userIdRef.current)) {
        queryClient.clear();
        if (!nextUserId) void navigate({ to: "/auth" });
      }
      userIdRef.current = nextUserId;
      setUserId(nextUserId);
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate, queryClient]);

  const workspace = useQuery({
    queryKey: ["workspace", userId],
    queryFn: () => fetchWorkspace({}),
    enabled: Boolean(userId),
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (workspace.isError && /unauthorized|jwt|session/i.test(String(workspace.error))) {
      queryClient.clear();
      void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
      void navigate({ to: "/auth" });
    }
  }, [workspace.isError, workspace.error, navigate, queryClient]);

  async function signOut() {
    await supabase.auth.signOut();
    queryClient.clear();
    void navigate({ to: "/auth" });
  }

  const storeName = workspace.data?.merchant?.storeName ?? "Toko kamu";
  const moreActive = MORE_NAV.some((item) => isActive(pathname, item.to));

  return (
    <div className="min-h-screen bg-background font-sans antialiased text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 sm:px-6 py-3">
          <div className="flex min-w-0 items-center gap-4">
            <Link to="/dashboard" className="flex items-center gap-2.5">
              <FalyzxBrand iconSize={32} />
            </Link>
            <div className="hidden sm:flex min-w-0 items-center gap-2 rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground border border-border">
              <Store className="size-3.5 shrink-0" />
              <span className="truncate max-w-[160px]">{storeName}</span>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={signOut}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-8 px-2.5"
          >
            <LogOut className="size-3.5" />
            <span>Keluar</span>
          </Button>
        </div>

        {/* Tab desktop */}
        <div className="mx-auto hidden max-w-7xl px-4 sm:px-6 lg:block">
          <div className="flex items-center justify-between overflow-x-auto scrollbar-none border-t border-border">
            <nav className="flex gap-1" aria-label="Menu dashboard">
              {NAV.map((item) => {
                const active = isActive(pathname, item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 px-3 py-2.5 text-xs font-medium whitespace-nowrap transition-colors border-b-2 -mb-px",
                      active
                        ? "text-primary-strong border-primary font-semibold"
                        : "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
                    )}
                  >
                    <item.icon className="size-3.5" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-1">
              {SECONDARY_NAV.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground hover:text-foreground transition-colors rounded-md hover:bg-muted",
                    pathname.startsWith(item.to) && "text-primary-strong font-semibold",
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

      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-6 pb-28 lg:py-8 lg:pb-8">
        <Outlet />
      </main>

      {/* Panel "Lainnya" (HP) */}
      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu lainnya"
            className="absolute inset-0 bg-navy/50"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-lg border-t border-border bg-card p-4 pb-24">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">Menu lainnya</p>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                aria-label="Tutup"
                onClick={() => setMoreOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
            <nav className="grid grid-cols-2 gap-1" aria-label="Menu lainnya">
              {[...MORE_NAV, ...SECONDARY_NAV].map((item) => {
                const active = isActive(pathname, item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-3 text-sm font-medium",
                      active
                        ? "bg-primary/10 text-primary-strong"
                        : "text-foreground hover:bg-muted",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Menu bawah HP: 4 menu + Lainnya = 5 item */}
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid grid-cols-5">
          {MOBILE_NAV.map((item) => {
            const active = isActive(pathname, item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex flex-col items-center gap-1 px-1 py-2.5 text-[11px] font-medium",
                  active ? "text-primary-strong" : "text-muted-foreground",
                )}
              >
                <item.icon className="size-5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
            className={cn(
              "flex flex-col items-center gap-1 px-1 py-2.5 text-[11px] font-medium",
              moreOpen || moreActive ? "text-primary-strong" : "text-muted-foreground",
            )}
          >
            <Menu className="size-5" />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
