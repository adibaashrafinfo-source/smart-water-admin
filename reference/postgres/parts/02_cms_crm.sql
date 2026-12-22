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
