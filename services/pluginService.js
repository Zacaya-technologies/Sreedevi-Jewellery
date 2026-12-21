'use strict';

const { db } = require('../db/database');
const { logActivity } = require('./storefrontService');

const SYSTEM_ESSENTIAL_PLUGINS = [
  {
    slug: 'sdj-commerce-core',
    name: 'Shree Devi Commerce & Invoicing Core',
    description: 'Essential e-commerce engine managing product catalog, GST pricing, Razorpay/COD orders, and PDF tax invoices.',
    author: 'Shree Devi Core Team',
    version: '2.4.0',
    latest_version: '2.4.0',
    category: 'system',
    is_active: 1,
    is_system: 1,
    config: {}
  },
  {
    slug: 'sdj-live-rates-engine',
    name: 'Live Gold & Silver Rate Engine',
    description: 'Essential market rate engine powering live 22K/18K gold and 92.5 silver rates, retail uplift, and automated calculations.',
    author: 'Shree Devi Core Team',
    version: '2.2.0',
    latest_version: '2.2.0',
    category: 'system',
    is_active: 1,
    is_system: 1,
    config: {}
  },
  {
    slug: 'sdj-cms-visual-studio',
    name: 'Visual Website CMS & Media Protection',
    description: 'Essential visual customization, Draft/Preview/Publish workflow, and active image reference deletion lock.',
    author: 'Shree Devi Core Team',
    version: '1.5.0',
    latest_version: '1.5.0',
    category: 'system',
    is_active: 1,
    is_system: 1,
    config: {}
  }
];

