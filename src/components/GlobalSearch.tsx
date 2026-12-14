import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeftRight, BookOpen, PlusCircle, Search, Settings, Smartphone } from "lucide-react";

import { searchMerchant } from "@/lib/dashboard.functions";
import { formatDateTime, formatIDR, statusLabel } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
 * Pencarian global dashboard (Ctrl/Cmd+K). Transaksi dan perangkat dicari
 * dari data merchant sendiri lewat server function ter-scope merchant;
 * menu, pengaturan, dan dokumentasi dicari dari daftar halaman yang
 * memang tersedia. Hasil dikelompokkan dan bisa dinavigasi keyboard.
 */

type SearchItem = {
  key: string;
  group: string;
  label: string;
  detail: string;
  to: string;
  icon: typeof Search;
};

const PAGE_ITEMS: {
  label: string;
  detail: string;
  to: string;
  keywords: string;
  icon: typeof Search;
}[] = [
  {
    label: "Beranda",
    detail: "Ringkasan pemasukan dan transaksi",
    to: "/dashboard",
    keywords: "dashboard ringkasan beranda utama",
    icon: Settings,
  },
  {
    label: "Buat Tagihan",
    detail: "Buat tagihan QRIS dan bagikan tautan bayar",
    to: "/dashboard/create-invoice",
    keywords: "buat tagihan invoice qr bayar nominal baru",
    icon: PlusCircle,
  },
  {
    label: "Transaksi",
    detail: "Daftar tagihan dan pembayaran",
    to: "/dashboard/transactions",
    keywords: "tagihan invoice pembayaran",
    icon: ArrowLeftRight,
  },
  {
    label: "Pembayaran QRIS",
    detail: "Simpan QRIS statis toko kamu",
    to: "/dashboard/qris",
    keywords: "qris payload statis toko",
    icon: Settings,
  },
  {
    label: "Aplikasi Android",
    detail: "HP forwarder dan aplikasi yang dipantau",
    to: "/dashboard/devices",
    keywords: "hp forwarder apk android perangkat aplikasi",
    icon: Smartphone,
  },
  {
    label: "Laporan",
    detail: "Laporan penjualan dan ekspor",
    to: "/dashboard/reports",
    keywords: "laporan ekspor csv pdf penjualan",
    icon: Settings,
  },
  {
    label: "Integrasi",
    detail: "API key, webhook, playground, sandbox",
    to: "/dashboard/integrations",
    keywords: "api key webhook developer sandbox playground logs",
    icon: Settings,
  },
  {
    label: "Rekonsiliasi",
    detail: "Cocokkan notifikasi dengan tagihan",
    to: "/dashboard/reconciliation",
    keywords: "rekonsiliasi notifikasi cocokkan manual",
    icon: Settings,
  },
  {
    label: "Bot Telegram",
    detail: "Notifikasi pembayaran ke Telegram",
    to: "/dashboard/telegram",
    keywords: "telegram bot notifikasi",
    icon: Settings,
  },
  {
    label: "Joy Intelligence AI",
    detail: "Ringkasan dan saran dari data toko kamu",
    to: "/dashboard/intelligence",
    keywords: "joy ai intelligence saran ringkasan",
    icon: Settings,
  },
  {
    label: "Pembaruan",
    detail: "Versi aplikasi dan catatan pembaruan",
    to: "/dashboard/updates",
    keywords: "pembaruan update versi apk",
    icon: Settings,
  },
  {
    label: "Pengaturan",
    detail: "Nama toko, kode unik, masa berlaku QR",
    to: "/dashboard/settings",
    keywords: "pengaturan toko kode unik ttl branding profil",
    icon: Settings,
  },
  {
    label: "Tim",
    detail: "Anggota tim dan peran akses",
    to: "/dashboard/team",
    keywords: "tim anggota peran akses undang",
    icon: Settings,
  },
  {
    label: "Paket",
    detail: "Paket langganan dan batas pemakaian",
    to: "/dashboard/subscription",
    keywords: "paket langganan batas kuota upgrade",
    icon: Settings,
  },
  {
    label: "Bantuan",
    detail: "Panduan, FAQ, dan tiket bantuan",
    to: "/dashboard/support",
    keywords: "bantuan faq panduan tiket masalah",
    icon: BookOpen,
  },
  {
    label: "Dokumentasi API",
    detail: "Panduan integrasi untuk developer",
    to: "/docs",
    keywords: "dokumentasi docs api panduan developer",
    icon: BookOpen,
  },
  {
    label: "Aplikasi Android",
    detail: "Unduh dan pasang aplikasi forwarder",
    to: "/android",
    keywords: "unduh apk android forwarder pasang",
    icon: Smartphone,
  },
  {
    label: "Status layanan",
    detail: "Kondisi layanan Falyzx saat ini",
    to: "/status",
    keywords: "status layanan gangguan maintenance",
    icon: Settings,
  },
];

