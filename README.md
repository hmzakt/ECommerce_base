<div align="center">

# CommerceCore — Production-Ready E-Commerce Business Template

**A turnkey, full-stack e-commerce platform built for real businesses to launch, rebrand, and scale with minimal changes.**

[![Next.js](https://img.shields.io/badge/Next.js-16.3-000000?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Express.js](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma_5.22-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)

[![Shiprocket Ready](https://img.shields.io/badge/Logistics-Shiprocket_Live_API-6B46C1?style=flat-square)](#-automated-logistics--shiprocket-integration)
[![Razorpay](https://img.shields.io/badge/Payments-Razorpay_Verified-02042B?style=flat-square)](#-payments--checkout)
[![Cloudinary](https://img.shields.io/badge/Media-Cloudinary_CDN-3448C5?style=flat-square)](#-bulk-excel-product-import)
[![RBAC](https://img.shields.io/badge/Security-JWT_%2B_RBAC-10B981?style=flat-square)](#-security--access-control)

<br />

[✨ Business Features](#-business-features) •
[🎨 Make It Yours (5-Min Setup)](#-customize-for-your-business) •
[🏗️ Technical Architecture](#️-technical-architecture) •
[⚙️ Quick Start](#️-quick-start) •
[🧪 Testing](#-testing)

</div>

---

## 🚀 Why Use This Template?

Most e-commerce templates stop at a static UI and mock data. **CommerceCore** (currently configured for *Uma Enterprises*) is a **complete, battle-tested commerce engine**—from storefront browsing and Razorpay checkout to **Excel bulk catalog onboarding**, **live Shiprocket courier selection**, **AWB/label/pickup automation**, and **real-time order tracking**.

> [!TIP]
> **Built for rapid business adoption:** Swap your brand name, logo lockup, homepage copy, and `.env` credentials—and you have a production-capable storefront + admin operations suite ready to deploy.

---

## ✨ Business Features

### 🛒 Customer Storefront
| Capability | Description |
| :--- | :--- |
| **Responsive Catalog & Search** | Category filtering, keyword search suggestions, variant/stock awareness, and SEO-ready product pages. |
| **Persistent Cart & Checkout** | Server-synced shopping cart, shipping address capture, and atomic order creation. |
| **Accounts & Auth** | Email/password registration, **Google OAuth** sign-in, JWT refresh rotation, and password reset emails. |
| **Order Tracking & Policies** | Customer order history with live carrier tracking milestones, plus customizable Privacy, Refund, Shipping, and Terms pages. |
| **Theme & Brand Identity** | Light/dark theme support with custom typography (`Cinzel` + `Plus Jakarta Sans` / `Geist`) and responsive mobile navigation. |

### 🧑‍💼 Admin Operations Suite (`/admin`)
| Module | What Admins Can Do |
| :--- | :--- |
| **Dashboard & Analytics** | Monitor revenue, order volume, low-stock alerts, and fulfillment status at a glance. |
| **Product Management** | Create/edit products with dimensions/weight (for accurate shipping quotes), SKU management, and **Cloudinary** image uploads. |
| **📊 Bulk Excel Product Import** | Upload `.xls` / `.xlsx` sheets (Flipkart, Amazon, or custom single-sheet formats). Auto-maps columns, creates categories, handles duplicates (`skip` / `update`), and mirrors product images to **Cloudinary**. |
| **Order & Fulfillment Console** | Compare live courier rates, assign preferred couriers, generate AWBs & PDF shipping labels, schedule warehouse pickups, and sync tracking. |
| **Shipping Settings & Providers** | Configure warehouse pickup address, default package dimensions/weight, courier selection strategy (`CHEAPEST`, `FASTEST`, `BALANCED`), and provider credentials. |

### 🚚 Automated Logistics & Shiprocket Integration
- **Live Rate & Serviceability Check**: Queries Shiprocket `/courier/serviceability/` using product weight/dimensions and warehouse pincode.
- **Smart Courier Selection Engine**: Ranks couriers using configurable weights (`cost`, `speed`, `rating`) or lets admins override with their preferred courier.
- **Full Fulfillment Lifecycle**: Creates adhoc orders (`/orders/create/adhoc`), assigns AWBs (`/courier/assign/awb`), generates printable PDF labels (`/courier/generate/label`), and schedules pickups (`/courier/generate/pickup`).
- **Automatic Status Sync**: Combines a background **Outbox & Tracking Worker** (polls every 15 minutes) with a real-time **Shiprocket Webhook** (`POST /api/v1/orders/webhook/shiprocket`) to keep `Shipment` and `Order` statuses (`SHIPPED`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `RTO_INITIATED`) automatically updated.

### 💳 Payments & Checkout
- **Razorpay Integration**: Server-side Razorpay order creation, HMAC-SHA256 signature verification, and idempotent webhook handling (`payment.captured`, `order.paid`, `payment.failed`).
- **Transactional Outbox**: Confirmed payments atomically enqueue shipment events so orders are never lost between payment and fulfillment.

---

## 🎨 Customize for Your Business

You only need **minor edits** in a handful of files to rebrand and launch this template for your own company:

| What to Change | Where to Edit | Effort |
| :--- | :--- | :--- |
| **Brand Name, Tagline & SEO** | [`client/app/layout.tsx`](client/app/layout.tsx), [`client/config/homepage.ts`](client/config/homepage.ts) | ~2 min |
| **Header & Footer Logo / Monogram** | [`client/components/layout/Header.tsx`](client/components/layout/Header.tsx), [`client/components/layout/Footer.tsx`](client/components/layout/Footer.tsx), [`client/app/admin/layout.tsx`](client/app/admin/layout.tsx) | ~3 min |
| **Brand Fonts & Color Palette** | [`client/app/globals.css`](client/app/globals.css) (`--font-brand`, `--background`, `--foreground`) | ~2 min |
| **About, Contact & Legal Policies** | [`client/app/about/page.tsx`](client/app/about/page.tsx), [`client/app/contact/page.tsx`](client/app/contact/page.tsx), `client/app/policies/*` | ~5 min |
| **Payments, Shipping, Media & Email** | [`server/.env`](server/.env.example) (`RAZORPAY_*`, `SHIPROCKET_*`, `CLOUDINARY_*`, `SMTP_*`, `EMAIL_FROM`) | ~3 min |
| **Initial Catalog & Logistics Seed** | [`server/prisma/seed.js`](server/prisma/seed.js), [`server/prisma/seed-logistics.js`](server/prisma/seed-logistics.js) | ~5 min |

---

## 🏗️ Technical Architecture

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js `16.3` (App Router), React `19.2`, TypeScript `5`, Tailwind CSS `v4`, `@react-oauth/google` |
| **Backend API** | Node.js (`>=20`), Express `4.21`, Zod validation, Pino structured logging, Helmet, CORS, Rate Limiting |
| **Database & ORM** | PostgreSQL with Prisma `5.22` (transactional checkout, outbox pattern, audit logs) |
| **Auth & Security** | Argon2 password hashing, JWT Access + Refresh tokens, HTTP-only cookies, strict `ADMIN` / `SUPER_ADMIN` RBAC |
| **Integrations** | Razorpay SDK `2.9.5`, Shiprocket External REST API v1, Cloudinary `v2`, Nodemailer `9`, SheetJS (`xlsx`) |

### Order-to-Delivery Pipeline

```mermaid
flowchart LR
    A["Customer Checkout"] --> B["Order Created (PENDING)"]
    B --> C["Razorpay Payment / Webhook"]
    C --> D["Outbox Event Queued"]
    D --> E["Admin Selects Courier / Auto-Dispatch"]
    E --> F["Shiprocket: Create Order + Assign AWB"]
    F --> G["Generate Label & Request Pickup"]
    G --> H["15m Worker Sync + Shiprocket Webhook"]
    H --> I["Order Status Auto-Updated (SHIPPED -> DELIVERED)"]
```

### Repository Structure

```text
e-com-2/
├── client/                     # Next.js 16 App Router frontend
│   ├── app/                    # Storefront, auth, checkout, policies & /admin pages
│   ├── components/             # Reusable UI, shop, layout, and admin components
│   ├── config/                 # Homepage & storefront configuration
│   └── lib/                    # Typed API clients, AuthContext, ThemeContext, CartContext
│
└── server/                     # Express + Prisma modular monolith backend
    ├── prisma/                 # schema.prisma, migrations, seed scripts & admin bootstrap
    ├── src/
    │   ├── config/             # Fail-fast Zod environment validation
    │   ├── common/             # Auth/RBAC middleware, error handling, Pino logger, email
    │   └── modules/
    │       ├── admin/          # Admin management endpoints
    │       ├── auth/           # Login, register, OAuth, token refresh, password reset
    │       ├── cart/           # Persistent shopping cart
    │       ├── categories/     # Product taxonomy
    │       ├── dashboard/      # Admin analytics & KPIs
    │       ├── orders/         # Checkout & order lifecycle
    │       ├── payments/       # Razorpay order creation, verification & webhooks
    │       ├── products/       # Catalog CRUD + Excel bulk import service
    │       ├── shipping/       # Shiprocket client, courier selection, outbox worker & webhooks
    │       ├── uploads/        # Cloudinary media uploads
    │       └── users/          # User profiles & addresses
    └── tests/                  # Node test runner unit & integration suites
```

---

## ⚙️ Quick Start

### 1. Prerequisites
- **Node.js** `>= 20.0.0`
- **PostgreSQL** database (local or hosted, e.g., Neon / Supabase / RDS)
- Accounts/keys for **Razorpay**, **Cloudinary**, and **Shiprocket** (optional in mock mode)

### 2. Backend Setup (`server/`)

```bash
cd server
npm install
cp .env.example .env   # Fill in DATABASE_URL, JWT secrets, Razorpay, Shiprocket & Cloudinary keys
```

Run database migrations, generate Prisma client, and bootstrap your admin user:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
npm run db:seed-logistics
npm run db:bootstrap-admin
```

Start the API server (runs on port `5000` by default, with embedded Outbox & Tracking Worker):

```bash
npm run dev
```

<details>
<summary><strong>📋 Key Environment Variables (<code>server/.env</code>)</strong></summary>

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `COOKIE_SECRET` | 32+ char secrets for JWT & signed cookies |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay payment gateway & webhook verification |
| `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_MOCK` | Shiprocket API user credentials (`false` for live API) |
| `ENABLE_SHIPPING_WORKER`, `SHIPPING_WORKER_POLL_INTERVAL_MS` | Controls background outbox & 15-min tracking sync |
| `CLOUDINARY_URL` | Media storage for product images & bulk Excel imports |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Transactional emails (falls back to console log in dev) |
| `CLIENT_URL`, `CORS_ORIGINS` | Frontend URL & allowed CORS origins |

</details>

### 3. Frontend Setup (`client/`)

```bash
cd client
npm install
npm run dev
```

The storefront runs at **`http://localhost:3001`** and the admin panel at **`http://localhost:3001/admin`**.

---

## Testing

Run the backend unit test suite (covers Admin RBAC, Courier Selection, Bulk Excel Import, Shiprocket Provider, and Tracking Sync):

```bash
cd server
npm test
```

> [!NOTE]
> For production deployments, ensure `SHIPROCKET_MOCK=false`, complete **KYC verification** in your Shiprocket dashboard (required by Shiprocket before AWB assignment), and configure your Shiprocket webhook URL to point to `https://<your-api-domain>/api/v1/orders/webhook/shiprocket`.

---

<div align="center">

**Ready to launch?** Fork or clone this repository, update [`client/config/homepage.ts`](client/config/homepage.ts) and `server/.env`, and go live.

</div>
