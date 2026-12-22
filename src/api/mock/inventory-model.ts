import type { Products, StockMovements } from "../types";
import type { ImageField } from "../public-types";

export interface InvProduct extends Omit<Products, "tracking" | "website_title" | "website_text" | "updated_at"> {
  tracking?: "none" | "serial" | "batch_expiry" | undefined;
  website_category?: string | undefined;
  website_title?: string | undefined;
  website_text?: string | undefined;
  image?: ImageField | undefined;
  datasheet?: { url: string; filename: string } | undefined;
  updated_at?: string | undefined;
}
export interface InvMovement extends Omit<StockMovements, "notes"> {
  unit_cost?: number | undefined;
  user_name?: string | undefined;
  created_at: string;
}

export type PriceMap = Record<string, number>;

/** What api.products.list returns. Cost fields exist only when the role may see cost. */
export interface ProductRow {
  id: string; sku: string; name: string; category_id?: string | undefined; category: string; brand_id?: string | undefined; brand: string;
  unit: string; barcode?: string | undefined; is_active: boolean; show_on_website: boolean;
  prices: PriceMap; sale_price: number; min_price?: number | undefined; vat_rate?: number | undefined;
  stock: Record<string, number>; stock_total: number; reorder_level: number; status: string;
  purchase_price?: number | undefined; supplier_price?: number | undefined; landed_addon?: number | undefined; margin?: number | undefined; margins?: PriceMap | undefined;
}

export interface ProductDetail extends ProductRow {
  tracking: "none" | "serial" | "batch_expiry"; supplier_id?: string | undefined; description?: string | undefined; max_stock?: number | undefined;
  shelf_location?: string | undefined; website_title?: string | undefined; website_text?: string | undefined; website_category?: string | undefined;
  image?: ImageField | undefined; datasheet?: { url: string; filename: string } | undefined;
}

export interface ProductInput {
  name: string; sku: string; category_id: string; brand_id: string; unit: string; barcode?: string | undefined;
  tracking: "none" | "serial" | "batch_expiry"; supplier_id?: string | undefined; description?: string | undefined;
  supplier_price?: number | undefined; landed_addon?: number | undefined; purchase_price?: number | undefined;
  prices: PriceMap; vat_rate: number; min_price?: number | undefined;
  opening?: Record<string, number> | undefined; reorder_level?: number | undefined; max_stock?: number | undefined; shelf_location?: string | undefined;
  show_on_website?: boolean | undefined; website_title?: string | undefined; website_text?: string | undefined; website_category?: string | undefined;
  image?: ImageField | undefined; datasheet?: { url: string; filename: string } | undefined;
}

export interface BulkPriceInput { category_id: string; price_list: string; mode: "percent" | "amount"; value: number; apply?: boolean }
export interface BulkPriceRow { id: string; name: string; sku: string; old: number; next: number; margin?: number }

export type PoStatus = "Draft" | "PO raised" | "Shipped" | "At customs" | "Part received" | "Received" | "Received, paid" | "Cancelled";
export interface InvTransfer {
  id: string; number: string; from_warehouse_id: string; to_warehouse_id: string; product_id: string; qty: number;
  status: "In transit" | "Received" | "Cancelled"; note?: string | undefined; sent_by_name: string; sent_at: string; received_at?: string | undefined; closed_by_name?: string | undefined;
}
export interface InvLot { id: string; product_id: string; warehouse_id: string; lot_no: string; expiry_date: string; qty: number; created_at: string }
export interface PoLine { id: string; product_id: string; qty: number; supplier_price: number; received_qty: number; landed_addon?: number | undefined; purchase_price?: number | undefined }
export interface PoCharges { freight: number; customs: number; cnf: number; other: number }
export interface PurchaseOrder {
  id: string; number: string; supplier_id: string; po_type: "Import" | "Local"; date: string; expected_date?: string | undefined; due_date?: string | undefined;
  status: PoStatus; lines: PoLine[]; charges: PoCharges; allocation: "value" | "quantity"; currency_note?: string | undefined; notes?: string | undefined;
  attachments: { url: string; filename: string }[]; paid: number;
  /** Set when the order is above the approval limit. Pending/Rejected orders cannot be shipped, received or paid. */
  approval?: { status: "Pending" | "Approved" | "Rejected"; limit: number; requested_by: string; requested_at: string; decided_by?: string | undefined; decided_at?: string | undefined; note?: string | undefined } | undefined;
  milestones: { raised?: string | undefined; shipped?: string | undefined; customs?: string | undefined; received?: string | undefined; received_wh?: string | undefined; paid?: string | undefined };
  grns: { number: string; warehouse_id: string; at: string; by: string; docs?: { name: string; url: string }[] | undefined }[]; is_demo?: boolean | undefined;
}
export interface SupplierPayment { id: string; supplier_id: string; purchase_id?: string | undefined; amount: number; method: string; reference?: string | undefined; paid_at: string; paid_by_name: string }
export interface StockSeed { stock_transfers: InvTransfer[]; stock_lots: InvLot[]; purchase_orders: PurchaseOrder[]; supplier_payments: SupplierPayment[] }
