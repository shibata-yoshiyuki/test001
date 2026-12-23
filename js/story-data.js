// ================================================================================================
// js/story-data.js — ストーリーの土台：クリアの記録の形・場所の表（つながり・種類・名前・町の人・マップ）・記録の読み書き
// the save in localStorage, and the tables every place adds itself to (filled in by story2-data.js:
// LINKS, AREA_KIND, FIELD_CH, FIELD_BACK, PLACE_NAME, NPC_DEFS, THEMES, SCENES). The island of co-op / battle is here.
// (loaded 4/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   loadSave() / writeSave() … このブラウザに残すストーリーの記録（cleared は章ごとのビット）
//   LINKS / AREA_KIND / PLACE_NAME / NPC_DEFS / SCENES … 場所の表。中身は story2-data.js が足す
//   THEMES … 地面や木の色の組み合わせ
// ================================================================================================
// クリアの記録 c（章ごとの印。順番は自由）に、章 ch のクリアが入っているか
function hasCh(c, ch) { return !!((c | 0) & (1 << (ch - 1))); }
// クリアの記録 c に、章 ch のクリアを足す
function addCh(c, ch) { return (c | 0) | (1 << (ch - 1)); }
// 記録として正しい値にそろえる（章 1〜8）
function clampCleared(c) { return Math.max(0, Math.min(255, c | 0)); }
// 手に入れた秘宝の数（炎・風・雷・水。序章や光・闇は数えない）
function relicCount(c) { let n = 0; for (let b = ((c | 0) >> 1) & 15; b; b >>= 1) n += b & 1; return n; }   // (bits 2-5: 炎 風 雷 水)
// ストーリーの記録を読み込む（クリアした章・はじまりのお話を見たか・聞いた話・塔の最高記録・合体技図鑑・寄り道のごほうび）
function loadSave() {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (v && typeof v === 'object') return { v: 2, cleared: clampCleared(v.cleared), info: (Array.isArray(v.info) ? v.info : []).filter(k => typeof k === 'string').slice(0, 20), talked: !!v.talked, tower: { sky: Math.max(0, (v.tower || {}).sky | 0), under: Math.max(0, (v.tower || {}).under | 0) }, combos: (Array.isArray(v.combos) ? v.combos : []).filter(k => typeof k === 'string').slice(0, 40), gear: { heart: !!(v.gear || {}).heart, shoes: !!(v.gear || {}).shoes, map: !!(v.gear || {}).map, book: !!(v.gear || {}).book, might: !!(v.gear || {}).might } };
  } catch (e) {}
  return { v: 2, cleared: 0, talked: false, info: [], tower: { sky: 0, under: 0 }, combos: [], gear: { heart: false, shoes: false, map: false, book: false, might: false } };
}
// ストーリーの記録を保存
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} renderSaveInfo(); }
let storyPh = '';                     // phase of the place I am in (from the host), e.g. 'fight', 'done'
// the story world: places linked by exits you walk through. need = chapter you must have cleared to pass
// [side, to, chapter you must have cleared to pass, position along the side, hidden (shown once heard about)]
const LINKS = {};
// kinds of places: maze = monsters keep coming / bossroom = straight to the boss / tower = a floor and a boss at a time /
// (none) = waves, then the boss
const AREA_KIND = {};
const AREA_PLACES = [];               // places where the host runs the fights
const FIELD_CH = {};                  // the place where each chapter is won
const FIELD_BACK = {};                // wiped out there: wake up here
const PLACE_NAME = {};
const NPC_DEFS = {};                  // villagers: tile position + what they say
const THEMES = {
  grass:  { g: ['#4a6b45', '#46663f'], sp: ['#55794f', '#3d5a3a'], deco: 'flowers', b: '#e3d29c', bs: ['#d3bf83', '#efe2b6'], deep: '#2a6f93', shal: '#3f8fb0', foam: '#d7eef5', wave: 'rgba(220, 242, 250, .55)', shadow: 'rgba(20, 40, 18, .35)' },
  demon:  { g: ['#3b3446', '#37303f'], sp: ['#463e52', '#2f2937'], deco: 'cracks', b: '#2a2430', bs: ['#3a3240', '#201b26'], deep: '#8f2c16', shal: '#c24a1a', foam: '#ffb347', wave: 'rgba(255, 210, 120, .6)', shadow: 'rgba(0, 0, 0, .4)' },
  castle: { deep: '#221d2b', wave: null, shadow: 'rgba(0, 0, 0, .3)' },
};
const SCENES = {
  island: { w: 84, h: 63, seed: 20261106, oseed: 4242, theme: 'grass', fth: .64, pT: .3, pTl: .035, pR: .025 },   // battle (the size changes with the number of players: pvp.js ISLE_SIZES)
};
