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
  dragIterations: 14,
  settleIterations: 6,
  settleFrames: 8,
  maxSubstepDist: 5,
  pegSubstepDist: 3.2,
  smoothingFactor: 0.05,
  maxStretchRatio: 0.985,
  midGripMinRatio: 0.30,
  midGripMaxRatio: 0.70,
  pinResistancePerLayer: 0.14,
  minPinMobility: 0.45,
  ropeBarrierClearance: 6.5,
  underPinWindowSegs: 2,
  flipSlackMin: 6,
  tautThreshold: 0.94,
  cinchLockThreshold: 0.72,
  pegCapHitRadius: 22,
};

export const KNOT_TYPES = {
  simple_over: {
    id: 'simple_over',
    name: '单压结',
    badge: '单压结',
    desc: '双线简单压叠，移开上层线即可解开',
  },
  alternating_braid: {
    id: 'alternating_braid',
    name: '上下交替辫',
    badge: '交替辫',
    desc: '多绳一上一下交替编织，需按后进先出顺序逐层松解',
  },
  layered_stack: {
    id: 'layered_stack',
    name: '多层压叠结',
    badge: '压叠结',
    desc: '多层绳索依次压扣，下层被上层压住不能硬穿',
  },
  peg_wrap: {
    id: 'peg_wrap',
    name: '绕钉圈',
    badge: '绕钉圈',
    desc: '绳环套在实心障碍钉上，需保留松量并翻越钉顶脱环',
  },
  double_hitch: {
    id: 'double_hitch',
    name: '双套结',
    badge: '双套结',
    desc: '绕钉圈又被上层绳压锁，须先移开上层再翻钉脱环',
  },
  slip_knot: {
    id: 'slip_knot',
    name: '单结 / 活结',
    badge: '单结',
    desc: '绳身自缠成活结套环，需先腾出松量再退环解扣',
  },
  interlock_loop: {
    id: 'interlock_loop',
    name: '绳间互套',
    badge: '绳间互套',
    desc: '多绳弯环彼此穿扣，叠加中段牵引约束',
  },
  anchor_braid: {
    id: 'anchor_braid',
    name: '铁索多股辫',
    badge: '多股辫',
    desc: '多股绳围绕锚定铁索编织缠绕',
  },
  grand_tangle: {
    id: 'grand_tangle',
    name: '复合死结',
    badge: '复合死结',
    desc: '嵌套弦阵+绕钉+自结+多股辫的终极拓扑结',
  },
};

