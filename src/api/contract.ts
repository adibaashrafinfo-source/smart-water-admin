// Generated from docs/08-api-contract.json. Every API function, grouped by domain.
// Implemented groups have precise types; the rest are typed loosely until their prompt builds them.
import type { AuthResult, Me, MockUserPublic, InviteInput, InviteResult, Permission, AuditLog, AuditFilters, Paged, Notification, MasterData } from "./mock/model";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ApiFn = (input?: any) => Promise<any>;

export interface ApiContract {
  auth: {
    /** {email,password} -> {user, roles[], session}. Roles: public */
    login: (input: { email: string; password: string; remember?: boolean }) => Promise<AuthResult>;
    /** - -> void. Roles: any signed-in */
    logout: () => Promise<void>;
    /** - -> {profile, roles[], branch_id, warehouse_id}. Roles: any signed-in */
    me: () => Promise<Me | null>;
    /** {email} -> {ok}. Roles: public */
    requestPasswordReset: (input: { email: string }) => Promise<{ ok: true }>;
    /** {current, next} -> {ok}. Roles: any signed-in */
    changePassword: (input: { current: string; next: string }) => Promise<{ ok: true }>;
  };
  users: {
    /** {} -> User[]. Roles: admin */
    list: () => Promise<MockUserPublic[]>;
    /** {email, full_name, roles[], branch_id, warehouse_id} -> {user, temp_password}. Roles: admin */
    invite: (input: InviteInput) => Promise<InviteResult>;
    /** {id, patch} -> User. Roles: admin */
    update: (input: { id: string; patch: Partial<Omit<MockUserPublic, "id">> }) => Promise<MockUserPublic>;
  };
  permissions: {
    /** - -> Permission[]. Roles: any signed-in */
    matrix: () => Promise<Permission[]>;
  };
  audit: {
    /** {filters,page} -> AuditLog[]. Roles: admin, accounts */
    list: (input?: { filters?: AuditFilters; page?: number }) => Promise<Paged<AuditLog>>;
  };
  cms: {
    /** {} -> Page[] with status Published | Draft | Has unpublished changes. Roles: admin, content_editor */
    listPages: ApiFn;
    /** {id} -> {page, sections[]}. Roles: admin, content_editor */
    getPage: ApiFn;
    /** {id, patch} -> Page. Roles: admin, content_editor */
    savePage: ApiFn;
    /** {title, slug, template} -> Page. Roles: admin, content_editor */
    createPage: ApiFn;
    /** {id} -> Page. Roles: admin, content_editor */
    duplicatePage: ApiFn;
    /** {page_id, sections[]} -> Section[]. Roles: admin, content_editor */
    saveSections: ApiFn;
    /** {page_id, note?} -> {version}. Roles: admin, content_editor */
    publishPage: ApiFn;
    /** {page_id} -> Page. Roles: admin, content_editor */
    unpublishPage: ApiFn;
    /** {page_id} / {page_id, version_id} -> Version[] / Page. Roles: admin, content_editor */
    listVersions: ApiFn;
    /** {page_id} / {page_id, version_id} -> Version[] / Page. Roles: admin, content_editor */
    restoreVersion: ApiFn;
    /** {key: header|footer|site|internal} -> Settings. Roles: admin, content_editor */
    getSettings: ApiFn;
    /** {key: header|footer|site|internal} -> Settings. Roles: admin, content_editor */
    saveSettings: ApiFn;
    /** {key: header|footer|site|internal} -> Settings. Roles: admin, content_editor */
    publishSettings: ApiFn;
    /** {slug} -> {page, sections[], seo}. Roles: public */
    getPublishedPage: ApiFn;
    /** - -> {header, footer, site}. Roles: public */
    getPublishedSettings: ApiFn;
  };
  catalog: {
    /** {category?, slug?} -> rows with visible = true. Roles: public */
    categories: ApiFn;
    /** {category?, slug?} -> rows with visible = true. Roles: public */
    items: ApiFn;
    /** {category?, slug?} -> rows with visible = true. Roles: public */
    item: ApiFn;
  };
  collections: {
    /** {collection, ...} -> rows. Roles: admin, content_editor */
    list: ApiFn;
    /** {collection, ...} -> rows. Roles: admin, content_editor */
    get: ApiFn;
    /** {collection, ...} -> rows. Roles: admin, content_editor */
    save: ApiFn;
    /** {collection, ...} -> rows. Roles: admin, content_editor */
    remove: ApiFn;
    /** {collection, ...} -> rows. Roles: admin, content_editor */
    reorder: ApiFn;
  };
  media: {
    /** {file, bucket, alt, tags} -> {id, url, width, height, size}. Roles: by bucket */
    upload: ApiFn;
    /** {filters} -> Media[]. Roles: admin, content_editor */
    list: ApiFn;
    /** {filters} -> Media[]. Roles: admin, content_editor */
    update: ApiFn;
    /** {filters} -> Media[]. Roles: admin, content_editor */
    replace: ApiFn;
    /** {filters} -> Media[]. Roles: admin, content_editor */
    remove: ApiFn;
  };
  inquiries: {
    /** {name, company?, phone, email?, interest, message, type: contact|quote, survey?, attachment?, honeypot} -> {ok, inquiry_id}. Roles: public */
    submit: ApiFn;
    /** {filters} -> Inquiry[]. Roles: admin, content_editor, sales_manager */
    list: ApiFn;
    /** {filters} -> Inquiry[]. Roles: admin, content_editor, sales_manager */
    get: ApiFn;
    /** {filters} -> Inquiry[]. Roles: admin, content_editor, sales_manager */
    assign: ApiFn;
    /** {filters} -> Inquiry[]. Roles: admin, content_editor, sales_manager */
    markSpam: ApiFn;
    /** {filters} -> Inquiry[]. Roles: admin, content_editor, sales_manager */
    exportCsv: ApiFn;
  };
  crm: {
    /** {branch?} -> KPIs, pipeline, sources, won revenue series, tasks today, recent inquiries, upcoming service. Roles: admin, sales_manager, sales_executive, accounts */
    dashboard: ApiFn;
    /** - -> {created}. Roles: system */
    generateReminders: ApiFn;
  };
  leads: {
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    list: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    get: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    create: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    update: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    moveStage: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    markLost: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    convertToCustomer: ApiFn;
    /** {filters} -> Lead[]. Roles: admin, sales_manager, sales_executive */
    import: ApiFn;
  };
  customers: {
    /** {filters} -> Customer[]. Roles: by role */
    list: ApiFn;
    /** {filters} -> Customer[]. Roles: by role */
    get: ApiFn;
    /** {filters} -> Customer[]. Roles: by role */
    create: ApiFn;
    /** {filters} -> Customer[]. Roles: by role */
    update: ApiFn;
    /** {filters} -> Customer[]. Roles: by role */
    merge: ApiFn;
  };
  activities: {
    /** {entity, entity_id, type, note, next_task?} -> Activity. Roles: any signed-in */
    log: ApiFn;
  };
  tasks: {
    /** {view: week|list, owner?} -> Task[]. Roles: any signed-in */
    list: ApiFn;
    /** {view: week|list, owner?} -> Task[]. Roles: any signed-in */
    create: ApiFn;
    /** {view: week|list, owner?} -> Task[]. Roles: any signed-in */
    update: ApiFn;
    /** {view: week|list, owner?} -> Task[]. Roles: any signed-in */
    complete: ApiFn;
  };
  surveys: {
    /** {...} -> Survey. Roles: admin, sales_manager, sales_executive, engineer */
    list: ApiFn;
    /** {...} -> Survey. Roles: admin, sales_manager, sales_executive, engineer */
    get: ApiFn;
    /** {...} -> Survey. Roles: admin, sales_manager, sales_executive, engineer */
    save: ApiFn;
    /** {...} -> Survey. Roles: admin, sales_manager, sales_executive, engineer */
    createQuotation: ApiFn;
  };
  quotations: {
    /** {filters} -> Quotation. Roles: admin, sales_manager, sales_executive */
    list: ApiFn;
    /** {filters} -> Quotation. Roles: admin, sales_manager, sales_executive */
    get: ApiFn;
    /** {filters} -> Quotation. Roles: admin, sales_manager, sales_executive */
    save: ApiFn;
    /** {id} -> "sent" | "awaiting_approval". Roles: any signed-in */
    send: ApiFn;
    /** {id} -> Quotation. Roles: admin, sales_manager */
    approveDiscount: ApiFn;
    /** {id} -> Quotation (v+1). Roles: any signed-in */
    newVersion: ApiFn;
    /** {token} -> read-only quotation. Roles: public */
    publicView: ApiFn;
    /** {id, engineer?} -> Project. Roles: admin, sales_manager */
    toProject: ApiFn;
    /** {quotation_id, warehouse_id} -> Sale (doc_type order). Roles: admin, sales_manager, accounts */
    toSalesOrder: ApiFn;
  };
  projects: {
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    list: ApiFn;
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    get: ApiFn;
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    update: ApiFn;
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    updateStage: ApiFn;
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    markMilestone: ApiFn;
    /** {...} -> Project. Roles: admin, sales_manager, engineer, accounts, store_manager */
    issueMaterials: ApiFn;
  };
  service: {
    equipment: ApiFn;
    contracts: ApiFn;
    tickets: ApiFn;
  };
  reports: {
    /** {range, branch} -> tables and series. Roles: any signed-in */
    crm: ApiFn;
    /** {type, range} -> tables and series. Roles: any signed-in */
    inventory: ApiFn;
  };
  products: {
    /** {filters, page} -> Product[]. Roles: any signed-in */
    list: ApiFn;
    /** {filters, page} -> Product[]. Roles: any signed-in */
    get: ApiFn;
    /** {filters, page} -> Product[]. Roles: any signed-in */
    create: ApiFn;
    /** {filters, page} -> Product[]. Roles: any signed-in */
    update: ApiFn;
    /** {filters, page} -> Product[]. Roles: any signed-in */
    importRows: ApiFn;
    /** {category, price_list, mode: percent|amount, value, preview?} -> {old,new,margin}[]. Roles: admin, store_manager, accounts */
    bulkPrice: ApiFn;
  };
  stock: {
    /** {warehouse?, product?} -> rows. Roles: admin, store_manager, accounts */
    levels: ApiFn;
    /** {warehouse?, product?} -> rows. Roles: admin, store_manager, accounts */
    status: ApiFn;
    /** {warehouse?, product?} -> rows. Roles: admin, store_manager, accounts */
    ledger: ApiFn;
    /** {warehouse?, product?} -> rows. Roles: admin, store_manager, accounts */
    lotsNearExpiry: ApiFn;
    /** {product, warehouse, delta, reason, note?} -> Movement. Roles: admin, store_manager */
    adjust: ApiFn;
    /** {from, to, lines[]} / {id} -> Transfer. Roles: admin, store_manager */
    transferSend: ApiFn;
    /** {from, to, lines[]} / {id} -> Transfer. Roles: admin, store_manager */
    transferReceive: ApiFn;
    /** {from, to, lines[]} / {id} -> Transfer. Roles: admin, store_manager */
    transferCancel: ApiFn;
  };
  purchases: {
    /** {...} -> Purchase. Roles: admin, store_manager, accounts */
    list: ApiFn;
    /** {...} -> Purchase. Roles: admin, store_manager, accounts */
    get: ApiFn;
    /** {...} -> Purchase. Roles: admin, store_manager, accounts */
    create: ApiFn;
    /** {...} -> Purchase. Roles: admin, store_manager, accounts */
    update: ApiFn;
    /** {purchase} -> Purchase with per-item landed add-on. Roles: any signed-in */
    applyLanded: ApiFn;
    /** {purchase, warehouse, lines[{item, qty, serial?, batch?, expiry?}]} -> {grn_number, stock_after}. Roles: admin, store_manager */
    receiveGoods: ApiFn;
  };
  suppliers: {
    /** {supplier, purchase?, amount, method, reference?} -> Payment. Roles: admin, accounts */
    list: ApiFn;
    /** {supplier, purchase?, amount, method, reference?} -> Payment. Roles: admin, accounts */
    get: ApiFn;
    /** {supplier, purchase?, amount, method, reference?} -> Payment. Roles: admin, accounts */
    save: ApiFn;
    /** {supplier, purchase?, amount, method, reference?} -> Payment. Roles: admin, accounts */
    pay: ApiFn;
  };
  pos: {
    /** {customer, warehouse, price_list, lines[{product, qty, unit_price}], discount, payments[{method, amount}], notes} -> {sale_id, number}. Roles: admin, cashier, store_manager, sales_manager */
    checkout: ApiFn;
    /** {...} -> HeldBill. Roles: any signed-in */
    hold: ApiFn;
    /** {...} -> HeldBill. Roles: any signed-in */
    heldList: ApiFn;
    /** {...} -> HeldBill. Roles: any signed-in */
    resume: ApiFn;
    /** {...} -> HeldBill. Roles: any signed-in */
    discard: ApiFn;
  };
  sales: {
    /** {filters} -> Sale. Roles: any signed-in */
    list: ApiFn;
    /** {filters} -> Sale. Roles: any signed-in */
    get: ApiFn;
    /** {customer, amount, method, reference?, sale?} -> Payment. Roles: admin, accounts, cashier */
    receivePayment: ApiFn;
    /** {sale, lines[], outcome: credit_note|refund|replacement, warehouse, note?} -> Return. Roles: admin, accounts, store_manager */
    createReturn: ApiFn;
    /** {sale, note?} -> Challan DC-NNNN. Roles: any signed-in */
    createChallan: ApiFn;
    /** {order} -> Sale (invoice). Roles: admin, accounts */
    orderToInvoice: ApiFn;
    /** {token} -> read-only invoice. Roles: public */
    publicView: ApiFn;
  };
  parties: {
    /** {customer?} -> balances and aging buckets. Roles: any signed-in */
    customerBalances: ApiFn;
  };
  inventory: {
    /** {warehouse?} -> KPIs, 7-day series, stock value by warehouse and category, low stock, recent invoices, top selling. Roles: admin, store_manager, accounts, cashier (limited) */
    dashboard: ApiFn;
  };
  settings: {
    /** {...} -> rows. Roles: admin */
    company: ApiFn;
    /** {...} -> rows. Roles: admin */
    master: () => Promise<MasterData>;
    /** {...} -> rows. Roles: admin */
    numbers: ApiFn;
  };
  system: {
    /** - -> {ok}. Roles: admin */
    resetDemo: () => Promise<{ ok: true }>;
    /** - -> {ok}. Roles: admin */
    exportData: () => Promise<{ ok: true; json: string }>;
    /** - -> {ok}. Roles: admin */
    importData: (input: { json: string }) => Promise<{ ok: true }>;
  };
  notifications: {
    list: () => Promise<Notification[]>;
  };
}
