// Unit tests for the storage layer (local JSON file mode) and catalog seed data.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DB_FILE = path.join(os.tmpdir(), `novashop-store-test-${process.pid}-${Date.now()}.json`);
process.env.NOVASHOP_DB_FILE = DB_FILE;
delete process.env.BLOB_READ_WRITE_TOKEN;

const store = require('../lib/store');
const { DEFAULT_PRODUCTS, cloneCatalog, SHIPPING } = require('../lib/catalog');

test.after(() => {
  try {
    fs.unlinkSync(DB_FILE);
  } catch {
    /* already removed */
  }
});

test('catalog seed data is valid and every product has a unique id', () => {
  const ids = new Set(DEFAULT_PRODUCTS.map((p) => p.id));
  assert.equal(ids.size, DEFAULT_PRODUCTS.length);
  for (const product of DEFAULT_PRODUCTS) {
    assert.ok(product.name && product.description);
    assert.ok(product.price > 0);
    assert.ok(product.stock > 0);
    assert.ok(['electronics', 'accessories', 'lifestyle'].includes(product.category));
  }
  assert.ok(SHIPPING.freeOver > SHIPPING.flat);

  const copy = cloneCatalog();
  copy[0].stock = 999;
  assert.notEqual(DEFAULT_PRODUCTS[0].stock, 999, 'cloneCatalog must not mutate defaults');
});

test('file storage seeds defaults and persists mutations', async () => {
  assert.equal(store.isBlobEnabled(), false);
  assert.equal(store.dbFilePath(), DB_FILE);

  const seeded = await store.getDb();
  assert.equal(seeded.products.length, DEFAULT_PRODUCTS.length);
  assert.deepEqual(seeded.users, []);
  assert.deepEqual(seeded.orders, []);
  assert.ok(!fs.existsSync(DB_FILE), 'reading must not create the file');

  const result = await store.mutateDb((db) => {
    db.users.push({ id: 'u1', email: 'a@example.com' });
    db.orders.push({ id: 'ORD-1', userId: 'u1', items: [] });
    db.products.find((p) => p.id === 'p-1').stock = 3;
    return 'saved';
  });
  assert.equal(result, 'saved');

  const reread = await store.getDb();
  assert.equal(reread.users.length, 1);
  assert.equal(reread.orders.length, 1);
  assert.equal(reread.products.find((p) => p.id === 'p-1').stock, 3);
});

test('a failing mutation does not save partial changes', async () => {
  const before = fs.readFileSync(DB_FILE, 'utf8');
  await assert.rejects(
    store.mutateDb((db) => {
      db.users.push({ id: 'should-not-save' });
      throw new Error('boom');
    }),
    /boom/
  );
  assert.equal(fs.readFileSync(DB_FILE, 'utf8'), before);
  const db = await store.getDb();
  assert.ok(!db.users.some((u) => u.id === 'should-not-save'));
});

test('normalize keeps stored stock, merges new catalog products and repairs bad data', () => {
  const normalized = store.normalize({
    users: null,
    orders: 'nope',
    products: [{ id: 'p-1', stock: 4.9 }, { id: 'removed-product', stock: 50 }, { id: 'p-2', stock: -5 }, null],
  });
  assert.deepEqual(normalized.users, []);
  assert.deepEqual(normalized.orders, []);
  assert.equal(normalized.products.length, DEFAULT_PRODUCTS.length);
  assert.equal(normalized.products.find((p) => p.id === 'p-1').stock, 4);
  assert.equal(normalized.products.find((p) => p.id === 'p-2').stock, 0);
  assert.ok(!normalized.products.some((p) => p.id === 'removed-product'));

  const fromNothing = store.normalize(null);
  assert.equal(fromNothing.products.length, DEFAULT_PRODUCTS.length);
});

test('concurrent mutations are serialized in order', async () => {
  await store.mutateDb((db) => {
    db.orders = [];
  });
  await Promise.all(
    Array.from({ length: 5 }, (_, index) =>
      store.mutateDb((db) => {
        db.orders.push({ id: `ORD-${index}`, userId: 'u1', items: [] });
      })
    )
  );
  const db = await store.getDb();
  assert.equal(db.orders.length, 5);
  assert.deepEqual(
    db.orders.map((o) => o.id),
    ['ORD-0', 'ORD-1', 'ORD-2', 'ORD-3', 'ORD-4']
  );
});
