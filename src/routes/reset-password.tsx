import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Buat Password Baru — FALYZX GATEWAY" },
      {
        name: "description",
        content: "Buat password baru untuk akun merchant FALYZX GATEWAY setelah membuka link reset dari email.",
      },
      { property: "og:title", content: "Buat Password Baru — FALYZX GATEWAY" },
      { property: "og:description", content: "Atur ulang password akun merchant FALYZX GATEWAY." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Hanya sesi recovery dari link email yang boleh ganti password;
    // sesi login biasa tidak cukup.
    // Klien Supabase membersihkan hash URL saat memproses link recovery,
    // jadi tandai dulu di sessionStorage sebelum sesi dibaca; tanpa ini
    // halaman bisa salah membaca link yang sah sebagai tidak terbaca.
    const hash = window.location.hash;
    const search = window.location.search;
    if (hash.includes("type=recovery") || search.includes("type=recovery")) {
      try {
        window.sessionStorage.setItem("falyzx-password-recovery", "1");
      } catch {
        // sessionStorage tidak tersedia; event PASSWORD_RECOVERY tetap jalan.
      }
    }
    const hasRecoveryFlag = () => {
      try {
        return window.sessionStorage.getItem("falyzx-password-recovery") === "1";
      } catch {
        return hash.includes("type=recovery") || search.includes("type=recovery");
      }
    };
    if (hash.includes("error=") || search.includes("error=")) {
      setError("Link reset sudah kedaluwarsa atau sudah pernah dipakai. Minta link baru dari halaman login, lalu buka email yang paling baru.");
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || hasRecoveryFlag())) {
        setReady(true);
        setChecking(false);
      }
    });
    // Sesi dari hash URL diproses async oleh klien; beri waktu sebentar
    // sebelum menyimpulkan link tidak terbaca.
    let cancelled = false;
    void (async () => {
      for (let attempt = 0; attempt < 10 && !cancelled; attempt++) {
        const { data } = await supabase.auth.getSession();
        if (data.session && hasRecoveryFlag()) {
          setReady(true);
          break;
        }
        if (!hasRecoveryFlag()) break;
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password minimal 8 karakter.");
      return;
    }
    if (password !== confirm) {
      setError("Konfirmasi password belum sama.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      try {
        window.sessionStorage.removeItem("falyzx-password-recovery");
      } catch {
        // Abaikan; flag hanya untuk halaman ini.
      }
      toast.success("Password berhasil diganti.");
      void navigate({ to: "/dashboard" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gagal mengganti password.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-12 font-sans antialiased">
      <Card className="w-full max-w-md rounded-lg border border-border bg-card">
        <CardHeader className="border-b border-border/60 pb-5">
          <CardTitle className="text-xl font-bold text-foreground">Password baru</CardTitle>
          <CardDescription className="mt-1 text-sm text-muted-foreground">
            {checking
              ? "Memeriksa link reset kamu…"
              : ready
                ? "Masukkan password baru untuk akun kamu."
                : "Link reset tidak terbaca. Buka halaman ini dari link di email kamu, atau minta link baru dari halaman login."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password" className="text-xs font-medium text-foreground">Password baru</Label>
              <Input
                id="new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimal 8 karakter"
                className="h-10 rounded-md"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password" className="text-xs font-medium text-foreground">Ulangi password</Label>
              <Input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="••••••••"
                className="h-10 rounded-md"
              />
            </div>
            {error ? (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {error}
              </p>
            ) : null}
            <Button type="submit" aria-busy={loading} className="w-full h-10 rounded-md bg-primary hover:bg-primary/90 text-primary-foreground font-medium text-sm transition-colors" disabled={loading || !ready}>
              {loading ? "Menyimpan…" : "Simpan password baru"}
            </Button>
          </form>
          <Button variant="outline" className="w-full h-10 rounded-md border border-border text-xs font-medium" asChild>
            <Link to="/auth">← Kembali ke login</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
