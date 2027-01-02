/* 健身記錄 App 主程式（畫面與操作）
   分頁：#train 訓練（菜單、進行中的訓練）、#log 紀錄（月曆與每次訓練）、#stats 統計（每週訓練量與人體圖、趨勢、月報、身體數據）、
        #lib 動作庫（肌群與係數、每個動作的紀錄）、#settings 設定（外觀、休息、槓片、備份、匯入 Hevy、版本與更新）
   資料在 store.js（存手機），計算在 logic.js，內建動作與入門菜單在 exercises.js。
   視窗（sheet）點外面不會關，只能按視窗裡的按鈕；Esc 等於按「取消／關閉」。 */
(function () {
  'use strict';
  const VERSION = '0.2.0';
  const BUILT = '2027-01-02 11:47'; // 上架時間（台灣時間到分鐘），上架工具 tools/pages/publish.sh 會填；空的＝還沒上架的開發版
  const L = window.L, S = window.Store, D = window.FLData;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MN = Object.fromEntries(D.MUSCLES.map(m => [m.k, m.n]));
  const VALID = new Set(D.MUSCLES.map(m => m.k));
  const TITLES = { train: '訓練', log: '紀錄', stats: '統計', lib: '動作庫', settings: '設定' };
  const EQUIPS = ['槓鈴', '啞鈴', '繩索', '機械', '壺鈴', '徒手', '有氧', '其他'];
  const REST_OPTS = [0, 30, 45, 60, 90, 120, 150, 180, 240, 300];
  const st = { tab: 'train', week: L.weekStart(Date.now()), month: L.monthStart(Date.now()), smonth: L.monthStart(Date.now()), sseg: 'vol', bodyKey: 'wt', exMetric: '',
    libQ: '', libM: '', pkQ: '', pkM: '', pkFor: 'w', edit: null, dirty: false, rest: null, redit: null };
  const fmtW = v => String(L.round(L.num(v), 2));
  const getEx = id => S.getEx(id);
  const exOf = id => S.getEx(id) || { id, name: '（已刪除的動作）', en: '', kind: 'w', equip: '', muscles: [] };
  const body = () => S.d.body;
  const restText = o => !o ? '不休息' : o < 60 ? o + ' 秒' : Math.floor(o / 60) + ' 分' + (o % 60 ? ' ' + (o % 60) + ' 秒' : '');
  // 每種記錄方式要填的欄位
  const FIELDS = { w: [['w', '公斤'], ['r', '次數']], bw: [['w', '加重'], ['r', '次數']], as: [['w', '減重'], ['r', '次數']], t: [['sec', '時間']], d: [['km', '公里'], ['sec', '時間']] };
  const fieldsOf = kind => FIELDS[kind] || FIELDS.w;
  function setText(kind, s) {
    const w = fmtW(s.w), r = fmtW(s.r);
    if (kind === 'bw') return (L.num(s.w) ? '+' + w + ' 公斤 × ' : '') + r + ' 下';
    if (kind === 'as') return '輔助 ' + w + ' 公斤 × ' + r + ' 下';
    if (kind === 't') return L.fmtSec(L.num(s.sec));
    if (kind === 'd') return fmtW(s.km) + ' 公里' + (L.num(s.sec) ? '・' + L.fmtSec(L.num(s.sec)) : '');
    return w + ' 公斤 × ' + r + ' 下';
  }
  function shortSet(kind, s) {
    if (!s) return '－';
    const w = fmtW(s.w), r = fmtW(s.r);
    if (kind === 'bw') return (L.num(s.w) ? '+' + w + '×' : '') + r;
    if (kind === 'as') return '−' + w + '×' + r;
    if (kind === 't') return L.fmtSec(L.num(s.sec));
    if (kind === 'd') return fmtW(s.km) + 'km';
    return w + '×' + r;
  }
  const recText = (kind, k, v) => k === 'dur' ? L.fmtSec(v) : k === 'dist' ? fmtW(v) + ' 公里' : k === 'reps' ? fmtW(v) + ' 下' : fmtW(v) + ' 公斤';

  /* ---------- 小工具：提示、視窗、詢問 ---------- */
  let toastT = 0;
  function toast(msg, btn, fn, kind) {
    const t = $('#toast'); $('#toast-msg').textContent = msg; t.className = kind || '';
    const b = $('#toast-btn'); b.textContent = btn || ''; b.style.display = btn ? '' : 'none'; b.onclick = () => { t.style.display = 'none'; fn && fn(); };
    t.style.display = 'flex'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, btn ? 6000 : kind ? 3800 : 2600);
  }
  let sheetKind = '';
  function openSheet(html, kind) { sheetKind = kind || ''; $('#sheet-root').innerHTML = '<div class="sheet-bg"><div class="sheet" role="dialog" aria-modal="true">' + html + '</div></div>'; }
  function closeSheet() { sheetKind = ''; st.edit = null; st.dirty = false; $('#sheet-root').innerHTML = ''; }
  const sheetEl = () => $('#sheet-root .sheet');
  let askDone = null;
  // 網站自己的詢問小框：buttons = [{ l: 字, v: 回傳值, c: 'primary'|'danger' }]，回傳按下的 v；按 Esc 回傳第一個
  function ask(title, msg, buttons, col) {
    return new Promise(res => {
      askDone = v => { askDone = null; $('#ask-root').innerHTML = ''; res(v); };
      $('#ask-root').innerHTML = '<div class="sheet-bg ask"><div class="sheet" role="alertdialog" aria-modal="true"><h2>' + esc(title) + '</h2>' + (msg ? '<p>' + esc(msg) + '</p>' : '')
        + '<div class="actions" style="flex-wrap:wrap' + (col ? ';flex-direction:column' : '') + '">' + buttons.map((b, i) => '<button class="btn ' + (b.c || '') + '" data-ask="' + i + '">' + esc(b.l) + '</button>').join('') + '</div></div></div>';
      $('#ask-root').querySelectorAll('[data-ask]').forEach(el => { el.onclick = () => askDone(buttons[+el.dataset.ask].v); });
      askDone.first = buttons[0].v;
    });
  }
  const okBox = (t, m) => ask(t, m, [{ l: '知道了', v: 0, c: 'primary' }]);

  /* ---------- 外觀 ---------- */
  function applyTheme() {
    const t = S.d.settings.theme, r = document.documentElement;
    if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
    const dark = t === 'dark' || (t !== 'light' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => { m.content = t === 'auto' ? ((m.getAttribute('media') || '').includes('dark') ? '#0D0F12' : '#FFFFFF') : (dark ? '#0D0F12' : '#FFFFFF'); });
  }

  /* ---------- 畫面切換 ---------- */
  function go(tab) { if (!TITLES[tab]) return; st.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo(0, 0); }
  function render() {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
    const a = S.d.active;
    $('#title').textContent = st.tab === 'train' && st.redit ? (st.redit.id ? '編輯菜單' : '新菜單') : st.tab === 'train' && a ? (a.editing ? '修改訓練' : '訓練中') : TITLES[st.tab];
    $('#hd').innerHTML = '';
    const v = $('#view');
    v.innerHTML = st.tab === 'train' ? (st.redit ? reditHtml() : a ? workoutHtml() : homeHtml()) : st.tab === 'log' ? logHtml() : st.tab === 'stats' ? statsHtml() : st.tab === 'lib' ? libHtml() : settingsHtml();
    v.classList.toggle('has-rest', !!st.rest);
    tickElapsed();
  }

  /* ---------- 訓練分頁：首頁（開始、菜單） ---------- */
  function backupHint() {
    const s = S.d.settings, n = S.d.workouts.length;
    if (!n) return '';
    const days = s.lastExport ? Math.floor((Date.now() - s.lastExport) / L.DAY) : null;
    if (days != null && days < 14) return '';
    return '<div class="note warn">' + (days == null ? '還沒匯出過備份。' : '已經 ' + days + ' 天沒匯出備份。') + '資料只存在這支手機，建議定期匯出。 <button class="btn sm" data-act="export">匯出備份</button></div>';
  }
  function routineSummary(r) { return r.items.map(i => exOf(i.ex).name + (i.sets.length ? ' ×' + i.sets.length : '')).join('、') || '還沒有動作'; }
  function homeHtml() {
    const ws = L.weekStart(Date.now()), wk = L.weekWorkouts(S.d.workouts, ws);
    let h = '<button class="btn primary block big" data-act="start">開始空白訓練</button>';
    h += '<p class="muted small" style="text-align:center">這週訓練了 ' + wk.length + ' 次、' + wk.reduce((n, w) => n + L.countSets(w), 0) + ' 組</p>' + backupHint();
    h += '<div class="spread" style="margin-top:1rem"><h2 style="margin:0">菜單</h2><div class="row"><button class="btn sm" data-act="new-folder">＋ 資料夾</button><button class="btn sm primary" data-act="new-routine">＋ 菜單</button></div></div>';
    const groups = [{ id: '', name: '沒分資料夾' }].concat(S.d.folders);
    let any = false;
    for (const f of groups) {
      const list = S.d.routines.filter(r => (r.folder || '') === f.id && (f.id || !S.d.folders.some(x => x.id === r.folder)));
      if (!list.length && !f.id) continue;
      any = true;
      h += '<div class="folder"><h3>' + esc(f.name) + '・' + list.length + '</h3>' + (f.id ? '<button class="icon" data-act="folder-menu" data-id="' + esc(f.id) + '" aria-label="資料夾選單">⋯</button>' : '') + '</div>';
      if (!list.length) h += '<p class="muted small">這個資料夾是空的，在菜單的「⋯」可以移進來。</p>';
      for (const r of list) h += '<div class="card rcard" data-act="open-routine" data-id="' + esc(r.id) + '"><div class="spread"><h3>' + esc(r.name) + '</h3><button class="icon" data-act="routine-menu" data-id="' + esc(r.id) + '" aria-label="菜單選單">⋯</button></div><div class="ex">' + esc(routineSummary(r)) + '</div><button class="btn primary block" data-act="start-routine" data-id="' + esc(r.id) + '">開始這個菜單</button></div>';
    }
    if (!any) h += '<div class="card flat"><p class="muted">還沒有菜單。按「＋ 菜單」建一個，或練完之後在紀錄裡按「存成菜單」。</p></div>';
    return h;
  }

  /* ---------- 進行中的訓練 ---------- */
  const priorList = () => { const a = S.d.active; return S.d.workouts.filter(w => !a || w.id !== a.editing); };
  const prevFor = (exId) => { const a = S.d.active; return L.previousSets(priorList(), exId, a ? a.start : null); };
  function supLabels(items) {
    const map = {}; let n = 0;
    items.forEach((it, i) => { if (it.sup && items.some((x, k) => k !== i && x.sup === it.sup) && !(it.sup in map)) map[it.sup] = String.fromCharCode(65 + n++); });
    return map;
  }
  // 預設值（灰字）：菜單的目標 → 上次同一組 → 這次的上一組
  function ph(it, j, prev, f) {
    const s = it.sets[j];
    const t = s['t' + f]; if (t !== undefined && t !== '' && t != null) return String(t);
    const p = prev[j] || (j >= prev.length && prev.length ? null : null);
    if (p && L.num(p[f])) return fmtW(p[f]);
    if (j > 0) { const q = it.sets[j - 1]; if (q[f] !== '' && q[f] != null) return String(q[f]); const pq = ph(it, j - 1, prev, f); if (pq) return pq; }
    return '';
  }
  const secShow = s => s.sect != null ? s.sect : (L.num(s.sec) ? L.fmtSec(L.num(s.sec)) : '');
  function workoutHtml() {
    const a = S.d.active, rpe = S.d.settings.rpe;
    const prs = L.workoutPRs(priorList(), a, getEx);
    const sup = supLabels(a.items);
    let h = '<div class="wbar"><div class="m"><div><b id="w-time">0:00</b><span>時間</span></div><div><b>' + L.fmtNum(L.totalLoad(a, getEx, body())) + '</b><span>總重量 kg</span></div><div><b>' + L.countSets(a) + '</b><span>組數</span></div></div><button class="btn primary" data-act="finish">' + (a.editing ? '儲存' : '完成') + '</button></div>';
    h += '<input type="text" class="wtitle" id="w-title" maxlength="40" value="' + esc(a.title || '') + '" placeholder="' + esc(L.defaultTitle(a.start)) + '" aria-label="訓練標題">';
    if (!a.items.length) h += '<div class="card flat"><p class="muted">還沒有動作，按下面的「＋ 加動作」開始。</p></div>';
    a.items.forEach((it, i) => {
      const ex = exOf(it.ex), kind = ex.kind || 'w', F = fieldsOf(kind), prev = prevFor(it.ex);
      h += '<div class="card item' + (sup[it.sup] ? ' sup' : '') + '" data-item="' + i + '">';
      if (sup[it.sup]) h += '<div class="supl">超級組 ' + sup[it.sup] + '</div>';
      h += '<div class="head"><div class="name" data-act="ex-info" data-id="' + esc(it.ex) + '">' + esc(ex.name) + '<small>' + esc(D.KINDS[kind] || '') + '</small></div><button class="btn sm ghost" data-act="item-rest" data-i="' + i + '">休息 ' + esc(restText(it.rest)) + '</button><button class="icon" data-act="item-menu" data-i="' + i + '" aria-label="動作選單">⋯</button></div>';
      h += '<input type="text" class="inote" data-note="' + i + '" maxlength="120" value="' + esc(it.note || '') + '" placeholder="備註（例如座椅高度、握法）">';
      h += '<table class="sets"><thead><tr><th>組</th><th>上次</th>' + F.map(f => '<th>' + f[1] + '</th>').join('') + (rpe ? '<th class="rpe">RPE</th>' : '') + '<th class="ck">✓</th></tr></thead><tbody>';
      let no = 0;
      it.sets.forEach((s, j) => {
        if (s.ty !== 'w') no++;
        const mark = s.ty && s.ty !== 'n' ? L.SET_MARK[s.ty] : String(no);
        const pr = prs[i + '-' + j];
        h += '<tr class="' + (s.done ? 'done' : '') + '"><td><button class="sno ' + (s.ty || 'n') + '" data-act="set-type" data-i="' + i + '" data-j="' + j + '" aria-label="第 ' + (j + 1) + ' 組的種類">' + esc(mark) + '</button></td>';
        h += '<td class="last">' + esc(prev[j] ? shortSet(kind, prev[j]) : '－') + (pr ? '<span class="prm" title="破紀錄">PR</span>' : '') + '</td>';
        for (const [f] of F) {
          if (f === 'sec') h += '<td><input type="text" data-i="' + i + '" data-j="' + j + '" data-f="sec" value="' + esc(secShow(s)) + '" placeholder="' + esc(ph(it, j, prev, 'sec') ? L.fmtSec(L.num(ph(it, j, prev, 'sec'))) : '分:秒') + '" aria-label="時間"></td>';
          else h += '<td><input type="text" inputmode="decimal" data-i="' + i + '" data-j="' + j + '" data-f="' + f + '" value="' + esc(s[f] == null ? '' : s[f]) + '" placeholder="' + esc(ph(it, j, prev, f)) + '" aria-label="' + esc(F.find(x => x[0] === f)[1]) + '"></td>';
        }
        if (rpe) h += '<td class="rpe"><input type="text" inputmode="decimal" data-i="' + i + '" data-j="' + j + '" data-f="rpe" value="' + esc(s.rpe == null ? '' : s.rpe) + '" placeholder="－" aria-label="RPE"></td>';
        h += '<td class="ck"><button class="ckb' + (s.done ? ' on' : '') + '" data-act="set-done" data-i="' + i + '" data-j="' + j + '" aria-label="完成這組">✓</button></td></tr>';
      });
      h += '</tbody></table><button class="btn sm block" data-act="set-add" data-i="' + i + '">＋ 加一組</button></div>';
    });
    h += '<button class="btn block" data-act="add-ex" style="margin-top:.4rem">＋ 加動作</button>';
    h += '<label class="f"><span>這次的心得</span><textarea id="w-note" maxlength="500" placeholder="例如：睡不好、狀況不錯">' + esc(a.note || '') + '</textarea></label>';
    h += '<button class="btn danger block" data-act="discard">' + (a.editing ? '放棄修改' : '放棄這次訓練') + '</button>';
    return h;
  }
  function tickElapsed() {
    const a = S.d.active, el = $('#w-time');
    if (!el || !a) return;
    const sec = ((a.editing ? a.end : Date.now()) - a.start) / 1000;
    el.textContent = sec >= 3600 ? Math.floor(sec / 3600) + ':' + String(Math.floor(sec % 3600 / 60)).padStart(2, '0') + ':' + String(Math.floor(sec % 60)).padStart(2, '0') : L.fmtClock(sec);
  }
  const newSet = (ty) => ({ ty: ty || 'n', w: '', r: '', sec: '', km: '', rpe: '', done: false });
  function startWorkout() {
    if (S.d.active) return render();
    S.d.active = { id: S.uid(), start: Date.now(), title: '', note: '', routine: '', items: [] }; S.save(); render();
    openPicker('w');
  }
  function startFrom(items, title, routineId) {
    S.d.active = { id: S.uid(), start: Date.now(), title: title || '', note: '', routine: routineId || '', items: items.map(i => ({ uid: S.uid(), ex: i.ex, rest: i.rest == null ? S.d.settings.rest : i.rest, note: i.note || '', sup: i.sup || '',
      sets: (i.sets.length ? i.sets : [{}, {}, {}]).map(s => Object.assign(newSet(s.ty), { tw: s.w === '' || s.w == null ? '' : fmtW(s.w), tr: s.r === '' || s.r == null ? '' : fmtW(s.r), tsec: L.num(s.sec) ? String(L.num(s.sec)) : '', tkm: L.num(s.km) ? fmtW(s.km) : '' })) })) };
    S.save(); go('train');
  }
  async function startRoutine(id) {
    const r = S.d.routines.find(x => x.id === id); if (!r) return;
    if (S.d.active) return okBox('先處理進行中的訓練', '現在有一個進行中（或修改中）的訓練，完成或放棄之後才能開始新的。');
    closeSheet(); startFrom(r.items, r.name, r.id);
  }
  function addItem(id) {
    if (st.pkFor === 'r') return reAddItem(id);
    const a = S.d.active; if (!a) return;
    const prev = prevFor(id);
    const n = prev.length || 3;
    a.items.push({ uid: S.uid(), ex: id, rest: S.d.settings.rest, note: '', sup: '', sets: Array.from({ length: n }, (_, k) => newSet(prev[k] && prev[k].ty === 'w' ? 'w' : 'n')) });
    S.save(); render();
    const cards = document.querySelectorAll('[data-item]'); const last = cards[cards.length - 1]; if (last && last.scrollIntoView) last.scrollIntoView({ block: 'start' });
  }
  function fillFromPh(it, j, prev, kind) {
    const s = it.sets[j];
    for (const [f] of fieldsOf(kind)) {
      if (f === 'sec') { if (!L.num(s.sec)) { const p = ph(it, j, prev, 'sec'); if (p) s.sec = String(L.num(p)); } delete s.sect; continue; }
      if (s[f] === '' || s[f] == null) { const p = ph(it, j, prev, f); if (p !== '') s[f] = p; }
    }
  }
  function setDone(i, j) {
    const a = S.d.active, it = a.items[i], s = it.sets[j];
    if (s.done) { s.done = false; S.save(); render(); return; }
    const ex = exOf(it.ex), kind = ex.kind || 'w';
    fillFromPh(it, j, prevFor(it.ex), kind);
    const bad = m => { S.save(); render(); toast(m); };
    if (kind === 't') { if (!(L.num(s.sec) > 0)) return bad('先填時間再打勾'); }
    else if (kind === 'd') { if (!(L.num(s.km) > 0) && !(L.num(s.sec) > 0)) return bad('先填距離或時間再打勾'); }
    else {
      if (!(L.num(s.r) > 0)) return bad('先填次數再打勾');
      if ((s.w === '' || s.w == null) && kind === 'w') return bad('先填重量再打勾');
      if (s.w === '' || s.w == null) s.w = '0';
    }
    // 破紀錄：跟以前（和這次前面的組）比
    const prior = priorList().filter(w => w.start < a.start);
    const before = { id: '__x', start: a.start, items: a.items.map((x, k) => ({ ex: x.ex, sets: x.sets.map((y, m) => (k < i || (k === i && m < j)) ? y : Object.assign({}, y, { done: false })) })) };
    const all = prior.concat([before]);
    const rec = L.records(all, it.ex, kind);
    const had = prior.some(w => (w.items || []).some(y => y.ex === it.ex && L.workSets(y).length));
    s.done = true;
    const got = L.beats(rec, kind, s, had);
    S.save();
    if (got.length) toast('破紀錄！' + got.map(k => L.REC_NAMES[k] + ' ' + recText(kind, k, L.recVal(k, s))).join('、'), '', null, 'pr');
    const next = a.items[i + 1];
    const inSup = it.sup && next && next.sup === it.sup;
    if (!a.editing && it.rest > 0 && !inSup) startRest(it.rest); else render();
  }
  async function setTypeMenu(i, j) {
    const it = S.d.active.items[i];
    const v = await ask('第 ' + (j + 1) + ' 組', '熱身組不算進訓練量；遞減組和力竭組照算。', [{ l: '取消', v: '' }, { l: '一般組', v: 'n' }, { l: '熱身組', v: 'w' }, { l: '遞減組', v: 'd' }, { l: '力竭組', v: 'f' }, { l: '刪除這組', v: 'del', c: 'danger' }], true);
    if (!v) return;
    if (v === 'del') it.sets.splice(j, 1); else it.sets[j].ty = v;
    S.save(); render();
  }
  async function itemMenu(i) {
    const a = S.d.active, it = a.items[i], ex = exOf(it.ex), next = a.items[i + 1];
    const btns = [{ l: '關閉', v: '' }];
    if (i > 0) btns.push({ l: '往上移', v: 'up' });
    if (i < a.items.length - 1) btns.push({ l: '往下移', v: 'down' });
    if (next && !(it.sup && next.sup === it.sup)) btns.push({ l: '和下一個動作組成超級組', v: 'sup' });
    if (it.sup) btns.push({ l: '退出超級組', v: 'unsup' });
    if (ex.kind === 'w' || !ex.kind) btns.push({ l: '熱身組計算', v: 'warm' });
    if (ex.kind === 'w' && ex.equip === '槓鈴') btns.push({ l: '槓片計算', v: 'plate' });
    btns.push({ l: '移除這個動作', v: 'del', c: 'danger' });
    const v = await ask(ex.name, '', btns, true);
    if (v === 'up' || v === 'down') { const k = v === 'up' ? i - 1 : i + 1; [a.items[i], a.items[k]] = [a.items[k], a.items[i]]; }
    if (v === 'sup') { const g = it.sup || next.sup || 's' + S.uid(); it.sup = g; next.sup = g; }
    if (v === 'unsup') it.sup = '';
    if (v === 'warm') return openWarm(i);
    if (v === 'plate') { const s = it.sets.find(x => x.ty !== 'w') || it.sets[0]; return openPlates(s ? L.num(s.w) || L.num(ph(it, it.sets.indexOf(s), prevFor(it.ex), 'w')) : 0); }
    if (v === 'del') {
      const has = it.sets.some(s => s.done);
      if (has && !(await ask('移除' + ex.name + '？', '這個動作已經打勾的組也會一起拿掉。', [{ l: '取消', v: 0 }, { l: '移除', v: 1, c: 'danger' }]))) return;
      a.items.splice(i, 1);
    }
    if (v) { S.save(); render(); }
  }
  async function itemRest(i, list) {
    const it = (list || S.d.active.items)[i];
    const v = await ask('這個動作的休息時間', '打勾後會自動倒數。超級組只在最後一個動作做完才倒數。', [{ l: '取消', v: null }].concat(REST_OPTS.map(o => ({ l: restText(o), v: o, c: o === it.rest ? 'primary' : '' }))));
    if (v == null) return;
    it.rest = v; S.save(); render();
  }
  // 熱身組計算：照工作組重量算，按「加進去」會放在這個動作最前面
  function openWarm(i) {
    const it = S.d.active.items[i], ex = exOf(it.ex), prev = prevFor(it.ex);
    const j = it.sets.findIndex(s => s.ty !== 'w');
    const w0 = j < 0 ? 0 : L.num(it.sets[j].w) || L.num(ph(it, j, prev, 'w'));
    st.warm = { i, w: w0 ? fmtW(w0) : '', barbell: ex.equip === '槓鈴' || ex.equip === '機械' && /smith|史密斯/i.test(ex.name + ex.en) };
    drawWarm();
  }
  function drawWarm() {
    const w = st.warm, s = S.d.settings, list = L.num(w.w) > 0 ? L.warmupSets(w.w, s.bar, s.plates, w.barbell) : [];
    openSheet('<div class="top"><h2>熱身組計算</h2></div><label class="f"><span>工作組重量（公斤）</span><input type="text" inputmode="decimal" id="warm-w" value="' + esc(w.w) + '"></label>'
      + '<div id="warm-list">' + (list.length ? '<ol>' + list.map(x => '<li class="num">' + fmtW(x.w) + ' 公斤 × ' + x.r + ' 下</li>').join('') + '</ol>' : '<p class="muted">填工作組重量就會算出來。</p>') + '</div>'
      + '<p class="muted small">' + (w.barbell ? '槓鈴動作：空槓 ×10、40% ×8、60% ×5、80% ×3，照最小槓片湊得到的重量取整。' : '50% ×8、75% ×4，取整到 1 公斤。') + '熱身組不算進訓練量。</p>'
      + '<div class="actions"><button class="btn" data-act="close">關閉</button><button class="btn primary" data-act="warm-add"' + (list.length ? '' : ' disabled') + '>加進這個動作</button></div>', 'warm');
  }
  function warmAdd() {
    const w = st.warm, s = S.d.settings, list = L.warmupSets(w.w, s.bar, s.plates, w.barbell), it = S.d.active.items[w.i];
    it.sets = list.map(x => Object.assign(newSet('w'), { w: fmtW(x.w), r: String(x.r) })).concat(it.sets.filter(x => x.ty !== 'w' || x.done));
    S.save(); closeSheet(); render(); toast('已加 ' + list.length + ' 組熱身');
  }
  // 槓片計算機
  function platesHtml(total) {
    const s = S.d.settings, r = L.platesFor(total, s.bar, s.plates);
    if (!(L.num(total) > 0)) return '<p class="muted">填總重量（含槓子）就會算出每邊要放什麼。</p>';
    if (L.num(total) < L.num(s.bar)) return '<p class="muted">比槓子（' + fmtW(s.bar) + ' 公斤）還輕。</p>';
    let h = '<p>槓子 ' + fmtW(s.bar) + ' 公斤，每邊放：</p><div class="plates">' + (r.side.length ? r.side.map(p => '<span class="plate ' + (p >= 25 ? 'p25' : p >= 20 ? 'p20' : p >= 15 ? 'p15' : p >= 10 ? 'p10' : p < 5 ? 'small' : '') + '">' + fmtW(p) + '</span>').join('') : '<span class="muted">不用放槓片</span>') + '</div>';
    if (!r.ok) h += '<p class="note warn">現有的槓片湊不到剛好，每邊還差 ' + fmtW(r.rest) + ' 公斤（總共 ' + fmtW(r.rest * 2) + '）。</p>';
    return h;
  }
  function openPlates(total) {
    openSheet('<div class="top"><h2>槓片計算</h2></div><label class="f"><span>總重量（公斤，含槓子）</span><input type="text" inputmode="decimal" id="plate-w" value="' + esc(total ? fmtW(total) : '') + '"></label><div id="plate-out">' + platesHtml(total) + '</div><p class="muted small">槓子重量和有哪些槓片可以在「設定」改。</p><div class="actions"><button class="btn primary" data-act="close">關閉</button></div>', 'plates');
  }

  /* ---------- 休息計時 ---------- */
  let restTimer = 0, audio = null;
  function ensureAudio() { try { if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (A) audio = new A(); } if (audio && audio.state === 'suspended') audio.resume(); } catch { } }
  function beep() {
    try { if (navigator.vibrate) navigator.vibrate([250, 120, 250]); } catch { }
    try {
      if (!audio) return;
      [0, 0.32].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; g.gain.value = 0.18; o.connect(g); g.connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.18); });
    } catch { }
  }
  function startRest(sec) { st.rest = { end: Date.now() + sec * 1000, total: sec, rang: false }; showRest(); render(); }
  function stopRest() { st.rest = null; clearInterval(restTimer); restTimer = 0; const r = $('#rest'); r.style.display = 'none'; r.classList.remove('end'); const v = $('#view'); if (v) v.classList.remove('has-rest'); }
  function showRest() {
    const r = $('#rest'); r.style.display = 'block'; r.classList.remove('end');
    clearInterval(restTimer); restTimer = setInterval(drawRest, 250); drawRest();
  }
  function drawRest() {
    if (!st.rest) return;
    const left = (st.rest.end - Date.now()) / 1000;
    $('#rest-t').textContent = left > 0 ? L.fmtClock(left) : '時間到';
    $('#rest-bar').style.width = Math.max(0, Math.min(100, left / st.rest.total * 100)).toFixed(1) + '%';
    if (left <= 0 && !st.rest.rang) { st.rest.rang = true; $('#rest').classList.add('end'); beep(); st.rest.hideAt = Date.now() + 6000; }
    if (st.rest.hideAt && Date.now() > st.rest.hideAt) stopRest();
  }
  function moveRest(d) { if (!st.rest) return; st.rest.end = Math.max(Date.now() + 1000, st.rest.end + d * 1000); st.rest.total = Math.max(st.rest.total, (st.rest.end - Date.now()) / 1000); st.rest.rang = false; st.rest.hideAt = 0; $('#rest').classList.remove('end'); drawRest(); }

  /* ---------- 選動作（加進訓練或菜單） ---------- */
  function exMatches(ex, q, m) {
    if (m && !ex.muscles.some(mu => mu.m === m)) return false;
    if (!q) return true;
    q = q.trim().toLowerCase();
    return ex.name.toLowerCase().includes(q) || (ex.en || '').toLowerCase().includes(q) || (ex.equip || '').includes(q) || ex.muscles.some(mu => (MN[mu.m] || '').includes(q));
  }
  const chipsHtml = (cur, act) => '<div class="chips"><button class="chip' + (cur ? '' : ' on') + '" data-act="' + act + '" data-m="">全部</button>' + D.MUSCLES.map(m => '<button class="chip' + (cur === m.k ? ' on' : '') + '" data-act="' + act + '" data-m="' + m.k + '">' + esc(m.n) + '</button>').join('') + '<button class="chip' + (cur === '_c' ? ' on' : '') + '" data-act="' + act + '" data-m="_c">有氧</button></div>';
  function exListHtml(q, m, act) {
    const list = S.allEx().filter(ex => m === '_c' ? ex.kind === 'd' || (!ex.muscles.length && ex.kind === 't') : exMatches(ex, q, m)).filter(ex => m !== '_c' || exMatches(ex, q, ''));
    if (!list.length) return '<p class="muted">找不到符合的動作。' + (act === 'pick' ? '可以到「動作庫」新增自訂動作。' : '') + '</p>';
    return '<ul class="list">' + list.map(ex => {
      const main = ex.muscles.filter(mu => mu.p).map(mu => MN[mu.m]).join('、');
      return '<li class="li" data-act="' + act + '" data-id="' + esc(ex.id) + '"><span class="av">' + esc((ex.equip || '？').slice(0, 2)) + '</span><div class="grow"><div class="t">' + esc(ex.name) + (ex.changed ? ' <span class="tag blue">改過</span>' : '') + (!ex.builtin ? ' <span class="tag main">自訂</span>' : '') + '</div><div class="s">' + esc([main, ex.en].filter(Boolean).join('・')) + '</div></div></li>';
    }).join('') + '</ul>';
  }
  function openPicker(forWhat) {
    st.pkQ = ''; st.pkM = ''; st.pkFor = forWhat || 'w';
    openSheet('<div class="top"><h2>加動作</h2><button class="btn sm" data-act="close">關閉</button></div><input type="search" id="pk-q" autocomplete="off" placeholder="搜尋：臥推、啞鈴、背闊、squat">' + '<div id="pk-chips">' + chipsHtml('', 'pk-m') + '</div><div id="pk-list">' + exListHtml('', '', 'pick') + '</div>', 'picker');
  }

  /* ---------- 完成、放棄訓練 ---------- */
  const hasVal = s => ['w', 'r', 'km'].some(f => s[f] !== '' && s[f] != null) || L.num(s.sec) > 0;
  const saveSet = s => ({ ty: s.ty || 'n', w: L.num(s.w), r: L.num(s.r), sec: L.num(s.sec), km: L.num(s.km), rpe: s.rpe === '' || s.rpe == null ? '' : L.num(s.rpe), done: true });
  const routineSet = s => ({ ty: s.ty || 'n', w: L.num(s.w) ? L.num(s.w) : '', r: L.num(s.r) ? L.num(s.r) : '', sec: L.num(s.sec) ? L.num(s.sec) : '', km: L.num(s.km) ? L.num(s.km) : '' });
  function sameAsRoutine(r, w) {
    if (r.items.length !== w.items.length) return false;
    return r.items.every((ri, k) => {
      const wi = w.items[k];
      if (ri.ex !== wi.ex || ri.sets.length !== wi.sets.length || (ri.sup || '') !== (wi.sup || '') && !!ri.sup !== !!wi.sup) return false;
      return ri.sets.every((s, j) => { const x = wi.sets[j]; return (s.ty || 'n') === x.ty && (s.w === '' || L.num(s.w) === x.w) && (s.r === '' || L.num(s.r) === x.r) && (!L.num(s.sec) || L.num(s.sec) === x.sec) && (!L.num(s.km) || L.num(s.km) === x.km); });
    });
  }
  async function finish() {
    const a = S.d.active;
    if (!L.countSets(a) && !a.items.some(it => it.sets.some(s => s.done))) {
      const v = await ask('還沒有完成的組', '至少要有一組打勾才能存進紀錄。', [{ l: '回去繼續', v: 0, c: 'primary' }, { l: a.editing ? '放棄修改' : '放棄這次訓練', v: 1, c: 'danger' }]);
      if (v) discardNow();
      return;
    }
    const left = a.items.reduce((n, it) => n + it.sets.filter(s => !s.done && hasVal(s)).length, 0);
    if (left) {
      const v = await ask('有 ' + left + ' 組還沒打勾', '沒打勾的組不會存進紀錄，也不算訓練量。', [{ l: '回去看看', v: 0 }, { l: '照樣' + (a.editing ? '儲存' : '完成'), v: 1, c: 'primary' }]);
      if (!v) return;
    }
    const w = { id: a.editing || a.id, start: a.start, end: a.editing ? a.end : Date.now(), title: (a.title || '').trim(), note: (a.note || '').trim(), routine: a.routine || '',
      items: a.items.map(it => ({ uid: it.uid, ex: it.ex, rest: it.rest, note: (it.note || '').trim(), sup: it.sup || '', sets: it.sets.filter(s => s.done).map(saveSet) })).filter(it => it.sets.length) };
    // 超級組剩一個動作的話拿掉
    const cnt = {}; w.items.forEach(it => { if (it.sup) cnt[it.sup] = (cnt[it.sup] || 0) + 1; }); w.items.forEach(it => { if (it.sup && cnt[it.sup] < 2) it.sup = ''; });
    if (a.editing) S.d.workouts = S.d.workouts.map(x => x.id === a.editing ? w : x); else S.d.workouts.push(w);
    S.d.active = null; S.save(); stopRest(); render();
    const r = !a.editing && w.routine && S.d.routines.find(x => x.id === w.routine);
    if (r && !sameAsRoutine(r, w)) {
      const v = await ask('更新菜單「' + r.name + '」？', '這次的動作、組數或重量跟菜單不一樣。更新的話，下次開始這個菜單會照這次的內容。', [{ l: '不用', v: 0 }, { l: '更新菜單', v: 1, c: 'primary' }]);
      if (v) { r.items = w.items.map(it => ({ ex: it.ex, rest: it.rest, note: it.note, sup: it.sup, sets: it.sets.map(routineSet) })); S.save(); }
    }
    const prs = L.countPRs(L.workoutPRs(S.d.workouts, w, getEx));
    toast(a.editing ? '修改已儲存' : prs ? '訓練已存好，破了 ' + prs + ' 項紀錄！' : '訓練已存好', '', null, prs ? 'pr' : '');
    openWorkout(w.id);
  }
  async function discard() {
    const a = S.d.active;
    const v = await ask(a.editing ? '放棄修改？' : '放棄這次訓練？', a.editing ? '原本的紀錄會保留，剛剛改的都不存。' : '這次記的組數都會清掉，不會存進紀錄。', [{ l: '回去繼續', v: 0, c: 'primary' }, { l: a.editing ? '放棄修改' : '放棄訓練', v: 1, c: 'danger' }]);
    if (v) discardNow();
  }
  function discardNow() { S.d.active = null; S.save(); stopRest(); render(); }

  /* ---------- 菜單 ---------- */
  const folderOpts = cur => '<option value="">沒分資料夾</option>' + S.d.folders.map(f => '<option value="' + esc(f.id) + '"' + (f.id === cur ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('');
  function openRoutine(id) {
    const r = S.d.routines.find(x => x.id === id); if (!r) return;
    let h = '<div class="top"><h2>' + esc(r.name) + '</h2><button class="btn sm" data-act="close">關閉</button></div>';
    if (r.note) h += '<p class="muted">' + esc(r.note) + '</p>';
    const sup = supLabels(r.items);
    h += '<ul class="list">' + r.items.map(it => { const ex = exOf(it.ex); return '<li class="li" data-act="ex-info" data-id="' + esc(it.ex) + '"><span class="av">' + it.sets.length + '組</span><div class="grow"><div class="t">' + esc(ex.name) + (sup[it.sup] ? ' <span class="tag blue">超級組 ' + sup[it.sup] + '</span>' : '') + '</div><div class="s">' + esc(it.sets.map(s => (s.ty && s.ty !== 'n' ? L.SET_MARK[s.ty] : '') + (ex.kind === 't' ? (L.num(s.sec) ? L.fmtSec(L.num(s.sec)) : '－') : ex.kind === 'd' ? (L.num(s.km) ? fmtW(s.km) + 'km' : '－') : (s.w !== '' && s.w != null ? fmtW(s.w) + '×' : '') + (s.r !== '' && s.r != null ? fmtW(s.r) : '－'))).join('、')) + '・休息 ' + esc(restText(it.rest)) + '</div></div></li>'; }).join('') + '</ul>';
    h += '<div class="actions"><button class="btn" data-act="edit-routine" data-id="' + esc(r.id) + '">編輯</button><button class="btn primary" data-act="start-routine" data-id="' + esc(r.id) + '">開始這個菜單</button></div>';
    openSheet(h, 'routine');
  }
  function editRoutine(id, from) {
    const r = id ? S.d.routines.find(x => x.id === id) : null;
    const src = r ? S.clone(r) : from || { name: '', folder: '', note: '', items: [] };
    st.redit = { id: r ? r.id : null, name: src.name, folder: src.folder || '', note: src.note || '', items: src.items.map(it => ({ ex: it.ex, rest: it.rest == null ? S.d.settings.rest : it.rest, note: it.note || '', sup: it.sup || '', sets: it.sets.map(s => ({ ty: s.ty || 'n', w: s.w === '' || s.w == null || (!L.num(s.w) && s.w !== 0) ? '' : fmtW(s.w), r: s.r === '' || s.r == null || !L.num(s.r) ? '' : fmtW(s.r), sec: L.num(s.sec) ? String(L.num(s.sec)) : '', km: L.num(s.km) ? fmtW(s.km) : '' })) })) };
    st.rdirty = !!from;
    closeSheet(); go('train');
  }
  function reditHtml() {
    const e = st.redit, sup = supLabels(e.items);
    let h = '<div class="wbar"><div class="m"><div><b>' + e.items.length + '</b><span>動作</span></div><div><b>' + e.items.reduce((n, it) => n + it.sets.filter(s => s.ty !== 'w').length, 0) + '</b><span>組數</span></div></div><button class="btn" data-act="re-cancel">取消</button><button class="btn primary" data-act="re-save">儲存</button></div>';
    h += '<label class="f"><span>菜單名稱</span><input type="text" id="re-name" maxlength="40" value="' + esc(e.name) + '" placeholder="例如：推日、上肢 A"></label>';
    h += '<label class="f"><span>資料夾</span><select id="re-folder">' + folderOpts(e.folder) + '</select></label>';
    h += '<label class="f"><span>說明（可不填）</span><input type="text" id="re-note" maxlength="120" value="' + esc(e.note) + '"></label><div class="err" id="re-err"></div>';
    e.items.forEach((it, i) => {
      const ex = exOf(it.ex), F = fieldsOf(ex.kind);
      h += '<div class="card item' + (sup[it.sup] ? ' sup' : '') + '">' + (sup[it.sup] ? '<div class="supl">超級組 ' + sup[it.sup] + '</div>' : '') + '<div class="head"><div class="name">' + esc(ex.name) + '<small>目標值會變成訓練時的灰字</small></div><button class="btn sm ghost" data-act="re-rest" data-i="' + i + '">休息 ' + esc(restText(it.rest)) + '</button><button class="icon" data-act="re-item-menu" data-i="' + i + '" aria-label="動作選單">⋯</button></div>';
      h += '<table class="sets"><thead><tr><th>組</th>' + F.map(f => '<th>' + f[1] + '</th>').join('') + '<th class="ck"></th></tr></thead><tbody>';
      let no = 0;
      it.sets.forEach((s, j) => {
        if (s.ty !== 'w') no++;
        h += '<tr><td><button class="sno ' + s.ty + '" data-act="re-set-type" data-i="' + i + '" data-j="' + j + '">' + esc(s.ty !== 'n' ? L.SET_MARK[s.ty] : String(no)) + '</button></td>';
        for (const [f, n] of F) h += '<td><input type="text"' + (f === 'sec' ? '' : ' inputmode="decimal"') + ' data-i="' + i + '" data-j="' + j + '" data-rf="' + f + '" value="' + esc(f === 'sec' ? (L.num(s.sec) ? L.fmtSec(L.num(s.sec)) : '') : s[f]) + '" placeholder="' + (f === 'sec' ? '分:秒' : '－') + '" aria-label="' + n + '"></td>';
        h += '<td class="ck"><button class="icon" data-act="re-set-del" data-i="' + i + '" data-j="' + j + '" aria-label="刪除這組">×</button></td></tr>';
      });
      h += '</tbody></table><button class="btn sm block" data-act="re-set-add" data-i="' + i + '">＋ 加一組</button></div>';
    });
    h += '<button class="btn block" data-act="re-add-ex">＋ 加動作</button>';
    return h;
  }
  function reAddItem(id) {
    const e = st.redit; if (!e) return;
    const prev = L.previousSets(S.d.workouts, id).filter(s => s.ty !== 'w');
    const n = prev.length || 3;
    e.items.push({ ex: id, rest: S.d.settings.rest, note: '', sup: '', sets: Array.from({ length: n }, (_, k) => ({ ty: 'n', w: prev[k] && L.num(prev[k].w) ? fmtW(prev[k].w) : '', r: prev[k] && L.num(prev[k].r) ? fmtW(prev[k].r) : '', sec: prev[k] && L.num(prev[k].sec) ? String(L.num(prev[k].sec)) : '', km: prev[k] && L.num(prev[k].km) ? fmtW(prev[k].km) : '' })) });
    st.rdirty = true; render();
  }
  async function reItemMenu(i) {
    const e = st.redit, it = e.items[i], next = e.items[i + 1], ex = exOf(it.ex);
    const btns = [{ l: '關閉', v: '' }];
    if (i > 0) btns.push({ l: '往上移', v: 'up' });
    if (i < e.items.length - 1) btns.push({ l: '往下移', v: 'down' });
    if (next && !(it.sup && next.sup === it.sup)) btns.push({ l: '和下一個動作組成超級組', v: 'sup' });
    if (it.sup) btns.push({ l: '退出超級組', v: 'unsup' });
    btns.push({ l: '移除這個動作', v: 'del', c: 'danger' });
    const v = await ask(ex.name, '', btns, true);
    if (v === 'up' || v === 'down') { const k = v === 'up' ? i - 1 : i + 1; [e.items[i], e.items[k]] = [e.items[k], e.items[i]]; }
    if (v === 'sup') { const g = it.sup || next.sup || 's' + S.uid(); it.sup = g; next.sup = g; }
    if (v === 'unsup') it.sup = '';
    if (v === 'del') e.items.splice(i, 1);
    if (v) { st.rdirty = true; render(); }
  }
  async function reSetType(i, j) {
    const s = st.redit.items[i].sets[j];
    const v = await ask('第 ' + (j + 1) + ' 組', '', [{ l: '取消', v: '' }, { l: '一般組', v: 'n' }, { l: '熱身組', v: 'w' }, { l: '遞減組', v: 'd' }, { l: '力竭組', v: 'f' }], true);
    if (!v) return; s.ty = v; st.rdirty = true; render();
  }
  function reSave() {
    const e = st.redit, name = e.name.trim();
    if (!name) { $('#re-err').textContent = '菜單名稱不能空白'; $('#re-name').focus(); return; }
    if (!e.items.length) { $('#re-err').textContent = '至少要有一個動作'; return; }
    const cnt = {}; e.items.forEach(it => { if (it.sup) cnt[it.sup] = (cnt[it.sup] || 0) + 1; });
    const items = e.items.map(it => ({ ex: it.ex, rest: it.rest, note: it.note, sup: it.sup && cnt[it.sup] > 1 ? it.sup : '', sets: it.sets.map(routineSet) }));
    if (e.id) { const r = S.d.routines.find(x => x.id === e.id); Object.assign(r, { name, folder: e.folder, note: e.note.trim(), items }); }
    else S.d.routines.push({ id: 'r-' + S.uid(), name, folder: e.folder, note: e.note.trim(), items });
    S.save(); st.redit = null; render(); toast('菜單已儲存');
  }
  async function reCancel() {
    if (st.rdirty && !(await ask('還沒儲存', '剛剛改的菜單還沒存，要不要繼續改？', [{ l: '繼續改', v: 0, c: 'primary' }, { l: '不存了', v: 1 }]))) return;
    st.redit = null; render();
  }
  async function routineMenu(id) {
    const r = S.d.routines.find(x => x.id === id); if (!r) return;
    const v = await ask(r.name, '', [{ l: '關閉', v: '' }, { l: '編輯', v: 'edit' }, { l: '複製一份', v: 'copy' }, { l: '移到資料夾', v: 'move' }, { l: '刪除菜單', v: 'del', c: 'danger' }], true);
    if (v === 'edit') return editRoutine(id);
    if (v === 'copy') { const c = S.clone(r); c.id = 'r-' + S.uid(); c.name = r.name + '（複製）'; S.d.routines.splice(S.d.routines.indexOf(r) + 1, 0, c); S.save(); render(); toast('已複製'); }
    if (v === 'move') {
      const f = await ask('移到哪個資料夾？', '', [{ l: '取消', v: null }, { l: '沒分資料夾', v: '' }].concat(S.d.folders.map(x => ({ l: x.name, v: x.id, c: x.id === r.folder ? 'primary' : '' }))), true);
      if (f == null) return; r.folder = f; S.save(); render();
    }
    if (v === 'del' && await ask('刪除菜單「' + r.name + '」？', '已經練過的紀錄不會受影響。', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }])) { S.d.routines = S.d.routines.filter(x => x.id !== id); S.save(); render(); toast('已刪除菜單'); }
  }
  function nameBox(title, val, cb) {
    openSheet('<div class="top"><h2>' + esc(title) + '</h2></div><input type="text" id="name-in" maxlength="30" value="' + esc(val || '') + '"><div class="err" id="name-err"></div><div class="actions"><button class="btn" data-act="close">取消</button><button class="btn primary" data-act="name-ok">儲存</button></div>', 'name');
    st.nameCb = cb; const el = $('#name-in'); if (el) el.focus();
  }
  async function folderMenu(id) {
    const f = S.d.folders.find(x => x.id === id); if (!f) return;
    const v = await ask(f.name, '', [{ l: '關閉', v: '' }, { l: '改名', v: 'ren' }, { l: '刪除資料夾', v: 'del', c: 'danger' }], true);
    if (v === 'ren') nameBox('資料夾名稱', f.name, n => { f.name = n; });
    if (v === 'del' && await ask('刪除資料夾「' + f.name + '」？', '裡面的菜單不會刪掉，會移到「沒分資料夾」。', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }])) {
      S.d.routines.forEach(r => { if (r.folder === id) r.folder = ''; }); S.d.folders = S.d.folders.filter(x => x.id !== id); S.save(); render();
    }
  }

  /* ---------- 紀錄分頁 ---------- */
  const wTitle = w => w.title || L.defaultTitle(w.start);
  function calHtml(ms, days) {
    const first = new Date(ms), lead = (first.getDay() + 6) % 7, n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const today = L.dayStart(Date.now());
    let h = '<div class="cal">' + '一二三四五六日'.split('').map(x => '<span class="h">' + x + '</span>').join('');
    for (let k = 0; k < lead; k++) h += '<span></span>';
    for (let d = 1; d <= n; d++) { const t = new Date(first.getFullYear(), first.getMonth(), d).getTime(); h += '<span class="d' + (days[d] ? ' on' : '') + (t === today ? ' today' : '') + '"' + (days[d] ? ' data-act="cal-day" data-d="' + d + '"' : '') + '>' + d + '</span>'; }
    return h + '</div>';
  }
  function wCardHtml(w, prs) {
    const n = L.countSets(w), load = L.totalLoad(w, getEx, body());
    return '<div class="card wcard" data-act="open-w" data-id="' + esc(w.id) + '" id="w-' + esc(w.id) + '"><div class="spread"><h3>' + esc(wTitle(w)) + '</h3>' + (prs ? '<span class="tag pr">PR ' + prs + '</span>' : '') + '</div>'
      + '<div class="meta">' + esc(L.fmtDate(w.start) + ' ' + L.fmtTime(w.start)) + '・' + esc(L.fmtDur((w.end || w.start) - w.start)) + '・' + n + ' 組' + (load ? '・' + L.fmtNum(load) + ' 公斤' : '') + '</div>'
      + '<div class="exs">' + esc(w.items.map(it => L.workSets(it).length + '× ' + exOf(it.ex).name).join('、')) + '</div></div>';
  }
  function logHtml() {
    const ms = st.month, now = L.monthStart(Date.now());
    const list = L.monthWorkouts(S.d.workouts, ms).sort((a, b) => b.start - a.start);
    let h = '<div class="card"><div class="spread"><button class="btn sm" data-act="mon" data-d="-1" aria-label="上個月">‹</button><b>' + esc(L.fmtMonth(ms)) + '</b><button class="btn sm" data-act="mon" data-d="1" aria-label="下個月"' + (ms >= now ? ' disabled' : '') + '>›</button></div>';
    h += calHtml(ms, L.calendarDays(S.d.workouts, ms)) + '<p class="muted small" style="text-align:center;margin-bottom:0">這個月訓練 ' + list.length + ' 次、' + new Set(list.map(w => L.dayStart(w.start))).size + ' 天</p></div>';
    if (!S.d.workouts.length) return h + '<div class="card flat"><p class="muted">還沒有訓練紀錄。練完按「完成」就會出現在這裡；以前用 Hevy 的話，可以到「設定」匯入 Hevy 匯出的檔案。</p></div>';
    if (!list.length) return h + '<p class="muted" style="text-align:center">這個月沒有訓練。</p>';
    return h + list.map(w => wCardHtml(w, L.countPRs(L.workoutPRs(S.d.workouts, w, getEx)))).join('');
  }
  function volRowsHtml(v, key) {
    const keys = D.MUSCLES.filter(m => v[m.k] && v[m.k][key || 'sets']);
    if (!keys.length) return '<p class="muted">沒有訓練量。</p>';
    const k = key || 'sets', max = Math.max(...keys.map(m => v[m.k][k]));
    return '<div class="grid-v"' + (k === 'load' ? ' style="grid-template-columns:4.2em minmax(0,1fr) 5.6em"' : '') + '>' + keys.sort((a, b) => v[b.k][k] - v[a.k][k]).map(m => '<span>' + esc(m.n) + '</span><div class="vbar' + (k === 'load' ? ' s' : '') + '" style="width:' + (v[m.k][k] / max * 100).toFixed(1) + '%"></div><span class="num">' + (k === 'load' ? L.fmtNum(v[m.k][k]) : fmtW(v[m.k][k])) + '</span>').join('') + '</div>';
  }
  function openWorkout(id) {
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    const prs = L.workoutPRs(S.d.workouts, w, getEx), sup = supLabels(w.items);
    let h = '<div class="top"><h2>' + esc(wTitle(w)) + '</h2><button class="btn sm" data-act="close">關閉</button></div>';
    h += '<div class="stats"><div class="stat"><b>' + esc(L.fmtDur((w.end || w.start) - w.start)) + '</b><span>時間</span></div><div class="stat"><b>' + L.countSets(w) + '</b><span>組數</span></div><div class="stat"><b>' + L.fmtNum(L.totalLoad(w, getEx, body())) + '</b><span>總重量 kg</span></div>' + (L.countPRs(prs) ? '<div class="stat"><b style="color:var(--pr)">' + L.countPRs(prs) + '</b><span>破紀錄</span></div>' : '') + '</div>';
    h += '<p class="muted small">' + esc(L.fmtYmd(w.start) + ' ' + L.fmtTime(w.start) + '～' + L.fmtTime(w.end || w.start)) + '</p>';
    if (w.note) h += '<div class="note">' + esc(w.note) + '</div>';
    w.items.forEach((it, i) => {
      const ex = exOf(it.ex);
      h += '<div class="card flat' + (sup[it.sup] ? ' item sup' : '') + '"><h3 data-act="ex-info" data-id="' + esc(it.ex) + '" style="cursor:pointer">' + esc(ex.name) + (sup[it.sup] ? ' <span class="tag blue">超級組 ' + sup[it.sup] + '</span>' : '') + '</h3>' + (it.note ? '<p class="muted small">' + esc(it.note) + '</p>' : '');
      let no = 0;
      h += '<ul class="list">' + it.sets.map((s, j) => { if (s.ty !== 'w') no++; const p = prs[i + '-' + j]; return '<li class="li" style="cursor:default;padding:.35rem .1rem"><span class="sno ' + (s.ty || 'n') + '">' + esc(s.ty && s.ty !== 'n' ? L.SET_MARK[s.ty] : no) + '</span><span class="grow num">' + esc(setText(ex.kind, s)) + (s.rpe !== '' && s.rpe != null ? ' <span class="muted small">RPE ' + esc(fmtW(s.rpe)) + '</span>' : '') + '</span>' + (p ? p.map(k => '<span class="tag pr">' + esc(L.REC_NAMES[k]) + '</span>').join(' ') : '') + '</li>'; }).join('') + '</ul></div>';
    });
    h += '<div class="card flat"><h3>這次的各肌群係數組數</h3>' + volRowsHtml(L.volume([w], getEx, body())) + '</div>';
    h += '<div class="actions" style="flex-wrap:wrap"><button class="btn danger" data-act="w-del" data-id="' + esc(w.id) + '">刪除</button><button class="btn" data-act="w-edit" data-id="' + esc(w.id) + '">修改</button><button class="btn" data-act="w-save-routine" data-id="' + esc(w.id) + '">存成菜單</button><button class="btn primary" data-act="w-again" data-id="' + esc(w.id) + '">再做一次</button></div>';
    openSheet(h, 'w');
  }
  async function delWorkout(id) {
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    if (!(await ask('刪除 ' + L.fmtDate(w.start) + ' 的訓練？', '刪掉之後救不回來，除非你之前有匯出備份。', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }]))) return;
    S.d.workouts = S.d.workouts.filter(x => x.id !== id); S.save(); closeSheet(); render(); toast('已刪除');
  }
  async function editWorkout(id) {
    if (S.d.active) return okBox('先處理進行中的訓練', '現在有一個進行中（或修改中）的訓練，完成或放棄之後才能修改別的紀錄。');
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    const a = S.clone(w); a.editing = w.id; a.id = S.uid();
    a.items.forEach(it => { it.uid = it.uid || S.uid(); it.note = it.note || ''; it.sup = it.sup || ''; it.sets.forEach(s => { s.ty = s.ty || 'n'; s.w = fmtW(s.w); s.r = fmtW(s.r); s.sec = L.num(s.sec) ? String(L.num(s.sec)) : ''; s.km = L.num(s.km) ? fmtW(s.km) : ''; s.rpe = s.rpe === '' || s.rpe == null ? '' : fmtW(s.rpe); s.done = true; }); });
    S.d.active = a; S.save(); closeSheet(); go('train');
  }
  async function againWorkout(id) {
    if (S.d.active) return okBox('先處理進行中的訓練', '現在有一個進行中（或修改中）的訓練，完成或放棄之後才能開始新的。');
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    closeSheet(); startFrom(w.items, w.title, w.routine && S.d.routines.some(r => r.id === w.routine) ? w.routine : '');
  }
  function saveAsRoutine(id) {
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    if (S.d.active) return okBox('先處理進行中的訓練', '完成或放棄進行中的訓練之後，才能編輯菜單。');
    editRoutine(null, { name: wTitle(w), folder: '', note: '', items: w.items.map(it => ({ ex: it.ex, rest: it.rest, note: it.note, sup: it.sup, sets: it.sets.map(routineSet) })) });
  }

  /* ---------- 動作庫分頁、單一動作頁 ---------- */
  function libHtml() {
    return '<div class="card"><input type="search" id="lib-q" autocomplete="off" value="' + esc(st.libQ) + '" placeholder="搜尋：深蹲、繩索、臀、row" aria-label="搜尋動作"><div id="lib-chips">' + chipsHtml(st.libM, 'lib-m') + '</div>'
      + '<button class="btn block" data-act="new-ex">＋ 新增自訂動作</button><p class="muted small">點動作看它的紀錄、進步曲線，也可以改它練到的肌群和係數。主要肌群預設 1、次要 0.5，訓練量照這個算。</p></div>'
      + '<div class="card" id="lib-list">' + exListHtml(st.libQ, st.libM, 'ex-info') + '</div>';
  }
  const METRICS = { w: ['orm', 'heavy', 'vol'], bw: ['reps', 'vol'], as: ['reps'], t: ['dur'], d: ['dist', 'dur'] };
  const METRIC_NAMES = { orm: '推估 1RM', heavy: '最大重量', vol: '總重量', reps: '最多次數', dur: '最長時間', dist: '最遠距離' };
  const metricFmt = k => k === 'dur' ? v => L.fmtSec(v) : k === 'dist' ? v => fmtW(v) : k === 'reps' ? v => fmtW(v) : v => L.fmtNum(v);
  function openExInfo(id, metric) {
    const ex = getEx(id); if (!ex) return;
    const kind = ex.kind || 'w', ms = METRICS[kind] || METRICS.w, m = ms.includes(metric) ? metric : ms[0];
    const rec = L.records(S.d.workouts, id, kind), series = L.exerciseSeries(S.d.workouts, id, kind, body()), hist = L.exerciseHistory(S.d.workouts, id);
    let h = '<div class="top"><h2>' + esc(ex.name) + '</h2><button class="btn sm" data-act="close">關閉</button></div>';
    h += '<p class="muted small">' + esc([ex.en, ex.equip, D.KINDS[kind]].filter(Boolean).join('・')) + '</p>';
    h += '<p class="small">' + (ex.muscles.length ? ex.muscles.map(mu => '<span class="tag ' + (mu.p ? 'main' : '') + '">' + esc(MN[mu.m]) + ' ' + fmtW(mu.c) + '</span>').join(' ') : '<span class="muted">沒有設定肌群（不算進各肌群訓練量）</span>') + '</p>';
    const keys = L.recKeys(kind).filter(k => rec[k]);
    h += '<div class="card flat"><h3>個人紀錄</h3>' + (keys.length ? '<div class="stats">' + keys.map(k => '<div class="stat"><b>' + esc(recText(kind, k, rec[k].v)) + '</b><span>' + esc(L.REC_NAMES[k]) + '・' + esc(L.fmtYmd(rec[k].at).slice(5)) + '</span></div>').join('') + '</div>' : '<p class="muted">還沒有紀錄。</p>') + '</div>';
    if (series.length) {
      h += '<div class="card flat"><h3>進步曲線</h3>' + (ms.length > 1 ? '<div class="seg">' + ms.map(k => '<button class="' + (k === m ? 'on' : '') + '" data-act="ex-metric" data-id="' + esc(id) + '" data-v="' + k + '">' + METRIC_NAMES[k] + '</button>').join('') + '</div>' : '');
      h += lineChart(series.filter(p => p[m] > 0).map(p => ({ at: p.at, v: p[m] })), metricFmt(m)) + '</div>';
    }
    h += '<div class="card flat"><h3>歷史紀錄</h3>' + (hist.length ? '<ul class="list">' + hist.slice(0, 15).map(x => '<li class="li" data-act="open-w" data-id="' + esc(x.w.id) + '"><div class="grow"><div class="t">' + esc(L.fmtDate(x.w.start)) + '</div><div class="s num">' + esc(x.sets.map(s => (s.ty && s.ty !== 'n' ? L.SET_MARK[s.ty] : '') + shortSet(kind, s)).join('、')) + '</div></div></li>').join('') + '</ul>' + (hist.length > 15 ? '<p class="muted small">只列最近 15 次，共 ' + hist.length + ' 次。</p>' : '') : '<p class="muted">還沒練過。</p>') + '</div>';
    h += '<div class="actions"><button class="btn block" data-act="edit-ex" data-id="' + esc(id) + '">編輯名稱、肌群與係數</button></div>';
    openSheet(h, 'exinfo');
  }
  function openExEdit(id) {
    const ex = id ? getEx(id) : { name: '', en: '', equip: '其他', kind: 'w', muscles: [{ m: 'chest', p: true, c: 1 }], builtin: false };
    st.edit = { id: id || null, name: ex.name, en: ex.en || '', equip: ex.equip || '其他', kind: ex.kind || 'w', builtin: !!ex.builtin, changed: !!ex.changed, muscles: S.clone(ex.muscles).map(mu => ({ m: mu.m, p: !!mu.p, c: fmtW(mu.c) })) };
    st.dirty = false;
    drawExEdit();
  }
  function drawExEdit() {
    const e = st.edit;
    let h = '<div class="top"><h2>' + (e.id ? '編輯動作' : '新增自訂動作') + '</h2></div>';
    h += '<label class="f"><span>名稱</span><input type="text" id="ex-name" value="' + esc(e.name) + '" maxlength="40"></label>';
    if (!e.builtin) {
      h += '<label class="f"><span>英文名（可不填，匯入 Hevy 時用來對動作）</span><input type="text" id="ex-en" value="' + esc(e.en) + '" maxlength="60"></label>';
      h += '<div class="row nw"><label class="f grow"><span>器材</span><select id="ex-equip">' + EQUIPS.map(q => '<option' + (q === e.equip ? ' selected' : '') + '>' + q + '</option>').join('') + '</select></label>';
      h += '<label class="f grow"><span>記錄方式</span><select id="ex-kind">' + Object.entries(D.KINDS).map(([k, n]) => '<option value="' + k + '"' + (k === e.kind ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label></div>';
      h += '<p class="muted small">徒手：重量那欄是加重，總重量用體重加加重算（要在「統計 → 身體」記體重）。輔助：填機器幫你減掉的重量。計時和距離不算總重量。</p>';
    }
    h += '<h2 style="margin-top:14px">練到的肌群與係數</h2><p class="muted small">每完成一組，各肌群的訓練量加上這裡的係數。主要預設 1、次要預設 0.5，也可以自己填 0～5。</p><div id="mrows">';
    e.muscles.forEach((mu, k) => {
      h += '<div class="mrow" data-k="' + k + '"><select data-mf="m" data-k="' + k + '" aria-label="肌群">' + D.MUSCLES.map(m => '<option value="' + m.k + '"' + (m.k === mu.m ? ' selected' : '') + '>' + esc(m.n) + '</option>').join('') + '</select>'
        + '<div class="seg"><button class="' + (mu.p ? 'on' : '') + '" data-act="m-role" data-k="' + k + '" data-v="1">主要</button><button class="' + (mu.p ? '' : 'on') + '" data-act="m-role" data-k="' + k + '" data-v="0">次要</button></div>'
        + '<input type="text" inputmode="decimal" data-mf="c" data-k="' + k + '" value="' + esc(mu.c) + '" aria-label="係數"><button class="icon" data-act="m-del" data-k="' + k + '" aria-label="拿掉這個肌群">×</button></div>';
    });
    h += '</div><button class="btn sm" data-act="m-add">＋ 加肌群</button><div class="err note warn hidden" id="ex-err"></div><div class="actions" style="flex-wrap:wrap">';
    if (e.builtin && e.changed) h += '<button class="btn" data-act="ex-reset">恢復預設</button>';
    if (e.id && !e.builtin) h += '<button class="btn danger" data-act="ex-del">刪除</button>';
    h += '<button class="btn" data-act="ex-cancel">取消</button><button class="btn primary" data-act="ex-save">儲存</button></div>';
    const keepScroll = sheetEl() ? sheetEl().scrollTop : 0;
    openSheet(h, 'ex'); sheetEl().scrollTop = keepScroll;
  }
  async function exCancel() {
    if (st.dirty && !(await ask('還沒儲存', '剛剛改的還沒存，要不要繼續改？', [{ l: '繼續改', v: 0, c: 'primary' }, { l: '不存了', v: 1 }]))) return;
    closeSheet();
  }
  function exSave() {
    const e = st.edit;
    const name = e.name.trim();
    const err = m => { const el = $('#ex-err'); el.textContent = m; el.classList.remove('hidden'); };
    if (!name) return err('名稱不能空白');
    const msg = L.checkMuscles(e.muscles, VALID, e.kind); if (msg) return err(msg);
    const muscles = e.muscles.map(mu => ({ m: mu.m, p: mu.p, c: L.round(L.num(mu.c), 2) }));
    if (e.id) {
      const patch = { name, muscles };
      if (!e.builtin) Object.assign(patch, { equip: e.equip, kind: e.kind, en: e.en.trim() });
      S.saveEx(e.id, patch);
    } else S.addCustom({ name, en: e.en.trim(), equip: e.equip, kind: e.kind, muscles });
    closeSheet(); render(); toast('動作已儲存');
  }

  /* ---------- 圖表（自己畫 SVG） ---------- */
  function barChart(data, fmt) {
    const W = 320, H = 150, top = 18, bot = 20, n = data.length || 1, bw = W / n;
    const max = Math.max(1e-9, ...data.map(d => d.v));
    let h = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img"><line class="ax" x1="0" y1="' + (H - bot) + '" x2="' + W + '" y2="' + (H - bot) + '"/>';
    data.forEach((d, k) => {
      const bh = d.v / max * (H - top - bot), x = k * bw + bw * 0.18, y = H - bot - bh;
      h += '<rect class="b' + (d.now ? ' now' : '') + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) + '" height="' + Math.max(d.v ? 1.5 : 0, bh).toFixed(1) + '" rx="3"><title>' + esc(d.label + '：' + fmt(d.v)) + '</title></rect>';
      if (d.show || d.now) h += '<text class="v" x="' + (k * bw + bw / 2).toFixed(1) + '" y="' + Math.max(11, y - 4).toFixed(1) + '" text-anchor="middle">' + esc(fmt(d.v)) + '</text>';
      if (k % Math.ceil(n / 6) === 0 || k === n - 1) h += '<text x="' + (k * bw + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(d.label) + '</text>';
    });
    return h + '</svg>';
  }
  function lineChart(pts, fmt) {
    if (!pts.length) return '<p class="muted">還沒有資料。</p>';
    const W = 320, H = 160, L0 = 8, R0 = 8, top = 20, bot = 22;
    const t0 = pts[0].at, t1 = pts[pts.length - 1].at, vs = pts.map(p => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs); if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); }
    const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
    const X = t => t1 === t0 ? W / 2 : L0 + (t - t0) / (t1 - t0) * (W - L0 - R0), Y = v => top + (1 - (v - lo) / (hi - lo)) * (H - top - bot);
    const d = pts.map((p, k) => (k ? 'L' : 'M') + X(p.at).toFixed(1) + ' ' + Y(p.v).toFixed(1)).join(' ');
    const best = pts.reduce((b, p) => p.v > b.v ? p : b, pts[0]), last = pts[pts.length - 1];
    let h = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img"><line class="ax" x1="0" y1="' + (H - bot) + '" x2="' + W + '" y2="' + (H - bot) + '"/><path class="ln" d="' + d + '"/>';
    pts.forEach(p => { h += '<circle class="dt" cx="' + X(p.at).toFixed(1) + '" cy="' + Y(p.v).toFixed(1) + '" r="' + (pts.length > 40 ? 1.8 : 3) + '"><title>' + esc(L.fmtYmd(p.at) + '：' + fmt(p.v)) + '</title></circle>'; });
    h += '<text class="v" x="' + Math.min(W - 30, Math.max(30, X(best.at))).toFixed(1) + '" y="' + Math.max(12, Y(best.v) - 8).toFixed(1) + '" text-anchor="middle">最高 ' + esc(fmt(best.v)) + '</text>';
    h += '<text x="' + L0 + '" y="' + (H - 6) + '">' + esc(L.fmtYmd(t0).slice(2)) + '</text><text x="' + (W - R0) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(L.fmtYmd(t1).slice(2)) + '（' + esc(fmt(last.v)) + '）</text>';
    return h + '</svg>';
  }

  /* ---------- 人體肌群圖（正面、背面，顏色越深練越多） ---------- */
  const E = (cx, cy, rx, ry) => ['e', cx, cy, rx, ry], P = d => ['p', d], RR = (x, y, w, h, r) => ['r', x, y, w, h, r];
  const mirror = s => s[0] === 'e' ? ['e', 120 - s[1], s[2], s[3], s[4]] : s[0] === 'r' ? ['r', 120 - s[1] - s[3], s[2], s[3], s[4], s[5]] : ['p', s[1].replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (m, x, y) => (120 - +x) + ' ' + y)];
  const both = list => list.concat(list.map(mirror));
  const SIL = [['c', 60, 18, 12], RR(54, 28, 12, 10, 3), RR(37, 36, 46, 80, 14), RR(23, 42, 14, 50, 7), RR(19, 90, 13, 46, 6), RR(83, 42, 14, 50, 7), RR(88, 90, 13, 46, 6), RR(39, 108, 42, 26, 10), RR(39, 126, 20, 66, 9), RR(61, 126, 20, 66, 9), RR(41, 190, 16, 46, 7), RR(63, 190, 16, 46, 7)];
  const FRONT = {
    traps: both([P('M50 36 L59 33 L59 41 L45 41 Z')]), fdelt: both([E(38, 46, 7, 7)]), sdelt: both([E(29, 47, 4.5, 7)]), chest: both([E(50, 57, 10, 8.5)]),
    biceps: both([E(30, 70, 5.5, 13)]), forearm: both([E(26, 110, 5, 16)]), abs: [RR(51, 68, 18, 40, 6)], quads: both([E(49, 158, 8.5, 27)]), calves: both([E(49, 212, 5, 15)])
  };
  const BACK = {
    traps: [P('M60 30 L75 42 L67 62 L60 68 L53 62 L45 42 Z')], rdelt: both([E(38, 46, 7, 7)]), sdelt: both([E(29, 47, 4.5, 7)]), lats: both([P('M43 56 L57 66 L57 96 L46 88 Z')]),
    lowback: [RR(52, 94, 16, 18, 5)], triceps: both([E(30, 70, 5.5, 13)]), forearm: both([E(26, 110, 5, 16)]), glutes: both([E(50, 124, 10, 10)]), hams: both([E(49, 160, 8.5, 25)]), calves: both([E(49, 208, 6.5, 17)])
  };
  function shape(s, attrs) {
    if (s[0] === 'e') return '<ellipse cx="' + s[1] + '" cy="' + s[2] + '" rx="' + s[3] + '" ry="' + s[4] + '"' + attrs + '/>';
    if (s[0] === 'r') return '<rect x="' + s[1] + '" y="' + s[2] + '" width="' + s[3] + '" height="' + s[4] + '" rx="' + s[5] + '"' + attrs + '/>';
    if (s[0] === 'c') return '<circle cx="' + s[1] + '" cy="' + s[2] + '" r="' + s[3] + '"' + attrs + '/>';
    return '<path d="' + s[1] + '"' + attrs + '/>';
  }
  function bodyMapHtml(v) {
    const max = Math.max(1e-9, ...D.MUSCLES.map(m => (v[m.k] || {}).sets || 0));
    const fig = (map, cap) => {
      let h = '<figure style="margin:0"><svg viewBox="0 0 120 240" role="img" aria-label="' + cap + '">' + SIL.map(s => shape(s, ' class="sil"')).join('');
      for (const k in map) {
        const x = (v[k] || {}).sets || 0, op = x ? (0.22 + 0.78 * x / max).toFixed(2) : 1;
        const a = ' class="mu" data-m="' + k + '" style="fill:' + (x ? 'var(--main)' : 'var(--heat0)') + ';fill-opacity:' + op + '"';
        h += '<g>' + map[k].map(s => shape(s, a)).join('') + '<title>' + esc(MN[k] + '：' + fmtW(x) + ' 組') + '</title></g>';
      }
      return h + '</svg><figcaption>' + cap + '</figcaption></figure>';
    };
    return '<div class="body">' + fig(FRONT, '正面') + fig(BACK, '背面') + '</div><div class="legend"><i style="background:var(--heat0)"></i>沒練<i style="background:var(--main);opacity:.3"></i>少<i style="background:var(--main)"></i>多（最多 ' + fmtW(max > 1e-6 ? max : 0) + ' 組）</div>';
  }

  /* ---------- 統計分頁 ---------- */
  const SSEG = [['vol', '訓練量'], ['trend', '趨勢'], ['month', '月報'], ['body', '身體']];
  function statsHtml() {
    let h = '<div class="seg">' + SSEG.map(([k, n]) => '<button class="' + (st.sseg === k ? 'on' : '') + '" data-act="sseg" data-v="' + k + '">' + n + '</button>').join('') + '</div>';
    return h + (st.sseg === 'trend' ? trendHtml() : st.sseg === 'month' ? monthHtml() : st.sseg === 'body' ? bodyHtml() : volHtml());
  }
  function volHtml() {
    const now = L.weekStart(Date.now()), ws = st.week, we = L.addWeeks(ws, 1) - 1;
    const list = L.weekWorkouts(S.d.workouts, ws), v = L.volume(list, getEx, body()), sm = L.summary(list, getEx, body());
    let h = '<div class="card"><div class="spread"><button class="btn sm" data-act="wk" data-d="-1" aria-label="上一週">‹</button><b>' + esc(L.fmtDate(ws)) + '～' + esc(L.fmtDate(we)) + '</b><button class="btn sm" data-act="wk" data-d="1" aria-label="下一週"' + (ws >= now ? ' disabled' : '') + '>›</button></div>'
      + (ws < now ? '<div style="text-align:center"><button class="btn sm ghost" data-act="wk0">回到這週</button></div>' : '')
      + '<div class="stats s4"><div class="stat"><b>' + sm.count + '</b><span>次</span></div><div class="stat"><b>' + sm.sets + '</b><span>組</span></div><div class="stat"><b>' + L.fmtNum(sm.load) + '</b><span>公斤</span></div><div class="stat"><b>' + esc(L.fmtDur(sm.dur)) + '</b><span>時間</span></div></div></div>';
    h += '<div class="card"><h2>各肌群係數組數</h2>' + bodyMapHtml(v) + '<p class="muted small">每完成一組，動作裡的各肌群加上它的係數（主要 1、次要 0.5，可在動作庫改）。熱身組不算。</p>' + volRowsHtml(v) + '</div>';
    h += '<div class="card"><h2>係數 × 重量 × 次數</h2><p class="muted small">單位公斤。徒手動作用最近記的體重加加重；沒記體重就只算加重。計時和距離動作不算。</p>' + volRowsHtml(v, 'load') + '</div>';
    return h;
  }
  function trendHtml() {
    const ws = L.weeklySeries(S.d.workouts, getEx, body(), 12, Date.now());
    const lab = x => { const d = new Date(x.ws); return (d.getMonth() + 1) + '/' + d.getDate(); };
    const mk = (key, fmt) => barChart(ws.map((x, k) => ({ label: lab(x), v: key === 'dur' ? x.dur / 6e4 : x[key], now: k === ws.length - 1 })), fmt);
    const avg = k => ws.slice(0, -1).reduce((n, x) => n + x[k], 0) / Math.max(1, ws.length - 1);
    let h = '<p class="muted small">最近 12 週，每根是一週（週一開始），綠色是這週。</p>';
    h += '<div class="card"><div class="spread"><h2 style="margin:0">訓練次數</h2><span class="muted small">之前平均 ' + fmtW(L.round(avg('count'), 1)) + ' 次</span></div>' + mk('count', v => fmtW(v)) + '</div>';
    h += '<div class="card"><div class="spread"><h2 style="margin:0">組數</h2><span class="muted small">平均 ' + fmtW(L.round(avg('sets'), 1)) + ' 組</span></div>' + mk('sets', v => fmtW(v)) + '</div>';
    h += '<div class="card"><div class="spread"><h2 style="margin:0">總重量（公斤）</h2><span class="muted small">平均 ' + L.fmtNum(avg('load')) + '</span></div>' + mk('load', v => v >= 1000 ? L.round(v / 1000, 1) + 'k' : fmtW(L.round(v, 0))) + '</div>';
    h += '<div class="card"><h2>訓練時間（分鐘）</h2>' + mk('dur', v => fmtW(L.round(v, 0))) + '</div>';
    return h;
  }
  const diff = (a, b, fmt) => { if (!b) return ''; const d = a - b; return d ? '<i class="' + (d > 0 ? 'up' : 'down') + '">' + (d > 0 ? '▲' : '▼') + ' ' + esc(fmt(Math.abs(d))) + '</i>' : '<i class="muted">持平</i>'; };
  function monthHtml() {
    const ms = st.smonth, now = L.monthStart(Date.now()), r = L.monthReport(S.d.workouts, getEx, body(), ms);
    let h = '<div class="card"><div class="spread"><button class="btn sm" data-act="smon" data-d="-1" aria-label="上個月">‹</button><b>' + esc(L.fmtMonth(ms)) + '</b><button class="btn sm" data-act="smon" data-d="1" aria-label="下個月"' + (ms >= now ? ' disabled' : '') + '>›</button></div>';
    h += '<div class="stats"><div class="stat"><b>' + r.count + '</b><span>次訓練</span>' + diff(r.count, r.prev.count, fmtW) + '</div><div class="stat"><b>' + r.days + '</b><span>天</span>' + diff(r.days, r.prev.days, fmtW) + '</div><div class="stat"><b>' + r.sets + '</b><span>組</span>' + diff(r.sets, r.prev.sets, fmtW) + '</div>'
      + '<div class="stat"><b>' + L.fmtNum(r.load) + '</b><span>總重量 kg</span>' + diff(r.load, r.prev.load, L.fmtNum) + '</div><div class="stat"><b>' + esc(L.fmtDur(r.dur)) + '</b><span>時間</span></div><div class="stat"><b style="color:var(--pr)">' + r.prs + '</b><span>破紀錄</span></div></div><p class="muted small" style="margin:0">箭頭是跟上個月比。</p></div>';
    if (!r.count) return h + '<p class="muted" style="text-align:center">這個月沒有訓練。</p>';
    h += '<div class="card"><h2>最常練的動作</h2><ol>' + r.top.map(x => '<li>' + esc(exOf(x.ex).name) + ' <span class="muted small">' + x.sets + ' 組</span></li>').join('') + '</ol></div>';
    h += '<div class="card"><h2>各肌群係數組數</h2>' + volRowsHtml(r.muscles) + '</div>';
    return h;
  }
  const BODY_F = [['wt', '體重', '公斤'], ['fat', '體脂', '%'], ['waist', '腰圍', '公分'], ['chest', '胸圍', '公分'], ['arm', '上臂', '公分'], ['thigh', '大腿', '公分'], ['hip', '臀圍', '公分']];
  function bodyHtml() {
    const list = body().slice().sort((a, b) => a.at - b.at), k = st.bodyKey, f = BODY_F.find(x => x[0] === k) || BODY_F[0];
    let h = '<button class="btn primary block" data-act="body-add">＋ 記一筆身體數據</button>';
    const last = {}; list.forEach(b => BODY_F.forEach(([x]) => { if (L.num(b[x])) last[x] = b; }));
    h += '<div class="card"><h2>最新</h2>' + (Object.keys(last).length ? '<div class="stats">' + BODY_F.filter(([x]) => last[x]).map(([x, n, u]) => '<div class="stat"><b>' + fmtW(last[x][x]) + '</b><span>' + n + ' ' + u + '・' + esc(L.fmtYmd(last[x].at).slice(5)) + '</span></div>').join('') + '</div>' : '<p class="muted">還沒有記錄。體重會用來算徒手動作（引體向上、伏地挺身）的總重量。</p>') + '</div>';
    h += '<div class="card"><div class="chips">' + BODY_F.map(([x, n]) => '<button class="chip' + (x === k ? ' on' : '') + '" data-act="body-key" data-v="' + x + '">' + n + '</button>').join('') + '</div>'
      + lineChart(list.filter(b => L.num(b[k]) > 0).map(b => ({ at: b.at, v: L.num(b[k]) })), v => fmtW(L.round(v, 1)) + (f[2] === '%' ? '%' : '')) + '</div>';
    if (list.length) h += '<div class="card"><h2>全部紀錄</h2><ul class="list">' + list.slice().reverse().map(b => '<li class="li" style="cursor:default"><div class="grow"><div class="t">' + esc(L.fmtYmd(b.at)) + '</div><div class="s">' + esc(BODY_F.filter(([x]) => L.num(b[x])).map(([x, n, u]) => n + ' ' + fmtW(b[x]) + (u === '%' ? '%' : '')).join('・')) + '</div></div><button class="icon" data-act="body-del" data-id="' + esc(b.id) + '" aria-label="刪除這筆">×</button></li>').join('') + '</ul></div>';
    return h;
  }
  function openBodyAdd() {
    const today = L.fmtYmd(Date.now());
    openSheet('<div class="top"><h2>記一筆身體數據</h2></div><label class="f"><span>日期</span><input type="date" id="b-at" value="' + today + '" max="' + today + '"></label>'
      + '<div class="row nw">' + BODY_F.slice(0, 2).map(([x, n, u]) => '<label class="f grow"><span>' + n + '（' + u + '）</span><input type="text" inputmode="decimal" id="b-' + x + '"></label>').join('') + '</div>'
      + '<p class="muted small">圍度（公分，可只填幾項）</p><div class="row nw">' + BODY_F.slice(2, 4).map(([x, n]) => '<label class="f grow"><span>' + n + '</span><input type="text" inputmode="decimal" id="b-' + x + '"></label>').join('') + '</div>'
      + '<div class="row nw">' + BODY_F.slice(4).map(([x, n]) => '<label class="f grow"><span>' + n + '</span><input type="text" inputmode="decimal" id="b-' + x + '"></label>').join('') + '</div>'
      + '<div class="err note warn hidden" id="b-err"></div><div class="actions"><button class="btn" data-act="close">取消</button><button class="btn primary" data-act="body-save">儲存</button></div>', 'body');
  }
  function bodySave() {
    const at = $('#b-at').value, o = { id: 'b-' + S.uid() };
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(at || '');
    const err = t => { const e = $('#b-err'); e.textContent = t; e.classList.remove('hidden'); };
    if (!m) return err('日期不對');
    const d = new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
    o.at = L.dayStart(d) === L.dayStart(Date.now()) ? Date.now() : d;
    let any = false;
    for (const [x, n] of BODY_F) {
      const t = $('#b-' + x).value.trim(); if (!t) continue;
      const v = L.num(t); if (!(v > 0) || v > (x === 'fat' ? 80 : 400)) return err(n + '的數字不太對');
      o[x] = L.round(v, 2); any = true;
    }
    if (!any) return err('至少填一項');
    S.d.body.push(o); S.save(); closeSheet(); render(); toast('已記下');
  }

  /* ---------- 設定分頁 ---------- */
  let installEv = null;
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function installHtml() {
    if (standalone()) return '';
    let h = '<div class="card"><h2>加到主畫面</h2>';
    if (installEv) h += '<button class="btn primary block" data-act="install">安裝健身記錄</button>';
    else if (isIOS()) h += '<p>用 Safari 打開，按下面的分享鈕，選「加入主畫面」。</p>';
    else h += '<p>在瀏覽器選單裡選「安裝應用程式」或「加到主畫面」。</p>';
    return h + '<p class="muted small">資料只存在這支手機。iPhone 沒加到主畫面的話，Safari 太久沒打開這個網站可能會清掉資料，所以建議加到主畫面，並定期匯出備份。</p></div>';
  }
  const CHECK = 'fl-check';
  const lastCheck = () => { try { return JSON.parse(localStorage.getItem(CHECK) || 'null'); } catch { return null; } };
  const when = t => L.fmtYmd(t) + ' ' + L.fmtTime(t);
  const ago = t => { const d = Math.floor((Date.now() - t) / L.DAY); return d <= 0 ? '今天' : d + ' 天前'; };
  const checkText = c => !c ? '還沒檢查過' : when(c.at) + '・' + (c.fail ? '連不上網站，沒查到' : c.v !== VERSION ? '有新版 v' + c.v + (c.b ? '（' + c.b + ' 上架）' : '') : '已經是最新');
  const siteUrl = () => new URL('./', location.href).href;
  function settingsHtml() {
    const s = S.d.settings;
    let h = installHtml();
    h += '<div class="card"><h2>外觀</h2><div class="seg">' + [['auto', '跟著手機'], ['light', '淺色'], ['dark', '深色']].map(([k, n]) => '<button class="' + (s.theme === k ? 'on' : '') + '" data-act="theme" data-v="' + k + '">' + n + '</button>').join('') + '</div></div>';
    h += '<div class="card"><h2>訓練</h2><label class="f"><span>新加的動作預設休息</span><select id="set-rest">' + REST_OPTS.map(o => '<option value="' + o + '"' + (o === s.rest ? ' selected' : '') + '>' + restText(o) + '</option>').join('') + '</select></label>'
      + '<p class="muted small">訓練中每個動作也可以另外改。時間到會嗶一聲，Android 手機還會震動（iPhone 不支援網頁震動）。</p>'
      + '<label class="f"><span>RPE 欄（自覺費力程度 1～10）</span></label><div class="seg"><button class="' + (s.rpe ? '' : 'on') + '" data-act="rpe" data-v="0">不顯示</button><button class="' + (s.rpe ? 'on' : '') + '" data-act="rpe" data-v="1">顯示</button></div></div>';
    h += '<div class="card"><h2>槓鈴與槓片</h2><div class="row nw"><label class="f grow"><span>槓子（公斤）</span><input type="text" inputmode="decimal" id="set-bar" value="' + esc(fmtW(s.bar)) + '"></label><label class="f" style="flex:2"><span>有的槓片（公斤，用逗號分開）</span><input type="text" inputmode="decimal" id="set-plates" value="' + esc(s.plates.map(fmtW).join(', ')) + '"></label></div>'
      + '<button class="btn block" data-act="open-plates">槓片計算機</button><p class="muted small">熱身組計算也照這裡的槓子和最小槓片取整。</p></div>';
    h += '<div class="card"><h2>資料備份</h2><p>目前有 ' + S.d.workouts.length + ' 次訓練、' + S.d.routines.length + ' 個菜單、' + S.d.custom.length + ' 個自訂動作、' + S.d.body.length + ' 筆身體數據。</p><div class="row"><button class="btn grow" data-act="export">匯出備份</button><button class="btn grow" data-act="import">匯入備份</button></div><input type="file" id="import-file" accept=".json,application/json" class="hidden">'
      + (s.lastExport ? '<p class="small">上次匯出：' + esc(when(s.lastExport)) + '（<b' + (Date.now() - s.lastExport > 14 * L.DAY ? ' class="down"' : '') + '>' + ago(s.lastExport) + '</b>）</p>' : '<p class="small down">還沒匯出過。</p>')
      + '<p class="muted small">資料只存在這支手機，換手機或清除瀏覽器資料前要先匯出，再到新手機匯入。</p></div>';
    h += '<div class="card"><h2>匯入 Hevy 的紀錄</h2><p class="muted small">在 Hevy 打開「個人 → 設定 → Export &amp; Import Data → Export Workouts」，把匯出的 CSV 檔存到手機，再按下面選它。已經有的訓練（同一個開始時間）會略過，不會重複。</p><button class="btn block" data-act="hevy">選 Hevy 的 CSV 檔</button><input type="file" id="hevy-file" accept=".csv,text/csv,text/plain" class="hidden"></div>';
    h += '<div class="card"><h2>版本與更新</h2><div class="kv"><span>目前版本</span><span>v' + VERSION + '</span><span>上架時間</span><span>' + esc(BUILT || '開發版，還沒上架') + '</span><span>上次檢查</span><span id="chk">' + esc(checkText(lastCheck())) + '</span></div>'
      + '<div class="row"><button class="btn grow" data-act="check-update">檢查更新</button><button class="btn primary grow" data-act="force-update">手動更新</button></div>'
      + '<p class="muted small">打開 App 時會自動檢查，有新版會在最上面出現「有新版，點這裡更新」。手動更新：有新版就馬上換；沒有新版也會重新下載網站檔案，畫面怪怪的或一直是舊版時可以按。</p></div>';
    h += '<div class="card"><h2>清除資料</h2><p class="muted small">把這支手機裡的訓練紀錄、菜單、身體數據、改過的係數、自訂動作全部清掉。</p><button class="btn danger block" data-act="clear">清除所有資料</button></div>';
    return h + '<p class="muted small" style="text-align:center">健身記錄 v' + VERSION + (BUILT ? '・' + esc(BUILT) + ' 上架' : '') + '</p>';
  }
  function setPlates(t) {
    const list = [...new Set(String(t).split(/[,，、\s]+/).map(L.num).filter(x => x > 0 && x <= 50))].sort((a, b) => b - a);
    if (!list.length) return toast('至少要有一種槓片');
    S.d.settings.plates = list; S.save(); toast('槓片改成 ' + list.map(fmtW).join('、'));
  }
  function exportNow() {
    const o = S.exportData();
    const name = '健身記錄備份-' + L.fmtYmd(Date.now()) + '.json';
    const blob = new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' });
    const file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    const done = () => { S.d.settings.lastExport = Date.now(); S.save(); if (st.tab === 'settings' || st.tab === 'train') render(); };
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && isIOS()) {
      navigator.share({ files: [file], title: name }).then(done).catch(() => { });
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    done(); toast('已匯出 ' + name);
  }
  async function importText(text) {
    let o; try { o = JSON.parse(text); } catch { return okBox('讀不到這個檔案', '請選健身記錄匯出的 .json 備份檔。'); }
    const msg = L.checkBackup(o); if (msg) return okBox('不能匯入', msg);
    const v = await ask('用備份取代現在的資料？', '備份檔裡有 ' + o.workouts.length + ' 次訓練。這支手機現在的 ' + S.d.workouts.length + ' 次訓練、菜單、身體數據、改過的係數和自訂動作都會換成備份檔的內容。', [{ l: '取消', v: 0 }, { l: '取代', v: 1, c: 'danger' }]);
    if (!v) return;
    S.importData(o); stopRest(); applyTheme(); render(); toast('已匯入備份');
  }
  async function clearAll() {
    const v = await ask('清除所有資料？', '訓練紀錄、菜單、身體數據、改過的係數和自訂動作都會不見，救不回來。要保險的話先按「匯出備份」。', [{ l: '取消', v: 0, c: 'primary' }, { l: '全部清除', v: 1, c: 'danger' }]);
    if (!v) return;
    S.clearAll(); stopRest(); st.redit = null; applyTheme(); render(); toast('已清除');
  }

  /* ---------- 匯入 Hevy ---------- */
  function hevyStart(text) {
    const r = L.hevyParse(text);
    if (r.error) return okBox('不能匯入', r.error);
    const have = S.d.workouts.map(w => w.start);
    const list = r.workouts.filter(w => !have.some(t => Math.abs(t - w.start) < 6e4));
    const skip = r.workouts.length - list.length;
    if (!list.length) return okBox('沒有新的訓練', '檔案裡的 ' + r.workouts.length + ' 次訓練這支手機都已經有了。');
    const byName = new Map();
    list.forEach(w => w.items.forEach(it => { const x = byName.get(it.name) || { name: it.name, sets: [] }; x.sets.push(...it.sets); byName.set(it.name, x); }));
    const all = S.allEx(), map = S.d.settings.hevyMap || {};
    const names = [...byName.values()].map(x => {
      const saved = map[x.name] && getEx(map[x.name]) ? map[x.name] : '';
      const id = saved || L.matchExercise(x.name, all);
      return { name: x.name, kind: L.guessKind(x.sets), map: id || '_new', m: '', auto: !!id, n: x.sets.length };
    }).sort((a, b) => a.auto - b.auto || a.name.localeCompare(b.name));
    st.hevy = { list, skip, bad: r.bad.length, names };
    drawHevy();
  }
  function drawHevy() {
    const hv = st.hevy, all = S.allEx().slice().sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    const miss = hv.names.filter(x => !x.auto).length;
    let h = '<div class="top"><h2>匯入 Hevy 的紀錄</h2></div><p>找到 <b>' + hv.list.length + '</b> 次新的訓練' + (hv.skip ? '（另外 ' + hv.skip + ' 次已經有了，會略過）' : '') + '，共 ' + hv.names.length + ' 個動作。' + (hv.bad ? '有 ' + hv.bad + ' 行看不懂日期，會略過。' : '') + '</p>';
    h += miss ? '<p class="note warn">有 ' + miss + ' 個動作對不到內建動作。可以選一個對應的動作，或建成自訂動作（名稱用 Hevy 的英文名，之後可以在動作庫改）。</p>' : '<p class="note">每個動作都對到了，可以直接匯入。</p>';
    h += hv.names.map((x, k) => '<div class="card flat" style="padding:.6rem"><div class="t" style="font-weight:800">' + esc(x.name) + ' <span class="muted small">' + x.n + ' 組・' + esc(D.KINDS[x.kind]) + '</span></div><div class="map"><select data-hv="' + k + '" aria-label="對應到"><option value="_new"' + (x.map === '_new' ? ' selected' : '') + '>建成自訂動作</option>' + all.map(e => '<option value="' + esc(e.id) + '"' + (e.id === x.map ? ' selected' : '') + '>' + esc(e.name) + '</option>').join('') + '</select>'
      + (x.map === '_new' && x.kind !== 'd' ? '<select data-hm="' + k + '" aria-label="主要肌群"><option value="">主要肌群：之後再設定</option>' + D.MUSCLES.map(m => '<option value="' + m.k + '"' + (m.k === x.m ? ' selected' : '') + '>主要：' + esc(m.n) + '</option>').join('') + '</select>' : '<span></span>') + '</div></div>').join('');
    h += '<div class="actions"><button class="btn" data-act="close">取消</button><button class="btn primary" data-act="hevy-go">匯入 ' + hv.list.length + ' 次訓練</button></div>';
    const keep = sheetEl() && sheetKind === 'hevy' ? sheetEl().scrollTop : 0;
    openSheet(h, 'hevy'); sheetEl().scrollTop = keep;
  }
  function hevyGo() {
    const hv = st.hevy, map = S.d.settings.hevyMap = S.d.settings.hevyMap || {}, id = {};
    for (const x of hv.names) {
      if (x.map === '_new') id[x.name] = S.addCustom({ name: x.name, en: x.name, equip: '其他', kind: x.kind, muscles: x.m ? [{ m: x.m, p: true, c: 1 }] : [] });
      else id[x.name] = x.map;
      map[x.name] = id[x.name];
    }
    for (const w of hv.list) {
      S.d.workouts.push({ id: S.uid(), start: w.start, end: w.end, title: w.title, note: w.note, routine: '', from: 'hevy',
        items: w.items.map(it => ({ uid: S.uid(), ex: id[it.name], rest: S.d.settings.rest, note: it.note || '', sup: it.sup || '', sets: it.sets.map(s => ({ ty: s.ty, w: s.w, r: s.r, sec: s.sec, km: s.km, rpe: s.rpe, done: true })) })) });
    }
    S.d.workouts.sort((a, b) => a.start - b.start);
    S.save(); const n = hv.list.length; st.hevy = null; closeSheet(); render(); toast('已匯入 ' + n + ' 次訓練');
  }

  /* ---------- 更新 ---------- */
  let swReg = null;
  async function checkUpdate() {
    let c;
    try {
      const r = await fetch(siteUrl() + 'version.txt?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const [v, b] = (await r.text()).trim().split(/\r?\n/).map(x => x.trim());
      if (!/^\d+\.\d+\.\d+$/.test(v || '')) throw new Error('看不懂');
      c = { at: Date.now(), v, b: /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(b || '') ? b : '' };
    } catch { c = { at: Date.now(), fail: true }; }
    try { localStorage.setItem(CHECK, JSON.stringify(c)); } catch { }
    const el = $('#chk'); if (el) el.textContent = checkText(c);
    if (!c.fail && c.v !== VERSION && swReg) swReg.update().catch(() => { });
    return c;
  }
  async function forceUpdate(b) {
    if (navigator.onLine === false) return toast('現在沒有網路，連上後再更新');
    const reset = msg => { b.disabled = false; b.textContent = '手動更新'; if (msg) toast(msg); };
    b.disabled = true; b.textContent = '更新中…';
    const c = await checkUpdate();
    if (c.fail) return reset('連不上網站，現在更新不了，等一下再試');
    const reg = swReg, sw = navigator.serviceWorker;
    if (reg && sw && sw.controller && c.v !== VERSION) {
      let swText = '';
      try { const r = await fetch(siteUrl() + 'sw.js?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) swText = await r.text(); } catch { }
      if (!swText.includes("NAME = 'fl-" + c.v + "'")) return reset('新版還在發布中，等一下再按一次手動更新');
      try {
        await reg.update().catch(() => { });
        const i = reg.installing, w = reg.waiting || (i && await new Promise(res => { const f = () => { if (i.state === 'installed') res(i); else if (i.state === 'redundant') res(null); }; i.addEventListener('statechange', f); f(); setTimeout(() => res(null), 30000); }));
        if (w) { w.postMessage('skip'); return; }
      } catch { }
    } else if (reg && sw && sw.controller && c.v === VERSION) {
      const ok = await new Promise(res => {
        let done = false; const fin = v => { if (!done) { done = true; res(v); } };
        const ch = new MessageChannel(); ch.port1.onmessage = ev => fin(!!(ev.data && ev.data.ok));
        setTimeout(() => fin(false), 15000);
        try { sw.controller.postMessage({ type: 'refresh' }, [ch.port2]); } catch { fin(false); }
      });
      if (ok) { location.reload(); return; }
      return reset('更新失敗，保留原本的離線資料，稍後再試');
    }
    location.reload();
  }

  /* ---------- 事件 ---------- */
  function markDirty() { st.dirty = true; }
  document.addEventListener('click', async e => {
    const tab = e.target.closest('#tabs button'); if (tab) return go(tab.dataset.tab);
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const i = +b.dataset.i, j = +b.dataset.j, k = +b.dataset.k, id = b.dataset.id;
    const a = S.d.active;
    switch (b.dataset.act) {
      case 'start': return startWorkout();
      case 'start-routine': e.stopPropagation(); return startRoutine(id);
      case 'open-routine': return openRoutine(id);
      case 'routine-menu': return routineMenu(id);
      case 'edit-routine': return editRoutine(id);
      case 'new-routine': return editRoutine(null);
      case 'new-folder': return nameBox('新資料夾', '', n => { S.d.folders.push({ id: 'f-' + S.uid(), name: n }); });
      case 'folder-menu': return folderMenu(id);
      case 'name-ok': { const n = $('#name-in').value.trim(); if (!n) { $('#name-err').textContent = '名稱不能空白'; return; } const cb = st.nameCb; st.nameCb = null; cb(n); S.save(); closeSheet(); return render(); }
      case 'add-ex': return openPicker('w');
      case 'pick': closeSheet(); return addItem(id);
      case 'pk-m': st.pkM = b.dataset.m; $('#pk-chips').innerHTML = chipsHtml(st.pkM, 'pk-m'); $('#pk-list').innerHTML = exListHtml(st.pkQ, st.pkM, 'pick'); return;
      case 'close': st.hevy = null; return closeSheet();
      case 'set-done': ensureAudio(); return setDone(i, j);
      case 'set-type': return setTypeMenu(i, j);
      case 'set-add': { const it = a.items[i], last = it.sets[it.sets.length - 1]; it.sets.push(newSet(last && last.ty === 'd' ? 'd' : 'n')); S.save(); return render(); }
      case 'item-menu': return itemMenu(i);
      case 'item-rest': return itemRest(i);
      case 'warm-add': return warmAdd();
      case 'open-plates': return openPlates(0);
      case 'finish': return finish();
      case 'discard': return discard();
      case 'rest-minus': return moveRest(-15);
      case 'rest-plus': return moveRest(15);
      case 'rest-skip': stopRest(); return;
      case 're-add-ex': return openPicker('r');
      case 're-save': return reSave();
      case 're-cancel': return reCancel();
      case 're-item-menu': return reItemMenu(i);
      case 're-rest': { const v = await ask('休息時間', '', [{ l: '取消', v: null }].concat(REST_OPTS.map(o => ({ l: restText(o), v: o, c: o === st.redit.items[i].rest ? 'primary' : '' })))); if (v != null) { st.redit.items[i].rest = v; st.rdirty = true; render(); } return; }
      case 're-set-add': { const s = st.redit.items[i].sets; const l = s[s.length - 1]; s.push(l ? Object.assign({}, l, { ty: l.ty === 'w' ? 'n' : l.ty }) : { ty: 'n', w: '', r: '', sec: '', km: '' }); st.rdirty = true; return render(); }
      case 're-set-del': st.redit.items[i].sets.splice(j, 1); st.rdirty = true; return render();
      case 're-set-type': return reSetType(i, j);
      case 'open-w': return openWorkout(id);
      case 'w-del': return delWorkout(id);
      case 'w-edit': return editWorkout(id);
      case 'w-again': return againWorkout(id);
      case 'w-save-routine': return saveAsRoutine(id);
      case 'mon': st.month = L.addMonths(st.month, +b.dataset.d); return render();
      case 'cal-day': { const el = [...document.querySelectorAll('.wcard')].reverse().find(c => { const w = S.d.workouts.find(x => 'w-' + x.id === c.id); return w && new Date(w.start).getDate() === +b.dataset.d; }); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
      case 'sseg': st.sseg = b.dataset.v; return render();
      case 'smon': st.smonth = L.addMonths(st.smonth, +b.dataset.d); return render();
      case 'wk': st.week = L.addWeeks(st.week, +b.dataset.d); return render();
      case 'wk0': st.week = L.weekStart(Date.now()); return render();
      case 'body-add': return openBodyAdd();
      case 'body-save': return bodySave();
      case 'body-key': st.bodyKey = b.dataset.v; return render();
      case 'body-del': if (await ask('刪除這筆身體數據？', '', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }])) { S.d.body = S.d.body.filter(x => x.id !== id); S.save(); render(); } return;
      case 'lib-m': st.libM = b.dataset.m; $('#lib-chips').innerHTML = chipsHtml(st.libM, 'lib-m'); $('#lib-list').innerHTML = exListHtml(st.libQ, st.libM, 'ex-info'); return;
      case 'ex-info': return openExInfo(id);
      case 'ex-metric': return openExInfo(id, b.dataset.v);
      case 'edit-ex': return openExEdit(id);
      case 'new-ex': return openExEdit(null);
      case 'm-role': { const mu = st.edit.muscles[k], p = b.dataset.v === '1'; if (mu.p !== p) { if (L.num(mu.c) === (mu.p ? 1 : 0.5)) mu.c = p ? '1' : '0.5'; mu.p = p; markDirty(); } return drawExEdit(); }
      case 'm-add': { const used = new Set(st.edit.muscles.map(mu => mu.m)); const m = D.MUSCLES.find(x => !used.has(x.k)); if (!m) return; st.edit.muscles.push({ m: m.k, p: !st.edit.muscles.length, c: st.edit.muscles.length ? '0.5' : '1' }); markDirty(); return drawExEdit(); }
      case 'm-del': st.edit.muscles.splice(k, 1); markDirty(); return drawExEdit();
      case 'ex-cancel': return exCancel();
      case 'ex-save': return exSave();
      case 'ex-reset': if (await ask('恢復預設？', '這個動作的名稱、肌群和係數會回到內建的樣子，訓練量也會照預設重算。', [{ l: '取消', v: 0 }, { l: '恢復預設', v: 1, c: 'primary' }])) { S.resetEx(st.edit.id); closeSheet(); render(); toast('已恢復預設'); } return;
      case 'ex-del': {
        if (S.exUsed(st.edit.id)) return okBox('不能刪除', '這個動作已經有訓練紀錄或用在菜單裡，刪掉的話那些紀錄會對不上。');
        if (await ask('刪除這個自訂動作？', '', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }])) { S.delCustom(st.edit.id); closeSheet(); render(); toast('已刪除'); }
        return;
      }
      case 'theme': S.d.settings.theme = b.dataset.v; S.save(); applyTheme(); return render();
      case 'rpe': S.d.settings.rpe = b.dataset.v === '1'; S.save(); return render();
      case 'install': if (installEv) { installEv.prompt(); installEv.userChoice.finally(() => { installEv = null; render(); }); } return;
      case 'export': return exportNow();
      case 'import': return $('#import-file').click();
      case 'hevy': return $('#hevy-file').click();
      case 'hevy-go': return hevyGo();
      case 'clear': return clearAll();
      case 'check-update': { b.disabled = true; const c = await checkUpdate(); b.disabled = false; toast(c.fail ? '連不上網站，等一下再試' : c.v !== VERSION ? '有新版 v' + c.v + '，按「手動更新」就能換' : '已經是最新版'); return; }
      case 'force-update': return forceUpdate(b);
    }
  });
  document.addEventListener('input', e => {
    const t = e.target, a = S.d.active;
    if (t.dataset.f && a && !st.redit) {
      const s = a.items[+t.dataset.i].sets[+t.dataset.j], v = t.value.trim();
      if (t.dataset.f === 'sec') { s.sect = v; const n = L.parseSec(v); s.sec = n > 0 ? String(n) : ''; } else s[t.dataset.f] = v;
      S.save(); return;
    }
    if (t.dataset.note != null && a) { a.items[+t.dataset.note].note = t.value; S.save(); return; }
    if (t.id === 'w-title' && a) { a.title = t.value; S.save(); return; }
    if (t.id === 'w-note' && a) { a.note = t.value; S.save(); return; }
    if (t.dataset.rf && st.redit) {
      const s = st.redit.items[+t.dataset.i].sets[+t.dataset.j], v = t.value.trim();
      if (t.dataset.rf === 'sec') { const n = L.parseSec(v); s.sec = n > 0 ? String(n) : ''; } else s[t.dataset.rf] = v;
      st.rdirty = true; return;
    }
    if (t.id === 're-name' && st.redit) { st.redit.name = t.value; st.rdirty = true; return; }
    if (t.id === 're-note' && st.redit) { st.redit.note = t.value; st.rdirty = true; return; }
    if (t.id === 'pk-q') { st.pkQ = t.value; $('#pk-list').innerHTML = exListHtml(st.pkQ, st.pkM, 'pick'); return; }
    if (t.id === 'lib-q') { st.libQ = t.value; $('#lib-list').innerHTML = exListHtml(st.libQ, st.libM, 'ex-info'); return; }
    if (t.id === 'warm-w' && st.warm) {
      st.warm.w = t.value.trim(); const s = S.d.settings, list = L.num(st.warm.w) > 0 ? L.warmupSets(st.warm.w, s.bar, s.plates, st.warm.barbell) : [];
      $('#warm-list').innerHTML = list.length ? '<ol>' + list.map(x => '<li class="num">' + fmtW(x.w) + ' 公斤 × ' + x.r + ' 下</li>').join('') + '</ol>' : '<p class="muted">填工作組重量就會算出來。</p>';
      $('[data-act="warm-add"]').disabled = !list.length; return;
    }
    if (t.id === 'plate-w') { $('#plate-out').innerHTML = platesHtml(L.num(t.value)); return; }
    if (st.edit) {
      if (t.id === 'ex-name') { st.edit.name = t.value; markDirty(); }
      if (t.id === 'ex-en') { st.edit.en = t.value; markDirty(); }
      if (t.dataset.mf === 'c') { st.edit.muscles[+t.dataset.k].c = t.value.trim(); markDirty(); }
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'set-rest') { S.d.settings.rest = +t.value; S.save(); toast('預設休息改成 ' + restText(+t.value)); return; }
    if (t.id === 'set-bar') { const v = L.num(t.value); if (v > 0 && v <= 50) { S.d.settings.bar = v; S.save(); toast('槓子改成 ' + fmtW(v) + ' 公斤'); } else { t.value = fmtW(S.d.settings.bar); toast('槓子重量要在 0～50 公斤'); } return; }
    if (t.id === 'set-plates') { setPlates(t.value); t.value = S.d.settings.plates.map(fmtW).join(', '); return; }
    if (t.id === 'import-file') { const f = t.files && t.files[0]; t.value = ''; if (f) f.text().then(importText); return; }
    if (t.id === 'hevy-file') { const f = t.files && t.files[0]; t.value = ''; if (f) f.text().then(hevyStart); return; }
    if (t.id === 're-folder' && st.redit) { st.redit.folder = t.value; st.rdirty = true; return; }
    if (t.dataset.hv != null && st.hevy) { const x = st.hevy.names[+t.dataset.hv]; x.map = t.value; return drawHevy(); }
    if (t.dataset.hm != null && st.hevy) { st.hevy.names[+t.dataset.hm].m = t.value; return; }
    if (st.edit) {
      if (t.id === 'ex-equip') { st.edit.equip = t.value; if (t.value === '徒手' && st.edit.kind === 'w') { st.edit.kind = 'bw'; markDirty(); return drawExEdit(); } markDirty(); }
      if (t.id === 'ex-kind') { st.edit.kind = t.value; markDirty(); }
      if (t.dataset.mf === 'm') { st.edit.muscles[+t.dataset.k].m = t.value; markDirty(); }
    }
  });
  document.addEventListener('focusout', e => { const t = e.target; if (t.dataset && t.dataset.f === 'sec' && S.d.active) { const s = S.d.active.items[+t.dataset.i].sets[+t.dataset.j]; delete s.sect; t.value = secShow(s); S.save(); } });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('.sets input')) { e.target.blur(); return; }
    if (e.key === 'Enter' && e.target.id === 'name-in') { const x = $('[data-act="name-ok"]'); if (x) x.click(); return; }
    if (e.key !== 'Escape') return;
    if (askDone) return askDone(askDone.first);
    if (sheetKind === 'ex') return exCancel();
    if (sheetKind) { st.hevy = null; closeSheet(); }
  });
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TITLES[t] && t !== st.tab) { st.tab = t; render(); } });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (st.tab === 'settings') render(); });
  try { if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme); } catch { }
  setInterval(tickElapsed, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { drawRest(); tickElapsed(); } });

  /* ---------- 開始 ---------- */
  const h0 = location.hash.slice(1); if (TITLES[h0]) st.tab = h0; else if (h0 === 'vol') { st.tab = 'stats'; st.sseg = 'vol'; }
  applyTheme();
  render();
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); } catch { }

  /* 離線與更新（PWA） */
  if ('serviceWorker' in navigator && !window.SW_OFF) {
    const sw = navigator.serviceWorker;
    let had = !!sw.controller;
    sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      swReg = reg;
      if (navigator.onLine !== false) checkUpdate();
      const askUp = w => { $('#update').style.display = 'block'; $('#update').onclick = () => w.postMessage('skip'); };
      if (reg.waiting && had && !S.d.active) reg.waiting.postMessage('skip');
      const watch = w => { w && w.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) askUp(w); }); };
      if (reg.installing) watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      let seen = Date.now();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - seen > 36e5) { seen = Date.now(); reg.update().catch(() => { }); checkUpdate(); } });
    }).catch(() => { });
    let done = false;
    sw.addEventListener('controllerchange', () => {
      if (!had) { had = true; return; }
      if (done) return;
      // 視窗開著（正在改東西）或正在編輯菜單就先不換，按上面那條才換；進行中的訓練存在手機，換版不會不見
      if (sheetEl() || st.redit) { $('#update').style.display = 'block'; $('#update').onclick = () => location.reload(); return; }
      done = true; location.reload();
    });
  }
  window.__app = { st, VERSION, BUILT, importText, hevyStart, render, go };
})();
