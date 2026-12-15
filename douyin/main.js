/// <reference path="./.dy/dy.d.ts" />
// 解线 Untangle — 抖音小站双场景 Canvas 2D 入口：
//   - Feed 页（scenes/feed.js）和详情页（scenes/detail.js）是同一个互动内容实例，共用画布和 sharedSession 进度
//   - Feed 首屏上报（dy.deferFeedReady）后预加载详情分包，切到详情才读取元数据并挂载
//   - 生命周期只用 dy.onLifecycleChange；安全区按 dy.getSafeArea() + dy.onSafeAreaChange 实时避让
//   - 云存档通过 cloud-progress.js 接 dy.loadArchive / dy.saveArchive，并带本地 localStorage 兜底
//   - dev-only 浏览器直达入口：URL 带 ?scene=detail 或 #detail 时在无宿主场景参数下直达详情页；不带参数行为与容器一致

import { createCloudProgress } from './cloud-progress.js';
import { createLayerCache } from './layer-cache.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';
import { createScene as createFeedScene } from './scenes/feed.js';
import { sharedStore } from './shared/game-state.js';

const ready = dy.deferFeedReady();

const TITLE = '解线';
const W = 720;
const H = 1560;
const MIN_HIT = 88;
// 没有宿主快照时的保守留边（设计坐标，container.md「安全区」）
const FALLBACK = { left: 56, top: 196, right: W * 0.8, bottom: H * 0.75 };

function getDevInitialScene() {
  try {
    if (typeof location === 'undefined') return null;
    if (location.hash === '#detail') return 'detail';
    if (typeof location.search === 'string' && /[?&]scene=detail(?:&|$)/.test(location.search)) {
      return 'detail';
    }
  } catch {
    // 非浏览器宿主忽略
  }
  return null;
}

// ---------------- 画布和坐标 ----------------
const canvas = document.createElement('canvas');
document.body.appendChild(canvas);
const view = { dpr: 0, scale: 1, ox: 0, oy: 0 };

function applyCanvasSize() {
  const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
  const nextW = Math.max(1, Math.round(window.innerWidth * nextDpr));
  const nextH = Math.max(1, Math.round(window.innerHeight * nextDpr));
  if (view.dpr === nextDpr && canvas.width === nextW && canvas.height === nextH) return false;
  view.dpr = nextDpr;
  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.ox = (canvas.width - W * view.scale) / 2;
  view.oy = (canvas.height - H * view.scale) / 2;
  return true;
}

applyCanvasSize();
const ctx = canvas.getContext('2d');
let snapshot = dy.getSafeArea();
let box = layoutBox();
let font = 'sans-serif';

function toDesign(x, y) {
  return { x: (x * view.dpr - view.ox) / view.scale, y: (y * view.dpr - view.oy) / view.scale };
}

function pointerToDesign(e) {
  const point = pointerToCanvasUV(e, canvas);
  if (!point) return null;
  return { x: (point.x * canvas.width - view.ox) / view.scale, y: (point.y * canvas.height - view.oy) / view.scale };
}

function designRect(rect) {
  const a = toDesign(rect.left, rect.top);
  const b = toDesign(rect.right, rect.bottom);
  return { left: a.x, top: a.y, right: b.x, bottom: b.y };
}

function usable(rect) {
  return rect.right - rect.left >= MIN_HIT * 2 && rect.bottom - rect.top >= MIN_HIT * 3;
}

function layoutBox() {
  if (!snapshot) return FALLBACK;
  const safe = designRect(snapshot.safeArea);
  let candidates = [{ left: Math.max(0, safe.left), top: Math.max(0, safe.top), right: Math.min(W, safe.right), bottom: Math.min(H, safe.bottom) }];
  snapshot.avoidAreas.forEach(function (raw) {
    const avoid = designRect(raw);
    candidates = candidates
      .flatMap(function (r) {
        const left = Math.max(r.left, avoid.left);
        const top = Math.max(r.top, avoid.top);
        const right = Math.min(r.right, avoid.right);
        const bottom = Math.min(r.bottom, avoid.bottom);
        if (left >= right || top >= bottom) return [r];
        return [
          { left: r.left, top: r.top, right: left, bottom: r.bottom },
          { left: right, top: r.top, right: r.right, bottom: r.bottom },
          { left: r.left, top: r.top, right: r.right, bottom: top },
          { left: r.left, top: bottom, right: r.right, bottom: r.bottom },
        ];
      })
      .filter(usable);
  });
  return candidates.reduce(function (best, r) {
    return !best || (r.right - r.left) * (r.bottom - r.top) > (best.right - best.left) * (best.bottom - best.top) ? r : best;
  }, null);
}

// ---------------- 云存档接入（Feed 与详情页共用） ----------------
const cloudProgress = createCloudProgress(
  () => sharedStore.snapshot(),
  (record) => {
    sharedStore.restoreFromCloud(record);
    invalidate();
  }
);
sharedStore.setListeners({
  onChange: () => invalidate(),
  onCloudDirty: () => cloudProgress.changed(),
});

let lastVibrateAt = 0;

const app = {
  title: TITLE,
  W: W,
  H: H,
  canvas: canvas,
  store: sharedStore,
  createLayerCache,
  get dpr() {
    return view.dpr || 1;
  },
  get font() {
    return font;
  },
  get box() {
    return box;
  },
  invalidate,
  applyDesignTransform(target) {
    target.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
  },
  vibrate() {
    if (typeof dy.vibrateShort !== 'function') return;
    const now = performance.now();
    if (now - lastVibrateAt < 70) return;
    lastVibrateAt = now;
    dy.vibrateShort({});
  },
};

