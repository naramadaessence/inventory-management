import { db, auth } from '../supabase.js';
import { formatDate, formatCurrency, showToast, createModal, esc, dbOp, withSaving, localDay } from '../utils/helpers.js';
import { buildAmcReportSheets, isAmcParty } from '../utils/amc-report.js';
import { downloadXlsx } from '../utils/xlsx.js';

function getOrdinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export async function renderParties(body, header) {
  const isAdmin = auth.isAdmin();

  header.innerHTML = `
    <div>
      <button class="mobile-toggle" id="mobile-toggle"><i class="fas fa-bars"></i></button>
      <h1>Parties</h1>
      <div class="page-header-subtitle">Customer & client directory</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      ${isAdmin ? '<button class="btn btn-secondary" id="btn-amc-report"><i class="fas fa-file-excel"></i> AMC Report (Excel)</button>' : ''}
      <button class="btn btn-primary" id="btn-add-party"><i class="fas fa-plus"></i> Add Party</button>
    </div>
  `;
  document.getElementById('mobile-toggle')?.addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));

  const { data: parties } = await db.getAll('parties', { orderBy: ['created_at', 'desc'] });
  const { data: sales } = await db.getAll('sales');
  const { data: products } = await db.getAll('products');
  const { data: categories } = await db.getAll('categories');
  const catMap = Object.fromEntries(categories.map(c => [c.id, c]));

  // Pre-compute sales per party
  const salesByParty = {};
  sales.forEach(s => {
    if (!salesByParty[s.party_id]) salesByParty[s.party_id] = { count: 0, total: 0 };
    salesByParty[s.party_id].count++;
    salesByParty[s.party_id].total += (s.total_amount || 0);
  });

  // Unique addresses for location filter
  const addresses = [...new Set(parties.map(p => p.address).filter(Boolean))].sort();

  body.innerHTML = `
    <div style="background:var(--card);border:1px solid var(--border);border-radius:var(--radius);padding:16px;margin-bottom:20px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
        <i class="fas fa-filter" style="color:var(--primary);font-size:0.85rem;"></i>
        <strong style="font-size:0.85rem;">Filters & Sorting</strong>
        <button class="btn btn-ghost btn-sm" id="btn-clear-filters" style="margin-left:auto;font-size:0.75rem;"><i class="fas fa-times"></i> Clear All</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;">
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">Search</label>
          <div style="position:relative;">
            <i class="fas fa-search" style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--text-muted);font-size:0.75rem;"></i>
            <input class="form-input" id="pf-search" placeholder="Name, phone, address..." style="padding:8px 10px 8px 30px;font-size:0.8rem;" />
          </div>
        </div>
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">Machine Type</label>
          <select class="form-select" id="pf-machine" style="padding:8px 10px;font-size:0.8rem;">
            <option value="">All Types</option>
            <option value="purchased">Purchased</option>
            <option value="free_to_use">Free to Use</option>
            <option value="none">No Machine</option>
          </select>
        </div>
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">AMC Status</label>
          <select class="form-select" id="pf-amc" style="padding:8px 10px;font-size:0.8rem;">
            <option value="">All</option>
            <option value="active">AMC Active</option>
            <option value="inactive">No AMC</option>
          </select>
        </div>
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">Location</label>
          <select class="form-select" id="pf-location" style="padding:8px 10px;font-size:0.8rem;">
            <option value="">All Locations</option>
            ${addresses.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">Has Custom Pricing</label>
          <select class="form-select" id="pf-pricing" style="padding:8px 10px;font-size:0.8rem;">
            <option value="">All</option>
            <option value="yes">Has Custom Rates</option>
            <option value="no">Default Pricing</option>
          </select>
        </div>
        <div>
          <label style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.5px;display:block;margin-bottom:4px;">Sort By</label>
          <select class="form-select" id="pf-sort" style="padding:8px 10px;font-size:0.8rem;">
            <option value="name_asc">Name: A → Z</option>
            <option value="name_desc">Name: Z → A</option>
            <option value="sales_desc">Sales: High → Low</option>
            <option value="sales_asc">Sales: Low → High</option>
            <option value="amc_desc">AMC Rate: High → Low</option>
            <option value="amc_asc">AMC Rate: Low → High</option>
            <option value="amc_day_asc">AMC Day: 1st → 31st</option>
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
          </select>
        </div>
      </div>
    </div>
    <div id="party-results-info" style="font-size:0.8rem;color:var(--text-muted);margin-bottom:10px;"></div>
    <div id="party-table-container"></div>
  `;

  function renderRow(p) {
    const ps = salesByParty[p.id] || { count: 0, total: 0 };
    const today = new Date().getDate();
    const isToday = p.amc_active && p.amc_day === today;
    const catRates = p.custom_category_rates || {};
    const rateEntries = Object.entries(catRates);
    return `<tr style="${isToday ? 'background:var(--primary-soft);' : ''}">
      <td><strong>${esc(p.name)}</strong>${p.notes ? `<br><small style="color:var(--text-muted);">${esc(p.notes)}</small>` : ''}${p.address ? `<br><small style="color:var(--text-muted);"><i class="fas fa-map-marker-alt" style="font-size:0.65rem;"></i> ${esc(p.address)}</small>` : ''}</td>
      <td>${esc(p.phone || '—')}</td>
      <td>${(() => {
        const mc = p.machine_counts || {};
        const entries = Object.entries(mc).filter(([,v]) => v > 0);
        if (entries.length === 0 && (!p.machine_type || p.machine_type === 'none')) return '<span style="color:var(--text-muted);">—</span>';
        const typeColor = p.machine_type === 'purchased' ? 'green' : p.machine_type === 'free_to_use' ? 'blue' : 'gray';
        const typeIcon = p.machine_type === 'purchased' ? 'fa-shopping-cart' : 'fa-handshake';
        const typeLabel = p.machine_type === 'purchased' ? 'Purchased' : p.machine_type === 'free_to_use' ? 'Free to Use' : '';
        if (entries.length > 0) {
          return entries.map(([cid, qty]) => {
            const cat = catMap[parseInt(cid)];
            return `<div style="font-size:0.75rem;"><span class="badge-status ${typeColor}"><i class="fas ${typeIcon}" style="font-size:0.6rem;"></i> ${qty}× ${esc(cat?.name || '?')}</span></div>`;
          }).join('');
        }
        return `<span class="badge-status ${typeColor}"><i class="fas ${typeIcon}" style="font-size:0.65rem;"></i> ${typeLabel}</span>`;
      })()}</td>
      <td style="font-weight:700;color:var(--primary);">${p.amc_rate ? '₹' + Number(p.amc_rate).toLocaleString('en-IN') + '/mo' : '<span style="color:var(--text-muted);">—</span>'}</td>
      <td>${p.amc_active
        ? `<span class="badge-status ${isToday ? 'green' : 'blue'}">${isToday ? '📍 TODAY' : getOrdinal(p.amc_day) + ' of month'}</span>`
        : '<span style="color:var(--text-muted);">—</span>'
      }</td>
      <td>${rateEntries.length > 0
        ? rateEntries.map(([cid, rate]) => {
            const cat = catMap[parseInt(cid)];
            return `<div style="font-size:0.75rem;"><strong>${esc(cat?.name || '?')}</strong>: ₹${Number(rate).toLocaleString('en-IN')}</div>`;
          }).join('')
        : '<span style="color:var(--text-muted);">Default</span>'
      }</td>
      <td style="font-weight:600;">₹${ps.total.toLocaleString('en-IN')} (${ps.count})</td>
      <td>${isAdmin ? `<button class="btn btn-sm btn-ghost edit-party-btn" data-id="${p.id}"><i class="fas fa-pen"></i></button>` : ''}</td>
    </tr>`;
  }

  function applyFilters() {
    const search = (document.getElementById('pf-search').value || '').toLowerCase();
    const machineFilter = document.getElementById('pf-machine').value;
    const amcFilter = document.getElementById('pf-amc').value;
    const locationFilter = document.getElementById('pf-location').value;
    const pricingFilter = document.getElementById('pf-pricing').value;
    const sortVal = document.getElementById('pf-sort').value;

    let filtered = parties.filter(p => {
      if (search) {
        const haystack = [p.name, p.phone, p.address, p.notes].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      if (machineFilter && (p.machine_type || 'none') !== machineFilter) return false;
      if (amcFilter === 'active' && !p.amc_active) return false;
      if (amcFilter === 'inactive' && p.amc_active) return false;
      if (locationFilter && p.address !== locationFilter) return false;
      if (pricingFilter === 'yes' && (!p.custom_category_rates || Object.keys(p.custom_category_rates).length === 0)) return false;
      if (pricingFilter === 'no' && p.custom_category_rates && Object.keys(p.custom_category_rates).length > 0) return false;
      return true;
    });

    filtered.sort((a, b) => {
      const sA = salesByParty[a.id] || { total: 0 };
      const sB = salesByParty[b.id] || { total: 0 };
      switch (sortVal) {
        case 'name_asc': return (a.name || '').localeCompare(b.name || '');
        case 'name_desc': return (b.name || '').localeCompare(a.name || '');
        case 'sales_desc': return sB.total - sA.total;
        case 'sales_asc': return sA.total - sB.total;
        case 'amc_desc': return (Number(b.amc_rate) || 0) - (Number(a.amc_rate) || 0);
        case 'amc_asc': return (Number(a.amc_rate) || 0) - (Number(b.amc_rate) || 0);
        case 'amc_day_asc': return (a.amc_day || 99) - (b.amc_day || 99);
        case 'newest': return (b.created_at || '').localeCompare(a.created_at || '');
        case 'oldest': return (a.created_at || '').localeCompare(b.created_at || '');
        default: return 0;
      }
    });

    const info = document.getElementById('party-results-info');
    info.textContent = filtered.length === parties.length
      ? `Showing all ${parties.length} parties`
      : `Showing ${filtered.length} of ${parties.length} parties`;

    const container = document.getElementById('party-table-container');
    if (filtered.length === 0) {
      container.innerHTML = '<div class="empty-state"><i class="fas fa-search"></i><h3>No parties match</h3><p>Try changing your filters.</p></div>';
      return;
    }
    container.innerHTML = `
      <div class="table-wrapper"><table class="data-table">
        <thead><tr><th>Name</th><th>Phone</th><th>Machine</th><th>AMC Rate</th><th>AMC Refill</th><th>Category Pricing</th><th>Total Sales</th><th>Actions</th></tr></thead>
        <tbody>${filtered.map(renderRow).join('')}</tbody>
      </table></div>
    `;

    container.querySelectorAll('.edit-party-btn').forEach(el => {
      el.addEventListener('click', () => openPartyModal(parties.find(p => p.id == el.dataset.id), body, header, products, categories));
    });
  }

  // Bind filter events
  ['pf-search', 'pf-machine', 'pf-amc', 'pf-location', 'pf-pricing', 'pf-sort'].forEach(id => {
    document.getElementById(id).addEventListener(id === 'pf-search' ? 'input' : 'change', applyFilters);
  });

  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    document.getElementById('pf-search').value = '';
    document.getElementById('pf-machine').value = '';
    document.getElementById('pf-amc').value = '';
    document.getElementById('pf-location').value = '';
    document.getElementById('pf-pricing').value = '';
    document.getElementById('pf-sort').value = 'name_asc';
    applyFilters();
  });

  document.getElementById('btn-add-party').addEventListener('click', () => openPartyModal(null, body, header, products, categories));

  document.getElementById('btn-amc-report')?.addEventListener('click', (e) => withSaving(e.currentTarget, async () => {
    // Fresh, untruncated data: the page's own `sales` list comes from getAll.
    const [salesRes, itemsRes, completionsRes, profilesRes] = await Promise.all([
      db.fetchAllPaged('sales'),
      db.fetchAllPaged('sale_items'),
      db.fetchAllPaged('refill_completions'),
      db.getAll('profiles'),
    ]);
    const failed = [salesRes, itemsRes, completionsRes, profilesRes].find(r => r.error);
    if (failed) { showToast('Could not load AMC data: ' + (failed.error.message || 'unknown error'), 'error'); return; }
    if (!parties.some(isAmcParty)) { showToast('No parties have AMC set up yet', 'warning'); return; }
    const sheets = buildAmcReportSheets({
      parties, products, categories,
      sales: salesRes.data, saleItems: itemsRes.data,
      completions: completionsRes.data, profiles: profilesRes.data,
    });
    downloadXlsx(sheets, `amc_report_${localDay(new Date())}.xlsx`);
  }));

  // Initial render
  applyFilters();
}

