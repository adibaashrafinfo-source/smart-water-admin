# 10 · Deploy on cPanel with a real MySQL database

This is the Phase 2 build described in `00-ARCHITECTURE.md`: the same screens, but every record is saved in a **MySQL database on your own hosting**, and every uploaded image or file is stored in a folder on the same hosting. No third-party database, storage or API is used.

```
Browser ──► your domain ──► cPanel "Node.js App" (app.js)
                                │  serves the website + admin (public/)
                                │  /api/rpc, /api/upload  → business rules (same code as the demo)
                                ├──► MySQL database (cPanel > MySQL Databases)   ← all records
                                └──► storage/uploads/ folder                      ← all images and files
```

## 1. What you need

- A cPanel plan that has **Setup Node.js App** (Software section) and **MySQL Databases**. Node 18 or newer (20 or 22 recommended).
- The release zip `smart-water-cpanel.zip` (see section 2).
- A domain (or sub-domain) pointing at the hosting, with HTTPS (AutoSSL in cPanel is enough).

## 2. Get the release zip

**Option A: GitHub (no tools needed on your computer).** Open the repository on GitHub → **Actions** → **Build cPanel release** → **Run workflow**. When it finishes, open the run and download the artifact `smart-water-cpanel`. Unzip it once: inside is `smart-water-cpanel.zip`.

**Option B: build it yourself** (needs Node 20+ on your computer):

```bash
npm install
npm run build:cpanel
```

This creates `smart-water-cpanel.zip` in the project folder. It contains `app.js` (the server), `package.json`, `.env.example` and the `public/` folder (the website and admin app).

## 3. Create the database (cPanel > MySQL Databases)

1. **Create New Database**, for example `uhdb`. cPanel adds your account prefix, so the real name is like `cpuser_uhdb`.
2. **Add New User**, for example `uhuser`, with a long generated password. The real name is like `cpuser_uhuser`.
3. **Add User To Database** → choose the user and the database → tick **ALL PRIVILEGES** → Make Changes.

Write down: database name, user name, password. Host is `localhost` on almost every cPanel host.

## 4. Create the Node.js app (cPanel > Setup Node.js App)

1. **Create Application**.
2. Node.js version: 20 or 22. Application mode: **Production**.
3. **Application root**: a folder *outside* `public_html`, for example `uhtechnology`.
4. **Application URL**: your domain (or the sub-domain you want).
5. **Application startup file**: `app.js`.
6. Under **Environment variables** add:

| Name | Value |
|---|---|
| `DB_HOST` | `localhost` |
| `DB_NAME` | `cpuser_uhdb` (your real database name) |
| `DB_USER` | `cpuser_uhuser` (your real user name) |
| `DB_PASS` | the database password |
| `ADMIN_EMAIL` | the email you will sign in with |
| `ADMIN_PASSWORD` | a long password (8+ characters) |
| `ADMIN_NAME` | your name |
| `PUBLIC_URL` | `https://www.yourdomain.com` (used in sitemap.xml) |
| `SEED_MODE` | `clean` (your own empty data) or `demo` (sample customers, products and sales) |

7. Click **Create**. Do not click *Run NPM Install*: nothing needs installing.

## 5. Upload the files

1. cPanel **File Manager** → open the application root folder (`uhtechnology`).
2. **Upload** `smart-water-cpanel.zip`, then right-click it → **Extract**.
3. Check that `app.js` and the `public` folder are directly inside the application root (not inside another folder). Delete the zip.
4. Back in **Setup Node.js App**, click **Restart**.

## 6. First start

Open `https://yourdomain.com/api/health`. You should see `{"ok":true,"phase":"ready"...}`. On the very first start the server creates all tables, loads the website content and creates your administrator (this takes a few seconds). If `phase` is something else, see section 9.

Then open `https://yourdomain.com/admin/login`, sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, open the avatar menu → **My profile** → change the password. After the first start you can delete `ADMIN_PASSWORD` from the environment variables.

`SEED_MODE=clean` gives you the website, price lists, roles, CRM master lists and one administrator, and no customers, products or sales. Add your users in **Settings → Users and roles**.

## 6b. Who can open what (roles and sections)

**Settings → Roles & Permissions** shows one row per section (Leads, Customers, Quotations, Surveys & projects, Service, Sales reports, Inventory, POS, Accounts, Employees & salary, Website, Users & settings) and one column per role. Pick **Full**, **Own only**, **View only** or **No access** for each box.

