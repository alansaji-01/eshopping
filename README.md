# AuraMart — Role-Based E-Commerce Platform

AuraMart is a full-stack marketplace demonstrating role-based access control, product management, Cloudinary image uploads, cart and wishlist persistence, and Razorpay Test Mode checkout.

## Status and live URLs

The repository includes Render and Vercel deployment configuration. Replace these placeholders only after deploying and verifying the services:

- **Frontend (Vercel):** `<YOUR_VERCEL_URL>`
- **Backend (Render):** `<YOUR_RENDER_URL>`
- **Health check:** `<YOUR_RENDER_URL>/api/health`

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, React Router 7, Tailwind CSS 4 |
| Backend | Node.js 22+, Express 4 |
| Database | PostgreSQL (`pg`) in production; built-in `node:sqlite` locally |
| Authentication | bcryptjs password hashes and signed JWT bearer tokens |
| Image storage | Cloudinary upload streams; files are not stored on the application server |
| Payments | Razorpay Checkout in Test Mode, provider-side verification, signed webhooks |
| Hosting | Render backend and PostgreSQL; Vercel frontend |

## Roles

| Role | Capabilities |
|---|---|
| Admin | Manage products, users and roles; view orders and sales statistics |
| Sales person | Manage only owned products; view orders containing owned items |
| User | Browse/filter products; manage cart, wishlist, profile and own orders |

Public registration always creates a `user`; role changes require an administrator and are enforced by the backend.

## Local setup (Windows)

Use Node.js 22 or newer. Open two terminals in the repository.

**Backend terminal:**

```powershell
cd D:\ecommerce\backend
Copy-Item .env.example .env
npm install
npm run seed
npm run dev
```

The backend listens on `http://localhost:5000`. The local database defaults to `backend\data\ecommerce.db`. Seeding is optional because the development server seeds an empty database during startup.

**Frontend terminal:**

```powershell
cd D:\ecommerce\frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`. The Vite development server proxies `/api` requests to the local backend.

To run checks:

```powershell
cd D:\ecommerce\backend
npm test
cd D:\ecommerce\frontend
npm run build
```

## Environment variables

Copy the relevant example file; never commit `.env` files or real credentials.

| Variable | Service | Purpose |
|---|---|---|
| `PORT` | Backend | HTTP port; defaults to `5000` locally |
| `NODE_ENV` | Backend | Set to `production` on Render |
| `CLIENT_URL` | Backend | Exact frontend origin; comma-separated origins are supported |
| `DATABASE_URL` | Backend | PostgreSQL connection string; blank selects SQLite locally |
| `DATABASE_SSL_CA` | Backend | Optional trusted CA certificate for PostgreSQL TLS |
| `SQLITE_PATH` | Backend | Local SQLite path; defaults to `backend/data/ecommerce.db` |
| `JWT_SECRET` | Backend | Signing secret; production requires at least 32 characters |
| `JWT_EXPIRES_IN` | Backend | JWT lifetime; defaults to `7d` |
| `CLOUDINARY_CLOUD_NAME` | Backend | Cloudinary account name |
| `CLOUDINARY_API_KEY` | Backend | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Backend | Cloudinary API secret |
| `RAZORPAY_KEY_ID` | Backend | Razorpay Test Mode key ID (`rzp_test_*`) |
| `RAZORPAY_KEY_SECRET` | Backend | Razorpay Test Mode API secret |
| `RAZORPAY_WEBHOOK_SECRET` | Backend | Secret configured for the Razorpay webhook endpoint |
| `VITE_API_URL` | Frontend | API base URL; defaults to `http://localhost:5000/api` |

In production, the backend refuses to start without PostgreSQL, secure JWT configuration, exact HTTPS `CLIENT_URL` origins, Cloudinary credentials, and Razorpay Test Mode credentials including a webhook secret. The Razorpay key secret and webhook secret are backend-only; do not add them to Vercel variables.

## Database

The service initializes its schema at startup. PostgreSQL uses [backend/src/db/schema.sql](backend/src/db/schema.sql); local SQLite uses the matching schema in `backend/src/db/index.js`. The schema contains:

- `users`, `products`, `cart_items`, `wishlist_items`
- `orders`, `order_items`
- `payment_checkouts`, `payment_checkout_items`, `payment_webhook_events`

Foreign keys, uniqueness constraints, stock checks and indexes protect relationships and payment idempotency. PostgreSQL TLS validates certificates by default; set `DATABASE_SSL_CA` if the provider requires a custom CA.

Demo accounts and products are created only in development/test. **They are not created in production.** Public registration creates customer accounts; provision admin and seller reviewer accounts through an authorized, secure database/admin process. Never use the demo passwords in production.

## API reference

All API paths are prefixed with `/api`. Protected routes require `Authorization: Bearer <JWT>`.

