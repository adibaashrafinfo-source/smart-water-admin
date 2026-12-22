# 09 · Public website visual spec (match the 6 reference designs)

Source of truth for the **look of the public website**: the six approved reference screens in `/design/website/` (`01-home.png` to `06-contact.png`), the logo `/design/website/uh-logo.png` and the tokens in `/design/website/website-tokens.css`.

**Priority rules**
1. Reference PNGs win over this text. This text wins over `03-website.json` for layout, colors, fonts and section order. `03-website.json` still supplies real copy, slots, SEO and extra pages.
2. This spec is for the **public website only**. Admin (CMS, CRM, Inventory, POS) keeps `uh.css` and `inv.css`.
3. Everything stays editable in the CMS (section 8). Nothing hard-coded.
4. Frontend only. Follow `00-ARCHITECTURE.md`.

---

## 1. Look and feel in one paragraph

Clean, bright, corporate water-technology site. White pages with soft sky-blue washes, deep navy headings, one strong action color (red), real industrial photography, rounded white cards with thin borders and soft blue shadows, red round arrow buttons, and a few signature motifs: diamond-cropped photos, water splash waves at section edges, a deep navy footer and a navy-to-blue stats band. Mood: trustworthy, technical, premium, light.

## 2. Color system (sampled from the references)

| Token | Hex | Use |
|---|---|---|
| `--uh-red` | `#DD1720` | Primary buttons, red keywords in headlines, eyebrow text and line, arrow circles, active nav underline, form submit. Logo red is `#ED1C24` |
| `--uh-red-hover` | `#B8101A` | Button hover |
| `--uh-teal` | `#006C97` | Logo ring only (use logo file, do not recolor) |
| `--uh-ink` | `#061237` | All headlines (very dark navy, never pure black) |
| `--uh-text` | `#2E323E` | Body paragraphs |
| `--uh-muted` | `#595B63` | Small captions and card sub text |
| `--uh-navy` | `#0A305C` | Hero trust band, dark panels, icon strokes |
| `--uh-navy-deep` | `#001E43` | Footer background |
| `--uh-stats-1/2` | `#003362` → `#064C7A` | Stats band gradient (left to right) |
| `--uh-blue` / `--uh-sky` | `#1788D5` / `#2DA5ED` | CTA band gradient and water blue |
| `--uh-sky-bg` | `#ECF6FD` | Light blue sections (Filtration Media, Why choose us) |
| `--uh-hero-1/2` | `#9BDFFC` / `#DAF2FD` | Hero water wash, fades to white |
| `--uh-pink` | `#FDF0F0` | CEO message section background |
| `--uh-line` | `#E3E7EE` | Card borders, dividers |
| `--uh-icon-bg` | `#F1F5F9` | Round icon holders in feature strips |
| `--uh-navy-icon` | `#042359` | Filled navy circle icons on industry cards and process steps |

Gradients
- Stats band: `linear-gradient(90deg,#003362,#064C7A 50%,#014675)` with a faint water texture image at 10% opacity.
- CTA band: `linear-gradient(90deg,#1C376B,#1788D5 55%,#2DA5ED)` with a large water droplet photo on the right.
- Hero: white-to-sky wash on the left behind the text, photo on the right, sky wave at the bottom edge.

Rules: red is the only action color. Never use the red as a large background. Navy and white carry the page. Keep contrast AA (white on `#001E43` and on `#DD1720` is fine).

## 3. Typography

- Font: **Poppins** (Google Fonts) for everything on the public site, weights 400, 500, 600, 700, 800. Admin keeps Inter and Oswald.
- H1 (hero): 56 to 64 px desktop, 800, line-height 1.05, `--uh-ink`, with one or two words in red. Mobile 36 px.
- H2 (section title): 32 to 40 px, 700. Mobile 26 px. Keywords can be red (see "Our Mission, Vision & **Values**").
- H3 (card title): 15 to 18 px, 600 to 700.
- Eyebrow: 12 px, 700, uppercase, letter-spacing .08em, red, preceded by a 34 px red line.
- Body: 15 to 16 px, 400, line-height 1.7, `--uh-text`. Card text 13 to 14 px `--uh-muted`.
- Nav: 13 px, 600, `--uh-ink`.
- Highlight markup in CMS text: `[[word]]` renders red (example `Complete [[Water Treatment]] Solutions`).

