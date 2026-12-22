import { useRef, useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, API_MODE } from "@/api";
import type { Company } from "@/api/mock/sales";
import type { AppRole } from "@/api/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { err, initials } from "./shared";

const LIVE = API_MODE === "http";
const TABS = ["Users and roles", "Warehouses", "Price lists and VAT", "Invoice template", "Payment methods", "Activity log", "Company", LIVE ? "Data backup" : "Demo data", "About"] as const;
type Tab = (typeof TABS)[number];
const ROLE_LABEL: Record<AppRole, string> = { admin: "Admin", sales_manager: "Sales manager", sales_executive: "Sales executive", engineer: "Engineer", accounts: "Accounts", store_manager: "Store manager", cashier: "Cashier", content_editor: "Content editor" };
const ALL_METHODS: { v: string; l: string }[] = [{ v: "Cash", l: "Cash" }, { v: "bKash", l: "bKash" }, { v: "Nagad", l: "Nagad" }, { v: "Card", l: "Card" }, { v: "Bank", l: "Bank transfer" }];
const ago = (iso?: string) => {
  if (!iso) return "Never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 2) return "Just now";
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.round(m / 60)} hour${m < 120 ? "" : "s"} ago`;
  const d = Math.round(m / 1440);
  return d === 1 ? "Yesterday" : `${d} days ago`;
};
const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today ? `today ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
};

