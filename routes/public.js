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
const { getLatestRate, getRateApiConfig } = require('../services/ratesService');
const {
  getStorefrontPayload,
  getProducts,
  findProductByAnyId,
  getCustomPages,
  getCuratedCollections,
  logActivity
} = require('../services/storefrontService');
const {
  getRazorpayConfig,
  getPublicRazorpayInfo,
  createRazorpayOrder,
  fetchRazorpayPayment,
  verifyCheckoutSignature,
  verifyWebhookSignature
} = require('../services/razorpayService');

const router = express.Router();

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

router.get('/health', (req, res) => {
  try {
    const row = db.prepare('SELECT 1 AS ok').get();
    res.json({ ok: row?.ok === 1, timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Database unavailable' });
  }
});

router.get('/storefront', (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    res.json(getStorefrontPayload());
  } catch (err) {
    console.error('Storefront error:', err);
    res.status(500).json({ error: 'Failed to load storefront data' });
  }
});

router.get('/products', (req, res) => {
  try {
    const products = getProducts({
      publishedOnly: true,
      categoryName: req.query.category || null,
      collection: req.query.collection || null,
      search: req.query.q || null
    });
    res.json({ products });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load products' });
  }
});

router.get('/collections', (req, res) => {
  try {
    const collections = getCuratedCollections({
      visibleOnly: true,
      search: req.query.q || null
    });
    res.json({ collections });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collections' });
  }
});

router.get('/collections/:slug', (req, res) => {
  try {
    const clean = String(req.params.slug || '').trim().toLowerCase();
    const allCols = getCuratedCollections({ visibleOnly: true });
    const collection = allCols.find(c => c.slug === clean || String(c.id) === clean);
    if (!collection) return res.status(404).json({ error: 'Collection not found.' });

    const allowedIds = new Set(collection.product_db_ids);
    let products = getProducts({
      publishedOnly: true,
      categoryName: req.query.category || null,
      search: req.query.q || null
    }).filter(p => allowedIds.has(p.db_id));

    res.json({ collection, products });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load collection products' });
  }
});

router.get('/products/:id', (req, res) => {
  try {
    const p = findProductByAnyId(req.params.id);
    if (!p || !p.is_published) {
      return res.status(404).json({ error: 'Product not found' });
    }
    res.json({ product: p });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load product' });
  }
});

router.get('/pages/:slug', (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const page = getCustomPages({ publishedOnly: true }).find(p => p.slug === slug);
    if (!page) return res.status(404).json({ error: 'Page not found' });
    res.json({ page });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load page' });
  }
});

router.get('/rates/current', (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const rate = getLatestRate();
    const config = getRateApiConfig();
    res.json({ rate, config });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch current rates' });
  }
});

router.post('/enquiries', authLimiter, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const email = String(req.body?.email || '').trim();
  const message = String(req.body?.message || '').trim();

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
  if (phone.length < 7) return res.status(400).json({ error: 'Please enter a valid phone number.' });
  if (message.length < 2) return res.status(400).json({ error: 'Please enter your message.' });

  const info = db.prepare(`
    INSERT INTO enquiries (name, phone, email, message, status)
    VALUES (?, ?, ?, ?, 'New')
  `).run(name, phone, email, message);

  res.status(201).json({
    ok: true,
    id: Number(info.lastInsertRowid),
    message: 'Thank you! We will contact you soon.'
  });
});

