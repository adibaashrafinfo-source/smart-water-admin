# Smart Water & Technologies: Complete Platform PRD

Product requirements for Lovable. Put this file in **Project Knowledge** and also commit it to `/docs/01-PRD.md`.
Companion files (all in `/docs`): `00-ARCHITECTURE.md` (**read first, it overrides everything**), `02-design-system.json`, `03-website.json`, `04-cms.json`, `05-crm.json`, `06-inventory-pos.json`, `07-types.ts`, `07-data-model.json`, `08-api-contract.json`.

> **Build mode: frontend first.** No Supabase, no Lovable Cloud, no third-party service. All data is mock data behind `src/api/` and is saved in the browser (localStorage + IndexedDB). Later the agency adds a MySQL database on cPanel and a PHP/Node backend and swaps only the data layer. Wherever this PRD says table, RPC, view, trigger, RLS, Edge Function or storage bucket, build it as described in `00-ARCHITECTURE.md` section 4. Business behaviour, screens, fields and numbers stay exactly as written.
Design reference: `/design/css/*.css`, `/design/html/**`, `/design/png/**`. **The design files win over any text in this PRD when they disagree.**

---

## 1. Overview

**Client:** Smart Water & Technologies, a water treatment company (RO, IRP, ETP, STP, DM, ZLD plants; membranes, media, chemicals, spare parts). Offices in Dhaka and Chattogram, Bangladesh. Tagline: "Your Readiness, Our Mission".
**Builder:** Abrar IT (Bangladesh digital agency).

**One product, three surfaces:**

| Surface | Users | Route prefix |
|---|---|---|
| Public website | Visitors, prospects | `/` |
| Admin shell with modules: CRM, Inventory + POS, CMS, Settings | Staff | `/admin` |
| Mock data layer `src/api` (Phase 1), replaced later by a MySQL + PHP/Node API on cPanel (Phase 2) | System | n/a |

### Goals
1. A premium corporate website that generates quote requests.
2. Every word and image on the website is editable by staff from the admin CMS, with draft and publish.
3. A medium-level CRM: leads to quotation to project to service/AMC.
4. Inventory with purchase price and sale price, landed cost, multi-warehouse stock, purchases, sales, returns, reports.
5. A POS screen that sells products and produces a downloadable PDF invoice.
6. Website forms feed the CRM automatically. Products marked "show on website" appear on the website from the same product table.

### Non-goals (do not build)
Payroll, full accounting ledger, e-commerce checkout and online payment, multi-currency, mobile app, manufacturing BOM, marketplace features.

---

## 2. Brand and design rules

Read `02-design-system.json` first. Summary:

- Primary red `#4FA83F`, dark red `#2F7D32`, maroon `#0A3D6B`, teal `#0A6E9B`, navy `#0F5BA8`, ink `#0A2540`, page bg `#F1F6FB`, line `#E0E8F1`, muted `#566175`.
- Fonts: **Inter** (body, UI) and **Oswald** (headings, numbers on KPI cards, wordmarks). Load from Google Fonts.
- Logo: blue globe ring + red "Smart Water & Technologies" wordmark. Until the client uploads the logo, render an inline SVG globe ring + wordmark text. Logo is replaceable from CMS > Site settings.
- Look: clean, premium, light surfaces, red as the action colour, teal/navy for charts and secondary. Soft shadows, 12px radius cards, 8px radius inputs.
- Define all colours as CSS variables in `src/index.css` and map them in `tailwind.config.ts`. Never hard-code hex in components.
- Admin screens must look like the PNGs in `/design/png`. Build them against the HTML in `/design/html` and the classes in `/design/css/uh.css` and `/design/css/inv.css`.

---

## 3. Technical stack

