// Core configuration, unwind physics constants, palettes, themes, modes & chapters (zero deps)

export const BOARD_W = 360;
export const BOARD_H = 480;
export const BOARD_PAD = 18;

export const TANGLE_CENTER = { x: 180, y: 204 };
export const TWIN_CORE_CENTERS = [
  { x: 138, y: 204 },
  { x: 222, y: 204 },
];

export const PEG_LAYOUTS = {
  two: [
    { id: 0, x: 132, y: 204, r: 12.5, label: '左桩' },
    { id: 1, x: 228, y: 204, r: 12.5, label: '右桩' },
  ],
  three: [
    { id: 0, x: 130, y: 222, r: 12, label: '左桩' },
    { id: 1, x: 230, y: 222, r: 12, label: '右桩' },
    { id: 2, x: 180, y: 152, r: 12, label: '顶桩' },
  ],
};

// Touch hit radius for grabbing visible free ends (>= 5% viewport width hard requirement)
export const HIT_RADIUS_RATIO = 0.08;
export const HIT_RADIUS = BOARD_W * HIT_RADIUS_RATIO; // 28.8 logical px
export const BIGHT_HIT_RADIUS = BOARD_W * 0.082; // 29.52 logical px

export const ROPE_VISUAL_RADIUS = 6.2;

export const UNWIND_CONFIG = {
  tailInitialLength: 36,
  minPullRatioToComplete: 0.92,
  releaseCompleteRatio: 0.72,
  // Relaxed onboarding thresholds for Classic L1-3
  earlyLevelsMaxId: 3,
  earlyMinPullRatioToComplete: 0.55,
  earlyReleaseCompleteRatio: 0.35,
  earlyDirectionToleranceDeg: 60,
  earlyDirectionMinCos: Math.cos((60 * Math.PI) / 180), // 0.5 (±60 deg cone)
  blockedMaxSlack: 13,
  snagCinchPullDist: 34,
  cinchStepIncrement: 0.34,
  directionalMaxCos: Math.cos((80 * Math.PI) / 180), // ~80 deg cone
  threadBackThreshold: 44,
  bightPullThreshold: 50,
  spiralSpinImpulse: 2.35,
  slipAnimDurationMs: 420,
  snagShakeMs: 220,
  timeRushPenaltySec: 3,
  retractSpeed: 0.16,
  curveSamples: 26,
  tailNodesCount: 9,
};

