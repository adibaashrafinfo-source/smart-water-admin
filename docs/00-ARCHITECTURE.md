# 00 · Architecture: frontend first, mock data, MySQL later

**This file overrides every other document.** If any file mentions Supabase, Lovable Cloud, Postgres, SQL, RLS, RPC, Edge Function, storage bucket, trigger, pg_cron or `supabase.*`, ignore that wording and use the mapping in section 4. The screens, fields, numbers and rules in those documents are still correct.

## 1. Decision

- Phase 1 (now, Lovable): **frontend only**. No Supabase, no Lovable Cloud, no third-party service, no external API key, no Edge Function. Everything runs in the browser with realistic demo data, so the client can click through the whole product.
- Phase 2 (later, by the agency): the agency creates a **MySQL database on cPanel** and a small backend (PHP or Node) there. Only the data layer is swapped. No screen is rebuilt.
- Hosting: static build uploaded to cPanel `public_html`.

## 2. Rules for Lovable (hard)

1. Do not connect Supabase or enable Lovable Cloud. Do not add `@supabase/supabase-js`. Do not create `.env` secrets, serverless functions or database migrations.
2. React components never read mock data, localStorage or IndexedDB directly. They call hooks (TanStack Query) that call `src/api/*`. This is the seam for Phase 2.
3. `src/api/index.ts` exports the API object. Phase 1 implementation lives in `src/api/mock/*`. Phase 2 will add `src/api/http/*` and switch one import (`VITE_API_MODE=mock|http`, default `mock`).
4. Every function in `docs/08-api-contract.json` exists in `src/api/` with the same name, input and output, is `async`, and waits 150 to 400 ms (simulated latency) so loading states are real.
5. Business rules are **pure TypeScript functions** in `src/lib/rules/` (money and lakh format, posTotals, quotationTotals, landedCost, weightedAverageCost, numbering, stockCheck, priceFloor, discountApproval, nextDueDate). Add Vitest tests that reproduce the reference numbers in section 6.
6. Types come from `docs/07-types.ts`. Copy it to `src/api/types.ts`. Field names stay `snake_case` so a MySQL API can return the same JSON.
7. Never hard-code content in components. All website text and images come from the CMS data (section 5).

## 3. Folder layout

```
src/
  api/
    index.ts            exports `api` (mock now, http later)
    types.ts            from docs/07-types.ts
    contract.ts         TypeScript interface of every API function (from 08-api-contract.json)
    mock/
      db.ts             MockDB: load/save to localStorage (key uh_mockdb_v1), reset, export/import JSON
      blobs.ts          IndexedDB store for uploaded images and files (key = media id)
      session.ts        mock auth session
      seed/             seed data files (one per domain) built from the docs and the design screens
      cms.ts crm.ts inventory.ts pos.ts auth.ts media.ts inquiries.ts reports.ts
  lib/rules/            pure business rules + tests
  lib/pdf/              jsPDF generators (invoice, quotation, reports)
  content/default-site.json   copy of docs/03-website.json (first seed of the CMS)
  hooks/                useAuth, useApi hooks (TanStack Query)
  components/ pages/ styles/
public/
  .htaccess             SPA fallback for cPanel (section 7)
  robots.txt  sitemap.xml
```

## 4. Mapping: old wording → Phase 1 implementation

| Wording in the docs | Phase 1 (build this) | Phase 2 (later) |
|---|---|---|
| Supabase Auth, email+password | Mock login against `users` in MockDB, 8 demo accounts, session in localStorage. Login page shows demo account chips that fill the form. | Server session or JWT, hashed passwords |
| `user_roles`, `has_role()`, `canSeeCost()` | `session.roles`; helpers `hasRole()`, `hasAny()`, `canSeeCost()` from the `role_permissions` seed | Same checks on the server |
| RLS, row ownership (sales executive sees only own leads) | The mock data layer filters rows by role and owner inside each `api` function, never in the component | Server-side filtering |
| Cost secrecy (`product_costs`, `sale_item_costs`, `products_public`, `products_with_cost`) | Keep cost data in separate collections. `api.products.list()` returns products **without** cost fields unless `canSeeCost(role)`. The UI never receives cost for cashier and sales executive. | Separate tables + API projection |
| RPC functions (`pos_checkout`, `receive_goods`, ...) | `api.pos.checkout()`, `api.purchases.receiveGoods()`, ... (names in 08). Each one runs the pure rule functions and updates MockDB in one synchronous transaction (all or nothing). | REST endpoints, DB transaction |
| Views (`stock_levels`, `stock_status`, `customer_balances`, `public_pages`, `public_settings`, `public_catalog_products`, `crm_dashboard`, `inventory_dashboard`) | Selector functions computed from MockDB inside `api` | SQL views or queries |
| Triggers (`inquiry_to_lead`, quotation recalculation, landed cost spread, equipment next due date, audit log) | Plain functions called inside the matching `api` function (for example `api.inquiries.submit()` also creates the lead and the follow-up task) | DB triggers or server code |
| Edge Function `submit-inquiry` | `api.inquiries.submit()`; honeypot and rate limit (5 per phone or email per hour) checked in the function | PHP/Node endpoint |
| Edge Function `invite-user`, `seed-demo-users` | `api.users.invite()` creates a mock user and shows a one-time temporary password. Demo users are part of the seed. | Server endpoint, invite email |
| Email sending (quotation, invoice) | Open `mailto:` with prefilled subject and body. Show note "Automatic email needs the backend". WhatsApp keeps working through `wa.me` links. | SMTP from the server |
| Storage buckets `cms-media`, `product-images`, `documents`, `inquiry-files` | `api.media.upload(file, {bucket})` compresses in the browser, stores the Blob in IndexedDB, returns `{id, url}`. `<Image>` resolves the url. Seed images are generated once and stored the same way. | Files in cPanel `/uploads`, URLs in MySQL |
| `pg_cron`, daily reminders | `api.crm.generateReminders()` runs (idempotent) when the CRM dashboard loads | cPanel cron |
| Postgres sequences, gapless numbering | `nextDocNumber(kind)` in the rules layer, counter stored in MockDB | Atomic DB counter |
| Public share pages `/q/:token`, `/i/:token` | Look the token up in MockDB (works in the same browser only) | Public API endpoint |
| `cms_publish_page`, `cms_restore_version` | Same logic on MockDB: draft sections, `published_snapshot`, last 20 versions | Same, in MySQL |
| `audit_log` | Written by the `api` functions on price, cost, role, delete and publish changes | Same |
| `demo_wipe()` / "Wipe demo data" | Settings button "Reset demo data" restores the seed. Also "Export data (JSON)" and "Import data (JSON)". | Not needed |

