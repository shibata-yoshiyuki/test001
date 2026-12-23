// ================================================================================================
// js/data.js — 武器・アイテム・敵・ボス・キャラの画像などのデータ
// characters, weapons (damage etc.), items, enemy types, bosses, and the images they use
// (loaded 3/17: may use anything from the files loaded before it)
// 【このファイルの主なもの】
//   CHARS / CHAR_STATS … キャラの一覧と、キャラごとの武器・ライフ・速さ
//   WEAPONS … 武器の威力・届く距離・間かく
//   ITEMS / PVP_BUFFS … 落ちている物（ケーキ・メロンソーダ・対戦のアイテム）と、その効き目
//   ENEMY_TYPES … 敵・中ボス・ボスの種類（体力・速さ・絵）。協力やストーリーはここの番号で敵を呼ぶ
//   BOSS_NAMES / BOSS_HP … ボスの名前ともとの体力
// ================================================================================================
// To add a character: put <id>_walk.png (20x32 frames, 4x4) in assets/sprites and add a line here.
const CHARS = [
  ['shibata', '柴田さん'], ['cyber', 'サイバー'], ['yami', 'ヤミさん'], ['kitamura', '北村さん'],
  ['yamada', '山田さん'], ['shindo', '新藤さん'], ['takeda', '武田さん'], ['kikuchi', '菊地さん'], ['mabuchi', '馬淵さん'],
];
const SHEETS = CHARS.map(c => 'assets/sprites/' + c[0] + '_walk.png');
const NAMES = CHARS.map(c => c[1]);
const imgs = SHEETS.map(src => { const im = new Image(); im.src = src; return im; });
// weapons: every character has its own for good (CHAR_STATS). kind: melee = arc in front, slam = ring around you, shot = projectile
// (pictures for arrows / axes / the hammer: 0x72 DungeonTileset II, CC0). damage (dmg): the knife (fallback only) is 1. weapons that reach far or wide do 1 or less; close-in weapons do more (at most 3)
const WEAPONS = {
  knife:  { name: 'ナイフ',     kind: 'melee', reach: 30, arc: 0.9, cd: 350, dmg: 1 },
  bow:    { name: '弓',         kind: 'shot', spd: 260, rng: 260, cd: 520, dmg: 1, pierce: true, proj: 'arrow' },
  axe:    { name: '投げ斧',     kind: 'shot', spd: 170, rng: 110, cd: 700, dmg: 1, pierce: true, boomerang: true, proj: 'axe' },
  katana: { name: '刀',         kind: 'melee', reach: 40, arc: 1.7, cd: 450, dmg: 2 },
  hammer: { name: '大ハンマー', kind: 'slam', radius: 50, delay: 260, cd: 1000, dmg: 3 },
  red:    { name: '赤い杖',     kind: 'shot', spd: 170, rng: 150, cd: 500, dmg: 0.5, spread: [-0.3, 0, 0.3], proj: 'orbR' },
  green:  { name: '緑の杖',     kind: 'shot', spd: 125, rng: 260, cd: 450, dmg: 0.5, homing: true, proj: 'orbG' },
  // 鞭：前の細い範囲に、少し離れた所まで届く
  whip:   { name: '鞭',         kind: 'melee', reach: 58, arc: .42, cd: 430, dmg: 1.5, whip: true },
  // ロケット砲（ロケットランチャー）：少し先まで飛んで（敵・木に当たるか、届ききったら）爆発。爆発のまわりの敵全部に当たる
  rocket: { name: 'ロケット砲', kind: 'shot', spd: 175, rng: 112, cd: 1100, dmg: 3, proj: 'rocket', blast: 34 },
  // いやしの杖：ピンクの弾を撃つ。持っているキャラは、近くの仲間（自分も）のライフを10秒ごとに1回復する（CHAR_STATS の aura）
  lightblade: { name: '光の刃', kind: 'shot', spd: 200, rng: 230, cd: 0, dmg: 4, pierce: true, proj: 'light' },   // only from the combo 光の羽
  windblade: { name: '風の刃', kind: 'shot', spd: 190, rng: 210, cd: 0, dmg: 2, pierce: true, proj: 'wind' },   // only from a charged attack with the wind treasure
  heal:   { name: 'いやしの杖', kind: 'shot', spd: 150, rng: 140, cd: 480, dmg: 1, proj: 'orbP' },
};
// キャラごとの特性：武器（固定）・ライフ・歩く速度・攻撃速度（1 遅い 2 ふつう 3 早い 4 とても早い）
// CHARS と同じ順番。aura = 近くの仲間を回復する
const CHAR_STATS = [
  { w: 'katana', life: 3, spd: 3, atk: 2, note: '刀で前をなぎ払う。何でもこなせる' },          // 柴田さん
  { w: 'red',    life: 2, spd: 1, atk: 1, note: '3方向に弾を撃つ。囲まれても強い' },          // サイバー
  { w: 'green',  life: 2, spd: 1, atk: 1, note: '敵を追いかける弾。ねらわなくても当たる' },    // ヤミさん
  { w: 'hammer', life: 4, spd: 2, atk: 1, note: 'ライフが多い力持ち。周り全部をたたく' },      // 北村さん
  { w: 'heal',   life: 2, spd: 2, atk: 1, note: '近くの仲間のライフを10秒ごとに1回復', aura: true },   // 山田さん
  { w: 'bow',    life: 2, spd: 2, atk: 3, note: '遠くまで届く矢。敵を貫く' },                  // 新藤さん
  { w: 'whip',   life: 3, spd: 2, atk: 3, note: '鞭で、少し離れた敵を打つ。前の細い範囲に届く' },   // 武田さん
  { w: 'axe',    life: 3, spd: 2, atk: 2, note: '投げた斧がブーメランのように戻る' },          // 菊地さん
  { w: 'rocket', life: 2, spd: 1, atk: 1, note: '少し先で爆発するロケット。まとめて大ダメージ' },   // 馬淵さん
];
const LEVEL_NAMES = ['', '遅い', 'ふつう', '早い', 'とても早い'];
const SPD_MULT = [1, .82, 1, 1.18, 1.35], ATK_MULT = [1, 1.35, 1, .78, .62];
// キャラ c の特性
const charStat = c => CHAR_STATS[c] || CHAR_STATS[0];
// キャラ c の武器・ライフの上限・攻撃の間かく
const charWeapon = c => charStat(c).w;
const charLife = c => charStat(c).life;
const cdOf = (c, w) => (WEAPONS[w] || WEAPONS.knife).cd * ATK_MULT[charStat(c).atk];
const W_IMGS = {};                       // pictures drawn in flight / on the ground: arrows, axes, the hammer's shockwave
for (const k of ['arrow', 'throwing_axe', 'big_hammer']) { const im = new Image(); im.src = 'assets/weapons/' + k + '.png'; W_IMGS[k] = im; }
// one food and one drink (from the おまけ set), and the battle's items (pictures: tools/gen_pvp_items.py)
const ITEMS = {
  food:    { name: 'ケーキ',         img: 'pickup_food',  text: 'ライフが1回復！', col: '255, 120, 140' },
  drink:   { name: 'メロンソーダ',   img: 'pickup_drink', text: '10秒間、足と攻撃が速くなる！', col: '120, 240, 140' },
  amulet:  { name: '守りのお守り',   img: 'pvp_amulet',   text: '攻撃を1回ふせぐ（12秒）', col: '255, 230, 140' },
  power:   { name: '力の実',         img: 'pvp_power',    text: '8秒間、攻撃が当たると＋1ダメージ！', col: '255, 90, 80' },
  cloak:   { name: '透明マント',     img: 'pvp_cloak',    text: '6秒間、相手からほとんど見えない（攻撃すると解ける）', col: '190, 150, 255' },
  iron:    { name: '鉄の靴',         img: 'pvp_iron',     text: '10秒間、風や流れに流されず、仕掛けも効かない', col: '200, 210, 225' },
  hpiece:  { name: 'ハートのかけら', img: 'pvp_hpiece',   text: 'この試合の間、ライフの上限＋1！', col: '255, 150, 180' },
  lantern: { name: '光るランタン',   img: 'pvp_lantern',  text: '15秒間、まわりが広く見える', col: '255, 240, 160' },
};
// 対戦の、しばらく効くアイテム：拾うと stats の [k] を今＋ms にする（net.js の statOut で b に入れて配る）
const PVP_BUFFS = {
  amulet:  { k: 'shieldUntil', ms: 12000, b: '', label: 'お守り' },    // (the light shield: statOut's sd)
  power:   { k: 'powUntil',    ms: 8000,  b: 'pw', label: '力' },
  cloak:   { k: 'cloakUntil',  ms: 6000,  b: 'ck', label: 'マント' },
  iron:    { k: 'ironUntil',   ms: 10000, b: 'ir', label: '鉄の靴' },
  lantern: { k: 'lightUntil',  ms: 15000, b: 'lt', label: 'ランタン' },
};
const BUFF_KEYS = ['pw', 'ck', 'ir', 'lt'];
// ストーリーのダウン：ウェーブの場所では10秒で起き上がる（ウェーブを倒せばもっと早く。ダンジョン・ボスの部屋・塔は8秒）
const STORY_DOWN_MS = 10000;
const FAST_MS = 10000, FAST_MULT = 1.6, FAST_ATK = .65;   // メロンソーダ：10秒間 足1.6倍・攻撃の間かく0.65倍（約1.5倍速く攻撃）
// その人の今の攻撃の間かく（メロンソーダ中は短い）
const cdNow = (c, w, fastUntil, now) => cdOf(c, w) * (now < (fastUntil || 0) ? FAST_ATK : 1);
const ITEM_IMGS = {}; for (const k in ITEMS) { const im = new Image(); im.src = 'assets/items/' + ITEMS[k].img + '.png'; ITEM_IMGS[k] = im; }
// enemies (assets: 0x72 DungeonTileset II, CC0) — sprites face right; feet at (x, y)
const ENEMY_TYPES = [
  { key: 'swampy',      name: 'スライム',   hp: 1,  spd: 24, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 13 },
  { key: 'goblin',      name: 'ゴブリン',   hp: 1,  spd: 44, fw: 16, fh: 16, sc: 1, hw: 5,  hh: 10 },
  { key: 'skelet',      name: 'ガイコツ',   hp: 3,  spd: 26, fw: 16, fh: 16, sc: 1, hw: 5,  hh: 14 },
  { key: 'necromancer', name: 'まじない師', hp: 2,  spd: 22, fw: 16, fh: 23, sc: 1, hw: 6,  hh: 15, shooter: true },
  { key: 'big_demon',   name: 'ボス',       hp: 30, spd: 20, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, boss: true },
  // 対戦の「大きな魔物」（倒すと秘宝を落とす）。drawn at final size, hw/hh already scaled
  { key: 'ogre',        name: 'オーガ',       hp: 12, spd: 22, fw: 32, fh: 36, sc: 1, hw: 10, hh: 26, mid: true },
  { key: 'masked_orc',  name: 'マスクオーク', hp: 12, spd: 34, fw: 16, fh: 23, sc: 2, hw: 12, hh: 32, mid: true },
  { key: 'big_zombie',  name: 'ゾンビ巨人',   hp: 16, spd: 18, fw: 32, fh: 36, sc: 1, hw: 9,  hh: 26, mid: true },
  { key: 'orc_shaman',  name: 'オーク呪術師', hp: 14, spd: 24, fw: 16, fh: 23, sc: 2, hw: 11, hh: 30, mid: true, shooter: true },
  { key: 'orc_warrior', name: 'オーク兵',     hp: 2,  spd: 34, fw: 16, fh: 23, sc: 1, hw: 5,  hh: 16 },   // 9: attacks the town
  { key: 'fire_demon',  name: '炎の魔人',     hp: 30, spd: 20, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, boss: true },   // 10: boss of 炎の神殿
  { key: 'fire_slime',  name: '炎のスライム', hp: 2,  spd: 30, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 13 },   // 11: 溶岩洞
  { key: 'roc',         name: '大怪鳥',       hp: 30, spd: 30, fw: 32, fh: 32, sc: 2, hw: 20, hh: 46, boss: true },   // 12: boss of 風の神殿
  { key: 'golem',       name: 'からくり巨兵', hp: 30, spd: 16, fw: 32, fh: 36, sc: 2, hw: 20, hh: 52, boss: true },   // 13: boss of 遺跡の奥
  { key: 'aqua_slime',  name: '水のスライム', hp: 2,  spd: 26, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 13 },   // 14: 滝の裏の洞窟 (and, made big, the boss of 水の神殿)
  { key: 'spark_slime', name: '雷のスライム', hp: 2,  spd: 36, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 13 },   // 15: 雷の遺跡
  { key: 'maou',        name: '魔王',         hp: 60, spd: 22, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, boss: true },   // 16: the demon lord of the new story
  { key: 'guard_light', name: '光の守護者',   hp: 60, spd: 20, fw: 32, fh: 36, sc: 2, hw: 20, hh: 52, boss: true },   // 17: 光の神殿 (after the story)
  { key: 'guard_dark',  name: '闇の守護者',   hp: 60, spd: 22, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, boss: true },   // 18: 闇の神殿 (after the story)
  // 天空の塔の魔物（fly = 空を飛ぶ：木や岩・水の上も行ける） / ai = 動き方（enemies.js の aiStep）
  { key: 'angel',       name: '天使兵',       hp: 3,  spd: 30, fw: 16, fh: 23, sc: 1, hw: 6,  hh: 15, fly: true, ai: 'angel' },        // 19: hovers, arrows of light
  { key: 'skybird',     name: '風の小鳥',     hp: 2,  spd: 50, fw: 16, fh: 16, sc: 1, hw: 6,  hh: 10, fly: true, ai: 'swoop' },        // 20: circles you, then swoops
  { key: 'cloudling',   name: '雲の精',       hp: 3,  spd: 18, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 12, fly: true, ai: 'rain' },         // 21: rains all around
  { key: 'pixie',       name: '雷の妖精',     hp: 2,  spd: 34, fw: 16, fh: 16, sc: 1, hw: 5,  hh: 11, fly: true, ai: 'blink' },        // 22: blinks next to you, lightning where you stand
  { key: 'archangel',   name: '大天使',       hp: 14, spd: 22, fw: 32, fh: 36, sc: 1, hw: 10, hh: 26, fly: true, mid: true, ai: 'archangel' },   // 23: fans of light, rings of feathers
  { key: 'seraph',      name: '熾天使',       hp: 50, spd: 26, fw: 32, fh: 36, sc: 2, hw: 20, hh: 52, fly: true, boss: true },            // 24: boss of 天空の塔 27F
  // 深淵の迷宮の魔物（地の底からわいてくる）
  { key: 'zombie',      name: 'ゾンビ',       hp: 4,  spd: 16, fw: 16, fh: 23, sc: 1, hw: 6,  hh: 15, ai: 'zombie', revive: .35 },        // 25: lunges; sometimes gets up again
  { key: 'mudslime',    name: '泥のスライム', hp: 3,  spd: 22, fw: 16, fh: 16, sc: 1, hw: 7,  hh: 12, split: 27 },                     // 26: splits into two small ones
  { key: 'mudlet',      name: '小さな泥',     hp: 1,  spd: 36, fw: 16, fh: 16, sc: .6, hw: 4, hh: 7 },                                 // 27
  { key: 'burrower',    name: '地中の亡者',   hp: 3,  spd: 46, fw: 16, fh: 16, sc: 1, hw: 6,  hh: 11, ai: 'burrow' },                    // 28: crawls under the ground (can't be hit), bursts up under you
  { key: 'bat',         name: 'コウモリ',     hp: 1,  spd: 62, fw: 16, fh: 16, sc: 1, hw: 6,  hh: 9,  fly: true, ai: 'flutter' },       // 29: fast and erratic
  { key: 'mudgolem',    name: '泥の巨人',     hp: 16, spd: 16, fw: 32, fh: 36, sc: 1, hw: 10, hh: 26, mid: true, ai: 'mudgolem' },       // 30: slams, makes mud slimes
  { key: 'zombie_king', name: '屍の大王',     hp: 50, spd: 18, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, boss: true },                      // 31: boss of 深淵の迷宮 地下27F
  // 塔と迷宮の新しいボス（2026-12-04）
  { key: 'stormcloud',  name: '雷雲の王',     hp: 50, spd: 24, fw: 32, fh: 36, sc: 2, hw: 22, hh: 50, fly: true, boss: true },   // 32: 天空 12F
  { key: 'skyknight',   name: '天空の騎士',   hp: 50, spd: 28, fw: 32, fh: 36, sc: 2, hw: 18, hh: 54, fly: true, boss: true },   // 33: 天空 18F
  { key: 'wyvern',      name: '風の竜',       hp: 50, spd: 30, fw: 32, fh: 36, sc: 2, hw: 22, hh: 52, fly: true, boss: true },   // 34: 天空 24F
  { key: 'dragon_light', name: '光の竜王',    hp: 60, spd: 24, fw: 32, fh: 36, sc: 2, hw: 22, hh: 56, fly: true, boss: true },   // 35: 天空 30F (the last)
  { key: 'sandworm',    name: '地底の大ミミズ', hp: 50, spd: 60, fw: 32, fh: 36, sc: 2, hw: 18, hh: 52, boss: true },             // 36: 深淵 12F
  { key: 'bogfrog',     name: '沼の大ガエル', hp: 50, spd: 18, fw: 32, fh: 36, sc: 2, hw: 24, hh: 48, boss: true },               // 37: 深淵 18F
  { key: 'bonedragon',  name: '骨の竜',       hp: 50, spd: 22, fw: 32, fh: 36, sc: 2, hw: 22, hh: 52, boss: true },               // 38: 深淵 24F
  { key: 'abyss_lord',  name: '深淵の主',     hp: 60, spd: 20, fw: 32, fh: 36, sc: 2, hw: 22, hh: 54, fly: true, boss: true },   // 39: 深淵 30F (the last)
];
const ENEMY_IMGS = ENEMY_TYPES.map(t => { const im = new Image(); im.src = 'assets/enemies/' + t.key + '.png'; return im; });
const MAX_ALIVE = 24, ENEMY_BULLET = '#b45cff';
const BOSS_NAMES = ['キングスライム', 'ゴブリンキング', 'ガイコツ大将', '大まじない師', '魔王'];
const BOSS_HP = [14, 16, 20, 16, 48];
BOSS_NAMES[9] = 'オーク隊長'; BOSS_HP[9] = 22;
BOSS_NAMES[10] = '炎の魔人'; BOSS_HP[10] = 40;
BOSS_NAMES[12] = '大怪鳥'; BOSS_HP[12] = 38; BOSS_NAMES[13] = 'からくり巨兵'; BOSS_HP[13] = 46; BOSS_NAMES[14] = '大海スライム'; BOSS_HP[14] = 42; BOSS_NAMES[16] = '魔王'; BOSS_HP[16] = 50; BOSS_NAMES[17] = '光の守護者'; BOSS_HP[17] = 60; BOSS_NAMES[18] = '闇の守護者'; BOSS_HP[18] = 60;
BOSS_NAMES[24] = '熾天使'; BOSS_HP[24] = 50; BOSS_NAMES[31] = '屍の大王'; BOSS_HP[31] = 50;
[[32, '雷雲の王'], [33, '天空の騎士'], [34, '風の竜'], [35, '光の竜王'], [36, '地底の大ミミズ'], [37, '沼の大ガエル'], [38, '骨の竜'], [39, '深淵の主']].forEach(([t, n]) => { BOSS_NAMES[t] = n; BOSS_HP[t] = 50; });
// size / hit box of an enemy (bosses are drawn 3x, the demon 2x)
function eDims(e) {
  const T = ENEMY_TYPES[e.type];
  if (!e.boss) return { sc: T.sc, hw: T.hw, hh: T.hh, r: T.mid ? 8 : 4 };
  const sc = T.boss ? T.sc : 3, k = sc / T.sc;
  return { sc, hw: T.hw * k, hh: T.hh * k, r: 10 };
}
const NPC_IMGS = {};
for (const k of ['doc', 'elf_f', 'elf_m', 'knight_m', 'knight_f', 'dwarf_m', 'dwarf_f', 'wizzard_f', 'lizard_m']) { const im = new Image(); im.src = 'assets/story/npc_' + k + '.png'; NPC_IMGS[k] = im; }
const KING_IMG = new Image(); KING_IMG.src = 'assets/story/king.png';

