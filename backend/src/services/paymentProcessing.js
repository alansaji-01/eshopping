const db = require('../db');
const { AppError } = require('../middleware/errorHandler');

class InventoryConflictError extends Error {
  constructor() {
    super('Inventory changed while payment was being confirmed.');
    this.name = 'InventoryConflictError';
  }
}

function assertPaymentMatchesCheckout(checkout, order, payment) {
  const expectedAmount = Number(checkout.amount_paise);
  if (
    String(order?.id) !== String(checkout.razorpay_order_id) ||
    Number(order?.amount) !== expectedAmount ||
    order?.currency !== checkout.currency ||
    String(payment?.order_id) !== String(checkout.razorpay_order_id) ||
    Number(payment?.amount) !== expectedAmount ||
    payment?.currency !== checkout.currency
  ) {
    throw new AppError('Razorpay payment does not match the saved checkout amount or currency.', 400);
  }
  if (!payment.id || payment.status !== 'captured') {
    return false;
  }
  return true;
}

async function finalizeCapturedPaymentInTransaction(tx, checkoutId, payment, signature, reduceStock) {
  const checkout = await tx.queryOne(
    'SELECT * FROM payment_checkouts WHERE id = $1',
    [checkoutId]
  );
  if (!checkout) {
    throw new AppError('Checkout not found.', 404);
  }

  if (checkout.status === 'paid') {
    if (checkout.razorpay_payment_id !== payment.id || !checkout.order_id) {
      throw new AppError('Checkout has already been paid with a different payment.', 409);
    }
    return {
      alreadyProcessed: true,
      order: await tx.queryOne('SELECT * FROM orders WHERE id = $1', [checkout.order_id]),
    };
  }

  if (!['pending', 'failed'].includes(checkout.status)) {
    throw new AppError('Checkout is not ready to be completed.', 409);
  }

  const checkoutItems = await tx.query(
    'SELECT * FROM payment_checkout_items WHERE checkout_id = $1 ORDER BY cart_item_id',
    [checkoutId]
  );
  if (checkoutItems.rows.length === 0) {
    throw new AppError('Saved checkout has no items.', 409);
  }

  if (reduceStock) {
    for (const item of checkoutItems.rows) {
      if (!item.product_id) {
        throw new InventoryConflictError();
      }
      const updatedStock = await tx.query(
        `UPDATE products
         SET stock = stock - $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND stock >= $1
         RETURNING id`,
        [Number(item.quantity), Number(item.product_id)]
      );
      if (updatedStock.rowCount !== 1) {
        throw new InventoryConflictError();
      }
    }
  }

  const checkoutUpdate = await tx.query(
    `UPDATE payment_checkouts
     SET status = 'paid',
         razorpay_payment_id = $1,
         razorpay_signature = $2,
         inventory_reconciliation_required = CASE WHEN $3 = 1 THEN TRUE ELSE FALSE END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $4 AND status IN ('pending', 'failed')
       AND (razorpay_payment_id IS NULL OR razorpay_payment_id = $1)
     RETURNING id`,
    [payment.id, signature, reduceStock ? 0 : 1, checkoutId]
  );
  if (checkoutUpdate.rowCount !== 1) {
    throw new AppError('Checkout was concurrently processed.', 409);
  }

  const order = await tx.queryOne(
    `INSERT INTO orders (
       user_id, total_amount, status, payment_status,
       razorpay_order_id, razorpay_payment_id, razorpay_signature, shipping_address
     )
     VALUES ($1, $2, $3, 'verified', $4, $5, $6, $7)
     RETURNING *`,
    [
      Number(checkout.user_id),
      Number(checkout.amount_paise) / 100,
      reduceStock ? 'paid' : 'pending',
      checkout.razorpay_order_id,
      payment.id,
      signature,
      checkout.shipping_address,
    ]
  );

  for (const item of checkoutItems.rows) {
    await tx.query(
      `INSERT INTO order_items (
         order_id, product_id, seller_id, product_name, product_image, unit_price, quantity
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        Number(order.id),
        item.product_id,
        Number(item.seller_id),
        item.product_name,
        item.product_image,
        Number(item.unit_amount_paise) / 100,
        Number(item.quantity),
      ]
    );
    await tx.query(
      `DELETE FROM cart_items
       WHERE id = $1 AND user_id = $2 AND product_id = $3 AND quantity = $4`,
      [
        Number(item.cart_item_id),
        Number(checkout.user_id),
        item.product_id,
        Number(item.quantity),
      ]
    );
  }

  await tx.query(
    'UPDATE payment_checkouts SET order_id = $1 WHERE id = $2',
    [Number(order.id), checkoutId]
  );

  return {
    alreadyProcessed: false,
    order: {
      ...order,
      id: Number(order.id),
      user_id: Number(order.user_id),
      total_amount: Number(order.total_amount),
      items: checkoutItems.rows.map((item) => ({
        product_id: item.product_id ? Number(item.product_id) : null,
        seller_id: Number(item.seller_id),
        product_name: item.product_name,
        product_image: item.product_image,
        unit_price: Number(item.unit_amount_paise) / 100,
        quantity: Number(item.quantity),
      })),
    },
  };
}

async function finalizeCapturedPayment(checkoutId, payment, signature) {
  try {
    return await db.transaction((tx) =>
      finalizeCapturedPaymentInTransaction(tx, checkoutId, payment, signature, true)
    );
  } catch (error) {
    if (!(error instanceof InventoryConflictError)) throw error;

    return db.transaction((tx) =>
      finalizeCapturedPaymentInTransaction(tx, checkoutId, payment, signature, false)
    );
  }
}

module.exports = {
  InventoryConflictError,
  assertPaymentMatchesCheckout,
  finalizeCapturedPayment,
  finalizeCapturedPaymentInTransaction,
};