## 5. CMS in Phase 1

- Exactly as designed (04-cms.json): pages, sections, inspector, media library, header and footer, site settings, collections, inquiries, draft and publish, versions.
- Storage is MockDB. The public website reads **only the published snapshot** through `api.cms.getPublishedPage(slug)`, `api.cms.getPublishedSettings()` and `api.catalog.*`. Draft edits never reach the public site.
- First load: if MockDB is empty, seed it from `src/content/default-site.json` and the seed files, then publish everything. No manual "Seed" button is needed (keep one in Settings for reset).
- Limitation to show in Settings > About: data lives in this browser until Phase 2.
- Demo images: generate each from its `image_prompt` with Lovable image generation and store as files in `public/demo/` (committed to the repo, so they survive for every visitor). If generation is not possible, use the `DemoImage` brand placeholder. Images that admins upload later go to IndexedDB.

## 6. Reference numbers the rules must reproduce (Vitest)

- Landed cost: 20 x 36,000 = 7,20,000 + 50,000 extra = 7,70,000 → purchase price 38,500, add-on 2,500 per piece.
- POS bill: cartridge 20 x 260, cation resin 4 x 8,200, UV lamp 2 x 3,900, antiscalant 1 x 10,200 = subtotal 56,000. Discount 2,000, taxable 54,000, VAT 15% = 8,100, total 62,100, cost 41,800, profit 12,200 (22.6%).
- Quotation QT-2026-0148 v2: subtotal 27,86,000, discount 5% = 1,39,300, VAT 3,97,005, total 30,43,705. Discount above 5% needs manager approval.
- Rules: price floor (`min_price`), walk-in sale must be paid in full, stock cannot go below zero, weighted-average cost, `INV-YYYY-NNNN` gapless numbering, split payment cannot exceed the total.

## 7. cPanel deployment (static)

- Build with `npm run build`, upload the content of `dist/` into `public_html` (or a subfolder with `base` set in `vite.config.ts`).
- SPA fallback, file `public/.htaccess`:

```
<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteRule ^index\.html$ - [L]
  RewriteCond %{REQUEST_FILENAME} !-f
  RewriteCond %{REQUEST_FILENAME} !-d
  RewriteRule . /index.html [L]
</IfModule>
```
- `sitemap.xml` and `robots.txt` are static files in `public/` (generate sitemap from default-site.json with a small `scripts/sitemap.mjs` run before build). `robots.txt` blocks `/admin`.
- No server code, no environment variables needed in Phase 1.

## 8. Phase 2 (implemented: see docs/10-CPANEL-DEPLOY.md)

Phase 2 was built as a Node + MySQL server (`server/`) that runs the same business logic against a MySQL database on cPanel, with files in `storage/uploads`. The outline below is the original plan; the normalised table design in `reference/postgres` is still the target if the data ever moves to one table per entity.

1. Agency creates the MySQL 8 database (utf8mb4) on cPanel from `docs/07-data-model.json` and `reference/postgres/schema.sql`.
2. Backend (PHP or Node) implements the endpoints in `docs/08-api-contract.json` with the same JSON shapes, real login, role checks, cost projection, DB transactions for checkout and receive goods, file uploads, SMTP.
3. Frontend: add `src/api/http/*`, set `VITE_API_MODE=http` and `VITE_API_BASE_URL`. Screens stay unchanged.
