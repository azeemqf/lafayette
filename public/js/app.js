(function () {
  'use strict';

  const sections = ['overview', 'compute', 'storage', 'networking', 'billing'];
  let currentSection = 'overview';
  let currentRegion = '';

  function getRegion() {
    const sel = document.getElementById('region-select');
    return sel ? sel.value : '';
  }

  async function renderOverview(container) {
    container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading overview…</div>';

    const [computeSummary, storageSummary, networkSummary, billingSummary] = await Promise.all([
      Api.get('/compute/summary'),
      Api.get('/storage/summary'),
      Api.get('/networking/summary'),
      Api.get('/billing/summary'),
    ]);

    const pct = Math.round((billingSummary.currentMonthActual / billingSummary.budgetLimit) * 100);

    function formatSize(gb) {
      if (gb >= 1000) return (gb / 1000).toFixed(2) + ' TB';
      return gb.toFixed(0) + ' GB';
    }

    const recentInstances = await Api.get('/compute/instances');
    const recentBuckets = await Api.get('/storage/buckets');

    const instanceRows = recentInstances.slice(0, 5).map(i => {
      const cls = i.state.toLowerCase();
      return `<tr>
        <td>${i.displayName}</td>
        <td><span class="badge badge--${cls}">${i.state}</span></td>
        <td>${i.region}</td>
      </tr>`;
    }).join('');

    const bucketRows = recentBuckets.slice(0, 5).map(b => `<tr>
      <td>${b.name}</td>
      <td>${(b.approximateSizeGb / 1000).toFixed(2)} TB</td>
      <td>${b.objectCount.toLocaleString()}</td>
    </tr>`).join('');

    container.innerHTML = `
      <div class="section-header">
        <h2>Overview</h2>
        <p>Lafayette Technology LLC — OCI Infrastructure at a glance</p>
      </div>

      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-icon green">▶️</div>
          <div class="stat-body">
            <div class="stat-value">${computeSummary.running}</div>
            <div class="stat-label">Running Instances</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon red">⏹️</div>
          <div class="stat-body">
            <div class="stat-value">${computeSummary.stopped}</div>
            <div class="stat-label">Stopped Instances</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon teal">💾</div>
          <div class="stat-body">
            <div class="stat-value">${formatSize(storageSummary.totalSizeGb)}</div>
            <div class="stat-label">Total Storage</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon blue">🗄️</div>
          <div class="stat-body">
            <div class="stat-value">${storageSummary.totalBuckets}</div>
            <div class="stat-label">Storage Buckets</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon purple">🌐</div>
          <div class="stat-body">
            <div class="stat-value">${networkSummary.vcnCount}</div>
            <div class="stat-label">VCNs</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon gray">🔲</div>
          <div class="stat-body">
            <div class="stat-value">${networkSummary.subnetCount}</div>
            <div class="stat-label">Subnets</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon oci">💳</div>
          <div class="stat-body">
            <div class="stat-value">$${billingSummary.currentMonthActual.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
            <div class="stat-label">MTD Spend</div>
          </div>
        </div>
        <div class="stat-card">
          <div class="stat-icon amber">📈</div>
          <div class="stat-body">
            <div class="stat-value">$${billingSummary.currentMonthForecast.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
            <div class="stat-label">Month Forecast</div>
          </div>
        </div>
      </div>

      <div class="overview-grid">
        <div class="overview-card">
          <div class="overview-card-header">
            <h3>Recent Compute Instances</h3>
            <a href="#" onclick="navigate('compute');return false;">View all →</a>
          </div>
          <table class="data-table">
            <thead><tr><th>Name</th><th>State</th><th>Region</th></tr></thead>
            <tbody>${instanceRows}</tbody>
          </table>
        </div>
        <div class="overview-card">
          <div class="overview-card-header">
            <h3>Object Storage Buckets</h3>
            <a href="#" onclick="navigate('storage');return false;">View all →</a>
          </div>
          <table class="data-table">
            <thead><tr><th>Name</th><th>Size</th><th>Objects</th></tr></thead>
            <tbody>${bucketRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  async function navigate(section) {
    currentSection = section;
    sections.forEach(s => {
      const el = document.querySelector(`[data-section="${s}"]`);
      if (el) el.classList.toggle('active', s === section);
    });

    const title = document.getElementById('section-title');
    if (title) {
      const labels = { overview: 'Overview', compute: 'Compute', storage: 'Object Storage', networking: 'Networking', billing: 'Billing' };
      title.textContent = labels[section] || section;
    }

    const container = document.getElementById('section-container');
    container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading…</div>';

    const region = getRegion();
    currentRegion = region;

    try {
      if (section === 'overview') await renderOverview(container);
      else if (section === 'compute') await renderCompute(container, region);
      else if (section === 'storage') await renderStorage(container, region);
      else if (section === 'networking') await renderNetworking(container, region);
      else if (section === 'billing') await renderBilling(container);
    } catch (err) {
      container.innerHTML = `<div class="empty-state" style="color:var(--red)">⚠️ Failed to load: ${err.message}</div>`;
    }
  }

  window.navigate = navigate;

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-section]').forEach(el => {
      el.addEventListener('click', e => {
        e.preventDefault();
        navigate(el.dataset.section);
      });
    });

    document.getElementById('region-select').addEventListener('change', () => {
      navigate(currentSection);
    });

    document.getElementById('btn-refresh').addEventListener('click', () => {
      navigate(currentSection);
    });

    navigate('overview');
  });
})();
