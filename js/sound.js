// ================================================================================================
// js/sound.js — 音：効果音とBGM（音のファイルは使わず、ブラウザの WebAudio でその場で作る）
// sfx(name) plays a short sound effect; bgm(name) switches the background music (same name = keep playing).
// Phones only allow sound after a touch, so the audio starts on the first tap / key press.
// 音の設定（右下の「音」）：全部 → 効果音だけ → なし（ブラウザに覚える）
// (loaded 2/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   sfx(名前) … 効果音（SFX の表）。bgm(名前) … BGM を切りかえる（SONGS の表。同じ名前ならそのまま）
//   audioUnlock() … スマホで最初のタップのときに音を使えるようにする
//   setSoundMode() … 右下の「音」（あり → 効果音だけ → なし）
// ================================================================================================
const SOUND_MODES = ['all', 'sfx', 'off'], SOUND_LABEL = { all: '音：あり', sfx: '音：効果音だけ', off: '音：なし' };
let soundMode = (() => { try { const v = localStorage.getItem('dotwalk_sound'); return SOUND_MODES.includes(v) ? v : 'all'; } catch (e) { return 'all'; } })();
let actx = null, sfxBus = null, bgmBus = null, noiseBuf = null;
const SFX_VOL = .32, BGM_VOL = .1;

