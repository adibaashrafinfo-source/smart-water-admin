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
