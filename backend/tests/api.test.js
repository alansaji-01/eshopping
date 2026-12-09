const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.SQLITE_PATH = ':memory:';
process.env.DATABASE_URL = '';
process.env.JWT_SECRET = 'test_jwt_secret_key';
process.env.RAZORPAY_KEY_ID = 'rzp_test_mock_key';
process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_123';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_123';

const db = require('../src/db');
const { seedDatabase } = require('../src/db/seed');
const cloudinaryService = require('../src/services/cloudinaryService');
const razorpayService = require('../src/services/razorpayService');
const { createApp } = require('../src/app');

// Stub external Cloudinary & Razorpay network calls for deterministic offline integration tests
let cloudinaryCallCount = 0;
cloudinaryService.uploadBufferToCloudinary = async (buffer) => {
  cloudinaryCallCount += 1;
  assert.ok(Buffer.isBuffer(buffer) && buffer.length > 0, 'Expected in-memory image buffer');
  return {
    url: `https://res.cloudinary.com/demo/image/upload/v1/ecommerce-products/test-${cloudinaryCallCount}.png`,
    publicId: `ecommerce-products/test-${cloudinaryCallCount}`,
  };
};
cloudinaryService.deleteFromCloudinary = async () => {};

let rzpOrderCounter = 0;
const providerOrders = new Map();
const providerPayments = new Map();
const validPngBuffer = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
razorpayService.createOrder = async ({ amountPaise, currency = 'INR', receipt }) => {
  rzpOrderCounter += 1;
  const order = {
    id: `order_test_${rzpOrderCounter}`,
    amount: amountPaise,
    currency,
    receipt,
  };
  providerOrders.set(order.id, order);
  return order;
};
razorpayService.fetchOrder = async (orderId) => providerOrders.get(orderId);
razorpayService.fetchPayment = async (paymentId) => providerPayments.get(paymentId);
razorpayService.fetchOrderPayments = async (orderId) => ({
  items: Array.from(providerPayments.values()).filter((payment) => payment.order_id === orderId),
});

let app;

async function loginAs(email, password) {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  return res.body;
}

test.before(async () => {
  await db.resetDbForTests();
  await seedDatabase({ force: true });
  app = createApp();
});

test.after(async () => {
  await db.closeDb();
});

test('Auth: register hashes password, prevents privilege escalation, and login works', async () => {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Test Buyer',
    email: 'buyer.new@example.com',
    password: 'Password123',
    role: 'admin', // Attempted escalation must be ignored
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.user.role, 'user');
  assert.ok(res.body.token);

  const dbRow = await db.queryOne('SELECT password_hash, role FROM users WHERE email = $1', [
    'buyer.new@example.com',
  ]);
  assert.equal(dbRow.role, 'user');
  assert.notEqual(dbRow.password_hash, 'Password123');
  assert.ok(dbRow.password_hash.startsWith('$2'));

  const updatedProfile = await request(app)
    .patch('/api/auth/me')
    .set('Authorization', `Bearer ${res.body.token}`)
    .send({
      name: 'Updated Buyer',
      email: 'BUYER.NEW@example.com',
      role: 'admin',
    });
  assert.equal(updatedProfile.status, 200);
  assert.equal(updatedProfile.body.user.name, 'Updated Buyer');
  assert.equal(updatedProfile.body.user.email, 'buyer.new@example.com');
  assert.equal(updatedProfile.body.user.role, 'user');

  const duplicateEmail = await request(app)
    .patch('/api/auth/me')
    .set('Authorization', `Bearer ${res.body.token}`)
    .send({ name: 'Updated Buyer', email: 'admin@example.com' });
  assert.equal(duplicateEmail.status, 409);

  const badLogin = await request(app).post('/api/auth/login').send({
    email: 'buyer.new@example.com',
    password: 'WrongPassword',
  });
  assert.equal(badLogin.status, 401);
});

