# Lovable prompts for the Smart Water & Technologies platform

Send these **one at a time, in order**. Wait until each one builds and works before sending the next. After every prompt, open the preview and compare with the PNG named in the prompt. If something is off, use the fix prompt at the end.

Before prompt 1, finish the setup in `README.md` (pack files in the repo). **There is no database and no Supabase in this build.** Everything runs on mock data in the browser. The real MySQL database on cPanel comes later.

---

## Prompt 0: Project knowledge (paste once into Project Knowledge, not into chat)

```
You are building the complete Smart Water & Technologies platform: public website, CMS, CRM, Inventory and POS, in one React app. PHASE 1 = FRONTEND ONLY with mock data. No Supabase, no Lovable Cloud, no backend, no external service.

SOURCE OF TRUTH (read these files from the repo before every task):
- /docs/00-ARCHITECTURE.md  (READ FIRST. Overrides every other file. Mock data layer, folder layout, mapping of old wording, cPanel hosting)
- /docs/01-PRD.md  (requirements, routes, roles, rules, acceptance)
- /docs/02-design-system.json  (colors, fonts, components, admin shell)
- /docs/03-website.json  (every website page, section, text, image slot and image_prompt)
- /docs/04-cms.json  (CMS section schemas, editors, workflow)
- /docs/05-crm.json  (CRM screens with sample data)
- /docs/06-inventory-pos.json  (Inventory and POS screens, rules, sample data)
- /design/css/uh.css and /design/css/inv.css  (REAL stylesheets of the approved design)
- /design/html/crm/*.html and /design/html/inventory/*.html  (REAL markup of every approved admin screen)
- /design/png/crm/*.png and /design/png/inventory/*.png  (screenshots to match at 1440px)
- /docs/09-website-visual-spec.md, /design/website/*.png and /design/website/website-tokens.css  (PUBLIC WEBSITE look: 6 approved page designs, exact colors, Poppins font, sections. These win over 03-website.json for layout and colors)
- /docs/07-types.ts, /docs/07-data-model.json  (entity types and fields: copy 07-types.ts to src/api/types.ts)
- /docs/08-api-contract.json  (every data function to implement in src/api, with input, output, rules)
- /reference/**  (future MySQL blueprint. IGNORE. Never run or import it.)

HARD RULES
1. The admin UI must match the approved design 100%: same layout, spacing, colors, fonts, radius, shadows, icons, copy and sample data. Port the markup and CSS classes from /design instead of reinventing. Convert to React components and Tailwind or keep the class names from uh.css and inv.css. If text and design disagree, the design wins.
2. Brand: red #4FA83F, dark red #2F7D32, maroon #0A3D6B, teal #0A6E9B, navy #0F5BA8, ink #0A2540, page bg #F1F6FB, line #E0E8F1. Fonts: Inter (body) and Oswald (headings, big numbers). Define as CSS variables, never hard-code hex in components.
3. Stack: React, Vite, TypeScript, Tailwind, shadcn/ui, React Router, TanStack Query, react-hook-form + zod, Recharts, lucide-react, @dnd-kit, jsPDF + jspdf-autotable, Tiptap, DOMPurify. Data: no backend. Mock data layer in src/api/mock (MockDB in localStorage, files in IndexedDB), Vitest for business rules.
4. Roles: mock session with roles[] and helpers hasRole(), hasAny(), canSeeCost(). Every src/api function checks the role and filters rows (sales executive: own records only) and returns NO cost fields (purchase price, landed cost, profit, margin) to cashier and sales executive. Components never read MockDB directly.
5. Stock and money change ONLY through the transaction functions in src/api (pos.checkout, purchases.receiveGoods, stock.transferSend, sales.createReturn, stock.adjust and so on, see docs/08-api-contract.json). Each is all-or-nothing and uses the pure rule functions in src/lib/rules. No component writes stock, sales or payments directly.
6. The public website reads only api.cms.getPublishedPage, api.cms.getPublishedSettings and api.catalog.*. It never reads draft sections.
7. Every website text and image is editable in the CMS. Every image slot has an image_prompt in 03-website.json. Generate demo images with Lovable image generation. If that is not possible, render the DemoImage placeholder (brand gradient + icon). Never leave an empty grey box. Alt text is required.
8. Money format: BDT with lakh grouping (1,86,400), dates dd MMM yyyy. Use skeleton loaders, empty states, error states and toasts. Pagination 25 per page.
9. Keep components reusable: DataTable, KpiCard, PageHeader, StatusPill, ImageField, RichTextField, ConfirmDialog, SideDrawer, MoneyText.
10. After each task, list what is done and what is stubbed. Do not change files outside the task scope.
11. PUBLIC WEBSITE palette and font come from /design/website/website-tokens.css (red #DD1720, navy #0A305C, deep navy #001E43, ink #061237, sky #ECF6FD, pink #FDF0F0, Poppins). The admin keeps the palette in rule 2. Never mix them.
12. NEVER add Supabase, @supabase/supabase-js, Lovable Cloud, Edge Functions, SQL migrations, environment secrets or any third-party API. If a doc mentions table, RPC, view, trigger, RLS, Edge Function or bucket, build the equivalent mock api function from docs/00-ARCHITECTURE.md section 4.
13. Mock latency 150 to 400 ms on every api call so loading states are real. All data is saved in the browser; add Settings > Demo data with Reset, Export JSON and Import JSON.
```

