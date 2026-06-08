window.renderStorage = async function (container, region) {
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading object storage…</div>';

  const [summary, buckets] = await Promise.all([
    Api.get('/storage/summary', { region }),
    Api.get('/storage/buckets', { region }),
  ]);

  let filtered = buckets.slice();
  let tierFilter = '';

  function formatSize(gb) {
    if (gb >= 1000) return (gb / 1000).toFixed(2) + ' TB';
    if (gb < 1) return (gb * 1024).toFixed(0) + ' MB';
    return gb.toFixed(1) + ' GB';
  }

  function formatCount(n) {
    return n.toLocaleString();
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function tierBadge(tier) {
    const cls = tier.toLowerCase();
    return `<span class="badge badge--${cls}">${tier}</span>`;
  }

  function applyFilters() {
    filtered = tierFilter ? buckets.filter(b => b.storageTier === tierFilter) : buckets.slice();
    renderTable();
  }

  function renderTable() {
    const tbody = document.getElementById('storage-tbody');
    if (!tbody) return;
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No buckets match the current filter.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered.map(b => `
      <tr class="clickable" data-name="${b.name}">
        <td><span class="name-cell">${b.name}</span></td>
        <td class="mono">${b.namespace}</td>
        <td>${tierBadge(b.storageTier)}</td>
        <td>${formatCount(b.objectCount)}</td>
        <td>${formatSize(b.approximateSizeGb)}</td>
        <td>${b.versioning === 'Enabled'
          ? '<span class="badge badge--available">Enabled</span>'
          : '<span class="badge badge--stopped">Disabled</span>'}</td>
        <td>${b.publicAccessType === 'NoPublicAccess'
          ? '<span class="badge badge--private">Private</span>'
          : '<span class="badge badge--public">Public</span>'}</td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr.clickable').forEach(row => {
      row.addEventListener('click', () => toggleDetail(row, buckets.find(b => b.name === row.dataset.name)));
    });
  }

  function toggleDetail(row, bucket) {
    const existing = document.getElementById('detail-' + bucket.name);
    if (existing) { existing.remove(); return; }
    document.querySelectorAll('.detail-row').forEach(el => el.remove());

    const detailRow = document.createElement('tr');
    detailRow.className = 'detail-row';
    detailRow.id = 'detail-' + bucket.name;
    detailRow.innerHTML = `
      <td colspan="7">
        <div class="detail-panel">
          <h4>Bucket Details</h4>
          <div class="detail-grid">
            <div class="detail-item"><label>Compartment ID</label><span>${bucket.compartmentId}</span></div>
            <div class="detail-item"><label>Region</label><span>${bucket.region}</span></div>
            <div class="detail-item"><label>Exact Size</label><span>${bucket.approximateSizeGb.toFixed(3)} GB</span></div>
            <div class="detail-item"><label>Created</label><span>${formatDate(bucket.timeCreated)}</span></div>
          </div>
        </div>
      </td>
    `;
    row.after(detailRow);
  }

  const totalSizeTB = (summary.totalSizeGb / 1000).toFixed(2);

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-icon blue">🗄️</div>
        <div class="stat-body">
          <div class="stat-value">${summary.totalBuckets}</div>
          <div class="stat-label">Total Buckets</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon teal">💾</div>
        <div class="stat-body">
          <div class="stat-value">${totalSizeTB} TB</div>
          <div class="stat-label">Total Storage</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">📄</div>
        <div class="stat-body">
          <div class="stat-value">${summary.totalObjects.toLocaleString()}</div>
          <div class="stat-label">Total Objects</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon purple">🗂️</div>
        <div class="stat-body">
          <div class="stat-value">${summary.archiveCount}</div>
          <div class="stat-label">Archive Buckets</div>
        </div>
      </div>
    </div>

    <div class="section-header">
      <h2>Object Storage Buckets</h2>
    </div>

    <div class="filter-bar">
      <select id="tier-filter">
        <option value="">All Tiers</option>
        <option value="Standard">Standard</option>
        <option value="Archive">Archive</option>
        <option value="InfrequentAccess">Infrequent Access</option>
      </select>
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Namespace</th>
            <th>Tier</th>
            <th>Objects</th>
            <th>Size</th>
            <th>Versioning</th>
            <th>Access</th>
          </tr>
        </thead>
        <tbody id="storage-tbody"></tbody>
      </table>
    </div>
  `;

  renderTable();

  document.getElementById('tier-filter').addEventListener('change', e => {
    tierFilter = e.target.value;
    applyFilters();
  });
};
