-- =====================================================================
-- UH Technologies: DEMO DATA (optional). Run AFTER schema.sql, as postgres in the SQL editor.
-- Matches the design PDFs: stock table, product prices, PO-0044 landed cost, QT-2026-0148, leads, projects.
-- Every row is flagged is_demo = true where the table has the flag. Wipe with: select public.demo_wipe();
-- Staff owners (RH, NJ, TA, SK, IH) are linked after demo users exist: select public.demo_assign_owners();
-- =====================================================================

begin;

-- Suppliers
insert into public.suppliers (name, supplier_type, country, payment_terms_days, is_demo) values
  ('Overseas supplier A', 'Overseas', 'Japan', 30, true),
  ('Overseas supplier B', 'Overseas', 'China', 45, true),
  ('Local chemical supplier', 'Local', 'Bangladesh', 15, true),
  ('Local filter supplier', 'Local', 'Bangladesh', 15, true),
  ('Local distributor', 'Local', 'Bangladesh', 15, true)
on conflict do nothing;

-- Customers (shared with CRM). Credit limits and cities from the Parties design.
insert into public.customers (name, customer_type, industry, city, credit_limit, phone, is_demo) values
  ('Greenfield Pharma Ltd.', 'Corporate', 'Pharmaceutical', 'Dhaka', 500000, '+8801700000001', true),
  ('Apex Textile Ltd.', 'Corporate', 'Textile', 'Narayanganj', 300000, '+8801700000002', true),
  ('Hillview Hotel', 'Corporate', 'Hotel and resort', 'Chattogram', 100000, '+8801700000003', true),
  ('Riverside Water Dealers', 'Dealer', null, 'Chattogram', 200000, '+8801700000004', true),
  ('Blue Lagoon Resort', 'Corporate', 'Hotel and resort', 'Dhaka', null, '+8801700000005', true),
  ('Sunrise Beverage Co.', 'Corporate', 'Food and beverage', 'Dhaka', null, '+8801700000006', true),
  ('Lakeview School', 'Corporate', 'School and institution', 'Chattogram', null, '+8801700000007', true),
  ('Meghna Steel Works', 'Corporate', 'Steel and power', 'Dhaka', null, '+8801700000008', true),
  ('City Care Hospital', 'Corporate', 'Hospital', 'Dhaka', null, '+8801700000009', true),
  ('Palm Garden Resort', 'Corporate', 'Hotel and resort', 'Cox''s Bazar', null, '+8801700000010', true),
  ('Delta Foods', 'Corporate', 'Food and beverage', 'Dhaka', null, '+8801700000011', true),
  ('Riverside Apartments', 'Corporate', 'Apartment', 'Dhaka', null, '+8801700000012', true);

insert into public.contacts (customer_id, name, designation, is_primary)
select id, x.n, x.d, x.p from public.customers c,
  (values ('Mr. Rahman', 'Plant Manager', true), ('Ms. Parveen', 'Purchase Officer', false), ('Mr. Anwar', 'Accounts', false)) as x(n, d, p)
 where c.name = 'Greenfield Pharma Ltd.';

-- Products: 12 from the Products design + stock, prices and costs
create temporary table _p (sku text, name text, cat text, brand text, unit text, supplier_price numeric, addon numeric,
                           retail numeric, dealer numeric, project numeric, reorder numeric, dhk numeric, ctg numeric, tracking text) on commit drop;
