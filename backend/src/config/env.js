const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
  databaseSslCa: process.env.DATABASE_SSL_CA || '',
  sqlitePath: process.env.SQLITE_PATH || path.resolve(__dirname, '../../data/ecommerce.db'),
  jwtSecret: process.env.JWT_SECRET || 'dev_insecure_jwt_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
};

if (env.nodeEnv === 'production') {
  if (!env.databaseUrl || !env.databaseUrl.startsWith('postgres')) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string in production.');
  }
  if (
    !env.jwtSecret ||
    env.jwtSecret === 'dev_insecure_jwt_secret_change_me' ||
    env.jwtSecret.toLowerCase().startsWith('your_') ||
    env.jwtSecret.length < 32
  ) {
    throw new Error('JWT_SECRET must be set to a secure value of at least 32 characters in production.');
  }

  const allowedOrigins = env.clientUrl.split(',').map((origin) => origin.trim()).filter(Boolean);
  if (
    allowedOrigins.length === 0 ||
    allowedOrigins.some((origin) => {
      try {
        const parsed = new URL(origin);
        return parsed.protocol !== 'https:' || parsed.origin !== origin;
      } catch {
        return true;
      }
    })
  ) {
    throw new Error('CLIENT_URL must contain one or more exact HTTPS origins in production.');
  }

  for (const [key, value] of Object.entries({
    CLOUDINARY_CLOUD_NAME: env.cloudinary.cloudName,
    CLOUDINARY_API_KEY: env.cloudinary.apiKey,
    CLOUDINARY_API_SECRET: env.cloudinary.apiSecret,
    RAZORPAY_KEY_ID: env.razorpay.keyId,
    RAZORPAY_KEY_SECRET: env.razorpay.keySecret,
    RAZORPAY_WEBHOOK_SECRET: env.razorpay.webhookSecret,
  })) {
    if (!value || value.toLowerCase().startsWith('your_')) {
      throw new Error(`${key} must be configured with a real value in production.`);
    }
  }

  if (!env.razorpay.keyId.startsWith('rzp_test_')) {
    throw new Error('Production deployment must use a Razorpay Test Mode key (rzp_test_*).');
  }
}

module.exports = env;
