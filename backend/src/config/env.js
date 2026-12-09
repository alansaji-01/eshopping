const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL || '',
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
  },
};

if (env.nodeEnv === 'production') {
  if (!env.databaseUrl || !env.databaseUrl.startsWith('postgres')) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string in production.');
  }
  if (
    !env.jwtSecret ||
    env.jwtSecret === 'dev_insecure_jwt_secret_change_me' ||
    env.jwtSecret.startsWith('your_') ||
    env.jwtSecret.length < 32
  ) {
    throw new Error('JWT_SECRET must be set to a secure value of at least 32 characters in production.');
  }
}

module.exports = env;
