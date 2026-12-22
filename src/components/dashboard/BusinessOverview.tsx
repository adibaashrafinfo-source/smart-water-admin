import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDownRight, ArrowUpRight, Boxes, FileText, Handshake, Ship, TrendingUp, Users, Wallet } from "lucide-react";
import { api } from "@/api";
import { canAccessPath } from "@/lib/rules/roles";
import { useAuth } from "@/hooks/useAuth";

const COLORS = ["#0F5BA8", "#4FA83F", "#0A6E9B", "#8CC3E0", "#9AA7BF", "#0A3D6B"];
const bdt = (n: number) => (n >= 1e7 ? `৳${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `৳${(n / 1e5).toFixed(2)} L` : `৳${Math.round(n).toLocaleString("en-IN")}`);

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Counts up from 0 once on screen. Honours "reduce motion". */
function Num({ value, fmt = (n: number) => Math.round(n).toLocaleString("en-IN") }: { value: number; fmt?: (n: number) => string }) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setV(value); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / 900); setV(value * (1 - Math.pow(1 - p, 3))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, value]);
  return <span ref={ref}>{fmt(v)}</span>;
}

function Card({ title, to, children, className = "", delay = 0 }: { title: string; to?: string; children: ReactNode; className?: string; delay?: number }) {
  return (
    <section className={`dcard ${className}`} style={{ ["--d" as string]: `${delay}ms` }}>
      <div className="dch"><h3>{title}</h3>{to && <Link to={to}>View all</Link>}</div>
      {children}
    </section>
  );
}

function Skel() { return <div className="dskel" aria-busy="true" />; }
const Empty = ({ text }: { text: string }) => <p className="dempty">{text}</p>;

function Kpi({ icon: Ico, label, value, fmt, sub, tone = "navy", delay }: { icon: typeof Users; label: string; value: number; fmt?: (n: number) => string; sub?: ReactNode; tone?: "navy" | "red" | "teal"; delay: number }) {
  return (
    <div className={`dkpi t-${tone}`} style={{ ["--d" as string]: `${delay}ms` }}>
      <span className="dkpi-ico"><Ico aria-hidden /></span>
      <div>
        <small>{label}</small>
        <b>{fmt ? <Num value={value} fmt={fmt} /> : <Num value={value} />}</b>
        {sub && <em>{sub}</em>}
      </div>
    </div>
  );
}

function Funnel({ rows }: { rows: { stage: string; count: number }[] }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div ref={ref} className="dfunnel">
      {rows.map((r, i) => (
        <div key={r.stage} className="frow">
          <span>{r.stage}</span>
          <div className="ftrack"><i style={{ width: seen ? `${Math.max(6, (r.count / max) * 100)}%` : "0%", transitionDelay: `${i * 90}ms`, background: COLORS[i % 2 ? 1 : 0] }} /></div>
          <b>{r.count}</b>
        </div>
      ))}
    </div>
  );
}

function AreaLine({ points, fmt }: { points: { label: string; value: number }[]; fmt: (n: number) => string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const W = 520, H = 190, P = 26;
  const max = Math.max(1, ...points.map((p) => p.value)) * 1.15;
  const x = (i: number) => P + (i * (W - P * 2)) / Math.max(1, points.length - 1);
  const y = (v: number) => H - P - (v / max) * (H - P * 2);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1)},${H - P} L${x(0)},${H - P} Z`;
  const [hi, setHi] = useState<number | null>(null);
  return (
    <div ref={ref} className={`dline${seen ? " in" : ""}`}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trend chart">
        <defs><linearGradient id="dg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#4FA83F" stopOpacity=".28" /><stop offset="1" stopColor="#4FA83F" stopOpacity="0" /></linearGradient></defs>
        {[0, 1, 2, 3].map((k) => <line key={k} x1={P} x2={W - P} y1={P + (k * (H - P * 2)) / 3} y2={P + (k * (H - P * 2)) / 3} className="grid" />)}
        <path d={area} fill="url(#dg)" className="area" />
        <path d={line} className="stroke" pathLength={1} />
        {points.map((p, i) => (
          <g key={p.label} onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)}>
            <circle cx={x(i)} cy={y(p.value)} r={hi === i ? 6 : 4} className="pt" />
            <rect x={x(i) - 22} y={0} width={44} height={H} fill="transparent" />
            <text x={x(i)} y={H - 6} textAnchor="middle" className="ax">{p.label}</text>
            {hi === i && <text x={x(i)} y={y(p.value) - 12} textAnchor="middle" className="tip">{fmt(p.value)}</text>}
          </g>
        ))}
      </svg>
    </div>
  );
}

