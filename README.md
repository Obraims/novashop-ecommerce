# NovaShop — Full-Stack E-Commerce Platform

NovaShop is a production-style full-stack e-commerce application built for the Task 10 capstone. Shoppers can browse a curated catalog, search and filter products, manage a persistent cart, create an account, check out with server-side stock validation, and watch stock levels update in real time.

| | |
|---|---|
| **Live application** | https://novashop-ecommerce-xi.vercel.app/ |
| **GitHub repository** | https://github.com/Obraims/novashop-ecommerce |
| **Demo account** | `demo@novashop.dev` / `demo1234` (has one order in order history) |
| **Health check** | https://novashop-ecommerce-xi.vercel.app/health |

![NovaShop home page](docs/screenshots/home.png)

## Screenshots

| Storefront | Product detail |
|---|---|
| ![Shop](docs/screenshots/shop.png) | ![Product detail](docs/screenshots/product-detail.png) |

| Cart drawer | Sign in / create account |
|---|---|
| ![Cart](docs/screenshots/cart.png) | ![Auth](docs/screenshots/auth.png) |

| Order history | Mobile |
|---|---|
| ![Orders](docs/screenshots/orders.png) | ![Mobile home](docs/screenshots/mobile-home.png) |

## Problem it solves

Small online stores need more than a product grid. They need safe accounts, a cart that survives page reloads, checkout logic that cannot oversell limited stock, order history for each customer, and a fast storefront that works on phones. NovaShop implements that complete flow end to end with a small dependency footprint, so the whole system is easy to read, test and deploy.

## Features

**Storefront**
- Responsive, accessible storefront with hero, category navigation, footer and mobile layout.
- Product catalog with photos, descriptions, ratings, badges, compare-at prices and live stock counts.
- Search across name, description and category, category chips, and five sort orders (featured, price low/high, top rated, name A–Z).
- Product detail modal with quantity picker, stock state and "Add to cart".
- Persistent cart drawer stored in `localStorage` with quantity controls, free-shipping progress bar, subtotal, shipping and total.
- Empty, loading, sold-out and error states, plus toast notifications.

**Accounts**
- Register and sign in with email and password. Passwords are hashed with `scrypt` and a random 16-byte salt.
- Stateless signed session tokens (HMAC-SHA256, 7-day expiry) with constant-time signature checks.
- Session restore via `GET /api/auth/me`; sign out clears the session.

**Orders**
- Server-side checkout: the server validates every cart line, combines duplicate lines, checks stock, decrements stock atomically per request, computes shipping, and stores the order.
- Flat $5.99 shipping, free over $75. Orders above $75 show free shipping.
- "Your orders" modal lists the signed-in user's orders, newest first. Users can only read their own orders.

**Real-time**
- Server-Sent Events stream (`GET /api/events`) broadcasts `stock:updated` events after each order.
- The storefront shows a live status pill and patches product stock and cart state as soon as an event arrives.
- A 30-second silent refresh runs as a fallback for serverless environments where streams are short-lived.

**Platform**
- One storage abstraction for local JSON files (development/tests) and private Vercel Blob objects (production), with serialized writes and no partial saves.
- Automated tests (19) with Node's built-in runner and coverage thresholds in CI.
- Deployed on Vercel: static storefront on the CDN and an Express API as a serverless function.

## Tech stack

| Layer | Technology | Why |
|---|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (ES2020) | Zero build step, fast load, easy to audit |
| Backend | Node.js 24 (≥18 supported), Express 4 | Small, familiar, easy to deploy serverless |
| Auth | Node `crypto` (`scrypt`, HMAC-SHA256) | No extra dependencies; full control of token format |
| Database | JSON document store: local file or private Vercel Blob (`@vercel/blob`) | Works locally without setup and persists in production serverless |
| Real-time | Server-Sent Events | Simple one-way push for stock updates; works through proxies |
| Testing | `node:test`, `node:assert/strict`, built-in coverage | No test framework dependencies |
| CI | GitHub Actions | Runs tests and coverage on every push and pull request |
| Hosting | Vercel (static CDN + serverless function) | Free tier, HTTPS, global CDN, Blob storage |

