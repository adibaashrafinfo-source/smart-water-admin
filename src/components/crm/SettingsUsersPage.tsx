import { useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, API_MODE } from "@/api";
import type { AppRole } from "@/api/types";
import type { CrmMaster } from "@/api/mock/crm-ops";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, initials } from "@/components/inventory/shared";
import { when } from "./common";
import { PERMISSION_ROWS, levelOf } from "@/lib/rules/roles";

const ROLES: { v: AppRole; l: string }[] = [
  { v: "admin", l: "Admin" }, { v: "sales_manager", l: "Sales Manager" }, { v: "sales_executive", l: "Sales Executive" }, { v: "engineer", l: "Engineer" },
  { v: "accounts", l: "Accounts Manager" }, { v: "store_manager", l: "Store Manager" }, { v: "cashier", l: "Cashier" }, { v: "content_editor", l: "Content Editor" },
];
const roleName = (r?: string) => ROLES.find((x) => x.v === r)?.l ?? r ?? "";
const TABS = ["Users", "Roles and permissions", "Master data", "Notifications", "Activity log"] as const;

export function SettingsUsersPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Users");
  const [invite, setInvite] = useState(false);
  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">11 · Users, Roles &amp; Settings</div><h1>Users and settings</h1><p>Who can see what, the lists your team picks from, alerts and a full activity log.</p></div>
        <div className="acts"><button className="btn pri" type="button" onClick={() => setInvite(true)}>+ Invite user</button></div>
      </div>
      <div className="tabs" role="tablist" style={{ flexWrap: "wrap" }}>{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
      {tab === "Users" && <Users />}
      {tab === "Roles and permissions" && <Matrix />}
      {tab === "Master data" && <Master />}
      {tab === "Notifications" && <Notify />}
      {tab === "Activity log" && <Activity />}
      {invite && <Invite onClose={() => setInvite(false)} />}
    </>
  );
}

function Users() {
  const qc = useQueryClient();
  const { data: users } = useSuspenseQuery({ queryKey: ["settings", "users"], queryFn: () => api.users.list() });
  const { data: m } = useSuspenseQuery({ queryKey: ["crm", "master"], queryFn: () => api.settings.master() });
  const br = (id?: string) => m.branches.find((b) => b.id === id)?.name ?? "All branches";
  async function toggle(id: string, is_active: boolean) { try { await api.users.update({ id, patch: { is_active } }); await qc.invalidateQueries({ queryKey: ["settings"] }); toast.success(is_active ? "User enabled" : "User disabled"); } catch (e) { err(e); } }
  async function resetPassword(id: string, name: string) {
    if (!window.confirm(`Reset the password for ${name}? They will be signed out of their current password.`)) return;
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    const temp = `Uh-${Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 8)}!`;
    try { await api.users.update({ id, patch: { password: temp } as never }); toast.success(`New password for ${name}: ${temp}`, { duration: 60000, description: "Shown once. Share it privately and ask them to change it from My profile." }); } catch (e) { err(e); }
  }
  async function role(id: string, r: AppRole) { try { await api.users.update({ id, patch: { roles: [r] } }); await qc.invalidateQueries({ queryKey: ["settings"] }); toast.success("Role changed"); } catch (e) { err(e); } }
  return (
    <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 760 }}>
      <thead><tr><th>User</th><th>Role</th><th>Branch</th><th>Last active</th><th>Status</th><th>Password</th></tr></thead>
      <tbody>{users.map((u) => <tr key={u.id}>
        <td><div className="who"><div className="av">{u.avatar_url ? <img src={u.avatar_url} alt="" /> : initials(u.full_name)}</div><div><b>{u.full_name}</b><small>{u.email}</small></div></div></td>
        <td><select className="in" aria-label={`Role for ${u.full_name}`} value={u.roles[0]} disabled={u.roles[0] === "admin"} onChange={(e) => role(u.id, e.target.value as AppRole)}>{ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select></td>
        <td>{u.roles.includes("admin") ? "All branches" : br(u.branch_id)}</td>
        <td>{u.last_active_at ? when(u.last_active_at) : "Invited"}</td>
        <td>{u.roles.includes("admin") ? <span className="b b-ok">Active</span> : <label className="tg"><input type="checkbox" checked={u.is_active} onChange={(e) => toggle(u.id, e.target.checked)} />{u.is_active ? (u.last_active_at ? "Active" : "Invited") : "Disabled"}</label>}</td>
        <td><button className="btn" type="button" onClick={() => resetPassword(u.id, u.full_name)}>Reset</button></td>
      </tr>)}</tbody>
    </table></div></div>
  );
}

