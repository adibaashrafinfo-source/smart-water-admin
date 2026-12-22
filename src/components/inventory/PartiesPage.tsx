import { useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { User, Truck, Clock, Download } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/api";
import type { PayMethod } from "@/api/mock/sales";
import type { PartyInput, SupplierInput } from "@/api/mock/sales-ops";
import { formatLakh } from "@/lib/rules/money";
import { shortLakh } from "@/lib/rules/stock";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Benefit } from "./ProductsPage";
import { Bars, err, dayMon, initials, lakh1 } from "./shared";

export const partiesOptions = { queryKey: ["inventory", "parties"], queryFn: () => api.parties.overview() };
const TABS = ["Customers", "Suppliers", "Dealers", "With dues"] as const;
const METHODS: { v: PayMethod; l: string }[] = [{ v: "Bank", l: "Bank transfer" }, { v: "Cash", l: "Cash" }, { v: "bKash", l: "bKash" }, { v: "Nagad", l: "Nagad" }, { v: "Card", l: "Card" }];
const L = (n: number) => (n >= 1e5 ? `${lakh1(n)} L` : formatLakh(n));
const AV = ["r", "", "t"];

export function PartiesPage() {
  const { data } = useSuspenseQuery(partiesOptions);
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: ["inventory"] });
  const [tab, setTab] = useState<(typeof TABS)[number]>("Customers");
  const [sel, setSel] = useState(data.customers.find((c) => c.name.startsWith("Greenfield"))?.id ?? data.customers[0]?.id ?? "");
  const [form, setForm] = useState<"customer" | "supplier" | null>(null);
  const tabs = TABS.filter((t) => t !== "Suppliers" || data.can_see_suppliers);
  const rows = data.customers.filter((c) => tab === "Customers" || (tab === "Dealers" ? c.type === "Dealer" : tab === "With dues" ? c.due > 0 : true));

  return (
    <>
      <div className="ph">
        <div>
          <div className="eyebrow">09 · Customers and Suppliers</div>
          <h1>Who owes you, whom you owe</h1>
          <p>One profile for every customer, dealer and supplier, with ledger, credit limit and payment history.</p>
        </div>
        <div className="acts">
          {data.can_see_suppliers && <button className="btn" type="button" onClick={() => setForm("supplier")}>+ Supplier</button>}
          <button className="btn pri" type="button" onClick={() => setForm("customer")}>+ Customer</button>
        </div>
      </div>

      <section className="g4">
        <div className="card kpi"><div className="l">Customers<span className="ico t-navy"><User className="i" /></span></div><div className="v">{data.kpi.customers}</div><div className="d">{data.kpi.dealers} dealers</div></div>
        <div className="card kpi"><div className="l">Suppliers<span className="ico t-teal"><Truck className="i" /></span></div><div className="v">{data.kpi.suppliers}</div><div className="d">{data.kpi.overseas} overseas</div></div>
        <div className="card kpi"><div className="l">To collect<span className="ico t-warn"><Clock className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(data.kpi.to_collect)}</div></div>
        {data.kpi.to_pay !== undefined && <div className="card kpi"><div className="l">To pay<span className="ico t-red"><Download className="i" /></span></div><div className="v" style={{ fontSize: 30 }}>BDT {shortLakh(data.kpi.to_pay)}</div></div>}
      </section>

      <div className="tabs" role="tablist">{tabs.map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab${tab === t ? " on" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>

      <section className="split">
        <div className="card wide">
          <div className="ch"><h3>{tab}</h3><span className="muted">Sample data</span></div>
          <div className="scroll">
            {tab === "Suppliers" ? (
              <table className="tbl tight" style={{ minWidth: 640 }}>
                <thead><tr><th>Name</th><th>Type</th><th>Country</th><th className="num">Terms</th><th className="num">Bought</th><th className="num">To pay</th></tr></thead>
                <tbody>{data.suppliers.map((s, i) => (
                  <tr key={s.id}><td><div className="who"><div className={`av ${AV[i % 3]}`}>{initials(s.name)}</div><div><b>{s.name}</b><small>{s.next_due ? `Next due ${dayMon(s.next_due)}` : "Nothing due"}</small></div></div></td>
                    <td><span className={`b ${s.type === "Overseas" ? "b-teal" : "b-gray"}`}>{s.type}</span></td><td>{s.country}</td><td className="num">{s.terms} days</td><td className="num">{L(s.bought)}</td><td className="num">{s.payable ? <span className="b b-warn">{L(s.payable)}</span> : 0}</td></tr>
                ))}</tbody>
              </table>
            ) : (
              <table className="tbl tight" style={{ minWidth: 640 }}>
                <thead><tr><th>Name</th><th>Type</th><th>City</th><th className="num">Total sales</th><th className="num">Due</th><th className="num">Credit limit</th></tr></thead>
                <tbody>{rows.map((c, i) => {
                  const over = c.credit_limit > 0 && c.due > c.credit_limit * 0.3;
                  return (
                    <tr key={c.id} style={{ cursor: "pointer", background: c.id === sel ? "var(--navy-l)" : undefined }} onClick={() => setSel(c.id)}>
                      <td><div className="who"><div className={`av ${AV[i % 3]}`}>{c.is_walk_in ? "WI" : initials(c.name)}</div><div><b>{c.name}</b><small>{c.is_walk_in ? "Cash counter" : c.last_bill ? `Last bill ${dayMon(c.last_bill)}` : "No bills yet"}</small></div></div></td>
                      <td><span className={`b ${c.type === "Dealer" ? "b-teal" : c.type === "Cash" ? "b-gray" : "b-navy"}`}>{c.type}</span></td><td>{c.city}</td>
                      <td className="num">{L(c.total_sales)}</td>
                      <td className="num">{c.due ? <span className={`b ${over ? "b-red" : "b-warn"}`}>{L(c.due)}</span> : 0}</td>
                      <td className="num">{c.credit_limit ? L(c.credit_limit) : "None"}</td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6} className="muted" style={{ textAlign: "center", padding: 24 }}>No customers here.</td></tr>}</tbody>
              </table>
            )}
          </div>
        </div>
        <div className="stack narrow">
          {sel && <Ledger id={sel} />}
          {data.can_receive && <Receive key={sel} customers={data.customers.filter((c) => c.due > 0)} initial={sel} onDone={refresh} />}
        </div>
      </section>

      <section className="g2">
        <div className="card">
          <div className="ch"><h3>Customer dues by age</h3><span className="b b-gray">BDT lakh</span></div>
          <AgingBars rows={data.aging} />
        </div>
        {data.can_see_suppliers && (
          <div className="card">
            <div className="ch"><h3>Suppliers to pay</h3></div>
            <ul className="rows">
              {data.suppliers_to_pay.map((s) => <li key={s.id}><div className="g"><b>{s.name}</b><small>{s.type === "Overseas" ? "Import" : "Local"}{s.next_due ? ` · due ${dayMon(s.next_due)}` : ""}</small></div><b>{L(s.payable)}</b></li>)}
              {!data.suppliers_to_pay.length && <li className="muted">Nothing owed to suppliers.</li>}
            </ul>
          </div>
        )}
      </section>

      <Benefit title="Collect faster and keep good supplier terms" items={[["One profile, full history", "Every invoice, payment and return for each party."], ["Credit limit control", "Warn or block a sale when the limit is crossed."], ["Aging view", "See which dues are 30, 60 and 90 days old."], ["Shared with CRM", "Same customer in sales team and store team records."]]} />

      {form === "customer" && <CustomerDialog onClose={() => setForm(null)} onDone={refresh} />}
      {form === "supplier" && <SupplierDialog onClose={() => setForm(null)} onDone={refresh} />}
    </>
  );
}

function AgingBars({ rows }: { rows: { bucket: string; amount: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <div className="fn">
      {rows.map((r, i) => <div className="r" key={r.bucket}><span>{r.bucket}</span><div className="tr"><i className={i >= 2 ? "rd" : undefined} style={{ width: `${Math.max(2, (r.amount / max) * 100)}%` }} /></div><b className="num">{lakh1(r.amount)}</b></div>)}
    </div>
  );
}

function Ledger({ id }: { id: string }) {
  const { data: l } = useQuery({ queryKey: ["inventory", "ledger", id], queryFn: () => api.parties.ledger({ customer_id: id }) });
  if (!l) return <div className="card"><p className="muted">Loading ledger…</p></div>;
  return (
    <div className="card">
      <div className="ch"><h3>{l.name.replace(/ Ltd\.?$/, "")} · ledger</h3>{l.due > 0 ? <span className="b b-warn">Due {formatLakh(l.due)}</span> : <span className="b b-ok">Clear</span>}</div>
      <div className="kv"><div><small>Total billed</small><b>{L(l.billed)}</b></div><div><small>Total paid</small><b>{L(l.paid)}</b></div></div>
      <ul className="rows" style={{ marginTop: 14, maxHeight: 320, overflowY: "auto" }}>
        {l.entries.slice(0, 12).map((e) => <li key={e.id}><div className="g"><b>{e.title}</b><small>{dayMon(e.at)} · {e.kind === "invoice" ? "invoice" : e.kind === "credit" ? "credit note" : "receipt"}</small></div><b>{e.amount < 0 ? `– ${formatLakh(-e.amount)}` : formatLakh(e.amount)}</b></li>)}
        {!l.entries.length && <li className="muted">No bills yet.</li>}
      </ul>
    </div>
  );
}

function Receive({ customers, initial, onDone }: { customers: { id: string; name: string; due: number }[]; initial: string; onDone: () => Promise<unknown> }) {
  const start = customers.find((c) => c.id === initial) ?? customers.find((c) => c.name.startsWith("Apex")) ?? customers[0];
  const [cid, setCid] = useState(start?.id ?? "");
  const c = customers.find((x) => x.id === cid);
  const [amount, setAmount] = useState(start ? String(start.due) : "");
  const [method, setMethod] = useState<PayMethod>("Bank");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { const r = await api.parties.receivePayment({ customer_id: cid, amount: Number(amount.replace(/,/g, "")), method }); toast.success(`Receipt saved on ${r.invoices.join(", ")}`); await onDone(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <div className="card">
      <div className="ch"><h3>Receive payment</h3></div>
      <div className="stack" style={{ gap: 12 }}>
        <div className="fld"><label htmlFor="rp-c">Customer</label><select id="rp-c" className="in" value={cid} onChange={(e) => { setCid(e.target.value); setAmount(String(customers.find((x) => x.id === e.target.value)?.due ?? "")); }}>{customers.map((x) => <option key={x.id} value={x.id}>{x.name} · due {formatLakh(x.due)}</option>)}</select></div>
        <div className="fld"><label htmlFor="rp-a">Amount</label><input id="rp-a" className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
        <div className="fld"><label htmlFor="rp-m">Method</label><select id="rp-m" className="in" value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{METHODS.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></div>
        <button className="btn nv" type="button" disabled={busy || !c} onClick={save}>Save receipt</button>
      </div>
    </div>
  );
}

function CustomerDialog({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState<PartyInput>({ name: "", customer_type: "Corporate", phone: "", email: "", city: "", address: "", credit_limit: 0 });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.parties.saveCustomer(f); toast.success(`${f.name} added`); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  const set = (k: keyof PartyInput) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === "credit_limit" ? Number(e.target.value) || 0 : e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New customer</DialogTitle><DialogDescription>The same customer is used by POS, sales and CRM.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="c-n">Name</label><input id="c-n" className="in" value={f.name} onChange={set("name")} /></div>
          <div className="fld"><label htmlFor="c-t">Type</label><select id="c-t" className="in" value={f.customer_type} onChange={set("customer_type")}>{["Corporate", "Dealer", "Individual", "Cash"].map((t) => <option key={t}>{t}</option>)}</select></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="c-p">Phone</label><input id="c-p" className="in" value={f.phone} onChange={set("phone")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="c-e">Email</label><input id="c-e" className="in" type="email" value={f.email} onChange={set("email")} /></div></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="c-c">City</label><input id="c-c" className="in" value={f.city} onChange={set("city")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="c-l">Credit limit (BDT)</label><input id="c-l" className="in" inputMode="numeric" value={String(f.credit_limit ?? 0)} onChange={set("credit_limit")} /></div></div>
          <div className="fld"><label htmlFor="c-a">Address</label><input id="c-a" className="in" value={f.address} onChange={set("address")} /></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save customer</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SupplierDialog({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<unknown> }) {
  const [f, setF] = useState<SupplierInput>({ name: "", supplier_type: "Local", country: "", phone: "", email: "", payment_terms_days: 15 });
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.parties.saveSupplier(f); toast.success(`${f.name} added`); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  const set = (k: keyof SupplierInput) => (e: { target: { value: string } }) => setF({ ...f, [k]: k === "payment_terms_days" ? Number(e.target.value) || 0 : e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New supplier</DialogTitle><DialogDescription>Used on purchase orders and supplier payments.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="fld"><label htmlFor="s-n">Name</label><input id="s-n" className="in" value={f.name} onChange={set("name")} /></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="s-t">Type</label><select id="s-t" className="in" value={f.supplier_type} onChange={set("supplier_type")}><option>Local</option><option>Overseas</option></select></div><div className="fld" style={{ flex: 1 }}><label htmlFor="s-c">Country</label><input id="s-c" className="in" value={f.country} onChange={set("country")} /></div></div>
          <div className="row"><div className="fld" style={{ flex: 1 }}><label htmlFor="s-p">Phone</label><input id="s-p" className="in" value={f.phone} onChange={set("phone")} /></div><div className="fld" style={{ flex: 1 }}><label htmlFor="s-d">Payment terms (days)</label><input id="s-d" className="in" inputMode="numeric" value={String(f.payment_terms_days ?? 0)} onChange={set("payment_terms_days")} /></div></div>
          <div className="fld"><label htmlFor="s-e">Email</label><input id="s-e" className="in" type="email" value={f.email} onChange={set("email")} /></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save supplier</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { Bars };
