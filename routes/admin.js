const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { db, transaction } = require('../db/database');
const {
  ADMIN_COOKIE,
  SESSION_TTL_HOURS,
  hashToken,
  cookieOptions,
  createAdminSession,
  requireAdmin,
  requireCsrf,
  requireRole
} = require('../middleware/auth');
const {
  getRateApiConfig,
  saveRateApiConfig,
  getLatestRate,
  getRateHistory,
  isSilverRateCategory,
  resolveRateImageUrl,
  getRateCategories,
  getRateCategoryById,
  syncCategoriesFromMetalRate,
  syncMetalRatesFromCategories,
  syncLiveRatesFromApi
} = require('../services/ratesService');
const {
  getAllWebsiteContent,
  setWebsiteContent,
  sanitizeCustomCss,
  defaultProductPlaceholder,
  getProducts,
  findProductByAnyId,
  getCategories,
  getCollections,
  getCuratedCollections,
  getNavMenus,
  getCustomPages,
  getShowrooms,
  getButtonLinks,
  logActivity,
  getStorefrontPayload
} = require('../services/storefrontService');
const cmsService = require('../services/cmsService');
const pluginService = require('../services/pluginService');
const { getStoreSettings, generateNextInvoiceNumber } = require('../services/pricingService');
const {
  generateInvoicePdfBuffer,
  generateBulkInvoicesPdfBuffer,
  generatePackingSlipPdfBuffer,
  generateReportPdfBuffer
} = require('../services/pdfService');
const {
  getEmailSettings,
  sendEmail,
  sendOrderLifecycleEmail
} = require('../services/emailService');
const {
  getPublicRazorpayInfo,
  issueRazorpayRefund
} = require('../services/razorpayService');

const router = express.Router();

const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads');
fs.mkdirSync(UPLOAD_ROOT, { recursive: true });

const ALLOWED_FOLDERS = new Set(['products', 'categories', 'banners', 'content', 'rates', 'general', 'design', 'fonts']);
const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif']
]);
const MAX_UPLOAD_BYTES = (Number(process.env.MAX_UPLOAD_MB) || 5) * 1024 * 1024;

function sanitizeFolder(f) {
  const clean = String(f || 'general').toLowerCase().trim();
  return ALLOWED_FOLDERS.has(clean) ? clean : 'general';
}

const storage = multer.diskStorage({
  destination(req, file, cb) {
    const folder = sanitizeFolder(req.body?.folder || req.query?.folder);
    const dir = path.join(UPLOAD_ROOT, folder);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = ALLOWED_MIME.get(file.mimetype) || path.extname(file.originalname).toLowerCase() || '.jpg';
    const base = path.basename(file.originalname, path.extname(file.originalname))
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .slice(0, 40) || 'image';
    const unique = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    cb(null, `${base}-${unique}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 12 },
  fileFilter(req, file, cb) {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new Error('Invalid file type. Allowed formats: JPG, PNG, WEBP, GIF.'));
    }
    cb(null, true);
  }
});

const ALLOWED_FONT_EXT = new Set(['.woff', '.woff2', '.ttf', '.otf']);
const fontStorage = multer.diskStorage({
  destination(req, file, cb) {
    const dir = path.join(UPLOAD_ROOT, 'fonts');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename(req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path.basename(file.originalname, ext).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 40) || 'font';
    cb(null, `${base}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}${ext}`);
  }
});
const fontUpload = multer({
  storage: fontStorage,
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_FONT_EXT.has(ext)) {
      return cb(new Error('Invalid font format. Allowed: WOFF, WOFF2, TTF, OTF.'));
    }
    cb(null, true);
  }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again in 15 minutes.' }
});

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';
}

// ---- Admin Login (unauthenticated) ----
router.post('/login', loginLimiter, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(email);
  if (!admin || !admin.is_active || !bcrypt.compareSync(password, admin.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  db.prepare(`UPDATE admins SET last_login_at = datetime('now') WHERE id = ?`).run(admin.id);
  const { rawToken, csrfToken } = createAdminSession(admin.id, req);
  logActivity({ admin, action: 'LOGIN', entityType: 'admin', entityId: admin.id, details: 'Signed in to Admin Dashboard', ip: req.ip });

  res.cookie(ADMIN_COOKIE, rawToken, cookieOptions(SESSION_TTL_HOURS * 3600 * 1000));
  res.json({
    admin: {
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: admin.role
    },
    csrfToken
  });
});

// All routes below require valid Admin session + CSRF on mutations
router.use(requireAdmin);
router.use(requireCsrf);

router.post('/logout', (req, res) => {
  const raw = req.cookies?.[ADMIN_COOKIE];
  if (raw) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hashToken(raw));
  }
  logActivity({ admin: req.admin, action: 'LOGOUT', entityType: 'admin', entityId: req.admin.id, details: 'Signed out', ip: req.ip });
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({
    admin: {
      id: req.admin.id,
      name: req.admin.name,
      email: req.admin.email,
      role: req.admin.role
    },
    csrfToken: req.csrfToken
  });
});

router.patch('/profile', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (name.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  if (!email.includes('@')) return res.status(400).json({ error: 'Valid email address is required.' });
  try {
    db.prepare('UPDATE admins SET name = ?, email = ? WHERE id = ?').run(name, email, req.admin.id);
    req.admin.name = name;
    req.admin.email = email;
    logActivity({ admin: req.admin, action: 'UPDATE_PROFILE', entityType: 'admin', entityId: req.admin.id, details: `Updated profile (${email})`, ip: req.ip });
    res.json({ admin: { id: req.admin.id, name, email, role: req.admin.role } });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'Email already in use by another admin.' });
    throw err;
  }
});

router.get('/activity-logs', (req, res) => {
  const limit = Math.min(300, Math.max(20, parseInt(req.query.limit || '120', 10) || 120));
  const logs = db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT ?').all(limit);
  res.json({ logs });
});

router.post('/change-password', (req, res) => {
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  }
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!admin || !bcrypt.compareSync(currentPassword, admin.password_hash)) {
    return res.status(401).json({ error: 'Current password is incorrect.' });
  }
  const newHash = bcrypt.hashSync(newPassword, 12);
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(newHash, admin.id);
  logActivity({ admin: req.admin, action: 'CHANGE_PASSWORD', entityType: 'admin', entityId: admin.id, details: 'Changed admin password', ip: req.ip });
  res.json({ ok: true, message: 'Password updated successfully.' });
});

// ---- Dashboard Overview ----
router.get('/dashboard', (req, res) => {
  const totalProducts = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  const activeProducts = db.prepare('SELECT COUNT(*) AS c FROM products WHERE is_published = 1').get().c;
  const inactiveProducts = db.prepare('SELECT COUNT(*) AS c FROM products WHERE is_published = 0').get().c;
  const totalCategories = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
  const totalOrders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
  const totalCustomers = db.prepare('SELECT COUNT(*) AS c FROM customers').get().c;
  const totalRevenue = db.prepare(`
    SELECT COALESCE(SUM(total_amount), 0) AS s FROM orders WHERE order_status != 'Cancelled'
  `).get().s;
  const pendingOrders = db.prepare(`
    SELECT COUNT(*) AS c FROM orders WHERE order_status IN ('Pending', 'Confirmed', 'Processing')
  `).get().c;
  const lowStockProducts = db.prepare(`
    SELECT COUNT(*) AS c FROM products WHERE stock_qty <= 5
  `).get().c;
  const todayStats = db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS amount
    FROM orders
    WHERE date(created_at, 'localtime') = date('now', 'localtime')
      AND order_status != 'Cancelled'
  `).get();

  const days = Math.min(30, Math.max(7, parseInt(req.query.days || '14', 10) || 14));
  const rawSeries = db.prepare(`
    SELECT date(created_at, 'localtime') AS day,
           COUNT(*) AS order_count,
           COALESCE(SUM(total_amount), 0) AS revenue
    FROM orders
    WHERE order_status != 'Cancelled'
      AND date(created_at, 'localtime') >= date('now', 'localtime', ?)
    GROUP BY date(created_at, 'localtime')
    ORDER BY day ASC
  `).all(`-${days - 1} days`);

  const seriesMap = new Map(rawSeries.map(r => [r.day, r]));
  const salesChart = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    const hit = seriesMap.get(key);
    salesChart.push({
      date: key,
      label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
      orders: hit ? Number(hit.order_count) : 0,
      revenue: hit ? Number(hit.revenue) : 0
    });
  }

  const recentOrders = db.prepare(`
    SELECT id, order_number, customer_name, customer_phone, total_amount, payment_status, order_status, created_at
    FROM orders ORDER BY id DESC LIMIT 5
  `).all();

  const recentProducts = getProducts().slice(-5).reverse();
  const bestSelling = getProducts()
    .sort((a, b) => b.sales_count - a.sales_count || (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0))
    .slice(0, 5);

  const lowStockList = getProducts()
    .filter(p => p.stock_qty <= Number(p.low_stock_threshold ?? 2))
    .slice(0, 8);
  const recentActivities = db.prepare('SELECT * FROM activity_logs ORDER BY id DESC LIMIT 10').all();

  res.json({
    kpis: {
      total_products: totalProducts,
      active_products: activeProducts,
      inactive_products: inactiveProducts,
      total_categories: totalCategories,
      total_orders: totalOrders,
      total_customers: totalCustomers,
      total_revenue: Number(totalRevenue || 0),
      pending_orders: pendingOrders,
      low_stock_products: lowStockProducts,
      today_sales_amount: Number(todayStats?.amount || 0),
      today_sales_count: Number(todayStats?.count || 0)
    },
    sales_chart: salesChart,
    recent_orders: recentOrders,
    recent_products: recentProducts,
    best_selling: bestSelling,
    low_stock_list: lowStockList,
    recent_activities: recentActivities,
    current_rate: getLatestRate()
  });
});

// ---- Products Management ----
router.get('/products', (req, res) => {
  const products = getProducts({
    categoryId: req.query.category_id || null,
    search: req.query.search || null,
    publishedFilter: req.query.status || null
  });
  res.json({ products });
});

router.post('/products', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const categoryId = parseInt(b.category_id, 10);
  if (name.length < 1) return res.status(400).json({ error: 'Product name is required.' });
  if (!categoryId) return res.status(400).json({ error: 'Category is required.' });

  const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(categoryId);
  if (!cat) return res.status(400).json({ error: 'Selected category does not exist.' });

  const placeholder = defaultProductPlaceholder(cat.name, b.purity);
  const images = Array.isArray(b.images) ? b.images.map(String).filter(Boolean) : [];
  const featuredImage = String(b.featured_image || images[0] || placeholder);
  if (!images.length) images.push(featuredImage);
  if (!images.includes(featuredImage)) images.unshift(featuredImage);

  const created = transaction(() => {
    const pricingMode = ['auto', 'manual'].includes(String(b.pricing_mode || '').toLowerCase()) ? String(b.pricing_mode).toLowerCase() : 'manual';
    const makingType = ['flat', 'percent', 'per_gram'].includes(String(b.making_charge_type || '').toLowerCase()) ? String(b.making_charge_type).toLowerCase() : 'flat';
    const netWt = b.net_weight_grams === '' || b.net_weight_grams === null || b.net_weight_grams === undefined
      ? (b.weight_grams === '' || b.weight_grams === null || b.weight_grams === undefined ? null : Number(b.weight_grams))
      : Number(b.net_weight_grams);
    const variantsJson = Array.isArray(b.variants) ? JSON.stringify(b.variants) : (typeof b.variants_json === 'string' ? b.variants_json : '[]');
    const stockInit = Math.max(0, parseInt(b.stock_qty ?? 10, 10) || 0);
    const styleVal = String(b.style ?? b.meta?.style ?? '').trim();
    const availVal = String(b.availability ?? b.meta?.availability ?? (stockInit > 0 ? 'In Stock' : 'Out of Stock')).trim();
    const metaObj = { ...(b.meta && typeof b.meta === 'object' ? b.meta : {}) };
    if (styleVal) metaObj.style = styleVal;
    if (availVal) metaObj.availability = availVal;

    const info = db.prepare(`
      INSERT INTO products (
        sku, barcode, name, description, category_id, collection_name,
        price, mrp, weight_grams, net_weight_grams, purity, pricing_mode,
        making_charge_type, making_charge_value, wastage_pct, stone_charges,
        discount_amount, gst_pct, variants_json, low_stock_threshold, stock_qty,
        style, availability, is_featured, is_published, featured_image, meta_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(b.sku || '').trim(),
      String(b.barcode || '').trim(),
      name,
      String(b.description || ''),
      categoryId,
      String(b.collection_name || '').trim(),
      Math.max(0, Number(b.price) || 0),
      Math.max(0, Number(b.mrp) || 0),
      b.weight_grams === '' || b.weight_grams === null || b.weight_grams === undefined ? null : Number(b.weight_grams),
      netWt,
      String(b.purity || '').trim(),
      pricingMode,
      makingType,
      Math.max(0, Number(b.making_charge_value) || 0),
      Math.max(0, Number(b.wastage_pct) || 0),
      Math.max(0, Number(b.stone_charges) || 0),
      Math.max(0, Number(b.discount_amount) || 0),
      b.gst_pct === '' || b.gst_pct === null || b.gst_pct === undefined ? 3 : Math.max(0, Number(b.gst_pct)),
      variantsJson,
      Math.max(0, parseInt(b.low_stock_threshold ?? 2, 10) || 0),
      stockInit,
      styleVal,
      availVal,
      b.is_featured ? 1 : 0,
      b.is_published === false ? 0 : 1,
      featuredImage,
      JSON.stringify(metaObj)
    );

    const pid = Number(info.lastInsertRowid);
    if (stockInit > 0) {
      db.prepare(`
        INSERT INTO stock_movements (product_id, product_name, sku, change_qty, previous_qty, new_qty, reason, reference_type, reference_id, created_by)
        VALUES (?, ?, ?, ?, 0, ?, 'initial_stock', 'product', ?, ?)
      `).run(pid, name, String(b.sku || '').trim(), stockInit, stockInit, String(pid), req.admin.name);
    }
    const insImg = db.prepare(`
      INSERT INTO product_images (product_id, image_url, is_featured, sort_order)
      VALUES (?, ?, ?, ?)
    `);
    images.forEach((url, idx) => {
      insImg.run(pid, url, url === featuredImage ? 1 : 0, idx);
    });
    return findProductByAnyId(pid);
  });

  res.status(201).json({ product: created });
  logActivity({ admin: req.admin, action: 'CREATE_PRODUCT', entityType: 'product', entityId: created.db_id, details: `Created "${created.name}" (${inrText(created.price)})`, ip: req.ip });
});

function inrText(n) {
  return '₹' + Number(n || 0).toLocaleString('en-IN');
}

function parseCsvRows(csvText) {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some(c => c !== '')) rows.push(row);
  }
  return rows;
}

const csvUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.get('/products/export/csv', (req, res) => {
  const products = getProducts();
  const csvEsc = v => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const header = ['SKU', 'Name', 'Category', 'Collection', 'Price', 'MRP', 'Weight_Grams', 'Purity', 'Stock_Qty', 'Featured', 'Published', 'Description', 'Images'];
  const lines = [header.join(',')];
  for (const p of products) {
    lines.push([
      p.sku,
      p.name,
      p.category_name,
      p.collection_name,
      p.price,
      p.mrp,
      p.weight_grams ?? '',
      p.purity,
      p.stock_qty,
      p.is_featured ? '1' : '0',
      p.is_published ? '1' : '0',
      p.description,
      (p.imgs || []).join(' | ')
    ].map(csvEsc).join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="shreedevi-products-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
});

router.post('/products/import/csv', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  csvUpload.single('file')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message });
    if (!req.file) return res.status(400).json({ error: 'Please select a CSV file to import.' });

    const rows = parseCsvRows(req.file.buffer.toString('utf8'));
    if (rows.length < 2) return res.status(400).json({ error: 'CSV file must contain a header row and at least one product row.' });

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const idx = name => headers.indexOf(name);
    const nameI = idx('name');
    if (nameI < 0) return res.status(400).json({ error: 'CSV must include a "Name" column.' });

    const categories = getCategories();
    const catByName = new Map(categories.map(c => [c.name.toLowerCase(), c.id]));
    const defaultCatId = categories[0]?.id;

    let created = 0;
    let updated = 0;
    const errors = [];

    transaction(() => {
      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const get = col => {
          const i = idx(col);
          return i >= 0 ? String(cols[i] ?? '').trim() : '';
        };
        const name = get('name');
        if (!name) {
          errors.push(`Row ${r + 1}: missing product name`);
          continue;
        }
        const sku = get('sku');
        const catStr = get('category').toLowerCase();
        const categoryId = catByName.get(catStr) || defaultCatId;
        const collection = get('collection');
        const price = Math.max(0, Number(get('price')) || 0);
        const mrp = Math.max(0, Number(get('mrp')) || 0);
        const wtRaw = get('weight_grams');
        const wt = wtRaw === '' ? null : Number(wtRaw);
        const purity = get('purity') || '916 (22K) BIS Hallmarked';
        const stock = Math.max(0, parseInt(get('stock_qty') || '10', 10) || 0);
        const feat = ['1', 'true', 'yes'].includes(get('featured').toLowerCase()) ? 1 : 0;
        const pubRaw = get('published').toLowerCase();
        const pub = pubRaw === '' ? 1 : (['1', 'true', 'yes'].includes(pubRaw) ? 1 : 0);
        const desc = get('description');
        const catObj = categories.find(c => c.id === categoryId);
        const imgs = get('images').split('|').map(s => s.trim()).filter(Boolean);
        if (!imgs.length) imgs.push(defaultProductPlaceholder(catObj?.name || catStr, purity));

        const existing = sku ? db.prepare('SELECT id FROM products WHERE sku = ? LIMIT 1').get(sku) : null;
        if (existing) {
          db.prepare(`
            UPDATE products SET name=?, category_id=?, collection_name=?, price=?, mrp=?, weight_grams=?, purity=?, stock_qty=?, is_featured=?, is_published=?, description=?, featured_image=?, updated_at=datetime('now')
            WHERE id=?
          `).run(name, categoryId, collection, price, mrp, wt, purity, stock, feat, pub, desc, imgs[0], existing.id);
          db.prepare('DELETE FROM product_images WHERE product_id = ?').run(existing.id);
          const insImg = db.prepare('INSERT INTO product_images (product_id, image_url, is_featured, sort_order) VALUES (?, ?, ?, ?)');
          imgs.forEach((u, ix) => insImg.run(existing.id, u, ix === 0 ? 1 : 0, ix));
          updated++;
        } else {
          const info = db.prepare(`
            INSERT INTO products (sku, name, description, category_id, collection_name, price, mrp, weight_grams, purity, stock_qty, is_featured, is_published, featured_image)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(sku, name, desc, categoryId, collection, price, mrp, wt, purity, stock, feat, pub, imgs[0]);
          const pid = Number(info.lastInsertRowid);
          const insImg = db.prepare('INSERT INTO product_images (product_id, image_url, is_featured, sort_order) VALUES (?, ?, ?, ?)');
          imgs.forEach((u, ix) => insImg.run(pid, u, ix === 0 ? 1 : 0, ix));
          created++;
        }
      }
    });

    logActivity({ admin: req.admin, action: 'IMPORT_PRODUCTS_CSV', entityType: 'product', details: `Imported CSV: ${created} created, ${updated} updated`, ip: req.ip });
    res.json({ ok: true, created, updated, errors });
  });
});

