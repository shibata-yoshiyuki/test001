// ================================================================================================
// js/sound.js — 音：効果音とBGM（音のファイルは使わず、ブラウザの WebAudio でその場で作る）
// sfx(name) plays a short sound effect; bgm(name) switches the background music (same name = keep playing).
// Phones only allow sound after a touch, so the audio starts on the first tap / key press.
// 音の設定（右下の「音」）：全部 → 効果音だけ → なし（ブラウザに覚える）
// (loaded 2/14: may use anything from the files loaded before it)
// ================================================================================================
const SOUND_MODES = ['all', 'sfx', 'off'], SOUND_LABEL = { all: '音：あり', sfx: '音：効果音だけ', off: '音：なし' };
let soundMode = (() => { try { const v = localStorage.getItem('dotwalk_sound'); return SOUND_MODES.includes(v) ? v : 'all'; } catch (e) { return 'all'; } })();
let actx = null, sfxBus = null, bgmBus = null, noiseBuf = null;
const SFX_VOL = .32, BGM_VOL = .13;

// 最初のタップ・キーで音を使えるようにする（スマホのきまり）
function audioUnlock() {
  if (actx) { if (actx.state === 'suspended' && !document.hidden) actx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { actx = new AC(); } catch (e) { actx = null; return; }
  const master = actx.createDynamicsCompressor(); master.connect(actx.destination);
  sfxBus = actx.createGain(); sfxBus.connect(master);
  bgmBus = actx.createGain(); bgmBus.connect(master);
  noiseBuf = actx.createBuffer(1, actx.sampleRate, actx.sampleRate);
  const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  applySoundMode();
  if (bgmWant) bgmStart(bgmWant);
}
['pointerdown', 'keydown', 'touchend'].forEach(t => addEventListener(t, audioUnlock, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {   // another app: stop the music (and pick it up again on return)
  if (!actx) return;
  if (document.hidden) actx.suspend().catch(() => {}); else actx.resume().catch(() => {});
});
function applySoundMode() {
  if (!actx) return;
  const t = actx.currentTime;
  sfxBus.gain.setTargetAtTime(soundMode === 'off' ? 0 : SFX_VOL, t, .02);
  bgmBus.gain.setTargetAtTime(soundMode === 'all' ? BGM_VOL : 0, t, .05);
}
function setSoundMode(m) {
  soundMode = SOUND_MODES.includes(m) ? m : 'all';
  try { localStorage.setItem('dotwalk_sound', soundMode); } catch (e) {}
  applySoundMode();
}

// ---- 効果音の部品 ------------------------------------------------
// one tone: wave type, start / end pitch (Hz), length (s), volume, start delay (s)
function tone(type, f0, f1, len, vol, delay, bus) {
  const t = actx.currentTime + (delay || 0), o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + len);
  o.connect(g); g.connect(bus || sfxBus); o.start(t); o.stop(t + len + .02);
}
// a burst of noise through a filter (whoosh, hit, boom)
function noise(len, vol, ftype, freq, delay, bus, f1) {
  const t = actx.currentTime + (delay || 0), s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = noiseBuf; f.type = ftype; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  s.connect(f); f.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * .5); s.stop(t + len + .02);
}
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const arp = (notes, step, type, len, vol) => notes.forEach((n, i) => tone(type || 'square', NOTE(n), 0, len || .14, vol || .22, i * step));