## 4. Global components

**Header** (sticky, white, 72 px, subtle bottom shadow)
- Left: logo (round globe logo, 64 px tall, slightly overlapping the hero edge is allowed on desktop). Centre: Home, About Us, Products & Services, Brands, Industries, Contact. Active item is red with a 2 px red underline. Right: round search button (light grey circle, 36 px) and red pill button "Get a Quote →".
- Under 1024 px: logo, search, hamburger. Drawer lists the links and the red button. Products & Services may have a dropdown listing the product groups.

**Page hero (inner pages)**
- Breadcrumb (`Home > About Us`, 12 px) above the H1. H1 with a red keyword, a bold subtitle (20 px, 600, navy) and a paragraph (max 55 characters wide per line, about 460 px).
- Background: light sky wash on the left, big photo on the right (industrial plant with blue tanks or white membrane vessels), water-splash wave along the bottom edge. Products page hero is dark navy photo with white text.
- **Feature strip** overlaps the hero bottom: a white rounded card (radius 16, shadow) with 4 or 5 equal columns separated by thin vertical dividers. Each column: round icon (navy line icon in a `#F1F5F9` circle, or red for the first on About), bold title 14 px, 2 line caption 12 px muted.

**Section header**: eyebrow (red line + uppercase red label) → H2 → optional paragraph on the right (two column header on wide screens, example Products page).

**Cards**: white, 1 px `--uh-line`, radius 14, shadow `0 6px 22px rgba(10,48,92,.08)`. Image on top with radius 10 (inside padding) or full-bleed. Title navy 600. Small round red arrow button (30 px, white arrow) at the bottom right of product, industry and category cards. Hover: lift 4 px and stronger shadow.

**Buttons**: pills, 44 px high. Primary red with white text and arrow `→`. Secondary white with 1.5 px light border and navy text. Hover darkens red.

**CTA band** (before footer on every page): full width navy-to-blue gradient, water droplet photo at right, H2 white (2 lines), small white text, red pill button "Get a Free Consultation →" on the right.

**Stats band** (Home, About, Brands): gradient `--uh-grad-stats`, 4 columns with white icon, big number 28 px 700 white, label 12 px light. Thin vertical dividers.

**Footer** (`--uh-navy-deep`): 4 columns. Col 1: logo + two lines about text + round social buttons (Facebook blue, LinkedIn blue, YouTube red). Col 2 Quick Links (Home, About Us, Products & Services, Brands, Industries, Contact). Col 3 Our Products (Water Treatment Plant, Filtration Media & Chemicals, Membranes & Spare Parts, Cartridge Filters & Housing, Pumps Valves & Fittings, Instruments). Col 4 Contact Us with icons: pin, phone, mail, globe. White text, headings 15 px 600. Optional small copyright bar. Round red scroll-to-top button fixed bottom right.

**Water wave motif**: a light-blue wave image (white foam, sky blue) at the bottom of heroes and behind the About section on the right. Use as a decorative image slot `wave_decor` (CMS image, alt empty).

**Diamond photo collage** (Home About): 3 photos cropped into rotated squares (diamonds, `clip-path` or rotate 45 deg with counter-rotated image), arranged top-left, top-right and bottom-centre, with a small red diamond accent at the bottom right and a wave splash behind.

## 5. Page by page

