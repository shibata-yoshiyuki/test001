// ================================================================================================
// js/lobby.js — 最初の画面（キャラ選び・部屋を作る／入る）と部屋を出るまで
// character select, create / join a room, entering and leaving play, fullscreen, the player list
// (loaded 7/14: may use anything from the files loaded before it)
// ================================================================================================

// ---- 画面の切りかえとキャラ選び ----------------------------------
// 画面の切りかえ（ロビー／待機部屋／ゲーム）
function show(name) {
  screen = name;
  $('lobby').hidden = name !== 'lobby';
  $('wait').hidden = name !== 'wait';
  $('play').hidden = name !== 'play';
}
// ロビーのお知らせ文
function lobbyMsg(text, err) { const el = $('lobby-msg'); el.textContent = text; el.classList.toggle('err', !!err); }
// キャラ：前に使ったキャラ（はじめてならランダム）。待機部屋で選び直す
function pickChar(i) {
  me.c = Math.min(CHARS.length - 1, Math.max(0, i | 0)); me.w = charWeapon(me.c);
  try { localStorage.setItem('chara', String(me.c)); } catch (e) {}
}
{ let c = null; try { c = localStorage.getItem('chara'); } catch (e) {} pickChar(c !== null && CHARS[+c] ? +c : Math.floor(Math.random() * CHARS.length)); }
// なまえ：ブラウザに覚える（8文字まで）。はじめてならランダムな名前。待機部屋で変える
const NAME_A = ['げんきな', 'しずかな', 'まじめな', 'ねむい', 'はやい', 'つよい', 'ちいさな', 'ふしぎな', 'のんきな', 'かしこい', 'ゆうかんな', 'あかるい'];
const NAME_B = ['ネコ', 'イヌ', 'タヌキ', 'キツネ', 'ウサギ', 'クマ', 'リス', 'ペンギン', 'カメ', 'トリ', 'カエル', 'パンダ'];
function randomName() { for (;;) { const n = pickOne(NAME_A) + pickOne(NAME_B); if ([...n].length <= NAME_MAX && n !== me.nm) return n; } }
function setName(n) {
  me.nm = cleanName(n);
  try { localStorage.setItem(NAME_KEY, me.nm); } catch (e) {}
  if (screen !== 'wait' || roomStarted) return;
  if (isHost) { const st = stats.get(1); if (st) st.nm = me.nm; sendRoom(); }
  else if (hostConn && hostConn.open) { const mine = waitPs.find(p => p[0] === me.slot); if (mine) mine[2] = me.nm; hostConn.send({ t: 'wname', nm: me.nm }); renderWait(); }
}
{ let n = ''; try { n = localStorage.getItem(NAME_KEY); } catch (e) {} if (n === null || n === undefined) setName(randomName()); else me.nm = cleanName(n); }
$('nick').addEventListener('input', () => setName($('nick').value));
$('nick').addEventListener('change', () => { $('nick').value = me.nm; });
$('nick-dice').addEventListener('click', () => { setName(randomName()); $('nick').value = me.nm; });
// 招待リンク（?room=1234）で開いたときは、部屋コードを入れておく
{ const q = new URLSearchParams(location.search).get('room'); if (q) { $('code-in').value = q.replace(/\D/g, '').slice(0, 4); setTimeout(() => $('join').focus(), 0); } }

// ---- 部屋を作る・入る --------------------------------------------
// 4けたの部屋番号
function randomCode() { let s = ''; for (let i = 0; i < 4; i++) s += pickOne(CODE_CHARS); return s; }
// 部屋づくり中はボタンを押せなくする
function busy(b) { for (const id of ['create', 'create-coop', 'create-story', 'join']) $(id).disabled = b; }
// 通信エラーをわかりやすい日本語に
function errorText(type) {
  return ({
    'peer-unavailable': 'その部屋コードの部屋が見つかりません。コードが合っているか、部屋の親がゲーム画面を開いたままか（別のアプリに切り替えると部屋が見えなくなることがあります）を確認してください。',
    'network': '通信サーバーにつながりません。ネットワークを確認してもう一度試してください。',
    'server-error': '通信サーバーでエラーが起きました。少し待ってからもう一度試してください。',
    'browser-incompatible': 'このブラウザは対応していません。Chrome・Safari・Edgeの最新版で開いてください。',
  })[type] || '接続できませんでした（' + type + '）。もう一度試してください。';
}
$('create').addEventListener('click', () => withIce(() => createRoom(0, 'pvp')));
$('create-coop').addEventListener('click', () => withIce(() => createRoom(0, 'coop')));
$('create-story').addEventListener('click', () => withIce(() => createRoom(0, 'story')));

