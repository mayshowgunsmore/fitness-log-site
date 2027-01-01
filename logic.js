/* 計算邏輯（不碰畫面，Node 也能跑測試）
   訓練量兩種：
   - 係數組數＝每一組已完成的組，對動作裡每個肌群加上它的係數（主要 1、次要 0.5，可改）
   - 係數負荷＝係數 × 重量 × 次數（徒手動作的重量是額外負重，沒填就算 0）
   算訓練量一律用「動作現在的係數」，改了係數，以前的週也會跟著重算。 */
(function (root) {
  const DAY = 864e5;
  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '.')); return isFinite(n) ? n : 0; };
  const round = (n, d = 2) => Math.round(n * Math.pow(10, d)) / Math.pow(10, d);
  // 一週從星期一 00:00（手機的時區）開始
  function weekStart(ts) {
    const d = new Date(ts); d.setHours(0, 0, 0, 0);
    const wd = (d.getDay() + 6) % 7; // 一＝0 … 日＝6
    d.setDate(d.getDate() - wd);
    return d.getTime();
  }
  function addWeeks(ws, n) { const d = new Date(ws); d.setDate(d.getDate() + 7 * n); return d.getTime(); }
  function doneSets(item) { return (item.sets || []).filter(s => s.done); }
  // 一次訓練或一堆訓練的各肌群訓練量：{ 肌群: { sets, load } }
  function volume(workouts, getEx) {
    const v = {};
    for (const w of workouts) for (const it of w.items || []) {
      const ex = getEx(it.ex); if (!ex) continue;
      for (const s of doneSets(it)) {
        const load = num(s.w) * num(s.r);
        for (const mu of ex.muscles) {
          const c = num(mu.c); if (!c) continue;
          const o = v[mu.m] || (v[mu.m] = { sets: 0, load: 0 });
          o.sets += c; o.load += c * load;
        }
      }
    }
    for (const k in v) { v[k].sets = round(v[k].sets); v[k].load = round(v[k].load, 1); }
    return v;
  }
  function weekWorkouts(workouts, ws) { const we = addWeeks(ws, 1); return workouts.filter(w => w.start >= ws && w.start < we); }
  function weekVolume(workouts, getEx, ws) { return volume(weekWorkouts(workouts, ws), getEx); }
  // 上次做這個動作的各組（給「上次」那欄與打勾時自動帶入）
  function previousSets(workouts, exId, beforeTs) {
    let best = null;
    for (const w of workouts) {
      if (beforeTs != null && w.start >= beforeTs) continue;
      const it = (w.items || []).find(i => i.ex === exId && doneSets(i).length);
      if (it && (!best || w.start > best.start)) best = { start: w.start, sets: doneSets(it) };
    }
    return best ? best.sets : [];
  }
  function countSets(w) { return (w.items || []).reduce((n, it) => n + doneSets(it).length, 0); }
  function totalLoad(w) { return (w.items || []).reduce((n, it) => n + doneSets(it).reduce((m, s) => m + num(s.w) * num(s.r), 0), 0); }
  function fmtDur(ms) {
    const m = Math.max(0, Math.round(ms / 6e4));
    return m < 60 ? m + ' 分' : Math.floor(m / 60) + ' 小時' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
  }
  function fmtClock(sec) { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
  function fmtNum(n) { return round(n, 1).toLocaleString('zh-TW'); }
  const WD = '日一二三四五六';
  function fmtDate(ts) { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）'; }
  function fmtYmd(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtTime(ts) { const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  // 檢查動作的肌群設定：至少一個、不重複、係數 0～5
  function checkMuscles(list, valid) {
    if (!list.length) return '至少要有一個肌群';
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
  const out = { DAY, num, round, weekStart, addWeeks, volume, weekWorkouts, weekVolume, previousSets, doneSets, countSets, totalLoad, fmtDur, fmtClock, fmtNum, fmtDate, fmtYmd, fmtTime, checkMuscles, checkBackup };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.L = out;
})(typeof window !== 'undefined' ? window : globalThis);
