// ================================================================================================
// js/combat.js — 攻撃・弾・ダメージ・落ちている物（武器・アイテム・宝箱）
// attacks for every weapon, shots flying, hitting enemies / players, picking things up
// (loaded 7/12: may use anything from the files loaded before it)
// ================================================================================================

// ---- 攻撃 --------------------------------------------------------
function addShot(d, trusted) {
  const id = String(d.id), slot = d.slot | 0;
  if (shots.has(id)) return null;
  let W;
  if (slot === 0) { if (!trusted) return null; W = { spd: +d.spd || 80, rng: +d.rng || 200, dmg: 1, proj: 'enemy' }; }
  else { if (!(slot >= 1 && slot <= MAX)) return null; W = WEAPONS[d.w]; if (!W || W.kind !== 'shot' || (d.w === 'windblade' && !d.ch) || (d.w === 'lightblade' && d.ch !== 'combo')) return null; }
  const v = Math.hypot(+d.vx, +d.vy) || 1;
  const sh = { id, sc: d.sc || SC, slot, w: slot === 0 ? 'enemy' : d.w, x: +d.x, y: +d.y, vx: d.vx / v * W.spd, vy: d.vy / v * W.spd, dist: 0,
    spd: W.spd * relicOf(d.ch, 'spd', 1), rng: W.rng * relicOf(d.ch, 'rng', 1), dmg: W.dmg * chargeMult(d.ch), ch: d.ch === 'combo' ? 'combo' : relicOf(d.ch, 'name', '') ? d.ch : '', pierce: (!!W.pierce || !!d.ch) && !W.blast, blast: W.blast ? W.blast * (d.ch ? 1.3 : 1) : 0, homing: !!W.homing, boom: !!W.boomerang, back: false, hits: new Set(), proj: W.proj, spin: 0 };
  if (!isFinite(sh.x) || !isFinite(sh.y)) return null;
  shots.set(id, sh);
  return sh;
}
// 秘宝が使えるモード（ストーリー「四つの秘宝」と対戦）
function relicMode() { return mode === 'pvp' || (mode === 'story' && storyId === 'new'); }
// 親：その人がその秘宝を持っているか（対戦は拾った秘宝、ストーリーは記録と部屋の共有）
function hasRelic(st, k) { return !!(st && RELICS[k]) && (mode === 'pvp' ? !!(st.prel && st.prel.has(k)) : hasCh(st.cleared, RELICS[k].ch)); }
// 対戦：プレイヤーに当たったときのダメージ（炎の秘宝のため攻撃は2）
function pvpDmg(ch) { return ch === 'fire' ? 2 : 1; }
// ため攻撃の威力の倍率（秘宝なしは1）
function chargeMult(ch) { return relicOf(ch, 'mult', 1); }
// 秘宝の設定の値（秘宝なし・知らない名前なら def）
function relicOf(ch, key, def) { const R = ch && typeof RELICS !== 'undefined' && RELICS[ch]; return R && R[key] !== undefined ? R[key] : def; }
// draw / spawn what an attack looks like (everyone runs this; the host also decides the hits)
function attackFx(a) {
  const W = WEAPONS[a.w]; if (!W) return;
  const now = performance.now(), base = Math.atan2(a.ay, a.ax);
  if (a.slot !== me.slot) { const o = otherBySlot(a.slot); if (o) o.atkT = now; }
  if (W.kind === 'shot') {
    (W.spread || [0]).forEach((da, i) => {
      const c = Math.cos(base + da), sn = Math.sin(base + da);
      addShot({ id: a.id + ':' + a.w + ':' + i, slot: a.slot, w: a.w, x: a.x + c * 8, y: a.y + sn * 6, vx: c, vy: sn, ch: a.ch });
    });
  } else {
    fx.push({ kind: W.kind, w: a.w, slot: a.slot, x: a.x, y: a.y, base, t: now, sc: SC, ch: a.ch });
    if (relicOf(a.ch, 'blade', false)) addShot({ id: a.id + ':wb', slot: a.slot, w: 'windblade', x: a.x + Math.cos(base) * 8, y: a.y + Math.sin(base) * 6, vx: Math.cos(base), vy: Math.sin(base), ch: a.ch });   // wind: a blade flies from a close-in weapon
  }
  if (relicOf(a.ch, 'zap', 0)) bossFx.push({ k: 'zapring', x: a.x, y: a.y, r: relicOf(a.ch, 'zap', 0), t: now });
  if (a.ch && RELICS[a.ch]) for (let i = 0; i < 8; i++) sparks.push({ x: a.x + (Math.random() - .5) * 18, y: a.y - 10 - Math.random() * 16, t: now + i * 25, col: RELICS[a.ch].col });
}
// 攻撃ボタン（会話中は文を進める／村では話しかける）
function fire(aimX, aimY, held) {
  if (dlgOpen) { if (!held) nextLine(); return; }                 // reading: the button turns pages
  if (mode === 'story' && talkTo && talkTo.door) { if (!held) doInteract(); return; }   // stairs (even where you can fight): the button examines them
  if (mode === 'story' && safePlace()) { if (!held && interact) doInteract(); return; }   // no fighting in the castle or villages
  const now = performance.now();
  me.w = charWeapon(me.c);
  const W = WEAPONS[me.w];
  if (screen !== 'play' || !peer || me.down || now - me.lastShot < cdOf(me.c, me.w) || now < (me.castUntil || 0)) return;
  if (W.kind === 'heal' && held) return;            // the heal staff starts only on a new press
  const charging = relicMode() && me.relic && W.kind !== 'heal';   // a treasure on the weapon: hold to charge, no auto-fire
  if (held && charging) return;
  if (aimX !== undefined) {
    const n = Math.hypot(aimX, aimY);
    if (n > 0.5) { me.aimX = aimX / n; me.aimY = aimY / n; me.dir = faceOf(aimX, aimY); }
  }
  me.lastShot = now; me.atkT = now;
  if (charging) me.chargeAt = now;                  // keep holding: a charged attack when you let go (see frame())
  if (W.kind === 'heal') { me.castUntil = now + W.cast; me.castId = me.slot + '-' + (shotSeq + 1) + '-' + (now | 0); target = null; }   // praying: keep the button down, stand still
  const a = { id: me.slot + '-' + (++shotSeq) + '-' + (now | 0), slot: me.slot, w: me.w, x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, ax: me.aimX, ay: me.aimY };
  if (isHost) performAttack(a, null);
  else {
    attackFx(a);                                   // show it right away
    if (hostConn && hostConn.open) hostConn.send({ t: 'atk', ...a });
  }
}
// ため攻撃を出す（長押しを離したとき）
function fireCharged() {
  const now = performance.now();
  if (screen !== 'play' || !peer || me.down || !me.relic || dlgOpen) return;
  me.lastShot = now; me.atkT = now;
  const a = { id: me.slot + '-' + (++shotSeq) + '-' + (now | 0), slot: me.slot, w: me.w, x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, ax: me.aimX, ay: me.aimY, ch: me.relic };
  if (isHost) performAttack(a, null);
  else { attackFx(a); if (hostConn && hostConn.open) hostConn.send({ t: 'atk', ...a }); }
}
// host: resolve an attack with the weapon the host has on record
function performAttack(a, fromPeer) {
  const st = stats.get(a.slot), now = performance.now();
  if (!st || st.down) return;
  const wk = charWeapon(st.c), W = WEAPONS[wk];     // every character has its own weapon, for good
  st.weapon = wk;
  if (now - st.lastAtk < cdOf(st.c, wk) * 0.75) return;      // too fast: ignore
  if (mode === 'pvp' && pvp.over) return;                    // the battle is over
  st.lastAtk = now;
  // a charged attack counts only with a treasure this player has and has put on, and not too often
  const R = a.ch && typeof RELICS !== 'undefined' && RELICS[a.ch];
  const ch = R && st.relic === a.ch && hasRelic(st, a.ch) && now - (st.lastCh || 0) > CHARGE_MS * .8 ? a.ch : '';
  if (ch) st.lastCh = now;
  const att = { ...a, w: wk, ch };
  broadcast({ t: 'atk', ...att }, wk === a.w && ch === (a.ch || '') ? fromPeer : null);   // the attacker already drew it, unless the host changed it
  attackFx(att);
  const W2 = ch ? { ...W, dmg: W.dmg * chargeMult(ch), reach: W.reach * 1.3, radius: W.radius * 1.3, arc: Math.min(Math.PI, (W.arc || 0) * 1.2) } : W;   // charged: stronger and a bit wider
  if (ch && storyId === 'new' && mode === 'story') tryCombo(a.slot, ch, now);
  if (ch && RELICS[ch].buff) {                     // light: friends around you (and you) hit harder for a while
    const src = playerTargets().find(q => q.slot === a.slot), sl = [];
    if (src) for (const p of alivePlayers()) { if (mode === 'pvp' && p.slot !== a.slot) continue; if (Math.hypot(p.x - src.x, (p.y - src.y) / .6) > RELICS[ch].buff) continue; const s2 = stats.get(p.slot); if (s2) { s2.buffUntil = now + RELICS[ch].buffMs; sl.push(p.slot); } }
    sendBossFx('buff', a.x, a.y, { r: RELICS[ch].buff, sl });
  }
  if (ch && RELICS[ch].zap) {                      // thunder: lightning on every enemy around you
    const p = playerTargets().find(q => q.slot === a.slot);
    if (p) for (const e of [...enemies.values()]) { if (e.sc !== SC) continue; const D = eDims(e); if (Math.hypot(e.x - p.x, (e.y - D.hh / 2 - (p.y - 8)) / .7) <= RELICS[ch].zap + D.hw) hitEnemy(e, a.slot, RELICS[ch].zapDmg, '', true, ch); }
    if (p && mode === 'pvp') for (const t of playerTargets()) if (t.slot !== a.slot && Math.hypot(t.x - p.x, (t.y - p.y) / .7) <= RELICS[ch].zap + 6) damagePlayer(t.slot, t.x - p.x, t.y - p.y, a.slot, '', now, true);   // battle: other players too
  }
  if (ch && RELICS[ch].heal && now - (st.lastWaterHeal || -1e9) > RELICS[ch].healCd) {   // water: heal friends around you (now and then)
    st.lastWaterHeal = now;
    const src = playerTargets().find(q => q.slot === a.slot), healed = [];
    if (src) for (const p of alivePlayers()) {
      if (mode === 'pvp' && p.slot !== a.slot) continue;
      if (Math.hypot(p.x - src.x, (p.y - src.y) / .6) > RELICS[ch].heal) continue;
      const s2 = stats.get(p.slot); if (s2 && s2.life < lifeMaxOf(s2)) { s2.life++; healed.push(p.slot); }
    }
    const m = { t: 'heal', slot: a.slot, x: Math.round(a.x), y: Math.round(a.y), healed, r: RELICS[ch].heal };
    if (healed.length) { broadcast(m); if (SC === curScene) onHealFx(m); }
  }
  if (W.kind === 'melee') resolveMelee(att, W2, now);
  else if (W.kind === 'slam') { const sc = SC; setTimeout(() => withMap(sc, () => resolveSlam(att, W2)), W.delay); }
  else if (W.kind === 'heal') { const sc = SC; st.castUntil = now + W.cast; st.castId = att.id; setTimeout(() => withMap(sc, () => resolveHeal(att, W)), W.cast); }
  syncFromStats();
}
// ---- 合体技 --------------------------------------------------------
// 親：ため攻撃のたびに、近くの仲間が違う秘宝で0.7秒以内にため攻撃していたら合体技
function tryCombo(slot, ch, now) {
  const src = playerTargets().find(p => p.slot === slot), st = stats.get(slot); if (!src || !st) return;
  Object.assign(st, { chAt: now, chRelic: ch, chX: src.x, chY: src.y, chSc: SC });
  for (const [sl, o] of stats) {
    if (sl === slot || o.chSc !== SC || !o.chAt || now - o.chAt > 700 || o.chRelic === ch) continue;
    if (Math.hypot(o.chX - src.x, o.chY - src.y) > 110) continue;
    o.chAt = 0; st.chAt = 0;
    doCombo([ch, o.chRelic].sort().join('+'), (o.chX + src.x) / 2, (o.chY + src.y) / 2, slot, now);
    return;
  }
}
// 親：合体技の効果（x, y = 2人のまん中）
function doCombo(key, x, y, by, now) {
  const C = COMBOS[key]; if (!C) return;
  const foes = r => [...enemies.values()].filter(e => e.sc === SC && Math.hypot(e.x - x, (e.y - y) / .7) <= r);
  const near = (p, r) => Math.hypot(p.x - x, (p.y - y) / .6) <= r;
  const healIn = (r, n = 1) => {              // friends in range (r = Infinity: everyone here) get n lives back
    const healed = [];
    for (const p of alivePlayers()) { if (!near(p, r)) continue; const s2 = stats.get(p.slot); if (s2 && s2.life < lifeMaxOf(s2)) { s2.life = Math.min(lifeMaxOf(s2), s2.life + n); healed.push(p.slot); } }
    if (healed.length) { const m = { t: 'heal', slot: by, x: Math.round(x), y: Math.round(y), healed, r: r === Infinity ? 0 : r }; broadcast(m); if (SC === curScene) onHealFx(m); }
  };
  // stronger with more treasures: +25% per treasure (fire/wind/thunder/water) of whoever here has the most (4 → x2)
  const M = storyId === 'new' ? 1 + .25 * Math.max(0, ...[...stats.values()].filter(st => (st.sc || 'island') === SC).map(st => relicCount(st.cleared))) : 1;
  let r = 130;
  if (key === 'thunder+wind') {               // 嵐: lightning jumps from enemy to enemy (6 of them)
    const pts = [[Math.round(x), Math.round(y)]]; let from = { x, y }; const left = [...enemies.values()].filter(e => e.sc === SC);
    for (let i = 0; i < 6 && left.length; i++) {
      left.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
      const e = left.shift(); if (Math.hypot(e.x - from.x, e.y - from.y) > 240) break;
      pts.push([Math.round(e.x), Math.round(e.y - 10)]); hitEnemy(e, by, 4 * M, '', true, 'combo'); from = e;
    }
    sendBossFx('chain', x, y, { pts }); r = 60;
  }
  else if (key === 'fire+wind') { r = 140; for (const e of foes(r)) hitEnemy(e, by, 6 * M, '', true, 'combo'); }
  else if (key === 'water+wind') { r = 200; healIn(Infinity); }
  else if (key === 'fire+thunder') { r = 120; for (const e of foes(r)) hitEnemy(e, by, 8 * M, '', true, 'combo'); }
  else if (key === 'thunder+water') { r = 130; for (const e of foes(r)) hitEnemy(e, by, 3 * M, '', true, 'combo'); healIn(r); }
  else if (key === 'fire+water') {             // 蒸気: enemies can't move for 3 s, friends can't be hurt for 2.5 s
    r = 140; for (const e of foes(r)) { hitEnemy(e, by, 3 * M, '', true, 'combo'); if (enemies.has(e.id) && !(e.shield > 0)) e.stunUntil = Math.max(e.stunUntil || 0, now + 3000); }
    for (const p of alivePlayers()) if (Math.hypot(p.x - x, (p.y - y) / .6) <= r) { const s2 = stats.get(p.slot); if (s2) s2.invUntil = Math.max(s2.invUntil, now + 2500); }
  }
  else r = doComboLD(key, x, y, by, now, foes, near, healIn, M);   // the light / dark treasures' combos
  sendBossFx('combo', x, y, { r, c: key, m: Math.round(M * 100) / 100 });
  syncFromStats();
}
// 親：光・闇の秘宝の合体技（返すのは輪の大きさ）
let comboSeq = 0;
function doComboLD(key, x, y, by, now, foes, near, healIn, M) {
  const here = () => [...enemies.values()].filter(e => e.sc === SC);
  const hit = (e, d) => { hitEnemy(e, by, d * M, '', true, 'combo'); return enemies.has(e.id); };   // false: it was beaten
  if (key === 'fire+light') {                 // 聖火: burn around, friends around hit harder for 6 s
    const sl = [];
    for (const e of foes(140)) hit(e, 6);
    for (const p of alivePlayers()) if (near(p, 140)) { const s2 = stats.get(p.slot); if (s2) { s2.buffUntil = now + RELICS.light.buffMs; sl.push(p.slot); } }
    sendBossFx('buff', x, y, { r: 140, sl }); return 140;
  }
  if (key === 'light+wind') {                 // 光の羽: 8 blades of light fly out
    const id = 'cb' + by + '-' + (++comboSeq) + '-' + (now | 0);
    lightBlades({ id, slot: by, x, y, sc: SC }, M); sendBossFx('blades', x, y, { id, slot: by }); return 70;
  }
  if (key === 'light+thunder') {              // 裁きの光: a pillar of light on the toughest enemy here
    const e = here().sort((a, b) => b.hp - a.hp)[0];
    if (e) { sendBossFx('pillar', e.x, e.y); hit(e, 12); }
    return 60;
  }
  if (key === 'light+water') {                // 聖なる泉: +2 lives around, and the downed get up
    healIn(140, 2);
    for (const p of playerTargets()) { const s2 = stats.get(p.slot); if (s2 && s2.down && near(p, 140)) s2.downUntil = now; }
    return 140;
  }
  if (key === 'dark+fire') {                  // 黒い炎: 4 now, then 1 a second for 5 s
    for (const e of foes(130)) if (hit(e, 4)) { e.burnUntil = now + 5000; e.burnNext = now + 1000; e.burnBy = by; e.burnDmg = M; }
    return 130;
  }
  if (key === 'dark+wind') {                  // 闇の竜巻: pulled to the middle for 2 s
    for (const e of foes(180)) if (hit(e, 3) && !(e.shield > 0)) { e.pullUntil = now + 2000; e.pullX = x; e.pullY = y; }
    sendBossFx('vortex', x, y, { r: 180 }); return 180;
  }
  if (key === 'dark+thunder') {               // 呪いの雷: like 嵐, and every enemy hit is weakened for 6 s
    const pts = [[Math.round(x), Math.round(y)]]; let from = { x, y }; const left = here();
    for (let i = 0; i < 6 && left.length; i++) {
      left.sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
      const e = left.shift(); if (Math.hypot(e.x - from.x, e.y - from.y) > 240) break;
      pts.push([Math.round(e.x), Math.round(e.y - 10)]);
      if (hit(e, 4) && !(e.shield > 0)) e.weakUntil = Math.max(e.weakUntil || 0, now + RELICS.dark.weaken);
      from = e;
    }
    sendBossFx('chain', x, y, { pts, c: 'dark' }); return 60;
  }
  if (key === 'dark+water') {                 // 命の吸収: 4 to the enemies around, friends get back what was drained
    const n = foes(130).filter(e => { hit(e, 4); return true; }).length;
    if (n) healIn(130, n >= 3 ? 2 : 1);
    return 130;
  }
  if (key === 'dark+light') {                 // 黄昏: breaks every barrier around at once, then 10
    for (const e of foes(160)) {
      if (e.shield > 0) { e.shield = 0; e.stunUntil = now + 4500; sendBossFx('shieldbreak', e.x, e.y); }
      hit(e, 10);
    }
    return 160;
  }
  return 130;
}
// 光の羽の8本の刃（親もみんなも同じものを飛ばす）
function lightBlades(d, M) {
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const sh = addShot({ id: d.id + ':' + i, slot: d.slot, w: 'lightblade', x: d.x + c * 8, y: d.y + s * 6, vx: c, vy: s, ch: 'combo', sc: d.sc });
    if (sh && M) sh.dmg *= M;                     // (the host decides the hits)
  }
}
// いやしの杖：祈り終わったとき、丸の中で生きている仲間（自分も）をライフ1回復
function resolveHeal(att, W) {
  const st = stats.get(att.slot);
  if (!st || st.down || st.castId !== att.id) return;   // let go of the button, or got hit: the prayer failed
  st.castId = null; st.castUntil = 0;
  const me_ = playerTargets().find(p => p.slot === att.slot); if (!me_) return;
  const healed = [];
  for (const p of alivePlayers()) {
    if (Math.hypot(p.x - me_.x, (p.y - me_.y) / .6) > W.radius) continue;
    const s2 = stats.get(p.slot);
    if (s2 && !s2.down && s2.life < lifeMaxOf(s2)) { s2.life++; healed.push(p.slot); }
  }
  const m = { t: 'heal', slot: att.slot, x: Math.round(me_.x), y: Math.round(me_.y), healed };
  broadcast(m); if (SC === curScene) onHealFx(m);
  syncFromStats();
}
// 親：祈りが途切れた（ボタンを離した／攻撃を受けた）
function cancelCast(slot, why) {
  const st = stats.get(slot);
  if (!st || !st.castId) return;
  st.castId = null; st.castUntil = 0;
  const m = { t: 'castx', slot, why };
  broadcast(m); if (SC === curScene) onCastX(m);
}
// 祈りが途切れたときの表示（全員のブラウザで動く）
function onCastX(d) {
  fx = fx.filter(f => !(f.kind === 'heal' && f.slot === d.slot));
  if (d.slot === me.slot) { me.castUntil = 0; me.castId = null; }   // (no message: the circle just disappears)
}
// 子：自分でボタンを離した → 親に知らせる（親なら自分で取り消す）
function releaseCast() {
  if (!me.castUntil) return;
  if (isHost) withMap(curScene, () => cancelCast(me.slot, 'release'));
  else { onCastX({ slot: me.slot, why: 'release' }); if (hostConn && hostConn.open) hostConn.send({ t: 'castx' }); }
}
// 回復したときの表示（全員のブラウザで動く）
let healFx = [];                        // what a heal looks like: sparkles and "+1" on each person healed, a ring where it came from
function onHealFx(d) {
  const now = performance.now(), healed = Array.isArray(d.healed) ? d.healed : [];
  if (+d.r > 0) healFx.push({ k: 'ring', x: +d.x, y: +d.y, r: +d.r, t: now });
  for (const sl of healed) healFx.push({ k: 'p', slot: sl, t: now });
  if (healed.includes(me.slot)) toast(d.slot === me.slot ? 'いやしの力：' + healed.length + '人のライフが1回復した' : slotName(d.slot) + 'のいやしの力でライフが1回復した');
}
// ナイフ・刀：前の扇形に当たったか
function resolveMelee(att, W, now) {
  const ox = att.x, oy = att.y - 12, base = Math.atan2(att.ay, att.ax);
  const inArc = (tx, ty, rad) => {
    const dx = tx - ox, dy = ty - oy, d = Math.hypot(dx, dy);
    if (d > W.reach + rad) return false;
    return d < rad + 3 || angleDiff(Math.atan2(dy, dx), base) <= W.arc;
  };
  for (const e of [...enemies.values()]) { if (e.sc !== SC) continue; const D = eDims(e); if (inArc(e.x, e.y - D.hh / 2, D.hw)) hitEnemy(e, att.slot, W.dmg, '', true, att.ch); }
  if (mode === 'pvp') for (const t of playerTargets()) if (t.slot !== att.slot && inArc(t.x, t.y - 12, 7)) damagePlayer(t.slot, t.x - att.x, t.y - att.y, att.slot, '', now, true, pvpDmg(att.ch));
}
// 大ハンマー：周りの円に当たったか
function resolveSlam(att, W) {
  if (!isHost) return;
  const st = stats.get(att.slot); if (!st || st.down) return;
  const p = att.slot === me.slot ? me : otherBySlot(att.slot); if (!p) return;
  const now = performance.now(), cx = p.x, cy = p.y - 8;
  for (const e of [...enemies.values()]) { if (e.sc !== SC) continue; const D = eDims(e); if (Math.hypot(e.x - cx, e.y - D.hh / 2 - cy) <= W.radius + D.hw) hitEnemy(e, att.slot, W.dmg, '', true, att.ch); }
  if (mode === 'pvp') for (const t of playerTargets()) if (t.slot !== att.slot && Math.hypot(t.x - cx, t.y - 12 - cy) <= W.radius + 6) damagePlayer(t.slot, t.x - cx, t.y - cy, att.slot, '', now, true, pvpDmg(att.ch));
}
// 敵にダメージ（倒れたら撃破数・落とし物・武器の番人の武器）
function hitEnemy(e, by, dmg, shotId, keep, ch) {
  const T = ENEMY_TYPES[e.type];
  if (e.shield > 0) {                                // 魔王's dark barrier: only a charged attack (or a combo) takes it down
    if (shotId && !keep) shots.delete(shotId);
    const nowT = performance.now(); e.shieldHit = e.shieldHit || {};
    if (ch && nowT - (e.shieldHit[by] || 0) > 400) { e.shieldHit[by] = nowT; e.shield--; if (e.shield <= 0) { e.shield = 0; e.stunUntil = performance.now() + 4500; sendBossFx('shieldbreak', e.x, e.y); } }
    else if (performance.now() > (e.blockMsg || 0)) { e.blockMsg = performance.now() + 4000; sendNote(by, 'バリアにはじかれた！ 秘宝を付けて、攻撃ボタンを長押しして離す「ため攻撃」で壊そう'); }
    const msg = { t: 'ehit', id: shotId || '', keep: !!keep, eid: e.id, hp: e.hp, x: e.x, y: e.y - eDims(e).hh * .6 };
    broadcast(msg); if (SC === curScene) onEhit(msg);
    return;
  }
  if (e.stunUntil && performance.now() < e.stunUntil && e.boss) dmg *= 1.5;   // stunned: hits hurt more
  { const t = performance.now(), ast = stats.get(by);
    if (ast && ast.buffUntil > t) dmg *= 1.5;            // light treasure: this player is powered up
    if (e.weakUntil > t) dmg *= 1.5;                      // dark treasure: this enemy is weakened
    if (ch && relicOf(ch, 'weaken', 0)) e.weakUntil = t + RELICS[ch].weaken; }
  e.hp = Math.round((e.hp - dmg) * 100) / 100;      // half-damage weapons: keep the numbers tidy
  if (shotId && !keep) shots.delete(shotId);
  const st = stats.get(by);
  if (T.mid && !e.aggro) wakeMids(e);
  if (e.hp <= 0) {
    enemies.delete(e.id); if (st && mode !== 'pvp') st.ko++;   // (a battle counts players knocked out)
    if (T.mid && mode === 'pvp') {        // battle: a bigger monster drops a treasure
      const k = pvpDropRelic(e.x, e.y);
      toast(slotName(by) + 'が' + T.name + 'を倒した！ ' + RELICS[k].name + 'が落ちた');
    }
    else if (T.mid) {                         // drops a weapon to keep (one per person per visit)
      dropItem('food', e.x - 8, e.y); dropItem('drink', e.x + 8, e.y);   // (weapons are fixed per character now)
      if (SC === curScene) toast(slotName(by) + 'が' + T.name + 'を倒した！ ケーキとメロンソーダを落とした');
    }
    else if (e.boss && mode === 'story') { toast(slotName(by) + 'が' + (BOSS_NAMES[e.type] || 'ボス') + 'を倒した！'); dropItem('food', e.x, e.y); }
    else if (e.boss) { toast(slotName(by) + 'が' + (BOSS_NAMES[e.type] || 'ボス') + 'を倒した！'); dropItem('food', e.x - 12, e.y); dropItem('drink', e.x + 12, e.y); }
    else if (mode === 'story') {                  // story: small enemies never drop weapons
      const r = Math.random();
      if (r < 0.08) dropItem('food', e.x, e.y); else if (r < 0.14) dropItem('drink', e.x, e.y);
    } else {
      const r = Math.random(), f = mode === 'pvp' ? .25 : .08, dr = mode === 'pvp' ? .45 : .20;   // battle: small fry drop more
      if (r < f) dropItem('food', e.x, e.y);
      else if (r < dr) dropItem('drink', e.x, e.y);
    }
  }
  const msg = { t: 'ehit', id: shotId || '', keep: !!keep, eid: e.id, hp: e.hp, x: e.x, y: e.y - eDims(e).hh * .6 };
  broadcast(msg); if (SC === curScene) onEhit(msg); syncFromStats();
}
function nearestFoe(sh, maxD) {    // for homing shots
  let best = null, bd = maxD;
  if (mode !== 'pvp') {
    for (const e of enemies.values()) { if (isHost && e.sc !== SC) continue; const x = isHost ? e.x : e.dx, y = isHost ? e.y : e.dy, d = Math.hypot(x - sh.x, y - sh.y); if (d < bd) { bd = d; best = { x, y }; } }
  } else {
    for (const e of enemies.values()) { if (isHost && e.sc !== SC) continue; const x = isHost ? e.x : e.dx, y = isHost ? e.y : e.dy, d = Math.hypot(x - sh.x, y - sh.y); if (d < bd) { bd = d; best = { x, y }; } }
    const cand = [{ slot: me.slot, x: me.x, y: me.y, down: me.down }, ...[...others.values()].filter(o => (o.sc || 'island') === SC).map(o => ({ slot: o.slot, x: o.dx, y: o.dy, down: o.down }))];
    for (const c of cand) { if (c.slot === sh.slot || c.down) continue; const d = Math.hypot(c.x - sh.x, c.y - sh.y); if (d < bd) { bd = d; best = c; } }
  }
  return best;
}