router.post('/products/apply-file-prices', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const refPrices = { p0: 58400, p1: 49200, p2: 63800, p3: 72500, p4: 54900, p5: 46700, p6: 41300, p7: 52100, p12: 15650 };
  let updated = 0;
  transaction(() => {
    const stmt = db.prepare(`UPDATE products SET price = ?, updated_at = datetime('now') WHERE legacy_id = ?`);
    for (const [leg, pr] of Object.entries(refPrices)) {
      const info = stmt.run(pr, leg);
      updated += Number(info.changes || 0);
    }
  });
  logActivity({ admin: req.admin, action: 'APPLY_FILE_PRICES', entityType: 'product', details: `Applied existing file reference prices to ${updated} products`, ip: req.ip });
  res.json({ ok: true, updated });
});

router.patch('/products/bulk', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};

  // Mode A: inline array of price/stock updates [{ id, price, mrp, stock_qty }]
  if (Array.isArray(b.updates) && b.updates.length) {
    let count = 0;
    transaction(() => {
      const stmt = db.prepare(`
        UPDATE products SET price = ?, mrp = ?, stock_qty = ?, updated_at = datetime('now') WHERE id = ?
      `);
      for (const u of b.updates) {
        const p = findProductByAnyId(u.id);
        if (!p) continue;
        stmt.run(
          u.price !== undefined ? Math.max(0, Number(u.price) || 0) : p.price,
          u.mrp !== undefined ? Math.max(0, Number(u.mrp) || 0) : p.mrp,
          u.stock_qty !== undefined ? Math.max(0, parseInt(u.stock_qty, 10) || 0) : p.stock_qty,
          p.db_id
        );
        count++;
      }
    });
    logActivity({ admin: req.admin, action: 'BULK_PRICE_UPDATE', entityType: 'product', details: `Manually updated prices/stock for ${count} products`, ip: req.ip });
    return res.json({ ok: true, updated: count });
  }

  // Mode B: bulk edit selected IDs
  const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(Boolean) : [];
  if (!ids.length) return res.status(400).json({ error: 'Select at least one product.' });

  if (b.action === 'delete') {
    if (!['super_admin', 'manager'].includes(req.admin.role)) {
      return res.status(403).json({ error: 'Insufficient permissions to delete products.' });
    }
    transaction(() => {
      const del = db.prepare('DELETE FROM products WHERE id = ?');
      ids.forEach(id => del.run(id));
    });
    logActivity({ admin: req.admin, action: 'BULK_DELETE_PRODUCTS', entityType: 'product', details: `Deleted ${ids.length} products`, ip: req.ip });
    return res.json({ ok: true, deleted: ids.length });
  }

  const sets = [];
  const params = [];
  if (b.category_id !== undefined && b.category_id !== '') { sets.push('category_id = ?'); params.push(Number(b.category_id)); }
  if (b.collection_name !== undefined && b.collection_name !== '') { sets.push('collection_name = ?'); params.push(String(b.collection_name).trim()); }
  if (b.price !== undefined && b.price !== '') { sets.push('price = ?'); params.push(Math.max(0, Number(b.price) || 0)); }
  if (b.mrp !== undefined && b.mrp !== '') { sets.push('mrp = ?'); params.push(Math.max(0, Number(b.mrp) || 0)); }
  if (b.stock_qty !== undefined && b.stock_qty !== '') { sets.push('stock_qty = ?'); params.push(Math.max(0, parseInt(b.stock_qty, 10) || 0)); }
  if (b.style !== undefined && b.style !== '') { sets.push('style = ?'); params.push(String(b.style).trim()); }
  if (b.availability !== undefined && b.availability !== '') { sets.push('availability = ?'); params.push(String(b.availability).trim()); }
  if (b.is_published !== undefined && b.is_published !== '') { sets.push('is_published = ?'); params.push(b.is_published === true || b.is_published === '1' ? 1 : 0); }
  if (b.is_featured !== undefined && b.is_featured !== '') { sets.push('is_featured = ?'); params.push(b.is_featured === true || b.is_featured === '1' ? 1 : 0); }

  if (!sets.length) return res.status(400).json({ error: 'Specify at least one field to update.' });
  sets.push("updated_at = datetime('now')");

  transaction(() => {
    const stmt = db.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`);
    ids.forEach(id => stmt.run(...params, id));
  });
  logActivity({ admin: req.admin, action: 'BULK_EDIT_PRODUCTS', entityType: 'product', details: `Bulk updated ${ids.length} products`, ip: req.ip });
  res.json({ ok: true, updated: ids.length });
});

router.post('/products/:id/duplicate', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const copy = transaction(() => {
    const newSku = existing.sku ? `${existing.sku}-COPY-${crypto.randomBytes(2).toString('hex').toUpperCase()}` : '';
    const info = db.prepare(`
      INSERT INTO products (
        sku, name, description, category_id, collection_name,
        price, mrp, weight_grams, purity, stock_qty,
        is_featured, is_published, featured_image, meta_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      newSku,
      `${existing.name} (Copy)`,
      existing.description,
      existing.category_id,
      existing.collection_name,
      existing.price,
      existing.mrp,
      existing.weight_grams,
      existing.purity,
      existing.stock_qty,
      0,
      0,
      existing.featured_image,
      JSON.stringify(existing.meta || {})
    );
    const pid = Number(info.lastInsertRowid);
    const insImg = db.prepare('INSERT INTO product_images (product_id, image_url, is_featured, sort_order) VALUES (?, ?, ?, ?)');
    (existing.imgs || []).forEach((url, idx) => insImg.run(pid, url, url === existing.featured_image ? 1 : 0, idx));
    return findProductByAnyId(pid);
  });

  logActivity({ admin: req.admin, action: 'DUPLICATE_PRODUCT', entityType: 'product', entityId: copy.db_id, details: `Duplicated "${existing.name}"`, ip: req.ip });
  res.status(201).json({ product: copy });
});

router.put('/products/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const categoryId = parseInt(b.category_id ?? existing.category_id, 10);
  if (!name) return res.status(400).json({ error: 'Product name is required.' });

  const cat = db.prepare('SELECT id, name FROM categories WHERE id = ?').get(categoryId);
  if (!cat) return res.status(400).json({ error: 'Selected category does not exist.' });

  const placeholder = defaultProductPlaceholder(cat.name, b.purity ?? existing.purity);
  const images = Array.isArray(b.images) ? b.images.map(String).filter(Boolean) : existing.imgs.slice();
  const featuredImage = String(b.featured_image || images[0] || placeholder);
  if (!images.length) images.push(featuredImage);
  if (!images.includes(featuredImage)) images.unshift(featuredImage);

  const updated = transaction(() => {
    const nextStock = Math.max(0, parseInt(b.stock_qty ?? existing.stock_qty, 10) || 0);
    const prevStock = Number(existing.stock_qty ?? 0);
    const pricingMode = b.pricing_mode !== undefined
      ? (['auto', 'manual'].includes(String(b.pricing_mode).toLowerCase()) ? String(b.pricing_mode).toLowerCase() : existing.pricing_mode)
      : (existing.pricing_mode || 'manual');
    const makingType = b.making_charge_type !== undefined
      ? (['flat', 'percent', 'per_gram'].includes(String(b.making_charge_type).toLowerCase()) ? String(b.making_charge_type).toLowerCase() : existing.making_charge_type)
      : (existing.making_charge_type || 'flat');
    const netWt = b.net_weight_grams === '' || b.net_weight_grams === null
      ? null
      : Number(b.net_weight_grams ?? existing.net_weight_grams ?? existing.weight_grams);
    const variantsJson = Array.isArray(b.variants)
      ? JSON.stringify(b.variants)
      : (typeof b.variants_json === 'string' ? b.variants_json : JSON.stringify(existing.variants || []));
    const nextStyle = b.style !== undefined ? String(b.style).trim() : String(existing.style || existing.meta?.style || '');
    const nextAvail = b.availability !== undefined ? String(b.availability).trim() : String(existing.availability || existing.meta?.availability || (nextStock > 0 ? 'In Stock' : 'Out of Stock'));
    const nextMeta = { ...(existing.meta || {}), ...(b.meta && typeof b.meta === 'object' ? b.meta : {}) };
    if (b.style !== undefined) nextMeta.style = nextStyle;
    if (b.availability !== undefined) nextMeta.availability = nextAvail;

    db.prepare(`
      UPDATE products SET
        sku = ?, barcode = ?, name = ?, description = ?, category_id = ?, collection_name = ?,
        price = ?, mrp = ?, weight_grams = ?, net_weight_grams = ?, purity = ?, pricing_mode = ?,
        making_charge_type = ?, making_charge_value = ?, wastage_pct = ?, stone_charges = ?,
        discount_amount = ?, gst_pct = ?, variants_json = ?, low_stock_threshold = ?, stock_qty = ?,
        style = ?, availability = ?, is_featured = ?, is_published = ?, featured_image = ?, meta_json = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      String(b.sku ?? existing.sku).trim(),
      String(b.barcode ?? existing.barcode ?? '').trim(),
      name,
      String(b.description ?? existing.description),
      categoryId,
      String(b.collection_name ?? existing.collection_name).trim(),
      Math.max(0, Number(b.price ?? existing.base_price ?? existing.price) || 0),
      Math.max(0, Number(b.mrp ?? existing.mrp) || 0),
      b.weight_grams === '' || b.weight_grams === null ? null : Number(b.weight_grams ?? existing.weight_grams),
      netWt,
      String(b.purity ?? existing.purity).trim(),
      pricingMode,
      makingType,
      Math.max(0, Number(b.making_charge_value ?? existing.making_charge_value) || 0),
      Math.max(0, Number(b.wastage_pct ?? existing.wastage_pct) || 0),
      Math.max(0, Number(b.stone_charges ?? existing.stone_charges) || 0),
      Math.max(0, Number(b.discount_amount ?? existing.discount_amount) || 0),
      b.gst_pct === '' || b.gst_pct === null || b.gst_pct === undefined ? Number(existing.gst_pct ?? 3) : Math.max(0, Number(b.gst_pct)),
      variantsJson,
      Math.max(0, parseInt(b.low_stock_threshold ?? existing.low_stock_threshold ?? 2, 10) || 0),
      nextStock,
      nextStyle,
      nextAvail,
      b.is_featured !== undefined ? (b.is_featured ? 1 : 0) : (existing.is_featured ? 1 : 0),
      b.is_published !== undefined ? (b.is_published ? 1 : 0) : (existing.is_published ? 1 : 0),
      featuredImage,
      JSON.stringify(nextMeta),
      existing.db_id
    );

    if (nextStock !== prevStock) {
      db.prepare(`
        INSERT INTO stock_movements (product_id, product_name, sku, change_qty, previous_qty, new_qty, reason, reference_type, reference_id, created_by)
        VALUES (?, ?, ?, ?, ?, ?, 'admin_edit', 'product', ?, ?)
      `).run(existing.db_id, name, String(b.sku ?? existing.sku).trim(), nextStock - prevStock, prevStock, nextStock, String(existing.db_id), req.admin.name);
    }

    db.prepare('DELETE FROM product_images WHERE product_id = ?').run(existing.db_id);
    const insImg = db.prepare(`
      INSERT INTO product_images (product_id, image_url, is_featured, sort_order)
      VALUES (?, ?, ?, ?)
    `);
    images.forEach((url, idx) => {
      insImg.run(existing.db_id, url, url === featuredImage ? 1 : 0, idx);
    });

    return findProductByAnyId(existing.db_id);
  });

  logActivity({ admin: req.admin, action: 'UPDATE_PRODUCT', entityType: 'product', entityId: updated.db_id, details: `Updated "${updated.name}" (${inrText(updated.price)})`, ip: req.ip });
  res.json({ product: updated });
});

router.get('/products/:id/stock-movements', (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  const movements = db.prepare(`
    SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 100
  `).all(existing.db_id);
  res.json({ product: existing, movements });
});

router.post('/products/:id/stock-adjust', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  const delta = parseInt(req.body?.delta, 10);
  const reason = String(req.body?.reason || 'manual_adjustment').trim();
  if (!Number.isFinite(delta) || delta === 0) {
    return res.status(400).json({ error: 'Enter a non-zero quantity adjustment.' });
  }
  const prevStock = Number(existing.stock_qty ?? 0);
  const nextStock = Math.max(0, prevStock + delta);

  transaction(() => {
    db.prepare(`UPDATE products SET stock_qty = ?, updated_at = datetime('now') WHERE id = ?`).run(nextStock, existing.db_id);
    db.prepare(`
      INSERT INTO stock_movements (product_id, product_name, sku, change_qty, previous_qty, new_qty, reason, reference_type, reference_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'admin_adjust', ?, ?)
    `).run(existing.db_id, existing.name, existing.sku || '', nextStock - prevStock, prevStock, nextStock, reason, String(existing.db_id), req.admin.name);
  });

  logActivity({ admin: req.admin, action: 'ADJUST_STOCK', entityType: 'product', entityId: existing.db_id, details: `Stock ${prevStock} -> ${nextStock} (${reason})`, ip: req.ip });
  res.json({ ok: true, product: findProductByAnyId(existing.db_id) });
});

router.patch('/products/:id/publish', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  const nextVal = req.body?.is_published !== undefined ? (req.body.is_published ? 1 : 0) : (existing.is_published ? 0 : 1);
  db.prepare(`UPDATE products SET is_published = ?, updated_at = datetime('now') WHERE id = ?`).run(nextVal, existing.db_id);
  logActivity({ admin: req.admin, action: 'TOGGLE_PRODUCT_STATUS', entityType: 'product', entityId: existing.db_id, details: `${nextVal ? 'Published' : 'Unpublished'} "${existing.name}"`, ip: req.ip });
  res.json({ product: findProductByAnyId(existing.db_id) });
});

router.delete('/products/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const existing = findProductByAnyId(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Product not found.' });
  db.prepare('DELETE FROM products WHERE id = ?').run(existing.db_id);
  logActivity({ admin: req.admin, action: 'DELETE_PRODUCT', entityType: 'product', entityId: existing.db_id, details: `Deleted "${existing.name}"`, ip: req.ip });
  res.json({ ok: true });
});

// ---- Categories & Collections ----
router.get('/categories', (req, res) => {
  res.json({
    categories: getCategories({ activeOnly: false }),
    collections: getCollections({ activeOnly: false })
  });
});

router.post('/categories', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Category name is required.' });

  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM categories').get().m;
  const slug = slugify(b.slug || name);
  try {
    const info = db.prepare(`
      INSERT INTO categories (name, slug, description, banner_image, display_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      name,
      slug,
      String(b.description || '').trim(),
      String(b.banner_image || 'images/i5.jpg').trim(),
      b.display_order !== undefined ? parseInt(b.display_order, 10) || 0 : maxOrder + 1,
      b.is_active === false ? 0 : 1
    );
    const created = getCategories().find(c => c.id === Number(info.lastInsertRowid));
    res.status(201).json({ category: created });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'A category with this name already exists.' });
    }
    throw err;
  }
});

