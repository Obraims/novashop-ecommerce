// Storage layer for the whole application database.
//
// - Local development / tests: a JSON file on disk (data/db.json by default).
// - Vercel production: a private Vercel Blob object (BLOB_READ_WRITE_TOKEN).
//
// All writes go through `mutateDb`, which runs mutations one at a time and only
// saves when the mutation succeeds. Reads always fetch fresh data so multiple
// serverless instances see the latest stock and orders.

const fs = require('fs');
const path = require('path');
const { DEFAULT_PRODUCTS, cloneCatalog } = require('./catalog');

const BLOB_PATHNAME = 'novashop/db.json';

function isBlobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function dbFilePath() {
  return process.env.NOVASHOP_DB_FILE || path.join(__dirname, '..', 'data', 'db.json');
}

function seedDb() {
  return { users: [], products: cloneCatalog(), orders: [] };
}

// Keep stored users/orders, merge catalog defaults so new products appear,
// and keep the stored stock level for products that already exist.
function normalize(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const users = Array.isArray(source.users) ? source.users : [];
  const orders = Array.isArray(source.orders) ? source.orders : [];
  const storedProducts = Array.isArray(source.products) ? source.products : [];

  const products = DEFAULT_PRODUCTS.map((seed) => {
    const stored = storedProducts.find((p) => p && p.id === seed.id);
    if (!stored) return { ...seed };
    const stock = Number.isFinite(stored.stock) ? Math.max(0, Math.floor(stored.stock)) : seed.stock;
    return { ...seed, stock };
  });

  return { users, products, orders };
}

async function readRaw() {
  if (isBlobEnabled()) {
    const { get } = require('@vercel/blob');
    const result = await get(BLOB_PATHNAME, { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const text = await new Response(result.stream).text();
    return JSON.parse(text);
  }

  const file = dbFilePath();
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function writeRaw(db) {
  if (isBlobEnabled()) {
    const { put } = require('@vercel/blob');
    await put(BLOB_PATHNAME, JSON.stringify(db), {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
      cacheControlMaxAge: 60,
    });
    return;
  }

  const file = dbFilePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}

// Promise-chain mutex: serializes writes inside one process.
let queue = Promise.resolve();
function runLocked(task) {
  const run = queue.then(task, task);
  queue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function getDb() {
  const raw = await readRaw();
  return raw ? normalize(raw) : seedDb();
}

function mutateDb(mutator) {
  return runLocked(async () => {
    const raw = await readRaw();
    const db = normalize(raw || seedDb());
    const result = await mutator(db);
    await writeRaw(db);
    return result;
  });
}

module.exports = { isBlobEnabled, dbFilePath, seedDb, normalize, getDb, mutateDb, BLOB_PATHNAME };
