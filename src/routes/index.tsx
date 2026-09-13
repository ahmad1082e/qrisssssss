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
      <header className="sticky top-0 z-50 border-b-4 border-slate-950 dark:border-emerald-500 bg-background/95 backdrop-blur-xl shadow-[0_4px_0_0_#000000] dark:shadow-[0_4px_0_0_#10b981] transition-all">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight group">
            <span className="grid size-10 place-items-center rounded-xl bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000000] dark:shadow-[3px_3px_0px_0px_#10b981] transition-transform duration-300 group-hover:rotate-6 group-hover:scale-105">
              <QrCode className="size-6 stroke-[3]" />
            </span>
            <span className="text-xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Factqris<span className="bg-emerald-400 text-slate-950 px-1.5 py-0.5 rounded border border-slate-950 ml-1 shadow-[2px_2px_0px_0px_#000]">Gateway</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-extrabold text-slate-700 dark:text-slate-200 lg:flex">
            <a href="#cara-kerja" className="transition-colors hover:text-emerald-500">Cara Kerja</a>
            <a href="#fitur" className="transition-colors hover:text-emerald-500">Fitur Utama</a>
            <a href="#simulasi" className="transition-colors hover:text-emerald-500">Simulasi Terminal</a>
            <a href="#perbandingan" className="transition-colors hover:text-emerald-500">Keunggulan</a>
            <a href="#api" className="transition-colors hover:text-emerald-500">API &amp; Webhook</a>
          </nav>

          <div className="flex items-center gap-3">
            <Button asChild variant="ghost" size="sm" className="font-extrabold text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-800">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button asChild size="sm" className="neo-btn-emerald">
              <Link to="/auth">
                Daftar Merchant <ArrowRight className="size-4 ml-1 stroke-[3]" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative z-10 pt-12 pb-20 md:pt-20 md:pb-28">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
          <div>
            <div className="neo-badge mb-4">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-slate-950 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-950" />
              </span>
              QRIS Statis Toko → Payment Gateway Otomatis Real-Time
            </div>

            <h1 className="mt-5 font-display text-4xl leading-[1.1] font-black tracking-tight fade-up sm:text-5xl lg:text-6xl text-slate-950 dark:text-white">
              QRIS Toko Kamu, <br className="hidden sm:inline" />
              <span className="bg-emerald-400 text-slate-950 px-2 py-0.5 border-3 border-slate-950 shadow-[4px_4px_0px_0px_#000000] dark:shadow-[4px_4px_0px_0px_#10b981] inline-block mt-2">
                Otomatis Tanpa Potongan
              </span>
            </h1>

            <p className="mt-6 max-w-xl text-base sm:text-lg font-medium text-slate-700 dark:text-slate-300 leading-relaxed fade-up">
              Terima pembayaran QRIS dinamis di toko online atau aplikasi kamu. Pembayaran diverifikasi otomatis via aplikasi Android Forwarder dalam hitungan detik tanpa biaya komisi per transaksi (0% Fee).
            </p>

            <div className="mt-8 flex flex-wrap gap-4 fade-up">
              <Button asChild size="lg" className="neo-btn-emerald px-8 py-6 text-base">
                <Link to="/auth">
                  Mulai Gratis Sekarang <ArrowRight className="size-5 ml-2 stroke-[3]" />
                </Link>
              </Button>
              <Button asChild size="lg" className="neo-btn bg-amber-400 text-slate-950 px-6 py-6 text-base">
                <a href="#simulasi">
                  <Sparkles className="size-5 mr-2 text-slate-950 fill-current" /> Uji Coba Terminal
                </a>
              </Button>
            </div>

            <ul className="mt-10 grid gap-3 text-sm font-extrabold text-slate-900 dark:text-slate-200 fade-up sm:grid-cols-2">
              {[
                "100% Tanpa Potongan (0% Fee)",
                "Biaya Admin Auto Matching",
                "Forwarder Android Ringan 24/7",
                "Webhook HMAC SHA-256 Aman",
              ].map((item) => (
                <li key={item} className="flex items-center gap-2.5">
                  <span className="grid size-6 place-items-center rounded-lg bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
                    <CheckCircle2 className="size-4 stroke-[3]" />
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>

          {/* Interactive Payment Terminal Demo Widget */}
          <div id="simulasi" className="fade-up">
            <Card className="neo-card border-4 border-slate-950 dark:border-emerald-400 shadow-[8px_8px_0px_0px_#000000] dark:shadow-[8px_8px_0px_0px_#10b981] relative overflow-hidden bg-card">
              <div className="absolute top-0 right-0 p-3">
                <span className="neo-badge bg-cyan-400 text-slate-950 font-mono text-[10px]">
                  Live Demo Terminal
                </span>
              </div>

              <CardContent className="space-y-5 p-6 md:p-7">
                <div className="flex items-center justify-between border-b-3 border-slate-950 dark:border-slate-800 pb-4">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-10 place-items-center rounded-xl bg-amber-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
                      <QrCode className="size-5 stroke-[2.5]" />
                    </span>
                    <div>
                      <p className="font-mono text-xs font-black text-slate-950 dark:text-slate-100">Invoice #FQ-99214</p>
                      <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Toko Sembako Jaya</p>
                    </div>
                  </div>
                  <span
                    className={
                      simulatedPaid
                        ? "neo-badge bg-emerald-400 text-slate-950 animate-bounce"
                        : "neo-badge bg-amber-300 text-slate-950"
                    }
                  >
                    {simulatedPaid ? "✓ LUNAS (PAID)" : "⏳ MENUNGGU BAYAR"}
                  </span>
                </div>

                {/* Amount Customizer */}
                <div className="space-y-2">
                  <label htmlFor={amountInputId} className="text-xs font-black text-slate-900 dark:text-slate-200 uppercase tracking-wider">
                    Nominal Tagihan
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-black text-slate-900 dark:text-slate-200">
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
                        className="neo-input w-full rounded-xl bg-background py-2.5 pl-10 pr-3 font-mono text-sm font-black text-slate-950 dark:text-slate-100"
                      />
                    </div>
                    <div className="rounded-xl border-2 border-slate-950 bg-emerald-400 px-3 py-2 text-center shadow-[3px_3px_0px_0px_#000]">
                      <span className="text-[10px] text-slate-950 font-black font-mono block uppercase">BIAYA ADMIN</span>
                      <span className="font-mono text-xs font-black text-slate-950">+{uniqueCode}</span>
                    </div>
                  </div>
                </div>

                {/* Dynamic QR Display Box */}
                <div className="relative grid place-items-center rounded-2xl border-3 border-dashed border-slate-950 dark:border-emerald-400 bg-emerald-400/10 p-6 overflow-hidden neo-scanline">
                  <QrCode
                    className={`size-36 transition-all duration-500 ${
                      simulatedPaid ? "text-emerald-500 scale-90 opacity-15 blur-[2px]" : "text-emerald-500 dark:text-emerald-400 hover:scale-105"
                    }`}
                  />

                  {simulatedPaid && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-emerald-400 text-slate-950 p-4 text-center border-3 border-slate-950 animate-in fade-in zoom-in duration-300">
                      <div className="grid size-14 place-items-center rounded-full bg-slate-950 text-emerald-400 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000]">
                        <Check className="size-8 stroke-[4]" />
                      </div>
                      <p className="mt-2 font-display font-black text-slate-950 text-xl uppercase">Pembayaran Verifikasi Sukses!</p>
                      <p className="text-xs text-slate-950 font-mono font-bold mt-1">Webhook Sent: 200 OK (0.8s)</p>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-slate-950 p-4 border-3 border-slate-950 text-white shadow-[4px_4px_0px_0px_#000] space-y-1 neo-scanline">
                  <div className="flex justify-between items-baseline text-xs">
                    <span className="text-slate-300 uppercase font-black">Total Yang Harus Transfer</span>
                    <span className="font-mono text-emerald-400 font-black">Pas Sesuai Nominal</span>
                  </div>
                  <p className="font-display text-3xl font-black text-emerald-400 tracking-tight">
                    Rp {totalNominal.toLocaleString("id-ID")}
                  </p>
                  <p className="text-[11px] text-slate-400 font-bold">
                    Dioperasikan via Forwarder App {selectedProvider}
                  </p>
                </div>

                {/* Bank Selector for Demo */}
                <div className="space-y-2">
                  <span className="text-[11px] font-black text-slate-900 dark:text-slate-200 uppercase tracking-wider block">
                    Pilih Simulasi Notifikasi E-Wallet / Bank:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {["BCA Mobile", "DANA", "GoPay", "OVO", "ShopeePay"].map((prov) => (
                      <button
                        key={prov}
                        onClick={() => setSelectedProvider(prov)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-black transition-all border-2 border-slate-950 ${
                          selectedProvider === prov
                            ? "bg-amber-400 text-slate-950 shadow-[2px_2px_0px_0px_#000]"
                            : "bg-background text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800"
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
                      className="w-full neo-btn-emerald py-6 text-sm"
                    >
                      <Zap className="size-4 mr-2 fill-current" /> Trigger Simulasi Mutasi Masuk ({selectedProvider})
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setSimulatedPaid(false)}
                      className="w-full neo-btn bg-slate-900 text-white hover:bg-slate-800 py-6 text-sm"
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
      <section className="relative z-10 border-y-4 border-slate-950 dark:border-emerald-500 bg-amber-400 dark:bg-slate-900 py-10">
        <div className="mx-auto max-w-6xl px-4 grid grid-cols-2 gap-6 md:grid-cols-4 text-center">
          <div>
            <p className="font-display text-3xl font-black text-slate-950 dark:text-emerald-400 md:text-4xl">&lt; 2.5 Detik</p>
            <p className="mt-1 text-xs font-black text-slate-900 dark:text-slate-300 uppercase tracking-wider">Kecepatan Verifikasi</p>
          </div>
          <div>
            <p className="font-display text-3xl font-black text-slate-950 dark:text-emerald-400 md:text-4xl">Rp 0 (0%)</p>
            <p className="mt-1 text-xs font-black text-slate-900 dark:text-slate-300 uppercase tracking-wider">Potongan Komisi (MDR)</p>
          </div>
          <div>
            <p className="font-display text-3xl font-black text-slate-950 dark:text-emerald-400 md:text-4xl">100% Direct</p>
            <p className="mt-1 text-xs font-black text-slate-900 dark:text-slate-300 uppercase tracking-wider">Langsung Masuk Rekening</p>
          </div>
          <div>
            <p className="font-display text-3xl font-black text-slate-950 dark:text-emerald-400 md:text-4xl">24 / 7</p>
            <p className="mt-1 text-xs font-black text-slate-900 dark:text-slate-300 uppercase tracking-wider">Otomatisasi Full Nonstop</p>
          </div>
        </div>
      </section>

      {/* Steps Section */}
      <section id="cara-kerja" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <span className="neo-badge bg-emerald-400 text-slate-950 mb-3">Langkah Mudah</span>
            <h2 className="font-display text-3xl font-black md:text-4xl text-slate-950 dark:text-white">Bagaimana Cara Kerjanya?</h2>
            <p className="mt-3 font-medium text-slate-700 dark:text-slate-300">
              4 langkah praktis tanpa perlu izin payment gateway yang rumit atau sewa EDC mahal.
            </p>
          </div>

          <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, index) => (
              <Card
                key={step.title}
                className="neo-card-hover relative overflow-hidden group p-1 bg-card"
              >
                <CardContent className="space-y-4 p-6">
                  <div className="flex items-center justify-between">
                    <span className="grid size-12 place-items-center rounded-xl bg-emerald-400 text-slate-950 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000]">
                      <step.icon className="size-6 stroke-[3]" />
                    </span>
                    <span className="font-display text-4xl font-black text-slate-950 dark:text-emerald-400">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-black text-slate-950 dark:text-white">{step.title}</h3>
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-300 leading-relaxed">{step.body}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Supported Apps Showcase Grid */}
      <section className="relative z-10 border-y-4 border-slate-950 dark:border-emerald-500 bg-cyan-400 dark:bg-slate-900 py-20">
        <div className="mx-auto max-w-6xl px-4 text-center">
          <span className="neo-badge bg-amber-300 text-slate-950 mb-3">Kompatibilitas Luas</span>
          <h2 className="font-display text-3xl font-black text-slate-950 dark:text-white md:text-4xl">Mendukung Bank &amp; E-Wallet Terpopuler</h2>
          <p className="mt-3 text-slate-900 dark:text-slate-300 font-medium max-w-xl mx-auto">
            Forwarder Factqris membaca notifikasi pembayaran dari aplikasi perbankan &amp; e-wallet berikut secara otomatis.
          </p>

          <div className="mt-12 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-4">
            {SUPPORTED_APPS.map((app) => (
              <div
                key={app.name}
                className="neo-card p-4 rounded-xl flex flex-col items-center justify-center gap-2 group bg-white dark:bg-slate-950"
              >
                <div className={`size-12 rounded-xl bg-gradient-to-br ${app.color} grid place-items-center text-white font-black text-xs border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]`}>
                  {app.name.substring(0, 3).toUpperCase()}
                </div>
                <span className="font-black text-sm text-slate-950 dark:text-white">{app.name}</span>
                <span className="text-[10px] text-slate-600 dark:text-slate-400 font-mono font-black uppercase tracking-wider">{app.category}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="fitur" className="relative z-10 py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <span className="neo-badge bg-emerald-400 text-slate-950 mb-3">Keunggulan Utama</span>
            <h2 className="font-display text-3xl font-black text-slate-950 dark:text-white md:text-4xl">Mengapa Memilih Factqris Gateway?</h2>
            <p className="mt-3 text-slate-700 dark:text-slate-300 font-medium">
              Dirancang khusus untuk UMKM, merchant toko online, dan developer yang butuh integrasi QRIS otomatis.
            </p>
          </div>

          <div className="mt-14 grid gap-6 sm:grid-cols-2">
            {FEATURES.map((feature) => (
              <Card
                key={feature.title}
                className="neo-card-hover p-2 group bg-card"
              >
                <CardContent className="flex items-start gap-4 p-5">
                  <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-400 text-slate-950 border-2 border-slate-950 shadow-[3px_3px_0px_0px_#000]">
                    <feature.icon className="size-6 stroke-[3]" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-black text-slate-950 dark:text-white">{feature.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed">{feature.body}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Comparison Matrix Table */}
      <section id="perbandingan" className="relative z-10 border-t-4 border-slate-950 dark:border-emerald-500 bg-card py-24">
        <div className="mx-auto max-w-6xl px-4">
          <div className="text-center max-w-2xl mx-auto">
            <span className="neo-badge bg-amber-300 text-slate-950 mb-3">Perbandingan Hemat</span>
            <h2 className="font-display text-3xl font-black text-slate-950 dark:text-white md:text-4xl">Factqris vs Payment Gateway Konvensional</h2>
            <p className="mt-3 text-slate-700 dark:text-slate-300 font-medium">
              Hemat jutaan rupiah per bulan dari potongan komisi transaksi.
            </p>
          </div>

          <div className="mt-12 overflow-x-auto">
            <table className="w-full text-left border-collapse border-4 border-slate-950 dark:border-emerald-400 shadow-[8px_8px_0px_0px_#000000] dark:shadow-[8px_8px_0px_0px_#10b981] min-w-[600px] bg-background">
              <thead>
                <tr className="bg-amber-400 text-slate-950 border-b-4 border-slate-950 text-xs font-mono font-black uppercase tracking-wider">
                  <th className="py-4 px-6 border-r-3 border-slate-950">Fitur Layanan</th>
                  <th className="py-4 px-6 bg-emerald-400 text-slate-950 font-black border-r-3 border-slate-950">
                    ⚡ Factqris Gateway
                  </th>
                  <th className="py-4 px-6">Payment Gateway Biasa</th>
                </tr>
              </thead>
              <tbody className="divide-y-3 divide-slate-950 dark:divide-slate-800 text-sm font-extrabold">
                {COMPARISON.map((row) => (
                  <tr key={row.feature} className="hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                    <td className="py-4 px-6 font-black text-slate-950 dark:text-white border-r-3 border-slate-950 dark:border-slate-800">{row.feature}</td>
                    <td className="py-4 px-6 font-black text-emerald-950 bg-emerald-400/30 border-r-3 border-slate-950 dark:border-slate-800">
                      {row.factqris}
                    </td>
                    <td className="py-4 px-6 text-slate-700 dark:text-slate-300 font-semibold">{row.traditional}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* API Code Section */}
      <section id="api" className="relative z-10 border-t-4 border-slate-950 dark:border-emerald-500 py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 lg:grid-cols-2 lg:items-center">
          <div>
            <span className="neo-badge bg-cyan-400 text-slate-950 mb-3">Developer Ready</span>
            <h2 className="font-display text-3xl font-black text-slate-950 dark:text-white md:text-4xl">Integrasi API Cepat dalam 1 Endpoint</h2>
            <p className="mt-4 text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
              Dapatkan license key merchant dan integrasikan pembuatan QRIS dinamis dari sistem backend Anda. Signature HMAC SHA-256 menjamin keamanan payload callback dari manipulasi pihak ketiga.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button asChild size="lg" className="neo-btn-emerald text-base">
                <Link to="/auth">Dapatkan API Key Gratis <ArrowRight className="size-4 ml-2 stroke-[3]" /></Link>
              </Button>
              <Button asChild size="lg" className="neo-btn bg-amber-400 text-slate-950 text-base">
                <Link to="/android">Unduh Forwarder APK</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Code Editor */}
          <div className="overflow-hidden rounded-2xl border-4 border-slate-950 shadow-[8px_8px_0px_0px_#000000] dark:shadow-[8px_8px_0px_0px_#10b981] bg-slate-950">
            <div className="flex items-center justify-between border-b-3 border-slate-900 bg-slate-900 px-4 py-3">
              <div className="flex items-center gap-2">
                <Code2 className="size-5 text-emerald-400" />
                <span className="font-mono text-xs text-white font-black">API Integration Snippet</span>
              </div>
              <div className="flex items-center gap-1.5">
                {(["curl", "javascript", "python", "php"] as const).map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCodeTab(tab)}
                    className={`rounded-md px-2.5 py-1 text-xs font-mono uppercase font-black transition-colors border-2 border-slate-950 ${
                      codeTab === tab ? "bg-emerald-400 text-slate-950 shadow-[2px_2px_0px_0px_#000]" : "text-slate-300 hover:text-white"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                <button
                  onClick={handleCopyCode}
                  className="ml-2 flex items-center gap-1 rounded-md bg-amber-400 border-2 border-slate-950 px-2.5 py-1 text-xs font-mono font-black text-slate-950 hover:bg-amber-300 shadow-[2px_2px_0px_0px_#000]"
                >
                  {copied ? <Check className="size-3 text-slate-950 stroke-[3]" /> : <Copy className="size-3 stroke-[3]" />}
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto p-5 font-mono text-xs font-bold leading-relaxed text-emerald-400">
              <code>{CODE_EXAMPLES[codeTab]}</code>
            </pre>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t-4 border-slate-950 dark:border-emerald-500 py-12 bg-slate-950 text-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 text-sm font-bold text-slate-300 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 font-display font-black text-white">
            <span className="grid size-8 place-items-center rounded-lg bg-emerald-400 text-slate-950 border-2 border-white shadow-[2px_2px_0px_0px_#fff]">
              <QrCode className="size-5 stroke-[3]" />
            </span>
            Factqris Gateway
          </div>
          <p className="text-xs">© {new Date().getFullYear()} Factqris Gateway. Full Neo-Brutalism Edition.</p>
          <div className="flex items-center gap-6 text-xs font-black">
            <Link to="/auth" className="transition-colors hover:text-emerald-400">Dashboard Merchant</Link>
            <Link to="/android" className="transition-colors hover:text-emerald-400">Aplikasi APK Android</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}

