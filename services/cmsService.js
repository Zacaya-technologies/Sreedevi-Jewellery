'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, toMysqlDateTime } = require('../db/database');
const {
  getAllWebsiteContent,
  setWebsiteContent,
  logActivity,
  sanitizeCustomCss,
  getButtonLinks
} = require('./storefrontService');

const APP_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(APP_ROOT, 'public');
const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads');

const AVAILABLE_FONTS = [
  { name: 'Jost', label: 'Jost (Current Heading Default)', google: 'Jost:wght@300;400;500;600;700' },
  { name: 'Outfit', label: 'Outfit (Current Body Default)', google: 'Outfit:wght@300;400;500;600;700' },
  { name: 'Avenir', label: 'Avenir' },
  { name: 'Avenir Next', label: 'Avenir Next' },
  { name: 'Arial', label: 'Arial' },
  { name: 'Helvetica', label: 'Helvetica' },
  { name: 'Roboto', label: 'Roboto', google: 'Roboto:wght@300;400;500;700' },
  { name: 'Poppins', label: 'Poppins', google: 'Poppins:wght@300;400;500;600;700' },
  { name: 'Montserrat', label: 'Montserrat', google: 'Montserrat:wght@300;400;500;600;700' },
  { name: 'Lato', label: 'Lato', google: 'Lato:wght@300;400;700;900' },
  { name: 'Open Sans', label: 'Open Sans', google: 'Open+Sans:wght@400;500;600;700' },
  { name: 'Inter', label: 'Inter', google: 'Inter:wght@300;400;500;600;700' },
  { name: 'Nunito Sans', label: 'Nunito Sans', google: 'Nunito+Sans:wght@300;400;600;700' },
  { name: 'Playfair Display', label: 'Playfair Display', google: 'Playfair+Display:wght@400;500;600;700' },
  { name: 'Cormorant Garamond', label: 'Cormorant Garamond', google: 'Cormorant+Garamond:wght@400;500;600;700' },
  { name: 'EB Garamond', label: 'EB Garamond', google: 'EB+Garamond:wght@400;500;600;700' },
  { name: 'Georgia', label: 'Georgia' },
  { name: 'Times New Roman', label: 'Times New Roman' },
  { name: 'System Default', label: 'System Default' }
];

const ANIMATION_PRESETS = [
  { id: 'default', label: 'Preserve Original' },
  { id: 'fade-in', label: 'Fade In' },
  { id: 'fade-up', label: 'Fade Up' },
  { id: 'fade-down', label: 'Fade Down' },
  { id: 'slide-left', label: 'Slide Left' },
  { id: 'slide-right', label: 'Slide Right' },
  { id: 'zoom-in', label: 'Zoom In' },
  { id: 'zoom-out', label: 'Zoom Out' },
  { id: 'scale-hover', label: 'Scale Hover' },
  { id: 'image-zoom', label: 'Image Zoom' },
  { id: 'smooth-reveal', label: 'Smooth Reveal' },
  { id: 'none', label: 'No Animation' }
];

const CMS_SECTIONS_CATALOG = [
  { key: 'home_hero', page: 'Home Page', label: 'Hero Banner Slider', selector: '.hero' },
  { key: 'home_trust', page: 'Home Page', label: 'The Shree Devi Promise (Trust Bar)', selector: '.tr' },
  { key: 'home_categories', page: 'Home Page', label: 'Explore Our Collections (Categories)', selector: '[data-cms-sec="home_categories"]' },
  { key: 'home_curated', page: 'Home Page', label: 'Signature Collections (Curated)', selector: '[data-cms-sec="home_curated"]' },
  { key: 'home_bestsellers', page: 'Home Page', label: 'Most Loved Jewellery (Bestsellers)', selector: '[data-cms-sec="home_bestsellers"]' },
  { key: 'home_about_dark', page: 'Home Page', label: 'Celebrate Life’s Precious Moments (Dark Story)', selector: '.mc' },
  { key: 'home_story_split', page: 'Home Page', label: 'Since 2003 / Split Feature Showcase', selector: '[data-cms-sec="home_story_split"]' },
  { key: 'home_showcase', page: 'Home Page', label: 'What We Offer (Gold, Silver & Mugappu)', selector: '.fc' },
  { key: 'home_videos', page: 'Home Page', label: 'Moments in Gold (Video Gallery)', selector: '.vid' },
  { key: 'home_cta', page: 'Home Page', label: 'Discover the Joy (Bottom CTA Banner)', selector: '.cta' },
  { key: 'about_hero', page: 'About Us Page', label: 'About Hero Banner', selector: '.ab-hero' },
  { key: 'about_marquee', page: 'About Us Page', label: 'Marquee Strip', selector: '.ab-mq' },
  { key: 'about_stats', page: 'About Us Page', label: 'Milestone Stats Counter', selector: '.ab-stats' },
  { key: 'about_expertise', page: 'About Us Page', label: 'Our Expertise Interactive Showcase', selector: '[data-cms-sec="about_expertise"]' },
  { key: 'about_zilara', page: 'About Us Page', label: 'Zilara Authorized Dealer Section', selector: '.ab-zl' },
  { key: 'about_mv', page: 'About Us Page', label: 'Mission & Vision Section', selector: '.mv2' },
  { key: 'shop_grid', page: 'All Product Categories', label: 'Category & Shop Product Grid', selector: '[data-cms-sec="shop_grid"]' },
  { key: 'product_detail', page: 'Individual Product Pages', label: 'Product Detail & Related Section', selector: '[data-cms-sec="product_detail"]' },
  { key: 'collections_grid', page: 'Collections Pages', label: 'Curated Collections Directory & Detail', selector: '[data-cms-sec="collections_grid"]' },
  { key: 'contact_info', page: 'Contact Us Page', label: 'Contact Info & Enquiry Form', selector: '.ctp' },
  { key: 'contact_map', page: 'Contact Us Page', label: 'Showroom Google Map Container', selector: '.ctmap' },
  { key: 'header_bar', page: 'Header', label: 'Header & Navigation Bar', selector: 'header' },
  { key: 'footer_main', page: 'Footer – Images Only', label: 'Footer Container', selector: 'footer' }
];

const IMAGE_DISPLAY_LAYOUTS = [
  { id: 'default', label: 'Original Layout' },
  { id: 'grid', label: 'Grid Layout' },
  { id: 'horizontal_scroll', label: 'Horizontal Scrolling' },
  { id: 'vertical_scroll', label: 'Vertical Scrolling' },
  { id: 'carousel', label: 'Image Carousel / Slider' },
  { id: 'masonry', label: 'Masonry Layout' },
  { id: 'full_width', label: 'Full-width Image Display' }
];

const SECTION_STYLE_VARIANTS = [
  { id: 'default', label: 'Original Design' },
  { id: 'centered', label: 'Centered Editorial' },
  { id: 'left_aligned', label: 'Left-Aligned Clean' },
  { id: 'boxed', label: 'Framed Card Container' },
  { id: 'full_bleed', label: 'Full-Width Band' },
  { id: 'compact', label: 'Compact Spacing' },
  { id: 'reverse_split', label: 'Reversed Split Order' }
];

const CUSTOM_SECTION_TEMPLATES = [
  { id: 'hero_banner', label: 'Hero / Editorial Banner' },
  { id: 'split_media', label: 'Text + Image Split Section' },
  { id: 'image_gallery', label: 'Image Gallery / Showcase' },
  { id: 'feature_cards', label: 'Feature / Jewellery Cards Grid' },
  { id: 'cta_band', label: 'Promotional CTA Banner' },
  { id: 'rich_content', label: 'Rich Text & Story Block' }
];

const PAGE_GROUPS = [
  'Home Page',
  'About Us Page',
  'All Product Categories',
  'Individual Product Pages',
  'Collections Pages',
  'Contact Us Page',
  'Other Existing Website Pages',
  'Header',
  'Footer – Images Only'
];

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function deepMerge(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return target;
  const out = Array.isArray(target) ? target.slice() : Object.assign({}, target);
  for (const k of Object.keys(source)) {
    const sv = source[k];
    if (sv === undefined) continue;
    if (sv && typeof sv === 'object' && !Array.isArray(sv) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = deepMerge(out[k], sv);
    } else {
      out[k] = sv;
    }
  }
  return out;
}

function sanitizeRichHtml(input) {
  let html = String(input || '').slice(0, 60000);
  // Strip executable tags & event handlers while preserving safe formatting tags
  html = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .replace(/vbscript\s*:/gi, 'blocked:');
  return html.trim();
}

