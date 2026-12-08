const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

function formatOrderItems(rows) {
  return rows.map((item) => ({
    id: Number(item.id),
    order_id: Number(item.order_id),
    product_id: item.product_id ? Number(item.product_id) : null,
    seller_id: Number(item.seller_id),
    product_name: item.product_name,
    product_image: item.product_image,
    unit_price: Number(item.unit_price),
    quantity: Number(item.quantity),
    line_total: Number((Number(item.unit_price) * Number(item.quantity)).toFixed(2)),
  }));
}

// User: view their own past orders
router.get('/my', async (req, res, next) => {
  try {
    const { rows: orders } = await db.query(
      `SELECT id, user_id, total_amount, status, payment_status,
              razorpay_order_id, razorpay_payment_id, shipping_address, created_at
       FROM orders
       WHERE user_id = $1
       ORDER BY created_at DESC, id DESC`,
      [req.user.id]
    );

    if (orders.length === 0) {
      return res.json({ orders: [] });
    }

    const orderIds = orders.map((o) => Number(o.id));
    const placeholders = orderIds.map((_, i) => `$${i + 1}`).join(', ');
    const { rows: items } = await db.query(
      `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
      orderIds
    );

    const itemsByOrder = new Map();
    for (const item of formatOrderItems(items)) {
      const list = itemsByOrder.get(item.order_id) || [];
      list.push(item);
      itemsByOrder.set(item.order_id, list);
    }

    return res.json({
      orders: orders.map((order) => ({
        id: Number(order.id),
        user_id: Number(order.user_id),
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

// Sales Person (or Admin): view orders containing their own products
router.get('/sales', authorize('sales', 'admin'), async (req, res, next) => {
  try {
    const { rows: sellerItems } = await db.query(
      `SELECT oi.*, o.user_id AS buyer_id, o.status, o.payment_status,
              o.razorpay_order_id, o.shipping_address, o.created_at,
              u.name AS buyer_name, u.email AS buyer_email
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN users u ON u.id = o.user_id
       WHERE oi.seller_id = $1
       ORDER BY o.created_at DESC, o.id DESC, oi.id ASC`,
      [req.user.id]
    );

    const ordersMap = new Map();
    for (const row of sellerItems) {
      const orderId = Number(row.order_id);
      if (!ordersMap.has(orderId)) {
        ordersMap.set(orderId, {
          id: orderId,
          buyer_name: row.buyer_name,
          buyer_email: row.buyer_email,
          status: row.status,
          payment_status: row.payment_status,
          razorpay_order_id: row.razorpay_order_id,
          shipping_address: row.shipping_address,
          created_at: row.created_at,
          seller_total: 0,
          items: [],
        });
      }

      const orderEntry = ordersMap.get(orderId);
      const unitPrice = Number(row.unit_price);
      const quantity = Number(row.quantity);
      const lineTotal = Number((unitPrice * quantity).toFixed(2));
      orderEntry.seller_total = Number((orderEntry.seller_total + lineTotal).toFixed(2));
      orderEntry.items.push({
        id: Number(row.id),
        product_id: row.product_id ? Number(row.product_id) : null,
        product_name: row.product_name,
        product_image: row.product_image,
        unit_price: unitPrice,
        quantity,
        line_total: lineTotal,
      });
    }

    return res.json({ orders: Array.from(ordersMap.values()) });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
