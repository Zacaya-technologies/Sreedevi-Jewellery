const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { db, transaction } = require('./database');

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';
}

function extractBuiltinAssets() {
  const indexPath = path.resolve(process.cwd(), 'index.html');
  if (!fs.existsSync(indexPath)) return [];

  const html = fs.readFileSync(indexPath, 'utf8');
  const aMatch = html.match(/const __A=(\{[\s\S]*?\}),__M=(\{[\s\S]*?\});/);
  if (!aMatch) return [];

  let assetsMap = {};
  let pathMap = {};
  try {
    assetsMap = JSON.parse(aMatch[1]);
    pathMap = JSON.parse(aMatch[2]);
  } catch (err) {
    console.warn('Could not parse embedded assets from index.html:', err.message);
    return [];
  }

  const publicDir = path.resolve(process.cwd(), 'public');
  const extracted = [];

  for (const [relPath, hashKey] of Object.entries(pathMap)) {
    const b64 = assetsMap[hashKey];
    if (!b64) continue;
    const safeRel = relPath.replace(/^\/+/, '');
    const dest = path.join(publicDir, safeRel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (!fs.existsSync(dest)) {
      fs.writeFileSync(dest, Buffer.from(b64, 'base64'));
    }
    const ext = path.extname(safeRel).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : ext === '.mp4' ? 'video/mp4' : 'image/jpeg';
    const stat = fs.statSync(dest);
    extracted.push({
      relPath: '/' + safeRel,
      rawRelPath: safeRel,
      filename: path.basename(safeRel),
      mime,
      size: stat.size
    });
  }
  return extracted;
}

function inferFolder(relPath) {
  if (relPath.includes('cat-')) return 'categories';
  if (relPath.includes('hero') || relPath.includes('coll-')) return 'banners';
  if (relPath.includes('about-') || relPath.includes('logo') || relPath.includes('coin-') || relPath.includes('poster')) return 'content';
  if (relPath.includes('gpsmch') || relPath.includes('/i') || relPath.includes('mugappu') || relPath.includes('product')) return 'products';
  return 'general';
}

function seedDatabase() {
  const extracted = extractBuiltinAssets();

  transaction(() => {
    // 1. Seed default super admin if none exists
    const adminCount = db.prepare('SELECT COUNT(*) AS c FROM admins').get().c;
    if (adminCount === 0) {
      const name = process.env.ADMIN_DEFAULT_NAME || 'Shree Devi Admin';
      const email = process.env.ADMIN_DEFAULT_EMAIL || 'admin@shreedevijewellers.com';
      const pass = process.env.ADMIN_DEFAULT_PASSWORD || 'shreedevijewellers@2026!';
      const hash = bcrypt.hashSync(pass, 12);
      db.prepare(`
        INSERT INTO admins (name, email, password_hash, role, is_active)
        VALUES (?, ?, ?, 'super_admin', 1)
      `).run(name, email, hash);
    }

    // 2. Seed built-in media records (idempotent)
    const insertMedia = db.prepare(`
      INSERT OR IGNORE INTO media_files (filename, original_name, url, mime_type, size_bytes, folder, alt_text, is_builtin)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1)
    `);
    for (const item of extracted) {
      if (item.mime.startsWith('image/')) {
        insertMedia.run(
          item.filename,
          item.filename,
          item.rawRelPath,
          item.mime,
          item.size,
          inferFolder(item.rawRelPath),
          item.filename.replace(/\.[^.]+$/, ''),
        );
      }
    }

    // 3. Seed Categories if empty
    const catCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
    if (catCount === 0) {
      const cats = [
        { name: '916 Gold Jewellery', desc: 'Timeless 916 gold jewellery', img: 'images/i5.jpg', order: 1 },
        { name: '92.5 Sterling Silver', desc: 'Elegant, affordable Zilara silver', img: 'images/cat-silver.jpg', order: 2 },
        { name: 'Mugappu Chain', desc: 'Traditional polished gold mugappu chains', img: 'images/cat-mugappu.jpg', order: 3 },
        { name: 'Customized Jewellery', desc: 'Bespoke & heirloom designs', img: 'images/cat-custom.jpg', order: 4 }
      ];
      const insCat = db.prepare(`
        INSERT INTO categories (name, slug, description, banner_image, display_order, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `);
      for (const c of cats) {
        insCat.run(c.name, slugify(c.name), c.desc, c.img, c.order);
      }
    }

    // 4. Seed Collections if empty
    const collCount = db.prepare('SELECT COUNT(*) AS c FROM collections').get().c;
    if (collCount === 0) {
      const colls = ['Earrings', 'Bangle & Bracelets', 'Rings', 'Necklace'];
      const insColl = db.prepare(`INSERT INTO collections (name, display_order, is_active) VALUES (?, ?, 1)`);
      colls.forEach((name, idx) => insColl.run(name, idx + 1));
    }

    // 5. Seed Products if empty (matching existing index.html product catalog)
    const prodCount = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
    if (prodCount === 0) {
      const catRows = db.prepare('SELECT id, name FROM categories').all();
      const catByName = Object.fromEntries(catRows.map(r => [r.name, r.id]));

      const initialProducts = [
        { legacy_id: 'p0', name: 'Product 1', cat: '916 Gold Jewellery', coll: 'Earrings', price: 0, mrp: 0, wt: 12.5, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-001', stock: 12, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p1', name: 'Product 2', cat: '916 Gold Jewellery', coll: 'Bangle & Bracelets', price: 0, mrp: 0, wt: 10.2, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-002', stock: 8, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p2', name: 'Product 3', cat: '916 Gold Jewellery', coll: 'Rings', price: 0, mrp: 0, wt: 13.8, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-003', stock: 10, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p3', name: 'Product 4', cat: '916 Gold Jewellery', coll: 'Necklace', price: 0, mrp: 0, wt: 15.6, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-004', stock: 6, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p4', name: 'Product 5', cat: '916 Gold Jewellery', coll: 'Earrings', price: 0, mrp: 0, wt: 11.4, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-005', stock: 15, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p5', name: 'Product 6', cat: '916 Gold Jewellery', coll: 'Bangle & Bracelets', price: 0, mrp: 0, wt: 9.6, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-006', stock: 9, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p6', name: 'Product 7', cat: '916 Gold Jewellery', coll: 'Rings', price: 0, mrp: 0, wt: 8.8, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-007', stock: 11, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p7', name: 'Product 8', cat: '916 Gold Jewellery', coll: 'Necklace', price: 0, mrp: 0, wt: 10.9, purity: '916 (22K) BIS Hallmarked', sku: 'SDJ-GLD-008', stock: 7, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p8', name: 'Product 9', cat: '92.5 Sterling Silver', coll: 'Earrings', price: 0, mrp: 0, wt: 4.2, purity: '92.5 Sterling Silver', sku: 'SDJ-SLV-009', stock: 20, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p9', name: 'Product 10', cat: '92.5 Sterling Silver', coll: 'Bangle & Bracelets', price: 0, mrp: 0, wt: 5.8, purity: '92.5 Sterling Silver', sku: 'SDJ-SLV-010', stock: 14, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p10', name: 'Product 11', cat: '92.5 Sterling Silver', coll: 'Rings', price: 0, mrp: 0, wt: 3.6, purity: '92.5 Sterling Silver', sku: 'SDJ-SLV-011', stock: 18, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p11', name: 'Product 12', cat: '92.5 Sterling Silver', coll: 'Necklace', price: 0, mrp: 0, wt: 7.4, purity: '92.5 Sterling Silver', sku: 'SDJ-SLV-012', stock: 10, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        {
          legacy_id: 'p12',
          name: "2 Ball's Center Flower Mugappu Chain",
          cat: 'Mugappu Chain',
          coll: 'Mugappu Chain',
          price: 15650,
          mrp: 17500,
          wt: 31.3,
          purity: 'Polished Gold',
          sku: 'GPSMCH004',
          stock: 5,
          feat: 1,
          imgs: ['images/gpsmch004-4.jpg', 'images/gpsmch004-2.jpg', 'images/gpsmch004-3.jpg', 'images/gpsmch004-5.jpg'],
          desc: ''
        },
        { legacy_id: 'p13', name: 'Product 13', cat: 'Mugappu Chain', coll: 'Mugappu Chain', price: 0, mrp: 0, wt: null, purity: 'Polished Gold', sku: 'SDJ-MUG-013', stock: 4, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p14', name: 'Product 14', cat: 'Mugappu Chain', coll: 'Mugappu Chain', price: 0, mrp: 0, wt: null, purity: 'Polished Gold', sku: 'SDJ-MUG-014', stock: 6, feat: 1, imgs: ['images/product-pending.jpg'], desc: '' },
        { legacy_id: 'p15', name: 'Product 15', cat: 'Mugappu Chain', coll: 'Mugappu Chain', price: 0, mrp: 0, wt: null, purity: 'Polished Gold', sku: 'SDJ-MUG-015', stock: 3, feat: 0, imgs: ['images/product-pending.jpg'], desc: '' }
      ];

      const insProd = db.prepare(`
        INSERT INTO products (
          legacy_id, sku, name, description, category_id, collection_name,
          price, mrp, weight_grams, purity, stock_qty, is_featured, is_published, featured_image
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      const insImg = db.prepare(`
        INSERT INTO product_images (product_id, image_url, is_featured, sort_order)
        VALUES (?, ?, ?, ?)
      `);

      for (const p of initialProducts) {
        const catId = catByName[p.cat] || catRows[0].id;
        const info = insProd.run(
          p.legacy_id, p.sku, p.name, p.desc, catId, p.coll,
          p.price, p.mrp, p.wt, p.purity, p.stock, p.feat, p.imgs[0] || ''
        );
        const pid = Number(info.lastInsertRowid);
        p.imgs.forEach((url, idx) => {
          insImg.run(pid, url, idx === 0 ? 1 : 0, idx);
          // 9. Seed default Showroom location if empty
    const showroomCount = db.prepare('SELECT COUNT(*) AS c FROM showrooms').get().c;
    if (showroomCount === 0) {
      db.prepare(`
        INSERT INTO showrooms (name, address, phone, email, hours, maps_url, embed_url, directions_url, is_primary, is_active, display_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1)
      `).run(
        'Shree Devi Jewellers — Gandhipuram Main Showroom',
        '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012.',
        '+91 98431 44252',
        'shreedevijewellers@gmail.com',
        'Mon – Sun: 10:00 AM – 8:30 PM',
        'https://maps.google.com/?q=1076+Cross+Cut+Road+Gandhipuram+Coimbatore+641012',
        'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3916.285611673296!2d76.96559097424228!3d11.017184554708367!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba858545bbe5f1b%3A0x96c51a4af424cc9!2s1076%2C%20Cross%20Cut%20Rd%2C%20Gandhipuram%2C%20Coimbatore%2C%20Tamil%20Nadu%20641012!5e0!3m2!1sen!2sin!4v1795063845720!5m2!1sen!2sin',
        'https://www.google.com/maps/dir/?api=1&destination=11.017184554708367,76.96559097424228'
      );
    }

    // 10. Seed default 3 Rate Categories into rate_categories if empty, and backfill explicit Gold vs Silver images
    const rcCount = db.prepare('SELECT COUNT(*) AS c FROM rate_categories').get().c;
    if (rcCount === 0) {
      const latestR = db.prepare('SELECT * FROM metal_rates ORDER BY id DESC LIMIT 1').get();
      const insRc = db.prepare(`
        INSERT INTO rate_categories (category_name, price_type, price_per_gram, status, display_order, image_url, source, updated_by, updated_at)
        VALUES (?, ?, ?, 'Active', ?, ?, ?, ?, COALESCE(?, datetime('now')))
      `);
      const src = latestR?.source === 'api' ? 'api' : 'manual';
      const by = latestR?.updated_by || 'System';
      const at = latestR?.updated_at || null;
      insRc.run('GOLD 22 KT / 1g', 'Gold', Number(latestR?.gold_22k) || 11770, 1, '/images/coin-gold.png', src, by, at);
      insRc.run('GOLD 18 KT / 1g', 'Gold', Number(latestR?.gold_18k) || 9630, 2, '/images/coin-gold.png', src, by, at);
      insRc.run('SILVER / 1g', 'Silver', Number(latestR?.silver_1g) || 105, 3, '/images/coin-silver.png', src, by, at);
    } else {
      db.prepare(`
        UPDATE rate_categories
        SET image_url = '/images/coin-silver.png'
        WHERE (price_type = 'Silver' OR UPPER(category_name) LIKE '%SILVER%')
          AND (image_url = '' OR image_url LIKE '%coin-gold%')
      `).run();
      db.prepare(`
        UPDATE rate_categories
        SET image_url = '/images/coin-gold.png'
        WHERE price_type = 'Gold' AND UPPER(category_name) NOT LIKE '%SILVER%'
          AND (image_url = '' OR image_url LIKE '%coin-silver%')
      `).run();
    }

    // Ensure Silver category products never show gold-background product-pending.jpg as placeholder
    db.prepare(`
      UPDATE products
      SET featured_image = 'images/silver-pending.svg'
      WHERE category_id IN (SELECT id FROM categories WHERE LOWER(name) LIKE '%silver%')
        AND (featured_image = '' OR featured_image = 'images/product-pending.jpg')
    `).run();
    db.prepare(`
      UPDATE product_images
      SET image_url = 'images/silver-pending.svg'
      WHERE product_id IN (
        SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id
        WHERE LOWER(c.name) LIKE '%silver%'
      ) AND image_url = 'images/product-pending.jpg'
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO media_files (filename, original_name, url, mime_type, size_bytes, folder, alt_text, is_builtin)
      VALUES ('silver-pending.svg', 'silver-pending.svg', 'images/silver-pending.svg', 'image/svg+xml', 1100, 'content', 'Silver image placeholder', 1)
    `).run();
  });
      }
    }

    // 6. Seed Gold & Silver Rates if empty
    const rateCount = db.prepare('SELECT COUNT(*) AS c FROM metal_rates').get().c;
    if (rateCount === 0) {
      db.prepare(`
        INSERT INTO metal_rates (
          gold_24k, gold_22k, gold_18k, gold_14k, gold_9k,
          silver_1g, gold_coin_1g, silver_coin_1g,
          gold_uplift_pct, silver_uplift_pct, source, notes, updated_by
        ) VALUES (12840, 11770, 9630, 7490, 4815, 105, 12950, 115, 15.3, 18.6, 'manual', 'Initial Coimbatore counter reference rate', 'System')
      `).run();
    }

    // 7. Seed Website Content
    const upsertContent = db.prepare(`
      INSERT OR IGNORE INTO website_content (key, value_json) VALUES (?, ?)
    `);
    const defaults = {
      strip_text: 'Authorized Dealer of Zilara Silver | BIS Hallmarked Jewellery | Since 2003',
      hero_banners: [
        {
          t: 'Shree Devi Jewellers',
          h: 'The Shree Devi Jewellery Experience',
          s: 'Gold, Silver & Mugappu Chain.',
          i: 'images/hero-experience.jpg',
          m: 'images/hero-mobile.jpg',
          b: 'Explore Collection',
          l: '#/shop/'
        },
        {
          t: '916 Gold Jewellery',
          h: 'Traditional Heritage, Modern Grace',
          s: 'Crafted with unmatched expertise for every milestone.',
          i: 'images/hero2.jpg',
          m: 'images/hero-mobile2.jpg',
          b: 'Shop Gold',
          l: '#/shop/' + encodeURIComponent('916 Gold Jewellery')
        },
        {
          t: 'Mugappu Chain',
          h: 'Traditional Mugappu, Timeless Grace',
          s: 'Celebrate timeless tradition with our elegant Mugappu Chains, crafted to add a touch of heritage, beauty, and grace to every special occasion.',
          i: 'images/hero-mugappu.jpg',
          m: 'images/hero-mobile3.jpg',
          b: 'Shop Mugappu',
          l: '#/shop/' + encodeURIComponent('Mugappu Chain')
        },
        {
          t: 'Our Specialty',
          h: 'Customized Jewellery',
          s: 'Bring your dream designs to life with our bespoke services.',
          i: 'images/hero4.jpg',
          m: 'images/hero-mobile4.jpg',
          b: 'Enquire Now',
          l: '#/shop/' + encodeURIComponent('Customized Jewellery')
        }
      ],
      promo_banners: [
        {
          badge: '916',
          title: '916 Gold Jewellery',
          description: 'Discover the timeless allure of gold with our exquisite collection. From traditional designs that reflect cultural heritage to modern creations that add a touch of sophistication, our gold jewellery is crafted with unmatched expertise.',
          image: 'images/coll-gold.jpg',
          button_text: 'Explore Gold',
          link: '#/shop/' + encodeURIComponent('916 Gold Jewellery')
        },
        {
          badge: '92.5',
          title: '92.5 Sterling Silver',
          description: 'Our silver collection showcases the perfect blend of elegance and affordability. Featuring intricate designs, from minimalist chic to ornate craftsmanship, our silver jewellery is ideal for daily wear or as thoughtful gifts.',
          image: 'images/coll-silver.jpg',
          button_text: 'Explore Silver',
          link: '#/shop/' + encodeURIComponent('92.5 Sterling Silver')
        },
        {
          badge: '✦',
          title: 'Mugappu Chain',
          description: 'Discover the grace of traditional mugappu chains. Polished gold links with filigree beads and a graceful centre motif, crafted for weddings, festivals and everyday elegance.',
          image: 'images/coll-mugappu.jpg',
          button_text: 'Explore Mugappu',
          link: '#/shop/' + encodeURIComponent('Mugappu Chain')
        }
      ],
      about_content: {
        story: "Since 2003, Shree Devi Jewellers has been your trusted destination for exquisite craftsmanship and timeless beauty. Specializing in gold, silver, and mugappu chain jewellery, we bring you creations that celebrate life’s most precious moments.\n\nOur dedication to quality and innovation reflects in every piece, blending traditional artistry with modern elegance to suit your unique style. Whether you’re looking for a statement necklace, elegant rings, or custom designs, we promise an unmatched shopping experience.",
        mission: "To craft timeless treasures that celebrate life’s precious moments, creating jewellery that resonates with love, tradition, and personal milestones.",
        vision: "To be a trusted leader in fine jewellery, where tradition meets innovation, creating enduring elegance for generations to cherish.",
        zilara_note: "We are a proud Authorized Dealer of Zilara by Jewel One. Known for its impeccable quality and stunning designs, Zilara offers a diverse silver collection that perfectly blends tradition with contemporary elegance."
      },
      contact_details: {
        phone_raw: '9843144252',
        phone_display: '+91 98431 44252',
        email: 'shreedevijewellers@gmail.com',
        address: '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012.',
        whatsapp: '919843144252'
      },
      social_links: {
        instagram: '',
        facebook: '',
        youtube: '',
        whatsapp: 'https://wa.me/919843144252'
      },
      footer_content: {
        tagline: 'Where every piece is a masterpiece. Gold, Silver & Mugappu Chain jewellery since 2003.',
        copyright: '© 2026 Shree Devi Jewellers. All rights reserved.'
      },
      videos: [
        { t: 'Gold Stories', src: 'videos/video1.mp4' },
        { t: 'Festive Edit', src: 'videos/video1.mp4' },
        { t: 'Bridal Moments', src: 'videos/video1.mp4' },
        { t: 'Daily Elegance', src: 'videos/video1.mp4' }
      ],
      rate_api_config: {
        api_enabled: true,
        auto_sync: true,
        provider: 'gold-api + fawazahmed0-currency-api',
        gold_uplift_pct: 15.3,
        silver_uplift_pct: 18.6,
        last_api_error: ''
      },
      whatsapp_numbers: [
        {
          id: 'wa1',
          label: 'Main Showroom',
          number: '919843144252',
          default_message: 'Hello Shree Devi Jewellers, I would like to know more about your jewellery.',
          is_primary: true,
          is_active: true
        }
      ],
      contact_numbers: [
        {
          id: 'ph1',
          label: 'Showroom Desk',
          display: '+91 98431 44252',
          dial: '+919843144252',
          is_primary: true,
          is_active: true
        }
      ],
      contact_emails: [
        {
          id: 'em1',
          label: 'Customer Care',
          email: 'shreedevijewellers@gmail.com',
          is_primary: true,
          is_active: true
        }
      ],
      header_config: {
        logo: 'images/logo.png',
        bg_color: '#fcf6ec',
        nav_bg: '#580c31',
        nav_text: '#ffffff',
        accent_color: '#c8963e',
        show_rate_bar: true,
        show_search: true,
        show_phone: true,
        show_wishlist: true,
        show_account: true,
        show_bag: true
      },
      footer_config: {
        logo: 'images/logo-gold.png',
        bg_color: '#3b0021',
        text_color: '#d9c3bb',
        accent_color: '#e2b566',
        show_social: true,
        show_contact: true,
        custom_sections: []
      },
      appearance_settings: {
        favicon: 'images/favicon.png',
        homepage_gallery: ['images/about-since2003.jpg', 'images/about-statement.jpg', 'images/i25.jpg'],
        sections: {
          hero: true,
          trust: true,
          categories: true,
          bestsellers: true,
          about_dark: true,
          story_split: true,
          showcase: true,
          videos: true,
          cta: true
        }
      },
      seo_settings: {
        home: {
          title: 'Shree Devi Jewellers | Gold, Silver & Mugappu Chain',
          description: 'Trusted destination since 2003 for 916 BIS Hallmarked Gold, 92.5 Zilara Sterling Silver, Mugappu Chains & Customized Jewellery in Coimbatore.',
          keywords: 'Shree Devi Jewellers, 916 Gold, Mugappu Chain, Zilara Silver, Coimbatore Jewellery',
          slug: '#/'
        },
        shop: {
          title: 'Shop Jewellery | Shree Devi Jewellers',
          description: 'Explore 916 Gold, 92.5 Sterling Silver, Mugappu Chains and Customized Jewellery.',
          keywords: 'gold earrings, bangles, rings, necklace, mugappu chain',
          slug: '#/shop/'
        },
        about: {
          title: 'About Us | Shree Devi Jewellers',
          description: 'Serving timeless gold, silver, and mugappu chain jewellery since 2003 in Gandhipuram, Coimbatore.',
          keywords: 'Shree Devi Jewellers Coimbatore, Zilara authorized dealer',
          slug: '#/about'
        },
        contact: {
          title: 'Contact Us | Shree Devi Jewellers',
          description: 'Visit Shree Devi Jewellers at 1076 Cross Cut Road, Gandhipuram, Coimbatore or enquire on WhatsApp.',
          keywords: 'Shree Devi Jewellers phone, address, Coimbatore',
          slug: '#/contact'
        }
      },
      product_price_settings: {
        disable_auto_rate_pricing: false
      },
      store_settings: {
        business_name: 'Shree Devi Jewellers',
        legal_name: '',
        address: '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012.',
        phone: '+91 98431 44252',
        email: 'shreedevijewellers@gmail.com',
        gstin: '',
        state_code: '33',
        state_name: 'Tamil Nadu',
        default_gst_pct: 3,
        tax_inclusive: false,
        shipping_charge: 0,
        free_shipping_threshold: 25000,
        invoice_prefix: 'SDJ-INV-',
        next_invoice_seq: 1001,
        logo_url: 'images/logo.png'
      },
      email_settings: {
        from_name: 'Shree Devi Jewellers',
        from_email: '',
        recipient_email: 'shreedevijewellers@gmail.com',
        reply_to_email: 'shreedevijewellers@gmail.com',
        notify_on_contact: true,
        notify_on_order: true,
        notify_on_status: true
      }
    };

    for (const [k, v] of Object.entries(defaults)) {
      upsertContent.run(k, JSON.stringify(v));
    }

    // 8. Seed Navigation Menus & Existing Dropdowns/Submenus idempotently
    const insMenu = db.prepare(`
      INSERT INTO nav_menus (parent_id, label, url, menu_type, group_title, icon, display_order, is_visible, open_in_new_tab)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)
    `);
    const menuCount = db.prepare('SELECT COUNT(*) AS c FROM nav_menus').get().c;
    if (menuCount === 0) {
      const topMenus = [
        { label: 'Home', url: '#/', type: 'link' },
        { label: 'About Us', url: '#/about', type: 'link' },
        { label: 'All Jewellery', url: '#/shop/', type: 'mega_all' },
        { label: 'Gold', url: '#/shop/' + encodeURIComponent('916 Gold Jewellery'), type: 'mega_gold' },
        { label: 'Silver', url: '#/shop/' + encodeURIComponent('92.5 Sterling Silver'), type: 'mega_silver' },
        { label: 'Mugappu Chain', url: '#/shop/' + encodeURIComponent('Mugappu Chain'), type: 'link' },
        { label: 'Customized Jewellery', url: '#/shop/' + encodeURIComponent('Customized Jewellery'), type: 'link' },
        { label: 'Gift Store', url: '#/shop/', type: 'mega_gift' },
        { label: 'Contact Us', url: '#/contact', type: 'link' }
      ];
      topMenus.forEach((m, idx) => {
        insMenu.run(null, m.label, m.url, m.type, '', '', idx + 1);
      });
    }

    // Seed existing mega dropdown groups (Level 2) and submenus (Level 3) if a mega parent has no children yet
    const allProdsForMenu = db.prepare(`
      SELECT p.name, p.collection_name, p.description, c.name AS category_name
      FROM products p JOIN categories c ON c.id = p.category_id
    `).all();
    const hasKw = kw => allProdsForMenu.some(p =>
      [p.name, p.collection_name, p.category_name, p.description].join(' ').toLowerCase().includes(kw)
    );
    const tlUrl = (cat, kw) => (hasKw(kw) ? '#/shop/q:' + encodeURIComponent(kw) : (cat ? '#/shop/' + encodeURIComponent(cat) : '#/shop/'));

    const gCat = '916 Gold Jewellery';
    const svCat = '92.5 Sterling Silver';
    const cuCat = 'Customized Jewellery';

    const megaTreeByType = {
      mega_all: [
        {
          label: 'All Jewellery', url: '#/shop/', items: [
            ['Earrings', 'drops', tlUrl('', 'earring')],
            ['Pendant', 'pendant', tlUrl('', 'pendant')],
            ['Rings', 'ring', tlUrl('', 'ring')],
            ['Bangles & Bracelets', 'bangles', tlUrl('', 'bangle')],
            ['Mangalsutra', 'mangalsutra', tlUrl('', 'mangalsutra')],
            ['Chain', 'chain', tlUrl('', 'chain')],
            ['Necklace', 'necklace', tlUrl('', 'necklace')],
            ['Nosepin', 'nosepin', tlUrl('', 'nosepin')],
            ['Anklets', 'anklet', tlUrl('', 'anklet')],
            ['Toe Rings', 'toering', tlUrl('', 'toe ring')]
          ]
        },
        {
          label: 'Gender', url: '#/shop/', items: [
            ['Female', 'female', tlUrl('', 'female')],
            ['Male', 'male', tlUrl('', 'male')],
            ['Kids & Teens', 'kids', tlUrl('', 'kid')]
          ]
        }
      ],
      mega_gold: [
        {
          label: 'Earrings', url: '#/shop/' + encodeURIComponent(gCat), items: [
            ['Studs', 'studs', tlUrl(gCat, 'stud')],
            ['Hangings', 'hangings', tlUrl(gCat, 'hanging')],
            ['Drops', 'drops', tlUrl(gCat, 'drop')],
            ['Jhumkas', 'jhumkas', tlUrl(gCat, 'jhumka')],
            ['Hoops & Bali', 'hoops', tlUrl(gCat, 'hoop')]
          ]
        },
        {
          label: 'Bangle & Bracelets', url: '#/shop/' + encodeURIComponent(gCat), items: [
            ['Bangles', 'bangles', tlUrl(gCat, 'bangle')],
            ['Cuff Bracelets', 'cuff', tlUrl(gCat, 'cuff')],
            ['Chain Bracelets', 'chainbr', tlUrl(gCat, 'chain bracelet')],
            ['Bangle Bracelets', 'banglebr', tlUrl(gCat, 'bangle bracelet')]
          ]
        },
        {
          label: 'Gender', url: '#/shop/' + encodeURIComponent(gCat), items: [
            ['Female', 'female', tlUrl(gCat, 'female')],
            ['Male', 'male', tlUrl(gCat, 'male')],
            ['Kids & Teens', 'kids', tlUrl(gCat, 'kid')]
          ]
        },
        {
          label: 'Rings', url: '#/shop/' + encodeURIComponent(gCat), items: [
            ['Engagement Rings', 'engage', tlUrl(gCat, 'engagement')],
            ['Casual Rings', 'casualring', tlUrl(gCat, 'casual ring')]
          ]
        },
        {
          label: 'Necklace', url: '#/shop/' + encodeURIComponent(gCat), items: [
            ['Short Necklace', 'shortneck', tlUrl(gCat, 'short necklace')],
            ['Long Necklace', 'longneck', tlUrl(gCat, 'long necklace')]
          ]
        }
      ],
      mega_silver: [
        {
          label: 'Earrings', url: '#/shop/' + encodeURIComponent(svCat), items: [
            ['Studs', 'studs', tlUrl(svCat, 'stud')],
            ['Hangings', 'hangings', tlUrl(svCat, 'hanging')],
            ['Drops', 'drops', tlUrl(svCat, 'drop')],
            ['Jhumkas', 'jhumkas', tlUrl(svCat, 'jhumka')],
            ['Hoops & Bali', 'hoops', tlUrl(svCat, 'hoop')]
          ]
        },
        {
          label: 'Bangle & Bracelets', url: '#/shop/' + encodeURIComponent(svCat), items: [
            ['Bangles', 'bangles', tlUrl(svCat, 'bangle')],
            ['Chain Bracelets', 'chainbr', tlUrl(svCat, 'chain bracelet')],
            ['Cuff Bracelets', 'cuff', tlUrl(svCat, 'cuff')],
            ['Adjustable Bracelets', 'adjbr', tlUrl(svCat, 'adjustable bracelet')]
          ]
        },
        {
          label: 'Gender', url: '#/shop/' + encodeURIComponent(svCat), items: [
            ['Female', 'female', tlUrl(svCat, 'female')],
            ['Male', 'male', tlUrl(svCat, 'male')],
            ['Kids & Teens', 'kids', tlUrl(svCat, 'kid')]
          ]
        },
        {
          label: 'Rings', url: '#/shop/' + encodeURIComponent(svCat), items: [
            ['Adjustable Rings', 'adjring', tlUrl(svCat, 'adjustable ring')],
            ['Casual Rings', 'casualring', tlUrl(svCat, 'casual ring')]
          ]
        },
        {
          label: 'Necklace', url: '#/shop/' + encodeURIComponent(svCat), items: [
            ['Choker', 'choker', tlUrl(svCat, 'choker')],
            ['Short Necklace', 'shortneck', tlUrl(svCat, 'short necklace')]
          ]
        }
      ],
      mega_gift: [
        {
          label: 'Gifts For All', url: '#/shop/', items: [
            ['Gold Coins', 'gem', tlUrl(gCat, 'gold coin')],
            ['Silver Coins', 'ring', tlUrl(svCat, 'silver coin')],
            ['Silver Articles', 'articles', tlUrl(svCat, 'article')],
            ['Gift Voucher', 'voucher', '#/contact']
          ]
        },
        {
          label: 'Shop by Occasion', url: '#/shop/', items: [
            ['Anniversary', 'heart', tlUrl(gCat, 'anniversary')],
            ['Birthday', 'cake', tlUrl(gCat, 'birthday')],
            ['Wedding', 'wedding', tlUrl(gCat, 'wedding')],
            ['Auspicious', 'lamp', tlUrl(gCat, 'auspicious')],
            ['Personalized', 'pen', '#/shop/' + encodeURIComponent(cuCat)]
          ]
        },
        {
          label: 'Shop By Price', url: '#/shop/', items: [
            ['<10K', 'pricetag', '#/shop/p:0-10000'],
            ['10-20K', 'pricetag', '#/shop/p:10000-20000'],
            ['20-30K', 'pricetag', '#/shop/p:20000-30000'],
            ['30-50K', 'pricetag', '#/shop/p:30000-50000'],
            ['50K-1L', 'pricetag', '#/shop/p:50000-100000'],
            ['1L & Above', 'pricetag', '#/shop/p:100000-0']
          ]
        },
        {
          label: 'Shop By Recipient', url: '#/shop/', items: [
            ['His', 'male', tlUrl(gCat, 'male')],
            ['Her', 'female', tlUrl(gCat, 'female')],
            ['Unisex', 'unisex', tlUrl(gCat, 'unisex')]
          ]
        }
      ]
    };

    const existingRoots = db.prepare('SELECT id, menu_type FROM nav_menus WHERE parent_id IS NULL').all();
    for (const root of existingRoots) {
      const groups = megaTreeByType[root.menu_type];
      if (!groups) continue;
      const childCount = db.prepare('SELECT COUNT(*) AS c FROM nav_menus WHERE parent_id = ?').get(root.id).c;
      if (childCount > 0) continue;
      groups.forEach((grp, gIdx) => {
        const gInfo = insMenu.run(root.id, grp.label, grp.url, 'dropdown', '', '', gIdx + 1);
        const grpId = Number(gInfo.lastInsertRowid);
        grp.items.forEach(([lbl, ico, itemUrl], iIdx) => {
          insMenu.run(grpId, lbl, itemUrl, 'link', grp.label, ico, iIdx + 1);
        });
      });
    }

    // 9. Seed default Showroom location if empty
    const showroomCount = db.prepare('SELECT COUNT(*) AS c FROM showrooms').get().c;
    if (showroomCount === 0) {
      db.prepare(`
        INSERT INTO showrooms (name, address, phone, email, hours, maps_url, embed_url, directions_url, is_primary, is_active, display_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1)
      `).run(
        'Shree Devi Jewellers — Gandhipuram Main Showroom',
        '1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012.',
        '+91 98431 44252',
        'shreedevijewellers@gmail.com',
        'Mon – Sun: 10:00 AM – 8:30 PM',
        'https://maps.google.com/?q=1076+Cross+Cut+Road+Gandhipuram+Coimbatore+641012',
        'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3916.285611673296!2d76.96559097424228!3d11.017184554708367!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3ba858545bbe5f1b%3A0x96c51a4af424cc9!2s1076%2C%20Cross%20Cut%20Rd%2C%20Gandhipuram%2C%20Coimbatore%2C%20Tamil%20Nadu%20641012!5e0!3m2!1sen!2sin!4v1795063845720!5m2!1sen!2sin',
        'https://www.google.com/maps/dir/?api=1&destination=11.017184554708367,76.96559097424228'
      );
    }

    // 10. Seed default 3 Rate Categories into rate_categories if empty, and backfill explicit Gold vs Silver images
    const rcCount = db.prepare('SELECT COUNT(*) AS c FROM rate_categories').get().c;
    if (rcCount === 0) {
      const latestR = db.prepare('SELECT * FROM metal_rates ORDER BY id DESC LIMIT 1').get();
      const insRc = db.prepare(`
        INSERT INTO rate_categories (category_name, price_type, price_per_gram, status, display_order, image_url, source, updated_by, updated_at)
        VALUES (?, ?, ?, 'Active', ?, ?, ?, ?, COALESCE(?, datetime('now')))
      `);
      const src = latestR?.source === 'api' ? 'api' : 'manual';
      const by = latestR?.updated_by || 'System';
      const at = latestR?.updated_at || null;
      insRc.run('GOLD 22 KT / 1g', 'Gold', Number(latestR?.gold_22k) || 11770, 1, '/images/coin-gold.png', src, by, at);
      insRc.run('GOLD 18 KT / 1g', 'Gold', Number(latestR?.gold_18k) || 9630, 2, '/images/coin-gold.png', src, by, at);
      insRc.run('SILVER / 1g', 'Silver', Number(latestR?.silver_1g) || 105, 3, '/images/coin-silver.png', src, by, at);
    } else {
      db.prepare(`
        UPDATE rate_categories
        SET image_url = '/images/coin-silver.png'
        WHERE (price_type = 'Silver' OR UPPER(category_name) LIKE '%SILVER%')
          AND (image_url = '' OR image_url LIKE '%coin-gold%')
      `).run();
      db.prepare(`
        UPDATE rate_categories
        SET image_url = '/images/coin-gold.png'
        WHERE price_type = 'Gold' AND UPPER(category_name) NOT LIKE '%SILVER%'
          AND (image_url = '' OR image_url LIKE '%coin-silver%')
      `).run();
    }

    // Ensure Silver category products never show gold-background product-pending.jpg as placeholder
    db.prepare(`
      UPDATE products
      SET featured_image = 'images/silver-pending.svg'
      WHERE category_id IN (SELECT id FROM categories WHERE LOWER(name) LIKE '%silver%')
        AND (featured_image = '' OR featured_image = 'images/product-pending.jpg')
    `).run();
    db.prepare(`
      UPDATE product_images
      SET image_url = 'images/silver-pending.svg'
      WHERE product_id IN (
        SELECT p.id FROM products p JOIN categories c ON c.id = p.category_id
        WHERE LOWER(c.name) LIKE '%silver%'
      ) AND image_url = 'images/product-pending.jpg'
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO media_files (filename, original_name, url, mime_type, size_bytes, folder, alt_text, is_builtin)
      VALUES ('silver-pending.svg', 'silver-pending.svg', 'images/silver-pending.svg', 'image/svg+xml', 1100, 'content', 'Silver image placeholder', 1)
    `).run();
  });

  console.log('Seed completed successfully. Extracted assets:', extracted.length);
}

if (require.main === module) {
  require('dotenv').config();
  seedDatabase();
}

module.exports = { seedDatabase, extractBuiltinAssets };
