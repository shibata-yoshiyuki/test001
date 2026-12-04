// ================================================================================================
// js/story.js — ストーリーの進み方：場所ごとの戦い・会話・移動・案内の矢印
// what happens in each place (waves / dungeon / boss room / tower), clears and wipe-outs, treasures, combos book,
// the top chip and banners, dialogs, talking to people, walking between places, the guide arrow
// (loaded 11/14: may use anything from the files loaded before it)
// ================================================================================================

// ---- 場所ごとの進行（親だけが動かす） ----------------------------
// each chapter place runs on its own: starts when someone walks in, resets when everyone has left
const AREAS = {};
// 場所ごとの進み具合（phase: idle→intro→fight/rest→boss→done など）
function areaOf(sc) { return AREAS[sc] || (AREAS[sc] = { phase: 'idle', inst: 0, visitors: new Set(), waveIdx: 0, queue: [], until: 0, nextSpawn: 0, bossName: '', emptySince: 0 }); }
// その場所の敵と敵の弾を消す
function clearPlace(sc) {
  for (const e of [...enemies.values()]) if (e.sc === sc) enemies.delete(e.id);
  for (const [id, sh] of [...shots]) if (sh.sc === sc && sh.slot === 0) shots.delete(id);
}
// 1つの場所を1回分進める。種類（AREA_KIND）ごとに：ダンジョン=敵がわき続ける / ボス部屋 / 塔・迷宮 / それ以外=WAVE→ボス
function stepAreas(now) {             // host, story
  for (const sc of AREA_PLACES) {
    const A = areaOf(sc);
    const inside = [...stats.entries()].filter(([, st]) => st.sc === sc);
    if (!inside.length) {
      if (A.phase !== 'idle') {
        if (!A.emptySince) A.emptySince = now;
        else if (now - A.emptySince > 5000) {
          clearPlace(sc); for (const pk of [...pickups.values()]) if (pk.sc === sc) pickups.delete(pk.id);
          A.phase = 'idle'; A.visitors = new Set(); A.queue = []; A.sw = new Set();
        }
      }
      continue;
    }
    A.emptySince = 0;
    withMap(sc, () => stepArea(sc, A, FIELD_CH[sc] || 0, inside, now));
  }
}
// 次のWAVEを始める
function startWaveA(A, ch, n, now) {
  const types = CH_WAVES[ch][A.waveIdx]; A.waveIdx++;
  const count = Math.round((3 + ch + A.waveIdx * 2) * (1 + 0.5 * (partyN(n) - 1)));
  A.queue = []; for (let i = 0; i < count; i++) A.queue.push({ type: pickOne(types), mult: A.tier || 1 });
  A.phase = 'fight'; A.nextSpawn = now; A.rush = true;
}
function creditClear(sc, A, ch, inside, now) {   // plan A: everybody here gets the clear
  A.phase = 'done'; A.peaceful = false; reviveAll(now);
  for (const [, st] of inside) if (!st.down) st.life = Math.min(lifeMaxOf(st), st.life + 1);
  // a treasure of the new story is shared by everyone in the room, wherever they are
  const who = ch >= 2 ? [...stats.entries()] : inside;
  for (const [sl, st] of who) {
    st.cleared = addCh(st.cleared, ch); st.own = addCh(st.own | 0, ch);
    const m = { t: 'sclear', ch }; if (!sendTo(sl, m)) onStoryClear(m);
  }
  shareRelics();   // everyone in the room may go on from here too (while they stay in the room)
}
function wipeOut(sc, A, inside, now) {   // wiped out: wake up in the village before this place
  const back = FIELD_BACK[sc] || START_SC, T = TOWERS[sc];
  if (T) setTimeout(() => shareInfo(T.info), 2500);   // the tower: now the townspeople tell you about the treasure
  for (const [sl, st] of inside) {
    st.down = false; st.downUntil = 0; st.life = lifeMaxOf(st); st.invUntil = now + 1500; st.sc = back; st.scLock = now + 2000;
    const o = otherBySlot(sl); if (o) o.sc = back;
    const m = { t: 'warp', sc: back, from: sc, msg: T ? '力尽きた……（' + (A.floor || 1) + '階）気がつくと' + PLACE_NAME[back] + 'にいた。町の人に話を聞いてみよう' : '全滅……気がつくと' + PLACE_NAME[back] + 'にいた' };
    if (!sendTo(sl, m)) setTimeout(() => onWarp(m), 0);
  }
  clearPlace(sc); A.phase = 'idle'; A.visitors = new Set(); A.queue = [];
}
// ボスの部屋：入口（出口）の反対側の、端のほうの場所（入ってきた人と重ならないように）
function bossSpot() {
  const ex = EXITS.find(e => e.ent) || EXITS[0];
  const [dx, dy] = { n: [0, 1], s: [0, -1], e: [-1, 0], w: [1, 0] }[ex ? ex.side : 's'] || [0, -1];   // away from the way in
  for (const f of [.62, .56, .5, .44, .38, .3, .2]) {
    const s = standableNear(WORLD_W / 2 + dx * WORLD_W / 2 * f, WORLD_H / 2 + dy * WORLD_H / 2 * f, 10);
    if (s && reach[Math.floor(s.y / TILE)] && reach[Math.floor(s.y / TILE)][Math.floor(s.x / TILE)]) return s;
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
}
// マップの中央あたりで、敵が立てて、歩いて行ける場所
function middleSpot() {
  for (let i = 0; i < 200; i++) {
    const x = WORLD_W * (.5 + (Math.random() - .5) * .5), y = WORLD_H * (.5 + (Math.random() - .5) * .5);
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE);
    if (reach[ty] && reach[ty][tx] && canStandE(x, y, 4)) return { x, y };
  }
  return null;                          // (spawnEnemy picks somewhere else)
}
// 新ストーリー：敵の強さ（その場にいる人の中で、いちばん多く持っている秘宝の数に合わせて強くなる）
function tierOf(inside) { return 1 + .35 * Math.max(0, ...inside.map(([, st]) => relicCount(st.cleared))); }
// 溶岩洞：足もとが赤く光って（1秒）、炎が噴き出す
function stepVents(A, now) {
  A.vents = A.vents || [];
  if (now >= (A.nextVent || 0)) {
    A.nextVent = now + 2600;
    for (const p of alivePlayers()) if (Math.random() < .7) {
      const x = p.x + (Math.random() - .5) * 70, y = p.y + (Math.random() - .5) * 46;
      if (walkable(x, y)) { A.vents.push({ x, y, t: now + 1000 }); sendBossFx('mark', x, y); }
    }
  }
  for (const v of A.vents) if (now >= v.t) {
    sendBossFx('boom', v.x, v.y);
    for (const p of alivePlayers()) if (Math.hypot(p.x - v.x, (p.y - v.y) * 1.4) < 26) damagePlayer(p.slot, p.x - v.x, p.y - v.y, 0, '', now);
  }
  A.vents = A.vents.filter(v => now < v.t);
}
// 雷の遺跡：床に黄色い線が光って（1.1秒）、電気が走る
function stepPanels(A, now) {
  A.panels = A.panels || [];
  if (now >= (A.nextPanel || 0)) {
    A.nextPanel = now + 3400;
    for (const p of alivePlayers()) {
      const tx = Math.floor(p.x / TILE) + Math.round((Math.random() - .5) * 2), ty = Math.floor((p.y - 4) / TILE) + Math.round((Math.random() - .5) * 2), across = Math.random() < .5;
      for (let i = -4; i <= 4; i++) {
        const x = (across ? tx + i : tx) * TILE + 8, y = (across ? ty : ty + i) * TILE + 8;
        if (walkable(x, y) && !A.panels.some(q => q.x === x && q.y === y)) { A.panels.push({ x, y, t: now + 1100 }); sendBossFx('tmark', x, y); }
      }
    }
  }
  for (const q of A.panels) if (now >= q.t) {
    sendBossFx('zap', q.x, q.y);
    for (const p of alivePlayers()) if (Math.abs(p.x - q.x) < 9 && Math.abs(p.y - 4 - q.y) < 9) damagePlayer(p.slot, 0, 1, 0, '', now);
  }
  A.panels = A.panels.filter(q => now < q.t);
}
// ---- 天空の塔・深淵の迷宮（クリア後） ---------------------------------
// 3階ごとにボス、ほかの階は雑魚の群れ。倒すと次の階へ（上の階ほど強い）。全滅すると町に戻り、秘宝の神殿の封印がとける
function stepTower(sc, A, inside, now) {
  const T = TOWERS[sc];
  if (A.phase === 'top') { if (now >= A.until) towerTop(sc, A, inside, now); return; }   // the 10th floor is beaten: back to the island
  if (A.phase === 'idle') { A.inst++; A.floor = Math.max(1, A.startFloor | 0); A.phase = 'intro';   // (startFloor: debug.html, co-op only)
    A.until = now + 3000; A.bossName = ''; A.rage = 0; }
  const fe = towerFe(A.floor || 1);                                      // how strong this floor is (co-op: 2 floors of the tower per floor)
  if (A.phase === 'intro' && now >= A.until && A.floor % BOSS_EVERY) {   // a floor of monsters: beat them all
    const f = fe, k = Math.floor(f / BOSS_EVERY), set = T.floors[k % T.floors.length], n = inside.length;
    const need = 8 + 2 * k + Math.round(2 * (partyN(n) - 1)), q = [];
    for (let i = 0; i < need; i++) q.push(pickOne(set.m));
    (set.e || []).forEach((t, i) => { q[Math.floor(need * (i + 1) / ((set.e.length) + 1))] = t; });   // the big ones come in the middle and near the end
    A.mobQ = q; A.need = need; A.spawned = 0; A.nextMob = now; A.cap = 3 + Math.round(partyN(n)) + Math.min(k, 5);
    A.phase = 'mobs'; A.bossName = '';
  } else if (A.phase === 'mobs') {
    const alive = [...enemies.values()].filter(e => e.sc === sc).length;
    A.left = A.mobQ.length + alive;
    if (!A.mobQ.length && !alive) {                                          // all beaten: the floor is cleared
      clearPlace(sc); reviveAll(now);
      for (const [sl] of inside) { const m = { t: 'tfloor', k: T.key, f: A.floor, dbg: A.debug ? 1 : 0 }; if (!sendTo(sl, m)) onTowerFloor(m); }
      A.phase = 'clear'; A.until = now + 3000;
      return;
    }
    if (A.mobQ.length && alive < A.cap && now >= A.nextMob) {
      const t = A.mobQ.shift(), mid = ENEMY_TYPES[t].mid;
      spawnEnemy(t, mid ? 1 + .05 * fe : 1 + .1 * fe);
      A.nextMob = now + (A.spawned++ < A.cap ? 250 : 900);
    }
  } else if (A.phase === 'intro' && now >= A.until) {                    // a boss floor (3, 6, 9 … 30)
    const f = fe, kb = Math.floor(A.floor / BOSS_EVERY), list = mode === 'coop' ? T.coop : T.bosses, bt = list[(kb - 1) % list.length];
    const k = mode === 'coop' ? 2 * kb - 1 : kb;                          // the k-th boss of the tower (1..10; co-op: 1, 3, 5, 7, 9)
    const mult = (1 + .5 * (partyN(inside.length) - 1)) * towerBossHp(k) / BOSS_HP[bt];   // the same toughness whatever the boss: an even climb
    const e = spawnEnemy(bt, mult, true, 6, bossSpot());
    if (e) { e.tower = true; e.baseHaste = 1 + .03 * f; e.haste = e.baseHaste; }   // ...but it gets angrier as time goes by
    A.rage = 0; A.rageNext = now + rageGap(f); A.darkCd = 0;
    A.bossName = BOSS_NAMES[bt] || ENEMY_TYPES[bt].name; A.phase = 'boss'; A.nextMinion = now + 5000;
  } else if (A.phase === 'boss') {
    const boss = [...enemies.values()].find(e => e.sc === sc && e.boss);
    if (!boss) {                                                            // the boss of this floor is down (no healing: heal yourselves)
      clearPlace(sc); reviveAll(now); A.rage = 0;
      for (const [sl] of inside) { const m = { t: 'tfloor', k: T.key, f: A.floor, dbg: A.debug ? 1 : 0 }; if (!sendTo(sl, m)) onTowerFloor(m); }
      if (mode === 'coop' && A.floor >= COOP_TOP) coopWin(A, now);         // co-op: the 15th floor is beaten
      else if (A.floor >= TOWER_TOP) { A.phase = 'top'; A.until = now + 7000; }   // the top: conquered
      else { A.phase = 'clear'; A.until = now + 3500; }
      return;
    }
    if (now >= A.rageNext && A.rage < RAGE_MAX) setRage(sc, A, boss, A.rage + 1, now);   // the anger grows
    if (now >= A.nextMinion) {                                              // its helpers keep coming (more when angry)
      A.nextMinion = now + Math.max(1800, 6000 - fe * 250 - A.rage * 600);
      const n = [...enemies.values()].filter(e => e.sc === sc && !e.boss).length;
      const fl = Math.min(fe, 18);                                   // (the helpers stop growing in number after 18F)
      if (n < 2 + Math.round(partyN(inside.length)) + Math.floor(fl / 3) + A.rage) for (let i = 0; i < 1 + Math.floor(fl / 6) + (A.rage >= RAGE_MAX ? 1 : 0); i++) spawnEnemy(pickOne(T.mobs), 1 + .1 * fe);
    }
  } else if (A.phase === 'clear' && now >= A.until) { A.floor++; A.phase = 'intro'; A.until = now + 1500; }
}
// 塔・迷宮の看板の前の挑戦者：あなたの最高到達階（自分の記録）でセリフが変わる
const RIVAL = {
  sky:   { me: 'おれ', at: n => n + '階', top: 'てっぺんの30階', best: 15, place: '天空の塔', h: '高さ', last: '光の竜王' },
  under: { me: 'オレ', at: n => '地下' + n + '階', top: 'いちばん底の地下30階', best: 12, place: '深淵の迷宮', h: '深さ', last: '深淵の主' },
};
function towerTalk(key) {
  const R = RIVAL[key], b = (save.tower && save.tower[key]) | 0, at = R.at;
  if (b <= 0) return [R.me + 'は' + R.place + 'の' + at(R.best) + 'まで行ったことがあるんだ。あんたはまだ挑んでないのか？', 'この看板には、あんたがどこまで行ったかが書かれるぜ。'];
  if (b < 5) return [at(b) + 'か。まだまだ入り口だな。' + R.me + 'は' + at(R.best) + 'まで行ったぜ。', 'ボスは時間がたつほど怒る。闇の秘宝で怒りをしずめるのがコツだ。'];
  if (b < 10) return [at(b) + '！ なかなかやるな。でも' + R.me + 'の' + at(R.best) + 'には、まだ遠いぜ。', '3階ごとにボスが待っている。いちばん上には' + R.last + 'がいるらしい……光の盾で守りながら戦うんだ。'];
  if (b < R.best) return [at(b) + 'まで来たか……' + R.me + 'の' + at(R.best) + 'まで、あと' + (R.best - b) + '階じゃないか。', '雷で時間をかせいで、黄昏で怒りを消す。それができれば、もっと行けるはずだ。'];
  if (b === R.best) return [at(b) + '……' + R.me + 'と同じところまで来たか！ ここから先は、' + R.me + 'も知らない世界だ。'];
  if (b < 20) return [at(b) + 'だって!? ' + R.me + 'の' + at(R.best) + 'をこえちまったのか……くやしいが、あんたの勝ちだ。', R.me + 'も負けていられない。また挑むとしよう。'];
  if (b < TOWER_TOP) return [at(b) + '……' + R.me + 'にはもう想像もつかない' + R.h + 'だ。', R.top + 'には、' + R.last + 'がいるらしい。あと' + (TOWER_TOP - b) + '階だ！'];
  return [R.top + 'を制覇したって!? あんたは' + R.place + 'の伝説だ！', '看板にも「制覇」と刻まれているぜ。' + R.me + 'も、いつかきっと……！'];
}
// 看板を「しらべる」
function readBoard(bd) {
  const R = RIVAL[bd.key], b = (save.tower && save.tower[bd.key]) | 0;
  say([{ n: '', t: '「' + R.place + '　' + (b >= TOWER_TOP ? '制覇！（' + R.at(TOWER_TOP) + '）' : b > 0 ? '最高到達 ' + R.at(b) : 'まだ記録がない') + '」と書かれている。' }]);
}
// 親：塔のボスの怒りの段階を変える（上がると速くなる。3段目から攻撃が2ダメージ、5段目は大暴れ）
function setRage(sc, A, boss, lv, now, why) {
  const up = lv > A.rage;
  A.rage = Math.max(0, Math.min(RAGE_MAX, lv)); A.rageNext = now + rageGap(towerFe(A.floor || 1));
  if (boss) boss.haste = Math.min(2.4, (boss.baseHaste || 1) + .15 * A.rage + (A.rage >= RAGE_MAX ? .3 : 0));
  if (boss) sendBossFx(up ? 'rageup' : 'ragedown', boss.x, boss.y, { c: A.rage, n: why || '' });
}
// 親：秘宝でボスの怒りをしずめる（闇：1段下げる・10秒に1回／雷：次の段階までの時間をのばす／黄昏：0にもどす）
function calmRage(e, how, now) {
  if (!e || !e.tower || !e.boss || !TOWERS[e.sc]) return;
  const A = areaOf(e.sc); if (A.phase !== 'boss') return;
  if (how === 'dark') { if (A.rage > 0 && now >= (A.darkCd || 0)) { A.darkCd = now + 10000; setRage(e.sc, A, e, A.rage - 1, now, 'dark'); } }
  else if (how === 'thunder') A.rageNext = Math.min(A.rageNext + 3000, now + rageGap(towerFe(A.floor || 1)));
  else if (how === 'twilight' && A.rage > 0) setRage(e.sc, A, e, 0, now, 'twilight');
}
// 親：10階のボスを倒した（制覇）。みんな島（町）にもどる。神殿の封印もとける
function towerTop(sc, A, inside, now) {
  const T = TOWERS[sc], back = T.back;
  setTimeout(() => shareInfo(T.info), 2500);
  for (const [sl, st] of inside) {
    st.down = false; st.downUntil = 0; st.invUntil = now + 1500; st.sc = back; st.scLock = now + 2000;
    const o = otherBySlot(sl); if (o) o.sc = back;
    const m = { t: 'warp', sc: back, from: sc, msg: T.name + 'を制覇した！ ' + PLACE_NAME[back] + 'にもどってきた' };
    if (!sendTo(sl, m)) setTimeout(() => onWarp(m), 0);
  }
  clearPlace(sc); A.phase = 'idle'; A.visitors = new Set(); A.queue = []; A.rage = 0;
}
// 塔・迷宮で1つの階をクリアした（自分のブラウザ：最高記録）
function onTowerFloor(d) {
  const k = d.k === 'under' ? 'under' : 'sky', f = d.f | 0;
  if (mode === 'coop') {                                          // co-op: its own record (the tower and the labyrinth together)
    if (d.dbg) { toast((k === 'sky' ? '天空の塔 ' : '深淵の迷宮 ') + f + '階クリア！（デバッグ中なので記録には残しません）'); return; }
    const best = coopBest() < f; if (best) { try { localStorage.setItem(COOP_KEY, String(f)); } catch (e) {} }
    toast((k === 'sky' ? '天空の塔 ' : '深淵の迷宮 ') + f + '階クリア！' + (f >= COOP_TOP ? ' 15階をのりこえた！' : best ? ' 協力の最高記録！' : ''));
    return;
  }
  save.tower = save.tower || {};
  const best = (save.tower[k] | 0) < f; if (best) { save.tower[k] = f; writeSave(); }
  toast((k === 'sky' ? '天空の塔 ' : '深淵の迷宮 ') + f + '階クリア！' + (f >= TOWER_TOP ? ' 制覇！' : best ? ' 最高記録！' : ''));
}
// ---- 協力モード：塔・迷宮チャレンジ（15階） ------------------------
// 部屋ごとに天空の塔か深淵の迷宮（ランダム）。全員でのぼり、15階のボスをたおすとクリア。全滅すると秘宝もなくなって1階から。
// 秘宝は拾うもの：ボス（人数が多いと2〜4個）と大きな魔物（25%）が、みんなの持っていないものから落とす。記録はこのブラウザに（ストーリーとは別、塔と迷宮で1つ）
// 合体技の威力に数える秘宝の数（炎・風・雷・水。ストーリーは記録、協力は拾ったもの）
function relicPow(st) { return mode === 'coop' ? ['fire', 'wind', 'thunder', 'water'].filter(k => st.prel && st.prel.has(k)).length : relicCount(st.cleared); }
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
    if (st.prel && st.prel.size) { st.prel.clear(); const m = { t: 'prel', slot: sl, rs: [] }; if (!sendTo(sl, m)) onPvpRelics(m); }
    if (DEBUG.coopRelics) debugGiveRelics(sl);
  }
  reviveAll(now);
  Object.assign(A, { phase: 'idle', floor: 1, rage: 0, bossName: '', left: 0 });
}
// 親：デバッグ（debug.html）で「秘宝を全部持って始める」とき、その人に6つ全部わたす
function debugGiveRelics(sl) {
  const st = stats.get(sl); if (!st) return;
  st.prel = new Set(Object.keys(RELICS)); if (!st.relic) st.relic = 'fire';
  const m = { t: 'prel', slot: sl, rs: [...st.prel], re: st.relic }; if (!sendTo(sl, m)) onPvpRelics(m);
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
    const left = keys.filter(k => !got.includes(k)), lo = Math.min(...left.map(count)), k = pickOne(left.filter(k => count(k) === lo));
    got.push(k); dropAt('relic_' + k, at.x + (i - (n - 1) / 2) * 16, at.y + 4);
  }
  if (got.length) { const text = (ENEMY_TYPES[e.type].boss ? BOSS_NAMES[e.type] || 'ボス' : ENEMY_TYPES[e.type].name) + 'が' + got.map(k => RELICS[k].name).join('・') + 'を落とした！ 拾うとため攻撃が使える'; for (const [sl] of stats) sendNote(sl, text); }
  return got;
}
function stepArea(sc, A, ch, inside, now) {
  const kind = AREA_KIND[sc] || 'waves';
  const fresh = ([, st]) => !hasCh(st.own === undefined ? st.cleared : st.own, ch);   // someone here has not beaten it in their own record
  const alive = inside.filter(([, st]) => !st.down);
  if (A.phase === 'over') { if (now >= A.until) wipeOut(sc, A, inside, now); return; }
  if (!['idle', 'done'].includes(A.phase) && !alive.length) { A.phase = 'over'; A.until = now + 4000; A.queue = []; clearPlace(sc); return; }
  if (kind !== 'waves')                           // no waves to wait for: a downed player gets up after a while
    for (const [, st] of inside) if (st.down && st.downUntil > now + 60000) st.downUntil = now + 8000;
  if (kind === 'maze') {                          // a dungeon: monsters keep coming on the way to the boss
    const types = SCENES[sc].mobs || [0, 1, 1];
    if (A.phase === 'idle') {
      A.phase = kind; A.inst++; A.nextSpawn = now + 1300;
      for (let i = 0; i < 5 + 2 * partyN(inside.length); i++) {   // monsters are already there, around the middle of the map
        const at = middleSpot(); spawnEnemy(pickOne(types), tierOf(inside), false, 0, at);
      }
    }
    if (now >= A.nextSpawn) {
      A.nextSpawn = now + 1300;
      if (mainLeft(sc) < 6 + 2 * partyN(inside.length)) spawnEnemy(pickOne(types), tierOf(inside));
    }
    if (SCENES[sc].vents) stepVents(A, now);
    if (SCENES[sc].panels) stepPanels(A, now);
    return;
  }
  if (kind === 'tower') { stepTower(sc, A, inside, now); return; }
  if (A.phase === 'idle') {
    A.inst++; A.waveIdx = 0; A.queue = []; A.bossName = ''; A.visitors = new Set(); A.tier = tierOf(inside);
    A.peaceful = !inside.some(fresh);                // everyone here has beaten it already: no attack, just passing through
    if (A.peaceful) A.phase = 'done'; else { A.phase = 'intro'; A.until = now + (kind === 'bossroom' ? 4000 : SCENES[sc].gateSpawn ? 2500 : 6000); }
  }
  if (A.phase === 'done' && A.peaceful && inside.some(fresh)) { A.peaceful = false; A.phase = 'intro'; A.until = now + 4000; }   // a newcomer: the enemies come back
  const spawnBoss = () => { const bt = CH_BOSS[ch]; const e = spawnEnemy(bt, (1 + 0.5 * (partyN(inside.length) - 1)) * tierOf(inside) * (ch >= 7 ? 1.3 : 1), true, ch, kind === 'bossroom' ? bossSpot() : null); if (e && ch >= 7) e.haste = 1.35; A.phase = 'boss'; A.bossName = BOSS_NAMES[bt]; };   // (the guardians after the story: stronger and quicker)
  if (A.phase === 'intro' && now >= A.until) { if (kind === 'bossroom') spawnBoss(); else startWaveA(A, ch, inside.length, now); }
  else if (A.phase === 'fight') {
    if (A.queue.length && now >= A.nextSpawn && enemiesIn(sc) < MAX_ALIVE) {
      const gates = SCENES[sc].gateSpawn ? EXITS.filter(ex => ex.ent) : [];
      if (gates.length) {                  // 城の広場: in through the gates (never in the middle). A wave starts with one at every gate at once
        const n = A.rush ? Math.min(gates.length, A.queue.length) : 1;
        for (let i = 0; i < n; i++) { const q = A.queue.shift(), g = A.rush ? gates[i] : pickOne(gates); spawnEnemy(q.type, q.mult, false, 0, g.ent); }
        A.rush = false; A.nextSpawn = now + 450;
      } else { const q = A.queue.shift(); spawnEnemy(q.type, q.mult); A.nextSpawn = now + 600; }
    }
    if (!A.queue.length && !mainLeft(sc)) {
      reviveAll(now);
      if (A.waveIdx < CH_WAVES[ch].length) { A.phase = 'rest'; A.until = now + 3000; }
      else spawnBoss();
    }
  } else if (A.phase === 'rest' && now >= A.until) startWaveA(A, ch, inside.length, now);
  else if (A.phase === 'boss' && !mainLeft(sc)) creditClear(sc, A, ch, inside, now);
  else if (A.phase === 'done') { if (!alive.length) reviveAll(now); }
}
// 章クリアを記録する（クリアした本人のブラウザ）
function onStoryClear(d) {
  const ch = d.ch | 0;
  save.cleared = clampCleared(addCh(save.cleared, ch));
  writeSave();
  for (const k in RELICS) if (RELICS[k].ch === ch) setRelic(k);   // a new treasure goes onto your weapon right away
  sfx(Object.values(RELICS).some(R => R.ch === ch) ? 'relic' : 'clear');
  if (ch >= 2 && ch <= 5 && relicCount(prog()) >= 4 && relicCount(prog() & ~(1 << (ch - 1))) < 4) {     // the fourth treasure: the bridge appears
    setTimeout(() => banner('4つの秘宝がそろった！<small>海に橋がかかった。城の広場の北東から、魔王の城へ渡れる</small>', 6000), 4500);
    if (curScene === 'k0') { const x = me.x, y = me.y; loadScene('k0'); me.x = x; me.y = y; }
  }
  if (ch >= 2 && ch <= 5 && relicCount(save.cleared) === 2 && !save.combos.length)   // the second treasure: combos are possible now
    afterTalk(() => setTimeout(() => banner('ヒント：合体技<small>仲間とちがう秘宝を付けて、近くでいっしょにため攻撃！<br>' + (save.gear.book ? '見つけた合体技は、右下の「合体技」ボタンで見られる' : '水の町の祠に、合体技を書きとめる図鑑があるらしい') + '</small>', 7000), 4500));
  if (ch === 7 || ch === 8)
    afterTalk(() => setTimeout(() => banner('ヒント：' + (ch === 7 ? '光' : '闇') + 'の合体技<small>' + (ch === 7 ? '光' : '闇') + 'の秘宝も、ほかの秘宝と合わせると新しい合体技になる</small>', 6000), 4500));
  toast('記録しました：' + chLabel(ch) + 'クリア！' + (ch < LAST_CH ? ' 新しい道の柵がひらいた' : ''));
}
// 部屋の進み具合：部屋にいる全員の「序章・秘宝・魔王・光・闇のクリア」を合わせたもの。同じ部屋にいる間だけ、自分の記録になくても
// その秘宝を使えたり、その先へ行けたりする（記録には残さない）。部屋を出ると 0 にもどる
let roomBits = 0;
// 使える・行ける判定に使う進み具合（自分の記録 ＋ 部屋の進み具合）
function prog() { return (save.cleared | 0) | roomBits; }
// 親：部屋の進み具合を計算して、みんなに配る（だれかが入ってきたとき・だれかがクリアしたとき）。抜けた人の分も部屋があるうちは残す
function shareRelics() {
  if (mode !== 'story') return;
  let all = roomBits; for (const [, st] of stats) all |= st.cleared | 0;
  all &= 255;
  for (const [, st] of stats) st.cleared = clampCleared((st.cleared | 0) | all);   // the host checks with this (treasures, fences)
  if (all === roomBits) return;
  const m = { t: 'rshare', b: all }; for (const [sl] of stats) if (!sendTo(sl, m)) onRelicShare(m);   // to everyone, wherever they are
}
// みんな：部屋の進み具合が届いた
function onRelicShare(d) {
  if (mode !== 'story') return;
  const before = prog(), had4 = relicCount(before) >= 4;
  roomBits = (d.b | 0) & 255;
  const now = prog(), add = now & ~before; if (!add) return;
  const got = Object.keys(RELICS).filter(k => add & (1 << (RELICS[k].ch - 1)));
  if (!me.relic && got.length) setRelic(got[0]);
  if (!had4 && relicCount(now) >= 4 && curScene === 'k0') { const x = me.x, y = me.y; loadScene('k0'); me.x = x; me.y = y; }   // the bridge appears
  const end = add & 32 ? 'クリア後の「空の島」「地下の古代都市」へも行ける（城の広場の階段から）' : '';
  const sub = [got.length ? got.map(k => RELICS[k].name).join('・') + ' を使える' : '', end].filter(Boolean).join('<br>');
  afterTalk(() => { if (sub) banner('この部屋にいる間、仲間の力を借りられる！<small>' + sub + '</small>', 5000); else toast('この部屋にいる間は、仲間と同じところまで行けます'); });
}
// ---- 合体技図鑑 ----------------------------------------------------
// 合体技を見た（同じ場所にいた人みんな）：はじめてなら図鑑に記録
function comboFound(key) {
  if (mode !== 'story' || !COMBOS[key]) return;
  save.combos = save.combos || [];
  if (save.combos.includes(key)) return;
  save.combos.push(key); writeSave();
  if (!save.gear.book) return;          // (remembered even before you have the book: it is all written there once you find it)
  setTimeout(() => toast('合体技図鑑に「' + COMBOS[key].name + '」が加わった！（' + save.combos.filter(k => COMBOS[k]).length + '／' + Object.keys(COMBOS).length + '）'), 2300);
  if (!$('cbook-panel').hidden) renderComboBook();
}
// 図鑑の中身（まだのものは「？？？」。組み合わせは見せて、ためすヒントにする）
const RELIC_CSS = { fire: '#e0612a', wind: '#2fae6e', thunder: '#f0c419', water: '#2d7fd6', light: '#f5e7a0', dark: '#6b3fd1' };
function renderComboBook() {
  const got = new Set(save.combos || []), keys = Object.keys(COMBOS);
  const chip = k => '<span class="cb-r" style="background:' + RELIC_CSS[k] + (k === 'light' ? ';color:#5a4a00' : '') + '">' + RELICS[k].short + '</span>';
  $('cbook-count').textContent = '見つけた合体技 ' + keys.filter(k => got.has(k)).length + '／' + keys.length;
  $('cbook-list').innerHTML = keys.map(k => {
    const C = COMBOS[k], [a, b] = k.split('+'), on = got.has(k);
    return '<li class="' + (on ? 'on' : '') + '"><span class="cb-pair">' + chip(a) + '<b>＋</b>' + chip(b) + '</span><span class="cb-name">' + (on ? C.name : '？？？') + '</span><span class="cb-text">' + (on ? C.text : 'まだ見ていない') + '</span></li>';
  }).join('');
}
function openComboBook(open) {
  const p = $('cbook-panel'); if (open === undefined) open = p.hidden;
  if (open) renderComboBook();
  p.hidden = !open;
}
$('cbook').addEventListener('click', () => { if (save.gear.book) openComboBook(); });
$('cbook-close').addEventListener('click', () => openComboBook(false));
addEventListener('keydown', e => { if (e.code === 'KeyC' && screen === 'play' && mode === 'story' && save.gear.book && !(e.target instanceof HTMLInputElement)) openComboBook(); if (e.code === 'Escape') openComboBook(false); });
// お話（会話）が終わってから fn をする（場所の名前の表示のあと、少なくとも1.8秒待つ。お話が続けて出ることがあるので、閉じてから0.8秒あけて確かめる）
function afterTalk(fn) {
  let quiet = 0;
  const check = () => { if (dlgOpen) quiet = 0; else if (++quiet >= 2) return fn(); setTimeout(check, 400); };
  setTimeout(check, 1800);
}
// 全滅してお城に戻されたとき
function onWarp(d) {
  goTo(d.sc, d.from);
  me.down = false; me.life = lifeMaxOf(me);
  if (d.msg) setTimeout(() => toast(String(d.msg)), 400);
}
function gameOutFor(sc) {             // what one player needs to know about the place they are in
  if (mode === 'coop') { const A = areaOf(coopSc); return { m: 'coop', sc: coopSc, tw: A.floor || 1, ph: A.phase, left: A.phase === 'mobs' ? A.left | 0 : 0, bn: A.bossName || '', rg: A.phase === 'boss' ? A.rage | 0 : -1, res: A.result || '' }; }
  if (mode !== 'story') return { ...gameOut(), sc: 'island' };
  if (TOWERS[sc]) { const A = areaOf(sc); return { m: 'story', sc, ch: 0, tw: A.floor || 1, ph: A.phase, w: A.floor || 1, nw: 0, left: A.phase === 'mobs' ? A.left | 0 : 0, bn: A.bossName || '', rg: A.phase === 'boss' ? A.rage | 0 : -1 }; }
  const ch = FIELD_CH[sc] || 0, A = ch ? areaOf(sc) : null;
  return { m: 'story', sc, ch, ph: A ? A.phase : AREA_KIND[sc] || 'safe', w: A ? A.waveIdx : 0, nw: ch ? CH_WAVES[ch].length : 0, left: A ? A.queue.length + mainLeft(sc) : 0, bn: A ? A.bossName : '',
    sw: SEALS[sc] ? [...(areaOf(sc).sw || [])] : undefined };   // a treasure detour: which stands are lit
}
function ensureScene(g) {           // co-op / battle: everybody is on the island
  if (isHost || !g.sc || mode === 'story') return;
  if (g.sc !== curScene) { loadScene(g.sc); const p = spawnPoint(me.slot); me.x = p.x; me.y = p.y; }
}

