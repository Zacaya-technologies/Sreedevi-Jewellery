const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

function fmtRs(n) {
  const num = Number(n) || 0;
  return 'Rs. ' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function isTaxInvoiceEligible(storeSettings) {
  const s = storeSettings || {};
  return Boolean(
    String(s.legal_name || '').trim() &&
    String(s.gstin || '').trim() &&
    String(s.address || '').trim()
  );
}

function resolveLogoFile(storeSettings) {
  const candidates = [];
  if (storeSettings && storeSettings.logo_path) {
    const clean = String(storeSettings.logo_path).replace(/^\/+/, '');
    candidates.push(path.resolve(process.cwd(), 'public', clean));
    candidates.push(path.resolve(process.cwd(), clean));
  }
  candidates.push(path.resolve(process.cwd(), 'public', 'images', 'logo-gold.png'));
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && /\.(png|jpe?g)$/i.test(p)) return p;
    } catch {}
  }
  return null;
}

function renderSingleInvoicePage(doc, order, items, storeSettings, isFirstPage) {
  if (!isFirstPage) doc.addPage();
  const s = storeSettings || {};
  const taxEligible = isTaxInvoiceEligible(s);
  const titleText = taxEligible ? 'TAX INVOICE' : 'ORDER INVOICE';
  const left = 42;
  const right = doc.page.width - 42;
  const width = right - left;

  // Header band
  doc.rect(left, 36, width, 74).fill('#3b0021');
  const logoPath = resolveLogoFile(s);
  let textStart = left + 16;
  if (logoPath) {
    try {
      doc.image(logoPath, left + 14, 46, { height: 52 });
      textStart = left + 82;
    } catch {}
  }

  doc.fillColor('#c8963e').font('Helvetica-Bold').fontSize(16)
    .text(s.legal_name || s.store_name || 'Shree Devi Jewellers', textStart, 45, { width: 310 });
  doc.fillColor('#ffffff').font('Helvetica').fontSize(8.5)
    .text(s.address || '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012', textStart, 65, { width: 310 });
  doc.text(
    `Phone: ${s.phone || '+91 98431 44252'}  |  Email: ${s.email || 'shreedevijewellers@gmail.com'}`,
    textStart, 88, { width: 320 }
  );
  if (taxEligible) {
    doc.fillColor('#f5d796').font('Helvetica-Bold').fontSize(8.5)
      .text(`GSTIN: ${s.gstin}`, right - 160, 48, { width: 146, align: 'right' });
  }
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(13)
    .text(titleText, right - 160, 68, { width: 146, align: 'right' });

  // Invoice & Customer boxes
  let y = 124;
  doc.roundedRect(left, y, width * 0.52, 88, 4).lineWidth(0.75).strokeColor('#d6c6b2').stroke();
  doc.roundedRect(left + width * 0.54, y, width * 0.46, 88, 4).lineWidth(0.75).strokeColor('#d6c6b2').stroke();

  doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(9).text('BILL TO / CUSTOMER', left + 10, y + 8);
  doc.fillColor('#222222').font('Helvetica-Bold').fontSize(10).text(order.customer_name || 'Customer', left + 10, y + 23);
  doc.font('Helvetica').fontSize(8.5)
    .text(`Phone: ${order.customer_phone || '-'}`, left + 10, y + 38)
    .text(`Email: ${order.customer_email || '-'}`, left + 10, y + 51)
    .text(`Address: ${order.shipping_address || order.delivery_address || 'Showroom Pickup'}`, left + 10, y + 64, { width: width * 0.48 });

  const rx = left + width * 0.54 + 10;
  doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(9).text('INVOICE DETAILS', rx, y + 8);
  doc.fillColor('#222222').font('Helvetica').fontSize(8.5)
    .text(`Invoice No: ${order.invoice_number || order.order_number}`, rx, y + 24)
    .text(`Order Ref: ${order.order_number}`, rx, y + 37)
    .text(`Date: ${new Date(order.invoice_generated_at || order.created_at || Date.now()).toLocaleDateString('en-IN')}`, rx, y + 50)
    .text(`Payment: ${order.payment_method || 'N/A'} (${order.payment_status || 'Pending'})`, rx, y + 63)
    .text(`Order Status: ${order.order_status || 'Pending'}`, rx, y + 75);

  y += 104;

  // Line items table header
  const colX = {
    sno: left + 6,
    item: left + 30,
    purity: left + 205,
    wt: left + 250,
    qty: left + 302,
    rate: left + 332,
    total: left + 422
  };
  doc.rect(left, y, width, 22).fill('#f4ebdf');
  doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(8.5);
  doc.text('#', colX.sno, y + 7);
  doc.text('Jewellery Item / SKU', colX.item, y + 7);
  doc.text('Purity', colX.purity, y + 7);
  doc.text('Net Wt', colX.wt, y + 7);
  doc.text('Qty', colX.qty, y + 7);
  doc.text('Unit Price', colX.rate, y + 7, { width: 82, align: 'right' });
  doc.text('Amount', colX.total, y + 7, { width: right - colX.total - 6, align: 'right' });
  y += 24;

  doc.font('Helvetica').fontSize(8.5).fillColor('#222222');
  (items || []).forEach((it, idx) => {
    if (y > doc.page.height - 170) {
      doc.addPage();
      y = 48;
    }
    const label = it.variant_name ? `${it.product_name} (${it.variant_name})` : it.product_name;
    const wt = Number(it.weight_grams) > 0 ? `${Number(it.weight_grams).toFixed(2)} g` : '-';
    const subParts = [];
    if (Number(it.gold_value) > 0) subParts.push(`Metal: ${fmtRs(it.gold_value)}`);
    if (Number(it.making_charges) > 0) subParts.push(`Making: ${fmtRs(it.making_charges)}`);
    if (Number(it.wastage_amount) > 0) subParts.push(`Wastage: ${fmtRs(it.wastage_amount)}`);
    if (Number(it.stone_charges) > 0) subParts.push(`Stone: ${fmtRs(it.stone_charges)}`);
    const rowHeight = subParts.length ? 30 : 20;

    if (idx % 2 === 1) {
      doc.rect(left, y - 2, width, rowHeight).fill('#fcfaf7');
    }
    doc.fillColor('#222222').font('Helvetica-Bold').fontSize(8.5)
      .text(String(idx + 1), colX.sno, y + 2)
      .text(`${label} [${it.sku || '-'}]`, colX.item, y + 2, { width: 170 });
    doc.font('Helvetica').fontSize(8.5)
      .text(it.purity || '-', colX.purity, y + 2)
      .text(wt, colX.wt, y + 2)
      .text(String(it.quantity), colX.qty, y + 2)
      .text(fmtRs(it.unit_price), colX.rate, y + 2, { width: 82, align: 'right' })
      .text(fmtRs(it.line_total), colX.total, y + 2, { width: right - colX.total - 6, align: 'right' });

    if (subParts.length) {
      doc.fillColor('#6b5e54').fontSize(7.2)
        .text(subParts.join(' | '), colX.item, y + 14, { width: 320 });
    }
    y += rowHeight + 2;
  });

  doc.moveTo(left, y + 4).lineTo(right, y + 4).strokeColor('#d6c6b2').lineWidth(0.75).stroke();
  y += 14;

  // Summary block
  const subtotal = Number(order.subtotal) || Number(order.total_amount) || 0;
  const discount = Number(order.discount_amount) || 0;
  const shipping = Number(order.shipping_amount) || 0;
  const gst = Number(order.gst_amount) || 0;
  const gstPct = Number(order.gst_pct) || 3;
  const grandTotal = Number(order.total_amount) || 0;

  const sx = left + width * 0.54;
  const svx = right - 110;
  const addSummaryLine = (lbl, val, bold = false, color = '#222222') => {
    doc.fillColor(color).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 8.5);
    doc.text(lbl, sx, y, { width: 130 });
    doc.text(val, svx, y, { width: 104, align: 'right' });
    y += bold ? 18 : 14;
  };

  addSummaryLine('Merchandise Subtotal:', fmtRs(subtotal));
  if (discount > 0) {
    addSummaryLine(
      `Coupon Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}:`,
      `- ${fmtRs(discount)}`,
      false,
      '#1d6f42'
    );
  }
  addSummaryLine('Insured Shipping:', shipping > 0 ? fmtRs(shipping) : 'FREE');
  if (gst > 0) {
    if (taxEligible) {
      const half = gst / 2;
      addSummaryLine(`CGST (${(gstPct / 2).toFixed(2)}%):`, fmtRs(half));
      addSummaryLine(`SGST (${(gstPct / 2).toFixed(2)}%):`, fmtRs(half));
    } else {
      addSummaryLine(`Estimated GST (${gstPct}% incl.):`, fmtRs(gst));
    }
  }
  doc.rect(sx - 6, y - 2, right - sx + 6, 22).fill('#f4ebdf');
  y += 4;
  addSummaryLine('GRAND TOTAL:', fmtRs(grandTotal), true, '#3b0021');

  // Tracking & terms footer
  if (order.courier_name || order.tracking_id) {
    y += 6;
    doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(8.5).text('SHIPPING & TRACKING', left, y);
    y += 12;
    doc.fillColor('#333333').font('Helvetica').fontSize(8.5)
      .text(`Courier: ${order.courier_name || '-'}  |  Tracking ID: ${order.tracking_id || '-'}`, left, y);
    y += 16;
  }

  const footerY = doc.page.height - 85;
  doc.moveTo(left, footerY).lineTo(right, footerY).strokeColor('#d6c6b2').lineWidth(0.5).stroke();
  doc.fillColor('#555555').font('Helvetica').fontSize(7.5)
    .text(s.invoice_terms || 'Thank you for shopping with Shree Devi Jewellers.', left, footerY + 8, { width: width * 0.65 });
  doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(8.5)
    .text(`For ${s.legal_name || s.store_name || 'Shree Devi Jewellers'}`, right - 180, footerY + 8, { width: 180, align: 'right' });
  doc.fillColor('#666666').font('Helvetica').fontSize(7.5)
    .text('Authorised Signatory (Computer Generated)', right - 180, footerY + 34, { width: 180, align: 'right' });
}