router.put('/categories/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found.' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  if (!name) return res.status(400).json({ error: 'Category name is required.' });

  try {
    db.prepare(`
      UPDATE categories
      SET name = ?, slug = ?, description = ?, banner_image = ?, display_order = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      name,
      slugify(b.slug || name),
      String(b.description ?? existing.description).trim(),
      String(b.banner_image ?? existing.banner_image).trim(),
      b.display_order !== undefined ? parseInt(b.display_order, 10) || 0 : existing.display_order,
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
      id
    );
    res.json({ category: getCategories().find(c => c.id === id) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Category name already exists.' });
    }
    throw err;
  }
});

router.patch('/categories/reorder', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const orderedIds = Array.isArray(req.body?.ordered_ids) ? req.body.ordered_ids : [];
  transaction(() => {
    const stmt = db.prepare(`UPDATE categories SET display_order = ?, updated_at = datetime('now') WHERE id = ?`);
    orderedIds.forEach((cid, idx) => stmt.run(idx + 1, Number(cid)));
  });
  res.json({ categories: getCategories() });
});

router.delete('/categories/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const count = db.prepare('SELECT COUNT(*) AS c FROM products WHERE category_id = ?').get(id).c;
  if (count > 0) {
    return res.status(409).json({ error: `Cannot delete category with ${count} assigned product(s). Move or delete those products first, or disable the category instead.` });
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

router.post('/collections', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Collection name is required.' });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM collections').get().m;
  try {
    const info = db.prepare('INSERT INTO collections (name, display_order, is_active) VALUES (?, ?, 1)').run(name, maxOrder + 1);
    res.status(201).json({ collection: db.prepare('SELECT * FROM collections WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'Collection already exists.' });
    throw err;
  }
});

router.delete('/collections/:id', requireRole('super_admin', 'manager'), (req, res) => {
  db.prepare('DELETE FROM collections WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ ok: true });
});

// ---- Gold & Silver Rate Management ----
router.get('/rates', (req, res) => {
  res.json({
    categories: getRateCategories({ activeOnly: false }),
    current: getLatestRate(),
    config: getRateApiConfig(),
    history: getRateHistory(50)
  });
});

router.post('/rates', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const categoryName = String(b.category_name || '').trim();
  const priceType = ['Gold', 'Silver', 'Custom'].includes(b.price_type) ? b.price_type : 'Gold';
  const pricePerGram = Number(b.price_per_gram);
  const status = b.status === 'Inactive' ? 'Inactive' : 'Active';

  if (categoryName.length < 2) return res.status(400).json({ error: 'Category name is required.' });
  if (!Number.isFinite(pricePerGram) || pricePerGram <= 0) {
    return res.status(400).json({ error: 'Price per gram must be greater than zero.' });
  }

  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM rate_categories').get().m;
  const displayOrder = b.display_order !== undefined && b.display_order !== '' ? parseInt(b.display_order, 10) || 0 : maxOrder + 1;
  const rawImg = String(b.image_url || '').trim();
  if (isSilverRateCategory(priceType, categoryName) && /coin-gold|coll-gold|about-gold|product-pending/i.test(rawImg)) {
    return res.status(400).json({ error: 'Gold images cannot be assigned to a Silver rate category.' });
  }
  const imageUrl = resolveRateImageUrl(rawImg, priceType, categoryName);

  try {
    const info = db.prepare(`
      INSERT INTO rate_categories (category_name, price_type, price_per_gram, status, display_order, image_url, source, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, datetime('now'))
    `).run(categoryName, priceType, pricePerGram, status, displayOrder, imageUrl, req.admin.name);
    const created = getRateCategoryById(Number(info.lastInsertRowid));
    const current = syncMetalRatesFromCategories(req.admin.name, 'manual', `Added rate category "${categoryName}"`);
    const prevCfg = getRateApiConfig();
    saveRateApiConfig({ ...prevCfg, manual_override: true, last_manual_update_at: new Date().toISOString() });
    logActivity({ admin: req.admin, action: 'CREATE_RATE_CATEGORY', entityType: 'rate_categories', entityId: created.id, details: `Added "${categoryName}" (${priceType}) at ${inrText(pricePerGram)}/g [${status}]`, ip: req.ip });
    res.status(201).json({
      rate: created,
      categories: getRateCategories({ activeOnly: false }),
      current,
      history: getRateHistory(50)
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: `Rate category "${categoryName}" already exists.` });
    }
    throw err;
  }
});

router.patch('/rates/reorder', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const orderedIds = Array.isArray(req.body?.ordered_ids) ? req.body.ordered_ids : [];
  if (!orderedIds.length) return res.status(400).json({ error: 'ordered_ids array is required.' });
  transaction(() => {
    const stmt = db.prepare(`UPDATE rate_categories SET display_order = ? WHERE id = ?`);
    orderedIds.forEach((cid, idx) => stmt.run(idx + 1, Number(cid)));
  });
  logActivity({ admin: req.admin, action: 'REORDER_RATE_CATEGORIES', entityType: 'rate_categories', details: `Reordered ${orderedIds.length} rate categories`, ip: req.ip });
  res.json({ categories: getRateCategories({ activeOnly: false }) });
});

router.post('/rates/manual', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const latest = getLatestRate();

  let g24 = Number(b.gold_24k);
  let g22 = Number(b.gold_22k);
  if ((!g24 || g24 <= 0) && g22 > 0) g24 = Math.round(g22 * (24 / 22));
  if ((!g22 || g22 <= 0) && g24 > 0) g22 = Math.round(g24 * (22 / 24));

  if (!g24 || g24 <= 0 || !g22 || g22 <= 0) {
    return res.status(400).json({ error: 'Valid 24K and 22K gold rates are required.' });
  }

  const g18 = Number(b.gold_18k) > 0 ? Number(b.gold_18k) : Math.round(g24 * 0.75);
  const g14 = Number(b.gold_14k) > 0 ? Number(b.gold_14k) : Math.round(g24 * (14 / 24));
  const g9 = Number(b.gold_9k) > 0 ? Number(b.gold_9k) : Math.round(g24 * (9 / 24));
  const silver1g = Number(b.silver_1g);
  if (!silver1g || silver1g <= 0) {
    return res.status(400).json({ error: 'Valid silver rate per gram is required.' });
  }

  const goldCoin = Number(b.gold_coin_1g) > 0 ? Number(b.gold_coin_1g) : g24;
  const silverCoin = Number(b.silver_coin_1g) > 0 ? Number(b.silver_coin_1g) : silver1g;
  const goldUplift = b.gold_uplift_pct !== undefined ? Number(b.gold_uplift_pct) : (latest?.gold_uplift_pct ?? 15.3);
  const silverUplift = b.silver_uplift_pct !== undefined ? Number(b.silver_uplift_pct) : (latest?.silver_uplift_pct ?? 18.6);

  const info = db.prepare(`
    INSERT INTO metal_rates (
      gold_24k, gold_22k, gold_18k, gold_14k, gold_9k,
      silver_1g, gold_coin_1g, silver_coin_1g,
      gold_uplift_pct, silver_uplift_pct, source, notes, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)
  `).run(
    g24, g22, g18, g14, g9,
    silver1g, goldCoin, silverCoin,
    goldUplift, silverUplift,
    String(b.notes || 'Manual counter rate update').trim(),
    req.admin.name
  );

  const rate = db.prepare('SELECT * FROM metal_rates WHERE id = ?').get(Number(info.lastInsertRowid));
  syncCategoriesFromMetalRate(rate, req.admin.name, 'manual');
  const prevCfg = getRateApiConfig();
  const nextManualOverride = b.manual_override === false ? false : true;
  const nextCfg = {
    ...prevCfg,
    manual_override: nextManualOverride,
    last_manual_update_at: new Date().toISOString()
  };
  saveRateApiConfig(nextCfg);
  logActivity({ admin: req.admin, action: 'UPDATE_RATES', entityType: 'metal_rates', entityId: rate.id, details: `Manual rate update: 22K=${inrText(g22)}/g, Silver=${inrText(silver1g)}/g (manual_override=${nextManualOverride})`, ip: req.ip });
  res.status(201).json({ rate, categories: getRateCategories({ activeOnly: false }), config: nextCfg, history: getRateHistory(50) });
});

router.post('/rates/api-config', requireRole('super_admin', 'manager'), (req, res) => {
  const prev = getRateApiConfig();
  const nextCfg = {
    ...prev,
    api_enabled: req.body?.api_enabled !== undefined ? !!req.body.api_enabled : prev.api_enabled,
    auto_sync: req.body?.auto_sync !== undefined ? !!req.body.auto_sync : prev.auto_sync,
    manual_override: req.body?.manual_override !== undefined ? !!req.body.manual_override : !!prev.manual_override,
    provider: String(req.body?.provider ?? prev.provider),
    gold_uplift_pct: req.body?.gold_uplift_pct !== undefined ? Number(req.body.gold_uplift_pct) : prev.gold_uplift_pct,
    silver_uplift_pct: req.body?.silver_uplift_pct !== undefined ? Number(req.body.silver_uplift_pct) : prev.silver_uplift_pct
  };
  saveRateApiConfig(nextCfg);
  logActivity({ admin: req.admin, action: 'UPDATE_RATE_CONFIG', entityType: 'metal_rates', details: `API=${nextCfg.api_enabled}, AutoSync=${nextCfg.auto_sync}, ManualOverride=${nextCfg.manual_override}, Uplift=${nextCfg.gold_uplift_pct}%`, ip: req.ip });
  res.json({ config: nextCfg });
});

router.post('/rates/sync', requireRole('super_admin', 'manager', 'editor'), async (req, res) => {
  const force = req.body?.force !== false;
  const result = await syncLiveRatesFromApi(req.admin.name, { force });
  if (!result.ok) {
    return res.status(result.skipped ? 409 : 502).json({ error: result.error, config: getRateApiConfig() });
  }
  logActivity({ admin: req.admin, action: 'SYNC_RATES_API', entityType: 'metal_rates', entityId: result.rate.id, details: `Synced live rates from API: 22K=${inrText(result.rate.gold_22k)}/g`, ip: req.ip });
  res.json({ ok: true, rate: result.rate, categories: getRateCategories({ activeOnly: false }), config: getRateApiConfig(), history: getRateHistory(50) });
});

router.get('/rates/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Invalid rate category ID.' });
  const rate = getRateCategoryById(id);
  if (!rate) return res.status(404).json({ error: 'Rate category not found.' });
  res.json({ rate });
});

const handleUpdateRateCategory = (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = getRateCategoryById(id);
  if (!existing) return res.status(404).json({ error: 'Rate category not found.' });

  const b = req.body || {};
  const categoryName = String(b.category_name ?? existing.category_name).trim();
  const priceType = b.price_type && ['Gold', 'Silver', 'Custom'].includes(b.price_type) ? b.price_type : existing.price_type;
  const pricePerGram = b.price_per_gram !== undefined ? Number(b.price_per_gram) : Number(existing.price_per_gram);
  const status = b.status && ['Active', 'Inactive'].includes(b.status) ? b.status : existing.status;
  const displayOrder = b.display_order !== undefined ? (parseInt(b.display_order, 10) || 0) : existing.display_order;

  if (categoryName.length < 2) return res.status(400).json({ error: 'Category name is required.' });
  if (!Number.isFinite(pricePerGram) || pricePerGram <= 0) {
    return res.status(400).json({ error: 'Price per gram must be greater than zero.' });
  }

  const rawImg = b.image_url !== undefined ? String(b.image_url || '').trim() : existing.image_url;
  if (b.image_url !== undefined && isSilverRateCategory(priceType, categoryName) && /coin-gold|coll-gold|about-gold|product-pending/i.test(rawImg)) {
    return res.status(400).json({ error: 'Gold images cannot be assigned to a Silver rate category.' });
  }
  const imageUrl = resolveRateImageUrl(rawImg, priceType, categoryName);

  try {
    db.prepare(`
      UPDATE rate_categories
      SET category_name = ?, price_type = ?, price_per_gram = ?, status = ?, display_order = ?, image_url = ?,
          source = 'manual', updated_by = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(categoryName, priceType, pricePerGram, status, displayOrder, imageUrl, req.admin.name, id);
    const updated = getRateCategoryById(id);
    const current = syncMetalRatesFromCategories(req.admin.name, 'manual', `Updated "${categoryName}" to Rs. ${pricePerGram}/g (${status})`);
    const prevCfg = getRateApiConfig();
    const nextCfg = { ...prevCfg, manual_override: true, last_manual_update_at: new Date().toISOString() };
    saveRateApiConfig(nextCfg);
    logActivity({ admin: req.admin, action: 'UPDATE_RATE_CATEGORY', entityType: 'rate_categories', entityId: id, details: `Updated "${categoryName}" = ${inrText(pricePerGram)}/g [${status}]`, ip: req.ip });
    res.json({
      rate: updated,
      categories: getRateCategories({ activeOnly: false }),
      current,
      config: nextCfg,
      history: getRateHistory(50)
    });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: `Rate category "${categoryName}" already exists.` });
    }
    throw err;
  }
};

router.put('/rates/:id', requireRole('super_admin', 'manager', 'editor'), handleUpdateRateCategory);
router.patch('/rates/:id', requireRole('super_admin', 'manager', 'editor'), handleUpdateRateCategory);

router.delete('/rates/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = getRateCategoryById(id);
  if (!existing) return res.status(404).json({ error: 'Rate category not found.' });

  db.prepare('DELETE FROM rate_categories WHERE id = ?').run(id);
  const current = syncMetalRatesFromCategories(req.admin.name, 'manual', `Deleted rate category "${existing.category_name}"`);
  logActivity({ admin: req.admin, action: 'DELETE_RATE_CATEGORY', entityType: 'rate_categories', entityId: id, details: `Deleted rate category "${existing.category_name}"`, ip: req.ip });
  res.json({
    ok: true,
    categories: getRateCategories({ activeOnly: false }),
    current,
    history: getRateHistory(50)
  });
});