// ---- 上の表示とバナー --------------------------------------------
// 塔・迷宮の表示（何階か・ボス・自分の最高記録）
function towerUI(g) {
  const T = TOWERS[g.sc], coop = g.m === 'coop', best = coop ? coopBest() : (save.tower || {})[T.key] | 0, top = coop ? COOP_TOP : TOWER_TOP;
  const chip = (coop ? '協力　' : 'ストーリー　') + T.name + ' ' + g.tw + '階' + (coop ? '/' + top : '') +
    (g.ph === 'boss' ? '　ボス：' + g.bn : g.ph === 'mobs' ? '　のこり ' + g.left + '体' : g.ph === 'clear' ? '　クリア！' : g.ph === 'top' ? '　制覇！' : g.ph === 'win' ? '　のぼりきった！' : g.ph === 'over' ? '　全滅' : '') +
    '　（' + (coop ? (best >= top ? '協力 クリアずみ' : '協力の最高 ' + best + '階') : best >= top ? '制覇ずみ' : '最高 ' + best + '階') + '）';
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  storyPh = g.ph === 'clear' || g.ph === 'top' ? 'done' : g.ph;
  { const rg = g.rg | 0, txt = g.rg >= 0 ? '怒り ' + '●'.repeat(rg) + '○'.repeat(RAGE_MAX - rg) : '';   // the anger meter under the boss's life bar
    const el = $('boss-rage'); if (el.textContent !== txt) el.textContent = txt; $('bossbar').classList.toggle('angry', rg >= 3); }
  const key = g.sc + ':' + g.ph + ':' + g.tw;
  if (key === lastUI) return;
  const arrived = !lastUI.startsWith(g.sc + ':'); lastUI = key;
  if (arrived) { banner(T.name, 1800); toast(coop ? T.name + 'の' + COOP_TOP + '階をめざそう！ 3階ごとにボス。秘宝はボスや大きな魔物が落とす' : SCENES[g.sc].arriveMsg); }
  if (g.ph === 'intro') banner(g.tw + '階<small>' + (g.tw % BOSS_EVERY ? '魔物の群れが来る！' : 'ボスがやってくる！') + '</small>', 2200);
  else if (g.ph === 'mobs') toast(g.tw + '階：魔物の群れを全部たおせ！（' + g.left + '体）');
  else if (g.ph === 'boss') bossBanner(g.bn);
  else if (g.ph === 'clear') { banner(g.tw + '階 クリア！<small>' + (T.key === 'sky' ? '上' : '下') + 'の階へ……</small>', 3000); sfx('clear'); }
  else if (g.ph === 'over') { banner(coop ? '全滅……<small>' + g.tw + '階まで到達。秘宝もなくなり、もう一度1階から</small>' : '力尽きた……', coop ? 5500 : 3500); sfx('wipe'); }
  else if (g.ph === 'win') { banner(T.name + ' ' + top + '階 クリア！<small>' + (g.res || '') + '<br>15秒後に、もう一度1階から</small>', 9000); sfx('win'); }
  else if (g.ph === 'top') { banner(T.name + ' 制覇！<small>' + TOWER_TOP + '階の番人をたおした！ もうすぐ' + PLACE_NAME[T.back] + 'へもどる</small>', 6500); sfx('win'); }
}
// 上の表示（章・WAVE・次の目的地）、バナー、章の始まり・終わりの会話
function storyUI(g) {
  if (g.sc !== curScene) return;                     // old news from before we walked on
  sealSw = new Set(g.sw || []);
  const C = CH[g.ch], place = PLACE_NAME[g.sc] || '', goal = storyGoal();
  const chip = (!g.ch ? 'ストーリー　' + place : 'ストーリー　' + chLabel(g.ch) + ' ' + place +
    (g.ph === 'fight' ? '　WAVE ' + g.w + '/' + g.nw + '　残り ' + g.left : g.ph === 'boss' ? '　ボス戦：' + g.bn : g.ph === 'done' ? '　クリア！' : '')) +
    (goal === START_SC ? '　▶ 王様に話しかけよう' : goal && goal !== g.sc ? '　▶ 次の目的地：' + PLACE_NAME[goal] : !goal && hasCh(save.cleared, 6) ? '　★ 魔王を倒した！' : !goal && hasCh(prog(), 1) ? '　▶ ' + STORY_NEW.freeGoal : '');
  if (g.tw) return towerUI(g);
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  storyPh = g.ph;
  const key = g.sc + ':' + g.ph + ':' + g.w;
  if (key === lastUI) return;
  const arrived = !lastUI.startsWith(g.sc + ':');
  lastUI = key;
  if (!g.ch) {
    if (arrived) {
      banner(place, 1800);
      if (g.sc === START_SC && !save.talked) say(STORY_NEW.OPENING, () => { save.talked = true; writeSave(); toast('下の扉から城の広場へ出よう'); });   // the story begins
      else if (SCENES[g.sc] && SCENES[g.sc].village) toast('村の人に話しかけると、冒険のヒントが聞けるかも');
      else if (SCENES[g.sc] && SCENES[g.sc].arriveMsg) toast(SCENES[g.sc].arriveMsg);
      else if (AREA_KIND[g.sc] === 'maze') toast('敵がどんどんわいてくる。奥の出口を目指そう');
    }
    return;
  }
  if (arrived) {
    banner(chLabel(g.ch) + '<small>' + C.title + (g.ph === 'done' ? '（クリア済み）' : '') + '</small>', 3000);
    if (g.ph === 'idle' || g.ph === 'intro') say(C.intro);
    if (g.ph === 'done') return;
  }
  if (g.ph === 'intro') banner(chLabel(g.ch) + '<small>敵がやってくる！</small>', 2500);
  else if (g.ph === 'fight') banner('WAVE ' + g.w + ' / ' + g.nw, 1500);
  else if (g.ph === 'rest') { banner('WAVE ' + g.w + ' クリア！<small>次の敵が来る……</small>', 2500); sfx('clear'); }
  else if (g.ph === 'boss' && C) { bossBanner(g.bn); say([{ n: g.bn, t: C.bossLine }]); }
  else if (g.ph === 'done' && C && g.ch === 1) {   // the castle is saved: back to the king, who tells you about the treasures
    banner(chLabel(g.ch) + ' クリア！', 4000);
    say(C.outro, () => { goTo(START_SC, 'portal'); setTimeout(() => say(STORY_NEW.AFTER_DEFENSE, () => toast('下の扉から城の広場へ。東西南北の町で、秘宝のうわさを聞こう')), 900); });
  }
  else if (g.ph === 'done' && C) { banner(chLabel(g.ch) + ' クリア！', 4000); say(C.outro); }
  else if (g.ph === 'over') { banner('全滅……', 3500); sfx('wipe'); }
}
// 上の表示の更新（モードごと）
function updateGameUI(g) {
  ensureScene(g);
  if (g.m === 'story') { mode = 'story'; storyUI(g); return; }
  if (g.m === 'coop') { mode = 'coop'; if (TOWERS[g.sc]) towerUI(g); return; }   // co-op: the tower / labyrinth challenge
  mode = 'pvp';                         // battle: the first to knock others out PVP_WIN times wins
  if (!isHost && g.w) PVP_WIN = Math.max(3, Math.min(12, g.w | 0));
  const chip = '対戦　先に' + PVP_WIN + '回倒したら勝ち';
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  if (lastUI !== 'pvp') { lastUI = 'pvp'; banner('対戦スタート！<small>先に' + PVP_WIN + '回倒した人の勝ち<br>雑魚はアイテム、大きな魔物は秘宝を落とす</small>', 4500); }
}

