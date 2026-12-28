# Anika Jewellery — Full-Stack E-commerce & Admin Platform

Full-stack e-commerce storefront, administrative console, and serverless backend for **Anika Jewellery** (`www.anikafashion.in`). The repository combines a React 19 + Vite SPA deployed on **Cloudflare Workers** (with legacy Vercel config retained), a **Supabase** PostgreSQL + Auth + Edge Functions backend, **Cloudflare R2** media storage, **Razorpay** payments and refunds, **iCarry** + manual courier fulfillment, and **WhatsApp / Brevo / Telegram** messaging.

---

## Table of Contents

- [System Architecture](#system-architecture)
- [Key Features](#key-features)
- [Repository Layout](#repository-layout)
- [Local Development Setup](#local-development-setup)
- [Frontend (`web/`)](#frontend-web)
- [Backend & Edge Functions (`supabase/functions/`)](#backend--edge-functions-supabasefunctions)
- [Environment Variables & Secrets](#environment-variables--secrets)
- [Database Schema & Migrations (`supabase/`)](#database-schema--migrations-supabase)
- [Deployment, CI/CD & Infrastructure](#deployment-cicd--infrastructure)
- [AI-Assisted Development (`.agent/` & `openspec/`)](#ai-assisted-development-agent--openspec)

---

## System Architecture

```mermaid
flowchart TD
    User["Customers & Admins"] --> EdgeHost["Cloudflare Workers (wrangler.jsonc)"]
    Crawlers["Search & Social Crawlers"] --> EdgeHost

    subgraph Frontend ["Frontend - React 19 / Vite (web/)"]
        EdgeHost --> Worker["Worker Router (worker.mjs)"]
        Worker -- "Static assets & SPA fallback" --> SPA["Storefront & Admin SPA"]
        Worker -- "OG HTML & JSON-LD" --> Preview["Crawler Preview (preview.mjs)"]
        Worker -- "/sitemap.xml" --> Sitemap["Dynamic Sitemap (sitemap.mjs)"]
        SPA --> Zustand["Zustand Store & Guest localStorage"]
    end

    subgraph Supabase ["Backend - Supabase"]
        Auth["Auth (WhatsApp OTP & Email OTP)"]
        DB["PostgreSQL + RLS + pg_cron"]
        Realtime["Realtime (New Order Alerts)"]
        Functions["Deno 2 Edge Functions"]
        Vault["Supabase Vault (Cron Secret)"]
    end

    subgraph Storage ["Media Storage"]
        R2["Cloudflare R2 Bucket"]
    end

    subgraph External ["External Integrations"]
        Razorpay["Razorpay (Payments, Webhooks, Refunds)"]
        ICarry["iCarry API (Booking, Label, Tracking, Webhooks)"]
        WhatsApp["Meta WhatsApp Cloud API (OTP & Tracking)"]
        Brevo["Brevo API (Order Emails)"]
        Resend["Resend SMTP (Auth Email OTP)"]
        Telegram["Telegram Bot API (Optional Order Alerts)"]
    end

    SPA --> Auth
    SPA --> DB
    SPA --> Realtime
    SPA --> Functions
    Preview --> DB
    Sitemap --> DB
    Auth --> Resend
    Auth -- "Send SMS Hook" --> Functions
    DB -- "pg_cron (every 30 min)" --> Functions
    Vault --> DB
    Functions --> DB
    Functions --> R2
    Functions --> Razorpay
    Functions --> ICarry
    Functions --> WhatsApp
    Functions --> Brevo
    Functions --> Telegram
```

---

## Key Features

### Storefront
- **Catalog & discovery**: Home sections (Hero, Collections, Best Sellers powered by `get_best_selling_product_ids`, New Arrivals, Offers, Necklace Showcase, Customer Experiences), search bar, multi-category product support (`product_categories`), and variant selection/starting-price logic (`productOptions.js`, `productPrice.js`).
- **Out-of-stock visibility control**: Global `show_out_of_stock` toggle stored in `store_settings` and reflected across storefront listings, search, and category filters.
- **Guest shopping**: Cart and wishlist persist in `localStorage` (`anika_guest_cart`, `anika_guest_wishlist`) for unauthenticated visitors and safely merge into the user's account on sign-in (preserving the larger quantity per product/size/color variant and inserting only new wishlist items).
- **Passwordless authentication**: Default **WhatsApp OTP** login/signup (with rate-limited linking to existing email accounts via `whatsapp-link-auth`) plus **Email OTP / Magic Link** authentication.
- **Checkout & payments**: Online checkout powered by **Razorpay** (`isCODAvailable = false` in `shippingAddress.jsx`), Indian pincode lookup and validation, state-wise shipping rates (`shipping_rates`), and idempotent order finalization shared between client verification and `razorpay-webhook`.
- **Order tracking & policies**: Customer profile (`/profile/*`), order history, live tracking (`/profile/orders/track/:orderId`, `/track-order/:orderId`), and policy pages (`/terms`, `/privacy`, `/payments`, `/shipping-policy`, `/cancellations-returns`, `/faq`).
- **SEO & analytics**: Dynamic `/sitemap.xml` and crawler-aware Open Graph / Twitter / JSON-LD `Product` metadata served at the edge, `robots.txt`, canonical tags, and Meta Pixel (`PageView` tracking on route changes).

### Admin Console (`/admin/*`)
Protected by `AdminRoute` (backed by `public.admin_users`):
- **Dashboard & Analytics**: Live KPIs, 7-day revenue/customer chart, sales by category, recent orders, low-stock alerts, top customers, and real-time new-order notifications (Supabase Realtime + browser notification + chime).
- **Catalog management**: Categories, subcategories, products (multi-category, draft/publish, out-of-stock visibility toggle), variants, and image uploads compressed client-side and stored in Cloudflare R2.
- **Order fulfillment**:
  - **iCarry** shipment booking, label printing, live tracking sync, retry booking, and cancellation (`shipment_only` vs. `whole_order`).
  - **Manual fulfillment** (`ManualShippingCard.jsx`) for external couriers (ST Courier, Indian Post via Track123, Franch Express via Track123, and From Shop pickup).
  - **Barcode scanning** via device camera (`html5-qrcode`) or USB/Bluetooth hardware scanner (`useHardwareBarcodeScanner.js` + audio feedback).
  - **Razorpay refunds** (`initiate-refund`) with duplicate-refund guards.
  - **WhatsApp tracking notifications** (`send-whatsapp-tracking`) with duplicate-send tracking (`whatsapp_tracking_sent_at`).
  - **CSV export** (`ExportOrdersModal.jsx`) with date presets and status filters.
- **Thermal invoices**: Print queue (`/admin/invoices`) with printed/unprinted filtering (`invoice_printed`), batch printing, auto-print preference, and tax-inclusive totals (`Incl. taxes`).
- **Customers & content**: Customer directory with pagination, DB search, recent-visit details, and admin-only account deletion (`delete-customer`); banners, social media videos (`social_videos`), and settings pages (Store Info, Contact, Shipping Rates, Payment, Admin Account, Notification, Policies, Danger Zone).

---

## Repository Layout

```text
anika-fashion-ecom/
├── .github/workflows/deploy.yml   # CI/CD: Terraform/API fallback, DB migrations, Edge Functions
├── .agent/                        # AI agent rules and workflows (OpenSpec, Graphify, PR/commit)
├── openspec/                      # Spec-driven capability models & archived change proposals
├── scripts/
│   └── deploy_local.ps1           # PowerShell helper for dev Terraform + pooler + db push
├── supabase/
│   ├── config.toml                # Local Supabase stack & Edge Function config
│   ├── schema.sql                 # Full consolidated PostgreSQL schema reference
│   ├── seed.sql                   # Local seed data (admin/customer users, catalog, sample orders)
│   ├── templates/magic_link.html  # Email OTP / Magic Link template
│   ├── migrations/                # Sequential versioned SQL migrations
│   └── functions/                 # Deno 2 Edge Functions + _shared/ helpers
├── terraform/
│   ├── main.tf                    # Orchestrates Supabase module (AWS static_site commented out)
│   ├── variables.tf               # Input variables
│   ├── environments/              # dev.tfvars.example & prod.tfvars.example
│   └── modules/
│       ├── supabase/              # Project/branch creation & Auth/Resend SMTP settings
│       └── static_site/           # Legacy AWS S3 + CloudFront module (unused)
└── web/
    ├── wrangler.jsonc             # Cloudflare Workers config (primary frontend host)
    ├── cloudflare/                # worker.mjs, preview.mjs (OG/JSON-LD), sitemap.mjs
    ├── vercel.json                # Legacy Vercel config (paired with web/api/)
    ├── api/                       # Legacy Vercel serverless handlers (og.js, sitemap.js)
    ├── public/                    # _headers, robots.txt, manifest.json, static sitemap, icons
    ├── scripts/                   # generate-sitemap.js, migrate-to-r2.js
    ├── tests/                     # Node test suite (guestShopping, productOptions, productPrice)
    └── src/
        ├── App.jsx                # Master route table & PageView tracking
        ├── account/               # WhatsApp/Email OTP login, signup, verification
        ├── admin/                 # Protected admin portal, components, hooks, utils
        ├── components/            # Storefront sections, cart, checkout, policies, SEO
        ├── hooks/                 # useStore (Zustand), useAdmin, useAdminData
        ├── lib/supabase.js        # Supabase browser client
        ├── product/               # Category listing & filter page
        ├── profile/               # Profile, orders, tracking, addresses, wishlist, account
        ├── services/              # API wrappers (auth, product, order, shipping, whatsapp, etc.)
        └── utils/                 # Guest storage, price/option logic, CSV export, compression, etc.
```

---

## Local Development Setup

### Prerequisites
- **Node.js** 18+
- **Docker Desktop** (for the local Supabase stack)
- **Supabase CLI** (global or via `npx`)

### 1. Install Dependencies
```bash
npm install
npm --prefix web install
```

### 2. Start Local Supabase
Make sure Docker Desktop is running, then from the repository root:
```bash
npm run supabase:start
```
This runs `supabase start && supabase db reset && supabase db query --local -f supabase/seed.sql`, applying all migrations and loading seed data.

Default local URLs:
- **API**: `http://127.0.0.1:54321`
- **Database**: `postgresql://postgres:postgres@127.0.0.1:54322/postgres`
- **Studio**: `http://localhost:54323`
- **Inbucket** (local email catcher): `http://localhost:54324`

### 3. Serve Edge Functions Locally
Copy [supabase/functions/.env.example](supabase/functions/.env.example) to `supabase/functions/.env.development.local` and fill in the secrets for the functions you want to test (see [Environment Variables & Secrets](#environment-variables--secrets)). Then run:
```bash
npm run supabase:functions:serve
```
This serves functions with `--no-verify-jwt` at `http://127.0.0.1:54321/functions/v1/` (use `npm run supabase:functions:serve:prod` for `.env.production.local`).

### 4. Configure Frontend Environment
Copy [web/.env.example](web/.env.example) to `web/.env.local`:
```env
VITE_SUPABASE_URL="http://127.0.0.1:54321"
VITE_SUPABASE_ANON_KEY="<local anon key from supabase status>"
VITE_RAZORPAY_KEY_ID="rzp_test_..."
VITE_R2_PUBLIC_URL="https://<your-r2-public-domain>"
```

### 5. Start the Storefront Dev Server
```bash
npm run dev
```
Open `http://localhost:5173`. (Vite `server.allowedHosts` allows `.ngrok-free.dev`, `.ngrok-free.app`, and `.ngrok.io` for testing webhooks locally.)

### 6. Local Login Testing
Seeded accounts from [supabase/seed.sql](supabase/seed.sql):
- **Customer**: `customer@example.com`
- **Admin**: `admin@anika.com`

To sign in locally without WhatsApp credentials:
1. Visit `http://localhost:5173/account/login` and switch to **Email** mode.
2. Enter either seeded email and click **Send OTP**.
3. Open **Inbucket** at `http://localhost:54324` and copy the 6-digit OTP code.
4. Enter the code on `/account/otp-verify`. Admins can then access `http://localhost:5173/admin`.

---

## Frontend (`web/`)

### Tech Stack
- **Core**: React 19, Vite 6, React Router DOM 7
- **State**: Zustand 5 (`web/src/hooks/useStore.js`) with `localStorage` persistence for guest cart/wishlist and cached `show_out_of_stock` setting
- **Backend Client**: `@supabase/supabase-js`
- **UI & Utilities**: Pure CSS with custom properties, `@fontsource/cinzel`, `@fontsource/inter`, Google Fonts (`Cinzel`, `Noto Serif`, `Yeseva One`), `react-icons`, `swiper`, `browser-image-compression`, `html5-qrcode`, `jsbarcode`, `web-vitals`

### Scripts
Run from `web/` (or with `--prefix web`):
- `npm run dev` — start Vite dev server
- `npm run build` — build production bundle into `web/dist` (strips `console` and `debugger` via esbuild)
- `npm run preview` — preview `web/dist` locally
- `npm run sitemap` — regenerate static fallback `web/public/sitemap.xml`

### Unit Tests
Tests use Node's built-in test runner (`node:test`):
```bash
cd web && node --test tests/*.test.js
```
Current suites:
- [web/tests/guestShopping.test.js](web/tests/guestShopping.test.js) — guest cart/wishlist persistence and sign-in merge behavior
- [web/tests/productOptions.test.js](web/tests/productOptions.test.js) — variant size/color resolution and legacy label handling
- [web/tests/productPrice.test.js](web/tests/productPrice.test.js) — starting price, MRP, and sold-out price rules

### One-Off R2 Media Migration Script
[web/scripts/migrate-to-r2.js](web/scripts/migrate-to-r2.js) migrates legacy `supabase.co/storage` image URLs across `products`, `product_variants`, `categories`, and `subcategories` into Cloudflare R2 by invoking the `upload-image` Edge Function. Requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `VITE_R2_PUBLIC_URL` in `web/.env` (or environment).

---

## Backend & Edge Functions (`supabase/functions/`)

All Edge Functions run on **Deno 2** with `verify_jwt = false` in [supabase/config.toml](supabase/config.toml) and handle their own auth, admin role verification, or webhook HMAC/token checks internally. Shared modules live under `supabase/functions/_shared/` (`bookShipment.ts`, `cors.ts`, `finalizeOrder.ts`, `icarry.ts`, `icarryHelpers.ts`, `icarryStatus.ts`, `types.ts`, `whatsappOtp.ts`).

| Function | Auth Model | Purpose |
| :--- | :--- | :--- |
| `razorpay` | User JWT | Actions: `create_order` (server-side price validation, creates `pending_orders`), `verify_payment` (HMAC verification + idempotent `finalizeOrder`), `deduct_stock`. |
| `razorpay-webhook` | HMAC (`X-Razorpay-Signature`) | Handles `payment.captured` and `order.paid` events using `RAZORPAY_WEBHOOK_SECRET` and runs `finalizeOrder` idempotently. |
| `initiate-refund` | Admin JWT | Initiates full/partial Razorpay refunds and guards against duplicate refunds. |
| `icarry` | Public (`pincode`), User JWT (`track`), Admin JWT (others) | Actions: `pincode`, `track` (owner/admin, 5-min cooldown for non-admins), `label`, `cancel` (`shipment_only` or `whole_order`), `retryBooking`, `updateCourierStatus`. |
| `icarry-webhook` | Shared token (`ICARRY_WEBHOOK_TOKEN`) | Handles `sync_status` callbacks (JSON or urlencoded) with constant-time token comparison. |
| `icarry-sync` | Cron secret (`x-cron-secret` / Bearer) | Batch-syncs up to 50 active non-manual iCarry shipments (100s budget). Triggered every 30 min via `pg_cron`. |
| `send-order-email` | Internal secret or authorized caller | Sends transactional order notification emails via **Brevo** API and optional **Telegram** bot alerts. |
| `send-whatsapp-otp` | Standard Webhooks (`SEND_SMS_HOOK_SECRET`) | Supabase Auth `send_sms` hook that delivers login/signup OTPs via Meta WhatsApp Cloud API. |
| `whatsapp-link-auth` | Public (rate-limited via DB) | Checks whether a phone matches an existing auth user or unlinked email profile (`resolve_whatsapp_login_target`) and sends a WhatsApp OTP to link the account. |
| `send-whatsapp-tracking` | Admin JWT | Sends WhatsApp shipment tracking template messages (`WHATSAPP_TEMPLATE_NAME`) with duplicate-send guard (`whatsapp_tracking_sent_at`). |
| `whatsapp-webhook` | Meta verify token (`GET`) / `WHATSAPP_APP_SECRET` HMAC (`POST`) | Handles Meta WhatsApp webhook handshake and receives status/reply events. |
| `upload-image` | *No auth check in handler (verify before exposing)* | Uploads (`POST`) and deletes (`DELETE`) media objects in **Cloudflare R2** using S3-compatible API (`@aws-sdk/client-s3`). |
| `delete-customer` | Admin JWT | Deletes a customer account (prevents self-deletion). |

> **Deployment note:** `upload-image` is present in `supabase/functions/` and `supabase/config.toml` but is **not** currently deployed by `.github/workflows/deploy.yml`—deploy it manually when updating it (`supabase functions deploy upload-image --no-verify-jwt --project-ref <ref>`). Additionally, `supabase/config.toml` still contains a legacy `[functions.ekart]` entry from before shipping migrated to iCarry; the `ekart` function directory has been removed.

---

## Environment Variables & Secrets

### Frontend (`web/.env.local` / build env & Cloudflare Worker vars)
| Variable | Required | Used By |
| :--- | :--- | :--- |
| `VITE_SUPABASE_URL` | Yes | Browser client, Cloudflare Worker (`preview.mjs`, `sitemap.mjs`), legacy Vercel API |
| `VITE_SUPABASE_ANON_KEY` | Yes | Browser client, Cloudflare Worker, legacy Vercel API |
| `VITE_RAZORPAY_KEY_ID` | Yes | Razorpay checkout modal (`shippingAddress.jsx`) |
| `VITE_R2_PUBLIC_URL` | Yes (for images) | Public CDN base URL for R2 uploads (`productService.js`, `bannerService.js`, `migrate-to-r2.js`) |

> Note: `web/.env.example` currently omits `VITE_R2_PUBLIC_URL`; add it to your local and deployment configs.

### Edge Functions (`supabase/functions/.env.development.local` or Supabase Secrets)
`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase.

| Group | Variables |
| :--- | :--- |
| **Razorpay** | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| **iCarry Shipping** | `ICARRY_USERNAME`, `ICARRY_KEY`, `ICARRY_PICKUP_ADDRESS_ID`, `ICARRY_WEBHOOK_TOKEN`, `CRON_SECRET` |
| **Seller Info** | `SELLER_NAME`, `SELLER_ADDRESS`, `SELLER_GST_TIN`, `SELLER_PHONE`, `SELLER_PIN` *(configured via GitHub Actions vars in CI)* |
| **WhatsApp Cloud API** | `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_API_VERSION`, `WHATSAPP_TEMPLATE_NAME` (tracking, default `order_confirmation_msg`), `WHATSAPP_TEMPLATE_LANG` (default `en_US`), `WHATSAPP_OTP_TEMPLATE_NAME` (default `anika_login_otp`), `WHATSAPP_OTP_TEMPLATE_LANG` (default `en`), `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_TEST_PHONE` (optional) |
| **Auth Hook** | `SEND_SMS_HOOK_SECRET` (Supabase Standard Webhooks format: `v1,whsec_...`) |
| **Email & Alerts** | `INTERNAL_FUNCTION_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `ADMIN_NOTIFY_EMAIL`, `TELEGRAM_BOT_TOKEN` (optional), `TELEGRAM_CHAT_ID` (optional) |
| **Cloudflare R2** | `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL` |

> **CI secret note:** `.github/workflows/deploy.yml` currently pushes only `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `SELLER_*` via `supabase secrets set`. Configure all remaining secrets (iCarry, WhatsApp, Brevo, Telegram, R2, webhook, and internal/cron secrets) directly in each Supabase project's Edge Function secrets (and add `cron_secret` to Supabase Vault for the `pg_cron` job). Always override default fallback tokens such as `WHATSAPP_VERIFY_TOKEN` in production.

---

## Database Schema & Migrations (`supabase/`)

Reference schema: [supabase/schema.sql](supabase/schema.sql). Versioned migrations: [supabase/migrations/](supabase/migrations/).

### Core Tables
| Table | Description |
| :--- | :--- |
| `admin_users` | Authorized admin user IDs and roles (`role = 'admin'`). |
| `profiles` | Customer profile data (with placeholder-cleaning triggers). |
| `addresses` | Saved customer shipping addresses. |
| `categories` / `subcategories` | Catalog taxonomy (slug, sort order, image, active state). |
| `products` / `product_categories` / `product_variants` | Products, many-to-many category links, size/color/price/stock variants, and `show_out_of_stock`. |
| `cart_items` / `wishlist_items` | Persistent cart and wishlist records for authenticated users. |
| `pending_orders` | Pre-payment checkout snapshots (with `attempt_id`) used for idempotent finalization. |
| `orders` / `order_items` / `order_id_seq` | Orders (unique `razorpay_order_id`, iCarry & manual fulfillment fields, `invoice_printed`, `is_packed`, `admin_email_sent_at`, `whatsapp_tracking_sent_at`), line items, and sequential order IDs. |
| `banners` / `social_videos` | Homepage banners and social media video embeds. |
| `shipping_rates` | Configurable state-wise shipping fees and free-shipping thresholds. |
| `store_settings` | Key/value global store settings (e.g., `show_out_of_stock`). |
| `whatsapp_otp_rate_limits` | Per-phone rate limiting for WhatsApp account-linking OTP requests. |

### Key PostgreSQL Functions & Triggers
- `handle_new_user()` — populates profiles on signup (supports email and phone users, guards placeholders).
- `check_user_exists(email_to_check)` / `check_phone_exists(phone_to_check)` — account lookup helpers.
- `resolve_whatsapp_login_target(phone_to_check)` — resolves direct phone accounts vs. unlinked email accounts.
- `generate_order_id()` / `set_order_id()` — sequential order ID generation.
- `deduct_order_stock(p_order_id)` — atomic stock deduction guarded by `stock_deducted`.
- `get_best_selling_product_ids(limit_count)` — best-seller ranking from qualifying orders.
- `delete_own_user()` — self-service user deletion.
- `is_blank()` / `clean_profile_placeholders()` / `fill_profile_from_address()` — profile data hygiene.

### Scheduled Job (`pg_cron`)
[20261008000002_icarry_status_sync_cron.sql](supabase/migrations/20261008000002_icarry_status_sync_cron.sql) enables `pg_cron` and `pg_net` and schedules `icarry-status-sync` every 30 minutes (`*/30 * * * *`) to `POST` to `icarry-sync` using Vault secret `cron_secret` (falling back to `icarry_webhook_token`). Verify the target project URL in that migration if deploying to a different Supabase project.

### Common Commands
```bash
npm run supabase:db:push    # Push pending migrations to linked project
npm run supabase:status     # Show local stack endpoints and keys
npm run supabase:stop       # Stop local Docker containers
npx supabase db reset       # Rebuild local DB from migrations + seed.sql
```

---

## Deployment, CI/CD & Infrastructure

### Frontend Hosting — Cloudflare Workers (Primary)
Configured in [web/wrangler.jsonc](web/wrangler.jsonc) (`name: "anika-fashion-ecom"`):
- Serves built assets from `web/dist` via the `ASSETS` binding with `single-page-application` fallback.
- Runs [web/cloudflare/worker.mjs](web/cloudflare/worker.mjs) first on `/product/*`, `/sitemap.xml`, and `/api/*`:
  - `/sitemap.xml` (and `/api/sitemap`) renders a live XML sitemap from Supabase (`Cache-Control: public, max-age=300`).
  - `/product/:productId` (and `/api/og`) returns dynamic Open Graph, Twitter Card, and JSON-LD `Product` HTML to crawler user agents (unless `?from=preview` is set) and serves the SPA in place to regular visitors.
  - Adds `X-Robots-Tag: noindex` on `*.workers.dev` preview hosts (also declared in [web/public/_headers](web/public/_headers)).
- Ensure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured as Worker runtime variables (for `preview.mjs` and `sitemap.mjs`) as well as Vite build-time env vars (along with `VITE_RAZORPAY_KEY_ID` and `VITE_R2_PUBLIC_URL`).

Legacy **Vercel** deployment files ([web/vercel.json](web/vercel.json), [web/api/og.js](web/api/og.js), [web/api/sitemap.js](web/api/sitemap.js)) remain in the repo with equivalent rewrites for `/sitemap.xml` and crawler previews.

### CI/CD Pipeline ([.github/workflows/deploy.yml](.github/workflows/deploy.yml))
Triggered on pushes to `dev` (`anika-fashion-ecom-dev`, `dev.anikafashion.in`) and `main` (`anika-fashion-ecom-prod`, `www.anikafashion.in`):
1. **`terraform` job**: Runs Terraform against HCP Terraform; if `app.terraform.io` is unreachable or times out, automatically falls back to resolving the target project via the **Supabase Management API**. Resolves the DB pooler host and exports `supabase_outputs.json` as a build artifact.
2. **`db_migration` job**: Installs Supabase CLI `2.120.0` and runs `supabase db push --db-url` against the resolved database URL.
3. **`deploy_functions` job**: Uploads Razorpay & Seller secrets via `supabase secrets set` and deploys the 12 core Edge Functions (`razorpay`, `razorpay-webhook`, `initiate-refund`, `icarry`, `icarry-webhook`, `icarry-sync`, `send-order-email`, `whatsapp-webhook`, `send-whatsapp-tracking`, `send-whatsapp-otp`, `whatsapp-link-auth`, `delete-customer`).

*(The AWS S3/CloudFront storefront job in `deploy.yml` and `module "web_storefront"` in `terraform/main.tf` are commented out.)*

### Terraform (`terraform/`)
Manages Supabase project/branch provisioning and Auth/SMTP settings (`smtp.resend.com`, port `587`, sender `Anika Fashion`, custom `magic_link.html` template) via [terraform/modules/supabase/main.tf](terraform/modules/supabase/main.tf).
```bash
cd terraform
cp environments/dev.tfvars.example environments/dev.tfvars  # do not commit
terraform init
terraform workspace select anika-fashion-ecom-dev
terraform apply -var-file="environments/dev.tfvars"
```
Windows PowerShell helper: [scripts/deploy_local.ps1](scripts/deploy_local.ps1) automates workspace selection, `terraform apply`, pooler resolution, and `supabase db push`.

---

## AI-Assisted Development (`.agent/` & `openspec/`)

### OpenSpec Workflow
Feature specs and design records live under [openspec/](openspec/) (`openspec/specs/` and `openspec/changes/archive/`):
- `/opsx-explore` — investigate requirements and architecture
- `/opsx-propose` — draft a change proposal and task breakdown
- `/opsx-apply` — implement tasks from a proposal
- `/opsx-sync` — sync delta specs back into `openspec/specs/`
- `/opsx-archive` — archive a completed change

*(Some archived/older specs reflect historical milestones such as the earlier Ekart integration.)*

### Graphify & Other Workflows
- [.agent/rules/graphify.md](.agent/rules/graphify.md) configures local AST-based codebase graph queries via `graphify query "<question>"` when `graphify-out/graph.json` exists locally; run `graphify update .` after code changes if you use it.
- Additional workflows in `.agent/workflows/`: `/commit-msg`, `/pr-draft`, `/graphify`.
