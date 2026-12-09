const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const env = require('./config/env');
const { notFoundHandler, errorHandler, AppError } = require('./middleware/errorHandler');
const { createRateLimit } = require('./middleware/rateLimit');
const db = require('./db');

const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const cartRoutes = require('./routes/cartRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const orderRoutes = require('./routes/orderRoutes');
const adminRoutes = require('./routes/adminRoutes');

function createApp() {
  const app = express();
  app.set('trust proxy', env.nodeEnv === 'production' ? 1 : false);

  const allowedOrigins = env.clientUrl
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.includes(origin) ||
          (env.nodeEnv !== 'production' && /^http:\/\/localhost:\d+$/.test(origin))
        ) {
          return callback(null, true);
        }
        return callback(new AppError('Origin is not allowed by CORS.', 403));
      },
      credentials: true,
    })
  );

  app.use(
    '/api/payments/webhook',
    express.raw({ type: 'application/json', limit: '1mb' })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(createRateLimit({ windowMs: 15 * 60 * 1000, max: 300 }));

  app.get('/api/health', async (_req, res, next) => {
    try {
      await db.queryOne('SELECT 1 AS ready');
      return res.json({ status: 'ok', timestamp: new Date().toISOString() });
    } catch (error) {
      return next(error);
    }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/products', productRoutes);
  app.use('/api/wishlist', wishlistRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