function Matrix() {
  const qc = useQueryClient();
  const { data: rows } = useSuspenseQuery({ queryKey: ["settings", "perm"], queryFn: () => api.permissions.matrix() });
  const level = (role: AppRole, res: string) => levelOf(role, res, rows);
  async function set(role: string, resource: string, lv: string) { try { await api.settings.savePermission({ role, resource, level: lv as "full" }); await qc.invalidateQueries({ queryKey: ["settings", "perm"] }); toast.success("Saved. It works the next time that person opens the page."); } catch (e) { err(e); } }
  const tone = (l: string) => (l === "full" ? "b-ok" : l === "own" ? "b-teal" : l === "view" ? "b-navy" : "b-gray");
  return (
    <div className="card">
      <div className="ch"><h3>Who can open what</h3><span className="muted">Pick a level for each role and each section</span></div>
      <div className="scroll"><table className="tbl" style={{ minWidth: 980 }}>
        <thead><tr><th>Section</th>{ROLES.map((r) => <th key={r.v}>{r.l}</th>)}</tr></thead>
        <tbody>{PERMISSION_ROWS.map((row) => <tr key={row.key}><td><b>{row.label}</b><small style={{ display: "block" }} className="muted">{row.hint}</small></td>{ROLES.map((r) => { const l = level(r.v, row.key); return <td key={r.v}>{r.v === "admin" ? <span className="b b-ok">Full</span> : <select className={`b ${tone(l)}`} aria-label={`${row.label} for ${r.l}`} value={l === "hidden" ? "none" : l} onChange={(e) => set(r.v, row.key, e.target.value)}>
          <option value="full">Full</option><option value="own">Own only</option><option value="view">View only</option><option value="none">No access</option></select>}</td>; })}</tr>)}</tbody>
      </table></div>
      <p className="muted" style={{ marginTop: 10 }}><b>Full</b> = can do everything in that section. <b>Own only</b> = only their own records. <b>View only</b> = can look, not change. <b>No access</b> = the section disappears from their menu and the server refuses it. A role with no access to a section never sees it in the menu or on the dashboard. To give a role work it never did before (for example POS for a Sales Manager), choose <b>Full</b>. “View only” cannot add a section that role never had.</p>
    </div>
  );
}

const LISTS: [keyof CrmMaster, string, string][] = [["brands", "Products and brands", "Brands offered in quotations"], ["lead_sources", "Lead sources", "Website, WhatsApp, referral…"], ["industries", "Industries", "Pharma, textile, hotel…"], ["lost_reasons", "Lost reasons", "Shown when a deal is lost"]];
function Master() {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery({ queryKey: ["crm", "master"], queryFn: () => api.settings.master() });
  const m = data.crm;
  const save = async (key: keyof CrmMaster, value: CrmMaster[keyof CrmMaster]) => { try { await api.settings.saveMaster({ key, value }); await qc.invalidateQueries({ queryKey: ["crm", "master"] }); toast.success("Saved"); } catch (e) { err(e); } };
  return (
    <section className="g2">
      {LISTS.map(([k, title, hint]) => { const list = m[k] as string[]; return (
        <div key={k} className="card">
          <div className="ch"><h3>{title}</h3><small className="muted">{hint}</small></div>
          <div className="row" style={{ flexWrap: "wrap" }}>{list.map((x) => <span key={x} className="b b-navy">{x}<button type="button" aria-label={`Remove ${x}`} style={{ marginLeft: 6 }} onClick={() => save(k, list.filter((y) => y !== x))}>×</button></span>)}</div>
          <form className="row" style={{ marginTop: 10 }} onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("v")?.toString().trim(); if (v && !list.includes(v)) void save(k, [...list, v]); e.currentTarget.reset(); }}><input name="v" className="in" aria-label={`Add to ${title}`} placeholder="Add" style={{ flex: 1 }} /><button className="btn" type="submit">Add</button></form>
        </div>
      ); })}
      <div className="card"><div className="ch"><h3>Pipeline stages</h3><small className="muted">Fixed in Phase 1</small></div><div className="row" style={{ flexWrap: "wrap" }}>{m.stages.map((s) => <span key={s} className="b b-gray">{s}</span>)}</div></div>
      <TemplatesEditor title="Quotation terms templates" items={m.terms_templates.map((t) => ({ name: t.name, text: `${t.delivery}\n${t.payment}\n${t.warranty}` }))} hint="Lines: delivery, payment, warranty" onSave={(items) => save("terms_templates", items.map((i) => { const [delivery = "", payment = "", warranty = ""] = i.text.split("\n"); return { name: i.name, delivery, payment, warranty }; }))} />
      <TemplatesEditor title="Message templates" items={m.message_templates.map((t) => ({ name: t.name, text: t.text, channels: t.channels }))} hint="Merge fields: {customer} {quotation_no} {link}" onSave={(items) => save("message_templates", items.map((i) => ({ name: i.name, text: i.text, channels: i.channels ?? "WhatsApp · Email" })))} />
    </section>
  );
}

