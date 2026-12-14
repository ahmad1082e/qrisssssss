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
  PlusCircle,
  LifeBuoy,
  LogOut,
  Menu,
  Search,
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
import { GlobalSearch } from "@/components/GlobalSearch";
import { supabase } from "@/integrations/supabase/client";
import { getWorkspace } from "@/lib/dashboard.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: DashboardLayout,
});

/*
 * Navigasi utama Mode Sederhana dibatasi 5 menu harian merchant:
 * Beranda, Transaksi, Buat Tagihan, Aplikasi Android, Integrasi.
 * Pengaturan/Bantuan/profil/keluar ada di grup sekunder ringkas di
 * bawah sidebar (dan panel menu HP), bukan memenuhi nav utama.
 * Mode Lanjutan menampilkan semua fitur lama terkelompok. Semua rute
 * lama tetap hidup; yang berubah hanya pengelompokan dan labelnya.
 */
const PRIMARY_NAV = [
  { to: "/dashboard", label: "Beranda", mobileLabel: "Beranda", icon: LayoutDashboard },
  {
    to: "/dashboard/transactions",
    label: "Transaksi",
    mobileLabel: "Transaksi",
    icon: ArrowLeftRight,
  },
  {
    to: "/dashboard/create-invoice",
    label: "Buat Tagihan",
    mobileLabel: "Buat Tagihan",
    icon: PlusCircle,
  },
  { to: "/dashboard/devices", label: "Aplikasi Android", mobileLabel: "Android", icon: Smartphone },
  { to: "/dashboard/integrations", label: "Integrasi", mobileLabel: "Integrasi", icon: Code2 },
] as const;

const ADVANCED_GROUPS = [
  {
    label: "Menu utama",
    items: [
      { to: "/dashboard", label: "Beranda", icon: LayoutDashboard },
      { to: "/dashboard/transactions", label: "Transaksi", icon: ArrowLeftRight },
      { to: "/dashboard/create-invoice", label: "Buat Tagihan", icon: PlusCircle },
      { to: "/dashboard/qris", label: "Pembayaran QRIS", icon: QrCode },
      { to: "/dashboard/devices", label: "Aplikasi Android", icon: Smartphone },
      { to: "/dashboard/reports", label: "Laporan", icon: FileText },
    ],
  },
  {
    label: "Developer",
    items: [
      { to: "/dashboard/integrations", label: "Integrasi", icon: Code2 },
      { to: "/dashboard/reconciliation", label: "Rekonsiliasi", icon: FileCheck2 },
      { to: "/dashboard/telegram", label: "Bot Telegram", icon: Send },
      { to: "/dashboard/intelligence", label: "Joy Intelligence AI", icon: Sparkles },
    ],
  },
  {
    label: "Akun & lanjutan",
    items: [
      { to: "/dashboard/settings", label: "Pengaturan", icon: Settings },
      { to: "/dashboard/team", label: "Tim", icon: Users },
      { to: "/dashboard/subscription", label: "Paket", icon: CreditCard },
      { to: "/dashboard/status", label: "Kelola Status", icon: Activity },
      { to: "/dashboard/backup", label: "Backup", icon: DatabaseBackup },
      { to: "/dashboard/updates", label: "Pembaruan", icon: Download },
      { to: "/dashboard/support", label: "Bantuan", icon: LifeBuoy },
    ],
  },
] as const;

/* Grup sekunder ringkas Mode Sederhana: akun, bukan menu utama. */
const ACCOUNT_NAV = [
  { to: "/dashboard/settings", label: "Pengaturan", icon: Settings },
  { to: "/dashboard/support", label: "Bantuan", icon: LifeBuoy },
] as const;

const SECONDARY_NAV = [
  { to: "/status" as const, label: "Status layanan", icon: Globe },
  { to: "/android" as const, label: "Unduh aplikasi Android", icon: Smartphone },
  { to: "/docs" as const, label: "Dokumentasi API", icon: BookOpen },
];

