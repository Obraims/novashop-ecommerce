// Integration tests: they start the real Express app on a random port and
// exercise the HTTP API against an isolated temporary JSON database.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DB_FILE = path.join(os.tmpdir(), `novashop-test-${process.pid}-${Date.now()}.json`);
process.env.NOVASHOP_DB_FILE = DB_FILE;
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.JWT_SECRET;

const app = require('../server');

let server;
let baseUrl;

async function request(urlPath, { method = 'GET', body, token, rawBody, headers = {} } = {}) {
  const opts = { method, headers: { ...headers } };
  if (token) opts.headers.Authorization = `Bearer ${token}`;
  if (rawBody !== undefined) {
    opts.body = rawBody;
    opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
  } else if (body !== undefined) {
    opts.body = JSON.stringify(body);
    opts.headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

let emailCounter = 0;
function uniqueEmail(prefix = 'user') {
  emailCounter += 1;
  return `${prefix}-${process.pid}-${Date.now()}-${emailCounter}@example.com`;
}

async function register(overrides = {}) {
  const payload = { name: 'Test Shopper', email: uniqueEmail(), password: 'password123', ...overrides };
  const res = await request('/api/auth/register', { method: 'POST', body: payload });
  return { ...res, payload };
}

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  for (const suffix of ['', '.tmp']) {
    try {
      fs.unlinkSync(DB_FILE + suffix);
    } catch {
      /* already removed */
    }
  }
});

test('health check, static storefront and API 404s', async () => {
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.storage, 'file');
  assert.ok(health.headers.get('x-content-type-options') === 'nosniff');

  const home = await request('/');
  assert.equal(home.status, 200);
  assert.match(String(home.data), /NovaShop/);

  const css = await request('/styles.css');
  assert.equal(css.status, 200);

  const missing = await request('/api/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Not found');
});

test('product catalog: listing, categories, search, sorting and detail', async () => {
  const all = await request('/api/products');
  assert.equal(all.status, 200);
  assert.equal(all.data.products.length, 8);
  assert.equal(all.data.total, 8);
  assert.deepEqual(all.data.categories.sort(), ['accessories', 'electronics', 'lifestyle']);
  assert.equal(all.data.shipping.freeOver, 75);

  const electronics = await request('/api/products?category=electronics');
  assert.equal(electronics.status, 200);
  assert.ok(electronics.data.products.length > 0);
  assert.ok(electronics.data.products.every((p) => p.category === 'electronics'));

  const unknownCategory = await request('/api/products?category=toys');
  assert.equal(unknownCategory.status, 200);
  assert.equal(unknownCategory.data.products.length, 0);
  assert.equal(unknownCategory.data.total, 0);

  const search = await request('/api/products?q=lamp');
  assert.equal(search.status, 200);
  assert.equal(search.data.products.length, 1);
  assert.equal(search.data.products[0].id, 'p-6');

  const searchDescription = await request('/api/products?q=water-resistant');
  assert.equal(searchDescription.status, 200);
  assert.ok(searchDescription.data.products.some((p) => p.id === 'p-7'));

  const noMatch = await request('/api/products?q=zzzzzz');
  assert.equal(noMatch.data.products.length, 0);

  const asc = await request('/api/products?sort=price-asc');
  const ascPrices = asc.data.products.map((p) => p.price);
  assert.deepEqual(ascPrices, [...ascPrices].sort((a, b) => a - b));

  const desc = await request('/api/products?sort=price-desc');
  const descPrices = desc.data.products.map((p) => p.price);
  assert.deepEqual(descPrices, [...descPrices].sort((a, b) => b - a));

  const rated = await request('/api/products?sort=rating');
  const ratings = rated.data.products.map((p) => p.rating);
  assert.deepEqual(ratings, [...ratings].sort((a, b) => b - a));

  const byName = await request('/api/products?sort=name');
  const names = byName.data.products.map((p) => p.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));

  const detail = await request('/api/products/p-1');
  assert.equal(detail.status, 200);
  assert.equal(detail.data.product.name, 'Aurora ANC Headphones');
  assert.equal(typeof detail.data.product.description, 'string');

  const missing = await request('/api/products/p-999');
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'Product not found');
});

