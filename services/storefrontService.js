const { db } = require('../db/database');
const { getLatestRate, getRateApiConfig, getRateCategories, getLatestRateMeta } = require('./ratesService');
const { getPublicRazorpayInfo } = require('./razorpayService');
const { getStoreSettings, computeProductPricingSync, parseVariants } = require('./pricingService');

const DEFAULT_MARQUEE_TEXT = 'Sales between 10:30 AM and 8:30 PM will be invoiced on the same day. Purchases made after 8:30 PM will be accounted for the next day.';
const DEFAULT_MENU_PROMOS = {
  mega_all: [
    { image: 'images/hero-mugappu.jpg', subtitle: 'New Collection', title: 'Mugappu Chain', url: '#/shop/Mugappu%20Chain', pos: '62% 50%', open_in_new_tab: false },
    { image: 'images/coll-silver.jpg', subtitle: 'Authorized Dealer', title: 'Zilara Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 38%', open_in_new_tab: false }
  ],
  mega_gold: [
    { image: 'images/coll-gold.jpg', subtitle: '916 Gold', title: 'Explore Gold', url: '#/shop/916%20Gold%20Jewellery', pos: '50% 35%', open_in_new_tab: false },
    { image: 'images/hero2.jpg', subtitle: 'Heritage Designs', title: 'Shop Gold', url: '#/shop/916%20Gold%20Jewellery', pos: '70% 50%', open_in_new_tab: false }
  ],
  mega_silver: [
    { image: 'images/coll-silver.jpg', subtitle: '92.5 Sterling', title: 'Explore Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 38%', open_in_new_tab: false },
    { image: 'images/cat-silver.jpg', subtitle: 'Zilara Silver', title: 'Shop Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 40%', open_in_new_tab: false }
  ]
};
const DEFAULT_PRODUCT_DETAIL_VISIBILITY = {
  category: true,
  purity: true,
  sku: true,
  weight: true,
  style: false,
  stock: false
};

function normalizeSocialLinks(raw = {}) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const u = v => String(v || '').trim();
  const ig = u(r.instagram);
  const fb = u(r.facebook);
  const wa = u(r.whatsapp);
  const yt = u(r.youtube);
  return {
    instagram: ig,
    instagram_enabled: r.instagram_enabled !== undefined ? Boolean(r.instagram_enabled) : Boolean(ig),
    facebook: fb,
    facebook_enabled: r.facebook_enabled !== undefined ? Boolean(r.facebook_enabled) : Boolean(fb),
    whatsapp: wa,
    whatsapp_enabled: r.whatsapp_enabled !== undefined ? Boolean(r.whatsapp_enabled) : Boolean(wa),
    youtube: yt,
    youtube_enabled: r.youtube_enabled !== undefined ? Boolean(r.youtube_enabled) : Boolean(yt),
    pinterest: u(r.pinterest)
  };
}

function normalizeSinglePdv(raw = {}, fallback = DEFAULT_PRODUCT_DETAIL_VISIBILITY) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const fb = (fallback && typeof fallback === 'object') ? fallback : DEFAULT_PRODUCT_DETAIL_VISIBILITY;
  const weightVal = r.weight !== undefined
    ? Boolean(r.weight)
    : (r.gram !== undefined
      ? Boolean(r.gram)
      : Boolean(fb.weight !== undefined ? fb.weight : DEFAULT_PRODUCT_DETAIL_VISIBILITY.weight));
  return {
    category: r.category !== undefined ? Boolean(r.category) : Boolean(fb.category ?? DEFAULT_PRODUCT_DETAIL_VISIBILITY.category),
    purity: r.purity !== undefined ? Boolean(r.purity) : Boolean(fb.purity ?? DEFAULT_PRODUCT_DETAIL_VISIBILITY.purity),
    sku: r.sku !== undefined ? Boolean(r.sku) : Boolean(fb.sku ?? DEFAULT_PRODUCT_DETAIL_VISIBILITY.sku),
    weight: weightVal,
    style: r.style !== undefined ? Boolean(r.style) : Boolean(fb.style ?? DEFAULT_PRODUCT_DETAIL_VISIBILITY.style),
    stock: r.stock !== undefined ? Boolean(r.stock) : Boolean(fb.stock ?? DEFAULT_PRODUCT_DETAIL_VISIBILITY.stock)
  };
}

