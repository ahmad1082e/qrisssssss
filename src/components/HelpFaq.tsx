import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";

/*
 * FAQ pusat bantuan. Isinya sesuai perilaku produk saat ini: QRIS statis
 * toko, aplikasi forwarder Android dengan pemilihan aplikasi manual,
 * verifikasi dari notifikasi, API key, webhook, dan reset password.
 * Pencarian artikel berjalan di sisi klien.
 */

type Article = {
  title: string;
  keywords: string;
  body: string[];
  link?: { label: string; to: string };
};

const ARTICLES: Article[] = [
  {
    title: "Cara mulai: urutan menyiapkan toko",
    keywords: "mulai awal onboarding panduan daftar setup",
    body: [
      "1. Simpan QRIS statis toko kamu di menu Pembayaran QRIS.",
      "2. Pasang aplikasi forwarder di HP Android toko, masuk dengan akun yang sama, dan izinkan akses notifikasi.",
      "3. Di aplikasi forwarder, pilih sendiri aplikasi pembayaran yang mau dipantau.",
      "4. Buat satu tagihan percobaan nominal kecil dan bayar untuk memastikan statusnya berubah jadi Berhasil.",
      "Checklist langkah ini ada di Dashboard dan statusnya mengikuti data asli toko kamu.",
    ],
    link: { label: "Buka panduan awal di Dashboard", to: "/dashboard" },
  },
  {
    title: "QRIS apa yang harus saya simpan?",
    keywords: "qris statis payload simpan merchant",
    body: [
      "Simpan payload QRIS statis dari penyedia QRIS kamu (teks panjang yang diawali 000201). Falyzx mengubahnya menjadi tagihan dinamis dengan nominal terkunci dan kode unik.",
      "Jangan memakai QRIS dinamis dari transaksi lain, dan jangan memakai QRIS milik toko lain. Nama merchant yang terbaca akan tampil setelah tersimpan, periksa namanya sudah benar.",
    ],
    link: { label: "Ke Pembayaran QRIS", to: "/dashboard/qris" },
  },
  {
    title: "Kenapa pembayaran belum berstatus Berhasil?",
    keywords: "pembayaran belum masuk menunggu verifikasi notifikasi lunas berhasil",
    body: [
      "Status Berhasil hanya diberikan setelah notifikasi pembayaran di HP forwarder cocok dengan tagihan (nominal dan kode unik). Falyzx tidak menandai lunas hanya dari teks notifikasi.",
      "Periksa: HP forwarder menyala dan terhubung internet, aplikasi pembayaran yang menerima dana sudah dipilih di aplikasi forwarder, izin notifikasi aktif, dan nominal yang dibayar persis sama dengan tagihan.",
      "Bila dana sudah masuk tapi status masih Menunggu pembayaran, buka menu Rekonsiliasi (mode Lanjutan) untuk mencocokkan notifikasi secara manual, atau buat tiket bantuan dengan referensi tagihannya.",
    ],
    link: { label: "Lihat transaksi", to: "/dashboard/transactions" },
  },
  {
    title: "Aplikasi apa saja yang dipantau di HP forwarder?",
    keywords: "aplikasi dipantau monitoring manual pilih whatsapp dana bank",
    body: [
      "Tidak ada aplikasi yang dipilih otomatis. Di aplikasi forwarder, buka menu aplikasi dan pilih sendiri aplikasi pembayaran yang notifikasinya mau dipantau, misalnya aplikasi bank atau dompet digital penerima dana toko kamu.",
      "Aplikasi yang tidak dipilih tidak diproses. Kamu bisa menambah atau menghapus pilihan kapan saja; perubahan berlaku setelah tersimpan di aplikasi.",
    ],
    link: { label: "Lihat perangkat", to: "/dashboard/devices" },
  },
  {
    title: "Perangkat Android tampil offline, harus apa?",
    keywords: "perangkat offline hp forwarder tidak terhubung heartbeat",
    body: [
      "Pastikan HP menyala, terhubung internet, dan aplikasi forwarder tidak dibatasi baterai oleh sistem Android. Buka aplikasinya sekali untuk memastikan statusnya terhubung.",
      "Periksa izin akses notifikasi masih aktif dan akun yang masuk di aplikasi adalah akun toko yang sama.",
      "Status terakhir aktif di halaman Perangkat Android menunjukkan kapan HP terakhir mengirim aktivitas. Bila tetap offline setelah langkah di atas, buat tiket bantuan dan sebutkan nama perangkatnya.",
    ],
    link: { label: "Lihat perangkat", to: "/dashboard/devices" },
  },
  {
    title: "Arti status transaksi",
    keywords: "status berhasil menunggu gagal kedaluwarsa dibatalkan arti",
    body: [
      "Berhasil: pembayaran terverifikasi cocok dengan tagihan.",
      "Menunggu pembayaran: tagihan dibuat dan belum ada pembayaran terverifikasi yang cocok.",
      "Gagal: pembayaran dinyatakan gagal. Kedaluwarsa: masa berlaku tagihan habis sebelum dibayar. Dibatalkan: tagihan dibatalkan sebelum dibayar.",
    ],
    link: { label: "Lihat transaksi", to: "/dashboard/transactions" },
  },
  {
    title: "API key dan webhook untuk integrasi",
    keywords: "api key webhook integrasi developer secret sandbox playground",
    body: [
      "API key dibuat di menu Integrasi API (mode Lanjutan). Kunci asli hanya tampil sekali saat dibuat, simpan di tempat aman dan jangan dibagikan.",
      "Webhook mengirim pemberitahuan ke server kamu setiap status tagihan berubah, ditandatangani dengan secret webhook. Uji dulu memakai Sandbox dan Playground di halaman yang sama sebelum memakai kunci live.",
      "Dokumentasi lengkap dengan contoh ada di halaman Dokumentasi API.",
    ],
    link: { label: "Ke Integrasi API", to: "/dashboard/integrations" },
  },
  {
    title: "Lupa password atau tidak bisa masuk",
    keywords: "lupa password reset masuk login akun email",
    body: [
      "Di halaman masuk, pilih lupa password dan minta link reset ke email akun kamu. Buka email paling baru, klik link-nya di browser, lalu buat password baru minimal 8 karakter.",
      "Link reset hanya bisa dipakai sekali. Bila email tidak ditemukan, periksa folder Spam. Setelah password diganti, ketik password baru secara manual dan jangan memakai isian otomatis lama dari browser.",
    ],
  },
  {
    title: "Mode Sederhana dan Lanjutan itu apa?",
    keywords: "mode sederhana lanjutan menu teknis developer tampilan",
    body: [
      "Mode Sederhana hanya menampilkan menu harian: Dashboard, Transaksi, Pembayaran QRIS, Perangkat Android, Laporan, Bantuan, dan Pengaturan.",
      "Mode Lanjutan menampilkan semua menu, termasuk grup Developer (Integrasi API, Rekonsiliasi, Bot Telegram, Joy Intelligence AI). Ganti mode lewat tombol Sederhana/Lanjutan di menu; pilihanmu tersimpan di browser ini. Tidak ada fitur yang hilang di mode Sederhana, menunya saja yang disembunyikan.",
    ],
  },
];