type ViewMode = "simple" | "advanced";
const VIEW_MODE_KEY = "falyzx-view-mode";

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
  const [searchOpen, setSearchOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("simple");

  // Preferensi mode tersimpan per browser; akun baru mulai dari sederhana.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_MODE_KEY);
      if (saved === "advanced" || saved === "simple") setViewMode(saved);
    } catch {
      // localStorage tidak tersedia; tetap mode sederhana.
    }
  }, []);

  const changeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, mode);
    } catch {
      // Abaikan; mode tetap berlaku untuk sesi ini.
    }
  };

  // Ctrl/Cmd+K membuka pencarian global dari mana saja di dashboard.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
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
  const isGlobalAdmin = workspace.data?.isGlobalAdmin ?? false;
  // Menu admin platform hanya untuk admin global; merchant biasa tidak
  // perlu melihat menu yang server-nya akan menolak mereka.
  const adminOnly = new Set(["/dashboard/status", "/dashboard/backup"]);
  const visibleGroups =
    viewMode === "simple"
      ? [{ label: "Menu utama", items: [...PRIMARY_NAV] }]
      : ADVANCED_GROUPS.map((group) => ({
          label: group.label,
          items: group.items.filter((item) => !(adminOnly.has(item.to) && !isGlobalAdmin)),
        })).filter((group) => group.items.length > 0);
  // Panel menu HP: menu di luar 5 menu bawah. Di Mode Sederhana isinya
  // grup akun ringkas; di Mode Lanjutan semua menu lanjutan terkelompok.
  const visibleMoreGroups =
    viewMode === "simple"
      ? [{ label: "Akun", items: [...ACCOUNT_NAV] }]
      : visibleGroups
          .map((group) => ({
            label: group.label,
            items: group.items.filter(
              (item) => !PRIMARY_NAV.some((primary) => primary.to === item.to),
            ),
          }))
          .filter((group) => group.items.length > 0);
  const moreActive =
    pathname.startsWith("/dashboard") && !PRIMARY_NAV.some((item) => isActive(pathname, item.to));

  const modeToggle = (
    <div
      role="group"
      aria-label="Mode tampilan"
      className="flex rounded-md border border-border bg-muted p-0.5"
    >
      {(
        [
          { value: "simple", label: "Sederhana" },
          { value: "advanced", label: "Lanjutan" },
        ] as const
      ).map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={viewMode === option.value}
          onClick={() => changeViewMode(option.value)}
          className={cn(
            "flex-1 rounded px-2 py-1 text-[11px] font-medium transition-colors",
            viewMode === option.value
              ? "bg-card text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-background font-sans antialiased text-foreground lg:flex">
      {/* Sidebar desktop: menu terkelompok, bukan 16 tab datar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <div className="border-b border-border px-4 py-4">
          <Link to="/dashboard" className="flex items-center gap-2.5">
            <FalyzxBrand iconSize={32} />
          </Link>
          <div className="mt-3 flex min-w-0 items-center gap-2 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
            <Store className="size-3.5 shrink-0" />
            <span className="truncate">{storeName}</span>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Cari transaksi, perangkat, menu, atau panduan (Ctrl+K)"
            className="mt-3 flex w-full items-center gap-2 rounded-md border border-border bg-background px-2.5 py-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 text-left">Cari…</span>
            <kbd className="rounded border border-border bg-muted px-1 py-0.5 text-[10px] font-medium">
              Ctrl K
            </kbd>
          </button>
          <div className="mt-3">{modeToggle}</div>
          <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
            {viewMode === "simple"
              ? "Mode sederhana: 5 menu harian. Menu lain ada di mode Lanjutan."
              : "Mode lanjutan: semua menu, termasuk Developer."}
          </p>
        </div>

        <nav aria-label="Menu dashboard" className="flex-1 overflow-y-auto px-2 py-3">
          {visibleGroups.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isActive(pathname, item.to);
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-primary/10 text-primary-strong"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <item.icon className="size-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-border px-2 py-3">
          {viewMode === "simple"
            ? ACCOUNT_NAV.map((item) => {
                const active = isActive(pathname, item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary-strong"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })
            : null}
          {SECONDARY_NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <item.icon className="size-3.5 shrink-0" />
              <span>{item.label}</span>
            </Link>
          ))}
          <button
            type="button"
            onClick={signOut}
            className="mt-1 flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="size-3.5 shrink-0" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Header HP */}
        <header className="sticky top-0 z-40 border-b border-border bg-background lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link to="/dashboard" className="flex items-center gap-2.5">
                <FalyzxBrand iconSize={32} />
              </Link>
              <div className="hidden min-w-0 items-center gap-2 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground sm:flex">
                <Store className="size-3.5 shrink-0" />
                <span className="max-w-[160px] truncate">{storeName}</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setMoreOpen(true)}
                aria-label="Buka menu lainnya dan pengaturan akun"
                aria-expanded={moreOpen}
                className={cn(
                  "h-8 w-8 p-0 text-muted-foreground hover:bg-muted hover:text-foreground",
                  moreActive && "text-primary-strong",
                )}
              >
                <Menu className="size-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSearchOpen(true)}
                aria-label="Cari transaksi, perangkat, menu, atau panduan"
                className="h-8 w-8 p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Search className="size-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={signOut}
                className="flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="size-3.5" />
                <span>Keluar</span>
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:py-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* Panel "Lainnya" (HP): tetap terkelompok seperti sidebar */}
      {moreOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu lainnya"
            className="absolute inset-0 bg-navy/50"
            onClick={() => setMoreOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-lg border-t border-border bg-card p-4 pb-24">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold">Menu &amp; akun</p>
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
            <div className="mb-3">
              {modeToggle}
              <p className="mt-1.5 text-[11px] leading-snug text-muted-foreground">
                {viewMode === "simple"
                  ? "Mode sederhana: menu harian saja. Menu teknis ada di mode Lanjutan."
                  : "Mode lanjutan: semua menu, termasuk Developer."}
              </p>
            </div>
            <nav aria-label="Menu lainnya">
              {visibleMoreGroups.map((group) => (
                <div key={group.label} className="mb-3">
                  <p className="px-1 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {group.items.map((item) => {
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
                  </div>
                </div>
              ))}
              <div className="grid grid-cols-2 gap-1 border-t border-border pt-3">
                {SECONDARY_NAV.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMoreOpen(false)}
                    className="flex items-center gap-2.5 rounded-md px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-muted"
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void signOut();
                }}
                className="mt-1 flex w-full items-center gap-2.5 rounded-md px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="size-4 shrink-0" />
                <span>Keluar</span>
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* Menu bawah HP selaras 5 menu utama; Buat Tagihan di tengah dan
          menonjol karena itu aksi harian merchant. Menu lain (akun,
          lanjutan, ganti mode) dibuka dari tombol menu di header, jadi
          tidak ada tombol "Lainnya" yang menggeser aksi utama. */}
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="grid grid-cols-5">
          {PRIMARY_NAV.map((item) => {
            const active = isActive(pathname, item.to);
            const isCreate = item.to === "/dashboard/create-invoice";
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? "page" : undefined}
                onClick={() => setMoreOpen(false)}
                className={cn(
                  "flex flex-col items-center gap-1 px-1 py-2 text-[11px] font-medium",
                  active ? "text-primary-strong" : "text-muted-foreground",
                )}
              >
                {isCreate ? (
                  <span
                    className={cn(
                      "-mt-4 grid size-11 place-items-center rounded-lg border-2 border-card bg-primary text-primary-foreground",
                      active && "bg-primary-strong",
                    )}
                  >
                    <item.icon className="size-5" aria-hidden="true" />
                  </span>
                ) : (
                  <item.icon className="size-5" aria-hidden="true" />
                )}
                <span className="text-[10px] leading-tight whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  );
}
