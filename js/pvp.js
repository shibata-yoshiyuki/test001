// ================================================================================================
// js/pvp.js — 対戦モード：島でプレイヤー同士が戦う
// the number of knock-outs to win, small fry and a bigger monster, treasures that drop when you are beaten, the winner
// (loaded 12/17: may use anything from the files loaded before it)
// ================================================================================================

// ---- 島の広さ ------------------------------------------------------
// 始めたときの人数で決める（2〜4人 84×63、5〜7人 96×72、8〜10人 108×81 マス。前は人数によらず 72×54）。
// あとから人が入っても変えない（マップが変わってしまうため）。親が 'start' と 'welcome' の isl で子に伝える
const ISLE_SIZES = [[84, 63], [96, 72], [108, 81]];
const isleSizeFor = n => ISLE_SIZES[n <= 4 ? 0 : n <= 7 ? 1 : 2];
function setIsle(wh) {                 // returns true when the island changed (MAPS.island is made again)
  const ok = Array.isArray(wh) && ISLE_SIZES.some(([w, h]) => w === wh[0] && h === wh[1]);
  const [w, h] = ok ? wh : ISLE_SIZES[0], S = SCENES.island;
  if (S.w === w && S.h === h) return false;
  S.w = w; S.h = h; delete MAPS.island; return true;
}
const isleNow = () => [SCENES.island.w, SCENES.island.h];
// 親：ゲームを始めるとき、人数で島を作り直し、みんなを島のまん中に並べる（子の場所は 'start' で送る）
function pvpStartIsle() {
  setIsle(isleSizeFor(conns.size + 1)); loadScene('island');
  const p = spawnPoint(me.slot); me.x = p.x; me.y = p.y;
  for (const rec of conns.values()) {
    const sp = spawnPoint(rec.slot), o = others.get(rec.conn.peer); rec.sp = sp;
    if (o) { o.x = o.dx = sp.x; o.y = o.dy = sp.y; }
  }
}

// ---- 勝ちの回数・雑魚と大きめの魔物・秘宝（親） ------------------------
// 勝ちに必要な倒した回数：人数が多いと相手も多くてすぐ終わるので、2〜4人で5回・5〜6人で6回・7〜8人で7回・9〜10人で8回
const pvpGoal = n => n <= 4 ? 5 : n <= 6 ? 6 : n <= 8 ? 7 : 8;
let PVP_WIN = 5;                         // this room's number (the host decides; guests get it with the game info)
// 親：今の人数で勝ちの回数を決める。ゲーム中は上げるだけ（人が抜けても下げない：急に誰かの勝ちが決まらないように）
function pvpSetGoal(started) {
  const g = pvpGoal(stats.size || 1), before = PVP_WIN;
  PVP_WIN = started ? Math.max(PVP_WIN, g) : g;
  if (started && PVP_WIN > before && !pvp.over) toastAll('人数がふえたので、勝ちは「先に' + PVP_WIN + '回倒した人」になりました');
}
function toastAll(text) { for (const [sl] of stats) sendNote(sl, text); }
const PVP_MOBS = [0, 0, 1, 1, 2, 3];     // small fry: drop cakes and melon sodas now and then
const PVP_BIGS = [5, 6, 7, 8];           // a bigger monster (the story's mid-bosses): drops a treasure
const PVP_RELICS = ['fire', 'wind', 'thunder', 'water'];
let pvp = { nextMob: 0, nextBig: 0, over: false, endTimer: 0 };
function pvpReset(now) { clearTimeout(pvp.endTimer); pvp = { nextMob: now + 2500, nextBig: now + 20000, over: false, endTimer: 0 }; }
// 親：島に雑魚を出し続け、大きめの魔物は倒されて30秒たつとまた出る（最初は20秒後）
function stepPvp(now) {
  if (pvp.over) return;
  const list = [...enemies.values()].filter(e => e.sc === SC), n = Math.max(1, stats.size);
  if (now >= pvp.nextMob) {
    pvp.nextMob = now + 3000;
    if (list.filter(e => !ENEMY_TYPES[e.type].mid).length < 3 + Math.round(partyN(n))) spawnEnemy(pickOne(PVP_MOBS), 1, false);
  }
  if (list.some(e => ENEMY_TYPES[e.type].mid)) pvp.nextBig = now + 30000;
  else if (now >= pvp.nextBig) {
    const e = spawnEnemy(pickOne(PVP_BIGS), 1 + .25 * (partyN(n) - 1), false); pvp.nextBig = now + 30000;
    sendBossFx('pvpbig', e.x, e.y, { c: ENEMY_TYPES[e.type].name });
  }
}
// 親：大きめの魔物が倒れたら秘宝を1つ落とす（だれも持っていない・落ちていないものから）
function pvpDropRelic(x, y) {
  const taken = new Set();
  for (const st of stats.values()) for (const k of (st.prel || [])) taken.add(k);
  for (const pk of pickups.values()) if (String(pk.w).startsWith('relic_')) taken.add(pk.w.slice(6));
  const free = PVP_RELICS.filter(k => !taken.has(k)), k = pickOne(free.length ? free : PVP_RELICS);
  dropAt('relic_' + k, x, y);
  return k;
}
// 親：倒された人の秘宝は、その場に全部落ちる
function pvpLoseRelics(slot) {
  const st = stats.get(slot); if (!st || !st.prel || !st.prel.size) return;
  const p = playerTargets().find(q => q.slot === slot), x = p ? p.x : 0, y = p ? p.y : 0;
  if (p) [...st.prel].forEach((k, i) => dropAt('relic_' + k, x + (i - (st.prel.size - 1) / 2) * 14, y + 6));
  st.prel.clear(); st.relic = '';
  const m = { t: 'prel', slot, rs: [] }; if (!sendTo(slot, m)) onPickedRelics(m);
}
// 親：だれかが決まった回数を倒した → 試合終了
function pvpWin(slot) {
  if (pvp.over) return;
  pvp.over = true;
  const rows = [...stats.entries()].map(([sl, st]) => [sl, st.c, st.ko | 0, st.nm || '']).sort((a, b) => b[2] - a[2] || a[0] - b[0]);
  const m = { t: 'pvpend', w: slot, rows }; broadcast(m); onPvpEnd(m);
}
// みんな：勝った人と順位を出して、少しすると部屋を終える
function onPvpEnd(d) {
  const el = $('theend'), name = sl => { const r = d.rows.find(q => q[0] === sl) || []; return 'P' + sl + ' ' + nameOf({ c: r[1], nm: r[3] }); };
  el.querySelector('.te-big').textContent = 'WINNER'; sfx(d.w === me.slot ? 'win' : 'clear');
  $('te-title').textContent = name(d.w) + 'の勝ち！' + (d.w === me.slot ? ' おめでとう！' : '');
  const line = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; return p; };
  $('te-roll').replaceChildren(line('結果', 'te-h'), ...d.rows.map(([sl, c, ko], i) => line((i + 1) + '位　' + name(sl) + (sl === me.slot ? '（あなた）' : '') + '　' + ko + '回倒した')),
    line('15秒後にロビーにもどります', 'te-h'));
  $('te-close').textContent = 'ロビーにもどる'; el.dataset.pvp = '1';
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(pvp.endTimer); pvp.endTimer = setTimeout(() => endRoom('対戦が終わりました'), isHost ? 16000 : 15000);   // (the host closes the room last)
}
// 対戦の進み具合（親→子）
function gameOut() { return { m: 'pvp', w: PVP_WIN }; }