export function HelpFaq() {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const articles = useMemo(
    () =>
      ARTICLES.filter(
        (article) =>
          needle.length === 0 ||
          article.title.toLowerCase().includes(needle) ||
          article.keywords.includes(needle) ||
          article.body.some((paragraph) => paragraph.toLowerCase().includes(needle)),
      ),
    [needle],
  );

  return (
    <section aria-label="Panduan dan pertanyaan umum" className="space-y-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari panduan, misalnya: perangkat offline, webhook, lupa password…"
          aria-label="Cari panduan bantuan"
          className="h-10 pl-9"
        />
      </div>

      {articles.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          Tidak ada panduan yang cocok dengan “{query.trim()}”. Coba kata lain, atau buat tiket
          bantuan di bawah.
        </p>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
          {articles.map((article) => (
            <details key={article.title} className="group">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium hover:bg-muted/60">
                {article.title}
              </summary>
              <div className="space-y-2 px-4 pb-4">
                {article.body.map((paragraph) => (
                  <p key={paragraph} className="text-sm leading-relaxed text-muted-foreground">
                    {paragraph}
                  </p>
                ))}
                {article.link ? (
                  <Link
                    to={article.link.to}
                    className="inline-block text-sm font-semibold text-primary-strong hover:underline"
                  >
                    {article.link.label}
                  </Link>
                ) : null}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
