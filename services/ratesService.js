const { db } = require('../db/database');

const OZ_TO_GRAM = 31.1034768;

async function getRateApiConfig() {
  const defaults = {
    api_enabled: true,
    auto_sync: true,
    manual_override: false,
    provider: 'gold-api + fawazahmed0-currency-api',
    gold_uplift_pct: 15.3,
    silver_uplift_pct: 18.6,
    last_api_error: '',
    last_sync_at: ''
  };
  const row = await db.get("SELECT value_json FROM website_content WHERE `key` = 'rate_api_config'");
  if (!row) return defaults;
  try {
    return { ...defaults, ...JSON.parse(row.value_json) };
  } catch {
    return defaults;
  }
}

async function saveRateApiConfig(cfg) {
  await db.run(
    `INSERT INTO website_content (\`key\`, value_json, updated_at)
     VALUES ('rate_api_config', ?, NOW())
     ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = NOW()`,
    JSON.stringify(cfg)
  );
}

async function getLatestRate() {
  return (await db.get('SELECT * FROM metal_rates ORDER BY id DESC LIMIT 1')) || null;
}

async function getRateHistory(limit = 50) {
  return db.all('SELECT * FROM metal_rates ORDER BY id DESC LIMIT ?', Number(limit) || 50);
}

function isSilverRateCategory(priceType, categoryName = '') {
  return String(priceType || '').toLowerCase() === 'silver' || /silver/i.test(String(categoryName || ''));
}

function defaultRateImage(priceType, categoryName = '') {
  return isSilverRateCategory(priceType, categoryName)
    ? '/images/coin-silver.png'
    : '/images/coin-gold.png';
}

function resolveRateImageUrl(imageUrl, priceType, categoryName = '') {
  const clean = String(imageUrl || '').trim();
  if (isSilverRateCategory(priceType, categoryName)) {
    // Strictly never use a Gold coin/product image for Silver
    if (!clean || /coin-gold|coll-gold|about-gold|product-pending/i.test(clean)) {
      return '/images/coin-silver.png';
    }
    return clean;
  }
  if (String(priceType || '').toLowerCase() === 'gold') {
    if (!clean || /coin-silver|coll-silver|about-silver|silver-pending/i.test(clean)) {
      return '/images/coin-gold.png';
    }
    return clean;
  }
  return clean || defaultRateImage(priceType, categoryName);
}

async function getRateCategories({ activeOnly = false } = {}) {
  const rows = await db.all(
    `SELECT * FROM rate_categories
     ${activeOnly ? "WHERE status = 'Active'" : ''}
     ORDER BY display_order ASC, id ASC`
  );
  return rows.map(r => ({
    ...r,
    image_url: resolveRateImageUrl(r.image_url, r.price_type, r.category_name)
  }));
}

async function getRateCategoryById(id) {
  const r = await db.get('SELECT * FROM rate_categories WHERE id = ?', Number(id));
  if (!r) return null;
  return {
    ...r,
    image_url: resolveRateImageUrl(r.image_url, r.price_type, r.category_name)
  };
}

async function getLatestRateMeta() {
  const row = await db.get(
    `SELECT updated_at, source, updated_by
     FROM rate_categories
     WHERE status = 'Active'
     ORDER BY updated_at DESC, id DESC
     LIMIT 1`
  );
  if (row) return row;
  const fallback = await db.get(
    `SELECT updated_at, source, updated_by
     FROM rate_categories
     ORDER BY updated_at DESC, id DESC
     LIMIT 1`
  );
  return fallback || { updated_at: null, source: 'manual', updated_by: 'System' };
}

