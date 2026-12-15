/* 負壓式吸菸區智慧管理系統：介面 */
(() => {
  const E = Engine;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = v => (v == null || isNaN(v)) ? '—' : Math.round(v).toLocaleString('zh-TW');
  const n2 = v => (v == null || isNaN(v)) ? '—' : Number(v).toFixed(2);
  const charts = {};

  const ICON = {
    home: '<path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M9 21v-6h6v6"/>',
    broom: '<path d="M19 3 9.5 12.5"/><path d="m8 11 5 5-3 5-7-7z"/><path d="M5 19l-2 2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.6 5.2"/>',
    lock: '<rect x="4" y="10.5" width="16" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
    device: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M10 18h4"/>',
    data: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15.1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1A2 2 0 1 1 7 5.3l.1.1A1.7 1.7 0 0 0 9 5.6V5.5a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.1a2 2 0 1 1 0 4z"/>',
  };
  const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;

  const NAV = [
    { group: '管理' },
    { id: 'overview', label: '總覽', icon: 'home' },
    { id: 'attendance', label: '清潔出勤', icon: 'broom', adminOnly: true },
    { id: 'flow', label: '人流統計與校正', icon: 'users' },
    { id: 'access', label: '門禁與開放時段', icon: 'lock' },
    { id: 'incidents', label: '異常處理', icon: 'alert', badge: true },
    { group: '現場與資料' },
    { id: 'device', label: '現場裝置模擬', icon: 'device' },
    { id: 'data', label: '資料匯入匯出', icon: 'data' },
    { id: 'settings', label: '系統設定', icon: 'gear', adminOnly: true },
  ];

  let user = null;
  let page = 'overview';
  let ui = { reportDay: null, showTruth: true, attFilter: '全部', attName: '', incFilter: '未完成', pending: null, kioskMsg: '請感應卡片。清潔人員簽到或簽退時，需輸入目前區內人數（含自己）。' };

  // ---------- 共用 ----------
  function toast(msg, kind = '') {
    const box = $('#toasts'); const el = document.createElement('div');
    el.className = 'toast ' + kind; el.textContent = msg; box.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }
  function tag(text, kind) { return `<span class="tag ${kind}">${esc(text)}</span>`; }
  function destroyCharts() { for (const k in charts) { charts[k].destroy(); delete charts[k]; } }
  function reportDay() {
    const keys = E.dayKeys();
    if (!ui.reportDay || !keys.includes(ui.reportDay)) ui.reportDay = E.dayKey(E.S.sim.now);
    return ui.reportDay;
  }
  function uptoFor(day) { return day === E.dayKey(E.S.sim.now) ? E.S.sim.now : null; }
  function dayOptions(sel) {
    return E.dayKeys().slice().reverse().map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${k}${k === E.dayKey(E.S.sim.now) ? '（今日）' : ''}</option>`).join('');
  }
  const pad2 = n => String(n).padStart(2, '0');
  function timeSelect(id, val) {
    const opts = [];
    for (let m = 0; m <= 24 * 60; m += 30) { const v = pad2(Math.floor(m / 60)) + ':' + pad2(m % 60); opts.push(`<option value="${v}" ${v === val ? 'selected' : ''}>${v}</option>`); }
    return `<select id="${id}">${opts.join('')}</select>`;
  }
  function dateSelect(id, val, days = 30) {
    const base = E.dayStart(E.dayKey(E.S.sim.now)); const opts = [];
    for (let i = 0; i < days; i++) { const k = E.dayKey(base + i * E.DAY); opts.push(`<option value="${k}" ${k === val ? 'selected' : ''}>${k}${i === 0 ? '（今日）' : ''}</option>`); }
    return `<select id="${id}">${opts.join('')}</select>`;
  }
  function stateText(s) { return { open: '開放中', full: '已滿，請稍候', closed: '已關閉，請勿進入' }[s]; }
  function openIncidents() { return E.S.incidents.filter(i => i.status !== '已完成').length; }

  // ---------- 登入 ----------
  function renderLogin() {
    destroyCharts();
    document.body.innerHTML = `
      <div class="login-wrap"><form class="login-card" id="loginForm">
        <div class="login-logo"><div class="logo-mark">吸</div><div><h1>負壓式吸菸區智慧管理系統</h1></div></div>
        <p class="sub">信義區公所民政課．管理後台 Demo</p>
        <div class="role-pick">
          <label><input type="radio" name="role" value="管理人員" checked><b>民政課管理人員</b><span>可查看全部資料</span></label>
          <label><input type="radio" name="role" value="維護人員"><b>設備維護人員</b><span>只看設備與異常</span></label>
        </div>
        <div class="grid" style="gap:12px;margin-bottom:18px">
          <div class="field"><label>帳號</label><input type="text" id="acc" value="admin.xinyi"></div>
          <div class="field"><label>密碼</label><input type="password" value="demo1234" disabled></div>
        </div>
        <button class="btn primary" style="width:100%;justify-content:center;padding:10px" type="submit">登入</button>
        <p class="login-note">Demo 版不驗證密碼；清潔人員不需帳號，只在現場感應卡片。</p>
      </form></div><div class="toast-box" id="toasts"></div>`;
    $('input[value="維護人員"]').addEventListener('change', () => { $('#acc').value = 'tech.lee'; });
    $('input[value="管理人員"]').addEventListener('change', () => { $('#acc').value = 'admin.xinyi'; });
    $('#loginForm').addEventListener('submit', e => {
      e.preventDefault();
      const role = $('input[name=role]:checked').value;
      user = { role, account: $('#acc').value, name: role === '管理人員' ? '黃承辦' : '李維護' };
      page = 'overview'; renderShell();
    });
  }

  // ---------- 外框 ----------
  function renderShell() {
    destroyCharts();
    const nav = NAV.filter(n => !(n.adminOnly && user.role !== '管理人員')).map(n => n.group
      ? `<div class="nav-group">${n.group}</div>`
      : `<button data-nav="${n.id}" class="${page === n.id ? 'active' : ''}">${icon(n.icon)}<span>${n.label}</span>${n.badge && openIncidents() ? `<span class="badge">${openIncidents()}</span>` : ''}</button>`).join('');
    const st = E.liveStatus();
    document.body.innerHTML = `
      <div class="app">
        <aside class="sidebar">
          <div class="brand"><div class="logo-mark">吸</div><div><b>吸菸區智慧管理</b><span>信義商圈吸菸區 A</span></div></div>
          <nav class="nav">${nav}</nav>
          <div class="sidebar-foot"><b>${esc(user.name)}（${esc(user.role)}）</b>${esc(user.account)}<br><button id="logout">登出</button></div>
        </aside>
        <main class="main">
          <div class="topbar">
            <div><div class="crumb">管理後台</div><h2 id="pageTitle"></h2></div>
            <div class="spacer"></div>
            <span class="sync-pill" title="現場設備離線記錄，同步後才會出現在後台">最後同步 ${E.fmt(E.S.sync.last)}${E.S.sync.pending ? `．待同步 ${E.S.sync.pending} 筆` : ''}</span>
            <div class="clock" title="Demo 模擬時鐘">
              <span class="dot" style="background:${st.state === 'open' ? 'var(--ok)' : st.state === 'full' ? 'var(--warn)' : 'var(--text-3)'}"></span>
              <span class="t">${E.fmt(E.S.sim.now)}</span>
              <button data-clock="10">＋10 分</button><button data-clock="60">＋1 時</button><button data-clock="close">到 23:40</button><button data-clock="next">隔天 07:55</button>
            </div>
          </div>
          <div class="content" id="content"></div>
        </main>
      </div>
      <div id="drawer"></div><div class="toast-box" id="toasts"></div>`;
    document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { page = b.dataset.nav; renderShell(); }));
    $('#logout').addEventListener('click', () => { user = null; renderLogin(); });
    document.querySelectorAll('[data-clock]').forEach(b => b.addEventListener('click', () => moveClock(b.dataset.clock)));
    renderPage();
  }
  function moveClock(v) {
    const now = E.S.sim.now; let t;
    if (v === 'close') { t = E.dayStart(E.dayKey(now)) + 23 * E.H + 40 * E.M; if (t <= now) t = now + 10 * E.M; }
    else if (v === 'next') t = E.dayStart(E.dayKey(now)) + E.DAY + 7 * E.H + 55 * E.M;
    else t = now + Number(v) * E.M;
    const beforeDay = E.dayKey(now);
    E.setNow(t);
    if (E.dayKey(t) !== beforeDay) ensureShiftsFor(E.dayKey(t));
    renderShell();
  }
  function ensureShiftsFor(key) {
    const S = E.S;
    if (S.shifts.some(s => s.date === key)) return;
    const act = S.cleaners.filter(c => c.status === '啟用');
    const i = S.shifts.length;
    S.shifts.push({ shift_id: 'SH' + key.replace(/-/g, '').slice(4) + '1', date: key, start: '10:00', end: '12:00', is_last: false, cleaner: act[i % act.length].name });
    S.shifts.push({ shift_id: 'SH' + key.replace(/-/g, '').slice(4) + '2', date: key, start: '22:00', end: '24:00', is_last: true, cleaner: act[(i + 1) % act.length].name });
    E.save();
  }

  function renderPage() {
    destroyCharts();
    const titles = { overview: '總覽', attendance: '清潔出勤', flow: '人流統計與校正', access: '門禁與開放時段', incidents: '異常處理', device: '現場裝置模擬', data: '資料匯入匯出', settings: '系統設定' };
    $('#pageTitle').textContent = titles[page];
    const fn = { overview, attendance, flow, access, incidents, device, data, settings }[page];
    $('#content').innerHTML = '';
    fn($('#content'));
  }

  // ---------- 總覽 ----------
  function overview(el) {
    const S = E.S, now = S.sim.now, day = E.dayKey(now);
    const st = E.liveStatus();
    const hrs = E.hourly(day, now);
    const rawIn = hrs.reduce((s, h) => s + h.rawIn, 0), cIn = hrs.reduce((s, h) => s + h.cIn, 0);
    const full = E.fullStats(day, now);
    const att = E.attendance().filter(a => a.shift.date === day);
    const attOk = att.filter(a => a.kind === 'ok').length;
    const peak = hrs.reduce((m, h) => h.cIn > m.cIn ? h : m, hrs[0]);
    const trend = E.dayKeys().slice(-8).map(k => { const hh = E.hourly(k, k === day ? now : null); return { k, c: hh.reduce((s, h) => s + h.cIn, 0), r: hh.reduce((s, h) => s + h.rawIn, 0) }; });
    el.innerHTML = `
      <div class="grid g-2-1" style="margin-bottom:16px">
        <div class="card">
          <div class="status-hero">
            <div class="light ${st.state}">${st.state === 'open' ? '開放中' : st.state === 'full' ? '已滿' : '已關閉'}</div>
            <div style="flex:1">
              <div class="big">${stateText(st.state)}</div>
              <div class="meta">${esc(st.reason)}</div>
              <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${tag('門鎖：' + st.lock.text, st.lock.kind)}${tag('內側機械把手隨時可開門', 'ok')}${S.sim.power ? tag('電源正常', 'mute') : tag('斷電中', 'bad')}</div>
            </div>
            <div style="text-align:right"><div class="kpi"><div class="label" style="justify-content:flex-end">目前在場（校正後）</div><div class="value">${st.occ}<small>/ ${S.settings.capacity} 人</small></div></div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>近期動態</h3><button class="btn sm" data-go="device">到現場模擬</button></div>
          <div class="timeline">${recentFeed(6)}</div>
        </div>
      </div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--brand)"></span>今日進入人次（校正後）</div><div class="value">${n0(cIn)}</div><div class="foot">感測器原始 ${n0(rawIn)}．尖峰 ${peak ? peak.h + ':00' : '—'}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--warn)"></span>今日「已滿」</div><div class="value">${full.count}<small>次</small></div><div class="foot">累計約 ${full.minutes} 分鐘，可作擴建評估依據</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--ok)"></span>今日清潔出勤</div><div class="value">${attOk}<small>/ ${att.length} 班</small></div><div class="foot">${att.map(a => a.shift.start + ' ' + a.status).join('．') || '—'}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--bad)"></span>未完成異常</div><div class="value">${openIncidents()}<small>件</small></div><div class="foot">待處理 ${S.incidents.filter(i => i.status === '待處理').length}．處理中 ${S.incidents.filter(i => i.status === '處理中').length}</div></div>
      </div>
      <div class="grid g-2-1">
        <div class="card"><div class="card-head"><div><h3>今日各時段人次</h3><p class="hint">長條為校正後進入人次，折線為感測器原始進入人次</p></div><button class="btn sm" data-go="flow">看校正明細</button></div><div class="chart-box"><canvas id="cToday"></canvas></div></div>
        <div class="card"><div class="card-head"><div><h3>近 8 日進入人次</h3><p class="hint">校正後（含今日至目前時間）</p></div></div><div class="chart-box"><canvas id="cTrend"></canvas></div></div>
      </div>`;
    el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { page = b.dataset.go; renderShell(); }));
    const labels = hrs.map(h => h.h + ':00');
    charts.today = new Chart($('#cToday'), {
      data: { labels, datasets: [
        { type: 'bar', label: '校正後進入', data: hrs.map(h => Math.round(h.cIn)), backgroundColor: '#2f7a69', borderRadius: 4 },
        { type: 'line', label: '原始進入', data: hrs.map(h => h.rawIn), borderColor: '#b7791f', backgroundColor: '#b7791f', tension: .3, pointRadius: 2 },
      ] }, options: chartOpts() });
    charts.trend = new Chart($('#cTrend'), {
      type: 'bar', data: { labels: trend.map(t => t.k.slice(5)), datasets: [{ label: '校正後進入', data: trend.map(t => Math.round(t.c)), backgroundColor: trend.map(t => t.k === day ? '#e0a03b' : '#9cc7bb'), borderRadius: 4 }] },
      options: chartOpts({ legend: false }) });
  }
  function chartOpts(o = {}) {
    return { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: o.legend !== false, labels: { boxWidth: 12, font: { family: 'Noto Sans TC' } } }, tooltip: { bodyFont: { family: 'Noto Sans TC' } } },
      scales: { x: { grid: { display: false } }, y: { beginAtZero: true, grid: { color: '#eef2f0' } } } };
  }
  function recentFeed(n) {
    const S = E.S, now = S.sim.now;
    const items = [];
    S.taps.filter(t => t.time <= now).slice(-12).forEach(t => items.push({ t: t.time, html: `<b>${esc(t.name)}</b> ${esc(t.type)}${t.counted_n !== '' && t.counted_n != null ? `，點數 ${t.counted_n} 人` : ''}${t.result ? '（' + esc(t.result) + '）' : ''}` }));
    S.lockEvents.filter(e => e.time <= now).slice(-8).forEach(e => items.push({ t: e.time, html: `門鎖：${esc(e.type)}${e.note ? '．' + esc(e.note) : ''}` }));
    S.incidents.filter(i => i.time <= now).slice(-6).forEach(i => items.push({ t: i.time, html: `異常：${esc(i.type)}．${esc(i.desc)}` }));
    return items.sort((a, b) => b.t - a.t).slice(0, n).map(x => `<div class="tl-item"><div class="time">${E.fmt(x.t).slice(5)}</div><div class="bar"><i></i></div><div>${x.html}</div></div>`).join('') || '<div class="empty">尚無紀錄</div>';
  }

  // ---------- 清潔出勤 ----------
  function attendance(el) {
    const S = E.S;
    S.accessLog.push({ time: S.sim.now, user: user.account, target: '清潔出勤資料' }); E.save();
    let rows = E.attendance().filter(r => r.start <= S.sim.now + E.DAY);
    const counts = {}; rows.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);
    if (ui.attFilter !== '全部') rows = rows.filter(r => r.status === ui.attFilter);
    if (ui.attName) rows = rows.filter(r => r.name.includes(ui.attName));
    const statuses = ['全部', '已配對', '未簽退', '無簽到', '未到班', '清潔中'];
    el.innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        ${['已配對', '未簽退', '未到班', '無簽到'].map(s => `<div class="card kpi"><div class="label">${s}</div><div class="value">${counts[s] || 0}<small>班</small></div></div>`).join('')}
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="seg">${statuses.map(s => `<button data-f="${s}" class="${ui.attFilter === s ? 'on' : ''}">${s}</button>`).join('')}</div>
          <input type="text" id="attName" placeholder="搜尋姓名" value="${esc(ui.attName)}" style="width:140px">
          <div class="spacer"></div>
          <button class="btn" id="attExport">匯出 Excel</button>
        </div>
        <div class="table-wrap scroll-y"><table>
          <thead><tr><th>日期</th><th>班別</th><th>清潔人員</th><th>簽到</th><th>簽退</th><th class="num">停留</th><th class="num">點數（到／離）</th><th>關閉回報</th><th>狀態</th><th>補註</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td>${r.shift.date}</td><td>${r.shift.start}–${r.shift.end}${r.shift.is_last ? ' ' + tag('最後一班', 'info') : ''}</td><td>${esc(r.name)}</td>
            <td>${r.inT ? E.fmtTime(r.inT.time) : '—'}</td><td>${r.outT ? E.fmtTime(r.outT.time) : '—'}</td>
            <td class="num">${r.minutes != null ? r.minutes + ' 分' : '—'}</td>
            <td class="num">${r.inT ? r.inT.counted_n : '—'} ／ ${r.outT ? r.outT.counted_n : '—'}</td>
            <td>${r.closeT ? esc(r.closeT.result) : (r.shift.is_last ? '—' : '')}</td>
            <td>${tag(r.status, r.kind)}</td>
            <td>${r.note ? esc(r.note.reason) : `<button class="btn sm" data-note="${r.shift.shift_id}">補註</button>`}</td></tr>`).join('') || `<tr><td colspan="10" class="empty">沒有符合的紀錄</td></tr>`}</tbody>
        </table></div>
        <p class="legend-note">漏簽只作標示，不作懲處依據。原始紀錄不可刪改，更正以補註方式保留原因。本頁查閱已記錄於查閱紀錄。</p>
      </div>`;
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { ui.attFilter = b.dataset.f; renderPage(); }));
    $('#attName').addEventListener('change', e => { ui.attName = e.target.value.trim(); renderPage(); });
    el.querySelectorAll('[data-note]').forEach(b => b.addEventListener('click', () => noteDrawer(b.dataset.note)));
    $('#attExport').addEventListener('click', () => exportSheet('清潔出勤', [['日期', '班別', '清潔人員', '簽到', '簽退', '停留分鐘', '到班點數', '離班點數', '關閉回報', '狀態', '補註']].concat(
      E.attendance().map(r => [r.shift.date, r.shift.start + '-' + r.shift.end, r.name, r.inT ? E.fmtTime(r.inT.time) : '', r.outT ? E.fmtTime(r.outT.time) : '', r.minutes ?? '', r.inT ? r.inT.counted_n : '', r.outT ? r.outT.counted_n : '', r.closeT ? r.closeT.result : '', r.status, r.note ? r.note.reason : '']))));
  }
  function noteDrawer(shiftId) {
    const sh = E.S.shifts.find(s => s.shift_id === shiftId);
    openDrawer(`<h3>補註班別 ${esc(shiftId)}</h3><p class="hint">${sh.date} ${sh.start}–${sh.end}．補註不會修改原始紀錄</p>
      <div class="field"><label>原因</label><textarea id="noteText" rows="4" placeholder="例如：已電話確認到場，讀卡機當日電量不足"></textarea></div>
      <div class="toolbar" style="margin-top:14px"><button class="btn primary" id="noteSave">儲存補註</button><button class="btn" data-close>取消</button></div>`);
    $('#noteSave').addEventListener('click', () => {
      const v = $('#noteText').value.trim(); if (!v) { toast('請填寫補註原因', 'warn'); return; }
      E.S.notes.push({ target: shiftId, reason: v, user: user.account, time: E.S.sim.now }); E.save(); closeDrawer(); renderPage(); toast('已新增補註');
    });
  }

  // ---------- 人流統計與校正 ----------
  function flow(el) {
    const S = E.S, day = reportDay(), upto = uptoFor(day);
    const c = E.correctionsFor(day, upto), r = c.rates;
    const hrs = E.hourly(day, upto);
    const sum = f => hrs.reduce((s, h) => s + (h[f] || 0), 0);
    const hasTruth = hrs.some(h => h.tIn != null);
    const peak = hrs.reduce((m, h) => h.cIn > m.cIn ? h : m, hrs[0]);
    const full = E.fullStats(day, upto);
    const daily = E.dayKeys().map(k => { const hh = E.hourly(k, uptoFor(k)); const t = hh.some(h => h.tIn != null) ? hh.reduce((s, h) => s + (h.tIn || 0), 0) : null; return { k, raw: hh.reduce((s, h) => s + h.rawIn, 0), rawOut: hh.reduce((s, h) => s + h.rawOut, 0), c: hh.reduce((s, h) => s + h.cIn, 0), t }; });
    el.innerHTML = `
      <div class="toolbar">
        <div class="field" style="flex-direction:row;align-items:center;gap:8px"><label>報表日期</label><select id="day">${dayOptions(day)}</select></div>
        ${hasTruth ? `<label style="display:flex;gap:6px;align-items:center;color:var(--text-2)"><input type="checkbox" id="truth" ${ui.showTruth ? 'checked' : ''}>顯示模擬真實值（僅 Demo 驗證）</label>` : ''}
        <div class="spacer"></div><button class="btn" id="flowExport">匯出 Excel</button>
      </div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card kpi"><div class="label">進入人次</div><div class="value">${n0(sum('cIn'))}</div><div class="foot">原始 ${sum('rawIn')}${hasTruth ? `．真實 ${sum('tIn')}` : ''}</div></div>
        <div class="card kpi"><div class="label">離開人次</div><div class="value">${n0(sum('cOut'))}</div><div class="foot">原始 ${sum('rawOut')}${hasTruth ? `．真實 ${sum('tOut')}` : ''}</div></div>
        <div class="card kpi"><div class="label">尖峰時段</div><div class="value">${peak.h}:00</div><div class="foot">約 ${n0(peak.cIn)} 人次進入</div></div>
        <div class="card kpi"><div class="label">「已滿」次數</div><div class="value">${full.count}<small>次</small></div><div class="foot">累計約 ${full.minutes} 分鐘（上限 ${S.settings.capacity} 人）</div></div>
      </div>
      <div class="grid g-2-1" style="margin-bottom:16px">
        <div class="card"><div class="card-head"><div><h3>各時段離開人次：原始 vs 校正後</h3><p class="hint">出口偵測率低，原始離開人次大幅偏少；校正後應接近進入人次</p></div></div><div class="chart-box tall"><canvas id="cFlow"></canvas></div></div>
        <div class="card">
          <h3>偵測率</h3><p class="hint">${day} 使用的參數</p>
          <div class="grid g2" style="gap:10px;margin-bottom:12px">
            <div class="kpi"><div class="label">進入偵測率 r_in</div><div class="value" style="font-size:24px">${n2(r.rin)}</div></div>
            <div class="kpi"><div class="label">出來偵測率 r_out</div><div class="value" style="font-size:24px">${n2(r.rout)}</div></div>
            <div class="kpi"><div class="label">k（近 ${r.kDays} 日出／進）</div><div class="value" style="font-size:24px">${n2(r.k)}</div></div>
            <div class="kpi"><div class="label">差額分配 w_out</div><div class="value" style="font-size:24px">${n2(r.wOut)}</div></div>
          </div>
          <div class="formula">r_out ＝ r_in × k；估計進入 ＝ <code>I ÷ r_in</code>，估計出來 ＝ <code>O ÷ r_out</code>；差額 D 依 w_in、w_out 分配。<br><br>r_in 狀態：${esc(r.rinInfo.status)}</div>
        </div>
      </div>
      <div class="card" style="margin-bottom:16px">
        <div class="card-head"><div><h3>校正紀錄</h3><p class="hint">每兩小時定時、清潔人員簽到退點數及關門確認時各校正一次；差額超過 ${S.settings.diff_threshold} 人標示為計數異常</p></div></div>
        <div class="table-wrap scroll-y"><table>
          <thead><tr><th>時段</th><th>觸發</th><th class="num">N0</th><th class="num">測到 I／O</th><th class="num">估計進／出</th><th class="num">初算 N</th><th class="num">N1</th><th class="num">差額 D</th><th class="num">校正後進／出</th><th>結果</th></tr></thead>
          <tbody>${c.rows.map(p => `<tr>
            <td>${E.fmtTime(p.from)}–${E.fmtTime(p.to)}</td>
            <td>${tag(p.trig, p.trig === '點數' ? 'info' : p.trig === '關門確認' ? 'mute' : 'ok')}${p.who ? ' ' + esc(p.who) : ''}</td>
            <td class="num">${p.N0}</td><td class="num">${p.I}／${p.O}</td><td class="num">${n0(p.estIn)}／${n0(p.estOut)}</td>
            <td class="num">${p.raw.toFixed(1)}</td><td class="num"><b>${p.N1}</b></td><td class="num">${p.D.toFixed(1)}</td>
            <td class="num">${n0(p.cin)}／${n0(p.cout)}</td>
            <td>${p.anomaly ? tag('計數異常', 'bad') : p.floor ? tag('以測到人數為下限', 'warn') : tag('正常', 'ok')}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">此日尚無校正紀錄</td></tr>'}</tbody>
        </table></div>
      </div>
      <div class="card">
        <div class="card-head"><div><h3>每日彙總</h3><p class="hint">${hasTruth ? '誤差＝（校正後 − 真實）÷ 真實；原始誤差顯示感測器少算的程度' : ''}</p></div></div>
        <div class="table-wrap"><table>
          <thead><tr><th>日期</th><th class="num">原始進入</th><th class="num">原始離開</th><th class="num">校正後進入</th>${hasTruth ? '<th class="num">真實進入</th><th class="num">原始誤差</th><th class="num">校正後誤差</th>' : ''}</tr></thead>
          <tbody>${daily.slice().reverse().map(d => `<tr><td>${d.k}</td><td class="num">${d.raw}</td><td class="num">${d.rawOut}</td><td class="num">${n0(d.c)}</td>
            ${hasTruth ? `<td class="num">${d.t ?? '—'}</td><td class="num">${d.t ? ((d.raw - d.t) / d.t * 100).toFixed(1) + '%' : '—'}</td><td class="num">${d.t ? ((d.c - d.t) / d.t * 100).toFixed(1) + '%' : '—'}</td>` : ''}</tr>`).join('')}</tbody>
        </table></div>
      </div>`;
    $('#day').addEventListener('change', e => { ui.reportDay = e.target.value; renderPage(); });
    const tc = $('#truth'); if (tc) tc.addEventListener('change', e => { ui.showTruth = e.target.checked; renderPage(); });
    const ds = [
      { type: 'bar', label: '原始離開', data: hrs.map(h => h.rawOut), backgroundColor: '#e7c58c', borderRadius: 4 },
      { type: 'bar', label: '校正後離開', data: hrs.map(h => Math.round(h.cOut)), backgroundColor: '#2f7a69', borderRadius: 4 },
      { type: 'line', label: '校正後進入', data: hrs.map(h => Math.round(h.cIn)), borderColor: '#2f6db3', backgroundColor: '#2f6db3', tension: .3, pointRadius: 2 },
    ];
    if (hasTruth && ui.showTruth) ds.push({ type: 'line', label: '真實離開', data: hrs.map(h => h.tOut), borderColor: '#c2412d', backgroundColor: '#c2412d', borderDash: [5, 4], tension: .3, pointRadius: 0 });
    charts.flow = new Chart($('#cFlow'), { data: { labels: hrs.map(h => h.h + ':00'), datasets: ds }, options: chartOpts() });
    $('#flowExport').addEventListener('click', () => {
      const rows = [['時段', '觸發', '執行者', 'N0', '測到進入', '測到離開', 'r_in', 'r_out', '估計進入', '估計離開', '初算N', 'N1', '差額D', '校正後進入', '校正後離開', '計數異常']]
        .concat(c.rows.map(p => [E.fmtTime(p.from) + '-' + E.fmtTime(p.to), p.trig, p.who, p.N0, p.I, p.O, +p.rin.toFixed(3), +p.rout.toFixed(3), +p.estIn.toFixed(1), +p.estOut.toFixed(1), +p.raw.toFixed(1), p.N1, +p.D.toFixed(1), Math.round(p.cin), Math.round(p.cout), p.anomaly ? '是' : '']));
      const hr = [['時段', '原始進入', '原始離開', '校正後進入', '校正後離開']].concat(hrs.map(h => [h.h + ':00', h.rawIn, h.rawOut, Math.round(h.cIn), Math.round(h.cOut)]));
      exportBook('人流報表_' + day, { '校正紀錄': rows, '各時段人次': hr });
    });
  }

  // ---------- 門禁與開放時段 ----------
  function access(el) {
    const S = E.S, st = E.liveStatus();
    const cl = E.closures();
    const locks = S.lockEvents.filter(e => e.time <= S.sim.now).slice().sort((a, b) => b.time - a.time);
    el.innerHTML = `
      <div class="grid g3" style="margin-bottom:16px">
        <div class="card"><h3>目前門鎖</h3><p class="hint">只鎖外側；內側一律以機械把手或推桿開門</p>
          <div class="door-visual"><div class="door ${st.lock.locked ? 'locked' : 'unlocked'}"></div>
            <div><div style="font-size:20px;font-weight:700">${esc(st.lock.text)}</div><div class="hint" style="margin:4px 0 0">${stateText(st.state)}．${esc(st.reason)}</div>
            <div style="margin-top:8px">${tag('斷電時自動解鎖', 'info')}</div></div></div>
        </div>
        <div class="card"><h3>一般開放時段</h3><p class="hint">開放時自動解鎖外側，結束時自動上鎖</p>
          <div class="toolbar"><div class="field"><label>開始</label>${timeSelect('openT', S.settings.open)}</div><div class="field"><label>結束</label>${timeSelect('closeT', S.settings.close)}</div></div>
          <button class="btn primary" id="saveHours" ${user.role !== '管理人員' ? 'disabled' : ''}>儲存開放時段</button>
          <p class="legend-note">開放邊界（23:59 或 24:00）仍待公所確認</p>
        </div>
        <div class="card"><h3>新增臨時封閉</h3><p class="hint">例如颱風陸上警報；臨時封閉優先於一般開放</p>
          <div class="grid" style="gap:8px"><div class="field"><label>開始</label><div class="toolbar" style="margin:0">${dateSelect('cSd')}${timeSelect('cSt', '14:00')}</div></div><div class="field"><label>結束</label><div class="toolbar" style="margin:0">${dateSelect('cEd', E.dayKey(E.S.sim.now + E.DAY))}${timeSelect('cEt', '08:00')}</div></div><div class="field"><label>原因</label><input type="text" id="cN" placeholder="颱風陸上警報"></div></div>
          <button class="btn primary" style="margin-top:10px" id="addClo" ${user.role !== '管理人員' ? 'disabled' : ''}>新增封閉時段</button>
        </div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>現場狀態判定</h3><p class="hint">目前符合的規則以底色標示</p>
          <div class="table-wrap"><table><thead><tr><th>條件／規則</th><th>開放中</th><th>已滿</th><th>一般關閉</th><th>臨時封閉</th></tr></thead><tbody>
            ${[['位於臨時封閉時段', '否', '否', '否', '是'], ['位於一般開放時段', '是', '是', '否', '—'], ['估計在場人數 ≥ 上限', '否', '是', '—', '—'], ['燈號', '開放中', '已滿', '已關閉', '已關閉'], ['外側門鎖', '解鎖', '解鎖', '上鎖', '上鎖'], ['內側', '可開', '可開', '可開', '可開']]
              .map(r => `<tr><td>${r[0]}</td>${r.slice(1).map((v, i) => `<td style="${'R' + (i + 1) === st.rule ? 'background:#e3f0ec;font-weight:600' : ''}">${v}</td>`).join('')}</tr>`).join('')}
          </tbody></table></div>
          <h3 style="margin-top:18px">臨時封閉清單</h3>
          <div class="table-wrap"><table><thead><tr><th>開始</th><th>結束</th><th>原因</th><th></th></tr></thead><tbody>
            ${cl.map(c => `<tr><td>${E.fmt(c.s)}</td><td>${E.fmt(c.e)}</td><td>${esc(c.note)}</td><td>${user.role === '管理人員' ? `<button class="btn sm danger" data-delclo="${esc(c.schedule_id)}">移除</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">沒有臨時封閉</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card"><h3>門鎖紀錄</h3><p class="hint">自動上鎖、自動解鎖、刷卡開門、斷電解鎖與復電</p>
          <div class="table-wrap scroll-y"><table><thead><tr><th>時間</th><th>事件</th><th>卡號</th><th>備註</th></tr></thead><tbody>
            ${locks.map(e => `<tr><td>${E.fmt(e.time)}</td><td>${tag(e.type, e.type === '斷電解鎖' ? 'bad' : e.type === '刷卡開門' ? 'info' : e.type === '自動上鎖' ? 'mute' : 'ok')}</td><td>${esc(e.card_no || '—')}</td><td>${esc(e.note || '')}</td></tr>`).join('')}
          </tbody></table></div>
        </div>
      </div>`;
    $('#saveHours').addEventListener('click', () => { if ($('#closeT').value <= $('#openT').value) { toast('結束時間必須晚於開始時間', 'warn'); return; } S.settings.open = $('#openT').value; S.settings.close = $('#closeT').value; E.clearCache(); E.save(); toast('已更新開放時段，同步後套用到現場設備'); renderShell(); });
    $('#addClo').addEventListener('click', () => {
      const s = $('#cSd').value + ' ' + $('#cSt').value, e = $('#cEd').value + ' ' + $('#cEt').value;
      if (E.parse(e) <= E.parse(s)) { toast('結束時間必須晚於開始時間', 'warn'); return; }
      S.schedules.push({ schedule_id: 'S' + String(S.schedules.length + 1).padStart(3, '0'), schedule_type: '臨時封閉', start: s, end: e, note: $('#cN').value || '臨時封閉', set_by: user.name });
      E.clearCache(); E.save(); toast('已新增臨時封閉'); renderShell();
    });
    el.querySelectorAll('[data-delclo]').forEach(b => b.addEventListener('click', () => { S.schedules = S.schedules.filter(x => x.schedule_id !== b.dataset.delclo); E.clearCache(); E.save(); renderShell(); }));
  }

  // ---------- 異常處理 ----------
  function incidents(el) {
    const S = E.S;
    let rows = S.incidents.slice().sort((a, b) => b.time - a.time);
    if (ui.incFilter === '未完成') rows = rows.filter(i => i.status !== '已完成');
    else if (ui.incFilter !== '全部') rows = rows.filter(i => i.status === ui.incFilter);
    const c = s => S.incidents.filter(i => i.status === s).length;
    el.innerHTML = `
      <div class="grid g3" style="margin-bottom:16px">
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--bad)"></span>待處理</div><div class="value">${c('待處理')}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--warn)"></span>處理中</div><div class="value">${c('處理中')}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--ok)"></span>已完成</div><div class="value">${c('已完成')}</div></div>
      </div>
      <div class="card">
        <div class="toolbar"><div class="seg">${['未完成', '待處理', '處理中', '已完成', '全部'].map(s => `<button data-f="${s}" class="${ui.incFilter === s ? 'on' : ''}">${s}</button>`).join('')}</div><div class="spacer"></div><button class="btn primary" id="newInc">新增異常</button></div>
        <div class="table-wrap"><table><thead><tr><th>編號</th><th>發生時間</th><th>來源</th><th>類型</th><th>說明</th><th>處理人員</th><th>狀態</th><th></th></tr></thead><tbody>
          ${rows.map(i => `<tr><td>${esc(i.incident_id)}</td><td>${E.fmt(i.time)}</td><td>${esc(i.source)}</td><td>${esc(i.type)}</td><td style="white-space:normal;min-width:220px">${esc(i.desc)}</td><td>${esc(i.assignee || '—')}</td>
            <td>${tag(i.status, i.status === '已完成' ? 'ok' : i.status === '處理中' ? 'warn' : 'bad')}</td><td><button class="btn sm" data-inc="${esc(i.incident_id)}">處理</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">沒有符合的異常</td></tr>'}
        </tbody></table></div>
      </div>`;
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { ui.incFilter = b.dataset.f; renderPage(); }));
    el.querySelectorAll('[data-inc]').forEach(b => b.addEventListener('click', () => incDrawer(b.dataset.inc)));
    $('#newInc').addEventListener('click', () => {
      openDrawer(`<h3>新增異常</h3><div class="grid" style="gap:10px">
        <div class="field"><label>類型</label><select id="niType">${['門扇', '菸桶', '環境髒亂', '設備故障', '電量不足', '其他'].map(t => `<option>${t}</option>`).join('')}</select></div>
        <div class="field"><label>說明</label><textarea id="niDesc" rows="3"></textarea></div></div>
        <div class="toolbar" style="margin-top:14px"><button class="btn primary" id="niSave">新增</button><button class="btn" data-close>取消</button></div>`);
      $('#niSave').addEventListener('click', () => { const d = $('#niDesc').value.trim(); if (!d) { toast('請填寫說明', 'warn'); return; } E.addIncident({ source: '人工回報', type: $('#niType').value, desc: d }); closeDrawer(); renderShell(); toast('已新增異常'); });
    });
  }
  function incDrawer(id) {
    const i = E.S.incidents.find(x => x.incident_id === id);
    openDrawer(`<h3>${esc(i.incident_id)}．${esc(i.type)}</h3>
      <div class="row"><span>發生時間</span><span>${E.fmt(i.time)}</span></div>
      <div class="row"><span>來源</span><span>${esc(i.source)}</span></div>
      <div class="row"><span>說明</span><span>${esc(i.desc)}</span></div>
      <div class="grid" style="gap:10px;margin-top:14px">
        <div class="field"><label>處理人員</label><select id="iA">${['', '設備維護 李先生', '承辦人員 黃小姐', '清潔廠商 王組長'].map(a => `<option ${a === i.assignee ? 'selected' : ''} value="${a}">${a || '（未指派）'}</option>`).join('')}</select></div>
        <div class="field"><label>狀態</label><select id="iS">${['待處理', '處理中', '已完成'].map(s => `<option ${s === i.status ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
        <div class="field"><label>處理結果</label><textarea id="iR" rows="3">${esc(i.resolution)}</textarea></div>
      </div>
      <div class="toolbar" style="margin-top:14px"><button class="btn primary" id="iSave">儲存</button><button class="btn" data-close>關閉</button></div>
      <h3 style="margin-top:18px;font-size:14px">處理紀錄</h3>
      <div class="timeline">${(i.log || []).slice().reverse().map(l => `<div class="tl-item"><div class="time">${E.fmt(l.time).slice(5)}</div><div class="bar"><i></i></div><div>${esc(l.text)}</div></div>`).join('') || '<div class="hint">尚無紀錄</div>'}</div>`);
    $('#iSave').addEventListener('click', () => {
      const a = $('#iA').value, s = $('#iS').value, r = $('#iR').value.trim();
      if (s === '已完成' && !r) { toast('完成前請填寫處理結果', 'warn'); return; }
      i.log = i.log || []; i.log.push({ time: E.S.sim.now, text: `${user.name}：${i.status} → ${s}${a !== i.assignee ? `，指派 ${a || '無'}` : ''}${r && r !== i.resolution ? `，結果：${r}` : ''}` });
      i.assignee = a; i.status = s; i.resolution = r; E.save(); closeDrawer(); renderShell(); toast('已更新異常狀態');
    });
  }

  // ---------- 現場裝置模擬 ----------
  function device(el) {
    const S = E.S, st = E.liveStatus();
    const day = E.dayKey(S.sim.now);
    const hrs = E.hourly(day, S.sim.now);
    const todayIn = hrs.reduce((s, h) => s + h.cIn, 0);
    const sh = S.shifts.filter(s => s.date === day);
    const p = ui.pending;
    el.innerHTML = `
      <div class="device-stage">
        <div class="kiosk">
          <div class="screen">
            <div class="title">現場顯示．信義商圈吸菸區 A．${E.fmtTime(S.sim.now)}</div>
            <div class="sign ${st.state}">${stateText(st.state)}</div>
            <div class="stats"><div><b>${st.occ}</b><span>目前在場</span></div><div><b>${S.settings.capacity}</b><span>容量上限</span></div><div><b>${n0(todayIn)}</b><span>今日人次</span></div></div>
            <div class="lock-line"><span>外側門鎖：${esc(st.lock.text)}</span><span>內側：隨時可開</span></div>
            <div class="msg" id="kmsg">${esc(ui.kioskMsg)}</div>
          </div>
          <div class="reader">
            ${p ? `<div style="font-size:13px;color:#cfe0da">${esc(p.cleaner.name)} ${esc(p.type)}：請輸入目前區內人數（含自己）　<b style="font-size:20px;color:#fff">${esc(p.num || '')}</b></div>
              <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(k => `<button data-k="${k}">${k}</button>`).join('')}</div>
              <div class="sub-actions"><button data-k="back">倒退</button><button data-k="ok" style="border-color:#6fd1a8;color:#fff">確認送出</button><button data-k="cancel">取消</button></div>`
            : `<div style="font-size:12px;color:#8fa6a0">感應卡（點一下即感應）</div>
              <div class="cards">${S.cleaners.map(c => `<button class="nfc-card" data-card="${esc(c.card_no)}">${esc(c.name)}<small>${esc(c.card_no)}${c.status !== '啟用' ? '．停用' : ''}</small></button>`).join('')}</div>
              <div class="sub-actions"><button id="kClose">最後一班：關閉回報</button><button id="kInc">回報異常</button></div>`}
          </div>
        </div>
        <div class="grid" style="align-content:start">
          <div class="card"><h3>人流感測器（沿用現有設備）</h3><p class="hint">按鈕代表實際有人進出。現有感測器進入大多測得到、多人並肩時會漏算；離開大約每 3～4 人才測到 1 人。系統把每次測到的離開換算成約 3.5 人，所以在場人數會跳著減少，並在兩小時定時或清潔人員點數時校正。</p>
            <div class="counter-btns">
              <button class="btn" data-flow="1,1">＋1 人進入</button><button class="btn" data-flow="0,1">＋1 人離開</button>
              <button class="btn" data-flow="1,2">2 人並肩進入</button><button class="btn" data-flow="0,2">2 人並肩離開</button>
              <button class="btn" data-flow="1,6">一群 6 人進入</button>
            </div>
          </div>
          <div class="card"><h3>今日班別</h3>
            <div class="table-wrap"><table><thead><tr><th>班別</th><th>排班</th><th>狀態</th></tr></thead><tbody>
            ${E.attendance().filter(a => a.shift.date === day).map(a => `<tr><td>${a.shift.start}–${a.shift.end}${a.shift.is_last ? ' ' + tag('最後一班', 'info') : ''}</td><td>${esc(a.shift.cleaner || a.name)}</td><td>${tag(a.status, a.kind)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">今日沒有班別</td></tr>'}
            </tbody></table></div>
            <p class="legend-note">提示：時鐘移到 10:00–12:00 或 22:00–24:00 才能簽到；「到 23:40」可直接示範最後一班關閉回報。</p>
          </div>
          <div class="card"><h3>電源與同步</h3><p class="hint">現場無網路，紀錄先存在現場控制器，同步後才進入後台</p>
            <div class="toolbar"><button class="btn ${S.sim.power ? 'danger' : 'primary'}" id="pwr">${S.sim.power ? '模擬斷電' : '恢復供電'}</button><button class="btn primary" id="syncBtn">同步現場資料（${S.sync.pending} 筆待同步）</button></div>
            <p class="legend-note">斷電時門鎖自動解鎖（斷電開啟型），復電後會把關閉時段的未上鎖期間記為異常。</p>
          </div>
        </div>
      </div>`;
    const setMsg = m => { ui.kioskMsg = m; const k = $('#kmsg'); if (k) k.textContent = m; };
    el.querySelectorAll('[data-card]').forEach(b => b.addEventListener('click', () => {
      const r = E.tap(b.dataset.card);
      if (r.action === 'count') { ui.pending = { card: b.dataset.card, type: r.type, shift: r.shift, cleaner: r.cleaner, num: '' }; ui.kioskMsg = `${r.cleaner.name} ${r.type}：請輸入目前區內人數（含自己），系統會立即校正人流。`; renderPage(); }
      else { setMsg(r.msg); if (!r.ok) toast(r.msg, 'warn'); renderShell(); }
    }));
    el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      if (k === 'cancel') { ui.pending = null; ui.kioskMsg = '已取消。'; renderPage(); return; }
      if (k === 'back') { p.num = (p.num || '').slice(0, -1); renderPage(); return; }
      if (k === 'ok') {
        if (p.num === '' || p.num == null) { toast('請先輸入區內人數', 'warn'); return; }
        const n = Number(p.num);
        if (n < 1) { toast('區內人數含自己，至少為 1', 'warn'); return; }
        if (n > S.settings.nmax + 10) { toast('人數過大，請重新確認', 'warn'); return; }
        const before = E.occupancyNow();
        E.confirmTap(p.card, p.type, p.shift.shift_id, n);
        ui.kioskMsg = `${p.cleaner.name} ${p.type}成功。點數 ${n} 人（系統原估 ${before} 人），已依點數校正人流。`;
        ui.pending = null; renderShell(); toast(`${p.type}完成，人流已校正`); return;
      }
      if ((p.num || '').length < 2) p.num = (p.num || '') + k;
      renderPage();
    }));
    const kc = $('#kClose');
    if (kc) kc.addEventListener('click', () => {
      const last = sh.find(s => s.is_last);
      const c = S.cleaners.find(x => x.name === (last && last.cleaner)) || S.cleaners.find(x => x.status === '啟用');
      let r = E.closingReport(c.card_no);
      if (r.needResult) {
        openDrawer(`<h3>關閉時區內仍有人</h3><p class="hint">系統估計區內還有 ${r.occ} 人。請巡視後選擇處理結果。系統不會因此把人鎖在裡面。</p>
          <div class="grid" style="gap:8px">${['已請離開', '計數誤差', '無法處理'].map(x => `<button class="btn" data-res="${x}">${x}</button>`).join('')}</div>`);
        document.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', () => { r = E.closingReport(c.card_no, b.dataset.res); closeDrawer(); setMsg(r.msg); renderShell(); }));
        return;
      }
      setMsg(r.msg); if (!r.ok) toast(r.msg, 'warn'); renderShell();
    });
    const ki = $('#kInc');
    if (ki) ki.addEventListener('click', () => {
      openDrawer(`<h3>現場回報異常</h3><p class="hint">清潔人員在讀卡機選擇類型後感應卡片</p>
        <div class="grid g2" style="gap:8px">${['門扇', '菸桶', '環境髒亂', '其他'].map(t => `<button class="btn" data-it="${t}">${t}</button>`).join('')}</div>`);
      document.querySelectorAll('[data-it]').forEach(b => b.addEventListener('click', () => { const id = E.addIncident({ source: '人工回報', type: b.dataset.it, desc: '現場回報：' + b.dataset.it }); E.S.sync.pending++; E.save(); closeDrawer(); setMsg(`已記錄異常 ${id}，同步後通知管理人員。`); renderShell(); }));
    });
    el.querySelectorAll('[data-flow]').forEach(b => b.addEventListener('click', () => { const [d, n] = b.dataset.flow.split(',').map(Number); const before = E.occupancyNow(); const r = E.flow(d, n); const after = E.occupancyNow(); ui.kioskMsg = `實際${d ? '進入' : '離開'} ${n} 人，感測器測到 ${r.detected} 人；目前在場 ${before} → ${after} 人。${!d && r.detected === 0 ? '出口感測器常漏算，系統會用偵測率補估，並在下次校正時修正。' : ''}`; renderShell(); }));
    $('#pwr').addEventListener('click', () => { E.setPower(!S.sim.power); ui.kioskMsg = S.sim.power ? '已恢復供電。' : '斷電：外側門鎖已自動解鎖，內側仍可自由開門。'; renderShell(); });
    $('#syncBtn').addEventListener('click', () => { const n = E.sync(); toast(`同步完成，上傳 ${n} 筆紀錄`); renderShell(); });
  }

  // ---------- 資料匯入匯出 ----------
  function data(el) {
    const S = E.S;
    el.innerHTML = `
      <div class="grid g2" style="margin-bottom:16px">
        <div class="card"><h3>匯入 Excel</h3><p class="hint">格式同 Demo 資料（清潔人員、班別、感應紀錄、人流事件等工作表）。匯入後會取代目前資料。</p>
          <input type="file" id="file" accept=".xlsx,.xls"><div class="toolbar" style="margin-top:12px"><a class="btn" href="data/demo-data.xlsx" download>下載 Demo 資料 Excel</a></div>
        </div>
        <div class="card"><h3>匯出報表</h3><p class="hint">匯出目前系統中的資料（含校正後人數）</p>
          <div class="toolbar"><button class="btn" id="exAll">匯出整合報表</button><button class="btn" id="exAccess">匯出查閱紀錄</button></div>
          <h3 style="margin-top:18px">重設</h3><p class="hint">清除模擬操作，回到原始 Demo 資料</p><button class="btn danger" id="reset">重設為 Demo 資料</button>
        </div>
      </div>
      <div class="card"><h3>目前資料量</h3>
        <div class="grid g4" style="margin-top:8px">
          ${[['人流事件', S.events.length], ['感應紀錄', S.taps.length], ['班別', S.shifts.length], ['門鎖紀錄', S.lockEvents.length], ['異常', S.incidents.length], ['清潔人員', S.cleaners.length], ['臨時封閉', E.closures().length], ['資料期間', E.dayKeys()[0] + ' ～ ' + E.dayKeys().slice(-1)[0]]]
            .map(([k, v]) => `<div class="kpi"><div class="label">${k}</div><div class="value" style="font-size:${typeof v === 'string' ? 15 : 24}px">${typeof v === 'number' ? v.toLocaleString() : v}</div></div>`).join('')}
        </div>
      </div>`;
    $('#file').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        const r = E.importWorkbook(wb, XLSX);
        toast(`匯入完成：人流事件 ${r.events} 筆、感應 ${r.taps} 筆、班別 ${r.shifts} 筆`); renderShell();
      } catch (err) { toast('匯入失敗：' + err.message, 'bad'); }
    });
    $('#exAll').addEventListener('click', () => {
      const daily = [['日期', '原始進入', '原始離開', '校正後進入', '校正後離開', '已滿次數', '已滿分鐘']].concat(E.dayKeys().map(k => { const up = uptoFor(k); const h = E.hourly(k, up); const f = E.fullStats(k, up); return [k, h.reduce((s, x) => s + x.rawIn, 0), h.reduce((s, x) => s + x.rawOut, 0), Math.round(h.reduce((s, x) => s + x.cIn, 0)), Math.round(h.reduce((s, x) => s + x.cOut, 0)), f.count, f.minutes]; }));
      const att = [['日期', '班別', '清潔人員', '簽到', '簽退', '狀態']].concat(E.attendance().map(r => [r.shift.date, r.shift.start + '-' + r.shift.end, r.name, r.inT ? E.fmtTime(r.inT.time) : '', r.outT ? E.fmtTime(r.outT.time) : '', r.status]));
      const inc = [['編號', '時間', '來源', '類型', '說明', '狀態', '處理人員', '結果']].concat(S.incidents.map(i => [i.incident_id, E.fmt(i.time), i.source, i.type, i.desc, i.status, i.assignee, i.resolution]));
      const lk = [['時間', '事件', '卡號', '備註']].concat(S.lockEvents.map(e => [E.fmt(e.time), e.type, e.card_no, e.note || '']));
      const sheets = { '每日人流': daily, '異常處理': inc, '門鎖紀錄': lk };
      if (user.role === '管理人員') sheets['清潔出勤'] = att;
      exportBook('整合報表', sheets);
    });
    $('#exAccess').addEventListener('click', () => exportSheet('查閱紀錄', [['時間', '帳號', '查閱內容']].concat(S.accessLog.map(a => [E.fmt(a.time), a.user, a.target]))));
    $('#reset').addEventListener('click', () => { if (confirm('確定要清除所有模擬操作並重設為 Demo 資料嗎？')) { E.reset(); ui.pending = null; toast('已重設為 Demo 資料'); renderShell(); } });
  }

  // ---------- 系統設定 ----------
  function settings(el) {
    const S = E.S, st = S.settings;
    el.innerHTML = `
      <div class="grid g2">
        <div class="card"><h3>人流與容量</h3><p class="hint">Nmax 與異常門檻待公所確認</p>
          <div class="grid g2" style="gap:12px">
            <div class="field"><label>容量上限（人）</label><input type="number" id="sCap" value="${st.capacity}" min="1"></div>
            <div class="field"><label>區內最多可能人數 Nmax</label><input type="number" id="sNmax" value="${st.nmax}" min="1"></div>
            <div class="field"><label>計數異常門檻（人）</label><input type="number" id="sThr" value="${st.diff_threshold}" min="1"></div>
            <div class="field"><label>定時校正間隔（小時）</label><input type="number" id="sInt" value="${st.calib_interval_h}" min="1" max="8"></div>
            <div class="field"><label>偵測率計算天數</label><input type="number" id="sWin" value="${st.rate_window_days}" min="1"></div>
            <div class="field"><label>估計 r_in 所需點數筆數</label><input type="number" id="sMin" value="${st.min_counts_for_rin}" min="3"></div>
          </div>
          <button class="btn primary" style="margin-top:14px" id="sSave">儲存設定</button>
        </div>
        <div class="card"><h3>清潔人員與感應卡</h3><p class="hint">停用後保留歷史紀錄，停用的卡感應時不計出勤</p>
          <div class="table-wrap"><table><thead><tr><th>編號</th><th>姓名</th><th>卡號</th><th>狀態</th><th></th></tr></thead><tbody>
            ${S.cleaners.map(c => `<tr><td>${esc(c.cleaner_id)}</td><td>${esc(c.name)}</td><td>${esc(c.card_no)}</td><td>${tag(c.status, c.status === '啟用' ? 'ok' : 'mute')}</td><td><button class="btn sm" data-tog="${esc(c.cleaner_id)}">${c.status === '啟用' ? '停用' : '啟用'}</button></td></tr>`).join('')}
          </tbody></table></div>
          <div class="toolbar" style="margin-top:12px;align-items:flex-end"><div class="field"><label>姓名</label><input type="text" id="nName" style="width:120px"></div><div class="field"><label>感應卡號</label><input type="text" id="nCard" placeholder="NFC-7A30" style="width:150px"></div><button class="btn primary" id="nAdd">新增</button></div>
        </div>
      </div>`;
    $('#sSave').addEventListener('click', () => {
      const v = id => Number($(id).value);
      if (v('#sNmax') < v('#sCap')) { toast('Nmax 不可小於容量上限', 'warn'); return; }
      Object.assign(st, { capacity: v('#sCap'), nmax: v('#sNmax'), diff_threshold: v('#sThr'), calib_interval_h: v('#sInt'), rate_window_days: v('#sWin'), min_counts_for_rin: v('#sMin') });
      E.clearCache(); E.save(); toast('設定已儲存，校正結果已重新計算'); renderShell();
    });
    el.querySelectorAll('[data-tog]').forEach(b => b.addEventListener('click', () => { const c = S.cleaners.find(x => x.cleaner_id === b.dataset.tog); c.status = c.status === '啟用' ? '停用' : '啟用'; E.save(); renderPage(); }));
    $('#nAdd').addEventListener('click', () => {
      const name = $('#nName').value.trim(), card = $('#nCard').value.trim();
      if (!name || !card) { toast('請填寫姓名與卡號', 'warn'); return; }
      if (S.cleaners.some(c => c.card_no === card)) { toast('卡號已存在', 'warn'); return; }
      S.cleaners.push({ cleaner_id: 'C' + String(S.cleaners.length + 1).padStart(2, '0'), name, card_no: card, status: '啟用' }); E.save(); renderPage(); toast('已新增清潔人員');
    });
  }

  // ---------- 抽屜與匯出 ----------
  function openDrawer(html) {
    $('#drawer').innerHTML = `<div class="drawer-back"><div class="drawer">${html}</div></div>`;
    $('.drawer-back').addEventListener('click', e => { if (e.target.classList.contains('drawer-back') || e.target.hasAttribute('data-close')) closeDrawer(); });
  }
  function closeDrawer() { $('#drawer').innerHTML = ''; }
  function exportSheet(name, rows) { exportBook(name, { [name]: rows }); }
  function exportBook(name, sheets) {
    if (!window.XLSX) { toast('匯出元件未載入（需要網路）', 'bad'); return; }
    const wb = XLSX.utils.book_new();
    for (const [k, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), k.slice(0, 31));
    XLSX.writeFile(wb, `${name}_${E.dayKey(E.S.sim.now)}.xlsx`);
  }

  // ---------- 啟動 ----------
  E.load();
  if (!window.Chart) { Chart = function () { return { destroy() { } }; }; }
  renderLogin();
})();