// ---- 通信の中継（Cloudflare の TURN） ------------------------------
// スマホの回線や会社・学校の回線では、ブラウザ同士が直接つながれないことがある。そのときは Cloudflare の中継サーバー（TURN）を通す。
// 中継の鍵はページに置けないので、鍵を持つ小さなサーバー（worker/ice-worker.js）から、数時間だけ使える合言葉をもらう。
// ICE_URL が空、または合言葉をもらえないときは、今までどおり PeerJS のふだんの設定（PeerJS が用意している海外の中継つき）で続ける
const ICE_URL = window.ICE_TEST_URL || '';   // ← Worker の URL（例 https://dotwalk-ice.xxx.workers.dev/ice）
let iceServers = null, iceAt = 0, iceTry = null;
function iceOk() { return !!iceServers && Date.now() - iceAt < 3600 * 1000; }   // the pass words are good for 6 hours: ask again after 1
function loadIce() {
  if (!ICE_URL || iceOk()) return Promise.resolve();
  if (iceTry) return iceTry;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const stop = setTimeout(() => ctl && ctl.abort(), 4000);
  iceTry = fetch(ICE_URL, { cache: 'no-store', signal: ctl && ctl.signal }).then(r => r.ok ? r.json() : null).then(j => {
    const list = j && Array.isArray(j.iceServers) ? j.iceServers : null;
    if (list && list.some(s => s && s.credential)) { iceServers = list; iceAt = Date.now(); }
  }).catch(() => {}).finally(() => { clearTimeout(stop); iceTry = null; showRelay(); });
  return iceTry;
}
// Peer に渡す設定（Cloudflare の合言葉があればそれを使う。なければ PeerJS のふだんの設定のまま）
function peerOpts() { return iceOk() ? { config: { iceServers } } : {}; }
// 合言葉をもらってから部屋を作る・入る（もらえなくても4秒で先へ進む）
function withIce(fn) {
  if (!ICE_URL || iceOk()) { fn(); return; }
  busy(true); lobbyMsg('通信の準備をしています…');
  loadIce().then(() => { busy(false); fn(); });
}
// ロビーの下に、中継が使えるかを小さく出す
function showRelay() { const el = $('relay'); if (el) el.textContent = !ICE_URL ? '' : iceOk() ? '通信：中継サーバーあり（つながりにくい回線でも入れます）' : '通信：中継サーバーに届かないため、ふだんの方法でつなぎます（つながりにくい回線では入れないことがあります）'; }
loadIce();   // ask early, so that pressing a button does not wait
// ロビーに出すストーリーの進み具合と「記録を消す」
function renderSaveInfo() {
  const el = $('story-save'); if (!el) return;
  el.replaceChildren();
  let v = null; try { v = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) {}
  const c = v ? v.cleared | 0 : 0;
  const line = document.createElement('span'); line.style.display = 'block';
  const cb = coopBest(), cl = document.createElement('span'); cl.style.display = 'block';
  cl.append('協力の記録：' + (cb >= COOP_TOP ? COOP_TOP + '階クリア！' : cb ? '最高 ' + cb + '階' : 'なし'));
  if (cb) cl.append('　', eraseButton(() => { try { localStorage.removeItem(COOP_KEY); } catch (e) {} }));
  line.append('ストーリーの記録：' + (!v || (!c && !v.talked) ? 'なし' : c & 32 ? '魔王を倒した！' : c & 1 ? '序章クリア' + (relicCount(c) ? '・秘宝 ' + relicCount(c) + '/4' : '') : '冒険中') + '　');
  if (v) line.append(eraseButton(() => { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} save = loadSave(); }));
  el.append(line, cl);
}
// 「記録を消す」ボタン（まちがえて消さないよう、4秒以内にもう一度押したら消す）
function eraseButton(erase) {
  const b = document.createElement('button'); b.className = 'link'; b.textContent = '記録を消す';
  let armed = 0;
  b.addEventListener('click', () => {
    if (!armed) { armed = setTimeout(() => { armed = 0; b.textContent = '記録を消す'; }, 4000); b.textContent = '本当に消す？（もう一度押す）'; return; }
    clearTimeout(armed); erase(); renderSaveInfo();
  });
  return b;
}
// ---- デバッグページ（debug.html）からの指定 ---------------------------
// sessionStorage の dotwalk_debug：{ start: 始める場所, god: 無敵 }。このタブで部屋を作ったときだけ使う
function debugOpts() { try { return JSON.parse(sessionStorage.getItem('dotwalk_debug') || 'null') || {}; } catch (e) { return {}; } }
let DEBUG = {};                         // what debug.html asked for, read when this tab makes a room
function applyDebug(m) {
  const D = DEBUG = debugOpts();
  if (D.god) toast('デバッグ：無敵');
  if (m === 'coop') {                   // co-op: start from a floor / with every treasure
    const A = areaOf(coopSc), f = Math.max(1, Math.min(COOP_TOP, D.coopFloor | 0));
    A.startFloor = f; A.debug = f > 1 || !!D.coopRelics;
    if (D.coopRelics) for (const [sl] of stats) debugGiveRelics(sl);
    if (A.debug) toast('デバッグ：' + (PLACE_NAME[coopSc] || coopSc) + ' ' + f + '階から' + (D.coopRelics ? '・秘宝を全部持って' : '') + '（記録には残しません）');
    return;
  }
  if (m !== 'story' || !D.start || !SCENES[D.start] || D.start === curScene) return;
  setTimeout(() => {
    dlgQueue = []; for (let i = 0; i < 12 && dlgOpen; i++) nextLine();
    if (!save.talked) { save.talked = true; writeSave(); }
    goTo(D.start, START_SC);
    toast('デバッグ：' + (PLACE_NAME[D.start] || D.start) + 'から開始');
  }, 500);
}
// 部屋を作る（自分が親）。mode: pvp=対戦 / coop=協力 / story=ストーリー
function createRoom(tries, m) {
  save = loadSave();                    // (read again: another tab, e.g. debug.html, may have changed it)
  busy(true); lobbyMsg('部屋を作っています…');
  const code = randomCode();
  const p = new Peer(ID_PREFIX + code, peerOpts());
  p.on('open', () => {
    peer = p; isHost = true; roomCode = code; me.slot = 1;
    stats.clear(); stats.set(1, freshStat());
    mode = m;
    for (const k in AREAS) delete AREAS[k];
    roomInfo.clear(); if (m === 'story') for (const k of save.info) roomInfo.add(k);
    if (m === 'coop') { const D = debugOpts(); coopSc = TOWERS[D.coopTower] ? D.coopTower : pickOne(['skyT', 'underT']); }   // co-op: the tower or the labyrinth, at random (debug.html may choose)
    loadScene(m === 'story' ? START_SC : m === 'coop' ? coopSc : 'island');
    const sp = spawnPoint(1); me.x = sp.x; me.y = sp.y; me.dir = m === 'story' ? 'up' : 'down';   // story: looking at the king
    stats.get(1).sc = curScene;
    setupStat(stats.get(1), me.c, save.gear); stats.get(1).nm = me.nm || '';
    if (m === 'story') { const st = stats.get(1); st.cleared = st.own = save.cleared; }
    setRelic(m === 'story' ? ownedRelics()[0] || '' : '');   // your first treasure goes on your weapon
    resetGame();
    p.on('connection', onHostConnection);
    roomStarted = false; enterWait();     // everybody gathers in the waiting room first; 入室 starts the game
  });
  p.on('error', err => {
    if (err.type === 'unavailable-id' && tries < 8) { p.destroy(); createRoom(tries + 1, m); return; }
    if (peer === p) { console.warn('peer error (room kept)', err.type); return; }   // already hosting: keep the room, 'disconnected' reconnects
    p.destroy(); busy(false); lobbyMsg(errorText(err.type), true);
  });
  p.on('disconnected', () => { if (peer === p) p.reconnect(); });
}
$('join').addEventListener('click', () => withIce(joinRoom));
$('code-in').addEventListener('keydown', e => { if (e.key === 'Enter') withIce(joinRoom); });
// 部屋番号で部屋に入る（子）。親からのメッセージを受け取る処理もここ
// ストーリーの自分の記録（部屋に入るときに親に送る：クリアした章・聞いた話・寄り道のごほうび）
function svOf() { return { c: save.cleared | 0, info: save.info.slice(), g: { heart: !!save.gear.heart, shoes: !!save.gear.shoes, might: !!save.gear.might } }; }
// このタブの目印（入り直したときに、同じ人だと分かるように。再読み込みしても同じ・別のタブでは別）
function myPid() {
  try { let p = sessionStorage.getItem('dotwalk_pid'); if (!p) { p = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4); sessionStorage.setItem('dotwalk_pid', p); } return p; }
  catch (e) { return ''; }
}
function joinRoom() {
  save = loadSave();
  const code = $('code-in').value.replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
  if (!/^\d{4}$/.test(code)) { lobbyMsg('部屋コードは4桁の数字です。', true); return; }
  busy(true); lobbyMsg('通信サーバーにつないでいます…');
  const p = new Peer(undefined, peerOpts());
  let giveUp = 0, slowMsg = 0;
  p.on('open', () => {
    lobbyMsg('部屋の親につないでいます…');
    const conn = p.connect(ID_PREFIX + code, { reliable: true, metadata: { c: me.c, nm: me.nm || '', pid: myPid(), v: VERSION, sv: svOf(), info: save.info.slice() } });
    slowMsg = setTimeout(() => { if (!hostConn) lobbyMsg('部屋の親につないでいます…（時間がかかっています。親の画面が開いたままか確認してください）'); }, 8000);
    giveUp = setTimeout(() => {
      if (hostConn) return;
      p.destroy(); busy(false);
      lobbyMsg('部屋に入れませんでした。①部屋の親がゲーム画面を開いたままか（別のアプリに切り替えていないか）②部屋コードが合っているか を確認して、もう一度「入る」を押してください。', true);
    }, JOIN_TIMEOUT_MS);
    conn.on('open', () => lobbyMsg('部屋の親とつながりました。準備中…'));
    conn.on('data', d => {
      if (d.sc && hostConn === conn && ['shot', 'atk', 'pick', 'ehit', 'hit', 'bfx', 'respawn', 'heal'].includes(d.t) && d.sc !== curScene) return;   // news from another place
      if (d.t === 'full') { clearTimeout(giveUp); clearTimeout(slowMsg); p.destroy(); busy(false); lobbyMsg('この部屋は満員です（最大10人）。', true); return; }
      if (d.t === 'version') {
        clearTimeout(giveUp); clearTimeout(slowMsg); p.destroy(); busy(false);
        lobbyMsg('部屋の親とページの版が違います（親：' + d.v + '／あなた：' + VERSION + '）。親もあなたも、ページを再読み込みしてから入り直してください。', true); return;
      }
      if (d.t === 'welcome') {
        clearTimeout(giveUp); clearTimeout(slowMsg);
        peer = p; isHost = false; roomCode = code; hostConn = conn; me.slot = d.slot; mode = ['coop', 'story'].includes(d.mode) ? d.mode : 'pvp';
        if (mode === 'coop' && TOWERS[d.sc]) coopSc = d.sc;
        loadScene(d.sc || 'island');
        me.x = d.x; me.y = d.y; me.dir = mode === 'story' ? 'up' : 'down'; lastHostMsg = performance.now();
        setRelic(mode === 'story' ? ownedRelics()[0] || '' : '');
        if (d.wait) { waitPs = d.ps || []; enterWait(); } else enterPlay();   // the game has not started yet: the waiting room
        return;
      }
      if (d.t === 'ping') { lastHostMsg = performance.now(); return; }   // the waiting room: the host is still here
      if (d.t === 'bye') { endRoom('親が部屋を終えたため、部屋が終了しました。', true); return; }
      if (d.t === 'room') { lastHostMsg = performance.now(); waitPs = d.ps || []; if (screen === 'wait') renderWait(); return; }   // who is in the waiting room
      if (d.t === 'start') { lastHostMsg = performance.now(); if (screen === 'wait') { enterPlay(); toast('ゲームが始まりました！'); sfx('clear'); } return; }
      if (d.t === 'all') { lastHostMsg = performance.now(); applyAll(d.ps); if (d.en) applyEnemies(d.en); if (d.g) updateGameUI(d.g); if (d.pk) applyPickups(d.pk); }
      else if (d.t === 'shot') addShot(d, true);
      else if (d.t === 'atk') attackFx(d);
      else if (d.t === 'pick') onPick(d);
      else if (d.t === 'prel') onPvpRelics(d);
      else if (d.t === 'pvpend') onPvpEnd(d);
      else if (d.t === 'ehit') onEhit(d);
      else if (d.t === 'hit') onHit(d);
      else if (d.t === 'respawn') onRespawn(d);
      else if (d.t === 'bfx') onBossFx(d);
      else if (d.t === 'heal') onHealFx(d);
      else if (d.t === 'sclear') onStoryClear(d);
      else if (d.t === 'rshare') onRelicShare(d);
      else if (d.t === 'note') toast(String(d.text));
      else if (d.t === 'warp') onWarp(d);
      else if (d.t === 'info') onInfo(d);
      else if (d.t === 'tfloor') onTowerFloor(d);
    });
    conn.on('close', () => { if (hostConn === conn) endRoom('親が部屋を閉じたため、部屋が終了しました。'); });
  });
  p.on('error', err => {
    if (peer === p) { console.warn('peer error (still in room)', err.type); return; }  // in room: the host timeout decides
    clearTimeout(giveUp); clearTimeout(slowMsg); p.destroy(); busy(false); lobbyMsg(errorText(err.type), true);
  });
}

