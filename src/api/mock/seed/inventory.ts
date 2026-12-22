// Inventory seed: categories, brands, price lists, suppliers, products, prices, costs and opening stock.
// Values for the first 12 products match docs/06-inventory-pos.json and the design exactly.
import type { ProductCategories, Brands, PriceLists, Suppliers, ProductPrices, ProductCosts } from "../../types";
import type { InvProduct, InvMovement } from "../inventory-model";

export const INV_CATEGORIES: ProductCategories[] = ["Membranes", "Cartridges", "Media, resin", "Chemicals", "Components", "Pumps, parts", "Pool"].map((name, sort) => ({ id: `pc-${sort + 1}`, name, sort, is_active: true }));

export const INV_BRANDS: Brands[] = ["Toray", "Hydranautics", "Puran", "DuPont", "Toshio", "Purocarb", "Micbac", "Water Carb", "Puromangan", "Tharmex", "Lewatit", "Cubelite", "Aqualin", "Filtran", "Local", "Imported"].map((name, i) => ({ id: `br-${i + 1}`, name, is_active: true }));

export const PRICE_LISTS: (PriceLists & { code: string; badge: string })[] = [
  { code: "retail", name: "Retail", description: "Counter and walk-in customers", sort: 0, is_default: true, badge: "Default" },
  { code: "dealer", name: "Dealer", description: "Resellers, bulk buyers", sort: 1, badge: "8 to 15% lower" },
  { code: "project", name: "Project", description: "Plant and installation jobs", sort: 2, badge: "10 to 20% lower" },
];

export const SUPPLIERS: Suppliers[] = [
  { id: "sup-1", name: "Overseas supplier A", supplier_type: "Overseas", country: "Japan", payment_terms_days: 30, is_demo: true },
  { id: "sup-2", name: "Overseas supplier B", supplier_type: "Overseas", country: "USA", payment_terms_days: 45, is_demo: true },
  { id: "sup-3", name: "Local chemical supplier", supplier_type: "Local", country: "Bangladesh", payment_terms_days: 15, is_demo: true },
  { id: "sup-4", name: "Local filter supplier", supplier_type: "Local", country: "Bangladesh", payment_terms_days: 15, is_demo: true },
  { id: "sup-5", name: "Local distributor", supplier_type: "Local", country: "Bangladesh", payment_terms_days: 7, is_demo: true },
];

type Row = [name: string, sku: string, brand: string, category: string, cost: number, retail: number, dhaka: number, ctg: number, reorder: number, unit?: string, dealer?: number, project?: number];