---

## Prompt 1: Foundation, auth and admin shell

```
Read /docs/00-ARCHITECTURE.md fully, /docs/01-PRD.md sections 2 to 5, /docs/02-design-system.json, /docs/07-types.ts, /docs/08-api-contract.json, /design/css/uh.css, /design/css/inv.css and /design/png/crm/01-login.png.

Build the foundation (no backend, no Supabase):
1. Add Inter and Oswald from Google Fonts. Put all brand colors from 02-design-system.json into CSS variables in src/index.css and tailwind.config.ts. Copy uh.css and inv.css into src/styles/ and import them (admin screens use their classes).
2. Mock data layer exactly as in 00-ARCHITECTURE.md sections 2 and 3: src/api/types.ts (copy of docs/07-types.ts), src/api/contract.ts (TypeScript interface of every function in 08-api-contract.json), src/api/mock/db.ts (MockDB in localStorage key uh_mockdb_v1 with load, save, reset, export, import, and a transaction helper that applies changes all or nothing), src/api/mock/blobs.ts (IndexedDB for files), src/api/mock/session.ts, src/api/index.ts exporting `api`, and a delay() of 150 to 400 ms. Implement now: auth.*, users.*, permissions.matrix, audit.list and system.* (reset, export, import). Other domains are added in the next prompts.
2b. src/lib/rules/: money (BDT lakh grouping, amount in words in taka), numbering (nextDocNumber INV-YYYY-NNNN, CN, PO, GRN, TR, SO, DC, QT), roles helpers. Add Vitest tests. Rules for POS, landed cost and quotations come in later prompts.
2c. Seed users: the 8 demo users from 06-inventory-pos.json > seed_data.demo_users, one per role. Demo password for all is Demo@1234. Show a small hint under the login form: 'Demo mode. Use a role chip, password Demo@1234'.
3. Auth: login at /admin/login, matching 01-login.png exactly (split screen, red gradient left panel, role chips; clicking a chip fills the demo email and password). Forgot password shows a success message only. Session persistence in localStorage. A useAuth hook exposing user, roles, hasRole(), hasAny(), canSeeCost().
4. Route guards by role as defined in PRD section 5. After login redirect: cashier to /admin/inventory/pos, content_editor to /admin/cms/pages, everyone else to /admin.
5. Admin shell exactly like the designs: dark navy gradient sidebar with logo tile, module switcher pill row (CRM | Inventory | CMS | Settings) above the nav of the active module (nav groups are in 02-design-system.json > admin_shell and 05-crm.json / 06-inventory-pos.json > shell), topbar with global search, branch or warehouse select, notification bell (reads notifications from api) and avatar menu with sign out. Only show modules the role can access.
6. Create all admin routes from PRD section 4 with placeholder pages using PageHeader, so navigation works end to end.
7. Reusable components: KpiCard, StatusPill, PageHeader, DataTable (sortable, filters, pagination), SideDrawer, ConfirmDialog, MoneyText, EmptyState, Skeleton.
8. 404 page and error boundary.
9. public/.htaccess (SPA fallback from 00-ARCHITECTURE.md section 7), robots.txt blocking /admin, and vite.config.ts base set to '/'.

Do not build any module screens yet. Match the sidebar, topbar and spacing of /design/png/crm/02-dashboard.png.
```

