(function (global) {
  'use strict';

  const CATEGORIES = [
    'Jewellery & Luxury',
    'Shopping & Offers',
    'Navigation & Pages',
    'Contact & Showroom',
    'Occasions & Gifting',
    'Craft & Media'
  ];

  // Authentic Lucide 24x24 icon paths (stroke="currentColor", stroke-width="1.8", linecap/linejoin="round")
  const ICONS = {
    'gem': { label: 'Gem / Diamond', cat: 'Jewellery & Luxury', body: '<path d="M6 3h12l4 6-10 13L2 9Z"/><path d="M11 3 8 9l4 13 4-13-3-6"/><path d="M2 9h20"/>' },
    'crown': { label: 'Crown', cat: 'Jewellery & Luxury', body: '<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>' },
    'sparkles': { label: 'Sparkles', cat: 'Jewellery & Luxury', body: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>' },
    'award': { label: 'Award / Hallmark', cat: 'Jewellery & Luxury', body: '<path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526"/><circle cx="12" cy="8" r="6"/>' },
    'star': { label: 'Star', cat: 'Jewellery & Luxury', body: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>' },
    'diamond': { label: 'Diamond Rhombus', cat: 'Jewellery & Luxury', body: '<path d="M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z"/>' },
    'circle-dot': { label: 'Ring / Gem Solitaire', cat: 'Jewellery & Luxury', body: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="1"/>' },
    'circle': { label: 'Bangle / Band', cat: 'Jewellery & Luxury', body: '<circle cx="12" cy="12" r="10"/>' },
    'disc': { label: 'Coin / Medallion', cat: 'Jewellery & Luxury', body: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="2"/>' },
    'coins': { label: 'Coins', cat: 'Jewellery & Luxury', body: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>' },
    'link-2': { label: 'Chain Link', cat: 'Jewellery & Luxury', body: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>' },
    'droplet': { label: 'Drop / Earring', cat: 'Jewellery & Luxury', body: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>' },
    'hexagon': { label: 'Stud / Cut', cat: 'Jewellery & Luxury', body: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>' },
    'watch': { label: 'Wristwear / Bracelet', cat: 'Jewellery & Luxury', body: '<circle cx="12" cy="12" r="6"/><polyline points="12 10 12 12 13 13"/><path d="m16.13 7.66-.81-4.05a2 2 0 0 0-2-1.61h-2.68a2 2 0 0 0-2 1.61l-.78 4.05"/><path d="m7.88 16.36.8 4a2 2 0 0 0 2 1.61h2.72a2 2 0 0 0 2-1.61l.81-4.05"/>' },

    'shopping-bag': { label: 'Shopping Bag', cat: 'Shopping & Offers', body: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>' },
    'shopping-cart': { label: 'Shopping Cart', cat: 'Shopping & Offers', body: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>' },
    'tag': { label: 'Price Tag', cat: 'Shopping & Offers', body: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>' },
    'tags': { label: 'Multi Tags / Categories', cat: 'Shopping & Offers', body: '<path d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19"/><path d="M9.586 5.586A2 2 0 0 0 8.172 5H3a1 1 0 0 0-1 1v5.172a2 2 0 0 0 .586 1.414L8.29 18.29a2.426 2.426 0 0 0 3.42 0l3.58-3.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="6.5" cy="9.5" r=".5" fill="currentColor"/>' },
    'badge-percent': { label: 'Offers / Discounts', cat: 'Shopping & Offers', body: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/>' },
    'percent': { label: 'Percent Off', cat: 'Shopping & Offers', body: '<line x1="19" x2="5" y1="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>' },
    'ticket': { label: 'Gift Voucher', cat: 'Shopping & Offers', body: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>' },
    'credit-card': { label: 'Secure Payment', cat: 'Shopping & Offers', body: '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>' },
    'truck': { label: 'Delivery / Shipping', cat: 'Shopping & Offers', body: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>' },
    'package': { label: 'Silver Articles / Box', cat: 'Shopping & Offers', body: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>' },

    'home': { label: 'Home', cat: 'Navigation & Pages', body: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' },
    'compass': { label: 'Explore', cat: 'Navigation & Pages', body: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>' },
    'layout-grid': { label: 'Collections Grid', cat: 'Navigation & Pages', body: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>' },
    'layers': { label: 'All Jewellery / Layers', cat: 'Navigation & Pages', body: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>' },
    'bookmark': { label: 'Wishlist / Bookmark', cat: 'Navigation & Pages', body: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>' },
    'info': { label: 'About Us / Info', cat: 'Navigation & Pages', body: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>' },
    'search': { label: 'Search', cat: 'Navigation & Pages', body: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>' },
    'menu': { label: 'Menu', cat: 'Navigation & Pages', body: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>' },
    'external-link': { label: 'External Link', cat: 'Navigation & Pages', body: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>' },
    'arrow-right': { label: 'Arrow Right', cat: 'Navigation & Pages', body: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>' },
    'chevron-right': { label: 'Chevron Right', cat: 'Navigation & Pages', body: '<path d="m9 18 6-6-6-6"/>' },
    'globe': { label: 'Website / Globe', cat: 'Navigation & Pages', body: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>' },

    'phone': { label: 'Phone', cat: 'Contact & Showroom', body: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>' },
    'mail': { label: 'Email', cat: 'Contact & Showroom', body: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>' },
    'map-pin': { label: 'Showroom / Map Pin', cat: 'Contact & Showroom', body: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>' },
    'store': { label: 'Storefront', cat: 'Contact & Showroom', body: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/>' },
    'clock': { label: 'Store Hours', cat: 'Contact & Showroom', body: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>' },
    'message-circle': { label: 'WhatsApp / Chat', cat: 'Contact & Showroom', body: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>' },
    'headphones': { label: 'Customer Support', cat: 'Contact & Showroom', body: '<path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/>' },

    'gift': { label: 'Gift / Occasion', cat: 'Occasions & Gifting', body: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>' },
    'heart': { label: 'Heart / Wedding / Love', cat: 'Occasions & Gifting', body: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>' },
    'cake': { label: 'Birthday', cat: 'Occasions & Gifting', body: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3"/><path d="M12 8v3"/><path d="M17 8v3"/><path d="M7 4h.01"/><path d="M12 4h.01"/><path d="M17 4h.01"/>' },
    'flame': { label: 'Auspicious / Festive', cat: 'Occasions & Gifting', body: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>' },
    'sun': { label: 'Festival / Gold Shine', cat: 'Occasions & Gifting', body: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>' },
    'moon': { label: 'Evening / Silver Shine', cat: 'Occasions & Gifting', body: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>' },
    'user': { label: 'Women / For Her', cat: 'Occasions & Gifting', body: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>' },
    'user-check': { label: 'Men / For Him', cat: 'Occasions & Gifting', body: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><polyline points="16 11 18 13 22 9"/>' },
    'users': { label: 'Family / Unisex', cat: 'Occasions & Gifting', body: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>' },
    'smile': { label: 'Kids & Teens', cat: 'Occasions & Gifting', body: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>' },
    'calendar': { label: 'Appointment / Date', cat: 'Occasions & Gifting', body: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>' },

    'shield-check': { label: 'Certified / BIS Trust', cat: 'Craft & Media', body: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>' },
    'check-circle': { label: 'Verified', cat: 'Craft & Media', body: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>' },
    'pen-tool': { label: 'Custom / Personalized', cat: 'Craft & Media', body: '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"/><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"/><path d="m2.3 2.3 7.286 7.286"/><circle cx="11" cy="11" r="2"/>' },
    'wand-2': { label: 'Bespoke Design', cat: 'Craft & Media', body: '<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>' },
    'palette': { label: 'Style / Design', cat: 'Craft & Media', body: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>' },
    'camera': { label: 'Showcase / Photo', cat: 'Craft & Media', body: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>' },
    'image': { label: 'Gallery', cat: 'Craft & Media', body: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>' },
    'video': { label: 'Video Showcase', cat: 'Craft & Media', body: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>' },
    'book-open': { label: 'Story / Guide', cat: 'Craft & Media', body: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>' },
    'file-text': { label: 'Policy / Page', cat: 'Craft & Media', body: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>' },
    'share-2': { label: 'Share / Social', cat: 'Craft & Media', body: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>' }
  };

  // Map legacy internal sprite icon IDs seamlessly onto Lucide icons for visual consistency
  const LEGACY_ALIASES = {
    drops: 'droplet',
    studs: 'hexagon',
    hangings: 'sparkles',
    jhumkas: 'sparkles',
    hoops: 'circle',
    pendant: 'gem',
    ring: 'circle-dot',
    engage: 'diamond',
    casualring: 'circle-dot',
    adjring: 'circle-dot',
    bangles: 'circle',
    cuff: 'watch',
    chainbr: 'link-2',
    banglebr: 'circle',
    adjbr: 'circle',
    mangalsutra: 'gem',
    chain: 'link-2',
    necklace: 'sparkles',
    shortneck: 'sparkles',
    longneck: 'gem',
    choker: 'crown',
    nosepin: 'star',
    anklet: 'sparkles',
    toering: 'circle-dot',
    female: 'user',
    male: 'user-check',
    kids: 'smile',
    unisex: 'users',
    articles: 'package',
    voucher: 'ticket',
    wedding: 'heart',
    lamp: 'flame',
    pen: 'pen-tool',
    pricetag: 'tag'
  };

  function resolveKey(name) {
    if (!name) return '';
    let clean = String(name).trim().replace(/^lucide:/i, '');
    if (ICONS[clean]) return clean;
    if (LEGACY_ALIASES[clean] && ICONS[LEGACY_ALIASES[clean]]) return LEGACY_ALIASES[clean];
    return '';
  }

  function renderSvg(name, opts) {
    const key = resolveKey(name);
    if (!key) return '';
    const icon = ICONS[key];
    const cls = (opts && opts.className) ? ` class="${opts.className}"` : '';
    const style = (opts && opts.style) ? ` style="${opts.style}"` : '';
    const size = (opts && opts.size) ? Number(opts.size) : 0;
    const dim = size ? ` width="${size}" height="${size}"` : '';
    return `<svg${cls}${style}${dim} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon.body}</svg>`;
  }

  function listByCategory(searchText, categoryFilter) {
    const q = String(searchText || '').trim().toLowerCase();
    const cat = String(categoryFilter || '').trim();
    return Object.entries(ICONS)
      .filter(([key, meta]) => {
        if (cat && cat !== 'All' && meta.cat !== cat) return false;
        if (!q) return true;
        return key.includes(q) || meta.label.toLowerCase().includes(q) || meta.cat.toLowerCase().includes(q);
      })
      .map(([key, meta]) => ({ key, ...meta }));
  }

  const api = {
    CATEGORIES,
    ICONS,
    LEGACY_ALIASES,
    resolveKey,
    renderSvg,
    listByCategory
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SDJ_LUCIDE = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