function resolveLocalFileFromUrl(imgUrl) {
  const clean = String(imgUrl || '').split('?')[0].split('#')[0].trim();
  if (!clean || /^https?:\/\//i.test(clean) || clean.startsWith('data:')) return null;
  const rel = clean.replace(/^\/+/, '');
  if (rel.startsWith('uploads/')) {
    const sub = rel.slice('uploads/'.length).replace(/\.\./g, '');
    const p = path.join(UPLOAD_ROOT, sub);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
  }
  const pubP = path.join(PUBLIC_DIR, rel.replace(/\.\./g, ''));
  if (fs.existsSync(pubP) && fs.statSync(pubP).isFile()) return pubP;
  const rootP = path.join(APP_ROOT, rel.replace(/\.\./g, ''));
  if (fs.existsSync(rootP) && fs.statSync(rootP).isFile()) return rootP;
  return null;
}

function readImageDimensionsAndMeta(imgUrl) {
  const filePath = resolveLocalFileFromUrl(imgUrl);
  if (!filePath) {
    return {
      exists: /^https?:\/\//i.test(String(imgUrl || '')) || String(imgUrl || '').startsWith('data:'),
      file_name: path.basename(String(imgUrl || '').split('?')[0]) || '',
      format: path.extname(String(imgUrl || '').split('?')[0]).replace('.', '').toUpperCase() || 'URL',
      size_bytes: null,
      width: null,
      height: null
    };
  }
  try {
    const stat = fs.statSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const buf = fs.readFileSync(filePath);
    let width = null;
    let height = null;

    if (ext === '.png' && buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
      width = buf.readUInt32BE(16);
      height = buf.readUInt32BE(20);
    } else if (ext === '.gif' && buf.length >= 10 && buf.toString('ascii', 0, 3) === 'GIF') {
      width = buf.readUInt16LE(6);
      height = buf.readUInt16LE(8);
    } else if ((ext === '.jpg' || ext === '.jpeg') && buf.length > 4) {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xFF) break;
        const marker = buf[i + 1];
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
          height = buf.readUInt16BE(i + 5);
          width = buf.readUInt16BE(i + 7);
          break;
        }
        if (len < 2) break;
        i += 2 + len;
      }
    } else if (ext === '.webp' && buf.length >= 30 && buf.toString('ascii', 0, 4) === 'RIFF') {
      const chunk = buf.toString('ascii', 12, 16);
      if (chunk === 'VP8 ' && buf.length >= 30) {
        width = buf.readUInt16LE(26) & 0x3FFF;
        height = buf.readUInt16LE(28) & 0x3FFF;
      } else if (chunk === 'VP8L' && buf.length >= 25) {
        const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
        width = 1 + (((b1 & 0x3F) << 8) | b0);
        height = 1 + (((b3 & 0xF) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6));
      } else if (chunk === 'VP8X' && buf.length >= 30) {
        width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
        height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      }
    } else if (ext === '.svg') {
      const txt = buf.toString('utf8', 0, Math.min(buf.length, 2048));
      const vb = txt.match(/viewBox=["'][\d.\s-]+[\s,]+([\d.]+)[\s,]+([\d.]+)["']/i);
      if (vb) { width = Math.round(Number(vb[1])); height = Math.round(Number(vb[2])); }
    }

    return {
      exists: true,
      file_name: path.basename(filePath),
      format: ext.replace('.', '').toUpperCase() || 'IMG',
      size_bytes: stat.size,
      width,
      height
    };
  } catch (_) {
    return { exists: false, file_name: path.basename(String(imgUrl || '')), format: '', size_bytes: null, width: null, height: null };
  }
}

async function buildBaselineContentFromExisting(existingWc = null) {
  const wc = existingWc || (await getAllWebsiteContent());
  const aboutContent = (wc.about_content && typeof wc.about_content === 'object') ? wc.about_content : {};
  const aboutText = String(aboutContent.story || wc.about_text || "Since 2003, Shree Devi Jewellers has been your trusted destination for exquisite craftsmanship and timeless beauty. Specializing in gold, silver, and mugappu chain jewellery, we bring you creations that celebrate life's most precious moments.\n\nOur dedication to quality and innovation reflects in every piece, blending traditional artistry with modern elegance to suit your unique style. Whether you're looking for a statement necklace, elegant rings, or custom designs, we promise an unmatched shopping experience.");
  const aboutParts = aboutText.split('\n\n');
  const fc = Object.assign({}, (wc.footer_content && typeof wc.footer_content === 'object') ? wc.footer_content : {}, (wc.footer_config && typeof wc.footer_config === 'object') ? wc.footer_config : {});
  const hc = (wc.header_config && typeof wc.header_config === 'object') ? wc.header_config : {};
  const seo = (wc.seo_settings && typeof wc.seo_settings === 'object') ? wc.seo_settings : {};

  return {
    strip_text: hc.strip_text || wc.strip_text || 'Authorized Dealer of Zilara Silver | BIS Hallmarked Jewellery | Since 2003',
    home_trust_eyebrow: 'The Shree Devi Promise',
    home_trust_1_title: 'BIS Hallmarked',
    home_trust_1_sub: '916 Gold Purity',
    home_trust_2_title: 'Since 2003',
    home_trust_2_sub: 'Trusted Craftsmanship',
    home_trust_3_title: 'Zilara Silver',
    home_trust_3_sub: 'Authorized Dealer',
    home_trust_4_title: 'Custom Designs',
    home_trust_4_sub: 'Bespoke Jewellery',
    home_categories_eyebrow: 'Shop by Category',
    home_categories_heading: 'Explore Our Collections',
    home_curated_eyebrow: 'Curated Jewellery',
    home_curated_heading: 'Signature Collections',
    home_bestsellers_eyebrow: 'Our Bestsellers',
    home_bestsellers_heading: 'Most Loved Jewellery',
    home_about_eyebrow: 'About Shree Devi Jewellers',
    home_about_heading: 'Celebrate Life’s Precious Moments',
    home_about_p1: aboutParts[0] || '',
    home_story_card_1_title: 'Since 2003',
    home_story_card_1_sub: 'Timeless craftsmanship',
    home_story_card_2_title: 'Statement Necklaces',
    home_story_card_2_sub: 'Handcrafted in gold',
    home_story_card_3_title: 'Custom Designs',
    home_story_card_3_sub: 'Made for your story',
    home_story_eyebrow: 'Since 2003',
    home_story_heading: 'Fresh Styles, Same Timeless Beauty',
    home_story_sub_eyebrow: 'Unmatched Experience',
    home_story_sub_heading: 'Where Every Piece Is a Masterpiece',
    home_story_p2: aboutParts[1] || '',
    home_gold_tile_label: '916 Gold',
    home_silver_tile_label: '92.5 Silver',
    home_showcase_eyebrow: 'What We Offer',
    home_showcase_heading: 'Gold, Silver & Mugappu Chain',
    home_videos_eyebrow: 'Watch & Wonder',
    home_videos_heading: 'Moments in Gold',
    home_cta_quote: 'Discover the joy of owning jewellery that tells your story at <span class="nw">Shree Devi Jewellers</span> – <em>Where every piece is a masterpiece.</em>',
    about_eyebrow: 'About Shree Devi Jewellers',
    about_heading: 'Where Every Piece Is a <em>Masterpiece</em>',
    about_lead: (aboutParts[0] || '').split('.')[0] ? (aboutParts[0] || '').split('.')[0] + '.' : '',
    about_mission: aboutContent.mission || 'To craft timeless treasures that celebrate life’s precious moments, creating jewellery that resonates with love, tradition, and personal milestones.',
    about_vision: aboutContent.vision || 'To be a trusted leader in fine jewellery, where tradition meets innovation, creating enduring elegance for generations to cherish.',
    about_zilara: aboutContent.zilara_note || 'We are a proud Authorized Dealer of Zilara by Jewel One. Known for its impeccable quality and stunning designs, Zilara offers a diverse silver collection that perfectly blends tradition with contemporary elegance.',
    contact_eyebrow: 'Get in Touch',
    contact_heading: 'Contact Us',
    contact_store_heading: 'Visit Shree Devi Jewellers',
    contact_form_heading: 'Send an Enquiry',
    footer_tagline: fc.tagline || 'Where every piece is a masterpiece. Gold, Silver & Mugappu Chain jewellery since 2003.',
    footer_copyright: fc.copyright || '© 2026 Shree Devi Jewellers. All rights reserved.',
    seo_home_title: seo.home?.title || 'Shree Devi Jewellers | Gold, Silver & Mugappu Chain',
    seo_home_desc: seo.home?.description || '',
    seo_shop_title: seo.shop?.title || 'Shop Jewellery | Shree Devi Jewellers',
    seo_shop_desc: seo.shop?.description || '',
    seo_about_title: seo.about?.title || 'About Us | Shree Devi Jewellers',
    seo_about_desc: seo.about?.description || '',
    seo_contact_title: seo.contact?.title || 'Contact Us | Shree Devi Jewellers',
    seo_contact_desc: seo.contact?.description || ''
  };
}