test('RBAC: backend blocks unauthorized roles and enforces sales ownership', async () => {
  const userSession = await loginAs('user@example.com', 'User@123');
  const sales1Session = await loginAs('sales@example.com', 'Sales@123');
  const sales2Session = await loginAs('sales2@example.com', 'Sales@123');
  const adminSession = await loginAs('admin@example.com', 'Admin@123');

  // Unauthenticated access blocked
  const unauthRes = await request(app).get('/api/admin/users');
  assert.equal(unauthRes.status, 401);

  // User cannot access admin routes or create products
  const userAdminRes = await request(app)
    .get('/api/admin/stats')
    .set('Authorization', `Bearer ${userSession.token}`);
  assert.equal(userAdminRes.status, 403);

  const userCreateRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${userSession.token}`)
    .field('name', 'Forbidden Item')
    .field('description', 'Should not be created by regular user')
    .field('price', '100')
    .field('stock', '5')
    .field('category', 'Electronics')
    .attach('image', validPngBuffer, {
      filename: 'test.png',
      contentType: 'image/png',
    });
  assert.equal(userCreateRes.status, 403);

  // Sales1 creates a product with multipart image streamed to Cloudinary
  const invalidImageRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${sales1Session.token}`)
    .field('name', 'Invalid Image Item')
    .field('description', 'This upload must be rejected')
    .field('price', '100')
    .field('stock', '5')
    .field('category', 'Electronics')
    .attach('image', Buffer.from('not-an-image'), {
      filename: 'fake.png',
      contentType: 'image/png',
    });
  assert.equal(invalidImageRes.status, 400);

  const createRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${sales1Session.token}`)
    .field('name', 'Sales1 Custom Gadget')
    .field('description', 'Uploaded directly via memory stream to Cloudinary')
    .field('price', '1500')
    .field('stock', '10')
    .field('category', 'Electronics')
    .attach('image', validPngBuffer, {
      filename: 'gadget.png',
      contentType: 'image/png',
    });

  assert.equal(createRes.status, 201);
  const createdProduct = createRes.body.product;
  assert.ok(createdProduct.image_url.startsWith('https://res.cloudinary.com/'));

  // Sales2 cannot edit or delete Sales1's product
  const sales2EditRes = await request(app)
    .put(`/api/products/${createdProduct.id}`)
    .set('Authorization', `Bearer ${sales2Session.token}`)
    .send({ price: 999 });
  assert.equal(sales2EditRes.status, 403);

  const sales2DelRes = await request(app)
    .delete(`/api/products/${createdProduct.id}`)
    .set('Authorization', `Bearer ${sales2Session.token}`);
  assert.equal(sales2DelRes.status, 403);

  // Sales1 CAN edit their own product
  const sales1EditRes = await request(app)
    .put(`/api/products/${createdProduct.id}`)
    .set('Authorization', `Bearer ${sales1Session.token}`)
    .send({ price: 1400 });
  assert.equal(sales1EditRes.status, 200);
  assert.equal(sales1EditRes.body.product.price, 1400);

  // Admin CAN edit and delete any product
  const adminEditRes = await request(app)
    .put(`/api/products/${createdProduct.id}`)
    .set('Authorization', `Bearer ${adminSession.token}`)
    .send({ stock: 12 });
  assert.equal(adminEditRes.status, 200);
  assert.equal(adminEditRes.body.product.stock, 12);
});

test('Public Product Search & Filters: keyword, category, price range, sorting', async () => {
  const res = await request(app).get('/api/products').query({
    search: 'Headphones',
    category: 'Electronics',
    minPrice: 4000,
    maxPrice: 6000,
    sort: 'price_asc',
  });
  assert.equal(res.status, 200);
  assert.ok(res.body.products.length >= 1);
  assert.ok(res.body.products.every((p) => p.category === 'Electronics' && p.price >= 4000 && p.price <= 6000));
});

test('Wishlist, Cart, Razorpay Signature Verification, Order History & Role Dashboards', async () => {
  const userSession = await loginAs('user@example.com', 'User@123');
  const sales1Session = await loginAs('sales@example.com', 'Sales@123');
  const adminSession = await loginAs('admin@example.com', 'Admin@123');

  const catalogRes = await request(app).get('/api/products');
  const sales1Product = catalogRes.body.products.find(
    (p) => p.name === 'Studio ANC Wireless Headphones'
  );
  assert.ok(sales1Product);

  // Wishlist add/remove
  const wishAdd = await request(app)
    .post('/api/wishlist')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({ productId: sales1Product.id });
  assert.equal(wishAdd.status, 201);
  assert.equal(wishAdd.body.items.length, 1);

  const wishDel = await request(app)
    .delete(`/api/wishlist/${sales1Product.id}`)
    .set('Authorization', `Bearer ${userSession.token}`);
  assert.equal(wishDel.status, 200);

  // Cart add & quantity update
  const cartAdd = await request(app)
    .post('/api/cart')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({ productId: sales1Product.id, quantity: 2 });
  assert.equal(cartAdd.status, 201);
  assert.equal(cartAdd.body.itemCount, 2);

  // Create Razorpay order
  const rzpCreate = await request(app)
    .post('/api/payments/create-order')
    .set('Authorization', `Bearer ${userSession.token}`)
    .set('Idempotency-Key', 'checkout-user-1')
    .send({ shippingAddress: '123 Test Street, Bengaluru' });
  assert.equal(rzpCreate.status, 201);
  const { razorpayOrderId, amount, checkoutId } = rzpCreate.body;
  assert.ok(checkoutId);
  assert.equal(amount, Math.round(sales1Product.price * 2 * 100));
  const savedCheckout = await db.queryOne(
    'SELECT * FROM payment_checkouts WHERE id = $1',
    [checkoutId]
  );
  assert.equal(Number(savedCheckout.user_id), Number(userSession.user.id));
  assert.equal(Number(savedCheckout.amount_paise), amount);
  assert.equal(savedCheckout.status, 'pending');

  const retriedCreate = await request(app)
    .post('/api/payments/create-order')
    .set('Authorization', `Bearer ${userSession.token}`)
    .set('Idempotency-Key', 'checkout-user-1')
    .send({ shippingAddress: '123 Test Street, Bengaluru' });
  assert.equal(retriedCreate.status, 201);
  assert.equal(retriedCreate.body.razorpayOrderId, razorpayOrderId);
  const checkoutCount = await db.queryOne(
    'SELECT COUNT(*) AS count FROM payment_checkouts WHERE user_id = $1',
    [userSession.user.id]
  );
  assert.equal(Number(checkoutCount.count), 1);

  // Tampered signature MUST fail and NOT create an order or clear cart
  const badVerify = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: 'pay_test_fake_1',
      razorpay_signature: 'invalid_tampered_signature',
    });
  assert.equal(badVerify.status, 400);

  // Valid HMAC-SHA256 signature creates order, decrements stock, clears cart
  const paymentId = 'pay_test_valid_1';
  providerPayments.set(paymentId, {
    id: paymentId,
    order_id: razorpayOrderId,
    amount: amount + 1,
    currency: 'INR',
    status: 'captured',
  });
  const validSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${razorpayOrderId}|${paymentId}`)
    .digest('hex');

  providerPayments.set(paymentId, {
    ...providerPayments.get(paymentId),
    amount,
    status: 'authorized',
  });
  const authorizedPayment = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSignature,
    });
  assert.equal(authorizedPayment.status, 202);
  assert.equal(authorizedPayment.body.status, 'pending');

  providerPayments.set(paymentId, {
    ...providerPayments.get(paymentId),
    amount: amount + 1,
    status: 'captured',
  });
  const tamperedAmount = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSignature,
    });
  assert.equal(tamperedAmount.status, 400);
  providerPayments.set(paymentId, { ...providerPayments.get(paymentId), amount });

  const goodVerify = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSignature,
    });
  assert.equal(goodVerify.status, 201);
  assert.equal(goodVerify.body.order.payment_status, 'verified');
  assert.equal(goodVerify.body.order.status, 'paid');

  const duplicateVerify = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSignature,
    });
  assert.equal(duplicateVerify.status, 200);
  assert.equal(duplicateVerify.body.order.id, goodVerify.body.order.id);

  const stolenCheckout = await request(app)
    .post('/api/payments/verify')
    .set('Authorization', `Bearer ${sales1Session.token}`)
    .send({
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: validSignature,
    });
  assert.equal(stolenCheckout.status, 404);

  // Cart is now empty
  const cartAfter = await request(app)
    .get('/api/cart')
    .set('Authorization', `Bearer ${userSession.token}`);
  assert.equal(cartAfter.body.itemCount, 0);

  // User order history includes the order
  const myOrders = await request(app)
    .get('/api/orders/my')
    .set('Authorization', `Bearer ${userSession.token}`);
  assert.equal(myOrders.status, 200);
  assert.equal(myOrders.body.orders.length, 1);

  // Sales1 sees the order containing their product
  const salesOrders = await request(app)
    .get('/api/orders/sales')
    .set('Authorization', `Bearer ${sales1Session.token}`);
  assert.equal(salesOrders.status, 200);
  assert.equal(salesOrders.body.orders.length, 1);

  // Admin stats & order status update
  const statsRes = await request(app)
    .get('/api/admin/stats')
    .set('Authorization', `Bearer ${adminSession.token}`);
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.body.stats.totalOrders, 1);
  assert.ok(statsRes.body.stats.totalSales > 0);

  const processingUpdate = await request(app)
    .patch(`/api/admin/orders/${goodVerify.body.order.id}/status`)
    .set('Authorization', `Bearer ${adminSession.token}`)
    .send({ status: 'processing' });
  assert.equal(processingUpdate.status, 200);

  const statusUpdate = await request(app)
    .patch(`/api/admin/orders/${goodVerify.body.order.id}/status`)
    .set('Authorization', `Bearer ${adminSession.token}`)
    .send({ status: 'shipped' });
  assert.equal(statusUpdate.status, 200);
  assert.equal(statusUpdate.body.order.status, 'shipped');

  await request(app)
    .post('/api/cart')
    .set('Authorization', `Bearer ${userSession.token}`)
    .send({ productId: sales1Product.id, quantity: 1 })
    .expect(201);
  const webhookCheckout = await request(app)
    .post('/api/payments/create-order')
    .set('Authorization', `Bearer ${userSession.token}`)
    .set('Idempotency-Key', 'checkout-user-webhook')
    .send({ shippingAddress: '123 Test Street, Bengaluru' })
    .expect(201);
  const webhookOrderId = webhookCheckout.body.razorpayOrderId;
  const webhookPaymentId = 'pay_test_webhook_1';
  providerPayments.set(webhookPaymentId, {
    id: webhookPaymentId,
    order_id: webhookOrderId,
    amount: webhookCheckout.body.amount,
    currency: 'INR',
    status: 'captured',
  });
  const webhookBody = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: providerPayments.get(webhookPaymentId) } },
  });
  const webhookSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(webhookBody)
    .digest('hex');
  await db.query('UPDATE products SET stock = 0 WHERE id = $1', [sales1Product.id]);
  const invalidWebhook = await request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-event-id', 'evt_test_invalid_signature')
    .set('x-razorpay-signature', 'invalid')
    .send(webhookBody);
  assert.equal(invalidWebhook.status, 400);

  const webhookFirst = await request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-event-id', 'evt_test_capture_1')
    .set('x-razorpay-signature', webhookSignature)
    .send(webhookBody);
  assert.equal(webhookFirst.status, 200);
  assert.equal(webhookFirst.body.duplicate, false);
  const inventoryConflictOrder = await db.queryOne(
    `SELECT o.id, o.status, c.inventory_reconciliation_required
     FROM payment_checkouts c JOIN orders o ON o.id = c.order_id WHERE c.id = $1`,
    [webhookCheckout.body.checkoutId]
  );
  assert.equal(inventoryConflictOrder.status, 'pending');
  assert.equal(Number(inventoryConflictOrder.inventory_reconciliation_required), 1);

  const failedReconcile = await request(app)
    .post(`/api/payments/reconcile/${webhookCheckout.body.checkoutId}`)
    .set('Authorization', `Bearer ${adminSession.token}`);
  assert.equal(failedReconcile.status, 409);

  await db.query('UPDATE products SET stock = 2 WHERE id = $1', [sales1Product.id]);
  const reconciled = await request(app)
    .post(`/api/payments/reconcile/${webhookCheckout.body.checkoutId}`)
    .set('Authorization', `Bearer ${adminSession.token}`);
  assert.equal(reconciled.status, 200);
  assert.equal(reconciled.body.order.status, 'paid');

  const webhookDuplicate = await request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('x-razorpay-event-id', 'evt_test_capture_1')
    .set('x-razorpay-signature', webhookSignature)
    .send(webhookBody);
  assert.equal(webhookDuplicate.status, 200);
  assert.equal(webhookDuplicate.body.duplicate, true);

  const userOrdersAfterWebhook = await request(app)
    .get('/api/orders/my')
    .set('Authorization', `Bearer ${userSession.token}`);
  assert.equal(userOrdersAfterWebhook.body.orders.length, 2);
});
