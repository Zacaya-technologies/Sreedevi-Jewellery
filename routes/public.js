const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const { db, transaction } = require('../db/database');
const {
  CUSTOMER_COOKIE,
  CUSTOMER_TTL_DAYS,
  hashToken,
  cookieOptions,
  createCustomerSession,
  getCustomerFromRequest
} = require('../middleware/auth');
const { getLatestRate, getRateApiConfig, getRateCategories, getRateCategoryById, getLatestRateMeta } = require('../services/ratesService');
const {
  getStorefrontPayload,
  getProducts,
  findProductByAnyId,
  getCustomPages,
  getCuratedCollections,
  getShowrooms,
  logActivity
} = require('../services/storefrontService');
const {
  calculateCheckoutTotals,
  generateNextInvoiceNumber,
  getStoreSettings
} = require('../services/pricingService');
const { generateInvoicePdfBuffer } = require('../services/pdfService');
const {
  sendContactNotificationEmail,
  sendOrderLifecycleEmail,
  sendPasswordResetEmail
} = require('../services/emailService');
const {
  getRazorpayConfig,
  getPublicRazorpayInfo,
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyCheckoutSignature,
  verifyWebhookSignature
} = require('../services/razorpayService');
const pluginService = require('../services/pluginService');

const router = express.Router();

const asyncHandler = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.' }
});

function normalizePhone(val) {
  const digits = String(val || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function estimateUnitPrice(product) {
  return Number(product.price) || 0;
}

router.get('/health', asyncHandler(async (req, res) => {
  try {
    const row = await db.get('SELECT 1 AS ok');
    res.json({ ok: Number(row?.ok) === 1, database: 'mysql', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Database unavailable' });
  }
}));

router.get('/storefront', asyncHandler(async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(await getStorefrontPayload());
  } catch (err) {
    console.error('Storefront error:', err);
    res.status(500).json({ error: 'Failed to load storefront data' });
  }
}));

router.get('/products', asyncHandler(async (req, res) => {
  try {
    const products = await getProducts({
      publishedOnly: true,
      categoryName: req.query.category || null,
      collection: req.query.collection || null,
      search: req.query.q || null
    });
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load products' });
  }
}));

router.get('/collections', asyncHandler(async (req, res) => {
  try {
    const collections = await getCuratedCollections({
      visibleOnly: true,
      search: req.query.q || null
    });
    res.json({ collections });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collections' });
  }
}));

router.get('/collections/:slug', asyncHandler(async (req, res) => {
  try {
    const clean = String(req.params.slug || '').trim().toLowerCase();
    const allCols = await getCuratedCollections({ visibleOnly: true });
    const collection = allCols.find(c => c.slug === clean || String(c.id) === clean);
    if (!collection) return res.status(404).json({ error: 'Collection not found.' });

    const allowedIds = new Set(collection.product_db_ids);
    let products = (await getProducts({
      publishedOnly: true,
      categoryName: req.query.category || null,
      search: req.query.q || null
    })).filter(p => allowedIds.has(p.db_id));

    res.json({ collection, products });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collection products' });
  }
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  try {
    const p = await findProductByAnyId(req.params.id);
    if (!p || !p.is_published) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json({ product: p });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load product' });
  }
}));

router.get('/pages/:slug', asyncHandler(async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const page = (await getCustomPages({ publishedOnly: true })).find(p => p.slug === slug);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    res.json({ page });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load page' });
  }
}));

router.get('/rates', asyncHandler(async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const [rates, meta] = await Promise.all([
      getRateCategories({ activeOnly: true }),
      getLatestRateMeta()
    ]);
    res.json({ rates, meta });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch active rates' });
  }
}));

router.get('/rates/current', asyncHandler(async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const [rate, config, categories, meta] = await Promise.all([
      getLatestRate(),
      getRateApiConfig(),
      getRateCategories({ activeOnly: true }),
      getLatestRateMeta()
    ]);
    res.json({ rate, config, categories, meta });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch current rates' });
  }
}));

router.get('/rates/:id', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (!id) return res.status(400).json({ error: 'Invalid rate ID.' });
  const row = await getRateCategoryById(id);
  if (!row || row.status !== 'Active') {
    return res.status(404).json({ error: 'Rate category not found.' });
  }
  res.set('Cache-Control', 'no-store');
  res.json({ rate: row });
}));

router.get('/showrooms', asyncHandler(async (req, res) => {
  try {
    res.json({ showrooms: await getShowrooms({ activeOnly: true }) });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load showrooms' });
  }
}));

