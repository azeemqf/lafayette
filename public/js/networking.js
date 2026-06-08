window.renderNetworking = async function (container, region) {
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading networking resources…</div>';

  const [summary, vcns, subnets] = await Promise.all([
    Api.get('/networking/summary', { region }),
    Api.get('/networking/vcns', { region }),
    Api.get('/networking/subnets', { region }),
  ]);

  function stateBadge(state) {
    const cls = state.toLowerCase();
    return `<span class="badge badge--${cls}">${state}</span>`;
  }

  function subnetTypeBadge(prohibit) {
    return prohibit
      ? '<span class="badge badge--private">Private</span>'
      : '<span class="badge badge--public">Public</span>';
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  const vcnCards = vcns.map(vcn => {
    const vcnSubnets = subnets.filter(s => s.vcnId === vcn.id);
    const subnetRows = vcnSubnets.map(s => `
      <tr>
        <td>${s.displayName}</td>
        <td class="mono">${s.cidrBlock}</td>
        <td>${s.availabilityDomain}</td>
        <td>${subnetTypeBadge(s.prohibitPublicIpOnVnic)}</td>
        <td>${stateBadge(s.state)}</td>
      </tr>
    `).join('');

    return `
      <div class="vcn-card">
        <div class="vcn-card-header" onclick="this.parentElement.querySelector('.chevron').classList.toggle('open');
             this.parentElement.querySelector('.vcn-subnets').classList.toggle('open');">
          <div>
            <div class="vcn-card-title">${vcn.displayName}</div>
            <div class="vcn-card-cidr">${vcn.cidrBlock}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${stateBadge(vcn.state)}
            <span class="chevron">▶</span>
          </div>
        </div>
        <div class="vcn-card-meta">
          <span>Region: <strong>${vcn.region}</strong></span>
          <span>DNS: <strong>${vcn.dnsLabel}</strong></span>
          <span>Subnets: <strong>${vcn.subnetCount}</strong></span>
          <span>Created: <strong>${formatDate(vcn.timeCreated)}</strong></span>
        </div>
        <div class="vcn-subnets">
          <table>
            <thead>
              <tr>
                <th>Subnet Name</th>
                <th>CIDR</th>
                <th>AD</th>
                <th>Type</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>${subnetRows || '<tr><td colspan="5" style="padding:12px;color:#718096;text-align:center">No subnets</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');

  const allSubnetRows = subnets.map(s => {
    const vcn = vcns.find(v => v.id === s.vcnId);
    return `
      <tr>
        <td><span class="name-cell">${s.displayName}</span></td>
        <td>${vcn ? vcn.displayName : '—'}</td>
        <td class="mono">${s.cidrBlock}</td>
        <td>${s.availabilityDomain}</td>
        <td>${subnetTypeBadge(s.prohibitPublicIpOnVnic)}</td>
        <td>${stateBadge(s.state)}</td>
        <td>${s.region}</td>
      </tr>
    `;
  }).join('');

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-icon blue">🌐</div>
        <div class="stat-body">
          <div class="stat-value">${summary.vcnCount}</div>
          <div class="stat-label">Virtual Cloud Networks</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon teal">🔲</div>
        <div class="stat-body">
          <div class="stat-value">${summary.subnetCount}</div>
          <div class="stat-label">Total Subnets</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">📡</div>
        <div class="stat-body">
          <div class="stat-value">${summary.publicSubnets}</div>
          <div class="stat-label">Public Subnets</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon purple">🔒</div>
        <div class="stat-body">
          <div class="stat-value">${summary.privateSubnets}</div>
          <div class="stat-label">Private Subnets</div>
        </div>
      </div>
    </div>

    <div class="section-header">
      <h2>Virtual Cloud Networks</h2>
    </div>

    <div class="vcn-grid">${vcnCards || '<p class="empty-state">No VCNs found.</p>'}</div>

    <div class="section-header">
      <h2>All Subnets</h2>
    </div>

    <div class="table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>VCN</th>
            <th>CIDR</th>
            <th>AD</th>
            <th>Type</th>
            <th>State</th>
            <th>Region</th>
          </tr>
        </thead>
        <tbody>${allSubnetRows || '<tr><td colspan="7" class="empty-state">No subnets found.</td></tr>'}</tbody>
      </table>
    </div>
  `;
};
