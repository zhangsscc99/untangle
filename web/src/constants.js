export const BOARD_W = 360;
export const BOARD_H = 480;
export const BOARD_PAD = 18;

export const ROPE_SEGMENTS = 20;
export const ROPE_NODES = ROPE_SEGMENTS + 1;

// Hit radius = 7.5% of board width (>= 5% viewport width requirement)
export const HIT_RADIUS_RATIO = 0.075;
export const HIT_RADIUS = BOARD_W * HIT_RADIUS_RATIO; // 27 logical px

export const ROPE_VISUAL_RADIUS = 6.2;
export const PEG_DEFAULT_RADIUS = 13;
export const PEG_CLEARANCE = 5.5;

export const PHYSICS = {
  dragIterations: 12,
  settleIterations: 4,
  settleFrames: 8,
  maxSubstepDist: 6,
  smoothingFactor: 0.06,
  maxStretchRatio: 0.98,
  midGripMinRatio: 0.30,
  midGripMaxRatio: 0.70,
};

export const THEMES = {
  earbud: {
    id: 'earbud',
    name: '耳机线',
    icon: '🎧',
    desc: '顺滑硅胶耳机线与金属插孔',
  },
  yarn: {
    id: 'yarn',
    name: '毛线',
    icon: '🧶',
    desc: '温润捻纺毛线与原木手工钉',
  },
};

export const PALETTES = [
  {
    id: 'classic',
    name: '经典原色',
    unlockStars: 0,
    boardBgEarbud: '#F4F1EA',
    boardBgYarn: '#F6EDE0',
    boardBorder: '#DDD4C3',
    dotColor: 'rgba(120, 108, 92, 0.16)',
    isDark: false,
    colors: [
      '#E85D5A', // Coral Red
      '#3A86D4', // Studio Blue
      '#2CA58D', // Jade Mint
      '#E89B2D', // Warm Amber
      '#8B5CF6', // Soft Plum
      '#E0569C', // Berry Rose
      '#2B9EB3', // Ocean Teal
    ],
  },
  {
    id: 'pastel',
    name: '马卡龙软糖',
    unlockStars: 3,
    boardBgEarbud: '#FAF5F7',
    boardBgYarn: '#FDF6EC',
    boardBorder: '#E7D8DF',
    dotColor: 'rgba(160, 128, 145, 0.18)',
    isDark: false,
    colors: [
      '#F28482',
      '#6EC1E4',
      '#68C3A3',
      '#F6BD60',
      '#B388EB',
      '#F497B6',
      '#72B5A4',
    ],
  },
  {
    id: 'neon',
    name: '赛博霓虹',
    unlockStars: 12,
    boardBgEarbud: '#171B26',
    boardBgYarn: '#1E1A24',
    boardBorder: '#2D3548',
    dotColor: 'rgba(148, 175, 225, 0.14)',
    isDark: true,
    colors: [
      '#FF4D6D',
      '#00D4FF',
      '#2EE59D',
      '#FFB703',
      '#B56BFF',
      '#FF66C4',
      '#38F9D7',
    ],
  },
  {
    id: 'matcha',
    name: '京都抹茶',
    unlockStars: 24,
    boardBgEarbud: '#EFF2EC',
    boardBgYarn: '#F3EFE6',
    boardBorder: '#D2DACB',
    dotColor: 'rgba(92, 112, 86, 0.17)',
    isDark: false,
    colors: [
      '#C85A3F',
      '#4A6B82',
      '#5C8D5A',
      '#D4A03D',
      '#7D6B91',
      '#B56576',
      '#3F7D73',
    ],
  },
  {
    id: 'sunset',
    name: '落日橘海',
    unlockStars: 42,
    boardBgEarbud: '#FBF1EA',
    boardBgYarn: '#F9ECE2',
    boardBorder: '#E9CFC0',
    dotColor: 'rgba(176, 110, 82, 0.16)',
    isDark: false,
    colors: [
      '#E76F51',
      '#3D5A80',
      '#2A9D8F',
      '#E9C46A',
      '#9B5DE5',
      '#F15BB5',
      '#00BBF9',
    ],
  },
  {
    id: 'gold',
    name: '鎏金织锦',
    unlockStars: 65,
    boardBgEarbud: '#1D1B1A',
    boardBgYarn: '#241E1A',
    boardBorder: '#473D32',
    dotColor: 'rgba(225, 193, 128, 0.16)',
    isDark: true,
    colors: [
      '#E6B85C',
      '#46A6C8',
      '#40B883',
      '#E06D53',
      '#B07CE8',
      '#E27A9E',
      '#68D1C4',
    ],
  },
];

export const CHAPTERS = [
  { id: 1, name: '初遇绕线', subtitle: '轻拖解开缠绕', color: '#E85D5A', start: 1, end: 6 },
  { id: 2, name: '木钉迷阵', subtitle: '绕开固定障碍钉', color: '#E89B2D', start: 7, end: 13 },
  { id: 3, name: '步步精打', subtitle: '步数受限精准解结', color: '#2CA58D', start: 14, end: 19 },
  { id: 4, name: '中段牵引', subtitle: '仅可握持中段套筒', color: '#3A86D4', start: 20, end: 25 },
  { id: 5, name: '极境解结', subtitle: '铁索锚定与七弦终试', color: '#8B5CF6', start: 26, end: 32 },
];

export const MECHANIC_INFO = {
  tutorial_drag: {
    label: '拖动解线',
    tip: '按住彩色绳身向箭头方向拖动，交叉归零即可过关！',
  },
  multi_rope: {
    label: '多绳交织',
    tip: '三根以上绳子缠绕在一起，先解开最外层的绳子更轻松！',
  },
  peg: {
    label: '固定障碍钉',
    tip: '铜木钉会挡住绳子，拖动绳身绕过障碍钉！',
  },
  move_limit: {
    label: '步数限制',
    tip: '上方显示剩余步数，在步数耗尽前解开所有交叉！',
  },
  mid_grip: {
    label: '中段牵引',
    tip: '带发光套筒的绳子只能拖动中段发光区域！',
  },
  locked_rope: {
    label: '固定锚定线',
    tip: '带金属铆钉的锚定线不可拖动，请移动其他绳子绕开它！',
  },
};