function collectPdfBuffer(buildFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 42 });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      buildFn(doc);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function generateInvoicePdfBuffer(order, items, storeSettings) {
  return collectPdfBuffer(doc => renderSingleInvoicePage(doc, order, items, storeSettings, true));
}

function generateBulkInvoicesPdfBuffer(ordersWithItems, storeSettings) {
  return collectPdfBuffer(doc => {
    ordersWithItems.forEach((entry, i) => {
      renderSingleInvoicePage(doc, entry.order, entry.items, storeSettings, i === 0);
    });
  });
}

function generatePackingSlipPdfBuffer(order, items, storeSettings) {
  return collectPdfBuffer(doc => {
    const s = storeSettings || {};
    const left = 42;
    const right = doc.page.width - 42;
    const width = right - left;

    doc.rect(left, 36, width, 54).fill('#3b0021');
    doc.fillColor('#c8963e').font('Helvetica-Bold').fontSize(15)
      .text(s.store_name || 'Shree Devi Jewellers', left + 14, 46);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(12)
      .text('PACKING SLIP', right - 160, 50, { width: 146, align: 'right' });

    let y = 108;
    doc.fillColor('#222222').font('Helvetica-Bold').fontSize(10)
      .text(`Order Ref: ${order.order_number}   |   Invoice: ${order.invoice_number || 'Pending'}`, left, y);
    y += 16;
    doc.font('Helvetica').fontSize(9)
      .text(`Recipient: ${order.customer_name} (${order.customer_phone})`, left, y);
    y += 14;
    doc.text(`Ship To: ${order.shipping_address || order.delivery_address || 'Showroom Pickup'}`, left, y, { width });
    if (order.courier_name || order.tracking_id) {
      y += 20;
      doc.text(`Courier: ${order.courier_name || '-'}   |   AWB / Tracking: ${order.tracking_id || '-'}`, left, y);
    }

    y += 28;
    doc.rect(left, y, width, 22).fill('#f4ebdf');
    doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(8.5);
    doc.text('#', left + 8, y + 7);
    doc.text('SKU', left + 34, y + 7);
    doc.text('Item Description', left + 125, y + 7);
    doc.text('Purity / Wt', left + 355, y + 7);
    doc.text('Qty', left + 455, y + 7);
    doc.text('Chk', right - 32, y + 7);
    y += 26;

    doc.font('Helvetica').fontSize(9).fillColor('#222222');
    (items || []).forEach((it, idx) => {
      const wt = Number(it.weight_grams) > 0 ? `${Number(it.weight_grams).toFixed(2)} g` : '-';
      doc.text(String(idx + 1), left + 8, y);
      doc.text(it.sku || '-', left + 34, y, { width: 86 });
      doc.text(`${it.product_name}${it.variant_name ? ` (${it.variant_name})` : ''}`, left + 125, y, { width: 224 });
      doc.text(`${it.purity || '-'} / ${wt}`, left + 355, y);
      doc.text(String(it.quantity), left + 455, y);
      doc.rect(right - 30, y - 1, 12, 12).stroke();
      y += 22;
    });

    y += 18;
    doc.font('Helvetica').fontSize(8.5).fillColor('#555555')
      .text('Packed By: ______________________    Quality Checked By: ______________________', left, y);
  });
}