- React 18 + Vite + TypeScript, Tailwind CSS, shadcn/ui, React Router v6, TanStack Query, react-hook-form + zod, Recharts, lucide-react, date-fns, @dnd-kit (drag and drop: kanban, section reorder), jsPDF + jspdf-autotable (invoices, quotations), react-helmet-async (SEO).
- Data: **no backend in Phase 1.** `src/api/mock/*` (MockDB in localStorage, files in IndexedDB). Types from `docs/07-types.ts`. API shape from `docs/08-api-contract.json`.
- Rich text: Tiptap (CMS rich text fields). Sanitize with DOMPurify before render.
- No server code. Business rules are pure functions in `src/lib/rules/` (with Vitest tests) and are called from `src/api/mock/*`. Phase 2 re-implements the same rules on the server.

### Repo structure
```
src/
  content/default-site.json        (copy of docs/03-website.json)
  api/ (index, types, contract, mock/*), lib/rules/*.ts, lib/format.ts (BDT, dates), lib/pdf/*.ts
  components/ui/*                  (shadcn)
  components/site/*                (public site blocks)
  components/admin/*               (shell, tables, kanban, cards, forms)
  components/cms/*                 (editor, field renderers)
  features/{website,cms,crm,inventory,pos,settings,auth}/
  pages/site/*  pages/admin/*
  hooks/*  types/*
docs/  design/  reference/ (ignore)
```

---

## 4. Sitemap and routes

### Public
`/`, `/about`, `/products`, `/products/:category`, `/products/:category/:item`, `/industries`, `/brands`, `/projects`, `/projects/:slug`, `/contact`, `/request-quote`, `/sitemap.xml`, 404.
All content is read from the CMS tables (published version). `default-site.json` seeds the tables.

### Admin (all behind auth + role)
```
/admin/login
/admin                         CRM dashboard (home)
/admin/crm/leads | customers | customers/:id | surveys/new | quotations | quotations/:id | projects | service | tasks | reports
/admin/inventory               Inventory dashboard
/admin/inventory/pos | invoices/:id | products | products/new | products/:id | stock | purchases | sales | parties | reports | settings
/admin/cms/pages | pages/:id | header-footer | media | products | industries | brands | projects | inquiries | seo | site-settings
/admin/settings/users | roles | company | branches | numbering | audit-log
```
Sidebar: a **module switcher** (CRM / Inventory / CMS / Settings) on top, then the nav group of the active module exactly as designed. See `02-design-system.json > admin_shell`.

---

## 5. Roles and permissions

Roles live on the mock user record (`roles[]`, same shape as the future `user_roles` table). Helpers `hasRole()`, `hasAny()`, `canSeeCost()` read the session. Every `api` function checks the role itself and filters rows (owner-only for sales executives) and strips cost fields; components never decide security alone.

| Role | CRM | Inventory | POS | CMS | Settings |
|---|---|---|---|---|---|
| admin | full | full | full | full | full |
| sales_manager | full | read | no | no | no |
| sales_executive | own leads/customers/quotes | read products | no | no | no |
| engineer | assigned surveys, projects, service | read | no | no | no |
| accounts | read | purchases, sales, parties, reports (see cost) | read invoices | no | no |
| store_manager | read | stock, products, purchases, transfers | no | no | no |
| cashier | no | no | yes (no purchase price visible) | no | no |
| content_editor | no | no | no | full (publish needs admin or content_editor) | no |

Rules: cashier and sales_executive never receive `purchase_price`, landed cost or margin fields (enforce with a view or column-level security, not only UI). Admin can create users and assign roles. Branch scoping: users have a default branch; admin sees all branches.

---

## 6. Website (public)

Full copy, sections and image slots are in `03-website.json`. Build every page from CMS data using a **section renderer**: `<SectionRenderer sections={page.sections} />` maps `section.type` to a React component. Types: `hero, stats, about_split, card_grid, pillars, product_tiles, icon_grid, process, brand_marquee, project_cards, cta_band, page_hero, rich_text_split, highlight_band, offices, category_grid, industry_cards, brand_groups, project_grid, contact_split, quote_form`.