---

## Prompt 2: Public website, layout and Home page

```
Read /docs/09-website-visual-spec.md (sections 1 to 5.1 and 8), /design/website/website-tokens.css, /design/website/01-home.png, /design/website/uh-logo.png, /docs/03-website.json (site, navigation, image_policy, pages[id=home]), /docs/01-PRD.md section 6 and /docs/04-cms.json (section_types). The visual spec and the PNG win over 03-website.json for layout and colors.

Build the public website frame and the Home page. Public routes live outside /admin and use a separate layout.
1. Layout: top bar (left text and right phone/email), sticky header with logo, nav with Products dropdown, red "Request a Quote" button, hamburger drawer under 1024px. Footer with logo, text, link groups, both office addresses, phone, email, social, bottom bar. Mobile sticky bottom bar with Call and WhatsApp. All content comes from the settings objects (header, footer, site) loaded with api.cms.getPublishedSettings(). Create src/content/default-site.json (copy of /docs/03-website.json) and implement api.cms.getPublishedPage and getPublishedSettings now: when MockDB has no CMS data, seed it from default-site.json and mark it published (the full CMS comes in Prompt 4).
2. SectionRenderer: maps section.type to a React component. Build these components now with the layouts described in 03-website.json: hero (red gradient, triangle motif, diamond photo collage), stats, about_split, card_grid, pillars, product_tiles, icon_grid, process, brand_marquee, project_cards, cta_band, page_hero, rich_text_split, highlight_band, offices. Each component receives its content from the section JSON; no text is hard-coded inside components.
3. DemoImage component and an Image component that renders {url, alt}, lazy loading, width and height set, falls back to DemoImage with the slot icon when no url.
4. Page data hook: usePublishedPage(slug) calls api.cms.getPublishedPage(slug) and reads the published sections.
5. Home page (route /) rendering all home sections from 03-website.json with the exact copy provided.
6. Design: premium, clean, light surfaces, red as the action color, Oswald headings. Fully responsive (3/2/1 columns). Accessible (contrast, focus rings, alt text).
7. Generate the images for the Home slots from their image_prompt with Lovable image generation, save the files in public/demo/ (committed to the repo) and keep their paths in src/content/default-site.json.

Do not build the CMS yet.
```

---

## Prompt 3: Remaining website pages, forms and SEO

```
Read /docs/09-website-visual-spec.md (sections 5.2 to 5.6) and the reference PNGs 02-about to 06-contact in /design/website, then /docs/03-website.json pages: about, products (and the product-category / product-item templates with seed_categories), industries, brands, projects, contact, request-quote, plus the seo and responsive_rules blocks.

Build:
1. Pages: /about, /products, /products/:category, /products/:category/:item, /industries, /brands, /projects, /projects/:slug, /contact, /request-quote. Use SectionRenderer. Add the missing section components: category_grid, industry_cards, brand_groups, project_grid (with filter chips), contact_split, quote_form, rich_text, faq, gallery.
2. Catalog data: categories and items come from api.catalog.categories and api.catalog.items (visible = true only), seeded from the seed_categories in 03-website.json, plus inventory products flagged show_on_website (added in Prompt 6), shown with a Request a Quote button and no price. Item detail page shows summary, body, extra blocks, specs table, applications, brands, gallery, and a Request a Quote button that prefills the quote form with the item.
3. Forms: contact form and 3-step quote form with react-hook-form + zod, honeypot field, success state. Submit through api.inquiries.submit(): validate the input, reject honeypot hits silently (return ok), rate-limit (max 5 inquiries per phone or email per hour), store the inquiry in MockDB, store an optional attachment with api.media.upload (max 10 MB, pdf/jpg/png), and in the same function create the CRM lead (source Website) and the follow-up task 'Call within 24h' (the CRM screens come later, so create the lead and task records now).
4. SEO: react-helmet-async per page with title, description and OG image from the page seo JSON, canonical tag, Organization JSON-LD in the layout, LocalBusiness JSON-LD for both offices on /contact, BreadcrumbList on detail pages. Add a script scripts/sitemap.mjs (run before build) that writes public/sitemap.xml from default-site.json pages and seed catalog items, and keep robots.txt blocking /admin.
5. Generate images for every slot in the pages above from their image_prompt, save to public/demo/ and store the paths in default-site.json.

Test: submit the contact form and confirm (in a temporary debug view or console) that an inquiry and a lead with source Website exist in MockDB.
```

