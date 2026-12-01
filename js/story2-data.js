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
  },
  kingLines: c => c < 1
    ? [{ n: '王様', t: '魔王の手下が城に攻めてきておる！ 城の前の広場で追い払ってくれ！' }]
    : [{ n: '王様', t: '海の向こうに見える黒い城が、魔王の城じゃ。' },
       { n: '王様', t: '魔王を倒すには、東西南北の町の近くにある4つの秘宝の力がいる。町の人に話を聞いてみてくれ。' }],
  ENDING: [{ n: '王様', t: '魔王を倒してくれたのか！ 国に平和が戻ったぞ。' }],
  CH_WAVES: { 1: [[0, 1], [1, 9], [9, 2]] },           // slimes and goblins, then orc soldiers, then skeletons
  CH_BOSS: { 1: 9 },                                    // オーク隊長
  MID_FOR_CH: {}, CH_POOL: {},
  SAVE_KEY: 'dotwalk_story_new_v1',
  CH_PLACE: { 1: 'k0' },
  START_SC: 'castle2', HUB: 'k0',
  // the line in the top chip once the castle is safe (no single next place: the towns can be visited in any order)
  freeGoal: '4つの町で秘宝のうわさを聞こう',
};
// 新ストーリーの場所（場所の名前は旧ストーリーと重ならない）
Object.assign(LINKS, {
  castle2: [['s', 'k0', 0]],
  k0: [['n', 'wv', 1, .3], ['e', 'tv', 1, .72], ['s', 'fv', 1], ['w', 'av', 1]],   // the gates open after the castle defense
  wv: [['s', 'k0', 0]], tv: [['w', 'k0', 0]], fv: [['n', 'k0', 0]], av: [['e', 'k0', 0]],
});
AREA_PLACES.push('k0');
Object.assign(FIELD_CH, { k0: 1 });
Object.assign(FIELD_BACK, { k0: 'castle2' });
Object.assign(PLACE_NAME, { castle2: 'お城', k0: '城の広場', wv: '風の村', tv: '雷の町', fv: '炎の町', av: '水の町' });
Object.assign(THEMES, {
  wind:    { g: ['#6a9a58', '#669554'], sp: ['#7cae68', '#58864a'], deco: 'flowers', b: '#dccb94', bs: ['#cbb87e', '#ebdcae'], deep: '#3d6b3a', shal: '#3f8fb0', foam: '#d7eef5', wave: null, shadow: 'rgba(20, 40, 18, .3)' },
  thunder: { g: ['#56656b', '#526167'], sp: ['#63737a', '#46545a'], deco: 'flowers', b: '#a9a59a', bs: ['#97938a', '#bbb7ab'], deep: '#2c3a40', shal: '#3f6f8a', foam: '#c9e2ee', wave: null, shadow: 'rgba(10, 16, 20, .35)' },
  fire:    { g: ['#8a6848', '#856344'], sp: ['#987454', '#73563a'], deco: 'flowers', b: '#c9905e', bs: ['#b67d4e', '#d9a372'], deep: '#5a2a1a', shal: '#a8481e', foam: '#ffc07a', wave: null, shadow: 'rgba(40, 14, 6, .35)' },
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
    { k: 'dwarf_m', n: '鍛冶屋', tx: 8, ty: 8, lines: ['南の火山の溶岩洞に、炎の秘宝があるそうだ。攻撃の威力がぐんと上がるらしい。'] },
    { k: 'dwarf_f', n: '鍛冶屋のおかみ', tx: 23, ty: 8, lines: ['この町の鍛冶の火は、火山の熱でおこしているのさ。'] },
    { k: 'knight_m', n: '町の衛兵', tx: 18, ty: 14, lines: ['火山への道は、溶岩があふれて今は通れない。'] },
    { k: 'elf_m', n: '町の子', tx: 27, ty: 14, lines: ['火山はいつも煙をはいてるよ。'] },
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
function chLabel(ch) { return storyId === 'new' && ch === 1 ? '序章' : '第' + ch + '章'; }
