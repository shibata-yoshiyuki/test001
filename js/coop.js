// ================================================================================================
// js/coop.js — 協力モード「塔・迷宮チャレンジ」（15階）
// co-op: the tower or the labyrinth of this room, 15 floors, treasures picked up inside, its own record, the debug start
// The floors themselves run on the story's tower code (story.js stepTower); this file holds what only co-op does.
// (loaded 14/17: may use anything from the files loaded before it)
// ================================================================================================

// ---- 決まりと記録 --------------------------------------------------
// 15階まで。ボスは TOWERS の coop の5体（3・6・9・12・15階）。強さは塔の2倍の階と同じ（1階＝1階、15階＝29階）
const COOP_TOP = 15;
const towerFe = f => mode === 'coop' ? 2 * f - 1 : f;
// 協力の最高記録（このブラウザ。ストーリーとは別で、塔と迷宮で1つ）
const COOP_KEY = 'dotwalk_coop_best';
function coopBest() { try { return Math.max(0, parseInt(localStorage.getItem(COOP_KEY), 10) || 0); } catch (e) { return 0; } }
// 各自：1つの階をクリアした（dbg：デバッグで始めた回は記録しない）
function onCoopFloor(k, f, dbg) {
  if (dbg) { toast(towerLabel(k) + f + '階クリア！（デバッグ中なので記録には残しません）'); return; }
  const best = coopBest() < f; if (best) { try { localStorage.setItem(COOP_KEY, String(f)); } catch (e) {} }
  toast(towerLabel(k) + f + '階クリア！' + (f >= COOP_TOP ? ' 15階をのりこえた！' : best ? ' 協力の最高記録！' : ''));
}
// 親：部屋を作るとき、天空の塔か深淵の迷宮か（ランダム。debug.html で選べる）
function coopPickTower() { const D = debugOpts(); return TOWERS[D.coopTower] ? D.coopTower : pickOne(['skyT', 'underT']); }

// ---- 進み方（親） ---------------------------------------------------
// 部屋ごとに天空の塔か深淵の迷宮（ランダム）。全員でのぼり、15階のボスをたおすとクリア。全滅すると秘宝もなくなって1階から。
// 秘宝は拾うもの：ボス（人数が多いと2〜4個）と大きな魔物（25%）が、みんなの持っていないものから落とす。記録はこのブラウザに（ストーリーとは別、塔と迷宮で1つ）
function stepCoop(now) {               // host, co-op only (SC = coopSc)
  const sc = coopSc, A = areaOf(sc), inside = [...stats.entries()];
  if (!inside.length) return;
  if (A.phase === 'over' || A.phase === 'win') { if (now >= A.until) coopRestart(sc, A, now); return; }
  if (A.phase === 'idle') { A.startAt = now; A.result = ''; }
  else if (!inside.some(([, st]) => !st.down)) { clearPlace(sc); A.phase = 'over'; A.until = now + 6000; A.rage = 0; return; }   // everyone is down: wiped out
  stepTower(sc, A, inside, now);
}
function coopWin(A, now) {             // the boss of the 15th floor is down
  A.phase = 'win'; A.until = now + 15000; A.rage = 0;
  const secs = Math.round((now - (A.startAt || now)) / 1000);
  const rows = [...stats.entries()].sort((a, b) => a[0] - b[0]).map(([sl, st]) => 'P' + sl + ' ' + nameOf(st) + ' ' + st.ko + '体');
  A.result = 'クリアタイム ' + Math.floor(secs / 60) + '分' + String(secs % 60).padStart(2, '0') + '秒 ／ 撃破数 ' + rows.join('・');
}
function coopRestart(sc, A, now) {     // back to the 1st floor: lives full, treasures gone, the count of beaten monsters back to 0
  clearPlace(sc); for (const pk of [...pickups.values()]) if (pk.sc === sc) pickups.delete(pk.id);
  for (const [sl, st] of stats) {
    st.ko = 0; st.life = lifeMaxOf(st); st.relic = '';
    if (st.prel && st.prel.size) { st.prel.clear(); const m = { t: 'prel', slot: sl, rs: [] }; if (!sendTo(sl, m)) onPickedRelics(m); }
    if (DEBUG.coopRelics) debugGiveRelics(sl);
  }
  for (const g of gone.values()) Object.assign(g.st, { ko: 0, prel: new Set(), relic: '', down: false, downUntil: 0, life: g.st.lm });   // (someone away now comes back to the new start too)
  reviveAll(now);
  Object.assign(A, { phase: 'idle', floor: 1, rage: 0, bossName: '', left: 0 });
}
// 親：協力で秘宝を落とす。だれも持っていない（少ない）ものから、ちがう種類を n 個。手の届く地面に
function coopDropRelics(e) {
  const A = areaOf(coopSc); if (e.boss && A.floor >= COOP_TOP) return [];   // the last boss: nothing more to climb
  const n = e.boss ? Math.min(4, 1 + Math.floor(stats.size / 2)) : Math.random() < .25 ? 1 : 0;
  const keys = Object.keys(RELICS), got = [];
  const count = k => [...stats.values()].filter(st => st.prel && st.prel.has(k)).length + [...pickups.values()].filter(p => p.w === 'relic_' + k).length;
  let at = { x: e.x, y: e.y };
  if (!canStand(at.x, at.y)) {                                   // a flying boss over a tree or the water: drop it where people can walk
    let found = null;
    for (let r = 8; r <= 160 && !found; r += 8) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r * .7; if (canStand(x, y)) { found = { x, y }; break; } }
    const p = alivePlayers()[0]; at = found || (p ? { x: p.x, y: p.y + 10 } : at);
  }
  for (let i = 0; i < n; i++) {
    const left = keys.filter(k => !got.includes(k)), lo = Math.min(...left.map(count)), k = pickOne(left.filter(q => count(q) === lo));
    got.push(k); dropAt('relic_' + k, at.x + (i - (n - 1) / 2) * 16, at.y + 4);
  }
  if (got.length) { const text = (ENEMY_TYPES[e.type].boss ? BOSS_NAMES[e.type] || 'ボス' : ENEMY_TYPES[e.type].name) + 'が' + got.map(k => RELICS[k].name).join('・') + 'を落とした！ 拾うとため攻撃が使える'; for (const [sl] of stats) sendNote(sl, text); }
  return got;
}

// ---- デバッグ（debug.html） -----------------------------------------
// 親：「始める階」「秘宝を全部持って始める」を、ゲームを始めたときに当てる
function coopApplyDebug(D) {
  const A = areaOf(coopSc), f = Math.max(1, Math.min(COOP_TOP, D.coopFloor | 0));
  A.startFloor = f; A.debug = f > 1 || !!D.coopRelics;
  if (D.coopRelics) for (const [sl] of stats) debugGiveRelics(sl);
  if (A.debug) toast('デバッグ：' + (PLACE_NAME[coopSc] || coopSc) + ' ' + f + '階から' + (D.coopRelics ? '・秘宝を全部持って' : '') + '（記録には残しません）');
}
// 親：デバッグ（debug.html）で「秘宝を全部持って始める」とき、その人に6つ全部わたす
function debugGiveRelics(sl) {
  const st = stats.get(sl); if (!st) return;
  st.prel = new Set(Object.keys(RELICS)); if (!st.relic) st.relic = 'fire';
  const m = { t: 'prel', slot: sl, rs: [...st.prel], re: st.relic }; if (!sendTo(sl, m)) onPickedRelics(m);
}
