import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { AlertTriangle, ClipboardList, PackageCheck, Ship, Wallet } from "lucide-react";
import { api } from "@/api";
import { Bars, err } from "@/components/inventory/shared";
import { Failed, Header, Loading, bdt } from "@/components/accounts/common";
import { Steps } from "@/components/common/Easy";

export const flagPill = (flag: string, days?: number) =>
  flag === "late" ? <span className="b b-red">Late {days !== undefined ? `${-days} d` : ""}</span> : flag === "soon" ? <span className="b b-warn">Arrives in {days} d</span> : flag === "done" ? <span className="b b-ok">Delivered</span> : <span className="b b-gray">On time</span>;

export function ProcOverview() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["procurement", "overview"], queryFn: () => api.procurement.overview() });
  const d = q.data;
  const [limit, setLimit] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["procurement"] });
  const decide = async (id: string, approve: boolean) => {
    const note = approve ? "" : window.prompt("Why is it rejected? (optional)") ?? "";
    try { await api.procurement.decidePo({ id, approve, note }); toast.success(approve ? "Order approved" : "Order rejected"); await refresh(); await qc.invalidateQueries({ queryKey: ["inventory"] }); } catch (e) { err(e); }
  };
  const saveLimit = async () => {
    const n = Number(limit);
    if (!(n >= 0)) { toast.error("Enter an amount."); return; }
    try { await api.invSettings.saveCompany({ po_approval_limit: n }); toast.success("Approval limit saved"); setLimit(""); await refresh(); } catch (e) { err(e); }
  };
  return (
    <>
      <Header eyebrow="Procurement" title="Buying at a glance" text="What to approve, what is on the way, and what to pay. Most of your buying is imported, so shipments are on top.">
        <Link className="btn" to="/admin/procurement/requests">+ Purchase request</Link>
        <Link className="btn pri" to="/admin/procurement/shipments">Import shipments</Link>
      </Header>
      <Steps items={["Ask for items (request)", "Admin approves big orders", "Order from the supplier (PO)", "Track the LC and shipment", "Receive the goods"]} />
      {q.isError && <Failed error={q.error} />}
      {!d ? <Loading /> : (
        <>
          <section className="g4">
            <div className="card kpi"><div className="l">Waiting for approval<span className="ico t-warn"><AlertTriangle className="i" /></span></div><div className="v">{d.pending_pos.length + d.pending_requests}</div><div className="d">{d.pending_pos.length} orders · {d.pending_requests} requests</div></div>
            <div className="card kpi"><div className="l">Shipments on the way<span className="ico t-navy"><Ship className="i" /></span></div><div className="v">{d.shipments.active}</div><div className="d">{d.shipments.late} late · {d.shipments.lc_warn} LC to watch</div></div>
            <div className="card kpi"><div className="l">Orders to receive<span className="ico t-teal"><PackageCheck className="i" /></span></div><div className="v">{d.to_receive}</div><div className="d"><Link className="lnk" to="/admin/procurement/receiving">Open goods receiving</Link></div></div>
            <div className="card kpi"><div className="l">To pay suppliers<span className="ico t-red"><Wallet className="i" /></span></div><div className="v" style={{ fontSize: 26 }}>{bdt(d.payable)}</div><div className="d">Bought in 30 days: {bdt(d.purchases_30)}</div></div>
          </section>

          {d.pending_pos.length > 0 && (
            <div className="card" style={{ marginTop: 16 }}>
              <div className="ch"><h3>Orders waiting for approval</h3><span className="muted">Above BDT {d.limit.toLocaleString("en-IN")}</span></div>
              <table className="tbl"><thead><tr><th>Order</th><th>Supplier</th><th>Asked by</th><th className="num">Amount</th><th /></tr></thead>
                <tbody>{d.pending_pos.map((p) => (
                  <tr key={p.id}><td><b>{p.number}</b></td><td>{p.supplier}</td><td>{p.requested_by}</td><td className="num">{bdt(p.amount)}</td>
                    <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>{d.can_approve ? <><button className="btn" type="button" onClick={() => decide(p.id, false)}>Reject</button>{" "}<button className="btn pri" type="button" onClick={() => decide(p.id, true)}>Approve</button></> : <span className="muted">Admin must approve</span>}</td></tr>
                ))}</tbody></table>
            </div>
          )}

          <section className="g2" style={{ marginTop: 16 }}>
            <div className="card">
              <div className="ch"><h3>Shipments to watch</h3><Link className="lnk" to="/admin/procurement/shipments">All shipments</Link></div>
              <div className="scroll"><table className="tbl" style={{ minWidth: 520 }}><thead><tr><th>Shipment</th><th>Supplier</th><th>Stage</th><th>Arrival</th></tr></thead>
                <tbody>{d.shipments.items.map((s) => (
                  <tr key={s.id}><td><b>{s.number}</b><small style={{ display: "block" }} className="muted">{s.po_number}</small></td><td>{s.supplier}</td><td>{s.stage}{(s.lc_flag === "warn" || s.lc_flag === "expired") && <small style={{ display: "block", color: "var(--red)" }}>{s.lc_flag === "expired" ? "LC expired" : `LC ends in ${s.lc_days} d`}</small>}</td><td>{s.eta ?? "—"}<small style={{ display: "block" }}>{flagPill(s.eta_flag, s.eta_days)}</small></td></tr>
                ))}{!d.shipments.items.length && <tr><td colSpan={4} className="muted">No shipments on the way.</td></tr>}</tbody></table></div>
            </div>
            <div className="card">
              <div className="ch"><h3>Bought from (last 12 months)</h3><span className="b b-gray">BDT</span></div>
              <Bars rows={d.by_supplier.map((s) => ({ name: s.name, value: s.amount }))} fmt={(n) => n.toLocaleString("en-IN")} />
              {d.can_approve && (
                <div className="row no-print" style={{ gap: 8, marginTop: 14, alignItems: "center", flexWrap: "wrap" }}>
                  <span className="muted">Orders above</span><b>BDT {d.limit.toLocaleString("en-IN")}</b><span className="muted">need approval. Change:</span>
                  <input className="in" inputMode="numeric" placeholder="50000" aria-label="Approval limit" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} style={{ width: 120 }} />
                  <button className="btn" type="button" disabled={!limit} onClick={saveLimit}>Save</button>
                </div>
              )}
            </div>
          </section>
          <p className="muted" style={{ marginTop: 12 }}><ClipboardList size={14} style={{ verticalAlign: "-2px" }} /> RFQs (asking several suppliers for prices) will be added later.</p>
        </>
      )}
    </>
  );
}
