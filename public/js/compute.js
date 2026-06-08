window.renderCompute = async function (container, region) {
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading compute instances…</div>';

  const [summary, instances] = await Promise.all([
    Api.get('/compute/summary', { region }),
    Api.get('/compute/instances', { region }),
  ]);

  let filtered = instances.slice();
  let searchTerm = '';
  let stateFilter = '';

  function stateBadge(state) {
    const cls = state.toLowerCase();
    return `<span class="badge badge--${cls}">${state}</span>`;
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function applyFilters() {
    filtered = instances.filter(i => {
      const matchState = !stateFilter || i.state === stateFilter;
      const matchSearch = !searchTerm || i.displayName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        i.privateIp.includes(searchTerm) || (i.publicIp || '').includes(searchTerm);
      return matchState && matchSearch;
    });
    renderTable();
  }

  function renderTable() {
    const tbody = document.getElementById('compute-tbody');
    if (!tbody) return;
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No instances match the current filters.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered.map(i => `
      <tr class="clickable" data-id="${i.id}">
        <td><span class="name-cell">${i.displayName}</span></td>
        <td>${i.shape}</td>
        <td>${i.ocpus}</td>
        <td>${i.memoryGb} GB</td>
        <td>${stateBadge(i.state)}</td>
        <td>${i.region}</td>
        <td class="mono">${i.availabilityDomain}</td>
        <td class="mono">${i.publicIp || '—'}</td>
        <td>${formatDate(i.timeCreated)}</td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr.clickable').forEach(row => {
      row.addEventListener('click', () => toggleDetail(row, instances.find(i => i.id === row.dataset.id)));
    });
  }

  let openDetailId = null;

  function toggleDetail(row, inst) {
    const existingDetail = document.getElementById('detail-' + inst.id);
    if (existingDetail) {
      existingDetail.remove();
      openDetailId = null;
      return;
    }
    document.querySelectorAll('.detail-row').forEach(el => el.remove());
    openDetailId = inst.id;

    const detailRow = document.createElement('tr');
    detailRow.className = 'detail-row';
    detailRow.id = 'detail-' + inst.id;
    detailRow.innerHTML = `
      <td colspan="9">
        <div class="detail-panel">
          <h4>Instance Details</h4>
          <div class="detail-grid">
            <div class="detail-item"><label>OCID</label><span>${inst.id}</span></div>
            <div class="detail-item"><label>Private IP</label><span>${inst.privateIp}</span></div>
            <div class="detail-item"><label>Public IP</label><span>${inst.publicIp || 'None'}</span></div>
            <div class="detail-item"><label>Image OS</label><span>${inst.imageOs}</span></div>
            <div class="detail-item"><label>Fault Domain</label><span>${inst.faultDomain}</span></div>
            <div class="detail-item"><label>Created</label><span>${formatDate(inst.timeCreated)}</span></div>
          </div>
        </div>
      </td>
    `;
    row.after(detailRow);
  }

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-icon blue">🖥️</div>
        <div class="stat-body">
          <div class="stat-value">${summary.total}</div>
          <div class="stat-label">Total Instances</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">▶️</div>
        <div class="stat-body">
          <div class="stat-value">${summary.running}</div>
          <div class="stat-label">Running</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon red">⏹️</div>
        <div class="stat-body">
          <div class="stat-value">${summary.stopped}</div>
          <div class="stat-label">Stopped</div>
        </div>
      </div>
    </div>

    <div class="section-header">
      <h2>Compute Instances</h2>
    </div>

    <div class="filter-bar">
      <select id="state-filter">
        <option value="">All States</option>
        <option value="RUNNING">Running</option>
        <option value="STOPPED">Stopped</option>
        <option value="PROVISIONING">Provisioning</option>
      </select>
      <input id="search-input" type="text" placeholder="Search by name or IP…" />
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Shape</th>
            <th>OCPUs</th>
            <th>Memory</th>
            <th>State</th>
            <th>Region</th>
            <th>AD</th>
            <th>Public IP</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody id="compute-tbody"></tbody>
      </table>
    </div>
  `;

  renderTable();

  document.getElementById('state-filter').addEventListener('change', e => {
    stateFilter = e.target.value;
    applyFilters();
  });

  document.getElementById('search-input').addEventListener('input', e => {
    searchTerm = e.target.value;
    applyFilters();
  });
};
