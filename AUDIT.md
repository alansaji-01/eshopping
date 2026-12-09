| ID | Priority | File:line | Issue | Fix | Status |
|---|---|---|---|---|---|
| A-001 | P0 | backend/src/config/env.js: | Production fallback JWT secret and SQLite could start insecurely | Production startup now requires PostgreSQL and secure JWT secret | Fixed |
| A-002 | P0 | backend/src/db/seed.js: | Demo accounts/products were seeded during production startup | Seed returns without demo data when NODE_ENV=production | Fixed |
| A-003 | P1 | backend/src/app.js: | CORS accepted every localhost origin and could accept wildcard configuration | Production CORS now uses exact CLIENT_URL allowlist | Fixed |
| A-004 | P1 | backend/src/middleware/upload.js: | Upload MIME validation could accept spoofed file bytes | Added image magic-byte validation before Cloudinary upload | Fixed |
| A-005 | P1 | backend/src/middleware/rateLimit.js: | No login, registration, payment, or general API throttling | Added in-memory route and API rate limits | Fixed |
| A-006 | P1 | frontend/src/api/client.js: | External/API requests had no timeout | Added 15-second Axios timeout | Fixed |
| A-007 | P1 | frontend/src/pages/LoginPage.jsx: | Demo credentials were exposed in production UI | Demo quick-fill is hidden in production builds | Fixed |
| A-008 | P1 | backend/src/routes/productRoutes.js: | Price validation allowed non-finite numeric values | Require finite non-negative prices | Fixed |
| A-009 | P1 | backend/src/routes/authRoutes.js: | Name/password validation lacked upper bounds | Added name/password length limits | Fixed |
| A-010 | P2 | frontend/src/components/ProductFormModal.jsx: | Preview object URLs were not revoked | Added blob URL cleanup | Fixed |
| A-011 | P2 | frontend/index.html: | Missing SEO description and Open Graph metadata | Added description and basic Open Graph tags | Fixed |
| A-012 | P2 | frontend/src/pages/HomePage.jsx: | Category API failures were silently ignored | No change; preserve storefront UX; remaining P2 visibility enhancement | Open |
| A-013 | P2 | frontend/src/pages/*: | No dynamic document title per route | Remaining; static app title is acceptable without UX redesign | Open |
| A-014 | P2 | backend/src/routes/paymentRoutes.js: | Razorpay provider retry behavior is not exposed to caller | Razorpay SDK call remains as-is; provider failures use existing 5xx handling | Open |
| A-015 | P3 | frontend/index.html: | No favicon, robots.txt, or sitemap.xml | Live domain unavailable, so deployment-specific assets cannot be finalized | Open |
