// The server's API table: the same functions the browser demo uses, plus the server media implementation.
import { api } from "../src/api";
import { mediaApi } from "./media";

type Fn = (input?: unknown) => Promise<unknown>;
type Table = Record<string, Record<string, Fn>>;

const base = api as unknown as Table;

export const serverApi: Table = {
  ...base,
  media: mediaApi as unknown as Record<string, Fn>,
  auth: {
    ...base["auth"]!,
    // The cookie is the session. Never hand the browser a token it could store somewhere unsafe.
    async login(input) {
      const result = (await base["auth"]!["login"]!(input)) as { session: { token: string } };
      return { ...result, session: { ...result.session, token: "" } };
    },
  },
};

/** Calls that work without signing in. Everything else needs a valid session cookie. */
export const PUBLIC_METHODS = new Set<string>([
  "auth.login", "auth.logout", "auth.me", "auth.requestPasswordReset",
  "cms.getPublishedPage", "cms.getPublishedSettings",
  "catalog.categories", "catalog.items", "catalog.item",
  "publicCollections.brands", "publicCollections.industries", "publicCollections.industry", "publicCollections.projects",
  "publicProjects.list", "publicProjects.get",
  "inquiries.submit",
  "quotations.publicView", "quotations.publicAccept", "sales.publicView",
  "sitemap.xml", "sitemap.sync",
]);

/** Calls that never change data (the MySQL write lock is skipped for them). */
const READ_ONLY = /^(list|get|find|search|me|matrix|levels|status|ledger|lots\w*|dashboard|categories|items|item|overview|meta|summary|table|crm|publicView|heldList|todayBills|assignees|lead|exportCsv|overview|expenses|xml|sync|brands|industries|industry|projects|options|countSheet|inventoryLinks|master|numbering|transfers|payments|invoiceLines|costAccess|getPublished\w*|getSettings|listPages|listVersions|exportData|salesReport|cashbook|dues|sheet|lowStock|requestMeta|requests|shipments|receiving|suppliers)$/;

export function isReadOnly(method: string): boolean {
  const fn = method.split(".")[1] ?? "";
  return READ_ONLY.test(fn) && method !== "quotations.publicView" /* marks the quotation as opened */;
}

export function lookup(method: string): Fn | null {
  if (!/^[A-Za-z]+\.[A-Za-z]+$/.test(method)) return null;
  const [group, fn] = method.split(".") as [string, string];
  if (!Object.prototype.hasOwnProperty.call(serverApi, group)) return null;
  const g = serverApi[group]!;
  if (!Object.prototype.hasOwnProperty.call(g, fn)) return null;
  const f = g[fn];
  return typeof f === "function" ? (f as Fn).bind(g) : null;
}