// ---- 会話 --------------------------------------------------------
let dlgQueue = [], dlgOpen = false, dlgDone = null, dlgTyping = 0, dlgFull = '', interact = null, dlgAuto = 0;
function dlgWait() { clearTimeout(dlgAuto); dlgAuto = setTimeout(() => { if (dlgOpen) nextLine(); }, 1600 + dlgFull.length * 90); }   // read time, then the next line
// 会話を出す（lines: [{n:名前, t:文}]、onDone: 終わったら）。文は自動で進む
function say(lines, onDone) {
  if (!lines || !lines.length) return;
  dlgQueue = lines.slice(); dlgDone = onDone || null; dlgOpen = true; $('dialog').hidden = false; nextLine(true);
}
// 会話の次の文へ（文字が出ている途中なら全部出す）
function nextLine(first) {
  clearTimeout(dlgAuto);
  if (!first && dlgTyping) { clearInterval(dlgTyping); dlgTyping = 0; $('dlg-text').textContent = dlgFull; dlgWait(); return; }
  const l = dlgQueue.shift();
  if (!l) { dlgOpen = false; $('dialog').hidden = true; const f = dlgDone; dlgDone = null; if (f) f(); return; }
  if (dlgTyping) clearInterval(dlgTyping);
  $('dlg-name').textContent = l.n || ''; dlgFull = l.t; $('dlg-text').textContent = ''; sfx('talk');
  let i = 0;
  dlgTyping = setInterval(() => { i += 2; $('dlg-text').textContent = dlgFull.slice(0, i); if (i >= dlgFull.length) { clearInterval(dlgTyping); dlgTyping = 0; dlgWait(); } }, 28);
}
$('dialog').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); nextLine(); });

