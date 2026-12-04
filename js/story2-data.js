// ================================================================================================
// js/story2-data.js — ストーリー「四つの秘宝」のデータ（章・セリフ・場所・町の人・秘宝・合体技・塔）
// the castle in the middle, four towns (north 風 / east 雷 / south 炎 / west 水), their dungeons and treasures,
// the demon castle across the sea, and after the story: the sky island and the old city under the ground.
// (loaded 5/14: may use anything from the files loaded before it)
// ================================================================================================
const KINGDOM_NAME = 'ドット王国';
const STORY_NEW = {
  LAST_CH: 6,      // 1 = 序章 (castle defense); 2-5 = the four treasures; 6 = 魔王城 (7 光 / 8 闇: after the story)
  CH: {
    1: { title: '城の防衛戦', place: '城の広場',
      intro: [{ n: '兵士', t: '魔王の手下だ！ 東西南北の門から攻めてくるぞ、城を守れ！' }],
      bossLine: 'ガハハ！ この城はオーク隊長さまがいただく！',
      outro: [{ n: '兵士', t: 'やった、魔王の手下を追い返したぞ！' },
              { n: '兵士', t: '王様がお呼びだ。いったん城へもどろう！' }] },
    2: { title: '炎の秘宝', place: '炎の神殿',
      intro: [{ n: '炎の魔人', t: '秘宝がほしければ、この炎を越えてみよ！' }],
      bossLine: 'ゴオオ……燃えつきるがいい！',
      outro: [{ n: '', t: '炎の魔人を倒した！ 炎の秘宝を手に入れた！（部屋のみんなが使えます）' },
              { n: '', t: '「秘宝」ボタン（Qキー）で武器に付けて、攻撃ボタンを長押しして離すと、威力3倍の「ため攻撃」になる！' }] },
    3: { title: '風の秘宝', place: '風の神殿',
      intro: [{ n: '大怪鳥', t: 'ここは風の神殿。秘宝は、空の王であるわたしが守っている！' }],
      bossLine: 'キエエーッ！ 吹き飛ばしてくれる！',
      outro: [{ n: '', t: '大怪鳥を倒した！ 風の秘宝を手に入れた！（部屋のみんなが使えます）' },
              { n: '', t: '風の秘宝のため攻撃は、遠くまで届く。刀などの近い武器でも「風の刃」が飛んでいく！' }] },
    4: { title: '雷の秘宝', place: '遺跡の奥',
      intro: [{ n: '', t: '遺跡の奥で、古いからくりの巨人が動き出した！' }],
      bossLine: 'ガガ……シンニュウシャ、ハイジョ……',
      outro: [{ n: '', t: 'からくり巨兵を倒した！ 雷の秘宝を手に入れた！（部屋のみんなが使えます）' },
              { n: '', t: '雷の秘宝のため攻撃は、自分のまわりの広い範囲に雷を落とす！' }] },
    5: { title: '水の秘宝', place: '水の神殿',
      intro: [{ n: '', t: '神殿の泉から、大きなスライムがあらわれた！' }],
      bossLine: 'ぷるるん……秘宝はわたさないよ……',
      outro: [{ n: '', t: '大海スライムを倒した！ 水の秘宝を手に入れた！（部屋のみんなが使えます）' },
              { n: '', t: '水の秘宝のため攻撃は、近くの仲間（自分も）のライフを回復する！（5秒に1回まで）' }] },
    6: { title: '魔王の城', place: '玉座の間',
      intro: [{ n: '魔王', t: 'よくぞここまで来た。だが4つの秘宝の力など、わが闇の前では無力だ！' }],
      bossLine: 'さあ、かかってくるがいい！',
      outro: [{ n: '魔王', t: 'ば、ばかな……4つの秘宝が、ひとつになるとは……！' },
              { n: '', t: '魔王を倒した！ 光る門からお城へ帰ろう！' }] },
  },
  CH_LABELS: { 1: '序章', 2: '炎の章', 3: '風の章', 4: '雷の章', 5: '水の章', 6: '終章' },
  kingLines: c => !(c & 1)
    ? [{ n: '王様', t: '魔王の手下が城に攻めてきておる！ 城の前の広場で追い払ってくれ！' }]
    : !relicCount(c)
    ? [{ n: '王様', t: '海の向こうに見える黒い城が、魔王の城じゃ。' },
       { n: '王様', t: '魔王を倒すには、東西南北の町の近くにある4つの秘宝の力がいる。町の人に話を聞いてみてくれ。' }]
    : c & 32
    ? [{ n: '王様', t: '魔王を倒してくれて、本当にありがとう。そなたたちは国の英雄じゃ！' },
       { n: '王様', t: '……そういえば、城の広場の左右の階段から、空の島と地下の古代都市へ行けるそうじゃ。どちらにも手ごわい塔と迷宮があるらしい。' },
       { n: '王様', t: 'そこには光と闇の秘宝も眠っておるとか。光や闇の秘宝も、ほかの秘宝と合わせれば、新しい合体技になるはずじゃ。' }]
    : relicCount(c) >= 4
    ? [{ n: '王様', t: 'おお、4つの秘宝がすべてそろったか！ 秘宝の力で、海に橋がかかったぞ！' },
       { n: '王様', t: '城の広場の北東から、魔王の城へ渡れる。仲間と力を合わせて、魔王を倒してくれ！' },
       { n: '王様', t: '魔王には、ちがう秘宝を付けた仲間どうしで、近くで同時にため攻撃を出す「合体技」がよく効くぞ。' }]
    : [{ n: '王様', t: '秘宝を' + relicCount(c) + 'つ手に入れたか！ 残りは' + (4 - relicCount(c)) + 'つじゃ。' },
       { n: '王様', t: '秘宝は武器に付けて、ため攻撃で力を出すのじゃ。町の人の話もよく聞いてみるのじゃぞ。' },
       ...(relicCount(c) >= 2 ? [{ n: '王様', t: '秘宝が2つ以上あれば、合体技が使えるぞ。仲間とちがう秘宝を付けて、近くでいっしょにため攻撃をしてみよ！' }] : [])],
  ENDING: [{ n: '王様', t: 'おお……魔王を倒してくれたのか！' },
           { n: '王様', t: '4つの秘宝の力と、そなたたちの力が、ひとつになったのじゃな。' },
           { n: '王様', t: KINGDOM_NAME + 'に平和が戻った。そなたたちこそ、まことの英雄じゃ！ 国中で宴をひらこうぞ！' }],
  CH_WAVES: { 1: [[0, 1], [1, 9], [9, 2]], 2: [], 3: [], 4: [], 5: [], 6: [] },    // slimes and goblins, then orc soldiers, then skeletons (炎の神殿: straight to the boss)
  CH_BOSS: { 1: 9, 2: 10, 3: 12, 4: 13, 5: 14, 6: 16 },        // オーク隊長 / 炎の魔人 / 大怪鳥 / からくり巨兵 / 大海スライム
  SAVE_KEY: 'dotwalk_story_new_v1',
  CH_PLACE: { 1: 'k0', 2: 'fdb', 3: 'wdb', 4: 'tdb', 5: 'adb', 6: 'dcb' },
  START_SC: 'castle2', HUB: 'k0',
  // はじめてお城に来たときの、お話の始まり（自動で流れる）
  OPENING: [
    { n: '', t: '……ここはドット王国。東西南北の4つの秘宝に守られて、平和な日々が続いていた。' },
    { n: '', t: 'ところがある日、北東の海の向こうに、黒い城があらわれた。むかし秘宝の力で封じられた魔王が、よみがえったのだ。' },
    { n: '兵士', t: '王様、たいへんです！ 魔王の手下どもが、この城に攻めてきました！' },
    { n: '王様', t: 'なんと……！ おお、そなたたちは旅の者か。どうか力を貸してくれ！' },
    { n: '王様', t: '手下どもは、城の前の広場に押し寄せておる。下の扉から外へ出て、追い払ってくれ！' },
  ],
  // 城の防衛戦のあと、お城に戻ったときの王様の話（自動で流れる）
  AFTER_DEFENSE: [
    { n: '王様', t: 'よくぞ城を守ってくれた！ 心から礼を言うぞ。' },
    { n: '王様', t: 'じゃが、手下どもを送りこんだのは、海の向こうの黒い城にいる魔王じゃ。このままでは、また攻めてくるじゃろう。' },
    { n: '王様', t: '魔王の闇に勝つには、むかし魔王を封じた4つの秘宝の力が必要じゃ。' },
    { n: '王様', t: '秘宝は、東西南北の町の近くにねむっておる。北は風、東は雷、南は炎、西は水じゃ。町の人たちに話を聞いて、秘宝を探し出してくれ！ どの町から行ってもよいぞ。' },
    { n: '', t: '城の広場の、東西南北の門がひらいた！' },
  ],
  // the line in the top chip once the castle is safe (no single next place: the towns can be visited in any order)
  freeGoal: '4つの町で秘宝のうわさを聞こう',
};
// ストーリーの場所（つながり）
Object.assign(LINKS, {
  castle2: [['s', 'k0', 0]],
  k0: [['n', 'wv', 1, .3], ['e', 'tv', 1, .72], ['s', 'fv', 1], ['w', 'av', 1]],   // the gates open after the castle defense
  // the 5th item: a hidden way, plain until someone hears about it (save.info). It can always be walked through.
  wv: [['s', 'k0', 0], ['n', 'wd', 0, .5, 'wind']],
  tv: [['w', 'k0', 0]],                          // (雷の遺跡 is down the clock tower: SCENES.tv.doors)
  fv: [['n', 'k0', 0], ['s', 'fd', 0, .5, 'fire']],
  av: [['e', 'k0', 0], ['n', 'ad', 0, .5, 'water']],   // behind the waterfall
  fd: [['n', 'fv', 0], ['s', 'fdb', 0]], fdb: [['n', 'fd', 0]],
  wd: [['s', 'wv', 0], ['n', 'wdb', 0]], wdb: [['s', 'wd', 0]],
  td: [['n', 'tv', 0], ['s', 'tdb', 0]], tdb: [['n', 'td', 0]],
  ad: [['s', 'av', 0], ['n', 'adb', 0]], adb: [['s', 'ad', 0]],
  // 魔王の城: over the bridge from 城の広場 (the bridge is built in world.js once you have all four treasures)
  dc: [['s', 'k0', 0], ['n', 'dcb', 0]], dcb: [['s', 'dc', 0]],
});
// 秘宝が4つそろって、海に橋がかかっているか（自分の記録で決まる。橋の上を歩けるのも自分の記録しだい）
function bridgeOpen() { return relicCount(prog()) >= 4; }
AREA_PLACES.push('k0', 'fd', 'fdb', 'wd', 'wdb', 'td', 'tdb', 'ad', 'adb', 'dc', 'dcb');
// dungeons: monsters keep coming / the temples: straight to the boss
Object.assign(AREA_KIND, { fd: 'maze', fdb: 'bossroom', wd: 'maze', wdb: 'bossroom', td: 'maze', tdb: 'bossroom', ad: 'maze', adb: 'bossroom', dc: 'maze', dcb: 'bossroom' });
Object.assign(FIELD_CH, { k0: 1, fdb: 2, wdb: 3, tdb: 4, adb: 5, dcb: 6 });
// wiped out in a dungeon: wake up in its town
Object.assign(FIELD_BACK, { k0: 'castle2', fd: 'fv', fdb: 'fv', wd: 'wv', wdb: 'wv', td: 'tv', tdb: 'tv', ad: 'av', adb: 'av', dc: 'k0', dcb: 'k0' });
Object.assign(PLACE_NAME, { castle2: 'お城', k0: '城の広場', wv: '風の村', tv: '雷の町', fv: '炎の町', av: '水の町', fd: '溶岩洞', fdb: '炎の神殿',
  wd: '風の山道', wdb: '風の神殿', td: '雷の遺跡', tdb: '遺跡の奥', ad: '滝の裏の洞窟', adb: '水の神殿', dc: '魔王の城', dcb: '玉座の間' });