const ROWS: Row[] = [
  ['8" RO membrane', "RO-MEM-8040", "Toray", "Membranes", 38500, 48000, 16, 8, 8, "Piece", 45000, 43500],
  ['4" RO membrane', "RO-MEM-4040", "Hydranautics", "Membranes", 11200, 14500, 26, 14, 12],
  ['5 micron cartridge 20"', "CART-5M-20", "Local", "Cartridges", 180, 260, 210, 110, 100],
  ["Cation resin 25 L", "RESIN-CAT-25", "Imported", "Media, resin", 6200, 8200, 38, 20, 20, "Bag"],
  ["Anion resin 25 L", "RESIN-AN-25", "Imported", "Media, resin", 7400, 9600, 4, 3, 20, "Bag"],
  ["UV lamp 40W", "UV-LAMP-40W", "Imported", "Components", 2800, 3900, 11, 6, 6],
  ["Dosing pump 0–10 L/h", "DOS-PUMP", "Imported", "Pumps, parts", 15500, 21000, 4, 2, 4],
  ["PAC 25 kg", "PAC-25", "Local", "Chemicals", 2400, 3200, 6, 3, 15, "Bag"],
  ["Antiscalant 20 kg", "ANTISC-20", "Imported", "Chemicals", 7800, 10200, 3, 1, 10, "Can"],
  ["Silica sand 25 kg", "SAND-25", "Local", "Media, resin", 650, 950, 80, 40, 30, "Bag"],
  ["Pressure gauge 0–16 bar", "PRESS-GAUGE", "Local", "Components", 450, 750, 55, 30, 20],
  ['FRP housing 4"', "FRP-H-4040", "Local", "Pumps, parts", 14000, 18500, 5, 3, 10],
  // 28 more plausible rows
  ['8" seawater RO membrane', "RO-SW-8040", "DuPont", "Membranes", 62000, 78000, 6, 2, 4],
  ['4" nanofiltration membrane', "NF-4040", "Toray", "Membranes", 16500, 21500, 8, 4, 4],
  ['1 micron cartridge 20"', "CART-1M-20", "Local", "Cartridges", 220, 320, 180, 90, 80],
  ['5 micron cartridge 40"', "CART-5M-40", "Filtran", "Cartridges", 420, 600, 120, 60, 50],
  ['Jumbo cartridge 20" BB', "CART-BB-20", "Filtran", "Cartridges", 650, 950, 70, 30, 30],
  ["Carbon block cartridge 10\"", "CART-CB-10", "Purocarb", "Cartridges", 380, 560, 0, 0, 40],
  ["Activated carbon 25 kg", "CARBON-25", "Water Carb", "Media, resin", 3900, 5200, 30, 12, 15, "Bag"],
  ["Manganese sand 25 kg", "MN-SAND-25", "Puromangan", "Media, resin", 4200, 5600, 18, 6, 10, "Bag"],
  ["Mixed bed resin 25 L", "RESIN-MB-25", "Lewatit", "Media, resin", 9800, 12900, 10, 4, 6, "Bag"],
  ["Sodium bisulfite 25 kg", "SBS-25", "Local", "Chemicals", 1900, 2600, 22, 10, 10, "Bag"],
  ["Membrane cleaner 25 kg", "CLEAN-25", "Imported", "Chemicals", 6400, 8600, 9, 3, 6, "Can"],
  ["Caustic soda 25 kg", "NAOH-25", "Local", "Chemicals", 1800, 2400, 0, 0, 10, "Bag"],
  ["Pool chlorine 50 kg", "POOL-CL-50", "Imported", "Pool", 9500, 12500, 12, 6, 6, "Can"],
  ["Pool pH minus 25 kg", "POOL-PH-25", "Local", "Pool", 2600, 3500, 14, 8, 6, "Bag"],
  ["Pool sand filter 600 mm", "POOL-SF-600", "Aqualin", "Pool", 32000, 42000, 3, 1, 2, "Set"],
  ["Pool pump 1.5 HP", "POOL-PUMP-15", "Aqualin", "Pool", 26500, 34500, 4, 2, 2],
  ["Pool LED light 35W", "POOL-LED-35", "Cubelite", "Pool", 5200, 7400, 0, 0, 4],
  ["FRP vessel 1465", "FRP-1465", "Tharmex", "Pumps, parts", 18500, 24500, 6, 3, 4],
  ["FRP vessel 1054", "FRP-1054", "Tharmex", "Pumps, parts", 9800, 13200, 8, 4, 4],
  ["Multiport valve 2\"", "MPV-2", "Toshio", "Pumps, parts", 12500, 16800, 7, 3, 4],
  ['SS housing 20" 5 round', "SS-H-20-5", "Local", "Pumps, parts", 21000, 28000, 3, 2, 2],
  ["High pressure pump 5.5 kW", "HP-PUMP-55", "Imported", "Pumps, parts", 145000, 182000, 2, 1, 1, "Set", 172000, 168000],
  ["Booster pump 1 HP", "BOOST-1HP", "Puran", "Pumps, parts", 11500, 15500, 9, 4, 4],
  ["TDS meter handheld", "TDS-METER", "Micbac", "Components", 950, 1500, 40, 15, 10],
  ["Online conductivity meter", "COND-METER", "Micbac", "Components", 8200, 11500, 5, 2, 3],
  ["Flow meter 0–10 m³/h", "FLOW-10", "Imported", "Components", 4800, 6900, 6, 3, 3],
  ["Solenoid valve 1\"", "SOL-VALVE-1", "Local", "Components", 1600, 2400, 25, 10, 8],
  ["Membrane housing 8\" 2-element", "MH-8040-2", "Imported", "Pumps, parts", 52000, 66000, 2, 1, 2, "Set"],
];

