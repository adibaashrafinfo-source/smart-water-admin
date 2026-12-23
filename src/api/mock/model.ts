// Shapes stored in MockDB and returned by the api. snake_case so a MySQL API can return the same JSON later.
import type { AppRole, Branches, Warehouses, RolePermissions } from "../types";
import type { CrmScope, SectionKey } from "@/lib/rules/roles";
import type { CmsSeed } from '../public-types';
import type { CatalogStore, UploadResult } from '../catalog-types';
import type { WebsiteInquiries, CrmLeads, CrmTasks } from '../types';

export type { AppRole };

export interface MockUser {
  id: string;
  email: string;
  full_name: string;
  /** Phase 1 only: plain demo password. Phase 2 stores a hash on the server. */
  password: string;
  roles: AppRole[];
  /** Job title shown on screen. It never grants access. */
  designation?: string | undefined;
  /** Sections ticked by the admin. When set, they decide what this user can open (not the role matrix). */
  sections?: SectionKey[] | undefined;
  phone?: string | undefined;
  /** Small resized profile photo (data URL). Phase 2 stores a file URL instead. */
  avatar_url?: string | undefined;
  branch_id?: string | undefined;
  warehouse_id?: string | undefined;
  is_active: boolean;
  last_active_at?: string | undefined;
  created_at: string;
}

export type MockUserPublic = Omit<MockUser, "password">;

export interface SessionRecord {
  token: string;
  user_id: string;
  remember: boolean;
  created_at: string;
}

export interface AuthResult {
  user: MockUserPublic;
  roles: AppRole[];
  /** What this user may open, per section (from the permission matrix). */
  access: Record<string, "full" | "own" | "view" | "none" | "hidden">;
  session: SessionRecord;
}

export interface Me {
  profile: MockUserPublic;
  roles: AppRole[];
  access: Record<string, "full" | "own" | "view" | "none" | "hidden">;
  branch_id?: string | undefined;
  warehouse_id?: string | undefined;
}

export type Permission = RolePermissions;

export interface AuditLog {
  id: string;
  actor_id?: string | undefined;
  actor_name?: string | undefined;
  action: string;
  entity: string;
  entity_id?: string | undefined;
  summary: string;
  created_at: string;
}

export interface AuditFilters {
  entity?: string | undefined;
  actor_id?: string | undefined;
  q?: string | undefined;
}

export interface Paged<T> {
  rows: T[];
  total: number;
}

export interface Notification {
  id: string;
  user_id?: string | undefined;
  /** Roles that should see it when not addressed to one user. */
  roles?: AppRole[] | undefined;
  title: string;
  body: string;
  link?: string | undefined;
  is_read: boolean;
  created_at: string;
}

export interface InviteInput {
  email: string;
  full_name: string;
  roles: AppRole[];
  branch_id?: string | undefined;
  warehouse_id?: string | undefined;
  phone?: string | undefined;
  designation?: string | undefined;
  /** Per-user access. `roles` is then worked out from these (unless it contains "admin"). */
  sections?: SectionKey[] | undefined;
  crm_scope?: CrmScope | undefined;
  /** Chosen by the admin. A temporary one is generated when empty. */
  password?: string | undefined;
}

export interface InviteResult {
  user: MockUserPublic;
  temp_password: string;
}

export interface MasterData {
  branches: Branches[];
  warehouses: Warehouses[];
}

export interface MockDBShape {
  version: 1;
  cms?: CmsSeed;
  catalog?: CatalogStore;
  website_inquiries?: WebsiteInquiries[];
  crm_leads?: CrmLeads[];
  crm_tasks?: CrmTasks[];
  inquiry_media?: UploadResult[];
  users: MockUser[];
  branches: Branches[];
  warehouses: Warehouses[];
  role_permissions: RolePermissions[];
  audit_log: AuditLog[];
  notifications: Notification[];
  /** Gapless document counters, key = `${kind}-${year}`. */
  counters: Record<string, number>;
  /** Later prompts add their collections here. */
  [collection: string]: unknown;
}

export class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "ApiError";
  }
}