Requirements:
- Header: top bar + logo + nav with dropdown for Products + red "Request a Quote" button. Sticky with shadow on scroll. Hamburger drawer under 1024px. All from the CMS `header` and `footer` settings (`cms_settings`, menu stored inside as nested JSON).
- Footer: logo, short description, link groups, both office addresses, phone, email, social, bottom bar. All from CMS.
- Hero: red gradient with triangle motif and diamond photo collage as designed in `03-website.json > home-hero`.
- Mobile: sticky bottom bar with Call and WhatsApp.
- Forms: contact and quote forms validate with zod, honeypot, rate-limit inside `api.inquiries.submit()`, which stores the inquiry and creates a `crm_leads` row (source = `Website`) plus a follow-up task. Show success state. An attachment is stored with `api.media.upload` (private bucket name `inquiry-files`).
- SEO: per-page title, description, OG image from CMS; JSON-LD Organization + LocalBusiness; sitemap; canonical tags.
- Performance: lazy images with width/height, WebP, no layout shift, Lighthouse target 90+.
- Accessibility: AA contrast, focus rings, alt text required, keyboard navigable menus.
- Products on the website: items from `cms_catalog_items` plus inventory products where `show_on_website = true` (no price shown, button "Request a Quote" prefilled with the product).

### Demo images (important)
Every image slot in `03-website.json` has an `image_prompt` and `alt`.
1. On first build generate each image with Lovable image generation using the `image_prompt`, save the file into `public/demo/` in the repo, register a `cms_media` record in the seed and bind it to the slot.
2. If generation is unavailable, use `<DemoImage>` (brand gradient with a line icon and caption, same aspect ratio). Never show an empty grey box.
3. Sample projects are labelled "(sample)". The client replaces them in CMS > Projects.
4. Never use hot-linked stock photos or text-in-image.

---

## 7. CMS module (admin)

Complete specification: `04-cms.json`. Summary of what must exist:

1. **Pages**: list of pages with status (Draft, Published, Has unpublished changes), last edited by. Editor page `/admin/cms/pages/:id` with three panes: **section list** (add, drag to reorder, duplicate, hide, delete), **live preview** (iframe or in-page render, desktop/tablet/mobile toggle), **inspector** (form generated from the section schema).
2. **Header and Footer**: logo upload, top bar text and contacts, menu builder (nested, drag reorder, link to page or URL), header CTA button, footer groups and links, office addresses, social links, copyright text.
3. **Hero editor**: eyebrow, headline, subheadline, two CTA buttons, trust chips, hero main image + 3 diamond images, overlay opacity, layout variant.
4. **About, Stats, Process, CTA band, Pillars and every other section**: same schema-driven inspector.
5. **Media library**: upload (drag and drop, multiple), grid and list view, search, folder/tag, rename, alt text (required), replace file without breaking links, delete only when unused or with confirmation, usage list ("used in: Home hero"), automatic WebP conversion and resize to max 2400px client-side, 5 MB limit, types jpg, png, webp, svg.
6. **Collections**: Products and Services (categories and items), Industries, Brands (with logo), Projects (with gallery). Each with list + form + image upload + reorder + show/hide + featured flag.
7. **Inquiries**: inbox for website forms with status, assignee, "Convert to lead" (auto already), CSV export.
8. **SEO**: page-level title, description, OG image, noindex toggle.
9. **Site settings**: site name, tagline, contact info, offices with map embed URL, WhatsApp number, social links, default SEO, favicon, brand colours (limited to the token set).
10. **Workflow**: draft and publish. Editing creates a draft copy; **Publish** snapshots to `cms_page_versions` and flips live. **Revert** to any of the last 20 versions. Preview link for drafts (authenticated).

The public site must never show draft content. Cache-bust after publish (TanStack Query invalidation + `updated_at` ETag).

---

## 8. CRM module

Complete screen-by-screen spec: `05-crm.json`. Visual reference: `/design/png/crm/*` and `/design/html/crm/*`.

