import { useState } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/api";
import type { Employee, EmpDoc } from "@/api/mock/hr";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err, initials } from "@/components/inventory/shared";
import { Header, Failed, Loading, bdt, iso } from "@/components/accounts/common";
import { grossSalary } from "@/lib/rules/payroll";

type Form = {
  id?: string; full_name: string; phone: string; email: string; address: string; nid: string; dob: string; gender: "" | "Male" | "Female" | "Other";
  designation: string; department: string; branch_id: string; join_date: string; employment: Employee["employment"]; status: Employee["status"]; left_date: string;
  basic: string; house_rent: string; medical: string; transport: string; other_allowance: string; fixed_deduction: string;
  docs: EmpDoc[];
  pay_method: Employee["pay_method"]; bank_name: string; bank_account: string; emergency_name: string; emergency_phone: string; user_id: string; notes: string;
};
const blank = (): Form => ({
  full_name: "", phone: "", email: "", address: "", nid: "", dob: "", gender: "", designation: "", department: "", branch_id: "", join_date: iso(new Date()), employment: "Full time", status: "Active", left_date: "",
  basic: "", house_rent: "", medical: "", transport: "", other_allowance: "", fixed_deduction: "", docs: [], pay_method: "Cash", bank_name: "", bank_account: "", emergency_name: "", emergency_phone: "", user_id: "", notes: "",
});
const fromEmployee = (e: Employee): Form => ({
  id: e.id, full_name: e.full_name, phone: e.phone, email: e.email ?? "", address: e.address ?? "", nid: e.nid ?? "", dob: e.dob ?? "", gender: e.gender ?? "", designation: e.designation, department: e.department, branch_id: e.branch_id ?? "",
  join_date: e.join_date, employment: e.employment, status: e.status, left_date: e.left_date ?? "", basic: String(e.salary.basic), house_rent: String(e.salary.house_rent), medical: String(e.salary.medical), transport: String(e.salary.transport),
  other_allowance: String(e.salary.other_allowance), fixed_deduction: String(e.salary.fixed_deduction), docs: e.docs ?? [], pay_method: e.pay_method, bank_name: e.bank_name ?? "", bank_account: e.bank_account ?? "", emergency_name: e.emergency_name ?? "", emergency_phone: e.emergency_phone ?? "", user_id: e.user_id ?? "", notes: e.notes ?? "",
});
const n = (s: string) => Number(s) || 0;
const salaryOf = (f: Form) => ({ basic: n(f.basic), house_rent: n(f.house_rent), medical: n(f.medical), transport: n(f.transport), other_allowance: n(f.other_allowance), fixed_deduction: n(f.fixed_deduction) });
const statusTone = (s: string) => (s === "Active" ? "b-ok" : s === "On leave" ? "b-warn" : "b-gray");