// ---- 話しかける --------------------------------------------------
// 「はなす」「しらべる」を押したとき（王様・町の人・階段・町の祠）
function doInteract() {
  if (interact !== 'talk' || !talkTo) return;
  if (talkTo && talkTo.door && talkTo.door.shrine) {   // a town's shrine: open when both stands are lit
    const d = talkTo.door;
    if (!SEALS[curScene] || !DOORS.includes(d)) return;   // (just walked to another place: this shrine is not here any more)
    if (!sealOpen()) say([{ n: '', t: SEALS[curScene].hint }]);
    else if (save.gear[d.gear]) say([{ n: '', t: d.name + 'の中の台は、もう空っぽだ。' }]);
    else say([{ n: '', t: d.name + 'の扉が開いている。中の台に、何かがしまってある……' }], () => claimGear(d.gear, d.x, d.y - 10));
    return;
  }
  if (talkTo && talkTo.door && talkTo.door.look === 'royal') {   // お城の王家の間への扉：魔王を倒すと開く
    const d = talkTo.door;
    if (d.lock && !hasCh(prog(), d.lock)) say([{ n: '', t: '金のふちどりの重い扉に、鎖と錠前がかかっている。魔王を倒した勇者にだけ開かれるらしい……' }]);
    else say([{ n: '', t: '王家の間への扉が開いている……' }, { n: '', t: '中へ入っていく！' }], () => goTo(d.to, curScene));
    return;
  }
  if (talkTo && talkTo.door) {         // a way down (雷の町の時計塔): you can always go, hearing about it only makes it easy to find
    const d = talkTo.door, known = infoKnown(d.info);
    const LOOK = { sky: ['雲の階段が、空の上へ続いている……', '階段をのぼっていく！'], under: ['古い石の階段が、地の底へ続いている……', '階段をおりていく！'],
                   skydown: ['雲の階段が、地上へ続いている……', '階段をおりていく！'], underup: ['石の階段が、地上へ続いている……', '階段をのぼっていく！'] }[d.look];
    say(LOOK ? LOOK.map(t => ({ n: '', t })) :
        [{ n: '', t: known ? d.name + 'の扉の奥に、地下の遺跡へ続く階段がある……' : '古い' + d.name + 'だ。扉のすき間から、ビリビリと音がする……下に何かあるようだ。' },
         { n: '', t: '階段をおりていく！' }], () => goTo(d.to, curScene));
    return;
  }
  if (talkTo && talkTo.board) { readBoard(talkTo.board); return; }
  if (talkTo === 'king') {
    say(kingLines(prog()));
    if (!save.talked) { save.talked = true; writeSave(); }
  } else {
    const who = talkTo;
    const lines = who.dyn ? who.dyn()                                                          // words that follow your record (the tower challengers)
      : who.attack && !hasCh(prog(), 1) ? who.attack   // the castle under attack: other words
      : who.after && infoKnown(who.afterInfo) ? who.after : who.lines;                       // after the tower: where the treasure is
    say(lines.map(t => ({ n: who.n, t })), who.info ? () => learnInfo(who.info) : null);
  }
}
// ---- 町の人から聞いたこと（隠れた入口） ----------------------------
// 聞いたことは部屋のみんなで共有（親が全員に知らせる）。聞いた人のブラウザに記録が残る
const roomInfo = new Set();          // what someone in this room has heard
function infoKnown(k) { return !k || save.info.includes(k) || roomInfo.has(k); }
function learnInfo(k) {
  if (isHost) shareInfo(k);
  else { onInfo({ k }); if (hostConn && hostConn.open) hostConn.send({ t: 'info', k }); }
}
function shareInfo(k) {              // host: tell everyone
  if (!INFO_TEXT[k]) return;
  for (const { conn } of conns.values()) if (conn.open) conn.send({ t: 'info', k });
  onInfo({ k });
}
function onInfo(d) {
  const k = String(d.k || ''); if (!INFO_TEXT[k]) return;
  roomInfo.add(k);
  if (!save.info.includes(k)) { save.info.push(k); writeSave(); toast(INFO_TEXT[k]); }
}

