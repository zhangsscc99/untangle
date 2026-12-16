// Core configuration, unwind physics constants, palettes, themes, modes & chapters (zero deps)

export const BOARD_W = 360;
export const BOARD_H = 480;
export const BOARD_PAD = 18;

export const TANGLE_CENTER = { x: 180, y: 204 };
export const TWIN_CORE_CENTERS = [
  { x: 138, y: 204 },
  { x: 222, y: 204 },
];

// Touch hit radius for grabbing visible free ends (>= 5% viewport width hard requirement)
export const HIT_RADIUS_RATIO = 0.08;
export const HIT_RADIUS = BOARD_W * HIT_RADIUS_RATIO; // 28.8 logical px

export const ROPE_VISUAL_RADIUS = 6.2;

export const UNWIND_CONFIG = {
  tailInitialLength: 36,
  minPullRatioToComplete: 0.92,
  releaseCompleteRatio: 0.72,
  blockedMaxSlack: 13,
  snagCinchPullDist: 34,
  cinchStepIncrement: 0.34,
  directionalMaxCos: Math.cos((80 * Math.PI) / 180), // ~80 deg cone
  slipAnimDurationMs: 420,
  snagShakeMs: 220,
  timeRushPenaltySec: 3,
  retractSpeed: 0.16,
  curveSamples: 26,
  tailNodesCount: 9,
};

export const WRAP_KINDS = {
  coil: {
    id: 'coil',
    name: '绕圈缠团',
    badge: '绕圈',
    desc: '毛线一圈压一圈缠绕，捏住最外层线头往外抽即可逐层退绕',
  },
  cross_strap: {
    id: 'cross_strap',
    name: '跨压互缠',
    badge: '跨压',
    desc: '外层毛线横跨压住内层线圈，须先抽开压在最上面的跨线',
  },
  slip_loop: {
    id: 'slip_loop',
    name: '套环活结',
    badge: '套环',
    desc: '环套扣住内层线身，被压住时硬拉会在卡点勒紧',
  },
  interweave: {
    id: 'interweave',
    name: '多股回绕',
    badge: '回绕',
    desc: '同一股毛线多次绕入缠团，抽掉外层后内层可能仍被他股压住',
  },
  directional_pull: {
    id: 'directional_pull',
    name: '顺向退绕',
    badge: '顺向',
    desc: '环口带方向约束，须顺着线头自然出线方向往外抽',
  },
  double_turn: {
    id: 'double_turn',
    name: '双匝厚圈',
    badge: '双匝',
    desc: '双匝加厚缠圈，需要更长距离一气拉出完成退绕',
  },
  multi_core: {
    id: 'multi_core',
    name: '双核八字缠',
    badge: '双核',
    desc: '双毛线团 8 字跨接互缠，先抽跨团外桥再逐核解散',
  },
};

export const HINT_CONFIG = {
  classicCharges: 2,
  parCharges: 1,
  rushCharges: 1,
  bossCharges: 1,
  dailyCharges: 2,
  cooldownMs: 8000,
  durationMs: 3200,
  starCapOnUse: 2,
};

export const REWARD_GATE_MODES = {
  OFF: 'off',
  PLACEHOLDER: 'placeholder',
};

export const REVIVE_CONFIG = {
  dailyFreeQuota: 3,
  classicTimeReviveBonusSec: 30,
  rushTimeReviveBonusSec: 25,
  minTimeAfterMoveReviveSec: 20,
  rewardGateDefaultMode: REWARD_GATE_MODES.PLACEHOLDER,
  rewardGateCountdownSec: 3,
  rewardGateTimeoutSec: 15,
};

