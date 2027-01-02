/* 內建動作庫（v0.2.0）：每個動作的主要肌群（係數預設 1）與次要肌群（係數預設 0.5）。
   使用者在「動作庫」改過的設定另外存在手機（store.js 的 ex），這裡只是預設值。
   kind（記錄方式）：
     w＝重量×次數；bw＝徒手×次數（重量欄填額外負重，可不填）；as＝輔助（重量欄填輔助的公斤數，負荷＝體重−輔助）；
     t＝計時（秒）；d＝距離（公里）＋時間。
   en 是英文名，照 Hevy 的叫法，方便搜尋和匯入 Hevy 匯出檔時對應。
   id 一旦上架就不要改，紀錄是用 id 對動作的。 */
(function (root) {
  const MUSCLES = [
    ['chest', '胸'], ['fdelt', '前三角'], ['sdelt', '側三角'], ['rdelt', '後三角'], ['lats', '背闊'],
    ['traps', '斜方'], ['lowback', '下背'], ['biceps', '二頭'], ['triceps', '三頭'], ['forearm', '前臂'],
    ['abs', '腹'], ['quads', '股四頭'], ['hams', '腿後'], ['glutes', '臀'], ['calves', '小腿']
  ].map(([k, n]) => ({ k, n }));
  const KINDS = { w: '重量×次數', bw: '徒手（可加重）', as: '輔助（減重）', t: '計時', d: '距離＋時間' };
  // [id, 名稱, 英文名, 器材, kind, 主要肌群, 次要肌群]
  const RAW = [
    // 胸
    ['bench', '槓鈴臥推', 'Bench Press (Barbell)', '槓鈴', 'w', 'chest', 'fdelt triceps'],
    ['incline-bench', '上斜槓鈴臥推', 'Incline Bench Press (Barbell)', '槓鈴', 'w', 'chest', 'fdelt triceps'],
    ['decline-bench', '下斜槓鈴臥推', 'Decline Bench Press (Barbell)', '槓鈴', 'w', 'chest', 'triceps'],
    ['smith-bench', '史密斯臥推', 'Bench Press (Smith Machine)', '機械', 'w', 'chest', 'fdelt triceps'],
    ['db-bench', '啞鈴臥推', 'Bench Press (Dumbbell)', '啞鈴', 'w', 'chest', 'fdelt triceps'],
    ['incline-db-bench', '上斜啞鈴臥推', 'Incline Bench Press (Dumbbell)', '啞鈴', 'w', 'chest', 'fdelt triceps'],
    ['db-fly', '啞鈴飛鳥', 'Chest Fly (Dumbbell)', '啞鈴', 'w', 'chest', 'fdelt'],
    ['cable-fly', '繩索夾胸', 'Cable Fly Crossovers', '繩索', 'w', 'chest', 'fdelt'],
    ['machine-press', '機械胸推', 'Chest Press (Machine)', '機械', 'w', 'chest', 'fdelt triceps'],
    ['incline-machine-press', '上斜機械胸推', 'Incline Chest Press (Machine)', '機械', 'w', 'chest', 'fdelt triceps'],
    ['pec-deck', '蝴蝶機夾胸', 'Butterfly (Pec Deck)', '機械', 'w', 'chest', ''],
    ['db-pullover', '啞鈴仰臥拉舉', 'Pullover (Dumbbell)', '啞鈴', 'w', 'chest lats', 'triceps'],
    ['pushup', '伏地挺身', 'Push Up', '徒手', 'bw', 'chest', 'fdelt triceps abs'],
    ['dips', '雙槓撐體', 'Chest Dip', '徒手', 'bw', 'chest triceps', 'fdelt'],
    ['assisted-dip', '輔助雙槓撐體', 'Chest Dip (Assisted)', '機械', 'as', 'chest triceps', 'fdelt'],
    // 背
    ['pullup', '引體向上', 'Pull Up', '徒手', 'bw', 'lats', 'biceps forearm'],
    ['chin-up', '反手引體向上', 'Chin Up', '徒手', 'bw', 'lats biceps', 'forearm'],
    ['assisted-pullup', '輔助引體向上', 'Pull Up (Assisted)', '機械', 'as', 'lats', 'biceps forearm'],
    ['inverted-row', '反式划船', 'Inverted Row', '徒手', 'bw', 'lats', 'traps rdelt biceps'],
    ['lat-pulldown', '滑輪下拉', 'Lat Pulldown (Cable)', '繩索', 'w', 'lats', 'biceps'],
    ['barbell-row', '槓鈴划船', 'Bent Over Row (Barbell)', '槓鈴', 'w', 'lats', 'traps rdelt biceps lowback'],
    ['pendlay-row', '潘德雷划船', 'Pendlay Row (Barbell)', '槓鈴', 'w', 'lats', 'traps rdelt biceps lowback'],
    ['db-row', '啞鈴單臂划船', 'Dumbbell Row', '啞鈴', 'w', 'lats', 'traps rdelt biceps'],
    ['chest-supported-row', '胸靠啞鈴划船', 'Chest Supported Incline Row (Dumbbell)', '啞鈴', 'w', 'lats', 'traps rdelt biceps'],
    ['cable-row', '坐姿繩索划船', 'Seated Cable Row - V Grip (Cable)', '繩索', 'w', 'lats', 'traps rdelt biceps'],
    ['machine-row', '機械划船', 'Seated Row (Machine)', '機械', 'w', 'lats', 'traps rdelt biceps'],
    ['t-bar-row', 'T 槓划船', 'T Bar Row', '槓鈴', 'w', 'lats', 'traps rdelt biceps'],
    ['straight-arm-pulldown', '直臂下拉', 'Straight Arm Lat Pulldown (Cable)', '繩索', 'w', 'lats', ''],
    ['deadlift', '硬舉', 'Deadlift (Barbell)', '槓鈴', 'w', 'glutes hams lowback', 'quads traps forearm'],
    ['sumo-deadlift', '相撲硬舉', 'Sumo Deadlift', '槓鈴', 'w', 'glutes quads', 'hams lowback traps forearm'],
    ['trap-bar-deadlift', '六角槓硬舉', 'Trap Bar Deadlift', '槓鈴', 'w', 'quads glutes', 'hams lowback traps forearm'],
    ['rack-pull', '架上硬舉', 'Rack Pull', '槓鈴', 'w', 'lowback glutes', 'traps hams forearm'],
    ['shrug', '槓鈴聳肩', 'Shrug (Barbell)', '槓鈴', 'w', 'traps', 'forearm'],
    ['db-shrug', '啞鈴聳肩', 'Shrug (Dumbbell)', '啞鈴', 'w', 'traps', 'forearm'],
    ['back-ext', '背部伸展（山羊挺身）', 'Back Extension (Hyperextension)', '徒手', 'bw', 'lowback', 'glutes hams'],
    ['good-morning', '早安運動', 'Good Morning (Barbell)', '槓鈴', 'w', 'hams lowback', 'glutes'],
    // 肩
    ['ohp', '槓鈴肩推', 'Overhead Press (Barbell)', '槓鈴', 'w', 'fdelt', 'sdelt triceps'],
    ['db-shoulder-press', '啞鈴肩推', 'Shoulder Press (Dumbbell)', '啞鈴', 'w', 'fdelt', 'sdelt triceps'],
    ['arnold-press', '阿諾肩推', 'Arnold Press (Dumbbell)', '啞鈴', 'w', 'fdelt', 'sdelt triceps'],
    ['machine-shoulder-press', '機械肩推', 'Shoulder Press (Machine Plates)', '機械', 'w', 'fdelt', 'sdelt triceps'],
    ['lateral-raise', '啞鈴側平舉', 'Lateral Raise (Dumbbell)', '啞鈴', 'w', 'sdelt', ''],
    ['cable-lateral-raise', '繩索側平舉', 'Lateral Raise (Cable)', '繩索', 'w', 'sdelt', ''],
    ['machine-lateral-raise', '機械側平舉', 'Lateral Raise (Machine)', '機械', 'w', 'sdelt', ''],
    ['front-raise', '啞鈴前平舉', 'Front Raise (Dumbbell)', '啞鈴', 'w', 'fdelt', ''],
    ['reverse-fly', '反向飛鳥', 'Rear Delt Reverse Fly (Dumbbell)', '啞鈴', 'w', 'rdelt', 'traps'],
    ['rear-delt-machine', '反向蝴蝶機', 'Rear Delt Reverse Fly (Machine)', '機械', 'w', 'rdelt', 'traps'],
    ['cable-rear-delt', '繩索反向飛鳥', 'Rear Delt Reverse Fly (Cable)', '繩索', 'w', 'rdelt', 'traps'],
    ['face-pull', '臉拉', 'Face Pull', '繩索', 'w', 'rdelt', 'traps'],
    ['upright-row', '直立划船', 'Upright Row (Barbell)', '槓鈴', 'w', 'sdelt', 'traps'],
    // 手臂
    ['barbell-curl', '槓鈴彎舉', 'Bicep Curl (Barbell)', '槓鈴', 'w', 'biceps', 'forearm'],
    ['ez-curl', 'EZ 槓彎舉', 'EZ Bar Biceps Curl', '槓鈴', 'w', 'biceps', 'forearm'],
    ['db-curl', '啞鈴彎舉', 'Bicep Curl (Dumbbell)', '啞鈴', 'w', 'biceps', 'forearm'],
    ['incline-db-curl', '上斜啞鈴彎舉', 'Seated Incline Curl (Dumbbell)', '啞鈴', 'w', 'biceps', ''],
    ['hammer-curl', '錘式彎舉', 'Hammer Curl (Dumbbell)', '啞鈴', 'w', 'biceps', 'forearm'],
    ['concentration-curl', '集中彎舉', 'Concentration Curl', '啞鈴', 'w', 'biceps', ''],
    ['preacher-curl', '牧師椅彎舉', 'Preacher Curl (Barbell)', '槓鈴', 'w', 'biceps', ''],
    ['cable-curl', '繩索彎舉', 'Bicep Curl (Cable)', '繩索', 'w', 'biceps', ''],
    ['reverse-curl', '反握彎舉', 'Reverse Curl (Barbell)', '槓鈴', 'w', 'forearm', 'biceps'],
    ['wrist-curl', '腕彎舉', 'Seated Wrist Curl (Dumbbell)', '啞鈴', 'w', 'forearm', ''],
    ['pushdown', '三頭繩索下壓', 'Triceps Pushdown', '繩索', 'w', 'triceps', ''],
    ['rope-pushdown', '三頭繩索下壓（繩子）', 'Triceps Rope Pushdown', '繩索', 'w', 'triceps', ''],
    ['skull-crusher', '仰臥三頭伸展', 'Skullcrusher (Barbell)', '槓鈴', 'w', 'triceps', ''],
    ['overhead-ext', '過頭三頭伸展', 'Triceps Extension (Dumbbell)', '啞鈴', 'w', 'triceps', ''],
    ['overhead-cable-ext', '繩索過頭三頭伸展', 'Overhead Triceps Extension (Cable)', '繩索', 'w', 'triceps', ''],
    ['triceps-kickback', '三頭後踢', 'Triceps Kickback (Dumbbell)', '啞鈴', 'w', 'triceps', ''],
    ['close-grip-bench', '窄握臥推', 'Bench Press - Close Grip (Barbell)', '槓鈴', 'w', 'triceps', 'chest fdelt'],
    ['bench-dip', '板凳撐體', 'Bench Dip', '徒手', 'bw', 'triceps', 'chest fdelt'],
    // 腿
    ['squat', '槓鈴深蹲', 'Squat (Barbell)', '槓鈴', 'w', 'quads glutes', 'hams lowback'],
    ['front-squat', '前蹲舉', 'Front Squat', '槓鈴', 'w', 'quads', 'glutes abs'],
    ['smith-squat', '史密斯深蹲', 'Squat (Smith Machine)', '機械', 'w', 'quads glutes', 'hams'],
    ['goblet-squat', '高腳杯深蹲', 'Goblet Squat', '啞鈴', 'w', 'quads glutes', 'abs'],
    ['hack-squat', '哈克深蹲', 'Hack Squat (Machine)', '機械', 'w', 'quads', 'glutes'],
    ['leg-press', '腿推機', 'Leg Press (Machine)', '機械', 'w', 'quads', 'glutes'],
    ['bulgarian-split-squat', '保加利亞分腿蹲', 'Bulgarian Split Squat', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['lunge', '弓箭步', 'Lunge (Dumbbell)', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['walking-lunge', '行走弓箭步', 'Walking Lunge (Dumbbell)', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['step-up', '登階', 'Step Up', '啞鈴', 'w', 'quads glutes', 'hams'],
    ['leg-ext', '坐姿伸腿', 'Leg Extension (Machine)', '機械', 'w', 'quads', ''],
    ['rdl', '羅馬尼亞硬舉', 'Romanian Deadlift (Barbell)', '槓鈴', 'w', 'hams glutes', 'lowback'],
    ['db-rdl', '啞鈴羅馬尼亞硬舉', 'Romanian Deadlift (Dumbbell)', '啞鈴', 'w', 'hams glutes', 'lowback'],
    ['lying-leg-curl', '俯臥腿彎舉', 'Lying Leg Curl (Machine)', '機械', 'w', 'hams', ''],
    ['seated-leg-curl', '坐姿腿彎舉', 'Seated Leg Curl (Machine)', '機械', 'w', 'hams', ''],
    ['hip-thrust', '臀推', 'Hip Thrust (Barbell)', '槓鈴', 'w', 'glutes', 'hams'],
    ['glute-bridge', '臀橋', 'Glute Bridge', '徒手', 'bw', 'glutes', 'hams'],
    ['hip-abduction', '髖外展機', 'Hip Abduction (Machine)', '機械', 'w', 'glutes', ''],
    ['kettlebell-swing', '壺鈴擺盪', 'Kettlebell Swing', '壺鈴', 'w', 'glutes hams', 'lowback'],
    ['standing-calf', '站姿提踵', 'Standing Calf Raise (Machine)', '機械', 'w', 'calves', ''],
    ['seated-calf', '坐姿提踵', 'Seated Calf Raise', '機械', 'w', 'calves', ''],
    ['single-leg-calf', '單腳提踵', 'Single Leg Standing Calf Raise', '徒手', 'bw', 'calves', ''],
    // 核心
    ['crunch', '捲腹', 'Crunch', '徒手', 'bw', 'abs', ''],
    ['decline-crunch', '下斜捲腹', 'Decline Crunch', '徒手', 'bw', 'abs', ''],
    ['cable-crunch', '繩索捲腹', 'Cable Crunch', '繩索', 'w', 'abs', ''],
    ['hanging-leg-raise', '懸垂舉腿', 'Hanging Leg Raise', '徒手', 'bw', 'abs', 'forearm'],
    ['hanging-knee-raise', '懸垂屈膝', 'Hanging Knee Raise', '徒手', 'bw', 'abs', 'forearm'],
    ['leg-raise', '仰臥抬腿', 'Lying Leg Raise', '徒手', 'bw', 'abs', ''],
    ['russian-twist', '俄羅斯轉體', 'Russian Twist (Weighted)', '徒手', 'bw', 'abs', ''],
    ['ab-wheel', '健腹輪', 'Ab Wheel', '徒手', 'bw', 'abs', ''],
    ['plank', '棒式', 'Plank', '徒手', 't', 'abs', ''],
    ['side-plank', '側棒式', 'Side Plank', '徒手', 't', 'abs', ''],
    ['dead-hang', '懸吊', 'Dead Hang', '徒手', 't', 'forearm', 'lats'],
    // 全身與有氧（有氧不算肌群訓練量，要算可以自己在動作庫加肌群）
    ['farmers-walk', '農夫走路', 'Farmers Walk', '啞鈴', 'w', 'forearm traps', 'abs'],
    ['burpee', '波比跳', 'Burpee', '徒手', 'bw', 'quads chest', 'abs'],
    ['jump-rope', '跳繩', 'Jump Rope', '有氧', 't', '', ''],
    ['stair', '爬梯機', 'Stair Machine', '有氧', 't', '', ''],
    ['treadmill', '跑步機', 'Treadmill', '有氧', 'd', '', ''],
    ['running', '跑步', 'Running', '有氧', 'd', '', ''],
    ['walking', '健走', 'Walking', '有氧', 'd', '', ''],
    ['cycling', '飛輪／腳踏車', 'Cycling', '有氧', 'd', '', ''],
    ['rowing-machine', '划船機', 'Rowing Machine', '有氧', 'd', '', ''],
    ['elliptical', '滑步機', 'Elliptical Trainer', '有氧', 'd', '', '']
  ];
  const split = s => s ? s.split(' ') : [];
  const EXERCISES = RAW.map(([id, name, en, equip, kind, p, s]) => ({
    id, name, en, equip, kind,
    muscles: split(p).map(m => ({ m, p: true, c: 1 })).concat(split(s).map(m => ({ m, p: false, c: 0.5 })))
  }));
  /* 內建入門菜單：第一次打開時放進「菜單」，使用者可以改或刪。
     [資料夾, 菜單名稱, [[動作 id, 組數, 目標次數（計時動作是秒數）, 休息秒數], …]] */
  const ROUTINES = [
    ['入門：推拉腿', '推（胸、肩、三頭）', [['bench', 3, 8, 120], ['incline-db-bench', 3, 10, 90], ['db-shoulder-press', 3, 10, 90], ['lateral-raise', 3, 12, 60], ['pushdown', 3, 12, 60]]],
    ['入門：推拉腿', '拉（背、二頭）', [['lat-pulldown', 3, 10, 90], ['barbell-row', 3, 8, 120], ['cable-row', 3, 10, 90], ['face-pull', 3, 15, 60], ['db-curl', 3, 12, 60]]],
    ['入門：推拉腿', '腿', [['squat', 3, 8, 150], ['rdl', 3, 10, 120], ['leg-press', 3, 12, 90], ['lying-leg-curl', 3, 12, 60], ['standing-calf', 3, 15, 60]]],
    ['入門：上下肢', '上肢', [['bench', 3, 8, 120], ['barbell-row', 3, 8, 120], ['db-shoulder-press', 3, 10, 90], ['lat-pulldown', 3, 10, 90], ['db-curl', 2, 12, 60], ['pushdown', 2, 12, 60]]],
    ['入門：上下肢', '下肢', [['squat', 3, 8, 150], ['rdl', 3, 10, 120], ['bulgarian-split-squat', 3, 10, 90], ['leg-ext', 3, 12, 60], ['seated-calf', 3, 15, 60], ['plank', 3, 45, 60]]],
    ['入門：全身', '全身', [['squat', 3, 8, 120], ['bench', 3, 8, 120], ['cable-row', 3, 10, 90], ['db-shoulder-press', 2, 10, 90], ['hip-thrust', 2, 10, 90], ['plank', 2, 45, 60]]]
  ];
  const out = { MUSCLES, KINDS, EXERCISES, ROUTINES };
  if (typeof module !== 'undefined' && module.exports) module.exports = out; else root.FLData = out;
})(typeof window !== 'undefined' ? window : globalThis);
