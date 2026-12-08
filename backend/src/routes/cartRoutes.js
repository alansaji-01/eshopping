const express = require('express');
const db = require('../db');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

async function fetchCartPayload(userId) {
  const { rows } = await db.query(
    `SELECT c.id, c.product_id, c.quantity, c.created_at, c.updated_at,
            p.name, p.description, p.price, p.stock, p.category, p.image_url, p.seller_id,
            u.name AS seller_name
     FROM cart_items c
     JOIN products p ON p.id = c.product_id
     JOIN users u ON u.id = p.seller_id
     WHERE c.user_id = $1
     ORDER BY c.created_at DESC, c.id DESC`,
    [userId]
  );

  const items = rows.map((row) => {
    const price = Number(row.price);
    const quantity = Number(row.quantity);
    return {
      id: Number(row.id),
      product_id: Number(row.product_id),
      quantity,
      line_total: Number((price * quantity).toFixed(2)),
      product: {
        id: Number(row.product_id),
        name: row.name,
        description: row.description,
        price,
        stock: Number(row.stock),
        category: row.category,
        image_url: row.image_url,
        seller_id: Number(row.seller_id),
        seller_name: row.seller_name,
      },
    };
  });

  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = Number(
    items.reduce((sum, item) => sum + item.line_total, 0).toFixed(2)
  );

  return { items, itemCount, subtotal };
}

router.get('/', async (req, res, next) => {
  try {
    const cart = await fetchCartPayload(req.user.id);
    return res.json(cart);
  } catch (error) {
    return next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const productId = Number(req.body?.productId);
    const quantity = req.body?.quantity === undefined ? 1 : Number(req.body.quantity);

    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Valid productId is required.' });
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return res.status(400).json({ error: 'Quantity must be a positive integer.' });
    }

    const product = await db.queryOne('SELECT id, stock FROM products WHERE id = $1', [productId]);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const existing = await db.queryOne(
      'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2',
      [req.user.id, productId]
    );
    const nextQty = (existing ? Number(existing.quantity) : 0) + quantity;

    if (nextQty > Number(product.stock)) {
      return res.status(400).json({
        error: `Only ${product.stock} unit(s) available in stock.`,
      });
    }

    if (existing) {
      await db.query(
        'UPDATE cart_items SET quantity = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [nextQty, existing.id]
      );
    } else {
      await db.query(
        'INSERT INTO cart_items (user_id, product_id, quantity) VALUES ($1, $2, $3)',
        [req.user.id, productId, nextQty]
      );
    }

    const cart = await fetchCartPayload(req.user.id);
    return res.status(201).json(cart);
  } catch (error) {
    return next(error);
  }
});

router.patch('/:productId', async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    const quantity = Number(req.body?.quantity);

    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }
    if (!Number.isInteger(quantity)) {
      return res.status(400).json({ error: 'Quantity must be an integer.' });
    }

    if (quantity <= 0) {
      await db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
        req.user.id,
        productId,
      ]);
      const cart = await fetchCartPayload(req.user.id);
      return res.json(cart);
    }

    const product = await db.queryOne('SELECT id, stock FROM products WHERE id = $1', [productId]);
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    if (quantity > Number(product.stock)) {
      return res.status(400).json({
        error: `Only ${product.stock} unit(s) available in stock.`,
      });
    }

    const updated = await db.queryOne(
      `UPDATE cart_items
       SET quantity = $1, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = $2 AND product_id = $3
       RETURNING id`,
      [quantity, req.user.id, productId]
    );

    if (!updated) {
      return res.status(404).json({ error: 'Item not found in cart.' });
    }

    const cart = await fetchCartPayload(req.user.id);
    return res.json(cart);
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

    await db.query('DELETE FROM cart_items WHERE user_id = $1 AND product_id = $2', [
      req.user.id,
      productId,
    ]);

    const cart = await fetchCartPayload(req.user.id);
    return res.json(cart);
  } catch (error) {
    return next(error);
  }
});

router.delete('/', async (req, res, next) => {
  try {
    await db.query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id]);
    const cart = await fetchCartPayload(req.user.id);
    return res.json(cart);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
