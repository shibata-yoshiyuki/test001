// ================================================================================================
// js/story.js — ストーリーの進み方：場所ごとの戦い・会話・移動・案内の矢印
// what happens in each place (waves / maze / boss room / mid-boss room / 草原), clears and wipe-outs,
// the top chip and banners, dialogs, talking to people, walking between places, the guide arrow
// (loaded 9/12: may use anything from the files loaded before it)
// ================================================================================================

// ---- 場所ごとの進行（親だけが動かす） ----------------------------
// each chapter place runs on its own: starts when someone walks in, resets when everyone has left
const AREAS = {};
// 場所ごとの進み具合（phase: idle→intro→fight/rest→boss→done など）
function areaOf(sc) { return AREAS[sc] || (AREAS[sc] = { phase: 'idle', inst: 0, visitors: new Set(), waveIdx: 0, queue: [], until: 0, nextSpawn: 0, bossName: '', emptySince: 0 }); }
// その場所の敵と敵の弾を消す
function clearPlace(sc, keepMids) {
  for (const e of [...enemies.values()]) if (e.sc === sc && (!keepMids || !ENEMY_TYPES[e.type].mid)) enemies.delete(e.id);
  for (const [id, sh] of [...shots]) if (sh.sc === sc && sh.slot === 0) shots.delete(id);
}
// 1つの場所を1回分進める。種類（AREA_KIND）ごとに：草原=弱い敵が少し / 迷路=敵がわき続ける / 武器の番人の部屋 / ボス部屋 / それ以外=WAVE→ボス
function stepAreas(now) {             // host, story
  for (const sc of AREA_PLACES) {
    const A = areaOf(sc);
    const inside = [...stats.entries()].filter(([, st]) => st.sc === sc);
    if (!inside.length) {
      if (A.phase !== 'idle') {
        if (!A.emptySince) A.emptySince = now;
        else if (now - A.emptySince > 5000) {
          clearPlace(sc); for (const pk of [...pickups.values()]) if (pk.sc === sc) pickups.delete(pk.id);
          A.phase = 'idle'; A.visitors = new Set(); A.queue = [];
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
  const count = Math.round((3 + ch + A.waveIdx * 2) * (1 + 0.5 * (n - 1)));
  A.queue = []; for (let i = 0; i < count; i++) A.queue.push({ type: pickOne(types), mult: A.tier || 1 });
  A.phase = 'fight'; A.nextSpawn = now; A.rush = true;
}
function creditClear(sc, A, ch, inside, now) {   // plan A: everybody here gets the clear
  A.phase = 'done'; A.peaceful = false; reviveAll(now);
  for (const [, st] of inside) if (!st.down) st.life = Math.min(lifeMaxOf(st), st.life + 1);
  // a treasure of the new story is shared by everyone in the room, wherever they are
  const who = storyId === 'new' && ch >= 2 ? [...stats.entries()] : inside;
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
function tierOf(inside) { return storyId === 'new' ? 1 + .35 * Math.max(0, ...inside.map(([, st]) => relicCount(st.cleared))) : 1; }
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
// 1階ごとにボス。倒すと次の階へ（上の階ほど強い）。全滅すると町に戻り、秘宝の神殿の封印がとける
function stepTower(sc, A, inside, now) {
  const T = TOWERS[sc];
  if (A.phase === 'idle') { A.inst++; A.floor = 1; A.phase = 'intro'; A.until = now + 3000; A.bossName = ''; }
  if (A.phase === 'intro' && now >= A.until) {
    const f = A.floor, bt = T.bosses[(f - 1) % T.bosses.length];
    const mult = (1 + .5 * (inside.length - 1)) * (1.6 + .3 * (f - 1));     // tougher than the story, and more every floor
    const e = spawnEnemy(bt, mult, true, 6, bossSpot());
    if (e) e.haste = Math.min(1.9, 1.2 + .06 * f);                          // and quicker to attack
    A.bossName = BOSS_NAMES[bt] || ENEMY_TYPES[bt].name; A.phase = 'boss'; A.nextMinion = now + 5000;
  } else if (A.phase === 'boss') {
    if (![...enemies.values()].some(e => e.sc === sc && e.boss)) {          // the boss of this floor is down
      clearPlace(sc); reviveAll(now);
      for (const [sl, st] of inside) { st.life = Math.min(lifeMaxOf(st), st.life + 1); const m = { t: 'tfloor', k: T.key, f: A.floor }; if (!sendTo(sl, m)) onTowerFloor(m); }
      A.phase = 'clear'; A.until = now + 3500;
    } else if (now >= A.nextMinion) {                                       // its helpers keep coming
      A.nextMinion = now + Math.max(2500, 6000 - A.floor * 250);
      const n = [...enemies.values()].filter(e => e.sc === sc && !e.boss).length;
      if (n < 2 + inside.length + Math.floor(A.floor / 3)) for (let i = 0; i < 1 + Math.floor(A.floor / 5); i++) spawnEnemy(pickOne(T.mobs), 1 + .15 * A.floor);
    }
  } else if (A.phase === 'clear' && now >= A.until) { A.floor++; A.phase = 'intro'; A.until = now + 1500; }
}
// 塔・迷宮で1つの階をクリアした（自分のブラウザ：最高記録）
function onTowerFloor(d) {
  const k = d.k === 'under' ? 'under' : 'sky', f = d.f | 0;
  save.tower = save.tower || {};
  const best = (save.tower[k] | 0) < f; if (best) { save.tower[k] = f; writeSave(); }
  toast((k === 'sky' ? '天空の塔 ' : '深淵の迷宮 ') + f + '階クリア！' + (best ? ' 最高記録！' : ''));
}
function stepArea(sc, A, ch, inside, now) {
  const kind = AREA_KIND[sc] || 'waves';
  const fresh = ([, st]) => !hasCh(st.own === undefined ? st.cleared : st.own, ch);   // someone here has not beaten it in their own record
  const alive = inside.filter(([, st]) => !st.down);
  if (A.phase === 'over') { if (now >= A.until) wipeOut(sc, A, inside, now); return; }
  if (!['idle', 'done'].includes(A.phase) && !alive.length) { A.phase = 'over'; A.until = now + 4000; A.queue = []; clearPlace(sc, true); return; }
  if (kind !== 'waves')                           // no waves to wait for: a downed player gets up after a while
    for (const [, st] of inside) if (st.down && st.downUntil > now + 60000) st.downUntil = now + 8000;
  if (kind === 'hub' || kind === 'maze') {        // 草原: a few weak monsters / 迷いの森: they keep coming
    const dungeon = !!SCENES[sc].mobs;               // the new story's dungeons: livelier than the old maze
    if (A.phase === 'idle') {
      A.phase = kind; A.inst++; A.nextSpawn = now + (dungeon ? 1300 : kind === 'maze' ? 1500 : 2500);
      if (dungeon) for (let i = 0; i < 5 + 2 * inside.length; i++) {   // monsters are already there, around the middle of the map
        const at = middleSpot(); spawnEnemy(pickOne(SCENES[sc].mobs), tierOf(inside), false, 0, at);
      }
      CHEST_SPOTS.forEach((c, k) => {       // a chest anyone has opened is gone for good (this room, and everyone's records)
        const key = sc + ':' + k;
        if (!roomChests.has(key) && !inside.some(([, st]) => st.chests.has(key))) spawnPickup('tchest', c.x, c.y, c.heart ? { key, heart: 1 } : { key });
      });
    }
    const lv = Math.max(0, ...inside.map(([, st]) => st.cleared || 0));
    const types = SCENES[sc].mobs || (kind === 'maze' ? [0, 1, 1] : lv >= 2 ? [0, 1, 1] : lv >= 1 ? [0, 0, 1] : [0]);
    if (now >= A.nextSpawn) {
      A.nextSpawn = now + (dungeon ? 1300 : kind === 'maze' ? 2200 : 3500);
      if (mainLeft(sc) < (dungeon ? 6 + 2 * inside.length : (kind === 'maze' ? 3 : 2) + inside.length)) spawnEnemy(pickOne(types), tierOf(inside));
    }
    if (SCENES[sc].vents) stepVents(A, now);
    if (SCENES[sc].panels) stepPanels(A, now);
    return;
  }
  if (kind === 'tower') { stepTower(sc, A, inside, now); return; }
  if (kind === 'mid') {                           // the side room: one sleeping mid-boss per visitor, each drops a weapon chest
    if (A.phase === 'idle') { A.phase = 'mid'; A.inst++; A.visitors = new Set(); }
    for (const [sl] of inside) if (!A.visitors.has(sl)) { A.visitors.add(sl); spawnMids(MID_CH[sc], 1, A.visitors.size - 1); }
    return;
  }
  if (A.phase === 'idle') {
    A.inst++; A.waveIdx = 0; A.queue = []; A.bossName = ''; A.visitors = new Set(); A.tier = tierOf(inside);
    A.peaceful = !inside.some(fresh);                // everyone here has beaten it already: no attack, just passing through
    if (A.peaceful) A.phase = 'done'; else { A.phase = 'intro'; A.until = now + (kind === 'bossroom' ? 4000 : SCENES[sc].gateSpawn ? 2500 : 6000); }
  }
  if (A.phase === 'done' && A.peaceful && inside.some(fresh)) { A.peaceful = false; A.phase = 'intro'; A.until = now + 4000; }   // a newcomer: the enemies come back
  const spawnBoss = () => { const bt = CH_BOSS[ch]; const e = spawnEnemy(bt, (1 + 0.5 * (inside.length - 1)) * tierOf(inside) * (ch >= 7 ? 1.3 : 1), true, ch, kind === 'bossroom' ? bossSpot() : null); if (e && ch >= 7) e.haste = 1.35; A.phase = 'boss'; A.bossName = BOSS_NAMES[bt]; };   // (the guardians after the story: stronger and quicker)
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
  if (storyId === 'new') for (const k in RELICS) if (RELICS[k].ch === ch) setRelic(k);   // a new treasure goes onto your weapon right away
  if (storyId === 'new' && ch >= 2 && ch <= 5 && relicCount(prog()) >= 4 && relicCount(prog() & ~(1 << (ch - 1))) < 4) {     // the fourth treasure: the bridge appears
    setTimeout(() => banner('4つの秘宝がそろった！<small>海に橋がかかった。城の広場の北東から、魔王の城へ渡れる</small>', 6000), 4500);
    if (curScene === 'k0') { const x = me.x, y = me.y; loadScene('k0'); me.x = x; me.y = y; }
  }
  if (storyId === 'new' && ch >= 2 && ch <= 5 && relicCount(save.cleared) === 2 && !save.combos.length)   // the second treasure: combos are possible now
    afterTalk(() => setTimeout(() => banner('ヒント：合体技<small>仲間とちがう秘宝を付けて、近くでいっしょにため攻撃！<br>見つけた合体技は、右下の「合体技」ボタンで見られる</small>', 7000), 4500));
  if (storyId === 'new' && (ch === 7 || ch === 8))
    afterTalk(() => setTimeout(() => banner('ヒント：' + (ch === 7 ? '光' : '闇') + 'の合体技<small>' + (ch === 7 ? '光' : '闇') + 'の秘宝も、ほかの秘宝と合わせると新しい合体技になる</small>', 6000), 4500));
  toast('記録しました：' + chLabel(ch) + 'クリア！' + (ch === KEY_CH ? ' 魔王城への入り口がわかった！' : ch < LAST_CH ? ' 新しい道の柵がひらいた' : ''));
}
// 部屋の進み具合：部屋にいる全員の「序章・秘宝・魔王・光・闇のクリア」を合わせたもの。同じ部屋にいる間だけ、自分の記録になくても
// その秘宝を使えたり、その先へ行けたりする（記録には残さない）。部屋を出ると 0 にもどる
let roomBits = 0;
// 使える・行ける判定に使う進み具合（自分の記録 ＋ 部屋の進み具合）
function prog() { return storyId === 'new' ? (save.cleared | 0) | roomBits : save.cleared; }
// 親：部屋の進み具合を計算して、みんなに配る（だれかが入ってきたとき・だれかがクリアしたとき）。抜けた人の分も部屋があるうちは残す
function shareRelics() {
  if (mode !== 'story' || storyId !== 'new') return;
  let all = roomBits; for (const [, st] of stats) all |= st.cleared | 0;
  all &= 255;
  for (const [, st] of stats) st.cleared = clampCleared((st.cleared | 0) | all);   // the host checks with this (treasures, fences)
  if (all === roomBits) return;
  const m = { t: 'rshare', b: all }; for (const [sl] of stats) if (!sendTo(sl, m)) onRelicShare(m);   // to everyone, wherever they are
}
// みんな：部屋の進み具合が届いた
function onRelicShare(d) {
  if (storyId !== 'new') return;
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
  if (storyId !== 'new' || mode !== 'story' || !COMBOS[key]) return;
  save.combos = save.combos || [];
  if (save.combos.includes(key)) return;
  save.combos.push(key); writeSave();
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
$('cbook').addEventListener('click', () => openComboBook());
$('cbook-close').addEventListener('click', () => openComboBook(false));
addEventListener('keydown', e => { if (e.code === 'KeyC' && screen === 'play' && mode === 'story' && storyId === 'new' && !(e.target instanceof HTMLInputElement)) openComboBook(); if (e.code === 'Escape') openComboBook(false); });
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
  if (mode !== 'story') return { ...gameOut(), sc: 'island' };
  if (TOWERS[sc]) { const A = areaOf(sc); return { m: 'story', sc, ch: 0, tw: A.floor || 1, ph: A.phase, w: A.floor || 1, nw: 0, left: 0, bn: A.bossName || '' }; }
  const ch = FIELD_CH[sc] || 0, A = ch ? areaOf(sc) : null;
  return { m: 'story', sc, ch, ph: A ? A.phase : AREA_KIND[sc] || 'safe', w: A ? A.waveIdx : 0, nw: ch ? CH_WAVES[ch].length : 0, left: A ? A.queue.length + mainLeft(sc) : 0, bn: A ? A.bossName : '' };
}
function ensureScene(g) {           // co-op / battle: everybody is on the island
  if (isHost || !g.sc || mode === 'story') return;
  if (g.sc !== curScene) { loadScene(g.sc); const p = spawnPoint(me.slot); me.x = p.x; me.y = p.y; }
}

// ---- 上の表示とバナー --------------------------------------------
// 塔・迷宮の表示（何階か・ボス・自分の最高記録）
function towerUI(g) {
  const T = TOWERS[g.sc], best = (save.tower || {})[T.key] | 0;
  const chip = 'ストーリー　' + T.name + ' ' + g.tw + '階' + (g.ph === 'boss' ? '　ボス：' + g.bn : g.ph === 'clear' ? '　クリア！' : '') + '　（最高 ' + best + '階）';
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  storyPh = g.ph === 'clear' ? 'done' : g.ph;
  const key = g.sc + ':' + g.ph + ':' + g.tw;
  if (key === lastUI) return;
  const arrived = !lastUI.startsWith(g.sc + ':'); lastUI = key;
  if (arrived) { banner(T.name, 1800); toast(SCENES[g.sc].arriveMsg); }
  if (g.ph === 'intro') banner(g.tw + '階<small>ボスがやってくる！</small>', 2200);
  else if (g.ph === 'boss') bossBanner(g.bn);
  else if (g.ph === 'clear') banner(g.tw + '階 クリア！<small>' + (T.key === 'sky' ? '上' : '下') + 'の階へ……</small>', 3000);
  else if (g.ph === 'over') banner('力尽きた……', 3500);
}
// 上の表示（章・WAVE・次の目的地）、バナー、章の始まり・終わりの会話
function storyUI(g) {
  if (g.sc !== curScene) return;                     // old news from before we walked on
  const C = CH[g.ch], place = PLACE_NAME[g.sc] || '', goal = storyGoal();
  const chip = (!g.ch ? 'ストーリー　' + place : 'ストーリー　' + chLabel(g.ch) + ' ' + place +
    (g.ph === 'fight' ? '　WAVE ' + g.w + '/' + g.nw + '　残り ' + g.left : g.ph === 'boss' ? '　ボス戦：' + g.bn : g.ph === 'done' ? '　クリア！' : '')) +
    (goal === START_SC ? '　▶ 王様に話しかけよう' : goal && goal !== g.sc ? '　▶ 次の目的地：' + PLACE_NAME[goal] : !goal && storyId === 'new' && hasCh(save.cleared, 6) ? '　★ 魔王を倒した！' : !goal && storyId === 'new' && hasCh(prog(), 1) ? '　▶ ' + STORY_NEW.freeGoal : '');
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
      if (g.sc === START_SC && !save.talked && storyId === 'new') say(STORY_NEW.OPENING, () => { save.talked = true; writeSave(); toast('下の扉から城の広場へ出よう'); });   // the story begins
      else if (g.sc === START_SC && !save.talked) toast('王様に近づいて「はなす」を押してみよう');
      else if (SCENES[g.sc] && SCENES[g.sc].village) toast('村の人に話しかけると、冒険のヒントが聞けるかも');
      else if (SCENES[g.sc] && SCENES[g.sc].arriveMsg) toast(SCENES[g.sc].arriveMsg);
      else if (AREA_KIND[g.sc] === 'maze') toast('迷路だ！ 敵がどんどんわいてくる。奥の出口を目指そう');
      else if (AREA_KIND[g.sc] === 'mid') toast('番人が眠っている。近づくと目を覚ますぞ（倒すとケーキとメロンソーダを落とす。倒さなくても先へ進めます）');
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
  else if (g.ph === 'rest') banner('WAVE ' + g.w + ' クリア！<small>次の敵が来る……</small>', 2500);
  else if (g.ph === 'boss' && C) { bossBanner(g.bn); say([{ n: g.bn, t: C.bossLine }]); }
  else if (g.ph === 'done' && C && storyId === 'new' && g.ch === 1) {   // the castle is saved: back to the king, who tells you about the treasures
    banner(chLabel(g.ch) + ' クリア！', 4000);
    say(C.outro, () => { goTo(START_SC, 'portal'); setTimeout(() => say(STORY_NEW.AFTER_DEFENSE, () => toast('下の扉から城の広場へ。東西南北の町で、秘宝のうわさを聞こう')), 900); });
  }
  else if (g.ph === 'done' && C) { banner(chLabel(g.ch) + ' クリア！', 4000); say(C.outro); }
  else if (g.ph === 'over') banner('全滅……', 3500);
}
// 上の表示の更新（モードごと）
function updateGameUI(g) {
  ensureScene(g);
  if (g.m === 'story') { mode = 'story'; storyUI(g); return; }
  mode = g.m === 'coop' ? 'coop' : 'pvp';
  if (mode !== 'coop') {                // battle: the first to knock others out 5 times wins
    const chip = '対戦　先に' + PVP_WIN + '回倒したら勝ち';
    if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
    if (lastUI !== 'pvp') { lastUI = 'pvp'; banner('対戦スタート！<small>先に' + PVP_WIN + '回倒した人の勝ち<br>雑魚はアイテム、大きな魔物は秘宝を落とす</small>', 4500); }
    return;
  }
  const chip = (g.ph === 'win' ? '協力　ゲームクリア！' : '協力　WAVE ' + g.w + ' / ' + LAST_WAVE) + (g.ph === 'fight' ? '　残り ' + g.left + '　→ ボス' : g.ph === 'boss' ? '　ボス戦：' + g.bn : g.ph === 'rest' ? '　まもなく開始' : '');
  if ($('mode-chip').textContent !== chip) $('mode-chip').textContent = chip;
  const key = g.ph + ':' + g.w;
  if (key === lastUI) { if (g.ph === 'rest') banner('WAVE ' + g.w + '<small>' + (g.t || 1) + '秒後に開始</small>'); return; }
  lastUI = key;
  if (g.ph === 'rest') banner('WAVE ' + g.w + '<small>' + (g.t || 1) + '秒後に開始</small>');
  else if (g.ph === 'fight') banner('WAVE ' + g.w + '<small>スタート！</small>', 1500);
  else if (g.ph === 'boss') bossBanner(g.bn);
  else if (g.ph === 'clear') banner('WAVE ' + g.w + ' クリア！<small>倒れた仲間が復活／ライフ＋1／武器が落ちた！</small>', 4000);
  else if (g.ph === 'over') banner('全滅…<small>WAVE ' + g.w + ' まで到達。もう一度 WAVE 1 から</small>', 5500);
  else if (g.ph === 'win') banner('ゲームクリア！<small>' + (g.bn || '魔王') + 'をやっつけた！<br>' + (g.res || '') + '<br>15秒後に WAVE 1 からもう一度</small>', 14000);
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
  $('dlg-name').textContent = l.n || ''; dlgFull = l.t; $('dlg-text').textContent = '';
  let i = 0;
  dlgTyping = setInterval(() => { i += 2; $('dlg-text').textContent = dlgFull.slice(0, i); if (i >= dlgFull.length) { clearInterval(dlgTyping); dlgTyping = 0; dlgWait(); } }, 28);
}
$('dialog').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); nextLine(); });

// ---- 話しかける --------------------------------------------------
// 「はなす」「しらべる」を押したとき（王様・村人・古井戸）
function doInteract() {
  if (interact !== 'talk' || !talkTo) return;
  if (talkTo && talkTo.door) {         // a way down (雷の町の時計塔): you can always go, hearing about it only makes it easy to find
    const d = talkTo.door, known = infoKnown(d.info);
    const LOOK = { sky: ['雲の階段が、空の上へ続いている……', '階段をのぼっていく！'], under: ['古い石の階段が、地の底へ続いている……', '階段をおりていく！'],
                   skydown: ['雲の階段が、地上へ続いている……', '階段をおりていく！'], underup: ['石の階段が、地上へ続いている……', '階段をのぼっていく！'] }[d.look];
    say(LOOK ? LOOK.map(t => ({ n: '', t })) :
        [{ n: '', t: known ? d.name + 'の扉の奥に、地下の遺跡へ続く階段がある……' : '古い' + d.name + 'だ。扉のすき間から、ビリビリと音がする……下に何かあるようだ。' },
         { n: '', t: '階段をおりていく！' }], () => goTo(d.to, curScene));
    return;
  }
  if (talkTo === 'well') {
    if (save.cleared >= KEY_CH) say([{ n: '', t: '古井戸に、はしごがかかっている。地下道は魔王城へ続いているようだ……' }, { n: '', t: '井戸の中へおりていく！' }], () => goTo('f4', 'v2'));
    else say([{ n: '', t: 'ふるい井戸だ。のぞいても真っ暗で、底が見えない……' }]);
    return;
  }
  if (talkTo === 'king') {
    say(kingLines(prog()));
    if (!save.talked) { save.talked = true; writeSave(); }
  } else {
    const who = talkTo;
    const lines = who.attack && storyId === 'new' && !hasCh(prog(), 1) ? who.attack   // the castle under attack: other words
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
// 戦う場所か（章の場所・草原・迷路・武器の番人の部屋）
function fightPlace() { return !!FIELD_CH[curScene] || !!AREA_KIND[curScene]; }
function safePlace() { return !fightPlace() || (SCENES[curScene].village && storyPh === 'done'); }   // a saved town is safe again
// the guide: which place to head for next (shown in the top chip everywhere), and which exit the yellow arrow on 草原 points to
function storyGoal() {
  if (!save.talked) return START_SC;
  if (storyId === 'new') { const c = prog(); return !hasCh(c, 1) ? CH_PLACE[1] : relicCount(c) >= 4 && !hasCh(c, 6) ? CH_PLACE[6] : ''; }   // the four lands in any order, then the demon castle
  return save.cleared >= LAST_CH ? '' : CH_PLACE[save.cleared + 1] || '';
}
// 次の目的地へ行くには、どの場所に進めばよいか
function nextHop(goal) {
  if (!goal || goal === curScene) return '';
  const edges = sc => (LINKS[sc] || []).map(l => l[1]).concat(sc === 'v2' && save.cleared >= KEY_CH ? ['f4'] : []).concat(sc === 'k0' && bridgeOpen() ? ['dc'] : []);
  const prev = { [curScene]: null }, q = [curScene];
  while (q.length) { const a = q.shift(); if (a === goal) break; for (const b of edges(a)) if (!(b in prev)) { prev[b] = a; q.push(b); } }
  if (!(goal in prev)) return '';
  let n = goal; while (prev[n] !== curScene) n = prev[n];
  return n;
}
function guideTarget() {             // the arrow only shows on the crossroads (草原 / 城の広場)
  if (mode !== 'story' || curScene !== HUB) return null;
  const goal = storyGoal();
  const hop = nextHop(goal); if (!hop) return null;
  if (hop === 'f4' && WELL) return { x: WELL.x, y: WELL.y };
  const ex = EXITS.find(e => e.to === hop); return ex ? { x: (ex.x0 + ex.x1) / 2, y: (ex.y0 + ex.y1) / 2 } : null;
}
// 村人を表示するか（町の人は町を救うまで家に隠れている）
function npcShown(n) { return !n.hide || storyPh === 'done'; }
// walk into another place (everyone's own browser does this for itself)
function goTo(sc, from) {
  loadScene(sc);
  const p = (ENTS && ENTS[from]) || spawnPoint(me.slot);
  me.x = p.x + (me.slot - 2.5) * 6; me.y = p.y;
  if (!canStand(me.x, me.y)) { me.x = p.x; me.y = p.y; }
  me.held.clear(); target = null; stick = null; me.castUntil = 0; lastUI = ''; storyPh = '';
  if (isHost) { const st = stats.get(me.slot); if (st) st.sc = sc; }
  exitCool = performance.now() + 500;
  renderList();
  if (from === 'portal4') say(ENDING, showTheEnd);
}
// ---- THE END（エンディングのあとの終わりの画面とエンドロール） ----------------
function showTheEnd() {
  const el = $('theend'), roll = $('te-roll');
  el.querySelector('.te-big').textContent = 'THE END'; $('te-close').textContent = '冒険を続ける'; delete el.dataset.pvp;
  $('te-title').textContent = storyId === 'new' ? 'ドット王国 〜四つの秘宝〜' : 'ドット王国 〜北の魔王〜';
  const party = [me, ...others.values()].sort((a, b) => a.slot - b.slot).map(p => (CHARS[p.c] || CHARS[0])[1]);
  const line = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; return p; };
  roll.replaceChildren(
    line('ともに戦った仲間', 'te-h'), ...party.map(n => line(n)),
    ...(storyId === 'new' ? [line('4つの秘宝', 'te-h'), (() => { const p = document.createElement('p'); p.className = 'te-relics';
      for (const [t, c] of [['炎', '#ff8a3a'], ['風', '#4fd08a'], ['雷', '#ffd84a'], ['水', '#5aa8ff']]) { const s = document.createElement('span'); s.textContent = t; s.style.color = c; p.append(s); } return p; })()] : []),
    line('遊んでくれて、ありがとう！', 'te-h'),
    line('冒険はこれからも続けられます。'),
    ...(storyId === 'new' ? [line('クリア後のお楽しみ：空の島と、地下の古代都市')] : []));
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
    if (ex.need && !hasCh(prog(), ex.need)) {          // the fence: beat this chapter's boss first
      me.x = px; me.y = py; target = null;
      if (now > lockMsgAt) { toast('柵でふさがれている。' + BOSS_NAMES[CH_BOSS[ex.need]] + 'を倒すと通れるようになる'); lockMsgAt = now + 2500; }
      return;
    }
    goTo(ex.to, curScene);
    return;
  }
  if (FIELD_CH[curScene] && storyPh === 'done' && PORTAL && !SCENES[curScene].village && !SCENES[curScene].noPortal && Math.hypot(me.x - PORTAL.x, me.y - PORTAL.y) < 14)
    goTo(START_SC, FIELD_CH[curScene] === LAST_CH ? 'portal4' : 'portal');
}

// ---- 秘宝（新ストーリー） ------------------------------------------
// 持っている秘宝（部屋で手に入れたもの。記録の印でわかる）
function ownedRelics() { if (mode === 'pvp') return PVP_RELICS.filter(k => me.prel && me.prel.has(k)); return storyId === 'new' ? Object.keys(RELICS).filter(k => hasCh(prog(), RELICS[k].ch)) : []; }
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
// 付けかえは長押し（約1秒）：戦いの最中にうっかり・すばやく変えられないように。押している間はボタンがたまっていく
const SWAP_MS = 1000;
let swapHold = 0;                     // when the hold started (0 = not holding)
function swapHoldStart() {
  if (!relicMode()) return;
  if (!ownedRelics().length) { toast('まだ秘宝を持っていません'); return; }
  swapHold = performance.now();
}
function swapHoldEnd() {
  if (swapHold && performance.now() - swapHold < SWAP_MS) toast('秘宝の付けかえは、ボタン（Qキー）を1秒ほど長押し');
  swapHold = 0; $('swap').style.setProperty('--hold', '0');
}
// 毎フレーム：たまったら付けかえて、ボタンと自分を秘宝の色で光らせる
function stepSwapHold(now) {
  if (!swapHold) return;
  if (dlgOpen || me.down || screen !== 'play') { swapHold = 0; $('swap').style.setProperty('--hold', '0'); return; }
  const p = Math.min(1, (now - swapHold) / SWAP_MS);
  $('swap').style.setProperty('--hold', p.toFixed(3));
  if (p < 1) return;
  swapHold = 0; $('swap').style.setProperty('--hold', '0');
  cycleWeapon();
  const b = $('swap'); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash');
  const col = me.relic ? RELICS[me.relic].col : '200, 205, 212';
  bossFx.push({ k: 'equip', x: me.x, y: me.y, c: col, t: now });
}
{ const b = $('swap');
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (er) {} swapHoldStart(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { if (swapHold) swapHoldEnd(); });
  b.addEventListener('contextmenu', e => e.preventDefault()); }
