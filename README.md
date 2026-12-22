# Smart Water & Technologies: Admin Panel

CRM, Inventory/POS, Procurement, Accounts/HR and permissions for Smart Water & Technologies.
Same system and same operations as the UH Technologies admin panel, with Smart Water branding (name, logo, green and blue colours).
The public website pages are switched off: `/` opens the sign-in page. Customer quotation links (`/q/...`) and invoice links (`/i/...`) still work.

## Vercel (demo)

1. Vercel > Add New > Project > import this repository.
2. Leave the settings as they are: `vercel.json` sets the install command, build command (`npm run build:vercel`) and output folder (`dist/client`).
3. Deploy. Open the link, choose a role chip on the sign-in page, password `Demo@1234`.

On Vercel the panel runs in **demo mode**: data is kept in each visitor's browser (sample data, private to that browser, reset with "Reset demo data" in Settings). Nothing is shared between users and nothing is stored on a server.

## Real data (own server + MySQL)

The same code runs on Node + MySQL (`server/`). See `docs/10-CPANEL-DEPLOY.md` and `README-DEPLOY.md` (they still use the UH Technologies name in places). `npm run build:cpanel` makes `smart-water-cpanel.zip`.

## Develop

```bash
npm install --legacy-peer-deps
npm run dev          # demo mode on localhost
npm test             # business rules
npm run build:vercel # what Vercel runs
```

## Branding

- Name and tagline: search the code for `Smart Water & Technologies`.
- Logo: `public/brand/logo.png` (full), `public/brand/logo-icon.png` (square icon), `src/assets/uh-logo.png.asset.json` (points to the icon), `src/components/inventory/invoiceBrand.ts` (icon embedded for PDFs).
- Colours: `--red` is the green accent, `--navy` is the blue (`src/styles/uh.css`).