router.post('/coupons/validate', authLimiter, asyncHandler(async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (!code) return res.status(400).json({ error: 'Please enter a coupon code.' });
    if (!items.length) return res.status(400).json({ error: 'Add items to your bag before applying a coupon.' });

    const totals = await calculateCheckoutTotals(items, code);
    res.json({
      ok: true,
      coupon_code: totals.coupon_code,
      subtotal: totals.subtotal,
      discount_amount: totals.discount_amount,
      shipping_amount: totals.shipping_amount,
      gst_amount: totals.gst_amount,
      gst_pct: totals.gst_pct,
      tax_inclusive: totals.tax_inclusive,
      total_amount: totals.total_amount
    });
  } catch (err) {
    res.status(err.statusCode || err.status || 400).json({ error: err.message || 'Invalid coupon code.' });
  }
}));

router.post('/enquiries', authLimiter, asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const message = String(req.body?.message || '').trim();
  const subject = String(req.body?.subject || req.body?.product_name || 'Website Enquiry').trim();

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
  if (phone.length < 7) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (message.length < 2) return res.status(400).json({ error: 'Please enter your message.' });

  const info = await db.run(
    `INSERT INTO enquiries (name, phone, email, message, status)
     VALUES (?, ?, ?, ?, 'New')`,
    name, phone, email, subject && subject !== 'Website Enquiry' ? `[${subject}] ${message}` : message
  );

  const id = Number(info.lastInsertRowid);
  let emailResult = { sent: false };
  try {
    emailResult = await sendContactNotificationEmail({ id, name, phone, email, message, subject });
  } catch (err) {
    emailResult = { sent: false, error: err.message };
  }

  res.status(201).json({
    ok: true,
    id,
    email_sent: !!emailResult.sent,
    message: 'Thank you! Your enquiry has been received and our team will contact you shortly.'
  });
}));

// ---- Customer Auth ----
router.post('/customer/register', authLimiter, asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = normalizePhone(req.body?.phone);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const address = String(req.body?.address || '').trim();
  const password = String(req.body?.password || '');

  if (name.length < 2) return res.status(400).json({ error: 'Enter your full name (min 2 characters).' });
  if (!/^\d{10}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const existing = await db.get(
    `SELECT id, password_hash FROM customers WHERE phone = ? OR (? != '' AND email = ?)`,
    phone, email, email
  );

  if (existing && existing.password_hash) {
    return res.status(409).json({ error: 'An account already exists with this mobile/email. Please login.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  let customerId;

  if (existing) {
    await db.run(
      `UPDATE customers SET name = ?, email = ?, address = ?, password_hash = ?, updated_at = NOW()
       WHERE id = ?`,
      name, email, address, hash, existing.id
    );
    customerId = existing.id;
  } else {
    const info = await db.run(
      `INSERT INTO customers (name, email, phone, address, password_hash)
       VALUES (?, ?, ?, ?, ?)`,
      name, email, phone, address, hash
    );
    customerId = Number(info.lastInsertRowid);
  }

  const { rawToken } = await createCustomerSession(customerId);
  res.cookie(CUSTOMER_COOKIE, rawToken, cookieOptions(CUSTOMER_TTL_DAYS * 86400 * 1000));

  const customer = await db.get('SELECT id, name, email, phone, address FROM customers WHERE id = ?', customerId);
  res.status(201).json({ customer });
}));

router.post('/customer/login', authLimiter, asyncHandler(async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Enter mobile number/email and password.' });
  }

  const phone = normalizePhone(identifier);
  const email = identifier.toLowerCase();

  const row = await db.get(
    `SELECT * FROM customers WHERE phone = ? OR (? != '' AND email = ?) LIMIT 1`,
    phone, email, email
  );

  if (!row || !row.password_hash || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid mobile/email or password.' });
  }

  const { rawToken } = await createCustomerSession(row.id);
  res.cookie(CUSTOMER_COOKIE, rawToken, cookieOptions(CUSTOMER_TTL_DAYS * 86400 * 1000));

  res.json({
    customer: { id: row.id, name: row.name, email: row.email, phone: row.phone, address: row.address }
  });
}));

router.post('/customer/logout', asyncHandler(async (req, res) => {
  const raw = req.cookies?.[CUSTOMER_COOKIE];
  if (raw) {
    await db.run('DELETE FROM customer_sessions WHERE token_hash = ?', hashToken(raw));
  }
  res.clearCookie(CUSTOMER_COOKIE, { path: '/' });
  res.json({ ok: true });
}));

router.get('/customer/me', asyncHandler(async (req, res) => {
  const customer = await getCustomerFromRequest(req);
  if (!customer) return res.json({ customer: null });
  res.json({
    customer: {
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      address: customer.address
    }
  });
}));

router.get('/customer/orders', asyncHandler(async (req, res) => {
  const customer = await getCustomerFromRequest(req);
  if (!customer) return res.status(401).json({ error: 'Login required' });

  const orders = await db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC', customer.id);
  const enriched = await Promise.all(orders.map(async o => {
    const [items, timeline] = await Promise.all([
      db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', o.id),
      db.all('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC', o.id)
    ]);
    return { ...o, items, timeline };
  }));

  res.json({ orders: enriched });
}));