// 親：ロケットの爆発。まわりの敵全部（対戦では撃った人以外のプレイヤー）に当たる
function explodeShot(sh) {
  const r = sh.blast, now = performance.now();
  sendBossFx('blast', sh.x, sh.y, { r: Math.round(r), sid: sh.id });
  for (const e of [...enemies.values()]) { if (e.sc !== SC) continue; const D = eDims(e); if (Math.hypot(e.x - sh.x, (e.y - D.hh / 2 - (sh.y - 12)) / .8) <= r + D.hw) hitEnemy(e, sh.slot, sh.dmg, '', true, sh.ch); }
  if (mode === 'pvp') for (const t of playerTargets()) if (t.slot !== sh.slot && Math.hypot(t.x - sh.x, (t.y - sh.y) / .8) <= r + 6) damagePlayer(t.slot, t.x - sh.x, t.y - sh.y, sh.slot, '', now, true, pvpDmg(sh.ch));
}
// ---- 弾 ----------------------------------------------------------
// 飛んでいる弾を動かして、当たりを調べる（親）
function stepShots(dt, now) {
  for (const sh of shots.values()) {
    if (sh.sc && sh.sc !== SC) continue;        // the host runs each place separately
    if (sh.homing) {
      const f = nearestFoe(sh, 140);
      if (f) {
        const cur = Math.atan2(sh.vy, sh.vx), want = Math.atan2(f.y - sh.y, f.x - sh.x);
        let d = want - cur; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
        const na = cur + Math.max(-4.5 * dt, Math.min(4.5 * dt, d));
        sh.vx = Math.cos(na) * sh.spd; sh.vy = Math.sin(na) * sh.spd;
      }
    }
    if (sh.boom && sh.back) {      // fly back to the thrower
      const o = sh.slot === me.slot ? me : otherBySlot(sh.slot);
      const ox = o ? (o === me ? me.x : o.dx) : sh.x, oy = o ? (o === me ? me.y : o.dy) : sh.y, d = Math.hypot(ox - sh.x, oy - sh.y);
      if (!o || d < 10) { shots.delete(sh.id); continue; }
      sh.vx = (ox - sh.x) / d * sh.spd; sh.vy = (oy - sh.y) / d * sh.spd;
    }
    sh.x += sh.vx * dt; sh.y += sh.vy * dt; sh.dist += sh.spd * dt; sh.spin += dt * 18;
    if (sh.blast && (obstacleAt(sh.x, sh.y) || sh.dist > sh.rng)) { if (isHost) explodeShot(sh); shots.delete(sh.id); continue; }   // a rocket: bursts at a tree or at the end of its flight
    if (obstacleAt(sh.x, sh.y)) {  // trees and rocks stop shots
      if (sh.boom && !sh.back) { sh.back = true; sh.hits.clear(); } else { shots.delete(sh.id); continue; }
    }
    if (sh.dist > sh.rng) {
      if (sh.boom && !sh.back) { sh.back = true; sh.hits.clear(); }
      else if (!sh.boom || sh.dist > sh.rng * 3.5) { shots.delete(sh.id); continue; }
    }
    if (!isHost) continue;                      // only the host decides hits
    const oy = sh.y - 12;                       // where the shot is drawn
    if (sh.slot !== 0) {                        // player shots hit enemies (and, in a battle, other players too)
      for (const e of [...enemies.values()]) {
        if (e.sc !== SC || sh.hits.has('e' + e.id)) continue;
        const D = eDims(e);
        if (Math.abs(sh.x - e.x) <= D.hw + 3 && oy >= e.y - D.hh - 6 && oy <= e.y + 4) {
          if (sh.blast) { explodeShot(sh); shots.delete(sh.id); break; }   // a rocket bursts on the first enemy it meets
          sh.hits.add('e' + e.id);
          hitEnemy(e, sh.slot, sh.dmg, sh.id, sh.pierce, sh.ch);
          if (!sh.pierce) break;
        }
      }
      if (mode !== 'pvp' || !shots.has(sh.id)) continue;
    }
    for (const t of playerTargets()) {
      if (t.slot === sh.slot || sh.hits.has('p' + t.slot)) continue;
      if (Math.abs(sh.x - t.x) <= 9 && oy >= t.y - 30 && oy <= t.y + 2) {
        if (sh.blast) { explodeShot(sh); shots.delete(sh.id); break; }
        if (damagePlayer(t.slot, sh.vx, sh.vy, sh.slot, sh.id, now, sh.pierce, sh.slot ? pvpDmg(sh.ch) : 1)) { sh.hits.add('p' + t.slot); if (!sh.pierce) break; }
      }
    }
  }
}

