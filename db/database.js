const { AsyncLocalStorage } = require('async_hooks');
const { pool, testConnection } = require('./mysql');

const txStorage = new AsyncLocalStorage();

function unpackArgs(args) {
  if (args.length === 1 && Array.isArray(args[0])) return args[0];
  return args;
}

/**
 * Formats a Date or ISO date string into MySQL DATETIME ('YYYY-MM-DD HH:MM:SS').
 * Leaves values already in MySQL format intact and returns null for invalid/empty inputs.
 */
function toMysqlDateTime(val) {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return null;
    return val.toISOString().slice(0, 19).replace('T', ' ');
  }
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) return s.slice(0, 19);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

const db = {
  async all(sql, ...args) {
    const conn = txStorage.getStore() || pool;
    const [rows] = await conn.query(sql, unpackArgs(args));
    return rows;
  },

  async get(sql, ...args) {
    const rows = await this.all(sql, ...args);
    return rows[0] || undefined;
  },

  async run(sql, ...args) {
    const conn = txStorage.getStore() || pool;
    const [result] = await conn.query(sql, unpackArgs(args));
    return {
      insertId: result.insertId,
      lastInsertRowid: result.insertId,
      affectedRows: result.affectedRows,
      changes: result.affectedRows
    };
  },

  async exec(sql) {
    const conn = txStorage.getStore() || pool;
    await conn.query(sql);
  }
};

/**
 * Executes an async callback inside a MySQL transaction.
 * Nested transaction() calls share the active AsyncLocalStorage connection.
 */
async function transaction(fn) {
  const existingConn = txStorage.getStore();
  if (existingConn) {
    return fn(existingConn);
  }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const res = await txStorage.run(conn, () => fn(conn));
    await conn.commit();
    return res;
  } catch (err) {
    try { await conn.rollback(); } catch (_) {}
    throw err;
  } finally {
    conn.release();
  }
}

async function ensureColumn(table, col, colDefSql) {
  const row = await db.get(
    `SELECT COLUMN_NAME AS col_name
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    table,
    col
  );
  if (!row) {
    await db.exec(`ALTER TABLE \`${table}\` ADD COLUMN \`${col}\` ${colDefSql}`);
  }
}

async function ensureIndex(table, indexName, colsSql) {
  const row = await db.get(
    `SELECT INDEX_NAME AS idx_name
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?
     LIMIT 1`,
    table,
    indexName
  );
  if (!row) {
    await db.exec(`CREATE INDEX \`${indexName}\` ON \`${table}\` (${colsSql})`);
  }
}

let schemaInitialized = false;

/**
 * Non-destructive MySQL schema verification.
 * Uses CREATE TABLE IF NOT EXISTS & additive ALTER checks only; never drops or truncates tables.
 */
