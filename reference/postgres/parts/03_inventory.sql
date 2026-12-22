-- ---------------------------------------------------------------------
-- 03 INVENTORY + POS
-- ---------------------------------------------------------------------
create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0,
  is_active boolean not null default true
);

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true
);

create table public.price_lists (
  code text primary key,                    -- retail, dealer, project
  name text not null,
  description text,
  sort int not null default 0,
  is_default boolean not null default false
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  supplier_type text not null default 'Local' check (supplier_type in ('Local', 'Overseas')),
  country text,
  contact_person text,
  phone text,
  email text,
  address text,
  payment_terms_days int default 30,
  notes text,
  is_demo boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  name text not null,
  category_id uuid references public.product_categories(id),
  brand_id uuid references public.brands(id),
  unit text not null default 'pc',
  barcode text,
  tracking text not null default 'none' check (tracking in ('none', 'serial', 'batch_expiry')),
  supplier_id uuid references public.suppliers(id),
  description text,
  vat_rate numeric(5,2) not null default 15,
  min_price numeric(14,2),                  -- lowest allowed price (cashier limit)
  reorder_level numeric(14,3) not null default 0,
  max_stock numeric(14,3),
  shelf_location text,
  image_url text,
  datasheet_url text,
  show_on_website boolean not null default false,
  website_title text,
  website_text text,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  deleted_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_barcode_uidx on public.products (barcode) where barcode is not null;
create index products_name_trgm on public.products using gin (name gin_trgm_ops);
create index products_sku_trgm on public.products using gin (sku gin_trgm_ops);
create index products_category_idx on public.products (category_id);

-- COST DATA: separate table so RLS can hide it from cashier and sales executive.
create table public.product_costs (
  product_id uuid primary key references public.products(id) on delete cascade,
  supplier_price numeric(14,2) not null default 0,
  landed_addon numeric(14,2) not null default 0,
  purchase_price numeric(14,2) not null default 0,   -- landed purchase price
  updated_at timestamptz not null default now()
);

create table public.product_prices (
  product_id uuid not null references public.products(id) on delete cascade,
  price_list text not null references public.price_lists(code),
  price numeric(14,2) not null check (price >= 0),
  updated_at timestamptz not null default now(),
  primary key (product_id, price_list)
);

alter table public.cms_catalog_items add constraint cms_items_product_fk foreign key (product_id) references public.products(id) on delete set null;
alter table public.quotation_items add constraint quotation_items_product_fk foreign key (product_id) references public.products(id) on delete set null;
alter table public.customer_equipment add constraint equipment_product_fk foreign key (product_id) references public.products(id) on delete set null;
alter table public.website_inquiries add constraint inquiries_product_fk foreign key (product_id) references public.products(id) on delete set null;

-- Purchases ---------------------------------------------------------
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- PO-0044
  supplier_id uuid not null references public.suppliers(id),
  purchase_type text not null default 'Local' check (purchase_type in ('Local', 'Import')),
  status text not null default 'Draft' check (status in ('Draft', 'PO raised', 'Shipped', 'At customs', 'Part received', 'Received', 'Cancelled')),
  po_date date not null default current_date,
  shipped_date date,
  customs_date date,
  expected_date date,
  alloc_mode text not null default 'value' check (alloc_mode in ('value', 'quantity')),
  goods_value numeric(14,2) not null default 0,
  extra_costs_total numeric(14,2) not null default 0,
  total_landed numeric(14,2) not null default 0,
  paid_amount numeric(14,2) not null default 0,
  due_date date,
  exchange_rate_note text,
  attachments jsonb not null default '[]'::jsonb,
  notes text,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  received_qty numeric(14,3) not null default 0,
  supplier_price numeric(14,2) not null default 0,
  landed_addon numeric(14,2) not null default 0,
  landed_unit_cost numeric(14,2) generated always as (supplier_price + landed_addon) stored,
  goods_total numeric(14,2) generated always as (round(qty * supplier_price, 2)) stored,
  landed_total numeric(14,2) generated always as (round(qty * (supplier_price + landed_addon), 2)) stored
);
create index purchase_items_p_idx on public.purchase_items (purchase_id);

create table public.purchase_costs (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases(id) on delete cascade,
  kind text not null check (kind in ('freight', 'customs', 'cnf', 'other')),
  label text,
  amount numeric(14,2) not null check (amount >= 0)
);

create table public.warehouse_receipts (          -- GRN
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- GRN-0031
  purchase_id uuid not null references public.purchases(id),
  warehouse_id uuid not null references public.warehouses(id),
  received_by uuid default auth.uid(),
  received_at timestamptz not null default now()
);

create table public.warehouse_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.warehouse_receipts(id) on delete cascade,
  purchase_item_id uuid not null references public.purchase_items(id),
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  batch_no text,
  expiry_date date,
  serials text[]
);

create table public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id),
  purchase_id uuid references public.purchases(id),
  amount numeric(14,2) not null check (amount > 0),
  method text not null default 'Bank transfer',
  reference text,
  paid_at timestamptz not null default now(),
  paid_by uuid default auth.uid()
);

