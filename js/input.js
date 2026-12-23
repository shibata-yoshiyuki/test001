// ================================================================================================
// js/input.js — 操作：キーボード・攻撃ボタン・タップ移動・スティック・見え方
// keyboard, on-screen buttons, tap to walk (tap again to stop), drag stick, zoom levels
// (loaded 15/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   KEYMAP / ATTACK_KEYS … キーボードの割り当て（WASD・矢印、Space・J・Enter で攻撃、Q で秘宝）
//   画面を押したままずらすと移動（DRAG_PX 以上動かしたら。タップだけでは動かない）
//   VIEWS / resize() … 「見え方」の段階と、画面の大きさに合わせる処理
// 【本人の決め（2026-12-23）】基本はスマホで遊ぶので、画面に出す操作の説明はスマホ用だけ。ここのキー操作は動くが、説明には出さない
// ================================================================================================

// ---- キーボードとボタン ------------------------------------------
const KEYMAP = { KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right', ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right' };
const ATTACK_KEYS = new Set(['Space', 'KeyJ', 'Enter']);
addEventListener('keydown', e => {
  if (e.code === 'KeyQ' && screen === 'play' && !e.repeat) { swapNow(); return; }   // Q: the next treasure

  if (ATTACK_KEYS.has(e.code) && screen === 'play' && !(e.target instanceof HTMLInputElement && e.target.type === 'text')) {
    e.preventDefault(); atkHeld = true; if (!e.repeat) fire(); return;
  }
  const d = KEYMAP[e.code]; if (!d || screen !== 'play') return;
  if (e.target instanceof HTMLInputElement && e.target.type === 'text') return;
  e.preventDefault(); me.held.delete(d); me.held.add(d);
});
addEventListener('keyup', e => { if (ATTACK_KEYS.has(e.code)) atkHeld = false; const d = KEYMAP[e.code]; if (d) me.held.delete(d); });
addEventListener('blur', () => { me.held.clear(); atkHeld = false; rmbHeld = false; });
addEventListener('pointerup', e => { if (e.button === 2) rmbHeld = false; });   // PC: right button let go (ends a charged attack)
let rmbHeld = false;
{
  const b = $('atk');
  const on = e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); b.classList.add('on'); atkHeld = true; fire(); };
  const off = () => { b.classList.remove('on'); atkHeld = false; };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
  b.addEventListener('contextmenu', e => e.preventDefault());
  b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); });
}
document.querySelectorAll('.pad button').forEach(b => {
  const d = b.dataset.dir;
  const on = e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); b.classList.add('on'); me.held.delete(d); me.held.add(d); };
  const off = () => { b.classList.remove('on'); me.held.delete(d); };
  b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
});

// ---- タップ・スティック ------------------------------------------
const DRAG_PX = 12, DEAD_PX = 6, STICK_R = 14;
let ptr = null;        // active pointer on the stage
let stick = null;      // {ox, oy, vx, vy, kx, ky} in screen (view) pixels
let VW = 320, VH = 192, camX = 0, camY = 0;
function toGame(e) {   // view pixels
  const r = cv.getBoundingClientRect(), k = VW / r.width;
  return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k };
}

