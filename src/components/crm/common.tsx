import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import type { CrmActivities } from "@/api/types";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err } from "@/components/inventory/shared";

export const stageTone = (s: string) => ({ New: "b-gray", Contacted: "b-teal", "Site survey": "b-navy", "Quotation sent": "b-warn", Negotiation: "b-ok", Won: "b-ok", Lost: "b-red" } as Record<string, string>)[s] ?? "b-gray";
export const toneClass = (t?: string) => (t ? `b b-${t}` : "");
export const telHref = (p?: string) => (p && /\d{6}/.test(p.replace(/\D/g, "")) ? `tel:${p.replace(/[^\d+]/g, "")}` : undefined);
export const waHref = (p?: string) => { const d = (p ?? "").replace(/\D/g, ""); if (d.length < 10) return undefined; return `https://wa.me/${d.startsWith("880") ? d : `88${d.replace(/^0?/, "0")}`}`; };
export const when = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso), now = new Date();
  const diff = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `Today, ${time}`;
  if (diff === 1) return `Yesterday, ${time}`;
  if (diff > 300) return "Previous year";
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
};
const TYPES: { v: NonNullable<CrmActivities["type"]>; l: string }[] = [{ v: "call", l: "Call" }, { v: "visit", l: "Visit" }, { v: "email", l: "Email" }, { v: "whatsapp", l: "WhatsApp" }, { v: "note", l: "Note" }];

export function LogActivityDialog({ entity, id, onClose, onDone }: { entity: "lead" | "customer"; id: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [type, setType] = useState<NonNullable<CrmActivities["type"]>>("call");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [next, setNext] = useState("");
  const [nextDate, setNextDate] = useState(() => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await api.activities.log({ entity, entity_id: id, type, ...(title ? { title } : {}), note, ...(next ? { next_task: { title: next, due_at: new Date(`${nextDate}T10:00`).toISOString(), type: type === "visit" ? "Visit" : type === "email" ? "Email" : "Call" } } : {}) });
      toast.success("Activity logged"); await onDone(); onClose();
    } catch (e) { err(e); } finally { setBusy(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Log activity</DialogTitle><DialogDescription>Saved to the timeline. Add a next step to create a task.</DialogDescription></DialogHeader>
        <div className="stack" style={{ gap: 12 }}>
          <div className="tabs" role="radiogroup" aria-label="Activity type">{TYPES.map((t) => <button key={t.v} type="button" role="radio" aria-checked={type === t.v} className={`tab${type === t.v ? " on" : ""}`} onClick={() => setType(t.v)}>{t.l}</button>)}</div>
          <div className="fld"><label htmlFor="la-t">Title (optional)</label><input id="la-t" className="in" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Call with Mr. Rahman" /></div>
          <div className="fld"><label htmlFor="la-n">What happened</label><textarea id="la-n" className="in" rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="row"><div className="fld" style={{ flex: "2 1 200px" }}><label htmlFor="la-x">Next step (optional)</label><input id="la-x" className="in" value={next} onChange={(e) => setNext(e.target.value)} placeholder="e.g. Send revised quotation" /></div><div className="fld" style={{ flex: "1 1 140px" }}><label htmlFor="la-d">Due</label><input id="la-d" type="date" className="in" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></div></div>
        </div>
        <DialogFooter><button className="btn" type="button" onClick={onClose}>Cancel</button><button className="btn pri" type="button" disabled={busy} onClick={save}>Save activity</button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
