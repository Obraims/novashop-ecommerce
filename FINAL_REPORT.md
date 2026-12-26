# Final Project Report — NovaShop E-Commerce

**Internship Task 10 — Full Stack Real-World Application**

| Deliverable | Location |
|---|---|
| GitHub repository | https://github.com/Obraims/novashop-ecommerce |
| Live deployment | https://novashop-ecommerce-xi.vercel.app/ |
| Technical architecture documentation | [ARCHITECTURE.md](ARCHITECTURE.md) |
| Test coverage report | [TEST_COVERAGE.md](TEST_COVERAGE.md) |
| Final project report | this file |
| Demo video | [docs/demo/novashop-demo.mp4](docs/demo/novashop-demo.mp4) (script: [DEMO_SCRIPT.md](DEMO_SCRIPT.md)) |
| Reports and demo folder (Google Drive) | Upload the repository documents and demo video to Drive, then paste the share link in the submission form |

## 1. Problem statement

The previous Task 10 submission was rejected with the feedback *"Create an e-commerce or e-learning website."* It described an incident desk tool, not a store. NovaShop answers that feedback directly: a complete online store where a visitor can discover products, manage a cart, create an account, pay nothing (demo checkout) but place a real order that decrements real stock, and see that stock change live.

## 2. Solution

NovaShop is a full-stack e-commerce storefront with its own API, database, authentication, real-time channel, automated tests, CI and cloud deployment.

- **Storefront:** A warm, modern catalog experience with 8 products, real photos, ratings, descriptions, search, category filters, sorting, product modals, and a persistent slide-out cart with a free-shipping progress bar.
- **Accounts:** Email/password registration and login with `scrypt` hashing and signed HMAC tokens. The storefront keeps users signed in, restores sessions, and shows "Hi, Name" with order history and sign-out.
- **Checkout and orders:** Checkout is authenticated, validated on the server, decrements stock, applies the $5.99 / free-over-$75 shipping rule, and stores an order snapshot. The orders modal lists each user's own orders and nothing else.
- **Real-time stock:** After an order, the API broadcasts `stock:updated` over Server-Sent Events. Every open storefront patches its product grid and cart, and a 30-second refresh covers serverless stream limits.
- **Production persistence:** The first version stored data in `data/db.json`, which cannot be written on Vercel. The final version uses a storage layer that writes to a private Vercel Blob object in production and to a local file for development and tests.
- **Quality:** 19 automated tests, 94.83% line coverage, CI on GitHub Actions, and a live deployment verified with real API requests.

## 3. Deliverables checklist

| Requirement from Task 10 | Status | Evidence |
|---|---|---|
| Frontend framework / UI | Done | Responsive storefront in `public/` (HTML, CSS, vanilla JS); screenshots in `docs/screenshots/` |
| Backend API | Done | Express REST API in `server.js`: auth, products, orders, health, SSE |
| Database design | Done | Document model for users, products, orders in `lib/store.js` and `lib/catalog.js`; ER diagram in `ARCHITECTURE.md` |
| Authentication | Done | Register, login, session restore, bearer tokens, `scrypt` hashes, protected order routes |
| Real-time features | Done | SSE `/api/events` with `stock:updated` broadcast and live status badge in the UI |
| Testing | Done | 19 tests across integration and unit files; coverage thresholds in `npm run coverage` |
| Deployment | Done | Vercel production alias + private Blob store + GitHub Actions CI |
| Demo video | Done | `docs/demo/novashop-demo.mp4` recorded from the local app; script in `DEMO_SCRIPT.md` |
| Technical architecture documentation | Done | `ARCHITECTURE.md` with diagrams, flows, decisions and limits |
| Test coverage report | Done | `TEST_COVERAGE.md` |
| Final project report | Done | This document |
| GitHub repository | Done | https://github.com/Obraims/novashop-ecommerce (all source, docs, tests, CI) |
| Live application | Done | https://novashop-ecommerce-xi.vercel.app/ |

## 4. Key features

1. **Catalog discovery** — 8 seeded products with photos, badges, ratings, compare-at prices, stock labels ("In stock", "Only N left", "Sold out"), search over name/description/category, category chips and five sort orders.
2. **Product detail modal** — description, price, stock, quantity picker limited by available stock, add to cart.
3. **Cart drawer** — quantity controls, remove, line totals, free-shipping progress ("Add $10.02 more for free shipping"), shipping and total, persists across reloads.
4. **Accounts** — register/login tabs, inline validation and server error messages, session restore via `/api/auth/me`, sign out, checkout-aware auth that returns the shopper to their cart.
5. **Checkout** — server-authoritative pricing, duplicate-line merging, quantity and cart-size limits, stock checks inside a serialized mutation, shipping rule, order number `ORD-XXXXXXXX`.
6. **Order history** — per-user list with date, status pill, item thumbnails, quantities, subtotal and total.
7. **Real-time stock** — SSE `connected` and `stock:updated` events; UI live indicator and in-place stock updates.
8. **Operations** — `/health` with storage mode, API 404/error handling, CI workflow, deployment config.

## 5. Technology stack

Node.js 24, Express 4, `@vercel/blob` 3, vanilla HTML/CSS/JavaScript, Node `crypto` (scrypt, HMAC-SHA256), `node:test`, GitHub Actions, Vercel (static CDN, serverless function, private Blob storage). Details and rationale are in [ARCHITECTURE.md](ARCHITECTURE.md).

## 6. Verification evidence

### Automated tests