insert into _p values
  ('RO-MEM-8040',  '8" RO membrane',        'Membranes',   'Toray',        'pc',  36000, 2500, 48000, 45000, 43500,  8,  16,  8, 'serial'),
  ('RO-MEM-4040',  '4" RO membrane',        'Membranes',   'Hydranautics', 'pc',  10500,  700, 14500, 13600, 13200, 12,  26, 14, 'none'),
  ('CART-5M-20',   '5 micron cartridge 20"','Cartridges',  'Local',        'pc',    170,   10,   260,   245,   235,100, 210,110, 'none'),
  ('RESIN-CAT-25', 'Cation resin 25 L',     'Media, resin','Imported',     'bag',  5900,  300,  8200,  7700,  7450, 20,  38, 20, 'batch_expiry'),
  ('RESIN-AN-25',  'Anion resin 25 L',      'Media, resin','Imported',     'bag',  7000,  400,  9600,  9000,  8750, 20,   4,  3, 'batch_expiry'),
  ('UV-LAMP-40W',  'UV lamp 40W',           'Components',  'Imported',     'pc',   2600,  200,  3900,  3650,  3550,  5,  10,  7, 'none'),
  ('DOS-PUMP',     'Dosing pump 0-10 L/h',  'Pumps, parts','Imported',     'pc',  14600,  900, 21000, 19700, 19100,  3,   4,  2, 'serial'),
  ('PAC-25',       'PAC 25 kg',             'Chemicals',   'Local',        'bag',  2300,  100,  3200,  3000,  2900, 15,   6,  3, 'batch_expiry'),
  ('ANTISC-20',    'Antiscalant 20 kg',     'Chemicals',   'Imported',     'can',  7400,  400, 10200,  9550,  9300, 10,   3,  1, 'batch_expiry'),
  ('SAND-25',      'Silica sand 25 kg',     'Media, resin','Local',        'bag',   620,   30,   950,   890,   860, 30,  80, 40, 'none'),
  ('PRESS-GAUGE',  'Pressure gauge 0-16 bar','Components', 'Local',        'pc',    430,   20,   750,   700,   680, 20,  55, 30, 'none'),
  ('FRP-H-4040',   'FRP housing 4"',        'Pumps, parts','Local',        'pc',  13500,  500, 18500, 17300, 16800, 10,   5,  3, 'none');

insert into public.products (sku, name, category_id, brand_id, unit, tracking, vat_rate, reorder_level, min_price, is_demo, show_on_website)
select p.sku, p.name, c.id, b.id, p.unit, p.tracking, 15, p.reorder, round((p.supplier_price + p.addon) * 1.05), true, p.sku in ('RO-MEM-8040', 'FRP-H-4040')
  from _p p join public.product_categories c on c.name = p.cat join public.brands b on b.name = p.brand;

insert into public.product_costs (product_id, supplier_price, landed_addon, purchase_price)
select pr.id, p.supplier_price, p.addon, p.supplier_price + p.addon from _p p join public.products pr on pr.sku = p.sku;

insert into public.product_prices (product_id, price_list, price)
select pr.id, l.code, case l.code when 'retail' then p.retail when 'dealer' then p.dealer else p.project end
  from _p p join public.products pr on pr.sku = p.sku cross join public.price_lists l;

insert into public.stock_movements (product_id, warehouse_id, qty, move_type, ref_label, is_demo)
select pr.id, w.id, case w.code when 'WH-DHK' then p.dhk else p.ctg end, 'opening', 'Opening stock (demo)', true
  from _p p join public.products pr on pr.sku = p.sku join public.warehouses w on w.code in ('WH-DHK', 'WH-CTG');

-- PO-0044 (import, at customs): 20 x 8" RO membrane, freight 20,000 + customs 22,000 + C&F 8,000.
-- Receiving it must set the purchase price to 38,500.
insert into public.purchases (number, supplier_id, purchase_type, status, po_date, shipped_date, customs_date, due_date, is_demo)
select 'PO-0044', id, 'Import', 'At customs', current_date - 12, current_date - 8, current_date, current_date + 19, true
  from public.suppliers where name = 'Overseas supplier A';
insert into public.purchase_items (purchase_id, product_id, qty, supplier_price)
select pu.id, pr.id, 20, 36000 from public.purchases pu, public.products pr where pu.number = 'PO-0044' and pr.sku = 'RO-MEM-8040';
insert into public.purchase_costs (purchase_id, kind, label, amount)
select id, k.kind, k.label, k.amount from public.purchases,
  (values ('freight', 'Sea and air freight', 20000), ('customs', 'Customs duty and taxes', 22000), ('cnf', 'C&F agent and port charges', 8000)) as k(kind, label, amount)
 where number = 'PO-0044';

