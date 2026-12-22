// CRM demo seed (Prompt 10), from docs/05-crm.json. Dates are relative to "now" so chips stay meaningful.
import type { CrmLeads, CrmTasks, CrmActivities } from "../../types";

export type CrmLead = CrmLeads;
export interface CrmProfile { customer_id: string; industry: string; branch_id: string; owner_id: string; status: "Active" | "Prospect" | "Inactive"; prior_value: number; is_demo?: boolean }
export interface CrmContact { id: string; customer_id: string; name: string; title: string; phone?: string | undefined; email?: string | undefined; is_primary?: boolean | undefined }
export interface CrmEquipment { id: string; customer_id: string; name: string; note: string; installed_on?: string | undefined; next_due_on?: string | undefined; task_title?: string | undefined; last_changed_on?: string | undefined; every_months?: number | undefined; product_sku?: string | undefined; qty?: number | undefined }
export interface CrmAmc { id: string; customer_id: string; title: string; ends_on: string; value: number; equipment?: string | undefined; starts_on?: string | undefined; visits?: number | undefined; renew_days?: number | undefined; terms_url?: string | undefined; status?: "Active" | "Draft" | undefined }
export interface CrmDoc { id: string; customer_id: string; name: string; url?: string | undefined; at: string; by_name: string }
export interface CrmQuoteRef { id: string; number: string; version: number; customer_id: string; total: number; status: "Sent" | "Draft" | "Approved" | "Lost"; sent_at: string }

const DAY = 86400000;
const at = (days: number, h = 11, m = 0) => { const d = new Date(Date.now() + days * DAY); d.setHours(h, m, 0, 0); return d.toISOString(); };
const L = 100000;

/** Extra customers that exist only in CRM so far (also usable at POS). */
export const CRM_CUSTOMERS = [
  { id: "cus-citycare", name: "City Care Hospital", city: "Dhaka", address: "Dhanmondi, Dhaka", customer_type: "Corporate" as const, credit_limit: 500000, owner_id: "u-eng" },
  { id: "cus-sunrisebev", name: "Sunrise Beverage Co.", city: "Dhaka", address: "Tejgaon, Dhaka", customer_type: "Corporate" as const, credit_limit: 800000, owner_id: "u-sm" },
  { id: "cus-riverapts", name: "Riverside Apartments", city: "Dhaka", address: "Uttara, Dhaka", customer_type: "Corporate" as const, credit_limit: 0, owner_id: "u-eng" },
  { id: "cus-palmgarden", name: "Palm Garden Resort", city: "Chattogram", address: "Patenga, Chattogram", customer_type: "Corporate" as const, credit_limit: 300000, owner_id: "u-se" },
];

