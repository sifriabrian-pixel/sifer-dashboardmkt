let dashKey = localStorage.getItem('pt_key') || '';
let allAccounts = [];
let activeAccId = null;
let campData = {};
let compareBuilt = false;
let priorities = JSON.parse(localStorage.getItem('pt_priorities') || '[]');

// ─── AUTH ────────────────────────────────────────────────
document.getElementById('login-key')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') doLogin();
});

function doLogin() {
  const key = document.getElementById('login-key').value.trim();
  if (!key) return;
  dashKey = key;
  localStorage.setItem('pt_key', key);
  verifyAndLoad(key);
}

async function verifyAndLoad(key) {
  try {
    const r = await api('get_accounts', {}, key);
    if (r.error === 'Unauthorized') {
      document.getElementById('login-error').textContent = 'Clave incorrecta.';
      localStorage.removeItem('pt_key');
      return;
    }
    showApp();
    processAccounts(r.accounts || [], r.error);
  } catch (e) {
    document.getElementById('login-error').textContent = 'Error de conexión.';
  }
}

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display = 'block';
}

window.addEventListener('DOMContentLoaded', () => {
  const saved = localStorage.getItem('pt_key');
  if (saved) { dashKey = saved; verifyAndLoad(saved); }
});

// ─── API ─────────────────────────────────────────────────
async function api(action, params = {}, keyOverride = null) {
  const r = await fetch('/api/claude', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Dashboard-Key': keyOverride || dashKey
    },
    body: JSON.stringify({ action, ...params })
  });
  return r.json();
}

// ─── LOAD ALL ────────────────────────────────────────────
async function loadAll() {
  campData = {}; compareBuilt = false;
  document.getElementById('alert-container').innerHTML = '';
  ['m-accs','m-camps','m-alerts','m-score'].forEach(id => {
    document.getElementById(id).textContent = '—';
    document.getElementById(id).className = 'mcard-value';
  });
  document.getElementById('acc-tabs').innerHTML = '';
  document.getElementById('camp-container').innerHTML = loadingHTML('Conectando con Meta Ads...');
  const r = await api('get_accounts');
  processAccounts(r.accounts || [], r.error);
}

