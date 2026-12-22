import { useState, type FormEvent } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff } from "lucide-react";
import { sessionSnapshot, api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, ROLE_LABELS, canAccessPath, homeFor } from "@/lib/rules/roles";

/** The browser demo shows one-click demo accounts. A real server build hides them unless VITE_SHOW_DEMO_ACCOUNTS=true. */
const SHOW_DEMO_ACCOUNTS = import.meta.env.VITE_API_MODE !== "http" || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === "true";

export const Route = createFileRoute("/admin_/login")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { redirect?: string | undefined } => ({
    redirect: typeof s["redirect"] === "string" && s["redirect"].startsWith("/admin") ? s["redirect"] : undefined,
  }),
  beforeLoad: () => {
    const s = sessionSnapshot();
    if (s) throw redirect({ to: homeFor(s.roles, s.access) as "/admin" });
  },
  head: () => ({
    meta: [
      { title: "Sign in · Smart Water & Technologies" },
      { name: "description", content: "Sign in to the Smart Water & Technologies CRM, Inventory, POS and CMS." },
      { property: "og:title", content: "Sign in · Smart Water & Technologies" },
      { property: "og:description", content: "Sign in to the Smart Water & Technologies CRM, Inventory, POS and CMS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const roles = await login(email, password, remember);
      const access = sessionSnapshot()?.access;
      const target = search.redirect && canAccessPath(roles, new URL(search.redirect, window.location.origin).pathname, access) ? search.redirect : homeFor(roles, access);
      navigate({ to: target as "/admin", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function onForgot() {
    setError(null);
    if (!email) {
      setError("Enter your email first, then click Forgot password.");
      return;
    }
    await api.auth.requestPasswordReset({ email });
    setNotice(`If ${email} has an account, a reset link is on its way.`);
  }

  return (
    <div className="lg" style={{ minHeight: "100vh" }}>
      <section className="lg-l">
        <div className="logo">
          <div className="logo-mark brand"><img src="/brand/logo-icon.png" alt="" width={44} height={44} /></div>
          <div>
            <b>Smart Water & Technologies</b>
            <span style={{ color: "var(--brand-red-light)" }}>Today's Technology For Tomorrow's Environment</span>
          </div>
        </div>
        <div className="stack" style={{ gap: 22 }}>
          <div className="eyebrow" style={{ color: "var(--primary-foreground)" }}>Customer &amp; sales management</div>
          <h1>Every inquiry. Every follow-up. One place.</h1>
          <p>From the first water-quality question to plant handover and the next membrane replacement, your whole team works from the same record.</p>
          <div className="row" style={{ gap: 12 }}>
            <span className="chipw">Leads</span>
            <span className="chipw">Quotations</span>
            <span className="chipw">Projects</span>
            <span className="chipw">Service &amp; AMC</span>
          </div>
        </div>
        <div style={{ fontWeight: 500 }}>Dhaka office · Chattogram office</div>
      </section>
      <section className="lg-r">
        <form className="lgf" onSubmit={onSubmit} noValidate>
          <div>
            <div className="eyebrow">Welcome back</div>
            <h2 style={{ marginTop: 4 }}>Sign in</h2>
            <p className="muted" style={{ marginTop: 6 }}>Use your company email. Your access depends on your role and branch.</p>
          </div>
          {error && <div className="lg-err" role="alert">{error}</div>}
          {notice && <div className="lg-ok" role="status">{notice}</div>}
          <div className="fld">
            <label htmlFor="em">Email</label>
            <input className="in" id="em" type="email" autoComplete="email" placeholder="name@smartwater.example" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div className="fld">
            <label htmlFor="pw">Password</label>
            <div style={{ position: "relative" }}>
              <input className="in" id="pw" type={showPw ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required style={{ paddingRight: 44 }} />
              <button
                type="button"
                aria-label={showPw ? "Hide password" : "Show password"}
                aria-pressed={showPw}
                onClick={() => setShowPw((v) => !v)}
                style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", background: "none", border: 0, cursor: "pointer", padding: 6, color: "var(--muted-foreground)", display: "grid", placeItems: "center" }}
              >
                {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <label className="tg">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed in
            </label>
            <button type="button" className="lnk" onClick={onForgot} style={{ background: "none", border: 0, cursor: "pointer", font: "inherit" }}>
              Forgot password?
            </button>
          </div>
          <button className="btn pri" type="submit" disabled={busy} style={{ minHeight: 50, fontSize: 15 }}>
            {busy ? "Signing in…" : "Sign in to CRM"}
          </button>
          {SHOW_DEMO_ACCOUNTS && <div className="card" style={{ boxShadow: "none", background: "var(--background)", padding: "14px 16px" }}>
            <div className="muted" style={{ fontSize: 12.5, marginBottom: 8 }}>Roles in this system</div>
            <div className="row" style={{ gap: 8 }}>
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.role}
                  type="button"
                  className={`b b-navy chip-demo${email === a.email ? " on" : ""}`}
                  onClick={() => {
                    setEmail(a.email);
                    setPassword(DEMO_PASSWORD);
                    setError(null);
                  }}
                >
                  {ROLE_LABELS[a.role]}
                </button>
              ))}
            </div>
          </div>}
          {SHOW_DEMO_ACCOUNTS && <p className="lg-hint">Demo mode. Use a role chip, password {DEMO_PASSWORD}</p>}
        </form>
      </section>
    </div>
  );
}
