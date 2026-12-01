// ================================================================================================
// js/story2-data.js — 新ストーリー「四つの秘宝」のデータと、ストーリーの切りかえ（useStory）
// the castle in the middle, four towns (north 風 / east 雷 / south 炎 / west 水) and the demon castle
// across the sea. Step 1: the castle defense (序章) and the four towns. The dungeons and treasures come next.
// (loaded 4/13: may use anything from the files loaded before it)
// ================================================================================================
const STORY_NEW = {
  KINGDOM: 'ドット王国', LAST_CH: 6, KEY_CH: 99,      // 1 = 序章 (castle defense); 2-5 = the four treasures (to come); 6 = 魔王城
  CH: {
    1: { title: '城の防衛戦', place: '城の広場',
      intro: [{ n: '兵士', t: '魔王の手下だ！ 東西南北の門から攻めてくるぞ、城を守れ！' }],
      bossLine: 'ガハハ！ この城はオーク隊長さまがいただく！',
      outro: [{ n: '兵士', t: 'やった、魔王の手下を追い返したぞ！' },
              { n: '', t: '東西南北の門がひらいた！ 4つの町で秘宝のうわさを聞いてみよう' }] },
    2: { title: '炎の秘宝', place: '炎の神殿',
      intro: [{ n: '炎の魔人', t: '秘宝がほしければ、この炎を越えてみよ！' }],
      bossLine: 'ゴオオ……燃えつきるがいい！',
      outro: [{ n: '', t: '炎の魔人を倒した！ 炎の秘宝を手に入れた！（部屋のみんなが使えます）' },
              { n: '', t: '「秘宝」ボタン（Qキー）で武器に付けて、攻撃ボタンを長押しして離すと、威力3倍の「ため攻撃」になる！' }] },
  },
  CH_LABELS: { 1: '序章', 2: '炎の章', 3: '風の章', 4: '雷の章', 5: '水の章', 6: '終章' },
  kingLines: c => !(c & 1)
    ? [{ n: '王様', t: '魔王の手下が城に攻めてきておる！ 城の前の広場で追い払ってくれ！' }]
    : !relicCount(c)
    ? [{ n: '王様', t: '海の向こうに見える黒い城が、魔王の城じゃ。' },
       { n: '王様', t: '魔王を倒すには、東西南北の町の近くにある4つの秘宝の力がいる。町の人に話を聞いてみてくれ。' }]
    : [{ n: '王様', t: '秘宝を' + relicCount(c) + 'つ手に入れたか！ 残りは' + (4 - relicCount(c)) + 'つじゃ。' },
       { n: '王様', t: '秘宝は武器に付けて、ため攻撃で力を出すのじゃ。町の人の話もよく聞いてみるのじゃぞ。' }],
  ENDING: [{ n: '王様', t: '魔王を倒してくれたのか！ 国に平和が戻ったぞ。' }],
  CH_WAVES: { 1: [[0, 1], [1, 9], [9, 2]], 2: [] },    // slimes and goblins, then orc soldiers, then skeletons (炎の神殿: straight to the boss)
  CH_BOSS: { 1: 9, 2: 10 },                             // オーク隊長 / 炎の魔人
  MID_FOR_CH: {}, CH_POOL: {},
  SAVE_KEY: 'dotwalk_story_new_v1',
  CH_PLACE: { 1: 'k0', 2: 'fdb' },
  START_SC: 'castle2', HUB: 'k0',
  // the line in the top chip once the castle is safe (no single next place: the towns can be visited in any order)
  freeGoal: '4つの町で秘宝のうわさを聞こう',
};
// 新ストーリーの場所（場所の名前は旧ストーリーと重ならない）
Object.assign(LINKS, {
  castle2: [['s', 'k0', 0]],
  k0: [['n', 'wv', 1, .3], ['e', 'tv', 1, .72], ['s', 'fv', 1], ['w', 'av', 1]],   // the gates open after the castle defense
  wv: [['s', 'k0', 0]], tv: [['w', 'k0', 0]], av: [['e', 'k0', 0]],
  // the 5th item: a hidden way, plain until someone hears about it (save.info). It can always be walked through.
  fv: [['n', 'k0', 0], ['s', 'fd', 0, .5, 'fire']],
  fd: [['n', 'fv', 0], ['s', 'fdb', 0]],
  fdb: [['n', 'fd', 0]],
});
AREA_PLACES.push('k0', 'fd', 'fdb');
Object.assign(AREA_KIND, { fd: 'maze', fdb: 'bossroom' });   // 溶岩洞: monsters keep coming / 炎の神殿: straight to the boss
Object.assign(FIELD_CH, { k0: 1, fdb: 2 });
Object.assign(FIELD_BACK, { k0: 'castle2', fd: 'fv', fdb: 'fv' });   // wiped out in the volcano: wake up in 炎の町
Object.assign(PLACE_NAME, { castle2: 'お城', k0: '城の広場', wv: '風の村', tv: '雷の町', fv: '炎の町', av: '水の町', fd: '溶岩洞', fdb: '炎の神殿' });
// 隠れた入口：だれかが町の人から聞くと、部屋のみんなに入口が光って見える
const INFO_TEXT = { fire: '溶岩洞の入口がわかった！ 炎の町の南のはずれ' };
// 秘宝：ため攻撃（長押しして離す）の効果。ch = 手に入る章
const RELICS = {
  fire: { name: '炎の秘宝', short: '炎', ch: 2, mult: 3, col: '255, 130, 40', text: '威力3倍' },
};
const CHARGE_MS = 800;                // how long to hold the attack button for a charged attack
Object.assign(THEMES, {
  wind:    { g: ['#6a9a58', '#669554'], sp: ['#7cae68', '#58864a'], deco: 'flowers', b: '#dccb94', bs: ['#cbb87e', '#ebdcae'], deep: '#3d6b3a', shal: '#3f8fb0', foam: '#d7eef5', wave: null, shadow: 'rgba(20, 40, 18, .3)' },
  thunder: { g: ['#56656b', '#526167'], sp: ['#63737a', '#46545a'], deco: 'flowers', b: '#a9a59a', bs: ['#97938a', '#bbb7ab'], deep: '#2c3a40', shal: '#3f6f8a', foam: '#c9e2ee', wave: null, shadow: 'rgba(10, 16, 20, .35)' },
  fire:    { g: ['#8a6848', '#856344'], sp: ['#987454', '#73563a'], deco: 'flowers', b: '#c9905e', bs: ['#b67d4e', '#d9a372'], deep: '#5a2a1a', shal: '#a8481e', foam: '#ffc07a', wave: null, shadow: 'rgba(40, 14, 6, .35)' },
  lava:    { g: ['#3d3232', '#392e2e'], sp: ['#4a3c3a', '#2f2626'], deco: 'cracks', b: '#55443a', bs: ['#4a3a32', '#6a5446'], deep: '#8f2c16', shal: '#c24a1a', foam: '#ffb347', wave: 'rgba(255, 210, 120, .6)', shadow: 'rgba(0, 0, 0, .4)' },
  water:   { g: ['#4f8a6c', '#4b8568'], sp: ['#5c9a7a', '#3f7258'], deco: 'flowers', b: '#d3ccae', bs: ['#c2bb9c', '#e2dcc2'], deep: '#24607e', shal: '#3f8fb0', foam: '#d7eef5', wave: null, shadow: 'rgba(14, 34, 30, .3)' },
});
const TOWN_HOUSES = [[4, 3], [10, 3], [19, 3], [25, 3], [5, 15], [12, 15], [22, 15]];
Object.assign(SCENES, {
  castle2: { hall: true, w: 26, h: 20, theme: 'castle', out: 'k0' },
  // 城の広場: the castle in the middle, a gate to a town on each side, and a bay in the north-east with
  // the demon castle on a far island (no bridge yet). Enemies of the castle defense come in from the gates.
  k0: { w: 64, h: 48, seed: 6001, oseed: 6002, theme: 'grass', fth: .74, pT: .18, pTl: .012, pR: .025, bay: true, keep: true, gateSpawn: true, noPortal: true },
  wv: { village: true, w: 46, h: 30, seed: 611, theme: 'wind', houses: TOWN_HOUSES },
  tv: { village: true, w: 46, h: 30, seed: 612, theme: 'thunder', houses: TOWN_HOUSES },
  fv: { village: true, w: 46, h: 30, seed: 613, theme: 'fire', houses: TOWN_HOUSES },
  av: { village: true, w: 46, h: 30, seed: 614, theme: 'water', houses: TOWN_HOUSES },
  // 溶岩洞: lava pools (you cannot walk on them), fire bursting out of the floor, fire slimes that keep coming
  fd: { w: 56, h: 42, seed: 7101, oseed: 7102, theme: 'lava', fth: .7, pT: .03, pTl: .01, pR: .06, pools: .6, vents: true, mobs: [11, 11, 1, 2],
        arriveMsg: '溶岩洞だ！ 敵がどんどんわいてくる。地面が赤く光ったら炎が噴き出すぞ。奥の出口を目指そう' },
  fdb: { w: 42, h: 32, seed: 7201, oseed: 7202, theme: 'lava', fth: .7, pT: .02, pTl: .01, pR: .03, pools: .86 },   // a wide floor for the boss fight
});
// 村人（tx, ty は村の中の位置）。秘宝のありかのうわさ
Object.assign(NPC_DEFS, {
  castle2: [
    { k: 'doc', n: '大臣', tx: 17, ty: 7, lines: ['城の前の広場から、東西南北の門を通って4つの町へ行けますぞ。'] },
    { k: 'knight_f', n: '近衛兵', tx: 8, ty: 8, lines: ['魔王の城は海の向こうだ。昔あった橋は、魔王にこわされてしまった。'] },
    { k: 'knight_m', n: 'お城の兵士', tx: 9, ty: 15, lines: ['この下の扉を出ると、城の前の広場だ。'] },
    { k: 'elf_f', n: '侍女', tx: 18, ty: 15, lines: ['秘宝が4つそろうと、海に橋がかかるという言い伝えがあるんですよ。'] },
  ],
  wv: [
    { k: 'doc', n: '村長', tx: 8, ty: 8, lines: ['村の奥の山の上に、風の秘宝をまつった神殿があるそうじゃ。'] },
    { k: 'dwarf_m', n: '風車番', tx: 23, ty: 8, lines: ['ここは風車の村。山からいつも強い風がふいてくるんだ。'] },
    { k: 'elf_f', n: '羊飼い', tx: 18, ty: 14, lines: ['風の秘宝があれば、攻撃が遠くまでとどくようになるらしいよ。'] },
    { k: 'knight_m', n: '旅人', tx: 27, ty: 14, lines: ['山への道は大きな岩でふさがれていて、今は通れないんだ。'] },
  ],
  tv: [
    { k: 'dwarf_m', n: 'からくり職人', tx: 8, ty: 8, lines: ['町の時計塔の地下に古い遺跡があって、雷の秘宝が眠っているという話だ。'] },
    { k: 'elf_f', n: '発明家の娘', tx: 23, ty: 8, lines: ['雷の秘宝は、まわりの広い範囲に攻撃がとどくんだって！'] },
    { k: 'knight_f', n: '町の衛兵', tx: 18, ty: 14, lines: ['遺跡の入口には、今はかぎがかかっている。'] },
    { k: 'elf_m', n: '少年', tx: 27, ty: 14, lines: ['時計塔の鐘が鳴ると、ビリビリって音がするんだよ。'] },
  ],
  fv: [
    { k: 'dwarf_m', n: '鍛冶屋', tx: 8, ty: 8, info: 'fire', lines: ['火山の溶岩洞の奥の神殿に、炎の秘宝があるそうだ。攻撃の威力がぐんと上がるらしい。', '溶岩洞へは、町の南のはずれの林のすき間から下りられるぞ。'] },
    { k: 'dwarf_f', n: '鍛冶屋のおかみ', tx: 23, ty: 8, lines: ['神殿の炎の魔人は、地面を赤く光らせてから火をふき上げるらしいよ。光ったらすぐ逃げるんだよ。'] },
    { k: 'knight_m', n: '町の衛兵', tx: 18, ty: 14, lines: ['溶岩洞の中では、足もとが赤く光ったら炎が噴き出す。立ち止まるな！'] },
    { k: 'elf_m', n: '町の子', tx: 27, ty: 14, lines: ['鍛冶屋のおじさんは、溶岩洞への道を知ってるんだって！'] },
  ],
  av: [
    { k: 'wizzard_f', n: '治療院の先生', tx: 8, ty: 8, lines: ['町の滝の裏に洞窟があって、水の秘宝がまつられていると聞きます。'] },
    { k: 'elf_m', n: '漁師', tx: 23, ty: 8, lines: ['水の秘宝には、仲間の傷をいやす力があるそうだ。'] },
    { k: 'lizard_m', n: '舟乗り', tx: 18, ty: 14, lines: ['広場の北東の海の向こうに、黒い城が見えるだろう？ あれが魔王の城さ。'] },
    { k: 'elf_f', n: '町の娘', tx: 27, ty: 14, lines: ['滝の水の勢いが強すぎて、今は裏の洞窟に入れないの。'] },
  ],
});

// ---- ストーリーの切りかえ ----------------------------------------------
// 遊ぶストーリー（'new' 四つの秘宝 / 'old' 旧ストーリー）の章の設定と記録に切りかえる
function useStory(id) {
  const S = id === 'new' ? STORY_NEW : STORY_OLD;
  storyId = id === 'new' ? 'new' : 'old';
  ({ KINGDOM, LAST_CH, KEY_CH, CH, kingLines, ENDING, CH_WAVES, CH_BOSS, MID_FOR_CH, CH_POOL, SAVE_KEY, CH_PLACE, START_SC, HUB } = S);
  save = loadSave();
}
// 章の呼び名（新ストーリーの1章は「序章」）
function chLabel(ch) { return storyId === 'new' ? STORY_NEW.CH_LABELS[ch] || '第' + ch + '章' : '第' + ch + '章'; }
