import { useId, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BellRing,
  Check,
  Copy,
  Globe,
  Lock,
  QrCode,
  RefreshCw,
  Repeat,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Webhook,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Factqris Gateway — Payment Gateway QRIS Dinamis Otomatis UMKM" },
      {
        name: "description",
        content:
          "Ubah QRIS statis toko kamu jadi payment gateway otomatis: QR dinamis, verifikasi otomatis dari notifikasi HP, dan webhook HMAC SHA-256 real-time.",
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
    title: "Tempel QRIS Statis",
    body: "Salin payload QRIS statis toko kamu dari BCA, DANA, GoPay, atau e-wallet lainnya. Sistem otomatis membaca nama merchant & lokasi.",
    step: "01",
  },
  {
    icon: Repeat,
    title: "Generate QR Dinamis",
    body: "Setiap transaksi mendapat nominal unik (misal Rp 150.482). Tagihan terkunci di QR sehingga pembeli tidak bisa salah bayar.",
    step: "02",
  },
  {
    icon: Smartphone,
    title: "Forwarder Notifikasi HP",
    body: "Aplikasi Android Factqris Forwarder membaca notifikasi mutasi masuk di HP kamu lalu mengirimkan sinyal verifikasi secara instan.",
    step: "03",
  },
  {
    icon: Webhook,
    title: "Webhook Real-Time",
    body: "Website atau aplikasi toko kamu menerima HTTP POST Callback dengan enkripsi signature HMAC SHA-256 dalam hitungan detik.",
    step: "04",
  },
];

const FEATURES = [
  {
    icon: Zap,
    title: "Konfirmasi Instan < 2.5 Detik",
    body: "Notifikasi mutasi HP langsung memverifikasi status invoice dari Menunggu menjadi Lunas secara otomatis tanpa jeda manual.",
    color: "from-amber-400/20 to-orange-400/10",
    iconColor: "text-amber-500",
  },
  {
    icon: ShieldCheck,
    title: "100% Direct Settlement",
    body: "Tanpa perantara & tanpa komisi per transaksi (0% Fee). Uang pembeli 100% langsung masuk ke rekening bank/e-wallet merchant.",
    color: "from-emerald-400/20 to-teal-400/10",
    iconColor: "text-emerald-500",
  },
  {
    icon: BellRing,
    title: "App Forwarder Android Ringan",
    body: "Aplikasi Android hemat daya, tidak memerlukan akses root, dan berjalan lancar di background 24/7 dengan enkripsi SSL.",
    color: "from-blue-400/20 to-cyan-400/10",
    iconColor: "text-blue-500",
  },
  {
    icon: Webhook,
    title: "REST API & Webhook HMAC",
    body: "Mudah diintegrasikan ke website toko online, WordPress/WooCommerce, bot Telegram, atau aplikasi Kasir POS manapun.",
    color: "from-purple-400/20 to-indigo-400/10",
    iconColor: "text-purple-500",
  },
];