router.put('/customer/profile', asyncHandler(async (req, res) => {
  const customer = await getCustomerFromRequest(req);
  if (!customer) return res.status(401).json({ error: 'Login required' });

  const name = String(req.body?.name ?? customer.name).trim();
  const email = String(req.body?.email ?? customer.email).trim().toLowerCase();
  const address = String(req.body?.address ?? customer.address).trim();
  if (name.length < 2) return res.status(400).json({ error: 'Enter your full name (min 2 characters).' });

  if (email) {
    const clash = await db.get('SELECT id FROM customers WHERE email = ? AND id != ?', email, customer.id);
    if (clash) return res.status(409).json({ error: 'Another account already uses this email address.' });
  }

  await db.run(
    'UPDATE customers SET name = ?, email = ?, address = ?, updated_at = NOW() WHERE id = ?',
    name, email, address, customer.id
  );

  const updated = await db.get('SELECT id, name, email, phone, address FROM customers WHERE id = ?', customer.id);
  res.json({ customer: updated });
}));

router.post('/customer/forgot-password', authLimiter, asyncHandler(async (req, res) => {
  const identifier = String(req.body?.identifier || req.body?.email || '').trim();
  if (!identifier) return res.status(400).json({ error: 'Enter your registered email address or mobile number.' });

  const phone = normalizePhone(identifier);
  const email = identifier.toLowerCase();
  const customer = await db.get(
    `SELECT * FROM customers WHERE (? != '' AND email = ?) OR (? != '' AND phone = ?) LIMIT 1`,
    email, email, phone, phone
  );

  if (customer && customer.email) {
    const rawToken = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = hashToken(rawToken);
    const expiresIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await db.run(
      'INSERT INTO password_reset_tokens (customer_id, token_hash, expires_at) VALUES (?, ?, ?)',
      customer.id, tokenHash, expiresIso
    );

    const origin = `${req.protocol}://${req.get('host')}`;
    try {
      await sendPasswordResetEmail(customer, rawToken, origin);
    } catch (err) {
      console.warn('Password reset email error:', err.message);
    }
  }

  res.json({
    ok: true,
    message: 'If an account with a registered email exists, password reset instructions have been sent.'
  });
}));

router.post('/customer/reset-password', authLimiter, asyncHandler(async (req, res) => {
  const token = String(req.body?.token || '').trim().toUpperCase();
  const password = String(req.body?.password || '');
  if (!token) return res.status(400).json({ error: 'Reset token is required.' });
  if (password.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });

  const row = await db.get(
    `SELECT * FROM password_reset_tokens
     WHERE token_hash = ? AND used_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    hashToken(token)
  );

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    return res.status(400).json({ error: 'Invalid or expired password reset token.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  await transaction(async () => {
    await db.run('UPDATE customers SET password_hash = ?, updated_at = NOW() WHERE id = ?', hash, row.customer_id);
    await db.run('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?', row.id);
    await db.run('DELETE FROM customer_sessions WHERE customer_id = ?', row.customer_id);
  });

  res.json({ ok: true, message: 'Password updated successfully. You can now sign in with your new password.' });
}));

router.get('/customer/orders/:id/invoice.pdf', asyncHandler(async (req, res) => {
  const customer = await getCustomerFromRequest(req);
  if (!customer) return res.status(401).json({ error: 'Login required' });

  const idOrNum = String(req.params.id || '').trim();
  const order = await db.get(
    'SELECT * FROM orders WHERE (CAST(id AS CHAR) = ? OR order_number = ?) LIMIT 1',
    idOrNum, idOrNum
  );

  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (Number(order.customer_id) !== Number(customer.id)) {
    return res.status(403).json({ error: 'Access denied to this invoice.' });
  }

  if (!order.invoice_number) {
    const inv = await generateNextInvoiceNumber(order.id);
    await db.run('UPDATE orders SET invoice_number = ?, invoice_generated_at = NOW() WHERE id = ?', inv, order.id);
    order.invoice_number = inv;
    order.invoice_generated_at = new Date().toISOString();
  }

  const [items, storeSettings] = await Promise.all([
    db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', order.id),
    getStoreSettings()
  ]);
  try {
    const pdfBuf = await generateInvoicePdfBuffer(order, items, storeSettings);
    const fname = String(order.invoice_number || order.order_number).replace(/[^a-zA-Z0-9_-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fname}.pdf"`);
    res.send(pdfBuf);
  } catch (err) {
    console.error('Customer invoice PDF error:', err);
    res.status(500).json({ error: 'Could not generate invoice PDF.' });
  }
}));

