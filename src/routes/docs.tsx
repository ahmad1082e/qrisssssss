import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  QrCode,
  Radio,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FalyzxBrand } from "@/components/FalyzxLogo";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: "Dokumentasi API · FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Dokumentasi API FALYZX GATEWAY: cek saldo, buat invoice QRIS instan, dan pantau status pembayaran lewat endpoint JSON.",
      },
    ],
  }),
  component: DocsPage,
});

function CopyButton({ text, label = "Salin" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Tersalin.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Gagal menyalin. Salin manual dari teksnya, ya.");
    }
  }

  return (
    <button
      onClick={() => void handleCopy()}
      type="button"
      className="inline-flex items-center gap-2 rounded-md bg-white/10 px-2 py-1 text-xs font-mono text-slate-100 transition hover:bg-white/20 hover:text-white"
      title={label}
    >
      {copied ? <Check className="size-3.5 text-success stroke-[3]" /> : <Copy className="size-3.5" />}
      <span>{copied ? "Tersalin" : label}</span>
    </button>
  );
}

export default function DocsPage() {
  const [origin, setOrigin] = useState("");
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

  const endpointBalanceUrl = `${origin}/api/public/invoices?action=balance`;
  const endpointCreateUrl = `${origin}/api/public/invoices`;
  const endpointStatusUrl = `${origin}/api/public/invoices?invoice_id=YOUR_INVOICE_ID`;
  const endpointCancelUrl = `${origin}/api/public/invoices`;

  // Code snippets generator
  const snippets = {
    balance: {
      curl: `curl -X GET '${endpointBalanceUrl}' \\
  -H 'Authorization: Bearer YOUR_API_KEY'`,
      js: `// JavaScript (Fetch / Axios)
const res = await fetch('${endpointBalanceUrl}', {
  headers: {
    'Authorization': 'Bearer YOUR_API_KEY'
  }
});
const data = await res.json();
console.log('Saldo:', data.balance);`,
      php: `<?php
// PHP cURL
$ch = curl_init('${endpointBalanceUrl}');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer YOUR_API_KEY'
    ]
]);
$response = curl_exec($ch);
curl_close($ch);
$data = json_decode($response, true);
echo "Saldo: Rp " . number_format($data['balance'], 0, ',', '.');`,
      python: `# Python Requests
import requests

url = '${endpointBalanceUrl}'
headers = {'Authorization': 'Bearer YOUR_API_KEY'}
res = requests.get(url, headers=headers)
data = res.json()
print(f"Saldo: Rp {data['balance']:,}")`,
    },
    create: {
      curl: `curl -X POST '${endpointCreateUrl}' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer YOUR_API_KEY' \\
  -d '{"amount": 50000}'`,
      js: `// JavaScript (Fetch)
const res = await fetch('${endpointCreateUrl}', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_API_KEY'
  },
  body: JSON.stringify({ amount: 50000 })
});
const invoice = await res.json();

if (invoice.invoice_ref) {
  console.log('Invoice ID:', invoice.invoice_ref);
  console.log('Total Bayar:', invoice.amount);
  // Redirect pelanggan ke halaman bayar:
  // window.location.href = invoice.pay_url;
}`,
      php: `<?php
// PHP Buat Invoice Deposit QRIS (POST)
$ch = curl_init('${endpointCreateUrl}');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer YOUR_API_KEY'
    ],
    CURLOPT_POSTFIELDS => json_encode(['amount' => 50000])
]);
$response = curl_exec($ch);
curl_close($ch);
$invoice = json_decode($response, true);

if (!empty($invoice['invoice_ref'])) {
    echo "ID: " . $invoice['invoice_ref'] . "\\n";
    echo "Total: Rp " . number_format($invoice['amount'], 0, ',', '.') . "\\n";
    echo "Pay URL: " . $invoice['pay_url'] . "\\n";
}`,
      python: `# Python Buat Invoice QRIS (POST)
import requests

url = '${endpointCreateUrl}'
headers = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_API_KEY'
}
res = requests.post(url, json={'amount': 50000}, headers=headers)
invoice = res.json()

if invoice.get("invoice_ref"):
    print("Invoice ID:", invoice["invoice_ref"])
    print("Total:", invoice["amount"])
    print("Pay URL:", invoice["pay_url"])`,
    },
    status: {
      curl: `curl -X GET '${endpointStatusUrl}' \\
  -H 'Authorization: Bearer YOUR_API_KEY'`,
      js: `// Polling status invoice setiap 5 detik
async function checkStatus(invoiceId, apiKey) {
  const url = \`${origin}/api/public/invoices?invoice_id=\${invoiceId}\`;
  const res = await fetch(url, {
    headers: {
      'Authorization': \`Bearer \${apiKey}\`
    }
  });
  const data = await res.json();
  
  if (data.status === 'paid') {
    console.log('[LUNAS] Pembayaran Berhasil!');
    return true;
  }
  return false;
}`,
      php: `<?php
// PHP Cek Status Pembayaran
$ch = curl_init('${endpointStatusUrl}');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer YOUR_API_KEY'
    ]
]);
$res = curl_exec($ch);
curl_close($ch);
$data = json_decode($res, true);

if ($data['status'] === 'paid') {
    echo "Pembayaran Berhasil! Masuk ke akun kamu.";
} else {
    echo "Status: " . $data['status']; // pending, expired, failed
}`,
      python: `# Python Cek Status
import requests

url = '${endpointStatusUrl}'
headers = {'Authorization': 'Bearer YOUR_API_KEY'}
data = requests.get(url, headers=headers).json()

if data.get("status") == "paid":
    print("[LUNAS] Pembayaran Berhasil!")
else:
    print("Status:", data.get("status"))`,
    },
    cancel: {
      curl: `curl -X POST '${endpointCancelUrl}' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer YOUR_API_KEY' \\
  -d '{"action": "cancel", "invoice_id": "YOUR_INVOICE_ID"}'`,
      js: `// JavaScript (Fetch)
const res = await fetch('${endpointCancelUrl}', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_API_KEY'
  },
  body: JSON.stringify({
    action: 'cancel',
    invoice_id: 'YOUR_INVOICE_ID'
  })
});
const data = await res.json();

if (data.success) {
  console.log('Invoice berhasil dibatalkan:', data.invoice_id);
}`,
      php: `<?php
// PHP Batalkan Invoice (POST)
$ch = curl_init('${endpointCancelUrl}');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Content-Type: application/json',
        'Authorization: Bearer YOUR_API_KEY'
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'action' => 'cancel',
        'invoice_id' => 'YOUR_INVOICE_ID'
    ])
]);
$res = curl_exec($ch);
curl_close($ch);
$data = json_decode($res, true);

if ($data['success']) {
    echo "Invoice " . $data['invoice_id'] . " berhasil dibatalkan!";
}`,
      python: `# Python Batalkan Invoice (POST)
import requests

url = '${endpointCancelUrl}'
headers = {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer YOUR_API_KEY'
}
res = requests.post(url, json={'action': 'cancel', 'invoice_id': 'YOUR_INVOICE_ID'}, headers=headers)
data = res.json()

if data.get("success"):
    print("Invoice dibatalkan:", data["invoice_id"])`,
    },
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground transition-colors duration-200">
      {/* ── HEADER ── */}
      <header className="sticky top-0 z-40 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="flex items-center gap-3">
            <Link to="/" className="inline-flex items-center gap-2 font-semibold tracking-tight">
              <FalyzxBrand iconSize={30} />
            </Link>

            <div className="hidden sm:flex items-center gap-2 ml-4 pl-4 border-l border-border">
              <Button asChild size="sm" variant="ghost" className="text-xs font-medium">
                <Link to="/auth">Masuk</Link>
              </Button>
              <Button asChild size="sm" className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium rounded-md">
                <Link to="/auth">Daftar Akun</Link>
              </Button>
            </div>
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT ── */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
        {/* Title & Introduction */}
        <div>
          <div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Dokumentasi API
              </h1>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Integrasikan pembayaran FALYZX GATEWAY ke website atau bot kamu.
            </p>
          </div>
        </div>

        <p className="mt-5 text-sm sm:text-base leading-relaxed text-muted-foreground">
          FALYZX GATEWAY menyediakan REST API berbasis <strong className="text-foreground">HTTP GET &amp; POST</strong> dengan autentikasi API key. Semua endpoint merespon dalam format{" "}
          <span className="font-mono text-xs sm:text-sm rounded bg-muted px-2 py-1 border border-border text-foreground font-semibold">
            application/json
          </span>{" "}
          — Buat tagihan, tampilkan QRIS ke pelanggan kamu, lalu terima kabar saat tagihan lunas.
        </p>

        {/* ── API KEY SECTION ── */}
        <section className="mt-8 rounded-lg border border-primary/25 bg-primary/5 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 font-semibold text-foreground text-base">
            <KeyRound className="size-5 text-primary-strong" />
            API key kamu
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            <Link to="/auth" className="font-semibold text-primary-strong hover:underline">
              Masuk
            </Link>{" "}
            atau{" "}
            <Link to="/auth" className="font-semibold text-primary-strong hover:underline">
              daftar
            </Link>{" "}
            untuk melihat API key kamu di halaman{" "}
            <Link to="/dashboard/integrations" className="font-semibold text-foreground underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
              Dashboard &rarr; Integrasi &amp; API
            </Link>
            . Setiap akun punya API key sendiri.
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button asChild size="sm" className="bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-semibold px-4 ">
              <Link to="/dashboard/integrations">
                Lihat API key saya <ArrowRight className="size-3.5 ml-2" />
              </Link>
            </Button>
            <span className="text-xs text-muted-foreground">
              Format key: <code className="font-mono text-[11px] text-foreground font-semibold">csk_live_...</code>{" "}
              untuk produksi, <code className="font-mono text-[11px] text-foreground font-semibold">csk_test_...</code>{" "}
              untuk sandbox. Key penuh hanya tampil sekali saat dibuat; sesudahnya
              dashboard hanya menampilkan awalan (prefix) key kamu. Key sandbox
              hanya bisa membuat/membaca/membatalkan tagihan sandbox dan tidak
              bisa mengirim notifikasi pembayaran; key perangkat Android hanya
              untuk notifikasi dan heartbeat. Tagihan sandbox ditentukan server
              dari key, bukan dari teks deskripsi/external_id.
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
            , <code className="font-mono text-xs text-foreground font-semibold">X-Api-Key</code>{" "}
            (<strong className="text-foreground">Wajib via HTTP Header</strong> agar API key tidak tercatat pada URL access log/proxy). API key bersifat rahasia — jangan pernah menaruhnya di kode frontend publik (HTML/JavaScript browser).
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-4 font-mono text-xs sm:text-sm">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-muted-foreground font-sans text-xs uppercase tracking-wider font-semibold">Base URL:</span>
              <span className="font-semibold text-primary-strong truncate">{origin || "Memuat alamat server…"}</span>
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
          <article className="rounded-lg border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    1. Cek Saldo
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-1 font-mono text-[11px] font-bold text-primary-strong border border-primary/30">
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
              Mengembalikan total nominal tagihan kamu yang tercatat lunas
              (jumlah <code className="font-mono text-xs font-semibold text-foreground">amount_final</code> tagihan
              berstatus PAID) dalam format JSON. Ini bukan saldo dompet dan bukan
              dana yang ditahan FALYZX — uang pembayaran masuk ke penyedia QRIS kamu.
              Dengan API key sandbox, yang dihitung hanya tagihan sandbox.
            </p>

            {/* Request block with multi-lang tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-1">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab1(tab)}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab1 === tab
                          ? "bg-background text-foreground "
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-md border border-border bg-navy">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.balance[activeTab1]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-slate-100">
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
                <CopyButton text={`{ "balance": 150000, "environment": "live" }`} />
              </div>
              <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "balance": 150000,
  "environment": "live"
}`}
              </pre>
            </div>
          </article>

          {/* ─ 2. MEMBUAT DEPOSIT / INVOICE ─ */}
          <article className="rounded-lg border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    2. Membuat Deposit (Invoice QRIS)
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-1 font-mono text-[11px] font-bold text-primary-strong border border-primary/30">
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
              Membuat tagihan QRIS baru. Parameter <code className="font-mono text-xs font-semibold text-foreground">amount</code> adalah
              nominal tagihan (bilangan bulat Rupiah, Rp 100 – Rp 500.000.000).
              Field opsional: <code className="font-mono text-xs font-semibold text-foreground">description</code> (maks
              160 karakter), <code className="font-mono text-xs font-semibold text-foreground">customer_name</code> (maks
              80), dan <code className="font-mono text-xs font-semibold text-foreground">external_id</code> (maks 80)
              untuk nomor order dari sistem kamu. Response memakai status HTTP 201.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-1">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab2(tab)}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab2 === tab
                          ? "bg-background text-foreground "
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-md border border-border bg-navy">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.create[activeTab2]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-slate-100">
                  <code>{snippets.create[activeTab2]}</code>
                </pre>
              </div>
            </div>

            {/* Response block */}
            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Response (HTTP 201)
                </span>
                <CopyButton text={`{
  "invoice_ref": "INV64c8d9e",
  "amount": 50482,
  "amount_base": 50000,
  "unique_code": 482,
  "qr_payload": "00020101021226670018ID.CO.QRIS.WWW...",
  "status": "PENDING",
  "environment": "live",
  "expires_at": "2026-09-24T13:35:00.000Z",
  "pay_url": "${origin}/pay/INV64c8d9e"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "invoice_ref": "INV64c8d9e",
  "amount": 50482,
  "amount_base": 50000,
  "unique_code": 482,
  "qr_payload": "00020101021226670018ID.CO.QRIS.WWW...",
  "status": "PENDING",
  "environment": "live",
  "expires_at": "2026-09-24T13:35:00.000Z",
  "pay_url": "${origin}/pay/INV64c8d9e"
}`}
              <p className="mt-2 text-xs text-muted-foreground">
                <code className="font-mono">amount</code> adalah nominal akhir yang harus
                dibayar pelanggan (sudah termasuk kode unik bila aktif). Render{" "}
                <code className="font-mono">qr_payload</code> menjadi gambar QR di sistem
                kamu, atau arahkan pelanggan ke <code className="font-mono">pay_url</code>.
              </p>
              </pre>
            </div>
          </article>

          {/* ─ 3. CEK STATUS DEPOSIT ─ */}
          <article className="rounded-lg border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    3. Cek Status Deposit
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-1 font-mono text-[11px] font-bold text-primary-strong border border-primary/30">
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
              Mengecek status pembayaran sebuah invoice. Parameter <code className="font-mono text-xs font-semibold text-foreground">invoice_id</code> diambil dari response saat membuat deposit. Nilai status: <span className="font-mono font-semibold text-warning">pending</span>, <span className="font-mono font-semibold text-success">paid</span>, <span className="font-mono font-semibold text-muted-foreground">expired</span>, atau <span className="font-mono font-semibold text-destructive">failed</span>. Disarankan polling setiap 5–10 detik hingga status berubah.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-1">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab3(tab)}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab3 === tab
                          ? "bg-background text-foreground "
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-md border border-border bg-navy">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.status[activeTab3]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-slate-100">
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
  "invoice_ref": "INV64c8d9e",
  "external_id": "ORDER-1001",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "status": "paid",
  "paid_at": "2026-09-24T13:32:00.000Z",
  "paid_via": "BCA QRIS",
  "environment": "live",
  "qris_image": "${origin}/pay/INV64c8d9e",
  "pay_url": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T13:35:00.000Z",
  "created_at": "2026-09-24T13:30:00.000Z"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "invoice_id": "INV64c8d9e",
  "invoice_ref": "INV64c8d9e",
  "external_id": "ORDER-1001",
  "amount": 50000,
  "fee": 482,
  "total": 50482,
  "status": "paid",
  "paid_at": "2026-09-24T13:32:00.000Z",
  "paid_via": "BCA QRIS",
  "environment": "live",
  "qris_image": "${origin}/pay/INV64c8d9e",
  "pay_url": "${origin}/pay/INV64c8d9e",
  "expired_at": "2026-09-24T13:35:00.000Z",
  "created_at": "2026-09-24T13:30:00.000Z"
}`}
              <p className="mt-2 text-xs text-muted-foreground">
                Di response ini <code className="font-mono">amount</code> adalah nominal
                dasar, <code className="font-mono">fee</code> kode unik, dan{" "}
                <code className="font-mono">total</code> nominal akhir.{" "}
                <code className="font-mono">qris_image</code> dan{" "}
                <code className="font-mono">pay_url</code> sama-sama alamat halaman bayar,
                bukan berkas gambar. Parameter query{" "}
                <code className="font-mono">invoice_ref</code> juga diterima selain{" "}
                <code className="font-mono">invoice_id</code>.
              </p>
              </pre>
            </div>
          </article>

          {/* ─ 4. BATALKAN DEPOSIT / INVOICE ─ */}
          <article className="rounded-lg border border-border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div>
                  <h3 className="font-bold text-foreground text-base sm:text-lg">
                    4. Batalkan Deposit (Batal QRIS)
                  </h3>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-1 font-mono text-[11px] font-bold text-primary-strong border border-primary/30">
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
              Membatalkan invoice deposit QRIS yang belum dibayar (status masih <span className="font-mono font-semibold text-warning">pending</span>). Jika pelanggan batal bertransaksi, panggil endpoint ini. Invoice yang berhasil dibatalkan otomatis tidak dapat dibayar lagi dan statusnya berubah menjadi <span className="font-mono font-semibold text-destructive">cancelled</span>.
            </p>

            {/* Request tabs */}
            <div className="mt-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Contoh Request
                </span>
                <div className="flex gap-1 rounded-lg border border-border bg-muted/50 p-1">
                  {(["curl", "js", "php", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      onClick={() => setActiveTab4(tab)}
                      className={`rounded-md px-2 py-1 text-[11px] font-mono font-medium uppercase transition-all ${
                        activeTab4 === tab
                          ? "bg-background text-foreground "
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative group overflow-hidden rounded-md border border-border bg-navy">
                <div className="absolute right-3 top-3 z-10">
                  <CopyButton text={snippets.cancel[activeTab4]} />
                </div>
                <pre className="overflow-x-auto p-4 pr-24 font-mono text-xs leading-relaxed text-slate-100">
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
  "invoice_ref": "INV64c8d9e",
  "status": "cancelled"
}`} />
              </div>
              <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "success": true,
  "message": "Invoice berhasil dibatalkan.",
  "invoice_id": "INV64c8d9e",
  "invoice_ref": "INV64c8d9e",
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
            <p className="text-xs text-muted-foreground mt-1">Ringkasan parameter query pada seluruh endpoint</p>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-border">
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
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">Semua Endpoint</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-strong">Authorization</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">Header <code className="font-mono text-foreground font-semibold">Bearer &lt;API_KEY&gt;</code> (wajib)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">POST /api/public/invoices</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-strong">amount</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">Nominal tagihan dalam Rupiah, bilangan bulat Rp 100–Rp 500.000.000 (wajib di body JSON). Opsional: description, customer_name, external_id</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">GET /api/public/invoices</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-strong">invoice_id</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">ID invoice dari response membuat deposit (wajib untuk cek status)</td>
                </tr>
                <tr className="text-muted-foreground hover:bg-muted/30 transition">
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-foreground">POST /api/public/invoices</td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-strong">action</td>
                  <td className="px-4 py-3 text-xs sm:text-sm">Nilai <code className="font-mono text-foreground font-semibold">cancel</code> atau <code className="font-mono text-foreground font-semibold">batal</code> di body JSON bersama <code className="font-mono text-foreground font-semibold">invoice_id</code> untuk membatalkan invoice</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* ── FORMAT ERROR ── */}
        <section className="mt-12">
          <h2 className="text-lg font-bold text-foreground">Format Error</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Kesalahan dikembalikan sebagai JSON dengan field <code className="font-mono text-xs text-foreground font-semibold">error</code> beserta kode HTTP yang sesuai (400 parameter tidak valid, 401 API key salah, 404 invoice tidak ditemukan, 405 metode tidak diizinkan, 429 terlalu banyak permintaan, 500 kesalahan server).
          </p>

          <pre className="mt-3 overflow-x-auto rounded-md border border-border bg-muted/40 p-4 font-mono text-xs leading-relaxed text-foreground">
{`{
  "error": "API key tidak valid."
}`}
          </pre>

          {/* HTTP Status codes badge cards */}
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { code: "401", title: "API key salah / tidak valid", color: "text-warning border-warning/30 bg-warning/5" },
              { code: "400", title: "Parameter tidak valid", color: "text-destructive border-destructive/30 bg-destructive/5" },
              { code: "404", title: "Invoice tidak ditemukan", color: "text-muted-foreground border-border bg-muted/40" },
              { code: "429", title: "Terlalu banyak permintaan", color: "text-warning border-warning/30 bg-warning/5" },
            ].map((err) => (
              <div key={err.code} className={`rounded-md border p-3 ${err.color}`}>
                <span className="nums font-mono font-bold text-sm block">{err.code}</span>
                <span className="text-xs text-muted-foreground mt-1 block leading-tight">{err.title}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ── CATATAN PENTING ── */}
        <section className="mt-12 rounded-lg border border-warning/40 bg-warning/5 p-4 sm:p-6">
          <h2 className="flex items-center gap-2 font-bold text-foreground text-base sm:text-lg">
            <TriangleAlert className="size-5 text-warning" />
            Catatan Penting
          </h2>

          <ul className="mt-4 space-y-4 text-sm leading-relaxed text-muted-foreground">
            <li className="flex items-start gap-3">
              <Clock className="size-5 shrink-0 text-warning mt-1" />
              <span>
                Masa berlaku tagihan mengikuti pengaturan QRIS toko kamu
                (antara 3 sampai 720 menit; lihat <code className="font-mono text-xs">expires_at</code> di
                response). Jika tidak dibayar dalam batas waktu, status otomatis berubah menjadi{" "}
                <code className="font-mono text-xs text-foreground bg-muted px-2 py-1 rounded border border-border">expired</code> — buat invoice baru.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <QrCode className="size-5 shrink-0 text-warning mt-1" />
              <span>
                Arahkan pelanggan ke <code className="font-mono text-xs text-foreground bg-muted px-2 py-1 rounded border border-border">pay_url</code>,
                atau render <code className="font-mono text-xs text-foreground bg-muted px-2 py-1 rounded border border-border">qr_payload</code> menjadi
                gambar QR di sistem kamu sendiri. Pelanggan tinggal scan dan bayar seperti QRIS biasa melalui BCA, GoPay, DANA, ShopeePay, OVO, atau m-Banking apa pun.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="size-5 shrink-0 text-warning mt-1" />
              <span>
                Rate limit: <strong className="text-foreground">60 request/menit</strong> per API key
                live dan <strong className="text-foreground">120 request/menit</strong> per API key
                sandbox, ditambah batas per IP (90/menit untuk POST, 120/menit untuk GET).
                Response menyertakan header <code className="font-mono text-xs">X-RateLimit-Limit</code>,{" "}
                <code className="font-mono text-xs">X-RateLimit-Remaining</code>, dan{" "}
                <code className="font-mono text-xs">X-RateLimit-Reset</code>. Simpan API key hanya di server backend kamu, jangan di kode frontend.
              </span>
            </li>
          </ul>
        </section>

        {/* ── WEBHOOK CALLBACK (ENTERPRISE GRADE) ── */}
        <section className="mt-12 rounded-lg border border-border bg-card p-4 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Radio className="size-5 text-primary-strong" />
            <h2 className="text-lg font-bold text-foreground">Webhook saat tagihan lunas (HMAC-SHA256)</h2>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Alih-alih polling <code className="font-mono text-xs">GET /api/public/invoices?invoice_ref=...</code> secara
            periodik, FALYZX mengirim HTTP POST ke URL webhook kamu saat pembayaran
            terverifikasi lunas (event <code className="font-mono text-xs">invoice.paid</code>;
            perubahan status lain memakai <code className="font-mono text-xs">invoice.updated</code>).
            Pengiriman dicoba sampai 3 kali langsung, lalu masuk antrean kirim ulang
            berkala bila masih gagal (bila antrean webhook aktif di server).
            Balas dengan status HTTP 2xx agar tercatat berhasil. Pembuatan
            tagihan mendukung <code className="font-mono text-xs">Idempotency-Key</code> (atau <code className="font-mono text-xs">x-idempotency-key</code>)
            dengan panjang 8–128 karakter (huruf, angka, titik, underscore, titik dua, dash). Permintaan ulang
            dengan key dan payload yang sama dalam waktu 24 jam akan mengembalikan respons tagihan yang sama
            dengan tambahan field <code className="font-mono text-xs">idempotent_replay: true</code> tanpa membuat tagihan baru,
            tanpa mengirim ulang notifikasi pending, dan tanpa mengurangi kuota paket. Jika key sama dikirim dengan payload
            yang berbeda, API menolak dengan status HTTP 409. Keterbatasan: cache bersifat in-memory per proses server
            (bila server restart, replay bisa membuat tagihan baru), bukan database persisten. Tanpa header ini,
            retry akan membuat tagihan baru seperti biasa.
          </p>

          <div className="rounded-md border border-border bg-muted/30 p-4 space-y-2 text-xs">
            <span className="font-bold text-foreground block">HTTP Headers yang Dikirimkan:</span>
            <ul className="list-disc pl-4 space-y-1 text-muted-foreground font-mono">
              <li><strong className="text-foreground">x-signature</strong>: sha256=&lt;hmac_sha256_hex&gt;</li>
              <li><strong className="text-foreground">x-signature-timestamp</strong>: ISO 8601 UTC timestamp</li>
              <li><strong className="text-foreground">x-event</strong>: invoice.paid atau invoice.updated</li>
              <li><strong className="text-foreground">x-falyzx-signature-v2</strong>: sha256=&lt;hmac atas "timestamp.body"&gt; (disarankan; tolak timestamp lama)</li>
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
            <pre className="overflow-x-auto rounded-md border border-border bg-navy p-4 font-mono text-xs leading-relaxed text-slate-100">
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
            <pre className="overflow-x-auto rounded-md border border-border bg-navy p-4 font-mono text-xs leading-relaxed text-slate-100">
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
            <Button asChild size="sm" variant="outline" className="border-border hover:border-primary text-xs">
              <Link to="/dashboard/integrations">
                Atur webhook di dashboard <ExternalLink className="size-3.5 ml-2" />
              </Link>
            </Button>
          </div>
        </section>

        {/* ── BOTTOM CTA ── */}
        <section className="mt-12 text-center rounded-lg border border-border bg-card p-8">
          <h2 className="text-2xl font-bold tracking-tight text-foreground">
            Mau menghubungkan sistem kamu?
          </h2>
          <p className="mt-2 text-sm text-muted-foreground max-w-lg mx-auto">
            Buat akun, ambil API key kamu di dashboard, lalu buat tagihan pertama dari sistem kamu.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-md font-semibold ">
              <Link to="/auth">
                Daftar akun <ArrowRight className="size-4 ml-2" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-md border-border hover:border-foreground/30">
              <Link to="/dashboard/integrations">
                Buka Dashboard
              </Link>
            </Button>
          </div>
        </section>
      </main>

      {/* ── FOOTER ── */}
      <footer className="border-t border-border py-8 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-4xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>&copy; {new Date().getFullYear()} FALYZX GATEWAY &middot; Cloud Pay Integration</p>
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
