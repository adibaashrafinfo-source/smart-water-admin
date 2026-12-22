import { useEffect } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Filter, FileText, Check, Clock } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/api";
import { greeting, lakhCr } from "@/lib/rules/crm";
import { canAccessPath } from "@/lib/rules/roles";
import { useAuth } from "@/hooks/useAuth";
import { Benefit } from "@/components/inventory/ProductsPage";
import { initials } from "@/components/inventory/shared";
import { stageTone } from "./common";

export const crmDashOptions = { queryKey: ["crm", "dashboard"], queryFn: () => api.crm.dashboard() };
const SRC_COLORS = ["#0F5BA8", "#0A6E9B", "#4FA83F", "#8CC3E0", "#9AA7BF", "#C9D3E3"];
const TASK_CHIP: Record<string, [string, string]> = { Call: ["CL", "Due"], Visit: ["SV", "Visit"], Email: ["EM", "Email"], Renewal: ["CL", "Renewal"], Meeting: ["MT", "Meeting"], Other: ["TK", "Task"] };

function Donut({ rows }: { rows: { name: string; pct: number }[] }) {
  const C = 2 * Math.PI * 60;
  let off = 0;
  return (
    <svg width="160" height="160" viewBox="0 0 160 160" role="img" aria-label={`Lead sources: ${rows.map((r) => `${r.name} ${r.pct}%`).join(", ")}`}>
      <g transform="rotate(-90 80 80)" fill="none" strokeWidth="22">
        {rows.map((r, i) => { const len = (r.pct / 100) * C; const el = <circle key={r.name} cx="80" cy="80" r="60" stroke={SRC_COLORS[i % SRC_COLORS.length]} strokeDasharray={`${len} ${C}`} strokeDashoffset={-off} />; off += len; return el; })}
      </g>
    </svg>
  );
}

