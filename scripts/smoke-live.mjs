// Checks a RUNNING server end to end (login, stock, POS, CRM hand-off, cost secrecy, uploads, CMS publish).
//   node scripts/smoke-live.mjs http://localhost:3100 admin@example.com "YourAdminPassword"
// It creates a few clearly named test records ("SMOKE-...") and leaves them in the database.
const [base = "http://localhost:3000", adminEmail, adminPassword] = process.argv.slice(2);
if (!adminEmail || !adminPassword) { console.error('Usage: node scripts/smoke-live.mjs <base-url> <admin-email> <admin-password>'); process.exit(2); }

let failures = 0;
const ok = (cond, label, detail = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${label}${!cond && detail ? "  -> " + detail : ""}`); if (!cond) failures++; };

class Client {
  cookie = "";
  async rpc(method, input) {
    const res = await fetch(`${base}/api/rpc`, { method: "POST", headers: { "Content-Type": "application/json", "X-UH-Client": "web", ...(this.cookie ? { Cookie: this.cookie } : {}) }, body: JSON.stringify({ method, input: input ?? null }) });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0].includes("uh_sid=") && set.split(";")[0] !== "uh_sid=" ? set.split(";")[0] : "";
    const body = await res.json().catch(() => ({}));
    return { status: res.status, result: body.result, error: body.error };
  }
  async call(method, input) { const r = await this.rpc(method, input); if (r.error) throw new Error(`${method}: ${r.error.code} ${r.error.message}`); return r.result; }
  async upload(fields, file, name, type) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    form.set("file", new Blob([file], { type }), name);
    const res = await fetch(`${base}/api/upload`, { method: "POST", headers: { "X-UH-Client": "web", ...(this.cookie ? { Cookie: this.cookie } : {}) }, body: form });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, result: body.result, error: body.error };
  }
  async get(path) { return fetch(`${base}${path}`, { headers: this.cookie ? { Cookie: this.cookie } : {} }); }
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const stamp = Date.now().toString(36);

const admin = new Client();
const anon = new Client();

const health = await (await fetch(`${base}/api/health`)).json();
ok(health.ok === true, "server is ready", JSON.stringify(health));

// ---- sign in ----
ok((await admin.rpc("auth.login", { email: adminEmail, password: "wrong-password-xyz" })).error?.code === "invalid_credentials", "wrong password is refused");
const login = await admin.rpc("auth.login", { email: adminEmail, password: adminPassword, remember: false });
ok(!login.error && login.result?.roles?.includes("admin"), "admin can sign in", login.error?.message);
ok(login.result?.session?.token === "", "no session token is handed to the browser");
ok((await anon.rpc("leads.list", {})).status === 401, "anonymous visitors cannot list leads");

// ---- inventory + POS ----
const meta = await admin.call("products.meta");
const category = meta.categories[0], brand = meta.brands[0], warehouse = meta.warehouses[0];
const sku = `SMOKE-${stamp}`.toUpperCase();
const created = await admin.call("products.create", {
  name: `Smoke test product ${stamp}`, sku, category_id: category.id, brand_id: brand.id, unit: "Piece", tracking: "none",
  purchase_price: 100, prices: { retail: 150, dealer: 140, project: 130 }, vat_rate: 15, opening: { [warehouse.id]: 50 },
});
ok(!!created, "product created");
const posMeta = await admin.call("pos.meta");
const product = posMeta.products.find((p) => p.sku === sku);
ok(!!product && product.stock === 50, "opening stock of 50 shows in POS", JSON.stringify(product));
const checkout = await admin.call("pos.checkout", {
  customer_id: "cus-walkin", price_list: "retail", discount: 0, warehouse_id: warehouse.id,
  lines: [{ product_id: product.id, qty: 2 }], payments: [{ method: "Cash", amount: 345 }],
});
ok(!!checkout?.number, `POS invoice created (${checkout?.number})`);
const after = (await admin.call("pos.meta")).products.find((p) => p.sku === sku);
ok(after.stock === 48, "stock dropped from 50 to 48", `stock=${after.stock}`);
const over = await admin.rpc("pos.checkout", { customer_id: "cus-walkin", price_list: "retail", discount: 0, warehouse_id: warehouse.id, lines: [{ product_id: product.id, qty: 9999 }], payments: [{ method: "Cash", amount: 1 }] });
ok(!!over.error, "selling more than the stock is refused", over.error?.message);

// ---- many cashiers at once: stock must never go below zero ----
const raceSku = `RACE-${stamp}`.toUpperCase();
await admin.call("products.create", {
  name: `Smoke race product ${stamp}`, sku: raceSku, category_id: category.id, brand_id: brand.id, unit: "Piece", tracking: "none",
  purchase_price: 10, prices: { retail: 20, dealer: 18, project: 16 }, vat_rate: 15, opening: { [warehouse.id]: 5 },
});
const raceProduct = (await admin.call("pos.meta")).products.find((p) => p.sku === raceSku);
const attempts = await Promise.all(Array.from({ length: 12 }, () => admin.rpc("pos.checkout", {
  customer_id: "cus-walkin", price_list: "retail", discount: 0, warehouse_id: warehouse.id,
  lines: [{ product_id: raceProduct.id, qty: 1 }], payments: [{ method: "Cash", amount: 23 }],
})));
const sold = attempts.filter((a) => !a.error).length;
const raceAfter = (await admin.call("pos.meta")).products.find((p) => p.sku === raceSku);
ok(sold === 5 && raceAfter.stock === 0, "12 simultaneous sales of a 5-piece stock: exactly 5 succeed, stock ends at 0", `sold=${sold} stock=${raceAfter?.stock}`);

// ---- website inquiry -> lead + task in one step ----
const inq = await anon.rpc("inquiries.submit", { name: `Smoke Visitor ${stamp}`, phone: "01700000000", email: `smoke-${stamp}@example.com`, interest: "RO plant", message: "Smoke test inquiry. Please ignore.", type: "contact", honeypot: "" });
ok(!inq.error && inq.result?.ok, "public inquiry accepted", inq.error?.message);
const leads = await admin.call("leads.list", {});
ok(JSON.stringify(leads).includes(`Smoke Visitor ${stamp}`), "the inquiry became a CRM lead");
const spam = await anon.rpc("inquiries.submit", { name: "Bot", phone: "01700000001", message: "x", type: "contact", honeypot: "gotcha" });
ok(!spam.error, "honeypot submissions are silently dropped");

// ---- roles and cost secrecy ----
const invite = await admin.call("users.invite", { email: `cashier-${stamp}@example.com`, full_name: "Smoke Cashier", roles: ["cashier"], branch_id: "br-dhk", warehouse_id: warehouse.id });
const cashier = new Client();
const cl = await cashier.rpc("auth.login", { email: `cashier-${stamp}@example.com`, password: invite.temp_password });
ok(!cl.error, "invited user can sign in with the one-time password", cl.error?.message);
const cashierPos = JSON.stringify(await cashier.call("pos.meta", {}));
ok(!cashierPos.includes("purchase_price") && !cashierPos.includes("landed"), "cashier never receives cost fields");
ok((await cashier.rpc("products.list", {})).status === 403, "cashier cannot open the product list (Inventory section is off for cashiers)");
ok((await cashier.rpc("employees.list", {})).status === 403, "cashier cannot see employees or salaries");
ok((await cashier.rpc("accounts.overview", {})).status === 403, "cashier cannot see Accounts");
ok((await cashier.rpc("leads.list", {})).status === 403, "cashier cannot open CRM leads");
ok((await cashier.rpc("users.list", {})).status === 403, "cashier cannot list users");
ok(((await admin.call("users.list")).every((u) => !("password" in u))), "password hashes never leave the server");

// ---- accounts manager sees only accounts ----
const acc = await admin.call("users.invite", { email: `acc-${stamp}@example.com`, full_name: "Smoke Accountant", roles: ["accounts"], branch_id: "br-dhk" });
const accountant = new Client();
ok(!(await accountant.rpc("auth.login", { email: `acc-${stamp}@example.com`, password: acc.temp_password })).error, "accounts manager can sign in");
const accMe = (await accountant.rpc("auth.me")).result;
ok(accMe.access.accounts === "full" && accMe.access.leads === "none" && accMe.access.inventory === "none" && accMe.access.pos === "none", "accounts manager access = Accounts only");
const ov = await accountant.rpc("accounts.overview", {});
ok(!ov.error && typeof ov.result?.sales?.net === "number", "accounts manager opens the Accounts overview", ov.error?.message);
ok((await accountant.rpc("leads.list", {})).status === 403 && (await accountant.rpc("products.list", {})).status === 403 && (await accountant.rpc("pos.meta", {})).status === 403, "accounts manager is refused CRM, Inventory and POS");
const emp = await accountant.rpc("employees.save", { full_name: `Smoke Staff ${stamp}`, phone: "01700000009", designation: "Helper", department: "Store", join_date: "2026-01-01", status: "Active", employment: "Full time", pay_method: "Cash", salary: { basic: 20000, house_rent: 8000, medical: 2000, transport: 2000, other_allowance: 0, fixed_deduction: 0 } });
ok(!emp.error && emp.result?.gross === 32000, "accounts manager adds an employee with salary", emp.error?.message);

// ---- passwords and sessions ----
const newPw = `Changed-${stamp}!`;
ok(!!(await cashier.rpc("auth.changePassword", { current: "not-my-password", next: newPw })).error, "changing a password needs the current password");
ok(!(await cashier.rpc("auth.changePassword", { current: invite.temp_password, next: newPw })).error, "user can change their own password");
ok(!(await new Client().rpc("auth.login", { email: `cashier-${stamp}@example.com`, password: newPw })).error, "the new password works");
ok(!!(await new Client().rpc("auth.login", { email: `cashier-${stamp}@example.com`, password: invite.temp_password })).error, "the old password no longer works");
const second = new Client();
await second.rpc("auth.login", { email: `cashier-${stamp}@example.com`, password: newPw });
const uid = (await admin.call("users.list")).find((u) => u.email === `cashier-${stamp}@example.com`).id;
await admin.call("users.update", { id: uid, patch: { is_active: false } });
ok((await second.rpc("products.list", {})).status === 401, "disabling a user ends their open sessions immediately");

// ---- uploads ----
const pub = await anon.upload({ bucket: "inquiry-files" }, PNG, "plan.png", "image/png");
ok(!pub.error && pub.result?.url?.startsWith("/uploads/inquiry-files/"), "visitor can attach a PNG to an inquiry", pub.error?.message);
ok((await anon.get(pub.result.url)).status === 401, "inquiry attachments are private (no session = 401)");
ok((await admin.get(pub.result.url)).status === 200, "signed-in staff can open the attachment");
const fake = await anon.upload({ bucket: "inquiry-files" }, Buffer.from("<script>alert(1)</script>"), "evil.png", "image/png");
ok(!!fake.error, "a file that is not really a PNG is refused", fake.error?.message);
const asAnonCms = await anon.upload({ bucket: "cms-media", alt: "x" }, PNG, "a.png", "image/png");
ok(asAnonCms.status === 401, "visitors cannot upload to the CMS library");
const cmsUp = await admin.upload({ bucket: "cms-media", alt: "Smoke image", width: "1", height: "1" }, PNG, "smoke.png", "image/png");
ok(!cmsUp.error && cmsUp.result?.url, "admin uploads a CMS image", cmsUp.error?.message);
const img = await anon.get(cmsUp.result.url);
ok(img.status === 200 && (img.headers.get("content-type") || "").startsWith("image/png"), "CMS images are public with the right type");
const removed = await admin.rpc("media.remove", { id: cmsUp.result.id });
ok(!removed.error, "unused CMS image can be deleted", removed.error?.message);
ok((await anon.get(cmsUp.result.url)).status === 404, "deleted file is gone from the disk");

// ---- CMS draft + publish ----
const pages = await admin.call("cms.listPages", {});
const about = pages.find((p) => p.slug === "/about") ?? pages[1];
const detail = await admin.call("cms.getPage", { id: about.id });
const sections = detail.draft?.sections ?? [];
ok(Array.isArray(sections) && sections.length > 0, "CMS page loads with sections");
const published = await admin.rpc("cms.publishPage", { page_id: about.id, note: "smoke test" });
ok(!published.error, "page can be published", published.error?.message);
const pubPage = await anon.call("cms.getPublishedPage", { slug: about.slug });
ok(pubPage?.page?.slug === about.slug, "public site serves the published page");

// ---- sign out ----
await admin.rpc("auth.logout");
ok((await admin.rpc("auth.me")).result === null, "sign out ends the session");

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
