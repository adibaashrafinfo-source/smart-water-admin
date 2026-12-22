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
