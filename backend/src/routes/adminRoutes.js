const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

const VALID_ROLES = ['admin', 'sales', 'user'];
const ORDER_STATUS_TRANSITIONS = {
  paid: ['processing'],
  processing: ['shipped'],
  shipped: ['delivered'],
};

router.use(authenticate, authorize('admin'));

// Users & Role Management
router.get('/users', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT id, name, email, role, created_at FROM users ORDER BY created_at DESC, id DESC'
    );
    return res.json({ users: rows });
  } catch (error) {
    return next(error);
  }
});

router.patch('/users/:id/role', async (req, res, next) => {
  try {
    const targetId = Number(req.params.id);
    const { role } = req.body || {};

    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({
        error: `Invalid role. Must be one of: ${VALID_ROLES.join(', ')}.`,
      });
    }
    if (targetId === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'You cannot demote your own admin account.' });
    }

    const updated = await db.queryOne(
      'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, name, email, role, created_at',
      [role, targetId]
    );
    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }

    return res.json({ user: updated });
  } catch (error) {
    return next(error);
  }
});

// Orders Management
router.get('/orders', async (_req, res, next) => {
  try {
    const { rows: orders } = await db.query(
      `SELECT o.id, o.user_id, o.total_amount, o.status, o.payment_status,
              o.razorpay_order_id, o.razorpay_payment_id, o.shipping_address,
              o.created_at, o.updated_at,
              u.name AS buyer_name, u.email AS buyer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC, o.id DESC`
    );

    if (orders.length === 0) {
      return res.json({ orders: [] });
    }

    const orderIds = orders.map((o) => Number(o.id));
    const placeholders = orderIds.map((_, i) => `$${i + 1}`).join(', ');
    const { rows: items } = await db.query(
      `SELECT oi.*, s.name AS seller_name
       FROM order_items oi
       LEFT JOIN users s ON s.id = oi.seller_id
       WHERE oi.order_id IN (${placeholders})
       ORDER BY oi.id ASC`,
      orderIds
    );

    const itemsByOrder = new Map();
    for (const item of items) {
      const orderId = Number(item.order_id);
      const list = itemsByOrder.get(orderId) || [];
      list.push({
        id: Number(item.id),
        product_id: item.product_id ? Number(item.product_id) : null,
        seller_id: Number(item.seller_id),
        seller_name: item.seller_name || 'Seller',
        product_name: item.product_name,
        product_image: item.product_image,
        unit_price: Number(item.unit_price),
        quantity: Number(item.quantity),
        line_total: Number((Number(item.unit_price) * Number(item.quantity)).toFixed(2)),
      });
      itemsByOrder.set(orderId, list);
    }

    return res.json({
      orders: orders.map((order) => ({
        id: Number(order.id),
        user_id: Number(order.user_id),
        buyer_name: order.buyer_name,
        buyer_email: order.buyer_email,
        total_amount: Number(order.total_amount),
        status: order.status,
        payment_status: order.payment_status,
        razorpay_order_id: order.razorpay_order_id,
        razorpay_payment_id: order.razorpay_payment_id,
        shipping_address: order.shipping_address,
        created_at: order.created_at,
        items: itemsByOrder.get(Number(order.id)) || [],
      })),
    });
  } catch (error) {
    return next(error);
  }
});

router.patch('/orders/:id/status', async (req, res, next) => {
  try {
    const orderId = Number(req.params.id);
    const { status } = req.body || {};

    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ error: 'Invalid order ID.' });
    }
    const current = await db.queryOne(
      'SELECT status, payment_status FROM orders WHERE id = $1',
      [orderId]
    );
    if (!current) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (
      current.payment_status !== 'verified' ||
      !(ORDER_STATUS_TRANSITIONS[current.status] || []).includes(status)
    ) {
      return res.status(409).json({
        error: `Order cannot transition from "${current.status}" to "${status}".`,
      });
    }

    const updated = await db.queryOne(
      `UPDATE orders
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = $3 AND payment_status = 'verified'
       RETURNING id, user_id, total_amount, status, payment_status, razorpay_order_id, created_at`,
      [status, orderId, current.status]
    );
    if (!updated) {
      return res.status(409).json({ error: 'Order status changed concurrently. Refresh and retry.' });
    }

    return res.json({
      order: {
        ...updated,
        id: Number(updated.id),
        user_id: Number(updated.user_id),
        total_amount: Number(updated.total_amount),
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Admin Sales & Platform Stats
router.get('/stats', async (_req, res, next) => {
  try {
    const salesAgg = await db.queryOne(
      `SELECT COUNT(*) AS total_orders,
              COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total_amount ELSE 0 END), 0) AS total_sales
       FROM orders`
    );
    const userCount = await db.queryOne('SELECT COUNT(*) AS total_users FROM users');
    const productCount = await db.queryOne('SELECT COUNT(*) AS total_products FROM products');
    const { rows: statusRows } = await db.query(
      'SELECT status, COUNT(*) AS count FROM orders GROUP BY status'
    );

    const ordersByStatus = {};
    for (const row of statusRows) {
      ordersByStatus[row.status] = Number(row.count);
    }

    return res.json({
      stats: {
        totalSales: Number(Number(salesAgg.total_sales || 0).toFixed(2)),
        totalOrders: Number(salesAgg.total_orders || 0),
        totalUsers: Number(userCount.total_users || 0),
        totalProducts: Number(productCount.total_products || 0),
        ordersByStatus,
      },
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