// ---- 移動と案内（矢印） ------------------------------------------
let talkTo = null, exitCool = 0, lockMsgAt = 0;
// 戦う場所か（章の場所・ダンジョン・塔）
function fightPlace() { return !!FIELD_CH[curScene] || !!AREA_KIND[curScene]; }
function safePlace() { return !fightPlace() || (SCENES[curScene].village && storyPh === 'done'); }   // a saved town is safe again
// the guide: which place to head for next (shown in the top chip everywhere), and which exit the yellow arrow on 城の広場 points to
function storyGoal() {
  if (!save.talked) return START_SC;
  const c = prog(); return !hasCh(c, 1) ? CH_PLACE[1] : relicCount(c) >= 4 && !hasCh(c, 6) ? CH_PLACE[6] : '';   // the four lands in any order, then the demon castle
}
// 次の目的地へ行くには、どの場所に進めばよいか
function nextHop(goal) {
  if (!goal || goal === curScene) return '';
  const edges = sc => (LINKS[sc] || []).map(l => l[1]).concat(sc === 'k0' && bridgeOpen() ? ['dc'] : []);
  const prev = { [curScene]: null }, q = [curScene];
  while (q.length) { const a = q.shift(); if (a === goal) break; for (const b of edges(a)) if (!(b in prev)) { prev[b] = a; q.push(b); } }
  if (!(goal in prev)) return '';
  let n = goal; while (prev[n] !== curScene) n = prev[n];
  return n;
}
function guideTarget() {             // the arrow only shows on the crossroads (城の広場)
  if (mode !== 'story' || curScene !== HUB) return null;
  const goal = storyGoal();
  const hop = nextHop(goal); if (!hop) return null;
  const ex = EXITS.find(e => e.to === hop); return ex ? { x: (ex.x0 + ex.x1) / 2, y: (ex.y0 + ex.y1) / 2 } : null;
}
// walk into another place (everyone's own browser does this for itself)
function goTo(sc, from) {
  loadScene(sc);
  const p = (ENTS && ENTS[from]) || spawnPoint(me.slot);
  me.x = p.x + (me.slot - 2.5) * 6; me.y = p.y;
  if (!canStand(me.x, me.y)) { me.x = p.x; me.y = p.y; }
  me.held.clear(); stick = null; lastUI = ''; storyPh = ''; $('boss-rage').textContent = '';
  if (isHost) { const st = stats.get(me.slot); if (st) st.sc = sc; }
  exitCool = performance.now() + 500;
  renderList();
  if (from === 'portal4') say(ENDING, showTheEnd);
}
// ---- THE END（エンディングのあとの終わりの画面とエンドロール） ----------------
function showTheEnd() {
  const el = $('theend'), roll = $('te-roll'); sfx('win');
  el.querySelector('.te-big').textContent = 'THE END'; $('te-close').textContent = '冒険を続ける'; delete el.dataset.pvp;
  $('te-title').textContent = 'ドット王国 〜四つの秘宝〜';
  const party = [me, ...others.values()].sort((a, b) => a.slot - b.slot).map(p => nameOf(p) + (cleanName(p.nm) ? '（' + (CHARS[p.c] || CHARS[0])[1] + '）' : ''));
  const line = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; return p; };
  roll.replaceChildren(
    line('ともに戦った仲間', 'te-h'), ...party.map(n => line(n)),
    line('4つの秘宝', 'te-h'), (() => { const p = document.createElement('p'); p.className = 'te-relics';
      for (const [t, c] of [['炎', '#ff8a3a'], ['風', '#4fd08a'], ['雷', '#ffd84a'], ['水', '#5aa8ff']]) { const s = document.createElement('span'); s.textContent = t; s.style.color = c; p.append(s); } return p; })(),
    line('遊んでくれて、ありがとう！', 'te-h'),
    line('冒険はこれからも続けられます。'),
    line('クリア後のお楽しみ：空の島と、地下の古代都市'));
  [...roll.children].forEach((p, i) => { p.style.animationDelay = (1.4 + i * .25).toFixed(2) + 's'; });   // the roll comes in line by line
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
}
$('te-close').addEventListener('click', () => { if ($('theend').dataset.pvp) { endRoom(''); return; } $('theend').hidden = true; toast('冒険を続けよう！'); });
// 出口に入ったら次の場所へ（柵が閉まっていれば押し戻す）、光る門でお城へ
function checkExits(px, py, now) {
  if (mode !== 'story' || now < exitCool || dlgOpen) return;
  for (const ex of EXITS) {
    if (me.x < ex.x0 || me.x >= ex.x1 || me.y < ex.y0 || me.y >= ex.y1) continue;
    if (ex.hid && SCENES[curScene].sealHidden && !infoKnown(ex.hid)) {   // a shrine still sealed
      me.x = px; me.y = py; if (now > (me.sealMsg || 0)) { me.sealMsg = now + 3000; toast('ふしぎな力で封じられていて、入れない……'); }
      return;
    }
    if (ex.seal && !sealOpen()) {                      // a treasure detour: the door opens when both stands are lit
      me.x = px; me.y = py; if (now > lockMsgAt) { lockMsgAt = now + 3000; toast((SEALS[curScene] || {}).hint || '扉は閉まっている……'); }
      return;
    }
    if (ex.need && !hasCh(prog(), ex.need)) {          // the fence: beat this chapter's boss first
      me.x = px; me.y = py;
      if (now > lockMsgAt) { toast('柵でふさがれている。' + BOSS_NAMES[CH_BOSS[ex.need]] + 'を倒すと通れるようになる'); lockMsgAt = now + 2500; }
      return;
    }
    goTo(ex.to, curScene);
    return;
  }
  if (FIELD_CH[curScene] && storyPh === 'done' && PORTAL && !SCENES[curScene].village && !SCENES[curScene].noPortal && Math.hypot(me.x - PORTAL.x, me.y - PORTAL.y) < 14)
    goTo(START_SC, FIELD_CH[curScene] === LAST_CH ? 'portal4' : 'portal');
}