export interface InventorySeed {
  inv_categories: ProductCategories[];
  inv_brands: Brands[];
  price_lists: typeof PRICE_LISTS;
  suppliers: Suppliers[];
  products: InvProduct[];
  product_prices: ProductPrices[];
  product_costs: ProductCosts[];
  stock_movements: InvMovement[];
}

const round10 = (n: number) => Math.round(n / 10) * 10;

export function buildInventorySeed(t = new Date().toISOString()): InventorySeed {
  const products: InvProduct[] = [];
  const prices: ProductPrices[] = [];
  const costs: ProductCosts[] = [];
  const moves: InvMovement[] = [];
  let mid = 1;
  ROWS.forEach(([name, sku, brand, category, cost, retail, dhaka, ctg, reorder, unit, dealer, project], i) => {
    const id = `prd-${String(i + 1).padStart(3, "0")}`;
    const cat = INV_CATEGORIES.find((c) => c.name === category)!;
    const br = INV_BRANDS.find((b) => b.name === brand)!;
    const first = i === 0;
    products.push({
      id, sku, name: first ? '8" RO membrane' : name, category_id: cat.id, brand_id: br.id, unit: unit ?? "Piece",
      barcode: first ? "8901234567890" : `89012345${String(10000 + i * 37).slice(-5)}`,
      tracking: category === "Membranes" ? "serial" : category === "Chemicals" ? "batch_expiry" : "none",
      supplier_id: category === "Chemicals" ? "sup-3" : category === "Cartridges" ? "sup-4" : brand === "Local" ? "sup-5" : "sup-1",
      description: first ? "Thin-film composite RO membrane element for brackish water plants." : `${name} for water treatment plants.`,
      vat_rate: 15, min_price: first ? 42000 : round10(retail * 0.88), reorder_level: reorder, max_stock: first ? 60 : Math.max(reorder * 6, 10),
      shelf_location: first ? "Dhaka · Rack A-3" : `Dhaka · Rack ${String.fromCharCode(65 + (i % 6))}-${(i % 9) + 1}`,
      show_on_website: first, website_title: first ? '8" brackish water RO membrane (8040)' : undefined, website_category: first ? "membranes" : undefined,
      image: first ? { url: "/demo/item_m_brackish.webp", alt: '8" RO membrane element' } : undefined,
      is_active: true, is_demo: true, created_at: t,
    });
    prices.push({ product_id: id, price_list: "retail", price: retail, updated_at: t });
    prices.push({ product_id: id, price_list: "dealer", price: dealer ?? round10(retail * 0.95), updated_at: t });
    prices.push({ product_id: id, price_list: "project", price: project ?? round10(retail * 0.93), updated_at: t });
    costs.push({ product_id: id, supplier_price: first ? 36000 : cost, landed_addon: first ? 2500 : 0, purchase_price: cost, updated_at: t });
    for (const [wh, qty] of [["wh-dhk", dhaka], ["wh-ctg", ctg]] as const) {
      if (qty > 0) moves.push({ id: mid++, product_id: id, warehouse_id: wh, qty, move_type: "opening", ref_label: "Opening stock", unit_cost: cost, created_at: t });
    }
  });
  return { inv_categories: INV_CATEGORIES, inv_brands: INV_BRANDS, price_lists: PRICE_LISTS, suppliers: SUPPLIERS, products, product_prices: prices, product_costs: costs, stock_movements: moves };
}
