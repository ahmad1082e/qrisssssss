import { useId, useState, useEffect } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  BellRing,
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
  Eye,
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
  ShieldAlert,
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
    body: "Masukkan string payload QRIS statis toko yang Anda miliki dari BCA, DANA, GoPay, OVO, atau ShopeePay. Sistem membaca nama merchant & NMID secara otomatis.",
    step: "01",
  },
  {
    icon: Repeat,
    title: "2. Generate QRIS Dinamis",
    body: "Setiap transaksi mendapat QRIS dengan kode admin unik otomatis (misal Rp 150.482). Tagihan terkunci di QR sehingga pembeli terhindar dari salah transfer.",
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
    desc: "Halaman checkout virtual responsif dengan QRIS Dinamis resmi, badge GPN, instruksi pembayaran multi-bank, countdown timer, dan audio chime pelunasan.",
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
    desc: "Sistem pengiriman callback HTTP terenkripsi signature HMAC-SHA256 dengan mekanisme retry eksponensial (hingga 5x percobaan) dan latency report.",
    badge: "API",
    highlight: "HMAC-SHA256 Signature",
  },
  {
    icon: Sliders,
    title: "Dynamic Admin Fee Engine",
    desc: "Algoritma unik alokasi biaya admin pencegah collision nominal antar transaksi yang terjadi bersamaan. Menjamin 100% presisi identifikasi tagihan.",
    badge: "Algorithm",
    highlight: "Collision-Free Matching",
  },
  {
    icon: Terminal,
    title: "Sandbox Simulator & Tester",
    desc: "Lingkungan pengujian lengkap untuk simulasi pembayaran invoice dan uji respon webhook dengan laporan latensi langsung sebelum implementasi produksi.",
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

const TRUST_BADGES = [
  { icon: Lock, label: "HMAC SHA-256", desc: "Signature webhook anti-tamper" },
  { icon: Shield, label: "End-to-End TLS", desc: "Enkripsi transmisi bank-grade" },
  { icon: ShieldCheck, label: "Tanpa KYC Rumit", desc: "Langsung integrasi hari ini" },
  { icon: Activity, label: "99.98% Uptime", desc: "Monitoring 24/7 nonstop" },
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
  blue: "bg-blue-500/10 text-blue-600 border-blue-200 dark:border-blue-800 dark:text-blue-400",
  sky: "bg-sky-500/10 text-sky-600 border-sky-200 dark:border-sky-800 dark:text-sky-400",
  green: "bg-emerald-500/10 text-emerald-600 border-emerald-200 dark:border-emerald-800 dark:text-emerald-400",
  purple: "bg-purple-500/10 text-purple-600 border-purple-200 dark:border-purple-800 dark:text-purple-400",
  orange: "bg-orange-500/10 text-orange-600 border-orange-200 dark:border-orange-800 dark:text-orange-400",
  yellow: "bg-yellow-500/10 text-yellow-600 border-yellow-200 dark:border-yellow-800 dark:text-yellow-400",
  cyan: "bg-cyan-500/10 text-cyan-600 border-cyan-200 dark:border-cyan-800 dark:text-cyan-400",
  red: "bg-red-500/10 text-red-600 border-red-200 dark:border-red-800 dark:text-red-400",
};

const COMPARISON = [
  {
    feature: "Biaya Potongan Transaksi (MDR)",
    factqris: "Rp 0 — 0% Fee Direct",
    traditional: "0.7% – 1.5% per transaksi",
    highlight: true,
  },
  {
    feature: "Pencairan Uang (Settlement)",
    factqris: "Instan — Langsung masuk rekening kamu",
    traditional: "H+1 s/d H+3 (Ditahan penyedia PGO)",
    highlight: true,
  },
  {
    feature: "Syarat Onboarding Merchant",
    factqris: "Tanpa KTP & Tanpa KYC berbelit",
    traditional: "KTP, NPWP, Akta PT/CV, Legalitas",
    highlight: true,
  },
  {
    feature: "Minimum Penarikan & Saldo Mengendap",
    factqris: "Rp 0 (Tanpa saldo tertahan)",
    traditional: "Min Rp 50.000 – Rp 100.000 + Biaya TF",
    highlight: true,
  },
  {
    feature: "Kecepatan Verifikasi Webhook",
    factqris: "Real-time < 1.8 detik via Forwarder",
    traditional: "Batch delay 1 – 15 menit",
    highlight: true,
  },
  {
    feature: "Verifikasi Keamanan Webhook",
    factqris: "Signature HMAC-SHA256 Bawaan",
    traditional: "Seringkali hanya IP Whitelist biasa",
    highlight: true,
  },
  {
    feature: "Simulator Sandbox & Testing",
    factqris: "Tersedia Gratis + Webhook Tester",
    traditional: "Harus verifikasi akun sandbox terpisah",
    highlight: false,
  },
];

const PRICING_TIERS = [
  {
    name: "Starter UMKM",
    price: "Rp 0",
    period: "/ selamanya gratis",
    desc: "Sangat ideal untuk toko online pemula, UMKM, dan perorangan yang ingin otomatisasi QRIS tanpa modal.",
    badge: "Paling Populer",
    popular: true,
    features: [
      "0% Potongan Biaya Transaksi (Rp 0 MDR)",
      "Settlement Langsung ke Rekening Pribadi",
      "Unlimited Transaksi QRIS Dinamis",
      "1 Perangkat Android Forwarder Aktif",
      "REST API & Webhook HMAC-SHA256",
      "Halaman Virtual Checkout Snap",
      "Dukungan Komunitas & Update Gratis",
    ],
    ctaText: "Mulai Gratis Sekarang",
    ctaLink: "/auth",
  },
  {
    name: "Pro Developer & Bisnis",
    price: "Rp 49.000",
    period: "/ bulan (atau gratis)",
    desc: "Untuk bisnis yang membutuhkan multi-device forwarder, prioritas antrean webhook, dan integrasi multi-toko.",
    badge: "Skala Besar",
    popular: false,
    features: [
      "Semua fitur di paket Starter UMKM",
      "Multi-Device Android Forwarder (Hingga 5 HP)",
      "Prioritas Webhook Dispatch (< 1 Detik)",
      "Multi-Tenant QRIS Statis (Banyak Toko)",
      "Sandbox Simulator Tanpa Batas",
      "Riwayat Log Transaksi 1 Tahun & Export CSV",
      "Dukungan Teknis Prioritas via WhatsApp",
    ],
    ctaText: "Pilih Paket Pro",
    ctaLink: "/auth",
  },
  {
    name: "Enterprise & Platform",
    price: "Custom",
    period: "/ kebutuhan khusus",
    desc: "Dirancang untuk platform SaaS, franchise, marketplace, atau payment integrator dengan volume tinggi.",
    badge: "Custom SLA",
    popular: false,
    features: [
      "Semua fitur di paket Pro Developer",
      "Unlimited Multi-Device Forwarder",
      "Dedicated High-Performance Server Instance",
      "Garansi SLA Uptime 99.99%",
      "Custom Webhook Formatting & Signature",
      "Whitelabel Halaman Checkout",
      "Dedicated Account Manager 24/7",
    ],
    ctaText: "Hubungi Tim Sales",
    ctaLink: "/auth",
  },
];

const USE_CASES = [
  {
    icon: ShoppingBag,
    title: "Toko Online & E-Commerce",
    desc: "Otomatisasi pembayaran checkout di website toko Anda. Begitu pembeli scan QRIS, status pesanan di database langsung 'Lunas & Diproses' tanpa perlu upload bukti transfer.",
    badge: "E-Commerce",
    stat: "100% Otomatis",
  },
  {
    icon: Bot,
    title: "Bot WhatsApp & Telegram",
    desc: "Integrasikan ke bot WhatsApp (Baileys/Fonnte) atau Telegram bot untuk jualan voucher game, pulsa, PPOB, atau membership digital secara otomatis 24 jam nonstop.",
    badge: "Bot Automation",
    stat: "< 2s Response",
  },
  {
    icon: Store,
    title: "Kasir POS & Toko Offline",
    desc: "Tampilkan QR dinamis di layar monitor kasir atau tablet toko. Kasir tidak perlu repot membuka HP pribadi untuk cek mutasi atau mengonfirmasi pembayaran pelanggan.",
    badge: "Retail & POS",
    stat: "Bebas Cek Manual",
  },
  {
    icon: Coins,
    title: "Donasi, Masjid, & Komunitas",
    desc: "Terima donasi dan pembayaran iuran komunitas dengan nominal fleksibel dan verifikasi otomatis tanpa pembeli harus repot konfirmasi admin via WhatsApp.",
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
    "Content-Type: application/json"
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
      {/* Ambient Cyber / Mesh Glow */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 mesh-gradient" />
        <div className="absolute -top-64 left-1/2 -translate-x-1/2 w-[1000px] h-[650px] rounded-full bg-primary/8 blur-[140px] glow-pulse" />
        <div className="absolute top-1/3 -left-64 w-[600px] h-[600px] rounded-full bg-emerald-400/6 blur-[120px] float-slow" />
        <div className="absolute bottom-1/4 -right-64 w-[600px] h-[500px] rounded-full bg-teal-500/5 blur-[120px] float-slow" />
        <div className="absolute inset-0 bg-dot-pattern opacity-35" />
      </div>

      {/* ===== ENTERPRISE STATUS TICKER TOPBAR ===== */}
      <div className="relative z-50 border-b border-border/70 bg-card/60 backdrop-blur-md px-4 py-2 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
              <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
              Sistem Operasional 99.98%
            </span>
            <span className="hidden sm:inline text-border">|</span>
            <span className="hidden md:inline">Kecepatan Verifikasi: <strong className="text-foreground">&lt; 1.8 detik</strong></span>
            <span className="hidden lg:inline text-border">|</span>
            <span className="hidden lg:inline">Enkripsi: <strong className="text-foreground">HMAC-SHA256 &amp; TLS 1.3</strong></span>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
              <BadgeCheck className="size-3.5" />
              0% Fee MDR • Direct Settlement
            </span>
            <span className="text-border">|</span>
            <Link to="/auth" className="hover:text-foreground transition-colors font-medium">
              API Docs →
            </Link>
          </div>
        </div>
      </div>

      {/* ===== NAVBAR ===== */}
      <header className="sticky top-0 z-50 glass-nav">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="relative grid size-9 place-items-center rounded-xl overflow-hidden shadow-sm">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600" />
              <QrCode className="relative size-5 text-white stroke-[2.5]" />
            </div>
            <div className="flex flex-col">
              <span className="font-display text-lg font-bold tracking-tight text-foreground leading-none">
                Factqris<span className="gradient-text">Gateway</span>
              </span>
              <span className="text-[10px] text-muted-foreground font-mono font-medium tracking-wider">
                ENTERPRISE PAYMENT INFRASTRUCTURE
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground lg:flex">
            {[
              { href: "#produk", label: "Produk" },
              { href: "#cara-kerja", label: "Cara Kerja" },
              { href: "#kalkulator", label: "Kalkulator Hemat" },
              { href: "#pricing", label: "Tarif" },
              { href: "#perbandingan", label: "Keunggulan" },
              { href: "#api", label: "API & Webhook" },
              { href: "#faq", label: "FAQ" },
            ].map(({ href, label }) => (
              <a
                key={href}
                href={href}
                className="transition-colors hover:text-foreground relative py-1 group"
              >
                {label}
                <span className="absolute bottom-0 left-0 h-px w-0 bg-primary transition-all duration-300 group-hover:w-full" />
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="sm" className="font-medium text-muted-foreground hover:text-foreground">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button asChild size="sm" className="neo-btn-emerald px-4 py-2 text-sm rounded-lg shadow-sm">
              <Link to="/auth">
                Mulai Gratis <ArrowRight className="size-3.5 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* ===== ENTERPRISE HERO ===== */}
      <section className="relative z-10 pt-16 pb-24 md:pt-24 md:pb-32">
        <div className="mx-auto grid max-w-6xl gap-16 px-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shadow-sm mb-6 fade-in">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              Fintech-Grade QRIS Infrastructure • Tanpa KYC &amp; 0% MDR
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.12] tracking-tight fade-up sm:text-5xl lg:text-6xl">
              Payment Gateway QRIS Dinamis Otomatis, <br className="hidden sm:block" />
              <span className="gradient-text">Dana 100% Langsung</span> ke Rekening Anda
            </h1>

            <p className="mt-6 max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed fade-up">
              Ubah QRIS toko Anda menjadi infrastruktur payment gateway instan. Dilengkapi verifikasi mutasi otomatis via aplikasi Android Forwarder, signature HMAC-SHA256, dan dashboard analitik lengkap — <strong className="text-foreground">bebas potongan 0% MDR</strong> dan tanpa syarat KTP/KYC berbelit.
            </p>

            <div className="mt-8 flex flex-wrap gap-3 fade-up">
              <Button asChild size="lg" className="neo-btn-emerald px-7 py-3.5 text-base rounded-xl">
                <Link to="/auth">
                  Buka Akun Merchant Gratis <ArrowRight className="size-4 ml-2" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="px-6 py-3.5 text-base rounded-xl border-border hover:border-primary/30 hover:bg-accent/50 transition-all">
                <a href="#simulasi">
                  <Sparkles className="size-4 mr-2 text-amber-500" />
                  Terminal Simulator
                </a>
              </Button>
            </div>

            {/* Feature Bullets */}
            <ul className="mt-10 grid gap-3 text-sm text-muted-foreground fade-up sm:grid-cols-2">
              {[
                "100% Direct Settlement (0% MDR)",
                "Tanpa Syarat KTP / KYC Manual",
                "Verifikasi Mutasi Otomatis < 1.8s",
                "Enkripsi Webhook HMAC-SHA256",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/20">
                    <Check className="size-3 text-emerald-500 stroke-[3]" />
                  </span>
                  <span className="font-medium text-foreground">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* DUAL-PANE INTERACTIVE TERMINAL (CHECKOUT & WEBHOOK INSPECTOR) */}
          <div id="simulasi" className="fade-up">
            <div className="relative rounded-2xl border border-border bg-card/95 shadow-[0_8px_40px_-12px_oklch(0.12_0.015_250/0.18)] backdrop-blur-xl overflow-hidden">
              {/* Header with dual tabs */}
              <div className="flex items-center justify-between border-b border-border px-5 py-3 bg-muted/40">
                <div className="flex items-center gap-2.5">
                  <div className="flex gap-1.5">
                    <div className="size-2.5 rounded-full bg-red-400/80" />
                    <div className="size-2.5 rounded-full bg-yellow-400/80" />
                    <div className="size-2.5 rounded-full bg-green-400/80" />
                  </div>
                  <div className="flex bg-muted/80 p-0.5 rounded-lg border border-border text-[11px] font-medium ml-2">
                    <button
                      onClick={() => setTerminalView("checkout")}
                      className={`px-2.5 py-0.5 rounded-md transition-all ${
                        terminalView === "checkout"
                          ? "bg-background text-foreground shadow-sm font-semibold"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Snap Checkout
                    </button>
                    <button
                      onClick={() => setTerminalView("webhook")}
                      className={`px-2.5 py-0.5 rounded-md transition-all flex items-center gap-1 ${
                        terminalView === "webhook"
                          ? "bg-background text-foreground shadow-sm font-semibold"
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
                      <div className="size-10 rounded-xl icon-grad">
                        <QrCode className="size-5 stroke-[2]" />
                      </div>
                      <div>
                        <p className="font-mono text-xs font-semibold text-foreground">Invoice #FQ-99214</p>
                        <p className="text-[11px] text-muted-foreground">Toko Sembako Jaya • Order #1029</p>
                      </div>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                      simulatedPaid
                        ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 dark:text-emerald-400"
                        : "bg-amber-500/10 text-amber-600 border border-amber-500/20 dark:text-amber-400"
                    }`}>
                      <span className={`size-1.5 rounded-full ${simulatedPaid ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`} />
                      {simulatedPaid ? "LUNAS (PAID)" : "MENUNGGU BAYAR"}
                    </span>
                  </div>

                  {/* Amount input */}
                  <div className="space-y-1.5">
                    <label htmlFor={amountInputId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      Nominal Tagihan
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">Rp</span>
                        <input
                          id={amountInputId}
                          type="number"
                          step="5000"
                          value={baseAmount}
                          onChange={(e) => {
                            setBaseAmount(Number(e.target.value) || 10000);
                            setSimulatedPaid(false);
                          }}
                          className="neo-input w-full rounded-xl py-2 pl-10 pr-3 font-mono text-sm font-medium"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3 py-1.5 text-center">
                        <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block uppercase">Admin Unik</span>
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">+{uniqueCode}</span>
                      </div>
                    </div>
                  </div>

                  {/* QR Display */}
                  <div className="relative grid place-items-center rounded-xl border border-dashed border-border bg-muted/40 p-6 neo-scanline">
                    <QrCode
                      className={`size-28 transition-all duration-500 ${
                        simulatedPaid ? "text-emerald-500 scale-90 opacity-15 blur-sm" : "text-primary hover:scale-105"
                      }`}
                    />
                    {simulatedPaid && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-emerald-500/10 backdrop-blur-sm p-4 text-center border border-emerald-500/20 animate-in fade-in zoom-in duration-300">
                        <div className="flex size-12 items-center justify-center rounded-full bg-emerald-500 shadow-[0_0_20px_oklch(0.56_0.14_155/0.4)]">
                          <Check className="size-6 text-white stroke-[3]" />
                        </div>
                        <p className="mt-2.5 font-display font-bold text-base text-emerald-700 dark:text-emerald-300">Pembayaran Terverifikasi!</p>
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5">Webhook Sent: 200 OK (0.8s)</p>
                      </div>
                    )}
                  </div>

                  {/* Total */}
                  <div className="rounded-xl bg-muted/60 border border-border p-3.5">
                    <div className="flex justify-between items-center text-xs text-muted-foreground mb-1">
                      <span>Total Transfer Pas</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">Auto Matching</span>
                    </div>
                    <p className="font-display text-2xl font-bold text-foreground">
                      Rp {totalNominal.toLocaleString("id-ID")}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">Simulasi notifikasi masuk via: {selectedProvider}</p>
                  </div>

                  {/* Provider selector */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Pilih Simulasi Bank/E-Wallet:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                        <button
                          key={prov}
                          onClick={() => setSelectedProvider(prov)}
                          className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all border ${
                            selectedProvider === prov
                              ? "bg-primary/10 text-primary border-primary/25 shadow-sm"
                              : "bg-card text-muted-foreground border-border hover:border-primary/20 hover:text-foreground"
                          }`}
                        >
                          {prov}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pt-1">
                    {!simulatedPaid ? (
                      <button
                        onClick={handleSimulatePayment}
                        className="w-full neo-btn-emerald rounded-xl py-3 text-sm"
                      >
                        <Zap className="size-4 fill-current mr-1.5" />
                        Trigger Mutasi Masuk ({selectedProvider})
                      </button>
                    ) : (
                      <button
                        onClick={() => setSimulatedPaid(false)}
                        className="w-full neo-btn rounded-xl py-3 text-sm bg-muted border-border text-foreground"
                      >
                        <RefreshCw className="size-4 mr-1.5" />
                        Ulangi Simulasi
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* WEBHOOK INSPECTOR VIEW */
                <div className="p-5 space-y-4">
                  <div className="rounded-xl border border-border bg-[oklch(0.1_0.02_248)] p-4 font-mono text-xs text-slate-300 space-y-3">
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
                    <span>Signature HMAC-SHA256 menjamin payload tidak bisa dipalsukan oleh siapapun.</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===== SUPPORTED CHANNELS BAR ===== */}
      <section className="relative z-10 border-y border-border bg-card/60 backdrop-blur-sm py-12">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-6">
            MENDUKUNG MUTASI DARI BANK &amp; E-WALLET NASIONAL TERBESAR
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {SUPPORTED_APPS.map((app) => (
              <div key={app.name} className="glass-card-hover p-3.5 flex flex-col items-center gap-2">
                <div className={`size-10 rounded-xl border flex items-center justify-center text-xs font-bold ${HUE_MAP[app.hue]}`}>
                  {app.initials}
                </div>
                <span className="text-xs font-semibold text-foreground">{app.name}</span>
                <span className="text-[9px] text-muted-foreground uppercase tracking-wider font-medium">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== PRODUCT SUITE ARCHITECTURE ===== */}
      <section id="produk" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-3">Ekosistem Lengkap</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Arsitektur Produk Factqris Gateway</h2>
            <p className="mt-3 text-muted-foreground">
              Satu infrastruktur menyeluruh yang mengotomatisasi seluruh alur pembuatan, verifikasi, hingga pelaporan pembayaran QRIS.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {PRODUCTS.map((prod) => (
              <div key={prod.title} className="glass-card-hover p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="size-11 icon-grad">
                      <prod.icon className="size-5 stroke-[2]" />
                    </div>
                    <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                      {prod.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-foreground mb-2">{prod.title}</h3>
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

      {/* ===== STEPS SECTION ===== */}
      <section id="cara-kerja" className="relative z-10 border-t border-border bg-muted/20 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-3">Langkah Mudah</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Bagaimana Cara Kerjanya?</h2>
            <p className="mt-3 text-muted-foreground">
              4 alur kerja otomatis tanpa butuh izin payment gateway rumit atau sewa mesin EDC bulanan.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div key={step.title} className="glass-card-hover p-6 group relative overflow-hidden">
                <span className="absolute -top-3 -right-2 font-display text-7xl font-black text-muted/20 select-none pointer-events-none">{step.step}</span>
                <div className="relative">
                  <div className="size-11 icon-grad mb-4">
                    <step.icon className="size-5 stroke-[2]" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-foreground mb-2">{step.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== CALCULATOR SECTION (MDR SAVINGS) ===== */}
      <section id="kalkulator" className="relative z-10 border-t border-border bg-card/50 py-24">
        <div className="mx-auto max-w-4xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="neo-badge mb-3">Kalkulator Penghematan</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Berapa Uang yang Bisa Kamu Hemat?</h2>
            <p className="mt-3 text-muted-foreground">
              Payment gateway tradisional memotong 0.7% MDR hingga 1.5% plus biaya penarikan tiap transaksi. Lihat selisihnya jika pakai Factqris Gateway.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 md:p-8 shadow-card glass-card">
            <div className="space-y-6">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="revenue-range" className="text-sm font-semibold text-foreground">
                    Estimasi Omzet Transaksi QRIS Toko Kamu per Bulan:
                  </label>
                  <span className="font-display text-lg font-bold text-primary">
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
                <div className="flex justify-between text-[11px] text-muted-foreground mt-1">
                  <span>Rp 2 Juta</span>
                  <span>Rp 75 Juta</span>
                  <span>Rp 150 Juta</span>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3 pt-4 border-t border-border">
                <div className="rounded-xl border border-border bg-muted/30 p-4">
                  <p className="text-xs text-muted-foreground font-medium">Potongan Gateway Biasa (0.7% MDR)</p>
                  <p className="font-display text-xl font-bold text-destructive mt-1">
                    -Rp {traditionalMdrFee.toLocaleString("id-ID")}/bln
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">Belum termasuk biaya penarikan dana</p>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Potongan Factqris (0% MDR)</p>
                  <p className="font-display text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                    Rp 0 (100% Gratis)
                  </p>
                  <p className="text-[11px] text-emerald-600/80 dark:text-emerald-400/80 mt-1">Langsung masuk ke rekening kamu</p>
                </div>

                <div className="rounded-xl border border-primary/40 bg-primary/8 p-4">
                  <p className="text-xs text-foreground font-semibold">Total Yang Kamu Hemat per Tahun</p>
                  <p className="font-display text-2xl font-black text-primary mt-1">
                    Rp {estimatedAnnualSavings.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">Uang bersih tetap di kantongmu</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== PRICING PLANS SECTION ===== */}
      <section id="pricing" className="relative z-10 border-t border-border py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-3">Tarif Transparan</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Pilihan Paket Sederhana &amp; Jujur</h2>
            <p className="mt-3 text-muted-foreground">
              Mulai gratis selamanya untuk UMKM, upgrade jika membutuhkan skala enterprise dan multi-device.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`rounded-2xl border p-6 flex flex-col justify-between transition-all ${
                  tier.popular
                    ? "border-emerald-500/50 bg-card shadow-[0_8px_40px_-12px_oklch(0.52_0.14_168/0.25)] relative ring-2 ring-emerald-500/20"
                    : "border-border bg-card/60 shadow-card"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
                      {tier.name}
                    </span>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      tier.popular
                        ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/25 dark:text-emerald-400"
                        : "bg-muted text-muted-foreground border border-border"
                    }`}>
                      {tier.badge}
                    </span>
                  </div>

                  <div className="mb-4">
                    <span className="font-display text-3xl font-black text-foreground">{tier.price}</span>
                    <span className="text-xs text-muted-foreground ml-1">{tier.period}</span>
                  </div>

                  <p className="text-xs text-muted-foreground leading-relaxed mb-6 pb-6 border-b border-border">
                    {tier.desc}
                  </p>

                  <ul className="space-y-2.5 mb-8">
                    {tier.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5 text-xs text-foreground font-medium">
                        <Check className="size-4 shrink-0 text-emerald-500 stroke-[3] mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  asChild
                  className={`w-full rounded-xl py-3 text-sm ${
                    tier.popular ? "neo-btn-emerald" : "btn-secondary"
                  }`}
                >
                  <Link to={tier.ctaLink}>{tier.ctaText}</Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== USE CASES ===== */}
      <section className="relative z-10 border-t border-border bg-muted/20 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-3">Fleksibilitas Tanpa Batas</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Cocok untuk Berbagai Model Bisnis</h2>
            <p className="mt-3 text-muted-foreground">
              Dirancang untuk developer, pemilik toko online, komunitas, hingga pelaku UMKM offline.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((uc) => (
              <div key={uc.title} className="glass-card-hover p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="size-11 icon-grad">
                      <uc.icon className="size-5 stroke-[2]" />
                    </div>
                    <span className="inline-flex items-center rounded-full bg-primary/10 border border-primary/20 px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                      {uc.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-foreground mb-2">{uc.title}</h3>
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

      {/* ===== COMPARISON MATRIX TABLE ===== */}
      <section id="perbandingan" className="relative z-10 border-t border-border bg-card/40 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="neo-badge mb-3">Perbandingan Layanan</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Factqris vs Gateway Tradisional</h2>
            <p className="mt-3 text-muted-foreground">Lihat perbandingan langsung mengapa merchant memilih beralih ke Factqris Gateway.</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border shadow-card bg-card">
            <table className="w-full text-left border-collapse min-w-[620px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Fitur Layanan</th>
                  <th className="py-4 px-6 text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider bg-emerald-500/5">
                    ⚡ Factqris Gateway
                  </th>
                  <th className="py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Gateway Biasa (Midtrans / Xendit / Tripay)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="hover:bg-muted/40 transition-colors">
                    <td className="py-4 px-6 text-sm font-medium text-foreground">{row.feature}</td>
                    <td className="py-4 px-6 text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/4">
                      <span className="flex items-center gap-2">
                        <Check className="size-4 shrink-0 stroke-[3] text-emerald-500" />
                        {row.factqris}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-sm text-muted-foreground">{row.traditional}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ===== DEVELOPER API & SDK SECTION ===== */}
      <section id="api" className="relative z-10 border-t border-border py-24">
        <div className="mx-auto grid max-w-6xl gap-16 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <div className="neo-badge mb-3">Developer First</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Integrasi API Cepat dalam 1 Endpoint</h2>
            <p className="mt-4 text-muted-foreground leading-relaxed">
              Buat charge invoice baru melalui REST API JSON sederhana. Dapatkan URL pembayaran otomatis dan tangkap mutasi lunas secara instan via Webhook HMAC-SHA256.
            </p>

            {/* Security checklist callout */}
            <div className="mt-6 rounded-xl border border-emerald-500/20 bg-emerald-500/6 p-4 flex items-start gap-3">
              <ShieldCheck className="size-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-foreground">Keamanan Berlapis Standar Fintech</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  HMAC-SHA256 signature verification • TLS 1.3 Encryption • Rate limiting sliding window • Bearer Key Auth
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="neo-btn-emerald px-5 py-2.5 rounded-xl text-sm">
                <Link to="/auth">Dapatkan API Key Gratis <ArrowRight className="size-4 ml-1.5" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="px-5 py-2.5 rounded-xl text-sm border-border hover:border-primary/30">
                <Link to="/android">Unduh Forwarder APK</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Code Editor */}
          <div className="overflow-hidden rounded-2xl border border-border bg-[oklch(0.1_0.02_248)] shadow-[0_8px_40px_-12px_oklch(0_0_0/0.5)]">
            <div className="flex items-center justify-between border-b border-white/8 bg-white/4 px-4 py-3">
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
                  className="ml-1.5 flex items-center gap-1 rounded-md bg-white/8 border border-white/10 px-2 py-1 text-[11px] font-mono text-slate-300 hover:bg-white/15 transition-all"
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

      {/* ===== FAQ SECTION (STENLY.ID STYLE ACCORDION) ===== */}
      <section id="faq" className="relative z-10 border-t border-border bg-card/30 py-24">
        <div className="mx-auto max-w-3xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="neo-badge mb-3">Tanya Jawab</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Pertanyaan Umum (FAQ)</h2>
            <p className="mt-3 text-muted-foreground">
              Semua yang perlu Anda ketahui tentang aktivasi, keamanan, dan integrasi Factqris Gateway.
            </p>
          </div>

          <Accordion type="single" collapsible className="w-full space-y-3">
            {FAQS.map((faq, index) => (
              <AccordionItem
                key={faq.q}
                value={`item-${index}`}
                className="rounded-xl border border-border bg-card/80 px-5 shadow-sm glass-card-hover"
              >
                <AccordionTrigger className="text-left font-display text-sm font-semibold text-foreground hover:no-underline py-4">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="text-xs sm:text-sm text-muted-foreground leading-relaxed pb-4 pt-1">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          <div className="mt-10 text-center rounded-xl border border-border bg-card p-6 glass-card">
            <p className="text-sm font-semibold text-foreground">Masih punya pertanyaan teknis lainnya?</p>
            <p className="text-xs text-muted-foreground mt-1 mb-4">
              Tim technical support kami siap membantu kendala integrasi atau setup APK Forwarder toko Anda.
            </p>
            <Button asChild size="sm" className="neo-btn-emerald rounded-lg">
              <Link to="/auth">Buat Akun &amp; Hubungi Support</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ===== CTA BANNER ===== */}
      <section className="relative z-10 border-t border-border py-20">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/8 via-transparent to-teal-500/8 p-10 md:p-14 shadow-card relative overflow-hidden">
            <div className="absolute inset-0 mesh-gradient opacity-50 pointer-events-none" />
            <div className="relative">
              <div className="neo-badge mb-4">Mulai Sekarang</div>
              <h2 className="font-display text-3xl font-bold md:text-4xl mb-4">
                Siap Menerima Pembayaran QRIS Otomatis Tanpa Potongan?
              </h2>
              <p className="text-muted-foreground mb-8 max-w-xl mx-auto">
                Bergabung dengan ribuan merchant UMKM dan pengembang yang sudah menikmati settlement instan 0% Fee. Mulai sekarang tanpa syarat KTP.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="neo-btn-emerald px-8 py-3.5 text-base rounded-xl">
                  <Link to="/auth">Daftar Merchant Sekarang <ArrowRight className="size-4 ml-2" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="px-8 py-3.5 text-base rounded-xl border-border hover:border-primary/30">
                  <Link to="/android">Unduh Forwarder APK</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== ENTERPRISE MULTI-COLUMN FOOTER ===== */}
      <footer className="relative z-10 border-t border-border py-16 bg-card/80">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-10 md:grid-cols-[2fr_1fr_1fr_1fr]">
            {/* Brand column */}
            <div>
              <Link to="/" className="flex items-center gap-2.5 mb-4">
                <div className="grid size-8 place-items-center rounded-xl overflow-hidden bg-gradient-to-br from-emerald-400 to-teal-500">
                  <QrCode className="size-4 text-white stroke-[2.5]" />
                </div>
                <span className="font-display font-bold text-foreground">Factqris Gateway</span>
              </Link>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xs mb-4">
                Infrastruktur payment gateway QRIS dinamis otomatis developer-first di Indonesia. 0% Fee MDR, settlement instan, dan webhook HMAC-SHA256 tanpa syarat KTP/KYC.
              </p>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Sistem Operasional 99.98% SLA
                </span>
              </div>
            </div>

            {/* Products column */}
            <div>
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Produk</p>
              <ul className="space-y-2.5">
                {[
                  { href: "#produk", label: "Snap Checkout QRIS" },
                  { href: "#produk", label: "Forwarder Engine 2.0" },
                  { href: "#produk", label: "Webhook Dispatcher" },
                  { href: "#kalkulator", label: "Kalkulator Penghematan" },
                  { href: "#pricing", label: "Paket & Tarif" },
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
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Developer</p>
              <ul className="space-y-2.5">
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
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Akun &amp; Bantuan</p>
              <ul className="space-y-2.5">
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

          <div className="section-divider mt-12 mb-6" />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} Factqris Gateway. Developer-First Payment Infrastructure Indonesia.
            </p>
            <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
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
