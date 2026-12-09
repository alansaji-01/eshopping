const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const env = require('../config/env');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const razorpayService = require('../services/razorpayService');
const {
  InventoryConflictError,
  assertPaymentMatchesCheckout,
  finalizeCapturedPayment,
  finalizeCapturedPaymentInTransaction,
} = require('../services/paymentProcessing');
const { createRateLimit } = require('../middleware/rateLimit');

const router = express.Router();

function normalizeShippingAddress(value) {
  const address = typeof value === 'string'
    ? value.trim()
    : value && typeof value === 'object'
      ? [
          value.fullName,
          value.street,
          value.city,
          value.state,
          value.postalCode,
          value.phone,
        ]
          .filter((part) => typeof part === 'string' && part.trim())
          .map((part) => part.trim())
          .join(', ')
      : '';

  if (address.length < 5 || address.length > 1000) {
    throw new AppError('Shipping address must be between 5 and 1000 characters.', 400);
  }
  return address;
}

function toCheckoutResponse(checkout) {
  if (!checkout.razorpay_order_id) {
    throw new AppError('Checkout is still being created. Retry shortly.', 409);
  }
  return {
    checkoutId: checkout.id,
    razorpayOrderId: checkout.razorpay_order_id,
    amount: Number(checkout.amount_paise),
    currency: checkout.currency,
    keyId: env.razorpay.keyId,
    status: checkout.status,
  };
}

async function findOwnedCheckout(userId, orderId) {
  const checkout = await db.queryOne(
    'SELECT * FROM payment_checkouts WHERE razorpay_order_id = $1 AND user_id = $2',
    [orderId, userId]
  );
  if (!checkout) {
    throw new AppError('Checkout not found.', 404);
  }
  return checkout;
}

async function verifyProviderPayment(checkout, paymentId) {
  const order = await razorpayService.fetchOrder(checkout.razorpay_order_id);
  const payment = await razorpayService.fetchPayment(paymentId);
  if (String(payment.id) !== String(paymentId)) {
    throw new AppError('Razorpay returned a different payment than requested.', 400);
  }
  const captured = assertPaymentMatchesCheckout(checkout, order, payment);
  return { order, payment, captured };
}

async function handleWebhookTransaction(payload, eventId, eventType, reduceStock) {
  return db.transaction(async (tx) => {
    const recorded = await tx.queryOne(
      `INSERT INTO payment_webhook_events (event_id, event_type)
       VALUES ($1, $2)
       ON CONFLICT (event_id) DO NOTHING
       RETURNING event_id`,
      [eventId, eventType]
    );
    if (!recorded) {
      return { duplicate: true };
    }

    const payment = payload?.payment?.entity;
    if (eventType === 'payment.captured') {
      if (!payment || payment.status !== 'captured' || !payment.order_id) {
        throw new AppError('Razorpay captured-payment event is malformed.', 400);
      }
      const checkout = await tx.queryOne(
        'SELECT * FROM payment_checkouts WHERE razorpay_order_id = $1',
        [payment.order_id]
      );
      if (!checkout) {
        throw new AppError('Checkout for this Razorpay payment was not found.', 404);
      }

      const providerOrder = {
        id: checkout.razorpay_order_id,
        amount: checkout.amount_paise,
        currency: checkout.currency,
      };
      assertPaymentMatchesCheckout(checkout, providerOrder, payment);
      await finalizeCapturedPaymentInTransaction(
        tx,
        checkout.id,
        payment,
        null,
        reduceStock
      );
    } else if (eventType === 'payment.failed' && payment?.order_id) {
      await tx.query(
        `UPDATE payment_checkouts
         SET status = 'failed', updated_at = CURRENT_TIMESTAMP
         WHERE razorpay_order_id = $1 AND status IN ('pending', 'failed')`,
        [payment.order_id]
      );
    }

    return { duplicate: false };
  });
}

