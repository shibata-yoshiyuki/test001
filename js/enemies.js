// ================================================================================================
// js/enemies.js — 敵・大きな魔物・ボスの動き、協力モードのウェーブ、対戦モード
// enemy spawning and moving, the bigger monsters of a battle, each boss's attack pattern,
// the co-op wave mode and the battle mode (small fry, treasures, the first to 5 knock-outs wins)
// (loaded 10/14: may use anything from the files loaded before it)
// ================================================================================================
function spawnWaveRewards() {   // co-op: a cake or a melon soda per player when a wave is cleared
  const ps = alivePlayers().length ? alivePlayers() : playerTargets();
  for (let i = 0; i < stats.size; i++) {
    const p = ps[i % ps.length];
    for (let k = 0; k < 20; k++) {
      const a = Math.random() * Math.PI * 2, x = p.x + Math.cos(a) * (24 + Math.random() * 24), y = p.y + Math.sin(a) * (18 + Math.random() * 18);
      if (canStand(x, y)) { spawnPickup(Math.random() < .5 ? 'food' : 'drink', x, y); break; }
    }
  }
}

// ---- 敵の出現と動き ----------------------------------------------
// 敵の弾を撃つ
function enemyShot(e, vx, vy, spd, rng) {
  const d = { id: 'e-' + (++shotSeq), slot: 0, x: e.x, y: e.y - (e.boss ? 6 : 0), vx, vy, spd, rng };
  if (addShot(d, true)) broadcast({ t: 'shot', ...d });
}
// 敵を出す（at を指定するとその場所に）
function spawnEnemy(type, mult, boss, lv, at) {
  const T = ENEMY_TYPES[type], ps = alivePlayers();
  let spot = at ? (standableNear(at.x, at.y, 8) || at) : null;
  for (let i = 0; i < 400 && !spot; i++) {
    const p = randomLandSpot();
    const dmin = ps.length ? Math.min(...ps.map(q => Math.hypot(q.x - p.x, q.y - p.y))) : 999;
    if (dmin > 170 && dmin < 340 && canStandE(p.x, p.y, boss ? 10 : 4)) spot = p;
  }
  if (!spot) spot = randomLandSpot();
  const hp = Math.ceil((boss ? BOSS_HP[type] : T.hp) * mult);
  const e = { id: ++enemySeq, sc: SC, type, boss: !!boss, lv: lv || 1, x: spot.x, y: spot.y, hp, maxHp: hp, face: 1, cd: boss ? 2 : 1.5 + Math.random(), wx: 0, wy: 0, wt: 0, pat: 0 };
  enemies.set(e.id, e);
  return e;
}
// 敵を動かす（木や岩をよける）
// flying: over trees, rocks and water, but stays inside the map
function flyEnemy(e, vx, vy, spd, dt) {
  const n = Math.hypot(vx, vy); if (!n) return false;
  const sp = spd * dt * Math.min(1, n), ox = e.x, oy = e.y;
  e.x = Math.max(14, Math.min(WORLD_W - 14, e.x + vx / n * sp)); e.y = Math.max(28, Math.min(WORLD_H - 6, e.y + vy / n * sp));
  if (Math.abs(vx) > .05) e.face = vx > 0 ? 1 : -1;
  return Math.hypot(e.x - ox, e.y - oy) < sp * .3;
}
function moveEnemy(e, D, vx, vy, spd, dt, noDetour) {
  const n = Math.hypot(vx, vy);
  if (!n) return false;
  if (!noDetour && e.detT > 0) { e.detT -= dt; vx = e.detX; vy = e.detY; }       // walking around a tree / rock
  const nn = Math.hypot(vx, vy) || 1;
  const sp = spd * dt * Math.min(1, n), mx = vx / nn * sp, my = vy / nn * sp;
  const ox = e.x, oy = e.y;
  if (canStandE(e.x + mx, e.y, D.r)) e.x += mx;
  if (canStandE(e.x, e.y + my, D.r)) e.y += my;
  const blocked = Math.hypot(e.x - ox, e.y - oy) < sp * .3;
  if (blocked && !noDetour) {
    e.stuck = (e.stuck || 0) + dt;
    if (e.stuck > .25 && !(e.detT > 0)) { const sg = Math.random() < .5 ? 1 : -1; e.detX = -vy / nn * sg; e.detY = vx / nn * sg; e.detT = .7; e.stuck = 0; }
  } else e.stuck = 0;
  if (Math.abs(vx) > .05) e.face = vx < 0 ? -1 : 1;
  return blocked;
}
// ボスの演出（地ひびき・ワープなど）を全員に
function sendBossFx(k, x, y, extra) { const m = { t: 'bfx', k, x: Math.round(x), y: Math.round(y), ...(extra || {}) }; broadcast(m); if (SC === curScene) onBossFx(m); }
// ボスの演出の表示
const buffGlow = new Map();          // slot -> until when the light treasure's power-up shows
function onBossFx(d) {
  if (d.sid) shots.delete(String(d.sid));                             // a rocket that burst
  bossFx.push({ k: d.k, x: d.x, y: d.y, r: +d.r || 0, c: d.c ? String(d.c) : '', pts: Array.isArray(d.pts) ? d.pts.slice(0, 8) : null, t: performance.now() });
  if (d.k === 'buff' && Array.isArray(d.sl)) {                       // light treasure: who is powered up (shown as a golden glow)
    for (const s of d.sl) buffGlow.set(s | 0, performance.now() + RELICS.light.buffMs);
    if (d.sl.includes(me.slot)) { toast(d.c === 'light' ? '光の盾！ 攻撃を1回ふせぐ（8秒）・攻撃力1.3倍（6秒）' : '光の力で、6秒間 攻撃力が1.5倍！'); if (d.c === 'light') sfx('shield'); }
  }
  if (d.k === 'gust' && mode === 'story' && !me.down) {             // 大怪鳥's wing beat: blown away from the bird
    const dx = me.x - d.x, dy = me.y - d.y, dd = Math.hypot(dx, dy);
    if (dd < 170) { me.gust = { vx: dx / (dd || 1) * 150, vy: dy / (dd || 1) * 150, until: performance.now() + 650 }; toast('大怪鳥の羽ばたきで吹き飛ばされた！'); }
  }
  if (d.k === 'swon') { toast(SWITCH_TEXT[d.c] || '台が光った！'); sfx('stand'); }
  if (d.k === 'sealopen') sfx('open');
  if (d.k === 'rageup') { const n = d.c | 0; toast(n >= RAGE_MAX ? 'ボスが大暴れしはじめた！（怒り ' + n + '）' : n >= 3 ? 'ボスの怒りが ' + n + ' 段目に！ 攻撃を受けると2ダメージ' : 'ボスの怒りが ' + n + ' 段目に！ 攻撃が速くなった'); sfx('rage'); }
  if (d.k === 'ragedown') { toast(d.n === 'twilight' ? '黄昏の光で、ボスの怒りが消えた！' : '闇の力で、ボスの怒りがしずまった（怒り ' + (d.c | 0) + '）'); sfx('calm'); }
  if (d.k === 'shieldpop') { if ((d.sl | 0) === me.slot) toast('光の盾が攻撃をふせいだ！'); sfx('shield'); }
  if (d.k === 'blowaway') { const r = +d.r || 120; for (const [id, sh] of [...shots]) if (foeShot(sh, d.sl | 0) && Math.hypot(sh.x - d.x, sh.y - d.y) < r) shots.delete(id); }   // wind: foes' bullets blown away
  if (d.k === 'combo') sfx('combo');
  if (d.k === 'blast' || d.k === 'quake' || d.k === 'shieldbreak') sfx('boom');
  if (d.k === 'sealopen') banner(d.c ? '扉が開いた！<small>' + (PLACE_NAME[d.c] || '') + 'へ行ける</small>' : (d.n || '祠') + 'の扉が開いた！<small>中を「しらべる」で調べてみよう</small>', 3500);
  if (d.k === 'rage') toast((mode === 'story' ? 'ボス' : '魔王') + 'が怒った！ 攻撃が激しくなる！');
  if (d.k === 'shield') toast('闇のバリアを張った！ 秘宝のため攻撃（合体技も）でしか壊せない！');
  if (d.k === 'shieldbreak') toast('バリアを壊した！ 魔王が気絶している、いまだ！');
  if (d.k === 'blades' && d.id && SCENES[curScene]) lightBlades({ id: String(d.id), slot: d.slot | 0, x: d.x, y: d.y, sc: curScene });   // 光の羽
  if (d.k === 'combo') { const C = COMBOS[d.c]; if (C) comboFound(d.c); if (C) banner('合体技「' + C.name + '」！<small>' + C.text + (+d.m > 1 && !C.heal ? '（秘宝の力で威力' + (+d.m) + '倍）' : '') + '</small>', 2200); }
  if (d.k === 'pvpbig') toast('大きな魔物（' + (d.c || '？') + '）があらわれた！ 倒すと秘宝を落とす');
}

