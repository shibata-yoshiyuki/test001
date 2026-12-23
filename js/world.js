// ================================================================================================
// js/world.js — マップを作る・当たり判定
// one map per place (built from a fixed seed so everyone gets the same one), the host can switch
// between places with withMap(); coastlines, villages, the castle; trees/rocks sprites;
// collision (canStand / canStandE) and finding free spots
// (loaded 6/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   buildWorld(場所) … その場所のマップを作る（決まった種から作るので全員同じ形）
//   loadScene() / withMap() … 見ている場所を切りかえる／親がほかの場所のマップで一時的に計算する
//   canStand() / canStandE() / walkable() … 立てるか・歩けるかの当たり判定
//   spawnPoint() / randomLandSpot() / standableNear() … 人や物を置く場所さがし
//   協力の島だけ：行けない陸を溶岩/海にする、川を明るい水色にする（2026-12-21）
// ================================================================================================
// host side
function spawnPoint(slot) {          // in the map that is active right now (SC). P1-P5 in a row, P6-P10 just below
  const b = ENTS && ENTS.start ? ENTS.start : { x: WORLD_W / 2, y: WORLD_H / 2 }, step = ENTS && ENTS.start ? 20 : 28;
  const x = b.x + ((slot - 1) % 5 - 1.5) * step, y = b.y + Math.floor((slot - 1) / 5) * 22;
  if (canStand(x, y)) return { x, y };
  for (let r = 8; r <= 96; r += 8) for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) if (canStand(x + dx, y + dy)) return { x: x + dx, y: y + dy };
  return { x, y };
}
// 敵がその位置に立てるか（r＝体の大きさ）
function canStandE(x, y, r) { return walkable(x - r, y) && walkable(x + r, y) && walkable(x - r, y - 3) && walkable(x + r, y - 3); }
// 近くで立てる場所を探す
function standableNear(x, y, r) {
  if (canStandE(x, y, r)) return { x, y };
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, px = x + Math.cos(a) * 20, py = y + Math.sin(a) * 14; if (canStandE(px, py, r)) return { x: px, y: py }; }
  return null;
}
function randomLandSpot() {          // somewhere walkable in the active map (SC)
  for (let i = 0; i < 500; i++) {
    const x = (Math.random() * WORLD_W) | 0, y = (Math.random() * WORLD_H) | 0;
    const ty = Math.floor(y / TILE), tx = Math.floor(x / TILE);
    if (ty >= 0 && tx >= 0 && ty < MAP_H && tx < MAP_W && land[ty][tx] && !beach[ty][tx] && reach[ty][tx] && canStand(x, y)) return { x, y };
  }
  return { x: WORLD_W / 2, y: WORLD_H / 2 };
}
// ---- 対戦の島の形（pvp.js の ISLE_SHAPES） ----
// その形で陸にしてよいマスか（n＝その場所のでこぼこ 0〜1。海岸線と同じ値で、形のふちもでこぼこにする）
function shapeLand(shape, x, y, n) {
  const cx = MAP_W / 2, cy = MAP_H / 2;
  if (shape === 'twin') return Math.abs(x + .5 - cx) > 3 + n * 3;                                    // a sea channel down the middle
  if (shape === 'lake') return Math.hypot((x + .5 - cx) / (MAP_W * .2), (y + .5 - cy) / (MAP_H * .2)) > 1 + (n - .5) * .35;   // a lake in the middle
  if (shape === 'arch') {                                                                                // 3 x 3 small islands
    const cw = MAP_W / 3, ch = MAP_H / 3, i = Math.min(2, Math.floor(x / cw)), j = Math.min(2, Math.floor(y / ch));
    return Math.hypot((x + .5 - (i + .5) * cw) / (cw * .37), (y + .5 - (j + .5) * ch) / (ch * .37)) < 1 + (n - .5) * .5;
  }
  return true;
}
// 形ごとの橋（[x, y, 'h'|'v'] の海のマス。2マス幅）
function islandBridges(shape) {
  const out = [], seen = new Set();
  const put = (x, y, dir) => { if (x < 1 || y < 1 || x >= MAP_W - 1 || y >= MAP_H - 1 || land[y][x] || seen.has(x + ',' + y)) return; seen.add(x + ',' + y); out.push([x, y, dir]); };
  const across = (y, x0, x1) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) { put(x, y, 'h'); put(x, y + 1, 'h'); } };
  const down = (x, y0, y1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) { put(x, y, 'v'); put(x + 1, y, 'v'); } };
  const cx = MAP_W / 2 | 0;
  if (shape === 'twin') for (const f of [.3, .68]) {                // two bridges over the channel, from shore to shore
    const y = Math.round(MAP_H * f); let l = cx, r = cx;
    while (l > 0 && !(land[y][l] && land[y + 1][l])) l--;
    while (r < MAP_W - 1 && !(land[y][r] && land[y + 1][r])) r++;
    across(y, l, r);
  }
  if (shape === 'arch') {                                           // each small island to its right and lower neighbours
    const cw = MAP_W / 3, ch = MAP_H / 3, c = (i, j) => [Math.round((i + .5) * cw), Math.round((j + .5) * ch)];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const [x, y] = c(i, j);
      if (i < 2) across(y, x, c(i + 1, j)[0]);
      if (j < 2) down(x, y, c(i, j + 1)[1]);
    }
  }
  return out;
}
// まん中にいちばん近い、立てる地面（湖の島・ふたつ島では、まん中は水）
function nearestGround([cx, cy], skip) {
  const off = new Set(skip.map(([x, y]) => x + ',' + y));
  const ok = (x, y) => x > 1 && y > 1 && x < MAP_W - 2 && y < MAP_H - 2 && !off.has(x + ',' + y) &&
    [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([dx, dy]) => land[y + dy][x + dx] && !off.has((x + dx) + ',' + (y + dy)));
  for (let rr = 0; rr < Math.max(MAP_W, MAP_H); rr++) for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== rr) continue;
    if (ok(cx + dx, cy + dy)) return [cx + dx, cy + dy];
  }
  return [cx, cy];
}
// maps are built from a fixed seed per scene, so every player sees the same one
let land = [], beach = [], obst = [], reach = [];     // obst: 0 none, 1 low (rock...), 2 tall (tree...), 3 invisible block
const world = document.createElement('canvas');
let curScene = '', THEME = THEMES.grass, KING = null, DOOR = null, PORTAL = null;
let SC = 'island', EXITS = [], ENTS = {}, NPCS = [], HOUSES = [], DOORS = [], FLOW = [], SWITCHES = [], REWARD = null, BOARDS = [];   // BOARDS: the record signs (塔・迷宮の最高到達階) / SWITCHES / REWARD: the treasure detours / DOORS: things to しらべる that lead somewhere / FLOW: water streams per row (-1 / 0 / 1)   // SC = the place being drawn or simulated right now
// every place's map is kept as data so the host can run several places at once
const MAPS = {};

// ---- 場所ごとのマップ --------------------------------------------
// 今のマップの中身をまとめて取り出す／戻す（親がほかの場所を動かすときに使う）
function mapState() { return { land, beach, obst, reach, MAP_W, MAP_H, WORLD_W, WORLD_H, KING, DOOR, PORTAL, EXITS, ENTS, NPCS, HOUSES, DOORS, SWITCHES, REWARD, BOARDS, FLOW, THEME, SC }; }
function setMapState(M) { ({ land, beach, obst, reach, MAP_W, MAP_H, WORLD_W, WORLD_H, KING, DOOR, PORTAL, EXITS, ENTS, NPCS, HOUSES, DOORS, SWITCHES, REWARD, BOARDS, FLOW, THEME, SC } = M); }
// その場所のマップ（なければ作って覚えておく）
function getMap(sc) {
  if (!SCENES[sc]) sc = 'island';
  if (!MAPS[sc]) { const keep = mapState(); buildWorld(sc, false); MAPS[sc] = mapState(); setMapState(keep); }
  return MAPS[sc];
}
// その場所のマップに一時的に切りかえて fn を実行（親が全員の場所をまとめて動かす）
function withMap(sc, fn) { const keep = mapState(); setMapState(getMap(sc)); try { return fn(); } finally { setMapState(keep); } }
function loadScene(sc) {              // show this place (and make it the active map)
  if (!SCENES[sc]) sc = 'island';
  buildWorld(sc, true); MAPS[sc] = mapState(); curScene = sc;
  fx = []; bossFx = []; sparks = [];
  if (!isHost) { shots.clear(); pickups.clear(); enemies = new Map(); }
}

