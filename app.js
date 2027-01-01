/* 健身記錄 App 主程式（畫面與操作）
   分頁：#train 訓練（進行中的訓練、歷史）、#lib 動作庫（肌群與係數）、#vol 每週各肌群訓練量、#settings 設定（休息、備份、版本與更新）
   資料在 store.js（存手機），計算在 logic.js，內建動作在 exercises.js。
   視窗（sheet）點外面不會關，只能按視窗裡的按鈕；Esc 等於按「取消／關閉」。 */
(function () {
  'use strict';
  const VERSION = '0.1.0';
  const BUILT = '2027-01-02 03:26'; // 上架時間（台灣時間到分鐘），上架工具 tools/pages/publish.sh 會填；空的＝還沒上架的開發版
  const L = window.L, S = window.Store, D = window.FLData;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MN = Object.fromEntries(D.MUSCLES.map(m => [m.k, m.n]));
  const VALID = new Set(D.MUSCLES.map(m => m.k));
  const TITLES = { train: '訓練', lib: '動作庫', vol: '每週訓練量', settings: '設定' };
  const EQUIPS = ['槓鈴', '啞鈴', '繩索', '機械', '徒手', '其他'];
  const st = { tab: 'train', week: L.weekStart(Date.now()), libQ: '', libM: '', pkQ: '', pkM: '', edit: null, dirty: false, rest: null };
  const fmtW = v => { const n = L.num(v); return String(L.round(n, 2)); };

  /* ---------- 小工具：提示、視窗、詢問 ---------- */
  let toastT = 0;
  function toast(msg, btn, fn) {
    const t = $('#toast'); $('#toast-msg').textContent = msg;
    const b = $('#toast-btn'); b.textContent = btn || ''; b.style.display = btn ? '' : 'none'; b.onclick = () => { t.style.display = 'none'; fn && fn(); };
    t.style.display = 'flex'; clearTimeout(toastT); toastT = setTimeout(() => { t.style.display = 'none'; }, btn ? 6000 : 2600);
  }
  let sheetKind = '';
  function openSheet(html, kind) { sheetKind = kind || ''; $('#sheet-root').innerHTML = '<div class="sheet-bg"><div class="sheet" role="dialog" aria-modal="true">' + html + '</div></div>'; }
  function closeSheet() { sheetKind = ''; st.edit = null; st.dirty = false; $('#sheet-root').innerHTML = ''; }
  const sheetEl = () => $('#sheet-root .sheet');
  let askDone = null;
  // 網站自己的詢問小框：buttons = [{ l: 字, v: 回傳值, c: 'primary'|'danger' }]，回傳按下的 v；按 Esc 回傳第一個
  function ask(title, msg, buttons) {
    return new Promise(res => {
      askDone = v => { askDone = null; $('#ask-root').innerHTML = ''; res(v); };
      $('#ask-root').innerHTML = '<div class="sheet-bg ask"><div class="sheet" role="alertdialog" aria-modal="true"><h2>' + esc(title) + '</h2>' + (msg ? '<p>' + esc(msg) + '</p>' : '')
        + '<div class="actions" style="flex-wrap:wrap">' + buttons.map((b, i) => '<button class="btn ' + (b.c || '') + '" data-ask="' + i + '">' + esc(b.l) + '</button>').join('') + '</div></div></div>';
      $('#ask-root').querySelectorAll('[data-ask]').forEach(el => { el.onclick = () => askDone(buttons[+el.dataset.ask].v); });
      askDone.first = buttons[0].v;
    });
  }

  /* ---------- 畫面切換 ---------- */
  function render() {
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === st.tab));
    $('#title').textContent = st.tab === 'train' && S.d.active ? (S.d.active.editing ? '修改訓練' : '訓練中') : TITLES[st.tab];
    const v = $('#view');
    v.innerHTML = st.tab === 'train' ? trainHtml() : st.tab === 'lib' ? libHtml() : st.tab === 'vol' ? volHtml() : settingsHtml();
    v.classList.toggle('has-rest', !!st.rest);
    tickElapsed();
  }
  function go(tab) { st.tab = tab; if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab); render(); window.scrollTo(0, 0); }

  /* ---------- 訓練分頁 ---------- */
  const tagsHtml = ex => '<div class="tags">' + ex.muscles.map(mu => '<span class="tag' + (mu.p ? '' : ' s') + '">' + esc(MN[mu.m] || mu.m) + ' ' + fmtW(mu.c) + '</span>').join('') + '</div>';
  function trainHtml() {
    if (S.d.active) return workoutHtml();
    let h = '<div class="card tape"><h2>開始訓練</h2><p class="muted">按開始之後，一個一個加動作，每做完一組就打勾，會自動開始休息計時。</p><button class="btn primary block" data-act="start">開始空白訓練</button></div>';
    const ws = S.d.workouts.slice().sort((a, b) => b.start - a.start);
    if (!ws.length) return h + '<div class="card"><h2>訓練紀錄</h2><p class="muted">還沒有紀錄。練完按「完成訓練」就會出現在這裡。</p></div>';
    h += '<div class="card"><h2>訓練紀錄</h2><ul class="list">';
    for (const w of ws) {
      const names = w.items.map(i => (S.getEx(i.ex) || { name: '（已刪除的動作）' }).name);
      h += '<li class="tap" data-act="open-w" data-id="' + esc(w.id) + '"><div class="ico">' + new Date(w.start).getDate() + '</div><div class="grow"><b>' + esc(L.fmtDate(w.start)) + '</b> <span class="muted small">' + esc(L.fmtTime(w.start)) + '・' + esc(L.fmtDur(w.end - w.start)) + '</span><div class="muted small cut">' + esc(names.join('、')) + '</div></div><div class="amt">' + L.countSets(w) + ' 組</div></li>';
    }
    return h + '</ul></div>';
  }
  function placeholder(it, j, prev) {
    if (prev[j]) return prev[j];
    for (let k = j - 1; k >= 0; k--) { const s = it.sets[k]; if (s.w !== '' || s.r !== '') return s; }
    return prev[prev.length - 1] || null;
  }
  function workoutHtml() {
    const a = S.d.active;
    const done = L.countSets(a);
    let h = '<div class="card"><h2>' + (a.editing ? '修改 ' + esc(L.fmtDate(a.start)) + ' 的訓練' : '進行中的訓練') + '</h2><p class="muted small">'
      + (a.editing ? '改好按最下面的「儲存修改」。' : '從 ' + esc(L.fmtTime(a.start)) + ' 開始') + '・已完成 ' + done + ' 組</p></div>';
    a.items.forEach((it, i) => {
      const ex = S.getEx(it.ex) || { name: '（已刪除的動作）', muscles: [], kind: 'w' };
      const prev = L.previousSets(S.d.workouts.filter(w => w.id !== a.editing), it.ex, a.editing ? a.start : null);
      h += '<div class="card" data-item="' + i + '"><div class="row"><h2 class="grow">' + esc(ex.name) + '</h2><button class="btn sm" data-act="item-menu" data-i="' + i + '" aria-label="' + esc(ex.name) + '的選項">⋯</button></div>' + tagsHtml(ex);
      h += '<table class="sets"><thead><tr><th>組</th><th>上次</th><th>' + (ex.kind === 'bw' ? '加重' : '公斤') + '</th><th>次數</th><th>完成</th><th></th></tr></thead><tbody>';
      it.sets.forEach((s, j) => {
        const p = placeholder(it, j, prev), pv = prev[j];
        h += '<tr class="' + (s.done ? 'done' : '') + '" data-i="' + i + '" data-j="' + j + '"><td class="n">' + (j + 1) + '</td><td class="prev">' + (pv ? esc(fmtW(pv.w)) + '×' + esc(fmtW(pv.r)) : '—') + '</td>'
          + '<td><input type="text" inputmode="decimal" data-f="w" data-i="' + i + '" data-j="' + j + '" value="' + esc(s.w) + '" placeholder="' + (p ? esc(fmtW(p.w)) : '') + '" aria-label="第 ' + (j + 1) + ' 組重量"></td>'
          + '<td><input type="text" inputmode="numeric" data-f="r" data-i="' + i + '" data-j="' + j + '" value="' + esc(s.r) + '" placeholder="' + (p ? esc(fmtW(p.r)) : '') + '" aria-label="第 ' + (j + 1) + ' 組次數"></td>'
          + '<td><button class="chk" data-act="set-done" data-i="' + i + '" data-j="' + j + '" aria-label="第 ' + (j + 1) + ' 組完成" aria-pressed="' + !!s.done + '">✓</button></td>'
          + '<td><button class="x" data-act="set-del" data-i="' + i + '" data-j="' + j + '" aria-label="刪除第 ' + (j + 1) + ' 組">×</button></td></tr>';
      });
      h += '</tbody></table><div class="row"><button class="btn sm" data-act="set-add" data-i="' + i + '">＋ 加一組</button><span class="grow"></span><button class="linkbtn small" data-act="item-rest" data-i="' + i + '">休息 ' + (it.rest ? it.rest + ' 秒' : '不計時') + '</button></div></div>';
    });
    h += '<button class="btn block" data-act="add-ex" style="margin-bottom:14px">＋ 加動作</button>';
    h += '<div class="row"><button class="btn danger grow" data-act="discard">' + (a.editing ? '放棄修改' : '放棄訓練') + '</button><button class="btn primary grow" data-act="finish">' + (a.editing ? '儲存修改' : '完成訓練') + '</button></div>';
    return h;
  }
  function tickElapsed() {
    const a = S.d.active, el = $('#elapsed');
    if (!el) return;
    el.textContent = a && !a.editing && st.tab === 'train' ? L.fmtClock((Date.now() - a.start) / 1000).replace(/^(\d+):/, (m, x) => x >= 60 ? Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0') + ':' : m) : '';
  }
  function startWorkout() {
    if (S.d.active) return render();
    S.d.active = { id: S.uid(), start: Date.now(), items: [] }; S.save(); render();
    openPicker();
  }
  function addItem(id) {
    const a = S.d.active; if (!a) return;
    const prev = L.previousSets(S.d.workouts.filter(w => w.id !== a.editing), id, a.editing ? a.start : null);
    const n = prev.length || 3;
    a.items.push({ uid: S.uid(), ex: id, rest: S.d.settings.rest, sets: Array.from({ length: n }, () => ({ w: '', r: '', done: false })) });
    S.save(); render();
    const cards = document.querySelectorAll('[data-item]'); const last = cards[cards.length - 1]; if (last && last.scrollIntoView) last.scrollIntoView({ block: 'start' });
  }
  function setDone(i, j) {
    const a = S.d.active, it = a.items[i], s = it.sets[j];
    if (s.done) { s.done = false; S.save(); render(); return; }
    const ex = S.getEx(it.ex) || { kind: 'w' };
    const prev = L.previousSets(S.d.workouts.filter(w => w.id !== a.editing), it.ex, a.editing ? a.start : null);
    const p = placeholder(it, j, prev);
    if (s.w === '' && p && p.w !== '') s.w = String(fmtW(p.w));
    if (s.r === '' && p && p.r !== '') s.r = String(fmtW(p.r));
    if (!(L.num(s.r) > 0)) { S.save(); render(); return toast('先填次數再打勾'); }
    if (s.w === '' && ex.kind !== 'bw') { S.save(); render(); return toast('先填重量再打勾'); }
    if (s.w === '') s.w = '0';
    s.done = true; S.save();
    if (!a.editing && it.rest > 0) startRest(it.rest); else render();
  }
  async function finish() {
    const a = S.d.active;
    if (!L.countSets(a)) {
      const v = await ask('還沒有完成的組', '至少要有一組打勾才能存進紀錄。', [{ l: '回去繼續', v: 0, c: 'primary' }, { l: a.editing ? '放棄修改' : '放棄這次訓練', v: 1, c: 'danger' }]);
      if (v) discardNow();
      return;
    }
    const left = a.items.reduce((n, it) => n + it.sets.filter(s => !s.done && (s.w !== '' || s.r !== '')).length, 0);
    if (left) {
      const v = await ask('有 ' + left + ' 組還沒打勾', '沒打勾的組不會存進紀錄，也不算訓練量。', [{ l: '回去看看', v: 0 }, { l: '照樣' + (a.editing ? '儲存' : '完成'), v: 1, c: 'primary' }]);
      if (!v) return;
    }
    const w = { id: a.editing || a.id, start: a.start, end: a.editing ? a.end : Date.now(), items: a.items.map(it => ({ uid: it.uid, ex: it.ex, rest: it.rest, sets: it.sets.filter(s => s.done).map(s => ({ w: L.num(s.w), r: L.num(s.r), done: true })) })).filter(it => it.sets.length) };
    if (a.editing) S.d.workouts = S.d.workouts.map(x => x.id === a.editing ? w : x); else S.d.workouts.push(w);
    S.d.active = null; S.save(); stopRest(); render();
    toast(a.editing ? '修改已儲存' : '訓練已存好');
    openWorkout(w.id);
  }
  async function discard() {
    const a = S.d.active;
    const v = await ask(a.editing ? '放棄修改？' : '放棄這次訓練？', a.editing ? '原本的紀錄會保留，剛剛改的都不存。' : '這次記的組數都會清掉，不會存進紀錄。', [{ l: '回去繼續', v: 0, c: 'primary' }, { l: a.editing ? '放棄修改' : '放棄訓練', v: 1, c: 'danger' }]);
    if (v) discardNow();
  }
  function discardNow() { S.d.active = null; S.save(); stopRest(); render(); }
  async function itemMenu(i) {
    const a = S.d.active, it = a.items[i], ex = S.getEx(it.ex) || { name: '這個動作' };
    const v = await ask(ex.name, '', [{ l: '關閉', v: '' }, ...(i > 0 ? [{ l: '往上移', v: 'up' }] : []), ...(i < a.items.length - 1 ? [{ l: '往下移', v: 'down' }] : []), { l: '移除這個動作', v: 'del', c: 'danger' }]);
    if (v === 'up' || v === 'down') { const k = v === 'up' ? i - 1 : i + 1; [a.items[i], a.items[k]] = [a.items[k], a.items[i]]; S.save(); render(); }
    if (v === 'del') {
      const has = it.sets.some(s => s.done);
      if (has && !(await ask('移除' + ex.name + '？', '這個動作已經打勾的組也會一起拿掉。', [{ l: '取消', v: 0 }, { l: '移除', v: 1, c: 'danger' }]))) return;
      a.items.splice(i, 1); S.save(); render();
    }
  }
  async function itemRest(i) {
    const it = S.d.active.items[i];
    const opts = [0, 30, 60, 90, 120, 150, 180, 240, 300];
    const v = await ask('這個動作的休息時間', '打勾後會自動倒數。', [{ l: '取消', v: null }].concat(opts.map(o => ({ l: o ? (o < 60 ? o + ' 秒' : (o / 60) + ' 分' + (o % 60 ? '半' : '')) : '不計時', v: o, c: o === it.rest ? 'primary' : '' }))));
    if (v == null) return;
    it.rest = v; S.save(); render();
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
  function startRest(sec) { st.rest = { end: Date.now() + sec * 1000, rang: false }; showRest(); render(); }
  function stopRest() { st.rest = null; clearInterval(restTimer); restTimer = 0; const r = $('#rest'); r.style.display = 'none'; r.classList.remove('end'); const v = $('#view'); if (v) v.classList.remove('has-rest'); }
  function showRest() {
    const r = $('#rest'); r.style.display = 'flex'; r.classList.remove('end');
    clearInterval(restTimer); restTimer = setInterval(drawRest, 250); drawRest();
  }
  function drawRest() {
    if (!st.rest) return;
    const left = (st.rest.end - Date.now()) / 1000;
    $('#rest-t').textContent = left > 0 ? L.fmtClock(left) : '時間到';
    if (left <= 0 && !st.rest.rang) { st.rest.rang = true; $('#rest').classList.add('end'); beep(); st.rest.hideAt = Date.now() + 6000; }
    if (st.rest.hideAt && Date.now() > st.rest.hideAt) stopRest();
  }
  function moveRest(d) { if (!st.rest) return; st.rest.end = Math.max(Date.now() + 1000, st.rest.end + d * 1000); st.rest.rang = false; st.rest.hideAt = 0; $('#rest').classList.remove('end'); drawRest(); }

  /* ---------- 選動作（加進訓練） ---------- */
  function exMatches(ex, q, m) {
    if (m && !ex.muscles.some(mu => mu.m === m)) return false;
    if (!q) return true;
    q = q.trim().toLowerCase();
    return ex.name.toLowerCase().includes(q) || (ex.equip || '').includes(q) || ex.muscles.some(mu => (MN[mu.m] || '').includes(q));
  }
  const chipsHtml = (cur, act) => '<div class="chips"><button class="chip' + (cur ? '' : ' on') + '" data-act="' + act + '" data-m="">全部</button>' + D.MUSCLES.map(m => '<button class="chip' + (cur === m.k ? ' on' : '') + '" data-act="' + act + '" data-m="' + m.k + '">' + esc(m.n) + '</button>').join('') + '</div>';
  function exListHtml(q, m, act) {
    const list = S.allEx().filter(ex => exMatches(ex, q, m));
    if (!list.length) return '<p class="muted">找不到符合的動作。' + (act === 'pick' ? '可以到「動作庫」新增自訂動作。' : '') + '</p>';
    return '<ul class="list">' + list.map(ex => '<li class="tap" data-act="' + act + '" data-id="' + esc(ex.id) + '"><div class="grow"><b>' + esc(ex.name) + '</b>' + (ex.changed ? '<span class="pill wait">改過</span>' : '') + (!ex.builtin ? '<span class="pill">自訂</span>' : '') + ' <span class="muted small">' + esc(ex.equip || '') + '</span>' + tagsHtml(ex) + '</div></li>').join('') + '</ul>';
  }
  function openPicker() {
    st.pkQ = ''; st.pkM = '';
    openSheet('<h2>加動作</h2><label class="f"><span>搜尋名稱、器材或肌群</span><input type="text" id="pk-q" autocomplete="off" placeholder="例如：臥推、啞鈴、背闊"></label>' + '<div id="pk-chips">' + chipsHtml('', 'pk-m') + '</div><div id="pk-list">' + exListHtml('', '', 'pick') + '</div><div class="actions"><button class="btn" data-act="close">關閉</button></div>', 'picker');
  }

  /* ---------- 動作庫分頁 ---------- */
  function libHtml() {
    return '<div class="card"><label class="f"><span>搜尋名稱、器材或肌群</span><input type="text" id="lib-q" autocomplete="off" value="' + esc(st.libQ) + '" placeholder="例如：深蹲、繩索、臀"></label><div id="lib-chips">' + chipsHtml(st.libM, 'lib-m') + '</div>'
      + '<button class="btn block" data-act="new-ex">＋ 新增自訂動作</button><p class="muted small">點動作可以改它練到的肌群和係數。主要肌群預設 1、次要 0.5，訓練量就是照這個算的。</p></div>'
      + '<div class="card" id="lib-list">' + exListHtml(st.libQ, st.libM, 'edit-ex') + '</div>';
  }
  function openExEdit(id) {
    const ex = id ? S.getEx(id) : { name: '', equip: '其他', kind: 'w', muscles: [{ m: 'chest', p: true, c: 1 }], builtin: false };
    st.edit = { id: id || null, name: ex.name, equip: ex.equip || '其他', builtin: !!ex.builtin, changed: !!ex.changed, muscles: S.clone(ex.muscles).map(mu => ({ m: mu.m, p: !!mu.p, c: String(fmtW(mu.c)) })) };
    st.dirty = false;
    drawExEdit();
  }
  function drawExEdit() {
    const e = st.edit;
    let h = '<h2>' + (e.id ? '編輯動作' : '新增自訂動作') + '</h2>';
    h += '<label class="f"><span>名稱</span><input type="text" id="ex-name" value="' + esc(e.name) + '" maxlength="40"></label>';
    if (!e.builtin) h += '<label class="f"><span>器材</span><select id="ex-equip">' + EQUIPS.map(q => '<option' + (q === e.equip ? ' selected' : '') + '>' + q + '</option>').join('') + '</select></label><p class="muted small">選「徒手」的話，重量那欄會變成「加重」，沒有負重就留空。</p>';
    h += '<h2 style="margin-top:14px">練到的肌群與係數</h2><p class="muted small">每完成一組，各肌群的訓練量加上這裡的係數。主要預設 1、次要預設 0.5，也可以自己填 0～5。</p><div id="mrows">';
    e.muscles.forEach((mu, k) => {
      h += '<div class="mrow" data-k="' + k + '"><select data-mf="m" data-k="' + k + '" aria-label="肌群">' + D.MUSCLES.map(m => '<option value="' + m.k + '"' + (m.k === mu.m ? ' selected' : '') + '>' + esc(m.n) + '</option>').join('') + '</select>'
        + '<div class="seg"><button class="' + (mu.p ? 'on' : '') + '" data-act="m-role" data-k="' + k + '" data-v="1">主要</button><button class="' + (mu.p ? '' : 'on') + '" data-act="m-role" data-k="' + k + '" data-v="0">次要</button></div>'
        + '<input type="text" inputmode="decimal" data-mf="c" data-k="' + k + '" value="' + esc(mu.c) + '" aria-label="係數"><button class="x" data-act="m-del" data-k="' + k + '" aria-label="拿掉這個肌群">×</button></div>';
    });
    h += '</div><button class="btn sm" data-act="m-add">＋ 加肌群</button><div class="err" id="ex-err"></div><div class="actions" style="flex-wrap:wrap">';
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
    const err = m => { $('#ex-err').textContent = m; };
    if (!name) return err('名稱不能空白');
    const msg = L.checkMuscles(e.muscles, VALID); if (msg) return err(msg);
    const muscles = e.muscles.map(mu => ({ m: mu.m, p: mu.p, c: L.round(L.num(mu.c), 2) }));
    if (e.id) {
      const patch = { name, muscles };
      if (!e.builtin) { patch.equip = e.equip; patch.kind = e.equip === '徒手' ? 'bw' : 'w'; }
      S.saveEx(e.id, patch);
    } else S.addCustom({ name, equip: e.equip, kind: e.equip === '徒手' ? 'bw' : 'w', muscles });
    closeSheet(); render(); toast('動作已儲存');
  }

  /* ---------- 訓練紀錄的詳細 ---------- */
  function volRowsHtml(v) {
    const keys = D.MUSCLES.filter(m => v[m.k]);
    if (!keys.length) return '<p class="muted">沒有訓練量。</p>';
    const max = Math.max(...keys.map(m => v[m.k].sets));
    return '<div class="grid-v">' + keys.map(m => '<span>' + esc(m.n) + '</span><div class="vbar" style="width:' + (v[m.k].sets / max * 100).toFixed(1) + '%"></div><span class="num">' + fmtW(v[m.k].sets) + '</span>').join('') + '</div>';
  }
  function openWorkout(id) {
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    let h = '<h2>' + esc(L.fmtDate(w.start)) + ' 的訓練</h2><div class="kv"><span>時間</span><span>' + esc(L.fmtTime(w.start)) + '～' + esc(L.fmtTime(w.end)) + '（' + esc(L.fmtDur(w.end - w.start)) + '）</span><span>組數</span><span>' + L.countSets(w) + ' 組</span><span>總重量</span><span>' + L.fmtNum(L.totalLoad(w)) + ' 公斤</span></div>';
    for (const it of w.items) {
      const ex = S.getEx(it.ex) || { name: '（已刪除的動作）' };
      h += '<div class="card" style="margin-top:12px"><h2>' + esc(ex.name) + '</h2><ol class="steps">' + it.sets.map(s => '<li>' + esc(fmtW(s.w)) + ' 公斤 × ' + esc(fmtW(s.r)) + ' 下</li>').join('') + '</ol></div>';
    }
    h += '<div class="card"><h2>這次的各肌群係數組數</h2>' + volRowsHtml(L.volume([w], S.getEx)) + '</div>';
    h += '<div class="actions" style="flex-wrap:wrap"><button class="btn danger" data-act="w-del" data-id="' + esc(w.id) + '">刪除</button><button class="btn" data-act="w-edit" data-id="' + esc(w.id) + '">修改</button><button class="btn primary" data-act="close">關閉</button></div>';
    openSheet(h, 'w');
  }
  async function delWorkout(id) {
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    if (!(await ask('刪除 ' + L.fmtDate(w.start) + ' 的訓練？', '刪掉之後救不回來，除非你之前有匯出備份。', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }]))) return;
    S.d.workouts = S.d.workouts.filter(x => x.id !== id); S.save(); closeSheet(); render(); toast('已刪除');
  }
  async function editWorkout(id) {
    if (S.d.active) { await ask('先處理進行中的訓練', '現在有一個進行中（或修改中）的訓練，完成或放棄之後才能修改別的紀錄。', [{ l: '知道了', v: 0, c: 'primary' }]); return; }
    const w = S.d.workouts.find(x => x.id === id); if (!w) return;
    const a = S.clone(w); a.editing = w.id; a.id = S.uid();
    a.items.forEach(it => { it.uid = it.uid || S.uid(); it.sets.forEach(s => { s.w = String(fmtW(s.w)); s.r = String(fmtW(s.r)); s.done = true; }); });
    S.d.active = a; S.save(); closeSheet(); go('train');
  }

  /* ---------- 訓練量分頁 ---------- */
  function volHtml() {
    const now = L.weekStart(Date.now()), ws = st.week, we = L.addWeeks(ws, 1) - 1;
    const list = L.weekWorkouts(S.d.workouts, ws), v = L.volume(list, S.getEx);
    const sets = list.reduce((n, w) => n + L.countSets(w), 0);
    let h = '<div class="card"><div class="weeknav"><button class="btn sm" data-act="wk" data-d="-1" aria-label="上一週">‹</button><b>' + esc(L.fmtDate(ws)) + '～' + esc(L.fmtDate(we)) + '</b><button class="btn sm" data-act="wk" data-d="1" aria-label="下一週"' + (ws >= now ? ' disabled' : '') + '>›</button></div>'
      + '<p class="muted small" style="text-align:center">' + (ws === now ? '本週' : '') + (ws === now ? '・' : '') + list.length + ' 次訓練・' + sets + ' 組' + (ws !== now ? '　<button class="linkbtn" data-act="wk0">回本週</button>' : '') + '</p></div>';
    const max = Math.max(1, ...D.MUSCLES.map(m => (v[m.k] || {}).sets || 0));
    const maxL = Math.max(1, ...D.MUSCLES.map(m => (v[m.k] || {}).load || 0));
    h += '<div class="card"><h2>各肌群係數組數</h2><p class="muted small">每完成一組，動作裡的各肌群加上它的係數（主要 1、次要 0.5，可在動作庫改）。</p><div class="grid-v">';
    for (const m of D.MUSCLES) { const x = v[m.k]; h += '<span' + (x ? '' : ' class="muted"') + '>' + esc(m.n) + '</span><div class="vbar" style="width:' + ((x ? x.sets : 0) / max * 100).toFixed(1) + '%' + (x ? '' : ';opacity:0') + '"></div><span class="num' + (x ? '' : ' muted') + '">' + (x ? fmtW(x.sets) : 0) + '</span>'; }
    h += '</div></div><div class="card"><h2>係數 × 重量 × 次數</h2><p class="muted small">單位公斤。徒手動作只算有填的加重，沒加重就是 0。</p><div class="grid-v" style="grid-template-columns:4.2em minmax(0,1fr) 5.6em">';
    for (const m of D.MUSCLES) { const x = v[m.k]; h += '<span' + (x ? '' : ' class="muted"') + '>' + esc(m.n) + '</span><div class="vbar s" style="width:' + ((x ? x.load : 0) / maxL * 100).toFixed(1) + '%' + (x && x.load ? '' : ';opacity:0') + '"></div><span class="num' + (x ? '' : ' muted') + '">' + (x ? L.fmtNum(x.load) : 0) + '</span>'; }
    return h + '</div></div>';
  }

  /* ---------- 設定分頁 ---------- */
  let installEv = null;
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function installHtml() {
    if (standalone()) return '';
    let h = '<div class="card tape"><h2>加到主畫面</h2>';
    if (installEv) h += '<button class="btn primary block" data-act="install">安裝健身記錄</button>';
    else if (isIOS()) h += '<p>用 Safari 打開，按下面的分享鈕，選「加入主畫面」。</p>';
    else h += '<p>在瀏覽器選單裡選「安裝應用程式」或「加到主畫面」。</p>';
    return h + '<p class="muted small">資料只存在這支手機。iPhone 沒加到主畫面的話，Safari 太久沒打開這個網站可能會清掉資料，所以建議加到主畫面，並定期匯出備份。</p></div>';
  }
  const CHECK = 'fl-check';
  const lastCheck = () => { try { return JSON.parse(localStorage.getItem(CHECK) || 'null'); } catch { return null; } };
  const when = t => { const d = new Date(t); return L.fmtYmd(t) + ' ' + L.fmtTime(t); };
  const checkText = c => !c ? '還沒檢查過' : when(c.at) + '・' + (c.fail ? '連不上網站，沒查到' : c.v !== VERSION ? '有新版 v' + c.v + (c.b ? '（' + c.b + ' 上架）' : '') : '已經是最新');
  const siteUrl = () => new URL('./', location.href).href;
  function settingsHtml() {
    const s = S.d.settings;
    let h = installHtml();
    h += '<div class="card"><h2>休息計時</h2><label class="f"><span>新加的動作預設休息</span><select id="set-rest">' + [0, 30, 60, 90, 120, 150, 180, 240, 300].map(o => '<option value="' + o + '"' + (o === s.rest ? ' selected' : '') + '>' + (o ? o + ' 秒' : '不計時') + '</option>').join('') + '</select></label><p class="muted small">訓練中每個動作也可以另外改。時間到會嗶一聲，Android 手機還會震動（iPhone 不支援網頁震動）。</p></div>';
    h += '<div class="card"><h2>資料備份</h2><p>目前有 ' + S.d.workouts.length + ' 次訓練、' + S.d.custom.length + ' 個自訂動作。</p><div class="row"><button class="btn grow" data-act="export">匯出備份</button><button class="btn grow" data-act="import">匯入備份</button></div><input type="file" id="import-file" accept=".json,application/json" class="hidden">'
      + '<p class="muted small">' + (s.lastExport ? '上次匯出：' + esc(when(s.lastExport)) + '。' : '還沒匯出過。') + '資料只存在這支手機，換手機或清除瀏覽器資料前要先匯出，再到新手機匯入。</p></div>';
    h += '<div class="card"><h2>版本與更新</h2><div class="kv"><span>目前版本</span><span>v' + VERSION + '</span><span>上架時間</span><span>' + esc(BUILT || '開發版，還沒上架') + '</span><span>上次檢查</span><span id="chk">' + esc(checkText(lastCheck())) + '</span></div>'
      + '<div class="row"><button class="btn" data-act="check-update">檢查更新</button><button class="btn primary" data-act="force-update">手動更新</button></div>'
      + '<p class="muted small">打開 App 時會自動檢查，有新版會在最上面出現「有新版，點這裡更新」。手動更新：有新版就馬上換；沒有新版也會重新下載網站檔案，畫面怪怪的或一直是舊版時可以按。</p></div>';
    h += '<div class="card"><h2>清除資料</h2><p class="muted small">把這支手機裡的訓練紀錄、改過的係數、自訂動作全部清掉。</p><button class="btn danger block" data-act="clear">清除所有資料</button></div>';
    return h + '<p class="muted small" style="text-align:center">健身記錄 v' + VERSION + (BUILT ? '・' + esc(BUILT) + ' 上架' : '') + '</p>';
  }
  function exportNow() {
    const o = S.exportData();
    const name = '健身記錄備份-' + L.fmtYmd(Date.now()) + '.json';
    const blob = new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' });
    const file = typeof File === 'function' ? new File([blob], name, { type: 'application/json' }) : null;
    const done = () => { S.d.settings.lastExport = Date.now(); S.save(); if (st.tab === 'settings') render(); };
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && isIOS()) {
      navigator.share({ files: [file], title: name }).then(done).catch(() => { });
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    done(); toast('已匯出 ' + name);
  }
  async function importText(text) {
    let o; try { o = JSON.parse(text); } catch { return ask('讀不到這個檔案', '請選健身記錄匯出的 .json 備份檔。', [{ l: '知道了', v: 0, c: 'primary' }]); }
    const msg = L.checkBackup(o); if (msg) return ask('不能匯入', msg, [{ l: '知道了', v: 0, c: 'primary' }]);
    const v = await ask('用備份取代現在的資料？', '備份檔裡有 ' + o.workouts.length + ' 次訓練。這支手機現在的 ' + S.d.workouts.length + ' 次訓練、改過的係數和自訂動作都會換成備份檔的內容。', [{ l: '取消', v: 0 }, { l: '取代', v: 1, c: 'danger' }]);
    if (!v) return;
    S.importData(o); stopRest(); render(); toast('已匯入備份');
  }
  async function clearAll() {
    const v = await ask('清除所有資料？', '訓練紀錄、改過的係數和自訂動作都會不見，救不回來。要保險的話先按「匯出備份」。', [{ l: '取消', v: 0, c: 'primary' }, { l: '全部清除', v: 1, c: 'danger' }]);
    if (!v) return;
    S.clearAll(); stopRest(); render(); toast('已清除');
  }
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
  document.addEventListener('click', async e => {
    const tab = e.target.closest('#tabs button'); if (tab) return go(tab.dataset.tab);
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const i = +b.dataset.i, j = +b.dataset.j, k = +b.dataset.k, id = b.dataset.id;
    switch (b.dataset.act) {
      case 'start': return startWorkout();
      case 'add-ex': return openPicker();
      case 'pick': closeSheet(); return addItem(id);
      case 'pk-m': st.pkM = b.dataset.m; $('#pk-chips').innerHTML = chipsHtml(st.pkM, 'pk-m'); $('#pk-list').innerHTML = exListHtml(st.pkQ, st.pkM, 'pick'); return;
      case 'close': return closeSheet();
      case 'set-done': ensureAudio(); return setDone(i, j);
      case 'set-add': S.d.active.items[i].sets.push({ w: '', r: '', done: false }); S.save(); return render();
      case 'set-del': S.d.active.items[i].sets.splice(j, 1); S.save(); return render();
      case 'item-menu': return itemMenu(i);
      case 'item-rest': return itemRest(i);
      case 'finish': return finish();
      case 'discard': return discard();
      case 'rest-minus': return moveRest(-15);
      case 'rest-plus': return moveRest(15);
      case 'rest-skip': stopRest(); return;
      case 'open-w': return openWorkout(id);
      case 'w-del': return delWorkout(id);
      case 'w-edit': return editWorkout(id);
      case 'lib-m': st.libM = b.dataset.m; $('#lib-chips').innerHTML = chipsHtml(st.libM, 'lib-m'); $('#lib-list').innerHTML = exListHtml(st.libQ, st.libM, 'edit-ex'); return;
      case 'edit-ex': return openExEdit(id);
      case 'new-ex': return openExEdit(null);
      case 'm-role': { const mu = st.edit.muscles[k], p = b.dataset.v === '1'; if (mu.p !== p) { if (L.num(mu.c) === (mu.p ? 1 : 0.5)) mu.c = p ? '1' : '0.5'; mu.p = p; st.dirty = true; } return drawExEdit(); }
      case 'm-add': { const used = new Set(st.edit.muscles.map(mu => mu.m)); const m = D.MUSCLES.find(x => !used.has(x.k)); if (!m) return; st.edit.muscles.push({ m: m.k, p: false, c: '0.5' }); st.dirty = true; return drawExEdit(); }
      case 'm-del': st.edit.muscles.splice(k, 1); st.dirty = true; return drawExEdit();
      case 'ex-cancel': return exCancel();
      case 'ex-save': return exSave();
      case 'ex-reset': if (await ask('恢復預設？', '這個動作的名稱、肌群和係數會回到內建的樣子，訓練量也會照預設重算。', [{ l: '取消', v: 0 }, { l: '恢復預設', v: 1, c: 'primary' }])) { S.resetEx(st.edit.id); closeSheet(); render(); toast('已恢復預設'); } return;
      case 'ex-del': {
        if (S.exUsed(st.edit.id)) return ask('不能刪除', '這個動作已經有訓練紀錄，刪掉的話那些紀錄會對不上。', [{ l: '知道了', v: 0, c: 'primary' }]);
        if (await ask('刪除這個自訂動作？', '', [{ l: '取消', v: 0 }, { l: '刪除', v: 1, c: 'danger' }])) { S.delCustom(st.edit.id); closeSheet(); render(); toast('已刪除'); }
        return;
      }
      case 'wk': st.week = L.addWeeks(st.week, +b.dataset.d); return render();
      case 'wk0': st.week = L.weekStart(Date.now()); return render();
      case 'install': if (installEv) { installEv.prompt(); installEv.userChoice.finally(() => { installEv = null; render(); }); } return;
      case 'export': return exportNow();
      case 'import': return $('#import-file').click();
      case 'clear': return clearAll();
      case 'check-update': { b.disabled = true; const c = await checkUpdate(); b.disabled = false; toast(c.fail ? '連不上網站，等一下再試' : c.v !== VERSION ? '有新版 v' + c.v + '，按「手動更新」就能換' : '已經是最新版'); return; }
      case 'force-update': return forceUpdate(b);
    }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.f && S.d.active) { const s = S.d.active.items[+t.dataset.i].sets[+t.dataset.j]; s[t.dataset.f] = t.value.trim(); S.save(); return; }
    if (t.id === 'pk-q') { st.pkQ = t.value; $('#pk-list').innerHTML = exListHtml(st.pkQ, st.pkM, 'pick'); return; }
    if (t.id === 'lib-q') { st.libQ = t.value; $('#lib-list').innerHTML = exListHtml(st.libQ, st.libM, 'edit-ex'); return; }
    if (st.edit) {
      if (t.id === 'ex-name') { st.edit.name = t.value; st.dirty = true; }
      if (t.dataset.mf === 'c') { st.edit.muscles[+t.dataset.k].c = t.value.trim(); st.dirty = true; }
    }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'set-rest') { S.d.settings.rest = +t.value; S.save(); toast('預設休息改成 ' + (+t.value ? t.value + ' 秒' : '不計時')); return; }
    if (t.id === 'import-file') { const f = t.files && t.files[0]; t.value = ''; if (f) f.text().then(importText); return; }
    if (st.edit) {
      if (t.id === 'ex-equip') { st.edit.equip = t.value; st.dirty = true; }
      if (t.dataset.mf === 'm') { st.edit.muscles[+t.dataset.k].m = t.value; st.dirty = true; }
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches && e.target.matches('.sets input')) { e.target.blur(); return; }
    if (e.key !== 'Escape') return;
    if (askDone) return askDone(askDone.first);
    if (sheetKind === 'ex') return exCancel();
    if (sheetKind) closeSheet();
  });
  window.addEventListener('hashchange', () => { const t = location.hash.slice(1); if (TITLES[t] && t !== st.tab) { st.tab = t; render(); } });
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; if (st.tab === 'settings') render(); });
  setInterval(tickElapsed, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { drawRest(); tickElapsed(); } });

  /* ---------- 開始 ---------- */
  const h0 = location.hash.slice(1); if (TITLES[h0]) st.tab = h0;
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
      // 視窗開著（正在改東西）就先不換，按上面那條才換；進行中的訓練存在手機，換版不會不見
      if (sheetEl()) { $('#update').style.display = 'block'; $('#update').onclick = () => location.reload(); return; }
      done = true; location.reload();
    });
  }
  window.__app = { st, VERSION, BUILT, importText, render, go };
})();