Screens: Login, Dashboard, Leads (kanban + table), Customer 360, Site Survey form, Quotation builder, Projects, Service & AMC, Tasks, Reports, Settings.

Pipeline stages: New, Contacted, Site Survey, Quotation Sent, Negotiation, Won, Lost.
Core flows:
1. Lead (manual, website, phone, referral) is assigned to a sales executive, auto-task "Call within 24h".
2. Survey form captures water source, TDS, iron, pH, flow, space, power, photos. Survey attaches to lead and customer.
3. Quotation builder: line items from products or free text, optional items, discount, VAT 15%, terms, validity, version history, PDF export, status (Draft, Sent, Approved, Rejected, Expired). Approved quotation can convert to a project and to a sales order (inventory).
4. Projects: stages (Design, Procurement, Installation, Commissioning, Handover), milestones, material issue from inventory, engineer assignment.
5. Service and AMC: contracts, scheduled visits, tickets, consumable and membrane replacement reminders.
6. Tasks: due dates, assignee, linked to lead, customer or project; overdue highlighting.
7. Reports: pipeline, win rate, sales by executive, quotation aging, service SLA.

---

## 9. Inventory and POS module

Complete spec with sample data: `06-inventory-pos.json`. Visual reference: `/design/png/inventory/*` and `/design/html/inventory/*`.

Screens: Dashboard, **POS**, Invoice (print and PDF), Products and Prices, Add/Edit Product, Stock and Warehouses, Purchases and Landed Cost, Sales and Returns, Customers and Suppliers, Reports, Users and Settings.

### Mandatory business rules
- Every product has **purchase price** (computed from landed cost, but overridable) and **sale prices**: Retail, Dealer, Project (3 price lists).
- **Landed cost** per purchase = goods + freight + customs duty + C&F/other charges, allocated to items by value (or quantity, configurable). Purchase price updates by weighted average (default) or last cost (setting).
- **Margin %** = (sale price − purchase price) / sale price. Show on product list, POS (admin only), invoice report.
- **Price floor**: user cannot sell below `min_price` unless role has `override_price`.
- **VAT 15%** default, per product override, inclusive or exclusive setting.
- **Stock ledger**: every change is a row in `stock_movements` (purchase, sale, return, transfer in/out, adjustment, project issue). Stock on hand = sum of movements per product per warehouse. Multi-warehouse (Dhaka store, Chattogram store, project site, damaged).
- Low-stock alert at `reorder_level`. Expiry or batch tracking for chemicals (optional per product).
- **Serial number** optional per product (pumps, instruments).
- Invoice numbering: `INV-YYYY-NNNN`, per-year sequence, atomic (`nextDocNumber()` in the rules layer, counter in MockDB), never reused.
- Returns create credit notes `CN-YYYY-NNNN` and put stock back (or to damaged).
- **Cashier** never sees purchase price, landed cost, or profit.
- AMC and consumable reminders create CRM service tasks.

### POS behaviour
- Left: product search (name, SKU, barcode scan), category filter tiles, product grid. Right: cart with customer selector (walk-in default), qty stepper, per-line discount, bill discount, VAT line, grand total, payment split (cash, bKash, Nagad, card, bank) with received/change, hold bill, resume bill, **Pay and print**.
- Keyboard: `F2` search, `F4` customer, `F8` pay, `Esc` clear.
- On pay: `api.pos.checkout({customer, warehouse, price_list, lines, discount, payments, notes})` runs as one all-or-nothing transaction on MockDB. It validates stock and price floor, then writes `sales`, `sale_items`, `sale_item_costs`, `payments`, `stock_movements` and returns the sale id. Then show invoice with **Download PDF** and **Print**.
- Invoice PDF (A4, jsPDF): logo, company details of the selling branch, invoice no, date, customer, items table, discount, VAT, total, amount in words (BDT), payments, footer terms, QR (optional). Layout follows `/design/html/inventory/Invoice.html`.
- Works offline for the session? No. Keep online-only for v1.

---

