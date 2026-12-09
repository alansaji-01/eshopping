# AuraMart Codebase Map

## Stack and entry points

- Frontend: React 19, Vite 6, React Router 7, Tailwind CSS 4.
- Backend: Node.js 22+, Express 4.
- Database: PostgreSQL via `pg` in production; built-in `node:sqlite` locally/tests.
- Integrations: Cloudinary image storage; Razorpay Test Mode checkout and webhooks.
- Backend startup: `backend/src/server.js`; Express app: `backend/src/app.js`.
- Frontend entry: `frontend/src/main.jsx`; routes/providers: `frontend/src/App.jsx`.
- Deployment: `render.yaml`; Vercel SPA routing: `frontend/vercel.json`.

## Backend

- `backend/src/config/env.js`: environment loading and production validation.
- `backend/src/db/index.js`: PostgreSQL/SQLite adapters, schema initialization, transactions.
- `backend/src/db/schema.sql`: PostgreSQL schema and indexes.
- `backend/src/middleware/`: auth/RBAC, upload validation, rate limiting, error responses.
- `backend/src/routes/`: `authRoutes`, `productRoutes`, `cartRoutes`, `wishlistRoutes`, `paymentRoutes`, `orderRoutes`, `adminRoutes`.
- `backend/src/services/razorpayService.js`: Razorpay provider access and HMAC verification.
- `backend/src/services/paymentProcessing.js`: captured-payment checks and transactional order/inventory processing.
- `backend/src/services/cloudinaryService.js`: image upload and asset cleanup.
- `backend/tests/api.test.js`: Node test runner/Supertest integration coverage with provider stubs.

## Frontend

- `frontend/src/api/client.js`: Axios base URL, bearer token and error helpers.
- `frontend/src/context/AuthContext.jsx`: login/register/profile/session state.
- `frontend/src/context/StoreContext.jsx`: cart and wishlist state.
- `frontend/src/components/`: shared navigation, product forms/cards and UI.
- `frontend/src/pages/`: storefront, product, profile, cart, wishlist, order history and role dashboards.

## Data model

`users` has roles `admin`, `sales`, `user`. `products.seller_id` identifies the owner. `cart_items` and `wishlist_items` are user/product scoped. `orders` contain `order_items`. `payment_checkouts` and `payment_checkout_items` persist an immutable checkout snapshot; `payment_webhook_events` deduplicates signed webhook event IDs.

## Security and external configuration

- API authorization uses JWT Bearer tokens and checks the current database user/role on each request.
- Production requires PostgreSQL, secure `JWT_SECRET`, exact HTTPS `CLIENT_URL`, Cloudinary credentials, Razorpay Test Mode credentials and `RAZORPAY_WEBHOOK_SECRET`.
- `DATABASE_SSL_CA` optionally supplies a trusted PostgreSQL CA; TLS certificate validation remains enabled.
- Frontend variable: `VITE_API_URL` (defaults to local API); no Razorpay secret is exposed to Vercel.
- Root/backend `.env.example` files document backend keys; `frontend/.env.example` documents the frontend API URL.
- Demo seed users/products are development/test-only; production starts without seeded accounts.

## HTTP route groups

All routes are prefixed with `/api`: `/auth/*`, `/products/*`, `/cart/*`, `/wishlist/*`, `/payments/*`, `/orders/*`, `/admin/*`, and `/health`.

See [README.md](README.md) for the endpoint summary, local setup, environment descriptions, and deployment instructions.