// ---- Customer Auth ----
router.post('/customer/register', authLimiter, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const phone = normalizePhone(req.body?.phone);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const address = String(req.body?.address || '').trim();
  const password = String(req.body?.password || '');

  if (name.length < 2) return res.status(400).json({ error: 'Enter your full name (min 2 characters).' });
  if (!/^\d{10}$/.test(phone)) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });

  const existing = db.prepare(`
    SELECT id, password_hash FROM customers WHERE phone = ? OR (? != '' AND email = ?)
  `).get(phone, email, email);

  if (existing && existing.password_hash) {
    return res.status(409).json({ error: 'An account already exists with this mobile/email. Please login.' });
  }

  const hash = bcrypt.hashSync(password, 10);
  let customerId;

  if (existing) {
    db.prepare(`
      UPDATE customers SET name = ?, email = ?, address = ?, password_hash = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(name, email, address, hash, existing.id);
    customerId = existing.id;
  } else {
    const info = db.prepare(`
      INSERT INTO customers (name, email, phone, address, password_hash)
      VALUES (?, ?, ?, ?, ?)
    `).run(name, email, phone, address, hash);
    customerId = Number(info.lastInsertRowid);
  }

  const { rawToken } = createCustomerSession(customerId);
  res.cookie(CUSTOMER_COOKIE, rawToken, cookieOptions(CUSTOMER_TTL_DAYS * 86400 * 1000));

  const customer = db.prepare('SELECT id, name, email, phone, address FROM customers WHERE id = ?').get(customerId);
  res.status(201).json({ customer });
});

router.post('/customer/login', authLimiter, (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  const password = String(req.body?.password || '');
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Enter mobile number/email and password.' });
  }

  const phone = normalizePhone(identifier);
  const email = identifier.toLowerCase();

  const row = db.prepare(`
    SELECT * FROM customers WHERE phone = ? OR (? != '' AND email = ?) LIMIT 1
  `).get(phone, email, email);

  if (!row || !row.password_hash || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid mobile/email or password.' });
  }

  const { rawToken } = createCustomerSession(row.id);
  res.cookie(CUSTOMER_COOKIE, rawToken, cookieOptions(CUSTOMER_TTL_DAYS * 86400 * 1000));

  res.json({
    customer: { id: row.id, name: row.name, email: row.email, phone: row.phone, address: row.address }
  });
});

router.post('/customer/logout', (req, res) => {
  const raw = req.cookies?.[CUSTOMER_COOKIE];
  if (raw) {
    db.prepare('DELETE FROM customer_sessions WHERE token_hash = ?').run(hashToken(raw));
  }
  res.clearCookie(CUSTOMER_COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/customer/me', (req, res) => {
  const customer = getCustomerFromRequest(req);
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
});

router.get('/customer/orders', (req, res) => {
  const customer = getCustomerFromRequest(req);
  if (!customer) return res.status(401).json({ error: 'Login required' });

  const orders = db.prepare(`
    SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC
  `).all(customer.id);

  const itemsStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC');
  const enriched = orders.map(o => ({
    ...o,
    items: itemsStmt.all(o.id)
  }));

  res.json({ orders: enriched });
});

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

function priceAndValidateItems(rawItems) {
  const latestRate = getLatestRate();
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
    const product = findProductByAnyId(pid);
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

function upsertCustomerTx({ loggedCustomerId, customerName, customerPhone, customerEmail, shippingAddress }) {
  let customerId = loggedCustomerId || null;
  if (!customerId) {
    const existing = db.prepare('SELECT id FROM customers WHERE phone = ?').get(customerPhone);
    if (existing) {
      customerId = existing.id;
      db.prepare(`
        UPDATE customers
        SET name = ?,
            email = CASE WHEN ? != '' THEN ? ELSE email END,
            address = CASE WHEN ? != '' THEN ? ELSE address END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(customerName, customerEmail, customerEmail, shippingAddress, shippingAddress, customerId);
    } else {
      const custInfo = db.prepare(`
        INSERT INTO customers (name, email, phone, address)
        VALUES (?, ?, ?, ?)
      `).run(customerName, customerEmail, customerPhone, shippingAddress);
      customerId = Number(custInfo.lastInsertRowid);
    }
  } else {
    db.prepare(`
      UPDATE customers
      SET address = CASE WHEN ? != '' THEN ? ELSE address END,
          email = CASE WHEN ? != '' THEN ? ELSE email END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(shippingAddress, shippingAddress, customerEmail, customerEmail, customerId);
  }
  return customerId;
}

function insertOrderAndDecrementStockTx({
  customerId,
  customerName,
  customerEmail,
  customerPhone,
  shippingAddress,
  subtotal,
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
  const updStock = db.prepare(`
    UPDATE products
    SET stock_qty = MAX(0, stock_qty - ?), sales_count = sales_count + ?, updated_at = datetime('now')
    WHERE id = ? AND stock_qty >= ?
  `);
  for (const item of lineItems) {
    const upd = updStock.run(item.quantity, item.quantity, item.product_id, item.quantity);
    if (!upd.changes) {
      const err = new Error(`Insufficient stock for "${item.product_name}".`);
      err.status = 409;
      throw err;
    }
  }

  const dateTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randTag = crypto.randomBytes(2).toString('hex').toUpperCase();
  const orderNumber = `SDJ-${dateTag}-${randTag}`;

  const ordInfo = db.prepare(`
    INSERT INTO orders (
      order_number, customer_id, customer_name, customer_email, customer_phone,
      shipping_address, subtotal, total_amount, payment_method, payment_status, order_status,
      payment_gateway, razorpay_order_id, razorpay_payment_id, razorpay_signature, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderNumber,
    customerId,
    customerName,
    customerEmail,
    customerPhone,
    shippingAddress,
    subtotal,
    subtotal,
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
  const insItem = db.prepare(`
    INSERT INTO order_items (order_id, product_id, product_name, sku, unit_price, quantity, line_total)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const item of lineItems) {
    insItem.run(orderId, item.product_id, item.product_name, item.sku, item.unit_price, item.quantity, item.line_total);
  }

  const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  created.items = lineItems;
  return created;
}

function finalizeVerifiedRazorpayPayment({
  rzpOrderId,
  rzpPaymentId,
  rzpSignature = '',
  method = '',
  rawPayload = null
}) {
  return transaction(() => {
    const payRow = db.prepare('SELECT * FROM payments WHERE razorpay_order_id = ?').get(rzpOrderId);
    if (!payRow) {
      const err = new Error('Payment order reference not found.');
      err.status = 404;
      throw err;
    }

    // Duplicate prevention: return existing confirmed order idempotently
    if (payRow.order_id) {
      const existingOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(payRow.order_id);
      if (existingOrder) {
        existingOrder.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(existingOrder.id);
        return { duplicate: true, order: existingOrder, payment: payRow };
      }
    }
    const existingByPay = rzpPaymentId
      ? db.prepare('SELECT * FROM orders WHERE razorpay_payment_id = ?').get(rzpPaymentId)
      : null;
    if (existingByPay) {
      existingByPay.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(existingByPay.id);
      return { duplicate: true, order: existingByPay, payment: payRow };
    }

    let snapshot = {};
    try { snapshot = JSON.parse(payRow.raw_payload_json || '{}'); } catch {}
    const checkout = snapshot.checkout || {};
    const { subtotal, lineItems } = priceAndValidateItems(checkout.items || []);

    const customerId = upsertCustomerTx({
      loggedCustomerId: payRow.customer_id,
      customerName: payRow.customer_name,
      customerPhone: payRow.customer_phone,
      customerEmail: payRow.customer_email,
      shippingAddress: checkout.shipping_address || 'Showroom Pickup'
    });

    const prettyMethod = method ? `Razorpay (${String(method).toUpperCase()})` : 'Razorpay Online';
    const order = insertOrderAndDecrementStockTx({
      customerId,
      customerName: payRow.customer_name,
      customerEmail: payRow.customer_email,
      customerPhone: payRow.customer_phone,
      shippingAddress: checkout.shipping_address || 'Showroom Pickup',
      subtotal: Number(payRow.amount || subtotal),
      lineItems,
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
    db.prepare(`
      UPDATE payments
      SET order_id = ?, order_number = ?, customer_id = ?, razorpay_payment_id = ?,
          razorpay_signature = CASE WHEN ? != '' THEN ? ELSE razorpay_signature END,
          method = CASE WHEN ? != '' THEN ? ELSE method END,
          status = 'Paid', failure_reason = '', raw_payload_json = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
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

    const updatedPayment = db.prepare('SELECT * FROM payments WHERE id = ?').get(payRow.id);
    logActivity({
      action: 'PAYMENT_VERIFIED',
      entityType: 'payment',
      entityId: payRow.id,
      details: `Order ${order.order_number} paid via ${prettyMethod} (${rzpPaymentId})`
    });
    return { duplicate: false, order, payment: updatedPayment };
  });
}

// ---- Optional Cash on Delivery / Showroom Pickup Checkout ----
router.post('/orders', authLimiter, (req, res) => {
  const loggedCustomer = getCustomerFromRequest(req);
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

    const result = transaction(() => {
      const { subtotal, lineItems } = priceAndValidateItems(rawItems);
      const customerId = upsertCustomerTx({
        loggedCustomerId: loggedCustomer?.id || null,
        customerName,
        customerPhone,
        customerEmail,
        shippingAddress
      });

      const order = insertOrderAndDecrementStockTx({
        customerId,
        customerName,
        customerEmail,
        customerPhone,
        shippingAddress,
        subtotal,
        lineItems,
        paymentMethod,
        paymentStatus: 'Pending',
        orderStatus: 'Pending',
        paymentGateway: 'manual',
        notes
      });

      // Record pending COD / Showroom payment entry in payments ledger
      db.prepare(`
        INSERT INTO payments (
          order_id, order_number, customer_id, customer_name, customer_phone, customer_email,
          gateway, mode, amount, currency, method, status
        ) VALUES (?, ?, ?, ?, ?, ?, 'cod', 'manual', ?, 'INR', ?, 'Pending')
      `).run(order.id, order.order_number, customerId, customerName, customerPhone, customerEmail, subtotal, paymentMethod);

      return order;
    });

    res.status(201).json({ ok: true, order: result });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not place order.' });
  }
});

