// ================================================================================================
// js/render.js — 画面に描く・毎フレームの処理
// drawing helpers (enemies, characters, pickups, hearts) and frame(): move, update, draw — 60 times a second
// (loaded 16/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   windNow() / drift() … 風・川の流れで体が流される（協力でも流れる。本人の決め 2026-12-21b）
//   drawEnemy() / drawChar() / drawPickup() など … 画面に描く部品
//   drawDark() … 雷の遺跡・深淵の暗さ（協力の雷の遺跡は明るめ）。drawMinimap() … 古代の地図
//   frame(now) … 1秒に60回：自分を動かす → 親は敵・弾・進み具合を進める → 全部を描く
// ================================================================================================

// ---- 流される（風の山道の風・滝の裏の洞窟の流れ・大怪鳥の羽ばたき） ----
// 風の山道の風：7秒ごとに向きが変わる（最初の1.5秒はおさまっていて、次の向きを矢印で予告）。時計から決めるので全員同じ
function windNow() {
  const S = SCENES[curScene]; if (!S || !S.wind) return null;   // (story: 風の山道 / battle and co-op: 嵐の高原)
  const t = Date.now(), k = Math.floor(t / 7000), ph = (t % 7000) / 1000, dirs = [[1, 0], [0, -1], [-1, 0], [0, 1], [1, 0], [-1, 0]];
  const d = dirs[(Math.imul(k, 2654435761) >>> 0) % dirs.length];
  return { dx: d[0], dy: d[1], on: ph >= 1.5 };
}
// 自分を流す（立てる所だけ）
function drift(vx, vy, dt) {
  const mx = vx * dt, my = vy * dt;
  if (canStand(me.x + mx, me.y)) me.x += mx;
  if (canStand(me.x, me.y + my)) me.y += my;
}
// ---- 描く部品 ----------------------------------------------------
function pushObstacleDrawables(list) {     // only those near the screen
  const x0 = Math.floor(camX / TILE) - 1, y0 = Math.floor(camY / TILE) - 1;
  const x1 = Math.ceil((camX + VW) / TILE) + 1, y1 = Math.ceil((camY + VH) / TILE) + 3;
  for (let y = Math.max(0, y0); y < Math.min(MAP_H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(MAP_W, x1); x++) {
    const o = obst[y][x]; if (!o || o === 3) continue;
    const v = ((x * 7 + y * 13) % 2);
    const bx = x * TILE + 8, by = y * TILE + 15;
    const set = OB_SPRITES[SCENES[curScene].theme] || OB_SPRITES.grass, im = set[o][v];
    if (o === 2) list.push({ y: by, draw: () => {
      const behind = me.y < by && me.y > by - 30 && Math.abs(me.x - bx) < 15;   // you are behind this tree: see through it
      if (behind) ctx.globalAlpha = .5;
      ctx.drawImage(im, bx - (im.width >> 1), by - im.height + 1);
      ctx.globalAlpha = 1;
    } });
    else list.push({ y: by, draw: () => ctx.drawImage(im, bx - (im.width >> 1), by - im.height + 1) });
  }
}
function drawWaves(now) {   // little moving highlights on visible sea tiles
  if (!THEME.wave) return;
  const x0 = Math.floor(camX / TILE) - 1, y0 = Math.floor(camY / TILE) - 1;
  const x1 = Math.ceil((camX + VW) / TILE) + 1, y1 = Math.ceil((camY + VH) / TILE) + 1;
  ctx.fillStyle = THEME.wave;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const inMap = x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
    if (inMap && land[y][x]) continue;
    const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    if (h % 5) continue;
    const ph = (now / 900 + (h % 97) / 97) % 1;
    const wx = x * TILE + 2 + (h % 7) + Math.round(Math.sin(ph * Math.PI * 2) * 2), wy = y * TILE + 4 + (h >> 3) % 8;
    ctx.fillRect(wx, wy, 4, 1); ctx.fillRect(wx + 1, wy - 1, 2, 1);
  }
}
// キラッと光る星（size 0-3 でまたたく）
function drawSparkle(x, y, size, col) {
  const s = Math.round(size) + 1, X = Math.round(x), Y = Math.round(y);
  ctx.fillStyle = col; ctx.fillRect(X - s, Y, s * 2 + 1, 1); ctx.fillRect(X, Y - s, 1, s * 2 + 1);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(X, Y, 1, 1);
}
// 回復したとき：回復した人のまわりに星がまたたいて「+1」が浮かぶ／回復の届く範囲の輪
function drawHeals(now) {
  healFx = healFx.filter(h => now - h.t < (h.k === 'ring' ? 600 : 1100));
  for (const h of healFx) {
    const q = (now - h.t) / (h.k === 'ring' ? 600 : 1100);
    ctx.save();
    if (h.k === 'ring') {
      ctx.globalAlpha = (1 - q) * .8; ctx.strokeStyle = '#a8ffb8'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(h.x, h.y, h.r * (.5 + .5 * q), h.r * .6 * (.5 + .5 * q), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore(); continue;
    }
    const p = h.slot === me.slot ? { x: me.x, y: me.y } : (o => o && (o.sc || 'island') === curScene ? { x: o.dx, y: o.dy } : null)(otherBySlot(h.slot));
    if (!p) { ctx.restore(); continue; }
    ctx.globalAlpha = q < .7 ? 1 : (1 - q) / .3;
    for (let i = 0; i < 7; i++) {                  // stars circling up around the person
      const a = i / 7 * Math.PI * 2 + q * 4, rr = 11 + 3 * Math.sin(i + q * 6);
      drawSparkle(p.x + Math.cos(a) * rr, p.y - 14 + Math.sin(a) * rr * .7 - q * 12, (now / 80 + i * 1.3) % 4, i % 2 ? '#b8ffc4' : '#fff6a8');
    }
    ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#103a18'; ctx.fillText('+1', p.x + 1, p.y - 39 - q * 12);
    ctx.fillStyle = '#7dff95'; ctx.fillText('+1', p.x, p.y - 40 - q * 12);
    ctx.restore();
  }
}
// 雷の遺跡の暗さ：人のまわりだけ見える
const darkCv = document.createElement('canvas');
function drawDark(list, now) {
  if (darkCv.width !== VW || darkCv.height !== VH) { darkCv.width = VW; darkCv.height = VH; }
  const g = darkCv.getContext('2d');
  const co = mode === 'coop' && isleKind === 'ruin', big = co && (storyPh === 'boss' || storyPh === 'mid');   // co-op 雷の遺跡: lighter, and wider during the mid-boss / boss (2026-12-21)
  g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, VW, VH); g.fillStyle = 'rgba(6, 4, 10, ' + (big ? .55 : co ? .7 : .86) + ')'; g.fillRect(0, 0, VW, VH);
  g.globalCompositeOperation = 'destination-out';
  const hole = (x, y, r) => { const gr = g.createRadialGradient(x - camX, y - camY, r * .35, x - camX, y - camY, r); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x - camX, y - camY, r, 0, Math.PI * 2); g.fill(); };
  for (const p of list) hole(p.x, p.y - 12, (p.lt ? 160 : big ? 170 : co ? 140 : 100) + Math.sin(now / 300 + p.slot) * 3);   // (a glowing lantern: much wider)
  if (co) for (const e of enemies.values()) { const T = ENEMY_TYPES[e.type]; hole(isHost ? e.x : e.dx, (isHost ? e.y : e.dy) - 12, e.boss ? 190 : T.mid ? 130 : 46); }   // co-op: every monster glows a little, big ones a lot
  for (const e of enemies.values()) if (ENEMY_TYPES[e.type].key === 'spark_slime') hole(isHost ? e.x : e.dx, (isHost ? e.y : e.dy) - 6, 22);   // the thunder slimes glow
  ctx.drawImage(darkCv, camX, camY);
}
// 滝の裏の洞窟の流れ：流れる向きに白いすじが動く
function drawFlow(now) {
  const x0 = Math.floor(camX / TILE) - 1, x1 = Math.ceil((camX + VW) / TILE) + 1, y0 = Math.max(0, Math.floor(camY / TILE)), y1 = Math.min(MAP_H, Math.ceil((camY + VH) / TILE) + 1);
  ctx.fillStyle = 'rgba(230, 248, 255, .75)';
  for (let y = y0; y < y1; y++) { const d = FLOW[y]; if (!d) continue;
    for (let x = x0; x < x1; x++) { if (x < 0 || x >= MAP_W || !land[y][x] || beach[y][x]) continue;
      const ph = ((now / 1000 * d * 46 / TILE + x + (y % 2) * .5) % 1 + 1) % 1; ctx.fillRect(Math.round(x * TILE + ph * TILE), y * TILE + 4 + (x % 2) * 6, 4, 1); } }
}
// 風の山道の風：画面を流れるすじと、上の矢印（おさまっている間は次の向きを予告）
function drawWind(w, now) {
  ctx.save();
  if (w.on) {
    ctx.strokeStyle = 'rgba(240, 250, 255, .55)'; ctx.lineWidth = 1;
    for (let i = 0; i < 28; i++) {
      const h = (i * 2654435761 >>> 0), sp = 220 + h % 120, t = now / 1000 * sp;
      const len = VW + VH, a = ((h % 997) + t) % len, b = (h >>> 10) % (w.dx ? VH : VW);
      const x = w.dx ? (w.dx > 0 ? a : len - a) - VH / 2 : b, y = w.dx ? b : (w.dy > 0 ? a : len - a) - VW / 2;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - w.dx * 14, y - w.dy * 14); ctx.stroke();
    }
  }
  const cx = VW / 2, cy = Math.round(VH * .2), ang = Math.atan2(w.dy, w.dx);
  ctx.globalAlpha = w.on ? .9 : .4 + .5 * ((now / 200 | 0) % 2);
  ctx.translate(cx, cy); ctx.rotate(ang);
  ctx.fillStyle = '#1b2a33'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(-6, -10); ctx.lineTo(-2, 0); ctx.lineTo(-6, 10); ctx.closePath(); ctx.fill();
  ctx.fillStyle = w.on ? '#bff3ff' : '#ffffff'; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-4, -7); ctx.lineTo(-1, 0); ctx.lineTo(-4, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
}
// その階段・建物を使えるか（城の広場の空と地下への階段は、魔王を倒した人だけ）
function doorOpen(d) { return d.need !== 'end' || hasCh(prog(), 6); }
// 階段（空へ：光の柱と雲の段／地下へ：暗い穴と石段）
function drawStairs(d, now) {
  const x = Math.round(d.x), y = Math.round(d.y), up = d.look === 'sky' || d.look === 'underup';
  ctx.save();
  if (d.look === 'sky' || d.look === 'skydown') {
    ctx.globalAlpha = .28 + .1 * Math.sin(now / 300); ctx.fillStyle = '#fff6c8'; ctx.fillRect(x - 12, y - 90, 24, 92);   // a pillar of light
    ctx.globalAlpha = 1;
    for (let i = 0; i < 5; i++) { const sy = y - 4 - i * 9, sx = x - 13 + (i % 2) * 4; ctx.fillStyle = '#d6e8f5'; ctx.fillRect(sx, sy, 22, 5); ctx.fillStyle = '#ffffff'; ctx.fillRect(sx + 2, sy, 18, 2); }
    for (let i = 0; i < 4; i++) drawSparkle(x - 14 + i * 9, y - 50 - ((now / 25 + i * 20) % 40), (now / 90 + i) % 4, '#fff3a8');
  } else {
    ctx.fillStyle = '#0a0812'; ctx.beginPath(); ctx.ellipse(x, y - 6, 18, 10, 0, 0, Math.PI * 2); ctx.fill();               // a dark hole
    ctx.fillStyle = '#5a5870'; for (let i = 0; i < 4; i++) ctx.fillRect(x - 12 + i * 2, y - 10 + i * 3, 24 - i * 4, 2);       // stone steps going down
    ctx.globalAlpha = .35 + .2 * Math.sin(now / 260); ctx.strokeStyle = '#a06bff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y - 6, 20, 11, 0, 0, Math.PI * 2); ctx.stroke();
    if (up) { ctx.globalAlpha = .5; ctx.fillStyle = '#c8c0ff'; ctx.fillRect(x - 1, y - 30, 2, 18); ctx.fillRect(x - 4, y - 27, 8, 2); }
  }
  ctx.restore();
  if (talkTo && talkTo.door === d) { const b = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 40 - b, 3, 6); ctx.fillRect(x - 1, y - 32 - b, 3, 2); }
}
// 雷の町の時計塔（聞いていると黄色く光る）
function drawTower(d, now) {
  const x = Math.round(d.x), y = Math.round(d.y), known = infoKnown(d.info);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x - 17, y - 2, 34, 4);
  ctx.fillStyle = '#3a3446'; ctx.fillRect(x - 15, y - 62, 30, 62);
  ctx.fillStyle = '#a59d8f'; ctx.fillRect(x - 14, y - 61, 28, 60);
  ctx.fillStyle = '#8b8478'; for (let r = 0; r < 10; r++) ctx.fillRect(x - 14, y - 56 + r * 6, 28, 1);
  ctx.fillStyle = '#46546a'; for (let i = 0; i < 9; i++) ctx.fillRect(x - 17 + i, y - 70 - i, 34 - i * 2, 1);   // roof
  ctx.fillStyle = '#f4f0e2'; ctx.beginPath(); ctx.arc(x, y - 46, 8, 0, Math.PI * 2); ctx.fill();           // clock
  ctx.strokeStyle = '#3a3446'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y - 46, 8, 0, Math.PI * 2); ctx.stroke();
  const a = now / 4000; ctx.beginPath(); ctx.moveTo(x, y - 46); ctx.lineTo(x + Math.cos(a) * 6, y - 46 + Math.sin(a) * 6); ctx.moveTo(x, y - 46); ctx.lineTo(x, y - 51); ctx.stroke();
  ctx.fillStyle = '#4a321d'; ctx.fillRect(x - 6, y - 16, 12, 16); ctx.fillStyle = known ? ((now / 200 | 0) % 2 ? '#ffe14a' : '#d8b020') : '#2b1d12'; ctx.fillRect(x - 4, y - 14, 8, 14);
  if (known) { ctx.save(); ctx.globalAlpha = .3 + .2 * Math.sin(now / 220); ctx.fillStyle = '#ffe14a'; ctx.beginPath(); ctx.ellipse(x, y + 2, 22, 9, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
  if (talkTo && talkTo.door === d) { const b = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 84 - b, 3, 6); ctx.fillRect(x - 1, y - 76 - b, 3, 2); }
}
const HEART = ['01010', '11111', '11111', '01110', '00100'];
// メロンソーダ中の足あと
function drawSpeedTrail(x, y, now) {
  ctx.fillStyle = 'rgba(200, 255, 210, .7)';
  const ph = (now / 60 | 0) % 3;
  for (let i = 0; i < 3; i++) ctx.fillRect(Math.round(x) - 9 + ((i + ph) % 3) * 6, Math.round(y) - 1 - i % 2, 3, 1);
}
// 地面の物（ケーキ・メロンソーダ・対戦の秘宝）を描く
function drawPickup(pk, now) {
  if (String(pk.w).startsWith('relic_')) {        // battle: a treasure on the ground, a glowing orb in its colour
    const R = RELICS[pk.w.slice(6)]; if (!R) return;
    const x = Math.round(pk.x), y = Math.round(pk.y), bob = Math.round(Math.sin(now / 220 + pk.id) * 2);
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = .35 + .15 * Math.sin(now / 160); ctx.fillStyle = 'rgb(' + R.col + ')'; ctx.beginPath(); ctx.arc(x, y - 12 + bob, 11, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(x, y - 12 + bob, 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 2, y - 16 + bob, 3, 3);
    ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
    ctx.strokeText(R.short, x, y - 25 + bob); ctx.fillText(R.short, x, y - 25 + bob);
    ctx.restore(); return;
  }
  const im = ITEM_IMGS[pk.w]; if (!im || !im.complete || !im.naturalWidth) return;
  const bob = Math.round(Math.sin(now / 250 + pk.id) * 2), sc = im.height > 24 ? .5 : 1;
  const w = Math.round(im.width * sc), h = Math.round(im.height * sc), x = Math.round(pk.x), y = Math.round(pk.y);
  ctx.fillStyle = 'rgba(255, 240, 150, .35)'; ctx.beginPath(); ctx.ellipse(x, y - 1, 8, 3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(im, x - Math.round(w / 2), y - h - 4 + bob, w, h);
  if ((now / 400 | 0) % 2) { ctx.fillStyle = '#fff8c8'; ctx.fillRect(x + 5, y - h - 6 + bob, 1, 1); ctx.fillRect(x - 6, y - 8 + bob, 1, 1); }
}
// 秘宝で開く寄り道：扉の前の台（燭台・水の器・風車・雷の装置）。光っていないうちは、その秘宝を持っているとうっすら光る
function drawSwitch(s, now) {
  const on = sealSw.has(s.id), col = RELICS[s.relic].col, x = Math.round(s.x), y = Math.round(s.y), hint = !on && ownedRelics().includes(s.relic);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x - 8, y - 1, 16, 2);
  if (hint || on) { ctx.globalAlpha = on ? .35 : .18 + .12 * Math.sin(now / 300); ctx.fillStyle = 'rgb(' + col + ')'; ctx.beginPath(); ctx.ellipse(x, y - 10, 13, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; }
  if (s.kind === 'torch') {                       // 燭台
    ctx.fillStyle = '#4a4248'; ctx.fillRect(x - 1, y - 16, 3, 16); ctx.fillRect(x - 5, y - 2, 11, 2); ctx.fillStyle = '#6d6470'; ctx.fillRect(x - 5, y - 19, 11, 3);
    if (on) for (let i = 0; i < 3; i++) { const f = (now / 90 + i) % 3; ctx.fillStyle = ['#ffe066', '#ff8a2a', '#d23a1a'][i]; ctx.fillRect(x - 2 + (i - 1), Math.round(y - 25 + i * 2 - f), 3, 5 - i); }
  } else if (s.kind === 'basin') {                // 水の器
    ctx.fillStyle = '#5d6168'; ctx.fillRect(x - 2, y - 9, 5, 9); ctx.fillStyle = '#8a8f95'; ctx.fillRect(x - 7, y - 14, 15, 5); ctx.fillStyle = '#6b7076'; ctx.fillRect(x - 6, y - 15, 13, 1);
    if (on) { ctx.fillStyle = '#3f8fd6'; ctx.fillRect(x - 6, y - 14, 13, 2); ctx.fillStyle = 'rgba(220, 235, 245, .7)'; for (let i = 0; i < 3; i++) { const q = (now / 600 + i / 3) % 1; ctx.fillRect(x - 4 + i * 4, Math.round(y - 17 - q * 12), 2, 2); } }
  } else if (s.kind === 'mill') {                 // 風車
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x - 1, y - 18, 3, 18); ctx.fillStyle = '#5a3d22'; ctx.fillRect(x - 4, y - 2, 9, 2);
    const a0 = on ? now / 120 : .4;
    ctx.strokeStyle = on ? '#e8fff0' : '#b9b2a2'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const a = a0 + i * Math.PI / 2; ctx.beginPath(); ctx.moveTo(x + .5, y - 18); ctx.lineTo(x + .5 + Math.cos(a) * 9, y - 18 + Math.sin(a) * 9); ctx.stroke(); }
  } else if (s.kind === 'lightp' || s.kind === 'darkp') {   // 光の台座・闇の台座：石の台の上に宝玉
    const lt = s.kind === 'lightp';
    ctx.fillStyle = '#6d6676'; ctx.fillRect(x - 5, y - 12, 11, 12); ctx.fillStyle = '#857e8e'; ctx.fillRect(x - 7, y - 14, 15, 3); ctx.fillRect(x - 7, y - 2, 15, 2);
    ctx.fillStyle = lt ? (on ? '#fffbe0' : '#9c9478') : (on ? '#b98cff' : '#4a3a63');
    ctx.fillRect(x - 3, y - 21, 7, 7); ctx.fillRect(x - 2, y - 22, 5, 9);
    if (on) {
      ctx.globalAlpha = .55 + .25 * Math.sin(now / 200); ctx.fillStyle = lt ? '#fff6c0' : '#7a3cff';
      for (let i = 0; i < 4; i++) { const a = now / (lt ? 500 : 700) * (lt ? 1 : -1) + i * Math.PI / 2; ctx.fillRect(Math.round(x + Math.cos(a) * 8), Math.round(y - 18 + Math.sin(a) * 5), 2, 2); }
      ctx.globalAlpha = 1;
    }
  } else {                                        // 雷の装置
    ctx.fillStyle = '#4b5560'; ctx.fillRect(x - 6, y - 14, 13, 14); ctx.fillStyle = '#6f7d8a'; ctx.fillRect(x - 5, y - 13, 11, 3); ctx.fillStyle = '#c9a33a'; ctx.fillRect(x - 1, y - 20, 3, 6);
    ctx.fillStyle = on ? ((now / 120 | 0) % 2 ? '#fff6a0' : '#ffd84a') : '#2b3138'; ctx.fillRect(x - 3, y - 8, 7, 3);
    if (on && (now / 90 | 0) % 3 === 0) { ctx.strokeStyle = '#fff6a0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - 20); ctx.lineTo(x - 4, y - 25); ctx.lineTo(x + 2, y - 27); ctx.lineTo(x - 2, y - 32); ctx.stroke(); }
  }
  ctx.restore();
}
// 秘宝で開く扉（閉まっている間は、2つの台の色の印がつく）
function drawSealDoor(ex, now) {
  const x0 = ex.x0, y0 = ex.y0 - 6, w = ex.x1 - ex.x0, h = ex.y1 - ex.y0 + 6, open = sealOpen(), sw = SWITCHES;
  ctx.save();
  ctx.fillStyle = '#3a3238'; ctx.fillRect(x0 - 2, y0 - 6, w + 4, 6); ctx.fillRect(x0 - 2, y0, 4, h); ctx.fillRect(x0 + w - 2, y0, 4, h);   // the frame
  if (open) { ctx.fillStyle = 'rgba(10, 8, 14, .85)'; ctx.fillRect(x0 + 2, y0, w - 4, h); ctx.fillStyle = 'rgba(255, 240, 170, ' + (.25 + .15 * Math.sin(now / 250)).toFixed(2) + ')'; ctx.fillRect(x0 + 6, y0 + h / 2 - 4, w - 12, 8); }
  else {
    ctx.fillStyle = sw[0] && sw[0].kind === 'mill' ? '#5b636b' : '#7a7068'; ctx.fillRect(x0 + 2, y0, w - 4, h);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x0 + w / 2 - 1, y0, 2, h);
    sw.forEach((s, i) => { const lit = sealSw.has(s.id); ctx.fillStyle = lit ? 'rgb(' + RELICS[s.relic].col + ')' : 'rgba(' + RELICS[s.relic].col + ', .35)'; ctx.fillRect(Math.round(x0 + w / 2 - 3), Math.round(y0 + h * (i ? .62 : .22)), 6, 6); });
  }
  ctx.restore();
}
// 町の祠（2つの台がそろうと扉が開く。中のごほうびを自分がまだ取っていなければ光がもれる）
function drawShrine(d, now) {
  const x = Math.round(d.x), y = Math.round(d.y), open = sealOpen(), left = !save.gear[d.gear];
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x - 17, y - 1, 34, 3);
  ctx.fillStyle = '#7d756a'; ctx.fillRect(x - 15, y - 24, 30, 24);                 // stone walls
  ctx.fillStyle = '#958c7e'; for (let r = 0; r < 4; r++) ctx.fillRect(x - 15, y - 24 + r * 6, 30, 1);
  ctx.fillStyle = '#5b3a2c'; ctx.beginPath(); ctx.moveTo(x - 19, y - 23); ctx.lineTo(x, y - 36); ctx.lineTo(x + 19, y - 23); ctx.closePath(); ctx.fill();   // roof
  ctx.fillStyle = '#7a4c36'; ctx.fillRect(x - 19, y - 24, 38, 2);
  if (open) {
    ctx.fillStyle = '#1b1620'; ctx.fillRect(x - 6, y - 17, 12, 17);
    if (left) { ctx.globalAlpha = .45 + .2 * Math.sin(now / 220); ctx.fillStyle = '#fff1b0'; ctx.fillRect(x - 4, y - 14, 8, 12); ctx.globalAlpha = 1; }
  } else {
    ctx.fillStyle = '#4a3a2e'; ctx.fillRect(x - 6, y - 17, 12, 17); ctx.fillStyle = '#2e241c'; ctx.fillRect(x, y - 17, 1, 17);
    SWITCHES.forEach((s, i) => { ctx.fillStyle = sealSw.has(s.id) ? 'rgb(' + RELICS[s.relic].col + ')' : 'rgba(' + RELICS[s.relic].col + ', .35)'; ctx.fillRect(x + (i ? 2 : -5), y - 11, 3, 3); });
  }
  if (talkTo && talkTo.door === d) { const b = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 46 - b, 3, 6); ctx.fillRect(x - 1, y - 38 - b, 3, 2); }
  ctx.restore();
}
// 塔・迷宮の記録の看板（自分の最高到達階を書く。制覇なら金色）
function drawRecordBoard(bd, now) {
  const x = Math.round(bd.x), y = Math.round(bd.y), b = (save.tower && save.tower[bd.key]) | 0, top = b >= TOWER_TOP;
  ctx.save();
  ctx.fillStyle = '#5a3d22'; ctx.fillRect(x - 12, y - 8, 3, 9); ctx.fillRect(x + 9, y - 8, 3, 9);                  // legs
  ctx.fillStyle = top ? '#d7a945' : '#7a5530'; ctx.fillRect(x - 16, y - 30, 32, 23);                             // the board
  ctx.fillStyle = top ? '#fff1b8' : '#e9d3a5'; ctx.fillRect(x - 14, y - 28, 28, 19);
  ctx.fillStyle = '#3a2412'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 6px sans-serif'; ctx.fillText(bd.key === 'sky' ? '天空の塔' : '深淵の迷宮', x, y - 24);
  ctx.font = '700 8px sans-serif'; ctx.fillText(top ? '制覇！' : b > 0 ? (bd.key === 'sky' ? '' : 'B') + b + 'F' : '―', x, y - 15);
  if (top) { ctx.globalAlpha = .5 + .4 * Math.sin(now / 300); ctx.fillStyle = '#fff'; ctx.fillRect(x + 11, y - 29, 2, 2); ctx.fillRect(x - 13, y - 12, 2, 2); }
  ctx.restore();
  if (talkTo && talkTo.board === bd) { const k = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 42 - k, 3, 6); ctx.fillRect(x - 1, y - 34 - k, 3, 2); }
}
// お城の王家の間への扉（壁の中。魔王を倒すまでは鎖と錠前がかかっている）
function drawRoyalDoor(d, now) {
  const x = Math.round(d.x), y = Math.round(d.y), locked = d.lock && !hasCh(prog(), d.lock);
  ctx.save();
  ctx.fillStyle = '#d7a945'; ctx.fillRect(x - 13, y - 30, 26, 30);                  // gold frame
  ctx.fillStyle = '#2b1d12'; ctx.fillRect(x - 11, y - 28, 22, 28);
  ctx.fillStyle = locked ? '#5a3a24' : '#140f1c'; ctx.fillRect(x - 10, y - 27, 20, 27);
  if (locked) {
    ctx.fillStyle = '#3e2818'; ctx.fillRect(x, y - 27, 1, 27); ctx.fillRect(x - 10, y - 14, 20, 1);
    ctx.strokeStyle = '#9aa0a8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 10, y - 24); ctx.lineTo(x + 10, y - 6); ctx.moveTo(x + 10, y - 24); ctx.lineTo(x - 10, y - 6); ctx.stroke();   // chains
    ctx.fillStyle = '#c9a33a'; ctx.fillRect(x - 3, y - 17, 7, 6); ctx.fillStyle = '#6b5420'; ctx.fillRect(x, y - 15, 1, 2);   // padlock
  } else {
    ctx.globalAlpha = .35 + .2 * Math.sin(now / 260); ctx.fillStyle = '#b98cff'; ctx.fillRect(x - 8, y - 25, 16, 25); ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#ffd36b'; ctx.fillRect(x - 2, y - 36, 5, 4); ctx.fillRect(x - 4, y - 34, 9, 2);   // crown crest
  if (talkTo && talkTo.door === d) { const b = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y - 48 - b, 3, 6); ctx.fillRect(x - 1, y - 40 - b, 3, 2); }
  ctx.restore();
}
// 古代の地図：右下の「地図」で出す・しまう（ブラウザに覚える）
$('mapbtn').addEventListener('click', () => { miniOn = !miniOn; try { localStorage.setItem('dotwalk_minimap', miniOn ? 'on' : 'off'); } catch (e) {} });
// 古代の地図：左下に、いる場所のミニマップ（出口・ボスの出口・聞いた隠れた入口・仲間・自分）
let miniOn = (() => { try { return localStorage.getItem('dotwalk_minimap') !== 'off'; } catch (e) { return true; } })();
let miniShownW = 0;
function drawMinimap(now) {
  const el = $('mini'), on = mode === 'story' && save.gear.map && miniOn && screen === 'play';
  if (el.hidden === on) el.hidden = !on;
  const play = $('play'); if (play.classList.contains('has-mini') !== on) play.classList.toggle('has-mini', on);
  if (!on) return;
  const W = 168, s = W / WORLD_W, H = Math.round(WORLD_H * s);
  if (el.width !== W || el.height !== H) { el.width = W; el.height = H; }
  const shown = el.offsetWidth; if (shown && shown !== miniShownW) { miniShownW = shown; play.style.setProperty('--miniW', shown + 'px'); }   // the top bar keeps clear of it
  const m = el.getContext('2d');
  m.imageSmoothingEnabled = true; m.globalAlpha = 1;
  m.drawImage(world, 0, 0, WORLD_W, WORLD_H, 0, 0, W, H);
  m.fillStyle = 'rgba(10, 8, 20, .25)'; m.fillRect(0, 0, W, H);
  for (const ex of EXITS) {                       // exits: white / boss: red / a hidden way you know: its color
    if (ex.hid && !infoKnown(ex.hid)) continue;
    m.fillStyle = FIELD_CH[ex.to] && !hasCh(prog(), FIELD_CH[ex.to]) ? '#ff4d5a' : ex.hid ? '#ffe58a' : ex.seal ? '#c9a0ff' : '#ffffff';
    m.fillRect(Math.round((ex.x0 + ex.x1) / 2 * s) - 2, Math.round((ex.y0 + ex.y1) / 2 * s) - 2, 4, 4);
  }
  for (const bd of BOARDS) { m.fillStyle = '#e9d3a5'; m.fillRect(Math.round(bd.x * s) - 1, Math.round(bd.y * s) - 2, 3, 3); }
  for (const d of DOORS) if (doorOpen(d)) { m.fillStyle = d.shrine ? '#c9a0ff' : '#ffe58a'; m.fillRect(Math.round(d.x * s) - 2, Math.round(d.y * s) - 3, 4, 4); }
  if (KING) { m.fillStyle = '#ffd84a'; m.fillRect(Math.round(KING.x * s) - 1, Math.round(KING.y * s) - 2, 3, 3); }
  m.fillStyle = '#9fd4ff'; for (const n of NPCS) m.fillRect(Math.round(n.x * s) - 1, Math.round(n.y * s) - 1, 2, 2);
  for (const o of others.values()) if (o.sc === curScene) { m.fillStyle = '#ffffff'; m.fillRect(Math.round(o.dx * s) - 2, Math.round(o.dy * s) - 2, 4, 4); }
  const g = typeof guideTarget === 'function' ? guideTarget() : null;   // the next place's exit
  if (g && (now / 400 | 0) % 2) { m.strokeStyle = '#ffd84a'; m.lineWidth = 1; m.strokeRect(Math.round(g.x * s) - 4, Math.round(g.y * s) - 4, 8, 8); }
  m.fillStyle = (now / 250 | 0) % 2 ? '#ffd84a' : '#ff8a3a'; m.fillRect(Math.round(me.x * s) - 2, Math.round(me.y * s) - 3, 5, 5);   // me
}
// わき道の奥の台と、ごほうび（自分がまだ取っていなければ浮かんで光る）
function drawReward(R, now) {
  const x = Math.round(R.x), y = Math.round(R.y), got = save.gear[R.k], b = Math.round(Math.sin(now / 300) * 2);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x - 10, y - 1, 20, 2);
  ctx.fillStyle = '#8a8478'; ctx.fillRect(x - 9, y - 8, 18, 8); ctx.fillStyle = '#a8a294'; ctx.fillRect(x - 9, y - 9, 18, 2); ctx.fillStyle = '#6b665c'; ctx.fillRect(x - 9, y - 1, 18, 1);
  if (!got) {
    ctx.globalAlpha = .35 + .15 * Math.sin(now / 200); ctx.fillStyle = R.k === 'heart' ? '#ff8aa8' : '#9dffc8'; ctx.beginPath(); ctx.arc(x, y - 20 + b, 11, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    if (R.k === 'heart') {                        // いのちのハート
      ctx.fillStyle = '#7a1d2b'; for (const [dx, dy, ww] of [[-5, -4, 4], [1, -4, 4], [-6, -3, 12], [-6, -2, 12], [-5, -1, 10], [-4, 0, 8], [-3, 1, 6], [-2, 2, 4], [-1, 3, 2]]) ctx.fillRect(x + dx, y - 20 + b + dy, ww, 1);
      ctx.fillStyle = '#ff4d6d'; for (const [dx, dy, ww] of [[-4, -3, 3], [2, -3, 3], [-5, -2, 10], [-4, -1, 8], [-3, 0, 6], [-2, 1, 4], [-1, 2, 2]]) ctx.fillRect(x + dx, y - 20 + b + dy, ww, 1);
      ctx.fillStyle = '#ffd0dc'; ctx.fillRect(x - 4, y - 23 + b, 2, 1);
    } else {                                      // 風の靴
      ctx.fillStyle = '#2f6b4a'; ctx.fillRect(x - 5, y - 26 + b, 5, 8); ctx.fillRect(x - 5, y - 19 + b, 10, 3);
      ctx.fillStyle = '#4fd08a'; ctx.fillRect(x - 4, y - 25 + b, 3, 7); ctx.fillRect(x - 4, y - 18 + b, 8, 1);
      ctx.fillStyle = '#e8fff0'; ctx.fillRect(x + 1, y - 24 + b, 4, 1); ctx.fillRect(x + 2, y - 22 + b, 4, 1);   // the wind wings
    }
    if ((now / 400 | 0) % 2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 8, y - 28 + b, 1, 1); ctx.fillRect(x - 9, y - 14 + b, 1, 1); }
  }
  ctx.restore();
}
// 敵を描く（ボスの予告線・ためなども）
function drawEnemy(e, x, y, now) {
  const T = ENEMY_TYPES[e.type], im = ENEMY_IMGS[e.type], D = eDims(e), sc = D.sc;
  const act = e.act || 0;
  // a leaping slime is drawn higher than its shadow
  const lift = e.boss && (T.key === 'swampy' || T.key === 'bogfrog') && act === 2 ? Math.round(Math.sin(Math.min(1, e.jp || 0) * Math.PI) * 46)
    : T.fly ? Math.round((e.boss ? 10 : 6) + Math.sin(now / 260 + e.id) * 2) : 0;   // flying monsters float above their shadow
  if (e.under) {                                   // 地中の亡者 under the ground: just a mound of earth moving along
    const wob = Math.sin(now / 90 + e.id) * 1.5, big = e.boss ? 2.4 : 1;   // (地底の大ミミズ: a big one)
    ctx.fillStyle = '#5a4028'; ctx.beginPath(); ctx.ellipse(x, y - 2, (9 + wob) * big, 4 * big, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a5a3a'; ctx.fillRect(Math.round(x - 4 + wob), Math.round(y - 5), 3, 2); ctx.fillRect(Math.round(x + 2 - wob), Math.round(y - 4), 2, 2);
    return;
  }
  const w = T.fw * sc, h = T.fh * sc, dx = Math.round(x - w / 2), dy = Math.round(y - h) - lift;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(Math.round(x - D.hw), Math.round(y) - 1, Math.round(D.hw * 2), 2);
  if (e.boss) {
    if ((T.key === 'goblin' || T.key === 'roc' || T.key === 'seraph' || T.key === 'skyknight' || T.key === 'wyvern') && act === 1) {       // dash warning line
      ctx.save(); ctx.globalAlpha = .35 + .35 * ((now / 80 | 0) % 2); ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + Math.cos(e.ang) * 150, y - 8 + Math.sin(e.ang) * 150); ctx.stroke(); ctx.restore();
    }
    if ((T.key === 'swampy' || T.key === 'bogfrog') && (act === 1 || act === 2)) {   // landing marker
      ctx.save(); ctx.strokeStyle = 'rgba(255, 80, 80, .7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(e.jx1 || x, e.jy1 || y, 30, 18, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    if ((T.key === 'big_demon' || T.key === 'fire_demon' || T.key === 'maou') && e.rage) {      // enraged aura
      ctx.save(); ctx.globalAlpha = .25 + .15 * Math.sin(now / 120); ctx.fillStyle = T.key === 'fire_demon' ? '#ffa22a' : '#ff2a2a';
      ctx.beginPath(); ctx.ellipse(x, y - 4, D.hw + 8, 10, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }
  if (e.shield > 0) {                              // 魔王's dark barrier, with one dot per hit it can still take
    ctx.save(); ctx.globalAlpha = .28 + .1 * Math.sin(now / 150); ctx.fillStyle = '#7a2ad8';
    ctx.beginPath(); ctx.ellipse(x, y - h / 2, w * .62, h * .62, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = .9; ctx.strokeStyle = '#d9a8ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y - h / 2, w * .62, h * .62, 0, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < e.shield; i++) { ctx.fillStyle = '#f0dcff'; ctx.fillRect(Math.round(x - e.shield * 3 + i * 6), Math.round(y - h - 12), 4, 4); }
    ctx.restore();
  }
  if (e.weak || (isHost && e.weakUntil > now)) {   // weakened by the dark treasure: purple wisps
    ctx.save(); ctx.globalAlpha = .55; ctx.fillStyle = '#a06bff';
    for (let i = 0; i < 4; i++) { const q = (now / 600 + i / 4) % 1; ctx.fillRect(Math.round(x - w * .3 + i * w * .2), Math.round(y - q * h), 2, 4); }
    ctx.restore();
  }
  if (e.burn || (isHost && e.burnUntil > now)) {   // 黒い炎: dark flames flicker on it
    ctx.save();
    for (let i = 0; i < 5; i++) { const q = (now / 380 + i / 5) % 1, fx_ = Math.round(x - w * .35 + i * w * .17 + Math.sin(now / 90 + i) * 2); ctx.globalAlpha = .8 * (1 - q); ctx.fillStyle = i % 2 ? '#8a3cc8' : '#2a1238'; ctx.fillRect(fx_, Math.round(y - h * .2 - q * h * .7), 3, 5); }
    ctx.restore();
  }
  if (e.stun || (isHost && e.stunUntil && now < e.stunUntil)) {   // stunned: stars over the head
    for (let i = 0; i < 4; i++) { const a = now / 180 + i * 1.6; ctx.fillStyle = '#fff46b'; ctx.fillRect(Math.round(x + Math.cos(a) * w * .35), Math.round(y - h - 4 + Math.sin(a) * 4), 3, 3); }
  }
  if (now - (e.flash || 0) < 160 && (now / 50 | 0) % 2) return;        // hit flash
  if (e.boss && T.key === 'big_demon' && act === 1) ctx.globalAlpha = .35 + .3 * ((now / 70 | 0) % 2);   // fading out to teleport
  const f = Math.floor(now / 130 + e.id) % 4;
  if (im.complete && im.naturalWidth) {
    if (e.face < 0) { ctx.save(); ctx.translate(dx + w, dy); ctx.scale(-1, 1); ctx.drawImage(im, f * T.fw, 0, T.fw, T.fh, 0, 0, w, h); ctx.restore(); }
    else ctx.drawImage(im, f * T.fw, 0, T.fw, T.fh, dx, dy, w, h);
  }
  ctx.globalAlpha = 1;
  if ((e.boss || T.mid) && act === 1) {           // "!" before every boss attack
    ctx.fillStyle = '#ffd23f'; ctx.fillRect(Math.round(x) - 1, dy - 16, 3, 7); ctx.fillRect(Math.round(x) - 1, dy - 7, 3, 2);
  }
  if (e.boss && T.key === 'goblin' && act === 3) { // dizzy
    for (let i = 0; i < 3; i++) { const a = now / 200 + i * 2.1; ctx.fillStyle = '#fff46b'; ctx.fillRect(Math.round(x + Math.cos(a) * 12), Math.round(dy + 4 + Math.sin(a) * 4), 2, 2); }
  }
  if (e.boss || e.maxHp > 1) {        // health bar
    const bw = e.boss ? 40 : T.mid ? 24 : 12, bx = Math.round(x - bw / 2), by = dy - 4;
    ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
    ctx.fillStyle = e.boss ? '#ff4d6d' : T.mid ? '#ff9f43' : '#f2c14e'; ctx.fillRect(bx, by, Math.max(0, Math.round(bw * e.hp / e.maxHp)), 2);
    if (e.boss || T.mid) {               // a tag so a boss and a bigger monster are never mixed up
      const tag = e.boss ? 'BOSS' : '大物';
      ctx.font = 'bold 7px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#000'; ctx.fillText(tag, Math.round(x) + 1, by - 2);
      ctx.fillStyle = e.boss ? '#ff6b7f' : '#ffb366'; ctx.fillText(tag, Math.round(x), by - 3);
      ctx.textAlign = 'start';
    }
  }
}
// プレイヤーを描く（ライフのハート・P番号も）
// 画面の外にいる仲間（同じ場所）の方向を、画面のふちの矢印で示す（P番号の色と番号。ストーリーだけ）
function drawMateArrows(list, now) {
  const play = $('play'), k = VW / Math.max(1, cv.clientWidth);              // CSS px -> canvas px
  const top = (parseFloat(play.style.getPropertyValue('--hudT')) || 40) * k + 14, bot = VH - (parseFloat(play.style.getPropertyValue('--hudB')) || 50) * k - 14;
  const L = 14, R = VW - 14, cx = me.x - camX, cy = me.y - 16 - camY;
  for (const p of list) {
    if (p.me) continue;
    const sx = p.x - camX, sy = p.y - 16 - camY;
    if (sx > 0 && sx < VW && sy > top - 10 && sy < bot + 10) continue;         // on the screen: no arrow
    const dx = sx - cx, dy = sy - cy; if (!dx && !dy) continue;
    // where the line from me to them leaves the box [L, R] x [top, bot]
    let t = Infinity;
    if (dx > 0) t = Math.min(t, (R - cx) / dx); if (dx < 0) t = Math.min(t, (L - cx) / dx);
    if (dy > 0) t = Math.min(t, (bot - cy) / dy); if (dy < 0) t = Math.min(t, (top - cy) / dy);
    if (!isFinite(t) || t <= 0) continue;
    const ax = cx + dx * t, ay = cy + dy * t, ang = Math.atan2(dy, dx), col = SLOT_COLORS[p.slot - 1] || '#fff';
    const pulse = .75 + .25 * Math.sin(now / 250 + p.slot), down = p.p && p.p.down;
    ctx.save(); ctx.translate(Math.round(ax), Math.round(ay));
    ctx.globalAlpha = down ? .55 : .92;
    ctx.save(); ctx.rotate(ang);                                                 // the arrow head points at them
    const head = (s, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(11 * s, 0); ctx.lineTo(-6 * s, -7 * s); ctx.lineTo(-2 * s, 0); ctx.lineTo(-6 * s, 7 * s); ctx.closePath(); ctx.fill(); };   // a notched arrow head
    head(1, '#1a1722'); ctx.translate(-.5, 0); head(.72 * (.9 + .1 * pulse), col);
    ctx.restore();
    const bx = -Math.cos(ang) * 17, by = -Math.sin(ang) * 13, lab = 'P' + p.slot + (down ? '✕' : '');   // the number just inside
    ctx.font = 'bold 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = ctx.measureText(lab).width + 4;
    ctx.fillStyle = 'rgba(20,18,30,.8)'; ctx.fillRect(Math.round(bx - w / 2), Math.round(by - 5), Math.ceil(w), 10);
    ctx.fillStyle = col; ctx.fillText(lab, Math.round(bx), Math.round(by) + .5);
    ctx.restore();
  }
}
function drawChar(c, x, y, dir, fr, slot, isMe, p = {}) {
  const now = performance.now();
  let dx = Math.round(x - FW / 2), dy = Math.round(y - FH);
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.fillRect(dx + 5, dy + FH - 2, 10, 2); ctx.fillRect(dx + 4, dy + FH - 1, 12, 1);
  if (now - (p.atkT || -1e9) < 140) { fr = 1; dx += Math.round((p.ax || 0) * 2); dy += Math.round((p.ay || 0) * 2); }   // small lunge
  const blink = p.inv && !p.down && (now / 90 | 0) % 2, a0 = ctx.globalAlpha;
  if (p.down) ctx.globalAlpha = a0 * .4;
  if (!blink && imgs[c] && imgs[c].complete) ctx.drawImage(imgs[c], (p.down ? 0 : fr) * FW, ROWS[p.down ? 'down' : dir] * FH, FW, FH, dx, dy, FW, FH);
  ctx.globalAlpha = a0;
  if (p.bare) return;                            // (an invisible cloak: the body only)
  // life hearts above the tag
  const lv = p.life === undefined ? lifeMaxOf(p) : p.life;
  const nH = lifeMaxOf(p);                       // one heart per life (kept centred)
  for (let i = 0; i < nH; i++) {
    const hx = dx + 1 - (nH - 3) * 3 + i * 6, hy = dy - 8;
    ctx.fillStyle = i < lv ? '#e5484d' : 'rgba(30,30,30,.55)';
    HEART.forEach((row, r) => [...row].forEach((b, cc) => { if (b === '1') ctx.fillRect(hx + cc, hy + r, 1, 1); }));
  }
  // player tag: small coloured flag with P-number above the head
  const tx = dx + 5, ty = dy - 1;
  ctx.fillStyle = '#111'; ctx.fillRect(tx - 1, ty - 1, 11, 7);
  ctx.fillStyle = SLOT_COLORS[slot - 1]; ctx.fillRect(tx, ty, 9, 5);
  if (slot >= 10) { drawDigit(1, tx, ty, isMe); drawDigit(slot % 10, tx + 5, ty, isMe); }   // P10: two digits
  else drawDigit(slot, tx + 3, ty, isMe);
}
const DIGITS = { 0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['110', '001', '010', '100', '111'], 3: ['110', '001', '010', '001', '110'], 4: ['101', '101', '111', '001', '001'],
  5: ['111', '100', '110', '001', '110'], 6: ['011', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'], 8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '110'] };
// 仲間のニックネーム（足もとに小さく。自分の分は出さない）
function drawNick(nm, x, y, slot) {
  ctx.save(); ctx.font = '700 7px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  const w = Math.ceil(ctx.measureText(nm).width) + 4, tx = Math.round(x), ty = Math.round(y) + 3;
  ctx.fillStyle = 'rgba(16, 16, 24, .55)'; ctx.fillRect(tx - (w >> 1), ty - 1, w, 9);
  ctx.fillStyle = SLOT_COLORS[slot - 1] || '#fff'; ctx.fillRect(tx - (w >> 1), ty - 1, 1, 9);
  ctx.fillStyle = '#fff'; ctx.fillText(nm, tx, ty);
  ctx.restore();
}
// 小さな数字を描く
function drawDigit(n, x, y, isMe) {
  ctx.fillStyle = isMe ? '#fff' : '#111';
  (DIGITS[n] || []).forEach((row, r) => [...row].forEach((b, c) => { if (b === '1') ctx.fillRect(x + c, y + r, 1, 1); }));
}

// ---- 毎フレームの処理 --------------------------------------------
const VEC = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
let last = performance.now();
// 毎フレーム：①自分を動かす ②出口・会話・拾う ③親は弾と敵を動かす ④カメラ ⑤マップ・物・敵・人を手前から順に描く
// 今の場面に合うBGM（ボス戦・お城・ダンジョンや敵の来る場所・町など）
function pickBgm() {
  if (screen !== 'play') return '';
  if (!$('theend').hidden) return 'castle';
  if (mode === 'coop') return !$('bossbar').hidden ? 'boss' : 'dungeon';
  if (mode !== 'story') return 'battle';
  if (!$('bossbar').hidden) return 'boss';
  const sc = curScene;
  if (sc === 'castle2' || sc === 'castle3') return 'castle';
  if (AREA_KIND[sc] || (FIELD_CH[sc] && storyPh !== 'done' && storyPh !== '')) return 'dungeon';
  return 'town';
}
let sndLife = 0, sndDown = true;     // to hear a heal (your life went up while you were up)
function frame(now) {
  now = Math.max(now, performance.now());   // (the frame's time stamp can be a little older than an attack made just now: never draw a moment "before" it)
  const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now;
  bgm(pickBgm());
  if (screen === 'play') { if (!me.down && !sndDown && me.life > sndLife) sfx('heal'); sndLife = me.life; sndDown = me.down; }
  if (screen === 'wait') {           // the waiting room: everyone's character walks on the spot
    const f = Math.floor(now / 125) % 4;
    waitCtx.forEach(([c, i]) => { c.clearRect(0, 0, FW, FH); if (imgs[i] && imgs[i].complete) c.drawImage(imgs[i], f * FW, 0, FW, FH, 0, 0, FW, FH); });
  }
  if (screen === 'play') {
    const run = $('run').checked, fast = now < me.fastUntil, speed = (run ? 96 : 48) * (fast ? FAST_MULT : 1) * SPD_MULT[charStat(me.c).spd] * (mode === 'story' && save.gear.shoes ? SHOES_MULT : 1);   // each character walks at its own speed
    // input priority: keys / pad  >  stick
    let vx = 0, vy = 0, step = speed * dt, dir = null;
    const prevX = me.x, prevY = me.y;
    if (me.down) { /* can't move while down */ }
    else if (me.held.size) {
      for (const d of me.held) { vx += VEC[d][0]; vy += VEC[d][1]; }
      dir = [...me.held].pop();
    } else if (stick && (stick.vx || stick.vy)) {
      vx = stick.vx; vy = stick.vy; dir = faceOf(vx, vy);
    }
    me.m = vx !== 0 || vy !== 0;
    if (me.m) {
      me.dir = dir;
      const n = Math.hypot(vx, vy), mx = vx / n * step, my = vy / n * step;
      me.aimX = vx / n; me.aimY = vy / n;
      let moved = false;
      if (canStand(me.x + mx, me.y)) { me.x += mx; moved = moved || Math.abs(mx) > 1e-3; }   // per-axis so you slide along the shore
      if (canStand(me.x, me.y + my)) { me.y += my; moved = moved || Math.abs(my) > 1e-3; }
      if (!moved) me.m = false;
      me.t += dt * (run ? 12 : 8);
    }
    if (!me.m) me.t = 0;
    if (!me.down) {   // 本人の決め（2026-12-21b）：協力でも嵐の高原の風・水の島の川で流される。強さは対戦と同じ（風38・川46、歩く48・走る96）
      const iron = mode === 'pvp' && (me.bu.ir || 0) > now;                                         // battle: iron boots, nothing pushes you
      const w = windNow(); if (w && w.on && !iron) drift(w.dx * 38, w.dy * 38, dt);              // the mountain wind (and 嵐の高原)
      const fr = FLOW[Math.floor(me.y / TILE)]; if (fr && !iron) drift(fr * 46, 0, dt);             // a stream in the cave (and 水の島)
      if (me.gust && now < me.gust.until) drift(me.gust.vx, me.gust.vy, dt);                      // blown by the big bird
    }
    if (!canStand(me.x, me.y)) { const sp = spawnPoint(me.slot); me.x = sp.x; me.y = sp.y; }   // safety net: never stuck in the sea
    checkExits(prevX, prevY, now);
    stepReward();
    camX = Math.round(me.x - VW / 2); camY = Math.round(me.y - 16 - VH / 2);
    if (atkHeld) fire(undefined, undefined, true);
    if (me.chargeAt && (me.down || dlgOpen)) me.chargeAt = 0;
    if (me.chargeAt && me.chargeRang !== me.chargeAt && now - me.chargeAt >= CHARGE_MS) { me.chargeRang = me.chargeAt; sfx('charge'); }   // the charge is full
    if (me.chargeAt && !atkHeld && !rmbHeld) { const full = now - me.chargeAt >= CHARGE_MS; me.chargeAt = 0; if (full) fireCharged(); }   // let go: a charged attack when full
    if (isHost) {                    // the host runs every place someone is in
      const places = new Set([curScene]);
      for (const sh of shots.values()) places.add(sh.sc || curScene);
      for (const e of enemies.values()) places.add(e.sc);
      for (const sc of places) withMap(sc, () => { stepShots(dt, now); stepEnemies(dt, now); });
    } else stepShots(dt, now);
    if (!isHost) for (const e of enemies.values()) {
      const k = 1 - Math.pow(0.001, dt);
      if (Math.hypot(e.x - e.dx, e.y - e.dy) > 60) { e.dx = e.x; e.dy = e.y; }
      e.dx += (e.x - e.dx) * k; e.dy += (e.y - e.dy) * k;
    }
    $('atk').disabled = me.down;
    interact = null; talkTo = null;
    if (mode === 'story' && !dlgOpen) {
      let best = 30;
      if (KING && Math.hypot(me.x - KING.x, me.y - KING.y) < 36) { interact = 'talk'; talkTo = 'king'; best = 0; }
      for (const n of NPCS) { const d = Math.hypot(me.x - n.x, me.y - n.y); if (d < best) { best = d; interact = 'talk'; talkTo = n; } }
      for (const d of DOORS) if (doorOpen(d) && Math.hypot(me.x - d.x, me.y - d.y) < 34) { interact = 'talk'; talkTo = { door: d }; }
      for (const bd of BOARDS) { const d = Math.hypot(me.x - bd.x, me.y - bd.y); if (d < 30 && d < best) { best = d; interact = 'talk'; talkTo = { board: bd }; } }   // a record sign (or the person nearer to you)
    }
    const atStand = mode === 'story' && !!me.relic && nearStand();     // a shrine's stands in a town: a charged attack is allowed here
    const inTown = mode === 'story' && safePlace() && !atStand;
    const relics = relicMode() ? ownedRelics() : [];
    const look = !!(talkTo && talkTo.door);
    const fastSec = now < me.fastUntil ? Math.ceil((me.fastUntil - now) / 1000) : 0;   // melon soda: the attack button shows the seconds left
    if (mode === 'pvp') {                    // battle: the items working on you, with the seconds left
      const chips = [];
      if (me.sd) chips.push(['amulet', '']);
      for (const k in PVP_BUFFS) { const B = PVP_BUFFS[k]; if (B.b && (me.bu[B.b] || 0) > now && !me.down) chips.push([k, Math.ceil((me.bu[B.b] - now) / 1000) + '秒']); }
      const html = chips.map(([k, s]) => '<span style="--c:rgb(' + ITEMS[k].col + ')">' + PVP_BUFFS[k].label + (s ? ' ' + s : '') + '</span>').join('');
      const bx = $('buffs'); if (bx.dataset.html !== html) { bx.innerHTML = html; bx.dataset.html = html; bx.hidden = !html; }
    } else if (!$('buffs').hidden) { $('buffs').hidden = true; $('buffs').dataset.html = ''; }
    {                                        // down: the gauge until you get up (or what you are waiting for)
      const rv = $('revive'), on = me.down && !!me.revAt;
      if (rv.hidden === on) rv.hidden = !on;
      if (on) {
        const wait = !isFinite(me.revAt), left = wait ? 0 : Math.max(0, me.revAt - now);
        const txt = wait ? (mode === 'coop' ? 'ダウン中……仲間が雑魚の群れ・中ボス・ボスを倒すと復活' : 'ダウン中……仲間が敵を倒すと復活') : '復活まで ' + Math.ceil(left / 1000) + '秒';
        if ($('rv-t').textContent !== txt) $('rv-t').textContent = txt;
        rv.classList.toggle('wait', wait);
        if (!wait) $('rv-fill').style.width = (100 * (1 - left / Math.max(left, me.revTotal || left || 1))).toFixed(1) + '%';
      }
    }
    const wkey = fastSec + ':' + me.w + ':' + interact + ':' + look + ':' + inTown + ':' + dlgOpen + ':' + mode + ':' + relics.length + ':' + me.relic + ':' + save.gear.book + ':' + save.gear.map;
    if (wkey !== lastWeaponKey) {
      lastWeaponKey = wkey;
      if (dlgOpen) { $('atk-name').textContent = 'つぎへ'; $('atk-sub').textContent = ''; }
      else if (talkTo && (talkTo.door || talkTo.board)) { $('atk-name').textContent = 'しらべる'; $('atk-sub').textContent = ''; }
      else if (inTown) { $('atk-name').textContent = look ? 'しらべる' : interact === 'talk' ? 'はなす' : '－'; $('atk-sub').textContent = interact ? '' : '人に近づく'; }
      else {
        $('atk-name').textContent = (WEAPONS[me.w] || WEAPONS.knife).name;
        $('atk-sub').textContent = fastSec ? 'はやい ' + fastSec + '秒' : me.relic ? '長押し：ため' : '攻撃';
      }
      $('atk').classList.toggle('fast', !!fastSec && !dlgOpen && !inTown);
      $('swap').hidden = !(relics.length && (!inTown || SWITCHES.length));   // the treasure button (also in a town with a shrine's stands)
      $('cbook').hidden = !(mode === 'story' && save.gear.book);   // the combo book (found in 水の町)
      $('mapbtn').hidden = !(mode === 'story' && save.gear.map);    // the ancient map (found in 雷の町)
      { const b = $('swap'), RC = { fire: '#e0612a', wind: '#2fae6e', thunder: '#f0c419', water: '#2d7fd6', light: '#f5e7a0', dark: '#6b3fd1' };   // big, in the treasure's colour, with a dot for each one you have
        b.dataset.relic = me.relic || '';
        const nx = nextRelic(), html = '<span class="sw-v">' + (me.relic ? RELICS[me.relic].short : 'なし') + '</span><span class="sw-k">次▶<b style="background:' + (nx ? RC[nx] : '#59606a') + ';color:' + (nx === 'thunder' || nx === 'light' ? '#2a2200' : '#fff') + '">' + (nx ? RELICS[nx].short : 'なし') + '</b></span><span class="sw-dots">' +
          relics.map(k => '<i class="' + (k === me.relic ? 'on' : '') + '" style="background:' + RC[k] + '"></i>').join('') + '</span>';
        if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; } }   // (rewrite only on a change: a tap must land on a stable button)
    }
    { // the boss's life bar (a real boss in this place only, not a mid-boss)
      let bo = null; for (const e of enemies.values()) if (e.boss && (!isHost || e.sc === curScene)) { bo = e; break; }
      const bkey = bo ? bo.type + ':' + bo.hp + ':' + bo.maxHp + ':' + bo.rage : '';
      if (bkey !== lastBossKey) {
        lastBossKey = bkey; $('bossbar').hidden = !bo;
        if (bo) {
          $('boss-name').textContent = 'BOSS　' + (mode === 'story' || mode === 'coop' ? BOSS_NAMES[bo.type] || ENEMY_TYPES[bo.type].name : ENEMY_TYPES[bo.type].name);
          $('boss-hp').style.width = Math.max(0, Math.round(100 * bo.hp / bo.maxHp)) + '%';
          $('bossbar').classList.toggle('rage', !!bo.rage);
        }
      }
    }

    // smooth other players toward their latest reported position
    for (const o of others.values()) {
      const k = 1 - Math.pow(0.001, dt);
      if (Math.hypot(o.x - o.dx, o.y - o.dy) > 60) { o.dx = o.x; o.dy = o.y; }
      o.dx += (o.x - o.dx) * k; o.dy += (o.y - o.dy) * k;
      o.t = o.m ? o.t + dt * 8 : 0;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = THEME.deep; ctx.fillRect(0, 0, VW, VH);         // open sea beyond the map
    ctx.setTransform(1, 0, 0, 1, -camX, -camY);                       // world space
    ctx.drawImage(world, 0, 0);
    drawWaves(now);
    const VD = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const list = [
      { c: me.c, x: me.x, y: me.y, dir: me.dir, f: me.m ? Math.floor(me.t) % 4 : 0, slot: me.slot, me: true, fast: now < me.fastUntil, sh: mode === 'story' && save.gear.shoes, sd: !!me.sd,
        pw: (me.bu.pw || 0) > now, ck: (me.bu.ck || 0) > now, lt: (me.bu.lt || 0) > now,
        p: { life: me.life, lm: me.lm, down: me.down, inv: me.inv, atkT: me.atkT, ax: me.aimX, ay: me.aimY } },
      ...[...others.values()].filter(o => (o.sc || 'island') === curScene).map(o => ({ c: o.c, nm: cleanName(o.nm), x: o.dx, y: o.dy, dir: o.dir, f: o.m ? Math.floor(o.t) % 4 : 0, slot: o.slot, me: false, fast: (o.fs | 0) > 0, sh: mode === 'story' && !!o.sh, sd: !!o.sd,
        pw: (o.pw | 0) > 0, ck: (o.ck | 0) > 0, lt: (o.lt | 0) > 0,
        p: { life: o.life, lm: o.lm, down: o.down, inv: o.inv, atkT: o.atkT, ax: (VD[o.dir] || [0, 1])[0], ay: (VD[o.dir] || [0, 1])[1] } })),
    ].sort((a, b) => a.y - b.y);
    // shots: shadow on the ground, shot at chest height
    for (const sh of shots.values()) {
      if (sh.sc && sh.sc !== curScene) continue;
      const sx = Math.round(sh.x), sy = Math.round(sh.y), ang = Math.atan2(sh.vy, sh.vx);
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(sx - 2, sy - 1, 5, 2);
      if (sh.ch && RELICS[sh.ch]) {                 // charged with a treasure: a big glowing ball
        const col = RELICS[sh.ch].col; ctx.save();
        ctx.globalAlpha = .4; ctx.fillStyle = 'rgb(' + col + ')'; ctx.beginPath(); ctx.arc(sx, sy - 12, 8 + Math.sin(now / 50), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(sx, sy - 12, 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        if (sh.proj !== 'arrow' && sh.proj !== 'axe') continue;
      }
      if (sh.proj === 'light') {                    // 光の羽: a glowing blade of light
        ctx.save(); ctx.translate(sx, sy - 12); ctx.rotate(ang);
        ctx.globalAlpha = .45; ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.ellipse(-3, 0, 11, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.fillStyle = '#ffe36a'; ctx.fillRect(-6, -3, 10, 6); ctx.fillStyle = '#ffffff'; ctx.fillRect(-4, -1, 9, 2);
        ctx.restore(); continue;
      }
      if (sh.proj === 'rocket') {
        ctx.save(); ctx.translate(sx, sy - 12); ctx.rotate(ang);
        ctx.fillStyle = (now / 60 | 0) % 2 ? '#ffd34a' : '#ff6a2a'; ctx.fillRect(-9, -2, 4, 4); ctx.fillRect(-12, -1, 3, 2);   // flame
        ctx.fillStyle = '#3a3446'; ctx.fillRect(-6, -3, 11, 6); ctx.fillStyle = '#9aa2ad'; ctx.fillRect(-5, -2, 9, 4);
        ctx.fillStyle = '#d23a2a'; ctx.fillRect(4, -2, 3, 4); ctx.fillStyle = '#3a3446'; ctx.fillRect(-6, -4, 3, 1); ctx.fillRect(-6, 3, 3, 1);
        ctx.restore();
        if (!sh.ch) continue;
      }
      if (sh.proj === 'arrow' || sh.proj === 'axe') {
        const im = W_IMGS[sh.proj === 'arrow' ? 'arrow' : 'throwing_axe'];
        if (im.complete && im.naturalWidth) {
          ctx.save(); ctx.translate(sx, sy - 12);
          ctx.rotate(sh.proj === 'arrow' ? ang + Math.PI / 2 : sh.spin);
          ctx.drawImage(im, -Math.round(im.width / 2), -Math.round(im.height / 2));
          ctx.restore();
        }
        continue;
      }
      const v = Math.hypot(sh.vx, sh.vy) || 1, ux = sh.vx / v, uy = sh.vy / v;
      const col = sh.proj === 'enemy' ? ENEMY_BULLET : sh.proj === 'orbR' ? '#ff5a4f' : sh.proj === 'orbG' ? '#5fe07a' : sh.proj === 'orbP' ? '#ff8fc8' : (SLOT_COLORS[sh.slot - 1] || '#fff');
      ctx.fillStyle = col;
      ctx.globalAlpha = .45; ctx.fillRect(Math.round(sx - ux * 5) - 1, Math.round(sy - 12 - uy * 5) - 1, 3, 3);
      ctx.globalAlpha = 1;
      ctx.fillRect(sx - 2, sy - 14, 5, 5);
      ctx.fillStyle = '#fff'; ctx.fillRect(sx - 1, sy - 13, 3, 3);
    }
    const FX_MS = { mark: 1200, tmark: 1100, zapring: 380, combo: 750, chain: 550, shieldbreak: 600, blast: 420, aheal: 850, equip: 800, pillar: 700, vortex: 2000, hands: 650, tentacle: 700 };
    bossFx = bossFx.filter(b => now - b.t < (FX_MS[b.k] || 450));
    for (const b of bossFx) {
      if (b.k === 'mark') {                       // a torch / a bolt / a tide is about to land here
        const q = Math.max(0, Math.min(1, (now - b.t) / 1000)), r = b.r || 26;
        ctx.save(); ctx.globalAlpha = .25 + .35 * q + .15 * ((now / 90 | 0) % 2);
        ctx.fillStyle = b.c || '#ff5a2a'; ctx.beginPath(); ctx.ellipse(b.x, b.y, r, r * .7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#fff3b0'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(b.x, b.y, r * q, r * .7 * q, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore(); continue;
      }
      if (b.k === 'tmark' || b.k === 'zap' || b.k === 'aheal') continue;   // drawn on top of everything (below)
      if (b.k === 'buff') {                       // light treasure: a golden ring spreads
        const p = (now - b.t) / 450, rr = b.r * (.3 + .7 * p);
        ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(b.x, b.y, rr, rr * .6, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); continue;
      }
      if (b.k === 'equip') {                      // a treasure put on: a ring and sparkles in its colour around me
        const p = (now - b.t) / 800, x = me.x, y = me.y, rr = 10 + 26 * p;
        ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = 'rgb(' + b.c + ')'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(x, y - 2, rr, rr * .5, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = (1 - p) * .35; ctx.fillStyle = 'rgb(' + b.c + ')'; ctx.fillRect(x - 9, y - 30, 18, 30);
        ctx.globalAlpha = 1 - p; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + p * 3; drawSparkle(x + Math.cos(a) * 14, y - 14 + Math.sin(a) * 9 - p * 14, (now / 70 + i) % 4, i % 2 ? 'rgb(' + b.c + ')' : '#ffffff'); }
        ctx.restore(); continue;
      }
      if (b.k === 'blast') {                      // a rocket bursts
        const p = (now - b.t) / 420, rr = b.r * (.35 + .65 * p);
        ctx.save(); ctx.globalAlpha = (1 - p) * .55; ctx.fillStyle = '#ff8a2a'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 8, rr, rr * .8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1 - p; ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 8, rr * .45, rr * .36, 0, 0, Math.PI * 2); ctx.fill();
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, q = rr * 1.05; ctx.fillStyle = i % 2 ? '#ffd34a' : '#5a5560'; ctx.fillRect(Math.round(b.x + Math.cos(a) * q) - 2, Math.round(b.y - 8 + Math.sin(a) * q * .8) - 2, 4, 4); }
        ctx.restore(); continue;
      }
      if (b.k === 'combo') {                      // a combo: a big ring in its colour
        const p = (now - b.t) / 750, col = (COMBOS[b.c] || {}).col || '255,255,255', rr = b.r * (.3 + .7 * p);
        ctx.save(); ctx.globalAlpha = (1 - p) * .35; ctx.fillStyle = 'rgb(' + col + ')'; ctx.beginPath(); ctx.ellipse(b.x, b.y - 6, rr, rr * .7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = 'rgb(' + col + ')'; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(b.x, b.y - 6, rr, rr * .7, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore(); continue;
      }
      if (b.k === 'tentacle') {                   // 深淵の主: dark tentacles burst up and sway
        const p = (now - b.t) / 700, up = Math.sin(Math.min(1, p * 1.5) * Math.PI / 2) * 30;
        ctx.save(); ctx.globalAlpha = 1 - p * p;
        ctx.fillStyle = '#2a1238'; ctx.beginPath(); ctx.ellipse(b.x, b.y, 18, 8, 0, 0, Math.PI * 2); ctx.fill();
        for (const [ox, h] of [[-9, .7], [0, 1], [9, .8]]) {
          for (let k = 0; k < 6; k++) { const yy = b.y - up * h * k / 6, xx = b.x + ox + Math.sin(now / 90 + k + ox) * (k / 2); ctx.fillStyle = k % 2 ? '#7a46a8' : '#5a2a80'; ctx.fillRect(Math.round(xx - 3 + k / 3), Math.round(yy - up * h / 6), Math.round(6 - k * .7), Math.ceil(up * h / 6) + 1); }
        }
        ctx.restore(); continue;
      }
      if (b.k === 'hands') {                      // 深淵: pale hands burst up out of the ground
        const p = (now - b.t) / 650, up = Math.sin(Math.min(1, p * 1.6) * Math.PI / 2) * 14;
        ctx.save(); ctx.globalAlpha = 1 - p * p;
        ctx.fillStyle = '#4a3420'; ctx.beginPath(); ctx.ellipse(b.x, b.y, 16, 7, 0, 0, Math.PI * 2); ctx.fill();
        for (const [ox, h] of [[-8, .8], [0, 1], [8, .75]]) {
          const top = b.y - up * h, x = Math.round(b.x + ox);
          ctx.fillStyle = '#9aa8c4'; ctx.fillRect(x - 2, Math.round(top), 4, Math.round(b.y - top));
          ctx.fillStyle = '#c9d2e6'; ctx.fillRect(x - 3, Math.round(top) - 3, 1, 3); ctx.fillRect(x - 1, Math.round(top) - 4, 1, 4); ctx.fillRect(x + 1, Math.round(top) - 3, 1, 3);
        }
        ctx.restore(); continue;
      }
      if (b.k === 'pillar') {                     // 裁きの光: a pillar of light falls from the sky
        const p = (now - b.t) / 700, wd = 26 * (p < .25 ? p / .25 : 1 - (p - .25) / .75 * .6);
        ctx.save(); ctx.globalAlpha = (1 - p) * .55; ctx.fillStyle = '#fff6c0'; ctx.fillRect(Math.round(b.x - wd), b.y - 400, Math.round(wd * 2), 400);
        ctx.globalAlpha = 1 - p; ctx.fillStyle = '#ffffff'; ctx.fillRect(Math.round(b.x - wd * .35), b.y - 400, Math.round(wd * .7), 400);
        ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(b.x, b.y, 20 + 30 * p, (20 + 30 * p) * .5, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore(); continue;
      }
      if (b.k === 'vortex') {                     // 闇の竜巻: dark wind turning in to the middle
        const p = (now - b.t) / 2000; ctx.save(); ctx.globalAlpha = .75 * (1 - p * p);
        for (let i = 0; i < 18; i++) { const q = ((now / 700 + i / 18) % 1), a = i / 18 * Math.PI * 2 + now / 220, rr = (b.r || 180) * (1 - q); ctx.fillStyle = i % 3 ? '#7a55c3' : '#2a1640'; ctx.fillRect(Math.round(b.x + Math.cos(a) * rr) - 2, Math.round(b.y - 10 + Math.sin(a) * rr * .65) - 2, 4, 4); }
        ctx.restore(); continue;
      }
      if (b.k === 'chain' && b.pts) {             // 嵐 / 呪いの雷: a bolt from enemy to enemy
        const p = (now - b.t) / 550; ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = b.c === 'dark' ? '#c9a0ff' : '#eaffff'; ctx.lineWidth = 2; ctx.beginPath();
        b.pts.forEach(([px, py], i) => { const jx = px + (i ? Math.sin(now / 30 + i) * 3 : 0), jy = py - 12; if (i) ctx.lineTo(jx, jy); else ctx.moveTo(jx, jy); }); ctx.stroke(); ctx.restore(); continue;
      }
      if (b.k === 'shieldbreak') {                // the barrier shatters
        const p = (now - b.t) / 600; ctx.save(); ctx.globalAlpha = 1 - p; ctx.fillStyle = '#c45cff';
        for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr = 30 + 60 * p; ctx.fillRect(Math.round(b.x + Math.cos(a) * rr) - 2, Math.round(b.y - 40 + Math.sin(a) * rr * .8) - 2, 4, 4); }
        ctx.restore(); continue;
      }
      if (b.k === 'zapring') {                    // thunder treasure: lightning all around
        const p = (now - b.t) / 380; ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#ffe14a'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(b.x, b.y - 8, b.r * (.4 + .6 * p), b.r * .7 * (.4 + .6 * p), 0, 0, Math.PI * 2); ctx.stroke();
        for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + b.t, rr = b.r * (.4 + .6 * p); ctx.fillStyle = '#fff6b0'; ctx.fillRect(Math.round(b.x + Math.cos(a) * rr) - 1, Math.round(b.y - 8 + Math.sin(a) * rr * .7) - 6, 2, 8); }
        ctx.restore(); continue;
      }
      const p = Math.max(0, (now - b.t) / 450);
      ctx.save(); ctx.globalAlpha = 1 - p;
      if (b.k === 'boom') {
        for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, r = 4 + 24 * p; ctx.fillStyle = i % 2 ? '#ffd34a' : '#ff6a2a'; ctx.fillRect(Math.round(b.x + Math.cos(a) * r) - 2, Math.round(b.y - 6 + Math.sin(a) * r * .7) - 2, 4, 4); }
      }
      else if (b.k === 'gust') { ctx.strokeStyle = '#e8fbff'; ctx.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, r0 = 14 + 70 * p; ctx.beginPath(); ctx.moveTo(b.x + Math.cos(a) * r0, b.y - 16 + Math.sin(a) * r0 * .7); ctx.lineTo(b.x + Math.cos(a) * (r0 + 14), b.y - 16 + Math.sin(a) * (r0 + 14) * .7); ctx.stroke(); } }
      else if (b.k === 'quake') { ctx.strokeStyle = '#d7ff8a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(b.x, b.y, 10 + 40 * p, (10 + 40 * p) * .6, 0, 0, Math.PI * 2); ctx.stroke(); }
      else if (b.k === 'tele' || b.k === 'summon' || b.k === 'rage') {
        ctx.fillStyle = b.k === 'summon' ? '#cfd8ff' : '#c45cff';
        for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, r = 6 + 26 * p; ctx.fillRect(Math.round(b.x + Math.cos(a) * r) - 1, Math.round(b.y - 20 + Math.sin(a) * r * .7) - 1, 3, 3); }
      }
      ctx.restore();
    }
    // melee arcs and hammer shockwaves
    fx = fx.filter(f => now - f.t < (f.kind === 'slam' ? WEAPONS[f.w].delay + 260 : 170));
    for (const f of fx) {
      if (f.sc && f.sc !== curScene) continue;
      const W = WEAPONS[f.w], k = Math.max(0, now - f.t);
      const o = f.slot === me.slot ? me : otherBySlot(f.slot);
      const follow = f.kind === 'slam' && o;
      const cx = follow ? (o === me ? me.x : o.dx) : f.x, cy = (follow ? (o === me ? me.y : o.dy) : f.y) - 12;
      ctx.save();
      if (f.kind === 'melee' && W.whip) {
        const p = k / 170, len = W.reach * (f.ch ? 1.3 : 1) * Math.sin(Math.min(1, p) * Math.PI), ux = Math.cos(f.base), uy = Math.sin(f.base);
        ctx.globalAlpha = 1 - p * .5; ctx.strokeStyle = f.ch ? 'rgb(' + relicOf(f.ch, 'col', '255, 154, 58') + ')' : '#8a5a2b'; ctx.lineWidth = f.ch ? 3 : 2;
        ctx.beginPath(); ctx.moveTo(cx, cy);
        for (let i = 1; i <= 10; i++) { const t = i / 10, wav = Math.sin(t * Math.PI * 2 + k / 25) * 4 * t; ctx.lineTo(cx + ux * len * t - uy * wav, cy + uy * len * t + ux * wav); }
        ctx.stroke();
        ctx.fillStyle = '#fff3c4'; ctx.fillRect(Math.round(cx + ux * len) - 1, Math.round(cy + uy * len) - 1, 3, 3);
      } else if (f.kind === 'melee') {
        const p = k / 170, r = W.reach * (f.ch ? 1.3 : 1) * (0.65 + 0.35 * p);
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = f.ch ? 'rgb(' + relicOf(f.ch, 'col', '255, 154, 58') + ')' : f.w === 'katana' ? '#d8f6ff' : '#ffffff'; ctx.lineWidth = f.ch ? 5 : f.w === 'katana' ? 3 : 2;
        const a0 = f.base - W.arc, a1 = f.base - W.arc + (W.arc * 2) * Math.min(1, p * 1.8);
        ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.stroke();
      } else if (k >= W.delay) {
        const p = (k - W.delay) / 260;
        const rr = W.radius * (f.ch ? 1.3 : 1) * (0.3 + 0.7 * p);
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = f.ch ? 'rgb(' + relicOf(f.ch, 'col', '255, 154, 58') + ')' : '#ffe9a8'; ctx.lineWidth = f.ch ? 5 : 3;
        ctx.beginPath(); ctx.ellipse(cx, cy + 10, rr, rr * .6, 0, 0, Math.PI * 2); ctx.stroke();
      } else {                     // wind-up: hammer raised
        const im = W_IMGS.big_hammer;
        if (im.complete) { ctx.translate(cx, cy - 6); ctx.rotate(-0.6 + k / W.delay * 1.2); ctx.drawImage(im, -5, -30, 10, 37); }
      }
      ctx.restore();
    }
    // 透明マント：相手はほとんど見えない（ライフ・番号・名前・光も出さない）、自分は半分すける
    const hidden = p => p.ck && !p.me && !(p.p && p.p.down);
    const drawables = list.map(p => ({ y: p.y, draw: () => {
      if (hidden(p)) { ctx.save(); ctx.globalAlpha = .12; drawChar(p.c, p.x, p.y, p.dir, p.f, p.slot, false, { ...p.p, bare: true }); ctx.restore(); return; }
      if (p.ck && p.me) { ctx.save(); ctx.globalAlpha = .45; }
      if (p.fast && p.f % 2 === 1) drawSpeedTrail(p.x, p.y, now); drawChar(p.c, p.x, p.y, p.dir, p.f, p.slot, p.me, p.p); if (p.nm) drawNick(p.nm, p.x, p.y, p.slot);
      if (p.ck && p.me) ctx.restore();
    } }));
    for (const e of enemies.values()) {
      if (isHost && e.sc !== curScene) continue;
      const ex = isHost ? e.x : e.dx, ey = isHost ? e.y : e.dy;
      drawables.push({ y: ey, draw: () => drawEnemy(e, ex, ey, now) });
    }
    pushObstacleDrawables(drawables);
    if (KING) drawables.push({ y: KING.y, draw: () => {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(KING.x - 6, KING.y - 1, 12, 2);
      if (KING_IMG.complete && KING_IMG.naturalWidth) ctx.drawImage(KING_IMG, (Math.floor(now / 250) % 4) * 16, 0, 16, 28, KING.x - 8, KING.y - 27, 16, 28);
      if (talkTo === 'king' || !save.talked) { const b = (now / 300 | 0) % 2; ctx.fillStyle = '#fff'; ctx.fillRect(KING.x + 6, KING.y - 38 - b, 9, 7); ctx.fillStyle = '#222'; ctx.fillRect(KING.x + 8, KING.y - 35 - b, 1, 1); ctx.fillRect(KING.x + 10, KING.y - 35 - b, 1, 1); ctx.fillRect(KING.x + 12, KING.y - 35 - b, 1, 1); }
    } });
    if (mode === 'story' && storyPh === 'done' && PORTAL && FIELD_CH[curScene] && !SCENES[curScene].noPortal) drawables.push({ y: PORTAL.y - 8, draw: () => {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const p = ((now / 900) + i / 3) % 1;
        ctx.globalAlpha = 1 - p; ctx.strokeStyle = i % 2 ? '#c9a8ff' : '#ffffff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(PORTAL.x, PORTAL.y, 6 + 12 * p, (6 + 12 * p) * .55, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = .5; ctx.fillStyle = '#b48cff'; ctx.beginPath(); ctx.ellipse(PORTAL.x, PORTAL.y, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } });
    if (mode === 'coop' && coopStairs) drawables.push({ y: coopStairs.y - 10, draw: () => drawStairs({ x: coopStairs.x, y: coopStairs.y + 6, look: 'down' }, now) });   // co-op: the stairs to the next island (the same as the story's)
    for (const pk of pickups.values()) if (!pk.sc || pk.sc === curScene) drawables.push({ y: pk.y, draw: () => drawPickup(pk, now) });
    for (const H of HOUSES) { const im = HOUSE_SPRITES[H.v]; drawables.push({ y: H.y, draw: () => ctx.drawImage(im, Math.round(H.x - 24), H.y - 45) }); }
    for (const s of SWITCHES) drawables.push({ y: s.y, draw: () => drawSwitch(s, now) });
    if (REWARD) drawables.push({ y: REWARD.y, draw: () => drawReward(REWARD, now) });
    for (const bd of BOARDS) drawables.push({ y: bd.y, draw: () => drawRecordBoard(bd, now) });
    for (const d of DOORS) if (doorOpen(d)) drawables.push({ y: d.y, draw: () => d.shrine ? drawShrine(d, now) : d.look === 'royal' ? drawRoyalDoor(d, now) : d.look ? drawStairs(d, now) : drawTower(d, now) });
    for (const n of NPCS) drawables.push({ y: n.y, draw: () => {
      const im = NPC_IMGS[n.k]; ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(n.x - 6, n.y - 1, 12, 2);
      if (im && im.complete && im.naturalWidth) { const fh = im.height; ctx.drawImage(im, (Math.floor(now / 250 + n.tx) % 4) * 16, 0, 16, fh, n.x - 8, n.y - fh + 1, 16, fh); }
      if (talkTo === n) { const b = (now / 300 | 0) % 2, top = n.y - (im && im.height || 28) - 8 - b; ctx.fillStyle = '#fff'; ctx.fillRect(n.x + 4, top, 9, 7); ctx.fillStyle = '#222'; ctx.fillRect(n.x + 6, top + 3, 1, 1); ctx.fillRect(n.x + 8, top + 3, 1, 1); ctx.fillRect(n.x + 10, top + 3, 1, 1); }
    } });
    if (mode === 'story') for (const ex of EXITS) {          // a signpost beside every way out
      if (!ex.ent || (ex.hid && !infoKnown(ex.hid))) continue;   // a hidden way: no sign until someone has heard about it
      const ns = ex.side === 'n' || ex.side === 's', side = !ns ? 0 : walkable(ex.ent.x + 30, ex.ent.y) ? 30 : walkable(ex.ent.x + 20, ex.ent.y) ? 20 : walkable(ex.ent.x - 20, ex.ent.y) ? -20 : 0;   // beside the road, never inside a wall
      const sx = Math.round(ex.ent.x + side), sy = Math.round(ex.ent.y + (ns ? 0 : -26));
      const kind = FIELD_CH[ex.to] && !hasCh(prog(), FIELD_CH[ex.to]) ? 'boss' : '';   // a boss's place gets a marked sign
      drawables.push({ y: sy, draw: () => {
        const name = PLACE_NAME[ex.to] || '', locked = ex.need && !hasCh(prog(), ex.need);
        ctx.font = 'bold 8px sans-serif'; const label = kind === 'boss' ? '⚠ BOSS' : '', wOf = t => Math.ceil((ctx.measureText(t) || {}).width || t.length * 8);
        const tw = Math.max(34, wOf(name) + 6, label ? wOf(label) + 6 : 0);
        const top = kind ? 10 : 0;                       // marked signs have a second row on top
        ctx.fillStyle = '#5a3d22'; ctx.fillRect(sx - 1, sy - 12, 2, 12);
        ctx.fillStyle = kind === 'boss' ? '#5a1622' : '#4a321d'; ctx.fillRect(sx - tw / 2 - 1, sy - 24 - top, tw + 2, 13 + top);
        if (kind) {
          ctx.fillStyle = locked ? '#7d6a6a' : kind === 'boss' ? '#c8323f' : '#e07b24'; ctx.fillRect(sx - tw / 2, sy - 23 - top, tw, 10);
          ctx.fillStyle = '#fff3c4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, sx, sy - 18 - top);
        }
        ctx.fillStyle = locked ? '#9a8a76' : '#e2c48e'; ctx.fillRect(sx - tw / 2, sy - 23, tw, 11);
        ctx.fillStyle = locked ? '#5d5246' : '#3b2614'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, sx, sy - 17);
        ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      } });
    }
    if (mode === 'story' && !dlgOpen && !me.down) { const gt = guideTarget(); if (gt) {   // the yellow arrow (草原 only): which exit leads to the next place
      const dx = gt.x - me.x, dy = gt.y - me.y, d = Math.hypot(dx, dy);
      if (d > 36) drawables.push({ y: 1e9, draw: () => {
        const a = Math.atan2(dy, dx), b = 26 + Math.sin(now / 160) * 3, ax = me.x + Math.cos(a) * b, ay = me.y - 12 + Math.sin(a) * b;
        ctx.save(); ctx.translate(Math.round(ax), Math.round(ay)); ctx.rotate(a);
        ctx.fillStyle = '#3b2a05'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -7); ctx.lineTo(-2, 0); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -5); ctx.lineTo(-1, 0); ctx.lineTo(-4, 5); ctx.closePath(); ctx.fill();
        ctx.restore();
      } });
    } }
    if (mode === 'story') for (const ex of EXITS) {          // exits: small blinking arrows at every exit, and a fence while locked for you
      const locked = ex.need && !hasCh(prog(), ex.need), mx = (ex.x0 + ex.x1) / 2, my = (ex.y0 + ex.y1) / 2;
      if (ex.hid && SCENES[curScene].sealHidden && !infoKnown(ex.hid)) {   // a shrine sealed shut (opens after the tower)
        drawables.push({ y: ex.ent.y - 30, draw: () => {
          const gx = ex.ent.x + (ex.side === 'e' ? 18 : ex.side === 'w' ? -18 : 0), gy = ex.ent.y, k = .5 + .5 * Math.sin(now / 400), col = ex.hid === 'dark' ? '#3a2266' : '#fff3b0';
          ctx.save(); ctx.globalAlpha = .45 + .2 * k; ctx.fillStyle = col; ctx.fillRect(gx - 5, gy - 40, 10, 44);
          ctx.globalAlpha = .9; ctx.strokeStyle = ex.hid === 'dark' ? '#a06bff' : '#ffd84a'; ctx.lineWidth = 1; ctx.strokeRect(gx - 5.5, gy - 40.5, 11, 45);
          ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(gx, gy - 18, 3, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        } });
        continue;
      }
      if (ex.seal) {                                         // a treasure detour: the old door (open when both stands are lit)
        drawables.push({ y: ex.y1, draw: () => drawSealDoor(ex, now) });
        continue;
      }
      if (ex.hid) {                                          // a hidden way: nothing to see until you hear about it, then it glows
        if (infoKnown(ex.hid)) drawables.push({ y: -1e9, draw: () => {
          const gx = ex.ent.x, gy = ex.ent.y + (ex.side === 's' ? 12 : ex.side === 'n' ? -12 : 0), k = .5 + .5 * Math.sin(now / 220);
          ctx.save(); ctx.globalAlpha = .35 + .25 * k; ctx.fillStyle = { wind: '#78ebaa', thunder: '#ffe14a', water: '#5aaaff', light: '#fff3b0', dark: '#a06bff' }[ex.hid] || '#ff8a2a';   // in the treasure's colour
          ctx.beginPath(); ctx.ellipse(gx, gy, 26, 16, 0, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = .9; ctx.fillStyle = '#ffd36b';
          for (let i = 0; i < 6; i++) { const q = (now / 700 + i / 6) % 1; ctx.fillRect(Math.round(gx - 18 + i * 7), Math.round(gy + 6 - q * 26), 2, 2); }
          ctx.restore();
        } });
        continue;
      }
      if (locked) drawables.push({ y: ex.y1, draw: () => {
        const vertical = ex.side === 'e' || ex.side === 'w', fx0 = ex.side === 'e' ? ex.x0 + 4 : ex.side === 'w' ? ex.x1 - 8 : ex.x0, fy0 = ex.side === 's' ? ex.y0 + 4 : ex.side === 'n' ? ex.y1 - 8 : ex.y0;
        ctx.fillStyle = '#5a3d22';
        if (vertical) { ctx.fillRect(fx0, fy0, 3, ex.y1 - ex.y0); ctx.fillRect(fx0 - 3, fy0 + 8, 9, 2); ctx.fillRect(fx0 - 3, ex.y1 - 12, 9, 2); for (let y = fy0; y < ex.y1; y += 8) { ctx.fillStyle = '#8a6338'; ctx.fillRect(fx0 - 1, y, 5, 6); ctx.fillStyle = '#5a3d22'; } }
        else { ctx.fillRect(fx0, fy0, ex.x1 - ex.x0, 3); for (let x = fx0; x < ex.x1; x += 8) { ctx.fillStyle = '#8a6338'; ctx.fillRect(x, fy0 - 4, 5, 9); ctx.fillStyle = '#5a3d22'; } }
      } });
      else { const b = (now / 400 | 0) % 2, dx = ex.side === 'e' ? 1 : ex.side === 'w' ? -1 : 0, dy = ex.side === 's' ? 1 : ex.side === 'n' ? -1 : 0;
        ctx.fillStyle = 'rgba(255, 248, 200, .8)';
        for (let i = 0; i < 3; i++) { const ax = Math.round(mx + dx * (b * 2) - dx * 6), ay = Math.round(my + dy * (b * 2) - dy * 6); ctx.fillRect(ax + dx * i - Math.abs(dy) * i, ay + dy * i - Math.abs(dx) * i, 1 + Math.abs(dy) * i * 2, 1 + Math.abs(dx) * i * 2); } }
    }
    if (me.chargeAt && me.relic) drawables.push({ y: 1e9, draw: () => {   // charging: a ring over my head fills up, then glows
      const p = Math.min(1, (now - me.chargeAt) / CHARGE_MS), x = Math.round(me.x), y = Math.round(me.y) - 44, col = RELICS[me.relic].col;
      ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgb(' + col + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
      if (p >= 1) { ctx.globalAlpha = .3 + .25 * Math.sin(now / 60); ctx.fillStyle = 'rgb(' + col + ')'; ctx.beginPath(); ctx.ellipse(me.x, me.y - 2, 13, 6, 0, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    } });
    drawables.sort((a, b) => a.y - b.y).forEach(d => d.draw());
    if (SCENES[curScene].dark) drawDark(mode === 'pvp' ? list.filter(p => p.slot === me.slot) : list, now);   // battle (雷の遺跡): only around you, so you can hide
    for (const b of bossFx) {                       // the ruins' floor: yellow lines, then lightning
      if (b.k === 'tmark') { const q = (now - b.t) / 1100; ctx.fillStyle = 'rgba(255, 225, 74, ' + (.2 + .4 * q + .2 * ((now / 80 | 0) % 2)).toFixed(2) + ')'; ctx.fillRect(b.x - 7, b.y - 7, 14, 14); }
      else if (b.k === 'zap') { const p = (now - b.t) / 450; ctx.save(); ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#fff6b0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(b.x - 3, b.y - 26); ctx.lineTo(b.x + 3, b.y - 14); ctx.lineTo(b.x - 2, b.y - 10); ctx.lineTo(b.x + 2, b.y + 2); ctx.stroke(); ctx.fillStyle = 'rgba(255, 225, 74, .5)'; ctx.fillRect(b.x - 7, b.y - 7, 14, 14); ctx.restore(); }
    }
    if (FLOW.length) drawFlow(now);
    drawHeals(now);
    for (const p of list) if (p.sh && p.f) {         // 風の靴: little green lights at the feet while walking
      ctx.save(); for (let i = 0; i < 3; i++) { const q = (now / 260 + i / 3 + p.slot * .17) % 1; ctx.globalAlpha = .8 * (1 - q); ctx.fillStyle = i % 2 ? '#9dffc8' : '#4fd08a'; ctx.fillRect(Math.round(p.x - 6 + i * 5), Math.round(p.y - 1 - q * 6), 2, 2); } ctx.restore();
    }
    for (const p of list) if (p.pw && !hidden(p) && !(p.p && p.p.down)) {   // 力の実: a red glow at the feet and rising sparks
      ctx.save(); ctx.globalAlpha = .35 + .15 * Math.sin(now / 110 + p.slot); ctx.fillStyle = '#ff5a4a'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 13, 5, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i++) { const q = (now / 500 + i / 3 + p.slot * .13) % 1; ctx.globalAlpha = .9 * (1 - q); ctx.fillStyle = i % 2 ? '#ffb35a' : '#ff5a4a'; ctx.fillRect(Math.round(p.x - 7 + i * 7), Math.round(p.y - 4 - q * 22), 2, 2); }
      ctx.restore();
    }
    for (const p of list) if (p.sd && !hidden(p) && !(p.p && p.p.down)) {   // light: a shield for one hit (a bubble of light)
      ctx.save(); ctx.globalAlpha = .28 + .12 * Math.sin(now / 160 + p.slot); ctx.fillStyle = '#fff8d0'; ctx.beginPath(); ctx.ellipse(p.x, p.y - 14, 15, 19, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = .75; ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    }
    for (const p of list) { const u = buffGlow.get(p.slot) || 0; if (u > now && !hidden(p)) {   // light treasure: a golden glow on powered-up players
      ctx.save(); ctx.globalAlpha = .3 + .15 * Math.sin(now / 120); ctx.strokeStyle = '#ffe58a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 2, 12, 5, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
      drawSparkle(p.x + Math.sin(now / 200 + p.slot) * 9, p.y - 26 + Math.cos(now / 260) * 4, (now / 90) % 4, '#fff3a8'); } }
    for (const b of bossFx) if (b.k === 'aheal') {   // 大海スライム being healed: light from each small slime to it, sparkles all around it
      const q = (now - b.t) / 850;
      ctx.save(); ctx.globalAlpha = q < .6 ? 1 : (1 - q) / .4;
      if (b.pts) for (const [px, py] of b.pts) {
        ctx.strokeStyle = 'rgba(40, 120, 160, .8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(b.x, b.y - 24); ctx.stroke();
        ctx.strokeStyle = '#bff4ff'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.lineDashOffset = -now / 30; ctx.beginPath(); ctx.moveTo(px, py - 6); ctx.lineTo(b.x, b.y - 24); ctx.stroke(); ctx.setLineDash([]);
        drawSparkle(px, py - 14, (now / 90) % 4, '#c8f4ff');
      }
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + q * 2.5, rr = 30 + 10 * Math.sin(q * Math.PI + i); drawSparkle(b.x + Math.cos(a) * rr, b.y - 24 + Math.sin(a) * rr * .8, (now / 80 + i) % 4, i % 2 ? '#c8f4ff' : '#ffffff'); }
      ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#0d3a1a'; ctx.fillText('+', b.x + 1, b.y - 57 - q * 14); ctx.fillStyle = '#7dff95'; ctx.fillText('+', b.x, b.y - 58 - q * 14);
      ctx.restore();
    }
    sparks = sparks.filter(sp => now - sp.t < 300);
    for (const sp of sparks) {
      const k = (now - sp.t) / 300, r = 3 + k * 7;
      ctx.fillStyle = 'rgba(' + (sp.col || '255, 245, 200') + ',' + (1 - k).toFixed(2) + ')';
      for (let a = 0; a < 8; a++) ctx.fillRect(Math.round(sp.x + Math.cos(a * Math.PI / 4) * r) - 1, Math.round(sp.y + Math.sin(a * Math.PI / 4) * r) - 1, 2, 2);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);                               // screen space
    { const w = windNow(); if (w) drawWind(w, now); }
    if (mode === 'story') drawMateArrows(list, now);   // (story only: not in co-op or battle)
    if (stick) {    // virtual stick
      ctx.save();
      ctx.globalAlpha = .55; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(stick.ox, stick.oy, STICK_R, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = .8; ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(stick.kx, stick.ky, 5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  drawMinimap(now);
  requestAnimationFrame(frame);
}
