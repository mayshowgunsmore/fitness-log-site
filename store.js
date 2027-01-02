/* 資料存在這台手機的瀏覽器（localStorage），不用登入。
   { app, v: 2, workouts: [已完成的訓練], active: 進行中或修改中的訓練, ex: {內建動作 id: 改過的設定}, custom: [自訂動作],
     routines: [菜單], folders: [資料夾], body: [身體數據], settings }
   一次訓練：{ id, start, end, title, note, routine: 菜單 id, items: [{ uid, ex, rest, note, sup: 超級組代號, sets: [組] }], editing?: 原本那筆的 id }
   一組：{ ty: n 一般／w 熱身／d 遞減／f 力竭, w 公斤, r 次數, sec 秒, km 公里, rpe, done }
   菜單：{ id, name, folder: 資料夾 id 或 '', note, items: [{ ex, rest, note, sup, sets: [{ ty, w, r, sec, km }] }] }
   身體數據：{ id, at, wt 體重, fat 體脂 %, waist 腰圍, chest 胸圍, arm 上臂, thigh 大腿, hip 臀圍 }（公分） */
(function (root) {
  const KEY = 'fl-data';
  const D = root.FLData, L = root.L;
  const blankSettings = () => ({ rest: 90, bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], rpe: false, theme: 'auto', hevyMap: {} });
  const blank = () => ({ app: 'fl-training', v: 2, workouts: [], active: null, ex: {}, custom: [], routines: [], folders: [], body: [], settings: blankSettings() });
  let d = blank(), saveErr = false;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => JSON.parse(JSON.stringify(o));
  function fill(o) {
    const x = Object.assign(blank(), o || {});
    x.settings = Object.assign(blankSettings(), x.settings || {});
    return L.migrate(x);
  }
  // 第一次打開放進內建入門菜單（刪掉之後不會再放回來）
  function seed() {
    if (d.settings.seeded) return;
    const fid = {};
    for (const [folder, name, items] of D.ROUTINES) {
      if (!fid[folder]) { fid[folder] = 'f-' + uid(); d.folders.push({ id: fid[folder], name: folder }); }
      d.routines.push({ id: 'r-' + uid(), name, folder: fid[folder], note: '', items: items.map(([ex, n, r, rest]) => {
        const e = D.EXERCISES.find(x => x.id === ex), t = e && e.kind === 't';
        return { ex, rest, note: '', sup: '', sets: Array.from({ length: n }, () => ({ ty: 'n', w: '', r: t ? '' : r, sec: t ? r : '', km: '' })) };
      }) });
    }
    d.settings.seeded = true;
  }
  function load() {
    try { d = fill(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { d = fill(null); }
    seed(); save();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(d)); saveErr = false; return true; } catch { saveErr = true; return false; }
  }
  const builtin = id => D.EXERCISES.find(e => e.id === id);
  function getEx(id) {
    const b = builtin(id);
    if (b) { const o = d.ex[id]; return Object.assign(clone(b), o ? clone(o) : {}, { builtin: true, changed: !!o }); }
    const c = d.custom.find(e => e.id === id);
    return c ? Object.assign({ kind: 'w', en: '' }, clone(c), { builtin: false }) : null;
  }
  function allEx() { return D.EXERCISES.map(e => getEx(e.id)).concat(d.custom.map(e => getEx(e.id))); }
  function saveEx(id, patch) {
    if (builtin(id)) d.ex[id] = Object.assign(d.ex[id] || {}, patch);
    else { const c = d.custom.find(e => e.id === id); if (!c) return; Object.assign(c, patch); }
    save();
  }
  function resetEx(id) { delete d.ex[id]; save(); }
  function addCustom(o) { const e = Object.assign({ id: 'c-' + uid(), equip: '其他', kind: 'w', en: '' }, o); d.custom.push(e); save(); return e.id; }
  function exUsed(id) {
    return d.workouts.some(w => w.items.some(i => i.ex === id)) || !!(d.active && d.active.items.some(i => i.ex === id)) || d.routines.some(r => r.items.some(i => i.ex === id));
  }
  function delCustom(id) { d.custom = d.custom.filter(e => e.id !== id); save(); }
  function exportData() { const o = clone(d); o.exportedAt = Date.now(); return o; }
  function importData(o) { d = fill(clone(o)); delete d.exportedAt; d.settings.seeded = true; save(); }
  function clearAll() { d = blank(); d.settings.seeded = true; save(); }
  load();
  root.Store = {
    get d() { return d; }, get saveErr() { return saveErr; },
    load, save, uid, clone, getEx, allEx, saveEx, resetEx, addCustom, exUsed, delCustom, exportData, importData, clearAll
  };
})(window);