async function syncCategoriesFromMetalRate(rateRow, updatedBy = 'System', source = 'manual') {
  if (!rateRow) return;
  const rows = await getRateCategories({ activeOnly: false });
  for (const rc of rows) {
    const upName = String(rc.category_name || '').toUpperCase();
    let nextPrice = null;
    if (upName.includes('22')) nextPrice = Number(rateRow.gold_22k);
    else if (upName.includes('18')) nextPrice = Number(rateRow.gold_18k);
    else if (upName.includes('24')) nextPrice = Number(rateRow.gold_24k);
    else if (upName.includes('14')) nextPrice = Number(rateRow.gold_14k);
    else if (upName.includes('9 KT') || upName.includes('9K')) nextPrice = Number(rateRow.gold_9k);
    else if (rc.price_type === 'Silver' || upName.includes('SILVER')) nextPrice = Number(rateRow.silver_1g);
    if (nextPrice && nextPrice > 0) {
      await db.run(
        `UPDATE rate_categories
         SET price_per_gram = ?, source = ?, updated_by = ?, updated_at = NOW()
         WHERE id = ?`,
        nextPrice, source === 'api' ? 'api' : 'manual', updatedBy, rc.id
      );
    }
  }
}

async function syncMetalRatesFromCategories(updatedBy = 'Admin', source = 'manual', notes = 'Admin category rate update') {
  const rows = await getRateCategories({ activeOnly: false });
  const latest = (await getLatestRate()) || {};
  const findBy = fn => rows.find(fn);
  const r22 = findBy(r => String(r.category_name).toUpperCase().includes('22'));
  const r18 = findBy(r => String(r.category_name).toUpperCase().includes('18'));
  const r24 = findBy(r => String(r.category_name).toUpperCase().includes('24'));
  const rSil = findBy(r => r.price_type === 'Silver' || String(r.category_name).toUpperCase().includes('SILVER'));

  const g22 = Number(r22?.price_per_gram || latest.gold_22k || 11770);
  const g24 = Number(r24?.price_per_gram || (r22 ? Math.round(g22 * (24 / 22)) : (latest.gold_24k || 12840)));
  const g18 = Number(r18?.price_per_gram || Math.round(g24 * 0.75));
  const g14 = Number(latest.gold_14k || Math.round(g24 * (14 / 24)));
  const g9 = Number(latest.gold_9k || Math.round(g24 * (9 / 24)));
  const sil = Number(rSil?.price_per_gram || latest.silver_1g || 105);

  const info = await db.run(
    `INSERT INTO metal_rates (
      gold_24k, gold_22k, gold_18k, gold_14k, gold_9k,
      silver_1g, gold_coin_1g, silver_coin_1g,
      gold_uplift_pct, silver_uplift_pct, source, notes, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    g24, g22, g18, g14, g9,
    sil, Number(latest.gold_coin_1g || g24), Number(latest.silver_coin_1g || sil),
    Number(latest.gold_uplift_pct ?? 15.3), Number(latest.silver_uplift_pct ?? 18.6),
    source === 'api' ? 'api' : 'manual',
    notes,
    updatedBy
  );
  return db.get('SELECT * FROM metal_rates WHERE id = ?', Number(info.lastInsertRowid));
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ac.signal, headers: { Accept: 'application/json' } });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

async function syncLiveRatesFromApi(triggeredBy = 'Auto Sync', options = {}) {
  const cfg = await getRateApiConfig();
  if (!cfg.api_enabled) {
    return { ok: false, skipped: true, error: 'Automatic rate API integration is disabled in settings.' };
  }
  if (cfg.manual_override && !options.force) {
    return {
      ok: false,
      skipped: true,
      manual_override: true,
      error: 'Manual rate override is currently active. Disable manual override to resume automatic API sync.'
    };
  }

  const sources = [
    async () => {
      const [au, ag, fx] = await Promise.all([
        fetchJsonWithTimeout('https://api.gold-api.com/price/XAU'),
        fetchJsonWithTimeout('https://api.gold-api.com/price/XAG'),
        fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD')
      ]);
      const inrPerUsd = fx?.rates?.INR;
      return [Number(au.price) * inrPerUsd / OZ_TO_GRAM, Number(ag.price) * inrPerUsd / OZ_TO_GRAM];
    },
    async () => {
      const [au, ag] = await Promise.all([
        fetchJsonWithTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json'),
        fetchJsonWithTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xag.json')
      ]);
      return [Number(au?.xau?.inr) / OZ_TO_GRAM, Number(ag?.xag?.inr) / OZ_TO_GRAM];
    },
    async () => {
      const [au, ag] = await Promise.all([
        fetchJsonWithTimeout('https://latest.currency-api.pages.dev/v1/currencies/xau.json'),
        fetchJsonWithTimeout('https://latest.currency-api.pages.dev/v1/currencies/xag.json')
      ]);
      return [Number(au?.xau?.inr) / OZ_TO_GRAM, Number(ag?.xag?.inr) / OZ_TO_GRAM];
    }
  ];

  const settled = await Promise.allSettled(sources.map(fn => fn()));
  const valid = settled
    .filter(r => r.status === 'fulfilled' && Array.isArray(r.value))
    .map(r => r.value)
    .filter(([au, ag]) => au > 2000 && au < 100000 && ag > 20 && ag < 5000);

  if (!valid.length) {
    const errMsg = 'External market rate APIs are currently unreachable. Manual rate remains active.';
    await saveRateApiConfig({ ...cfg, last_api_error: errMsg, last_attempt_at: new Date().toISOString() });
    return { ok: false, error: errMsg };
  }

  const ma = median(valid.map(x => x[0]));
  const ms = median(valid.map(x => x[1]));
  const filtered = valid.filter(x => Math.abs(x[0] / ma - 1) < 0.025 && Math.abs(x[1] / ms - 1) < 0.05);
  const pool = filtered.length ? filtered : valid;

  const spotAu = median(pool.map(x => x[0]));
  const spotAg = median(pool.map(x => x[1]));

  const latest = await getLatestRate();
  const goldUplift = Number(cfg.gold_uplift_pct ?? latest?.gold_uplift_pct ?? 15.3);
  const silverUplift = Number(cfg.silver_uplift_pct ?? latest?.silver_uplift_pct ?? 18.6);

  const gold24 = Math.round(spotAu * (1 + goldUplift / 100));
  const gold22 = Math.round(gold24 * (22 / 24));
  const gold18 = Math.round(gold24 * 0.75);
  const gold14 = Math.round(gold24 * (14 / 24));
  const gold9 = Math.round(gold24 * (9 / 24));
  const silver1g = Math.round(spotAg * (1 + silverUplift / 100) * 10) / 10;
  const goldCoin1g = latest?.gold_coin_1g ? Math.round(gold24 + (latest.gold_coin_1g - latest.gold_24k)) : gold24 + 110;
  const silverCoin1g = latest?.silver_coin_1g ? Math.round((silver1g + (latest.silver_coin_1g - latest.silver_1g)) * 10) / 10 : Math.round((silver1g + 10) * 10) / 10;

  const info = await db.run(
    `INSERT INTO metal_rates (
      gold_24k, gold_22k, gold_18k, gold_14k, gold_9k,
      silver_1g, gold_coin_1g, silver_coin_1g,
      gold_uplift_pct, silver_uplift_pct, source, notes, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'api', ?, ?)`,
    gold24, gold22, gold18, gold14, gold9,
    silver1g, Math.max(gold24, goldCoin1g), Math.max(silver1g, silverCoin1g),
    goldUplift, silverUplift,
    `Synced from live international spot (${pool.length} source${pool.length > 1 ? 's' : ''})`,
    triggeredBy
  );

  await saveRateApiConfig({
    ...cfg,
    manual_override: false,
    last_api_error: '',
    last_sync_at: new Date().toISOString()
  });
  const rate = await db.get('SELECT * FROM metal_rates WHERE id = ?', Number(info.lastInsertRowid));
  await syncCategoriesFromMetalRate(rate, triggeredBy, 'api');
  return { ok: true, rate };
}

module.exports = {
  getRateApiConfig,
  saveRateApiConfig,
  getLatestRate,
  getRateHistory,
  isSilverRateCategory,
  defaultRateImage,
  resolveRateImageUrl,
  getRateCategories,
  getRateCategoryById,
  getLatestRateMeta,
  syncCategoriesFromMetalRate,
  syncMetalRatesFromCategories,
  syncLiveRatesFromApi
};
