const crypto = require('crypto');
const { db } = require('../db/database');

const ADMIN_COOKIE = 'sdj_admin_sid';
const CUSTOMER_COOKIE = 'sdj_cust_sid';
const SESSION_TTL_HOURS = 24;
const CUSTOMER_TTL_DAYS = 14;

function hashToken(rawToken) {
  const secret = process.env.SESSION_SECRET || 'dev-fallback-secret';
  return crypto.createHmac('sha256', secret).update(String(rawToken)).digest('hex');
}

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: maxAgeMs
  };
}

async function createAdminSession(adminId, req) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  await db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', nowIso);
  await db.run(
    `INSERT INTO admin_sessions (token_hash, admin_id, csrf_token, ip, user_agent, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    tokenHash,
    adminId,
    csrfToken,
    req.ip || '',
    String(req.get('user-agent') || '').slice(0, 191),
    expiresAt
  );

  return { rawToken, csrfToken, expiresAt };
}

async function requireAdmin(req, res, next) {
  try {
    const rawToken = req.cookies?.[ADMIN_COOKIE];
    if (!rawToken) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const tokenHash = hashToken(rawToken);
    const row = await db.get(
      `SELECT s.id AS session_id, s.csrf_token, s.expires_at,
              a.id AS admin_id, a.name, a.email, a.role, a.is_active
       FROM admin_sessions s
       JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`,
      tokenHash
    );

    if (!row || !row.is_active || new Date(row.expires_at).getTime() <= Date.now()) {
      if (row) {
        await db.run('DELETE FROM admin_sessions WHERE id = ?', row.session_id);
      }
      res.clearCookie(ADMIN_COOKIE, { path: '/' });
      return res.status(401).json({ error: 'Session expired or invalid' });
    }

    req.admin = {
      id: row.admin_id,
      name: row.name,
      email: row.email,
      role: row.role,
      sessionId: row.session_id
    };
    req.csrfToken = row.csrf_token;
    next();
  } catch (err) {
    next(err);
  }
}

function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const headerToken = String(req.get('x-csrf-token') || '');
  const expected = String(req.csrfToken || '');
  if (!headerToken || !expected || headerToken.length !== expected.length) {
    return res.status(403).json({ error: 'Invalid or missing CSRF token' });
  }
  try {
    const ok = crypto.timingSafeEqual(Buffer.from(headerToken), Buffer.from(expected));
    if (!ok) return res.status(403).json({ error: 'CSRF validation failed' });
  } catch {
    return res.status(403).json({ error: 'CSRF validation failed' });
  }
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.admin || !allowedRoles.includes(req.admin.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}

async function createCustomerSession(customerId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + CUSTOMER_TTL_DAYS * 86400 * 1000).toISOString();

  await db.run('DELETE FROM customer_sessions WHERE expires_at <= ?', nowIso);
  await db.run(
    `INSERT INTO customer_sessions (token_hash, customer_id, expires_at)
     VALUES (?, ?, ?)`,
    tokenHash,
    customerId,
    expiresAt
  );

  return { rawToken, expiresAt };
}

async function getCustomerFromRequest(req) {
  const rawToken = req.cookies?.[CUSTOMER_COOKIE];
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = await db.get(
    `SELECT s.id AS session_id, s.expires_at,
            c.id, c.name, c.email, c.phone, c.address
     FROM customer_sessions s
     JOIN customers c ON c.id = s.customer_id
     WHERE s.token_hash = ?`,
    tokenHash
  );

  if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
    if (row) await db.run('DELETE FROM customer_sessions WHERE id = ?', row.session_id);
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    sessionId: row.session_id
  };
}

module.exports = {
  ADMIN_COOKIE,
  CUSTOMER_COOKIE,
  SESSION_TTL_HOURS,
  CUSTOMER_TTL_DAYS,
  hashToken,
  cookieOptions,
  createAdminSession,
  requireAdmin,
  requireCsrf,
  requireRole,
  createCustomerSession,
  getCustomerFromRequest
};