// ---- Shared Checkout Helpers & Order Creation ----
function validateCheckoutCustomer(body, loggedCustomer) {
  const customerName = String(body?.customer_name || loggedCustomer?.name || '').trim();
  const customerPhone = normalizePhone(body?.customer_phone || loggedCustomer?.phone || '');
  const customerEmail = String(body?.customer_email || loggedCustomer?.email || '').trim().toLowerCase();
  const shippingAddress = String(body?.shipping_address || loggedCustomer?.address || '').trim();
  const paymentMethod = String(body?.payment_method || 'Showroom Pickup / Pay at Store').trim();
  const notes = String(body?.notes || '').trim();
  const rawItems = Array.isArray(body?.items) ? body.items : [];

  if (customerName.length < 2) {
    const err = new Error('Please enter your full name.');
    err.status = 400;
    throw err;
  }
  if (!/^\d{10}$/.test(customerPhone)) {
    const err = new Error('Please enter a valid 10-digit mobile number.');
    err.status = 400;
    throw err;
  }
  if (shippingAddress.length < 5) {
    const err = new Error('Please enter your delivery address or pickup note.');
    err.status = 400;
    throw err;
  }
  if (!rawItems.length) {
    const err = new Error('Your bag is empty.');
    err.status = 400;
    throw err;
  }
  return { customerName, customerPhone, customerEmail, shippingAddress, paymentMethod, notes, rawItems };
}

async function priceAndValidateItems(rawItems) {
  const latestRate = await getLatestRate();
  let subtotal = 0;
  const lineItems = [];
  const qtyMap = new Map();

  for (const entry of rawItems) {
    const pid = String(entry.product_id || entry.id || '').trim();
    const qty = Math.max(1, Math.min(99, parseInt(entry.quantity || 1, 10) || 1));
    if (!pid) continue;
    qtyMap.set(pid, (qtyMap.get(pid) || 0) + qty);
  }
  if (!qtyMap.size) {
    const err = new Error('No valid products in order.');
    err.status = 400;
    throw err;
  }

  for (const [pid, qty] of qtyMap.entries()) {
    const product = await findProductByAnyId(pid);
    if (!product || !product.is_published) {
      const err = new Error(`Product "${pid}" is no longer available.`);
      err.status = 400;
      throw err;
    }
    if (product.stock_qty < qty) {
      const err = new Error(`Insufficient stock for "${product.name}". Only ${product.stock_qty} left.`);
      err.status = 409;
      throw err;
    }

    const unitPrice = estimateUnitPrice(product, latestRate);
    const lineTotal = Math.round(unitPrice * qty * 100) / 100;
    subtotal += lineTotal;

    lineItems.push({
      product_id: product.db_id,
      product_name: product.name,
      sku: product.sku,
      unit_price: unitPrice,
      quantity: qty,
      line_total: lineTotal
    });
  }
  return { subtotal: Math.round(subtotal * 100) / 100, lineItems };
}

async function upsertCustomerTx({ loggedCustomerId, customerName, customerPhone, customerEmail, shippingAddress }) {
  let customerId = loggedCustomerId || null;
  if (!customerId) {
    const existing = await db.get('SELECT id FROM customers WHERE phone = ?', customerPhone);
    if (existing) {
      customerId = existing.id;
      await db.run(
        `UPDATE customers
         SET name = ?,
             email = CASE WHEN ? != '' THEN ? ELSE email END,
             address = CASE WHEN ? != '' THEN ? ELSE address END,
             updated_at = NOW()
         WHERE id = ?`,
        customerName, customerEmail, customerEmail, shippingAddress, shippingAddress, customerId
      );
    } else {
      const custInfo = await db.run(
        'INSERT INTO customers (name, email, phone, address) VALUES (?, ?, ?, ?)',
        customerName, customerEmail, customerPhone, shippingAddress
      );
      customerId = Number(custInfo.lastInsertRowid);
    }
  } else {
    await db.run(
      `UPDATE customers
       SET address = CASE WHEN ? != '' THEN ? ELSE address END,
           email = CASE WHEN ? != '' THEN ? ELSE email END,
           updated_at = NOW()
       WHERE id = ?`,
      shippingAddress, shippingAddress, customerEmail, customerEmail, customerId
    );
  }
  return customerId;
}

