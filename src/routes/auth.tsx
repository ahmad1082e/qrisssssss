import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import "@/styles/auth-split.css";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Masuk Merchant — Factqris Gateway" },
      {
        name: "description",
        content:
          "Masuk dengan Google atau email, daftar akun merchant Factqris Gateway, dan atur ulang password untuk mengelola QRIS dinamis serta license key.",
      },
      { property: "og:title", content: "Masuk Merchant — Factqris Gateway" },
      {
        property: "og:description",
        content: "Login Google atau email, reset password, kelola invoice QRIS dan license key.",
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
  const [googleLoading, setGoogleLoading] = useState(false);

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
        return "Login Google belum diaktifkan di Supabase Dashboard. Aktifkan Google Provider di menu Auth -> Providers pada dashboard Supabase Anda.";
      }
      if (msg.includes("Failed to fetch") || msg.includes("fetch failed")) {
        return "Gagal terhubung ke server Supabase. Pastikan URL Supabase di file .env atau Vercel sudah diisi dengan benar dan proyek Supabase Anda aktif.";
      }
      if (msg.includes("Invalid login credentials")) {
        return "Email atau password salah, atau akun belum terdaftar.";
      }
      if (msg.includes("Email not confirmed")) {
        return "Email belum dikonfirmasi. Silakan cek inbox/spam email Anda.";
      }
      if (msg.includes("User already registered")) {
        return "Email ini sudah terdaftar. Silakan masuk.";
      }
      return msg;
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

  async function handleGoogle() {
    setGoogleLoading(true);
    setLoginError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
    } catch (error) {
      setGoogleLoading(false);
      const msg = formatAuthError(error);
      setLoginError(msg);
      toast.error(msg);
    }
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
      <div className="bg-ambient" aria-hidden="true">
        <div className="bg-orb bg-orb--1" />
        <div className="bg-orb bg-orb--2" />
        <div className="bg-orb bg-orb--3" />
        <div className="bg-grain" />
      </div>

      <div className={`auth-container${active ? " active" : ""}`}>
        <div ref={sweepRef} className="light-sweep" aria-hidden="true" />

        <section className="form-panel form-panel--login" aria-label="Masuk">
          {forgot ? (
            <form className="auth-form" onSubmit={handleReset} noValidate>
              <header className="form-header">
                <p className="form-eyebrow">LUPA PASSWORD</p>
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
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">
                  {resetError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary field--stagger"
                style={{ "--i": 1 } as React.CSSProperties}
                disabled={loading}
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
                <p className="form-eyebrow">SELAMAT DATANG</p>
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
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">
                  {loginError}
                </div>
              )}

              <button
                type="submit"
                className="btn btn--primary field--stagger"
                style={{ "--i": 3 } as React.CSSProperties}
                disabled={loading}
              >
                <span className="btn-text">{loading ? "Memproses…" : "Masuk"}</span>
              </button>

              <div className="social-divider field--stagger" style={{ "--i": 4 } as React.CSSProperties}>
                <span>atau lanjut dengan</span>
              </div>

              <div className="social-row field--stagger" style={{ "--i": 5 } as React.CSSProperties}>
                <button
                  type="button"
                  className="btn btn--social"
                  aria-label="Masuk dengan Google"
                  onClick={handleGoogle}
                  disabled={googleLoading}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      d="M12 11v2.4h3.7c-.2 1.6-1.8 4.6-5.1 4.6-3.1 0-5.6-2.5-5.6-5.6S7.5 6.8 10.6 6.8c1.8 0 3 .8 3.7 1.4l2.5-2.4C15.2 4.6 13.1 3.6 10.6 3.6 5.9 3.6 2 7.5 2 12.2s3.9 8.6 8.6 8.6c5 0 8.3-3.5 8.3-8.5 0-.6-.1-1-.1-1.2H12z"
                      fill="currentColor"
                    />
                  </svg>
                </button>
              </div>
            </form>
          )}
        </section>

        <section className="form-panel form-panel--register" aria-label="Daftar">
          <form className="auth-form" onSubmit={handleRegister} noValidate>
            <header className="form-header">
              <p className="form-eyebrow">GABUNG FACTQRIS</p>
              <h1 className="form-title">Daftar</h1>
              <p className="form-sub">Cukup beberapa detik saja.</p>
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
                  minLength={6}
                  autoComplete="new-password"
                  className="field-input"
                  placeholder="Minimal 6 karakter"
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
                  minLength={6}
                  autoComplete="new-password"
                  className="field-input"
                  placeholder="••••••••"
                  value={regConfirm}
                  onChange={(event) => setRegConfirm(event.target.value)}
                />
              </div>
            </div>

            {regError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-400">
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
          <div className="overlay-decor" aria-hidden="true">
            <div className="decor-orb decor-orb--1" />
            <div className="decor-orb decor-orb--2" />
            <div className="decor-orb decor-orb--3" />
            <div className="decor-orbit">
              <span className="decor-dot decor-dot--1" />
              <span className="decor-dot decor-dot--2" />
              <span className="decor-dot decor-dot--3" />
            </div>
            <div className="decor-streak decor-streak--1" />
            <div className="decor-streak decor-streak--2" />
            <div className="decor-grain" />
          </div>

          <div className="overlay-content overlay-content--signup">
            <h2 className="overlay-title">Baru di Factqris Gateway?</h2>
            <p className="overlay-sub">Buat akun dan mulai terima pembayaran QRIS otomatis.</p>
            <button type="button" className="btn btn--outline" onClick={() => sweep(true)}>
              Daftar sekarang
            </button>
          </div>

          <div className="overlay-content overlay-content--signin">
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
