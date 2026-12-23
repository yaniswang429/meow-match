'use strict';
/* 喵喵消消派對 — 遊戲核心邏輯（不含繪圖，可在 Node 中測試） */
(function (global) {

const SWAP_T = 0.17;
const DIE_T = 0.22;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const K = (r, c) => r * 64 + c;

const PIECES = ['小魚乾', '肉球', '鈴鐺', '貓薄荷', '毛線球', '老鼠玩具'];

const COMPANIONS = [
  { id: 'mochi', name: '麻糬', breed: '橘貓', skill: '肉球轟炸', desc: '把 3 個物件變成項圈炸彈並立刻引爆', max: 60, unlock: 1 },
  { id: 'pudding', name: '布丁', breed: '三花貓', skill: '貓拳連打', desc: '連續拍打 6 個最難處理的障礙或目標', max: 52, unlock: 8 },
  { id: 'sesame', name: '芝麻', breed: '黑貓', skill: '暗影一爪', desc: '一口氣清除盤面上數量最多的顏色', max: 60, unlock: 16 },
  { id: 'snow', name: '雪球', breed: '白貓', skill: '幸運祈禱', desc: '步數 +3（限時模式 +8 秒），再送 2 個條紋', max: 70, unlock: 26 },
];

const WORLDS = [
  { name: '陽光後院', theme: 0 },
  { name: '甜點廚房', theme: 1 },
  { name: '花園溫室', theme: 2 },
  { name: '海邊漁港', theme: 3 },
  { name: '雪地小屋', theme: 4 },
  { name: '星空屋頂', theme: 5 },
  { name: '夜市小巷', theme: 6 },
  { name: '森林樹屋', theme: 7 },
  { name: '沙漠綠洲', theme: 8 },
  { name: '貓神宮殿', theme: 9 },
];
const WORLD_TARGET = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.22, 0.15, 0.1];

/* 版面字元：. 一般  - 空洞  i/I 冰塊1/2層  b/B/C 紙箱1/2/3層  l 毛線纏繞  L 纏繞+冰  h 毛球怪  k 小貓 */
const G = {
  score: n => ({ type: 'score', n }),
  color: (c, n) => ({ type: 'color', color: c, n }),
  ice: () => ({ type: 'ice' }),
  crate: () => ({ type: 'crate' }),
  hair: () => ({ type: 'hair' }),
  kitten: n => ({ type: 'kitten', n }),
};

const LEVELS = [
  // ===== 世界 1 陽光後院 =====
  { cols: 7, rows: 7, moves: 12, s2: 8500, s3: 12500, colors: 5, goals: [G.score(2500)],
    tip: '用手指滑動，交換相鄰的兩個物件。三個以上同樣的物件連成一線就會消除！' },
  { cols: 7, rows: 8, moves: 12, s2: 12500, s3: 18000, colors: 5, goals: [G.color(0, 16)],
    tip: '四個連成一線，會變出「貓爪條紋」，消除時能清掉一整排！' },
  { cols: 8, rows: 8, moves: 12, s2: 20000, s3: 28500, colors: 5, goals: [G.ice()],
    tip: 'L 形或 T 形的配對會變出「項圈炸彈」！在冰塊上消除，冰塊就會碎掉。',
    layout: ['........', '........', '..iiii..', '..iiii..', '..iiii..', '..iiii..', '........', '........'] },
  { cols: 8, rows: 8, moves: 12, s2: 18000, s3: 30500, colors: 5, goals: [G.crate()],
    tip: '2×2 方塊會變出「紙飛機」，會自己飛去撞目標！紙箱要在旁邊消除才會破。',
    layout: ['........', '........', '........', '...bb...', '..b..b..', '.bb..bb.', 'bb....bb', '........'] },
  { cols: 8, rows: 8, moves: 12, s2: 19500, s3: 28000, colors: 5, goals: [G.kitten(2)],
    tip: '五個連成一線會變出「彩虹貓球」！把小貓往下送到最底層，就能救出牠。',
    layout: ['...k....', '........', '........', '........', '........', '........', '........', '........'] },
  { cols: 8, rows: 8, moves: 12, s2: 17500, s3: 25000, colors: 5, goals: [G.color(1, 22), G.color(3, 22)],
    tip: '消除物件會幫貓咪夥伴集氣，滿了點一下下方的貓咪就能放大招！' },
  { cols: 8, rows: 8, moves: 12, s2: 17000, s3: 32500, colors: 5, goals: [G.color(2, 20), G.color(4, 20)],
    tip: '被毛線纏住的物件不能移動，讓它參與配對就能解開。',
    layout: ['........', '.l....l.', '..l..l..', '...ll...', '...ll...', '..l..l..', '.l....l.', '........'] },
  { cols: 8, rows: 9, moves: 16, s2: 28500, s3: 40500, colors: 5, goals: [G.hair()],
    tip: '毛球怪會擴散！每一步至少要消掉一顆，不然它會長大一格。',
    layout: ['........', '........', '........', '........', '........', '...hh...', '..hhhh..', '.hhhhhh.', '.hhhhhh.'] },
  { cols: 8, rows: 8, moves: 14, s2: 19000, s3: 32500, colors: 5, goals: [G.ice(), G.kitten(2)],
    tip: '一次連鎖 4 段以上會進入「喵力全開」，之後 3 步分數加倍！',
    layout: ['..k.....', '........', '........', '........', 'i......i', 'ii....ii', 'iii..iii', 'iiiiiiii'] },
  { cols: 8, rows: 9, moves: 12, s2: 27500, s3: 34500, colors: 5, goals: [G.crate(), G.ice()],
    tip: '後院大掃除！把紙箱和冰塊都清乾淨吧。',
    layout: ['........', '........', 'B......B', '.B....B.', '..iiii..', '..iiii..', '.B....B.', 'B......B', '........'] },

  // ===== 世界 2 甜點廚房 =====
  { cols: 8, rows: 8, moves: 16, s2: 16000, s3: 20500, colors: 6, goals: [G.ice()],
    layout: ['-......-', '........', '..IIII..', '.IIIIII.', '.IIIIII.', '..IIII..', '...II...', '-......-'] },
  { cols: 8, rows: 8, moves: 18, s2: 23500, s3: 34500, colors: 5, goals: [G.crate()],
    layout: ['........', '........', '..BBBB..', '..BCCB..', '..BCCB..', '..BBBB..', '........', '........'] },
  { cols: 8, rows: 8, moves: 15, s2: 24500, s3: 33500, colors: 5, goals: [G.ice()],
    layout: ['........', '.L.L.L.L', 'L.L.L.L.', '.i.i.i.i', 'i.i.i.i.', '.L.L.L.L', 'L.L.L.L.', '........'] },
  { cols: 8, rows: 9, moves: 14, s2: 32500, s3: 44500, colors: 5, goals: [G.kitten(3)],
    layout: ['.k....k.', '........', '........', '..b..b..', '........', '.b....b.', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 12, s2: 25000, s3: 41500, colors: 5, goals: [G.hair(), G.ice()],
    layout: ['........', '........', 'i......i', 'ii....ii', '........', '...hh...', '..hhhh..', 'i.hhhh.i', 'ii....ii'] },
  { cols: 9, rows: 9, moves: 12, s2: 11500, s3: 15000, colors: 5, goals: [G.ice()],
    layout: ['----.----', '---...---', '--.iii.--', '-.iIIIi.-', '.iiIIIii.', '-.iIIIi.-', '--.iii.--', '---...---', '----.----'] },
  { cols: 8, rows: 9, moves: 12, s2: 14000, s3: 19500, colors: 5, goals: [G.color(0, 25), G.color(2, 25), G.color(5 - 1, 25)],
    layout: ['........', '........', '........', '...--...', '..----..', '...--...', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 12, s2: 23500, s3: 33000, colors: 5, goals: [G.crate(), G.kitten(2)],
    layout: ['...k....', '........', '........', 'bb....bb', '........', '..bbbb..', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 14, s2: 28500, s3: 44000, colors: 5, goals: [G.hair(), G.crate()],
    layout: ['........', '........', '........', 'b......b', 'bb....bb', '..h..h..', '.hhhhhh.', 'hhhhhhhh', '........'] },
  { cols: 8, rows: 9, moves: 16, s2: 42000, s3: 51500, colors: 5, goals: [G.ice(), G.crate(), G.kitten(2)],
    layout: ['..k.....', '........', '........', 'BB.BB.BB', '........', 'IIIIIIII', 'I......I', 'I......I', 'IIIIIIII'] },

  // ===== 世界 3 花園溫室 =====
  { cols: 8, rows: 9, moves: 21, s2: 18000, s3: 22000, colors: 6, goals: [G.hair()],
    layout: ['........', '........', '........', 'h......h', 'hh....hh', 'hhh..hhh', 'hhh..hhh', 'hh....hh', 'h......h'] },
  { cols: 8, rows: 9, moves: 22, s2: 17500, s3: 21500, colors: 6, goals: [G.color(3, 35), G.ice()],
    layout: ['-..--..-', '........', '........', '.iiiiii.', '.i....i.', '.i....i.', '.iiiiii.', '........', '-..--..-'] },
  { cols: 8, rows: 9, moves: 15, s2: 30500, s3: 44000, colors: 5, goals: [G.hair(), G.kitten(2)],
    layout: ['.k......', '........', '........', '........', '........', '........', 'h..hh..h', 'hhhhhhhh', 'hh.hh.hh'] },
  { cols: 8, rows: 9, moves: 19, s2: 14000, s3: 19000, colors: 6, goals: [G.crate(), G.hair()],
    layout: ['........', '........', '.B....B.', '.B....B.', '........', '..hhhh..', '.hhhhhh.', '.hhhhhh.', '........'] },
  { cols: 8, rows: 9, moves: 25, s2: 26000, s3: 32500, colors: 6, goals: [G.score(18000)],
    layout: ['........', '........', '........', '........', '........', '........', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 22, s2: 26500, s3: 33000, colors: 6, goals: [G.ice()],
    layout: ['.l.ll.l.', 'IIIIIIII', 'I.I..I.I', 'IIIIIIII', '........', 'IIIIIIII', 'I.I..I.I', 'IIIIIIII', '.l.ll.l.'] },
  { cols: 9, rows: 9, moves: 19, s2: 16500, s3: 23000, colors: 6, goals: [G.hair(), G.ice()],
    layout: ['---...---', '--.....--', '-.......-', '.........', '....h....', 'i..hhh..i', 'ii.hhh.ii', 'iiihhhiii', 'iiiiiiiii'] },
  { cols: 8, rows: 9, moves: 17, s2: 28500, s3: 33500, colors: 5, goals: [G.kitten(3), G.color(1, 30)],
    layout: ['k......k', '........', '...--...', '........', '.b....b.', '........', '...--...', '........', '........'] },
  { cols: 8, rows: 9, moves: 21, s2: 15500, s3: 23500, colors: 6, goals: [G.crate()],
    layout: ['........', '........', 'BBBBBBBB', '........', 'BB....BB', '........', 'BB.bb.BB', '........', '........'] },
  { cols: 9, rows: 9, moves: 21, s2: 22500, s3: 31500, colors: 6, goals: [G.hair(), G.crate(), G.ice()],
    layout: ['.........', '.........', 'B.......B', 'BB.....BB', '...hhh...', '..hhhhh..', 'i.hhhhh.i', 'ii.....ii', 'iiiiiiiii'] },

  // ===== 世界 4 海邊漁港 =====
  { cols: 8, rows: 9, moves: 17, s2: 14500, s3: 18000, colors: 6, goals: [G.color(0, 30), G.color(4, 30)],
    layout: ['........', '........', '........', '-......-', '--....--', '-......-', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 24, s2: 28000, s3: 38000, colors: 6, goals: [G.kitten(4)],
    layout: ['.k....k.', '........', '..b..b..', '........', 'b..bb..b', '........', '..b..b..', '........', '........'] },
  { cols: 8, rows: 9, moves: 15, s2: 21000, s3: 24500, colors: 6, goals: [G.ice()],
    layout: ['........', '........', 'IiiIIiiI', 'iIIIIIIi', 'iIIIIIIi', 'IiiIIiiI', '........', '........', '........'] },
  { cols: 9, rows: 9, moves: 18, s2: 20500, s3: 27000, colors: 6, goals: [G.crate(), G.kitten(2)],
    layout: ['....k....', '.........', '.........', 'BB.....BB', '..B...B..', '...B.B...', '.........', '.........', '.........'] },
  { cols: 8, rows: 9, moves: 25, s2: 21000, s3: 27000, colors: 6, goals: [G.hair()],
    layout: ['........', '........', '........', '........', '...hh...', '..hhhh..', '.hhhhhh.', 'hhhhhhhh', 'hhhhhhhh'] },
  { cols: 8, rows: 9, moves: 15, s2: 11500, s3: 19000, colors: 6, goals: [G.ice(), G.crate()],
    layout: ['--....--', '-......-', '..CbbC..', '.i....i.', 'iI....Ii', 'iI....Ii', '.i....i.', '-......-', '--....--'] },
  { cols: 8, rows: 9, moves: 19, s2: 23000, s3: 29500, colors: 6, goals: [G.kitten(3), G.ice()],
    layout: ['...kk...', '........', '........', '........', '........', '........', 'iiiiiiii', 'IIIIIIII', 'IIIIIIII'] },
  { cols: 8, rows: 9, moves: 16, s2: 16000, s3: 24000, colors: 6, goals: [G.color(2, 30), G.color(3, 30), G.crate()],
    layout: ['........', '........', '.b.bb.b.', '........', 'b.b..b.b', '........', '.b.bb.b.', '........', '........'] },
  { cols: 9, rows: 9, moves: 25, s2: 26500, s3: 37000, colors: 6, goals: [G.hair(), G.kitten(3)],
    layout: ['k...k...k', '.........', '.........', '.........', '.........', '.........', 'hh.hhh.hh', 'hhhhhhhhh', '.hh...hh.'] },
  { cols: 9, rows: 9, moves: 19, s2: 21500, s3: 31500, colors: 6, goals: [G.crate(), G.ice(), G.kitten(2)],
    layout: ['...k.k...', '.........', 'CC.....CC', '.........', '..iIIIi..', '..iIIIi..', '.........', 'BB.....BB', '.........'] },

  // ===== 世界 5 雪地小屋 =====
  { cols: 8, rows: 9, moves: 22, s2: 30000, s3: 35000, colors: 6, goals: [G.ice()],
    layout: ['IIIIIIII', 'IIIIIIII', 'II....II', 'I......I', 'I......I', 'I......I', 'II....II', 'IIIIIIII', 'IIIIIIII'] },
  { cols: 8, rows: 9, moves: 24, s2: 24000, s3: 29000, colors: 6, goals: [G.color(4, 32), G.ice()],
    layout: ['........', 'L......L', 'LL....LL', '.LL..LL.', '..LLLL..', '.LL..LL.', 'LL....LL', 'L......L', '........'] },
  { cols: 9, rows: 9, moves: 18, s2: 35500, s3: 45000, colors: 5, goals: [G.ice(), G.crate()],
    layout: ['---III---', '--IIIII--', '-IIBBBII-', 'IIB...BII', 'III...III', 'IIB...BII', '-IIBBBII-', '--IIIII--', '---III---'] },
  { cols: 8, rows: 9, moves: 17, s2: 18000, s3: 26500, colors: 6, goals: [G.kitten(3)],
    layout: ['k..k..k.', '........', '..l..l..', '.l.ll.l.', '........', '.b.bb.b.', '........', '........', '........'] },
  { cols: 8, rows: 9, moves: 23, s2: 24500, s3: 33000, colors: 6, goals: [G.hair(), G.ice()],
    layout: ['........', '........', 'IIIIIIII', '........', '...hh...', '..hhhh..', '.hhhhhh.', 'IIIIIIII', 'IIIIIIII'] },
  { cols: 8, rows: 9, moves: 26, s2: 23500, s3: 32500, colors: 6, goals: [G.ice()],
    layout: ['LLLLLLLL', 'L......L', 'L.IIII.L', 'L.I..I.L', 'L.I..I.L', 'L.IIII.L', 'L......L', 'LLLLLLLL', '........'] },
  { cols: 9, rows: 9, moves: 25, s2: 25000, s3: 36000, colors: 6, goals: [G.crate(), G.hair()],
    layout: ['.........', '.........', 'CC.....CC', 'C.......C', '...hhh...', '..hhhhh..', '.hhhhhhh.', 'bhhhhhhhb', 'bb.....bb'] },
  { cols: 8, rows: 9, moves: 21, s2: 14500, s3: 19000, colors: 6, goals: [G.color(0, 30), G.color(1, 30), G.color(5, 30)],
    layout: ['--....--', '-......-', '........', '..llll..', '..l..l..', '..llll..', '........', '-......-', '--....--'] },
  { cols: 9, rows: 9, moves: 20, s2: 32000, s3: 43000, colors: 6, goals: [G.ice(), G.kitten(3)],
    layout: ['.k..k..k.', '.........', '.........', '.........', 'IIIIIIIII', 'I.I.I.I.I', 'IIIIIIIII', 'I.I.I.I.I', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 26, s2: 32500, s3: 40000, colors: 6, goals: [G.ice(), G.crate(), G.hair()],
    layout: ['IIIIIIIII', 'I.......I', 'I.BB.BB.I', 'I.......I', 'I..hhh..I', 'I.hhhhh.I', 'I.......I', 'I.CC.CC.I', 'IIIIIIIII'] },

  // ===== 世界 6 星空屋頂 =====
  { cols: 9, rows: 9, moves: 24, s2: 18000, s3: 20500, colors: 6, goals: [G.ice()],
    layout: ['----I----', '---III---', '--IIIII--', '-IIIIIII-', 'IIIIIIIII', '-IIIIIII-', '--IIIII--', '---III---', '----I----'] },
  { cols: 8, rows: 9, moves: 17, s2: 17500, s3: 23500, colors: 6, goals: [G.crate(), G.kitten(3)],
    layout: ['k..kk..k', '........', '.B.BB.B.', '........', 'B.B..B.B', '........', '.b.bb.b.', '........', '........'] },
  { cols: 8, rows: 9, moves: 26, s2: 25000, s3: 30000, colors: 6, goals: [G.hair()],
    layout: ['........', '........', '........', 'h......h', 'hh.hh.hh', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh', 'hhhhhhhh'] },
  { cols: 9, rows: 9, moves: 28, s2: 39000, s3: 43000, colors: 6, goals: [G.ice(), G.color(2, 35)],
    layout: ['L-L-L-L-L', '.........', 'IIIIIIIII', 'I...I...I', 'IIIIIIIII', 'I...I...I', 'IIIIIIIII', '.........', 'L-L-L-L-L'] },
  { cols: 9, rows: 9, moves: 20, s2: 23500, s3: 30000, colors: 6, goals: [G.crate(), G.ice()],
    layout: ['.........', 'CBC...CBC', 'B.B...B.B', 'CBC...CBC', '..iiiii..', '..iIIIi..', '..iiiii..', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 23, s2: 27500, s3: 38500, colors: 6, goals: [G.kitten(4), G.hair()],
    layout: ['k.k...k.k', '.........', '.........', '.........', '.........', 'h.......h', 'hh.hhh.hh', 'hhhhhhhhh', '.hhh.hhh.'] },
  { cols: 9, rows: 9, moves: 19, s2: 24000, s3: 30000, colors: 6, goals: [G.ice(), G.crate(), G.kitten(2)],
    layout: ['---.k.---', '--.....--', '-BB...BB-', '.........', 'IIL.L.LII', 'IIIIIIIII', 'I.......I', 'I.......I', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 22, s2: 17500, s3: 21000, colors: 6, goals: [G.color(0, 35), G.color(3, 35), G.color(4, 35)],
    layout: ['-.......-', '.........', '..-...-..', '.........', '....-....', '.........', '..-...-..', '.........', '-.......-'] },
  { cols: 9, rows: 9, moves: 22, s2: 32000, s3: 39000, colors: 6, goals: [G.hair(), G.ice(), G.crate()],
    layout: ['CC.....CC', 'C.......C', '.........', '..IIIII..', '..IhhhI..', '..hhhhh..', '.hhhhhhh.', 'IIIIIIIII', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 24, s2: 37500, s3: 46000, colors: 6, goals: [G.ice(), G.crate(), G.hair(), G.kitten(3)],
    layout: ['k...k...k', '.........', 'BB.....BB', '..L...L..', 'IIIIIIIII', 'I..hhh..I', 'I.hhhhh.I', 'IIIIIIIII', 'IIIIIIIII'] },

  // ===== 世界 7 夜市小巷 =====
  { cols: 9, rows: 9, moves: 15, s2: 26000, s3: 32500, colors: 6, goals: [G.crate(), G.kitten(3)],
    tip: '夜市攤位一字排開！先拆掉厚紙箱攤子，三隻小貓才有路走。',
    layout: ['....k....', '.........', 'C.B.C.B.C', '.........', '.........', '.B.b.b.B.', '.........', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 16, s2: 12500, s3: 19500, colors: 6, goals: [G.kitten(3)],
    tip: '三條窄巷，三隻小貓。巷子很窄，做直向條紋最好用！',
    layout: ['.k..k..k.', '.........', '..-...-..', '..-...-..', '..-...-..', '..-...-..', '.........', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 13, s2: 17000, s3: 22000, colors: 6, goals: [G.ice(), G.crate()],
    tip: '廣場中央掛著一圈燈籠紙箱，外圍還結了冰。',
    layout: ['.........', '...iii...', '..iBBBi..', '.iB...Bi.', '.iB...Bi.', '.iB...Bi.', '..iBBBi..', '...iii...', '.........'] },
  { cols: 9, rows: 9, moves: 14, s2: 21000, s3: 27000, colors: 6, goals: [G.color(0, 36), G.color(1, 36)],
    tip: '章魚燒攤大排長龍！到處都是被毛線綁住的客人。',
    layout: ['.........', '.l.l.l.l.', '.........', 'l.l.l.l.l', '.........', '.l.l.l.l.', '.........', 'l.l.l.l.l', '.........'] },
  { cols: 9, rows: 9, moves: 19, s2: 39000, s3: 52500, colors: 6, goals: [G.kitten(4)],
    tip: '四隻小貓在攤位間迷路了，紙箱擋住了好幾條路。',
    layout: ['k.......k', '.........', 'bb.....bb', '...b.b...', '.........', '.b.....b.', '...b.b...', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 14, s2: 18500, s3: 25000, colors: 6, goals: [G.crate(), G.hair()],
    tip: '打烊大掃除！厚紙箱很難拆，角落的毛球也越長越多。',
    layout: ['.........', '.........', 'C.B...B.C', '.........', '..B.C.B..', '.........', 'h.......h', 'hh.....hh', 'hhh...hhh'] },
  { cols: 9, rows: 9, moves: 14, s2: 24500, s3: 38000, colors: 6, goals: [G.ice(), G.kitten(2)],
    tip: '射氣球攤：冰凍的氣球排成棋盤，一顆一顆打下來！',
    layout: ['...k.k...', '.........', '.I.I.I.I.', '.........', 'I.I.I.I.I', '.........', '.I.I.I.I.', '.........', 'I.I.I.I.I'] },
  { cols: 8, rows: 9, moves: 18, s2: 19000, s3: 21000, colors: 6, goals: [G.color(0, 44), G.ice()],
    tip: '撈金魚！小魚乾要撈 44 隻，池子中央的冰最厚。',
    layout: ['........', '.--..--.', '........', '..iiii..', '.iiIIii.', '.iiIIii.', '..iiii..', '........', '.--..--.'] },
  { cols: 9, rows: 9, moves: 26, s2: 18000, s3: 22500, colors: 6, goals: [G.crate(), G.kitten(3)],
    tip: '夜市迷宮：攤位把路切得彎彎曲曲，小貓要繞路才回得了家。',
    layout: ['.k.....k.', '.........', '.--.b.--.', '.........', 'b.--.--.b', '.........', '.--.b.--.', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 19, s2: 32500, s3: 40500, colors: 6, goals: [G.crate(), G.ice(), G.kitten(3)],
    tip: '夜市壓軸！三隻小貓、厚紙箱和冰凍廣場一次來。',
    layout: ['k...k...k', '.........', 'CB.....BC', '.........', '..iIIIi..', 'B.iIIIi.B', '..iiiii..', '.........', 'iiiiiiiii'] },

  // ===== 世界 8 森林樹屋 =====
  { cols: 9, rows: 9, moves: 16, s2: 22000, s3: 30500, colors: 6, goals: [G.hair()],
    tip: '老樹根長滿了毛球苔蘚，從中間往外清最快。',
    layout: ['.........', '.........', '.........', 'h.......h', 'hh..h..hh', '.hhhhhhh.', '..hh.hh..', '.hhhhhhh.', 'hhh...hhh'] },
  { cols: 9, rows: 9, moves: 14, s2: 16500, s3: 18500, colors: 6, goals: [G.ice()],
    tip: '樹屋裡結冰了！屋子的形狀很特別，角落要靠炸彈。',
    layout: ['----.----', '---...---', '--.....--', '-IIIIIII-', '.I.....I.', '.I.III.I.', '.I.III.I.', '.I.....I.', '.IIIIIII.'] },
  { cols: 9, rows: 9, moves: 14, s2: 23500, s3: 33500, colors: 6, goals: [G.hair(), G.ice()],
    tip: '蘑菇圈：毛球圍成一圈，把冰塊關在中間。',
    layout: ['I.......I', '.........', '...hhh...', '..hIIIh..', '.hIIIIIh.', '.hIIhIIh.', '.hIIIIIh.', '..hIIIh..', 'I..hhh..I'] },
  { cols: 9, rows: 9, moves: 14, s2: 24000, s3: 28000, colors: 6, goals: [G.kitten(3), G.hair()],
    tip: '螢火蟲之夜，小貓要穿過兩側長滿毛球的樹林。',
    layout: ['..k...k..', '.........', '.........', '.........', 'h.......h', 'hh.....hh', '.hh...hh.', '..hh.hh..', '.........'] },
  { cols: 8, rows: 9, moves: 13, s2: 24500, s3: 35000, colors: 6, goals: [G.ice()],
    tip: '森林小徑：厚冰沿著斜斜的小路一路往下，路邊還有毛線。',
    layout: ['III....l', 'IIII....', '.IIII.L.', '..IIII..', '.L.IIII.', '....IIII', 'l....III', '......II', '.......I'] },
  { cols: 9, rows: 9, moves: 12, s2: 15500, s3: 19000, colors: 6, goals: [G.crate(), G.hair()],
    tip: '倒下的大樹橫在路中間，只留兩個小縫。樹下的毛球正在蔓延！',
    layout: ['.........', '.........', '.........', 'BBB.B.BBB', '.........', '....h....', '..hhhhh..', '.hhhhhhh.', '.........'] },
  { cols: 9, rows: 9, moves: 18, s2: 20500, s3: 27000, colors: 6, goals: [G.color(3, 44), G.color(1, 40)],
    tip: '松果雨！收集貓薄荷和肉球，中間有個大樹洞。',
    layout: ['I.......I', 'II.....II', '.........', '....-....', '...---...', '....-....', '.........', 'II.....II', 'I.......I'] },
  { cols: 9, rows: 9, moves: 14, s2: 20500, s3: 26000, colors: 6, goals: [G.hair()],
    tip: '苔蘚從四個角落一起蔓延，每一步都要清掉一顆！',
    layout: ['.........', '.........', 'h.......h', 'hh.....hh', 'hhh...hhh', 'h.......h', 'hh.....hh', 'hhh...hhh', 'hhhh.hhhh'] },
  { cols: 9, rows: 9, moves: 22, s2: 26000, s3: 31000, colors: 6, goals: [G.kitten(4), G.ice()],
    tip: '樹洞裡躲著四隻小貓，樹幹中間是空的，物件會直接掉下去。',
    layout: ['.k.....k.', '.........', '.........', '...-.-...', '...-.-...', '...-.-...', 'iii...iii', 'iiii.iiii', 'iiiiiiiii'] },
  { cols: 9, rows: 9, moves: 17, s2: 29500, s3: 41500, colors: 6, goals: [G.crate(), G.hair(), G.ice(), G.kitten(2)],
    tip: '森林守護者！毛球、厚冰、紙箱和小貓全部到齊。',
    layout: ['...k.k...', '.........', 'B.B...B.B', '.........', 'IIhhhhhII', 'II.hhh.II', 'IIIIIIIII', 'I.......I', 'IIIIIIIII'] },

  // ===== 世界 9 沙漠綠洲 =====
  { cols: 9, rows: 9, moves: 12, s2: 26500, s3: 37000, colors: 6, goals: [G.ice()],
    tip: '綠洲之泉：泉水結成厚冰，池子中央還綁著繩子。',
    layout: ['.........', '...III...', '..IIIII..', '.IIILIII.', 'IIILLLIII', '.IIILIII.', '..IIIII..', '...III...', '.........'] },
  { cols: 9, rows: 9, moves: 14, s2: 25500, s3: 30000, colors: 6, goals: [G.color(2, 44), G.color(5, 40)],
    tip: '駱駝商隊經過！收集鈴鐺和老鼠玩具，冰下還綁著繩子。',
    layout: ['.........', 'LL.....LL', '.........', '..LL.LL..', '.........', 'LL.....LL', '.........', '..LL.LL..', '.........'] },
  { cols: 9, rows: 9, moves: 13, s2: 21500, s3: 23500, colors: 6, goals: [G.ice()],
    tip: '沙丘斜斜地往右下堆，越底下的冰越厚。',
    layout: ['-------..', '-----....', '---......', '-...I....', '..IIII...', 'IIIIIII..', 'IIIIIIII.', 'IILIIIIII', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 16, s2: 21000, s3: 28500, colors: 6, goals: [G.crate()],
    tip: '兩棵仙人掌和一座小沙堡，全都是紙箱做的！',
    layout: ['.........', '..C...C..', '.CC...CC.', '..C...C..', '..B...B..', '.........', '...BCB...', '..BCCCB..', '.........'] },
  { cols: 9, rows: 9, moves: 18, s2: 23500, s3: 32500, colors: 6, goals: [G.kitten(3), G.ice()],
    tip: '金字塔被繩子綁住了，三隻小貓要從塔頂繞下來。',
    layout: ['k...k...k', '.........', '.........', '....L....', '...LLL...', '..LLLLL..', '.LLLLLLL.', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 15, s2: 25500, s3: 34500, colors: 6, goals: [G.hair(), G.ice()],
    tip: '沙塵暴把毛球吹得到處都是，上方還有繩子擋路。',
    layout: ['.........', '.L.....L.', '..L...L..', '.........', 'hhh...hhh', 'hhhh.hhhh', '.hh...hh.', 'hhh...hhh', 'hhhh.hhhh'] },
  { cols: 9, rows: 9, moves: 14, s2: 23000, s3: 30000, colors: 6, goals: [G.ice(), G.crate()],
    tip: '古代遺跡：斷掉的石柱把盤面分成好幾塊。',
    layout: ['.-.....-.', '.-.CCC.-.', '.........', 'IIIIIIIII', 'IIIIIIIII', 'IIIIIIIII', '.........', '.-B...B-.', '.-.....-.'] },
  { cols: 9, rows: 9, moves: 22, s2: 16000, s3: 20500, colors: 6, goals: [G.color(0, 44), G.color(4, 44), G.color(3, 40)],
    tip: '海市蜃樓：三種物件都要收集，盤面上的洞像幻影一樣排成 X。',
    layout: ['.........', '.-.....-.', '.........', '...-.-...', '....-....', '...-.-...', '.........', '.-.....-.', '.........'] },
  { cols: 9, rows: 9, moves: 13, s2: 21500, s3: 29000, colors: 6, goals: [G.crate(), G.ice()],
    tip: '沙漠寶藏！中央是一整塊三層的寶箱，要從旁邊慢慢敲開。',
    layout: ['.........', '.L.....L.', '.........', '...CCC...', '..iCCCi..', '..iiiii..', '.IIIIIII.', '.........', '.L.....L.'] },
  { cols: 9, rows: 9, moves: 15, s2: 27000, s3: 40500, colors: 6, goals: [G.kitten(3), G.ice(), G.crate()],
    tip: '綠洲守護者：整片厚冰、繩子和紙箱，三隻小貓等你來救。',
    layout: ['.k..k..k.', '.........', 'L.L...L.L', '.........', '..B.B.B..', 'IIIIIIIII', 'ILIIIIILI', 'IIIIIIIII', 'IIIIIIIII'] },

  // ===== 世界 10 貓神宮殿 =====
  { cols: 9, rows: 9, moves: 14, s2: 19000, s3: 22000, colors: 6, goals: [G.crate(), G.ice()],
    tip: '宮殿大門！兩根紙箱柱子守著門，門口下方是空的。',
    layout: ['..C...C..', '..B...B..', '..B...B..', '.........', '.iiiiiii.', '.iIIIIIi.', '.iI---Ii.', '.iI---Ii.', '.iI---Ii.'] },
  { cols: 9, rows: 9, moves: 16, s2: 24500, s3: 43000, colors: 6, goals: [G.hair(), G.ice()],
    tip: '黃金走廊：上下兩排被繩子綁住，中間的毛球正在長大。',
    layout: ['.........', 'LLL...LLL', 'IIIIIIIII', '.........', '..hhhhh..', '.hh.h.hh.', '.........', 'LLL...LLL', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 16, s2: 36500, s3: 41500, colors: 6, goals: [G.kitten(3), G.ice()],
    tip: '神殿階梯：小貓要走下一層層的冰凍階梯。',
    layout: ['k.......k', '.........', 'I.......I', 'II.....II', 'III...III', 'IIII.IIII', 'IIIIIIIII', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 17, s2: 23500, s3: 34000, colors: 6, goals: [G.crate(), G.hair()],
    tip: '寶座之間：紙箱圍住寶座，毛球怪佔據了中央。',
    layout: ['.........', '.CC...CC.', '.C.....C.', '.........', '..hhhhh..', '.hhh.hhh.', '..h...h..', '.BB...BB.', '.BBB.BBB.'] },
  { cols: 9, rows: 9, moves: 12, s2: 62000, s3: 71000, colors: 5, goals: [G.ice()],
    tip: '貓神的試煉：一圈又一圈的繩子，每一格都結了厚冰。',
    layout: ['LLLLLLLLL', 'LIIIIIIIL', 'LILLLLLIL', 'LILIIILIL', 'LILIIILIL', 'LILIIILIL', 'LILLLLLIL', 'LIIIIIIIL', 'LLLLLLLLL'] },
  { cols: 9, rows: 9, moves: 21, s2: 17000, s3: 19000, colors: 6, goals: [G.hair(), G.ice()],
    tip: '星辰祭壇：菱形祭壇的中心長滿毛球，外面包著厚冰。',
    layout: ['----I----', '---III---', '--IIhII--', '-IIhhhII-', 'IIhhhhhII', '-IIhhhII-', '--IIhII--', '---III---', '----I----'] },
  { cols: 9, rows: 9, moves: 18, s2: 19500, s3: 25500, colors: 6, goals: [G.kitten(4), G.crate()],
    tip: '金色迷宮：四隻小貓、滿地的洞和紙箱，要找對路線！',
    layout: ['k.k...k.k', '.........', '-.-.b.-.-', '.........', '.b.-.-.b.', '.........', '-.-.b.-.-', '.........', '.........'] },
  { cols: 9, rows: 9, moves: 16, s2: 38000, s3: 48500, colors: 6, goals: [G.crate(), G.ice()],
    tip: '神殿寶庫：一排三層紙箱守在上方，整座寶庫被厚冰和繩子封住。',
    layout: ['.........', 'C.C.C.C.C', '.........', 'LIIIIIIIL', 'LIIIIIIIL', 'LIICCCIIL', 'LIIIIIIIL', 'LIIIIIIIL', '.........'] },
  { cols: 9, rows: 9, moves: 15, s2: 29000, s3: 43000, colors: 6, goals: [G.kitten(3), G.hair(), G.ice(), G.crate()],
    tip: '最後的考驗：所有障礙一起出現，好好運用貓咪技能吧！',
    layout: ['..k...k..', '.........', 'B..B.B..B', '.........', 'IIIhhhIII', 'II.hhh.II', 'IIIIIIIII', 'I.I.I.I.I', 'IIIIIIIII'] },
  { cols: 9, rows: 9, moves: 17, s2: 44500, s3: 47000, colors: 6, goals: [G.ice(), G.crate(), G.hair(), G.kitten(4)],
    tip: '貓神降臨！最終關卡，打倒這一關你就是傳說中的喵！',
    layout: ['k.k...k.k', '.........', 'CB.....BC', '..L...L..', 'IIIhhhIII', 'IIhh.hhII', 'IIIIIIIII', 'IL.....LI', 'IIIIIIIII'] },
];
LEVELS.forEach((L, i) => { L.id = i + 1; L.world = Math.floor(i / 10); });

/* 依據日期產生每日挑戰 */
function makeDaily(dateStr) {
  let seed = 0;
  for (const ch of dateStr) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rand = mulberry32(seed);
  const ri = n => Math.floor(rand() * n);
  const cols = 8, rows = 9;
  const kinds = ['ice', 'crate', 'hair', 'kitten', 'color'];
  const a = kinds[ri(kinds.length)];
  let b = kinds[ri(kinds.length)];
  if (b === a) b = 'color';
  const grid = [];
  for (let r = 0; r < rows; r++) grid.push(new Array(cols).fill('.'));
  const sym = (r, c, ch) => { grid[r][c] = ch; grid[r][cols - 1 - c] = ch; };
  const goals = [];
  const add = kind => {
    if (kind === 'ice') {
      for (let r = 4; r < rows; r++) for (let c = 0; c < cols / 2; c++) if (rand() < 0.55) sym(r, c, rand() < 0.4 ? 'I' : 'i');
      goals.push(G.ice());
    } else if (kind === 'crate') {
      for (let r = 2; r < 7; r++) for (let c = 0; c < cols / 2; c++) if (grid[r][c] === '.' && rand() < 0.22) sym(r, c, 'bbB'[ri(3)]);
      goals.push(G.crate());
    } else if (kind === 'hair') {
      for (let r = 6; r < rows; r++) for (let c = 1; c < cols / 2; c++) if (grid[r][c] === '.' && rand() < 0.6) sym(r, c, 'h');
      goals.push(G.hair());
    } else if (kind === 'kitten') {
      grid[0][ri(cols)] = 'k';
      goals.push(G.kitten(3));
    } else {
      goals.push(G.color(ri(5), 28));
    }
  };
  add(a); add(b);
  if (!goals.some(g => g.type !== 'color')) goals.push(G.score(15000));
  return { id: 'daily', daily: true, world: ri(10), cols, rows, moves: 30, s2: 25000, s3: 40000, colors: 5, goals,
    layout: grid.map(r => r.join('')), seed };
}
function makeTimed() {
  return { id: 'timed', timed: 60, world: 5, cols: 8, rows: 8, moves: 0, colors: 5, goals: [] };
}

const BANNERS = ['', '', '好棒！', '喵～讚！', '超級喵！', '喵力爆發！', '無敵喵喵！'];

class Match3 {
  constructor(rand) {
    this.rand = rand || Math.random;
    this.fx = [];
    this.phase = 'none';
    this.nextId = 1;
  }
  ri(n) { return Math.floor(this.rand() * n); }
  emit(o) { this.fx.push(o); }
  sfx(name, p) { this.fx.push({ type: 'sfx', name, p: p || 0 }); }
  inside(r, c) { return r >= 0 && c >= 0 && r < this.H && c < this.W; }

  newTile(kind, color, extra) {
    return Object.assign({ id: this.nextId++, kind, color, special: null, hp: 1, x: 0, y: 0, vy: 0,
      dying: 0, born: 0, used: false, land: 0, hit: 0 }, extra || {});
  }

  load(def, opts) {
    opts = opts || {};
    this.def = def;
    this.mode = def.timed ? 'timed' : 'level';
    this.W = def.cols; this.H = def.rows;
    this.ncolors = def.colors || 5;
    this.cells = []; this.tiles = [];
    this.kittensSpawned = 0;
    for (let r = 0; r < this.H; r++) {
      const line = def.layout ? def.layout[r] : '';
      const crow = [], trow = [];
      for (let c = 0; c < this.W; c++) {
        const ch = line[c] || '.';
        const cell = { on: ch !== '-', ice: 0, lock: 0, stamp: 0 };
        let t = null;
        if (ch === 'i') cell.ice = 1;
        else if (ch === 'I') cell.ice = 2;
        else if (ch === 'b' || ch === 'B' || ch === 'C') t = this.newTile('crate', -1, { hp: ch === 'b' ? 1 : ch === 'B' ? 2 : 3 });
        else if (ch === 'l') cell.lock = 1;
        else if (ch === 'L') { cell.lock = 1; cell.ice = 1; }
        else if (ch === 'h') t = this.newTile('hair', -1);
        else if (ch === 'k') { t = this.newTile('kitten', -1); this.kittensSpawned++; }
        if (t) { t.x = c; t.y = r; }
        crow.push(cell); trow.push(t);
      }
      this.cells.push(crow); this.tiles.push(trow);
    }
    this.topOn = []; this.exitRow = [];
    for (let c = 0; c < this.W; c++) {
      let top = -1, bot = -1;
      for (let r = 0; r < this.H; r++) if (this.cells[r][c].on) { if (top < 0) top = r; bot = r; }
      this.topOn.push(top); this.exitRow.push(bot);
    }
    this.goals = (def.goals || []).map(g => ({ type: g.type, color: g.color, need: g.n || 0, have: 0 }));
    this.kittenGoal = this.goals.find(g => g.type === 'kitten') || null;
    for (const g of this.goals) {
      if (g.type === 'ice') g.need = this.countIce();
      if (g.type === 'crate') g.need = this.countKind('crate');
      if (g.type === 'hair') g.need = this.countKind('hair');
    }
    this.fillInitial();
    this.moves = def.moves || 0;
    this.timeLeft = def.timed || 0;
    this.score = 0;
    this.cascade = 0; this.turnMaxCascade = 0;
    this.fever = 0;
    this.queue = []; this.reserved = new Set();
    this.stamp = 1; this.clearT = 0; this.lastKillT = 0; this.pending = 0;
    this.moveMade = false; this.hairKilled = false;
    this.inBonus = false; this.bonusT = 0;
    this.spawnCool = 6;
    this.hintT = 0; this.hint = null;
    this.stars = 0;
    this.stats = { specials: 0, combos: 0, maxCascade: 0, kittens: 0 };
    const cd = opts.companion ? COMPANIONS.find(x => x.id === opts.companion) : null;
    this.comp = cd ? { id: cd.id, charge: 0, max: cd.max } : null;
    this.time = 0;
    this.phase = 'idle';
  }

  /* ---------- 盤面查詢 ---------- */
  countIce() { let n = 0; for (const row of this.cells) for (const cl of row) if (cl.on) n += cl.ice; return n; }
  countKind(kind) {
    let n = 0;
    for (const row of this.tiles) for (const t of row) if (t && t.kind === kind && !t.dying) n++;
    return n;
  }
  colorAt(r, c) {
    if (!this.inside(r, c)) return -1;
    const t = this.tiles[r][c];
    return (t && t.kind === 'gem' && !t.dying && t.color >= 0) ? t.color : -1;
  }
  swappable(r, c) {
    if (!this.inside(r, c)) return false;
    const cl = this.cells[r][c], t = this.tiles[r][c];
    return cl.on && !cl.lock && !!t && !t.dying && (t.kind === 'gem' || t.kind === 'kitten');
  }
  movable(r, c) {
    const t = this.tiles[r][c];
    return !!t && !t.dying && (t.kind === 'gem' || t.kind === 'kitten') && !this.cells[r][c].lock;
  }
  remaining(g) {
    switch (g.type) {
      case 'score': return Math.max(0, g.need - this.score);
      case 'ice': return this.countIce();
      case 'crate': return this.countKind('crate');
      case 'hair': return this.countKind('hair');
      default: return Math.max(0, g.need - g.have);
    }
  }
  goalsDone() { return this.goals.length > 0 && this.goals.every(g => this.remaining(g) <= 0); }
  mult() { return (1 + 0.5 * Math.max(0, this.cascade - 1)) * (this.fever > 0 ? 2 : 1); }
  forGems(fn) {
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const t = this.tiles[r][c];
      if (t && t.kind === 'gem' && !t.dying && this.cells[r][c].on) fn(t, r, c);
    }
  }
  plainGems(noLock) {
    const out = [];
    this.forGems((t, r, c) => { if (!t.special && (!noLock || !this.cells[r][c].lock)) out.push([r, c]); });
    return out;
  }
  mostCommonColor() {
    const cnt = new Array(6).fill(0);
    this.forGems(t => { if (t.color >= 0) cnt[t.color]++; });
    let best = 0;
    for (let i = 1; i < 6; i++) if (cnt[i] > cnt[best]) best = i;
    return best;
  }
  shuffleArr(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = this.ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ---------- 初始盤面 ---------- */
  safeColor(r, c) {
    const order = this.shuffleArr([...Array(this.ncolors).keys()]);
    for (const k of order) {
      if (this.colorAt(r, c - 1) === k && this.colorAt(r, c - 2) === k) continue;
      if (this.colorAt(r - 1, c) === k && this.colorAt(r - 2, c) === k) continue;
      if (this.colorAt(r - 1, c) === k && this.colorAt(r, c - 1) === k && this.colorAt(r - 1, c - 1) === k) continue;
      return k;
    }
    return order[0];
  }
  fillInitial() {
    const spots = [];
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++)
      if (this.cells[r][c].on && !this.tiles[r][c]) spots.push([r, c]);
    for (let attempt = 0; attempt < 40; attempt++) {
      for (const [r, c] of spots) this.tiles[r][c] = null;
      for (const [r, c] of spots) {
        const t = this.newTile('gem', this.safeColor(r, c));
        t.x = c; t.y = r;
        this.tiles[r][c] = t;
      }
      if (this.findGroups().length === 0 && this.findMoves(1).length > 0) break;
    }
  }

  /* ---------- 配對偵測 ---------- */
  findGroups() {
    const W = this.W, H = this.H;
    const items = [];
    for (let r = 0; r < H; r++) {
      let c = 0;
      while (c < W) {
        const k = this.colorAt(r, c);
        if (k < 0) { c++; continue; }
        let e = c;
        while (e + 1 < W && this.colorAt(r, e + 1) === k) e++;
        if (e - c >= 2) { const cells = []; for (let x = c; x <= e; x++) cells.push([r, x]); items.push({ dir: 'h', cells, color: k }); }
        c = e + 1;
      }
    }
    for (let c = 0; c < W; c++) {
      let r = 0;
      while (r < H) {
        const k = this.colorAt(r, c);
        if (k < 0) { r++; continue; }
        let e = r;
        while (e + 1 < H && this.colorAt(e + 1, c) === k) e++;
        if (e - r >= 2) { const cells = []; for (let y = r; y <= e; y++) cells.push([y, c]); items.push({ dir: 'v', cells, color: k }); }
        r = e + 1;
      }
    }
    for (let r = 0; r < H - 1; r++) for (let c = 0; c < W - 1; c++) {
      const k = this.colorAt(r, c);
      if (k >= 0 && this.colorAt(r, c + 1) === k && this.colorAt(r + 1, c) === k && this.colorAt(r + 1, c + 1) === k)
        items.push({ dir: 's', cells: [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]], color: k });
    }
    if (!items.length) return [];
    const parent = items.map((_, i) => i);
    const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const owner = new Map();
    items.forEach((it, i) => it.cells.forEach(([r, c]) => {
      const kk = K(r, c);
      if (owner.has(kk)) { const a = find(i), b = find(owner.get(kk)); if (a !== b) parent[a] = b; }
      else owner.set(kk, i);
    }));
    const gm = new Map();
    items.forEach((it, i) => {
      const root = find(i);
      if (!gm.has(root)) gm.set(root, { items: [], cells: new Map(), color: it.color });
      const g = gm.get(root);
      g.items.push(it);
      it.cells.forEach(([r, c]) => g.cells.set(K(r, c), [r, c]));
    });
    const out = [];
    for (const g of gm.values()) {
      let maxLen = 0, hasH = false, hasV = false, hasS = false, long = null;
      for (const it of g.items) {
        if (it.dir === 's') { hasS = true; continue; }
        if (it.dir === 'h') hasH = true; else hasV = true;
        if (it.cells.length > maxLen) { maxLen = it.cells.length; long = it; }
      }
      let special = null;
      if (maxLen >= 5) special = 'color';
      else if (hasH && hasV) special = 'bomb';
      else if (maxLen === 4) special = long.dir;
      else if (hasS) special = 'plane';
      out.push({ cells: [...g.cells.values()], color: g.color, special, items: g.items, long });
    }
    return out;
  }
  matchAt(r, c) {
    const k = this.colorAt(r, c);
    if (k < 0) return false;
    let a = c, b = c;
    while (this.colorAt(r, a - 1) === k) a--;
    while (this.colorAt(r, b + 1) === k) b++;
    if (b - a >= 2) return true;
    a = r; b = r;
    while (this.colorAt(a - 1, c) === k) a--;
    while (this.colorAt(b + 1, c) === k) b++;
    if (b - a >= 2) return true;
    for (const [dr, dc] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const r0 = r + dr, c0 = c + dc;
      if (this.colorAt(r0, c0) === k && this.colorAt(r0 + 1, c0) === k && this.colorAt(r0, c0 + 1) === k && this.colorAt(r0 + 1, c0 + 1) === k) return true;
    }
    return false;
  }
  isComboPair(a, b) {
    if (a.kind !== 'gem' || b.kind !== 'gem') return false;
    return (a.special && b.special) || a.special === 'color' || b.special === 'color';
  }
  findMoves(limit) {
    const res = [];
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (!this.swappable(r, c) || !this.swappable(r2, c2)) continue;
        const a = this.tiles[r][c], b = this.tiles[r2][c2];
        let ok = this.isComboPair(a, b);
        if (!ok) {
          this.tiles[r][c] = b; this.tiles[r2][c2] = a;
          ok = this.matchAt(r, c) || this.matchAt(r2, c2);
          this.tiles[r][c] = a; this.tiles[r2][c2] = b;
        }
        if (ok) { res.push([r, c, r2, c2]); if (limit && res.length >= limit) return res; }
      }
    }
    return res;
  }

  /* ---------- 玩家操作 ---------- */
  trySwap(r1, c1, r2, c2, free) {
    if (this.phase !== 'idle') return false;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return false;
    if (!this.swappable(r1, c1) || !this.swappable(r2, c2)) return false;
    const a = this.tiles[r1][c1], b = this.tiles[r2][c2];
    this.tiles[r1][c1] = b; this.tiles[r2][c2] = a;
    this.sw = { r1, c1, r2, c2, free: !!free, t: 0, back: false,
      anims: [{ t: a, fx: c1, fy: r1, tx: c2, ty: r2 }, { t: b, fx: c2, fy: r2, tx: c1, ty: r1 }] };
    this.phase = 'swap';
    this.hint = null; this.hintT = 0;
    this.sfx('swap');
    return true;
  }
  commitSwap() {
    const { r1, c1, r2, c2, free } = this.sw;
    const a = this.tiles[r2][c2], b = this.tiles[r1][c1];
    if (this.isComboPair(a, b)) {
      this.useMove(free);
      this.startClear();
      this.cascade = 1;
      this.doCombo(a, r2, c2, b, r1, c1);
      this.flushPoints(r2, c2);
      return;
    }
    const groups = this.findGroups();
    if (groups.length) {
      this.useMove(free);
      this.startClear();
      this.cascade = 1; this.turnMaxCascade = 1;
      this.processGroups(groups, [[r2, c2], [r1, c1]]);
      return;
    }
    if (free) { this.useMove(true); this.endTurn(); return; }
    this.tiles[r1][c1] = a; this.tiles[r2][c2] = b;
    this.sw.back = true; this.sw.t = 0;
    this.sw.anims = this.sw.anims.map(an => ({ t: an.t, fx: an.tx, fy: an.ty, tx: an.fx, ty: an.fy }));
    this.sfx('nope');
    this.emit({ type: 'nope', r: r2, c: c2 });
  }
  useMove(free) {
    if (!free && this.mode !== 'timed') this.moves--;
    this.moveMade = !free;
    this.hairKilled = false;
    this.turnMaxCascade = 0;
  }
  useHammer(r, c) {
    if (this.phase !== 'idle' || !this.inside(r, c) || !this.cells[r][c].on) return false;
    const t = this.tiles[r][c];
    if (!t && !this.cells[r][c].ice) return false;
    this.startClear();
    this.cascade = 1;
    this.emit({ type: 'hammer', r, c });
    this.sfx('hammer');
    this.queue.push({ kind: 'hit', r, c, at: 0.28 });
    return true;
  }
  useShuffle() {
    if (this.phase !== 'idle') return false;
    this.shuffle();
    return true;
  }
  addMoves(n) {
    this.moves += n;
    if (this.phase === 'lost') {
      this.phase = 'idle';
      if (!this.findMoves(1).length) this.shuffle();
    }
  }
  skillReady() { return !!this.comp && this.comp.charge >= this.comp.max; }
  useSkill() {
    if (this.phase !== 'idle' || !this.skillReady()) return false;
    const id = this.comp.id;
    this.comp.charge = 0;
    this.emit({ type: 'skill', id });
    this.sfx('meow', 1);
    this.hint = null; this.hintT = 0;
    if (id === 'snow') {
      if (this.mode === 'timed') { this.timeLeft += 8; this.emit({ type: 'text', text: '+8 秒' }); }
      else { this.moves += 3; this.emit({ type: 'text', text: '步數 +3' }); }
      const p = this.shuffleArr(this.plainGems(true)).slice(0, 2);
      for (const [r, c] of p) { const t = this.tiles[r][c]; t.special = this.rand() < 0.5 ? 'h' : 'v'; t.born = 0.4; this.emit({ type: 'special', r, c }); }
      return true;
    }
    this.startClear();
    this.cascade = 1;
    if (id === 'mochi') {
      const p = this.shuffleArr(this.plainGems(true)).slice(0, 3);
      p.forEach(([r, c], i) => {
        const t = this.tiles[r][c]; t.special = 'bomb'; t.born = 0.4;
        this.emit({ type: 'special', r, c });
        this.queue.push({ kind: 'hit', r, c, at: 0.55 + i * 0.18 });
      });
    } else if (id === 'pudding') {
      for (let i = 0; i < 6; i++) {
        const tg = this.pickTarget(-1, -1);
        if (!tg) break;
        this.emit({ type: 'paw', r: tg[0], c: tg[1], delay: 0.15 + i * 0.13 });
        this.queue.push({ kind: 'hit', r: tg[0], c: tg[1], at: 0.3 + i * 0.13 });
      }
    } else if (id === 'sesame') {
      const k = this.mostCommonColor();
      const list = [];
      this.forGems((t, r, c) => { if (t.color === k) list.push([r, c]); });
      list.forEach(([r, c], i) => {
        this.emit({ type: 'claw', r, c, delay: 0.1 + i * 0.03 });
        this.queue.push({ kind: 'hit', r, c, at: 0.3 + i * 0.03 });
      });
    }
    return true;
  }

  /* ---------- 消除處理 ---------- */
  startClear() {
    this.phase = 'clear';
    this.clearT = 0; this.lastKillT = 0;
    this.queue = []; this.reserved = new Set();
    this.pending = 0;
  }
  chooseSpawn(g, prefer) {
    const inG = new Set(g.cells.map(([r, c]) => K(r, c)));
    const ok = ([r, c]) => { const t = this.tiles[r][c]; return t && !t.special; };
    if (prefer) for (const p of prefer) if (inG.has(K(p[0], p[1])) && ok(p)) return p;
    if (g.special === 'bomb') {
      const hs = new Set(), vs = new Set();
      for (const it of g.items) for (const [r, c] of it.cells) (it.dir === 'h' ? hs : it.dir === 'v' ? vs : new Set()).add(K(r, c));
      for (const p of g.cells) if (hs.has(K(p[0], p[1])) && vs.has(K(p[0], p[1])) && ok(p)) return p;
    }
    if (g.long) { const p = g.long.cells[Math.floor(g.long.cells.length / 2)]; if (ok(p)) return p; }
    for (const p of g.cells) if (ok(p)) return p;
    return null;
  }
  processGroups(groups, prefer) {
    for (const g of groups) {
      const spawn = g.special ? this.chooseSpawn(g, prefer) : null;
      this.stamp++;
      const st = this.stamp;
      let sr = 0, sc = 0;
      for (const [r, c] of g.cells) {
        sr += r; sc += c;
        if (spawn && r === spawn[0] && c === spawn[1]) {
          const cl = this.cells[r][c];
          cl.stamp = st;
          if (cl.lock) { cl.lock = 0; this.emit({ type: 'unlock', r, c }); }
          else if (cl.ice > 0) { cl.ice--; this.pending += 80; this.emit({ type: 'ice', r, c, left: cl.ice }); }
          this.pending += 30 * this.mult();
          this.charge(1);
          continue;
        }
        this.hitCell(r, c);
      }
      this.stamp++;
      for (const [r, c] of g.cells) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (!this.inside(nr, nc)) continue;
        const t = this.tiles[nr][nc];
        if (t && !t.dying && (t.kind === 'crate' || t.kind === 'hair')) this.hitCell(nr, nc);
      }
      if (spawn) {
        const t = this.tiles[spawn[0]][spawn[1]];
        t.special = g.special;
        if (g.special === 'color') t.color = -1;
        t.born = 0.45;
        this.stats.specials++;
        this.pending += { h: 120, v: 120, bomb: 200, plane: 150, color: 400 }[g.special];
        this.emit({ type: 'special', r: spawn[0], c: spawn[1], kind: g.special });
        this.sfx('special', g.special === 'color' ? 2 : 1);
        if (this.mode === 'timed') { const bonus = g.special === 'color' ? 3 : 1; this.timeLeft += bonus; this.emit({ type: 'text', text: '+' + bonus + ' 秒', r: spawn[0], c: spawn[1] }); }
      }
      this.flushPoints(sr / g.cells.length, sc / g.cells.length, g.color);
    }
    this.sfx('pop', this.cascade);
    this.stats.maxCascade = Math.max(this.stats.maxCascade, this.cascade);
    if (BANNERS[this.cascade]) this.emit({ type: 'banner', text: BANNERS[Math.min(this.cascade, BANNERS.length - 1)], level: this.cascade });
    else if (this.cascade >= BANNERS.length) this.emit({ type: 'banner', text: BANNERS[BANNERS.length - 1], level: this.cascade });
  }
  flushPoints(r, c, color) {
    if (this.pending > 0) {
      const pts = Math.round(this.pending / 10) * 10;
      this.score += pts;
      this.emit({ type: 'score', r, c, n: pts, color: color == null ? -1 : color });
    }
    this.pending = 0;
  }
  charge(n) {
    if (this.comp && !this.inBonus) this.comp.charge = Math.min(this.comp.max, this.comp.charge + n);
  }
  hitCell(r, c) {
    if (!this.inside(r, c)) return false;
    const cell = this.cells[r][c];
    if (!cell.on || cell.stamp === this.stamp) return false;
    cell.stamp = this.stamp;
    const t = this.tiles[r][c];
    if (t && !t.dying) {
      if (t.kind === 'gem') {
        if (cell.lock > 0) {
          cell.lock--; this.pending += 50;
          this.emit({ type: 'unlock', r, c }); this.sfx('unlock');
          return true;
        }
        this.killTile(r, c, t);
      } else if (t.kind === 'crate') {
        t.hp--; t.hit = 0.25; this.pending += 100;
        this.emit({ type: 'crate', r, c, hp: t.hp }); this.sfx('crate');
        if (t.hp <= 0) this.killTile(r, c, t);
        return true;
      } else if (t.kind === 'hair') {
        this.killTile(r, c, t); this.hairKilled = true; this.pending += 80;
        return true;
      }
    }
    if (cell.ice > 0) {
      cell.ice--; this.pending += 80;
      this.emit({ type: 'ice', r, c, left: cell.ice }); this.sfx('ice');
    }
    return true;
  }
  goalIndex(type, color) {
    return this.goals.findIndex(g => g.type === type && (color == null || g.color === color));
  }
  killTile(r, c, t) {
    t.dying = 0.0001;
    this.lastKillT = this.clearT;
    if (t.kind === 'gem') {
      this.pending += 30 * this.mult();
      this.charge(1);
      if (t.color >= 0) {
        const gi = this.goals.findIndex(g => g.type === 'color' && g.color === t.color && g.have < g.need);
        if (gi >= 0) { this.goals[gi].have++; this.emit({ type: 'collect', r, c, gi, icon: 'g' + t.color }); }
      }
      this.emit({ type: 'pop', r, c, color: t.color, special: t.special });
      if (t.special && !t.used) {
        t.used = true;
        this.queue.push({ kind: 'act', special: t.special, r, c, color: t.color, at: this.clearT + 0.11 });
      }
    } else if (t.kind === 'kitten') {
      if (this.kittenGoal) this.kittenGoal.have++;
      this.stats.kittens++;
      this.pending += 1000;
      this.emit({ type: 'kitten', r, c, gi: this.goalIndex('kitten') });
      this.sfx('meow', 2);
    } else if (t.kind === 'crate') {
      this.emit({ type: 'crateBreak', r, c, gi: this.goalIndex('crate') });
    } else if (t.kind === 'hair') {
      this.emit({ type: 'hairBreak', r, c, gi: this.goalIndex('hair') }); this.sfx('hair');
    }
  }
  runQueue() {
    this.queue.sort((a, b) => a.at - b.at);
    while (this.queue.length && this.queue[0].at <= this.clearT) {
      const it = this.queue.shift();
      this.stamp++;
      this.runItem(it);
      this.flushPoints(it.r, it.c, it.color);
    }
  }
  runItem(it) {
    const { r, c } = it;
    switch (it.kind) {
      case 'hit': this.hitCell(r, c); break;
      case 'all':
        this.emit({ type: 'flash' }); this.emit({ type: 'shake', amt: 14 }); this.sfx('color', 2);
        for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) this.hitCell(y, x);
        break;
      case 'land': {
        this.reserved.delete(K(r, c));
        this.emit({ type: 'land', r, c });
        if (it.carry) {
          const k = this.colorAt(r, c);
          this.hitCell(r, c);
          this.activate({ special: it.carry, r, c, color: k });
        } else this.hitCell(r, c);
        break;
      }
      case 'act': this.activate(it); break;
    }
  }
  line(r, c, dir, color) {
    this.emit({ type: 'beam', r, c, dir, color });
    if (dir === 'h') for (let x = 0; x < this.W; x++) this.hitCell(r, x);
    else for (let y = 0; y < this.H; y++) this.hitCell(y, c);
  }
  activate(it) {
    const { r, c } = it;
    switch (it.special) {
      case 'h': case 'v':
        this.sfx('line'); this.line(r, c, it.special, it.color); break;
      case 'cross':
        this.sfx('line', 1); this.emit({ type: 'shake', amt: 6 });
        this.line(r, c, 'h', it.color); this.line(r, c, 'v', it.color); break;
      case 'cross3':
        this.sfx('bomb', 1); this.emit({ type: 'shake', amt: 10 });
        for (let d = -1; d <= 1; d++) { this.line(r + d, c, 'h', it.color); this.line(r, c + d, 'v', it.color); }
        break;
      case 'bomb':
        this.sfx('bomb'); this.emit({ type: 'ring', r, c, rad: 2.6 }); this.emit({ type: 'shake', amt: 7 });
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (Math.abs(dr) + Math.abs(dc) <= 2) this.hitCell(r + dr, c + dc);
        break;
      case 'bigbomb':
        this.sfx('bomb', 2); this.emit({ type: 'ring', r, c, rad: 4.2 }); this.emit({ type: 'shake', amt: 14 });
        for (let dr = -3; dr <= 3; dr++) for (let dc = -3; dc <= 3; dc++)
          if ((Math.abs(dr) <= 2 && Math.abs(dc) <= 2) || Math.abs(dr) + Math.abs(dc) <= 3) this.hitCell(r + dr, c + dc);
        break;
      case 'color': {
        const k = it.color >= 0 ? it.color : this.mostCommonColor();
        this.sfx('color');
        const list = [];
        this.forGems((t, y, x) => { if (t.color === k) list.push([y, x]); });
        for (const [y, x] of list) { this.emit({ type: 'bolt', r, c, r2: y, c2: x, color: k }); this.hitCell(y, x); }
        break;
      }
      case 'plane': {
        this.sfx('plane');
        for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.hitCell(r + dr, c + dc);
        const tg = this.pickTarget(r, c);
        if (tg) {
          this.reserved.add(K(tg[0], tg[1]));
          this.emit({ type: 'plane', r, c, r2: tg[0], c2: tg[1], color: it.color, carry: it.carry || null, dur: 0.5 });
          this.queue.push({ kind: 'land', r: tg[0], c: tg[1], carry: it.carry || null, at: this.clearT + 0.5 });
          this.lastKillT = this.clearT + 0.5;
        }
        break;
      }
    }
  }
  pickTarget(or, oc) {
    let best = -1, list = [];
    const colorGoals = new Set(this.goals.filter(g => g.type === 'color' && g.have < g.need).map(g => g.color));
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const cell = this.cells[r][c];
      if (!cell.on || (r === or && c === oc) || this.reserved.has(K(r, c))) continue;
      const t = this.tiles[r][c];
      if (t && t.dying) continue;
      let p = 0;
      if (t && (t.kind === 'crate' || t.kind === 'hair')) p = 6;
      else if (t && t.kind === 'kitten') p = -1;
      else if (cell.lock) p = 5;
      else if (cell.ice) p = 4 + cell.ice;
      else if (t && t.kind === 'gem' && colorGoals.has(t.color)) p = 3;
      else if (t && t.kind === 'gem') p = 1;
      if (this.kittenGoal && r > 0 && this.tiles[r - 1][c] && this.tiles[r - 1][c].kind === 'kitten' && p >= 1) p = Math.max(p, 4);
      if (p < 0) continue;
      if (p > best) { best = p; list = [[r, c]]; }
      else if (p === best) list.push([r, c]);
    }
    return list.length ? list[this.ri(list.length)] : null;
  }
  doCombo(a, ra, ca, b, rb, cb) {
    const sa = a.special, sb = b.special;
    const isLine = s => s === 'h' || s === 'v';
    this.stats.combos++;
    this.stamp++;
    const kill = (t, r, c) => { t.used = true; this.killTile(r, c, t); };
    this.emit({ type: 'combo', r: ra, c: ca });
    if (sa === 'color' && sb === 'color') {
      kill(a, ra, ca); kill(b, rb, cb);
      this.emit({ type: 'banner', text: '彩虹大爆發！', level: 6 });
      this.queue.push({ kind: 'all', r: ra, c: ca, at: 0.25 });
      return;
    }
    if (sa === 'color' || sb === 'color') {
      const [ct, cr, cc, other] = sa === 'color' ? [a, ra, ca, b] : [b, rb, cb, a];
      kill(ct, cr, cc);
      const list = [];
      this.forGems((t, y, x) => { if (t.color === other.color && !t.dying) list.push([y, x, t]); });
      list.forEach(([y, x, t], i) => {
        if (other.special && !t.special) {
          t.special = (isLine(other.special)) ? (this.rand() < 0.5 ? 'h' : 'v') : other.special;
          t.born = 0.35;
        }
        this.emit({ type: 'bolt', r: cr, c: cc, r2: y, c2: x, color: other.color, delay: i * 0.02 });
        this.queue.push({ kind: 'hit', r: y, c: x, at: (other.special ? 0.45 : 0.15) + i * (other.special ? 0.07 : 0.025) });
      });
      this.sfx('color', 1);
      if (other.special) this.emit({ type: 'banner', text: '彩虹變身！', level: 5 });
      this.lastKillT = 0.5;
      return;
    }
    kill(a, ra, ca); kill(b, rb, cb);
    if (isLine(sa) && isLine(sb)) this.queue.push({ kind: 'act', special: 'cross', r: ra, c: ca, color: a.color, at: 0.05 });
    else if ((isLine(sa) && sb === 'bomb') || (isLine(sb) && sa === 'bomb')) {
      this.queue.push({ kind: 'act', special: 'cross3', r: ra, c: ca, color: a.color, at: 0.05 });
      this.emit({ type: 'banner', text: '十字爆破！', level: 4 });
    } else if (sa === 'bomb' && sb === 'bomb') {
      this.queue.push({ kind: 'act', special: 'bigbomb', r: ra, c: ca, color: a.color, at: 0.05 });
      this.emit({ type: 'banner', text: '超級大爆炸！', level: 5 });
    } else if (sa === 'plane' && sb === 'plane') {
      for (let i = 0; i < 3; i++) this.queue.push({ kind: 'act', special: 'plane', r: ra, c: ca, color: a.color, at: 0.05 + i * 0.08 });
      this.emit({ type: 'banner', text: '飛機中隊！', level: 4 });
    } else {
      const carry = sa === 'plane' ? sb : sa;
      this.queue.push({ kind: 'act', special: 'plane', carry, r: ra, c: ca, color: a.color, at: 0.05 });
    }
  }
  removeDead() {
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const t = this.tiles[r][c];
      if (t && t.dying > 0) this.tiles[r][c] = null;
    }
  }

  /* ---------- 重力與補位 ---------- */
  spawnTile() {
    const g = this.kittenGoal;
    if (g && !this.inBonus && this.kittensSpawned < g.need) {
      this.spawnCool--;
      const onBoard = this.countKind('kitten');
      const lowMoves = this.moves <= (g.need - g.have) * 5;
      if (onBoard < 2 && this.spawnCool <= 0 && (this.rand() < 0.2 || lowMoves || onBoard === 0)) {
        this.kittensSpawned++;
        this.spawnCool = 14;
        return this.newTile('kitten', -1);
      }
    }
    return this.newTile('gem', this.ri(this.ncolors));
  }
  settle() {
    const spawnCount = new Array(this.W).fill(0);
    let guard = 0;
    for (;;) {
      if (guard++ > 1000) break;
      for (let c = 0; c < this.W; c++) {
        for (let r = this.H - 1; r >= 0; r--) {
          if (!this.cells[r][c].on || this.tiles[r][c]) continue;
          let k = r - 1, src = -1, blocked = false;
          while (k >= 0) {
            if (!this.cells[k][c].on) { k--; continue; }
            const t = this.tiles[k][c];
            if (!t) { k--; continue; }
            if (this.movable(k, c)) src = k; else blocked = true;
            break;
          }
          if (src >= 0) { this.tiles[r][c] = this.tiles[src][c]; this.tiles[src][c] = null; }
          else if (!blocked) {
            const t = this.spawnTile();
            t.x = c; t.y = this.topOn[c] - 1 - spawnCount[c]++; t.vy = 0;
            this.tiles[r][c] = t;
          }
        }
      }
      let moved = false;
      outer:
      for (let r = this.H - 1; r >= 1; r--) {
        for (let c = 0; c < this.W; c++) {
          if (!this.cells[r][c].on || this.tiles[r][c]) continue;
          const dirs = ((r + c + guard) & 1) ? [-1, 1] : [1, -1];
          for (const dc of dirs) {
            const cc = c + dc;
            if (cc < 0 || cc >= this.W || !this.cells[r - 1][cc].on) continue;
            if (!this.movable(r - 1, cc)) continue;
            this.tiles[r][c] = this.tiles[r - 1][cc]; this.tiles[r - 1][cc] = null;
            moved = true;
            break outer;
          }
        }
      }
      if (!moved) break;
    }
  }
  moveTiles(dt) {
    let done = true;
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const t = this.tiles[r][c];
      if (!t) continue;
      if (t.y < r) {
        t.vy = Math.min(22, t.vy + 55 * dt);
        t.y += t.vy * dt;
        if (t.y >= r) { t.y = r; if (t.vy > 4) t.land = 0.18; t.vy = 0; }
        else done = false;
      } else if (t.y > r) {
        t.y += (r - t.y) * Math.min(1, dt * 12);
        if (Math.abs(t.y - r) < 0.01) t.y = r; else done = false;
      }
      if (t.x !== c) {
        const d = c - t.x;
        const step = 9 * dt;
        if (Math.abs(d) <= step) t.x = c; else { t.x += Math.sign(d) * step; done = false; }
      }
    }
    return done;
  }
  shuffle() {
    const pos = [];
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++)
      if (this.cells[r][c].on && !this.cells[r][c].lock && this.tiles[r][c] && this.tiles[r][c].kind === 'gem') pos.push([r, c]);
    const tiles = pos.map(([r, c]) => this.tiles[r][c]);
    let ok = false;
    for (let attempt = 0; attempt < 80 && !ok; attempt++) {
      this.shuffleArr(tiles);
      pos.forEach(([r, c], i) => { this.tiles[r][c] = tiles[i]; });
      ok = this.findGroups().length === 0 && this.findMoves(1).length > 0;
    }
    if (!ok) {
      // 保底一：連被纏住的物件也重新上色
      const all = [];
      this.forGems((t, r, c) => { if (!t.special) all.push([r, c]); });
      for (let attempt = 0; attempt < 60 && !ok; attempt++) {
        for (const [r, c] of all) this.tiles[r][c].color = this.safeColor(r, c);
        ok = this.findGroups().length === 0 && this.findMoves(1).length > 0;
      }
    }
    if (!ok) {
      // 保底二：解開所有毛線，保證有步可走
      for (const row of this.cells) for (const cl of row) cl.lock = 0;
      for (let attempt = 0; attempt < 60 && !ok; attempt++) {
        this.forGems((t, r, c) => { if (!t.special) t.color = this.safeColor(r, c); });
        ok = this.findGroups().length === 0 && this.findMoves(1).length > 0;
      }
    }
    this.phase = 'shuffle';
    this.shuffleT = 0;
    this.emit({ type: 'banner', text: '洗牌喵～', level: 1 });
    this.sfx('shuffle');
  }

  /* ---------- 回合流程 ---------- */
  afterFall() {
    let rescued = false;
    for (let c = 0; c < this.W; c++) {
      const r = this.exitRow[c];
      if (r < 0) continue;
      const t = this.tiles[r][c];
      if (t && t.kind === 'kitten' && !t.dying) {
        if (!rescued) { this.startClear(); rescued = true; }
        this.killTile(r, c, t);
        this.flushPoints(r, c);
      }
    }
    const groups = this.findGroups();
    if (groups.length) {
      if (!rescued) this.startClear();
      this.cascade++;
      this.turnMaxCascade = Math.max(this.turnMaxCascade, this.cascade);
      this.processGroups(groups, null);
    }
    if (rescued || groups.length) return;
    this.endTurn();
  }
  endTurn() {
    this.cascade = 0;
    if (this.moveMade) {
      this.moveMade = false;
      if (!this.hairKilled && this.countKind('hair') > 0) this.spreadHair();
      if (this.turnMaxCascade >= 4) {
        this.fever = 3;
        this.emit({ type: 'fever' }); this.sfx('fever');
      } else if (this.fever > 0) this.fever--;
    }
    this.hairKilled = false;
    this.turnMaxCascade = 0;
    if (this.inBonus) { this.bonusStep(); return; }
    if (this.mode === 'timed') {
      if (this.timeLeft <= 0) { this.phase = 'over'; this.sfx('win'); return; }
    } else {
      if (this.goalsDone()) { this.startBonus(); return; }
      if (this.moves <= 0) { this.phase = 'lost'; this.sfx('lose'); return; }
    }
    if (!this.findMoves(1).length) { this.shuffle(); return; }
    this.phase = 'idle'; this.hintT = 0; this.hint = null;
  }
  spreadHair() {
    const opts = [];
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const t = this.tiles[r][c];
      if (!t || t.kind !== 'hair') continue;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr, nc = c + dc;
        if (!this.inside(nr, nc) || !this.cells[nr][nc].on || this.cells[nr][nc].lock) continue;
        const n = this.tiles[nr][nc];
        if (n && n.kind === 'gem' && !n.special && !n.dying) opts.push([nr, nc, r, c]);
      }
    }
    if (!opts.length) return;
    const [r, c, fr, fc] = opts[this.ri(opts.length)];
    const n = this.tiles[r][c];
    n.kind = 'hair'; n.color = -1; n.hp = 1; n.born = 0.4;
    this.emit({ type: 'spread', r, c, fr, fc }); this.sfx('hair', 1);
  }
  startBonus() {
    this.inBonus = true;
    this.movesAtWin = this.moves;
    this.phase = 'bonusIntro';
    this.bonusT = 0;
    this.emit({ type: 'banner', text: '過關！喵喵狂歡！', level: 6, big: true });
    this.sfx('meow', 3);
  }
  bonusStep() {
    const sp = [];
    this.forGems((t, r, c) => { if (t.special) sp.push([r, c]); });
    if (sp.length) {
      this.startClear();
      this.cascade = 1;
      sp.forEach(([r, c], i) => this.queue.push({ kind: 'hit', r, c, at: 0.05 + i * 0.1 }));
      return;
    }
    if (this.moves > 0) { this.phase = 'bonusConvert'; this.bonusT = 0; return; }
    this.finishWin();
  }
  finishWin() {
    const d = this.def;
    this.stars = 1;
    if (d.s2 && this.score >= d.s2) this.stars = 2;
    if (d.s3 && this.score >= d.s3) this.stars = 3;
    this.phase = 'won';
    this.sfx('win');
  }

  update(dt) {
    if (dt > 0.05) dt = 0.05;
    this.time += dt;
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const t = this.tiles[r][c];
      if (!t) continue;
      if (t.dying > 0) t.dying += dt;
      if (t.born > 0) t.born = Math.max(0, t.born - dt);
      if (t.land > 0) t.land = Math.max(0, t.land - dt);
      if (t.hit > 0) t.hit = Math.max(0, t.hit - dt);
    }
    if (this.mode === 'timed' && this.phase !== 'over' && this.timeLeft > 0) this.timeLeft = Math.max(0, this.timeLeft - dt);
    switch (this.phase) {
      case 'idle':
        this.hintT += dt;
        if (this.mode === 'timed' && this.timeLeft <= 0) { this.phase = 'over'; this.sfx('win'); }
        break;
      case 'swap': {
        const sw = this.sw;
        sw.t += dt;
        const p = Math.min(1, sw.t / SWAP_T);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        for (const an of sw.anims) { an.t.x = an.fx + (an.tx - an.fx) * e; an.t.y = an.fy + (an.ty - an.fy) * e; }
        if (p >= 1) {
          if (sw.back) { this.phase = 'idle'; }
          else this.commitSwap();
        }
        break;
      }
      case 'clear':
        this.clearT += dt;
        this.runQueue();
        this.moveTiles(dt);
        if (!this.queue.length && this.clearT - this.lastKillT >= DIE_T && this.clearT >= 0.12) {
          this.removeDead();
          this.settle();
          this.phase = 'fall';
        }
        break;
      case 'fall':
        if (this.moveTiles(dt)) this.afterFall();
        break;
      case 'shuffle':
        this.shuffleT += dt;
        if (this.moveTiles(dt) && this.shuffleT > 0.5) { this.phase = 'idle'; this.hintT = 0; this.hint = null; }
        break;
      case 'bonusIntro':
        this.bonusT += dt;
        if (this.bonusT > 1.1) this.bonusStep();
        break;
      case 'bonusConvert':
        this.bonusT += dt;
        while (this.bonusT >= 0.11 && this.phase === 'bonusConvert') {
          this.bonusT -= 0.11;
          const p = this.plainGems(true);
          if (!p.length || this.moves <= 0) { this.moves = 0; this.bonusStep(); break; }
          const [r, c] = p[this.ri(p.length)];
          const t = this.tiles[r][c];
          t.special = this.rand() < 0.5 ? 'h' : 'v'; t.born = 0.35;
          this.moves--;
          this.score += 300;
          this.emit({ type: 'special', r, c, kind: t.special });
          this.emit({ type: 'score', r, c, n: 300, color: t.color });
          this.sfx('special', 1);
          if (this.moves <= 0) { this.bonusStep(); break; }
        }
        break;
    }
  }
  isBusy() { return this.phase !== 'idle'; }
}

const api = { Match3, LEVELS, WORLDS, WORLD_TARGET, COMPANIONS, PIECES, makeDaily, makeTimed, mulberry32, SWAP_T };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else global.MeowCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