const PLUGIN_CATALOG = [
  {
    slug: 'bis-hallmark-trust-seals',
    name: 'BIS Hallmark & Purity Guarantee Seals',
    description: 'Displays verified BIS 916 Hallmark, HUID certification, and insured shipping trust badges cleanly inside individual product detail pages.',
    author: 'Shree Devi Studio',
    version: '1.0.0',
    latest_version: '1.1.0',
    category: 'merchandising',
    features: ['Product page authenticity badges', 'Configurable purity guarantee copy', 'Lightweight responsive strip'],
    default_config: {
      badge_1: 'BIS 916 Hallmarked',
      badge_2: 'HUID Verified Purity',
      badge_3: 'Insured Showroom Pickup / Shipping'
    }
  },
  {
    slug: 'festive-announcement-ribbon',
    name: 'Festive Offer Top Ribbon Bar',
    description: 'Adds a dismissible festive offer strip above the storefront header to highlight Akshaya Tritiya, Diwali, or bridal coupon codes.',
    author: 'Shree Devi Studio',
    version: '1.0.0',
    latest_version: '1.2.0',
    category: 'marketing',
    features: ['Configurable offer message & coupon hint', 'Optional destination link', 'Clean gold-on-plum luxury styling'],
    default_config: {
      message: '✨ Festive Season Special: Explore handcrafted 916 Gold & Mugappu Chains since 2003.',
      link_text: 'Shop Bestsellers',
      link_url: '#/shop/'
    }
  },
  {
    slug: 'schema-jsonld-seo',
    name: 'Jewellery Schema.org JSON-LD SEO',
    description: 'Automatically generates valid JewelryStore and Product JSON-LD structured data into <head> for Google Rich Snippets & local SEO.',
    author: 'Shree Devi Studio',
    version: '1.2.0',
    latest_version: '1.2.0',
    category: 'seo',
    features: ['JewelryStore rich schema', 'Dynamic INR Product price & SKU schema', 'Google Search ready'],
    default_config: {
      business_type: 'JewelryStore',
      price_currency: 'INR',
      include_products: true
    }
  },
  {
    slug: 'recently-viewed-jewellery',
    name: 'Recently Viewed Jewellery Strip',
    description: 'Tracks the customer’s recently viewed pieces locally and displays a sleek "Recently Viewed" strip on product detail pages.',
    author: 'Shree Devi Studio',
    version: '1.0.5',
    latest_version: '1.0.5',
    category: 'merchandising',
    features: ['Remembers up to 4 viewed items per visitor', 'Matches product card aesthetic', 'Zero server database bloat'],
    default_config: {
      heading: 'Recently Viewed Jewellery',
      max_items: 4
    }
  },
  {
    slug: 'whatsapp-concierge-bubble',
    name: 'WhatsApp Showroom Concierge Tooltip',
    description: 'Enhances the floating WhatsApp button with an inviting showroom concierge speech badge displaying response hours.',
    author: 'Shree Devi Studio',
    version: '1.1.0',
    latest_version: '1.1.0',
    category: 'customer-support',
    features: ['Customizable greeting tooltip', 'Direct link to primary active WhatsApp number', 'Mobile friendly placement'],
    default_config: {
      tooltip_text: 'Need sizing or gold rate help? Chat with our showroom',
      show_on_mobile: true
    }
  },
  {
    slug: 'ga4-meta-analytics',
    name: 'GA4 & Meta Pixel Safe Tag Connector',
    description: 'Connects validated Google Analytics 4 (G-XXXX) and Meta Pixel IDs strictly via safe config without exposing arbitrary script injection.',
    author: 'Shree Devi Studio',
    version: '1.0.0',
    latest_version: '1.0.0',
    category: 'analytics',
    features: ['Strict ID validation (GA4 & Pixel)', 'Page & route change tracking', 'Zero exposed API secrets'],
    default_config: {
      ga4_id: '',
      meta_pixel_id: ''
    }
  },
  {
    slug: 'wordpress-rest-bridge',
    name: 'WordPress REST API Secure Connector',
    description: 'Connects securely server-side to an external WordPress installation configured via WP_SITE_URL environment variables without exposing credentials to the browser.',
    author: 'Shree Devi Integrations',
    version: '1.0.0',
    latest_version: '1.0.0',
    category: 'integrations',
    features: ['Uses WP_SITE_URL & WP_APP_PASSWORD env vars', 'Never exposes credentials in frontend JS', 'Server-side /api/plugins/wp-posts proxy'],
    default_config: {
      post_limit: 5,
      cache_seconds: 300
    }
  }
];

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function compareSemver(a, b) {
  const pa = String(a || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

function sanitizePluginRow(row) {
  const catEntry = PLUGIN_CATALOG.find(c => c.slug === row.slug);
  const catalogLatest = catEntry ? catEntry.latest_version : row.latest_version;
  const effectiveLatest = compareSemver(catalogLatest, row.version) > 0 ? catalogLatest : row.latest_version;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    author: row.author,
    version: row.version,
    latest_version: effectiveLatest,
    update_available: compareSemver(effectiveLatest, row.version) > 0,
    category: row.category,
    is_active: Boolean(row.is_active),
    is_system: Boolean(row.is_system),
    config: safeJsonParse(row.config_json, {}),
    manifest: safeJsonParse(row.manifest_json, {}),
    installed_at: row.installed_at,
    updated_at: row.updated_at
  };
}

async function ensureSystemPlugins() {
  for (const p of SYSTEM_ESSENTIAL_PLUGINS) {
    await db.run(
      `INSERT IGNORE INTO plugins (slug, name, description, author, version, latest_version, category, is_active, is_system, config_json, manifest_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.slug,
      p.name,
      p.description,
      p.author,
      p.version,
      p.latest_version,
      p.category,
      p.is_active,
      1,
      JSON.stringify(p.config || {}),
      JSON.stringify({ essential: true })
    );
  }
}

async function listInstalledPlugins() {
  await ensureSystemPlugins();
  const rows = await db.all(
    `SELECT * FROM plugins
     ORDER BY is_system DESC, is_active DESC, name ASC`
  );
  return rows.map(sanitizePluginRow);
}

async function getActiveStorefrontPlugins() {
  await ensureSystemPlugins();
  const rows = await db.all('SELECT * FROM plugins WHERE is_active = 1');
  return rows.map(r => {
    const clean = sanitizePluginRow(r);
    // Security: strip any hypothetical secret-looking keys if present in config
    const safeCfg = {};
    for (const [k, v] of Object.entries(clean.config || {})) {
      if (/secret|password|token|private_key/i.test(k)) continue;
      safeCfg[k] = v;
    }
    return {
      slug: clean.slug,
      name: clean.name,
      version: clean.version,
      category: clean.category,
      config: safeCfg
    };
  });
}

async function listCatalogWithStatus({ search = '', category = 'all' } = {}) {
  await ensureSystemPlugins();
  const installed = await listInstalledPlugins();
  const bySlug = new Map(installed.map(p => [p.slug, p]));
  const q = String(search || '').trim().toLowerCase();
  const cat = String(category || 'all').trim().toLowerCase();

  return PLUGIN_CATALOG
    .filter(item => {
      if (cat && cat !== 'all' && item.category !== cat) return false;
      if (q && !(item.name + ' ' + item.description + ' ' + item.category + ' ' + item.slug).toLowerCase().includes(q)) return false;
      return true;
    })
    .map(item => {
      const existing = bySlug.get(item.slug);
      return {
        ...item,
        installed: Boolean(existing),
        installed_version: existing ? existing.version : null,
        is_active: existing ? existing.is_active : false,
        update_available: existing ? existing.update_available : false
      };
    });
}

async function installPluginBySlug(slug, admin, { activate = false } = {}) {
  await ensureSystemPlugins();
  const cleanSlug = String(slug || '').trim().toLowerCase();
  const entry = PLUGIN_CATALOG.find(p => p.slug === cleanSlug);
  if (!entry) throw new Error('Requested plugin was not found in the available plugin directory.');

  const existing = await db.get('SELECT * FROM plugins WHERE slug = ?', cleanSlug);
  if (existing) {
    throw new Error(`"${entry.name}" is already installed.`);
  }

  const info = await db.run(
    `INSERT INTO plugins (slug, name, description, author, version, latest_version, category, is_active, is_system, config_json, manifest_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    entry.slug,
    entry.name,
    entry.description,
    entry.author,
    entry.version,
    entry.latest_version,
    entry.category,
    activate ? 1 : 0,
    JSON.stringify(entry.default_config || {}),
    JSON.stringify({ features: entry.features || [] })
  );

  const created = sanitizePluginRow(await db.get('SELECT * FROM plugins WHERE id = ?', Number(info.lastInsertRowid)));
  await logActivity({
    admin,
    action: 'INSTALL_PLUGIN',
    entityType: 'plugin',
    entityId: created.id,
    details: `Installed plugin "${created.name}" v${created.version}`
  });
  return created;
}

async function installCustomPluginManifest(rawManifest, admin) {
  await ensureSystemPlugins();
  if (!rawManifest || typeof rawManifest !== 'object') {
    throw new Error('Invalid plugin package format. Provide a valid JSON plugin manifest.');
  }
  const slug = String(rawManifest.slug || rawManifest.name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
  const name = String(rawManifest.name || '').trim().slice(0, 120);
  const description = String(rawManifest.description || 'Custom installed Shree Devi plugin extension.').trim().slice(0, 600);
  const author = String(rawManifest.author || admin?.name || 'Custom Author').trim().slice(0, 80);
  const version = /^\d+\.\d+\.\d+$/.test(String(rawManifest.version || '').trim()) ? String(rawManifest.version).trim() : '1.0.0';
  const category = String(rawManifest.category || 'custom').toLowerCase().replace(/[^a-z-]/g, '') || 'custom';

  if (!slug || !name) throw new Error('Plugin manifest must include valid "name" and "slug" fields.');
  if (SYSTEM_ESSENTIAL_PLUGINS.some(s => s.slug === slug)) {
    throw new Error('Cannot overwrite a protected essential system component.');
  }

  const existing = await db.get('SELECT * FROM plugins WHERE slug = ?', slug);
  if (existing) throw new Error(`A plugin with slug "${slug}" is already installed.`);

  const safeConfig = (rawManifest.default_config && typeof rawManifest.default_config === 'object' && !Array.isArray(rawManifest.default_config))
    ? rawManifest.default_config
    : {};

  const info = await db.run(
    `INSERT INTO plugins (slug, name, description, author, version, latest_version, category, is_active, is_system, config_json, manifest_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
    slug,
    name,
    description,
    author,
    version,
    version,
    category,
    JSON.stringify(safeConfig),
    JSON.stringify({ custom: true })
  );

  const created = sanitizePluginRow(await db.get('SELECT * FROM plugins WHERE id = ?', Number(info.lastInsertRowid)));
  await logActivity({
    admin,
    action: 'INSTALL_CUSTOM_PLUGIN',
    entityType: 'plugin',
    entityId: created.id,
    details: `Installed custom plugin manifest "${created.name}" (${created.slug}) v${created.version}`
  });
  return created;
}

async function togglePluginActivation(id, active, admin) {
  await ensureSystemPlugins();
  const row = await db.get('SELECT * FROM plugins WHERE id = ?', Number(id));
  if (!row) throw new Error('Plugin not found.');
  if (row.is_system && !active) {
    throw new Error(`"${row.name}" is an essential system component and cannot be deactivated.`);
  }
  const nextVal = active ? 1 : 0;
  await db.run('UPDATE plugins SET is_active = ?, updated_at = NOW() WHERE id = ?', nextVal, row.id);
  const updated = sanitizePluginRow(await db.get('SELECT * FROM plugins WHERE id = ?', row.id));
  await logActivity({
    admin,
    action: active ? 'ACTIVATE_PLUGIN' : 'DEACTIVATE_PLUGIN',
    entityType: 'plugin',
    entityId: updated.id,
    details: `${active ? 'Activated' : 'Deactivated'} plugin "${updated.name}"`
  });
  return updated;
}

async function updatePluginVersion(id, admin) {
  await ensureSystemPlugins();
  const row = await db.get('SELECT * FROM plugins WHERE id = ?', Number(id));
  if (!row) throw new Error('Plugin not found.');
  const catEntry = PLUGIN_CATALOG.find(p => p.slug === row.slug);
  const targetVer = catEntry ? catEntry.latest_version : row.latest_version;
  if (compareSemver(targetVer, row.version) <= 0) {
    return sanitizePluginRow(row);
  }

  // Merge new default config keys non-destructively without losing user-saved settings
  const curCfg = safeJsonParse(row.config_json, {});
  const nextCfg = Object.assign({}, catEntry?.default_config || {}, curCfg);

  await db.run(
    `UPDATE plugins
     SET version = ?, latest_version = ?, description = ?, config_json = ?, updated_at = NOW()
     WHERE id = ?`,
    targetVer,
    targetVer,
    catEntry ? catEntry.description : row.description,
    JSON.stringify(nextCfg),
    row.id
  );

  const updated = sanitizePluginRow(await db.get('SELECT * FROM plugins WHERE id = ?', row.id));
  await logActivity({
    admin,
    action: 'UPDATE_PLUGIN',
    entityType: 'plugin',
    entityId: updated.id,
    details: `Updated plugin "${updated.name}" from v${row.version} to v${targetVer}`
  });
  return updated;
}

async function updatePluginConfig(id, configPatch, admin) {
  await ensureSystemPlugins();
  const row = await db.get('SELECT * FROM plugins WHERE id = ?', Number(id));
  if (!row) throw new Error('Plugin not found.');
  if (!configPatch || typeof configPatch !== 'object' || Array.isArray(configPatch)) {
    throw new Error('Invalid plugin settings payload.');
  }

  // Security validation for analytics tag plugin
  if (row.slug === 'ga4-meta-analytics') {
    if (configPatch.ga4_id && !/^$|^G-[A-Z0-9]{6,15}$/i.test(String(configPatch.ga4_id).trim())) {
      throw new Error('GA4 Measurement ID must match format G-XXXXXXXXXX.');
    }
    if (configPatch.meta_pixel_id && !/^$|^\d{10,20}$/.test(String(configPatch.meta_pixel_id).trim())) {
      throw new Error('Meta Pixel ID must be numeric (10-20 digits).');
    }
  }

  const curCfg = safeJsonParse(row.config_json, {});
  const merged = Object.assign({}, curCfg, configPatch);
  await db.run('UPDATE plugins SET config_json = ?, updated_at = NOW() WHERE id = ?', JSON.stringify(merged), row.id);
  const updated = sanitizePluginRow(await db.get('SELECT * FROM plugins WHERE id = ?', row.id));
  await logActivity({
    admin,
    action: 'CONFIGURE_PLUGIN',
    entityType: 'plugin',
    entityId: updated.id,
    details: `Updated settings for plugin "${updated.name}"`
  });
  return updated;
}

async function checkPluginUpdates() {
  await ensureSystemPlugins();
  const installed = await listInstalledPlugins();
  let updatesAvailable = 0;
  for (const inst of installed) {
    const cat = PLUGIN_CATALOG.find(c => c.slug === inst.slug);
    if (cat && compareSemver(cat.latest_version, inst.latest_version) > 0) {
      await db.run('UPDATE plugins SET latest_version = ? WHERE id = ?', cat.latest_version, inst.id);
    }
    if (cat && compareSemver(cat.latest_version, inst.version) > 0) {
      updatesAvailable++;
    }
  }
  return {
    checked_at: new Date().toISOString(),
    updates_available: updatesAvailable,
    plugins: await listInstalledPlugins()
  };
}

async function deletePlugin(id, admin) {
  await ensureSystemPlugins();
  const row = await db.get('SELECT * FROM plugins WHERE id = ?', Number(id));
  if (!row) throw new Error('Plugin not found.');
  if (row.is_system) {
    const err = new Error(`"${row.name}" is an essential system component and cannot be deleted.`);
    err.status = 403;
    throw err;
  }
  if (row.is_active) {
    throw new Error(`Please deactivate "${row.name}" before removing it.`);
  }
  await db.run('DELETE FROM plugins WHERE id = ?', row.id);
  await logActivity({
    admin,
    action: 'DELETE_PLUGIN',
    entityType: 'plugin',
    entityId: row.id,
    details: `Removed plugin "${row.name}" (${row.slug})`
  });
  return { ok: true };
}

function getWordPressBridgeStatus() {
  const wpUrl = String(process.env.WP_SITE_URL || '').trim();
  const hasAuth = Boolean(process.env.WP_API_USER && process.env.WP_APP_PASSWORD);
  return {
    configured: Boolean(wpUrl),
    site_url: wpUrl ? wpUrl.replace(/^(https?:\/\/[^/]+).*$/, '$1') : '',
    authenticated: hasAuth
  };
}

async function fetchWordPressBridgePosts() {
  const wpUrl = String(process.env.WP_SITE_URL || '').trim().replace(/\/+$/, '');
  if (!wpUrl) return { configured: false, posts: [] };
  const row = await db.get("SELECT is_active, config_json FROM plugins WHERE slug = 'wordpress-rest-bridge'");
  if (!row || !row.is_active) return { configured: true, active: false, posts: [] };
  const cfg = safeJsonParse(row.config_json, { post_limit: 5 });
  const limit = Math.min(20, Math.max(1, Number(cfg.post_limit) || 5));
  const headers = { Accept: 'application/json' };
  if (process.env.WP_API_USER && process.env.WP_APP_PASSWORD) {
    const basic = Buffer.from(`${process.env.WP_API_USER}:${process.env.WP_APP_PASSWORD}`).toString('base64');
    headers.Authorization = `Basic ${basic}`;
  }
  const resp = await fetch(`${wpUrl}/wp-json/wp/v2/posts?per_page=${limit}&_fields=id,date,title,excerpt,link`, { headers });
  if (!resp.ok) throw new Error(`WordPress REST API returned HTTP ${resp.status}`);
  const posts = await resp.json();
  return { configured: true, active: true, posts };
}

async function searchWordPressDirectory(query) {
  const q = String(query || '').trim();
  if (!q) return { source: 'wordpress.org', plugins: [] };
  const url = `https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=${encodeURIComponent(q)}&request[per_page]=8`;
  const resp = await fetch(url, { headers: { 'User-Agent': 'ShreeDeviJewellersAdmin/1.0' } });
  if (!resp.ok) throw new Error(`WordPress directory returned HTTP ${resp.status}`);
  const data = await resp.json();
  const list = Array.isArray(data?.plugins) ? data.plugins : [];
  return {
    source: 'wordpress.org',
    plugins: list.map(p => ({
      slug: p.slug,
      name: String(p.name || p.slug).replace(/<[^>]+>/g, ''),
      version: p.version || '1.0.0',
      author: String(p.author || '').replace(/<[^>]+>/g, ''),
      short_description: String(p.short_description || '').replace(/<[^>]+>/g, ''),
      active_installs: Number(p.active_installs || 0),
      rating: Number(p.rating || 0),
      homepage: p.homepage || ''
    }))
  };
}

module.exports = {
  SYSTEM_ESSENTIAL_PLUGINS,
  PLUGIN_CATALOG,
  ensureSystemPlugins,
  listInstalledPlugins,
  getActiveStorefrontPlugins,
  listCatalogWithStatus,
  installPluginBySlug,
  installCustomPluginManifest,
  togglePluginActivation,
  updatePluginVersion,
  updatePluginConfig,
  checkPluginUpdates,
  deletePlugin,
  getWordPressBridgeStatus,
  fetchWordPressBridgePosts,
  searchWordPressDirectory
};
