(() => {
  const ui = {
    view: 'installed', // 'installed' | 'add' | 'wp'
    installedFilter: 'all', // 'all' | 'active' | 'inactive' | 'updates'
    searchInstalled: '',
    catalogSearch: '',
    catalogCat: 'all',
    busySlug: '',
    wpQuery: '',
    wpResults: null,
    wpError: ''
  };

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function renderSettingsFormHtml(p) {
    const cfg = p.config || {};
    if (p.slug === 'festive-announcement-ribbon') {
      return `
        <div class="field full"><label>Offer Announcement Message</label><input name="message" type="text" value="${esc(cfg.message || '')}" required></div>
        <div class="field"><label>Button Link Label</label><input name="link_text" type="text" value="${esc(cfg.link_text || 'Shop Now')}"></div>
        <div class="field"><label>Button URL</label><input name="link_url" type="text" value="${esc(cfg.link_url || '#/shop/')}"></div>
      `;
    }
    if (p.slug === 'bis-hallmark-trust-seals') {
      return `
        <div class="field full"><label>Trust Seal 1</label><input name="badge_1" type="text" value="${esc(cfg.badge_1 || 'BIS 916 Hallmarked')}" required></div>
        <div class="field full"><label>Trust Seal 2</label><input name="badge_2" type="text" value="${esc(cfg.badge_2 || 'HUID Verified Purity')}"></div>
        <div class="field full"><label>Trust Seal 3</label><input name="badge_3" type="text" value="${esc(cfg.badge_3 || 'Insured Showroom Pickup / Shipping')}"></div>
      `;
    }
    if (p.slug === 'recently-viewed-jewellery') {
      return `
        <div class="field"><label>Section Heading</label><input name="heading" type="text" value="${esc(cfg.heading || 'Recently Viewed Jewellery')}"></div>
        <div class="field"><label>Max Items Displayed (1-8)</label><input name="max_items" type="number" min="1" max="8" value="${Number(cfg.max_items || 4)}"></div>
      `;
    }
    if (p.slug === 'whatsapp-concierge-bubble') {
      return `
        <div class="field full"><label>Concierge Tooltip Text</label><input name="tooltip_text" type="text" value="${esc(cfg.tooltip_text || 'Need sizing or gold rate help? Chat with our showroom')}"></div>
        <div class="field full"><div class="check-row"><label><input type="checkbox" name="show_on_mobile" ${cfg.show_on_mobile !== false ? 'checked' : ''}> Display tooltip on mobile devices</label></div></div>
      `;
    }
    if (p.slug === 'ga4-meta-analytics') {
      return `
        <div class="field"><label>Google Analytics 4 Measurement ID</label><input name="ga4_id" type="text" placeholder="G-XXXXXXXXXX" value="${esc(cfg.ga4_id || '')}"></div>
        <div class="field"><label>Meta (Facebook) Pixel ID</label><input name="meta_pixel_id" type="text" placeholder="123456789012345" value="${esc(cfg.meta_pixel_id || '')}"></div>
      `;
    }
    if (p.slug === 'wordpress-rest-bridge') {
      return `
        <div class="field"><label>Posts Per Sync (1-20)</label><input name="post_limit" type="number" min="1" max="20" value="${Number(cfg.post_limit || 5)}"></div>
        <div class="field"><label>Cache Duration (Seconds)</label><input name="cache_seconds" type="number" min="30" max="3600" value="${Number(cfg.cache_seconds || 300)}"></div>
      `;
    }
    const entries = Object.entries(cfg);
    if (!entries.length) {
      return `<p style="font-size:13.5px;color:var(--mut)">This plugin operates automatically and has no extra configuration fields.</p>`;
    }
    return entries.map(([k, v]) => `
      <div class="field full">
        <label>${esc(k)}</label>
        <input name="${esc(k)}" type="text" value="${esc(String(v ?? ''))}">
      </div>
    `).join('');
  }

  function render(ctx) {
    const data = ctx.state.pluginsData || { plugins: [], catalog: [], wp_bridge: {} };
    const installed = data.plugins || [];
    const catalog = data.catalog || [];
    const wpBridge = data.wp_bridge || {};

    const totalInstalled = installed.length;
    const activeCount = installed.filter(p => p.is_active).length;
    const inactiveCount = totalInstalled - activeCount;
    const updateCount = installed.filter(p => p.update_available).length;

    const filteredInstalled = installed.filter(p => {
      if (ui.installedFilter === 'active' && !p.is_active) return false;
      if (ui.installedFilter === 'inactive' && p.is_active) return false;
      if (ui.installedFilter === 'updates' && !p.update_available) return false;
      if (ui.searchInstalled) {
        const q = ui.searchInstalled.toLowerCase();
        if (!(p.name + ' ' + p.description + ' ' + p.slug + ' ' + p.category).toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const filteredCatalog = catalog.filter(c => {
      if (ui.catalogCat !== 'all' && c.category !== ui.catalogCat) return false;
      if (ui.catalogSearch) {
        const q = ui.catalogSearch.toLowerCase();
        if (!(c.name + ' ' + c.description + ' ' + c.slug + ' ' + c.category).toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const headerBanner = `
      <div class="kpi-grid" style="margin-bottom:18px">
        <div class="kpi-card plum-card">
          <div class="kpi-label">Total Installed Plugins</div>
          <div class="kpi-val">${totalInstalled}</div>
          <div class="kpi-sub">Active &amp; modular store extensions</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Active Plugins</div>
          <div class="kpi-val">${activeCount}</div>
          <div class="kpi-sub">Currently running on website</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Inactive Plugins</div>
          <div class="kpi-val">${inactiveCount}</div>
          <div class="kpi-sub">Installed &amp; ready to enable</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Updates Available</div>
          <div class="kpi-val">${updateCount}</div>
          <div class="kpi-sub">${updateCount ? 'One-click safe updates ready' : 'All plugins up to date'}</div>
        </div>
      </div>

      <div class="toolbar" style="justify-content:space-between;margin-bottom:16px">
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn ${ui.view === 'installed' ? 'btn-plum' : 'btn-outline'}" id="plg-tab-installed">Installed Plugins (${totalInstalled})</button>
          <button type="button" class="btn ${ui.view === 'add' ? 'btn-plum' : 'btn-outline'}" id="plg-tab-add">+ Add New Plugin</button>
          <button type="button" class="btn btn-sm ${ui.view === 'wp' ? 'btn-plum' : 'btn-outline'}" id="plg-tab-wp">WordPress API / Directory</button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-sm btn-outline" id="plg-check-updates">Check Updates</button>
          <button type="button" class="btn btn-sm btn-outline" id="plg-upload-custom">Upload Custom Plugin (.json)</button>
        </div>
      </div>
    `;

    if (ui.view === 'installed') {
      return headerBanner + `
        <div class="panel">
          <div class="panel-head">
            <h2>Installed Plugins (${filteredInstalled.length})</h2>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${[['all', `All (${totalInstalled})`], ['active', `Active (${activeCount})`], ['inactive', `Inactive (${inactiveCount})`], ['updates', `Updates (${updateCount})`]].map(([k, l]) =>
                `<button type="button" class="btn btn-sm ${ui.installedFilter === k ? 'btn-plum' : 'btn-outline'} plg-filter-btn" data-f="${k}">${l}</button>`
              ).join('')}
            </div>
          </div>
          <div class="panel-body">
            <div class="toolbar">
              <input id="plg-search-in" class="grow" type="text" placeholder="Search installed plugins by name or description..." value="${esc(ui.searchInstalled)}">
            </div>
            <div class="tbl-wrap">
              <table class="tbl">
                <thead>
                  <tr>
                    <th style="width:26%">Plugin</th>
                    <th>Description &amp; Details</th>
                    <th style="width:12%">Status</th>
                    <th style="width:28%">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredInstalled.length ? filteredInstalled.map(p => `
                    <tr>
                      <td>
                        <div style="font-weight:600;color:var(--plum);font-size:14.5px">${esc(p.name)}</div>
                        <div style="font-size:12px;color:var(--mut);margin-top:3px">
                          Version <b>v${esc(p.version)}</b> · By ${esc(p.author)}
                        </div>
                        ${p.is_system ? `<div style="margin-top:5px"><span class="badge b-plum">Essential System Component</span></div>` : ''}
                      </td>
                      <td>
                        <div style="font-size:13.5px;line-height:1.5">${esc(p.description)}</div>
                        ${p.update_available ? `
                          <div style="margin-top:8px;padding:7px 10px;background:#fff8e6;border:1px solid #e2b566;border-radius:6px;font-size:12.5px;color:#6c4600;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                            <span>Update available: <b>v${esc(p.latest_version)}</b> (compatible with Shree Devi Core)</span>
                            <button type="button" class="btn btn-sm btn-plum plg-update-btn" data-id="${p.id}">Update Now</button>
                          </div>
                        ` : ''}
                      </td>
                      <td>
                        <span class="badge ${p.is_active ? 'b-ok' : 'b-err'}">${p.is_active ? 'Active' : 'Inactive'}</span>
                      </td>
                      <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap">
                          ${p.is_active
                            ? (p.is_system
                                ? `<button type="button" class="btn btn-sm btn-outline" disabled title="Essential system components stay active">Core Active</button>`
                                : `<button type="button" class="btn btn-sm btn-outline plg-toggle-btn" data-action="deactivate" data-id="${p.id}">Deactivate</button>`)
                            : `<button type="button" class="btn btn-sm btn-plum plg-toggle-btn" data-action="activate" data-id="${p.id}">Activate</button>`}
                          ${!p.is_system ? `<button type="button" class="btn btn-sm btn-outline plg-cfg-btn" data-id="${p.id}">Configure</button>` : ''}
                          ${!p.is_system
                            ? `<button type="button" class="btn btn-sm btn-danger plg-del-btn" data-id="${p.id}" ${p.is_active ? 'title="Deactivate before deleting"' : ''}>Delete</button>`
                            : `<button type="button" class="btn btn-sm btn-outline" disabled title="Protected essential system component">Protected</button>`}
                        </div>
                      </td>
                    </tr>
                  `).join('') : `<tr><td colspan="4" style="text-align:center;color:var(--mut);padding:26px">No plugins match your current filter.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    }

    if (ui.view === 'add') {
      const cats = ['all', 'merchandising', 'marketing', 'seo', 'customer-support', 'analytics', 'integrations'];
      return headerBanner + `
        <div class="panel">
          <div class="panel-head">
            <h2>Add New Plugins — Storefront Extensions Directory</h2>
            <small style="color:var(--mut)">Install and activate real functional modules directly in your store</small>
          </div>
          <div class="panel-body">
            <div class="toolbar">
              <input id="plg-cat-search" class="grow" type="text" placeholder="Search plugins by name, feature, or keyword..." value="${esc(ui.catalogSearch)}">
              <select id="plg-cat-filter" style="width:auto">
                ${cats.map(c => `<option value="${c}" ${ui.catalogCat === c ? 'selected' : ''}>Category: ${c === 'all' ? 'All Plugins' : c}</option>`).join('')}
              </select>
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:16px">
              ${filteredCatalog.length ? filteredCatalog.map(c => `
                <div style="border:1px solid var(--border);border-radius:12px;background:#fff;padding:16px;display:flex;flex-direction:column;justify-content:space-between;gap:12px">
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                      <b style="font-size:15.5px;color:var(--plum)">${esc(c.name)}</b>
                      <span class="badge b-plum">v${esc(c.version)}</span>
                    </div>
                    <div style="font-size:11.5px;color:var(--mut);margin-top:2px">Category: ${esc(c.category)} · By ${esc(c.author)}</div>
                    <p style="font-size:13px;line-height:1.5;margin:10px 0">${esc(c.description)}</p>
                    ${(c.features || []).length ? `<ul style="margin:0 0 0 18px;font-size:12px;color:var(--mut);line-height:1.5">${c.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #f2e6d5;padding-top:10px">
                    ${c.installed
                      ? `<span class="badge ${c.is_active ? 'b-ok' : 'b-plum'}">${c.is_active ? 'Installed & Active' : `Installed (v${esc(c.installed_version)})`}</span>
                         <button type="button" class="btn btn-sm btn-outline plg-go-installed">Manage</button>`
                      : (ui.busySlug === c.slug
                          ? `<span style="font-size:12.5px;color:var(--plum);font-weight:600">Installing plugin...</span>`
                          : `<button type="button" class="btn btn-sm btn-outline plg-install-btn" data-slug="${esc(c.slug)}" data-act="0">Install</button>
                             <button type="button" class="btn btn-sm btn-plum plg-install-btn" data-slug="${esc(c.slug)}" data-act="1">Install &amp; Activate</button>`)}
                  </div>
                </div>
              `).join('') : `<p style="padding:20px;color:var(--mut)">No available plugins matched your search.</p>`}
            </div>
          </div>
        </div>
      `;
    }

    // WordPress REST Connection & WordPress.org Plugin Directory Browser
    return headerBanner + `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head"><h2>External WordPress Installation Bridge</h2></div>
        <div class="panel-body">
          <p style="font-size:13.5px;line-height:1.55;margin-bottom:10px">
            <b>Architecture Note:</b> Shree Devi Jewellers runs natively on Node.js + Express + SQLite. Server credentials for connecting to an external WordPress installation are read strictly from server environment variables (<code>WP_SITE_URL</code>, <code>WP_API_USER</code>, <code>WP_APP_PASSWORD</code>) and are never exposed in frontend code.
          </p>
          <div style="padding:12px;border-radius:8px;background:#fbf4ea;border:1px solid #ecd9c2;font-size:13px">
            <b>Connection Status:</b>
            ${wpBridge.configured
              ? `<span class="badge b-ok">Configured</span> · Site: <code>${esc(wpBridge.site_url)}</code> · Auth: ${wpBridge.authenticated ? 'Configured securely on server' : 'Public REST mode'}`
              : `<span class="badge" style="background:#f5efe6;color:#7d6a72">Not Configured</span> (Set <code>WP_SITE_URL</code> in <code>.env</code> and activate the <b>WordPress REST API Secure Connector</b> plugin to sync posts safely.)`}
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Browse Official WordPress.org Plugin Directory (Reference Search)</h2></div>
        <div class="panel-body">
          <form id="wp-dir-form" class="toolbar">
            <input id="wp-dir-q" class="grow" type="text" placeholder="Search WordPress.org plugins (e.g. woocommerce, seo, whatsapp)..." value="${esc(ui.wpQuery)}" required>
            <button type="submit" class="btn btn-plum btn-sm">Search WordPress.org</button>
          </form>
          ${ui.wpError ? `<div class="alert-err">${esc(ui.wpError)}</div>` : ''}
          ${Array.isArray(ui.wpResults) ? (ui.wpResults.length ? `
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px">
              ${ui.wpResults.map(w => `
                <div style="border:1px solid var(--border);border-radius:10px;padding:14px;background:#fff">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <b style="color:var(--plum)">${esc(w.name)}</b>
                    <span class="badge b-plum">v${esc(w.version)}</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--mut);margin:4px 0">By ${esc(w.author || 'WordPress.org')} · ${Number(w.active_installs || 0).toLocaleString()} active installs</div>
                  <p style="font-size:12.5px;line-height:1.45;margin:8px 0">${esc(w.short_description)}</p>
                  ${w.homepage ? `<a href="${esc(w.homepage)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--wine);font-weight:600">View on WordPress.org &rarr;</a>` : ''}
                </div>
              `).join('')}
            </div>
          ` : `<p style="color:var(--mut);font-size:13px">No matching plugins found in the WordPress.org directory.</p>`) : `<p style="color:var(--mut);font-size:13px">Search above to query live plugin metadata directly from <code>api.wordpress.org</code>. Use the <b>Add New Plugin</b> tab to install native extensions that execute directly in Shree Devi Jewellers.</p>`}
        </div>
      </div>
    `;
  }

  function bind(ctx) {
    const root = document.getElementById('admin-root');
    const data = ctx.state.pluginsData || { plugins: [], catalog: [] };

    const tInst = document.getElementById('plg-tab-installed');
    const tAdd = document.getElementById('plg-tab-add');
    const tWp = document.getElementById('plg-tab-wp');
    if (tInst) tInst.onclick = () => { ui.view = 'installed'; ctx.render(); };
    if (tAdd) tAdd.onclick = () => { ui.view = 'add'; ctx.render(); };
    if (tWp) tWp.onclick = () => { ui.view = 'wp'; ctx.render(); };

    const chkBtn = document.getElementById('plg-check-updates');
    if (chkBtn) {
      chkBtn.onclick = async () => {
        try {
          const res = await ctx.api('/api/admin/plugins/check-updates', { method: 'POST', body: {} });
          await ctx.loadTabData('plugins');
          ctx.toast(res.updates_available ? `${res.updates_available} plugin update(s) available!` : 'All installed plugins are up to date.');
        } catch (err) { ctx.toast(err.message, true); }
      };
    }

    const upCust = document.getElementById('plg-upload-custom');
    if (upCust) {
      upCust.onclick = () => {
        ctx.openModal('Install Custom Plugin Manifest (.json)', `
          <form id="plg-custom-form" class="form-grid">
            <div class="field full"><label>Upload Plugin JSON File (or paste manifest below)</label><input id="plg-json-file" type="file" accept=".json,application/json"></div>
            <div class="field"><label>Plugin Name *</label><input name="name" type="text" placeholder="e.g. Custom Gold Calculator Banner" required></div>
            <div class="field"><label>Slug *</label><input name="slug" type="text" placeholder="e.g. custom-gold-banner" required></div>
            <div class="field"><label>Version</label><input name="version" type="text" value="1.0.0"></div>
            <div class="field"><label>Category</label><input name="category" type="text" value="custom"></div>
            <div class="field full"><label>Description</label><textarea name="description" rows="2" placeholder="Describe what this plugin does..."></textarea></div>
            <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
              <button type="button" class="btn btn-outline" id="plg-c-cancel">Cancel</button>
              <button type="submit" class="btn btn-plum">Install Plugin</button>
            </div>
          </form>
        `, body => {
          body.querySelector('#plg-c-cancel').onclick = ctx.closeModal;
          const fileIn = body.querySelector('#plg-json-file');
          const form = body.querySelector('#plg-custom-form');
          fileIn.onchange = async () => {
            const f = fileIn.files?.[0];
            if (!f) return;
            try {
              const parsed = JSON.parse(await f.text());
              if (parsed.name) form.name.value = parsed.name;
              if (parsed.slug) form.slug.value = parsed.slug;
              if (parsed.version) form.version.value = parsed.version;
              if (parsed.category) form.category.value = parsed.category;
              if (parsed.description) form.description.value = parsed.description;
            } catch { ctx.toast('Invalid JSON file selected', true); }
          };
          form.onsubmit = async e => {
            e.preventDefault();
            try {
              await ctx.api('/api/admin/plugins/install-custom', {
                method: 'POST',
                body: {
                  manifest: {
                    name: form.name.value.trim(),
                    slug: form.slug.value.trim(),
                    version: form.version.value.trim() || '1.0.0',
                    category: form.category.value.trim() || 'custom',
                    description: form.description.value.trim()
                  }
                }
              });
              ctx.closeModal();
              ctx.toast('Custom plugin installed successfully');
              ui.view = 'installed';
              await ctx.loadTabData('plugins');
            } catch (err) { ctx.toast(err.message, true); }
          };
        });
      };
    }

    if (ui.view === 'installed') {
      root.querySelectorAll('.plg-filter-btn').forEach(b => {
        b.onclick = () => { ui.installedFilter = b.dataset.f; ctx.render(); };
      });
      const sin = document.getElementById('plg-search-in');
      if (sin) sin.oninput = () => { ui.searchInstalled = sin.value; ctx.render(); };

      root.querySelectorAll('.plg-toggle-btn').forEach(b => {
        b.onclick = async () => {
          b.disabled = true;
          const act = b.dataset.action;
          try {
            const res = await ctx.api(`/api/admin/plugins/${b.dataset.id}/${act}`, { method: 'POST', body: {} });
            ctx.toast(`Plugin "${res.plugin.name}" ${act === 'activate' ? 'activated' : 'deactivated'}`);
            await ctx.loadTabData('plugins');
          } catch (err) {
            ctx.toast(err.message, true);
            b.disabled = false;
          }
        };
      });

      root.querySelectorAll('.plg-update-btn').forEach(b => {
        b.onclick = async () => {
          b.disabled = true;
          b.textContent = 'Updating...';
          try {
            const res = await ctx.api(`/api/admin/plugins/${b.dataset.id}/update`, { method: 'POST', body: {} });
            ctx.toast(`Updated "${res.plugin.name}" cleanly to v${res.plugin.version}`);
            await ctx.loadTabData('plugins');
          } catch (err) {
            ctx.toast(err.message, true);
            b.disabled = false;
          }
        };
      });

      root.querySelectorAll('.plg-cfg-btn').forEach(b => {
        b.onclick = () => {
          const p = (data.plugins || []).find(x => x.id === Number(b.dataset.id));
          if (!p) return;
          ctx.openModal(`Configure Plugin: ${p.name}`, `
            <form id="plg-cfg-form" class="form-grid">
              ${renderSettingsFormHtml(p)}
              <div class="full" style="display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
                <button type="button" class="btn btn-outline" id="plg-cfg-cancel">Cancel</button>
                <button type="submit" class="btn btn-plum">Save Plugin Settings</button>
              </div>
            </form>
          `, body => {
            body.querySelector('#plg-cfg-cancel').onclick = ctx.closeModal;
            body.querySelector('#plg-cfg-form').onsubmit = async e => {
              e.preventDefault();
              const patch = {};
              e.target.querySelectorAll('input[name], select[name], textarea[name]').forEach(el => {
                if (el.type === 'checkbox') patch[el.name] = el.checked;
                else if (el.type === 'number') patch[el.name] = Number(el.value);
                else patch[el.name] = el.value.trim();
              });
              try {
                await ctx.api(`/api/admin/plugins/${p.id}/config`, { method: 'PUT', body: { config: patch } });
                ctx.closeModal();
                ctx.toast('Plugin settings saved');
                await ctx.loadTabData('plugins');
              } catch (err) { ctx.toast(err.message, true); }
            };
          });
        };
      });

      root.querySelectorAll('.plg-del-btn').forEach(b => {
        b.onclick = async () => {
          const p = (data.plugins || []).find(x => x.id === Number(b.dataset.id));
          if (!p) return;
          if (!confirm(`Remove plugin "${p.name}"? This only removes this plugin extension and will never affect products or store data.`)) return;
          try {
            await ctx.api(`/api/admin/plugins/${p.id}`, { method: 'DELETE' });
            ctx.toast(`Removed plugin "${p.name}"`);
            await ctx.loadTabData('plugins');
          } catch (err) { ctx.toast(err.message, true); }
        };
      });
    }

    if (ui.view === 'add') {
      const cs = document.getElementById('plg-cat-search');
      if (cs) cs.oninput = () => { ui.catalogSearch = cs.value; ctx.render(); };
      const cf = document.getElementById('plg-cat-filter');
      if (cf) cf.onchange = () => { ui.catalogCat = cf.value; ctx.render(); };
      root.querySelectorAll('.plg-go-installed').forEach(b => {
        b.onclick = () => { ui.view = 'installed'; ctx.render(); };
      });
      root.querySelectorAll('.plg-install-btn').forEach(b => {
        b.onclick = async () => {
          const slug = b.dataset.slug;
          const activate = b.dataset.act === '1';
          ui.busySlug = slug;
          ctx.render();
          try {
            const res = await ctx.api('/api/admin/plugins/install', { method: 'POST', body: { slug, activate } });
            ui.busySlug = '';
            ctx.toast(`Installed "${res.plugin.name}"${activate ? ' and activated it' : ''}`);
            await ctx.loadTabData('plugins');
          } catch (err) {
            ui.busySlug = '';
            ctx.toast(err.message, true);
            ctx.render();
          }
        };
      });
    }

    if (ui.view === 'wp') {
      const wf = document.getElementById('wp-dir-form');
      if (wf) {
        wf.onsubmit = async e => {
          e.preventDefault();
          ui.wpQuery = document.getElementById('wp-dir-q').value.trim();
          ui.wpError = '';
          ui.wpResults = null;
          ctx.render();
          try {
            const res = await ctx.api('/api/admin/plugins/wp-directory?search=' + encodeURIComponent(ui.wpQuery));
            ui.wpResults = res.plugins || [];
          } catch (err) {
            ui.wpError = err.message;
          }
          ctx.render();
        };
      }
    }
  }

  window.SDJ_PLUGINS_UI = { render, bind };
})();
