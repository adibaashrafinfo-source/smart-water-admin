import { useState } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { api } from "@/api";
import { lakhCr } from "@/lib/rules/crm";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Benefit } from "@/components/inventory/ProductsPage";
import { err, initials } from "@/components/inventory/shared";

type F = { industry?: string | undefined; branch?: string | undefined; owner?: string | undefined; amc?: string | undefined; q?: string | undefined };

export function CustomersPage() {
  const [f, setF] = useState<F>({});
  const { data } = useSuspenseQuery({ queryKey: ["crm", "customers", f], queryFn: () => api.customers.list(f) });
  const [add, setAdd] = useState(false);
  const navigate = useNavigate();
  const sel = (k: keyof F, label: string, opts: { v: string; l: string }[]) => (
    <select className="btn" aria-label={label} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value || undefined })}><option value="">{label}: All</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
  );
  async function exportCsv() {
    try { const csv = await api.customers.exportCsv(); const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); const a = document.createElement("a"); a.href = url; a.download = "uh-customers.csv"; a.click(); URL.revokeObjectURL(url); } catch (e) { err(e); }
  }
  return (
    <>
      <div className="ph">
        <div><div className="eyebrow">04 · Customers &amp; Contacts</div><h1>Customers</h1><p>Every company you sell to, with owner, lifetime value, open quotations and the next service due.</p></div>
        <div className="acts"><button className="btn" type="button" onClick={exportCsv}>Export</button>{data.can_edit && <button className="btn pri" type="button" onClick={() => setAdd(true)}>+ New customer</button>}</div>
      </div>
      <div className="row">
        <input className="in" style={{ flex: "1 1 220px", maxWidth: 320 }} placeholder="Search by name" aria-label="Search customers" value={f.q ?? ""} onChange={(e) => setF({ ...f, q: e.target.value || undefined })} />
        {sel("industry", "Industry", data.industries.map((x) => ({ v: x, l: x })))}
        {sel("branch", "Branch", data.branches.map((b) => ({ v: b.id, l: b.name })))}
        {sel("owner", "Owner", data.owners.map((o) => ({ v: o.id, l: o.name })))}
        {sel("amc", "AMC", ["Active", "Expired", "None"].map((x) => ({ v: x, l: x })))}
      </div>
      <section className="card">
        <div className="scroll">
          <table className="tbl tight" style={{ minWidth: 900 }}>
            <thead><tr><th>Customer</th><th>Industry</th><th>Branch</th><th>Account owner</th><th className="num">Lifetime value</th><th className="num">Open quotations</th><th>Next service</th><th>Status</th></tr></thead>
            <tbody>{data.rows.map((c, i) => (
              <tr key={c.id} style={{ cursor: "pointer" }} onClick={() => navigate({ to: "/admin/crm/customers/$id", params: { id: c.id } })}>
                <td><div className="who"><div className={`av ${["r", "", "t"][i % 3]}`}>{initials(c.name)}</div><div><Link to="/admin/crm/customers/$id" params={{ id: c.id }} onClick={(e) => e.stopPropagation()}><b>{c.name}</b></Link><small>{c.city}</small></div></div></td>
                <td>{c.industry}</td><td>{c.branch_name}</td><td>{c.owner_name}</td><td className="num">{c.lifetime ? lakhCr(c.lifetime) : "0"}</td><td className="num">{c.open_quotes}</td>
                <td>{c.next_service ? <span className={`b ${c.next_service.days <= 14 ? "b-warn" : "b-gray"}`}>{c.next_service.title} · {c.next_service.days < 0 ? "late" : `${c.next_service.days} d`}</span> : <span className="muted">None</span>}</td>
                <td><span className={`b ${c.status === "Active" ? "b-ok" : c.status === "Prospect" ? "b-teal" : "b-gray"}`}>{c.status}</span>{c.amc === "Active" && <span className="b b-warn" style={{ marginLeft: 6 }}>AMC</span>}</td>
              </tr>
            ))}
            {!data.rows.length && <tr><td colSpan={8} className="muted" style={{ textAlign: "center", padding: 24 }}>No customers match.</td></tr>}</tbody>
          </table>
        </div>
      </section>
      <Benefit title="Know every customer completely" items={[["Full history in one place", "Anyone in the team can continue the conversation."], ["Staff-proof records", "History stays even when a salesperson leaves."], ["Installed equipment list", "Know which spare parts each client will need."], ["Upsell with confidence", "See lifetime value and past purchases before every call."]]} />
      {add && <NewCustomer industries={data.industries} branches={data.branches} owners={data.owners} onClose={() => setAdd(false)} />}
    </>
  );
}

function NewCustomer({ industries, branches, owners, onClose }: { industries: string[]; branches: { id: string; name: string }[]; owners: { id: string; name: string }[]; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [v, setV] = useState({ name: "", industry: industries[0] ?? "Other", branch_id: branches[0]?.id ?? "br-dhk", phone: "", email: "", city: "", owner_id: "" });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  async function save() {
    setBusy(true);
    try { const r = await api.customers.create(v); toast.success(`${v.name} added`); await client.invalidateQueries({ queryKey: ["crm"] }); onClose(); navigate({ to: "/admin/crm/customers/$id", params: { id: r.id } }); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New customer</DialogTitle><DialogDescription>Also available at POS and in sales.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="nc-n">Company name</label><input id="nc-n" className="in" value={v.name} onChange={set("name")} /></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="nc-i">Industry</label><input id="nc-i" className="in" list="nc-ind" value={v.industry} onChange={set("industry")} /><datalist id="nc-ind">{industries.map((x) => <option key={x} value={x} />)}</datalist></div>
            <div className="fld" style={{ flex: 1 }}><label htmlFor="nc-b">Branch</label><select id="nc-b" className="in" value={v.branch_id} onChange={set("branch_id")}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="nc-p">Phone</label><input id="nc-p" className="in" type="tel" value={v.phone} onChange={set("phone")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="nc-e">Email</label><input id="nc-e" className="in" type="email" value={v.email} onChange={set("email")} /></div></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="nc-c">City</label><input id="nc-c" className="in" value={v.city} onChange={set("city")} /></div>
            <div className="fld" style={{ flex: 1 }}><label htmlFor="nc-o">Account owner</label><select id="nc-o" className="in" value={v.owner_id} onChange={set("owner_id")}><option value="">Me</option>{owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save customer</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