// ---- 大きな魔物（対戦モードで秘宝を落とす。もとはストーリーの番人） ----------------------
// 大きな魔物の動き（近づいて、ときどき大技）
function midStep(e, T, dt, now, tgt, best, ux, uy, ps) {
  e.stT = (e.stT || 0) - dt;
  if (!tgt) return { stop: true };
  if (e.act === 1) {
    if (e.stT <= 0) {
      e.act = 0;
      const b = Math.atan2(uy, ux);
      if (T.key === 'ogre') { sendBossFx('quake', e.x, e.y); for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 42) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now); ringShots(e, 6, 60); }
      else if (T.key === 'masked_orc') { for (const da of [-.25, 0, .25]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 130, 170); }
      else if (T.key === 'big_zombie') ringShots(e, 10, 65);
      else for (const da of [-.5, -.25, 0, .25, .5]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 95, 220);
    }
    return { stop: true };
  }
  e.cd -= dt;
  if (e.cd <= 0 && best < 200) { e.act = 1; e.stT = .5; e.cd = T.key === 'masked_orc' ? 1.8 : 2.6; return { stop: true }; }
  if (T.shooter) { if (best < 80) return { vx: -ux, vy: -uy, spd: T.spd }; if (best > 130) return { vx: ux, vy: uy, spd: T.spd }; return { vx: -uy * .6, vy: ux * .6, spd: T.spd }; }
  return { vx: ux, vy: uy, spd: T.spd };
}
// ボスが手下を呼ぶ
function spawnMinion(type, near, lv) {
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * Math.PI * 2, x = near.x + Math.cos(a) * 30, y = near.y + Math.sin(a) * 20;
    if (canStandE(x, y, 4)) { const T = ENEMY_TYPES[type], e = { id: ++enemySeq, sc: SC, type, boss: false, lv, x, y, hp: T.hp, maxHp: T.hp, face: 1, cd: 1.5, wx: 0, wy: 0, wt: 0, pat: 0 }; enemies.set(e.id, e); return e; }
  }
}
// 円形に弾を撃つ
function ringShots(e, n, spd, off) { for (let a = 0; a < n; a++) { const r = (a + (off || 0)) / n * Math.PI * 2; enemyShot(e, Math.cos(r), Math.sin(r), spd, 230); } }