// ---- 待機部屋 ------------------------------------------------------
// 部屋を作ったら（入ったら）まず待機部屋。親が「入室」を押すと全員のゲームが始まる。始まったあとに入った人は待機部屋を通らずにゲームへ
let roomStarted = false, waitPs = [];
const MODE_LABEL = () => mode === 'story' ? 'ストーリー（四つの秘宝）' : mode === 'coop' ? '協力（塔・迷宮チャレンジ）' : '対戦（先に' + (screen === 'wait' || !roomStarted ? pvpGoal(Math.max(1, waitPs.length)) : PVP_WIN) + '回倒したら勝ち。人数で変わります）';
// 親：待機部屋にいる人の一覧 [P番号, キャラ, ニックネーム, 準備OK（1/0。親はいつも1）]
function waitRoster() { return [[me.slot, me.c, me.nm || '', 1], ...[...conns.values()].map(r => { const st = stats.get(r.slot) || {}; return [r.slot, st.c | 0, st.nm || '', r.ready ? 1 : 0]; })].sort((a, b) => a[0] - b[0]); }
// まだ「準備OK」を押していない子（P番号）
const notReady = () => waitPs.filter(p => p[0] !== 1 && !p[3]).map(p => p[0]);
// 親：待機部屋の一覧をみんなに配る（だれかが入った・出たとき）
function sendRoom() {
  if (!isHost || roomStarted) return;
  waitPs = waitRoster(); renderWait();
  for (const rec of conns.values()) if (rec.conn.open) rec.conn.send({ t: 'room', ps: waitPs });
}
function enterWait() {
  busy(false);
  if (isHost) waitPs = waitRoster();
  $('wait-code').textContent = roomCode;
  $('wait-mode').textContent = 'モード：' + MODE_LABEL();
  $('wait-start').hidden = !isHost; $('wait-ready').hidden = isHost;
  $('wait-chars').hidden = false; $('wait-char').setAttribute('aria-expanded', 'true'); disarmStart();   // (choose your character here: open at first)
  $('nick').value = me.nm; leaveDisarm.forEach(f => f());
  $('wait-msg').textContent = isHost
    ? '部屋コードか招待リンクを仲間に送り、そろったら「入室」。親はこの画面を開いたままにしてください。'
    : '親が「入室」を押すとゲームが始まります。少し待ってください。';
  history.replaceState(null, '', '?room=' + roomCode);
  renderWait();
  show('wait');
}
// 待機部屋の一覧を描く（キャラの絵は render.js の frame で動かす）
let waitCtx = [];
function renderWait() {
  const ul = $('wait-list'); waitCtx = [];
  $('wait-mode').textContent = 'モード：' + MODE_LABEL();   // (battle: the number to win depends on how many are here)
  $('wait-count').textContent = '参加者 ' + waitPs.length + ' / ' + MAX + '人';
  ul.replaceChildren(...waitPs.map(([sl, c, nm, rd]) => {
    const li = document.createElement('li'); if (sl === me.slot) li.className = 'you';
    const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; waitCtx.push([g, c | 0]);
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = SLOT_COLORS[sl - 1];
    const t = document.createElement('span'); t.textContent = 'P' + sl + '　' + nameOf({ c, nm }) + (nm && cleanName(nm) ? '（' + (NAMES[c] || '？') + '）' : '') + (sl === me.slot ? '（あなた）' : '') + (sl === 1 ? '・親' : '');
    const col = document.createElement('span'); col.className = 'wt'; col.append(t);
    if (sl !== 1) { const r = document.createElement('span'); r.className = 'rdy' + (rd ? ' ok' : ''); r.textContent = rd ? '準備OK' : '準備中'; col.append(r); }
    li.append(cv, dot, col);
    return li;
  }));
  const mine = waitPs.find(p => p[0] === me.slot);
  if (!isHost) { const on = !!(mine && mine[3]); $('wait-ready').setAttribute('aria-pressed', String(on)); $('wait-ready').textContent = on ? '準備OK ✓' : '準備OK'; }
  if (isHost && !startArmed) { const n = waitPs.length - 1, ok = n - notReady().length; $('wait-start').textContent = '入室（ゲームを始める）' + (n ? '　準備OK ' + ok + '/' + n : ''); }
  const mg = $('wait-me-cv').getContext('2d'); mg.imageSmoothingEnabled = false; waitCtx.push([mg, me.c]);   // you, next to the name
  renderWaitChars();
}
// 待機部屋でキャラを選び直す（「キャラを変える」で出る一覧）
function renderWaitChars() {
  const box = $('wait-chars'); if (box.hidden) { box.replaceChildren(); return; }
  box.replaceChildren(...CHARS.map((ch, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.i = String(i); if (i === me.c) b.className = 'on';
    const S = charStat(i); b.title = ch[1] + '：' + WEAPONS[S.w].name + '・ライフ ' + S.life + '・歩く速度 ' + LEVEL_NAMES[S.spd] + '・攻撃速度 ' + LEVEL_NAMES[S.atk] + (S.note ? '。' + S.note : '');
    const cv = document.createElement('canvas'); cv.width = FW; cv.height = FH;
    const g = cv.getContext('2d'); g.imageSmoothingEnabled = false; waitCtx.push([g, i]);
    const t = document.createElement('span'); t.textContent = ch[1];
    const w = document.createElement('small'); w.textContent = WEAPONS[charWeapon(i)].name + '・' + '♥'.repeat(charLife(i)); t.append(w);
    b.append(cv, t); b.addEventListener('click', () => chooseWaitChar(i)); return b;
  }));
}
function chooseWaitChar(i) {
  if (screen !== 'wait' || roomStarted) return;
  $('wait-chars').hidden = true; $('wait-char').setAttribute('aria-expanded', 'false');
  i = Math.min(CHARS.length - 1, Math.max(0, i | 0));
  const changed = i !== me.c;
  pickChar(i);
  if (isHost) { const st = stats.get(1); if (st) setupStat(st, i, save.gear); sendRoom(); }
  else if (hostConn && hostConn.open) {
    if (changed) { const mine = waitPs.find(p => p[0] === me.slot); if (mine) { mine[1] = i; mine[3] = 0; } }   // (shown at once; the host's list follows)
    hostConn.send({ t: 'wchar', c: i }); renderWait();
  } else renderWait();
}
$('wait-char').addEventListener('click', () => {
  const box = $('wait-chars'); box.hidden = !box.hidden; $('wait-char').setAttribute('aria-expanded', String(!box.hidden)); renderWait();
});
// 子：「準備OK」を押す・取り消す
$('wait-ready').addEventListener('click', () => {
  if (isHost || !hostConn || !hostConn.open || screen !== 'wait') return;
  const mine = waitPs.find(p => p[0] === me.slot); const on = !(mine && mine[3]);
  if (mine) mine[3] = on ? 1 : 0;
  hostConn.send({ t: 'ready', r: on ? 1 : 0 }); renderWait();
});
// 親：準備OKでない人がいるときは、「入室」を4秒以内にもう一度押したときだけ始める
let startArmed = 0;
function disarmStart() { clearTimeout(startArmed); startArmed = 0; }
function onStartClick() {
  const wait = notReady();
  if (wait.length && !startArmed) {
    startArmed = setTimeout(() => { startArmed = 0; renderWait(); }, 4000);
    $('wait-start').textContent = (wait.length > 3 ? 'まだ' + wait.length + '人が準備中' : 'P' + wait.join('・P') + 'がまだ準備中') + '。もう一度押すと始めます';
    return;
  }
  disarmStart(); startGame();
}
// 親：「入室」＝ゲームを始める（待っている全員も）
function startGame() {
  if (!isHost || roomStarted || screen !== 'wait') return;
  roomStarted = true; disarmStart();
  const now = performance.now();
  resetGame();
  for (const rec of conns.values()) { rec.last = now; if (rec.conn.open) rec.conn.send({ t: 'start' }); }   // (the 15-second timeout starts counting from now)
  enterPlay();
  applyDebug(mode);
}
$('wait-start').addEventListener('click', onStartClick);
$('wait-copy').addEventListener('click', copyInvite);
// ---- ゲームを始める・やめる --------------------------------------
// ゲーム画面に切りかえる
function enterPlay() {
  busy(false);
  $('room-code').textContent = roomCode;
  $('copy-msg').textContent = '';
  toast(isHost ? 'あとから入る人には、この部屋コードか招待リンクを送ってください。（スマホの親は、送ったらすぐこの画面に戻ってください）' : '部屋に入りました。');
  if (isHost || mode !== 'story') updateGameUI(isHost ? gameOutFor(curScene) : { m: mode, w: 1, ph: 'rest', t: 0, left: 0 });
  history.replaceState(null, '', '?room=' + roomCode);
  renderList();
  show('play');
  document.body.style.overflow = 'hidden';
  resize();
}
// 部屋を出る（ロビーに戻る）
function endRoom(msg, over) {        // over: the host closed the room (no going back in)
  const wasGuest = !!peer && !isHost && roomCode;   // (a guest who lost the room: offer to go back in)
  if (isHost) for (const rec of conns.values()) if (rec.conn.open) try { rec.conn.send({ t: 'bye' }); } catch (e) {}   // tell everyone at once
  if (msg && wasGuest && !over) { $('code-in').value = roomCode; msg += ' 部屋が続いていれば、「入る」を押すと5分以内なら前の続きから遊べます。'; }
  DEBUG = {}; roomBits = 0; clearTimeout(pvp.endTimer); me.prel = new Set(); roomStarted = false; waitPs = []; gone.clear();
  $('theend').hidden = true; delete $('theend').dataset.pvp;
  const p = peer;
  peer = null; hostConn = null; isHost = false;
  conns.clear(); others = new Map(); me.held.clear(); stick = null; ptr = null;
  shots.clear(); sparks = []; stats.clear(); atkHeld = false;
  enemies = new Map(); bossFx = []; game.queue = []; game.phase = 'wait'; lastUI = ''; banner(''); $('mode-chip').textContent = '';
  Object.assign(me, { relic: '', chargeAt: 0, life: LIFE_MAX, lm: LIFE_MAX, down: false, inv: false, ko: 0, w: charWeapon(me.c), fastUntil: 0 });
  fx = []; pickups.clear();
  dlgQueue = []; if (dlgTyping) clearInterval(dlgTyping); dlgTyping = 0; clearTimeout(dlgAuto); dlgOpen = false; $('dialog').hidden = true; $('swap').hidden = true; $('cbook').hidden = true; $('cbook-panel').hidden = true; $('mapbtn').hidden = true; $('mini').hidden = true;
  storyPh = ''; roomInfo.clear(); renderSaveInfo(); $('bossbar').hidden = true; $('boss-rage').textContent = ''; lastBossKey = '';
  if (p) setTimeout(() => { try { p.destroy(); } catch (e) {} }, 300);   // (a moment for 'bye' to go out)
  history.replaceState(null, '', location.pathname);
  document.body.style.overflow = '';
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  busy(false); show('lobby'); lobbyMsg(msg || '', !!msg);
}
// browser full screen (not available on iPhone; the play view already fills the window)
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if ((screen === 'play' || screen === 'wait') && peer && Date.now() - hiddenAt > 3000)
    toast(isHost ? '部屋の親が別の画面に切り替えると、全員の通信が止まります。親はこの画面を開いたままにしてください。' : '別の画面に切り替えている間、通信が止まっていました。');
});
const fsBtn = $('fs');
if (!document.documentElement.requestFullscreen) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => toast('このブラウザでは全画面にできません。'));
});
document.addEventListener('fullscreenchange', () => { fsBtn.textContent = document.fullscreenElement ? '全画面を解除' : '全画面'; setTimeout(resize, 50); });
// 部屋を出る（ゲーム中の「退出」・待機部屋の「部屋を出る」）。親が出ると部屋が終わるので、仲間がいるときは4秒以内にもう一度押したときだけ
const LEAVE_WARN = '親が抜けると部屋が終わり、仲間は全員ロビーにもどります。';
function leaveButton(id) {
  const b = $(id), label = b.textContent;
  let armed = 0;
  const disarm = () => { clearTimeout(armed); armed = 0; b.textContent = label; b.classList.remove('warn'); };
  b.addEventListener('click', () => {
    if (isHost && conns.size && !armed) {
      armed = setTimeout(disarm, 4000);
      b.textContent = 'もう一度押すと終了'; b.classList.add('warn');
      if (screen === 'play') toast(LEAVE_WARN + '（4秒以内にもう一度「退出」で終わります）');
      else $('wait-msg').textContent = LEAVE_WARN + '（4秒以内にもう一度押すと終わります）';
      sfx('swap'); return;
    }
    disarm(); endRoom('');
  });
  return disarm;
}
const leaveDisarm = [leaveButton('leave'), leaveButton('wait-leave')];
// 親が仲間のいる部屋のページを閉じる・再読み込みするときは、ブラウザの確認を出す
addEventListener('beforeunload', e => { if (isHost && peer && conns.size) { e.preventDefault(); e.returnValue = ''; } });
// 右下の「音」：あり → 効果音だけ → なし（ブラウザに覚える）
{ const b = $('snd'), show = () => { b.textContent = SOUND_LABEL[soundMode]; };
  show(); b.addEventListener('click', () => { setSoundMode(SOUND_MODES[(SOUND_MODES.indexOf(soundMode) + 1) % SOUND_MODES.length]); show(); sfx('swap'); }); }