router.post('/webhook', async (req, res, next) => {
  try {
    const signature = req.get('x-razorpay-signature');
    const eventId = req.get('x-razorpay-event-id');
    if (!signature || !eventId || eventId.length > 200 || !Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: 'Invalid Razorpay webhook request.' });
    }
    if (!razorpayService.verifyWebhookSignature({ rawBody: req.body, signature })) {
      return res.status(400).json({ error: 'Razorpay webhook signature verification failed.' });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid webhook JSON body.' });
    }
    if (typeof event.event !== 'string' || event.event.length > 100) {
      return res.status(400).json({ error: 'Invalid Razorpay webhook event.' });
    }

    let result;
    try {
      result = await handleWebhookTransaction(event.payload, eventId, event.event, true);
    } catch (error) {
      if (!(error instanceof InventoryConflictError)) throw error;
      result = await handleWebhookTransaction(event.payload, eventId, event.event, false);
    }

    return res.json({ received: true, duplicate: result.duplicate });
  } catch (error) {
    return next(error);
  }
});

router.use(authenticate);
router.use(createRateLimit({ windowMs: 15 * 60 * 1000, max: 30 }));

router.get('/config', (_req, res) => {
  return res.json({
    keyId: razorpayService.isRazorpayConfigured() ? env.razorpay.keyId : '',
    configured: razorpayService.isRazorpayConfigured(),
  });
});