export function CrmDashboard() {
  const client = useQueryClient();
  const { data: d } = useSuspenseQuery(crmDashOptions);
  const { roles, access } = useAuth();
  const canLeads = canAccessPath(roles, "/admin/crm/leads", access);
  useEffect(() => { void api.crm.generateReminders().then((r) => { if (r.created) void client.invalidateQueries({ queryKey: ["crm"] }); }).catch(() => undefined); }, [client]);
  const now = new Date();
  const max = Math.max(1, ...d.pipeline.map((p) => p.count));
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return (
    <>
      <section className="hero">
        <div>
          <div className="eyebrow">{now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h2 style={{ marginTop: 6 }}>{greeting(now.getHours())}, {d.first_name}</h2>
          <p>{plural(d.summary.due_today, "follow-up is", "follow-ups are")} due today, {plural(d.summary.waiting, "quotation is", "quotations are")} waiting for a reply and {plural(d.summary.renewals, "AMC renewal is", "AMC renewals are")} coming up.</p>
        </div>
        <Link className="btn" to="/admin/crm/tasks">View today's tasks</Link>
      </section>

      <section className="g4">
        <div className="card kpi"><div className="l">New leads (30 days)<span className="ico t-navy"><Filter className="i" /></span></div><div className="v">{d.kpi.new_leads}</div><div className="d">{d.kpi.new_change === null ? "First month of data" : `${Math.abs(d.kpi.new_change)}% ${d.kpi.new_change >= 0 ? "more" : "fewer"} than previous 30 days`}</div></div>
        <div className="card kpi"><div className="l">Open quotations<span className="ico t-teal"><FileText className="i" /></span></div><div className="v">{d.kpi.open_quotes}</div><div className="d">Pipeline value BDT {lakhCr(d.kpi.pipeline_value)}</div></div>
        <div className="card kpi"><div className="l">Won (30 days)<span className="ico t-ok"><Check className="i" /></span></div><div className="v">{d.kpi.won}</div><div className="d">Revenue BDT {lakhCr(d.kpi.won_value)}</div></div>
        <div className="card kpi"><div className="l">Overdue follow-ups<span className="ico t-red"><Clock className="i" /></span></div><div className="v" style={{ color: d.kpi.overdue ? "var(--red-d)" : undefined }}>{d.kpi.overdue}</div><div className="d">{d.kpi.overdue ? "Needs action today" : "All caught up"}</div></div>
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Sales pipeline</h3><span className="b b-gray">Last 30 days</span></div>
          <div className="fn">{d.pipeline.map((p) => <div className="r" key={p.stage}><span>{p.stage}</span><div className="tr"><i className={p.stage === "Won" ? "rd" : undefined} style={{ width: `${Math.max(3, (p.count / max) * 100)}%` }} /></div><b className="num">{p.count}</b></div>)}</div>
        </div>
        <div className="card narrow">
          <div className="ch"><h3>Leads by source</h3></div>
          <div className="dn"><Donut rows={d.sources} /><ul className="lgd">{d.sources.map((s, i) => <li key={s.name}><span className="sw" style={{ background: SRC_COLORS[i % SRC_COLORS.length] }} />{s.name}<b>{s.pct}%</b></li>)}</ul></div>
        </div>
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Won revenue, last 6 months</h3><span className="b b-gray">BDT crore</span></div>
          <div style={{ height: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={d.revenue} margin={{ top: 16, right: 16, left: -16, bottom: 0 }}>
                <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0F5BA8" stopOpacity={0.18} /><stop offset="100%" stopColor="#0F5BA8" stopOpacity={0} /></linearGradient></defs>
                <CartesianGrid vertical={false} stroke="#E0E8F1" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "#566175", fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#566175", fontSize: 12 }} width={44} />
                <Tooltip formatter={(v: number) => [`BDT ${v.toFixed(2)} Cr`, "Won"]} />
                <Area type="linear" dataKey="value" stroke="#0F5BA8" strokeWidth={2.5} fill="url(#rev)" dot={{ r: 5, stroke: "#4FA83F", strokeWidth: 2, fill: "#fff" }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card narrow">
          <div className="ch"><h3>Today's tasks</h3><Link className="lnk" to="/admin/crm/tasks">See all</Link></div>
          <ul className="rows">
            {d.today.map((t) => {
              const [ic, chip] = TASK_CHIP[t.type ?? "Other"] ?? ["TK", "Task"];
              const body = <div className="g"><b>{t.title}</b><small>{new Date(t.due_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}{t.note ? ` · ${t.note}` : ""}</small></div>;
              return (
                <li key={t.id}>
                  <div className="who" style={{ minWidth: 0 }}>
                    <div className={`av sm ${ic === "EM" ? "r" : ""}`}>{ic}</div>
                    {"customer_id" in t.link && t.link.customer_id ? <Link to="/admin/crm/customers/$id" params={{ id: t.link.customer_id }}>{body}</Link> : canLeads && "lead_id" in t.link ? <Link to="/admin/crm/leads" search={{ lead: t.link.lead_id }}>{body}</Link> : body}
                  </div>
                  <span className={`b ${chip === "Due" ? "b-red" : chip === "Visit" ? "b-teal" : chip === "Renewal" ? "b-warn" : "b-gray"}`}>{chip}</span>
                </li>
              );
            })}
            {!d.today.length && <li className="muted">Nothing due today.</li>}
          </ul>
        </div>
      </section>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>Recent inquiries</h3>{canLeads && <Link className="lnk" to="/admin/crm/leads">Open pipeline</Link>}</div>
          <div className="scroll">
            <table className="tbl">
              <thead><tr><th>Company</th><th>Interest</th><th>Source</th><th>Owner</th><th>Stage</th></tr></thead>
              <tbody>{d.recent.map((l) => (
                <tr key={l.id}>
                  <td><div className="who"><div className="av">{initials(l.company)}</div><div><b>{canLeads ? <Link to="/admin/crm/leads" search={{ lead: l.id }}>{l.company}</Link> : l.company}</b><small>{l.branch_name}</small></div></div></td>
                  <td>{l.expected_capacity ?? l.product_interest}</td><td>{l.source}</td><td>{l.owner_short}</td>
                  <td><span className={`b ${stageTone(l.stage)}`}>{l.stage}</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
        <div className="card narrow">
          <div className="ch"><h3>Upcoming service &amp; AMC</h3><Link className="lnk" to="/admin/crm/service">Open</Link></div>
          <ul className="rows">
            {d.upcoming.map((u, i) => (
              <li key={i}><div className="g"><Link to="/admin/crm/customers/$id" params={{ id: u.customer_id }}><b>{u.title}</b></Link><small>{u.customer} · {u.days < 0 ? `${-u.days} days late` : `in ${u.days} days`}</small></div>
                <span className={`b ${u.kind === "amc" ? "b-red" : u.days <= 14 ? "b-warn" : "b-gray"}`}>{u.kind === "amc" ? "Renew" : u.days <= 14 ? "Due soon" : "Planned"}</span></li>
            ))}
            {!d.upcoming.length && <li className="muted">Nothing due in the next 30 days.</li>}
          </ul>
        </div>
      </section>

      <Benefit title="See the whole business in 10 seconds" items={[["Daily priorities", "Overdue calls and visits are shown first."], ["Pipeline value", "Know how much revenue is likely to close."], ["Best lead sources", "Spend marketing budget where leads come from."], ["Renewals in advance", "Service and AMC income is never forgotten."]]} />
    </>
  );
}
