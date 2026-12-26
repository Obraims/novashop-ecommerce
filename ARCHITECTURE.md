# Technical Architecture — NovaShop E-Commerce

## 1. Overview

NovaShop is a full-stack e-commerce application for a small curated store. It has three parts:

1. A static storefront (HTML, CSS, vanilla JavaScript) served from Vercel's CDN.
2. A JSON REST API with Server-Sent Events, written in Node.js and Express, deployed as one Vercel serverless function in production (and as a normal Node process locally).
3. A document database stored as one JSON document: a local file in development/tests and a private Vercel Blob object in production.

```mermaid
flowchart LR
    U[Browser<br/>public/index.html, styles.css, app.js] -->|HTTPS| CDN[Vercel CDN<br/>static files and product images]
    U -->|/api/*, /health| FN[Vercel Serverless Function<br/>api/index.js -> server.js<br/>Express app]
    U -->|EventSource /api/events| FN
    FN -->|private get/put<br/>useCache:false| BLOB[(Vercel Blob<br/>novashop/db.json)]
    CDN -.->|rewrites only /api/* and /health| FN
    subgraph Local development
      N[Node.js process<br/>server.js on port 3004] --> FILE[(data/db.json)]
      N -->|express.static| PUB[public/]
    end
```

The storage location is chosen at runtime by one variable:

- `BLOB_READ_WRITE_TOKEN` set → private Vercel Blob (`lib/store.js` blob branch).
- Not set → local JSON file (`NOVASHOP_DB_FILE` or `data/db.json`).

All other code is identical in both environments.

## 2. Technology choices

| Concern | Choice | Reason |
|---|---|---|
| UI | Vanilla JS single-page storefront | No build toolchain or framework runtime; the code is small enough to review in one sitting |
| API | Express 4 | Mature routing, JSON middleware and static files; exports cleanly as a serverless handler |
| Auth | `crypto.scrypt` password hashes + HMAC-SHA256 bearer tokens | Built into Node; no session store needed on serverless; timing-safe comparisons |
| Data | JSON document store | Products, users and orders are small and read together; a document store keeps the code and deployment simple |
| Cloud persistence | `@vercel/blob` private objects | Writable from a read-only serverless filesystem; private access keeps users and orders out of public URLs |
| Real-time | Server-Sent Events + polling fallback | One-way server→client updates over plain HTTP; `EventSource` reconnects automatically |
| Tests | `node:test` + `node:assert/strict` + built-in coverage | No extra dependencies; runs on any Node 18+ machine and in CI |

## 3. Repository and modules

```
api/index.js          Vercel entry point: module.exports = require('../server')
server.js             Express app: middleware, routes, SSE hub, error handling
lib/auth.js           hashPassword, verifyPassword, signToken, verifyToken, publicUser, requireAuth
lib/catalog.js        8 seeded products and shipping rules
lib/store.js          getDb/mutateDb, blob or file backends, normalization, write mutex
public/index.html     Semantic markup for hero, shop, cart drawer, auth, product and order modals
public/styles.css     Design tokens, components, responsive rules
public/app.js         State, fetching, rendering, cart, auth, orders, live updates
```

### 3.1 Frontend

`public/app.js` is one IIFE with a single `state` object:

- `token`, `user` — persisted in `localStorage` (`novashop_token`, `novashop_user`).
- `catalog` — `Map` of every product ever loaded, used to resolve cart lines and stale stock.
- `products` — the currently visible (filtered/sorted) list.
- `cart` — `[{ productId, qty }]` persisted in `localStorage` (`novashop_cart`).
- `filter` — `{ q, category, sort }`, sent to `GET /api/products` as query parameters.
- `orders` — the signed-in user's orders.

Rendering is plain string templates with an `escapeHtml()` helper for every API value and `data-*` attributes for event delegation, so product names, user names and order data cannot inject HTML. Panels (cart drawer, auth modal, product modal, orders modal) share one overlay and one `openPanel`/`closeOverlays` routine; `Escape`, the overlay and the close buttons all dismiss them.

Flow highlights:

- **Catalog:** `loadProducts()` builds the query string, fetches, merges results into `catalog`, renders chips, cards and cart.
- **Cart:** quantities are clamped to `min(99, product.stock)`. Totals are computed client-side for display only; the server recomputes them at checkout.
- **Auth:** `submitAuth()` calls register/login, stores token+user, refreshes orders, and resumes checkout when the modal was opened from the cart. `refreshSession()` validates a stored token with `/api/auth/me` on page load.
- **Checkout:** `checkout()` posts `{ items }`, handles `401` by clearing the session and reopening sign-in, then clears the cart, reloads products/orders and opens the orders modal.
- **Live updates:** `connectLive()` opens `EventSource('/api/events')`. `stock:updated` events patch `state.catalog` stock in place (the visible products and cart share those objects), re-render the grid and clamp cart quantities. A 30-second interval silently refetches products when the tab is visible.

### 3.2 Backend request pipeline

