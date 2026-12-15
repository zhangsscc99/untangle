// 存档、解锁、三星评价、连胜与云档合并模块（纯逻辑 + 本地/云档桥接）
import { LEVEL_SPECS } from './levels.js';
import { SKINS, computeUnlockedSkins } from './skins.js';

export const LOCAL_STORAGE_KEY = 'untangle_douyin_progress_v1';

export function createDefaultProgress() {
  return {
    version: 1,
    unlockedLevel: 1,
    currentLevel: 1,
    starsByLevel: {},
    bestMovesByLevel: {},
    streak: 0,
    bestStreak: 0,
    dailyCompleted: {},
    material: 'earphone', // 'earphone' | 'yarn'
    activeSkin: SKINS[0].id,
    unlockedSkins: computeUnlockedSkins(0, 0),
  };
}

export function getTotalStars(progress) {
  let sum = 0;
  const map = progress.starsByLevel || {};
  for (const k in map) {
    const v = Number(map[k]);
    if (Number.isFinite(v) && v > 0) sum += Math.min(3, Math.floor(v));
  }
  return sum;
}

/**
 * 校验并规范化外部读入的存档对象；内容非法时抛错（符合 cloud-progress.js 契约）。
 */
export function normalizeProgress(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('无效存档对象');
  }
  const base = createDefaultProgress();
  const maxLv = LEVEL_SPECS.length;

  const unlockedLevel = Number.isInteger(raw.unlockedLevel)
    ? Math.max(1, Math.min(maxLv, raw.unlockedLevel))
    : 1;
  const currentLevel = Number.isInteger(raw.currentLevel)
    ? Math.max(1, Math.min(maxLv, raw.currentLevel))
    : unlockedLevel;

  const starsByLevel = {};
  if (raw.starsByLevel && typeof raw.starsByLevel === 'object') {
    for (const key of Object.keys(raw.starsByLevel)) {
      const id = Number(key);
      const st = Number(raw.starsByLevel[key]);
      if (Number.isInteger(id) && id >= 1 && id <= maxLv && Number.isInteger(st) && st >= 1 && st <= 3) {
        starsByLevel[String(id)] = st;
      }
    }
  }

  const bestMovesByLevel = {};
  if (raw.bestMovesByLevel && typeof raw.bestMovesByLevel === 'object') {
    for (const key of Object.keys(raw.bestMovesByLevel)) {
      const id = Number(key);
      const mv = Number(raw.bestMovesByLevel[key]);
      if (Number.isInteger(id) && id >= 1 && id <= maxLv && Number.isInteger(mv) && mv >= 1) {
        bestMovesByLevel[String(id)] = mv;
      }
    }
  }

  const dailyCompleted = {};
  if (raw.dailyCompleted && typeof raw.dailyCompleted === 'object') {
    for (const dateKey of Object.keys(raw.dailyCompleted)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
      const entry = raw.dailyCompleted[dateKey];
      if (entry && typeof entry === 'object') {
        const stars = Math.max(1, Math.min(3, Number(entry.stars) || 1));
        const moves = Math.max(1, Number(entry.moves) || 1);
        dailyCompleted[dateKey] = { stars, moves };
      }
    }
  }

  const streak = Number.isInteger(raw.streak) && raw.streak >= 0 ? raw.streak : 0;
  const bestStreak = Math.max(
    streak,
    Number.isInteger(raw.bestStreak) && raw.bestStreak >= 0 ? raw.bestStreak : 0
  );

  const material = raw.material === 'yarn' ? 'yarn' : 'earphone';
  const totalStars = getTotalStars({ starsByLevel });
  const unlockedSkins = computeUnlockedSkins(totalStars, bestStreak);
  const validSkinIds = new Set(unlockedSkins);
  const activeSkin = validSkinIds.has(raw.activeSkin) ? raw.activeSkin : base.activeSkin;

  return {
    version: 1,
    unlockedLevel,
    currentLevel,
    starsByLevel,
    bestMovesByLevel,
    streak,
    bestStreak,
    dailyCompleted,
    material,
    activeSkin,
    unlockedSkins,
  };
}

/**
 * 合并本地当前进度与远端云档：
 * - 已解锁关卡取最大值
 * - 每关星级取较大值，最少步数取较小值
 * - 每日一关记录取并集（同日星级取较大）
 * - 最高连胜取较大值
 * - 保留玩家本局刚切换的材质/皮肤与当前所在关卡
 */
export function mergeProgress(local, remoteRaw) {
  const remote = normalizeProgress(remoteRaw);
  const merged = normalizeProgress(local);

  merged.unlockedLevel = Math.max(merged.unlockedLevel, remote.unlockedLevel);
  merged.bestStreak = Math.max(merged.bestStreak, remote.bestStreak);
  merged.streak = Math.max(merged.streak, remote.streak);

  for (const k of Object.keys(remote.starsByLevel)) {
    merged.starsByLevel[k] = Math.max(merged.starsByLevel[k] || 0, remote.starsByLevel[k]);
  }
  for (const k of Object.keys(remote.bestMovesByLevel)) {
    const prev = merged.bestMovesByLevel[k];
    merged.bestMovesByLevel[k] = prev ? Math.min(prev, remote.bestMovesByLevel[k]) : remote.bestMovesByLevel[k];
  }
  for (const d of Object.keys(remote.dailyCompleted)) {
    const prev = merged.dailyCompleted[d];
    const next = remote.dailyCompleted[d];
    if (!prev) {
      merged.dailyCompleted[d] = { ...next };
    } else {
      merged.dailyCompleted[d] = {
        stars: Math.max(prev.stars, next.stars),
        moves: Math.min(prev.moves, next.moves),
      };
    }
  }

  const totalStars = getTotalStars(merged);
  merged.unlockedSkins = computeUnlockedSkins(totalStars, merged.bestStreak);
  if (!merged.unlockedSkins.includes(merged.activeSkin)) {
    merged.activeSkin = SKINS[0].id;
  }
  return merged;
}