async function initSchema() {
  if (schemaInitialized) return;

  const statements = [
    `CREATE TABLE IF NOT EXISTS admins (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL,
      email VARCHAR(191) NOT NULL UNIQUE,
      password_hash VARCHAR(191) NOT NULL,
      role VARCHAR(191) NOT NULL DEFAULT 'super_admin',
      is_active BIGINT(20) NOT NULL DEFAULT 1,
      last_login_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS admin_sessions (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      token_hash VARCHAR(191) NOT NULL UNIQUE,
      admin_id BIGINT(20) NOT NULL,
      csrf_token VARCHAR(191) NOT NULL,
      ip VARCHAR(191) NULL,
      user_agent VARCHAR(191) NULL,
      expires_at VARCHAR(191) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_admin_sessions_admin FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS categories (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL UNIQUE,
      slug VARCHAR(191) NOT NULL UNIQUE,
      description LONGTEXT NOT NULL,
      banner_image VARCHAR(191) NOT NULL DEFAULT '',
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      is_active BIGINT(20) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS collections (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL UNIQUE,
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      is_active BIGINT(20) NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS products (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      legacy_id VARCHAR(191) UNIQUE NULL,
      sku VARCHAR(191) NOT NULL DEFAULT '',
      name VARCHAR(191) NOT NULL,
      description LONGTEXT NOT NULL,
      category_id BIGINT(20) NOT NULL,
      collection_name VARCHAR(191) NOT NULL DEFAULT '',
      price DOUBLE NOT NULL DEFAULT 0,
      mrp DOUBLE NOT NULL DEFAULT 0,
      weight_grams DOUBLE NULL,
      purity VARCHAR(191) NOT NULL DEFAULT '',
      stock_qty BIGINT(20) NOT NULL DEFAULT 10,
      is_featured BIGINT(20) NOT NULL DEFAULT 0,
      is_published BIGINT(20) NOT NULL DEFAULT 1,
      featured_image VARCHAR(191) NOT NULL DEFAULT '',
      meta_json LONGTEXT NOT NULL,
      sales_count BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      barcode VARCHAR(191) NOT NULL DEFAULT '',
      pricing_mode VARCHAR(191) NOT NULL DEFAULT 'manual',
      net_weight_grams DOUBLE NULL,
      making_charge_type VARCHAR(191) NOT NULL DEFAULT 'flat',
      making_charge_value DOUBLE NOT NULL DEFAULT 0,
      wastage_pct DOUBLE NOT NULL DEFAULT 0,
      stone_charges DOUBLE NOT NULL DEFAULT 0,
      discount_amount DOUBLE NOT NULL DEFAULT 0,
      gst_pct DOUBLE NULL,
      variants_json LONGTEXT NOT NULL,
      low_stock_threshold BIGINT(20) NOT NULL DEFAULT 5,
      style VARCHAR(191) NOT NULL DEFAULT '',
      availability VARCHAR(191) NOT NULL DEFAULT '',
      CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS product_images (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      product_id BIGINT(20) NOT NULL,
      image_url VARCHAR(191) NOT NULL,
      is_featured BIGINT(20) NOT NULL DEFAULT 0,
      sort_order BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_prod_imgs_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS customers (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL,
      email VARCHAR(191) NOT NULL DEFAULT '',
      phone VARCHAR(191) NOT NULL UNIQUE,
      address LONGTEXT NOT NULL,
      password_hash VARCHAR(191) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS customer_sessions (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      token_hash VARCHAR(191) NOT NULL UNIQUE,
      customer_id BIGINT(20) NOT NULL,
      expires_at VARCHAR(191) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_cust_sess_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS orders (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_number VARCHAR(191) NOT NULL UNIQUE,
      invoice_number VARCHAR(191) NOT NULL DEFAULT '',
      invoice_generated_at DATETIME NULL,
      customer_id BIGINT(20) NOT NULL,
      customer_name VARCHAR(191) NOT NULL,
      customer_email VARCHAR(191) NOT NULL DEFAULT '',
      customer_phone VARCHAR(191) NOT NULL,
      shipping_address LONGTEXT NOT NULL,
      subtotal DOUBLE NOT NULL DEFAULT 0,
      coupon_code VARCHAR(191) NOT NULL DEFAULT '',
      discount_amount DOUBLE NOT NULL DEFAULT 0,
      shipping_amount DOUBLE NOT NULL DEFAULT 0,
      gst_amount DOUBLE NOT NULL DEFAULT 0,
      gst_pct DOUBLE NOT NULL DEFAULT 0,
      total_amount DOUBLE NOT NULL DEFAULT 0,
      payment_method VARCHAR(191) NOT NULL DEFAULT 'Showroom / COD',
      payment_status VARCHAR(191) NOT NULL DEFAULT 'Pending',
      order_status VARCHAR(191) NOT NULL DEFAULT 'New',
      payment_gateway VARCHAR(191) NOT NULL DEFAULT 'manual',
      razorpay_order_id VARCHAR(191) NOT NULL DEFAULT '',
      razorpay_payment_id VARCHAR(191) NOT NULL DEFAULT '',
      razorpay_signature VARCHAR(191) NOT NULL DEFAULT '',
      refund_id VARCHAR(191) NOT NULL DEFAULT '',
      refund_amount DOUBLE NOT NULL DEFAULT 0,
      refund_status VARCHAR(191) NOT NULL DEFAULT 'None',
      courier_name VARCHAR(191) NOT NULL DEFAULT '',
      tracking_id VARCHAR(191) NOT NULL DEFAULT '',
      tracking_url VARCHAR(191) NOT NULL DEFAULT '',
      shipped_at DATETIME NULL,
      delivered_at DATETIME NULL,
      return_status VARCHAR(191) NOT NULL DEFAULT 'None',
      return_reason VARCHAR(191) NOT NULL DEFAULT '',
      returned_at DATETIME NULL,
      restocked BIGINT(20) NOT NULL DEFAULT 0,
      notes LONGTEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS order_items (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_id BIGINT(20) NOT NULL,
      product_id BIGINT(20) NULL,
      product_name VARCHAR(191) NOT NULL,
      sku VARCHAR(191) NOT NULL DEFAULT '',
      unit_price DOUBLE NOT NULL DEFAULT 0,
      quantity BIGINT(20) NOT NULL DEFAULT 1,
      line_total DOUBLE NOT NULL DEFAULT 0,
      purity VARCHAR(191) NOT NULL DEFAULT '',
      weight_grams DOUBLE NULL,
      gold_value DOUBLE NOT NULL DEFAULT 0,
      making_charges DOUBLE NOT NULL DEFAULT 0,
      wastage_amount DOUBLE NOT NULL DEFAULT 0,
      stone_charges DOUBLE NOT NULL DEFAULT 0,
      discount_amount DOUBLE NOT NULL DEFAULT 0,
      gst_amount DOUBLE NOT NULL DEFAULT 0,
      variant_name VARCHAR(191) NOT NULL DEFAULT '',
      CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
      CONSTRAINT fk_order_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS metal_rates (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      gold_24k DOUBLE NOT NULL,
      gold_22k DOUBLE NOT NULL,
      gold_18k DOUBLE NOT NULL,
      gold_14k DOUBLE NOT NULL,
      gold_9k DOUBLE NOT NULL,
      silver_1g DOUBLE NOT NULL,
      gold_coin_1g DOUBLE NOT NULL DEFAULT 0,
      silver_coin_1g DOUBLE NOT NULL DEFAULT 0,
      gold_uplift_pct DOUBLE NOT NULL DEFAULT 15.3,
      silver_uplift_pct DOUBLE NOT NULL DEFAULT 18.6,
      source VARCHAR(191) NOT NULL DEFAULT 'manual',
      notes LONGTEXT NOT NULL,
      updated_by VARCHAR(191) NOT NULL DEFAULT 'System',
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS rate_categories (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      category_name VARCHAR(191) NOT NULL UNIQUE,
      price_type VARCHAR(191) NOT NULL DEFAULT 'Gold',
      price_per_gram DOUBLE NOT NULL DEFAULT 0,
      status VARCHAR(191) NOT NULL DEFAULT 'Active',
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      source VARCHAR(191) NOT NULL DEFAULT 'manual',
      updated_by VARCHAR(191) NOT NULL DEFAULT 'System',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      image_url VARCHAR(191) NOT NULL DEFAULT ''
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS website_content (
      \`key\` VARCHAR(191) NOT NULL PRIMARY KEY,
      value_json LONGTEXT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS media_files (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      filename VARCHAR(191) NOT NULL,
      original_name VARCHAR(191) NOT NULL,
      url VARCHAR(191) NOT NULL UNIQUE,
      mime_type VARCHAR(191) NOT NULL,
      size_bytes BIGINT(20) NOT NULL DEFAULT 0,
      folder VARCHAR(191) NOT NULL DEFAULT 'general',
      alt_text VARCHAR(191) NOT NULL DEFAULT '',
      is_builtin BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS enquiries (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL,
      phone VARCHAR(191) NOT NULL,
      email VARCHAR(191) NOT NULL DEFAULT '',
      message LONGTEXT NOT NULL,
      status VARCHAR(191) NOT NULL DEFAULT 'New',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS nav_menus (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      parent_id BIGINT(20) NULL,
      label VARCHAR(191) NOT NULL,
      url VARCHAR(191) NOT NULL DEFAULT '#/',
      menu_type VARCHAR(191) NOT NULL DEFAULT 'link',
      group_title VARCHAR(191) NOT NULL DEFAULT '',
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      is_visible BIGINT(20) NOT NULL DEFAULT 1,
      open_in_new_tab BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      icon_key VARCHAR(191) NOT NULL DEFAULT '',
      icon VARCHAR(191) NOT NULL DEFAULT '',
      CONSTRAINT fk_nav_parent FOREIGN KEY (parent_id) REFERENCES nav_menus(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS payments (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_id BIGINT(20) NULL,
      order_number VARCHAR(191) NOT NULL DEFAULT '',
      customer_id BIGINT(20) NULL,
      customer_name VARCHAR(191) NOT NULL DEFAULT '',
      customer_phone VARCHAR(191) NOT NULL DEFAULT '',
      customer_email VARCHAR(191) NOT NULL DEFAULT '',
      gateway VARCHAR(191) NOT NULL DEFAULT 'razorpay',
      mode VARCHAR(191) NOT NULL DEFAULT 'test',
      razorpay_order_id VARCHAR(191) UNIQUE NULL,
      razorpay_payment_id VARCHAR(191) UNIQUE NULL,
      razorpay_signature VARCHAR(191) NOT NULL DEFAULT '',
      amount DOUBLE NOT NULL DEFAULT 0,
      currency VARCHAR(191) NOT NULL DEFAULT 'INR',
      method VARCHAR(191) NOT NULL DEFAULT '',
      status VARCHAR(191) NOT NULL DEFAULT 'Pending',
      failure_reason VARCHAR(191) NOT NULL DEFAULT '',
      refund_id VARCHAR(191) NOT NULL DEFAULT '',
      refund_amount DOUBLE NOT NULL DEFAULT 0,
      refund_reason VARCHAR(191) NOT NULL DEFAULT '',
      refunded_at DATETIME NULL,
      raw_payload_json LONGTEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_pay_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE SET NULL,
      CONSTRAINT fk_pay_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS refunds (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      payment_id BIGINT(20) NULL,
      order_id BIGINT(20) NULL,
      razorpay_refund_id VARCHAR(191) NOT NULL DEFAULT '',
      razorpay_payment_id VARCHAR(191) NOT NULL DEFAULT '',
      amount DOUBLE NOT NULL DEFAULT 0,
      reason VARCHAR(191) NOT NULL DEFAULT '',
      status VARCHAR(191) NOT NULL DEFAULT 'Processed',
      initiated_by VARCHAR(191) NOT NULL DEFAULT 'Admin',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS curated_collections (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL UNIQUE,
      slug VARCHAR(191) NOT NULL UNIQUE,
      description LONGTEXT NOT NULL,
      cover_image VARCHAR(191) NOT NULL DEFAULT '',
      banner_image VARCHAR(191) NOT NULL DEFAULT '',
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      is_visible BIGINT(20) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS curated_collection_products (
      collection_id BIGINT(20) NOT NULL,
      product_id BIGINT(20) NOT NULL,
      sort_order BIGINT(20) NOT NULL DEFAULT 0,
      added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (collection_id, product_id),
      CONSTRAINT fk_ccp_col FOREIGN KEY (collection_id) REFERENCES curated_collections(id) ON DELETE CASCADE,
      CONSTRAINT fk_ccp_prod FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS custom_pages (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      title VARCHAR(191) NOT NULL,
      slug VARCHAR(191) NOT NULL UNIQUE,
      status VARCHAR(191) NOT NULL DEFAULT 'draft',
      sections_json LONGTEXT NOT NULL,
      design_json LONGTEXT NOT NULL,
      seo_title VARCHAR(191) NOT NULL DEFAULT '',
      seo_description VARCHAR(191) NOT NULL DEFAULT '',
      seo_keywords VARCHAR(191) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS coupons (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(191) NOT NULL UNIQUE,
      description LONGTEXT NOT NULL,
      discount_type VARCHAR(191) NOT NULL DEFAULT 'percent',
      discount_value DOUBLE NOT NULL DEFAULT 0,
      max_discount DOUBLE NOT NULL DEFAULT 0,
      min_order_value DOUBLE NOT NULL DEFAULT 0,
      usage_limit BIGINT(20) NOT NULL DEFAULT 0,
      used_count BIGINT(20) NOT NULL DEFAULT 0,
      category_ids_json LONGTEXT NOT NULL,
      product_ids_json LONGTEXT NOT NULL,
      starts_at VARCHAR(191) NOT NULL DEFAULT '',
      expires_at VARCHAR(191) NOT NULL DEFAULT '',
      is_active BIGINT(20) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS showrooms (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(191) NOT NULL,
      address LONGTEXT NOT NULL,
      phone VARCHAR(191) NOT NULL DEFAULT '',
      email VARCHAR(191) NOT NULL DEFAULT '',
      hours LONGTEXT NOT NULL,
      maps_url VARCHAR(191) NOT NULL DEFAULT '',
      embed_url LONGTEXT NOT NULL,
      directions_url LONGTEXT NOT NULL,
      is_primary BIGINT(20) NOT NULL DEFAULT 0,
      is_active BIGINT(20) NOT NULL DEFAULT 1,
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS order_status_history (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      order_id BIGINT(20) NOT NULL,
      status VARCHAR(191) NOT NULL,
      note VARCHAR(191) NOT NULL DEFAULT '',
      changed_by VARCHAR(191) NOT NULL DEFAULT 'System',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_osh_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS stock_movements (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      product_id BIGINT(20) NULL,
      product_name VARCHAR(191) NOT NULL DEFAULT '',
      sku VARCHAR(191) NOT NULL DEFAULT '',
      change_qty BIGINT(20) NOT NULL DEFAULT 0,
      previous_qty BIGINT(20) NOT NULL DEFAULT 0,
      new_qty BIGINT(20) NOT NULL DEFAULT 0,
      reason VARCHAR(191) NOT NULL DEFAULT '',
      reference_type VARCHAR(191) NOT NULL DEFAULT '',
      reference_id VARCHAR(191) NOT NULL DEFAULT '',
      created_by VARCHAR(191) NOT NULL DEFAULT 'System',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_sm_prod FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      customer_id BIGINT(20) NOT NULL,
      email VARCHAR(191) NOT NULL DEFAULT '',
      phone VARCHAR(191) NOT NULL DEFAULT '',
      token_hash VARCHAR(191) NOT NULL UNIQUE,
      expires_at VARCHAR(191) NOT NULL,
      used_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_prt_cust FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS email_logs (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      recipient VARCHAR(191) NOT NULL DEFAULT '',
      subject VARCHAR(191) NOT NULL DEFAULT '',
      event_type VARCHAR(191) NOT NULL DEFAULT '',
      status VARCHAR(191) NOT NULL DEFAULT 'sent',
      provider_id VARCHAR(191) NOT NULL DEFAULT '',
      error_message LONGTEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS activity_logs (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      admin_id BIGINT(20) NULL,
      admin_name VARCHAR(191) NOT NULL DEFAULT 'System',
      admin_email VARCHAR(191) NOT NULL DEFAULT '',
      action VARCHAR(191) NOT NULL,
      entity_type VARCHAR(191) NOT NULL DEFAULT '',
      entity_id VARCHAR(191) NOT NULL DEFAULT '',
      details LONGTEXT NOT NULL,
      ip VARCHAR(191) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS button_links (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      button_key VARCHAR(191) NOT NULL UNIQUE,
      page_name VARCHAR(191) NOT NULL DEFAULT 'Home',
      button_name VARCHAR(191) NOT NULL,
      button_url VARCHAR(191) NOT NULL DEFAULT '#/',
      link_target VARCHAR(191) NOT NULL DEFAULT '_self',
      is_enabled BIGINT(20) NOT NULL DEFAULT 1,
      display_order BIGINT(20) NOT NULL DEFAULT 0,
      is_system BIGINT(20) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS cms_versions (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      version_num BIGINT(20) NOT NULL DEFAULT 1,
      status VARCHAR(191) NOT NULL DEFAULT 'draft',
      config_json LONGTEXT NOT NULL,
      summary LONGTEXT NOT NULL,
      changes_json LONGTEXT NOT NULL,
      created_by VARCHAR(191) NOT NULL DEFAULT '',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS custom_fonts (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      font_name VARCHAR(191) NOT NULL,
      font_family VARCHAR(191) NOT NULL,
      file_url VARCHAR(191) NOT NULL,
      format VARCHAR(191) NOT NULL DEFAULT 'woff2',
      font_weight VARCHAR(191) NOT NULL DEFAULT '400',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS plugins (
      id BIGINT(20) NOT NULL AUTO_INCREMENT PRIMARY KEY,
      slug VARCHAR(191) NOT NULL UNIQUE,
      name VARCHAR(191) NOT NULL,
      description LONGTEXT NOT NULL,
      author VARCHAR(191) NOT NULL DEFAULT 'Shree Devi Studio',
      version VARCHAR(191) NOT NULL DEFAULT '1.0.0',
      latest_version VARCHAR(191) NOT NULL DEFAULT '1.0.0',
      category VARCHAR(191) NOT NULL DEFAULT 'storefront',
      is_active BIGINT(20) NOT NULL DEFAULT 0,
      is_system BIGINT(20) NOT NULL DEFAULT 0,
      config_json LONGTEXT NOT NULL,
      manifest_json LONGTEXT NOT NULL,
      installed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ];

  for (const sql of statements) {
    await db.exec(sql);
  }

  // Non-destructive additive column & index checks (safe against existing Hostinger MySQL tables)
  await ensureColumn('nav_menus', 'icon', "VARCHAR(191) NOT NULL DEFAULT ''");
  await ensureColumn('rate_categories', 'image_url', "VARCHAR(191) NOT NULL DEFAULT ''");
  await ensureColumn('products', 'barcode', "VARCHAR(191) NOT NULL DEFAULT ''");
  await ensureColumn('products', 'pricing_mode', "VARCHAR(191) NOT NULL DEFAULT 'manual'");
  await ensureColumn('products', 'net_weight_grams', 'DOUBLE NULL');
  await ensureColumn('products', 'making_charge_type', "VARCHAR(191) NOT NULL DEFAULT 'flat'");
  await ensureColumn('products', 'making_charge_value', 'DOUBLE NOT NULL DEFAULT 0');
  await ensureColumn('products', 'wastage_pct', 'DOUBLE NOT NULL DEFAULT 0');
  await ensureColumn('products', 'stone_charges', 'DOUBLE NOT NULL DEFAULT 0');
  await ensureColumn('products', 'discount_amount', 'DOUBLE NOT NULL DEFAULT 0');
  await ensureColumn('products', 'gst_pct', 'DOUBLE NULL');
  await ensureColumn('products', 'variants_json', 'LONGTEXT NOT NULL');
  await ensureColumn('products', 'low_stock_threshold', 'BIGINT(20) NOT NULL DEFAULT 5');
  await ensureColumn('products', 'style', "VARCHAR(191) NOT NULL DEFAULT ''");
  await ensureColumn('products', 'availability', "VARCHAR(191) NOT NULL DEFAULT ''");

  await ensureIndex('orders', 'idx_orders_invoice', 'invoice_number');

  schemaInitialized = true;
}

module.exports = {
  db,
  pool,
  testConnection,
  initSchema,
  transaction,
  toMysqlDateTime
};
