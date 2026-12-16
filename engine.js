/* 負壓式吸菸區智慧管理系統：資料與業務規則
 * 開放時段與臨時封閉、只鎖外側、簽到退配對、人流估計與校正、容量提示、關閉確認、門鎖規則
 */
const Engine = (() => {
  const STORE_KEY = 'ssams-demo-v12';
  const EXIT_P = 0.7; // 模擬出口偵測率，需與 tools/make_demo_data.py 一致
  const H = 3600e3, M = 60e3, DAY = 24 * H;
  const pad = n => String(n).padStart(2, '0');

  function parse(s) {
    if (s == null || s === '') return null;
    if (typeof s === 'number') return s;
    if (s instanceof Date) return s.getTime();
    const str = String(s).trim().replace('T', ' ');
    const [d, t = '00:00:00'] = str.split(' ');
    const [y, m, dd] = d.split(/[-/]/).map(Number);
    const [hh = 0, mi = 0, se = 0] = t.split(':').map(Number);
    return new Date(y, m - 1, dd, hh, mi, se).getTime();
  }
  function fmt(ms, sec = false) {
    if (ms == null) return '—';
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}${sec ? ':' + pad(d.getSeconds()) : ''}`;
  }
  const fmtTime = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dayStart = key => parse(key + ' 00:00:00');
  const hm = s => { const [h, m] = s.split(':').map(Number); return h * H + m * M; };

  // ---------- 狀態 ----------
  let S = null;
  // 現場沒有網路：現場設備用的是上次同步時下載的設定；後台看到的是上次同步時上傳的資料
  let VIEW = false, REAL = null;
  const clone = x => JSON.parse(JSON.stringify(x));
  const configOf = st => ({ settings: clone(st.settings), schedules: clone(st.schedules), cleaners: clone(st.cleaners) });
  function CFG() { return S.deviceConfig || S; }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function ensurePhone(st) { if (!st.phone) st.phone = { readAt: st.sync.last, config: clone(st.deviceConfig || configOf(st)) }; }
  // 現場設定狀態：已是最新／已存入手機待寫入現場／待手機同步
  function configState() {
    const cur = configOf(S);
    if (same(cur, S.deviceConfig || cur)) return 'ok';
    return same(cur, S.phone.config) ? 'phone' : 'back';
  }
  function configPending() { return configState() !== 'ok'; }
  const tOf = x => Array.isArray(x) ? x[0] : x.time;
  // 由紀錄推出某時間點的設備狀態
  function deviceStateAt(st, T) {
    const lastOf = (arr, types) => (arr || []).filter(e => tOf(e) <= T && types.includes(e.type)).sort((a, b) => a.time - b.time).pop();
    const pw = lastOf(st.lockEvents, ['斷電解鎖', '復電']);
    const bat = lastOf(st.deviceEvents, ['電量不足', '更換電池']);
    const sen = lastOf(st.deviceEvents, ['感測器斷線', '感測器恢復連線']);
    const co = lastOf(st.lockEvents, ['刷卡開門']);
    const off = pw && pw.type === '斷電解鎖';
    return { power: !off, powerOffAt: off ? pw.time : 0,
      battery: bat && bat.type === '電量不足' ? '低' : '正常',
      sensor: sen && sen.type === '感測器斷線' ? '斷線' : '正常',
      cardOpenUntil: co && co.time + 2 * M > T ? co.time + 2 * M : 0 };
  }
  // 後台：時間照常走，但現場資料只到最後同步
  function withView(fn) {
    if (VIEW) return fn();
    const real = S, T = real.sync.last;
    const upto = arr => (arr || []).filter(x => tOf(x) <= T);
    const snap = {
      ...real,
      taps: upto(real.taps), events: upto(real.events), lockEvents: upto(real.lockEvents),
      incidents: upto(real.incidents), deviceEvents: upto(real.deviceEvents),
      sim: { ...real.sim, ...deviceStateAt(real, T), cardOpenUntil: 0, syncAt: T },
    };
    REAL = real; S = snap; VIEW = true; clearCache();
    try { return fn(); } finally { S = real; REAL = null; VIEW = false; clearCache(); }
  }

  function fromDemo(D, isDemo = true) {
    const st = {
      version: 1,
      settings: { ...D.settings },
      cleaners: D.cleaners.map(c => ({ ...c })),
      shifts: D.shifts.map(s => ({ ...s })),
      taps: D.taps.map(t => ({ ...t, time: parse(t.time) })),
      events: D.flow_events.map(([t, d]) => [parse(t), d]),
      lockEvents: D.lock_events.map(e => ({ ...e, time: parse(e.time) })),
      incidents: D.incidents.map(i => ({ ...i, time: parse(i.time), log: (i.log || []).map(l => ({ ...l, time: parse(l.time) })) })),
      deviceEvents: (D.device_events || []).map(e => ({ ...e, time: parse(e.time) })),
      schedules: D.schedules.map(s => ({ ...s })),
      truth: D.truth_hourly || {},
      sync: { last: parse(D.sync.last_sync), pending: 0, device: D.sync.device },
      accessLog: [],
      notes: [],
      sim: { now: parse('2026-12-15 12:10:00'), power: true, battery: (D.device && D.device.battery) || '正常', sensor: (D.device && D.device.sensor) || '正常', cardOpenUntil: 0, seed: 7, simulatedUntil: parse('2026-12-15 08:00:00') },
    };
    // 今日（12/15）班別
    const today = '2026-12-15';
    if (isDemo && !st.shifts.some(s => s.date === today)) {
      st.shifts.push({ shift_id: 'SH151', date: today, start: '10:00', end: '12:00', is_last: false, cleaner: '陳志明' });
      st.shifts.push({ shift_id: 'SH152', date: today, start: '22:00', end: '24:00', is_last: true, cleaner: '林淑芬' });
      st.lockEvents.push({ time: parse(today + ' 08:00:00'), type: '自動解鎖', card_no: '', note: '開放時段' });
      st.taps.push({ time: parse(today + ' 10:21:10'), card_no: 'NFC-7A22', name: '陳志明', type: '簽到', shift_id: 'SH151', counted_n: 4 });
      st.taps.push({ time: parse(today + ' 10:33:40'), card_no: 'NFC-7A22', name: '陳志明', type: '簽退', shift_id: 'SH151', counted_n: 3 });
    }
    return st;
  }

  function load(force) {
    if (!force) {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) { S = JSON.parse(raw); if (!S.deviceConfig) S.deviceConfig = configOf(S); ensurePhone(S); return S; }
      } catch (e) { /* 無法使用 localStorage 時改用 Demo 資料 */ }
    }
    S = fromDemo(window.DEMO_DATA);
    S.deviceConfig = configOf(S);
    ensurePhone(S);
    simulateBackground(S.sim.now);
    save();
    return S;
  }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(REAL || S)); } catch (e) { /* 忽略 */ } }
  function reset() { try { localStorage.removeItem(STORE_KEY); } catch (e) { } return load(true); }

  // ---------- 亂數與背景人流（Demo 用） ----------
  function rnd() { // mulberry32
    let t = (S.sim.seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const RATE = { 8: 18, 9: 22, 10: 26, 11: 32, 12: 52, 13: 46, 14: 28, 15: 26, 16: 30, 17: 40, 18: 55, 19: 44, 20: 34, 21: 28, 22: 22, 23: 14 };
  function sensorOk() { return S.sim.power && S.sim.sensor !== '斷線'; }
  function simulateBackground(until) {
    let t = S.sim.simulatedUntil;
    if (until <= t) return;
    S.sim.pendingExits = S.sim.pendingExits || [];
    while (true) {
      const st = siteStatus(t);
      const hr = new Date(t).getHours();
      const rate = (st.state === 'closed') ? 0 : (RATE[hr] || 0);
      const gap = rate > 0 ? -Math.log(1 - rnd()) / (rate / 60) * M : 10 * M;
      t += gap;
      if (t > until) break;
      if (rate > 0 && siteStatus(t).state !== 'closed') {
        const stay = Math.max(2, 6 + (rnd() - 0.5) * 6) * M;
        if (rnd() < 0.95 && sensorOk()) S.events.push([Math.round(t), 1]);
        S.sim.pendingExits.push(Math.round(t + stay));
      }
    }
    // 離開事件（出口有漏算）
    const keep = [];
    for (const x of S.sim.pendingExits) {
      if (x <= until) { if (rnd() < EXIT_P && sensorOk()) S.events.push([x, 0]); }
      else keep.push(x);
    }
    S.sim.pendingExits = keep;
    S.events.sort((a, b) => a[0] - b[0]);
    S.sim.simulatedUntil = until;
  }

  // ---------- 開放時段與現場狀態 ----------
  function closures() {
    return CFG().schedules.filter(s => s.schedule_type === '臨時封閉').map(s => ({ ...s, s: parse(s.start), e: parse(s.end) }));
  }
  function inOpenHours(ms) {
    const ds = dayStart(dayKey(ms));
    const o = ds + hm(CFG().settings.open), c = ds + hm(CFG().settings.close);
    return ms >= o && ms < c;
  }
  function inClosure(ms) { return closures().find(c => ms >= c.s && ms < c.e) || null; }

  // 現場 App 封閉：人員到現場以手機 App 直接關閉，直到在現場恢復
  function appClosed(ms) {
    let last = null;
    for (const e of S.lockEvents) if ((e.type === '現場 App 封閉' || e.type === '現場 App 恢復') && e.time <= ms && (!last || e.time >= last.time)) last = e;
    return !!last && last.type === '現場 App 封閉';
  }
  function siteStatus(ms) {
    if (appClosed(ms)) return { state: 'closed', reason: '現場 App 封閉', rule: 'R4' };
    const closure = inClosure(ms);
    if (closure) return { state: 'closed', reason: '臨時封閉：' + (closure.note || ''), rule: 'R4' };
    if (!inOpenHours(ms)) return { state: 'closed', reason: '非開放時段', rule: 'R3' };
    return { state: 'open', reason: '開放時段', rule: 'R1' };
  }
  function liveStatus() {
    const now = S.sim.now;
    const base = siteStatus(now);
    const syncAt = S.sim.syncAt;
    let occ;
    if (syncAt != null && syncAt < now) { S.sim.now = syncAt; try { occ = occupancyNow(); } finally { S.sim.now = now; } }
    else occ = occupancyNow();
    let state = base.state, rule = base.rule, reason = base.reason;
    if (state === 'open' && syncAt == null && occ >= CFG().settings.capacity) { state = 'full'; rule = 'R2'; reason = '已達容量上限'; }
    let lock;
    if (!S.sim.power) lock = { locked: false, text: '斷電解鎖（外側未上鎖）', kind: 'bad' };
    else if (S.sim.cardOpenUntil > now) lock = { locked: false, text: '刷卡開門中', kind: 'info' };
    else if (state === 'closed') lock = { locked: true, text: '外側已上鎖', kind: 'mute' };
    else lock = { locked: false, text: '外側解鎖', kind: 'ok' };
    return { state, rule, reason, occ, lock };
  }

  // ---------- 偵測率 ----------
  function eventsBetween(a, b) {
    let I = 0, O = 0;
    for (const [t, d] of S.events) { if (t >= a && t < b) { d ? I++ : O++; } }
    return [I, O];
  }
  // 區內人數上限：不超過 Nmax，也不超過最近 10 分鐘的估計進入人數（停留時間很短，用來防止誤差累積）
  const RECENT = 10 * 60 * 1000;
  function upperAt(t, r) {
    const [I] = eventsBetween(t - RECENT, t + 1);
    return Math.min(CFG().settings.nmax, Math.ceil(I / r.rin));
  }
  function dayKeys() {
    const set = new Set(S.events.map(e => dayKey(e[0])));
    S.shifts.forEach(s => set.add(s.date));
    return [...set].sort();
  }
  const rateCache = {};
  function kRatio(key) {
    const w = CFG().settings.rate_window_days || 7;
    const keys = dayKeys().filter(k => k < key).slice(-w);
    const use = keys.length ? keys : [key];
    let I = 0, O = 0;
    for (const k of use) { const ds = dayStart(k); const [i, o] = eventsBetween(ds, ds + DAY); I += i; O += o; }
    return { k: I ? O / I : 1, days: use.length, I, O };
  }
  function countPoints(uptoMs) {
    return S.taps.filter(t => (t.type === '簽到' || t.type === '簽退') && t.counted_n !== '' && t.counted_n != null && t.time <= uptoMs && inOpenHours(t.time));
  }
  // r_in：以清潔人員點數反推。迴歸 A ＝ r_in × ΔN（A 為兩個已知點之間測到的淨人數，ΔN 為真實變化）
  function rIn(key) {
    const k = kRatio(key).k;
    const upto = dayStart(key) + DAY;
    const pts = countPoints(upto);
    let sAN = 0, sNN = 0, n = 0; const resid = [];
    const byDay = {};
    pts.forEach(p => { (byDay[dayKey(p.time)] = byDay[dayKey(p.time)] || []).push(p); });
    for (const d of Object.keys(byDay)) {
      const ds = dayStart(d); let prevT = ds + hm(CFG().settings.open), prevN = 0;
      for (const p of byDay[d].sort((a, b) => a.time - b.time)) {
        const [I, O] = eventsBetween(prevT, p.time);
        const A = I - O / k, dN = Number(p.counted_n) - prevN;
        sAN += A * dN; sNN += dN * dN; n++; resid.push([A, dN]);
        prevT = p.time; prevN = Number(p.counted_n);
      }
    }
    const min = CFG().settings.min_counts_for_rin || 20;
    let est = sNN > 0 ? sAN / sNN : null, se = null;
    if (est != null && n > 2) {
      const sse = resid.reduce((s, [A, dN]) => s + (A - est * dN) ** 2, 0);
      se = Math.sqrt(sse / (n - 1) / sNN);
    }
    let value = 1, status = `點數 ${n} 筆，不足 ${min} 筆，暫以 1 計`;
    if (n >= min && est != null) {
      if (se != null && se <= 0.05 && est > 0.5 && est <= 1) { value = est; status = `由 ${n} 筆點數估計`; }
      else status = `已有 ${n} 筆點數，但估計不穩定（${est.toFixed(2)} ± ${se ? se.toFixed(2) : '—'}），暫以 1 計`;
    }
    return { value, est, se, n, status };
  }
  function rates(key) {
    if (rateCache[key]) return rateCache[key];
    const kr = kRatio(key), ri = rIn(key);
    const rin = ri.value, rout = Math.max(0.05, Math.min(1, rin * kr.k));
    const den = (1 - rin) + (1 - rout);
    const wOut = den > 0 ? (1 - rout) / den : 0.5;
    return (rateCache[key] = { rin, rout, k: kr.k, kDays: kr.days, wOut, wIn: 1 - wOut, rinInfo: ri });
  }
  function clearCache() { for (const k in rateCache) delete rateCache[k]; for (const k in corrCache) delete corrCache[k]; }

  // ---------- 校正 ----------
  const corrCache = {};
  function correctionsFor(key, uptoMs) {
    const ck = key + '|' + (uptoMs || '');
    if (corrCache[ck]) return corrCache[ck];
    const { settings: st } = S;
    const r = rates(key);
    const ds = dayStart(key);
    const openT = ds + hm(st.open), closeT = ds + hm(st.close);
    const limit = Math.min(uptoMs || Infinity, closeT);
    const pts = [];
    for (let t = openT + st.calib_interval_h * H; t < closeT; t += st.calib_interval_h * H) pts.push({ t, trig: '定時' });
    S.taps.filter(x => dayKey(x.time) === key && (x.type === '簽到' || x.type === '簽退') && x.counted_n !== '' && x.counted_n != null && inOpenHours(x.time))
      .forEach(x => pts.push({ t: x.time, trig: '點數', n: Number(x.counted_n), who: x.name }));
    const clo = closures().find(c => c.s > openT && c.s < closeT);
    const closeRep = S.taps.find(x => dayKey(x.time) === key && x.type === '關閉回報');
    const closeAt = clo ? clo.s : closeT;
    pts.push({ t: closeAt, trig: '關門確認', n: 0, who: closeRep ? closeRep.name : '' });
    pts.sort((a, b) => a.t - b.t);
    const rows = []; let N0 = 0, prev = openT;
    for (const p of pts) {
      if (p.t > limit || p.t > closeAt) break;
      const [I, O] = eventsBetween(prev, p.t);
      const estIn = I / r.rin, estOut = O / r.rout;
      const raw = N0 + estIn - estOut;
      let N1;
      if (p.trig === '點數' || p.trig === '關門確認') N1 = p.n;
      else N1 = Math.max(0, Math.min(upperAt(p.t, r), Math.round(raw)));
      const D = raw - N1;
      let cin = estIn - D * r.wIn, cout = estOut + D * r.wOut;
      let floor = false;
      if (cin < I) { cin = I; floor = true; }
      if (cout < O) { cout = O; floor = true; }
      if (floor) N1 = Math.max(0, Math.round(N0 + cin - cout));
      const anomaly = Math.abs(D) > st.diff_threshold;
      rows.push({ from: prev, to: p.t, trig: p.trig, who: p.who || '', N0, I, O, rin: r.rin, rout: r.rout, estIn, estOut, raw, N1, D, cin, cout, floor, anomaly });
      N0 = N1; prev = p.t;
    }
    const res = { rows, lastT: prev, lastN: N0, rates: r, openT, closeT: closeAt };
    corrCache[ck] = res;
    return res;
  }

  function occupancyNow() {
    const now = S.sim.now, key = dayKey(now);
    if (!inOpenHours(now) || inClosure(now)) return 0;
    const c = correctionsFor(key, now);
    const r = c.rates;
    const [I, O] = eventsBetween(c.lastT, now + 1); // 含目前時間的事件
    return Math.max(0, Math.min(upperAt(now, r), Math.round(c.lastN + I / r.rin - O / r.rout)));
  }

  // 每小時：原始、校正後、真實
  function hourly(key, uptoMs) {
    const c = correctionsFor(key, uptoMs);
    const ds = dayStart(key);
    const hours = [];
    for (let h = 8; h < 24; h++) hours.push({ h, rawIn: 0, rawOut: 0, cIn: 0, cOut: 0, tIn: null, tOut: null });
    const evs = S.events.filter(([t]) => t >= ds && t < ds + DAY && (!uptoMs || t <= uptoMs));
    for (const [t, d] of evs) { const h = new Date(t).getHours(); const row = hours[h - 8]; if (!row) continue; d ? row.rawIn++ : row.rawOut++; }
    for (const p of c.rows) {
      const pe = evs.filter(([t]) => t >= p.from && t < p.to);
      const fin = p.I ? p.cin / p.I : 0, fout = p.O ? p.cout / p.O : 0;
      for (const [t, d] of pe) { const row = hours[new Date(t).getHours() - 8]; if (!row) continue; if (d) row.cIn += fin; else row.cOut += fout; }
      if (!p.O && p.cout > 0) { // 沒測到離開時平均分配
        const span = Math.max(1, Math.ceil((p.to - p.from) / H));
        for (let i = 0; i < span; i++) { const row = hours[new Date(p.from + i * H).getHours() - 8]; if (row) row.cOut += p.cout / span; }
      }
    }
    // 尚未校正的時段：以偵測率估計
    const r = c.rates;
    for (const [t, d] of evs.filter(([t]) => t >= c.lastT)) { const row = hours[new Date(t).getHours() - 8]; if (!row) continue; if (d) row.cIn += 1 / r.rin; else row.cOut += 1 / r.rout; }
    for (const row of hours) {
      const tk = `${key} ${pad(row.h)}:00`;
      if (S.truth[tk]) { row.tIn = S.truth[tk][0]; row.tOut = S.truth[tk][1]; }
    }
    return hours;
  }

  // 容量已滿時段（以校正後在場人數逐 5 分鐘估計）
  function fullStats(key, uptoMs) {
    const c = correctionsFor(key, uptoMs);
    const r = c.rates; const cap = CFG().settings.capacity;
    let count = 0, minutes = 0, inFull = false;
    const end = Math.min(uptoMs || Infinity, dayStart(key) + hm(CFG().settings.close));
    let segIdx = 0, N = 0, segStart = c.openT;
    for (let t = c.openT; t < end; t += 5 * M) {
      const clo = inClosure(t);
      if (clo) { N = 0; segStart = clo.e; segIdx = c.rows.length; inFull = false; continue; }
      while (segIdx < c.rows.length && c.rows[segIdx].to <= t) { N = c.rows[segIdx].N1; segStart = c.rows[segIdx].to; segIdx++; }
      const [I, O] = eventsBetween(segStart, t);
      const occ = Math.max(0, Math.min(upperAt(t, r), Math.round(N + I / r.rin - O / r.rout)));
      if (occ >= cap) { minutes += 5; if (!inFull) count++; inFull = true; } else inFull = false;
    }
    return { count, minutes };
  }

  // ---------- 出勤 ----------
  function attendance() {
    const rows = [];
    for (const sh of S.shifts) {
      const s = dayStart(sh.date) + hm(sh.start), e = dayStart(sh.date) + hm(sh.end);
      const taps = S.taps.filter(t => t.shift_id === sh.shift_id || (!t.shift_id && t.time >= s && t.time < e));
      const inT = taps.find(t => t.type === '簽到');
      const outT = taps.find(t => t.type === '簽退' && (!inT || t.card_no === inT.card_no));
      const closeT = taps.find(t => t.type === '關閉回報');
      let status, kind;
      const future = S.sim.now < e;
      const syncAt = S.sim.syncAt ?? S.sim.now; // 後台：最後同步之後的紀錄還沒帶回來
      if (inT && outT) { status = '正常'; kind = 'ok'; }
      else if (S.sim.now < s) { status = '尚未開始'; kind = 'mute'; }
      else if (syncAt < S.sim.now && syncAt < e) { status = '尚未同步'; kind = 'mute'; }
      else if (inT && !outT) { status = future ? '清潔中' : '未簽退'; kind = future ? 'info' : 'warn'; }
      else if (!inT && (outT || closeT)) { status = '未簽到'; kind = 'warn'; }
      else { status = S.sim.now < s ? '尚未開始' : (future ? '待到班' : '未到班'); kind = S.sim.now < s || future ? 'mute' : 'bad'; }
      const note = (S.notes || []).find(n => n.target === sh.shift_id);
      rows.push({ shift: sh, name: (inT || outT || {}).name || sh.cleaner || '—', inT, outT, closeT, status, kind, start: s, end: e,
        minutes: inT && outT ? Math.round((outT.time - inT.time) / M) : null, note });
    }
    return rows.sort((a, b) => b.start - a.start);
  }

  // ---------- 現場操作（模擬器） ----------
  function setNow(ms) {
    const before = S.sim.now;
    if (ms < before) rewind(ms);
    S.sim.now = ms;
    if (ms > before) { autoLockEvents(before, ms); simulateBackground(ms); }
    clearCache(); save();
  }
  // 時間往回調：撤回該時間之後產生的紀錄
  function rewind(t) {
    const keep = arr => (arr || []).filter(x => tOf(x) <= t);
    S.taps = keep(S.taps); S.events = keep(S.events); S.lockEvents = keep(S.lockEvents);
    S.deviceEvents = keep(S.deviceEvents); S.accessLog = keep(S.accessLog); S.notes = keep(S.notes);
    S.incidents = keep(S.incidents);
    for (const i of S.incidents) {
      const n = (i.log || []).length;
      i.log = keep(i.log);
      if (i.log.length === n) continue;
      let status = '待處理', assignee = '';
      for (const l of i.log) {
        const st = /→ ([^，\s]+)/.exec(l.text || ''), as = /指派 ([^，]+)/.exec(l.text || '');
        if (st) status = st[1];
        if (as) assignee = as[1] === '無' ? '' : as[1];
      }
      Object.assign(i, { status, assignee });
    }
    S.sim.pendingExits = [];
    Object.assign(S.sim, deviceStateAt(S, t));
    S.sim.simulatedUntil = Math.min(S.sim.simulatedUntil, t);
    S.sync.last = Math.min(S.sync.last, t);
    ensurePhone(S); S.phone.readAt = Math.min(S.phone.readAt, t);
  }
  function autoLockEvents(a, b) {
    if (!S.sim.power) return;
    const co = S.sim.cardOpenUntil;
    if (co && co > a && co <= b && siteStatus(co).state === 'closed')
      S.lockEvents.push({ time: co, type: '自動上鎖', card_no: '', note: '刷卡開門結束' });
    // 依時段自動上鎖、解鎖
    for (let t = Math.ceil(a / (5 * M)) * 5 * M; t <= b; t += 5 * M) {
      const p = siteStatus(t - 5 * M), c = siteStatus(t), prev = p.state, cur = c.state;
      if (p.reason === '現場 App 封閉' || c.reason === '現場 App 封閉') continue; // 已由現場 App 事件記錄
      if (prev !== cur) S.lockEvents.push({ time: t, type: cur === 'closed' ? '自動上鎖' : '自動解鎖', card_no: '', note: siteStatus(t).reason });
    }
  }
  function cardByNo(no) { return CFG().cleaners.find(c => c.card_no === no); }
  function currentShift(ms) {
    const key = dayKey(ms);
    return S.shifts.filter(s => s.date === key).find(s => ms >= dayStart(key) + hm(s.start) && ms < dayStart(key) + hm(s.end)) || null;
  }
  // 最後一班關閉回報後、隔天開放前
  function afterCloseReport(ms) {
    return S.taps.some(t => t.type === '關閉回報' && t.time <= ms && ms < dayStart(dayKey(t.time)) + DAY + hm(CFG().settings.open));
  }
  // 感應：回傳下一步需要的動作
  function tap(cardNo) {
    if (!S.sim.power) return { ok: false, msg: '' }; // 斷電時讀卡機無法運作
    const c = cardByNo(cardNo);
    const now = S.sim.now;
    if (!c || c.status !== '啟用') {
      S.taps.push({ time: now, card_no: cardNo, name: c ? c.name : '未登錄', type: '無效感應', shift_id: '' });
      save(); return { ok: false, msg: '無效卡片' };
    }
    const st = liveStatus();
    const after = afterCloseReport(now);
    if (after) S.taps.push({ time: now, card_no: cardNo, name: c.name, type: '關閉後感應', shift_id: '' });
    if (st.state === 'closed' && st.lock.locked) {
      S.lockEvents.push({ time: now, type: '刷卡開門', card_no: cardNo, note: '' });
      S.sim.cardOpenUntil = now + 2 * M;
      S.sync.pending++; save(); return { ok: true, action: 'door', msg: '門已開啟' };
    }
    if (after) { S.sync.pending++; save(); return { ok: true, msg: '已完成關閉回報' }; }
    const sh = currentShift(now);
    if (!sh) {
      S.taps.push({ time: now, card_no: cardNo, name: c.name, type: '班別外感應', shift_id: '' });
      S.sync.pending++; save(); return { ok: true, msg: '非班別時段' };
    }
    const has = S.taps.filter(t => t.shift_id === sh.shift_id && t.card_no === cardNo);
    const type = !has.some(t => t.type === '簽到') ? '簽到' : (!has.some(t => t.type === '簽退') ? '簽退' : '重複感應');
    if (type === '重複感應') {
      S.taps.push({ time: now, card_no: cardNo, name: c.name, type, shift_id: sh.shift_id });
      S.sync.pending++; save(); return { ok: true, msg: '本班已完成簽到與簽退' };
    }
    return { ok: true, action: 'count', type, shift: sh, cleaner: c };
  }
  function confirmTap(cardNo, type, shiftId, n) {
    const c = cardByNo(cardNo);
    S.taps.push({ time: S.sim.now, card_no: cardNo, name: c.name, type, shift_id: shiftId, counted_n: n });
    S.sync.pending++;
    clearCache(); save();
  }
  // 關閉回報：須感應卡片，只限最後一班時段
  function closingReport(cardNo) {
    if (!S.sim.power) return { ok: false, msg: '' };
    const c = cardByNo(cardNo); const now = S.sim.now;
    if (!c || c.status !== '啟用') return { ok: false, msg: '無效卡片' };
    const sh = currentShift(now);
    if (!sh || !sh.is_last) return { ok: false, msg: '非最後一班時段，無法關閉回報' };
    if (S.taps.some(t => t.shift_id === sh.shift_id && t.type === '關閉回報')) return { ok: false, msg: '本班已完成關閉回報' };
    const est = Math.max(0, occupancyNow() - 1); // 記錄當時估計在場人數（不含回報者）
    S.taps.push({ time: now, card_no: cardNo, name: c.name, type: '關閉回報', shift_id: sh.shift_id, counted_n: '', est_n: est, result: '正常關閉' });
    S.sync.pending++; clearCache(); save();
    return { ok: true, msg: '關閉回報完成' };
  }
  function flow(dir, n = 1) {
    // 模擬現有感測器：進入大多測得到（並肩時較易漏算），離開會漏算。
    // 用累積方式決定是否測到，讓 Demo 結果穩定、可預期。
    if (!sensorOk()) return { actual: n, detected: 0 };
    const acc = S.sim.acc || (S.sim.acc = { in: 0, out: 0 });
    const key = dir ? 'in' : 'out';
    const p = dir ? (n > 1 ? 0.85 : 1) : EXIT_P;
    let detected = 0;
    for (let i = 0; i < n; i++) {
      acc[key] += p;
      if (acc[key] >= 1 - 1e-9) {
        acc[key] -= 1;
        S.events.push([S.sim.now - (n - 1 - i) * 1000, dir]); // 時間不晚於目前時間
        detected++;
      }
    }
    S.events.sort((a, b) => a[0] - b[0]);
    S.sync.pending += n; clearCache(); save();
    return { actual: n, detected };
  }
  function appClose(on, by) {
    if (!S.sim.power) return { ok: false, msg: '現場斷電，無法連線' };
    if (appClosed(S.sim.now) === on) return { ok: false, msg: '' };
    S.lockEvents.push({ time: S.sim.now, type: on ? '現場 App 封閉' : '現場 App 恢復', card_no: '', note: by || '' });
    clearCache(); save();
    return { ok: true, msg: on ? '已封閉' : '已恢復' };
  }
  function setPower(on) {
    const now = S.sim.now;
    if (!on && S.sim.power) { S.lockEvents.push({ time: now, type: '斷電解鎖', card_no: '', note: '' }); S.sim.powerOffAt = now; }
    if (on && !S.sim.power) {
      const mins = Math.round((now - (S.sim.powerOffAt || now)) / M);
      S.lockEvents.push({ time: now, type: '復電', card_no: '', note: `斷電 ${mins} 分鐘` });
      if (siteStatus(S.sim.powerOffAt || now).state === 'closed' || siteStatus(now).state === 'closed')
        addIncident({ source: '設備', type: '設備故障', desc: `斷電未上鎖 ${mins} 分鐘` });
      if (siteStatus(now).state === 'closed') S.lockEvents.push({ time: now, type: '自動上鎖', card_no: '', note: '復電' });
    }
    S.sim.power = on; save();
  }
  // 缺漏區間：斷電或感測器故障期間，現場設備沒有紀錄
  function gaps() {
    const out = [];
    const scan = (list, a, b, label) => {
      let off = null;
      for (const e of list.slice().sort((x, y) => x.time - y.time)) {
        if (e.type === a) off = e.time;
        else if (e.type === b && off != null) { out.push({ s: off, e: e.time, label }); off = null; }
      }
      if (off != null) out.push({ s: off, e: null, label });
    };
    scan(S.lockEvents, '斷電解鎖', '復電', '斷電');
    scan(S.deviceEvents || [], '感測器斷線', '感測器恢復連線', '感測器斷線');
    return out.sort((x, y) => x.s - y.s);
  }
  // 設備自身異常（自動記錄）
  function setBattery(low) {
    S.deviceEvents = S.deviceEvents || [];
    const now = S.sim.now;
    if (low && S.sim.battery !== '低') {
      S.deviceEvents.push({ time: now, type: '電量不足', note: '讀卡機' });
      addIncident({ source: '設備', type: '電量不足', desc: '讀卡機電量低於 20%' });
    }
    if (!low && S.sim.battery === '低') S.deviceEvents.push({ time: now, type: '更換電池', note: '讀卡機' });
    S.sim.battery = low ? '低' : '正常'; save();
  }
  function setSensor(ok) {
    S.deviceEvents = S.deviceEvents || [];
    const now = S.sim.now;
    if (!ok && S.sim.sensor !== '斷線') {
      S.deviceEvents.push({ time: now, type: '感測器斷線', note: '人流感測器' });
      addIncident({ source: '設備', type: '設備故障', desc: '人流感測器斷線（控制器收不到回應）' });
    }
    if (ok && S.sim.sensor === '斷線') S.deviceEvents.push({ time: now, type: '感測器恢復連線', note: '人流感測器' });
    S.sim.sensor = ok ? '正常' : '斷線'; clearCache(); save();
  }
  // 清潔人員現場回報：選擇異常類型並感應卡片
  function reportIncident(cardNo, type) {
    if (!S.sim.power) return { ok: false, msg: '' };
    const c = cardByNo(cardNo);
    if (!c || c.status !== '啟用') return { ok: false, msg: '無效卡片' };
    S.taps.push({ time: S.sim.now, card_no: cardNo, name: c.name, type: '異常回報', shift_id: '', incident_type: type });
    addIncident({ source: '人工回報', type, desc: '清潔人員現場回報' });
    S.sync.pending++; save();
    return { ok: true, msg: '已回報' };
  }
  function addIncident(x) {
    const id = 'INC-' + String(S.incidents.length + 1).padStart(3, '0');
    S.incidents.push({ incident_id: id, time: S.sim.now, status: '待處理', assignee: '', log: [], ...x });
    save(); return id;
  }
  // 同步：人員到現場以手機 App 連線現場控制器，上傳紀錄並下載最新設定
  // 第一段：人員在現場用手機 App 連線控制器，讀取紀錄存在手機，並把手機內的設定寫入現場
  function phoneSync() {
    if (!S.sim.power) return { ok: false, msg: '現場斷電，無法連線' };
    ensurePhone(S);
    S.phone.readAt = S.sim.now;
    S.deviceConfig = clone(S.phone.config);
    clearCache(); save();
    return { ok: true, msg: '已讀取現場紀錄' };
  }
  // 第二段：手機回到有網路的地方，把手機內的資料上傳後台，並下載最新設定到手機
  function sync() {
    ensurePhone(S);
    const fresh = S.phone.readAt > S.sync.last;
    if (fresh) S.sync.last = S.phone.readAt;
    S.sync.pending = 0;
    const cfgNew = !same(S.phone.config, configOf(S));
    S.phone.config = configOf(S);
    clearCache(); save();
    return { ok: true, msg: fresh ? '已上傳手機內的現場資料' : (cfgNew ? '手機內沒有新的現場資料；已下載最新設定' : '手機內沒有新的現場資料') };
  }

  // ---------- 匯入 Excel ----------
  function importWorkbook(wb, XLSX) {
    const sh = name => wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '', raw: false }) : null;
    const need = ['清潔人員', '班別', '感應紀錄', '人流事件'];
    const miss = need.filter(n => !wb.Sheets[n]);
    if (miss.length) throw new Error('缺少工作表：' + miss.join('、'));
    const D = {
      settings: S.settings,
      cleaners: sh('清潔人員').map(r => ({ cleaner_id: r['人員編號'], name: r['姓名'], card_no: r['感應卡號'], status: r['狀態'] || '啟用' })),
      shifts: sh('班別').map(r => ({ shift_id: r['班別編號'], date: r['日期'], start: r['開始'], end: r['結束'], is_last: r['最後一班'] === '是', cleaner: r['排班人員'] })),
      taps: sh('感應紀錄').map(r => ({ time: r['時間'], card_no: r['感應卡號'], name: r['姓名'], type: r['類型'], shift_id: r['班別編號'], counted_n: r['點數人數'] === '' ? '' : Number(r['點數人數']), result: r['關閉結果'], incident_type: r['異常類型'] || undefined })),
      flow_events: sh('人流事件').map(r => [r['時間'], r['方向'] === '進入' ? 1 : 0]),
      lock_events: (sh('門鎖紀錄') || []).map(r => ({ time: r['時間'], type: r['事件'], card_no: r['感應卡號'], note: r['備註'] })),
      incidents: (sh('異常紀錄') || []).map(r => ({ incident_id: r['編號'], time: r['發生時間'], source: r['來源'], type: r['類型'], desc: r['說明'], status: r['狀態'], assignee: r['處理人員'] })),
      schedules: (sh('開放設定') || []).map(r => ({ schedule_id: r['編號'], schedule_type: r['類型'], start: r['開始'], end: r['結束'], note: r['備註'], set_by: r['設定人員'] })),
      truth_hourly: Object.fromEntries((sh('真實值（僅供驗證）') || []).map(r => [r['時段'], [Number(r['真實進入']), Number(r['真實離開'])]])),
      sync: { last_sync: fmt(Date.now(), true), device: '匯入資料', pending: 0 },
    };
    if (!D.schedules.length) D.schedules = [{ schedule_id: 'S001', schedule_type: '一般開放', start: '08:00', end: '24:00', note: '每日', set_by: '' }];
    const st = fromDemo(D, false);
    const last = Math.max(...st.events.map(e => e[0]));
    st.sim.now = last; st.sim.simulatedUntil = last + DAY * 365;
    S = st; clearCache(); save();
    return { events: st.events.length, taps: st.taps.length, shifts: st.shifts.length };
  }

  return {
    INCIDENT_TYPES: ['門扇', '菸桶', '排風設備', '照明', '燈號顯示', '設施損壞'],
    get S() { return S; }, load, save, reset, parse, fmt, fmtTime, dayKey, dayStart, hm, H, M, DAY,
    liveStatus, siteStatus, occupancyNow, rates, correctionsFor, hourly, fullStats, attendance, eventsBetween, dayKeys,
    withView, configPending, configState, phoneSync, appClose, appClosed, setNow, tap, confirmTap, closingReport, flow, setPower, setBattery, setSensor, reportIncident, gaps, afterCloseReport, addIncident, sync, importWorkbook, clearCache, closures, inOpenHours,
  };
})();