export const KNOT_CONFIG = {
  clusterRadius: 46,
  cinchPullStrength: 5.2,
  cinchAffectRadius: 72,
  severeDeltaThreshold: 2,
  timeRushPenaltySec: 3,
  deadKnotClusterCount: 3,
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
    name: '经典解结',
    shortName: '经典',
    icon: '🪢',
    desc: '36 关递进缠结主线，上下穿插与收紧物理',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  par_challenge: {
    id: 'par_challenge',
    name: '限步精算',
    shortName: '限步',
    icon: '🎯',
    desc: '在严格 Par 步数内解开死结，赢取金银铜勋章',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  time_rush: {
    id: 'time_rush',
    name: '限时冲刺',
    shortName: '限时',
    icon: '⏱️',
    desc: '90 秒连续解线冲刺，过关加时，拉紧扣秒',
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
    desc: '6 大多绳多钉终极线团，击破缠绕度赢取奖杯',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
  zen: {
    id: 'zen',
    name: '禅意慢解',
    shortName: '禅',
    icon: '🌿',
    desc: '无限步数、无计时、无惩罚，放松体验编织手感',
    hasPenalty: false,
    hasTimer: false,
    freeHints: true,
  },
  daily: {
    id: 'daily',
    name: '每日挑战',
    shortName: '每日',
    icon: '📅',
    desc: '每日离线确定性唯一种子，记录连续打卡连胜',
    hasPenalty: true,
    hasTimer: false,
    freeHints: false,
  },
};

export const MODE_ORDER = ['classic', 'par_challenge', 'time_rush', 'boss', 'zen', 'daily'];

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
      '#E85D5A', // Coral Red
      '#3A86D4', // Studio Blue
      '#2CA58D', // Jade Mint
      '#E89B2D', // Warm Amber
      '#8B5CF6', // Soft Plum
      '#E0569C', // Berry Rose
      '#2B9EB3', // Ocean Teal
      '#7B9E3B', // Olive Moss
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
  { id: 1, name: '初遇绕线', subtitle: '立体编织与步数上限初试', color: '#E85D5A', start: 1, end: 6 },
  { id: 2, name: '钉阵计时', subtitle: '固定障碍钉与限时倒计时', color: '#E89B2D', start: 7, end: 12 },
  { id: 3, name: '步步精打', subtitle: '五线深结与严控步数', color: '#2CA58D', start: 13, end: 18 },
  { id: 4, name: '中段牵引', subtitle: '仅可握持中段套筒', color: '#3A86D4', start: 19, end: 24 },
  { id: 5, name: '铁索锚定', subtitle: '锚定铁索与多层压线', color: '#8B5CF6', start: 25, end: 30 },
  { id: 6, name: '宗师死结', subtitle: '嵌套弦阵与八线大结', color: '#E0569C', start: 31, end: 36 },
];

export const MECHANIC_INFO = {
  tutorial_drag: {
    label: '拖动解线',
    tip: '按住绳身拖动，解开所有交叉。',
  },
  multi_rope: {
    label: '三线打结',
    tip: '观察上下阴影，先松开压在上层的线。',
  },
  move_limit: {
    label: '步数上限',
    tip: '步数用完将判失败，拉紧死结还会额外罚步。',
  },
  peg: {
    label: '绕钉与翻顶',
    tip: '实心钉不可穿透！先移开上层压线，再点发光钉顶将松环翻出。',
  },
  time_limit: {
    label: '限时倒计时',
    tip: '时间归零将判失败，抓紧节奏理清线团。',
  },
  self_knot: {
    label: '单结自环',
    tip: '绳身自绕成环也算未解开！先解上层压线再抽散自环。',
  },
  mid_grip: {
    label: '中段牵引',
    tip: '发光套筒绳仅可拖动中段区域。',
  },
  locked_rope: {
    label: '固定锚定线',
    tip: '铆钉锚定线不可拖动，请移动其他绳绕开。',
  },
  nested_weave: {
    label: '嵌套弦阵',
    tip: '端点内外套叠，由外向内层层理清。',
  },
};

export const ACHIEVEMENTS = [
  { id: 'first_clear', name: '初解一结', icon: '🪢', desc: '通过第 1 关教学关卡' },
  { id: 'no_hint_master', name: '慧眼识结', icon: '👁️', desc: '不使用提示获得正式关 3★ 评价' },
  { id: 'combo_4', name: '丝滑连解', icon: '⚡', desc: '单局达成 4 连击解交叉' },
  { id: 'streak_5', name: '五连不败', icon: '🔥', desc: '达成 5 关连胜纪录' },
  { id: 'par_gold', name: '精算金勋', icon: '🎯', desc: '在限步精算模式拿到 S 级金勋章' },
  { id: 'rush_500', name: '疾风解手', icon: '⏱️', desc: '限时冲刺单局得分达到 500 分' },
  { id: 'boss_first', name: '初破缠团', icon: '👑', desc: '击败任意 1 个 Boss 缠团' },
  { id: 'boss_all', name: '缠团终结者', icon: '🏆', desc: '击败全部 6 个 Boss 缠团' },
  { id: 'zen_3', name: '心如止水', icon: '🌿', desc: '在禅意慢解模式完成 3 局' },
  { id: 'knot_survivor', name: '化险为夷', icon: '🛡️', desc: '触发死结收紧后仍成功通关' },
];
