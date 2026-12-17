/**
 * DrainPulse Web Application Controller
 * Manages navigation, real-time telemetry polling, Chart.js instances,
 * 2D simulation controls, historical replay, experiments, alerts, and settings.
 */

const VIEW_TITLES = {
  'dashboard': 'Dashboard',
  'live-monitoring': 'Live Monitoring',
  'hydraulic-analysis': 'Hydraulic Analysis & Fingerprinting',
  'system-diagnosis': 'Intelligent System Diagnosis',
  'capacity-analysis': 'Remaining Capacity Estimation',
  'baseline-learning': 'Adaptive Baseline Learning',
  'anomaly-detection': 'Anomaly Detection',
  'predictive-warnings': 'Predictive Warnings',
  'simulation-2d': '2D Live Drainage Simulation',
  'historical-replay': 'Historical Event Replay',
  'experiment-lab': 'Experiment Lab',
  'history-analytics': 'History & Analytics',
  'alerts-warnings': 'Alerts & Warnings',
  'export-data': 'Export Research Data',
  'settings': 'System Settings',
};

let latestSnapshot = null;
let charts = {};
let simRenderer = null;
let replayRenderer = null;
let replayPlaying = false;
let replayTick = 0;

function switchView(viewId) {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });
  document.querySelectorAll('.view').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewId}`);
  });
  document.getElementById('pageTitle').textContent = VIEW_TITLES[viewId] || 'DrainPulse';
  document.getElementById('sidebar').classList.remove('open');
}

function initNavigation() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('menuToggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
  });
}

function initCharts() {
  Chart.defaults.color = '#94a3b8';
  Chart.defaults.borderColor = 'rgba(148, 163, 184, 0.1)';
  Chart.defaults.font.family = "'Inter', sans-serif";

  const lineOpts = (yLabel) => ({
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { labels: { boxWidth: 12, usePointStyle: true } } },
    scales: {
      x: { ticks: { maxTicksLimit: 8 } },
      y: { beginAtZero: true, title: { display: true, text: yLabel } },
    },
  });

  charts.dashTelemetry = new Chart(document.getElementById('dashTelemetryChart'), {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Upstream (cm)', data: [], borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,0.12)', fill: true, tension: 0.35, pointRadius: 0 },
        { label: 'Downstream (cm)', data: [], borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.06)', fill: false, tension: 0.35, pointRadius: 0 },
      ],
    },
    options: lineOpts('Water Level (cm)'),
  });

  const radarOpts = {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    scales: {
      r: {
        min: 0,
        max: 1,
        grid: { color: 'rgba(148,163,184,0.15)' },
        angleLines: { color: 'rgba(148,163,184,0.15)' },
        pointLabels: { color: '#cbd5e1', font: { size: 11 } },
        ticks: { display: false },
      },
    },
  };

  charts.dashRadar = new Chart(document.getElementById('dashRadarChart'), {
    type: 'radar',
    data: {
      labels: [],
      datasets: [
        { label: 'Current Fingerprint', data: [], borderColor: '#06b6d4', backgroundColor: 'rgba(6,182,212,0.22)', pointRadius: 3 },
        { label: 'Learned Baseline', data: [], borderColor: '#64748b', backgroundColor: 'rgba(100,116,139,0.12)', borderDash: [4, 4], pointRadius: 2 },
      ],
    },
    options: radarOpts,
  });

  charts.haRadar = new Chart(document.getElementById('haRadarChart'), {
    type: 'radar',
    data: {
      labels: [],
      datasets: [
        { label: 'Current Fingerprint', data: [], borderColor: '#38bdf8', backgroundColor: 'rgba(56,189,248,0.24)', pointRadius: 3 },
        { label: 'Learned Baseline', data: [], borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,0.1)', borderDash: [4, 4], pointRadius: 2 },
      ],
    },
    options: radarOpts,
  });

  charts.liveLevel = new Chart(document.getElementById('liveLevelChart'), {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Upstream (cm)', data: [], borderColor: '#38bdf8', tension: 0.3, pointRadius: 0 },
        { label: 'Downstream (cm)', data: [], borderColor: '#8b5cf6', tension: 0.3, pointRadius: 0 },
      ],
    },
    options: lineOpts('Level (cm)'),
  });

  charts.liveFlow = new Chart(document.getElementById('liveFlowChart'), {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Inflow (L/s)', data: [], borderColor: '#06b6d4', tension: 0.3, pointRadius: 0 },
        { label: 'Outflow (L/s)', data: [], borderColor: '#10b981', tension: 0.3, pointRadius: 0 },
      ],
    },
    options: lineOpts('Flow Rate (L/s)'),
  });

  charts.capChart = new Chart(document.getElementById('capChart'), {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Used Capacity (%)', data: [], borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.15)', fill: true, tension: 0.3, pointRadius: 0 },
      ],
    },
    options: lineOpts('Utilization (%)'),
  });

  charts.historyChart = new Chart(document.getElementById('historyChart'), {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        { label: 'Upstream (cm)', data: [], borderColor: '#38bdf8', tension: 0.3, pointRadius: 0 },
        { label: 'Downstream (cm)', data: [], borderColor: '#10b981', tension: 0.3, pointRadius: 0 },
        { label: 'Inflow (L/s)', data: [], borderColor: '#f59e0b', tension: 0.3, pointRadius: 0 },
        { label: 'Outflow (L/s)', data: [], borderColor: '#8b5cf6', tension: 0.3, pointRadius: 0 },
      ],
    },
    options: lineOpts('Value'),
  });

  charts.expChart = new Chart(document.getElementById('expChart'), {
    type: 'bar',
    data: {
      labels: [],
      datasets: [
        { label: 'Peak Upstream (cm)', data: [], backgroundColor: 'rgba(56,189,248,0.7)' },
        { label: 'Remaining Cap (%)', data: [], backgroundColor: 'rgba(16,185,129,0.7)' },
      ],
    },
    options: lineOpts('Metric'),
  });
}

async function fetchTelemetry() {
  try {
    const res = await fetch('/api/telemetry');
    const data = await res.json();
    latestSnapshot = data;
    renderAll(data);
  } catch (err) {
    console.error('Telemetry fetch error:', err);
  }
}

function setStatusBadge(el, severity, text) {
  if (!el) return;
  el.className = `status-chip ${severity}`;
  el.textContent = text;
}

function renderAll(data) {
  const cur = data.current;
  const diag = data.diagnosis;
  const cap = data.capacity;
  const fp = data.fingerprint;
  const delay = data.response_delay;
  const base = data.baseline;
  const anom = data.anomalies;

  // Global Topbar & Sidebar
  document.getElementById('liveClock').textContent = cur.timestamp;
  document.getElementById('sidebarDeviceId').textContent = data.settings.device_id;
  document.getElementById('sidebarRssi').textContent = `Signal: ${cur.signal_rssi} dBm • 1.0 Hz`;
  setStatusBadge(document.getElementById('globalStatusChip'), diag.severity, `● ${diag.condition}`);
  document.getElementById('globalModeSelect').value = data.sim_controls.mode;

  const badge = document.getElementById('alertNavBadge');
  badge.textContent = data.active_alert_count;
  badge.classList.toggle('hidden', data.active_alert_count === 0);

  // 1. Dashboard KPIs
  document.getElementById('dashUpstream').textContent = cur.upstream_level.toFixed(1);
  document.getElementById('dashDownstream').textContent = cur.downstream_level.toFixed(1);
  document.getElementById('dashDelta').textContent = `Δ ${(cur.upstream_level - cur.downstream_level).toFixed(1)} cm`;
  document.getElementById('dashDelay').textContent = `Lag: ${delay.delay_seconds} s`;
  document.getElementById('dashInflow').textContent = cur.inflow.toFixed(1);
  document.getElementById('dashOutflow').textContent = cur.outflow.toFixed(1);
  const eff = Math.round((cur.outflow / Math.max(0.1, cur.inflow)) * 100);
  document.getElementById('dashEff').textContent = `${eff}% eff`;

  document.getElementById('dashCapacity').textContent = cap.remaining_pct.toFixed(1);
  const capBar = document.getElementById('dashCapBar');
  capBar.style.width = `${cap.used_pct}%`;
  capBar.style.background = cap.approaching_critical
    ? 'linear-gradient(90deg, #f59e0b, #f43f5e)'
    : 'linear-gradient(90deg, #06b6d4, #3b82f6)';
  document.getElementById('dashCapLiters').textContent = `${cap.remaining_volume_liters} L free`;
  document.getElementById('dashTtc').textContent = cap.time_to_critical;

  // Dashboard Diagnosis & Fingerprint
  document.getElementById('dashDiagConf').textContent = `Confidence: ${diag.confidence_pct}%`;
  setStatusBadge(document.getElementById('dashDiagBadge'), diag.severity, diag.condition);
  document.getElementById('dashEvidenceList').innerHTML = diag.evidence
    .map((e) => `<li class="evidence-item ${diag.severity}">${e}</li>`)
    .join('');
  document.getElementById('dashFpSim').textContent = `${fp.similarity_pct}% Match`;

  document.getElementById('dashRecentAlerts').innerHTML = data.alerts.slice(0, 4).map((a) => `
    <tr>
      <td><strong>${a.type}</strong></td>
      <td class="mono">${a.timestamp.split(' ')[1] || a.timestamp}</td>
      <td><span class="status-chip ${a.status === 'active' ? 'critical' : 'normal'}">${a.status}</span></td>
    </tr>
  `).join('');

  // Charts Update
  const hist = data.history;
  const labels = hist.map((h) => h.timestamp);
  const upArr = hist.map((h) => h.upstream_level);
  const dnArr = hist.map((h) => h.downstream_level);
  const inArr = hist.map((h) => h.inflow);
  const outArr = hist.map((h) => h.outflow);

  charts.dashTelemetry.data.labels = labels;
  charts.dashTelemetry.data.datasets[0].data = upArr;
  charts.dashTelemetry.data.datasets[1].data = dnArr;
  charts.dashTelemetry.update();

  charts.dashRadar.data.labels = fp.axes;
  charts.dashRadar.data.datasets[0].data = fp.current_vector;
  charts.dashRadar.data.datasets[1].data = fp.baseline_vector;
  charts.dashRadar.update();

  // 2. Live Monitoring
  document.getElementById('liveDevice').textContent = data.settings.device_id;
  document.getElementById('liveRssi').textContent = `${cur.signal_rssi} dBm`;
  document.getElementById('liveDelta').textContent = (cur.upstream_level - cur.downstream_level).toFixed(1);
  document.getElementById('liveRest').textContent = `Restriction: ${cur.restriction_pct}%`;
  document.getElementById('liveNetFlow').textContent = (cur.inflow - cur.outflow).toFixed(2);
  document.getElementById('liveTimestamp').textContent = cur.timestamp;

  charts.liveLevel.data.labels = labels;
  charts.liveLevel.data.datasets[0].data = upArr;
  charts.liveLevel.data.datasets[1].data = dnArr;
  charts.liveLevel.update();

  charts.liveFlow.data.labels = labels;
  charts.liveFlow.data.datasets[0].data = inArr;
  charts.liveFlow.data.datasets[1].data = outArr;
  charts.liveFlow.update();

  // 3. Hydraulic Analysis
  document.getElementById('haSimilarity').textContent = fp.similarity_pct;
  document.getElementById('haFlowRatio').textContent = fp.flow_to_level_ratio;
  document.getElementById('haDelay').textContent = delay.delay_seconds;
  document.getElementById('haBaseDelay').textContent = delay.baseline_seconds;
  document.getElementById('haDelayStatus').textContent = delay.status;
  document.getElementById('haAtten').textContent = fp.attenuation_pct;
  document.getElementById('haDamping').textContent = delay.damping_factor;

  charts.haRadar.data.labels = fp.axes;
  charts.haRadar.data.datasets[0].data = fp.current_vector;
  charts.haRadar.data.datasets[1].data = fp.baseline_vector;
  charts.haRadar.update();

  // 4. System Diagnosis
  setStatusBadge(document.getElementById('diagMainBadge'), diag.severity, diag.condition);
  document.getElementById('diagConf').textContent = `${diag.confidence_pct}%`;
  document.getElementById('diagEvidenceList').innerHTML = diag.evidence
    .map((e) => `<li class="evidence-item ${diag.severity}">${e}</li>`)
    .join('');
  document.getElementById('diagHistoryTable').innerHTML = data.diagnosis_history.map((d) => `
    <tr>
      <td class="mono">${d.timestamp}</td>
      <td><strong>${d.condition}</strong></td>
      <td><span class="status-chip ${d.severity}">${d.severity}</span></td>
      <td class="mono">${d.confidence_pct}%</td>
      <td>${d.evidence[0] || ''}</td>
    </tr>
  `).join('');

  // 5. Capacity Analysis
  document.getElementById('capRemPct').textContent = cap.remaining_pct;
  document.getElementById('capBar').style.width = `${cap.used_pct}%`;
  document.getElementById('capRemCm').textContent = cap.remaining_cm;
  document.getElementById('capRemVol').textContent = cap.remaining_volume_liters;
  document.getElementById('capTtc').textContent = cap.time_to_critical;
  document.getElementById('capCritThresh').textContent = data.settings.critical_threshold_cm;

  charts.capChart.data.labels = labels;
  charts.capChart.data.datasets[0].data = hist.map((h) => Math.round((h.upstream_level / data.settings.channel_max_cm) * 100));
  charts.capChart.update();

  // 6. Baseline Learning
  document.getElementById('baseSamples').textContent = base.samples_learned;
  document.getElementById('baseUpMean').textContent = base.upstream_mean.toFixed(1);
  document.getElementById('baseUpStd').textContent = base.upstream_std.toFixed(1);
  document.getElementById('baseFlowEff').textContent = (base.flow_efficiency_mean * 100).toFixed(1);
  document.getElementById('baseUpdated').textContent = base.last_updated.split('T')[1] || base.last_updated;

  const baseRows = [
    ['Upstream Level (cm)', base.upstream_mean.toFixed(1), cur.upstream_level.toFixed(1), (cur.upstream_level - base.upstream_mean).toFixed(1)],
    ['Downstream Level (cm)', base.downstream_mean.toFixed(1), cur.downstream_level.toFixed(1), (cur.downstream_level - base.downstream_mean).toFixed(1)],
    ['Head Differential (cm)', base.delta_mean.toFixed(1), (cur.upstream_level - cur.downstream_level).toFixed(1), ((cur.upstream_level - cur.downstream_level) - base.delta_mean).toFixed(1)],
    ['Inflow Rate (L/s)', base.inflow_mean.toFixed(1), cur.inflow.toFixed(1), (cur.inflow - base.inflow_mean).toFixed(1)],
    ['Outflow Rate (L/s)', base.outflow_mean.toFixed(1), cur.outflow.toFixed(1), (cur.outflow - base.outflow_mean).toFixed(1)],
  ];
  document.getElementById('baselineTable').innerHTML = baseRows.map((r) => `
    <tr><td><strong>${r[0]}</strong></td><td class="mono">${r[1]}</td><td class="mono">${r[2]}</td><td class="mono">${Number(r[3]) >= 0 ? '+' : ''}${r[3]}</td></tr>
  `).join('');

  // 7. Anomaly Detection
  document.getElementById('anomStatus').textContent = anom.anomaly_detected ? 'ANOMALY DETECTED' : 'NOMINAL';
  document.getElementById('anomStatus').style.color = anom.anomaly_detected ? '#fb7185' : '#34d399';
  document.getElementById('anomCount').textContent = anom.count;
  document.getElementById('anomZUp').textContent = `${anom.z_upstream >= 0 ? '+' : ''}${anom.z_upstream}σ`;
  document.getElementById('anomZDelta').textContent = `${anom.z_differential >= 0 ? '+' : ''}${anom.z_differential}σ`;
  document.getElementById('anomList').innerHTML = anom.items.length
    ? anom.items.map((i) => `<li class="evidence-item ${i.severity === 'high' ? 'critical' : 'warning'}"><strong>${i.metric}</strong> (${i.z_score}σ): ${i.detail}</li>`).join('')
    : '<li class="evidence-item normal">No statistical or hydraulic anomalies detected. Channel behavior conforms to learned baseline.</li>';

  // 8. Predictive Warnings
  document.getElementById('predictiveCards').innerHTML = data.predictive_warnings.map((w) => {
    const cls = w.risk === 'high' ? 'critical' : w.risk === 'medium' ? 'warning' : 'normal';
    return `
      <div class="card" style="border-left: 3px solid var(--accent-${cls === 'critical' ? 'rose' : cls === 'warning' ? 'amber' : 'emerald'});">
        <div class="card-header">
          <div class="card-title">${w.title}</div>
          <span class="status-chip ${cls}">${w.horizon}</span>
        </div>
        <p style="font-size: 0.84rem; color: var(--text-secondary); line-height: 1.5;">${w.detail}</p>
      </div>
    `;
  }).join('');

  // 9. 2D Simulation Renderer Update
  if (simRenderer) {
    simRenderer.updateState({
      upstream: cur.upstream_level,
      downstream: cur.downstream_level,
      inflow: cur.inflow,
      outflow: cur.outflow,
      restriction: cur.restriction_pct,
      warningCm: data.settings.warning_threshold_cm,
      criticalCm: data.settings.critical_threshold_cm,
      maxCm: data.settings.channel_max_cm,
      condition: diag.condition,
      severity: diag.severity,
      mode: data.sim_controls.mode,
    });
  }
  document.querySelectorAll('.mode-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.simmode === data.sim_controls.mode);
  });
  setStatusBadge(document.getElementById('simModeBadge'), diag.severity, `${data.sim_controls.mode.replace('_', ' ').toUpperCase()}`);

  // 10. Experiment Lab
  document.getElementById('expTable').innerHTML = data.experiments.map((e) => `
    <tr>
      <td class="mono">${e.id}</td>
      <td><strong>${e.name}</strong></td>
      <td>${e.type}</td>
      <td class="mono">${e.inflow_ls} L/s</td>
      <td class="mono">${e.restriction_pct}%</td>
      <td class="mono">${e.peak_upstream_cm} cm</td>
      <td class="mono">${e.response_delay_s} s</td>
      <td class="mono">${e.capacity_remaining_pct}%</td>
      <td><strong>${e.diagnosis}</strong></td>
    </tr>
  `).join('');

  charts.expChart.data.labels = data.experiments.slice(0, 6).map((e) => e.id);
  charts.expChart.data.datasets[0].data = data.experiments.slice(0, 6).map((e) => e.peak_upstream_cm);
  charts.expChart.data.datasets[1].data = data.experiments.slice(0, 6).map((e) => e.capacity_remaining_pct);
  charts.expChart.update();

  // 11. History & Analytics
  charts.historyChart.data.labels = labels;
  charts.historyChart.data.datasets[0].data = upArr;
  charts.historyChart.data.datasets[1].data = dnArr;
  charts.historyChart.data.datasets[2].data = inArr;
  charts.historyChart.data.datasets[3].data = outArr;
  charts.historyChart.update();

  document.getElementById('historyTable').innerHTML = [...hist].reverse().slice(0, 15).map((h) => `
    <tr>
      <td class="mono">${h.timestamp}</td>
      <td class="mono">${h.upstream_level}</td>
      <td class="mono">${h.downstream_level}</td>
      <td class="mono">${h.inflow}</td>
      <td class="mono">${h.outflow}</td>
      <td>${h.mode}</td>
    </tr>
  `).join('');

  // 12. Alerts & Warnings
  document.getElementById('alertsTable').innerHTML = data.alerts.map((a) => `
    <tr>
      <td class="mono">#${a.id}</td>
      <td><strong>${a.type}</strong></td>
      <td class="mono">${a.timestamp}</td>
      <td class="mono">${a.measurements}</td>
      <td>${a.reason}</td>
      <td><span class="status-chip ${a.status === 'active' ? 'critical' : 'normal'}">${a.status}</span></td>
      <td>${a.status === 'active' ? `<button class="btn btn-outline btn-sm" onclick="resolveAlert(${a.id})">Resolve</button>` : '—'}</td>
    </tr>
  `).join('');
}

async function setSimMode(payload) {
  await fetch('/api/mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  fetchTelemetry();
}

async function resolveAlert(id) {
  await fetch(`/api/alerts/${id}/resolve`, { method: 'POST' });
  fetchTelemetry();
}

async function resetData(target) {
  await fetch('/api/data/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target }),
  });
  fetchTelemetry();
}

function initControls() {
  document.getElementById('globalModeSelect').addEventListener('change', (e) => {
    setSimMode({ mode: e.target.value });
  });

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setSimMode({ mode: btn.dataset.simmode }));
  });

  const infSlider = document.getElementById('simInflowSlider');
  const restSlider = document.getElementById('simRestSlider');
  infSlider.addEventListener('input', () => {
    document.getElementById('simInflowVal').textContent = `${Number(infSlider.value).toFixed(1)}×`;
    setSimMode({ inflow_multiplier: Number(infSlider.value) });
  });
  restSlider.addEventListener('input', () => {
    document.getElementById('simRestVal').textContent = `${restSlider.value}%`;
    setSimMode({ restriction_pct: Number(restSlider.value) });
  });

  // Historical Replay Controls
  const scrubber = document.getElementById('replayScrubber');
  const playBtn = document.getElementById('replayPlayBtn');
  playBtn.addEventListener('click', () => {
    replayPlaying = !replayPlaying;
    playBtn.textContent = replayPlaying ? '⏸ Pause Replay' : '▶ Play Replay';
  });
  scrubber.addEventListener('input', () => {
    replayTick = Number(scrubber.value);
    updateReplayFrame();
  });

  // Experiment Form
  document.getElementById('expForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/experiment/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: document.getElementById('expName').value,
        type: document.getElementById('expType').value,
        inflow_ls: Number(document.getElementById('expInflow').value),
        restriction_pct: Number(document.getElementById('expRest').value),
      }),
    });
    document.getElementById('expName').value = '';
    fetchTelemetry();
  });

  // Settings Form
  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        device_id: document.getElementById('setDeviceId').value,
        channel_max_cm: Number(document.getElementById('setMaxCm').value),
        warning_threshold_cm: Number(document.getElementById('setWarnCm').value),
        critical_threshold_cm: Number(document.getElementById('setCritCm').value),
        blockage_delta_threshold_cm: Number(document.getElementById('setBlockDelta').value),
        anomaly_z_threshold: Number(document.getElementById('setZThresh').value),
      }),
    });
    fetchTelemetry();
  });
}

function updateReplayFrame() {
  if (!latestSnapshot || !replayRenderer) return;
  const buf = latestSnapshot.replay.buffer;
  if (!buf.length) return;
  const idx = replayTick % buf.length;
  const frame = buf[idx];
  document.getElementById('replayScrubber').max = buf.length - 1;
  document.getElementById('replayScrubber').value = idx;
  document.getElementById('replayFrameLabel').textContent = `${idx + 1} / ${buf.length} (${frame.timestamp})`;

  let sev = 'normal';
  let cond = 'Normal Drainage';
  if (frame.mode === 'blockage') { sev = 'critical'; cond = 'Possible Blockage'; }
  else if (frame.mode === 'increased_inflow') { sev = 'warning'; cond = 'Increased Inflow'; }

  replayRenderer.updateState({
    upstream: frame.upstream_level,
    downstream: frame.downstream_level,
    inflow: frame.inflow,
    outflow: frame.outflow,
    restriction: frame.restriction_pct,
    warningCm: latestSnapshot.settings.warning_threshold_cm,
    criticalCm: latestSnapshot.settings.critical_threshold_cm,
    maxCm: latestSnapshot.settings.channel_max_cm,
    condition: cond,
    severity: sev,
    mode: 'REPLAY',
  });
}

function animationLoop() {
  if (simRenderer) simRenderer.draw();
  if (replayRenderer) {
    if (replayPlaying && latestSnapshot && latestSnapshot.replay.buffer.length) {
      if (Math.random() < 0.08) {
        replayTick = (replayTick + 1) % latestSnapshot.replay.buffer.length;
        updateReplayFrame();
      }
    }
    replayRenderer.draw();
  }
  requestAnimationFrame(animationLoop);
}

document.addEventListener('DOMContentLoaded', () => {
  initNavigation();
  initCharts();
  initControls();
  simRenderer = new DrainageChannelRenderer('drainageCanvas');
  replayRenderer = new DrainageChannelRenderer('replayCanvas');
  fetchTelemetry();
  setInterval(fetchTelemetry, 1000);
  requestAnimationFrame(animationLoop);
});