-- CRM leads (kanban cards from the design). Owner initials are in notes until demo_assign_owners() runs.
insert into public.crm_leads (company, product_interest, source, expected_value, stage, next_followup_at, notes, is_demo, branch_id)
select x.company, x.interest, x.source, x.val, x.stage, now() + (x.days || ' days')::interval, 'owner:' || x.own,
       true, (select id from public.branches where code = x.br)
  from (values
    ('Lakeview School', 'Iron removal plant', 'Facebook ads', 1800000, 'New', 0, 'RH', 'CTG'),
    ('Riverside Apartments', 'Water softener', 'Website', 900000, 'New', 1, 'NJ', 'DHK'),
    ('Delta Foods', 'Industrial RO plant', 'WhatsApp', 2400000, 'New', 2, 'TA', 'DHK'),
    ('Apex Textile Ltd.', 'ETP / STP', 'Website', 6200000, 'Contacted', -3, 'RH', 'CTG'),
    ('City Care Hospital', 'ETP / STP', 'Referral', 4800000, 'Contacted', 1, 'NJ', 'DHK'),
    ('Blue Lagoon Resort', 'Swimming pool', 'WhatsApp', 3500000, 'Site survey', 3, 'NJ', 'DHK'),
    ('Greenfield Pharma Ltd.', 'Industrial RO plant', 'Exhibition', 8500000, 'Site survey', 1, 'TA', 'DHK'),
    ('Sunrise Beverage Co.', 'Industrial RO plant', 'Referral', 12000000, 'Quotation sent', 0, 'TA', 'DHK'),
    ('Hillview Hotel', 'Industrial RO plant', 'Website', 2800000, 'Quotation sent', 4, 'NJ', 'CTG'),
    ('Meghna Steel Works', 'DM plant', 'Exhibition', 7400000, 'Negotiation', 2, 'NJ', 'DHK'),
    ('Palm Garden Resort', 'ETP / STP', 'Referral', 3100000, 'Negotiation', 1, 'RH', 'CTG')
  ) as x(company, interest, source, val, stage, days, own, br);

-- Quotation QT-2026-0148 v2 for Greenfield Pharma. Totals must come out at 30,43,705.
insert into public.quotations (number, version, customer_id, status, valid_until, discount_pct, vat_rate, terms, sent_at, opened_at, is_demo)
select 'QT-2026-0148', 2, id, 'Sent', current_date + 14, 5, 15,
       '{"delivery_time": "35 days", "payment": "50% advance, 40% on delivery, 10% after commissioning", "warranty": "12 months on plant, membranes as per brand warranty", "payment_milestones": [{"label": "Advance 50%", "pct": 50}, {"label": "On delivery 40%", "pct": 40}, {"label": "After commissioning 10%", "pct": 10}]}'::jsonb,
       now() - interval '1 day', now() - interval '1 day' + interval '2 hours', true
  from public.customers where name = 'Greenfield Pharma Ltd.';

insert into public.quotation_items (quotation_id, sort, description, sub_description, brand, qty, unit_price)
select q.id, x.n, x.d, x.s, x.b, x.q, x.p from public.quotations q,
  (values
    (1, 'Industrial RO plant, 10 m3/hr', 'SS skid, control panel', 'UH assembled', 1, 1850000),
    (2, 'RO membrane 8040, brackish water', 'Alternatives: Puran, Toshio, Hydranautics', 'Toray', 6, 62000),
    (3, 'FRP pressure vessel 1465', 'Standard', 'Standard', 3, 48000),
    (4, 'Automatic multiport valve', 'Standard', 'Standard', 2, 55000),
    (5, 'Dosing pump + antiscalant set', 'Standard', 'Standard', 1, 85000),
    (6, 'Installation and commissioning', null, 'UH team', 1, 225000)
  ) as x(n, d, s, b, q, p)
 where q.number = 'QT-2026-0148';

insert into public.quotation_brand_options (item_id, label, brand, price, note, is_selected, sort)
select i.id, x.l, x.b, x.p, x.n, x.sel, x.o from public.quotation_items i join public.quotations q on q.id = i.quotation_id,
  (values ('Option A', 'Puran', 520000, 'In stock', false, 1), ('Option B', 'Toray', 372000, 'Delivery 3 weeks', true, 2), ('Option C', 'Hydranautics', 460000, 'Delivery 4 weeks', false, 3)) as x(l, b, p, n, sel, o)
 where q.number = 'QT-2026-0148' and i.sort = 2;