function processAccounts(accounts, error) {
  allAccounts = accounts;
  document.getElementById('m-accs').textContent = allAccounts.length;

  if (!allAccounts.length) {
    document.getElementById('camp-container').innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i class="ti ti-plug"></i></div>
        <div class="empty-title">Sin cuentas vinculadas</div>
        <div class="empty-sub">${error ? 'Error de Meta: ' + error : 'El token de Meta no tiene acceso a cuentas publicitarias.<br>Verificá que el token tenga los permisos ads_read y business_management.'}</div>
      </div>`;
    return;
  }

  const tabs = document.getElementById('acc-tabs');
  tabs.innerHTML = '';
  allAccounts.forEach((acc, i) => {
    const btn = document.createElement('button');
    btn.className = 'acc-tab' + (i === 0 ? ' active' : '');
    btn.textContent = acc.name || 'Cuenta ' + acc.id.slice(-4);
    btn.dataset.id = acc.id;
    btn.onclick = () => {
      document.querySelectorAll('.acc-tab').forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      activeAccId = acc.id;
      loadCampaigns(acc.id);
    };
    tabs.appendChild(btn);
  });

  activeAccId = allAccounts[0].id;
  loadCampaigns(activeAccId);
}

// ─── CAMPAIGNS ───────────────────────────────────────────
async function loadCampaigns(accId) {
  if (campData[accId]) { renderCampList(campData[accId], accId); return; }
  document.getElementById('camp-container').innerHTML = loadingHTML('Cargando campañas...');
  const r = await api('get_campaigns', { accId });
  campData[accId] = r.campaigns || [];
  renderCampList(campData[accId], accId);
}

function fmtCurrency(val, currency) {
  if (!val) return '—';
  return '$' + parseFloat(val).toLocaleString('es', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
}

function objLabel(obj) {
  const map = {
    LEAD_GENERATION: 'Generación de leads', OUTCOME_LEADS: 'Generación de leads',
    LINK_CLICKS: 'Tráfico', TRAFFIC: 'Tráfico',
    BRAND_AWARENESS: 'Reconocimiento', REACH: 'Alcance',
    CONVERSIONS: 'Conversiones', OUTCOME_SALES: 'Ventas',
    MESSAGES: 'Mensajes', VIDEO_VIEWS: 'Video views',
    ENGAGEMENT: 'Engagement', OUTCOME_ENGAGEMENT: 'Engagement',
  };
  return map[obj] || obj || 'Sin objetivo';
}

function renderCampList(camps, accId) {
  const container = document.getElementById('camp-container');
  if (!camps.length) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i class="ti ti-chart-bar"></i></div>
        <div class="empty-title">Sin campañas</div>
        <div class="empty-sub">Esta cuenta no tiene campañas activas o pausadas.</div>
      </div>`;
    document.getElementById('m-camps').textContent = '0';
    document.getElementById('m-alerts').textContent = '0';
    return;
  }

  const active = camps.filter(c => c.status === 'ACTIVE').length;
  document.getElementById('m-camps').textContent = active;

  const alerts = buildAlerts(camps);
  const alertEl = document.getElementById('m-alerts');
  alertEl.textContent = alerts.length;
  alertEl.className = 'mcard-value ' + (alerts.length > 0 ? 'red' : 'green');
  renderAlerts(alerts);

  // Score estimado
  const avgFreq = camps.reduce((s, c) => s + (parseFloat(c.frequency) || 0), 0) / (camps.length || 1);
  const score = alerts.length === 0 ? 100 : Math.max(40, 100 - (alerts.length * 15) - (avgFreq > 3 ? 10 : 0));
  const scoreEl = document.getElementById('m-score');
  scoreEl.textContent = score;
  scoreEl.className = 'mcard-value ' + (score >= 80 ? 'green' : score >= 60 ? 'amber' : 'red');

  container.innerHTML = '';
  const list = document.createElement('div');
  list.className = 'camp-list';

  camps.forEach(c => {
    const isPriority = priorities.includes(c.name);
    const hasAlert = buildAlerts([c]).length > 0;
    const statusClass = { ACTIVE: 's-active', PAUSED: 's-paused', IN_PROCESS: 's-learning', WITH_ISSUES: 's-error', DELETED: 's-paused' }[c.status] || 's-paused';
    const statusLabel = { ACTIVE: 'Activa', PAUSED: 'Pausada', IN_PROCESS: 'En proceso', WITH_ISSUES: 'Con problemas', DELETED: 'Eliminada' }[c.status] || c.status;
    const freq = parseFloat(c.frequency) || 0;
    const freqCls = freq >= 4 ? 'danger' : freq >= 3 ? 'warn' : '';
    const pct = c.budgetPct || 0;
    const pctCls = pct >= 90 ? 'danger' : pct >= 70 ? 'warn' : '';

    const card = document.createElement('div');
    card.className = 'camp-card' + (hasAlert ? ' has-alert' : '');
    card.innerHTML = `
      <div class="camp-row">
        <div class="status-dot ${statusClass}"></div>
        <div class="camp-info">
          <div class="camp-name">${c.name} ${isPriority ? '<span class="pill pill-blue" style="font-size:9px;vertical-align:middle;">Prioritaria</span>' : ''}</div>
          <div class="camp-meta">
            <span>${objLabel(c.objective)}</span>
            <span>·</span>
            <span>${statusLabel}</span>
          </div>
        </div>
        <div class="camp-kpis">
          <div class="kpi"><div class="kpi-val">${fmtCurrency(c.spend)}</div><div class="kpi-lbl">Gasto 7d</div></div>
          <div class="kpi"><div class="kpi-val">${c.leads || 0}</div><div class="kpi-lbl">Leads</div></div>
          <div class="kpi"><div class="kpi-val">${c.cpl ? '$' + c.cpl : '—'}</div><div class="kpi-lbl">CPL</div></div>
          <div class="kpi"><div class="kpi-val">${c.ctr ? c.ctr + '%' : '—'}</div><div class="kpi-lbl">CTR</div></div>
          <div class="kpi"><div class="kpi-val ${freqCls}">${c.frequency ? c.frequency + 'x' : '—'}</div><div class="kpi-lbl">Frecuencia</div></div>
          <div class="kpi"><div class="kpi-val">${parseInt(c.reach || 0).toLocaleString('es')}</div><div class="kpi-lbl">Alcance</div></div>
        </div>
        <i class="ti ti-chevron-down chev"></i>
      </div>
      <div class="camp-detail">
        <div class="detail-row">
          <div class="d-metric">
            <div class="d-val">${freq ? freq.toFixed(1) + 'x ' + freqBars(freq) : '—'}</div>
            <div class="d-lbl">Frecuencia — ${freq >= 4 ? '⚠ Audiencia quemada' : freq >= 3.5 ? 'Límite crítico' : freq ? 'OK' : 'Sin datos'}</div>
          </div>
          <div class="d-metric">
            <div class="progress-wrap">
              <div class="progress-row"><span>Presupuesto diario consumido</span><span>${pct ? pct + '%' : '—'}</span></div>
              <div class="progress-bg"><div class="progress-fill ${pctFill(pct)}" style="width:${Math.min(pct,100)}%"></div></div>
            </div>
            <div class="d-lbl">${c.daily_budget ? 'Budget diario: $' + parseFloat(c.daily_budget).toLocaleString('es') : 'Sin budget diario'}</div>
          </div>
          <div class="d-metric">
            <div class="d-val">${parseInt(c.impressions || 0).toLocaleString('es')}</div>
            <div class="d-lbl">Impresiones · ${c.clicks || 0} clicks</div>
          </div>
        </div>
        <div class="changelog">
          <div class="changelog-hdr"><i class="ti ti-history" style="font-size:13px;"></i> Datos de rendimiento</div>
          <div class="changelog-item">
            <span class="changelog-time">Gasto total</span>
            <span>$${c.spend || '0'} en los últimos 7 días</span>
          </div>
          <div class="changelog-item">
            <span class="changelog-time">CPC</span>
            <span>${c.cpc ? '$' + c.cpc : 'Sin datos'}</span>
          </div>
          <div class="changelog-item">
            <span class="changelog-time">Leads</span>
            <span>${c.leads || 0} leads · CPL ${c.cpl ? '$' + c.cpl : 'sin datos'}</span>
          </div>
        </div>
        <div class="ai-box">
          <span class="ai-tag ${isPriority ? 'priority' : ''}">${isPriority ? '★ Prioritaria — IA automática' : 'Análisis IA'}</span>
          <div class="ai-text" id="ai-${c.id}">${isPriority ? 'Generando análisis...' : 'Hacé clic en "Analizar" para generar el análisis IA de esta campaña.'}</div>
          <div class="ai-btns">
            ${!isPriority ? `<button class="ai-btn analyze-btn">Analizar esta campaña</button>` : ''}
            <button class="ai-btn btn-deep">Análisis profundo ↗</button>
            <button class="ai-btn btn-audience">Audiencia ↗</button>
            <button class="ai-btn btn-creatives">Creativos ↗</button>
          </div>
        </div>
      </div>`;
    card.querySelector('.camp-row').addEventListener('click', () => toggleCamp(card, c.id, accId, c.name, c.status, c.objective || '', isPriority));
    card.querySelector('.analyze-btn')?.addEventListener('click', e => { e.stopPropagation(); analyzeManual(c.id, accId, c.name, c.status, c.objective || ''); });
    card.querySelector('.btn-deep').addEventListener('click', e => { e.stopPropagation(); askDeep(c.name); });
    card.querySelector('.btn-audience').addEventListener('click', e => { e.stopPropagation(); askAudience(c.name); });
    card.querySelector('.btn-creatives').addEventListener('click', e => { e.stopPropagation(); askCreatives(c.name); });
    list.appendChild(card);
  });
  container.appendChild(list);
}