// ---- Order Management ----
router.get('/orders', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) {
    where.push('o.order_status = ?');
    params.push(req.query.status);
  }
  if (req.query.payment_status) {
    where.push('o.payment_status = ?');
    params.push(req.query.payment_status);
  }
  if (req.query.from) {
    where.push("date(o.created_at, 'localtime') >= date(?)");
    params.push(req.query.from);
  }
  if (req.query.to) {
    where.push("date(o.created_at, 'localtime') <= date(?)");
    params.push(req.query.to);
  }
  if (req.query.search) {
    where.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR o.customer_email LIKE ?)');
    const q = `%${String(req.query.search).trim()}%`;
    params.push(q, q, q, q);
  }

  const orders = db.prepare(`
    SELECT o.*,
           (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
           (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS total_units
    FROM orders o
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY o.id DESC
  `).all(...params);

  res.json({ orders });
});

router.get('/orders/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(id);
  const timeline = db.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(id);
  const customer = db.prepare('SELECT id, name, email, phone, address, created_at FROM customers WHERE id = ?').get(order.customer_id);
  res.json({ order: { ...order, items, timeline }, customer });
});

router.patch('/orders/:id', requireRole('super_admin', 'manager', 'editor'), async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found.' });

  const allowedOrder = [
    'Pending', 'New', 'Confirmed', 'Processing', 'Packed',
    'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded'
  ];
  const allowedPay = ['Pending', 'Paid', 'Failed', 'Partially Refunded', 'Refunded'];

  const b = req.body || {};
  const nextStatus = b.order_status || existing.order_status;
  const nextPay = b.payment_status || existing.payment_status;
  const nextNotes = b.notes !== undefined ? String(b.notes) : existing.notes;
  const courierName = b.courier_name !== undefined ? String(b.courier_name).trim() : (existing.courier_name || '');
  const trackingId = b.tracking_id !== undefined ? String(b.tracking_id).trim() : (existing.tracking_id || '');
  const trackingUrl = b.tracking_url !== undefined ? String(b.tracking_url).trim() : (existing.tracking_url || '');
  const returnStatus = b.return_status !== undefined ? String(b.return_status).trim() : (existing.return_status || '');
  const returnReason = b.return_reason !== undefined ? String(b.return_reason).trim() : (existing.return_reason || '');

  if (!allowedOrder.includes(nextStatus)) return res.status(400).json({ error: 'Invalid order status.' });
  if (!allowedPay.includes(nextPay)) return res.status(400).json({ error: 'Invalid payment status.' });

  // Prevent marking an unverified online Razorpay order as Paid manually without payment reference
  if (
    existing.payment_gateway === 'razorpay' &&
    nextPay === 'Paid' &&
    existing.payment_status !== 'Paid' &&
    !existing.razorpay_payment_id &&
    !b.razorpay_payment_id
  ) {
    return res.status(400).json({ error: 'Online Razorpay orders cannot be marked Paid until payment verification completes.' });
  }

  const shouldRestock =
    !existing.restocked &&
    (nextStatus === 'Cancelled' || nextStatus === 'Returned') &&
    b.restock !== false;

  const updated = transaction(() => {
    let didRestock = Number(existing.restocked || 0);
    if (shouldRestock) {
      const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(id);
      const restock = db.prepare(`
        UPDATE products SET stock_qty = stock_qty + ?, sales_count = MAX(0, sales_count - ?), updated_at = datetime('now')
        WHERE id = ?
      `);
      const insMove = db.prepare(`
        INSERT INTO stock_movements (product_id, product_name, sku, change_qty, previous_qty, new_qty, reason, reference_type, reference_id, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'order', ?, ?)
      `);
      for (const it of items) {
        if (!it.product_id) continue;
        const pBefore = db.prepare('SELECT stock_qty, name, sku FROM products WHERE id = ?').get(it.product_id);
        const prevQty = Number(pBefore?.stock_qty ?? 0);
        restock.run(it.quantity, it.quantity, it.product_id);
        insMove.run(
          it.product_id,
          pBefore?.name || '',
          pBefore?.sku || '',
          Number(it.quantity),
          prevQty,
          prevQty + Number(it.quantity),
          nextStatus === 'Returned' ? 'order_returned_restock' : 'order_cancelled_restock',
          String(id),
          req.admin.name
        );
      }
      didRestock = 1;
    }

    const shippedAt = nextStatus === 'Shipped' && !existing.shipped_at ? new Date().toISOString() : (existing.shipped_at || null);
    const deliveredAt = nextStatus === 'Delivered' && !existing.delivered_at ? new Date().toISOString() : (existing.delivered_at || null);
    const returnedAt = nextStatus === 'Returned' && !existing.returned_at ? new Date().toISOString() : (existing.returned_at || null);

    db.prepare(`
      UPDATE orders
      SET order_status = ?, payment_status = ?, notes = ?,
          courier_name = ?, tracking_id = ?, tracking_url = ?,
          shipped_at = ?, delivered_at = ?, returned_at = ?,
          return_status = ?, return_reason = ?, restocked = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      nextStatus, nextPay, nextNotes,
      courierName, trackingId, trackingUrl,
      shippedAt, deliveredAt, returnedAt,
      nextStatus === 'Returned' && !returnStatus ? 'Returned' : returnStatus,
      returnReason,
      didRestock,
      id
    );

    if (
      nextStatus !== existing.order_status ||
      nextPay !== existing.payment_status ||
      trackingId !== (existing.tracking_id || '') ||
      b.history_note
    ) {
      db.prepare(`
        INSERT INTO order_status_history (order_id, status, note, changed_by)
        VALUES (?, ?, ?, ?)
      `).run(
        id,
        nextStatus,
        String(b.history_note || b.notes || `${nextPay} — ${trackingId ? `Tracking: ${courierName} ${trackingId}` : `Updated by ${req.admin.name}`}`).trim(),
        req.admin.name
      );
    }

    const ord = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    ord.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(id);
    ord.timeline = db.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(id);
    return ord;
  });

  if (nextStatus !== existing.order_status && !b.skip_email) {
    try {
      await sendOrderLifecycleEmail(updated, updated.items, `status_${nextStatus}`, {
        attachInvoice: nextStatus === 'Delivered'
      });
    } catch (emailErr) {
      console.warn('Order status email warning:', emailErr.message);
    }
  }

  logActivity({ admin: req.admin, action: 'UPDATE_ORDER', entityType: 'order', entityId: id, details: `Order ${existing.order_number} -> Status: ${nextStatus}, Payment: ${nextPay}`, ip: req.ip });
  res.json({ order: updated });
});

router.get('/orders/:id/invoice.pdf', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });

  if (!order.invoice_number) {
    const inv = generateNextInvoiceNumber(order.id);
    db.prepare(`UPDATE orders SET invoice_number = ?, invoice_generated_at = datetime('now') WHERE id = ?`).run(inv, order.id);
    order.invoice_number = inv;
    order.invoice_generated_at = new Date().toISOString();
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(id);
  const storeSettings = getStoreSettings();
  try {
    const pdfBuf = await generateInvoicePdfBuffer(order, items, storeSettings);
    const fname = String(order.invoice_number || order.order_number).replace(/[^a-zA-Z0-9_-]/g, '_');
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${fname}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    console.error('Admin invoice PDF error:', err);
    res.status(500).json({ error: 'Failed to generate invoice PDF.' });
  }
});

router.get('/orders/:id/packing-slip.pdf', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(id);
  const storeSettings = getStoreSettings();
  try {
    const pdfBuf = await generatePackingSlipPdfBuffer(order, items, storeSettings);
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="packing-slip-${order.order_number}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate packing slip PDF.' });
  }
});

router.post('/orders/invoices/bulk.pdf', async (req, res) => {
  const ids = Array.isArray(req.body?.order_ids) ? req.body.order_ids.map(Number).filter(Boolean) : [];
  if (!ids.length) return res.status(400).json({ error: 'Select at least one order for bulk invoice export.' });

  const ordersWithItems = [];
  for (const oid of ids.slice(0, 100)) {
    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(oid);
    if (!order) continue;
    if (!order.invoice_number) {
      const inv = generateNextInvoiceNumber(order.id);
      db.prepare(`UPDATE orders SET invoice_number = ?, invoice_generated_at = datetime('now') WHERE id = ?`).run(inv, order.id);
      order.invoice_number = inv;
      order.invoice_generated_at = new Date().toISOString();
    }
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(order.id);
    ordersWithItems.push({ order, items });
  }
  if (!ordersWithItems.length) return res.status(404).json({ error: 'No matching orders found.' });

  try {
    const pdfBuf = await generateBulkInvoicesPdfBuffer(ordersWithItems, getStoreSettings());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="shreedevi-invoices-${new Date().toISOString().slice(0, 10)}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate bulk invoice PDF.' });
  }
});

// ---- Customer Management ----
router.get('/customers', (req, res) => {
  const q = req.query.search ? `%${String(req.query.search).trim()}%` : null;
  const customers = db.prepare(`
    SELECT c.id, c.name, c.email, c.phone, c.address, c.created_at,
           COUNT(o.id) AS order_count,
           COALESCE(SUM(CASE WHEN o.order_status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_spent,
           MAX(o.created_at) AS last_order_at
    FROM customers c
    LEFT JOIN orders o ON o.customer_id = c.id
    ${q ? 'WHERE c.name LIKE ? OR c.email LIKE ? OR c.phone LIKE ? OR c.address LIKE ?' : ''}
    GROUP BY c.id
    ORDER BY total_spent DESC, c.id DESC
  `).all(...(q ? [q, q, q, q] : []));

  res.json({ customers });
});

router.get('/customers/:id', (req, res) => {
  const id = parseInt(req.params.id, 10);
  const customer = db.prepare(`
    SELECT id, name, email, phone, address, created_at, updated_at
    FROM customers WHERE id = ?
  `).get(id);
  if (!customer) return res.status(404).json({ error: 'Customer not found.' });

  const orders = db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC').all(id);
  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const enrichedOrders = orders.map(o => ({ ...o, items: itemsStmt.all(o.id) }));
  const totalSpent = orders
    .filter(o => o.order_status !== 'Cancelled')
    .reduce((acc, o) => acc + Number(o.total_amount || 0), 0);

  res.json({
    customer: { ...customer, order_count: orders.length, total_spent: totalSpent },
    orders: enrichedOrders
  });
});

// ---- Website Content Management ----
router.get('/content', (req, res) => {
  res.json({ content: getAllWebsiteContent() });
});

router.put('/content', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const allowedKeys = new Set([
    'strip_text',
    'hero_banners',
    'promo_banners',
    'about_content',
    'contact_details',
    'whatsapp_numbers',
    'contact_numbers',
    'contact_emails',
    'social_links',
    'footer_content',
    'header_config',
    'footer_config',
    'appearance_settings',
    'seo_settings',
    'product_price_settings',
    'product_detail_visibility',
    'videos',
    'featured_product_ids'
  ]);

  transaction(() => {
    for (const [k, v] of Object.entries(b)) {
      if (allowedKeys.has(k)) {
        if (k === 'social_links' && v && typeof v === 'object') {
          const prev = getAllWebsiteContent().social_links || {};
          const merged = {
            ...prev,
            ...v
          };
          for (const plat of ['instagram', 'facebook', 'whatsapp', 'youtube']) {
            if (v[plat] !== undefined) merged[plat] = String(v[plat] || '').trim();
            const enKey = `${plat}_enabled`;
            if (v[enKey] !== undefined) merged[enKey] = Boolean(v[enKey]);
            else if (merged[enKey] === undefined) merged[enKey] = Boolean(merged[plat]);
          }
          setWebsiteContent(k, merged);
        } else if (k === 'product_detail_visibility' && v && typeof v === 'object') {
          const prev = getAllWebsiteContent().product_detail_visibility || {};
          const mergedByCat = { ...(prev.by_category || {}) };
          if (v.by_category && typeof v.by_category === 'object') {
            for (const [cid, cfg] of Object.entries(v.by_category)) {
              if (!cfg || typeof cfg !== 'object') continue;
              const prevCat = mergedByCat[String(cid)] || { stock: false, gram: true };
              mergedByCat[String(cid)] = {
                stock: cfg.stock !== undefined ? Boolean(cfg.stock) : Boolean(prevCat.stock),
                gram: cfg.gram !== undefined ? Boolean(cfg.gram) : Boolean(prevCat.gram)
              };
            }
          }
          setWebsiteContent(k, {
            category: v.category !== undefined ? Boolean(v.category) : Boolean(prev.category),
            purity: v.purity !== undefined ? Boolean(v.purity) : Boolean(prev.purity),
            sku: v.sku !== undefined ? Boolean(v.sku) : Boolean(prev.sku),
            style: v.style !== undefined ? Boolean(v.style) : Boolean(prev.style),
            by_category: mergedByCat
          });
        } else if (k === 'header_config' && v && typeof v === 'object') {
          const prev = getAllWebsiteContent().header_config || {};
          setWebsiteContent(k, { ...prev, ...v });
        } else {
          setWebsiteContent(k, v);
        }
      }
    }
    // Keep contact_details synced with primary WhatsApp / phone / email entries when updated
    const currentContent = getAllWebsiteContent();
    const cDet = { ...(currentContent.contact_details || {}) };
    let detChanged = false;
    if (Array.isArray(b.whatsapp_numbers)) {
      const primWa = b.whatsapp_numbers.find(w => w.is_primary && w.is_active !== false) || b.whatsapp_numbers.find(w => w.is_active !== false);
      if (primWa) {
        cDet.whatsapp = String(primWa.number || '').replace(/\D/g, '');
        detChanged = true;
      }
    }
    if (Array.isArray(b.contact_numbers)) {
      const normalizedPhones = b.contact_numbers
        .filter(p => p && (String(p.display || '').trim() || String(p.dial || '').trim() || String(p.label || '').trim()))
        .map((p, idx) => ({
          id: String(p.id || `ph${Date.now()}_${idx}`),
          label: String(p.label || '').trim(),
          display: String(p.display || p.dial || '').trim(),
          dial: String(p.dial || p.display || '').trim(),
          is_primary: Boolean(p.is_primary),
          is_active: p.is_active !== false
        }));
      setWebsiteContent('contact_numbers', normalizedPhones);
      const primPh = normalizedPhones.find(p => p.is_primary && p.is_active) || normalizedPhones.find(p => p.is_active) || null;
      cDet.phone_display = primPh ? primPh.display : '';
      cDet.phone_raw = primPh ? String(primPh.dial || primPh.display || '').replace(/^\+?91/, '').replace(/\D/g, '') : '';
      detChanged = true;
    }
    if (Array.isArray(b.contact_emails)) {
      const primEm = b.contact_emails.find(e => e.is_primary && e.is_active !== false) || b.contact_emails.find(e => e.is_active !== false);
      if (primEm) {
        cDet.email = primEm.email;
        detChanged = true;
      }
    }
    if (detChanged) {
      setWebsiteContent('contact_details', cDet);
    }
    // Sync featured_product_ids if provided
    if (Array.isArray(b.featured_product_ids)) {
      const idSet = new Set(b.featured_product_ids.map(String));
      const all = db.prepare('SELECT id, legacy_id FROM products').all();
      const upd = db.prepare(`UPDATE products SET is_featured = ?, updated_at = datetime('now') WHERE id = ?`);
      for (const p of all) {
        const match = idSet.has(String(p.id)) || (p.legacy_id && idSet.has(p.legacy_id));
        upd.run(match ? 1 : 0, p.id);
      }
    }
  });

  const keysUpdated = Object.keys(b).filter(k => allowedKeys.has(k)).join(', ');
  logActivity({ admin: req.admin, action: 'UPDATE_CONTENT', entityType: 'content', details: `Updated website settings (${keysUpdated})`, ip: req.ip });
  res.json({ ok: true, content: getAllWebsiteContent() });
});

// ---- Custom CSS Management ----
router.get('/custom-css', (req, res) => {
  const content = getAllWebsiteContent();
  const cfg = content.custom_css_settings || {};
  res.json({
    custom_css: {
      css: String(cfg.css || ''),
      enabled: Boolean(cfg.enabled),
      updated_at: cfg.updated_at || '',
      updated_by: cfg.updated_by || ''
    }
  });
});

router.put('/custom-css', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const existing = getAllWebsiteContent().custom_css_settings || {};
  const nextCss = b.css !== undefined ? sanitizeCustomCss(b.css) : sanitizeCustomCss(existing.css || '');
  const nextEnabled = b.enabled !== undefined ? Boolean(b.enabled) : Boolean(existing.enabled);
  const saved = {
    css: nextCss,
    enabled: nextEnabled,
    updated_at: new Date().toISOString(),
    updated_by: req.admin?.email || req.admin?.name || 'Admin'
  };
  setWebsiteContent('custom_css_settings', saved);
  logActivity({
    admin: req.admin,
    action: 'UPDATE_CUSTOM_CSS',
    entityType: 'custom_css',
    details: `Custom CSS ${saved.enabled ? 'enabled' : 'disabled'} (${saved.css.length} chars)`,
    ip: req.ip
  });
  res.json({ ok: true, custom_css: saved });
});

router.delete('/custom-css', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const saved = {
    css: '',
    enabled: false,
    updated_at: new Date().toISOString(),
    updated_by: req.admin?.email || req.admin?.name || 'Admin'
  };
  setWebsiteContent('custom_css_settings', saved);
  logActivity({
    admin: req.admin,
    action: 'CLEAR_CUSTOM_CSS',
    entityType: 'custom_css',
    details: 'Cleared Custom CSS settings',
    ip: req.ip
  });
  res.json({ ok: true, custom_css: saved });
});

// ---- Menu Management ----
router.get('/menus', (req, res) => {
  res.json({
    menus: getNavMenus({ visibleOnly: false }),
    flat: db.prepare('SELECT * FROM nav_menus ORDER BY parent_id ASC, display_order ASC, id ASC').all()
  });
});

function hasDuplicateMenuLabel(parentId, label, excludeId = 0) {
  const hit = db.prepare(`
    SELECT id FROM nav_menus
    WHERE COALESCE(parent_id, 0) = COALESCE(?, 0)
      AND LOWER(TRIM(label)) = LOWER(TRIM(?))
      AND id != ?
    LIMIT 1
  `).get(parentId ? Number(parentId) : null, label, Number(excludeId) || 0);
  return Boolean(hit);
}

function isDescendantMenu(candidateParentId, menuId) {
  let cur = candidateParentId ? Number(candidateParentId) : null;
  let depth = 0;
  while (cur && depth < 12) {
    if (cur === menuId) return true;
    const row = db.prepare('SELECT parent_id FROM nav_menus WHERE id = ?').get(cur);
    cur = row?.parent_id || null;
    depth++;
  }
  return false;
}

router.post('/menus', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const label = String(b.label || '').trim();
  const url = String(b.url || '#/').trim();
  const parentId = b.parent_id ? Number(b.parent_id) : null;
  if (!label) return res.status(400).json({ error: 'Menu label is required.' });
  if (hasDuplicateMenuLabel(parentId, label)) {
    return res.status(409).json({ error: `Duplicate menu entry: "${label}" already exists under this parent.` });
  }

  const maxOrder = db.prepare(`
    SELECT COALESCE(MAX(display_order), 0) AS m FROM nav_menus WHERE ${parentId ? 'parent_id = ?' : 'parent_id IS NULL'}
  `).get(...(parentId ? [parentId] : [])).m;

  const info = db.prepare(`
    INSERT INTO nav_menus (parent_id, label, url, menu_type, group_title, icon, display_order, is_visible, open_in_new_tab)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    parentId,
    label,
    url,
    String(b.menu_type || 'link'),
    String(b.group_title || '').trim(),
    String(b.icon || '').trim(),
    b.display_order !== undefined && b.display_order !== '' ? Number(b.display_order) : maxOrder + 1,
    b.is_visible === false ? 0 : 1,
    b.open_in_new_tab ? 1 : 0
  );

  const id = Number(info.lastInsertRowid);
  logActivity({ admin: req.admin, action: 'CREATE_MENU', entityType: 'nav_menu', entityId: id, details: `Added menu "${label}"`, ip: req.ip });
  res.status(201).json({ menu: db.prepare('SELECT * FROM nav_menus WHERE id = ?').get(id), menus: getNavMenus() });
});

router.put('/menus/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM nav_menus WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Menu item not found.' });

  const b = req.body || {};
  const label = String(b.label ?? existing.label).trim();
  if (!label) return res.status(400).json({ error: 'Menu label is required.' });

  const nextParentId = b.parent_id !== undefined ? (b.parent_id ? Number(b.parent_id) : null) : existing.parent_id;
  if (nextParentId && isDescendantMenu(nextParentId, id)) {
    return res.status(400).json({ error: 'A menu item cannot be placed inside itself or its own submenu.' });
  }
  if (hasDuplicateMenuLabel(nextParentId, label, id)) {
    return res.status(409).json({ error: `Duplicate menu entry: "${label}" already exists under this parent.` });
  }

  db.prepare(`
    UPDATE nav_menus
    SET parent_id = ?, label = ?, url = ?, menu_type = ?, group_title = ?, icon = ?, display_order = ?, is_visible = ?, open_in_new_tab = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nextParentId,
    label,
    String(b.url ?? existing.url).trim(),
    String(b.menu_type ?? existing.menu_type),
    String(b.group_title ?? existing.group_title).trim(),
    String(b.icon ?? existing.icon ?? '').trim(),
    b.display_order !== undefined && b.display_order !== '' ? Number(b.display_order) : existing.display_order,
    b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : existing.is_visible,
    b.open_in_new_tab !== undefined ? (b.open_in_new_tab ? 1 : 0) : existing.open_in_new_tab,
    id
  );
  logActivity({ admin: req.admin, action: 'UPDATE_MENU', entityType: 'nav_menu', entityId: id, details: `Updated menu "${label}"`, ip: req.ip });
  res.json({ menu: db.prepare('SELECT * FROM nav_menus WHERE id = ?').get(id), menus: getNavMenus() });
});

router.patch('/menus/reorder', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const orderedIds = Array.isArray(req.body?.ordered_ids) ? req.body.ordered_ids : [];
  transaction(() => {
    const stmt = db.prepare(`UPDATE nav_menus SET display_order = ?, updated_at = datetime('now') WHERE id = ?`);
    orderedIds.forEach((mid, idx) => stmt.run(idx + 1, Number(mid)));
  });
  logActivity({ admin: req.admin, action: 'REORDER_MENUS', entityType: 'nav_menu', details: 'Reordered navigation menus', ip: req.ip });
  res.json({ menus: getNavMenus() });
});

router.delete('/menus/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM nav_menus WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Menu item not found.' });
  db.prepare('DELETE FROM nav_menus WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_MENU', entityType: 'nav_menu', entityId: id, details: `Deleted menu "${existing.label}"`, ip: req.ip });
  res.json({ ok: true, menus: getNavMenus() });
});

// ---- Dynamic Button Link Management ----
router.get('/button-links', (req, res) => {
  res.json({ button_links: getButtonLinks({ enabledOnly: false }) });
});

router.post('/button-links', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const pageName = String(b.page_name || '').trim() || 'Home';
  const buttonName = String(b.button_name || '').trim();
  const buttonUrl = String(b.button_url || '#/').trim();
  const linkTarget = b.link_target === '_blank' ? '_blank' : '_self';
  const isEnabled = b.is_enabled === false ? 0 : 1;
  if (!buttonName) return res.status(400).json({ error: 'Button name is required.' });
  const rawKey = String(b.button_key || `${pageName}_${buttonName}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const buttonKey = rawKey || `btn_${Date.now()}`;
  const exists = db.prepare('SELECT id FROM button_links WHERE button_key = ?').get(buttonKey);
  const finalKey = exists ? `${buttonKey}_${Date.now().toString().slice(-4)}` : buttonKey;
  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM button_links WHERE page_name = ?').get(pageName).m;

  const info = db.prepare(`
    INSERT INTO button_links (button_key, page_name, button_name, button_url, link_target, is_enabled, display_order, is_system)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0)
  `).run(finalKey, pageName, buttonName, buttonUrl, linkTarget, isEnabled, maxOrder + 1);

  const created = db.prepare('SELECT * FROM button_links WHERE id = ?').get(Number(info.lastInsertRowid));
  logActivity({ admin: req.admin, action: 'CREATE_BUTTON_LINK', entityType: 'button_link', entityId: created.id, details: `Added button "${buttonName}" on ${pageName}`, ip: req.ip });
  res.status(201).json({ button_link: { ...created, is_enabled: !!created.is_enabled, is_system: !!created.is_system }, button_links: getButtonLinks() });
});

router.put('/button-links/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM button_links WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Button link not found.' });

  const b = req.body || {};
  const pageName = String(b.page_name ?? existing.page_name).trim() || 'Home';
  const buttonName = String(b.button_name ?? existing.button_name).trim();
  const buttonUrl = b.button_url !== undefined ? String(b.button_url).trim() : existing.button_url;
  const linkTarget = (b.link_target ?? existing.link_target) === '_blank' ? '_blank' : '_self';
  const isEnabled = b.is_enabled !== undefined ? (b.is_enabled ? 1 : 0) : existing.is_enabled;
  const displayOrder = b.display_order !== undefined && b.display_order !== '' ? Number(b.display_order) : existing.display_order;
  if (!buttonName) return res.status(400).json({ error: 'Button name is required.' });

  db.prepare(`
    UPDATE button_links
    SET page_name = ?, button_name = ?, button_url = ?, link_target = ?, is_enabled = ?, display_order = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(pageName, buttonName, buttonUrl, linkTarget, isEnabled, displayOrder, id);

  const updated = db.prepare('SELECT * FROM button_links WHERE id = ?').get(id);
  logActivity({ admin: req.admin, action: 'UPDATE_BUTTON_LINK', entityType: 'button_link', entityId: id, details: `Updated button "${buttonName}" (${buttonUrl || 'auto'})`, ip: req.ip });
  res.json({ button_link: { ...updated, is_enabled: !!updated.is_enabled, is_system: !!updated.is_system }, button_links: getButtonLinks() });
});

router.delete('/button-links/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM button_links WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Button link not found.' });
  if (existing.is_system) {
    return res.status(400).json({ error: 'Built-in page buttons cannot be deleted. Use the Enable / Disable toggle instead.' });
  }
  db.prepare('DELETE FROM button_links WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_BUTTON_LINK', entityType: 'button_link', entityId: id, details: `Deleted custom button "${existing.button_name}"`, ip: req.ip });
  res.json({ ok: true, button_links: getButtonLinks() });
});

// ---- Product Collections Management (Independent Many-to-Many) ----
function syncCollectionProductsTx(collectionId, productIds) {
  db.prepare('DELETE FROM curated_collection_products WHERE collection_id = ?').run(collectionId);
  if (!Array.isArray(productIds) || !productIds.length) return;
  const ins = db.prepare(`
    INSERT OR IGNORE INTO curated_collection_products (collection_id, product_id, sort_order)
    VALUES (?, ?, ?)
  `);
  const seen = new Set();
  let order = 1;
  for (const rawId of productIds) {
    const p = findProductByAnyId(rawId);
    if (!p || seen.has(p.db_id)) continue;
    seen.add(p.db_id);
    ins.run(collectionId, p.db_id, order++);
  }
}

router.get('/curated-collections', (req, res) => {
  const collections = getCuratedCollections({
    visibleOnly: false,
    search: req.query.search || null
  });
  res.json({ collections });
});

router.post('/curated-collections', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const slug = slugify(b.slug || name);
  if (!name) return res.status(400).json({ error: 'Collection name is required.' });

  const dup = db.prepare('SELECT id FROM curated_collections WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) OR slug = ?').get(name, slug);
  if (dup) return res.status(409).json({ error: 'A collection with this name or slug already exists.' });

  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM curated_collections').get().m;
  const createdId = transaction(() => {
    const info = db.prepare(`
      INSERT INTO curated_collections (name, slug, description, cover_image, banner_image, display_order, is_visible)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      name,
      slug,
      String(b.description || '').trim(),
      String(b.cover_image || 'images/i5.jpg').trim(),
      String(b.banner_image || b.cover_image || 'images/hero-experience.jpg').trim(),
      b.display_order !== undefined && b.display_order !== '' ? Number(b.display_order) : maxOrder + 1,
      b.is_visible === false ? 0 : 1
    );
    const id = Number(info.lastInsertRowid);
    if (Array.isArray(b.product_ids)) {
      syncCollectionProductsTx(id, b.product_ids);
    }
    return id;
  });

  const collection = getCuratedCollections().find(c => c.id === createdId);
  logActivity({ admin: req.admin, action: 'CREATE_COLLECTION', entityType: 'curated_collection', entityId: createdId, details: `Created collection "${name}" (${collection.product_count} products)`, ip: req.ip });
  res.status(201).json({ collection });
});

