const crypto = require('crypto');
const Razorpay = require('razorpay');
const env = require('../config/env');
const { AppError } = require('../middleware/errorHandler');

let client = null;

function isRazorpayConfigured() {
  const { keyId, keySecret } = env.razorpay;
  return Boolean(
    keyId &&
      keySecret &&
      !keyId.toLowerCase().includes('your_') &&
      !keySecret.toLowerCase().includes('your_')
  );
}

function getClient() {
  if (!isRazorpayConfigured()) {
    throw new AppError(
      'Razorpay test credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      503
    );
  }
  if (!client) {
    client = new Razorpay({
      key_id: env.razorpay.keyId,
      key_secret: env.razorpay.keySecret,
    });
  }
  return client;
}

async function createOrder({ amountPaise, currency = 'INR', receipt, notes }) {
  const razorpay = getClient();
  const order = await razorpay.orders.create({
    amount: amountPaise,
    currency,
    receipt,
    notes,
  });
  return order;
}

async function fetchOrder(orderId) {
  return getClient().orders.fetch(orderId);
}

async function fetchPayment(paymentId) {
  return getClient().payments.fetch(paymentId);
}

async function fetchOrderPayments(orderId) {
  return getClient().orders.fetchPayments(orderId);
}

function verifySignature({ orderId, paymentId, signature }) {
  if (!env.razorpay.keySecret) {
    throw new AppError('Razorpay key secret is not configured.', 503);
  }
  if (!orderId || !paymentId || !signature) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', env.razorpay.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

function verifyWebhookSignature({ rawBody, signature }) {
  const secret = env.razorpay.webhookSecret;
  if (!secret) {
    throw new AppError('Razorpay webhook secret is not configured.', 503);
  }
  if (!Buffer.isBuffer(rawBody) || typeof signature !== 'string') {
    return false;
  }

  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  let provided;
  try {
    provided = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return provided.length === expected.length && crypto.timingSafeEqual(expected, provided);
}

module.exports = {
  isRazorpayConfigured,
  createOrder,
  fetchOrder,
  fetchPayment,
  fetchOrderPayments,
  verifySignature,
  verifyWebhookSignature,
};