export function InvSettingsPage() {
  const client = useQueryClient();
  const { data: s } = useSuspenseQuery({ queryKey: ["inventory", "settings"], queryFn: () => api.invSettings.get() });
  const { data: users } = useSuspenseQuery({ queryKey: ["admin", "users"], queryFn: () => api.users.list() });
  const { data: master } = useSuspenseQuery({ queryKey: ["admin", "master"], queryFn: () => api.settings.master() });
  const { data: log } = useSuspenseQuery({ queryKey: ["admin", "audit", 1], queryFn: () => api.audit.list({ page: 1 }) });
  const refresh = () => client.invalidateQueries();
  const [tab, setTab] = useState<Tab>("Users and roles");
  const [invite, setInvite] = useState(false);
  const all = tab === "Users and roles";
  const show = (t: Tab) => all || tab === t;

  async function saveCompany(patch: Partial<Company>, msg = "Saved") {
    try { await api.invSettings.saveCompany(patch); toast.success(msg); await refresh(); } catch (e) { err(e); }
  }

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">11 · Users and Settings</div>
          <h1>Access and system setup</h1>
          <p>Decide who can sell, see purchase prices or change stock. Set warehouses, VAT, price lists and the invoice layout.</p>
        </div>
        <div className="acts"><button className="btn pri" type="button" onClick={() => setInvite(true)}>+ Invite user</button></div>
      </div>

      <div className="tabs" role="tablist" style={{ flexWrap: "wrap" }}>{TABS.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>

      {all && (
        <section className="card">
          <div className="ch"><h3>Team members</h3><span className="muted">Sample users</span></div>
          <div className="scroll">
            <table className="tbl tight" style={{ minWidth: 720 }}>
              <thead><tr><th>User</th><th>Role</th><th>Warehouse</th><th>Last active</th><th>Status</th></tr></thead>
              <tbody>{users.map((u, i) => {
                const wh = master.warehouses.find((w) => w.id === u.warehouse_id)?.name.replace(/ warehouse$/i, "");
                const br = master.branches.find((b) => b.id === u.branch_id)?.name;
                const invited = !u.last_active_at;
                return (
                  <tr key={u.id}>
                    <td><div className="who"><div className={`av ${["r", "", "t"][i % 3]}`}>{initials(u.full_name)}</div><div><b>{u.full_name}</b><small>{u.email}</small></div></div></td>
                    <td>{u.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                    <td>{u.roles.includes("admin") || u.roles.includes("accounts") ? "All" : wh ?? br ?? "—"}</td>
                    <td>{ago(u.last_active_at)}</td>
                    <td>{!u.is_active ? <span className="b b-red">Disabled</span> : invited ? <span className="b b-gray">Invited</span> : <span className="b b-ok">Active</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </section>
      )}

      <section className="split">
        <div className="stack wide">
          {all && (
            <div className="card">
              <div className="ch"><h3>Role permissions</h3><span className="muted">Full · View · None</span></div>
              <div className="scroll">
                <table className="tbl tight" style={{ minWidth: 560 }}>
                  <thead><tr><th>Module</th><th>Admin</th><th>Store mgr</th><th>Cashier</th><th>Accounts</th></tr></thead>
                  <tbody>{s.matrix.map((m) => (
                    <tr key={m.module}><td><b>{m.module}</b></td>{([m.admin, m.store_manager, m.cashier, m.accounts] as string[]).map((v, i) => <td key={i}>{v === "Hidden" ? <span className="b b-red">Hidden</span> : v}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          )}
          {(all || tab === "Activity log") && (
            <div className="card">
              <div className="ch"><h3>{all ? "Recent activity" : "Activity log"}</h3>{all && <button className="lnk" type="button" onClick={() => setTab("Activity log")}>Full log</button>}</div>
              <ul className="rows">
                {log.rows.slice(0, all ? 3 : 25).map((a) => <li key={a.id}><div className="g"><b>{a.actor_name ?? "System"}: {a.summary}</b><small>{a.action.replace(/_/g, " ")} · {when(a.created_at)}</small></div></li>)}
                {!log.rows.length && <li className="muted">No activity yet.</li>}
              </ul>
              {!all && <p className="muted" style={{ marginTop: 12 }}>Showing the latest {Math.min(25, log.total)} of {log.total} entries.</p>}
            </div>
          )}
          {tab === "Company" && <CompanyForm company={s.company} onSave={saveCompany} />}
          {(tab === "Demo data" || tab === "Data backup") && <DemoData />}
          {tab === "About" && (
            <div className="card">
              <div className="ch"><h3>About</h3></div>
              {LIVE ? (<>
                <p><b>Live system. Data is saved in the MySQL database on your hosting account.</b></p>
                <p className="muted" style={{ marginTop: 8 }}>Sign-in, role checks and cost hiding are enforced by the server. Uploaded images and files are stored on the same hosting account.</p>
                <p className="muted" style={{ marginTop: 8 }}>Back up the database from cPanel (Backup or phpMyAdmin Export) together with the storage/uploads folder.</p>
              </>) : (<>
                <p><b>Phase 1 demo. Data is stored in this browser. Real database comes in Phase 2.</b></p>
                <p className="muted" style={{ marginTop: 8 }}>Role checks run in the browser only and are not real security. Real sign-in and server-side checks arrive in Phase 2.</p>
                <p className="muted" style={{ marginTop: 8 }}>Clearing this browser's site data or using another browser starts again from the sample data.</p>
              </>)}
            </div>
          )}
        </div>
        <div className="stack narrow">
          {show("Warehouses") && <Warehouses list={s.warehouses} branches={s.branches} onDone={refresh} />}
          {show("Price lists and VAT") && <PriceVat s={s} onSave={saveCompany} onDone={refresh} />}
          {show("Invoice template") && <Template s={s} onSave={saveCompany} onDone={refresh} />}
          {show("Payment methods") && (
            <div className="card">
              <div className="ch"><h3>Payment methods</h3></div>
              {ALL_METHODS.map((m) => {
                const on = (s.company.pay_methods ?? []).includes(m.v);
                return <label className="tg" key={m.v}><input type="checkbox" checked={on} onChange={() => saveCompany({ pay_methods: on ? (s.company.pay_methods ?? []).filter((x) => x !== m.v) : [...(s.company.pay_methods ?? []), m.v] }, `${m.l} ${on ? "turned off" : "turned on"} at POS`)} /> {m.l}</label>;
              })}
            </div>
          )}
        </div>
      </section>

      <Benefit title="Safe by design, simple to maintain" items={[["Cost stays private", "Cashiers sell without ever seeing purchase prices."], ["Branch-wise access", "Staff only work in their own warehouse."], ["Full activity log", "Price changes, discounts and stock edits are recorded."], ["No developer needed", "VAT, units and invoice layout are editable by admin."]]} />

      {invite && <InviteDialog branches={master.branches} warehouses={master.warehouses} onClose={() => setInvite(false)} onDone={refresh} />}
    </>
  );
}

type S = Awaited<ReturnType<typeof api.invSettings.get>>;

function Warehouses({ list, branches, onDone }: { list: S["warehouses"]; branches: S["branches"]; onDone: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", code: "", branch_id: branches[0]?.id ?? "" });
  async function save() {
    try { await api.invSettings.addWarehouse(f); toast.success(`${f.name} added`); setOpen(false); setF({ name: "", code: "", branch_id: branches[0]?.id ?? "" }); await onDone(); } catch (e) { err(e); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Warehouses</h3><button className="btn sm" type="button" onClick={() => setOpen(true)}>+ Add</button></div>
      <ul className="rows">{list.map((w) => <li key={w.id}><div className="g"><b>{w.name.replace(/ warehouse$/i, "")}{w.is_default ? " (main)" : ""}</b><small>{w.kind} · {w.users} users</small></div>{w.is_active ? <span className="b b-ok">Active</span> : <span className="b b-gray">Inactive</span>}</li>)}</ul>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Add warehouse</DialogTitle><DialogDescription>Stock, transfers and POS can use it straight away.</DialogDescription></DialogHeader>
          <div className="stack" style={{ gap: 12 }}>
            <div className="fld"><label htmlFor="w-n">Name</label><input id="w-n" className="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="fld"><label htmlFor="w-c">Code</label><input id="w-c" className="in" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
            <div className="fld"><label htmlFor="w-b">Branch</label><select id="w-b" className="in" value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
          </div>
          <DialogFooter><button className="btn" type="button" onClick={() => setOpen(false)}>Cancel</button><button className="btn pri" type="button" onClick={save}>Add warehouse</button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PriceVat({ s, onSave, onDone }: { s: S; onSave: (p: Partial<Company>, msg?: string) => Promise<void>; onDone: () => Promise<unknown> }) {
  const [edit, setEdit] = useState<"lists" | "vat" | "units" | null>(null);
  const [vat, setVat] = useState(String(s.company.vat_rate));
  const [units, setUnits] = useState((s.company.units ?? []).join(", "));
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(s.price_lists.map((p) => [p.code, p.name])));
  async function saveLists() {
    try { for (const p of s.price_lists) if (names[p.code] !== p.name) await api.invSettings.renamePriceList({ code: p.code, name: names[p.code] ?? p.name }); toast.success("Price lists saved"); setEdit(null); await onDone(); } catch (e) { err(e); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Price lists and VAT</h3></div>
      <ul className="rows">
        <li><div className="g"><b>Price lists</b><small>{s.price_lists.map((p) => p.name).join(", ")}</small></div><button className="lnk" type="button" onClick={() => setEdit("lists")}>Edit</button></li>
        <li><div className="g"><b>VAT rate</b><small>{s.company.vat_rate}% standard</small></div><button className="lnk" type="button" onClick={() => setEdit("vat")}>Edit</button></li>
        <li><div className="g"><b>Units</b><small>{(s.company.units ?? []).join(", ")}</small></div><button className="lnk" type="button" onClick={() => setEdit("units")}>Edit</button></li>
      </ul>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit === "lists" ? "Price lists" : edit === "vat" ? "VAT rate" : "Units"}</DialogTitle><DialogDescription>{edit === "vat" ? "New bills use the new rate. Past invoices keep the rate they were made with." : edit === "units" ? "Separate units with commas." : "Rename the lists shown on POS and product forms."}</DialogDescription></DialogHeader>
          {edit === "lists" && <div className="stack" style={{ gap: 12 }}>{s.price_lists.map((p) => <div className="fld" key={p.code}><label htmlFor={`pl-${p.code}`}>{p.description}</label><input id={`pl-${p.code}`} className="in" value={names[p.code] ?? ""} onChange={(e) => setNames({ ...names, [p.code]: e.target.value })} /></div>)}</div>}
          {edit === "vat" && <div className="fld"><label htmlFor="vat">VAT %</label><input id="vat" className="in" inputMode="decimal" value={vat} onChange={(e) => setVat(e.target.value)} /></div>}
          {edit === "units" && <div className="fld"><label htmlFor="units">Units</label><input id="units" className="in" value={units} onChange={(e) => setUnits(e.target.value)} /></div>}
          <DialogFooter><button className="btn" type="button" onClick={() => setEdit(null)}>Cancel</button><button className="btn pri" type="button" onClick={async () => {
            if (edit === "lists") return saveLists();
            if (edit === "vat") await onSave({ vat_rate: Number(vat) }, "VAT rate saved");
            if (edit === "units") await onSave({ units: units.split(",").map((u) => u.trim()).filter(Boolean) }, "Units saved");
            setEdit(null);
          }}>Save</button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Template({ s, onSave, onDone }: { s: S; onSave: (p: Partial<Company>, msg?: string) => Promise<void>; onDone: () => Promise<unknown> }) {
  const [next, setNext] = useState(s.next_number);
  const [footer, setFooter] = useState(s.company.notes);
  const [words, setWords] = useState(s.company.show_words !== false);
  async function save() {
    try {
      if (Number(next) !== Number(s.next_number)) await api.invSettings.setNextNumber({ next: Number(next) });
      await onSave({ notes: footer, show_words: words }, "Invoice template saved");
      await onDone();
    } catch (e) { err(e); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Invoice template</h3></div>
      <div className="stack" style={{ gap: 12 }}>
        <div className="row"><div className="fld" style={{ flex: "1 1 100px" }}><label htmlFor="iv1">Prefix</label><input className="in" id="iv1" value={s.prefix} readOnly title="The prefix follows the year." /></div><div className="fld" style={{ flex: "1 1 100px" }}><label htmlFor="iv2">Next number</label><input className="in" id="iv2" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value)} /></div></div>
        <div className="fld"><label htmlFor="iv3">Footer note</label><textarea className="in" id="iv3" rows={3} value={footer} onChange={(e) => setFooter(e.target.value)} /></div>
        <label className="tg"><input type="checkbox" checked={words} onChange={(e) => setWords(e.target.checked)} /> Show amount in words</label>
        <button className="btn nv" type="button" onClick={save}>Save template</button>
      </div>
    </div>
  );
}

export function CompanyForm({ company, onSave }: { company: Company; onSave: (p: Partial<Company>, msg?: string) => Promise<void> }) {
  const [f, setF] = useState(company);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof Company) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === "vat_rate" || k === "discount_limit_pct" ? Number(e.target.value) : e.target.value });
  async function logo(file?: File) {
    if (!file) return;
    try { const r = await api.media.upload(file, { bucket: "cms-media" }); setF((x) => ({ ...x, logo_url: r.url })); toast.success("Logo uploaded. Save to keep it."); } catch (e) { err(e); }
  }
  const fld = (k: keyof Company, label: string, extra: { inputMode?: "decimal" | "numeric"; type?: string } = {}) => (
    <div className="fld" style={{ flex: "1 1 220px" }}><label htmlFor={`co-${k}`}>{label}</label><input id={`co-${k}`} className="in" value={String(f[k] ?? "")} onChange={set(k)} {...extra} /></div>
  );
  return (
    <div className="card">
      <div className="ch"><h3>Company settings</h3><span className="muted">Printed on invoices</span></div>
      <div className="stack" style={{ gap: 12 }}>
        <div className="row" style={{ flexWrap: "wrap" }}>{fld("legal_name", "Legal name")}{fld("bin", "BIN")}</div>
        {fld("address", "Address")}
        <div className="row" style={{ flexWrap: "wrap" }}>{fld("phone", "Phone")}{fld("email", "Email", { type: "email" })}{fld("website", "Website")}</div>
        <div className="row" style={{ flexWrap: "wrap" }}>
          {fld("vat_rate", "VAT %", { inputMode: "decimal" })}
          <div className="fld" style={{ flex: "1 1 220px" }}><label htmlFor="co-cost">Cost method</label><select id="co-cost" className="in" value={f.cost_method ?? "Weighted average"} onChange={(e) => setF({ ...f, cost_method: e.target.value as "Weighted average" })}><option>Weighted average</option></select></div>
          {fld("discount_limit_pct", "Cashier discount limit %", { inputMode: "decimal" })}
        </div>
        <div className="row" style={{ alignItems: "center", gap: 14 }}>
          {f.logo_url ? <img src={f.logo_url} alt="Company logo" style={{ height: 48, borderRadius: 8, border: "1px solid var(--line)" }} /> : <div className="av r">UH</div>}
          <button className="btn sm" type="button" onClick={() => fileRef.current?.click()}>Upload logo</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => logo(e.target.files?.[0])} />
        </div>
        <button className="btn nv" type="button" disabled={busy} onClick={async () => { setBusy(true); await onSave(f, "Company settings saved"); setBusy(false); }}>Save company settings</button>
      </div>
    </div>
  );
}

function DemoData() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  async function exportJson() {
    try { const r = await api.system.exportData(); const url = URL.createObjectURL(new Blob([r.json], { type: "application/json" })); const a = document.createElement("a"); a.href = url; a.download = `uh-demo-data-${new Date().toISOString().slice(0, 10)}.json`; a.click(); URL.revokeObjectURL(url); } catch (e) { err(e); }
  }
  async function importJson(file?: File) {
    if (!file) return;
    try { await api.system.importData({ json: await file.text() }); toast.success("Data imported. Reloading…"); setTimeout(() => window.location.reload(), 600); } catch (e) { err(e); }
  }
  async function reset() {
    try { await api.system.resetDemo(); toast.success("Demo data restored. Please sign in again."); setTimeout(() => window.location.assign("/admin/login"), 600); } catch (e) { err(e); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>{LIVE ? "Data backup" : "Demo data"}</h3><span className="b b-gray">Admin only</span></div>
      <p className="muted">{LIVE ? "Download a JSON copy of all records (passwords are never included). For a full backup also use cPanel Backup or phpMyAdmin." : "Everything here lives in this browser. Export a copy before trying something risky."}</p>
      <div className="row" style={{ flexWrap: "wrap", gap: 10, marginTop: 14 }}>
        <button className="btn" type="button" onClick={exportJson}>Export data (JSON)</button>
        {!LIVE && <button className="btn" type="button" onClick={() => fileRef.current?.click()}>Import data (JSON)</button>}
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => importJson(e.target.files?.[0])} />
        {!LIVE && <button className="btn pri" type="button" onClick={() => setConfirm(true)}>Reset demo data</button>}
      </div>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reset demo data?</DialogTitle><DialogDescription>All sales, stock changes, website edits and new users made in this browser are replaced by the original sample data. You will be signed out.</DialogDescription></DialogHeader>
          <DialogFooter><button className="btn" type="button" onClick={() => setConfirm(false)}>Cancel</button><button className="btn pri" type="button" onClick={reset}>Reset</button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function InviteDialog({ branches, warehouses, onClose, onDone }: { branches: { id: string; name: string }[]; warehouses: { id: string; name: string }[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState({ full_name: "", email: "", branch_id: branches[0]?.id ?? "", warehouse_id: warehouses[0]?.id ?? "", roles: ["cashier"] as AppRole[] });
  const [result, setResult] = useState<{ email: string; temp: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!f.full_name.trim() || !/^\S+@\S+\.\S+$/.test(f.email)) { toast.error("Enter a name and a valid email."); return; }
    if (!f.roles.length) { toast.error("Choose at least one role."); return; }
    setBusy(true);
    try { const r = await api.users.invite({ ...f, warehouse_id: f.warehouse_id || undefined }); setResult({ email: r.user.email, temp: r.temp_password }); await onDone(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  const toggle = (r: AppRole) => setF({ ...f, roles: f.roles.includes(r) ? f.roles.filter((x) => x !== r) : [...f.roles, r] });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {result ? (
          <>
            <DialogHeader><DialogTitle>User invited</DialogTitle><DialogDescription>Share this temporary password with {result.email}. It is shown only once.</DialogDescription></DialogHeader>
            <div className="kv"><div><small>Temporary password</small><b style={{ fontFamily: "monospace", fontSize: 18 }}>{result.temp}</b></div></div>
            <DialogFooter><button className="btn" type="button" onClick={() => { void navigator.clipboard?.writeText(result.temp); toast.success("Copied"); }}>Copy</button><button className="btn pri" type="button" onClick={onClose}>Done</button></DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader><DialogTitle>Invite user</DialogTitle><DialogDescription>Choose their branch, warehouse and roles.</DialogDescription></DialogHeader>
            <div className="stack" style={{ gap: 12 }}>
              <div className="fld"><label htmlFor="iu-n">Full name</label><input id="iu-n" className="in" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
              <div className="fld"><label htmlFor="iu-e">Email</label><input id="iu-e" className="in" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
              <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="iu-b">Branch</label><select id="iu-b" className="in" value={f.branch_id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
                <div className="fld" style={{ flex: 1 }}><label htmlFor="iu-w">Warehouse</label><select id="iu-w" className="in" value={f.warehouse_id} onChange={(e) => setF({ ...f, warehouse_id: e.target.value })}><option value="">None</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div></div>
              <fieldset><legend className="lbl" style={{ marginBottom: 6 }}>Roles</legend>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>{(Object.keys(ROLE_LABEL) as AppRole[]).map((r) => <label className="tg" key={r}><input type="checkbox" checked={f.roles.includes(r)} onChange={() => toggle(r)} /> {ROLE_LABEL[r]}</label>)}</div>
              </fieldset>
            </div>
            <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Invite</button></DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