router.put('/curated-collections/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM curated_collections WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Collection not found.' });

  const b = req.body || {};
  const name = String(b.name ?? existing.name).trim();
  const slug = slugify(b.slug || name);
  if (!name) return res.status(400).json({ error: 'Collection name is required.' });

  const dup = db.prepare('SELECT id FROM curated_collections WHERE (LOWER(TRIM(name)) = LOWER(TRIM(?)) OR slug = ?) AND id != ?').get(name, slug, id);
  if (dup) return res.status(409).json({ error: 'Another collection already uses this name or slug.' });

  transaction(() => {
    db.prepare(`
      UPDATE curated_collections
      SET name = ?, slug = ?, description = ?, cover_image = ?, banner_image = ?, display_order = ?, is_visible = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      name,
      slug,
      String(b.description ?? existing.description).trim(),
      String(b.cover_image ?? existing.cover_image).trim(),
      String(b.banner_image ?? existing.banner_image).trim(),
      b.display_order !== undefined && b.display_order !== '' ? Number(b.display_order) : existing.display_order,
      b.is_visible !== undefined ? (b.is_visible ? 1 : 0) : existing.is_visible,
      id
    );
    if (Array.isArray(b.product_ids)) {
      syncCollectionProductsTx(id, b.product_ids);
    }
  });

  const collection = getCuratedCollections().find(c => c.id === id);
  logActivity({ admin: req.admin, action: 'UPDATE_COLLECTION', entityType: 'curated_collection', entityId: id, details: `Updated collection "${name}" (${collection.product_count} products)`, ip: req.ip });
  res.json({ collection });
});

router.patch('/curated-collections/:id/products', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM curated_collections WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Collection not found.' });

  const { add_ids = [], remove_ids = [], product_ids } = req.body || {};
  transaction(() => {
    if (Array.isArray(product_ids)) {
      syncCollectionProductsTx(id, product_ids);
    } else {
      if (Array.isArray(remove_ids) && remove_ids.length) {
        const del = db.prepare('DELETE FROM curated_collection_products WHERE collection_id = ? AND product_id = ?');
        for (const rid of remove_ids) {
          const p = findProductByAnyId(rid);
          if (p) del.run(id, p.db_id);
        }
      }
      if (Array.isArray(add_ids) && add_ids.length) {
        const maxOrd = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM curated_collection_products WHERE collection_id = ?').get(id).m;
        let ord = maxOrd + 1;
        const ins = db.prepare('INSERT OR IGNORE INTO curated_collection_products (collection_id, product_id, sort_order) VALUES (?, ?, ?)');
        for (const aid of add_ids) {
          const p = findProductByAnyId(aid);
          if (p) ins.run(id, p.db_id, ord++);
        }
      }
    }
  });

  const collection = getCuratedCollections().find(c => c.id === id);
  logActivity({ admin: req.admin, action: 'UPDATE_COLLECTION_PRODUCTS', entityType: 'curated_collection', entityId: id, details: `Updated products for collection "${existing.name}"`, ip: req.ip });
  res.json({ collection });
});

router.delete('/curated-collections/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM curated_collections WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Collection not found.' });
  db.prepare('DELETE FROM curated_collections WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_COLLECTION', entityType: 'curated_collection', entityId: id, details: `Deleted collection "${existing.name}"`, ip: req.ip });
  res.json({ ok: true });
});

// ---- Razorpay Payment History & Refund Management ----
router.get('/payments', (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) {
    where.push('status = ?');
    params.push(String(req.query.status).trim());
  }
  if (req.query.search) {
    where.push('(order_number LIKE ? OR razorpay_payment_id LIKE ? OR razorpay_order_id LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)');
    const q = `%${String(req.query.search).trim()}%`;
    params.push(q, q, q, q, q);
  }
  const payments = db.prepare(`
    SELECT * FROM payments
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY id DESC
  `).all(...params);

  const summary = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount ELSE 0 END), 0) AS paid_total,
      SUM(CASE WHEN status = 'Paid' THEN 1 ELSE 0 END) AS paid_count,
      SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_count,
      SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END) AS failed_count,
      COALESCE(SUM(refund_amount), 0) AS refunded_total
    FROM payments
  `).get();

  res.json({
    payments,
    summary,
    gateway_config: getPublicRazorpayInfo()
  });
});