### 5.1 Home (`01-home.png`)
1. **Top bar**: none. Header as above.
2. **Hero** (about 640 px tall): left column H1 `Complete [[Water Treatment]] Solutions` (3 lines: black / red / black), bold subtitle `For a Cleaner, Safer and Healthier Tomorrow`, paragraph (Smart Water & Technologies provides complete water treatment and filtration solutions for industries, commercial projects and communities with trusted global brands and expert support.), buttons `Explore Our Solutions →` (red) and `Contact Us` (outline). Right: wide photo of a plant with blue tanks and silver pipes beside water. A dark navy rounded band at the hero bottom right with 3 white icon items: Pure Water Better Health, Advanced Technology, Sustainable Future. Sky wave under the hero.
3. **Feature strip** (5 columns): Industrial Solutions, Wide Product Range, Global Brands, Expert Support, Sustainable Water, each with caption (Custom water treatment plants for every industry / Systems, components and consumables / Trusted international product lines / Technical advice and after-sales service / Innovative solutions for a better environment).
4. **About Smart Water & Technologies** (white, wave splash behind the collage): left eyebrow `ABOUT UH TECHNOLOGIES`, H2 `A Trusted Partner in Water Treatment Industry`, two paragraphs, red button `Learn More About Us →`. Right: diamond collage of 3 photos (aerial treatment tanks, RO skids, white membrane vessels) plus red diamond.
5. **CEO message** (background `--uh-pink`): left rounded photo of the Managing Director (portrait, 250 x 220 area, radius 12). Centre: eyebrow `CEO PROFILE`, H2 `Message from the CEO`, paragraph, handwritten signature image, `Managing Director & CEO / Smart Water & Technologies`. Right: large light-grey quote mark, quote text `Your Readiness, Our Mission` with a short red underline. Photo is a placeholder portrait until the client supplies one.
6. **Products & Services**: eyebrow `OUR PRODUCTS & SERVICES`, H2 `Complete Range of Water Treatment Solutions`, intro line. Grid row 1 (4 cards): Industrial & Commercial Water Treatment Plant, Sea Water Desalination System, Containerized & Movable Water Treatment System, Wastewater Treatment & Recycling Plant. Row 2 (5 cards, smaller): Pharmaceutical Water Filtration System, Food & Beverage Water Treatment System, Ultra-pure Water Filtration Systems, Rainwater Harvesting System, Zero Liquid Discharge Plant (ZLD). Each card: photo, title, red arrow.
7. **Global brands**: eyebrow `GLOBAL BRANDS WE SUPPLY`, line `We represent more than 100 international brands, providing genuine products with reliable support.` Row 1: 5 big logo tiles (DuPont, Toray, Toshiho, Hydranautics, Puran). Row 2: 8 smaller tiles (Purocarb, Puromangan, Micbac, Water Carb, Thermex, Lewatit, Cubelite, Aqualin). Tiles are white cards with the logo centered.
8. **Stats band**: `5+ Years of Experience`, `100+ Global Brands`, `500+ Satisfied Clients`, `Multiple Industries Served`.
9. **Footer**.

### 5.2 About (`02-about.png`)
1. Page hero: breadcrumb, H1 `About [[Us]]`, subtitle `Trusted Partner in Water Treatment Solutions`, paragraph, right photo (blue tanks plant). Feature strip 4: Experienced Team (red diamond icon), Complete Solutions, Global Brands, Customer Focus.
2. **Our company**: left photo composition: large building photo with the UH sign on top, two photos below (white membrane tubes, blue rack skids), red square accent overlapping the left edge. Right: eyebrow `OUR COMPANY`, H2 `A Reliable Partner for a [[Better Water Future]]`, three paragraphs, red button `Learn More About Us →`, water splash behind.
3. **CEO message** (pink): same block as Home.
4. **Stats band**: 5+ Years, 500+ Clients, 100+ Brands, Multiple Industries.
5. **Core values**: eyebrow `OUR CORE VALUES`, H2 `Our Mission, Vision & [[Values]]`, right paragraph. 3 cards: Our Mission (red target icon), Our Vision (red eye icon), Our Values (red diamond icon + 5 red-check bullets: Quality and Reliability, Customer Satisfaction, Innovation and Technology, Integrity and Transparency, Sustainable Environment).
6. **Facilities**: eyebrow `OUR FACILITIES & OPERATIONS`, H2 `Our Office & Technical Facilities`, row of 4 photos (office reception, membrane storage, stainless skids, control panels, radius 10), one caption line.
7. **CTA band**: `Let's Build a Cleaner, Safer and Healthier Future Together` + `Contact our team today to discuss your water treatment requirements.` + `Get a Free Consultation →`.
8. Footer.