---

## Prompt 4: CMS core (pages, editor, media, header/footer, settings)

```
Read /docs/04-cms.json fully and /docs/01-PRD.md section 7. Build the CMS module at /admin/cms (roles admin and content_editor).

1. Implement the full api.cms.*, api.collections.* and api.media.* from 08-api-contract.json in src/api/mock/cms.ts and media.ts. Seeding: on first load MockDB is seeded from src/content/default-site.json (pages, sections with content exactly as in the JSON, settings header, footer, site, catalog categories and items, industries, brands, projects with is_sample = true, media records for the generated images with alt text) and everything is published. Keep a button 'Seed website content' (admin only) in Settings > Demo data that re-runs the seed (idempotent, upsert by slug).
2. Pages list (/admin/cms/pages): columns Title, URL, Status pill (Published, Draft, Has unpublished changes), Last edited, Edited by. Actions: Edit, Preview, Duplicate (non-core), Unpublish (not Home). "New page" from templates.
3. Page editor (/admin/cms/pages/:id), 3 panes: left section list (add from a gallery of section types, drag to reorder with @dnd-kit, hide/show eye, duplicate, delete); center live preview rendering the real SectionRenderer with a Desktop/Tablet/Mobile toggle and click-to-select (clicking an element selects its section in the inspector); right inspector with tabs Content, Style and Page SEO.
4. Schema-driven inspector: implement a registry of section schemas from 04-cms.json (section_types) and render forms automatically from field types: text, textarea, richtext (Tiptap, sanitized with DOMPurify), image, image_list, link, button, select, boolean, number, color_token, icon (lucide picker), repeater (add, remove, duplicate, drag reorder), collection_ref. Autosave the draft 2 seconds after the last change with a "Saved" indicator. Undo/Redo. Top bar: Save draft, Preview in new tab, Publish (red) which calls api.cms.publishPage with an optional note. Show version history with Restore (api.cms.restoreVersion).
5. ImageField: preview, Choose from library, Upload, Replace, Remove, required alt text, focal point picker. This is used for the hero image and the 3 diamond images, About image and every image field.
6. Media library (/admin/cms/media): drag and drop multi-upload with progress, grid/list, search, details panel (dimensions, size, alt text, tags, used in), replace file, delete blocked while used. Client-side: resize to max 2400px, convert jpg/png to WebP quality 82, limit 5 MB, allowed jpg/png/webp/svg. Files go to IndexedDB through api.media.upload (bucket name cms-media); save the records in the media collection. Seed images from public/demo/ appear in the library too.
7. Header and Footer editor (/admin/cms/header-footer) with tabs. Fields exactly as in 04-cms.json > global_editors: logo upload, top bar, nested menu builder (drag, 2 levels, link to page or URL), header CTA, footer about text, link groups, offices toggle, social links, copyright, bottom note. A "Publish site settings" button (api.cms.publishSettings).
8. Site settings (/admin/cms/site-settings): name, tagline, favicon, phone, WhatsApp, email, offices (with map embed URL), default SEO, analytics id. Notification emails go to the settings record with key internal (never returned by the public api).

Acceptance: change the hero headline and main image, click Publish, and the public home page updates (same browser). Draft edits never appear on the public site. Reload the page and the changes are still there.
```

---

## Prompt 5: CMS collections and inquiries

```
Read /docs/04-cms.json > collections and admin_ui.inquiries.

Build under /admin/cms:
1. Products and Services (/admin/cms/products): tabs Categories and Items. Forms with every field in the collection spec: title, slug, summary, body (richtext), extra blocks, specs, applications, brands, image, gallery, SEO, sort (drag reorder), visible, featured. Optional link to an inventory product.
2. Industries (/admin/cms/industries), Brands (/admin/cms/brands) with logo upload and group, Projects (/admin/cms/projects) with cover, gallery, featured and is_sample flags. Sample projects are labelled "(sample)" in the list.
3. Inquiries inbox (/admin/cms/inquiries): columns Date, Name, Company, Phone, Interest, Type, Status, Lead link. Open drawer with full detail and attachment download (from IndexedDB), Assign, Mark spam, Export CSV.
4. SEO overview page (/admin/cms/seo): table of pages and items with title and description length warnings and noindex toggle.
5. Wire the section types that use collections (brand_marquee, project_cards, industry_cards, category_grid, brand_groups, project_grid) to the collection data, so editing a brand logo or a project updates every place it appears.

Acceptance: add a new catalog item with an image in the CMS; it appears under its category on the public site and in /sitemap.xml immediately.
```

