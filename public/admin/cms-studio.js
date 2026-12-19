(() => {
  const uiState = {
    subtab: 'images',
    pageGroup: 'Home Page',
    imgSearch: '',
    expandedImgKey: '',
    typoTarget: 'h1',
    secKey: 'home_hero',
    customSecPageFilter: 'all',
    editingCustomSecId: '',
    cssScope: 'global',
    cssPage: 'home',
    cssSection: 'home_hero',
    previewPage: '#/',
    previewDevice: 'desktop',
    previewNonce: Date.now()
  };

  function getCms(state) {
    return state.cms || null;
  }

  function clone(x) {
    return JSON.parse(JSON.stringify(x));
  }

  function ensurePath(obj, pathArr, fallbackObj) {
    let cur = obj;
    for (let i = 0; i < pathArr.length; i++) {
      const k = pathArr[i];
      if (!cur[k] || typeof cur[k] !== 'object') cur[k] = i === pathArr.length - 1 ? (fallbackObj || {}) : {};
      cur = cur[k];
    }
    return cur;
  }

  async function saveDraft(ctx, nextDraft, msg = 'Draft saved (not live until Published)') {
    const res = await ctx.api('/api/admin/cms/draft', { method: 'PUT', body: nextDraft });
    if (ctx.state.cms) {
      ctx.state.cms.draft = res.draft;
      ctx.state.cms.has_unpublished_changes = res.has_unpublished_changes;
      ctx.state.cms.pending_changes = res.pending_changes || [];
      if (res.detected_images) ctx.state.cms.detected_images = res.detected_images;
    }
    uiState.previewNonce = Date.now();
    ctx.toast(msg);
    ctx.render();
  }

  function renderTopBar(cms) {
    const pendingCount = (cms.pending_changes || []).length;
    return `
      <div class="cms-topbar">
        <div>
          <div style="font-family:Jost,sans-serif;font-size:18px;font-weight:600;color:var(--gold2)">
            Website Image, Content &amp; Design Manager
          </div>
          <div style="font-size:12.5px;opacity:.92;margin-top:2px">
            Live Version: <b>v${cms.published_version || 1}</b>
            ${cms.published_at ? ` · Updated ${escHtml(cms.published_at)}` : ''}
            · Status:
            ${cms.has_unpublished_changes
              ? `<span class="badge" style="background:#f5c56b;color:#3b0021;margin-left:4px">${pendingCount} Unpublished Draft Change(s)</span>`
              : `<span class="badge" style="background:#d2f4de;color:#145a32;margin-left:4px">Live &amp; Draft Synced</span>`}
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <button class="btn btn-sm btn-outline" id="cms-open-preview" style="color:#fff;border-color:rgba(255,255,255,.35)">Live Visual Preview</button>
          ${cms.has_unpublished_changes ? `<button class="btn btn-sm btn-outline" id="cms-cancel-draft" style="color:#ffd2d2;border-color:rgba(255,180,180,.5)">Cancel Draft</button>` : ''}
          <button class="btn btn-sm btn-outline" id="cms-reset-all" style="color:#fce8c8;border-color:rgba(200,150,62,.5)">Reset All to Original</button>
          <button class="btn btn-sm" id="cms-publish-btn">Publish Changes</button>
        </div>
      </div>
    `;
  }

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function renderSubTabs() {
    const tabs = [
      ['images', 'Images (9 Pages)'],
      ['videos', 'Video URL Manager'],
      ['typography', 'Typography & Fonts'],
      ['colors', 'Global Colors'],
      ['sections', 'Page & Section Designer'],
      ['content', 'Content Manager (Rich Text)'],
      ['buttons', 'Button Design & Links'],
      ['headerCards', 'Header, Product & Cards'],
      ['css', 'Advanced Custom CSS'],
      ['preview', 'Live Visual Preview & Versions']
    ];
    return `
      <div class="cms-subtabs">
        ${tabs.map(([k, lbl]) => `<button type="button" class="cms-subtab ${uiState.subtab === k ? 'active' : ''}" data-cmstab="${k}">${lbl}</button>`).join('')}
      </div>
    `;
  }

  function renderImagesTab(ctx, cms) {
    const groups = cms.page_groups || [];
    if (!groups.includes(uiState.pageGroup)) uiState.pageGroup = groups[0] || 'Home Page';
    const slots = (cms.detected_images || []).filter(s => s.page_group === uiState.pageGroup);
    const filtered = uiState.imgSearch
      ? slots.filter(s => (s.section_name + ' ' + s.purpose + ' ' + s.current_url + ' ' + s.slot_key).toLowerCase().includes(uiState.imgSearch.toLowerCase()))
      : slots;

    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Detected Website Images by Page (${slots.length})</h2>
          <div style="font-size:12.5px;color:var(--mut)">All existing images discovered directly from live codebase &amp; database</div>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <select id="cms-pg-select" style="min-width:240px">
              ${groups.map(g => {
                const cnt = (cms.detected_images || []).filter(x => x.page_group === g).length;
                return `<option value="${escHtml(g)}" ${uiState.pageGroup === g ? 'selected' : ''}>${escHtml(g)} (${cnt})</option>`;
              }).join('')}
            </select>
            <input id="cms-img-q" class="grow" type="text" placeholder="Search image purpose, section, or URL..." value="${escHtml(uiState.imgSearch)}">
          </div>

          ${filtered.length ? filtered.map(s => {
            const st = s.styles || {};
            const meta = s.meta || {};
            const dims = meta.width && meta.height ? `${meta.width} × ${meta.height} px` : 'External / Vector';
            const kb = meta.size_bytes ? `${Math.round(meta.size_bytes / 1024)} KB` : '—';
            const isOpen = uiState.expandedImgKey === s.slot_key;
            return `
              <div class="cms-slot-card" data-slot="${escHtml(s.slot_key)}">
                <div>
                  <div class="cms-slot-thumb">
                    ${s.removed
                      ? `<span style="font-size:12px;color:var(--mut);padding:12px;text-align:center">Optional Image Hidden</span>`
                      : `<img src="${escHtml(ctx.imgSrc(s.current_url || s.original_url))}" alt="${escHtml(s.alt_text)}">`}
                  </div>
                  <div style="font-size:11px;color:var(--mut);margin-top:6px;line-height:1.45">
                    <div><b>File:</b> ${escHtml(meta.file_name || '—')} (${escHtml(meta.format || 'IMG')})</div>
                    <div><b>Dimensions:</b> ${escHtml(dims)}</div>
                    <div><b>Size:</b> ${escHtml(kb)} · <b>Ratio:</b> ${escHtml(s.recommended_ratio)}</div>
                  </div>
                </div>
                <div>
                  <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:8px">
                    <div>
                      <span class="badge b-plum">${escHtml(s.section_name)}</span>
                      <b style="margin-left:6px;font-size:15px;color:var(--plum)">${escHtml(s.purpose)}</b>
                    </div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">
                      <button type="button" class="btn btn-sm btn-outline cms-img-style-toggle" data-slot="${escHtml(s.slot_key)}">${isOpen ? 'Hide Style Controls' : 'Image Appearance &amp; Responsive'}</button>
                      <button type="button" class="btn btn-sm btn-outline cms-img-restore" data-slot="${escHtml(s.slot_key)}">Restore Original</button>
                      ${s.optional ? `<button type="button" class="btn btn-sm ${s.removed ? 'btn-plum' : 'btn-danger'} cms-img-remove" data-slot="${escHtml(s.slot_key)}">${s.removed ? 'Show Image' : 'Hide Optional'}</button>` : ''}
                    </div>
                  </div>

                  <div class="form-grid">
                    <div class="field">
                      <label>Desktop Image URL</label>
                      <div style="display:flex;gap:6px">
                        <input type="text" class="cms-img-desk" data-slot="${escHtml(s.slot_key)}" value="${escHtml(s.current_url)}" placeholder="images/... or /uploads/...">
                        <button type="button" class="btn btn-sm btn-outline cms-pick-media" data-target="desktop" data-slot="${escHtml(s.slot_key)}">Library</button>
                        <label class="btn btn-sm btn-plum" style="cursor:pointer;margin:0">Upload<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" class="cms-up-img" data-target="desktop" data-slot="${escHtml(s.slot_key)}"></label>
                      </div>
                    </div>
                    <div class="field">
                      <label>Alt Text (SEO &amp; Accessibility)</label>
                      <input type="text" class="cms-img-alt" data-slot="${escHtml(s.slot_key)}" value="${escHtml(s.alt_text)}">
                    </div>
                    ${s.supports_responsive ? `
                      <div class="field">
                        <label>Tablet Image URL (optional fallback to Desktop)</label>
                        <div style="display:flex;gap:6px">
                          <input type="text" class="cms-img-tab" data-slot="${escHtml(s.slot_key)}" value="${escHtml(s.tablet_url)}" placeholder="Leave blank to use Desktop">
                          <button type="button" class="btn btn-sm btn-outline cms-pick-media" data-target="tablet" data-slot="${escHtml(s.slot_key)}">Library</button>
                          <label class="btn btn-sm btn-outline" style="cursor:pointer;margin:0">Upload<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" class="cms-up-img" data-target="tablet" data-slot="${escHtml(s.slot_key)}"></label>
                        </div>
                      </div>
                      <div class="field">
                        <label>Mobile Image URL (optional fallback to Desktop)</label>
                        <div style="display:flex;gap:6px">
                          <input type="text" class="cms-img-mob" data-slot="${escHtml(s.slot_key)}" value="${escHtml(s.mobile_url)}" placeholder="Leave blank to use Desktop">
                          <button type="button" class="btn btn-sm btn-outline cms-pick-media" data-target="mobile" data-slot="${escHtml(s.slot_key)}">Library</button>
                          <label class="btn btn-sm btn-outline" style="cursor:pointer;margin:0">Upload<input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" class="cms-up-img" data-target="mobile" data-slot="${escHtml(s.slot_key)}"></label>
                        </div>
                      </div>
                    ` : ''}
                  </div>

                  ${isOpen ? `
                    <div style="margin-top:12px;padding:12px;background:#fbf4ea;border-radius:8px;border:1px solid #ecd9c2">
                      <b style="font-size:13px;color:var(--plum);display:block;margin-bottom:8px">Image Display &amp; Visual Appearance Controls (Draft until Publish)</b>
                      <div class="form-grid">
                        <div class="field"><label>Width (e.g. 100%, 420px)</label><input class="cms-ist" data-k="width" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.width)}"></div>
                        <div class="field"><label>Height (e.g. auto, 480px)</label><input class="cms-ist" data-k="height" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.height)}"></div>
                        <div class="field"><label>Min / Max Width</label><div style="display:flex;gap:6px"><input placeholder="Min" class="cms-ist" data-k="min_width" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.min_width)}"><input placeholder="Max" class="cms-ist" data-k="max_width" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.max_width)}"></div></div>
                        <div class="field"><label>Aspect Ratio (e.g. 4/5, 16/9)</label><input class="cms-ist" data-k="aspect_ratio" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.aspect_ratio)}"></div>
                        <div class="field"><label>Object Fit</label><select class="cms-ist" data-k="fit" data-slot="${escHtml(s.slot_key)}"><option value="">Original</option>${['cover', 'contain', 'fill'].map(o => `<option ${st.fit === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
                        <div class="field"><label>Image Position</label><select class="cms-ist" data-k="position" data-slot="${escHtml(s.slot_key)}"><option value="">Original</option>${['center center', 'top center', 'bottom center', 'left center', 'right center'].map(o => `<option ${st.position === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
                        <div class="field"><label>Border Radius</label><input class="cms-ist" data-k="radius" data-slot="${escHtml(s.slot_key)}" placeholder="e.g. 12px" value="${escHtml(st.radius)}"></div>
                        <div class="field"><label>Corner Radii (TL / TR / BR / BL)</label><div style="display:flex;gap:4px"><input placeholder="TL" class="cms-ist" data-k="corner_tl" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.corner_tl)}"><input placeholder="TR" class="cms-ist" data-k="corner_tr" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.corner_tr)}"><input placeholder="BR" class="cms-ist" data-k="corner_br" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.corner_br)}"><input placeholder="BL" class="cms-ist" data-k="corner_bl" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.corner_bl)}"></div></div>
                        <div class="field"><label>Border (Width / Style / Color)</label><div style="display:flex;gap:4px"><input placeholder="2px" class="cms-ist" data-k="border_width" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.border_width)}"><select class="cms-ist" data-k="border_style" data-slot="${escHtml(s.slot_key)}"><option value="">None</option><option ${st.border_style === 'solid' ? 'selected' : ''}>solid</option><option ${st.border_style === 'dashed' ? 'selected' : ''}>dashed</option></select><input type="color" class="cms-ist" data-k="border_color" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.border_color || '#c8963e')}"></div></div>
                        <div class="field"><label>Opacity / Brightness / Contrast</label><div style="display:flex;gap:4px"><input placeholder="Opacity 0-1" class="cms-ist" data-k="opacity" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.opacity)}"><input placeholder="Bright 100%" class="cms-ist" data-k="brightness" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.brightness)}"><input placeholder="Contrast 100%" class="cms-ist" data-k="contrast" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.contrast)}"></div></div>
                        <div class="field"><label>Hover Effect &amp; Transition</label><div style="display:flex;gap:4px"><select class="cms-ist" data-k="hover_effect" data-slot="${escHtml(s.slot_key)}"><option value="">Default</option><option value="zoom" ${st.hover_effect === 'zoom' ? 'selected' : ''}>Zoom</option><option value="brighten" ${st.hover_effect === 'brighten' ? 'selected' : ''}>Brighten</option><option value="none" ${st.hover_effect === 'none' ? 'selected' : ''}>None</option></select><input placeholder="0.4s ease" class="cms-ist" data-k="transition" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.transition)}"></div></div>
                        <div class="field"><label>Overlay Color &amp; Opacity</label><div style="display:flex;gap:4px"><input type="color" class="cms-ist" data-k="overlay_color" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.overlay_color || '#3b0021')}"><input placeholder="Opacity e.g. 0.25" class="cms-ist" data-k="overlay_opacity" data-slot="${escHtml(s.slot_key)}" value="${escHtml(st.overlay_opacity)}"></div></div>
                      </div>
                    </div>
                  ` : ''}

                  <div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <small style="color:var(--mut)">Source: <code>${escHtml(s.source_type)}</code> · Original: <code>${escHtml(s.original_url)}</code></small>
                    <button type="button" class="btn btn-sm btn-plum cms-save-img-slot" data-slot="${escHtml(s.slot_key)}">Save Image Slot to Draft</button>
                  </div>
                </div>
              </div>
            `;
          }).join('') : `<p style="padding:20px;color:var(--mut)">No image slots matched your filter in ${escHtml(uiState.pageGroup)}.</p>`}
        </div>
      </div>
    `;
  }

  function renderTypographyTab(cms) {
    const d = cms.draft || {};
    const ty = d.typography || {};
    const targets = ty.targets || {};
    const targetNames = [
      ['h1', 'H1 Page Headings'], ['h2', 'H2 Section Headings'], ['h3', 'H3 Card Headings'],
      ['h4', 'H4 Group Headings'], ['h5', 'H5 Sub-headings'], ['h6', 'H6 Micro Headings'],
      ['subheadings', 'Eyebrow Subheadings'], ['paragraphs', 'Paragraphs / Body'],
      ['small', 'Small Text'], ['caption', 'Captions'], ['buttons', 'Buttons'],
      ['navigation', 'Navigation Menu'], ['product_titles', 'Product Titles'],
      ['product_prices', 'Product Prices'], ['product_descriptions', 'Product Descriptions'],
      ['labels', 'Form & Spec Labels'], ['footer_text', 'Footer Text']
    ];
    if (!targets[uiState.typoTarget]) uiState.typoTarget = 'h1';
    const cur = targets[uiState.typoTarget] || {};
    const allFontOptions = [
      ...(cms.available_fonts || []).map(f => ({ value: f.name, label: f.label || f.name })),
      ...(cms.custom_fonts || []).map(cf => ({ value: cf.font_family, label: `${cf.font_name} (Uploaded Custom Font)` }))
    ];

    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h2>Typography Manager</h2>
          <button type="button" class="btn btn-sm btn-outline" id="cms-reset-typo">Restore Original Typography</button>
        </div>
        <div class="panel-body">
          <div class="form-grid" style="margin-bottom:16px">
            <div class="field">
              <label>Global Heading Font Family (Default: Jost)</label>
              <select id="cms-gh-font">
                ${allFontOptions.map(f => `<option value="${escHtml(f.value)}" ${ty.global_heading_font === f.value ? 'selected' : ''}>${escHtml(f.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Global Body Font Family (Default: Outfit)</label>
              <select id="cms-gb-font">
                ${allFontOptions.map(f => `<option value="${escHtml(f.value)}" ${ty.global_body_font === f.value ? 'selected' : ''}>${escHtml(f.label)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div style="border-top:1px solid var(--border);padding-top:14px">
            <div class="toolbar">
              <label style="font-weight:600;color:var(--plum)">Target Element:</label>
              <select id="cms-typo-target" style="min-width:250px">
                ${targetNames.map(([k, l]) => `<option value="${k}" ${uiState.typoTarget === k ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>
            <form id="cms-typo-form" class="form-grid">
              <div class="field"><label>Font Family (blank = Global)</label>
                <select name="font_family">
                  <option value="">Use Global / Existing</option>
                  ${allFontOptions.map(f => `<option value="${escHtml(f.value)}" ${cur.font_family === f.value ? 'selected' : ''}>${escHtml(f.label)}</option>`).join('')}
                </select>
              </div>
              <div class="field"><label>Desktop Size &amp; Unit</label>
                <div style="display:flex;gap:6px">
                  <input name="size" type="text" placeholder="e.g. 36" value="${escHtml(cur.size)}">
                  <select name="unit" style="width:90px">${['px', 'rem', 'em'].map(u => `<option ${cur.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select>
                </div>
              </div>
              <div class="field"><label>Tablet / Mobile Size</label>
                <div style="display:flex;gap:6px">
                  <input name="tablet_size" type="text" placeholder="Tablet" value="${escHtml(cur.tablet_size)}">
                  <input name="mobile_size" type="text" placeholder="Mobile" value="${escHtml(cur.mobile_size)}">
                </div>
              </div>
              <div class="field"><label>Font Weight</label>
                <select name="weight"><option value="">Original</option>${['100', '200', '300', '400', '500', '600', '700', '800', '900'].map(w => `<option ${cur.weight === w ? 'selected' : ''}>${w}</option>`).join('')}</select>
              </div>
              <div class="field"><label>Font Style &amp; Transform</label>
                <div style="display:flex;gap:6px">
                  <select name="style"><option value="">Style: Default</option><option ${cur.style === 'normal' ? 'selected' : ''}>normal</option><option ${cur.style === 'italic' ? 'selected' : ''}>italic</option></select>
                  <select name="transform"><option value="">Transform: Default</option><option ${cur.transform === 'uppercase' ? 'selected' : ''}>uppercase</option><option ${cur.transform === 'capitalize' ? 'selected' : ''}>capitalize</option><option ${cur.transform === 'lowercase' ? 'selected' : ''}>lowercase</option><option ${cur.transform === 'none' ? 'selected' : ''}>none</option></select>
                </div>
              </div>
              <div class="field"><label>Decoration &amp; Alignment</label>
                <div style="display:flex;gap:6px">
                  <select name="decoration"><option value="">Decoration: None</option><option ${cur.decoration === 'underline' ? 'selected' : ''}>underline</option><option ${cur.decoration === 'line-through' ? 'selected' : ''}>line-through</option></select>
                  <select name="align"><option value="">Align: Default</option><option ${cur.align === 'left' ? 'selected' : ''}>left</option><option ${cur.align === 'center' ? 'selected' : ''}>center</option><option ${cur.align === 'right' ? 'selected' : ''}>right</option><option ${cur.align === 'justify' ? 'selected' : ''}>justify</option></select>
                </div>
              </div>
              <div class="field"><label>Letter Spacing / Word Spacing</label>
                <div style="display:flex;gap:6px"><input name="letter_spacing" placeholder="e.g. 0.04em" value="${escHtml(cur.letter_spacing)}"><input name="word_spacing" placeholder="e.g. 2px" value="${escHtml(cur.word_spacing)}"></div>
              </div>
              <div class="field"><label>Line Height &amp; Text Indent</label>
                <div style="display:flex;gap:6px"><input name="line_height" placeholder="e.g. 1.6" value="${escHtml(cur.line_height)}"><input name="indent" placeholder="e.g. 0px" value="${escHtml(cur.indent)}"></div>
              </div>
              <div class="field"><label>Text Color / Opacity / Max Width</label>
                <div style="display:flex;gap:6px"><input name="color" placeholder="#3b0021" value="${escHtml(cur.color)}"><input name="opacity" placeholder="Opacity 1" value="${escHtml(cur.opacity)}"><input name="max_width" placeholder="Max 65ch" value="${escHtml(cur.max_width)}"></div>
              </div>
              <div class="full" style="display:flex;justify-content:flex-end;gap:10px">
                <button type="submit" class="btn btn-plum">Save Typography Settings to Draft</button>
              </div>
            </form>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Custom Font Uploads (.woff, .woff2, .ttf, .otf)</h2></div>
        <div class="panel-body">
          <form id="cms-font-up" class="form-grid">
            <div class="field"><label>Font Label *</label><input name="font_name" type="text" placeholder="e.g. Luxury Display Serif" required></div>
            <div class="field"><label>CSS Font Family *</label><input name="font_family" type="text" placeholder="e.g. LuxuryDisplay" required></div>
            <div class="field"><label>Font File (WOFF2 / WOFF / TTF / OTF) *</label><input name="file" type="file" accept=".woff,.woff2,.ttf,.otf" required></div>
            <div class="field" style="justify-content:flex-end"><button type="submit" class="btn btn-plum">Upload Custom Font</button></div>
          </form>
          ${(cms.custom_fonts || []).length ? `
            <table class="tbl" style="margin-top:12px">
              <thead><tr><th>Name</th><th>CSS Family</th><th>Format</th><th>File URL</th><th></th></tr></thead>
              <tbody>
                ${cms.custom_fonts.map(f => `
                  <tr>
                    <td><b>${escHtml(f.font_name)}</b></td>
                    <td><code>${escHtml(f.font_family)}</code></td>
                    <td>${escHtml(f.format)}</td>
                    <td><code>${escHtml(f.file_url)}</code></td>
                    <td><button type="button" class="btn btn-sm btn-danger cms-del-font" data-id="${f.id}">Delete</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          ` : '<p style="font-size:13px;color:var(--mut);margin-top:10px">No custom fonts uploaded yet.</p>'}
        </div>
      </div>
    `;
  }

  function renderColorsTab(cms) {
    const c = (cms.draft && cms.draft.colors) || {};
    const fields = [
      ['primary', 'Primary Brand Color (--plum)'],
      ['secondary', 'Secondary Brand Color (--plum2)'],
      ['wine', 'Wine Accent (--wine)'],
      ['accent', 'Gold Accent (--gold)'],
      ['gold_light', 'Light Gold (--gold2)'],
      ['background', 'Page Background (--cream)'],
      ['section_bg', 'Section Highlight Bg (--peach)'],
      ['heading', 'Global Heading Color'],
      ['paragraph', 'Global Paragraph Color (--ink)'],
      ['link', 'Global Link Color'],
      ['btn_bg', 'Button Background'],
      ['btn_text', 'Button Text'],
      ['btn_hover_bg', 'Button Hover Background'],
      ['border', 'Border Color'],
      ['header_bg', 'Header Background'],
      ['nav_bg', 'Header Nav Bar Background'],
      ['nav_text', 'Header Nav Text Color'],
      ['footer_bg', 'Footer Background'],
      ['footer_text', 'Footer Text Color'],
      ['price_color', 'Product Price Color'],
      ['sale_price_color', 'MRP / Strikethrough Color'],
      ['badge_color', 'Product Badge Color']
    ];
    const palettes = (cms.draft?.presets?.palettes) || [];

    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Global Color Manager</h2>
          <div style="display:flex;gap:8px">
            <button type="button" class="btn btn-sm btn-outline" id="cms-save-palette">Save Palette Preset</button>
            <button type="button" class="btn btn-sm btn-outline" id="cms-reset-colors">Restore Original Colors</button>
          </div>
        </div>
        <div class="panel-body">
          ${palettes.length ? `
            <div style="margin-bottom:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <b style="font-size:12.5px;color:var(--plum)">Saved Palettes:</b>
              ${palettes.map((p, idx) => `<button type="button" class="btn btn-sm btn-outline cms-apply-palette" data-idx="${idx}">${escHtml(p.name)}</button>`).join('')}
            </div>
          ` : ''}
          <form id="cms-colors-form" class="form-grid">
            ${fields.map(([k, lbl]) => {
              const val = c[k] || '#3b0021';
              const hexPicker = /^#[0-9a-f]{6}$/i.test(val) ? val : '#3b0021';
              return `
                <div class="field">
                  <label>${escHtml(lbl)}</label>
                  <div class="cms-color-row">
                    <input type="color" class="cms-cp-pick" data-k="${k}" value="${escHtml(hexPicker)}">
                    <input type="text" name="${k}" class="cms-cp-text" data-k="${k}" value="${escHtml(val)}" placeholder="HEX, rgb(), or rgba()">
                  </div>
                </div>
              `;
            }).join('')}
            <div class="full" style="display:flex;justify-content:flex-end;margin-top:8px">
              <button type="submit" class="btn btn-plum">Save Color Palette to Draft</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function newCustomSectionObj(targetPage = 'home', layoutType = 'content_banner', order = 1) {
    return {
      id: 'csec_' + Date.now() + '_' + Math.floor(Math.random() * 900 + 100),
      target_page: targetPage || 'home',
      position: 'bottom',
      order,
      visible: true,
      layout_type: layoutType || 'content_banner',
      image_layout: layoutType === 'image_gallery' ? 'grid' : 'grid',
      content: {
        eyebrow: 'Shree Devi Jewellers',
        heading: 'New Signature Showcase',
        subheading: 'Crafted in BIS 916 Gold & 92.5 Silver',
        text: 'Share your collection story, limited festive offers, or bespoke design highlights here.',
        images: [{ url: 'images/coll-gold.jpg', alt: 'Shree Devi Jewellery', caption: '' }],
        primary_btn_text: 'Explore Collection',
        primary_btn_url: '#/shop/',
        primary_btn_target: '_self',
        secondary_btn_text: '',
        secondary_btn_url: '',
        secondary_btn_target: '_self'
      },
      design: {
        bg_color: '#fbf4ea',
        bg_gradient: '',
        bg_image: '',
        bg_size: 'cover',
        bg_position: 'center center',
        font_family: '',
        heading_font_size: '',
        text_font_size: '',
        heading_color: '#3b0021',
        text_color: '#2a1420',
        text_align: 'center',
        width: '',
        max_width: '1240px',
        min_height: '',
        height: '',
        pt: '48px',
        pb: '48px',
        pl: '',
        pr: '',
        gap: '20px',
        image_width: '',
        image_height: '',
        image_aspect: '4/3',
        image_fit: 'cover',
        image_radius: '4px',
        image_align: 'center',
        columns_desktop: '3',
        columns_tablet: '2',
        columns_mobile: '1',
        btn_bg: '#c8963e',
        btn_text: '#3b0021',
        btn_hover_bg: '#3b0021',
        btn_radius: '0px',
        btn_border_color: '#c8963e',
        reverse_split: false,
        tablet: { pt: '', pb: '', min_height: '', text_align: '' },
        mobile: { pt: '', pb: '', min_height: '', text_align: '' }
      }
    };
  }

  function renderSectionsTab(ctx, cms) {
    const d = cms.draft || {};
    const catalog = cms.sections_catalog || [];
    if (!catalog.some(x => x.key === uiState.secKey)) uiState.secKey = catalog[0]?.key || 'home_hero';
    const curSec = (d.sections && d.sections[uiState.secKey]) || { visible: true, appearance: {}, layout: {}, animation: {} };
    const ap = curSec.appearance || {};
    const ly = curSec.layout || {};
    const an = curSec.animation || {};
    const glAn = d.animations || {};
    const tabOv = ly.tablet || {};
    const mobOv = ly.mobile || {};
    const allFontOptions = [
      ...(cms.available_fonts || []).map(f => ({ value: f.name, label: f.label || f.name })),
      ...(cms.custom_fonts || []).map(cf => ({ value: cf.font_family, label: `${cf.font_name} (Custom Font)` }))
    ];
    const imgLayouts = cms.image_display_layouts || [
      { id: 'default', label: 'Original Layout' },
      { id: 'grid', label: 'Grid Layout' },
      { id: 'horizontal_scroll', label: 'Horizontal Scrolling' },
      { id: 'vertical_scroll', label: 'Vertical Scrolling' },
      { id: 'carousel', label: 'Image Carousel / Slider' },
      { id: 'masonry', label: 'Masonry Layout' },
      { id: 'full_width', label: 'Full-width Image Display' }
    ];
    const styleVariants = cms.section_style_variants || [
      { id: 'default', label: 'Original Design' },
      { id: 'centered', label: 'Centered Editorial' },
      { id: 'left_aligned', label: 'Left-Aligned Clean' },
      { id: 'boxed', label: 'Framed Card Container' },
      { id: 'full_bleed', label: 'Full-Width Band' },
      { id: 'compact', label: 'Compact Spacing' },
      { id: 'reverse_split', label: 'Reversed Split Order' }
    ];
    const csTemplates = cms.custom_section_templates || [
      { id: 'hero_banner', label: 'Hero / Editorial Banner' },
      { id: 'split_media', label: 'Text + Image Split Section' },
      { id: 'image_gallery', label: 'Image Gallery / Showcase' },
      { id: 'feature_cards', label: 'Feature / Jewellery Cards Grid' },
      { id: 'cta_band', label: 'Promotional CTA Banner' },
      { id: 'rich_content', label: 'Rich Text & Story Block' }
    ];
    const pageOpts = [
      ['home', 'Home Page (#/)'],
      ['about', 'About Us (#/about)'],
      ['shop', 'Shop / Categories (#/shop/)'],
      ['collections', 'Collections (#/collections)'],
      ['contact', 'Contact Us (#/contact)'],
      ['product', 'Product Detail (#/p/...)'],
      ['all', 'Every Website Page']
    ];
    const customSecs = Array.isArray(d.custom_sections) ? d.custom_sections : [];
    const filteredCs = customSecs
      .filter(s => uiState.customSecPageFilter === 'all' || s.target_page === uiState.customSecPageFilter)
      .slice()
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const edCs = customSecs.find(s => s.id === uiState.editingCustomSecId) || null;
    const positionOpts = [
      ['top', 'Top of Selected Page'],
      ['bottom', 'Bottom of Selected Page'],
      ...catalog.map(s => [`after:${s.key}`, `After: ${s.page} — ${s.label}`])
    ];

    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h2>Add &amp; Manage New Website Sections (${customSecs.length})</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <select id="cms-cs-filter" style="width:auto">
              <option value="all" ${uiState.customSecPageFilter === 'all' ? 'selected' : ''}>All Pages (${customSecs.length})</option>
              ${pageOpts.map(([pk, pl]) => `<option value="${pk}" ${uiState.customSecPageFilter === pk ? 'selected' : ''}>${escHtml(pl)}</option>`).join('')}
            </select>
            <select id="cms-cs-new-tpl" style="width:auto">
              ${csTemplates.map(t => `<option value="${escHtml(t.id)}">${escHtml(t.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-plum" id="cms-cs-add">+ Add New Section</button>
          </div>
        </div>
        <div class="panel-body">
          <p style="font-size:13px;color:var(--mut);margin-bottom:12px">
            Create reusable custom sections on any website page, choose layout &amp; 6 image display modes, reorder, duplicate, preview on Desktop/Tablet/Mobile, and Publish when ready.
          </p>

          ${filteredCs.length ? `
            <div class="tbl-wrap" style="margin-bottom:${edCs ? '16px' : '0'}">
              <table class="tbl">
                <thead>
                  <tr><th>Order</th><th>Section Title</th><th>Page &amp; Position</th><th>Layout &amp; Image Mode</th><th>Status</th><th>Actions</th></tr>
                </thead>
                <tbody>
                  ${filteredCs.map((s, idx) => `
                    <tr>
                      <td>
                        <div style="display:flex;align-items:center;gap:4px">
                          <b>#${idx + 1}</b>
                          <button type="button" class="btn btn-sm btn-outline cms-cs-mv" data-id="${escHtml(s.id)}" data-d="-1" ${idx === 0 ? 'disabled' : ''}>&uarr;</button>
                          <button type="button" class="btn btn-sm btn-outline cms-cs-mv" data-id="${escHtml(s.id)}" data-d="1" ${idx === filteredCs.length - 1 ? 'disabled' : ''}>&darr;</button>
                        </div>
                      </td>
                      <td>
                        <b>${escHtml((s.content?.heading || '').replace(/<[^>]+>/g, '') || 'Untitled Section')}</b>
                        <div style="font-size:11.5px;color:var(--mut)">${(s.content?.images || []).length} image(s)</div>
                      </td>
                      <td>
                        <span class="badge b-plum">${escHtml(s.target_page)}</span>
                        <div style="font-size:11.5px;color:var(--mut);margin-top:2px">${escHtml(s.position || 'bottom')}</div>
                      </td>
                      <td>
                        <code>${escHtml(s.layout_type)}</code>
                        <div style="font-size:11.5px;color:var(--mut);margin-top:2px">Images: ${escHtml(s.image_layout || 'grid')}</div>
                      </td>
                      <td>
                        <button type="button" class="btn btn-sm ${s.visible !== false ? 'btn-outline' : 'btn-plum'} cms-cs-vis" data-id="${escHtml(s.id)}">${s.visible !== false ? 'Visible' : 'Hidden'}</button>
                      </td>
                      <td>
                        <div style="display:flex;gap:5px;flex-wrap:wrap">
                          <button type="button" class="btn btn-sm btn-plum cms-cs-edit" data-id="${escHtml(s.id)}">${edCs && edCs.id === s.id ? 'Editing' : 'Edit'}</button>
                          <button type="button" class="btn btn-sm btn-outline cms-cs-dup" data-id="${escHtml(s.id)}">Duplicate</button>
                          <button type="button" class="btn btn-sm btn-danger cms-cs-del" data-id="${escHtml(s.id)}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="note-box" style="margin-bottom:${edCs ? '14px' : '0'}">No custom sections added yet. Choose a template above and click <b>+ Add New Section</b> to create one without touching code.</div>`}

          ${edCs ? (() => {
            const c = edCs.content || {};
            const ds = edCs.design || {};
            const dTab = ds.tablet || {};
            const dMob = ds.mobile || {};
            const imgs = Array.isArray(c.images) ? c.images : [];
            return `
              <form id="cms-cs-form" style="border:2px solid var(--gold);border-radius:10px;padding:16px;background:#fffaf3">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">
                  <h3 style="margin:0;color:var(--plum)">Editing Custom Section: ${escHtml((c.heading || '').replace(/<[^>]+>/g, '') || edCs.id)}</h3>
                  <div style="display:flex;gap:8px">
                    <button type="button" class="btn btn-sm btn-outline" id="cms-cs-quick-prev" data-page="${escHtml(edCs.target_page)}">Preview in Viewport &rarr;</button>
                    <button type="button" class="btn btn-sm btn-outline" id="cms-cs-close">Close Editor</button>
                  </div>
                </div>

                <div class="form-grid">
                  <div class="field"><label>Target Website Page</label>
                    <select name="target_page">
                      ${pageOpts.map(([pk, pl]) => `<option value="${pk}" ${edCs.target_page === pk ? 'selected' : ''}>${escHtml(pl)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label>Placement on Page</label>
                    <select name="position">
                      ${positionOpts.map(([pv, pl]) => `<option value="${escHtml(pv)}" ${edCs.position === pv ? 'selected' : ''}>${escHtml(pl)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label>Section Layout Template</label>
                    <select name="layout_type">
                      ${csTemplates.map(t => `<option value="${escHtml(t.id)}" ${edCs.layout_type === t.id ? 'selected' : ''}>${escHtml(t.label)}</option>`).join('')}
                    </select>
                  </div>
                  <div class="field"><label>Image Display Style (6 Modes)</label>
                    <select name="image_layout">
                      ${imgLayouts.filter(l => l.id !== 'default').map(l => `<option value="${escHtml(l.id)}" ${edCs.image_layout === l.id ? 'selected' : ''}>${escHtml(l.label)}</option>`).join('')}
                    </select>
                  </div>

                  <div class="field"><label>Eyebrow / Tagline</label><input name="eyebrow" type="text" value="${escHtml(c.eyebrow || '')}"></div>
                  <div class="field"><label>Heading</label><input name="heading" type="text" value="${escHtml(c.heading || '')}"></div>
                  <div class="field full"><label>Subheading</label><input name="subheading" type="text" value="${escHtml(c.subheading || '')}"></div>
                  <div class="field full"><label>Body Text / Description</label><textarea name="text" rows="3">${escHtml(c.text || '')}</textarea></div>

                  <div class="field"><label>Primary Button Text &amp; Link Target</label>
                    <div style="display:flex;gap:6px">
                      <input name="primary_btn_text" placeholder="e.g. Explore Now" value="${escHtml(c.primary_btn_text || '')}">
                      <select name="primary_btn_target" style="width:120px">
                        <option value="_self" ${c.primary_btn_target !== '_blank' ? 'selected' : ''}>Same Tab</option>
                        <option value="_blank" ${c.primary_btn_target === '_blank' ? 'selected' : ''}>New Tab</option>
                      </select>
                    </div>
                  </div>
                  <div class="field"><label>Primary Button URL</label><input name="primary_btn_url" placeholder="#/shop/ or https://..." value="${escHtml(c.primary_btn_url || '')}"></div>

                  <div class="field"><label>Secondary Button Text &amp; Link Target</label>
                    <div style="display:flex;gap:6px">
                      <input name="secondary_btn_text" placeholder="Optional" value="${escHtml(c.secondary_btn_text || '')}">
                      <select name="secondary_btn_target" style="width:120px">
                        <option value="_self" ${c.secondary_btn_target !== '_blank' ? 'selected' : ''}>Same Tab</option>
                        <option value="_blank" ${c.secondary_btn_target === '_blank' ? 'selected' : ''}>New Tab</option>
                      </select>
                    </div>
                  </div>
                  <div class="field"><label>Secondary Button URL</label><input name="secondary_btn_url" placeholder="#/contact" value="${escHtml(c.secondary_btn_url || '')}"></div>

                  <div class="field full" style="background:#fff;border:1px solid #e6d5c0;padding:12px;border-radius:8px">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
                      <b style="color:var(--plum)">Section Images (${imgs.length})</b>
                      <div style="display:flex;gap:8px">
                        <button type="button" class="btn btn-sm btn-outline" id="cms-cs-pick-img">+ Pick from Media Library</button>
                        <label class="btn btn-sm btn-plum" style="cursor:pointer;margin:0">+ Upload Images<input type="file" hidden multiple accept="image/jpeg,image/png,image/webp,image/gif" id="cms-cs-up-img"></label>
                      </div>
                    </div>
                    ${imgs.map((im, ii) => `
                      <div style="display:grid;grid-template-columns:64px 1fr 1fr 1fr auto;gap:8px;align-items:center;padding:6px 0;border-top:1px solid #f2e8da">
                        <img src="${escHtml(ctx.imgSrc(im.url))}" style="width:60px;height:60px;object-fit:cover;border-radius:4px">
                        <input class="cs-img-url" data-ii="${ii}" value="${escHtml(im.url)}" placeholder="Image URL">
                        <input class="cs-img-cap" data-ii="${ii}" value="${escHtml(im.caption || '')}" placeholder="Caption / Title (optional)">
                        <input class="cs-img-alt" data-ii="${ii}" value="${escHtml(im.alt || '')}" placeholder="Alt text">
                        <button type="button" class="btn btn-sm btn-danger cs-img-del" data-ii="${ii}">&times;</button>
                      </div>
                    `).join('') || '<p style="font-size:12.5px;color:var(--mut)">No images added yet for this section.</p>'}
                  </div>

                  <div class="field full" style="margin-top:6px"><b style="color:var(--plum)">Section Design, Typography, Images &amp; Responsive Controls</b></div>
                  <div class="field"><label>Background Color / Gradient</label><div style="display:flex;gap:6px"><input name="bg_color" placeholder="#fbf4ea" value="${escHtml(ds.bg_color || '')}"><input name="bg_gradient" placeholder="linear-gradient(...)" value="${escHtml(ds.bg_gradient || '')}"></div></div>
                  <div class="field"><label>Background Image</label><div style="display:flex;gap:6px"><input name="bg_image" id="cms-cs-bgimg" value="${escHtml(ds.bg_image || '')}"><button type="button" class="btn btn-sm btn-outline" id="cms-cs-pick-bg">Library</button></div></div>
                  <div class="field"><label>Font Family / Text Alignment</label>
                    <div style="display:flex;gap:6px">
                      <select name="font_family"><option value="">Inherit Theme Font</option>${allFontOptions.map(f => `<option value="${escHtml(f.value)}" ${ds.font_family === f.value ? 'selected' : ''}>${escHtml(f.label)}</option>`).join('')}</select>
                      <select name="text_align" style="width:120px">${['left', 'center', 'right'].map(a => `<option ${ds.text_align === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
                    </div>
                  </div>
                  <div class="field"><label>Heading Size / Body Size / Colors</label>
                    <div style="display:flex;gap:4px">
                      <input name="heading_font_size" placeholder="H: 34px" value="${escHtml(ds.heading_font_size || '')}">
                      <input name="text_font_size" placeholder="P: 16px" value="${escHtml(ds.text_font_size || '')}">
                      <input name="heading_color" placeholder="H color" value="${escHtml(ds.heading_color || '')}">
                      <input name="text_color" placeholder="Text color" value="${escHtml(ds.text_color || '')}">
                    </div>
                  </div>
                  <div class="field"><label>Section Width / Max Width / Min Height / Height</label>
                    <div style="display:flex;gap:4px">
                      <input name="width" placeholder="100%" value="${escHtml(ds.width || '')}">
                      <input name="max_width" placeholder="1240px" value="${escHtml(ds.max_width || '')}">
                      <input name="min_height" placeholder="Min H" value="${escHtml(ds.min_height || '')}">
                      <input name="height" placeholder="Height" value="${escHtml(ds.height || '')}">
                    </div>
                  </div>
                  <div class="field"><label>Padding (T / B / L / R) &amp; Spacing Gap</label>
                    <div style="display:flex;gap:4px">
                      <input name="pt" placeholder="48px" value="${escHtml(ds.pt || '')}">
                      <input name="pb" placeholder="48px" value="${escHtml(ds.pb || '')}">
                      <input name="pl" placeholder="0" value="${escHtml(ds.pl || '')}">
                      <input name="pr" placeholder="0" value="${escHtml(ds.pr || '')}">
                      <input name="gap" placeholder="20px" value="${escHtml(ds.gap || '')}">
                    </div>
                  </div>
                  <div class="field"><label>Columns (Desktop / Tablet / Mobile)</label>
                    <div style="display:flex;gap:4px">
                      <input name="columns_desktop" placeholder="3" value="${escHtml(ds.columns_desktop || '')}">
                      <input name="columns_tablet" placeholder="2" value="${escHtml(ds.columns_tablet || '')}">
                      <input name="columns_mobile" placeholder="1" value="${escHtml(ds.columns_mobile || '')}">
                    </div>
                  </div>
                  <div class="field"><label>Image Size / Aspect / Fit / Radius / Align</label>
                    <div style="display:flex;gap:4px">
                      <input name="image_width" placeholder="W" value="${escHtml(ds.image_width || '')}">
                      <input name="image_height" placeholder="H" value="${escHtml(ds.image_height || '')}">
                      <input name="image_aspect" placeholder="4/3" value="${escHtml(ds.image_aspect || '')}">
                      <select name="image_fit"><option value="cover" ${ds.image_fit === 'cover' ? 'selected' : ''}>cover</option><option value="contain" ${ds.image_fit === 'contain' ? 'selected' : ''}>contain</option><option value="fill" ${ds.image_fit === 'fill' ? 'selected' : ''}>fill</option></select>
                      <input name="image_radius" placeholder="4px" value="${escHtml(ds.image_radius || '')}">
                      <select name="image_align">${['center', 'left', 'right'].map(a => `<option ${ds.image_align === a ? 'selected' : ''}>${a}</option>`).join('')}</select>
                    </div>
                  </div>
                  <div class="field"><label>Button Bg / Text / Hover Bg / Radius / Border</label>
                    <div style="display:flex;gap:4px">
                      <input name="btn_bg" placeholder="#c8963e" value="${escHtml(ds.btn_bg || '')}">
                      <input name="btn_text" placeholder="#3b0021" value="${escHtml(ds.btn_text || '')}">
                      <input name="btn_hover_bg" placeholder="#3b0021" value="${escHtml(ds.btn_hover_bg || '')}">
                      <input name="btn_radius" placeholder="0px" value="${escHtml(ds.btn_radius || '')}">
                      <input name="btn_border_color" placeholder="#c8963e" value="${escHtml(ds.btn_border_color || '')}">
                    </div>
                  </div>
                  <div class="field"><label>Responsive Tablet (PT / PB / MinH / Align) &amp; Mobile</label>
                    <div style="display:flex;gap:4px">
                      <input name="tab_pt" placeholder="Tab PT" value="${escHtml(dTab.pt || '')}">
                      <input name="tab_pb" placeholder="Tab PB" value="${escHtml(dTab.pb || '')}">
                      <input name="mob_pt" placeholder="Mob PT" value="${escHtml(dMob.pt || '')}">
                      <input name="mob_pb" placeholder="Mob PB" value="${escHtml(dMob.pb || '')}">
                    </div>
                  </div>
                  <div class="field full">
                    <div class="check-row">
                      <label><input type="checkbox" name="visible" ${edCs.visible !== false ? 'checked' : ''}> Section Visible on Storefront</label>
                      <label><input type="checkbox" name="reverse_split" ${ds.reverse_split ? 'checked' : ''}> Reverse Image/Text Split Position</label>
                    </div>
                  </div>
                </div>

                <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px">
                  <button type="submit" class="btn btn-plum">Save Custom Section to Draft</button>
                </div>
              </form>
            `;
          })() : ''}
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h2>Customize Existing Website Section Design &amp; Layout</h2>
          <button type="button" class="btn btn-sm btn-outline" id="cms-reset-sec">Restore This Section to Original</button>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <select id="cms-sec-select" class="grow">
              ${catalog.map(s => `<option value="${escHtml(s.key)}" ${uiState.secKey === s.key ? 'selected' : ''}>${escHtml(s.page)} — ${escHtml(s.label)}</option>`).join('')}
            </select>
            <label style="display:flex;align-items:center;gap:6px;font-weight:600;color:var(--plum)">
              <input type="checkbox" id="cms-sec-visible" ${curSec.visible !== false ? 'checked' : ''} style="width:auto"> Section Visible
            </label>
          </div>

          <form id="cms-sec-form" class="form-grid">
            <div class="field full"><b style="color:var(--plum)">1. Layout Variant &amp; Image Display Mode (Non-Destructive)</b></div>
            <div class="field"><label>Section Layout Style Preset</label>
              <select name="style_variant">
                ${styleVariants.map(v => `<option value="${escHtml(v.id)}" ${(ly.style_variant || 'default') === v.id ? 'selected' : ''}>${escHtml(v.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Image Display Style (For Image Grids / Showcases)</label>
              <select name="image_layout">
                ${imgLayouts.map(l => `<option value="${escHtml(l.id)}" ${(ly.image_layout || 'default') === l.id ? 'selected' : ''}>${escHtml(l.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Columns (Desktop / Tablet / Mobile)</label>
              <div style="display:flex;gap:4px">
                <input name="cols_desktop" placeholder="Dsk e.g. 4" value="${escHtml(ly.cols_desktop || '')}">
                <input name="cols_tablet" placeholder="Tab e.g. 2" value="${escHtml(ly.cols_tablet || '')}">
                <input name="cols_mobile" placeholder="Mob e.g. 1" value="${escHtml(ly.cols_mobile || '')}">
              </div>
            </div>
            <div class="field"><label>Image Size (Width / Height / Aspect Ratio)</label>
              <div style="display:flex;gap:4px">
                <input name="img_width" placeholder="Width" value="${escHtml(ly.img_width || '')}">
                <input name="img_height" placeholder="Height" value="${escHtml(ly.img_height || '')}">
                <input name="img_aspect" placeholder="Aspect 4/5" value="${escHtml(ly.img_aspect || '')}">
              </div>
            </div>
            <div class="field"><label>Image Fit / Radius / Alignment / Gap</label>
              <div style="display:flex;gap:4px">
                <select name="img_fit"><option value="">Original Fit</option><option value="cover" ${ly.img_fit === 'cover' ? 'selected' : ''}>cover</option><option value="contain" ${ly.img_fit === 'contain' ? 'selected' : ''}>contain</option><option value="fill" ${ly.img_fit === 'fill' ? 'selected' : ''}>fill</option></select>
                <input name="img_radius" placeholder="Radius" value="${escHtml(ly.img_radius || '')}">
                <select name="img_align"><option value="">Align</option><option value="left" ${ly.img_align === 'left' ? 'selected' : ''}>left</option><option value="center" ${ly.img_align === 'center' ? 'selected' : ''}>center</option><option value="right" ${ly.img_align === 'right' ? 'selected' : ''}>right</option></select>
                <input name="img_gap" placeholder="Gap px" value="${escHtml(ly.img_gap || '')}">
              </div>
            </div>

            <div class="field full" style="margin-top:8px"><b style="color:var(--plum)">2. Background, Typography &amp; Button Styling</b></div>
            <div class="field"><label>Background Color</label><input name="bg_color" value="${escHtml(ap.bg_color)}" placeholder="e.g. #fbf4ea"></div>
            <div class="field"><label>Background Gradient</label><input name="bg_gradient" value="${escHtml(ap.bg_gradient)}" placeholder="linear-gradient(120deg,#3b0021,#5a0a35)"></div>
            <div class="field"><label>Background Image URL</label>
              <div style="display:flex;gap:6px">
                <input name="bg_image" id="cms-sec-bgimg" value="${escHtml(ap.bg_image)}">
                <button type="button" class="btn btn-sm btn-outline" id="cms-sec-pickbg">Library</button>
              </div>
            </div>
            <div class="field"><label>Bg Size / Position / Repeat / Attachment</label>
              <div style="display:flex;gap:4px">
                <select name="bg_size">${['cover', 'contain', 'auto'].map(o => `<option ${ap.bg_size === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
                <input name="bg_position" value="${escHtml(ap.bg_position || 'center center')}" placeholder="Position">
                <select name="bg_repeat">${['no-repeat', 'repeat', 'repeat-x'].map(o => `<option ${ap.bg_repeat === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
                <select name="bg_attachment">${['scroll', 'fixed'].map(o => `<option ${ap.bg_attachment === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
              </div>
            </div>
            <div class="field"><label>Font Family / Heading Size / Body Size</label>
              <div style="display:flex;gap:4px">
                <select name="font_family"><option value="">Original Font</option>${allFontOptions.map(f => `<option value="${escHtml(f.value)}" ${ap.font_family === f.value ? 'selected' : ''}>${escHtml(f.label)}</option>`).join('')}</select>
                <input name="heading_font_size" placeholder="H size" value="${escHtml(ap.heading_font_size || '')}">
                <input name="text_font_size" placeholder="P size" value="${escHtml(ap.text_font_size || '')}">
              </div>
            </div>
            <div class="field"><label>Text / Heading / Paragraph / Link Colors</label>
              <div style="display:flex;gap:4px">
                <input name="text_color" placeholder="Text" value="${escHtml(ap.text_color)}">
                <input name="heading_color" placeholder="H1-H3" value="${escHtml(ap.heading_color)}">
                <input name="paragraph_color" placeholder="Para" value="${escHtml(ap.paragraph_color)}">
                <input name="link_color" placeholder="Links" value="${escHtml(ap.link_color)}">
              </div>
            </div>
            <div class="field"><label>Section Button Bg / Text / Hover Bg / Radius / Border</label>
              <div style="display:flex;gap:4px">
                <input name="btn_bg" placeholder="Bg" value="${escHtml(ap.btn_bg || '')}">
                <input name="btn_text" placeholder="Text" value="${escHtml(ap.btn_text || '')}">
                <input name="btn_hover_bg" placeholder="Hover" value="${escHtml(ap.btn_hover_bg || '')}">
                <input name="btn_radius" placeholder="Radius" value="${escHtml(ap.btn_radius || '')}">
                <input name="btn_border_color" placeholder="Border" value="${escHtml(ap.btn_border_color || '')}">
              </div>
            </div>
            <div class="field"><label>Overlay Color / Opacity / Blur / Shadow</label>
              <div style="display:flex;gap:4px">
                <input name="overlay_color" value="${escHtml(ap.overlay_color)}" placeholder="#3b0021">
                <input name="overlay_opacity" value="${escHtml(ap.overlay_opacity)}" placeholder="0.3">
                <input name="bg_blur" value="${escHtml(ap.bg_blur)}" placeholder="Blur px">
                <input name="box_shadow" placeholder="Shadow" value="${escHtml(ap.box_shadow)}">
              </div>
            </div>

            <div class="field full" style="margin-top:8px"><b style="color:var(--plum)">3. Dimensions, Spacing &amp; Responsive Breakpoints</b></div>
            <div class="field"><label>Width / Max Width / Height / Min Height</label>
              <div style="display:flex;gap:4px">
                <input name="width" placeholder="100%" value="${escHtml(ly.width || '')}">
                <input name="max_width" placeholder="1240px" value="${escHtml(ly.max_width)}">
                <input name="height" placeholder="auto" value="${escHtml(ly.height || '')}">
                <input name="min_height" placeholder="Min H" value="${escHtml(ly.min_height)}">
              </div>
            </div>
            <div class="field"><label>Padding Top / Bottom / Left / Right (px)</label>
              <div style="display:flex;gap:4px"><input name="pt" placeholder="Top" value="${escHtml(ly.pt)}"><input name="pb" placeholder="Bottom" value="${escHtml(ly.pb)}"><input name="pl" placeholder="Left" value="${escHtml(ly.pl)}"><input name="pr" placeholder="Right" value="${escHtml(ly.pr)}"></div>
            </div>
            <div class="field"><label>Margin Top / Bottom &amp; Alignment</label>
              <div style="display:flex;gap:4px">
                <input name="mt" placeholder="MT" value="${escHtml(ly.mt)}">
                <input name="mb" placeholder="MB" value="${escHtml(ly.mb)}">
                <input name="col_gap" placeholder="Col Gap" value="${escHtml(ly.col_gap)}">
                <input name="row_gap" placeholder="Row Gap" value="${escHtml(ly.row_gap)}">
                <select name="align_h"><option value="">Align</option><option ${ly.align_h === 'left' ? 'selected' : ''}>left</option><option ${ly.align_h === 'center' ? 'selected' : ''}>center</option><option ${ly.align_h === 'right' ? 'selected' : ''}>right</option></select>
              </div>
            </div>
            <div class="field"><label>Tablet Overrides (PT / PB / MinH / Align)</label>
              <div style="display:flex;gap:4px">
                <input name="tab_pt" placeholder="PT" value="${escHtml(tabOv.pt || '')}">
                <input name="tab_pb" placeholder="PB" value="${escHtml(tabOv.pb || '')}">
                <input name="tab_mh" placeholder="MinH" value="${escHtml(tabOv.min_height || '')}">
                <select name="tab_align"><option value="">Align</option><option ${tabOv.align_h === 'left' ? 'selected' : ''}>left</option><option ${tabOv.align_h === 'center' ? 'selected' : ''}>center</option><option ${tabOv.align_h === 'right' ? 'selected' : ''}>right</option></select>
              </div>
            </div>
            <div class="field"><label>Mobile Overrides (PT / PB / MinH / Align)</label>
              <div style="display:flex;gap:4px">
                <input name="mob_pt" placeholder="PT" value="${escHtml(mobOv.pt || '')}">
                <input name="mob_pb" placeholder="PB" value="${escHtml(mobOv.pb || '')}">
                <input name="mob_mh" placeholder="MinH" value="${escHtml(mobOv.min_height || '')}">
                <select name="mob_align"><option value="">Align</option><option ${mobOv.align_h === 'left' ? 'selected' : ''}>left</option><option ${mobOv.align_h === 'center' ? 'selected' : ''}>center</option><option ${mobOv.align_h === 'right' ? 'selected' : ''}>right</option></select>
              </div>
            </div>
            <div class="field"><label>Section Border Radius</label><input name="border_radius" placeholder="Radius e.g. 10px" value="${escHtml(ap.border_radius)}"></div>

            <div class="field full" style="margin-top:8px"><b style="color:var(--plum)">4. Animation &amp; Hover Effects</b></div>
            <div class="field"><label>Section Animation Preset</label>
              <select name="anim_preset">
                ${(cms.animation_presets || []).map(a => `<option value="${escHtml(a.id)}" ${an.preset === a.id ? 'selected' : ''}>${escHtml(a.label)}</option>`).join('')}
              </select>
            </div>
            <div class="field"><label>Duration / Delay / Hover Scale</label>
              <div style="display:flex;gap:6px"><input name="anim_duration" placeholder="e.g. 600ms" value="${escHtml(an.duration)}"><input name="anim_delay" placeholder="e.g. 100ms" value="${escHtml(an.delay)}"><input name="hover_scale" placeholder="1.03" value="${escHtml(an.hover_scale)}"></div>
            </div>

            <div class="field full" style="border-top:1px solid var(--border);padding-top:10px">
              <div class="check-row">
                <label><input type="checkbox" name="global_anim_enabled" ${glAn.enabled !== false ? 'checked' : ''}> Enable Global Scroll Animations</label>
                <label><input type="checkbox" name="footer_divider_animated" ${glAn.footer_divider_animated ? 'checked' : ''}> Animate Footer Divider (Keep Unchecked to remain Static)</label>
              </div>
            </div>

            <div class="full" style="display:flex;justify-content:flex-end">
              <button type="submit" class="btn btn-plum">Save Section Settings to Draft</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function renderContentTab(cms) {
    const ct = (cms.draft && cms.draft.content) || {};
    const fields = [
      ['strip_text', 'Announcement Bar Text', 'text'],
      ['home_trust_eyebrow', 'Home Promise Eyebrow', 'text'],
      ['home_trust_1_title', 'Promise Card 1 Title', 'text'],
      ['home_trust_1_sub', 'Promise Card 1 Subtitle', 'text'],
      ['home_trust_2_title', 'Promise Card 2 Title', 'text'],
      ['home_trust_2_sub', 'Promise Card 2 Subtitle', 'text'],
      ['home_trust_3_title', 'Promise Card 3 Title', 'text'],
      ['home_trust_3_sub', 'Promise Card 3 Subtitle', 'text'],
      ['home_trust_4_title', 'Promise Card 4 Title', 'text'],
      ['home_trust_4_sub', 'Promise Card 4 Subtitle', 'text'],
      ['home_categories_eyebrow', 'Home Categories Eyebrow', 'text'],
      ['home_categories_heading', 'Home Categories Heading', 'text'],
      ['home_curated_eyebrow', 'Home Curated Collections Eyebrow', 'text'],
      ['home_curated_heading', 'Home Curated Collections Heading', 'text'],
      ['home_bestsellers_eyebrow', 'Home Bestsellers Eyebrow', 'text'],
      ['home_bestsellers_heading', 'Home Bestsellers Heading', 'text'],
      ['home_about_heading', 'Home About Section Heading', 'text'],
      ['home_about_p1', 'Home About Story Paragraph', 'rich'],
      ['home_story_card_1_title', 'Story Card 1 Title', 'text'],
      ['home_story_card_1_sub', 'Story Card 1 Subtitle', 'text'],
      ['home_story_card_2_title', 'Story Card 2 Title', 'text'],
      ['home_story_card_2_sub', 'Story Card 2 Subtitle', 'text'],
      ['home_story_card_3_title', 'Story Card 3 Title', 'text'],
      ['home_story_card_3_sub', 'Story Card 3 Subtitle', 'text'],
      ['home_story_heading', 'Home Split Showcase Heading', 'text'],
      ['home_story_p2', 'Home Craftsmanship Paragraph', 'rich'],
      ['home_gold_tile_label', 'Home Split 916 Gold Tile Label', 'text'],
      ['home_silver_tile_label', 'Home Split 92.5 Silver Tile Label', 'text'],
      ['home_cta_quote', 'Home CTA Quote (Supports Emphasis)', 'rich'],
      ['about_heading', 'About Page Hero Heading', 'rich'],
      ['about_lead', 'About Page Lead Description', 'rich'],
      ['about_mission', 'About Us – Mission Statement', 'rich'],
      ['about_vision', 'About Us – Vision Statement', 'rich'],
      ['about_zilara', 'About Us – Zilara Silver Note', 'rich'],
      ['contact_heading', 'Contact Page Heading', 'text'],
      ['contact_store_heading', 'Contact Info Heading', 'text'],
      ['contact_form_heading', 'Contact Form Heading', 'text'],
      ['footer_tagline', 'Footer Brand Tagline', 'rich'],
      ['footer_copyright', 'Footer Copyright Text', 'text'],
      ['seo_home_title', 'SEO Title (Home)', 'text'],
      ['seo_home_desc', 'SEO Meta Description (Home)', 'text'],
      ['seo_about_title', 'SEO Title (About)', 'text'],
      ['seo_contact_title', 'SEO Title (Contact)', 'text']
    ];

    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Content Manager (Rich Text &amp; Live Website Copy)</h2>
          <small style="color:var(--mut)">Initialized directly with live content. Save Draft → Preview → Publish.</small>
        </div>
        <div class="panel-body">
          <form id="cms-content-form" class="form-grid">
            ${fields.map(([k, lbl, mode]) => mode === 'rich' ? `
              <div class="field full">
                <label>${escHtml(lbl)}</label>
                <div class="cms-rte-bar" data-for="${k}">
                  <button type="button" data-cmd="bold"><b>B</b></button>
                  <button type="button" data-cmd="italic"><i>I</i></button>
                  <button type="button" data-cmd="underline"><u>U</u></button>
                  <button type="button" data-cmd="insertUnorderedList">&bull; List</button>
                  <button type="button" data-cmd="insertOrderedList">1. List</button>
                  <button type="button" data-cmd="justifyLeft">Left</button>
                  <button type="button" data-cmd="justifyCenter">Center</button>
                  <button type="button" data-cmd="justifyRight">Right</button>
                  <button type="button" data-cmd="createLink">Link</button>
                  <input type="color" title="Text Color" class="cms-rte-color" value="#3b0021" style="width:28px;height:24px;padding:1px">
                  <button type="button" data-cmd="hiliteColor" data-val="#fde5cf">Highlight</button>
                </div>
                <div class="cms-rte-editor" contenteditable="true" data-field="${k}">${ct[k] || ''}</div>
              </div>
            ` : `
              <div class="field">
                <label>${escHtml(lbl)}</label>
                <input type="text" name="${k}" value="${escHtml(ct[k] || '')}">
              </div>
            `).join('')}
            <div class="full" style="display:flex;justify-content:flex-end">
              <button type="submit" class="btn btn-plum">Save Content to Draft</button>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  function renderButtonsTab(cms) {
    const bg = (cms.draft?.buttons?.global) || {};
    const btns = cms.button_links || [];
    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head"><h2>Global Button Design Controls</h2></div>
        <div class="panel-body">
          <form id="cms-btn-design-form" class="form-grid">
            <div class="field"><label>Font Size / Weight</label><div style="display:flex;gap:6px"><input name="font_size" placeholder="13px" value="${escHtml(bg.font_size)}"><input name="font_weight" placeholder="600" value="${escHtml(bg.font_weight)}"></div></div>
            <div class="field"><label>Background Color / Text Color</label><div style="display:flex;gap:6px"><input name="bg_color" placeholder="#c8963e" value="${escHtml(bg.bg_color)}"><input name="text_color" placeholder="#3b0021" value="${escHtml(bg.text_color)}"></div></div>
            <div class="field"><label>Hover Background / Hover Text</label><div style="display:flex;gap:6px"><input name="hover_bg" placeholder="#e2b566" value="${escHtml(bg.hover_bg)}"><input name="hover_text" placeholder="#3b0021" value="${escHtml(bg.hover_text)}"></div></div>
            <div class="field"><label>Border Width / Color / Radius</label><div style="display:flex;gap:4px"><input name="border_width" placeholder="1px" value="${escHtml(bg.border_width)}"><input name="border_color" placeholder="#c8963e" value="${escHtml(bg.border_color)}"><input name="border_radius" placeholder="3px" value="${escHtml(bg.border_radius)}"></div></div>
            <div class="field"><label>Padding / Letter Spacing</label><div style="display:flex;gap:6px"><input name="padding" placeholder="0 22px" value="${escHtml(bg.padding)}"><input name="letter_spacing" placeholder="0.14em" value="${escHtml(bg.letter_spacing)}"></div></div>
            <div class="field"><label>Hover Animation / Box Shadow</label><div style="display:flex;gap:6px"><select name="hover_animation"><option value="default">Original</option><option value="lift" ${bg.hover_animation === 'lift' ? 'selected' : ''}>Lift</option><option value="scale" ${bg.hover_animation === 'scale' ? 'selected' : ''}>Scale</option></select><input name="shadow" placeholder="Box shadow" value="${escHtml(bg.shadow)}"></div></div>
            <div class="full" style="display:flex;justify-content:flex-end"><button type="submit" class="btn btn-plum">Save Button Design to Draft</button></div>
          </form>
        </div>
      </div>
      <div class="panel">
        <div class="panel-head">
          <h2>All Editable Website &amp; About Us Button Links (${btns.length})</h2>
          <button type="button" class="btn btn-sm btn-plum" id="cms-goto-btnlinks">Open Full Button Link Editor &rarr;</button>
        </div>
        <div class="panel-body">
          <p style="font-size:13px;color:var(--mut);margin-bottom:10px">Includes all 4 About Us buttons (Gold, Silver, Mugappu Chain, Customized Jewellery) plus Hero, Home &amp; Product buttons.</p>
          <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Page</th><th>Button</th><th>URL</th><th>Target</th><th>Status</th></tr></thead>
            <tbody>${btns.slice(0, 12).map(b => `<tr><td>${escHtml(b.page_name)}</td><td><b>${escHtml(b.button_name)}</b></td><td><code>${escHtml(b.button_url)}</code></td><td>${escHtml(b.link_target)}</td><td><span class="badge ${b.is_enabled ? 'b-ok' : 'b-err'}">${b.is_enabled ? 'Enabled' : 'Disabled'}</span></td></tr>`).join('')}</tbody>
          </table></div>
        </div>
      </div>
    `;
  }

  function renderHeaderCardsTab(cms) {
    const hd = cms.draft?.header || {};
    const pp = cms.draft?.product_page || {};
    const cd = cms.draft?.card_design || {};
    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h2>Header &amp; Navigation Design</h2>
          <button type="button" class="btn btn-sm btn-outline" id="cms-goto-menus">Manage Header Menu Icons &rarr;</button>
        </div>
        <div class="panel-body">
          <div class="note-box" style="background:#fffaf2;border-color:#e2c693;margin-bottom:14px">
            <b>Strict Policy:</b> Menu icons apply to Header, Dropdown &amp; Mobile Navigation Menus only. Footer Menu remains 100% unchanged and icon-free.
          </div>
          <form id="cms-header-form" class="form-grid">
            <div class="field"><label>Header Background</label><input name="bg_color" value="${escHtml(hd.bg_color)}"></div>
            <div class="field"><label>Header Height / Logo Height</label><div style="display:flex;gap:6px"><input name="height" placeholder="auto" value="${escHtml(hd.height)}"><input name="logo_height" placeholder="64px" value="${escHtml(hd.logo_height)}"></div></div>
            <div class="field"><label>Menu Font Size / Weight</label><div style="display:flex;gap:6px"><input name="menu_font_size" value="${escHtml(hd.menu_font_size)}"><input name="menu_font_weight" value="${escHtml(hd.menu_font_weight)}"></div></div>
            <div class="field"><label>Menu Text Color / Hover Color</label><div style="display:flex;gap:6px"><input name="menu_color" value="${escHtml(hd.menu_color)}"><input name="menu_hover_color" value="${escHtml(hd.menu_hover_color)}"></div></div>
            <div class="field"><label>Dropdown Bg / Text / Border</label><div style="display:flex;gap:4px"><input name="dropdown_bg" value="${escHtml(hd.dropdown_bg)}"><input name="dropdown_text" value="${escHtml(hd.dropdown_text)}"><input name="dropdown_border" value="${escHtml(hd.dropdown_border)}"></div></div>
            <div class="field"><div class="check-row"><label><input type="checkbox" name="sticky" ${hd.sticky !== false ? 'checked' : ''}> Sticky Header</label><label><input type="checkbox" name="transparent" ${hd.transparent ? 'checked' : ''}> Transparent Header</label></div></div>
            <div class="full" style="display:flex;justify-content:flex-end"><button type="submit" class="btn btn-plum">Save Header Settings to Draft</button></div>
          </form>
        </div>
      </div>

      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head"><h2>Product Page Design Manager</h2></div>
        <div class="panel-body">
          <div class="note-box" style="background:#eef6ff;border-color:#bfd6f2;margin-bottom:12px">
            Availability / In Stock &amp; Style fields remain editable inside Products Admin Dashboard and hidden from the public product page.
          </div>
          <form id="cms-pp-form" class="form-grid">
            <div class="field"><label>Product Main Image Radius / Aspect</label><div style="display:flex;gap:6px"><input name="img_radius" placeholder="e.g. 6px" value="${escHtml(pp.img_radius)}"><input name="img_aspect" placeholder="1/1" value="${escHtml(pp.img_aspect)}"></div></div>
            <div class="field"><label>Title Font Size / Price Font Size</label><div style="display:flex;gap:6px"><input name="title_size" placeholder="32px" value="${escHtml(pp.title_size)}"><input name="price_size" placeholder="22px" value="${escHtml(pp.price_size)}"></div></div>
            <div class="field"><label>Description Size / Line Height</label><div style="display:flex;gap:6px"><input name="desc_size" placeholder="15px" value="${escHtml(pp.desc_size)}"><input name="desc_line_height" placeholder="1.65" value="${escHtml(pp.desc_line_height)}"></div></div>
            <div class="field"><label>Thumbnail Size (px)</label><input name="thumb_size" placeholder="72px" value="${escHtml(pp.thumb_size)}"></div>
            <div class="full" style="display:flex;justify-content:flex-end"><button type="submit" class="btn btn-plum">Save Product Page Settings</button></div>
          </form>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Collection &amp; Product Card Design Manager</h2></div>
        <div class="panel-body">
          <form id="cms-cd-form" class="form-grid">
            <div class="field"><label>Card Background / Radius</label><div style="display:flex;gap:6px"><input name="bg_color" placeholder="#ffffff" value="${escHtml(cd.bg_color)}"><input name="radius" placeholder="e.g. 8px" value="${escHtml(cd.radius)}"></div></div>
            <div class="field"><label>Card Shadow / Image Fit</label><div style="display:flex;gap:6px"><input name="shadow" placeholder="CSS box-shadow" value="${escHtml(cd.shadow)}"><select name="img_fit"><option value="cover" ${cd.img_fit === 'cover' ? 'selected' : ''}>cover</option><option value="contain" ${cd.img_fit === 'contain' ? 'selected' : ''}>contain</option></select></div></div>
            <div class="field"><label>Card Title Color / Size</label><div style="display:flex;gap:6px"><input name="title_color" value="${escHtml(cd.title_color)}"><input name="title_size" value="${escHtml(cd.title_size)}"></div></div>
            <div class="field"><label>Card Price Color / Size</label><div style="display:flex;gap:6px"><input name="price_color" value="${escHtml(cd.price_color)}"><input name="price_size" value="${escHtml(cd.price_size)}"></div></div>
            <div class="full" style="display:flex;justify-content:flex-end"><button type="submit" class="btn btn-plum">Save Card Design Settings</button></div>
          </form>
        </div>
      </div>
    `;
  }

  function renderCssTab(cms) {
    const cc = cms.draft?.custom_css || {};
    const pages = cc.pages || {};
    const sections = cc.sections || {};
    const catalog = cms.sections_catalog || [];

    return `
      <div class="panel">
        <div class="panel-head">
          <h2>Advanced Custom CSS Manager (Draft until Publish)</h2>
          <button type="button" class="btn btn-sm btn-danger" id="cms-reset-css">Clear Custom CSS</button>
        </div>
        <div class="panel-body">
          <div class="check-row" style="margin-bottom:12px">
            <label><input type="checkbox" id="cms-css-en" ${cc.enabled !== false ? 'checked' : ''}> Enable Custom CSS on Website</label>
          </div>
          <div class="toolbar">
            <select id="cms-css-scope">
              <option value="global" ${uiState.cssScope === 'global' ? 'selected' : ''}>Global Storefront CSS</option>
              <option value="page" ${uiState.cssScope === 'page' ? 'selected' : ''}>Page-Specific CSS</option>
              <option value="section" ${uiState.cssScope === 'section' ? 'selected' : ''}>Section-Specific CSS</option>
            </select>
            ${uiState.cssScope === 'page' ? `
              <select id="cms-css-page">
                ${[['home', 'Home Page'], ['about', 'About Us'], ['shop', 'Shop / Categories'], ['product', 'Product Detail'], ['collections', 'Collections'], ['contact', 'Contact Us'], ['custom', 'Custom Pages']].map(([k, l]) => `<option value="${k}" ${uiState.cssPage === k ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            ` : ''}
            ${uiState.cssScope === 'section' ? `
              <select id="cms-css-sec">
                ${catalog.map(s => `<option value="${escHtml(s.key)}" ${uiState.cssSection === s.key ? 'selected' : ''}>${escHtml(s.page)} — ${escHtml(s.label)}</option>`).join('')}
              </select>
            ` : ''}
          </div>
          <textarea id="cms-css-editor" rows="13" style="font-family:Consolas,monospace;font-size:13px;background:#1d0a14;color:#fde5cf;padding:12px" placeholder="/* Write sanitized CSS rules here. Saved safely to Draft until Publish. */">${escHtml(uiState.cssScope === 'global' ? (cc.global || '') : uiState.cssScope === 'page' ? (pages[uiState.cssPage] || '') : (sections[uiState.cssSection] || ''))}</textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:12px">
            <button type="button" class="btn btn-plum" id="cms-save-css">Save CSS to Draft</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderPreviewTab(cms) {
    const widths = { desktop: '1280px', tablet: '768px', mobile: '390px' };
    const iframeW = widths[uiState.previewDevice] || '1280px';
    const pages = [
      ['#/', 'Home Page'],
      ['#/about', 'About Us Page'],
      ['#/shop/', 'All Product Categories'],
      ['#/collections', 'Collections Page'],
      ['#/p/p1', 'Sample Product Page'],
      ['#/contact', 'Contact Us Page']
    ];
    const hist = cms.history || [];

    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h2>Live Visual Preview (Shows Unpublished Draft Safely)</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <select id="cms-prev-page" style="width:auto">
              ${pages.map(([u, l]) => `<option value="${escHtml(u)}" ${uiState.previewPage === u ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm ${uiState.previewDevice === 'desktop' ? 'btn-plum' : 'btn-outline'} cms-prev-dev" data-dev="desktop">Desktop (1280px)</button>
            <button type="button" class="btn btn-sm ${uiState.previewDevice === 'tablet' ? 'btn-plum' : 'btn-outline'} cms-prev-dev" data-dev="tablet">Tablet (768px)</button>
            <button type="button" class="btn btn-sm ${uiState.previewDevice === 'mobile' ? 'btn-plum' : 'btn-outline'} cms-prev-dev" data-dev="mobile">Mobile (390px)</button>
            <button type="button" class="btn btn-sm btn-outline" id="cms-prev-refresh">Reload Frame</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="cms-preview-stage">
            <iframe class="cms-preview-iframe" style="width:${iframeW}" src="/?cms_preview=1&amp;t=${uiState.previewNonce}${escHtml(uiState.previewPage)}" title="CMS Draft Visual Preview"></iframe>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>Published Version History &amp; Rollback (${hist.length})</h2></div>
        <div class="tbl-wrap">
          <table class="tbl">
            <thead><tr><th>Version</th><th>Status</th><th>Summary</th><th>Author</th><th>Date &amp; Time</th><th>Action</th></tr></thead>
            <tbody>
              ${hist.map(h => `
                <tr>
                  <td><b>v${h.version_num}</b></td>
                  <td><span class="badge ${h.status === 'published' ? 'b-ok' : 'b-plum'}">${escHtml(h.status)}</span></td>
                  <td>${escHtml(h.summary)}${h.changes?.length ? `<div style="font-size:11px;color:var(--mut)">${h.changes.slice(0, 3).map(c => escHtml(c.setting)).join(', ')}${h.changes.length > 3 ? ` +${h.changes.length - 3} more` : ''}</div>` : ''}</td>
                  <td>${escHtml(h.created_by)}</td>
                  <td>${escHtml(ctx.fmtDate ? ctx.fmtDate(h.updated_at || h.created_at) : (h.updated_at || h.created_at))}</td>
                  <td>${h.status === 'snapshot' ? `<button type="button" class="btn btn-sm btn-outline cms-rollback" data-id="${h.id}" data-v="${h.version_num}">Restore v${h.version_num}</button>` : '<b>Live Now</b>'}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function extractYtId(url) {
    const s = String(url || '').trim();
    const m = s.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }

  function renderVideoPreviewMarkup(url, poster, opts = {}) {
    const ytId = extractYtId(url);
    if (ytId) {
      return `<iframe src="https://www.youtube.com/embed/${escHtml(ytId)}?rel=0&amp;modestbranding=1" style="width:100%;height:100%;border:0" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`;
    }
    if (!url) {
      return `<div style="font-size:12px;color:var(--mut);padding:12px;text-align:center">No video URL entered yet</div>`;
    }
    const srcUrl = /^(https?:|\/)/.test(url) ? url : '/' + url;
    const pUrl = poster ? (/^(https?:|\/)/.test(poster) ? poster : '/' + poster) : '/images/poster.jpg';
    return `<video src="${escHtml(srcUrl)}" poster="${escHtml(pUrl)}" controls ${opts.muted ? 'muted' : ''} ${opts.loop ? 'loop' : ''} playsinline style="width:100%;height:100%;object-fit:cover"></video>`;
  }

  function renderVideosTab(cms) {
    const vd = (cms.draft && cms.draft.videos) || {};
    const items = Array.isArray(vd.homepage_items) ? vd.homepage_items : [];
    const abUrl = vd.about_hero_url || 'videos/about-video.mp4';

    return `
      <div class="panel" style="margin-bottom:18px">
        <div class="panel-head">
          <h2>Homepage "Moments in Gold" Video URL Manager (${items.length})</h2>
          <button type="button" class="btn btn-sm btn-plum" id="cms-vid-add">+ Add Video URL</button>
        </div>
        <div class="panel-body">
          <p style="font-size:13px;color:var(--mut);margin-bottom:14px">
            Supports <b>YouTube URLs</b> (watch, share links, Shorts, embed) and <b>Direct MP4 URLs</b> (e.g. <code>videos/video1.mp4</code> or <code>https://.../video.mp4</code>). Preview updates live before saving to Draft or Publishing.
          </p>

          ${items.length ? items.map((v, i) => `
            <div class="cms-slot-card vid-item-card" data-idx="${i}">
              <div>
                <div class="cms-slot-thumb vid-prev-box" style="aspect-ratio:9/16;max-height:240px;background:#1a0711">
                  ${renderVideoPreviewMarkup(v.url, v.poster, v)}
                </div>
                <div style="font-size:11px;color:var(--mut);margin-top:6px">
                  ${extractYtId(v.url) ? '<span class="badge b-ok">YouTube Video</span>' : '<span class="badge b-plum">Direct MP4 Video</span>'}
                  ${v.coming_soon ? '<span class="badge" style="background:#f5efe6;color:#7d6a72;margin-left:4px">Coming Soon Overlay</span>' : ''}
                </div>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
                  <b style="color:var(--plum);font-size:15px">Video Card #${i + 1}: ${escHtml(v.title || 'Untitled')}</b>
                  <button type="button" class="btn btn-sm btn-danger cms-vid-del" data-idx="${i}">Remove Video</button>
                </div>
                <div class="form-grid">
                  <div class="field"><label>Caption / Title *</label><input type="text" class="cms-vid-title" value="${escHtml(v.title)}"></div>
                  <div class="field"><label>Video URL (YouTube or Direct .mp4)</label><input type="text" class="cms-vid-url" value="${escHtml(v.url)}" placeholder="https://www.youtube.com/watch?v=... or videos/video1.mp4"></div>
                  <div class="field"><label>Poster Thumbnail URL (MP4 fallback)</label><input type="text" class="cms-vid-poster" value="${escHtml(v.poster || 'images/poster.jpg')}"></div>
                  <div class="field" style="justify-content:flex-end">
                    <div class="check-row" style="margin-top:8px">
                      <label><input type="checkbox" class="cms-vid-soon" ${v.coming_soon ? 'checked' : ''}> Show "Coming Soon" Overlay</label>
                      <label><input type="checkbox" class="cms-vid-auto" ${v.autoplay !== false ? 'checked' : ''}> Autoplay</label>
                      <label><input type="checkbox" class="cms-vid-mute" ${v.muted !== false ? 'checked' : ''}> Muted</label>
                      <label><input type="checkbox" class="cms-vid-loop" ${v.loop !== false ? 'checked' : ''}> Loop</label>
                      <label><input type="checkbox" class="cms-vid-ctrl" ${v.controls ? 'checked' : ''}> Controls</label>
                    </div>
                  </div>
                </div>
                <div style="margin-top:10px;display:flex;gap:8px;justify-content:flex-end">
                  <button type="button" class="btn btn-sm btn-outline cms-vid-preview-btn">Preview Video</button>
                </div>
              </div>
            </div>
          `).join('') : '<p style="color:var(--mut)">No homepage video cards configured. Click "+ Add Video URL" to add one.</p>'}

          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
            <button type="button" class="btn btn-plum" id="cms-vid-save-draft">Save Videos to Draft</button>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h2>About Us Hero Background Video</h2></div>
        <div class="panel-body">
          <div class="cms-slot-card">
            <div class="cms-slot-thumb" id="cms-ab-vid-prev" style="aspect-ratio:16/9;background:#1a0711">
              ${renderVideoPreviewMarkup(abUrl, 'images/hero1.jpg', { muted: vd.about_hero_muted !== false, loop: vd.about_hero_loop !== false })}
            </div>
            <div>
              <div class="form-grid">
                <div class="field full"><label>About Hero Video URL (Direct .mp4 or YouTube)</label><input id="cms-ab-vid-url" type="text" value="${escHtml(abUrl)}"></div>
                <div class="field full">
                  <div class="check-row">
                    <label><input type="checkbox" id="cms-ab-vid-auto" ${vd.about_hero_autoplay !== false ? 'checked' : ''}> Autoplay</label>
                    <label><input type="checkbox" id="cms-ab-vid-mute" ${vd.about_hero_muted !== false ? 'checked' : ''}> Muted</label>
                    <label><input type="checkbox" id="cms-ab-vid-loop" ${vd.about_hero_loop !== false ? 'checked' : ''}> Loop</label>
                    <label><input type="checkbox" id="cms-ab-vid-ctrl" ${vd.about_hero_controls ? 'checked' : ''}> Show Controls</label>
                  </div>
                </div>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px">
                <button type="button" class="btn btn-sm btn-outline" id="cms-ab-vid-prev-btn">Preview Video</button>
                <button type="button" class="btn btn-sm btn-plum" id="cms-ab-vid-save">Save About Video to Draft</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function render(ctx) {
    const cms = getCms(ctx.state);
    if (!cms) return '<div class="panel"><div class="panel-body">Loading Website Image &amp; Design Manager...</div></div>';
    let body = '';
    if (uiState.subtab === 'images') body = renderImagesTab(ctx, cms);
    else if (uiState.subtab === 'videos') body = renderVideosTab(cms);
    else if (uiState.subtab === 'typography') body = renderTypographyTab(cms);
    else if (uiState.subtab === 'colors') body = renderColorsTab(cms);
    else if (uiState.subtab === 'sections') body = renderSectionsTab(ctx, cms);
    else if (uiState.subtab === 'content') body = renderContentTab(cms);
    else if (uiState.subtab === 'buttons') body = renderButtonsTab(cms);
    else if (uiState.subtab === 'headerCards') body = renderHeaderCardsTab(cms);
    else if (uiState.subtab === 'css') body = renderCssTab(cms);
    else if (uiState.subtab === 'preview') body = renderPreviewTab(cms);
    return renderTopBar(cms) + renderSubTabs() + body;
  }

  function bind(ctx) {
    const root = document.getElementById('admin-root');
    const cms = getCms(ctx.state);
    if (!cms) return;

    root.querySelectorAll('.cms-subtab').forEach(b => {
      b.onclick = () => { uiState.subtab = b.dataset.cmstab; ctx.render(); };
    });

    const openPrevBtn = document.getElementById('cms-open-preview');
    if (openPrevBtn) openPrevBtn.onclick = () => { uiState.subtab = 'preview'; ctx.render(); };

    const cancelBtn = document.getElementById('cms-cancel-draft');
    if (cancelBtn) {
      cancelBtn.onclick = async () => {
        if (!confirm('Discard all unpublished Draft changes and revert workspace to the current Live version?')) return;
        ctx.state.cms = await ctx.api('/api/admin/cms/cancel-draft', { method: 'POST', body: {} });
        ctx.toast('Draft changes discarded');
        ctx.render();
      };
    }

    const resetAllBtn = document.getElementById('cms-reset-all');
    if (resetAllBtn) {
      resetAllBtn.onclick = async () => {
        if (!confirm('Reset all CMS draft settings back to the original baseline values? (Still requires Publish to affect live website)')) return;
        const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'all' } });
        ctx.state.cms.draft = r.draft;
        ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
        ctx.state.cms.pending_changes = r.pending_changes || [];
        if (r.detected_images) ctx.state.cms.detected_images = r.detected_images;
        ctx.toast('Draft reset to original frontend values');
        ctx.render();
      };
    }

    const pubBtn = document.getElementById('cms-publish-btn');
    if (pubBtn) {
      pubBtn.onclick = () => {
        const changes = cms.pending_changes || [];
        ctx.openModal('Confirm Publish to Live Website', `
          <p style="margin-bottom:10px">You are about to publish <b>${changes.length}</b> change(s) to the live Shree Devi Jewellers website. A rollback snapshot of the current live design will be preserved automatically.</p>
          ${changes.length ? `<div style="max-height:180px;overflow:auto;background:#fbf4ea;padding:10px;border-radius:8px;font-size:12px;margin-bottom:12px">${changes.map(c => `<div>&bull; <code>${escHtml(c.setting)}</code></div>`).join('')}</div>` : '<p style="font-size:13px;color:var(--mut);margin-bottom:12px">No pending draft diffs detected — publishing creates a confirmation snapshot.</p>'}
          <div class="field"><label>Publish Note (optional)</label><input id="cms-pub-note" type="text" placeholder="e.g. Festive banner update"></div>
          <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:14px">
            <button type="button" class="btn btn-outline" id="cms-pub-cancel">Cancel</button>
            <button type="button" class="btn btn-plum" id="cms-pub-confirm">Confirm &amp; Publish Live</button>
          </div>
        `, body => {
          body.querySelector('#cms-pub-cancel').onclick = ctx.closeModal;
          body.querySelector('#cms-pub-confirm').onclick = async () => {
            const summary = body.querySelector('#cms-pub-note').value.trim();
            try {
              ctx.state.cms = await ctx.api('/api/admin/cms/publish', { method: 'POST', body: { summary } });
              ctx.closeModal();
              ctx.toast('Published live to Shree Devi Jewellers!');
              ctx.render();
            } catch (err) { ctx.toast(err.message, true); }
          };
        });
      };
    }

    // ---- Images Tab Bindings ----
    if (uiState.subtab === 'images') {
      const pgSel = document.getElementById('cms-pg-select');
      if (pgSel) pgSel.onchange = () => { uiState.pageGroup = pgSel.value; ctx.render(); };
      const iq = document.getElementById('cms-img-q');
      if (iq) iq.oninput = () => { uiState.imgSearch = iq.value; };
      if (iq) iq.onkeydown = e => { if (e.key === 'Enter') ctx.render(); };

      root.querySelectorAll('.cms-img-style-toggle').forEach(b => {
        b.onclick = () => {
          uiState.expandedImgKey = uiState.expandedImgKey === b.dataset.slot ? '' : b.dataset.slot;
          ctx.render();
        };
      });

      root.querySelectorAll('.cms-pick-media').forEach(b => {
        b.onclick = () => ctx.openMediaPicker(url => {
          const card = b.closest('.cms-slot-card');
          const cls = b.dataset.target === 'tablet' ? '.cms-img-tab' : b.dataset.target === 'mobile' ? '.cms-img-mob' : '.cms-img-desk';
          const inp = card?.querySelector(cls);
          if (inp) inp.value = url;
        }, 'banners');
      });

      root.querySelectorAll('.cms-up-img').forEach(inEl => {
        inEl.onchange = async () => {
          const file = inEl.files?.[0];
          if (!file) return;
          const fd = new FormData();
          fd.append('folder', 'design');
          fd.append('files', file);
          try {
            const up = await ctx.api('/api/admin/media/upload', { method: 'POST', body: fd });
            const url = up.files?.[0]?.url;
            if (url) {
              const card = inEl.closest('.cms-slot-card');
              const cls = inEl.dataset.target === 'tablet' ? '.cms-img-tab' : inEl.dataset.target === 'mobile' ? '.cms-img-mob' : '.cms-img-desk';
              const inp = card?.querySelector(cls);
              if (inp) inp.value = url;
              ctx.toast('Uploaded image — click Save Image Slot to Draft');
            }
          } catch (err) { ctx.toast(err.message, true); }
        };
      });

      root.querySelectorAll('.cms-img-restore').forEach(b => {
        b.onclick = async () => {
          const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'image', target_key: b.dataset.slot } });
          ctx.state.cms.draft = r.draft;
          ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
          ctx.state.cms.pending_changes = r.pending_changes || [];
          if (r.detected_images) ctx.state.cms.detected_images = r.detected_images;
          ctx.toast('Restored original image slot in Draft');
          ctx.render();
        };
      });

      const collectSlot = card => {
        const slot = card.dataset.slot;
        const styles = {};
        card.querySelectorAll('.cms-ist').forEach(el => { styles[el.dataset.k] = el.value; });
        return {
          slot,
          data: {
            desktop_url: card.querySelector('.cms-img-desk')?.value.trim() || '',
            tablet_url: card.querySelector('.cms-img-tab')?.value.trim() || '',
            mobile_url: card.querySelector('.cms-img-mob')?.value.trim() || '',
            alt: card.querySelector('.cms-img-alt')?.value.trim() || '',
            styles: Object.keys(styles).length ? styles : undefined
          }
        };
      };

      root.querySelectorAll('.cms-img-remove').forEach(b => {
        b.onclick = async () => {
          const card = b.closest('.cms-slot-card');
          const { slot, data } = collectSlot(card);
          const curSlot = (cms.detected_images || []).find(x => x.slot_key === slot);
          data.removed = !curSlot?.removed;
          await saveDraft(ctx, { images: { [slot]: data } }, data.removed ? 'Optional image hidden in Draft' : 'Optional image shown in Draft');
        };
      });

      root.querySelectorAll('.cms-save-img-slot').forEach(b => {
        b.onclick = async () => {
          const card = b.closest('.cms-slot-card');
          const { slot, data } = collectSlot(card);
          await saveDraft(ctx, { images: { [slot]: data } }, 'Image slot updated in Draft');
        };
      });
    }

    // ---- Videos Tab Bindings ----
    if (uiState.subtab === 'videos') {
      const collectVideos = () => [...root.querySelectorAll('.vid-item-card')].map(card => ({
        title: card.querySelector('.cms-vid-title')?.value.trim() || 'Video',
        url: card.querySelector('.cms-vid-url')?.value.trim() || '',
        poster: card.querySelector('.cms-vid-poster')?.value.trim() || 'images/poster.jpg',
        coming_soon: Boolean(card.querySelector('.cms-vid-soon')?.checked),
        autoplay: card.querySelector('.cms-vid-auto')?.checked !== false,
        muted: card.querySelector('.cms-vid-mute')?.checked !== false,
        loop: card.querySelector('.cms-vid-loop')?.checked !== false,
        controls: Boolean(card.querySelector('.cms-vid-ctrl')?.checked)
      }));

      document.getElementById('cms-vid-add').onclick = async () => {
        const list = collectVideos();
        list.push({ title: `Jewellery Story ${list.length + 1}`, url: 'videos/video1.mp4', poster: 'images/poster.jpg', coming_soon: false, autoplay: true, muted: true, loop: true, controls: false });
        await saveDraft(ctx, { videos: { homepage_items: list } }, 'Added new video slot in Draft');
      };

      root.querySelectorAll('.cms-vid-del').forEach(b => {
        b.onclick = async () => {
          const idx = Number(b.dataset.idx);
          const list = collectVideos();
          list.splice(idx, 1);
          await saveDraft(ctx, { videos: { homepage_items: list } }, 'Removed video slot from Draft');
        };
      });

      root.querySelectorAll('.cms-vid-preview-btn').forEach(b => {
        b.onclick = () => {
          const card = b.closest('.vid-item-card');
          const url = card.querySelector('.cms-vid-url')?.value.trim() || '';
          const poster = card.querySelector('.cms-vid-poster')?.value.trim() || '';
          const muted = card.querySelector('.cms-vid-mute')?.checked !== false;
          const loop = card.querySelector('.cms-vid-loop')?.checked !== false;
          card.querySelector('.vid-prev-box').innerHTML = renderVideoPreviewMarkup(url, poster, { muted, loop });
        };
      });

      document.getElementById('cms-vid-save-draft').onclick = async () => {
        await saveDraft(ctx, { videos: { homepage_items: collectVideos() } }, 'Homepage video settings saved to Draft');
      };

      document.getElementById('cms-ab-vid-prev-btn').onclick = () => {
        const url = document.getElementById('cms-ab-vid-url').value.trim();
        const muted = document.getElementById('cms-ab-vid-mute').checked;
        const loop = document.getElementById('cms-ab-vid-loop').checked;
        document.getElementById('cms-ab-vid-prev').innerHTML = renderVideoPreviewMarkup(url, 'images/hero1.jpg', { muted, loop });
      };

      document.getElementById('cms-ab-vid-save').onclick = async () => {
        await saveDraft(ctx, {
          videos: {
            about_hero_url: document.getElementById('cms-ab-vid-url').value.trim() || 'videos/about-video.mp4',
            about_hero_autoplay: document.getElementById('cms-ab-vid-auto').checked,
            about_hero_muted: document.getElementById('cms-ab-vid-mute').checked,
            about_hero_loop: document.getElementById('cms-ab-vid-loop').checked,
            about_hero_controls: document.getElementById('cms-ab-vid-ctrl').checked
          }
        }, 'About Us Hero video saved to Draft');
      };
    }

    // ---- Typography ----
    if (uiState.subtab === 'typography') {
      document.getElementById('cms-reset-typo').onclick = async () => {
        const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'typography' } });
        ctx.state.cms.draft = r.draft;
        ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
        ctx.state.cms.pending_changes = r.pending_changes || [];
        ctx.toast('Typography reset to original Jost & Outfit defaults in Draft');
        ctx.render();
      };
      const tg = document.getElementById('cms-typo-target');
      tg.onchange = () => { uiState.typoTarget = tg.value; ctx.render(); };
      document.getElementById('cms-typo-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const nextTarget = {
          font_family: f.font_family.value,
          size: f.size.value.trim(),
          unit: f.unit.value,
          tablet_size: f.tablet_size.value.trim(),
          mobile_size: f.mobile_size.value.trim(),
          weight: f.weight.value,
          style: f.style.value,
          transform: f.transform.value,
          decoration: f.decoration.value,
          align: f.align.value,
          letter_spacing: f.letter_spacing.value.trim(),
          word_spacing: f.word_spacing.value.trim(),
          line_height: f.line_height.value.trim(),
          indent: f.indent.value.trim(),
          color: f.color.value.trim(),
          opacity: f.opacity.value.trim(),
          max_width: f.max_width.value.trim()
        };
        await saveDraft(ctx, {
          typography: {
            global_heading_font: document.getElementById('cms-gh-font').value,
            global_body_font: document.getElementById('cms-gb-font').value,
            targets: { [uiState.typoTarget]: nextTarget }
          }
        }, 'Typography saved to Draft');
      };
      document.getElementById('cms-font-up').onsubmit = async e => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          const res = await ctx.api('/api/admin/cms/fonts/upload', { method: 'POST', body: fd });
          ctx.state.cms.custom_fonts = res.custom_fonts;
          ctx.toast('Custom font uploaded cleanly');
          ctx.render();
        } catch (err) { ctx.toast(err.message, true); }
      };
      root.querySelectorAll('.cms-del-font').forEach(b => {
        b.onclick = async () => {
          if (!confirm('Delete this uploaded font file?')) return;
          const res = await ctx.api(`/api/admin/cms/fonts/${b.dataset.id}`, { method: 'DELETE' });
          ctx.state.cms.custom_fonts = res.custom_fonts;
          ctx.render();
        };
      });
    }

    // ---- Colors ----
    if (uiState.subtab === 'colors') {
      root.querySelectorAll('.cms-cp-pick').forEach(pk => {
        pk.oninput = () => {
          const txt = root.querySelector(`.cms-cp-text[data-k="${pk.dataset.k}"]`);
          if (txt) txt.value = pk.value;
        };
      });
      document.getElementById('cms-reset-colors').onclick = async () => {
        const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'colors' } });
        ctx.state.cms.draft = r.draft;
        ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
        ctx.state.cms.pending_changes = r.pending_changes || [];
        ctx.toast('Colors restored to original Shree Devi theme in Draft');
        ctx.render();
      };
      document.getElementById('cms-colors-form').onsubmit = async e => {
        e.preventDefault();
        const nextColors = {};
        root.querySelectorAll('.cms-cp-text').forEach(t => { nextColors[t.dataset.k] = t.value.trim(); });
        await saveDraft(ctx, { colors: nextColors }, 'Colors saved to Draft');
      };
      document.getElementById('cms-save-palette').onclick = async () => {
        const name = prompt('Enter a name for this Color Palette preset:');
        if (!name || !name.trim()) return;
        const colors = {};
        root.querySelectorAll('.cms-cp-text').forEach(t => { colors[t.dataset.k] = t.value.trim(); });
        const existing = clone(cms.draft?.presets?.palettes || []);
        existing.push({ name: name.trim(), colors });
        await saveDraft(ctx, { presets: { palettes: existing } }, 'Saved Color Palette preset to Draft');
      };
      root.querySelectorAll('.cms-apply-palette').forEach(b => {
        b.onclick = async () => {
          const pal = (cms.draft?.presets?.palettes || [])[Number(b.dataset.idx)];
          if (pal?.colors) await saveDraft(ctx, { colors: pal.colors }, `Applied "${pal.name}" palette to Draft`);
        };
      });
    }

    // ---- Sections & Custom Section Builder ----
    if (uiState.subtab === 'sections') {
      const csFilter = document.getElementById('cms-cs-filter');
      if (csFilter) csFilter.onchange = () => { uiState.customSecPageFilter = csFilter.value; ctx.render(); };

      const csAdd = document.getElementById('cms-cs-add');
      if (csAdd) {
        csAdd.onclick = async () => {
          const list = clone(cms.draft?.custom_sections || []);
          const pg = uiState.customSecPageFilter === 'all' ? 'home' : uiState.customSecPageFilter;
          const tpl = document.getElementById('cms-cs-new-tpl')?.value || 'content_banner';
          const item = newCustomSectionObj(pg, tpl, list.length + 1);
          list.push(item);
          uiState.editingCustomSecId = item.id;
          await saveDraft(ctx, { custom_sections: list }, 'New custom section created in Draft');
        };
      }

      root.querySelectorAll('.cms-cs-edit').forEach(b => {
        b.onclick = () => {
          uiState.editingCustomSecId = uiState.editingCustomSecId === b.dataset.id ? '' : b.dataset.id;
          ctx.render();
        };
      });
      const csClose = document.getElementById('cms-cs-close');
      if (csClose) csClose.onclick = () => { uiState.editingCustomSecId = ''; ctx.render(); };

      const csQuickPrev = document.getElementById('cms-cs-quick-prev');
      if (csQuickPrev) {
        csQuickPrev.onclick = () => {
          const map = { home: '#/', about: '#/about', shop: '#/shop/', collections: '#/collections', contact: '#/contact', product: '#/p/p1', all: '#/' };
          uiState.previewPage = map[csQuickPrev.dataset.page] || '#/';
          uiState.subtab = 'preview';
          ctx.render();
        };
      }

      root.querySelectorAll('.cms-cs-vis').forEach(b => {
        b.onclick = async () => {
          const list = clone(cms.draft?.custom_sections || []);
          const item = list.find(x => x.id === b.dataset.id);
          if (!item) return;
          item.visible = item.visible === false;
          await saveDraft(ctx, { custom_sections: list }, item.visible ? 'Custom section set Visible in Draft' : 'Custom section Hidden in Draft');
        };
      });

      root.querySelectorAll('.cms-cs-dup').forEach(b => {
        b.onclick = async () => {
          const list = clone(cms.draft?.custom_sections || []);
          const orig = list.find(x => x.id === b.dataset.id);
          if (!orig) return;
          const dup = clone(orig);
          dup.id = 'csec_' + Date.now() + '_' + Math.floor(Math.random() * 900 + 100);
          if (dup.content?.heading) dup.content.heading = dup.content.heading + ' (Copy)';
          dup.order = list.length + 1;
          list.push(dup);
          uiState.editingCustomSecId = dup.id;
          await saveDraft(ctx, { custom_sections: list }, 'Duplicated section in Draft');
        };
      });

      root.querySelectorAll('.cms-cs-del').forEach(b => {
        b.onclick = async () => {
          if (!confirm('Delete this custom section from Draft?')) return;
          const list = clone(cms.draft?.custom_sections || []).filter(x => x.id !== b.dataset.id);
          if (uiState.editingCustomSecId === b.dataset.id) uiState.editingCustomSecId = '';
          await saveDraft(ctx, { custom_sections: list }, 'Custom section deleted from Draft');
        };
      });

      root.querySelectorAll('.cms-cs-mv').forEach(b => {
        b.onclick = async () => {
          const list = clone(cms.draft?.custom_sections || []).sort((a, b2) => Number(a.order || 0) - Number(b2.order || 0));
          const idx = list.findIndex(x => x.id === b.dataset.id);
          const dir = Number(b.dataset.d);
          if (idx < 0 || idx + dir < 0 || idx + dir >= list.length) return;
          const [moved] = list.splice(idx, 1);
          list.splice(idx + dir, 0, moved);
          list.forEach((x, i) => { x.order = i + 1; });
          await saveDraft(ctx, { custom_sections: list }, 'Section order updated in Draft');
        };
      });

      const csForm = document.getElementById('cms-cs-form');
      if (csForm) {
        const readFormIntoSection = () => {
          const list = clone(cms.draft?.custom_sections || []);
          const idx = list.findIndex(x => x.id === uiState.editingCustomSecId);
          if (idx < 0) return null;
          const f = csForm;
          const imgs = [...csForm.querySelectorAll('.cs-img-url')].map((inp, ii) => ({
            url: inp.value.trim(),
            caption: csForm.querySelectorAll('.cs-img-cap')[ii]?.value.trim() || '',
            alt: csForm.querySelectorAll('.cs-img-alt')[ii]?.value.trim() || ''
          })).filter(x => x.url);
          list[idx] = {
            ...list[idx],
            target_page: f.target_page.value,
            position: f.position.value,
            visible: f.visible.checked,
            layout_type: f.layout_type.value,
            image_layout: f.image_layout.value,
            content: {
              ...list[idx].content,
              eyebrow: f.eyebrow.value.trim(),
              heading: f.heading.value.trim(),
              subheading: f.subheading.value.trim(),
              text: f.text.value,
              images: imgs,
              primary_btn_text: f.primary_btn_text.value.trim(),
              primary_btn_url: f.primary_btn_url.value.trim(),
              primary_btn_target: f.primary_btn_target.value,
              secondary_btn_text: f.secondary_btn_text.value.trim(),
              secondary_btn_url: f.secondary_btn_url.value.trim(),
              secondary_btn_target: f.secondary_btn_target.value
            },
            design: {
              ...list[idx].design,
              bg_color: f.bg_color.value.trim(),
              bg_gradient: f.bg_gradient.value.trim(),
              bg_image: f.bg_image.value.trim(),
              font_family: f.font_family.value,
              text_align: f.text_align.value,
              heading_font_size: f.heading_font_size.value.trim(),
              text_font_size: f.text_font_size.value.trim(),
              heading_color: f.heading_color.value.trim(),
              text_color: f.text_color.value.trim(),
              width: f.width.value.trim(),
              max_width: f.max_width.value.trim(),
              min_height: f.min_height.value.trim(),
              height: f.height.value.trim(),
              pt: f.pt.value.trim(),
              pb: f.pb.value.trim(),
              pl: f.pl.value.trim(),
              pr: f.pr.value.trim(),
              gap: f.gap.value.trim(),
              columns_desktop: f.columns_desktop.value.trim(),
              columns_tablet: f.columns_tablet.value.trim(),
              columns_mobile: f.columns_mobile.value.trim(),
              image_width: f.image_width.value.trim(),
              image_height: f.image_height.value.trim(),
              image_aspect: f.image_aspect.value.trim(),
              image_fit: f.image_fit.value,
              image_radius: f.image_radius.value.trim(),
              image_align: f.image_align.value,
              btn_bg: f.btn_bg.value.trim(),
              btn_text: f.btn_text.value.trim(),
              btn_hover_bg: f.btn_hover_bg.value.trim(),
              btn_radius: f.btn_radius.value.trim(),
              btn_border_color: f.btn_border_color.value.trim(),
              reverse_split: f.reverse_split.checked,
              tablet: { pt: f.tab_pt.value.trim(), pb: f.tab_pb.value.trim(), min_height: '', text_align: '' },
              mobile: { pt: f.mob_pt.value.trim(), pb: f.mob_pb.value.trim(), min_height: '', text_align: '' }
            }
          };
          return list;
        };

        const csPickBg = document.getElementById('cms-cs-pick-bg');
        if (csPickBg) csPickBg.onclick = () => ctx.openMediaPicker(u => { document.getElementById('cms-cs-bgimg').value = u; }, 'banners');

        const csPickImg = document.getElementById('cms-cs-pick-img');
        if (csPickImg) {
          csPickImg.onclick = () => ctx.openMediaPicker(async u => {
            const list = readFormIntoSection();
            if (!list) return;
            const item = list.find(x => x.id === uiState.editingCustomSecId);
            item.content.images.push({ url: u, alt: '', caption: '' });
            await saveDraft(ctx, { custom_sections: list }, 'Added image to custom section Draft');
          }, 'banners');
        }

        const csUpImg = document.getElementById('cms-cs-up-img');
        if (csUpImg) {
          csUpImg.onchange = async () => {
            if (!csUpImg.files?.length) return;
            const fd = new FormData();
            fd.append('folder', 'design');
            for (const file of csUpImg.files) fd.append('files', file);
            try {
              const up = await ctx.api('/api/admin/media/upload', { method: 'POST', body: fd });
              const list = readFormIntoSection();
              if (!list) return;
              const item = list.find(x => x.id === uiState.editingCustomSecId);
              (up.files || []).forEach(f => { if (f.url) item.content.images.push({ url: f.url, alt: '', caption: '' }); });
              await saveDraft(ctx, { custom_sections: list }, 'Uploaded images added to section Draft');
            } catch (err) { ctx.toast(err.message, true); }
          };
        }

        csForm.querySelectorAll('.cs-img-del').forEach(b => {
          b.onclick = async () => {
            const list = readFormIntoSection();
            if (!list) return;
            const item = list.find(x => x.id === uiState.editingCustomSecId);
            item.content.images.splice(Number(b.dataset.ii), 1);
            await saveDraft(ctx, { custom_sections: list }, 'Image removed from section Draft');
          };
        });

        csForm.onsubmit = async e => {
          e.preventDefault();
          const list = readFormIntoSection();
          if (list) await saveDraft(ctx, { custom_sections: list }, 'Custom section saved to Draft');
        };
      }

      const sel = document.getElementById('cms-sec-select');
      sel.onchange = () => { uiState.secKey = sel.value; ctx.render(); };
      document.getElementById('cms-reset-sec').onclick = async () => {
        const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'section', target_key: uiState.secKey } });
        ctx.state.cms.draft = r.draft;
        ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
        ctx.state.cms.pending_changes = r.pending_changes || [];
        ctx.toast('Section restored in Draft');
        ctx.render();
      };
      document.getElementById('cms-sec-pickbg').onclick = () => ctx.openMediaPicker(url => {
        document.getElementById('cms-sec-bgimg').value = url;
      }, 'banners');
      document.getElementById('cms-sec-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        await saveDraft(ctx, {
          animations: {
            enabled: f.global_anim_enabled.checked,
            footer_divider_animated: f.footer_divider_animated.checked
          },
          sections: {
            [uiState.secKey]: {
              visible: document.getElementById('cms-sec-visible').checked,
              appearance: {
                bg_color: f.bg_color.value.trim(),
                bg_gradient: f.bg_gradient.value.trim(),
                bg_image: f.bg_image.value.trim(),
                bg_size: f.bg_size.value,
                bg_position: f.bg_position.value.trim(),
                bg_repeat: f.bg_repeat.value,
                bg_attachment: f.bg_attachment.value,
                overlay_color: f.overlay_color.value.trim(),
                overlay_opacity: f.overlay_opacity.value.trim(),
                bg_blur: f.bg_blur.value.trim(),
                font_family: f.font_family.value,
                heading_font_size: f.heading_font_size.value.trim(),
                text_font_size: f.text_font_size.value.trim(),
                text_color: f.text_color.value.trim(),
                heading_color: f.heading_color.value.trim(),
                paragraph_color: f.paragraph_color.value.trim(),
                link_color: f.link_color.value.trim(),
                btn_bg: f.btn_bg.value.trim(),
                btn_text: f.btn_text.value.trim(),
                btn_hover_bg: f.btn_hover_bg.value.trim(),
                btn_radius: f.btn_radius.value.trim(),
                btn_border_color: f.btn_border_color.value.trim(),
                border_radius: f.border_radius.value.trim(),
                box_shadow: f.box_shadow.value.trim()
              },
              layout: {
                style_variant: f.style_variant.value,
                image_layout: f.image_layout.value,
                cols_desktop: f.cols_desktop.value.trim(),
                cols_tablet: f.cols_tablet.value.trim(),
                cols_mobile: f.cols_mobile.value.trim(),
                img_width: f.img_width.value.trim(),
                img_height: f.img_height.value.trim(),
                img_aspect: f.img_aspect.value.trim(),
                img_fit: f.img_fit.value,
                img_radius: f.img_radius.value.trim(),
                img_align: f.img_align.value,
                img_gap: f.img_gap.value.trim(),
                width: f.width.value.trim(),
                height: f.height.value.trim(),
                pt: f.pt.value.trim(), pb: f.pb.value.trim(), pl: f.pl.value.trim(), pr: f.pr.value.trim(),
                mt: f.mt.value.trim(), mb: f.mb.value.trim(), col_gap: f.col_gap.value.trim(), row_gap: f.row_gap.value.trim(),
                max_width: f.max_width.value.trim(), min_height: f.min_height.value.trim(), align_h: f.align_h.value,
                tablet: {
                  pt: f.tab_pt.value.trim(),
                  pb: f.tab_pb.value.trim(),
                  min_height: f.tab_mh.value.trim(),
                  align_h: f.tab_align.value
                },
                mobile: {
                  pt: f.mob_pt.value.trim(),
                  pb: f.mob_pb.value.trim(),
                  min_height: f.mob_mh.value.trim(),
                  align_h: f.mob_align.value
                }
              },
              animation: {
                preset: f.anim_preset.value,
                duration: f.anim_duration.value.trim(),
                delay: f.anim_delay.value.trim(),
                hover_scale: f.hover_scale.value.trim()
              }
            }
          }
        }, 'Section settings saved to Draft');
      };
    }

    // ---- Content Rich Text ----
    if (uiState.subtab === 'content') {
      root.querySelectorAll('.cms-rte-bar button[data-cmd]').forEach(btn => {
        btn.onclick = () => {
          const bar = btn.closest('.cms-rte-bar');
          const ed = root.querySelector(`.cms-rte-editor[data-field="${bar.dataset.for}"]`);
          if (ed) ed.focus();
          const cmd = btn.dataset.cmd;
          if (cmd === 'createLink') {
            const url = prompt('Enter destination URL (e.g. #/shop/ or https://...)');
            if (url) document.execCommand('createLink', false, url);
          } else {
            document.execCommand(cmd, false, btn.dataset.val || null);
          }
        };
      });
      root.querySelectorAll('.cms-rte-color').forEach(cp => {
        cp.onchange = () => {
          const bar = cp.closest('.cms-rte-bar');
          const ed = root.querySelector(`.cms-rte-editor[data-field="${bar.dataset.for}"]`);
          if (ed) ed.focus();
          document.execCommand('foreColor', false, cp.value);
        };
      });
      document.getElementById('cms-content-form').onsubmit = async e => {
        e.preventDefault();
        const nextContent = {};
        e.target.querySelectorAll('input[name]').forEach(inp => { nextContent[inp.name] = inp.value; });
        root.querySelectorAll('.cms-rte-editor').forEach(ed => { nextContent[ed.dataset.field] = ed.innerHTML.trim(); });
        await saveDraft(ctx, { content: nextContent }, 'Content saved to Draft');
      };
    }

    // ---- Buttons ----
    if (uiState.subtab === 'buttons') {
      const gl = document.getElementById('cms-goto-btnlinks');
      if (gl) gl.onclick = () => ctx.switchTab('buttonLinks');
      document.getElementById('cms-btn-design-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        await saveDraft(ctx, {
          buttons: {
            global: {
              font_size: f.font_size.value.trim(),
              font_weight: f.font_weight.value.trim(),
              bg_color: f.bg_color.value.trim(),
              text_color: f.text_color.value.trim(),
              hover_bg: f.hover_bg.value.trim(),
              hover_text: f.hover_text.value.trim(),
              border_width: f.border_width.value.trim(),
              border_color: f.border_color.value.trim(),
              border_radius: f.border_radius.value.trim(),
              padding: f.padding.value.trim(),
              letter_spacing: f.letter_spacing.value.trim(),
              hover_animation: f.hover_animation.value,
              shadow: f.shadow.value.trim()
            }
          }
        }, 'Button design saved to Draft');
      };
    }

    // ---- Header, Product Page & Cards ----
    if (uiState.subtab === 'headerCards') {
      const gm = document.getElementById('cms-goto-menus');
      if (gm) gm.onclick = () => ctx.switchTab('menus');
      document.getElementById('cms-header-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        await saveDraft(ctx, {
          header: {
            bg_color: f.bg_color.value.trim(),
            height: f.height.value.trim(),
            logo_height: f.logo_height.value.trim(),
            menu_font_size: f.menu_font_size.value.trim(),
            menu_font_weight: f.menu_font_weight.value.trim(),
            menu_color: f.menu_color.value.trim(),
            menu_hover_color: f.menu_hover_color.value.trim(),
            dropdown_bg: f.dropdown_bg.value.trim(),
            dropdown_text: f.dropdown_text.value.trim(),
            dropdown_border: f.dropdown_border.value.trim(),
            sticky: f.sticky.checked,
            transparent: f.transparent.checked
          }
        }, 'Header settings saved to Draft');
      };
      document.getElementById('cms-pp-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        await saveDraft(ctx, {
          product_page: {
            img_radius: f.img_radius.value.trim(),
            img_aspect: f.img_aspect.value.trim(),
            title_size: f.title_size.value.trim(),
            price_size: f.price_size.value.trim(),
            desc_size: f.desc_size.value.trim(),
            desc_line_height: f.desc_line_height.value.trim(),
            thumb_size: f.thumb_size.value.trim()
          }
        }, 'Product Page settings saved to Draft');
      };
      document.getElementById('cms-cd-form').onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        await saveDraft(ctx, {
          card_design: {
            bg_color: f.bg_color.value.trim(),
            radius: f.radius.value.trim(),
            shadow: f.shadow.value.trim(),
            img_fit: f.img_fit.value,
            title_color: f.title_color.value.trim(),
            title_size: f.title_size.value.trim(),
            price_color: f.price_color.value.trim(),
            price_size: f.price_size.value.trim()
          }
        }, 'Product Card settings saved to Draft');
      };
    }

    // ---- Custom CSS ----
    if (uiState.subtab === 'css') {
      const scSel = document.getElementById('cms-css-scope');
      scSel.onchange = () => { uiState.cssScope = scSel.value; ctx.render(); };
      const pgSel = document.getElementById('cms-css-page');
      if (pgSel) pgSel.onchange = () => { uiState.cssPage = pgSel.value; ctx.render(); };
      const secSel = document.getElementById('cms-css-sec');
      if (secSel) secSel.onchange = () => { uiState.cssSection = secSel.value; ctx.render(); };

      document.getElementById('cms-reset-css').onclick = async () => {
        if (!confirm('Clear all CMS Custom CSS rules in Draft?')) return;
        const r = await ctx.api('/api/admin/cms/reset', { method: 'POST', body: { scope: 'custom_css' } });
        ctx.state.cms.draft = r.draft;
        ctx.state.cms.has_unpublished_changes = r.has_unpublished_changes;
        ctx.state.cms.pending_changes = r.pending_changes || [];
        ctx.toast('Custom CSS cleared in Draft');
        ctx.render();
      };

      document.getElementById('cms-save-css').onclick = async () => {
        const cssVal = document.getElementById('cms-css-editor').value;
        const enabled = document.getElementById('cms-css-en').checked;
        const patch = { custom_css: { enabled } };
        if (uiState.cssScope === 'global') patch.custom_css.global = cssVal;
        else if (uiState.cssScope === 'page') patch.custom_css.pages = { [uiState.cssPage]: cssVal };
        else patch.custom_css.sections = { [uiState.cssSection]: cssVal };
        await saveDraft(ctx, patch, 'Custom CSS saved to Draft (Publish to go live)');
      };
    }

    // ---- Live Preview & Rollback ----
    if (uiState.subtab === 'preview') {
      const ps = document.getElementById('cms-prev-page');
      ps.onchange = () => { uiState.previewPage = ps.value; ctx.render(); };
      root.querySelectorAll('.cms-prev-dev').forEach(b => {
        b.onclick = () => { uiState.previewDevice = b.dataset.dev; ctx.render(); };
      });
      document.getElementById('cms-prev-refresh').onclick = () => { uiState.previewNonce = Date.now(); ctx.render(); };
      root.querySelectorAll('.cms-rollback').forEach(b => {
        b.onclick = async () => {
          if (!confirm(`Restore live website to published version v${b.dataset.v}? Current live design will be kept as a snapshot.`)) return;
          try {
            ctx.state.cms = await ctx.api(`/api/admin/cms/rollback/${b.dataset.id}`, { method: 'POST', body: {} });
            ctx.toast(`Restored live design to v${b.dataset.v}`);
            ctx.render();
          } catch (err) { ctx.toast(err.message, true); }
        };
      });
    }
  }

  window.SDJ_CMS_STUDIO = { render, bind };
})();
