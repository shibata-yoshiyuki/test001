// ================================================================================================
// js/input.js — 操作：キーボード・攻撃ボタン・タップ移動・スティック・見え方
// keyboard, on-screen buttons, tap to walk (tap again to stop), drag stick, zoom levels
// (loaded 15/17: may use anything from the files loaded before it)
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
// 決め直すのは：はじめて・縦横が変わった・「見え方」を変えた・短い辺が25%より大きく変わったときだけ。ほかは見える範囲だけ変わる
// （「見え方」は、決めた基準から1段ずつずらすだけ。基準は決め直さない）
let zoomAt = null;   // { base, side, tall, scale }: the zoom chosen for this size, and the one in use (with 見え方)
function resize() {
  const r = cv.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dpr = window.devicePixelRatio || 1, side = Math.min(r.width, r.height), tall = r.height > r.width;
  if (!zoomAt || zoomAt.tall !== tall || Math.abs(side - zoomAt.side) > zoomAt.side * .25)
    zoomAt = { base: Math.max(2, Math.round(side * dpr / VIEWS[1].px)), side, tall };
  zoomAt.scale = Math.max(1, zoomAt.base + 1 - viewIdx);   // whole-number scaling keeps the pixels crisp; the three levels are one step apart
  const w = Math.ceil(r.width * dpr / zoomAt.scale), h = Math.ceil(r.height * dpr / zoomAt.scale);
  if (w === VW && h === VH && cv.width === w && cv.height === h) return;   // (nothing changed: do not clear the canvas)
  VW = w; VH = h; cv.width = VW; cv.height = VH;
  ctx.imageSmoothingEnabled = false;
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
