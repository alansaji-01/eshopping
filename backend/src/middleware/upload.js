const multer = require('multer');
const { AppError } = require('../middleware/errorHandler');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

// Store uploaded file only in memory so raw files are never persisted on the server filesystem.
const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError('Only JPEG, PNG, WebP, GIF, and AVIF images are allowed.', 400));
    }
    return cb(null, true);
  },
});

function isSupportedImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (
    buffer.length >= 8 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) return true;
  if (
    buffer.length >= 8 &&
    buffer.toString('hex', 0, 8) === '89504e470d0a1a0a'
  ) return true;
  if (buffer.toString('ascii', 0, 4) === 'GIF8') return true;
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) return true;
  const brand = buffer.toString('ascii', 4, 12);
  if (brand.includes('avif') || brand.includes('avis')) return true;
  return false;
}

module.exports = { uploadImage, isSupportedImageBuffer };
