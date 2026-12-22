import { load, transaction, reset, exportJson, importJson } from "./db";
import { ApiError, type AuditLog, type AuthResult, type InviteInput, type InviteResult, type Me, type MockUser, type MockUserPublic, type Notification, type Paged, type AuditFilters, type MasterData } from "./model";
import { clearSession, currentUser, writeSession } from "./session";
import { delay, requireRoles, requireUser, toPublic, uid } from "./util";
import { canSeeCost } from "@/lib/rules/roles";
import { avatarError } from "@/lib/rules/profile";
import { blobs } from "./blobs";
import { runtime } from "./runtime";
import { effectiveRoles, ensurePermissions, userAccess } from "./access";
import type { RolePermissions } from "../types";

function audit(draft: { audit_log: AuditLog[] }, actor: MockUser | null, action: string, entity: string, summary: string, entity_id?: string) {
  draft.audit_log.unshift({ id: uid("al"), actor_id: actor?.id, actor_name: actor?.full_name, action, entity, entity_id, summary, created_at: new Date().toISOString() });
}

export const auth = {
  async login({ email, password, remember = true }: { email: string; password: string; remember?: boolean }): Promise<AuthResult> {
    await delay();
    const e = email.trim().toLowerCase();
    const user = load().users.find((u) => u.email.toLowerCase() === e);
    if (!user || !(await runtime.verifyPassword(user.password, password))) throw new ApiError("invalid_credentials", "Email or password is not correct.");
    if (!user.is_active) throw new ApiError("inactive", "This account is disabled. Ask an admin.");
    const session = { token: uid("sess"), user_id: user.id, remember, created_at: new Date().toISOString() };
    transaction((d) => {
      const u = d.users.find((x) => x.id === user.id)!;
      u.last_active_at = session.created_at;
      audit(d, user, "login", "auth", `${user.full_name} signed in`);
    });
    writeSession(session);
    ensurePermissions();
    return { user: toPublic(user), roles: effectiveRoles(user.roles), access: userAccess(user.roles), session };
  },
  async logout() {
    await delay(100, 200);
    clearSession();
  },
  async me(): Promise<Me | null> {
    await delay(100, 200);
    const u = currentUser();
    if (!u) return null;
    ensurePermissions();
    return { profile: toPublic(u), roles: effectiveRoles(u.roles), access: userAccess(u.roles), branch_id: u.branch_id, warehouse_id: u.warehouse_id };
  },
  /** Any signed-in user may change their own profile photo (a small resized data URL), or remove it with null. */
  async updateAvatar({ dataUrl }: { dataUrl: string | null }): Promise<MockUserPublic> {
    await delay(100, 200);
    const me = requireUser();
    const err = avatarError(dataUrl);
    if (err) throw new ApiError("invalid_avatar", err);
    return transaction((d) => {
      const u = d.users.find((x) => x.id === me.id);
      if (!u) throw new ApiError("not_found", "User not found.");
      if (dataUrl) u.avatar_url = dataUrl; else delete u.avatar_url;
      audit(d, me, "profile_update", "users", dataUrl ? "Updated profile photo" : "Removed profile photo", u.id);
      return toPublic(u);
    });
  },
  /** Signed-in users change their own password. */
  async changePassword({ current, next }: { current: string; next: string }): Promise<{ ok: true }> {
    await delay();
    const me = requireUser();
    if (next.length < 8) throw new ApiError("weak_password", "Use at least 8 characters.");
    if (!(await runtime.verifyPassword(me.password, current))) throw new ApiError("invalid_credentials", "Your current password is not correct.");
    const hashed = await runtime.hashPassword(next);
    transaction((d) => {
      const u = d.users.find((x) => x.id === me.id);
      if (!u) throw new ApiError("not_found", "User not found.");
      u.password = hashed;
      audit(d, me, "password_change", "users", `${u.email} changed their password`, u.id);
    });
    return { ok: true };
  },
  async requestPasswordReset(_: { email: string }) {
    await delay();
    return { ok: true as const };
  },
};

