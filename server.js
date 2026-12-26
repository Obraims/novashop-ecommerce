const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { SHIPPING } = require('./lib/catalog');
const { hashPassword, verifyPassword, signToken, publicUser, requireAuth } = require('./lib/auth');
const { getDb, mutateDb, isBlobEnabled } = require('./lib/store');

const PORT = Number(process.env.PORT) || 3004;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '32kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  express.static(path.join(__dirname, 'public'), {
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
  })
);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- Real-time updates (Server-Sent Events) ----------
const sseClients = new Set();

function broadcast(event, payload) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function stockSnapshot(products) {
  return products.map(({ id, stock }) => ({ id, stock }));
}

app.get('/api/events', (req, res) => {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write('retry: 5000\n\n');
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      /* connection already closed */
    }
  }, 20000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// ---------- Health ----------
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    storage: isBlobEnabled() ? 'vercel-blob' : 'file',
    time: new Date().toISOString(),
  });
});

// ---------- Auth ----------
app.post(
  '/api/auth/register',
  asyncHandler(async (req, res) => {
    const name = String(req.body?.name || '').trim() || 'Customer';
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (name.length > 60) throw new HttpError(400, 'Name must be 60 characters or fewer');
    if (!EMAIL_RE.test(email) || email.length > 254) throw new HttpError(400, 'Enter a valid email address');
    if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
    if (password.length > 128) throw new HttpError(400, 'Password must be 128 characters or fewer');

    const passwordHash = hashPassword(password);
    const { user } = await mutateDb((db) => {
      if (db.users.some((u) => u.email === email)) {
        throw new HttpError(409, 'This email is already registered');
      }
      const newUser = {
        id: crypto.randomUUID(),
        email,
        name,
        role: 'customer',
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      db.users.push(newUser);
      return { user: newUser };
    });

    const token = signToken({ sub: user.id, email: user.email, name: user.name, role: user.role });
    res.status(201).json({ token, user: publicUser(user) });
  })
);

app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) throw new HttpError(400, 'Email and password are required');

    const db = await getDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const token = signToken({ sub: user.id, email: user.email, name: user.name, role: user.role });
    res.json({ token, user: publicUser(user) });
  })
);

app.get(
  '/api/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const user = db.users.find((u) => u.id === req.user.sub);
    if (!user) throw new HttpError(401, 'Session is no longer valid');
    res.json({ user: publicUser(user) });
  })
);

// ---------- Products ----------
app.get(
  '/api/products',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const category = String(req.query.category || 'all').toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
    const sort = String(req.query.sort || 'featured');

    let products = db.products;
    if (category !== 'all') products = products.filter((p) => p.category === category);
    if (q) {
      products = products.filter((p) => `${p.name} ${p.description} ${p.category}`.toLowerCase().includes(q));
    }

    const sorted = [...products];
    if (sort === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    else if (sort === 'rating') sorted.sort((a, b) => b.rating - a.rating);
    else if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      products: sorted,
      total: sorted.length,
      categories: [...new Set(db.products.map((p) => p.category))],
      shipping: SHIPPING,
    });
  })
);

app.get(
  '/api/products/:id',
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) throw new HttpError(404, 'Product not found');
    res.json({ product });
  })
);

// ---------- Orders ----------
app.get(
  '/api/orders',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const orders = db.orders.filter((o) => o.userId === req.user.sub);
    res.json({ orders });
  })
);

app.get(
  '/api/orders/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const db = await getDb();
    const order = db.orders.find((o) => o.id === req.params.id && o.userId === req.user.sub);
    if (!order) throw new HttpError(404, 'Order not found');
    res.json({ order });
  })
);

app.post(
  '/api/orders',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rawItems = req.body?.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) throw new HttpError(400, 'Your cart is empty');
    if (rawItems.length > 50) throw new HttpError(400, 'Too many items in one order');

    // Combine duplicate product entries so stock checks are always accurate.
    const wanted = new Map();
    for (const entry of rawItems) {
      const productId = String(entry?.productId || '');
      const qty = Number(entry?.qty);
      if (!productId) throw new HttpError(400, 'Each cart item needs a product id');
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        throw new HttpError(400, 'Quantity must be a whole number between 1 and 99');
      }
      const combined = (wanted.get(productId) || 0) + qty;
      if (combined > 99) throw new HttpError(400, 'Quantity must be a whole number between 1 and 99');
      wanted.set(productId, combined);
    }

    const { order, products } = await mutateDb((db) => {
      let subtotal = 0;
      const orderItems = [];

      for (const [productId, qty] of wanted) {
        const product = db.products.find((p) => p.id === productId);
        if (!product) throw new HttpError(404, `Product ${productId} was not found`);
        if (product.stock < qty) {
          throw new HttpError(400, product.stock === 0 ? `${product.name} is out of stock` : `Only ${product.stock} left of ${product.name}`);
        }
        product.stock -= qty;
        subtotal += product.price * qty;
        orderItems.push({
          productId: product.id,
          name: product.name,
          image: product.image,
          price: product.price,
          qty,
        });
      }

      subtotal = Math.round(subtotal * 100) / 100;
      const shipping = subtotal >= SHIPPING.freeOver ? 0 : SHIPPING.flat;
      const total = Math.round((subtotal + shipping) * 100) / 100;

      const newOrder = {
        id: `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        userId: req.user.sub,
        items: orderItems,
        subtotal,
        shipping,
        total,
        status: 'confirmed',
        createdAt: new Date().toISOString(),
      };
      db.orders.unshift(newOrder);
      return { order: newOrder, products: stockSnapshot(db.products) };
    });

    broadcast('stock:updated', { products });
    res.status(201).json({ order });
  })
);

// ---------- 404 + error handling ----------
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  if (err instanceof SyntaxError && err.status === 400) return res.status(400).json({ error: 'Invalid JSON body' });
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`NovaShop running on http://localhost:${PORT}`));
}

module.exports = app;
