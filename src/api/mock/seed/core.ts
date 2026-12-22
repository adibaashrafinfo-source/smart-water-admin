import type { MockDBShape, MockUser } from "../model";
import type { AppRole, RolePermissions } from "../../types";
import { DEMO_PASSWORD, PERMISSION_ROWS, ROLE_ORDER } from "@/lib/rules/roles";

const now = () => new Date().toISOString();

const users: Array<Omit<MockUser, "password" | "created_at" | "is_active">> = [
  { id: "u-admin", email: "admin@smartwater.demo", full_name: "Admin", roles: ["admin"], branch_id: "br-dhk", warehouse_id: "wh-dhk" },
  { id: "u-sm", email: "sales.manager@smartwater.demo", full_name: "Tanvir Ahmed", roles: ["sales_manager"], branch_id: "br-dhk" },
  { id: "u-se", email: "sales.exec@smartwater.demo", full_name: "Rakib Hasan", roles: ["sales_executive"], branch_id: "br-ctg" },
  { id: "u-eng", email: "engineer@smartwater.demo", full_name: "Nusrat Jahan", roles: ["engineer"], branch_id: "br-dhk" },
  { id: "u-acc", email: "accounts@smartwater.demo", full_name: "Farhana Akter", roles: ["accounts"], branch_id: "br-dhk" },
  { id: "u-store", email: "store@smartwater.demo", full_name: "Kamal Hossain", roles: ["store_manager"], branch_id: "br-dhk", warehouse_id: "wh-dhk" },
  { id: "u-cash", email: "cashier@smartwater.demo", full_name: "Sumon Mia", roles: ["cashier"], branch_id: "br-dhk", warehouse_id: "wh-dhk" },
  { id: "u-ed", email: "editor@smartwater.demo", full_name: "Mitu Rahman", roles: ["content_editor"], branch_id: "br-dhk" },
];

/** The matrix starts from the shared defaults in roles.ts (the same table the Roles screen shows). */
const COST_ROWS: Array<[AppRole, RolePermissions["level"]]> = [["admin", "view"], ["accounts", "view"]];

export function buildCoreSeed(): MockDBShape {
  const t = now();
  return {
    version: 1,
    users: users.map((u) => ({ ...u, password: DEMO_PASSWORD, is_active: true, created_at: t })),
    branches: [
      { id: "br-dhk", code: "DHK", name: "Head office, Dhaka", address: "Dhaka, Bangladesh", is_active: true },
      { id: "br-ctg", code: "CTG", name: "Chattogram office", address: "Chattogram, Bangladesh", is_active: true },
    ],
    warehouses: [
      { id: "wh-dhk", branch_id: "br-dhk", code: "DHK-WH", name: "Dhaka warehouse", kind: "store", is_default: true, is_active: true },
      { id: "wh-ctg", branch_id: "br-ctg", code: "CTG-WH", name: "Chattogram warehouse", kind: "store", is_active: true },
    ],
    role_permissions: [
      ...PERMISSION_ROWS.flatMap((r) => ROLE_ORDER.map((role, i) => ({ role, resource: r.key, level: r.levels[i]! as RolePermissions["level"] }))),
      ...COST_ROWS.map(([role, level]) => ({ role, resource: "cost", level })),
    ],
    perm_v: 2,
    audit_log: [
      { id: "al-1", actor_id: "u-admin", actor_name: "Admin", action: "seed", entity: "system", summary: "Demo data loaded", created_at: t },
    ],
    notifications: [
      { id: "n-1", roles: ["admin", "sales_manager", "sales_executive"], title: "9 follow-ups due today", body: "Calls and site visits are waiting.", link: "/admin/crm/tasks", is_read: false, created_at: t },
      { id: "n-2", roles: ["admin", "sales_manager"], title: "Discount approval needed", body: "QT-2026-0148 v2 asks for more than 5%.", link: "/admin/crm/quotations", is_read: false, created_at: t },
      { id: "n-3", roles: ["admin", "store_manager", "accounts"], title: "Low stock: cartridge filters", body: "Dhaka warehouse is below reorder level.", link: "/admin/inventory/stock", is_read: false, created_at: t },
      { id: "n-4", roles: ["admin", "content_editor"], title: "New website inquiry", body: "Apex Textile asked about an ETP.", link: "/admin/cms/inquiries", is_read: false, created_at: t },
      { id: "n-5", roles: ["cashier"], title: "Shift started", body: "Counter is linked to Dhaka warehouse.", link: "/admin/inventory/pos", is_read: true, created_at: t },
    ],
    counters: {},
  };
}
