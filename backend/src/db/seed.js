const bcrypt = require('bcryptjs');
const db = require('./index');
const env = require('../config/env');

const DEMO_USERS = [
  {
    name: 'Admin User',
    email: 'admin@example.com',
    password: 'Admin@123',
    role: 'admin',
  },
  {
    name: 'Priya Sharma (Sales)',
    email: 'sales@example.com',
    password: 'Sales@123',
    role: 'sales',
  },
  {
    name: 'Arjun Mehta (Sales)',
    email: 'sales2@example.com',
    password: 'Sales@123',
    role: 'sales',
  },
  {
    name: 'Alex Customer',
    email: 'user@example.com',
    password: 'User@123',
    role: 'user',
  },
];

const DEMO_PRODUCTS = [
  {
    name: 'Studio ANC Wireless Headphones',
    description:
      'Over-ear active noise cancelling headphones with 40-hour battery life, multipoint Bluetooth 5.3, and plush memory foam earcups.',
    price: 4999,
    stock: 25,
    category: 'Electronics',
    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales@example.com',
  },
  {
    name: 'Minimalist Mechanical Keyboard',
    description:
      '75% hot-swappable aluminum mechanical keyboard with tactile switches, PBT keycaps, and USB-C braided cable.',
    price: 6499,
    stock: 18,
    category: 'Electronics',
    imageUrl: 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales@example.com',
  },
  {
    name: 'Chrono Classic Leather Watch',
    description:
      'Sapphire crystal minimalist wristwatch with Japanese quartz movement and full-grain Italian leather strap.',
    price: 3499,
    stock: 30,
    category: 'Accessories',
    imageUrl: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales@example.com',
  },
  {
    name: 'AeroRun Knit Sneakers',
    description:
      'Lightweight breathable running shoes with responsive EVA midsole cushioning and durable traction outsole.',
    price: 2999,
    stock: 40,
    category: 'Fashion',
    imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales2@example.com',
  },
  {
    name: 'Nordic Ceramic Pour-Over Set',
    description:
      'Hand-glazed matte stoneware coffee dripper and carafe crafted for clean, balanced morning brews.',
    price: 1899,
    stock: 22,
    category: 'Home & Living',
    imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales2@example.com',
  },
  {
    name: 'Urban Commuter Canvas Backpack',
    description:
      'Water-resistant waxed canvas backpack with padded 16-inch laptop sleeve, hidden passport pocket, and brass hardware.',
    price: 2499,
    stock: 15,
    category: 'Accessories',
    imageUrl: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales2@example.com',
  },
  {
    name: 'Smart Fitness Tracker Band',
    description:
      'AMOLED health & workout tracker with continuous heart rate monitoring, sleep stages, and 14-day battery life.',
    price: 2199,
    stock: 35,
    category: 'Fitness',
    imageUrl: 'https://images.unsplash.com/photo-1575311373937-040b8e1fd5b6?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'admin@example.com',
  },
  {
    name: 'Organic Cotton Oversized Hoodie',
    description:
      '420 GSM French terry organic cotton hoodie with garment-dyed finish and double-lined structured hood.',
    price: 1999,
    stock: 50,
    category: 'Fashion',
    imageUrl: 'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=80',
    sellerEmail: 'sales@example.com',
  },
];

async function seedDatabase({ force = false } = {}) {
  await db.initSchema();

  if (env.nodeEnv === 'production') {
    return { seeded: false, reason: 'Demo seeding is disabled in production.' };
  }

  const existingUsers = await db.queryOne('SELECT COUNT(*) AS count FROM users');
  if (!force && Number(existingUsers.count) > 0) {
    return { seeded: false };
  }

  const userIdsByEmail = {};
  for (const user of DEMO_USERS) {
    const existing = await db.queryOne('SELECT id FROM users WHERE email = $1', [user.email]);
    if (existing) {
      userIdsByEmail[user.email] = existing.id;
      continue;
    }
    const passwordHash = await bcrypt.hash(user.password, 10);
    const inserted = await db.queryOne(
      'INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id',
      [user.name, user.email, passwordHash, user.role]
    );
    userIdsByEmail[user.email] = inserted.id;
  }

  const existingProducts = await db.queryOne('SELECT COUNT(*) AS count FROM products');
  if (Number(existingProducts.count) === 0) {
    for (const product of DEMO_PRODUCTS) {
      const sellerId = userIdsByEmail[product.sellerEmail] || userIdsByEmail['admin@example.com'];
      await db.query(
        `INSERT INTO products (name, description, price, stock, category, image_url, seller_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          product.name,
          product.description,
          product.price,
          product.stock,
          product.category,
          product.imageUrl,
          sellerId,
        ]
      );
    }
  }

  return { seeded: true };
}

if (require.main === module) {
  seedDatabase({ force: true })
    .then((res) => {
      console.log('Seed completed:', res);
      return db.closeDb();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase, DEMO_USERS, DEMO_PRODUCTS };