function generateReportPdfBuffer({ title, subtitle, summaryPairs = [], columns = [], rows = [] }, storeSettings) {
  return collectPdfBuffer(doc => {
    const s = storeSettings || {};
    const left = 40;
    const right = doc.page.width - 40;
    const width = right - left;

    doc.rect(left, 34, width, 48).fill('#3b0021');
    doc.fillColor('#c8963e').font('Helvetica-Bold').fontSize(14)
      .text(s.store_name || 'Shree Devi Jewellers', left + 14, 42);
    doc.fillColor('#ffffff').font('Helvetica').fontSize(9)
      .text(title || 'Business Report', left + 14, 60);
    doc.fontSize(8).text(new Date().toLocaleString('en-IN'), right - 140, 48, { width: 126, align: 'right' });

    let y = 96;
    if (subtitle) {
      doc.fillColor('#444444').font('Helvetica').fontSize(9).text(subtitle, left, y);
      y += 18;
    }

    if (summaryPairs.length) {
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#3b0021');
      summaryPairs.forEach(([k, v]) => {
        doc.text(`${k}: ${v}`, left, y);
        y += 14;
      });
      y += 8;
    }

    if (columns.length) {
      const colW = width / columns.length;
      doc.rect(left, y, width, 20).fill('#f4ebdf');
      doc.fillColor('#3b0021').font('Helvetica-Bold').fontSize(8);
      columns.forEach((col, ci) => {
        doc.text(String(col), left + ci * colW + 4, y + 6, { width: colW - 8 });
      });
      y += 22;

      doc.font('Helvetica').fontSize(8).fillColor('#222222');
      rows.forEach((r, ri) => {
        if (y > doc.page.height - 60) {
          doc.addPage();
          y = 44;
        }
        if (ri % 2 === 1) doc.rect(left, y - 2, width, 18).fill('#faf6f0');
        doc.fillColor('#222222');
        columns.forEach((_, ci) => {
          doc.text(String(r[ci] ?? ''), left + ci * colW + 4, y + 2, { width: colW - 8 });
        });
        y += 18;
      });
    }
  });
}

module.exports = {
  isTaxInvoiceEligible,
  generateInvoicePdfBuffer,
  generateBulkInvoicesPdfBuffer,
  generatePackingSlipPdfBuffer,
  generateReportPdfBuffer
};