---

## Prompt 6: Inventory, products and prices

```
Read /docs/06-inventory-pos.json (shell, business_rules, screens: products, product_form), /design/html/inventory/Products.html, ProductForm.html, /design/png/inventory/04-products.png and 05-product-form.png.

Build the Inventory module shell (sidebar "Inventory · POS" exactly as in the design) and:
1. Products list (/admin/inventory/products) matching 04-products.png: KPI cards, category tabs, table with Product (name + SKU · brand), Category, Purchase price, Sale price, Margin, Stock, Status, margin below 15% in amber. Price lists panel, Margin watch panel, Bulk price update (category + price list + raise by % or BDT, preview old vs new vs margin, apply, logged). Import Excel/CSV with column mapping and validation preview, template download. Print barcodes (Code128 labels PDF).
2. Product form (/admin/inventory/products/new and /:id) matching 05-product-form.png: sections Basic information, Purchase price and sale prices (live margin and profit per unit for Retail, Dealer, Project), Stock settings (opening stock per warehouse creates opening stock_movements), Photo and datasheet upload (api.media.upload, bucket names product-images and documents), a Website section (show_on_website, website title and text), the live price summary side panel, barcode label preview, and the "Who can see the purchase price" panel from role_permissions.
3. Data access: implement api.products.* in src/api/mock/inventory.ts. api.products.list returns cost fields only when canSeeCost(role); for cashier and sales executive the response has no purchase price, landed cost or margin at all. The UI hides cost columns for them. Writes update the products, product_prices and product_costs collections.
4. Seed: create src/api/mock/seed/inventory.ts with the 12 sample products, categories, brands, price lists, 2 warehouses (Dhaka, Chattogram) and opening stock exactly as in 06-inventory-pos.json and the design. Add the flag show_on_website and expose flagged products through api.catalog.items for the public site.

Acceptance: product 8" RO membrane shows purchase 38,500, retail 48,000, margin 19.8%; dealer 45,000 and 14.4%; project 43,500 and 11.5%. A cashier login sees no purchase price anywhere.
```

---

## Prompt 7: Inventory, stock, transfers, purchases and landed cost

```
Read /docs/06-inventory-pos.json screens stock and purchases, /design/html/inventory/Stock.html and Purchase.html, /design/png/inventory/06-stock.png and 07-purchases.png.

Build:
1. Stock and Warehouses (/admin/inventory/stock) matching 06-stock.png: KPI cards, warehouse tabs, stock table by warehouse with status (Healthy, Low, Reorder now) from api.stock.levels and api.stock.status, Transfer form (api.stock.transferSend), In transit list with Receive (transferReceive) and Cancel (transferCancel), Stock ledger table from api.stock.ledger with user and reference, Lots near expiry (api.stock.lotsNearExpiry), Adjust stock modal with required reason (api.stock.adjust), Stock count sheet (expected vs counted, differences become adjustments).
2. Purchases (/admin/inventory/purchases) matching 07-purchases.png: KPI cards, PO tracker stepper (PO raised, Shipped, Customs, Goods received, Bill paid), Landed cost calculation card (goods value + freight + customs + C&F, spread by value or quantity, per item add-on and purchase price) driven by the landedCost() rule in src/lib/rules and api.purchases.applyLanded, Receive goods (GRN) form (api.purchases.receiveGoods, warehouse, partial quantities, serials or batch and expiry, weighted average cost), Payable to suppliers list, Purchase orders table with filters, New purchase order form (supplier, type, lines, extra costs, attachments), Pay supplier modal (api.suppliers.pay).
3. Only admin, store manager and accounts can open these screens.
4. Implement the rules landedCost, weightedAverageCost and stockCheck as pure functions with Vitest tests (landed cost: 20 x 36,000 + 50,000 extra gives purchase price 38,500 and add-on 2,500). Seed supplier records, PO-0044 and the other POs from 06-inventory-pos.json.

Acceptance: receive PO-0044 into Dhaka. The product 8" RO membrane purchase price stays 38,500 with landed add-on 2,500 per piece, stock increases by 20, a GRN number is created and the PO becomes Received.
```