function Donut({ rows }: { rows: { name: string; pct: number }[] }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const C = 2 * Math.PI * 54;
  let off = 0;
  return (
    <div ref={ref} className="ddonut">
      <svg viewBox="0 0 140 140" role="img" aria-label="Lead sources">
        <g transform="rotate(-90 70 70)" fill="none" strokeWidth="20">
          {rows.map((r, i) => {
            const len = (r.pct / 100) * C;
            const el = <circle key={r.name} cx="70" cy="70" r="54" stroke={COLORS[i % COLORS.length]} strokeDasharray={`${seen ? len : 0} ${C}`} strokeDashoffset={-off} style={{ transition: `stroke-dasharray .9s ${i * 120}ms cubic-bezier(.2,.8,.2,1)` }} />;
            off += len; return el;
          })}
        </g>
      </svg>
      <ul>{rows.map((r, i) => <li key={r.name}><i style={{ background: COLORS[i % COLORS.length] }} />{r.name}<b>{r.pct}%</b></li>)}</ul>
    </div>
  );
}

function Bars({ rows, fmt }: { rows: { label: string; value: number }[]; fmt: (n: number) => string }) {
  const [ref, seen] = useInView<HTMLDivElement>();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div ref={ref} className="dbars">
      {rows.map((r, i) => (
        <div key={r.label} className="bcol" title={`${r.label}: ${fmt(r.value)}`}>
          <i style={{ height: seen ? `${Math.max(4, (r.value / max) * 100)}%` : "0%", transitionDelay: `${i * 70}ms` }} />
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

export function BusinessOverview() {
  const { roles, access, user } = useAuth() as { roles: string[]; access?: unknown; user?: { full_name?: string } };
  const can = (p: string) => canAccessPath(roles as never, p, access as never);
  const crmOn = can("/admin/crm/leads") || can("/admin");
  const invOn = can("/admin/inventory");
  const procOn = can("/admin/procurement");
  const crm = useQuery({ queryKey: ["crm", "dashboard"], queryFn: () => api.crm.dashboard(), enabled: crmOn, retry: false });
  const inv = useQuery({ queryKey: ["inventory", "dashboard"], queryFn: () => api.inventory.dashboard(), enabled: invOn, retry: false });
  const proc = useQuery({ queryKey: ["procurement", "overview"], queryFn: () => api.procurement.overview(), enabled: procOn, retry: false });
  const c = crm.data, i = inv.data, p = proc.data;
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const first = c?.first_name ?? user?.full_name?.split(" ")[0] ?? "";
  return (
    <div className="dash">
      <div className="dash-head">
        <div>
          <span className="eyebrow">Business overview</span>
          <h1>{hello}{first ? `, ${first}` : ""}</h1>
          <p>Everything happening in Smart Water & Technologies today, in one place.</p>
        </div>
        <div className="dash-quick">
          {can("/admin/crm/leads") && <Link className="btn pri" to="/admin/crm/leads">New lead</Link>}
          {can("/admin/inventory/pos") && <Link className="btn" to="/admin/inventory/pos">Open POS</Link>}
        </div>
      </div>

      <div className="dkpis">
        {crmOn && (c ? <>
          <Kpi icon={Users} label="New leads (30 days)" value={c.kpi.new_leads} delay={0} sub={c.kpi.new_change == null ? undefined : <span className={c.kpi.new_change >= 0 ? "up" : "dn"}>{c.kpi.new_change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}{Math.abs(c.kpi.new_change)}%</span>} />
          <Kpi icon={FileText} label="Open quotations" value={c.kpi.open_quotes} tone="teal" delay={60} />
          <Kpi icon={TrendingUp} label="Pipeline value" value={c.kpi.pipeline_value} fmt={bdt} delay={120} />
          <Kpi icon={Handshake} label="Deals won" value={c.kpi.won} tone="red" delay={180} sub={bdt(c.kpi.won_value)} />
        </> : crm.isLoading ? [0, 1, 2, 3].map((k) => <Skel key={k} />) : null)}
        {invOn && (i ? <>
          <Kpi icon={Wallet} label="Sales today" value={i.today.total} fmt={bdt} tone="red" delay={240} sub={`${i.today.count} bills`} />
          <Kpi icon={Boxes} label="Low stock items" value={i.low_count} tone="teal" delay={300} sub={`${i.run_out_week} run out this week`} />
        </> : null)}
        {procOn && p && <Kpi icon={Ship} label="Shipments on the way" value={p.shipments.active} delay={360} sub={p.shipments.late ? <span className="dn">{p.shipments.late} late</span> : "all on time"} />}
      </div>

      <div className="dgrid">
        {crmOn && <Card title="Sales funnel" to="/admin/crm/leads" className="g4" delay={80}>{c ? <Funnel rows={c.pipeline} /> : <Skel />}</Card>}
        {crmOn && <Card title="Revenue won (Cr, last 6 months)" className="g5" delay={140}>{c ? <AreaLine points={c.revenue.map((r) => ({ label: r.month, value: r.value }))} fmt={(n) => `${n} Cr`} /> : <Skel />}</Card>}
        {crmOn && <Card title="Where leads come from" className="g3" delay={200}>{c ? (c.sources.length ? <Donut rows={c.sources.map((s) => ({ name: s.name, pct: s.pct }))} /> : <Empty text="No leads yet." />) : <Skel />}</Card>}
        {invOn && <Card title="Sales, last 7 days" to="/admin/inventory/sales" className="g4" delay={120}>{i ? <Bars rows={i.series.map((s) => ({ label: s.label, value: s.sales }))} fmt={bdt} /> : <Skel />}</Card>}
        {crmOn && <Card title="Follow-ups for today" to="/admin/crm/tasks" className="g4" delay={180}>
          {c ? (c.today.length ? <ul className="dlist">{c.today.map((t, k) => <li key={t.id} style={{ ["--d" as string]: `${k * 50}ms` }}><span className="dot-b" /><b>{t.title}</b><small>{t.type ?? ""}</small></li>)}</ul> : <Empty text="Nothing due today. 🎉" />) : <Skel />}
        </Card>}
        {invOn && <Card title="Low stock" to="/admin/inventory/stock" className="g4" delay={240}>
          {i ? (i.low.length ? <ul className="dlist">{i.low.map((l, k) => <li key={l.id} style={{ ["--d" as string]: `${k * 50}ms` }}><span className="dot-b r" /><b>{l.name}</b><small>{l.total} left (min {l.reorder})</small></li>)}</ul> : <Empty text="Stock levels look healthy." />) : <Skel />}
        </Card>}
        {invOn && <Card title="Recent sales" to="/admin/inventory/sales" className="g4" delay={300}>
          {i ? (i.recent.length ? <ul className="dlist">{i.recent.map((r, k) => <li key={r.id} style={{ ["--d" as string]: `${k * 50}ms` }}><span className="dot-b" /><b>{r.number}</b><small>{r.customer} · {bdt(r.total)}</small></li>)}</ul> : <Empty text="No sales yet." />) : <Skel />}
        </Card>}
        {procOn && <Card title="Procurement" to="/admin/procurement" className="g4" delay={360}>
          {p ? <ul className="dlist">
            <li><span className="dot-b" /><b>Requests to approve</b><small>{p.pending_requests}</small></li>
            <li><span className="dot-b r" /><b>Orders waiting for approval</b><small>{p.pending_pos.length}</small></li>
            <li><span className="dot-b" /><b>Goods to receive</b><small>{p.to_receive}</small></li>
            <li><span className="dot-b r" /><b>Owed to suppliers</b><small>{bdt(p.payable)}</small></li>
          </ul> : <Skel />}
        </Card>}
        {crmOn && c && c.upcoming.length > 0 && <Card title="Service &amp; AMC reminders" to="/admin/crm/service" className="g4" delay={420}>
          <ul className="dlist">{c.upcoming.map((u, k) => <li key={`${u.title}${k}`} style={{ ["--d" as string]: `${k * 50}ms` }}><span className={`dot-b${u.days < 0 ? " r" : ""}`} /><b>{u.title}</b><small>{u.customer} · {u.days < 0 ? `${-u.days}d overdue` : `in ${u.days}d`}</small></li>)}</ul>
        </Card>}
      </div>
      {!crmOn && !invOn && !procOn && <Empty text="Use the menu on the left to open your section." />}
    </div>
  );
}
