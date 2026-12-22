-- =====================================================================
-- UH Technologies platform: Supabase schema
-- Run in Supabase SQL editor (or as one migration). Safe to run once on an empty project.
-- Order: 01 core -> 02 cms + crm -> 03 inventory -> 04 functions -> 05 views -> 06 rls + storage -> 07 seed
-- Cost fields (purchase price, landed cost, profit) live in separate tables so RLS can hide them from cashiers.
-- =====================================================================

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------
-- 01 CORE
-- ---------------------------------------------------------------------
create type public.app_role as enum (
  'admin', 'sales_manager', 'sales_executive', 'engineer',
  'accounts', 'store_manager', 'cashier', 'content_editor'
);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create table public.branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  address text,
  phone text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches(id),
  code text not null unique,
  name text not null,
  kind text not null default 'store' check (kind in ('store', 'site', 'damaged')),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  phone text,
  avatar_url text,
  branch_id uuid references public.branches(id),
  warehouse_id uuid references public.warehouses(id),
  is_active boolean not null default true,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Roles are in their own table. Never store roles on profiles.
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

create or replace function public.has_any_role(_user_id uuid, _roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = any(_roles))
$$;

-- Convenience wrappers for the signed-in user (used by RLS and RPCs).
create or replace function public.me_has_any(_roles public.app_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_role(auth.uid(), _roles)
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(auth.uid(), 'admin')
$$;

-- Roles allowed to see purchase price, landed cost, profit and margin.
create or replace function public.can_see_cost()
returns boolean language sql stable security definer set search_path = public as $$
  select public.has_any_role(auth.uid(), array['admin','accounts','store_manager','sales_manager']::public.app_role[])
$$;

create or replace function public.my_warehouse()
returns uuid language sql stable security definer set search_path = public as $$
  select warehouse_id from public.profiles where id = auth.uid()
$$;

create or replace function public.my_branch()
returns uuid language sql stable security definer set search_path = public as $$
  select branch_id from public.profiles where id = auth.uid()
$$;

-- Create profile on signup. The very first user becomes admin (bootstrap).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;

  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin');
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role matrix shown in Settings. RLS policies are the real enforcement; this table drives the UI.
create table public.role_permissions (
  role public.app_role not null,
  resource text not null,
  level text not null check (level in ('full', 'own', 'view', 'hidden', 'none')),
  primary key (role, resource)
);

-- Company settings (single row)
create table public.company_settings (
  id boolean primary key default true check (id),
  legal_name text not null default 'UH Technologies',
  trade_name text default 'UH Technologies',
  tagline text default 'Your Readiness, Our Mission',
  bin_number text,
  address text,
  phone text default '+880 1865562283',
  email text default 'info@uhtechnobd.com',
  website text default 'www.uhtechnobd.com',
  logo_url text,
  currency text not null default 'BDT',
  vat_rate numeric(5,2) not null default 15,
  vat_mode text not null default 'exclusive' check (vat_mode in ('exclusive', 'inclusive')),
  cost_method text not null default 'weighted_average' check (cost_method in ('weighted_average', 'last_cost')),
  allow_negative_stock boolean not null default false,
  block_over_credit boolean not null default false,
  quotation_discount_limit_pct numeric(5,2) not null default 5,
  cashier_discount_limit_pct numeric(5,2) not null default 5,
  invoice_footer text default 'Thank you for your business.',
  invoice_terms text default 'Warranty follows the manufacturer''s terms. Goods can be returned within 7 days if unused and sealed.',
  show_amount_in_words boolean not null default true,
  week_start_day int not null default 0,
  updated_at timestamptz not null default now()
);

-- Gapless, per-year document numbers
create table public.number_sequences (
  code text not null,
  year int not null default 0,
  last_value bigint not null default 0,
  primary key (code, year)
);

-- _yearly = true  -> PREFIX + YYYY + '-' + 0001   (INV-2026-0412)
-- _yearly = false -> PREFIX + 0044                 (PO-0044)
create or replace function public.next_doc_number(_code text, _prefix text, _pad int default 4, _yearly boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_year int := case when _yearly then extract(year from now())::int else 0 end;
  v_val bigint;
begin
  insert into public.number_sequences as s (code, year, last_value)
  values (_code, v_year, 1)
  on conflict (code, year) do update set last_value = s.last_value + 1
  returning s.last_value into v_val;

  return _prefix || case when _yearly then v_year::text || '-' else '' end || lpad(v_val::text, _pad, '0');
end $$;

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  table_name text not null,
  row_id text,
  action text not null,
  old_data jsonb,
  new_data jsonb
);
create index audit_log_table_idx on public.audit_log (table_name, at desc);

create or replace function public.audit_changes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (table_name, row_id, action, old_data, new_data)
  values (
    tg_table_name,
    coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id'), (to_jsonb(new) ->> 'product_id'), (to_jsonb(old) ->> 'product_id')),
    tg_op,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

-- Master data for dropdowns: lead sources, industries, lost reasons, product interests,
-- quotation terms templates, message templates.
create table public.master_data (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  label text not null,
  meta jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  is_active boolean not null default true,
  unique (kind, label)
);

create trigger trg_branches_upd before update on public.branches for each row execute function public.set_updated_at();
create trigger trg_warehouses_upd before update on public.warehouses for each row execute function public.set_updated_at();
create trigger trg_profiles_upd before update on public.profiles for each row execute function public.set_updated_at();
create trigger trg_audit_user_roles after insert or update or delete on public.user_roles for each row execute function public.audit_changes();
-- ---------------------------------------------------------------------
-- 02 CMS
-- Pages and global settings use draft + publish. Collections (catalog, industries, brands,
-- projects) are live: the `visible` flag controls what the public sees.
-- ---------------------------------------------------------------------
create table public.cms_media (
  id uuid primary key default gen_random_uuid(),
  bucket text not null default 'cms-media',
  path text not null,
  url text not null,
  filename text,
  mime_type text,
  size_bytes bigint,
  width int,
  height int,
  alt text not null default '',
  tags text[] not null default '{}',
  folder text,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket, path)
);

create table public.cms_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,                -- '/', '/about', '/contact'
  title text not null,
  template text not null default 'page',
  status text not null default 'draft' check (status in ('draft', 'published')),
  is_core boolean not null default false,   -- core pages cannot be deleted
  seo jsonb not null default '{}'::jsonb,   -- {title, description, og_image, noindex}
  published_version_id uuid,
  published_snapshot jsonb,                 -- what the public site renders
  has_unpublished_changes boolean not null default false,
  published_at timestamptz,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cms_sections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.cms_pages(id) on delete cascade,
  sort int not null default 0,
  type text not null,                       -- hero, stats, about_split, card_grid ... (see 04-cms.json)
  label text,
  content jsonb not null default '{}'::jsonb,
  style jsonb not null default '{}'::jsonb, -- {background, spacing, align, width}
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cms_sections_page_idx on public.cms_sections (page_id, sort);

create table public.cms_page_versions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.cms_pages(id) on delete cascade,
  version_no int not null,
  snapshot jsonb not null,                  -- {title, seo, sections:[{id,type,content,style,visible}]}
  note text,
  published_by uuid default auth.uid(),
  published_at timestamptz not null default now(),
  unique (page_id, version_no)
);
alter table public.cms_pages
  add constraint cms_pages_published_version_fk
  foreign key (published_version_id) references public.cms_page_versions(id) on delete set null;

-- keys: 'header', 'footer', 'site' (contact, offices, social, seo defaults)
create table public.cms_settings (
  key text primary key,
  draft jsonb not null default '{}'::jsonb,
  published jsonb not null default '{}'::jsonb,
  has_unpublished_changes boolean not null default false,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create table public.cms_catalog_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  intro text,
  image jsonb,                              -- {url, alt, media_id}
  seo jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cms_catalog_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.cms_catalog_categories(id) on delete cascade,
  slug text not null,
  title text not null,
  summary text,
  body text,                                -- sanitized HTML
  extra_blocks jsonb not null default '[]'::jsonb,   -- [{title, text}]
  specs jsonb not null default '[]'::jsonb,          -- [{label, value}]
  applications jsonb not null default '[]'::jsonb,   -- [text]
  brands jsonb not null default '[]'::jsonb,         -- [brand name]
  image jsonb,
  gallery jsonb not null default '[]'::jsonb,
  product_id uuid,                          -- optional link to inventory product (FK added later)
  seo jsonb not null default '{}'::jsonb,
  sort int not null default 0,
  visible boolean not null default true,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (category_id, slug)
);

