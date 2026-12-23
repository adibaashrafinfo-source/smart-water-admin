import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Trash2 } from "lucide-react";
import { api } from "@/api";
import { useAuth } from "@/hooks/useAuth";
import { ROLE_LABELS } from "@/lib/rules/roles";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { err, initials } from "@/components/inventory/shared";

/** Crops the picture to a centred square and shrinks it to 256px WebP before saving. */
async function toAvatar(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > 8 * 1024 * 1024) throw new Error("The photo must be 8 MB or smaller.");
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  canvas.getContext("2d")!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  img.close();
  return canvas.toDataURL("image/webp", 0.85);
}

export function ProfileDialog({ onClose }: { onClose: () => void }) {
  const { user, roles, setAvatar } = useAuth();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function pick(file?: File) {
    if (!file) return;
    setBusy(true);
    try { await setAvatar(await toAvatar(file)); toast.success("Profile photo updated"); } catch (e) { err(e); } finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  }
  const [pw, setPw] = useState({ current: "", next: "", again: "" });
  const [pwBusy, setPwBusy] = useState(false);
  async function changePassword() {
    if (pw.next.length < 8) { toast.error("Use at least 8 characters for the new password."); return; }
    if (pw.next !== pw.again) { toast.error("The two new passwords are not the same."); return; }
    setPwBusy(true);
    try { await api.auth.changePassword({ current: pw.current, next: pw.next }); toast.success("Password changed"); setPw({ current: "", next: "", again: "" }); } catch (e) { err(e); } finally { setPwBusy(false); }
  }
  async function remove() { setBusy(true); try { await setAvatar(null); toast.success("Profile photo removed"); } catch (e) { err(e); } finally { setBusy(false); } }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>My profile</DialogTitle><DialogDescription>Your photo shows in the top bar and on user lists.</DialogDescription></DialogHeader>
        <div className="profile-box">
          <div className="profile-av">{user?.avatar_url ? <img src={user.avatar_url} alt={`${user.full_name} profile photo`} /> : <span>{initials(user?.full_name ?? "U")}</span>}</div>
          <div><b>{user?.full_name}</b><small>{user?.email}</small><small>{user?.designation || roles.map((r) => ROLE_LABELS[r]).join(", ")}</small></div>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void changePassword(); }} style={{ display: "grid", gap: 8, marginTop: 14 }} autoComplete="off">
          <b style={{ fontSize: 13 }}>Change password</b>
          <input className="in" type="password" placeholder="Current password" aria-label="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <input className="in" type="password" placeholder="New password (8+ characters)" aria-label="New password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <input className="in" type="password" placeholder="Repeat new password" aria-label="Repeat new password" autoComplete="new-password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} />
          <button className="btn" type="submit" disabled={pwBusy || !pw.current || !pw.next}>{pwBusy ? "Saving…" : "Update password"}</button>
        </form>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden aria-label="Upload profile photo" onChange={(e) => pick(e.target.files?.[0])} />
        <DialogFooter>
          {user?.avatar_url && <button className="btn" type="button" disabled={busy} onClick={remove}><Trash2 size={15} /> Remove</button>}
          <button className="btn pri" type="button" disabled={busy} onClick={() => ref.current?.click()}><Camera size={15} /> {busy ? "Saving…" : user?.avatar_url ? "Change photo" : "Upload photo"}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
