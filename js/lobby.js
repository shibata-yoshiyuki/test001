// ================================================================================================
// js/lobby.js — 最初の画面（ロビー：部屋を作る／入る）、キャラとなまえ、ゲームを始める・部屋を出る、参加者一覧
// the lobby, your character and name, create / join a room, entering and leaving play, fullscreen, the player list
// (loaded 7/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   createRoom() / joinRoom() … 部屋を作る（親）・部屋コードで入る（子）。通信は PeerJS
//   setName() / pickChar() … なまえとキャラ（ブラウザに覚える）
//   enterPlay() / endRoom() / leaveButton() … ゲームの画面に入る・部屋を終える（親は2回押し）
//   debugOpts() / applyDebug() … debug.html で選んだ始め方を読む
//   renderList() … 左上の参加者一覧
//   ICE_URL … 中継サーバー（Cloudflare TURN）の Worker の URL。空なら使わない
// ================================================================================================

// ---- 画面の切りかえ・キャラ・なまえ ------------------------------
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
  const cr = coopRec(), cb = cr.best, cl = document.createElement('span'); cl.style.display = 'block';
  cl.append('協力の記録：' + (cb >= COOP_TOP ? 'クリア！' + (cr.time ? '（最速 ' + mmss(cr.time) + '）' : '') : cb ? '最高 ' + cb + '/' + COOP_TOP + 'つ目の島' : 'なし'));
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
  if (m === 'coop') { coopApplyDebug(D); return; }   // co-op: start from a floor / with every treasure (coop.js)
  if (m !== 'story' || !D.start || !SCENES[D.start] || D.start === curScene) return;
  setTimeout(() => {
    if (!peer || screen !== 'play') return;   // (left already)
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
    if (m !== 'story') setIsle([...ISLE_SIZES[0], 'grass']);   // (made again for the number of players, at random, when the game starts)
    loadScene(m === 'story' ? START_SC : 'island');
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
        if (mode !== 'story') setIsle(d.isl);   // (the island of the battle / of co-op now)
        loadScene(d.sc || 'island');
        me.x = d.x; me.y = d.y; me.dir = mode === 'story' ? 'up' : 'down'; lastHostMsg = performance.now();
        setRelic(mode === 'story' ? ownedRelics()[0] || '' : '');
        if (d.wait) { waitPs = d.ps || []; enterWait(); } else enterPlay();   // the game has not started yet: the waiting room
        return;
      }
      if (d.t === 'ping') { lastHostMsg = performance.now(); return; }   // the waiting room: the host is still here
      if (d.t === 'bye') { endRoom('親が部屋を終えたため、部屋が終了しました。', true); return; }
      if (d.t === 'room') { lastHostMsg = performance.now(); waitPs = d.ps || []; if (screen === 'wait') renderWait(); return; }   // who is in the waiting room
      if (d.t === 'start') {
        lastHostMsg = performance.now();
        if (screen === 'wait') {
          if (mode !== 'story' && d.isl) { setIsle(d.isl); loadScene('island'); me.x = +d.x || me.x; me.y = +d.y || me.y; }   // battle: the island made for the number of players
          enterPlay(); toast('ゲームが始まりました！'); sfx('clear');
        }
        return;
      }
      if (d.t === 'all') { lastHostMsg = performance.now(); applyAll(d.ps); if (d.en) applyEnemies(d.en); if (d.g) updateGameUI(d.g); if (d.pk) applyPickups(d.pk); }
      else if (d.t === 'shot') addShot(d, true);
      else if (d.t === 'atk') attackFx(d);
      else if (d.t === 'pick') onPick(d);
      else if (d.t === 'prel') onPickedRelics(d);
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
      else if (d.t === 'cstage') onCoopStage(d);
    });
    conn.on('close', () => { if (hostConn === conn) endRoom('親が部屋を閉じたため、部屋が終了しました。'); });
  });
  p.on('error', err => {
    if (peer === p) { console.warn('peer error (still in room)', err.type); return; }  // in room: the host timeout decides
    clearTimeout(giveUp); clearTimeout(slowMsg); p.destroy(); busy(false); lobbyMsg(errorText(err.type), true);
  });
}