async function insertOrderAndDecrementStockTx({
  customerId,
  customerName,
  customerEmail,
  customerPhone,
  shippingAddress,
  subtotal,
  discountAmount = 0,
  couponCode = '',
  couponId = null,
  shippingAmount = 0,
  gstAmount = 0,
  gstPct = 3,
  totalAmount = null,
  lineItems,
  paymentMethod,
  paymentStatus = 'Pending',
  orderStatus = 'Pending',
  paymentGateway = 'manual',
  razorpayOrderId = '',
  razorpayPaymentId = '',
  razorpaySignature = '',
  notes = ''
}) {
  for (const item of lineItems) {
    const prodBefore = await db.get('SELECT stock_qty FROM products WHERE id = ?', item.product_id);
    const upd = await db.run(
      `UPDATE products
       SET stock_qty = GREATEST(0, stock_qty - ?), sales_count = sales_count + ?, updated_at = NOW()
       WHERE id = ? AND stock_qty >= ?`,
      item.quantity, item.quantity, item.product_id, item.quantity
    );
    if (!upd.changes) {
      const err = new Error(`Insufficient stock for "${item.product_name}".`);
      err.status = 409;
      throw err;
    }
    item._prev_stock = Number(prodBefore?.stock_qty ?? 0);
  }

  const grandTotal = totalAmount !== null && totalAmount !== undefined ? Number(totalAmount) : Number(subtotal);
  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randTag = crypto.randomBytes(2).toString('hex').toUpperCase();
  const orderNumber = `SDJ-${dateTag}-${randTag}`;
  const invoiceNumber = await generateNextInvoiceNumber(0);

  const ordInfo = await db.run(
    `INSERT INTO orders (
      order_number, invoice_number, invoice_generated_at,
      customer_id, customer_name, customer_email, customer_phone, shipping_address,
      subtotal, discount_amount, coupon_code, shipping_amount, gst_amount, gst_pct, total_amount,
      payment_method, payment_status, order_status,
      payment_gateway, razorpay_order_id, razorpay_payment_id, razorpay_signature, notes
    ) VALUES (?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    orderNumber,
    invoiceNumber,
    customerId,
    customerName,
    customerEmail,
    customerPhone,
    shippingAddress,
    subtotal,
    discountAmount,
    couponCode,
    shippingAmount,
    gstAmount,
    gstPct,
    grandTotal,
    paymentMethod,
    paymentStatus,
    orderStatus,
    paymentGateway,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    notes
  );

  const orderId = Number(ordInfo.lastInsertRowid);
  for (const item of lineItems) {
    await db.run(
      `INSERT INTO order_items (
        order_id, product_id, product_name, sku, purity, weight_grams,
        gold_value, making_charges, wastage_amount, stone_charges, discount_amount, gst_amount, variant_name,
        unit_price, quantity, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      orderId,
      item.product_id,
      item.product_name,
      item.sku || '',
      item.purity || '',
      Number(item.weight_grams || 0),
      Number(item.gold_value || 0),
      Number(item.making_charges || 0),
      Number(item.wastage_amount || 0),
      Number(item.stone_charges || 0),
      Number(item.item_discount_amount || item.discount_amount || 0),
      Number(item.gst_amount || 0),
      item.variant_name || '',
      item.unit_price,
      item.quantity,
      item.line_total
    );
    await db.run(
      `INSERT INTO stock_movements (product_id, product_name, sku, change_qty, previous_qty, new_qty, reason, reference_type, reference_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, 'order_placed', 'order', ?, 'Checkout')`,
      item.product_id,
      item.product_name,
      item.sku || '',
      -Number(item.quantity),
      item._prev_stock,
      Math.max(0, item._prev_stock - Number(item.quantity)),
      String(orderId)
    );
  }

  if (couponId) {
    await db.run('UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = ?', couponId);
  }

  await db.run(
    `INSERT INTO order_status_history (order_id, status, note, changed_by)
     VALUES (?, ?, ?, ?)`,
    orderId,
    orderStatus,
    `${paymentStatus} — ${paymentGateway === 'razorpay' ? `Paid online via ${paymentMethod}` : `Order placed (${paymentMethod})`}`,
    customerName || 'Customer'
  );

  const created = await db.get('SELECT * FROM orders WHERE id = ?', orderId);
  created.items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', orderId);
  return created;
}

