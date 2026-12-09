const { v2: cloudinary } = require('cloudinary');
const env = require('../config/env');
const { AppError } = require('../middleware/errorHandler');

let configured = false;

function isCloudinaryConfigured() {
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return Boolean(
    cloudName &&
      apiKey &&
      apiSecret &&
      !cloudName.startsWith('your_') &&
      !apiKey.startsWith('your_') &&
      !apiSecret.startsWith('your_')
  );
}

function ensureConfigured() {
  if (!isCloudinaryConfigured()) {
    throw new AppError(
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in environment variables.',
      503
    );
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.cloudinary.cloudName,
      api_key: env.cloudinary.apiKey,
      api_secret: env.cloudinary.apiSecret,
    });
    configured = true;
  }
}

function uploadBufferToCloudinary(buffer, folder = 'ecommerce-products') {
  ensureConfigured();

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        transformation: [{ width: 1200, height: 1200, crop: 'limit', quality: 'auto' }],
      },
      (error, result) => {
        if (error) {
          return reject(new AppError(`Cloudinary upload failed: ${error.message}`, 502));
        }
        if (!result?.secure_url || !result.public_id) {
          return reject(new AppError('Cloudinary returned an incomplete upload result.', 502));
        }
        return resolve({
          url: result.secure_url,
          publicId: result.public_id,
        });
      }
    );

    uploadStream.end(buffer);
  });
}

async function deleteFromCloudinary(publicId) {
  if (!publicId || !isCloudinaryConfigured()) {
    return;
  }
  ensureConfigured();
  try {
    const result = await cloudinary.uploader.destroy(publicId);
    if (!['ok', 'not found'].includes(result?.result)) {
      console.error('[Cloudinary] Asset deletion was not confirmed.');
    }
  } catch (error) {
    console.error('[Cloudinary] Failed to delete asset:', error.message);
  }
}

module.exports = {
  isCloudinaryConfigured,
  uploadBufferToCloudinary,
  deleteFromCloudinary,
};
