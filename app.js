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
    { id: 'flow', label: '人流統計', icon: 'users' },
    { id: 'access', label: '門禁與開放時段', icon: 'lock' },
    { id: 'incidents', label: '異常處理', icon: 'alert', badge: true },
    { group: '現場與資料' },
    { id: 'device', label: '現場裝置模擬', icon: 'device' },
    { id: 'data', label: '資料匯入匯出', icon: 'data' },
    { id: 'settings', label: '系統設定', icon: 'gear', adminOnly: true },
  ];

  let user = null;
  let page = 'overview';
  let ui = { reportDay: null, attFilter: '全部', attName: '', incFilter: '全部', pending: null, kioskMsg: '請感應卡片' };

  // ---------- 共用 ----------
  function toast(msg, kind = '') {
    const box = $('#toasts'); const el = document.createElement('div');
    el.className = 'toast ' + kind; el.textContent = msg; box.appendChild(el);
    setTimeout(() => el.remove(), 3600);
  }
  function logAccess(target) { E.S.accessLog.push({ time: E.S.sim.now, user: user.account, target }); E.save(); }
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
    const base = E.dayStart(E.dayKey(E.S.sim.realNow || E.S.sim.now)); const opts = [];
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
        <div class="login-logo"><h1>負壓式吸菸區智慧管理系統</h1></div>
        <p class="sub">信義區公所民政課</p>
        <div class="role-pick">
          <label><input type="radio" name="role" value="管理人員" checked><b>民政課管理人員</b></label>
          <label><input type="radio" name="role" value="維護人員"><b>設備維護人員</b></label>
        </div>
        <div class="grid" style="gap:12px;margin-bottom:18px">
          <div class="field"><label>帳號</label><input type="text" id="acc" value="admin.xinyi"></div>
          <div class="field"><label>密碼</label><input type="password" value="demo1234"></div>
        </div>
        <button class="btn primary" style="width:100%;justify-content:center;padding:10px" type="submit">登入</button>
      </form></div><div class="toast-box" id="toasts"></div>`;
    $('input[value="維護人員"]').addEventListener('change', () => { $('#acc').value = 'tech.lee'; });
    $('input[value="管理人員"]').addEventListener('change', () => { $('#acc').value = 'admin.xinyi'; });
    $('#loginForm').addEventListener('submit', e => {
      e.preventDefault();
      const role = $('input[name=role]:checked').value;
      user = { role, account: $('#acc').value, name: role === '管理人員' ? '承辦人員 黃小姐' : '設備維護 李先生' };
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
          <div class="brand"><b>負壓式吸菸區智慧管理系統</b></div>
          <nav class="nav">${nav}</nav>
          <div class="sidebar-foot"><b>${esc(user.name)}（${esc(user.role)}）</b>${esc(user.account)}<br><button id="logout">登出</button></div>
        </aside>
        <main class="main">
          <div class="topbar">
            <div><div class="crumb">管理後台</div><h2 id="pageTitle"></h2></div>
            <div class="spacer"></div>
            <span class="sync-pill">最後同步 ${E.fmt(E.S.sync.last)}</span>
            <div class="clock">
              <span class="dot" style="background:${st.state === 'open' ? 'var(--ok)' : st.state === 'full' ? 'var(--warn)' : 'var(--text-3)'}"></span>
              <button class="t" id="clockSet">${E.fmt(E.S.sim.now)}</button>
              <button data-clock="10">＋10 分</button><button data-clock="60">＋1 時</button>
            </div>
          </div>
          <div class="content" id="content"></div>
        </main>
      </div>
      <div id="drawer"></div><div class="toast-box" id="toasts"></div>`;
    document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { page = b.dataset.nav; if (page === 'attendance') logAccess('查看清潔出勤'); renderShell(); }));
    $('#logout').addEventListener('click', () => { user = null; renderLogin(); });
    document.querySelectorAll('[data-clock]').forEach(b => b.addEventListener('click', () => moveClock(b.dataset.clock)));
    $('#clockSet').addEventListener('click', openClock);
    renderPage();
  }
  function moveClock(v) { goTo(E.S.sim.now + Number(v) * E.M); }
  function goTo(t) {
    const now = E.S.sim.now;
    if (t <= now) { toast('時間只能往後調', 'warn'); return false; }
    for (let d = E.dayStart(E.dayKey(now)) + E.DAY; d <= t; d += E.DAY) ensureShiftsFor(E.dayKey(d));
    E.setNow(t);
    renderShell();
    return true;
  }
  // 設定時間：日期＋時＋分
  function openClock() {
    const now = E.S.sim.now, d = new Date(now);
    const p2 = n => String(n).padStart(2, '0');
    const today = E.dayKey(now);
    const opt = (n, step, cur) => Array.from({ length: n / step }, (_, i) => i * step).map(v => `<option value="${v}" ${v === cur ? 'selected' : ''}>${p2(v)}</option>`).join('');
    const quick = [['08:00', '開放'], ['10:00', '早班'], ['12:00', ''], ['18:00', ''], ['22:00', '晚班'], ['23:40', ''], ['24:00', '關閉']];
    openDrawer(`<h3>設定時間</h3>
      <div class="row"><span>目前</span><span>${E.fmt(now)}</span></div>
      <label class="clock-field"><span>日期</span><input type="date" id="cDate" value="${today}" min="${today}"></label>
      <label class="clock-field"><span>時間</span><span class="clock-hm"><select id="cH">${opt(24, 1, d.getHours())}</select>：<select id="cM">${opt(60, 5, Math.floor(d.getMinutes() / 5) * 5)}</select></span></label>
      <div class="clock-quick">${quick.map(([t, l]) => `<button class="btn" data-q="${t}">${t}${l ? ' ' + l : ''}</button>`).join('')}</div>
      <div class="toolbar" style="margin-top:16px"><button class="btn primary" id="cGo">前往</button><button class="btn" data-close>取消</button></div>`);
    let nextDay = false; // 24:00 ＝ 隔天 00:00
    const shiftDate = n => { $('#cDate').value = E.dayKey(E.dayStart($('#cDate').value || today) + n * E.DAY + E.H); };
    $('#cDate').addEventListener('change', () => { nextDay = false; });
    document.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
      const [h, m] = b.dataset.q.split(':').map(Number);
      $('#cH').value = String(h % 24); $('#cM').value = String(m);
      if (h === 24 && !nextDay) { shiftDate(1); nextDay = true; }
      else if (h !== 24 && nextDay) { shiftDate(-1); nextDay = false; }
    }));
    $('#cGo').addEventListener('click', () => {
      const day = $('#cDate').value;
      if (!day) { toast('請選擇日期', 'warn'); return; }
      const t = E.dayStart(day) + Number($('#cH').value) * E.H + Number($('#cM').value) * E.M;
      if (goTo(t)) closeDrawer();
    });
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
    const titles = { overview: '總覽', attendance: '清潔出勤', flow: '人流統計', access: '門禁與開放時段', incidents: '異常處理', device: '現場裝置模擬', data: '資料匯入匯出', settings: '系統設定' };
    $('#pageTitle').textContent = titles[page];
    const fn = { overview, attendance, flow, access, incidents, device, data, settings }[page];
    $('#content').innerHTML = '';
    if (page === 'device') fn($('#content'));
    else E.withView(() => fn($('#content'))); // 後台只看得到最後同步前的資料
  }

  // ---------- 總覽 ----------
  function overview(el) {
    const S = E.S, now = S.sim.now, day = E.dayKey(S.sim.realNow || now);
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
              <div class="meta">最後同步 ${E.fmt(now)}．${esc(st.reason)}</div>
              <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${tag('門鎖：' + st.lock.text, st.lock.kind)}${S.sim.power ? tag('電源正常', 'mute') : tag('斷電中', 'bad')}</div>
            </div>
            <div style="text-align:right"><div class="kpi"><div class="label" style="justify-content:flex-end">同步時在場</div><div class="value">${st.occ}<small>/ ${S.settings.capacity} 人</small></div></div></div>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><h3>近期動態</h3></div>
          <div class="timeline">${recentFeed(6)}</div>
        </div>
      </div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--brand)"></span>今日進入人次</div><div class="value">${n0(cIn)}</div><div class="foot">尖峰 ${peak ? peak.h + ':00' : '—'}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--warn)"></span>今日「已滿」</div><div class="value">${full.count}<small>次</small></div><div class="foot">累計 ${full.minutes} 分鐘</div></div>
        ${user.role === '管理人員' ? `<div class="card kpi"><div class="label"><span class="dot" style="background:var(--ok)"></span>今日清潔出勤</div><div class="value">${attOk}<small>/ ${att.length} 班</small></div><div class="foot">${att.map(a => a.shift.start + ' ' + a.status).join('．') || '—'}</div></div>` : ''}
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--bad)"></span>異常</div><div class="value">${openIncidents()}<small>件</small></div><div class="foot">待處理 ${S.incidents.filter(i => i.status === '待處理').length}．處理中 ${S.incidents.filter(i => i.status === '處理中').length}</div></div>
      </div>
      <div class="grid g-2-1">
        <div class="card"><div class="card-head"><h3>今日各時段進入人次</h3></div><div class="chart-box"><canvas id="cToday"></canvas></div></div>
        <div class="card"><div class="card-head"><h3>近 8 日進入人次</h3></div><div class="chart-box"><canvas id="cTrend"></canvas></div></div>
      </div>`;
    el.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { page = b.dataset.go; renderShell(); }));
    const labels = hrs.map(h => h.h + ':00');
    charts.today = new Chart($('#cToday'), {
      type: 'bar', data: { labels, datasets: [{ label: '進入人次', data: hrs.map(h => Math.round(h.cIn)), backgroundColor: '#2f7a69', borderRadius: 4 }] }, options: chartOpts({ legend: false }) });
    charts.trend = new Chart($('#cTrend'), {
      type: 'bar', data: { labels: trend.map(t => t.k.slice(5)), datasets: [{ label: '進入人次', data: trend.map(t => Math.round(t.c)), backgroundColor: trend.map(t => t.k === day ? '#e0a03b' : '#9cc7bb'), borderRadius: 4 }] },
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
    if (user.role === '管理人員') S.taps.filter(t => t.time <= now).slice(-12).forEach(t => items.push({ t: t.time, html: `<b>${esc(t.name)}</b> ${esc(t.type)}${t.result ? '（' + esc(t.result) + '）' : ''}${t.incident_type ? '（' + esc(t.incident_type) + '）' : ''}` }));
    S.lockEvents.filter(e => e.time <= now).slice(-8).forEach(e => items.push({ t: e.time, html: `門鎖：${esc(e.type)}${e.note ? '．' + esc(e.note) : ''}` }));
    S.incidents.filter(i => i.time <= now).slice(-6).forEach(i => items.push({ t: i.time, html: `異常：${esc(i.type)}．${esc(i.desc)}` }));
    return items.sort((a, b) => b.t - a.t).slice(0, n).map(x => `<div class="tl-item"><div class="time">${E.fmt(x.t).slice(5)}</div><div class="bar"><i></i></div><div>${x.html}</div></div>`).join('') || '<div class="empty">尚無紀錄</div>';
  }

  // ---------- 清潔出勤 ----------
  function attendance(el) {
    const S = E.S;
    let rows = E.attendance().filter(r => r.start <= S.sim.now + E.DAY);
    const counts = {}; rows.forEach(r => counts[r.status] = (counts[r.status] || 0) + 1);
    if (ui.attFilter !== '全部') rows = rows.filter(r => r.status === ui.attFilter);
    if (ui.attName) rows = rows.filter(r => r.name.includes(ui.attName));
    const statuses = ['全部', '正常', '未簽退', '未簽到', '未到班', '清潔中'];
    el.innerHTML = `
      <div class="grid g4" style="margin-bottom:16px">
        ${['正常', '未簽退', '未到班', '未簽到'].map(s => `<div class="card kpi"><div class="label">${s}</div><div class="value">${counts[s] || 0}<small>班</small></div></div>`).join('')}
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="seg">${statuses.map(s => `<button data-f="${s}" class="${ui.attFilter === s ? 'on' : ''}">${s}</button>`).join('')}</div>
          <input type="text" id="attName" placeholder="搜尋姓名" value="${esc(ui.attName)}" style="width:140px">
          <div class="spacer"></div>
          <button class="btn" id="attExport">匯出 Excel</button>
        </div>
        <div class="table-wrap scroll-y"><table>
          <thead><tr><th>日期</th><th>班別</th><th>清潔人員</th><th>簽到</th><th>簽退</th><th class="num">停留</th><th>關閉回報</th><th>狀態</th><th>補註</th></tr></thead>
          <tbody>${rows.map(r => `<tr>
            <td>${r.shift.date}</td><td>${r.shift.start}–${r.shift.end}${r.shift.is_last ? ' ' + tag('最後一班', 'info') : ''}</td><td>${esc(r.name)}</td>
            <td>${r.inT ? E.fmtTime(r.inT.time) : '—'}</td><td>${r.outT ? E.fmtTime(r.outT.time) : '—'}</td>
            <td class="num">${r.minutes != null ? r.minutes + ' 分' : '—'}</td>
            <td>${r.closeT ? esc(r.closeT.result) : (r.shift.is_last ? '—' : '')}</td>
            <td>${tag(r.status, r.kind)}</td>
            <td>${r.note ? esc(r.note.reason) : `<button class="btn sm" data-note="${r.shift.shift_id}">補註</button>`}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">沒有符合的紀錄</td></tr>`}</tbody>
        </table></div>
      </div>`;
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { ui.attFilter = b.dataset.f; renderPage(); }));
    $('#attName').addEventListener('change', e => { ui.attName = e.target.value.trim(); renderPage(); });
    el.querySelectorAll('[data-note]').forEach(b => b.addEventListener('click', () => noteDrawer(b.dataset.note)));
    $('#attExport').addEventListener('click', () => E.withView(() => logAccess('匯出清潔出勤') || exportSheet('清潔出勤', [['日期', '班別', '清潔人員', '簽到', '簽退', '停留分鐘', '關閉回報', '狀態', '補註']].concat(
      E.attendance().map(r => [r.shift.date, r.shift.start + '-' + r.shift.end, r.name, r.inT ? E.fmtTime(r.inT.time) : '', r.outT ? E.fmtTime(r.outT.time) : '', r.minutes ?? '', r.closeT ? r.closeT.result : '', r.status, r.note ? r.note.reason : ''])))));
  }
  function noteDrawer(shiftId) {
    const sh = E.S.shifts.find(s => s.shift_id === shiftId);
    openDrawer(`<h3>補註</h3><p class="hint">${sh.date} ${sh.start}–${sh.end}</p>
      <div class="field"><label>原因</label><textarea id="noteText" rows="4"></textarea></div>
      <div class="toolbar" style="margin-top:14px"><button class="btn primary" id="noteSave">儲存補註</button><button class="btn" data-close>取消</button></div>`);
    $('#noteSave').addEventListener('click', () => {
      const v = $('#noteText').value.trim(); if (!v) { toast('請填寫補註原因', 'warn'); return; }
      E.S.notes.push({ target: shiftId, reason: v, user: user.account, time: E.S.sim.now }); E.save(); closeDrawer(); renderPage(); toast('已新增補註');
    });
  }

  // ---------- 人流統計 ----------
  function flow(el) {
    const S = E.S, day = reportDay(), upto = uptoFor(day);
    const hrs = E.hourly(day, upto);
    const sum = f => hrs.reduce((s, h) => s + (h[f] || 0), 0);
    const peak = hrs.reduce((m, h) => h.cIn > m.cIn ? h : m, hrs[0]);
    const full = E.fullStats(day, upto);
    const daily = E.dayKeys().map(k => { const up = uptoFor(k); const hh = E.hourly(k, up); const f = E.fullStats(k, up); return { k, cin: hh.reduce((s, h) => s + h.cIn, 0), cout: hh.reduce((s, h) => s + h.cOut, 0), full: f.count }; });
    el.innerHTML = `
      <div class="toolbar">
        <div class="field" style="flex-direction:row;align-items:center;gap:8px"><label>日期</label><select id="day">${dayOptions(day)}</select></div>
        <div class="spacer"></div><button class="btn" id="flowExport">匯出 Excel</button>
      </div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="card kpi"><div class="label">進入人次</div><div class="value">${n0(sum('cIn'))}</div></div>
        <div class="card kpi"><div class="label">離開人次</div><div class="value">${n0(sum('cOut'))}</div></div>
        <div class="card kpi"><div class="label">尖峰時段</div><div class="value">${peak.h}:00</div></div>
        <div class="card kpi"><div class="label">已滿</div><div class="value">${full.count}<small>次</small></div><div class="foot">累計 ${full.minutes} 分鐘</div></div>
      </div>
      <div class="card" style="margin-bottom:16px">
        <h3>各時段人次</h3><div class="chart-box tall"><canvas id="cFlow"></canvas></div>
      </div>
        <div class="card">
          <h3>每日彙總</h3>
          <div class="table-wrap scroll-y"><table>
            <thead><tr><th>日期</th><th class="num">進入</th><th class="num">離開</th><th class="num">已滿次數</th></tr></thead>
            <tbody>${daily.slice().reverse().map(d => `<tr><td>${d.k}</td><td class="num">${n0(d.cin)}</td><td class="num">${n0(d.cout)}</td><td class="num">${d.full}</td></tr>`).join('')}</tbody>
          </table></div>
        </div>`;
    $('#day').addEventListener('change', e => { ui.reportDay = e.target.value; renderPage(); });
    charts.flow = new Chart($('#cFlow'), { type: 'bar', data: { labels: hrs.map(h => h.h + ':00'), datasets: [
      { label: '進入', data: hrs.map(h => Math.round(h.cIn)), backgroundColor: '#2f7a69', borderRadius: 4 },
      { label: '離開', data: hrs.map(h => Math.round(h.cOut)), backgroundColor: '#9cc7bb', borderRadius: 4 },
    ] }, options: chartOpts() });
    $('#flowExport').addEventListener('click', () => {
      const hr = [['時段', '進入', '離開']].concat(hrs.map(h => [h.h + ':00', Math.round(h.cIn), Math.round(h.cOut)]));
      exportBook('人流報表_' + day, { '各時段人次': hr });
    });
  }

  // ---------- 門禁與開放時段 ----------
  function access(el) {
    const S = E.S, st = E.liveStatus();
    const onSite = new Set(((S.deviceConfig || S).schedules || []).filter(x => x.schedule_type === '臨時封閉').map(x => x.schedule_id));
    const inBack = S.schedules.filter(x => x.schedule_type === '臨時封閉');
    const gone = ((S.deviceConfig || {}).schedules || []).filter(x => x.schedule_type === '臨時封閉' && !inBack.some(y => y.schedule_id === x.schedule_id));
    const cl = inBack.map(x => ({ ...x, sync: onSite.has(x.schedule_id) ? '已寫入現場' : '待同步寫入' })).concat(gone.map(x => ({ ...x, sync: '待同步移除', removed: true })))
      .map(x => ({ ...x, s: E.parse(x.start), e: E.parse(x.end) })).sort((a, b) => b.s - a.s);
    const locks = S.lockEvents.filter(e => e.time <= S.sim.now).slice().sort((a, b) => b.time - a.time);
    el.innerHTML = `
      <div class="grid g3" style="margin-bottom:16px">
        <div class="card"><h3>門鎖（最後同步）</h3>
          <div class="door-visual"><div class="door ${st.lock.locked ? 'locked' : 'unlocked'}"></div>
            <div><div style="font-size:20px;font-weight:700">${esc(st.lock.text)}</div><div class="hint" style="margin:4px 0 0">${stateText(st.state)}．${esc(st.reason)}</div></div></div>
        </div>
        <div class="card"><h3>一般開放時段</h3>
          <div class="toolbar"><div class="field"><label>開始</label>${timeSelect('openT', S.settings.open)}</div><div class="field"><label>結束</label>${timeSelect('closeT', S.settings.close)}</div></div>
          <button class="btn primary" id="saveHours" ${user.role !== '管理人員' ? 'disabled' : ''}>儲存開放時段</button>
        </div>
        <div class="card"><h3>新增預排封閉</h3>
          <div class="grid" style="gap:8px"><div class="field"><label>開始</label><div class="toolbar" style="margin:0">${dateSelect('cSd')}${timeSelect('cSt', '14:00')}</div></div><div class="field"><label>結束</label><div class="toolbar" style="margin:0">${dateSelect('cEd', E.dayKey(E.S.sim.now + E.DAY))}${timeSelect('cEt', '08:00')}</div></div><div class="field"><label>原因</label><input type="text" id="cN"></div></div>
          <button class="btn primary" style="margin-top:10px" id="addClo" ${user.role !== '管理人員' ? 'disabled' : ''}>新增預排封閉</button>
        </div>
      </div>
      <div class="grid g2">
        <div class="card"><h3>預排封閉</h3>
          <div class="table-wrap"><table><thead><tr><th>開始</th><th>結束</th><th>原因</th><th>現場</th><th></th></tr></thead><tbody>
            ${cl.map(c => `<tr><td>${E.fmt(c.s)}</td><td>${E.fmt(c.e)}</td><td>${esc(c.note)}</td><td>${tag(c.sync, c.sync === '已寫入現場' ? 'ok' : 'warn')}</td><td>${user.role === '管理人員' && !c.removed ? `<button class="btn sm danger" data-delclo="${esc(c.schedule_id)}">移除</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">沒有預排封閉</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card"><h3>門鎖紀錄</h3>
          <div class="table-wrap scroll-y"><table><thead><tr><th>時間</th><th>事件</th><th>卡號</th><th>備註</th></tr></thead><tbody>
            ${locks.map(e => `<tr><td>${E.fmt(e.time)}</td><td>${tag(e.type, e.type === '斷電解鎖' ? 'bad' : e.type === '刷卡開門' ? 'info' : e.type === '自動上鎖' ? 'mute' : e.type === '現場 App 封閉' ? 'warn' : 'ok')}</td><td>${esc(e.card_no || '—')}</td><td>${esc(e.note || '')}</td></tr>`).join('')}
          </tbody></table></div>
        </div>
      </div>`;
    $('#saveHours').addEventListener('click', () => { if ($('#closeT').value <= $('#openT').value) { toast('結束時間必須晚於開始時間', 'warn'); return; } S.settings.open = $('#openT').value; S.settings.close = $('#closeT').value; E.clearCache(); E.save(); toast('已更新開放時段'); renderShell(); });
    $('#addClo').addEventListener('click', () => {
      const s = $('#cSd').value + ' ' + $('#cSt').value, e = $('#cEd').value + ' ' + $('#cEt').value;
      if (E.parse(e) <= E.parse(s)) { toast('結束時間必須晚於開始時間', 'warn'); return; }
      S.schedules.push({ schedule_id: 'S' + String(Math.max(0, ...S.schedules.concat((S.deviceConfig || {}).schedules || []).map(x => +String(x.schedule_id).replace(/\D/g, '') || 0)) + 1).padStart(3, '0'), schedule_type: '臨時封閉', start: s, end: e, note: $('#cN').value || '臨時封閉', set_by: user.name });
      E.clearCache(); E.save(); toast('已新增預排封閉'); renderShell();
    });
    el.querySelectorAll('[data-delclo]').forEach(b => b.addEventListener('click', () => { E.S.schedules = E.S.schedules.filter(x => x.schedule_id !== b.dataset.delclo); E.clearCache(); E.save(); renderShell(); }));
  }

  // ---------- 異常處理 ----------
  function incidents(el) {
    const S = E.S;
    let rows = S.incidents.slice().sort((a, b) => b.time - a.time);
    if (ui.incFilter !== '全部') rows = rows.filter(i => i.status === ui.incFilter);
    const c = s => S.incidents.filter(i => i.status === s).length;
    const st = E.liveStatus(), pw = S.sim.power;
    const dev = [['讀卡機', pw ? (S.sim.battery === '低' ? '電量不足' : '正常') : '斷電'], ['人流感測器', pw ? (S.sim.sensor === '斷線' ? '斷線' : '正常') : '斷電'], ['現場顯示', pw ? stateText(st.state) : '斷電'], ['外側門鎖', st.lock.text], ['現場控制器', pw ? '正常' : '斷電']];
    el.innerHTML = `
      <div class="card" style="margin-bottom:16px"><h3>設備狀態（最後同步 ${E.fmt(S.sim.now)}）</h3>
        <div class="table-wrap"><table><thead><tr><th>設備</th><th>狀態</th></tr></thead><tbody>
          ${dev.map(([n, v]) => `<tr><td>${n}</td><td>${tag(v, ['斷電', '斷線', '電量不足'].includes(v) ? 'bad' : 'ok')}</td></tr>`).join('')}
        </tbody></table></div>
      </div>
      <div class="grid g3" style="margin-bottom:16px">
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--bad)"></span>待處理</div><div class="value">${c('待處理')}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--warn)"></span>處理中</div><div class="value">${c('處理中')}</div></div>
        <div class="card kpi"><div class="label"><span class="dot" style="background:var(--ok)"></span>已完成</div><div class="value">${c('已完成')}</div></div>
      </div>
      <div class="card">
        <div class="toolbar"><div class="seg">${['全部', '待處理', '處理中', '已完成'].map(s => `<button data-f="${s}" class="${ui.incFilter === s ? 'on' : ''}">${s}</button>`).join('')}</div></div>
        <div class="table-wrap"><table><thead><tr><th>編號</th><th>發生時間</th><th>來源</th><th>類型</th><th>說明</th><th>處理人員</th><th>狀態</th><th></th></tr></thead><tbody>
          ${rows.map(i => `<tr><td>${esc(i.incident_id)}</td><td>${E.fmt(i.time)}</td><td>${esc(i.source)}</td><td>${esc(i.type)}</td><td style="white-space:normal;min-width:220px">${esc(i.desc)}</td><td>${esc(i.assignee || '—')}</td>
            <td>${tag(i.status, i.status === '已完成' ? 'ok' : i.status === '處理中' ? 'warn' : 'bad')}</td><td><button class="btn sm" data-inc="${esc(i.incident_id)}">處理</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">沒有符合的異常</td></tr>'}
        </tbody></table></div>
      </div>`;
    el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { ui.incFilter = b.dataset.f; renderPage(); }));
    el.querySelectorAll('[data-inc]').forEach(b => b.addEventListener('click', () => incDrawer(b.dataset.inc)));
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
    const sh = S.shifts.filter(s => s.date === day);
    const p = ui.pending;
    const admin = user.role === '管理人員';
    el.innerHTML = `
      <div class="device-stage">
        <div class="kiosk${S.sim.power ? '' : ' off'}">
          ${!S.sim.power ? '<div class="screen"></div><div class="reader"></div>' : `<div class="screen">
            <div class="title">${E.fmtTime(S.sim.now)}</div>
            <div class="sign ${st.state}">${stateText(st.state)}</div>
            <div class="lock-line"><span>門鎖：${esc(st.lock.text)}</span><span>內側：隨時可開</span></div>
            <div class="msg" id="kmsg">${esc(ui.kioskMsg)}</div>
          </div>
          <div class="reader">
            ${p ? `<div style="font-size:13px;color:#cfe0da">${esc(p.cleaner.name)} ${esc(p.type)}．區內人數　<b style="font-size:20px;color:#fff">${esc(p.num || '')}</b></div>
              <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(k => `<button data-k="${k}">${k}</button>`).join('')}</div>
              <div class="sub-actions"><button data-k="back">倒退</button><button data-k="ok" style="border-color:#6fd1a8;color:#fff">確認送出</button><button data-k="cancel">取消</button></div>`
            : `<div style="font-size:12px;color:#8fa6a0">感應卡</div>
              <div class="cards">${S.cleaners.map(c => `<button class="nfc-card" data-card="${esc(c.card_no)}">${admin ? esc(c.name) : '感應卡'}<small>${esc(c.card_no)}${c.status !== '啟用' ? '．停用' : ''}</small></button>`).join('')}</div>
              ${ui.reportStep === 'type'
                ? `<div class="sub-actions">${['門扇', '菸桶', '環境髒亂', '其他'].map(t => `<button data-it="${t}">${t}</button>`).join('')}<button data-it="">取消</button></div>`
                : `<div class="sub-actions"><button id="kClose" ${ui.closeMode ? 'style="border-color:#6fd1a8;color:#fff"' : ''}>${ui.closeMode ? '取消關閉回報' : '最後一班：關閉回報'}</button><button id="kInc" ${ui.reportStep ? 'style="border-color:#6fd1a8;color:#fff"' : ''}>${ui.reportStep ? '取消回報異常' : '回報異常'}</button></div>`}`}
          </div>`}
        </div>
        <div class="grid" style="align-content:start">
          <div class="card"><h3>人流</h3>
            <div class="counter-btns">
              <button class="btn" data-flow="1,1">＋1 人進入</button><button class="btn" data-flow="0,1">＋1 人離開</button>
              <button class="btn" data-flow="1,2">2 人並肩進入</button><button class="btn" data-flow="0,2">2 人並肩離開</button>
              <button class="btn" data-flow="1,6">一群 6 人進入</button>
            </div>
          </div>
          ${admin ? `<div class="card"><h3>今日班別</h3>
            <div class="table-wrap"><table><thead><tr><th>班別</th><th>排班</th><th>狀態</th></tr></thead><tbody>
            ${E.attendance().filter(a => a.shift.date === day).map(a => `<tr><td>${a.shift.start}–${a.shift.end}${a.shift.is_last ? ' ' + tag('最後一班', 'info') : ''}</td><td>${esc(a.shift.cleaner || a.name)}</td><td>${tag(a.status, a.kind)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">今日沒有班別</td></tr>'}
            </tbody></table></div>
          </div>` : ''}
          <div class="card"><h3>模擬設備狀況</h3>
            <div class="row"><span>供電</span><span>${S.sim.power ? tag('正常', 'ok') : tag('斷電', 'bad')} <button class="btn sm" id="pwr">${S.sim.power ? '模擬斷電' : '恢復供電'}</button></span></div>
            <div class="row"><span>讀卡機電池</span><span>${S.sim.battery === '低' ? tag('電量不足', 'warn') : tag('正常', 'ok')} <button class="btn sm" id="bat">${S.sim.battery === '低' ? '更換電池' : '模擬電量不足'}</button></span></div>
            <div class="row"><span>人流感測器</span><span>${S.sim.sensor === '斷線' ? tag('斷線', 'bad') : tag('正常', 'ok')} <button class="btn sm" id="sen">${S.sim.sensor === '斷線' ? '恢復連線' : '模擬斷線'}</button></span></div>
          </div>
          <div class="card"><h3>手機 App（現場連線）</h3>
            <div class="row"><span>現場封閉</span><span>${E.appClosed(S.sim.now) ? tag('已封閉', 'warn') : tag('未封閉', 'ok')} <button class="btn sm" id="appClo">${E.appClosed(S.sim.now) ? '恢復開放' : '立即封閉'}</button></span></div>
            <div class="toolbar" style="margin-top:10px">
              <button class="btn" id="appSync">同步</button>
            </div>
          </div>
        </div>
      </div>`;
    const setMsg = m => { ui.kioskMsg = m; const k = $('#kmsg'); if (k) k.textContent = m; };
    el.querySelectorAll('[data-card]').forEach(b => b.addEventListener('click', () => {
      if (ui.closeMode) { ui.closeMode = false; const r = E.closingReport(b.dataset.card); setMsg(r.msg); if (!r.ok) toast(r.msg, 'warn'); renderShell(); return; }
      if (ui.reportStep === 'type') { toast('請先選擇異常類型', 'warn'); return; }
      if (ui.reportStep) { const r = E.reportIncident(b.dataset.card, ui.reportStep); ui.reportStep = null; setMsg(r.msg); if (!r.ok) toast(r.msg, 'warn'); renderShell(); return; }
      const r = E.tap(b.dataset.card);
      if (r.action === 'count') { ui.pending = { card: b.dataset.card, type: r.type, shift: r.shift, cleaner: r.cleaner, num: '' }; ui.kioskMsg = '請輸入區內人數'; renderPage(); }
      else { setMsg(r.msg); if (!r.ok) toast(r.msg, 'warn'); renderShell(); }
    }));
    el.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      if (k === 'cancel') { ui.pending = null; ui.kioskMsg = '請感應卡片'; renderPage(); return; }
      if (k === 'back') { p.num = (p.num || '').slice(0, -1); renderPage(); return; }
      if (k === 'ok') {
        if (p.num === '' || p.num == null) { toast('請先輸入區內人數', 'warn'); return; }
        const n = Number(p.num);
        if (n < 1) { toast('人數至少為 1', 'warn'); return; }
        if (n > S.settings.nmax + 10) { toast('人數過大', 'warn'); return; }
        E.confirmTap(p.card, p.type, p.shift.shift_id, n);
        ui.kioskMsg = `${p.type}完成`;
        ui.pending = null; renderShell(); toast(`${p.type}完成`); return;
      }
      if ((p.num || '').length < 2) p.num = (p.num || '') + k;
      renderPage();
    }));
    const kc = $('#kClose');
    if (kc) kc.addEventListener('click', () => {
      ui.closeMode = !ui.closeMode; ui.reportStep = null; ui.kioskMsg = '請感應卡片'; renderPage();
    });
    const ki = $('#kInc');
    if (ki) ki.addEventListener('click', () => { ui.closeMode = false; ui.reportStep = ui.reportStep ? null : 'type'; ui.kioskMsg = ui.reportStep ? '請選擇異常類型' : '請感應卡片'; renderPage(); });
    el.querySelectorAll('[data-it]').forEach(b => b.addEventListener('click', () => {
      ui.reportStep = b.dataset.it || null; ui.kioskMsg = '請感應卡片'; renderPage();
    }));
    el.querySelectorAll('[data-flow]').forEach(b => b.addEventListener('click', () => { const [d, n] = b.dataset.flow.split(',').map(Number); E.flow(d, n); renderShell(); }));
    $('#pwr').addEventListener('click', () => { E.setPower(!S.sim.power); ui.pending = null; ui.closeMode = false; ui.reportStep = null; ui.kioskMsg = '請感應卡片'; renderShell(); });
    $('#bat').addEventListener('click', () => { E.setBattery(S.sim.battery !== '低'); renderShell(); });
    $('#sen').addEventListener('click', () => { E.setSensor(S.sim.sensor === '斷線'); renderShell(); });
    $('#appClo').addEventListener('click', () => { const r = E.appClose(!E.appClosed(S.sim.now), user.name); if (r.msg) toast(r.msg, r.ok ? undefined : 'warn'); renderShell(); });
    $('#appSync').addEventListener('click', () => { const r = E.sync(); toast(r.msg, r.ok ? undefined : 'warn'); renderShell(); });
  }

  // ---------- 資料匯入匯出 ----------
  function data(el) {
    const S = E.S, admin = user.role === '管理人員';
    const gaps = E.gaps();
    el.innerHTML = `
      <div class="grid g2">
        <div class="card"><h3>現場資料同步</h3>
          <div class="row"><span>最後同步</span><span>${E.fmt(S.sync.last)}</span></div>
          <div class="row"><span>上傳</span><span>門鎖、清潔、人流、異常紀錄</span></div>
          <div class="row"><span>寫入現場</span><span>開放時段、預排封閉、感應卡名單、容量上限</span></div>
          <div class="row"><span>現場設定</span><span>${E.configPending() ? '有變更，待下次同步' : '已是最新'}</span></div>
          <div class="row"><span>缺漏區間</span><span>${gaps.map(g => E.fmt(g.s) + ' ～ ' + (g.e ? (E.dayKey(g.e) === E.dayKey(g.s) ? E.fmt(g.e).slice(11) : E.fmt(g.e)) : '同步時尚未恢復') + '（' + g.label + '）').join('<br>') || '無'}</span></div>
          <button class="btn primary" style="margin-top:12px" id="syncBtn">手機 App 連線同步</button>
        </div>
        <div class="card"><h3>匯出報表</h3>
          <div class="toolbar"><button class="btn" id="exAll">匯出整合報表</button>${admin ? '<button class="btn" id="exAccess">匯出查閱紀錄</button>' : ''}</div>
          ${admin ? `<h3 style="margin-top:18px">匯入 Excel</h3>
          <input type="file" id="file" accept=".xlsx,.xls"><div class="toolbar" style="margin-top:12px"><a class="btn" href="data/demo-data.xlsx" download>下載範例檔</a></div>
          <h3 style="margin-top:18px">重設</h3><button class="btn danger" id="reset">重設資料</button>` : ''}
        </div>
      </div>
`;
    if (admin) $('#file').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
        E.importWorkbook(wb, XLSX);
        toast('匯入完成'); renderShell();
      } catch (err) { toast('匯入失敗：' + err.message, 'bad'); }
    });
    $('#exAll').addEventListener('click', () => E.withView(() => {
      const daily = [['日期', '進入', '離開', '已滿次數', '已滿分鐘']].concat(E.dayKeys().map(k => { const up = uptoFor(k); const h = E.hourly(k, up); const f = E.fullStats(k, up); return [k, Math.round(h.reduce((s, x) => s + x.cIn, 0)), Math.round(h.reduce((s, x) => s + x.cOut, 0)), f.count, f.minutes]; }));
      const att = [['日期', '班別', '清潔人員', '簽到', '簽退', '狀態']].concat(E.attendance().map(r => [r.shift.date, r.shift.start + '-' + r.shift.end, r.name, r.inT ? E.fmtTime(r.inT.time) : '', r.outT ? E.fmtTime(r.outT.time) : '', r.status]));
      const inc = [['編號', '時間', '來源', '類型', '說明', '狀態', '處理人員', '結果']].concat(S.incidents.map(i => [i.incident_id, E.fmt(i.time), i.source, i.type, i.desc, i.status, i.assignee, i.resolution]));
      const lk = [['時間', '事件', '卡號', '備註']].concat(S.lockEvents.map(e => [E.fmt(e.time), e.type, e.card_no, e.note || '']));
      const sheets = { '每日人流': daily, '異常處理': inc, '門鎖紀錄': lk };
      if (user.role === '管理人員') {
        sheets['清潔出勤'] = att;
        sheets['關閉後感應'] = [['時間', '清潔人員', '卡號']].concat(S.taps.filter(t => t.type === '關閉後感應').map(t => [E.fmt(t.time), t.name, t.card_no]));
        logAccess('匯出整合報表（含清潔出勤）');
      }
      exportBook('整合報表', sheets);
    }));
    $('#syncBtn').addEventListener('click', () => { const r = E.sync(); toast(r.msg, r.ok ? undefined : 'warn'); renderShell(); });
    if (admin) $('#exAccess').addEventListener('click', () => exportSheet('查閱紀錄', [['時間', '帳號', '查閱內容']].concat(S.accessLog.map(a => [E.fmt(a.time), a.user, a.target]))));
    if (admin) $('#reset').addEventListener('click', () => { if (confirm('確定要重設資料嗎？')) { E.reset(); ui.pending = null; toast('已重設資料'); renderShell(); } });
  }

  // ---------- 系統設定 ----------
  function settings(el) {
    const S = E.S, st = S.settings;
    el.innerHTML = `
      <div class="grid g2">
        <div class="card"><h3>容量</h3>
          <div class="field" style="max-width:200px"><label>容量上限（人）</label><input type="number" id="sCap" value="${st.capacity}" min="1"></div>
          <button class="btn primary" style="margin-top:14px" id="sSave">儲存設定</button>
        </div>
        <div class="card"><h3>清潔人員與感應卡</h3>
          <div class="table-wrap"><table><thead><tr><th>姓名</th><th>卡號</th><th>狀態</th><th></th></tr></thead><tbody>
            ${S.cleaners.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.card_no)}</td><td>${tag(c.status, c.status === '啟用' ? 'ok' : 'mute')}</td><td><button class="btn sm" data-tog="${esc(c.cleaner_id)}">${c.status === '啟用' ? '停用' : '啟用'}</button></td></tr>`).join('')}
          </tbody></table></div>
          <div class="toolbar" style="margin-top:12px;align-items:flex-end"><div class="field"><label>姓名</label><input type="text" id="nName" style="width:120px"></div><div class="field"><label>感應卡號</label><input type="text" id="nCard" style="width:150px"></div><button class="btn primary" id="nAdd">新增</button></div>
        </div>
      </div>`;
    $('#sSave').addEventListener('click', () => {
      const cap = Number($('#sCap').value);
      if (!(cap >= 1)) { toast('請輸入容量上限', 'warn'); return; }
      st.capacity = cap; st.nmax = Math.max(st.nmax, cap);
      E.clearCache(); E.save(); toast('設定已儲存'); renderShell();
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