---

## Prompt 8: POS and invoice (most important screen)

```
Read /docs/06-inventory-pos.json screens pos and invoice, /design/html/inventory/POS.html and Invoice.html and /design/png/inventory/02-pos.png and 03-invoice.png. Use classes .pos .pos-l .pos-r .ptiles .ptile .cl .qty .tot .grand .pays .pay .paper .meta .sumbox .stamp from inv.css.

Build the POS at /admin/inventory/pos exactly like 02-pos.png:
1. Left: scan/search input (name, SKU, barcode; Enter on exact barcode adds one), price list select, category tabs, product tiles with stock badge, "in bill xN" state, low stock and out of stock states. Data from api.products.list (no cost for cashier) and api.stock.levels for the cashier's warehouse. Price shown from the selected price list.
2. Right: current bill with invoice number preview, customer selector (Walk-in default) with + New quick create, line stepper, line price override only if allowed, subtotal, discount (amount), VAT 15%, total, "Profit on this bill (admin only)" visible only to admin, payment tabs Cash/bKash/Nagad/Card/Bank with split amounts, balance due, Complete sale, Download PDF, Print, Hold bill.
3. Keyboard: F2 search, F4 customer, F8 complete sale, Esc clear (confirm).
4. Complete sale calls api.pos.checkout (never write sales directly). It uses the pure rules posTotals, stockCheck, priceFloor and nextDocNumber in src/lib/rules (with Vitest tests for the sample bill below) and runs all or nothing. Show clear errors (stock, price floor, credit limit, walk-in must pay in full). Then navigate to the Invoice screen.
5. Held bills (api.pos.hold, heldList, resume, discard) and Today's bills drawer.
6. Invoice screen /admin/inventory/invoices/:id matching 03-invoice.png: A4 paper preview, PAID/PARTIAL/DUE stamp, amount in words (taka), side panel with Download PDF, Print, WhatsApp share link (wa.me with the secure link), Email (opens mailto: with the link, note that automatic email needs the backend), secure share link (public page /i/:token using api.sales.publicView; works in the same browser in Phase 1), paper size options (A4, Thermal 80 mm, Challan only), toggles, Payment received list with + Add payment (api.sales.receivePayment), Related documents (Delivery challan via api.sales.createChallan, Credit note via api.sales.createReturn).
7. PDF with jsPDF + autotable: A4 layout identical to the paper preview (logo, company details from the company settings record, invoice number, customer, items, discount, VAT, total, amount in words, payments, footer and terms) and an 80mm thermal variant. File name INV-YYYY-NNNN.pdf.
8. Layout must work on a 10 inch tablet (bill panel becomes a bottom sheet under 1100px).

Acceptance: reproduce the sample bill: cartridge 20 x 260, cation resin 4 x 8,200, UV lamp 2 x 3,900, antiscalant 1 x 10,200, discount 2,000, VAT 8,100, total 62,100, cash 42,100 + bKash 20,000, profit 12,200 (22.6%) visible to admin only. The PDF downloads. Stock drops by the sold quantities. A cashier login does not see profit or cost.
```

---

## Prompt 9: Sales, parties, reports, inventory dashboard and settings