```
ℹ tests 19
ℹ pass 19
ℹ fail 0
ℹ lib/catalog.js  | line 100.00 | branch 100.00 | funcs 100.00
ℹ lib/auth.js     | line  94.29 | branch  90.00 | funcs 100.00
ℹ lib/store.js    | line  84.62 | branch  89.19 | funcs 100.00
ℹ server.js       | line  96.35 | branch  93.86 | funcs  94.74
ℹ all files       | line  94.83 | branch  92.27 | funcs  96.72
```

### Live deployment (production alias, real HTTP requests)

| Check | Result |
|---|---|
| `GET /health` | `200 {"status":"ok","storage":"vercel-blob", ...}` |
| `GET /` | `200`, title "NovaShop — Everyday tech, thoughtfully picked" |
| `GET /api/products` | `200`, 8 products, categories, shipping `{ flat: 5.99, freeOver: 75 }` |
| `POST /api/auth/register` | `201`, returns token and user (demo account created) |
| `POST /api/auth/login` (wrong password) | `401 {"error":"Invalid email or password"}` |
| `POST /api/orders` (no token) | `401 {"error":"Please sign in to continue"}` |
| `POST /api/orders` (demo account, p-1 × 1 + p-5 × 2) | `201`, order `ORD-E0D94E12`, subtotal `209.97`, shipping `0`, total `209.97` |
| `GET /api/products/p-1` and `/p-5` after order | stock `11` and `23` (persisted in Blob across requests) |
| `GET /api/orders` (demo account) | `200`, contains the order |
| `POST /api/orders` (p-4 × 7) | `400 {"error":"Only 6 left of Pulse Smart Fitness Watch"}` |
| `GET /api/events` | stream starts with `retry: 5000` and `event: connected` |
| `GET /images/headphones.jpg`, `/styles.css`, `/app.js` | `200` with correct content types |

### Browser checks (local Chromium)

- Register a new account from the checkout prompt → cart reopens → checkout → order modal shows the order → stock updates.
- Add to cart, quantity controls, free-shipping message, sign-out and sign-in with an existing account.
- Search "lamp" → 1 result; search "zzzz" → empty state and Clear filters; Accessories chip → 2 products.
- Product modal content and quantity picker; mobile layout at 390 px width with a single-line header.

## 7. Challenges and how they were solved

**1. The database did not work in production.**
The original app wrote `data/db.json` with `fs`. Vercel functions have a read-only filesystem, so registration and checkout failed live even though local tests passed. I created a private Vercel Blob store and refactored storage behind `getDb`/`mutateDb`. The same code now uses a local file (dev/tests) or Blob (production). I verified the switch through `/health` (`storage: "vercel-blob"`) and a real live order that persisted stock across requests.

**2. Consistent reads after writes on Blob.**
Blob reads are CDN-cached for up to 60 seconds after an overwrite, which would show stale stock. Reads use `useCache: false`, and the client simply reads the fresh object. Writes use `allowOverwrite: true` with a fixed pathname.

**3. Stock integrity under duplicate and concurrent lines.**
A cart could send the same product twice, or quantities that add up past stock. The server now validates each line, merges duplicates into one quantity, and performs stock checks and decrements inside one serialized `mutateDb` call that only saves if every line passes. Failed orders leave the file byte-identical (tested).

**4. Serverless and real-time.**
SSE needs a long-lived connection, while serverless functions have a time limit. I kept SSE (it works locally and streams `connected` and stock events on Vercel for the life of the function) and added a silent 30-second catalog refresh plus native `EventSource` reconnection, so the UI stays correct either way.

**5. Creating a real storefront look without a design team.**
The first UI used emoji as product images. I generated four studio-style product photos with an image model and sourced four free Pexels photos for the rest, then resized and compressed all images to ≤ 800 px JPEG (12–45 KB each). I matched catalog descriptions to the actual photos (bottle, lamp, speaker, charger) and credited the photographers.

**6. Windows-specific test runner issue.**
`node --test tests/` failed on Windows in this Node version. Switching to the quoted glob `node --test "tests/*.test.js"` works cross-platform, including in GitHub Actions.

**7. Local network could not reach the default Vercel anycast IP.**
Direct requests to the production domain timed out from this machine even though DNS resolved. For verification I used `curl --resolve novashop-ecommerce-xi.vercel.app:443:76.76.21.21` (the working Vercel anycast address) and confirmed the same results through an external fetch. This is a local network routing issue, not an application issue; the public URL loads normally for other networks.

## 8. Lessons learned

- Test the deployed environment, not only localhost: filesystem behaviour changes completely on serverless.
- Keep one storage abstraction; it made the cloud migration a small, testable change.
- Make the server the source of truth for money and stock; the client is only for display.
- Write integration tests that use the real HTTP stack and a disposable database; they caught validation gaps quickly.
- Small UX details (escaped HTML, info vs error messages, empty states, `aria` labels, keyboard Escape) make a demo project feel finished.

## 9. Future improvements

- Replace the JSON store with PostgreSQL (Neon) and a transactional stock update for multi-instance safety.
- Add Stripe Checkout (or another payment provider) and order statuses (paid, shipped, delivered).
- Add an admin area for product and stock management, and a "restock" action.
- Add rate limiting and email verification for auth endpoints.
- Add Playwright browser tests for the storefront flows to CI.
- Add pagination and product reviews.

## 10. Submission notes

- In the submission form, use the repository `https://github.com/Obraims/novashop-ecommerce` and the live URL `https://novashop-ecommerce-xi.vercel.app/` (both belong to the e-commerce project, not the earlier incident-desk project).
- Upload this report set (README, ARCHITECTURE, TEST_COVERAGE, FINAL_REPORT) and `docs/demo/novashop-demo.mp4` to Google Drive and paste the shared link into the form.
- Demo login for reviewers: `demo@novashop.dev` / `demo1234` (the account already has one order, so order history is visible immediately).