// ---- マップを作る ------------------------------------------------
function addExits(sc, carve, bridge, hiddenCells) {   // exits on the map edge toward other places (+ a road to the middle)
  const L = LINKS[sc]; if (!L) return;
  const cx = MAP_W / 2 | 0, cy = MAP_H / 2 | 0;
  for (const [side, to, need, pos0, hid] of L) {
    const pos = pos0 === undefined ? .5 : pos0, ns = side === 'n' || side === 's';
    const px = ns ? Math.round(MAP_W * pos) : cx, py = ns ? cy : Math.round(MAP_H * pos);
    let rect, ent; const cells = [];
    if (side === 'w') { rect = [0, (py - 1) * TILE, 2 * TILE, (py + 2) * TILE]; ent = { x: 3.5 * TILE, y: py * TILE + 10 }; for (let x = 0; x <= cx; x++) for (let y = py - 1; y <= py + 1; y++) cells.push([x, y]); }
    if (side === 'e') { rect = [(MAP_W - 2) * TILE, (py - 1) * TILE, MAP_W * TILE, (py + 2) * TILE]; ent = { x: (MAP_W - 3.5) * TILE, y: py * TILE + 10 }; for (let x = cx; x < MAP_W; x++) for (let y = py - 1; y <= py + 1; y++) cells.push([x, y]); }
    if (side === 'n') { rect = [(px - 1) * TILE, 0, (px + 1) * TILE, 2 * TILE]; ent = { x: px * TILE, y: 3.5 * TILE }; for (let y = 0; y <= cy; y++) for (let x = px - 1; x <= px; x++) cells.push([x, y]); }
    if (side === 's') { rect = [(px - 1) * TILE, (MAP_H - 2) * TILE, (px + 1) * TILE, MAP_H * TILE]; ent = { x: px * TILE, y: (MAP_H - 3.5) * TILE }; for (let y = cy; y < MAP_H; y++) for (let x = px - 1; x <= px; x++) cells.push([x, y]); }
    if (ns && px !== cx) for (let x = Math.min(px, cx) - 1; x <= Math.max(px, cx); x++) for (let y = cy - 1; y <= cy + 1; y++) cells.push([x, y]);   // bend toward the middle
    if (!ns && py !== cy) for (let y = Math.min(py, cy) - 1; y <= Math.max(py, cy) + 1; y++) for (let x = cx - 1; x <= cx; x++) cells.push([x, y]);
    if (carve) for (const [x, y] of cells) {
      if (bridge && !land[y][x]) bridge.set(x + ',' + y, ns ? 'v' : 'h');                         // over the water: a stone bridge
      land[y][x] = true; beach[y][x] = false; obst[y][x] = 0; carve.add(x + ',' + y);
      if (hid && hiddenCells) hiddenCells.add(x + ',' + y);   // a hidden way: no paving, just a gap in the trees
    }
    EXITS.push({ x0: rect[0], y0: rect[1], x1: rect[2], y1: rect[3], to, need, side, ent, hid });
    ENTS[to] = ent;
  }
}
// 秘宝で開く扉（東の出口）と、その手前の道の上下に2つの台を置く
function placeSeal(SE) {
  const ex = EXITS.find(e => e.to === SE.to); if (!ex) return;
  ex.seal = true;
  const py = Math.round(ex.y0 / TILE) + 1, tx = MAP_W - 8;   // (away from the exit's sign)
  SE.sw.forEach(([relic, kind], i) => {
    const ty = py + (i ? 4 : -4);
    for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) if (y >= 0 && x >= 0 && y < MAP_H && x < MAP_W) { land[y][x] = true; beach[y][x] = false; obst[y][x] = 0; }
    obst[ty][tx] = 3;
    SWITCHES.push({ id: i, relic, kind, x: tx * TILE + 8, y: ty * TILE + 14 });
  });
}
// マップを作る：海に囲まれた島（ふち・木・岩）、出口への道と石の橋、城の広場のお城と魔王の島。paint=true で絵も描く
function buildWorld(sc, paint) {
  const S = SCENES[sc];
  SC = sc; THEME = THEMES[S.theme];
  MAP_W = S.w; MAP_H = S.h; WORLD_W = MAP_W * TILE; WORLD_H = MAP_H * TILE;
  land = []; beach = []; obst = []; reach = [];
  KING = DOOR = null; PORTAL = { x: WORLD_W / 2, y: WORLD_H / 2 - 4 * TILE };
  EXITS = []; ENTS = {}; NPCS = []; HOUSES = []; DOORS = []; FLOW = []; SWITCHES = []; REWARD = null; BOARDS = [];
  if (paint) { world.width = WORLD_W; world.height = WORLD_H; }
  if (S.hall) { buildHall(S, paint); return; }
  if (S.royal) { buildRoyal(S, paint); return; }
  if (S.village) { buildVillage(sc, S, paint); return; }
  let seed = S.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // value noise for a ragged coastline
  const G = 6, gw = Math.ceil(MAP_W / G) + 2, gh = Math.ceil(MAP_H / G) + 2, grid = [];
  for (let i = 0; i < gw * gh; i++) grid.push(rnd());
  const sm = t => t * t * (3 - 2 * t);
  const noiseOf = gr => (x, y) => {
    const gx = x / G, gy = y / G, ix = Math.floor(gx), iy = Math.floor(gy), ux = sm(gx - ix), uy = sm(gy - iy);
    const v = (a, b) => gr[(iy + b) * gw + (ix + a)];
    return (v(0, 0) * (1 - ux) + v(1, 0) * ux) * (1 - uy) + (v(0, 1) * (1 - ux) + v(1, 1) * ux) * uy;
  };
  const coast = noiseOf(grid);   // (sound.js has a noise() of its own)
  let s3 = (S.seed * 31 + 7) % 2147483647; const pgrid = []; for (let i = 0; i < gw * gh; i++) pgrid.push((s3 = (s3 * 16807) % 2147483647) / 2147483647);
  const pool = noiseOf(pgrid);
  const isLand = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H && land[y][x];
  let s2 = S.oseed; const r2 = () => (s2 = (s2 * 16807) % 2147483647) / 2147483647;
  let start = [MAP_W / 2 | 0, MAP_H / 2 | 0];
  const shape = S.shape || 'big';   // the battle island's shape (pvp.js): big / twin (two islands) / lake (a lake in the middle) / arch (small islands)
  for (let y = 0; y < MAP_H; y++) {
    land.push([]); beach.push([]);
    for (let x = 0; x < MAP_W; x++) {
      const d = Math.min(x, y, MAP_W - 1 - x, MAP_H - 1 - y);
      const inBay = S.bay && x > MAP_W * .6 - coast(x, y) * 4 && y < MAP_H * .42 + coast(x, y) * 3;   // 城の広場: a bay with the demon castle
      const inPool = S.pools && pool(x, y) > S.pools && Math.hypot(x - MAP_W / 2, y - MAP_H / 2) > 6;   // 溶岩洞: lava pools
      land[y].push(d >= 4 + coast(x, y) * 5 && !inBay && !inPool && shapeLand(shape, x, y, coast(x, y)));
    }
  }
  const shapeBridges = shape === 'big' ? [] : islandBridges(shape);   // stone bridges between the parts (laid below, with the other bridges)
  for (const [x, y] of shapeBridges) land[y][x] = true;                // (so the beaches and the start count them as ground)
  if (shape !== 'big') start = nearestGround(start, shapeBridges);
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    let nearSea = false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isLand(x + dx, y + dy)) nearSea = true;
    beach[y].push(land[y][x] && nearSea);
  }
  // trees and rocks: own seed so the ground pattern above stays the same
  const fgrid = []; for (let i = 0; i < gw * gh; i++) fgrid.push(r2());
  const forest = noiseOf(fgrid);
  for (let y = 0; y < MAP_H; y++) {
    obst.push([]);
    for (let x = 0; x < MAP_W; x++) {
      let o = 0;
      const nearKeep = S.keep && Math.abs(x + .5 - MAP_W / 2) < 9 && y > MAP_H / 2 - 12 && y < MAP_H / 2 + 5;
      if (land[y][x] && !beach[y][x] && Math.hypot(x - start[0], y - start[1]) > 6 && !nearKeep && !shapeBridges.some(([bx, by]) => Math.abs(bx - x) <= 2 && Math.abs(by - y) <= 2)) {
        const pTree = forest(x, y) > S.fth ? S.pT : S.pTl, r = r2();
        if (r < pTree) o = 2; else if (r < pTree + S.pR) o = 1;
      }
      obst[y].push(o);
    }
  }
  let ISLE = null;
  if (S.bay) {                      // the demon castle's island (and, with all four treasures, the bridge to it)
    const ix = Math.round(MAP_W * .79), iy = Math.round(MAP_H * .17), by = Math.round(MAP_H * .16 + 2);
    let bx = -1; for (let x = Math.round(MAP_W * .72); x > 0; x--) if (land[by] && land[by][x]) { bx = x; break; }
    ISLE = { ix, iy, by, bx, open: bridgeOpen() };
  }
  if (S.currents) for (let y = 0; y < MAP_H; y++) FLOW.push(y > 5 && y < MAP_H - 6 && y % 9 >= 4 && y % 9 <= 5 && Math.abs(y - MAP_H / 2) > 2 ? ((y / 9 | 0) % 2 ? 1 : -1) : 0);
  const road = new Set(), bridge = new Map();
  for (const [x, y, dir] of shapeBridges) { beach[y][x] = false; obst[y][x] = 0; bridge.set(x + ',' + y, dir); road.add(x + ',' + y); }
  if (shape !== 'big') ENTS.start = { x: (start[0] + .5) * TILE, y: (start[1] + .5) * TILE };   // the battle starts on the ground nearest the middle
  addExits(sc, road, bridge);
  if (typeof SEALS !== 'undefined' && SEALS[sc]) placeSeal(SEALS[sc]);   // a treasure detour: a closed door and two stands beside it
  if (S.reward) REWARD = { k: S.reward, x: WORLD_W / 2, y: WORLD_H / 2 + 6 };
  let KEEP = null;
  if (S.keep) {                     // the castle in the middle of 城の広場 (blocks), with its door at the bottom
    const kx0 = MAP_W / 2 - 4, ky0 = MAP_H / 2 - 8, kx1 = kx0 + 7, ky1 = ky0 + 6, dx = MAP_W / 2 - 1;
    for (let y = ky0; y <= ky1; y++) for (let x = kx0; x <= kx1; x++) { land[y][x] = true; beach[y][x] = false; obst[y][x] = 3; road.delete(x + ',' + y); }
    obst[ky1][dx] = obst[ky1][dx + 1] = 0;
    EXITS.push({ x0: dx * TILE, y0: ky1 * TILE, x1: (dx + 2) * TILE, y1: (ky1 + 1) * TILE - 4, to: 'castle2', need: 0, side: 'n' });
    ENTS.castle2 = ENTS.start = { x: (dx + 1) * TILE, y: (ky1 + 2.5) * TILE };
    start = [dx, ky1 + 2];
    KEEP = { kx0, ky0, kx1, ky1, dx };
  }
  for (const d0 of S.doors || []) {   // stairs to somewhere (城の広場: up to the sky, down underground). Not blocking: they are only there for some
    const D = { ...d0, x: (d0.t[0] + 1) * TILE, y: (d0.t[1] + 2) * TILE - 1 };
    for (let y = d0.t[1]; y <= d0.t[1] + 2; y++) for (let x = d0.t[0] - 1; x <= d0.t[0] + 2; x++) if (land[y] && land[y][x] !== undefined) { land[y][x] = true; beach[y][x] = false; if (obst[y][x] !== 3) obst[y][x] = 0; }
    DOORS.push(D); ENTS[d0.to] = { x: D.x, y: D.y + 18 };
  }
  if (ISLE && ISLE.open && ISLE.bx > 0) {   // the bridge (stone, over the sea) and the front of the island
    for (let x = ISLE.bx + 1; x < ISLE.ix - 3; x++) { land[ISLE.by][x] = true; beach[ISLE.by][x] = false; obst[ISLE.by][x] = 0; bridge.set(x + ',' + ISLE.by, 'h'); road.add(x + ',' + ISLE.by); }
    for (let y = ISLE.iy + 1; y <= ISLE.iy + 3; y++) for (let x = ISLE.ix - 3; x <= ISLE.ix + 3; x++) { land[y][x] = true; beach[y][x] = false; obst[y][x] = 0; }
    const gx = ISLE.ix * TILE, gy = ISLE.iy * TILE;
    EXITS.push({ x0: (ISLE.ix - 3) * TILE, y0: gy + 14, x1: (ISLE.ix + 4) * TILE, y1: gy + 25, to: 'dc', need: 0, side: 'n', ent: { x: gx + 40, y: gy + 44 } });   // the castle gate (the whole front wall)
    ENTS.dc = { x: gx, y: gy + 44 };
  }
  const flood = () => {             // which tiles can be reached on foot from the middle
    reach = [];
    for (let y = 0; y < MAP_H; y++) reach.push(new Array(MAP_W).fill(false));
    const [cx, cy] = start, q = [[cx, cy]]; reach[cy][cx] = true;
    while (q.length) {
      const [x, y] = q.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H || reach[ny][nx] || !land[ny][nx] || obst[ny][nx]) continue;
        reach[ny][nx] = true; q.push([nx, ny]);
      }
    }
  };
  flood();
  if (sc === 'island' && mode === 'coop') {   // co-op: ground cut off by the sea / lava (no way to walk there) turns into sea / lava, so the map shows only what you can reach (2026-12-21)
    let cut = 0;
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (land[y][x] && !reach[y][x] && !obst[y][x]) { land[y][x] = false; beach[y][x] = false; road.delete(x + ',' + y); bridge.delete(x + ',' + y); cut++; }   // (open ground and bridges that lead nowhere; trees and rocks stay)
    if (cut) { for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) { let s = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isLand(x + dx, y + dy)) s = true; beach[y][x] = land[y][x] && s && !road.has(x + ',' + y); } flood(); }
  }
  if (!paint) return;
  const T = THEME, f = world.getContext('2d');
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const px = x * TILE, py = y * TILE;
    if (bridge.has(x + ',' + y)) {   // stone bridge over the water
      const k = (dx, dy) => road.has((x + dx) + ',' + (y + dy)), vert = bridge.get(x + ',' + y) === 'v';
      f.fillStyle = T.shal; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = '#9a9286'; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = '#857d71';
      if (vert) for (let i = 0; i < 4; i++) f.fillRect(px, py + i * 4 + ((x & 1) * 2), TILE, 1);
      else for (let i = 0; i < 4; i++) f.fillRect(px + i * 4 + ((y & 1) * 2), py, 1, TILE);
      f.fillStyle = '#b3ab9e'; f.fillRect(px + 3, py + 5, 2, 1); f.fillRect(px + 10, py + 11, 2, 1);
      const rail = (rx, ry, rw, rh) => { f.fillStyle = '#5f5a52'; f.fillRect(rx, ry, rw, rh); f.fillStyle = '#c9c2b4'; f.fillRect(rx, ry, rw, 1); };
      if (vert) { if (!k(-1, 0)) rail(px, py, 3, TILE); if (!k(1, 0)) rail(px + TILE - 3, py, 3, TILE); }
      else { if (!k(0, -1)) rail(px, py, TILE, 3); if (!k(0, 1)) rail(px, py + TILE - 3, TILE, 3); }
      continue;
    }
    if (!land[y][x]) {
      let shallow = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isLand(x + dx, y + dy)) shallow = true;
      f.fillStyle = shallow ? T.shal : T.deep; f.fillRect(px, py, TILE, TILE);
      if (shallow) {   // foam along the shore
        f.fillStyle = T.foam;
        if (isLand(x, y - 1)) f.fillRect(px, py, TILE, 1);
        if (isLand(x, y + 1)) f.fillRect(px, py + TILE - 1, TILE, 1);
        if (isLand(x - 1, y)) f.fillRect(px, py, 1, TILE);
        if (isLand(x + 1, y)) f.fillRect(px + TILE - 1, py, 1, TILE);
      }
      continue;
    }
    if (beach[y][x] || road.has(x + ',' + y)) {
      f.fillStyle = T.b; f.fillRect(px, py, TILE, TILE);
      for (let k = 0; k < 4; k++) { f.fillStyle = rnd() > .5 ? T.bs[0] : T.bs[1]; f.fillRect(px + (rnd() * 15 | 0), py + (rnd() * 15 | 0), 1, 1); }
      continue;
    }
    f.fillStyle = (x + y) % 2 ? T.g[0] : T.g[1]; f.fillRect(px, py, TILE, TILE);
    if (FLOW[y] && sc === 'island' && mode === 'coop') {   // co-op: a shallow stream you can walk in, light so it does not look like the sea / lake you cannot enter (2026-12-21)
      f.fillStyle = (x + y) % 2 ? '#8fd3e3' : '#88ccdd'; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = '#c9a97a'; f.fillRect(px + 3 + (x * 5 + y) % 9, py + 7, 2, 2); f.fillRect(px + 2 + (x * 3 + y * 7) % 11, py + 13, 2, 1);   // pebbles on the bottom
      f.fillStyle = '#e8f7fb'; f.fillRect(px + (y % 2) * 8 + 2, py + 4, 5, 1); f.fillRect(px + ((y + 1) % 2) * 8 + 3, py + 10, 5, 1); continue;
    }
    if (FLOW[y]) { f.fillStyle = (x + y) % 2 ? '#3d7fa6' : '#3a7aa0'; f.fillRect(px, py, TILE, TILE); f.fillStyle = '#7ec3e6'; f.fillRect(px + (y % 2) * 8 + 2, py + 5, 5, 1); f.fillRect(px + ((y + 1) % 2) * 8 + 3, py + 11, 5, 1); continue; }   // a stream
    if (T.deco === 'cracks') { f.fillStyle = 'rgba(0,0,0,.25)'; f.fillRect(px, py + 15, TILE, 1); f.fillRect(px + 15, py, 1, TILE); }
    for (let k = 0; k < 3; k++) { f.fillStyle = rnd() > .5 ? T.sp[0] : T.sp[1]; f.fillRect(px + (rnd() * 14 | 0), py + (rnd() * 14 | 0), 2, 1); }
    const r = rnd();
    const ox = px + 3 + (rnd() * 9 | 0), oy = py + 3 + (rnd() * 9 | 0);
    if (T.deco === 'flowers') {
      if (r < .06) { f.fillStyle = ['#f2e15c', '#f5f5f5', '#e98aa6'][rnd() * 3 | 0]; f.fillRect(ox, oy, 1, 1); f.fillRect(ox + 3, oy + 2, 1, 1); }
      else if (r < .09) { f.fillStyle = '#6a9a5c'; f.fillRect(ox, oy, 1, 3); f.fillRect(ox + 2, oy + 1, 1, 2); f.fillRect(ox - 2, oy + 1, 1, 2); }
    } else if (T.deco === 'cracks' && r < .06) {
      f.fillStyle = '#6b2a1a'; f.fillRect(ox, oy, 3, 1); f.fillRect(ox + 2, oy + 1, 2, 1);
    }
    if (obst[y][x]) { f.fillStyle = T.shadow; f.fillRect(px + 2, py + 12, 12, 3); f.fillRect(px + 4, py + 15, 8, 1); }
  }
  if (KEEP) paintKeep(f, KEEP);
  if (S.bay) paintDemonIsle(f, T, ISLE);
}
// 城の広場のまんなかのお城（正面の壁・塔・旗・扉）
function paintKeep(f, K) {
  const x0 = K.kx0 * TILE, y0 = K.ky0 * TILE, w = (K.kx1 - K.kx0 + 1) * TILE, h = (K.ky1 - K.ky0 + 1) * TILE;
  f.fillStyle = 'rgba(0,0,0,.25)'; f.fillRect(x0 + 4, y0 + h - 2, w, 4);
  const wall = (x, y, ww, hh) => {                      // stone wall with bricks
    f.fillStyle = '#3a3446'; f.fillRect(x, y, ww, hh);
    f.fillStyle = '#a59d8f'; f.fillRect(x + 1, y + 1, ww - 2, hh - 2);
    f.fillStyle = '#8b8478';
    for (let r = 0; r * 6 < hh - 2; r++) { f.fillRect(x + 1, y + 1 + r * 6 + 5, ww - 2, 1); for (let c = (r % 2) * 5; c < ww - 2; c += 10) f.fillRect(x + 1 + c, y + 1 + r * 6, 1, 5); }
    f.fillStyle = '#c9c1b2'; f.fillRect(x + 1, y + 1, ww - 2, 1);
  };
  const crenel = (x, y, ww) => { f.fillStyle = '#3a3446'; for (let c = 0; c < ww; c += 6) { f.fillRect(x + c, y - 5, 4, 6); } f.fillStyle = '#a59d8f'; for (let c = 0; c < ww; c += 6) f.fillRect(x + c + 1, y - 4, 2, 4); };
  wall(x0 + 14, y0 + 30, w - 28, h - 30); crenel(x0 + 14, y0 + 30, w - 28);           // main wall
  wall(x0 + 36, y0 + 8, w - 72, 26); crenel(x0 + 36, y0 + 8, w - 72);                 // the keep behind it
  for (const tx of [x0, x0 + w - 26]) { wall(tx, y0 + 16, 26, h - 16); crenel(tx, y0 + 16, 26);   // two towers with red roofs
    f.fillStyle = '#7a1a20'; for (let i = 0; i < 12; i++) f.fillRect(tx + 1 + i, y0 + 10 - i, 24 - i * 2, 1);
    f.fillStyle = '#b3242c'; for (let i = 0; i < 11; i++) f.fillRect(tx + 2 + i, y0 + 10 - i, 22 - i * 2, 1);
    f.fillStyle = '#221d2b'; f.fillRect(tx + 11, y0 + 28, 4, 7); f.fillRect(tx + 11, y0 + 50, 4, 7); }
  { const fl = x0 + w / 2 - 1; f.fillStyle = '#5a3d22'; f.fillRect(fl, y0 - 12, 2, 22); f.fillStyle = '#b3242c'; f.fillRect(fl + 2, y0 - 12, 12, 8); f.fillStyle = '#e8c547'; f.fillRect(fl + 6, y0 - 10, 4, 4); }   // flag
  for (const wx of [x0 + 46, x0 + w - 52]) { f.fillStyle = '#221d2b'; f.fillRect(wx, y0 + 16, 6, 9); f.fillStyle = '#ffd36b'; f.fillRect(wx + 1, y0 + 17, 4, 2); }
  const gx = K.dx * TILE - 4, gy = (K.ky1 + 1) * TILE;            // the gate (door into the castle)
  f.fillStyle = '#2b1d12'; f.fillRect(gx, gy - 26, 40, 26); f.fillStyle = '#6b4a2b'; f.fillRect(gx + 4, gy - 22, 32, 22);
  f.fillStyle = '#4a321d'; f.fillRect(gx + 19, gy - 22, 2, 22); f.fillRect(gx + 4, gy - 12, 32, 1);
  f.fillStyle = '#ffd36b'; f.fillRect(gx, gy - 27, 40, 1);
  f.fillStyle = '#9e2b2b'; f.fillRect(gx + 4, gy - 2, 32, 2);
}
// 北東の海の向こうの魔王城（小島の上。まだ橋はない）と、こわれた橋のあと
function paintDemonIsle(f, T, ISLE) {
  const cx = ISLE.ix * TILE, cy = ISLE.iy * TILE;
  f.fillStyle = T.shal; f.beginPath(); f.ellipse(cx, cy + 34, 64, 26, 0, 0, Math.PI * 2); f.fill();
  f.fillStyle = '#2a2430'; f.beginPath(); f.ellipse(cx, cy + 32, 56, 21, 0, 0, Math.PI * 2); f.fill();
  f.fillStyle = '#3a3240'; f.beginPath(); f.ellipse(cx - 4, cy + 28, 46, 14, 0, 0, Math.PI * 2); f.fill();
  const blk = (x, y, w, h, c) => { f.fillStyle = c; f.fillRect(Math.round(x), Math.round(y), w, h); };
  blk(cx - 34, cy - 6, 68, 34, '#140f1a'); blk(cx - 32, cy - 4, 64, 30, '#3f3550');   // walls
  for (const [tx, th] of [[-44, 54], [-12, 70], [22, 58]]) {                             // spiky towers
    blk(cx + tx, cy + 28 - th, 22, th, '#140f1a'); blk(cx + tx + 2, cy + 30 - th, 18, th - 4, '#4a3f58');
    f.fillStyle = '#140f1a'; for (let i = 0; i < 12; i++) f.fillRect(cx + tx + i, cy + 28 - th - i * 1.6, 22 - i * 2, 2);
    f.fillStyle = '#ff7a2a'; f.fillRect(cx + tx + 8, cy + 42 - th, 6, 8);
  }
  f.fillStyle = '#c45cff'; for (const [x, y] of [[-24, 6], [6, 2], [-2, 14], [16, 12]]) f.fillRect(cx + x, cy + y, 4, 5);
  blk(cx - 7, cy + 14, 14, 14, '#0a070d');                                                // gate
  if (ISLE.open) {                                                                      // the bridge is there: a glowing path to the gate
    f.fillStyle = '#6a5c7c'; f.fillRect(cx - 40, cy + 30, 80, 14); f.fillStyle = '#c45cff'; f.fillRect(cx - 9, cy + 24, 18, 4);
    for (const [k, col] of [['炎', '#ff8a2a'], ['風', '#78ebaa'], ['雷', '#ffe14a'], ['水', '#5aaaff']].entries()) { f.fillStyle = col[1]; f.fillRect(cx - 30 + k * 18, cy + 34, 6, 6); }
    return;
  }
  // the broken bridge: a few stones out from the nearest shore, pointing at the castle
  const by = ISLE.by, bx = ISLE.bx;
  if (bx > 0) for (let i = 1; i <= 3; i++) {
    const px = (bx + i) * TILE, py = by * TILE;
    f.fillStyle = '#9a9286'; f.fillRect(px, py + 3, i === 3 ? 9 : TILE, 10);
    f.fillStyle = '#5f5a52'; f.fillRect(px, py + 2, i === 3 ? 7 : TILE, 2); f.fillRect(px, py + 13, i === 3 ? 6 : TILE, 2);
  }
}
// 町やお城の中の祠：閉まった扉の小さな祠と、その前の2つの台（SEALS の shrine・spots。ox, oy はマップの中のずれ）
function placeShrine(sc, ox, oy) {
  const SE = typeof SEALS !== 'undefined' && SEALS[sc];
  if (!SE || !SE.shrine) return;
  const dx = SE.shrine[0] + ox, dy = SE.shrine[1] + oy;
  for (let y = dy; y <= dy + 1; y++) for (let x = dx; x <= dx + 1; x++) { obst[y][x] = 3; reach[y][x] = false; }
  DOORS.push({ shrine: true, gear: SE.gear, name: SE.name, x: (dx + 1) * TILE, y: (dy + 2) * TILE - 1 });
  SE.sw.forEach(([relic, kind], i) => {
    const tx = SE.spots[i][0] + ox, ty = SE.spots[i][1] + oy;
    obst[ty][tx] = 3; reach[ty][tx] = false;
    SWITCHES.push({ id: i, relic, kind, x: tx * TILE + 8, y: ty * TILE + 14 });
  });
}
function buildVillage(sc, S, paint) {  // houses, a road, villagers; trees all around
  const w = S.w, h = S.h, cx = w / 2 | 0, cy = h / 2 | 0, ox = (w - 32) / 2 | 0, oy = (h - 22) / 2 | 0;   // the 32x22 village sits in a forest
  let ts = S.seed * 7 + 1; const tr = () => (ts = (ts * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < h; y++) {
    land.push([]); beach.push([]); obst.push([]); reach.push([]);
    for (let x = 0; x < w; x++) {
      const outer = x < ox + 2 || y < oy + 2 || x >= ox + 30 || y >= oy + 20;
      const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || (outer && tr() < .6);
      land[y].push(true); beach[y].push(false); obst[y].push(edge ? 2 : 0); reach[y].push(!edge);
    }
  }
  const road = new Set(), paved = new Set(), hiddenCells = new Set();
  for (let x = 2; x < w - 2; x++) for (let y = cy - 1; y <= cy + 1; y++) road.add(x + ',' + y);
  addExits(sc, paved, null, hiddenCells);
  for (const k of hiddenCells) paved.delete(k);       // a hidden way stays grass (only a gap in the trees)
  for (const k of paved) { road.add(k); const [x, y] = k.split(',').map(Number); if (!(x < ox + 2 || y < oy + 2 || x >= ox + 30 || y >= oy + 20)) paved.delete(k); }   // stone path through the woods
  for (const k of [...road, ...hiddenCells]) { const [x, y] = k.split(',').map(Number); obst[y][x] = 0; reach[y][x] = true; }
  const houses = S.houses || [];
  houses.forEach(([hx0, hy0], i) => {
    const hx = hx0 + ox, hy = hy0 + oy;
    for (let y = hy + 1; y <= hy + 2; y++) for (let x = hx; x <= hx + 2; x++) { obst[y][x] = 3; reach[y][x] = false; }
    HOUSES.push({ x: (hx + 1.5) * TILE, y: (hy + 3) * TILE - 1, v: (i + S.seed) % 3 });
  });
  for (const d0 of NPC_DEFS[sc] || []) {
    const d = { ...d0, tx: d0.tx + ox, ty: d0.ty + oy };
    obst[d.ty][d.tx] = 3; reach[d.ty][d.tx] = false;
    NPCS.push({ ...d, x: d.tx * TILE + 8, y: d.ty * TILE + 14 });
  }
  for (const d0 of S.doors || []) {   // a building to しらべる that leads down somewhere (雷の町: the clock tower)
    const dx = d0.t[0] + ox, dy = d0.t[1] + oy;
    for (let y = dy; y <= dy + 1; y++) for (let x = dx; x <= dx + 1; x++) { obst[y][x] = 3; reach[y][x] = false; }
    const D = { ...d0, x: (dx + 1) * TILE, y: (dy + 2) * TILE - 1 };
    DOORS.push(D); ENTS[d0.to] = { x: D.x, y: D.y + 18 };
  }
  placeShrine(sc, ox, oy);
  for (const bd of S.boards || []) {   // a record sign (塔・迷宮の最高到達階)
    const tx = bd.t[0] + ox, ty = bd.t[1] + oy; obst[ty][tx] = 3; reach[ty][tx] = false;
    BOARDS.push({ key: bd.key, x: tx * TILE + 8, y: ty * TILE + 14 });
  }
  ENTS.start = { x: cx * TILE, y: cy * TILE + 8 };
  PORTAL = null;
  if (!paint) return;
  let seed = S.seed; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const T = THEME, f = world.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x * TILE, py = y * TILE;
    if (paved.has(x + ',' + y)) {     // cobblestones
      f.fillStyle = '#8d877c'; f.fillRect(px, py, TILE, TILE);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) { f.fillStyle = (r + c + x + y) % 3 ? '#a8a194' : '#b8b1a3'; f.fillRect(px + c * 8 + (r % 2) * 4 - 3, py + r * 4 + 1, 7, 3); }
      continue;
    }
    if (road.has(x + ',' + y)) {
      f.fillStyle = T.b; f.fillRect(px, py, TILE, TILE);
      for (let k = 0; k < 4; k++) { f.fillStyle = rnd() > .5 ? T.bs[0] : T.bs[1]; f.fillRect(px + (rnd() * 15 | 0), py + (rnd() * 15 | 0), 1, 1); }
      continue;
    }
    f.fillStyle = (x + y) % 2 ? T.g[0] : T.g[1]; f.fillRect(px, py, TILE, TILE);
    for (let k = 0; k < 3; k++) { f.fillStyle = rnd() > .5 ? T.sp[0] : T.sp[1]; f.fillRect(px + (rnd() * 14 | 0), py + (rnd() * 14 | 0), 2, 1); }
    const r = rnd(), qx = px + 3 + (rnd() * 9 | 0), qy = py + 3 + (rnd() * 9 | 0);
    if (r < .1) { f.fillStyle = ['#f2e15c', '#f5f5f5', '#e98aa6', '#9fc5ff'][rnd() * 4 | 0]; f.fillRect(qx, qy, 1, 1); f.fillRect(qx + 3, qy + 2, 1, 1); f.fillRect(qx + 1, qy + 3, 1, 1); }
    if (obst[y][x] === 2) { f.fillStyle = T.shadow; f.fillRect(px + 2, py + 12, 12, 3); }
  }
  for (const H of HOUSES) { f.fillStyle = T.shadow; f.fillRect(H.x - 26, H.y - 2, 52, 4); }
  if (S.falls) for (const k of hiddenCells) {        // 水の町: a waterfall pours over the hidden way (walk right through it)
    const [x, y] = k.split(',').map(Number); if (y >= oy + 2) continue;
    const px = x * TILE, py = y * TILE;
    f.fillStyle = '#4f9fd0'; f.fillRect(px, py, TILE, TILE);
    for (let i = 0; i < 4; i++) { f.fillStyle = i % 2 ? '#9fd8f2' : '#e8f7ff'; f.fillRect(px + 1 + i * 4, py, 2, TILE); }
  }
  if (S.falls) { const xs = [...hiddenCells].map(k => +k.split(',')[0]); if (xs.length) {   // the pool at the foot of the fall
    const x0 = Math.min(...xs) * TILE - 6, x1 = (Math.max(...xs) + 1) * TILE + 6, py = (oy + 2) * TILE;
    f.fillStyle = '#3f8fb0'; f.fillRect(x0, py - 3, x1 - x0, 7); f.fillStyle = '#d7eef5'; for (let x = x0 + 2; x < x1 - 2; x += 5) f.fillRect(x, py - 2 + (x % 3), 3, 1);
  } }
}
function buildHall(S, paint) {      // the castle throne room (story start)
  const w = S.w, h = S.h, cx = w / 2 | 0;
  for (let y = 0; y < h; y++) {
    land.push([]); beach.push([]); obst.push([]); reach.push([]);
    for (let x = 0; x < w; x++) {
      const inside = x >= 2 && x <= w - 3 && y >= 3 && y <= h - 3;
      const doorway = y === h - 2 && (x === cx - 1 || x === cx);
      land[y].push(inside || doorway); beach[y].push(false); obst[y].push(0); reach[y].push(inside || doorway);
    }
  }
  for (const py of [6, 10, 14]) for (const px of [5, w - 6]) obst[py][px] = 2;   // pillars
  obst[4][cx - 1] = obst[4][cx] = 3; obst[5][cx - 1] = obst[5][cx] = 3;         // throne + king
  KING = { x: cx * TILE, y: 5 * TILE + 14 };
  DOOR = { x: cx * TILE, y: (h - 2) * TILE + 6 };
  PORTAL = null;
  const out = S.out || 'k0';
  EXITS.push({ x0: (cx - 1) * TILE, y0: (h - 2) * TILE + 2, x1: (cx + 1) * TILE, y1: h * TILE, to: out, need: 0, side: 's' });
  ENTS[out] = { x: cx * TILE, y: (h - 4) * TILE }; ENTS.start = { x: cx * TILE, y: (h / 2 + 1) * TILE };   // a new game starts in the middle of the hall (facing the king)
  ENTS.portal = ENTS.portal4 = { x: cx * TILE, y: 9 * TILE };
  for (const d of NPC_DEFS[SC] || []) { obst[d.ty][d.tx] = 3; NPCS.push({ ...d, x: d.tx * TILE + 8, y: d.ty * TILE + 14 }); }
  for (const d0 of S.doors || []) {   // a door in the back wall (王家の間: opens after the demon lord)
    const D = { ...d0, x: (d0.t[0] + 1) * TILE, y: (d0.t[1] + 2) * TILE - 1 };
    DOORS.push(D); ENTS[d0.to] = { x: D.x, y: D.y + 22 };
  }
  if (!paint) return;
  const f = world.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x * TILE, py = y * TILE;
    if (land[y][x]) {
      f.fillStyle = (x + y) % 2 ? '#8b8478' : '#857e72'; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = 'rgba(40, 30, 30, .25)'; f.fillRect(px, py + 15, TILE, 1); f.fillRect(px + 15, py, 1, TILE);
      if ((x === cx - 1 || x === cx) && y >= 6) {                                // red carpet
        f.fillStyle = '#9e2b2b'; f.fillRect(px, py, TILE, TILE);
        f.fillStyle = '#d7a945'; if (x === cx - 1) f.fillRect(px, py, 2, TILE); else f.fillRect(px + 14, py, 2, TILE);
      }
    } else if (y < 3) {                                                            // back wall with bricks
      f.fillStyle = '#4b4458'; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = '#3a3446'; f.fillRect(px, py + 7, TILE, 1); f.fillRect(px, py + 15, TILE, 1); f.fillRect(px + ((y % 2) ? 4 : 12), py, 1, 7); f.fillRect(px + ((y % 2) ? 12 : 4), py + 8, 1, 7);
      if (y === 2) { f.fillStyle = '#6a6278'; f.fillRect(px, py + 14, TILE, 2); }
    } else { f.fillStyle = '#221d2b'; f.fillRect(px, py, TILE, TILE); }
  }
  for (const bx of [4, 8, w - 9, w - 5]) {                                       // banners
    const px = bx * TILE + 3, py = 1 * TILE - 6;
    f.fillStyle = '#b3242c'; f.fillRect(px, py, 10, 26); f.fillStyle = '#7a1a20'; f.fillRect(px + 9, py, 1, 26);
    f.fillStyle = '#e8c547'; f.fillRect(px + 3, py + 8, 4, 4); f.fillRect(px, py + 24, 2, 3); f.fillRect(px + 4, py + 24, 2, 3); f.fillRect(px + 8, py + 24, 2, 3);
  }
  { const px = (cx - 1) * TILE + 2, py = 3 * TILE - 4;                           // throne
    f.fillStyle = '#7a1a20'; f.fillRect(px + 4, py, 20, 26); f.fillStyle = '#d7a945'; f.fillRect(px + 2, py - 4, 24, 4); f.fillRect(px + 2, py, 3, 30); f.fillRect(px + 23, py, 3, 30);
    f.fillStyle = '#b3242c'; f.fillRect(px + 7, py + 3, 14, 18); f.fillStyle = '#e8c547'; f.fillRect(px + 12, py - 8, 4, 4); }
  { const px = (cx - 1) * TILE, py = (h - 2) * TILE;                              // the gate (door out)
    f.fillStyle = '#2b1d12'; f.fillRect(px - 4, py - 6, 40, 22); f.fillStyle = '#6b4a2b'; f.fillRect(px, py - 2, 32, 18);
    f.fillStyle = '#4a321d'; f.fillRect(px + 15, py - 2, 2, 18); f.fillRect(px, py + 6, 32, 1);
    f.fillStyle = '#ffd36b'; f.fillRect(px - 4, py - 7, 40, 1); f.fillRect(px - 5, py - 6, 1, 22); f.fillRect(px + 36, py - 6, 1, 22); }
}

