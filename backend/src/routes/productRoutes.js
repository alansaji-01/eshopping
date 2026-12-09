const express = require('express');
const db = require('../db');
const { authenticate, authorize } = require('../middleware/auth');
const { uploadImage, isSupportedImageBuffer } = require('../middleware/upload');
const cloudinaryService = require('../services/cloudinaryService');

const router = express.Router();

function formatProduct(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    name: row.name,
    description: row.description,
    price: Number(row.price),
    stock: Number(row.stock),
    category: row.category,
    image_url: row.image_url,
    image_public_id: row.image_public_id || null,
    seller_id: Number(row.seller_id),
    seller_name: row.seller_name || undefined,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function validateProductFields({ name, description, price, stock, category }, isPartial = false) {
  const errors = [];

  if (!isPartial || name !== undefined) {
    if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 200) {
      errors.push('Product name must be between 2 and 200 characters.');
    }
  }
  if (!isPartial || description !== undefined) {
    if (
      !description ||
      typeof description !== 'string' ||
      description.trim().length < 5 ||
      description.trim().length > 5000
    ) {
      errors.push('Description must be between 5 and 5000 characters.');
    }
  }
  if (!isPartial || price !== undefined) {
    const numPrice = price === '' || price === null ? NaN : Number(price);
    if (!Number.isFinite(numPrice) || numPrice < 0 || numPrice > 99999999.99) {
      errors.push('Price must be between 0 and 99999999.99.');
    }
  }
  if (!isPartial || stock !== undefined) {
    const numStock = stock === '' || stock === null ? NaN : Number(stock);
    if (!Number.isInteger(numStock) || numStock < 0 || numStock > 2147483647) {
      errors.push('Stock must be a non-negative 32-bit integer.');
    }
  }
  if (!isPartial || category !== undefined) {
    if (!category || typeof category !== 'string' || category.trim().length < 2 || category.trim().length > 100) {
      errors.push('Category must be between 2 and 100 characters.');
    }
  }

  return errors;
}

// Public: list distinct categories
router.get('/categories', async (_req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT DISTINCT category FROM products ORDER BY category ASC'
    );
    return res.json({ categories: rows.map((r) => r.category) });
  } catch (error) {
    return next(error);
  }
});

// Protected: list products owned by current sales person or admin
router.get('/mine', authenticate, authorize('admin', 'sales'), async (req, res, next) => {
  try {
    const { rows } = await db.query(
      `SELECT p.*, u.name AS seller_name
       FROM products p
       JOIN users u ON u.id = p.seller_id
       WHERE p.seller_id = $1
       ORDER BY p.created_at DESC, p.id DESC`,
      [req.user.id]
    );
    return res.json({ products: rows.map(formatProduct) });
  } catch (error) {
    return next(error);
  }
});