// 隠れた入口：だれかが町の人から聞くと、部屋のみんなに入口が光って見える
const INFO_TEXT = {
  fire: '溶岩洞の入口がわかった！ 炎の町の南のはずれ',
  wind: '風の山道の入口がわかった！ 風の村の北のはずれ',
  thunder: '雷の遺跡の入口がわかった！ 雷の町の時計塔を「しらべる」',
  water: '滝の裏の洞窟がわかった！ 水の町の北の滝',
};
// 秘宝：ため攻撃（長押しして離す）の効果。ch = 手に入る章、mult = 威力、rng / spd = 弾の届く距離・速さ
const RELICS = {
  fire:    { name: '炎の秘宝', short: '炎', ch: 2, mult: 3,   rng: 1.2, spd: 1.15, col: '255, 130, 40', text: '威力3倍' },
  wind:    { name: '風の秘宝', short: '風', ch: 3, mult: 1.5, rng: 2.4, spd: 1.5,  col: '120, 235, 170', text: '遠くまで届く', blade: true },
  thunder: { name: '雷の秘宝', short: '雷', ch: 4, mult: 1.5, rng: 1.2, spd: 1.15, col: '255, 230, 80', text: 'まわりに雷', zap: 76, zapDmg: 2 },
  water:   { name: '水の秘宝', short: '水', ch: 5, mult: 1.5, rng: 1.2, spd: 1.15, col: '90, 170, 255', text: '仲間を回復', heal: 76, healCd: 5000 },
};
const CHARGE_MS = 800;
// 合体技：違う秘宝を付けた2人が、近く（110px）で0.7秒以内にため攻撃を出すと発動。名前は秘宝の名前をABC順に「+」でつないだもの
const COMBOS = {
  'thunder+wind': { name: '嵐',       col: '200, 240, 255', text: '雷が敵から敵へ飛びうつる' },
  'fire+wind':    { name: '火炎旋風', col: '255, 150, 60',  text: 'まわりを炎の竜巻が焼きつくす' },
  'water+wind':   { name: '癒しの風', col: '150, 240, 210', text: 'この場所にいる仲間全員のライフ＋1', heal: true },
  'fire+thunder': { name: '爆雷',     col: '255, 210, 80',  text: '大爆発' },
  'thunder+water':{ name: '恵みの雨', col: '120, 190, 255', text: 'まわりの敵に雷、仲間はライフ＋1' },
  'fire+water':   { name: '蒸気',     col: '230, 230, 240', text: 'まわりの敵が3秒動けなくなり、仲間は2.5秒無敵' },
  // 光：仲間を強くする・助ける
  'fire+light':   { name: '聖火',     col: '255, 200, 110', text: 'まわりの敵を焼き、仲間は6秒間 攻撃1.5倍' },
  'light+wind':   { name: '光の羽',   col: '255, 248, 200', text: '8方向に光の刃が飛ぶ' },
  'light+thunder':{ name: '裁きの光', col: '255, 255, 225', text: 'いちばん強い敵に光の柱が落ちる' },
  'light+water':  { name: '聖なる泉', col: '190, 235, 255', text: 'まわりの仲間のライフ＋2、倒れた仲間も起き上がる', heal: true },
  // 闇：敵を弱らせる・吸い取る
  'dark+fire':    { name: '黒い炎',   col: '150, 70, 170',  text: 'まわりの敵が5秒間 燃え続ける' },
  'dark+wind':    { name: '闇の竜巻', col: '120, 85, 195',  text: 'まわりの敵をまん中へ吸い寄せる' },
  'dark+thunder': { name: '呪いの雷', col: '170, 110, 255', text: '雷が飛びうつり、当たった敵は弱る' },
  'dark+water':   { name: '命の吸収', col: '210, 90, 150',  text: '敵から吸い取った命で、仲間を回復' },
  // 光と闇
  'dark+light':   { name: '黄昏',     col: '235, 175, 255', text: 'バリアも打ち砕く、最強の一撃' },
};                // how long to hold the attack button for a charged attack
Object.assign(THEMES, {
  wind:    { g: ['#6a9a58', '#669554'], sp: ['#7cae68', '#58864a'], deco: 'flowers', b: '#dccb94', bs: ['#cbb87e', '#ebdcae'], deep: '#3d6b3a', shal: '#3f8fb0', foam: '#d7eef5', wave: null, shadow: 'rgba(20, 40, 18, .3)' },
  thunder: { g: ['#56656b', '#526167'], sp: ['#63737a', '#46545a'], deco: 'flowers', b: '#a9a59a', bs: ['#97938a', '#bbb7ab'], deep: '#2c3a40', shal: '#3f6f8a', foam: '#c9e2ee', wave: null, shadow: 'rgba(10, 16, 20, .35)' },
  fire:    { g: ['#8a6848', '#856344'], sp: ['#987454', '#73563a'], deco: 'flowers', b: '#c9905e', bs: ['#b67d4e', '#d9a372'], deep: '#5a2a1a', shal: '#a8481e', foam: '#ffc07a', wave: null, shadow: 'rgba(40, 14, 6, .35)' },
  lava:    { g: ['#3d3232', '#392e2e'], sp: ['#4a3c3a', '#2f2626'], deco: 'cracks', b: '#55443a', bs: ['#4a3a32', '#6a5446'], deep: '#8f2c16', shal: '#c24a1a', foam: '#ffb347', wave: 'rgba(255, 210, 120, .6)', shadow: 'rgba(0, 0, 0, .4)' },
  mountain:  { g: ['#6b7a5c', '#677658'], sp: ['#7a8a6a', '#59674c'], deco: 'flowers', b: '#9a9484', bs: ['#8a8474', '#aaa494'], deep: '#4f6474', shal: '#7d96a6', foam: '#e6f0f4', wave: 'rgba(240, 248, 255, .45)', shadow: 'rgba(14, 20, 24, .35)' },
  ruin:      { g: ['#6e6a62', '#6a665e'], sp: ['#7a766d', '#5a5750'], deco: 'cracks', b: '#47443f', bs: ['#3d3a36', '#56524c'], deep: '#120e16', shal: '#241c2c', foam: '#5a4a6a', wave: null, shadow: 'rgba(0, 0, 0, .45)' },
  cavewater: { g: ['#3c5458', '#3a5155'], sp: ['#466266', '#30464a'], deco: 'cracks', b: '#55706a', bs: ['#4a645e', '#628078'], deep: '#1d4a6e', shal: '#2f6f96', foam: '#bfe6f5', wave: 'rgba(200, 235, 250, .5)', shadow: 'rgba(0, 10, 14, .4)' },
  water:   { g: ['#4f8a6c', '#4b8568'], sp: ['#5c9a7a', '#3f7258'], deco: 'flowers', b: '#d3ccae', bs: ['#c2bb9c', '#e2dcc2'], deep: '#24607e', shal: '#3f8fb0', foam: '#d7eef5', wave: null, shadow: 'rgba(14, 34, 30, .3)' },
});
const TOWN_HOUSES = [[4, 3], [10, 3], [19, 3], [25, 3], [5, 15], [12, 15], [22, 15]];
Object.assign(SCENES, {
  castle2: { hall: true, w: 26, h: 20, theme: 'castle', out: 'k0',
             doors: [{ t: [5, 1], to: 'castle3', name: '王家の間の扉', look: 'royal', lock: 6 }] },   // the back wall, left of the throne: opens after the demon lord
  castle3: { royal: true, w: 16, h: 13, theme: 'castle', out: 'castle2' },   // 王家の間 (after the story): 王家の祠
  // 城の広場: the castle in the middle, a gate to a town on each side, and a bay in the north-east with
  // the demon castle on a far island (no bridge yet). Enemies of the castle defense come in from the gates.
  k0: { w: 64, h: 48, seed: 6001, oseed: 6002, theme: 'grass', fth: .74, pT: .18, pTl: .012, pR: .025, bay: true, keep: true, gateSpawn: true, noPortal: true },
  wv: { village: true, w: 46, h: 30, seed: 611, theme: 'wind', houses: TOWN_HOUSES },
  // the clock tower in the middle of 雷の町: しらべる to go down into the ruins (doors: [tile x, y in the village, to, info])
  tv: { village: true, w: 46, h: 30, seed: 612, theme: 'thunder', houses: TOWN_HOUSES, doors: [{ t: [15, 6], to: 'td', info: 'thunder', name: '時計塔' }] },
  fv: { village: true, w: 46, h: 30, seed: 613, theme: 'fire', houses: TOWN_HOUSES },
  av: { village: true, w: 46, h: 30, seed: 614, theme: 'water', houses: TOWN_HOUSES, falls: true },   // a waterfall over the hidden way north
  // 溶岩洞: lava pools (you cannot walk on them), fire bursting out of the floor, fire slimes that keep coming
  fd: { w: 56, h: 42, seed: 7101, oseed: 7102, theme: 'lava', fth: .7, pT: .03, pTl: .01, pR: .06, pools: .6, vents: true, mobs: [11, 11, 1, 2],
        arriveMsg: '溶岩洞だ！ 敵がどんどんわいてくる。地面が赤く光ったら炎が噴き出すぞ。奥の出口を目指そう' },
  // 風の山道: the wind changes direction every few seconds and pushes you along
  wd: { w: 58, h: 44, seed: 7301, oseed: 7302, theme: 'mountain', fth: .62, pT: .1, pTl: .03, pR: .1, wind: true, mobs: [1, 1, 0, 2],
        arriveMsg: '風の山道だ！ 強い風がふいて体が流される（風向きは画面の矢印）。山の上（北）の神殿を目指そう' },
  wdb: { w: 42, h: 32, seed: 7401, oseed: 7402, theme: 'mountain', fth: .8, pT: .04, pTl: .01, pR: .03 },
  // 雷の遺跡: dark (you see only around people), and the floor sends lightning along yellow lines
  td: { w: 56, h: 42, seed: 7501, oseed: 7502, theme: 'ruin', fth: .66, pT: .12, pTl: .03, pR: .05, dark: true, panels: true, mobs: [15, 15, 2, 3],
        arriveMsg: '雷の遺跡だ！ 中は暗い。床が黄色く光ったら電気が走るぞ。奥（南）を目指そう' },
  tdb: { w: 42, h: 32, seed: 7601, oseed: 7602, theme: 'ruin', fth: .8, pT: .05, pTl: .01, pR: .02 },
  // 滝の裏の洞窟: streams across the floor carry you sideways
  ad: { w: 56, h: 42, seed: 7701, oseed: 7702, theme: 'cavewater', fth: .66, pT: .04, pTl: .01, pR: .08, currents: true, mobs: [14, 14, 1, 2],
        arriveMsg: '滝の裏の洞窟だ！ 青い水の流れに乗ると流される。奥（北）の神殿を目指そう' },
  adb: { w: 42, h: 32, seed: 7801, oseed: 7802, theme: 'cavewater', fth: .8, pT: .02, pTl: .01, pR: .03, pools: .84 },
  // 魔王の城: monsters of every land keep coming, fire bursts from the floor / 玉座の間: the last fight
  dc: { w: 56, h: 42, seed: 7901, oseed: 7902, theme: 'demon', fth: .62, pT: .1, pTl: .015, pR: .05, vents: true, mobs: [11, 15, 14, 2, 3, 9],
        arriveMsg: '魔王の城だ！ 4つの地方の魔物がわいてくる。足もとが赤く光ったら離れよう。奥（北）の玉座の間を目指そう' },
  dcb: { w: 44, h: 34, seed: 8001, oseed: 8002, theme: 'demon', fth: .8, pT: .03, pTl: .01, pR: .02 },
  fdb: { w: 42, h: 32, seed: 7201, oseed: 7202, theme: 'lava', fth: .7, pT: .02, pTl: .01, pR: .03, pools: .86 },   // a wide floor for the boss fight
});
// 村人（tx, ty は村の中の位置）。秘宝のありかのうわさ
Object.assign(NPC_DEFS, {
  castle2: [
    // attack: what they say while the castle is under attack (before the castle defense is won)
    { k: 'doc', n: '大臣', tx: 17, ty: 7, lines: ['城の前の広場から、東西南北の門を通って4つの町へ行けますぞ。'],
      attack: ['魔王の手下どもが、城の前の広場まで押し寄せておりますぞ！ どうか追い払ってくだされ！'] },
    { k: 'knight_f', n: '近衛兵', tx: 8, ty: 8, lines: ['秘宝は「秘宝」ボタン（Qキー）で付けかえられる。敵に合わせて使い分けるのだ。'],
      attack: ['わたしたち近衛兵は、王様のおそばを離れられない。広場の敵は、そなたたちに頼んだぞ！'] },
    { k: 'knight_m', n: 'お城の兵士', tx: 9, ty: 15, lines: ['この下の扉を出ると、城の前の広場だ。'] },
    { k: 'elf_f', n: '侍女', tx: 18, ty: 15, lines: ['秘宝が4つそろうと、海に橋がかかるという言い伝えがあるんですよ。'],
      attack: ['外から魔物の声が……こわいです。どうか、お城を守ってください！'] },
  ],
  wv: [
    { k: 'doc', n: '村長', tx: 8, ty: 8, info: 'wind', lines: ['山の上に、風の秘宝をまつった神殿があるそうじゃ。攻撃が遠くまで届くようになるらしい。', '山道へは、村の北のはずれの林のすき間から行けるぞ。'] },
    { k: 'dwarf_m', n: '風車番', tx: 23, ty: 8, lines: ['ここは風車の村。山からいつも強い風がふいてくるんだ。'] },
    { k: 'elf_f', n: '羊飼い', tx: 18, ty: 14, lines: ['風の秘宝があれば、攻撃が遠くまでとどくようになるらしいよ。'] },
    { k: 'knight_m', n: '旅人', tx: 27, ty: 14, lines: ['山道では風向きがころころ変わる。流されて敵の群れに突っこまないようにな。'] },
  ],
  tv: [
    { k: 'dwarf_m', n: 'からくり職人', tx: 8, ty: 8, info: 'thunder', lines: ['町の時計塔の地下に古い遺跡があって、雷の秘宝が眠っているという話だ。', '時計塔を「しらべる」と、地下へ下りる階段があるぞ。'] },
    { k: 'elf_f', n: '発明家の娘', tx: 23, ty: 8, lines: ['雷の秘宝は、まわりの広い範囲に攻撃がとどくんだって！'] },
    { k: 'knight_f', n: '町の衛兵', tx: 18, ty: 14, lines: ['遺跡の中は真っ暗だ。仲間からはなれるなよ。床が黄色く光ったら、その上からどくんだ。'] },
    { k: 'elf_m', n: '少年', tx: 27, ty: 14, lines: ['時計塔の鐘が鳴ると、ビリビリって音がするんだよ。'] },
  ],
  fv: [
    { k: 'dwarf_m', n: '鍛冶屋', tx: 8, ty: 8, info: 'fire', lines: ['火山の溶岩洞の奥の神殿に、炎の秘宝があるそうだ。攻撃の威力がぐんと上がるらしい。', '溶岩洞へは、町の南のはずれの林のすき間から下りられるぞ。'] },
    { k: 'dwarf_f', n: '鍛冶屋のおかみ', tx: 23, ty: 8, lines: ['神殿の炎の魔人は、地面を赤く光らせてから火をふき上げるらしいよ。光ったらすぐ逃げるんだよ。'] },
    { k: 'knight_m', n: '町の衛兵', tx: 18, ty: 14, lines: ['溶岩洞の中では、足もとが赤く光ったら炎が噴き出す。立ち止まるな！'] },
    { k: 'elf_m', n: '町の子', tx: 27, ty: 14, lines: ['鍛冶屋のおじさんは、溶岩洞への道を知ってるんだって！'] },
  ],
  av: [
    { k: 'wizzard_f', n: '治療院の先生', tx: 8, ty: 8, info: 'water', lines: ['町の北の滝の裏に洞窟があって、水の秘宝がまつられていると聞きます。', '滝の水の中を、そのまま北へ歩いていけば入れますよ。'] },
    { k: 'elf_m', n: '漁師', tx: 23, ty: 8, lines: ['水の秘宝には、仲間の傷をいやす力があるそうだ。'] },
    { k: 'lizard_m', n: '舟乗り', tx: 18, ty: 14, lines: ['広場の北東の海の向こうに、黒い城が見えるだろう？ あれが魔王の城さ。'] },
    { k: 'elf_f', n: '町の娘', tx: 27, ty: 14, lines: ['神殿の大きなスライムは、小さなスライムに体を治してもらうんだって。小さいほうから倒すといいよ。'] },
  ],
});