function normalizeProductDetailVisibility(raw = {}, categories = []) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const base = normalizeSinglePdv(r, DEFAULT_PRODUCT_DETAIL_VISIBILITY);
  const rawByCat = (r.by_category && typeof r.by_category === 'object') ? r.by_category : {};
  const byCategory = {};
  for (const [cid, val] of Object.entries(rawByCat)) {
    const key = String(cid || '').trim();
    if (!key) continue;
    byCategory[key] = normalizeSinglePdv(val, base);
  }
  if (Array.isArray(categories)) {
    for (const c of categories) {
      if (!c || c.id === undefined || c.id === null) continue;
      const key = String(c.id);
      byCategory[key] = normalizeSinglePdv(rawByCat[key] || byCategory[key] || {}, base);
    }
  }
  return {
    ...base,
    by_category: byCategory
  };
}

function normalizeMediaUrl(u) {
  let s = String(u || '').trim();
  if (!s || /^(?:javascript|vbscript|data:text\/html)/i.test(s)) return '';
  if (/^data:image\//i.test(s)) return s;
  s = s.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i, '');
  if (!/^https?:\/\//i.test(s)) {
    s = s.replace(/\\/g, '/').replace(/^\.\//, '');
    s = s.replace(/^\/?public\/(uploads|images|videos|shared)\//i, '/$1/');
    if (/^uploads\//i.test(s)) s = '/' + s;
    if (/^\/images\//i.test(s)) s = s.slice(1);
  }
  return s;
}

function sanitizeNavUrl(u, fallback = '#/') {
  const s = String(u || '').trim();
  if (!s) return fallback;
  if (/^(?:javascript|vbscript|data):/i.test(s)) return fallback;
  return s;
}

function normalizeMenuPromoList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(x => x && typeof x === 'object')
    .map(x => ({
      image: normalizeMediaUrl(x.image || ''),
      subtitle: String(x.subtitle || '').trim(),
      title: String(x.title || '').trim(),
      url: sanitizeNavUrl(x.url, '#/'),
      pos: String(x.pos || '').trim(),
      open_in_new_tab: Boolean(x.open_in_new_tab),
      is_active: x.is_active !== false
    }));
}

function normalizeHeaderConfig(raw = {}) {
  const r = (raw && typeof raw === 'object') ? raw : {};
  const txt = r.marquee_text !== undefined ? String(r.marquee_text || '').trim() : DEFAULT_MARQUEE_TEXT;
  const rawPromos = (r.menu_promos && typeof r.menu_promos === 'object') ? r.menu_promos : {};
  const menuPromos = {};
  for (const [k, defArr] of Object.entries(DEFAULT_MENU_PROMOS)) {
    menuPromos[k] = rawPromos[k] !== undefined
      ? normalizeMenuPromoList(rawPromos[k])
      : defArr.map(d => ({ ...d, is_active: true }));
  }
  for (const [k, val] of Object.entries(rawPromos)) {
    const cleanK = String(k || '').trim();
    if (!cleanK || DEFAULT_MENU_PROMOS[cleanK]) continue;
    menuPromos[cleanK] = normalizeMenuPromoList(val);
  }
  const rawItemImgs = (r.menu_item_images && typeof r.menu_item_images === 'object') ? r.menu_item_images : {};
  const menuItemImages = {};
  for (const [mid, url] of Object.entries(rawItemImgs)) {
    const cleanId = String(mid || '').trim();
    const cleanUrl = normalizeMediaUrl(url || '');
    if (cleanId && cleanUrl) menuItemImages[cleanId] = cleanUrl;
  }
  return {
    ...r,
    marquee_enabled: r.marquee_enabled !== undefined ? Boolean(r.marquee_enabled) : true,
    marquee_text: txt || DEFAULT_MARQUEE_TEXT,
    menu_open_mode: r.menu_open_mode === 'click' ? 'click' : 'hover',
    menu_promos: menuPromos,
    menu_item_images: menuItemImages
  };
}

async function getAllWebsiteContent() {
  const rows = await db.all('SELECT `key`, value_json FROM website_content');
  const out = {};
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value_json);
    } catch {
      out[r.key] = r.value_json;
    }
  }
  out.social_links = normalizeSocialLinks(out.social_links);
  out.product_detail_visibility = normalizeProductDetailVisibility(out.product_detail_visibility);
  out.header_config = normalizeHeaderConfig(out.header_config);
  return out;
}

