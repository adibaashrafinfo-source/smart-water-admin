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