async function finalizeVerifiedRazorpayPayment({
  rzpOrderId,
  rzpPaymentId,
  rzpSignature = '',
  method = '',
  rawPayload = null
}) {
  return transaction(async () => {
    const payRow = await db.get('SELECT * FROM payments WHERE razorpay_order_id = ?', rzpOrderId);
    if (!payRow) {
      const err = new Error('Payment order reference not found.');
      err.status = 404;
      throw err;
    }

    // Duplicate prevention: return existing confirmed order idempotently
    if (payRow.order_id) {
      const existingOrder = await db.get('SELECT * FROM orders WHERE id = ?', payRow.order_id);
      if (existingOrder) {
        existingOrder.items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', existingOrder.id);
        return { duplicate: true, order: existingOrder, payment: payRow };
      }
    }
    const existingByPay = rzpPaymentId
      ? await db.get('SELECT * FROM orders WHERE razorpay_payment_id = ?', rzpPaymentId)
      : null;
    if (existingByPay) {
      existingByPay.items = await db.all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC', existingByPay.id);
      return { duplicate: true, order: existingByPay, payment: payRow };
    }

    let snapshot = {};
    try { snapshot = JSON.parse(payRow.raw_payload_json || '{}'); } catch {}
    const checkout = snapshot.checkout || {};
    const totals = await calculateCheckoutTotals(checkout.items || [], checkout.coupon_code || '');

    const customerId = await upsertCustomerTx({
      loggedCustomerId: payRow.customer_id,
      customerName: payRow.customer_name,
      customerPhone: payRow.customer_phone,
      customerEmail: payRow.customer_email,
      shippingAddress: checkout.shipping_address || 'Showroom Pickup'
    });

    const prettyMethod = method ? `Razorpay (${String(method).toUpperCase()})` : 'Razorpay Online';
    const order = await insertOrderAndDecrementStockTx({
      customerId,
      customerName: payRow.customer_name,
      customerEmail: payRow.customer_email,
      customerPhone: payRow.customer_phone,
      shippingAddress: checkout.shipping_address || 'Showroom Pickup',
      subtotal: totals.subtotal,
      discountAmount: totals.discount_amount,
      couponCode: totals.coupon_code,
      couponId: totals.coupon_id,
      shippingAmount: totals.shipping_amount,
      gstAmount: totals.gst_amount,
      gstPct: totals.gst_pct,
      totalAmount: Number(payRow.amount || totals.total_amount),
      lineItems: totals.items,
      paymentMethod: prettyMethod,
      paymentStatus: 'Paid',
      orderStatus: 'Confirmed',
      paymentGateway: 'razorpay',
      razorpayOrderId: rzpOrderId,
      razorpayPaymentId: rzpPaymentId,
      razorpaySignature: rzpSignature,
      notes: checkout.notes || ''
    });

    const nextPayload = JSON.stringify({ ...snapshot, verified: rawPayload || {} });
    await db.run(
      `UPDATE payments
       SET order_id = ?, order_number = ?, customer_id = ?, razorpay_payment_id = ?,
           razorpay_signature = CASE WHEN ? != '' THEN ? ELSE razorpay_signature END,
           method = CASE WHEN ? != '' THEN ? ELSE method END,
           status = 'Paid', failure_reason = '', raw_payload_json = ?, updated_at = NOW()
       WHERE id = ?`,
      order.id,
      order.order_number,
      customerId,
      rzpPaymentId,
      rzpSignature,
      rzpSignature,
      method,
      method,
      nextPayload,
      payRow.id
    );

    const updatedPayment = await db.get('SELECT * FROM payments WHERE id = ?', payRow.id);
    await logActivity({
      action: 'PAYMENT_VERIFIED',
      entityType: 'payment',
      entityId: payRow.id,
      details: `Order ${order.order_number} paid via ${prettyMethod} (${rzpPaymentId})`
    });
    return { duplicate: false, order, payment: updatedPayment };
  });
}

// ---- Optional Cash on Delivery / Showroom Pickup Checkout ----
router.post('/orders', authLimiter, asyncHandler(async (req, res) => {
  const loggedCustomer = await getCustomerFromRequest(req);
  try {
    const {
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      paymentMethod,
      notes,
      rawItems
    } = validateCheckoutCustomer(req.body, loggedCustomer);
    const couponCode = String(req.body?.coupon_code || '').trim();

    const result = await transaction(async () => {
      const totals = await calculateCheckoutTotals(rawItems, couponCode);
      const customerId = await upsertCustomerTx({
        loggedCustomerId: loggedCustomer?.id || null,
        customerName,
        customerPhone,
        customerEmail,
        shippingAddress
      });

      const order = await insertOrderAndDecrementStockTx({
        customerId,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
        subtotal: totals.subtotal,
        discountAmount: totals.discount_amount,
        couponCode: totals.coupon_code,
        couponId: totals.coupon_id,
        shippingAmount: totals.shipping_amount,
        gstAmount: totals.gst_amount,
        gstPct: totals.gst_pct,
        totalAmount: totals.total_amount,
        lineItems: totals.items,
        paymentMethod,
        paymentStatus: 'Pending',
        orderStatus: 'New',
        paymentGateway: 'manual',
        notes
      });

      await db.run(
        `INSERT INTO payments (
          order_id, order_number, customer_id, customer_name, customer_phone, customer_email,
          gateway, mode, amount, currency, method, status, raw_payload_json
        ) VALUES (?, ?, ?, ?, ?, ?, 'cod', 'manual', ?, 'INR', ?, 'Pending', '{}')`,
        order.id, order.order_number, customerId, customerName, customerPhone, customerEmail, totals.total_amount, paymentMethod
      );

      return order;
    });

    try {
      await sendOrderLifecycleEmail(result, result.items, 'order_confirmation', { attachInvoice: true });
    } catch (emailErr) {
      console.warn('Order confirmation email warning:', emailErr.message);
    }

    res.status(201).json({ ok: true, order: result });
  } catch (err) {
    res.status(err.statusCode || err.status || 500).json({ error: err.message || 'Could not place order.' });
  }
}));

