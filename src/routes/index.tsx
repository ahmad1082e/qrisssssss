import { useId, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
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
  CreditCard,
  ExternalLink,
  Lock,
  Play,
  QrCode,
  RefreshCw,
  Repeat,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Smartphone,
  Store,
  Terminal,
  Webhook,
} from "lucide-react";
import { toast } from "sonner";

import { QrisImage } from "@/components/QrisImage";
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
      { title: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis" },
      {
        name: "description",
        content:
          "Payment gateway QRIS dinamis otomatis untuk bisnis dan pengembang. 0% komisi transaksi, dana langsung ke rekening pribadi, verifikasi mutasi via Android Forwarder dan Webhook HMAC-SHA256.",
      },
      { property: "og:title", content: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis" },
      {
        property: "og:description",
        content:
          "Tanpa potongan komisi gateway. Dana 100% langsung masuk ke rekening bank Anda. Verifikasi otomatis secara real-time.",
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
    title: "1. Hubungkan QRIS Toko",
    body: "Masukkan kode payload QRIS statis toko Anda dari BCA, DANA, GoPay, OVO, atau ShopeePay. Sistem membaca nama toko dan NMID secara otomatis.",
    step: "01",
  },
  {
    icon: Repeat,
    title: "2. Pembuatan Tagihan Otomatis",
    body: "Setiap transaksi otomatis diberi kode verifikasi unik. Tagihan langsung terkunci di QR code sehingga pembeli tidak perlu mengetik nominal secara manual.",
    step: "02",
  },
  {
    icon: Smartphone,
    title: "3. Deteksi Notifikasi Masuk",
    body: "Aplikasi Android Forwarder membaca notifikasi mutasi masuk di smartphone toko Anda secara lokal dan memverifikasi data transaksi ke server.",
    step: "03",
  },
  {
    icon: Webhook,
    title: "4. Webhook Callback Real-Time",
    body: "Website, aplikasi kasir, atau bot toko Anda menerima HTTP POST Callback dengan signature HMAC-SHA256 untuk memproses pesanan secara instan.",
    step: "04",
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
    feature: "Biaya Transaksi (MDR)",
    factqris: "Rp 0 (Tanpa potongan)",
    traditional: "0.7% – 1.5% per transaksi",
  },
  {
    feature: "Pencairan Dana (Settlement)",
    factqris: "Langsung masuk rekening Anda",
    traditional: "H+1 hingga H+3 (Ditahan gateway)",
  },
  {
    feature: "Persyaratan Pendaftaran",
    factqris: "Cukup email & QRIS toko",
    traditional: "KTP, NPWP, Akta Usaha, Verifikasi Panjang",
  },
  {
    feature: "Batas Saldo Mengendap",
    factqris: "Rp 0 (Dana langsung di rekening)",
    traditional: "Min penarikan Rp 50.000 + biaya transfer",
  },
  {
    feature: "Waktu Verifikasi Notifikasi",
    factqris: "Real-time (Rata-rata < 2 detik)",
    traditional: "Batch delay 1 – 15 menit",
  },
  {
    feature: "Keamanan Callback Webhook",
    factqris: "Signature HMAC-SHA256 Bawaan",
    traditional: "Sebagian hanya IP Whitelist biasa",
  },
  {
    feature: "Lingkungan Uji Coba (Sandbox)",
    factqris: "Tersedia langsung di dashboard",
    traditional: "Harus mengajukan akun sandbox terpisah",
  },
];

const USE_CASES = [
  {
    icon: ShoppingBag,
    title: "Toko Online & E-Commerce",
    desc: "Otomatisasi pembayaran di website checkout Anda. Begitu pembeli scan QRIS, status pesanan langsung berubah lunas tanpa perlu unggah bukti transfer.",
    badge: "E-Commerce",
    stat: "Verifikasi Otomatis",
  },
  {
    icon: Bot,
    title: "Bot WhatsApp & Telegram",
    desc: "Integrasikan ke bot WhatsApp atau Telegram untuk penjualan voucher game, pulsa, produk digital, atau membership secara otomatis 24 jam.",
    badge: "Bot Otomasi",
    stat: "Respons Cepat",
  },
  {
    icon: Store,
    title: "Kasir Toko & Retail Offline",
    desc: "Tampilkan QR dinamis di layar tablet atau monitor kasir. Kasir tidak perlu membuka rekening secara manual untuk memastikan dana sudah masuk.",
    badge: "Kasir & Retail",
    stat: "Bebas Cek Manual",
  },
  {
    icon: Coins,
    title: "Donasi & Komunitas",
    desc: "Terima donasi atau iuran komunitas dengan nominal fleksibel dan rekapitulasi data pembayaran otomatis yang transparan.",
    badge: "Komunitas",
    stat: "Rekap Transparan",
  },
];

const CODE_EXAMPLES = {
  curl: `curl -X POST https://your-domain.com/api/public/invoices \\
  -H "Authorization: Bearer QRSK-factqris-live-key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 150000,
    "description": "Pesanan #FQ-88219",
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
    description: "Pesanan #FQ-88219",
    customerName: "Budi Santoso"
  })
});
const { pay_url, qr_payload, invoice_ref } = await response.json();
console.log("Invoice URL:", pay_url);`,
  php: `<?php
// PHP / Laravel Integration
$payload = [
    "amount" => 150000,
    "description" => "Pesanan #FQ-88219",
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
    "description": "Pesanan #FQ-88219",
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

// Kirim gambar QR langsung ke chat customer
await sock.sendMessage(senderJid, {
  image: { url: pay_url + "/qr-image" },
  caption: "Silakan scan kode QRIS untuk menyelesaikan pembayaran Rp 50.482."
});`,
};

const FAQS = [
  {
    q: "Apakah Factqris Gateway memerlukan dokumen KTP atau proses KYC manual?",
    a: "Tidak. Factqris dirancang agar mudah digunakan oleh UMKM dan pengembang tanpa syarat verifikasi dokumen KTP atau NPWP yang rumit. Anda cukup mendaftar dengan email, menambahkan kode QRIS toko yang sudah dimiliki, dan langsung dapat membuat tagihan.",
  },
  {
    q: "Bagaimana cara kerja tanpa potongan komisi (0% MDR)?",
    a: "Factqris berfungsi sebagai jembatan otomatisasi antara QRIS yang sudah Anda miliki (seperti dari BCA, Mandiri, DANA, GoPay, atau OVO) dengan sistem kasir Anda. Pembeli mentransfer langsung ke rekening Anda, sehingga 100% uang masuk ke rekening pribadi tanpa pemotongan dari kami.",
  },
  {
    q: "Apakah aplikasi Android Forwarder aman untuk rekening saya?",
    a: "Aman. Aplikasi Android Factqris Forwarder tidak pernah meminta username, password, atau PIN perbankan Anda. Aplikasi hanya membaca notifikasi mutasi masuk yang muncul di bar notifikasi sistem Android melalui izin resmi NotificationListenerService.",
  },
  {
    q: "Bagaimana sistem mengenali pesanan jika ada pembeli yang mentransfer nominal yang sama?",
    a: "Sistem mengalokasikan kode verifikasi unik (misal nominal dasar Rp 50.000 menjadi Rp 50.482). Kode ini langsung terpasang pada QR dinamis. Saat mutasi masuk dengan nominal yang cocok, tagihan akan langsung diverifikasi secara tepat.",
  },
  {
    q: "Bagaimana cara kerja Webhook Callback ke website toko saya?",
    a: "Saat mutasi masuk terkonfirmasi, server Factqris akan mengirimkan HTTP POST request ke URL webhook website Anda berisi data pesanan lengkap serta header signature HMAC-SHA256 untuk memverifikasi keabsahan request.",
  },
  {
    q: "Bisakah diintegrasikan ke bot WhatsApp atau sistem kasir custom?",
    a: "Bisa. Factqris menyediakan REST API JSON standar yang dapat dipanggil dari berbagai bahasa pemrograman seperti PHP, Node.js, Python, atau Go, serta mudah disambungkan ke bot WhatsApp, Telegram, maupun software POS.",
  },
  {
    q: "Apakah tersedia simulator untuk mencoba alur pembayaran sebelum live?",
    a: "Ya. Di dashboard tersedia fitur simulator pembayaran dan pengujian webhook, sehingga Anda dapat mencoba alur checkout dan menerima callback simulasi sebelum menggunakannya di toko riil.",
  },
];

function playPaymentChime() {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(659.25, now);
    osc1.frequency.exponentialRampToValueAtTime(1046.5, now + 0.15);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(1318.5, now + 0.15);

    gainNode.gain.setValueAtTime(0.01, now);
    gainNode.gain.linearRampToValueAtTime(0.25, now + 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now + 0.15);
    osc1.stop(now + 0.6);
    osc2.stop(now + 0.6);
  } catch {
    // Audio optional
  }
}