```
Read /docs/06-inventory-pos.json screens dashboard, sales, parties, reports, settings and the matching HTML and PNG files (01, 08, 09, 10, 11).

Build:
1. Inventory dashboard (/admin/inventory) matching 01-dashboard.png using api.inventory.dashboard for the numbers, charts and lists (7-day sales and purchases, stock value by warehouse and category, low stock list with Create PO that opens the purchase form prefilled, recent invoices, top selling). Cost-based tiles are hidden when the user cannot see cost.
2. Sales and Returns (/admin/inventory/sales) matching 08-sales.png: tabs Invoices, Sales orders, Returns, Delivery challans, Unpaid. Invoice table with PDF download. "From CRM: ready to invoice" list with Convert (api.quotations.toSalesOrder, then api.sales.orderToInvoice). Issue materials to project (api.projects.issueMaterials). Sale return form (api.sales.createReturn) with Credit note, Refund or Replacement.
3. Customers and Suppliers (/admin/inventory/parties) matching 09-parties.png: tabs, tables, ledger panel (api.parties.customerBalances plus invoices and payments), Receive payment (api.sales.receivePayment), customer dues by age, suppliers to pay, forms for customer and supplier. The customers table is shared with CRM.
4. Reports (/admin/inventory/reports) matching 10-reports.png: KPI cards, sales and profit by category charts, top 5 products table, available reports list (sales and purchase register, stock valuation, low stock and expiry, dues aging, VAT summary, cashier-wise sales), dead stock. Export Excel (SheetJS) and PDF. Profit and cost reports only for roles that can see cost.
5. Settings (/admin/inventory/settings) matching 11-settings.png: users table with Invite user (api.users.invite: admin only, creates the mock user, sets branch and warehouse and roles, shows a one-time temporary password), permission matrix (api.permissions.matrix), recent activity (api.audit.list), warehouses, price lists and VAT, invoice template, payment methods, company settings (legal name, BIN, address, logo, phone, email, website, VAT, cost method, discount limits).
6. Settings > Demo data (admin only): 'Reset demo data' (restores the seed through api.system.resetDemo), 'Export data (JSON)' and 'Import data (JSON)'. Demo users already exist from Prompt 1; make the demo records (leads, quotations, projects, tasks) owned by them as in the design. Settings > About states: 'Phase 1 demo. Data is stored in this browser. Real database comes in Phase 2.'

Acceptance: every screen matches its PNG at 1440px, numbers match the design on a fresh seed.
```

---

## Prompt 10: CRM, dashboard, leads and customers

```
Read /docs/05-crm.json (shell and screens login, dashboard, leads, customers, customer_360) and the HTML and PNG files /design/html/crm/Dashboard.html, Leads.html, Customer.html and /design/png/crm/02-dashboard.png, 03-leads.png, 04-customer.png.

Build:
1. CRM Dashboard (/admin) matching 02-dashboard.png using api.crm.dashboard: greeting sentence with live counts, 4 KPI cards, pipeline bars, leads by source, won revenue chart (Recharts), today's tasks, recent inquiries, upcoming service and AMC.
2. Leads (/admin/crm/leads) matching 03-leads.png: Pipeline (kanban with @dnd-kit, columns New, Contacted, Site survey, Quotation sent, Negotiation, Won, Lost with value and count) and List views, filters, Import from Excel, + New lead with the Quick add lead panel (fields in 05-crm.json), Lost reason dialog, lead drawer with timeline, tasks, survey and quotation links, Call and WhatsApp buttons, Convert to customer. Sales executives see only their own leads (api.leads.list filters by owner). Implement api.leads.*, api.customers.*, api.activities.log, api.tasks.* and seed the 11 leads, 12 customers with contacts, equipment and activities from 05-crm.json (the Website inquiry from Prompt 3 must show in the New column).
3. Customers list and Customer 360 (/admin/crm/customers and /:id) matching 04-customer.png: header chips, 4 KPI cards, tabs Activity, Contacts, Quotations, Projects, Equipment, Documents (upload with api.media.upload, bucket name documents), activity timeline with + Log activity, contacts panel, installed equipment panel with replacement due status, Invoices tab (from sales).
4. Tasks quick widgets reuse customer and lead links.

Acceptance: dragging a lead card changes its stage and the KPI numbers; the website inquiry created in Prompt 3 appears in the New column. api.crm.generateReminders runs on dashboard load.
```

---

## Prompt 11: CRM, survey, quotation, projects, service, tasks, reports, settings

