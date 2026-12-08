const crypto = require('crypto');

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';

function getRazorpayConfig() {
  const rawMode = String(process.env.RAZORPAY_MODE || 'test').trim().toLowerCase();
  const mode = rawMode === 'live' ? 'live' : 'test';
  const keyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

  const keyMatchesMode =
    !keyId ||
    (mode === 'test' && keyId.startsWith('rzp_test_')) ||
    (mode === 'live' && keyId.startsWith('rzp_live_'));

  const configured = Boolean(keyId && keySecret && keyMatchesMode);
  return {
    mode,
    keyId,
    keySecret,
    webhookSecret,
    keyMatchesMode,
    configured
  };
}

function getPublicRazorpayInfo() {
  const cfg = getRazorpayConfig();
  return {
    enabled: cfg.configured,
    mode: cfg.mode,
    key_id: cfg.configured ? cfg.keyId : '',
    webhook_configured: Boolean(cfg.webhookSecret),
    key_matches_mode: cfg.keyMatchesMode,
    methods: ['UPI / Google Pay / PhonePe', 'Credit & Debit Cards', 'Net Banking']
  };
}

function authHeader(cfg) {
  const creds = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`, 'utf8').toString('base64');
  return `Basic ${creds}`;
}

async function rzpRequest(method, endpoint, bodyObj = null) {
  const cfg = getRazorpayConfig();
  if (!cfg.configured) {
    const err = new Error(
      !cfg.keyId || !cfg.keySecret
        ? 'Razorpay API keys are not configured in .env (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET).'
        : `Razorpay key prefix (${cfg.keyId.slice(0, 9)}...) does not match RAZORPAY_MODE=${cfg.mode}.`
    );
    err.status = 503;
    throw err;
  }

  const opts = {
    method,
    headers: {
      Authorization: authHeader(cfg),
      'Content-Type': 'application/json'
    }
  };
  if (bodyObj !== null) {
    opts.body = JSON.stringify(bodyObj);
  }

  const res = await fetch(`${RAZORPAY_API_BASE}${endpoint}`, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.description || data?.error?.reason || `Razorpay API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status >= 400 && res.status < 500 ? 400 : 502;
    err.razorpayError = data?.error || null;
    throw err;
  }
  return data;
}

async function createRazorpayOrder({ amountInr, receipt, notes = {} }) {
  const amountPaise = Math.round(Number(amountInr) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    const err = new Error('Minimum online payment amount is ₹1.00 (100 paise).');
    err.status = 400;
    throw err;
  }
  return rzpRequest('POST', '/orders', {
    amount: amountPaise,
    currency: 'INR',
    receipt: String(receipt || '').slice(0, 40),
    payment_capture: 1,
    notes
  });
}

async function fetchRazorpayPayment(paymentId) {
  const clean = String(paymentId || '').trim();
  if (!clean) return null;
  return rzpRequest('GET', `/payments/${encodeURIComponent(clean)}`);
}

async function issueRazorpayRefund(paymentId, { amountInr = null, notes = {} } = {}) {
  const clean = String(paymentId || '').trim();
  if (!clean) {
    const err = new Error('Razorpay payment ID is required to issue a refund.');
    err.status = 400;
    throw err;
  }
  const payload = { speed: 'normal', notes };
  if (amountInr !== null && amountInr !== undefined && Number(amountInr) > 0) {
    payload.amount = Math.round(Number(amountInr) * 100);
  }
  return rzpRequest('POST', `/payments/${encodeURIComponent(clean)}/refund`, payload);
}

function timingSafeHexEqual(expectedHex, providedHex) {
  const a = Buffer.from(String(expectedHex || ''), 'utf8');
  const b = Buffer.from(String(providedHex || ''), 'utf8');
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyCheckoutSignature({ orderId, paymentId, signature }) {
  const cfg = getRazorpayConfig();
  if (!cfg.keySecret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', cfg.keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexEqual(expected, String(signature).trim());
}

function verifyWebhookSignature(rawBody, signatureHeader) {
  const cfg = getRazorpayConfig();
  if (!cfg.webhookSecret || !signatureHeader || rawBody === undefined || rawBody === null) {
    return false;
  }
  const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', cfg.webhookSecret)
    .update(buf)
    .digest('hex');
  return timingSafeHexEqual(expected, String(signatureHeader).trim());
}

module.exports = {
  getRazorpayConfig,
  getPublicRazorpayInfo,
  createRazorpayOrder,
  fetchRazorpayPayment,
  issueRazorpayRefund,
  verifyCheckoutSignature,
  verifyWebhookSignature
};