async function getDefaultCmsConfig(existingWc = null) {
  const wc = existingWc || (await getAllWebsiteContent());
  const hc = (wc.header_config && typeof wc.header_config === 'object') ? wc.header_config : {};
  const fc = Object.assign({}, (wc.footer_content && typeof wc.footer_content === 'object') ? wc.footer_content : {}, (wc.footer_config && typeof wc.footer_config === 'object') ? wc.footer_config : {});
  const appCfg = (wc.appearance_settings && typeof wc.appearance_settings === 'object') ? wc.appearance_settings : {};
  const ccSettings = (wc.custom_css_settings && typeof wc.custom_css_settings === 'object') ? wc.custom_css_settings : {};

  const sectionsMap = {};
  for (const sec of CMS_SECTIONS_CATALOG) {
    let visible = true;
    if (sec.key.startsWith('home_') && appCfg.sections) {
      const shortKey = sec.key.replace(/^home_/, '');
      if (shortKey in appCfg.sections) visible = appCfg.sections[shortKey] !== false;
    }
    sectionsMap[sec.key] = {
      visible,
      appearance: {
        bg_color: '', bg_gradient: '', bg_image: '', bg_position: 'center center', bg_size: 'cover',
        bg_repeat: 'no-repeat', bg_attachment: 'scroll', overlay_color: '', overlay_opacity: '0',
        bg_blur: '0', text_color: '', heading_color: '', paragraph_color: '', link_color: '',
        font_family: '', heading_font_size: '', text_font_size: '',
        btn_bg: '', btn_text: '', btn_hover_bg: '', btn_hover_text: '', btn_radius: '', btn_border_color: '',
        border_color: '', border_width: '', border_style: 'none',
        border_radius: '', outline: '', outline_offset: '', box_shadow: '', text_shadow: ''
      },
      layout: {
        style_variant: 'default',
        image_layout: 'default',
        cols_desktop: '', cols_tablet: '', cols_mobile: '',
        img_width: '', img_height: '', img_aspect: '', img_fit: '', img_radius: '', img_align: '', img_gap: '',
        width: '', max_width: '', min_height: '', height: '',
        pt: '', pb: '', pl: '', pr: '', mt: '', mb: '',
        col_gap: '', row_gap: '', content_width: '',
        align_h: '', align_v: '', img_position: '', text_position: '',
        tablet: { pt: '', pb: '', min_height: '', align_h: '' },
        mobile: { pt: '', pb: '', min_height: '', align_h: '' }
      },
      animation: {
        preset: 'default', duration: '', delay: '', speed: '', direction: '',
        hover_effect: 'default', hover_scale: '', transition_duration: '', scroll_reveal: 'default', enabled: true
      }
    };
  }

  return {
    custom_sections: [],
    colors: {
      primary: '#3b0021',
      secondary: '#5a0a35',
      wine: '#7a1b45',
      accent: '#c8963e',
      gold_light: '#e2b566',
      background: '#fbf4ea',
      section_bg: '#fde5cf',
      heading: '#3b0021',
      paragraph: '#2a1420',
      link: '#3b0021',
      btn_bg: '#c8963e',
      btn_text: '#3b0021',
      btn_hover_bg: '#e2b566',
      border: '#ecd9c2',
      header_bg: hc.bg_color || '#fcf6ec',
      nav_bg: hc.nav_bg || '#580c31',
      nav_text: hc.nav_text || '#ffffff',
      footer_bg: fc.bg_color || '#3b0021',
      footer_text: fc.text_color || '#d9c3bb',
      price_color: '#3b0021',
      sale_price_color: '#7d6a72',
      badge_color: '#3b0021'
    },
    typography: {
      global_heading_font: 'Jost',
      global_body_font: 'Outfit',
      targets: {
        h1: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        h2: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        h3: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        h4: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        h5: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        h6: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        subheadings: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        paragraphs: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        small: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        caption: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        buttons: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        navigation: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        product_titles: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        product_prices: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        product_descriptions: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        labels: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' },
        footer_text: { font_family: '', size: '', unit: 'px', weight: '', style: '', transform: '', decoration: '', letter_spacing: '', word_spacing: '', line_height: '', align: '', indent: '', color: '', opacity: '', max_width: '', tablet_size: '', mobile_size: '' }
      }
    },
    header: {
      height: '',
      bg_color: hc.bg_color || '#fcf6ec',
      logo_width: '',
      logo_height: '64px',
      menu_font_family: '',
      menu_font_size: '13.5px',
      menu_font_weight: '500',
      menu_color: hc.nav_text || '#ffffff',
      menu_hover_color: '#e2b566',
      menu_spacing: '',
      dropdown_bg: '#ffffff',
      dropdown_text: '#3b0021',
      dropdown_border: '#ecd9c2',
      dropdown_shadow: '',
      sticky: true,
      transparent: false,
      padding: '',
      mobile_height: '',
      mobile_bg: ''
    },
    buttons: {
      global: {
        font_family: '', font_size: '', font_weight: '', text_color: '',
        bg_color: '', hover_bg: '', hover_text: '', border_color: '', border_width: '',
        border_radius: '', width: '', height: '', padding: '', margin: '',
        letter_spacing: '', shadow: '', hover_animation: 'default'
      },
      items: {}
    },
    product_page: {
      img_width: '', img_height: '', img_aspect: '', img_position: 'center center',
      img_radius: '', thumb_size: '', gallery_layout: 'default',
      title_font: '', title_size: '', price_font: '', price_size: '',
      desc_size: '', desc_line_height: '', info_gap: '', details_align: '',
      mobile_layout: 'default'
    },
    card_design: {
      bg_color: '', width: '', height: '', border: '', radius: '', shadow: '',
      img_aspect: '', img_fit: 'cover', title_size: '', title_color: '',
      price_size: '', price_color: '', hover_effect: 'default', spacing: '', align: ''
    },
    sections: sectionsMap,
    images: {},
    videos: {
      homepage_items: (Array.isArray(wc.videos) && wc.videos.length
        ? wc.videos
        : [
            { t: 'Gold Stories', src: 'videos/video1.mp4' },
            { t: 'Festive Edit', src: 'videos/video1.mp4' },
            { t: 'Bridal Moments', src: 'videos/video1.mp4' },
            { t: 'Daily Elegance', src: 'videos/video1.mp4' }
          ]
      ).map((v, idx) => ({
        title: String(v.t || `Video ${idx + 1}`),
        url: String(v.src || ''),
        poster: 'images/poster.jpg',
        coming_soon: idx > 0,
        autoplay: true,
        muted: true,
        loop: true,
        controls: false
      })),
      about_hero_url: 'videos/about-video.mp4',
      about_hero_autoplay: true,
      about_hero_muted: true,
      about_hero_loop: true,
      about_hero_controls: false
    },
    content: await buildBaselineContentFromExisting(wc),
    animations: {
      enabled: true,
      footer_divider_animated: false,
      respect_reduced_motion: true,
      default_preset: 'default',
      default_duration: '',
      hover_scale: ''
    },
    custom_css: {
      enabled: Boolean(ccSettings.enabled),
      global: String(ccSettings.css || ''),
      pages: { home: '', shop: '', about: '', contact: '', product: '', collections: '', custom: '' },
      sections: {}
    },
    presets: {
      design: [],
      typography: [],
      palettes: []
    }
  };
}

function normalizeImageSlotOverride(slot) {
  if (!slot || typeof slot !== 'object') return null;
  return {
    desktop_url: String(slot.desktop_url || ''),
    tablet_url: String(slot.tablet_url || ''),
    mobile_url: String(slot.mobile_url || ''),
    alt: String(slot.alt || ''),
    removed: Boolean(slot.removed),
    styles: Object.assign({
      width: '', height: '', min_width: '', max_width: '', aspect_ratio: '',
      fit: '', position: '', radius: '',
      corner_tl: '', corner_tr: '', corner_br: '', corner_bl: '',
      border_width: '', border_style: '', border_color: '',
      opacity: '', brightness: '', contrast: '',
      overlay_color: '', overlay_opacity: '', hover_effect: '', transition: '',
      tablet: {}, mobile: {}
    }, slot.styles || {})
  };
}

/**
 * Automatically discovers every existing image slot across the entire website
 * organized strictly by the 9 required Page Groups.
 */