## 10. Cross-module integrations

| From | To | What |
|---|---|---|
| Website forms | CRM | `website_inquiries` row + `crm_leads` (source Website), auto-task, email notification to sales team |
| Inventory products (`show_on_website`) | Website | catalog cards without price + Request a Quote |
| CRM quotation (Approved) | Inventory | "Create sales order" copies lines; stock reserved |
| CRM project | Inventory | "Issue material" creates `stock_movements` of type `project_issue` |
| Inventory sale | CRM | customer record shared (`customers` table is one table); sale shows on Customer 360 |
| Service/AMC | Inventory | consumable items suggested from stock |

Single `customers` table serves CRM and Inventory. Single `products` table serves Inventory, Quotation lines, and Website.

---

## 11. Data model (summary)

Entities (types in `docs/07-types.ts`, field list in `docs/07-data-model.json`). In Phase 1 each entity is a collection in MockDB. In Phase 2 each becomes a MySQL table. Groups:

- **Core:** `profiles`, `user_roles`, `role_permissions`, `branches`, `warehouses`, `company_settings`, `number_sequences`, `master_data`, `audit_log`, `notifications`.
- **CMS:** `cms_pages`, `cms_sections`, `cms_page_versions`, `cms_media`, `cms_settings` (keys `header`, `footer`, `site`, `internal`; menu lives inside header JSON), `cms_catalog_categories`, `cms_catalog_items`, `cms_industries`, `cms_brands`, `cms_projects`, `website_inquiries`.
- **CRM:** `customers`, `contacts`, `crm_leads`, `crm_activities`, `site_surveys`, `quotations`, `quotation_items`, `quotation_brand_options`, `crm_projects`, `project_stages`, `project_milestones`, `customer_equipment`, `service_contracts`, `service_tickets`, `crm_tasks`.
- **Inventory/POS:** `product_categories`, `brands`, `price_lists`, `products`, `product_costs` (cost, never returned to cashier), `product_prices`, `suppliers`, `purchases`, `purchase_items`, `purchase_costs`, `warehouse_receipts` (+items), `supplier_payments`, `stock_movements`, `stock_transfers` (+items), `sales`, `sale_items`, `sale_item_costs` (cost snapshot, never returned to cashier), `payments`, `sale_returns` (+items), `held_bills`, `delivery_challans`.

### Data layer contract (implement in `src/api/mock`)
- The full list of functions with input, output and rules is `docs/08-api-contract.json`. Build all of them, even those used by a single screen.
- **Selectors** (computed from MockDB): products with or without cost, stock levels and status, lots near expiry, customer balances, published pages, published settings, public catalog, CRM dashboard, inventory dashboard.
- **Transactions**: `pos.checkout`, `purchases.receiveGoods`, `stock.transferSend/Receive/Cancel`, `stock.adjust`, `sales.createReturn`, `sales.receivePayment`, `suppliers.pay`, `projects.issueMaterials`, `quotations.send/approveDiscount/newVersion/toProject/toSalesOrder`, `sales.orderToInvoice`, CMS publish, restore. Each validates first, then changes everything or nothing.
- **Side effects inside the same functions** (these were triggers): a website inquiry creates a CRM lead and a follow-up task; quotation totals and the approval flag are recomputed by `quotationTotals()`; landed cost is spread when purchase costs change; equipment next-due dates; audit log on price, cost, role, delete and publish changes.
- **Rule:** stock and money change only through these functions. No component writes `stock_movements`, `sales` or `payments`.

Rules for entities: string ids, `created_at`, `updated_at`, `created_by`; soft delete (`deleted_at`) on master data; money as numbers with two decimals in BDT; file buckets are names only (`cms-media`, `product-images`, `documents`, `inquiry-files`), files live in IndexedDB or `public/demo`.

---

## 12. Non-functional requirements

