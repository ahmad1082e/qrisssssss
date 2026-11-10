import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  KeyRound,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  TriangleAlert,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: "Dokumentasi API · QRIS Joy Gateway" },
      {
        name: "description",
        content:
          "Dokumentasi API QRIS Joy Gateway: cek saldo, buat invoice QRIS instan, dan pantau status pembayaran lewat endpoint JSON sederhana.",
      },
    ],
  }),
  component: DocsPage,
});

function CopyButton({ text, label = "Salin" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  function handleCopy() {
    void navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Disalin ke clipboard!");
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={handleCopy}
      type="button"
      className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-mono text-slate-300 transition hover:bg-white/20 hover:text-white"
      title={label}
    >
      {copied ? <Check className="size-3.5 text-emerald-400 stroke-[3]" /> : <Copy className="size-3.5" />}
      <span>{copied ? "Tersalin" : label}</span>
    </button>
  );
}

export default function DocsPage() {
  const [origin, setOrigin] = useState("https://app.cloudnet.web.id");
  const [activeTab1, setActiveTab1] = useState<"curl" | "js" | "php" | "python">("curl");
  const [activeTab2, setActiveTab2] = useState<"curl" | "js" | "php" | "python">("curl");
  const [activeTab3, setActiveTab3] = useState<"curl" | "js" | "php" | "python">("curl");
  const [activeTab4, setActiveTab4] = useState<"curl" | "js" | "php" | "python">("curl");

  // Dynamic host detection on client mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin(window.location.origin);
    }
  }, []);

  const endpointBalanceUrl = `${origin}/api/public/invoices?action=balance&apikey=YOUR_API_KEY`;
  const endpointCreateUrl = `${origin}/api/public/invoices?apikey=YOUR_API_KEY&amount=50000`;
  const endpointStatusUrl = `${origin}/api/public/invoices?apikey=YOUR_API_KEY&invoice_id=YOUR_INVOICE_ID`;
  const endpointCancelUrl = `${origin}/api/public/invoices?action=cancel&apikey=YOUR_API_KEY&invoice_id=YOUR_INVOICE_ID`;

  // Code snippets generator
  const snippets = {
    balance: {
      curl: `curl -X GET '${endpointBalanceUrl}'`,
      js: `// JavaScript (Fetch / Axios)
const res = await fetch('${endpointBalanceUrl}');
const data = await res.json();
console.log('Saldo:', data.balance);`,
      php: `<?php
// PHP cURL / file_get_contents
$url = '${endpointBalanceUrl}';
$response = file_get_contents($url);
$data = json_decode($response, true);
echo "Saldo: Rp " . number_format($data['balance'], 0, ',', '.');`,
      python: `# Python Requests
import requests

url = '${endpointBalanceUrl}'
res = requests.get(url)
data = res.json()
print(f"Saldo: Rp {data['balance']:,}")`,
    },
    create: {
      curl: `curl -X GET '${endpointCreateUrl}'`,
      js: `// JavaScript (Fetch)
const res = await fetch('${endpointCreateUrl}');
const invoice = await res.json();

if (invoice.success) {
  console.log('Invoice ID:', invoice.invoice_id);
  console.log('Total Bayar:', invoice.total);
  // Tampilkan QRIS gambar ke pelanggan:
  console.log('QR Image URL:', invoice.qris_image);
  // Atau redirect pelanggan ke halaman bayar:
  // window.location.href = invoice.pay_url;
}`,
      php: `<?php
// PHP Buat Invoice Deposit QRIS
$url = '${endpointCreateUrl}';
$response = file_get_contents($url);
$invoice = json_decode($response, true);

if ($invoice['success']) {
    echo "ID: " . $invoice['invoice_id'] . "\\n";
    echo "Total: Rp " . number_format($invoice['total'], 0, ',', '.') . "\\n";
    // Tampilkan QR Image
    echo '<img src="' . $invoice['qris_image'] . '" alt="QRIS"/>';
}`,
      python: `# Python Buat Invoice QRIS
import requests

url = '${endpointCreateUrl}'
res = requests.get(url)
invoice = res.json()

if invoice.get("success"):
    print("Invoice ID:", invoice["invoice_id"])
    print("Total:", invoice["total"])
    print("Link QR:", invoice["qris_image"])`,
    },
    status: {
      curl: `curl -X GET '${endpointStatusUrl}'`,
      js: `// Polling status invoice setiap 5 detik
async function checkStatus(invoiceId, apiKey) {
  const url = \`${origin}/api/public/invoices?apikey=\${apiKey}&invoice_id=\${invoiceId}\`;
  const res = await fetch(url);
  const data = await res.json();
  
  if (data.status === 'paid') {
    console.log('[LUNAS] Pembayaran Berhasil!');
    return true;
  }
  return false;
}`,
      php: `<?php
// PHP Cek Status Pembayaran
$url = '${endpointStatusUrl}';
$res = file_get_contents($url);
$data = json_decode($res, true);

if ($data['status'] === 'paid') {
    echo "Pembayaran Berhasil! Masuk ke akun Anda.";
} else {
    echo "Status: " . $data['status']; // pending, expired, failed
}`,
      python: `# Python Cek Status
import requests

url = '${endpointStatusUrl}'
data = requests.get(url).json()

if data.get("status") == "paid":
    print("[LUNAS] Pembayaran Berhasil!")
else:
    print("Status:", data.get("status"))`,
    },
    cancel: {
      curl: `curl -X GET '${endpointCancelUrl}'`,
      js: `// JavaScript (Fetch)
const url = '${endpointCancelUrl}';
const res = await fetch(url);
const data = await res.json();

if (data.success) {
  console.log('Invoice berhasil dibatalkan:', data.invoice_id);
}`,
      php: `<?php
// PHP Batalkan Invoice
$url = '${endpointCancelUrl}';
$res = file_get_contents($url);
$data = json_decode($res, true);

if ($data['success']) {
    echo "Invoice " . $data['invoice_id'] . " berhasil dibatalkan!";
}`,
      python: `# Python Batalkan Invoice
import requests

url = '${endpointCancelUrl}'
res = requests.get(url)
data = res.json()

if data.get("success"):
    print("Invoice dibatalkan:", data["invoice_id"])`,
    },
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      {/* ── HEADER ── */}
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="flex items-center gap-3">
            <Link to="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
              <div className="relative grid size-8 place-items-center rounded-xl overflow-hidden shadow-sm shadow-emerald-500/20">
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-500 to-teal-600" />
                <QrCode className="relative size-4 text-white stroke-[2.5]" />
              </div>
              <span className="text-lg font-bold text-foreground">
                QRIS Joy<span className="text-emerald-600 dark:text-emerald-400"> Gateway</span>
              </span>
            </Link>

            <div className="hidden sm:flex items-center gap-2 ml-4 pl-4 border-l border-border">
              <Button asChild size="sm" variant="ghost" className="text-xs font-medium">
                <Link to="/auth">Masuk</Link>
              </Button>
              <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium rounded-lg shadow-sm">
                <Link to="/auth">Daftar Akun</Link>
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT ── */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-5 py-12">
        {/* Title & Introduction */}
        <div className="flex items-start sm:items-center gap-3.5">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 shrink-0">
            <BookOpen className="size-6 stroke-[2]" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Dokumentasi API
              </h1>
              <span className="inline-flex items-center rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                v1.0 REST
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Integrasikan pembayaran Factqris Gateway / Cloud Pay ke website atau bot Anda.
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm sm:text-base leading-relaxed text-muted-foreground">
          Factqris Gateway menyediakan REST API sederhana berbasis <strong className="text-foreground">HTTP GET &amp; POST</strong> dengan autentikasi API key. Semua endpoint merespon dalam format{" "}
          <span className="font-mono text-xs sm:text-sm rounded bg-muted px-1.5 py-0.5 border border-border text-foreground font-semibold">
            application/json
          </span>{" "}
          — cocok untuk diintegrasikan ke website, bot WhatsApp/Telegram, atau aplikasi apa pun. Buat invoice, tampilkan QRIS kepada pelanggan Anda, dan saldo otomatis masuk ke akun Anda setelah pembayaran lunas.
        </p>

        {/* ── API KEY SECTION ── */}
        <section className="mt-8 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5 sm:p-6 backdrop-blur-sm">
          <h2 className="flex items-center gap-2 font-semibold text-foreground text-base">
            <KeyRound className="size-5 text-emerald-600 dark:text-emerald-400" />
            API Key Anda
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <Link to="/auth" className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
              Masuk
            </Link>{" "}
            atau{" "}
            <Link to="/auth" className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400">
              daftar
            </Link>{" "}
            untuk melihat API key pribadi Anda di halaman{" "}
            <Link to="/dashboard/integrations" className="font-semibold text-foreground underline decoration-emerald-500/40 underline-offset-4 hover:decoration-emerald-500">
              Dashboard &rarr; Integrasi &amp; API
            </Link>
            . Setiap akun mendapatkan API key yang berbeda dan dibuat otomatis satu kali.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold px-4 shadow-sm">
              <Link to="/dashboard/integrations">
                Lihat API Key Saya <ArrowRight className="size-3.5 ml-1.5" />
              </Link>
            </Button>
            <span className="text-xs text-muted-foreground">
              Format key: <code className="font-mono text-[11px] text-foreground font-semibold">csk_live_...</code>
            </span>
          </div>
        </section>

        {/* ── AUTENTIKASI ── */}
        <section className="mt-10">
          <h2 className="text-lg font-bold text-foreground">Autentikasi</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Gunakan header{" "}
            <code className="font-mono text-xs text-foreground font-semibold">Authorization: Bearer &lt;API_KEY&gt;</code>{" "}
            atau{" "}
            <code className="font-mono text-xs text-foreground font-semibold">X-License-Key</code>{" "}
            (<strong className="text-emerald-600 dark:text-emerald-400">Direkomendasikan</strong> agar API key tidak tercatat pada URL access log/proxy). Untuk kompatibilitas bot/script sederhana, parameter query{" "}
            <code className="font-mono text-xs rounded bg-muted px-1.5 py-0.5 border border-border text-foreground font-semibold">
              apikey
            </code>{" "}
            tetap didukung melalui HTTPS. API key bersifat rahasia — jangan pernah menaruhnya di kode frontend publik (HTML/JavaScript browser).
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 font-mono text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-muted-foreground font-sans text-xs uppercase tracking-wider font-semibold">Base URL:</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400 truncate">{origin}</span>
            </div>
            <CopyButton text={origin} label="Salin URL" />
          </div>
        </section>

        {/* ── ENDPOINT LIST ── */}
        <section className="mt-10 space-y-8">
          <div className="flex items-center justify-between border-b border-border pb-3">
            <h2 className="text-xl font-bold text-foreground">Daftar Endpoint API</h2>
            <span className="text-xs text-muted-foreground font-mono">4 REST Endpoints</span>
          </div>

          {/* ─ 1. CEK SALDO ─ */}
          <article className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <Wallet className="size-5" />
                </span>
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    1. Cek Saldo
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      GET
                    </span>
                    <code className="font-mono text-xs font-semibold text-foreground">
                      /api/public/invoices?action=balance
                    </code>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Mengembalikan saldo terkini akun Factqris / Cloud Pay Anda dalam format JSON. Gunakan untuk memantau saldo secara real-time dari sistem Anda sendiri.
            </p>

            {/* Request block with multi-lang tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-0.5">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab1(tab)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab1 === tab
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-xl border border-border bg-slate-950">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.balance[activeTab1]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{snippets.balance[activeTab1]}</code>
                </pre>
              </div>
            </div>

            {/* Response block */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Response (HTTP 200 OK)
                </span>
                <CopyButton text={`{ "balance": 150000 }`} />
              </div>
              <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "balance": 150000
}`}
              </pre>
            </div>
          </article>

          {/* ─ 2. MEMBUAT DEPOSIT / INVOICE ─ */}
          <article className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <QrCode className="size-5" />
                </span>
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    2. Membuat Deposit (Invoice QRIS)
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      GET
                    </span>
                    <span className="rounded bg-blue-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400 border border-blue-500/30">
                      POST
                    </span>
                    <code className="font-mono text-xs font-semibold text-foreground">
                      /api/public/invoices
                    </code>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Membuat invoice deposit QRIS baru. Parameter <code className="font-mono text-xs font-semibold text-foreground">amount</code> adalah nominal deposit (bilangan bulat Rupiah, Rp 1.000 – Rp 2.000.000). Setelah pelanggan Anda membayar QRIS, saldo otomatis masuk ke akun Anda.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-0.5">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab2(tab)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab2 === tab
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-xl border border-border bg-slate-950">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.create[activeTab2]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{snippets.create[activeTab2]}</code>
                </pre>
              </div>
            </div>

            {/* Response block */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Response (HTTP 200 / 201)
                </span>
                <CopyButton text={`{
  "success": true,
  "invoice_id": "INV64c8d9e",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "qris_image": "${origin}/pay/INV64c8d9e",
  "pay_url": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T20:35:00+07:00"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "success": true,
  "invoice_id": "INV64c8d9e",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "qris_image": "${origin}/pay/INV64c8d9e",
  "pay_url": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T20:35:00+07:00"
}`}
              </pre>
            </div>
          </article>

          {/* ─ 3. CEK STATUS DEPOSIT ─ */}
          <article className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <SearchCheck className="size-5" />
                </span>
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    3. Cek Status Deposit
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      GET
                    </span>
                    <code className="font-mono text-xs font-semibold text-foreground">
                      /api/public/invoices?invoice_id=...
                    </code>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Mengecek status pembayaran sebuah invoice. Parameter <code className="font-mono text-xs font-semibold text-foreground">invoice_id</code> diambil dari response saat membuat deposit. Nilai status: <span className="font-mono font-semibold text-amber-500">pending</span>, <span className="font-mono font-semibold text-emerald-500">paid</span>, <span className="font-mono font-semibold text-slate-400">expired</span>, atau <span className="font-mono font-semibold text-rose-500">failed</span>. Disarankan polling setiap 5–10 detik hingga status berubah.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-0.5">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab3(tab)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab3 === tab
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-xl border border-border bg-slate-950">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.status[activeTab3]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{snippets.status[activeTab3]}</code>
                </pre>
              </div>
            </div>

            {/* Response block */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Response (Status: Paid)
                </span>
                <CopyButton text={`{
  "invoice_id": "INV64c8d9e",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "status": "paid",
  "paid_via": "BCA QRIS",
  "qris_image": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T20:35:00+07:00",
  "created_at": "2026-09-24T20:30:00+07:00"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "invoice_id": "INV64c8d9e",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "status": "paid",
  "paid_via": "BCA QRIS",
  "qris_image": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T20:35:00+07:00",
  "created_at": "2026-09-24T20:30:00+07:00"
}`}
              </pre>
            </div>
          </article>

          {/* ─ 4. BATALKAN DEPOSIT / INVOICE ─ */}
          <article className="rounded-2xl border border-border bg-card/60 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                  <XCircle className="size-5" />
                </span>
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    4. Batalkan Deposit (Batal QRIS)
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                      GET
                    </span>
                    <code className="font-mono text-xs font-semibold text-foreground">
                      /api/public/invoices?action=cancel&amp;invoice_id=...
                    </code>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Membatalkan invoice deposit QRIS yang belum dibayar (status masih <span className="font-mono font-semibold text-amber-500">pending</span>). Jika pelanggan batal bertransaksi, panggil endpoint ini. Invoice yang berhasil dibatalkan otomatis tidak dapat dibayar lagi dan statusnya berubah menjadi <span className="font-mono font-semibold text-rose-500">cancelled</span>.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-0.5">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab4(tab)}
                      className={`rounded-md px-2 py-0.5 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab4 === tab
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-xl border border-border bg-slate-950">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.cancel[activeTab4]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-emerald-300">
                  <code>{snippets.cancel[activeTab4]}</code>
                </pre>
              </div>
            </div>

            {/* Response block */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Response (HTTP 200 OK)
                </span>
                <CopyButton text={`{
  "success": true,
  "message": "Invoice berhasil dibatalkan.",
  "invoice_id": "INV64c8d9e",
  "status": "cancelled"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "success": true,
  "message": "Invoice berhasil dibatalkan.",
  "invoice_id": "INV64c8d9e",
  "status": "cancelled"
}`}
              </pre>
            </div>
          </article>
        </section>

        {/* ── PARAMETER ENDPOINT TABLE ── */}
        <section className="mt-12">
          <div className="border-b border-border pb-3">
            <h2 className="text-lg font-bold text-foreground">Parameter Endpoint</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Ringkasan parameter query pada seluruh endpoint</p>
          </div>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-border shadow-sm">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-left">
                  <th className="px-4 py-3 font-semibold text-foreground">Endpoint</th>
                  <th className="px-4 py-3 font-semibold text-foreground">Parameter</th>
                  <th className="px-4 py-3 font-semibold text-foreground">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/balance</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">apikey</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">API key akun Anda (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">apikey</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">API key akun Anda (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">amount</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">Nominal deposit dalam Rupiah, bilangan bulat 1.000 – 2.000.000 (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice/status</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">apikey</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">API key akun Anda (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice/status</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">invoice_id</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">ID invoice dari response membuat deposit (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice/cancel</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">apikey</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">API key akun Anda (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice/cancel</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">invoice_id</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">ID invoice yang ingin dibatalkan (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">/api/invoice/cancel</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">action</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">Nilai <code className="font-mono text-foreground font-semibold">cancel</code> atau <code className="font-mono text-foreground font-semibold">batal</code> untuk membatalkan invoice (wajib jika via /api/public/invoices)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* ── FORMAT ERROR ── */}
        <section className="mt-12">
          <h2 className="text-lg font-bold text-foreground">Format Error</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Kesalahan dikembalikan sebagai JSON dengan field <code className="font-mono text-xs text-foreground font-semibold">error</code> beserta kode HTTP yang sesuai (401 API key salah, 403 akun diblokir, 404 invoice tidak ditemukan, 429 terlalu banyak permintaan).
          </p>

          <pre className="mt-3 overflow-x-auto rounded-xl border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "error": "API key tidak valid."
}`}
          </pre>

          {/* HTTP Status codes badge cards */}
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { code: "401", title: "API key salah / tidak valid", color: "text-amber-500 border-amber-500/20 bg-amber-500/5" },
              { code: "403", title: "Akun diblokir / terlarang", color: "text-rose-500 border-rose-500/20 bg-rose-500/5" },
              { code: "404", title: "Invoice tidak ditemukan", color: "text-blue-500 border-blue-500/20 bg-blue-500/5" },
              { code: "429", title: "Terlalu banyak permintaan", color: "text-purple-500 border-purple-500/20 bg-purple-500/5" },
            ].map((err) => (
              <div key={err.code} className={`rounded-xl border p-3 ${err.color}`}>
                <span className="font-mono font-bold text-sm block">{err.code}</span>
                <span className="text-xs text-muted-foreground mt-0.5 block leading-tight">{err.title}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── CATATAN PENTING ── */}
        <section className="mt-12 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 sm:p-6 backdrop-blur-sm">
          <h2 className="flex items-center gap-2 font-bold text-foreground text-base sm:text-lg">
            <TriangleAlert className="size-5 text-amber-500" />
            Catatan Penting
          </h2>

          <ul className="mt-4 space-y-3.5 text-sm leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-3">
              <Clock className="size-5 shrink-0 text-amber-500 mt-0.5" />
              <span>
                Invoice QRIS berlaku <strong className="text-foreground">5 menit</strong> sejak dibuat. Jika tidak dibayar dalam batas waktu, status otomatis berubah menjadi{" "}
                <code className="font-mono text-xs text-foreground bg-muted px-1.5 py-0.5 rounded border border-border">expired</code> — buat invoice baru.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <QrCode className="size-5 shrink-0 text-amber-500 mt-0.5" />
              <span>
                Tampilkan <code className="font-mono text-xs text-foreground bg-muted px-1.5 py-0.5 rounded border border-border">qris_image</code> sebagai gambar QR kepada pelanggan Anda (endpoint publik, tanpa perlu sesi login). Pelanggan tinggal scan dan bayar seperti QRIS biasa melalui BCA, GoPay, DANA, ShopeePay, OVO, atau m-Banking apa pun.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="size-5 shrink-0 text-amber-500 mt-0.5" />
              <span>
                Rate limit: <strong className="text-foreground">60 request/menit</strong> per API key. Simpan API key hanya di server backend Anda, jangan di kode frontend.
              </span>
            </li>
          </ul>
        </section>

        {/* ── WEBHOOK CALLBACK (ENTERPRISE GRADE) ── */}
        <section className="mt-12 rounded-2xl border border-border bg-card/60 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <Radio className="size-5 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-lg font-bold text-foreground">Webhook Callback Real-time (HMAC-SHA256)</h2>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Alih-alih polling <code className="font-mono text-xs">/api/invoice/status</code> secara periodik, server QRIS Gateway akan mengirimkan HTTP POST event seketika ke URL webhook Anda setiap kali transaksi terverifikasi.
          </p>

          <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-2 text-xs">
            <span className="font-bold text-foreground block">HTTP Headers yang Dikirimkan:</span>
            <ul className="list-disc pl-4 space-y-1 text-muted-foreground font-mono">
              <li><strong className="text-foreground">x-signature</strong>: sha256=&lt;hmac_sha256_hex&gt;</li>
              <li><strong className="text-foreground">x-signature-timestamp</strong>: ISO 8601 UTC timestamp</li>
              <li><strong className="text-foreground">x-event</strong>: invoice.paid</li>
              <li><strong className="text-foreground">content-type</strong>: application/json</li>
            </ul>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Contoh Payload Webhook (JSON)
              </span>
              <CopyButton text={`{
  "event": "invoice.paid",
  "invoice_ref": "INVMVCJ5AJEUB21",
  "external_id": "ORDER-9921",
  "amount": 50482,
  "amount_base": 50000,
  "status": "PAID",
  "paid_at": "2026-10-17T15:06:12Z",
  "paid_via": "id.dana",
  "description": "Topup Saldo",
  "customer_name": "Budi Santoso",
  "timestamp": "2026-10-17T15:06:13Z"
}`} />
            </div>
            <pre className="overflow-x-auto rounded-xl border border-border bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-300">
{`{
  "event": "invoice.paid",
  "invoice_ref": "INVMVCJ5AJEUB21",
  "external_id": "ORDER-9921",
  "amount": 50482,
  "amount_base": 50000,
  "status": "PAID",
  "paid_at": "2026-10-17T15:06:12Z",
  "paid_via": "id.dana",
  "description": "Topup Saldo",
  "customer_name": "Budi Santoso",
  "timestamp": "2026-10-17T15:06:13Z"
}`}
            </pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verifikasi Signature (Node.js)
              </span>
              <CopyButton text={`import crypto from "crypto";

function verifyWebhook(payloadRaw, signatureHeader, webhookSecret) {
  const cleanSignature = signatureHeader.replace(/^sha256=/, "");
  const computed = crypto.createHmac("sha256", webhookSecret).update(payloadRaw).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(cleanSignature), Buffer.from(computed));
}`} />
            </div>
            <pre className="overflow-x-auto rounded-xl border border-border bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-300">
{`import crypto from "crypto";

// Pastikan payloadRaw adalah string mentah persis seperti yang diterima dari request body
function verifyWebhook(payloadRaw, signatureHeader, webhookSecret) {
  const cleanSignature = signatureHeader.replace(/^sha256=/, "");
  const computed = crypto.createHmac("sha256", webhookSecret).update(payloadRaw).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(cleanSignature), Buffer.from(computed));
}`}
            </pre>
          </div>

          <div className="pt-2 flex flex-wrap gap-3">
            <Button asChild size="sm" variant="outline" className="border-border hover:border-emerald-500 text-xs">
              <Link to="/dashboard/integrations">
                Atur Webhook URL & Kunci di Dashboard <ExternalLink className="size-3.5 ml-1.5" />
              </Link>
            </Button>
          </div>
        </section>

        {/* ── BOTTOM CTA ── */}
        <section className="mt-12 text-center rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-emerald-500/10 to-transparent p-8 sm:p-10">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Siap Mengintegrasikan Pembayaran?
          </h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-lg mx-auto">
            Daftar gratis hari ini, dapatkan API Key Anda dalam 1 menit, dan mulai terima pembayaran QRIS otomatis langsung ke rekening Anda.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold shadow-md shadow-emerald-600/20">
              <Link to="/auth">
                Daftar Akun Gratis <ArrowRight className="size-4 ml-2" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-xl border-border hover:border-foreground/30">
              <Link to="/dashboard/integrations">
                Buka Dashboard
              </Link>
            </Button>
          </div>
        </section>
      </main>

      {/* ── FOOTER ── */}
      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-4xl px-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>&copy; {new Date().getFullYear()} QRIS Joy Gateway &middot; Cloud Pay Integration</p>
          <div className="flex items-center gap-4">
            <Link to="/docs" className="hover:text-foreground">Docs API</Link>
            <Link to="/auth" className="hover:text-foreground">Masuk</Link>
            <Link to="/" className="hover:text-foreground">Beranda</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
