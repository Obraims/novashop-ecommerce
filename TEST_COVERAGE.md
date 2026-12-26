# Test Coverage Report — NovaShop E-Commerce

## Summary

| Metric | Result | Threshold |
|---|---|---|
| Test files | 3 | — |
| Tests | **19 passed, 0 failed** | — |
| Line coverage | **94.83%** | 85% |
| Branch coverage | **92.27%** | 75% |
| Function coverage | **96.72%** | 85% |
| Runtime | ~3.6 s | — |

Coverage is measured with Node's built-in test runner on Node.js 24.15.0. The `npm run coverage` command enforces the thresholds above (the command fails if any threshold is missed) and includes only project files (`server.js`, `lib/**`). Frontend files under `public/` are verified manually through browser flows, not counted in the Node coverage numbers.

## Per-file coverage

| File | Line % | Branch % | Functions % | Uncovered lines |
|---|---|---|---|---|
| `server.js` | 96.35 | 93.86 | 94.74 | 47–48, 69–73, 293–294, 298–299 |
| `lib/auth.js` | 94.29 | 90.00 | 100.00 | 26–27, 53–54 |
| `lib/store.js` | 84.62 | 89.19 | 100.00 | 48–53, 62–71 |
| `lib/catalog.js` | 100.00 | 100.00 | 100.00 | — |
| **All files** | **94.83** | **92.27** | **96.72** | |

### What the uncovered lines are

- `lib/store.js` 48–53 and 62–71: the Vercel Blob branches of `readRaw`/`writeRaw`. These only run when `BLOB_READ_WRITE_TOKEN` exists. They are exercised in production on every registration, login-by-email lookup and order (see verification evidence in [FINAL_REPORT.md](FINAL_REPORT.md)), but unit tests deliberately use the file backend so tests never touch the live database.
- `lib/auth.js` 26–27 and 53–54: defensive `catch` blocks for malformed unicode in token payloads and hash parsing. The equivalent malformed inputs are tested; the final catch path is defensive.
- `server.js` 47–48, 69–73: production-only `Cache-Control` max-age for static files and the `catch`/`clearInterval` edges of the SSE heartbeat and broadcast loops.
- `server.js` 293–294, 298–299: lifecycle edge cases (SSE client removed on a failed write, heartbeat write failure).

## How to run

```bash
npm test          # run all 19 tests
npm run coverage  # run tests with coverage report and thresholds
```

The GitHub Actions workflow `.github/workflows/ci.yml` runs both commands on Node 24 for every push and pull request.

## Test inventory

### `tests/app.test.js` — HTTP integration tests (9)

The real Express app is started on a random port (`127.0.0.1:0`) and driven with `fetch`. Every run uses a fresh temporary database file (`NOVASHOP_DB_FILE` in the OS temp folder), so tests are isolated and never touch `data/db.json` or production data.

| # | Test | What it verifies |
|---|---|---|
| 1 | health check, static storefront and API 404s | `/health` returns `status: ok` and `storage: file`; security header present; `/` and `/styles.css` served; unknown `/api/*` returns JSON 404 |
| 2 | product catalog: listing, categories, search, sorting and detail | 8 seeded products, categories and shipping metadata; category filter; unknown category returns empty list; search by name and by description; empty search result; price ascending/descending, rating and name sorts; product detail; missing product 404 |
| 3 | registration validates input, hashes passwords and rejects duplicate emails | short and too-long passwords, invalid email and long name rejected; successful registration returns token and safe user object; duplicate email returns 409; empty name defaults to "Customer"; stored database never contains the plain-text password and does contain `passwordHash` |
| 4 | login and session endpoints | wrong password and unknown email both return the same 401; empty login returns 400; email login is case/space-insensitive; `/api/auth/me` works with a token, rejects missing/tampered tokens, and rejects a valid token whose user was deleted |
| 5 | orders require auth and validate every cart line | unauthenticated order returns 401; empty cart, missing body, more than 50 lines, missing product id, quantity 0 / fractional / 100, combined duplicate quantity above 99, unknown product 404, insufficient stock and combined duplicates over stock all return the expected 400/404 message; failed orders do not change stock or create orders |
| 6 | checkout reduces stock, calculates shipping and keeps orders private | order under $75 adds $5.99 shipping and calculates $35.98 total; order over $75 has free shipping; duplicate lines are combined into one line; stock is decremented; orders are listed newest first; another user cannot list or read the order (404); unknown order 404 |
| 7 | buying all remaining stock marks a product as sold out | buying all 6 watches succeeds with the correct total; stock becomes 0; a later order returns "out of stock" |
| 8 | malformed and oversized JSON bodies return clean errors | invalid JSON returns 400 `Invalid JSON body`; body over 32 KB returns 413 |
| 9 | server-sent events announce stock changes in real time | `/api/events` streams `event: connected`, and placing an order emits `event: stock:updated` containing the new stock for the ordered product |

### `tests/auth.test.js` — authentication unit tests (5)

| # | Test | What it verifies |
|---|---|---|
| 1 | password hashing uses a random salt and verifies correctly | same password gives different hashes; correct password verifies; wrong password fails |
| 2 | password verification rejects malformed stored hashes | missing salt/hash, empty, null and non-hex hashes return false instead of throwing |
| 3 | tokens round-trip their payload and include issue/expiry times | returned token has two parts; payload fields survive; `exp - iat` equals the 7-day TTL |
| 4 | tampered, malformed and expired tokens are rejected | non-string, empty, missing dot, extra parts, bad signature, forged payload, expired token, missing subject and a different `JWT_SECRET` all return null |
| 5 | publicUser removes private fields | `passwordHash` and `createdAt` are removed from API user objects |

### `tests/store.test.js` — storage and catalog unit tests (5)

| # | Test | What it verifies |
|---|---|---|
| 1 | catalog seed data is valid and every product has a unique id | ids are unique; every product has name, description, positive price and stock, valid category; `freeOver > flat`; `cloneCatalog` returns independent copies |
| 2 | file storage seeds defaults and persists mutations | `getDb` returns seeded products without creating a file; `mutateDb` persists users, orders and stock changes and returns the mutator result |
| 3 | a failing mutation does not save partial changes | a mutator that pushes and then throws leaves the file byte-identical |
| 4 | normalize keeps stored stock, merges new catalog products and repairs bad data | stored stock is rounded and clamped at 0; removed products are dropped; missing products are added from the catalog; invalid arrays become empty arrays |
| 5 | concurrent mutations are serialized in order | five parallel `Promise.all` mutations all persist in order without lost writes |

## Manual and live verification

- **Local browser flow (preview):** add to cart, cart drawer totals, checkout → sign-in prompt, register new account, automatic return to cart, place order, order history shows the order, product stock drops from 12 to 11 and 25 to 24, category filter (Accessories → 2 products), search "lamp" → 1 product, search with no matches → empty state, clear filters, product modal, responsive header at mobile width.
- **Live deployment checks (curl against the production alias):** `/health` reports `storage: vercel-blob`; demo account registration (201), login (200), wrong password (401), unauthenticated order (401), order creation (201 with subtotal $209.97, free shipping, total $209.97), stock persisted as 11 and 23 after the order, order listed for its owner, insufficient-stock order rejected (400), `/api/events` streams `connected`, and product images/styles/JS return 200.

## Frontend verification note

The storefront has no automated browser test suite in the repository (that would add Playwright and a browser download to CI). All interactive flows listed above were exercised in a real Chromium browser during development. The demo video in `docs/demo/` shows the same flow end to end.