// ---- 落ちている物 ------------------------------------------------
// 親：宝箱があけられた → この部屋では二度と出さず、部屋にいる全員の記録にも「あけた」と残す
const roomChests = new Set();
function chestGone(key) {
  if (!key) return;
  roomChests.add(key);
  for (const st of stats.values()) st.chests.add(key);
  const m = { t: 'chestgone', key };
  for (const { conn } of conns.values()) if (conn.open) conn.send(m);
  onChestGone(m);
}
// 宝箱がなくなったことを自分の記録に残す（全員のブラウザで動く）
function onChestGone(d) {
  const k = String(d.key || '');
  if (k && mode === 'story' && !save.chests.includes(k)) { save.chests.push(k); writeSave(); }
}
// 地面に物を置く（武器・アイテム・宝箱）
function spawnPickup(w, x, y, extra) {
  const here = [...pickups.values()].filter(p => p.sc === SC);   // at most 10 things on the ground per place; chests and kept weapons stay
  if (here.length >= 10) { const old = here.find(p => p.w !== 'tchest' && !p.keep); if (old) pickups.delete(old.id); }
  const id = ++pickSeq; pickups.set(id, { id, w, x, y, sc: SC, ...(extra || {}) }); return id;
}
// ランダムな武器
function randomWeapon() { return pickOne(PICK_WEAPONS); }
// 敵が倒れた場所に落とし物
function dropAt(key, x, y) {
  for (let i = 0; i < 12; i++) { const px = x + (Math.random() - .5) * 24 * (i > 0), py = y + (Math.random() - .5) * 16 * (i > 0); if (canStand(px, py)) { spawnPickup(key, px, py); return; } }
}
function dropWeapon(x, y) { dropAt(randomWeapon(), x, y); }
function dropItem(key, x, y) { dropAt(key, x, y); }
function stepPickups(now) {      // host
  if (mode === 'pvp' && now >= nextItemSpawn) {
    nextItemSpawn = now + 12000;
    if ([...pickups.values()].filter(p => ITEMS[p.w]).length < 2) { const p = randomLandSpot(); spawnPickup(Math.random() < .5 ? 'food' : 'drink', p.x, p.y); }
  }
  for (const pk of [...pickups.values()]) {
    if (pk.sc !== SC) continue;
    for (const t of alivePlayers()) {
      if (Math.abs(t.x - pk.x) < 11 && Math.abs(t.y - pk.y) < 9) {
        const st = stats.get(t.slot);
        let w = pk.w, chest = 0;
        if (pk.w === 'tchest') {             // a treasure chest: whoever opens it first gets it, then it is gone for everyone
          pickups.delete(pk.id);
          chestGone(pk.key);
          if (pk.heart) {                    // the heart chest: one more life, for good (saved by the opener)
            st.lm = lifeMaxOf(st) + 1; st.life = st.lm;
            const m = { t: 'pick', id: pk.id, slot: t.slot, w: 'tchest', item: 'heart', key: pk.key };
            broadcast(m); if (SC === curScene) onPick(m); syncFromStats();
            break;
          }
          const item = Math.random() < .5 ? 'food' : 'drink';
          spawnPickup(item, pk.x, pk.y + 14);
          const m = { t: 'pick', id: pk.id, slot: t.slot, w: 'tchest', item, key: pk.key };
          broadcast(m); if (SC === curScene) onPick(m);
          break;
        }
        if (String(pk.w).startsWith('relic_')) {   // battle: a treasure, usable right away
          const k = pk.w.slice(6); if (!RELICS[k]) continue;
          st.prel = st.prel || new Set(); st.prel.add(k);
          pickups.delete(pk.id);
          const m = { t: 'pick', id: pk.id, slot: t.slot, w: pk.w }; broadcast(m); if (SC === curScene) onPick(m);
          const m2 = { t: 'prel', slot: t.slot, rs: [...st.prel] }; if (!sendTo(t.slot, m2)) onPvpRelics(m2);
          break;
        }
        if (pk.w === 'food') { if (st.life >= lifeMaxOf(st)) continue; st.life++; }     // full life: leave the cake for someone else
        else if (pk.w === 'drink') st.fastUntil = now + FAST_MS;
        else if (pk.keep) {                    // story: a mid-boss's weapon, kept forever (one per person per visit)
          const ckey = SC + ':' + areaOf(SC).inst;
          if (st.chestSq === ckey) { if (!st.chestHint) { st.chestHint = true; sendNote(t.slot, 'ここの武器はもう1つ拾いました。残りは仲間のぶんです'); } continue; }
          st.chestSq = ckey; st.chestHint = false;
          st.owned.add(w); st.weapon = w; st.ammo = 0; chest = 1;
        }
        else { st.weapon = pk.w; st.ammo = WEAPON_USES; }
        const msg = { t: 'pick', id: pk.id, slot: t.slot, w, chest };
        pickups.delete(pk.id);
        broadcast(msg); if (SC === curScene) onPick(msg); syncFromStats();
        break;
      }
    }
  }
}
// 拾ったときの表示（全員のブラウザで動く）
function onPick(d) {
  pickups.delete(d.id);
  if (String(d.w).startsWith('relic_')) {        // battle: someone picked up a treasure
    const k = d.w.slice(6), R = RELICS[k]; if (!R) return;
    const p = d.slot === me.slot ? me : otherBySlot(d.slot);
    if (p) for (let i = 0; i < 10; i++) sparks.push({ x: (p === me ? me.x : p.dx) + (Math.random() - .5) * 18, y: (p === me ? me.y : p.dy) - 10 - Math.random() * 16, t: performance.now() + i * 25, col: R.col });
    if (d.slot === me.slot) { me.prel = me.prel || new Set(); me.prel.add(k); setRelic(k); banner(R.name + 'を手に入れた！<small>攻撃ボタンを長押しして離すと、ため攻撃（' + (k === 'fire' ? 'プレイヤーに2ダメージ' : R.text) + '）<br>やられると落としてしまう</small>', 4000); }
    else toast(slotName(d.slot) + 'が' + R.name + 'を拾った！');
    return;
  }
  if (d.w === 'tchest') {
    sparks.push({ x: d.x || me.x, y: me.y - 14, t: performance.now(), col: '255, 215, 90' });
    if (d.item === 'heart') {
      if (d.slot === me.slot) {
        banner('いのちのハート！<small>ライフの上限が1つ増えた（ずっと続きます）</small>', 3500);
        save.hearts = (save.hearts | 0) + 1;
        if (d.key && !save.chests.includes(d.key)) save.chests.push(String(d.key));
        writeSave();
      } else toast(slotName(d.slot) + 'が宝箱から「いのちのハート」を見つけた！');
      refreshListIfChanged();
      return;
    }
    if (d.slot === me.slot) {
      toast('宝箱をあけた！ ' + (ITEMS[d.item] ? ITEMS[d.item].name : '') + 'が出てきた');
      if (d.key && !save.chests.includes(d.key)) { save.chests.push(String(d.key)); writeSave(); }
    }
    return;
  }
  const it = ITEMS[d.w];
  if (it) {
    const p = d.slot === me.slot ? me : otherBySlot(d.slot);
    if (p) sparks.push({ x: p === me ? me.x : p.dx, y: (p === me ? me.y : p.dy) - 14, t: performance.now(), col: d.w === 'food' ? '255, 120, 140' : '120, 240, 140' });
    if (d.slot === me.slot) {
      if (d.w === 'food') me.life = Math.min(lifeMaxOf(me), me.life + 1); else me.fastUntil = performance.now() + FAST_MS;
      toast(it.name + '：' + it.text);
    } else if (p && d.w === 'drink') p.fs = FAST_MS;
    refreshListIfChanged();
    return;
  }
  const W = WEAPONS[d.w]; if (!W) return;
  if (d.chest) {
    const p = d.slot === me.slot ? me : otherBySlot(d.slot);
    if (p) sparks.push({ x: p === me ? me.x : p.dx, y: (p === me ? me.y : p.dy) - 14, t: performance.now(), col: '255, 215, 90' });
    if (d.slot === me.slot) {
      me.w = d.w; me.ammo = 0;
      if (!save.weapons.includes(d.w)) save.weapons.push(d.w);
      writeSave();
      banner(W.name + 'を手に入れた！<small>威力 ' + W.dmg + '（ナイフは1）／ずっと使える／「持ちかえ」かQキーで切りかえ</small>', 3500);
    } else { const o = otherBySlot(d.slot); if (o) o.w = d.w; toast(slotName(d.slot) + 'が' + W.name + 'を手に入れた！'); }
    refreshListIfChanged();
    return;
  }
  if (d.slot === me.slot) { me.w = d.w; me.ammo = WEAPON_USES; toast(W.name + 'を手に入れた！（' + WEAPON_USES + '回使えます）'); }
  else { const o = otherBySlot(d.slot); if (o) o.w = d.w; }
  refreshListIfChanged();
}
// 子：親から届いた地面の物の一覧
function applyPickups(list) {
  pickups.clear();
  for (const [id, w, x, y] of list) if (WEAPONS[w] || ITEMS[w] || w === 'chest' || w === 'tchest' || (String(w).startsWith('relic_') && RELICS[String(w).slice(6)])) pickups.set(id, { id, w, x, y, sc: curScene });
}

