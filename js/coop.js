// ================================================================================================
// js/coop.js — 協力モード「島めぐり」（4つの島＋魔王の島。2026-12-07b に塔・迷宮チャレンジから作り直し）
// co-op: 5 islands in a row (4 picked at random from 7 kinds, then 魔王's island). On each: small fry → a mid-boss → the boss →
// stairs to the next island. Treasures drop from the bosses. Everyone down: back to the 1st island, treasures gone.
// The islands are made like the battle's (pvp.js setIsle), on the same place 'island'.
// (loaded 14/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   COOP_KINDS / COOP_FOES … 島の種類（7つから4つ＋魔王の島）と、島ごとの中ボス・ボスの番号
//   coopPace() … 敵の攻撃の間かく（1つ目の島 ×0.7、天空の島 ×0.6）
//   coopNewRun() … 1回の挑戦の島の並びを決める（前回と同じ順番・同じ最初の島にしない）
//   coopBuildMap() … 親：今の島を作って全員を並べる
//   stepCoop() … 親：雑魚 → 中ボス → ボス → 階段 → 次の島、全滅とクリア
//   coopDropRelics() … ボス・中ボスが秘宝を落とす。coopUI() … 上の表示とバナー（みんな）
//   coopStart() / coopApplyDebug() / debugGiveRelics() … debug.html からの始め方
// 【本人の決め（2026-12-21）】
//   ・島をこえてもライフは回復しない（ダウンした人が起き上がるだけ。coopBuildMap の reviveAll）
//   ・中ボスの硬さは元のまま（stepCoop の 'mobs' のところの mult）
//   ・協力でも嵐の高原の風・水の島の川で流される（render.js。版 2026-12-21b）
// ================================================================================================

// ---- 決まりと記録 --------------------------------------------------
const COOP_STAIRS_HOLD = 20000;                        // the stairs wait up to 20 s while a treasure someone can pick up still lies on the island
const COOP_TOP = 5;                                    // 4 islands + 魔王's island (10–15 minutes for the whole run)
// 敵の攻撃の間かく（1＝ふつう。小さいほど撃つ回数が少ない）。1つ目の島はやさしく、天空の島は弾が多いので少なく（2026-12-21）
const COOP_PACE_FIRST = .7, COOP_PACE_SKY = .6;
const coopPace = (stage, kind) => (stage <= 1 ? COOP_PACE_FIRST : 1) * (kind === 'sky' ? COOP_PACE_SKY : 1);
const COOP_KINDS = ['grass', 'lava', 'wind', 'ruin', 'water', 'sky', 'abyss'];   // the 4 first islands come from these (ISLE_KINDS)
const COOP_SIZES = [...COOP_SIZES_, [84, 63]];        // smaller than the battle's: 1–4 / 5–7 / 8–10 players (pvp.js lets setIsle take them)
const coopSizeFor = n => COOP_SIZES[n <= 4 ? 0 : n <= 7 ? 1 : 2];
// 島ごとの中ボスとボス（ENEMY_TYPES の番号）。魔王の島のボスは魔王
const COOP_FOES = {
  grass: { mid: [5, 6, 8],  boss: [0, 1, 2, 3, 9] },
  lava:  { mid: [5, 8],     boss: [10] },
  wind:  { mid: [6, 5],     boss: [12, 34] },
  ruin:  { mid: [7, 8],     boss: [13, 32] },
  water: { mid: [5, 7],     boss: [14, 37] },
  sky:   { mid: [23],       boss: [33, 24] },
  abyss: { mid: [30, 7],    boss: [36, 38, 31] },
  maou:  { mid: [5, 6, 7, 8, 23, 30], boss: [16] },
};
// 協力の記録（このブラウザ。best＝のりこえた島の数 0〜5、time＝いちばん速いクリアの秒数）
const COOP_KEY = 'dotwalk_coop_v2';
function coopRec() { try { const v = JSON.parse(localStorage.getItem(COOP_KEY) || 'null'); return { best: Math.max(0, Math.min(COOP_TOP, v && v.best | 0)), time: Math.max(0, v && v.time | 0) }; } catch (e) { return { best: 0, time: 0 }; } }
const mmss = s => Math.floor(s / 60) + '分' + String(s % 60).padStart(2, '0') + '秒';
// 各自：1つの島をのりこえた（secs：クリアしたときだけ、かかった秒数。dbg：デバッグで始めた回は記録しない）
function onCoopStage(d) {
  const f = Math.max(1, Math.min(COOP_TOP, d.f | 0)), secs = d.secs | 0;
  if (d.dbg) { toast(f + 'つ目の島をのりこえた！（デバッグ中なので記録には残しません）'); return; }
  const r = coopRec(), best = r.best < f, fast = f >= COOP_TOP && secs > 0 && (!r.time || secs < r.time);
  if (best || fast) { try { localStorage.setItem(COOP_KEY, JSON.stringify({ best: Math.max(r.best, f), time: fast ? secs : r.time })); } catch (e) {} }
  toast(f >= COOP_TOP ? '魔王の島をのりこえた！' + (fast ? ' いちばん速いクリア！' : '') : f + 'つ目の島をのりこえた！' + (best ? ' 協力の最高記録！' : ''));
}