router.post('/create-order', async (req, res, next) => {
  let checkoutId;
  try {
    const idempotencyKey = req.get('Idempotency-Key');
    if (
      typeof idempotencyKey !== 'string' ||
      idempotencyKey.length < 8 ||
      idempotencyKey.length > 120 ||
      !/^[a-zA-Z0-9._:-]+$/.test(idempotencyKey)
    ) {
      return res.status(400).json({ error: 'A valid Idempotency-Key header is required.' });
    }
    const shippingAddress = normalizeShippingAddress(req.body?.shippingAddress);

    const checkoutResult = await db.transaction(async (tx) => {
      const previous = await tx.queryOne(
        'SELECT * FROM payment_checkouts WHERE user_id = $1 AND idempotency_key = $2',
        [req.user.id, idempotencyKey]
      );
      if (previous) {
        return { checkout: previous, created: false };
      }

      const { rows: cartRows } = await tx.query(
        `SELECT c.id AS cart_item_id, c.product_id, c.quantity,
                p.name, p.price, p.stock, p.image_url, p.seller_id
         FROM cart_items c
         JOIN products p ON p.id = c.product_id
         WHERE c.user_id = $1
         ORDER BY c.id`,
        [req.user.id]
      );

      if (cartRows.length === 0) {
        throw new AppError('Your cart is empty.', 400);
      }

      const items = cartRows.map((item) => {
        const quantity = Number(item.quantity);
        const unitAmountPaise = Math.round(Number(item.price) * 100);
        if (
          !Number.isSafeInteger(quantity) ||
          quantity <= 0 ||
          !Number.isSafeInteger(unitAmountPaise) ||
          unitAmountPaise < 0
        ) {
          throw new AppError('Cart contains an invalid quantity or price.', 400);
        }
        if (quantity > Number(item.stock)) {
          throw new AppError(
            `Insufficient stock for "${item.name}". Available: ${item.stock}.`,
            409
          );
        }
        return {
          ...item,
          quantity,
          unitAmountPaise,
        };
      });

      const amountPaise = items.reduce(
        (total, item) => total + item.unitAmountPaise * item.quantity,
        0
      );
      if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
        throw new AppError('Order total must be between ₹1.00 and the supported maximum.', 400);
      }

      const id = crypto.randomUUID();
      const checkout = await tx.queryOne(
        `INSERT INTO payment_checkouts (
           id, user_id, idempotency_key, amount_paise, currency, shipping_address, status
         )
         VALUES ($1, $2, $3, $4, 'INR', $5, 'creating')
         ON CONFLICT (user_id, idempotency_key) DO NOTHING
         RETURNING *`,
        [id, req.user.id, idempotencyKey, amountPaise, shippingAddress]
      );

      if (!checkout) {
        const racedCheckout = await tx.queryOne(
          'SELECT * FROM payment_checkouts WHERE user_id = $1 AND idempotency_key = $2',
          [req.user.id, idempotencyKey]
        );
        return { checkout: racedCheckout, created: false };
      }

      for (const item of items) {
        await tx.query(
          `INSERT INTO payment_checkout_items (
             checkout_id, cart_item_id, product_id, seller_id,
             product_name, product_image, unit_amount_paise, quantity
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            Number(item.cart_item_id),
            Number(item.product_id),
            Number(item.seller_id),
            item.name,
            item.image_url,
            item.unitAmountPaise,
            item.quantity,
          ]
        );
      }

      return { checkout, created: true };
    });

    let checkout = checkoutResult.checkout;
    if (!checkout) {
      throw new AppError('Could not create checkout. Please retry.', 409);
    }
    checkoutId = checkout.id;

    if (!checkoutResult.created) {
      if (!checkout.razorpay_order_id) {
        throw new AppError('This checkout request is already being processed. Retry shortly.', 409);
      }
      return res.status(checkout.status === 'paid' ? 200 : 201).json(toCheckoutResponse(checkout));
    }

    const receipt = `am_${checkout.id.replace(/-/g, '').slice(0, 24)}`;
    let providerOrder;
    try {
      providerOrder = await razorpayService.createOrder({
        amountPaise: Number(checkout.amount_paise),
        currency: checkout.currency,
        receipt,
        notes: { checkout_id: checkout.id },
      });
    } catch (error) {
      await db.query(
        `UPDATE payment_checkouts SET status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [checkout.id]
      );
      throw error;
    }

    if (
      !providerOrder?.id ||
      Number(providerOrder.amount) !== Number(checkout.amount_paise) ||
      providerOrder.currency !== checkout.currency
    ) {
      await db.query(
        `UPDATE payment_checkouts SET status = 'failed', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [checkout.id]
      );
      throw new AppError('Razorpay returned an order that did not match the saved checkout.', 502);
    }

    checkout = await db.queryOne(
      `UPDATE payment_checkouts
       SET razorpay_order_id = $1, status = 'pending', updated_at = CURRENT_TIMESTAMP
       WHERE id = $2 AND status = 'creating'
       RETURNING *`,
      [providerOrder.id, checkout.id]
    );
    if (!checkout) {
      throw new AppError('Could not persist the Razorpay order. Contact support before retrying payment.', 503);
    }

    return res.status(201).json(toCheckoutResponse(checkout));
  } catch (error) {
    return next(error);
  }
});

router.post('/verify', async (req, res, next) => {
  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = req.body || {};
    if (
      typeof orderId !== 'string' ||
      typeof paymentId !== 'string' ||
      typeof signature !== 'string'
    ) {
      return res.status(400).json({
        error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
      });
    }

    const checkout = await findOwnedCheckout(req.user.id, orderId);
    if (!razorpayService.verifySignature({ orderId, paymentId, signature })) {
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    const { order, payment, captured } = await verifyProviderPayment(checkout, paymentId);
    if (!captured) {
      if (payment.status === 'failed') {
        await db.query(
          `UPDATE payment_checkouts
           SET status = 'failed', updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND status IN ('pending', 'failed')`,
          [checkout.id]
        );
        return res.status(402).json({ status: 'failed', error: 'Razorpay payment failed.' });
      }
      return res.status(202).json({ status: 'pending', checkoutId: checkout.id });
    }

    const result = await finalizeCapturedPayment(checkout.id, payment, signature);
    return res.status(result.alreadyProcessed ? 200 : 201).json({
      message: 'Razorpay confirmed the captured payment.',
      status: 'paid',
      inventoryReconciliationRequired:
        Boolean(Number(checkout.inventory_reconciliation_required)) ||
        result.order.status === 'pending',
      order: result.order,
    });
  } catch (error) {
    return next(error);
  }
});

router.get('/status/:orderId', async (req, res, next) => {
  try {
    const checkout = await findOwnedCheckout(req.user.id, req.params.orderId);
    const order = checkout.order_id
      ? await db.queryOne(
          'SELECT id, status, payment_status FROM orders WHERE id = $1',
          [checkout.order_id]
        )
      : null;
    return res.json({
      checkoutId: checkout.id,
      status: checkout.status,
      inventoryReconciliationRequired: Boolean(
        Number(checkout.inventory_reconciliation_required)
      ),
      order,
    });
  } catch (error) {
    return next(error);
  }
});

router.post(
  '/reconcile/:checkoutId',
  authorize('admin'),
  async (req, res, next) => {
    try {
      const checkoutId = req.params.checkoutId;
      if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) {
        return res.status(400).json({ error: 'Invalid checkout ID.' });
      }

      const checkout = await db.queryOne(
        'SELECT * FROM payment_checkouts WHERE id = $1',
        [checkoutId]
      );
      if (!checkout) {
        return res.status(404).json({ error: 'Checkout not found.' });
      }

      if (checkout.status === 'paid') {
        if (Boolean(Number(checkout.inventory_reconciliation_required))) {
          const order = await db.transaction(async (tx) => {
            const items = await tx.query(
              'SELECT * FROM payment_checkout_items WHERE checkout_id = $1 ORDER BY cart_item_id',
              [checkout.id]
            );
            for (const item of items.rows) {
              if (!item.product_id) {
                throw new AppError('A product was removed; inventory cannot be reconciled.', 409);
              }
              const stockUpdate = await tx.query(
                `UPDATE products
                 SET stock = stock - $1, updated_at = CURRENT_TIMESTAMP
                 WHERE id = $2 AND stock >= $1
                 RETURNING id`,
                [Number(item.quantity), Number(item.product_id)]
              );
              if (stockUpdate.rowCount !== 1) {
                throw new AppError('Insufficient stock to reconcile this paid checkout.', 409);
              }
            }
            await tx.query(
              `UPDATE payment_checkouts
               SET inventory_reconciliation_required = FALSE, updated_at = CURRENT_TIMESTAMP
               WHERE id = $1`,
              [checkout.id]
            );
            await tx.query(
              `UPDATE orders SET status = 'paid', updated_at = CURRENT_TIMESTAMP
               WHERE id = $1 AND status = 'pending'`,
              [checkout.order_id]
            );
            return tx.queryOne('SELECT * FROM orders WHERE id = $1', [checkout.order_id]);
          });
          return res.json({ status: 'paid', reconciled: true, order });
        }
        return res.json({ status: 'paid', reconciled: true });
      }

      if (!checkout.razorpay_order_id) {
        throw new AppError('Razorpay order has not been created for this checkout.', 409);
      }
      const providerOrder = await razorpayService.fetchOrder(checkout.razorpay_order_id);
      const providerPayments = await razorpayService.fetchOrderPayments(checkout.razorpay_order_id);
      const capturedPayment = (providerPayments.items || []).find(
        (payment) => payment.status === 'captured'
      );
      if (!capturedPayment) {
        return res.json({ status: checkout.status, reconciled: false });
      }

      const payment = await razorpayService.fetchPayment(capturedPayment.id);
      const isCaptured = assertPaymentMatchesCheckout(checkout, providerOrder, payment);
      if (!isCaptured) {
        return res.json({ status: checkout.status, reconciled: false });
      }
      const result = await finalizeCapturedPayment(checkout.id, payment, null);
      return res.json({
        status: 'paid',
        reconciled: true,
        inventoryReconciliationRequired: result.order.status === 'pending',
        order: result.order,
      });
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
