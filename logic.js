/* 計算邏輯（不碰畫面，Node 也能跑測試）
   訓練量兩種：
   - 係數組數＝每一組完成的「正式組」（熱身組不算），對動作裡每個肌群加上它的係數（主要 1、次要 0.5，可改）
   - 係數負荷＝係數 × 負荷重量 × 次數
       重量動作：重量；徒手動作：體重＋額外負重；輔助動作：體重－輔助（不會小於 0）；計時、距離動作：0
       體重用「離那次訓練最近、在它之前」的體重紀錄，之前沒有就用最早的一筆，完全沒記體重就當 0（只算加重）
   算訓練量一律用「動作現在的係數」，改了係數，以前的週也會跟著重算。
   組的種類 ty：n 一般、w 熱身、d 遞減、f 力竭（舊資料沒有 ty 就是一般）。 */
(function (root) {
  const DAY = 864e5;
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '.')); return isFinite(n) ? n : 0; };
  const round = (n, d = 2) => Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
  const SET_TYPES = { n: '一般', w: '熱身', d: '遞減', f: '力竭' };
  const SET_MARK = { n: '', w: '熱', d: '減', f: '竭' };

  /* ---------- 日期 ---------- */
  // 一週從星期一 00:00（手機的時區）開始
  function weekStart(ts) {
    const d = new Date(ts); d.setHours(0, 0, 0, 0);
    const wd = (d.getDay() + 6) % 7; // 一＝0 … 日＝6
    d.setDate(d.getDate() - wd);
    return d.getTime();
  }
  function addWeeks(ws, n) { const d = new Date(ws); d.setDate(d.getDate() + 7 * n); return d.getTime(); }
  function monthStart(ts) { const d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  function addMonths(ms, n) { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); }
  function dayStart(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }

  /* ---------- 組與負荷 ---------- */
  const doneSets = item => (item.sets || []).filter(s => s.done);
  const isWork = s => s.done && s.ty !== 'w';
  const workSets = item => (item.sets || []).filter(isWork);
  // 體重紀錄 body：[{ at, wt, … }]
  function bodyWeightAt(body, ts) {
    let before = null, first = null;
    for (const b of body || []) {
      const wt = num(b.wt); if (!(wt > 0)) continue;
      if (b.at <= ts && (!before || b.at > before.at)) before = b;
      if (!first || b.at < first.at) first = b;
    }
    const b = before || first;
    return b ? num(b.wt) : 0;
  }
  function setLoad(kind, s, bw) {
    const w = num(s.w), r = num(s.r);
    if (kind === 'bw') return (bw + w) * r;
    if (kind === 'as') return Math.max(0, bw - w) * r;
    if (kind === 't' || kind === 'd') return 0;
    return w * r;
  }
  // 一次訓練或一堆訓練的各肌群訓練量：{ 肌群: { sets, load } }
  function volume(workouts, getEx, body) {
    const v = {};
    for (const w of workouts) {
      const bw = bodyWeightAt(body, w.start);
      for (const it of w.items || []) {
        const ex = getEx(it.ex); if (!ex) continue;
        for (const s of workSets(it)) {
          const load = setLoad(ex.kind, s, bw);
          for (const mu of ex.muscles) {
            const c = num(mu.c); if (!c) continue;
            const o = v[mu.m] || (v[mu.m] = { sets: 0, load: 0 });
            o.sets += c; o.load += c * load;
          }
        }
      }
    }
    for (const k in v) { v[k].sets = round(v[k].sets); v[k].load = round(v[k].load, 1); }
    return v;
  }
  function weekWorkouts(workouts, ws) { const we = addWeeks(ws, 1); return workouts.filter(w => w.start >= ws && w.start < we); }
  function weekVolume(workouts, getEx, ws, body) { return volume(weekWorkouts(workouts, ws), getEx, body); }
  function monthWorkouts(workouts, ms) { const me = addMonths(ms, 1); return workouts.filter(w => w.start >= ms && w.start < me); }
  // 上次做這個動作的各組（給「上次」那欄與打勾時自動帶入），含熱身組
  function previousSets(workouts, exId, beforeTs) {
    let best = null;
    for (const w of workouts) {
      if (beforeTs != null && w.start >= beforeTs) continue;
      const it = (w.items || []).find(i => i.ex === exId && doneSets(i).length);
      if (it && (!best || w.start > best.start)) best = { start: w.start, sets: doneSets(it) };
    }
    return best ? best.sets : [];
  }
  const countSets = w => (w.items || []).reduce((n, it) => n + workSets(it).length, 0);
  function totalLoad(w, getEx, body) {
    const bw = bodyWeightAt(body, w.start);
    return (w.items || []).reduce((n, it) => { const ex = getEx(it.ex); return n + (ex ? workSets(it).reduce((m, s) => m + setLoad(ex.kind, s, bw), 0) : 0); }, 0);
  }

  /* ---------- 1RM 與個人紀錄（PR） ---------- */
  // Epley：重量 ×（1 ＋ 次數 ÷ 30）；1 下就是重量本身；超過 12 下不拿來推估
  function e1rm(w, r) { w = num(w); r = num(r); if (!(w > 0) || !(r >= 1) || r > 12) return 0; return r === 1 ? w : round(w * (1 + r / 30), 1); }
  const REC_NAMES = { heavy: '最大重量', orm: '推估 1RM', setVol: '單組最大量', reps: '最多次數', added: '最大加重', dur: '最長時間', dist: '最遠距離' };
  function recKeys(kind) {
    if (kind === 'w') return ['heavy', 'orm', 'setVol'];
    if (kind === 'bw') return ['reps', 'added'];
    if (kind === 'as') return ['reps'];
    if (kind === 't') return ['dur'];
    if (kind === 'd') return ['dist', 'dur'];
    return [];
  }
  function recVal(key, s) {
    switch (key) {
      case 'heavy': return num(s.w);
      case 'orm': return e1rm(s.w, s.r);
      case 'setVol': return round(num(s.w) * num(s.r), 1);
      case 'reps': return num(s.r);
      case 'added': return num(s.w);
      case 'dur': return num(s.sec);
      case 'dist': return num(s.km);
    }
    return 0;
  }
  // 一個動作到某個時間點之前的最佳紀錄：{ key: { v, at } }
  function records(workouts, exId, kind, beforeTs) {
    const rec = {};
    const keys = recKeys(kind);
    for (const w of workouts) {
      if (beforeTs != null && w.start >= beforeTs) continue;
      for (const it of w.items || []) {
        if (it.ex !== exId) continue;
        for (const s of workSets(it)) for (const k of keys) {
          const v = recVal(k, s);
          if (v > 0 && (!rec[k] || v > rec[k].v)) rec[k] = { v, at: w.start };
        }
      }
    }
    return rec;
  }
  // 這一組破了哪些紀錄（以前完全沒做過這個動作就不算破紀錄）
  function beats(rec, kind, s, hadBefore) {
    if (!hadBefore || !isWork(s)) return [];
    return recKeys(kind).filter(k => { const v = recVal(k, s); return v > 0 && (!rec[k] || v > rec[k].v); });
  }
  // 一次完成的訓練裡，每一組破了哪些紀錄：{ '動作序號-組序號': [key…] }
  function workoutPRs(workouts, w, getEx) {
    const out = {};
    const prior = workouts.filter(x => x.id !== w.id && x.start < w.start);
    const state = {}; // 動作 id → { rec, had }
    (w.items || []).forEach((it, i) => {
      const ex = getEx(it.ex); if (!ex) return;
      const st = state[it.ex] || (state[it.ex] = { rec: records(prior, it.ex, ex.kind), had: prior.some(x => (x.items || []).some(y => y.ex === it.ex && workSets(y).length)) });
      (it.sets || []).forEach((s, j) => {
        const b = beats(st.rec, ex.kind, s, st.had);
        if (b.length) out[i + '-' + j] = b;
        if (!isWork(s)) return;
        for (const k of recKeys(ex.kind)) { const v = recVal(k, s); if (v > 0 && (!st.rec[k] || v > st.rec[k].v)) st.rec[k] = { v, at: w.start }; }
      });
    });
    return out;
  }
  const countPRs = prs => Object.values(prs).reduce((n, a) => n + a.length, 0);
  // 每次訓練這個動作的最佳值（給折線圖）：[{ at, orm, heavy, vol, reps, dur, dist }]
  function exerciseSeries(workouts, exId, kind, body) {
    const out = [];
    for (const w of workouts.slice().sort((a, b) => a.start - b.start)) {
      const sets = (w.items || []).filter(i => i.ex === exId).flatMap(workSets);
      if (!sets.length) continue;
      const bw = bodyWeightAt(body, w.start);
      out.push({
        at: w.start,
        orm: Math.max(0, ...sets.map(s => e1rm(s.w, s.r))),
        heavy: Math.max(0, ...sets.map(s => num(s.w))),
        vol: round(sets.reduce((n, s) => n + setLoad(kind, s, bw), 0), 1),
        reps: Math.max(0, ...sets.map(s => num(s.r))),
        dur: Math.max(0, ...sets.map(s => num(s.sec))),
        dist: Math.max(0, ...sets.map(s => num(s.km)))
      });
    }
    return out;
  }
  function exerciseHistory(workouts, exId) {
    return workouts.filter(w => (w.items || []).some(i => i.ex === exId && doneSets(i).length)).sort((a, b) => b.start - a.start)
      .map(w => ({ w, sets: w.items.filter(i => i.ex === exId).flatMap(doneSets) }));
  }

  /* ---------- 熱身組與槓片 ---------- */
  // 槓子的動作：空槓 ×10、40%×8、60%×5、80%×3；沒有槓子的：50%×8、75%×4。重量照最小的槓片湊得出來的級距取整
  function warmupSets(working, bar, plates, barbell) {
    working = num(working); bar = barbell ? num(bar) : 0;
    const minPlate = Math.min(...(plates || [1.25]).map(num).filter(x => x > 0));
    const step = barbell ? 2 * (isFinite(minPlate) ? minPlate : 1.25) : 1;
    const steps = barbell ? [[0.4, 8], [0.6, 5], [0.8, 3]] : [[0.5, 8], [0.75, 4]];
    const out = [];
    if (barbell && bar > 0 && working > bar) out.push({ w: bar, r: 10 });
    for (const [p, r] of steps) {
      const w = round(Math.round(working * p / step) * step, 2);
      if (w <= (out.length ? out[out.length - 1].w : 0) || w >= working || (barbell && w <= bar)) continue;
      out.push({ w, r });
    }
    return out;
  }
  // 每邊要放哪些槓片（從大的開始放），湊不到的剩多少
  function platesFor(total, bar, plates) {
    let side = (num(total) - num(bar)) / 2;
    if (!(side > 0)) return { side: [], rest: 0, ok: num(total) === num(bar) };
    const list = (plates || []).map(num).filter(x => x > 0).sort((a, b) => b - a), out = [];
    for (const p of list) while (side >= p - 1e-9) { out.push(p); side = round(side - p, 4); }
    return { side: out, rest: round(side, 3), ok: side < 1e-6 };
  }

  /* ---------- 統計 ---------- */
  function weeklySeries(workouts, getEx, body, n, now) {
    const ws0 = weekStart(now), out = [];
    for (let k = n - 1; k >= 0; k--) {
      const ws = addWeeks(ws0, -k), list = weekWorkouts(workouts, ws);
      out.push({ ws, count: list.length, sets: list.reduce((m, w) => m + countSets(w), 0), load: round(list.reduce((m, w) => m + totalLoad(w, getEx, body), 0), 1), dur: list.reduce((m, w) => m + Math.max(0, (w.end || w.start) - w.start), 0) });
    }
    return out;
  }
  function summary(list, getEx, body) {
    const days = new Set(list.map(w => dayStart(w.start)));
    return {
      count: list.length, days: days.size,
      dur: list.reduce((m, w) => m + Math.max(0, (w.end || w.start) - w.start), 0),
      sets: list.reduce((m, w) => m + countSets(w), 0),
      load: round(list.reduce((m, w) => m + totalLoad(w, getEx, body), 0), 1)
    };
  }
  function monthReport(workouts, getEx, body, ms) {
    const list = monthWorkouts(workouts, ms), prev = monthWorkouts(workouts, addMonths(ms, -1));
    const exCount = {};
    let prs = 0;
    for (const w of list) {
      for (const it of w.items || []) { const n = workSets(it).length; if (n) exCount[it.ex] = (exCount[it.ex] || 0) + n; }
      prs += countPRs(workoutPRs(workouts, w, getEx));
    }
    const top = Object.entries(exCount).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([ex, sets]) => ({ ex, sets }));
    return { ...summary(list, getEx, body), prev: summary(prev, getEx, body), muscles: volume(list, getEx, body), top, prs };
  }
  function calendarDays(workouts, ms) {
    const out = {};
    for (const w of monthWorkouts(workouts, ms)) { const d = new Date(w.start).getDate(); out[d] = (out[d] || 0) + 1; }
    return out;
  }

  /* ---------- 格式 ---------- */
  function fmtDur(ms) {
    const m = Math.max(0, Math.round(ms / 6e4));
    return m < 60 ? m + ' 分' : Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
  }
  function fmtClock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  // 秒數 → 1:30 或 1:02:03
  function fmtSec(sec) {
    sec = Math.round(num(sec)); if (!(sec > 0)) return '';
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
  }
  // 「90」「1:30」「1:02:03」→ 秒數；看不懂回 NaN，空白回 0
  function parseSec(t) {
    t = String(t == null ? '' : t).trim().replace('：', ':'); if (!t) return 0;
    if (/^\d+(\.\d+)?$/.test(t)) return Math.round(num(t));
    if (!/^\d+(:\d{1,2}){1,2}$/.test(t)) return NaN;
    return t.split(':').map(Number).reduce((a, b) => a * 60 + b, 0);
  }
  function fmtNum(n) { return round(n, 1).toLocaleString('zh-TW'); }
  const WD = '日一二三四五六';
  function fmtDate(ts) { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）'; }
  function fmtYmd(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtTime(ts) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function fmtMonth(ms) { const d = new Date(ms); return d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月'; }
  function defaultTitle(ts) { const h = new Date(ts).getHours(); return (h < 5 ? '深夜' : h < 11 ? '早上' : h < 14 ? '中午' : h < 18 ? '下午' : '晚上') + '的訓練'; }

  /* ---------- 檢查 ---------- */
  // 檢查動作的肌群設定：至少一個（計時、距離動作可以不放）、不重複、係數 0～5
  function checkMuscles(list, valid, kind) {
    if (!list.length) return kind === 't' || kind === 'd' ? '' : '至少要有一個肌群';
    const seen = new Set();
    for (const mu of list) {
      if (!valid.has(mu.m)) return '肌群不對';
      if (seen.has(mu.m)) return '同一個肌群只能放一次';
      seen.add(mu.m);
      const c = num(mu.c);
      if (!(String(mu.c).trim() !== '' && c >= 0 && c <= 5)) return '係數要填 0～5 的數字';
    }
    return '';
  }
  // 匯入備份的基本檢查
  function checkBackup(o) {
    if (!o || typeof o !== 'object' || o.app !== 'fl-training' || !Array.isArray(o.workouts)) return '這不是健身記錄的備份檔';
    for (const w of o.workouts) if (!w || typeof w.start !== 'number' || !Array.isArray(w.items)) return '備份檔裡的訓練紀錄格式不對';
    return '';
  }
  // 舊版（v1）資料轉成 v2：組加上種類、補上菜單、資料夾、身體數據與新設定
  function migrate(d) {
    const fixSets = list => (list || []).forEach(w => (w.items || []).forEach(it => (it.sets || []).forEach(s => { if (!s.ty) s.ty = 'n'; })));
    fixSets(d.workouts); if (d.active) fixSets([d.active]);
    d.routines = Array.isArray(d.routines) ? d.routines : [];
    d.folders = Array.isArray(d.folders) ? d.folders : [];
    d.body = Array.isArray(d.body) ? d.body : [];
    d.v = 2;
    return d;
  }

  /* ---------- 匯入 Hevy 匯出的 CSV ---------- */
  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    text = String(text).replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; continue; }
      if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ''));
  }
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  // 「26 Dec 2024, 18:05」「Dec 26, 2024 6:05 PM」「2024-12-26 18:05:00」都看得懂，當成手機的時區
  function parseDate(s) {
    s = String(s || '').trim(); let m;
    if ((m = s.match(/^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4}),? (\d{1,2}):(\d{2})/))) return new Date(+m[3], MON[m[2].toLowerCase()], +m[1], +m[4], +m[5]).getTime();
    if ((m = s.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4}),? (\d{1,2}):(\d{2})\s*(AM|PM)?/i))) { let h = +m[4]; if (m[6]) h = h % 12 + (/pm/i.test(m[6]) ? 12 : 0); return new Date(+m[3], MON[m[1].toLowerCase()], +m[2], h, +m[5]).getTime(); }
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:?\d{2})?/))) return m[7] ? Date.parse(s) : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)).getTime();
    return NaN;
  }
  const HEVY_TYPE = { normal: 'n', warmup: 'w', 'warm up': 'w', dropset: 'd', 'drop set': 'd', failure: 'f' };
  function hevyParse(text) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { error: '檔案是空的' };
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = n => head.indexOf(n);
    const need = ['title', 'start_time', 'exercise_title'];
    if (need.some(n => col(n) < 0) || (col('weight_kg') < 0 && col('weight_lbs') < 0 && col('reps') < 0)) return { error: '看不懂這個檔案的欄位，請選 Hevy「Export Workouts」匯出的 CSV' };
    const get = (r, n) => { const i = col(n); return i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim(); };
    const byKey = new Map(), bad = [];
    rows.slice(1).forEach((r, k) => {
      const start = parseDate(get(r, 'start_time'));
      if (!isFinite(start)) { bad.push(k + 2); return; }
      const title = get(r, 'title'), key = start + '|' + title;
      let w = byKey.get(key);
      if (!w) { const end = parseDate(get(r, 'end_time')); w = { title, start, end: isFinite(end) && end >= start ? end : start, note: get(r, 'description'), items: [] }; byKey.set(key, w); }
      const name = get(r, 'exercise_title'); if (!name) return;
      const sup = get(r, 'superset_id');
      let it = w.items[w.items.length - 1];
      if (!it || it.name !== name) { it = { name, note: get(r, 'exercise_notes'), sup: sup ? 'h' + sup : '', sets: [] }; w.items.push(it); }
      let kg = get(r, 'weight_kg'); if (kg === '' && get(r, 'weight_lbs') !== '') kg = String(round(num(get(r, 'weight_lbs')) * 0.45359237, 1));
      const km = get(r, 'distance_km') !== '' ? num(get(r, 'distance_km')) : get(r, 'distance_miles') !== '' ? round(num(get(r, 'distance_miles')) * 1.609344, 2) : 0;
      it.sets.push({ ty: HEVY_TYPE[get(r, 'set_type').toLowerCase()] || 'n', w: num(kg), r: num(get(r, 'reps')), km, sec: num(get(r, 'duration_seconds')), rpe: get(r, 'rpe') === '' ? '' : num(get(r, 'rpe')), done: true, hasW: kg !== '' });
    });
    const workouts = [...byKey.values()].filter(w => w.items.length).sort((a, b) => a.start - b.start);
    return { workouts, bad };
  }
  // 從 Hevy 的組猜記錄方式
  function guessKind(sets) {
    const any = f => sets.some(f);
    if (any(s => s.km > 0)) return 'd';
    if (any(s => s.sec > 0) && !any(s => s.r > 0)) return 't';
    if (!any(s => s.hasW && s.w > 0)) return 'bw';
    return 'w';
  }
  const normName = s => String(s || '').toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '');
  const baseName = s => normName(String(s || '').replace(/\([^)]*\)/g, ''));
  // 用英文名對內建或自訂動作：先比完整名稱，再比去掉括號（器材）的名稱（要剛好一個對得上）
  function matchExercise(name, list) {
    const n = normName(name);
    const hit = list.filter(e => normName(e.en) === n || normName(e.name) === n);
    if (hit.length) return hit[0].id;
    const b = baseName(name);
    const hit2 = list.filter(e => e.en && baseName(e.en) === b);
    return hit2.length === 1 ? hit2[0].id : '';
  }

  const out = { DAY, num, round, SET_TYPES, SET_MARK, weekStart, addWeeks, monthStart, addMonths, dayStart, doneSets, isWork, workSets, bodyWeightAt, setLoad, volume, weekWorkouts, weekVolume, monthWorkouts, previousSets, countSets, totalLoad, e1rm, REC_NAMES, recKeys, recVal, records, beats, workoutPRs, countPRs, exerciseSeries, exerciseHistory, warmupSets, platesFor, weeklySeries, summary, monthReport, calendarDays, fmtDur, fmtClock, fmtSec, parseSec, fmtNum, fmtDate, fmtYmd, fmtTime, fmtMonth, defaultTitle, checkMuscles, checkBackup, migrate, parseCSV, parseDate, hevyParse, guessKind, normName, matchExercise };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.L = out;
})(typeof window !== 'undefined' ? window : globalThis);