| Method and path | Access | Purpose |
|---|---|---|
| `POST /auth/register`, `POST /auth/login` | Public | Create customer account or sign in |
| `GET /auth/me`, `PATCH /auth/me` | Signed-in user | Read/update own profile |
| `GET /products`, `GET /products/categories`, `GET /products/:id` | Public | Browse, filter and view products |
| `GET /products/mine` | Admin or sales | List products owned by the signed-in seller |
| `POST /products`, `PUT /products/:id`, `DELETE /products/:id` | Admin or owning sales person | Manage products and Cloudinary images |
| `GET/POST /cart`, `PATCH /cart/:productId`, `DELETE /cart/:productId` | Signed-in user | Read and update own cart |
| `DELETE /cart` | Signed-in user | Clear own cart |
| `GET/POST /wishlist`, `DELETE /wishlist/:productId` | Signed-in user | Read and update own wishlist |
| `GET /payments/config` | Signed-in user | Check whether Razorpay checkout is configured |
| `POST /payments/create-order` | Signed-in user | Snapshot the cart and create a persisted Razorpay checkout; requires `Idempotency-Key` |
| `POST /payments/verify` | Checkout owner | Verify signature and fetch provider payment/order before finalizing |
| `GET /payments/status/:orderId` | Checkout owner | Poll payment confirmation |
| `POST /payments/webhook` | Razorpay signature | Process `payment.captured` and `payment.failed` events |
| `POST /payments/reconcile/:checkoutId` | Admin | Reconcile provider payment or inventory state |
| `GET /orders/my` | Signed-in user | View own orders |
| `GET /orders/sales` | Admin or sales | View orders containing the seller's items |
| `GET /admin/users`, `GET /admin/orders`, `GET /admin/stats` | Admin | Manage and inspect the platform |
| `PATCH /admin/users/:id/role`, `PATCH /admin/orders/:id/status` | Admin | Update role or advance a verified order's fulfillment state |
| `GET /health` | Public | Database-backed service readiness check |

Product listing supports `search`, `category`, `minPrice`, `maxPrice`, `sellerId`, `sort`, `page`, and `limit`. Product pages are capped at 100 items per request.

## Payment lifecycle

1. The backend snapshots the authenticated customer's cart and expected INR amount in `payment_checkouts` and `payment_checkout_items`.
2. The backend creates a Razorpay order using the saved amount; the frontend never supplies prices or totals.
3. After checkout, the backend verifies the HMAC signature and fetches the Razorpay order and payment. Only a provider-confirmed `captured` payment with matching order, amount and currency can create a verified order.
4. Signed `payment.captured` webhooks are the recovery path if the browser closes. Webhook event IDs and payment IDs are unique, and order creation, inventory changes and cart cleanup run transactionally.
5. If stock changed after payment capture, the payment remains recorded and the order is flagged for admin reconciliation; stock is never decremented below zero.

Configure the Razorpay webhook URL as `https://<your-render-service>.onrender.com/api/payments/webhook`, with `payment.captured` and `payment.failed` events, and store the configured webhook secret as `RAZORPAY_WEBHOOK_SECRET` on Render. Checkout uses Test Mode only. A real provider transaction and webhook delivery must still be verified in the deployed staging environment.

## Deployment

### Render backend

1. Create a Blueprint from this repository using [render.yaml](render.yaml), or create a Node web service rooted at `backend`.
2. Use build command `npm install`, start command `npm start`, and health check `/api/health`.
3. Provision Render PostgreSQL and set `DATABASE_URL`.
4. Configure `CLIENT_URL` to the exact Vercel origin, plus the Cloudinary and Razorpay Test Mode variables listed above.
5. Configure the Razorpay webhook URL and secret. Keep API secrets on Render only.

### Vercel frontend

1. Import the repository and set the project root to `frontend`.
2. Use framework preset Vite, build command `npm run build`, and output directory `dist`.
3. Set `VITE_API_URL` to `https://<your-render-service>.onrender.com/api`.
4. Deploy, copy the exact Vercel origin into Render's `CLIENT_URL`, and redeploy the backend if needed.

The SPA rewrite is configured in [frontend/vercel.json](frontend/vercel.json). Deployment is not complete until `/api/health`, registration/login, role restrictions, image upload, checkout, webhook processing and order history are verified against the deployed services.

## Local demo credentials

These are seeded only in local development/test databases:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `Admin@123` |
| Sales person | `sales@example.com` | `Sales@123` |
| Sales person 2 | `sales2@example.com` | `Sales@123` |
| User | `user@example.com` | `User@123` |

Do not reuse these credentials in a public deployment.

## Feature summary and limitations

| Feature | Implementation | Limitation |
|---|---|---|
| Authentication and RBAC | bcrypt hashes, expiring JWTs, live DB role checks and server-side authorization | Browser stores bearer token in local storage |
| Product CRUD and search | Validated CRUD, seller ownership checks, search/filter/sort/pagination | Category list is based on current products |
| Cloudinary | In-memory, size-limited upload with MIME and file-signature checks | Failed asset deletion is logged for manual cleanup |
| Cart and wishlist | Per-user database records with quantity and stock checks | Cart is not merged across separate accounts |
| Razorpay checkout | Persisted checkout snapshots, provider-side capture validation, webhook verification, event/payment idempotency, transactional order and stock writes | No automated refund flow; captured payments needing inventory review require admin action |
| Dashboards | Customer orders, seller-specific sales and admin statistics/management | Admin order/user collections are intended for the task-scale dataset |

## Screenshots

Add 2–3 screenshots from the deployed site before submission:

- Storefront with search and filters
- Cart and Razorpay Test Mode checkout
- Admin or seller dashboard

## Reports

- [Implementation report](IMPLEMENTATION_REPORT.md)
- [Audit](AUDIT.md)
- [Production remediation report](REPORT.md)
- [Architecture map](AI_MAP.md)
