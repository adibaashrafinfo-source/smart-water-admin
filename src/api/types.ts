// Generated from the reference Postgres schema. Phase 1 uses these as the mock data model.
// Phase 2: the MySQL tables and the REST API must return the same shapes (snake_case field names).
export type AppRole = 'admin' | 'sales_manager' | 'sales_executive' | 'engineer' | 'accounts' | 'store_manager' | 'cashier' | 'content_editor';

// Money fields are plain numbers in BDT (two decimals). Dates are ISO strings. Ids are strings (UUID or any unique string).

/** branches */
export interface Branches {
  id: string;
  code: string;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** warehouses */
export interface Warehouses {
  id: string;
  branch_id?: string;
  code: string;
  name: string;
  kind?: 'store' | 'site' | 'damaged';
  is_default?: boolean;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** profiles */
export interface Profiles {
  id: string;
  full_name?: string;
  phone?: string;
  avatar_url?: string;
  branch_id?: string;
  warehouse_id?: string;
  is_active?: boolean;
  last_active_at?: string;
  created_at?: string;
  updated_at?: string;
}

/** user_roles */
export interface UserRoles {
  id: string;
  user_id: string;
  role: string;
  created_at?: string;
}

/** role_permissions */
export interface RolePermissions {
  role: string;
  resource: string;
  level: 'full' | 'own' | 'view' | 'hidden' | 'none';
}

/** company_settings */
export interface CompanySettings {
  id: boolean;
  legal_name?: string;
  trade_name?: string;
  tagline?: string;
  Our?: string;
  bin_number?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  logo_url?: string;
  currency?: string;
  vat_rate?: number;
  vat_mode?: 'exclusive' | 'inclusive';
  cost_method?: 'weighted_average' | 'last_cost';
  allow_negative_stock?: boolean;
  block_over_credit?: boolean;
  quotation_discount_limit_pct?: number;
  cashier_discount_limit_pct?: number;
  invoice_footer?: string;
  invoice_terms?: string;
  show_amount_in_words?: boolean;
  week_start_day?: number;
  updated_at?: string;
}

/** number_sequences */
export interface NumberSequences {
  code: string;
  year?: number;
  last_value?: number;
}

/** audit_log */
export interface AuditLog {
  id: number;
  at?: string;
  user_id?: string;
  table_name: string;
  row_id?: string;
  action: string;
  old_data?: unknown;
  new_data?: unknown;
}

/** master_data */
export interface MasterData {
  id: string;
  kind: string;
  label: string;
  meta?: unknown;
  sort?: number;
  is_active?: boolean;
}

/** cms_media */
export interface CmsMedia {
  id: string;
  bucket?: string;
  path: string;
  url: string;
  filename?: string;
  mime_type?: string;
  size_bytes?: number;
  width?: number;
  height?: number;
  alt?: string;
  tags?: string[];
  folder?: string;
  uploaded_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** cms_pages */
export interface CmsPages {
  id: string;
  slug: string;
  title: string;
  template?: string;
  status?: 'draft' | 'published';
  is_core?: boolean;
  seo?: unknown;
  published_version_id?: string;
  published_snapshot?: unknown;
  has_unpublished_changes?: boolean;
  published_at?: string;
  updated_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** cms_sections */
export interface CmsSections {
  id: string;
  page_id: string;
  sort?: number;
  type: string;
  label?: string;
  content?: unknown;
  style?: unknown;
  visible?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** cms_page_versions */
export interface CmsPageVersions {
  id: string;
  page_id: string;
  version_no: number;
  snapshot: unknown;
  note?: string;
  published_by?: string;
  published_at?: string;
}

/** cms_settings */
export interface CmsSettings {
  key?: string;
  draft?: unknown;
  published?: unknown;
  has_unpublished_changes?: boolean;
  updated_by?: string;
  updated_at?: string;
  published_at?: string;
}

/** cms_catalog_categories */
export interface CmsCatalogCategories {
  id: string;
  slug: string;
  title: string;
  intro?: string;
  image?: unknown;
  seo?: unknown;
  sort?: number;
  visible?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** cms_catalog_items */
export interface CmsCatalogItems {
  id: string;
  category_id: string;
  slug: string;
  title: string;
  summary?: string;
  body?: string;
  extra_blocks?: unknown;
  specs?: unknown;
  applications?: unknown;
  brands?: unknown;
  image?: unknown;
  gallery?: unknown;
  product_id?: string;
  seo?: unknown;
  sort?: number;
  visible?: boolean;
  featured?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** cms_industries */
export interface CmsIndustries {
  id: string;
  title: string;
  text?: string;
  icon?: string;
  image?: unknown;
  sort?: number;
  visible?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** cms_brands */
export interface CmsBrands {
  id: string;
  name: string;
  grp?: string;
  logo?: unknown;
  url?: string;
  sort?: number;
  visible?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** cms_projects */
export interface CmsProjects {
  id: string;
  slug: string;
  title: string;
  category?: string;
  location?: string;
  capacity?: string;
  year?: number;
  client_name?: string;
  summary?: string;
  body?: string;
  cover_image?: unknown;
  gallery?: unknown;
  seo?: unknown;
  featured?: boolean;
  is_sample?: boolean;
  visible?: boolean;
  sort?: number;
  created_at?: string;
  updated_at?: string;
}

/** customers */
export interface Customers {
  id: string;
  name: string;
  customer_type?: 'Corporate' | 'Dealer' | 'Cash' | 'Individual';
  industry?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  branch_id?: string;
  tax_id?: string;
  credit_limit?: number;
  default_price_list?: string;
  owner_id?: string;
  is_walk_in?: boolean;
  status?: 'active' | 'inactive';
  notes?: string;
  is_demo?: boolean;
  deleted_at?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** contacts */
export interface Contacts {
  id: string;
  customer_id: string;
  name: string;
  designation?: string;
  phone?: string;
  email?: string;
  is_primary?: boolean;
  created_at?: string;
}

/** website_inquiries */
export interface WebsiteInquiries {
  id: string;
  kind?: 'contact' | 'quote';
  full_name: string;
  company?: string;
  phone?: string;
  email?: string;
  interest?: string;
  city?: string;
  message?: string;
  water_source?: string;
  tds_ppm?: number;
  iron_ppm?: number;
  capacity?: string;
  target_date?: string;
  attachment_path?: string;
  source_page?: string;
  product_id?: string;
  status?: 'new' | 'in_progress' | 'converted' | 'spam';
  assigned_to?: string;
  lead_id?: string;
  created_at?: string;
}

/** crm_leads */
export interface CrmLeads {
  id: string;
  company: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  source?: string;
  product_interest?: string;
  branch_id?: string;
  expected_capacity?: string;
  expected_value?: number;
  stage?: 'New' | 'Contacted' | 'Site survey' | 'Quotation sent' | 'Negotiation' | 'Won' | 'Lost';
  lost_reason?: string;
  owner_id?: string;
  customer_id?: string;
  inquiry_id?: string;
  next_followup_at?: string;
  notes?: string;
  is_demo?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  stage_changed_at?: string;
  won_at?: string;
  lost_at?: string;
  /** Card chip text overriding the date, e.g. "Visit Wed". */
  next_label?: string;
}

/** crm_activities */
export interface CrmActivities {
  id: string;
  customer_id?: string;
  lead_id?: string;
  entity_type?: string;
  entity_id?: string;
  type?: 'call' | 'visit' | 'email' | 'whatsapp' | 'meeting' | 'note' | 'system';
  title: string;
  body?: string;
  outcome?: string;
  occurred_at?: string;
  user_id?: string;
  created_at?: string;
}

/** site_surveys */
export interface SiteSurveys {
  id: string;
  lead_id?: string;
  customer_id?: string;
  site_address?: string;
  visit_date?: string;
  engineer_id?: string;
  water_source?: string;
  tds_ppm?: number;
  iron_ppm?: number;
  ph?: number;
  hardness_ppm?: number;
  turbidity?: number;
  application?: string;
  required_capacity?: string;
  hours_per_day?: number;
  space_available?: string;
  power_supply?: string;
  target_date?: string;
  notes?: string;
  photos?: unknown;
  recommended?: unknown;
  status?: 'draft' | 'submitted';
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** quotations */
export interface Quotations {
  id: string;
  number: string;
  version?: number;
  parent_id?: string;
  customer_id?: string;
  contact_id?: string;
  lead_id?: string;
  survey_id?: string;
  status?: 'Draft' | 'Awaiting approval' | 'Sent' | 'Approved' | 'Rejected' | 'Expired';
  valid_until?: string;
  subtotal?: number;
  discount_pct?: number;
  discount_amount?: number;
  vat_rate?: number;
  vat_amount?: number;
  total?: number;
  terms?: unknown;
  needs_approval?: boolean;
  approved_by?: string;
  approved_at?: string;
  sent_at?: string;
  opened_at?: string;
  view_token?: string;
  owner_id?: string;
  is_demo?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** quotation_items */
export interface QuotationItems {
  id: string;
  quotation_id: string;
  sort?: number;
  product_id?: string;
  description: string;
  sub_description?: string;
  brand?: string;
  qty?: number;
  unit?: string;
  unit_price?: number;
  line_total?: number;
  is_optional?: boolean;
}

/** quotation_brand_options */
export interface QuotationBrandOptions {
  id: string;
  item_id: string;
  label?: string;
  brand: string;
  price?: number;
  note?: string;
  is_selected?: boolean;
  sort?: number;
}

/** crm_projects */
export interface CrmProjects {
  id: string;
  number: string;
  title: string;
  customer_id?: string;
  quotation_id?: string;
  engineer_id?: string;
  stage?: 'Order confirmed' | 'Design' | 'Procurement' | 'Delivery' | 'Installation' | 'Commissioning' | 'Handover';
  progress_pct?: number;
  delivery_date?: string;
  status?: 'On track' | 'Delayed' | 'Completed';
  contract_value?: number;
  notes?: string;
  is_demo?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** project_stages */
export interface ProjectStages {
  id: string;
  project_id: string;
  stage: string;
  sort: number;
  status?: 'Pending' | 'In progress' | 'Done';
  done_at?: string;
}

/** project_milestones */
export interface ProjectMilestones {
  id: string;
  project_id: string;
  label: string;
  pct?: number;
  amount?: number;
  due_date?: string;
  status?: 'Received' | 'Pending' | 'Later';
  received_at?: string;
  sort?: number;
}

/** customer_equipment */
export interface CustomerEquipment {
  id: string;
  customer_id: string;
  project_id?: string;
  name: string;
  parent_system?: string;
  product_id?: string;
  qty?: number;
  commissioned_on?: string;
  warranty_until?: string;
  replace_every_months?: number;
  last_changed_on?: string;
  next_due_on?: string;
  notes?: string;
  created_at?: string;
}

/** service_contracts */
export interface ServiceContracts {
  id: string;
  customer_id: string;
  equipment_summary?: string;
  start_date: string;
  end_date: string;
  visits_per_year?: number;
  amount?: number;
  terms_file?: string;
  renew_reminder_days?: number;
  status?: 'Active' | 'Expired' | 'Cancelled';
  created_at?: string;
}

/** service_tickets */
export interface ServiceTickets {
  id: string;
  number?: string;
  customer_id: string;
  equipment_id?: string;
  issue: string;
  priority?: 'High' | 'Normal' | 'Low';
  engineer_id?: string;
  status?: 'Open' | 'In progress' | 'Waiting parts' | 'Resolved' | 'Closed';
  photos?: unknown;
  resolution?: string;
  parts_used?: unknown;
  created_by?: string;
  created_at?: string;
  resolved_at?: string;
}

/** crm_tasks */
export interface CrmTasks {
  id: string;
  title: string;
  note?: string;
  type?: 'Call' | 'Visit' | 'Email' | 'Meeting' | 'Renewal' | 'Other';
  due_at: string;
  assignee_id?: string;
  lead_id?: string;
  customer_id?: string;
  quotation_id?: string;
  project_id?: string;
  equipment_id?: string;
  contract_id?: string;
  remind_before_minutes?: number;
  status?: 'Open' | 'Done';
  done_at?: string;
  auto_key?: string;
  created_by?: string;
  created_at?: string;
}

/** notifications */
export interface Notifications {
  id: string;
  user_id: string;
  title: string;
  body?: string;
  link?: string;
  is_read?: boolean;
  created_at?: string;
}

/** product_categories */
export interface ProductCategories {
  id: string;
  name: string;
  sort?: number;
  is_active?: boolean;
}

/** brands */
export interface Brands {
  id: string;
  name: string;
  is_active?: boolean;
}

/** price_lists */
export interface PriceLists {
  code?: string;
  name: string;
  description?: string;
  sort?: number;
  is_default?: boolean;
}

/** suppliers */
export interface Suppliers {
  id: string;
  name: string;
  supplier_type?: 'Local' | 'Overseas';
  country?: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
  payment_terms_days?: number;
  notes?: string;
  is_demo?: boolean;
  deleted_at?: string;
  created_at?: string;
  updated_at?: string;
}

/** products */
export interface Products {
  id: string;
  sku: string;
  name: string;
  category_id?: string;
  brand_id?: string;
  unit?: string;
  barcode?: string;
  tracking?: 'none' | 'serial' | 'batch_expiry';
  supplier_id?: string;
  description?: string;
  vat_rate?: number;
  min_price?: number;
  reorder_level?: number;
  max_stock?: number;
  shelf_location?: string;
  image_url?: string;
  datasheet_url?: string;
  show_on_website?: boolean;
  website_title?: string;
  website_text?: string;
  is_active?: boolean;
  is_demo?: boolean;
  deleted_at?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** product_costs  (COST DATA: only admin, accounts, store_manager, sales_manager may receive this) */
export interface ProductCosts {
  product_id?: string;
  supplier_price?: number;
  landed_addon?: number;
  purchase_price?: number;
  updated_at?: string;
}

/** product_prices */
export interface ProductPrices {
  product_id: string;
  price_list: string;
  price: number;
  updated_at?: string;
}

/** purchases */
export interface Purchases {
  id: string;
  number: string;
  supplier_id: string;
  purchase_type?: 'Local' | 'Import';
  status?: 'Draft' | 'PO raised' | 'Shipped' | 'At customs' | 'Part received' | 'Received' | 'Cancelled';
  po_date?: string;
  shipped_date?: string;
  customs_date?: string;
  expected_date?: string;
  alloc_mode?: 'value' | 'quantity';
  goods_value?: number;
  extra_costs_total?: number;
  total_landed?: number;
  paid_amount?: number;
  due_date?: string;
  exchange_rate_note?: string;
  attachments?: unknown;
  notes?: string;
  is_demo?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/** purchase_items */
export interface PurchaseItems {
  id: string;
  purchase_id: string;
  product_id: string;
  qty: number;
  received_qty?: number;
  supplier_price?: number;
  landed_addon?: number;
  landed_unit_cost?: number;
  goods_total?: number;
  landed_total?: number;
}

/** purchase_costs */
export interface PurchaseCosts {
  id: string;
  purchase_id: string;
  kind: 'freight' | 'customs' | 'cnf' | 'other';
  label?: string;
  amount: number;
}

/** warehouse_receipts */
export interface WarehouseReceipts {
  id: string;
  number: string;
  purchase_id: string;
  warehouse_id: string;
  received_by?: string;
  received_at?: string;
}

/** warehouse_receipt_items */
export interface WarehouseReceiptItems {
  id: string;
  receipt_id: string;
  purchase_item_id: string;
  product_id: string;
  qty: number;
  batch_no?: string;
  expiry_date?: string;
  serials?: string[];
}

/** supplier_payments */
export interface SupplierPayments {
  id: string;
  supplier_id: string;
  purchase_id?: string;
  amount: number;
  method?: string;
  reference?: string;
  paid_at?: string;
  paid_by?: string;
}

/** stock_movements */
export interface StockMovements {
  id: number;
  product_id: string;
  warehouse_id: string;
  qty: number;
  move_type: 'opening' | 'purchase' | 'sale' | 'sale_return' | 'transfer_out' | 'transfer_in' | 'adjustment' | 'project_issue' | 'damaged';
  ref_type?: string;
  ref_id?: string;
  ref_label?: string;
  batch_no?: string;
  expiry_date?: string;
  serials?: string[];
  note?: string;
  is_demo?: boolean;
  created_by?: string;
  created_at?: string;
}

/** stock_transfers */
export interface StockTransfers {
  id: string;
  number: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  status?: 'In transit' | 'Received' | 'Cancelled';
  note?: string;
  sent_by?: string;
  sent_at?: string;
  received_by?: string;
  received_at?: string;
}

/** stock_transfer_items */
export interface StockTransferItems {
  id: string;
  transfer_id: string;
  product_id: string;
  qty: number;
}

/** sales */
export interface Sales {
  id: string;
  doc_type?: 'invoice' | 'order';
  number: string;
  customer_id?: string;
  warehouse_id: string;
  channel?: 'POS' | 'Order' | 'Project';
  price_list?: string;
  quotation_id?: string;
  project_id?: string;
  subtotal?: number;
  discount?: number;
  taxable?: number;
  vat_amount?: number;
  total?: number;
  paid_amount?: number;
  credited_amount?: number;
  due_amount?: number;
  status?: 'paid' | 'partial' | 'due' | 'void' | 'open';
  sold_by?: string;
  sold_at?: string;
  due_date?: string;
  notes?: string;
  share_token?: string;
  share_expires_at?: string;
  is_demo?: boolean;
  created_at?: string;
  updated_at?: string;
}

/** sale_items */
export interface SaleItems {
  id: string;
  sale_id: string;
  product_id?: string;
  sku?: string;
  description: string;
  qty: number;
  unit?: string;
  unit_price: number;
  line_discount?: number;
  vat_rate?: number;
  line_total?: number;
  sort?: number;
}

/** sale_item_costs  (COST DATA: only admin, accounts, store_manager, sales_manager may receive this) */
export interface SaleItemCosts {
  sale_item_id?: string;
  unit_cost?: number;
}

/** payments */
export interface Payments {
  id: string;
  sale_id?: string;
  customer_id?: string;
  kind?: 'receipt' | 'refund';
  amount: number;
  method: 'Cash' | 'bKash' | 'Nagad' | 'Card' | 'Bank transfer' | 'Cheque';
  reference?: string;
  paid_at?: string;
  received_by?: string;
}

/** sale_returns */
export interface SaleReturns {
  id: string;
  number: string;
  sale_id: string;
  customer_id?: string;
  warehouse_id: string;
  outcome: 'credit_note' | 'refund' | 'replacement';
  total?: number;
  note?: string;
  created_by?: string;
  created_at?: string;
}

/** sale_return_items */
export interface SaleReturnItems {
  id: string;
  return_id: string;
  sale_item_id: string;
  product_id?: string;
  qty: number;
  credit_amount?: number;
}

/** held_bills */
export interface HeldBills {
  id: string;
  user_id?: string;
  warehouse_id?: string;
  customer_id?: string;
  label?: string;
  payload: unknown;
  created_at?: string;
}

/** delivery_challans */
export interface DeliveryChallans {
  id: string;
  number: string;
  sale_id: string;
  note?: string;
  created_by?: string;
  created_at?: string;
}
