<<<<<<< HEAD
# AuraMart — Role-Based E-Commerce Platform

A full-stack role-based e-commerce web application built with **React + Vite + Tailwind CSS**, **Node.js + Express**, **PostgreSQL / SQLite**, **Cloudinary** (direct stream image uploads), and **Razorpay Test Mode** (with HMAC-SHA256 backend signature verification).

---

## Live Deployment URLs

> Configure your Render & Vercel deployments using [`render.yaml`](render.yaml) and [`frontend/vercel.json`](frontend/vercel.json), then update the URLs below before final submission.

- **Live Frontend (Vercel):** `<YOUR_VERCEL_URL>`
- **Live Backend (Render):** `<YOUR_RENDER_URL>`
- **Health Check Endpoint:** `<YOUR_RENDER_URL>/api/health`

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, React Router 7, Tailwind CSS v4, Axios, Lucide Icons |
| **Backend** | Node.js (v22+), Express 4, JWT (`jsonwebtoken`), `bcryptjs`, Multer v2 (memory storage), Helmet, CORS |
| **Database** | PostgreSQL (`pg`) in production (Render) / Built-in `node:sqlite` (`DatabaseSync`) for zero-setup local dev & testing |
| **Image Storage** | Cloudinary (`cloudinary` v2 `upload_stream`) — raw files are never written to server disk |
| **Payments** | Razorpay Checkout (Test Mode) with server-side `crypto.createHmac('sha256', ...)` signature verification |

---

## Test Login Credentials

Seeded automatically on startup (or manually via `npm run seed` inside `backend/`):

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@example.com` | `Admin@123` | Manage all products, manage users & roles, view/update all orders, view sales stats |
| **Sales Person** | `sales@example.com` | `Sales@123` | Create products; edit/delete **only their own** products; view orders containing their products |
| **Sales Person 2** | `sales2@example.com` | `Sales@123` | Second seller account for testing ownership isolation |
| **User** | `user@example.com` | `User@123` | Browse/search/filter products, manage wishlist & cart, checkout, view own order history |

---

## Feature Completion Summary

| Feature | What Was Implemented | How It Works | Assumptions / Limitations |
| :--- | :--- | :--- | :--- |
| **Authentication** | Registration, login, and session verification (`/api/auth/*`) | Passwords hashed with `bcryptjs` (10 rounds); JWT signed with `JWT_SECRET`. Public registration forces `role = 'user'` to prevent privilege escalation. | Requires `JWT_SECRET` in production environment. |
| **Role-Based Access (RBAC)** | Backend `authenticate` and `authorize(...roles)` middleware + role-adaptive frontend UI | Every protected route checks JWT validity, fetches live role from DB, and returns `401`/`403` on unauthorized requests. | UI hides restricted controls, while backend enforces all permissions independently. |
| **Product CRUD + Cloudinary** | Public search/filter catalog + protected create/update/delete endpoints | `multer.memoryStorage()` buffers images in RAM and streams directly to Cloudinary; only `secure_url` and `public_id` are saved in DB. Sales role checks `product.seller_id === req.user.id`. | Requires valid `CLOUDINARY_*` keys when uploading new product images. |
| **Search & Filters** | Keyword search, category filter, min/max price range, sorting, pagination | Frontend queries `GET /api/products` with query params; SQL filters dynamically with parameterized queries (`$1, $2...`). | Case-insensitive search uses `LOWER(...) LIKE LOWER(...)` for SQLite/PostgreSQL parity. |
| **Wishlist & Cart** | Add/remove wishlist items; add/update/remove cart items with live count | Stored in `wishlist_items` and `cart_items` tables with unique `(user_id, product_id)` constraints and stock checks. | Cart & wishlist require an authenticated user session. |
| **Razorpay Checkout (Test Mode)** | Order creation (`/api/payments/create-order`) and verification (`/api/payments/verify`) | Server computes total from DB cart, creates Razorpay order in paise, then verifies `razorpay_order_id\|razorpay_payment_id` HMAC-SHA256 signature with `timingSafeEqual` inside a DB transaction before creating orders, decrementing stock, and clearing cart. | Uses Razorpay Test Mode credentials (`rzp_test_*`). No real payments processed. |
| **Order History & Dashboards** | User Order History, Sales Person Dashboard, Admin Console | Users see their orders (`/orders/my`); Sales Persons see orders filtered to their own `seller_id` items (`/orders/sales`); Admins see platform stats, all orders with status updates, all products, and user role management. | Admin cannot demote their own admin account. |
| **Git Workflow & Deployment** | Milestone commits, feature branch merged into `main`, Render + Vercel config | `render.yaml` configures Render Node service + managed PostgreSQL; `frontend/vercel.json` configures SPA routing rewrites. | Local dev uses `node:sqlite`; Render uses PostgreSQL via `DATABASE_URL`. |

---

## Setup & Installation Steps

### 1. Clone the repository
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd ecommerce
```

### 2. Configure Environment Variables
Copy the example templates (see `.env.example`, `backend/.env.example`, and `frontend/.env.example`):
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Required keys (`backend/.env`):
- `PORT=5000`
- `CLIENT_URL=http://localhost:5173`
- `DATABASE_URL=` *(leave blank for local SQLite, or set `postgresql://...` for Render PostgreSQL)*
- `JWT_SECRET=<random-secret>`
- `CLOUDINARY_CLOUD_NAME=<your-cloud-name>`
- `CLOUDINARY_API_KEY=<your-api-key>`
- `CLOUDINARY_API_SECRET=<your-api-secret>`
- `RAZORPAY_KEY_ID=<rzp_test_...>`
- `RAZORPAY_KEY_SECRET=<your_test_secret>`

Required keys (`frontend/.env`):
- `VITE_API_URL=http://localhost:5000/api`
- `VITE_RAZORPAY_KEY_ID=<rzp_test_...>`

### 3. Install & Run Backend
```bash
cd backend
npm install
npm run seed   # optional; server also auto-seeds on first startup
npm run dev
```

### 4. Run Backend Integration Tests
```bash
cd backend
npm test
```

### 5. Install & Run Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## Deployment Guide (Render + Vercel)

### Backend on Render
1. Push this repository to GitHub.
2. In Render, create a **Blueprint** from the repo (using `render.yaml`) or create a **Web Service** with root directory `backend`, build command `npm install`, start command `npm start`.
3. Provision a free Render PostgreSQL database and link `DATABASE_URL`.
4. Add environment secrets (`CLIENT_URL`, `JWT_SECRET`, `CLOUDINARY_*`, `RAZORPAY_*`) in the Render dashboard.

### Frontend on Vercel
1. Import the GitHub repository into Vercel and set the **Root Directory** to `frontend`.
2. Framework preset: **Vite** (`npm run build`, output `dist`).
3. Add environment variables:
   - `VITE_API_URL=https://<your-render-backend>.onrender.com/api`
   - `VITE_RAZORPAY_KEY_ID=<rzp_test_...>`
4. Update `CLIENT_URL` on Render to match your live Vercel domain.

---

## Screenshots

*(Add 2–3 screenshots from your live Vercel deployment before final submission: Storefront Grid, Cart / Razorpay Test Checkout, and Admin / Sales Dashboard.)*
=======
# ecommerce
>>>>>>> origin/main