export const users = {
  async list(): Promise<MockUserPublic[]> {
    await delay();
    requireRoles(["admin"]);
    return load().users.map(toPublic);
  },
  async invite(input: InviteInput): Promise<InviteResult> {
    await delay();
    const actor = requireRoles(["admin"]);
    const email = input.email.trim().toLowerCase();
    if (load().users.some((u) => u.email.toLowerCase() === email)) throw new ApiError("duplicate", "A user with this email already exists.");
    const temp_password = `Uh-${Math.random().toString(36).slice(2, 8)}!`;
    const user: MockUser = { id: uid("u"), email, full_name: input.full_name, roles: input.roles, branch_id: input.branch_id, warehouse_id: input.warehouse_id, password: await runtime.hashPassword(temp_password), is_active: true, created_at: new Date().toISOString() };
    transaction((d) => {
      d.users.push(user);
      audit(d, actor, "invite", "users", `Invited ${email} as ${input.roles.join(", ")}`, user.id);
    });
    return { user: toPublic(user), temp_password };
  },
  async update({ id, patch }: { id: string; patch: Partial<Omit<MockUserPublic, "id">> }): Promise<MockUserPublic> {
    await delay();
    const actor = requireRoles(["admin"]);
    const { password: newPassword, ...rest } = patch as typeof patch & { password?: string };
    const hashed = newPassword ? await runtime.hashPassword(newPassword) : undefined;
    patch = rest;
    return transaction((d) => {
      const u = d.users.find((x) => x.id === id);
      if (!u) throw new ApiError("not_found", "User not found.");
      if (hashed) { u.password = hashed; audit(d, actor, "password_reset", "users", `Password reset for ${u.email}`, id); }
      if (patch.roles && patch.roles.join() !== u.roles.join()) audit(d, actor, "role_change", "users", `${u.email}: ${u.roles.join(", ")} → ${patch.roles.join(", ")}`, id);
      Object.assign(u, patch);
      return toPublic(u);
    });
  },
};

export const permissions = {
  async matrix(): Promise<RolePermissions[]> {
    await delay(100, 200);
    requireUser();
    ensurePermissions();
    return load().role_permissions;
  },
};

export const auditApi = {
  async list({ filters = {}, page = 1 }: { filters?: AuditFilters; page?: number } = {}): Promise<Paged<AuditLog>> {
    await delay();
    requireRoles(["admin", "accounts"]);
    let rows = load().audit_log;
    if (filters.entity) rows = rows.filter((r) => r.entity === filters.entity);
    if (filters.actor_id) rows = rows.filter((r) => r.actor_id === filters.actor_id);
    if (filters.q) {
      const q = filters.q.toLowerCase();
      rows = rows.filter((r) => r.summary.toLowerCase().includes(q));
    }
    return { rows: rows.slice((page - 1) * 25, page * 25), total: rows.length };
  },
};

export const system = {
  async resetDemo() {
    await delay();
    requireRoles(["admin"]);
    reset();
    await blobs.clear().catch(() => undefined);
    return { ok: true as const };
  },
  async exportData() {
    await delay();
    requireRoles(["admin"]);
    return { ok: true as const, json: exportJson() };
  },
  async importData({ json }: { json: string }) {
    await delay();
    requireRoles(["admin"]);
    importJson(json);
    return { ok: true as const };
  },
};

export const notifications = {
  async list(): Promise<Notification[]> {
    await delay(100, 250);
    const u = requireUser();
    return load().notifications.filter((n) => n.user_id === u.id || (!n.user_id && n.roles?.some((r) => u.roles.includes(r))));
  },
};

export const settings = {
  async master(): Promise<MasterData> {
    await delay(100, 250);
    requireUser();
    const db = load();
    return { branches: db.branches, warehouses: db.warehouses };
  },
};

// referenced so cost rules stay wired when product functions arrive
export { canSeeCost };