// Public: list, search, and filter products
router.get('/', async (req, res, next) => {
  try {
    const {
      search = '',
      category = '',
      minPrice,
      maxPrice,
      sellerId,
      sort = 'newest',
      page = '1',
      limit = '24',
    } = req.query;

    if (typeof search !== 'string' || search.length > 100) {
      return res.status(400).json({ error: 'Search must be 100 characters or fewer.' });
    }
    if (typeof category !== 'string' || category.length > 100) {
      return res.status(400).json({ error: 'Category must be 100 characters or fewer.' });
    }

    const conditions = [];
    const params = [];

    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      const idx = params.length;
      conditions.push(`(LOWER(p.name) LIKE LOWER($${idx}) OR LOWER(p.description) LIKE LOWER($${idx}))`);
    }

    if (category && category !== 'All') {
      params.push(String(category).trim());
      conditions.push(`LOWER(p.category) = LOWER($${params.length})`);
    }

    if (minPrice !== undefined && minPrice !== '') {
      const parsedMin = Number(minPrice);
      if (!Number.isFinite(parsedMin) || parsedMin < 0) {
        return res.status(400).json({ error: 'minPrice must be a non-negative number.' });
      }
      params.push(parsedMin);
      conditions.push(`p.price >= $${params.length}`);
    }

    if (maxPrice !== undefined && maxPrice !== '') {
      const parsedMax = Number(maxPrice);
      if (!Number.isFinite(parsedMax) || parsedMax < 0) {
        return res.status(400).json({ error: 'maxPrice must be a non-negative number.' });
      }
      params.push(parsedMax);
      conditions.push(`p.price <= $${params.length}`);
    }
    if (minPrice !== undefined && minPrice !== '' && maxPrice !== undefined && maxPrice !== '') {
      if (Number(minPrice) > Number(maxPrice)) {
        return res.status(400).json({ error: 'minPrice cannot be greater than maxPrice.' });
      }
    }

    if (sellerId !== undefined && sellerId !== '') {
      const parsedSeller = Number(sellerId);
      if (!Number.isInteger(parsedSeller) || parsedSeller <= 0) {
        return res.status(400).json({ error: 'sellerId must be a positive integer.' });
      }
      params.push(parsedSeller);
      conditions.push(`p.seller_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const sortMap = {
      newest: 'p.created_at DESC, p.id DESC',
      price_asc: 'p.price ASC, p.id DESC',
      price_desc: 'p.price DESC, p.id DESC',
      name_asc: 'p.name ASC, p.id DESC',
    };
    const orderBy = sortMap[sort] || sortMap.newest;

    const pageNum = Number(page);
    const limitNum = Number(limit);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > 1000000) {
      return res.status(400).json({ error: 'page must be an integer between 1 and 1000000.' });
    }
    if (!Number.isInteger(limitNum) || limitNum < 1 || limitNum > 100) {
      return res.status(400).json({ error: 'limit must be an integer between 1 and 100.' });
    }
    const offset = (pageNum - 1) * limitNum;

    const countRow = await db.queryOne(
      `SELECT COUNT(*) AS total FROM products p ${whereClause}`,
      params
    );
    const total = Number(countRow.total || 0);

    const listParams = [...params, limitNum, offset];
    const { rows } = await db.query(
      `SELECT p.*, u.name AS seller_name
       FROM products p
       JOIN users u ON u.id = p.seller_id
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return res.json({
      products: rows.map(formatProduct),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum)),
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Public: get single product
router.get('/:id', async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const product = await db.queryOne(
      `SELECT p.*, u.name AS seller_name
       FROM products p
       JOIN users u ON u.id = p.seller_id
       WHERE p.id = $1`,
      [productId]
    );
    if (!product) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    return res.json({ product: formatProduct(product) });
  } catch (error) {
    return next(error);
  }
});

// Protected (Admin or Sales): create product with Cloudinary upload
router.post(
  '/',
  authenticate,
  authorize('admin', 'sales'),
  uploadImage.single('image'),
  async (req, res, next) => {
    let uploadedImage;
    let productSaved = false;
    try {
      const { name, description, price, stock = 0, category } = req.body || {};
      const errors = validateProductFields({ name, description, price, stock, category }, false);

      if (!req.file) {
        errors.push('Product image file is required for upload to Cloudinary.');
      }

      if (errors.length > 0) {
        return res.status(400).json({ error: errors.join(' ') });
      }
      if (!isSupportedImageBuffer(req.file.buffer)) {
        return res.status(400).json({ error: 'Uploaded file is not a supported image.' });
      }

      uploadedImage = await cloudinaryService.uploadBufferToCloudinary(req.file.buffer);

      const created = await db.queryOne(
        `INSERT INTO products (name, description, price, stock, category, image_url, image_public_id, seller_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          name.trim(),
          description.trim(),
          Number(price),
          Number(stock),
          category.trim(),
          uploadedImage.url,
          uploadedImage.publicId,
          req.user.id,
        ]
      );
      productSaved = true;

      const withSeller = await db.queryOne(
        `SELECT p.*, u.name AS seller_name
         FROM products p JOIN users u ON u.id = p.seller_id
         WHERE p.id = $1`,
        [created.id]
      );

      return res.status(201).json({ product: formatProduct(withSeller) });
    } catch (error) {
      if (uploadedImage && !productSaved) {
        await cloudinaryService.deleteFromCloudinary(uploadedImage.publicId);
      }
      return next(error);
    }
  }
);

// Protected (Admin or owning Sales): update product
router.put(
  '/:id',
  authenticate,
  authorize('admin', 'sales'),
  uploadImage.single('image'),
  async (req, res, next) => {
    let uploadedImage;
    let imageSaved = false;
    try {
      const productId = Number(req.params.id);
      if (!Number.isInteger(productId) || productId <= 0) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }

      const existing = await db.queryOne('SELECT * FROM products WHERE id = $1', [productId]);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      if (req.user.role !== 'admin' && Number(existing.seller_id) !== Number(req.user.id)) {
        return res.status(403).json({ error: 'Forbidden. You can only edit your own products.' });
      }

      const { name, description, price, stock, category } = req.body || {};
      const errors = validateProductFields({ name, description, price, stock, category }, true);
      if (errors.length > 0) {
        return res.status(400).json({ error: errors.join(' ') });
      }

      let nextImageUrl = existing.image_url;
      let nextPublicId = existing.image_public_id;

      if (req.file) {
        if (!isSupportedImageBuffer(req.file.buffer)) {
          return res.status(400).json({ error: 'Uploaded file is not a supported image.' });
        }
        uploadedImage = await cloudinaryService.uploadBufferToCloudinary(req.file.buffer);
        nextImageUrl = uploadedImage.url;
        nextPublicId = uploadedImage.publicId;
      }

      const updated = await db.queryOne(
        `UPDATE products
         SET name = $1,
             description = $2,
             price = $3,
             stock = $4,
             category = $5,
             image_url = $6,
             image_public_id = $7,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $8
         RETURNING *`,
        [
          name !== undefined ? name.trim() : existing.name,
          description !== undefined ? description.trim() : existing.description,
          price !== undefined ? Number(price) : Number(existing.price),
          stock !== undefined ? Number(stock) : Number(existing.stock),
          category !== undefined ? category.trim() : existing.category,
          nextImageUrl,
          nextPublicId,
          productId,
        ]
      );
      imageSaved = Boolean(uploadedImage);

      if (uploadedImage && existing.image_public_id) {
        await cloudinaryService.deleteFromCloudinary(existing.image_public_id);
      }

      const withSeller = await db.queryOne(
        `SELECT p.*, u.name AS seller_name
         FROM products p JOIN users u ON u.id = p.seller_id
         WHERE p.id = $1`,
        [updated.id]
      );

      return res.json({ product: formatProduct(withSeller) });
    } catch (error) {
      if (uploadedImage && !imageSaved) {
        await cloudinaryService.deleteFromCloudinary(uploadedImage.publicId);
      }
      return next(error);
    }
  }
);

// Protected (Admin or owning Sales): delete product
router.delete('/:id', authenticate, authorize('admin', 'sales'), async (req, res, next) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const existing = await db.queryOne('SELECT * FROM products WHERE id = $1', [productId]);
    if (!existing) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    if (req.user.role !== 'admin' && Number(existing.seller_id) !== Number(req.user.id)) {
      return res.status(403).json({ error: 'Forbidden. You can only delete your own products.' });
    }

    await db.query('DELETE FROM products WHERE id = $1', [productId]);
    if (existing.image_public_id) {
      await cloudinaryService.deleteFromCloudinary(existing.image_public_id);
    }

    return res.json({ message: 'Product deleted successfully.' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