async function setWebsiteContent(key, value) {
  await db.run(
    `INSERT INTO website_content (\`key\`, value_json, updated_at)
     VALUES (?, ?, NOW())
     ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = NOW()`,
    key,
    JSON.stringify(value)
  );
}

function sanitizeCustomCss(raw = '') {
  let css = String(raw || '');
  if (css.length > 200000) css = css.slice(0, 200000);
  css = css
    .replace(/<\/?\s*(?:style|script|iframe|object|embed|link|meta|svg|math|form|input|button|base)[^>]*>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/expression\s*\(/gi, '')
    .replace(/behavior\s*:/gi, '')
    .replace(/-moz-binding\s*:/gi, '');
  return css.trim();
}

function isSilverEntity(categoryName = '', purity = '') {
  return /silver/i.test(String(categoryName || '')) || /silver/i.test(String(purity || ''));
}

function defaultProductPlaceholder(categoryName = '', purity = '') {
  return isSilverEntity(categoryName, purity) ? 'images/silver-pending.svg' : 'images/product-pending.jpg';
}

function formatProductRow(row, imageRows, latestRate = null, storeSettings = null) {
  const placeholder = defaultProductPlaceholder(row.category_name, row.purity);
  const silverProd = isSilverEntity(row.category_name, row.purity);
  const sanitizeImg = u => {
    const s = normalizeMediaUrl(u);
    if (!s) return placeholder;
    if (silverProd && /product-pending\.jpg$/i.test(s)) return 'images/silver-pending.svg';
    return s;
  };
  const imgs = (imageRows || []).map(im => sanitizeImg(im.image_url));
  const rawFeat = row.featured_image ? sanitizeImg(row.featured_image) : '';
  if (rawFeat && !imgs.includes(rawFeat)) {
    imgs.unshift(rawFeat);
  }
  if (!imgs.length) imgs.push(placeholder);
  const uniqueImgs = [...new Set(imgs)];

  let meta = {};
  try {
    meta = JSON.parse(row.meta_json || '{}');
  } catch {
    meta = {};
  }

  const variants = parseVariants(row.variants_json);
  const pricing = computeProductPricingSync(row, latestRate, storeSettings);
  const effectivePrice = pricing.unit_price;

  return {
    db_id: row.id,
    id: row.legacy_id || String(row.id),
    legacy_id: row.legacy_id || null,
    sku: row.sku || '',
    barcode: row.barcode || '',
    name: row.name,
    description: row.description || '',
    desc: row.description || '',
    category_id: row.category_id,
    category_name: row.category_name,
    cat: row.category_name,
    collection_name: row.collection_name || '',
    coll: row.collection_name || '',
    price: effectivePrice,
    base_price: Number(row.price) || 0,
    mrp: Number(row.mrp) || 0,
    pricing_mode: pricing.pricing_mode,
    is_auto_priced: pricing.is_auto_priced,
    net_weight_grams: row.net_weight_grams === null || row.net_weight_grams === undefined
      ? (row.weight_grams === null || row.weight_grams === undefined ? null : Number(row.weight_grams))
      : Number(row.net_weight_grams),
    weight_grams: row.weight_grams === null || row.weight_grams === undefined ? null : Number(row.weight_grams),
    wt: row.weight_grams === null || row.weight_grams === undefined ? '' : Number(row.weight_grams),
    purity: row.purity || '',
    making_charge_type: row.making_charge_type || 'flat',
    making_charge_value: Number(row.making_charge_value) || 0,
    wastage_pct: Number(row.wastage_pct) || 0,
    stone_charges: Number(row.stone_charges) || 0,
    discount_amount: Number(row.discount_amount) || 0,
    gst_pct: pricing.gst_pct,
    pricing_breakdown: pricing,
    variants,
    stock_qty: Number(row.stock_qty ?? 0),
    low_stock_threshold: Number(row.low_stock_threshold ?? 2),
    style: row.style || meta.style || '',
    availability: row.availability || meta.availability || (Number(row.stock_qty ?? 0) > 0 ? 'In Stock' : 'Out of Stock'),
    is_featured: !!row.is_featured,
    feat: !!row.is_featured,
    is_published: !!row.is_published,
    featured_image: rawFeat || uniqueImgs[0],
    imgs: uniqueImgs,
    meta,
    sales_count: Number(row.sales_count || 0),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

async function getProducts(opts = {}) {
  const {
    publishedOnly = false,
    categoryId = null,
    categoryName = null,
    collection = null,
    search = null,
    publishedFilter = null
  } = opts;

  const where = [];
  const params = [];

  if (publishedOnly) {
    where.push('p.is_published = 1 AND c.is_active = 1');
  } else if (publishedFilter === 'published') {
    where.push('p.is_published = 1');
  } else if (publishedFilter === 'draft') {
    where.push('p.is_published = 0');
  }

  if (categoryId) {
    where.push('p.category_id = ?');
    params.push(Number(categoryId));
  }
  if (categoryName) {
    where.push('c.name = ?');
    params.push(categoryName);
  }
  if (collection) {
    where.push('p.collection_name = ?');
    params.push(collection);
  }
  if (search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ? OR p.description LIKE ? OR p.collection_name LIKE ? OR c.name LIKE ?)');
    const q = `%${search.trim()}%`;
    params.push(q, q, q, q, q);
  }

  const sql = `
    SELECT p.*, c.name AS category_name
    FROM products p
    JOIN categories c ON c.id = p.category_id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.id ASC
  `;
  const rows = await db.all(sql, ...params);
  if (!rows.length) return [];

  const imgRows = await db.all(
    'SELECT * FROM product_images ORDER BY product_id ASC, is_featured DESC, sort_order ASC, id ASC'
  );

  const imgMap = new Map();
  for (const im of imgRows) {
    if (!imgMap.has(im.product_id)) imgMap.set(im.product_id, []);
    imgMap.get(im.product_id).push(im);
  }

  const [latestRate, storeSettings] = await Promise.all([getLatestRate(), getStoreSettings()]);
  return rows.map(r => formatProductRow(r, imgMap.get(r.id), latestRate, storeSettings));
}

async function findProductByAnyId(idOrLegacy) {
  const str = String(idOrLegacy || '').trim();
  if (!str) return null;
  const row = await db.get(
    `SELECT p.*, c.name AS category_name
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.legacy_id = ? OR CAST(p.id AS CHAR) = ?
     LIMIT 1`,
    str,
    str
  );
  if (!row) return null;
  const [imgs, latestRate, storeSettings] = await Promise.all([
    db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY is_featured DESC, sort_order ASC, id ASC', row.id),
    getLatestRate(),
    getStoreSettings()
  ]);
  return formatProductRow(row, imgs, latestRate, storeSettings);
}

async function getCategories({ activeOnly = false } = {}) {
  const rows = await db.all(
    `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
     FROM categories c
     ${activeOnly ? 'WHERE c.is_active = 1' : ''}
     ORDER BY c.display_order ASC, c.id ASC`
  );
  return rows.map(c => ({
    id: c.id,
    name: c.name,
    n: c.name,
    slug: c.slug,
    description: c.description,
    d: c.description,
    banner_image: normalizeMediaUrl(c.banner_image) || (/silver/i.test(c.name) ? 'images/cat-silver.jpg' : 'images/i5.jpg'),
    img: normalizeMediaUrl(c.banner_image) || (/silver/i.test(c.name) ? 'images/cat-silver.jpg' : 'images/i5.jpg'),
    display_order: c.display_order,
    is_active: !!c.is_active,
    product_count: Number(c.product_count || 0),
    created_at: c.created_at,
    updated_at: c.updated_at
  }));
}

async function getCollections({ activeOnly = false } = {}) {
  return db.all(
    `SELECT * FROM collections
     ${activeOnly ? 'WHERE is_active = 1' : ''}
     ORDER BY display_order ASC, id ASC`
  );
}

async function getCuratedCollections({ visibleOnly = false, search = null } = {}) {
  const where = [];
  const params = [];
  if (visibleOnly) where.push('is_visible = 1');
  if (search) {
    where.push('(name LIKE ? OR description LIKE ? OR slug LIKE ?)');
    const q = `%${String(search).trim()}%`;
    params.push(q, q, q);
  }
  const cols = await db.all(
    `SELECT * FROM curated_collections
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY display_order ASC, id ASC`,
    ...params
  );
  if (!cols.length) return [];

  const relRows = await db.all(
    `SELECT ccp.collection_id, ccp.product_id, p.legacy_id, p.is_published
     FROM curated_collection_products ccp
     JOIN products p ON p.id = ccp.product_id
     ${visibleOnly ? 'WHERE p.is_published = 1' : ''}
     ORDER BY ccp.sort_order ASC, ccp.added_at ASC`
  );

  const relMap = new Map();
  for (const r of relRows) {
    if (!relMap.has(r.collection_id)) relMap.set(r.collection_id, []);
    relMap.get(r.collection_id).push({
      db_id: r.product_id,
      id: r.legacy_id || String(r.product_id)
    });
  }

  return cols.map(c => {
    const items = relMap.get(c.id) || [];
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description || '',
      cover_image: normalizeMediaUrl(c.cover_image || c.banner_image) || 'images/i5.jpg',
      banner_image: normalizeMediaUrl(c.banner_image || c.cover_image) || 'images/hero-experience.jpg',
      display_order: Number(c.display_order || 0),
      is_visible: !!c.is_visible,
      product_db_ids: items.map(x => x.db_id),
      product_ids: items.map(x => x.id),
      product_count: items.length,
      created_at: c.created_at,
      updated_at: c.updated_at
    };
  });
}

async function getNavMenus({ visibleOnly = false } = {}) {
  const rows = await db.all(
    `SELECT * FROM nav_menus
     ${visibleOnly ? 'WHERE is_visible = 1' : ''}
     ORDER BY display_order ASC, id ASC`
  );

  const map = new Map();
  const roots = [];
  for (const r of rows) {
    const item = {
      id: r.id,
      parent_id: r.parent_id,
      label: r.label,
      url: r.url,
      menu_type: r.menu_type || 'link',
      group_title: r.group_title || '',
      icon: r.icon || '',
      display_order: r.display_order,
      is_visible: !!r.is_visible,
      open_in_new_tab: !!r.open_in_new_tab,
      children: []
    };
    map.set(r.id, item);
  }
  for (const item of map.values()) {
    if (item.parent_id && map.has(item.parent_id)) {
      map.get(item.parent_id).children.push(item);
    } else if (!item.parent_id) {
      roots.push(item);
    }
  }
  return roots;
}

async function getCustomPages({ publishedOnly = false } = {}) {
  const rows = await db.all(
    `SELECT * FROM custom_pages
     ${publishedOnly ? "WHERE status = 'published'" : ''}
     ORDER BY id DESC`
  );
  return rows.map(r => {
    let sections = [];
    let design = {};
    try { sections = JSON.parse(r.sections_json || '[]'); } catch {}
    try { design = JSON.parse(r.design_json || '{}'); } catch {}
    return {
      id: r.id,
      title: r.title,
      slug: r.slug,
      status: r.status,
      sections,
      design,
      seo_title: r.seo_title || '',
      seo_description: r.seo_description || '',
      seo_keywords: r.seo_keywords || '',
      created_at: r.created_at,
      updated_at: r.updated_at
    };
  });
}

async function logActivity({ admin = null, action, entityType = '', entityId = '', details = '', ip = '' }) {
  try {
    await db.run(
      `INSERT INTO activity_logs (admin_id, admin_name, admin_email, action, entity_type, entity_id, details, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      admin?.id || null,
      admin?.name || 'System',
      admin?.email || '',
      String(action || ''),
      String(entityType || ''),
      String(entityId || ''),
      String(details || ''),
      String(ip || '')
    );
  } catch (err) {
    console.warn('Activity log write skipped:', err.message);
  }
}

async function getShowrooms({ activeOnly = false } = {}) {
  const rows = await db.all(
    `SELECT * FROM showrooms
     ${activeOnly ? 'WHERE is_active = 1' : ''}
     ORDER BY is_primary DESC, display_order ASC, id ASC`
  );
  return rows.map(r => ({
    ...r,
    is_primary: !!r.is_primary,
    is_active: !!r.is_active
  }));
}

async function getButtonLinks({ enabledOnly = false } = {}) {
  const rows = await db.all(
    `SELECT * FROM button_links
     ${enabledOnly ? 'WHERE is_enabled = 1' : ''}
     ORDER BY page_name ASC, display_order ASC, id ASC`
  );
  return rows.map(r => ({
    ...r,
    is_enabled: !!r.is_enabled,
    is_system: !!r.is_system
  }));
}

async function getStorefrontPayload(options = {}) {
  const [
    categories,
    rawCollections,
    products,
    latestRate,
    rateConfig,
    rateCategories,
    rateMeta,
    content,
    menus,
    curatedCollections,
    pages,
    showrooms,
    storeSettings,
    allButtons
  ] = await Promise.all([
    getCategories({ activeOnly: true }),
    getCollections({ activeOnly: true }),
    getProducts({ publishedOnly: true }),
    getLatestRate(),
    getRateApiConfig(),
    getRateCategories({ activeOnly: true }),
    getLatestRateMeta(),
    getAllWebsiteContent(),
    getNavMenus({ visibleOnly: true }),
    getCuratedCollections({ visibleOnly: true }),
    getCustomPages({ publishedOnly: true }),
    getShowrooms({ activeOnly: true }),
    getStoreSettings(),
    getButtonLinks({ enabledOnly: false })
  ]);
  const collections = rawCollections.map(c => c.name);

  const waNumbers = (content.whatsapp_numbers || []).filter(w => w.is_active !== false);
  const phoneNumbers = (content.contact_numbers || []).filter(p => p.is_active !== false);
  const emailList = (content.contact_emails || []).filter(e => e.is_active !== false);
  const buttonLinksMap = {};
  for (const b of allButtons) {
    buttonLinksMap[b.button_key] = b;
  }

  const [pubRow, draftRow, customFonts, pluginRows] = await Promise.all([
    db.get("SELECT version_num, config_json, updated_at FROM cms_versions WHERE status = 'published' ORDER BY version_num DESC, id DESC LIMIT 1"),
    options.preview
      ? db.get("SELECT version_num, config_json, updated_at FROM cms_versions WHERE status = 'draft' ORDER BY id DESC LIMIT 1")
      : Promise.resolve(null),
    db.all('SELECT id, font_name, font_family, file_url, format, font_weight FROM custom_fonts ORDER BY id DESC'),
    db.all('SELECT slug, name, version, category, config_json FROM plugins WHERE is_active = 1').catch(() => [])
  ]);
  const cmsRow = options.preview ? (draftRow || pubRow) : pubRow;
  let cmsConfig = null;
  if (cmsRow?.config_json) {
    try { cmsConfig = JSON.parse(cmsRow.config_json); } catch (_) { cmsConfig = null; }
  }
  const activePlugins = (pluginRows || []).map(pl => {
    let cfg = {};
    try { cfg = JSON.parse(pl.config_json || '{}'); } catch {}
    const safeCfg = {};
    for (const [k, v] of Object.entries(cfg)) {
      if (/secret|password|token|private_key/i.test(k)) continue;
      safeCfg[k] = v;
    }
    return { slug: pl.slug, name: pl.name, version: pl.version, category: pl.category, config: safeCfg };
  });

  return {
    cats: categories,
    colls: collections,
    curated_collections: curatedCollections,
    products,
    menus,
    pages,
    showrooms,
    button_links: allButtons.filter(b => b.is_enabled),
    button_links_map: buttonLinksMap,
    razorpay: getPublicRazorpayInfo(),
    banners: content.hero_banners || [],
    promo_banners: content.promo_banners || [],
    videos: content.videos || [],
    strip: content.strip_text || '',
    about: content.about_content?.story || '',
    about_details: content.about_content || {},
    contact: content.contact_details || {},
    whatsapp_numbers: waNumbers,
    contact_numbers: phoneNumbers,
    contact_emails: emailList,
    social: normalizeSocialLinks(content.social_links),
    footer: content.footer_content || {},
    header_config: normalizeHeaderConfig(content.header_config),
    product_detail_visibility: normalizeProductDetailVisibility(content.product_detail_visibility, categories),
    marquee: {
      enabled: normalizeHeaderConfig(content.header_config).marquee_enabled,
      text: normalizeHeaderConfig(content.header_config).marquee_text
    },
    footer_config: {
      ...(content.footer_config || {}),
      divider_animation: content.footer_config?.divider_animation !== false
    },
    custom_css: {
      enabled: Boolean(content.custom_css_settings?.enabled),
      css: content.custom_css_settings?.enabled ? sanitizeCustomCss(content.custom_css_settings?.css || '') : '',
      updated_at: content.custom_css_settings?.updated_at || ''
    },
    appearance: content.appearance_settings || {},
    seo: content.seo_settings || {},
    price_settings: content.product_price_settings || { disable_auto_rate_pricing: false },
    store_settings: {
      store_name: storeSettings.store_name,
      currency: storeSettings.currency || 'INR',
      default_gst_pct: Number(storeSettings.default_gst_pct ?? 3),
      tax_inclusive: storeSettings.tax_inclusive !== false,
      shipping_charge: Number(storeSettings.shipping_charge ?? 0),
      free_shipping_threshold: Number(storeSettings.free_shipping_threshold ?? 50000),
      gstin_configured: Boolean(storeSettings.gstin && storeSettings.legal_name && storeSettings.address)
    },
    featured_ids: content.featured_product_ids || null,
    rate_categories: rateCategories,
    rate_meta: rateMeta,
    rates: latestRate ? {
      gold_24k: latestRate.gold_24k,
      gold_22k: latestRate.gold_22k,
      gold_18k: latestRate.gold_18k,
      gold_14k: latestRate.gold_14k,
      gold_9k: latestRate.gold_9k,
      silver_1g: latestRate.silver_1g,
      gold_coin_1g: latestRate.gold_coin_1g,
      silver_coin_1g: latestRate.silver_coin_1g,
      pg: latestRate.gold_uplift_pct,
      ps: latestRate.silver_uplift_pct,
      source: latestRate.source,
      updated_at: latestRate.updated_at,
      api_enabled: !!rateConfig.api_enabled,
      auto_sync: !!rateConfig.auto_sync,
      manual_override: !!rateConfig.manual_override,
      provider: rateConfig.provider || 'gold-api + fawazahmed0-currency-api',
      last_sync_at: rateConfig.last_sync_at || latestRate.updated_at
    } : null,
    cms: cmsConfig,
    cms_version: cmsRow ? cmsRow.version_num : 0,
    cms_preview: Boolean(options.preview),
    custom_fonts: customFonts,
    active_plugins: activePlugins
  };
}

module.exports = {
  getAllWebsiteContent,
  setWebsiteContent,
  normalizeSocialLinks,
  normalizeProductDetailVisibility,
  normalizeHeaderConfig,
  DEFAULT_MARQUEE_TEXT,
  DEFAULT_MENU_PROMOS,
  DEFAULT_PRODUCT_DETAIL_VISIBILITY,
  sanitizeCustomCss,
  isSilverEntity,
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
};
