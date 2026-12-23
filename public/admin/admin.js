(() => {
  const state = {
    admin: null,
    csrfToken: '',
    tab: 'overview',
    sidebarOpen: false,
    dashboard: null,
    chartDays: 14,
    products: [],
    prodFilters: { search: '', category_id: '', status: '' },
    categories: [],
    collections: [],
    rates: { current: null, config: {}, history: [] },
    orders: [],
    orderFilters: { search: '', status: '', payment_status: '', from: '', to: '' },
    customers: [],
    custSearch: '',
    curatedCollections: [],
    collectionFilter: { search: '', status: '' },
    payments: [],
    paymentSummary: null,
    paymentGateway: null,
    paymentFilter: { search: '', status: '' },
    content: {},
    contentSubtab: 'hero',
    media: [],
    mediaFolder: 'all',
    mediaSearch: '',
    mediaPageGroup: 'all',
    mediaType: 'all',
    pdvSelectedCatId: '',
    pdvDraft: null,
    menuPromoSelKey: 'mega_all',
    menuPromosDraft: null,
    menuImgSubtab: 'promos',
    menuItemDraft: null,
    cms: null,
    pluginsData: null,
    enquiries: [],
    adminUsers: [],
    activityLogs: [],
    menus: [],
    buttonLinks: [],
    buttonLinkFilter: { page: 'all', search: '' },
    pages: [],
    editingPage: null,
    selectedProducts: new Set(),
    selectedOrders: new Set(),
    coupons: [],
    showrooms: [],
    reports: null,
    reportFilters: { from: '', to: '', group_by: 'daily', subtab: 'sales' },
    settings: { store_settings: {}, email_settings: {} },
    customCss: { css: '', enabled: false, updated_at: '', updated_by: '' },
    emailLogs: [],
    loading: false
  };

  const root = document.getElementById('admin-root');
  const modalRoot = document.getElementById('modal-root');
  const toastRoot = document.getElementById('toast-root');

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
  const fmtDate = s => {
    if (!s) return '—';
    const d = new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');
    return isNaN(d.getTime()) ? s : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const isSilverCatName = (name, purity) => /silver/i.test(String(name || '')) || /silver/i.test(String(purity || ''));
  const prodPlaceholder = (catId, purity) => {
    const cat = state.categories.find(c => Number(c.id) === Number(catId));
    return isSilverCatName(cat?.name, purity) ? 'images/silver-pending.svg' : 'images/product-pending.jpg';
  };
  const imgSrc = (u, fallback = '/images/product-pending.jpg') => {
    let s = String(u || '').trim();
    if (!s || /^(?:javascript|vbscript|data:text\/html)/i.test(s)) return fallback;
    if (/^data:image\//i.test(s)) return s;
    s = s.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?/i, '');
    if (/^https?:\/\//i.test(s)) return s;
    s = s.replace(/\\/g, '/').replace(/^\.\//, '');
    s = s.replace(/^\/?public\/(uploads|images|videos|shared)\//i, '/$1/');
    return s.startsWith('/') ? s : '/' + s;
  };

  function toast(msg, isErr = false) {
    const el = document.createElement('div');
    el.className = 'toast-msg' + (isErr ? ' err' : '');
    el.textContent = msg;
    toastRoot.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  async function api(url, opts = {}) {
    const method = (opts.method || 'GET').toUpperCase();
    const headers = { ...(opts.headers || {}) };
    if (method !== 'GET' && state.csrfToken) {
      headers['x-csrf-token'] = state.csrfToken;
    }
    let body = opts.body;
    if (body && !(body instanceof FormData) && typeof body === 'object') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    const res = await fetch(url, { ...opts, method, headers, body, credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && url !== '/api/admin/login') {
      state.admin = null;
      state.csrfToken = '';
      render();
      throw new Error(data.error || 'Session expired');
    }
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  function closeModal() {
    modalRoot.innerHTML = '';
  }

  function openModal(title, bodyHtml, onMount) {
    modalRoot.innerHTML = `
      <div class="modal-bg" id="modal-bg">
        <div class="modal-card" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h3>${esc(title)}</h3>
            <button type="button" class="modal-close" id="modal-x" aria-label="Close">&times;</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    document.getElementById('modal-x').onclick = closeModal;
    document.getElementById('modal-bg').onclick = e => {
      if (e.target.id === 'modal-bg') closeModal();
    };
    if (onMount) onMount(modalRoot.querySelector('.modal-body'));
  }

  // ---- Media Picker Modal ----
  async function openMediaPicker(onSelect, defaultFolder = 'all') {
    const { files } = await api('/api/admin/media');
    state.media = files;
    let folder = defaultFolder;

    const renderPicker = container => {
      const filtered = files.filter(f => folder === 'all' || f.folder === folder);
      container.innerHTML = `
        <div class="toolbar">
          <select id="mp-folder">
            <option value="all" ${folder === 'all' ? 'selected' : ''}>All Folders</option>
            <option value="products" ${folder === 'products' ? 'selected' : ''}>Products</option>
            <option value="categories" ${folder === 'categories' ? 'selected' : ''}>Categories</option>
            <option value="banners" ${folder === 'banners' ? 'selected' : ''}>Banners</option>
            <option value="content" ${folder === 'content' ? 'selected' : ''}>Content</option>
            <option value="menus" ${folder === 'menus' ? 'selected' : ''}>Menus</option>
            <option value="general" ${folder === 'general' ? 'selected' : ''}>General</option>
          </select>
          <input type="file" id="mp-upload" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto">
        </div>
        <div class="media-grid">
          ${filtered.map(f => `
            <div class="media-card" style="cursor:pointer" data-url="${esc(f.url)}">
              <div class="media-thumb"><img src="${esc(imgSrc(f.url))}" alt="${esc(f.alt_text)}"></div>
              <div class="media-meta"><b>${esc(f.original_name)}</b><span class="badge b-plum">${esc(f.folder)}</span></div>
            </div>
          `).join('')}
        </div>
      `;
      container.querySelector('#mp-folder').onchange = e => { folder = e.target.value; renderPicker(container); };
      container.querySelector('#mp-upload').onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', folder === 'all' ? 'general' : folder);
        for (const file of e.target.files) fd.append('files', file);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          files.unshift(...res.files);
          toast('Uploaded image(s)');
          renderPicker(container);
        } catch (err) {
          toast(err.message, true);
        }
      };
      container.querySelectorAll('.media-card').forEach(card => {
        card.onclick = () => {
          const url = card.dataset.url;
          onSelect(url);
        };
      });
    };

    const pickerWindow = document.createElement('div');
    pickerWindow.className = 'modal-bg';
    pickerWindow.style.zIndex = '130';
    pickerWindow.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h3>Select or Upload Image</h3>
          <button type="button" class="modal-close">&times;</button>
        </div>
        <div class="modal-body" id="mp-body"></div>
      </div>
    `;
    modalRoot.appendChild(pickerWindow);
    const closePicker = () => pickerWindow.remove();
    pickerWindow.querySelector('.modal-close').onclick = closePicker;
    pickerWindow.onclick = e => { if (e.target === pickerWindow) closePicker(); };

    const origSelect = onSelect;
    onSelect = url => { origSelect(url); closePicker(); };
    renderPicker(pickerWindow.querySelector('#mp-body'));
  }

  // ---- Visual Lucide Icon Library Helpers & Picker Modal ----
  function renderLucidePreview(iconName, size = 18) {
    const lib = window.SDJ_LUCIDE;
    if (!lib || !iconName) return '';
    return lib.renderSvg(iconName, { size, style: 'flex:none;vertical-align:middle' });
  }

  function lucideIconBadgeHtml(iconName) {
    if (!iconName) return '<span class="badge" style="background:#f3ede4;color:#7d6a72">No Icon</span>';
    const lib = window.SDJ_LUCIDE;
    const resolved = lib ? lib.resolveKey(iconName) : iconName;
    const svg = renderLucidePreview(iconName, 15);
    return `<span class="badge b-gold" style="display:inline-flex;align-items:center;gap:5px">${svg}<span>${esc(resolved || iconName)}</span></span>`;
  }

  function openLucideIconPicker(currentIcon, onSelect) {
    const lib = window.SDJ_LUCIDE;
    if (!lib) return toast('Lucide icon library failed to load', true);
    let selected = lib.resolveKey(currentIcon) || '';
    let search = '';
    let activeCat = 'All';

    const pickerWindow = document.createElement('div');
    pickerWindow.className = 'modal-bg';
    pickerWindow.style.zIndex = '140';
    pickerWindow.innerHTML = `
      <div class="modal-card" style="max-width:780px">
        <div class="modal-head">
          <h3>Select Menu Icon (Lucide Library)</h3>
          <button type="button" class="modal-close">&times;</button>
        </div>
        <div class="modal-body" id="ip-body"></div>
      </div>
    `;
    modalRoot.appendChild(pickerWindow);
    const closePicker = () => pickerWindow.remove();
    pickerWindow.querySelector('.modal-close').onclick = closePicker;
    pickerWindow.onclick = e => { if (e.target === pickerWindow) closePicker(); };

    const bodyEl = pickerWindow.querySelector('#ip-body');
    const renderBody = () => {
      const items = lib.listByCategory(search, activeCat);
      const selMeta = selected && lib.ICONS[selected] ? lib.ICONS[selected] : null;
      bodyEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:10px 14px;background:#fbf4ea;border:1px solid #ecd9b6;border-radius:10px;margin-bottom:12px">
          <div style="display:flex;align-items:center;gap:10px">
            <div style="width:40px;height:40px;border-radius:10px;background:#3b0021;color:#e2b566;display:grid;place-items:center">
              ${selected ? renderLucidePreview(selected, 22) : '<span style="font-size:11px;opacity:.7">None</span>'}
            </div>
            <div>
              <div style="font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:.08em">Live Icon Preview</div>
              <b>${selMeta ? `${esc(selMeta.label)} (${esc(selected)})` : 'No Icon Selected'}</b>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-sm btn-outline" id="ip-none">No Icon / Remove</button>
            <button type="button" class="btn btn-sm btn-plum" id="ip-apply">Use Selected Icon</button>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
          <input type="text" id="ip-search" value="${esc(search)}" placeholder="Search icons by name (e.g. gem, crown, heart, home, gift)..." style="flex:1;min-width:220px">
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">
          ${['All', ...lib.CATEGORIES].map(cat => `
            <button type="button" class="btn btn-sm ${activeCat === cat ? 'btn-plum' : 'btn-outline'} ip-cat" data-cat="${esc(cat)}">${esc(cat)}</button>
          `).join('')}
        </div>
        <div id="ip-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(115px,1fr));gap:8px;max-height:44vh;overflow:auto;padding:2px">
          ${items.length ? items.map(ic => `
            <button type="button" class="ip-card ${selected === ic.key ? 'active' : ''}" data-key="${esc(ic.key)}" style="display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 8px;border:1.5px solid ${selected === ic.key ? '#3b0021' : '#e8dccb'};background:${selected === ic.key ? '#fbf4ea' : '#fff'};border-radius:10px;cursor:pointer;text-align:center;color:#3b0021">
              <span style="width:32px;height:32px;border-radius:8px;background:#f8ebd0;color:#7a1b45;display:grid;place-items:center">
                ${lib.renderSvg(ic.key, { size: 19 })}
              </span>
              <span style="font-size:11.5px;font-weight:500;line-height:1.25">${esc(ic.label)}</span>
              <small style="font-size:10px;color:#7d6a72">${esc(ic.key)}</small>
            </button>
          `).join('') : '<div style="grid-column:1/-1;text-align:center;padding:24px;color:var(--mut)">No Lucide icons match your search.</div>'}
        </div>
      `;
      const sInp = bodyEl.querySelector('#ip-search');
      sInp.oninput = e => {
        search = e.target.value;
        renderBody();
        const nextInp = bodyEl.querySelector('#ip-search');
        nextInp.focus();
        nextInp.setSelectionRange(search.length, search.length);
      };
      bodyEl.querySelectorAll('.ip-cat').forEach(btn => {
        btn.onclick = () => { activeCat = btn.dataset.cat; renderBody(); };
      });
      bodyEl.querySelectorAll('.ip-card').forEach(card => {
        card.onclick = () => { selected = card.dataset.key; renderBody(); };
        card.ondblclick = () => { selected = card.dataset.key; closePicker(); onSelect(selected); };
      });
      bodyEl.querySelector('#ip-none').onclick = () => { closePicker(); onSelect(''); };
      bodyEl.querySelector('#ip-apply').onclick = () => { closePicker(); onSelect(selected); };
    };
    renderBody();
  }

  // ---- Icons ----
  const icons = {
    overview: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>',
    products: '<svg viewBox="0 0 24 24"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21L8 9l4-6 4 6-4 12z"/></svg>',
    categories: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
    rates: '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>',
    orders: '<svg viewBox="0 0 24 24"><path d="M6 7h12l1 13H5z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
    payments: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/></svg>',
    curatedCollections: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/></svg>',
    customers: '<svg viewBox="0 0 24 24"><circle cx="9" cy="7" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><circle cx="17" cy="9" r="3"/><path d="M17 15c3 0 5 2 5 6"/></svg>',
    content: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/></svg>',
    media: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 16l-5-5-6 6-3-3-4 4"/></svg>',
    enquiries: '<svg viewBox="0 0 24 24"><path d="M4 5h16v12H7l-3 3z"/></svg>',
    security: '<svg viewBox="0 0 24 24"><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6z"/></svg>',
    menus: '<svg viewBox="0 0 24 24"><path d="M3 6h18M3 12h12M3 18h18"/></svg>',
    contacts: '<svg viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
    headerFooter: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 8h18M3 16h18"/></svg>',
    pages: '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>',
    appearance: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18c-1.5 0-2-1-2-2 0-1.2 1-2 2-2h2a3 3 0 0 0 0-6h-2"/></svg>',
    seo: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/><path d="M8 11h6M11 8v6"/></svg>',
    backup: '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
    coupons: '<svg viewBox="0 0 24 24"><path d="M20 12V7H4v5a2 2 0 1 1 0 4v5h16v-5a2 2 0 1 1 0-4z"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    showrooms: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.6-6-10a6 6 0 1 1 12 0c0 4.4-6 10-6 10z"/><circle cx="12" cy="11" r="2"/></svg>',
    reports: '<svg viewBox="0 0 24 24"><path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7"/><rect x="12" y="6" width="3" height="11"/><rect x="17" y="13" width="3" height="4"/></svg>',
    buttonLinks: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    customCss: '<svg viewBox="0 0 24 24"><path d="M8 9l-4 3 4 3"/><path d="M16 9l4 3-4 3"/><path d="M13 6l-2 12"/></svg>',
    settings: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
  };

  // ---- Data Loaders ----
  async function loadTabData(tab) {
    state.loading = true;
    try {
      if (tab === 'overview') {
        const [dash, cats] = await Promise.all([
          api(`/api/admin/dashboard?days=${state.chartDays}`),
          api('/api/admin/categories')
        ]);
        state.dashboard = dash;
        state.categories = cats.categories;
        state.collections = cats.collections;
      } else if (tab === 'products') {
        const q = new URLSearchParams();
        if (state.prodFilters.search) q.set('search', state.prodFilters.search);
        if (state.prodFilters.category_id) q.set('category_id', state.prodFilters.category_id);
        if (state.prodFilters.status) q.set('status', state.prodFilters.status);
        const [pr, cats, cRes] = await Promise.all([
          api('/api/admin/products?' + q.toString()),
          api('/api/admin/categories'),
          api('/api/admin/content')
        ]);
        state.products = pr.products;
        state.categories = cats.categories;
        state.collections = cats.collections;
        state.content = cRes.content || state.content;
        state.pdvDraft = null;
      } else if (tab === 'categories') {
        const [cats, cRes] = await Promise.all([
          api('/api/admin/categories'),
          api('/api/admin/content')
        ]);
        state.categories = cats.categories;
        state.collections = cats.collections;
        state.content = cRes.content || state.content;
        state.pdvDraft = null;
      } else if (tab === 'rates') {
        state.rates = await api('/api/admin/rates');
      } else if (tab === 'orders') {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries(state.orderFilters)) if (v) q.set(k, v);
        const res = await api('/api/admin/orders?' + q.toString());
        state.orders = res.orders;
      } else if (tab === 'customers') {
        const q = state.custSearch ? '?search=' + encodeURIComponent(state.custSearch) : '';
        const res = await api('/api/admin/customers' + q);
        state.customers = res.customers;
      } else if (tab === 'content') {
        const [cRes, pRes] = await Promise.all([api('/api/admin/content'), api('/api/admin/products')]);
        state.content = cRes.content;
        state.products = pRes.products;
      } else if (tab === 'media') {
        const q = new URLSearchParams();
        if (state.mediaFolder && state.mediaFolder !== 'all') q.set('folder', state.mediaFolder);
        if (state.mediaPageGroup && state.mediaPageGroup !== 'all') q.set('page_group', state.mediaPageGroup);
        if (state.mediaType && state.mediaType !== 'all') q.set('type', state.mediaType);
        if (state.mediaSearch) q.set('search', state.mediaSearch);
        const res = await api('/api/admin/media?' + q.toString());
        state.media = res.files;
      } else if (tab === 'designManager') {
        state.cms = await api('/api/admin/cms');
      } else if (tab === 'plugins') {
        state.pluginsData = await api('/api/admin/plugins');
      } else if (tab === 'enquiries') {
        const res = await api('/api/admin/enquiries');
        state.enquiries = res.enquiries;
      } else if (tab === 'menus') {
        const [mRes, cRes, pRes, ccRes, ctRes] = await Promise.all([
          api('/api/admin/menus'),
          api('/api/admin/categories'),
          api('/api/admin/pages'),
          api('/api/admin/curated-collections'),
          api('/api/admin/content')
        ]);
        state.menus = mRes.menus;
        state.categories = cRes.categories;
        state.pages = pRes.pages;
        state.curatedCollections = ccRes.collections;
        state.content = ctRes.content || state.content;
        state.menuPromosDraft = null;
      } else if (tab === 'buttonLinks') {
        const [bRes, cRes, pRes, ccRes] = await Promise.all([
          api('/api/admin/button-links'),
          api('/api/admin/categories'),
          api('/api/admin/pages'),
          api('/api/admin/curated-collections')
        ]);
        state.buttonLinks = bRes.button_links || [];
        state.categories = cRes.categories;
        state.pages = pRes.pages;
        state.curatedCollections = ccRes.collections;
      } else if (tab === 'curatedCollections') {
        const q = state.collectionFilter.search ? '?search=' + encodeURIComponent(state.collectionFilter.search) : '';
        const [ccRes, prRes, catsRes] = await Promise.all([
          api('/api/admin/curated-collections' + q),
          api('/api/admin/products'),
          api('/api/admin/categories')
        ]);
        state.curatedCollections = ccRes.collections;
        state.products = prRes.products;
        state.categories = catsRes.categories;
      } else if (tab === 'payments') {
        const q = new URLSearchParams();
        if (state.paymentFilter.search) q.set('search', state.paymentFilter.search);
        if (state.paymentFilter.status) q.set('status', state.paymentFilter.status);
        const res = await api('/api/admin/payments?' + q.toString());
        state.payments = res.payments;
        state.paymentSummary = res.summary;
        state.paymentGateway = res.gateway_config;
      } else if (tab === 'pages') {
        const [pRes, mRes] = await Promise.all([api('/api/admin/pages'), api('/api/admin/menus')]);
        state.pages = pRes.pages;
        state.menus = mRes.menus;
      } else if (tab === 'contacts' || tab === 'headerFooter' || tab === 'appearance') {
        const res = await api('/api/admin/content');
        state.content = res.content;
      } else if (tab === 'customCss') {
        const res = await api('/api/admin/custom-css');
        state.customCss = res.custom_css || { css: '', enabled: false, updated_at: '', updated_by: '' };
      } else if (tab === 'seo') {
        const [cRes, pRes, mRes] = await Promise.all([api('/api/admin/content'), api('/api/admin/pages'), api('/api/admin/media')]);
        state.content = cRes.content;
        state.pages = pRes.pages;
        state.media = mRes.files;
      } else if (tab === 'backup') {
        const res = await api('/api/admin/activity-logs?limit=25');
        state.activityLogs = res.logs;
      } else if (tab === 'coupons') {
        const [cpRes, cRes] = await Promise.all([api('/api/admin/coupons'), api('/api/admin/categories')]);
        state.coupons = cpRes.coupons;
        state.categories = cRes.categories;
      } else if (tab === 'showrooms') {
        const res = await api('/api/admin/showrooms');
        state.showrooms = res.showrooms;
      } else if (tab === 'reports') {
        const q = new URLSearchParams();
        if (state.reportFilters.from) q.set('from', state.reportFilters.from);
        if (state.reportFilters.to) q.set('to', state.reportFilters.to);
        if (state.reportFilters.group_by) q.set('group_by', state.reportFilters.group_by);
        state.reports = await api('/api/admin/reports?' + q.toString());
      } else if (tab === 'settings') {
        const [sRes, lRes] = await Promise.all([api('/api/admin/settings'), api('/api/admin/email-logs')]);
        state.settings = sRes;
        state.emailLogs = lRes.logs || [];
      } else if (tab === 'security') {
        const reqs = [api('/api/admin/activity-logs?limit=80')];
        if (state.admin.role === 'super_admin') reqs.push(api('/api/admin/users'));
        const [logRes, userRes] = await Promise.all(reqs);
        state.activityLogs = logRes.logs;
        if (userRes) state.adminUsers = userRes.users;
      }
    } catch (err) {
      toast(err.message, true);
    } finally {
      state.loading = false;
      render();
    }
  }

  function switchTab(tab) {
    state.tab = tab;
    state.sidebarOpen = false;
    loadTabData(tab);
  }

  // ---- Login View ----
  function renderLogin() {
    root.innerHTML = `
      <div class="login-shell">
        <form class="login-card" id="login-form">
          <div class="login-brand">
            <img src="/images/logo.png" alt="Shree Devi Jewellers">
            <div class="eyebrow">Executive Portal</div>
            <h1>Admin Sign In</h1>
            <p>Shree Devi Jewellers Management System</p>
          </div>
          <div id="login-err" class="alert-err" style="display:none"></div>
          <div class="field">
            <label for="l-email">Admin Email</label>
            <input id="l-email" name="email" type="email" autocomplete="username" placeholder="admin@shreedevijewellers.com" required>
          </div>
          <div class="field">
            <label for="l-pass">Password</label>
            <div class="pw-wrap">
              <input id="l-pass" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required>
              <button type="button" class="pw-toggle" id="l-toggle">Show</button>
            </div>
          </div>
          <button type="submit" class="btn btn-plum btn-full" id="l-submit">Sign In to Dashboard</button>
          <p style="text-align:center;margin-top:16px;font-size:13px;color:var(--mut)">
            <a href="/" style="color:var(--wine);font-weight:500">&larr; Return to Shree Devi Storefront</a>
          </p>
        </form>
      </div>
    `;
    document.getElementById('l-toggle').onclick = e => {
      const inp = document.getElementById('l-pass');
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      e.target.textContent = show ? 'Hide' : 'Show';
    };
    document.getElementById('login-form').onsubmit = async e => {
      e.preventDefault();
      const errBox = document.getElementById('login-err');
      const btn = document.getElementById('l-submit');
      errBox.style.display = 'none';
      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const res = await api('/api/admin/login', {
          method: 'POST',
          body: { email: e.target.email.value.trim(), password: e.target.password.value }
        });
        state.admin = res.admin;
        state.csrfToken = res.csrfToken;
        toast('Welcome back, ' + res.admin.name);
        await loadTabData('overview');
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'Sign In to Dashboard';
      }
    };
  }

  // ---- Overview Section ----
  function renderOverview() {
    const d = state.dashboard;
    if (!d) return '<p>Loading dashboard...</p>';
    const k = d.kpis;
    const chart = d.sales_chart || [];
    const maxRev = Math.max(1000, ...chart.map(c => c.revenue));

    const barW = 24;
    const gap = 12;
    const chartW = Math.max(520, chart.length * (barW + gap) + 70);
    const barsSvg = chart.map((c, idx) => {
      const h = Math.round((c.revenue / maxRev) * 150);
      const x = 48 + idx * (barW + gap);
      const y = 175 - h;
      return `
        <g>
          <title>${esc(c.label)}: ${inr(c.revenue)} (${c.orders} orders)</title>
          <rect class="chart-bar" x="${x}" y="${Math.max(15, y)}" width="${barW}" height="${Math.max(4, h)}" rx="4"></rect>
          <text x="${x + barW / 2}" y="196" text-anchor="middle" font-size="10" fill="#7d6a72">${idx % 2 === 0 ? esc(c.label) : ''}</text>
        </g>
      `;
    }).join('');

    return `
      <div class="kpi-grid">
        <div class="kpi-card plum-card">
          <div class="kpi-label">Total Revenue</div>
          <div class="kpi-val">${inr(k.total_revenue)}</div>
          <div class="kpi-sub">Excluding cancelled orders</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Today's Sales</div>
          <div class="kpi-val">${inr(k.today_sales_amount)}</div>
          <div class="kpi-sub">${k.today_sales_count} order(s) placed today</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Orders</div>
          <div class="kpi-val">${k.total_orders}</div>
          <div class="kpi-sub">${k.pending_orders} pending / active</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Orders</div>
          <div class="kpi-val">${k.pending_orders}</div>
          <div class="kpi-sub">Needs fulfilment attention</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Products</div>
          <div class="kpi-val">${k.total_products}</div>
          <div class="kpi-sub">${k.active_products ?? k.total_products} active &middot; ${k.inactive_products ?? 0} inactive</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Categories</div>
          <div class="kpi-val">${k.total_categories}</div>
          <div class="kpi-sub">Active storefront collections</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Customers</div>
          <div class="kpi-val">${k.total_customers}</div>
          <div class="kpi-sub">Registered &amp; checkout buyers</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Low Stock Products</div>
          <div class="kpi-val">${k.low_stock_products}</div>
          <div class="kpi-sub">Stock &le; 5 units</div>
        </div>
      </div>

      <div class="dash-grid">
        <div class="panel">
          <div class="panel-head">
            <h3>Sales Overview</h3>
            <div style="display:flex;gap:6px">
              <button class="btn btn-sm ${state.chartDays === 7 ? 'btn-plum' : 'btn-outline'}" data-days="7">7D</button>
              <button class="btn btn-sm ${state.chartDays === 14 ? 'btn-plum' : 'btn-outline'}" data-days="14">14D</button>
              <button class="btn btn-sm ${state.chartDays === 30 ? 'btn-plum' : 'btn-outline'}" data-days="30">30D</button>
            </div>
          </div>
          <div class="panel-body chart-wrap">
            <svg class="chart-svg" viewBox="0 0 ${chartW} 215">
              <defs>
                <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#c8963e"/>
                  <stop offset="100%" stop-color="#3b0021"/>
                </linearGradient>
              </defs>
              <line x1="42" y1="175" x2="${chartW - 12}" y2="175" stroke="#e9d9c4" stroke-width="1"/>
              <line x1="42" y1="25" x2="${chartW - 12}" y2="25" stroke="#f3eae0" stroke-dasharray="4 4"/>
              <line x1="42" y1="100" x2="${chartW - 12}" y2="100" stroke="#f3eae0" stroke-dasharray="4 4"/>
              <text x="6" y="29" font-size="10" fill="#7d6a72">${inr(maxRev)}</text>
              <text x="6" y="104" font-size="10" fill="#7d6a72">${inr(Math.round(maxRev / 2))}</text>
              <text x="6" y="178" font-size="10" fill="#7d6a72">₹0</text>
              ${barsSvg}
            </svg>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Quick Actions</h3></div>
          <div class="panel-body">
            <div class="qa-grid">
              <button class="qa-btn" id="qa-add-prod"><b>+ Add Product</b><span>Create new jewellery item</span></button>
              <button class="qa-btn" id="qa-rates"><b>Update Metal Rates</b><span>Gold 22K: ${inr(d.current_rate?.gold_22k)}/g</span></button>
              <button class="qa-btn" id="qa-orders"><b>Manage Orders</b><span>${k.pending_orders} pending order(s)</span></button>
              <button class="qa-btn" id="qa-media"><b>Upload Images</b><span>Open media library</span></button>
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Recent Orders</h3>
          <button class="btn btn-sm btn-outline" id="dash-all-orders">View All Orders</button>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Order #</th><th>Customer</th><th>Phone</th><th>Amount</th><th>Payment</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              ${d.recent_orders.length ? d.recent_orders.map(o => `
                <tr>
                  <td><b>${esc(o.order_number)}</b></td>
                  <td>${esc(o.customer_name)}</td>
                  <td>${esc(o.customer_phone)}</td>
                  <td><b>${inr(o.total_amount)}</b></td>
                  <td><span class="badge ${o.payment_status === 'Paid' ? 'b-ok' : 'b-warn'}">${esc(o.payment_status)}</span></td>
                  <td><span class="badge ${o.order_status === 'Delivered' ? 'b-ok' : o.order_status === 'Cancelled' ? 'b-err' : 'b-plum'}">${esc(o.order_status)}</span></td>
                  <td>${esc(fmtDate(o.created_at))}</td>
                </tr>
              `).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--mut);padding:24px">No orders placed yet. Orders from storefront checkout will appear here automatically.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>

      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Recently Added Products</h3></div>
          <div class="tbl-wrap">
            <table class="tbl" style="min-width:420px">
              <thead><tr><th>Item</th><th>Category</th><th>Price</th><th>Stock</th></tr></thead>
              <tbody>
                ${d.recent_products.map(p => `
                  <tr>
                    <td><div style="display:flex;align-items:center;gap:10px"><img class="thumb" src="${esc(imgSrc(p.featured_image))}" alt=""><b>${esc(p.name)}</b></div></td>
                    <td>${esc(p.category_name)}</td>
                    <td>${p.price ? inr(p.price) : '<span style="color:var(--mut)">Rate based</span>'}</td>
                    <td><span class="badge ${p.stock_qty <= 5 ? 'b-warn' : 'b-ok'}">${p.stock_qty}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Best-Selling &amp; Featured Products</h3></div>
          <div class="tbl-wrap">
            <table class="tbl" style="min-width:420px">
              <thead><tr><th>Item</th><th>Sold</th><th>Price</th><th>Status</th></tr></thead>
              <tbody>
                ${d.best_selling.map(p => `
                  <tr>
                    <td><div style="display:flex;align-items:center;gap:10px"><img class="thumb" src="${esc(imgSrc(p.featured_image))}" alt=""><b>${esc(p.name)}</b></div></td>
                    <td><b>${p.sales_count}</b></td>
                    <td>${p.price ? inr(p.price) : '<span style="color:var(--mut)">Manual / ₹0</span>'}</td>
                    <td><span class="badge ${p.is_published ? 'b-ok' : 'b-err'}">${p.is_published ? 'Active' : 'Inactive'}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Recent Admin Activities</h3></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>
              ${(d.recent_activities || []).length ? d.recent_activities.map(a => `
                <tr>
                  <td>${esc(fmtDate(a.created_at))}</td>
                  <td><b>${esc(a.admin_name)}</b></td>
                  <td><span class="badge b-plum">${esc(a.action)}</span></td>
                  <td>${esc(a.details)}</td>
                </tr>
              `).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--mut)">No recent activity recorded yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindOverviewEvents() {
    root.querySelectorAll('[data-days]').forEach(btn => {
      btn.onclick = () => { state.chartDays = Number(btn.dataset.days); loadTabData('overview'); };
    });
    const qaProd = document.getElementById('qa-add-prod');
    if (qaProd) qaProd.onclick = async () => {
      state.tab = 'products';
      await loadTabData('products');
      openProductModal(null);
    };
    const qaRates = document.getElementById('qa-rates');
    if (qaRates) qaRates.onclick = () => switchTab('rates');
    const qaOrders = document.getElementById('qa-orders');
    if (qaOrders) qaOrders.onclick = () => switchTab('orders');
    const qaMedia = document.getElementById('qa-media');
    if (qaMedia) qaMedia.onclick = () => switchTab('media');
    const dashAll = document.getElementById('dash-all-orders');
    if (dashAll) dashAll.onclick = () => switchTab('orders');
  }

  // ---- Products Section ----
  function openProductModal(product) {
    const p = product || {
      name: '', sku: '', barcode: '', description: '', category_id: state.categories[0]?.id || '',
      collection_name: state.collections[0]?.name || '', price: 0, mrp: 0,
      weight_grams: '', net_weight_grams: '', purity: '916 (22K) BIS Hallmarked',
      pricing_mode: 'manual', making_charge_type: 'flat', making_charge_value: 0,
      wastage_pct: 0, stone_charges: 0, discount_amount: 0, gst_pct: 3,
      low_stock_threshold: 2, variants: [], stock_qty: 10,
      is_featured: false, is_published: true, imgs: ['images/product-pending.jpg'], featured_image: 'images/product-pending.jpg'
    };
    let imgs = (p.imgs || []).slice();
    let featured = p.featured_image || imgs[0] || '';
    const variantsStr = (p.variants || []).map(v => `${v.name}:${v.net_weight_grams ?? ''}:${v.price ?? ''}`).join(', ');

    openModal(product ? `Edit Product: ${p.name}` : 'Add New Jewellery Product', `
      <form id="prod-form" class="form-grid">
        <div class="field full">
          <label>Product Name *</label>
          <input name="name" type="text" value="${esc(p.name)}" required>
        </div>
        <div class="field">
          <label>SKU</label>
          <input name="sku" type="text" value="${esc(p.sku)}" placeholder="e.g. GPSMCH004">
        </div>
        <div class="field">
          <label>Barcode / HUID</label>
          <input name="barcode" type="text" value="${esc(p.barcode || '')}" placeholder="Optional barcode">
        </div>
        <div class="field">
          <label>Category *</label>
          <select name="category_id" required>
            ${state.categories.map(c => `<option value="${c.id}" ${Number(p.category_id) === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Collection / Sub-type</label>
          <input name="collection_name" type="text" list="coll-list" value="${esc(p.collection_name)}" placeholder="Earrings, Necklace, Mugappu Chain...">
          <datalist id="coll-list">
            ${state.collections.map(c => `<option value="${esc(c.name)}">`).join('')}
            <option value="Mugappu Chain"><option value="Customized Jewellery">
          </datalist>
        </div>
        <div class="field">
          <label>Purity</label>
          <input name="purity" type="text" value="${esc(p.purity)}" placeholder="916 (22K) BIS Hallmarked">
        </div>
        <div class="field">
          <label>Style (Frontend Visibility Controlled in Products Panel)</label>
          <input name="style" type="text" list="style-list" value="${esc(p.style || p.meta?.style || '')}" placeholder="e.g. Mugappu Chain, Traditional, Bridal...">
          <datalist id="style-list">
            <option value="Mugappu Chain"><option value="Traditional"><option value="Bridal"><option value="Temple"><option value="Daily Wear"><option value="Contemporary"><option value="Antique">
          </datalist>
        </div>
        <div class="field">
          <label>Pricing Mode</label>
          <select name="pricing_mode" id="pf-pricing-mode">
            <option value="manual" ${p.pricing_mode !== 'auto' ? 'selected' : ''}>Manual Fixed Price (Protected from Rate Changes)</option>
            <option value="auto" ${p.pricing_mode === 'auto' ? 'selected' : ''}>Auto Live Gold/Silver Rate + Charges</option>
          </select>
        </div>
        <div class="field">
          <label>Manual Fixed Selling Price (₹)</label>
          <input name="price" type="number" min="0" step="1" value="${Number(p.base_price ?? p.price ?? 0)}">
        </div>
        <div class="field">
          <label>MRP (₹)</label>
          <input name="mrp" type="number" min="0" step="1" value="${Number(p.mrp || 0)}">
        </div>
        <div class="field">
          <label>Gross Weight (grams)</label>
          <input name="weight_grams" type="number" min="0" step="0.01" value="${p.weight_grams ?? ''}">
        </div>
        <div class="field">
          <label>Net Metal Weight (grams)</label>
          <input name="net_weight_grams" type="number" min="0" step="0.01" value="${p.net_weight_grams ?? p.weight_grams ?? ''}">
        </div>
        <div class="field">
          <label>Making Charge Type</label>
          <select name="making_charge_type">
            <option value="flat" ${p.making_charge_type === 'flat' ? 'selected' : ''}>Flat (₹)</option>
            <option value="percent" ${p.making_charge_type === 'percent' ? 'selected' : ''}>Percentage (% of Gold)</option>
            <option value="per_gram" ${p.making_charge_type === 'per_gram' ? 'selected' : ''}>Per Gram (₹/g)</option>
          </select>
        </div>
        <div class="field">
          <label>Making Charge Value</label>
          <input name="making_charge_value" type="number" min="0" step="0.01" value="${Number(p.making_charge_value || 0)}">
        </div>
        <div class="field">
          <label>Wastage (%)</label>
          <input name="wastage_pct" type="number" min="0" step="0.1" value="${Number(p.wastage_pct || 0)}">
        </div>
        <div class="field">
          <label>Stone Charges (₹)</label>
          <input name="stone_charges" type="number" min="0" step="1" value="${Number(p.stone_charges || 0)}">
        </div>
        <div class="field">
          <label>Item Discount (₹)</label>
          <input name="discount_amount" type="number" min="0" step="1" value="${Number(p.discount_amount || 0)}">
        </div>
        <div class="field">
          <label>GST (%)</label>
          <input name="gst_pct" type="number" min="0" step="0.1" value="${Number(p.gst_pct ?? 3)}">
        </div>
        <div class="field">
          <label>Stock Quantity</label>
          <input name="stock_qty" type="number" min="0" step="1" value="${Number(p.stock_qty ?? 10)}">
        </div>
        <div class="field">
          <label>Availability / In Stock (Frontend Visibility Controlled in Products Panel)</label>
          <select name="availability">
            ${['In Stock', 'Out of Stock'].map(av => `<option value="${av}" ${(p.availability || p.meta?.availability || (Number(p.stock_qty ?? 10) > 0 ? 'In Stock' : 'Out of Stock')) === av ? 'selected' : ''}>${av}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Low Stock Alert Threshold</label>
          <input name="low_stock_threshold" type="number" min="0" step="1" value="${Number(p.low_stock_threshold ?? 2)}">
        </div>
        <div class="field full">
          <label>Variants (optional: <code>Size 16:4.5:0, Size 18:5.0:0</code>)</label>
          <input name="variants_text" type="text" value="${esc(variantsStr)}" placeholder="Label:NetWeightGrams:OverridePrice (comma separated)">
        </div>
        <div class="field full">
          <label>Product Description</label>
          <textarea name="description" rows="3">${esc(p.description)}</textarea>
        </div>
        <div class="field full">
          <div class="check-row">
            <label><input type="checkbox" name="is_published" ${p.is_published !== false ? 'checked' : ''}> Published on Storefront</label>
            <label><input type="checkbox" name="is_featured" ${p.is_featured ? 'checked' : ''}> Featured Bestseller on Home Page</label>
          </div>
        </div>
        <div class="field full">
          <label>Product Images (click "Feature" to set main image)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <input type="file" id="pf-upload" accept="image/jpeg,image/png,image/webp,image/gif" multiple style="width:auto">
            <button type="button" class="btn btn-sm btn-outline" id="pf-pick">Pick from Media Library</button>
          </div>
          <div class="img-list" id="pf-imgs"></div>
        </div>
        <div class="full" style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px">
          <button type="button" class="btn btn-outline" id="pf-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum" id="pf-save">${product ? 'Save Changes' : 'Create Product'}</button>
        </div>
      </form>
    `, body => {
      const renderImgs = () => {
        const box = body.querySelector('#pf-imgs');
        box.innerHTML = imgs.map((url, idx) => `
          <div class="img-item ${url === featured ? 'featured' : ''}">
            <img src="${esc(imgSrc(url))}" alt="">
            <div class="img-actions">
              <button type="button" class="set-feat" data-i="${idx}">${url === featured ? '★ Main' : 'Feature'}</button>
              <button type="button" class="del" data-i="${idx}">&times;</button>
            </div>
          </div>
        `).join('');
        box.querySelectorAll('.set-feat').forEach(b => {
          b.onclick = () => { featured = imgs[Number(b.dataset.i)]; renderImgs(); };
        });
        box.querySelectorAll('.del').forEach(b => {
          b.onclick = () => {
            const removed = imgs.splice(Number(b.dataset.i), 1)[0];
            if (featured === removed) featured = imgs[0] || '';
            renderImgs();
          };
        });
      };
      renderImgs();

      body.querySelector('#pf-upload').onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'products');
        for (const f of e.target.files) fd.append('files', f);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          const newUrls = res.files.map(f => f.url);
          imgs = imgs.filter(u => u !== 'images/product-pending.jpg' && u !== 'images/silver-pending.svg');
          imgs.push(...newUrls);
          if (!featured || featured === 'images/product-pending.jpg' || featured === 'images/silver-pending.svg') featured = imgs[0];
          renderImgs();
          toast(`${newUrls.length} image(s) uploaded`);
        } catch (err) {
          toast(err.message, true);
        }
      };

      body.querySelector('#pf-pick').onclick = () => {
        openMediaPicker(url => {
          imgs = imgs.filter(u => u !== 'images/product-pending.jpg' && u !== 'images/silver-pending.svg');
          if (!imgs.includes(url)) imgs.push(url);
          if (!featured || featured === 'images/product-pending.jpg' || featured === 'images/silver-pending.svg') featured = url;
          renderImgs();
        }, 'products');
      };

      body.querySelector('#pf-cancel').onclick = closeModal;
      body.querySelector('#prod-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const btn = body.querySelector('#pf-save');
        btn.disabled = true;
        try {
          const parsedVariants = f.variants_text.value.split(',').map(s => s.trim()).filter(Boolean).map(chunk => {
            const [vName, vWt, vPrice] = chunk.split(':').map(x => x.trim());
            const obj = { name: vName };
            if (vWt && !isNaN(Number(vWt))) obj.net_weight_grams = Number(vWt);
            if (vPrice && Number(vPrice) > 0) obj.price = Number(vPrice);
            return obj;
          });
          const payload = {
            name: f.name.value.trim(),
            sku: f.sku.value.trim(),
            barcode: f.barcode.value.trim(),
            category_id: Number(f.category_id.value),
            collection_name: f.collection_name.value.trim(),
            purity: f.purity.value.trim(),
            pricing_mode: f.pricing_mode.value,
            price: Number(f.price.value || 0),
            mrp: Number(f.mrp.value || 0),
            weight_grams: f.weight_grams.value === '' ? null : Number(f.weight_grams.value),
            net_weight_grams: f.net_weight_grams.value === '' ? null : Number(f.net_weight_grams.value),
            making_charge_type: f.making_charge_type.value,
            making_charge_value: Number(f.making_charge_value.value || 0),
            wastage_pct: Number(f.wastage_pct.value || 0),
            stone_charges: Number(f.stone_charges.value || 0),
            discount_amount: Number(f.discount_amount.value || 0),
            gst_pct: Number(f.gst_pct.value || 3),
            stock_qty: Number(f.stock_qty.value || 0),
            style: f.style.value.trim(),
            availability: f.availability.value,
            low_stock_threshold: Number(f.low_stock_threshold.value || 2),
            variants: parsedVariants,
            description: f.description.value,
            is_published: f.is_published.checked,
            is_featured: f.is_featured.checked,
            images: imgs,
            featured_image: featured || imgs[0] || prodPlaceholder(f.category_id.value, f.purity.value)
          };
          if (product) {
            await api(`/api/admin/products/${product.db_id}`, { method: 'PUT', body: payload });
            toast('Product updated and synced to storefront');
          } else {
            await api('/api/admin/products', { method: 'POST', body: payload });
            toast('Product added and published to storefront');
          }
          closeModal();
          await loadTabData('products');
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      };
    });
  }

  function openBulkEditModal() {
    const ids = [...state.selectedProducts];
    if (!ids.length) return toast('Select products first', true);
    openModal(`Bulk Edit ${ids.length} Selected Product(s)`, `
      <form id="bulk-edit-form" class="form-grid">
        <div class="field full"><p style="font-size:13.5px;color:var(--mut)">Leave any field blank / "No Change" to keep existing values on selected products.</p></div>
        <div class="field">
          <label>Category</label>
          <select name="category_id">
            <option value="">— No Change —</option>
            ${state.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Collection</label>
          <input name="collection_name" type="text" placeholder="Leave blank for no change">
        </div>
        <div class="field">
          <label>Set Fixed Price (₹)</label>
          <input name="price" type="number" min="0" step="1" placeholder="Leave blank for no change">
        </div>
        <div class="field">
          <label>Set MRP (₹)</label>
          <input name="mrp" type="number" min="0" step="1" placeholder="Leave blank for no change">
        </div>
        <div class="field">
          <label>Set Stock Quantity</label>
          <input name="stock_qty" type="number" min="0" step="1" placeholder="Leave blank for no change">
        </div>
        <div class="field">
          <label>Set Availability</label>
          <select name="availability">
            <option value="">— No Change —</option>
            <option value="In Stock">In Stock</option>
            <option value="Out of Stock">Out of Stock</option>
          </select>
        </div>
        <div class="field">
          <label>Set Style</label>
          <input name="style" type="text" placeholder="Leave blank for no change">
        </div>
        <div class="field">
          <label>Active / Published Status</label>
          <select name="is_published">
            <option value="">— No Change —</option>
            <option value="1">Active (Published)</option>
            <option value="0">Inactive (Draft)</option>
          </select>
        </div>
        <div class="field full">
          <label>Featured on Homepage</label>
          <select name="is_featured">
            <option value="">— No Change —</option>
            <option value="1">Yes (Featured)</option>
            <option value="0">No</option>
          </select>
        </div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="be-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">Apply Bulk Update</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#be-cancel').onclick = closeModal;
      body.querySelector('#bulk-edit-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          await api('/api/admin/products/bulk', {
            method: 'PATCH',
            body: {
              ids,
              category_id: f.category_id.value,
              collection_name: f.collection_name.value,
              price: f.price.value,
              mrp: f.mrp.value,
              stock_qty: f.stock_qty.value,
              availability: f.availability.value,
              style: f.style.value.trim(),
              is_published: f.is_published.value,
              is_featured: f.is_featured.value
            }
          });
          state.selectedProducts.clear();
          closeModal();
          toast(`Updated ${ids.length} product(s)`);
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function openManualPriceMatrix() {
    openModal('Manual Product Price & Stock Editor', `
      <div class="notice-gold">
        Automatic rate-based pricing is disabled. Edit fixed prices below manually, or click <b>Apply Existing File Prices</b> to restore reference prices from <code>index.html</code>.
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:12px">
        <button type="button" class="btn btn-sm btn-outline" id="mpm-apply-file">Apply Existing File Prices</button>
      </div>
      <div class="tbl-wrap" style="max-height:52vh;overflow:auto">
        <table class="tbl" style="min-width:560px">
          <thead><tr><th>SKU</th><th>Product</th><th>Price (₹)</th><th>MRP (₹)</th><th>Stock</th></tr></thead>
          <tbody>
            ${state.products.map(p => `
              <tr>
                <td><code>${esc(p.sku || p.id)}</code></td>
                <td><b>${esc(p.name)}</b></td>
                <td><input type="number" min="0" class="mpm-price" data-id="${p.db_id}" value="${Number(p.price || 0)}" style="width:110px"></td>
                <td><input type="number" min="0" class="mpm-mrp" data-id="${p.db_id}" value="${Number(p.mrp || 0)}" style="width:110px"></td>
                <td><input type="number" min="0" class="mpm-stock" data-id="${p.db_id}" value="${Number(p.stock_qty ?? 0)}" style="width:80px"></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:16px">
        <button type="button" class="btn btn-outline" id="mpm-cancel">Close</button>
        <button type="button" class="btn btn-plum" id="mpm-save">Save All Manual Prices</button>
      </div>
    `, body => {
      body.querySelector('#mpm-cancel').onclick = closeModal;
      body.querySelector('#mpm-apply-file').onclick = async () => {
        if (!confirm('Apply reference prices from the original index.html file to p0–p7 & p12?')) return;
        try {
          const res = await api('/api/admin/products/apply-file-prices', { method: 'POST' });
          toast(`Applied file prices to ${res.updated} product(s)`);
          closeModal();
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
      body.querySelector('#mpm-save').onclick = async () => {
        const updates = state.products.map(p => ({
          id: p.db_id,
          price: Number(body.querySelector(`.mpm-price[data-id="${p.db_id}"]`).value || 0),
          mrp: Number(body.querySelector(`.mpm-mrp[data-id="${p.db_id}"]`).value || 0),
          stock_qty: Number(body.querySelector(`.mpm-stock[data-id="${p.db_id}"]`).value || 0)
        }));
        try {
          await api('/api/admin/products/bulk', { method: 'PATCH', body: { updates } });
          toast('Manual product prices saved');
          closeModal();
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  const PDV_FIELDS = [
    ['category', 'Category', 'e.g. Mugappu Chain'],
    ['purity', 'Purity', 'e.g. Polished Gold'],
    ['sku', 'SKU', 'e.g. GPSMCH004'],
    ['weight', 'Approx. Weight', 'e.g. 31.3 g'],
    ['style', 'Style', 'Existing style value'],
    ['stock', 'Stock', 'Existing stock / availability']
  ];
  const DEFAULT_PDV_FLAGS = { category: true, purity: true, sku: true, weight: true, style: false, stock: false };

  function normalizePdvFlags(raw = {}, fallback = DEFAULT_PDV_FLAGS) {
    const r = (raw && typeof raw === 'object') ? raw : {};
    const fb = (fallback && typeof fallback === 'object') ? fallback : DEFAULT_PDV_FLAGS;
    return {
      category: r.category !== undefined ? Boolean(r.category) : Boolean(fb.category ?? true),
      purity: r.purity !== undefined ? Boolean(r.purity) : Boolean(fb.purity ?? true),
      sku: r.sku !== undefined ? Boolean(r.sku) : Boolean(fb.sku ?? true),
      weight: r.weight !== undefined ? Boolean(r.weight) : (r.gram !== undefined ? Boolean(r.gram) : Boolean(fb.weight ?? true)),
      style: r.style !== undefined ? Boolean(r.style) : Boolean(fb.style ?? false),
      stock: r.stock !== undefined ? Boolean(r.stock) : Boolean(fb.stock ?? false)
    };
  }

  function ensurePdvDraft() {
    if (!state.pdvDraft) {
      const src = state.content?.product_detail_visibility || {};
      const base = normalizePdvFlags(src, DEFAULT_PDV_FLAGS);
      const byCat = {};
      const srcByCat = (src.by_category && typeof src.by_category === 'object') ? src.by_category : {};
      Object.entries(srcByCat).forEach(([cid, val]) => {
        byCat[String(cid)] = normalizePdvFlags(val, base);
      });
      (state.categories || []).forEach(c => {
        const cid = String(c.id);
        byCat[cid] = normalizePdvFlags(srcByCat[cid] || byCat[cid] || {}, base);
      });
      state.pdvDraft = { ...base, by_category: byCat };
    }
    return state.pdvDraft;
  }

  function renderProducts() {
    const selCount = state.selectedProducts.size;
    const draft = ensurePdvDraft();
    const cats = state.categories || [];
    if (cats.length && (!state.pdvSelectedCatId || !cats.some(c => String(c.id) === String(state.pdvSelectedCatId)))) {
      state.pdvSelectedCatId = String(cats[0].id);
    }
    const selCatId = String(state.pdvSelectedCatId || '');
    const selCat = cats.find(c => String(c.id) === selCatId) || null;
    const pdv = selCatId ? normalizePdvFlags(draft.by_category?.[selCatId] || {}, draft) : normalizePdvFlags(draft, DEFAULT_PDV_FLAGS);
    const countShown = cfg => PDV_FIELDS.filter(([k]) => Boolean(cfg[k])).length;
    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h3>Category-Wise Product Specification Visibility (Show / Hide)</h3>
          <button class="btn btn-plum btn-sm" id="save-pdv-btn">Save Visibility Settings</button>
        </div>
        <div class="panel-body">
          <p style="font-size:13px;color:var(--mut);margin-bottom:12px">Select a product category below and configure independently which product specifications appear on customer-facing product pages for that category. Hiding a field keeps all stored database product data intact.</p>
          ${cats.length ? `
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;padding:10px 12px;background:#fbf4ea;border:1px solid #e6d5c0;border-radius:8px">
              <label for="pdv-cat-sel" style="font-size:13px;font-weight:600;color:var(--plum);white-space:nowrap">Product Category:</label>
              <select id="pdv-cat-sel" style="max-width:260px;min-width:190px;padding:7px 10px;border:1px solid #d9c2a6;border-radius:6px;background:#fff;color:var(--plum);font-weight:600">
                ${cats.map(c => `<option value="${c.id}" ${String(c.id) === selCatId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
              </select>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                ${cats.map(c => {
                  const cid = String(c.id);
                  const cCfg = normalizePdvFlags(draft.by_category?.[cid] || {}, draft);
                  const active = cid === selCatId;
                  return `<button type="button" class="btn btn-sm ${active ? 'btn-plum' : 'btn-outline'} pdv-cat-pill" data-cid="${cid}" style="padding:5px 10px;font-size:12px">${esc(c.name)} <span class="pdv-pill-cnt" data-cid="${cid}" style="opacity:.85">(${countShown(cCfg)}/${PDV_FIELDS.length})</span></button>`;
                }).join('')}
              </div>
            </div>
          ` : ''}
          ${selCat ? `<div style="font-size:12.5px;color:var(--plum);margin-bottom:10px">Editing specifications for <strong>${esc(selCat.name)}</strong> (${countShown(pdv)} of ${PDV_FIELDS.length} visible)</div>` : ''}
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px">
            ${PDV_FIELDS.map(([k, lbl, ex]) => `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;background:#fbf4ea;border:1px solid #e6d5c0;border-radius:8px;cursor:pointer">
                <span>
                  <b style="display:block;font-size:13.5px;color:var(--plum)">${lbl}</b>
                  <small style="color:var(--mut);font-size:11.5px">${ex}</small>
                </span>
                <span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap">
                  <input type="checkbox" class="pdv-chk" data-k="${k}" ${pdv[k] ? 'checked' : ''} style="width:auto">
                  <span class="badge ${pdv[k] ? 'b-ok' : 'b-warn'} pdv-state" data-k="${k}">${pdv[k] ? 'Show' : 'Hide'}</span>
                </span>
              </label>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>Product Catalog (${state.products.length})</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-outline btn-sm" id="btn-price-matrix">Manual Price Editor</button>
            <a class="btn btn-outline btn-sm" href="/api/admin/products/export/csv">Export CSV</a>
            <button class="btn btn-plum" id="btn-add-prod">+ Add Product</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="notice-gold">
            <b>Hybrid Pricing Supported:</b> Products set to <b>Auto Live Rate</b> recalculate automatically with Gold/Silver rate changes. Products set to <b>Manual Fixed</b> keep their fixed price protected.
          </div>
          ${selCount > 0 ? `
            <div class="bulk-bar">
              <span><b>${selCount}</b> product(s) selected</span>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn btn-sm" id="btn-bulk-edit">Bulk Edit Selected</button>
                <button class="btn btn-sm btn-danger" id="btn-bulk-del">Delete Selected</button>
                <button class="btn btn-sm btn-outline" id="btn-bulk-clear" style="color:#fff;border-color:rgba(255,255,255,.4)">Clear</button>
              </div>
            </div>
          ` : ''}
          <div class="toolbar">
            <input class="grow" id="pf-search" type="text" placeholder="Search by name, SKU, collection..." value="${esc(state.prodFilters.search)}">
            <select id="pf-cat">
              <option value="">All Categories</option>
              ${state.categories.map(c => `<option value="${c.id}" ${String(state.prodFilters.category_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select>
            <select id="pf-status">
              <option value="">All Status</option>
              <option value="published" ${state.prodFilters.status === 'published' ? 'selected' : ''}>Active (Published)</option>
              <option value="draft" ${state.prodFilters.status === 'draft' ? 'selected' : ''}>Inactive (Draft)</option>
            </select>
            <button class="btn btn-outline btn-sm" id="pf-apply">Filter</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th><input type="checkbox" id="pf-select-all" ${state.products.length && selCount === state.products.length ? 'checked' : ''} style="width:auto"></th>
                  <th>Image</th><th>Product</th><th>SKU</th><th>Category</th><th>Weight</th><th>Price / MRP</th><th>Stock</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${state.products.length ? state.products.map(p => `
                  <tr>
                    <td><input type="checkbox" class="prod-chk" data-id="${p.db_id}" ${state.selectedProducts.has(p.db_id) ? 'checked' : ''} style="width:auto"></td>
                    <td><img class="thumb" src="${esc(imgSrc(p.featured_image, /silver/i.test(p.category_name || '') ? '/images/silver-pending.svg' : '/images/product-pending.jpg'))}" alt=""></td>
                    <td>
                      <b>${esc(p.name)}</b>
                      <div style="font-size:12px;color:var(--mut)">${esc(p.collection_name || '—')} ${p.is_featured ? '<span class="badge b-gold">Bestseller</span>' : ''}</div>
                    </td>
                    <td><code>${esc(p.sku || '—')}</code></td>
                    <td>${esc(p.category_name)}</td>
                    <td>${p.weight_grams ? p.weight_grams + ' g' : '—'}</td>
                    <td>
                      <b>${inr(p.price)}</b>
                      <div><span class="badge ${p.pricing_mode === 'auto' ? 'b-gold' : 'b-plum'}" style="font-size:10px">${p.pricing_mode === 'auto' ? 'Auto Rate' : 'Fixed'}</span></div>
                      ${p.mrp > p.price ? `<div style="font-size:12px;color:var(--mut);text-decoration:line-through">${inr(p.mrp)}</div>` : ''}
                    </td>
                    <td><span class="badge ${p.stock_qty <= (p.low_stock_threshold ?? 2) ? 'b-warn' : 'b-ok'}">${p.stock_qty}</span></td>
                    <td>
                      <button class="btn btn-sm ${p.is_published ? 'btn-outline' : 'btn-plum'} toggle-pub" data-id="${p.db_id}">
                        ${p.is_published ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td>
                      <div style="display:flex;gap:5px;flex-wrap:wrap">
                        <button class="btn btn-sm btn-plum edit-prod" data-id="${p.db_id}">Edit</button>
                        <button class="btn btn-sm btn-outline stk-prod" data-id="${p.db_id}">Stock Log</button>
                        <button class="btn btn-sm btn-outline dup-prod" data-id="${p.db_id}">Duplicate</button>
                        <button class="btn btn-sm btn-danger del-prod" data-id="${p.db_id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="10" style="text-align:center;color:var(--mut);padding:28px">No matching products found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindProductsEvents() {
    const pdvCatSel = document.getElementById('pdv-cat-sel');
    if (pdvCatSel) {
      pdvCatSel.onchange = () => {
        state.pdvSelectedCatId = String(pdvCatSel.value || '');
        render();
      };
    }
    root.querySelectorAll('.pdv-cat-pill').forEach(btn => {
      btn.onclick = () => {
        state.pdvSelectedCatId = String(btn.dataset.cid || '');
        render();
      };
    });
    root.querySelectorAll('.pdv-chk').forEach(chk => {
      chk.onchange = () => {
        const k = chk.dataset.k;
        const b = root.querySelector(`.pdv-state[data-k="${k}"]`);
        if (b) {
          b.textContent = chk.checked ? 'Show' : 'Hide';
          b.className = `badge ${chk.checked ? 'b-ok' : 'b-warn'} pdv-state`;
        }
        const draft = ensurePdvDraft();
        const cid = String(state.pdvSelectedCatId || '');
        if (cid) {
          draft.by_category = draft.by_category || {};
          draft.by_category[cid] = normalizePdvFlags({ ...(draft.by_category[cid] || {}), [k]: chk.checked }, draft);
          const cntEl = root.querySelector(`.pdv-pill-cnt[data-cid="${cid}"]`);
          if (cntEl) {
            const shown = PDV_FIELDS.filter(([fk]) => Boolean(draft.by_category[cid][fk])).length;
            cntEl.textContent = `(${shown}/${PDV_FIELDS.length})`;
          }
        } else {
          draft[k] = chk.checked;
        }
      };
    });
    const savePdv = document.getElementById('save-pdv-btn');
    if (savePdv) {
      savePdv.onclick = async () => {
        const draft = ensurePdvDraft();
        const cid = String(state.pdvSelectedCatId || '');
        if (cid) {
          draft.by_category = draft.by_category || {};
          const curCatCfg = { ...(draft.by_category[cid] || {}) };
          root.querySelectorAll('.pdv-chk').forEach(chk => { curCatCfg[chk.dataset.k] = chk.checked; });
          draft.by_category[cid] = normalizePdvFlags(curCatCfg, draft);
        } else {
          root.querySelectorAll('.pdv-chk').forEach(chk => { draft[chk.dataset.k] = chk.checked; });
        }
        try {
          const res = await api('/api/admin/content', { method: 'PUT', body: { product_detail_visibility: draft } });
          state.content = res.content;
          state.pdvDraft = null;
          toast('Category specification visibility settings saved');
          render();
        } catch (err) { toast(err.message, true); }
      };
    }
    document.getElementById('btn-add-prod').onclick = () => openProductModal(null);
    document.getElementById('btn-price-matrix').onclick = openManualPriceMatrix;
    const selAll = document.getElementById('pf-select-all');
    if (selAll) {
      selAll.onchange = () => {
        if (selAll.checked) state.products.forEach(p => state.selectedProducts.add(p.db_id));
        else state.selectedProducts.clear();
        render();
      };
    }
    root.querySelectorAll('.prod-chk').forEach(chk => {
      chk.onchange = () => {
        const id = Number(chk.dataset.id);
        if (chk.checked) state.selectedProducts.add(id);
        else state.selectedProducts.delete(id);
        render();
      };
    });
    const bEdit = document.getElementById('btn-bulk-edit');
    if (bEdit) bEdit.onclick = openBulkEditModal;
    const bClear = document.getElementById('btn-bulk-clear');
    if (bClear) bClear.onclick = () => { state.selectedProducts.clear(); render(); };
    const bDel = document.getElementById('btn-bulk-del');
    if (bDel) {
      bDel.onclick = async () => {
        const ids = [...state.selectedProducts];
        if (!confirm(`Permanently delete ${ids.length} selected product(s)?`)) return;
        try {
          await api('/api/admin/products/bulk', { method: 'PATCH', body: { ids, action: 'delete' } });
          state.selectedProducts.clear();
          toast(`Deleted ${ids.length} product(s)`);
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    }

    const apply = () => {
      state.prodFilters.search = document.getElementById('pf-search').value.trim();
      state.prodFilters.category_id = document.getElementById('pf-cat').value;
      state.prodFilters.status = document.getElementById('pf-status').value;
      loadTabData('products');
    };
    document.getElementById('pf-apply').onclick = apply;
    document.getElementById('pf-search').onkeydown = e => { if (e.key === 'Enter') apply(); };
    document.getElementById('pf-cat').onchange = apply;
    document.getElementById('pf-status').onchange = apply;

    root.querySelectorAll('.edit-prod').forEach(b => {
      b.onclick = () => {
        const p = state.products.find(x => x.db_id === Number(b.dataset.id));
        if (p) openProductModal(p);
      };
    });
    root.querySelectorAll('.stk-prod').forEach(b => {
      b.onclick = async () => {
        try {
          const res = await api(`/api/admin/products/${b.dataset.id}/stock-movements`);
          const p = res.product;
          openModal(`Stock Log — ${p.name}`, `
            <p style="margin-bottom:10px">Current Stock: <b>${p.stock_qty}</b> (Low threshold: ${p.low_stock_threshold ?? 2})</p>
            <form id="stk-adj-form" class="toolbar" style="margin-bottom:14px">
              <input name="delta" type="number" placeholder="Adjustment (+5 or -2)" required style="width:180px">
              <input name="reason" type="text" class="grow" placeholder="Reason (e.g. New Stock Arrived / Audit)">
              <button type="submit" class="btn btn-plum btn-sm">Apply</button>
            </form>
            <div class="tbl-wrap" style="max-height:42vh;overflow:auto">
              <table class="tbl"><thead><tr><th>When</th><th>Change</th><th>Before → After</th><th>Reason</th><th>By</th></tr></thead>
              <tbody>
                ${(res.movements || []).map(m => `
                  <tr>
                    <td>${esc(fmtDate(m.created_at))}</td>
                    <td><span class="badge ${m.change_qty >= 0 ? 'b-ok' : 'b-warn'}">${m.change_qty >= 0 ? '+' + m.change_qty : m.change_qty}</span></td>
                    <td>${m.previous_qty} → <b>${m.new_qty}</b></td>
                    <td>${esc(m.reason)}</td>
                    <td>${esc(m.created_by || 'System')}</td>
                  </tr>
                `).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut)">No stock movements recorded yet.</td></tr>'}
              </tbody></table>
            </div>
          `, body => {
            body.querySelector('#stk-adj-form').onsubmit = async ev => {
              ev.preventDefault();
              try {
                await api(`/api/admin/products/${p.db_id}/stock-adjust`, {
                  method: 'POST',
                  body: { delta: Number(ev.target.delta.value), reason: ev.target.reason.value.trim() || 'manual_adjustment' }
                });
                toast('Stock adjusted');
                closeModal();
                await loadTabData('products');
              } catch (err) { toast(err.message, true); }
            };
          });
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.dup-prod').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/products/${b.dataset.id}/duplicate`, { method: 'POST' });
          toast('Product duplicated (saved as Inactive draft)');
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.toggle-pub').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/products/${b.dataset.id}/publish`, { method: 'PATCH' });
          toast('Product status updated');
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.del-prod').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this product permanently?')) return;
        try {
          await api(`/api/admin/products/${b.dataset.id}`, { method: 'DELETE' });
          toast('Product deleted');
          await loadTabData('products');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Categories Section ----
  function openCategoryModal(cat) {
    const c = cat || { name: '', description: '', banner_image: 'images/i5.jpg', display_order: state.categories.length + 1, is_active: true };
    let bannerImg = c.banner_image || 'images/i5.jpg';
    const rootPdv = state.content?.product_detail_visibility || {};
    const basePdv = normalizePdvFlags(rootPdv, DEFAULT_PDV_FLAGS);
    const catPdv = (cat && cat.id != null && rootPdv.by_category && rootPdv.by_category[String(cat.id)])
      ? normalizePdvFlags(rootPdv.by_category[String(cat.id)], basePdv)
      : basePdv;

    openModal(cat ? `Edit Category: ${c.name}` : 'Add New Category', `
      <form id="cat-form" class="form-grid">
        <div class="field">
          <label>Category Name *</label>
          <input name="name" type="text" value="${esc(c.name)}" required>
        </div>
        <div class="field">
          <label>Display Order</label>
          <input name="display_order" type="number" min="0" value="${Number(c.display_order || 0)}">
        </div>
        <div class="field full">
          <label>Description</label>
          <textarea name="description" rows="2">${esc(c.description)}</textarea>
        </div>
        <div class="field full">
          <label>Category Banner Image</label>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <img id="cf-preview" class="thumb" style="width:84px;height:84px" src="${esc(imgSrc(bannerImg))}" alt="">
            <input type="file" id="cf-upload" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto">
            <button type="button" class="btn btn-sm btn-outline" id="cf-pick">Pick from Library</button>
          </div>
        </div>
        <div class="field full">
          <div class="check-row">
            <label><input type="checkbox" name="is_active" ${c.is_active !== false ? 'checked' : ''}> Active on Website</label>
          </div>
        </div>
        <div class="field full">
          <label>Product Specification Visibility on Frontend (Show / Hide)</label>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;padding:10px;background:#fbf4ea;border:1px solid #e6d5c0;border-radius:8px">
            ${PDV_FIELDS.map(([k, lbl]) => `
              <label style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;background:#fff;border:1px solid #eadbc8;border-radius:6px;cursor:pointer;font-size:13px">
                <span style="color:var(--plum);font-weight:500">${lbl}</span>
                <input type="checkbox" class="cat-pdv-chk" data-k="${k}" ${catPdv[k] ? 'checked' : ''} style="width:auto">
              </label>
            `).join('')}
          </div>
        </div>
        <div class="full" style="display:flex;gap:10px;justify-content:flex-end">
          <button type="button" class="btn btn-outline" id="cf-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${cat ? 'Save Category' : 'Create Category'}</button>
        </div>
      </form>
    `, body => {
      const updatePrev = url => { bannerImg = url; body.querySelector('#cf-preview').src = imgSrc(url); };
      body.querySelector('#cf-upload').onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'categories');
        fd.append('files', e.target.files[0]);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          updatePrev(res.files[0].url);
          toast('Banner uploaded');
        } catch (err) { toast(err.message, true); }
      };
      body.querySelector('#cf-pick').onclick = () => openMediaPicker(updatePrev, 'categories');
      body.querySelector('#cf-cancel').onclick = closeModal;
      body.querySelector('#cat-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const specVisibility = {};
          body.querySelectorAll('.cat-pdv-chk').forEach(chk => { specVisibility[chk.dataset.k] = chk.checked; });
          const payload = {
            name: f.name.value.trim(),
            description: f.description.value.trim(),
            display_order: Number(f.display_order.value || 0),
            banner_image: bannerImg,
            is_active: f.is_active.checked,
            spec_visibility: specVisibility
          };
          const res = cat
            ? await api(`/api/admin/categories/${cat.id}`, { method: 'PUT', body: payload })
            : await api('/api/admin/categories', { method: 'POST', body: payload });
          if (res && res.product_detail_visibility) {
            state.content = state.content || {};
            state.content.product_detail_visibility = res.product_detail_visibility;
            state.pdvDraft = null;
          }
          toast('Category saved');
          closeModal();
          await loadTabData('categories');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function renderCategories() {
    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Categories (${state.categories.length})</h2>
          <button class="btn btn-plum" id="btn-add-cat">+ Add Category</button>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Order</th><th>Banner</th><th>Category Name</th><th>Description</th><th>Products</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.categories.map((c, idx) => `
                <tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:4px">
                      <b>${c.display_order}</b>
                      <button class="btn btn-sm btn-outline cat-move" data-i="${idx}" data-d="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                      <button class="btn btn-sm btn-outline cat-move" data-i="${idx}" data-d="1" ${idx === state.categories.length - 1 ? 'disabled' : ''}>&darr;</button>
                    </div>
                  </td>
                  <td><img class="thumb" src="${esc(imgSrc(c.banner_image))}" alt=""></td>
                  <td><b>${esc(c.name)}</b></td>
                  <td>${esc(c.description || '—')}</td>
                  <td>${c.product_count}</td>
                  <td><span class="badge ${c.is_active ? 'b-ok' : 'b-err'}">${c.is_active ? 'Enabled' : 'Disabled'}</span></td>
                  <td>
                    <div style="display:flex;gap:6px">
                      <button class="btn btn-sm btn-plum edit-cat" data-id="${c.id}">Edit</button>
                      <button class="btn btn-sm btn-danger del-cat" data-id="${c.id}">Delete</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Jewellery Collections / Sub-categories</h3></div>
        <div class="panel-body">
          <form id="coll-add-form" class="toolbar">
            <input class="grow" name="name" type="text" placeholder="Add new collection (e.g. Bridal Sets, Bracelets)" required>
            <button class="btn btn-plum" type="submit">+ Add Collection</button>
          </form>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${state.collections.map(c => `
              <span class="badge b-plum" style="padding:7px 12px;font-size:13px">
                ${esc(c.name)}
                <button type="button" class="del-coll" data-id="${c.id}" style="background:none;border:0;color:var(--err);cursor:pointer;font-weight:700;margin-left:6px">&times;</button>
              </span>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function bindCategoriesEvents() {
    document.getElementById('btn-add-cat').onclick = () => openCategoryModal(null);
    root.querySelectorAll('.edit-cat').forEach(b => {
      b.onclick = () => openCategoryModal(state.categories.find(c => c.id === Number(b.dataset.id)));
    });
    root.querySelectorAll('.del-cat').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this category?')) return;
        try {
          await api(`/api/admin/categories/${b.dataset.id}`, { method: 'DELETE' });
          toast('Category deleted');
          await loadTabData('categories');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.cat-move').forEach(b => {
      b.onclick = async () => {
        const i = Number(b.dataset.i);
        const d = Number(b.dataset.d);
        const arr = state.categories.slice();
        const [item] = arr.splice(i, 1);
        arr.splice(i + d, 0, item);
        try {
          await api('/api/admin/categories/reorder', { method: 'PATCH', body: { ordered_ids: arr.map(x => x.id) } });
          toast('Category order updated');
          await loadTabData('categories');
        } catch (err) { toast(err.message, true); }
      };
    });
    document.getElementById('coll-add-form').onsubmit = async e => {
      e.preventDefault();
      try {
        await api('/api/admin/collections', { method: 'POST', body: { name: e.target.name.value.trim() } });
        toast('Collection added');
        await loadTabData('categories');
      } catch (err) { toast(err.message, true); }
    };
    root.querySelectorAll('.del-coll').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/collections/${b.dataset.id}`, { method: 'DELETE' });
          toast('Collection removed');
          await loadTabData('categories');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Rates Section ----
  function rateImageSrc(rc) {
    const isSil = rc && (rc.price_type === 'Silver' || /silver/i.test(rc.category_name || ''));
    const raw = String(rc?.image_url || '').trim();
    if (isSil) {
      if (!raw || /coin-gold|product-pending/i.test(raw)) return '/images/coin-silver.png';
      return imgSrc(raw, '/images/coin-silver.png');
    }
    if (rc?.price_type === 'Gold' && /coin-silver|silver-pending/i.test(raw)) return '/images/coin-gold.png';
    return imgSrc(raw, isSil ? '/images/coin-silver.png' : '/images/coin-gold.png');
  }

  function openRateCategoryModal(rc) {
    const isEdit = !!rc;
    const item = rc || { category_name: '', price_type: 'Gold', price_per_gram: '', status: 'Active', display_order: (state.rates.categories || []).length + 1, image_url: '/images/coin-gold.png' };
    let currentImg = rateImageSrc(item);
    let hasCustomImg = isEdit && item.image_url && !/coin-gold\.png$|coin-silver\.png$/i.test(item.image_url);

    openModal(isEdit ? `Edit Rate Category: ${item.category_name}` : 'Add New Rate', `
      <form id="rc-form" class="form-grid">
        <div class="field full">
          <label>Category Name *</label>
          <input name="category_name" type="text" value="${esc(item.category_name)}" placeholder="e.g. GOLD 22 KT / 1g or SILVER / 1g" required>
        </div>
        <div class="field">
          <label>Price Type *</label>
          <select name="price_type" id="rc-type-sel" required>
            <option value="Gold" ${item.price_type === 'Gold' ? 'selected' : ''}>Gold</option>
            <option value="Silver" ${item.price_type === 'Silver' ? 'selected' : ''}>Silver</option>
            <option value="Custom" ${item.price_type === 'Custom' ? 'selected' : ''}>Custom</option>
          </select>
        </div>
        <div class="field">
          <label>Price Per Gram (₹) *</label>
          <input name="price_per_gram" type="number" step="0.01" min="0.01" value="${item.price_per_gram || ''}" placeholder="e.g. 11770" required>
        </div>
        <div class="field">
          <label>Display Status *</label>
          <select name="status" required>
            <option value="Active" ${item.status !== 'Inactive' ? 'selected' : ''}>Active (Shown on Website)</option>
            <option value="Inactive" ${item.status === 'Inactive' ? 'selected' : ''}>Inactive (Hidden)</option>
          </select>
        </div>
        <div class="field">
          <label>Display Order</label>
          <input name="display_order" type="number" min="0" value="${Number(item.display_order || 1)}">
        </div>
        <div class="field full">
          <label>Coin / Bullion Image (Gold and Silver mapped separately)</label>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
            <img id="rc-img-prev" class="thumb" style="width:52px;height:52px;border-radius:50%;object-fit:cover;background:#faf4ea;border:1px solid #d9c3a8" src="${esc(currentImg)}" alt="">
            <input type="file" id="rc-img-up" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto">
            <button type="button" class="btn btn-sm btn-outline" id="rc-img-pick">Pick from Library</button>
            <button type="button" class="btn btn-sm btn-outline" id="rc-img-reset">Use Default Icon</button>
          </div>
        </div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
          <button type="button" class="btn btn-outline" id="rc-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum" id="rc-save">${isEdit ? 'Save Changes' : 'Save New Rate'}</button>
        </div>
      </form>
    `, body => {
      const setImg = (url, custom = true) => {
        currentImg = url;
        hasCustomImg = custom;
        body.querySelector('#rc-img-prev').src = imgSrc(url, '/images/coin-silver.png');
      };
      body.querySelector('#rc-type-sel').onchange = e => {
        if (!hasCustomImg) {
          setImg(e.target.value === 'Silver' ? '/images/coin-silver.png' : '/images/coin-gold.png', false);
        }
      };
      body.querySelector('#rc-img-reset').onclick = () => {
        const tp = body.querySelector('#rc-type-sel').value;
        setImg(tp === 'Silver' ? '/images/coin-silver.png' : '/images/coin-gold.png', false);
      };
      body.querySelector('#rc-img-up').onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'rates');
        fd.append('files', e.target.files[0]);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          setImg(res.files[0].url, true);
          toast('Rate image uploaded');
        } catch (err) { toast(err.message, true); }
      };
      body.querySelector('#rc-img-pick').onclick = () => openMediaPicker(url => setImg(url, true), 'all');
      body.querySelector('#rc-cancel').onclick = closeModal;
      body.querySelector('#rc-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const btn = body.querySelector('#rc-save');
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          const payload = {
            category_name: f.category_name.value.trim(),
            price_type: f.price_type.value,
            price_per_gram: Number(f.price_per_gram.value),
            status: f.status.value,
            display_order: Number(f.display_order.value || 0),
            image_url: currentImg
          };
          if (isEdit) {
            await api(`/api/admin/rates/${item.id}`, { method: 'PUT', body: payload });
            toast(`Updated "${payload.category_name}" rate`);
          } else {
            await api('/api/admin/rates', { method: 'POST', body: payload });
            toast(`Added "${payload.category_name}" rate`);
          }
          closeModal();
          await loadTabData('rates');
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = isEdit ? 'Save Changes' : 'Save New Rate';
        }
      };
    });
  }

  function renderRates() {
    const cats = state.rates.categories || [];
    const cfg = state.rates.config || {};
    const hist = state.rates.history || [];

    return `
      <div class="notice-gold" style="${cfg.manual_override ? 'border-left:4px solid #a61d14' : ''}">
        <b>${cfg.manual_override ? 'Admin Rate Override Active:' : 'Live Storefront Rate Sync:'}</b>
        ${cfg.manual_override
          ? 'Manually saved rates are treated honestly on the website as admin-updated rates and stay locked against auto-sync until you disable override.'
          : 'Published active categories sync dynamically to the storefront rate dropdown. Manually saved rates never affect manual fixed-price jewellery.'}
        ${cfg.manual_override ? ' <button type="button" class="btn btn-sm btn-plum" id="btn-disable-override" style="margin-left:8px">Disable Manual Override &amp; Resume Auto-Sync</button>' : ''}
      </div>

      <div class="rate-cards">
        ${cats.filter(c => c.status === 'Active').map(c => `
          <div class="rate-box" style="display:flex;align-items:center;gap:12px">
            <img src="${esc(rateImageSrc(c))}" alt="${esc(c.category_name)}" style="width:42px;height:42px;object-fit:contain;border-radius:50%;flex-shrink:0">
            <div>
              <span>${esc(c.category_name)}</span>
              <b>${inr(c.price_per_gram)}</b>
              <small style="display:block;font-size:11px;color:var(--mut);margin-top:2px">${esc(c.price_type)} &middot; ${c.source === 'api' ? 'Live API' : 'Admin Updated'}</small>
            </div>
          </div>
        `).join('') || '<div class="rate-box"><span>No Active Rates</span><b>—</b></div>'}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>Gold &amp; Silver Rate Management (${cats.length})</h2>
          <button type="button" class="btn btn-plum" id="btn-add-rate">+ Add New Rate</button>
        </div>
        <div class="panel-body">
          <div class="tbl-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Icon</th>
                  <th>Category Name</th>
                  <th>Type</th>
                  <th>Price Per Gram (₹)</th>
                  <th>Display Status</th>
                  <th>Last Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${cats.length ? cats.map((c, idx) => `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:4px">
                        <b>${c.display_order}</b>
                        <button type="button" class="btn btn-sm btn-outline rc-move" data-i="${idx}" data-d="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                        <button type="button" class="btn btn-sm btn-outline rc-move" data-i="${idx}" data-d="1" ${idx === cats.length - 1 ? 'disabled' : ''}>&darr;</button>
                      </div>
                    </td>
                    <td><img src="${esc(rateImageSrc(c))}" alt="" style="width:34px;height:34px;object-fit:contain;border-radius:50%"></td>
                    <td><b>${esc(c.category_name)}</b></td>
                    <td><span class="badge ${c.price_type === 'Silver' ? 'b-plum' : c.price_type === 'Custom' ? 'b-warn' : 'b-gold'}">${esc(c.price_type)}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;align-items:center">
                        <input type="number" step="0.01" min="0.01" class="rc-price-inp" data-id="${c.id}" value="${Number(c.price_per_gram)}" style="width:125px">
                        <button type="button" class="btn btn-sm btn-plum rc-quick-save" data-id="${c.id}">Save</button>
                      </div>
                    </td>
                    <td>
                      <button type="button" class="btn btn-sm ${c.status === 'Active' ? 'btn-outline' : 'btn-plum'} rc-toggle" data-id="${c.id}">
                        ${c.status === 'Active' ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td style="font-size:12.5px">
                      ${esc(fmtDate(c.updated_at))}
                      <div style="font-size:11px;color:var(--mut)">${c.source === 'api' ? 'Live Market API' : 'Admin Updated'} (${esc(c.updated_by || 'System')})</div>
                    </td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button type="button" class="btn btn-sm btn-outline rc-edit" data-id="${c.id}">Edit</button>
                        <button type="button" class="btn btn-sm btn-danger rc-del" data-id="${c.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--mut);padding:24px">No rate categories configured. Click "+ Add New Rate" to add one.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Live Market API Integration Config</h3>
          <span class="badge ${cfg.api_enabled ? 'b-ok' : 'b-err'}">${cfg.api_enabled ? 'API Enabled' : 'Manual Only'}</span>
        </div>
        <div class="panel-body">
          ${cfg.last_api_error ? `<div class="alert-err">${esc(cfg.last_api_error)}</div>` : ''}
          <form id="api-rate-form" class="form-grid">
            <div class="field full">
              <div class="check-row">
                <label><input type="checkbox" name="api_enabled" ${cfg.api_enabled ? 'checked' : ''}> Enable Live Market API Integration</label>
                <label><input type="checkbox" name="auto_sync" ${cfg.auto_sync ? 'checked' : ''}> Auto-sync in Background</label>
              </div>
            </div>
            <div class="field">
              <label>Gold Retail Uplift (%)</label>
              <input name="gold_uplift_pct" type="number" step="0.1" value="${cfg.gold_uplift_pct ?? 15.3}">
            </div>
            <div class="field">
              <label>Silver Retail Uplift (%)</label>
              <input name="silver_uplift_pct" type="number" step="0.1" value="${cfg.silver_uplift_pct ?? 18.6}">
            </div>
            <div class="field full">
              <label>Active API Sources</label>
              <input name="provider" type="text" value="${esc(cfg.provider || 'gold-api + fawazahmed0-currency-api')}">
            </div>
            <div class="full" style="display:flex;gap:10px;flex-wrap:wrap">
              <button type="submit" class="btn btn-outline">Save API Settings</button>
              <button type="button" class="btn btn-plum" id="btn-sync-rates">Sync Live Spot Rate Now</button>
            </div>
          </form>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Rate History</h3></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Updated At</th><th>22K Gold</th><th>18K Gold</th><th>Silver</th><th>Source</th><th>Updated By</th><th>Notes</th></tr></thead>
            <tbody>
              ${hist.map(h => `
                <tr>
                  <td>${esc(fmtDate(h.updated_at))}</td>
                  <td><b>${inr(h.gold_22k)}</b></td>
                  <td>${inr(h.gold_18k)}</td>
                  <td>${inr(h.silver_1g)}</td>
                  <td><span class="badge ${h.source === 'api' ? 'b-ok' : 'b-plum'}">${h.source === 'api' ? 'LIVE API' : 'ADMIN'}</span></td>
                  <td>${esc(h.updated_by)}</td>
                  <td>${esc(h.notes)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindRatesEvents() {
    document.getElementById('btn-add-rate').onclick = () => openRateCategoryModal(null);

    root.querySelectorAll('.rc-quick-save').forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.id);
        const inp = root.querySelector(`.rc-price-inp[data-id="${id}"]`);
        const val = Number(inp?.value);
        if (!Number.isFinite(val) || val <= 0) return toast('Enter a valid positive price per gram', true);
        btn.disabled = true;
        btn.textContent = 'Saving...';
        try {
          await api(`/api/admin/rates/${id}`, { method: 'PATCH', body: { price_per_gram: val } });
          toast('Rate saved and synced to website dropdown!');
          await loadTabData('rates');
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
          btn.textContent = 'Save';
        }
      };
    });

    root.querySelectorAll('.rc-toggle').forEach(btn => {
      btn.onclick = async () => {
        const id = Number(btn.dataset.id);
        const cur = (state.rates.categories || []).find(c => c.id === id);
        if (!cur) return;
        const nextStatus = cur.status === 'Active' ? 'Inactive' : 'Active';
        btn.disabled = true;
        try {
          await api(`/api/admin/rates/${id}`, { method: 'PATCH', body: { status: nextStatus } });
          toast(`"${cur.category_name}" marked ${nextStatus}`);
          await loadTabData('rates');
        } catch (err) {
          toast(err.message, true);
          btn.disabled = false;
        }
      };
    });

    root.querySelectorAll('.rc-edit').forEach(btn => {
      btn.onclick = () => {
        const rc = (state.rates.categories || []).find(c => c.id === Number(btn.dataset.id));
        if (rc) openRateCategoryModal(rc);
      };
    });

    root.querySelectorAll('.rc-del').forEach(btn => {
      btn.onclick = async () => {
        const rc = (state.rates.categories || []).find(c => c.id === Number(btn.dataset.id));
        if (!rc || !confirm(`Delete rate category "${rc.category_name}" permanently?`)) return;
        try {
          await api(`/api/admin/rates/${rc.id}`, { method: 'DELETE' });
          toast(`Deleted "${rc.category_name}"`);
          await loadTabData('rates');
        } catch (err) { toast(err.message, true); }
      };
    });

    root.querySelectorAll('.rc-move').forEach(btn => {
      btn.onclick = async () => {
        const i = Number(btn.dataset.i);
        const d = Number(btn.dataset.d);
        const arr = (state.rates.categories || []).slice();
        const [moved] = arr.splice(i, 1);
        arr.splice(i + d, 0, moved);
        try {
          await api('/api/admin/rates/reorder', { method: 'PATCH', body: { ordered_ids: arr.map(x => x.id) } });
          toast('Display order updated');
          await loadTabData('rates');
        } catch (err) { toast(err.message, true); }
      };
    });

    document.getElementById('api-rate-form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('/api/admin/rates/api-config', {
          method: 'POST',
          body: {
            api_enabled: f.api_enabled.checked,
            auto_sync: f.auto_sync.checked,
            gold_uplift_pct: Number(f.gold_uplift_pct.value),
            silver_uplift_pct: Number(f.silver_uplift_pct.value),
            provider: f.provider.value.trim()
          }
        });
        toast('Rate API configuration saved');
        await loadTabData('rates');
      } catch (err) { toast(err.message, true); }
    };

    document.getElementById('btn-sync-rates').onclick = async e => {
      e.target.disabled = true;
      e.target.textContent = 'Syncing...';
      try {
        await api('/api/admin/rates/sync', { method: 'POST' });
        toast('Live market spot rate synced!');
        await loadTabData('rates');
      } catch (err) {
        toast(err.message, true);
        await loadTabData('rates');
      }
    };

    const disOvr = document.getElementById('btn-disable-override');
    if (disOvr) {
      disOvr.onclick = async () => {
        try {
          await api('/api/admin/rates/api-config', { method: 'POST', body: { manual_override: false } });
          toast('Manual override disabled. Background API sync resumed.');
          await loadTabData('rates');
        } catch (err) { toast(err.message, true); }
      };
    }
  }

  async function openInvoiceModal(orderId) {
    try {
      const { order } = await api(`/api/admin/orders/${orderId}`);
      openModal(`Invoice — ${order.order_number}`, `
        <div class="invoice-print-area">
          <div class="invoice-sheet">
            <div class="invoice-top">
              <div>
                <img src="/images/logo.png" alt="Shree Devi Jewellers">
                <p style="font-size:12.5px;color:var(--mut);margin-top:6px">1076, Cross Cut Road, Gandhipuram, Coimbatore – 641012<br>+91 98431 44252 &middot; shreedevijewellers@gmail.com</p>
              </div>
              <div style="text-align:right">
                <h2 style="color:var(--plum);letter-spacing:.08em">INVOICE</h2>
                <p><b>Order #:</b> ${esc(order.order_number)}</p>
                <p><b>Date:</b> ${esc(fmtDate(order.created_at))}</p>
                <p><b>Status:</b> ${esc(order.order_status)} &middot; <b>Payment:</b> ${esc(order.payment_status)}</p>
              </div>
            </div>
            <div style="margin-bottom:16px">
              <h4 style="color:var(--plum);margin-bottom:4px">Billed To</h4>
              <p><b>${esc(order.customer_name)}</b> (${esc(order.customer_phone)})</p>
              ${order.customer_email ? `<p>${esc(order.customer_email)}</p>` : ''}
              <p style="font-size:13.5px;color:var(--mut)">${esc(order.shipping_address)}</p>
            </div>
            <table class="tbl" style="min-width:100%;margin-bottom:18px">
              <thead><tr><th>#</th><th>Jewellery Item</th><th>SKU</th><th>Unit Price</th><th>Qty</th><th>Amount</th></tr></thead>
              <tbody>
                ${order.items.map((it, idx) => `
                  <tr>
                    <td>${idx + 1}</td>
                    <td><b>${esc(it.product_name)}</b></td>
                    <td>${esc(it.sku || '—')}</td>
                    <td>${inr(it.unit_price)}</td>
                    <td>${it.quantity}</td>
                    <td><b>${inr(it.line_total)}</b></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            <div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px">
              <div style="font-size:12.5px;color:var(--mut)">
                Payment Method: <b>${esc(order.payment_method)}</b>${order.razorpay_payment_id ? `<br>Transaction ID: <code>${esc(order.razorpay_payment_id)}</code>` : ''}<br>
                Thank you for choosing Shree Devi Jewellers — Since 2003.
              </div>
              <div style="text-align:right">
                <div style="font-size:13px;color:var(--mut)">Grand Total</div>
                <div style="font-size:24px;font-weight:700;color:var(--plum);font-family:Jost,sans-serif">${inr(order.total_amount)}</div>
              </div>
            </div>
          </div>
        </div>
        <div class="no-print" style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px;flex-wrap:wrap">
          <a class="btn btn-outline" href="/api/admin/orders/${order.id}/invoice.pdf?download=1" target="_blank" rel="noopener">Download PDF Invoice</a>
          <a class="btn btn-outline" href="/api/admin/orders/${order.id}/packing-slip.pdf?download=1" target="_blank" rel="noopener">Packing Slip PDF</a>
          <button type="button" class="btn btn-outline" id="inv-close">Close</button>
          <button type="button" class="btn btn-plum" id="inv-print">Print View</button>
        </div>
      `, body => {
        body.querySelector('#inv-close').onclick = closeModal;
        body.querySelector('#inv-print').onclick = () => window.print();
      });
    } catch (err) { toast(err.message, true); }
  }

  // ---- Orders Section ----
  async function openOrderModal(orderId) {
    try {
      const { order, customer } = await api(`/api/admin/orders/${orderId}`);
      const allOrderStatuses = ['New', 'Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded'];
      const allPayStatuses = ['Pending', 'Paid', 'Failed', 'Partially Refunded', 'Refunded'];
      openModal(`Order ${order.order_number} ${order.invoice_number ? '(' + order.invoice_number + ')' : ''}`, `
        <div class="two-col" style="margin-bottom:18px">
          <div style="background:var(--cream-soft);padding:14px;border-radius:8px;border:1px solid var(--border)">
            <h4 style="color:var(--plum);margin-bottom:6px">Customer Details</h4>
            <p><b>${esc(order.customer_name)}</b></p>
            <p>Phone: ${esc(order.customer_phone)}</p>
            ${order.customer_email ? `<p>Email: ${esc(order.customer_email)}</p>` : ''}
            <p style="margin-top:6px;font-size:13.5px;color:var(--mut)">Address: ${esc(order.shipping_address)}</p>
          </div>
          <div style="background:var(--cream-soft);padding:14px;border-radius:8px;border:1px solid var(--border)">
            <h4 style="color:var(--plum);margin-bottom:6px">Order &amp; Invoice Summary</h4>
            <p>Invoice No: <code>${esc(order.invoice_number || 'Will auto-assign')}</code></p>
            <p>Order Date: ${esc(fmtDate(order.created_at))}</p>
            <p>Payment Method: ${esc(order.payment_method)}</p>
            <p style="font-size:12.5px;color:var(--mut)">Subtotal: ${inr(order.subtotal || order.total_amount)} ${order.discount_amount > 0 ? `| Discount: -${inr(order.discount_amount)}` : ''} ${order.shipping_amount > 0 ? `| Ship: ${inr(order.shipping_amount)}` : ''} ${order.gst_amount > 0 ? `| GST: ${inr(order.gst_amount)}` : ''}</p>
            <p>Grand Total: <b style="font-size:18px;color:var(--wine)">${inr(order.total_amount)}</b></p>
            ${customer ? `<p style="font-size:12px;color:var(--mut)">Customer ID #${customer.id}</p>` : ''}
          </div>
        </div>

        <h4 style="color:var(--plum);margin-bottom:8px">Ordered Jewellery Items</h4>
        <div class="tbl-wrap" style="margin-bottom:18px">
          <table class="tbl" style="min-width:480px">
            <thead><tr><th>Product</th><th>SKU / Purity / Wt</th><th>Unit Price</th><th>Qty</th><th>Line Total</th></tr></thead>
            <tbody>
              ${order.items.map(it => `
                <tr>
                  <td><b>${esc(it.product_name)}</b>${it.variant_name ? ` <small>(${esc(it.variant_name)})</small>` : ''}</td>
                  <td><code>${esc(it.sku || '—')}</code><br><small style="color:var(--mut)">${esc(it.purity || '')} ${it.weight_grams > 0 ? it.weight_grams + 'g' : ''}</small></td>
                  <td>${inr(it.unit_price)}</td>
                  <td>${it.quantity}</td>
                  <td><b>${inr(it.line_total)}</b></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <form id="ord-upd-form" class="form-grid">
          <div class="field">
            <label>Order Status</label>
            <select name="order_status">
              ${allOrderStatuses.map(s => `<option ${order.order_status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Payment Status</label>
            <select name="payment_status">
              ${allPayStatuses.map(s => `<option ${order.payment_status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Courier Partner</label>
            <input name="courier_name" type="text" value="${esc(order.courier_name || '')}" placeholder="BlueDart Insured / Sequel">
          </div>
          <div class="field">
            <label>Tracking / AWB ID</label>
            <input name="tracking_id" type="text" value="${esc(order.tracking_id || '')}" placeholder="AWB tracking number">
          </div>
          <div class="field">
            <label>Tracking URL</label>
            <input name="tracking_url" type="url" value="${esc(order.tracking_url || '')}" placeholder="https://...">
          </div>
          <div class="field">
            <label>Return / Cancellation Reason</label>
            <input name="return_reason" type="text" value="${esc(order.return_reason || '')}" placeholder="Optional reason">
          </div>
          <div class="field full">
            <label>Internal / Customer Notes</label>
            <textarea name="notes" rows="2">${esc(order.notes)}</textarea>
          </div>
          <div class="full" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap">
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn btn-outline" href="/api/admin/orders/${order.id}/invoice.pdf?download=1" target="_blank" rel="noopener">PDF Invoice</a>
              <a class="btn btn-outline" href="/api/admin/orders/${order.id}/packing-slip.pdf?download=1" target="_blank" rel="noopener">Packing Slip</a>
              <button type="button" class="btn btn-outline" id="ord-inv-btn">Print View</button>
              ${order.order_status !== 'Cancelled' ? '<button type="button" class="btn btn-danger" id="ord-cancel-btn">Cancel &amp; Restock</button>' : ''}
              ${order.order_status !== 'Returned' && order.order_status !== 'Cancelled' ? '<button type="button" class="btn btn-outline" id="ord-ret-btn">Mark Returned</button>' : ''}
            </div>
            <button type="submit" class="btn btn-plum">Update Order &amp; Notify Customer</button>
          </div>
        </form>

        ${(order.timeline && order.timeline.length) ? `
          <h4 style="color:var(--plum);margin:18px 0 8px">Order Status Timeline</h4>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>When</th><th>Status</th><th>Note</th><th>By</th></tr></thead>
          <tbody>${order.timeline.map(t => `<tr><td>${esc(fmtDate(t.created_at))}</td><td><b>${esc(t.status || t.order_status)}</b></td><td>${esc(t.note)}</td><td>${esc(t.changed_by)}</td></tr>`).join('')}</tbody></table></div>
        ` : ''}
      `, body => {
        body.querySelector('#ord-inv-btn').onclick = () => openInvoiceModal(order.id);
        const saveOrder = async (payload) => {
          await api(`/api/admin/orders/${order.id}`, { method: 'PATCH', body: payload });
          toast('Order updated');
          closeModal();
          await loadTabData('orders');
        };
        body.querySelector('#ord-upd-form').onsubmit = async e => {
          e.preventDefault();
          const f = e.target;
          try {
            await saveOrder({
              order_status: f.order_status.value,
              payment_status: f.payment_status.value,
              courier_name: f.courier_name.value.trim(),
              tracking_id: f.tracking_id.value.trim(),
              tracking_url: f.tracking_url.value.trim(),
              return_reason: f.return_reason.value.trim(),
              notes: f.notes.value
            });
          } catch (err) { toast(err.message, true); }
        };
        const cancelBtn = body.querySelector('#ord-cancel-btn');
        if (cancelBtn) {
          cancelBtn.onclick = async () => {
            if (!confirm('Cancel this order and restore product stock?')) return;
            try { await saveOrder({ order_status: 'Cancelled', return_reason: body.querySelector('[name="return_reason"]').value.trim() || 'Cancelled by Admin' }); } catch (err) { toast(err.message, true); }
          };
        }
        const retBtn = body.querySelector('#ord-ret-btn');
        if (retBtn) {
          retBtn.onclick = async () => {
            if (!confirm('Mark this order as Returned and restock inventory?')) return;
            try { await saveOrder({ order_status: 'Returned', return_status: 'Returned', return_reason: body.querySelector('[name="return_reason"]').value.trim() || 'Customer return' }); } catch (err) { toast(err.message, true); }
          };
        }
      });
    } catch (err) { toast(err.message, true); }
  }

  function renderOrders() {
    const selCount = state.selectedOrders.size;
    const statuses = ['New', 'Pending', 'Confirmed', 'Processing', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled', 'Returned', 'Refunded'];
    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Order Management (${state.orders.length})</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${selCount > 0 ? `<button class="btn btn-plum btn-sm" id="btn-bulk-inv">Download ${selCount} Invoice(s) PDF</button>` : ''}
          </div>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <input class="grow" id="of-search" type="text" placeholder="Search order #, invoice #, customer, phone..." value="${esc(state.orderFilters.search)}">
            <select id="of-status">
              <option value="">All Order Statuses</option>
              ${statuses.map(s => `<option ${state.orderFilters.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <select id="of-pay">
              <option value="">All Payment Statuses</option>
              ${['Pending', 'Paid', 'Failed', 'Partially Refunded', 'Refunded'].map(s => `<option ${state.orderFilters.payment_status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <input id="of-from" type="date" value="${esc(state.orderFilters.from)}" title="From Date">
            <input id="of-to" type="date" value="${esc(state.orderFilters.to)}" title="To Date">
            <button class="btn btn-plum btn-sm" id="of-apply">Apply</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th><input type="checkbox" id="ord-sel-all" ${state.orders.length && selCount === state.orders.length ? 'checked' : ''} style="width:auto"></th><th>Order / Invoice</th><th>Customer</th><th>Items</th><th>Total Amount</th><th>Payment</th><th>Order Status</th><th>Date</th><th>Action</th></tr></thead>
              <tbody>
                ${state.orders.length ? state.orders.map(o => `
                  <tr>
                    <td><input type="checkbox" class="ord-chk" data-id="${o.id}" ${state.selectedOrders.has(o.id) ? 'checked' : ''} style="width:auto"></td>
                    <td><b>${esc(o.order_number)}</b>${o.invoice_number ? `<div style="font-size:11.5px;color:var(--mut)">${esc(o.invoice_number)}</div>` : ''}</td>
                    <td><b>${esc(o.customer_name)}</b><div style="font-size:12px;color:var(--mut)">${esc(o.customer_phone)}</div></td>
                    <td>${o.total_units || o.item_count} item(s)</td>
                    <td><b>${inr(o.total_amount)}</b></td>
                    <td><span class="badge ${o.payment_status === 'Paid' ? 'b-ok' : o.payment_status === 'Failed' ? 'b-err' : 'b-warn'}">${esc(o.payment_status)}</span></td>
                    <td><span class="badge ${o.order_status === 'Delivered' ? 'b-ok' : ['Cancelled', 'Returned', 'Refunded'].includes(o.order_status) ? 'b-err' : 'b-plum'}">${esc(o.order_status)}</span></td>
                    <td>${esc(fmtDate(o.created_at))}</td>
                    <td>
                      <div style="display:flex;gap:5px;flex-wrap:wrap">
                        <button class="btn btn-sm btn-plum view-ord" data-id="${o.id}">Manage</button>
                        <a class="btn btn-sm btn-outline" href="/api/admin/orders/${o.id}/invoice.pdf?download=1" target="_blank" rel="noopener">PDF</a>
                        <button class="btn btn-sm btn-outline inv-ord" data-id="${o.id}">View</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="9" style="text-align:center;color:var(--mut);padding:28px">No orders found matching these filters.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindOrdersEvents() {
    const apply = () => {
      state.orderFilters.search = document.getElementById('of-search').value.trim();
      state.orderFilters.status = document.getElementById('of-status').value;
      state.orderFilters.payment_status = document.getElementById('of-pay').value;
      state.orderFilters.from = document.getElementById('of-from').value;
      state.orderFilters.to = document.getElementById('of-to').value;
      loadTabData('orders');
    };
    document.getElementById('of-apply').onclick = apply;
    document.getElementById('of-search').onkeydown = e => { if (e.key === 'Enter') apply(); };
    const selAll = document.getElementById('ord-sel-all');
    if (selAll) {
      selAll.onchange = () => {
        if (selAll.checked) state.orders.forEach(o => state.selectedOrders.add(o.id));
        else state.selectedOrders.clear();
        render();
      };
    }
    root.querySelectorAll('.ord-chk').forEach(chk => {
      chk.onchange = () => {
        const id = Number(chk.dataset.id);
        if (chk.checked) state.selectedOrders.add(id);
        else state.selectedOrders.delete(id);
        render();
      };
    });
    const bulkBtn = document.getElementById('btn-bulk-inv');
    if (bulkBtn) {
      bulkBtn.onclick = async () => {
        const order_ids = [...state.selectedOrders];
        try {
          const resp = await fetch('/api/admin/orders/invoices/bulk.pdf', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-csrf-token': state.csrfToken },
            credentials: 'same-origin',
            body: JSON.stringify({ order_ids })
          });
          if (!resp.ok) throw new Error('Bulk invoice PDF failed');
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `shreedevi-invoices-${new Date().toISOString().slice(0, 10)}.pdf`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        } catch (err) { toast(err.message, true); }
      };
    }
    root.querySelectorAll('.view-ord').forEach(b => {
      b.onclick = () => openOrderModal(Number(b.dataset.id));
    });
    root.querySelectorAll('.inv-ord').forEach(b => {
      b.onclick = () => openInvoiceModal(Number(b.dataset.id));
    });
  }

  // ---- Customers Section ----
  async function openCustomerModal(custId) {
    try {
      const { customer, orders } = await api(`/api/admin/customers/${custId}`);
      openModal(`Customer: ${customer.name}`, `
        <div style="background:var(--cream-soft);padding:14px;border-radius:8px;border:1px solid var(--border);margin-bottom:18px">
          <p><b>Phone:</b> ${esc(customer.phone)} &nbsp;|&nbsp; <b>Email:</b> ${esc(customer.email || '—')}</p>
          <p><b>Address:</b> ${esc(customer.address || '—')}</p>
          <p><b>Total Orders:</b> ${customer.order_count} &nbsp;|&nbsp; <b>Total Purchased:</b> <b style="color:var(--wine)">${inr(customer.total_spent)}</b></p>
        </div>
        <h4 style="color:var(--plum);margin-bottom:8px">Order History</h4>
        <div class="tbl-wrap">
          <table class="tbl" style="min-width:480px">
            <thead><tr><th>Order #</th><th>Items</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
            <tbody>
              ${orders.length ? orders.map(o => `
                <tr>
                  <td><b>${esc(o.order_number)}</b></td>
                  <td>${o.items.map(i => `${esc(i.product_name)} × ${i.quantity}`).join(', ')}</td>
                  <td><b>${inr(o.total_amount)}</b></td>
                  <td><span class="badge ${o.order_status === 'Delivered' ? 'b-ok' : o.order_status === 'Cancelled' ? 'b-err' : 'b-plum'}">${esc(o.order_status)}</span></td>
                  <td>${esc(fmtDate(o.created_at))}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--mut)">No orders yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      `);
    } catch (err) { toast(err.message, true); }
  }

  function renderCustomers() {
    return `
      <div class="panel">
        <div class="panel-head"><h2>Customers (${state.customers.length})</h2></div>
        <div class="panel-body">
          <div class="toolbar">
            <input class="grow" id="cu-search" type="text" placeholder="Search customer name, phone, email, address..." value="${esc(state.custSearch)}">
            <button class="btn btn-plum btn-sm" id="cu-apply">Search</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th>Address</th><th>Orders</th><th>Total Purchase</th><th>Action</th></tr></thead>
              <tbody>
                ${state.customers.length ? state.customers.map(c => `
                  <tr>
                    <td><b>${esc(c.name)}</b></td>
                    <td>${esc(c.phone)}</td>
                    <td>${esc(c.email || '—')}</td>
                    <td style="max-width:220px">${esc(c.address || '—')}</td>
                    <td>${c.order_count}</td>
                    <td><b>${inr(c.total_spent)}</b></td>
                    <td><button class="btn btn-sm btn-plum view-cust" data-id="${c.id}">History</button></td>
                  </tr>
                `).join('') : '<tr><td colspan="7" style="text-align:center;color:var(--mut);padding:28px">No customers found.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindCustomersEvents() {
    const go = () => {
      state.custSearch = document.getElementById('cu-search').value.trim();
      loadTabData('customers');
    };
    document.getElementById('cu-apply').onclick = go;
    document.getElementById('cu-search').onkeydown = e => { if (e.key === 'Enter') go(); };
    root.querySelectorAll('.view-cust').forEach(b => {
      b.onclick = () => openCustomerModal(Number(b.dataset.id));
    });
  }

  // ---- Website Content Section ----
  function renderContent() {
    const ct = state.content || {};
    const sub = state.contentSubtab;
    const banners = ct.hero_banners || [];
    const promos = ct.promo_banners || [];
    const about = ct.about_content || {};
    const contact = ct.contact_details || {};
    const social = ct.social_links || {};
    const footer = ct.footer_content || {};
    const videos = ct.videos || [];

    let bodyHtml = '';
    if (sub === 'hero') {
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h3>Homepage Hero Banners (${banners.length})</h3>
          <button class="btn btn-plum btn-sm" id="add-hero-btn">+ Add Hero Slide</button>
        </div>
        ${banners.map((b, i) => `
          <div class="panel" style="margin-bottom:14px">
            <div class="panel-head">
              <b>Slide ${i + 1}: ${esc(b.h)}</b>
              <button class="btn btn-sm btn-danger del-hero" data-i="${i}">Delete Slide</button>
            </div>
            <div class="panel-body form-grid">
              <div class="field"><label>Eyebrow Title</label><input class="hb-in" data-i="${i}" data-k="t" type="text" value="${esc(b.t)}"></div>
              <div class="field"><label>Headline</label><input class="hb-in" data-i="${i}" data-k="h" type="text" value="${esc(b.h)}"></div>
              <div class="field full"><label>Subtitle</label><input class="hb-in" data-i="${i}" data-k="s" type="text" value="${esc(b.s)}"></div>
              <div class="field"><label>Button Text</label><input class="hb-in" data-i="${i}" data-k="b" type="text" value="${esc(b.b)}"></div>
              <div class="field"><label>Button Link</label><input class="hb-in" data-i="${i}" data-k="l" type="text" value="${esc(b.l || '#/shop/')}"></div>
              <div class="field">
                <label>Desktop Banner Image</label>
                <div style="display:flex;gap:10px;align-items:center">
                  <img class="thumb" src="${esc(imgSrc(b.i))}" alt="">
                  <button type="button" class="btn btn-sm btn-outline pick-hb" data-i="${i}" data-k="i">Change Desktop Image</button>
                </div>
              </div>
              <div class="field">
                <label>Mobile Banner Image</label>
                <div style="display:flex;gap:10px;align-items:center">
                  <img class="thumb" src="${esc(imgSrc(b.m || b.i))}" alt="">
                  <button type="button" class="btn btn-sm btn-outline pick-hb" data-i="${i}" data-k="m">Change Mobile Image</button>
                </div>
              </div>
            </div>
          </div>
        `).join('')}
        <button class="btn btn-plum" id="save-hero-btn">Save Hero Banners</button>
      `;
    } else if (sub === 'promo') {
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <h3>Promotional &amp; Showcase Banners</h3>
          <button class="btn btn-plum btn-sm" id="add-promo-btn">+ Add Promo Card</button>
        </div>
        ${promos.map((p, i) => `
          <div class="panel" style="margin-bottom:14px">
            <div class="panel-head"><b>Promo Card ${i + 1}: ${esc(p.title)}</b><button class="btn btn-sm btn-danger del-promo" data-i="${i}">Remove</button></div>
            <div class="panel-body form-grid">
              <div class="field"><label>Badge</label><input class="pr-in" data-i="${i}" data-k="badge" type="text" value="${esc(p.badge)}"></div>
              <div class="field"><label>Title</label><input class="pr-in" data-i="${i}" data-k="title" type="text" value="${esc(p.title)}"></div>
              <div class="field full"><label>Description</label><textarea class="pr-in" data-i="${i}" data-k="description" rows="2">${esc(p.description)}</textarea></div>
              <div class="field"><label>Button Text</label><input class="pr-in" data-i="${i}" data-k="button_text" type="text" value="${esc(p.button_text)}"></div>
              <div class="field"><label>Link</label><input class="pr-in" data-i="${i}" data-k="link" type="text" value="${esc(p.link)}"></div>
              <div class="field full">
                <label>Banner Image</label>
                <div style="display:flex;gap:10px;align-items:center">
                  <img class="thumb" src="${esc(imgSrc(p.image))}" alt="">
                  <button type="button" class="btn btn-sm btn-outline pick-pr" data-i="${i}">Change Image</button>
                </div>
              </div>
            </div>
          </div>
        `).join('')}
        <button class="btn btn-plum" id="save-promo-btn">Save Promotional Banners</button>
      `;
    } else if (sub === 'featured') {
      bodyHtml = `
        <h3 style="margin-bottom:10px">Homepage Featured Products (Bestsellers)</h3>
        <p style="color:var(--mut);margin-bottom:14px">Select which published products appear in the "Most Loved Jewellery" section on the homepage.</p>
        <div class="tbl-wrap" style="margin-bottom:16px">
          <table class="tbl">
            <thead><tr><th>Featured</th><th>Image</th><th>Product</th><th>Category</th><th>Price</th></tr></thead>
            <tbody>
              ${state.products.map(p => `
                <tr>
                  <td><input type="checkbox" class="feat-chk" value="${esc(p.id)}" ${p.is_featured ? 'checked' : ''} style="width:auto"></td>
                  <td><img class="thumb" src="${esc(imgSrc(p.featured_image))}" alt=""></td>
                  <td><b>${esc(p.name)}</b></td>
                  <td>${esc(p.category_name)}</td>
                  <td>${p.price ? inr(p.price) : 'Rate-based'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <button class="btn btn-plum" id="save-feat-btn">Save Featured Products</button>
      `;
    } else if (sub === 'about') {
      bodyHtml = `
        <form id="about-form" class="form-grid">
          <div class="field full"><label>Brand Story (use blank line between paragraphs)</label><textarea name="story" rows="6">${esc(about.story || '')}</textarea></div>
          <div class="field"><label>Mission Statement</label><textarea name="mission" rows="3">${esc(about.mission || '')}</textarea></div>
          <div class="field"><label>Vision Statement</label><textarea name="vision" rows="3">${esc(about.vision || '')}</textarea></div>
          <div class="field full"><label>Zilara Silver Section Text</label><textarea name="zilara_note" rows="3">${esc(about.zilara_note || '')}</textarea></div>
          <div class="full"><button type="submit" class="btn btn-plum">Save About Us Content</button></div>
        </form>
      `;
    } else if (sub === 'contact') {
      bodyHtml = `
        <form id="contact-form" class="form-grid">
          <div class="field"><label>Phone (Digits for tel: link)</label><input name="phone_raw" type="text" value="${esc(contact.phone_raw || '')}"></div>
          <div class="field"><label>Phone Display Text</label><input name="phone_display" type="text" value="${esc(contact.phone_display || '')}"></div>
          <div class="field"><label>Contact Email</label><input name="email" type="email" value="${esc(contact.email || '')}"></div>
          <div class="field"><label>WhatsApp Number (with 91 prefix)</label><input name="whatsapp" type="text" value="${esc(contact.whatsapp || '')}"></div>
          <div class="field full"><label>Showroom Address</label><textarea name="address" rows="2">${esc(contact.address || '')}</textarea></div>
          <div class="field full" style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fbf4ea;border:1px solid #ecd9c2;padding:10px 14px;border-radius:8px;flex-wrap:wrap">
            <span><b style="color:var(--plum)">Footer Social Media Icons</b> <small style="color:var(--mut);display:block">Manage Instagram, Facebook, WhatsApp &amp; YouTube URLs and Enable/Disable toggles in one place.</small></span>
            <button type="button" class="btn btn-sm btn-outline" id="ct-go-social">Manage Social Media Links &rarr;</button>
          </div>
          <div class="full"><button type="submit" class="btn btn-plum">Save Contact Details</button></div>
        </form>
      `;
    } else if (sub === 'footer') {
      bodyHtml = `
        <form id="footer-form" class="form-grid">
          <div class="field full"><label>Top Announcement Strip Text</label><input name="strip_text" type="text" value="${esc(ct.strip_text || '')}"></div>
          <div class="field full"><label>Footer Brand Tagline</label><textarea name="tagline" rows="2">${esc(footer.tagline || '')}</textarea></div>
          <div class="field full"><label>Footer Copyright Line</label><input name="copyright" type="text" value="${esc(footer.copyright || '')}"></div>
          <div class="full"><h4 style="color:var(--plum);margin-top:8px">Homepage Video Columns</h4></div>
          ${videos.map((v, i) => `
            <div class="field"><label>Video ${i + 1} Title</label><input name="vt_${i}" type="text" value="${esc(v.t)}"></div>
            <div class="field"><label>Video ${i + 1} Source Path / URL</label><input name="vs_${i}" type="text" value="${esc(v.src)}"></div>
          `).join('')}
          <div class="full"><button type="submit" class="btn btn-plum">Save Header, Footer &amp; Videos</button></div>
        </form>
      `;
    }

    return `
      <div class="panel">
        <div class="panel-head"><h2>Website Content Management</h2></div>
        <div class="panel-body">
          <div class="subtabs">
            ${[
              ['hero', 'Hero Banners'],
              ['promo', 'Promo Banners'],
              ['featured', 'Featured Products'],
              ['about', 'About Us'],
              ['contact', 'Contact & Social'],
              ['footer', 'Strip, Footer & Videos']
            ].map(([k, lbl]) => `<button class="subtab ${sub === k ? 'on' : ''}" data-sub="${k}">${lbl}</button>`).join('')}
          </div>
          ${bodyHtml}
        </div>
      </div>
    `;
  }

  function bindContentEvents() {
    root.querySelectorAll('.subtab').forEach(b => {
      b.onclick = () => { state.contentSubtab = b.dataset.sub; render(); };
    });

    const sub = state.contentSubtab;
    if (sub === 'hero') {
      const banners = state.content.hero_banners || [];
      root.querySelectorAll('.hb-in').forEach(inp => {
        inp.oninput = () => { banners[Number(inp.dataset.i)][inp.dataset.k] = inp.value; };
      });
      root.querySelectorAll('.pick-hb').forEach(btn => {
        btn.onclick = () => openMediaPicker(url => {
          banners[Number(btn.dataset.i)][btn.dataset.k] = url;
          render();
        }, 'banners');
      });
      root.querySelectorAll('.del-hero').forEach(btn => {
        btn.onclick = () => { banners.splice(Number(btn.dataset.i), 1); render(); };
      });
      document.getElementById('add-hero-btn').onclick = () => {
        banners.push({ t: 'Shree Devi Jewellers', h: 'New Collection', s: 'Crafted in Coimbatore since 2003.', i: 'images/hero-experience.jpg', m: 'images/hero-mobile.jpg', b: 'Shop Now', l: '#/shop/' });
        render();
      };
      document.getElementById('save-hero-btn').onclick = async () => {
        try {
          await api('/api/admin/content', { method: 'PUT', body: { hero_banners: banners } });
          toast('Hero banners saved & synced to homepage');
        } catch (err) { toast(err.message, true); }
      };
    } else if (sub === 'promo') {
      const promos = state.content.promo_banners || [];
      root.querySelectorAll('.pr-in').forEach(inp => {
        inp.oninput = () => { promos[Number(inp.dataset.i)][inp.dataset.k] = inp.value; };
      });
      root.querySelectorAll('.pick-pr').forEach(btn => {
        btn.onclick = () => openMediaPicker(url => {
          promos[Number(btn.dataset.i)].image = url;
          render();
        }, 'banners');
      });
      root.querySelectorAll('.del-promo').forEach(btn => {
        btn.onclick = () => { promos.splice(Number(btn.dataset.i), 1); render(); };
      });
      document.getElementById('add-promo-btn').onclick = () => {
        promos.push({ badge: '✦', title: 'New Showcase', description: 'Explore our handcrafted collection.', image: 'images/coll-gold.jpg', button_text: 'Explore', link: '#/shop/' });
        render();
      };
      document.getElementById('save-promo-btn').onclick = async () => {
        try {
          await api('/api/admin/content', { method: 'PUT', body: { promo_banners: promos } });
          toast('Promotional banners updated');
        } catch (err) { toast(err.message, true); }
      };
    } else if (sub === 'featured') {
      document.getElementById('save-feat-btn').onclick = async () => {
        const ids = [...root.querySelectorAll('.feat-chk:checked')].map(c => c.value);
        try {
          await api('/api/admin/content', { method: 'PUT', body: { featured_product_ids: ids } });
          toast('Featured homepage products updated');
          await loadTabData('content');
        } catch (err) { toast(err.message, true); }
      };
    } else if (sub === 'about') {
      document.getElementById('about-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: {
              about_content: {
                story: f.story.value,
                mission: f.mission.value,
                vision: f.vision.value,
                zilara_note: f.zilara_note.value
              }
            }
          });
          state.content = res.content;
          toast('About Us content updated');
        } catch (err) { toast(err.message, true); }
      };
    } else if (sub === 'contact') {
      const goSoc = document.getElementById('ct-go-social');
      if (goSoc) goSoc.onclick = () => switchTab('headerFooter');
      document.getElementById('contact-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: {
              contact_details: {
                phone_raw: f.phone_raw.value.trim(),
                phone_display: f.phone_display.value.trim(),
                email: f.email.value.trim(),
                whatsapp: f.whatsapp.value.trim(),
                address: f.address.value.trim()
              }
            }
          });
          state.content = res.content;
          toast('Contact details updated');
        } catch (err) { toast(err.message, true); }
      };
    } else if (sub === 'footer') {
      document.getElementById('footer-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const videos = (state.content.videos || []).map((_, i) => ({
          t: f[`vt_${i}`]?.value || '',
          src: f[`vs_${i}`]?.value || ''
        }));
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: {
              strip_text: f.strip_text.value.trim(),
              footer_content: {
                tagline: f.tagline.value.trim(),
                copyright: f.copyright.value.trim()
              },
              videos
            }
          });
          state.content = res.content;
          toast('Announcement strip, footer & videos updated');
        } catch (err) { toast(err.message, true); }
      };
    }
  }

  // ---- Media Section ----
  function renderMedia() {
    return `
      <div class="panel">
        <div class="panel-head"><h2>Media &amp; Image Library (${state.media.length})</h2></div>
        <div class="panel-body">
          <div class="dropzone" id="media-drop">
            <p style="font-family:Jost,sans-serif;font-size:17px;color:var(--plum);font-weight:600">Upload Jewellery &amp; Banner Images</p>
            <p style="font-size:13px;color:var(--mut);margin:4px 0 12px">Supports JPG, PNG, WEBP, GIF up to 5 MB per file. Multiple files supported.</p>
            <div style="display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap">
              <select id="up-folder" style="width:auto">
                <option value="products">Folder: Products</option>
                <option value="categories">Folder: Categories</option>
                <option value="banners">Folder: Banners</option>
                <option value="content">Folder: Content</option>
                <option value="menus">Folder: Menus</option>
                <option value="general">Folder: General</option>
              </select>
              <input type="file" id="media-file-in" accept="image/jpeg,image/png,image/webp,image/gif" multiple style="width:auto">
            </div>
          </div>

          <div class="toolbar">
            <input class="grow" id="mf-search" type="text" placeholder="Search filename, URL, alt text, or usage..." value="${esc(state.mediaSearch)}">
            <select id="mf-folder">
              <option value="all" ${state.mediaFolder === 'all' ? 'selected' : ''}>All Folders</option>
              <option value="products" ${state.mediaFolder === 'products' ? 'selected' : ''}>Products</option>
              <option value="categories" ${state.mediaFolder === 'categories' ? 'selected' : ''}>Categories</option>
              <option value="banners" ${state.mediaFolder === 'banners' ? 'selected' : ''}>Banners</option>
              <option value="content" ${state.mediaFolder === 'content' ? 'selected' : ''}>Content</option>
              <option value="menus" ${state.mediaFolder === 'menus' ? 'selected' : ''}>Menus</option>
              <option value="design" ${state.mediaFolder === 'design' ? 'selected' : ''}>Design / CMS</option>
              <option value="general" ${state.mediaFolder === 'general' ? 'selected' : ''}>General</option>
            </select>
            <select id="mf-pg">
              <option value="all">All Website Pages</option>
              ${['Home Page', 'About Us Page', 'All Product Categories', 'Individual Product Pages', 'Collections Pages', 'Contact Us Page', 'Other Existing Website Pages', 'Header', 'Footer – Images Only'].map(pg => `<option value="${esc(pg)}" ${state.mediaPageGroup === pg ? 'selected' : ''}>${esc(pg)}</option>`).join('')}
            </select>
            <select id="mf-type">
              <option value="all">All Types</option>
              ${['JPG', 'JPEG', 'PNG', 'WEBP', 'GIF', 'SVG'].map(t => `<option value="${t}" ${state.mediaType === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>
            <button class="btn btn-plum btn-sm" id="mf-apply">Filter</button>
          </div>

          <div class="media-grid">
            ${state.media.map(f => {
              const dims = f.width && f.height ? `${f.width}×${f.height}` : (f.format || '');
              const usageTip = (f.usages || []).map(u => u.label).join('\n');
              return `
              <div class="media-card">
                <div class="media-thumb preview-media" data-id="${f.id}">
                  <img src="${esc(imgSrc(f.url))}" alt="${esc(f.alt_text)}" loading="lazy">
                </div>
                <div class="media-meta">
                  <b title="${esc(f.original_name)}">${esc(f.original_name)}</b>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                    <span class="badge b-plum">${esc(f.folder)}</span>
                    <span style="font-size:11px;color:var(--mut)">${dims ? esc(dims) + ' · ' : ''}${Math.round((f.size_bytes || 0) / 1024)} KB</span>
                  </div>
                  <div style="font-size:11px;margin:4px 0" title="${esc(usageTip)}">
                    ${f.in_use
                      ? `<span class="badge b-ok">Used in ${f.usage_count} place${f.usage_count > 1 ? 's' : ''}</span>`
                      : `<span class="badge" style="background:#f5efe6;color:#7d6a72">Unused</span>`}
                  </div>
                  <div class="media-btns">
                    <button class="btn btn-sm btn-outline copy-url" data-url="${esc(f.url)}">Copy URL</button>
                    <button class="btn btn-sm btn-plum repl-media" data-id="${f.id}">Replace</button>
                    ${f.is_builtin ? '' : `<button class="btn btn-sm btn-danger del-media" data-id="${f.id}">Del</button>`}
                  </div>
                </div>
              </div>
            `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function bindMediaEvents() {
    const uploadFiles = async files => {
      if (!files || !files.length) return;
      const fd = new FormData();
      fd.append('folder', document.getElementById('up-folder').value);
      for (const file of files) {
        if (file.size > 5 * 1024 * 1024) {
          toast(`"${file.name}" exceeds 5 MB limit.`, true);
          return;
        }
        fd.append('files', file);
      }
      try {
        const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
        toast(`Uploaded ${res.files.length} image(s)`);
        await loadTabData('media');
      } catch (err) { toast(err.message, true); }
    };

    document.getElementById('media-file-in').onchange = e => uploadFiles(e.target.files);
    const drop = document.getElementById('media-drop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
    drop.ondragleave = () => drop.classList.remove('drag');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('drag'); uploadFiles(e.dataTransfer.files); };

    const apply = () => {
      state.mediaSearch = document.getElementById('mf-search').value.trim();
      state.mediaFolder = document.getElementById('mf-folder').value;
      state.mediaPageGroup = document.getElementById('mf-pg').value;
      state.mediaType = document.getElementById('mf-type').value;
      loadTabData('media');
    };
    document.getElementById('mf-apply').onclick = apply;
    document.getElementById('mf-folder').onchange = apply;
    document.getElementById('mf-pg').onchange = apply;
    document.getElementById('mf-type').onchange = apply;

    root.querySelectorAll('.copy-url').forEach(b => {
      b.onclick = () => {
        navigator.clipboard?.writeText(b.dataset.url);
        toast('Copied URL: ' + b.dataset.url);
      };
    });

    root.querySelectorAll('.preview-media').forEach(el => {
      el.onclick = () => {
        const f = state.media.find(x => x.id === Number(el.dataset.id));
        if (!f) return;
        const usageHtml = (f.usages || []).length
          ? `<ul style="margin:6px 0 0 18px;font-size:13px">${f.usages.map(u => `<li>${esc(u.label)}</li>`).join('')}</ul>`
          : '<span style="color:var(--mut);font-size:13px">Not currently referenced on any active page or product.</span>';
        openModal(f.original_name, `
          <img src="${esc(imgSrc(f.url))}" style="max-height:55vh;margin:0 auto 14px;border-radius:8px">
          <p><b>URL:</b> <code>${esc(f.url)}</code></p>
          <p><b>Folder:</b> ${esc(f.folder)} &nbsp;|&nbsp; <b>Format:</b> ${esc(f.format || f.mime_type)} &nbsp;|&nbsp; <b>Dimensions:</b> ${f.width && f.height ? `${f.width} × ${f.height} px` : '—'} &nbsp;|&nbsp; <b>Size:</b> ${Math.round((f.size_bytes || 0) / 1024)} KB</p>
          <p style="margin-top:6px"><b>Uploaded:</b> ${fmtDate(f.created_at)}</p>
          <div style="margin-top:10px;padding:10px;background:#fbf4ea;border-radius:8px">
            <b>Where This Image Is Used (${f.usage_count || 0}):</b>
            ${usageHtml}
          </div>
        `);
      };
    });

    root.querySelectorAll('.repl-media').forEach(b => {
      b.onclick = () => {
        const f = state.media.find(x => x.id === Number(b.dataset.id));
        if (!f) return;
        openModal(`Replace / Organize: ${f.original_name}`, `
          <form id="repl-form" class="form-grid">
            <div class="field">
              <label>Folder</label>
              <select name="folder">
                ${['products', 'categories', 'banners', 'content', 'general'].map(fl => `<option ${f.folder === fl ? 'selected' : ''}>${fl}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Alt Text</label>
              <input name="alt_text" type="text" value="${esc(f.alt_text)}">
            </div>
            <div class="field full">
              <label>New Image File (optional if only updating folder/alt)</label>
              <input name="file" type="file" accept="image/jpeg,image/png,image/webp,image/gif">
            </div>
            <div class="full"><button type="submit" class="btn btn-plum">Save Changes</button></div>
          </form>
        `, body => {
          body.querySelector('#repl-form').onsubmit = async e => {
            e.preventDefault();
            const form = e.target;
            const fd = new FormData();
            fd.append('folder', form.folder.value);
            fd.append('alt_text', form.alt_text.value);
            if (form.file.files[0]) fd.append('file', form.file.files[0]);
            try {
              await api(`/api/admin/media/${f.id}`, { method: 'PUT', body: fd });
              toast('Media item updated');
              closeModal();
              await loadTabData('media');
            } catch (err) { toast(err.message, true); }
          };
        });
      };
    });

    root.querySelectorAll('.del-media').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this uploaded image?')) return;
        try {
          await api(`/api/admin/media/${b.dataset.id}`, { method: 'DELETE' });
          toast('Image deleted');
          await loadTabData('media');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Enquiries Section ----
  function renderEnquiries() {
    return `
      <div class="panel">
        <div class="panel-head"><h2>Customer Enquiries (${state.enquiries.length})</h2></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Date</th><th>Name</th><th>Phone</th><th>Message</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${state.enquiries.length ? state.enquiries.map(e => `
                <tr>
                  <td>${esc(fmtDate(e.created_at))}</td>
                  <td><b>${esc(e.name)}</b></td>
                  <td>${esc(e.phone)}</td>
                  <td style="max-width:340px">${esc(e.message)}</td>
                  <td>
                    <select class="enq-status" data-id="${e.id}" style="width:auto">
                      ${['New', 'Contacted', 'Resolved'].map(s => `<option ${e.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                  </td>
                  <td><button class="btn btn-sm btn-danger del-enq" data-id="${e.id}">Delete</button></td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:28px">No enquiries submitted yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindEnquiriesEvents() {
    root.querySelectorAll('.enq-status').forEach(sel => {
      sel.onchange = async () => {
        try {
          await api(`/api/admin/enquiries/${sel.dataset.id}`, { method: 'PATCH', body: { status: sel.value } });
          toast('Enquiry status updated');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.del-enq').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this enquiry?')) return;
        try {
          await api(`/api/admin/enquiries/${b.dataset.id}`, { method: 'DELETE' });
          toast('Enquiry deleted');
          await loadTabData('enquiries');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Security & Admin Users ----
  function renderSecurity() {
    const isSuper = state.admin?.role === 'super_admin';
    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Admin Profile</h3></div>
          <div class="panel-body">
            <form id="prof-form">
              <div class="field"><label>Display Name</label><input name="name" type="text" value="${esc(state.admin.name)}" required></div>
              <div class="field"><label>Admin Email</label><input name="email" type="email" value="${esc(state.admin.email)}" required></div>
              <button type="submit" class="btn btn-plum">Save Profile</button>
            </form>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Change Your Password</h3></div>
          <div class="panel-body">
            <form id="chg-pw-form">
              <div class="field"><label>Current Password</label><input name="current_password" type="password" required></div>
              <div class="field"><label>New Password (min 8 characters)</label><input name="new_password" type="password" minlength="8" required></div>
              <button type="submit" class="btn btn-plum">Update Password</button>
            </form>
          </div>
        </div>
      </div>

      ${isSuper ? `
        <div class="two-col">
          <div class="panel">
            <div class="panel-head"><h3>Add Admin Team Member</h3></div>
            <div class="panel-body">
              <form id="add-admin-form" class="form-grid">
                <div class="field"><label>Full Name</label><input name="name" type="text" required></div>
                <div class="field"><label>Role</label>
                  <select name="role">
                    <option value="manager">Manager (Products, Orders, Rates)</option>
                    <option value="editor">Editor (Catalog &amp; Content)</option>
                    <option value="super_admin">Super Admin (Full Access)</option>
                  </select>
                </div>
                <div class="field"><label>Email</label><input name="email" type="email" required></div>
                <div class="field"><label>Password (min 8 chars)</label><input name="password" type="password" minlength="8" required></div>
                <div class="full"><button type="submit" class="btn btn-plum">Create Admin Account</button></div>
              </form>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h3>Admin Accounts &amp; Roles</h3></div>
            <div class="tbl-wrap">
              <table class="tbl" style="min-width:460px">
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>
                  ${state.adminUsers.map(u => `
                    <tr>
                      <td><b>${esc(u.name)}</b></td>
                      <td>${esc(u.email)}</td>
                      <td>
                        <select class="adm-role" data-id="${u.id}" style="width:auto" ${u.id === state.admin.id ? 'disabled' : ''}>
                          ${['super_admin', 'manager', 'editor'].map(r => `<option ${u.role === r ? 'selected' : ''}>${r}</option>`).join('')}
                        </select>
                      </td>
                      <td><span class="badge ${u.is_active ? 'b-ok' : 'b-err'}">${u.is_active ? 'Active' : 'Disabled'}</span></td>
                      <td>
                        ${u.id === state.admin.id ? '<span style="color:var(--mut);font-size:12px">Current</span>' : `
                          <button class="btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-plum'} toggle-adm" data-id="${u.id}" data-act="${u.is_active ? 0 : 1}">
                            ${u.is_active ? 'Disable' : 'Enable'}
                          </button>
                        `}
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ` : ''}

      <div class="panel">
        <div class="panel-head"><h3>Admin Activity Logs</h3></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Timestamp</th><th>Admin</th><th>Action</th><th>Details</th><th>IP</th></tr></thead>
            <tbody>
              ${state.activityLogs.length ? state.activityLogs.map(l => `
                <tr>
                  <td>${esc(fmtDate(l.created_at))}</td>
                  <td><b>${esc(l.admin_name)}</b><div style="font-size:11.5px;color:var(--mut)">${esc(l.admin_email)}</div></td>
                  <td><span class="badge b-plum">${esc(l.action)}</span></td>
                  <td>${esc(l.details)}</td>
                  <td><code>${esc(l.ip || '—')}</code></td>
                </tr>
              `).join('') : '<tr><td colspan="5" style="text-align:center;color:var(--mut)">No activity logs yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindSecurityEvents() {
    document.getElementById('prof-form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        const res = await api('/api/admin/profile', {
          method: 'PATCH',
          body: { name: f.name.value.trim(), email: f.email.value.trim() }
        });
        state.admin = res.admin;
        toast('Admin profile updated');
        await loadTabData('security');
      } catch (err) { toast(err.message, true); }
    };

    document.getElementById('chg-pw-form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('/api/admin/change-password', {
          method: 'POST',
          body: { current_password: f.current_password.value, new_password: f.new_password.value }
        });
        f.reset();
        toast('Password updated successfully');
      } catch (err) { toast(err.message, true); }
    };

    const addForm = document.getElementById('add-admin-form');
    if (addForm) {
      addForm.onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          await api('/api/admin/users', {
            method: 'POST',
            body: { name: f.name.value.trim(), email: f.email.value.trim(), password: f.password.value, role: f.role.value }
          });
          toast('Admin user created');
          await loadTabData('security');
        } catch (err) { toast(err.message, true); }
      };
    }

    root.querySelectorAll('.adm-role').forEach(sel => {
      sel.onchange = async () => {
        try {
          await api(`/api/admin/users/${sel.dataset.id}`, { method: 'PATCH', body: { role: sel.value } });
          toast('Role updated');
        } catch (err) { toast(err.message, true); }
      };
    });

    root.querySelectorAll('.toggle-adm').forEach(b => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/users/${b.dataset.id}`, { method: 'PATCH', body: { is_active: b.dataset.act === '1' } });
          toast('Admin status updated');
          await loadTabData('security');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Menu Management ----
  const MENU_ICONS = [
    ['', '— None —'],
    ['drops', 'Drops / Earrings'], ['studs', 'Studs'], ['hangings', 'Hangings'], ['jhumkas', 'Jhumkas'], ['hoops', 'Hoops & Bali'],
    ['pendant', 'Pendant'], ['ring', 'Ring'], ['engage', 'Engagement Ring'], ['casualring', 'Casual Ring'], ['adjring', 'Adjustable Ring'],
    ['bangles', 'Bangles'], ['cuff', 'Cuff Bracelet'], ['chainbr', 'Chain Bracelet'], ['banglebr', 'Bangle Bracelet'], ['adjbr', 'Adjustable Bracelet'],
    ['mangalsutra', 'Mangalsutra'], ['chain', 'Chain'], ['necklace', 'Necklace'], ['shortneck', 'Short Necklace'], ['longneck', 'Long Necklace'], ['choker', 'Choker'],
    ['nosepin', 'Nosepin'], ['anklet', 'Anklet'], ['toering', 'Toe Ring'],
    ['female', 'Female / Her'], ['male', 'Male / His'], ['kids', 'Kids & Teens'], ['unisex', 'Unisex'],
    ['gem', 'Gold Coins / Gem'], ['articles', 'Silver Articles'], ['voucher', 'Gift Voucher'],
    ['heart', 'Anniversary'], ['cake', 'Birthday'], ['wedding', 'Wedding'], ['lamp', 'Auspicious'], ['pen', 'Personalized'], ['pricetag', 'Price Tag']
  ];

  function buildMenuQuickUrls() {
    return [
      ['Home', '#/'],
      ['About Us', '#/about'],
      ['Shop All Jewellery', '#/shop/'],
      ['Curated Collections Page', '#/collections'],
      ['Contact Us', '#/contact'],
      ...state.categories.map(c => [`Category: ${c.name}`, `#/shop/${encodeURIComponent(c.name)}`]),
      ...(state.curatedCollections || []).map(cc => [`Collection: ${cc.name}`, `#/collection/${encodeURIComponent(cc.slug)}`]),
      ...state.pages.map(p => [`Page: ${p.title}`, `#/page/${encodeURIComponent(p.slug)}`])
    ];
  }

  const DEFAULT_ADMIN_MENU_PROMOS = {
    mega_all: [
      { image: 'images/hero-mugappu.jpg', subtitle: 'New Collection', title: 'Mugappu Chain', url: '#/shop/Mugappu%20Chain', pos: '62% 50%', open_in_new_tab: false, is_active: true },
      { image: 'images/coll-silver.jpg', subtitle: 'Authorized Dealer', title: 'Zilara Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 38%', open_in_new_tab: false, is_active: true }
    ],
    mega_gold: [
      { image: 'images/coll-gold.jpg', subtitle: '916 Gold', title: 'Explore Gold', url: '#/shop/916%20Gold%20Jewellery', pos: '50% 35%', open_in_new_tab: false, is_active: true },
      { image: 'images/hero2.jpg', subtitle: 'Heritage Designs', title: 'Shop Gold', url: '#/shop/916%20Gold%20Jewellery', pos: '70% 50%', open_in_new_tab: false, is_active: true }
    ],
    mega_silver: [
      { image: 'images/coll-silver.jpg', subtitle: '92.5 Sterling', title: 'Explore Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 38%', open_in_new_tab: false, is_active: true },
      { image: 'images/cat-silver.jpg', subtitle: 'Zilara Silver', title: 'Shop Silver', url: '#/shop/92.5%20Sterling%20Silver', pos: '50% 40%', open_in_new_tab: false, is_active: true }
    ]
  };

  function openMenuModal(menu = null, defaultParentId = null, modeLabel = null) {
    const m = menu || { label: '', url: '#/', parent_id: defaultParentId, menu_type: defaultParentId ? 'link' : 'link', group_title: '', icon: '', display_order: '', is_visible: true, open_in_new_tab: false };
    const itemImgs = state.content?.header_config?.menu_item_images || {};
    let curItemImg = (menu && menu.id != null) ? (itemImgs[String(menu.id)] || '') : '';
    const topChoices = state.menus.filter(top => !menu || top.id !== menu.id);
    const parentChoices = [];
    for (const top of topChoices) {
      parentChoices.push({ id: top.id, label: top.label });
      for (const ch of (top.children || [])) {
        if (!menu || ch.id !== menu.id) {
          parentChoices.push({ id: ch.id, label: `${top.label} → ${ch.label}` });
        }
      }
    }
    const quickUrls = buildMenuQuickUrls();

    const modalTitle = menu ? `Edit Menu: ${m.label}` : (modeLabel || 'Add Menu / Dropdown Item');
    openModal(modalTitle, `
      <form id="menu-form" class="form-grid">
        <div class="field">
          <label>Menu Label *</label>
          <input name="label" type="text" value="${esc(m.label)}" required>
        </div>
        <div class="field">
          <label>Parent Menu (leave None for Main Menu)</label>
          <select name="parent_id">
            <option value="">— Main Menu (Top Navigation Bar) —</option>
            ${parentChoices.map(t => `<option value="${t.id}" ${Number(m.parent_id) === t.id ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Target URL / Route *</label>
          <input name="url" id="mf-url" type="text" value="${esc(m.url)}" required>
        </div>
        <div class="field">
          <label>Quick-Pick Destination</label>
          <select id="mf-qpick">
            <option value="">Select page, collection or category...</option>
            ${quickUrls.map(([lbl, u]) => `<option value="${esc(u)}">${esc(lbl)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Menu Type</label>
          <select name="menu_type">
            ${[
              ['link', 'Standard Link / Custom Dropdown'],
              ['dropdown', 'Dropdown / Category Group'],
              ['mega_all', 'Mega Menu: All Jewellery'],
              ['mega_gold', 'Mega Menu: Gold'],
              ['mega_silver', 'Mega Menu: Silver'],
              ['mega_gift', 'Mega Menu: Gift Store']
            ].map(([val, lbl]) => `<option value="${val}" ${m.menu_type === val ? 'selected' : ''}>${lbl}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Dropdown Group Title (optional)</label>
          <input name="group_title" type="text" value="${esc(m.group_title)}" placeholder="e.g. Earrings, Collections">
        </div>
        <div class="field full">
          <label>Menu Icon (Lucide Icon Library)</label>
          <input type="hidden" name="icon" id="mf-icon-val" value="${esc(m.icon || '')}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:10px 12px;background:#fbf4ea;border:1px solid #e6d5c0;border-radius:8px">
            <div id="mf-icon-preview" style="display:flex;align-items:center;gap:10px">
              ${lucideIconBadgeHtml(m.icon || '')}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-plum" id="mf-pick-icon">${m.icon ? 'Change Icon' : 'Select Icon'}</button>
              <button type="button" class="btn btn-sm btn-outline" id="mf-clear-icon" ${m.icon ? '' : 'style="display:none"'}>Remove Icon / No Icon</button>
            </div>
          </div>
        </div>
        <div class="field full">
          <label>Menu Item Image (Optional — displayed beside menu label)</label>
          <div style="display:flex;flex-direction:column;gap:8px;padding:10px 12px;background:#fbf4ea;border:1px solid #e6d5c0;border-radius:8px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:10px">
                <img id="mf-img-prev" class="thumb" style="width:44px;height:44px;${curItemImg ? '' : 'display:none'}" src="${curItemImg ? esc(imgSrc(curItemImg)) : ''}" alt="">
                <span id="mf-img-txt" style="font-size:12.5px;color:var(--mut)">${curItemImg ? esc(curItemImg) : 'No custom image set (uses icon if selected)'}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                <input type="file" id="mf-img-up" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto;max-width:190px">
                <button type="button" class="btn btn-sm btn-outline" id="mf-img-pick">Pick from Library</button>
                <button type="button" class="btn btn-sm btn-danger" id="mf-img-clr" ${curItemImg ? '' : 'style="display:none"'}>Delete Image</button>
              </div>
            </div>
            <input type="text" id="mf-img-val" value="${esc(curItemImg)}" placeholder="Paste or edit image URL (e.g. /uploads/menus/... or images/...)">
          </div>
        </div>
        <div class="field">
          <label>Display Order</label>
          <input name="display_order" type="number" min="1" step="1" value="${m.display_order || ''}" placeholder="Auto">
        </div>
        <div class="field full">
          <div class="check-row">
            <label><input type="checkbox" name="is_visible" ${m.is_visible !== false ? 'checked' : ''}> Visible in Website Navigation</label>
            <label><input type="checkbox" name="open_in_new_tab" ${m.open_in_new_tab ? 'checked' : ''}> Open in New Tab</label>
          </div>
        </div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="mf-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${menu ? 'Save Changes' : 'Add Menu Item'}</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#mf-qpick').onchange = e => {
        if (e.target.value) body.querySelector('#mf-url').value = e.target.value;
      };
      const iconInput = body.querySelector('#mf-icon-val');
      const iconPrev = body.querySelector('#mf-icon-preview');
      const pickBtn = body.querySelector('#mf-pick-icon');
      const clrBtn = body.querySelector('#mf-clear-icon');
      const refreshIconUi = val => {
        iconInput.value = val || '';
        iconPrev.innerHTML = lucideIconBadgeHtml(val || '');
        pickBtn.textContent = val ? 'Change Icon' : 'Select Icon';
        clrBtn.style.display = val ? 'inline-flex' : 'none';
      };
      pickBtn.onclick = () => openLucideIconPicker(iconInput.value, refreshIconUi);
      clrBtn.onclick = () => refreshIconUi('');
      const imgInput = body.querySelector('#mf-img-val');
      const imgPrev = body.querySelector('#mf-img-prev');
      const imgTxt = body.querySelector('#mf-img-txt');
      const imgClr = body.querySelector('#mf-img-clr');
      const refreshItemImg = (url, syncInput = true) => {
        curItemImg = String(url || '').trim();
        if (syncInput) imgInput.value = curItemImg;
        imgPrev.src = curItemImg ? imgSrc(curItemImg) : '';
        imgPrev.style.display = curItemImg ? 'block' : 'none';
        imgTxt.textContent = curItemImg || 'No custom image set (uses icon if selected)';
        imgClr.style.display = curItemImg ? 'inline-flex' : 'none';
      };
      imgInput.oninput = () => refreshItemImg(imgInput.value, false);
      body.querySelector('#mf-img-up').onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'menus');
        fd.append('files', e.target.files[0]);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          refreshItemImg(res.files[0].url);
          toast('Menu image uploaded');
        } catch (err) { toast(err.message, true); }
      };
      body.querySelector('#mf-img-pick').onclick = () => openMediaPicker(refreshItemImg, 'menus');
      imgClr.onclick = () => refreshItemImg('');
      body.querySelector('#mf-cancel').onclick = closeModal;
      body.querySelector('#menu-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const payload = {
            label: f.label.value.trim(),
            parent_id: f.parent_id.value ? Number(f.parent_id.value) : null,
            url: f.url.value.trim(),
            menu_type: f.menu_type.value,
            group_title: f.group_title.value.trim(),
            icon: f.icon.value.trim(),
            menu_image: imgInput.value.trim(),
            is_visible: f.is_visible.checked,
            open_in_new_tab: f.open_in_new_tab.checked
          };
          if (f.display_order.value !== '') payload.display_order = Number(f.display_order.value);
          const res = menu
            ? await api(`/api/admin/menus/${menu.id}`, { method: 'PUT', body: payload })
            : await api('/api/admin/menus', { method: 'POST', body: payload });
          if (res && res.content) state.content = res.content;
          state.menuItemDraft = null;
          toast('Navigation menu saved & synced with website');
          closeModal();
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function ensureMenuPromosDraft() {
    if (!state.menuPromosDraft) {
      const saved = state.content?.header_config?.menu_promos || {};
      const out = {};
      for (const [k, defArr] of Object.entries(DEFAULT_ADMIN_MENU_PROMOS)) {
        out[k] = Array.isArray(saved[k]) ? saved[k].map(x => ({ ...x })) : defArr.map(x => ({ ...x }));
      }
      for (const [k, val] of Object.entries(saved)) {
        if (!out[k] && Array.isArray(val)) out[k] = val.map(x => ({ ...x }));
      }
      state.menuPromosDraft = out;
    }
    return state.menuPromosDraft;
  }

  function flattenMenusForImageMgr() {
    const out = [];
    for (const m of (state.menus || [])) {
      out.push({ id: m.id, level: 'Main Menu', label: m.label, parentLabel: 'Top Bar', url: m.url || '#/' });
      for (const ch of (m.children || [])) {
        out.push({ id: ch.id, level: 'Dropdown', label: ch.label, parentLabel: m.label, url: ch.url || '#/' });
        for (const gch of (ch.children || [])) {
          out.push({ id: gch.id, level: 'Submenu', label: gch.label, parentLabel: `${m.label} → ${ch.label}`, url: gch.url || '#/' });
        }
      }
    }
    return out;
  }

  function ensureMenuItemDraft() {
    if (!state.menuItemDraft) {
      const itemImgs = state.content?.header_config?.menu_item_images || {};
      state.menuItemDraft = flattenMenusForImageMgr().map(item => ({
        ...item,
        image: itemImgs[String(item.id)] || '',
        orig_image: itemImgs[String(item.id)] || '',
        orig_url: item.url
      }));
    }
    return state.menuItemDraft;
  }

  function renderMenus() {
    const totalCount = state.menus.reduce((acc, m) => acc + 1 + (m.children || []).reduce((a2, c) => a2 + 1 + (c.children || []).length, 0), 0);
    const hc = state.content?.header_config || {};
    const openMode = hc.menu_open_mode === 'click' ? 'click' : 'hover';
    const itemImgs = hc.menu_item_images || {};
    const promosDraft = ensureMenuPromosDraft();
    const promoGroups = [];
    const seenKeys = new Set();
    for (const m of state.menus) {
      const mt = m.menu_type || 'link';
      const key = (mt && DEFAULT_ADMIN_MENU_PROMOS[mt]) ? mt : `menu_${m.id}`;
      if ((mt && mt.startsWith('mega_')) || (m.children && m.children.length)) {
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          promoGroups.push({ key, label: `${m.label}${mt.startsWith('mega_') ? ' (' + mt.replace('mega_', '').toUpperCase() + ')' : ' (Dropdown)'}` });
        }
      }
    }
    for (const [defK, defLbl] of [['mega_all', 'All Jewellery (mega_all)'], ['mega_gold', 'Gold (mega_gold)'], ['mega_silver', 'Silver (mega_silver)']]) {
      if (!seenKeys.has(defK)) {
        seenKeys.add(defK);
        promoGroups.push({ key: defK, label: defLbl });
      }
    }
    if (!seenKeys.has(state.menuPromoSelKey) && promoGroups.length) {
      state.menuPromoSelKey = promoGroups[0].key;
    }
    const selKey = state.menuPromoSelKey || 'mega_all';
    const curCards = Array.isArray(promosDraft[selKey]) ? promosDraft[selKey] : [];
    const quickUrls = buildMenuQuickUrls();
    const imgSub = state.menuImgSubtab === 'items' ? 'items' : 'promos';
    const itemDraft = imgSub === 'items' ? ensureMenuItemDraft() : [];

    return `
      <div class="two-col" style="margin-bottom:18px">
        <div class="panel">
          <div class="panel-head">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3>Menu Dropdown Behaviour</h3>
              <span class="badge ${openMode === 'click' ? 'b-plum' : 'b-gold'}">${openMode === 'click' ? 'Click Mode Active' : 'Hover Mode Active'}</span>
            </div>
            <button class="btn btn-plum btn-sm" id="save-menu-mode-btn" type="button">Save Behaviour</button>
          </div>
          <div class="panel-body">
            <p style="font-size:13px;color:var(--mut);margin-bottom:12px">Choose how dropdown menus open across desktop, tablet and mobile devices without editing code.</p>
            <div style="display:grid;gap:10px">
              <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:#fbf4ea;border:1px solid ${openMode === 'hover' ? 'var(--gold)' : '#e6d5c0'};border-radius:8px;cursor:pointer">
                <input type="radio" name="menu_open_mode" value="hover" ${openMode === 'hover' ? 'checked' : ''} style="width:auto;margin-top:3px">
                <span>
                  <b style="color:var(--plum);display:block">Hover (Open on mouse hover)</b>
                  <small style="color:var(--mut)">Dropdown opens automatically when hovering over a menu item on desktop (and on tap on mobile touchscreens).</small>
                </span>
              </label>
              <label style="display:flex;align-items:flex-start;gap:10px;padding:10px 12px;background:#fbf4ea;border:1px solid ${openMode === 'click' ? 'var(--gold)' : '#e6d5c0'};border-radius:8px;cursor:pointer">
                <input type="radio" name="menu_open_mode" value="click" ${openMode === 'click' ? 'checked' : ''} style="width:auto;margin-top:3px">
                <span>
                  <b style="color:var(--plum);display:block">Click (Open on click, close outside)</b>
                  <small style="color:var(--mut)">Dropdown opens only when clicked and closes when clicking outside across desktop, tablet and mobile.</small>
                </span>
              </label>
            </div>
          </div>
        </div>

        <div class="panel" id="menu-promos-panel">
          <div class="panel-head">
            <h3>Menu Images &amp; Links Management</h3>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="btn btn-sm ${imgSub === 'promos' ? 'btn-plum' : 'btn-outline'}" id="mi-sub-promos" type="button">Dropdown Image Cards</button>
              <button class="btn btn-sm ${imgSub === 'items' ? 'btn-plum' : 'btn-outline'}" id="mi-sub-items" type="button">Menu Item Images &amp; Links</button>
            </div>
          </div>
          <div class="panel-body">
            ${imgSub === 'promos' ? `
              <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:12px">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <label for="mp-menu-sel" style="font-size:13px;font-weight:600;color:var(--plum)">Menu:</label>
                  <select id="mp-menu-sel" style="max-width:250px">
                    ${promoGroups.map(g => `<option value="${esc(g.key)}" ${g.key === selKey ? 'selected' : ''}>${esc(g.label)}</option>`).join('')}
                  </select>
                  <button class="btn btn-sm btn-outline" id="mp-add-card-btn" type="button">+ Add Image Card</button>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap">
                  ${DEFAULT_ADMIN_MENU_PROMOS[selKey] ? `<button class="btn btn-outline btn-sm" id="mp-reset-btn" type="button">Restore Default</button>` : ''}
                  <button class="btn btn-plum btn-sm" id="mp-save-btn" type="button">Save Images &amp; Links</button>
                </div>
              </div>
              ${curCards.length ? curCards.map((card, ci) => `
                <div class="menu-tree-item" style="background:#fbf4ea;border-color:#e6d5c0">
                  <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
                    ${card.image
                      ? `<img class="thumb" style="width:92px;height:52px;object-fit:cover" src="${esc(imgSrc(card.image))}" alt="">`
                      : `<div class="thumb" style="width:92px;height:52px;display:grid;place-items:center;background:#efe2cf;color:var(--mut);font-size:11px">No Image</div>`}
                    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                      <input type="file" class="mp-upload" data-i="${ci}" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto;max-width:185px" title="Upload / Replace image">
                      <button type="button" class="btn btn-sm btn-outline mp-pick-img" data-i="${ci}">Replace from Library</button>
                      ${card.image ? `<button type="button" class="btn btn-sm btn-outline mp-clear-img" data-i="${ci}">Clear Image</button>` : ''}
                      <button type="button" class="btn btn-sm btn-danger mp-del-card" data-i="${ci}">Delete Card</button>
                    </div>
                  </div>
                  <div class="form-grid">
                    <div class="field full"><label>Image URL / Path</label><input type="text" class="mp-in" data-i="${ci}" data-k="image" value="${esc(card.image || '')}" placeholder="/uploads/menus/... or images/..."></div>
                    <div class="field"><label>Eyebrow / Subtitle</label><input type="text" class="mp-in" data-i="${ci}" data-k="subtitle" value="${esc(card.subtitle || '')}" placeholder="e.g. New Collection"></div>
                    <div class="field"><label>Card Title</label><input type="text" class="mp-in" data-i="${ci}" data-k="title" value="${esc(card.title || '')}" placeholder="e.g. Mugappu Chain"></div>
                    <div class="field"><label>Destination URL / Link *</label><input type="text" class="mp-in" data-i="${ci}" data-k="url" value="${esc(card.url || '#/')}" placeholder="#/shop/..."></div>
                    <div class="field">
                      <label>Quick-Pick Link</label>
                      <select class="mp-qpick" data-i="${ci}">
                        <option value="">Select page or category...</option>
                        ${quickUrls.map(([lbl, u]) => `<option value="${esc(u)}" ${card.url === u ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
                      </select>
                    </div>
                  </div>
                  <div style="display:flex;gap:14px;align-items:center;margin-top:8px;flex-wrap:wrap">
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" class="mp-chk" data-i="${ci}" data-k="is_active" ${card.is_active !== false ? 'checked' : ''} style="width:auto"> Visible</label>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" class="mp-chk" data-i="${ci}" data-k="open_in_new_tab" ${card.open_in_new_tab ? 'checked' : ''} style="width:auto"> Open in New Tab</label>
                  </div>
                </div>
              `).join('') : '<p style="font-size:13px;color:var(--mut)">No image cards configured for this dropdown yet. Click <b>+ Add Image Card</b> to add a visual banner and link to this menu.</p>'}
            ` : `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
                <small style="color:var(--mut)">Upload, replace, edit or delete images and destination URLs for any Main Menu, Dropdown, or Submenu item.</small>
                <button class="btn btn-plum btn-sm" id="mi-save-all-btn" type="button">Save All Menu Item Images &amp; Links</button>
              </div>
              <div style="max-height:420px;overflow:auto;display:grid;gap:8px;padding-right:2px">
                ${itemDraft.length ? itemDraft.map((it, idx) => `
                  <div class="menu-tree-item" style="background:#fbf4ea;border-color:#e6d5c0;margin-bottom:0">
                    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:space-between;margin-bottom:6px">
                      <div style="display:flex;gap:10px;align-items:center">
                        ${it.image
                          ? `<img class="thumb" style="width:42px;height:42px;object-fit:cover;border-radius:6px" src="${esc(imgSrc(it.image))}" alt="">`
                          : `<div class="thumb" style="width:42px;height:42px;display:grid;place-items:center;background:#efe2cf;color:var(--mut);font-size:10px;border-radius:6px">None</div>`}
                        <div>
                          <b>${esc(it.label)}</b>
                          <div style="font-size:11.5px;color:var(--mut)">${esc(it.level)} &middot; ${esc(it.parentLabel)}</div>
                        </div>
                      </div>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
                        <input type="file" class="mi-upload" data-i="${idx}" accept="image/jpeg,image/png,image/webp,image/gif" style="width:auto;max-width:170px">
                        <button type="button" class="btn btn-sm btn-outline mi-pick" data-i="${idx}">Library</button>
                        ${it.image ? `<button type="button" class="btn btn-sm btn-danger mi-del-img" data-i="${idx}">Delete Image</button>` : ''}
                      </div>
                    </div>
                    <div class="form-grid">
                      <div class="field"><label>Image URL</label><input type="text" class="mi-in" data-i="${idx}" data-k="image" value="${esc(it.image)}" placeholder="Leave blank for no image"></div>
                      <div class="field"><label>Menu Destination URL *</label><input type="text" class="mi-in" data-i="${idx}" data-k="url" value="${esc(it.url)}" placeholder="#/shop/..."></div>
                    </div>
                  </div>
                `).join('') : '<p style="font-size:13px;color:var(--mut)">No menu items found.</p>'}
              </div>
            `}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>Header &amp; Mobile Navigation Menus (${state.menus.length} Main &middot; ${totalCount} Total Items)</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-plum btn-sm" id="btn-add-menu">+ Add Main Menu</button>
            <button class="btn btn-gold btn-sm" id="btn-add-dropdown">+ Add Dropdown Menu</button>
            <button class="btn btn-outline btn-sm" id="btn-add-submenu">+ Add Submenu</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="notice-gold">
            Drag and drop any Main Menu card, Dropdown group, or Submenu row to reorder. Use <b>Select / Change Icon</b> on any item (Header Main Menu, Header Dropdown Menu, or Mobile Navigation Menu) to choose from the Lucide Icon Library with live preview or set <b>No Icon</b>.
          </div>
          <div id="menu-root-list">
            ${state.menus.map((m, idx) => `
              <div class="menu-tree-item" draggable="true" data-drag-level="root" data-mid="${m.id}" data-pid="">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                    <span title="Drag to reorder" style="cursor:grab;color:var(--gold);font-size:16px">&#9776;</span>
                    <button class="btn btn-sm btn-outline mv-menu" data-i="${idx}" data-d="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                    <button class="btn btn-sm btn-outline mv-menu" data-i="${idx}" data-d="1" ${idx === state.menus.length - 1 ? 'disabled' : ''}>&darr;</button>
                    <div>
                      <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">
                        ${itemImgs[String(m.id)] ? `<img class="thumb" style="width:22px;height:22px;object-fit:cover;border-radius:4px" src="${esc(imgSrc(itemImgs[String(m.id)]))}" alt="">` : (m.icon ? renderLucidePreview(m.icon, 16) : '')}
                        <b>#${m.display_order} &middot; ${esc(m.label)}</b>
                        ${lucideIconBadgeHtml(m.icon || '')}
                      </span>
                      <span class="badge ${m.is_visible ? 'b-ok' : 'b-err'}" style="margin-left:6px">${m.is_visible ? 'Visible' : 'Hidden'}</span>
                      ${m.menu_type !== 'link' ? `<span class="badge b-gold" style="margin-left:4px">${esc(m.menu_type)}</span>` : ''}
                      <span class="badge b-plum" style="margin-left:4px">${(m.children || []).length} dropdown(s)</span>
                      <div style="font-size:12px;color:var(--mut)">${esc(m.url)}</div>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button class="btn btn-sm btn-outline pick-menu-icon" data-id="${m.id}">${m.icon ? 'Change Icon' : 'Select Icon'}</button>
                    ${m.icon ? `<button class="btn btn-sm btn-outline clear-menu-icon" data-id="${m.id}">Remove Icon</button>` : ''}
                    <button class="btn btn-sm btn-outline toggle-menu-vis" data-id="${m.id}">${m.is_visible ? 'Hide' : 'Show'}</button>
                    <button class="btn btn-sm btn-outline add-sub-menu" data-pid="${m.id}">+ Dropdown Item</button>
                    <button class="btn btn-sm btn-plum edit-menu" data-id="${m.id}">Edit</button>
                    <button class="btn btn-sm btn-danger del-menu" data-id="${m.id}">Delete</button>
                  </div>
                </div>
                ${m.children && m.children.length ? `
                  <div class="menu-children" data-list-pid="${m.id}">
                    ${m.children.map((ch, cidx) => `
                      <div class="menu-sub-block" draggable="true" data-drag-level="sub" data-mid="${ch.id}" data-pid="${m.id}" style="padding:6px 8px;border:1px solid #efe2cf;border-radius:6px;background:#fff;margin-top:6px">
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                            <span title="Drag to reorder" style="cursor:grab;color:var(--gold)">&#9776;</span>
                            <div>
                              <span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">
                                ${itemImgs[String(ch.id)] ? `<img class="thumb" style="width:20px;height:20px;object-fit:cover;border-radius:4px" src="${esc(imgSrc(itemImgs[String(ch.id)]))}" alt="">` : ''}
                                <b>#${ch.display_order} &middot; ${esc(ch.label)}</b>
                                ${lucideIconBadgeHtml(ch.icon || '')}
                              </span>
                              <small style="color:var(--mut)"> &middot; Parent: ${esc(m.label)} &middot; ${esc(ch.url)}</small>
                              <span class="badge ${ch.is_visible ? 'b-ok' : 'b-err'}">${ch.is_visible ? 'Visible' : 'Hidden'}</span>
                            </div>
                          </div>
                          <div style="display:flex;gap:5px;flex-wrap:wrap">
                            <button class="btn btn-sm btn-outline mv-sub" data-p="${idx}" data-i="${cidx}" data-d="-1" ${cidx === 0 ? 'disabled' : ''}>&uarr;</button>
                            <button class="btn btn-sm btn-outline mv-sub" data-p="${idx}" data-i="${cidx}" data-d="1" ${cidx === m.children.length - 1 ? 'disabled' : ''}>&darr;</button>
                            <button class="btn btn-sm btn-outline pick-menu-icon" data-id="${ch.id}">${ch.icon ? 'Change Icon' : 'Select Icon'}</button>
                            ${ch.icon ? `<button class="btn btn-sm btn-outline clear-menu-icon" data-id="${ch.id}">Remove Icon</button>` : ''}
                            <button class="btn btn-sm btn-outline toggle-menu-vis" data-id="${ch.id}">${ch.is_visible ? 'Hide' : 'Show'}</button>
                            <button class="btn btn-sm btn-outline add-sub-menu" data-pid="${ch.id}">+ Submenu</button>
                            <button class="btn btn-sm btn-plum edit-menu" data-id="${ch.id}">Edit</button>
                            <button class="btn btn-sm btn-danger del-menu" data-id="${ch.id}">Delete</button>
                          </div>
                        </div>
                        ${(ch.children || []).length ? `
                          <div class="menu-gchildren" data-list-pid="${ch.id}" style="margin-top:6px">
                            ${(ch.children || []).map((gch, gidx) => `
                              <div class="menu-gsub-row" draggable="true" data-drag-level="gsub" data-mid="${gch.id}" data-pid="${ch.id}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:4px 8px 4px 16px;border-left:2px solid var(--gold);margin-top:4px;background:var(--cream-soft);border-radius:4px">
                                <div>
                                  <span title="Drag to reorder" style="cursor:grab;color:var(--gold);margin-right:6px">&#9776;</span>
                                  <span><b>#${gch.display_order}</b> &#8627; ${esc(gch.label)}</span>
                                  ${lucideIconBadgeHtml(gch.icon || '')}
                                  <small style="color:var(--mut)"> (${esc(gch.url)})</small>
                                  <span class="badge ${gch.is_visible ? 'b-ok' : 'b-err'}">${gch.is_visible ? 'Visible' : 'Hidden'}</span>
                                </div>
                                <div style="display:flex;gap:5px;flex-wrap:wrap">
                                  <button class="btn btn-sm btn-outline mv-gsub" data-p="${idx}" data-c="${cidx}" data-i="${gidx}" data-d="-1" ${gidx === 0 ? 'disabled' : ''}>&uarr;</button>
                                  <button class="btn btn-sm btn-outline mv-gsub" data-p="${idx}" data-c="${cidx}" data-i="${gidx}" data-d="1" ${gidx === (ch.children || []).length - 1 ? 'disabled' : ''}>&darr;</button>
                                  <button class="btn btn-sm btn-outline pick-menu-icon" data-id="${gch.id}">${gch.icon ? 'Change Icon' : 'Icon'}</button>
                                  ${gch.icon ? `<button class="btn btn-sm btn-outline clear-menu-icon" data-id="${gch.id}">&times; Icon</button>` : ''}
                                  <button class="btn btn-sm btn-outline toggle-menu-vis" data-id="${gch.id}">${gch.is_visible ? 'Hide' : 'Show'}</button>
                                  <button class="btn btn-sm btn-plum edit-menu" data-id="${gch.id}">Edit</button>
                                  <button class="btn btn-sm btn-danger del-menu" data-id="${gch.id}">Delete</button>
                                </div>
                              </div>
                            `).join('')}
                          </div>
                        ` : ''}
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function bindMenusEvents() {
    const findMenuById = id => {
      for (const m of state.menus) {
        if (m.id === id) return m;
        for (const ch of (m.children || [])) {
          if (ch.id === id) return ch;
          const gch = (ch.children || []).find(g => g.id === id);
          if (gch) return gch;
        }
      }
      return null;
    };
    const saveMenuModeBtn = document.getElementById('save-menu-mode-btn');
    if (saveMenuModeBtn) {
      saveMenuModeBtn.onclick = async () => {
        const picked = root.querySelector('input[name="menu_open_mode"]:checked')?.value || 'hover';
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: { header_config: { menu_open_mode: picked } }
          });
          state.content = res.content || state.content;
          toast(`Menu opening behaviour set to ${picked === 'click' ? 'Click' : 'Hover'} & synced`);
          render();
        } catch (err) { toast(err.message, true); }
      };
    }

    const subPromosBtn = document.getElementById('mi-sub-promos');
    const subItemsBtn = document.getElementById('mi-sub-items');
    if (subPromosBtn) subPromosBtn.onclick = () => { state.menuImgSubtab = 'promos'; render(); };
    if (subItemsBtn) subItemsBtn.onclick = () => { state.menuImgSubtab = 'items'; state.menuItemDraft = null; render(); };

    const mpSel = document.getElementById('mp-menu-sel');
    if (mpSel) {
      mpSel.onchange = () => {
        state.menuPromoSelKey = mpSel.value;
        render();
      };
    }
    const mpDraft = ensureMenuPromosDraft();
    const mpKey = state.menuPromoSelKey || 'mega_all';
    if (!Array.isArray(mpDraft[mpKey])) mpDraft[mpKey] = [];
    const mpCards = mpDraft[mpKey];
    root.querySelectorAll('.mp-in').forEach(inp => {
      inp.oninput = () => {
        const c = mpCards[Number(inp.dataset.i)];
        if (c) c[inp.dataset.k] = inp.value;
      };
    });
    root.querySelectorAll('.mp-qpick').forEach(sel => {
      sel.onchange = () => {
        const c = mpCards[Number(sel.dataset.i)];
        if (c && sel.value) {
          c.url = sel.value;
          const urlInp = root.querySelector(`.mp-in[data-i="${sel.dataset.i}"][data-k="url"]`);
          if (urlInp) urlInp.value = sel.value;
        }
      };
    });
    root.querySelectorAll('.mp-chk').forEach(chk => {
      chk.onchange = () => {
        const c = mpCards[Number(chk.dataset.i)];
        if (c) c[chk.dataset.k] = chk.checked;
      };
    });
    root.querySelectorAll('.mp-upload').forEach(inp => {
      inp.onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'menus');
        fd.append('files', e.target.files[0]);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          const c = mpCards[Number(inp.dataset.i)];
          if (c) { c.image = res.files[0].url; render(); }
          toast('Menu promo image uploaded');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.mp-pick-img').forEach(b => {
      b.onclick = () => {
        const i = Number(b.dataset.i);
        openMediaPicker(url => { if (mpCards[i]) { mpCards[i].image = url; render(); } }, 'menus');
      };
    });
    root.querySelectorAll('.mp-clear-img').forEach(b => {
      b.onclick = () => {
        if (!confirm('Remove this image from the card?')) return;
        const c = mpCards[Number(b.dataset.i)];
        if (c) { c.image = ''; render(); }
      };
    });
    root.querySelectorAll('.mp-del-card').forEach(b => {
      b.onclick = () => {
        if (!confirm('Delete this menu image card?')) return;
        mpCards.splice(Number(b.dataset.i), 1);
        render();
      };
    });
    const mpAddBtn = document.getElementById('mp-add-card-btn');
    if (mpAddBtn) {
      mpAddBtn.onclick = () => {
        mpCards.push({ image: 'images/hero-experience.jpg', subtitle: 'Featured', title: 'Explore Jewellery', url: '#/shop/', pos: '50% 50%', open_in_new_tab: false, is_active: true });
        render();
      };
    }
    const mpResetBtn = document.getElementById('mp-reset-btn');
    if (mpResetBtn) {
      mpResetBtn.onclick = () => {
        if (!DEFAULT_ADMIN_MENU_PROMOS[mpKey]) return;
        mpDraft[mpKey] = DEFAULT_ADMIN_MENU_PROMOS[mpKey].map(x => ({ ...x }));
        render();
      };
    }
    const mpSaveBtn = document.getElementById('mp-save-btn');
    if (mpSaveBtn) {
      mpSaveBtn.onclick = async () => {
        for (let idx = 0; idx < mpCards.length; idx++) {
          const card = mpCards[idx];
          const urlVal = String(card.url || '').trim();
          if (/^(?:javascript|vbscript|data):/i.test(urlVal)) {
            return toast(`Card #${idx + 1}: Invalid destination URL protocol.`, true);
          }
          if (card.is_active !== false && !String(card.image || '').trim()) {
            return toast(`Card #${idx + 1}: Visible cards must have an image URL (upload one, pick from library, or hide/delete the card).`, true);
          }
        }
        mpSaveBtn.disabled = true;
        const origTxt = mpSaveBtn.textContent;
        mpSaveBtn.textContent = 'Saving...';
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: { header_config: { menu_promos: mpDraft } }
          });
          state.content = res.content || state.content;
          state.menuPromosDraft = null;
          toast('Menu images and destination links saved & synced');
          render();
        } catch (err) {
          toast(err.message, true);
        } finally {
          mpSaveBtn.disabled = false;
          mpSaveBtn.textContent = origTxt;
        }
      };
    }

    // Menu Item Images & Links quick editor
    const itemDraft = state.menuImgSubtab === 'items' ? ensureMenuItemDraft() : [];
    root.querySelectorAll('.mi-in').forEach(inp => {
      inp.oninput = () => {
        const it = itemDraft[Number(inp.dataset.i)];
        if (it) it[inp.dataset.k] = inp.value;
      };
    });
    root.querySelectorAll('.mi-upload').forEach(inp => {
      inp.onchange = async e => {
        if (!e.target.files.length) return;
        const fd = new FormData();
        fd.append('folder', 'menus');
        fd.append('files', e.target.files[0]);
        try {
          const res = await api('/api/admin/media/upload', { method: 'POST', body: fd });
          const it = itemDraft[Number(inp.dataset.i)];
          if (it) { it.image = res.files[0].url; render(); }
          toast('Menu item image uploaded');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.mi-pick').forEach(b => {
      b.onclick = () => {
        const idx = Number(b.dataset.i);
        openMediaPicker(url => {
          if (itemDraft[idx]) { itemDraft[idx].image = url; render(); }
        }, 'menus');
      };
    });
    root.querySelectorAll('.mi-del-img').forEach(b => {
      b.onclick = () => {
        const it = itemDraft[Number(b.dataset.i)];
        if (!it || !confirm(`Delete image assigned to "${it.label}"?`)) return;
        it.image = '';
        render();
      };
    });
    const saveAllItemsBtn = document.getElementById('mi-save-all-btn');
    if (saveAllItemsBtn) {
      saveAllItemsBtn.onclick = async () => {
        const nextImgs = {};
        const urlUpdates = [];
        for (const it of itemDraft) {
          const u = String(it.url || '').trim() || '#/';
          if (/^(?:javascript|vbscript|data):/i.test(u)) {
            return toast(`"${it.label}": Invalid destination URL.`, true);
          }
          nextImgs[String(it.id)] = String(it.image || '').trim();
          if (u !== it.orig_url) urlUpdates.push({ id: it.id, url: u });
        }
        saveAllItemsBtn.disabled = true;
        const origTxt = saveAllItemsBtn.textContent;
        saveAllItemsBtn.textContent = 'Saving...';
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: { header_config: { menu_item_images: nextImgs } }
          });
          state.content = res.content || state.content;
          for (const upd of urlUpdates) {
            await api(`/api/admin/menus/${upd.id}`, { method: 'PUT', body: { url: upd.url } });
          }
          state.menuItemDraft = null;
          toast('Menu item images & links saved permanently');
          await loadTabData('menus');
        } catch (err) {
          toast(err.message, true);
        } finally {
          saveAllItemsBtn.disabled = false;
          saveAllItemsBtn.textContent = origTxt;
        }
      };
    }

    document.getElementById('btn-add-menu').onclick = () => openMenuModal(null, null, 'Add New Main Menu');
    document.getElementById('btn-add-dropdown').onclick = () => openMenuModal(null, state.menus[0]?.id || null, 'Add New Dropdown Menu');
    document.getElementById('btn-add-submenu').onclick = () => {
      const firstParent = state.menus.find(x => (x.children || []).length)?.children?.[0]?.id || state.menus[0]?.id || null;
      openMenuModal(null, firstParent, 'Add New Submenu');
    };
    root.querySelectorAll('.toggle-menu-vis').forEach(b => {
      b.onclick = async () => {
        const m = findMenuById(Number(b.dataset.id));
        if (!m) return;
        try {
          await api(`/api/admin/menus/${m.id}`, { method: 'PUT', body: { is_visible: !m.is_visible } });
          toast(`Menu "${m.label}" ${!m.is_visible ? 'enabled' : 'hidden'}`);
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.add-sub-menu').forEach(b => {
      b.onclick = () => openMenuModal(null, Number(b.dataset.pid));
    });
    root.querySelectorAll('.edit-menu').forEach(b => {
      b.onclick = () => {
        const m = findMenuById(Number(b.dataset.id));
        if (m) openMenuModal(m);
      };
    });
    root.querySelectorAll('.pick-menu-icon').forEach(b => {
      b.onclick = () => {
        const m = findMenuById(Number(b.dataset.id));
        if (!m) return;
        openLucideIconPicker(m.icon || '', async nextIcon => {
          try {
            await api(`/api/admin/menus/${m.id}`, { method: 'PUT', body: { icon: nextIcon } });
            toast(nextIcon ? `Icon "${nextIcon}" assigned to "${m.label}"` : `Icon removed from "${m.label}"`);
            await loadTabData('menus');
          } catch (err) { toast(err.message, true); }
        });
      };
    });
    root.querySelectorAll('.clear-menu-icon').forEach(b => {
      b.onclick = async () => {
        const m = findMenuById(Number(b.dataset.id));
        if (!m) return;
        try {
          await api(`/api/admin/menus/${m.id}`, { method: 'PUT', body: { icon: '' } });
          toast(`Icon removed from "${m.label}"`);
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.del-menu').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this menu item (and any dropdown/submenu items under it)?')) return;
        try {
          await api(`/api/admin/menus/${b.dataset.id}`, { method: 'DELETE' });
          toast('Menu item deleted');
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.mv-menu').forEach(b => {
      b.onclick = async () => {
        const i = Number(b.dataset.i), d = Number(b.dataset.d);
        const arr = state.menus.slice();
        const [item] = arr.splice(i, 1);
        arr.splice(i + d, 0, item);
        try {
          await api('/api/admin/menus/reorder', { method: 'PATCH', body: { ordered_ids: arr.map(x => x.id) } });
          toast('Main menu order updated');
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.mv-sub').forEach(b => {
      b.onclick = async () => {
        const pIdx = Number(b.dataset.p), i = Number(b.dataset.i), d = Number(b.dataset.d);
        const arr = state.menus[pIdx].children.slice();
        const [item] = arr.splice(i, 1);
        arr.splice(i + d, 0, item);
        try {
          await api('/api/admin/menus/reorder', { method: 'PATCH', body: { ordered_ids: arr.map(x => x.id) } });
          toast('Dropdown order updated');
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.mv-gsub').forEach(b => {
      b.onclick = async () => {
        const pIdx = Number(b.dataset.p), cIdx = Number(b.dataset.c), i = Number(b.dataset.i), d = Number(b.dataset.d);
        const arr = state.menus[pIdx].children[cIdx].children.slice();
        const [item] = arr.splice(i, 1);
        arr.splice(i + d, 0, item);
        try {
          await api('/api/admin/menus/reorder', { method: 'PATCH', body: { ordered_ids: arr.map(x => x.id) } });
          toast('Submenu order updated');
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      };
    });

    // Drag & Drop Reorder within same sibling level
    let dragInfo = null;
    root.querySelectorAll('[data-drag-level][data-mid]').forEach(el => {
      el.addEventListener('dragstart', e => {
        e.stopPropagation();
        dragInfo = { level: el.dataset.dragLevel, id: Number(el.dataset.mid), pid: el.dataset.pid };
        e.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragover', e => {
        if (!dragInfo) return;
        if (el.dataset.dragLevel === dragInfo.level && el.dataset.pid === dragInfo.pid && Number(el.dataset.mid) !== dragInfo.id) {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = 'move';
        }
      });
      el.addEventListener('drop', async e => {
        if (!dragInfo) return;
        const targetId = Number(el.dataset.mid);
        if (el.dataset.dragLevel !== dragInfo.level || el.dataset.pid !== dragInfo.pid || targetId === dragInfo.id) return;
        e.preventDefault();
        e.stopPropagation();
        let siblings = [];
        if (dragInfo.level === 'root') siblings = state.menus.slice();
        else if (dragInfo.level === 'sub') {
          const parent = state.menus.find(x => String(x.id) === dragInfo.pid);
          siblings = parent ? parent.children.slice() : [];
        } else {
          for (const m of state.menus) {
            const sub = (m.children || []).find(c => String(c.id) === dragInfo.pid);
            if (sub) { siblings = sub.children.slice(); break; }
          }
        }
        const fromIdx = siblings.findIndex(x => x.id === dragInfo.id);
        const toIdx = siblings.findIndex(x => x.id === targetId);
        dragInfo = null;
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = siblings.splice(fromIdx, 1);
        siblings.splice(toIdx, 0, moved);
        try {
          await api('/api/admin/menus/reorder', { method: 'PATCH', body: { ordered_ids: siblings.map(x => x.id) } });
          toast('Menu order updated');
          await loadTabData('menus');
        } catch (err) { toast(err.message, true); }
      });
    });
  }

  // ---- WhatsApp & Contact Management ----
  function renderContacts() {
    const ct = state.content || {};
    const waList = ct.whatsapp_numbers || [];
    const phList = ct.contact_numbers || [];
    const emList = ct.contact_emails || [];
    const det = ct.contact_details || {};

    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head">
            <h3>WhatsApp Numbers (${waList.length})</h3>
            <button class="btn btn-plum btn-sm" id="add-wa-btn">+ Add WhatsApp</button>
          </div>
          <div class="panel-body">
            ${waList.map((w, i) => `
              <div class="menu-tree-item">
                <div class="form-grid">
                  <div class="field"><label>Label</label><input class="wa-in" data-i="${i}" data-k="label" type="text" value="${esc(w.label)}"></div>
                  <div class="field"><label>WhatsApp Number (with country code)</label><input class="wa-in" data-i="${i}" data-k="number" type="text" value="${esc(w.number)}" placeholder="919843144252"></div>
                  <div class="field full"><label>Default Greeting Message</label><input class="wa-in" data-i="${i}" data-k="default_message" type="text" value="${esc(w.default_message || '')}"></div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;flex-wrap:wrap;gap:8px">
                  <div class="check-row">
                    <label><input type="radio" name="wa_primary" class="wa-prim" data-i="${i}" ${w.is_primary ? 'checked' : ''}> Primary</label>
                    <label><input type="checkbox" class="wa-act" data-i="${i}" ${w.is_active !== false ? 'checked' : ''}> Active</label>
                  </div>
                  <div style="display:flex;gap:6px">
                    <a class="btn btn-sm btn-outline" target="_blank" rel="noopener" href="https://wa.me/${esc(String(w.number || '').replace(/\D/g, ''))}">Test Link</a>
                    <button class="btn btn-sm btn-danger del-wa" data-i="${i}">Delete</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3>Contact Phone Numbers (${phList.length})</h3>
            <button class="btn btn-plum btn-sm" id="add-ph-btn">+ Add Phone</button>
          </div>
          <div class="panel-body">
            ${phList.map((p, i) => `
              <div class="menu-tree-item">
                <div class="form-grid">
                  <div class="field"><label>Label</label><input class="ph-in" data-i="${i}" data-k="label" type="text" value="${esc(p.label)}"></div>
                  <div class="field"><label>Display Number</label><input class="ph-in" data-i="${i}" data-k="display" type="text" value="${esc(p.display)}"></div>
                  <div class="field full"><label>Dial Number (tel:)</label><input class="ph-in" data-i="${i}" data-k="dial" type="text" value="${esc(p.dial)}"></div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
                  <div class="check-row">
                    <label><input type="checkbox" class="ph-prim" data-i="${i}" ${p.is_primary ? 'checked' : ''}> Primary</label>
                    <label><input type="checkbox" class="ph-act" data-i="${i}" ${p.is_active !== false ? 'checked' : ''}> Active</label>
                  </div>
                  <button class="btn btn-sm btn-danger del-ph" data-i="${i}">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="two-col">
        <div class="panel">
          <div class="panel-head">
            <h3>Email Addresses (${emList.length})</h3>
            <button class="btn btn-plum btn-sm" id="add-em-btn">+ Add Email</button>
          </div>
          <div class="panel-body">
            ${emList.map((em, i) => `
              <div class="menu-tree-item">
                <div class="form-grid">
                  <div class="field"><label>Label</label><input class="em-in" data-i="${i}" data-k="label" type="text" value="${esc(em.label)}"></div>
                  <div class="field"><label>Email Address</label><input class="em-in" data-i="${i}" data-k="email" type="email" value="${esc(em.email)}"></div>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px">
                  <div class="check-row">
                    <label><input type="radio" name="em_primary" class="em-prim" data-i="${i}" ${em.is_primary ? 'checked' : ''}> Primary</label>
                    <label><input type="checkbox" class="em-act" data-i="${i}" ${em.is_active !== false ? 'checked' : ''}> Active</label>
                  </div>
                  <button class="btn btn-sm btn-danger del-em" data-i="${i}">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Showroom Address &amp; Sync</h3></div>
          <div class="panel-body">
            <div class="field">
              <label>Showroom Address</label>
              <textarea id="ct-addr" rows="3">${esc(det.address || '')}</textarea>
            </div>
            <div class="field">
              <label>Google Maps Embed URL (optional)</label>
              <input id="ct-map" type="url" value="${esc(det.map_embed || '')}" placeholder="Leave blank to keep existing map">
            </div>
            <button class="btn btn-plum" id="save-contacts-btn">Save &amp; Sync All Contact Settings</button>
          </div>
        </div>
      </div>
    `;
  }

  function bindContactsEvents() {
    const ct = state.content;
    ct.whatsapp_numbers = ct.whatsapp_numbers || [];
    ct.contact_numbers = ct.contact_numbers || [];
    ct.contact_emails = ct.contact_emails || [];

    root.querySelectorAll('.wa-in').forEach(el => { el.oninput = () => { ct.whatsapp_numbers[Number(el.dataset.i)][el.dataset.k] = el.value; }; });
    root.querySelectorAll('.wa-prim').forEach(el => { el.onchange = () => { ct.whatsapp_numbers.forEach((w, idx) => w.is_primary = idx === Number(el.dataset.i)); }; });
    root.querySelectorAll('.wa-act').forEach(el => { el.onchange = () => { ct.whatsapp_numbers[Number(el.dataset.i)].is_active = el.checked; }; });
    root.querySelectorAll('.del-wa').forEach(b => { b.onclick = () => { if (!confirm('Delete this WhatsApp number?')) return; ct.whatsapp_numbers.splice(Number(b.dataset.i), 1); render(); }; });
    document.getElementById('add-wa-btn').onclick = () => { ct.whatsapp_numbers.push({ id: 'wa' + Date.now(), label: 'Support Desk', number: '91', default_message: 'Hello Shree Devi Jewellers', is_primary: ct.whatsapp_numbers.length === 0, is_active: true }); render(); };

    root.querySelectorAll('.ph-in').forEach(el => { el.oninput = () => { ct.contact_numbers[Number(el.dataset.i)][el.dataset.k] = el.value; }; });
    root.querySelectorAll('.ph-prim').forEach(el => { el.onchange = () => { ct.contact_numbers[Number(el.dataset.i)].is_primary = el.checked; }; });
    root.querySelectorAll('.ph-act').forEach(el => { el.onchange = () => { ct.contact_numbers[Number(el.dataset.i)].is_active = el.checked; }; });
    root.querySelectorAll('.del-ph').forEach(b => { b.onclick = () => { if (!confirm('Delete this phone number?')) return; ct.contact_numbers.splice(Number(b.dataset.i), 1); render(); }; });
    document.getElementById('add-ph-btn').onclick = () => { ct.contact_numbers.push({ id: 'ph' + Date.now(), label: 'Showroom', display: '', dial: '', is_primary: false, is_active: true }); render(); };

    root.querySelectorAll('.em-in').forEach(el => { el.oninput = () => { ct.contact_emails[Number(el.dataset.i)][el.dataset.k] = el.value; }; });
    root.querySelectorAll('.em-prim').forEach(el => { el.onchange = () => { ct.contact_emails.forEach((e, idx) => e.is_primary = idx === Number(el.dataset.i)); }; });
    root.querySelectorAll('.em-act').forEach(el => { el.onchange = () => { ct.contact_emails[Number(el.dataset.i)].is_active = el.checked; }; });
    root.querySelectorAll('.del-em').forEach(b => { b.onclick = () => { if (!confirm('Delete this email address?')) return; ct.contact_emails.splice(Number(b.dataset.i), 1); render(); }; });
    document.getElementById('add-em-btn').onclick = () => { ct.contact_emails.push({ id: 'em' + Date.now(), label: 'Enquiries', email: '', is_primary: ct.contact_emails.length === 0, is_active: true }); render(); };

    document.getElementById('save-contacts-btn').onclick = async () => {
      try {
        const res = await api('/api/admin/content', {
          method: 'PUT',
          body: {
            whatsapp_numbers: ct.whatsapp_numbers,
            contact_numbers: ct.contact_numbers,
            contact_emails: ct.contact_emails,
            contact_details: {
              ...(ct.contact_details || {}),
              address: document.getElementById('ct-addr').value.trim(),
              map_embed: document.getElementById('ct-map').value.trim()
            }
          }
        });
        state.content = res.content;
        toast('WhatsApp & Contact settings synced across website');
        render();
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---- Header & Footer Management ----
  function renderHeaderFooter() {
    const ct = state.content || {};
    const hc = ct.header_config || { logo: 'images/logo.png', bg_color: '#fcf6ec', nav_bg: '#580c31', nav_text: '#ffffff', accent_color: '#c8963e', show_rate_bar: true, show_search: true, show_phone: true, show_wishlist: true, show_account: true, show_bag: true, marquee_enabled: true, marquee_text: 'Sales between 10:30 AM and 8:30 PM will be invoiced on the same day. Purchases made after 8:30 PM will be accounted for the next day.' };
    const fc = ct.footer_config || { logo: 'images/logo-gold.png', bg_color: '#3b0021', text_color: '#d9c3bb', accent_color: '#e2b566', show_social: true, show_contact: true, custom_sections: [] };
    const ft = ct.footer_content || {};
    const soc = ct.social_links || {};
    const secs = fc.custom_sections || [];
    const defMqText = 'Sales between 10:30 AM and 8:30 PM will be invoiced on the same day. Purchases made after 8:30 PM will be accounted for the next day.';
    const socPlatforms = [
      ['instagram', 'Instagram URL', 'https://instagram.com/...'],
      ['facebook', 'Facebook URL', 'https://facebook.com/...'],
      ['whatsapp', 'WhatsApp URL', 'https://wa.me/919843144252'],
      ['youtube', 'YouTube URL', 'https://youtube.com/@...']
    ];

    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Header Settings</h3><button class="btn btn-sm btn-outline" id="hf-edit-menus">Manage Menus &rarr;</button></div>
          <div class="panel-body form-grid">
            <div class="field full">
              <label>Header Logo</label>
              <div style="display:flex;gap:10px;align-items:center">
                <img class="thumb" style="width:110px;object-fit:contain" src="${esc(imgSrc(hc.logo))}" alt="">
                <button type="button" class="btn btn-sm btn-outline" id="hf-pick-hlogo">Choose / Upload Logo</button>
              </div>
            </div>
            <div class="field full"><label>Top Announcement Strip Text</label><input id="hf-strip" type="text" value="${esc(ct.strip_text || '')}"></div>
            <div class="field full">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
                <label style="margin:0">Top Scrolling Marquee Announcement</label>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="hf-mq-on" ${hc.marquee_enabled !== false ? 'checked' : ''} style="width:auto"> Enable Marquee</label>
              </div>
              <textarea id="hf-mq-txt" rows="2">${esc(hc.marquee_text || defMqText)}</textarea>
              <small style="color:var(--mut)">Timings like 10:30 AM and 8:30 PM are automatically highlighted in bold on the storefront.</small>
            </div>
            <div class="field"><label>Header Background</label><input id="hf-hbg" type="color" value="${esc(hc.bg_color || '#fcf6ec')}" style="height:40px"></div>
            <div class="field"><label>Nav Bar Background</label><input id="hf-nbg" type="color" value="${esc(hc.nav_bg || '#580c31')}" style="height:40px"></div>
            <div class="field"><label>Nav Link Text</label><input id="hf-ntxt" type="color" value="${esc(hc.nav_text || '#ffffff')}" style="height:40px"></div>
            <div class="field"><label>Gold Accent Color</label><input id="hf-acc" type="color" value="${esc(hc.accent_color || '#c8963e')}" style="height:40px"></div>
            <div class="field full">
              <div class="check-row">
                <label><input type="checkbox" id="hf-rate" ${hc.show_rate_bar !== false ? 'checked' : ''}> Rate Ticker</label>
                <label><input type="checkbox" id="hf-search" ${hc.show_search !== false ? 'checked' : ''}> Search Bar</label>
                <label><input type="checkbox" id="hf-phone" ${hc.show_phone !== false ? 'checked' : ''}> Phone Pill</label>
                <label><input type="checkbox" id="hf-wish" ${hc.show_wishlist !== false ? 'checked' : ''}> Wishlist</label>
                <label><input type="checkbox" id="hf-accnt" ${hc.show_account !== false ? 'checked' : ''}> Account</label>
                <label><input type="checkbox" id="hf-bag" ${hc.show_bag !== false ? 'checked' : ''}> Shopping Bag</label>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Footer Settings &amp; Sections</h3><button class="btn btn-sm btn-outline" id="hf-add-sec">+ Add Footer Section</button></div>
          <div class="panel-body form-grid">
            <div class="field full">
              <label>Footer Logo</label>
              <div style="display:flex;gap:10px;align-items:center">
                <img class="thumb" style="width:110px;object-fit:contain;background:#3b0021;padding:6px" src="${esc(imgSrc(fc.logo))}" alt="">
                <button type="button" class="btn btn-sm btn-outline" id="hf-pick-flogo">Choose / Upload Footer Logo</button>
              </div>
            </div>
            <div class="field full"><label>Footer Brand Tagline</label><textarea id="hf-tag" rows="2">${esc(ft.tagline || '')}</textarea></div>
            <div class="field full"><label>Copyright Line</label><input id="hf-copy" type="text" value="${esc(ft.copyright || '')}"></div>
            <div class="field"><label>Footer Background</label><input id="hf-fbg" type="color" value="${esc(fc.bg_color || '#3b0021')}" style="height:40px"></div>
            <div class="field"><label>Footer Text Color</label><input id="hf-ftxt" type="color" value="${esc(fc.text_color || '#d9c3bb')}" style="height:40px"></div>
            <div class="field full">
              <div class="check-row">
                <label><input type="checkbox" id="hf-fsoc" ${fc.show_social !== false ? 'checked' : ''}> Show Social Links</label>
                <label><input type="checkbox" id="hf-fcon" ${fc.show_contact !== false ? 'checked' : ''}> Show Visit Us Contact Column</label>
              </div>
              <small style="color:var(--mut);display:block;margin-top:6px">Footer Divider Animation is stopped globally (static gold divider preserved across desktop, tablet &amp; mobile).</small>
            </div>
            <div class="field full">
              ${secs.map((sec, i) => `
                <div class="menu-tree-item">
                  <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px">
                    <input class="fsec-title" data-i="${i}" type="text" value="${esc(sec.title)}" placeholder="Section Heading">
                    <button type="button" class="btn btn-sm btn-outline add-fsec-link" data-i="${i}">+ Link</button>
                    <button type="button" class="btn btn-sm btn-danger del-fsec" data-i="${i}">Remove</button>
                  </div>
                  ${(sec.links || []).map((lk, li) => `
                    <div style="display:flex;gap:6px;margin-bottom:6px">
                      <input class="flink-in" data-si="${i}" data-li="${li}" data-k="label" type="text" value="${esc(lk.label)}" placeholder="Link label">
                      <input class="flink-in" data-si="${i}" data-li="${li}" data-k="url" type="text" value="${esc(lk.url)}" placeholder="#/page/...">
                      <button type="button" class="btn btn-sm btn-danger del-flink" data-si="${i}" data-li="${li}">&times;</button>
                    </div>
                  `).join('')}
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <div class="panel" id="social-media-panel" style="margin-bottom:20px">
        <div class="panel-head">
          <h3>Social Media Links (Footer Icons)</h3>
          <button class="btn btn-plum btn-sm" id="hf-save-social">Save Social Media Links</button>
        </div>
        <div class="panel-body">
          <p style="font-size:13px;color:var(--mut);margin-bottom:12px">Only platforms that are <b>Enabled</b> and have a non-empty URL appear as clickable icons in the website footer (opening in a new tab).</p>
          <div class="form-grid">
            ${socPlatforms.map(([k, lbl, ph]) => {
              const enKey = `${k}_enabled`;
              const isEn = soc[enKey] !== undefined ? Boolean(soc[enKey]) : Boolean(soc[k]);
              return `
                <div class="field" style="background:#fbf4ea;border:1px solid #e6d5c0;padding:12px;border-radius:8px">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                    <label style="margin:0;font-weight:600;color:var(--plum)">${lbl}</label>
                    <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer">
                      <input type="checkbox" class="soc-en" data-k="${k}" ${isEn ? 'checked' : ''} style="width:auto">
                      <span>Enable</span>
                    </label>
                  </div>
                  <input class="soc-url" data-k="${k}" type="url" value="${esc(soc[k] || '')}" placeholder="${ph}">
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Live Header &amp; Footer Preview</h3>
          <button class="btn btn-plum" id="hf-save">Save Header &amp; Footer</button>
        </div>
        <div class="panel-body">
          <div class="preview-frame" id="hf-preview">
            ${hc.marquee_enabled !== false ? `<div style="background:#580c31;color:#fff;padding:5px 14px;font-size:11.5px;border-bottom:1px solid #c8963e44;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(hc.marquee_text || defMqText)}</div>` : ''}
            <div style="background:${esc(hc.nav_bg || '#580c31')};color:#fff;padding:7px 16px;font-size:12px;display:flex;justify-content:space-between">
              <span>${esc(ct.strip_text || '')}</span>
              <span style="color:${esc(hc.accent_color || '#c8963e')}">GOLD 22 KT/1g · Live Rate</span>
            </div>
            <div style="background:${esc(hc.bg_color || '#fcf6ec')};padding:12px 18px;display:flex;align-items:center;justify-content:space-between;gap:14px">
              <img src="${esc(imgSrc(hc.logo))}" style="height:44px">
              <div style="flex:1;max-width:260px;border:1px solid #dcc9b3;background:#fff;padding:6px 12px;font-size:12px;color:#7d6a72">Search jewellery...</div>
              <div style="font-size:12px;color:var(--plum)">Wishlist &middot; Account &middot; Bag</div>
            </div>
            <div style="background:${esc(hc.nav_bg || '#580c31')};color:${esc(hc.nav_text || '#fff')};padding:10px 18px;font-size:12.5px;display:flex;gap:18px;justify-content:center;flex-wrap:wrap">
              <span>HOME</span><span>ABOUT US</span><span>ALL JEWELLERY</span><span>GOLD</span><span>SILVER</span><span>MUGAPPU CHAIN</span><span>CONTACT US</span>
            </div>
            <div style="padding:18px;text-align:center;color:var(--mut);font-size:12px;background:#fff">[ Storefront Page Content Area ]</div>
            <div style="background:${esc(fc.bg_color || '#3b0021')};color:${esc(fc.text_color || '#d9c3bb')};padding:20px;display:grid;grid-template-columns:1.4fr 1fr 1fr;gap:16px;font-size:12.5px">
              <div><img src="${esc(imgSrc(fc.logo))}" style="height:42px;margin-bottom:8px"><p>${esc(ft.tagline || '')}</p></div>
              <div><b style="color:${esc(fc.accent_color || '#e2b566')}">SHOP</b><br>916 Gold<br>92.5 Silver<br>Mugappu Chain</div>
              <div><b style="color:${esc(fc.accent_color || '#e2b566')}">${esc(secs[0]?.title || 'COMPANY')}</b><br>About Us<br>Contact</div>
            </div>
            <div style="background:${esc(fc.bg_color || '#3b0021')};color:${esc(fc.text_color || '#d9c3bb')};text-align:center;padding:8px;border-top:1px solid rgba(255,255,255,.15);font-size:11.5px">${esc(ft.copyright || '')}</div>
          </div>
        </div>
      </div>
    `;
  }

  function bindHeaderFooterEvents() {
    const ct = state.content;
    ct.header_config = ct.header_config || { logo: 'images/logo.png' };
    ct.footer_config = ct.footer_config || { logo: 'images/logo-gold.png', custom_sections: [] };
    ct.footer_config.custom_sections = ct.footer_config.custom_sections || [];

    document.getElementById('hf-edit-menus').onclick = () => switchTab('menus');
    document.getElementById('hf-pick-hlogo').onclick = () => openMediaPicker(url => { ct.header_config.logo = url; render(); }, 'content');
    document.getElementById('hf-pick-flogo').onclick = () => openMediaPicker(url => { ct.footer_config.logo = url; render(); }, 'content');

    document.getElementById('hf-add-sec').onclick = () => {
      ct.footer_config.custom_sections.push({ title: 'Quick Links', links: [{ label: 'Shop Gold', url: '#/shop/916%20Gold%20Jewellery' }] });
      render();
    };
    root.querySelectorAll('.fsec-title').forEach(el => { el.oninput = () => { ct.footer_config.custom_sections[Number(el.dataset.i)].title = el.value; }; });
    root.querySelectorAll('.del-fsec').forEach(b => { b.onclick = () => { ct.footer_config.custom_sections.splice(Number(b.dataset.i), 1); render(); }; });
    root.querySelectorAll('.add-fsec-link').forEach(b => { b.onclick = () => { ct.footer_config.custom_sections[Number(b.dataset.i)].links.push({ label: 'New Link', url: '#/' }); render(); }; });
    root.querySelectorAll('.flink-in').forEach(el => { el.oninput = () => { ct.footer_config.custom_sections[Number(el.dataset.si)].links[Number(el.dataset.li)][el.dataset.k] = el.value; }; });
    root.querySelectorAll('.del-flink').forEach(b => { b.onclick = () => { ct.footer_config.custom_sections[Number(b.dataset.si)].links.splice(Number(b.dataset.li), 1); render(); }; });

    const collectSocialPayload = () => {
      const out = {};
      root.querySelectorAll('.soc-url').forEach(inp => { out[inp.dataset.k] = inp.value.trim(); });
      root.querySelectorAll('.soc-en').forEach(chk => { out[`${chk.dataset.k}_enabled`] = chk.checked; });
      return out;
    };

    const saveSocBtn = document.getElementById('hf-save-social');
    if (saveSocBtn) {
      saveSocBtn.onclick = async () => {
        try {
          const res = await api('/api/admin/content', {
            method: 'PUT',
            body: { social_links: collectSocialPayload() }
          });
          state.content = res.content;
          toast('Social media links saved & synced to footer');
          render();
        } catch (err) { toast(err.message, true); }
      };
    }

    document.getElementById('hf-save').onclick = async () => {
      const nextHeader = {
        ...ct.header_config,
        bg_color: document.getElementById('hf-hbg').value,
        nav_bg: document.getElementById('hf-nbg').value,
        nav_text: document.getElementById('hf-ntxt').value,
        accent_color: document.getElementById('hf-acc').value,
        show_rate_bar: document.getElementById('hf-rate').checked,
        show_search: document.getElementById('hf-search').checked,
        show_phone: document.getElementById('hf-phone').checked,
        show_wishlist: document.getElementById('hf-wish').checked,
        show_account: document.getElementById('hf-accnt').checked,
        show_bag: document.getElementById('hf-bag').checked,
        marquee_enabled: document.getElementById('hf-mq-on').checked,
        marquee_text: document.getElementById('hf-mq-txt').value.trim()
      };
      const nextFooter = {
        ...ct.footer_config,
        bg_color: document.getElementById('hf-fbg').value,
        text_color: document.getElementById('hf-ftxt').value,
        show_social: document.getElementById('hf-fsoc').checked,
        show_contact: document.getElementById('hf-fcon').checked,
        divider_animation: false
      };
      try {
        const res = await api('/api/admin/content', {
          method: 'PUT',
          body: {
            strip_text: document.getElementById('hf-strip').value.trim(),
            header_config: nextHeader,
            footer_config: nextFooter,
            social_links: collectSocialPayload(),
            footer_content: {
              tagline: document.getElementById('hf-tag').value.trim(),
              copyright: document.getElementById('hf-copy').value.trim()
            }
          }
        });
        state.content = res.content;
        toast('Header & Footer saved & synced');
        render();
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---- Dynamic Button Link Management ----
  function renderButtonLinks() {
    const pages = ['all', ...new Set(state.buttonLinks.map(b => b.page_name))];
    const q = (state.buttonLinkFilter.search || '').trim().toLowerCase();
    const filtered = state.buttonLinks.filter(b => {
      if (state.buttonLinkFilter.page !== 'all' && b.page_name !== state.buttonLinkFilter.page) return false;
      if (q && !`${b.page_name} ${b.button_name} ${b.button_url} ${b.button_key}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return `
      <div class="panel">
        <div class="panel-head">
          <h3>Dynamic Button Link Management (${filtered.length} / ${state.buttonLinks.length})</h3>
          <button class="btn btn-plum btn-sm" id="btn-add-button-link">+ Add Button Link</button>
        </div>
        <div class="panel-body">
          <div class="notice-gold">
            Manage button URLs, link targets (Same Tab / New Tab), and Enable/Disable visibility across About Us (Gold, Silver, Mugappu Chain, Customized Jewellery), Home, Global CTA, Product Pages, and custom/future pages. Changes sync immediately to the live website.
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">
            <select id="bl-filter-page" style="max-width:240px">
              ${pages.map(pg => `<option value="${esc(pg)}" ${state.buttonLinkFilter.page === pg ? 'selected' : ''}>${pg === 'all' ? 'All Pages' : esc(pg)}</option>`).join('')}
            </select>
            <input id="bl-filter-search" type="text" value="${esc(state.buttonLinkFilter.search)}" placeholder="Search by page, button name or URL..." style="flex:1;min-width:220px">
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Page Name</th>
                  <th>Button Name</th>
                  <th>Button URL</th>
                  <th>Target</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length ? filtered.map(b => `
                  <tr>
                    <td><span class="badge b-plum">${esc(b.page_name)}</span></td>
                    <td>
                      <b>${esc(b.button_name)}</b>
                      <div style="font-size:11.5px;color:var(--mut)">Key: <code>${esc(b.button_key)}</code></div>
                    </td>
                    <td style="max-width:340px;word-break:break-all;font-size:12.5px">
                      ${b.button_url ? `<a href="${esc(b.button_url)}" target="_blank" rel="noopener" style="color:var(--wine)">${esc(b.button_url)}</a>` : '<span style="color:var(--mut)">Auto (Primary WhatsApp Number)</span>'}
                    </td>
                    <td>${b.link_target === '_blank' ? '<span class="badge b-gold">New Tab</span>' : '<span class="badge">Same Tab</span>'}</td>
                    <td>
                      <button type="button" class="btn btn-sm ${b.is_enabled ? 'btn-gold' : 'btn-outline'} toggle-bl-enable" data-id="${b.id}">
                        ${b.is_enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <button type="button" class="btn btn-sm btn-plum edit-bl" data-id="${b.id}">Edit</button>
                        ${!b.is_system ? `<button type="button" class="btn btn-sm btn-danger del-bl" data-id="${b.id}">Delete</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:20px">No button links match your filter.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function openButtonLinkModal(btnObj = null) {
    const b = btnObj || { page_name: 'About Us', button_name: '', button_key: '', button_url: '#/', link_target: '_self', is_enabled: true };
    const quickRoutes = [
      ['Home Page (#/)', '#/'],
      ['About Us (#/about)', '#/about'],
      ['Shop All Jewellery (#/shop/)', '#/shop/'],
      ['Contact Us (#/contact)', '#/contact'],
      ['Collections Page (#/collections)', '#/collections'],
      ...state.categories.map(c => [`Category: ${c.name}`, `#/shop/${encodeURIComponent(c.name)}`]),
      ...(state.curatedCollections || []).map(cc => [`Collection: ${cc.name}`, `#/collection/${encodeURIComponent(cc.slug)}`]),
      ...(state.pages || []).map(p => [`Custom Page: ${p.title}`, `#/page/${encodeURIComponent(p.slug)}`])
    ];
    const pageSuggestions = [...new Set(['About Us', 'Home', 'Global CTA', 'Product Page', 'Collections', ...(state.pages || []).map(p => p.title), ...state.buttonLinks.map(x => x.page_name)])];

    openModal(btnObj ? `Edit Button Link: ${b.button_name}` : 'Add New Button Link', `
      <form id="bl-form" class="form-grid">
        <div class="field">
          <label>Page Name *</label>
          <input name="page_name" list="bl-pages-list" type="text" value="${esc(b.page_name)}" required placeholder="e.g. About Us, Home, Bridal Page">
          <datalist id="bl-pages-list">${pageSuggestions.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
        </div>
        <div class="field">
          <label>Button Name *</label>
          <input name="button_name" type="text" value="${esc(b.button_name)}" required placeholder="e.g. Explore Gold">
        </div>
        <div class="field full">
          <label>Button Key ${b.is_system ? '(Built-in Storefront Binding — Read Only)' : '(Unique Key for Future Pages)'}</label>
          <input name="button_key" type="text" value="${esc(b.button_key)}" ${btnObj ? 'readonly style="background:#f3ede4"' : ''} placeholder="Auto-generated if left blank">
        </div>
        <div class="field full">
          <label>Button URL (Internal #/... or External https://...)</label>
          <input name="button_url" id="bl-url-in" type="text" value="${esc(b.button_url)}" placeholder="https://... or #/shop/...">
        </div>
        <div class="field">
          <label>Quick-Pick Internal Route</label>
          <select id="bl-qpick">
            <option value="">Choose a page or category...</option>
            ${quickRoutes.map(([lbl, u]) => `<option value="${esc(u)}">${esc(lbl)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Link Target</label>
          <select name="link_target">
            <option value="_self" ${b.link_target !== '_blank' ? 'selected' : ''}>Same Tab</option>
            <option value="_blank" ${b.link_target === '_blank' ? 'selected' : ''}>New Tab</option>
          </select>
        </div>
        <div class="field full">
          <div class="check-row">
            <label><input type="checkbox" name="is_enabled" ${b.is_enabled !== false ? 'checked' : ''}> Enable Button Link on Storefront</label>
          </div>
        </div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="bl-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${btnObj ? 'Save Button Link' : 'Create Button Link'}</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#bl-qpick').onchange = e => {
        if (e.target.value) body.querySelector('#bl-url-in').value = e.target.value;
      };
      body.querySelector('#bl-cancel').onclick = closeModal;
      body.querySelector('#bl-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const payload = {
            page_name: f.page_name.value.trim(),
            button_name: f.button_name.value.trim(),
            button_url: f.button_url.value.trim(),
            link_target: f.link_target.value,
            is_enabled: f.is_enabled.checked
          };
          if (!btnObj && f.button_key.value.trim()) payload.button_key = f.button_key.value.trim();
          if (btnObj) await api(`/api/admin/button-links/${btnObj.id}`, { method: 'PUT', body: payload });
          else await api('/api/admin/button-links', { method: 'POST', body: payload });
          toast('Button link saved & synced to website');
          closeModal();
          await loadTabData('buttonLinks');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function bindButtonLinksEvents() {
    document.getElementById('btn-add-button-link').onclick = () => openButtonLinkModal(null);
    document.getElementById('bl-filter-page').onchange = e => { state.buttonLinkFilter.page = e.target.value; render(); };
    const sInp = document.getElementById('bl-filter-search');
    sInp.oninput = e => {
      state.buttonLinkFilter.search = e.target.value;
      render();
      const next = document.getElementById('bl-filter-search');
      next.focus();
      next.setSelectionRange(e.target.value.length, e.target.value.length);
    };
    root.querySelectorAll('.edit-bl').forEach(btn => {
      btn.onclick = () => {
        const item = state.buttonLinks.find(x => x.id === Number(btn.dataset.id));
        if (item) openButtonLinkModal(item);
      };
    });
    root.querySelectorAll('.toggle-bl-enable').forEach(btn => {
      btn.onclick = async () => {
        const item = state.buttonLinks.find(x => x.id === Number(btn.dataset.id));
        if (!item) return;
        try {
          await api(`/api/admin/button-links/${item.id}`, { method: 'PUT', body: { is_enabled: !item.is_enabled } });
          toast(`"${item.button_name}" ${!item.is_enabled ? 'enabled' : 'disabled'}`);
          await loadTabData('buttonLinks');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.del-bl').forEach(btn => {
      btn.onclick = async () => {
        if (!confirm('Delete this custom button link?')) return;
        try {
          await api(`/api/admin/button-links/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Button link deleted');
          await loadTabData('buttonLinks');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Custom CSS Management ----
  function renderCustomCss() {
    const cc = state.customCss || { css: '', enabled: false, updated_at: '', updated_by: '' };
    const statusBadge = cc.enabled
      ? '<span class="badge badge-ok">Enabled on Storefront</span>'
      : '<span class="badge badge-warn">Disabled</span>';
    return `
      <div class="panel">
        <div class="panel-head">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <h3>Storefront Custom CSS</h3>
            ${statusBadge}
          </div>
          <label class="toggle-switch" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13.5px;font-weight:500">
            <input type="checkbox" id="cc-enabled" ${cc.enabled ? 'checked' : ''}>
            <span>Enable Custom CSS</span>
          </label>
        </div>
        <div class="panel-body">
          <p style="margin:0 0 12px;color:var(--mut);font-size:13.5px;line-height:1.5">
            Add custom CSS rules to customize the customer-facing website design without editing source code.
            Custom CSS never affects this Admin Dashboard, and any HTML/script tags are automatically stripped for safety.
          </p>
          <div class="field full" style="margin-bottom:14px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;gap:10px;flex-wrap:wrap">
              <label for="cc-editor" style="margin:0">CSS Code Editor</label>
              <small id="cc-char-count" style="color:var(--mut)">${(cc.css || '').length} characters</small>
            </div>
            <textarea
              id="cc-editor"
              rows="18"
              spellcheck="false"
              placeholder="/* Write or paste pure CSS here, for example:\nheader .nav a { letter-spacing: 0.08em; }\n.hero h1 { color: #fbf4ea; }\n*/"
              style="width:100%;font-family:'Consolas','Monaco','Courier New',monospace;font-size:13.5px;line-height:1.55;tab-size:2;background:#fcf9f4;color:#2b091b;border:1px solid #d9c5b2;border-radius:10px;padding:14px;resize:vertical"
            >${esc(cc.css || '')}</textarea>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div style="display:flex;gap:10px;flex-wrap:wrap">
              <button type="button" class="btn btn-plum" id="cc-save">Save Changes</button>
              <button type="button" class="btn btn-outline" id="cc-preview">Preview on Storefront</button>
              <button type="button" class="btn btn-danger" id="cc-clear">Clear CSS</button>
            </div>
            <small style="color:var(--mut)">
              ${cc.updated_at ? `Last saved: ${esc(fmtDate(cc.updated_at))}${cc.updated_by ? ' by ' + esc(cc.updated_by) : ''}` : 'Not saved yet'}
            </small>
          </div>
        </div>
      </div>
    `;
  }

  function bindCustomCssEvents() {
    const editor = document.getElementById('cc-editor');
    const toggle = document.getElementById('cc-enabled');
    const countEl = document.getElementById('cc-char-count');
    const saveBtn = document.getElementById('cc-save');
    const previewBtn = document.getElementById('cc-preview');
    const clearBtn = document.getElementById('cc-clear');

    editor.oninput = () => {
      state.customCss.css = editor.value;
      if (countEl) countEl.textContent = `${editor.value.length} characters`;
    };

    editor.onkeydown = e => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        editor.value = editor.value.slice(0, start) + '  ' + editor.value.slice(end);
        editor.selectionStart = editor.selectionEnd = start + 2;
        editor.dispatchEvent(new Event('input'));
      }
    };

    toggle.onchange = async () => {
      const nextEnabled = toggle.checked;
      toggle.disabled = true;
      try {
        const res = await api('/api/admin/custom-css', {
          method: 'PUT',
          body: { css: editor.value, enabled: nextEnabled }
        });
        state.customCss = res.custom_css;
        toast(nextEnabled ? 'Custom CSS enabled on storefront' : 'Custom CSS disabled (saved code preserved)');
        render();
      } catch (err) {
        toggle.checked = !nextEnabled;
        toast(err.message, true);
      } finally {
        toggle.disabled = false;
      }
    };

    saveBtn.onclick = async () => {
      const orig = saveBtn.textContent;
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';
      try {
        const res = await api('/api/admin/custom-css', {
          method: 'PUT',
          body: { css: editor.value, enabled: toggle.checked }
        });
        state.customCss = res.custom_css;
        toast('Custom CSS saved');
        render();
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = orig;
      }
    };

    previewBtn.onclick = () => {
      const draftCss = editor.value;
      const previewEnabled = toggle.checked;
      openModal(
        'Storefront Custom CSS Preview' + (previewEnabled ? '' : ' (Draft Preview — Currently Disabled)'),
        `
          <p style="margin:0 0 10px;color:var(--mut);font-size:13px">
            Live isolated preview of your storefront with the current editor CSS applied (${draftCss.length} chars). Click <b>Save Changes</b> after closing if you want to publish.
          </p>
          <div style="border:1px solid #d9c5b2;border-radius:10px;overflow:hidden;height:68vh;background:#fff">
            <iframe id="cc-preview-frame" src="/#/" style="width:100%;height:100%;border:0" title="Custom CSS Storefront Preview"></iframe>
          </div>
        `,
        bodyEl => {
          const frame = bodyEl.querySelector('#cc-preview-frame');
          const applyPreviewCss = () => {
            try {
              const doc = frame.contentDocument;
              if (!doc) return;
              let styleEl = doc.getElementById('sdj-custom-css');
              if (!styleEl) {
                styleEl = doc.createElement('style');
                styleEl.id = 'sdj-custom-css';
                doc.head.appendChild(styleEl);
              }
              const cleaned = String(draftCss || '')
                .replace(/<\/?\s*(?:style|script|iframe|object|embed|link|meta|svg|math|form|input|button|base)[^>]*>/gi, '')
                .replace(/javascript\s*:/gi, '')
                .replace(/expression\s*\(/gi, '');
              styleEl.textContent = cleaned;
            } catch (_) {}
          };
          frame.addEventListener('load', () => {
            applyPreviewCss();
            setTimeout(applyPreviewCss, 500);
          });
        }
      );
    };

    clearBtn.onclick = async () => {
      if (!confirm('Clear all Custom CSS rules? This will permanently erase the saved custom CSS from the database and revert your storefront to default styling.')) {
        return;
      }
      clearBtn.disabled = true;
      try {
        const res = await api('/api/admin/custom-css', { method: 'DELETE' });
        state.customCss = res.custom_css;
        toast('Custom CSS cleared');
        render();
      } catch (err) {
        toast(err.message, true);
      } finally {
        clearBtn.disabled = false;
      }
    };
  }

  // ---- Page Content Management (CMS Builder) ----
  function newSectionTemplate(type) {
    if (type === 'hero_banner') return { id: 's' + Date.now(), type, heading: 'Bridal Gold Showcase', subheading: 'Shree Devi Jewellers', text: 'Timeless heirloom designs crafted in Coimbatore.', image_url: 'images/hero-experience.jpg', button_text: 'Explore', button_url: '#/shop/', bg_style: 'plum', align: 'center' };
    if (type === 'split_banner') return { id: 's' + Date.now(), type, heading: 'Crafted With Care', subheading: 'Since 2003', text: 'Discover 916 BIS Hallmarked gold and 92.5 Zilara sterling silver.', image_url: 'images/about-gold.jpg', button_text: 'Visit Showroom', button_url: '#/contact', bg_style: 'cream', align: 'left' };
    if (type === 'image_gallery') return { id: 's' + Date.now(), type, heading: 'Jewellery Gallery', subheading: 'Curated Highlights', images: ['images/about-gold.jpg', 'images/about-silver.jpg', 'images/about-mugappu.jpg'], bg_style: 'peach', align: 'center' };
    if (type === 'cta_button') return { id: 's' + Date.now(), type, heading: 'Book a Private Viewing', subheading: 'Coimbatore Showroom', text: 'Speak directly with our jewellery specialists on WhatsApp or visit us.', button_text: 'Contact Us', button_url: '#/contact', bg_style: 'plum', align: 'center' };
    return { id: 's' + Date.now(), type: 'heading_text', heading: 'Section Heading', subheading: 'Shree Devi Jewellers', text: 'Write your rich jewellery story or offer details here.', bg_style: 'cream', align: 'left' };
  }

  function renderPages() {
    if (state.editingPage) {
      const pg = state.editingPage;
      const secs = pg.sections || [];
      return `
        <div class="panel">
          <div class="panel-head">
            <h2>${pg.id ? `Edit Page: ${esc(pg.title)}` : 'Create New Website Page'}</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-sm btn-outline" id="pg-preview-btn">Preview Page</button>
              <button class="btn btn-sm btn-outline" id="pg-back-btn">&larr; All Pages</button>
            </div>
          </div>
          <div class="panel-body">
            <div class="form-grid" style="margin-bottom:18px">
              <div class="field"><label>Page Title *</label><input id="pg-title" type="text" value="${esc(pg.title)}" required></div>
              <div class="field"><label>URL Slug (route: #/page/&lt;slug&gt;)</label><input id="pg-slug" type="text" value="${esc(pg.slug)}" placeholder="bridal-collection"></div>
              <div class="field"><label>Status</label>
                <select id="pg-status">
                  <option value="draft" ${pg.status === 'draft' ? 'selected' : ''}>Draft (Hidden)</option>
                  <option value="published" ${pg.status === 'published' ? 'selected' : ''}>Published (Live)</option>
                </select>
              </div>
              <div class="field"><label>Theme Accent Override</label><input id="pg-accent" type="color" value="${esc(pg.design?.accent || '#c8963e')}" style="height:40px"></div>
            </div>

            <div class="panel-head" style="background:var(--cream-soft);border-radius:8px;margin-bottom:12px">
              <h3>Page Sections (Drag &amp; Drop to Reorder)</h3>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <select id="pg-new-sec-type" style="width:auto">
                  <option value="heading_text">Heading &amp; Text Block</option>
                  <option value="hero_banner">Hero Banner</option>
                  <option value="split_banner">Image + Text Split</option>
                  <option value="image_gallery">Image Gallery</option>
                  <option value="cta_button">CTA Banner &amp; Button</option>
                </select>
                <button class="btn btn-sm btn-plum" id="pg-add-sec">+ Add Section</button>
              </div>
            </div>

            <div id="pg-sec-list">
              ${secs.map((s, idx) => `
                <div class="section-card" draggable="true" data-idx="${idx}">
                  <div class="section-card-head">
                    <span><b>&#9776; Section ${idx + 1}:</b> ${esc(s.type.replace('_', ' ').toUpperCase())}</span>
                    <div style="display:flex;gap:5px">
                      <button type="button" class="btn btn-sm btn-outline sec-mv" data-i="${idx}" data-d="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                      <button type="button" class="btn btn-sm btn-outline sec-mv" data-i="${idx}" data-d="1" ${idx === secs.length - 1 ? 'disabled' : ''}>&darr;</button>
                      <button type="button" class="btn btn-sm btn-danger sec-del" data-i="${idx}">Remove</button>
                    </div>
                  </div>
                  <div class="section-card-body form-grid">
                    <div class="field"><label>Eyebrow / Subheading</label><input class="sec-in" data-i="${idx}" data-k="subheading" type="text" value="${esc(s.subheading || '')}"></div>
                    <div class="field"><label>Heading</label><input class="sec-in" data-i="${idx}" data-k="heading" type="text" value="${esc(s.heading || '')}"></div>
                    ${s.type !== 'image_gallery' ? `<div class="field full"><label>Body Text</label><textarea class="sec-in" data-i="${idx}" data-k="text" rows="2">${esc(s.text || '')}</textarea></div>` : ''}
                    ${['hero_banner', 'split_banner'].includes(s.type) ? `
                      <div class="field full">
                        <label>Banner / Section Image</label>
                        <div style="display:flex;gap:10px;align-items:center">
                          <img class="thumb" src="${esc(imgSrc(s.image_url))}" alt="">
                          <button type="button" class="btn btn-sm btn-outline sec-pick-img" data-i="${idx}">Pick / Upload Image</button>
                        </div>
                      </div>
                    ` : ''}
                    ${s.type === 'image_gallery' ? `
                      <div class="field full">
                        <label>Gallery Images</label>
                        <div class="img-list">
                          ${(s.images || []).map((u, gi) => `
                            <div class="img-item">
                              <img src="${esc(imgSrc(u))}" alt="">
                              <div class="img-actions"><span>#${gi + 1}</span><button type="button" class="del sec-gal-del" data-i="${idx}" data-gi="${gi}">&times;</button></div>
                            </div>
                          `).join('')}
                        </div>
                        <button type="button" class="btn btn-sm btn-outline sec-gal-add" data-i="${idx}" style="margin-top:8px">+ Add Gallery Image</button>
                      </div>
                    ` : ''}
                    ${['hero_banner', 'split_banner', 'cta_button'].includes(s.type) ? `
                      <div class="field"><label>Button Text</label><input class="sec-in" data-i="${idx}" data-k="button_text" type="text" value="${esc(s.button_text || '')}"></div>
                      <div class="field"><label>Button URL</label><input class="sec-in" data-i="${idx}" data-k="button_url" type="text" value="${esc(s.button_url || '#/shop/')}"></div>
                    ` : ''}
                    <div class="field"><label>Background Style</label>
                      <select class="sec-in" data-i="${idx}" data-k="bg_style">
                        ${['cream', 'peach', 'plum', 'white'].map(bg => `<option value="${bg}" ${s.bg_style === bg ? 'selected' : ''}>${bg}</option>`).join('')}
                      </select>
                    </div>
                    <div class="field"><label>Alignment</label>
                      <select class="sec-in" data-i="${idx}" data-k="align">
                        <option value="left" ${s.align === 'left' ? 'selected' : ''}>Left</option>
                        <option value="center" ${s.align === 'center' ? 'selected' : ''}>Center</option>
                      </select>
                    </div>
                  </div>
                </div>
              `).join('') || '<p style="color:var(--mut);padding:12px">No sections yet. Click "+ Add Section" above to build this page.</p>'}
            </div>

            <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px;flex-wrap:wrap">
              <button class="btn btn-outline" id="pg-save-draft">Save as Draft</button>
              <button class="btn btn-plum" id="pg-publish">Save &amp; Publish Page</button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Custom Website Pages (${state.pages.length})</h2>
          <button class="btn btn-plum" id="pg-create-btn">+ Create New Page</button>
        </div>
        <div class="panel-body">
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Title</th><th>Slug / Route</th><th>Sections</th><th>Status</th><th>Updated</th><th>Actions</th></tr></thead>
              <tbody>
                ${state.pages.length ? state.pages.map(p => `
                  <tr>
                    <td><b>${esc(p.title)}</b></td>
                    <td><code>#/page/${esc(p.slug)}</code></td>
                    <td>${(p.sections || []).length} section(s)</td>
                    <td><span class="badge ${p.status === 'published' ? 'b-ok' : 'b-warn'}">${esc(p.status)}</span></td>
                    <td>${esc(fmtDate(p.updated_at))}</td>
                    <td>
                      <div style="display:flex;gap:5px;flex-wrap:wrap">
                        <button class="btn btn-sm btn-plum edit-pg" data-id="${p.id}">Edit Builder</button>
                        <button class="btn btn-sm btn-outline add-pg-menu" data-id="${p.id}">Add to Menu</button>
                        <button class="btn btn-sm btn-danger del-pg" data-id="${p.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:28px">No custom pages created yet. Click "+ Create New Page" to build a landing or campaign page.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindPagesEvents() {
    if (!state.editingPage) {
      document.getElementById('pg-create-btn').onclick = () => {
        state.editingPage = { id: null, title: 'Festive Bridal Showcase', slug: 'festive-bridal-showcase', status: 'draft', design: { accent: '#c8963e' }, sections: [newSectionTemplate('hero_banner'), newSectionTemplate('heading_text')] };
        render();
      };
      root.querySelectorAll('.edit-pg').forEach(b => {
        b.onclick = () => {
          const p = state.pages.find(x => x.id === Number(b.dataset.id));
          if (p) { state.editingPage = JSON.parse(JSON.stringify(p)); render(); }
        };
      });
      root.querySelectorAll('.add-pg-menu').forEach(b => {
        b.onclick = async () => {
          const p = state.pages.find(x => x.id === Number(b.dataset.id));
          if (!p) return;
          try {
            await api('/api/admin/menus', { method: 'POST', body: { label: p.title, url: '#/page/' + p.slug, is_visible: true } });
            toast(`Added "${p.title}" to website navigation menu`);
          } catch (err) { toast(err.message, true); }
        };
      });
      root.querySelectorAll('.del-pg').forEach(b => {
        b.onclick = async () => {
          if (!confirm('Delete this custom page permanently?')) return;
          try {
            await api(`/api/admin/pages/${b.dataset.id}`, { method: 'DELETE' });
            toast('Page deleted');
            await loadTabData('pages');
          } catch (err) { toast(err.message, true); }
        };
      });
      return;
    }

    const pg = state.editingPage;
    pg.sections = pg.sections || [];
    document.getElementById('pg-back-btn').onclick = () => { state.editingPage = null; render(); };
    document.getElementById('pg-title').oninput = e => { pg.title = e.target.value; };
    document.getElementById('pg-slug').oninput = e => { pg.slug = e.target.value; };
    document.getElementById('pg-status').onchange = e => { pg.status = e.target.value; };
    document.getElementById('pg-accent').oninput = e => { pg.design = { ...(pg.design || {}), accent: e.target.value }; };

    document.getElementById('pg-add-sec').onclick = () => {
      pg.sections.push(newSectionTemplate(document.getElementById('pg-new-sec-type').value));
      render();
    };
    root.querySelectorAll('.sec-in').forEach(el => {
      const fn = () => { pg.sections[Number(el.dataset.i)][el.dataset.k] = el.value; };
      el.oninput = fn;
      el.onchange = fn;
    });
    root.querySelectorAll('.sec-mv').forEach(b => {
      b.onclick = () => {
        const i = Number(b.dataset.i), d = Number(b.dataset.d);
        const [item] = pg.sections.splice(i, 1);
        pg.sections.splice(i + d, 0, item);
        render();
      };
    });
    root.querySelectorAll('.sec-del').forEach(b => {
      b.onclick = () => { pg.sections.splice(Number(b.dataset.i), 1); render(); };
    });
    root.querySelectorAll('.sec-pick-img').forEach(b => {
      b.onclick = () => openMediaPicker(url => { pg.sections[Number(b.dataset.i)].image_url = url; render(); }, 'content');
    });
    root.querySelectorAll('.sec-gal-add').forEach(b => {
      b.onclick = () => openMediaPicker(url => {
        const s = pg.sections[Number(b.dataset.i)];
        s.images = s.images || [];
        s.images.push(url);
        render();
      }, 'content');
    });
    root.querySelectorAll('.sec-gal-del').forEach(b => {
      b.onclick = () => {
        pg.sections[Number(b.dataset.i)].images.splice(Number(b.dataset.gi), 1);
        render();
      };
    });

    // Drag and drop reordering
    let dragIdx = null;
    root.querySelectorAll('.section-card').forEach(card => {
      card.ondragstart = () => { dragIdx = Number(card.dataset.idx); card.classList.add('dragging'); };
      card.ondragend = () => { card.classList.remove('dragging'); dragIdx = null; };
      card.ondragover = e => e.preventDefault();
      card.ondrop = e => {
        e.preventDefault();
        const targetIdx = Number(card.dataset.idx);
        if (dragIdx === null || dragIdx === targetIdx) return;
        const [moved] = pg.sections.splice(dragIdx, 1);
        pg.sections.splice(targetIdx, 0, moved);
        render();
      };
    });

    document.getElementById('pg-preview-btn').onclick = () => {
      const bgMap = { cream: '#fbf4ea', peach: '#fde5cf', plum: '#3b0021', white: '#ffffff' };
      const html = pg.sections.map(s => {
        const dark = s.bg_style === 'plum';
        const bg = bgMap[s.bg_style] || '#fbf4ea';
        const fg = dark ? '#fbf4ea' : '#2a1420';
        return `
          <div style="background:${bg};color:${fg};padding:28px 22px;text-align:${s.align || 'left'};border-bottom:1px solid #ecd9c2">
            ${s.subheading ? `<div style="font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#c8963e">${esc(s.subheading)}</div>` : ''}
            <h2 style="margin:6px 0 10px;color:${dark ? '#fff' : '#3b0021'}">${esc(s.heading || '')}</h2>
            ${s.text ? `<p style="max-width:680px;margin:${s.align === 'center' ? '0 auto 14px' : '0 0 14px'}">${esc(s.text)}</p>` : ''}
            ${s.image_url ? `<img src="${esc(imgSrc(s.image_url))}" style="max-height:220px;margin:${s.align === 'center' ? '10px auto' : '10px 0'};border-radius:8px">` : ''}
            ${s.images && s.images.length ? `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px">${s.images.map(u => `<img src="${esc(imgSrc(u))}" style="height:120px;width:100%;object-fit:cover;border-radius:6px">`).join('')}</div>` : ''}
            ${s.button_text ? `<span class="btn" style="margin-top:10px">${esc(s.button_text)}</span>` : ''}
          </div>
        `;
      }).join('');
      openModal(`Preview: ${pg.title}`, `<div class="preview-frame">${html || '<p style="padding:24px">Empty page</p>'}</div>`);
    };

    const savePage = async status => {
      pg.status = status;
      try {
        const payload = { title: pg.title.trim(), slug: pg.slug.trim(), status, sections: pg.sections, design: pg.design || {} };
        const res = pg.id
          ? await api(`/api/admin/pages/${pg.id}`, { method: 'PUT', body: payload })
          : await api('/api/admin/pages', { method: 'POST', body: payload });
        toast(`Page ${status === 'published' ? 'published' : 'saved as draft'}`);
        state.editingPage = res.page;
        await loadTabData('pages');
      } catch (err) { toast(err.message, true); }
    };
    document.getElementById('pg-save-draft').onclick = () => savePage('draft');
    document.getElementById('pg-publish').onclick = () => savePage('published');
  }

  // ---- Website Appearance ----
  function renderAppearance() {
    const ct = state.content || {};
    const ap = ct.appearance_settings || { favicon: 'images/favicon.png', homepage_gallery: [], sections: {} };
    const secs = ap.sections || {};
    const gal = ap.homepage_gallery || [];
    const hc = ct.header_config || {};
    const soc = ct.social_links || {};

    const secLabels = [
      ['hero', 'Hero Banner Slider'],
      ['trust', 'The Shree Devi Promise (Trust Badges)'],
      ['categories', 'Shop by Category (4 Collections)'],
      ['bestsellers', 'Most Loved Jewellery (Featured Products)'],
      ['about_dark', 'About Shree Devi Dark Story Band'],
      ['story_split', 'Since 2003 Fresh Styles Split Section'],
      ['showcase', 'What We Offer (Gold, Silver & Mugappu)'],
      ['videos', 'Watch & Wonder (Moments in Gold)'],
      ['cta', 'Bottom Store Visit & WhatsApp CTA']
    ];

    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Logos &amp; Banners</h3><button class="btn btn-sm btn-outline" id="ap-go-banners">Edit Hero Banners &rarr;</button></div>
          <div class="panel-body form-grid">
            <div class="field">
              <label>Site Logo</label>
              <div style="display:flex;gap:10px;align-items:center">
                <img class="thumb" style="width:90px;object-fit:contain" src="${esc(imgSrc(hc.logo || 'images/logo.png'))}" alt="">
                <button type="button" class="btn btn-sm btn-outline" id="ap-pick-logo">Upload / Pick</button>
              </div>
            </div>
            <div class="field">
              <label>Favicon</label>
              <div style="display:flex;gap:10px;align-items:center">
                <img class="thumb" src="${esc(imgSrc(ap.favicon || 'images/favicon.png'))}" alt="">
                <button type="button" class="btn btn-sm btn-outline" id="ap-pick-fav">Upload / Pick</button>
              </div>
            </div>
            <div class="field full">
              <label>Homepage Story Image Gallery (3 Showcase Cards)</label>
              <div class="img-list">
                ${gal.map((u, i) => `
                  <div class="img-item">
                    <img src="${esc(imgSrc(u))}" alt="">
                    <div class="img-actions"><span>#${i + 1}</span><button type="button" class="del ap-gal-del" data-i="${i}">&times;</button></div>
                  </div>
                `).join('')}
              </div>
              <button type="button" class="btn btn-sm btn-outline" id="ap-gal-add" style="margin-top:8px">+ Add Gallery Image</button>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Homepage Section Visibility</h3></div>
          <div class="panel-body">
            ${secLabels.map(([k, lbl]) => `
              <div style="padding:7px 0;border-bottom:1px solid #f4eadc">
                <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
                  <input type="checkbox" class="ap-sec-chk" data-k="${k}" ${secs[k] !== false ? 'checked' : ''} style="width:auto">
                  <span>${lbl}</span>
                </label>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Appearance Save &amp; Social Media Shortcuts</h3></div>
        <div class="panel-body" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
          <div style="font-size:13px;color:var(--mut)">Footer Social Media Icons (Instagram, Facebook, WhatsApp, YouTube) are managed in <a href="#" id="ap-go-social" style="color:var(--plum);font-weight:600;text-decoration:underline">Header &amp; Footer &rarr; Social Media Links</a>.</div>
          <button class="btn btn-plum" id="ap-save">Save Appearance Settings</button>
        </div>
      </div>
    `;
  }

  function bindAppearanceEvents() {
    const ct = state.content;
    ct.appearance_settings = ct.appearance_settings || { favicon: 'images/favicon.png', homepage_gallery: [], sections: {} };
    ct.header_config = ct.header_config || { logo: 'images/logo.png' };

    document.getElementById('ap-go-banners').onclick = () => { state.contentSubtab = 'hero'; switchTab('content'); };
    document.getElementById('ap-pick-logo').onclick = () => openMediaPicker(u => { ct.header_config.logo = u; render(); }, 'content');
    document.getElementById('ap-pick-fav').onclick = () => openMediaPicker(u => { ct.appearance_settings.favicon = u; render(); }, 'content');
    document.getElementById('ap-gal-add').onclick = () => openMediaPicker(u => {
      ct.appearance_settings.homepage_gallery = ct.appearance_settings.homepage_gallery || [];
      ct.appearance_settings.homepage_gallery.push(u);
      render();
    }, 'banners');
    root.querySelectorAll('.ap-gal-del').forEach(b => {
      b.onclick = () => { ct.appearance_settings.homepage_gallery.splice(Number(b.dataset.i), 1); render(); };
    });

    const apGoSoc = document.getElementById('ap-go-social');
    if (apGoSoc) apGoSoc.onclick = e => { e.preventDefault(); switchTab('headerFooter'); };

    document.getElementById('ap-save').onclick = async () => {
      const sections = {};
      root.querySelectorAll('.ap-sec-chk').forEach(chk => { sections[chk.dataset.k] = chk.checked; });
      ct.appearance_settings.sections = sections;
      try {
        const res = await api('/api/admin/content', {
          method: 'PUT',
          body: {
            header_config: ct.header_config,
            appearance_settings: ct.appearance_settings
          }
        });
        state.content = res.content;
        toast('Website appearance & section visibility saved');
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---- SEO Management ----
  function renderSeo() {
    const seo = state.content?.seo_settings || {};
    const keys = [
      ['home', 'Home Page (#/)'],
      ['shop', 'Shop Catalog (#/shop/)'],
      ['about', 'About Us (#/about)'],
      ['contact', 'Contact Us (#/contact)']
    ];
    return `
      <div class="panel">
        <div class="panel-head"><h2>Core Website Pages SEO</h2><button class="btn btn-plum btn-sm" id="seo-save-btn">Save SEO Settings</button></div>
        <div class="panel-body">
          ${keys.map(([k, lbl]) => {
            const item = seo[k] || {};
            return `
              <div class="menu-tree-item">
                <h4 style="color:var(--plum);margin-bottom:8px">${lbl}</h4>
                <div class="form-grid">
                  <div class="field"><label>SEO Title</label><input class="seo-in" data-p="${k}" data-k="title" type="text" value="${esc(item.title || '')}"></div>
                  <div class="field"><label>Slug / URL</label><input class="seo-in" data-p="${k}" data-k="slug" type="text" value="${esc(item.slug || '')}"></div>
                  <div class="field full"><label>Meta Description</label><textarea class="seo-in" data-p="${k}" data-k="description" rows="2">${esc(item.description || '')}</textarea></div>
                  <div class="field full"><label>Meta Keywords (comma-separated)</label><input class="seo-in" data-p="${k}" data-k="keywords" type="text" value="${esc(item.keywords || '')}"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      ${state.pages.length ? `
        <div class="panel">
          <div class="panel-head"><h3>Custom Pages SEO</h3></div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Page</th><th>Slug</th><th>SEO Title</th><th>Meta Description</th><th>Save</th></tr></thead>
              <tbody>
                ${state.pages.map(p => `
                  <tr>
                    <td><b>${esc(p.title)}</b></td>
                    <td><input class="p-seo-slug" data-id="${p.id}" type="text" value="${esc(p.slug)}" style="width:140px"></td>
                    <td><input class="p-seo-title" data-id="${p.id}" type="text" value="${esc(p.seo_title || p.title)}"></td>
                    <td><input class="p-seo-desc" data-id="${p.id}" type="text" value="${esc(p.seo_description || '')}"></td>
                    <td><button class="btn btn-sm btn-plum save-pg-seo" data-id="${p.id}">Update</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      <div class="panel">
        <div class="panel-head"><h3>Image Alt Text Optimizer</h3></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Preview</th><th>File</th><th>Image Alt Text</th><th>Action</th></tr></thead>
            <tbody>
              ${state.media.slice(0, 25).map(m => `
                <tr>
                  <td><img class="thumb" src="${esc(imgSrc(m.url))}" alt=""></td>
                  <td><code>${esc(m.original_name)}</code></td>
                  <td><input class="alt-in" data-id="${m.id}" type="text" value="${esc(m.alt_text || '')}"></td>
                  <td><button class="btn btn-sm btn-outline save-alt" data-id="${m.id}">Save Alt</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindSeoEvents() {
    state.content.seo_settings = state.content.seo_settings || {};
    root.querySelectorAll('.seo-in').forEach(el => {
      el.oninput = () => {
        state.content.seo_settings[el.dataset.p] = state.content.seo_settings[el.dataset.p] || {};
        state.content.seo_settings[el.dataset.p][el.dataset.k] = el.value;
      };
    });
    document.getElementById('seo-save-btn').onclick = async () => {
      try {
        await api('/api/admin/content', { method: 'PUT', body: { seo_settings: state.content.seo_settings } });
        toast('Core SEO metadata saved & synced');
      } catch (err) { toast(err.message, true); }
    };
    root.querySelectorAll('.save-pg-seo').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.dataset.id);
        const pg = state.pages.find(x => x.id === id);
        if (!pg) return;
        try {
          await api(`/api/admin/pages/${id}`, {
            method: 'PUT',
            body: {
              title: pg.title,
              slug: root.querySelector(`.p-seo-slug[data-id="${id}"]`).value.trim(),
              seo_title: root.querySelector(`.p-seo-title[data-id="${id}"]`).value.trim(),
              seo_description: root.querySelector(`.p-seo-desc[data-id="${id}"]`).value.trim()
            }
          });
          toast('Page SEO updated');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.save-alt').forEach(b => {
      b.onclick = async () => {
        const id = Number(b.dataset.id);
        const alt = root.querySelector(`.alt-in[data-id="${id}"]`).value.trim();
        const fd = new FormData();
        fd.append('alt_text', alt);
        try {
          await api(`/api/admin/media/${id}`, { method: 'PUT', body: fd });
          toast('Image alt text saved');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Backup, Restore & CSV Import/Export ----
  function renderBackup() {
    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Full Database &amp; Settings Backup</h3></div>
          <div class="panel-body">
            <p style="color:var(--mut);margin-bottom:14px">Download a complete JSON snapshot of all products, categories, orders, customers, gold/silver rates, menus, custom pages, and settings.</p>
            <a class="btn btn-plum" href="/api/admin/backup/export">Download Full Backup (.json)</a>
            <hr style="border:0;border-top:1px solid var(--border);margin:20px 0">
            <h4 style="color:var(--plum);margin-bottom:8px">Restore From Backup File</h4>
            <div class="alert-err">Warning: Restoring replaces current store catalog, orders, rates, and pages with the backup contents.</div>
            <div class="field"><label>Select Backup (.json)</label><input type="file" id="bk-file" accept=".json,application/json"></div>
            <div class="check-row"><label><input type="checkbox" id="bk-confirm"> I understand this will overwrite current store data</label></div>
            <button class="btn btn-danger" id="bk-restore-btn" style="margin-top:10px">Restore Backup</button>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h3>Product CSV / Excel Import &amp; Export</h3></div>
          <div class="panel-body">
            <p style="color:var(--mut);margin-bottom:14px">Export your product catalog to Excel-compatible UTF-8 CSV, edit prices or stock in bulk in Excel, and re-import safely.</p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px">
              <a class="btn btn-plum" href="/api/admin/products/export/csv">Export Products to CSV (Excel)</a>
              <button type="button" class="btn btn-outline" id="csv-sample-btn">Download Sample Template</button>
            </div>
            <hr style="border:0;border-top:1px solid var(--border);margin:18px 0">
            <h4 style="color:var(--plum);margin-bottom:8px">Import Products from CSV</h4>
            <p style="font-size:13px;color:var(--mut);margin-bottom:10px">Matching SKUs update existing products; new SKUs or blank SKUs create new products.</p>
            <div class="field"><label>Select CSV File</label><input type="file" id="csv-file" accept=".csv,text/csv"></div>
            <button class="btn btn-plum" id="csv-import-btn">Import CSV Products</button>
            <div id="csv-result" style="margin-top:12px"></div>
          </div>
        </div>
      </div>
    `;
  }

  function bindBackupEvents() {
    document.getElementById('bk-restore-btn').onclick = async () => {
      const file = document.getElementById('bk-file').files[0];
      const confirmed = document.getElementById('bk-confirm').checked;
      if (!file) return toast('Select a backup .json file first', true);
      if (!confirmed) return toast('Please tick the confirmation checkbox', true);
      if (!confirm('Are you 100% sure you want to restore this backup? Current data will be replaced.')) return;
      try {
        const text = await file.text();
        const backup = JSON.parse(text);
        await api('/api/admin/backup/restore', { method: 'POST', body: { confirm: true, backup } });
        toast('Backup restored successfully');
        await loadTabData('backup');
      } catch (err) { toast(err.message, true); }
    };

    document.getElementById('csv-sample-btn').onclick = () => {
      const sample = '\uFEFFSKU,Name,Category,Collection,Price,MRP,Weight_Grams,Purity,Stock_Qty,Featured,Published,Description,Images\r\nSDJ-SAMPLE-01,Lakshmi Coin Haram,916 Gold Jewellery,Necklace,145000,152000,22.5,916 (22K) BIS Hallmarked,3,1,1,Traditional temple haram,images/product-pending.jpg\r\n';
      const blob = new Blob([sample], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'shreedevi-products-template.csv';
      a.click();
    };

    document.getElementById('csv-import-btn').onclick = async () => {
      const file = document.getElementById('csv-file').files[0];
      if (!file) return toast('Select a CSV file first', true);
      const fd = new FormData();
      fd.append('file', file);
      try {
        const res = await api('/api/admin/products/import/csv', { method: 'POST', body: fd });
        document.getElementById('csv-result').innerHTML = `<div class="alert-ok">Import complete: <b>${res.created}</b> created, <b>${res.updated}</b> updated.${res.errors.length ? `<br>Warnings: ${esc(res.errors.join('; '))}` : ''}</div>`;
        toast(`Imported ${res.created + res.updated} products`);
      } catch (err) { toast(err.message, true); }
    };
  }

  // ---- Curated Product Collections Management ----
  function openCollectionModal(col = null) {
    const c = col || { name: '', slug: '', description: '', cover_image: 'images/i5.jpg', banner_image: 'images/hero-experience.jpg', display_order: '', is_visible: true, product_db_ids: [] };
    const selectedIds = new Set((c.product_db_ids || []).map(Number));
    let searchTxt = '';
    let catFilter = '';

    openModal(col ? `Edit Collection: ${c.name}` : 'Create Product Collection', `
      <form id="col-form" class="form-grid">
        <div class="field">
          <label>Collection Name *</label>
          <input name="name" type="text" value="${esc(c.name)}" placeholder="e.g. Bridal Heritage Edit" required>
        </div>
        <div class="field">
          <label>URL Slug (auto if blank)</label>
          <input name="slug" type="text" value="${esc(c.slug)}" placeholder="bridal-heritage-edit">
        </div>
        <div class="field full">
          <label>Collection Description</label>
          <textarea name="description" rows="2" placeholder="Describe this curated collection...">${esc(c.description || '')}</textarea>
        </div>
        <div class="field">
          <label>Cover Image</label>
          <div style="display:flex;gap:8px;align-items:center">
            <img class="thumb" id="cc-cov-prev" src="${esc(imgSrc(c.cover_image))}" alt="">
            <button type="button" class="btn btn-sm btn-outline" id="cc-pick-cov">Upload / Pick</button>
          </div>
          <input type="hidden" name="cover_image" id="cc-cov-val" value="${esc(c.cover_image)}">
        </div>
        <div class="field">
          <label>Collection Banner Image</label>
          <div style="display:flex;gap:8px;align-items:center">
            <img class="thumb" id="cc-ban-prev" src="${esc(imgSrc(c.banner_image))}" alt="">
            <button type="button" class="btn btn-sm btn-outline" id="cc-pick-ban">Upload / Pick</button>
          </div>
          <input type="hidden" name="banner_image" id="cc-ban-val" value="${esc(c.banner_image)}">
        </div>
        <div class="field">
          <label>Display Order</label>
          <input name="display_order" type="number" min="0" step="1" value="${c.display_order || ''}" placeholder="Auto">
        </div>
        <div class="field">
          <label>Visibility</label>
          <div class="check-row" style="margin-top:8px">
            <label><input type="checkbox" name="is_visible" ${c.is_visible !== false ? 'checked' : ''}> Visible on Website</label>
          </div>
        </div>

        <div class="field full" style="border-top:1px solid var(--border);padding-top:12px">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px">
            <label style="margin:0">Assign Products to Collection (<span id="cc-sel-count">${selectedIds.size}</span> selected)</label>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn btn-sm btn-outline" id="cc-sel-vis">Select Filtered</button>
              <button type="button" class="btn btn-sm btn-outline" id="cc-clr-all">Clear All</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
            <input id="cc-prod-q" type="text" placeholder="Search products by name or SKU..." style="flex:1;min-width:180px">
            <select id="cc-prod-cat" style="width:auto">
              <option value="">All Categories</option>
              ${state.categories.map(ct => `<option value="${ct.id}">${esc(ct.name)}</option>`).join('')}
            </select>
          </div>
          <div id="cc-prod-list" style="max-height:240px;overflow:auto;border:1px solid var(--border);border-radius:6px;padding:6px;background:var(--cream-soft)"></div>
        </div>

        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="cc-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${col ? 'Save Collection' : 'Create Collection'}</button>
        </div>
      </form>
    `, body => {
      const renderPickerList = () => {
        const q = searchTxt.toLowerCase();
        const filtered = state.products.filter(p => {
          if (catFilter && String(p.category_id) !== catFilter) return false;
          if (q && !(p.name + ' ' + p.sku + ' ' + p.category_name).toLowerCase().includes(q)) return false;
          return true;
        });
        body.querySelector('#cc-sel-count').textContent = selectedIds.size;
        body.querySelector('#cc-prod-list').innerHTML = filtered.length ? filtered.map(p => {
          const checked = selectedIds.has(Number(p.db_id || p.id));
          return `
            <label style="display:flex;align-items:center;gap:10px;padding:6px 8px;border-bottom:1px solid #f0e3d1;cursor:pointer;background:${checked ? '#fffaf0' : '#fff'}">
              <input type="checkbox" class="cc-pchk" data-pid="${Number(p.db_id || p.id)}" ${checked ? 'checked' : ''} style="width:auto">
              <img src="${esc(imgSrc(p.featured_image || p.imgs?.[0]))}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:4px">
              <div style="flex:1;min-width:0">
                <div style="font-weight:600;font-size:13px">${esc(p.name)}</div>
                <div style="font-size:11.5px;color:var(--mut)">${esc(p.category_name)} ${p.sku ? '&middot; ' + esc(p.sku) : ''} &middot; ${p.price > 0 ? inr(p.price) : 'Enquire'}</div>
              </div>
            </label>
          `;
        }).join('') : '<p style="padding:14px;text-align:center;color:var(--mut)">No matching products.</p>';

        body.querySelectorAll('.cc-pchk').forEach(chk => {
          chk.onchange = () => {
            const id = Number(chk.dataset.pid);
            if (chk.checked) selectedIds.add(id);
            else selectedIds.delete(id);
            body.querySelector('#cc-sel-count').textContent = selectedIds.size;
          };
        });
      };

      renderPickerList();
      body.querySelector('#cc-prod-q').oninput = e => { searchTxt = e.target.value.trim(); renderPickerList(); };
      body.querySelector('#cc-prod-cat').onchange = e => { catFilter = e.target.value; renderPickerList(); };
      body.querySelector('#cc-sel-vis').onclick = () => {
        body.querySelectorAll('.cc-pchk').forEach(chk => { chk.checked = true; selectedIds.add(Number(chk.dataset.pid)); });
        body.querySelector('#cc-sel-count').textContent = selectedIds.size;
      };
      body.querySelector('#cc-clr-all').onclick = () => {
        selectedIds.clear();
        renderPickerList();
      };
      body.querySelector('#cc-pick-cov').onclick = () => openMediaPicker(url => {
        body.querySelector('#cc-cov-val').value = url;
        body.querySelector('#cc-cov-prev').src = imgSrc(url);
      }, 'banners');
      body.querySelector('#cc-pick-ban').onclick = () => openMediaPicker(url => {
        body.querySelector('#cc-ban-val').value = url;
        body.querySelector('#cc-ban-prev').src = imgSrc(url);
      }, 'banners');
      body.querySelector('#cc-cancel').onclick = closeModal;
      body.querySelector('#col-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        try {
          const payload = {
            name: f.name.value.trim(),
            slug: f.slug.value.trim(),
            description: f.description.value.trim(),
            cover_image: f.cover_image.value.trim(),
            banner_image: f.banner_image.value.trim(),
            is_visible: f.is_visible.checked,
            product_ids: Array.from(selectedIds)
          };
          if (f.display_order.value !== '') payload.display_order = Number(f.display_order.value);
          if (col) await api(`/api/admin/curated-collections/${col.id}`, { method: 'PUT', body: payload });
          else await api('/api/admin/curated-collections', { method: 'POST', body: payload });
          toast('Collection saved & synced with storefront');
          closeModal();
          await loadTabData('curatedCollections');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function renderCuratedCollections() {
    const fStatus = state.collectionFilter.status;
    const rows = (state.curatedCollections || []).filter(c => {
      if (fStatus === 'visible') return c.is_visible;
      if (fStatus === 'hidden') return !c.is_visible;
      return true;
    });
    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Curated Product Collections (${rows.length})</h2>
          <button class="btn btn-plum" id="cc-add-btn">+ Create Collection</button>
        </div>
        <div class="panel-body">
          <div class="notice-gold">
            Collections work independently from product categories. A single product can be added to multiple curated collections without modifying its category or price.
          </div>
          <div class="toolbar">
            <input class="grow" id="cc-search" type="text" placeholder="Search collection name or description..." value="${esc(state.collectionFilter.search)}">
            <select id="cc-status">
              <option value="">All Status</option>
              <option value="visible" ${fStatus === 'visible' ? 'selected' : ''}>Visible</option>
              <option value="hidden" ${fStatus === 'hidden' ? 'selected' : ''}>Hidden</option>
            </select>
            <button class="btn btn-plum btn-sm" id="cc-filter-go">Apply</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Cover</th><th>Collection</th><th>Products</th><th>Order</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${rows.length ? rows.map(c => `
                  <tr>
                    <td><img class="thumb" src="${esc(imgSrc(c.cover_image))}" alt="${esc(c.name)}"></td>
                    <td>
                      <b>${esc(c.name)}</b>
                      <div style="font-size:12px;color:var(--mut)"><code>#/collection/${esc(c.slug)}</code></div>
                      ${c.description ? `<div style="font-size:12px;color:var(--mut);max-width:280px">${esc(c.description)}</div>` : ''}
                    </td>
                    <td><span class="badge b-plum">${c.product_count} products</span></td>
                    <td>#${c.display_order}</td>
                    <td><span class="badge ${c.is_visible ? 'b-ok' : 'b-err'}">${c.is_visible ? 'Visible' : 'Hidden'}</span></td>
                    <td>
                      <div style="display:flex;gap:6px;flex-wrap:wrap">
                        <a class="btn btn-sm btn-outline" href="/#/collection/${encodeURIComponent(c.slug)}" target="_blank" rel="noopener">Preview</a>
                        <button class="btn btn-sm btn-outline cc-toggle" data-id="${c.id}">${c.is_visible ? 'Hide' : 'Show'}</button>
                        <button class="btn btn-sm btn-plum cc-edit" data-id="${c.id}">Edit / Products</button>
                        <button class="btn btn-sm btn-danger cc-del" data-id="${c.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:26px">No curated collections yet. Click "+ Create Collection" to organize jewellery independently of categories.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindCuratedCollectionsEvents() {
    document.getElementById('cc-add-btn').onclick = () => openCollectionModal(null);
    const go = () => {
      state.collectionFilter.search = document.getElementById('cc-search').value.trim();
      state.collectionFilter.status = document.getElementById('cc-status').value;
      loadTabData('curatedCollections');
    };
    document.getElementById('cc-filter-go').onclick = go;
    document.getElementById('cc-search').onkeydown = e => { if (e.key === 'Enter') go(); };
    document.getElementById('cc-status').onchange = go;

    root.querySelectorAll('.cc-edit').forEach(b => {
      b.onclick = () => {
        const col = state.curatedCollections.find(x => x.id === Number(b.dataset.id));
        if (col) openCollectionModal(col);
      };
    });
    root.querySelectorAll('.cc-toggle').forEach(b => {
      b.onclick = async () => {
        const col = state.curatedCollections.find(x => x.id === Number(b.dataset.id));
        if (!col) return;
        try {
          await api(`/api/admin/curated-collections/${col.id}`, { method: 'PUT', body: { is_visible: !col.is_visible } });
          toast(`Collection "${col.name}" ${!col.is_visible ? 'enabled' : 'hidden'}`);
          await loadTabData('curatedCollections');
        } catch (err) { toast(err.message, true); }
      };
    });
    root.querySelectorAll('.cc-del').forEach(b => {
      b.onclick = async () => {
        const col = state.curatedCollections.find(x => x.id === Number(b.dataset.id));
        if (!confirm(`Delete collection "${col?.name || ''}"? Products themselves will NOT be deleted.`)) return;
        try {
          await api(`/api/admin/curated-collections/${b.dataset.id}`, { method: 'DELETE' });
          toast('Collection deleted');
          await loadTabData('curatedCollections');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  // ---- Razorpay Payments & Refunds ----
  function openPaymentModal(p) {
    openModal(`Payment Record #${p.id}`, `
      <div style="display:grid;gap:8px;font-size:14px">
        <p><b>Order #:</b> ${esc(p.order_number || 'Pending / Incomplete')}</p>
        <p><b>Customer:</b> ${esc(p.customer_name)} (${esc(p.customer_phone)}) ${p.customer_email ? '&middot; ' + esc(p.customer_email) : ''}</p>
        <p><b>Gateway / Mode:</b> ${esc(p.gateway)} (${esc((p.mode || 'test').toUpperCase())}) &middot; <b>Method:</b> ${esc(p.method || '—')}</p>
        <p><b>Amount:</b> <b style="color:var(--wine)">${inr(p.amount)}</b> &middot; <b>Status:</b> ${esc(p.status)}</p>
        <p><b>Razorpay Order ID:</b> <code>${esc(p.razorpay_order_id || '—')}</code></p>
        <p><b>Razorpay Payment ID:</b> <code>${esc(p.razorpay_payment_id || '—')}</code></p>
        ${p.failure_reason ? `<p class="alert-err"><b>Failure Reason:</b> ${esc(p.failure_reason)}</p>` : ''}
        ${p.refund_amount > 0 ? `<div class="notice-gold"><b>Refund Processed:</b> ${inr(p.refund_amount)} &middot; ID: <code>${esc(p.refund_id)}</code> &middot; ${esc(p.refund_reason)}</div>` : ''}
        <p style="font-size:12px;color:var(--mut)">Created: ${esc(fmtDate(p.created_at))} &middot; Updated: ${esc(fmtDate(p.updated_at))}</p>
      </div>
    `);
  }

  function openRefundModal(p) {
    const remaining = Math.max(0, Number(p.amount || 0) - Number(p.refund_amount || 0));
    openModal(`Issue Refund — ${p.order_number || p.razorpay_payment_id}`, `
      <form id="ref-form" class="form-grid">
        <div class="field full">
          <div class="notice-gold">
            Paid Amount: <b>${inr(p.amount)}</b> &middot; Already Refunded: <b>${inr(p.refund_amount || 0)}</b> &middot; Remaining Refundable: <b>${inr(remaining)}</b>
          </div>
        </div>
        <div class="field">
          <label>Refund Amount (INR) *</label>
          <input name="amount" type="number" step="0.01" min="1" max="${remaining}" value="${remaining}" required>
        </div>
        <div class="field">
          <label>Reason *</label>
          <input name="reason" type="text" value="Customer requested refund" required>
        </div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="ref-cancel">Cancel</button>
          <button type="submit" class="btn btn-danger">Confirm Refund via Razorpay</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#ref-cancel').onclick = closeModal;
      body.querySelector('#ref-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        if (!confirm(`Issue Razorpay refund of ₹${f.amount.value} for payment ${p.razorpay_payment_id}?`)) return;
        try {
          await api(`/api/admin/payments/${p.id}/refund`, {
            method: 'POST',
            body: { amount: Number(f.amount.value), reason: f.reason.value.trim() }
          });
          toast('Refund processed successfully');
          closeModal();
          await loadTabData('payments');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function renderPayments() {
    const sum = state.paymentSummary || {};
    const gw = state.paymentGateway || {};
    const badgeCls = s => s === 'Paid' ? 'b-ok' : s === 'Failed' ? 'b-err' : s === 'Pending' ? 'b-gold' : 'b-plum';
    return `
      <div class="kpi-grid" style="margin-bottom:16px">
        <div class="kpi-card gold"><div class="kpi-lbl">Verified Paid</div><div class="kpi-val">${inr(sum.paid_total)}</div><div class="kpi-sub">${sum.paid_count || 0} successful transactions</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Pending / Initiated</div><div class="kpi-val">${sum.pending_count || 0}</div><div class="kpi-sub">Awaiting completion</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Failed Attempts</div><div class="kpi-val">${sum.failed_count || 0}</div><div class="kpi-sub">Rejected or cancelled</div></div>
        <div class="kpi-card"><div class="kpi-lbl">Refunded Total</div><div class="kpi-val">${inr(sum.refunded_total)}</div><div class="kpi-sub">Processed via Razorpay</div></div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>Razorpay &amp; Checkout Payments (${state.payments.length})</h2>
          <span class="badge ${gw.enabled ? 'b-ok' : 'b-gold'}">
            ${gw.enabled ? `Razorpay ${(gw.mode || 'test').toUpperCase()} (${esc(gw.key_id)})` : `Gateway Awaiting .env Keys (${(gw.mode || 'test').toUpperCase()})`}
          </span>
        </div>
        <div class="panel-body">
          <div class="notice-gold">
            Configure <code>RAZORPAY_KEY_ID</code>, <code>RAZORPAY_KEY_SECRET</code>, <code>RAZORPAY_WEBHOOK_SECRET</code>, and <code>RAZORPAY_MODE=test</code> (switch to <code>live</code> only after approval) in <code>.env</code>. Webhook Endpoint: <code>/api/webhooks/razorpay</code>
          </div>
          <div class="toolbar">
            <input class="grow" id="pay-search" type="text" placeholder="Search order #, Razorpay payment/order ID, customer..." value="${esc(state.paymentFilter.search)}">
            <select id="pay-status">
              <option value="">All Statuses</option>
              ${['Paid', 'Pending', 'Failed', 'Refunded', 'Partially Refunded'].map(st => `<option value="${st}" ${state.paymentFilter.status === st ? 'selected' : ''}>${st}</option>`).join('')}
            </select>
            <button class="btn btn-plum btn-sm" id="pay-go">Filter</button>
          </div>
          <div class="tbl-wrap">
            <table class="tbl">
              <thead><tr><th>Date</th><th>Order #</th><th>Customer</th><th>Gateway / Method</th><th>Transaction IDs</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${state.payments.length ? state.payments.map(p => {
                  const canRefund = p.gateway === 'razorpay' && p.razorpay_payment_id && ['Paid', 'Partially Refunded'].includes(p.status);
                  return `
                    <tr>
                      <td style="font-size:12px">${esc(fmtDate(p.created_at))}</td>
                      <td><b>${esc(p.order_number || 'Not Ordered')}</b></td>
                      <td>${esc(p.customer_name)}<br><small style="color:var(--mut)">${esc(p.customer_phone)}</small></td>
                      <td>${esc(p.gateway.toUpperCase())}<br><small style="color:var(--mut)">${esc(p.method || '—')}</small></td>
                      <td style="font-size:12px">
                        ${p.razorpay_payment_id ? `<div>Pay: <code>${esc(p.razorpay_payment_id)}</code></div>` : ''}
                        ${p.razorpay_order_id ? `<div>Ord: <code>${esc(p.razorpay_order_id)}</code></div>` : '—'}
                      </td>
                      <td><b>${inr(p.amount)}</b>${p.refund_amount > 0 ? `<br><small style="color:#a61d14">Refund: -${inr(p.refund_amount)}</small>` : ''}</td>
                      <td><span class="badge ${badgeCls(p.status)}">${p.status === 'Paid' ? 'Success (Paid)' : esc(p.status)}</span></td>
                      <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                          <button class="btn btn-sm btn-outline pay-view" data-id="${p.id}">Details</button>
                          ${canRefund ? `<button class="btn btn-sm btn-danger pay-ref" data-id="${p.id}">Refund</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--mut);padding:26px">No payment transactions recorded yet.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function bindPaymentsEvents() {
    const go = () => {
      state.paymentFilter.search = document.getElementById('pay-search').value.trim();
      state.paymentFilter.status = document.getElementById('pay-status').value;
      loadTabData('payments');
    };
    document.getElementById('pay-go').onclick = go;
    document.getElementById('pay-search').onkeydown = e => { if (e.key === 'Enter') go(); };
    document.getElementById('pay-status').onchange = go;
    root.querySelectorAll('.pay-view').forEach(b => {
      b.onclick = () => {
        const p = state.payments.find(x => x.id === Number(b.dataset.id));
        if (p) openPaymentModal(p);
      };
    });
    root.querySelectorAll('.pay-ref').forEach(b => {
      b.onclick = () => {
        const p = state.payments.find(x => x.id === Number(b.dataset.id));
        if (p) openRefundModal(p);
      };
    });
  }

  // ---- Coupons & Offers ----
  function openCouponModal(cp) {
    const c = cp || { code: '', title: '', description: '', discount_type: 'percent', discount_value: 10, min_order_amount: 0, max_discount: '', starts_at: '', expires_at: '', usage_limit: '', applies_to: 'all', target_ids: [], is_active: true };
    openModal(cp ? `Edit Coupon: ${c.code}` : 'Create Coupon / Offer', `
      <form id="cp-form" class="form-grid">
        <div class="field"><label>Coupon Code *</label><input name="code" type="text" value="${esc(c.code)}" placeholder="FESTIVE10" required style="text-transform:uppercase"></div>
        <div class="field"><label>Title / Offer Label</label><input name="title" type="text" value="${esc(c.title)}" placeholder="Akshaya Tritiya Offer"></div>
        <div class="field"><label>Discount Type</label>
          <select name="discount_type"><option value="percent" ${c.discount_type === 'percent' ? 'selected' : ''}>Percentage (%)</option><option value="fixed" ${c.discount_type === 'fixed' ? 'selected' : ''}>Fixed Amount (₹)</option></select>
        </div>
        <div class="field"><label>Discount Value *</label><input name="discount_value" type="number" step="0.01" min="1" value="${Number(c.discount_value || 10)}" required></div>
        <div class="field"><label>Minimum Order (₹)</label><input name="min_order_amount" type="number" min="0" value="${Number(c.min_order_amount || 0)}"></div>
        <div class="field"><label>Max Discount Cap (₹, optional)</label><input name="max_discount" type="number" min="0" value="${c.max_discount ?? ''}"></div>
        <div class="field"><label>Starts At</label><input name="starts_at" type="date" value="${c.starts_at ? String(c.starts_at).slice(0, 10) : ''}"></div>
        <div class="field"><label>Expires At</label><input name="expires_at" type="date" value="${c.expires_at ? String(c.expires_at).slice(0, 10) : ''}"></div>
        <div class="field"><label>Total Usage Limit (optional)</label><input name="usage_limit" type="number" min="1" value="${c.usage_limit ?? ''}"></div>
        <div class="field"><label>Applies To</label>
          <select name="applies_to"><option value="all" ${c.applies_to === 'all' ? 'selected' : ''}>All Jewellery</option><option value="categories" ${c.applies_to === 'categories' ? 'selected' : ''}>Selected Category IDs</option><option value="products" ${c.applies_to === 'products' ? 'selected' : ''}>Selected Product IDs</option></select>
        </div>
        <div class="field full"><label>Target Category / Product IDs (comma separated if restricted)</label><input name="target_ids_text" type="text" value="${esc((c.target_ids || []).join(', '))}"></div>
        <div class="field full"><div class="check-row"><label><input type="checkbox" name="is_active" ${c.is_active !== false ? 'checked' : ''}> Active Coupon</label></div></div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="cp-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${cp ? 'Save Coupon' : 'Create Coupon'}</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#cp-cancel').onclick = closeModal;
      body.querySelector('#cp-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const payload = {
          code: f.code.value.trim().toUpperCase(),
          title: f.title.value.trim(),
          discount_type: f.discount_type.value,
          discount_value: Number(f.discount_value.value),
          min_order_amount: Number(f.min_order_amount.value || 0),
          max_discount: f.max_discount.value ? Number(f.max_discount.value) : null,
          starts_at: f.starts_at.value || null,
          expires_at: f.expires_at.value || null,
          usage_limit: f.usage_limit.value ? Number(f.usage_limit.value) : null,
          applies_to: f.applies_to.value,
          target_ids: f.target_ids_text.value.split(',').map(x => Number(x.trim())).filter(Boolean),
          is_active: f.is_active.checked
        };
        try {
          if (cp) await api(`/api/admin/coupons/${cp.id}`, { method: 'PUT', body: payload });
          else await api('/api/admin/coupons', { method: 'POST', body: payload });
          toast('Coupon saved');
          closeModal();
          await loadTabData('coupons');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function renderCoupons() {
    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Coupons &amp; Promotional Offers (${state.coupons.length})</h2>
          <button class="btn btn-plum" id="btn-add-cp">+ Create Coupon</button>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Code</th><th>Offer</th><th>Discount</th><th>Min Order</th><th>Usage</th><th>Validity</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.coupons.length ? state.coupons.map(c => `
                <tr>
                  <td><code><b>${esc(c.code)}</b></code></td>
                  <td>${esc(c.title || c.code)}<div style="font-size:11.5px;color:var(--mut)">Applies: ${esc(c.applies_to)}</div></td>
                  <td><b>${c.discount_type === 'percent' ? c.discount_value + '%' : inr(c.discount_value)}</b>${c.max_discount ? `<br><small>Max ${inr(c.max_discount)}</small>` : ''}</td>
                  <td>${c.min_order_amount > 0 ? inr(c.min_order_amount) : '—'}</td>
                  <td>${c.used_count}${c.usage_limit ? ' / ' + c.usage_limit : ''}</td>
                  <td style="font-size:12px">${c.expires_at ? 'Until ' + esc(String(c.expires_at).slice(0, 10)) : 'No expiry'}</td>
                  <td><span class="badge ${c.is_active ? 'b-ok' : 'b-err'}">${c.is_active ? 'Active' : 'Inactive'}</span></td>
                  <td><div style="display:flex;gap:6px"><button class="btn btn-sm btn-plum edit-cp" data-id="${c.id}">Edit</button><button class="btn btn-sm btn-danger del-cp" data-id="${c.id}">Delete</button></div></td>
                </tr>
              `).join('') : '<tr><td colspan="8" style="text-align:center;color:var(--mut);padding:26px">No coupons created yet. Click "+ Create Coupon" to add a festive offer.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindCouponsEvents() {
    document.getElementById('btn-add-cp').onclick = () => openCouponModal(null);
    root.querySelectorAll('.edit-cp').forEach(b => {
      b.onclick = () => openCouponModal(state.coupons.find(x => x.id === Number(b.dataset.id)));
    });
    root.querySelectorAll('.del-cp').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this coupon?')) return;
        await api(`/api/admin/coupons/${b.dataset.id}`, { method: 'DELETE' });
        toast('Coupon deleted');
        await loadTabData('coupons');
      };
    });
  }

  // ---- Showrooms & Google Maps ----
  function openShowroomModal(sh) {
    const s = sh || { name: '', address: '', phone: '', email: '', hours: 'Mon – Sun: 10:00 AM – 8:30 PM', maps_url: '', embed_url: '', directions_url: '', is_primary: false, is_active: true, display_order: state.showrooms.length + 1 };
    openModal(sh ? `Edit Showroom: ${s.name}` : 'Add Showroom Location', `
      <form id="sh-form" class="form-grid">
        <div class="field full"><label>Showroom Name *</label><input name="name" type="text" value="${esc(s.name)}" required></div>
        <div class="field full"><label>Full Street Address *</label><textarea name="address" rows="2" required>${esc(s.address)}</textarea></div>
        <div class="field"><label>Phone</label><input name="phone" type="text" value="${esc(s.phone)}"></div>
        <div class="field"><label>Email</label><input name="email" type="email" value="${esc(s.email)}"></div>
        <div class="field"><label>Showroom Hours</label><input name="hours" type="text" value="${esc(s.hours)}"></div>
        <div class="field"><label>Display Order</label><input name="display_order" type="number" value="${Number(s.display_order || 1)}"></div>
        <div class="field full"><label>Google Maps Embed URL (<code>https://www.google.com/maps/embed?pb=...</code>)</label><input name="embed_url" type="url" value="${esc(s.embed_url)}"></div>
        <div class="field full"><label>Google Maps Link URL</label><input name="maps_url" type="url" value="${esc(s.maps_url)}"></div>
        <div class="field full"><label>Get Directions URL</label><input name="directions_url" type="url" value="${esc(s.directions_url)}"></div>
        <div class="field full"><div class="check-row"><label><input type="checkbox" name="is_primary" ${s.is_primary ? 'checked' : ''}> Primary Flagship Showroom</label><label><input type="checkbox" name="is_active" ${s.is_active !== false ? 'checked' : ''}> Active on Contact Page</label></div></div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-outline" id="sh-cancel">Cancel</button>
          <button type="submit" class="btn btn-plum">${sh ? 'Save Showroom' : 'Add Showroom'}</button>
        </div>
      </form>
    `, body => {
      body.querySelector('#sh-cancel').onclick = closeModal;
      body.querySelector('#sh-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const payload = {
          name: f.name.value.trim(),
          address: f.address.value.trim(),
          phone: f.phone.value.trim(),
          email: f.email.value.trim(),
          hours: f.hours.value.trim(),
          display_order: Number(f.display_order.value || 0),
          embed_url: f.embed_url.value.trim(),
          maps_url: f.maps_url.value.trim(),
          directions_url: f.directions_url.value.trim(),
          is_primary: f.is_primary.checked,
          is_active: f.is_active.checked
        };
        try {
          if (sh) await api(`/api/admin/showrooms/${sh.id}`, { method: 'PUT', body: payload });
          else await api('/api/admin/showrooms', { method: 'POST', body: payload });
          toast('Showroom location saved');
          closeModal();
          await loadTabData('showrooms');
        } catch (err) { toast(err.message, true); }
      };
    });
  }

  function renderShowrooms() {
    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Showrooms &amp; Google Maps (${state.showrooms.length})</h2>
          <button class="btn btn-plum" id="btn-add-sh">+ Add Showroom</button>
        </div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Showroom</th><th>Address</th><th>Phone / Hours</th><th>Flags</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.showrooms.map(s => `
                <tr>
                  <td><b>${esc(s.name)}</b></td>
                  <td style="font-size:13px">${esc(s.address)}</td>
                  <td style="font-size:12.5px">${esc(s.phone)}<br><small style="color:var(--mut)">${esc(s.hours)}</small></td>
                  <td>${s.is_primary ? '<span class="badge b-gold">Primary</span> ' : ''}<span class="badge ${s.is_active ? 'b-ok' : 'b-err'}">${s.is_active ? 'Active' : 'Hidden'}</span></td>
                  <td><div style="display:flex;gap:6px"><button class="btn btn-sm btn-plum edit-sh" data-id="${s.id}">Edit</button><button class="btn btn-sm btn-danger del-sh" data-id="${s.id}">Delete</button></div></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindShowroomsEvents() {
    document.getElementById('btn-add-sh').onclick = () => openShowroomModal(null);
    root.querySelectorAll('.edit-sh').forEach(b => { b.onclick = () => openShowroomModal(state.showrooms.find(x => x.id === Number(b.dataset.id))); });
    root.querySelectorAll('.del-sh').forEach(b => {
      b.onclick = async () => {
        if (!confirm('Delete this showroom location?')) return;
        await api(`/api/admin/showrooms/${b.dataset.id}`, { method: 'DELETE' });
        toast('Showroom deleted');
        await loadTabData('showrooms');
      };
    });
  }

  // ---- Reports ----
  function renderReports() {
    const r = state.reports || { summary: {}, sales_series: [], products: [], categories: [], payments: [], inventory: [], refunds: [] };
    const s = r.summary || {};
    const sub = state.reportFilters.subtab || 'sales';
    const q = new URLSearchParams({ from: state.reportFilters.from || '', to: state.reportFilters.to || '', group_by: state.reportFilters.group_by || 'daily', type: sub }).toString();

    let tableHtml = '';
    if (sub === 'sales') {
      tableHtml = `<table class="tbl"><thead><tr><th>Period</th><th>Orders</th><th>Net Revenue</th><th>GST Collected</th><th>Refunded</th></tr></thead><tbody>${(r.sales_series || []).map(x => `<tr><td><b>${esc(x.period)}</b></td><td>${x.order_count}</td><td><b>${inr(x.revenue)}</b></td><td>${inr(x.gst_amount)}</td><td>${inr(x.refund_amount)}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut);padding:20px">No sales in selected date range.</td></tr>'}</tbody></table>`;
    } else if (sub === 'products') {
      tableHtml = `<table class="tbl"><thead><tr><th>SKU</th><th>Product</th><th>Units Sold</th><th>Revenue</th><th>Current Stock</th></tr></thead><tbody>${(r.products || []).map(x => `<tr><td><code>${esc(x.sku || '-')}</code></td><td><b>${esc(x.product_name)}</b></td><td>${x.units_sold}</td><td><b>${inr(x.revenue)}</b></td><td>${x.stock_qty}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut);padding:20px">No product sales yet.</td></tr>'}</tbody></table>`;
    } else if (sub === 'categories') {
      tableHtml = `<table class="tbl"><thead><tr><th>Category</th><th>Catalog Items</th><th>Units Sold</th><th>Revenue</th></tr></thead><tbody>${(r.categories || []).map(x => `<tr><td><b>${esc(x.category_name)}</b></td><td>${x.product_count}</td><td>${x.units_sold}</td><td><b>${inr(x.revenue)}</b></td></tr>`).join('')}</tbody></table>`;
    } else if (sub === 'payments') {
      tableHtml = `<table class="tbl"><thead><tr><th>Payment Method</th><th>Payment Status</th><th>Orders</th><th>Amount</th><th>Refunded</th></tr></thead><tbody>${(r.payments || []).map(x => `<tr><td><b>${esc(x.payment_method)}</b></td><td>${esc(x.payment_status)}</td><td>${x.count}</td><td><b>${inr(x.amount)}</b></td><td>${inr(x.refunded)}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:var(--mut);padding:20px">No payments recorded.</td></tr>'}</tbody></table>`;
    } else if (sub === 'inventory') {
      tableHtml = `<table class="tbl"><thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Stock</th><th>Threshold</th><th>Stock Value</th></tr></thead><tbody>${(r.inventory || []).map(x => `<tr><td><code>${esc(x.sku || '-')}</code></td><td><b>${esc(x.name)}</b></td><td>${esc(x.category_name)}</td><td><span class="badge ${x.is_low_stock ? 'b-warn' : 'b-ok'}">${x.stock_qty}</span></td><td>${x.low_stock_threshold}</td><td><b>${inr(x.stock_value)}</b></td></tr>`).join('')}</tbody></table>`;
    } else if (sub === 'refunds') {
      tableHtml = `<table class="tbl"><thead><tr><th>Order #</th><th>Customer</th><th>Order Total</th><th>Refunded</th><th>Order Status</th><th>Payment Status</th></tr></thead><tbody>${(r.refunds || []).map(x => `<tr><td><b>${esc(x.order_number)}</b></td><td>${esc(x.customer_name)}</td><td>${inr(x.total_amount)}</td><td><b style="color:#a61d14">${inr(x.refund_amount)}</b></td><td>${esc(x.order_status)}</td><td>${esc(x.payment_status)}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:20px">No refunds or cancellations recorded.</td></tr>'}</tbody></table>`;
    }

    return `
      <div class="kpi-grid">
        <div class="kpi-card plum-card"><div class="kpi-label">Net Revenue</div><div class="kpi-val">${inr(s.net_revenue)}</div><div class="kpi-sub">${s.total_orders || 0} total order(s)</div></div>
        <div class="kpi-card"><div class="kpi-label">GST Summary</div><div class="kpi-val">${inr(s.total_gst)}</div><div class="kpi-sub">Discounts given: ${inr(s.total_discounts)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Refunds / Cancels</div><div class="kpi-val">${inr(s.total_refunded)}</div><div class="kpi-sub">${s.cancelled_or_returned_count || 0} cancelled/returned</div></div>
        <div class="kpi-card"><div class="kpi-label">Shipping Collected</div><div class="kpi-val">${inr(s.total_shipping)}</div><div class="kpi-sub">Grouping: ${esc(r.group_by)}</div></div>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>Detailed Business Reports</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a class="btn btn-sm btn-outline" href="/api/admin/reports/export.csv?${q}">Export CSV</a>
            <a class="btn btn-sm btn-plum" href="/api/admin/reports/export.pdf?${q}" target="_blank" rel="noopener">Export PDF</a>
          </div>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <input id="rp-from" type="date" value="${esc(state.reportFilters.from)}">
            <input id="rp-to" type="date" value="${esc(state.reportFilters.to)}">
            <select id="rp-group">
              ${['daily', 'weekly', 'monthly', 'yearly'].map(g => `<option value="${g}" ${state.reportFilters.group_by === g ? 'selected' : ''}>Group: ${g}</option>`).join('')}
            </select>
            <button class="btn btn-plum btn-sm" id="rp-apply">Apply Range</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
            ${[['sales', 'Sales Summary'], ['products', 'Product Sales'], ['categories', 'Category Breakdown'], ['payments', 'Payment Methods'], ['inventory', 'Inventory Valuation'], ['refunds', 'Returns & Refunds']].map(([k, l]) => `<button class="btn btn-sm ${sub === k ? 'btn-plum' : 'btn-outline'} rp-sub" data-sub="${k}">${l}</button>`).join('')}
          </div>
          <div class="tbl-wrap">${tableHtml}</div>
        </div>
      </div>
    `;
  }

  function bindReportsEvents() {
    document.getElementById('rp-apply').onclick = () => {
      state.reportFilters.from = document.getElementById('rp-from').value;
      state.reportFilters.to = document.getElementById('rp-to').value;
      state.reportFilters.group_by = document.getElementById('rp-group').value;
      loadTabData('reports');
    };
    root.querySelectorAll('.rp-sub').forEach(b => {
      b.onclick = () => { state.reportFilters.subtab = b.dataset.sub; render(); };
    });
  }

  // ---- Store, GST, Invoice & Email Settings ----
  function renderSettings() {
    const st = state.settings.store_settings || {};
    const em = state.settings.email_settings || {};
    return `
      <div class="two-col">
        <div class="panel">
          <div class="panel-head"><h3>Store Details, GST &amp; Invoice Rules</h3></div>
          <div class="panel-body">
            <form id="store-settings-form" class="form-grid">
              <div class="field"><label>Store Brand Name</label><input name="store_name" type="text" value="${esc(st.store_name || '')}"></div>
              <div class="field"><label>Legal Entity Name (for Tax Invoice)</label><input name="legal_name" type="text" value="${esc(st.legal_name || '')}"></div>
              <div class="field"><label>GSTIN (blank = Order Invoice only)</label><input name="gstin" type="text" value="${esc(st.gstin || '')}" placeholder="e.g. 33AABCS1429B1ZS"></div>
              <div class="field"><label>Store Phone</label><input name="phone" type="text" value="${esc(st.phone || '')}"></div>
              <div class="field full"><label>Registered Address</label><textarea name="address" rows="2">${esc(st.address || '')}</textarea></div>
              <div class="field"><label>Default GST (%)</label><input name="default_gst_pct" type="number" step="0.1" value="${Number(st.default_gst_pct ?? 3)}"></div>
              <div class="field"><label>Standard Shipping Fee (₹)</label><input name="shipping_charge" type="number" min="0" value="${Number(st.shipping_charge ?? 0)}"></div>
              <div class="field"><label>Free Shipping Above (₹)</label><input name="free_shipping_threshold" type="number" min="0" value="${Number(st.free_shipping_threshold ?? 50000)}"></div>
              <div class="field"><label>Invoice Number Prefix</label><input name="invoice_prefix" type="text" value="${esc(st.invoice_prefix || 'SDJ/INV')}"></div>
              <div class="field full"><label>Invoice Footer / Terms</label><textarea name="invoice_terms" rows="2">${esc(st.invoice_terms || '')}</textarea></div>
              <div class="field full"><div class="check-row"><label><input type="checkbox" name="tax_inclusive" ${st.tax_inclusive !== false ? 'checked' : ''}> Product Prices Are Tax-Inclusive</label></div></div>
              <div class="full"><button type="submit" class="btn btn-plum">Save Store &amp; Tax Settings</button></div>
            </form>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <h3>Email Notifications (Resend API)</h3>
            <span class="badge ${em.api_key_configured ? 'b-ok' : 'b-warn'}">${em.api_key_configured ? 'RESEND_API_KEY Ready' : 'API Key Missing in .env'}</span>
          </div>
          <div class="panel-body">
            <form id="email-settings-form" class="form-grid">
              <div class="field"><label>Sender Display Name</label><input name="from_name" type="text" value="${esc(em.from_name || '')}"></div>
              <div class="field"><label>Verified Sender Email (From)</label><input name="from_email" type="email" value="${esc(em.from_email || '')}"></div>
              <div class="field"><label>Admin Alert Recipient (Business Email)</label><input name="business_email" type="email" value="${esc(em.business_email || '')}"></div>
              <div class="field"><label>Reply-To Email</label><input name="reply_to" type="email" value="${esc(em.reply_to || '')}"></div>
              <div class="field full">
                <div class="check-row">
                  <label><input type="checkbox" name="enabled" ${em.enabled !== false ? 'checked' : ''}> Enable Automated Emails</label>
                  <label><input type="checkbox" name="notify_customer_on_order" ${em.notify_customer_on_order !== false ? 'checked' : ''}> Email Customer on Order/Status</label>
                  <label><input type="checkbox" name="notify_admin_on_order" ${em.notify_admin_on_order !== false ? 'checked' : ''}> Alert Admin on New Orders</label>
                  <label><input type="checkbox" name="attach_invoice_pdf" ${em.attach_invoice_pdf !== false ? 'checked' : ''}> Attach Invoice PDF</label>
                </div>
              </div>
              <div class="full" style="display:flex;gap:10px;flex-wrap:wrap">
                <button type="submit" class="btn btn-plum">Save Email Settings</button>
                <button type="button" class="btn btn-outline" id="btn-test-email">Send Test Email</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Recent Email Delivery Logs (${state.emailLogs.length})</h3></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Time</th><th>Event</th><th>Recipient</th><th>Subject</th><th>Status</th><th>Detail / Provider ID</th></tr></thead>
            <tbody>
              ${state.emailLogs.length ? state.emailLogs.map(l => `
                <tr>
                  <td>${esc(fmtDate(l.created_at))}</td>
                  <td><code>${esc(l.event_type)}</code></td>
                  <td>${esc(l.recipient)}</td>
                  <td>${esc(l.subject)}</td>
                  <td><span class="badge ${l.status === 'sent' ? 'b-ok' : l.status === 'failed' ? 'b-err' : 'b-warn'}">${esc(l.status)}</span></td>
                  <td style="font-size:12px">${esc(l.error_message || l.provider_id || '—')}</td>
                </tr>
              `).join('') : '<tr><td colspan="6" style="text-align:center;color:var(--mut);padding:20px">No email delivery attempts logged yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function bindSettingsEvents() {
    document.getElementById('store-settings-form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: {
            store_settings: {
              store_name: f.store_name.value.trim(),
              legal_name: f.legal_name.value.trim(),
              gstin: f.gstin.value.trim(),
              phone: f.phone.value.trim(),
              address: f.address.value.trim(),
              default_gst_pct: Number(f.default_gst_pct.value || 3),
              shipping_charge: Number(f.shipping_charge.value || 0),
              free_shipping_threshold: Number(f.free_shipping_threshold.value || 0),
              invoice_prefix: f.invoice_prefix.value.trim() || 'SDJ/INV',
              invoice_terms: f.invoice_terms.value.trim(),
              tax_inclusive: f.tax_inclusive.checked
            }
          }
        });
        toast('Store, GST & invoice settings saved');
        await loadTabData('settings');
      } catch (err) { toast(err.message, true); }
    };
    document.getElementById('email-settings-form').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        await api('/api/admin/settings', {
          method: 'PUT',
          body: {
            email_settings: {
              from_name: f.from_name.value.trim(),
              from_email: f.from_email.value.trim(),
              business_email: f.business_email.value.trim(),
              reply_to: f.reply_to.value.trim(),
              enabled: f.enabled.checked,
              notify_customer_on_order: f.notify_customer_on_order.checked,
              notify_admin_on_order: f.notify_admin_on_order.checked,
              attach_invoice_pdf: f.attach_invoice_pdf.checked
            }
          }
        });
        toast('Email settings saved');
        await loadTabData('settings');
      } catch (err) { toast(err.message, true); }
    };
    document.getElementById('btn-test-email').onclick = async () => {
      try {
        const res = await api('/api/admin/settings/test-email', { method: 'POST', body: {} });
        toast('Test email queued successfully! ID: ' + (res.id || 'ok'));
        await loadTabData('settings');
      } catch (err) {
        toast(err.message, true);
        await loadTabData('settings');
      }
    };
  }

  // ---- Main Render ----
  const titles = {
    overview: 'Dashboard Overview',
    products: 'Product Management',
    categories: 'Category Management',
    curatedCollections: 'Collections Management',
    rates: 'Gold & Silver Rate Management',
    orders: 'Order Management',
    coupons: 'Coupons & Offers',
    payments: 'Payments & Refunds',
    customers: 'Customer Directory',
    reports: 'Reports & Analytics',
    showrooms: 'Showrooms & Google Maps',
    menus: 'Menu Management',
    buttonLinks: 'Button Links',
    contacts: 'WhatsApp & Contact',
    headerFooter: 'Header & Footer',
    designManager: 'Website Image & Design Manager',
    plugins: 'Plugins Management',
    pages: 'Page Content Builder',
    appearance: 'Website Appearance',
    customCss: 'Custom CSS',
    content: 'Website Content',
    media: 'Media Library',
    seo: 'SEO Management',
    enquiries: 'Customer Enquiries',
    settings: 'Store, GST & Email Settings',
    backup: 'Backup, Restore & CSV',
    security: 'Security, Profile & Logs'
  };

  function render() {
    if (!state.admin) {
      renderLogin();
      return;
    }

    const rate = state.dashboard?.current_rate || state.rates?.current;
    const navItems = [
      ['overview', 'Dashboard Overview'],
      ['products', 'Products'],
      ['categories', 'Categories'],
      ['curatedCollections', 'Collections'],
      ['rates', 'Gold & Silver Rate Management'],
      ['orders', 'Orders'],
      ['coupons', 'Coupons & Offers'],
      ['payments', 'Payments & Refunds'],
      ['customers', 'Customers'],
      ['reports', 'Reports & Analytics'],
      ['showrooms', 'Showrooms & Maps'],
      ['menus', 'Menu Management'],
      ['buttonLinks', 'Button Links'],
      ['contacts', 'WhatsApp & Contact'],
      ['headerFooter', 'Header & Footer'],
      ['designManager', 'Website Image & Design Manager'],
      ['plugins', 'Plugins'],
      ['pages', 'Page Builder'],
      ['appearance', 'Website Appearance'],
      ['customCss', 'Custom CSS'],
      ['content', 'Website Content'],
      ['media', 'Media Library'],
      ['seo', 'SEO Management'],
      ['enquiries', 'Enquiries'],
      ['settings', 'Store & Email Settings'],
      ['backup', 'Backup & CSV'],
      ['security', 'Security & Profile']
    ];

    let viewHtml = '';
    if (state.tab === 'overview') viewHtml = renderOverview();
    else if (state.tab === 'products') viewHtml = renderProducts();
    else if (state.tab === 'categories') viewHtml = renderCategories();
    else if (state.tab === 'curatedCollections') viewHtml = renderCuratedCollections();
    else if (state.tab === 'rates') viewHtml = renderRates();
    else if (state.tab === 'orders') viewHtml = renderOrders();
    else if (state.tab === 'coupons') viewHtml = renderCoupons();
    else if (state.tab === 'payments') viewHtml = renderPayments();
    else if (state.tab === 'customers') viewHtml = renderCustomers();
    else if (state.tab === 'reports') viewHtml = renderReports();
    else if (state.tab === 'showrooms') viewHtml = renderShowrooms();
    else if (state.tab === 'menus') viewHtml = renderMenus();
    else if (state.tab === 'buttonLinks') viewHtml = renderButtonLinks();
    else if (state.tab === 'contacts') viewHtml = renderContacts();
    else if (state.tab === 'headerFooter') viewHtml = renderHeaderFooter();
    else if (state.tab === 'designManager') viewHtml = window.SDJ_CMS_STUDIO ? window.SDJ_CMS_STUDIO.render({ api, state, toast, esc, imgSrc, openModal, closeModal, openMediaPicker, fmtDate, loadTabData, switchTab, render }) : '<div class="panel"><div class="panel-body">CMS Studio unavailable</div></div>';
    else if (state.tab === 'plugins') viewHtml = window.SDJ_PLUGINS_UI ? window.SDJ_PLUGINS_UI.render({ api, state, toast, esc, openModal, closeModal, loadTabData, render }) : '<div class="panel"><div class="panel-body">Plugins UI unavailable</div></div>';
    else if (state.tab === 'pages') viewHtml = renderPages();
    else if (state.tab === 'appearance') viewHtml = renderAppearance();
    else if (state.tab === 'customCss') viewHtml = renderCustomCss();
    else if (state.tab === 'content') viewHtml = renderContent();
    else if (state.tab === 'media') viewHtml = renderMedia();
    else if (state.tab === 'seo') viewHtml = renderSeo();
    else if (state.tab === 'enquiries') viewHtml = renderEnquiries();
    else if (state.tab === 'settings') viewHtml = renderSettings();
    else if (state.tab === 'backup') viewHtml = renderBackup();
    else if (state.tab === 'security') viewHtml = renderSecurity();

    root.innerHTML = `
      <div class="app-shell">
        <div class="sb-backdrop ${state.sidebarOpen ? 'open' : ''}" id="sb-backdrop"></div>
        <aside class="sidebar ${state.sidebarOpen ? 'open' : ''}">
          <div class="sb-brand">
            <img src="/images/logo-gold.png" alt="Shree Devi Jewellers">
            <div>
              <b>Shree Devi</b>
              <small>Admin Studio</small>
            </div>
          </div>
          <nav class="sb-nav">
            <div class="sb-group">Management</div>
            ${navItems.map(([k, lbl]) => `
              <button class="sb-link ${state.tab === k ? 'active' : ''}" data-tab="${k}">
                ${icons[k] || ''}<span>${lbl}</span>
              </button>
            `).join('')}
          </nav>
          <div class="sb-foot">
            <a class="btn btn-sm" href="/" target="_blank" rel="noopener">View Live Website &rarr;</a>
            <button class="btn btn-sm btn-outline" id="btn-logout" style="color:var(--gold2);border-color:rgba(200,150,62,.45)">Logout</button>
          </div>
        </aside>

        <div class="main-col">
          <header class="topbar">
            <div class="tb-left">
              <button class="burger-btn" id="burger-btn" aria-label="Toggle menu">&#9776;</button>
              <h1>${titles[state.tab] || 'Dashboard'}</h1>
            </div>
            <div class="tb-right">
              ${rate ? `<div class="rate-pill">22K Gold: <b>${inr(rate.gold_22k)}/g</b> &middot; Silver: <b>${inr(rate.silver_1g)}/g</b></div>` : ''}
              <div class="admin-chip">
                <span>${esc(state.admin.name)}</span>
                <span class="role-badge">${esc(state.admin.role.replace('_', ' '))}</span>
              </div>
            </div>
          </header>
          <main class="content">
            ${viewHtml}
          </main>
        </div>
      </div>
    `;

    document.getElementById('burger-btn').onclick = () => {
      state.sidebarOpen = !state.sidebarOpen;
      render();
    };
    document.getElementById('sb-backdrop').onclick = () => {
      state.sidebarOpen = false;
      render();
    };
    root.querySelectorAll('.sb-link[data-tab]').forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });
    document.getElementById('btn-logout').onclick = async () => {
      try { await api('/api/admin/logout', { method: 'POST' }); } catch (_) {}
      state.admin = null;
      state.csrfToken = '';
      toast('Signed out safely');
      render();
    };

    if (state.tab === 'overview') bindOverviewEvents();
    else if (state.tab === 'products') bindProductsEvents();
    else if (state.tab === 'categories') bindCategoriesEvents();
    else if (state.tab === 'curatedCollections') bindCuratedCollectionsEvents();
    else if (state.tab === 'rates') bindRatesEvents();
    else if (state.tab === 'orders') bindOrdersEvents();
    else if (state.tab === 'coupons') bindCouponsEvents();
    else if (state.tab === 'payments') bindPaymentsEvents();
    else if (state.tab === 'customers') bindCustomersEvents();
    else if (state.tab === 'reports') bindReportsEvents();
    else if (state.tab === 'showrooms') bindShowroomsEvents();
    else if (state.tab === 'menus') bindMenusEvents();
    else if (state.tab === 'buttonLinks') bindButtonLinksEvents();
    else if (state.tab === 'contacts') bindContactsEvents();
    else if (state.tab === 'headerFooter') bindHeaderFooterEvents();
    else if (state.tab === 'designManager') window.SDJ_CMS_STUDIO?.bind({ api, state, toast, esc, imgSrc, openModal, closeModal, openMediaPicker, fmtDate, loadTabData, switchTab, render });
    else if (state.tab === 'plugins') window.SDJ_PLUGINS_UI?.bind({ api, state, toast, esc, openModal, closeModal, loadTabData, render });
    else if (state.tab === 'pages') bindPagesEvents();
    else if (state.tab === 'appearance') bindAppearanceEvents();
    else if (state.tab === 'customCss') bindCustomCssEvents();
    else if (state.tab === 'content') bindContentEvents();
    else if (state.tab === 'media') bindMediaEvents();
    else if (state.tab === 'seo') bindSeoEvents();
    else if (state.tab === 'enquiries') bindEnquiriesEvents();
    else if (state.tab === 'settings') bindSettingsEvents();
    else if (state.tab === 'backup') bindBackupEvents();
    else if (state.tab === 'security') bindSecurityEvents();
  }

  async function init() {
    try {
      const res = await api('/api/admin/me');
      state.admin = res.admin;
      state.csrfToken = res.csrfToken;
      await loadTabData('overview');
    } catch {
      state.admin = null;
      render();
    }
  }

  init();
})();