// ---- Razorpay Checkout Endpoints ----
router.get('/payments/config', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(getPublicRazorpayInfo());
});

router.post('/payments/razorpay/create-order', authLimiter, async (req, res) => {
  const loggedCustomer = getCustomerFromRequest(req);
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

    const { subtotal, lineItems } = priceAndValidateItems(rawItems);
    if (subtotal <= 0) {
      return res.status(400).json({
        error: 'Online payment requires priced items. For "Enquire" pieces, please choose Cash on Delivery or Showroom Pickup.'
      });
    }

    const receipt = `rcpt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const rzpOrder = await createRazorpayOrder({
      amountInr: subtotal,
      receipt,
      notes: {
        customer_name: customerName,
        customer_phone: customerPhone,
        shipping_address: shippingAddress.slice(0, 120)
      }
    });

    const snapshot = {
      checkout: {
        shipping_address: shippingAddress,
        notes,
        items: lineItems.map(i => ({ product_id: i.product_id, quantity: i.quantity }))
      },
      razorpay_order: rzpOrder
    };

    const payInfo = db.prepare(`
      INSERT INTO payments (
        customer_id, customer_name, customer_phone, customer_email,
        gateway, mode, razorpay_order_id, amount, currency, method, status, raw_payload_json
      ) VALUES (?, ?, ?, ?, 'razorpay', ?, ?, ?, 'INR', 'razorpay', 'Pending', ?)
    `).run(
      loggedCustomer?.id || null,
      customerName,
      customerPhone,
      customerEmail,
      cfg.mode,
      rzpOrder.id,
      subtotal,
      JSON.stringify(snapshot)
    );

    res.status(201).json({
      key_id: cfg.keyId,
      mode: cfg.mode,
      payment_record_id: Number(payInfo.lastInsertRowid),
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount,
      amount: subtotal,
      currency: rzpOrder.currency || 'INR',
      prefill: {
        name: customerName,
        email: customerEmail,
        contact: customerPhone
      }
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not initialize Razorpay order.' });
  }
});

router.post('/payments/razorpay/verify', authLimiter, async (req, res) => {
  try {
    const rzpOrderId = String(req.body?.razorpay_order_id || '').trim();
    const rzpPaymentId = String(req.body?.razorpay_payment_id || '').trim();
    const rzpSignature = String(req.body?.razorpay_signature || '').trim();

    if (!rzpOrderId || !rzpPaymentId || !rzpSignature) {
      return res.status(400).json({ error: 'Missing Razorpay payment verification parameters.' });
    }

    if (!verifyCheckoutSignature({ orderId: rzpOrderId, paymentId: rzpPaymentId, signature: rzpSignature })) {
      db.prepare(`
        UPDATE payments SET status = 'Failed', failure_reason = 'Invalid checkout signature', updated_at = datetime('now')
        WHERE razorpay_order_id = ? AND status = 'Pending'
      `).run(rzpOrderId);
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    let fetched = null;
    try {
      fetched = await fetchRazorpayPayment(rzpPaymentId);
    } catch {
      // Proceed even if secondary fetch fails when HMAC signature is verified
    }

    if (fetched && fetched.status === 'failed') {
      db.prepare(`
        UPDATE payments SET razorpay_payment_id = ?, status = 'Failed', failure_reason = ?, updated_at = datetime('now')
        WHERE razorpay_order_id = ? AND status != 'Paid'
      `).run(rzpPaymentId, fetched.error_description || 'Payment failed at gateway', rzpOrderId);
      return res.status(400).json({ error: fetched.error_description || 'Payment failed.' });
    }

    const result = finalizeVerifiedRazorpayPayment({
      rzpOrderId,
      rzpPaymentId,
      rzpSignature,
      method: fetched?.method || 'online',
      rawPayload: fetched || { source: 'checkout_verify' }
    });

    res.json({ ok: true, duplicate: result.duplicate, order: result.order, payment: result.payment });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message || 'Could not verify Razorpay payment.' });
  }
});

router.post('/payments/razorpay/failed', authLimiter, (req, res) => {
  const rzpOrderId = String(req.body?.razorpay_order_id || '').trim();
  const rzpPaymentId = String(req.body?.razorpay_payment_id || '').trim();
  const reason = String(req.body?.reason || 'Payment cancelled or failed by customer').trim().slice(0, 300);

  if (!rzpOrderId) return res.status(400).json({ error: 'Missing razorpay_order_id.' });
  db.prepare(`
    UPDATE payments
    SET status = CASE WHEN status = 'Paid' THEN status ELSE 'Failed' END,
        razorpay_payment_id = CASE WHEN ? != '' AND razorpay_payment_id IS NULL THEN ? ELSE razorpay_payment_id END,
        failure_reason = CASE WHEN status = 'Paid' THEN failure_reason ELSE ? END,
        updated_at = datetime('now')
    WHERE razorpay_order_id = ?
  `).run(rzpPaymentId, rzpPaymentId, reason, rzpOrderId);

  res.json({ ok: true });
});

router.post('/webhooks/razorpay', (req, res) => {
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
        const payRow = db.prepare('SELECT id FROM payments WHERE razorpay_order_id = ?').get(rzpOrderId);
        if (payRow) {
          finalizeVerifiedRazorpayPayment({
            rzpOrderId,
            rzpPaymentId,
            method: payEntity.method || 'online',
            rawPayload: evt
          });
        }
      }
    } else if (eventName === 'payment.failed' && payEntity) {
      if (payEntity.order_id) {
        db.prepare(`
          UPDATE payments
          SET status = CASE WHEN status = 'Paid' THEN status ELSE 'Failed' END,
              failure_reason = ?,
              updated_at = datetime('now')
          WHERE razorpay_order_id = ?
        `).run(payEntity.error_description || 'Payment failed (webhook)', payEntity.order_id);
      }
    } else if ((eventName === 'refund.processed' || eventName === 'refund.created') && refundEntity) {
      const rzpPaymentId = refundEntity.payment_id;
      const refAmtInr = Math.round(Number(refundEntity.amount || 0)) / 100;
      const pRow = db.prepare('SELECT * FROM payments WHERE razorpay_payment_id = ?').get(rzpPaymentId);
      if (pRow) {
        const isFull = refAmtInr >= Number(pRow.amount || 0);
        const nextStatus = isFull ? 'Refunded' : 'Partially Refunded';
        db.prepare(`
          UPDATE payments
          SET status = ?, refund_id = ?, refund_amount = ?, refunded_at = COALESCE(refunded_at, datetime('now')), updated_at = datetime('now')
          WHERE id = ?
        `).run(nextStatus, refundEntity.id || '', refAmtInr, pRow.id);
        if (pRow.order_id && isFull) {
          db.prepare(`
            UPDATE orders SET payment_status = 'Refunded', refund_id = ?, refund_amount = ?, refund_status = 'Processed', updated_at = datetime('now')
            WHERE id = ?
          `).run(refundEntity.id || '', refAmtInr, pRow.order_id);
        }
      }
    }

    res.json({ received: true });
  } catch (err) {
    console.error('Webhook processing error:', err);
    res.status(500).json({ error: 'Webhook error' });
  }
});

module.exports = router;