export function EmployeesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [adv, setAdv] = useState(false);
  const advList = useQuery({ queryKey: ["hr", "advances"], queryFn: () => api.advances.list() });
  const list = useQuery({ queryKey: ["hr", "employees", search, status], queryFn: () => api.employees.list({ q: search, status }), placeholderData: keepPreviousData });
  const meta = useQuery({ queryKey: ["hr", "meta"], queryFn: () => api.employees.meta(), staleTime: 60_000 });
  const rows = list.data ?? [];
  const payroll = rows.filter((r) => r.status === "Active").reduce((a, r) => a + r.gross, 0);

  const save = useMutation({
    mutationFn: (f: Form) => api.employees.save({
      ...(f.id ? { id: f.id } : {}), full_name: f.full_name, phone: f.phone, email: f.email || undefined, address: f.address || undefined, nid: f.nid || undefined, dob: f.dob || undefined, gender: f.gender || undefined,
      designation: f.designation, department: f.department, branch_id: f.branch_id || undefined, join_date: f.join_date, employment: f.employment, status: f.status, left_date: f.left_date || undefined,
      salary: salaryOf(f), pay_method: f.pay_method, bank_name: f.bank_name || undefined, bank_account: f.bank_account || undefined, emergency_name: f.emergency_name || undefined, emergency_phone: f.emergency_phone || undefined,
      user_id: f.user_id || undefined, notes: f.notes || undefined, docs: f.docs,
    }),
    onSuccess: async () => { toast.success("Employee saved"); setForm(null); await qc.invalidateQueries({ queryKey: ["hr"] }); },
    onError: err,
  });
  const remove = async (f: Form) => {
    if (!f.id || !window.confirm(`Delete ${f.full_name}? This cannot be undone.`)) return;
    try { await api.employees.remove({ id: f.id }); toast.success("Employee deleted"); setForm(null); await qc.invalidateQueries({ queryKey: ["hr"] }); } catch (e) { err(e); }
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const Field = ({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) => <label className="fld" style={wide ? { gridColumn: "1 / -1" } : undefined}><span>{label}</span>{children}</label>;
  const f = form;

  return (
    <>
      <Header eyebrow="People" title="Employees" text="Everyone who works for you, with their pay. Salary details are private to Accounts and Admin.">
        <button className="btn" type="button" onClick={() => setAdv(true)}>Give advance</button>
        <button className="btn pri" type="button" onClick={() => setForm(blank())}><Plus size={15} /> Add employee</button>
      </Header>
      <section className="g3">
        <div className="card kpi"><div className="l">Working now</div><div className="v">{rows.filter((r) => r.status === "Active").length}</div><div className="d">of {rows.length} listed</div></div>
        <div className="card kpi"><div className="l">Monthly salary (before cuts)</div><div className="v" style={{ fontSize: 26 }}>{bdt(payroll)}</div><div className="d">Active staff, basic + allowances</div></div>
        <div className="card kpi"><div className="l">Monthly salary sheet</div><div className="v" style={{ fontSize: 20 }}>Accounts → Salary sheet</div><div className="d">Create it once a month from this list</div></div>
      </section>
      <div className="row" style={{ gap: 8, margin: "16px 0", flexWrap: "wrap" }}>
        <input className="in" type="search" placeholder="Search name, job, phone…" aria-label="Search employees" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 300 }} />
        <select className="in" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 180 }}><option value="">All</option><option>Active</option><option>On leave</option><option>Left</option></select>
      </div>
      {list.isError && <Failed error={list.error} />}
      {!list.data ? <Loading /> : (
        <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr><th>Employee</th><th>Job</th><th>Phone</th><th>Joined</th><th className="num">Monthly salary</th><th>Status</th></tr></thead>
          <tbody>{rows.map((e) => (
            <tr key={e.id} onClick={() => setForm(fromEmployee(e))} style={{ cursor: "pointer" }}>
              <td><div className="who"><div className="av">{initials(e.full_name)}</div><div><b>{e.full_name}</b><small>{e.code}</small></div></div></td>
              <td>{e.designation}<small style={{ display: "block" }} className="muted">{e.department}</small></td><td>{e.phone}</td><td>{e.join_date}</td>
              <td className="num">{bdt(e.gross)}</td><td><span className={`b ${statusTone(e.status)}`}>{e.status}</span></td>
            </tr>
          ))}{!rows.length && <tr><td colSpan={6} className="muted">No employees yet. Click “Add employee”.</td></tr>}</tbody></table></div></div>
      )}

      {advList.data && advList.data.rows.length > 0 && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="ch"><h3>Advances given to staff</h3><span className="muted">Still to take back: <b>{bdt(advList.data.total_outstanding)}</b> · it is added to the salary sheet at month end</span></div>
          <div className="scroll"><table className="tbl tight"><thead><tr><th>Employee</th><th>Date</th><th>Paid by</th><th className="num">Given</th><th className="num">Taken back</th><th className="num">Balance</th><th /></tr></thead>
            <tbody>{advList.data.rows.slice(0, 15).map((a) => <tr key={a.id}><td><b>{a.name}</b>{a.note && <small style={{ display: "block" }} className="muted">{a.note}</small>}</td><td>{a.date}</td><td>{a.method}</td><td className="num">{bdt(a.amount)}</td><td className="num">{bdt(a.repaid)}</td><td className="num"><b>{bdt(a.balance)}</b></td><td>{a.repaid === 0 && <button className="lnk" type="button" onClick={async () => { if (!window.confirm("Delete this advance?")) return; try { await api.advances.remove({ id: a.id }); await qc.invalidateQueries({ queryKey: ["hr"] }); } catch (e) { err(e); } }}>Delete</button>}</td></tr>)}</tbody></table></div>
        </section>
      )}
      {adv && <AdvanceDialog employees={rows.filter((r) => r.status !== "Left")} onClose={() => setAdv(false)} onDone={() => qc.invalidateQueries({ queryKey: ["hr"] })} />}

      {f && (
        <Dialog open onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent style={{ maxWidth: 760, maxHeight: "92vh", overflowY: "auto" }}>
            <DialogHeader><DialogTitle>{f.id ? `Edit ${f.full_name}` : "Add employee"}</DialogTitle><DialogDescription>Fill what you know. Name, phone, job, joining date and basic salary are needed.</DialogDescription></DialogHeader>
            <h4 style={{ margin: "8px 0 4px" }}>1. About the person</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
              <Field label="Full name *"><input className="in" value={f.full_name} onChange={(e) => set("full_name", e.target.value)} autoFocus /></Field>
              <Field label="Phone *"><input className="in" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
              <Field label="Email"><input className="in" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
              <Field label="NID / ID number"><input className="in" value={f.nid} onChange={(e) => set("nid", e.target.value)} /></Field>
              <Field label="Date of birth"><input className="in" type="date" value={f.dob} onChange={(e) => set("dob", e.target.value)} /></Field>
              <Field label="Gender"><select className="in" value={f.gender} onChange={(e) => set("gender", e.target.value as Form["gender"])}><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></select></Field>
              <Field label="Address" wide><input className="in" value={f.address} onChange={(e) => set("address", e.target.value)} /></Field>
              <Field label="Emergency contact name"><input className="in" value={f.emergency_name} onChange={(e) => set("emergency_name", e.target.value)} /></Field>
              <Field label="Emergency contact phone"><input className="in" value={f.emergency_phone} onChange={(e) => set("emergency_phone", e.target.value)} /></Field>
            </div>
            <h4 style={{ margin: "14px 0 4px" }}>2. Job</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
              <Field label="Job title *"><input className="in" list="designations" value={f.designation} onChange={(e) => set("designation", e.target.value)} /><datalist id="designations">{meta.data?.designations.map((d) => <option key={d} value={d} />)}</datalist></Field>
              <Field label="Department"><input className="in" list="departments" value={f.department} onChange={(e) => set("department", e.target.value)} /><datalist id="departments">{meta.data?.departments.map((d) => <option key={d} value={d} />)}</datalist></Field>
              <Field label="Office"><select className="in" value={f.branch_id} onChange={(e) => set("branch_id", e.target.value)}><option value="">—</option>{meta.data?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
              <Field label="Joining date *"><input className="in" type="date" value={f.join_date} onChange={(e) => set("join_date", e.target.value)} /></Field>
              <Field label="Type"><select className="in" value={f.employment} onChange={(e) => set("employment", e.target.value as Form["employment"])}><option>Full time</option><option>Part time</option><option>Contract</option></select></Field>
              <Field label="Status"><select className="in" value={f.status} onChange={(e) => set("status", e.target.value as Form["status"])}><option>Active</option><option>On leave</option><option>Left</option></select></Field>
              {f.status === "Left" && <Field label="Last working day"><input className="in" type="date" value={f.left_date} onChange={(e) => set("left_date", e.target.value)} /></Field>}
              <Field label="Login account (optional)"><select className="in" value={f.user_id} onChange={(e) => set("user_id", e.target.value)}><option value="">No login</option>{meta.data?.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
            </div>
            <h4 style={{ margin: "14px 0 4px" }}>3. Salary (per month)</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 10 }}>
              <Field label="Basic salary *"><input className="in" inputMode="decimal" value={f.basic} onChange={(e) => set("basic", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              <Field label="House rent"><input className="in" inputMode="decimal" value={f.house_rent} onChange={(e) => set("house_rent", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              <Field label="Medical"><input className="in" inputMode="decimal" value={f.medical} onChange={(e) => set("medical", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              <Field label="Transport"><input className="in" inputMode="decimal" value={f.transport} onChange={(e) => set("transport", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              <Field label="Other allowance"><input className="in" inputMode="decimal" value={f.other_allowance} onChange={(e) => set("other_allowance", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
              <Field label="Fixed cut every month"><input className="in" inputMode="decimal" value={f.fixed_deduction} onChange={(e) => set("fixed_deduction", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
            </div>
            <div className="row" style={{ gap: 12, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={() => { const b = n(f.basic); setForm({ ...f, house_rent: String(Math.round(b * 0.4)), medical: String(Math.round(b * 0.1)), transport: String(Math.round(b * 0.1)) }); }}>Fill allowances from basic (rent 40%, medical 10%, transport 10%)</button>
              <b>Monthly total: {bdt(grossSalary(salaryOf(f)))}</b>
            </div>
            <h4 style={{ margin: "14px 0 4px" }}>4. Documents</h4>
            <DocSlots docs={f.docs} onChange={(docs) => set("docs", docs)} />
            <h4 style={{ margin: "14px 0 4px" }}>5. How you pay</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 10 }}>
              <Field label="Pay by"><select className="in" value={f.pay_method} onChange={(e) => set("pay_method", e.target.value as Form["pay_method"])}><option>Cash</option><option>Bank</option><option>bKash</option><option>Nagad</option></select></Field>
              <Field label="Bank name"><input className="in" value={f.bank_name} onChange={(e) => set("bank_name", e.target.value)} /></Field>
              <Field label="Account / wallet number"><input className="in" value={f.bank_account} onChange={(e) => set("bank_account", e.target.value)} /></Field>
              <Field label="Notes" wide><input className="in" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
            </div>
            <DialogFooter style={{ marginTop: 14 }}>
              {f.id && <button className="btn" type="button" onClick={() => remove(f)} style={{ marginRight: "auto" }}>Delete</button>}
              <button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button>
              <button className="btn pri" type="button" disabled={save.isPending} onClick={() => save.mutate(f)}>{save.isPending ? "Saving…" : "Save employee"}</button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

const DOC_SLOTS: { kind: EmpDoc["kind"]; label: string; accept: string; multi?: boolean }[] = [
  { kind: "Photo", label: "Photo", accept: "image/*" },
  { kind: "CV", label: "CV (PDF or picture)", accept: ".pdf,image/*" },
  { kind: "NID", label: "NID card", accept: ".pdf,image/*" },
  { kind: "Certificate", label: "Certificates", accept: ".pdf,image/*", multi: true },
];

function DocSlots({ docs, onChange }: { docs: EmpDoc[]; onChange: (d: EmpDoc[]) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  async function add(kind: EmpDoc["kind"], multi: boolean | undefined, file?: File) {
    if (!file) return;
    setBusy(kind);
    try {
      const m = await api.media.upload(file, { bucket: "documents" });
      const d: EmpDoc = { id: `ed-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, name: file.name, url: m.url ?? "", at: new Date().toISOString() };
      onChange([...(multi ? docs : docs.filter((x) => x.kind !== kind)), d]);
    } catch (e) { err(e); } finally { setBusy(null); }
  }
  async function view(url: string) { const u = await api.media.resolve({ url }); if (u) window.open(u, "_blank"); else toast.info("This file is not stored."); }
  return (
    <div className="doc-slots">
      {DOC_SLOTS.map((s) => {
        const mine = docs.filter((d) => d.kind === s.kind);
        return (
          <div key={s.kind} className="doc-slot">
            <b>{s.label}</b>
            {mine.map((d) => <div key={d.id} className="doc-file"><button type="button" className="lnk" onClick={() => view(d.url)} title={d.name}>{d.name}</button><button type="button" className="lnk" aria-label={`Remove ${d.name}`} onClick={() => onChange(docs.filter((x) => x.id !== d.id))}>×</button></div>)}
            <label className="btn sm" style={{ cursor: "pointer" }}>{busy === s.kind ? "Uploading…" : mine.length && !s.multi ? "Replace" : "+ Attach"}<input type="file" hidden accept={s.accept} onChange={(e) => { void add(s.kind, s.multi, e.target.files?.[0]); e.target.value = ""; }} /></label>
          </div>
        );
      })}
    </div>
  );
}

function AdvanceDialog({ employees, onClose, onDone }: { employees: { id: string; full_name: string; code: string }[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [emp, setEmp] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(iso(new Date()));
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { const r = await api.advances.give({ employee_id: emp, amount: Number(amount), date, method, ...(note.trim() ? { note: note.trim() } : {}) }); toast.success(`Advance saved. Balance to take back: BDT ${r.balance}`); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="uh-dlg sm:max-w-[480px]">
        <DialogHeader><DialogTitle>Give salary advance</DialogTitle><DialogDescription>The money is taken back from this person's salary at month end. You can change the amount on the salary sheet.</DialogDescription></DialogHeader>
        <div style={{ display: "grid", gap: 12 }}>
          <label className="fld"><span>Employee</span><select className="in" value={emp} onChange={(e) => setEmp(e.target.value)}><option value="">Choose…</option>{employees.map((e) => <option key={e.id} value={e.id}>{e.full_name} · {e.code}</option>)}</select></label>
          <label className="fld"><span>Amount (BDT)</span><input className="in" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} /></label>
          <label className="fld"><span>Date</span><input className="in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="fld"><span>Paid by</span><select className="in" value={method} onChange={(e) => setMethod(e.target.value)}><option>Cash</option><option>Bank</option><option>bKash</option><option>Nagad</option></select></label>
          <label className="fld"><span>Note</span><input className="in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
        </div>
        <DialogFooter className="uh-dlg-foot"><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy || !emp || !(Number(amount) > 0)} onClick={save}>Save advance</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
