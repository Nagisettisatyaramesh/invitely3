# Vastraa Villa: the digital couture house

Next.js storefront (`couture/`) in front of the Express and PostgreSQL API (`server/`) and the back office (`admin/`).
The earlier static storefront at the repository root is separate and unchanged in role.

| Address | What it is |
|---|---|
| http://localhost:3000 | This storefront |
| http://localhost:3000/admin | Back office, served through the storefront |
| http://localhost:4000 | API, plus the earlier storefront |

## Run locally (Windows)
PostgreSQL and `server/.env` must already be set up (see the root README). Use `npm.cmd` if PowerShell blocks `npm`.

Window 1, the API. `migrate` only adds tables, columns and starter website content. It does not reset your data.
```powershell
cd "C:\Vastra Villa\server"
npm.cmd install
npm.cmd run migrate
npm.cmd start
```
Window 2, the storefront:
```powershell
cd "C:\Vastra Villa\couture"
npm.cmd install
npm.cmd run dev
```
For the speed customers will see, use `npm.cmd run build` and then `npm.cmd start`.

## Settings
`couture/.env.local` (copy from `.env.example`; the defaults work locally)

| Name | Purpose |
|---|---|
| `API_URL` | Address of the API. Read at build time and at run time |
| `NEXT_PUBLIC_SITE_URL` | Public address, used for canonical links, the sitemap and sharing |
| `SHOW_DEMO_NOTICE` | Set to `0` to remove the "demonstration" line in the footer once real products and photographs are in |

`server/.env` (see `server/.env.example`)

| Name | Purpose |
|---|---|
| `DATABASE_URL`, `JWT_SECRET` | Required. Use a long random secret |
| `NODE_ENV` | `production` on a live server: turns off simulated payments and on-screen sign-in codes |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Online payment and refunds |
| `RAZORPAY_WEBHOOK_SECRET` | Webhook `https://YOUR-API/api/pay/razorpay/webhook`, event `payment.captured` |
| `UNPAID_ORDER_HOURS` | How long an unpaid order holds stock (default 2) |
| `TRUST_PROXY` | Number of proxies in front of the API. Needed so rate limits apply per visitor |

## Database
`server/db/schema.sql` is the whole schema and is safe to run again; `npm run migrate` applies it. `npm run setup` also loads 24 demonstration sarees, so do not use it on a database that already has your data.

## Put it online
Deployed on Vercel (team `ramesh22`) as separate projects, apart from the older static `vastra-villa` project:

| Project | Folder | Address |
|---|---|---|
| `vastra-villa-couture` | `couture/` | https://vastra-villa-couture.vercel.app (back office at `/admin`) |
| `vastraa-villa-boutique` | `couture/`, branch `feature/silk-boutique` | https://vastraa-villa-boutique.vercel.app (back office at `/admin`) |
| `vastra-villa-api` | `server/`, with a copy of `admin/` | https://vastra-villa-api.vercel.app |

The database is Prisma Postgres (`vastra-villa-db`, Singapore) and uploads go to Vercel Blob (`vastra-villa-uploads`). Deployments are made by hand, API first:
```powershell
cd "C:\Vastra Villa\server"
npm.cmd run vercel:prepare
vercel deploy --prod
cd "C:\Vastra Villa\couture"
vercel deploy --prod
```
- Run `npm run migrate` with `DATABASE_URL` set to the live database whenever `schema.sql` changes.
- Vercel refuses uploads over 4.5 MB, so the live limit is 4 MB a file (3D models included). Upload large sets of photographs in small batches.
- Sign-in rate limits are kept in memory, so they are approximate when Vercel runs several copies of the API.
- On Vercel `TRUST_PROXY` is not needed; visitor addresses were checked and cannot be forged.
- To host the API elsewhere, use any always-on Node 20+ host with a persistent disk, run `npm run migrate` and `npm start`, then change `API_URL` and redeploy the storefront.

## Before opening to customers
- Connect an SMS provider. The queue exists (`notify` in `server/src/services.js`) but **no provider's sending code is written**, so customers cannot receive sign-in codes on a live site yet. Guest checkout works without it.
- Add Razorpay keys and make one real test-mode payment and refund.
- Fill in store details and GSTIN (**Settings**), the returns policy and social links (**Website content**). Blank items are hidden from shoppers.
- Have the privacy and terms pages reviewed by a professional.
- Confirm the weaving and brand-story wording is true of your business.
- Replace the demonstration products, prices and photographs (`assets/README.md`).

## Tests
Both create orders and change stock. Use a throwaway database only.
```powershell
node test/e2e.js http://localhost:4100
node test/shop.js
```
`test/e2e.js` runs against a server you started. `test/shop.js` starts its own, and refuses to run unless the name in `DATABASE_URL` contains `test`.

## How it is put together
- `app/` pages. Product and listing data is never cached, so price and stock are always current.
- `components/three/` the silk: `silk-shader.ts` (cloth, two-tone dye, zari), `zari.ts` (motifs drawn in code), `HeroSilk`, `SilkInstallation`, `ModelViewer` (GLB).
- `lib/hooks.ts` chooses full 3D, a still frame (reduced motion) or photographs only (weak device or no WebGL).
- A saree shows a 3D view only when a model of that saree is uploaded: **Products > a saree > 3D model**.
- **Come closer** (`components/Studio.tsx`, `Inspector.tsx`) shows up to five in-stock sarees: those with a 3D model first, then those whose fabric, border or pallu is marked under **Products > a saree**. Captions repeat what the catalogue records, nothing more.
- 3D scenes start only after the page has loaded and the browser is idle, and compile in the background (`three/Precompile.tsx`). Keep it that way: it is what keeps phones responsive.
- Menus (`MegaMenu.tsx`) are built from the live catalogue, so every entry leads to sarees.
- **Add to bag** and **Buy now** check live stock first. Buy now adds to the bag and opens checkout, so anything already in the bag is included.
- After updating, run `node db/migrate.js` in `server/` and deploy the API before the website: the homepage reads new data from it.
- Motion uses CSS and GSAP. Framer Motion was left out because nothing needed it.

The boutique in the hero is drawn by `scripts/boutique` (run `walk.js` in the page served by `serve.mjs`). The two seated women come from one free-licence photograph, Pexels 16132281; their sarees are not shop items.