async function detectAllWebsiteImages(cmsConfig) {
  const wc = await getAllWebsiteContent();
  const overrides = (cmsConfig && cmsConfig.images) || {};
  const hc = (wc.header_config && typeof wc.header_config === 'object') ? wc.header_config : {};
  const fc = Object.assign({}, (wc.footer_content && typeof wc.footer_content === 'object') ? wc.footer_content : {}, (wc.footer_config && typeof wc.footer_config === 'object') ? wc.footer_config : {});
  const appCfg = (wc.appearance_settings && typeof wc.appearance_settings === 'object') ? wc.appearance_settings : {};

  const banners = Array.isArray(wc.hero_banners) && wc.hero_banners.length
    ? wc.hero_banners
    : [
        { t: 'Shree Devi Jewellers', i: 'images/hero-experience.jpg', m: 'images/hero-mobile.jpg' },
        { t: '916 Gold Jewellery', i: 'images/hero2.jpg', m: 'images/hero-mobile2.jpg' },
        { t: 'Mugappu Chain', i: 'images/hero-mugappu.jpg', m: 'images/hero-mobile3.jpg' },
        { t: 'Customized Jewellery', i: 'images/hero4.jpg', m: 'images/hero-mobile4.jpg' }
      ];

  const promoBanners = Array.isArray(wc.promo_banners) && wc.promo_banners.length
    ? wc.promo_banners
    : [
        { title: '916 Gold Jewellery', image: 'images/coll-gold.jpg' },
        { title: '92.5 Sterling Silver', image: 'images/coll-silver.jpg' },
        { title: 'Mugappu Chain', image: 'images/coll-mugappu.jpg' }
      ];

  const [categories, collections, products, customPages, rateCats] = await Promise.all([
    db.all('SELECT id, name, slug, banner_image FROM categories ORDER BY display_order ASC, id ASC'),
    db.all('SELECT id, name, slug, cover_image, banner_image FROM curated_collections ORDER BY display_order ASC, id ASC'),
    db.all('SELECT id, name, legacy_id, sku, category_id, featured_image FROM products ORDER BY id ASC'),
    db.all('SELECT id, slug, title, sections_json FROM custom_pages ORDER BY id ASC'),
    db.all('SELECT id, category_name, price_type, image_url FROM rate_categories ORDER BY display_order ASC, id ASC')
  ]);

  const slots = [];
  function pushSlot(def) {
    const ov = normalizeImageSlotOverride(overrides[def.slot_key]);
    const activeDesktop = (ov && !ov.removed && ov.desktop_url) ? ov.desktop_url : def.original_url;
    const meta = readImageDimensionsAndMeta(activeDesktop);
    slots.push({
      slot_key: def.slot_key,
      page_group: def.page_group,
      section_name: def.section_name,
      purpose: def.purpose,
      source_type: def.source_type,
      source_ref: def.source_ref || '',
      original_url: def.original_url,
      original_mobile_url: def.original_mobile_url || '',
      current_url: ov && ov.removed ? '' : activeDesktop,
      tablet_url: (ov && ov.tablet_url) || '',
      mobile_url: (ov && ov.mobile_url) || def.original_mobile_url || '',
      alt_text: (ov && ov.alt !== '') ? ov.alt : (def.alt_text || ''),
      optional: Boolean(def.optional),
      removed: Boolean(ov && ov.removed),
      supports_responsive: def.supports_responsive !== false,
      recommended_ratio: def.recommended_ratio || '16:9',
      styles: ov ? ov.styles : normalizeImageSlotOverride({}).styles,
      meta
    });
  }

  // 1. Header
  pushSlot({
    slot_key: 'header_logo',
    page_group: 'Header',
    section_name: 'Top Header Bar',
    purpose: 'Primary Header Brand Logo',
    source_type: 'website_content.header_config.logo',
    original_url: hc.logo || hc.logo_url || appCfg.logo_url || 'images/logo.png',
    alt_text: 'Shree Devi Jewellers',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '4:1'
  });
  pushSlot({
    slot_key: 'site_favicon',
    page_group: 'Header',
    section_name: 'Browser Tab Icon',
    purpose: 'Site Favicon',
    source_type: 'website_content.appearance_config.favicon',
    original_url: appCfg.favicon_url || appCfg.favicon || 'images/favicon.png',
    alt_text: 'Favicon',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '1:1'
  });
  rateCats.forEach(rc => {
    const defCoin = (rc.price_type === 'Silver' || /silver/i.test(rc.category_name)) ? '/images/coin-silver.png' : '/images/coin-gold.png';
    pushSlot({
      slot_key: `rate_coin_${rc.id}`,
      page_group: 'Header',
      section_name: 'Live Rate Bar Dropdown',
      purpose: `${rc.category_name} Coin Icon`,
      source_type: `rate_categories#${rc.id}`,
      source_ref: String(rc.id),
      original_url: rc.image_url || defCoin,
      alt_text: rc.category_name,
      optional: false,
      supports_responsive: false,
      recommended_ratio: '1:1'
    });
  });

  // 2. Footer – Images Only
  pushSlot({
    slot_key: 'footer_logo',
    page_group: 'Footer – Images Only',
    section_name: 'Footer Brand Column',
    purpose: 'Footer Gold Logo (No Footer Menu Icons Allowed)',
    source_type: 'website_content.footer_config.logo',
    original_url: fc.logo || fc.logo_url || appCfg.footer_logo_url || 'images/logo-gold.png',
    alt_text: 'Shree Devi Jewellers',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '4:1'
  });

  // 3. Home Page
  banners.forEach((b, idx) => {
    pushSlot({
      slot_key: `home_hero_${idx + 1}`,
      page_group: 'Home Page',
      section_name: 'Hero Banner Slider',
      purpose: `Hero Slide ${idx + 1}${b.t ? ` (${b.t})` : ''}`,
      source_type: `website_content.hero_banners[${idx}]`,
      original_url: b.i || 'images/hero-experience.jpg',
      original_mobile_url: b.m || `images/hero-mobile${idx ? idx + 1 : ''}.jpg`,
      alt_text: b.h || b.t || `Hero Slide ${idx + 1}`,
      optional: false,
      supports_responsive: true,
      recommended_ratio: '16:9 (Desktop) / 3:4 (Mobile)'
    });
  });

  const homeGallery = Array.isArray(appCfg.homepage_gallery) && appCfg.homepage_gallery.length
    ? appCfg.homepage_gallery
    : ['images/about-since2003.jpg', 'images/about-statement.jpg', 'images/i25.jpg'];
  const galleryLabels = ['Since 2003 Card', 'Statement Necklaces Card', 'Custom Designs Card'];
  homeGallery.forEach((g, idx) => {
    const imgUrl = typeof g === 'string' ? g : (g && g.image) || 'images/about-since2003.jpg';
    pushSlot({
      slot_key: `home_story_card_${idx + 1}`,
      page_group: 'Home Page',
      section_name: 'Celebrate Life’s Precious Moments (Dark Story)',
      purpose: galleryLabels[idx] || `Story Showcase Card ${idx + 1}`,
      source_type: `frontend.storyCards[${idx}]`,
      original_url: imgUrl,
      alt_text: galleryLabels[idx] || `Showcase ${idx + 1}`,
      optional: true,
      recommended_ratio: '3:4'
    });
  });

  pushSlot({
    slot_key: 'home_split_big',
    page_group: 'Home Page',
    section_name: 'Since 2003 / Split Feature Showcase',
    purpose: 'Showroom Feature Main Portrait Image',
    source_type: 'frontend.home.split_big',
    original_url: 'images/i6.jpg',
    alt_text: 'Shree Devi Jewellers Showroom',
    optional: true,
    recommended_ratio: '3:4'
  });
  pushSlot({
    slot_key: 'home_split_gold_tile',
    page_group: 'Home Page',
    section_name: 'Since 2003 / Split Feature Showcase',
    purpose: '916 Gold Showcase Tile Image',
    source_type: 'frontend.home.split_gold',
    original_url: 'images/i13.jpg',
    alt_text: '916 Gold',
    optional: true,
    recommended_ratio: '1:1'
  });
  pushSlot({
    slot_key: 'home_split_silver_tile',
    page_group: 'Home Page',
    section_name: 'Since 2003 / Split Feature Showcase',
    purpose: '92.5 Silver Showcase Tile Image',
    source_type: 'frontend.home.split_silver',
    original_url: 'images/coll-silver.jpg',
    alt_text: '92.5 Silver',
    optional: true,
    recommended_ratio: '1:1'
  });

  promoBanners.forEach((pm, idx) => {
    pushSlot({
      slot_key: `home_promo_${idx + 1}`,
      page_group: 'Home Page',
      section_name: 'What We Offer (Promotional Showcase)',
      purpose: `${pm.title || `Promo Tile ${idx + 1}`} Banner`,
      source_type: `website_content.promo_banners[${idx}]`,
      original_url: pm.image || 'images/coll-gold.jpg',
      alt_text: pm.title || `Promo ${idx + 1}`,
      optional: false,
      recommended_ratio: idx === 0 ? '4:5' : '16:10'
    });
  });

  pushSlot({
    slot_key: 'home_video_poster',
    page_group: 'Home Page',
    section_name: 'Moments in Gold (Video Gallery)',
    purpose: 'Video Thumbnail / Coming Soon Poster',
    source_type: 'frontend.home.video_poster',
    original_url: 'images/poster.jpg',
    alt_text: 'Moments in Gold Poster',
    optional: true,
    recommended_ratio: '9:16'
  });

  // Mega menu featured images inside Header dropdowns
  pushSlot({
    slot_key: 'menu_promo_mugappu',
    page_group: 'Header',
    section_name: 'Navigation Mega Menu',
    purpose: 'All Jewellery Dropdown Promo 1 (Mugappu)',
    source_type: 'frontend.nav.allM',
    original_url: 'images/hero-mugappu.jpg',
    alt_text: 'Mugappu Chain',
    optional: true,
    recommended_ratio: '4:3'
  });
  pushSlot({
    slot_key: 'menu_promo_silver',
    page_group: 'Header',
    section_name: 'Navigation Mega Menu',
    purpose: 'All / Silver Dropdown Promo (Zilara Silver)',
    source_type: 'frontend.nav.silver',
    original_url: 'images/coll-silver.jpg',
    alt_text: 'Zilara Silver',
    optional: true,
    recommended_ratio: '4:3'
  });
  pushSlot({
    slot_key: 'menu_promo_gold',
    page_group: 'Header',
    section_name: 'Navigation Mega Menu',
    purpose: 'Gold Dropdown Promo',
    source_type: 'frontend.nav.gold',
    original_url: 'images/coll-gold.jpg',
    alt_text: '916 Gold',
    optional: true,
    recommended_ratio: '4:3'
  });

  // 4. About Us Page
  pushSlot({
    slot_key: 'about_hero_poster',
    page_group: 'About Us Page',
    section_name: 'About Hero Banner',
    purpose: 'About Video Fallback Poster / Banner Image',
    source_type: 'frontend.about.hero_poster',
    original_url: 'images/hero1.jpg',
    alt_text: 'About Shree Devi Jewellers',
    optional: false,
    recommended_ratio: '16:9'
  });
  pushSlot({
    slot_key: 'about_exp_gold',
    page_group: 'About Us Page',
    section_name: 'Our Expertise Showcase',
    purpose: 'Expertise Tab 1: 916 Gold Jewellery Image',
    source_type: 'frontend.about.AB[0]',
    original_url: 'images/about-gold.jpg',
    alt_text: '916 Gold Jewellery',
    optional: false,
    recommended_ratio: '4:5'
  });
  pushSlot({
    slot_key: 'about_exp_silver',
    page_group: 'About Us Page',
    section_name: 'Our Expertise Showcase',
    purpose: 'Expertise Tab 2: 92.5 Sterling Silver Image',
    source_type: 'frontend.about.AB[1]',
    original_url: 'images/about-silver.jpg',
    alt_text: '92.5 Sterling Silver',
    optional: false,
    recommended_ratio: '4:5'
  });
  pushSlot({
    slot_key: 'about_exp_mugappu',
    page_group: 'About Us Page',
    section_name: 'Our Expertise Showcase',
    purpose: 'Expertise Tab 3: Mugappu Chain Image',
    source_type: 'frontend.about.AB[2]',
    original_url: 'images/about-mugappu.jpg',
    alt_text: 'Mugappu Chain',
    optional: false,
    recommended_ratio: '4:5'
  });
  pushSlot({
    slot_key: 'about_exp_custom',
    page_group: 'About Us Page',
    section_name: 'Our Expertise Showcase',
    purpose: 'Expertise Tab 4: Customized Jewellery Image',
    source_type: 'frontend.about.AB[3]',
    original_url: 'images/about-custom.jpg',
    alt_text: 'Customized Jewellery',
    optional: false,
    recommended_ratio: '4:5'
  });
  pushSlot({
    slot_key: 'about_zilara_img',
    page_group: 'About Us Page',
    section_name: 'Zilara Authorized Dealer Section',
    purpose: 'Zilara Showcase Image',
    source_type: 'frontend.about.zilara',
    original_url: 'images/coll-silver.jpg',
    alt_text: 'Zilara sterling silver jewellery',
    optional: false,
    recommended_ratio: '4:5'
  });

  // 5. All Product Categories
  categories.forEach(c => {
    pushSlot({
      slot_key: `category_${c.id}`,
      page_group: 'All Product Categories',
      section_name: 'Category Cards & Directory',
      purpose: `${c.name} Category Banner/Card Image`,
      source_type: `categories#${c.id}`,
      source_ref: String(c.id),
      original_url: c.banner_image || 'images/i5.jpg',
      alt_text: c.name,
      optional: false,
      recommended_ratio: '4:5'
    });
  });

  // 6. Collections Pages
  collections.forEach(c => {
    pushSlot({
      slot_key: `collection_cover_${c.id}`,
      page_group: 'Collections Pages',
      section_name: 'Curated Collections Directory',
      purpose: `${c.name} – Cover Image`,
      source_type: `curated_collections#${c.id}.cover_image`,
      source_ref: String(c.id),
      original_url: c.cover_image || 'images/coll-gold.jpg',
      alt_text: c.name,
      optional: false,
      recommended_ratio: '4:5'
    });
    if (c.banner_image) {
      pushSlot({
        slot_key: `collection_banner_${c.id}`,
        page_group: 'Collections Pages',
        section_name: 'Collection Page Header',
        purpose: `${c.name} – Header Banner Image`,
        source_type: `curated_collections#${c.id}.banner_image`,
        source_ref: String(c.id),
        original_url: c.banner_image,
        alt_text: `${c.name} Banner`,
        optional: true,
        recommended_ratio: '16:5'
      });
    }
  });

  // 7. Individual Product Pages (existing product featured images + fallback assets)
  products.forEach(p => {
    pushSlot({
      slot_key: `product_feat_${p.id}`,
      page_group: 'Individual Product Pages',
      section_name: 'Product Gallery Primary Image',
      purpose: `${p.name} (${p.sku || `ID#${p.id}`})`,
      source_type: `products#${p.id}.featured_image`,
      source_ref: String(p.id),
      original_url: p.featured_image || 'images/product-pending.jpg',
      alt_text: p.name,
      optional: false,
      supports_responsive: false,
      recommended_ratio: '1:1'
    });
  });

  // 8. Contact Us Page
  pushSlot({
    slot_key: 'contact_banner_bg',
    page_group: 'Contact Us Page',
    section_name: 'Contact Us Page Header',
    purpose: 'Optional Page Header Background Image',
    source_type: 'cms.optional.contact_banner',
    original_url: 'images/hero2.jpg',
    alt_text: 'Shree Devi Jewellers Storefront',
    optional: true,
    recommended_ratio: '16:5'
  });

  // 9. Other Existing Website Pages (Custom Pages + Login + Fallbacks)
  customPages.forEach(pg => {
    const secs = safeJsonParse(pg.sections_json, []);
    secs.forEach((s, idx) => {
      if (s.image_url) {
        pushSlot({
          slot_key: `custom_page_${pg.id}_sec_${idx}`,
          page_group: 'Other Existing Website Pages',
          section_name: `Page: ${pg.title}`,
          purpose: `Section ${idx + 1} (${s.heading || s.type || 'Banner'}) Image`,
          source_type: `custom_pages#${pg.id}.sections[${idx}]`,
          source_ref: String(pg.id),
          original_url: s.image_url,
          alt_text: s.heading || pg.title,
          optional: true,
          recommended_ratio: '16:9'
        });
      }
      if (Array.isArray(s.images)) {
        s.images.forEach((imUrl, gi) => {
          pushSlot({
            slot_key: `custom_page_${pg.id}_sec_${idx}_img_${gi}`,
            page_group: 'Other Existing Website Pages',
            section_name: `Page: ${pg.title}`,
            purpose: `Gallery ${idx + 1} – Image ${gi + 1}`,
            source_type: `custom_pages#${pg.id}.sections[${idx}].images[${gi}]`,
            source_ref: String(pg.id),
            original_url: imUrl,
            alt_text: s.heading || pg.title,
            optional: true,
            recommended_ratio: '1:1'
          });
        });
      }
    });
  });

  pushSlot({
    slot_key: 'login_page_logo',
    page_group: 'Other Existing Website Pages',
    section_name: 'Customer Login / Sign Up Card',
    purpose: 'Login Card Brand Logo',
    source_type: 'frontend.login.logo',
    original_url: 'images/logo.png',
    alt_text: 'Shree Devi Jewellers',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '4:1'
  });
  pushSlot({
    slot_key: 'fallback_gold_pending',
    page_group: 'Other Existing Website Pages',
    section_name: 'Product Fallback Assets',
    purpose: 'Default Gold Product Placeholder',
    source_type: 'frontend.fallback.gold',
    original_url: 'images/product-pending.jpg',
    alt_text: 'Gold Jewellery',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '1:1'
  });
  pushSlot({
    slot_key: 'fallback_silver_pending',
    page_group: 'Other Existing Website Pages',
    section_name: 'Product Fallback Assets',
    purpose: 'Default Silver Product Placeholder',
    source_type: 'frontend.fallback.silver',
    original_url: 'images/silver-pending.svg',
    alt_text: 'Silver Jewellery',
    optional: false,
    supports_responsive: false,
    recommended_ratio: '1:1'
  });

  return slots;
}