async function toggleCamp(card, campId, accId, name, status, objective, isPriority) {
  const isOpen = card.classList.contains('open');
  document.querySelectorAll('.camp-card.open').forEach(c => c.classList.remove('open'));
  if (isOpen) return;
  card.classList.add('open');
  if (isPriority) loadAiAnalysis(campId, accId, name, status, objective);
}

async function loadAiAnalysis(campId, accId, name, status, objective) {
  const el = document.getElementById('ai-' + campId);
  if (!el || el.dataset.loaded) return;
  el.textContent = 'Generando análisis...';
  const r = await api('analyze_campaign', { campId, accId, campName: name, status, objective });
  el.textContent = r.analysis || 'No se pudo generar el análisis.';
  el.dataset.loaded = '1';
}

async function analyzeManual(campId, accId, name, status, objective) {
  const el = document.getElementById('ai-' + campId);
  if (!el) return;
  el.dataset.loaded = '';
  await loadAiAnalysis(campId, accId, name, status, objective);
}

// ─── ALERTS ──────────────────────────────────────────────
function buildAlerts(camps) {
  const alerts = [];
  camps.forEach(c => {
    const freq = parseFloat(c.frequency) || 0;
    if (freq >= 4) alerts.push({ type: 'danger', msg: `<strong>${c.name}</strong> — Frecuencia ${freq.toFixed(1)} (audiencia quemada)` });
    else if (freq >= 3.5) alerts.push({ type: 'warn', msg: `<strong>${c.name}</strong> — Frecuencia ${freq.toFixed(1)} (límite crítico)` });
    if ((c.budgetPct || 0) >= 90 && new Date().getHours() < 18)
      alerts.push({ type: 'warn', msg: `<strong>${c.name}</strong> — ${c.budgetPct}% del presupuesto consumido antes de las 18hs` });
    if (c.status === 'WITH_ISSUES')
      alerts.push({ type: 'danger', msg: `<strong>${c.name}</strong> — Campaña con problemas de entrega` });
    if (c.status === 'ACTIVE' && parseFloat(c.spend || 0) === 0)
      alerts.push({ type: 'warn', msg: `<strong>${c.name}</strong> — Activa pero sin gasto en los últimos 7 días` });
  });
  return alerts;
}