// 効果音の一覧
const SFX = {
  swing:   () => noise(.09, .35, 'bandpass', 2400, 0, null, 900),                              // a sword / whip / hammer swing
  shot:    () => tone('square', 980, 520, .07, .12),                                             // arrow, orb, axe
  rocket:  () => { noise(.18, .25, 'lowpass', 1800, 0, null, 400); tone('sawtooth', 160, 60, .2, .12); },
  hit:     () => { tone('square', 260, 110, .07, .16); noise(.05, .25, 'highpass', 1800); },     // you hit an enemy
  kill:    () => { tone('square', 520, 180, .12, .14); noise(.12, .2, 'bandpass', 900, .02); },
  hurt:    () => { tone('sawtooth', 340, 70, .22, .26); noise(.12, .3, 'lowpass', 900); },      // you take a hit
  down:    () => arp([67, 63, 60, 55], .11, 'triangle', .2, .28),
  revive:  () => arp([60, 64, 67, 72], .07, 'triangle', .16, .22),
  pickup:  () => arp([79, 84], .06, 'square', .1, .16),
  heal:    () => arp([72, 76, 79, 84], .05, 'triangle', .14, .2),
  charge:  () => tone('sine', 1320, 1760, .12, .18),                                             // a charged attack is ready
  burst:   () => { tone('sawtooth', 200, 900, .18, .14); noise(.25, .3, 'bandpass', 600, 0, null, 3000); },   // a charged attack
  boom:    () => { noise(.45, .55, 'lowpass', 900, 0, null, 80); tone('sine', 90, 40, .4, .4); },    // explosion / quake
  combo:   () => { arp([60, 64, 67, 72, 76, 79], .045, 'square', .3, .16); noise(.6, .35, 'bandpass', 500, .05, null, 4000); },
  boss:    () => { tone('sawtooth', 73, 55, 1.1, .3); tone('sawtooth', 77.8, 58, 1.1, .22); noise(1, .25, 'lowpass', 300); },
  clear:   () => arp([72, 76, 79, 84, 79, 84], .09, 'square', .22, .2),                         // a chapter / wave / floor cleared
  relic:   () => { arp([67, 72, 76, 79, 84], .08, 'square', .25, .18); arp([55, 60, 64], .08, 'triangle', .5, .22); },
  stand:   () => { tone('sine', 1047, 0, .5, .22); tone('sine', 1568, 0, .5, .14, .06); },       // a shrine's stand lights up
  open:    () => { noise(.7, .25, 'lowpass', 200, 0, null, 600); arp([60, 67, 72, 79], .12, 'triangle', .4, .22); },
  talk:    () => tone('square', 880, 0, .03, .06),
  win:     () => { arp([72, 72, 72, 76, 79, 76, 79, 84], .11, 'square', .2, .2); arp([48, 55, 60, 64], .22, 'triangle', .6, .25); },
  wipe:    () => arp([64, 60, 57, 52, 48], .16, 'triangle', .35, .26),
  swap:    () => arp([76, 81], .05, 'square', .07, .12),
  rage:    () => { tone('sawtooth', 110, 220, .35, .22); tone('sawtooth', 116, 233, .35, .16); noise(.3, .2, 'lowpass', 500); },   // a tower boss gets angrier
  calm:    () => arp([84, 79, 76, 72], .07, 'sine', .3, .2),                                    // ...and calms down
  shield:  () => { tone('sine', 1760, 1320, .25, .16); tone('triangle', 880, 0, .3, .12, .03); },  // a shield of light
};
let sfxLast = {};
function sfx(name) {
  if (!actx || soundMode === 'off' || !SFX[name] || actx.state !== 'running') return;
  const now = performance.now();
  if (now - (sfxLast[name] || 0) < 45) return;   // the same sound many times at once (a hail of hits): play it once
  sfxLast[name] = now;
  try { SFX[name](); } catch (e) {}
}

// ---- BGM ---------------------------------------------------------
// each song: tempo, the lead and bass written in eighth notes ('-' = hold, '.' = rest), and a drum pattern
// (k = kick, h = hi-hat, s = snare, per eighth note). Every song loops.
const SONGS = {
  // 町・城の広場・空の島・地下の古代都市：明るく（ハ長調）
  town: { bpm: 112, lead: 'square', leadVol: .11, bass: 'triangle', bassVol: .2,
    m: 'E5 - G5 - C6 - B5 A5 | G5 - E5 - C5 - D5 E5 | F5 - A5 - D6 - C6 B5 | C6 - - - G5 - . . | A5 - C6 - F5 - A5 G5 | E5 - G5 - C5 - E5 F5 | D5 - F5 E5 D5 - B4 - | C5 - - - . . . .',
    b: 'C3 - G3 - C3 - G3 - | A2 - E3 - A2 - E3 - | D3 - A3 - D3 - A3 - | G2 - D3 - G2 - B2 - | F2 - C3 - F2 - C3 - | C3 - G3 - A2 - E3 - | G2 - D3 - G2 - D3 - | C3 - G2 - C3 - . -',
    d: '' },
  // お城・王家の間：ゆったり、おごそかに（ト長調）
  castle: { bpm: 84, lead: 'triangle', leadVol: .2, bass: 'triangle', bassVol: .16,
    m: 'D5 - - G5 - - B5 - | A5 - G5 - F#5 - E5 - | D5 - - E5 - - C5 - | B4 - - - - - . . | G5 - - B5 - - D6 - | C6 - B5 - A5 - G5 - | A5 - - F#5 - - D5 - | G5 - - - - - . .',
    b: 'G2 - - - D3 - - - | C3 - - - D3 - - - | B2 - - - A2 - - - | G2 - - - D3 - - - | E3 - - - B2 - - - | C3 - - - G2 - - - | D3 - - - D2 - - - | G2 - - - G2 - - -',
    d: '' },
  // ダンジョン・敵の来る場所・魔王の城・塔：はりつめた感じ（イ短調）
  dungeon: { bpm: 120, lead: 'square', leadVol: .08, bass: 'triangle', bassVol: .22,
    m: 'A4 - - C5 - - B4 - | E4 - - - . . . . | A4 - - C5 - - D5 - | E5 - - - . . D5 C5 | F5 - - E5 - - D5 - | C5 - - B4 - - A4 - | G#4 - - B4 - - E5 - | A4 - - - . . . .',
    b: 'A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | F2 F2 C3 F2 F2 C3 F2 C3 | C3 C3 G3 C3 A2 A2 E3 A2 | E2 E2 B2 E2 E2 B2 G#2 B2 | A2 A2 E3 A2 A2 E3 A2 E3',
    d: 'k . h . k . h . ' },
  // ボス戦：速く、はげしく（ニ短調）
  boss: { bpm: 152, lead: 'square', leadVol: .1, bass: 'sawtooth', bassVol: .09,
    m: 'D5 D5 F5 D5 A5 - G5 F5 | E5 E5 G5 E5 C6 - A5 G5 | F5 - E5 - D5 - C#5 - | D5 - A4 - D5 - . . | Bb5 - A5 G5 F5 - G5 A5 | G5 - F5 E5 D5 - E5 F5 | E5 - F5 - G5 - A5 - | C#5 - E5 - A5 - . .',
    b: 'D2 D3 D2 D3 D2 D3 D2 D3 | C2 C3 C2 C3 C2 C3 C2 C3 | Bb1 Bb2 Bb1 Bb2 A1 A2 A1 A2 | D2 D3 D2 D3 D2 D3 D2 D3 | Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 | G1 G2 G1 G2 G1 G2 G1 G2 | C2 C3 C2 C3 C2 C3 C2 C3 | A1 A2 A1 A2 A1 A2 A1 A2',
    d: 'k h s h k h s h ' },
  // 協力・対戦：元気よく戦う（ホ短調）
  battle: { bpm: 138, lead: 'square', leadVol: .1, bass: 'triangle', bassVol: .22,
    m: 'E5 - B4 - E5 G5 F#5 E5 | D5 - A4 - D5 F#5 E5 D5 | C5 - E5 - G5 - B5 - | A5 - G5 F#5 G5 - . . | E5 - B4 - E5 G5 A5 B5 | C6 - B5 A5 G5 - A5 - | F#5 - G5 - A5 - D#5 - | E5 - - - . . B4 -',
    b: 'E2 E3 E2 E3 E2 E3 E2 E3 | D2 D3 D2 D3 D2 D3 D2 D3 | C2 C3 C2 C3 C2 C3 C2 C3 | D2 D3 D2 D3 D2 D3 D2 D3 | E2 E3 E2 E3 E2 E3 E2 E3 | C2 C3 C2 C3 C2 C3 C2 C3 | B1 B2 B1 B2 B1 B2 B1 B2 | E2 E3 E2 E3 E2 E3 E2 E3',
    d: 'k h s h k k s h ' },
};
// 'C#5' -> MIDI number
function noteNum(s) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) return null;
  return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
