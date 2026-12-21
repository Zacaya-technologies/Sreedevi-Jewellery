const { db } = require('../db/database');

function round2(val) {
  return Math.round((Number(val) || 0) * 100) / 100;
}

const DEFAULT_STORE_SETTINGS = {
  store_name: 'Shree Devi Jewellers',
  legal_name: 'Shree Devi Jewellers',
  tagline: 'Pure 916 BIS Hallmarked Gold & Diamond Heritage',
  gstin: '',
  address: '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012, Tamil Nadu',
  phone: '+91 98431 44252',
  email: 'shreedevijewellers@gmail.com',
  website: 'https://shreedevijewellers.com',
  logo_path: '/images/logo-gold.png',
  currency: 'INR',
  default_gst_pct: 3,
  tax_inclusive: true,
  shipping_charge: 0,
  free_shipping_threshold: 50000,
  invoice_prefix: 'SDJ/INV',
  invoice_next_seq: 1,
  invoice_terms: 'All jewellery is BIS Hallmarked. Goods once sold can be exchanged as per store buyback policy.',
  low_stock_default: 2
};

async function getStoreSettings() {
  const row = await db.get("SELECT value_json FROM website_content WHERE `key` = 'store_settings'");
  if (!row) return { ...DEFAULT_STORE_SETTINGS };
  try {
    return { ...DEFAULT_STORE_SETTINGS, ...JSON.parse(row.value_json) };
  } catch {
    return { ...DEFAULT_STORE_SETTINGS };
  }
}

async function getLatestRateRow() {
  return (await db.get('SELECT * FROM metal_rates ORDER BY id DESC LIMIT 1')) || null;
}

function getRatePerGramForPurity(purity, rateRow) {
  if (!rateRow) return 0;
  const p = String(purity || '').trim().toUpperCase();
  if (!p) return 0;
  if (p.includes('24')) return Number(rateRow.gold_24k) || 0;
  if (p.includes('22') || p.includes('916')) return Number(rateRow.gold_22k) || 0;
  if (p.includes('18') || p.includes('750')) return Number(rateRow.gold_18k) || 0;
  if (p.includes('14')) return Number(rateRow.gold_14k) || 0;
  if (p.includes('9K') || p === '9KT' || p === '9') return Number(rateRow.gold_9k) || 0;
  if (p.includes('SILVER') || p.includes('999') || p.includes('925')) {
    return Number(rateRow.silver_1g ?? rateRow.silver_rate) || 0;
  }
  return 0;
}