// 章の呼び名（1章は「序章」）
function chLabel(ch) { return STORY_NEW.CH_LABELS[ch] || '第' + ch + '章'; }

// ================================================================================================
// クリア後のお楽しみ：空の島（天空の塔）と地下の古代都市（深淵の迷宮）
// 魔王を倒した人だけ、城の広場のお城の左右の階段から行ける。塔・迷宮は3階ごとにボス（ほかの階は雑魚の群れ）。
// 塔・迷宮で1回やられると、町の人が秘宝のありかを教えてくれる（神殿の封印がとける）。
// ================================================================================================
Object.assign(STORY_NEW.CH, {
  7: { title: '光の秘宝', place: '光の神殿',
    intro: [{ n: '光の守護者', t: '魔王を倒した者たちか……ならば、その力をためさせてもらおう！' }],
    bossLine: '光よ、わが剣となれ！',
    outro: [{ n: '', t: '光の守護者を倒した！ 光の秘宝を手に入れた！（部屋のみんなが使えます）' },
            { n: '', t: '光の秘宝のため攻撃は、まわりの仲間（自分も）の攻撃力を6秒間1.5倍にする！' }] },
  8: { title: '闇の秘宝', place: '闇の神殿',
    intro: [{ n: '闇の守護者', t: '魔王の闇とは別の、古い闇……それを手にする覚悟はあるか！' }],
    bossLine: '深き闇にのまれるがいい……',
    outro: [{ n: '', t: '闇の守護者を倒した！ 闇の秘宝を手に入れた！（部屋のみんなが使えます）' },
            { n: '', t: '闇の秘宝のため攻撃が当たった敵は、6秒間弱って、受けるダメージが1.5倍になる！' }] },
});
Object.assign(STORY_NEW.CH_LABELS, { 7: '光の章', 8: '闇の章' });
Object.assign(STORY_NEW.CH_WAVES, { 7: [], 8: [] });
Object.assign(STORY_NEW.CH_BOSS, { 7: 17, 8: 18 });
Object.assign(STORY_NEW.CH_PLACE, { 7: 'skyR', 8: 'underR' });
Object.assign(RELICS, {
  light: { name: '光の秘宝', short: '光', ch: 7, mult: 1.5, rng: 1.2, spd: 1.15, col: '255, 244, 170', text: '仲間に盾（1回分・8秒）＋攻撃1.3倍（6秒）', buff: 90, buffMs: 6000, buffMul: 1.3, shieldMs: 8000 },
  dark:  { name: '闇の秘宝', short: '闇', ch: 8, mult: 1.5, rng: 1.2, spd: 1.15, col: '170, 110, 255', text: '当たった敵が弱る（6秒）', weaken: 6000 },
});
Object.assign(INFO_TEXT, {
  light: '光の神殿の封印がとけた！ 空の島の東のはずれ',
  dark: '闇の神殿の封印がとけた！ 地下都市の西のはずれ',
});
// 塔・迷宮：bosses = 3階ごとに出るボスの順番（10体を1回ずつ）、mobs = ボスのお供、info = やられると聞ける秘宝の情報、back = 戻る町
// 塔・迷宮：30階で制覇。ボスは体力少なめで、時間がたつほど怒る（怒りの段階 0〜5）
const TOWER_TOP = 30;
const RAGE_MAX = 5;
const rageGap = f => Math.max(12000, 20000 - 900 * (f - 1));   // ms until the next stage of anger (deeper floors: sooner)
const BOSS_EVERY = 3;
const towerBossHp = k => 24 + 7 * (k - 1);   // the k-th boss of a tower (1人のとき): 24, 31, 38 … 87   // 3・6・9…30階がボスの階（10体のボスが1回ずつ）。ほかの階は雑魚の群れ
// floors = ボスの間の雑魚の階の組み合わせ（2階ずつ。m = 雑魚、e = 強めの雑魚＝大きな魔物、各階に1〜2体）
// 協力モード（塔・迷宮チャレンジ）：15階まで。ボスは coop の5体（3・6・9・12・15階）。強さは塔の2倍の階と同じ（1階＝1階、15階＝29階）
const COOP_TOP = 15;
const towerFe = f => mode === 'coop' ? 2 * f - 1 : f;
// 協力の最高記録（このブラウザ。ストーリーとは別で、塔と迷宮で1つ）
const COOP_KEY = 'dotwalk_coop_best';
function coopBest() { try { return Math.max(0, parseInt(localStorage.getItem(COOP_KEY), 10) || 0); } catch (e) { return 0; } }
const TOWERS = {
  // 天空の塔：空を飛ぶ魔物（19 天使兵・20 風の小鳥・21 雲の精・22 雷の妖精・23 大天使）。ボスの半分は塔のボス：12階 雷雲の王(32)・18階 天空の騎士(33)・24階 風の竜(34)・27階 熾天使(24)・30階 光の竜王(35)
  skyT:   { key: 'sky', name: '天空の塔', back: 'sky', info: 'light', bosses: [0, 1, 3, 32, 9, 33, 12, 34, 24, 35], coop: [0, 32, 33, 34, 35], mobs: [20, 19, 21],
            floors: [{ m: [21, 20] }, { m: [20, 19] }, { m: [19, 21, 0] }, { m: [22, 20] }, { m: [19, 22, 21], e: [23] },
                     { m: [20, 22, 15], e: [23] }, { m: [19, 21, 22], e: [23] }, { m: [20, 19, 22], e: [23, 5] }, { m: [19, 20, 21, 22], e: [23] }, { m: [19, 20, 21, 22], e: [23, 23] }] },
  // 深淵の迷宮：地の底からわく魔物（25 ゾンビ・26 泥のスライム・28 地中の亡者・29 コウモリ・30 泥の巨人）。ボスの半分は迷宮のボス：12階 地底の大ミミズ(36)・18階 沼の大ガエル(37)・24階 骨の竜(38)・27階 屍の大王(31)・30階 深淵の主(39)
  underT: { key: 'under', name: '深淵の迷宮', back: 'under', info: 'dark', bosses: [1, 0, 2, 36, 9, 37, 14, 38, 31, 39], coop: [1, 36, 37, 38, 39], mobs: [25, 29, 26],
            floors: [{ m: [29, 26] }, { m: [25, 29] }, { m: [26, 28, 2] }, { m: [25, 28, 29] }, { m: [28, 26, 25], e: [30] },
                     { m: [25, 29, 28], e: [30] }, { m: [26, 28, 29], e: [7] }, { m: [25, 26, 28], e: [30, 7] }, { m: [25, 26, 28, 29], e: [30] }, { m: [25, 26, 28, 29], e: [30, 30] }] },
};
Object.assign(LINKS, {
  sky: [['n', 'skyT', 0], ['e', 'skyR', 0, .5, 'light']],        // (back down: the cloud stairs, SCENES.sky.doors)
  skyT: [['s', 'sky', 0]], skyR: [['w', 'sky', 0]],
  under: [['s', 'underT', 0], ['w', 'underR', 0, .5, 'dark']],   // (back up: the old stairs, SCENES.under.doors)
  underT: [['n', 'under', 0]], underR: [['e', 'under', 0]],
});
AREA_PLACES.push('skyT', 'underT', 'skyR', 'underR');
Object.assign(AREA_KIND, { skyT: 'tower', underT: 'tower', skyR: 'bossroom', underR: 'bossroom' });
Object.assign(FIELD_CH, { skyR: 7, underR: 8 });
Object.assign(FIELD_BACK, { skyT: 'sky', skyR: 'sky', underT: 'under', underR: 'under' });
Object.assign(PLACE_NAME, { sky: '空の島', skyT: '天空の塔', skyR: '光の神殿', under: '地下の古代都市', underT: '深淵の迷宮', underR: '闇の神殿' });
Object.assign(THEMES, {
  sky:       { g: ['#bfe3b0', '#b9dcaa'], sp: ['#cdeebf', '#a5cc96'], deco: 'flowers', b: '#f2efe2', bs: ['#e4e0cf', '#ffffff'], deep: '#8fc6f0', shal: '#b7dcf7', foam: '#ffffff', wave: 'rgba(255, 255, 255, .6)', shadow: 'rgba(40, 70, 100, .25)' },
  undercity: { g: ['#3c4155', '#393e51'], sp: ['#474d63', '#2f3446'], deco: 'cracks', b: '#565c74', bs: ['#4a4f66', '#636a84'], deep: '#07060c', shal: '#151325', foam: '#5b4f8a', wave: null, shadow: 'rgba(0, 0, 0, .45)' },
});
Object.assign(SCENES, {
  // the two staircases beside the castle (only for those who beat the demon lord)
  sky: { village: true, w: 46, h: 30, seed: 621, theme: 'sky', houses: TOWN_HOUSES, sealHidden: true, boards: [{ t: [12, 2], key: 'sky' }],   // the record sign, by the way to the tower
         doors: [{ t: [4, 9], to: 'k0', name: '雲の階段', look: 'skydown' }] },
  under: { village: true, w: 46, h: 30, seed: 622, theme: 'undercity', houses: TOWN_HOUSES, sealHidden: true, boards: [{ t: [19, 19], key: 'under' }],
           doors: [{ t: [4, 9], to: 'k0', name: '地上への階段', look: 'underup' }] },
  skyT: { w: 44, h: 34, seed: 8101, oseed: 8102, theme: 'sky', fth: .78, pT: .02, pTl: .01, pR: .03, arriveMsg: '天空の塔だ！ 3階ごとにボス、ほかの階には魔物の群れ。どこまでのぼれるか！' },
  underT: { w: 44, h: 34, seed: 8201, oseed: 8202, theme: 'undercity', fth: .78, pT: .02, pTl: .01, pR: .04, arriveMsg: '深淵の迷宮だ！ 3階ごとにボス、ほかの階には魔物の群れ。どこまでおりられるか！' },
  skyR: { w: 42, h: 32, seed: 8301, oseed: 8302, theme: 'sky', fth: .8, pT: .02, pTl: .01, pR: .02 },
  underR: { w: 42, h: 32, seed: 8401, oseed: 8402, theme: 'undercity', fth: .8, pT: .02, pTl: .01, pR: .02 },
});
// 城の広場の、お城の左（空へ）と右（地下へ）の階段。魔王を倒すまでは見えない
SCENES.k0.doors = [{ t: [24, 19], to: 'sky', name: '雲の階段', look: 'sky', need: 'end' }, { t: [39, 19], to: 'under', name: '地下への階段', look: 'under', need: 'end' }];
// 町の人（after = 塔・迷宮で一度やられて、秘宝のことを聞けるようになってからのセリフ）
Object.assign(NPC_DEFS, {
  sky: [
    { k: 'dwarf_m', n: '塔の挑戦者', tx: 13, ty: 3, dyn: () => towerTalk('sky') },   // in front of the record sign
    { k: 'doc', n: '雲の長老', tx: 8, ty: 8, lines: ['魔王がいなくなって、この空の島も目を覚ました。北の天空の塔では、3階ごとに強い番人が待っておる。'],
      afterInfo: 'light', after: ['塔に挑んだか……。その勇気に免じて教えよう。島の東の神殿に、光の秘宝がねむっておる。封印はもうとけたはずじゃ。'] },
    { k: 'elf_f', n: '空の住人', tx: 23, ty: 8, lines: ['天空の塔は、のぼるほど番人が強くなるの。てっぺんの30階まで行けるかな？'] },
    { k: 'knight_m', n: '塔の番兵', tx: 18, ty: 14, lines: ['塔でやられても、この島で目をさます。何度でも挑むがよい。', '塔は30階まで。番人は時がたつほど怒り狂う。光の盾と闇の力で、怒りをしずめながら戦うのだ。'] },
    { k: 'elf_m', n: '旅の詩人', tx: 27, ty: 14, lines: ['東の神殿の扉は、ふしぎな光で閉ざされている……長老なら何か知っているかも。'],
      afterInfo: 'light', after: ['東の神殿の扉が開いたそうだ！ 光の秘宝は、仲間の力を引き出すという。'] },
  ],
  under: [
    { k: 'knight_m', n: '迷宮の挑戦者', tx: 20, ty: 18, dyn: () => towerTalk('under') },   // in front of the record sign
    { k: 'wizzard_f', n: '地下の賢者', tx: 8, ty: 8, lines: ['ここは忘れられた古代都市。南の深淵の迷宮は地下30階まで、おりるほど強い番人が待っておる。'],
      afterInfo: 'dark', after: ['迷宮に挑んだか……。ならば教えよう。都市の西の神殿に、闇の秘宝がねむっている。封印はもうとけたはずだ。'] },
    { k: 'dwarf_m', n: '鉱夫', tx: 23, ty: 8, lines: ['魔王がいなくなって、地上への階段がまた開いたんだ。ひさしぶりに外の人を見たよ。'] },
    { k: 'knight_f', n: '迷宮の番兵', tx: 18, ty: 14, lines: ['迷宮でやられても、この都市で目をさます。何度でも挑むがいい。', '迷宮は地下30階まで。番人は時がたつほど怒り狂う。雷で時をかせぎ、闇で怒りをしずめるといい。'] },
    { k: 'elf_f', n: '古代都市の住人', tx: 27, ty: 14, lines: ['西の神殿の扉は、黒い霧で閉ざされているの。賢者さまなら何か知っているかも。'],
      afterInfo: 'dark', after: ['西の神殿の黒い霧が晴れたんだって！ 闇の秘宝は、敵を弱らせる力があるそうよ。'] },
  ],
});

