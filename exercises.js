/* 內建動作庫（v0.1.0）：每個動作的主要肌群（p，係數預設 1）與次要肌群（s，係數預設 0.5）。
   使用者在「動作庫」改過的係數另外存在手機（store.js 的 ex），這裡只是預設值。
   kind：w＝用重量；bw＝徒手（重量欄填額外負重，沒有就留 0）。id 一旦上架就不要改，紀錄是用 id 對動作的。 */
(function (root) {
  const MUSCLES = [
    ['chest', '胸'], ['fdelt', '前三角'], ['sdelt', '側三角'], ['rdelt', '後三角'], ['lats', '背闊'],
    ['traps', '斜方'], ['lowback', '下背'], ['biceps', '二頭'], ['triceps', '三頭'], ['forearm', '前臂'],
    ['abs', '腹'], ['quads', '股四頭'], ['hams', '腿後'], ['glutes', '臀'], ['calves', '小腿']
  ].map(([k, n]) => ({ k, n }));
  // [id, 名稱, 器材, kind, 主要肌群, 次要肌群]
  const RAW = [
    ['bench', '槓鈴臥推', '槓鈴', 'w', 'chest', 'fdelt triceps'],
    ['incline-bench', '上斜槓鈴臥推', '槓鈴', 'w', 'chest', 'fdelt triceps'],
    ['decline-bench', '下斜槓鈴臥推', '槓鈴', 'w', 'chest', 'triceps'],
    ['db-bench', '啞鈴臥推', '啞鈴', 'w', 'chest', 'fdelt triceps'],
    ['incline-db-bench', '上斜啞鈴臥推', '啞鈴', 'w', 'chest', 'fdelt triceps'],
    ['db-fly', '啞鈴飛鳥', '啞鈴', 'w', 'chest', 'fdelt'],
    ['cable-fly', '繩索夾胸', '繩索', 'w', 'chest', 'fdelt'],
    ['machine-press', '機械胸推', '機械', 'w', 'chest', 'fdelt triceps'],
    ['pec-deck', '蝴蝶機夾胸', '機械', 'w', 'chest', ''],
    ['pushup', '伏地挺身', '徒手', 'bw', 'chest', 'fdelt triceps abs'],
    ['dips', '雙槓撐體', '徒手', 'bw', 'chest triceps', 'fdelt'],
    ['pullup', '引體向上', '徒手', 'bw', 'lats', 'biceps forearm'],
    ['lat-pulldown', '滑輪下拉', '繩索', 'w', 'lats', 'biceps'],
    ['barbell-row', '槓鈴划船', '槓鈴', 'w', 'lats', 'traps rdelt biceps lowback'],
    ['db-row', '啞鈴單臂划船', '啞鈴', 'w', 'lats', 'traps rdelt biceps'],
    ['cable-row', '坐姿繩索划船', '繩索', 'w', 'lats', 'traps rdelt biceps'],
    ['t-bar-row', 'T 槓划船', '槓鈴', 'w', 'lats', 'traps rdelt biceps'],
    ['straight-arm-pulldown', '直臂下拉', '繩索', 'w', 'lats', ''],
    ['deadlift', '硬舉', '槓鈴', 'w', 'glutes hams lowback', 'quads traps forearm'],
    ['shrug', '槓鈴聳肩', '槓鈴', 'w', 'traps', 'forearm'],
    ['back-ext', '背部伸展（山羊挺身）', '徒手', 'bw', 'lowback', 'glutes hams'],
    ['ohp', '槓鈴肩推', '槓鈴', 'w', 'fdelt', 'sdelt triceps'],
    ['db-shoulder-press', '啞鈴肩推', '啞鈴', 'w', 'fdelt', 'sdelt triceps'],
    ['machine-shoulder-press', '機械肩推', '機械', 'w', 'fdelt', 'sdelt triceps'],
    ['lateral-raise', '啞鈴側平舉', '啞鈴', 'w', 'sdelt', ''],
    ['cable-lateral-raise', '繩索側平舉', '繩索', 'w', 'sdelt', ''],
    ['front-raise', '啞鈴前平舉', '啞鈴', 'w', 'fdelt', ''],
    ['reverse-fly', '反向飛鳥', '啞鈴', 'w', 'rdelt', 'traps'],
    ['face-pull', '臉拉', '繩索', 'w', 'rdelt', 'traps'],
    ['upright-row', '直立划船', '槓鈴', 'w', 'sdelt', 'traps'],
    ['barbell-curl', '槓鈴彎舉', '槓鈴', 'w', 'biceps', 'forearm'],
    ['db-curl', '啞鈴彎舉', '啞鈴', 'w', 'biceps', 'forearm'],
    ['hammer-curl', '錘式彎舉', '啞鈴', 'w', 'biceps', 'forearm'],
    ['preacher-curl', '牧師椅彎舉', '槓鈴', 'w', 'biceps', ''],
    ['cable-curl', '繩索彎舉', '繩索', 'w', 'biceps', ''],
    ['pushdown', '三頭繩索下壓', '繩索', 'w', 'triceps', ''],
    ['skull-crusher', '仰臥三頭伸展', '槓鈴', 'w', 'triceps', ''],
    ['overhead-ext', '過頭三頭伸展', '啞鈴', 'w', 'triceps', ''],
    ['close-grip-bench', '窄握臥推', '槓鈴', 'w', 'triceps', 'chest fdelt'],
    ['wrist-curl', '腕彎舉', '啞鈴', 'w', 'forearm', ''],
    ['squat', '槓鈴深蹲', '槓鈴', 'w', 'quads glutes', 'hams lowback'],
    ['front-squat', '前蹲舉', '槓鈴', 'w', 'quads', 'glutes abs'],
    ['hack-squat', '哈克深蹲', '機械', 'w', 'quads', 'glutes'],
    ['leg-press', '腿推機', '機械', 'w', 'quads', 'glutes'],
    ['bulgarian-split-squat', '保加利亞分腿蹲', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['lunge', '弓箭步', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['leg-ext', '坐姿伸腿', '機械', 'w', 'quads', ''],
    ['rdl', '羅馬尼亞硬舉', '槓鈴', 'w', 'hams glutes', 'lowback'],
    ['lying-leg-curl', '俯臥腿彎舉', '機械', 'w', 'hams', ''],
    ['seated-leg-curl', '坐姿腿彎舉', '機械', 'w', 'hams', ''],
    ['hip-thrust', '臀推', '槓鈴', 'w', 'glutes', 'hams'],
    ['standing-calf', '站姿提踵', '機械', 'w', 'calves', ''],
    ['seated-calf', '坐姿提踵', '機械', 'w', 'calves', ''],
    ['crunch', '捲腹', '徒手', 'bw', 'abs', ''],
    ['cable-crunch', '繩索捲腹', '繩索', 'w', 'abs', ''],
    ['hanging-leg-raise', '懸垂舉腿', '徒手', 'bw', 'abs', 'forearm'],
    ['ab-wheel', '健腹輪', '徒手', 'bw', 'abs', '']
  ];
  const split = s => s ? s.split(' ') : [];
  const EXERCISES = RAW.map(([id, name, equip, kind, p, s]) => ({
    id, name, equip, kind,
    muscles: split(p).map(m => ({ m, p: true, c: 1 })).concat(split(s).map(m => ({ m, p: false, c: 0.5 })))
  }));
  const out = { MUSCLES, EXERCISES };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.FLData = out;
})(typeof window !== 'undefined' ? window : globalThis);