test('registration validates input, hashes passwords and rejects duplicate emails', async () => {
  const shortPassword = await register({ password: '123' });
  assert.equal(shortPassword.status, 400);
  assert.match(shortPassword.data.error, /at least 6/i);

  const longPassword = await register({ password: 'a'.repeat(129) });
  assert.equal(longPassword.status, 400);

  const badEmail = await register({ email: 'not-an-email' });
  assert.equal(badEmail.status, 400);
  assert.match(badEmail.data.error, /valid email/i);

  const longName = await register({ name: 'N'.repeat(61) });
  assert.equal(longName.status, 400);

  const created = await register({ name: 'Ada Lovelace' });
  assert.equal(created.status, 201);
  assert.equal(typeof created.data.token, 'string');
  assert.equal(created.data.user.name, 'Ada Lovelace');
  assert.equal(created.data.user.email, created.payload.email.toLowerCase());
  assert.equal(created.data.user.role, 'customer');
  assert.equal(created.data.user.passwordHash, undefined);

  const duplicate = await request('/api/auth/register', { method: 'POST', body: created.payload });
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.data.error, /already registered/i);

  const defaultName = await register({ name: '' });
  assert.equal(defaultName.status, 201);
  assert.equal(defaultName.data.user.name, 'Customer');

  // The stored database must never contain plain-text passwords.
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  assert.ok(!raw.includes('"password123"'));
  assert.ok(raw.includes('passwordHash'));
});

test('login and session endpoints', async () => {
  const user = await register({ name: 'Grace Hopper' });

  const wrong = await request('/api/auth/login', {
    method: 'POST',
    body: { email: user.payload.email, password: 'wrong-password' },
  });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error, 'Invalid email or password');

  const unknown = await request('/api/auth/login', {
    method: 'POST',
    body: { email: uniqueEmail('ghost'), password: 'password123' },
  });
  assert.equal(unknown.status, 401);

  const emptyLogin = await request('/api/auth/login', { method: 'POST', body: {} });
  assert.equal(emptyLogin.status, 400);

  const login = await request('/api/auth/login', {
    method: 'POST',
    body: { email: `  ${user.payload.email.toUpperCase()} `, password: 'password123' },
  });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.name, 'Grace Hopper');
  assert.equal(typeof login.data.token, 'string');

  const me = await request('/api/auth/me', { token: login.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.email, user.payload.email);

  const noToken = await request('/api/auth/me');
  assert.equal(noToken.status, 401);

  const tampered = await request('/api/auth/me', { token: `${login.data.token.slice(0, -2)}xx` });
  assert.equal(tampered.status, 401);

  // A valid token for a user that no longer exists must be rejected.
  const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  db.users = db.users.filter((u) => u.email !== user.payload.email);
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  const ghost = await request('/api/auth/me', { token: login.data.token });
  assert.equal(ghost.status, 401);
});

test('orders require auth and validate every cart line', async () => {
  const noAuth = await request('/api/orders', { method: 'POST', body: { items: [{ productId: 'p-1', qty: 1 }] } });
  assert.equal(noAuth.status, 401);

  const user = await register();
  const token = user.data.token;

  const cases = [
    [{ items: [] }, 400, /cart is empty/i],
    [{}, 400, /cart is empty/i],
    [{ items: Array.from({ length: 51 }, () => ({ productId: 'p-1', qty: 1 })) }, 400, /too many/i],
    [{ items: [{ qty: 1 }] }, 400, /product id/i],
    [{ items: [{ productId: 'p-1', qty: 0 }] }, 400, /between 1 and 99/i],
    [{ items: [{ productId: 'p-1', qty: 1.5 }] }, 400, /between 1 and 99/i],
    [{ items: [{ productId: 'p-1', qty: 100 }] }, 400, /between 1 and 99/i],
    [{ items: [{ productId: 'p-1', qty: 60 }, { productId: 'p-1', qty: 60 }] }, 400, /between 1 and 99/i],
    [{ items: [{ productId: 'p-404', qty: 1 }] }, 404, /was not found/i],
    [{ items: [{ productId: 'p-4', qty: 7 }] }, 400, /Only 6 left/],
    [{ items: [{ productId: 'p-4', qty: 4 }, { productId: 'p-4', qty: 4 }] }, 400, /Only 6 left/],
  ];

  for (const [body, status, pattern] of cases) {
    const res = await request('/api/orders', { method: 'POST', body, token });
    assert.equal(res.status, status, `expected ${status} for ${JSON.stringify(body).slice(0, 80)}`);
    assert.match(res.data.error, pattern);
  }

  // Failed orders must not change stock or create orders.
  const check = await request('/api/products/p-4');
  assert.equal(check.data.product.stock, 6);
  const orders = await request('/api/orders', { token });
  assert.equal(orders.status, 200);
  assert.equal(orders.data.orders.length, 0);
});