const TRUST_BADGES = [
  { icon: Lock, label: "HMAC SHA-256", desc: "Enkripsi signature webhook" },
  { icon: Shield, label: "SSL/TLS", desc: "Semua koneksi terenkripsi" },
  { icon: ShieldCheck, label: "No KYC Rumit", desc: "Langsung pakai tanpa ribet" },
  { icon: Globe, label: "99.9% Uptime", desc: "Infrastruktur handal" },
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
    good: true,
  },
  {
    feature: "Pencairan Uang (Settlement)",
    factqris: "Instan — Langsung ke rekening",
    traditional: "H+1 s/d H+3 (Ditahan PGO)",
    good: true,
  },
  {
    feature: "Syarat Pendaftaran",
    factqris: "Tanpa syarat rumit, siap pakai",
    traditional: "KYC PT/CV, Akta, Legalitas",
    good: true,
  },
  {
    feature: "Minimum Penarikan Dana",
    factqris: "Tanpa minimum penarikan",
    traditional: "Min Rp 50.000 – Rp 100.000",
    good: true,
  },
  {
    feature: "Notifikasi Real-time",
    factqris: "Webhook HMAC SHA-256 < 2.5s",
    traditional: "Email & Webhook PGO",
    good: true,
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
    <main className="min-h-screen bg-background text-foreground overflow-x-hidden relative">
      {/* Mesh gradient background */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 mesh-gradient" />
        <div className="absolute -top-64 left-1/2 -translate-x-1/2 w-[900px] h-[600px] rounded-full bg-primary/6 blur-[120px] glow-pulse" />
        <div className="absolute top-1/2 -left-64 w-[500px] h-[500px] rounded-full bg-emerald-400/5 blur-[100px] float-slow" />
        <div className="absolute bottom-0 right-0 w-[600px] h-[400px] rounded-full bg-teal-500/4 blur-[100px] float-slow" />
        {/* Subtle dot grid */}
        <div className="absolute inset-0 bg-dot-pattern opacity-40" />
      </div>

      {/* ===== NAVBAR ===== */}
      <header className="sticky top-0 z-50 glass-nav">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="relative grid size-9 place-items-center rounded-xl overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-emerald-400 to-teal-500" />
              <QrCode className="relative size-5 text-white stroke-[2.5]" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-foreground">
              Factqris<span className="gradient-text">Gateway</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-muted-foreground lg:flex">
            {[
              { href: "#cara-kerja", label: "Cara Kerja" },
              { href: "#fitur", label: "Fitur" },
              { href: "#perbandingan", label: "Perbandingan" },
              { href: "#api", label: "API & Webhook" },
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
            <Button asChild size="sm" className="neo-btn-emerald px-4 py-2 text-sm rounded-lg">
              <Link to="/auth">
                Daftar Gratis <ArrowRight className="size-3.5 ml-1.5" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* ===== HERO ===== */}
      <section className="relative z-10 pt-16 pb-24 md:pt-24 md:pb-32">
        <div className="mx-auto grid max-w-6xl gap-16 px-4 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            {/* Badge */}
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/80 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm mb-6 fade-in">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
              </span>
              QRIS Statis → Payment Gateway Otomatis Real-Time
            </div>

            <h1 className="font-display text-4xl font-bold leading-[1.1] tracking-tight fade-up sm:text-5xl lg:text-6xl">
              QRIS Toko Kamu,{" "}
              <br className="hidden sm:block" />
              <span className="gradient-text">Otomatis Tanpa{" "}</span>
              <span className="gradient-text">Potongan</span>
            </h1>

            <p className="mt-6 max-w-xl text-base sm:text-lg text-muted-foreground leading-relaxed fade-up">
              Terima pembayaran QRIS dinamis di toko online atau aplikasi kamu. Pembayaran diverifikasi
              otomatis via aplikasi Android Forwarder dalam{" "}
              <span className="font-semibold text-foreground">hitungan detik</span> tanpa biaya komisi
              per transaksi <span className="font-semibold text-emerald-600 dark:text-emerald-400">(0% Fee)</span>.
            </p>

            <div className="mt-8 flex flex-wrap gap-3 fade-up">
              <Button asChild size="lg" className="neo-btn-emerald px-6 py-3 text-base rounded-xl">
                <Link to="/auth">
                  Mulai Gratis Sekarang <ArrowRight className="size-4 ml-2" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="px-6 py-3 text-base rounded-xl border-border hover:border-primary/30 hover:bg-accent/50 transition-all">
                <a href="#simulasi">
                  <Sparkles className="size-4 mr-2 text-amber-500" />
                  Uji Coba Terminal
                </a>
              </Button>
            </div>

            {/* Checklist */}
            <ul className="mt-10 grid gap-2.5 text-sm text-muted-foreground fade-up sm:grid-cols-2">
              {[
                "100% Tanpa Potongan (0% Fee)",
                "Biaya Admin Auto Matching",
                "Forwarder Android Ringan 24/7",
                "Webhook HMAC SHA-256 Aman",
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

          {/* Interactive Demo Card */}
          <div id="simulasi" className="fade-up">
            <div className="relative rounded-2xl border border-border bg-card/95 shadow-[0_8px_40px_-12px_oklch(0.12_0.015_250/0.15)] backdrop-blur-xl overflow-hidden">
              {/* Header bar */}
              <div className="flex items-center justify-between border-b border-border px-5 py-4 bg-muted/40">
                <div className="flex items-center gap-2.5">
                  <div className="flex gap-1.5">
                    <div className="size-3 rounded-full bg-red-400/80" />
                    <div className="size-3 rounded-full bg-yellow-400/80" />
                    <div className="size-3 rounded-full bg-green-400/80" />
                  </div>
                  <span className="font-mono text-xs text-muted-foreground ml-1">terminal.factqris</span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Demo
                </span>
              </div>

              <div className="space-y-5 p-5">
                {/* Invoice header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-xl icon-grad">
                      <QrCode className="size-5 stroke-[2]" />
                    </div>
                    <div>
                      <p className="font-mono text-xs font-semibold text-foreground">Invoice #FQ-99214</p>
                      <p className="text-[11px] text-muted-foreground">Toko Sembako Jaya</p>
                    </div>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    simulatedPaid
                      ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20 dark:text-emerald-400"
                      : "bg-amber-500/10 text-amber-600 border border-amber-500/20 dark:text-amber-400"
                  }`}>
                    <span className={`size-1.5 rounded-full ${simulatedPaid ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`} />
                    {simulatedPaid ? "LUNAS" : "MENUNGGU"}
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
                        className="neo-input w-full rounded-xl py-2.5 pl-10 pr-3 font-mono text-sm font-medium"
                      />
                    </div>
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/8 px-3 py-2 text-center">
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold block uppercase">Admin</span>
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">+{uniqueCode}</span>
                    </div>
                  </div>
                </div>

                {/* QR Display */}
                <div className="relative grid place-items-center rounded-xl border border-dashed border-border bg-muted/40 p-8 neo-scanline">
                  <QrCode
                    className={`size-28 transition-all duration-500 ${
                      simulatedPaid ? "text-emerald-500 scale-90 opacity-15 blur-sm" : "text-primary hover:scale-105"
                    }`}
                  />
                  {simulatedPaid && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-emerald-500/10 backdrop-blur-sm p-4 text-center border border-emerald-500/20 animate-in fade-in zoom-in duration-300">
                      <div className="flex size-14 items-center justify-center rounded-full bg-emerald-500 shadow-[0_0_20px_oklch(0.56_0.14_155/0.4)]">
                        <Check className="size-7 text-white stroke-[3]" />
                      </div>
                      <p className="mt-3 font-display font-bold text-lg text-emerald-700 dark:text-emerald-300">Pembayaran Terverifikasi!</p>
                      <p className="text-xs text-muted-foreground font-mono mt-1">Webhook: 200 OK (0.8s)</p>
                    </div>
                  )}
                </div>

                {/* Total */}
                <div className="rounded-xl bg-muted/60 border border-border p-4">
                  <div className="flex justify-between items-center text-xs text-muted-foreground mb-1">
                    <span>Total Transfer</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">Pas Sesuai Nominal</span>
                  </div>
                  <p className="font-display text-2xl font-bold text-foreground">
                    Rp {totalNominal.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">via Forwarder {selectedProvider}</p>
                </div>

                {/* Provider selector */}
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block">Simulasi Notifikasi:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                      <button
                        key={prov}
                        onClick={() => setSelectedProvider(prov)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all border ${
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

                {/* CTA */}
                <div className="pt-1">
                  {!simulatedPaid ? (
                    <button
                      onClick={handleSimulatePayment}
                      className="w-full neo-btn-emerald rounded-xl py-3 text-sm"
                    >
                      <Zap className="size-4 fill-current" />
                      Trigger Simulasi ({selectedProvider})
                    </button>
                  ) : (
                    <button
                      onClick={() => setSimulatedPaid(false)}
                      className="w-full neo-btn rounded-xl py-3 text-sm bg-muted border-border text-foreground"
                    >
                      <RefreshCw className="size-4" />
                      Ulangi Simulasi
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== METRICS STRIP ===== */}
      <section className="relative z-10 border-y border-border bg-card/60 backdrop-blur-sm py-10">
        <div className="mx-auto max-w-6xl px-4 grid grid-cols-2 gap-8 md:grid-cols-4 text-center">
          {[
            { value: "< 2.5 Dtk", label: "Kecepatan Verifikasi" },
            { value: "0% Fee", label: "Potongan Komisi (MDR)" },
            { value: "100% Direct", label: "Langsung Masuk Rekening" },
            { value: "24 / 7", label: "Otomatisasi Full Nonstop" },
          ].map(({ value, label }) => (
            <div key={label} className="space-y-1">
              <p className="font-display text-2xl font-bold text-foreground md:text-3xl gradient-text">{value}</p>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ===== TRUST BADGES ===== */}
      <section className="relative z-10 py-12 border-b border-border">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {TRUST_BADGES.map(({ icon: Icon, label, desc }) => (
              <div key={label} className="flex items-center gap-3 rounded-xl border border-border bg-card/80 p-4 glass-card-hover">
                <div className="size-10 shrink-0 icon-grad">
                  <Icon className="size-4 stroke-[2]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{label}</p>
                  <p className="text-[11px] text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== STEPS ===== */}
      <section id="cara-kerja" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-4">Langkah Mudah</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Bagaimana Cara Kerjanya?</h2>
            <p className="mt-3 text-muted-foreground">
              4 langkah praktis tanpa perlu izin payment gateway yang rumit atau sewa EDC mahal.
            </p>
          </div>

          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, idx) => (
              <div key={step.title} className="glass-card-hover p-6 group relative overflow-hidden">
                {/* Step number watermark */}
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

      {/* ===== SUPPORTED APPS ===== */}
      <section className="relative z-10 border-y border-border bg-muted/30 py-20">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <div className="neo-badge mb-4">Kompatibilitas Luas</div>
          <h2 className="font-display text-3xl font-bold md:text-4xl mb-3">Mendukung Bank & E-Wallet Terpopuler</h2>
          <p className="text-muted-foreground max-w-xl mx-auto mb-12">
            Forwarder Factqris membaca notifikasi pembayaran dari aplikasi perbankan & e-wallet berikut secara otomatis.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {SUPPORTED_APPS.map((app) => (
              <div key={app.name} className="glass-card-hover p-4 flex flex-col items-center gap-2.5">
                <div className={`size-12 rounded-xl border flex items-center justify-center text-sm font-bold ${HUE_MAP[app.hue]}`}>
                  {app.initials}
                </div>
                <span className="text-sm font-semibold text-foreground">{app.name}</span>
                <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== FEATURES ===== */}
      <section id="fitur" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <div className="neo-badge mb-4">Keunggulan Utama</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Mengapa Memilih Factqris Gateway?</h2>
            <p className="mt-3 text-muted-foreground">
              Dirancang khusus untuk UMKM, merchant toko online, dan developer yang butuh integrasi QRIS otomatis.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="feature-card p-6 flex items-start gap-4">
                <div className={`size-12 shrink-0 rounded-xl bg-gradient-to-br ${feature.color} border border-border/50 flex items-center justify-center`}>
                  <feature.icon className={`size-6 stroke-[2] ${feature.iconColor}`} />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-foreground mb-1.5">{feature.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{feature.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== COMPARISON ===== */}
      <section id="perbandingan" className="relative z-10 border-t border-border bg-card/40 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <div className="neo-badge mb-4">Perbandingan Hemat</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Factqris vs Payment Gateway Konvensional</h2>
            <p className="mt-3 text-muted-foreground">Hemat jutaan rupiah per bulan dari potongan komisi transaksi.</p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-border shadow-card bg-card">
            <table className="w-full text-left border-collapse min-w-[560px]">
              <thead>
                <tr className="border-b border-border">
                  <th className="py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Fitur Layanan</th>
                  <th className="py-4 px-6 text-xs font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider bg-emerald-500/5">
                    ⚡ Factqris Gateway
                  </th>
                  <th className="py-4 px-6 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Gateway Konvensional</th>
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

      {/* ===== API SECTION ===== */}
      <section id="api" className="relative z-10 border-t border-border py-24">
        <div className="mx-auto grid max-w-6xl gap-16 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <div className="neo-badge mb-4">Developer Ready</div>
            <h2 className="font-display text-3xl font-bold md:text-4xl">Integrasi API Cepat dalam 1 Endpoint</h2>
            <p className="mt-4 text-muted-foreground leading-relaxed">
              Dapatkan license key merchant dan integrasikan pembuatan QRIS dinamis dari sistem backend Anda.
              Signature HMAC SHA-256 menjamin keamanan payload callback dari manipulasi pihak ketiga.
            </p>

            {/* Security callout */}
            <div className="mt-6 rounded-xl border border-emerald-500/20 bg-emerald-500/6 p-4 flex items-start gap-3">
              <ShieldCheck className="size-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-foreground">Keamanan Berlapis</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  HMAC-SHA256 signature verification · TLS 1.3 · Rate limiting per IP · Bearer token auth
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

          {/* Code block */}
          <div className="overflow-hidden rounded-2xl border border-border bg-[oklch(0.1_0.02_248)] shadow-[0_8px_40px_-12px_oklch(0_0_0/0.5)]">
            <div className="flex items-center justify-between border-b border-white/8 bg-white/4 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <div className="flex gap-1.5">
                  <div className="size-2.5 rounded-full bg-red-500/80" />
                  <div className="size-2.5 rounded-full bg-yellow-500/80" />
                  <div className="size-2.5 rounded-full bg-green-500/80" />
                </div>
                <span className="font-mono text-xs text-slate-400 ml-1">API Integration Snippet</span>
              </div>
              <div className="flex items-center gap-1">
                {(["curl", "javascript", "python", "php"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCodeTab(tab)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-mono uppercase font-medium transition-all ${
                      codeTab === tab
                        ? "bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/30"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                <button
                  onClick={handleCopyCode}
                  className="ml-2 flex items-center gap-1 rounded-md bg-white/8 border border-white/10 px-2.5 py-1 text-[11px] font-mono text-slate-300 hover:bg-white/15 transition-all"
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

      {/* ===== CTA BANNER ===== */}
      <section className="relative z-10 border-t border-border py-20">
        <div className="mx-auto max-w-3xl px-4 text-center">
          <div className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/8 via-transparent to-teal-500/8 p-12 shadow-card relative overflow-hidden">
            <div className="absolute inset-0 mesh-gradient opacity-50 pointer-events-none" />
            <div className="relative">
              <div className="neo-badge mb-4">Mulai Sekarang</div>
              <h2 className="font-display text-3xl font-bold md:text-4xl mb-4">
                Siap Terima Pembayaran QRIS Otomatis?
              </h2>
              <p className="text-muted-foreground mb-8 max-w-xl mx-auto">
                Bergabung dengan ratusan merchant UMKM yang sudah menerima pembayaran QRIS otomatis tanpa potongan. Gratis untuk memulai.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Button asChild size="lg" className="neo-btn-emerald px-8 py-3 text-base rounded-xl">
                  <Link to="/auth">Daftar Merchant Gratis <ArrowRight className="size-4 ml-2" /></Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="px-8 py-3 text-base rounded-xl border-border hover:border-primary/30">
                  <Link to="/android">Unduh Forwarder APK</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== FOOTER ===== */}
      <footer className="relative z-10 border-t border-border py-14 bg-card/60">
        <div className="mx-auto max-w-6xl px-4">
          <div className="grid gap-8 md:grid-cols-[2fr_1fr_1fr_1fr]">
            {/* Brand */}
            <div>
              <Link to="/" className="flex items-center gap-2.5 mb-4">
                <div className="grid size-8 place-items-center rounded-xl overflow-hidden bg-gradient-to-br from-emerald-400 to-teal-500">
                  <QrCode className="size-4 text-white stroke-[2.5]" />
                </div>
                <span className="font-display font-bold text-foreground">Factqris Gateway</span>
              </Link>
              <p className="text-sm text-muted-foreground leading-relaxed max-w-xs">
                Payment gateway QRIS dinamis otomatis untuk UMKM dan developer Indonesia. Tanpa potongan, tanpa ribet.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                  <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Sistem Operasional
                </span>
              </div>
            </div>

            {/* Product */}
            <div>
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Produk</p>
              <ul className="space-y-2.5">
                {[
                  { href: "#cara-kerja", label: "Cara Kerja" },
                  { href: "#fitur", label: "Fitur Utama" },
                  { href: "#perbandingan", label: "Perbandingan" },
                  { href: "/android", label: "Forwarder APK" },
                ].map(({ href, label }) => (
                  <li key={label}>
                    <a href={href} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Developer */}
            <div>
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Developer</p>
              <ul className="space-y-2.5">
                {[
                  { href: "#api", label: "API Docs" },
                  { href: "#api", label: "Webhook Guide" },
                  { href: "#api", label: "SDK Examples" },
                  { href: "#api", label: "Integration" },
                ].map(({ href, label }) => (
                  <li key={label}>
                    <a href={href} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            {/* Account */}
            <div>
              <p className="text-xs font-semibold text-foreground uppercase tracking-wider mb-4">Akun</p>
              <ul className="space-y-2.5">
                {[
                  { to: "/auth", label: "Masuk Dashboard" },
                  { to: "/auth", label: "Daftar Merchant" },
                  { to: "/android", label: "Unduh Aplikasi" },
                ].map(({ to, label }) => (
                  <li key={label}>
                    <Link to={to} className="text-sm text-muted-foreground hover:text-foreground transition-colors">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="section-divider mt-10 mb-6" />

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">
              © {new Date().getFullYear()} Factqris Gateway. Semua hak dilindungi.
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Lock className="size-3" />
              <span>SSL Encrypted · HMAC-SHA256 · Rate Limited</span>
            </div>
          </div>
        </div>
      </footer>
    </main>
  );
}