create table public.cms_industries (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  text text,
  icon text,
  image jsonb,
  sort int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cms_brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  grp text,                                 -- Membranes, Filtration media, Resins and chemicals ...
  logo jsonb,
  url text,
  sort int not null default 0,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cms_projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  category text,
  location text,
  capacity text,
  year int,
  client_name text,
  summary text,
  body text,
  cover_image jsonb,
  gallery jsonb not null default '[]'::jsonb,
  seo jsonb not null default '{}'::jsonb,
  featured boolean not null default false,
  is_sample boolean not null default false,
  visible boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 02 CRM  (customers table is shared with Inventory)
-- ---------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  customer_type text not null default 'Corporate' check (customer_type in ('Corporate', 'Dealer', 'Cash', 'Individual')),
  industry text,
  phone text,
  email text,
  address text,
  city text,
  branch_id uuid references public.branches(id),
  tax_id text,
  credit_limit numeric(14,2),
  default_price_list text default 'retail',
  owner_id uuid references auth.users(id),          -- account owner
  is_walk_in boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive')),
  notes text,
  is_demo boolean not null default false,
  deleted_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_name_trgm on public.customers using gin (name gin_trgm_ops);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  name text not null,
  designation text,
  phone text,
  email text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.website_inquiries (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'contact' check (kind in ('contact', 'quote')),
  full_name text not null,
  company text,
  phone text,
  email text,
  interest text,
  city text,
  message text,
  water_source text,
  tds_ppm numeric,
  iron_ppm numeric,
  capacity text,
  target_date date,
  attachment_path text,
  source_page text,
  product_id uuid,
  status text not null default 'new' check (status in ('new', 'in_progress', 'converted', 'spam')),
  assigned_to uuid references auth.users(id),
  lead_id uuid,
  created_at timestamptz not null default now()
);

create table public.crm_leads (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  contact_person text,
  phone text,
  email text,
  source text not null default 'Website',
  product_interest text,
  branch_id uuid references public.branches(id),
  expected_capacity text,
  expected_value numeric(14,2) not null default 0,
  stage text not null default 'New' check (stage in ('New', 'Contacted', 'Site survey', 'Quotation sent', 'Negotiation', 'Won', 'Lost')),
  lost_reason text,
  owner_id uuid references auth.users(id),
  customer_id uuid references public.customers(id),
  inquiry_id uuid references public.website_inquiries(id),
  next_followup_at timestamptz,
  notes text,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stage_changed_at timestamptz not null default now()
);
create index crm_leads_stage_idx on public.crm_leads (stage, owner_id);
alter table public.website_inquiries
  add constraint website_inquiries_lead_fk foreign key (lead_id) references public.crm_leads(id) on delete set null;

create table public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete cascade,
  lead_id uuid references public.crm_leads(id) on delete cascade,
  entity_type text,                         -- quotation, project, survey, service ...
  entity_id uuid,
  type text not null default 'note' check (type in ('call', 'visit', 'email', 'whatsapp', 'meeting', 'note', 'system')),
  title text not null,
  body text,
  outcome text,
  occurred_at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index crm_activities_customer_idx on public.crm_activities (customer_id, occurred_at desc);
create index crm_activities_lead_idx on public.crm_activities (lead_id, occurred_at desc);

create table public.site_surveys (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.crm_leads(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  site_address text,
  visit_date date,
  engineer_id uuid references auth.users(id),
  water_source text,
  tds_ppm numeric,
  iron_ppm numeric,
  ph numeric,
  hardness_ppm numeric,
  turbidity numeric,
  application text,
  required_capacity text,
  hours_per_day numeric,
  space_available text,
  power_supply text,
  target_date date,
  notes text,
  photos jsonb not null default '[]'::jsonb,        -- [{label, path}]
  recommended jsonb not null default '[]'::jsonb,   -- ['Iron Removal Plant', 'RO plant 10 m3/hr']
  status text not null default 'draft' check (status in ('draft', 'submitted')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  number text not null,                     -- QT-2026-0148
  version int not null default 1,
  parent_id uuid references public.quotations(id),
  customer_id uuid references public.customers(id),
  contact_id uuid references public.contacts(id),
  lead_id uuid references public.crm_leads(id),
  survey_id uuid references public.site_surveys(id),
  status text not null default 'Draft' check (status in ('Draft', 'Awaiting approval', 'Sent', 'Approved', 'Rejected', 'Expired')),
  valid_until date,
  subtotal numeric(14,2) not null default 0,
  discount_pct numeric(5,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  vat_rate numeric(5,2) not null default 15,
  vat_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  terms jsonb not null default '{}'::jsonb, -- {delivery_time, payment, warranty, payment_milestones:[{label,pct}]}
  needs_approval boolean not null default false,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  sent_at timestamptz,
  opened_at timestamptz,
  view_token uuid not null default gen_random_uuid(),
  owner_id uuid references auth.users(id) default auth.uid(),
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (number, version)
);

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations(id) on delete cascade,
  sort int not null default 0,
  product_id uuid,                          -- FK to products added after inventory tables
  description text not null,
  sub_description text,
  brand text,
  qty numeric(14,3) not null default 1,
  unit text default 'pc',
  unit_price numeric(14,2) not null default 0,
  line_total numeric(14,2) generated always as (round(qty * unit_price, 2)) stored,
  is_optional boolean not null default false
);
create index quotation_items_q_idx on public.quotation_items (quotation_id, sort);

create table public.quotation_brand_options (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.quotation_items(id) on delete cascade,
  label text,
  brand text not null,
  price numeric(14,2) not null default 0,
  note text,
  is_selected boolean not null default false,
  sort int not null default 0
);

create table public.crm_projects (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,              -- PRJ-0031
  title text not null,
  customer_id uuid references public.customers(id),
  quotation_id uuid references public.quotations(id) on delete set null,
  engineer_id uuid references auth.users(id),
  stage text not null default 'Order confirmed' check (stage in ('Order confirmed', 'Design', 'Procurement', 'Delivery', 'Installation', 'Commissioning', 'Handover')),
  progress_pct int not null default 0 check (progress_pct between 0 and 100),
  delivery_date date,
  status text not null default 'On track' check (status in ('On track', 'Delayed', 'Completed')),
  contract_value numeric(14,2) not null default 0,
  notes text,
  is_demo boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.project_stages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.crm_projects(id) on delete cascade,
  stage text not null,
  sort int not null,
  status text not null default 'Pending' check (status in ('Pending', 'In progress', 'Done')),
  done_at date,
  unique (project_id, stage)
);

create table public.project_milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.crm_projects(id) on delete cascade,
  label text not null,                      -- Advance 50%
  pct numeric(5,2),
  amount numeric(14,2) not null default 0,
  due_date date,
  status text not null default 'Later' check (status in ('Received', 'Pending', 'Later')),
  received_at date,
  sort int not null default 0
);

create table public.customer_equipment (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  project_id uuid references public.crm_projects(id) on delete set null,
  name text not null,                       -- RO plant, 5 m3/hr
  parent_system text,                       -- groups parts under a system
  product_id uuid,
  qty numeric(14,3) default 1,
  commissioned_on date,
  warranty_until date,
  replace_every_months int,
  last_changed_on date,
  next_due_on date,                         -- maintained by trigger
  notes text,
  created_at timestamptz not null default now()
);

create or replace function public.equipment_set_next_due()
returns trigger language plpgsql as $$
begin
  if new.replace_every_months is not null and coalesce(new.last_changed_on, new.commissioned_on) is not null then
    new.next_due_on := (coalesce(new.last_changed_on, new.commissioned_on) + make_interval(months => new.replace_every_months))::date;
  else
    new.next_due_on := null;
  end if;
  return new;
end $$;
create trigger trg_equipment_due before insert or update on public.customer_equipment
  for each row execute function public.equipment_set_next_due();

create table public.service_contracts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  equipment_summary text,
  start_date date not null,
  end_date date not null,
  visits_per_year int default 4,
  amount numeric(14,2) default 0,
  terms_file text,
  renew_reminder_days int not null default 30,
  status text not null default 'Active' check (status in ('Active', 'Expired', 'Cancelled')),
  created_at timestamptz not null default now()
);

create table public.service_tickets (
  id uuid primary key default gen_random_uuid(),
  number text,
  customer_id uuid not null references public.customers(id) on delete cascade,
  equipment_id uuid references public.customer_equipment(id) on delete set null,
  issue text not null,
  priority text not null default 'Normal' check (priority in ('High', 'Normal', 'Low')),
  engineer_id uuid references auth.users(id),
  status text not null default 'Open' check (status in ('Open', 'In progress', 'Waiting parts', 'Resolved', 'Closed')),
  photos jsonb not null default '[]'::jsonb,
  resolution text,
  parts_used jsonb not null default '[]'::jsonb,    -- [{product_id, qty}]
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  note text,
  type text not null default 'Call' check (type in ('Call', 'Visit', 'Email', 'Meeting', 'Renewal', 'Other')),
  due_at timestamptz not null,
  assignee_id uuid references auth.users(id),
  lead_id uuid references public.crm_leads(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  quotation_id uuid references public.quotations(id) on delete cascade,
  project_id uuid references public.crm_projects(id) on delete cascade,
  equipment_id uuid references public.customer_equipment(id) on delete cascade,
  contract_id uuid references public.service_contracts(id) on delete cascade,
  remind_before_minutes int default 30,
  status text not null default 'Open' check (status in ('Open', 'Done')),
  done_at timestamptz,
  auto_key text unique,                     -- prevents duplicate auto tasks
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index crm_tasks_due_idx on public.crm_tasks (assignee_id, status, due_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, is_read, created_at desc);

-- updated_at triggers
create trigger trg_cms_media_upd before update on public.cms_media for each row execute function public.set_updated_at();
create trigger trg_cms_pages_upd before update on public.cms_pages for each row execute function public.set_updated_at();
create trigger trg_cms_sections_upd before update on public.cms_sections for each row execute function public.set_updated_at();
create trigger trg_cms_cat_upd before update on public.cms_catalog_categories for each row execute function public.set_updated_at();
create trigger trg_cms_item_upd before update on public.cms_catalog_items for each row execute function public.set_updated_at();
create trigger trg_cms_ind_upd before update on public.cms_industries for each row execute function public.set_updated_at();
create trigger trg_cms_brand_upd before update on public.cms_brands for each row execute function public.set_updated_at();
create trigger trg_cms_proj_upd before update on public.cms_projects for each row execute function public.set_updated_at();
create trigger trg_customers_upd before update on public.customers for each row execute function public.set_updated_at();
create trigger trg_leads_upd before update on public.crm_leads for each row execute function public.set_updated_at();
create trigger trg_surveys_upd before update on public.site_surveys for each row execute function public.set_updated_at();
create trigger trg_quotations_upd before update on public.quotations for each row execute function public.set_updated_at();
create trigger trg_projects_upd before update on public.crm_projects for each row execute function public.set_updated_at();

-- lead stage change timestamp
create or replace function public.leads_stage_changed()
returns trigger language plpgsql as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
  end if;
  return new;
end $$;
create trigger trg_leads_stage before update on public.crm_leads for each row execute function public.leads_stage_changed();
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
-- ---------------------------------------------------------------------
-- 04 FUNCTIONS (business logic, all security definer with explicit role checks)
-- ---------------------------------------------------------------------

-- ===== CMS ============================================================
create or replace function public.cms_touch_page()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_page uuid := coalesce(new.page_id, old.page_id);
begin
  update public.cms_pages
     set has_unpublished_changes = true, updated_by = auth.uid(), updated_at = now()
   where id = v_page;
  return null;
end $$;
create trigger trg_cms_sections_touch
  after insert or update or delete on public.cms_sections
  for each row execute function public.cms_touch_page();

create or replace function public.cms_touch_settings()
returns trigger language plpgsql as $$
begin
  if new.draft is distinct from old.draft then
    new.has_unpublished_changes := true;
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;
create trigger trg_cms_settings_touch before update on public.cms_settings
  for each row execute function public.cms_touch_settings();

create or replace function public.cms_publish_page(_page_id uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_sections jsonb;
  v_no int;
  v_id uuid;
  v_snapshot jsonb;
begin
  if not public.me_has_any(array['admin','content_editor']::public.app_role[]) then
    raise exception 'Not allowed to publish';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'type', s.type, 'label', s.label, 'content', s.content, 'style', s.style, 'visible', s.visible
         ) order by s.sort), '[]'::jsonb)
    into v_sections
    from public.cms_sections s where s.page_id = _page_id;

  select jsonb_build_object('title', p.title, 'seo', p.seo, 'sections', v_sections)
    into v_snapshot from public.cms_pages p where p.id = _page_id;
  if v_snapshot is null then raise exception 'Page not found'; end if;

  select coalesce(max(version_no), 0) + 1 into v_no from public.cms_page_versions where page_id = _page_id;

  insert into public.cms_page_versions (page_id, version_no, snapshot, note)
  values (_page_id, v_no, v_snapshot, _note)
  returning id into v_id;

  update public.cms_pages
     set status = 'published', published_version_id = v_id, published_snapshot = v_snapshot,
         has_unpublished_changes = false, published_at = now(), updated_by = auth.uid()
   where id = _page_id;

  -- keep the last 20 versions
  delete from public.cms_page_versions
   where page_id = _page_id and version_no <= v_no - 20 and id <> v_id;
  return v_id;
end $$;

create or replace function public.cms_unpublish_page(_page_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.me_has_any(array['admin','content_editor']::public.app_role[]) then raise exception 'Not allowed'; end if;
  if exists (select 1 from public.cms_pages where id = _page_id and (slug = '/' or is_core)) then
    raise exception 'Core pages cannot be unpublished';
  end if;
  update public.cms_pages set status = 'draft', published_snapshot = null where id = _page_id;
end $$;

-- Replaces the draft sections with a stored version. Does not publish.
create or replace function public.cms_restore_version(_page_id uuid, _version_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_snap jsonb;
begin
  if not public.is_admin() then raise exception 'Only admin can restore versions'; end if;
  select snapshot into v_snap from public.cms_page_versions where id = _version_id and page_id = _page_id;
  if v_snap is null then raise exception 'Version not found'; end if;

  delete from public.cms_sections where page_id = _page_id;
  insert into public.cms_sections (page_id, sort, type, label, content, style, visible)
  select _page_id, (e.ord - 1)::int, e.elem ->> 'type', e.elem ->> 'label',
         coalesce(e.elem -> 'content', '{}'::jsonb), coalesce(e.elem -> 'style', '{}'::jsonb),
         coalesce((e.elem ->> 'visible')::boolean, true)
    from jsonb_array_elements(v_snap -> 'sections') with ordinality as e(elem, ord);

  update public.cms_pages
     set title = coalesce(v_snap ->> 'title', title), seo = coalesce(v_snap -> 'seo', seo), has_unpublished_changes = true
   where id = _page_id;
end $$;

create or replace function public.cms_publish_settings(_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.me_has_any(array['admin','content_editor']::public.app_role[]) then raise exception 'Not allowed'; end if;
  update public.cms_settings
     set published = draft, has_unpublished_changes = false, published_at = now()
   where key = _key;
end $$;

-- ===== WEBSITE INQUIRY -> CRM LEAD =====================================
-- The Edge Function `submit-inquiry` inserts into website_inquiries with the service role.
-- This trigger turns every inquiry into a lead (source = 'Website') plus a follow-up task.
create or replace function public.inquiry_to_lead()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_lead uuid;
  v_branch uuid;
  v_notes text;
begin
  if new.status = 'spam' then return new; end if;

  select id into v_branch from public.branches
   where lower(name) like lower(coalesce(new.city, '')) || '%' limit 1;

  v_notes := concat_ws(E'\n',
    case when new.kind = 'quote' then 'Quote request from website' else 'Contact form from website' end,
    case when new.message is not null then 'Message: ' || new.message end,
    case when new.water_source is not null then 'Water source: ' || new.water_source end,
    case when new.tds_ppm is not null then 'TDS (ppm): ' || new.tds_ppm end,
    case when new.iron_ppm is not null then 'Iron (ppm): ' || new.iron_ppm end,
    case when new.capacity is not null then 'Required capacity: ' || new.capacity end,
    case when new.target_date is not null then 'Target date: ' || new.target_date end);

  insert into public.crm_leads (company, contact_person, phone, email, source, product_interest,
                                branch_id, expected_capacity, stage, inquiry_id, notes, created_by)
  values (coalesce(nullif(new.company, ''), new.full_name), new.full_name, new.phone, new.email, 'Website',
          new.interest, v_branch, new.capacity, 'New', new.id, v_notes, null)
  returning id into v_lead;

  insert into public.crm_tasks (title, note, type, due_at, lead_id, auto_key)
  values ('Call: ' || coalesce(nullif(new.company, ''), new.full_name),
          'New website inquiry. Call within 24 hours.', 'Call', now() + interval '24 hours', v_lead, 'inq-' || new.id);

  update public.website_inquiries set lead_id = v_lead, status = 'converted' where id = new.id;
  return new;
end $$;
create trigger trg_inquiry_to_lead after insert on public.website_inquiries
  for each row execute function public.inquiry_to_lead();

-- ===== QUOTATIONS ======================================================
create or replace function public.quotation_recalc(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sub numeric(14,2);
  v_pct numeric(5,2);
  v_vat numeric(5,2);
  v_disc numeric(14,2);
  v_limit numeric(5,2);
  v_vat_amt numeric(14,2);
begin
  select coalesce(sum(line_total), 0) into v_sub from public.quotation_items where quotation_id = _id and not is_optional;
  select discount_pct, vat_rate into v_pct, v_vat from public.quotations where id = _id;
  select quotation_discount_limit_pct into v_limit from public.company_settings limit 1;
  v_disc := round(v_sub * v_pct / 100, 2);
  v_vat_amt := round((v_sub - v_disc) * v_vat / 100, 2);
  update public.quotations
     set subtotal = v_sub, discount_amount = v_disc, vat_amount = v_vat_amt,
         total = v_sub - v_disc + v_vat_amt,
         needs_approval = (v_pct > coalesce(v_limit, 5) and approved_by is null)
   where id = _id;
end $$;

create or replace function public.quotation_items_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.quotation_recalc(coalesce(new.quotation_id, old.quotation_id));
  return null;
end $$;
create trigger trg_quotation_items_recalc after insert or update or delete on public.quotation_items
  for each row execute function public.quotation_items_after();

create or replace function public.quotation_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.quotation_recalc(new.id);
  return null;
end $$;
create trigger trg_quotation_recalc after update of discount_pct, vat_rate on public.quotations
  for each row execute function public.quotation_after_update();

-- Assign QT number on insert when empty
create or replace function public.quotation_set_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.number is null or new.number = '' then
    new.number := public.next_doc_number('quotation', 'QT-', 4, true);
  end if;
  return new;
end $$;
-- number is NOT NULL, so callers pass '' to request an auto number.
create trigger trg_quotation_number before insert on public.quotations
  for each row execute function public.quotation_set_number();

create or replace function public.quotation_approve_discount(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.me_has_any(array['admin','sales_manager']::public.app_role[]) then raise exception 'Only a manager can approve'; end if;
  update public.quotations set approved_by = auth.uid(), approved_at = now() where id = _id;
  perform public.quotation_recalc(_id);
  update public.quotations set status = 'Draft' where id = _id and status = 'Awaiting approval';
end $$;

-- Returns 'sent' or 'awaiting_approval' (discount above limit: managers are notified instead of failing).
create or replace function public.quotation_send(_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare q public.quotations%rowtype;
begin
  if not public.me_has_any(array['admin','sales_manager','sales_executive']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into q from public.quotations where id = _id;
  if q.id is null then raise exception 'Quotation not found'; end if;
  if q.needs_approval then
    update public.quotations set status = 'Awaiting approval' where id = _id;
    insert into public.notifications (user_id, title, body, link)
    select ur.user_id, 'Discount approval needed', q.number || ' has a discount of ' || q.discount_pct || '%', '/admin/crm/quotations/' || q.id
      from public.user_roles ur where ur.role in ('admin', 'sales_manager');
    return 'awaiting_approval';
  end if;
  update public.quotations set status = 'Sent', sent_at = now() where id = _id;
  insert into public.crm_tasks (title, type, due_at, assignee_id, customer_id, quotation_id, auto_key)
  values ('Follow up quotation ' || q.number, 'Call', now() + interval '3 days', q.owner_id, q.customer_id, q.id, 'qfu-' || q.id)
  on conflict (auto_key) do nothing;
  if q.lead_id is not null then
    update public.crm_leads set stage = 'Quotation sent' where id = q.lead_id and stage in ('New', 'Contacted', 'Site survey');
  end if;
  return 'sent';
end $$;

-- Duplicate as next version (v3 etc.), copies items and brand options
create or replace function public.quotation_new_version(_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  q public.quotations%rowtype;
  v_new uuid := gen_random_uuid();
  r record;
  v_item uuid;
  v_max int;
begin
  if not public.me_has_any(array['admin','sales_manager','sales_executive']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into q from public.quotations where id = _id;
  select max(version) into v_max from public.quotations where number = q.number;
  insert into public.quotations (id, number, version, parent_id, customer_id, contact_id, lead_id, survey_id, status,
                                 valid_until, discount_pct, vat_rate, terms, owner_id, created_by)
  values (v_new, q.number, v_max + 1, q.id, q.customer_id, q.contact_id, q.lead_id, q.survey_id, 'Draft',
          q.valid_until, q.discount_pct, q.vat_rate, q.terms, q.owner_id, auth.uid());
  for r in select * from public.quotation_items where quotation_id = _id order by sort loop
    v_item := gen_random_uuid();
    insert into public.quotation_items (id, quotation_id, sort, product_id, description, sub_description, brand, qty, unit, unit_price, is_optional)
    values (v_item, v_new, r.sort, r.product_id, r.description, r.sub_description, r.brand, r.qty, r.unit, r.unit_price, r.is_optional);
    insert into public.quotation_brand_options (item_id, label, brand, price, note, is_selected, sort)
    select v_item, label, brand, price, note, is_selected, sort from public.quotation_brand_options where item_id = r.id;
  end loop;
  perform public.quotation_recalc(v_new);
  return v_new;
end $$;

-- Public tracking page: records "opened by customer" and returns a safe subset (no cost, no internal ids).
create or replace function public.quotation_public_view(_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare q public.quotations%rowtype; v jsonb;
begin
  select * into q from public.quotations where view_token = _token and status in ('Sent', 'Approved', 'Rejected', 'Expired');
  if q.id is null then return null; end if;
  update public.quotations set opened_at = coalesce(opened_at, now()) where id = q.id;
  insert into public.notifications (user_id, title, body, link)
  select q.owner_id, 'Quotation opened', q.number || ' was opened by the customer', '/admin/crm/quotations/' || q.id
   where q.owner_id is not null and q.opened_at is null;
  select jsonb_build_object(
           'number', q.number, 'version', q.version, 'valid_until', q.valid_until, 'status', q.status,
           'customer', (select name from public.customers where id = q.customer_id),
           'subtotal', q.subtotal, 'discount_amount', q.discount_amount, 'vat_amount', q.vat_amount, 'total', q.total,
           'terms', q.terms,
           'items', coalesce((select jsonb_agg(jsonb_build_object('description', i.description, 'sub', i.sub_description,
                       'brand', i.brand, 'qty', i.qty, 'unit_price', i.unit_price, 'line_total', i.line_total) order by i.sort)
                       from public.quotation_items i where i.quotation_id = q.id), '[]'::jsonb))
    into v;
  return v;
end $$;

-- Approved quotation -> project (stages + payment milestones from terms.payment_milestones)
create or replace function public.quotation_to_project(_id uuid, _engineer uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  q public.quotations%rowtype;
  v_proj uuid := gen_random_uuid();
  v_stage text;
  v_i int := 0;
  m jsonb;
  v_title text;
begin
  if not public.me_has_any(array['admin','sales_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into q from public.quotations where id = _id;
  if q.id is null then raise exception 'Quotation not found'; end if;
  select description into v_title from public.quotation_items where quotation_id = _id order by sort limit 1;

  insert into public.crm_projects (id, number, title, customer_id, quotation_id, engineer_id, contract_value, delivery_date)
  values (v_proj, public.next_doc_number('project', 'PRJ-', 4, false),
          coalesce(v_title, 'Project ' || q.number), q.customer_id, q.id, _engineer, q.total, null);

  foreach v_stage in array array['Order confirmed','Design','Procurement','Delivery','Installation','Commissioning','Handover'] loop
    v_i := v_i + 1;
    insert into public.project_stages (project_id, stage, sort, status, done_at)
    values (v_proj, v_stage, v_i, case when v_i = 1 then 'Done' else 'Pending' end, case when v_i = 1 then current_date end);
  end loop;

  v_i := 0;
  for m in select * from jsonb_array_elements(coalesce(q.terms -> 'payment_milestones', '[]'::jsonb)) loop
    v_i := v_i + 1;
    insert into public.project_milestones (project_id, label, pct, amount, status, sort)
    values (v_proj, m ->> 'label', (m ->> 'pct')::numeric, round(q.total * (m ->> 'pct')::numeric / 100, 2),
            case when v_i = 1 then 'Pending' else 'Later' end, v_i);
  end loop;

  update public.quotations set status = 'Approved' where id = _id;
  if q.lead_id is not null then update public.crm_leads set stage = 'Won' where id = q.lead_id; end if;
  return v_proj;
end $$;

-- ===== STOCK ===========================================================
create or replace function public.stock_qty(_product uuid, _warehouse uuid default null)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(qty), 0) from public.stock_movements
   where product_id = _product and (_warehouse is null or warehouse_id = _warehouse)
$$;

create or replace function public.stock_adjust(_product uuid, _warehouse uuid, _delta numeric, _reason text, _note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_neg boolean;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  if coalesce(trim(_reason), '') = '' then raise exception 'Reason is required'; end if;
  if _delta = 0 then raise exception 'Quantity change is zero'; end if;
  select allow_negative_stock into v_neg from public.company_settings limit 1;
  perform pg_advisory_xact_lock(hashtextextended(_product::text || _warehouse::text, 0));
  if _delta < 0 and not v_neg and public.stock_qty(_product, _warehouse) + _delta < 0 then
    raise exception 'Adjustment would make stock negative';
  end if;
  insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_label, note)
  values (_product, _warehouse, _delta, case when lower(_reason) like 'damaged%' then 'damaged' else 'adjustment' end, _reason, _note);
end $$;

-- _lines: [{"product_id": "...", "qty": 10}]
create or replace function public.transfer_send(_from uuid, _to uuid, _lines jsonb, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_no text;
  l jsonb;
  v_neg boolean;
  v_p uuid;
  v_q numeric;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select allow_negative_stock into v_neg from public.company_settings limit 1;
  v_no := public.next_doc_number('transfer', 'TR-', 4, false);
  insert into public.stock_transfers (id, number, from_warehouse_id, to_warehouse_id, note) values (v_id, v_no, _from, _to, _note);
  for l in select * from jsonb_array_elements(_lines) loop
    v_p := (l ->> 'product_id')::uuid;
    v_q := (l ->> 'qty')::numeric;
    perform pg_advisory_xact_lock(hashtextextended(v_p::text || _from::text, 0));
    if not v_neg and public.stock_qty(v_p, _from) < v_q then
      raise exception 'Not enough stock to transfer (product %)', v_p;
    end if;
    insert into public.stock_transfer_items (transfer_id, product_id, qty) values (v_id, v_p, v_q);
    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
    values (v_p, _from, -v_q, 'transfer_out', 'transfer', v_id, v_no);
  end loop;
  return v_id;
end $$;

create or replace function public.transfer_receive(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t public.stock_transfers%rowtype; i record;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into t from public.stock_transfers where id = _id for update;
  if t.id is null or t.status <> 'In transit' then raise exception 'Transfer is not in transit'; end if;
  for i in select * from public.stock_transfer_items where transfer_id = _id loop
    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
    values (i.product_id, t.to_warehouse_id, i.qty, 'transfer_in', 'transfer', _id, t.number);
  end loop;
  update public.stock_transfers set status = 'Received', received_by = auth.uid(), received_at = now() where id = _id;
end $$;

create or replace function public.transfer_cancel(_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare t public.stock_transfers%rowtype; i record;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into t from public.stock_transfers where id = _id for update;
  if t.id is null or t.status <> 'In transit' then raise exception 'Only in-transit transfers can be cancelled'; end if;
  for i in select * from public.stock_transfer_items where transfer_id = _id loop
    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label, note)
    values (i.product_id, t.from_warehouse_id, i.qty, 'transfer_in', 'transfer', _id, t.number, 'Transfer cancelled');
  end loop;
  update public.stock_transfers set status = 'Cancelled' where id = _id;
end $$;

-- _lines: [{"product_id": "...", "qty": 3}]
create or replace function public.project_issue_materials(_project uuid, _warehouse uuid, _lines jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare l jsonb; v_p uuid; v_q numeric; v_neg boolean; v_no text;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select allow_negative_stock into v_neg from public.company_settings limit 1;
  select number into v_no from public.crm_projects where id = _project;
  for l in select * from jsonb_array_elements(_lines) loop
    v_p := (l ->> 'product_id')::uuid; v_q := (l ->> 'qty')::numeric;
    perform pg_advisory_xact_lock(hashtextextended(v_p::text || _warehouse::text, 0));
    if not v_neg and public.stock_qty(v_p, _warehouse) < v_q then raise exception 'Not enough stock (product %)', v_p; end if;
    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
    values (v_p, _warehouse, -v_q, 'project_issue', 'project', _project, v_no);
  end loop;
end $$;

-- ===== PURCHASES AND LANDED COST ======================================
-- Spreads purchase_costs over the items by value (default) or by quantity.
create or replace function public.purchase_apply_landed(_purchase uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  p public.purchases%rowtype;
  v_goods numeric(14,2);
  v_qty numeric;
  v_extra numeric(14,2);
begin
  -- auth.uid() is null for SQL editor, seeds and service-role jobs: allow those
  if auth.uid() is not null and not public.me_has_any(array['admin','store_manager','accounts']::public.app_role[]) then
    raise exception 'Not allowed';
  end if;
  select * into p from public.purchases where id = _purchase;
  select coalesce(sum(goods_total), 0), coalesce(sum(qty), 0) into v_goods, v_qty from public.purchase_items where purchase_id = _purchase;
  select coalesce(sum(amount), 0) into v_extra from public.purchase_costs where purchase_id = _purchase;

  if p.alloc_mode = 'value' and v_goods > 0 then
    update public.purchase_items set landed_addon = round(v_extra * supplier_price / v_goods, 2) where purchase_id = _purchase;
  elsif v_qty > 0 then
    update public.purchase_items set landed_addon = round(v_extra / v_qty, 2) where purchase_id = _purchase;
  end if;

  update public.purchases
     set goods_value = v_goods, extra_costs_total = v_extra,
         total_landed = (select coalesce(sum(landed_total), 0) from public.purchase_items where purchase_id = _purchase)
   where id = _purchase;
end $$;

create or replace function public.purchase_costs_after()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.purchase_apply_landed(coalesce(new.purchase_id, old.purchase_id));
  return null;
end $$;
create trigger trg_purchase_costs_recalc after insert or update or delete on public.purchase_costs
  for each row execute function public.purchase_costs_after();

-- _lines: [{"purchase_item_id": "...", "qty": 20, "batch_no": null, "expiry_date": null, "serials": ["S1","S2"]}]
create or replace function public.receive_goods(_purchase uuid, _warehouse uuid, _lines jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_receipt uuid := gen_random_uuid();
  v_no text;
  l jsonb;
  it public.purchase_items%rowtype;
  v_qty numeric;
  v_existing numeric;
  v_old_cost numeric;
  v_new_cost numeric;
  v_method text;
  v_open numeric;
  v_serials text[];
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  perform public.purchase_apply_landed(_purchase);
  select cost_method into v_method from public.company_settings limit 1;
  v_no := public.next_doc_number('grn', 'GRN-', 4, false);
  insert into public.warehouse_receipts (id, number, purchase_id, warehouse_id) values (v_receipt, v_no, _purchase, _warehouse);

  for l in select * from jsonb_array_elements(_lines) loop
    select * into it from public.purchase_items where id = (l ->> 'purchase_item_id')::uuid and purchase_id = _purchase for update;
    if it.id is null then raise exception 'Purchase line not found'; end if;
    v_qty := (l ->> 'qty')::numeric;
    if v_qty <= 0 then continue; end if;
    if it.received_qty + v_qty > it.qty then raise exception 'Received quantity exceeds ordered quantity'; end if;
    v_serials := case when l ? 'serials' and jsonb_typeof(l -> 'serials') = 'array'
                      then array(select jsonb_array_elements_text(l -> 'serials')) end;

    -- weighted average uses stock BEFORE this receipt
    v_existing := greatest(public.stock_qty(it.product_id, null), 0);
    select purchase_price into v_old_cost from public.product_costs where product_id = it.product_id;
    if v_method = 'weighted_average' and v_existing > 0 and v_old_cost is not null then
      v_new_cost := round((v_existing * v_old_cost + v_qty * it.landed_unit_cost) / (v_existing + v_qty), 2);
    else
      v_new_cost := it.landed_unit_cost;
    end if;

    insert into public.warehouse_receipt_items (receipt_id, purchase_item_id, product_id, qty, batch_no, expiry_date, serials)
    values (v_receipt, it.id, it.product_id, v_qty, l ->> 'batch_no', nullif(l ->> 'expiry_date', '')::date, v_serials);

    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label, batch_no, expiry_date, serials)
    values (it.product_id, _warehouse, v_qty, 'purchase', 'receipt', v_receipt, v_no, l ->> 'batch_no', nullif(l ->> 'expiry_date', '')::date, v_serials);

    update public.purchase_items set received_qty = received_qty + v_qty where id = it.id;

    insert into public.product_costs as pc (product_id, supplier_price, landed_addon, purchase_price)
    values (it.product_id, it.supplier_price, it.landed_addon, v_new_cost)
    on conflict (product_id) do update
      set supplier_price = excluded.supplier_price, landed_addon = excluded.landed_addon,
          purchase_price = excluded.purchase_price, updated_at = now();
  end loop;

  select coalesce(sum(qty - received_qty), 0) into v_open from public.purchase_items where purchase_id = _purchase;
  update public.purchases set status = case when v_open <= 0 then 'Received' else 'Part received' end where id = _purchase;
  return v_receipt;
end $$;

create or replace function public.supplier_pay(_supplier uuid, _purchase uuid, _amount numeric, _method text, _reference text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.me_has_any(array['admin','accounts']::public.app_role[]) then raise exception 'Not allowed'; end if;
  if _amount <= 0 then raise exception 'Amount must be positive'; end if;
  insert into public.supplier_payments (supplier_id, purchase_id, amount, method, reference) values (_supplier, _purchase, _amount, _method, _reference);
  if _purchase is not null then
    update public.purchases set paid_amount = paid_amount + _amount where id = _purchase;
  end if;
end $$;

-- ===== SALES, POS, PAYMENTS, RETURNS ===================================
create or replace function public.sale_recalc(_sale uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.sales%rowtype; v_paid numeric(14,2);
begin
  select * into s from public.sales where id = _sale;
  select coalesce(sum(amount), 0) into v_paid from public.payments where sale_id = _sale;
  update public.sales
     set paid_amount = v_paid,
         status = case
           when s.status = 'void' then 'void'
           when s.doc_type = 'order' then 'open'
           when s.total - v_paid - s.credited_amount <= 0 then 'paid'
           when v_paid > 0 then 'partial'
           else 'due' end
   where id = _sale;
end $$;

-- _lines:    [{"product_id": "...", "qty": 20, "unit_price": 260, "line_discount": 0}]
-- _payments: [{"method": "Cash", "amount": 42100, "reference": null}, {"method": "bKash", "amount": 20000, "reference": "TX123"}]
create or replace function public.pos_checkout(
  _customer uuid, _warehouse uuid, _price_list text, _lines jsonb,
  _discount numeric default 0, _payments jsonb default '[]'::jsonb, _notes text default null, _channel text default 'POS'
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := public.is_admin();
  v_sale uuid := gen_random_uuid();
  v_no text;
  l jsonb;
  pay jsonb;
  v_pid uuid;
  v_qty numeric;
  v_price numeric;
  v_ldisc numeric;
  prod public.products%rowtype;
  cfg public.company_settings%rowtype;
  v_subtotal numeric(14,2) := 0;
  v_net numeric(14,2);
  v_alloc numeric(14,2);
  v_vat numeric(14,2) := 0;
  v_taxable numeric(14,2);
  v_total numeric(14,2);
  v_paid numeric(14,2) := 0;
  v_apply numeric(14,2);
  v_item uuid;
  v_i int := 0;
  v_cost numeric(14,2);
  v_due numeric(14,2);
  v_outstanding numeric(14,2);
  v_limit numeric(14,2);
begin
  if not public.me_has_any(array['admin','store_manager','cashier']::public.app_role[]) then
    raise exception 'You are not allowed to sell';
  end if;
  if not v_admin and not public.has_role(v_uid, 'store_manager') and _warehouse is distinct from public.my_warehouse() then
    raise exception 'You can only sell from your own warehouse';
  end if;
  if jsonb_typeof(_lines) <> 'array' or jsonb_array_length(_lines) = 0 then raise exception 'The bill is empty'; end if;
  select * into cfg from public.company_settings limit 1;

  -- pass 1: validate and total
  for l in select * from jsonb_array_elements(_lines) loop
    v_pid := (l ->> 'product_id')::uuid;
    v_qty := (l ->> 'qty')::numeric;
    v_price := (l ->> 'unit_price')::numeric;
    v_ldisc := coalesce((l ->> 'line_discount')::numeric, 0);
    if v_qty is null or v_qty <= 0 then raise exception 'Invalid quantity'; end if;
    select * into prod from public.products where id = v_pid and is_active and deleted_at is null;
    if prod.id is null then raise exception 'Product not found or inactive'; end if;
    if prod.min_price is not null and (v_price - v_ldisc / v_qty) < prod.min_price and not v_admin then
      raise exception 'Price for % is below the lowest allowed price', prod.name;
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_pid::text || _warehouse::text, 0));
    if not cfg.allow_negative_stock and public.stock_qty(v_pid, _warehouse) < v_qty then
      raise exception 'Only % left for %', public.stock_qty(v_pid, _warehouse), prod.name;
    end if;
    v_subtotal := v_subtotal + round(v_qty * v_price - v_ldisc, 2);
  end loop;

  _discount := least(greatest(coalesce(_discount, 0), 0), v_subtotal);
  if not v_admin and v_subtotal > 0 and (_discount / v_subtotal * 100) > cfg.cashier_discount_limit_pct
     and not public.has_role(v_uid, 'store_manager') then
    raise exception 'Discount is above your limit of % percent', cfg.cashier_discount_limit_pct;
  end if;

  v_no := public.next_doc_number('invoice', 'INV-', 4, true);
  insert into public.sales (id, doc_type, number, customer_id, warehouse_id, channel, price_list, notes)
  values (v_sale, 'invoice', v_no, _customer, _warehouse, coalesce(_channel, 'POS'), _price_list, _notes);

  -- pass 2: insert lines, stock, cost snapshot, VAT
  for l in select * from jsonb_array_elements(_lines) loop
    v_i := v_i + 1;
    v_pid := (l ->> 'product_id')::uuid;
    v_qty := (l ->> 'qty')::numeric;
    v_price := (l ->> 'unit_price')::numeric;
    v_ldisc := coalesce((l ->> 'line_discount')::numeric, 0);
    select * into prod from public.products where id = v_pid;
    v_net := round(v_qty * v_price - v_ldisc, 2);
    v_alloc := case when v_subtotal > 0 then round(_discount * v_net / v_subtotal, 2) else 0 end;
    v_vat := v_vat + round((v_net - v_alloc) * prod.vat_rate / 100, 2);

    v_item := gen_random_uuid();
    insert into public.sale_items (id, sale_id, product_id, sku, description, qty, unit, unit_price, line_discount, vat_rate, sort)
    values (v_item, v_sale, v_pid, prod.sku, prod.name, v_qty, prod.unit, v_price, v_ldisc, prod.vat_rate, v_i);

    select coalesce(purchase_price, 0) into v_cost from public.product_costs where product_id = v_pid;
    insert into public.sale_item_costs (sale_item_id, unit_cost) values (v_item, coalesce(v_cost, 0));

    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
    values (v_pid, _warehouse, -v_qty, 'sale', 'sale', v_sale, v_no);
  end loop;

  v_taxable := v_subtotal - _discount;
  v_total := v_taxable + v_vat;

  -- payments: cap at what is owed (cash change is not stored)
  for pay in select * from jsonb_array_elements(coalesce(_payments, '[]'::jsonb)) loop
    v_apply := least((pay ->> 'amount')::numeric, v_total - v_paid);
    if v_apply > 0 then
      insert into public.payments (sale_id, customer_id, kind, amount, method, reference)
      values (v_sale, _customer, 'receipt', v_apply, pay ->> 'method', pay ->> 'reference');
      v_paid := v_paid + v_apply;
    end if;
  end loop;

  v_due := v_total - v_paid;
  if v_due > 0 then
    if _customer is null or coalesce((select is_walk_in from public.customers where id = _customer), false) then
      raise exception 'Walk-in sales must be paid in full';
    end if;
    select credit_limit into v_limit from public.customers where id = _customer;
    if v_limit is not null and cfg.block_over_credit and not v_admin then
      select coalesce(sum(due_amount), 0) into v_outstanding from public.sales
       where customer_id = _customer and doc_type = 'invoice' and status in ('due', 'partial');
      if v_outstanding + v_due > v_limit then raise exception 'Credit limit exceeded for this customer'; end if;
    end if;
  end if;

  update public.sales
     set subtotal = v_subtotal, discount = _discount, taxable = v_taxable, vat_amount = v_vat, total = v_total
   where id = v_sale;
  perform public.sale_recalc(v_sale);
  return v_sale;
end $$;

-- Receive a customer payment. Allocates to the oldest open invoices unless a sale is given.
create or replace function public.receive_payment(_customer uuid, _amount numeric, _method text, _reference text default null, _sale uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare r record; v_left numeric(14,2) := _amount; v_apply numeric(14,2);
begin
  if not public.me_has_any(array['admin','accounts','store_manager','cashier']::public.app_role[]) then raise exception 'Not allowed'; end if;
  if _amount <= 0 then raise exception 'Amount must be positive'; end if;
  for r in
    select id, due_amount from public.sales
     where customer_id = _customer and doc_type = 'invoice' and due_amount > 0 and status in ('due', 'partial')
       and (_sale is null or id = _sale)
     order by sold_at
  loop
    exit when v_left <= 0;
    v_apply := least(v_left, r.due_amount);
    insert into public.payments (sale_id, customer_id, kind, amount, method, reference)
    values (r.id, _customer, 'receipt', v_apply, _method, _reference);
    perform public.sale_recalc(r.id);
    v_left := v_left - v_apply;
  end loop;
  if v_left > 0 then
    -- advance payment with no open invoice
    insert into public.payments (sale_id, customer_id, kind, amount, method, reference)
    values (null, _customer, 'receipt', v_left, _method, coalesce(_reference, '') || ' (advance)');
  end if;
end $$;

-- _lines: [{"sale_item_id": "...", "qty": 1}]   _outcome: credit_note | refund | replacement
create or replace function public.sale_return_create(_sale uuid, _lines jsonb, _outcome text, _warehouse uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.sales%rowtype;
  si public.sale_items%rowtype;
  l jsonb;
  v_id uuid := gen_random_uuid();
  v_no text;
  v_qty numeric;
  v_ratio numeric;
  v_credit numeric(14,2);
  v_total numeric(14,2) := 0;
  v_returned numeric;
begin
  if not public.me_has_any(array['admin','store_manager','accounts']::public.app_role[]) then raise exception 'Not allowed'; end if;
  if _outcome not in ('credit_note', 'refund', 'replacement') then raise exception 'Invalid outcome'; end if;
  select * into s from public.sales where id = _sale and doc_type = 'invoice';
  if s.id is null then raise exception 'Invoice not found'; end if;
  v_ratio := case when s.subtotal > 0 then s.discount / s.subtotal else 0 end;
  v_no := public.next_doc_number('credit_note', 'CN-', 4, true);
  insert into public.sale_returns (id, number, sale_id, customer_id, warehouse_id, outcome, note)
  values (v_id, v_no, _sale, s.customer_id, _warehouse, _outcome, _note);

  for l in select * from jsonb_array_elements(_lines) loop
    select * into si from public.sale_items where id = (l ->> 'sale_item_id')::uuid and sale_id = _sale;
    if si.id is null then raise exception 'Sale line not found'; end if;
    v_qty := (l ->> 'qty')::numeric;
    select coalesce(sum(qty), 0) into v_returned from public.sale_return_items where sale_item_id = si.id;
    if v_qty <= 0 or v_returned + v_qty > si.qty then raise exception 'Return quantity is more than sold'; end if;
    v_credit := round(v_qty * si.unit_price * (1 - v_ratio) * (1 + si.vat_rate / 100), 2);
    v_total := v_total + v_credit;
    insert into public.sale_return_items (return_id, sale_item_id, product_id, qty, credit_amount) values (v_id, si.id, si.product_id, v_qty, v_credit);
    if si.product_id is not null then
      insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
      values (si.product_id, _warehouse, v_qty, 'sale_return', 'return', v_id, v_no);
    end if;
  end loop;

  update public.sale_returns set total = v_total where id = v_id;
  if _outcome in ('credit_note', 'refund') then
    update public.sales set credited_amount = credited_amount + v_total where id = _sale;
  end if;
  if _outcome = 'refund' then
    insert into public.payments (sale_id, customer_id, kind, amount, method, reference)
    values (_sale, s.customer_id, 'refund', -v_total, 'Cash', v_no);
  end if;
  perform public.sale_recalc(_sale);
  return v_id;
end $$;

create or replace function public.create_delivery_challan(_sale uuid, _note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid();
begin
  if not public.me_has_any(array['admin','store_manager','cashier']::public.app_role[]) then raise exception 'Not allowed'; end if;
  insert into public.delivery_challans (id, number, sale_id, note) values (v_id, public.next_doc_number('challan', 'DC-', 4, false), _sale, _note);
  return v_id;
end $$;

-- Accepted quotation -> sales order (no stock movement until it becomes an invoice)
create or replace function public.quotation_to_sales_order(_quotation uuid, _warehouse uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  q public.quotations%rowtype;
  v_id uuid := gen_random_uuid();
  i record;
  v_n int := 0;
begin
  if not public.me_has_any(array['admin','sales_manager','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into q from public.quotations where id = _quotation;
  if q.id is null then raise exception 'Quotation not found'; end if;
  insert into public.sales (id, doc_type, number, customer_id, warehouse_id, channel, quotation_id, subtotal, discount, taxable, vat_amount, total, status)
  values (v_id, 'order', public.next_doc_number('sales_order', 'SO-', 4, true), q.customer_id, _warehouse, 'Order', q.id,
          q.subtotal, q.discount_amount, q.subtotal - q.discount_amount, q.vat_amount, q.total, 'open');
  for i in select * from public.quotation_items where quotation_id = _quotation and not is_optional order by sort loop
    v_n := v_n + 1;
    insert into public.sale_items (sale_id, product_id, sku, description, qty, unit, unit_price, vat_rate, sort)
    values (v_id, i.product_id, (select sku from public.products where id = i.product_id), i.description, i.qty, i.unit, i.unit_price, q.vat_rate, v_n);
  end loop;
  return v_id;
end $$;

-- Sales order -> invoice: assigns INV number and takes stock out (product lines only)
create or replace function public.sales_order_to_invoice(_order uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.sales%rowtype;
  i record;
  v_no text;
  v_cost numeric(14,2);
  cfg public.company_settings%rowtype;
begin
  if not public.me_has_any(array['admin','store_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select * into s from public.sales where id = _order and doc_type = 'order' for update;
  if s.id is null then raise exception 'Order not found'; end if;
  select * into cfg from public.company_settings limit 1;
  v_no := public.next_doc_number('invoice', 'INV-', 4, true);
  for i in select * from public.sale_items where sale_id = _order and product_id is not null loop
    perform pg_advisory_xact_lock(hashtextextended(i.product_id::text || s.warehouse_id::text, 0));
    if not cfg.allow_negative_stock and public.stock_qty(i.product_id, s.warehouse_id) < i.qty then
      raise exception 'Not enough stock for %', i.description;
    end if;
    insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_type, ref_id, ref_label)
    values (i.product_id, s.warehouse_id, -i.qty, 'sale', 'sale', _order, v_no);
    select coalesce(purchase_price, 0) into v_cost from public.product_costs where product_id = i.product_id;
    insert into public.sale_item_costs (sale_item_id, unit_cost) values (i.id, coalesce(v_cost, 0))
    on conflict (sale_item_id) do update set unit_cost = excluded.unit_cost;
  end loop;
  update public.sales set doc_type = 'invoice', number = v_no, status = 'due', sold_at = now() where id = _order;
  perform public.sale_recalc(_order);
  return _order;
end $$;

-- Secure share link for invoices (valid 30 days). Returns safe JSON, no cost data.
create or replace function public.invoice_public_view(_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.sales%rowtype; cfg public.company_settings%rowtype;
begin
  select * into s from public.sales
   where share_token = _token and doc_type = 'invoice' and coalesce(share_expires_at, sold_at + interval '30 days') > now();
  if s.id is null then return null; end if;
  select * into cfg from public.company_settings limit 1;
  return jsonb_build_object(
    'number', s.number, 'date', s.sold_at, 'status', s.status,
    'customer', (select name from public.customers where id = s.customer_id),
    'subtotal', s.subtotal, 'discount', s.discount, 'taxable', s.taxable, 'vat', s.vat_amount, 'total', s.total,
    'paid', s.paid_amount, 'due', s.due_amount,
    'company', jsonb_build_object('name', cfg.legal_name, 'phone', cfg.phone, 'email', cfg.email, 'website', cfg.website, 'address', cfg.address),
    'items', coalesce((select jsonb_agg(jsonb_build_object('sku', i.sku, 'description', i.description, 'qty', i.qty, 'unit_price', i.unit_price, 'amount', i.line_total) order by i.sort)
                         from public.sale_items i where i.sale_id = s.id), '[]'::jsonb));
end $$;

-- ===== AUTOMATION =====================================================
-- Daily job (pg_cron: select cron.schedule('uh-reminders', '0 1 * * *', 'select public.crm_generate_reminders()'))
create or replace function public.crm_generate_reminders()
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.crm_tasks (title, note, type, due_at, customer_id, equipment_id, auto_key)
  select 'Replacement due: ' || e.name, c.name, 'Renewal', e.next_due_on::timestamptz, e.customer_id, e.id, 'eq-' || e.id || '-' || e.next_due_on
    from public.customer_equipment e join public.customers c on c.id = e.customer_id
   where e.next_due_on is not null and e.next_due_on <= current_date + 30
  on conflict (auto_key) do nothing;

  insert into public.crm_tasks (title, note, type, due_at, customer_id, contract_id, auto_key)
  select 'AMC renewal: ' || c.name, 'Contract ends ' || sc.end_date, 'Renewal', (sc.end_date - sc.renew_reminder_days)::timestamptz, sc.customer_id, sc.id, 'amc-' || sc.id || '-' || sc.end_date
    from public.service_contracts sc join public.customers c on c.id = sc.customer_id
   where sc.status = 'Active' and sc.end_date <= current_date + sc.renew_reminder_days
  on conflict (auto_key) do nothing;

  update public.service_contracts set status = 'Expired' where status = 'Active' and end_date < current_date;
  update public.quotations set status = 'Expired' where status = 'Sent' and valid_until is not null and valid_until < current_date;
end $$;

-- ===== DASHBOARDS (JSON helpers) ======================================
create or replace function public.crm_dashboard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.me_has_any(array['admin','sales_manager','sales_executive','engineer','accounts']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select jsonb_build_object(
    'new_leads_30d', (select count(*) from public.crm_leads where created_at > now() - interval '30 days'),
    'new_leads_prev_30d', (select count(*) from public.crm_leads where created_at between now() - interval '60 days' and now() - interval '30 days'),
    'open_quotations', (select count(*) from public.quotations where status in ('Sent', 'Awaiting approval')),
    'open_quotation_value', (select coalesce(sum(total), 0) from public.quotations where status in ('Sent', 'Awaiting approval')),
    'won_30d', (select count(*) from public.crm_leads where stage = 'Won' and stage_changed_at > now() - interval '30 days'),
    'won_revenue_30d', (select coalesce(sum(expected_value), 0) from public.crm_leads where stage = 'Won' and stage_changed_at > now() - interval '30 days'),
    'overdue_followups', (select count(*) from public.crm_tasks where status = 'Open' and due_at < now()),
    'due_today', (select count(*) from public.crm_tasks where status = 'Open' and due_at::date = current_date),
    'pipeline', (select coalesce(jsonb_object_agg(stage, n), '{}'::jsonb) from (select stage, count(*) n from public.crm_leads where created_at > now() - interval '30 days' group by stage) x),
    'sources', (select coalesce(jsonb_object_agg(source, n), '{}'::jsonb) from (select source, count(*) n from public.crm_leads where created_at > now() - interval '30 days' group by source) x),
    'pipeline_value', (select coalesce(sum(expected_value), 0) from public.crm_leads where stage not in ('Won', 'Lost'))
  ) into r;
  return r;
end $$;

create or replace function public.inventory_dashboard(_warehouse uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb; v_cost boolean := public.can_see_cost();
begin
  if not public.me_has_any(array['admin','store_manager','accounts','sales_manager']::public.app_role[]) then raise exception 'Not allowed'; end if;
  select jsonb_build_object(
    'sales_today', (select coalesce(sum(total), 0) from public.sales where doc_type = 'invoice' and sold_at::date = current_date and (_warehouse is null or warehouse_id = _warehouse)),
    'invoices_today', (select count(*) from public.sales where doc_type = 'invoice' and sold_at::date = current_date and (_warehouse is null or warehouse_id = _warehouse)),
    'sales_30d', (select coalesce(sum(taxable), 0) from public.sales where doc_type = 'invoice' and sold_at > now() - interval '30 days' and (_warehouse is null or warehouse_id = _warehouse)),
    'cogs_30d', case when v_cost then (select coalesce(sum(si.qty * c.unit_cost), 0) from public.sale_items si join public.sale_item_costs c on c.sale_item_id = si.id join public.sales s on s.id = si.sale_id where s.doc_type = 'invoice' and s.sold_at > now() - interval '30 days' and (_warehouse is null or s.warehouse_id = _warehouse)) end,
    'stock_value_cost', case when v_cost then (select coalesce(sum(q.qty * pc.purchase_price), 0) from (select product_id, sum(qty) qty from public.stock_movements where (_warehouse is null or warehouse_id = _warehouse) group by product_id) q join public.product_costs pc on pc.product_id = q.product_id) end,
    'stock_value_retail', (select coalesce(sum(q.qty * pp.price), 0) from (select product_id, sum(qty) qty from public.stock_movements where (_warehouse is null or warehouse_id = _warehouse) group by product_id) q join public.product_prices pp on pp.product_id = q.product_id and pp.price_list = 'retail'),
    'low_stock_count', (select count(*) from public.products p where p.is_active and p.deleted_at is null and p.reorder_level > 0 and public.stock_qty(p.id, _warehouse) <= p.reorder_level),
    'customers_owe', (select coalesce(sum(due_amount), 0) from public.sales where doc_type = 'invoice' and due_amount > 0),
    'open_invoices', (select count(*) from public.sales where doc_type = 'invoice' and due_amount > 0),
    'owe_suppliers', case when v_cost then (select coalesce(sum(total_landed - paid_amount), 0) from public.purchases where status not in ('Draft', 'Cancelled') and total_landed > paid_amount) end
  ) into r;
  return r;
end $$;

-- Execute rights: nothing runs for anon except the two public token views.
revoke execute on all functions in schema public from public, anon;
grant execute on function public.quotation_public_view(uuid) to anon, authenticated;
grant execute on function public.invoice_public_view(uuid) to anon, authenticated;
grant execute on all functions in schema public to authenticated;
grant execute on all functions in schema public to service_role;
-- ---------------------------------------------------------------------
-- 05 VIEWS
-- Views owned by the migration role bypass RLS on purpose. Each one exposes only safe columns
-- and checks the caller's role inside the WHERE clause.
-- ---------------------------------------------------------------------

-- Products for POS, quotations and catalogue screens: NO cost, NO min price.
create or replace view public.products_public as
select p.id, p.sku, p.name, p.category_id, p.brand_id, p.unit, p.barcode, p.tracking, p.vat_rate,
       p.reorder_level, p.max_stock, p.shelf_location, p.image_url, p.datasheet_url, p.description,
       p.show_on_website, p.is_active,
       coalesce((select jsonb_object_agg(pp.price_list, pp.price) from public.product_prices pp where pp.product_id = p.id), '{}'::jsonb) as prices
  from public.products p
 where p.deleted_at is null
   and public.me_has_any(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager','cashier']::public.app_role[]);

-- Products with cost and margin. security_invoker: RLS on product_costs applies,
-- so cashier and sales executive get NULL cost columns.
create or replace view public.products_with_cost with (security_invoker = true) as
select p.id, p.sku, p.name, p.category_id, p.brand_id, p.unit, p.min_price, p.reorder_level, p.is_active,
       c.supplier_price, c.landed_addon, c.purchase_price,
       r.price as retail_price, d.price as dealer_price, j.price as project_price,
       case when r.price > 0 and c.purchase_price is not null then round((r.price - c.purchase_price) / r.price * 100, 1) end as retail_margin_pct,
       case when d.price > 0 and c.purchase_price is not null then round((d.price - c.purchase_price) / d.price * 100, 1) end as dealer_margin_pct,
       case when j.price > 0 and c.purchase_price is not null then round((j.price - c.purchase_price) / j.price * 100, 1) end as project_margin_pct
  from public.products p
  left join public.product_costs c on c.product_id = p.id
  left join public.product_prices r on r.product_id = p.id and r.price_list = 'retail'
  left join public.product_prices d on d.product_id = p.id and d.price_list = 'dealer'
  left join public.product_prices j on j.product_id = p.id and j.price_list = 'project'
 where p.deleted_at is null;

-- Quantity per product per warehouse
create or replace view public.stock_levels as
select m.product_id, m.warehouse_id, sum(m.qty)::numeric(14,3) as qty
  from public.stock_movements m
 where public.me_has_any(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager','cashier']::public.app_role[])
 group by m.product_id, m.warehouse_id;

-- Total stock and status per product (Healthy / Low / Reorder now / Out)
create or replace view public.stock_status as
select p.id as product_id, p.sku, p.name, p.reorder_level,
       coalesce(s.total, 0)::numeric(14,3) as total_qty,
       case when coalesce(s.total, 0) <= 0 then 'Out'
            when p.reorder_level > 0 and coalesce(s.total, 0) <= p.reorder_level * 0.5 then 'Reorder now'
            when p.reorder_level > 0 and coalesce(s.total, 0) <= p.reorder_level then 'Low'
            else 'Healthy' end as status
  from public.products p
  left join (select product_id, sum(qty) total from public.stock_movements group by product_id) s on s.product_id = p.id
 where p.deleted_at is null and p.is_active
   and public.me_has_any(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager','cashier']::public.app_role[]);

-- Batches with stock left and an expiry date (filter days_left <= 60 in the UI)
create or replace view public.stock_lots_expiring as
select m.product_id, p.name, m.batch_no, m.warehouse_id, m.expiry_date,
       sum(m.qty)::numeric(14,3) as qty, (m.expiry_date - current_date) as days_left
  from public.stock_movements m join public.products p on p.id = m.product_id
 where m.expiry_date is not null
   and public.me_has_any(array['admin','accounts','store_manager']::public.app_role[])
 group by m.product_id, p.name, m.batch_no, m.warehouse_id, m.expiry_date
having sum(m.qty) > 0;

-- Customer balance (billed, paid, credited, due)
create or replace view public.customer_balances as
select c.id as customer_id, c.name,
       coalesce(sum(s.total) filter (where s.doc_type = 'invoice' and s.status <> 'void'), 0) as total_billed,
       coalesce(sum(s.paid_amount) filter (where s.doc_type = 'invoice' and s.status <> 'void'), 0) as total_paid,
       coalesce(sum(s.credited_amount) filter (where s.doc_type = 'invoice' and s.status <> 'void'), 0) as total_credited,
       coalesce(sum(s.due_amount) filter (where s.doc_type = 'invoice' and s.status <> 'void'), 0) as total_due,
       max(s.sold_at) filter (where s.doc_type = 'invoice') as last_bill_at
  from public.customers c
  left join public.sales s on s.customer_id = c.id
 where c.deleted_at is null
   and public.me_has_any(array['admin','accounts','store_manager','sales_manager','cashier']::public.app_role[])
 group by c.id, c.name;

-- ---------------------------------------------------------------------
-- PUBLIC WEBSITE VIEWS (readable by anon). Only published content, only safe columns.
-- ---------------------------------------------------------------------
create or replace view public.public_pages as
select slug, title, seo, published_snapshot, published_at
  from public.cms_pages
 where status = 'published';

create or replace view public.public_settings as
select key, published
  from public.cms_settings
 where key in ('header', 'footer', 'site');

-- Inventory products flagged for the website: no price, no stock, no cost.
create or replace view public.public_catalog_products as
select p.id, coalesce(nullif(p.website_title, ''), p.name) as title,
       coalesce(nullif(p.website_text, ''), p.description) as summary,
       p.image_url, c.name as category, b.name as brand
  from public.products p
  left join public.product_categories c on c.id = p.category_id
  left join public.brands b on b.id = p.brand_id
 where p.show_on_website and p.is_active and p.deleted_at is null;

grant select on public.public_pages, public.public_settings, public.public_catalog_products to anon, authenticated;
grant select on public.products_public, public.products_with_cost, public.stock_levels, public.stock_status,
               public.stock_lots_expiring, public.customer_balances to authenticated;
-- ---------------------------------------------------------------------
-- 06 ROW LEVEL SECURITY + STORAGE
-- Rule: RLS on every table. Cost data only for can_see_cost() roles.
-- Writes that change stock or money go through the RPC functions (04), not direct inserts.
-- ---------------------------------------------------------------------

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid())
$$;

-- Small helper so policies stay readable
create or replace function public.r(_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role::text = any(_roles))
$$;

-- ===== Config and master data: staff read, admin write ===============
do $$
declare t text;
begin
  foreach t in array array['branches','warehouses','price_lists','master_data','role_permissions','company_settings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin', t);
  end loop;
  foreach t in array array['product_categories','brands'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.is_staff())', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.r(array[''admin'',''store_manager''])) with check (public.r(array[''admin'',''store_manager'']))', t || '_write', t);
  end loop;
end $$;

-- ===== Profiles and roles ============================================
create policy profiles_read on public.profiles for select to authenticated using (public.is_staff() or id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin on public.profiles for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy user_roles_read on public.user_roles for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy user_roles_admin on public.user_roles for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy audit_admin_read on public.audit_log for select to authenticated using (public.is_admin());

create policy notifications_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- number_sequences: no policies on purpose (only reachable through next_doc_number)

-- ===== CMS ===========================================================
do $$
declare t text;
begin
  foreach t in array array['cms_media','cms_pages','cms_sections','cms_page_versions','cms_settings'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.r(array[''admin'',''content_editor'']))', t || '_read', t);
  end loop;
  foreach t in array array['cms_media','cms_pages','cms_sections','cms_settings'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.r(array[''admin'',''content_editor''])) with check (public.r(array[''admin'',''content_editor'']))', t || '_write', t);
  end loop;

  -- live collections: editors manage, everyone (including anon) reads visible rows
  foreach t in array array['cms_catalog_categories','cms_catalog_items','cms_industries','cms_brands','cms_projects'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.r(array[''admin'',''content_editor''])) with check (public.r(array[''admin'',''content_editor'']))', t || '_write', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (visible)', t || '_public', t);
  end loop;
end $$;
-- cms_page_versions: insert/delete happen inside cms_publish_page (security definer). No direct write policy.

create policy inquiries_read on public.website_inquiries for select to authenticated
  using (public.r(array['admin','sales_manager','sales_executive','content_editor']));
create policy inquiries_update on public.website_inquiries for update to authenticated
  using (public.r(array['admin','sales_manager','content_editor'])) with check (public.r(array['admin','sales_manager','content_editor']));
-- inserts: Edge Function `submit-inquiry` with the service role (bypasses RLS).

-- ===== CRM ===========================================================
create policy customers_read on public.customers for select to authenticated using (
  public.r(array['admin','sales_manager','accounts','engineer','store_manager','cashier'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid())));
create policy customers_insert on public.customers for insert to authenticated with check (
  public.r(array['admin','sales_manager','sales_executive','store_manager','cashier']));
create policy customers_update on public.customers for update to authenticated using (
  public.r(array['admin','sales_manager','store_manager','accounts'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid())))
  with check (true);
create policy customers_delete on public.customers for delete to authenticated using (public.is_admin());

create policy contacts_read on public.contacts for select to authenticated
  using (exists (select 1 from public.customers c where c.id = customer_id));
create policy contacts_write on public.contacts for all to authenticated
  using (public.r(array['admin','sales_manager','sales_executive']) and exists (select 1 from public.customers c where c.id = customer_id))
  with check (public.r(array['admin','sales_manager','sales_executive']));

create policy leads_read on public.crm_leads for select to authenticated using (
  public.r(array['admin','sales_manager','engineer'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid())));
create policy leads_insert on public.crm_leads for insert to authenticated with check (public.r(array['admin','sales_manager','sales_executive']));
create policy leads_update on public.crm_leads for update to authenticated using (
  public.r(array['admin','sales_manager'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid()))) with check (true);
create policy leads_delete on public.crm_leads for delete to authenticated using (public.is_admin());

create policy activities_read on public.crm_activities for select to authenticated using (
  public.r(array['admin','sales_manager','engineer','accounts'])
  or user_id = auth.uid()
  or (public.r(array['sales_executive']) and (
        (customer_id is not null and exists (select 1 from public.customers c where c.id = customer_id))
     or (lead_id is not null and exists (select 1 from public.crm_leads l where l.id = lead_id)))));
create policy activities_insert on public.crm_activities for insert to authenticated
  with check (public.r(array['admin','sales_manager','sales_executive','engineer','accounts']));
create policy activities_admin on public.crm_activities for update using (public.is_admin()) with check (public.is_admin());
create policy activities_delete on public.crm_activities for delete using (public.is_admin());

create policy surveys_read on public.site_surveys for select to authenticated using (public.r(array['admin','sales_manager','sales_executive','engineer','accounts']));
create policy surveys_write on public.site_surveys for all to authenticated
  using (public.r(array['admin','sales_manager','engineer'])) with check (public.r(array['admin','sales_manager','engineer']));

create policy quotations_read on public.quotations for select to authenticated using (
  public.r(array['admin','sales_manager','accounts','engineer','store_manager'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid())));
create policy quotations_insert on public.quotations for insert to authenticated with check (public.r(array['admin','sales_manager','sales_executive']));
create policy quotations_update on public.quotations for update to authenticated using (
  public.r(array['admin','sales_manager'])
  or (public.r(array['sales_executive']) and (owner_id = auth.uid() or created_by = auth.uid()))) with check (true);
create policy quotations_delete on public.quotations for delete to authenticated using (public.is_admin());

create policy qitems_read on public.quotation_items for select to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id));
create policy qitems_write on public.quotation_items for all to authenticated
  using (exists (select 1 from public.quotations q where q.id = quotation_id) and public.r(array['admin','sales_manager','sales_executive']))
  with check (exists (select 1 from public.quotations q where q.id = quotation_id) and public.r(array['admin','sales_manager','sales_executive']));
create policy qbrand_read on public.quotation_brand_options for select to authenticated
  using (exists (select 1 from public.quotation_items i where i.id = item_id));
create policy qbrand_write on public.quotation_brand_options for all to authenticated
  using (exists (select 1 from public.quotation_items i where i.id = item_id) and public.r(array['admin','sales_manager','sales_executive']))
  with check (exists (select 1 from public.quotation_items i where i.id = item_id) and public.r(array['admin','sales_manager','sales_executive']));

do $$
declare t text;
begin
  foreach t in array array['crm_projects','project_stages','project_milestones','customer_equipment','service_contracts','service_tickets'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.r(array[''admin'',''sales_manager'',''sales_executive'',''engineer'',''accounts'',''store_manager'']))', t || '_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.r(array[''admin'',''sales_manager'',''engineer''])) with check (public.r(array[''admin'',''sales_manager'',''engineer'']))', t || '_write', t);
  end loop;
end $$;
create policy milestones_accounts on public.project_milestones for update to authenticated
  using (public.r(array['accounts'])) with check (public.r(array['accounts']));

create policy tasks_read on public.crm_tasks for select to authenticated using (
  public.r(array['admin','sales_manager'])
  or assignee_id = auth.uid() or created_by = auth.uid());
create policy tasks_insert on public.crm_tasks for insert to authenticated with check (public.r(array['admin','sales_manager','sales_executive','engineer','accounts']));
create policy tasks_update on public.crm_tasks for update to authenticated using (
  public.r(array['admin','sales_manager']) or assignee_id = auth.uid() or created_by = auth.uid()) with check (true);
create policy tasks_delete on public.crm_tasks for delete to authenticated using (
  public.r(array['admin','sales_manager']) or created_by = auth.uid());

-- ===== Inventory =====================================================
create policy products_read on public.products for select to authenticated
  using (public.r(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager','cashier']));
create policy products_write on public.products for all to authenticated
  using (public.r(array['admin','store_manager'])) with check (public.r(array['admin','store_manager']));

-- Cost data
create policy costs_read on public.product_costs for select to authenticated using (public.can_see_cost());
create policy costs_write on public.product_costs for all to authenticated
  using (public.r(array['admin','store_manager'])) with check (public.r(array['admin','store_manager']));
create policy sale_costs_read on public.sale_item_costs for select to authenticated using (public.can_see_cost());

create policy prices_read on public.product_prices for select to authenticated
  using (public.r(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager','cashier']));
create policy prices_write on public.product_prices for all to authenticated
  using (public.r(array['admin','store_manager'])) with check (public.r(array['admin','store_manager']));

create policy suppliers_read on public.suppliers for select to authenticated using (public.r(array['admin','accounts','store_manager','sales_manager']));
create policy suppliers_write on public.suppliers for all to authenticated
  using (public.r(array['admin','store_manager','accounts'])) with check (public.r(array['admin','store_manager','accounts']));

do $$
declare t text;
begin
  foreach t in array array['purchases','purchase_items','purchase_costs','warehouse_receipts','warehouse_receipt_items','supplier_payments'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.r(array[''admin'',''accounts'',''store_manager'']))', t || '_read', t);
  end loop;
  foreach t in array array['purchases','purchase_items','purchase_costs'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.r(array[''admin'',''store_manager'',''accounts''])) with check (public.r(array[''admin'',''store_manager'',''accounts'']))', t || '_write', t);
  end loop;
end $$;
-- warehouse_receipts, supplier_payments: written only by receive_goods / supplier_pay.

create policy stock_mv_read on public.stock_movements for select to authenticated
  using (public.r(array['admin','accounts','store_manager','sales_manager','engineer']));
-- no write policy: stock only changes through RPC functions.

create policy transfers_read on public.stock_transfers for select to authenticated using (public.r(array['admin','store_manager','accounts']));
create policy transfer_items_read on public.stock_transfer_items for select to authenticated using (public.r(array['admin','store_manager','accounts']));

create policy sales_read on public.sales for select to authenticated using (
  public.r(array['admin','accounts','store_manager','sales_manager'])
  or (public.r(array['cashier']) and (sold_by = auth.uid() or warehouse_id = public.my_warehouse()))
  or (public.r(array['sales_executive']) and customer_id is not null and exists (select 1 from public.customers c where c.id = customer_id)));
create policy sales_admin on public.sales for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy sale_items_read on public.sale_items for select to authenticated using (exists (select 1 from public.sales s where s.id = sale_id));
create policy payments_read on public.payments for select to authenticated using (
  (sale_id is not null and exists (select 1 from public.sales s where s.id = sale_id))
  or (sale_id is null and public.r(array['admin','accounts'])));
create policy returns_read on public.sale_returns for select to authenticated using (public.r(array['admin','accounts','store_manager']));
create policy return_items_read on public.sale_return_items for select to authenticated using (public.r(array['admin','accounts','store_manager']));
create policy challans_read on public.delivery_challans for select to authenticated using (exists (select 1 from public.sales s where s.id = sale_id));

create policy held_bills_own on public.held_bills for all to authenticated
  using (user_id = auth.uid() and public.r(array['admin','store_manager','cashier']))
  with check (user_id = auth.uid() and public.r(array['admin','store_manager','cashier']));

-- ---------------------------------------------------------------------
-- STORAGE BUCKETS AND POLICIES
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public) values
  ('cms-media', 'cms-media', true),
  ('product-images', 'product-images', true),
  ('inquiry-files', 'inquiry-files', false),
  ('documents', 'documents', false)
on conflict (id) do nothing;

create policy "cms-media public read" on storage.objects for select to anon, authenticated using (bucket_id = 'cms-media');
create policy "cms-media editors write" on storage.objects for insert to authenticated
  with check (bucket_id = 'cms-media' and public.r(array['admin','content_editor']));
create policy "cms-media editors update" on storage.objects for update to authenticated
  using (bucket_id = 'cms-media' and public.r(array['admin','content_editor']));
create policy "cms-media editors delete" on storage.objects for delete to authenticated
  using (bucket_id = 'cms-media' and public.r(array['admin','content_editor']));

create policy "product-images public read" on storage.objects for select to anon, authenticated using (bucket_id = 'product-images');
create policy "product-images write" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.r(array['admin','store_manager']));
create policy "product-images update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.r(array['admin','store_manager']));
create policy "product-images delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.r(array['admin','store_manager']));

-- inquiry-files: uploaded by the Edge Function (service role). Staff can read.
create policy "inquiry-files staff read" on storage.objects for select to authenticated
  using (bucket_id = 'inquiry-files' and public.r(array['admin','sales_manager','sales_executive','content_editor']));

create policy "documents staff read" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.r(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager']));
create policy "documents staff write" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.r(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager']));
create policy "documents staff update" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.r(array['admin','sales_manager','sales_executive','engineer','accounts','store_manager']));
create policy "documents staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.r(array['admin','sales_manager']));

-- Default privileges: new functions are not callable by anon
alter default privileges in schema public revoke execute on functions from public, anon;
-- ---------------------------------------------------------------------
-- 07 SEED (configuration only, no demo business data)
-- ---------------------------------------------------------------------
insert into public.branches (code, name, address, phone, email) values
  ('DHK', 'Dhaka', 'Pritom Zaman Tower, Level-10, 37/2 Box Culvert Road, Purana Paltan, Dhaka-1000', '+880 1865562283', 'info@uhtechnobd.com'),
  ('CTG', 'Chattogram', '1742, Agrabad Shopping Complex (2nd Floor), S.K. Mujib Road, Agrabad, Chattogram', '+880 1865562283', 'info@uhtechnobd.com')
on conflict (code) do nothing;

insert into public.warehouses (branch_id, code, name, kind, is_default)
select b.id, w.code, w.name, w.kind, w.is_default
  from (values
    ('DHK', 'WH-DHK', 'Dhaka (main)', 'store', true),
    ('CTG', 'WH-CTG', 'Chattogram', 'store', false),
    ('DHK', 'WH-SITE', 'Project site', 'site', false),
    ('DHK', 'WH-DMG', 'Damaged', 'damaged', false)
  ) as w(branch, code, name, kind, is_default)
  join public.branches b on b.code = w.branch
on conflict (code) do nothing;

insert into public.company_settings (id) values (true) on conflict (id) do nothing;

insert into public.price_lists (code, name, description, sort, is_default) values
  ('retail', 'Retail', 'Counter and walk-in customers', 1, true),
  ('dealer', 'Dealer', 'Resellers, bulk buyers', 2, false),
  ('project', 'Project', 'Plant and installation jobs', 3, false)
on conflict (code) do nothing;

insert into public.product_categories (name, sort) values
  ('Membranes', 1), ('Cartridges', 2), ('Media, resin', 3), ('Chemicals', 4), ('Components', 5), ('Pumps, parts', 6), ('Pool', 7)
on conflict (name) do nothing;

insert into public.brands (name) values
  ('Toray'), ('Hydranautics'), ('Puran'), ('DuPont'), ('Toshio'), ('Purocarb'), ('Micbac'), ('Water Carb'),
  ('Puromangan'), ('Tharmex'), ('Lewatit'), ('Cubelite'), ('Aqualin'), ('Filtran'), ('Local'), ('Imported')
on conflict (name) do nothing;

insert into public.customers (name, customer_type, city, is_walk_in, credit_limit)
select 'Walk-in customers', 'Cash', 'Dhaka', true, null
 where not exists (select 1 from public.customers where is_walk_in);

insert into public.master_data (kind, label, sort) values
  ('lead_source', 'Website', 1), ('lead_source', 'WhatsApp', 2), ('lead_source', 'Phone', 3), ('lead_source', 'Referral', 4),
  ('lead_source', 'Facebook ads', 5), ('lead_source', 'Exhibition', 6), ('lead_source', 'Walk-in', 7),
  ('industry', 'Pharmaceutical', 1), ('industry', 'Food and beverage', 2), ('industry', 'Textile', 3), ('industry', 'Hotel and resort', 4),
  ('industry', 'Hospital', 5), ('industry', 'Steel and power', 6), ('industry', 'School and institution', 7), ('industry', 'Apartment', 8),
  ('lost_reason', 'Price', 1), ('lost_reason', 'Competitor', 2), ('lost_reason', 'Budget', 3), ('lost_reason', 'No response', 4), ('lost_reason', 'Other', 5),
  ('product_interest', 'Industrial RO plant', 1), ('product_interest', 'ETP / STP', 2), ('product_interest', 'Iron removal plant', 3),
  ('product_interest', 'DM plant', 4), ('product_interest', 'Swimming pool', 5), ('product_interest', 'Membranes and spares', 6),
  ('unit', 'pc', 1), ('unit', 'bag', 2), ('unit', 'kg', 3), ('unit', 'litre', 4), ('unit', 'set', 5), ('unit', 'can', 6)
on conflict (kind, label) do nothing;

insert into public.master_data (kind, label, meta, sort) values
  ('quote_terms', 'Standard plant supply', '{"delivery_time": "6 to 8 weeks", "payment": "50% advance, 40% on delivery, 10% after commissioning", "warranty": "12 months on plant, membranes as per brand warranty", "payment_milestones": [{"label": "Advance 50%", "pct": 50}, {"label": "On delivery 40%", "pct": 40}, {"label": "After commissioning 10%", "pct": 10}]}'::jsonb, 1),
  ('message_template', 'Quotation sent', '{"channels": ["WhatsApp", "SMS", "Email"], "text": "Dear {customer}, quotation {quotation_no} has been sent. Please review and let us know. UH Technologies"}'::jsonb, 1),
  ('message_template', 'Follow-up after survey', '{"channels": ["WhatsApp", "Email"], "text": "Dear {customer}, thank you for the site visit. We are preparing your quotation. UH Technologies"}'::jsonb, 2),
  ('message_template', 'AMC renewal reminder', '{"channels": ["SMS", "Email"], "text": "Dear {customer}, your AMC contract ends soon. Please contact us to renew. UH Technologies"}'::jsonb, 3)
on conflict (kind, label) do nothing;

insert into public.cms_settings (key) values ('header'), ('footer'), ('site'), ('internal') on conflict (key) do nothing;
-- 'internal' (for example inquiry notification emails) is never exposed by public_settings.

-- Role matrix shown in Settings (UI only; RLS is the real enforcement)
insert into public.role_permissions (role, resource, level)
select r.role::public.app_role, x.resource, x.level
  from (values
    ('admin','leads','full'),('admin','customers','full'),('admin','quotations','full'),('admin','projects','full'),('admin','service','full'),('admin','crm_reports','full'),
    ('admin','pos','full'),('admin','sale_price','full'),('admin','purchase_price','full'),('admin','purchases','full'),('admin','stock_adjust','full'),('admin','inventory_reports','full'),('admin','cms','full'),('admin','users_settings','full'),
    ('sales_manager','leads','full'),('sales_manager','customers','full'),('sales_manager','quotations','full'),('sales_manager','projects','full'),('sales_manager','service','full'),('sales_manager','crm_reports','full'),('sales_manager','purchase_price','view'),('sales_manager','sale_price','view'),
    ('sales_executive','leads','own'),('sales_executive','customers','own'),('sales_executive','quotations','own'),('sales_executive','projects','view'),('sales_executive','service','view'),('sales_executive','crm_reports','own'),('sales_executive','sale_price','view'),('sales_executive','purchase_price','hidden'),
    ('engineer','leads','view'),('engineer','customers','view'),('engineer','quotations','view'),('engineer','projects','full'),('engineer','service','full'),('engineer','crm_reports','none'),
    ('accounts','leads','none'),('accounts','customers','view'),('accounts','quotations','view'),('accounts','projects','view'),('accounts','service','view'),('accounts','crm_reports','view'),
    ('accounts','pos','view'),('accounts','sale_price','view'),('accounts','purchase_price','view'),('accounts','purchases','full'),('accounts','stock_adjust','view'),('accounts','inventory_reports','full'),
    ('store_manager','pos','full'),('store_manager','sale_price','full'),('store_manager','purchase_price','view'),('store_manager','purchases','full'),('store_manager','stock_adjust','full'),('store_manager','inventory_reports','own'),
    ('cashier','pos','full'),('cashier','sale_price','view'),('cashier','purchase_price','hidden'),('cashier','purchases','none'),('cashier','stock_adjust','none'),('cashier','inventory_reports','none'),
    ('content_editor','cms','full')
  ) as x(role, resource, level)
  join (select unnest(enum_range(null::public.app_role))::text as role) r on r.role = x.role
on conflict (role, resource) do nothing;