// ---- 島を作る（親） ---------------------------------------------------
// 島の順番のための乱数（ブラウザの暗号用の乱数と時刻もまぜる）と、このブラウザで前に遊んだ順番（2026-12-21）
const COOP_ORDER_KEY = 'dotwalk_coop_order';
let coopMix = Date.now() % 1000003;
function coopRand() {
  let v = Math.random();
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); v += a[0] / 4294967296; } catch (e) {}
  coopMix = (coopMix * 48271 + (Date.now() % 65536)) % 2147483647; v += coopMix / 2147483647;
  return v % 1;
}
function coopLastOrder() { try { const v = JSON.parse(localStorage.getItem(COOP_ORDER_KEY) || '[]'); return Array.isArray(v) ? v.filter(k => COOP_KINDS.includes(k)) : []; } catch (e) { return []; } }
// 1回の挑戦の島の並び：7種類から4つ（ちがうもの）＋魔王の島。debug.html で最初の島の種類と、始める島を選べる
function coopNewRun(A, now) {
  const D = debugOpts(), last = coopLastOrder();
  let pool;
  for (let t = 0; t < 30; t++) {                                             // a new order each run: not the same as last time, nor the same 1st island
    pool = COOP_KINDS.slice();
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(coopRand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    if (!last.length || (pool[0] !== last[0] && pool.slice(0, COOP_TOP - 1).join() !== last.join())) break;
  }
  A.maps = pool.slice(0, COOP_TOP - 1).concat('maou');
  try { localStorage.setItem(COOP_ORDER_KEY, JSON.stringify(A.maps.slice(0, COOP_TOP - 1))); } catch (e) {}
  A.stage = Math.max(1, Math.min(COOP_TOP, A.startStage | 0 || 1));
  if (COOP_KINDS.includes(D.coopMap) && A.stage < COOP_TOP) {                 // debug: this kind for the first island played
    const i = A.maps.indexOf(D.coopMap); if (i >= 0) A.maps[i] = A.maps[A.stage - 1]; A.maps[A.stage - 1] = D.coopMap;
  }
  A.startAt = now; A.result = '';
  coopBuildMap(A, now);
}
// 親：今の島（A.stage）を作り、みんなを島のまん中に並べる（子は gameOut の isl で同じ島を作り、自分で並ぶ）
function coopBuildMap(A, now) {
  const [w, h] = coopSizeFor(stats.size || 1);
  clearPlace('island'); for (const pk of [...pickups.values()]) if (pk.sc === 'island') pickups.delete(pk.id);
  for (const [id, sh] of [...shots]) if (sh.sc === 'island') shots.delete(id);
  setIsle([w, h, A.maps[A.stage - 1], 1 + Math.floor(Math.random() * 2147483000), pickOne(SHAPE_KEYS)]);
  loadScene('island');
  const p = spawnPoint(me.slot); me.x = p.x; me.y = p.y;
  for (const rec of conns.values()) {
    const sp = spawnPoint(rec.slot), o = others.get(rec.conn.peer); rec.sp = sp;
    if (o) { o.x = o.dx = sp.x; o.y = o.dy = sp.y; }
  }
  Object.assign(A, { phase: 'intro', until: now + 3500, bossName: '', left: 0, stairs: null, vents: [], panels: [] });
  reviveAll(now);                      // 本人の決め（2026-12-21）：島をこえてもライフは回復しない。ダウンしている人が起き上がるだけ
}

// ---- 進み方（親） ---------------------------------------------------
// 島ごとに：雑魚の群れ（mobs）→ 中ボス（mid）→ ボス（boss）→ 階段（stairs）→ 次の島。5つ目（魔王の島）のボスを倒すとクリア。
// ダウンした人は、雑魚の群れ・中ボス・ボスのどれかを倒しきったときに起き上がる。全員ダウンで全滅：1つ目の島から、秘宝もなくなる
function stepCoop(now) {               // host, co-op only (SC = 'island')
  const A = areaOf('island'), inside = [...stats.entries()];
  if (!inside.length) return;
  if (A.phase === 'over' || A.phase === 'win') { if (now >= A.until) coopRestart(A, now); return; }
  if (A.phase === 'idle') { coopNewRun(A, now); return; }
  if (!inside.some(([, st]) => !st.down)) { clearPlace('island'); A.phase = 'over'; A.until = now + 6000; return; }   // everyone is down: wiped out
  const S = SCENES.island; if (S.vents) stepVents(A, now); if (S.panels) stepPanels(A, now);   // the island's traps
  const stage = A.stage, n = partyN(inside.length), F = COOP_FOES[A.maps[stage - 1]] || COOP_FOES.grass;
  const here = [...enemies.values()].filter(e => e.sc === 'island');
  const mobs = ISLE_KINDS[A.maps[stage - 1]].mobs, mobHp = 1 + .12 * (stage - 1), first = stage <= 1, sky = A.maps[stage - 1] === 'sky';
  const pace = coopPace(stage, A.maps[stage - 1]);
  for (const e of here) if (e.pace === undefined) { e.pace = pace; if (e.boss) e.haste = (e.baseHaste || 1) * pace; }   // everything on this island (summoned ones too)
  const trickle = (gap, most) => {                                        // a few small fry keep coming during the mid-boss and the boss
    if (now < (A.nextMob || 0)) return; A.nextMob = now + gap;
    if (here.filter(e => !e.boss && !ENEMY_TYPES[e.type].mid).length < most) spawnEnemy(pickOne(mobs), mobHp);
  };
  if (A.phase === 'intro' && now >= A.until) {                            // small fry first
    const need = (first ? 8 : 10 + 2 * stage) + Math.round(2 * (n - 1));   // (the 1st island: 8 instead of 12)
    A.mobQ = Array.from({ length: need }, () => pickOne(mobs)); A.cap = (first ? 2 : 3) + Math.round(n) + (first ? 0 : Math.min(stage, 3)) - (sky ? 1 : 0); A.nextMob = now; A.spawned = 0;
    A.phase = 'mobs';
  } else if (A.phase === 'mobs') {
    A.left = A.mobQ.length + here.length;
    if (!A.mobQ.length && !here.length) {                                  // all beaten: the mid-boss comes
      reviveAll(now);
      // 中ボス：3人以上なら2体。体力の倍率は人数と島の番号で上がる（本人の決め 2026-12-21：この硬さは元のまま）
      const k = 1 + (n >= 3 ? 1 : 0), mult = (1 + .5 * (n - 1)) / k * (1.5 + .25 * (stage - 1)), names = [];
      for (let i = 0; i < k; i++) { const e = spawnEnemy(pickOne(F.mid), mult); if (e) names.push(ENEMY_TYPES[e.type].name); }
      A.bossName = [...new Set(names)].join('・'); A.phase = 'mid'; A.nextMob = now + 4000;
      return;
    }
    if (A.mobQ.length && here.length < A.cap && now >= A.nextMob) { spawnEnemy(A.mobQ.shift(), mobHp); A.nextMob = now + (A.spawned++ < A.cap ? 250 : 900); }
  } else if (A.phase === 'mid') {
    A.left = here.filter(e => ENEMY_TYPES[e.type].mid).length;
    if (!A.left) {                                                         // the mid-boss is down: the boss
      clearPlace('island'); reviveAll(now);
      const last = stage >= COOP_TOP, bt = pickOne(F.boss), hp = (last ? 60 : first ? 20 : 26 + 6 * (stage - 1)) * (1 + .5 * (n - 1));   // (the 1st island's boss: 20)
      const e = spawnEnemy(bt, hp / BOSS_HP[bt], true, stage);
      if (e) { e.baseHaste = 1 + .04 * stage; e.pace = pace; e.haste = e.baseHaste * pace; }
      A.bossName = BOSS_NAMES[bt] || ENEMY_TYPES[bt].name; A.phase = 'boss'; A.nextMob = now + 5000;
      return;
    }
    trickle(first ? 5000 : 3500, (first ? 0 : 1) + Math.round(n));
  } else if (A.phase === 'boss') {
    const boss = here.find(e => e.boss);
    if (!boss) {                                                           // the boss is down
      const at = A.lastBoss || { x: WORLD_W / 2, y: WORLD_H / 2 };
      clearPlace('island'); reviveAll(now);
      for (const [sl] of inside) { const m = { t: 'cstage', f: stage, dbg: A.debug ? 1 : 0, secs: stage >= COOP_TOP ? Math.round((now - A.startAt) / 1000) : 0 }; if (!sendTo(sl, m)) onCoopStage(m); }
      if (stage >= COOP_TOP) { coopWin(A, now); return; }
      A.stairs = coopStairsSpot(at); A.stairsAt = now; A.holdNote = 0; A.phase = 'stairs';
      return;
    }
    A.lastBoss = { x: boss.x, y: boss.y };
    trickle(first ? 7000 : Math.max(2500, 6000 - stage * 500), first ? 1 + Math.round(n) : 2 + Math.round(n) + stage - (sky ? 1 : 0));
  } else if (A.phase === 'stairs') {                                       // someone steps on the stairs: everyone goes on
    if (alivePlayers().some(p => Math.hypot(p.x - A.stairs.x, (p.y - A.stairs.y) * 1.3) < 16)) {
      const wait = (A.stairsAt || 0) + COOP_STAIRS_HOLD - now;
      if (coopRelicsLeft() && wait > 0) {                                  // a treasure is still lying here: pick it up first (2026-12-21)
        if (now >= (A.holdNote || 0)) { A.holdNote = now + 4000; for (const [sl] of stats) sendNote(sl, 'まだ拾える秘宝が落ちています。拾ってから階段へ（あと' + Math.ceil(wait / 1000) + '秒で、拾わなくても進めます）'); }
      } else { A.phase = 'next'; A.until = now + 1200; }
    }
  } else if (A.phase === 'next' && now >= A.until) {
    A.stage++; coopBuildMap(A, now);
  }
}
// 親：階段の場所。ボスが倒れた所（秘宝・ケーキが落ちる所）から少しはなす。前は真上に出て、秘宝を拾いに行くと階段にのってしまっていた（2026-12-21）
function coopStairsSpot(at) {
  for (const r of [80, 100, 120, 60]) for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = at.x + Math.cos(a) * r, y = at.y + Math.sin(a) * r * .75;
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (x < 24 || y < 40 || x > WORLD_W - 24 || y > WORLD_H - 16 || !(reach[ty] && reach[ty][tx])) continue;
    if (canStandE(x, y, 10)) return { x, y };
  }
  return standableNear(at.x, at.y, 10) || randomLandSpot();
}
// 親：この島に、生きている仲間のだれかがまだ拾える秘宝が落ちているか
function coopRelicsLeft() {
  const ps = alivePlayers().map(p => stats.get(p.slot)).filter(Boolean);
  return [...pickups.values()].some(pk => pk.sc === 'island' && String(pk.w).startsWith('relic_') && ps.some(st => !(st.prel && st.prel.has(pk.w.slice(6)))));
}
function coopWin(A, now) {             // 魔王 is down: the run is cleared
  A.phase = 'win'; A.until = now + 15000; A.stairs = null;
  const secs = Math.round((now - (A.startAt || now)) / 1000);
  const rows = [...stats.entries()].sort((a, b) => a[0] - b[0]).map(([sl, st]) => 'P' + sl + ' ' + nameOf(st) + ' ' + st.ko + '体');
  A.result = 'クリアタイム ' + mmss(secs) + ' ／ 撃破数 ' + rows.join('・');
}
function coopRestart(A, now) {         // back to the 1st island: lives full, treasures gone, the count of beaten monsters back to 0
  clearPlace('island'); for (const pk of [...pickups.values()]) if (pk.sc === 'island') pickups.delete(pk.id);
  for (const [sl, st] of stats) {
    st.ko = 0; st.life = lifeMaxOf(st); st.relic = '';
    if (st.prel && st.prel.size) { st.prel.clear(); const m = { t: 'prel', slot: sl, rs: [] }; if (!sendTo(sl, m)) onPickedRelics(m); }
    if (DEBUG.coopRelics) debugGiveRelics(sl);
  }
  for (const g of gone.values()) Object.assign(g.st, { ko: 0, prel: new Set(), relic: '', down: false, downUntil: 0, life: g.st.lm });   // (someone away now comes back to the new start too)
  reviveAll(now);
  coopNewRun(A, now);
}
// 親：協力で秘宝を落とす。ボスは人数で1〜4個、中ボスは25%で1個（魔王は落とさない）。だれも持っていない（少ない）ものから、ちがう種類を。手の届く地面に
function coopDropRelics(e) {
  const A = areaOf('island'); if (e.boss && A.stage >= COOP_TOP) return [];   // 魔王: nothing more to go on to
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
// 協力の進み具合（親→子）。isl で子も同じ島を作る。sx・sy は階段
function coopOut() {
  const A = areaOf('island');
  return { m: 'coop', sc: 'island', isl: isleNow(), st: A.stage || 1, ph: A.phase, left: A.phase === 'mobs' || A.phase === 'mid' ? A.left | 0 : 0, bn: A.bossName || '', res: A.result || '',
    sx: A.stairs ? Math.round(A.stairs.x) : undefined, sy: A.stairs ? Math.round(A.stairs.y) : undefined };
}

// ---- 上の表示とバナー（みんな） ----------------------------------------
let coopStairs = null;                 // where the stairs are (drawn by render.js)
function coopUI(g) {
  coopStairs = g.ph === 'stairs' && g.sx !== undefined ? { x: +g.sx, y: +g.sy } : null;
  const st = Math.max(1, Math.min(COOP_TOP, g.st | 0)), r = coopRec(), last = st >= COOP_TOP;
  const chip = '協力　' + st + '/' + COOP_TOP + ' ' + isleName() +
    (g.ph === 'mobs' ? '　のこり ' + g.left + '体' : g.ph === 'mid' ? '　中ボス：' + g.bn : g.ph === 'boss' ? '　ボス：' + g.bn : g.ph === 'stairs' ? '　▶ 階段へ' : g.ph === 'win' ? '　クリア！' : g.ph === 'over' ? '　全滅' : '') +
    '　（' + (r.best >= COOP_TOP ? '協力 クリアずみ' + (r.time ? '・最速 ' + mmss(r.time) : '') : '協力の最高 ' + r.best + '/' + COOP_TOP) + '）';
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  if ($('boss-rage').textContent) { $('boss-rage').textContent = ''; $('bossbar').classList.remove('angry'); }   // (no anger meter in co-op)
  storyPh = g.ph;
  const key = 'coop:' + st + ':' + g.ph;
  if (key === lastUI) return;
  lastUI = key;
  const K = ISLE_KINDS[isleKind] || ISLE_KINDS.grass;
  if (g.ph === 'intro') { banner((last ? '最後の島' : st + 'つ目の島') + '　' + isleName() + '<small>' + K.msg + '<br>雑魚 → 中ボス → ボス。' + (last ? '魔王を倒せばクリア！' : 'ボスを倒すと階段が出る') + '</small>', 3400); }
  else if (g.ph === 'mobs') toast('魔物の群れを全部たおせ！（' + g.left + '体）');
  else if (g.ph === 'mid') { banner('中ボス<small>' + g.bn + 'があらわれた！</small>', 2200); sfx('boss'); }
  else if (g.ph === 'boss') { bossBanner(g.bn); if (last) say([{ n: '魔王', t: 'よくぞここまで来た。だが、ここで終わりだ！' }], null, true); }
  else if (g.ph === 'stairs') { banner('ボスをたおした！<small>落ちた秘宝を拾ってから、階段へ。だれかが階段にのると次の島へ</small>', 3200); sfx('clear'); }
  else if (g.ph === 'next') banner('次の島へ……', 1200);
  else if (g.ph === 'over') { banner('全滅……<small>' + st + 'つ目の島まで到達。秘宝もなくなり、1つ目の島から</small>', 5500); sfx('wipe'); }
  else if (g.ph === 'win') { banner('魔王をたおした！ 協力クリア！<small>' + (g.res || '') + '<br>15秒後に、もう一度1つ目の島から</small>', 9000); sfx('win'); }
}

// ---- デバッグ（debug.html） -----------------------------------------
// 親：ゲームを始めるとき（wait.js の startGame）。debug.html の「始める島」「最初の島の種類」を読んで、1回目の島を作る
function coopStart(now) {
  const A = areaOf('island'), D = debugOpts();
  A.startStage = Math.max(1, Math.min(COOP_TOP, D.coopStage | 0 || 1));
  A.debug = A.startStage > 1 || !!D.coopRelics || COOP_KINDS.includes(D.coopMap);
  coopNewRun(A, now);
}
// 親：「秘宝を全部持って始める」を当てて、デバッグで始めたことを知らせる（ゲームの画面になってから）
function coopApplyDebug(D) {
  const A = areaOf('island');
  if (D.coopRelics) for (const [sl] of stats) debugGiveRelics(sl);
  if (A.debug) toast('デバッグ：' + A.startStage + 'つ目の島から' + (COOP_KINDS.includes(D.coopMap) && A.startStage < COOP_TOP ? '（' + ISLE_KINDS[D.coopMap].name + '）' : '') + (D.coopRelics ? '・秘宝を全部持って' : '') + '（記録には残しません）');
}
// 親：デバッグ（debug.html）で「秘宝を全部持って始める」とき、その人に6つ全部わたす
function debugGiveRelics(sl) {
  const st = stats.get(sl); if (!st) return;
  st.prel = new Set(Object.keys(RELICS)); if (!st.relic) st.relic = 'fire';
  const m = { t: 'prel', slot: sl, rs: [...st.prel], re: st.relic }; if (!sendTo(sl, m)) onPickedRelics(m);
}
