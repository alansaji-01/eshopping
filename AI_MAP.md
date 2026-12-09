Stack: Node.js >=22; Express 4; PostgreSQL/SQLite; React 19; Vite 6; Tailwind CSS 4
Frontend: React/Vite; build vite build; dev vite; test none
Backend: Node/Express; start npm start; dev npm run dev; test npm test; seed npm run seed
Hosting: Render web service + Render PostgreSQL; Vercel SPA
Root: render.yaml; frontend/vercel.json
backend/: API, database, integrations, tests
backend/src/: application entry points and server modules
backend/src/config/: environment loading and production validation
backend/src/db/: SQLite/PostgreSQL executor, schema, seed
backend/src/middleware/: authentication, authorization, uploads, errors, rate limits
backend/src/routes/: HTTP route handlers
backend/src/services/: Cloudinary and Razorpay integrations
backend/tests/: Node/Supertest API integration tests
backend/data/: local SQLite database
frontend/: Vite SPA
frontend/src/: React entry, routes, components, contexts, API client
frontend/src/api/: Axios client
frontend/src/components/: shared UI components
frontend/src/context/: auth and store state
frontend/src/pages/: routed screens
Entry: backend/src/server.js; backend/src/app.js
Frontend entry: frontend/src/main.jsx; frontend/src/App.jsx
Routes: /api/auth/*; /api/products/*; /api/cart/*; /api/wishlist/*; /api/payments/*; /api/orders/*; /api/admin/*
Models: users; products; cart_items; wishlist_items; orders; order_items
Relations: user->products seller; user->cart/wishlist; order->order_items; product/user references
Auth: JWT Bearer token; authenticate loads live user; authorize checks role
Public env: VITE_API_URL(optional); VITE_RAZORPAY_KEY_ID(optional)
Backend env required in production: PORT(optional); NODE_ENV(optional); CLIENT_URL(required); DATABASE_URL(required PostgreSQL); JWT_SECRET(required)
Backend env optional: SQLITE_PATH; JWT_EXPIRES_IN
Backend env integrations: CLOUDINARY_CLOUD_NAME(required for uploads); CLOUDINARY_API_KEY(required for uploads); CLOUDINARY_API_SECRET(required for uploads)
Backend env payments: RAZORPAY_KEY_ID(required for checkout); RAZORPAY_KEY_SECRET(required for checkout)
External: Unsplash seed image URLs; Cloudinary via backend/src/services/cloudinaryService.js
External: Razorpay via frontend/src/pages/CartPage.jsx and backend/src/services/razorpayService.js
External: Google Fonts via frontend/index.html