export function buildCrmSeed() {
  const lead = (id: string, company: string, interest: string, source: string, owner: string, value: number, stage: CrmLead["stage"], next: number | undefined, branch = "br-dhk", extra: Partial<CrmLead> = {}): CrmLead => ({
    id, company, product_interest: interest, source, owner_id: owner, expected_value: value, stage, branch_id: branch,
    next_followup_at: next === undefined ? undefined : at(next, 10, 30), phone: "01XXX-XXXXXX", is_demo: true, created_at: at(-((id.charCodeAt(id.length - 1) % 20) + 2)), updated_at: at(-1), ...extra,
  } as CrmLead);
  const leads: CrmLead[] = [
    lead("ld-lakeview", "Lakeview School", "Iron Removal Plant", "Facebook ads", "u-se", 18 * L, "New", 0, "br-ctg", { expected_capacity: "IRP, 20 m³/hr", contact_person: "Mr. Hasan" }),
    lead("ld-riverapts", "Riverside Apartments", "Water softener", "Website", "u-eng", 9 * L, "New", 1),
    lead("ld-delta", "Delta Foods", "RO plant", "WhatsApp", "u-sm", 24 * L, "New", 3),
    lead("ld-apex", "Apex Textile Ltd.", "ETP 300 m³/day", "Website", "u-se", 62 * L, "Contacted", -2, "br-ctg", { customer_id: "cus-apex", expected_capacity: "ETP, 300 m³/day" }),
    lead("ld-citycare", "City Care Hospital", "STP + RO", "Referral", "u-eng", 48 * L, "Contacted", 2, "br-dhk", { customer_id: "cus-citycare" }),
    lead("ld-bluelagoon", "Blue Lagoon Resort", "Swimming pool plant", "WhatsApp", "u-eng", 35 * L, "Site survey", 3, "br-dhk", { customer_id: "cus-bluelagoon", next_label: "Visit Wed" }),
    lead("ld-greenfield", "Greenfield Pharma Ltd.", "Pharma water system", "Exhibition", "u-sm", 85 * L, "Site survey", 2, "br-dhk", { customer_id: "cus-greenfield", next_label: "Report pending" }),
    lead("ld-sunrise", "Sunrise Beverage Co.", "RO + bottling line", "Referral", "u-sm", 120 * L, "Quotation sent", 1, "br-dhk", { customer_id: "cus-sunrisebev", next_label: "Follow up" }),
    lead("ld-hillview", "Hillview Hotel", "Water treatment", "Website", "u-eng", 28 * L, "Quotation sent", 5, "br-ctg", { customer_id: "cus-hillview" }),
    lead("ld-meghna", "Meghna Steel Works", "DM plant, boiler", "Exhibition", "u-eng", 74 * L, "Negotiation", 4, "br-dhk", { customer_id: "cus-meghna", next_label: "Close this week" }),
    lead("ld-palm", "Palm Garden Resort", "STP", "Referral", "u-se", 31 * L, "Negotiation", 2, "br-ctg", { customer_id: "cus-palmgarden" }),
  ];
  // Won history (6 months) and recent losses, so KPIs and the revenue chart have data.
  const wonPlan: [number, number[]][] = [[0, [32, 24, 22, 18, 16, 12]], [1, [40, 30, 25]], [2, [35, 25, 35]], [3, [30, 25, 15]], [4, [40, 30, 20]], [5, [30, 20, 10]]];
  const names = ["Karnaphuli Paper", "Orion Dyeing", "Rupsha Fish", "Padma Hatchery", "Jamuna Hotel", "Star Ceramics", "Metro Clinic", "Bay Leather", "Nova Pharma", "Sea Breeze Hotel", "Royal Foods", "Prime Textiles", "Golden Agro", "Lotus Spa", "Square Dairy", "Eastern Rolls", "Asia Beverage", "Bengal Poultry", "Cox Inn", "Tiger Feed", "Unity Chemicals"];
  let k = 0;
  for (const [mo, vals] of wonPlan) for (const v of vals) {
    const when = mo === 0 ? at(-(3 + k % 20)) : (() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() - mo, 6 + (k % 18), 12).toISOString(); })();
    leads.push(lead(`ld-won-${k}`, names[k % names.length]!, ["Industrial RO plant", "ETP / STP", "DM plant", "Swimming pool", "Iron removal plant"][k % 5]!, ["Website", "WhatsApp", "Referral", "Facebook ads", "Walk-in"][k % 5]!, ["u-sm", "u-se", "u-eng"][k % 3]!, v * L, "Won", undefined, k % 2 ? "br-ctg" : "br-dhk", { won_at: when, stage_changed_at: when, created_at: at(-(mo * 30 + 40)) }));
    k++;
  }
  ([["Price", -6], ["Price", -12], ["Competitor", -20]] as const).forEach(([reason, d], i) =>
    leads.push(lead(`ld-lost-${i}`, ["Shapla Hotel", "Green Valley School", "Matrix Garments"][i]!, "Industrial RO plant", ["Website", "Facebook ads", "Phone"][i]!, "u-se", [14, 9, 22][i]! * L, "Lost", undefined, "br-ctg", { lost_reason: reason, lost_at: at(d), stage_changed_at: at(d) })));

  const profiles: CrmProfile[] = [
    ["cus-greenfield", "Pharmaceutical", "br-dhk", "u-sm", 23_100_000],
    ["cus-apex", "Textile", "br-ctg", "u-se", 1_200_000],
    ["cus-hillview", "Hospitality", "br-ctg", "u-se", 600_000],
    ["cus-riverside", "Dealer", "br-ctg", "u-se", 0],
    ["cus-meghna", "Steel", "br-dhk", "u-sm", 3_500_000],
    ["cus-bluelagoon", "Hospitality", "br-dhk", "u-eng", 0],
    ["cus-delta", "Food processing", "br-dhk", "u-sm", 900_000],
    ["cus-sunrise", "Healthcare", "br-ctg", "u-se", 1_800_000],
    ["cus-citycare", "Healthcare", "br-dhk", "u-eng", 4_200_000],
    ["cus-sunrisebev", "Beverage", "br-dhk", "u-sm", 2_600_000],
    ["cus-riverapts", "Real estate", "br-dhk", "u-eng", 700_000],
    ["cus-palmgarden", "Hospitality", "br-ctg", "u-se", 0],
  ].map(([customer_id, industry, branch_id, owner_id, prior_value]) => ({ customer_id: customer_id as string, industry: industry as string, branch_id: branch_id as string, owner_id: owner_id as string, prior_value: prior_value as number, status: (prior_value as number) > 0 ? "Active" as const : "Prospect" as const, is_demo: true }));

  const contacts: CrmContact[] = [
    { id: "ct-1", customer_id: "cus-greenfield", name: "Mr. Rahman", title: "Plant Manager", is_primary: true, phone: "01XXX-XXXXXX" },
    { id: "ct-2", customer_id: "cus-greenfield", name: "Ms. Parveen", title: "Purchase Officer" },
    { id: "ct-3", customer_id: "cus-greenfield", name: "Mr. Anwar", title: "Accounts" },
    { id: "ct-4", customer_id: "cus-apex", name: "Mr. Karim", title: "GM, Operations", is_primary: true },
    { id: "ct-5", customer_id: "cus-citycare", name: "Dr. Selina", title: "Facility Head", is_primary: true },
    { id: "ct-6", customer_id: "cus-meghna", name: "Mr. Faruk", title: "Chief Engineer", is_primary: true },
    { id: "ct-7", customer_id: "cus-sunrisebev", name: "Mr. Jamil", title: "Production Manager", is_primary: true },
    { id: "ct-8", customer_id: "cus-hillview", name: "Ms. Lina", title: "Chief Engineer", is_primary: true },
  ];
  const equipment: CrmEquipment[] = [
    { id: "eq-1", customer_id: "cus-greenfield", name: "RO plant, 5 m³/hr", note: "Commissioned last year · warranty active", installed_on: at(-400) },
    { id: "eq-2", customer_id: "cus-greenfield", name: "8\" membranes ×6 (Toray)", note: "Replacement", next_due_on: at(9), task_title: "Membrane replacement" },
    { id: "eq-3", customer_id: "cus-greenfield", name: "Cartridge filters 5 micron", note: "Last changed 4 months ago", next_due_on: at(45), task_title: "Cartridge filter change" },
    { id: "eq-4", customer_id: "cus-riverapts", name: "Softener resin bed", note: "Regeneration check", next_due_on: at(20), task_title: "Resin regeneration check" },
    { id: "eq-5", customer_id: "cus-sunrisebev", name: "Cartridge filters 1 micron", note: "Bottling line pre-filter", next_due_on: at(24), task_title: "Cartridge filter change" },
    { id: "eq-6", customer_id: "cus-citycare", name: "STP, 50 m³/day", note: "Under AMC", installed_on: at(-700) },
  ];
  const amc: CrmAmc[] = [
    { id: "amc-1", customer_id: "cus-citycare", title: "AMC renewal", ends_on: at(12), value: 180000 },
    { id: "amc-2", customer_id: "cus-greenfield", title: "AMC renewal", ends_on: at(200), value: 240000 },
    { id: "amc-3", customer_id: "cus-meghna", title: "AMC renewal", ends_on: at(27), value: 150000 },
  ];
  const docs: CrmDoc[] = [
    { id: "doc-1", customer_id: "cus-greenfield", name: "Survey report.pdf", at: at(-12), by_name: "Nusrat Jahan" },
    { id: "doc-2", customer_id: "cus-greenfield", name: "Quotation QT-2026-0148 v2.pdf", at: at(-1, 16, 10), by_name: "Tanvir Ahmed" },
    { id: "doc-3", customer_id: "cus-greenfield", name: "AMC agreement.pdf", at: at(-380), by_name: "Admin" },
  ];
  const quotes: CrmQuoteRef[] = [
    { id: "qr-0148", number: "QT-2026-0148", version: 2, customer_id: "cus-greenfield", total: 3_043_705, status: "Sent", sent_at: at(-1, 16, 10) },
    { id: "qr-0150", number: "QT-2026-0150", version: 1, customer_id: "cus-sunrisebev", total: 12_000_000, status: "Sent", sent_at: at(-4) },
    { id: "qr-0151", number: "QT-2026-0151", version: 1, customer_id: "cus-hillview", total: 2_800_000, status: "Sent", sent_at: at(-3) },
    { id: "qr-0147", number: "QT-2026-0147", version: 3, customer_id: "cus-meghna", total: 7_400_000, status: "Sent", sent_at: at(-6) },
  ];
  const activities: CrmActivities[] = [
    { id: "ac-1", customer_id: "cus-greenfield", type: "call", title: "Call with Mr. Rahman (Plant Manager)", body: "Asked for 2 brand options on membranes. Wants delivery in 35 days.", occurred_at: at(0, 10, 30), user_id: "u-sm" },
    { id: "ac-2", customer_id: "cus-greenfield", type: "email", title: "Quotation QT-2026-0148 v2 sent", outcome: "BDT 30.43 L · opened by customer", occurred_at: at(-1, 16, 10), user_id: "u-sm" },
    { id: "ac-3", customer_id: "cus-greenfield", type: "visit", title: "Site survey completed", outcome: "Engineer: Sabbir K. · Report attached", body: "Deep tube-well, TDS 1,150 ppm, iron 2.4 ppm. Recommended: IRP + RO.", occurred_at: at(-12), user_id: "u-eng" },
    { id: "ac-4", customer_id: "cus-greenfield", lead_id: "ld-greenfield", type: "whatsapp", title: "WhatsApp message received", outcome: "Added as lead from WhatsApp", occurred_at: at(-16), user_id: "u-sm" },
    { id: "ac-5", customer_id: "cus-greenfield", type: "system", title: "Earlier project handed over: 5 m³/hr RO plant", outcome: "Warranty and AMC contract attached", occurred_at: at(-400), user_id: "u-admin" },
    { id: "ac-6", lead_id: "ld-apex", customer_id: "cus-apex", type: "call", title: "Intro call with Mr. Karim", body: "Needs ETP for 300 m³/day. Asked for brochure.", occurred_at: at(-4), user_id: "u-se" },
  ];
  const t = (id: string, title: string, type: CrmTasks["type"], due: string, who: string, link: Partial<CrmTasks>, note?: string): CrmTasks => ({ id, title, type, due_at: due, assignee_id: who, status: "Open", created_at: at(-3), ...(note ? { note } : {}), ...link }) as CrmTasks;
  const tasks: CrmTasks[] = [
    t("tk-1", "Call: Greenfield Pharma", "Call", at(0, 10, 30), "u-sm", { customer_id: "cus-greenfield", lead_id: "ld-greenfield" }, "Quotation v2 feedback"),
    t("tk-2", "Site visit: Lakeview School", "Visit", at(0, 12, 0), "u-se", { lead_id: "ld-lakeview" }, "Water test"),
    t("tk-3", "Send brochure: Apex Textile", "Email", at(0, 15, 0), "u-se", { lead_id: "ld-apex", customer_id: "cus-apex" }, "ETP inquiry"),
    t("tk-4", "AMC renewal call: City Care", "Renewal", at(0, 16, 30), "u-eng", { customer_id: "cus-citycare" }, "Expires in 12 days"),
    t("tk-5", "Follow up: Apex Textile", "Call", at(-2, 11), "u-se", { lead_id: "ld-apex" }),
    t("tk-6", "Send revised drawing: Meghna Steel", "Email", at(-1, 14), "u-eng", { lead_id: "ld-meghna" }),
    t("tk-7", "Call back: Delta Foods", "Call", at(-1, 12), "u-sm", { lead_id: "ld-delta" }),
    t("tk-8", "Share survey report: Greenfield", "Email", at(-3, 15), "u-eng", { lead_id: "ld-greenfield" }),
    t("tk-9", "Price check: Palm Garden", "Call", at(-1, 16), "u-se", { lead_id: "ld-palm" }),
    t("tk-10", "Quotation reminder: Sunrise Beverage", "Call", at(1, 11), "u-sm", { lead_id: "ld-sunrise" }),
  ];
  return { leads, profiles, contacts, equipment, amc, docs, quotes, activities, tasks };
}