function renderAlerts(alerts) {
  document.getElementById('alert-container').innerHTML = alerts.slice(0, 5)
    .map(a => `<div class="alert-strip ${a.type}"><i class="ti ti-alert-triangle"></i> ${a.msg}</div>`)
    .join('');
}

// ─── COMPARE ─────────────────────────────────────────────
function switchView(view, btn) {
  document.querySelectorAll('.view-tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('view-campaigns').style.display = view === 'campaigns' ? 'block' : 'none';
  document.getElementById('view-compare').style.display = view === 'compare' ? 'block' : 'none';
  if (view === 'compare' && !compareBuilt) buildCompareView();
}

async function buildCompareView() {
  compareBuilt = true;
  const container = document.getElementById('compare-container');
  container.innerHTML = loadingHTML('Cargando métricas de todos los clientes...');
  const r = await api('compare_clients');
  const rows = r.rows || [];
  if (!rows.length) { container.innerHTML = '<div class="loading-state">Sin datos.</div>'; return; }

  container.innerHTML = `
    <div style="overflow-x:auto;border-radius:var(--radius-lg);border:0.5px solid var(--border);">
      <table class="compare-table">
        <thead><tr>
          <th>Cliente</th><th>Estado</th><th>Campañas</th>
          <th>Gasto 7d</th><th>CPL</th><th>Frecuencia</th><th>Alertas</th><th></th>
        </tr></thead>
        <tbody>${rows.map(r => {
          const fn = parseFloat(r.frequency) || 0;
          const freqPill = fn >= 4 ? 'pill-red' : fn >= 3 ? 'pill-amber' : fn ? 'pill-green' : 'pill-gray';
          const alertPill = r.alerts_count === 0 ? 'pill-green' : r.alerts_count === 1 ? 'pill-amber' : 'pill-red';
          const hDot = r.alerts_count === 0 ? 'h-green' : r.alerts_count === 1 ? 'h-amber' : 'h-red';
          return `<tr>
            <td>
              <div style="font-size:13px;font-weight:500;">${r.name}</div>
              <div style="font-size:10px;color:var(--text3);">${r.currency || ''}</div>
            </td>
            <td><span class="health-dot ${hDot}"></span></td>
            <td style="font-weight:500;">${r.activeCamps}</td>
            <td>$${parseFloat(r.spend || 0).toLocaleString('es', {maximumFractionDigits:0})}</td>
            <td>${r.cpl ? '$' + r.cpl : '—'}</td>
            <td><span class="pill ${freqPill}">${fn ? fn + 'x' : '—'}</span></td>
            <td><span class="pill ${alertPill}">${r.alerts_count === 0 ? 'OK' : r.alerts_count + ' alerta' + (r.alerts_count > 1 ? 's' : '')}</span>${r.alert_desc ? '<div style="font-size:10px;color:var(--text3);margin-top:2px;">' + r.alert_desc + '</div>' : ''}</td>
            <td><button class="btn-secondary" style="font-size:11px;padding:3px 8px;" onclick="switchToAccount('${r.id}')">Ver ↗</button></td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
      <button class="btn-secondary" onclick="triggerWeeklyReport()"><i class="ti ti-file-text"></i> Reporte ejecutivo</button>
    </div>`;
}

function switchToAccount(accId) {
  switchView('campaigns', document.querySelector('.view-tab'));
  document.querySelectorAll('.acc-tab').forEach(t => {
    if (t.dataset.id === accId) { t.click(); }
  });
}

// ─── PRIORITIES ──────────────────────────────────────────
function openPriorityModal() {
  const allCamps = Object.values(campData).flat();
  if (!allCamps.length) { alert('Cargá las campañas primero.'); return; }
  document.getElementById('priority-list').innerHTML = allCamps.map(c => `
    <div class="priority-item">
      <div>
        <div class="priority-name">${c.name}</div>
        <div class="priority-acc">${objLabel(c.objective)} · ${c.status}</div>
      </div>
      <label class="toggle">
        <input type="checkbox" value="${c.name}" ${priorities.includes(c.name) ? 'checked' : ''}>
        <span class="toggle-slider"></span>
      </label>
    </div>`).join('');
  document.getElementById('priority-modal').style.display = 'flex';
}

function closePriorityModal() {
  document.getElementById('priority-modal').style.display = 'none';
}

function savePriorities() {
  priorities = [...document.querySelectorAll('#priority-list input:checked')].map(i => i.value);
  localStorage.setItem('pt_priorities', JSON.stringify(priorities));
  closePriorityModal();
  campData = {};
  if (activeAccId) loadCampaigns(activeAccId);
}

// ─── WEEKLY REPORT ───────────────────────────────────────
async function triggerWeeklyReport() {
  document.getElementById('report-modal').style.display = 'flex';
  document.getElementById('report-content').innerHTML = loadingHTML('Generando reporte semanal...');
  const r = await api('weekly_report');
  document.getElementById('report-content').textContent = r.report || 'No se pudo generar el reporte.';
}

function copyReport() {
  navigator.clipboard.writeText(document.getElementById('report-content').textContent)
    .then(() => alert('Reporte copiado'));
}

// ─── DEEP LINKS ──────────────────────────────────────────
function askDeep(name) { window.open(`https://claude.ai/new?q=${encodeURIComponent('Análisis profundo de la campaña "' + name + '" con diagnóstico y plan de acción para los próximos 7 días')}`, '_blank'); }
function askAudience(name) { window.open(`https://claude.ai/new?q=${encodeURIComponent('¿Cuál es el estado de la audiencia de la campaña "' + name + '"? ¿Hay saturación?')}`, '_blank'); }
function askCreatives(name) { window.open(`https://claude.ai/new?q=${encodeURIComponent('Dame 3 variaciones de copy y creativos para refrescar la campaña "' + name + '" para real estate en LATAM')}`, '_blank'); }

// ─── HELPERS ─────────────────────────────────────────────
function loadingHTML(msg) {
  return `<div class="loading-state"><div class="spinner"></div><span>${msg}</span></div>`;
}

function freqBars(freq) {
  const filled = Math.min(Math.round(freq), 5);
  const color = filled >= 4 ? '#D85A30' : filled >= 3 ? '#EF9F27' : '#1D9E75';
  let html = '<span class="freq-segs">';
  for (let i = 0; i < 5; i++)
    html += `<span class="freq-seg" style="background:${i < filled ? color : 'var(--border-md)'};"></span>`;
  return html + '</span>';
}

function pctFill(pct) {
  if (pct >= 90) return 'pf-red';
  if (pct >= 70) return 'pf-amber';
  return 'pf-green';
}
