// ================================================================================================
// js/wait.js — 待機部屋：部屋を作る・入るとまずここ。キャラとなまえを選び、子は「準備OK」、親が「入室」で始める
// the waiting room: who is here, choosing a character, ready, the host's start (the host's side of the messages is in net.js)
// (loaded 8/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   enterWait() / renderWait() … 待機部屋を出す・一覧を描く
//   chooseWaitChar() … キャラを選び直す（準備OKは取り消し）
//   onStartClick() / startGame() … 親の「入室」（準備中の人がいれば2回押し）→ 全員のゲームを始める
// ================================================================================================

// 部屋を作ったら（入ったら）まず待機部屋。親が「入室」を押すと全員のゲームが始まる。始まったあとに入った人は待機部屋を通らずにゲームへ
let roomStarted = false, waitPs = [];
const MODE_LABEL = () => mode === 'story' ? 'ストーリー（四つの秘宝）' : mode === 'coop' ? '協力（島めぐり：4つの島と魔王の島）' : '対戦（先に' + (screen === 'wait' || !roomStarted ? pvpGoal(Math.max(1, waitPs.length)) : PVP_WIN) + '回倒したら勝ち。人数で変わります）　マップ：？？？（始まるとわかる）';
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
    const pic = document.createElement('canvas'); pic.width = FW; pic.height = FH;
    const g = pic.getContext('2d'); g.imageSmoothingEnabled = false; waitCtx.push([g, c | 0]);
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = SLOT_COLORS[sl - 1];
    const t = document.createElement('span'); t.textContent = 'P' + sl + '　' + nameOf({ c, nm }) + (nm && cleanName(nm) ? '（' + (NAMES[c] || '？') + '）' : '') + (sl === me.slot ? '（あなた）' : '') + (sl === 1 ? '・親' : '');
    const col = document.createElement('span'); col.className = 'wt'; col.append(t);
    if (sl !== 1) { const r = document.createElement('span'); r.className = 'rdy' + (rd ? ' ok' : ''); r.textContent = rd ? '準備OK' : '準備中'; col.append(r); }
    li.append(pic, dot, col);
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
    const pic = document.createElement('canvas'); pic.width = FW; pic.height = FH;
    const g = pic.getContext('2d'); g.imageSmoothingEnabled = false; waitCtx.push([g, i]);
    const t = document.createElement('span'); t.textContent = ch[1];
    const w = document.createElement('small'); w.textContent = WEAPONS[charWeapon(i)].name + '・' + '♥'.repeat(charLife(i)); t.append(w);
    b.append(pic, t); b.addEventListener('click', () => chooseWaitChar(i)); return b;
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
  if (rewait) { const r = rewait; leaveRewait(); $('code-in').value = r.code; show('lobby'); withIce(joinRoom); return; }   // a guest back from the game: in again (lobby.js)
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
  if (mode === 'pvp') pvpStartIsle();   // battle: the island's size by the number of players now (pvp.js)
  resetGame();
  if (mode === 'coop') coopStart(now);   // co-op: the 1st island (coop.js)
  for (const rec of conns.values()) {   // (the 15-second timeout starts counting from now)
    rec.last = now;
    if (rec.conn.open) rec.conn.send(mode !== 'story' && rec.sp ? { t: 'start', isl: isleNow(), x: rec.sp.x, y: rec.sp.y } : { t: 'start' });
  }
  enterPlay();
  applyDebug(mode);
}
$('wait-start').addEventListener('click', onStartClick);
$('wait-copy').addEventListener('click', copyInvite);