export const GAME_MODES = {
  classic: {
    id: 'classic',
    name: '经典抽线',
    shortName: '经典',
    icon: '🧶',
    desc: '36 关递进缠层主线，捏线头逐层退绕解开毛线团',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  par_challenge: {
    id: 'par_challenge',
    name: '限步精抽',
    shortName: '限步',
    icon: '🎯',
    desc: '严格步数内逐层抽清缠团，杜绝卡点硬拉赢取勋章',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  time_rush: {
    id: 'time_rush',
    name: '限时冲刺',
    shortName: '限时',
    icon: '⏱️',
    desc: '90 秒连续抽线冲刺，清团加时，硬拉卡点扣秒',
    hasPenalty: true,
    hasTimer: true,
    defaultTimeSec: 90,
    clearBonusSec: 12,
    freeHints: false,
  },
  boss: {
    id: 'boss',
    name: 'Boss 缠团',
    shortName: 'Boss',
    icon: '👑',
    desc: '6 大高密度多层 Boss 线团，逐层剥离赢取奖杯',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  zen: {
    id: 'zen',
    name: '禅意慢抽',
    shortName: '禅',
    icon: '🌿',
    desc: '无限步数、无计时、无收紧惩罚，放松享受抽线退绕手感',
    hasPenalty: false,
    hasTimer: false,
    freeHints: true,
  },
  daily: {
    id: 'daily',
    name: '每日一团',
    shortName: '每日',
    icon: '📅',
    desc: '每日离线确定性唯一种子线团，记录连续打卡连胜',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
};

export const MODE_ORDER = ['classic', 'par_challenge', 'time_rush', 'boss', 'zen', 'daily'];

export const THEMES = {
  yarn: {
    id: 'yarn',
    name: '毛线',
    icon: '🧶',
    desc: '温润捻纺毛线团与绒球线头',
  },
  earbud: {
    id: 'earbud',
    name: '耳机线',
    icon: '🎧',
    desc: '顺滑硅胶耳机线与金属插头',
  },
};

export const PALETTES = [
  {
    id: 'macaron',
    name: '奶霜马卡龙',
    unlockStars: 0,
    boardBgEarbud: '#FFF9F1',
    boardBgYarn: '#FFF5E9',
    boardBorder: '#EFDECF',
    dotColor: 'rgba(163, 121, 93, 0.14)',
    isDark: false,
    colors: [
      '#F39DB3', // 草莓粉
      '#8DC9F0', // 天蓝
      '#83D6BC', // 薄荷绿
      '#F5D37F', // 奶油黄
      '#BDA7EA', // 薰衣草紫
      '#F6B186', // 蜜桃橙
      '#AACE86', // 开心果绿
      '#E99CDC', // 覆盆莓紫
    ],
  },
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
      '#E85D5A',
      '#3A86D4',
      '#2CA58D',
      '#E89B2D',
      '#8B5CF6',
      '#E0569C',
      '#2B9EB3',
      '#7B9E3B',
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
      '#A8C66C',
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
      '#B8F229',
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
      '#8C7853',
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
      '#C87D55',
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
      '#A8B86C',
    ],
  },
];

export const CHAPTERS = [
  { id: 1, name: '初抽线头', subtitle: '捏住线头逐层退绕与跨压互缠', color: '#E85D5A', start: 1, end: 6 },
  { id: 2, name: '套环限时', subtitle: '套环活结与限时抽线节奏', color: '#E89B2D', start: 7, end: 12 },
  { id: 3, name: '多股回绕', subtitle: '同股多次绕入与步步精抽', color: '#2CA58D', start: 13, end: 18 },
  { id: 4, name: '顺向退绕', subtitle: '顺着环口切线拉出不卡口', color: '#3A86D4', start: 19, end: 24 },
  { id: 5, name: '双匝厚圈', subtitle: '双匝加厚缠圈与高密压叠', color: '#8B5CF6', start: 25, end: 30 },
  { id: 6, name: '双核宗师', subtitle: '双核八字互缠与终极毛线团', color: '#E0569C', start: 31, end: 36 },
];

export const MECHANIC_INFO = {
  pull_end: {
    label: '抽线头',
    tip: '捏住外层发光线头往外抽，一层层解开毛线团。',
  },
  cross_strap: {
    label: '跨压互缠',
    tip: '观察压叠阴影，先抽压在最上面的跨线。',
  },
  move_limit: {
    label: '步数上限',
    tip: '步数用完将判失败，硬拉被压住的线还会卡点收紧罚步！',
  },
  slip_loop: {
    label: '套环活结',
    tip: '套环扣住了内层毛线，先抽开外层套环再解里面。',
  },
  time_limit: {
    label: '限时倒计时',
    tip: '时间归零将判失败，看清最外层压叠快速抽解。',
  },
  interweave: {
    label: '多股回绕',
    tip: '同一股线会多次绕入缠团，抽完外层后别忘了先解压住它的线。',
  },
  directional_pull: {
    label: '顺向退绕',
    tip: '带方向环口须顺着出线方向往外拉，逆向硬扯会卡口受阻。',
  },
  double_turn: {
    label: '双匝厚圈',
    tip: '双匝厚圈缠绕更长，需要一气拉足距离才能完全退绕。',
  },
  multi_core: {
    label: '双核八字缠',
    tip: '双团 8 字互缠，先抽开跨接两团的外层桥线再逐个解散。',
  },
};

export const ACHIEVEMENTS = [
  { id: 'first_clear', name: '初抽一缕', icon: '🧶', desc: '通过第 1 关教学关卡' },
  { id: 'no_hint_master', name: '慧眼寻头', icon: '👁️', desc: '不使用提示获得正式关 3★ 评价' },
  { id: 'combo_4', name: '丝滑连抽', icon: '⚡', desc: '单局连续 4 次无卡点顺畅退绕' },
  { id: 'streak_5', name: '五连不败', icon: '🔥', desc: '达成 5 关连胜纪录' },
  { id: 'par_gold', name: '精抽金勋', icon: '🎯', desc: '在限步精抽模式拿到 S 级金勋章' },
  { id: 'rush_500', name: '疾风抽手', icon: '⏱️', desc: '限时冲刺单局得分达到 500 分' },
  { id: 'boss_first', name: '初破缠团', icon: '👑', desc: '击败任意 1 个 Boss 缠团' },
  { id: 'boss_all', name: '缠团终结者', icon: '🏆', desc: '击败全部 6 个 Boss 缠团' },
  { id: 'zen_3', name: '心如止水', icon: '🌿', desc: '在禅意慢抽模式完成 3 局' },
  { id: 'knot_survivor', name: '化险为夷', icon: '🛡️', desc: '触发卡点收紧后仍成功通关' },
];