// 最初のタップ・キーで音を使えるようにする（スマホのきまり）
function audioUnlock() {
  if (actx) { if (actx.state === 'suspended' && !document.hidden) actx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try { actx = new AC(); } catch (e) { actx = null; return; }
  const master = actx.createDynamicsCompressor(); master.connect(actx.destination);
  sfxBus = actx.createGain();
  const sfxSoft = actx.createBiquadFilter(); sfxSoft.type = 'lowpass'; sfxSoft.frequency.value = 3200; sfxSoft.Q.value = .4;   // sound effects: no shrill top end either
  sfxBus.connect(sfxSoft); sfxSoft.connect(master);
  bgmBus = actx.createGain();
  const soft = actx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 2400; soft.Q.value = .4;   // no shrill top end
  const echo = actx.createDelay(1), fb = actx.createGain(), wet = actx.createGain();
  echo.delayTime.value = .21; fb.gain.value = .22; wet.gain.value = .2;
  bgmBus.connect(soft); soft.connect(master); soft.connect(echo); echo.connect(fb); fb.connect(echo); echo.connect(wet); wet.connect(master);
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
// a held note for the music: soft attack, holds, then fades (sounds more like brass / strings than a beep)
function held(type, f, len, vol, delay, bus, cut) {
  const t = actx.currentTime + (delay || 0), o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  const end = t + Math.max(.08, len), rel = Math.min(.12, len * .4);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .025); g.gain.setTargetAtTime(vol * .75, t + .03, .08);
  g.gain.setValueAtTime(vol * .75, end - rel); g.gain.linearRampToValueAtTime(0, end);
  let out = o;
  if (cut) { const fl = actx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; o.connect(fl); out = fl; }
  out.connect(g); g.connect(bus); o.start(t); o.stop(end + .02);
}
// a burst of noise through a filter (whoosh, hit, boom)
function noise(len, vol, ftype, freq, delay, bus, f1) {
  const t = actx.currentTime + (delay || 0), s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
  s.buffer = noiseBuf; f.type = ftype; f.frequency.setValueAtTime(freq, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
  s.connect(f); f.connect(g); g.connect(bus || sfxBus); s.start(t, Math.random() * .5); s.stop(t + len + .02);
}
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);
const arp = (notes, step, type, len, vol) => notes.forEach((n, i) => tone(type || 'square', NOTE(n - 12), 0, len || .14, vol || .22, i * step));   // (one octave lower than written)

// 効果音の一覧
const SFX = {
  swing:   () => noise(.1, .4, 'bandpass', 1300, 0, null, 500),                              // a sword / whip / hammer swing
  shot:    () => tone('triangle', 520, 260, .08, .2),                                             // arrow, orb, axe
  rocket:  () => { noise(.18, .25, 'lowpass', 1800, 0, null, 400); tone('sawtooth', 160, 60, .2, .12); },
  hit:     () => { tone('square', 180, 80, .08, .14); noise(.06, .25, 'bandpass', 1000); },     // you hit an enemy
  kill:    () => { tone('square', 300, 100, .14, .13); noise(.14, .22, 'bandpass', 600, .02); },
  hurt:    () => { tone('sawtooth', 240, 60, .24, .22); noise(.12, .3, 'lowpass', 700); },      // you take a hit
  down:    () => arp([67, 63, 60, 55], .11, 'triangle', .2, .28),
  revive:  () => arp([60, 64, 67, 72], .07, 'triangle', .16, .22),
  pickup:  () => arp([79, 84], .06, 'square', .1, .16),
  heal:    () => arp([72, 76, 79, 84], .05, 'triangle', .14, .2),
  charge:  () => tone('sine', 660, 880, .14, .22),                                             // a charged attack is ready
  burst:   () => { tone('sawtooth', 140, 520, .2, .13); noise(.25, .3, 'bandpass', 400, 0, null, 1600); },   // a charged attack
  boom:    () => { noise(.45, .55, 'lowpass', 900, 0, null, 80); tone('sine', 90, 40, .4, .4); },    // explosion / quake
  combo:   () => { arp([60, 64, 67, 72, 76, 79], .045, 'square', .3, .16); noise(.6, .35, 'bandpass', 350, .05, null, 2000); },
  boss:    () => { tone('sawtooth', 73, 55, 1.1, .3); tone('sawtooth', 77.8, 58, 1.1, .22); noise(1, .25, 'lowpass', 300); },
  clear:   () => arp([72, 76, 79, 84, 79, 84], .09, 'square', .22, .2),                         // a chapter / wave / floor cleared
  relic:   () => { arp([67, 72, 76, 79, 84], .08, 'square', .25, .18); arp([55, 60, 64], .08, 'triangle', .5, .22); },
  stand:   () => { tone('sine', 523, 0, .55, .24); tone('sine', 784, 0, .55, .15, .06); },       // a shrine's stand lights up
  open:    () => { noise(.7, .25, 'lowpass', 200, 0, null, 600); arp([60, 67, 72, 79], .12, 'triangle', .4, .22); },
  talk:    () => tone('triangle', 440, 0, .035, .09),
  win:     () => { arp([72, 72, 72, 76, 79, 76, 79, 84], .11, 'square', .2, .2); arp([48, 55, 60, 64], .22, 'triangle', .6, .25); },
  wipe:    () => arp([64, 60, 57, 52, 48], .16, 'triangle', .35, .26),
  swap:    () => arp([76, 81], .05, 'square', .07, .12),
  rage:    () => { tone('sawtooth', 110, 220, .35, .22); tone('sawtooth', 116, 233, .35, .16); noise(.3, .2, 'lowpass', 500); },   // a tower boss gets angrier
  calm:    () => arp([84, 79, 76, 72], .07, 'sine', .3, .2),                                    // ...and calms down
  shield:  () => { tone('sine', 880, 660, .28, .18); tone('triangle', 440, 0, .32, .13, .03); },  // a shield of light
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
  // tr = the lead is played this many semitones lower; c = one chord per bar (played softly underneath)
  // 町・城の広場・空の島・地下の古代都市：明るく、軽快に（ハ長調）
  town: { bpm: 132, tr: -12, lead: 'square', leadVol: .13, leadCut: 1500, bass: 'triangle', bassVol: .26,
    m: 'E5 - G5 - C6 - B5 A5 | G5 - E5 - C5 - D5 E5 | F5 - A5 - D6 - C6 B5 | C6 - - - G5 - . . | A5 - C6 - F5 - A5 G5 | E5 - G5 - C5 - E5 F5 | D5 - F5 E5 D5 - B4 - | C5 - - - . . . .',
    b: 'C3 - G2 - C3 - G2 - | A2 - E2 - A2 - E2 - | D3 - A2 - D3 - A2 - | G2 - D2 - G2 - B2 - | F2 - C3 - F2 - C3 - | C3 - G2 - A2 - E2 - | G2 - D2 - G2 - D2 - | C3 - G2 - C3 - . -',
    c: 'C Am Dm G F C G C', d: 'k . h . s . h h ' },
  // お城・王家の間：おごそかに（ト長調）
  castle: { bpm: 100, tr: -12, lead: 'sawtooth', leadVol: .1, leadCut: 1300, bass: 'triangle', bassVol: .24,
    m: 'D5 - - G5 - - B5 - | A5 - G5 - F#5 - E5 - | D5 - - E5 - - C5 - | B4 - - - - - . . | G5 - - B5 - - D6 - | C6 - B5 - A5 - G5 - | A5 - - F#5 - - D5 - | G5 - - - - - . .',
    b: 'G2 - - - D3 - - - | C3 - - - D3 - - - | B2 - - - A2 - - - | G2 - - - D3 - - - | E3 - - - B2 - - - | C3 - - - G2 - - - | D3 - - - D2 - - - | G2 - - - G2 - - -',
    c: 'G C Em G Em C D G', d: '' },
  // ダンジョン・敵の来る場所・魔王の城・塔：はりつめた感じ（イ短調）
  dungeon: { bpm: 140, tr: -12, lead: 'square', leadVol: .13, leadCut: 1400, bass: 'triangle', bassVol: .28,
    m: 'A5 - - C6 - - B5 - | E5 - - - . . . . | A5 - - C6 - - D6 - | E6 - - - . . D6 C6 | F6 - - E6 - - D6 - | C6 - - B5 - - A5 - | G#5 - - B5 - - E6 - | A5 - - - . . . .',
    b: 'A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | A2 A2 E3 A2 A2 E3 A2 E3 | F2 F2 C3 F2 F2 C3 F2 C3 | C3 C3 G3 C3 A2 A2 E3 A2 | E2 E2 B2 E2 E2 B2 G#2 B2 | A2 A2 E3 A2 A2 E3 A2 E3',
    c: 'Am Am Am Am F C E Am', d: 'k . h . k . h . ' },
  // ボス戦：速く、はげしく（ニ短調）
  boss: { bpm: 172, tr: -12, lead: 'sawtooth', leadVol: .11, leadCut: 1600, bass: 'sawtooth', bassVol: .1,
    m: 'D5 D5 F5 D5 A5 - G5 F5 | E5 E5 G5 E5 C6 - A5 G5 | F5 - E5 - D5 - C#5 - | D5 - A4 - D5 - . . | Bb5 - A5 G5 F5 - G5 A5 | G5 - F5 E5 D5 - E5 F5 | E5 - F5 - G5 - A5 - | C#5 - E5 - A5 - . .',
    b: 'D2 D3 D2 D3 D2 D3 D2 D3 | C2 C3 C2 C3 C2 C3 C2 C3 | Bb1 Bb2 Bb1 Bb2 A1 A2 A1 A2 | D2 D3 D2 D3 D2 D3 D2 D3 | Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 Bb1 Bb2 | G1 G2 G1 G2 G1 G2 G1 G2 | C2 C3 C2 C3 C2 C3 C2 C3 | A1 A2 A1 A2 A1 A2 A1 A2',
    c: 'Dm C Bb Dm Bb Gm C A', d: 'k h s h k h s h ' },
  // 協力・対戦：元気よく戦う（ホ短調）
  battle: { bpm: 160, tr: -12, lead: 'square', leadVol: .13, leadCut: 1600, bass: 'triangle', bassVol: .28,
    m: 'E5 - B4 - E5 G5 F#5 E5 | D5 - A4 - D5 F#5 E5 D5 | C5 - E5 - G5 - B5 - | A5 - G5 F#5 G5 - . . | E5 - B4 - E5 G5 A5 B5 | C6 - B5 A5 G5 - A5 - | F#5 - G5 - A5 - D#5 - | E5 - - - . . B4 -',
    b: 'E2 E3 E2 E3 E2 E3 E2 E3 | D2 D3 D2 D3 D2 D3 D2 D3 | C2 C3 C2 C3 C2 C3 C2 C3 | D2 D3 D2 D3 D2 D3 D2 D3 | E2 E3 E2 E3 E2 E3 E2 E3 | C2 C3 C2 C3 C2 C3 C2 C3 | B1 B2 B1 B2 B1 B2 B1 B2 | E2 E3 E2 E3 E2 E3 E2 E3',
    c: 'Em D C D Em C B Em', d: 'k h s h k k s h ' },
};
// 'Am' -> the three notes of the chord, around C3–B3
function chordNotes(c) {
  const m = /^([A-G])([#b]?)(m?)$/.exec(c); if (!m) return [];
  const root = 48 + ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  return [root, root + (m[3] ? 3 : 4), root + 7];
}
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
for (const k in SONGS) { const S = SONGS[k]; SONG_DATA[k] = { S, m: parseLine(S.m), b: parseLine(S.b), c: (S.c || '').trim().split(/\s+/).filter(Boolean).map(chordNotes), d: S.d ? S.d.trim().split(/\s+/) : [] }; }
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
    if (m && m.n !== null) held(S.lead, NOTE(m.n + (S.tr || 0)), step * m.hold * .95, S.leadVol, t0, bgmBus, S.leadCut);
    if (b && b.n !== null) held(S.bass, NOTE(b.n), step * b.hold * .85, S.bassVol, t0, bgmBus, S.bass === 'sawtooth' ? 700 : 0);
    if (D.c.length && i % 8 === 0) for (const n of D.c[(i / 8 | 0) % D.c.length]) held('sawtooth', NOTE(n), step * 7.6, .028, t0, bgmBus, 900);   // soft chords underneath
    const dr = D.d.length ? D.d[i % D.d.length] : '.';
    if (dr === 'k') tone('sine', 120, 45, .14, .5, t0, bgmBus);
    else if (dr === 'h') noise(.03, .07, 'bandpass', 4500, t0, bgmBus);
    else if (dr === 's') noise(.1, .3, 'bandpass', 1800, t0, bgmBus);
    bgmStep++; bgmNext += step;
  }
}
