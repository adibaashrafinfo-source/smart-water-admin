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