// ---- 見え方（拡大の段階） ----------------------------------------
// how much of the map you see: game pixels across the short side of the screen (16 px = 1 tile)
const VIEWS = [{ name: 'ちかい' }, { px: 340, name: 'ふつう' }, { name: 'ひろい' }];
let viewIdx = 1;
try { const v = +localStorage.getItem('view'); if (v >= 0 && v < VIEWS.length && localStorage.getItem('view') !== null) viewIdx = v; } catch (e) {}
// 画面の大きさと見え方（ちかい/ふつう/ひろい）から、描く大きさを決める
// 拡大率（1ドットを何画素で描くか）は、決めたらなるべく変えない（2026-12-06e）。スマホのアドレスバーが出たり消えたり、
// 全画面になったりして高さが少し変わるたびに決め直すと、2倍⇔3倍のように跳ねてマップの大きさがカクカク変わるため。
// ゲーム中に決め直すのは、縦横が変わったときだけ（2026-12-06f：大きく変わったら決め直す、もやめた。Android の横向きでは
// アドレスバー・お知らせ欄のある・なしで25%前後変わり、全画面になったときなどに拡大率が変わっていたため）。ほかは見える範囲だけ変わる
// （「見え方」は、決めた基準から1段ずつずらすだけ。基準は決め直さない）
// （縦・横それぞれ最初に決めた基準を覚えていて、向きをもどしたらそれを使う）
let zoomAt = null;   // { base, tall, scale, bases: { tall, wide } }: the zoom chosen at the start (or when the phone was turned), and the one in use (with 見え方)
function resize() {
  const r = $('play').getBoundingClientRect();   // (the play area: the canvas itself keeps its size until this runs)
  if (!r.width || !r.height) return;
  const dpr = window.devicePixelRatio || 1, side = Math.min(r.width, r.height), tall = r.height > r.width;
  let why = '';
  if (!zoomAt || zoomAt.tall !== tall) {
    why = zoomAt ? '縦横' : 'はじめ';
    const bases = zoomAt ? zoomAt.bases : {}, k = tall ? 'tall' : 'wide';
    if (!bases[k]) bases[k] = Math.max(2, Math.round(side * dpr / VIEWS[1].px));
    zoomAt = { base: bases[k], tall, bases, scale: zoomAt && zoomAt.scale };
  }
  const sc = Math.max(1, zoomAt.base + 1 - viewIdx);   // whole-number scaling keeps the pixels crisp; the three levels are one step apart
  if (zoomAt.scale && sc !== zoomAt.scale && !why) why = '見え方';
  zoomAt.scale = sc;
  const w = Math.ceil(r.width * dpr / sc), h = Math.ceil(r.height * dpr / sc);
  if (w === VW && h === VH && cv.width === w && cv.height === h) return;   // (nothing changed: do not clear the canvas)
  VW = w; VH = h; cv.width = VW; cv.height = VH;
  // the picture's size on the page, in CSS px (whole canvas pixels): between a change and this, the picture is not stretched
  cv.style.width = (VW * sc / dpr) + 'px'; cv.style.height = (VH * sc / dpr) + 'px';
  ctx.imageSmoothingEnabled = false;
  sizeLog((why ? '拡大率' + sc + '倍（' + why + '）' : '見える範囲') + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
}
// デバッグ用ページの「画面の大きさの記録を出す」：大きさが変わるたびに、いつ・どれだけ・なぜを画面の上に出す（実機で原因を見るため）
const sizeLogs = [];
function sizeLog(t) {
  if (!DEBUG.sizeLog && !debugOpts().sizeLog) return;
  const vv = window.visualViewport, s = (performance.now() / 1000).toFixed(1) + '秒 ' + t + '（窓 ' + innerWidth + '×' + innerHeight +
    (vv ? '・見える所 ' + Math.round(vv.width) + '×' + Math.round(vv.height) + (vv.scale > 1.01 ? '・拡大 ×' + vv.scale.toFixed(2) : '') : '') + (document.fullscreenElement ? '・全画面' : '') + '）';
  sizeLogs.push(s); if (sizeLogs.length > 6) sizeLogs.shift();
  const el = $('size-log'); el.hidden = false; el.textContent = sizeLogs.join('\n');
}
addEventListener('resize', () => { if (screen === 'play') fitSoon(); });   // (lobby.js: fit the view to the visible part, then resize)
$('zoom').textContent = '見え方：' + VIEWS[viewIdx].name;
$('zoom').addEventListener('click', () => {
  viewIdx = (viewIdx + 1) % VIEWS.length;
  try { localStorage.setItem('view', String(viewIdx)); } catch (e) {}
  $('zoom').textContent = '見え方：' + VIEWS[viewIdx].name;
  resize();
});
cv.addEventListener('pointerdown', e => {
  if (screen === 'play' && e.pointerType === 'mouse' && e.button === 2) {   // PC: right click = shoot toward the cursor
    e.preventDefault(); rmbHeld = true;
    const g = toGame(e);
    fire(g.x + camX - me.x, g.y + camY - (me.y - 12));
    return;
  }
  if (screen !== 'play' || ptr || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault(); cv.setPointerCapture?.(e.pointerId);
  ptr = { id: e.pointerId, sx: e.clientX, sy: e.clientY, t0: performance.now(), drag: false };
});
cv.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const ddx = e.clientX - ptr.sx, ddy = e.clientY - ptr.sy, len = Math.hypot(ddx, ddy);
  if (!ptr.drag && len > DRAG_PX) ptr.drag = true;
  if (!ptr.drag) return;
  const g0 = toGame({ clientX: ptr.sx, clientY: ptr.sy }), kk = Math.min(len * g0.k, STICK_R) / (len || 1);
  stick = {
    ox: g0.x, oy: g0.y,
    vx: len > DEAD_PX ? ddx / len : 0, vy: len > DEAD_PX ? ddy / len : 0,
    kx: g0.x + ddx * kk, ky: g0.y + ddy * kk,
  };
});
// 指をはなしたとき（タップで移動はしない。押したままずらすスティックだけ）
function endPointer(e) {
  if (!ptr || e.pointerId !== ptr.id) return;
  ptr = null; stick = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('lostpointercapture', endPointer);
cv.addEventListener('contextmenu', e => e.preventDefault());
