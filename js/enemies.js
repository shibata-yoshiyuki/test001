// ================================================================================================
// js/enemies.js — 敵・武器の番人・ボスの動き、協力モードのウェーブ
// enemy spawning and moving, mid-bosses that sleep until you come near, each boss's attack pattern,
// and the co-op wave mode
// (loaded 8/12: may use anything from the files loaded before it)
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
    if (d.sl.includes(me.slot)) toast('光の力で、6秒間 攻撃力が1.5倍！');
  }
  if (d.k === 'gust' && mode === 'story' && !me.down) {             // 大怪鳥's wing beat: blown away from the bird
    const dx = me.x - d.x, dy = me.y - d.y, dd = Math.hypot(dx, dy);
    if (dd < 170) { me.gust = { vx: dx / (dd || 1) * 150, vy: dy / (dd || 1) * 150, until: performance.now() + 650 }; toast('大怪鳥の羽ばたきで吹き飛ばされた！'); }
  }
  if (d.k === 'rage') toast((storyId === 'new' && mode === 'story' ? 'ボス' : '魔王') + 'が怒った！ 攻撃が激しくなる！');
  if (d.k === 'shield') toast('闇のバリアを張った！ 秘宝のため攻撃（合体技も）でしか壊せない！');
  if (d.k === 'shieldbreak') toast('バリアを壊した！ 魔王が気絶している、いまだ！');
  if (d.k === 'blades' && d.id && SCENES[curScene]) lightBlades({ id: String(d.id), slot: d.slot | 0, x: d.x, y: d.y, sc: curScene });   // 光の羽
  if (d.k === 'combo') { const C = COMBOS[d.c]; if (C) comboFound(d.c); if (C) banner('合体技「' + C.name + '」！<small>' + C.text + (+d.m > 1 && !C.heal ? '（秘宝の力で威力' + (+d.m) + '倍）' : '') + '</small>', 2200); }
  if (d.k === 'pvpbig') toast('大きな魔物（' + (d.c || '？') + '）があらわれた！ 倒すと秘宝を落とす');
  if (d.k === 'wake') toast('番人が目を覚ました！ 倒すとケーキとメロンソーダを落とす');
}