// ---- Razorpay Checkout Endpoints ----
router.get('/payments/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(getPublicRazorpayInfo());
});

router.post('/payments/razorpay/create-order', authLimiter, asyncHandler(async (req, res) => {
  const loggedCustomer = await getCustomerFromRequest(req);
  try {
    const cfg = getRazorpayConfig();
    const {
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      notes,
      rawItems
    } = validateCheckoutCustomer(req.body, loggedCustomer);
    const couponCode = String(req.body?.coupon_code || '').trim();

    const totals = await calculateCheckoutTotals(rawItems, couponCode);
    if (totals.total_amount <= 0) {
      return res.status(400).json({
        error: 'Online payment requires priced items. For "Enquire" pieces, please choose Cash on Delivery or Showroom Pickup.'
      });
    }

    const receipt = `rcpt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const rzpOrder = await createRazorpayOrder({
      amountInr: totals.total_amount,
      receipt,
      notes: {
        customer_name: customerName,
        customer_phone: customerPhone,
        coupon_code: totals.coupon_code || '',
        shipping_address: shippingAddress.slice(0, 120)
      }
    });

    const snapshot = {
      checkout: {
        shipping_address: shippingAddress,
        notes,
        coupon_code: totals.coupon_code,
        items: totals.items.map(i => ({
          product_id: i.product_id,
          quantity: i.quantity,
          variant_name: i.variant_name || ''
        }))
      },
      totals: {
        subtotal: totals.subtotal,
        discount_amount: totals.discount_amount,
        shipping_amount: totals.shipping_amount,
        gst_amount: totals.gst_amount,
        total_amount: totals.total_amount
      },
      razorpay_order: rzpOrder
    };

    const payInfo = await db.run(
      `INSERT INTO payments (
        customer_id, customer_name, customer_phone, customer_email,
        gateway, mode, razorpay_order_id, amount, currency, method, status, raw_payload_json
      ) VALUES (?, ?, ?, ?, 'razorpay', ?, ?, ?, 'INR', 'razorpay', 'Pending', ?)`,
      loggedCustomer?.id || null,
      customerName,
      customerPhone,
      customerEmail,
      cfg.mode,
      rzpOrder.id,
      totals.total_amount,
      JSON.stringify(snapshot)
    );

    res.status(201).json({
      key_id: cfg.keyId,
      mode: cfg.mode,
      payment_record_id: Number(payInfo.lastInsertRowid),
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount,
      amount: totals.total_amount,
      totals: snapshot.totals,
      currency: rzpOrder.currency || 'INR',
      prefill: {
        name: customerName,
        email: customerEmail,
        contact: customerPhone
      }
    });
  } catch (err) {
    res.status(err.statusCode || err.status || 500).json({ error: err.message || 'Could not initialize Razorpay order.' });
  }
}));

router.post('/payments/razorpay/verify', authLimiter, asyncHandler(async (req, res) => {
  try {
    const rzpOrderId = String(req.body?.razorpay_order_id || '').trim();
    const rzpPaymentId = String(req.body?.razorpay_payment_id || '').trim();
    const rzpSignature = String(req.body?.razorpay_signature || '').trim();

    if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
      return res.status(400).json({ error: 'Missing Razorpay payment verification parameters.' });
    }

    if (!verifyCheckoutSignature({ orderId: rzpOrderId, paymentId: rzpPaymentId, signature: rzpSignature })) {
      await db.run(
        `UPDATE payments SET status = 'Failed', failure_reason = 'Invalid checkout signature', updated_at = NOW()
         WHERE razorpay_order_id = ? AND status = 'Pending'`,
        rzpOrderId
      );
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    let fetched = null;
    try {
      fetched = await fetchRazorpayPayment(rzpPaymentId);
    } catch {
      // Proceed even if secondary fetch fails when HMAC signature is verified
    }

    if (fetched && fetched.status === 'failed') {
      await db.run(
        `UPDATE payments SET razorpay_payment_id = ?, status = 'Failed', failure_reason = ?, updated_at = NOW()
         WHERE razorpay_order_id = ? AND status != 'Paid'`,
        rzpPaymentId, fetched.error_description || 'Payment failed at gateway', rzpOrderId
      );
      return res.status(400).json({ error: fetched.error_description || 'Payment failed.' });
    }

    const result = await finalizeVerifiedRazorpayPayment({
      rzpOrderId,
      rzpPaymentId,
      rzpSignature,
      method: fetched?.method || 'online',
      rawPayload: fetched || { source: 'checkout_verify' }
    });

    if (!result.duplicate && result.order) {
      try {
        await sendOrderLifecycleEmail(result.order, result.order.items, 'payment_paid', { attachInvoice: true });
      } catch (emailErr) {
        console.warn('Payment confirmation email warning:', emailErr.message);
      }
    }

    res.json({ ok: true, duplicate: result.duplicate, order: result.order, payment: result.payment });
  } catch (err) {
    res.status(err.statusCode || err.status || 500).json({ error: err.message || 'Could not verify Razorpay payment.' });
  }
}));

router.post('/payments/razorpay/failed', authLimiter, asyncHandler(async (req, res) => {
  const rzpOrderId = String(req.body?.razorpay_order_id || '').trim();
  const rzpPaymentId = String(req.body?.razorpay_payment_id || '').trim();
  const reason = String(req.body?.reason || 'Payment cancelled or failed by customer').trim().slice(0, 191);

  if (!rzpOrderId) return res.status(400).json({ error: 'Missing razorpay_order_id.' });
  await db.run(
    `UPDATE payments
     SET status = CASE WHEN status = 'Paid' THEN status ELSE 'Failed' END,
         razorpay_payment_id = CASE WHEN ? != '' AND razorpay_payment_id IS NULL THEN ? ELSE razorpay_payment_id END,
         failure_reason = CASE WHEN status = 'Paid' THEN failure_reason ELSE ? END,
         updated_at = NOW()
     WHERE razorpay_order_id = ?`,
    rzpPaymentId, rzpPaymentId, reason, rzpOrderId
  );

  res.json({ ok: true });
}));

router.post('/webhooks/razorpay', asyncHandler(async (req, res) => {
  const sig = req.get('X-Razorpay-Signature') || req.get('x-razorpay-signature');
  const rawBody = req.rawBody || JSON.stringify(req.body || {});
  if (!verifyWebhookSignature(rawBody, sig)) {
    return res.status(400).json({ error: 'Invalid webhook signature.' });
  }

  try {
    const evt = req.body || {};
    const eventName = String(evt.event || '');
    const payEntity = evt.payload?.payment?.entity;
    const refundEntity = evt.payload?.refund?.entity;

    if ((eventName === 'payment.captured' || eventName === 'order.paid') && payEntity) {
      const rzpOrderId = payEntity.order_id || evt.payload?.order?.entity?.id;
      const rzpPaymentId = payEntity.id;
      if (rzpOrderId && rzpPaymentId) {
        const payRow = await db.get('SELECT id FROM payments WHERE razorpay_order_id = ?', rzpOrderId);
        if (payRow) {
          await finalizeVerifiedRazorpayPayment({
            rzpOrderId,
            rzpPaymentId,
            method: payEntity.method || 'online',
            rawPayload: evt
          });
        }
      }
    } else if (eventName === 'payment.failed' && payEntity) {
      if (payEntity.order_id) {
        await db.run(
          `UPDATE payments
           SET status = CASE WHEN status = 'Paid' THEN status ELSE 'Failed' END,
               failure_reason = ?,
               updated_at = NOW()
           WHERE razorpay_order_id = ?`,
          payEntity.error_description || 'Payment failed (webhook)', payEntity.order_id
        );
      }
    } else if ((eventName === 'refund.processed' || eventName === 'refund.created') && refundEntity) {
      const rzpPaymentId = refundEntity.payment_id;
      const refAmtInr = Math.round(Number(refundEntity.amount || 0)) / 100;
      const pRow = await db.get('SELECT * FROM payments WHERE razorpay_payment_id = ?', rzpPaymentId);
      if (pRow) {
        const isFull = refAmtInr >= Number(pRow.amount || 0);
        const nextStatus = isFull ? 'Refunded' : 'Partially Refunded';
        await db.run(
          `UPDATE payments
           SET status = ?, refund_id = ?, refund_amount = ?, refunded_at = COALESCE(refunded_at, NOW()), updated_at = NOW()
           WHERE id = ?`,
          nextStatus, refundEntity.id || '', refAmtInr, pRow.id
        );
        if (pRow.order_id && isFull) {
          await db.run(
            `UPDATE orders SET payment_status = 'Refunded', refund_id = ?, refund_amount = ?, refund_status = 'Processed', updated_at = NOW()
             WHERE id = ?`,
            refundEntity.id || '', refAmtInr, pRow.order_id
          );
        }
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook error' });
  }
}));

// Safe read-only public endpoint for WordPress REST bridge plugin (never exposes WP credentials)
router.get('/plugins/wp-posts', async (req, res) => {
  try {
    const data = await pluginService.fetchWordPressBridgePosts();
    res.json(data);
  } catch (err) {
    res.status(502).json({ error: 'Failed to load WordPress content.' });
  }
});

module.exports = router;