function openPartyModal(party, body, header, products, categories) {
  const isEdit = !!party;
  const isAdminUser = auth.isAdmin();
  const catRates = party?.custom_category_rates || {};

  if (!isAdminUser && isEdit) { showToast('Contact admin to edit party details', 'error'); return; }

  const basicFields = `
    <div class="form-group">
      <label class="form-label">Party Name *</label>
      <input class="form-input" id="party-name" value="${esc(party?.name || '')}" required maxlength="200" />
    </div>
    <div class="form-row">
      <div class="form-group">
        <label class="form-label">Phone</label>
        <input class="form-input" id="party-phone" value="${esc(party?.phone || '')}" maxlength="15" />
      </div>
      <div class="form-group">
        <label class="form-label">Address</label>
        <input class="form-input" id="party-address" value="${esc(party?.address || '')}" maxlength="300" />
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Notes</label>
      <textarea class="form-textarea" id="party-notes" maxlength="500">${esc(party?.notes || '')}</textarea>
    </div>
  `;

  const adminFields = isAdminUser ? `
    <div style="background:var(--bg-secondary);border-radius:8px;padding:14px 16px;margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
        <i class="fas fa-cogs" style="color:var(--green);"></i>
        <strong style="font-size:0.9rem;">Machine Type</strong>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <label style="display:flex;align-items:center;gap:6px;padding:10px 16px;border-radius:var(--radius);border:2px solid var(--border);cursor:pointer;flex:1;min-width:140px;" class="machine-opt" data-val="none">
          <input type="radio" name="machine-type" value="none" ${!party?.machine_type || party?.machine_type === 'none' ? 'checked' : ''} style="accent-color:var(--text-muted);" />
          <div><strong style="font-size:0.85rem;">No Machine</strong><div style="font-size:0.7rem;color:var(--text-muted);">Only refills / oils</div></div>
        </label>
        <label style="display:flex;align-items:center;gap:6px;padding:10px 16px;border-radius:var(--radius);border:2px solid var(--border);cursor:pointer;flex:1;min-width:140px;" class="machine-opt" data-val="purchased">
          <input type="radio" name="machine-type" value="purchased" ${party?.machine_type === 'purchased' ? 'checked' : ''} style="accent-color:var(--green);" />
          <div><strong style="font-size:0.85rem;color:var(--green);"><i class="fas fa-shopping-cart"></i> Purchased</strong><div style="font-size:0.7rem;color:var(--text-muted);">Machine bought outright</div></div>
        </label>
        <label style="display:flex;align-items:center;gap:6px;padding:10px 16px;border-radius:var(--radius);border:2px solid var(--border);cursor:pointer;flex:1;min-width:140px;" class="machine-opt" data-val="free_to_use">
          <input type="radio" name="machine-type" value="free_to_use" ${party?.machine_type === 'free_to_use' ? 'checked' : ''} style="accent-color:var(--blue);" />
          <div><strong style="font-size:0.85rem;color:var(--blue);"><i class="fas fa-handshake"></i> Free to Use</strong><div style="font-size:0.7rem;color:var(--text-muted);">Monthly visits required</div></div>
        </label>
      </div>
    </div>

    <div style="background:var(--bg-secondary);border-radius:8px;padding:14px 16px;margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
        <i class="fas fa-indian-rupee-sign" style="color:var(--primary);"></i>
        <strong style="font-size:0.9rem;">AMC Pricing & Schedule</strong>
      </div>
      <div class="form-group">
        <label class="form-label">Fixed Monthly AMC Rate (₹)</label>
        <input class="form-input" type="number" id="party-amc-rate" min="0" step="1" value="${party?.amc_rate || ''}" placeholder="E.g. 2500" />
      </div>
      <div class="form-row">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Enable AMC</label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
            <input type="checkbox" id="party-amc-active" ${party?.amc_active ? 'checked' : ''} style="width:18px;height:18px;accent-color:var(--primary);" />
            <span style="font-size:0.85rem;">Monthly refill reminders</span>
          </label>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label">Refill Day of Month</label>
          <select class="form-select" id="party-amc-day">
            ${Array.from({length: 31}, (_, i) => i + 1).map(d =>
              `<option value="${d}" ${party?.amc_day === d ? 'selected' : ''}>${getOrdinal(d)}</option>`
            ).join('')}
          </select>
        </div>
      </div>
    </div>

    <div style="background:var(--bg-secondary);border-radius:8px;padding:14px 16px;margin-bottom:16px;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
        <i class="fas fa-tags" style="color:var(--blue);"></i>
        <strong style="font-size:0.9rem;">Category-wise Fixed Rates</strong>
      </div>
      <p style="font-size:0.75rem;color:var(--text-muted);margin:0 0 12px;">Set a fixed price per category. Any product in that category will auto-use this rate for this party.</p>
      ${categories.map(c => {
        const hasRate = catRates[String(c.id)] !== undefined && catRates[String(c.id)] !== null;
        const machineCounts = party?.machine_counts || {};
        const machineQty = machineCounts[String(c.id)] || '';
        return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);">
          <label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;">
            <input type="checkbox" class="cat-toggle" data-cid="${c.id}" ${hasRate ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary);" />
            <div>
              <strong style="font-size:0.85rem;">${esc(c.name)}</strong>
              <div style="font-size:0.7rem;color:var(--text-muted);">${c.type === 'liquid' ? 'Oils (₹/kg)' : 'Units (₹/pc)'}</div>
            </div>
          </label>
          <input class="form-input machine-qty-input" data-cid="${c.id}" type="number" min="0" max="100" step="1"
            value="${machineQty}" placeholder="Qty"
            style="width:65px;padding:6px 8px;font-size:0.8rem;text-align:center;font-weight:700;" />
          <input class="form-input cat-rate-input" data-cid="${c.id}" type="number" min="0" step="1"
            value="${hasRate ? catRates[String(c.id)] : ''}" placeholder="₹ rate"
            style="width:110px;padding:6px 8px;font-size:0.8rem;${hasRate ? 'border-color:var(--primary);background:var(--primary-soft);' : 'opacity:0.4;'}"
            ${hasRate ? '' : 'disabled'} />
        </div>`;
      }).join('')}
    </div>
  ` : '';

  const content = basicFields + adminFields;
  const footer = `<button class="btn btn-secondary" id="party-cancel">Cancel</button><button class="btn btn-primary" id="party-save"><i class="fas fa-save"></i> ${isEdit ? 'Update' : 'Create'}</button>`;
  const { close } = createModal(isEdit ? 'Edit Party' : 'Add Party', content, { footer });

  if (isAdminUser) {
    document.querySelectorAll('.cat-toggle').forEach(cb => {
      cb.addEventListener('change', () => {
        const input = document.querySelector(`.cat-rate-input[data-cid="${cb.dataset.cid}"]`);
        if (cb.checked) {
          input.disabled = false; input.style.opacity = '1';
          input.style.borderColor = 'var(--primary)'; input.style.background = 'var(--primary-soft)'; input.focus();
        } else {
          input.disabled = true; input.value = '';
          input.style.opacity = '0.4'; input.style.borderColor = ''; input.style.background = '';
        }
      });
    });
  }

  document.getElementById('party-cancel').onclick = close;
  document.getElementById('party-save').onclick = (e) => withSaving(e.currentTarget, async () => {
    const name = document.getElementById('party-name').value.trim();
    if (!name || name.length < 2) { showToast('Name is required', 'error'); return; }

    const record = {
      name,
      phone: document.getElementById('party-phone').value.trim(),
      address: document.getElementById('party-address').value.trim(),
      notes: document.getElementById('party-notes').value.trim(),
    };

    if (isAdminUser) {
      const amcActive = document.getElementById('party-amc-active').checked;
      const amcDay = parseInt(document.getElementById('party-amc-day').value);
      const amcRate = parseFloat(document.getElementById('party-amc-rate').value) || null;

      const customCategoryRates = {};
      document.querySelectorAll('.cat-rate-input').forEach(input => {
        const cb = document.querySelector(`.cat-toggle[data-cid="${input.dataset.cid}"]`);
        if (cb?.checked) {
          const val = parseFloat(input.value);
          if (!isNaN(val) && val >= 0) { customCategoryRates[input.dataset.cid] = val; }
        }
      });

      const machineType = document.querySelector('input[name="machine-type"]:checked')?.value || 'none';
      const machineCounts = {};
      document.querySelectorAll('.machine-qty-input').forEach(input => {
        const val = parseInt(input.value);
        if (!isNaN(val) && val > 0) { machineCounts[input.dataset.cid] = val; }
      });

      record.machine_type = machineType;
      record.machine_counts = Object.keys(machineCounts).length > 0 ? machineCounts : null;
      record.amc_active = amcActive;
      record.amc_day = amcActive ? amcDay : null;
      record.amc_rate = amcRate;
      record.custom_category_rates = Object.keys(customCategoryRates).length > 0 ? customCategoryRates : null;
    }

    const result = isEdit
      ? await dbOp(db.update('parties', party.id, record), 'Failed to update party')
      : await dbOp(db.insert('parties', record), 'Failed to add party');
    if (!result) return;
    showToast(isEdit ? 'Party updated' : 'Party added', 'success');
    close();
    renderParties(body, header);
  });
}