-- Projects (Projects design)
insert into public.crm_projects (number, title, customer_id, stage, progress_pct, delivery_date, status, contract_value, is_demo)
select x.no, x.t, c.id, x.st, x.pr, x.dd, x.stat, x.val, true
  from (values
    ('PRJ-0031', 'RO + IRP 10 m3/hr', 'Greenfield Pharma Ltd.', 'Procurement', 30, current_date + 39, 'On track', 3043705),
    ('PRJ-0030', 'DM plant 5 m3/hr', 'Meghna Steel Works', 'Delivery', 60, current_date + 4, 'Delayed', 2460000),
    ('PRJ-0029', 'STP 80 m3/day', 'Palm Garden Resort', 'Installation', 75, current_date + 19, 'On track', 3100000),
    ('PRJ-0028', 'RO + bottling line', 'Sunrise Beverage Co.', 'Design', 15, current_date + 59, 'On track', 12000000),
    ('PRJ-0027', 'Pool filtration', 'Hillview Hotel', 'Handover', 100, current_date - 10, 'Completed', 1800000)
  ) as x(no, t, cust, st, pr, dd, stat, val)
  join public.customers c on c.name = x.cust;

insert into public.project_stages (project_id, stage, sort, status, done_at)
select p.id, s.stage, s.sort,
       case when s.sort < (array_position(array['Order confirmed','Design','Procurement','Delivery','Installation','Commissioning','Handover'], p.stage)) or p.status = 'Completed' then 'Done'
            when s.sort = array_position(array['Order confirmed','Design','Procurement','Delivery','Installation','Commissioning','Handover'], p.stage) then 'In progress' else 'Pending' end,
       null
  from public.crm_projects p,
       unnest(array['Order confirmed','Design','Procurement','Delivery','Installation','Commissioning','Handover']) with ordinality as s(stage, sort)
 where p.is_demo;

insert into public.project_milestones (project_id, label, pct, amount, status, sort)
select p.id, m.label, m.pct, round(p.contract_value * m.pct / 100, 2), m.status, m.sort
  from public.crm_projects p,
       (values ('Advance 50%', 50, 'Received', 1), ('On delivery 40%', 40, 'Pending', 2), ('After commissioning 10%', 10, 'Later', 3)) as m(label, pct, status, sort)
 where p.number = 'PRJ-0031';

-- Equipment, AMC contracts, tickets (Service design)
insert into public.customer_equipment (customer_id, name, parent_system, replace_every_months, last_changed_on, warranty_until)
select c.id, x.n, x.sys, x.m, current_date - (x.ago || ' months')::interval, current_date + 180
  from (values
    ('Greenfield Pharma Ltd.', '8" RO membrane x6 (Toray)', 'RO plant 5 m3/hr', 15, 14),
    ('Greenfield Pharma Ltd.', 'Cartridge filters 5 micron', 'RO plant 5 m3/hr', 6, 4),
    ('Sunrise Beverage Co.', '5 micron cartridge x20', 'Bottling RO line', 6, 5),
    ('Riverside Apartments', 'Cation resin 200 L', 'Water softener', 24, 22),
    ('City Care Hospital', 'UV lamp set', 'UV disinfection', 12, 11),
    ('Hillview Hotel', 'Sand media + pool chemicals', 'Pool filtration', 9, 8)
  ) as x(cust, n, sys, m, ago) join public.customers c on c.name = x.cust;

insert into public.service_contracts (customer_id, equipment_summary, start_date, end_date, amount)
select c.id, x.s, current_date - 330, current_date + x.d, x.a
  from (values ('City Care Hospital', 'UV disinfection + RO', 12, 180000), ('Apex Textile Ltd.', 'ETP', 21, 320000), ('Blue Lagoon Resort', 'Pool filtration', 27, 95000)) as x(cust, s, d, a)
  join public.customers c on c.name = x.cust;

