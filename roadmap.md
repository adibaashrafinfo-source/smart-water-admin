# Prompt 5 — CMS collections, inquiries and SEO

- [x] Build full catalog, industries, brands and projects editors with media and ordering.
- [x] Connect visible collections to all public sections and detail pages.
- [x] Build guarded inquiries inbox, assignment, status, attachment download and CSV export.
- [x] Build SEO overview and keep the same-browser mock sitemap current (other browsers/crawlers retain the static seed sitemap until the future backend).
- [x] Run rules/API tests and verify catalog-to-public, inquiry and mobile flows.
# Prompt 6 — Inventory products and prices

- [x] Products list with KPIs, tabs, price lists, margin watch, bulk price update, Excel/CSV import, Code128 label PDF.
- [x] Product form with live margins, opening stock, photo/datasheet upload, website section, barcode preview, purchase-price access panel.
- [x] api.products with cost fields removed for cashier and sales executive; 40-product seed with 2 warehouses.
- [x] Rules and API tests (8" RO membrane 38,500 / 48,000 19.8% / 45,000 14.4% / 43,500 11.5%).
# Prompt 7 — Stock, transfers, purchases and landed cost

- [x] Stock screen: KPIs, warehouse tabs, levels/status, transfer send/receive/cancel, ledger, lots near expiry, adjust (reason required), count sheet.
- [x] Purchases screen: KPIs, PO tracker, landed cost (value/quantity), GRN with partial qty, serials or batch/expiry, weighted average cost, payables, PO table, new PO, pay supplier.
- [x] Access: admin, store manager, accounts only; rules landedCost / weightedAverageCost / stockCheck with tests; PO-0044 acceptance test.

# Prompt 8 — POS and invoice
- [x] POS screen, checkout, held bills, today's bills, keyboard shortcuts, tablet bottom sheet
- [x] Invoice screen, A4/thermal/challan PDF, print, WhatsApp/email/secure link, payments, challan, credit note
- [x] Reorder forecast on Stock page (built-in formula; AI forecast deferred per user)

- [x] Prompt 9: inventory dashboard, sales & returns, customers & suppliers, reports (Excel/PDF), settings
- [x] Prompt 9 access check: role matrix test for dashboard/sales/parties/reports/settings; Create PO stays visible on phones
- [x] Prompt 10: CRM dashboard, leads pipeline (drag, lost reason, import, drawer), customers list and Customer 360
- [x] Prompt 11: surveys, quotation builder (approval, versions, PDF, public /q link), projects, service & AMC, tasks, CRM reports, users & settings
- [x] Prompt 12: integrations + role security tests, content-editor product leak fixed, .htaccess, README-DEPLOY
- [ ] Team-wide saved records (waits for Phase 2 MySQL, per user)
- [ ] AI survey recommendation (skipped by user for now)
- [x] Website polish: 5-slide home hero (photo as background on phones), scroll reveal, header logo + name, animated mobile menu, auto-scrolling brands, 2-column products on phones
- [x] Admin: brand logo in sidebar, page/dashboard entrance animation, profile photo upload for every role
- [x] Settings pages: Roles & Permissions, Branches & Warehouses, Master Data, Numbering, Activity Log
- [x] Premium public refresh: remove hero underline, five dark product photos, animated WhatsApp, hover service mega-menu
- [x] Refine quote form and product details with suggested products
- [x] Industry detail pages for all nine demo sectors, CMS text/image/gallery/project editing; admin upload/save/reload and public mobile flows verified; 149 tests passed
- [x] Mobile home hero compacted: full product frame as the background with the copy on top, blurred continuation behind the text; verified 384/320/768/1024/1440, all 5 slides, 149 tests
- [x] Admin module switcher: CRM/Inventory/CMS/Settings as roomy 2x2 icon buttons, red fill fully covering the label; verified 1412/768/390
- [x] Branded invoice PDF: original logo, premium A4 design and matching preview; actual download and five-page output verified; fixed wrapped item numbers; POS tests pass.
- [x] Hide the screenshot's five-benefit strip on phones and refine the Products & Services dropdown with two product images; verified 393/640/768/1024/1280 and the second image's collection link.
- [x] Mobile Products & Services: tap-to-toggle, shared two-product showcase, collection/service links, close/reset on navigation; touch verified at 320/393/768 and desktop hover preserved.
- [x] Premium CMS-only redesign: all 11 list/editor/collection/media/inbox/SEO/settings screens, scoped styling and drawers; verified at 1485/768/393, draft save/reload, industry edits, media upload/list/delete, settings tabs/save; 42 CMS tests passed.