// ---- 武器の番人 ------------------------------------------------------
// 武器の番人が目を覚ます
function wakeMids(src) {
  let woke = false;
  for (const o of enemies.values()) if (o.sc === SC && ENEMY_TYPES[o.type].mid && !o.aggro) { o.aggro = true; woke = true; }
  if (woke) sendBossFx('wake', src.x, src.y);
}
function spawnMids(ch, n, start) {     // one mid-boss per visitor, around the stone ring
  if (!LAIR || !MID_FOR_CH[ch]) return;
  const type = MID_FOR_CH[ch], T = ENEMY_TYPES[type];
  for (let k = 0; k < n; k++) {
    const i = (start || 0) + k, a = i * 1.7, s = standableNear(LAIR.x + Math.cos(a) * 24, LAIR.y + Math.sin(a) * 16, 8) || LAIR;
    const e = { id: ++enemySeq, sc: SC, type, boss: false, aggro: false, lv: ch, x: s.x, y: s.y, hp: T.hp, maxHp: T.hp, face: i % 2 ? -1 : 1, cd: 1.5 + i * .4, wx: 0, wy: 0, wt: 0, pat: 0 };
    enemies.set(e.id, e);
  }
}
// 武器の番人の動き（ねぐらから離れすぎない）
function midStep(e, T, dt, now, tgt, best, ux, uy, ps) {
  if (!e.aggro) { if (tgt && best < 120) wakeMids(e); return { stop: true }; }
  e.stT = (e.stT || 0) - dt;
  if (LAIR && Math.hypot(e.x - LAIR.x, e.y - LAIR.y) > 230) {      // stays near its treasure
    const d = Math.hypot(LAIR.x - e.x, LAIR.y - e.y) || 1;
    return { vx: (LAIR.x - e.x) / d, vy: (LAIR.y - e.y) / d, spd: T.spd * 1.3 };
  }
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
    if (canStandE(x, y, 4)) { const T = ENEMY_TYPES[type], e = { id: ++enemySeq, sc: SC, type, boss: false, lv, x, y, hp: T.hp, maxHp: T.hp, face: 1, cd: 1.5, wx: 0, wy: 0, wt: 0, pat: 0 }; enemies.set(e.id, e); return; }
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
      e.shields = k + 1; e.shield = 3 + 2 * ps.length; e.shieldMax = e.shield; e.cd = Math.min(e.cd, .8);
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
// 親：今の場所の敵を全部動かす
function stepEnemies(dt, now) {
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
      const blocked = moveEnemy(e, D, vx, vy, mv.spd, dt, mv.noDetour);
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
  const mult = 1 + 0.5 * (nPlayers - 1), tier = 1 + Math.floor((w - 1) / 5) * 0.5;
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
    if (list.filter(e => !ENEMY_TYPES[e.type].mid).length < 3 + n) spawnEnemy(pickOne(PVP_MOBS), 1, false);
  }
  if (list.some(e => ENEMY_TYPES[e.type].mid)) pvp.nextBig = now + 30000;
  else if (now >= pvp.nextBig) {
    const e = spawnEnemy(pickOne(PVP_BIGS), 1 + .25 * (n - 1), false); e.aggro = true; pvp.nextBig = now + 30000;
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
  el.querySelector('.te-big').textContent = 'WINNER';
  $('te-title').textContent = name(d.w) + 'の勝ち！' + (d.w === me.slot ? ' おめでとう！' : '');
  const line = (t, cls) => { const p = document.createElement('p'); if (cls) p.className = cls; p.textContent = t; return p; };
  $('te-roll').replaceChildren(line('結果', 'te-h'), ...d.rows.map(([sl, c, ko], i) => line((i + 1) + '位　' + name(sl) + (sl === me.slot ? '（あなた）' : '') + '　' + ko + '回倒した')),
    line('15秒後にロビーにもどります', 'te-h'));
  $('te-close').textContent = 'ロビーにもどる'; el.dataset.pvp = '1';
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(pvp.endTimer); pvp.endTimer = setTimeout(() => endRoom('対戦が終わりました'), isHost ? 16000 : 15000);   // (the host closes the room last)
}
function reviveAll(now) {            // players downed in this place (SC) come back
  for (const [slot, st] of stats) if (st.down && (st.sc || 'island') === SC) st.downUntil = now;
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
      const mult = 1 + 0.5 * (nPlayers - 1), tier = 1 + Math.floor((game.wave - 1) / 5) * 0.5, bt = bossTypeFor(game.wave);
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
// その場所の、武器の番人以外の敵の数
function mainLeft(sc) { let n = 0; for (const e of enemies.values()) if (e.sc === (sc || SC) && !ENEMY_TYPES[e.type].mid) n++; return n; }
// 協力モードの進み具合（親→子）
function gameOut() {
  if (mode !== 'coop') return { m: 'pvp' };
  return { m: 'coop', w: game.wave, ph: game.phase, t: Math.max(0, Math.ceil((game.until - performance.now()) / 1000)), left: game.queue.length + enemies.size, bn: game.bossName || '', res: game.phase === 'win' ? game.result : '' };
}
// 敵の一覧を送る形に（その場所の分だけ）
function enemiesOut(sc) { return [...enemies.values()].filter(e => !sc || e.sc === sc).map(e => [e.id, e.type, Math.round(e.x), Math.round(e.y), e.hp, e.face, e.maxHp, e.boss ? 1 : 0, e.act || 0, e.act === 2 && e.jp !== undefined ? Math.round(e.jp * 100) : Math.round((e.ang || 0) * 100), e.rage ? 1 : 0, Math.round(e.jx1 || 0), Math.round(e.jy1 || 0), e.aggro ? 1 : 0, e.shield > 0 ? e.shield : 0, e.stunUntil && performance.now() < e.stunUntil ? 1 : 0, e.weakUntil > performance.now() ? 1 : 0, e.burnUntil > performance.now() ? 1 : 0]); }
function applyEnemies(list) {     // guest: follow the host's enemies
  const next = new Map();
  for (const [id, type, x, y, hp, face, maxHp, boss, act, p, rage, jx1, jy1, aggro, shield, stun, weak, burn] of list) {
    const prev = enemies.get(id);
    next.set(id, { id, type, x, y, hp, face, maxHp, boss: !!boss, act: act | 0, jp: (p | 0) / 100, ang: (p | 0) / 100, rage: !!rage, jx1, jy1, aggro: !!aggro, shield: shield | 0, stun: !!stun, weak: !!weak, burn: !!burn, dx: prev ? prev.dx : x, dy: prev ? prev.dy : y, flash: prev ? prev.flash : 0 });
  }
  enemies = next;
}