```mermaid
flowchart TD
    A[HTTP request] --> B[express.json limit 32kb]
    B --> C[Security headers middleware]
    C --> D[express.static public/]
    D --> E{Route match}
    E -->|/health| H[Health handler: status, storage, time]
    E -->|/api/events| S[SSE handler: headers, retry, connected, heartbeat 20s]
    E -->|/api/auth/*| AU[Auth handlers]
    E -->|/api/products*| P[Catalog handlers]
    E -->|/api/orders*| O[Order handlers + requireAuth]
    E -->|unknown /api| N404[404 JSON]
    E -->|any other path| ST[Static file or Express 404]
    AU & P & O --> AS[asyncHandler catches rejections]
    AS --> EH[Error middleware: HttpError / 413 / 400 JSON / 500]
```

- `asyncHandler` forwards rejected promises from async route handlers to the error middleware.
- `HttpError(status, message)` produces `{ "error": message }` with that status.
- JSON parse errors return `400 {"error":"Invalid JSON body"}`; bodies over 32 KB return `413`.

### 3.3 Route summary

| Area | Routes |
|---|---|
| Health | `GET /health` |
| Events | `GET /api/events` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` |
| Catalog | `GET /api/products`, `GET /api/products/:id` |
| Orders | `GET /api/orders`, `POST /api/orders`, `GET /api/orders/:id` |

## 4. Data model

```mermaid
erDiagram
    USER ||--o{ ORDER : places
    PRODUCT }o--o{ ORDER : "appears in (as order line snapshot)"
    USER {
      string id PK "UUID v4"
      string email UK "lowercase, unique"
      string name
      string role "customer"
      string passwordHash "salt:scryptHash"
      string createdAt "ISO-8601"
    }
    PRODUCT {
      string id PK "p-1..p-8"
      string name
      string category "electronics | accessories | lifestyle"
      number price
      number compareAtPrice "nullable"
      number stock ">= 0"
      string image "/images/*.jpg"
      number rating
      number reviewCount
      string badge "nullable"
      string description
    }
    ORDER {
      string id PK "ORD-XXXXXXXX"
      string userId FK
      number subtotal
      number shipping "0 or 5.99"
      number total "subtotal + shipping"
      string status "confirmed"
      string createdAt "ISO-8601"
    }
    ORDER_LINE {
      string productId
      string name "snapshot"
      string image "snapshot"
      number price "snapshot"
      number qty
    }
    ORDER ||--|{ ORDER_LINE : contains
```

Stored document (`novashop/db.json` on Blob, `data/db.json` locally):

```json
{
  "users": [{ "id": "...", "email": "...", "name": "...", "role": "customer", "passwordHash": "salt:hash", "createdAt": "..." }],
  "products": [{ "id": "p-1", "stock": 11 }],
  "orders": [{ "id": "ORD-E0D94E12", "userId": "...", "items": [{ "productId": "p-1", "name": "...", "image": "...", "price": 149.99, "qty": 1 }], "subtotal": 209.97, "shipping": 0, "total": 209.97, "status": "confirmed", "createdAt": "..." }]
}
```

Design points:

- Product definitions live in `lib/catalog.js`; the database stores only the mutable stock per product id. `normalize()` merges catalog defaults with stored stock, so adding a product to the catalog makes it appear everywhere without a migration, and corrupted values (negative or fractional stock, missing arrays) are repaired on read.
- Order lines snapshot name, image and price at purchase time, so later catalog edits never change past orders.
- Orders and users are returned without `passwordHash`.

## 5. Storage layer and concurrency

`lib/store.js` exposes:

- `getDb()` — reads the latest document (file read or blob `get(..., { access: 'private', useCache: false })`), normalizes it, or returns the seeded catalog when nothing is stored yet. Reads never create a file.
- `mutateDb(mutator)` — runs inside a process-level promise-chain mutex: read → normalize → run `mutator(db)` → write. If the mutator throws (validation error, insufficient stock), nothing is written.

Blob writes use `put('novashop/db.json', json, { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', cacheControlMaxAge: 60 })`. Reads bypass the CDN (`useCache: false`) so a stock deduction is visible on the next request on any serverless instance.

Why this shape: Vercel's function filesystem is read-only, so the original file database broke on the first registration in production. A private Blob object keeps the same document model while remaining writable and private. The process mutex makes concurrent requests inside one instance safe and makes tests deterministic; cross-instance write conflicts are a known limitation (see section 10).

## 6. Authentication and security

**Registration:** validates name (≤ 60), email format and length, password 6–128. Email is lowercased. Duplicate check happens inside `mutateDb` (409 on conflict). Passwords are hashed with `scryptSync(password, randomSalt16, 64)` and stored as `salt:hash`.

**Login:** looks up the user and calls `verifyPassword`, which derives the hash with the stored salt and compares with `crypto.timingSafeEqual`. Wrong email and wrong password return the same `401 Invalid email or password`.

**Tokens:** `signToken(payload)` builds `base64url(JSON({ sub, email, name, role, iat, exp }))` plus an HMAC-SHA256 signature with `JWT_SECRET`. Tokens expire after 7 days. `verifyToken` checks token shape, recomputes the signature and compares in constant time, then checks expiry and that `sub` exists. `requireAuth` reads `Authorization: Bearer <token>`, returns `401` on failure and sets `req.user`. `/api/auth/me` re-checks that the user still exists in the database.

**Other protections**

- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `x-powered-by` disabled.
- JSON body limit 32 KB; malformed JSON returns a clean 400.
- All user-supplied text is validated and length-limited on the server and escaped before insertion into the DOM.
- Orders are filtered by `userId === req.user.sub`; reading another user's order returns 404.
- The production `JWT_SECRET` is a random 64-hex-character value stored only in Vercel environment variables (`.env*` and `.vercel` are git-ignored).
- Passwords and hashes are never logged or returned by the API.

## 7. Checkout sequence

```mermaid
sequenceDiagram
    actor Shopper
    participant UI as Storefront (app.js)
    participant API as Express API
    participant DB as Store/blob
    participant SSE as Other browsers

    Shopper->>UI: Click "Checkout"
    alt No token
        UI->>Shopper: Open sign-in modal (reason: checkout)
        Shopper->>UI: Register or sign in
        UI->>API: POST /api/auth/login or /register
        API->>DB: verify / insert user
        API-->>UI: token + user
        UI->>Shopper: Reopen cart
    end
    Shopper->>UI: Checkout
    UI->>API: POST /api/orders { items } + Bearer token
    API->>API: validate items, combine duplicates, qty 1..99, max 50 lines
    API->>DB: mutateDb: check stock, decrement, compute subtotal/shipping/total, unshift order
    alt Validation or stock error
        API-->>UI: 4xx { error }
        UI->>Shopper: Toast with reason, refresh stock
    else Success
        DB-->>API: saved
        API-->>UI: 201 { order }
        API-->>SSE: stock:updated { products: [{id, stock}] }
        UI->>Shopper: Clear cart, show toast, open order history with new order
    end
```

Shipping rule: `shipping = subtotal >= 75 ? 0 : 5.99`, `total = round(subtotal + shipping, 2)`. Money is computed in cents-rounded floats with `Math.round(x * 100) / 100`; for a production payments system, integer cents or a decimal library is recommended.

## 8. Real-time updates

- Server: `sseClients` is a `Set` of open response objects. `/api/events` sets SSE headers, flushes headers, sends `retry: 5000` and a `connected` event, registers the response, sends `: ping` every 20 seconds and removes the client on `close`.
- On successful checkout the server calls `broadcast('stock:updated', { products: [{ id, stock }] })`.
- Client: `EventSource` reconnects automatically after errors; `onerror` switches the badge to "Syncing stock" and the next successful `connected` event switches it back to "Live stock updates".
- Fallback: the UI silently reloads the catalog every 30 seconds while the tab is visible, so stock stays correct even if a serverless function ends a long-lived stream.

## 9. Deployment topology

- **Vercel project:** `novashop-ecommerce` (`obraims-projects-d0bfc7b8`), production alias `https://novashop-ecommerce-dusky.vercel.app/`.
- **Static files:** `public/` is served from the CDN (HTML, CSS, JS, product images, placeholder).
- **Function:** `api/index.js` imports `server.js`; `vercel.json` rewrites `/api/(.*)` and `/health` to it and sets `maxDuration` to 30 seconds.
- **Blob store:** `novashop-db` (private, region `iad1`). Vercel injects `BLOB_READ_WRITE_TOKEN` into Production, Preview and Development.
- **Secrets:** `JWT_SECRET` set for Production only (Preview uses the development fallback).
- **Database object:** `novashop/db.json`, created on the first write (first registration or order); reads before that return the seeded catalog.
- **CI:** GitHub Actions on Node 24 runs `npm ci`, `npm test` and `npm run coverage` for pushes to `master`/`main` and pull requests.

## 10. Design decisions, trade-offs and limitations

| Decision | Benefit | Trade-off / mitigation |
|---|---|---|
| JSON document store instead of SQL | Zero-config local development, trivial portability to Blob | No cross-instance transactions; acceptable for a demo store. Next step: PostgreSQL (Neon) with a `SELECT ... FOR UPDATE` stock update |
| Private Blob with `useCache:false` | Writes work on serverless and reads are strongly consistent | Slower reads than CDN-cached blobs; small JSON keeps this cheap |
| Custom HMAC tokens instead of JWT library | No dependency, simple to test | No revocation list; 7-day expiry and `/api/auth/me` existence check limit the risk |
| SSE on serverless | Real push locally and short-lived streams in production; simple protocol | Serverless functions time out long connections; polling every 30 s covers it |
| Vanilla JS frontend | No build step, instant deploys, small payload | Manual DOM rendering and state handling; escaping is handled by one helper |
| Server-side price/stock authority | Client cannot tamper with totals or buy unavailable stock | Client totals are display-only and recomputed at checkout |
| No payment provider | Keeps the capstone self-contained | Orders are marked `confirmed`; Stripe Checkout is the next integration |

Other known limits: no admin product management (catalog is seeded from code), no password reset or email verification, no rate limiting on auth endpoints, and product photos with brand names are generic stock images for demo purposes.
