import { useId, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";

import { QrisImage } from "@/components/QrisImage";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { FalyzxBrand } from "@/components/FalyzxLogo";

// TODO: isi dengan link WhatsApp/Telegram dukungan, contoh "https://wa.me/62xxxxxxxxxxx".
// Dukungan lewat tiket di dashboard (perlu masuk dulu).

const FEE_NOTE =
  "Tanpa biaya tambahan dari FALYZX. MDR dan jadwal pencairan mengikuti penyedia QRIS kamu.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "FALYZX GATEWAY — QRIS toko kamu, sekarang bisa cek pembayaran sendiri" },
      {
        name: "description",
        content: `FALYZX membuat QR dinamis dari QRIS toko kamu dan memberi tahu sistem kamu saat pembayaran masuk. ${FEE_NOTE}`,
      },
      {
        property: "og:title",
        content: "FALYZX GATEWAY — QRIS toko kamu, sekarang bisa cek pembayaran sendiri",
      },
      {
        property: "og:description",
        content: `QR dinamis per pesanan, pemberitahuan pembayaran masuk, dan webhook ke sistem kamu. ${FEE_NOTE}`,
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

const STEPS = [
  {
    title: "Daftar dan masukkan QRIS toko kamu",
    body: "Buat akun, lalu tempel kode QRIS statis yang sudah kamu punya. Nama toko dan NMID dibaca dari kode itu.",
  },
  {
    title: "Pasang aplikasi FALYZX di HP toko",
    body: "Aplikasi Android FALYZX membaca notifikasi pembayaran masuk di HP kamu. Aplikasi ini tidak meminta username, password, atau PIN bank kamu.",
  },
  {
    title: "Buat tagihan dari dashboard atau API",
    body: "Setiap tagihan mendapat QR dinamis dengan nominal yang sudah terisi, ditambah kode unik supaya pembayaran gampang dicocokkan.",
  },
  {
    title: "Terima pemberitahuan saat dibayar",
    body: "Saat notifikasi pembayaran masuk cocok dengan tagihan, statusnya berubah jadi lunas. Kalau kamu memasang webhook, sistem kamu menerima kiriman data saat itu juga.",
  },
];

const SUPPORTED_APPS = [
  "BCA Mobile",
  "Mandiri Livin",
  "BRImo",
  "BNI Mobile",
  "BSI Mobile",
  "CIMB Octo",
  "SeaBank",
  "DANA",
  "GoPay",
  "OVO",
  "ShopeePay",
  "LinkAja",
];

const FAQS = [
  {
    q: "Apa yang perlu saya siapkan?",
    a: "Kamu perlu QRIS toko yang sudah aktif dan HP Android untuk aplikasi FALYZX. Daftar akun memakai email, lalu masukkan kode QRIS statis toko kamu.",
  },
  {
    q: "Berapa biayanya?",
    a: FEE_NOTE,
  },
  {
    q: "Uang pembeli masuk ke mana?",
    a: "Pembeli membayar ke QRIS toko kamu, sama seperti biasanya. FALYZX tidak menampung uang pembayaran kamu.",
  },
  {
    q: "Apakah aplikasi Android-nya aman?",
    a: "Aplikasi FALYZX tidak meminta username, password, atau PIN bank. Aplikasi ini hanya membaca notifikasi pembayaran masuk lewat izin notifikasi Android.",
  },
  {
    q: "Kalau ada dua pembeli membayar nominal yang sama?",
    a: "Setiap tagihan ditambah kode unik, misalnya Rp50.000 menjadi Rp50.482. Kode itu sudah terisi di QR dinamis, jadi pembayaran yang masuk bisa dicocokkan ke tagihan yang benar.",
  },
  {
    q: "Bagaimana cara menghubungkan ke website atau bot saya?",
    a: "Pakai REST API untuk membuat tagihan dan webhook untuk menerima kabar saat tagihan lunas. Setiap kiriman webhook dilengkapi tanda tangan HMAC-SHA256 supaya sistem kamu bisa memeriksa pengirimnya.",
  },
  {
    q: "Bisa dicoba dulu sebelum dipakai di toko?",
    a: "Bisa. Di dashboard menu Developer & API ada playground sandbox untuk membuat tagihan contoh, menyimulasikan pembayaran sandbox, dan menguji webhook. Di halaman ini juga ada contoh simulator di bagian atas.",
  },
];

const REQUEST_EXAMPLE = `curl -X POST 'https://falyzxgateway.foxcloud.my.id/api/public/invoices' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer API_KEY_KAMU' \\
  -d '{"amount": 50000}'`;

const WEBHOOK_EXAMPLE = `POST /webhook-di-sistem-kamu
x-event: invoice.paid
x-signature: sha256=<tanda tangan HMAC-SHA256>

{
  "event": "invoice.paid",
  "invoice_ref": "INVMVCJ5AJEUB21",
  "external_id": "ORDER-9921",
  "amount": 50482,
  "amount_base": 50000,
  "status": "PAID"
}`;

function LandingPage() {
  const amountInputId = useId();
  const [baseAmount, setBaseAmount] = useState(50000);
  const [uniqueCode] = useState(482);
  const [simulatedPaid, setSimulatedPaid] = useState(false);

  const totalNominal = baseAmount + uniqueCode;
  const sampleQrPayload = `00020101021226670016ID.CO.FACTURE.WWW01189360000000000000000215ID10200219920190303UME51440014ID.LINKAJA.WWW021520261004120000152045812530336054${totalNominal}5802ID5913KEDAI KOPI6007JAKARTA6304`;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-border bg-background">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <FalyzxBrand iconSize={32} />
          </Link>

          <nav className="hidden items-center gap-5 text-sm text-muted-foreground lg:flex">
            <a href="#cara-pasang" className="py-1 transition-colors hover:text-foreground">
              Cara pasang
            </a>
            <a href="#contoh" className="py-1 transition-colors hover:text-foreground">
              Contoh
            </a>
            <a href="#bank-ewallet" className="py-1 transition-colors hover:text-foreground">
              Bank &amp; e-wallet
            </a>
            <a href="#faq" className="py-1 transition-colors hover:text-foreground">
              FAQ
            </a>
            <Link to="/docs" className="py-1 transition-colors hover:text-foreground">
              Dokumentasi
            </Link>
            <Link to="/status" className="py-1 transition-colors hover:text-foreground">
              Status
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="h-9 px-3 text-sm">
              <Link to="/auth">Masuk</Link>
            </Button>
            <Button
              asChild
              size="sm"
              className="h-9 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary/90"
            >
              <Link to="/auth">Daftar</Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Hero + simulator contoh */}
      <section className="border-b border-border">
        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-12 md:py-16 lg:grid-cols-2 lg:items-start">
          <div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
              QRIS toko kamu, sekarang bisa cek pembayaran sendiri.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
              FALYZX membuat QR dinamis dari QRIS yang sudah kamu punya. Nominal terisi sendiri,
              jadi pembeli tinggal memindai. Saat pembayaran masuk, tagihannya ditandai lunas dan
              sistem kamu menerima kabar lewat webhook.
            </p>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-muted-foreground">
              {FEE_NOTE}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button
                asChild
                size="lg"
                className="h-11 rounded-md bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                <Link to="/auth">Daftar akun</Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-11 rounded-md px-5 text-sm font-semibold"
              >
                <a href="#cara-pasang">Lihat cara pasang</a>
              </Button>
            </div>

            <ul className="mt-8 space-y-2 text-sm text-muted-foreground">
              <li>Uang pembeli masuk ke QRIS toko kamu, tidak ditampung FALYZX.</li>
              <li>Aplikasi Android membaca notifikasi pembayaran masuk di HP toko.</li>
              <li>Webhook dilengkapi tanda tangan HMAC-SHA256.</li>
            </ul>
          </div>

          <div id="contoh" className="rounded-lg border border-border bg-card p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold">Simulator tagihan</h2>
              <span className="text-xs text-muted-foreground">Contoh</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Ini contoh tampilan tagihan. QR di bawah bukan QRIS toko sungguhan.
            </p>

            <div className="mt-5">
              <label htmlFor={amountInputId} className="text-sm font-medium">
                Nominal tagihan
              </label>
              <div className="mt-2 flex items-stretch overflow-hidden rounded-md border border-border bg-background focus-within:ring-2 focus-within:ring-ring">
                <span className="flex items-center border-r border-border bg-muted px-3 text-sm text-muted-foreground">
                  Rp
                </span>
                <input
                  id={amountInputId}
                  type="number"
                  step="5000"
                  min="1000"
                  value={baseAmount}
                  onChange={(e) => {
                    setBaseAmount(Number(e.target.value) || 0);
                    setSimulatedPaid(false);
                  }}
                  className="nums min-w-0 flex-1 bg-transparent px-3 py-3 text-sm font-medium leading-none outline-none"
                />
              </div>
              {baseAmount < 1000 ? (
                <p role="alert" className="mt-2 text-sm text-destructive">
                  Nominal contoh minimal Rp1.000. Isi nominalnya dulu, ya.
                </p>
              ) : null}
              <p className="mt-2 text-sm text-muted-foreground">
                Ditambah kode unik <span className="nums">{uniqueCode}</span>, pembeli membayar{" "}
                <span className="nums font-semibold text-foreground">
                  Rp{totalNominal.toLocaleString("id-ID")}
                </span>
                .
              </p>
            </div>

            <div className="mt-5 flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <div className="rounded-md border border-border bg-white p-3">
                <QrisImage payload={sampleQrPayload} size={140} />
              </div>
              <div className="text-sm">
                <p className="text-muted-foreground">Status tagihan contoh ini:</p>
                <p
                  className={
                    simulatedPaid
                      ? "mt-1 font-semibold text-success"
                      : "mt-1 font-semibold text-warning"
                  }
                >
                  {simulatedPaid ? "Berhasil" : "Menunggu pembayaran"}
                </p>
                {!simulatedPaid ? (
                  <Button
                    disabled={baseAmount < 1000}
                    onClick={() => setSimulatedPaid(true)}
                    className="mt-4 h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    Simulasikan pembayaran masuk
                  </Button>
                ) : (
                  <Button
                    onClick={() => setSimulatedPaid(false)}
                    variant="outline"
                    className="mt-4 h-10 rounded-md px-4 text-sm font-semibold"
                  >
                    Ulangi contoh
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cara pasang */}
      <section id="cara-pasang" className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl font-bold tracking-tight">Cara pasang</h2>
          <ol className="mt-6 divide-y divide-border border-y border-border">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-4 py-5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-base font-semibold">{step.title}</h3>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Contoh request dan webhook */}
      <section className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl font-bold tracking-tight">Contoh request dan webhook</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Kalau toko kamu punya website, kasir, atau bot, tagihan bisa dibuat lewat API. Saat
            tagihan lunas, FALYZX mengirim webhook ke alamat yang kamu daftarkan.
          </p>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Membuat tagihan</h3>
              <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-navy p-4 font-mono text-xs leading-relaxed text-slate-100">
                {REQUEST_EXAMPLE}
              </pre>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">Webhook saat tagihan lunas</h3>
              <pre className="mt-2 overflow-x-auto rounded-md border border-border bg-navy p-4 font-mono text-xs leading-relaxed text-slate-100">
                {WEBHOOK_EXAMPLE}
              </pre>
            </div>
          </div>

          <p className="mt-5 text-sm text-muted-foreground">
            Rincian endpoint dan cara memeriksa tanda tangan ada di{" "}
            <Link to="/docs" className="font-medium text-primary-strong underline underline-offset-4">
              dokumentasi API
            </Link>
            .
          </p>
        </div>
      </section>

      {/* Bank & e-wallet */}
      <section id="bank-ewallet" className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl font-bold tracking-tight">Bank dan e-wallet</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Aplikasi FALYZX membaca notifikasi pembayaran masuk dari aplikasi berikut di HP toko
            kamu:
          </p>
          <p className="mt-4 max-w-3xl text-base leading-relaxed">
            {SUPPORTED_APPS.join(", ")}.
          </p>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Pembeli tetap bisa membayar dari aplikasi apa pun yang mendukung QRIS. Daftar di atas
            adalah aplikasi penerima di HP toko kamu.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-b border-border">
        <div className="mx-auto max-w-5xl px-4 py-12">
          <h2 className="text-2xl font-bold tracking-tight">Pertanyaan yang sering ditanya</h2>

          <Accordion type="single" collapsible className="mt-6 w-full border-t border-border">
            {FAQS.map((faq, index) => (
              <AccordionItem key={faq.q} value={`item-${index}`} className="border-border">
                <AccordionTrigger className="py-4 text-left text-sm font-semibold hover:no-underline sm:text-base">
                  {faq.q}
                </AccordionTrigger>
                <AccordionContent className="pb-4 text-sm leading-relaxed text-muted-foreground">
                  {faq.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>

          <div className="mt-8">
            <p className="text-sm text-muted-foreground">
              Masih ada yang belum jelas? Tanya langsung ke kami.
            </p>
            <Button
              asChild
              className="mt-3 h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <Link to="/dashboard/support">Hubungi Dukungan Teknis</Link>
            </Button>
          </div>
        </div>
      </section>

      <footer>
        <div className="mx-auto max-w-5xl px-4 py-10">
          <div className="flex flex-col gap-8 md:flex-row md:justify-between">
            <div className="max-w-sm">
              <Link to="/" className="flex items-center gap-2">
                <FalyzxBrand iconSize={28} />
              </Link>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                QR dinamis dari QRIS toko kamu, dengan pemberitahuan saat pembayaran masuk.{" "}
                {FEE_NOTE}
              </p>
            </div>

            <nav className="grid grid-cols-2 gap-8 text-sm sm:grid-cols-3">
              <div>
                <p className="font-semibold">Produk</p>
                <ul className="mt-3 space-y-2 text-muted-foreground">
                  <li>
                    <a href="#cara-pasang" className="hover:text-foreground">
                      Cara pasang
                    </a>
                  </li>
                  <li>
                    <a href="#contoh" className="hover:text-foreground">
                      Contoh simulator
                    </a>
                  </li>
                  <li>
                    <Link to="/android" className="hover:text-foreground">
                      Aplikasi Android
                    </Link>
                  </li>
                  <li>
                    <Link to="/status" className="hover:text-foreground">
                      Status layanan
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold">Pengembang</p>
                <ul className="mt-3 space-y-2 text-muted-foreground">
                  <li>
                    <Link to="/docs" className="hover:text-foreground">
                      Dokumentasi API
                    </Link>
                  </li>
                  <li>
                    <a href="#faq" className="hover:text-foreground">
                      FAQ
                    </a>
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold">Akun</p>
                <ul className="mt-3 space-y-2 text-muted-foreground">
                  <li>
                    <Link to="/auth" className="hover:text-foreground">
                      Masuk
                    </Link>
                  </li>
                  <li>
                    <Link to="/auth" className="hover:text-foreground">
                      Daftar
                    </Link>
                  </li>
                  <li>
                    <Link to="/dashboard/support" className="hover:text-foreground">
                      Hubungi Dukungan Teknis
                    </Link>
                  </li>
                </ul>
              </div>
            </nav>
          </div>

          <div className="mt-10 border-t border-border pt-5 text-sm text-muted-foreground">
            © {new Date().getFullYear()} FALYZX GATEWAY
          </div>
        </div>
      </footer>
    </main>
  );
}