router.post('/payments/:id/refund', requireRole('super_admin', 'manager'), async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const pay = db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  if (!pay) return res.status(404).json({ error: 'Payment record not found.' });

  if (!['Paid', 'Partially Refunded'].includes(pay.status)) {
    return res.status(400).json({ error: 'Only completed online payments can be refunded.' });
  }
  if (pay.gateway !== 'razorpay' || !pay.razorpay_payment_id) {
    return res.status(400).json({ error: 'Refunds through Razorpay require a verified Razorpay payment ID.' });
  }

  const remaining = Math.max(0, Number(pay.amount || 0) - Number(pay.refund_amount || 0));
  const reqAmount = req.body?.amount !== undefined && req.body.amount !== '' ? Number(req.body.amount) : remaining;
  const reason = String(req.body?.reason || 'Refund requested by Shree Devi Admin').trim();

  if (!Number.isFinite(reqAmount) || reqAmount <= 0 || reqAmount > remaining + 0.01) {
    return res.status(400).json({ error: `Invalid refund amount. Maximum refundable is ₹${remaining.toFixed(2)}.` });
  }

  try {
    const rzpRefund = await issueRazorpayRefund(pay.razorpay_payment_id, {
      amountInr: reqAmount,
      notes: { reason, order_number: pay.order_number || '', admin: req.admin.email }
    });

    const totalRefunded = Math.min(Number(pay.amount || 0), Number(pay.refund_amount || 0) + reqAmount);
    const isFull = totalRefunded >= Number(pay.amount || 0) - 0.01;
    const nextPayStatus = isFull ? 'Refunded' : 'Partially Refunded';

    transaction(() => {
      db.prepare(`
        UPDATE payments
        SET status = ?, refund_id = ?, refund_amount = ?, refund_reason = ?, refunded_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(nextPayStatus, rzpRefund.id || '', totalRefunded, reason, pay.id);

      if (pay.order_id) {
        db.prepare(`
          UPDATE orders
          SET payment_status = CASE WHEN ? = 'Refunded' THEN 'Refunded' ELSE payment_status END,
              order_status = CASE WHEN ? = 'Refunded' AND order_status != 'Cancelled' THEN 'Cancelled' ELSE order_status END,
              refund_id = ?, refund_amount = ?, refund_status = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(nextPayStatus, nextPayStatus, rzpRefund.id || '', totalRefunded, isFull ? 'Processed' : 'Partial', pay.order_id);
      }
    });

    logActivity({ admin: req.admin, action: 'REFUND_PAYMENT', entityType: 'payment', entityId: pay.id, details: `Refunded ₹${reqAmount} for ${pay.order_number || pay.razorpay_payment_id} (${rzpRefund.id})`, ip: req.ip });
    res.json({ ok: true, refund: rzpRefund, payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(pay.id) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Refund failed at payment gateway.' });
  }
});

// ---- Page Content Management (CMS Pages) ----
router.get('/pages', (req, res) => {
  res.json({ pages: getCustomPages({ publishedOnly: false }) });
});

router.post('/pages', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  const slug = slugify(b.slug || title);
  const status = b.status === 'published' ? 'published' : 'draft';
  if (!title) return res.status(400).json({ error: 'Page title is required.' });

  try {
    const info = db.prepare(`
      INSERT INTO custom_pages (title, slug, status, sections_json, design_json, seo_title, seo_description, seo_keywords)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      title,
      slug,
      status,
      JSON.stringify(Array.isArray(b.sections) ? b.sections : []),
      JSON.stringify(b.design && typeof b.design === 'object' ? b.design : {}),
      String(b.seo_title || title).trim(),
      String(b.seo_description || '').trim(),
      String(b.seo_keywords || '').trim()
    );
    const id = Number(info.lastInsertRowid);
    const page = getCustomPages().find(p => p.id === id);
    logActivity({ admin: req.admin, action: 'CREATE_PAGE', entityType: 'custom_page', entityId: id, details: `Created page "${title}" (${status})`, ip: req.ip });
    res.status(201).json({ page });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'A page with this slug already exists.' });
    throw err;
  }
});

router.put('/pages/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM custom_pages WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Page not found.' });

  const b = req.body || {};
  const title = String(b.title ?? existing.title).trim();
  const slug = slugify(b.slug || title);
  const status = b.status === 'published' || b.status === 'draft' ? b.status : existing.status;

  try {
    db.prepare(`
      UPDATE custom_pages
      SET title = ?, slug = ?, status = ?, sections_json = ?, design_json = ?, seo_title = ?, seo_description = ?, seo_keywords = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      title,
      slug,
      status,
      b.sections !== undefined ? JSON.stringify(b.sections) : existing.sections_json,
      b.design !== undefined ? JSON.stringify(b.design) : existing.design_json,
      String(b.seo_title ?? existing.seo_title).trim(),
      String(b.seo_description ?? existing.seo_description).trim(),
      String(b.seo_keywords ?? existing.seo_keywords).trim(),
      id
    );
    const page = getCustomPages().find(p => p.id === id);
    logActivity({ admin: req.admin, action: 'UPDATE_PAGE', entityType: 'custom_page', entityId: id, details: `Updated page "${title}" (${status})`, ip: req.ip });
    res.json({ page });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'Page slug already exists.' });
    throw err;
  }
});

router.delete('/pages/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM custom_pages WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Page not found.' });
  db.prepare('DELETE FROM custom_pages WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_PAGE', entityType: 'custom_page', entityId: id, details: `Deleted page "${existing.title}"`, ip: req.ip });
  res.json({ ok: true });
});

// ---- Backup & Restore ----
router.get('/backup/export', requireRole('super_admin', 'manager'), (req, res) => {
  const snapshot = {
    app: 'Shree Devi Jewellers',
    version: 1,
    exported_at: new Date().toISOString(),
    data: {
      categories: db.prepare('SELECT * FROM categories ORDER BY id ASC').all(),
      collections: db.prepare('SELECT * FROM collections ORDER BY id ASC').all(),
      products: db.prepare('SELECT * FROM products ORDER BY id ASC').all(),
      product_images: db.prepare('SELECT * FROM product_images ORDER BY id ASC').all(),
      customers: db.prepare('SELECT id, name, email, phone, address, created_at, updated_at FROM customers ORDER BY id ASC').all(),
      orders: db.prepare('SELECT * FROM orders ORDER BY id ASC').all(),
      order_items: db.prepare('SELECT * FROM order_items ORDER BY id ASC').all(),
      metal_rates: db.prepare('SELECT * FROM metal_rates ORDER BY id ASC').all(),
      website_content: db.prepare('SELECT * FROM website_content ORDER BY key ASC').all(),
      nav_menus: db.prepare('SELECT * FROM nav_menus ORDER BY id ASC').all(),
      curated_collections: db.prepare('SELECT * FROM curated_collections ORDER BY id ASC').all(),
      curated_collection_products: db.prepare('SELECT * FROM curated_collection_products ORDER BY collection_id ASC, sort_order ASC').all(),
      payments: db.prepare('SELECT * FROM payments ORDER BY id ASC').all(),
      coupons: db.prepare('SELECT * FROM coupons ORDER BY id ASC').all(),
      showrooms: db.prepare('SELECT * FROM showrooms ORDER BY id ASC').all(),
      order_status_history: db.prepare('SELECT * FROM order_status_history ORDER BY id ASC').all(),
      stock_movements: db.prepare('SELECT * FROM stock_movements ORDER BY id ASC').all(),
      custom_pages: db.prepare('SELECT * FROM custom_pages ORDER BY id ASC').all(),
      media_files: db.prepare('SELECT * FROM media_files ORDER BY id ASC').all(),
      enquiries: db.prepare('SELECT * FROM enquiries ORDER BY id ASC').all()
    }
  };
  logActivity({ admin: req.admin, action: 'EXPORT_BACKUP', entityType: 'backup', details: 'Downloaded full JSON database backup', ip: req.ip });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="shreedevi-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  res.send(JSON.stringify(snapshot, null, 2));
});

