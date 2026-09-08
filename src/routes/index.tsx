import { useId, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Banknote,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Globe,
  Layers,
  Lock,
  QrCode,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Webhook,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis UMKM" },
      {
        name: "description",
        content:
          "Ubah QRIS statis toko kamu jadi payment gateway otomatis: QR dinamis dengan biaya admin, verifikasi otomatis dari notifikasi HP, dan webhook real-time.",
      },
      { property: "og:title", content: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis" },
      {
        property: "og:description",
        content:
          "Tanpa potongan gateway. Dana langsung masuk rekening kamu, konfirmasi pembayaran otomatis dalam hitungan detik.",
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
    title: "1. Tempel QRIS Statis",
    body: "Salin payload QRIS statis toko kamu dari BCA, DANA, GoPay, atau e-wallet lainnya. Sistem otomatis membaca nama merchant & lokasi.",
  },
  {
    icon: Repeat,
    title: "2. Generate QR Dinamis",
    body: "Setiap transaksi otomatis mendapat nominal unik (misal Rp 150.482). Tagihan terkunci di QR sehingga pembeli bebas salah bayar.",
  },
  {
    icon: Smartphone,
    title: "3. Forwarder Notifikasi HP",
    body: "Aplikasi Android Factqris Forwarder membaca notifikasi mutasi masuk di HP kamu lalu mengirimkan sinyal verifikasi secara instan.",
  },
  {
    icon: Webhook,
    title: "4. Webhook Real-Time",
    body: "Website atau aplikasi toko kamu menerima HTTP POST Callback lengkap dengan enkripsi signature HMAC SHA-256 detik itu juga.",
  },
];

const FEATURES = [
  {
    icon: Zap,
    title: "Konfirmasi Instan (< 2.5 Detik)",
    body: "Notifikasi mutasi HP langsung memverifikasi status invoice dari Menunggu menjadi Lunas secara otomatis tanpa jeda manual.",
  },
  {
    icon: ShieldCheck,
    title: "100% Direct Settlement",
    body: "Tanpa perantara & tanpa komisi per transaksi (0% Fee). Uang pembeli 100% langsung masuk ke rekening bank/e-wallet merchant.",
  },
  {
    icon: BellRing,
    title: "App Forwarder Android Ringan",
    body: "Aplikasi Android hemat daya, tidak memerlukan akses root, dan berjalan lancar di background 24/7 dengan enkripsi SSL.",
  },
  {
    icon: Webhook,
    title: "REST API & Webhook HMAC",
    body: "Mudah diintegrasikan ke website toko online, WordPress/WooCommerce, bot Telegram, WooCommerce, atau aplikasi Kasir POS.",
  },
];

const SUPPORTED_APPS = [
  { name: "BCA Mobile", category: "Bank", color: "from-blue-600 to-blue-800" },
  { name: "DANA", category: "E-Wallet", color: "from-sky-500 to-blue-600" },
  { name: "GoPay", category: "E-Wallet", color: "from-emerald-500 to-teal-600" },
  { name: "OVO", category: "E-Wallet", color: "from-purple-600 to-indigo-700" },
  { name: "ShopeePay", category: "E-Wallet", color: "from-orange-500 to-red-600" },
  { name: "Mandiri Livin", category: "Bank", color: "from-amber-500 to-blue-700" },
  { name: "BRImo", category: "Bank", color: "from-blue-500 to-blue-700" },
  { name: "BNI Mobile", category: "Bank", color: "from-orange-600 to-amber-600" },
];

const COMPARISON = [
  {
    feature: "Biaya Potongan Transaksi (MDR)",
    factqris: "Rp 0 (0% Fee Direct)",
    traditional: "0.7% - 1.5% per transaksi",
  },
  {
    feature: "Pencairan Uang (Settlement)",
    factqris: "Instan (Langsung ke rekening)",
    traditional: "H+1 s/d H+3 (Ditahan PGO)",
  },
  {
    feature: "Syarat Pendaftaran",
    factqris: "Tanpa syarat rumit, siap pakai",
    traditional: "KYC PT/CV, Akta, Legalitas",
  },
  {
    feature: "Minimum Penarikan Dana",
    factqris: "Tanpa minimum penarikan",
    traditional: "Minimal Rp 50.000 - Rp 100.000",
  },
  {
    feature: "Notifikasi Real-time",
    factqris: "Webhook HMAC SHA-256 < 2.5s",
    traditional: "Email & Webhook PGO",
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
  javascript: `const response = await fetch("https://your-domain.com/api/public/invoices", {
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
const data = await response.json();
console.log(data.pay_url, data.qr_payload);`,
  python: `import requests

url = "https://your-domain.com/api/public/invoices"
headers = {
    "Authorization": "Bearer QRSK-factqris-live-key",
    "Content-Type": "application/json"
}
payload = {
    "amount": 150000,
    "description": "Order #FQ-88219",
    "customerName": "Budi Santoso"
}

response = requests.post(url, json=payload, headers=headers)
print(response.json())`,
  php: `<?php
$ch = curl_init("https://your-domain.com/api/public/invoices");
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    "Authorization: Bearer QRSK-factqris-live-key",
    "Content-Type: application/json"
]);
curl_setopt($ch, CURLOPT_POST, 1);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode([
    "amount" => 150000,
    "description" => "Order #FQ-88219",
    "customerName" => "Budi Santoso"
]));
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
$response = curl_exec($ch);
curl_close($ch);
echo $response;`,
};

function LandingPage() {
  const amountInputId = useId();
  const [baseAmount, setBaseAmount] = useState(150000);
  const [uniqueCode] = useState(482);
  const [simulatedPaid, setSimulatedPaid] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState("BCA Mobile");
  const [codeTab, setCodeTab] = useState<"curl" | "javascript" | "python" | "php">("curl");
  const [copied, setCopied] = useState(false);

  const totalNominal = baseAmount + uniqueCode;

  function handleSimulatePayment() {
    setSimulatedPaid(true);
    toast.success(`Mutasi ${selectedProvider} Terdeteksi!`, {
      description: `Pembayaran Rp ${totalNominal.toLocaleString("id-ID")} berhasil diverifikasi via Webhook.`,
    });
  }

  function handleCopyCode() {
    void navigator.clipboard.writeText(CODE_EXAMPLES[codeTab]);
    setCopied(true);
    toast.success("Kode integrasi disalin ke clipboard!");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <main className="min-h-screen bg-background text-foreground selection:bg-emerald-500/20 selection:text-emerald-400 overflow-x-hidden relative bg-grid-pattern">
      {/* Ambient Cyber Light Glows */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 size-[700px] rounded-full bg-emerald-500/12 blur-[160px] glow-pulse" />
        <div className="absolute top-1/3 -left-48 size-[500px] rounded-full bg-teal-500/10 blur-[140px] float-slow" />
        <div className="absolute top-2/3 -right-48 size-[500px] rounded-full bg-cyan-500/10 blur-[140px] float-slow" />
      </div>

      {/* Header / Navbar */}
      <header className="sticky top-0 z-50 border-b border-border/50 bg-background/80 backdrop-blur-xl transition-all">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight group">
            <span className="grid size-9 place-items-center rounded-xl brand-gradient text-primary-foreground shadow-lg shadow-emerald-500/25 transition-transform duration-300 group-hover:rotate-12 group-hover:scale-110">
              <QrCode className="size-5 stroke-[2.5]" />
            </span>
            <span className="bg-gradient-to-r from-foreground via-foreground to-muted-foreground bg-clip-text text-transparent">
              Factqris<span className="text-emerald-400 font-extrabold">Gateway</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-muted-foreground lg:flex">
            <a href="#cara-kerja" className="transition-colors hover:text-emerald-400">Cara Kerja</a>
            <a href="#fitur" className="transition-colors hover:text-emerald-400">Fitur Utama</a>
            <a href="#simulasi" className="transition-colors hover:text-emerald-400">Simulasi Terminal</a>
            <a href="#perbandingan" className="transition-colors hover:text-emerald-400">Keunggulan</a>
            <a href="#api" className="transition-colors hover:text-emerald-400">API & Webhook</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Button asChild variant="ghost" size="sm" className="font-medium hover:text-emerald-400">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button asChild size="sm" className="brand-gradient shadow-lg shadow-emerald-500/20 hover:opacity-90 font-semibold text-emerald-950">
              <Link to="/auth">
                Daftar Merchant <ArrowRight className="size-4 ml-1 stroke-[2.5]" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 pt-12 pb-20 md:pt-20 md:pb-28">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-4 py-1.5 text-xs font-semibold text-emerald-400 fade-up">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              QRIS Statis Toko → Payment Gateway Otomatis Real-Time
            </div>

            <h1 className="mt-5 font-display text-4xl leading-[1.12] font-extrabold tracking-tight fade-up [animation-delay:80ms] sm:text-5xl lg:text-6xl">
              QRIS Toko Kamu, <br className="hidden sm:inline" />
              <span className="gradient-text-emerald">Otomatis Tanpa Potongan</span>
            </h1>

            <p className="mt-5 max-w-xl text-lg text-muted-foreground leading-relaxed fade-up [animation-delay:160ms]">
              Terima pembayaran QRIS dinamis di toko online atau aplikasi kamu. Pembayaran diverifikasi otomatis via aplikasi Android Forwarder dalam hitungan detik tanpa biaya komisi per transaksi (0% Fee).
            </p>

            <div className="mt-8 flex flex-wrap gap-4 fade-up [animation-delay:240ms]">
              <Button asChild size="lg" className="brand-gradient px-8 shadow-xl shadow-emerald-500/25 hover:opacity-95 font-bold text-base text-emerald-950">
                <Link to="/auth">
                  Mulai Gratis Sekarang <ArrowRight className="size-5 ml-2 stroke-[2.5]" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="border-border/80 bg-card/40 hover:bg-emerald-500/10 hover:border-emerald-500/40 backdrop-blur-md font-semibold">
                <a href="#simulasi">
                  <Sparkles className="size-4 mr-2 text-emerald-400" /> Uji Coba Terminal
                </a>
              </Button>
            </div>

            <ul className="mt-10 grid gap-3 text-sm font-medium text-muted-foreground fade-up [animation-delay:320ms] sm:grid-cols-2">
              {[
                "100% Tanpa Potongan (0% Fee)",
                "Biaya Admin Auto Matching",
                "Forwarder Android Ringan 24/7",
                "Webhook HMAC SHA-256 Aman",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <span className="grid size-5 place-items-center rounded-full bg-emerald-500/20 text-emerald-400">
                    <CheckCircle2 className="size-3.5 stroke-[2.5]" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Interactive Payment Terminal Demo Widget */}
          <div id="simulasi" className="fade-up [animation-delay:360ms]">
            <Card className={`glass-panel border-glow relative overflow-hidden transition-all duration-500 ${simulatedPaid ? "border-emerald-400/80 shadow-[0_0_50px_rgba(16,185,129,0.3)]" : ""}`}>
              <div className="absolute top-0 right-0 p-3">
                <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 font-mono text-[10px] uppercase tracking-wider">
                  Live Demo Terminal
                </Badge>
              </div>

              <CardContent className="space-y-5 p-6 md:p-7">
                <div className="flex items-center justify-between border-b border-border/50 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      <QrCode className="size-4" />
                    </span>
                    <div>
                      <p className="font-mono text-xs font-bold text-foreground">Invoice #FQ-99214</p>
                      <p className="text-[11px] text-muted-foreground">Toko Sembako Jaya</p>
                    </div>
                  </div>
                  <Badge
                    className={
                      simulatedPaid
                        ? "bg-emerald-500 text-emerald-950 font-bold px-3 py-1 animate-pulse"
                        : "bg-amber-500/20 text-amber-300 border border-amber-500/40 px-3 py-1 font-semibold"
                    }
                  >
                    {simulatedPaid ? "✓ LUNAS (PAID)" : "⏳ MENUNGGU BAYAR"}
                  </Badge>
                </div>

                {/* Amount Customizer */}
                <div className="space-y-1.5">
                  <label htmlFor={amountInputId} className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Nominal Tagihan
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-muted-foreground">
                        Rp
                      </span>
                      <input
                        id={amountInputId}
                        type="number"
                        step="5000"
                        value={baseAmount}
                        onChange={(e) => {
                          setBaseAmount(Number(e.target.value) || 10000);
                          setSimulatedPaid(false);
                        }}
                        className="w-full rounded-xl border border-border/70 bg-card/60 py-2 pl-10 pr-3 font-mono text-sm font-bold text-foreground focus:border-emerald-500 focus:outline-none"
                      />
                    </div>
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center">
                      <span className="text-[10px] text-emerald-400 font-mono block">BIAYA ADMIN</span>
                      <span className="font-mono text-xs font-bold text-emerald-300">+{uniqueCode}</span>
                    </div>
                  </div>
                </div>

                {/* Dynamic QR Display Box */}
                <div className="relative grid place-items-center rounded-2xl border border-dashed border-emerald-500/40 bg-muted/20 p-6 overflow-hidden">
                  <QrCode
                    className={`size-36 transition-all duration-700 ${
                      simulatedPaid ? "text-emerald-400 scale-90 opacity-20 blur-[2px]" : "text-emerald-400 hover:scale-105"
                    }`}
                  />

                  {simulatedPaid && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-950/90 backdrop-blur-md animate-fade-in p-4 text-center">
                      <div className="grid size-14 place-items-center rounded-full bg-emerald-400 text-emerald-950 shadow-xl shadow-emerald-400/50">
                        <Check className="size-8 stroke-[3]" />
                      </div>
                      <p className="mt-2 font-display font-extrabold text-emerald-300 text-lg">Pembayaran Verifikasi Sukses!</p>
                      <p className="text-xs text-emerald-400/80 font-mono mt-1">Webhook Sent: 200 OK (0.8s)</p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-card/80 p-4 border border-border/60 space-y-1">
                  <div className="flex justify-between items-baseline text-xs">
                    <span className="text-muted-foreground uppercase font-semibold">Total Yang Harus Transfer</span>
                    <span className="font-mono text-emerald-400 font-bold">Pas Sesuai Nominal</span>
                  </div>
                  <p className="font-display text-3xl font-extrabold text-foreground tracking-tight">
                    Rp {totalNominal.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Dioperasikan via Forwarder App {selectedProvider}
                  </p>
                </div>

                {/* Bank Selector for Demo */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">
                    Pilih Simulasi Notifikasi E-Wallet / Bank:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                      <button
                        key={prov}
                        onClick={() => setSelectedProvider(prov)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                          selectedProvider === prov
                            ? "bg-emerald-500 text-emerald-950 shadow-md shadow-emerald-500/20"
                            : "bg-card/50 text-muted-foreground hover:text-foreground border border-border/50"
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
                      className="w-full brand-gradient py-5 font-bold text-sm text-emerald-950 shadow-lg shadow-emerald-500/25 hover:opacity-95"
                    >
                      <Zap className="size-4 mr-2 fill-current" /> Trigger Simulasi Mutasi Masuk ({selectedProvider})
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setSimulatedPaid(false)}
                      variant="outline"
                      className="w-full border-emerald-500/50 text-emerald-400 hover:bg-emerald-500/10 font-bold"
                    >
                      <RefreshCw className="size-4 mr-2" /> Ulangi Simulasi Demo
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </section>

      {/* Metrics Banner */}
      <section className="relative z-10 border-y border-border/60 bg-card/40 py-10 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 grid grid-cols-2 gap-6 md:grid-cols-4 text-center">
          <div>
            <p className="font-display text-3xl font-extrabold text-emerald-400 md:text-4xl">&lt; 2.5 Detik</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">Kecepatan Verifikasi</p>
          </div>
          <div>
            <p className="font-display text-3xl font-extrabold text-emerald-400 md:text-4xl">Rp 0 (0%)</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">Potongan Komisi (MDR)</p>
          </div>
          <div>
            <p className="font-display text-3xl font-extrabold text-emerald-400 md:text-4xl">100% Direct</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">Langsung Masuk Rekening</p>
          </div>
          <div>
            <p className="font-display text-3xl font-extrabold text-emerald-400 md:text-4xl">24 / 7</p>
            <p className="mt-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">Otomasisasi Full Nonstop</p>
          </div>
        </div>
      </section>

      {/* Steps Section */}
      <section id="cara-kerja" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 mb-3">Langkah Mudah</Badge>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Bagaimana Cara Kerjanya?</h2>
            <p className="mt-3 text-muted-foreground">
              4 langkah praktis tanpa perlu izin payment gateway yang rumit atau sewa EDC mahal.
            </p>
          </div>

          <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <Card
                key={step.title}
                className="glass-panel-hover border-border/60 relative overflow-hidden group p-1"
                style={{ animationDelay: `${index * 90}ms` }}
              >
                <div className="absolute -top-12 -right-12 size-28 rounded-full bg-emerald-500/10 blur-xl group-hover:bg-emerald-500/25 transition-all" />
                <CardContent className="space-y-4 p-6">
                  <div className="flex items-center justify-between">
                    <span className="grid size-12 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 group-hover:scale-110 transition-transform">
                      <step.icon className="size-6 stroke-[2]" />
                    </span>
                    <span className="font-display text-3xl font-extrabold text-muted-foreground/20 group-hover:text-emerald-400/40 transition-colors">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-bold">{step.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{step.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Supported Apps Showcase Grid */}
      <section className="relative z-10 border-y border-border/60 bg-card/30 py-20 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 mb-3">Kompatibilitas Luas</Badge>
          <h2 className="font-display text-3xl font-bold md:text-4xl">Mendukung Bank &amp; E-Wallet Terpopuler</h2>
          <p className="mt-3 text-muted-foreground max-w-xl mx-auto">
            Forwarder Factqris membaca notifikasi pembayaran dari aplikasi perbankan &amp; e-wallet berikut secara otomatis.
          </p>

          <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-4">
            {SUPPORTED_APPS.map((app) => (
              <div
                key={app.name}
                className="glass-panel-hover p-4 rounded-2xl border border-border/60 flex flex-col items-center justify-center gap-2 group"
              >
                <div className={`size-10 rounded-xl bg-gradient-to-br ${app.color} grid place-items-center text-white font-bold text-xs shadow-md group-hover:scale-110 transition-transform`}>
                  {app.name.substring(0, 3).toUpperCase()}
                </div>
                <span className="font-bold text-sm text-foreground">{app.name}</span>
                <span className="text-[10px] text-muted-foreground uppercase font-mono tracking-wider">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="fitur" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 mb-3">Keunggulan Utama</Badge>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Mengapa Memilih Factqris Gateway?</h2>
            <p className="mt-3 text-muted-foreground">
              Dirancang khusus untuk UMKM, merchant toko online, dan developer yang butuh integrasi QRIS otomatis.
            </p>
          </div>

          <div className="mt-14 grid gap-6 sm:grid-cols-2">
            {FEATURES.map((feature, index) => (
              <Card
                key={feature.title}
                className="glass-panel-hover border-border/60 p-2 group"
                style={{ animationDelay: `${index * 90}ms` }}
              >
                <CardContent className="flex items-start gap-4 p-5">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/20 text-emerald-400 border border-emerald-500/30 group-hover:scale-110 transition-transform">
                    <feature.icon className="size-6 stroke-[2]" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold group-hover:text-emerald-400 transition-colors">{feature.title}</h3>
                    <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">{feature.body}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison Matrix Table */}
      <section id="perbandingan" className="relative z-10 border-t border-border/60 bg-card/40 py-24 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 mb-3">Perbandingan Hemat</Badge>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Factqris vs Payment Gateway Konvensional</h2>
            <p className="mt-3 text-muted-foreground">
              Hemat jutaan rupiah per bulan dari potongan komisi transaksi.
            </p>
          </div>

          <div className="mt-12 overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b border-border/80 text-xs font-mono uppercase tracking-wider text-muted-foreground">
                  <th className="py-4 px-6">Fitur Layanan</th>
                  <th className="py-4 px-6 bg-emerald-500/10 text-emerald-400 font-bold border-x border-emerald-500/30 rounded-t-xl">
                    ⚡ Factqris Gateway
                  </th>
                  <th className="py-4 px-6">Payment Gateway Biasa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-sm">
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="hover:bg-card/40 transition-colors">
                    <td className="py-4 px-6 font-semibold text-foreground">{row.feature}</td>
                    <td className="py-4 px-6 font-bold text-emerald-300 bg-emerald-500/5 border-x border-emerald-500/20">
                      {row.factqris}
                    </td>
                    <td className="py-4 px-6 text-muted-foreground">{row.traditional}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* API Code Section */}
      <section id="api" className="relative z-10 border-t border-border/60 py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-400 mb-3">Developer Ready</Badge>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Integrasi API Cepat dalam 1 Endpoint</h2>
            <p className="mt-4 text-muted-foreground leading-relaxed">
              Dapatkan license key merchant dan integrasikan pembuatan QRIS dinamis dari sistem backend Anda. Signature HMAC SHA-256 menjamin keamanan payload callback dari manipulasi pihak ketiga.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild size="lg" className="brand-gradient font-bold text-emerald-950">
                <Link to="/auth">Dapatkan API Key Gratis <ArrowRight className="size-4 ml-2 stroke-[2.5]" /></Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="font-semibold hover:text-emerald-400">
                <Link to="/android">Unduh Forwarder APK</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Code Editor */}
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-zinc-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-4 py-3">
              <div className="flex items-center gap-2">
                <Code2 className="size-4 text-emerald-400" />
                <span className="font-mono text-xs text-zinc-300 font-bold">API Integration Snippet</span>
              </div>
              <div className="flex items-center gap-1.5">
                {(["curl", "javascript", "python", "php"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCodeTab(tab)}
                    className={`rounded-md px-2.5 py-1 text-xs font-mono uppercase font-bold transition-colors ${
                      codeTab === tab ? "bg-emerald-500 text-emerald-950" : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                <button
                  onClick={handleCopyCode}
                  className="ml-2 flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-mono text-zinc-300 hover:bg-zinc-700 transition-colors"
                >
                  {copied ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-emerald-400">
              <code>{CODE_EXAMPLES[codeTab]}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-border/60 py-12 bg-background">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 font-display font-bold text-foreground">
            <span className="grid size-7 place-items-center rounded-xl brand-gradient text-emerald-950 shadow-md">
              <QrCode className="size-4 stroke-[2.5]" />
            </span>
            Factqris Gateway
          </div>
          <p className="text-xs">© {new Date().getFullYear()} Factqris Gateway. Seluruh Hak Cipta Dilindungi.</p>
          <div className="flex items-center gap-6 text-xs font-medium">
            <Link to="/auth" className="transition-colors hover:text-emerald-400">Dashboard Merchant</Link>
            <Link to="/android" className="transition-colors hover:text-emerald-400">Aplikasi APK Android</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

