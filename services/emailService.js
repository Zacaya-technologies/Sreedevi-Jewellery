const { db } = require('../db/database');
const { getStoreSettings } = require('./pricingService');
const { generateInvoicePdfBuffer } = require('./pdfService');

const DEFAULT_EMAIL_SETTINGS = {
  enabled: true,
  from_name: 'Shree Devi Jewellers',
  from_email: process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev',
  business_email: process.env.BUSINESS_EMAIL || 'shreedevijewellers@gmail.com',
  reply_to: process.env.BUSINESS_EMAIL || 'shreedevijewellers@gmail.com',
  notify_admin_on_order: true,
  notify_customer_on_order: true,
  notify_customer_on_status: true,
  attach_invoice_pdf: true
};

async function getEmailSettings() {
  const row = await db.get("SELECT value_json FROM website_content WHERE `key` = 'email_settings'");
  let parsed = {};
  if (row) {
    try { parsed = JSON.parse(row.value_json); } catch {}
  }
  return {
    ...DEFAULT_EMAIL_SETTINGS,
    ...parsed,
    from_email: parsed.from_email || process.env.RESEND_FROM_EMAIL || DEFAULT_EMAIL_SETTINGS.from_email,
    business_email: parsed.business_email || process.env.BUSINESS_EMAIL || DEFAULT_EMAIL_SETTINGS.business_email,
    api_key_configured: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim())
  };
}

async function logEmailAttempt({ event_type, recipient, subject, status, provider_id = '', error_message = '' }) {
  try {
    await db.run(
      `INSERT INTO email_logs (recipient, subject, event_type, status, provider_id, error_message)
       VALUES (?, ?, ?, ?, ?, ?)`,
      String(recipient || ''),
      String(subject || ''),
      event_type || 'general',
      status,
      String(provider_id || ''),
      String(error_message || '')
    );
  } catch (err) {
    console.warn('Could not log email attempt:', err.message);
  }
}