// ---- 秘宝で開く寄り道（扉の前の2つの台）と、奥のごほうび --------------------------
let sealSw = new Set();               // which stands of this place's door are lit (from the host)
function sealOpen() { return SWITCHES.length > 0 && SWITCHES.every(s => sealSw.has(s.id)); }
// 台の近くにいるか（町の中でも、台の近くではため攻撃ができる）
function nearStand() { return SWITCHES.some(s => !sealSw.has(s.id) && Math.hypot(me.x - s.x, me.y - s.y) < (s.relic === 'wind' ? 150 : 84)); }
// 親：ため攻撃が台の近くで出たら、その台が光る（風は遠くからでも届く）。2つそろうと扉が開く
function trySeal(a, ch) {
  if (mode !== 'story' || !SEALS[SC] || !SWITCHES.length) return;
  const A = areaOf(SC); A.sw = A.sw || new Set();
  for (const s of SWITCHES) {
    if (s.relic !== ch || A.sw.has(s.id) || Math.hypot(s.x - a.x, s.y - a.y) > (ch === 'wind' ? 170 : 84)) continue;
    A.sw.add(s.id); sendBossFx('swon', s.x, s.y, { c: s.kind });
    if (SWITCHES.every(q => A.sw.has(q.id))) sendBossFx('sealopen', s.x, s.y, { c: SEALS[SC].to || '', n: SEALS[SC].name || '' });
  }
}
// みんな：わき道の奥の台のごほうびに触れたら、自分の記録に入れる（1人1つ）
function stepReward() {
  if (mode !== 'story' || !REWARD || me.down || save.gear[REWARD.k] || Math.hypot(me.x - REWARD.x, me.y - REWARD.y) > 14) return;
  claimGear(REWARD.k, REWARD.x, REWARD.y);
}
// ごほうびを自分の記録に入れる（わき道の奥の台・町の祠）
function claimGear(k, x, y) {
  save.gear[k] = true; writeSave();
  const col = { heart: '255, 110, 140', shoes: '120, 235, 170', map: '240, 215, 140', book: '200, 170, 255', might: '255, 236, 160' }[k];
  for (let i = 0; i < 14; i++) sparks.push({ x: x + (Math.random() - .5) * 24, y: y - 12 - Math.random() * 20, t: performance.now() + i * 30, col });
  const seen = k === 'book' ? save.combos.filter(c => COMBOS[c]).length : 0;
  sfx('relic');
  banner(GEAR[k].name + 'を手に入れた！<small>' + GEAR[k].text + (seen ? '<br>これまでに見た合体技 ' + seen + ' 個が書いてある' : '') + '</small>', 5000);
  if (isHost) onGear(me.slot, k); else if (hostConn && hostConn.open) hostConn.send({ t: 'gear', k });
}
// 親：ごほうびの効き目（ハートはライフの上限＋1、靴はみんなの画面の足もとの光、紋章は攻撃力）
function onGear(slot, k) {
  const st = stats.get(slot); if (!st || mode !== 'story') return;
  if (k === 'heart' && !st.heart) { st.heart = true; st.lm = lifeMaxOf(st) + 1; if (!st.down) st.life = Math.min(st.lm, st.life + 1); }
  if (k === 'shoes') st.shoes = true;
  if (k === 'might') st.might = true;
  syncFromStats();
}