### 5.3 Products & Services (`03-products.png`)
1. Dark hero: navy photo of stainless tanks and white membrane vessels. H1 white `Our Products [[& Services]]` (red second line), subtitle `Complete Water Treatment Solutions for All Industries`, paragraph. Feature strip as **tab strip** (5 items, anchor links with active red underline): System & Plants (red icon, active), Filtration Media & Chemicals, Components & Spare Parts, Service & Support, All Products.
2. **System & Plants**: eyebrow, H2 `Water Treatment Systems & Plants`, right intro. 3 x 3 grid of cards, each photo + title + 1 line text + `Learn More →` link + red arrow: Commercial & Industrial Water Treatment Plant (IRP & RO Plant), Sea Water Desalination System, Containerized & Movable Water Treatment System, Wastewater Treatment System (ETP, STP), Pharmaceutical Water Filtration System, Food & Beverage Water Treatment System, Ultra-pure Water Filtration System (Softener, DM, EDI, MBR & MBBR), Rainwater Harvesting System, Zero Liquid Discharge Plant (ZLD).
3. **Filtration Media & Chemicals** (background `--uh-sky-bg`): H2 `High-Quality Filtration Media & Chemicals`. 4 cards with a product photo on white (pile of activated carbon, manganese sand, ion exchange resin beads, white antiscalant powder), title, brand line in small caps (PUROCARB, MICBAC, WATER CARB / PUROMANGAN, MICBAC, WATER CARB / THERMEX, LEWATIT, CUBELITE, AQUALIN / CUBELITE, AQUALIN), `View Products →`, red arrow.
4. **Components & Spare Parts**: H2 `Water Treatment Components & Spare Parts`. 7 small tiles with cut-out product photos: Membranes, Cartridge Filters, Filter Housing, Pumps, FRP Tanks, Valves & Fittings, Instruments.
5. **CTA band**: `Need a Custom Solution for Your Water Treatment Project?` + `Get a Free Consultation →`.
6. Footer.

### 5.4 Brands (`04-brands.png`)
1. Page hero: H1 `Our Global [[Brands]]`, subtitle `Trusted Products for Reliable Water Treatment Solutions`, paragraph, right photo of white pressure vessels (RO). Feature strip 4: 100+ Global Brands, Genuine Products, Technical Support, One Stop Supply.
2. **Brand explorer** (two columns, left 230 px sidebar): search box `Search brand name…` with search icon; vertical category list with icons, active item filled red with white text: All Brands, Membranes, Filtration Media & Chemicals, Cartridge Filters & Housing, Pumps, FRP Tanks, Valves & Fittings, Instruments, Spare Parts, Others. Right: eyebrow `OUR BRANDS`, H2 `100+ Trusted Global Brands`, paragraph, small card top right `Global Brands Local Support` with a globe icon, faint world map behind. Grid 4 columns of logo cards (white, border, logo centered, brand name 600 and category 12 px muted below). Filter and search work live (client side).
   Cards (24): DuPont, Toray, Toshiho, Hydranautics (Membranes); Puran (Membranes); Purocarb (Activated Carbon); Puromangan (Manganese Sand); Micbac (Filtration Media); Water Carb (Activated Carbon); Thermex, Lewatit, Cubelite (Ion Exchange Resin); Aqualin (RO Antiscalant & Cleaner); Pentair (Filter Housing & Cartridges); Grundfos, DAB, CNP (Pumps); Fleck, Autotrol (Control Valves); Hayward (Pool & Water Treatment); GF (Piping Systems); Victaulic (Piping & Fittings); WIKA, Endress+Hauser (Instruments).
3. **Stats band**: 100+ Global Brands, 10,000+ Product Variants, 500+ Satisfied Clients, Reliable Supply & Support.
4. **CTA band**: `Looking for a Specific Brand or Product?` + `Our team is ready to help you find the right product for your water treatment project.`
5. Footer.

### 5.5 Industries (`05-industries.png`)
1. Page hero: H1 `Industries [[We Serve]]`, subtitle `Customized Water Treatment Solutions for Every Industry`, paragraph, right photo of stainless tanks and blue frames. Feature strip 4: Industry-Specific Solutions, Better Water Quality & Process Efficiency, Global Products & Technology, Technical Support & After-sales Service.
2. **Our industries**: eyebrow `OUR INDUSTRIES`, H2 `Delivering Clean Water Solutions Across [[Diverse Industries]]`, paragraph. 3 x 3 cards. Each: wide photo on top, a navy filled round icon overlapping the photo bottom-left, title, 2 to 3 line text, red arrow at the right. Cards: Industrial & Manufacturing, Food & Beverage, Pharmaceutical, Sea Water & Marine, Wastewater Treatment, Power & Energy, Commercial & Residential, Containerized & Mobile Solutions, Agriculture & Irrigation.
3. **Why choose us** (background `--uh-sky-bg`): eyebrow `WHY CHOOSE US FOR YOUR INDUSTRY`, H2 `Your Industry, [[Our Expertise]]`. 4 small cards with icon + title + subline: Customized Solutions, Reliable & Cost-Effective, Global Brands, Expert Support.
4. **Work process**: eyebrow `OUR WORK PROCESS`, H2 `From Analysis to Long-Term Support`. 4 steps in a row joined with red arrows: 01 Need Assessment, 02 Solution Design, 03 Supply & Installation, 04 After-Sales Support, each with a navy numbered circle and an icon.
5. **CTA band**: `Looking for a Water Treatment Solution for Your Industry?` + `Let's discuss your requirements and find the right solution.`
6. Footer.