// ---------------- 场景按需加载和切换 ----------------
function loadDetailModule() {
  return import('./scenes/detail.js');
}

const loaded = { feed: createFeedScene };
let active = null;
let activeName = '';
let wanted = '';
let switching = null;
let loadFailed = false;
let readyCalled = false;
let detailPreloaded = false;
let paused = true;
let last = 0;
let frameId = null;

function prefetchDetailIfFeed() {
  if (detailPreloaded || paused || activeName !== 'feed' || wanted !== 'feed') return;
  detailPreloaded = true;
  loadDetailModule().catch(function (err) {
    detailPreloaded = false;
    console.warn('[scene] 详情分包预加载失败', err);
  });
}

function render() {
  if (paused) return;
  if (active) {
    active.render(ctx);
  } else {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#171a24';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (wanted !== 'detail' || activeName === wanted || !box) return;
  app.applyDesignTransform(ctx);
  ctx.fillStyle = '#171a24';
  ctx.fillRect(box.left, box.bottom - MIN_HIT, box.right - box.left, MIN_HIT);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '28px ' + font;
  ctx.fillText(loadFailed ? '详情加载失败，点此重试' : '正在加载详情…', (box.left + box.right) / 2, box.bottom - MIN_HIT / 2);
}

function markReady() {
  if (readyCalled || paused || !active || activeName !== wanted || !box) return;
  readyCalled = true;
  ready();
  setTimeout(function () {
    void cloudProgress.start();
    prefetchDetailIfFeed();
    loadFont().catch(function (err) {
      console.warn('[font] 中文字体加载失败', err);
    });
  }, 0);
}

function switchScene(name) {
  if (name !== wanted) {
    active?.cancelPress?.();
    loadFailed = false;
    invalidate();
  }
  wanted = name;
  if (switching || name === activeName || loadFailed) return;
  if (loaded[name]) {
    if (active) active.unmount();
    active = loaded[name]();
    activeName = name;
    active.mount(app);
    render();
    markReady();
    invalidate();
    return;
  }
  switching = loadDetailModule()
    .then(async function (mod) {
      if (mod.prepareScene) await mod.prepareScene();
      return mod.createScene;
    })
    .then(function (createScene) {
      loaded[name] = createScene;
    })
    .catch(function (err) {
      console.warn('[scene] 加载失败', name, err);
      if (wanted === name) {
        loadFailed = true;
        invalidate();
      }
    })
    .then(function () {
      switching = null;
      switchScene(wanted);
    });
}

function relayout(sizeChanged) {
  const nextBox = layoutBox();
  const sameBox =
    nextBox === box ||
    (nextBox &&
      box &&
      nextBox.left === box.left &&
      nextBox.top === box.top &&
      nextBox.right === box.right &&
      nextBox.bottom === box.bottom);
  if (!sizeChanged && sameBox) return;
  box = nextBox;
  if (active && typeof active.onLayout === 'function') active.onLayout(sizeChanged);
  render();
  markReady();
}

function resize() {
  const sizeChanged = applyCanvasSize();
  snapshot = dy.getSafeArea();
  relayout(sizeChanged);
}

// ---------------- 输入：只交给当前场景 ----------------
['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(function (type) {
  canvas.addEventListener(type, function (e) {
    const point = pointerToDesign(e);
    if (paused || !point) return;
    if (
      loadFailed &&
      wanted === 'detail' &&
      box &&
      type === 'pointerup' &&
      point.x >= box.left &&
      point.x <= box.right &&
      point.y >= box.bottom - MIN_HIT &&
      point.y <= box.bottom
    ) {
      loadFailed = false;
      switchScene(wanted);
      invalidate();
    } else if (active && activeName === wanted) {
      active.onPointer(type, point, e);
      if (type !== 'pointermove') invalidate();
    }
  });
});

window.addEventListener('resize', resize);
dy.onSafeAreaChange(function (next) {
  snapshot = next;
  relayout(applyCanvasSize());
});

function invalidate() {
  if (paused || frameId !== null) return;
  last = performance.now();
  frameId = requestAnimationFrame(frame);
}

function frame(now) {
  frameId = null;
  if (paused) return;
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const animating = active?.update && active.update(dt) !== false;
  render();
  markReady();
  if (animating && frameId === null) frameId = requestAnimationFrame(frame);
}

async function loadFont() {
  const path = 'fonts/NotoSansSC-Subset.ttf';
  let family = dy.loadFont?.(path);
  if (!family && typeof FontFace === 'function' && document.fonts) {
    const face = await new FontFace('GameFont', 'url(' + path + ')').load();
    document.fonts.add(face);
    family = face.family;
  }
  if (family) {
    font = JSON.stringify(family) + ', sans-serif';
    invalidate();
  }
}

// ---------------- 启动 ----------------
if (typeof dy.setPreferredFramesPerSecond === 'function') dy.setPreferredFramesPerSecond(60);
const devSceneOverride = getDevInitialScene();

dy.onLifecycleChange(function (state) {
  paused = !state.visible;
  if (paused) {
    active?.cancelPress?.();
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    return;
  }
  if (state.type === 'show') void cloudProgress.start();
  const targetScene = state.scene ?? devSceneOverride ?? 'feed';
  switchScene(targetScene);
  if (readyCalled && state.type === 'show') setTimeout(prefetchDetailIfFeed, 0);
  if (frameId === null) {
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }
});