insert into public.service_tickets (number, customer_id, issue, priority, status)
select x.no, c.id, x.i, x.p, 'Open'
  from (values ('TK-0001', 'Meghna Steel Works', 'Low permeate flow', 'High'), ('TK-0002', 'Greenfield Pharma Ltd.', 'Dosing pump not priming', 'High'), ('TK-0003', 'Hillview Hotel', 'Routine inspection', 'Normal')) as x(no, cust, i, p)
  join public.customers c on c.name = x.cust;

-- Tasks (Tasks design)
insert into public.crm_tasks (title, note, type, due_at, customer_id)
select x.t, x.n, x.ty, date_trunc('day', now()) + (x.d || ' days')::interval + x.tm::interval, c.id
  from (values
    ('Call: Greenfield Pharma', 'Quotation v2 feedback', 'Call', 0, '10:30'),
    ('Visit: Lakeview School', 'Water test', 'Visit', 0, '12:00'),
    ('Email brochure: Apex Textile', 'ETP inquiry', 'Email', 0, '15:00'),
    ('AMC call: City Care', 'Renewal', 'Renewal', 0, '16:30'),
    ('Call: Palm Garden Resort', 'Negotiation', 'Call', 1, '11:00'),
    ('Visit: Blue Lagoon Resort', 'Pool plant survey', 'Visit', 3, '11:00'),
    ('Meeting: Meghna Steel', 'Contract signing', 'Meeting', 3, '15:30'),
    ('Call Apex Textile about ETP requirement', 'Overdue', 'Call', -3, '10:00'),
    ('Send revised quotation to Sunrise Beverage', 'Overdue', 'Email', -2, '10:00')
  ) as x(t, n, ty, d, tm)
  left join public.customers c on c.name = split_part(split_part(x.t, ': ', 2), ' about', 1) or x.t like '%' || c.name || '%';

-- Website catalog and page content are seeded by the app from docs/03-website.json, not here.

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.demo_assign_owners()
returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  for m in select * from (values ('RH', 'Rakib%'), ('NJ', 'Nusrat%'), ('TA', 'Tanvir%')) as v(ini, pat) loop
    update public.crm_leads l
       set owner_id = (select id from public.profiles where full_name ilike m.pat limit 1)
     where l.is_demo and l.notes = 'owner:' || m.ini;
  end loop;
  update public.crm_projects set engineer_id = (select id from public.profiles where full_name ilike 'Sabbir%' limit 1) where is_demo and number in ('PRJ-0031', 'PRJ-0029', 'PRJ-0027');
  update public.crm_projects set engineer_id = (select id from public.profiles where full_name ilike 'Imran%' limit 1) where is_demo and number in ('PRJ-0030', 'PRJ-0028');
end $$;

create or replace function public.demo_wipe()
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'Only admin can wipe demo data'; end if;
  delete from public.sale_returns where sale_id in (select id from public.sales where is_demo);
  delete from public.sales where is_demo;
  delete from public.stock_movements where is_demo;
  delete from public.warehouse_receipts where purchase_id in (select id from public.purchases where is_demo);
  delete from public.purchases where is_demo;
  delete from public.crm_tasks where lead_id in (select id from public.crm_leads where is_demo)
     or customer_id in (select id from public.customers where is_demo);
  delete from public.quotations where is_demo;
  delete from public.crm_projects where is_demo;
  delete from public.crm_leads where is_demo;

  -- Records that real work already points to are archived instead of deleted.
  for r in select id from public.products where is_demo loop
    begin
      delete from public.stock_movements where product_id = r.id and is_demo;
      delete from public.products where id = r.id;
    exception when foreign_key_violation then
      update public.products set deleted_at = now(), is_active = false, show_on_website = false where id = r.id;
    end;
  end loop;
  for r in select id from public.suppliers where is_demo loop
    begin delete from public.suppliers where id = r.id;
    exception when foreign_key_violation then update public.suppliers set deleted_at = now() where id = r.id; end;
  end loop;
  for r in select id from public.customers where is_demo loop
    begin delete from public.customers where id = r.id;
    exception when foreign_key_violation then update public.customers set deleted_at = now(), status = 'inactive' where id = r.id; end;
  end loop;
end $$;

commit;
