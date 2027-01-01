/* 資料存在這台手機的瀏覽器（localStorage），不用登入。
   { app, v, workouts: [已完成的訓練], active: 進行中或修改中的訓練, ex: {內建動作 id: 改過的設定}, custom: [自訂動作], settings }
   一次訓練：{ id, start, end, items: [{ uid, ex: 動作 id, rest: 休息秒數, sets: [{ w 公斤, r 次數, done }] }], editing?: 原本那筆的 id } */
(function (root) {
  const KEY = 'fl-data';
  const D = root.FLData;
  const blank = () => ({ app: 'fl-training', v: 1, workouts: [], active: null, ex: {}, custom: [], settings: { rest: 90 } });
  let d = blank(), saveErr = false;
  function load() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null');
      d = Object.assign(blank(), o || {});
      d.settings = Object.assign(blank().settings, d.settings || {});
    } catch { d = blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(d)); saveErr = false; return true; } catch { saveErr = true; return false; }
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));
  const builtin = id => D.EXERCISES.find(e => e.id === id);
  function getEx(id) {
    const b = builtin(id);
    if (b) { const o = d.ex[id]; return Object.assign(clone(b), o ? clone(o) : {}, { builtin: true, changed: !!o }); }
    const c = d.custom.find(e => e.id === id);
    return c ? Object.assign(clone(c), { builtin: false }) : null;
  }
  function allEx() { return D.EXERCISES.map(e => getEx(e.id)).concat(d.custom.map(e => getEx(e.id))); }
  function saveEx(id, patch) {
    if (builtin(id)) d.ex[id] = Object.assign(d.ex[id] || {}, patch);
    else { const c = d.custom.find(e => e.id === id); if (!c) return; Object.assign(c, patch); }
    save();
  }
  function resetEx(id) { delete d.ex[id]; save(); }
  function addCustom(o) { const e = Object.assign({ id: 'c-' + uid(), equip: '自訂', kind: 'w' }, o); d.custom.push(e); save(); return e.id; }
  function exUsed(id) { return d.workouts.some(w => w.items.some(i => i.ex === id)) || !!(d.active && d.active.items.some(i => i.ex === id)); }
  function delCustom(id) { d.custom = d.custom.filter(e => e.id !== id); save(); }
  function exportData() { const o = clone(d); o.exportedAt = Date.now(); return o; }
  function importData(o) { d = Object.assign(blank(), clone(o)); delete d.exportedAt; d.settings = Object.assign(blank().settings, d.settings || {}); save(); }
  function clearAll() { d = blank(); save(); }
  load();
  root.Store = {
    get d() { return d; }, get saveErr() { return saveErr; },
    load, save, uid, clone, getEx, allEx, saveEx, resetEx, addCustom, exUsed, delCustom, exportData, importData, clearAll
  };
})(window);