// ---- ゲームを始める・やめる --------------------------------------
// ゲーム画面に切りかえる
function enterPlay() {
  busy(false); resetListMarks();
  $('room-code').textContent = roomCode;
  $('copy-msg').textContent = '';
  toast(isHost ? 'あとから入る人には、この部屋コードか招待リンクを送ってください。（スマホの親は、送ったらすぐこの画面に戻ってください）' : '部屋に入りました。');
  if (isHost || mode === 'coop') updateGameUI(isHost ? gameOutFor(curScene) : { m: mode, ph: 'idle', t: 0, left: 0 });   // (a battle guest waits for the host's first info: the number to win and the island)
  history.replaceState(null, '', '?room=' + roomCode);
  renderList();
  show('play');
  document.body.style.overflow = 'hidden'; document.documentElement.style.overflow = 'hidden'; window.scrollTo(0, 0);
  zoomAt = null; fitPlay();   // (a new game: choose the zoom again)
}
// 部屋を出る（ロビーに戻る）
function endRoom(msg, over) {        // over: the host closed the room (no going back in)
  const toWait = msg === '-'; if (toWait) msg = ''; else if (rewait) leaveRewait();   // ('-': going to the waiting room, backToWait)
  const wasGuest = !!peer && !isHost && roomCode;   // (a guest who lost the room: offer to go back in)
  if (isHost) { for (const rec of conns.values()) if (rec.conn.open) try { rec.conn.send({ t: 'bye' }); } catch (e) {} }   // tell everyone at once
  else if (hostConn && hostConn.open && !msg && !toWait) { try { hostConn.send({ t: 'bye' }); } catch (e) {} }   // a guest leaving on purpose: tell the host at once
  if (msg && wasGuest && !over) { $('code-in').value = roomCode; msg += ' 部屋が続いていれば、「入る」を押すと5分以内なら前の続きから遊べます。'; }
  DEBUG = {}; roomBits = 0; clearTimeout(pvp.endTimer); me.prel = new Set(); roomStarted = false; waitPs = []; gone.clear();
  $('theend').hidden = true; delete $('theend').dataset.pvp;
  const p = peer;
  peer = null; hostConn = null; isHost = false;
  conns.clear(); others = new Map(); me.held.clear(); stick = null; ptr = null;
  shots.clear(); sparks = []; stats.clear(); atkHeld = false;
  enemies = new Map(); bossFx = []; game.queue = []; game.phase = 'wait'; lastUI = ''; banner(''); $('mode-chip').textContent = '';
  Object.assign(me, { relic: '', chargeAt: 0, life: LIFE_MAX, lm: LIFE_MAX, down: false, inv: false, ko: 0, w: charWeapon(me.c), fastUntil: 0, bu: {}, sd: 0, revAt: 0, revTotal: 0 });
  fx = []; pickups.clear();
  dlgQueue = []; if (dlgTyping) clearInterval(dlgTyping); dlgTyping = 0; clearTimeout(dlgAuto); dlgOpen = false; $('dialog').hidden = true; $('swap').hidden = true; $('cbook').hidden = true; $('cbook-panel').hidden = true; $('mapbtn').hidden = true; $('mini').hidden = true;
  storyPh = ''; roomInfo.clear(); resetListMarks(); renderSaveInfo(); $('bossbar').hidden = true; $('boss-rage').textContent = ''; lastBossKey = '';
  if (p) setTimeout(() => { try { p.destroy(); } catch (e) {} }, 300);   // (a moment for 'bye' to go out)
  history.replaceState(null, '', location.pathname);
  document.body.style.overflow = ''; document.documentElement.style.overflow = ''; fitPlay();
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
// 全画面は「全画面」ボタンで切りかえるときだけ（自動ではしない。2026-12-07a）
const fsBtn = $('fs');
if (!document.documentElement.requestFullscreen) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => toast('このブラウザでは全画面にできません。'));
});
document.addEventListener('fullscreenchange', () => {
  fsBtn.textContent = document.fullscreenElement ? '全画面を解除' : '全画面';
  setTimeout(fitSoon, 50);
});
// 遊ぶ画面を「いま見えている所」（visualViewport）にぴったり合わせる。ブラウザのバーが出たり消えたりしても、上と下の表示が切れない
// iPad の Safari は「拡大させない」の設定を無視する。2本指の拡大は core.js で止めているが、それでも拡大されてしまったら元の大きさに戻す（2026-12-07a）
let unzoomAt = -1e9;
function unzoom() {
  const m = document.querySelector('meta[name=viewport]'); if (!m) return;
  const c = m.content; m.content = c.replace(/maximum-scale=[\d.]+/, 'maximum-scale=1.01');   // (changing it makes Safari go back to 1)
  setTimeout(() => { m.content = c; }, 50);
}
function fitPlay() {
  const vv = window.visualViewport, s = $('play').style;
  if (vv && screen === 'play' && vv.scale > 1.01 && performance.now() - unzoomAt > 1000) {   // (at most once a second; if it stays, still fit what is seen)
    unzoomAt = performance.now(); sizeLog('拡大を戻す'); unzoom(); setTimeout(fitSoon, 100);
  }
  const reset = () => { s.top = s.left = s.width = s.height = s.right = s.bottom = ''; };
  if (!vv || screen !== 'play') reset();
  else if (Math.abs(vv.height - innerHeight) < 2 && Math.abs(vv.width - innerWidth) < 2 && !vv.offsetTop && !vv.offsetLeft) reset();   // the same as the window
  else Object.assign(s, { top: Math.round(vv.offsetTop) + 'px', left: Math.round(vv.offsetLeft) + 'px', width: Math.round(vv.width) + 'px', height: Math.round(vv.height) + 'px', right: 'auto', bottom: 'auto' });
  if (screen === 'play') resize();
}
// (the browser sends many of these while its bars move or it goes full screen: follow only once it has settled, 0.2 s with no change.
//  The sizes in between are not drawn: no jumping about while full screen opens or a bar slides)
let fitTimer = 0;
const fitSoon = () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitPlay, 200); };
if (window.visualViewport) { visualViewport.addEventListener('resize', fitSoon); visualViewport.addEventListener('scroll', fitSoon); }
addEventListener('orientationchange', () => setTimeout(fitPlay, 300));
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
    disarm();
    if (id === 'leave' && !isHost && screen === 'play' && roomCode) { backToWait(); return; }   // a guest: to the waiting room (choose again, then back in)
    endRoom('');
  });
  return disarm;
}
// 子：ゲーム中の「退出」は待機部屋へ（2026-12-06b）。部屋からはいったん出て（親は5分おぼえている）、キャラ・なまえを選び直し、
// 「入室（続きから）」でまた入る（入り直しと同じ：撃破数・秘宝・場所はもどる。ライフは新しいキャラのもの）。「ロビーへ」でやめる
let rewait = null;
function backToWait() {
  const code = roomCode, md = mode;
  if (hostConn && hostConn.open) { try { hostConn.send({ t: 'bye', cc: 1 }); } catch (e) {} }   // (the host: "changing character")
  endRoom('-');                        // (not a real message: no lobby text, and no 'bye' a second time)
  rewait = { code, mode: md }; mode = md; roomCode = code;
  $('wait-code').textContent = code;
  $('wait-mode').textContent = 'モード：' + MODE_LABEL().replace(/　マップ：.*$/, '');
  $('wait-start').hidden = false; $('wait-start').textContent = '入室（続きから）'; $('wait-ready').hidden = true;
  $('wait-leave').textContent = 'ロビーへ';
  $('wait-chars').hidden = false; $('wait-char').setAttribute('aria-expanded', 'true');
  $('nick').value = me.nm; waitPs = []; $('wait').classList.add('rewait');
  $('wait-msg').textContent = 'ゲームは続いています。キャラやなまえを選び直して「入室（続きから）」を押すと、もどれます（5分以内なら、撃破数・秘宝・場所はそのまま。ライフは新しいキャラのもの）。';
  history.replaceState(null, '', '?room=' + code);
  renderWait(); show('wait');
}
function leaveRewait() {             // (going back in, or to the lobby)
  rewait = null; $('wait').classList.remove('rewait'); $('wait-leave').textContent = '部屋を出る';
}
const leaveDisarm = [leaveButton('leave'), leaveButton('wait-leave')];
// 親が仲間のいる部屋のページを閉じる・再読み込みするときは、ブラウザの確認を出す
addEventListener('beforeunload', e => { if (isHost && peer && conns.size) { e.preventDefault(); e.returnValue = ''; } });
// 右下の「音」：あり → 効果音だけ → なし（ブラウザに覚える）
{ const b = $('snd'), label = () => { b.textContent = SOUND_LABEL[soundMode]; };
  label(); b.addEventListener('click', () => { setSoundMode(SOUND_MODES[(SOUND_MODES.indexOf(soundMode) + 1) % SOUND_MODES.length]); label(); sfx('swap'); }); }