function TemplatesEditor({ title, items, hint, onSave }: { title: string; items: { name: string; text: string; channels?: string }[]; hint: string; onSave: (i: { name: string; text: string; channels?: string }[]) => void }) {
  const [list, setList] = useState(items);
  return (
    <div className="card">
      <div className="ch"><h3>{title}</h3><small className="muted">{hint}</small></div>
      <div className="stack" style={{ gap: 10 }}>
        {list.map((t, i) => <div key={i} className="fld"><input className="in" aria-label="Template name" value={t.name} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /><textarea className="in" rows={3} aria-label={`${t.name} text`} value={t.text} onChange={(e) => setList(list.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} /><button type="button" className="lnk" style={{ alignSelf: "flex-start" }} onClick={() => setList(list.filter((_, j) => j !== i))}>Remove</button></div>)}
        <div className="row"><button className="btn" type="button" onClick={() => setList([...list, { name: "New template", text: "" }])}>+ Add</button><button className="btn pri" type="button" onClick={() => onSave(list.filter((x) => x.name.trim()))}>Save</button></div>
      </div>
    </div>
  );
}

function Notify() {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery({ queryKey: ["settings", "notify"], queryFn: () => api.settings.notifyPrefs() });
  const set = async (k: "in_app" | "email" | "sms", v: boolean) => { try { await api.settings.saveNotifyPrefs({ [k]: v }); await qc.invalidateQueries({ queryKey: ["settings", "notify"] }); } catch (e) { err(e); } };
  return (
    <div className="card" style={{ maxWidth: 560 }}>
      <div className="ch"><h3>Notifications</h3></div>
      <label className="tg"><input type="checkbox" checked={data.in_app} onChange={(e) => set("in_app", e.target.checked)} /> In-app alerts</label>
      <label className="tg"><input type="checkbox" checked={data.email} onChange={(e) => set("email", e.target.checked)} /> Email alerts <small className="muted">(sent by the Phase 2 server)</small></label>
      <label className="tg"><input type="checkbox" checked={data.sms} onChange={(e) => set("sms", e.target.checked)} /> SMS reminders <small className="muted">(setup later)</small></label>
      <label className="tg"><input type="checkbox" checked={false} disabled /> WhatsApp reminders <small className="muted">(Phase 2)</small></label>
    </div>
  );
}

function Activity() {
  const [q, setQ] = useState("");
  const { data, isLoading } = useQuery({ queryKey: ["settings", "audit", q], queryFn: () => api.audit.list({ filters: { q } }) });
  return (
    <div className="card">
      <div className="ch"><h3>Activity log</h3><input className="in" aria-label="Search activity" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} /></div>
      <div className="scroll"><table className="tbl" style={{ minWidth: 600 }}><thead><tr><th>Who</th><th>What</th><th>Area</th><th>Time</th></tr></thead>
        <tbody>{data?.rows.map((r) => <tr key={r.id}><td>{r.actor_name ?? "Customer"}</td><td>{r.summary}</td><td>{r.entity}</td><td>{when(r.created_at)}</td></tr>)}
          {isLoading && <tr><td colSpan={4} className="muted">Loading…</td></tr>}
          {data && !data.rows.length && <tr><td colSpan={4} className="muted">No activity found.</td></tr>}</tbody></table></div>
      {data && <p className="muted" style={{ marginTop: 8 }}>Showing {data.rows.length} of {data.total}</p>}
    </div>
  );
}

function Invite({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: m } = useSuspenseQuery({ queryKey: ["crm", "master"], queryFn: () => api.settings.master() });
  const [f, setF] = useState({ full_name: "", email: "", role: "sales_executive" as AppRole, branch_id: m.branches[0]?.id ?? "" });
  const [pw, setPw] = useState("");
  async function save() {
    if (!f.full_name.trim() || !/\S+@\S+\.\S+/.test(f.email)) { toast.error("Enter name and a valid email."); return; }
    try { const r = await api.users.invite({ full_name: f.full_name, email: f.email, roles: [f.role], branch_id: f.branch_id }); setPw(r.temp_password); await qc.invalidateQueries({ queryKey: ["settings"] }); } catch (e) { err(e); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite user</DialogTitle><DialogDescription>{pw ? "Share this one-time password with the new user. It is shown only once." : "The user signs in with a temporary password."}</DialogDescription></DialogHeader>
        {pw ? <div className="card" style={{ boxShadow: "none", textAlign: "center", fontSize: 20, fontWeight: 600 }}>{pw}</div> : (
          <div className="frm">
            <div className="fld"><label htmlFor="iv-n">Full name</label><input id="iv-n" className="in" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
            <div className="fld"><label htmlFor="iv-e">Email</label><input id="iv-e" type="email" className="in" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            <div className="fld"><label htmlFor="iv-r">Role</label><select id="iv-r" className="in" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as AppRole })}>{ROLES.map((r) => <option key={r.v} value={r.v}>{r.l}</option>)}</select></div>
            <div className="fld"><label htmlFor="iv-b">Branch</label><select id="iv-b" className="in" value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>{m.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          </div>
        )}
        <DialogFooter>{pw ? <button className="btn pri" type="button" onClick={onClose}>Done</button> : <><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" onClick={save}>Send invite</button></>}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
export { roleName, Matrix, Master, Activity };
