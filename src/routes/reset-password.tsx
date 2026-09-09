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
      { title: "Buat Password Baru — Factqris Gateway" },
      {
        name: "description",
        content: "Buat password baru untuk akun merchant Factqris Gateway setelah membuka link reset dari email.",
      },
      { property: "og:title", content: "Buat Password Baru — Factqris Gateway" },
      { property: "og:description", content: "Atur ulang password akun merchant Factqris Gateway." },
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
      <Card className="w-full max-w-md neo-card border-3 border-slate-950 dark:border-emerald-500 shadow-[6px_6px_0px_0px_#000000] dark:shadow-[6px_6px_0px_0px_#10b981] bg-card">
        <CardHeader className="border-b-3 border-slate-950 dark:border-slate-800 pb-4">
          <CardTitle className="flex items-center gap-2.5 font-display text-xl font-black text-slate-950 dark:text-white">
            <span className="grid size-9 place-items-center rounded-xl bg-amber-400 text-slate-950 border-2 border-slate-950 shadow-[2px_2px_0px_0px_#000]">
              <KeyRound className="size-5 stroke-[2.5]" />
            </span>
            Password baru
          </CardTitle>
          <CardDescription className="font-bold text-slate-600 dark:text-slate-400 mt-1">
            {ready
              ? "Masukkan password baru untuk akun kamu."
              : "Buka halaman ini dari link reset di email kamu."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">Password baru</Label>
              <Input
                id="new-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Minimal 6 karakter"
                className="neo-input font-bold"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password" className="font-black text-xs uppercase text-slate-950 dark:text-slate-200">Ulangi password</Label>
              <Input
                id="confirm-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                placeholder="••••••••"
                className="neo-input font-bold"
              />
            </div>
            <Button type="submit" className="neo-btn-emerald w-full h-11 text-sm" disabled={loading || !ready}>
              {loading ? "Menyimpan…" : "Simpan password baru"}
            </Button>
          </form>
          <Button variant="outline" className="neo-btn w-full h-10 text-xs" asChild>
            <Link to="/auth">← Kembali ke login</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