function LandingPage() {
  const amountInputId = useId();
  const [baseAmount, setBaseAmount] = useState(150000);
  const [uniqueCode] = useState(482);
  const [simulatedPaid, setSimulatedPaid] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState("BCA Mobile");
  const [codeTab, setCodeTab] = useState<"curl" | "javascript" | "php" | "python" | "whatsapp">("curl");
  const [terminalView, setTerminalView] = useState<"checkout" | "webhook">("checkout");
  const [copied, setCopied] = useState(false);
  const [simulatedLatency, setSimulatedLatency] = useState(380);
  const [apiTestRunning, setApiTestRunning] = useState(false);
  const [apiTestResponse, setApiTestResponse] = useState<string | null>(null);

  // MDR Calculator state
  const [monthlyRevenue, setMonthlyRevenue] = useState(25000000);
  const traditionalMdrFee = Math.round(monthlyRevenue * 0.007);
  const estimatedAnnualSavings = traditionalMdrFee * 12;

  const totalNominal = baseAmount + uniqueCode;
  const sampleQrPayload = `00020101021226670016ID.CO.FACTURE.WWW01189360000000000000000215ID10200219920190303UME51440014ID.LINKAJA.WWW021520261004120000152045812530336054${totalNominal}5802ID5913KEDAI KOPI6007JAKARTA6304`;

  function handleSimulatePayment() {
    playPaymentChime();
    setSimulatedPaid(true);
    setSimulatedLatency(Math.floor(Math.random() * 200) + 250);
    toast.success(`Mutasi ${selectedProvider} Diterima`, {
      description: `Tagihan Rp ${totalNominal.toLocaleString("id-ID")} terverifikasi lunas. Webhook callback berhasil dikirim.`,
    });
  }

  function handleCopyCode() {
    void navigator.clipboard.writeText(CODE_EXAMPLES[codeTab]);
    setCopied(true);
    toast.success("Kode integrasi disalin ke clipboard!");
    setTimeout(() => setCopied(false), 2000);
  }

  function handleRunApiTest() {
    setApiTestRunning(true);
    setApiTestResponse(null);
    setTimeout(() => {
      setApiTestRunning(false);
      setApiTestResponse(
        JSON.stringify(
          {
            status: "success",
            invoice_ref: `FQ-${Math.floor(100000 + Math.random() * 900000)}`,
            amount_base: 150000,
            amount_final: 150482,
            pay_url: `https://qrisgateway.vercel.app/pay/FQ-99214`,
            expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            status_code: 200,
            latency_ms: 118,
          },
          null,
          2
        )
      );
      toast.success("Response HTTP 200 OK diterima");
    }, 600);
  }

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden relative selection:bg-emerald-500/20 selection:text-emerald-400">
      {/* Background Ambience & Grid */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-dot-pattern opacity-25" />
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[500px] rounded-full bg-emerald-500/10 blur-[150px]" />
      </div>

      {/* ── TOPBAR TICKER (Desktop only, minimal & tidy) ── */}
      <div className="hidden sm:block border-b border-border/70 bg-card/60 px-4 py-2 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-medium text-foreground">Sistem Operasional Normal</span>
            <span className="text-border">|</span>
            <span className="text-[11px] text-muted-foreground">Verifikasi mutasi rata-rata &lt; 2 detik</span>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">0% Komisi Transaksi</span>
            <span className="text-border">|</span>
            <Link to="/docs" className="hover:text-foreground transition-colors font-medium">
              Dokumentasi API →
            </Link>
          </div>
        </div>
      </div>

      {/* ── NAVBAR (Clean & Proportional) ── */}
      <header className="sticky top-0 z-50 border-b border-border/80 bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5 shrink-0">
            <div className="grid size-8 place-items-center rounded-lg bg-emerald-600 text-white shadow-sm">
              <QrCode className="size-4.5 stroke-[2.2]" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-foreground">
              Factqris<span className="text-emerald-600 dark:text-emerald-400">Gateway</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-xs font-semibold text-muted-foreground lg:flex">
            {[
              { href: "#fitur", label: "Fitur" },
              { href: "#cara-kerja", label: "Cara Kerja" },
              { href: "#simulasi", label: "Simulator" },
              { href: "#kalkulator", label: "Kalkulator Hemat" },
              { href: "#perbandingan", label: "Keunggulan" },
              { href: "/docs", label: "Dokumentasi" },
              { href: "#faq", label: "FAQ" },
            ].map(({ href, label }) => (
              <a
                key={label}
                href={href}
                className="transition-colors hover:text-foreground py-1"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <Button asChild variant="ghost" size="sm" className="px-2.5 text-xs font-medium h-8 hover:bg-muted">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button asChild size="sm" className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 h-8 text-xs font-medium shadow-sm transition-all">
              <Link to="/auth">
                <span>Daftar Akun</span>
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* ── HERO SECTION (Natural, Clean, Non-AI Aesthetic) ── */}
      <section className="relative z-10 pt-10 pb-16 md:pt-16 md:pb-24">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            {/* Clean Eyebrow Pill */}
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 mb-5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              <span>Platform Pembayaran QRIS Dinamis Otomatis</span>
            </div>

            {/* Headline */}
            <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-foreground leading-[1.2]">
              Terima Pembayaran QRIS Otomatis{" "}
              <span className="text-emerald-600 dark:text-emerald-400">
                Tanpa Potongan Komisi
              </span>
              . Dana Langsung ke Rekening Anda.
            </h1>

            <p className="mt-4 max-w-xl text-sm sm:text-base text-muted-foreground leading-relaxed">
              Hubungkan QRIS statis toko Anda menjadi sistem pembayaran otomatis. Mutasi transaksi diverifikasi secara real-time melalui aplikasi Android Forwarder dan diteruskan ke sistem Anda melalui webhook.
            </p>

            {/* Action Buttons */}
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 h-11 text-sm font-semibold shadow-sm transition-all">
                <Link to="/auth">
                  Mulai Sekarang Gratis
                  <ArrowRight className="size-4 ml-1.5" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl border-border bg-background hover:bg-muted px-5 h-11 text-sm font-semibold transition-all">
                <a href="#simulasi">
                  Coba Simulator
                </a>
              </Button>
            </div>

            {/* Feature Bullets */}
            <ul className="mt-7 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
              {[
                "Penyelesaian langsung ke rekening bank",
                "Tanpa potongan komisi MDR per transaksi",
                "Verifikasi mutasi otomatis real-time",
                "Dukungan Webhook HMAC-SHA256",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <Check className="size-2.5 stroke-[3]" />
                  </span>
                  <span className="font-medium text-foreground">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* ── DUAL-PANE INTERACTIVE TERMINAL SIMULATOR ── */}
          <div id="simulasi">
            <div className="relative rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
              {/* Header with dual tabs */}
              <div className="flex items-center justify-between border-b border-border px-4 py-2.5 bg-muted/40">
                <div className="flex items-center gap-2">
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
                      Simulasi Kasir
                    </button>
                    <button
                      onClick={() => setTerminalView("webhook")}
                      className={`px-2.5 py-0.5 rounded-md transition-all flex items-center gap-1 ${
                        terminalView === "webhook"
                          ? "bg-muted text-foreground font-semibold shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Code2 className="size-3" /> Webhook
                    </button>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Simulasi Interaktif
                </span>
              </div>

              {terminalView === "checkout" ? (
                <div className="space-y-3.5 p-4 sm:p-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <Store className="size-4" />
                      </span>
                      <div>
                        <p className="font-mono text-xs font-semibold text-foreground">Kedai Kopi Digital</p>
                        <p className="text-[11px] text-muted-foreground">Invoice #FQ-99214</p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                        simulatedPaid
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      }`}
                    >
                      <span className={`size-1.5 rounded-full ${simulatedPaid ? "bg-emerald-500" : "bg-amber-500"}`} />
                      {simulatedPaid ? "LUNAS" : "MENUNGGU BAYAR"}
                    </span>
                  </div>

                  {/* Quick Amount presets */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label htmlFor={amountInputId} className="text-[11px] font-semibold text-muted-foreground">
                        Nominal Tagihan:
                      </label>
                      <div className="flex gap-1">
                        {[15000, 50000, 100000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setBaseAmount(preset);
                              setSimulatedPaid(false);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-all ${
                              baseAmount === preset
                                ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-semibold"
                                : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            Rp {(preset / 1000)}k
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs text-muted-foreground font-semibold">Rp</span>
                        <input
                          id={amountInputId}
                          type="number"
                          step="5000"
                          value={baseAmount}
                          onChange={(e) => {
                            setBaseAmount(Number(e.target.value) || 10000);
                            setSimulatedPaid(false);
                          }}
                          className="w-full rounded-xl border border-border bg-background py-1.5 pl-9 pr-3 font-mono text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      </div>
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-center shrink-0">
                        <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-semibold block uppercase">Kode Unik</span>
                        <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">+{uniqueCode}</span>
                      </div>
                    </div>
                  </div>

                  {/* QRIS Render Box */}
                  <div className="relative flex flex-col items-center justify-center rounded-xl border border-border bg-white p-3 text-slate-950 overflow-hidden">
                    <div className="w-full flex items-center justify-between border-b border-slate-200 pb-1 mb-1 px-1">
                      <div className="flex items-center gap-1 font-bold text-xs">
                        <span className="bg-rose-600 text-white px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase">
                          QRIS
                        </span>
                        <span className="text-[8px] text-slate-600 font-semibold uppercase">
                          Pembayaran
                        </span>
                      </div>
                      <span className="text-[7px] font-bold uppercase bg-slate-900 text-white px-1 py-0.5 rounded">
                        GPN
                      </span>
                    </div>

                    <div className="relative py-1 overflow-hidden rounded-lg">
                      <QrisImage payload={sampleQrPayload} size={140} />
                      {!simulatedPaid && <div className="laser-line" />}
                    </div>

                    {simulatedPaid && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/95 p-4 text-center z-10 animate-fade-in">
                        <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm mb-1.5">
                          <Check className="size-5 stroke-[3]" />
                        </div>
                        <p className="font-display font-bold text-sm text-slate-900">Pembayaran Diterima</p>
                        <p className="text-[11px] text-emerald-600 font-semibold">Rp {totalNominal.toLocaleString("id-ID")}</p>
                        <p className="text-[9px] text-slate-500 font-mono mt-0.5">Webhook terkirim ({simulatedLatency}ms)</p>
                      </div>
                    )}
                  </div>

                  {/* Total Amount Box */}
                  <div className="rounded-xl bg-muted/40 border border-border p-3">
                    <div className="flex justify-between items-center text-xs text-muted-foreground mb-0.5">
                      <span>Total Nominal Transfer:</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">Nominal Pas</span>
                    </div>
                    <p className="font-display text-lg font-bold text-foreground">
                      Rp {totalNominal.toLocaleString("id-ID")}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">Simulasi via: {selectedProvider}</p>
                  </div>

                  {/* Provider Selector Buttons */}
                  <div className="space-y-1">
                    <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">Pilih Sumber Rekening:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                        <button
                          key={prov}
                          type="button"
                          onClick={() => setSelectedProvider(prov)}
                          className={`rounded-lg px-2 py-1 text-xs transition-all border ${
                            selectedProvider === prov
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-semibold"
                              : "bg-background text-muted-foreground border-border hover:text-foreground"
                          }`}
                        >
                          {prov}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-1">
                    {!simulatedPaid ? (
                      <Button
                        onClick={handleSimulatePayment}
                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-4.5 shadow-sm transition-all"
                      >
                        Simulasikan Pembayaran Masuk
                      </Button>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          onClick={() => setSimulatedPaid(false)}
                          variant="outline"
                          className="flex-1 rounded-xl border-border text-xs font-semibold py-4.5"
                        >
                          <RefreshCw className="size-3.5 mr-1.5" />
                          Ulangi
                        </Button>
                        <Button
                          onClick={() => setTerminalView("webhook")}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-4.5"
                        >
                          <Code2 className="size-3.5 mr-1.5" />
                          Cek Webhook
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* WEBHOOK INSPECTOR VIEW */
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="rounded-xl border border-border bg-slate-950 p-4 font-mono text-xs text-slate-300 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-emerald-400 font-semibold">POST /api/factqris-webhook</span>
                      <span className="text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded text-[10px] font-semibold">
                        200 OK ({simulatedLatency}ms)
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px]">
                      <p className="text-slate-400 font-semibold uppercase text-[10px]">Headers:</p>
                      <p><span className="text-amber-300">X-Factqris-Signature:</span> sha256=9b82f10d4c82...</p>
                      <p><span className="text-amber-300">X-Factqris-Event:</span> invoice.paid</p>
                      <p><span className="text-amber-300">Content-Type:</span> application/json</p>
                    </div>

                    <div className="space-y-1 text-[11px] pt-2 border-t border-white/10">
                      <p className="text-slate-400 font-semibold uppercase text-[10px]">JSON Payload:</p>
                      <pre className="text-emerald-300 overflow-x-auto text-[11px] leading-relaxed">
{`{
  "event": "invoice.paid",
  "invoice_ref": "FQ-99214",
  "amount_base": ${baseAmount},
  "unique_code": ${uniqueCode},
  "amount_final": ${totalNominal},
  "paid_via": "${selectedProvider}",
  "status": "PAID",
  "dispatched_at": "${new Date().toISOString()}"
}`}
                      </pre>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="size-4 shrink-0 text-emerald-500" />
                    <span>Signature HMAC-SHA256 menjamin keaslian data callback pengirim.</span>
                  </div>

                  <Button
                    onClick={() => setTerminalView("checkout")}
                    variant="outline"
                    className="w-full rounded-xl border-border text-xs font-semibold py-4"
                  >
                    Kembali ke Simulasi Kasir
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── 4 KPI STATS BANNER ── */}
      <section className="relative z-10 border-y border-border bg-card/40 py-8">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 text-center">
            <div className="space-y-1 border-r border-border/60 last:border-none">
              <p className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400">Rp 0 MDR</p>
              <p className="text-xs text-muted-foreground">Komisi Transaksi</p>
            </div>
            <div className="space-y-1 border-r border-border/60 last:border-none">
              <p className="font-display text-2xl font-bold text-foreground">&lt; 2 Detik</p>
              <p className="text-xs text-muted-foreground">Rata-rata Verifikasi</p>
            </div>
            <div className="space-y-1 border-r border-border/60 last:border-none">
              <p className="font-display text-2xl font-bold text-foreground">99.9%</p>
              <p className="text-xs text-muted-foreground">Uptime Sistem</p>
            </div>
            <div className="space-y-1">
              <p className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400">Langsung</p>
              <p className="text-xs text-muted-foreground">Ke Rekening Pribadi</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── SUPPORTED CHANNELS BAR ── */}
      <section className="relative z-10 py-12">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-5">
            Mendukung Notifikasi Bank &amp; Dompet Digital di Indonesia
          </p>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
            {SUPPORTED_APPS.map((app) => (
              <div
                key={app.name}
                className="rounded-xl border border-border bg-card p-3 flex flex-col items-center gap-1 shadow-2xs hover:border-emerald-500/30 transition-all"
              >
                <div className={`size-8 rounded-lg border flex items-center justify-center text-xs font-bold ${HUE_MAP[app.hue]}`}>
                  {app.initials}
                </div>
                <span className="text-xs font-semibold text-foreground mt-0.5">{app.name}</span>
                <span className="text-[10px] text-muted-foreground">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FEATURES BENTO GRID (Natural Copy) ── */}
      <section id="fitur" className="relative z-10 py-16 border-t border-border bg-muted/20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              FITUR UTAMA
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              Fitur Lengkap untuk Otomatisasi Pembayaran
            </h2>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
              Solusi praktis dari pembuatan tagihan, penerusan notifikasi mutasi, hingga integrasi API ke sistem Anda.
            </p>
          </div>

          {/* Bento Grid */}
          <div className="grid gap-4 md:grid-cols-3">
            {/* Bento Card 1: Dynamic QRIS */}
            <div className="md:col-span-2 rounded-2xl border border-border bg-card p-5 sm:p-7 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <QrCode className="size-5 stroke-[2.2]" />
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    Fitur Inti
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-foreground mb-1.5">
                  Pembuat QRIS Dinamis Otomatis
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  Mengubah QRIS statis toko Anda menjadi kode pembayaran yang otomatis mengunci nominal per pesanan. Pelanggan cukup scan tanpa perlu memasukkan nominal secara manual, sehingga terhindar dari salah transfer.
                </p>

                {/* Flow Graphic */}
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3.5 border-t border-border">
                  <div className="rounded-lg border border-border bg-muted/40 p-2.5 text-center">
                    <p className="text-[10px] text-muted-foreground font-semibold">Langkah 1</p>
                    <p className="text-xs font-semibold text-foreground mt-0.5">QRIS Statis Toko</p>
                  </div>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-center">
                    <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">Langkah 2</p>
                    <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mt-0.5">+ Kode Verifikasi</p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/40 p-2.5 text-center">
                    <p className="text-[10px] text-muted-foreground font-semibold">Langkah 3</p>
                    <p className="text-xs font-semibold text-foreground mt-0.5">QR Dinamis Terkunci</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bento Card 2: Android Forwarder */}
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                    <Smartphone className="size-5 stroke-[2.2]" />
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                    Tanpa Root
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-foreground mb-1.5">
                  Aplikasi Notifikasi Android
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Aplikasi ringan yang berjalan di smartphone toko Anda untuk memantau notifikasi mutasi masuk secara lokal tanpa membutuhkan akses root dan hemat daya.
                </p>
              </div>
              <div className="pt-3.5 border-t border-border mt-3.5 flex items-center justify-between text-xs text-blue-600 dark:text-blue-400 font-semibold">
                <span>Berjalan di Background</span>
                <CheckCircle2 className="size-3.5" />
              </div>
            </div>

            {/* Bento Card 3: HMAC Security */}
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    <ShieldCheck className="size-5 stroke-[2.2]" />
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Terproteksi
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-foreground mb-1.5">
                  Keamanan Webhook HMAC
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Setiap data callback pembayaran dikirim dengan signature HMAC-SHA256 untuk memastikan data tidak dapat dimanipulasi oleh pihak ketiga.
                </p>
              </div>
              <div className="pt-3.5 border-t border-border mt-3.5 flex items-center justify-between text-xs text-amber-600 dark:text-amber-400 font-semibold">
                <span>Signature Valid</span>
                <Lock className="size-3.5" />
              </div>
            </div>

            {/* Bento Card 4: Anti Collision */}
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                    <Sliders className="size-5 stroke-[2.2]" />
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                    Otomatis
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-foreground mb-1.5">
                  Pencegahan Transaksi Ganda
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Sistem kode verifikasi unik cerdas memastikan pesanan dengan nominal yang sama tetap dapat dibedakan secara akurat pada saat jam sibuk.
                </p>
              </div>
              <div className="pt-3.5 border-t border-border mt-3.5 flex items-center justify-between text-xs text-purple-600 dark:text-purple-400 font-semibold">
                <span>Pencocokan Presisi</span>
                <CheckCircle2 className="size-3.5" />
              </div>
            </div>

            {/* Bento Card 5: Direct Settlement */}
            <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
              <div>
                <div className="flex items-center justify-between mb-3.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <CreditCard className="size-5 stroke-[2.2]" />
                  </span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    Instan
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-foreground mb-1.5">
                  Penyelesaian Langsung
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Dana pembeli langsung masuk ke rekening bank atau akun e-wallet Anda sendiri. Tidak ada saldo yang ditampung atau ditahan oleh pihak ketiga.
                </p>
              </div>
              <div className="pt-3.5 border-t border-border mt-3.5 flex items-center justify-between text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                <span>Dana Tetap Milik Anda</span>
                <CheckCircle2 className="size-3.5" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── STEPS PROGRESSION SECTION ── */}
      <section id="cara-kerja" className="relative z-10 border-t border-border py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              CARA KERJA
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              4 Langkah Mudah Menuju Otomatisasi
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Mulai menerima pembayaran QRIS otomatis tanpa proses pendaftaran yang rumit.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <div key={step.title} className="rounded-2xl border border-border bg-card p-5 relative overflow-hidden shadow-2xs hover:border-emerald-500/30 transition-all">
                <span className="absolute -top-3 -right-1 font-display text-5xl font-bold text-muted/20 select-none pointer-events-none">
                  {step.step}
                </span>
                <div className="relative">
                  <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 mb-3.5">
                    <step.icon className="size-4.5 stroke-[2.2]" />
                  </span>
                  <h3 className="font-display text-sm font-bold text-foreground mb-1">{step.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{step.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── CALCULATOR SECTION ── */}
      <section id="kalkulator" className="relative z-10 border-t border-border bg-muted/20 py-16">
        <div className="mx-auto max-w-4xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              SIMULASI PENGHEMATAN
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              Berapa Biaya yang Bisa Anda Hemat?
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Gateway konvensional memotong 0.7% MDR per transaksi ditambah biaya penarikan. Bandingkan selisihnya dengan Factqris.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 sm:p-7 shadow-xs">
            <div className="space-y-5">
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label htmlFor="revenue-range" className="text-xs font-semibold text-foreground">
                    Estimasi Omzet Transaksi QRIS per Bulan:
                  </label>
                  <span className="font-display text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    Rp {monthlyRevenue.toLocaleString("id-ID")}
                  </span>
                </div>

                <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1">
                  {[5000000, 25000000, 50000000, 100000000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setMonthlyRevenue(preset)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${
                        monthlyRevenue === preset
                          ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 font-semibold"
                          : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {preset >= 1000000000 ? `${preset / 1000000000} Milyar` : `${preset / 1000000} Juta`}
                    </button>
                  ))}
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
                <div className="flex justify-between text-[10px] text-muted-foreground mt-1 font-mono">
                  <span>Rp 2 Juta</span>
                  <span>Rp 75 Juta</span>
                  <span>Rp 150 Juta</span>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3 pt-3.5 border-t border-border">
                <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                  <p className="text-xs text-muted-foreground">Gateway Lain (0.7% MDR)</p>
                  <p className="font-display text-base font-bold text-rose-600 dark:text-rose-400 mt-1">
                    -Rp {traditionalMdrFee.toLocaleString("id-ID")}/bln
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">+ Biaya Penarikan Bank</p>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">Factqris Gateway (0% MDR)</p>
                  <p className="font-display text-base font-bold text-emerald-700 dark:text-emerald-300 mt-1">
                    Rp 0 (Tanpa Potongan)
                  </p>
                  <p className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80 mt-0.5">Langsung ke rekening Anda</p>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                  <p className="text-xs text-foreground font-semibold">Penghematan per Tahun</p>
                  <p className="font-display text-base font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    Rp {estimatedAnnualSavings.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">Keuntungan tetap di rekening Anda</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── USE CASES ── */}
      <section className="relative z-10 border-t border-border py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              PENGGUNAAN
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              Dapat Digunakan untuk Berbagai Kebutuhan
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Mulai dari website toko online, bot otomatis, hingga kasir toko fisik.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {USE_CASES.map((uc) => (
              <div key={uc.title} className="rounded-2xl border border-border bg-card p-5 flex flex-col justify-between shadow-2xs hover:border-emerald-500/30 transition-all">
                <div>
                  <div className="flex items-center justify-between mb-3.5">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                      <uc.icon className="size-4.5 stroke-[2.2]" />
                    </span>
                    <span className="inline-flex items-center rounded-full bg-muted border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      {uc.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-foreground mb-1">{uc.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed mb-3">{uc.desc}</p>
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
      <section id="perbandingan" className="relative z-10 border-t border-border bg-muted/20 py-16">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              PERBANDINGAN
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              Factqris vs Gateway Tradisional
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">Perbedaan utama antara Factqris Gateway dengan gateway pembayaran biasa.</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
            <table className="w-full text-left border-collapse min-w-[580px] text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="py-3.5 px-5 font-semibold text-muted-foreground uppercase">Fitur Layanan</th>
                  <th className="py-3.5 px-5 font-semibold text-emerald-600 dark:text-emerald-400 uppercase bg-emerald-500/5">
                    Factqris Gateway
                  </th>
                  <th className="py-3.5 px-5 font-semibold text-muted-foreground uppercase">Gateway Konvensional</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="hover:bg-muted/30 transition-colors">
                    <td className="py-3 px-5 font-medium text-foreground">{row.feature}</td>
                    <td className="py-3 px-5 font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/4">
                      <span className="flex items-center gap-1.5">
                        <Check className="size-3.5 shrink-0 stroke-[3] text-emerald-500" />
                        {row.factqris}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-muted-foreground">{row.traditional}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── DEVELOPER API & SDK SECTION ── */}
      <section id="api" className="relative z-10 border-t border-border py-16">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              DOKUMENTASI DEVELOPER
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
              Integrasi API Sederhana
            </h2>
            <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
              Buat tagihan invoice baru melalui REST API JSON standar dan tangkap konfirmasi pelunasan secara instan melalui Webhook HMAC-SHA256.
            </p>

            <div className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/6 p-4 flex items-start gap-3">
              <ShieldCheck className="size-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-semibold text-foreground">Keamanan Data Terstandar</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                  Verifikasi signature HMAC-SHA256, enkripsi TLS 1.3, dan otentikasi Bearer API Key.
                </p>
              </div>
            </div>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 h-10 text-xs font-semibold shadow-sm transition-all">
                <Link to="/auth">Dapatkan API Key Gratis <ArrowRight className="size-3.5 ml-1" /></Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl border-border hover:bg-accent px-5 h-10 text-xs font-semibold">
                <Link to="/docs">Baca Dokumentasi Lengkap</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Code Editor & Test Playground */}
          <div className="overflow-hidden rounded-2xl border border-border bg-slate-950 shadow-sm">
            <div className="flex items-center justify-between border-b border-white/10 bg-white/5 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="size-2.5 rounded-full bg-red-500/80" />
                  <div className="size-2.5 rounded-full bg-yellow-500/80" />
                  <div className="size-2.5 rounded-full bg-green-500/80" />
                </div>
                <span className="font-mono text-xs text-slate-400 ml-1">REST API &amp; SDK</span>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto">
                {(["curl", "javascript", "php", "python", "whatsapp"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCodeTab(tab)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-mono uppercase font-medium transition-all ${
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
                  className="ml-1 flex items-center gap-1 rounded-md bg-white/10 border border-white/15 px-2 py-0.5 text-[11px] font-mono text-slate-300 hover:bg-white/20 transition-all"
                >
                  {copied ? <Check className="size-3 text-emerald-400 stroke-[3]" /> : <Copy className="size-3" />}
                  {copied ? "Tersalin" : "Salin"}
                </button>
              </div>
            </div>

            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-emerald-300">
              <code>{CODE_EXAMPLES[codeTab]}</code>
            </pre>

            {/* Test Run Bar */}
            <div className="border-t border-white/10 bg-white/3 p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-slate-400">Pengujian Sandbox</span>
                <Button
                  onClick={handleRunApiTest}
                  disabled={apiTestRunning}
                  size="sm"
                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium h-7 px-3"
                >
                  {apiTestRunning ? <RefreshCw className="size-3 mr-1 animate-spin" /> : <Play className="size-3 mr-1 fill-current" />}
                  {apiTestRunning ? "Mengirim..." : "Jalankan Tes API"}
                </Button>
              </div>

              {apiTestResponse && (
                <div className="rounded-xl border border-white/10 bg-black/60 p-3 mt-1 font-mono text-[10px] text-emerald-300 overflow-x-auto">
                  <div className="flex justify-between text-slate-400 mb-1 border-b border-white/10 pb-1">
                    <span>HTTP/1.1 200 OK</span>
                    <span className="text-emerald-400 font-bold">Latency: 118ms</span>
                  </div>
                  <pre>{apiTestResponse}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── FAQ SECTION ── */}
      <section id="faq" className="relative z-10 border-t border-border bg-card/40 py-16">
        <div className="mx-auto max-w-3xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
              TANYA JAWAB
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-foreground">Pertanyaan Umum (FAQ)</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Informasi mengenai aktivasi, keamanan, dan integrasi Factqris Gateway.
            </p>
          </div>

          <Accordion type="single" collapsible className="w-full space-y-2">
            {FAQS.map((faq, index) => (
              <AccordionItem
                key={faq.q}
                value={`item-${index}`}
                className="rounded-xl border border-border bg-card px-4 shadow-2xs hover:border-emerald-500/30 transition-all"
              >
                <AccordionTrigger className="text-left font-display text-xs sm:text-sm font-semibold text-foreground hover:no-underline py-3.5">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="text-xs sm:text-sm text-muted-foreground leading-relaxed pb-3.5 pt-0.5">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          <div className="mt-8 text-center rounded-2xl border border-border bg-card p-5 shadow-2xs">
            <p className="text-sm font-semibold text-foreground">Punya pertanyaan lainnya?</p>
            <p className="text-xs text-muted-foreground mt-0.5 mb-3">
              Tim support kami siap membantu kebutuhan integrasi sistem toko Anda.
            </p>
            <Button asChild size="sm" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-4 py-1.5">
              <Link to="/auth">Hubungi Dukungan Teknis</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ── CTA BANNER ── */}
      <section className="relative z-10 border-t border-border py-14">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <div className="rounded-2xl border border-border bg-card p-7 sm:p-10 shadow-xs relative overflow-hidden">
            <div className="relative">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-2.5">
                MULAI SEKARANG
              </span>
              <h2 className="font-display text-xl sm:text-2xl md:text-3xl font-bold text-foreground mb-2.5">
                Mulai Otomasi Pembayaran QRIS Toko Anda
              </h2>
              <p className="text-sm text-muted-foreground mb-6 max-w-lg mx-auto leading-relaxed">
                Gunakan Factqris untuk memproses transaksi secara otomatis langsung ke rekening Anda tanpa potongan komisi.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 h-10 text-xs font-semibold shadow-sm transition-all">
                  <Link to="/auth">Daftar Akun Gratis <ArrowRight className="size-3.5 ml-1" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-xl border-border bg-background hover:bg-muted px-5 h-10 text-xs font-semibold">
                  <Link to="/android">Unduh Aplikasi Forwarder</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer className="relative z-10 border-t border-border py-12 bg-card">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-8 md:grid-cols-[2fr_1fr_1fr_1fr]">
            {/* Brand column */}
            <div>
              <Link to="/" className="flex items-center gap-2 mb-2.5">
                <div className="grid size-7 place-items-center rounded-lg bg-emerald-600 text-white shadow-2xs">
                  <QrCode className="size-3.5 stroke-[2.2]" />
                </div>
                <span className="font-display font-bold text-foreground text-sm">Factqris Gateway</span>
              </Link>
              <p className="text-xs text-muted-foreground leading-relaxed max-w-xs mb-3.5">
                Platform pembayaran QRIS dinamis otomatis untuk merchant dan pengembang di Indonesia. 0% komisi transaksi, dana langsung ke rekening pribadi.
              </p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                Sistem Operasional 99.9%
              </span>
            </div>

            {/* Products column */}
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-2.5">Produk</p>
              <ul className="space-y-1.5">
                {[
                  { href: "#fitur", label: "QRIS Dinamis" },
                  { href: "#fitur", label: "Android Forwarder" },
                  { href: "#fitur", label: "Webhook Callback" },
                  { href: "#kalkulator", label: "Kalkulator Penghematan" },
                  { href: "/android", label: "Aplikasi Android APK" },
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
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-2.5">Developer</p>
              <ul className="space-y-1.5">
                {[
                  { href: "#api", label: "REST API JSON" },
                  { href: "#api", label: "Signature HMAC-SHA256" },
                  { href: "#api", label: "SDK JavaScript" },
                  { href: "#api", label: "SDK PHP / Laravel" },
                  { href: "#api", label: "WhatsApp Bot" },
                  { href: "#simulasi", label: "Pengujian Sandbox" },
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
              <p className="text-xs font-bold text-foreground uppercase tracking-wider mb-2.5">Akun &amp; Bantuan</p>
              <ul className="space-y-1.5">
                {[
                  { to: "/auth", label: "Masuk Dashboard" },
                  { to: "/auth", label: "Daftar Akun Baru" },
                  { to: "/android", label: "Unduh APK Forwarder" },
                  { to: "/docs", label: "Dokumentasi API" },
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

          <div className="mt-8 pt-5 border-t border-border flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between text-xs text-muted-foreground">
            <p>© {new Date().getFullYear()} Factqris Gateway. Platform Pembayaran QRIS Otomatis.</p>
            <div className="flex items-center gap-2.5 text-[11px]">
              <span className="flex items-center gap-1">
                <Lock className="size-3 text-emerald-500" />
                TLS 1.3
              </span>
              <span>•</span>
              <span>HMAC-SHA256</span>
              <span>•</span>
              <span>Protected</span>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