### 5.6 Contact (`06-contact.png`)
1. Page hero: H1 `Get in [[Touch]]`, subtitle `We are here to support your Water Treatment Needs`, paragraph, right photo of the office building with the round UH sign. Feature strip 4: Expert Support, Quotation Assistance, Technical Consultation, Long-Term Partnership.
2. **Two columns**:
   - Left card: eyebrow `SEND US A MESSAGE`, H2 `Request a Quotation or Ask a Question`. Form: Your Name*, Company Name, Email Address*, Phone Number*, Industry (select), Subject* (select), Your Message* (textarea 5 rows), full-width red pill `Send Message →`. Inputs: white, 1 px `--uh-line`, radius 10, 44 px high, placeholder grey.
   - Right: eyebrow `OUR LOCATIONS`, H2 `Our Offices in Bangladesh`, line. Two office cards side by side: photo on top (Dhaka building, Chattogram skyline), red map-pin + `Dhaka Office` / `Chattogram Office`, address, phone, email, hours (`Sat - Thu: 9:00 AM - 6:00 PM (Friday Closed)`). Under them a wide map card with two red pins labelled Dhaka Office and Chattogram Office and zoom controls (static map image, see section 7).
3. **CTA band** (above the info cards on this page): `Need a Customized Water Treatment Solution for Your Project?` + `Get a Free Consultation →`.
4. **Additional contact information**: eyebrow `CONTACT INFORMATION`, H2 `Additional Contact Information`. 4 cards: Call Us (red phone icon, two numbers), Email Us (red mail icon, info@ and sales@), Working Hours (red clock icon), Follow Us (red headset icon + 3 round social buttons).
5. Footer.

## 6. Responsive
- Desktop 1200 container, tablet 768 to 1023: strips become 2 columns, grids 2 columns, hero photo moves under the text. Mobile under 640: 1 column, strips 2 x 2 or horizontal scroll snap, tab strip scrolls horizontally, brand sidebar becomes a horizontal chip row above the grid, form fields stack, sticky bottom bar with Call and WhatsApp, footer columns stack.
- Hero text never overlaps the photo on small screens. Minimum tap target 44 px.

## 7. Images and logos
- Logo: `/design/website/uh-logo.png` (round globe, teal ring, red name). Use as the header and footer logo (upload through CMS > Header and Footer, default is this file). Do not redraw it. In the footer it sits on navy, keep its white inner disc.
- Photos: generate each from the `image_prompt` in `03-website.json` and from the references (bright, photorealistic, blue tanks, stainless skids, white RO vessels, aerial clarifiers, bottled water line, rainwater tanks, containerized plant, offices). Missing slots use `DemoImage` (teal-to-navy gradient with icon). Add slots for the new sections: `ceo_photo`, `ceo_signature`, `about_building`, `facility_1..4`, `office_dhaka`, `office_ctg`, `wave_decor`, `cta_droplet`, `media_carbon`, `media_sand`, `media_resin`, `media_antiscalant`, and `part_membrane`, `part_cartridge`, `part_housing`, `part_pump`, `part_frp`, `part_valves`, `part_instruments`.
- Brand tiles: **do not copy real trademark logos.** Render each brand as a styled text wordmark (bold, brand-like color) inside the white card. The client uploads the real logo files in CMS > Brands, which then replace the wordmark automatically.
- Map: static decorative map image with two pins (slot `map_image`), plus CMS field `map_embed_url` (optional, not used in Phase 1). No external map script.

## 8. CMS mapping (every part editable)
Add or update these section types in `04-cms.json` style (schema-driven inspector), all fields editable, all images through `ImageField`:

| Section type | Editable fields |
|---|---|
| `hero_photo` | breadcrumb on/off, headline with `[[highlight]]`, subtitle, paragraph, up to 2 buttons (label, link, style), photo, wave on/off, theme (light or dark), trust band items (icon, text, max 3) |
| `feature_strip` | items (icon, title, caption), 4 or 5, style (icon circle or red icon), mode (static or tab-anchors) |
| `about_diamond` | eyebrow, headline, 2 paragraphs, button, 3 photos, accent on/off |
| `about_company` | eyebrow, headline, 3 paragraphs, button, 3 photos |
| `ceo_message` | eyebrow, title, message, signature image, name, role, photo, quote text, background |
| `card_grid_photo` | eyebrow, headline, intro, columns (3,4,5), cards (photo, title, text, link, arrow on/off) |
| `media_cards` | same as card_grid_photo with brand line field |
| `parts_strip` | tiles (image, label, link) |
| `brand_wall` | eyebrow, line, tiles from the Brands collection (logo or wordmark), rows 5 + 8 |
| `brand_explorer` | search on/off, categories, brands (from collection), columns |
| `stats_band` | 4 items (icon, number, label), background image |
| `values_cards` | eyebrow, headline, intro, cards (icon, title, text or checklist) |
| `facility_gallery` | eyebrow, headline, 4 photos with alt, caption |
| `industry_cards` | eyebrow, headline, intro, cards (photo, icon, title, text, link) |
| `why_choose` | eyebrow, headline, 4 items (icon, title, subline), background |
| `process_steps` | eyebrow, headline, steps (number, icon, title, text) |
| `cta_band` | headline, text, button label and link, droplet image |
| `contact_form` | eyebrow, headline, field list (toggle each), subject options, industry options, button label, success text |
| `office_cards` | eyebrow, headline, intro, offices (photo, label, address, phone, email, hours) |
| `map_card` | image, pins (label, x, y) |
| `info_cards` | eyebrow, headline, 4 cards (icon, title, lines) |
| `page_footer` / `header` | in Header and Footer editor: logo, nav, button, footer about text, link groups, contact lines, social, copyright |

Headline fields accept `[[highlight]]` markup (rendered red, stored as text, sanitized). The Home hero, About hero and so on are normal pages made of these sections, reorderable, hideable and duplicable in the CMS page editor.

## 9. Content notes to confirm with the client
- Phone numbers in the references are placeholders (`+880-XXX-XXXXXX`). Use the real number and email from `03-website.json` (`+880 1865562283`, `info@smartwater.example`, `www.smartwater.example`).
- Office addresses in the reference differ from the company profile. Use the profile addresses from `03-website.json` (Dhaka: Pritom Zaman Tower, Level-10, 37/2 Box Culvert Road, Purana Paltan; Chattogram: Agrabad Shopping Complex, 2nd Floor, S.K. Mujib Road, Agrabad). Confirm.
- Brand spellings: use `Toshiho` and `Hydranautics` as shown on the Brands page (the Home logo row shows `Hydronatics`, treat as a typo). Confirm with the client.
- CEO name, photo and signature are placeholders. Show label `Managing Director & CEO` only.
- Numbers (5+ years, 100+ brands, 500+ clients) come from the references. Confirm before launch.
- Pages not in the references (Projects, Request a Quote, product detail pages) follow this same system: same header, hero with feature strip optional, cards, CTA band, footer.

## 10. Acceptance checklist
- [ ] Each of the 6 pages matches its PNG at 1440 px: section order, columns, spacing, colors, fonts, radius, shadows.
- [ ] Only the tokens in `website-tokens.css` are used for color. No other reds or blues appear.
- [ ] Headlines are Poppins, dark navy, with red highlighted keywords exactly as in the references.
- [ ] Header, feature strip overlap, CTA band, stats band and footer are identical on every page.
- [ ] Diamond collage, water waves and red diamond accent are present on Home and About.
- [ ] Brand filter and search work on the Brands page.
- [ ] Contact form validates and creates an inquiry and a CRM lead (Phase 1 mock).
- [ ] Every text and image above is editable in the CMS and appears after Publish.
- [ ] Responsive at 1440, 1024, 768 and 390 px without overflow.
- [ ] Lighthouse mobile performance 90+ on `/`.