- Responsive: website fully mobile first. Admin works on 1280px+ desktops and tablets (POS must work on a 10" tablet), tables scroll horizontally on small screens.
- Security (Phase 1): role checks and cost stripping inside every `api` function, zod validation, sanitize rich text, honeypot and rate limit on public forms, audit log for price changes, deletes and role changes. Say clearly in Settings > About that Phase 1 is a demo store in the browser and not real security. Real authentication and server-side checks arrive in Phase 2.
- Performance: pagination (25/page) for all lists, debounced client search over product and customer names, SKU and phone.
- i18n: English UI. Money format `৳ 1,86,400` (lakh grouping, `en-IN` style). Dates `dd MMM yyyy`. Leave strings in a `t()` helper so Bangla can be added later.
- Empty, loading, error states on every screen. Skeletons not spinners. Toasts for actions. Confirm dialogs for destructive actions.
- Seed data (`src/api/mock/seed/*`): demo users per role, 12 customers, 12 products with the exact prices and stock of the design (extend to 40), PO-0044, 11 leads, quotation QT-2026-0148 v2, 5 projects, tasks, AMC records, so every screen looks like the design on first run. Take every number from `05-crm.json` and `06-inventory-pos.json`. Admin can restore it with Settings > Demo data > Reset, and export or import the data as JSON.

---

## 13. Build phases and acceptance criteria

| Phase | Deliverable | Done when |
|---|---|---|
| 0 | Setup: tokens, fonts, mock data layer, mock auth, roles, admin shell with module switcher | Login works with demo accounts; each role sees only its modules |
| 1 | Website + CMS core | All public pages render from CMS; admin can edit header, hero, about, footer, upload images, publish |
| 2 | Inventory + products + stock + purchases | Landed cost and prices match the sample (see 06 JSON) |
| 3 | POS + invoice PDF | Sample bill INV-2026-0412 reproduces total 62,100 and PDF downloads |
| 4 | CRM leads, customers, survey, quotation | Website inquiry appears as lead; quotation PDF exports |
| 5 | Projects, service/AMC, tasks, reports, settings | All screens match design PNGs |
| 6 | Integrations, seeds, polish, SEO, QA | Checklist below passes |

### Final acceptance checklist
- [ ] Every admin screen matches its PNG at 1440px (spacing, colours, fonts, components).
- [ ] Every text and image on every website page can be changed in CMS and appears after Publish.
- [ ] Draft changes are invisible to the public until published.
- [ ] Hero image and 3 diamond images upload, crop-free replace, show immediately in preview.
- [ ] Contact form creates a lead with source Website.
- [ ] Cashier cannot see purchase price anywhere (UI and `api` responses).
- [ ] POS sale reduces stock, creates invoice number, downloads a PDF.
- [ ] Landed cost allocation produces purchase price 38,500 for the sample purchase.
- [ ] Return creates a credit note and restores stock.
- [ ] Role checks in `src/api` block cross-role access (test with each demo user).
- [ ] No Supabase, no Lovable Cloud, no external network call in the code (search the repo).
- [ ] `npm run build` output works when uploaded to a plain cPanel `public_html` with the `.htaccess` from `00-ARCHITECTURE.md`.
- [ ] Vitest passes for the reference numbers in `00-ARCHITECTURE.md` section 6.
- [ ] Lighthouse mobile 90+ on `/`.
- [ ] No console errors; no unused demo placeholders left on public pages other than labelled samples.

---

## 14. Instructions for Lovable (how to work)

1. Read this PRD and the JSON files before coding. Ask no questions; follow the docs.
2. Build in the phase order above, one prompt at a time (see `/prompts`). Do not skip the design files.
3. Reuse components: one `DataTable`, one `KpiCard`, one `PageHeader`, one `StatusPill`, one `ImageField`, one `RichTextField`.
4. Read and write data only through `src/api`, never hard-coded arrays inside components. Seed data lives in `src/api/mock/seed/*` and `default-site.json`.
5. Keep sample data realistic and consistent with `06-inventory-pos.json`.
6. After each phase, list what is done and what is stubbed.
