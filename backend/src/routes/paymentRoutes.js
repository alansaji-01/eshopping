const express = require('express');
const db = require('../db');
const env = require('../config/env');
const { authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const razorpayService = require('../services/razorpayService');
const { createRateLimit } = require('../middleware/rateLimit');

const router = express.Router();

router.use(authenticate);
router.use(createRateLimit({ windowMs: 15 * 60 * 1000, max: 30 }));

router.get('/config', (_req, res) => {
  return res.json({
    keyId: razorpayService.isRazorpayConfigured() ? env.razorpay.keyId : '',
    configured: razorpayService.isRazorpayConfigured(),
  });
});

router.post('/create-order', async (req, res, next) => {
  try {
    const { rows: cartRows } = await db.query(
      `SELECT c.product_id, c.quantity, p.name, p.price, p.stock
       FROM cart_items c
       JOIN products p ON p.id = c.product_id
       WHERE c.user_id = $1`,
      [req.user.id]
    );

    if (cartRows.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    let subtotal = 0;
    for (const item of cartRows) {
      if (Number(item.quantity) > Number(item.stock)) {
        return res.status(400).json({
          error: `Insufficient stock for "${item.name}". Available: ${item.stock}.`,
        });
      }
      subtotal += Number(item.price) * Number(item.quantity);
    }

    subtotal = Number(subtotal.toFixed(2));
    const amountPaise = Math.round(subtotal * 100);
    if (amountPaise < 100) {
      return res.status(400).json({ error: 'Order total must be at least ₹1.00.' });
    }

    const receipt = `rcpt_${req.user.id}_${Date.now()}`;
    const rzpOrder = await razorpayService.createOrder({
      amountPaise,
      currency: 'INR',
      receipt,
    });

    return res.status(201).json({
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId: env.razorpay.keyId,
      subtotal,
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/verify', async (req, res, next) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      shippingAddress,
    } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      });
    }

    const addressText =
      typeof shippingAddress === 'string'
        ? shippingAddress.trim()
        : shippingAddress && typeof shippingAddress === 'object'
        ? [
            shippingAddress.fullName,
            shippingAddress.street,
            shippingAddress.city,
            shippingAddress.state,
            shippingAddress.postalCode,
            shippingAddress.phone,
          ]
            .filter(Boolean)
            .join(', ')
        : '';

    if (!addressText || addressText.length < 5) {
      return res.status(400).json({ error: 'Valid shipping address is required.' });
    }

    const isValidSignature = razorpayService.verifySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isValidSignature) {
      return res.status(400).json({
        error: 'Payment signature verification failed. Order rejected.',
      });
    }

    const existingOrder = await db.queryOne(
      'SELECT id, user_id, total_amount, status, payment_status, razorpay_order_id, razorpay_payment_id, shipping_address, created_at FROM orders WHERE razorpay_order_id = $1',
      [razorpay_order_id]
    );
    if (existingOrder) {
      return res.status(409).json({ error: 'Order already processed for this Razorpay order.' });
    }

    const createdOrder = await db.transaction(async (tx) => {
      const { rows: cartRows } = await tx.query(
        `SELECT c.product_id, c.quantity, p.name, p.price, p.stock, p.image_url, p.seller_id
         FROM cart_items c
         JOIN products p ON p.id = c.product_id
         WHERE c.user_id = $1`,
        [req.user.id]
      );

      if (cartRows.length === 0) {
        throw new AppError('Cart is empty. Cannot finalize order.', 400);
      }

      let totalAmount = 0;
      for (const item of cartRows) {
        if (Number(item.quantity) > Number(item.stock)) {
          throw new AppError(
            `Insufficient stock for "${item.name}". Available: ${item.stock}.`,
            400
          );
        }
        totalAmount += Number(item.price) * Number(item.quantity);
      }
      totalAmount = Number(totalAmount.toFixed(2));

      const order = await tx.queryOne(
        `INSERT INTO orders (
           user_id, total_amount, status, payment_status,
           razorpay_order_id, razorpay_payment_id, razorpay_signature, shipping_address
         )
         VALUES ($1, $2, 'paid', 'verified', $3, $4, $5, $6)
         RETURNING *`,
        [
          req.user.id,
          totalAmount,
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature,
          addressText,
        ]
      );

      const orderItems = [];
      for (const item of cartRows) {
        const stockUpdate = await tx.query(
          'UPDATE products SET stock = stock - $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 AND stock >= $1',
          [Number(item.quantity), Number(item.product_id)]
        );
        if (stockUpdate.rowCount === 0) {
          throw new AppError(`Insufficient stock for "${item.name}".`, 400);
        }

        const insertedItem = await tx.queryOne(
          `INSERT INTO order_items (
             order_id, product_id, seller_id, product_name, product_image, unit_price, quantity
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING *`,
          [
            order.id,
            item.product_id,
            item.seller_id,
            item.name,
            item.image_url,
            Number(item.price),
            Number(item.quantity),
          ]
        );
        orderItems.push({
          id: Number(insertedItem.id),
          product_id: Number(insertedItem.product_id),
          seller_id: Number(insertedItem.seller_id),
          product_name: insertedItem.product_name,
          product_image: insertedItem.product_image,
          unit_price: Number(insertedItem.unit_price),
          quantity: Number(insertedItem.quantity),
        });
      }

      await tx.query('DELETE FROM cart_items WHERE user_id = $1', [req.user.id]);

      return {
        id: Number(order.id),
        user_id: Number(order.user_id),
        total_amount: Number(order.total_amount),
        status: order.status,
        payment_status: order.payment_status,
        razorpay_order_id: order.razorpay_order_id,
        razorpay_payment_id: order.razorpay_payment_id,
        shipping_address: order.shipping_address,
        created_at: order.created_at,
        items: orderItems,
      };
    });

    return res.status(201).json({
      message: 'Payment verified and order placed successfully.',
      order: createdOrder,
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