- **No access** removes the section from the person's menu and dashboard, and the server refuses the calls. A Sales Manager set to *POS only* lands on POS and sees nothing else.
- **Full** gives a role work it did not do before (for example Full POS for a Sales Manager; that user also needs a warehouse in Settings → Users).
- **View only / Own only** keep what the role already does in that section.
- Changes work the next time the person opens or refreshes the page.

The **Accounts Manager** role sees only the **Accounts** section: overview (sales, profit, expenses, money received, dues), Sales & Profit report, Expenses, Money in/out, Who owes whom, Salary sheet and Employees. Employees and salaries are visible only to Admin and Accounts Manager.

**Salary sheet:** Employees (add everyone once, with salary) → Accounts → Salary sheet → *Create salary sheet* for the month → type bonus, overtime, absent days, advance → *Approve* → *Mark as paid*. Paying adds one "Salary" expense, so Accounts profit includes it. One absent day cuts one thirtieth of the monthly salary. Print or download the sheet for Excel.

**Project commission:** Admin only. When creating a project (or later, on the project's *Commission* card) choose the employees who earn commission and the % of the project **profit** (project value minus costs). Costs are the materials issued from stock plus costs you add on the project's *Project costing* card (transport, labour, site expenses). The money is waiting until the project is completed (last stage, Handover). After that, the next salary sheet you create shows it in the *Project commission* column with the project name. Use *Skip* to leave one out of this month (it stays waiting) and *Add back* to return it. When the sheet is marked paid, the commission is marked paid and never repeats. Accounts Manager can see it on the sheet; other roles cannot see commission.

**Staff advance:** Employees → *Give advance*. It is recorded as an expense ("Staff advance"). When you create the month's salary sheet the advance balance is filled in the *Advance back* column; change it to take back only a part. Paying the sheet reduces the advance balance. **Employee files:** in the employee form attach Photo, CV, NID and Certificates (PDF or picture, up to 10 MB each; stored privately on your hosting).

**Customer dues (Inventory → Customer Dues):** a POS sale to a named customer can be *Due / part payment* with a next payment date. The page lists each customer's unpaid bills, takes full or part payment (Cash, Bank transfer, bKash, Nagad) and a new next-payment date. The admin gets a notification 3 days before a due date and again when overdue. One mobile number can belong to one customer only. Admin and managers can change the VAT % on a sale at POS; cashiers use the default.

**Project payments:** on a project, *Receive payment* takes a full or part payment (Cash, Bank transfer, bKash, Nagad, Rocket) and fills the payment steps in order. **Goods receiving:** attach the supplier invoice or challan when saving a receiving.

## 6c. Procurement (buying and imports)

The **Procurement** menu (store manager and admin; engineers can only raise requests) covers the whole buying chain:

1. **Purchase Requests**: anyone who needs items writes a request ("fill from low stock" helps). A store manager or admin approves it, then the buyer makes the purchase order from it.
2. **Purchase Orders**: orders above **BDT 50,000** (change it on the Procurement overview) wait for an **admin's approval**. Until approved they cannot be shipped, received or paid. Orders raised by an admin are approved automatically.
3. **Import Shipments**: for each imported order enter the LC (number, bank, expiry), shipping papers (invoice, BL, vessel, ports, ETA) and costs (freight, duty, VAT/AIT, C&F, transport). Move the stage: LC opened → Shipped → Arrived at port → Customs clearing → Released → Delivered. The purchase order follows the stage, the costs are added to the true (landed) purchase price, and late ETAs or LCs about to expire show in red.
4. **Goods Receiving**: pick the order that arrived, type the quantity, save. Stock goes up and a GRN number is made. Items with serial numbers or batches are received from Purchase Orders.
5. **Suppliers**: contact, credit days, bank details, rating, how much was bought and what is still owed.

RFQs (asking several suppliers for prices and comparing) are planned for later. The Accounts Manager role does not see Procurement by default; give it in Roles & Permissions if needed.

## 7. Check everything works (optional but recommended)

From a computer with Node 18+ and this repository:

```bash
node scripts/smoke-live.mjs https://yourdomain.com you@example.com "YourAdminPassword"
```

It signs in, sells a test product, checks that stock cannot go below zero, sends a website inquiry that must become a CRM lead, checks that a cashier never sees cost prices, uploads and deletes an image, and publishes a page. Test records are named `SMOKE-…`; delete them from Products afterwards (or run it only before you enter real data).

## 8. Everyday operation

**Backups.** Use cPanel **Backup** (or phpMyAdmin → Export) for the database, and also copy the `storage/uploads` folder inside the application root. Both together are the whole system. Settings → Data backup also downloads a JSON copy of all records (without passwords).

**Updating the site later.** Build or download a new zip, upload it into the application root and extract it over the old files (choose *overwrite*). Keep `storage/` and `.env` as they are. Click **Restart**. New tables are created automatically.

**Forgot the admin password.** In cPanel **Terminal** (or SSH), enter the virtual environment shown at the top of the Node.js App page, then:

```bash
cd ~/uhtechnology
node app.js --reset-password you@example.com "NewLongPassword"
```

Other users can be reset by an admin: Settings → Users → **Reset**.

**Check the connection.** `node app.js --check` lists the tables and row counts.

**Where are the logs?** Usually `stderr.log` in the application root (cPanel/Passenger writes it; also see cPanel > Errors). Open it when the health page reports a problem.

## 9. Troubleshooting

| What you see | What it means |
|---|---|
| `/api/health` → `phase: needs_config` | `DB_NAME` or `DB_USER` is missing. Add the environment variables and restart. |
| `phase: error`, "Cannot reach the database" | Wrong `DB_HOST/DB_NAME/DB_USER/DB_PASS`, or the user was not added to the database (step 3.3). The server retries every 15 seconds. |
| `phase: needs_admin` | First start without `ADMIN_EMAIL` / `ADMIN_PASSWORD` (8+ characters). Add them and restart. |
| White page or 503 right after upload | Click **Restart** in Setup Node.js App; check that `app.js` is directly in the application root. |
| "Too many connections" | Your plan allows very few MySQL connections. Keep one app running; ask the host to raise `max_user_connections`. |
| Images do not show after moving the site | Copy the `storage/uploads` folder together with the database. |
| You edited a table by hand in phpMyAdmin and the site shows old data | Run `UPDATE uh_meta SET v = v + 1 WHERE k = 'version';` so the server reloads. |

## 10. How the data is stored

Each list in the system is one table with the prefix `uh_`: `uh_users`, `uh_products`, `uh_stock_movements`, `uh_sales_invoices`, `uh_crm_leads`, `uh_cms__pages`, … Each row has a key (`pk`), a sort number (`seq`) and the record as JSON (`data`), so phpMyAdmin shows readable records and exports work normally. Settings and counters are in `uh_kv`; login sessions are in `uh_sessions` (only hashes of the session keys); `uh_meta` holds a version number that goes up with every saved change.

Every request that changes data is saved in **one MySQL transaction** (all or nothing), requests are processed one at a time, and a MySQL lock keeps several server processes from writing at once. Tested: 20 simultaneous sales of 7 pieces across two server processes sold exactly 7.

Passwords are stored with scrypt. Session keys are random, kept in an HttpOnly cookie and stored hashed. Cost prices and profit are removed from API responses for roles that must not see them (not only hidden on screen). Uploaded files are checked by their real content, renamed to random names, and the private ones (documents, inquiry attachments) are served only to signed-in staff.

## 11. Known limits of this version

- **Email.** The server does not send email. Quotation and invoice emails still open the user's mail app (`mailto:`); WhatsApp links work as before. Add SMTP later in `server/`.
- **Password reset by email** is not available. An admin resets passwords (see above).
- **Search-engine view.** Pages render in the browser from CMS content (same as before); `sitemap.xml` and `robots.txt` are generated by the server from the live database.
- **Size.** Each saved change compares all records in memory. That is instant for a business with tens of thousands of records; if the system grows far beyond that, the server should be changed to write per-table.
- **Import/Reset demo data** are disabled on the live server on purpose.

## 12. For developers

- Lovable and the browser demo keep working: the default `VITE_API_MODE=mock` build is unchanged. `npm run build:cpanel` builds with `VITE_API_MODE=http` and **leaves the demo data and demo logic out of the browser bundle** (`vite.cpanel.config.ts`).
- `server/` is the backend. It imports the business logic in `src/api/mock/*` and runs it on the server (`server/db-runtime.ts` loads the data from MySQL, runs the call, writes the changed rows back). Rules in `src/lib/rules/*` are shared and tested.
- `src/api/http/*` is the browser client: `api.group.fn(input)` → `POST /api/rpc`.
- Run locally: start MariaDB/MySQL, then `npm run build:cpanel` and
  `DB_HOST=127.0.0.1 DB_NAME=… DB_USER=… DB_PASS=… ADMIN_EMAIL=… ADMIN_PASSWORD=… PORT=3100 COOKIE_SECURE=false node release/app.js`.
- Tests: `npm test` (all business rules), `npm run typecheck:server`, and the MySQL round-trip test with
  `UH_TEST_DB_NAME=… UH_TEST_DB_USER=… UH_TEST_DB_PASS=… npx vitest run server/store.int.test.ts` (use an empty database).