export const TANGLE_TYPES = {
  coil: {
    id: 'coil',
    name: '叠层绕圈',
    badge: '绕圈',
    visual: '同心椭圆叠圈与跨压阴影',
    rule: '先抽压在最上层的外露线头，逐层暴露内层',
  },
  cross_strap: {
    id: 'cross_strap',
    name: '跨压互缠',
    badge: '跨压',
    visual: '对角弧形跨带压住内圈，带接触边暗线',
    rule: '先抽跨压在最上方的带线，再依次解内层',
  },
  twist: {
    id: 'twist',
    name: '拧麻花',
    badge: '麻花',
    visual: '双股正弦绞合双螺旋，交替上压下穿',
    rule: '必须两股交替往外抽；连抽同一股会越拧越紧受罚',
  },
  hitch: {
    id: 'hitch',
    name: '活结套扣',
    badge: '活结',
    visual: '三道紧箍套扣环 + 侧边凸出U形弯环耳',
    rule: '被勒住的线抽不动，拉错线尾会勒死；须先捏弯环耳抽开活结',
  },
  slip_loop: {
    id: 'slip_loop',
    name: '套环活扣',
    badge: '套环',
    visual: 'U形套环领口扣住内圈',
    rule: '先抽松外层套环，零收紧失误方可稳解',
  },
  thread: {
    id: 'thread',
    name: '穿环回穿',
    badge: '穿环',
    visual: '带深色洞口的镂空圆环 + 穿过洞口的穿线与回穿虚线',
    rule: '先将穿环线头反向穿回洞口脱环，再抽环本身；顺序错或往外扯会卡死',
  },
  peg_fig8: {
    id: 'peg_fig8',
    name: '多桩八字',
    badge: '八字桩',
    visual: '2-3 枚立体木/铜固定桩 + 贴桩八字/蛇形绕圈',
    rule: '绕桩八字按交错顺序退绕，违序会被固定桩硬卡',
  },
  spiral_ball: {
    id: 'spiral_ball',
    name: '旋转线球',
    badge: '旋球',
    visual: '带经纬缝线的可旋转球核 + 同心螺旋缠层',
    rule: '顺切向抽外层时线球核心同步转动，带动内层出口转出',
  },
  braid: {
    id: 'braid',
    name: '三股辫织',
    badge: '辫织',
    visual: '三股斜向交织麻花辫与顶部束扣',
    rule: '必须从尾端按左右交替解辫再抽中锁股，先抽中股会卡死',
  },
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
  twist: {
    id: 'twist',
    name: '拧麻花',
    badge: '麻花',
    desc: '两股线拧成耳机麻花双螺旋，须两股交替往外抽，连抽同一股越拧越紧',
  },
  hitch: {
    id: 'hitch',
    name: '活结套扣',
    badge: '活结',
    desc: '套扣勒住别根线，须捏住凸出的活结弯环抽开，硬拉被勒线会收紧',
  },
  slip_loop: {
    id: 'slip_loop',
    name: '套环活结',
    badge: '套环',
    desc: '环套扣住内层线身，被压住时硬拉会在卡点勒紧',
  },
  thread: {
    id: 'thread',
    name: '穿环回穿',
    badge: '穿环',
    desc: '线穿过另一股的洞口，须先把线头反向穿回洞口脱环，再抽环线',
  },
  peg_fig8: {
    id: 'peg_fig8',
    name: '绕多桩八字',
    badge: '八字桩',
    desc: '绕固定木桩的八字缠法，按交错顺序退绕避免被木桩卡死',
  },
  spiral_ball: {
    id: 'spiral_ball',
    name: '旋转线球',
    badge: '旋球',
    desc: '多层螺旋缠成球团，抽外层时线球随拉力转动露出口',
  },
  braid: {
    id: 'braid',
    name: '三股辫织',
    badge: '辫织',
    desc: '三股编织麻花辫，先解左右两侧编股再抽中央锁芯',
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

// Every single level (1..36) carries a perceptible, mechanically enforced newTwist (29 distinct!)
export const TWIST_INFO = {
  first_pull: {
    id: 'first_pull',
    name: '初抽外层',
    badge: '入门',
    category: 'tangle',
    tip: '按住发光的线头，往箭头方向拖出去',
  },
  cross_weave: {
    id: 'cross_weave',
    name: '三股跨压',
    badge: '跨压',
    category: 'tangle',
    tip: '先抽发光的那根，被压住的抽不动',
  },
  twist_helix: {
    id: 'twist_helix',
    name: '双股拧麻花',
    badge: '麻花',
    category: 'tangle',
    tip: '两股线拧成麻花！必须左右两股交替往外抽，连抽同一股会越拧越紧！',
  },
  move_budget: {
    id: 'move_budget',
    name: '步数精算',
    badge: '限步',
    category: 'goal',
    tip: '引入步数上限！硬拉被压住的线会卡点收紧罚步。',
  },
  buried_end: {
    id: 'buried_end',
    name: '被埋线头',
    badge: '埋头',
    category: 'dependency',
    tip: '暗淡缩在圈下的线头被压埋不可捏，须先抽开压住它的外层才会弹出！',
  },
  diamond_choke: {
    id: 'diamond_choke',
    name: '菱形牵连陷阱',
    badge: '牵连',
    category: 'dependency',
    tip: '两根线看似都能动，但先抽带红橙勒环的外线会勒紧内线！先松内线！',
  },
  hitch_bight: {
    id: 'hitch_bight',
    name: '活结抽弯环',
    badge: '弯环',
    category: 'action',
    tip: '套环活结勒住了别根线，须捏住凸出的弯环耳往外抽弹开套环！',
  },
  countdown_rush: {
    id: 'countdown_rush',
    name: '限时解扣',
    badge: '限时',
    category: 'goal',
    tip: '时间归零判负！看清活结弯环与压叠，快速抽解。',
  },
  decoy_end: {
    id: 'decoy_end',
    name: '回折假线头',
    badge: '假头',
    category: 'dependency',
    tip: '带暗叉扣的是回折假头，捏它会打滑弹回，请认准发光真线头或弯环！',
  },
  rescue_target: {
    id: 'rescue_target',
    name: '营救星标线',
    badge: '营救',
    category: 'goal',
    tip: '特殊目标：无需全清，只要救出带金色★标记的那根线即刻过关！',
  },
  choke_chain: {
    id: 'choke_chain',
    name: '连环套扣链',
    badge: '连扣',
    category: 'dependency',
    tip: '活结套扣连环相扣：哪怕内层序更低，也须先抽弯环解扣再抽被勒线！',
  },
  zero_cinch_strict: {
    id: 'zero_cinch_strict',
    name: '零收紧严苛',
    badge: '零错',
    category: 'goal',
    tip: '严苛目标：全程不可触发一次卡点勒紧，触发即判失误！',
  },
  thread_eyelet: {
    id: 'thread_eyelet',
    name: '穿环反向回穿',
    badge: '穿环',
    category: 'action',
    tip: '线穿过环的洞口！把穿环线头反向拖回洞口脱环，往外硬拉会卡死！',
  },
  reverse_lock: {
    id: 'reverse_lock',
    name: '内层反锁外环',
    badge: '反锁',
    category: 'dependency',
    tip: '外层圆环被内层穿线反锁！必须先反向穿出内层线，外环才能松动！',
  },
  nested_rings: {
    id: 'nested_rings',
    name: '环中套环',
    badge: '双环',
    category: 'dependency',
    tip: '双穿环层层相套，按从内环到外环的顺序依次回穿解脱！',
  },
  side_pull_right: {
    id: 'side_pull_right',
    name: '右侧单向出线',
    badge: '右抽',
    category: 'constraint',
    tip: '左侧有挡栏限制，普通抽线须朝右侧扇区顺势拉出！',
  },
  thread_then_pull: {
    id: 'thread_then_pull',
    name: '先穿环再抽弯环',
    badge: '复合技',
    category: 'action',
    tip: '复合手法：先反向回穿脱出穿环线，再拉活结弯环释放余层！',
  },
  color_priority: {
    id: 'color_priority',
    name: '指定色优先禁碰',
    badge: '禁色',
    category: 'goal',
    tip: '目标：先解完星标指定色线！警戒虚环线未解锁前触碰即受罚！',
  },
  peg_figure8: {
    id: 'peg_figure8',
    name: '双桩八字缠',
    badge: '双桩',
    category: 'tangle',
    tip: '绕两枚固定木桩的八字缠法，按交错层序退绕避免被桩卡住！',
  },
  tri_peg_weave: {
    id: 'tri_peg_weave',
    name: '三桩蛇形织',
    badge: '三桩',
    category: 'tangle',
    tip: '三桩三角布局！绕顶桩与底桩的跨线互相压锁，先解最外绕桩弧！',
  },
  side_pull_left: {
    id: 'side_pull_left',
    name: '左侧单向出线',
    badge: '左抽',
    category: 'constraint',
    tip: '右侧有挡栏限制，抽线须朝左侧扇区顺势拉出！',
  },
  tangent_pull: {
    id: 'tangent_pull',
    name: '环口切线顺抽',
    badge: '切线',
    category: 'constraint',
    tip: '带切线箭头的绕桩层须顺着出线切线方向往外抽，逆向会卡口！',
  },
  mutual_cinch: {
    id: 'mutual_cinch',
    name: '双向互勒拆解',
    badge: '互勒',
    category: 'dependency',
    tip: '绕桩线间暗藏双向牵连，先抽开弯环与内侧安全线避免勒死！',
  },
  spiral_spin: {
    id: 'spiral_spin',
    name: '旋球切向退绕',
    badge: '旋球',
    category: 'tangle',
    tip: '螺旋毛线球！抽外层时整颗线球随之转动，注意旋转后的新线头！',
  },
  double_pull_heavy: {
    id: 'double_pull_heavy',
    name: '二段重抽厚圈',
    badge: '二段抽',
    category: 'action',
    tip: '带 ×2 标记的厚圈抽第一次仅松开一半，需再抽一次彻底滑出！',
  },
  twin_release: {
    id: 'twin_release',
    name: '束环双股联解',
    badge: '联解',
    category: 'action',
    tip: '抽开带蝴蝶结标记的束环，可一举同时松开被捆住的两层毛线！',
  },
  three_braid: {
    id: 'three_braid',
    name: '三股麻花辫',
    badge: '三股辫',
    category: 'tangle',
    tip: '三股编织辫！须先解左右两侧编股，再抽中央锁芯，先抽中股会卡死！',
  },
  twin_core_bridge: {
    id: 'twin_core_bridge',
    name: '双团跨桥编织',
    badge: '双团',
    category: 'tangle',
    tip: '左右双团配跨桥编织，先断桥解辫再分团清空！',
  },
  grand_medley: {
    id: 'grand_medley',
    name: '全缠型宗师考',
    badge: '全缠型',
    category: 'tangle',
    tip: '终极综合：麻花＋穿环＋活结弯环＋埋头＋三股辫同场考验！',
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
  { id: 1, name: '跨压麻花', subtitle: '抽线头、双股拧麻花与菱形牵连', color: '#E85D5A', start: 1, end: 6 },
  { id: 2, name: '活结套扣', subtitle: '活结弯环、埋头假头与星标营救', color: '#E89B2D', start: 7, end: 12 },
  { id: 3, name: '穿环回穿', subtitle: '洞口反向回穿与环中套环反锁', color: '#2CA58D', start: 13, end: 18 },
  { id: 4, name: '多桩八字', subtitle: '双桩三桩八字绕法与单侧切线抽', color: '#3A86D4', start: 19, end: 24 },
  { id: 5, name: '旋转线球', subtitle: '螺旋球核转动、二段厚圈与束环联解', color: '#8B5CF6', start: 25, end: 30 },
  { id: 6, name: '辫织宗师', subtitle: '三股辫织与全缠型终极毛线团', color: '#E0569C', start: 31, end: 36 },
];

export const MECHANIC_INFO = {
  pull_end: {
    label: '抽线头',
    tip: '按住发光的线头，往箭头方向拖出去',
  },
  cross_strap: {
    label: '跨压互缠',
    tip: '先抽发光的那根，被压住的抽不动',
  },
  twist: {
    label: '拧麻花',
    tip: '两股线拧成麻花！必须交替抽两股，连抽同一股会越拧越紧！',
  },
  move_limit: {
    label: '步数上限',
    tip: '步数用完将判失败，硬拉被压住的线还会卡点收紧罚步！',
  },
  hitch: {
    label: '活结套环',
    tip: '套环活结勒住了别根线，须先捏住凸出的弯环往外抽开套环！',
  },
  slip_loop: {
    label: '套环活结',
    tip: '套环扣住了内层毛线，先抽开外层套环再解里面。',
  },
  time_limit: {
    label: '限时倒计时',
    tip: '时间归零将判失败，看清压叠与活结弯环快速抽解。',
  },
  thread: {
    label: '穿环回穿',
    tip: '线穿过圆环洞口！把穿环线头反向拖回洞口脱环，再抽圆环！',
  },
  peg_fig8: {
    label: '多桩八字',
    tip: '毛线绕固定木桩八字缠绕，按交错顺序退绕避免被桩卡住。',
  },
  spiral_ball: {
    label: '旋转线球',
    tip: '多层螺旋缠成球，抽外层时线球核心同步转动暴露新出口！',
  },
  braid: {
    label: '三股辫织',
    tip: '三股编织成辫，先解左右两侧编股再抽中央锁芯！',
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
