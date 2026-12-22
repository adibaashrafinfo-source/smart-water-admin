import { useState, type FormEvent, type PointerEvent } from "react";
import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Droplets, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { sessionSnapshot, api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, ROLE_LABELS, canAccessPath, homeFor, visibleModules } from "@/lib/rules/roles";

/** The browser demo shows one-click demo accounts. A real server build hides them unless VITE_SHOW_DEMO_ACCOUNTS=true. */
const SHOW_DEMO_ACCOUNTS = import.meta.env.VITE_API_MODE !== "http" || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === "true";

export const Route = createFileRoute("/admin_/login")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { redirect?: string | undefined } => ({
    redirect: typeof s["redirect"] === "string" && s["redirect"].startsWith("/admin") ? s["redirect"] : undefined,
  }),
  beforeLoad: () => {
    const s = sessionSnapshot();
    if (s && visibleModules(s.roles, s.access).length) throw redirect({ to: homeFor(s.roles, s.access) as "/admin" });
  },
  head: () => ({
    meta: [
      { title: "Sign in · Smart Water & Technologies" },
      { name: "description", content: "Sign in to the Smart Water & Technologies CRM, Inventory and POS." },
      { property: "og:title", content: "Sign in · Smart Water & Technologies" },
      { property: "og:description", content: "Sign in to the Smart Water & Technologies CRM, Inventory and POS." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { login, logout } = useAuth();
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
      if (!visibleModules(roles, access).length) {
        await logout();
        setError("This account has no access to the admin panel. Ask an admin to change its role.");
        return;
      }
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
    <div className="swl">
      <div className="swl-bg" aria-hidden="true">
        <i className="swl-orb o1" /><i className="swl-orb o2" /><i className="swl-orb o3" />
        <div className="swl-grid" />
        {Array.from({ length: 12 }, (_, i) => <span key={i} className="swl-bubble" style={{ ["--i" as string]: i }} />)}
      </div>

      <main className="swl-wrap">
        <section className="swl-hero">
          <div className="swl-brand">
            <span className="swl-mark"><img src="/brand/logo-icon.png" alt="" width={44} height={44} /></span>
            <span>
              <b>Smart Water &amp; Technologies</b>
              <small>Today's Technology For Tomorrow's Environment</small>
            </span>
          </div>
          <h1>Every drop of work, <em>in one place.</em></h1>
          <p>Leads, quotations, projects, stock and accounts. Your whole team works from the same record.</p>
          <ul className="swl-pills">
            {["CRM", "Inventory & POS", "Procurement", "Accounts"].map((t) => <li key={t}>{t}</li>)}
          </ul>
          <div className="swl-office"><Droplets size={16} aria-hidden /> Dhaka office · Chattogram office</div>
        </section>

        <div className="swl-stage" onPointerMove={onTilt} onPointerLeave={onTiltEnd}>
          <form className="swl-glass" onSubmit={onSubmit} noValidate>
            <span className="swl-shine" aria-hidden="true" />
            <header>
              <span className="swl-eyebrow">Welcome back</span>
              <h2>Sign in</h2>
              <p>Use your company email. Your access depends on your role and branch.</p>
            </header>
            {error && <div className="swl-msg err" role="alert">{error}</div>}
            {notice && <div className="swl-msg ok" role="status">{notice}</div>}
            <div className="swl-field">
              <label htmlFor="em">Email</label>
              <div className="swl-input">
                <Mail size={18} aria-hidden />
                <input id="em" type="email" autoComplete="email" placeholder="name@smartwater.example" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
            </div>
            <div className="swl-field">
              <label htmlFor="pw">Password</label>
              <div className="swl-input">
                <Lock size={18} aria-hidden />
                <input id="pw" type={showPw ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw} onClick={() => setShowPw((v) => !v)}>
                  {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
            <div className="swl-row">
              <label><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Keep me signed in</label>
              <button type="button" className="swl-link" onClick={onForgot}>Forgot password?</button>
            </div>
            <button className="swl-submit" type="submit" disabled={busy}>
              {busy ? <><span className="swl-spin" aria-hidden="true" /> Signing in…</> : <>Sign in <ArrowRight size={18} aria-hidden /></>}
            </button>
            {SHOW_DEMO_ACCOUNTS && (
              <div className="swl-demo">
                <p>Demo mode. Pick a role, password {DEMO_PASSWORD}</p>
                <div>
                  {DEMO_ACCOUNTS.map((a) => (
                    <button key={a.role} type="button" className={email === a.email ? "on" : ""} onClick={() => { setEmail(a.email); setPassword(DEMO_PASSWORD); setError(null); }}>
                      {ROLE_LABELS[a.role]}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}

/** The glass card leans towards the pointer and a light spot follows it. Mouse only; touch and reduced motion stay still. */
function onTilt(e: PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  const s = e.currentTarget.style;
  s.setProperty("--mx", `${x * 100}%`);
  s.setProperty("--my", `${y * 100}%`);
  s.setProperty("--rx", `${(0.5 - y) * 5}deg`);
  s.setProperty("--ry", `${(x - 0.5) * 6}deg`);
}

function onTiltEnd(e: PointerEvent<HTMLDivElement>) {
  for (const p of ["--mx", "--my", "--rx", "--ry"]) e.currentTarget.style.removeProperty(p);
}
