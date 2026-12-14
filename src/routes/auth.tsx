import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { FalyzxBrand, FalyzxIcon } from "@/components/FalyzxLogo";
import "@/styles/auth-split.css";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Masuk Merchant — FALYZX GATEWAY" },
      {
        name: "description",
        content:
          "Masuk atau daftar akun merchant FALYZX GATEWAY untuk mengelola QRIS dinamis, integrasi webhook, dan license key.",
      },
      { property: "og:title", content: "Masuk Merchant — FALYZX GATEWAY" },
      {
        property: "og:description",
        content: "Masuk akun merchant, reset password, kelola invoice QRIS dan license key.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const sweepRef = useRef<HTMLDivElement>(null);
  const animatingRef = useRef(false);

  const [active, setActive] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [loading, setLoading] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [storeName, setStoreName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirm, setRegConfirm] = useState("");

  const [loginError, setLoginError] = useState<string | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard" });
    });
  }, [navigate]);

  function formatAuthError(error: unknown): string {
    if (error instanceof Error) {
      const msg = error.message;
      if (msg.includes("provider is not enabled") || msg.includes("Unsupported provider")) {
        return "Metode login ini belum diaktifkan. Masuk memakai email dan password kamu.";
      }
      if (msg.includes("Failed to fetch") || msg.includes("fetch failed")) {
        return "Gagal terhubung ke server autentikasi. Periksa koneksi internet kamu, lalu coba lagi.";
      }
      if (msg.includes("Invalid login credentials")) {
        return "Email atau password salah, atau akun belum terdaftar. Periksa lagi, ketik password secara manual (jangan pakai isian otomatis lama), atau pilih lupa password untuk membuat password baru.";
      }
      if (msg.includes("Email not confirmed")) {
        return "Email belum dikonfirmasi, jadi akun belum bisa masuk. Buka link konfirmasi di inbox atau folder Spam email kamu, lalu masuk lagi.";
      }
      if (msg.includes("User already registered")) {
        return "Email ini sudah terdaftar, jadi tidak perlu daftar lagi. Silakan masuk, atau pilih lupa password bila passwordnya lupa.";
      }
      if (/rate limit|too many/i.test(msg)) {
        return "Terlalu banyak percobaan dalam waktu singkat. Tunggu sekitar satu menit, lalu coba lagi.";
      }
      return "Terjadi kesalahan saat menghubungi server. Coba lagi sebentar lagi; bila berulang, periksa koneksi internet kamu.";
    }
    return "Terjadi kesalahan saat menghubungi server.";
  }

  function sweep(next: boolean) {
    if (animatingRef.current || active === next) return;
    animatingRef.current = true;
    setLoginError(null);
    setRegError(null);
    setResetError(null);
    const el = sweepRef.current;
    if (el) {
      el.classList.remove("is-active");
      void el.offsetWidth;
      el.classList.add("is-active");
    }
    setForgot(false);
    setActive(next);
    window.setTimeout(() => {
      animatingRef.current = false;
    }, 900);
  }

  async function handleReset(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setResetError(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      toast.success("Link reset password sudah dikirim ke email kamu.");
      setForgot(false);
    } catch (error) {
      const msg = formatAuthError(error);
      setResetError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setLoginError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      void navigate({ to: "/dashboard" });
    } catch (error) {
      const msg = formatAuthError(error);
      setLoginError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(event: React.FormEvent) {
    event.preventDefault();
    setRegError(null);
    if (regPassword.length < 8) {
      const msg = "Password pendaftaran minimal 8 karakter untuk keamanan akun.";
      setRegError(msg);
      toast.error(msg);
      return;
    }
    if (regPassword !== regConfirm) {
      const msg = "Konfirmasi password belum sama.";
      setRegError(msg);
      toast.error(msg);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signUp({
        email: regEmail,
        password: regPassword,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
          data: { display_name: storeName || regEmail.split("@")[0] },
        },
      });
      if (error) throw error;
      toast.success("Akun dibuat. Silakan masuk.");
      setEmail(regEmail);
      sweep(false);
    } catch (error) {
      const msg = formatAuthError(error);
      setRegError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-split">

      <div className={`auth-container${active ? " active" : ""}`}>

        <section className="form-panel form-panel--login" aria-label="Masuk">
          {forgot ? (
            <form className="auth-form" onSubmit={handleReset} noValidate>
              <header className="form-header">
                <h1 className="form-title">Reset password</h1>
                <p className="form-sub">Kami kirim link untuk membuat password baru.</p>
              </header>

              <div className="field field--stagger" style={{ "--i": 0 } as React.CSSProperties}>
                <label className="field-label" htmlFor="reset-email">
                  Email akun
                </label>
                <div className="field-wrap">
                  <input
                    id="reset-email"
                    type="email"
                    required
                    className="field-input"
                    placeholder="kamu@toko.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
              </div>

              {resetError && (
                <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {resetError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary field--stagger"
                style={{ "--i": 1 } as React.CSSProperties}
                disabled={loading} aria-busy={loading}
              >
                <span className="btn-text">{loading ? "Mengirim…" : "Kirim link reset"}</span>
              </button>

              <button
                type="button"
                className="form-link field--stagger"
                style={{ "--i": 2 } as React.CSSProperties}
                onClick={() => setForgot(false)}
              >
                Kembali ke login
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleLogin} noValidate>
              <header className="form-header">
                <h1 className="form-title">Masuk</h1>
                <p className="form-sub">Kelola QRIS dinamis dan invoice kamu.</p>
              </header>

              <div className="field field--stagger" style={{ "--i": 0 } as React.CSSProperties}>
                <label className="field-label" htmlFor="loginEmail">
                  Email
                </label>
                <div className="field-wrap">
                  <svg className="field-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M4 6h16v12H4V6zm0 0l8 7 8-7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <input
                    id="loginEmail"
                    type="email"
                    required
                    autoComplete="email"
                    className="field-input"
                    placeholder="kamu@toko.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
              </div>

              <div className="field field--stagger" style={{ "--i": 1 } as React.CSSProperties}>
                <label className="field-label" htmlFor="loginPassword">
                  Password
                </label>
                <div className="field-wrap">
                  <svg className="field-icon" viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                  <input
                    id="loginPassword"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="current-password"
                    className="field-input"
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
              </div>

              <div className="form-row field--stagger" style={{ "--i": 2 } as React.CSSProperties}>
                <Link to="/" className="form-link">
                  ← Beranda
                </Link>
                <button type="button" className="form-link" onClick={() => setForgot(true)}>
                  Lupa password?
                </button>
              </div>

              {loginError && (
                <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary field--stagger"
                style={{ "--i": 3 } as React.CSSProperties}
                disabled={loading} aria-busy={loading}
              >
                <span className="btn-text">{loading ? "Memproses…" : "Masuk"}</span>
              </button>
            </form>
          )}
        </section>

        <section className="form-panel form-panel--register" aria-label="Daftar">
          <form className="auth-form" onSubmit={handleRegister} noValidate>
            <header className="form-header">
              <h1 className="form-title">Daftar</h1>
              <p className="form-sub">Buat akun dengan email toko kamu.</p>
            </header>

            <div className="field field--stagger" style={{ "--i": 0 } as React.CSSProperties}>
              <label className="field-label" htmlFor="storeName">
                Nama toko
              </label>
              <div className="field-wrap">
                <input
                  id="storeName"
                  className="field-input"
                  placeholder="Toko Sembako Jaya"
                  value={storeName}
                  onChange={(event) => setStoreName(event.target.value)}
                />
              </div>
            </div>

            <div className="field field--stagger" style={{ "--i": 1 } as React.CSSProperties}>
              <label className="field-label" htmlFor="registerEmail">
                Email
              </label>
              <div className="field-wrap">
                <input
                  id="registerEmail"
                  type="email"
                  required
                  autoComplete="email"
                  className="field-input"
                  placeholder="kamu@toko.com"
                  value={regEmail}
                  onChange={(event) => setRegEmail(event.target.value)}
                />
              </div>
            </div>

            <div className="field field--stagger" style={{ "--i": 2 } as React.CSSProperties}>
              <label className="field-label" htmlFor="registerPassword">
                Password
              </label>
              <div className="field-wrap">
                <input
                  id="registerPassword"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="field-input"
                  placeholder="Minimal 8 karakter"
                  value={regPassword}
                  onChange={(event) => setRegPassword(event.target.value)}
                />
              </div>
            </div>

            <div className="field field--stagger" style={{ "--i": 3 } as React.CSSProperties}>
              <label className="field-label" htmlFor="registerConfirm">
                Ulangi password
              </label>
              <div className="field-wrap">
                <input
                  id="registerConfirm"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="field-input"
                  placeholder="••••••••"
                  value={regConfirm}
                  onChange={(event) => setRegConfirm(event.target.value)}
                />
              </div>
            </div>

            {regError && (
              <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
                {regError}
              </div>
            )}

            <button
              type="submit"
              className="btn btn--primary field--stagger"
              style={{ "--i": 4 } as React.CSSProperties}
              disabled={loading}
            >
              <span className="btn-text">{loading ? "Memproses…" : "Daftar sekarang"}</span>
            </button>
          </form>
        </section>

        <aside className="overlay-panel" aria-label="Ganti panel">

          <div className="overlay-content overlay-content--signup">
            <div className="mb-4 flex justify-center">
              <FalyzxIcon size={52} />
            </div>
            <h2 className="overlay-title">Baru di FALYZX GATEWAY?</h2>
            <p className="overlay-sub">Buat akun, lalu hubungkan QRIS toko kamu.</p>
            <button type="button" className="btn btn--outline" onClick={() => sweep(true)}>
              Daftar sekarang
            </button>
          </div>

          <div className="overlay-content overlay-content--signin">
            <div className="mb-4 flex justify-center">
              <FalyzxIcon size={52} />
            </div>
            <h2 className="overlay-title">Sudah punya akun?</h2>
            <p className="overlay-sub">Masuk dan lanjutkan kelola transaksi kamu.</p>
            <button type="button" className="btn btn--outline" onClick={() => sweep(false)}>
              Masuk
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}