// ---- プレイヤーへのダメージ --------------------------------------
function playerTargets() {            // players standing in the map being simulated (SC)
  const L = [];
  if (curScene === SC) L.push({ slot: me.slot, x: me.x, y: me.y });
  for (const o of others.values()) if ((o.sc || 'island') === SC) L.push({ slot: o.slot, x: o.x, y: o.y });
  return L;
}
// host: one point of damage. by = shooter slot, 0 = enemy. Returns true if it landed.
function damagePlayer(slot, kx, ky, by, shotId, now, keep, dmg) {
  const st = stats.get(slot);
  if (!st || st.down || now < st.invUntil) return false;
  if (mode === 'pvp' && pvp.over) return false;        // the battle is over
  st.life = Math.max(0, st.life - (dmg || 1)); st.invUntil = now + INV_MS;
  if (st.castId) cancelCast(slot, 'hit');              // praying with the heal staff: a hit breaks it
  if (st.life === 0) {
    st.down = true;
    st.downUntil = mode !== 'pvp' ? Infinity : now + DOWN_MS;     // co-op / story: revive when the wave is cleared
    const bySt = stats.get(by); if (by && bySt) bySt.ko++;
    if (mode === 'pvp') { pvpLoseRelics(slot); if (by && bySt && bySt.ko >= PVP_WIN) pvpWin(by); }   // battle: treasures fall / 5 knock-outs win
  }
  const v = Math.hypot(kx, ky) || 1;
  const msg = { t: 'hit', id: shotId || '', keep: !!keep, victim: slot, by, life: st.life, kx: kx / v, ky: ky / v };
  broadcast(msg); if (SC === curScene) onHit(msg); syncFromStats();
  return true;
}
// プレイヤーに当たったときの表示とノックバック
function onHit(d) {
  if (!d.keep) shots.delete(String(d.id));
  const victim = d.victim === me.slot ? me : otherBySlot(d.victim);
  if (victim) sparks.push({ x: victim === me ? me.x : victim.dx, y: (victim === me ? me.y : victim.dy) - 12, t: performance.now() });
  if (d.victim === me.slot) {
    me.life = d.life; me.inv = true;
    if (me.castUntil) { me.castUntil = 0; me.castId = null; }   // (the host sends the 'failed' news too)
    const kx = me.x + d.kx * 10, ky = me.y + d.ky * 10;      // knockback
    if (canStand(kx, ky)) { me.x = kx; me.y = ky; }
    target = null;
    if (d.life <= 0) { me.down = true; {
      // what happens next: only say it when it will really happen (alone = everyone is down = the party is wiped out)
      const mates = [...others.values()].some(o => !o.down && (mode !== 'story' || o.sc === curScene));
      const next = mode === 'pvp' ? '3秒後に復活します' : !mates ? '' : mode === 'story' && AREA_KIND[curScene] ? '少しすると仲間の近くで復活します' : 'ウェーブを倒しきると復活します';
      toast((d.by ? slotName(d.by) : '敵') + 'にやられた！' + (next ? ' ' + next : ''));
    } }
  } else if (victim) {
    victim.life = d.life; victim.inv = true;
    if (d.life <= 0) { victim.down = true; toast(!d.by ? slotName(d.victim) + 'がやられた！' : d.by === me.slot ? slotName(d.victim) + 'を倒した！' : slotName(d.by) + 'が' + slotName(d.victim) + 'を倒した'); }
  }
  refreshListIfChanged();
}
// 復活の表示
function onRespawn(d) {
  if (d.slot === me.slot) {
    me.x = d.x; me.y = d.y; me.down = false; me.life = d.lm || lifeMaxOf(me); target = null; me.castUntil = 0;
    toast('復活しました');
  } else {
    const o = otherBySlot(d.slot);
    if (o) { o.x = o.dx = d.x; o.y = o.dy = d.y; o.down = false; o.life = d.lm || lifeMaxOf(o); }
  }
  refreshListIfChanged();
}
// 敵に当たったときの表示
function onEhit(d) {
  if (!d.keep) shots.delete(String(d.id));
  sparks.push({ x: +d.x, y: +d.y, t: performance.now() });
  const e = enemies.get(d.eid);
  if (e) { e.hp = d.hp; e.flash = performance.now(); if (d.hp <= 0 && !isHost) enemies.delete(d.eid); }
}
// 今の場所で生きているプレイヤー
function alivePlayers() {
  return playerTargets().filter(t => { const st = stats.get(t.slot); return st && !st.down; });
}
