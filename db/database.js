const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const APP_ROOT = path.resolve(__dirname, '..');
const rawDbPath = process.env.DB_PATH || './data/shreedevi.db';
const DB_PATH = path.isAbsolute(rawDbPath) ? rawDbPath : path.resolve(APP_ROOT, rawDbPath);
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'super_admin' CHECK(role IN ('super_admin', 'manager', 'editor')),
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id INTEGER NOT NULL,
      csrf_token TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      banner_image TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      legacy_id TEXT UNIQUE,
      sku TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category_id INTEGER NOT NULL,
      collection_name TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      weight_grams REAL,
      purity TEXT NOT NULL DEFAULT '',
      stock_qty INTEGER NOT NULL DEFAULT 10,
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_published INTEGER NOT NULL DEFAULT 1,
      featured_image TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      sales_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS product_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      is_featured INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
      phone TEXT NOT NULL UNIQUE,
      address TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS customer_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NOT NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL,
      shipping_address TEXT NOT NULL DEFAULT '',
      subtotal REAL NOT NULL DEFAULT 0,
      total_amount REAL NOT NULL DEFAULT 0,
      payment_method TEXT NOT NULL DEFAULT 'Showroom / COD',
      payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK(payment_status IN ('Pending', 'Paid', 'Failed', 'Refunded')),
      order_status TEXT NOT NULL DEFAULT 'Pending' CHECK(order_status IN ('Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER,
      product_name TEXT NOT NULL,
      sku TEXT NOT NULL DEFAULT '',
      unit_price REAL NOT NULL DEFAULT 0,
      quantity INTEGER NOT NULL DEFAULT 1,
      line_total REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS metal_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gold_24k REAL NOT NULL,
      gold_22k REAL NOT NULL,
      gold_18k REAL NOT NULL,
      gold_14k REAL NOT NULL,
      gold_9k REAL NOT NULL,
      silver_1g REAL NOT NULL,
      gold_coin_1g REAL NOT NULL DEFAULT 0,
      silver_coin_1g REAL NOT NULL DEFAULT 0,
      gold_uplift_pct REAL NOT NULL DEFAULT 15.3,
      silver_uplift_pct REAL NOT NULL DEFAULT 18.6,
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual', 'api')),
      notes TEXT NOT NULL DEFAULT '',
      updated_by TEXT NOT NULL DEFAULT 'System',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS rate_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_name TEXT NOT NULL UNIQUE,
      price_type TEXT NOT NULL DEFAULT 'Gold' CHECK(price_type IN ('Gold', 'Silver', 'Custom')),
      price_per_gram REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Inactive')),
      display_order INTEGER NOT NULL DEFAULT 0,
      image_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('manual', 'api')),
      updated_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS website_content (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      url TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      folder TEXT NOT NULL DEFAULT 'general',
      alt_text TEXT NOT NULL DEFAULT '',
      is_builtin INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New', 'Contacted', 'Resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS nav_menus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id INTEGER,
      label TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '#/',
      menu_type TEXT NOT NULL DEFAULT 'link',
      group_title TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      open_in_new_tab INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (parent_id) REFERENCES nav_menus(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER,
      order_number TEXT NOT NULL DEFAULT '',
      customer_id INTEGER,
      customer_name TEXT NOT NULL DEFAULT '',
      customer_phone TEXT NOT NULL DEFAULT '',
      customer_email TEXT NOT NULL DEFAULT '',
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      mode TEXT NOT NULL DEFAULT 'test',
      razorpay_order_id TEXT UNIQUE,
      razorpay_payment_id TEXT UNIQUE,
      razorpay_signature TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'INR',
      method TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Authorized', 'Paid', 'Failed', 'Refunded', 'Partially Refunded')),
      failure_reason TEXT NOT NULL DEFAULT '',
      refund_id TEXT NOT NULL DEFAULT '',
      refund_amount REAL NOT NULL DEFAULT 0,
      refund_reason TEXT NOT NULL DEFAULT '',
      refunded_at TEXT,
      raw_payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS curated_collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      cover_image TEXT NOT NULL DEFAULT '',
      banner_image TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_visible INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS curated_collection_products (
      collection_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (collection_id, product_id),
      FOREIGN KEY (collection_id) REFERENCES curated_collections(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS custom_pages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published')),
      sections_json TEXT NOT NULL DEFAULT '[]',
      design_json TEXT NOT NULL DEFAULT '{}',
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      seo_keywords TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS coupons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT NOT NULL DEFAULT '',
      discount_type TEXT NOT NULL DEFAULT 'percent' CHECK(discount_type IN ('percent', 'fixed')),
      discount_value REAL NOT NULL DEFAULT 0,
      max_discount REAL NOT NULL DEFAULT 0,
      min_order_value REAL NOT NULL DEFAULT 0,
      usage_limit INTEGER NOT NULL DEFAULT 0,
      used_count INTEGER NOT NULL DEFAULT 0,
      category_ids_json TEXT NOT NULL DEFAULT '[]',
      product_ids_json TEXT NOT NULL DEFAULT '[]',
      starts_at TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS showrooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      hours TEXT NOT NULL DEFAULT '',
      maps_url TEXT NOT NULL DEFAULT '',
      embed_url TEXT NOT NULL DEFAULT '',
      directions_url TEXT NOT NULL DEFAULT '',
      is_primary INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      changed_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER,
      product_name TEXT NOT NULL DEFAULT '',
      sku TEXT NOT NULL DEFAULT '',
      change_qty INTEGER NOT NULL DEFAULT 0,
      previous_qty INTEGER NOT NULL DEFAULT 0,
      new_qty INTEGER NOT NULL DEFAULT 0,
      reason TEXT NOT NULL DEFAULT '',
      reference_type TEXT NOT NULL DEFAULT '',
      reference_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '',
      event_type TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'sent',
      provider_id TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      admin_name TEXT NOT NULL DEFAULT 'System',
      admin_email TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL DEFAULT '',
      entity_id TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      ip TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS button_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      button_key TEXT UNIQUE NOT NULL,
      page_name TEXT NOT NULL DEFAULT 'Home',
      button_name TEXT NOT NULL,
      button_url TEXT NOT NULL DEFAULT '#/',
      link_target TEXT NOT NULL DEFAULT '_self',
      is_enabled INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cms_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_num INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'snapshot')),
      config_json TEXT NOT NULL DEFAULT '{}',
      summary TEXT NOT NULL DEFAULT '',
      changes_json TEXT NOT NULL DEFAULT '[]',
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS custom_fonts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      font_name TEXT NOT NULL,
      font_family TEXT NOT NULL,
      file_url TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'woff2',
      font_weight TEXT NOT NULL DEFAULT '400',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plugins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      author TEXT NOT NULL DEFAULT 'Shree Devi Studio',
      version TEXT NOT NULL DEFAULT '1.0.0',
      latest_version TEXT NOT NULL DEFAULT '1.0.0',
      category TEXT NOT NULL DEFAULT 'storefront',
      is_active INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}',
      manifest_json TEXT NOT NULL DEFAULT '{}',
      installed_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
    CREATE INDEX IF NOT EXISTS idx_products_published ON products(is_published);
    CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
    CREATE INDEX IF NOT EXISTS idx_media_folder ON media_files(folder);
    CREATE INDEX IF NOT EXISTS idx_nav_menus_parent ON nav_menus(parent_id, display_order);
    CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    CREATE INDEX IF NOT EXISTS idx_curated_col_order ON curated_collections(display_order, is_visible);
    CREATE INDEX IF NOT EXISTS idx_curated_col_prod ON curated_collection_products(product_id);
    CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);
    CREATE INDEX IF NOT EXISTS idx_showrooms_order ON showrooms(display_order, is_active);
    CREATE INDEX IF NOT EXISTS idx_order_hist_order ON order_status_history(order_id);
    CREATE INDEX IF NOT EXISTS idx_stock_mov_prod ON stock_movements(product_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_rate_cat_order ON rate_categories(display_order, status);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at);
  `);

  const ensureColumn = (table, col, defSql) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
    if (!cols.includes(col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${defSql}`);
    }
  };

  ensureColumn('nav_menus', 'icon', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('rate_categories', 'image_url', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'barcode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'pricing_mode', "TEXT NOT NULL DEFAULT 'manual'");
  ensureColumn('products', 'net_weight_grams', 'REAL');
  ensureColumn('products', 'making_charge_type', "TEXT NOT NULL DEFAULT 'flat'");
  ensureColumn('products', 'making_charge_value', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('products', 'wastage_pct', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('products', 'stone_charges', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('products', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('products', 'gst_pct', 'REAL');
  ensureColumn('products', 'variants_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('products', 'low_stock_threshold', 'INTEGER NOT NULL DEFAULT 5');
  ensureColumn('products', 'style', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('products', 'availability', "TEXT NOT NULL DEFAULT ''");

  ensureColumn('order_items', 'purity', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('order_items', 'weight_grams', 'REAL');
  ensureColumn('order_items', 'gold_value', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'making_charges', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'wastage_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'stone_charges', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'gst_amount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('order_items', 'variant_name', "TEXT NOT NULL DEFAULT ''");

  const ordCols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
  if (!ordCols.includes('invoice_number')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE orders_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_number TEXT NOT NULL UNIQUE,
        invoice_number TEXT NOT NULL DEFAULT '',
        invoice_generated_at TEXT,
        customer_id INTEGER NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL,
        shipping_address TEXT NOT NULL DEFAULT '',
        subtotal REAL NOT NULL DEFAULT 0,
        coupon_code TEXT NOT NULL DEFAULT '',
        discount_amount REAL NOT NULL DEFAULT 0,
        shipping_amount REAL NOT NULL DEFAULT 0,
        gst_amount REAL NOT NULL DEFAULT 0,
        gst_pct REAL NOT NULL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        payment_method TEXT NOT NULL DEFAULT 'Showroom / COD',
        payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK(payment_status IN ('Pending', 'Paid', 'Failed', 'Partially Refunded', 'Refunded')),
        order_status TEXT NOT NULL DEFAULT 'New' CHECK(order_status IN ('Pending', 'New', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded')),
        payment_gateway TEXT NOT NULL DEFAULT 'manual',
        razorpay_order_id TEXT NOT NULL DEFAULT '',
        razorpay_payment_id TEXT NOT NULL DEFAULT '',
        razorpay_signature TEXT NOT NULL DEFAULT '',
        refund_id TEXT NOT NULL DEFAULT '',
        refund_amount REAL NOT NULL DEFAULT 0,
        refund_status TEXT NOT NULL DEFAULT 'None',
        courier_name TEXT NOT NULL DEFAULT '',
        tracking_id TEXT NOT NULL DEFAULT '',
        tracking_url TEXT NOT NULL DEFAULT '',
        shipped_at TEXT,
        delivered_at TEXT,
        return_status TEXT NOT NULL DEFAULT 'None',
        return_reason TEXT NOT NULL DEFAULT '',
        returned_at TEXT,
        restocked INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
      );
      INSERT INTO orders_v2 (
        id, order_number, customer_id, customer_name, customer_email, customer_phone,
        shipping_address, subtotal, total_amount, payment_method, payment_status, order_status,
        payment_gateway, razorpay_order_id, razorpay_payment_id, razorpay_signature,
        refund_id, refund_amount, refund_status, notes, created_at, updated_at
      )
      SELECT
        id, order_number, customer_id, customer_name, customer_email, customer_phone,
        shipping_address, subtotal, total_amount, payment_method, payment_status, order_status,
        COALESCE(payment_gateway, 'manual'), COALESCE(razorpay_order_id, ''), COALESCE(razorpay_payment_id, ''), COALESCE(razorpay_signature, ''),
        COALESCE(refund_id, ''), COALESCE(refund_amount, 0), COALESCE(refund_status, 'None'), notes, created_at, updated_at
      FROM orders;
      DROP TABLE orders;
      ALTER TABLE orders_v2 RENAME TO orders;
      CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
      CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(order_status);
      CREATE INDEX IF NOT EXISTS idx_orders_invoice ON orders(invoice_number);
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const payCols = db.prepare('PRAGMA table_info(payments)').all().map(c => c.name);
  if (!payCols.includes('gateway')) {
    db.exec(`
      CREATE TABLE payments_v2 (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER,
        order_number TEXT NOT NULL DEFAULT '',
        customer_id INTEGER,
        customer_name TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        customer_email TEXT NOT NULL DEFAULT '',
        gateway TEXT NOT NULL DEFAULT 'razorpay',
        mode TEXT NOT NULL DEFAULT 'test',
        razorpay_order_id TEXT UNIQUE,
        razorpay_payment_id TEXT UNIQUE,
        razorpay_signature TEXT NOT NULL DEFAULT '',
        amount REAL NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'INR',
        method TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Authorized', 'Paid', 'Failed', 'Refunded', 'Partially Refunded')),
        failure_reason TEXT NOT NULL DEFAULT '',
        refund_id TEXT NOT NULL DEFAULT '',
        refund_amount REAL NOT NULL DEFAULT 0,
        refund_reason TEXT NOT NULL DEFAULT '',
        refunded_at TEXT,
        raw_payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
        FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
      );
      INSERT INTO payments_v2 (
        id, order_id, order_number, customer_id, customer_name, customer_phone, customer_email,
        gateway, mode, razorpay_order_id, razorpay_payment_id, razorpay_signature,
        amount, currency, method, status, failure_reason, raw_payload_json, created_at, updated_at
      )
      SELECT
        id, order_id, order_number, customer_id, customer_name, customer_phone, customer_email,
        COALESCE(payment_gateway, 'razorpay'), COALESCE(payment_mode, 'test'), razorpay_order_id, razorpay_payment_id, razorpay_signature,
        amount, currency, COALESCE(payment_method_detail, ''),
        CASE WHEN status IN ('Pending','Authorized','Paid','Failed','Refunded','Partially Refunded') THEN status ELSE 'Pending' END,
        COALESCE(error_reason, ''), COALESCE(checkout_payload_json, '{}'), created_at, updated_at
      FROM payments;
      DROP TABLE payments;
      ALTER TABLE payments_v2 RENAME TO payments;
      CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
      CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
    `);
  }
}

function transaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch (_) {}
    throw err;
  }
}

initSchema();

module.exports = {
  db,
  DB_PATH,
  transaction
};