// 王家の間（クリア後）：お城の王の間の左奥の扉から入る小さな部屋。奥に王家の祠、下の扉から王の間へもどる
function buildRoyal(S, paint) {
  const w = S.w, h = S.h, cx = w / 2 | 0;
  for (let y = 0; y < h; y++) {
    land.push([]); beach.push([]); obst.push([]); reach.push([]);
    for (let x = 0; x < w; x++) {
      const inside = x >= 2 && x <= w - 3 && y >= 3 && y <= h - 3;
      const doorway = y === h - 2 && (x === cx - 1 || x === cx);
      land[y].push(inside || doorway); beach[y].push(false); obst[y].push(0); reach[y].push(inside || doorway);
    }
  }
  const PIL = [[3, 4], [w - 4, 4], [3, 8], [w - 4, 8]];
  for (const [px, py] of PIL) obst[py][px] = 2;   // pillars
  PORTAL = null;
  const out = S.out || 'castle2';
  EXITS.push({ x0: (cx - 1) * TILE, y0: (h - 2) * TILE + 2, x1: (cx + 1) * TILE, y1: h * TILE, to: out, need: 0, side: 's' });
  ENTS[out] = ENTS.start = { x: cx * TILE, y: (h - 4) * TILE };
  placeShrine(SC, 0, 0);              // 王家の祠 (light + dark → 勇者の紋章)
  if (!paint) return;
  const f = world.getContext('2d');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x * TILE, py = y * TILE;
    if (land[y][x]) {
      f.fillStyle = (x + y) % 2 ? '#5f566e' : '#594f68'; f.fillRect(px, py, TILE, TILE);   // dark violet stone
      f.fillStyle = 'rgba(20, 14, 30, .35)'; f.fillRect(px, py + 15, TILE, 1); f.fillRect(px + 15, py, 1, TILE);
      if ((x === cx - 1 || x === cx) && y >= 6) {                                // a purple carpet to the shrine
        f.fillStyle = '#4b2a7a'; f.fillRect(px, py, TILE, TILE);
        f.fillStyle = '#d7a945'; if (x === cx - 1) f.fillRect(px, py, 2, TILE); else f.fillRect(px + 14, py, 2, TILE);
      }
    } else if (y < 3) {                                                            // back wall
      f.fillStyle = '#3a3150'; f.fillRect(px, py, TILE, TILE);
      f.fillStyle = '#2c2540'; f.fillRect(px, py + 7, TILE, 1); f.fillRect(px, py + 15, TILE, 1); f.fillRect(px + ((y % 2) ? 4 : 12), py, 1, 7); f.fillRect(px + ((y % 2) ? 12 : 4), py + 8, 1, 7);
      if (y === 2) { f.fillStyle = '#d7a945'; f.fillRect(px, py + 14, TILE, 2); }
    } else { f.fillStyle = '#17121f'; f.fillRect(px, py, TILE, TILE); }
  }
  for (const bx of [3, w - 4]) {                                                 // the royal banners (gold crest on violet)
    const px = bx * TILE + 3, py = 1 * TILE - 6;
    f.fillStyle = '#5a2fa0'; f.fillRect(px, py, 10, 26); f.fillStyle = '#3d1f70'; f.fillRect(px + 9, py, 1, 26);
    f.fillStyle = '#ffd36b'; f.fillRect(px + 3, py + 6, 4, 2); f.fillRect(px + 2, py + 8, 6, 4); f.fillRect(px + 4, py + 12, 2, 4);
  }
  { const px = (cx - 1) * TILE, py = (h - 2) * TILE;                              // the door back to the throne room
    f.fillStyle = '#2b1d12'; f.fillRect(px - 4, py - 6, 40, 22); f.fillStyle = '#6b4a2b'; f.fillRect(px, py - 2, 32, 18);
    f.fillStyle = '#4a321d'; f.fillRect(px + 15, py - 2, 2, 18); f.fillRect(px, py + 6, 32, 1);
    f.fillStyle = '#ffd36b'; f.fillRect(px - 4, py - 7, 40, 1); f.fillRect(px - 5, py - 6, 1, 22); f.fillRect(px + 36, py - 6, 1, 22); }
}

