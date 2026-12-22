import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { commissionAmount } from "@/lib/rules/commission";

export type CommRow = { id?: string; employee_id: string; percent: string };
type Emp = { id: string; name: string; designation: string };

/** Rows of "employee + % of project value". Admin only. */
export function CommissionRows({ employees, rows, onChange, value, lockedIds = [] }: { employees: Emp[]; rows: CommRow[]; onChange: (r: CommRow[]) => void; value: number; lockedIds?: string[] }) {
  const set = (i: number, patch: Partial<CommRow>) => onChange(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <div className="stack" style={{ gap: 8 }}>
      {rows.map((r, i) => {
        const locked = !!r.id && lockedIds.includes(r.id);
        const amt = commissionAmount(value, Number(r.percent) || 0);
        return (
          <div key={r.id ?? i} className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select className="in" style={{ flex: "2 1 180px" }} aria-label="Employee" value={r.employee_id} disabled={locked} onChange={(e) => set(i, { employee_id: e.target.value })}>
              <option value="">Choose employee…</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.designation}</option>)}
            </select>
            <input className="in" style={{ width: 90 }} inputMode="decimal" aria-label="Commission percent" placeholder="%" value={r.percent} disabled={locked} onChange={(e) => set(i, { percent: e.target.value.replace(/[^\d.]/g, "") })} />
            <span className="muted" style={{ minWidth: 90 }}>{amt ? `= BDT ${amt.toLocaleString("en-IN")}` : ""}</span>
            {locked ? <span className="b b-ok">Paid</span> : <button className="lnk" type="button" onClick={() => onChange(rows.filter((_, k) => k !== i))}>Remove</button>}
          </div>
        );
      })}
      <div><button className="btn sm" type="button" onClick={() => onChange([...rows, { employee_id: "", percent: "" }])}>+ Add person</button></div>
      {!employees.length && <small className="muted">No employees yet. Add them in Employees first.</small>}
    </div>
  );
}

export const toPayload = (rows: CommRow[]) => rows.filter((r) => r.employee_id).map((r) => ({ ...(r.id ? { id: r.id } : {}), employee_id: r.employee_id, percent: Number(r.percent) }));

export function EditCommissionDialog({ project, employees, onClose, onDone }: { project: { id: string; number: string; commission_base: number; commissions: { id: string; employee_id: string; percent: number; state: string }[] }; employees: Emp[]; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [rows, setRows] = useState<CommRow[]>(project.commissions.map((c) => ({ id: c.id, employee_id: c.employee_id, percent: String(c.percent) })));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try { await api.projects.setCommissions({ id: project.id, commissions: toPayload(rows) }); toast.success("Commission saved"); await onDone(); onClose(); } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Commission · {project.number}</DialogTitle><DialogDescription>Percent of the project profit after costs (profit now: BDT {project.commission_base.toLocaleString("en-IN")}). It goes on the salary sheet once the project is completed.</DialogDescription></DialogHeader>
        <CommissionRows employees={employees} rows={rows} onChange={setRows} value={project.commission_base} lockedIds={project.commissions.filter((c) => c.state.startsWith("Paid")).map((c) => c.id)} />
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
