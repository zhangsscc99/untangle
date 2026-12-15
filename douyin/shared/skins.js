// 题材材质（耳机线 / 毛线）与解锁式配色外观配置

export const MATERIALS = [
  { id: 'earphone', name: '耳机线', badge: '🎧' },
  { id: 'yarn', name: '毛线', badge: '🧶' },
];

export const SKINS = [
  {
    id: 'studio_classic',
    name: '原木工作室',
    desc: '经典清爽配色',
    unlockType: 'default',
    unlockValue: 0,
    unlockText: '初始解锁',
    bgBands: ['#171a24', '#1d2230', '#222838', '#262d3f'],
    boardFill: '#2b3245',
    boardBorder: '#434d68',
    boardGrid: 'rgba(255,255,255,0.04)',
    ropeColors: [
      { main: '#ff6b6b', hi: '#ffb3b3', dark: '#a83232', name: '珊瑚红' },
      { main: '#2ee6c5', hi: '#9ef9e8', dark: '#138270', name: '薄荷青' },
      { main: '#ffd166', hi: '#ffebb3', dark: '#b38219', name: '琥珀金' },
      { main: '#7b8cff', hi: '#bec7ff', dark: '#3e4ca8', name: '电光蓝' },
      { main: '#f472b6', hi: '#fbc2df', dark: '#a3336e', name: '樱桃粉' },
      { main: '#a3e635', hi: '#d9f99d', dark: '#5b8713', name: '青柠绿' },
    ],
  },
  {
    id: 'warm_knit',
    name: '暖日编织',
    desc: '柔和治愈毛线屋',
    unlockType: 'default',
    unlockValue: 0,
    unlockText: '初始解锁',
    bgBands: ['#241c19', '#2d231f', '#362a25', '#3e302a'],
    boardFill: '#45352e',
    boardBorder: '#695348',
    boardGrid: 'rgba(255,235,215,0.045)',
    ropeColors: [
      { main: '#f27d52', hi: '#ffc1a8', dark: '#9c4323', name: '陶土橘' },
      { main: '#6ec4a7', hi: '#b8ebd8', dark: '#337a62', name: '鼠尾草' },
      { main: '#f4c95d', hi: '#fce4a6', dark: '#a37b1d', name: '奶酪黄' },
      { main: '#8da4ef', hi: '#c9d5fa', dark: '#465ca3', name: '雾霾蓝' },
      { main: '#e58ab8', hi: '#f7c5de', dark: '#91436a', name: '豆沙粉' },
      { main: '#b8d669', hi: '#e1f0b1', dark: '#6d8528', name: '抹茶绿' },
    ],
  },
  {
    id: 'cyber_neon',
    name: '霓虹赛博',
    desc: '高饱和潮流夜光',
    unlockType: 'stars',
    unlockValue: 9,
    unlockText: '累计 9 星解锁',
    bgBands: ['#0d0b1a', '#130f26', '#191433', '#1f1840'],
    boardFill: '#1a1633',
    boardBorder: '#4c3899',
    boardGrid: 'rgba(56,239,255,0.05)',
    ropeColors: [
      { main: '#ff2e93', hi: '#ff96c9', dark: '#990c51', name: '赛博玫' },
      { main: '#00f5d4', hi: '#94fff1', dark: '#008c7a', name: '激光青' },
      { main: '#fee440', hi: '#fff4a8', dark: '#9e8b0d', name: '脉冲黄' },
      { main: '#00bbf9', hi: '#99e6ff', dark: '#006a8f', name: '霓虹蓝' },
      { main: '#9b5de5', hi: '#d3b3f7', dark: '#54268c', name: '电幻紫' },
      { main: '#70e000', hi: '#c1f58c', dark: '#3e7d00', name: '荧光绿' },
    ],
  },
  {
    id: 'sakura_cream',
    name: '樱花马卡龙',
    desc: '春日甜心色调',
    unlockType: 'stars',
    unlockValue: 10,
    unlockText: '累计 10 星解锁',
    bgBands: ['#281b25', '#32222f', '#3c2939', '#453042'],
    boardFill: '#473244',
    boardBorder: '#755370',
    boardGrid: 'rgba(255,220,240,0.05)',
    ropeColors: [
      { main: '#ff8fab', hi: '#ffc9d7', dark: '#b34b67', name: '樱花粉' },
      { main: '#72efdd', hi: '#c2faf2', dark: '#2c9989', name: '海盐薄荷' },
      { main: '#ffd670', hi: '#ffecb8', dark: '#b58a24', name: '柠檬奶油' },
      { main: '#a0c4ff', hi: '#d4e5ff', dark: '#4f73b0', name: '晴空蓝' },
      { main: '#cdb4db', hi: '#ebe0f2', dark: '#7c5d8f', name: '香芋紫' },
      { main: '#caffbf', hi: '#e8ffe3', dark: '#6aa85e', name: '青提绿' },
    ],
  },
  {
    id: 'aurora_velvet',
    name: '极光丝绒',
    desc: '深海冰川冷光',
    unlockType: 'stars',
    unlockValue: 22,
    unlockText: '累计 22 星解锁',
    bgBands: ['#0c1c24', '#102530', '#142f3d', '#18384a'],
    boardFill: '#173442',
    boardBorder: '#356a82',
    boardGrid: 'rgba(130,240,255,0.05)',
    ropeColors: [
      { main: '#38bdf8', hi: '#bae6fd', dark: '#0e6994', name: '冰川蓝' },
      { main: '#34d399', hi: '#a7f3d0', dark: '#147d56', name: '极光绿' },
      { main: '#f59e0b', hi: '#fde68a', dark: '#9c6004', name: '暖琥珀' },
      { main: '#c084fc', hi: '#e9d5ff', dark: '#6d35a6', name: '星云紫' },
      { main: '#fb7185', hi: '#fecdd3', dark: '#a33346', name: '极夜绯' },
      { main: '#2dd4bf', hi: '#99f6e4', dark: '#117a6d', name: '深海青' },
    ],
  },
  {
    id: 'master_gold',
    name: '鎏金大师',
    desc: '黑金典藏质感',
    unlockType: 'streak_or_stars',
    unlockValue: 40,
    unlockStreak: 5,
    unlockText: '5 连胜或 40 星解锁',
    bgBands: ['#141210', '#1c1915', '#24201a', '#2b261f'],
    boardFill: '#24201a',
    boardBorder: '#8c6d3b',
    boardGrid: 'rgba(255,215,120,0.05)',
    ropeColors: [
      { main: '#f5c542', hi: '#ffea9c', dark: '#9c7413', name: '鎏金色' },
      { main: '#e6e8ed', hi: '#ffffff', dark: '#8d94a3', name: '铂金银' },
      { main: '#e06d53', hi: '#f7b4a3', dark: '#8c3522', name: '赤铜红' },
      { main: '#5ec9b8', hi: '#b5f0e7', dark: '#277a6d', name: '翡翠青' },
      { main: '#a78bfa', hi: '#ddd6fe', dark: '#5b42ab', name: '曜石紫' },
      { main: '#fb923c', hi: '#fed7aa', dark: '#a6510d', name: '琥珀金' },
    ],
  },
];

export function getSkinById(id) {
  return SKINS.find((s) => s.id === id) || SKINS[0];
}

export function computeUnlockedSkins(totalStars, bestStreak) {
  const unlocked = [];
  for (let i = 0; i < SKINS.length; i++) {
    const s = SKINS[i];
    if (s.unlockType === 'default') {
      unlocked.push(s.id);
    } else if (s.unlockType === 'stars' && totalStars >= s.unlockValue) {
      unlocked.push(s.id);
    } else if (
      s.unlockType === 'streak_or_stars' &&
      (totalStars >= s.unlockValue || bestStreak >= (s.unlockStreak || 5))
    ) {
      unlocked.push(s.id);
    }
  }
  return unlocked;
}