// a line of notes -> [{n, len}] per eighth note (len in eighths; null = rest)
function parseLine(str) {
  const toks = str.replace(/\|/g, ' ').trim().split(/\s+/), out = [];
  let last = null;
  for (const t of toks) {
    if (t === '-') { if (last) last.hold++; out.push(null); }
    else if (t === '.') { last = null; out.push(null); }
    else { last = { n: noteNum(t), hold: 1 }; out.push(last); }
  }
  return out;
}
const SONG_DATA = {};
for (const k in SONGS) { const S = SONGS[k]; SONG_DATA[k] = { S, m: parseLine(S.m), b: parseLine(S.b), d: S.d ? S.d.trim().split(/\s+/) : [] }; }
let bgmWant = '', bgmNow = '', bgmStep = 0, bgmNext = 0, bgmTimer = 0;
// BGM を切りかえる（同じ名前ならそのまま）。'' で止める
function bgm(name) {
  name = SONG_DATA[name] ? name : '';
  if (name === bgmWant) return;
  bgmWant = name;
  if (actx) bgmStart(name);
}
function bgmStart(name) {
  bgmNow = name; bgmStep = 0; bgmNext = actx.currentTime + .15;
  if (!bgmTimer) bgmTimer = setInterval(bgmTick, 90);
}
// schedule the notes a little ahead (keeps time even when a frame is slow)
function bgmTick() {
  if (!actx || !bgmNow || actx.state !== 'running') return;
  const D = SONG_DATA[bgmNow], S = D.S, step = 30 / S.bpm, len = D.m.length;
  if (bgmNext < actx.currentTime - .5) bgmNext = actx.currentTime + .05;   // came back from the background: start again from here
  while (bgmNext < actx.currentTime + .35) {
    const i = bgmStep % len, t0 = bgmNext - actx.currentTime;
    const m = D.m[i], b = D.b[i % D.b.length];
    if (m && m.n !== null) tone(S.lead, NOTE(m.n), 0, step * m.hold * .92, S.leadVol, t0, bgmBus);
    if (b && b.n !== null) tone(S.bass, NOTE(b.n), 0, step * b.hold * .9, S.bassVol, t0, bgmBus);
    const dr = D.d.length ? D.d[i % D.d.length] : '.';
    if (dr === 'k') tone('sine', 120, 45, .14, .5, t0, bgmBus);
    else if (dr === 'h') noise(.03, .12, 'highpass', 7000, t0, bgmBus);
    else if (dr === 's') noise(.1, .3, 'bandpass', 1800, t0, bgmBus);
    bgmStep++; bgmNext += step;
  }
}