-- Stock ledger: single source of truth ------------------------------
create table public.stock_movements (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products(id),
  warehouse_id uuid not null references public.warehouses(id),
  qty numeric(14,3) not null,               -- signed: + in, - out
  move_type text not null check (move_type in (
    'opening', 'purchase', 'sale', 'sale_return', 'transfer_out', 'transfer_in', 'adjustment', 'project_issue', 'damaged')),
  ref_type text,
  ref_id uuid,
  ref_label text,                           -- INV-2026-0412, TR-0087, 'Damaged in store'
  batch_no text,
  expiry_date date,
  serials text[],
  note text,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index stock_mv_pw_idx on public.stock_movements (product_id, warehouse_id);
create index stock_mv_time_idx on public.stock_movements (created_at desc);

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- TR-0087
  from_warehouse_id uuid not null references public.warehouses(id),
  to_warehouse_id uuid not null references public.warehouses(id),
  status text not null default 'In transit' check (status in ('In transit', 'Received', 'Cancelled')),
  note text,
  sent_by uuid default auth.uid(),
  sent_at timestamptz not null default now(),
  received_by uuid,
  received_at timestamptz,
  check (from_warehouse_id <> to_warehouse_id)
);

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  product_id uuid not null references public.products(id),
  qty numeric(14,3) not null check (qty > 0)
);

-- Sales ------------------------------------------------------------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null default 'invoice' check (doc_type in ('invoice', 'order')),
  number text not null unique,              -- INV-2026-0412 or SO-2026-0007
  customer_id uuid references public.customers(id),
  warehouse_id uuid not null references public.warehouses(id),
  channel text not null default 'POS' check (channel in ('POS', 'Order', 'Project')),
  price_list text default 'retail',
  quotation_id uuid references public.quotations(id) on delete set null,
  project_id uuid references public.crm_projects(id) on delete set null,
  subtotal numeric(14,2) not null default 0,
  discount numeric(14,2) not null default 0,
  taxable numeric(14,2) not null default 0,
  vat_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  paid_amount numeric(14,2) not null default 0,    -- receipts minus refunds
  credited_amount numeric(14,2) not null default 0,
  due_amount numeric(14,2) generated always as (total - paid_amount - credited_amount) stored,
  status text not null default 'due' check (status in ('paid', 'partial', 'due', 'void', 'open')),
  sold_by uuid default auth.uid(),
  sold_at timestamptz not null default now(),
  due_date date,
  notes text,
  share_token uuid not null default gen_random_uuid(),
  share_expires_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sales_customer_idx on public.sales (customer_id, sold_at desc);
create index sales_time_idx on public.sales (sold_at desc);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid references public.products(id),
  sku text,
  description text not null,
  qty numeric(14,3) not null check (qty > 0),
  unit text,
  unit_price numeric(14,2) not null,
  line_discount numeric(14,2) not null default 0,
  vat_rate numeric(5,2) not null default 15,
  line_total numeric(14,2) generated always as (round(qty * unit_price - line_discount, 2)) stored,
  sort int not null default 0
);
create index sale_items_sale_idx on public.sale_items (sale_id);

-- COST SNAPSHOT per sold line: separate table so RLS can hide it.
create table public.sale_item_costs (
  sale_item_id uuid primary key references public.sale_items(id) on delete cascade,
  unit_cost numeric(14,2) not null default 0
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid references public.sales(id) on delete cascade,
  customer_id uuid references public.customers(id),
  kind text not null default 'receipt' check (kind in ('receipt', 'refund')),
  amount numeric(14,2) not null,            -- refunds are stored negative
  method text not null check (method in ('Cash', 'bKash', 'Nagad', 'Card', 'Bank transfer', 'Cheque')),
  reference text,
  paid_at timestamptz not null default now(),
  received_by uuid default auth.uid()
);
create index payments_sale_idx on public.payments (sale_id);

create table public.sale_returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- CN-2026-0003
  sale_id uuid not null references public.sales(id),
  customer_id uuid references public.customers(id),
  warehouse_id uuid not null references public.warehouses(id),
  outcome text not null check (outcome in ('credit_note', 'refund', 'replacement')),
  total numeric(14,2) not null default 0,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.sale_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sale_returns(id) on delete cascade,
  sale_item_id uuid not null references public.sale_items(id),
  product_id uuid references public.products(id),
  qty numeric(14,3) not null check (qty > 0),
  credit_amount numeric(14,2) not null default 0
);

create table public.held_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  warehouse_id uuid references public.warehouses(id),
  customer_id uuid references public.customers(id),
  label text,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.delivery_challans (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- DC-0001
  sale_id uuid not null references public.sales(id) on delete cascade,
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create trigger trg_suppliers_upd before update on public.suppliers for each row execute function public.set_updated_at();
create trigger trg_products_upd before update on public.products for each row execute function public.set_updated_at();
create trigger trg_purchases_upd before update on public.purchases for each row execute function public.set_updated_at();
create trigger trg_sales_upd before update on public.sales for each row execute function public.set_updated_at();

-- audit price and cost changes
create trigger trg_audit_products after update or delete on public.products for each row execute function public.audit_changes();
create trigger trg_audit_prices after insert or update or delete on public.product_prices for each row execute function public.audit_changes();
create trigger trg_audit_costs after insert or update or delete on public.product_costs for each row execute function public.audit_changes();
create trigger trg_audit_sales after delete on public.sales for each row execute function public.audit_changes();
