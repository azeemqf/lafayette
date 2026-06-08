window.renderBilling = async function (container) {
  container.innerHTML = '<div class="loading"><div class="spinner"></div> Loading billing data…</div>';

  const [summary, daily, services] = await Promise.all([
    Api.get('/billing/summary'),
    Api.get('/billing/daily'),
    Api.get('/billing/services'),
  ]);

  const pct = Math.round((summary.currentMonthActual / summary.budgetLimit) * 100);
  const barClass = pct >= 80 ? 'red' : pct >= 60 ? 'amber' : 'green';
  const mtdChange = summary.currentMonthActual - summary.lastMonthActual;
  const mtdChangeSign = mtdChange >= 0 ? '+' : '';
  const forecastDiff = summary.currentMonthForecast - summary.lastMonthActual;
  const forecastSign = forecastDiff >= 0 ? '+' : '';

  const chartColors = {
    compute: { border: '#C74634', bg: 'rgba(199,70,52,.15)' },
    storage: { border: '#3182CE', bg: 'rgba(49,130,206,.15)' },
    network: { border: '#38A169', bg: 'rgba(56,161,105,.15)' },
    other:   { border: '#D69E2E', bg: 'rgba(214,158,46,.15)' },
  };

  const donutColors = ['#C74634','#3182CE','#38A169','#805AD5','#D69E2E'];

  const serviceRows = services.map((s, i) => `
    <tr>
      <td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${donutColors[i % donutColors.length]};margin-right:8px;"></span>${s.service}</td>
      <td style="text-align:right;font-weight:600;">$${s.amount.toFixed(2)}</td>
      <td style="text-align:right;color:var(--text-secondary);">${((s.amount / summary.currentMonthActual) * 100).toFixed(1)}%</td>
    </tr>
  `).join('');

  container.innerHTML = `
    <div class="stat-grid">
      <div class="stat-card">
        <div class="stat-icon oci">💳</div>
        <div class="stat-body">
          <div class="stat-value">$${summary.currentMonthActual.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div class="stat-label">MTD Actual (${summary.currency})</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon amber">📈</div>
        <div class="stat-body">
          <div class="stat-value">$${summary.currentMonthForecast.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div class="stat-label">Month Forecast <span style="font-size:11px;color:${forecastDiff>=0?'var(--red)':'var(--green)'}">(${forecastSign}$${Math.abs(forecastDiff).toFixed(2)} vs last mo)</span></div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon gray">📅</div>
        <div class="stat-body">
          <div class="stat-value">$${summary.lastMonthActual.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div class="stat-label">Last Month Actual</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon ${barClass}">🎯</div>
        <div class="stat-body">
          <div class="stat-value">${pct}%</div>
          <div class="stat-label">Budget Used ($${summary.budgetLimit.toLocaleString()} limit)</div>
        </div>
      </div>
    </div>

    <div class="budget-card">
      <h3>Monthly Budget — $${summary.currentMonthActual.toLocaleString('en-US',{minimumFractionDigits:2})} of $${summary.budgetLimit.toLocaleString()} (${pct}%)</h3>
      <div class="budget-meta">
        <span>Alert threshold: ${summary.budgetAlert}%</span>
        <span>Remaining: $${(summary.budgetLimit - summary.currentMonthActual).toLocaleString('en-US',{minimumFractionDigits:2})}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${barClass}" style="width:${Math.min(pct,100)}%"></div>
      </div>
    </div>

    <div class="charts-row">
      <div class="chart-card">
        <h3>Daily Cost Breakdown (Last 30 Days)</h3>
        <div class="chart-wrap"><canvas id="line-chart"></canvas></div>
      </div>
      <div class="chart-card">
        <h3>Cost by Service — This Month</h3>
        <div class="chart-wrap"><canvas id="donut-chart"></canvas></div>
        <div style="margin-top:12px;">
          <table class="data-table" style="font-size:12px;">
            <thead><tr><th>Service</th><th style="text-align:right">Amount</th><th style="text-align:right">Share</th></tr></thead>
            <tbody>${serviceRows}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  // Line chart
  if (window._lineChart) { window._lineChart.destroy(); }
  const lineCtx = document.getElementById('line-chart').getContext('2d');
  window._lineChart = new Chart(lineCtx, {
    type: 'line',
    data: {
      labels: daily.map(d => d.date.slice(5)),
      datasets: [
        { label: 'Compute',  data: daily.map(d => +d.compute.toFixed(2)),  borderColor: chartColors.compute.border, backgroundColor: chartColors.compute.bg, fill: true, tension: .3, pointRadius: 0 },
        { label: 'Storage',  data: daily.map(d => +d.storage.toFixed(2)),  borderColor: chartColors.storage.border, backgroundColor: chartColors.storage.bg, fill: true, tension: .3, pointRadius: 0 },
        { label: 'Network',  data: daily.map(d => +d.network.toFixed(2)),  borderColor: chartColors.network.border, backgroundColor: chartColors.network.bg, fill: true, tension: .3, pointRadius: 0 },
        { label: 'Other',    data: daily.map(d => +d.other.toFixed(2)),    borderColor: chartColors.other.border,   backgroundColor: chartColors.other.bg,   fill: true, tension: .3, pointRadius: 0 },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', labels: { usePointStyle: true, pointStyle: 'circle', padding: 16, font: { size: 12 } } },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: $${ctx.raw.toFixed(2)}`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 10, font: { size: 11 } } },
        y: {
          stacked: true,
          grid: { color: '#f0f4f9' },
          ticks: { callback: v => '$' + v, font: { size: 11 } },
        },
      },
    },
  });

  // Donut chart
  if (window._donutChart) { window._donutChart.destroy(); }
  const donutCtx = document.getElementById('donut-chart').getContext('2d');
  window._donutChart = new Chart(donutCtx, {
    type: 'doughnut',
    data: {
      labels: services.map(s => s.service),
      datasets: [{
        data: services.map(s => s.amount),
        backgroundColor: donutColors,
        borderWidth: 2,
        borderColor: '#fff',
        hoverOffset: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '65%',
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => ` ${ctx.label}: $${ctx.raw.toFixed(2)}` } },
      },
    },
  });
};