## Quick start

Requirements: Node.js 18+ (Node 24 recommended) and npm.

```bash
npm install
npm test          # run the 19 tests
npm run coverage  # run tests with coverage thresholds
npm start         # http://localhost:3004
```

Local data is stored in `data/db.json` (created on first write, git-ignored). To use the cloud database locally, create a Vercel Blob store and run with `BLOB_READ_WRITE_TOKEN` set (Vercel CLI writes it to `.env.local`).

## Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PORT` | No | `3004` | Local server port |
| `JWT_SECRET` | Production | dev fallback | Signs session tokens. Set a long random value in production |
| `BLOB_READ_WRITE_TOKEN` | Production | — | Private Vercel Blob token. When set, the database lives in Vercel Blob |
| `NOVASHOP_DB_FILE` | No | `data/db.json` | Overrides the local JSON database path (used by tests) |

See `.env.example`.

## API reference

All API responses are JSON. Authenticated routes expect `Authorization: Bearer <token>`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/health` | No | Service status, storage mode (`file` or `vercel-blob`) and time |
| `GET` | `/api/events` | No | Server-Sent Events: `connected`, `stock:updated` |
| `POST` | `/api/auth/register` | No | Body `{ name?, email, password }` → `201 { token, user }` |
| `POST` | `/api/auth/login` | No | Body `{ email, password }` → `200 { token, user }` |
| `GET` | `/api/auth/me` | Yes | Current user from the session token |
| `GET` | `/api/products` | No | Query `category` (`all` or a category), `q`, `sort` (`featured`, `price-asc`, `price-desc`, `rating`, `name`). Returns `{ products, total, categories, shipping }` |
| `GET` | `/api/products/:id` | No | Single product or `404` |
| `GET` | `/api/orders` | Yes | Signed-in user's orders, newest first |
| `POST` | `/api/orders` | Yes | Body `{ items: [{ productId, qty }] }` → `201 { order }` |
| `GET` | `/api/orders/:id` | Yes | One order owned by the signed-in user or `404` |

**Validation and limits:** password 6–128 characters, name ≤ 60 characters, quantity integer 1–99, at most 50 cart lines, JSON body ≤ 32 KB. Duplicate product lines are combined before stock checks. Errors use `{ "error": "message" }` with status `400`, `401`, `404`, `409` or `413`.

**Real-time event example**

```
event: stock:updated
data: {"products":[{"id":"p-1","stock":11},{"id":"p-5","stock":23}, ...]}
```

## Testing

```bash
npm test          # 19 tests across 3 files
npm run coverage  # fails if lines < 85%, functions < 85%, branches < 75%
```

| File | Line | Branch | Functions |
|---|---|---|---|
| `server.js` | 96.35% | 93.86% | 94.74% |
| `lib/auth.js` | 94.29% | 90.00% | 100.00% |
| `lib/store.js` | 84.62% | 89.19% | 100.00% |
| `lib/catalog.js` | 100.00% | 100.00% | 100.00% |
| **All files** | **94.83%** | **92.27%** | **96.72%** |

- `tests/app.test.js` — integration tests against the real Express app on a random port with an isolated temporary database: health/static/404, catalog filter/search/sort/detail, registration validation and hashing, login and sessions, order validation, checkout totals/shipping/stock/privacy, sold-out flow, malformed and oversized bodies, SSE stock broadcast.
- `tests/auth.test.js` — unit tests for password hashing, malformed hashes, token round-trip, tampering, expiry and secret validation.
- `tests/store.test.js` — unit tests for seed data, file storage persistence, failed-mutation rollback, data normalization and serialized concurrent writes.

Details and uncovered lines are in [TEST_COVERAGE.md](TEST_COVERAGE.md).

## Deployment

The app is deployed on Vercel with a private Vercel Blob store for the database.

```bash
npm install -g vercel     # once
vercel link               # link this folder to the Vercel project
vercel blob create-store novashop-db --access private --yes
vercel env add JWT_SECRET production
vercel --prod
```

- `vercel.json` rewrites `/api/*` and `/health` to the Express function in `api/index.js`; everything else is served from `public/` by Vercel's CDN.
- `vercel/blob create-store` adds `BLOB_READ_WRITE_TOKEN` to the project automatically. `lib/store.js` switches to Vercel Blob when that variable exists, and keeps the data private (`access: 'private'`, `useCache: false` for consistent reads).
- JWT secret: a random 64-character hex value is set for Production. Preview deployments use the development fallback.
- GitHub Actions (`.github/workflows/ci.yml`) runs `npm test` and `npm run coverage` on Node 24 for every push and pull request.

## Project structure

```
novashop-ecommerce/
├── api/index.js            # Vercel serverless entry point (exports the Express app)
├── lib/
│   ├── auth.js             # scrypt hashing, HMAC-SHA256 tokens, auth middleware
│   ├── catalog.js          # Seed catalog and shipping rules
│   └── store.js            # Storage: local JSON file or private Vercel Blob
├── public/
│   ├── index.html          # Storefront markup
│   ├── styles.css          # Responsive design system
│   ├── app.js              # Storefront logic: catalog, cart, auth, orders, SSE
│   └── images/             # Product photos and placeholder
├── tests/
│   ├── app.test.js         # HTTP integration tests
│   ├── auth.test.js        # Auth unit tests
│   └── store.test.js       # Storage and catalog unit tests
├── docs/
│   ├── screenshots/        # README screenshots
│   └── demo/               # Demo video (see below)
├── server.js               # Express app and API routes
├── vercel.json             # Routing and function settings
├── .github/workflows/ci.yml
├── ARCHITECTURE.md         # Technical architecture documentation
├── TEST_COVERAGE.md        # Test coverage report
├── FINAL_REPORT.md         # Final project report
├── DEMO_SCRIPT.md          # Demo walkthrough script
└── .env.example
```

## Demo video

The walkthrough video is in [`docs/demo/novashop-demo.mp4`](docs/demo/novashop-demo.mp4) (local build) and the narration script is in [DEMO_SCRIPT.md](DEMO_SCRIPT.md). For the internship submission, upload the video to Google Drive together with this report set and paste the share link in the form.

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — components, data model, request flows, security, deployment, design decisions.
- [TEST_COVERAGE.md](TEST_COVERAGE.md) — coverage report and test inventory.
- [FINAL_REPORT.md](FINAL_REPORT.md) — problem, solution, verification evidence, challenges and future work.
- [DEMO_SCRIPT.md](DEMO_SCRIPT.md) — step-by-step demo walkthrough with narration.

## Image credits

- AI-generated product photos: `headphones.jpg`, `keyboard.jpg`, `backpack.jpg`, `watch.jpg`.
- Stock photos from [Pexels](https://www.pexels.com/license/) (free to use): `bottle.jpg` by Lee Hanson, `lamp.jpg` by Prem Singh Tanwar, `speaker.jpg` by Anton Anton, `charger.jpg` by Rann Vijay. Images were resized and compressed for the web.

## Known limitations

- The JSON document store serializes writes inside one process. Two serverless instances writing at the exact same moment could lose one update; a transactional database (for example PostgreSQL) is the next step for real traffic.
- Server-Sent Events are best effort on serverless functions (connections have a time limit). The frontend falls back to polling every 30 seconds.
- Checkout is a confirmed order without a payment provider. Adding Stripe would be the next feature.
- There is no admin interface for managing products; the catalog is seeded from `lib/catalog.js`.
