# Lovable prompt: public website design match

Send this right after Prompt 3 as the design match pass (and again any time the website drifts from the references). Attach the 6 reference PNGs and the logo in the chat as well as keeping them in the repo.

```
Rebuild the look of the PUBLIC website (everything outside /admin) so that it matches the 6 approved reference designs exactly. Admin screens (CMS, CRM, Inventory, POS) must not change.

READ FIRST
- /docs/09-website-visual-spec.md (the full visual spec: colors, typography, components, every page section by section, CMS mapping, checklist)
- /design/website/website-tokens.css (exact color tokens, gradients, radius, shadows, base classes)
- /design/website/01-home.png, 02-about.png, 03-products.png, 04-brands.png, 05-industries.png, 06-contact.png (look at each image carefully, they are the visual source of truth)
- /design/website/uh-logo.png (the real logo, use it in header and footer, never redraw or recolor it)
- /docs/00-ARCHITECTURE.md and /docs/03-website.json for architecture, real copy, image slots and SEO. Where 03-website.json and the visual spec disagree on layout, colors or section order, the visual spec and the PNGs win.

RULES
1. Frontend only with mock data in src/api. No Supabase, no Lovable Cloud.
2. Import website-tokens.css into the public site only (wrap the public layout in className="uh-site"). Define the tokens as CSS variables and map them in tailwind.config.ts (uh-red, uh-navy, uh-navy-deep, uh-ink, uh-text, uh-sky-bg, uh-pink, uh-line, uh-blue, uh-teal). Do not use any other reds or blues. Font: Poppins on the public site only (admin keeps Inter and Oswald).
3. Headlines are dark navy (#061237) Poppins 700 to 800 with the keyword in red (#DD1720). Support the markup [[word]] in every headline field: render it red, store it as text, sanitize it.
4. Build or restyle these shared components exactly as described in the spec section 4: Header (sticky, logo left, centered nav with red active underline, round search button, red pill "Get a Quote"), PageHero (breadcrumb, H1 with red keyword, subtitle, paragraph, right photo, water wave edge), FeatureStrip (white rounded card overlapping the hero bottom, 4 or 5 columns with dividers, also a tab-anchor mode for the Products page), SectionHeader (red line eyebrow + H2 + optional right paragraph), PhotoCard (photo, title, red round arrow), CtaBand (navy to blue gradient with water droplet image and red pill), StatsBand (navy gradient, 4 columns), Footer (deep navy #001E43, 4 columns, social buttons, scroll-to-top red round button), DiamondCollage, CeoMessage (pink #FDF0F0 background), BrandTile (white card with a styled text wordmark; real logos are uploaded later in the CMS, do not copy real trademark logos).
5. Build the 6 pages with the exact section order and content in spec section 5: Home (/), About (/about), Products & Services (/products), Brands (/brands, with working search and category filter), Industries (/industries), Contact (/contact, form creates an inquiry and a CRM lead through api.inquiries.submit). Projects, Request a Quote and product detail pages use the same design system.
6. Every text and image is CMS data, nothing hard-coded. Create the new section types listed in spec section 8 in the section registry and in 04-cms.json style schemas so the CMS inspector can edit all of them, including headline highlight, images, buttons, cards, stats and offices. Update src/content/default-site.json so Home, About, Products, Brands, Industries and Contact are composed of these sections with the copy from the spec.
7. Images: generate each image slot from its image_prompt (bright, photorealistic, clean industrial look, no text, no logos) with Lovable image generation and save into public/demo/. If generation is not possible use the DemoImage placeholder (teal to navy gradient with icon). New slots are listed in spec section 7. Never leave an empty grey box. Alt text is required.
8. Use the real contact data from 03-website.json, not the placeholder +880-XXX-XXXXXX from the screenshots. Use the Dhaka and Chattogram addresses from 03-website.json.
9. Responsive and accessible as in spec section 6: 1440, 1024, 768, 390 px, no overflow, focus rings, AA contrast, tap targets 44 px, sticky Call and WhatsApp bar on mobile.
10. Do not touch /admin, src/api business logic or the CRM and Inventory screens.

ACCEPTANCE
Open each page at 1440 px next to its reference PNG and compare section by section: order, columns, spacing, colors, fonts, radius, shadows, icons, wave and diamond motifs. Fix every difference. Then print the checklist from spec section 10 with PASS or FAIL per line and what you fixed.
```