// ---- ボス --------------------------------------------------------
// ボスが地面に投げた物（たいまつ・隕石）：赤い丸の予告から1秒後にはじけてダメージ
function stepBombs(e, ps, now) {
  if (!e.bombs || !e.bombs.length) return;
  for (const b of e.bombs) if (now >= b.t) {
    sendBossFx(b.k || 'boom', b.x, b.y, b.r ? { r: b.r } : null);
    for (const p of ps) if (Math.hypot(p.x - b.x, (p.y - b.y) * 1.4) < (b.r || 26)) damagePlayer(p.slot, p.x - b.x, p.y - b.y, 0, '', now);
  }
  e.bombs = e.bombs.filter(b => now < b.t);
}
// each boss has its own moves. act: 0 walk, 1 wind-up (warning), 2 attack, 3 recover. Returns how to move this frame.
function bossStep(e, T, dt, now, tgt, best, ux, uy, ps) {
  e.stT = (e.stT || 0) - dt;
  const rage = e.hp <= e.maxHp / 2;
  if (T.key === 'swampy') {                      // キングスライム: leap + quake, splits when hurt
    for (let k = (e.splits || 0); k < 2; k++) if (e.hp <= e.maxHp * (2 - k) / 3) { e.splits = k + 1; for (let i = 0; i < 3; i++) spawnMinion(0, e, e.lv); }
    if (e.act === 2) {
      e.jp = Math.min(1, e.jp + dt / 0.9);
      e.x = e.jx0 + (e.jx1 - e.jx0) * e.jp; e.y = e.jy0 + (e.jy1 - e.jy0) * e.jp;
      if (e.jp >= 1) {
        e.act = 3; e.stT = 0.7;
        sendBossFx('quake', e.x, e.y);
        for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 44) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
        ringShots(e, 8, 60);
      }
      return { stop: true, noContact: true };
    }
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.jp = 0; } return { stop: true }; }
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0 && best < 230) {
      const land = standableNear(tgt.x, tgt.y, 10);
      if (land) { e.act = 1; e.stT = 0.55; e.jx0 = e.x; e.jy0 = e.y; e.jx1 = land.x; e.jy1 = land.y; e.cd = 2.4; }
    }
    return { vx: ux, vy: uy, spd: 16 };
  }
  if (T.key === 'goblin') {                      // ゴブリンキング: warned dash, dizzy afterwards, then daggers
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = 0.75; } return { stop: true }; }
    if (e.act === 2) { if (e.stT <= 0) { e.act = 3; e.stT = 1.1; } return { vx: e.dux, vy: e.duy, spd: 210, noDetour: true, dash: true }; }
    if (e.act === 3) {
      if (e.stT <= 0) {
        e.act = 0;
        if (tgt) { const b = Math.atan2(uy, ux); for (const da of rage ? [-.4, -.2, 0, .2, .4] : [-.25, 0, .25]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 150, 170); }
      }
      return { stop: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0 && best < 200) { e.act = 1; e.stT = 0.6; e.dux = ux; e.duy = uy; e.ang = Math.atan2(uy, ux); e.cd = rage ? 1.4 : 2.2; }
    return { vx: ux, vy: uy, spd: 36 };
  }
  if (T.key === 'skelet') {                      // ガイコツ大将: spiral barrage, calls skeletons
    e.sumT = (e.sumT === undefined ? 5 : e.sumT) - dt;
    if (e.sumT <= 0) {
      e.sumT = 11;
      if ([...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 4) { sendBossFx('summon', e.x, e.y); spawnMinion(2, e, e.lv); spawnMinion(2, e, e.lv); }
    }
    if (e.act === 2) {
      e.fireT = (e.fireT || 0) - dt;
      while (e.fireT <= 0) {
        e.fireT += 0.12; e.spin = (e.spin || 0) + 0.4;
        const arms = rage ? 3 : 2;
        for (let k = 0; k < arms; k++) { const a = e.spin + k * Math.PI * 2 / arms; enemyShot(e, Math.cos(a), Math.sin(a), 75, 230); }
      }
      if (e.stT <= 0) { e.act = 0; e.cd = 2.6; }
      return { stop: true };
    }
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = 2.4; e.fireT = 0; } return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0 && best < 240) { e.act = 1; e.stT = 0.5; }
    return { vx: ux, vy: uy, spd: 16 };
  }
  if (T.key === 'big_demon') {                   // 北の魔王: 6 moves in turn, faster bullets; enraged under half life
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    if (e.burst > 0) {                           // aimed volley: quick shots straight at someone
      e.burstT = (e.burstT || 0) - dt;
      if (e.burstT <= 0 && tgt) { e.burst--; e.burstT = .14; const b = Math.atan2(uy, ux); enemyShot(e, Math.cos(b), Math.sin(b), rage ? 210 : 180, 280); }
    }
    if (e.act === 1) {                           // fading out before a teleport, then a ring where it lands
      if (e.stT <= 0) {
        const p = pickOne(ps);
        if (p) for (let i = 0; i < 16; i++) {
          const a = Math.random() * Math.PI * 2, spot = standableNear(p.x + Math.cos(a) * 80, p.y + Math.sin(a) * 56, 10);
          if (spot) { sendBossFx('tele', e.x, e.y); e.x = spot.x; e.y = spot.y; sendBossFx('tele', e.x, e.y); break; }
        }
        e.act = 0; ringShots(e, rage ? 14 : 10, 95);
        if (rage) e.burst = 3;
      }
      return { stop: true, noContact: true };
    }
    if (e.act === 2) {                           // spiral: arms of bullets turning around it
      e.spT = (e.spT || 0) - dt;
      if (e.spT <= 0) {
        e.spT = .09; e.spA = (e.spA || 0) + .32;
        const arms = rage ? 4 : 3;
        for (let k = 0; k < arms; k++) { const r = e.spA + k / arms * Math.PI * 2; enemyShot(e, Math.cos(r), Math.sin(r), rage ? 110 : 95, 240); }
      }
      if (e.stT <= 0) e.act = 0;
      return { stop: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.3 : 2.0; e.pat = ((e.pat || 0) + 1) % 6;
      const b = Math.atan2(uy, ux);
      if (e.pat === 0) { ringShots(e, 18, 95); if (rage) ringShots(e, 18, 75, .5); }                    // double ring
      else if (e.pat === 1) { const fan = rage ? [-.5, -.3, -.15, 0, .15, .3, .5] : [-.4, -.2, 0, .2, .4]; for (const da of fan) enemyShot(e, Math.cos(b + da), Math.sin(b + da), rage ? 170 : 145, 260); }   // fan at you
      else if (e.pat === 2) { e.act = 2; e.stT = rage ? 2.0 : 1.6; e.spT = 0; }                          // spiral
      else if (e.pat === 3) {                                                                              // meteors where you stand
        e.bombs = e.bombs || [];
        for (const p of ps) for (let i = 0; i < (rage ? 3 : 2); i++) {
          const x = p.x + (i ? (Math.random() - .5) * 90 : 0), y = p.y + (i ? (Math.random() - .5) * 60 : 0);
          e.bombs.push({ x, y, t: now + 1000 }); sendBossFx('mark', x, y);
        }
      }
      else if (e.pat === 4) e.burst = rage ? 7 : 5;                                                        // aimed volley
      else { e.act = 1; e.stT = 0.7; }                                                                     // teleport
      if (rage && e.pat !== 4 && e.pat !== 5) {                                                            // angry: calls help now and then
        e.sumT = (e.sumT || 0) - 1;
        if (e.sumT <= 0 && [...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 4) { e.sumT = 4; sendBossFx('summon', e.x, e.y); spawnMinion(3, e, e.lv); spawnMinion(2, e, e.lv); }
      }
    }
    return { vx: ux, vy: uy, spd: rage ? 30 : 20 };
  }
  if (T.key === 'orc_warrior') {                 // オーク隊長: torches that burst where you stand, calls soldiers
    e.sumT = (e.sumT === undefined ? 4 : e.sumT) - dt;
    if (e.sumT <= 0) {
      e.sumT = 10;
      if ([...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 5) { sendBossFx('summon', e.x, e.y); spawnMinion(9, e, e.lv); spawnMinion(9, e, e.lv); }
    }
    stepBombs(e, ps, now);
    if (e.act === 1) {
      if (e.stT <= 0) {
        e.act = 0; e.bombs = e.bombs || [];
        for (const p of ps) for (let i = 0; i < (rage ? 2 : 1); i++) {
          const x = p.x + (i ? (Math.random() - .5) * 70 : 0), y = p.y + (i ? (Math.random() - .5) * 46 : 0);
          e.bombs.push({ x, y, t: now + 1000 }); sendBossFx('mark', x, y);
        }
      }
      return { stop: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0 && best < 260) { e.act = 1; e.stT = 0.5; e.cd = rage ? 2 : 3; }
    return { vx: ux, vy: uy, spd: rage ? 30 : 22 };
  }
  if (T.key === 'fire_demon') {                  // 炎の魔人: fire bursting under you, a line of fire, fireball fans, a ring; enraged: faster, calls fire slimes
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    if (e.act === 1) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.5 : 2.2; e.pat = ((e.pat || 0) + 1) % 4; e.act = 1; e.stT = .35;   // a short stop with "!" before each move
      const b = Math.atan2(uy, ux); e.bombs = e.bombs || [];
      if (e.pat === 0) {                                                       // fire under everyone's feet
        for (const p of ps) for (let i = 0; i < (rage ? 3 : 2); i++) {
          const x = p.x + (i ? (Math.random() - .5) * 80 : 0), y = p.y + (i ? (Math.random() - .5) * 54 : 0);
          e.bombs.push({ x, y, t: now + 1000 }); sendBossFx('mark', x, y);
        }
      } else if (e.pat === 1) {                                                // a line of fire running toward someone
        for (let i = 1; i <= (rage ? 7 : 5); i++) {
          const x = e.x + Math.cos(b) * 30 * i, y = e.y + Math.sin(b) * 22 * i;
          e.bombs.push({ x, y, t: now + 800 + i * 120 }); sendBossFx('mark', x, y);
        }
      } else if (e.pat === 2) {                                                // a fan of fireballs
        for (const da of rage ? [-.5, -.3, -.15, 0, .15, .3, .5] : [-.4, -.2, 0, .2, .4]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), rage ? 150 : 125, 250);
      } else {                                                                 // a ring, and fire slimes when angry
        ringShots(e, rage ? 16 : 12, 85);
        if (rage && [...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 4) { sendBossFx('summon', e.x, e.y); spawnMinion(11, e, e.lv); spawnMinion(11, e, e.lv); }
      }
    }
    return { vx: ux, vy: uy, spd: rage ? 28 : 20 };
  }
  if (TOWER_BOSS_STEP[T.key]) return TOWER_BOSS_STEP[T.key](e, T, dt, now, tgt, best, ux, uy, ps, rage);   // the towers' own bosses (below)
  if (T.key === 'seraph') {                      // 熾天使 (天空の塔 27F): pillars of light where you stand, a spiral of feathers, a warned dive
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    if (e.spiral > 0 && now >= (e.spiralT || 0)) { e.spiral--; e.spiralT = now + 140; ringShots(e, 8, 85, e.spiral * .37); }   // the spiral, one ring at a time
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = .6; } return { stop: true }; }
    if (e.act === 2) { if (e.stT <= 0) { e.act = 3; e.stT = .6; } return { vx: e.dux, vy: e.duy, spd: 230, noDetour: true, dash: true }; }
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.6 : 2.4; e.pat = ((e.pat || 0) + 1) % 3;
      if (e.pat === 0) {                           // pillars of light: under everyone (and a few more around)
        e.bombs = e.bombs || [];
        for (const p of ps) for (let i = 0; i < (rage ? 3 : 2); i++) {
          const x = p.x + (i ? (Math.random() - .5) * 90 : 0), y = p.y + (i ? (Math.random() - .5) * 60 : 0);
          e.bombs.push({ x, y, t: now + 1100, k: 'pillar', r: 24 }); sendBossFx('mark', x, y);
        }
      } else if (e.pat === 1) { e.spiral = rage ? 6 : 4; e.spiralT = now; }
      else { e.act = 1; e.stT = .75; e.dux = ux; e.duy = uy; e.ang = Math.atan2(uy, ux); }   // dive (red warning line)
    }
    return best < 90 ? { vx: -ux, vy: -uy, spd: 30 } : { vx: ux, vy: uy, spd: rage ? 34 : 26 };
  }
  if (T.key === 'zombie_king') {                 // 屍の大王 (深淵の迷宮 地下27F): zombies rise from the ground, hands burst up under you, a poison ring
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    if (e.act === 1) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.8 : 2.6; e.pat = ((e.pat || 0) + 1) % 3; e.act = 1; e.stT = .5;
      if (e.pat === 0) {                           // the dead rise: a mark, then a zombie comes up there
        const n = [...enemies.values()].filter(o => o.sc === SC && !o.boss).length;
        for (let i = 0; i < (rage ? 3 : 2) && n + i < 8; i++) {
          const p = pickOne(ps), a = Math.random() * Math.PI * 2, x = p.x + Math.cos(a) * 70, y = p.y + Math.sin(a) * 50;
          if (!canStandE(x, y, 5)) continue;
          sendBossFx('mark', x, y); later(900, () => { if (!enemies.has(e.id)) return; const z = spawnEnemy(25, 1 + .05 * (e.lv || 1), false, e.lv, { x, y }); if (z) sendBossFx('hands', x, y); });
        }
      } else if (e.pat === 1) {                    // hands burst up under everyone
        e.bombs = e.bombs || [];
        for (const p of ps) for (let i = 0; i < (rage ? 4 : 3); i++) {
          const x = p.x + (i ? (Math.random() - .5) * 80 : 0), y = p.y + (i ? (Math.random() - .5) * 56 : 0);
          e.bombs.push({ x, y, t: now + 900 + i * 120, k: 'hands', r: 22 }); sendBossFx('mark', x, y);
        }
      } else ringShots(e, rage ? 14 : 10, 70, Math.random());   // a ring of poison
    }
    return { vx: ux, vy: uy, spd: rage ? 26 : 18 };
  }
  if (T.key === 'roc') {                         // 大怪鳥: a warned dive, slow tornadoes, a fan of feathers, a wing beat that blows you away
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = .65; } return { stop: true }; }
    if (e.act === 2) { if (e.stT <= 0) { e.act = 3; e.stT = .7; } return { vx: e.dux, vy: e.duy, spd: 240, noDetour: true, dash: true }; }
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.5 : 2.2; e.pat = ((e.pat || 0) + 1) % 4;
      const b = Math.atan2(uy, ux);
      if (e.pat === 0) { e.act = 1; e.stT = .7; e.dux = ux; e.duy = uy; e.ang = b; }        // dive (red warning line)
      else if (e.pat === 1) { for (const da of rage ? [-.6, -.3, 0, .3, .6] : [-.4, 0, .4]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 60, 300); }   // slow tornadoes
      else if (e.pat === 2) { for (const da of rage ? [-.6, -.4, -.2, 0, .2, .4, .6] : [-.45, -.22, 0, .22, .45]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 160, 240); }   // feathers
      else { sendBossFx('gust', e.x, e.y); ringShots(e, rage ? 14 : 10, 80); }               // wing beat
    }
    return { vx: ux, vy: uy, spd: rage ? 42 : 32 };
  }
  if (T.key === 'golem' || T.key === 'guard_light') {                       // からくり巨兵: lightning in big warned circles, crosses of lightning, an electric ring, a stomp
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    if (e.act === 1) {
      if (e.stT <= 0) { e.act = 0; sendBossFx('quake', e.x, e.y); for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 50) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now); }
      return { stop: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.6 : 2.4; e.pat = ((e.pat || 0) + 1) % 4; e.bombs = e.bombs || [];
      const bolt = (x, y, t, r) => { e.bombs.push({ x, y, t, r, k: 'zap' }); sendBossFx('mark', x, y, { r, c: '#ffe14a' }); };
      if (e.pat === 0) { for (const p of ps) { bolt(p.x, p.y, now + 1200, 40); if (rage) bolt(p.x + (Math.random() - .5) * 90, p.y + (Math.random() - .5) * 60, now + 1200, 40); } }   // big circles on you
      else if (e.pat === 1) { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let i = 1; i <= (rage ? 5 : 4); i++) bolt(e.x + dx * 30 * i, e.y + dy * 22 * i, now + 900 + i * 100, 22); }   // a cross
      else if (e.pat === 2) { ringShots(e, rage ? 18 : 14, 90); if (rage) ringShots(e, 18, 65, .5); }      // electric ring
      else { e.act = 1; e.stT = .6; if (rage && [...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 4) { sendBossFx('summon', e.x, e.y); spawnMinion(15, e, e.lv); spawnMinion(15, e, e.lv); } }   // stomp
    }
    return { vx: ux, vy: uy, spd: rage ? 24 : 16 };
  }
  if (T.key === 'aqua_slime') {                  // 大海スライム: splits into small slimes that heal it; water rings, bubbles, a tide around you
    if (rage && !e.rage) { e.rage = true; e.cd = Math.min(e.cd, .6); sendBossFx('rage', e.x, e.y); }
    stepBombs(e, ps, now);
    for (let k = (e.splits || 0); k < 2; k++) if (e.hp <= e.maxHp * (2 - k) / 3) { e.splits = k + 1; sendBossFx('summon', e.x, e.y); for (let i = 0; i < 3; i++) spawnMinion(14, e, e.lv); }
    const helpers = [...enemies.values()].filter(o => o.sc === SC && !o.boss && o.type === 14).length;
    if (helpers && e.hp < e.maxHp) {             // the small slimes heal it while they live
      e.hp = Math.min(e.maxHp, Math.round((e.hp + helpers * .5 * dt) * 100) / 100);
      e.healT = (e.healT || 0) - dt; if (e.healT <= 0) { e.healT = .9; sendBossFx('aheal', e.x, e.y, { pts: [...enemies.values()].filter(o => o.sc === SC && !o.boss && o.type === 14).slice(0, 6).map(o => [Math.round(o.x), Math.round(o.y)]) }); }
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.6 : 2.3; e.pat = ((e.pat || 0) + 1) % 4; e.bombs = e.bombs || [];
      const b = Math.atan2(uy, ux);
      if (e.pat === 0) { ringShots(e, rage ? 16 : 12, 70); }
      else if (e.pat === 1) { for (const da of [-.5, -.25, 0, .25, .5]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), rage ? 90 : 70, 260); }   // bubbles
      else if (e.pat === 2) { for (const p of ps) for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.random(), x = p.x + Math.cos(a) * 30, y = p.y + Math.sin(a) * 20;   // a tide around you
        e.bombs.push({ x, y, t: now + 1100, r: 24 }); sendBossFx('mark', x, y, { r: 24, c: '#4fb0ff' }); } }
      else if ([...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 3) { sendBossFx('summon', e.x, e.y); spawnMinion(14, e, e.lv); spawnMinion(14, e, e.lv); }
    }
    return { vx: ux, vy: uy, spd: rage ? 30 : 22 };
  }
  if (T.key === 'maou' || T.key === 'guard_dark') {                        // 魔王 (new story): the four lands' powers and darkness; a dark barrier at 1/2 and 1/5 that only charged attacks break
    for (const [k, lim] of [[0, .5], [1, .2]]) if ((e.shields | 0) <= k && e.hp <= e.maxHp * lim) {
      e.shields = k + 1; e.shield = Math.round(3 + 2 * partyN(ps.length)); e.cd = Math.min(e.cd, .8);
      sendBossFx('shield', e.x, e.y);
      if (k === 0 && !e.rage) { e.rage = true; sendBossFx('rage', e.x, e.y); }
    }
    stepBombs(e, ps, now);
    if (e.act === 1) {                           // fading out, then appearing near someone with a ring
      if (e.stT <= 0) {
        const p = pickOne(ps);
        if (p) for (let i = 0; i < 16; i++) { const a = Math.random() * Math.PI * 2, s = standableNear(p.x + Math.cos(a) * 80, p.y + Math.sin(a) * 56, 10); if (s) { sendBossFx('tele', e.x, e.y); e.x = s.x; e.y = s.y; sendBossFx('tele', e.x, e.y); break; } }
        e.act = 0; ringShots(e, e.rage ? 16 : 12, 90);
      }
      return { stop: true, noContact: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = e.rage ? 1.35 : 2.0; e.pat = ((e.pat || 0) + 1) % 6; e.bombs = e.bombs || [];
      const b = Math.atan2(uy, ux), many = e.rage ? 3 : 2;
      if (e.pat === 0) { for (const p of ps) for (let i = 0; i < many; i++) { const x = p.x + (i ? (Math.random() - .5) * 90 : 0), y = p.y + (i ? (Math.random() - .5) * 60 : 0); e.bombs.push({ x, y, t: now + 1000 }); sendBossFx('mark', x, y); } }   // fire
      else if (e.pat === 1) { sendBossFx('gust', e.x, e.y); for (const da of e.rage ? [-.6, -.3, 0, .3, .6] : [-.4, 0, .4]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 65, 300); }   // wind
      else if (e.pat === 2) { for (const p of ps) { e.bombs.push({ x: p.x, y: p.y, t: now + 1200, r: 40, k: 'zap' }); sendBossFx('mark', p.x, p.y, { r: 40, c: '#ffe14a' }); } }   // thunder
      else if (e.pat === 3) {                                                                                             // water
        for (const p of ps) for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + Math.random(), x = p.x + Math.cos(a) * 30, y = p.y + Math.sin(a) * 20; e.bombs.push({ x, y, t: now + 1100, r: 24 }); sendBossFx('mark', x, y, { r: 24, c: '#4fb0ff' }); }
        if (e.rage && [...enemies.values()].filter(o => o.sc === SC && !o.boss).length < 4) { sendBossFx('summon', e.x, e.y); spawnMinion(pickOne([11, 14, 15]), e, e.lv); spawnMinion(pickOne([11, 14, 15]), e, e.lv); }
      }
      else if (e.pat === 4) { ringShots(e, 18, 90); if (e.rage) ringShots(e, 18, 65, .5); }                              // darkness
      else { e.act = 1; e.stT = .7; }                                                                                    // teleport
    }
    return { vx: ux, vy: uy, spd: e.rage ? 28 : 20 };
  }
  // fallback: chase and alternate ring / 3-way
  e.cd -= dt;
  if (tgt && e.cd <= 0) { e.cd = 3.2; e.pat = ((e.pat || 0) + 1) % 2; if (e.pat) ringShots(e, 10, 70); else { const b = Math.atan2(uy, ux); for (const da of [-.3, 0, .3]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 95, 240); } }
  return { vx: ux, vy: uy, spd: T.spd * .85 };
}
// ---- 塔・迷宮の魔物の動き（T.ai） -----------------------------------------
// things that happen a little later (a zombie getting up again, a boss's helpers rising from the ground)
let laterQ = [];
function later(ms, fn) { laterQ.push({ sc: SC, t: performance.now() + ms, fn }); }
function runLater(now) {
  if (!laterQ.length) return;
  const due = laterQ.filter(q => q.sc === SC && now >= q.t); if (!due.length) return;
  laterQ = laterQ.filter(q => !due.includes(q));
  for (const q of due) try { q.fn(); } catch (er) {}
}
function aiStep(e, T, dt, now, tgt, best, ux, uy, ps) {
  e.cd = (e.cd || 0) - dt; e.stT = (e.stT || 0) - dt;
  stepBombs(e, ps, now);
  if (!tgt) return { stop: true };
  const keep = (lo, hi, sp) => best < lo ? { vx: -ux, vy: -uy, spd: sp } : best > hi ? { vx: ux, vy: uy, spd: sp } : { vx: -uy * .7, vy: ux * .7, spd: sp * .8 };
  switch (T.ai) {
    case 'angel':                                   // 天使兵: stays a little away, shoots an arrow of light
      if (e.cd <= 0 && best < 220) { e.cd = 2.2 + Math.random() * .6; enemyShot(e, ux, uy, 125, 240); }
      return keep(80, 130, T.spd);
    case 'swoop':                                   // 風の小鳥: circles you, stops for a moment, then dives straight at you
      if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = .45; e.dx_ = ux; e.dy_ = uy; } return { stop: true }; }
      if (e.act === 2) { if (e.stT <= 0) { e.act = 0; e.cd = 2.2 + Math.random(); } return { vx: e.dx_, vy: e.dy_, spd: 185, dash: true }; }
      if (e.cd <= 0 && best < 150) { e.act = 1; e.stT = .4; return { stop: true }; }
      return { vx: -uy + ux * (best - 70) / 60, vy: ux + uy * (best - 70) / 60, spd: T.spd };
    case 'rain':                                    // 雲の精: drifts to you, rains drops all around
      if (e.cd <= 0 && best < 150) { e.cd = 3.2; ringShots(e, 6, 55, Math.random()); }
      return { vx: ux, vy: uy, spd: T.spd };
    case 'blink':                                   // 雷の妖精: blinks next to you, then lightning falls where you stood
      if (e.cd <= 0 && best < 260) {
        e.cd = 3.6 + Math.random();
        sendBossFx('tele', e.x, e.y);
        for (let i = 0; i < 8; i++) {
          const a = Math.random() * Math.PI * 2, x = tgt.x + Math.cos(a) * 60, y = tgt.y + Math.sin(a) * 42;
          if (x > 20 && y > 30 && x < WORLD_W - 20 && y < WORLD_H - 10) { e.x = x; e.y = y; break; }
        }
        sendBossFx('tele', e.x, e.y);
        e.bombs = e.bombs || []; e.bombs.push({ x: tgt.x, y: tgt.y, t: now + 1000, k: 'zap', r: 22 }); sendBossFx('tmark', tgt.x, tgt.y);
      }
      return { vx: -uy + Math.sin(now / 300 + e.id), vy: ux + Math.cos(now / 260 + e.id), spd: T.spd * .7 };
    case 'flutter':                                 // コウモリ: fast, never quite straight
      return { vx: ux + Math.sin(now / 140 + e.id) * 1.1, vy: uy + Math.cos(now / 170 + e.id) * 1.1, spd: T.spd };
    case 'zombie':                                  // ゾンビ: slow, but lunges when you get close
      if (e.act === 2) { if (e.stT <= 0) { e.act = 0; e.cd = 2.4; } return { vx: e.dx_, vy: e.dy_, spd: 115, dash: true }; }
      if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = .35; e.dx_ = ux; e.dy_ = uy; } return { stop: true }; }
      if (e.cd <= 0 && best < 52) { e.act = 1; e.stT = .35; return { stop: true }; }
      return { vx: ux, vy: uy, spd: T.spd };
    case 'burrow':                                  // 地中の亡者: under the ground (no hitting it) → stops under you → bursts up → stays up a while
      if (e.ph === undefined) { e.ph = 0; e.under = true; e.stT = 1.5; }
      if (e.ph === 0) {                             // crawling under the ground
        if (best < 14 || e.stT <= -4) { e.ph = 1; e.stT = .7; sendBossFx('mark', e.x, e.y); }
        return { vx: ux, vy: uy, spd: T.spd, noContact: true };
      }
      if (e.ph === 1) {                             // about to burst up (a red mark)
        if (e.stT <= 0) {
          e.ph = 2; e.under = false; e.stT = 2.4; sendBossFx('hands', e.x, e.y);
          for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 24) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
        }
        return { stop: true, noContact: true };
      }
      if (e.stT <= 0) { e.ph = 0; e.under = true; e.stT = 0; }   // back under the ground
      return { stop: true };
    case 'archangel':                               // 大天使: a fan of light arrows, then a ring of feathers
      if (e.act === 1) {
        if (e.stT <= 0) {
          e.act = 0; const b = Math.atan2(uy, ux);
          if ((e.n_ = (e.n_ | 0) + 1) % 2) for (const da of [-.5, -.25, 0, .25, .5]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 110, 240);
          else ringShots(e, 10, 70, Math.random());
        }
        return { stop: true };
      }
      if (e.cd <= 0 && best < 230) { e.act = 1; e.stT = .5; e.cd = 2.6; return { stop: true }; }
      return keep(90, 140, T.spd);
    case 'mudgolem':                                // 泥の巨人: slams the ground, and now and then a mud slime comes out of it
      if (e.act === 1) {
        if (e.stT <= 0) {
          e.act = 0; sendBossFx('quake', e.x, e.y);
          for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 46) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
          if ((e.n_ = (e.n_ | 0) + 1) % 2 === 0 && [...enemies.values()].filter(o => o.sc === SC).length < 14) { sendBossFx('summon', e.x, e.y); spawnMinion(26, e, e.lv); }
        }
        return { stop: true };
      }
      if (e.cd <= 0 && best < 60) { e.act = 1; e.stT = .6; e.cd = 3; return { stop: true }; }
      return { vx: ux, vy: uy, spd: T.spd };
  }
  return { vx: ux, vy: uy, spd: T.spd };
}
// ---- 塔と迷宮の新しいボス（12・18・24・30階） ----------------------------
// the last bosses: a barrier at 1/2 and 1/5 that only charged attacks (and combos) break, like 魔王
function lastBarrier(e, ps) {
  for (const [k, lim] of [[0, .5], [1, .2]]) if ((e.shields | 0) <= k && e.hp <= e.maxHp * lim) {
    e.shields = k + 1; e.shield = Math.round(3 + 2 * partyN(ps.length)); e.cd = Math.min(e.cd, .8); sendBossFx('shield', e.x, e.y);
    if (k === 0 && !e.rage) { e.rage = true; sendBossFx('rage', e.x, e.y); }
  }
}
const nearPlayers = (ps, n, spread) => { const out = []; for (const p of ps) for (let i = 0; i < n; i++) out.push({ x: p.x + (i ? (Math.random() - .5) * spread : 0), y: p.y + (i ? (Math.random() - .5) * spread * .7 : 0) }); return out; };
function warnBombs(e, spots, delay, k, r, step) {   // red marks first, then the blow
  e.bombs = e.bombs || [];
  spots.forEach((s, i) => { e.bombs.push({ x: s.x, y: s.y, t: performance.now() + delay + i * (step || 0), k, r }); sendBossFx(k === 'zap' ? 'tmark' : 'mark', s.x, s.y); });
}
function riseAt(e, type, n, cap) {                  // helpers rise out of the ground (or come down from the sky) near the players
  const have = [...enemies.values()].filter(o => o.sc === SC && !o.boss).length;
  for (let i = 0; i < n && have + i < cap; i++) {
    const p = pickOne(alivePlayers()); if (!p) return;
    const a = Math.random() * Math.PI * 2, x = p.x + Math.cos(a) * 70, y = p.y + Math.sin(a) * 50;
    if (!ENEMY_TYPES[type].fly && !canStandE(x, y, 5)) continue;
    sendBossFx('mark', x, y);
    later(900, () => { if (!enemies.has(e.id)) return; const m = spawnEnemy(type, 1 + .05 * (e.lv || 1), false, e.lv, { x, y }); if (m) sendBossFx(ENEMY_TYPES[type].fly ? 'tele' : 'hands', x, y); });
  }
}
function stream(e, n, gapMs, aim, spread, spd, rng) {   // a breath: many shots one after another (aim: angle; spread: how much it sways)
  for (let i = 0; i < n; i++) later(i * gapMs, () => { if (!enemies.has(e.id)) return; const a = aim + (spread ? (i / (n - 1) - .5) * spread * 2 : (Math.random() - .5) * .3); enemyShot(e, Math.cos(a), Math.sin(a), spd, rng); });
}
const hover = (best, ux, uy, lo, hi, sp) => best < lo ? { vx: -ux, vy: -uy, spd: sp } : best > hi ? { vx: ux, vy: uy, spd: sp } : { vx: -uy * .6, vy: ux * .6, spd: sp * .7 };
// a dive with a red warning line (act 1 → 2 → 3), shared by the flying bosses
function diveStep(e, spd) {
  if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.stT = .6; } return { stop: true }; }
  if (e.act === 2) { if (e.stT <= 0) { e.act = 3; e.stT = .5; } return { vx: e.dux, vy: e.duy, spd, noDetour: true, dash: true }; }
  if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
  return null;
}
const startDive = (e, ux, uy, t) => { e.act = 1; e.stT = t || .7; e.dux = ux; e.duy = uy; e.ang = Math.atan2(uy, ux); };
const TOWER_BOSS_STEP = {
  // 雷雲の王（天空12F）：みんなの足もとに雷、嵐の雨つぶ、雲の精をよぶ
  stormcloud(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    stepBombs(e, ps, now);
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.7 : 2.4; e.pat = ((e.pat || 0) + 1) % 3;
      if (e.pat === 0) warnBombs(e, nearPlayers(ps, rage ? 3 : 2, 80), 1000, 'zap', 24, 150);
      else if (e.pat === 1) { ringShots(e, rage ? 14 : 10, 55, Math.random()); later(400, () => enemies.has(e.id) && ringShots(e, rage ? 14 : 10, 70, .5)); }
      else riseAt(e, 21, rage ? 3 : 2, 6);
    }
    return { vx: ux, vy: uy, spd: best > 50 ? T.spd : 0 };   // drifts right over you
  },
  // 天空の騎士（天空18F）：3回つづけて突進、剣の風、羽ばたき
  skyknight(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    if (e.act === 3 && e.stT <= 0 && (e.dives | 0) > 0 && tgt) { e.dives--; startDive(e, ux, uy, .35); }   // the next charge right away
    const d = diveStep(e, 240); if (d) return d;
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.7 : 2.5; e.pat = ((e.pat || 0) + 1) % 3;
      const b = Math.atan2(uy, ux);
      if (e.pat === 0) { e.dives = rage ? 2 : 1; startDive(e, ux, uy, .65); }                 // charge, then once or twice more
      else if (e.pat === 1) { for (const da of [-.3, 0, .3]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 175, 260); later(350, () => { if (enemies.has(e.id)) for (const da of [-.15, .15]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 175, 260); }); }
      else { sendBossFx('gust', e.x, e.y); ringShots(e, rage ? 14 : 10, 80); }
    }
    return hover(best, ux, uy, 80, 130, T.spd);
  },
  // 風の竜（天空24F）：炎の息（ふきつける）、急降下、火の玉
  wyvern(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    stepBombs(e, ps, now);
    const d = diveStep(e, 230); if (d) return d;
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.8 : 2.6; e.pat = ((e.pat || 0) + 1) % 3;
      if (e.pat === 0) { e.act = 3; e.stT = 1.1; stream(e, rage ? 14 : 10, 90, Math.atan2(uy, ux), 0, 150, 220); }   // breath (stands still while breathing)
      else if (e.pat === 1) startDive(e, ux, uy, .75);
      else warnBombs(e, nearPlayers(ps, rage ? 3 : 2, 90), 1100, 'boom', 26, 120);   // fireballs
    }
    return hover(best, ux, uy, 90, 140, T.spd);
  },
  // 光の竜王（天空30F・最後）：光の息を左右にはらう、光の柱、天使兵をよぶ、光の輪。体力1/2と1/5でバリア
  dragon_light(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    lastBarrier(e, ps); stepBombs(e, ps, now);
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.6 : 2.3; e.pat = ((e.pat || 0) + 1) % 4;
      if (e.pat === 0) { e.act = 3; e.stT = 1.4; stream(e, rage ? 18 : 13, 80, Math.atan2(uy, ux), .8, 140, 260); }   // a sweeping breath of light
      else if (e.pat === 1) warnBombs(e, nearPlayers(ps, rage ? 3 : 2, 90), 1100, 'pillar', 26, 100);
      else if (e.pat === 2) riseAt(e, 19, rage ? 3 : 2, 7);
      else { ringShots(e, rage ? 18 : 14, 85); later(300, () => enemies.has(e.id) && ringShots(e, rage ? 18 : 14, 85, .5)); }
    }
    return hover(best, ux, uy, 90, 150, T.spd);
  },
  // 地底の大ミミズ（深淵12F）：土の中を進む（攻撃が当たらない）→ 足もとから飛び出す → 地上で岩をはく → またもぐる
  sandworm(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    stepBombs(e, ps, now);
    if (e.ph === undefined) { e.ph = 2; e.stT = 2; }
    if (e.ph === 0) {                                // under the ground
      if (best < 16 || e.stT <= 0) { e.ph = 1; e.stT = .9; sendBossFx('mark', e.x, e.y); }
      return { vx: ux, vy: uy, spd: rage ? 75 : 60, noContact: true };
    }
    if (e.ph === 1) {                                // about to burst up
      if (e.stT <= 0) {
        e.ph = 2; e.under = false; e.stT = rage ? 3 : 3.6; sendBossFx('quake', e.x, e.y); sendBossFx('hands', e.x, e.y);
        for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 38) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
        ringShots(e, rage ? 14 : 10, 70);
        e.cd = 1.2;
      }
      return { stop: true, noContact: true };
    }
    e.cd -= dt;                                       // above the ground: spits rocks, then goes back under
    if (tgt && e.cd <= 0) { e.cd = 1.4; const b = Math.atan2(uy, ux); for (const da of rage ? [-.5, -.25, 0, .25, .5] : [-.3, 0, .3]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 120, 240); }
    if (e.stT <= 0) { e.ph = 0; e.under = true; e.stT = rage ? 2.2 : 3; }
    return { stop: true };
  },
  // 沼の大ガエル（深淵18F）：大ジャンプ（着地の印）、舌（すばやい弾が3つ）、泥はき＋泥のスライム
  bogfrog(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    if (e.act === 2) {
      e.jp = Math.min(1, e.jp + dt / .85);
      e.x = e.jx0 + (e.jx1 - e.jx0) * e.jp; e.y = e.jy0 + (e.jy1 - e.jy0) * e.jp;
      if (e.jp >= 1) {
        e.act = 3; e.stT = .7; sendBossFx('quake', e.x, e.y);
        for (const p of ps) if (Math.hypot(p.x - e.x, (p.y - e.y) * 1.4) < 46) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
        ringShots(e, rage ? 12 : 8, 60);
      }
      return { stop: true, noContact: true };
    }
    if (e.act === 1) { if (e.stT <= 0) { e.act = 2; e.jp = 0; } return { stop: true }; }
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.7 : 2.4; e.pat = ((e.pat || 0) + 1) % 3;
      if (e.pat === 0) { const land = standableNear(tgt.x, tgt.y, 12); if (land) { e.act = 1; e.stT = .55; e.jx0 = e.x; e.jy0 = e.y; e.jx1 = land.x; e.jy1 = land.y; } }
      else if (e.pat === 1) { const b = Math.atan2(uy, ux); e.act = 3; e.stT = .6; stream(e, rage ? 5 : 3, 70, b, 0, 230, 200); }   // the tongue
      else { const b = Math.atan2(uy, ux); for (const da of [-.35, 0, .35]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 65, 220); riseAt(e, 26, rage ? 2 : 1, 6); }
    }
    return { vx: ux, vy: uy, spd: T.spd };
  },
  // 骨の竜（深淵24F）：骨の扇、ガイコツをよび起こす、呪いの息（うずをまく）
  bonedragon(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    if (e.act === 3) { if (e.stT <= 0) e.act = 0; return { stop: true }; }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.7 : 2.4; e.pat = ((e.pat || 0) + 1) % 3;
      const b = Math.atan2(uy, ux);
      if (e.pat === 0) for (const da of rage ? [-.6, -.4, -.2, 0, .2, .4, .6] : [-.45, -.22, 0, .22, .45]) enemyShot(e, Math.cos(b + da), Math.sin(b + da), 140, 250);
      else if (e.pat === 1) riseAt(e, 2, rage ? 3 : 2, 7);
      else { e.act = 3; e.stT = 1.2; for (let i = 0; i < (rage ? 16 : 12); i++) later(i * 75, () => { if (!enemies.has(e.id)) return; const a = i * .55; enemyShot(e, Math.cos(a), Math.sin(a), 90, 230); }); }   // a cursed spiral
    }
    return { vx: ux, vy: uy, spd: rage ? 28 : T.spd };
  },
  // 深淵の主（深淵30F・最後）：足もとから触手、闇のうず、ゾンビとコウモリをよぶ、近くに現れて闇の輪。体力1/2と1/5でバリア
  abyss_lord(e, T, dt, now, tgt, best, ux, uy, ps, rage) {
    lastBarrier(e, ps); stepBombs(e, ps, now);
    if (e.act === 1) {
      if (e.stT <= 0) {
        const p = pickOne(ps);
        if (p) { const a = Math.random() * Math.PI * 2; sendBossFx('tele', e.x, e.y); e.x = Math.max(30, Math.min(WORLD_W - 30, p.x + Math.cos(a) * 85)); e.y = Math.max(50, Math.min(WORLD_H - 10, p.y + Math.sin(a) * 60)); sendBossFx('tele', e.x, e.y); }
        e.act = 0; ringShots(e, rage ? 16 : 12, 85);
      }
      return { stop: true, noContact: true };
    }
    e.cd -= dt;
    if (tgt && e.cd <= 0) {
      e.cd = rage ? 1.6 : 2.3; e.pat = ((e.pat || 0) + 1) % 4;
      if (e.pat === 0) warnBombs(e, nearPlayers(ps, rage ? 5 : 4, 100), 900, 'tentacle', 22, 110);
      else if (e.pat === 1) for (let i = 0; i < (rage ? 6 : 4); i++) later(i * 140, () => enemies.has(e.id) && ringShots(e, 8, 80, i * .37));
      else if (e.pat === 2) { riseAt(e, 25, rage ? 2 : 1, 8); riseAt(e, 29, 2, 8); }
      else { e.act = 1; e.stT = .6; }
    }
    return hover(best, ux, uy, 70, 130, T.spd);
  },
};
// 親：魔物が倒れたとき（ゾンビは起き上がることがある・泥のスライムは2つに分かれる）
function onEnemyDown(e) {
  const T = ENEMY_TYPES[e.type];
  if (T.split) for (let i = 0; i < 2; i++) { const m = spawnMinion(T.split, e, e.lv); if (m) { m.hp = m.maxHp = ENEMY_TYPES[T.split].hp * Math.max(1, (e.maxHp / T.hp) * .5); } }
  if (T.revive && !e.revived && Math.random() < T.revive) {
    const x = e.x, y = e.y, type = e.type, hp = Math.max(1, Math.ceil(e.maxHp / 2)), lv = e.lv;
    later(2200, () => { const z = spawnEnemy(type, 1, false, lv, { x, y }); if (z) { z.hp = z.maxHp = hp; z.revived = true; sendBossFx('summon', x, y); } });
  }
}
// 親：今の場所の敵を全部動かす
function stepEnemies(dt, now) {
  runLater(now);
  const ps = alivePlayers(), list = [...enemies.values()].filter(e => e.sc === SC);
  for (const e of list) {
    if (!enemies.has(e.id)) continue;
    const T = ENEMY_TYPES[e.type], D = eDims(e);
    let tgt = null, best = 1e9;
    for (const p of ps) { const d = Math.hypot(p.x - e.x, p.y - e.y); if (d < best) { best = d; tgt = p; } }
    const ux = tgt ? (tgt.x - e.x) / (best || 1) : 0, uy = tgt ? (tgt.y - e.y) / (best || 1) : 0;
    if (e.burnUntil && e.shield > 0) e.burnNext = Math.max(e.burnNext, now + 1000);   // (no burning through the barrier)
    if (e.burnUntil && now >= e.burnNext) {   // 黒い炎: 1 a second while it burns
      if (now > e.burnUntil + 500) e.burnUntil = 0;
      else { e.burnNext += 1000; hitEnemy(e, e.burnBy, e.burnDmg || 1, '', true, ''); if (!enemies.has(e.id)) continue; }
    }
    let mv;
    if (e.stunUntil && now < e.stunUntil) mv = { stop: true, noContact: true };   // stunned (魔王's barrier broke / 蒸気)
    else if (e.pullUntil > now && !(e.shield > 0) && Math.hypot(e.pullX - e.x, e.pullY - e.y) > 8) {   // 闇の竜巻: pulled to the middle (bosses slowly)
      const d = Math.hypot(e.pullX - e.x, e.pullY - e.y);
      mv = { vx: (e.pullX - e.x) / d, vy: (e.pullY - e.y) / d, spd: e.boss ? 45 : 110, pull: true, noContact: true };
    }
    else if (e.boss) mv = bossStep(e, T, dt * (e.haste || 1), now, tgt, best, ux, uy, ps);   // (haste: the tower's bosses attack more often)
    else if (T.ai) mv = aiStep(e, T, dt, now, tgt, best, ux, uy, ps);   // the tower's / the maze's own monsters
    else if (T.mid) mv = midStep(e, T, dt, now, tgt, best, ux, uy, ps);
    else if (tgt) {
      if (T.shooter) {             // keep some distance and shoot
        let vx, vy;
        if (best < 70) { vx = -ux; vy = -uy; } else if (best > 115) { vx = ux; vy = uy; } else { vx = -uy * .6; vy = ux * .6; }
        e.cd -= dt;
        if (e.cd <= 0 && best < 180) { e.cd = 2.4; enemyShot(e, ux, uy, 85, 210); }
        mv = { vx, vy, spd: T.spd };
      } else mv = { vx: ux, vy: uy, spd: T.spd };
    } else {                       // nobody to chase: wander
      e.wt -= dt;
      if (e.wt <= 0) { const r = Math.random() * Math.PI * 2; e.wx = Math.cos(r); e.wy = Math.sin(r); e.wt = 1.5 + Math.random() * 2; }
      mv = { vx: e.wx * .5, vy: e.wy * .5, spd: T.spd };
    }
    if (!mv.stop) {
      let vx = mv.vx, vy = mv.vy;
      if (!mv.dash && !mv.pull) for (const o of list) {        // don't pile up
        if (o === e || !enemies.has(o.id)) continue;
        const dx = e.x - o.x, dy = e.y - o.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < 12) { vx += dx / d * .8; vy += dy / d * .8; }
      }
      const blocked = T.fly ? flyEnemy(e, vx, vy, mv.spd, dt) : moveEnemy(e, D, vx, vy, mv.spd, dt, mv.noDetour);
      if (mv.dash && blocked) e.stT = 0;           // dash stops at a tree / rock / the sea
    }
    if (!mv.noContact) {           // touching a player hurts
      for (const p of ps) {
        if (Math.abs(p.x - e.x) < D.hw + 5 && Math.abs(p.y - e.y) < (e.boss ? 16 : 8)) damagePlayer(p.slot, p.x - e.x, p.y - e.y, 0, '', now);
      }
    }
  }
}

