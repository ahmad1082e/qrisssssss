import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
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
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) setReady(true);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      toast.error("Password minimal 8 karakter.");
      return;
    }
    if (password !== confirm) {
      toast.error("Konfirmasi password belum sama.");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success("Password berhasil diganti.");
      void navigate({ to: "/dashboard" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Gagal mengganti password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-12 font-sans antialiased">
      <Card className="w-full max-w-md rounded-2xl border border-border bg-card shadow-sm">
        <CardHeader className="border-b border-border/60 pb-5">
          <CardTitle className="flex items-center gap-2.5 text-xl font-bold text-foreground">
            <span className="grid size-9 place-items-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <KeyRound className="size-4.5" />
            </span>
            Password baru
          </CardTitle>
          <CardDescription className="text-sm text-muted-foreground mt-1">
            {ready
              ? "Masukkan password baru untuk akun kamu."
              : "Buka halaman ini dari link reset di email kamu."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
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
                className="h-10 rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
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
                className="h-10 rounded-xl"
              />
            </div>
            <Button type="submit" className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors shadow-xs" disabled={loading || !ready}>
              {loading ? "Menyimpan…" : "Simpan password baru"}
            </Button>
          </form>
          <Button variant="outline" className="w-full h-10 rounded-xl border border-border text-xs font-medium" asChild>
            <Link to="/auth">← Kembali ke login</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
