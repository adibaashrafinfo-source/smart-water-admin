import type { LucideIcon } from "lucide-react";
import { Ship, ClipboardList, PackageCheck, BarChart3, CheckSquare, ClipboardCheck, FileText, Globe, HardHat, Image, Inbox, LayoutDashboard, Layers, ListTree, Package, PanelBottom, Receipt, RotateCcw, Settings, ShieldCheck, ShoppingCart, Tags, Truck, Users, Warehouse, Wrench, Factory, FolderKanban, Building2, Database, History , Wallet } from "lucide-react";
import type { LinkProps } from "@tanstack/react-router";
import type { AdminModule } from "@/lib/rules/roles";

export interface NavItem {
  label: string;
  icon: LucideIcon;
  to: NonNullable<LinkProps["to"]>;
  search?: { tab?: string | undefined };
  exact?: boolean;
}
export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const MODULE_LABEL: Record<AdminModule, string> = { crm: "CRM", inventory: "Inventory", procurement: "Procurement", accounts: "Accounts", cms: "CMS", settings: "Settings" };
export const MODULE_SUBTITLE: Record<AdminModule, string> = {
  crm: "CRM · Water Treatment",
  inventory: "Inventory · POS",
  procurement: "Procurement · Imports",
  accounts: "Accounts · Money",
  cms: "CMS · Website",
  settings: "Settings · Access",
};
export const MODULE_FOOTER: Record<AdminModule, [string, string]> = {
  crm: ["Dhaka & Chattogram offices", "Branch-wise access enabled"],
  inventory: ["Dhaka & Chattogram warehouses", "Stock updates in real time"],
  procurement: ["Request, approve, order, receive", "Orders above the limit need approval"],
  accounts: ["Sales, profit, expenses, salary", "Numbers update with every sale"],
  cms: ["Draft and publish workflow", "Changes go live on publish"],
  settings: ["Roles control every screen", "Changes are logged"],
};

export const NAV: Record<AdminModule, NavGroup[]> = {
  crm: [
    { title: "Sales", items: [
      { label: "Dashboard", icon: LayoutDashboard, to: "/admin", exact: true },
      { label: "Leads & Inquiries", icon: Inbox, to: "/admin/crm/leads" },
      { label: "Customers", icon: Building2, to: "/admin/crm/customers" },
      { label: "Quotations", icon: FileText, to: "/admin/crm/quotations" },
    ] },
    { title: "Delivery", items: [
      { label: "Site Surveys", icon: ClipboardCheck, to: "/admin/crm/surveys/new" },
      { label: "Projects", icon: Layers, to: "/admin/crm/projects" },
      { label: "Service & AMC", icon: Wrench, to: "/admin/crm/service" },
    ] },
    { title: "Manage", items: [
      { label: "Tasks & Follow-ups", icon: CheckSquare, to: "/admin/crm/tasks" },
      { label: "Reports", icon: BarChart3, to: "/admin/crm/reports" },
      { label: "Employees", icon: Users, to: "/admin/crm/employees" },
      { label: "Users & Settings", icon: Users, to: "/admin/settings/users" },
    ] },
  ],
  procurement: [
    { title: "Overview", items: [
      { label: "Overview", icon: LayoutDashboard, to: "/admin/procurement", exact: true },
    ] },
    { title: "Buy", items: [
      { label: "Purchase Requests", icon: ClipboardList, to: "/admin/procurement/requests" },
      { label: "Purchase Orders", icon: FileText, to: "/admin/procurement/orders" },
      { label: "Import Shipments", icon: Ship, to: "/admin/procurement/shipments" },
      { label: "Goods Receiving", icon: PackageCheck, to: "/admin/procurement/receiving" },
    ] },
    { title: "People", items: [
      { label: "Suppliers", icon: Building2, to: "/admin/procurement/suppliers" },
    ] },
  ],
  accounts: [
    { title: "Money", items: [
      { label: "Overview", icon: LayoutDashboard, to: "/admin/accounts", exact: true },
      { label: "Sales & Profit", icon: BarChart3, to: "/admin/accounts/sales" },
      { label: "Expenses", icon: Receipt, to: "/admin/accounts/expenses" },
      { label: "Money In / Out", icon: RotateCcw, to: "/admin/accounts/cashbook" },
    ] },
    { title: "People", items: [
      { label: "Salary Sheet", icon: FileText, to: "/admin/accounts/payroll" },
      { label: "Employees", icon: Users, to: "/admin/accounts/employees" },
    ] },
  ],
  inventory: [
    { title: "Sell", items: [
      { label: "Dashboard", icon: LayoutDashboard, to: "/admin/inventory", exact: true },
      { label: "POS Sale", icon: ShoppingCart, to: "/admin/inventory/pos" },
      { label: "Invoices", icon: Receipt, to: "/admin/inventory/sales", search: { tab: "invoices" } },
      { label: "Sales & Returns", icon: RotateCcw, to: "/admin/inventory/sales" },
      { label: "Customer Dues", icon: Wallet, to: "/admin/inventory/dues" },
    ] },
    { title: "Stock", items: [
      { label: "Products", icon: Package, to: "/admin/inventory/products" },
      { label: "Stock & Warehouses", icon: Warehouse, to: "/admin/inventory/stock" },
      { label: "Purchases", icon: Truck, to: "/admin/inventory/purchases" },
    ] },
    { title: "Manage", items: [
      { label: "Customers & Suppliers", icon: Users, to: "/admin/inventory/parties" },
      { label: "Reports", icon: BarChart3, to: "/admin/inventory/reports" },
      { label: "Settings", icon: Settings, to: "/admin/inventory/settings" },
    ] },
  ],
  cms: [
    { title: "Website", items: [
      { label: "Pages", icon: FileText, to: "/admin/cms/pages" },
      { label: "Navigation", icon: ListTree, to: "/admin/cms/header-footer" },
      { label: "Footer", icon: PanelBottom, to: "/admin/cms/header-footer" },
      { label: "Site Settings", icon: Globe, to: "/admin/cms/site-settings" },
    ] },
    { title: "Content", items: [
      { label: "Products & Services", icon: Package, to: "/admin/cms/products" },
      { label: "Industries", icon: Factory, to: "/admin/cms/industries" },
      { label: "Brands", icon: Tags, to: "/admin/cms/brands" },
      { label: "Projects", icon: FolderKanban, to: "/admin/cms/projects" },
      { label: "Media Library", icon: Image, to: "/admin/cms/media" },
      { label: "SEO Overview", icon: Globe, to: "/admin/cms/seo" },
    ] },
    { title: "Inbox", items: [{ label: "Website Inquiries", icon: Inbox, to: "/admin/cms/inquiries" }] },
  ],
  settings: [
    { title: "Access", items: [
      { label: "Users", icon: Users, to: "/admin/settings/users" },
      { label: "Roles & Permissions", icon: ShieldCheck, to: "/admin/settings/roles" },
      { label: "Branches & Warehouses", icon: Building2, to: "/admin/settings/branches" },
    ] },
    { title: "System", items: [
      { label: "Master Data", icon: Database, to: "/admin/settings/company" },
      { label: "Numbering", icon: HardHat, to: "/admin/settings/numbering" },
      { label: "Activity Log", icon: History, to: "/admin/settings/audit-log" },
    ] },
  ],
};