// ---- 秘宝（新ストーリー） ------------------------------------------
// 持っている秘宝（部屋で手に入れたもの。記録の印でわかる）
function ownedRelics() { if (mode === 'pvp') return PVP_RELICS.filter(k => me.prel && me.prel.has(k)); if (mode === 'coop') return Object.keys(RELICS).filter(k => me.prel && me.prel.has(k)); return Object.keys(RELICS).filter(k => hasCh(prog(), RELICS[k].ch)); }
// 秘宝を武器に付ける（'' で外す）。親にも知らせる
function setRelic(r) {
  me.relic = r || '';
  if (isHost) { const st = stats.get(me.slot); if (st) st.relic = me.relic && hasRelic(st, me.relic) ? me.relic : ''; }
  else if (hostConn && hostConn.open) hostConn.send({ t: 'relic', r: me.relic });
}
// 「秘宝」ボタン・Qキー：付ける秘宝を順番に切りかえ（なし → 炎 → …）
function cycleWeapon() {
  if (!relicMode()) return;
  const list = ownedRelics(); if (!list.length) { toast('まだ秘宝を持っていません'); return; }
  const all = ['', ...list], r = all[(all.indexOf(me.relic || '') + 1) % all.length];
  setRelic(r);
  toast(r ? RELICS[r].name + 'を武器に付けた。攻撃ボタンを長押しして離すと、ため攻撃（' + RELICS[r].text + '）' : '秘宝を外した');
}
// 付けかえ：ボタン（Qキー）を押すとすぐ次の秘宝へ。ボタンには「次に付く秘宝」も出す
// pointerdown (not click): phones drop a click while another finger is on the screen, so this works while you move
function nextRelic() { const all = ['', ...ownedRelics()]; return all[(all.indexOf(me.relic || '') + 1) % all.length]; }
function swapNow() {
  if (!relicMode() || dlgOpen || me.down || screen !== 'play') return;
  if (!ownedRelics().length) { toast('まだ秘宝を持っていません'); return; }
  cycleWeapon(); sfx('swap');
  const b = $('swap'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
  const col = me.relic ? RELICS[me.relic].col : '200, 205, 212';
  bossFx.push({ k: 'equip', x: me.x, y: me.y, c: col, t: performance.now() });
}
{ const b = $('swap');
  b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); swapNow(); });
  b.addEventListener('contextmenu', e => e.preventDefault()); }