function parseVariants(variantsJson) {
  if (Array.isArray(variantsJson)) return variantsJson;
  if (!variantsJson) return [];
  try {
    const parsed = JSON.parse(variantsJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function computeProductPricingSync(product, rateRow = null, storeSettings = null, variantName = '') {
  const settings = storeSettings || { ...DEFAULT_STORE_SETTINGS };
  const rate = rateRow || null;
  const taxInclusive = settings.tax_inclusive !== false;
  const gstPct = Number.isFinite(Number(product.gst_pct))
    ? Number(product.gst_pct)
    : Number(settings.default_gst_pct ?? 3);

  const variants = parseVariants(product.variants_json);
  const selectedVariant = variantName
    ? variants.find(v => String(v.name || '').toLowerCase() === String(variantName).toLowerCase())
    : null;

  const netWeight = Number(
    selectedVariant?.net_weight_grams ??
    product.net_weight_grams ??
    product.weight_grams ??
    0
  );
  const purity = selectedVariant?.purity || product.purity || '22K';
  const ratePerGram = getRatePerGramForPurity(purity, rate);
  const pricingMode = String(product.pricing_mode || 'manual').toLowerCase();

  const wastagePct = Number(product.wastage_pct) || 0;
  const makingType = String(product.making_charge_type || 'flat').toLowerCase();
  const makingVal = Number(product.making_charge_value) || 0;
  const stoneCharges = round2(Number(selectedVariant?.stone_charges ?? product.stone_charges) || 0);
  const discountAmount = round2(Number(product.discount_amount) || 0);

  if (pricingMode === 'auto' && netWeight > 0 && ratePerGram > 0) {
    const goldValue = round2(netWeight * ratePerGram);
    const wastageAmount = round2(goldValue * (wastagePct / 100));
    let makingCharges = 0;
    if (makingType === 'percent') {
      makingCharges = round2(goldValue * (makingVal / 100));
    } else if (makingType === 'per_gram') {
      makingCharges = round2(netWeight * makingVal);
    } else {
      makingCharges = round2(makingVal);
    }

    const preTaxPrice = Math.max(
      0,
      round2(goldValue + wastageAmount + makingCharges + stoneCharges - discountAmount)
    );
    const gstAmount = round2(preTaxPrice * (gstPct / 100));
    const unitPrice = taxInclusive ? round2(preTaxPrice + gstAmount) : preTaxPrice;

    return {
      is_auto_priced: true,
      pricing_mode: 'auto',
      purity,
      net_weight_grams: netWeight,
      rate_per_gram: ratePerGram,
      gold_value: goldValue,
      wastage_pct: wastagePct,
      wastage_amount: wastageAmount,
      making_charge_type: makingType,
      making_charge_value: makingVal,
      making_charges: makingCharges,
      stone_charges: stoneCharges,
      discount_amount: discountAmount,
      pre_tax_price: preTaxPrice,
      gst_pct: gstPct,
      gst_amount: gstAmount,
      unit_price: unitPrice,
      tax_inclusive: taxInclusive,
      variant_name: selectedVariant ? selectedVariant.name : (variantName || '')
    };
  }

  // Manual fixed price mode
  const fixedPrice = Number(selectedVariant?.price ?? product.price) || 0;
  let preTaxPrice = fixedPrice;
  let gstAmount = 0;
  let unitPrice = fixedPrice;

  if (fixedPrice > 0 && gstPct > 0) {
    if (taxInclusive) {
      preTaxPrice = round2(fixedPrice / (1 + gstPct / 100));
      gstAmount = round2(fixedPrice - preTaxPrice);
      unitPrice = round2(fixedPrice);
    } else {
      preTaxPrice = round2(fixedPrice);
      gstAmount = round2(fixedPrice * (gstPct / 100));
      unitPrice = round2(fixedPrice);
    }
  }

  return {
    is_auto_priced: false,
    pricing_mode: 'manual',
    purity,
    net_weight_grams: netWeight,
    rate_per_gram: ratePerGram,
    gold_value: netWeight > 0 && ratePerGram > 0 ? round2(netWeight * ratePerGram) : 0,
    wastage_pct: wastagePct,
    wastage_amount: 0,
    making_charge_type: makingType,
    making_charge_value: makingVal,
    making_charges: 0,
    stone_charges: stoneCharges,
    discount_amount: discountAmount,
    pre_tax_price: preTaxPrice,
    gst_pct: gstPct,
    gst_amount: gstAmount,
    unit_price: unitPrice,
    tax_inclusive: taxInclusive,
    variant_name: selectedVariant ? selectedVariant.name : (variantName || '')
  };
}

async function calculateProductPricing(product, rateRow = null, storeSettings = null, variantName = '') {
  const settings = storeSettings || (await getStoreSettings());
  const rate = rateRow !== null ? rateRow : (await getLatestRateRow());
  return computeProductPricingSync(product, rate, settings, variantName);
}

async function validateCouponCode(rawCode, subtotal, lineItems = []) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return { valid: false, error: 'Coupon code is required.' };

  const coupon = await db.get('SELECT * FROM coupons WHERE UPPER(code) = ?', code);
  if (!coupon) return { valid: false, error: 'Invalid coupon code.' };
  if (!coupon.is_active) return { valid: false, error: 'This coupon is currently inactive.' };

  const now = new Date();
  if (coupon.starts_at && new Date(coupon.starts_at) > now) {
    return { valid: false, error: 'This coupon is not active yet.' };
  }
  if (coupon.expires_at && new Date(coupon.expires_at) < now) {
    return { valid: false, error: 'This coupon has expired.' };
  }
  if (coupon.usage_limit && Number(coupon.used_count) >= Number(coupon.usage_limit)) {
    return { valid: false, error: 'Coupon usage limit has been reached.' };
  }

  let catIds = [];
  let prodIds = [];
  try { catIds = JSON.parse(coupon.category_ids_json || '[]').map(Number).filter(Boolean); } catch {}
  try { prodIds = JSON.parse(coupon.product_ids_json || '[]').map(Number).filter(Boolean); } catch {}

  let eligibleSubtotal = Number(subtotal) || 0;
  if ((catIds.length > 0 || prodIds.length > 0) && lineItems.length > 0) {
    eligibleSubtotal = lineItems
      .filter(it => (catIds.length && catIds.includes(Number(it.category_id))) || (prodIds.length && prodIds.includes(Number(it.product_id))))
      .reduce((sum, it) => sum + Number(it.line_total || 0), 0);
    if (eligibleSubtotal <= 0) {
      return { valid: false, error: 'Coupon does not apply to the selected items in your bag.' };
    }
  }

  const minOrderVal = Number(coupon.min_order_value || 0);
  if (minOrderVal > 0 && eligibleSubtotal < minOrderVal) {
    return {
      valid: false,
      error: `Minimum eligible order value of Rs. ${minOrderVal.toLocaleString('en-IN')} required.`
    };
  }

  let discount = 0;
  if (coupon.discount_type === 'percent') {
    discount = round2(eligibleSubtotal * (Number(coupon.discount_value) / 100));
    if (coupon.max_discount && Number(coupon.max_discount) > 0) {
      discount = Math.min(discount, Number(coupon.max_discount));
    }
  } else {
    discount = round2(Number(coupon.discount_value));
  }
  discount = Math.min(discount, eligibleSubtotal);

  return {
    valid: true,
    coupon,
    discount_amount: discount,
    eligible_subtotal: eligibleSubtotal
  };
}

async function calculateCheckoutTotals(itemsInput, couponCode = '') {
  const settings = await getStoreSettings();
  const rateRow = await getLatestRateRow();
  const taxInclusive = settings.tax_inclusive !== false;
  const defaultGstPct = Number(settings.default_gst_pct ?? 3);

  const resolvedItems = [];
  let rawSubtotal = 0;

  for (const item of itemsInput) {
    const prodId = String(item.product_id ?? '').trim();
    const product = await db.get(
      'SELECT * FROM products WHERE (CAST(id AS CHAR) = ? OR legacy_id = ?) AND is_published = 1',
      prodId,
      prodId
    );
    if (!product) {
      const err = new Error(`Product #${item.product_id} not found or unavailable`);
      err.statusCode = 400;
      throw err;
    }
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const availStock = Number(product.stock_qty ?? 0);
    if (availStock < qty) {
      const err = new Error(`Insufficient stock for "${product.name}". Only ${availStock} left.`);
      err.statusCode = 400;
      throw err;
    }

    const pricing = computeProductPricingSync(product, rateRow, settings, item.variant_name || '');
    const lineTotal = round2(pricing.unit_price * qty);
    rawSubtotal = round2(rawSubtotal + lineTotal);

    resolvedItems.push({
      product,
      product_id: product.id,
      category_id: product.category_id,
      product_name: product.name,
      sku: product.sku,
      purity: pricing.purity,
      weight_grams: pricing.net_weight_grams || Number(product.weight_grams) || 0,
      quantity: qty,
      unit_price: pricing.unit_price,
      pre_tax_price: pricing.pre_tax_price,
      gold_value: round2(pricing.gold_value * qty),
      making_charges: round2(pricing.making_charges * qty),
      wastage_amount: round2(pricing.wastage_amount * qty),
      stone_charges: round2(pricing.stone_charges * qty),
      item_discount_amount: round2(pricing.discount_amount * qty),
      gst_pct: pricing.gst_pct,
      gst_amount: round2(pricing.gst_amount * qty),
      variant_name: pricing.variant_name || '',
      line_total: lineTotal
    });
  }

  let discountAmount = 0;
  let appliedCoupon = null;
  if (couponCode && String(couponCode).trim()) {
    const cRes = await validateCouponCode(couponCode, rawSubtotal, resolvedItems);
    if (!cRes.valid) {
      const err = new Error(cRes.error);
      err.statusCode = 400;
      throw err;
    }
    discountAmount = cRes.discount_amount;
    appliedCoupon = cRes.coupon;
  }

  const netMerchandise = Math.max(0, round2(rawSubtotal - discountAmount));
  const freeThresh = Number(settings.free_shipping_threshold ?? 50000);
  const baseShipping = Number(settings.shipping_charge ?? 0);
  const shippingAmount = netMerchandise > 0 && (freeThresh <= 0 || netMerchandise < freeThresh)
    ? round2(baseShipping)
    : 0;

  let gstAmount = 0;
  if (taxInclusive) {
    // Re-attribute GST proportionally after any coupon discount
    const discountRatio = rawSubtotal > 0 ? netMerchandise / rawSubtotal : 1;
    gstAmount = round2(
      resolvedItems.reduce((sum, it) => sum + Number(it.gst_amount || 0), 0) * discountRatio
    );
  } else {
    const discountRatio = rawSubtotal > 0 ? netMerchandise / rawSubtotal : 1;
    gstAmount = round2(
      resolvedItems.reduce((sum, it) => sum + (it.pre_tax_price * it.quantity * (it.gst_pct / 100)), 0) * discountRatio
    );
  }

  const totalAmount = taxInclusive
    ? round2(netMerchandise + shippingAmount)
    : round2(netMerchandise + gstAmount + shippingAmount);

  return {
    items: resolvedItems,
    subtotal: rawSubtotal,
    discount_amount: discountAmount,
    coupon_code: appliedCoupon ? appliedCoupon.code : '',
    coupon_id: appliedCoupon ? appliedCoupon.id : null,
    shipping_amount: shippingAmount,
    gst_pct: defaultGstPct,
    gst_amount: gstAmount,
    tax_inclusive: taxInclusive,
    total_amount: totalAmount,
    store_settings: settings
  };
}

async function generateNextInvoiceNumber(orderId) {
  const row = await db.get("SELECT value_json FROM website_content WHERE `key` = 'store_settings'");
  let cfg = { ...DEFAULT_STORE_SETTINGS };
  if (row) {
    try { cfg = { ...cfg, ...JSON.parse(row.value_json) }; } catch {}
  }
  const prefix = String(cfg.invoice_prefix || 'SDJ/INV').replace(/\/+$/, '');
  const seq = Math.max(1, parseInt(cfg.invoice_next_seq, 10) || 1);
  const fyStart = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const fy = `${String(fyStart).slice(-2)}-${String(fyStart + 1).slice(-2)}`;
  let candidate = `${prefix}/${fy}/${String(seq).padStart(4, '0')}`;

  // Ensure uniqueness even if imported/edited orders exist
  let checkSeq = seq;
  while (await db.get('SELECT id FROM orders WHERE invoice_number = ? AND id != ?', candidate, orderId || 0)) {
    checkSeq += 1;
    candidate = `${prefix}/${fy}/${String(checkSeq).padStart(4, '0')}`;
  }

  cfg.invoice_next_seq = checkSeq + 1;
  await db.run(
    `INSERT INTO website_content (\`key\`, value_json, updated_at)
     VALUES ('store_settings', ?, NOW())
     ON DUPLICATE KEY UPDATE value_json = VALUES(value_json), updated_at = NOW()`,
    JSON.stringify(cfg)
  );

  return candidate;
}

module.exports = {
  DEFAULT_STORE_SETTINGS,
  getStoreSettings,
  getLatestRateRow,
  getRatePerGramForPurity,
  parseVariants,
  computeProductPricingSync,
  calculateProductPricing,
  validateCouponCode,
  calculateCheckoutTotals,
  generateNextInvoiceNumber,
  round2
};
