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

module.exports = { uploadImage };
