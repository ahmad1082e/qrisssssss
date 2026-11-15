import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/auth/callback")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Menyelesaikan login — FALYZX GATEWAY" },
      { name: "description", content: "Memverifikasi sesi login untuk dashboard merchant FALYZX GATEWAY." },
      { property: "og:title", content: "Menyelesaikan login — FALYZX GATEWAY" },
      { property: "og:description", content: "Memverifikasi sesi login FALYZX GATEWAY." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthCallbackPage,
});

function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    let done = false;
    const finish = (session: unknown) => {
      if (done) return;
      done = true;
      if (session) void navigate({ to: "/dashboard" });
      else {
        toast.error("Verifikasi login gagal. Silakan coba masuk kembali.");
        void navigate({ to: "/auth" });
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) finish(session);
    });

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) finish(data.session);
      else setTimeout(() => finish(null), 3000);
    });

    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  return (
    <main className="grid min-h-screen place-items-center px-4">
      <p className="text-sm text-muted-foreground">Menyelesaikan login…</p>
    </main>
  );
}
