# AuraMart Implementation Report

## Summary

AuraMart is a role-based e-commerce application with customer registration/login, seller/admin product management, Cloudinary image storage, customer cart/wishlist/order history, seller order visibility, admin management, and Razorpay Test Mode checkout.

## Implemented features

| Feature | What is implemented | How it works / limitations |
|---|---|---|
| Authentication | Registration, login, profile update and JWT sessions | Passwords use bcryptjs. Public registration always assigns `user`; protected requests load the current user/role from the database. Browser auth uses local storage. |
| Role-based access | Admin, sales and user permissions are checked in backend routes | Sales users can update/delete only their own products; customer order/cart/wishlist/profile routes are user-scoped. |
| Product catalog | Public search/filter/sort/pagination and product CRUD | Product input is bounded and validated; product list limit is capped. |
| Image uploads | In-memory, size-limited images are streamed to Cloudinary | Only the returned secure URL and Cloudinary public ID are stored. No raw image file is persisted locally. |
| Cart and wishlist | Per-user add/remove/update operations and cart count | Cart quantities are bounded by current stock; checkout independently rechecks the server-side cart and stock. |
| Payment/order processing | Persisted checkout snapshots, server-side Razorpay order creation, captured payment verification, signed webhooks and order history | Provider calls are stubbed in automated tests. No automatic refunds; inventory conflicts after capture require admin reconciliation. |
| Dashboards | Customer history, seller orders/products, admin orders/users/stats | Admin collections are not paginated and suit the task-scale dataset rather than a large marketplace. |
| Deployment config | Render Blueprint and Vercel SPA routing | No live deployment is included or claimed; URLs/screenshots remain placeholders until deployment is verified. |

## Payment implementation

1. The backend computes the total from the user's database cart and product prices and snapshots checkout items, shipping address, amount and INR currency.
2. Checkout creation requires a user-scoped `Idempotency-Key`; the backend creates the Razorpay order for that persisted amount.
3. Verification checks the Razorpay HMAC signature and fetches the provider order and payment. Matching order/payment IDs, amount, INR currency and `captured` status are required before order creation.
4. Signed raw-body webhook events support capture/failure recovery and are deduplicated by provider event ID.
5. Order creation, stock decrement, checkout state and cart cleanup use a database transaction. Conditional stock updates prevent negative inventory; captured payments that cannot be fulfilled are flagged for administrator reconciliation.

## Challenges and solutions

- **Local development without PostgreSQL:** the database adapter supports built-in SQLite locally and `pg` in production. Integration tests use in-memory SQLite.
- **Price or callback tampering:** totals are derived from persisted server data and payment state is fetched from Razorpay before creating an order.
- **Browser close/network retry:** persisted checkout records, idempotency keys, signed webhook recovery and a payment status endpoint allow safe retry/recovery without treating a frontend success callback as authoritative.
- **Inventory changes during payment:** transactional guarded updates prevent overselling; unresolved captures remain recorded and are routed to admin reconciliation.

## Test evidence and limitations

- Backend: `npm test` passed 4 test cases, including authentication/RBAC, product filters, checkout ownership/idempotency, provider amount/state validation, webhook signature/deduplication and stock reconciliation.
- Frontend: `npm run build` passed.
- Backend and frontend `npm audit`: each reported 0 vulnerabilities.
- These tests stub Razorpay and Cloudinary and run against SQLite. PostgreSQL, actual provider requests, Cloudinary uploads, browser interaction and deployed end-to-end flows have not been verified.

## Known limitations and pending work

- No live Render/Vercel URLs or screenshots until user-owned deployment services are configured and tested.
- Provision the first production administrator through a controlled secure process; production demo seeding is disabled.
- Automatic refunds are not implemented.
- Frontend component/browser tests, lint and type-check scripts are not configured.
- PostgreSQL schema initialization/transaction behavior requires staging verification, especially for any existing database.
- Admin data collections are unpaginated and intended for the current task scale.

## Local demo accounts

These are only seeded in development/test databases and must not be used in a public deployment:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` | `Admin@123` |
| Sales person | `sales@example.com` | `Sales@123` |
| Sales person 2 | `sales2@example.com` | `Sales@123` |
| User | `user@example.com` | `User@123` |
