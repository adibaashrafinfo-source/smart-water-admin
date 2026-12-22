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
