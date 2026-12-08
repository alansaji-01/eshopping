const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

function formatWishlistItem(row) {
  return {
    id: Number(row.id),
    product_id: Number(row.product_id),
    created_at: row.created_at,
    product: {
      id: Number(row.product_id),
      name: row.name,
      description: row.description,
      price: Number(row.price),
      stock: Number(row.stock),
      category: row.category,
      image_url: row.image_url,
      seller_id: Number(row.seller_id),
      seller_name: row.seller_name,
    },
  };
}

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT w.id, w.product_id, w.created_at,
              p.name, p.description, p.price, p.stock, p.category, p.image_url, p.seller_id,
              u.name AS seller_name
       FROM wishlist_items w
       JOIN products p ON p.id = w.product_id
       JOIN users u ON u.id = p.seller_id
       WHERE w.user_id = $1
       ORDER BY w.created_at DESC, w.id DESC`,
      [req.user.id]
    );
    return res.json({ items: rows.map(formatWishlistItem) });
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const productId = Number(req.body?.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Valid productId is required.' });
    }

    const product = await db.queryOne('SELECT id FROM products WHERE id = $1', [productId]);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    await db.query(
      `INSERT INTO wishlist_items (user_id, product_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, product_id) DO NOTHING`,
      [req.user.id, productId]
    );

    const { rows } = await db.query(
      `SELECT w.id, w.product_id, w.created_at,
              p.name, p.description, p.price, p.stock, p.category, p.image_url, p.seller_id,
              u.name AS seller_name
       FROM wishlist_items w
       JOIN products p ON p.id = w.product_id
       JOIN users u ON u.id = p.seller_id
       WHERE w.user_id = $1
       ORDER BY w.created_at DESC, w.id DESC`,
      [req.user.id]
    );
    return res.status(201).json({ items: rows.map(formatWishlistItem) });
  } catch (error) {
    return next(error);
  }
});

router.delete('/:productId', async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    await db.query(
      'DELETE FROM wishlist_items WHERE user_id = $1 AND product_id = $2',
      [req.user.id, productId]
    );

    return res.json({ message: 'Removed from wishlist.' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