router.post('/backup/restore', requireRole('super_admin'), (req, res) => {
  const { confirm, backup } = req.body || {};
  if (confirm !== true) {
    return res.status(400).json({ error: 'Explicit confirmation is required before restoring a backup.' });
  }
  const d = backup?.data;
  if (!d || !Array.isArray(d.categories) || !Array.isArray(d.products)) {
    return res.status(400).json({ error: 'Invalid backup file format.' });
  }

  transaction(() => {
    db.exec(`
      DELETE FROM order_items;
      DELETE FROM payments;
      DELETE FROM orders;
      DELETE FROM curated_collection_products;
      DELETE FROM curated_collections;
      DELETE FROM product_images;
      DELETE FROM products;
      DELETE FROM categories;
      DELETE FROM collections;
      DELETE FROM metal_rates;
      DELETE FROM website_content;
      DELETE FROM nav_menus;
      DELETE FROM custom_pages;
      DELETE FROM media_files;
      DELETE FROM enquiries;
    `);

    const insCat = db.prepare(`INSERT INTO categories (id, name, slug, description, banner_image, display_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const c of d.categories) insCat.run(c.id, c.name, c.slug, c.description || '', c.banner_image || '', c.display_order || 0, c.is_active ?? 1, c.created_at || '', c.updated_at || '');

    const insColl = db.prepare(`INSERT INTO collections (id, name, display_order, is_active) VALUES (?, ?, ?, ?)`);
    for (const cl of (d.collections || [])) insColl.run(cl.id, cl.name, cl.display_order || 0, cl.is_active ?? 1);

    const insProd = db.prepare(`
      INSERT INTO products (id, legacy_id, sku, name, description, category_id, collection_name, price, mrp, weight_grams, purity, stock_qty, is_featured, is_published, featured_image, meta_json, sales_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of d.products) insProd.run(p.id, p.legacy_id ?? null, p.sku || '', p.name, p.description || '', p.category_id, p.collection_name || '', p.price || 0, p.mrp || 0, p.weight_grams ?? null, p.purity || '', p.stock_qty ?? 0, p.is_featured ? 1 : 0, p.is_published ?? 1, p.featured_image || '', p.meta_json || '{}', p.sales_count || 0, p.created_at || '', p.updated_at || '');

    const insPImg = db.prepare(`INSERT INTO product_images (id, product_id, image_url, is_featured, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
    for (const im of (d.product_images || [])) insPImg.run(im.id, im.product_id, im.image_url, im.is_featured ? 1 : 0, im.sort_order || 0, im.created_at || '');

    const insCust = db.prepare(`INSERT OR IGNORE INTO customers (id, name, email, phone, address, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const cu of (d.customers || [])) insCust.run(cu.id, cu.name, cu.email || '', cu.phone, cu.address || '', cu.created_at || '', cu.updated_at || '');

    const insOrd = db.prepare(`
      INSERT INTO orders (id, order_number, customer_id, customer_name, customer_email, customer_phone, shipping_address, subtotal, total_amount, payment_method, payment_status, order_status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const o of (d.orders || [])) insOrd.run(o.id, o.order_number, o.customer_id, o.customer_name, o.customer_email || '', o.customer_phone, o.shipping_address || '', o.subtotal || 0, o.total_amount || 0, o.payment_method || '', o.payment_status || 'Pending', o.order_status || 'Pending', o.notes || '', o.created_at || '', o.updated_at || '');

    const insOItem = db.prepare(`INSERT INTO order_items (id, order_id, product_id, product_name, sku, unit_price, quantity, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const oi of (d.order_items || [])) insOItem.run(oi.id, oi.order_id, oi.product_id ?? null, oi.product_name, oi.sku || '', oi.unit_price || 0, oi.quantity || 1, oi.line_total || 0);

    const insRate = db.prepare(`
      INSERT INTO metal_rates (id, gold_24k, gold_22k, gold_18k, gold_14k, gold_9k, silver_1g, gold_coin_1g, silver_coin_1g, gold_uplift_pct, silver_uplift_pct, source, notes, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of (d.metal_rates || [])) insRate.run(r.id, r.gold_24k, r.gold_22k, r.gold_18k, r.gold_14k, r.gold_9k, r.silver_1g, r.gold_coin_1g || 0, r.silver_coin_1g || 0, r.gold_uplift_pct || 15.3, r.silver_uplift_pct || 18.6, r.source || 'manual', r.notes || '', r.updated_by || 'System', r.updated_at || '');

    const insWc = db.prepare(`INSERT INTO website_content (key, value_json, updated_at) VALUES (?, ?, ?)`);
    for (const w of (d.website_content || [])) insWc.run(w.key, w.value_json, w.updated_at || '');

    const insMenu = db.prepare(`INSERT INTO nav_menus (id, parent_id, label, url, menu_type, group_title, icon, display_order, is_visible, open_in_new_tab, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const m of (d.nav_menus || [])) insMenu.run(m.id, m.parent_id ?? null, m.label, m.url || '#/', m.menu_type || 'link', m.group_title || '', m.icon || '', m.display_order || 0, m.is_visible ?? 1, m.open_in_new_tab ? 1 : 0, m.created_at || '', m.updated_at || '');

    const insCurCol = db.prepare(`INSERT INTO curated_collections (id, name, slug, description, cover_image, banner_image, display_order, is_visible, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const cc of (d.curated_collections || [])) insCurCol.run(cc.id, cc.name, cc.slug, cc.description || '', cc.cover_image || '', cc.banner_image || '', cc.display_order || 0, cc.is_visible ?? 1, cc.created_at || '', cc.updated_at || '');

    const insCurProd = db.prepare(`INSERT OR IGNORE INTO curated_collection_products (collection_id, product_id, sort_order, added_at) VALUES (?, ?, ?, ?)`);
    for (const cp of (d.curated_collection_products || [])) insCurProd.run(cp.collection_id, cp.product_id, cp.sort_order || 0, cp.added_at || '');

    const insPay = db.prepare(`
      INSERT INTO payments (id, order_id, order_number, customer_id, customer_name, customer_phone, customer_email, gateway, mode, razorpay_order_id, razorpay_payment_id, razorpay_signature, amount, currency, method, status, failure_reason, refund_id, refund_amount, refund_reason, refunded_at, raw_payload_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const py of (d.payments || [])) insPay.run(py.id, py.order_id ?? null, py.order_number || '', py.customer_id ?? null, py.customer_name || '', py.customer_phone || '', py.customer_email || '', py.gateway || 'razorpay', py.mode || 'test', py.razorpay_order_id ?? null, py.razorpay_payment_id ?? null, py.razorpay_signature || '', py.amount || 0, py.currency || 'INR', py.method || '', py.status || 'Pending', py.failure_reason || '', py.refund_id || '', py.refund_amount || 0, py.refund_reason || '', py.refunded_at ?? null, py.raw_payload_json || '{}', py.created_at || '', py.updated_at || '');

    const insPage = db.prepare(`INSERT INTO custom_pages (id, title, slug, status, sections_json, design_json, seo_title, seo_description, seo_keywords, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const pg of (d.custom_pages || [])) insPage.run(pg.id, pg.title, pg.slug, pg.status || 'draft', pg.sections_json || '[]', pg.design_json || '{}', pg.seo_title || '', pg.seo_description || '', pg.seo_keywords || '', pg.created_at || '', pg.updated_at || '');

    const insMed = db.prepare(`INSERT INTO media_files (id, filename, original_name, url, mime_type, size_bytes, folder, alt_text, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const mf of (d.media_files || [])) insMed.run(mf.id, mf.filename, mf.original_name, mf.url, mf.mime_type, mf.size_bytes || 0, mf.folder || 'general', mf.alt_text || '', mf.is_builtin ? 1 : 0, mf.created_at || '');

    const insEnq = db.prepare(`INSERT INTO enquiries (id, name, phone, email, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const eq of (d.enquiries || [])) insEnq.run(eq.id, eq.name, eq.phone, eq.email || '', eq.message, eq.status || 'New', eq.created_at || '');
  });

  logActivity({ admin: req.admin, action: 'RESTORE_BACKUP', entityType: 'backup', details: `Restored backup exported at ${backup.exported_at || 'unknown'}`, ip: req.ip });
  res.json({ ok: true, message: 'Database backup restored successfully.' });
});

// ---- Media / Image Management ----
router.get('/media', (req, res) => {
  let files = cmsService.getAllMediaWithMetadata();
  if (req.query.folder && req.query.folder !== 'all') {
    const f = sanitizeFolder(req.query.folder);
    files = files.filter(x => x.folder === f);
  }
  if (req.query.page_group && req.query.page_group !== 'all') {
    const pg = String(req.query.page_group).trim();
    files = files.filter(x => (x.page_groups || []).includes(pg));
  }
  if (req.query.type && req.query.type !== 'all') {
    const tp = String(req.query.type).toUpperCase();
    files = files.filter(x => String(x.format || '').toUpperCase() === tp);
  }
  if (req.query.search) {
    const q = String(req.query.search).trim().toLowerCase();
    files = files.filter(x =>
      String(x.original_name || '').toLowerCase().includes(q) ||
      String(x.url || '').toLowerCase().includes(q) ||
      String(x.alt_text || '').toLowerCase().includes(q) ||
      (x.usages || []).some(u => String(u.label || '').toLowerCase().includes(q))
    );
  }
  res.json({ files });
});

router.post('/media/upload', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  upload.array('files', 12)(req, res, err => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Image upload failed.' });
    }
    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: 'Please select at least one valid image file.' });
    }
    const folder = sanitizeFolder(req.body?.folder);
    const altBase = String(req.body?.alt_text || '').trim();
    const ins = db.prepare(`
      INSERT INTO media_files (filename, original_name, url, mime_type, size_bytes, folder, alt_text, is_builtin)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `);

    const saved = [];
    for (const f of req.files) {
      const url = `/uploads/${folder}/${f.filename}`;
      const info = ins.run(
        f.filename,
        f.originalname,
        url,
        f.mimetype,
        f.size,
        folder,
        altBase || f.originalname.replace(/\.[^.]+$/, '')
      );
      saved.push(db.prepare('SELECT * FROM media_files WHERE id = ?').get(Number(info.lastInsertRowid)));
    }

    res.status(201).json({ files: saved });
  });
});

router.put('/media/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM media_files WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Media item not found.' });

  upload.single('file')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || 'File replacement failed.' });

    const folder = req.body?.folder ? sanitizeFolder(req.body.folder) : existing.folder;
    const altText = req.body?.alt_text !== undefined ? String(req.body.alt_text).trim() : existing.alt_text;

    if (req.file) {
      const newUrl = `/uploads/${folder}/${req.file.filename}`;
      // Archive existing uploaded file into uploads/_backups/ before replacing (never lose original)
      let backupUrl = null;
      if (existing.url.startsWith('/uploads/')) {
        backupUrl = cmsService.archiveFileToBackup(existing.url);
        const oldDiskPath = path.join(UPLOAD_ROOT, existing.url.replace(/^\/uploads\//, ''));
        if (!existing.is_builtin && fs.existsSync(oldDiskPath)) {
          try { fs.unlinkSync(oldDiskPath); } catch (_) {}
        }
      }
      db.prepare(`
        UPDATE media_files
        SET filename = ?, original_name = ?, url = ?, mime_type = ?, size_bytes = ?, folder = ?, alt_text = ?, is_builtin = 0
        WHERE id = ?
      `).run(req.file.filename, req.file.originalname, newUrl, req.file.mimetype, req.file.size, folder, altText, id);
      logActivity({
        admin: req.admin,
        action: 'REPLACE_MEDIA',
        entityType: 'media',
        entityId: id,
        details: `Replaced media #${id} (${existing.url} -> ${newUrl})${backupUrl ? `, backup saved at ${backupUrl}` : ''}`,
        ip: req.ip
      });
    } else {
      db.prepare(`UPDATE media_files SET folder = ?, alt_text = ? WHERE id = ?`).run(folder, altText, id);
    }

    res.json({ file: db.prepare('SELECT * FROM media_files WHERE id = ?').get(id) });
  });
});

router.delete('/media/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM media_files WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Media item not found.' });
  if (existing.is_builtin) {
    return res.status(400).json({ error: 'Built-in storefront theme assets cannot be deleted, only replaced.' });
  }
  const usages = cmsService.findImageReferences(existing.url);
  if (usages.length > 0) {
    return res.status(409).json({
      error: `Cannot delete image because it is currently used in ${usages.length} active place(s): ${usages.slice(0, 3).map(u => u.label).join(', ')}`,
      usages
    });
  }
  if (existing.url.startsWith('/uploads/')) {
    cmsService.archiveFileToBackup(existing.url);
    const diskPath = path.join(UPLOAD_ROOT, existing.url.replace(/^\/uploads\//, ''));
    if (fs.existsSync(diskPath)) {
      try { fs.unlinkSync(diskPath); } catch (_) {}
    }
  }
  db.prepare('DELETE FROM media_files WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_MEDIA', entityType: 'media', entityId: id, details: `Deleted unused media ${existing.url}`, ip: req.ip });
  res.json({ ok: true });
});

// ---- Enquiries ----
router.get('/enquiries', (req, res) => {
  const enquiries = db.prepare('SELECT * FROM enquiries ORDER BY id DESC').all();
  res.json({ enquiries });
});

router.patch('/enquiries/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const status = String(req.body?.status || '');
  if (!['New', 'Contacted', 'Resolved'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  db.prepare('UPDATE enquiries SET status = ? WHERE id = ?').run(status, id);
  res.json({ enquiry: db.prepare('SELECT * FROM enquiries WHERE id = ?').get(id) });
});

router.delete('/enquiries/:id', requireRole('super_admin', 'manager'), (req, res) => {
  db.prepare('DELETE FROM enquiries WHERE id = ?').run(parseInt(req.params.id, 10));
  res.json({ ok: true });
});

// ---- Admin Users & Roles (super_admin only) ----
router.get('/users', requireRole('super_admin'), (req, res) => {
  const users = db.prepare(`
    SELECT id, name, email, role, is_active, last_login_at, created_at FROM admins ORDER BY id ASC
  `).all();
  res.json({ users });
});

router.post('/users', requireRole('super_admin'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = String(req.body?.role || 'manager');

  if (name.length < 2) return res.status(400).json({ error: 'Name is required.' });
  if (!email.includes('@')) return res.status(400).json({ error: 'Valid email is required.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (!['super_admin', 'manager', 'editor'].includes(role)) return res.status(400).json({ error: 'Invalid role.' });

  try {
    const hash = bcrypt.hashSync(password, 12);
    const info = db.prepare(`
      INSERT INTO admins (name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)
    `).run(name, email, hash, role);
    const user = db.prepare('SELECT id, name, email, role, is_active, created_at FROM admins WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ user });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Admin with this email already exists.' });
    }
    throw err;
  }
});

router.patch('/users/:id', requireRole('super_admin'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.admin.id && req.body?.is_active === false) {
    return res.status(400).json({ error: 'You cannot deactivate your own account.' });
  }
  const existing = db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Admin user not found.' });

  const role = req.body?.role && ['super_admin', 'manager', 'editor'].includes(req.body.role) ? req.body.role : existing.role;
  const isActive = req.body?.is_active !== undefined ? (req.body.is_active ? 1 : 0) : existing.is_active;
  db.prepare('UPDATE admins SET role = ?, is_active = ? WHERE id = ?').run(role, isActive, id);
  res.json({ user: db.prepare('SELECT id, name, email, role, is_active, last_login_at, created_at FROM admins WHERE id = ?').get(id) });
});

// ---- Coupons & Offers Management ----
router.get('/coupons', (req, res) => {
  const coupons = db.prepare('SELECT * FROM coupons ORDER BY id DESC').all().map(c => {
    let catIds = [];
    let prodIds = [];
    try { catIds = JSON.parse(c.category_ids_json || '[]'); } catch {}
    try { prodIds = JSON.parse(c.product_ids_json || '[]'); } catch {}
    const appliesTo = prodIds.length ? 'products' : catIds.length ? 'categories' : 'all';
    const targetIds = prodIds.length ? prodIds : catIds;
    return {
      ...c,
      is_active: !!c.is_active,
      min_order_amount: Number(c.min_order_value || 0),
      applies_to: appliesTo,
      target_ids: targetIds
    };
  });
  res.json({ coupons });
});

router.post('/coupons', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const code = String(b.code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!code || code.length < 3) return res.status(400).json({ error: 'Coupon code (min 3 characters) is required.' });
  const discountType = b.discount_type === 'fixed' ? 'fixed' : 'percent';
  const discountValue = Math.max(0, Number(b.discount_value) || 0);
  if (discountValue <= 0) return res.status(400).json({ error: 'Discount value must be greater than zero.' });
  if (discountType === 'percent' && discountValue > 100) return res.status(400).json({ error: 'Percent discount cannot exceed 100%.' });

  const appliesTo = ['all', 'categories', 'products'].includes(b.applies_to) ? b.applies_to : 'all';
  const targetIds = Array.isArray(b.target_ids) ? b.target_ids.map(Number).filter(Boolean) : [];
  const catIdsJson = appliesTo === 'categories' ? JSON.stringify(targetIds) : JSON.stringify(Array.isArray(b.category_ids) ? b.category_ids.map(Number).filter(Boolean) : []);
  const prodIdsJson = appliesTo === 'products' ? JSON.stringify(targetIds) : JSON.stringify(Array.isArray(b.product_ids) ? b.product_ids.map(Number).filter(Boolean) : []);

  try {
    const info = db.prepare(`
      INSERT INTO coupons (
        code, description, discount_type, discount_value, max_discount, min_order_value,
        usage_limit, category_ids_json, product_ids_json, starts_at, expires_at, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      code,
      String(b.description || b.title || '').trim(),
      discountType,
      discountValue,
      Math.max(0, Number(b.max_discount) || 0),
      Math.max(0, Number(b.min_order_amount ?? b.min_order_value) || 0),
      b.usage_limit ? Math.max(1, parseInt(b.usage_limit, 10)) : 0,
      catIdsJson,
      prodIdsJson,
      String(b.starts_at || '').trim(),
      String(b.expires_at || '').trim(),
      b.is_active === false ? 0 : 1
    );
    const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(Number(info.lastInsertRowid));
    logActivity({ admin: req.admin, action: 'CREATE_COUPON', entityType: 'coupon', entityId: coupon.id, details: `Created coupon ${code}`, ip: req.ip });
    res.status(201).json({ coupon });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: `Coupon "${code}" already exists.` });
    throw err;
  }
});

router.put('/coupons/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Coupon not found.' });

  const b = req.body || {};
  const code = String(b.code ?? existing.code).trim().toUpperCase().replace(/\s+/g, '');
  const discountType = b.discount_type ? (b.discount_type === 'fixed' ? 'fixed' : 'percent') : existing.discount_type;
  const discountValue = b.discount_value !== undefined ? Math.max(0, Number(b.discount_value) || 0) : Number(existing.discount_value);
  const appliesTo = b.applies_to && ['all', 'categories', 'products'].includes(b.applies_to) ? b.applies_to : null;
  const targetIds = Array.isArray(b.target_ids) ? b.target_ids.map(Number).filter(Boolean) : null;
  const catIdsJson = appliesTo === 'categories' && targetIds ? JSON.stringify(targetIds) : (appliesTo === 'all' ? '[]' : existing.category_ids_json);
  const prodIdsJson = appliesTo === 'products' && targetIds ? JSON.stringify(targetIds) : (appliesTo === 'all' ? '[]' : existing.product_ids_json);

  try {
    db.prepare(`
      UPDATE coupons SET
        code = ?, description = ?, discount_type = ?, discount_value = ?, max_discount = ?,
        min_order_value = ?, usage_limit = ?, category_ids_json = ?, product_ids_json = ?,
        starts_at = ?, expires_at = ?, is_active = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      code,
      String(b.description ?? b.title ?? existing.description).trim(),
      discountType,
      discountValue,
      b.max_discount !== undefined ? Math.max(0, Number(b.max_discount) || 0) : existing.max_discount,
      (b.min_order_amount !== undefined || b.min_order_value !== undefined) ? Math.max(0, Number(b.min_order_amount ?? b.min_order_value) || 0) : existing.min_order_value,
      b.usage_limit !== undefined ? (b.usage_limit ? parseInt(b.usage_limit, 10) : 0) : existing.usage_limit,
      catIdsJson,
      prodIdsJson,
      b.starts_at !== undefined ? String(b.starts_at || '').trim() : existing.starts_at,
      b.expires_at !== undefined ? String(b.expires_at || '').trim() : existing.expires_at,
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
      id
    );
    const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
    res.json({ coupon });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) return res.status(409).json({ error: 'Coupon code already exists.' });
    throw err;
  }
});

router.delete('/coupons/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('DELETE FROM coupons WHERE id = ?').run(id);
  logActivity({ admin: req.admin, action: 'DELETE_COUPON', entityType: 'coupon', entityId: id, details: `Deleted coupon #${id}`, ip: req.ip });
  res.json({ ok: true });
});

// ---- Showroom & Google Maps Management ----
router.get('/showrooms', (req, res) => {
  res.json({ showrooms: getShowrooms({ activeOnly: false }) });
});

router.post('/showrooms', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const address = String(b.address || '').trim();
  if (!name || !address) return res.status(400).json({ error: 'Showroom name and address are required.' });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM showrooms').get().m;

  const info = db.prepare(`
    INSERT INTO showrooms (name, address, phone, email, hours, maps_url, embed_url, directions_url, is_primary, is_active, display_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    name,
    address,
    String(b.phone || '').trim(),
    String(b.email || '').trim(),
    String(b.hours || 'Mon – Sun: 10:00 AM – 8:30 PM').trim(),
    String(b.maps_url || '').trim(),
    String(b.embed_url || '').trim(),
    String(b.directions_url || '').trim(),
    b.is_primary ? 1 : 0,
    b.is_active === false ? 0 : 1,
    b.display_order !== undefined ? parseInt(b.display_order, 10) || 0 : maxOrder + 1
  );
  const showroom = db.prepare('SELECT * FROM showrooms WHERE id = ?').get(Number(info.lastInsertRowid));
  logActivity({ admin: req.admin, action: 'CREATE_SHOWROOM', entityType: 'showroom', entityId: showroom.id, details: `Added showroom "${name}"`, ip: req.ip });
  res.status(201).json({ showroom });
});

router.put('/showrooms/:id', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM showrooms WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Showroom not found.' });
  const b = req.body || {};

  db.prepare(`
    UPDATE showrooms SET
      name = ?, address = ?, phone = ?, email = ?, hours = ?,
      maps_url = ?, embed_url = ?, directions_url = ?,
      is_primary = ?, is_active = ?, display_order = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    String(b.name ?? existing.name).trim(),
    String(b.address ?? existing.address).trim(),
    String(b.phone ?? existing.phone).trim(),
    String(b.email ?? existing.email).trim(),
    String(b.hours ?? existing.hours).trim(),
    String(b.maps_url ?? existing.maps_url).trim(),
    String(b.embed_url ?? existing.embed_url).trim(),
    String(b.directions_url ?? existing.directions_url).trim(),
    b.is_primary !== undefined ? (b.is_primary ? 1 : 0) : existing.is_primary,
    b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
    b.display_order !== undefined ? parseInt(b.display_order, 10) || 0 : existing.display_order,
    id
  );
  const showroom = db.prepare('SELECT * FROM showrooms WHERE id = ?').get(id);
  res.json({ showroom });
});