```
Read /docs/05-crm.json screens survey, quotations, quotation_builder, projects, service, tasks, reports, settings and the matching HTML and PNG files (05 to 11).

Build:
1. Site survey (/admin/crm/surveys/new and /:id) matching 05-survey.png: 4 sections, photo uploads with api.media.upload (bucket name documents), progress panel, recommended system chips (rules in 05-crm.json), "Create quotation from survey".
2. Quotations list and builder (/admin/crm/quotations and /:id) matching 06-quotation.png: items from api.products.list (no cost fields) or free text, brand options per item, terms with template select, summary (totals always come from quotationTotals() in src/lib/rules, never typed in; Vitest: QT-2026-0148 v2 subtotal 27,86,000, discount 5% 1,39,300, VAT 3,97,005, total 30,43,705), approval rule above the discount limit (api.quotations.send returns awaiting_approval, a manager uses api.quotations.approveDiscount), Duplicate as new version (api.quotations.newVersion), Download PDF (jsPDF, A4, logo, items, brand options, terms, totals, signature), Send to customer (mailto: link and WhatsApp wa.me link; automatic email needs the backend) with the public tracking page /q/:token using api.quotations.publicView, status tracking, and on Approved: Convert to project (api.quotations.toProject) and Create sales order (api.quotations.toSalesOrder).
3. Projects (/admin/crm/projects) matching 07-projects.png: KPIs, featured project stepper, table with tabs, payment milestones panel (accounts can mark Received), documents, Issue material button (api.projects.issueMaterials).
4. Service and AMC (/admin/crm/service) matching 08-service.png: KPIs, consumable reminders table (from the equipment next_due_on date) with Create quote, AMC renewals, tickets with the full ticket form, + New AMC contract form.
5. Tasks (/admin/crm/tasks) matching 09-tasks.png: week and list views, overdue panel, Log a call form (creates an activity and the next task), message templates that open WhatsApp or mailto with merge fields.
6. Reports (/admin/crm/reports) matching 10-reports.png with export Excel and PDF.
7. CRM Settings (/admin/settings/users) matching 11-settings.png with the permission matrix, master data editors (api.settings.master), notification toggles and the activity log (api.audit.list). Implement api.surveys.*, api.quotations.*, api.projects.*, api.service.* and api.reports.crm and seed their records (5 projects, QT-2026-0148 v2, AMC, tickets, tasks) from 05-crm.json.

Acceptance: sample quotation QT-2026-0148 v2 shows total BDT 30,43,705; converting an approved quotation creates a project with 7 stages and 3 payment milestones.
```

---

## Prompt 12: Integrations, security review and polish

```
Read /docs/01-PRD.md sections 10, 12 and 13.

1. Integrations check: website inquiry creates a lead; products with show_on_website appear on the public catalog without price; quotation to sales order to invoice works; project material issue creates stock movements and shows on the project; customers are shared between CRM and Inventory.
2. Security review by role. Sign in as each demo user and verify in the UI and in the data returned by src/api: cashier never receives purchase price, cost, profit or margin (including in the data returned by api functions); sales executive only sees own leads, customers and quotations; accounts cannot open Leads; content editor only sees CMS; anonymous visitors can call only the public api functions (published pages, settings, catalog, inquiries.submit, public share views). Fix anything that leaks. Remember this is a mock: say so in the report.
3. Performance and quality: Lighthouse mobile 90+ on the home page (image sizes, lazy loading, font display swap), skeletons everywhere, no console errors, accessible forms, keyboard navigation in menus and POS.
4. Empty and error states for every list and screen. Confirm dialogs for destructive actions.
5. Cleanliness: search the whole repo and confirm there is no supabase, no lovable cloud, no fetch to any external host (fonts excepted) and no secret. Run npm run build and npm run test, fix errors.
6. Add README-DEPLOY.md with the cPanel steps from 00-ARCHITECTURE.md section 7.
7. Run the acceptance checklist in PRD section 13 and print a table of every item with PASS or FAIL and what you fixed.
```

---

## Fix prompts (use any time)

**Design mismatch on a screen**
```
The screen {NAME} does not match /design/png/{crm|inventory}/{FILE}.png at 1440px. Open /design/html/{crm|inventory}/{FILE}.html and /design/css/uh.css and inv.css. Compare layout, spacing, font sizes, colors, radius, shadows, icons, copy and sample data section by section. Fix every difference. Port the original markup and CSS classes rather than approximating. Do not change functionality.
```

**Missing CMS control**
```
On the public page {PAGE} the section {SECTION} has text or images that cannot be edited in the CMS. Add the missing fields to its schema in 04-cms.json style, render them in the inspector, read them in the section component, and update the seed data so the existing content is kept. Nothing on the public website may be hard-coded.
```

**Cost leak**
```
Check every api function, hook and component for purchase price, landed cost, profit or margin being returned or shown for cashier and sales executive. Make src/api strip those fields for those roles, remove the columns from the UI, and confirm by logging the data each role receives.
```

**Mobile**
```
Review the public website at 390px, 820px and 1280px. Fix overflow, tap targets under 44px, header drawer, hero collage order, card grids and tables. Keep desktop unchanged.
```