/**
 * Checks whether an image URL (with or without leading slash) is actively referenced anywhere
 * across database tables, theme config, or CMS draft/published versions.
 */
async function findImageReferences(targetUrl) {
  const clean = String(targetUrl || '').split('?')[0].trim();
  if (!clean) return [];
  const norm = clean.replace(/^\/+/, '');
  const variants = new Set([clean, norm, '/' + norm]);
  const matches = u => {
    const s = String(u || '').split('?')[0].trim();
    return s && (variants.has(s) || variants.has(s.replace(/^\/+/, '')));
  };

  const refs = [];

  const [prodRows, piRows, catRows, colRows, rcRows, pgRows, wc, cmsRows] = await Promise.all([
    db.all('SELECT id, name, featured_image FROM products'),
    db.all('SELECT pi.product_id, pi.image_url, p.name FROM product_images pi LEFT JOIN products p ON p.id = pi.product_id'),
    db.all('SELECT id, name, banner_image FROM categories'),
    db.all('SELECT id, name, cover_image, banner_image FROM curated_collections'),
    db.all('SELECT id, category_name, image_url FROM rate_categories'),
    db.all('SELECT id, title, sections_json FROM custom_pages'),
    getAllWebsiteContent(),
    db.all("SELECT id, status, config_json FROM cms_versions WHERE status IN ('draft','published')")
  ]);

  prodRows.forEach(p => {
    if (matches(p.featured_image)) refs.push({ type: 'product', id: p.id, label: `Product: ${p.name} (Featured Image)` });
  });
  piRows.forEach(pi => {
    if (matches(pi.image_url)) refs.push({ type: 'product_gallery', id: pi.product_id, label: `Product Gallery: ${pi.name || `#${pi.product_id}`}` });
  });
  catRows.forEach(c => {
    if (matches(c.banner_image)) refs.push({ type: 'category', id: c.id, label: `Category: ${c.name}` });
  });
  colRows.forEach(c => {
    if (matches(c.cover_image)) refs.push({ type: 'collection', id: c.id, label: `Collection Cover: ${c.name}` });
    if (matches(c.banner_image)) refs.push({ type: 'collection_banner', id: c.id, label: `Collection Banner: ${c.name}` });
  });
  rcRows.forEach(rc => {
    if (matches(rc.image_url)) refs.push({ type: 'rate_category', id: rc.id, label: `Rate Icon: ${rc.category_name}` });
  });
  pgRows.forEach(pg => {
    const secs = safeJsonParse(pg.sections_json, []);
    secs.forEach((s, i) => {
      if (matches(s.image_url)) refs.push({ type: 'custom_page', id: pg.id, label: `Page "${pg.title}" Section ${i + 1}` });
      if (Array.isArray(s.images) && s.images.some(matches)) refs.push({ type: 'custom_page_gallery', id: pg.id, label: `Page "${pg.title}" Gallery ${i + 1}` });
    });
  });

  (Array.isArray(wc.hero_banners) ? wc.hero_banners : []).forEach((b, i) => {
    if (matches(b.i) || matches(b.m)) refs.push({ type: 'hero_banner', id: i + 1, label: `Hero Banner ${i + 1}` });
  });
  (Array.isArray(wc.promo_banners) ? wc.promo_banners : []).forEach((b, i) => {
    if (matches(b.image)) refs.push({ type: 'promo_banner', id: i + 1, label: `Promo Banner: ${b.title || i + 1}` });
  });
  if (wc.header_config && (matches(wc.header_config.logo) || matches(wc.header_config.logo_url))) {
    refs.push({ type: 'header', id: 'logo', label: 'Header Brand Logo' });
  }
  if (wc.footer_config && (matches(wc.footer_config.logo) || matches(wc.footer_config.logo_url))) {
    refs.push({ type: 'footer', id: 'logo', label: 'Footer Logo' });
  }
  if (wc.appearance_settings) {
    if (matches(wc.appearance_settings.logo_url) || matches(wc.appearance_settings.favicon) || matches(wc.appearance_settings.favicon_url)) {
      refs.push({ type: 'appearance', id: 'brand', label: 'Site Logo / Favicon' });
    }
    if (Array.isArray(wc.appearance_settings.homepage_gallery) && wc.appearance_settings.homepage_gallery.some(g => matches(typeof g === 'string' ? g : g?.image))) {
      refs.push({ type: 'appearance', id: 'gallery', label: 'Homepage Story Gallery' });
    }
  }

  cmsRows.forEach(row => {
    const cfg = safeJsonParse(row.config_json, {});
    const imgs = cfg.images || {};
    for (const [slotKey, slot] of Object.entries(imgs)) {
      if (slot && !slot.removed && (matches(slot.desktop_url) || matches(slot.tablet_url) || matches(slot.mobile_url))) {
        refs.push({ type: `cms_${row.status}`, id: slotKey, label: `CMS ${row.status.toUpperCase()} Slot (${slotKey})` });
      }
    }
    const secs = cfg.sections || {};
    for (const [secKey, sec] of Object.entries(secs)) {
      if (sec?.appearance?.bg_image && matches(sec.appearance.bg_image)) {
        refs.push({ type: `cms_${row.status}_bg`, id: secKey, label: `CMS ${row.status.toUpperCase()} Section Bg (${secKey})` });
      }
    }
    (Array.isArray(cfg.custom_sections) ? cfg.custom_sections : []).forEach((cs, idx) => {
      if (cs?.design?.bg_image && matches(cs.design.bg_image)) {
        refs.push({ type: `cms_${row.status}_csec_bg`, id: cs.id || idx, label: `CMS ${row.status.toUpperCase()} Custom Section Bg (${cs.content?.heading || idx + 1})` });
      }
      (Array.isArray(cs?.content?.images) ? cs.content.images : []).forEach((im, gi) => {
        const u = typeof im === 'string' ? im : im?.url;
        if (matches(u)) refs.push({ type: `cms_${row.status}_csec_img`, id: `${cs.id || idx}_${gi}`, label: `CMS ${row.status.toUpperCase()} Section Image (${cs.content?.heading || idx + 1})` });
      });
    });
  });

  // Deduplicate by type+id+label
  const seen = new Set();
  return refs.filter(r => {
    const k = `${r.type}:${r.id}:${r.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function getAllMediaWithMetadata() {
  const [rows, pubCfg] = await Promise.all([
    db.all('SELECT * FROM media_files ORDER BY is_builtin ASC, id DESC'),
    getPublishedCmsConfig()
  ]);
  const detected = await detectAllWebsiteImages(pubCfg);
  return Promise.all(rows.map(async m => {
    const meta = readImageDimensionsAndMeta(m.url);
    const usages = await findImageReferences(m.url);
    const matchingSlots = detected.filter(s => {
      const u1 = String(m.url || '').replace(/^\/+/, '');
      const u2 = String(s.current_url || '').replace(/^\/+/, '');
      const u3 = String(s.original_url || '').replace(/^\/+/, '');
      return u1 && (u1 === u2 || u1 === u3);
    });
    const pageGroups = [...new Set(matchingSlots.map(s => s.page_group))];
    const sections = [...new Set(matchingSlots.map(s => s.section_name))];
    return {
      ...m,
      width: meta.width,
      height: meta.height,
      format: meta.format || (String(m.mime_type || '').split('/')[1] || '').toUpperCase(),
      size_bytes: m.size_bytes || meta.size_bytes || 0,
      usages,
      usage_count: usages.length,
      in_use: usages.length > 0,
      page_groups: pageGroups,
      sections
    };
  }));
}

async function getPublishedCmsRow() {
  return db.get("SELECT * FROM cms_versions WHERE status = 'published' ORDER BY version_num DESC, id DESC LIMIT 1");
}

async function getDraftCmsRow() {
  return db.get("SELECT * FROM cms_versions WHERE status = 'draft' ORDER BY id DESC LIMIT 1");
}

async function getPublishedCmsConfig() {
  const [row, def] = await Promise.all([getPublishedCmsRow(), getDefaultCmsConfig()]);
  if (!row) return def;
  const parsed = safeJsonParse(row.config_json, {});
  return deepMerge(def, parsed);
}

async function getDraftCmsConfig() {
  const draftRow = await getDraftCmsRow();
  if (draftRow) {
    const def = await getDefaultCmsConfig();
    return deepMerge(def, safeJsonParse(draftRow.config_json, {}));
  }
  return getPublishedCmsConfig();
}

async function ensureCmsInitialized() {
  const pub = await getPublishedCmsRow();
  if (!pub) {
    const def = await getDefaultCmsConfig();
    await db.run(
      `INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by)
       VALUES (1, 'published', ?, 'Initial baseline matching live website', '[]', 'system')`,
      JSON.stringify(def)
    );
  }
}

async function listCustomFonts() {
  return db.all('SELECT * FROM custom_fonts ORDER BY id DESC');
}

function sanitizeIncomingCmsConfig(incoming, baseConfig) {
  const base = deepClone(baseConfig || getDefaultCmsConfig());
  const next = deepMerge(base, incoming || {});

  // Sanitize custom CSS (no script injection or JS URLs)
  if (next.custom_css) {
    next.custom_css.enabled = next.custom_css.enabled !== false;
    next.custom_css.global = sanitizeCustomCss(next.custom_css.global || '');
    if (next.custom_css.pages && typeof next.custom_css.pages === 'object') {
      for (const pk of Object.keys(next.custom_css.pages)) {
        next.custom_css.pages[pk] = sanitizeCustomCss(next.custom_css.pages[pk] || '');
      }
    }
    if (next.custom_css.sections && typeof next.custom_css.sections === 'object') {
      for (const sk of Object.keys(next.custom_css.sections)) {
        next.custom_css.sections[sk] = sanitizeCustomCss(next.custom_css.sections[sk] || '');
      }
    }
  }

  // Sanitize rich HTML content fields
  if (next.content && typeof next.content === 'object') {
    for (const ck of Object.keys(next.content)) {
      next.content[ck] = sanitizeRichHtml(next.content[ck]);
    }
  }

  // Normalize image slot overrides
  if (next.images && typeof next.images === 'object') {
    const cleanImgs = {};
    for (const [k, v] of Object.entries(next.images)) {
      if (v && typeof v === 'object') {
        cleanImgs[k] = normalizeImageSlotOverride(v);
      }
    }
    next.images = cleanImgs;
  }

  // Normalize & validate video URLs (allows http/https/relative mp4 & YouTube, strips script protocols)
  if (next.videos && typeof next.videos === 'object') {
    const safeUrl = u => {
      const s = String(u || '').trim();
      if (!s || /^(javascript|vbscript|data):/i.test(s)) return '';
      return s.slice(0, 500);
    };
    const items = Array.isArray(next.videos.homepage_items) ? next.videos.homepage_items : [];
    next.videos.homepage_items = items.slice(0, 12).map((v, idx) => ({
      title: String(v?.title || `Video ${idx + 1}`).trim().slice(0, 80),
      url: safeUrl(v?.url),
      poster: safeUrl(v?.poster) || 'images/poster.jpg',
      coming_soon: Boolean(v?.coming_soon),
      autoplay: v?.autoplay !== false,
      muted: v?.muted !== false,
      loop: v?.loop !== false,
      controls: Boolean(v?.controls)
    }));
    next.videos.about_hero_url = safeUrl(next.videos.about_hero_url) || 'videos/about-video.mp4';
    next.videos.about_hero_autoplay = next.videos.about_hero_autoplay !== false;
    next.videos.about_hero_muted = next.videos.about_hero_muted !== false;
    next.videos.about_hero_loop = next.videos.about_hero_loop !== false;
    next.videos.about_hero_controls = Boolean(next.videos.about_hero_controls);
  }

  // Normalize & sanitize custom CMS sections (Add/Edit/Duplicate/Reorder/Delete sections on any page)
  if (Array.isArray(next.custom_sections)) {
    const safeUrl = u => {
      const s = String(u || '').trim();
      if (!s || /^(javascript|vbscript):/i.test(s)) return '';
      return s.slice(0, 600);
    };
    const safeStr = (s, max = 80) => String(s || '').trim().slice(0, max);
    next.custom_sections = next.custom_sections.slice(0, 60).map((cs, idx) => {
      const c = (cs && typeof cs === 'object') ? cs : {};
      const cnt = (c.content && typeof c.content === 'object') ? c.content : {};
      const des = (c.design && typeof c.design === 'object') ? c.design : {};
      const tab = (des.tablet && typeof des.tablet === 'object') ? des.tablet : {};
      const mob = (des.mobile && typeof des.mobile === 'object') ? des.mobile : {};
      const imgs = (Array.isArray(cnt.images) ? cnt.images : []).slice(0, 24).map(im => {
        if (typeof im === 'string') return { url: safeUrl(im), alt: '', title: '', caption: '' };
        return {
          url: safeUrl(im?.url),
          alt: safeStr(im?.alt, 140),
          title: safeStr(im?.title, 120),
          caption: safeStr(im?.caption, 240),
          link_url: safeUrl(im?.link_url)
        };
      }).filter(im => im.url);
      return {
        id: safeStr(c.id || `csec_${Date.now()}_${idx}`, 64),
        target_page: ['home', 'about', 'shop', 'collections', 'contact', 'product', 'all'].includes(c.target_page) ? c.target_page : 'home',
        position: safeStr(c.position || 'bottom', 64),
        order: Number.isFinite(Number(c.order)) ? Number(c.order) : idx + 1,
        visible: c.visible !== false,
        layout_type: CUSTOM_SECTION_TEMPLATES.some(t => t.id === c.layout_type) ? c.layout_type : 'content_banner',
        image_layout: IMAGE_DISPLAY_LAYOUTS.some(l => l.id === c.image_layout) ? c.image_layout : 'grid',
        content: {
          eyebrow: safeStr(cnt.eyebrow, 120),
          heading: sanitizeRichHtml(cnt.heading || ''),
          subheading: safeStr(cnt.subheading, 200),
          text: sanitizeRichHtml(cnt.text || ''),
          images: imgs,
          primary_btn_text: safeStr(cnt.primary_btn_text, 80),
          primary_btn_url: safeUrl(cnt.primary_btn_url),
          primary_btn_target: cnt.primary_btn_target === '_blank' ? '_blank' : '_self',
          secondary_btn_text: safeStr(cnt.secondary_btn_text, 80),
          secondary_btn_url: safeUrl(cnt.secondary_btn_url),
          secondary_btn_target: cnt.secondary_btn_target === '_blank' ? '_blank' : '_self'
        },
        design: {
          bg_color: safeStr(des.bg_color, 60),
          bg_gradient: safeStr(des.bg_gradient, 260),
          bg_image: safeUrl(des.bg_image),
          bg_size: safeStr(des.bg_size || 'cover', 30),
          bg_position: safeStr(des.bg_position || 'center center', 40),
          font_family: safeStr(des.font_family, 80),
          heading_font_size: safeStr(des.heading_font_size, 30),
          text_font_size: safeStr(des.text_font_size, 30),
          heading_color: safeStr(des.heading_color, 60),
          text_color: safeStr(des.text_color, 60),
          text_align: ['left', 'center', 'right'].includes(des.text_align) ? des.text_align : 'center',
          width: safeStr(des.width, 30),
          max_width: safeStr(des.max_width, 30),
          min_height: safeStr(des.min_height, 30),
          height: safeStr(des.height, 30),
          pt: safeStr(des.pt, 24),
          pb: safeStr(des.pb, 24),
          pl: safeStr(des.pl, 24),
          pr: safeStr(des.pr, 24),
          gap: safeStr(des.gap, 24),
          image_width: safeStr(des.image_width, 24),
          image_height: safeStr(des.image_height, 24),
          image_aspect: safeStr(des.image_aspect, 24),
          image_fit: ['cover', 'contain', 'fill'].includes(des.image_fit) ? des.image_fit : 'cover',
          image_radius: safeStr(des.image_radius, 24),
          image_align: ['left', 'center', 'right'].includes(des.image_align) ? des.image_align : 'center',
          columns_desktop: safeStr(des.columns_desktop || '3', 10),
          columns_tablet: safeStr(des.columns_tablet || '2', 10),
          columns_mobile: safeStr(des.columns_mobile || '1', 10),
          btn_bg: safeStr(des.btn_bg, 60),
          btn_text: safeStr(des.btn_text, 60),
          btn_hover_bg: safeStr(des.btn_hover_bg, 60),
          btn_radius: safeStr(des.btn_radius, 24),
          btn_border_color: safeStr(des.btn_border_color, 60),
          reverse_split: Boolean(des.reverse_split),
          tablet: {
            pt: safeStr(tab.pt, 24),
            pb: safeStr(tab.pb, 24),
            min_height: safeStr(tab.min_height, 24),
            text_align: ['left', 'center', 'right', ''].includes(tab.text_align) ? (tab.text_align || '') : ''
          },
          mobile: {
            pt: safeStr(mob.pt, 24),
            pb: safeStr(mob.pb, 24),
            min_height: safeStr(mob.min_height, 24),
            text_align: ['left', 'center', 'right', ''].includes(mob.text_align) ? (mob.text_align || '') : ''
          }
        }
      };
    });
  }

  return next;
}

function computeConfigDiff(prevCfg, nextCfg, maxItems = 60) {
  const diffs = [];
  function walk(a, b, prefix) {
    if (diffs.length >= maxItems) return;
    if (a === b) return;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) || Array.isArray(b)) {
      const sa = a === undefined ? '' : (typeof a === 'object' ? JSON.stringify(a) : String(a));
      const sb = b === undefined ? '' : (typeof b === 'object' ? JSON.stringify(b) : String(b));
      if (sa !== sb) {
        diffs.push({
          setting: prefix,
          previous: sa.slice(0, 140),
          next: sb.slice(0, 140)
        });
      }
      return;
    }
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      walk(a[k], b[k], prefix ? `${prefix}.${k}` : k);
      if (diffs.length >= maxItems) return;
    }
  }
  walk(prevCfg, nextCfg, '');
  return diffs;
}

async function saveCmsDraft(patchOrFull, admin) {
  await ensureCmsInitialized();
  const [currentDraft, pubCfg, existingDraft] = await Promise.all([
    getDraftCmsConfig(),
    getPublishedCmsConfig(),
    getDraftCmsRow()
  ]);
  const nextDraft = sanitizeIncomingCmsConfig(patchOrFull, currentDraft);
  const diffs = computeConfigDiff(pubCfg, nextDraft);

  if (existingDraft) {
    await db.run(
      `UPDATE cms_versions
       SET config_json = ?, changes_json = ?, created_by = ?, updated_at = NOW()
       WHERE id = ?`,
      JSON.stringify(nextDraft), JSON.stringify(diffs), admin?.email || 'admin', existingDraft.id
    );
  } else {
    const pubRow = await getPublishedCmsRow();
    const vNum = pubRow ? Number(pubRow.version_num || 1) : 1;
    await db.run(
      `INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by)
       VALUES (?, 'draft', ?, 'Working Draft', ?, ?)`,
      vNum, JSON.stringify(nextDraft), JSON.stringify(diffs), admin?.email || 'admin'
    );
  }

  return { draft: nextDraft, has_unpublished_changes: diffs.length > 0, pending_changes: diffs };
}

async function cancelCmsDraft(admin) {
  await db.run("DELETE FROM cms_versions WHERE status = 'draft'");
  await logActivity({
    admin,
    action: 'CMS_CANCEL_DRAFT',
    entityType: 'cms',
    entityId: 'draft',
    details: 'Discarded unpublished CMS draft changes'
  });
  return getCmsState();
}

/**
 * Syncs backward-compatible website_content mirrors ONLY for fields explicitly modified
 * in the published CMS config (so custom CSS / strip / SEO / about_details / section visibility remain coherent)
 * WITHOUT ever resetting or deleting products, categories, or Footer Menu.
 */
async function syncSafeLegacyMirrors(prevPub, nextPub) {
  const wc = await getAllWebsiteContent();
  if (nextPub.custom_css && (nextPub.custom_css.global !== prevPub.custom_css?.global || nextPub.custom_css.enabled !== prevPub.custom_css?.enabled)) {
    const prevCc = (wc.custom_css_settings && typeof wc.custom_css_settings === 'object') ? wc.custom_css_settings : {};
    await setWebsiteContent('custom_css_settings', {
      ...prevCc,
      enabled: nextPub.custom_css.enabled !== false,
      css: sanitizeCustomCss(nextPub.custom_css.global || ''),
      updated_at: new Date().toISOString()
    });
  }
  if (nextPub.animations && nextPub.animations.footer_divider_animated !== prevPub.animations?.footer_divider_animated) {
    const prevFc = (wc.footer_config && typeof wc.footer_config === 'object') ? wc.footer_config : {};
    await setWebsiteContent('footer_config', { ...prevFc, divider_animation: Boolean(nextPub.animations.footer_divider_animated) });
  }
  // Never add icons to Footer Menu & never reset products or categories
  if (nextPub.content && wc) {
    if (nextPub.content.footer_tagline !== prevPub.content?.footer_tagline || nextPub.content.footer_copyright !== prevPub.content?.footer_copyright || nextPub.colors.footer_bg !== prevPub.colors?.footer_bg || nextPub.colors.footer_text !== prevPub.colors?.footer_text) {
      const fc = Object.assign({}, wc.footer_config || {}, {
        tagline: nextPub.content.footer_tagline,
        copyright: nextPub.content.footer_copyright,
        bg_color: nextPub.colors.footer_bg,
        text_color: nextPub.colors.footer_text
      });
      if (nextPub.images?.footer_logo?.desktop_url && !nextPub.images.footer_logo.removed) {
        fc.logo = nextPub.images.footer_logo.desktop_url;
      }
      await setWebsiteContent('footer_config', fc);
    }
  }
  if (nextPub.videos && Array.isArray(nextPub.videos.homepage_items)) {
    const legacyVideos = nextPub.videos.homepage_items.map(v => ({ t: v.title || '', src: v.url || '' }));
    if (JSON.stringify(legacyVideos) !== JSON.stringify(wc.videos || [])) {
      await setWebsiteContent('videos', legacyVideos);
    }
  }
}

async function publishCms(summary, admin) {
  await ensureCmsInitialized();
  const [prevRow, prevCfg, draftCfg] = await Promise.all([
    getPublishedCmsRow(),
    getPublishedCmsConfig(),
    getDraftCmsConfig()
  ]);

  const diffs = computeConfigDiff(prevCfg, draftCfg);
  const nextVersion = prevRow ? Number(prevRow.version_num || 1) + 1 : 2;
  const pubSummary = String(summary || '').trim() || `Published v${nextVersion} (${diffs.length} change${diffs.length === 1 ? '' : 's'})`;

  // Save previous published config as an immutable rollback snapshot before updating
  if (prevRow) {
    await db.run(
      `INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by, created_at, updated_at)
       VALUES (?, 'snapshot', ?, ?, ?, ?, ?, NOW())`,
      prevRow.version_num,
      prevRow.config_json,
      prevRow.summary || `Snapshot v${prevRow.version_num}`,
      prevRow.changes_json || '[]',
      prevRow.created_by || 'admin',
      toMysqlDateTime(prevRow.updated_at || prevRow.created_at) || toMysqlDateTime(new Date())
    );
    await db.run(
      `UPDATE cms_versions
       SET version_num = ?, config_json = ?, summary = ?, changes_json = ?, created_by = ?, updated_at = NOW()
       WHERE id = ?`,
      nextVersion, JSON.stringify(draftCfg), pubSummary, JSON.stringify(diffs), admin?.email || 'admin', prevRow.id
    );
  } else {
    await db.run(
      `INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by)
       VALUES (?, 'published', ?, ?, ?, ?)`,
      nextVersion, JSON.stringify(draftCfg), pubSummary, JSON.stringify(diffs), admin?.email || 'admin'
    );
  }

  // Clear draft after explicit Publish and keep legacy mirrors consistent
  await db.run("DELETE FROM cms_versions WHERE status = 'draft'");
  await syncSafeLegacyMirrors(prevCfg, draftCfg);

  await logActivity({
    admin,
    action: 'CMS_PUBLISH',
    entityType: 'cms',
    entityId: String(nextVersion),
    details: `${pubSummary}`
  });

  return getCmsState();
}

async function rollbackCmsVersion(snapshotId, admin) {
  await ensureCmsInitialized();
  const snap = await db.get("SELECT * FROM cms_versions WHERE id = ? AND status = 'snapshot'", Number(snapshotId));
  if (!snap) throw new Error('Snapshot version not found');

  const def = await getDefaultCmsConfig();
  const snapCfg = deepMerge(def, safeJsonParse(snap.config_json, {}));
  const [prevRow, prevCfg] = await Promise.all([getPublishedCmsRow(), getPublishedCmsConfig()]);
  const nextVersion = prevRow ? Number(prevRow.version_num || 1) + 1 : 2;
  const diffs = computeConfigDiff(prevCfg, snapCfg);

  if (prevRow) {
    await db.run(
      `INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by)
       VALUES (?, 'snapshot', ?, ?, ?, ?)`,
      prevRow.version_num, prevRow.config_json, prevRow.summary || `Pre-rollback v${prevRow.version_num}`, prevRow.changes_json || '[]', prevRow.created_by || 'admin'
    );

    await db.run(
      `UPDATE cms_versions
       SET version_num = ?, config_json = ?, summary = ?, changes_json = ?, created_by = ?, updated_at = NOW()
       WHERE id = ?`,
      nextVersion, JSON.stringify(snapCfg), `Restored v${snap.version_num}`, JSON.stringify(diffs), admin?.email || 'admin', prevRow.id
    );
  }

  await db.run("DELETE FROM cms_versions WHERE status = 'draft'");
  await syncSafeLegacyMirrors(prevCfg, snapCfg);

  await logActivity({
    admin,
    action: 'CMS_ROLLBACK',
    entityType: 'cms',
    entityId: String(snap.version_num),
    details: `Rolled back live CMS configuration to snapshot v${snap.version_num}`
  });

  return getCmsState();
}

async function resetCmsDraftToOriginal(scope = 'all', targetKey = '', admin) {
  await ensureCmsInitialized();
  const [def, currentDraft] = await Promise.all([getDefaultCmsConfig(), getDraftCmsConfig()]);

  if (scope === 'all') {
    return saveCmsDraft(def, admin);
  }
  if (scope === 'colors') {
    return saveCmsDraft({ colors: def.colors }, admin);
  }
  if (scope === 'typography') {
    return saveCmsDraft({ typography: def.typography }, admin);
  }
  if (scope === 'custom_css') {
    return saveCmsDraft({ custom_css: { enabled: true, global: '', pages: { home: '', shop: '', about: '', contact: '', product: '', collections: '', custom: '' }, sections: {} } }, admin);
  }
  if (scope === 'image' && targetKey) {
    const imgs = Object.assign({}, currentDraft.images || {});
    delete imgs[targetKey];
    const next = deepClone(currentDraft);
    next.images = imgs;
    const [existingDraft, pubCfg] = await Promise.all([getDraftCmsRow(), getPublishedCmsConfig()]);
    const diffs = computeConfigDiff(pubCfg, next);
    if (existingDraft) {
      await db.run('UPDATE cms_versions SET config_json = ?, changes_json = ?, updated_at = NOW() WHERE id = ?',
        JSON.stringify(next), JSON.stringify(diffs), existingDraft.id);
    } else {
      const pubRow = await getPublishedCmsRow();
      await db.run("INSERT INTO cms_versions (version_num, status, config_json, summary, changes_json, created_by) VALUES (?, 'draft', ?, 'Working Draft', ?, ?)",
        pubRow ? pubRow.version_num : 1, JSON.stringify(next), JSON.stringify(diffs), admin?.email || 'admin');
    }
    return { draft: next, has_unpublished_changes: diffs.length > 0, pending_changes: diffs };
  }
  if (scope === 'section' && targetKey && def.sections[targetKey]) {
    return saveCmsDraft({ sections: { [targetKey]: def.sections[targetKey] } }, admin);
  }
  return saveCmsDraft(def, admin);
}

function archiveFileToBackup(oldUrl) {
  const localPath = resolveLocalFileFromUrl(oldUrl);
  if (!localPath) return null;
  const relFromUpload = path.relative(UPLOAD_ROOT, localPath);
  if (relFromUpload.startsWith('..')) return null; // Never delete or move static theme files inside public/images
  try {
    const backupDir = path.join(UPLOAD_ROOT, '_backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const destName = `${stamp}-${path.basename(localPath)}`;
    const destPath = path.join(backupDir, destName);
    fs.copyFileSync(localPath, destPath);
    return `/uploads/_backups/${destName}`;
  } catch (_) {
    return null;
  }
}

async function getCmsState() {
  await ensureCmsInitialized();
  const [defaults, pubRow, published, draftRow, draft, historyRows, customFonts, buttonLinks] = await Promise.all([
    getDefaultCmsConfig(),
    getPublishedCmsRow(),
    getPublishedCmsConfig(),
    getDraftCmsRow(),
    getDraftCmsConfig(),
    db.all(
      `SELECT id, version_num, status, summary, changes_json, created_by, created_at, updated_at
       FROM cms_versions
       WHERE status IN ('published', 'snapshot')
       ORDER BY id DESC
       LIMIT 30`
    ),
    listCustomFonts(),
    getButtonLinks()
  ]);
  const pendingChanges = draftRow ? computeConfigDiff(published, draft) : [];
  const history = historyRows.map(r => ({
    ...r,
    changes: safeJsonParse(r.changes_json, [])
  }));
  const detectedImages = await detectAllWebsiteImages(draft);

  return {
    published_version: pubRow ? pubRow.version_num : 1,
    published_at: pubRow ? pubRow.updated_at : null,
    has_unpublished_changes: pendingChanges.length > 0,
    pending_changes: pendingChanges,
    defaults,
    published,
    draft,
    history,
    custom_fonts: customFonts,
    detected_images: detectedImages,
    page_groups: PAGE_GROUPS,
    sections_catalog: CMS_SECTIONS_CATALOG,
    image_display_layouts: IMAGE_DISPLAY_LAYOUTS,
    section_style_variants: SECTION_STYLE_VARIANTS,
    custom_section_templates: CUSTOM_SECTION_TEMPLATES,
    available_fonts: AVAILABLE_FONTS,
    animation_presets: ANIMATION_PRESETS,
    button_links: buttonLinks
  };
}

module.exports = {
  AVAILABLE_FONTS,
  ANIMATION_PRESETS,
  CMS_SECTIONS_CATALOG,
  PAGE_GROUPS,
  ensureCmsInitialized,
  getDefaultCmsConfig,
  getPublishedCmsConfig,
  getDraftCmsConfig,
  getCmsState,
  detectAllWebsiteImages,
  findImageReferences,
  getAllMediaWithMetadata,
  archiveFileToBackup,
  listCustomFonts,
  saveCmsDraft,
  cancelCmsDraft,
  publishCms,
  rollbackCmsVersion,
  resetCmsDraftToOriginal,
  sanitizeRichHtml
};
