const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');

let pgPool = null;
let sqliteDb = null;

function isPostgres() {
  return Boolean(env.databaseUrl && env.databaseUrl.startsWith('postgres'));
}

function getSqliteDb() {
  if (!sqliteDb) {
    const dbPath = env.sqlitePath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    sqliteDb = new DatabaseSync(dbPath);
    sqliteDb.exec('PRAGMA foreign_keys = ON;');
  }
  return sqliteDb;
}

function getPgPool() {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: env.databaseUrl,
      ssl: env.nodeEnv === 'production' || env.databaseUrl.includes('render.com')
        ? {
            rejectUnauthorized: true,
            ...(env.databaseSslCa ? { ca: env.databaseSslCa } : {}),
          }
        : false,
    });
  }
  return pgPool;
}

function convertPgParamsToSqlite(sql, params = []) {
  const expandedParams = [];
  const convertedSql = sql.replace(/\$(\d+)/g, (_, indexStr) => {
    const idx = Number(indexStr) - 1;
    expandedParams.push(params[idx]);
    return '?';
  });
  return { convertedSql, expandedParams };
}

function normalizeRow(row) {
  return row ? { ...row } : null;
}

function createSqliteExecutor(db) {
  return {
    async query(sql, params = []) {
      const { convertedSql, expandedParams } = convertPgParamsToSqlite(sql, params);
      const trimmed = convertedSql.trim().toUpperCase();
      const stmt = db.prepare(convertedSql);
      const returnsRows =
        trimmed.startsWith('SELECT') ||
        trimmed.startsWith('WITH') ||
        /\bRETURNING\b/i.test(convertedSql);

      if (returnsRows) {
        const rows = stmt.all(...expandedParams).map(normalizeRow);
        return { rows, rowCount: rows.length };
      }

      const info = stmt.run(...expandedParams);
      return { rows: [], rowCount: Number(info.changes || 0) };
    },
    async queryOne(sql, params = []) {
      const result = await this.query(sql, params);
      return result.rows[0] || null;
    },
  };
}

function createPgExecutor(clientOrPool) {
  return {
    async query(sql, params = []) {
      const res = await clientOrPool.query(sql, params);
      return { rows: res.rows, rowCount: res.rowCount };
    },
    async queryOne(sql, params = []) {
      const res = await clientOrPool.query(sql, params);
      return res.rows[0] || null;
    },
  };
}

async function query(sql, params = []) {
  if (isPostgres()) {
    return createPgExecutor(getPgPool()).query(sql, params);
  }
  return createSqliteExecutor(getSqliteDb()).query(sql, params);
}

async function queryOne(sql, params = []) {
  if (isPostgres()) {
    return createPgExecutor(getPgPool()).queryOne(sql, params);
  }
  return createSqliteExecutor(getSqliteDb()).queryOne(sql, params);
}

async function transaction(callback) {
  if (isPostgres()) {
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await callback(createPgExecutor(client));
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  const db = getSqliteDb();
  const executor = createSqliteExecutor(db);
  db.exec('BEGIN');
  try {
    const result = await callback(executor);
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function initSchema() {
  if (isPostgres()) {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await getPgPool().query(schemaSql);
    return;
  }

  const db = getSqliteDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'sales', 'user')),
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      price REAL NOT NULL CHECK (price >= 0),
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      category TEXT NOT NULL,
      image_url TEXT NOT NULL,
      image_public_id TEXT,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS wishlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, product_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      total_amount REAL NOT NULL CHECK (total_amount >= 0),
      status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled')),
      payment_status TEXT NOT NULL DEFAULT 'verified' CHECK (payment_status IN ('pending', 'verified', 'failed')),
      razorpay_order_id TEXT NOT NULL UNIQUE,
      razorpay_payment_id TEXT,
      razorpay_signature TEXT,
      shipping_address TEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_name TEXT NOT NULL,
      product_image TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0)
    );

    CREATE TABLE IF NOT EXISTS payment_checkouts (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      idempotency_key TEXT NOT NULL,
      razorpay_order_id TEXT UNIQUE,
      amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
      currency TEXT NOT NULL CHECK (currency = 'INR'),
      shipping_address TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'pending', 'failed', 'paid')),
      razorpay_payment_id TEXT UNIQUE,
      razorpay_signature TEXT,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      inventory_reconciliation_required INTEGER NOT NULL DEFAULT 0
        CHECK (inventory_reconciliation_required IN (0, 1)),
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS payment_checkout_items (
      checkout_id TEXT NOT NULL REFERENCES payment_checkouts(id) ON DELETE CASCADE,
      cart_item_id INTEGER NOT NULL,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_name TEXT NOT NULL,
      product_image TEXT NOT NULL,
      unit_amount_paise INTEGER NOT NULL CHECK (unit_amount_paise >= 0),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      PRIMARY KEY (checkout_id, cart_item_id)
    );

    CREATE TABLE IF NOT EXISTS payment_webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      received_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
    CREATE INDEX IF NOT EXISTS idx_products_seller_id ON products(seller_id);
    CREATE INDEX IF NOT EXISTS idx_cart_user_id ON cart_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_wishlist_user_id ON wishlist_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_order_items_seller_id ON order_items(seller_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_razorpay_payment_id
      ON orders(razorpay_payment_id) WHERE razorpay_payment_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_payment_checkouts_user_status
      ON payment_checkouts(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_payment_checkout_items_product
      ON payment_checkout_items(product_id);
  `);
}

async function resetDbForTests() {
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
}

module.exports = {
  isPostgres,
  query,
  queryOne,
  transaction,
  initSchema,
  resetDbForTests,
  closeDb,
};