router.delete('/showrooms/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  db.prepare('DELETE FROM showrooms WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ---- Comprehensive Business Reports ----
function buildReportsData(query = {}) {
  const from = query.from ? String(query.from).slice(0, 10) : '';
  const to = query.to ? String(query.to).slice(0, 10) : '';
  const groupBy = ['daily', 'weekly', 'monthly', 'yearly'].includes(query.group_by) ? query.group_by : 'daily';

  const dateWhere = [];
  const params = [];
  if (from) { dateWhere.push("date(o.created_at, 'localtime') >= date(?)"); params.push(from); }
  if (to) { dateWhere.push("date(o.created_at, 'localtime') <= date(?)"); params.push(to); }
  const whereSql = dateWhere.length ? 'WHERE ' + dateWhere.join(' AND ') : '';

  const groupExpr = groupBy === 'yearly'
    ? "strftime('%Y', o.created_at, 'localtime')"
    : groupBy === 'monthly'
      ? "strftime('%Y-%m', o.created_at, 'localtime')"
      : groupBy === 'weekly'
        ? "strftime('%Y-W%W', o.created_at, 'localtime')"
        : "date(o.created_at, 'localtime')";

  const summary = db.prepare(`
    SELECT
      COUNT(*) AS total_orders,
      COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.subtotal ELSE 0 END), 0) AS gross_sales,
      COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.discount_amount ELSE 0 END), 0) AS total_discounts,
      COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.shipping_amount ELSE 0 END), 0) AS total_shipping,
      COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.gst_amount ELSE 0 END), 0) AS total_gst,
      COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.total_amount ELSE 0 END), 0) AS net_revenue,
      COALESCE(SUM(o.refund_amount), 0) AS total_refunded,
      COUNT(CASE WHEN o.order_status IN ('Cancelled','Returned','Refunded') THEN 1 END) AS cancelled_or_returned_count
    FROM orders o
    ${whereSql}
  `).get(...params);

  const salesSeries = db.prepare(`
    SELECT ${groupExpr} AS period,
           COUNT(*) AS order_count,
           COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.total_amount ELSE 0 END), 0) AS revenue,
           COALESCE(SUM(CASE WHEN o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN o.gst_amount ELSE 0 END), 0) AS gst_amount,
           COALESCE(SUM(o.refund_amount), 0) AS refund_amount
    FROM orders o
    ${whereSql}
    GROUP BY period
    ORDER BY period DESC
    LIMIT 60
  `).all(...params);

  const productReport = db.prepare(`
    SELECT COALESCE(p.id, 0) AS product_id, oi.product_name, oi.sku,
           COALESCE(SUM(oi.quantity), 0) AS units_sold,
           COALESCE(SUM(oi.line_total), 0) AS revenue,
           MAX(COALESCE(p.stock_qty, 0)) AS stock_qty
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    LEFT JOIN products p ON p.id = oi.product_id
    ${whereSql ? whereSql + " AND o.order_status NOT IN ('Cancelled','Returned','Refunded')" : "WHERE o.order_status NOT IN ('Cancelled','Returned','Refunded')"}
    GROUP BY oi.product_id, oi.product_name, oi.sku
    ORDER BY revenue DESC, units_sold DESC
    LIMIT 50
  `).all(...params);

  const categoryReport = db.prepare(`
    SELECT c.id AS category_id, c.name AS category_name,
           COUNT(DISTINCT p.id) AS product_count,
           COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN oi.quantity ELSE 0 END), 0) AS units_sold,
           COALESCE(SUM(CASE WHEN o.id IS NOT NULL AND o.order_status NOT IN ('Cancelled','Returned','Refunded') THEN oi.line_total ELSE 0 END), 0) AS revenue
    FROM categories c
    LEFT JOIN products p ON p.category_id = c.id
    LEFT JOIN order_items oi ON oi.product_id = p.id
    LEFT JOIN orders o ON o.id = oi.order_id
    GROUP BY c.id
    ORDER BY revenue DESC, c.display_order ASC
  `).all();

  const paymentReport = db.prepare(`
    SELECT payment_method, payment_status, COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS amount, COALESCE(SUM(refund_amount), 0) AS refunded
    FROM orders o
    ${whereSql}
    GROUP BY payment_method, payment_status
    ORDER BY amount DESC
  `).all(...params);

  const inventoryReport = getProducts().map(p => ({
    id: p.db_id,
    sku: p.sku,
    name: p.name,
    category_name: p.category_name,
    stock_qty: p.stock_qty,
    low_stock_threshold: p.low_stock_threshold,
    unit_price: p.price,
    stock_value: Math.round(p.price * p.stock_qty),
    is_low_stock: p.stock_qty <= p.low_stock_threshold
  }));

  const refundReport = db.prepare(`
    SELECT id, order_number, customer_name, total_amount, refund_amount, refund_status, order_status, payment_status, updated_at
    FROM orders
    WHERE refund_amount > 0 OR order_status IN ('Cancelled', 'Returned', 'Refunded') OR payment_status IN ('Refunded', 'Partially Refunded')
    ORDER BY id DESC
    LIMIT 50
  `).all();

  return { summary, group_by: groupBy, sales_series: salesSeries, products: productReport, categories: categoryReport, payments: paymentReport, inventory: inventoryReport, refunds: refundReport };
}

router.get('/reports', (req, res) => {
  res.json(buildReportsData(req.query));
});

router.get('/reports/export.csv', (req, res) => {
  const data = buildReportsData(req.query);
  const type = String(req.query.type || 'sales');
  const csvEsc = v => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  let headers = [];
  let rows = [];
  if (type === 'products') {
    headers = ['SKU', 'Product', 'Units_Sold', 'Revenue_INR', 'Stock_Qty'];
    rows = data.products.map(p => [p.sku, p.product_name, p.units_sold, p.revenue, p.stock_qty]);
  } else if (type === 'inventory') {
    headers = ['SKU', 'Product', 'Category', 'Stock_Qty', 'Threshold', 'Unit_Price', 'Stock_Value'];
    rows = data.inventory.map(i => [i.sku, i.name, i.category_name, i.stock_qty, i.low_stock_threshold, i.unit_price, i.stock_value]);
  } else if (type === 'categories') {
    headers = ['Category', 'Products', 'Units_Sold', 'Revenue_INR'];
    rows = data.categories.map(c => [c.category_name, c.product_count, c.units_sold, c.revenue]);
  } else {
    headers = ['Period', 'Orders', 'Net_Revenue_INR', 'GST_INR', 'Refunded_INR'];
    rows = data.sales_series.map(s => [s.period, s.order_count, s.revenue, s.gst_amount, s.refund_amount]);
  }
  const csv = [headers.join(','), ...rows.map(r => r.map(csvEsc).join(','))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="shreedevi-${type}-report.csv"`);
  res.send(csv);
});

router.get('/reports/export.pdf', async (req, res) => {
  const data = buildReportsData(req.query);
  const type = String(req.query.type || 'sales');
  const storeSettings = getStoreSettings();
  const s = data.summary || {};

  let columns = ['Period', 'Orders', 'Net Revenue', 'GST', 'Refunded'];
  let rows = data.sales_series.map(r => [r.period, r.order_count, `Rs. ${Number(r.revenue).toLocaleString('en-IN')}`, `Rs. ${Number(r.gst_amount).toLocaleString('en-IN')}`, `Rs. ${Number(r.refund_amount).toLocaleString('en-IN')}`]);
  if (type === 'products') {
    columns = ['SKU', 'Product Name', 'Sold', 'Revenue', 'Stock'];
    rows = data.products.map(p => [p.sku || '-', p.product_name, p.units_sold, `Rs. ${Number(p.revenue).toLocaleString('en-IN')}`, p.stock_qty]);
  } else if (type === 'inventory') {
    columns = ['SKU', 'Product', 'Category', 'Stock', 'Value'];
    rows = data.inventory.map(i => [i.sku || '-', i.name, i.category_name, i.stock_qty, `Rs. ${Number(i.stock_value).toLocaleString('en-IN')}`]);
  }

  try {
    const pdfBuf = await generateReportPdfBuffer({
      title: `Shree Devi Jewellers — ${type.toUpperCase()} REPORT`,
      subtitle: `Range: ${req.query.from || 'All Time'} to ${req.query.to || 'Present'} (${data.group_by})`,
      summaryPairs: [
        ['Total Orders', String(s.total_orders || 0)],
        ['Net Revenue', `Rs. ${Number(s.net_revenue || 0).toLocaleString('en-IN')}`],
        ['Total GST Collected', `Rs. ${Number(s.total_gst || 0).toLocaleString('en-IN')}`],
        ['Total Discounts', `Rs. ${Number(s.total_discounts || 0).toLocaleString('en-IN')}`],
        ['Total Refunded', `Rs. ${Number(s.total_refunded || 0).toLocaleString('en-IN')}`]
      ],
      columns,
      rows
    }, storeSettings);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="shreedevi-${type}-report.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export PDF report.' });
  }
});

// ---- Store & Email Settings ----
router.get('/settings', (req, res) => {
  res.json({
    store_settings: getStoreSettings(),
    email_settings: getEmailSettings()
  });
});

router.put('/settings', requireRole('super_admin', 'manager'), (req, res) => {
  const b = req.body || {};
  if (b.store_settings && typeof b.store_settings === 'object') {
    const nextStore = { ...getStoreSettings(), ...b.store_settings };
    setWebsiteContent('store_settings', nextStore);
  }
  if (b.email_settings && typeof b.email_settings === 'object') {
    const nextEmail = { ...getEmailSettings(), ...b.email_settings };
    delete nextEmail.api_key_configured;
    setWebsiteContent('email_settings', nextEmail);
  }
  logActivity({ admin: req.admin, action: 'UPDATE_SETTINGS', entityType: 'settings', details: 'Updated store, GST/invoice, shipping or email settings', ip: req.ip });
  res.json({ store_settings: getStoreSettings(), email_settings: getEmailSettings() });
});

router.post('/settings/test-email', requireRole('super_admin', 'manager'), async (req, res) => {
  const to = String(req.body?.to || getEmailSettings().business_email || '').trim();
  const result = await sendEmail({
    to,
    subject: 'Shree Devi Jewellers — Resend Email Test',
    html: '<p>This is a live test email from your <strong>Shree Devi Jewellers</strong> Admin Dashboard via Resend API.</p>',
    eventType: 'test_email'
  });
  if (!result.sent) {
    return res.status(result.skipped ? 400 : 502).json({ ok: false, error: result.reason || result.error || 'Email test failed.' });
  }
  res.json({ ok: true, id: result.id });
});

router.get('/email-logs', (req, res) => {
  const logs = db.prepare('SELECT * FROM email_logs ORDER BY id DESC LIMIT 100').all();
  res.json({ logs });
});

// ---- Visual Website Image, Content & Design CMS (Draft / Preview / Publish / Rollback) ----
router.get('/cms', (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(cmsService.getCmsState());
  } catch (err) {
    console.error('GET /cms error:', err);
    res.status(500).json({ error: 'Failed to load CMS configuration.' });
  }
});

router.put('/cms/draft', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    const result = cmsService.saveCmsDraft(req.body || {}, req.admin);
    res.json({
      ...result,
      detected_images: cmsService.detectAllWebsiteImages(result.draft)
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to save draft changes.' });
  }
});

router.post('/cms/cancel-draft', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    res.json(cmsService.cancelCmsDraft(req.admin));
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to discard draft.' });
  }
});

router.post('/cms/publish', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    const state = cmsService.publishCms(req.body?.summary, req.admin);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to publish changes.' });
  }
});

router.post('/cms/rollback/:id', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const state = cmsService.rollbackCmsVersion(req.params.id, req.admin);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to restore previous published version.' });
  }
});

router.post('/cms/reset', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    const result = cmsService.resetCmsDraftToOriginal(req.body?.scope || 'all', req.body?.target_key || '', req.admin);
    res.json({
      ...result,
      detected_images: cmsService.detectAllWebsiteImages(result.draft)
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to reset setting in draft.' });
  }
});

router.get('/cms/preview-payload', (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(getStorefrontPayload({ preview: true }));
  } catch (err) {
    res.status(500).json({ error: 'Failed to load CMS preview payload.' });
  }
});

router.get('/cms/fonts', (req, res) => {
  res.json({ custom_fonts: cmsService.listCustomFonts() });
});

router.post('/cms/fonts/upload', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  fontUpload.single('file')(req, res, err => {
    if (err) return res.status(400).json({ error: err.message || 'Font upload failed.' });
    if (!req.file) return res.status(400).json({ error: 'Please select a WOFF, WOFF2, TTF, or OTF font file.' });
    const fontName = String(req.body?.font_name || req.file.originalname.replace(/\.[^.]+$/, '')).trim();
    const fontFamily = String(req.body?.font_family || fontName).replace(/["';{}]/g, '').trim() || 'CustomBrandFont';
    const fontWeight = String(req.body?.font_weight || '400').trim() || '400';
    const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
    const fmt = ext === 'ttf' ? 'truetype' : ext === 'otf' ? 'opentype' : ext;
    const url = `/uploads/fonts/${req.file.filename}`;
    const info = db.prepare(`
      INSERT INTO custom_fonts (font_name, font_family, file_url, format, font_weight)
      VALUES (?, ?, ?, ?, ?)
    `).run(fontName, fontFamily, url, fmt, fontWeight);
    const font = db.prepare('SELECT * FROM custom_fonts WHERE id = ?').get(Number(info.lastInsertRowid));
    logActivity({ admin: req.admin, action: 'UPLOAD_FONT', entityType: 'custom_font', entityId: font.id, details: `Uploaded custom font ${fontFamily}`, ip: req.ip });
    res.status(201).json({ font, custom_fonts: cmsService.listCustomFonts() });
  });
});

router.delete('/cms/fonts/:id', requireRole('super_admin', 'manager'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const existing = db.prepare('SELECT * FROM custom_fonts WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Font not found.' });
  if (existing.file_url && existing.file_url.startsWith('/uploads/fonts/')) {
    const fp = path.join(UPLOAD_ROOT, existing.file_url.replace(/^\/uploads\//, ''));
    if (fs.existsSync(fp)) {
      try { fs.unlinkSync(fp); } catch (_) {}
    }
  }
  db.prepare('DELETE FROM custom_fonts WHERE id = ?').run(id);
  res.json({ ok: true, custom_fonts: cmsService.listCustomFonts() });
});

// ---- Plugin Management (WordPress-style Plugins + Functional Extensions) ----
router.get('/plugins', (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json({
      plugins: pluginService.listInstalledPlugins(),
      catalog: pluginService.listCatalogWithStatus({
        search: req.query.search || '',
        category: req.query.category || 'all'
      }),
      wp_bridge: pluginService.getWordPressBridgeStatus()
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load plugins.' });
  }
});

router.post('/plugins/check-updates', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    res.json(pluginService.checkPluginUpdates());
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to check plugin updates.' });
  }
});

router.get('/plugins/wp-directory', async (req, res) => {
  try {
    const data = await pluginService.searchWordPressDirectory(req.query.search || '');
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: err.message || 'WordPress.org directory lookup unavailable right now.' });
  }
});

router.post('/plugins/install', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const plugin = pluginService.installPluginBySlug(req.body?.slug, req.admin, {
      activate: Boolean(req.body?.activate)
    });
    res.status(201).json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Plugin installation failed.' });
  }
});

router.post('/plugins/install-custom', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const plugin = pluginService.installCustomPluginManifest(req.body?.manifest || req.body, req.admin);
    res.status(201).json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Custom plugin installation failed.' });
  }
});

router.post('/plugins/:id/activate', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const plugin = pluginService.togglePluginActivation(req.params.id, true, req.admin);
    res.json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to activate plugin.' });
  }
});

router.post('/plugins/:id/deactivate', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const plugin = pluginService.togglePluginActivation(req.params.id, false, req.admin);
    res.json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to deactivate plugin.' });
  }
});

router.post('/plugins/:id/update', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    const plugin = pluginService.updatePluginVersion(req.params.id, req.admin);
    res.json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update plugin.' });
  }
});

router.put('/plugins/:id/config', requireRole('super_admin', 'manager', 'editor'), (req, res) => {
  try {
    const plugin = pluginService.updatePluginConfig(req.params.id, req.body?.config || {}, req.admin);
    res.json({ plugin });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update plugin configuration.' });
  }
});

router.delete('/plugins/:id', requireRole('super_admin', 'manager'), (req, res) => {
  try {
    res.json(pluginService.deletePlugin(req.params.id, req.admin));
  } catch (err) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to remove plugin.' });
  }
});

module.exports = router;