// ---- 協力モードのWAVE ----------------------------------------
// 協力モード：そのWAVEで出す敵のリスト
function waveQueue(w, nPlayers) {
  const mult = 1 + 0.5 * (partyN(nPlayers) - 1), tier = 1 + Math.floor((w - 1) / 5) * 0.5;
  const q = [];
  const pool = [0]; if (w >= 2) pool.push(1); if (w >= 3) pool.push(2); if (w >= 4) pool.push(3);
  const count = Math.round((3 + w * 2) * mult);
  for (let i = 0; i < count; i++) q.push({ type: pickOne(pool), mult: tier });
  return q;
}
// 協力モードの最初の状態
function resetGame() {
  enemies.clear(); game.queue = []; game.banner = '';
  for (const id of [...shots.keys()]) if (shots.get(id).slot === 0) shots.delete(id);
  if (mode === 'story') { game.phase = 'story'; return; }
  if (mode === 'coop') { game.wave = 1; game.phase = 'rest'; game.until = performance.now() + 4000; game.startAt = performance.now(); }
  else { game.wave = 0; game.phase = 'wait'; pvpReset(performance.now()); }
}
// ---- 対戦モード：雑魚と大きめの魔物・秘宝・先に5回倒したら勝ち -----------------
const PVP_WIN = 5;                       // knock out other players this many times to win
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
  const m = { t: 'prel', slot, rs: [] }; if (!sendTo(slot, m)) onPvpRelics(m);
}
// みんな：自分の持っている秘宝が変わった（対戦）
function onPvpRelics(d) {
  if (d.slot !== me.slot) return;
  me.prel = new Set((d.rs || []).filter(k => RELICS[k]));
  if (me.relic && !me.prel.has(me.relic)) setRelic('');
  if (!d.rs || !d.rs.length) toast('秘宝を落としてしまった！');
}
// 親：だれかが5回倒した → 試合終了
function pvpWin(slot) {
  if (pvp.over) return;
  pvp.over = true;
  const rows = [...stats.entries()].map(([sl, st]) => [sl, st.c, st.ko | 0]).sort((a, b) => b[2] - a[2] || a[0] - b[0]);
  const m = { t: 'pvpend', w: slot, rows }; broadcast(m); onPvpEnd(m);
}
// みんな：勝った人と順位を出して、少しすると部屋を終える
function onPvpEnd(d) {
  const el = $('theend'), name = sl => 'P' + sl + ' ' + (NAMES[(d.rows.find(r => r[0] === sl) || [])[1]] || '？');
  el.querySelector('.te-big').textContent = 'WINNER'; sfx(d.w === me.slot ? 'win' : 'clear');
  $('te-title').textContent = name(d.w) + 'の勝ち！' + (d.w === me.slot ? ' おめでとう！' : '');
  const line = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; return p; };
  $('te-roll').replaceChildren(line('結果', 'te-h'), ...d.rows.map(([sl, c, ko], i) => line((i + 1) + '位　' + name(sl) + (sl === me.slot ? '（あなた）' : '') + '　' + ko + '回倒した')),
    line('15秒後にロビーにもどります', 'te-h'));
  $('te-close').textContent = 'ロビーにもどる'; el.dataset.pvp = '1';
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(pvp.endTimer); pvp.endTimer = setTimeout(() => endRoom('対戦が終わりました'), isHost ? 16000 : 15000);   // (the host closes the room last)
}
function reviveAll(now) {            // players downed in this place (SC) come back
  for (const st of stats.values()) if (st.down && (st.sc || 'island') === SC) st.downUntil = now;
}
function stepWaves(now) {        // host, co-op only
  const nPlayers = stats.size;
  if (game.phase === 'rest' && now >= game.until) {
    game.phase = 'fight'; game.queue = waveQueue(game.wave, nPlayers); game.nextSpawn = now;
  } else if (game.phase === 'fight' || game.phase === 'boss') {
    if (game.phase === 'fight' && game.queue.length && now >= game.nextSpawn && enemies.size < MAX_ALIVE) {
      const q = game.queue.shift(); spawnEnemy(q.type, q.mult); game.nextSpawn = now + 600;
    }
    const anyAlive = [...stats.values()].some(st => !st.down);
    if (!anyAlive && nPlayers) {
      game.phase = 'over'; game.until = now + 6000; game.queue = []; enemies.clear(); pickups.clear();
      
      for (const id of [...shots.keys()]) if (shots.get(id).slot === 0) shots.delete(id);
    } else if (game.phase === 'fight' && !game.queue.length && !enemies.size) {
      // all normal enemies gone: the boss comes out alone
      const mult = 1 + 0.5 * (partyN(nPlayers) - 1), tier = 1 + Math.floor((game.wave - 1) / 5) * 0.5, bt = bossTypeFor(game.wave);
      spawnEnemy(bt, mult * tier, true, game.wave);
      game.phase = 'boss'; game.bossName = BOSS_NAMES[bt];
    } else if (game.phase === 'boss' && !enemies.size && game.wave >= LAST_WAVE) {
      // the last boss is down: game clear
      game.phase = 'win'; game.until = now + 15000;
      const secs = Math.round((now - (game.startAt || now)) / 1000);
      const rows = [...stats.entries()].sort((a, b) => a[0] - b[0]).map(([sl, st]) => 'P' + sl + ' ' + st.ko + '体');
      game.result = 'クリアタイム ' + Math.floor(secs / 60) + '分' + String(secs % 60).padStart(2, '0') + '秒 ／ 撃破数 ' + rows.join('・');
      for (const id of [...shots.keys()]) if (shots.get(id).slot === 0) shots.delete(id);
      reviveAll(now);
    } else if (game.phase === 'boss' && !enemies.size) {
      game.phase = 'clear'; game.until = now + 5000;
      for (const st of stats.values()) if (!st.down) st.life = Math.min(lifeMaxOf(st), st.life + 1);   // small heal between waves
      reviveAll(now);
      spawnWaveRewards();
    }
  } else if (game.phase === 'clear' && now >= game.until) {
    game.wave++; game.phase = 'rest'; game.until = now + 2000;
  } else if ((game.phase === 'over' || game.phase === 'win') && now >= game.until) {
    // start a new run from WAVE 1
    reviveAll(now); game.wave = 1; game.phase = 'rest'; game.until = now + 3000; game.startAt = now; pickups.clear();
    for (const st of stats.values()) { st.ko = 0; st.life = lifeMaxOf(st); }
  }
}
// その場所の敵の数
function enemiesIn(sc) { let n = 0; for (const e of enemies.values()) if (e.sc === sc) n++; return n; }
// その場所の、大きな魔物以外の敵の数
function mainLeft(sc) { let n = 0; for (const e of enemies.values()) if (e.sc === (sc || SC) && !ENEMY_TYPES[e.type].mid) n++; return n; }
// 協力モードの進み具合（親→子）
function gameOut() {
  if (mode !== 'coop') return { m: 'pvp' };
  return { m: 'coop', w: game.wave, ph: game.phase, t: Math.max(0, Math.ceil((game.until - performance.now()) / 1000)), left: game.queue.length + enemies.size, bn: game.bossName || '', res: game.phase === 'win' ? game.result : '' };
}
// 敵の一覧を送る形に（その場所の分だけ）
function enemiesOut(sc) { return [...enemies.values()].filter(e => !sc || e.sc === sc).map(e => [e.id, e.type, Math.round(e.x), Math.round(e.y), e.hp, e.face, e.maxHp, e.boss ? 1 : 0, e.act || 0, e.act === 2 && e.jp !== undefined ? Math.round(e.jp * 100) : Math.round((e.ang || 0) * 100), e.rage ? 1 : 0, Math.round(e.jx1 || 0), Math.round(e.jy1 || 0), e.shield > 0 ? e.shield : 0, e.stunUntil && performance.now() < e.stunUntil ? 1 : 0, e.weakUntil > performance.now() ? 1 : 0, e.burnUntil > performance.now() ? 1 : 0, e.under ? 1 : 0]); }
function applyEnemies(list) {     // guest: follow the host's enemies
  const next = new Map();
  for (const [id, type, x, y, hp, face, maxHp, boss, act, p, rage, jx1, jy1, shield, stun, weak, burn, under] of list) {
    const prev = enemies.get(id);
    next.set(id, { id, type, x, y, hp, face, maxHp, boss: !!boss, act: act | 0, jp: (p | 0) / 100, ang: (p | 0) / 100, rage: !!rage, jx1, jy1, shield: shield | 0, stun: !!stun, weak: !!weak, burn: !!burn, under: !!under, dx: prev ? prev.dx : x, dy: prev ? prev.dy : y, flash: prev ? prev.flash : 0 });
  }
  enemies = next;
}