/**
 * 三星评价计算（按步数与耗时评定 1~3 星）
 */
export function evaluateStars(moves, elapsedSec, levelSpec) {
  const threeMax = levelSpec.threeStarMoves || Math.max(1, levelSpec.minMoves);
  const twoMax = threeMax + Math.max(2, Math.ceil(threeMax * 0.6));
  const safeMoves = Math.max(1, moves);
  if (safeMoves <= threeMax && elapsedSec <= 90) return 3;
  if (safeMoves <= twoMax && elapsedSec <= 180) return 2;
  return 1;
}

/**
 * 接近成功钩子：剩余 1~3 处交叉时返回激励文案
 */
export function getNearWinPrompt(crossings) {
  if (crossings === 1) return '还差 1 处交叉，马上解开！';
  if (crossings === 2) return '还差 2 处交叉！';
  if (crossings === 3) return '还差 3 处交叉！';
  return '';
}

/**
 * 创建带本地兜底的进度存储管理器（支持注入 storage 与 cloud 句柄，方便单元测试与 dy 集成）
 */
export function createProgressStore(options = {}) {
  const storageObj = options.storage !== undefined
    ? options.storage
    : typeof localStorage !== 'undefined'
      ? localStorage
      : null;

  let data = createDefaultProgress();
  if (storageObj) {
    try {
      const saved = storageObj.getItem(LOCAL_STORAGE_KEY);
      if (saved) data = normalizeProgress(JSON.parse(saved));
    } catch {
      data = createDefaultProgress();
    }
  }

  let onChange = options.onChange || null;
  let onCloudDirty = null;

  function persistLocal() {
    if (!storageObj) return;
    try {
      storageObj.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // 无痕模式或存储满时静默降级至内存
    }
  }

  function notify(dirty = true) {
    persistLocal();
    if (dirty && onCloudDirty) onCloudDirty();
    if (onChange) onChange(data);
  }

  return {
    get state() {
      return data;
    },
    get totalStars() {
      return getTotalStars(data);
    },
    setListeners(listeners = {}) {
      if (listeners.onChange) onChange = listeners.onChange;
      if (listeners.onCloudDirty) onCloudDirty = listeners.onCloudDirty;
    },
    snapshot() {
      return { ...data };
    },
    restoreFromCloud(remoteRaw) {
      data = mergeProgress(data, remoteRaw);
      persistLocal();
      if (onChange) onChange(data);
    },
    setCurrentLevel(levelId) {
      const maxLv = LEVEL_SPECS.length;
      data.currentLevel = Math.max(1, Math.min(maxLv, levelId));
      notify(false);
    },
    setMaterial(material) {
      data.material = material === 'yarn' ? 'yarn' : 'earphone';
      notify(true);
    },
    toggleMaterial() {
      data.material = data.material === 'earphone' ? 'yarn' : 'earphone';
      notify(true);
      return data.material;
    },
    selectSkin(skinId) {
      if (!data.unlockedSkins.includes(skinId)) return false;
      data.activeSkin = skinId;
      notify(true);
      return true;
    },
    recordLevelClear({ levelId, isDaily, dateKey, moves, elapsedSec, levelSpec }) {
      const prevSkins = new Set(data.unlockedSkins);
      const stars = evaluateStars(moves, elapsedSec, levelSpec);
      data.streak += 1;
      if (data.streak > data.bestStreak) data.bestStreak = data.streak;

      if (isDaily && dateKey) {
        const prev = data.dailyCompleted[dateKey];
        data.dailyCompleted[dateKey] = prev
          ? { stars: Math.max(prev.stars, stars), moves: Math.min(prev.moves, moves) }
          : { stars, moves };
      } else if (levelId >= 1 && levelId <= LEVEL_SPECS.length) {
        const key = String(levelId);
        data.starsByLevel[key] = Math.max(data.starsByLevel[key] || 0, stars);
        const prevBest = data.bestMovesByLevel[key];
        data.bestMovesByLevel[key] = prevBest ? Math.min(prevBest, moves) : moves;
        if (levelId + 1 <= LEVEL_SPECS.length && levelId + 1 > data.unlockedLevel) {
          data.unlockedLevel = levelId + 1;
        }
      }

      const nextSkins = computeUnlockedSkins(getTotalStars(data), data.bestStreak);
      const newlyUnlocked = nextSkins.filter((id) => !prevSkins.has(id));
      data.unlockedSkins = nextSkins;
      notify(true);
      return { stars, streak: data.streak, bestStreak: data.bestStreak, newlyUnlocked };
    },
    recordFail() {
      if (data.streak > 0) {
        data.streak = 0;
        notify(true);
      }
    },
  };
}