// ================================================================================================
// 秘宝で開く扉（5か所）：扉の前の2つの台に、決まった秘宝のため攻撃を当てると扉が開く。奥にごほうび（1人1つ、記録に残る）
//   to: the door is an exit to a small side room (the reward lies there) / shrine: a little shrine in a town (しらべる to take it)
//   spots: the two stands' tiles in the town (village coordinates)
// ================================================================================================
const SEALS = {
  fd: { to: 'fdx', sw: [['fire', 'torch'], ['water', 'basin']], hint: '古い石の扉が閉まっている。そばの燭台と水の器……炎と水の力で開くらしい' },
  wd: { to: 'wdx', sw: [['wind', 'mill'], ['thunder', 'coil']], hint: '古い鉄の扉が閉まっている。そばの風車と雷の装置……風と雷の力で開くらしい' },
  tv: { shrine: [26, 16], spots: [[24, 18], [29, 18]], gear: 'map', name: '古い祠', sw: [['fire', 'torch'], ['wind', 'mill']], hint: '古い祠の扉が閉まっている。そばの燭台と風車……炎と風の力で開くらしい' },
  av: { shrine: [26, 16], spots: [[24, 18], [29, 18]], gear: 'book', name: '水辺の祠', sw: [['fire', 'torch'], ['thunder', 'coil']], hint: '水辺の祠の扉が閉まっている。そばの燭台と雷の装置……炎と雷の力で開くらしい' },
  // 王家の間（お城の王の間の左奥の扉から。魔王を倒すと入れる）：光と闇の秘宝で開く
  castle3: { shrine: [7, 4], spots: [[5, 6], [10, 6]], gear: 'might', name: '王家の祠', sw: [['light', 'lightp'], ['dark', 'darkp']], hint: '王家の祠の扉が閉まっている。そばの光の台座と闇の台座……光と闇の力で開くらしい' },
};
const SWITCH_TEXT = { torch: '燭台に火がともった！', basin: '水の器が満ちた！', mill: '風車が回りだした！', coil: '雷の装置が動きだした！', lightp: '光の台座が輝きだした！', darkp: '闇の台座に黒い炎がともった！' };
// ごほうび（ストーリーの中だけで効く）
const GEAR = {
  heart: { name: 'いのちのハート', text: 'ライフの上限が1つ増えた（ストーリーで、ずっと）' },
  shoes: { name: '風の靴', text: '歩く速さ・走る速さが上がった（ストーリーで、ずっと）' },
  map:   { name: '古代の地図', text: '画面の左下に、いる場所の地図が出るようになった（右下の「地図」で出す・しまう）' },
  book:  { name: '合体技図鑑', text: '見た合体技が書きとめられる（右下の「合体技」・Cキー）' },
  might: { name: '勇者の紋章', text: '攻撃力が上がった（1.2倍。ため攻撃・合体技も。ストーリーで、ずっと）' },
};
const SHOES_MULT = 1.18;               // the same step as ふつう → 早い
const MIGHT_MULT = 1.2;                // 勇者の紋章: every hit you make in the story
LINKS.fd.push(['e', 'fdx', 0]); LINKS.wd.push(['e', 'wdx', 0]);
Object.assign(LINKS, { fdx: [['w', 'fd', 0]], wdx: [['w', 'wd', 0]] });
Object.assign(PLACE_NAME, { fdx: '溶岩洞のわき道', wdx: '風の山道のわき道', castle3: '王家の間' });
LINKS.castle3 = [['s', 'castle2', 0]];   // only for the guide (the next goal) — the room builds its own door out
Object.assign(SCENES, {
  fdx: { w: 30, h: 22, seed: 7121, oseed: 7122, theme: 'lava', fth: .8, pT: .02, pTl: .01, pR: .05, reward: 'heart', arriveMsg: '奥の台に、何かが光っている……' },
  wdx: { w: 30, h: 22, seed: 7321, oseed: 7322, theme: 'mountain', fth: .7, pT: .08, pTl: .02, pR: .08, reward: 'shoes', arriveMsg: '奥の台に、何かが光っている……' },
});
NPC_DEFS.fv.find(n => n.n === '町の衛兵').lines.push('溶岩洞の東のはずれに、古い石の扉があるらしい。炎と水の力がないと開かないそうだ。');
NPC_DEFS.wv.find(n => n.n === '風車番').lines.push('風の山道の東に、風車のついた古い扉があるんだ。風と雷の力で開くって、じいさんが言ってたよ。');
NPC_DEFS.tv.find(n => n.n === '少年').lines.push('町の南東のすみに古い祠があるでしょ？ 中には、どこにいても道がわかる「古代の地図」があるんだって。炎と風の力で開くらしいよ。');
NPC_DEFS.castle2.find(n => n.n === '大臣').lines.push('王の間の左奥の扉は「王家の間」。魔王を倒した勇者にだけ開かれる部屋ですぞ。', '王家の間の「王家の祠」には、勇者の力をさずける紋章がまつられておる。光と闇の秘宝がそろわねば、祠の扉は開かぬそうですぞ。');
NPC_DEFS.av.find(n => n.n === '町の娘').lines.push('町の南東のすみの祠には、合体技を書きとめる「合体技図鑑」がしまってあるそうよ。炎と雷の力で扉が開くんだって。');

// ---- ゲームが使う章の設定と記録 ------------------------------------------
const { LAST_CH, CH, kingLines, ENDING, CH_WAVES, CH_BOSS, SAVE_KEY, CH_PLACE, START_SC, HUB } = STORY_NEW;
let save = loadSave();
