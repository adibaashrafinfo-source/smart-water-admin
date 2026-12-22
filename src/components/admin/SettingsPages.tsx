import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/api";
import type { Company } from "@/api/mock/sales";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { CompanyForm } from "@/components/inventory/InvSettingsPage";
import { Matrix, Master, Activity } from "@/components/crm/SettingsUsersPage";

function Head({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="ph"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{text}</p></div>{action && <div className="acts">{action}</div>}</div>;
}

export function RolesSettingsPage() {
  return <div className="anim-in"><Head eyebrow="02 · Access" title="Roles & Permissions" text="Choose what each role can see and change in every module." /><Matrix /></div>;
}

export function MasterDataPage() {
  const qc = useQueryClient();
  const { data: s } = useSuspenseQuery({ queryKey: ["inventory", "settings"], queryFn: () => api.invSettings.get() });
  async function save(patch: Partial<Company>, msg = "Saved") { try { await api.invSettings.saveCompany(patch); toast.success(msg); await qc.invalidateQueries(); } catch (e) { err(e); } }
  return <div className="anim-in">
    <Head eyebrow="03 · System" title="Company & Master Data" text="Company details printed on documents, and the lists your team picks from." />
    <div className="stack" style={{ gap: 16 }}><CompanyForm company={s.company} onSave={save} /><Master /></div>
  </div>;
}

export function BranchesPage() {
  const qc = useQueryClient();
  const { data: s } = useSuspenseQuery({ queryKey: ["inventory", "settings"], queryFn: () => api.invSettings.get() });
  const [dlg, setDlg] = useState<null | "branch" | "warehouse">(null);
  const [f, setF] = useState({ name: "", code: "", address: "", branch_id: "" });
  const refresh = () => qc.invalidateQueries();
  async function save() {
    try {
      if (dlg === "branch") await api.invSettings.addBranch({ name: f.name, code: f.code, address: f.address });
      else await api.invSettings.addWarehouse({ name: f.name, code: f.code, branch_id: f.branch_id || s.branches[0]?.id || "" });
      toast.success(`${f.name} added`); setDlg(null); setF({ name: "", code: "", address: "", branch_id: "" }); await refresh();
    } catch (e) { err(e); }
  }
  async function toggle(id: string, active: boolean) { try { await api.invSettings.setWarehouseActive({ id, active }); toast.success(active ? "Warehouse turned on" : "Warehouse turned off"); await refresh(); } catch (e) { err(e); } }
  return <div className="anim-in">
    <Head eyebrow="04 · Access" title="Branches & Warehouses" text="Your offices and the stock locations under each one." action={<><button className="btn" type="button" onClick={() => setDlg("branch")}>+ Add branch</button><button className="btn pri" type="button" onClick={() => setDlg("warehouse")}>+ Add warehouse</button></>} />
    <section className="g2">
      {s.branches.map((b) => { const whs = s.warehouses.filter((w) => w.kind === b.name); return (
        <div className="card" key={b.id}>
          <div className="ch"><h3>{b.name}</h3><span className="b b-navy">{whs.length} warehouse{whs.length === 1 ? "" : "s"}</span></div>
          <ul className="rows">{whs.map((w) => <li key={w.id}><div className="g"><b>{w.name}{w.is_default ? " (main)" : ""}</b><small>{w.code} · {w.users} users</small></div>
            <label className="tg"><input type="checkbox" checked={w.is_active} disabled={w.is_default} aria-label={`${w.name} active`} onChange={(e) => toggle(w.id, e.target.checked)} />{w.is_active ? "Active" : "Off"}</label></li>)}
            {!whs.length && <li className="muted">No warehouse yet.</li>}</ul>
        </div>); })}
    </section>
    <Dialog open={!!dlg} onOpenChange={(o) => !o && setDlg(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>{dlg === "branch" ? "Add branch" : "Add warehouse"}</DialogTitle><DialogDescription>{dlg === "branch" ? "A new office for users and reports." : "Stock, transfers and POS can use it straight away."}</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="bw-n">Name</label><input id="bw-n" className="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="fld"><label htmlFor="bw-c">Code</label><input id="bw-c" className="in" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></div>
          {dlg === "branch" ? <div className="fld"><label htmlFor="bw-a">Address</label><input id="bw-a" className="in" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></div>
            : <div className="fld"><label htmlFor="bw-b">Branch</label><select id="bw-b" className="in" value={f.branch_id || s.branches[0]?.id} onChange={(e) => setF({ ...f, branch_id: e.target.value })}>{s.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
        </div>
        <DialogFooter><button className="btn" type="button" onClick={() => setDlg(null)}>Cancel</button><button className="btn pri" type="button" onClick={save}>Save</button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

export function NumberingPage() {
  const qc = useQueryClient();
  const { data: rows } = useSuspenseQuery({ queryKey: ["settings", "numbering"], queryFn: () => api.invSettings.numbering() });
  const [edit, setEdit] = useState<Record<string, string>>({});
  async function save(key: string) {
    try { await api.invSettings.setSeriesNext({ key, next: Number(edit[key]) }); toast.success("Next number saved"); setEdit({ ...edit, [key]: "" }); await qc.invalidateQueries({ queryKey: ["settings", "numbering"] }); } catch (e) { err(e); }
  }
  return <div className="anim-in">
    <Head eyebrow="05 · System" title="Document Numbering" text="Each document type counts up by itself and restarts every year. You can only move a series forward." />
    <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 640 }}>
      <thead><tr><th>Document</th><th>Series</th><th>Last used</th><th>Next number</th><th>Set next</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}><td><b>{r.label}</b></td><td>{r.key}</td><td>{r.last || "—"}</td><td><span className="b b-navy">{r.example}</span></td>
        <td><form className="row" onSubmit={(e) => { e.preventDefault(); void save(r.key); }}><input className="in" type="number" min={r.next} aria-label={`Next ${r.label} number`} placeholder={String(r.next)} value={edit[r.key] ?? ""} onChange={(e) => setEdit({ ...edit, [r.key]: e.target.value })} style={{ width: 100 }} /><button className="btn sm" type="submit" disabled={!edit[r.key]}>Save</button></form></td></tr>)}</tbody>
    </table></div></div>
  </div>;
}

export function ActivityLogPage() {
  return <div className="anim-in"><Head eyebrow="06 · System" title="Activity Log" text="Who changed what, and when." /><Activity /></div>;
}
