# Shree Devi Jewellers — Full-Stack Storefront & Admin Dashboard

Production-ready Node.js + Express + SQLite backend, secure Admin Dashboard (`/admin`), and integrated luxury storefront (`index.html`).

## Project Structure

- `server.js` — Express application entry point, Helmet security headers, static asset serving, rate-limited APIs, background gold/silver rate sync
- `db/database.js` — SQLite (`node:sqlite`) schema initialization and transaction helper (`data/shreedevi.db`)
- `db/seed.js` — Extracts embedded theme assets into `public/images/` and `public/videos/` and seeds initial categories, collections, products, rates, content, media, and default super admin
- `middleware/auth.js` — HTTP-only cookie session verification, HMAC-SHA256 session hashing, timing-safe CSRF token protection, and role-based access control (`super_admin`, `manager`, `editor`)
- `services/ratesService.js` — Manual & live international spot rate sync (XAU/XAG + USD/INR) with retail uplift calculation and full rate history
- `services/storefrontService.js` — Shared product/category/content query & serialization layer
- `routes/public.js` — Storefront APIs (`/api/storefront`, `/api/products`, `/api/rates/current`, `/api/enquiries`, `/api/customer/*`, `/api/orders`)
- `routes/admin.js` — Protected Admin CRUD APIs (`/api/admin/*`) including Multer multi-image uploads
- `public/admin/` — Separate responsive Luxury Admin Dashboard (`index.html`, `admin.css`, `admin.js`)
- `index.html` — Existing Shree Devi Jewellers frontend connected dynamically to `/api/storefront`, `/api/rates/current`, `/api/orders`, `/api/customer/*`, and `/api/enquiries`

## Prerequisites

- **Node.js 22.5+** (tested on Node.js `v26.14.0` with built-in `node:sqlite`, so no native C++ compilation is required)
- **npm 10+**

## Installation & Database Setup

1. Copy `.env.example` to `.env` and update secrets & default admin credentials:
   ```bash
   cp .env.example .env
   ```
   Edit `.env`:
   - Set a strong random `SESSION_SECRET`.
   - Set `ADMIN_DEFAULT_EMAIL` and `ADMIN_DEFAULT_PASSWORD` before first startup.
   - Set `COOKIE_SECURE=true` when serving over HTTPS in production.
   - Configure Razorpay (`RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`; switch `RAZORPAY_MODE=live` and use `rzp_live_...` keys only after account approval). Webhook URL: `/api/webhooks/razorpay`.

2. Install dependencies:
   ```bash
   npm install
   ```

3. Initialize & seed the SQLite database (`data/shreedevi.db`):
   ```bash
   npm run seed
   ```
   *(The server also runs `seedDatabase()` idempotently at startup.)*

4. Start the server:
   ```bash
   npm start
   ```
   - Website Storefront: `http://localhost:3000/`
   - Admin Dashboard: `http://localhost:3000/admin`

## Default Admin Credentials

Set via `.env` (`ADMIN_DEFAULT_EMAIL` / `ADMIN_DEFAULT_PASSWORD`). After signing in at `/admin`, change the password immediately under **Security & Roles**.

## Production & Hostinger Deployment Notes

This application uses Node.js + Express + SQLite (`node:sqlite`), so it requires **Hostinger Node.js Web Hosting (Cloud / Business / VPS)** — it will **not** run on PHP-only Shared Hosting unless the Node.js App runner is available on your plan.

1. In **Hostinger hPanel -> Websites -> Node.js App** (or Hostinger VPS with Nginx + PM2):
   - Select **Node.js 22.x or 24.x+** (required for built-in `node:sqlite`, >= `22.5.0`).
   - Set **Application Entry Point** to `server.js`.
   - Set environment variables in Hostinger hPanel / `.env`: `PORT` (Hostinger injects `PORT`, or use `3000` behind Nginx), `SESSION_SECRET`, `COOKIE_SECURE=true`, `DB_PATH=./data/shreedevi.db`, `UPLOAD_DIR=./uploads`.
2. Ensure persistent write permissions on `./data` (SQLite database) and `./uploads` (uploaded product, gallery, and page images) so redeploys do not wipe media or data.
3. Run behind HTTPS (Hostinger SSL enabled) with `COOKIE_SECURE=true` in `.env` (already handled for Hostinger TLS termination). Note: if Hostinger terminates SSL at a reverse proxy, keep Express `trust proxy` aligned (`app.set('trust proxy', 1)` if needed) or keep `COOKIE_SECURE=true` only when HTTPS reaches Node/proxy cleanly.
4. For VPS deployments, use **PM2** (`pm2 start server.js --name shreedevi-jewellers && pm2 save`) with Nginx proxying to `127.0.0.1:3000`.
5. Use **Admin -> Backup & Restore** regularly to download JSON backups and product CSVs alongside filesystem snapshots of `data/shreedevi.db` and `uploads/`.
6. Gold & Silver rate updates only update the store rate bar and rate history; existing product prices remain strictly manual (`Admin -> Products`).