addEventListener('pagehide', () => { if (peer) try { peer.destroy(); } catch (e) {} });
// 招待リンクをコピー（ゲーム中の上の表示と、待機部屋のボタン）
function copyInvite() {
  const url = location.origin + location.pathname + '?room=' + roomCode;
  const say = t => { if (screen === 'wait') $('wait-msg').textContent = t; else toast(t); };
  const done = () => { $('copy-msg').textContent = ''; say('招待リンクをコピーしました：' + url); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => say(url));
  else say(url);
}
$('copy').addEventListener('click', copyInvite);
// 左上の参加者一覧（ライフ・撃破数・居場所）
function renderList() {
  const all = [{ slot: me.slot, c: me.c, nm: me.nm, you: true, life: me.life, lm: me.lm, down: me.down, ko: me.ko }, ...[...others.values()]].sort((a, b) => a.slot - b.slot);
  $('count').textContent = all.length + ' / ' + MAX;
  const pl = $('plist'), many = all.length >= 5;
  pl.classList.toggle('many', many);
  if (many && !pl.dataset.autoFold && innerWidth < 760) {   // a big room on a phone: start folded (only if the player never chose)
    pl.dataset.autoFold = '1'; let saved = null; try { saved = localStorage.getItem('dotwalk_plist_fold'); } catch (e) {}
    if (saved === null) pl.classList.add('fold');
  }
  $('plist').replaceChildren(...all.map(p => {
    const li = document.createElement('li');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = SLOT_COLORS[p.slot - 1];
    const life = document.createElement('span');
    const lv = p.life === undefined ? lifeMaxOf(p) : p.life;
    life.className = 'life' + (p.down ? ' down' : '');
    life.textContent = p.down ? 'ダウン' : '♥'.repeat(lv) + '♡'.repeat(Math.max(0, lifeMaxOf(p) - lv));
    const wk = p.you ? me.w : p.w;
    const where = mode === 'story' ? '［' + (PLACE_NAME[p.you ? curScene : p.sc] || '') + '］' : '';
    const span = (cls, t) => { const s = document.createElement('span'); s.className = cls; s.textContent = t; return s; };
    // pn = name and place, px = kills, pw = weapon (phones hide the weapon; a folded list keeps only P1 ♥♥♥)
    li.append(dot, 'P' + p.slot, span('pn', '　' + nameOf(p) + (p.you ? '（あなた）' : '') + (p.slot === 1 ? '・親' : '') + where), '　', life);
    if (mode === 'pvp') li.append(span('pk', '　倒した ' + (p.ko | 0) + '／' + PVP_WIN));   // the score stays even when folded
    else if (mode === 'coop') li.append(span('px', '　撃破 ' + (p.ko | 0)));
    if (wk && wk !== 'knife' && WEAPONS[wk]) li.append(span('pw', '　' + WEAPONS[wk].name));
    return li;
  }));
}
// 参加者一覧をタップすると、たたむ（P番号とライフだけ）／ひろげる。ブラウザに覚える
{
  const KEY = 'dotwalk_plist_fold', pl = $('plist');
  try { pl.classList.toggle('fold', localStorage.getItem(KEY) === '1'); } catch (e) {}
  pl.addEventListener('click', () => { const f = pl.classList.toggle('fold'); try { localStorage.setItem(KEY, f ? '1' : '0'); } catch (e) {} });
}
// 上と下の表示の高さを CSS に教える（トースト・ボスの体力・攻撃ボタン・地図・会話の枠がその外に出る）
{
  const play = $('play'), top = document.querySelector('.hud-top'), bot = document.querySelector('.hud-bottom');
  const measure = () => { play.style.setProperty('--hudT', Math.ceil(top.getBoundingClientRect().height) + 'px'); play.style.setProperty('--hudB', Math.ceil(bot.getBoundingClientRect().height) + 'px'); };
  if (window.ResizeObserver) { const ro = new ResizeObserver(measure); ro.observe(top); ro.observe(bot); }
  addEventListener('resize', measure);
}