test('checkout reduces stock, calculates shipping and keeps orders private', async () => {
  const alice = await register({ name: 'Alice' });
  const bob = await register({ name: 'Bob' });
  const aliceToken = alice.data.token;
  const bobToken = bob.data.token;

  // Order under the free-shipping threshold: $29.99 + $5.99 shipping.
  const smallRes = await request('/api/orders', {
    method: 'POST',
    token: aliceToken,
    body: { items: [{ productId: 'p-5', qty: 1 }] },
  });
  assert.equal(smallRes.status, 201);
  const small = smallRes.data.order;
  assert.match(small.id, /^ORD-[A-Z0-9]{8}$/);
  assert.equal(small.status, 'confirmed');
  assert.equal(small.subtotal, 29.99);
  assert.equal(small.shipping, 5.99);
  assert.equal(small.total, 35.98);
  assert.equal(small.items[0].qty, 1);
  assert.equal(small.items[0].name, 'Terra Insulated Bottle');
  assert.equal(small.userId, alice.data.user.id);

  const bottle = await request('/api/products/p-5');
  assert.equal(bottle.data.product.stock, 24);

  // Order above the threshold: shipping is free.
  const bigRes = await request('/api/orders', {
    method: 'POST',
    token: aliceToken,
    body: { items: [{ productId: 'p-1', qty: 1 }] },
  });
  assert.equal(bigRes.status, 201);
  assert.equal(bigRes.data.order.subtotal, 149.99);
  assert.equal(bigRes.data.order.shipping, 0);
  assert.equal(bigRes.data.order.total, 149.99);

  // Duplicate lines are combined into one line.
  const dupRes = await request('/api/orders', {
    method: 'POST',
    token: aliceToken,
    body: { items: [{ productId: 'p-2', qty: 1 }, { productId: 'p-2', qty: 1 }] },
  });
  assert.equal(dupRes.status, 201);
  assert.equal(dupRes.data.order.items.length, 1);
  assert.equal(dupRes.data.order.items[0].qty, 2);
  assert.equal(dupRes.data.order.subtotal, 179);
  assert.equal(dupRes.data.order.shipping, 0);

  const keyboard = await request('/api/products/p-2');
  assert.equal(keyboard.data.product.stock, 6);

  // Orders are newest first and visible only to their owner.
  const aliceOrders = await request('/api/orders', { token: aliceToken });
  assert.equal(aliceOrders.status, 200);
  assert.equal(aliceOrders.data.orders.length, 3);
  assert.equal(aliceOrders.data.orders[0].id, dupRes.data.order.id);

  const bobOrders = await request('/api/orders', { token: bobToken });
  assert.equal(bobOrders.status, 200);
  assert.equal(bobOrders.data.orders.length, 0);

  const ownOrder = await request(`/api/orders/${small.id}`, { token: aliceToken });
  assert.equal(ownOrder.status, 200);
  assert.equal(ownOrder.data.order.id, small.id);

  const notOwned = await request(`/api/orders/${small.id}`, { token: bobToken });
  assert.equal(notOwned.status, 404);

  const unknown = await request('/api/orders/ORD-NOPE', { token: aliceToken });
  assert.equal(unknown.status, 404);
});

test('buying all remaining stock marks a product as sold out', async () => {
  const user = await register();
  const token = user.data.token;

  const res = await request('/api/orders', {
    method: 'POST',
    token,
    body: { items: [{ productId: 'p-4', qty: 6 }] },
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.order.shipping, 0);
  assert.equal(res.data.order.total, 1194);

  const soldOut = await request('/api/products/p-4');
  assert.equal(soldOut.data.product.stock, 0);

  const again = await request('/api/orders', { method: 'POST', token, body: { items: [{ productId: 'p-4', qty: 1 }] } });
  assert.equal(again.status, 400);
  assert.match(again.data.error, /out of stock/i);
});

test('malformed and oversized JSON bodies return clean errors', async () => {
  const malformed = await request('/api/auth/login', { method: 'POST', rawBody: '{"email":' });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.data.error, 'Invalid JSON body');

  const huge = await request('/api/auth/login', {
    method: 'POST',
    rawBody: JSON.stringify({ email: `${'a'.repeat(40000)}@example.com`, password: 'password123' }),
  });
  assert.equal(huge.status, 413);
  assert.equal(huge.data.error, 'Request body is too large');
});

test('server-sent events announce stock changes in real time', async () => {
  const controller = new AbortController();
  const res = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  async function readUntil(needle, pattern) {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      if (buffer.includes(needle) && (!pattern || pattern.test(buffer))) return true;
      const chunk = await Promise.race([
        reader.read(),
        new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), 1000)),
      ]);
      if (chunk.timeout || chunk.done) return buffer.includes(needle) && (!pattern || pattern.test(buffer));
      buffer += decoder.decode(chunk.value, { stream: true });
    }
    return false;
  }

  try {
    assert.ok(await readUntil('event: connected'));

    const user = await register();
    const order = await request('/api/orders', {
      method: 'POST',
      token: user.data.token,
      body: { items: [{ productId: 'p-3', qty: 1 }] },
    });
    assert.equal(order.status, 201);

    assert.ok(await readUntil('event: stock:updated', /"id":"p-3","stock":14/));
  } finally {
    controller.abort();
    await reader.cancel().catch(() => {});
  }
});