addEventListener('pagehide', () => { if (peer) try { peer.destroy(); } catch (e) {} });
// 招待リンクをコピー（ゲーム中の上の表示と、待機部屋のボタン）
function copyInvite() {
  const url = location.origin + location.pathname + '?room=' + roomCode;
  const tell = t => { if (screen === 'wait') $('wait-msg').textContent = t; else toast(t); };
  const done = () => { $('copy-msg').textContent = ''; tell('招待リンクをコピーしました：' + url); };
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, () => tell(url));
  else tell(url);
}
$('copy').addEventListener('click', copyInvite);
// 左上の参加者一覧（ライフ・撃破数・居場所）
// 入った・抜けたの目印：ゲーム中にだれかが入る・もどると、一覧のその行が5秒光って「入った！」「もどった！」。
// 抜けた人は5秒だけ灰色の行で「抜けました」と残る（部屋に入った直後の一覧には付けない）
const LIST_MARK_MS = 5000;
let listKnown = null;                   // slot -> { c, nm } of the last list (null: not drawn yet in this room)
const listMarks = new Map();            // slot -> { kind: 'in' | 'back' | 'out', until, p }
let listMarkTimer = 0, listQuietUntil = 0;   // (just entered: the first lists only learn who is here)
function markListChanges(all, now) {
  const cur = new Map(all.map(p => [p.slot, { c: p.c, nm: p.nm || '' }]));
  if (listKnown && screen === 'play' && now >= listQuietUntil) {
    for (const [sl, q] of cur) if (!listKnown.has(sl) && sl !== me.slot) {
      const was = listMarks.get(sl);
      const back = was && was.kind === 'out' && was.p.c === q.c && (was.p.nm || '') === q.nm;
      listMarks.set(sl, { kind: back ? 'back' : 'in', until: now + LIST_MARK_MS });
    }
    for (const [sl, q] of listKnown) if (!cur.has(sl)) listMarks.set(sl, { kind: 'out', until: now + LIST_MARK_MS, p: { slot: sl, ...q } });
  }
  listKnown = cur;
  for (const [sl, m] of listMarks) if (m.until <= now || (m.kind === 'out' && cur.has(sl))) listMarks.delete(sl);
  clearTimeout(listMarkTimer);
  if (listMarks.size) listMarkTimer = setTimeout(renderList, Math.max(50, Math.min(...[...listMarks.values()].map(m => m.until)) - now + 20));
}
function resetListMarks() { listKnown = null; listMarks.clear(); clearTimeout(listMarkTimer); listQuietUntil = performance.now() + 2000; }
function renderList() {
  const all = [{ slot: me.slot, c: me.c, nm: me.nm, you: true, life: me.life, lm: me.lm, down: me.down, ko: me.ko }, ...[...others.values()]].sort((a, b) => a.slot - b.slot);
  $('count').textContent = all.length + ' / ' + MAX;
  markListChanges(all, performance.now());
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
    const mk = listMarks.get(p.slot);
    if (mk && mk.kind !== 'out') {   // (the list is drawn again often: keep the glow going from where it was)
      li.className = 'joined'; li.style.animationDelay = Math.round(mk.until - LIST_MARK_MS - performance.now()) + 'ms';
      li.append(span('ptag', mk.kind === 'back' ? 'もどった！' : '入った！'));
    }
    return li;
  }), ...[...listMarks.entries()].filter(([, m]) => m.kind === 'out').map(([sl, m]) => {   // just left: a grey line for a moment
    const li = document.createElement('li'); li.className = 'left';
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = SLOT_COLORS[sl - 1];
    const t = document.createElement('span'); t.className = 'pn'; t.textContent = '　' + nameOf(m.p);
    const tag = document.createElement('span'); tag.className = 'ptag'; tag.textContent = '抜けました';
    li.append(dot, 'P' + sl, t, tag); return li;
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
