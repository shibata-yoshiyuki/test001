// ================================================================================================
// js/net.js — 通信：部屋の親（ホスト）と子のやりとり
// the host decides everything (hits, enemies, items) and sends a snapshot to each player ~15 times a second;
// players send their own position. In story mode each player only gets news of the place they are in
// (loaded 9/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   onHostConnection() … 親：子からのつながりと、子から届くメッセージ（d.t の種類ごと）の受け取り
//   netTick() … 1秒に約15回、親は全員に状態を送り、子は自分の位置を送る。ダウンからの復活もここ
//   statOut() / farOut() / myState() … 送る形にまとめる
//   GONE_MS … 抜けた人の続き（番号・撃破数・秘宝・場所）を覚えておく時間（5分）
//   sendTo() / broadcast() / sendNote() … 1人に送る・全員に送る・1人だけにお知らせ
// ================================================================================================
// 親：プレイヤーの状態にキャラの特性（武器・ライフの上限）と寄り道のごほうびを入れる
function setupStat(st, c, gear) {   // gear: the detours' rewards (story only)
  st.c = c; st.weapon = charWeapon(c);
  const g = mode === 'story' && gear || {};
  st.heart = !!g.heart; st.shoes = !!g.shoes; st.might = !!g.might;
  st.lm = charLife(c) + (st.heart ? 1 : 0); st.life = st.lm;
}
// ---- 入り直し：抜けた人の番号・ライフ・撃破数・拾った秘宝・居場所を5分おぼえておき、同じタブから入り直したら元にもどす ----
// (the guest's tab sends its own id, pid: sessionStorage, so a reload of the same tab counts, another tab of the same browser does not)
const GONE_MS = 5 * 60 * 1000;
const gone = new Map();      // pid -> { slot, c, nm, sc, x, y, st (a copy of the stats), at }
function forgetOld(now) { for (const [k, g] of gone) if (now - g.at > GONE_MS) gone.delete(k); }
// 親：だれかが抜けた（自分で出た・通信が切れた・時間切れ）。ゲーム中なら、入り直しのためにおぼえておく
function dropPeer(id, why) {
  const rec = conns.get(id); if (!rec) return;
  try { rec.conn.close(); } catch (e) {}
  conns.delete(id);
  const o = others.get(id), st = stats.get(rec.slot);
  if (rec.pid && roomStarted && st) gone.set(rec.pid, { slot: rec.slot, c: st.c, nm: st.nm, sc: st.sc || (o && o.sc), x: o ? o.x : 0, y: o ? o.y : 0, at: performance.now(),
    st: { life: st.life, lm: st.lm, ko: st.ko, down: st.down, downUntil: st.downUntil, prel: new Set(st.prel || []), relic: st.relic, heartP: !!st.heartP } });
  others.delete(id); stats.delete(rec.slot);
  if (screen === 'play') toast(why === 'char' ? 'P' + rec.slot + 'がキャラを選び直しています（待機部屋からもどってきます）' :
    'P' + rec.slot + (why === 'timeout' ? 'との通信が途切れました' : 'が部屋から出ました') + (rec.pid && roomStarted ? '（5分以内に入り直せば、続きから遊べます）' : ''));
  renderList(); sendRoom();
}
// あいている番号（入り直した人には前の番号。ほかの人は、入り直しを待っている番号をなるべく使わない）
function freeSlot(pid) {
  forgetOld(performance.now());
  const used = new Set([1, ...[...conns.values()].map(v => v.slot)]), back = pid && gone.get(pid);
  if (back && !used.has(back.slot)) return back.slot;
  const kept = new Set([...gone.values()].map(g => g.slot));
  for (let s = 2; s <= MAX; s++) if (!used.has(s) && !kept.has(s)) return s;
  for (let s = 2; s <= MAX; s++) if (!used.has(s)) return s;   // only the places kept for someone are left
  return 0;
}
// 親：子が入ってきたとき（P番号を決める・記録を受け取る・子からのメッセージを受け取る）
function onHostConnection(conn) {
  conn.on('open', () => {
    if (!conn.metadata || conn.metadata.v !== VERSION) {
      conn.send({ t: 'version', v: VERSION }); setTimeout(() => conn.close(), 500);
      toast('違う版のページから入ろうとした人がいます。全員ページを再読み込みしてください。'); return;
    }
    const pid = String(conn.metadata.pid || '').slice(0, 32);
    if (pid) for (const [id, r] of [...conns]) if (r.pid === pid) dropPeer(id, 'timeout');   // the same tab again (its old line has not timed out yet)
    forgetOld(performance.now());
    const back = pid && roomStarted ? gone.get(pid) : null;
    const slot = freeSlot(pid);
    if (!slot) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 500); return; }
    let startSc = mode === 'story' ? START_SC : 'island';
    if (back && back.sc && (mode === 'story' ? SCENES[back.sc] : back.sc === startSc)) startSc = back.sc;   // back where you were
    const sp = back && back.sc === startSc && back.x ? { x: back.x, y: back.y } : withMap(startSc, () => spawnPoint(slot));
    const st = { slot, sc: startSc, c: Math.min(CHARS.length - 1, Math.max(0, (conn.metadata && conn.metadata.c) | 0)), nm: cleanName(conn.metadata && conn.metadata.nm), x: sp.x, y: sp.y, dir: 'down', m: false };
    conns.set(conn.peer, { conn, slot, last: performance.now(), pid });
    const stt = freshStat(), sv = conn.metadata.sv || {};   // the guest's record of the story
    stt.cleared = stt.own = clampCleared(sv.c);   // own: the guest's own record / cleared: + what the room shares
    setupStat(stt, st.c, sv.g);           // the character decides the weapon and the lives (+ the detours' rewards)
    stt.sg = sv.g;                        // (kept for a change of character in the waiting room)
    stt.nm = st.nm;
    stt.sc = startSc;
    if (back) {                           // came back: the knock-outs and the picked-up treasures (and, with the same character, the lives) as they were
      const b = back.st; stt.ko = b.ko | 0; stt.prel = new Set(b.prel || []); stt.relic = b.relic && stt.prel.has(b.relic) ? b.relic : '';
      if (back.c === st.c) { stt.life = b.life; stt.lm = b.lm; stt.down = !!b.down; stt.downUntil = b.downUntil; }
      else if (b.heartP) { stt.lm++; stt.life = stt.lm; }                   // (battle: the heart piece stays with you, whatever the character)
      stt.heartP = !!b.heartP;
      gone.delete(pid);
    }
    stats.set(slot, stt);
    others.set(conn.peer, { ...st, dx: st.x, dy: st.y, t: 0 });
    conn.send({ t: 'welcome', slot, x: st.x, y: st.y, mode, sc: startSc, wait: !roomStarted, ps: roomStarted ? undefined : waitRoster(), isl: mode !== 'story' ? isleNow() : undefined });
    if (mode === 'story') {
      for (const k of roomInfo) conn.send({ t: 'info', k });                                      // hidden ways someone here has heard about
      for (const k of (Array.isArray(conn.metadata.info) ? conn.metadata.info : [])) if (INFO_TEXT[k] && !roomInfo.has(k) && mode === 'story') shareInfo(k);
      shareRelics();                                                                               // the treasures (and the prologue) are shared by the whole room
    }
    if (back) {
      if (stt.prel && stt.prel.size) conn.send({ t: 'prel', slot, rs: [...stt.prel], re: stt.relic || [...stt.prel][0] });
      conn.send({ t: 'note', text: '前の続きから遊べます（' + [mode !== 'story' ? '撃破数' : '', stt.prel && stt.prel.size ? '拾った秘宝' : '', back.c === st.c ? 'ライフ' : '', '場所'].filter(Boolean).join('・') + 'をもとどおりにしました）' });
    }
    toast('P' + slot + '（' + nameOf(st) + '）が' + (back ? 'もどってきました' : '入りました'));
    if (mode === 'pvp') pvpSetGoal(roomStarted);   // battle: more players, more knock-outs to win
    if (mode === 'coop' && DEBUG.coopRelics && !back) debugGiveRelics(slot);   // debug.html: everyone starts with every treasure
    renderList(); sendRoom();
  });
  conn.on('data', d => {
    const rec = conns.get(conn.peer); if (!rec) return;
    if (d.t === 'atk') {                        // a guest attacked: the host decides with its own weapon record
      const sst = stats.get(rec.slot);
      withMap((sst && sst.sc) || 'island', () => performAttack({ id: String(d.id), slot: rec.slot, w: String(d.w), x: +d.x, y: +d.y, ax: +d.ax || 0, ay: +d.ay || 0, ch: String(d.ch || '') }, conn.peer));
      return;
    }
    if (d.t === 'gear') { if (mode === 'story' && GEAR[d.k]) onGear(rec.slot, String(d.k)); return; }   // found a detour's reward
    if (d.t === 'info') { if (mode === 'story') shareInfo(String(d.k || '')); return; }   // someone heard where a hidden way is
    if (d.t === 'relic') { const st = stats.get(rec.slot); if (st) st.relic = RELICS[d.r] && hasRelic(st, d.r) ? String(d.r) : ''; return; }
    if (d.t === 'ping') { rec.last = performance.now(); return; }   // waiting room: still here
    if (d.t === 'bye') { dropPeer(conn.peer, d.cc ? 'char' : 'left'); return; }   // the guest left on purpose (cc: to change character, back soon)
    if (d.t === 'ready') { if (!roomStarted) { rec.ready = !!d.r; rec.last = performance.now(); sendRoom(); } return; }   // waiting room: 準備OK
    if (d.t === 'wname') {                      // waiting room: a new name
      if (roomStarted) return;
      const nm = cleanName(d.nm), st = stats.get(rec.slot), o = others.get(conn.peer);
      if (st) st.nm = nm;
      if (o) o.nm = nm;
      rec.last = performance.now(); sendRoom(); return;
    }
    if (d.t === 'wchar') {                      // waiting room: chose another character (and is no longer ready)
      if (roomStarted) return;
      const c = Math.min(CHARS.length - 1, Math.max(0, d.c | 0)), st = stats.get(rec.slot), o = others.get(conn.peer);
      if (st && st.c !== c) { setupStat(st, c, st.sg); rec.ready = false; }
      if (o) o.c = c;
      rec.last = performance.now(); sendRoom(); return;
    }
    if (d.t !== 's') return;
    rec.last = performance.now();
    const o = others.get(conn.peer);
    const nsc = mode === 'story' ? (SCENES[d.sc] ? d.sc : START_SC) : 'island';
    if (o) Object.assign(o, { c: d.c | 0, x: +d.x, y: +d.y, dir: ROWS[d.dir] !== undefined ? d.dir : 'down', m: !!d.m, sc: nsc });
    const st = stats.get(rec.slot);
    if (st && !(st.scLock > performance.now() && nsc !== st.sc)) { st.sc = nsc; if (o) o.sc = nsc; } else if (st && o) o.sc = st.sc;   // just warped: ignore old news
  });
  const drop = () => { const rec = conns.get(conn.peer); if (rec && rec.conn === conn) dropPeer(conn.peer, 'left'); };
  conn.on('close', drop);
  conn.on('error', drop);
}
// client side: replace the roster with the host's snapshot
function applyAll(ps) {
  const next = new Map();
  for (const p of ps) {
    if (p.slot === me.slot) {
      if (p.life !== undefined) { me.sd = p.sd | 0; me.life = p.life; me.lm = p.lm || LIFE_MAX; me.down = !!p.down; me.inv = !!p.inv; me.ko = p.ko | 0; if (WEAPONS[p.w]) me.w = p.w; me.fastUntil = performance.now() + (p.fs | 0); takeBuffs(p); }
      continue;
    }
    const key = 's' + p.slot, prev = others.get(key);
    next.set(key, { ...p, dx: prev ? prev.dx : p.x, dy: prev ? prev.dy : p.y, t: prev ? prev.t : 0, atkT: prev ? prev.atkT : -1e9 });
  }
  const changed = next.size !== others.size || [...next.keys()].some(k => !others.has(k));
  others = next;
  if (changed) renderList(); else refreshListIfChanged();
}
// 自分の位置など（子→親に送る）
function myState() { return { slot: me.slot, c: me.c, nm: me.nm || '', x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, dir: me.dir, m: me.m, sc: curScene, ...(isHost ? statOut(me.slot) : {}) }; }
// 親：ちがう場所にいる人は描かないので、一覧に出す分（ライフ・倒した数・武器・場所）と位置だけ
function farOut(p) { return { slot: p.slot, c: p.c, nm: p.nm, x: Math.round(p.x), y: Math.round(p.y), dir: 'down', m: false, sc: p.sc, life: p.life, lm: p.lm, down: p.down, ko: p.ko, w: p.w }; }
// 親：1人分のライフ・武器などを送る形に
function statOut(slot) { const st = stats.get(slot), now = performance.now(); return st ? { life: st.life, lm: st.lm || LIFE_MAX, down: st.down, inv: now < st.invUntil, ko: st.ko, w: st.weapon, sh: st.shoes ? 1 : 0, sd: st.shieldUntil > now ? 1 : 0, fs: Math.max(0, Math.round(st.fastUntil - now)), du: downLeft(st, now), ...buffOut(st, now) } : {}; }
// ダウン中：復活までの残り（ミリ秒）。時間が決まっていない（協力：階をクリアしたら）ときは -1、ダウンしていなければ 0
function downLeft(st, now) { return !st.down ? 0 : isFinite(st.downUntil) ? Math.max(1, Math.round(st.downUntil - now)) : -1; }
// 対戦のアイテムの残り（ミリ秒。0 も送る：受け取る側は Object.assign で上書きするので）
function buffOut(st, now) { const o = {}; for (const k in PVP_BUFFS) { const B = PVP_BUFFS[k]; if (B.b) o[B.b] = Math.max(0, Math.round((st[B.k] || 0) - now)); } return o; }
// 自分：残りミリ秒 → いつまで（me.bu）
function takeBuffs(p) {
  const now = performance.now(); me.bu = {}; for (const b of BUFF_KEYS) me.bu[b] = now + (p[b] | 0);
  const du = p.du | 0;                         // ...and when you get up again (the gauge while you are down)
  me.revAt = du > 0 ? now + du : du < 0 ? Infinity : 0;
  me.revTotal = !p.down ? 0 : du > 0 ? Math.max(me.revTotal || 0, du) : me.revTotal || 0;
}
// story: news only goes to players in the same place as the action (SC)
function broadcast(msg, exceptPeer) {
  const local = mode === 'story' && msg.t !== 'all';
  if (local) msg = { ...msg, sc: SC };
  for (const [id, { conn }] of conns) {
    if (id === exceptPeer || !conn.open) continue;
    if (local) { const o = others.get(id); if (!o || o.sc !== SC) continue; }
    conn.send(msg);
  }
}
function sendTo(slot, msg) {          // host → one player; false when that player is the host itself
  if (slot === me.slot) return false;
  for (const rec of conns.values()) if (rec.slot === slot && rec.conn.open) rec.conn.send(msg);
  return true;
}
// P番号 → ほかのプレイヤー
function otherBySlot(slot) { for (const o of others.values()) if (o.slot === slot) return o; return null; }
function syncFromStats() {    // host: copy authoritative battle state onto the drawn players
  const mine = statOut(me.slot); Object.assign(me, mine); if (mine.w) { me.w = mine.w; me.fastUntil = performance.now() + mine.fs; takeBuffs(mine); }
  for (const o of others.values()) Object.assign(o, statOut(o.slot));
  refreshListIfChanged();
}
// 参加者一覧に変化があれば描き直す
function refreshListIfChanged() {
  const sig = [me, ...others.values()].map(p => p.slot + ':' + p.life + ':' + p.down + ':' + p.ko + ':' + (p === me ? me.w : p.w) + ':' + (p === me ? curScene : p.sc)).join('|');
  if (sig !== listSig) { listSig = sig; renderList(); }
}
function sendNote(slot, text) {     // host: a message for one player only
  if (slot === me.slot) { toast(text); return; }
  for (const rec of conns.values()) if (rec.slot === slot && rec.conn.open) rec.conn.send({ t: 'note', text });
}
// 親：いやしの杖のキャラ（aura）は、10秒ごとに近くの仲間（自分も）のライフを1回復（対戦では自分だけ）
const AURA_MS = 10000, AURA_R = 64;
function stepAuras(now) {
  for (const [slot, st] of stats) {
    if (!charStat(st.c).aura || st.down) continue;
    if (!st.auraAt) st.auraAt = now + AURA_MS;
    if (now < st.auraAt) continue;
    st.auraAt = now + AURA_MS;
    withMap(st.sc || 'island', () => {
      const src = playerTargets().find(p => p.slot === slot); if (!src) return;
      const healed = [];
      for (const p of alivePlayers()) {
        if (mode === 'pvp' && p.slot !== slot) continue;
        if (Math.hypot(p.x - src.x, (p.y - src.y) / .6) > AURA_R) continue;
        const s2 = stats.get(p.slot);
        if (s2 && s2.life < lifeMaxOf(s2)) { s2.life++; healed.push(p.slot); }
      }
      if (!healed.length) return;
      const m = { t: 'heal', slot, x: Math.round(src.x), y: Math.round(src.y), healed, r: AURA_R };
      broadcast(m); if (SC === curScene) onHealFx(m);
    });
  }
}
// 親：対戦で復活する場所。島の歩ける所を20か所ためして、ほかの人（と大きな魔物）からいちばん遠い所
function farSpot(slot) {
  const foes = [...alivePlayers().filter(q => q.slot !== slot), ...[...enemies.values()].filter(e => e.sc === SC && ENEMY_TYPES[e.type].mid)];
  let best = null, bestD = -1;
  for (let i = 0; i < 20; i++) {
    const p = randomLandSpot(), d = foes.length ? Math.min(...foes.map(q => Math.hypot(q.x - p.x, q.y - p.y))) : 0;
    if (d > bestD) { best = p; bestD = d; }
  }
  return best || randomLandSpot();
}
// 待機部屋：1秒ごとに「まだいるよ」を送り合う。15秒届かない人は部屋から外す（親が消えたら子はロビーへ）
let waitPing = 0;
function waitTick(now) {
  if (now < waitPing) return;
  waitPing = now + 1000;
  if (isHost) {
    for (const [id, rec] of [...conns]) {
      if (now - rec.last > TIMEOUT_MS) { dropPeer(id, 'timeout'); continue; }
      if (rec.conn.open) rec.conn.send({ t: 'ping' });
    }
  } else if (hostConn) {
    if (now - lastHostMsg > TIMEOUT_MS) { endRoom('親との通信が途切れたため、部屋から出ました。'); return; }
    if (hostConn.open) hostConn.send({ t: 'ping' });
  }
}
// 1秒に約15回：親は全員の状態を計算して送る／子は自分の位置を送る
function netTick() {
  if (screen === 'wait' && peer) { waitTick(performance.now()); return; }
  if (screen !== 'play' || !peer) return;
  const now = performance.now();
  if (isHost) {
    for (const [id, rec] of [...conns]) if (now - rec.last > TIMEOUT_MS) dropPeer(id, 'timeout');
    const hs = stats.get(me.slot); if (hs) hs.sc = curScene;
    for (const [slot, st] of stats) {            // revive downed players (near a living friend in the same place)
      if (!(st.down && now >= st.downUntil)) continue;
      withMap(st.sc || 'island', () => {
        st.down = false; st.life = lifeMaxOf(st);
        st.invUntil = now + (mode === 'pvp' ? PVP_SPAWN_INV_MS : SPAWN_INV_MS); st.spawnProt = mode === 'pvp';
        let p = mode === 'pvp' ? farSpot(slot) : randomLandSpot();
        if (mode !== 'pvp') {
          const mates = alivePlayers().filter(q => q.slot !== slot);
          const m = pickOne(mates);
          if (m) for (let i = 0; i < 20; i++) { const x = m.x + (Math.random() - .5) * 60, y = m.y + (Math.random() - .5) * 40; if (canStand(x, y)) { p = { x, y }; break; } }
        }
        const msg = { t: 'respawn', slot, x: p.x, y: p.y, lm: lifeMaxOf(st), pv: mode === 'pvp' ? PVP_SPAWN_INV_MS : 0 };
        broadcast(msg); onRespawn(msg);
      });
    }
    stepAuras(now);
    if (DEBUG.god) { const st = stats.get(me.slot); if (st) { st.invUntil = now + 2000; if (st.down) { st.down = false; st.life = lifeMaxOf(st); } } }   // debug: invincible (debug.html)
    if (mode === 'coop') withMap('island', () => stepCoop(now));
    else if (mode === 'pvp') withMap('island', () => stepPvp(now));
    else if (mode === 'story') stepAreas(now);
    syncFromStats();
    const places = new Set([...stats.values()].map(st => st.sc || 'island'));
    for (const sc of places) withMap(sc, () => stepPickups(now));
    const ps = [myState(), ...[...others.values()].map(o => ({ slot: o.slot, c: o.c, nm: o.nm || '', x: o.x, y: o.y, dir: o.dir, m: o.m, sc: o.sc, ...statOut(o.slot) }))];
    // 10人まで遊べるので、送る量をへらす：場所ごとの中身は1回だけ作り、ほかの場所にいる人は一覧に要る分だけ送る
    const byPlace = new Map();
    const packFor = sc => {
      if (!byPlace.has(sc)) byPlace.set(sc, { t: 'all', ps: ps.map(p => (p.sc || 'island') === sc ? p : farOut(p)), g: gameOutFor(sc), en: enemiesOut(sc),
        pk: [...pickups.values()].filter(p => p.sc === sc).map(p => [p.id, p.w, Math.round(p.x), Math.round(p.y)]) });
      return byPlace.get(sc);
    };
    for (const [pid, rec] of conns) {          // everyone gets the news of their own place
      if (!rec.conn.open) continue;
      const o = others.get(pid), sc = (o && o.sc) || 'island';
      rec.conn.send(packFor(sc));
    }
    updateGameUI(gameOutFor(curScene));
  } else if (hostConn) {
    if (now - lastHostMsg > TIMEOUT_MS) { endRoom('親との通信が途切れたため、部屋から出ました。'); return; }
    if (hostConn.open) hostConn.send({ t: 's', ...myState() });
  }
}
(() => {
  let worker = null;
  try {
    const src = 'setInterval(() => postMessage(0), ' + SEND_MS + ');';
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = netTick;
  } catch (e) { worker = null; }
  if (!worker) setInterval(netTick, SEND_MS);
})();
