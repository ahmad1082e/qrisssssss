import { useId, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Coins,
  Copy,
  Cpu,
  CreditCard,
  Database,
  ExternalLink,
  FileCode2,
  Globe,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  QrCode,
  Radio,
  Receipt,
  RefreshCw,
  Repeat,
  Server,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Sparkles,
  Store,
  Terminal,
  TrendingUp,
  Users,
  Webhook,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Factqris Gateway — Infrastruktur Payment Gateway QRIS Dinamis Otomatis Indonesia" },
      {
        name: "description",
        content:
          "Infrastruktur payment gateway QRIS dinamis developer-first di Indonesia. 0% Fee MDR, settlement instan langsung ke rekening, auto verifikasi via Android Forwarder, dan Webhook HMAC-SHA256 tanpa syarat KTP/KYC.",
      },
      { property: "og:title", content: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis" },
      {
        property: "og:description",
        content:
          "Tanpa potongan komisi gateway. Dana 100% langsung masuk rekening bank/e-wallet Anda. Konfirmasi otomatis dalam hitungan detik.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

const STEPS = [
  {
    icon: QrCode,
    title: "1. Pasang QRIS Statis Toko",
    body: "Masukkan string payload QRIS toko Anda dari BCA, DANA, GoPay, OVO, atau ShopeePay. Sistem membaca nama toko & NMID secara otomatis.",
    step: "01",
  },
  {
    icon: Repeat,
    title: "2. Generate QRIS Dinamis",
    body: "Setiap transaksi otomatis diberi kode verifikasi unik (misal Rp 150.482). Tagihan terkunci di QR sehingga pembeli terhindar dari salah transfer.",
    step: "02",
  },
  {
    icon: Smartphone,
    title: "3. Forwarder Notifikasi Pintar",
    body: "Aplikasi Android Factqris Forwarder membaca notifikasi mutasi masuk di smartphone kasir/toko Anda dan memvalidasi ke server dalam < 1.8 detik.",
    step: "03",
  },
  {
    icon: Webhook,
    title: "4. Webhook HMAC Real-Time",
    body: "Website atau bot toko Anda menerima HTTP POST Callback dengan signature HMAC-SHA256. Status pesanan di database langsung lunas otomatis.",
    step: "04",
  },
];

const PRODUCTS = [
  {
    icon: QrCode,
    title: "Factqris Snap Checkout",
    desc: "Halaman kasir virtual responsif dengan QRIS Dinamis resmi, logo GPN, instruksi pembayaran multi-bank, countdown timer, dan konfirmasi audio pelunasan.",
    badge: "Core UI",
    highlight: "Auto-Refresh & Struk Digital",
  },
  {
    icon: Smartphone,
    title: "Factqris Forwarder Engine 2.0",
    desc: "Aplikasi Android hemat baterai yang berjalan 24/7 di latar belakang tanpa akses root. Membaca notifikasi mutasi masuk dari 10+ bank & e-wallet.",
    badge: "Engine",
    highlight: "Zero-Root & Low Battery",
  },
  {
    icon: Webhook,
    title: "Webhook HMAC Dispatcher",
    desc: "Sistem pengiriman callback HTTP terenkripsi signature HMAC-SHA256 dengan mekanisme retry eksponensial (hingga 5x) dan laporan status latensi.",
    badge: "API",
    highlight: "HMAC-SHA256 Signature",
  },
  {
    icon: Sliders,
    title: "Dynamic Admin Fee Engine",
    desc: "Algoritma alokasi biaya admin pencegah collision nominal antar transaksi yang terjadi bersamaan. Menjamin 100% presisi identifikasi tagihan.",
    badge: "Algorithm",
    highlight: "Collision-Free Matching",
  },
  {
    icon: Terminal,
    title: "Sandbox Simulator & Tester",
    desc: "Lingkungan pengujian lengkap untuk simulasi pembayaran invoice dan uji respon webhook dengan laporan latensi langsung sebelum live.",
    badge: "Developer",
    highlight: "Live Ping & Latency Test",
  },
  {
    icon: Database,
    title: "Audit Logs & Transaction Intelligence",
    desc: "Pantau arus transaksi harian, ringkasan mutasi, status delivery callback, dan riwayat webhook event secara terperinci dari satu dashboard terpadu.",
    badge: "Analytics",
    highlight: "Real-time Metrics",
  },
];

const SUPPORTED_APPS = [
  { name: "BCA Mobile", category: "Bank", initials: "BCA", hue: "blue" },
  { name: "DANA", category: "E-Wallet", initials: "DNA", hue: "sky" },
  { name: "GoPay", category: "E-Wallet", initials: "GoPay", hue: "green" },
  { name: "OVO", category: "E-Wallet", initials: "OVO", hue: "purple" },
  { name: "ShopeePay", category: "E-Wallet", initials: "SPay", hue: "orange" },
  { name: "Mandiri Livin", category: "Bank", initials: "MDR", hue: "yellow" },
  { name: "BRImo", category: "Bank", initials: "BRI", hue: "cyan" },
  { name: "BNI Mobile", category: "Bank", initials: "BNI", hue: "red" },
  { name: "BSI Mobile", category: "Bank Syariah", initials: "BSI", hue: "green" },
  { name: "CIMB Octo", category: "Bank", initials: "CIMB", hue: "red" },
  { name: "LinkAja", category: "E-Wallet", initials: "Link", hue: "red" },
  { name: "Seabank", category: "Digital Bank", initials: "SEA", hue: "orange" },
];

const HUE_MAP: Record<string, string> = {
  blue: "bg-blue-500/10 text-blue-600 border-blue-500/20 dark:text-blue-400",
  sky: "bg-sky-500/10 text-sky-600 border-sky-500/20 dark:text-sky-400",
  green: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400",
  purple: "bg-purple-500/10 text-purple-600 border-purple-500/20 dark:text-purple-400",
  orange: "bg-orange-500/10 text-orange-600 border-orange-500/20 dark:text-orange-400",
  yellow: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20 dark:text-yellow-400",
  cyan: "bg-cyan-500/10 text-cyan-600 border-cyan-500/20 dark:text-cyan-400",
  red: "bg-rose-500/10 text-rose-600 border-rose-500/20 dark:text-rose-400",
};

const COMPARISON = [
  {
    feature: "Biaya Potongan Transaksi (MDR)",
    factqris: "Rp 0 — 0% Fee Direct",
    traditional: "0.7% – 1.5% per transaksi",
  },
  {
    feature: "Pencairan Uang (Settlement)",
    factqris: "Instan — Langsung masuk rekening kamu",
    traditional: "H+1 s/d H+3 (Ditahan penyedia gateway)",
  },
  {
    feature: "Syarat Onboarding Merchant",
    factqris: "Tanpa KTP & Tanpa KYC berbelit",
    traditional: "KTP, NPWP, Akta PT/CV, Legalitas",
  },
  {
    feature: "Minimum Penarikan & Saldo Tertahan",
    factqris: "Rp 0 (Tanpa saldo mengendap)",
    traditional: "Min Rp 50.000 – Rp 100.000 + Biaya TF",
  },
  {
    feature: "Kecepatan Verifikasi Webhook",
    factqris: "Real-time < 1.8 detik via Forwarder",
    traditional: "Batch delay 1 – 15 menit",
  },
  {
    feature: "Verifikasi Keamanan Webhook",
    factqris: "Signature HMAC-SHA256 Bawaan",
    traditional: "Seringkali hanya IP Whitelist biasa",
  },
  {
    feature: "Simulator Sandbox & Testing",
    factqris: "Tersedia Gratis + Webhook Tester",
    traditional: "Harus verifikasi akun sandbox terpisah",
  },
];

const USE_CASES = [
  {
    icon: ShoppingBag,
    title: "Toko Online & E-Commerce",
    desc: "Otomatisasi pembayaran checkout di website toko Anda. Begitu pembeli scan QRIS, pesanan langsung 'Lunas & Diproses' tanpa upload bukti transfer.",
    badge: "E-Commerce",
    stat: "100% Otomatis",
  },
  {
    icon: Bot,
    title: "Bot WhatsApp & Telegram",
    desc: "Integrasikan ke bot WhatsApp (Baileys/Fonnte) atau Telegram bot untuk jualan voucher game, pulsa, PPOB, atau membership digital 24 jam nonstop.",
    badge: "Bot Automation",
    stat: "< 2s Response",
  },
  {
    icon: Store,
    title: "Kasir POS & Toko Offline",
    desc: "Tampilkan QR dinamis di layar monitor kasir atau tablet toko. Kasir tidak perlu membuka HP pribadi untuk cek mutasi atau konfirmasi manual.",
    badge: "Retail & POS",
    stat: "Bebas Cek Manual",
  },
  {
    icon: Coins,
    title: "Donasi, Masjid, & Komunitas",
    desc: "Terima donasi dan pembayaran iuran komunitas dengan nominal fleksibel dan verifikasi otomatis tanpa repot konfirmasi admin via WhatsApp.",
    badge: "Community & NGO",
    stat: "Transparan & Rapi",
  },
];

const CODE_EXAMPLES = {
  curl: `curl -X POST https://your-domain.com/api/public/invoices \\
  -H "Authorization: Bearer QRSK-factqris-live-key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 150000,
    "description": "Order #FQ-88219",
    "customerName": "Budi Santoso"
  }'`,
  javascript: `// Node.js / Express / Next.js
const response = await fetch("https://your-domain.com/api/public/invoices", {
  method: "POST",
  headers: {
    "Authorization": "Bearer QRSK-factqris-live-key",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    amount: 150000,
    description: "Order #FQ-88219",
    customerName: "Budi Santoso"
  })
});
const { pay_url, qr_payload, invoice_ref } = await response.json();
console.log("Invoice URL:", pay_url);`,
  php: `<?php
// PHP / Laravel Integration
$payload = [
    "amount" => 150000,
    "description" => "Order #FQ-88219",
    "customerName" => "Budi Santoso"
];

$ch = curl_init("https://your-domain.com/api/public/invoices");
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    "Authorization: Bearer QRSK-factqris-live-key",
    "Content-Type": "application/json"
]);
curl_setopt($ch, CURLOPT_POST, 1);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
$result = json_decode(curl_exec($ch), true);
curl_close($ch);

header("Location: " . $result["pay_url"]);
exit;`,
  python: `import requests
# Python / FastAPI / Django
url = "https://your-domain.com/api/public/invoices"
headers = {
    "Authorization": "Bearer QRSK-factqris-live-key",
    "Content-Type": "application/json"
}
data = {
    "amount": 150000,
    "description": "Order #FQ-88219",
    "customerName": "Budi Santoso"
}

resp = requests.post(url, json=data, headers=headers)
invoice = resp.json()
print("Invoice Pay URL:", invoice.get("pay_url"))`,
  whatsapp: `// WhatsApp Bot (Baileys / Node.js)
const { pay_url, qr_payload } = await createFactqrisInvoice({
  amount: 50000,
  description: "Topup Saldo #1029",
  customerName: "Siti Rahma"
});

// Kirim QR langsung ke chat customer
await sock.sendMessage(senderJid, {
  image: { url: pay_url + "/qr-image" },
  caption: \`Scan QRIS di atas untuk membayar Rp 50.482. Pembayaran terverifikasi otomatis dlm 2 detik!\`
});`,
};

const FAQS = [
  {
    q: "Apakah Factqris Gateway membutuhkan syarat KTP, NPWP, atau KYC manual?",
    a: "Sama sekali tidak. Factqris mengusung prinsip developer-first & UMKM-friendly tanpa syarat KTP, NPWP, atau proses KYC manual yang memperlambat Anda. Cukup mendaftar dengan email, buat invoice, dan Anda langsung mendapatkan API Key serta Webhook Secret untuk mulai menerima pembayaran hari ini juga.",
  },
  {
    q: "Bagaimana cara kerja 0% Fee tanpa potongan MDR?",
    a: "Factqris menghubungkan QRIS toko yang sudah Anda miliki (misal dari BCA, Mandiri, DANA, GoPay, OVO, ShopeePay) langsung dengan sistem verifikasi otomatis. Uang transfer dari pembeli 100% masuk langsung ke rekening bank atau e-wallet Anda tanpa mampir atau ditahan di perantara penampung.",
  },
  {
    q: "Apakah aman bagi akun bank dan e-wallet saya?",
    a: "Sangat aman. Aplikasi Android Factqris Forwarder sama sekali TIDAK MEMINTA username, password, atau PIN m-banking Anda. Forwarder hanya membaca notifikasi mutasi masuk publik melalui izin resmi sistem Android (NotificationListenerService) dan mengirimkan data nominal ke server Anda yang terenkripsi SSL/TLS.",
  },
  {
    q: "Bagaimana sistem membedakan pembayaran jika ada nominal yang sama?",
    a: "Factqris menggunakan algoritma Biaya Admin Dinamis (Dynamic Unique Admin Fee, misal +Rp 1 s/d +Rp 999). Nilai kode unik ini dimasukkan langsung ke dalam QRIS Dinamis sehingga pembeli scan dengan nominal pas. Ketika mutasi dengan nominal pas tersebut masuk, sistem mencocokkan invoice secara presisi 100%.",
  },
  {
    q: "Bagaimana cara kerja Webhook Callback ke website toko saya?",
    a: "Ketika pembayaran terkonfirmasi, server Factqris akan mengirimkan HTTP POST request ke URL Webhook Anda dengan payload JSON lengkap dan header signature HMAC-SHA256 (X-Factqris-Signature). Anda dapat memvalidasi signature tersebut untuk memastikan request benar-benar berasal dari server Factqris yang sah.",
  },
  {
    q: "Bisakah Factqris diintegrasikan ke Bot WhatsApp, Telegram, atau WooCommerce?",
    a: "Bisa! Factqris menyediakan REST API sederhana yang bisa dipanggil dari bahasa pemrograman apapun (PHP, Node.js, Python, Go) serta siap dihubungkan ke bot WhatsApp (Baileys), bot Telegram, plugin kasir POS, atau sistem e-commerce custom Anda.",
  },
  {
    q: "Apakah Factqris menyediakan simulator testing sebelum go-live?",
    a: "Ya! Dashboard Factqris memiliki fitur Simulator Pembayaran Sandbox dan Webhook Tester lengkap. Anda dapat membuat invoice uji coba, menekan tombol simulasi bayar, dan melihat pengiriman callback webhook secara instan beserta laporan latensi koneksinya.",
  },
];

function LandingPage() {
  const amountInputId = useId();
  const [baseAmount, setBaseAmount] = useState(150000);
  const [uniqueCode] = useState(482);
  const [simulatedPaid, setSimulatedPaid] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState("BCA Mobile");
  const [codeTab, setCodeTab] = useState<"curl" | "javascript" | "php" | "python" | "whatsapp">("curl");
  const [terminalView, setTerminalView] = useState<"checkout" | "webhook">("checkout");
  const [copied, setCopied] = useState(false);

  // MDR Calculator state
  const [monthlyRevenue, setMonthlyRevenue] = useState(25000000);
  const traditionalMdrFee = Math.round(monthlyRevenue * 0.007);
  const estimatedAnnualSavings = traditionalMdrFee * 12;

  const totalNominal = baseAmount + uniqueCode;

  function handleSimulatePayment() {
    setSimulatedPaid(true);
    toast.success(`Mutasi ${selectedProvider} Terdeteksi!`, {
      description: `Pembayaran Rp ${totalNominal.toLocaleString("id-ID")} berhasil diverifikasi via Webhook HMAC.`,
    });
  }

  function handleCopyCode() {
    void navigator.clipboard.writeText(CODE_EXAMPLES[codeTab]);
    setCopied(true);
    toast.success("Kode integrasi disalin ke clipboard!");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden relative">
      {/* Background Ambience */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 mesh-gradient opacity-30" />
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[550px] rounded-full bg-emerald-500/5 blur-[160px]" />
      </div>

      {/* ── DEALTECH TOPBAR TICKER ── */}
      <div className="relative z-50 border-b border-border/80 bg-card/60 backdrop-blur-md px-4 py-2 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400 text-[11px]">
              <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Sistem Operasional 99.98%
            </span>
            <span className="hidden sm:inline text-border">|</span>
            <span className="hidden md:inline text-muted-foreground">
              Latensi: <strong className="text-foreground">&lt; 1.8 detik</strong>
            </span>
          </div>

          <div className="flex items-center gap-3 text-[11px] sm:text-xs">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
              <BadgeCheck className="size-3.5" />
              0% Potongan MDR
            </span>
            <span className="text-border">|</span>
            <Link to="/docs" className="hover:text-foreground transition-colors font-medium">
              Dokumentasi API →
            </Link>
          </div>
        </div>
      </div>

      {/* ── DEALTECH SIMPLEHEADERV2 NAVBAR ── */}
      <header className="sticky top-0 z-50 border-b border-border/70 bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:py-3.5">
          <Link to="/" className="flex items-center gap-2.5 group shrink-0">
            <div className="grid size-9 place-items-center rounded-xl bg-emerald-500 text-white shadow-sm transition-transform group-hover:scale-105">
              <QrCode className="size-5 stroke-[2.2]" />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-base sm:text-lg font-bold tracking-tight text-foreground leading-none">
                Factqris<span className="text-emerald-600 dark:text-emerald-400">Gateway</span>
              </span>
              <span className="text-[10px] text-muted-foreground font-mono font-medium tracking-wider hidden sm:block">
                QRIS PAYMENT INFRASTRUCTURE
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground lg:flex">
            {[
              { href: "#produk", label: "Produk" },
              { href: "#cara-kerja", label: "Cara Kerja" },
              { href: "#kalkulator", label: "Kalkulator Hemat" },
              { href: "#perbandingan", label: "Keunggulan" },
              { href: "/docs", label: "Docs API" },
              { href: "#faq", label: "FAQ" },
            ].map(({ href, label }) => (
              <a
                key={label}
                href={href}
                className="transition-colors hover:text-foreground relative py-1 text-xs font-semibold"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Button asChild variant="ghost" size="sm" className="px-3 text-xs font-semibold h-9 rounded-lg">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button asChild size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 sm:px-4 h-9 text-xs font-semibold shadow-sm transition-all">
              <Link to="/auth">
                <span>Mulai Gratis</span>
                <ArrowRight className="size-3.5 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* ── DEALTECH HERO/SECTIONV6 STYLE HERO SECTION ── */}
      <section className="relative z-10 pt-12 pb-20 md:pt-20 md:pb-28">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            {/* DealTech Pill Eyebrow */}
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-5">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              INFRASTRUKTUR QRIS DINAMIS DEVELOPER-FIRST
            </div>

            {/* DealTech Title with Title Accent */}
            <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.2]">
              Infrastruktur Payment Gateway QRIS Dinamis Otomatis,{" "}
              <span className="inline-block px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 my-1">
                0% Potongan MDR
              </span>{" "}
              Dana Langsung ke Rekening Anda
            </h1>

            <p className="mt-5 max-w-xl text-base text-muted-foreground leading-relaxed">
              Hubungkan QRIS toko Anda menjadi payment gateway otomatis seketika. Terverifikasi instan via Android Forwarder, didukung Webhook HMAC-SHA256 dan dashboard analitik lengkap — tanpa biaya MDR dan tanpa syarat KTP/KYC manual.
            </p>

            {/* Action Buttons */}
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3.5 text-sm font-semibold shadow-sm transition-all">
                <Link to="/auth">
                  Buka Akun Merchant Gratis <ArrowRight className="size-4 ml-2" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl border-border hover:bg-accent px-5 py-3.5 text-sm font-semibold transition-all">
                <a href="#simulasi">
                  <Terminal className="size-4 mr-2 text-emerald-600 dark:text-emerald-400" />
                  Terminal Simulator
                </a>
              </Button>
            </div>

            {/* Feature Bullets */}
            <ul className="mt-8 grid gap-2.5 text-xs text-muted-foreground sm:grid-cols-2">
              {[
                "100% Direct Settlement (0% MDR)",
                "Tanpa Syarat KTP / KYC Manual",
                "Verifikasi Mutasi Otomatis < 1.8s",
                "Enkripsi Webhook HMAC-SHA256",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="flex size-4.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <Check className="size-3 stroke-[3]" />
                  </span>
                  <span className="font-medium text-foreground">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* ── DUAL-PANE INTERACTIVE TERMINAL ── */}
          <div id="simulasi">
            <div className="relative rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
              {/* Header with dual tabs */}
              <div className="flex items-center justify-between border-b border-border px-4 py-3 bg-muted/30">
                <div className="flex items-center gap-2.5">
                  <div className="flex gap-1.5">
                    <div className="size-2.5 rounded-full bg-red-400/80" />
                    <div className="size-2.5 rounded-full bg-yellow-400/80" />
                    <div className="size-2.5 rounded-full bg-green-400/80" />
                  </div>
                  <div className="flex bg-background p-0.5 rounded-lg border border-border text-[11px] font-medium ml-2">
                    <button
                      onClick={() => setTerminalView("checkout")}
                      className={`px-2.5 py-0.5 rounded-md transition-all ${
                        terminalView === "checkout"
                          ? "bg-muted text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Snap Checkout
                    </button>
                    <button
                      onClick={() => setTerminalView("webhook")}
                      className={`px-2.5 py-0.5 rounded-md transition-all flex items-center gap-1 ${
                        terminalView === "webhook"
                          ? "bg-muted text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Code2 className="size-3" /> Webhook Inspector
                    </button>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Simulator
                </span>
              </div>

              {terminalView === "checkout" ? (
                <div className="space-y-4 p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <QrCode className="size-4" />
                      </span>
                      <div>
                        <p className="font-mono text-xs font-semibold text-foreground">Invoice #FQ-99214</p>
                        <p className="text-[11px] text-muted-foreground">Toko Sembako Jaya • Order #1029</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                        simulatedPaid
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/25"
                          : "bg-amber-500/10 text-amber-600 border-amber-500/25"
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${simulatedPaid ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`} />
                      {simulatedPaid ? "LUNAS (PAID)" : "MENUNGGU BAYAR"}
                    </span>
                  </div>

                  {/* Amount input */}
                  <div className="space-y-1.5">
                    <label htmlFor={amountInputId} className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                      Nominal Tagihan
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground">Rp</span>
                        <input
                          id={amountInputId}
                          type="number"
                          step="5000"
                          value={baseAmount}
                          onChange={(e) => {
                            setBaseAmount(Number(e.target.value) || 10000);
                            setSimulatedPaid(false);
                          }}
                          className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 font-mono text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-center">
                        <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold block uppercase">Admin Unik</span>
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">+{uniqueCode}</span>
                      </div>
                    </div>
                  </div>

                  {/* QR Display */}
                  <div className="relative grid place-items-center rounded-xl border border-dashed border-border bg-muted/20 p-5">
                    <QrCode
                      className={`size-24 transition-all duration-300 ${
                        simulatedPaid ? "text-emerald-500 scale-90 opacity-20 blur-xs" : "text-foreground"
                      }`}
                    />
                    {simulatedPaid && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-emerald-500/10 backdrop-blur-xs p-4 text-center border border-emerald-500/20">
                        <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
                          <Check className="size-5 stroke-[3]" />
                        </div>
                        <p className="mt-2 font-display font-bold text-sm text-emerald-700 dark:text-emerald-300">Pembayaran Terverifikasi!</p>
                        <p className="text-[10px] text-muted-foreground font-mono">Webhook Sent: 200 OK (0.8s)</p>
                      </div>
                    )}
                  </div>

                  {/* Total */}
                  <div className="rounded-xl bg-muted/50 border border-border p-3">
                    <div className="flex justify-between items-center text-xs text-muted-foreground mb-0.5">
                      <span>Total Transfer Pas</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">Auto Matching</span>
                    </div>
                    <p className="font-display text-xl font-bold text-foreground">
                      Rp {totalNominal.toLocaleString("id-ID")}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">Simulasi mutasi masuk via: {selectedProvider}</p>
                  </div>

                  {/* Provider selector */}
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Pilih Saluran Pembayaran:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                        <button
                          key={prov}
                          onClick={() => setSelectedProvider(prov)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all border ${
                            selectedProvider === prov
                              ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30 font-semibold"
                              : "bg-background text-muted-foreground border-border hover:text-foreground"
                          }`}
                        >
                          {prov}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1">
                    {!simulatedPaid ? (
                      <Button
                        onClick={handleSimulatePayment}
                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-5"
                      >
                        <Zap className="size-3.5 mr-1.5" />
                        Trigger Mutasi Masuk ({selectedProvider})
                      </Button>
                    ) : (
                      <Button
                        onClick={() => setSimulatedPaid(false)}
                        variant="outline"
                        className="w-full rounded-xl border-border text-xs font-semibold py-5"
                      >
                        <RefreshCw className="size-3.5 mr-1.5" />
                        Ulangi Simulasi
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                /* WEBHOOK INSPECTOR VIEW */
                <div className="p-5 space-y-4">
                  <div className="rounded-xl border border-border bg-slate-950 p-4 font-mono text-xs text-slate-300 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-emerald-400 font-bold">POST /api/factqris-webhook</span>
                      <span className="text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded text-[10px]">200 OK (0.8s)</span>
                    </div>

                    <div className="space-y-1 text-[11px]">
                      <p className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">Headers:</p>
                      <p><span className="text-amber-300">X-Factqris-Signature:</span> sha256=9b82f10d4c82...</p>
                      <p><span className="text-amber-300">X-Factqris-Event:</span> invoice.paid</p>
                      <p><span className="text-amber-300">Content-Type:</span> application/json</p>
                    </div>

                    <div className="space-y-1 text-[11px] pt-2 border-t border-white/10">
                      <p className="text-slate-400 font-semibold uppercase tracking-wider text-[10px]">JSON Payload:</p>
                      <pre className="text-emerald-300 overflow-x-auto text-[11px] leading-relaxed">
{`{
  "event": "invoice.paid",
  "invoiceRef": "FQ-99214",
  "amount": 150000,
  "uniqueCode": 482,
  "totalAmount": 150482,
  "paidVia": "${selectedProvider}",
  "status": "PAID",
  "paidAt": "${new Date().toISOString()}"
}`}
                      </pre>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 p-3 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-500" />
                    <span>Signature HMAC-SHA256 menjamin payload tidak dapat dipalsukan.</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── SUPPORTED CHANNELS BAR ── */}
      <section className="relative z-10 border-y border-border bg-card/40 py-10">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-5">
            Mendukung Mutasi Masuk Dari 12 Bank &amp; E-Wallet Nasional
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
            {SUPPORTED_APPS.map((app) => (
              <div key={app.name} className="rounded-xl border border-border bg-card p-3 flex flex-col items-center gap-1.5 shadow-2xs hover:border-emerald-500/30 transition-all">
                <div className={`size-8 rounded-lg border flex items-center justify-center text-[11px] font-bold ${HUE_MAP[app.hue]}`}>
                  {app.initials}
                </div>
                <span className="text-xs font-semibold text-foreground">{app.name}</span>
                <span className="text-[9px] text-muted-foreground uppercase font-medium">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── DEALTECH CARDLISTV1 STYLE PRODUCTS SECTION ── */}
      <section id="produk" className="relative z-10 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              FITUR &amp; ARSITEKTUR
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Satu Infrastruktur untuk Seluruh Kebutuhan Pembayaran
            </h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Modul lengkap dari halaman checkout, mesin forwarder background 24/7, hingga webhook dispatcher otomatis.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {PRODUCTS.map((prod) => (
              <div key={prod.title} className="rounded-2xl border border-border bg-card p-6 flex flex-col justify-between shadow-2xs hover:shadow-sm hover:border-emerald-500/30 transition-all">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <prod.icon className="size-5 stroke-[2.2]" />
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                      {prod.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-foreground mb-2">{prod.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-4">{prod.desc}</p>
                </div>
                <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  <span>{prod.highlight}</span>
                  <CheckCircle2 className="size-3.5" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── STEPS PROGRESSION SECTION ── */}
      <section id="cara-kerja" className="relative z-10 border-t border-border bg-muted/20 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              ALUR KERJA
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              4 Langkah Cepat Menuju Otomatisasi
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Tanpa butuh izin payment gateway rumit atau sewa mesin EDC bulanan.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div key={step.title} className="rounded-2xl border border-border bg-card p-6 relative overflow-hidden shadow-2xs hover:border-emerald-500/30 transition-all">
                <span className="absolute -top-3 -right-1 font-display text-6xl font-black text-muted/30 select-none pointer-events-none">
                  {step.step}
                </span>
                <div className="relative">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 mb-4">
                    <step.icon className="size-5 stroke-[2.2]" />
                  </span>
                  <h3 className="font-display text-sm font-bold text-foreground mb-1.5">{step.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CALCULATOR SECTION (MDR SAVINGS) ── */}
      <section id="kalkulator" className="relative z-10 border-t border-border bg-card/40 py-20">
        <div className="mx-auto max-w-4xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              KALKULATOR PENGHEMATAN
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Berapa Uang yang Bisa Anda Hemat?
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Payment gateway tradisional memotong 0.7% MDR hingga 1.5% plus biaya penarikan. Bandingkan selisihnya dengan Factqris Gateway.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 md:p-8 shadow-sm">
            <div className="space-y-6">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="revenue-range" className="text-xs font-bold text-foreground">
                    Estimasi Omzet Transaksi QRIS Toko per Bulan:
                  </label>
                  <span className="font-display text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                    Rp {monthlyRevenue.toLocaleString("id-ID")}
                  </span>
                </div>
                <input
                  id="revenue-range"
                  type="range"
                  min="2000000"
                  max="150000000"
                  step="1000000"
                  value={monthlyRevenue}
                  onChange={(e) => setMonthlyRevenue(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer h-2 bg-muted rounded-lg"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground mt-1">
                  <span>Rp 2 Juta</span>
                  <span>Rp 75 Juta</span>
                  <span>Rp 150 Juta</span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 pt-4 border-t border-border">
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-xs text-muted-foreground font-medium">Potongan Gateway Biasa (0.7% MDR)</p>
                  <p className="font-display text-lg font-bold text-rose-600 dark:text-rose-400 mt-1">
                    -Rp {traditionalMdrFee.toLocaleString("id-ID")}/bln
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Belum termasuk biaya penarikan</p>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Potongan Factqris (0% MDR)</p>
                  <p className="font-display text-lg font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                    Rp 0 (100% Gratis)
                  </p>
                  <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">Langsung ke rekening Anda</p>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <p className="text-xs text-foreground font-semibold">Hemat per Tahun</p>
                  <p className="font-display text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                    Rp {estimatedAnnualSavings.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Uang bersih tetap di rekening Anda</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── USE CASES ── */}
      <section className="relative z-10 border-t border-border bg-muted/20 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              FLEKSIBILITAS TINGGI
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Cocok untuk Berbagai Model Bisnis
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Dirancang untuk developer, pemilik toko online, bot automation, hingga kasir UMKM offline.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((uc) => (
              <div key={uc.title} className="rounded-2xl border border-border bg-card p-6 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <uc.icon className="size-5 stroke-[2.2]" />
                    </span>
                    <span className="inline-flex items-center rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {uc.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-foreground mb-1.5">{uc.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-4">{uc.desc}</p>
                </div>
                <div className="pt-3 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground font-medium">
                  <span>Hasil:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{uc.stat}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── COMPARISON MATRIX TABLE ── */}
      <section id="perbandingan" className="relative z-10 border-t border-border bg-card/40 py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              PERBANDINGAN
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Factqris vs Gateway Tradisional
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">Lihat alasan mengapa merchant beralih ke Factqris Gateway.</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm">
            <table className="w-full text-left border-collapse min-w-[620px] text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="py-3.5 px-6 font-bold text-muted-foreground uppercase tracking-wider">Fitur Layanan</th>
                  <th className="py-3.5 px-6 font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider bg-emerald-500/5">
                    ⚡ Factqris Gateway
                  </th>
                  <th className="py-3.5 px-6 font-bold text-muted-foreground uppercase tracking-wider">Gateway Biasa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3.5 px-6 font-semibold text-foreground">{row.feature}</td>
                    <td className="py-3.5 px-6 font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/4">
                      <span className="flex items-center gap-2">
                        <Check className="size-3.5 shrink-0 stroke-[3] text-emerald-500" />
                        {row.factqris}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-muted-foreground">{row.traditional}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── DEVELOPER API & SDK SECTION ── */}
      <section id="api" className="relative z-10 border-t border-border py-20">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              DEVELOPER FIRST
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Integrasi API Cepat dalam 1 Endpoint
            </h2>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              Buat charge invoice baru melalui REST API JSON sederhana. Dapatkan URL pembayaran otomatis dan tangkap mutasi lunas secara instan via Webhook HMAC-SHA256.
            </p>

            <div className="mt-6 rounded-xl border border-emerald-500/20 bg-emerald-500/6 p-4 flex items-start gap-3">
              <ShieldCheck className="size-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-bold text-foreground">Keamanan Berlapis Standar Fintech</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                  HMAC-SHA256 signature verification • TLS 1.3 Encryption • Rate limiting sliding window • API Key Auth
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3 text-xs font-semibold shadow-sm transition-all">
                <Link to="/auth">Dapatkan API Key Gratis <ArrowRight className="size-3.5 ml-1.5" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl border-border hover:bg-accent px-5 py-3 text-xs font-semibold">
                <Link to="/android">Unduh Forwarder APK</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Code Editor */}
          <div className="overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-sm">
            <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-4 py-3">
              <div className="flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="size-2.5 rounded-full bg-red-500/80" />
                  <div className="size-2.5 rounded-full bg-yellow-500/80" />
                  <div className="size-2.5 rounded-full bg-green-500/80" />
                </div>
                <span className="font-mono text-xs text-slate-400 ml-1">SDK &amp; Integration</span>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto">
                {(["curl", "javascript", "php", "python", "whatsapp"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCodeTab(tab)}
                    className={`rounded-md px-2 py-1 text-[11px] font-mono uppercase font-medium transition-all ${
                      codeTab === tab
                        ? "bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab === "whatsapp" ? "WhatsApp Bot" : tab}
                  </button>
                ))}
                <button
                  onClick={handleCopyCode}
                  className="ml-1.5 flex items-center gap-1 rounded-md bg-white/10 border border-white/15 px-2 py-1 text-[11px] font-mono text-slate-300 hover:bg-white/20 transition-all"
                >
                  {copied ? <Check className="size-3 text-emerald-400 stroke-[3]" /> : <Copy className="size-3" />}
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-emerald-300">
              <code>{CODE_EXAMPLES[codeTab]}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* ── FAQ SECTION (DEALTECH ACCORDION STYLE) ── */}
      <section id="faq" className="relative z-10 border-t border-border bg-card/30 py-20">
        <div className="mx-auto max-w-3xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
              TANYA JAWAB
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">Pertanyaan Umum (FAQ)</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Semua yang perlu Anda ketahui tentang aktivasi, keamanan, dan integrasi Factqris Gateway.
            </p>
          </div>

          <Accordion type="single" collapsible className="w-full space-y-2.5">
            {FAQS.map((faq, index) => (
              <AccordionItem
                key={faq.q}
                value={`item-${index}`}
                className="rounded-xl border border-border bg-card px-5 shadow-2xs hover:border-emerald-500/30 transition-all"
              >
                <AccordionTrigger className="text-left font-display text-xs sm:text-sm font-bold text-foreground hover:no-underline py-4">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="text-xs sm:text-sm text-muted-foreground leading-relaxed pb-4 pt-0.5">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          <div className="mt-10 text-center rounded-2xl border border-border bg-card p-6 shadow-2xs">
            <p className="text-sm font-bold text-foreground">Masih punya pertanyaan teknis lainnya?</p>
            <p className="text-xs text-muted-foreground mt-1 mb-4">
              Tim support kami siap membantu kendala integrasi atau setup APK Forwarder toko Anda.
            </p>
            <Button asChild size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2">
              <Link to="/auth">Buat Akun &amp; Hubungi Support</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ── DEALTECH CTA BANNER STYLE ── */}
      <section className="relative z-10 border-t border-border py-16">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/10 via-card to-teal-500/10 p-8 sm:p-12 shadow-sm relative overflow-hidden">
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 mb-3">
                MULAI SEKARANG
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground mb-3">
                Siap Menerima Pembayaran QRIS Otomatis Tanpa Potongan?
              </h2>
              <p className="text-sm text-muted-foreground mb-6 max-w-lg mx-auto leading-relaxed">
                Bergabung dengan ribuan merchant dan developer yang menikmati settlement instan 0% MDR. Mulai sekarang tanpa syarat KTP/KYC manual.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-7 py-3.5 text-sm font-semibold shadow-sm transition-all">
                  <Link to="/auth">Daftar Merchant Gratis <ArrowRight className="size-4 ml-1.5" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-xl border-border hover:bg-accent px-6 py-3.5 text-sm font-semibold">
                  <Link to="/android">Unduh Forwarder APK</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── DEALTECH SIMPLEFOOTERV2 STYLE MULTI-COLUMN FOOTER ── */}
      <footer className="relative z-10 border-t border-border py-14 bg-card">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-8 md:grid-cols-[2fr_1fr_1fr_1fr]">
            {/* Brand column */}
            <div>
              <Link to="/" className="flex items-center gap-2.5 mb-3">
                <div className="grid size-8 place-items-center rounded-xl bg-emerald-500 text-white shadow-2xs">
                  <QrCode className="size-4 stroke-[2.2]" />
                </div>
                <span className="font-display font-bold text-foreground">Factqris Gateway</span>
              </Link>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xs mb-4">
                Infrastruktur payment gateway QRIS dinamis otomatis developer-first di Indonesia. 0% Fee MDR, settlement instan, dan webhook HMAC-SHA256 tanpa syarat KTP/KYC.
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Sistem Operasional 99.98% SLA
              </span>
            </div>

            {/* Products column */}
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Produk</p>
              <ul className="space-y-2">
                {[
                  { href: "#produk", label: "Snap Checkout QRIS" },
                  { href: "#produk", label: "Forwarder Engine 2.0" },
                  { href: "#produk", label: "Webhook Dispatcher" },
                  { href: "#kalkulator", label: "Kalkulator Penghematan" },
                  { href: "/android", label: "Aplikasi APK Android" },
                ].map(({ href, label }) => (
                  <li key={label}>
                    <a href={href} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Developer column */}
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Developer</p>
              <ul className="space-y-2">
                {[
                  { href: "#api", label: "REST API JSON" },
                  { href: "#api", label: "HMAC-SHA256 Signature" },
                  { href: "#api", label: "Node.js / Express SDK" },
                  { href: "#api", label: "PHP / Laravel SDK" },
                  { href: "#api", label: "WhatsApp Bot (Baileys)" },
                  { href: "#simulasi", label: "Sandbox Simulator" },
                ].map(({ href, label }) => (
                  <li key={label}>
                    <a href={href} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Account & Company column */}
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-3">Akun &amp; Bantuan</p>
              <ul className="space-y-2">
                {[
                  { to: "/auth", label: "Masuk Dashboard Merchant" },
                  { to: "/auth", label: "Daftar Akun Baru (Free)" },
                  { to: "/android", label: "Download Forwarder APK" },
                  { to: "#faq", label: "Pusat Bantuan & FAQ" },
                ].map(({ to, label }) => (
                  <li key={label}>
                    <Link to={to} className="text-xs text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-border flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground">
            <p>© {new Date().getFullYear()} Factqris Gateway. Developer-First Payment Infrastructure Indonesia.</p>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="flex items-center gap-1">
                <Lock className="size-3 text-emerald-500" />
                TLS 1.3 Bank-Grade
              </span>
              <span>•</span>
              <span>HMAC-SHA256 Signature</span>
              <span>•</span>
              <span>DDoS Shield Protected</span>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