// ---- 木・岩・柱・家の絵 ------------------------------------------
// pixel-art sprites for trees (2 kinds) and rocks (2 kinds), drawn once
function makeSprite(w, h, paint) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d')); return c; }
// 木の葉っぱなど、丸いかたまりを描く
function blobPaint(g, blobs, w, h, colors) {
  const inside = (x, y) => blobs.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    const lit = -(x - colors.lx) * .6 - (y - colors.ly) * .8;
    g.fillStyle = edge ? colors.edge : lit > 6 ? colors.hi : lit > 0 ? colors.mid : (y > colors.lowY ? colors.low : colors.base);
    if (!edge && lit > 3 && lit <= 6 && (x + y) % 2) g.fillStyle = colors.hi;   // dither
    g.fillRect(x, y, 1, 1);
  }
}
const TREE_SPRITES = [
  [[13, 12, 10], [7, 16, 7], [19, 16, 7], [13, 6, 6]],
  [[13, 11, 9], [8, 15, 6], [18, 15, 6], [13, 18, 6]],
].map(blobs => makeSprite(26, 34, g => {
  g.fillStyle = '#4a321d'; g.fillRect(10, 22, 6, 12);
  g.fillStyle = '#6b4a2b'; g.fillRect(11, 22, 4, 11);
  g.fillStyle = '#8a6338'; g.fillRect(11, 23, 1, 9);
  blobPaint(g, blobs, 26, 26, { edge: '#22401f', hi: '#78b55a', mid: '#4f8a42', base: '#3c6e35', low: '#305a2c', lx: 13, ly: 11, lowY: 19 });
}));
const ROCK_SPRITES = [false, true].map(moss => makeSprite(16, 13, g => {
  blobPaint(g, [[8, 8, 6], [5, 9, 4], [11, 9, 4]], 16, 13, { edge: '#474c52', hi: '#bfc4c9', mid: '#959aa1', base: '#7b8087', low: '#666b72', lx: 7, ly: 6, lowY: 9 });
  if (moss) { g.fillStyle = '#6e8f4e'; [[6, 3], [7, 3], [8, 3], [5, 4], [9, 4], [7, 4]].forEach(([x, y]) => g.fillRect(x, y, 1, 1)); }
}));
const DARK_TREES = [
  [[13, 12, 10], [7, 16, 7], [19, 16, 7], [13, 6, 6]],
  [[13, 11, 9], [8, 15, 6], [18, 15, 6], [13, 18, 6]],
].map(blobs => makeSprite(26, 34, g => {
  g.fillStyle = '#3a2717'; g.fillRect(10, 22, 6, 12); g.fillStyle = '#583c23'; g.fillRect(11, 22, 4, 11);
  blobPaint(g, blobs, 26, 26, { edge: '#152a14', hi: '#4f8a42', mid: '#356a30', base: '#2a5527', low: '#1f421d', lx: 13, ly: 11, lowY: 19 });
}));
const DEAD_TREES = [0, 1].map(v => makeSprite(26, 34, g => {
  const c1 = '#4a3d33', c2 = '#6e5c4c';
  g.fillStyle = c1; g.fillRect(11, 12, 4, 22); g.fillStyle = c2; g.fillRect(12, 12, 1, 21);
  const br = v ? [[13, 14, -1, -1, 8], [13, 18, 1, -1, 9], [13, 10, 1, -1, 5]] : [[13, 13, 1, -1, 9], [13, 17, -1, -1, 9], [13, 9, -1, -1, 5]];
  for (const [x0, y0, dx, dy, n] of br) for (let i = 0; i < n; i++) { g.fillStyle = i % 3 ? c1 : c2; g.fillRect(x0 + dx * i, y0 + dy * Math.floor(i / 2), 2, 2); }
}));
// お城の柱の絵
const PILLAR = (c) => makeSprite(26, 34, g => {
  g.fillStyle = c.edge; g.fillRect(6, 2, 14, 4); g.fillRect(8, 6, 10, 24); g.fillRect(6, 29, 14, 5);
  g.fillStyle = c.base; g.fillRect(7, 3, 12, 2); g.fillRect(9, 6, 8, 23); g.fillRect(7, 30, 12, 3);
  g.fillStyle = c.hi; g.fillRect(10, 6, 2, 23); g.fillStyle = c.low; g.fillRect(15, 6, 2, 23);
});
const PILLARS = [PILLAR({ edge: '#3a3446', base: '#a59d8f', hi: '#c9c1b2', low: '#7d766a' }), PILLAR({ edge: '#3a3446', base: '#a59d8f', hi: '#c9c1b2', low: '#7d766a' })];
const DARK_PILLARS = [PILLAR({ edge: '#140f1a', base: '#4a3f58', hi: '#6a5c7c', low: '#33293f' }), PILLAR({ edge: '#140f1a', base: '#4a3f58', hi: '#6a5c7c', low: '#33293f' })];
const DARK_ROCKS = [0, 1].map(v => makeSprite(16, 13, g => {
  blobPaint(g, [[8, 8, 6], [5, 9, 4], [11, 9, 4]], 16, 13, { edge: '#140f1a', hi: '#7b6a8f', mid: '#54486a', base: '#3f3550', low: '#2e2640', lx: 7, ly: 6, lowY: 9 });
  if (v) { g.fillStyle = '#ff7a2a'; g.fillRect(7, 6, 1, 3); g.fillRect(8, 8, 1, 2); }
}));
const OB_SPRITES = {
  grass: { 1: ROCK_SPRITES, 2: TREE_SPRITES },
  demon: { 1: DARK_ROCKS, 2: DARK_PILLARS },
  castle: { 1: ROCK_SPRITES, 2: PILLARS },
  wind: { 1: ROCK_SPRITES, 2: TREE_SPRITES },
  thunder: { 1: [ROCK_SPRITES[0], ROCK_SPRITES[0]], 2: DARK_TREES },
  fire: { 1: DARK_ROCKS, 2: DEAD_TREES },
  water: { 1: [ROCK_SPRITES[1], ROCK_SPRITES[1]], 2: TREE_SPRITES },
  lava: { 1: DARK_ROCKS, 2: DARK_ROCKS },
  mountain: { 1: ROCK_SPRITES, 2: TREE_SPRITES },
  ruin: { 1: [ROCK_SPRITES[0], ROCK_SPRITES[0]], 2: PILLARS },
  cavewater: { 1: [ROCK_SPRITES[1], ROCK_SPRITES[1]], 2: [ROCK_SPRITES[1], ROCK_SPRITES[0]] },
  sky: { 1: ROCK_SPRITES, 2: TREE_SPRITES },
  undercity: { 1: DARK_ROCKS, 2: DARK_PILLARS },
};
const HOUSE_SPRITES = [['#b3463c', '#7a2a24'], ['#3f6fb0', '#26467a'], ['#4f8a42', '#2f5a2a']].map(([roof, dark]) => makeSprite(48, 46, g => {
  g.fillStyle = '#5a4630'; g.fillRect(3, 20, 42, 26);                       // walls
  g.fillStyle = '#e8d8b0'; g.fillRect(4, 21, 40, 24);
  g.fillStyle = '#d4c294'; g.fillRect(4, 40, 40, 5);
  for (let y = 0; y < 20; y++) {                                              // roof
    const inset = Math.max(0, 14 - y);
    g.fillStyle = dark; g.fillRect(1 + inset, 2 + y, 46 - inset * 2, 1);
    g.fillStyle = roof; g.fillRect(2 + inset, 2 + y, 44 - inset * 2, 1);
    if (y % 4 === 3) { g.fillStyle = dark; g.fillRect(2 + inset, 2 + y, 44 - inset * 2, 1); }
  }
  g.fillStyle = '#6b4a2b'; g.fillRect(20, 31, 9, 15); g.fillStyle = '#4a321d'; g.fillRect(20, 31, 9, 1); g.fillStyle = '#e8c547'; g.fillRect(26, 38, 1, 1);  // door
  for (const wx of [8, 33]) { g.fillStyle = '#5a4630'; g.fillRect(wx, 26, 8, 8); g.fillStyle = '#9fd3ee'; g.fillRect(wx + 1, 27, 6, 6); g.fillStyle = '#5a4630'; g.fillRect(wx + 3, 27, 1, 6); g.fillRect(wx + 1, 29, 6, 1); }
}));

// ---- 当たり判定 --------------------------------------------------
// blocking boxes inside a tile (x0, y0, x1, y1)
const OB_BOX = { 1: [1, 4, 15, 15], 2: [4, 8, 12, 16], 3: [0, 0, 16, 16] };
// その位置にある木・岩・壁（なければ 0）
function obstacleAt(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return false;
  const o = obst[ty][tx]; if (!o) return false;
  const b = OB_BOX[o], lx = px - tx * TILE, ly = py - ty * TILE;
  return lx >= b[0] && lx < b[2] && ly >= b[1] && ly < b[3];
}
// その位置が陸で、木や岩がないか
function walkable(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  return tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H && land[ty][tx] && !obstacleAt(px, py);
}
function canStand(x, y) {   // small box around the feet
  return walkable(x - 5, y) && walkable(x + 5, y) && walkable(x - 5, y - 4) && walkable(x + 5, y - 4);
}