export function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const fetchSearch = useServerFn(searchMerchant);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setDebounced("");
      setActiveIndex(0);
      // Fokus ke kolom cari begitu dialog terbuka.
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const serverQuery = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => fetchSearch({ data: { query: debounced } }),
    enabled: open && debounced.length >= 2,
    retry: false,
    staleTime: 15_000,
  });

  const items = useMemo<SearchItem[]>(() => {
    const needle = query.trim().toLowerCase();
    const result: SearchItem[] = [];

    if (serverQuery.data) {
      for (const tx of serverQuery.data.transactions) {
        result.push({
          key: `tx-${tx.invoiceRef}`,
          group: "Transaksi",
          label: tx.description || tx.customerName || tx.invoiceRef,
          detail: `${tx.invoiceRef} · ${formatIDR(tx.amountFinal)} · ${statusLabel(tx.status)} · ${formatDateTime(tx.createdAt)}`,
          to: "/dashboard/transactions",
          icon: ArrowLeftRight,
        });
      }
      for (const device of serverQuery.data.devices) {
        result.push({
          key: `device-${device.id}`,
          group: "Perangkat",
          label: device.deviceName || "Perangkat Android",
          detail: device.revoked
            ? "Sudah diputuskan"
            : device.lastSeenAt
              ? `Terakhir aktif ${formatDateTime(device.lastSeenAt)}`
              : "Belum pernah aktif",
          to: "/dashboard/devices",
          icon: Smartphone,
        });
      }
    }

    const pages = PAGE_ITEMS.filter(
      (page) =>
        needle.length === 0 ||
        page.label.toLowerCase().includes(needle) ||
        page.keywords.includes(needle),
    ).slice(0, needle.length === 0 ? 6 : 8);
    for (const page of pages) {
      result.push({
        key: `page-${page.to}`,
        group: "Menu & panduan",
        label: page.label,
        detail: page.detail,
        to: page.to,
        icon: page.icon,
      });
    }
    return result;
  }, [query, serverQuery.data]);

  useEffect(() => {
    setActiveIndex(0);
  }, [items.length, debounced]);

  if (!open) return null;

  const choose = (item: SearchItem) => {
    onOpenChange(false);
    void navigate({ to: item.to });
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((value) => Math.min(value + 1, items.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((value) => Math.max(value - 1, 0));
    } else if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      choose(items[activeIndex]);
    }
  };

  let lastGroup = "";

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[10vh]">
      <button
        type="button"
        aria-label="Tutup pencarian"
        className="absolute inset-0 bg-navy/50"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pencarian global"
        className="relative w-full max-w-lg overflow-hidden rounded-lg border border-border bg-card shadow-lg"
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2 border-b border-border px-4">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari transaksi, perangkat, menu, atau panduan…"
            aria-label="Cari transaksi, perangkat, menu, atau panduan"
            className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <kbd className="shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Esc
          </kbd>
        </div>

        <div
          ref={listRef}
          role="listbox"
          aria-label="Hasil pencarian"
          className="max-h-[50vh] overflow-y-auto p-2"
        >
          {serverQuery.isFetching && debounced.length >= 2 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">Mencari di data toko kamu…</p>
          ) : null}
          {serverQuery.isError ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              Pencarian transaksi dan perangkat gagal dimuat. Menu dan panduan di bawah tetap bisa
              dibuka; coba cari lagi sebentar lagi.
            </p>
          ) : null}

          {items.map((item, index) => {
            const showGroup = item.group !== lastGroup;
            lastGroup = item.group;
            const active = index === activeIndex;
            return (
              <div key={item.key}>
                {showGroup ? (
                  <p className="px-2 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {item.group}
                  </p>
                ) : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(item)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left",
                    active ? "bg-primary/10" : "hover:bg-muted",
                  )}
                >
                  <item.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{item.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.detail}
                    </span>
                  </span>
                </button>
              </div>
            );
          })}

          {items.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              Tidak ada hasil untuk “{query.trim()}”. Coba kata lain, misalnya referensi tagihan
              atau nama menu.
            </p>
          ) : null}
        </div>

        <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">
          Gunakan tombol panah untuk memilih, Enter untuk membuka, Esc untuk menutup.
        </p>
      </div>
    </div>
  );
}
