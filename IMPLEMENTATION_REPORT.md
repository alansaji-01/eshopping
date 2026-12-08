# Implementation Report — Role-Based E-Commerce Platform

## 1. Executive Summary
AuraMart is a full-stack role-based e-commerce platform implementing end-to-end authentication, backend-enforced RBAC across three roles (`admin`, `sales`, `user`), product management with direct Cloudinary image streaming, wishlist and cart persistence, and Razorpay Test Mode checkout with cryptographic signature verification.

---

## 2. Completed Features & Technical Implementation

### 2.1 Database Design (`backend/src/db/`)
- **Entities Implemented:** `users`, `products`, `cart_items`, `wishlist_items`, `orders`, and `order_items` (defined in `backend/src/db/schema.sql`).
- **Dual Dialect Support (`backend/src/db/index.js`):** Automatically uses PostgreSQL (`pg`) when `DATABASE_URL` is configured (for Render production) and Node's built-in `node:sqlite` (`DatabaseSync`) for zero-dependency local execution and fast isolated integration testing.
- **Data Integrity:** Foreign key constraints (`ON DELETE CASCADE` / `SET NULL`), unique constraints on `(user_id, product_id)` for cart and wishlist, and `CHECK` constraints for valid roles, order statuses, prices, and stock counts.

### 2.2 Authentication & Backend RBAC (`backend/src/middleware/auth.js`, `authRoutes.js`)
- Passwords are hashed using `bcryptjs` (10 salt rounds) and never stored or returned in plaintext.
- Login issues a signed JWT containing user ID, email, and role.
- `authenticate` verifies the Bearer token and fetches the user's current role directly from the database so role updates by an Admin take effect immediately.
- `authorize(...roles)` strictly guards endpoints on the server, returning `401 Unauthorized` for missing/invalid tokens and `403 Forbidden` for insufficient roles.
- Public registration (`POST /api/auth/register`) always assigns `role = 'user'`, ignoring any client-supplied role field.

### 2.3 Product CRUD & Direct Cloudinary Streaming (`productRoutes.js`, `cloudinaryService.js`, `upload.js`)
- `GET /api/products` supports keyword search, category filtering, min/max price bounds, sorting (`newest`, `price_asc`, `price_desc`, `name_asc`), and pagination.
- `POST /api/products`, `PUT /api/products/:id`, and `DELETE /api/products/:id` require `admin` or `sales` roles.
- **Ownership Validation:** `sales` users can update or delete only products where `product.seller_id === req.user.id`; attempts on another seller's product return `403 Forbidden`. `admin` users can manage any product.
- **Zero Disk Storage:** `multer.memoryStorage()` holds uploaded images in memory and streams buffers directly to `cloudinary.uploader.upload_stream`, storing only `secure_url` and `public_id` in the database.

### 2.4 Wishlist & Shopping Cart (`wishlistRoutes.js`, `cartRoutes.js`, `StoreContext.jsx`)
- Authenticated users can add/remove products in their wishlist and move wishlist items directly to the cart.
- Cart endpoints support adding items, adjusting quantities (`PATCH /api/cart/:productId`), removing items, clearing the cart, and live server-calculated `itemCount` and `subtotal` badges in the navbar.
- Stock availability is validated on add, update, and checkout.

### 2.5 Razorpay Test Mode Checkout (`paymentRoutes.js`, `razorpayService.js`, `CartPage.jsx`)
- `POST /api/payments/create-order` calculates the total on the server from the user's database cart (preventing client-side price tampering) and creates a Razorpay order in paise.
- `POST /api/payments/verify` computes `HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id)` using `RAZORPAY_KEY_SECRET` and validates it with `crypto.timingSafeEqual`.
- Invalid or tampered signatures return `400 Bad Request` and leave the cart untouched.
- Upon valid verification, a database transaction creates the `orders` and `order_items` rows, atomically decrements product stock, and clears `cart_items`.

### 2.6 Order History & Role Dashboards (`orderRoutes.js`, `adminRoutes.js`, Frontend Pages)
- **User (`/orders`):** Displays personal order history, payment IDs, shipping addresses, and order statuses.
- **Sales Person (`/sales`):** Displays only the seller's own products (with Add/Edit/Delete controls) and orders containing their products with seller-specific subtotals.
- **Admin (`/admin`):** Displays platform stats (Total Sales, Total Orders, Products, Users), all orders with live status updates (`pending` → `delivered`), full catalog management, and user role management.

---

## 3. Challenges Faced & Solutions
1. **Cross-Environment Database Parity (Local Dev vs. Render Production):**
   - *Challenge:* Local development without a running PostgreSQL instance can block setup, while SQLite-only code cannot run reliably on Render's ephemeral filesystem.
   - *Solution:* Built a lightweight query & transaction adapter (`backend/src/db/index.js`) that translates `$1, $2...` parameterized PostgreSQL queries to SQLite `node:sqlite` locally and connects to `pg` Pool when `DATABASE_URL` is set.
2. **Preventing Client-Side Price Tampering & Fake Payment Callbacks:**
   - *Challenge:* Relying on frontend totals or trusting an unverified payment callback exposes checkout to manipulation.
   - *Solution:* Totals are always recomputed from database `products.price` and `cart_items.quantity` on the server, and order creation occurs strictly inside a transaction after `crypto.timingSafeEqual` HMAC-SHA256 verification.

---

## 4. Known Limitations & Pending Live Steps
- **External Credentials & Live Hosting:** Creating accounts/projects on GitHub, Cloudinary, Razorpay, Render, and Vercel requires user-owned credentials and API keys (`CLOUDINARY_*`, `RAZORPAY_*`, `DATABASE_URL`). Deployment manifests (`render.yaml`, `frontend/vercel.json`) and `.env.example` files are included and ready for deployment.
- **Automated Tests:** Backend API integration tests (`backend/tests/api.test.js`) stub external Cloudinary and Razorpay network calls so they run deterministically offline; live end-to-end payment and image upload verification should be run after populating real test keys in `.env`.

---

## 5. Test Credentials Summary

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@example.com` | `Admin@123` |
| **Sales Person** | `sales@example.com` | `Sales@123` |
| **Sales Person 2** | `sales2@example.com` | `Sales@123` |
| **User** | `user@example.com` | `User@123` |
