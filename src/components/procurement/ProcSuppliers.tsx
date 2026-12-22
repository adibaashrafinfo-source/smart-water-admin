import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { api } from "@/api";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";
import { Failed, Header, Loading, bdt } from "@/components/accounts/common";
import { MoreToggle } from "@/components/common/Easy";

type Row = Awaited<ReturnType<typeof api.procurement.suppliers>>[number];
interface Form { id?: string; name: string; supplier_type: "Local" | "Overseas"; country: string; phone: string; email: string; payment_terms_days: string; contact_person: string; address: string; bank_details: string; products_note: string; rating: string; notes: string }
const blank = (): Form => ({ name: "", supplier_type: "Overseas", country: "", phone: "", email: "", payment_terms_days: "0", contact_person: "", address: "", bank_details: "", products_note: "", rating: "", notes: "" });
const fromRow = (r: Row): Form => ({ id: r.id, name: r.name, supplier_type: r.supplier_type === "Local" ? "Local" : "Overseas", country: r.country ?? "", phone: r.phone ?? "", email: r.email ?? "", payment_terms_days: String(r.payment_terms_days ?? 0), contact_person: r.contact_person ?? "", address: r.address ?? "", bank_details: r.bank_details ?? "", products_note: r.products_note ?? "", rating: r.rating ? String(r.rating) : "", notes: r.notes ?? "" });

export function ProcSuppliers() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["procurement", "suppliers"], queryFn: () => api.procurement.suppliers() });
  const [search, setSearch] = useState("");
  const [f, setF] = useState<Form | null>(null);
  const [more, setMore] = useState(false);
  const save = useMutation({
    mutationFn: (x: Form) => api.procurement.saveSupplier({ ...(x.id ? { id: x.id } : {}), name: x.name, supplier_type: x.supplier_type, country: x.country, phone: x.phone, email: x.email, payment_terms_days: Number(x.payment_terms_days) || 0, contact_person: x.contact_person, address: x.address, bank_details: x.bank_details, products_note: x.products_note, ...(x.rating ? { rating: Number(x.rating) } : {}), notes: x.notes }),
    onSuccess: async () => { toast.success("Supplier saved"); setF(null); await qc.invalidateQueries({ queryKey: ["procurement"] }); await qc.invalidateQueries({ queryKey: ["inventory"] }); },
    onError: err,
  });
  const rows = (q.data ?? []).filter((r) => !search || `${r.name} ${r.country ?? ""} ${r.contact_person ?? ""}`.toLowerCase().includes(search.toLowerCase()));
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const Fld = ({ label, children, adv }: { label: string; children: React.ReactNode; adv?: boolean }) => <label className={adv ? "fld adv" : "fld"}><span>{label}</span>{children}</label>;
  return (
    <>
      <Header eyebrow="Procurement" title="Suppliers" text="Everyone you buy from, how much you bought, and what you still owe."><button className="btn pri" type="button" onClick={() => { setMore(false); setF(blank()); }}><Plus size={15} /> Add supplier</button></Header>
      <input className="in" type="search" placeholder="Search supplier…" aria-label="Search suppliers" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320, marginBottom: 14 }} />
      {q.isError && <Failed error={q.error} />}
      {!q.data ? <Loading /> : (
        <div className="card"><div className="scroll"><table className="tbl" style={{ minWidth: 820 }}>
          <thead><tr><th>Supplier</th><th>Type</th><th>Contact</th><th className="num">Orders</th><th className="num">Bought</th><th className="num">We owe</th><th>Last order</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id} onClick={() => { setMore(true); setF(fromRow(r)); }} style={{ cursor: "pointer" }}>
              <td><b>{r.name}</b>{r.rating ? <small style={{ display: "block" }} className="muted">{"★".repeat(r.rating)}</small> : null}</td>
              <td><span className={`b ${r.supplier_type === "Local" ? "b-gray" : "b-navy"}`}>{r.supplier_type === "Local" ? "Local" : "Import"}</span><small style={{ display: "block" }} className="muted">{r.country}</small></td>
              <td>{r.contact_person ?? ""}<small style={{ display: "block" }} className="muted">{r.phone ?? r.email ?? ""}</small></td>
              <td className="num">{r.orders}{r.open_orders ? <small style={{ display: "block" }} className="muted">{r.open_orders} open</small> : null}</td>
              <td className="num">{bdt(r.bought)}</td><td className="num">{r.payable ? <b style={{ color: "var(--red)" }}>{bdt(r.payable)}</b> : "–"}</td><td>{r.last_order ?? "—"}</td>
            </tr>
          ))}{!rows.length && <tr><td colSpan={7} className="muted">No suppliers yet. Click “Add supplier”.</td></tr>}</tbody></table></div></div>
      )}
      {f && (
        <Dialog open onOpenChange={(o) => !o && setF(null)}>
          <DialogContent style={{ maxWidth: 620, maxHeight: "92vh", overflowY: "auto" }}>
            <DialogHeader><DialogTitle>{f.id ? `Edit ${f.name}` : "Add supplier"}</DialogTitle><DialogDescription>Name and type are enough to start.</DialogDescription></DialogHeader>
            <MoreToggle more={more} onToggle={() => setMore((m) => !m)} simple="Simple: name, type, phone, payment days." />
            <div className={more ? "show-adv" : "hide-adv"} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 10 }}>
              <Fld label="Supplier name *"><input className="in" value={f.name} onChange={(e) => set("name", e.target.value)} autoFocus /></Fld>
              <Fld label="Type"><select className="in" value={f.supplier_type} onChange={(e) => set("supplier_type", e.target.value as Form["supplier_type"])}><option value="Overseas">Import (overseas)</option><option value="Local">Local</option></select></Fld>
              <Fld label="Phone / WhatsApp"><input className="in" value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Fld>
              <Fld label="Payment days (credit)"><input className="in" inputMode="numeric" value={f.payment_terms_days} onChange={(e) => set("payment_terms_days", e.target.value.replace(/\D/g, ""))} /></Fld>
              <Fld label="Country" adv><input className="in" value={f.country} onChange={(e) => set("country", e.target.value)} /></Fld>
              <Fld label="Contact person" adv><input className="in" value={f.contact_person} onChange={(e) => set("contact_person", e.target.value)} /></Fld>
              <Fld label="Email" adv><input className="in" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Fld>
              <Fld label="Rating (1 to 5)" adv><select className="in" value={f.rating} onChange={(e) => set("rating", e.target.value)}><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{"★".repeat(n)}</option>)}</select></Fld>
              <Fld label="Address" adv><input className="in" value={f.address} onChange={(e) => set("address", e.target.value)} /></Fld>
              <Fld label="What they supply" adv><input className="in" value={f.products_note} onChange={(e) => set("products_note", e.target.value)} placeholder="Membranes, pumps…" /></Fld>
              <Fld label="Bank details (for LC / payment)" adv><input className="in" value={f.bank_details} onChange={(e) => set("bank_details", e.target.value)} /></Fld>
              <Fld label="Notes" adv><input className="in" value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Fld>
            </div>
            <DialogFooter style={{ marginTop: 14 }}><button className="btn" type="button" onClick={() => setF(null)}>Cancel</button><button className="btn pri" type="button" disabled={save.isPending || !f.name.trim()} onClick={() => save.mutate(f)}>{save.isPending ? "Saving…" : "Save supplier"}</button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
