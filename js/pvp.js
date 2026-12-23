// ================================================================================================
// js/pvp.js — 対戦モード：島でプレイヤー同士が戦う
// the number of knock-outs to win, items and treasures that fall on the island, treasures dropped when you are beaten, the winner
// (no monsters since 2026-12-07b: only players fight)
// (loaded 12/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   ISLE_SIZES … 対戦の島の広さ（人数で3段階）。COOP_SIZES_ … 協力の小さめの島（coop.js が使う）
//   ISLE_KINDS … 島の種類（草原・溶岩・嵐の高原・雷の遺跡・水の島＝対戦と協力、天空・深淵・魔王＝協力だけ）
//   ISLE_SHAPES … 島の形（大きな島・ふたつ島・湖の島・群島）
//   setIsle() … 島の種類と形を決めて作る（協力も同じものを使う）
//   PVP_WIN / stepPvp() / pvpWin() … 勝ちの回数と、島に落ちるアイテム・秘宝
// ================================================================================================

// ---- 島（広さ・種類・形） -------------------------------------------
// 広さは始めたときの人数で決める（2〜4人 84×63、5〜7人 96×72、8〜10人 108×81 マス）。
// 種類（見た目と仕掛け）と形（地形の種＝seed）は、始めるたびにランダム。あとから人が入っても変えない。
// 親が 'start' と 'welcome' の isl＝[幅, 高さ, 種類, 種] で子に伝え、みんな同じ島を作る
const ISLE_SIZES = [[84, 63], [96, 72], [108, 81]];
const isleSizeFor = n => ISLE_SIZES[n <= 4 ? 0 : n <= 7 ? 1 : 2];
const COOP_SIZES_ = [[60, 45], [72, 54]];          // co-op's islands (coop.js COOP_SIZES; 84×63 is the same as the battle's)
// 種類：仕掛けはストーリーのダンジョンのもの（vents＝足もとから炎、wind＝風で流される、dark＋panels＝暗い・雷の線、currents＝川の流れ）
// 仕掛けのダメージは1で、やられてもだれの「倒した」にもならない（雑魚と同じ）。mobs＝出てくる雑魚
const ISLE_KINDS = {
  grass: { name: '草原の島', msg: '見晴らしのいい草原の島', theme: 'grass', fth: .64, pT: .3, pTl: .035, pR: .025, mobs: [0, 0, 1, 1, 2, 3] },
  lava:  { name: '溶岩の島', msg: '溶岩の池には入れない。足もとが赤く光ったら炎が噴き出す', theme: 'lava', fth: .7, pT: .05, pTl: .012, pR: .06, pools: .62, vents: true, mobs: [11, 11, 1, 2] },
  wind:  { name: '嵐の高原', msg: '強い風で体が流される（風向きは画面の矢印）', theme: 'mountain', fth: .62, pT: .1, pTl: .03, pR: .1, wind: true, mobs: [1, 1, 0, 2] },
  ruin:  { name: '雷の遺跡', msg: '暗くて近くしか見えない。床が黄色く光ったら電気が走る', theme: 'ruin', fth: .66, pT: .12, pTl: .03, pR: .05, dark: true, panels: true, mobs: [15, 15, 2, 3] },
  water: { name: '水の島', msg: '青い川の流れに乗ると流される', theme: 'water', fth: .64, pT: .2, pTl: .03, pR: .03, currents: true, mobs: [14, 14, 1, 2] },
  // 協力だけの島（coop.js。2026-12-07b）
  sky:   { name: '天空の島', msg: '雲の上の島。空の魔物が飛んでくる', theme: 'sky', fth: .66, pT: .06, pTl: .02, pR: .03, mobs: [19, 20, 21, 22], coop: true },
  abyss: { name: '深淵の地', msg: '地の底。暗くて近くしか見えない', theme: 'undercity', fth: .66, pT: .05, pTl: .02, pR: .06, dark: true, mobs: [25, 26, 28, 29], coop: true },
  maou:  { name: '魔王の島', msg: '魔王の待つ島。足もとが赤く光ったら炎が噴き出す', theme: 'demon', fth: .64, pT: .08, pTl: .015, pR: .05, vents: true, mobs: [11, 15, 14, 2, 3, 9], coop: true },
};
const ISLE_KEYS = Object.keys(ISLE_KINDS).filter(k => !ISLE_KINDS[k].coop);   // the battle's 5 kinds
// 形（world.js の shapeLand / islandBridges）。種類とは別に、これもランダム
const ISLE_SHAPES = {
  big:  { name: '大きな島', msg: '' },
  twin: { name: 'ふたつ島', msg: '島が2つ。2本の橋でつながっている' },
  lake: { name: '湖の島',   msg: 'まん中に湖。まわりを回って戦う' },
  arch: { name: '群島',     msg: '小さな島がたくさん。橋でつながっている' },
};
const SHAPE_KEYS = Object.keys(ISLE_SHAPES);
const ISLE_PARTS = ['theme', 'fth', 'pT', 'pTl', 'pR', 'pools', 'vents', 'wind', 'dark', 'panels', 'currents'];
let isleKind = 'grass', isleShape = 'big';
const isleName = () => ISLE_KINDS[isleKind].name + (isleShape === 'big' ? '' : '・' + ISLE_SHAPES[isleShape].name);
// 島を決める（spec＝[幅, 高さ, 種類, 種, 形]。おかしな値はふつうの島に）。変わったら true（MAPS.island を作り直す）
function setIsle(spec) {
  const a = Array.isArray(spec) ? spec : [];
  const size = [...ISLE_SIZES, ...COOP_SIZES_].find(([w, h]) => w === a[0] && h === a[1]) || ISLE_SIZES[0];   // (co-op's smaller islands too)
  const kind = ISLE_KINDS[a[2]] ? a[2] : 'grass', shape = ISLE_SHAPES[a[4]] ? a[4] : 'big', seed = Math.max(1, Math.min(2147483646, a[3] | 0 || 20261106));
  const S = SCENES.island;
  if (S.w === size[0] && S.h === size[1] && isleKind === kind && isleShape === shape && S.seed === seed) return false;
  for (const k of ISLE_PARTS) delete S[k];
  const K = ISLE_KINDS[kind];
  for (const k of ISLE_PARTS) if (K[k] !== undefined) S[k] = K[k];
  S.w = size[0]; S.h = size[1]; S.seed = seed; if (shape === 'big') delete S.shape; else S.shape = shape; S.oseed = (seed * 7 + 4242) % 2147483647 || 4242;
  isleKind = kind; isleShape = shape; delete MAPS.island; return true;
}
const isleNow = () => [SCENES.island.w, SCENES.island.h, isleKind, SCENES.island.seed, isleShape];
// 親：ゲームを始めるとき、人数で広さを、ランダムで種類と形を決めて島を作り直し、みんなを島のまん中に並べる（子の場所は 'start' で送る）
function pvpStartIsle() {
  const [w, h] = isleSizeFor(conns.size + 1);
  const D = debugOpts(), kind = ISLE_KEYS.includes(D.pvpIsle) ? D.pvpIsle : pickOne(ISLE_KEYS), shape = ISLE_SHAPES[D.pvpShape] ? D.pvpShape : pickOne(SHAPE_KEYS);   // (debug.html may choose)
  setIsle([w, h, kind, 1 + Math.floor(Math.random() * 2147483000), shape]); loadScene('island');
  const p = spawnPoint(me.slot); me.x = p.x; me.y = p.y;
  for (const rec of conns.values()) {
    const sp = spawnPoint(rec.slot), o = others.get(rec.conn.peer); rec.sp = sp;
    if (o) { o.x = o.dx = sp.x; o.y = o.dy = sp.y; }
  }
}
// 親：島の仕掛け（溶岩の炎・雷の線）。ストーリーのものをそのまま使う
function stepIsleTraps(now) { const S = SCENES.island; if (S.vents) stepVents(pvp, now); if (S.panels) stepPanels(pvp, now); }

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
// 秘宝：島に時々落ちる（約25秒ごと。島にある秘宝は2個まで、持っている分と合わせて4種類まで）。やられた人の秘宝はその場に落ちる
const PVP_RELICS = ['fire', 'wind', 'thunder', 'water'];
const PVP_RELIC_MS = 25000;
let pvp = { nextRelic: 0, over: false, endTimer: 0 };
// 島に時々出るアイテム（約12秒ごと、同時に3個まで）。数は出やすさ。鉄の靴は仕掛けのある島だけ、ランタンは雷の遺跡だけ、
// ハートのかけらは持っていない人がいて、落ちていないときだけ
const PVP_ITEM_POOL = { food: 24, drink: 20, amulet: 16, cloak: 12, iron: 12, hpiece: 8, power: 6, lantern: 14 };
function pvpItemPool() {
  const onGround = new Set([...pickups.values()].map(p => p.w));
  const ok = { iron: isleKind !== 'grass', lantern: isleKind === 'ruin', hpiece: !onGround.has('hpiece') && [...stats.values()].some(st => !st.heartP) };
  return Object.keys(PVP_ITEM_POOL).filter(k => ok[k] !== false);
}
function pickPvpItem() {
  const keys = pvpItemPool(), sum = keys.reduce((a, k) => a + PVP_ITEM_POOL[k], 0);
  let r = Math.random() * sum;
  for (const k of keys) { r -= PVP_ITEM_POOL[k]; if (r < 0) return k; }
  return keys[0];
}
// 対戦：鉄の靴の間は仕掛け（炎・床の電気）が効かない
const ironOn = (slot, now) => mode === 'pvp' && ((stats.get(slot) || {}).ironUntil || 0) > now;
function pvpReset(now) { clearTimeout(pvp.endTimer); pvp = { nextRelic: now + 15000, over: false, endTimer: 0 }; }   // (the first treasure after 15 s)
// 親：島の仕掛けと、時々落ちる秘宝（敵は出ない。2026-12-07b）
function stepPvp(now) {
  if (pvp.over) return;
  stepIsleTraps(now);
  if (now >= pvp.nextRelic) {
    pvp.nextRelic = now + PVP_RELIC_MS;
    const lying = [...pickups.values()].filter(pk => String(pk.w).startsWith('relic_')).length;
    if (lying < 2 && freeRelics().length) { const p = randomLandSpot(), k = pvpDropRelic(p.x, p.y); toastAll(RELICS[k].name + 'が島のどこかに落ちた！ 拾うとため攻撃が使える'); }
  }
}
// だれも持っていない・落ちていない秘宝
function freeRelics() {
  const taken = new Set();
  for (const st of stats.values()) for (const k of (st.prel || [])) taken.add(k);
  for (const pk of pickups.values()) if (String(pk.w).startsWith('relic_')) taken.add(pk.w.slice(6));
  return PVP_RELICS.filter(k => !taken.has(k));
}
// 親：秘宝を1つ落とす（だれも持っていない・落ちていないものから）
function pvpDropRelic(x, y) {
  const free = freeRelics(), k = pickOne(free.length ? free : PVP_RELICS);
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
  $('te-roll').replaceChildren(line('結果', 'te-h'), ...d.rows.map(([sl, , ko], i) => line((i + 1) + '位　' + name(sl) + (sl === me.slot ? '（あなた）' : '') + '　' + ko + '回倒した')),
    line('15秒後にロビーにもどります', 'te-h'));
  $('te-close').textContent = 'ロビーにもどる'; el.dataset.pvp = '1';
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(pvp.endTimer); pvp.endTimer = setTimeout(() => endRoom('対戦が終わりました'), isHost ? 16000 : 15000);   // (the host closes the room last)
}
// 対戦の進み具合（親→子）
function gameOut() { return { m: 'pvp', w: PVP_WIN, ik: isleKind, is: isleShape }; }