async function sendEmail({
  to,
  subject,
  html,
  replyTo,
  attachments = [],
  eventType = 'general',
  relatedType = '',
  relatedId = 0
}) {
  const settings = await getEmailSettings();
  const recipients = (Array.isArray(to) ? to : [to]).filter(e => e && String(e).includes('@'));
  if (!recipients.length) {
    await logEmailAttempt({
      event_type: eventType,
      recipient: String(to || ''),
      subject,
      status: 'skipped',
      error_message: 'No valid recipient email address',
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: false, skipped: true, reason: 'No valid recipient email' };
  }

  if (!settings.enabled) {
    await logEmailAttempt({
      event_type: eventType,
      recipient: recipients.join(', '),
      subject,
      status: 'skipped',
      error_message: 'Email notifications disabled in settings',
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: false, skipped: true, reason: 'Email disabled' };
  }

  const apiKey = process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim();
  const fromHeader = `${settings.from_name || 'Shree Devi Jewellers'} <${settings.from_email || 'onboarding@resend.dev'}>`;

  const payload = {
    from: fromHeader,
    to: recipients,
    subject,
    html
  };
  if (replyTo || settings.reply_to) payload.reply_to = replyTo || settings.reply_to;
  if (attachments && attachments.length) {
    payload.attachments = attachments.map(a => ({
      filename: a.filename,
      content: Buffer.isBuffer(a.content) ? a.content.toString('base64') : a.content
    }));
  }

  // Test hook or real Resend API call
  if (typeof global.__MOCK_RESEND_SENDER === 'function') {
    const mockRes = await global.__MOCK_RESEND_SENDER(payload);
    await logEmailAttempt({
      event_type: eventType,
      recipient: recipients.join(', '),
      subject,
      status: 'sent',
      provider_id: mockRes?.id || 'mock_resend_id',
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: true, id: mockRes?.id || 'mock_resend_id' };
  }

  if (!apiKey) {
    await logEmailAttempt({
      event_type: eventType,
      recipient: recipients.join(', '),
      subject,
      status: 'skipped',
      error_message: 'RESEND_API_KEY is not configured in environment variables',
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: false, skipped: true, reason: 'RESEND_API_KEY not configured' };
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = data.message || `Resend HTTP ${resp.status}`;
      await logEmailAttempt({
        event_type: eventType,
        recipient: recipients.join(', '),
        subject,
        status: 'failed',
        error_message: msg,
        related_type: relatedType,
        related_id: relatedId
      });
      return { sent: false, error: msg };
    }

    await logEmailAttempt({
      event_type: eventType,
      recipient: recipients.join(', '),
      subject,
      status: 'sent',
      provider_id: data.id || '',
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: true, id: data.id };
  } catch (err) {
    await logEmailAttempt({
      event_type: eventType,
      recipient: recipients.join(', '),
      subject,
      status: 'failed',
      error_message: err.message,
      related_type: relatedType,
      related_id: relatedId
    });
    return { sent: false, error: err.message };
  }
}

async function sendContactNotificationEmail(enquiry) {
  const settings = await getEmailSettings();
  const target = settings.business_email;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e6d7c3;border-radius:8px;overflow:hidden">
      <div style="background:#3b0021;color:#f5d796;padding:18px 22px">
        <h2 style="margin:0;font-size:18px">Shree Devi Jewellers — New Website Enquiry</h2>
      </div>
      <div style="padding:20px 22px;color:#222">
        <p><strong>Name:</strong> ${escapeHtml(enquiry.name)}</p>
        <p><strong>Phone:</strong> ${escapeHtml(enquiry.phone)}</p>
        <p><strong>Email:</strong> ${escapeHtml(enquiry.email || 'Not provided')}</p>
        <p><strong>Subject / Product:</strong> ${escapeHtml(enquiry.subject || enquiry.product_name || 'General Enquiry')}</p>
        <p><strong>Message:</strong><br>${escapeHtml(enquiry.message || '').replace(/\n/g, '<br>')}</p>
      </div>
    </div>
  `;
  return sendEmail({
    to: target,
    subject: `New Enquiry from ${enquiry.name} (${enquiry.phone})`,
    html,
    replyTo: enquiry.email && enquiry.email.includes('@') ? enquiry.email : undefined,
    eventType: 'contact_enquiry',
    relatedType: 'enquiry',
    relatedId: enquiry.id || 0
  });
}

async function sendOrderLifecycleEmail(order, items, eventType = 'order_confirmation', opts = {}) {
  const settings = await getEmailSettings();
  const store = await getStoreSettings();
  const shouldAttachInvoice = opts.attachInvoice !== false && settings.attach_invoice_pdf !== false;
  const attachments = [];

  if (shouldAttachInvoice && ['order_confirmation', 'payment_paid', 'status_Delivered'].includes(eventType)) {
    try {
      const pdfBuf = await generateInvoicePdfBuffer(order, items, store);
      const safeInv = String(order.invoice_number || order.order_number).replace(/[^a-zA-Z0-9_-]/g, '_');
      attachments.push({ filename: `${safeInv}.pdf`, content: pdfBuf });
    } catch (err) {
      console.warn('Invoice PDF attachment generation failed:', err.message);
    }
  }

  const totalFormatted = 'Rs. ' + Number(order.total_amount || 0).toLocaleString('en-IN');
  const itemRows = (items || [])
    .map(i => `<li>${escapeHtml(i.product_name)} × ${i.quantity} — Rs. ${Number(i.line_total).toLocaleString('en-IN')}</li>`)
    .join('');

  let headline = 'Order Confirmation';
  if (eventType === 'payment_paid') headline = 'Payment Confirmed & Invoice Attached';
  else if (eventType.startsWith('status_')) headline = `Order Status Updated: ${order.order_status}`;

  const trackingHtml = order.tracking_id
    ? `<p><strong>Courier:</strong> ${escapeHtml(order.courier_name || '-')} | <strong>Tracking ID:</strong> ${escapeHtml(order.tracking_id)}${order.tracking_url ? ` (<a href="${escapeHtml(order.tracking_url)}">Track Package</a>)` : ''}</p>`
    : '';

  const customerHtml = `
    <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;border:1px solid #e6d7c3;border-radius:8px;overflow:hidden">
      <div style="background:#3b0021;color:#f5d796;padding:18px 22px">
        <h2 style="margin:0;font-size:18px">${escapeHtml(store.store_name)} — ${escapeHtml(headline)}</h2>
      </div>
      <div style="padding:20px 22px;color:#222">
        <p>Dear ${escapeHtml(order.customer_name)},</p>
        <p>Your order <strong>${escapeHtml(order.order_number)}</strong> (Invoice: <strong>${escapeHtml(order.invoice_number || '-')}</strong>) is currently <strong>${escapeHtml(order.order_status)}</strong> (${escapeHtml(order.payment_status)}).</p>
        ${trackingHtml}
        <ul>${itemRows}</ul>
        <p><strong>Grand Total:</strong> ${totalFormatted}</p>
        <p style="font-size:12px;color:#666">For assistance, call ${escapeHtml(store.phone)} or reply to this email.</p>
      </div>
    </div>
  `;

  const results = {};
  if (settings.notify_customer_on_order && order.customer_email) {
    results.customer = await sendEmail({
      to: order.customer_email,
      subject: `${store.store_name}: ${headline} (${order.order_number})`,
      html: customerHtml,
      attachments,
      eventType,
      relatedType: 'order',
      relatedId: order.id
    });
  }

  if (eventType === 'order_confirmation' && settings.notify_admin_on_order && settings.business_email) {
    results.admin = await sendEmail({
      to: settings.business_email,
      subject: `New Order ${order.order_number} — ${totalFormatted} (${order.customer_name})`,
      html: customerHtml,
      attachments,
      eventType: 'admin_new_order',
      relatedType: 'order',
      relatedId: order.id
    });
  }

  return results;
}

async function sendPasswordResetEmail(customer, resetToken, baseUrl = '') {
  const store = await getStoreSettings();
  const origin = baseUrl || store.website || '';
  const resetLink = origin ? `${origin.replace(/\/+$/, '')}/#/reset-password?token=${encodeURIComponent(resetToken)}` : resetToken;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;border:1px solid #e6d7c3;border-radius:8px;overflow:hidden">
      <div style="background:#3b0021;color:#f5d796;padding:18px 22px">
        <h2 style="margin:0;font-size:18px">${escapeHtml(store.store_name)} — Password Reset</h2>
      </div>
      <div style="padding:20px 22px;color:#222">
        <p>Dear ${escapeHtml(customer.name || 'Customer')},</p>
        <p>Use the reset token below (valid for 60 minutes) to set a new password for your account:</p>
        <p style="background:#fbf4ea;padding:10px 14px;border-radius:6px;font-family:monospace;font-size:15px"><strong>${escapeHtml(resetToken)}</strong></p>
        ${origin ? `<p><a href="${escapeHtml(resetLink)}" style="color:#5a0a35;font-weight:bold">Click here to reset your password</a></p>` : ''}
        <p style="font-size:12px;color:#666">If you did not request a password reset, please ignore this message.</p>
      </div>
    </div>
  `;
  return sendEmail({
    to: customer.email,
    subject: `${store.store_name}: Password Reset Request`,
    html,
    eventType: 'password_reset',
    relatedType: 'customer',
    relatedId: customer.id
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

module.exports = {
  DEFAULT_EMAIL_SETTINGS,
  getEmailSettings,
  sendEmail,
  sendContactNotificationEmail,
  sendOrderLifecycleEmail,
  sendPasswordResetEmail
};
