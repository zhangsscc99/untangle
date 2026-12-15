# 网页版线材与配色升级

2026-12-15 · `lane/visual` · 基线 `b12ff14`

新存档默认使用「奶霜马卡龙」和耳机线。经典原色仍为 0 星可选，原「马卡龙软糖」仍在 3 星解锁。六套旧配色的 ID、颜色和星数门槛全部保留。已有存档保留玩家选色，包括原来存为 `classic` 的记录。

## 390 × 844 竖屏自查

Playwright 使用 Chrome、触控模式、设备像素比 2，按 CSS 像素导出 PNG。截图仅用于验收，游戏不加载这些文件。

| [第 1 关 · 耳机线](shots/visual-level-01.png) | [第 12 关 · 耳机线](shots/visual-level-12.png) | [第 12 关 · 毛线](shots/visual-level-12-yarn.png) |
| --- | --- | --- |
| ![教学关的粉蓝绳与手势](shots/visual-level-01.png) | ![五色绳、金属插头与三枚障碍钉](shots/visual-level-12.png) | ![同关切换毛线后的捻纹与木钉](shots/visual-level-12-yarn.png) |

第 1 关的草莓粉和天蓝线可区分，手势沿虚线移动，箭头指向拖动终点。第 12 关 16 处交叉以压线阴影表现层级，未加教学标记。另查第 36 关的密集交叉，桥段边缘改成渐隐，避免裁剪边界切断邻近线材。极近的折返处仍会出现纹路重叠，保持原节点与判交位置。

## 配色

按 HSV 计算，S 为饱和度，V 为明度，百分数保留一位小数。前八项按 `PALETTES[0].colors` 顺序列出，均为添加光影前的基色。

| 用途 | HEX | S | V |
| --- | --- | ---: | ---: |
| 草莓粉 | `#F39DB3` | 35.4% | 95.3% |
| 天蓝 | `#8DC9F0` | 41.3% | 94.1% |
| 薄荷绿 | `#83D6BC` | 38.8% | 83.9% |
| 奶油黄 | `#F5D37F` | 48.2% | 96.1% |
| 薰衣草紫 | `#BDA7EA` | 28.6% | 91.8% |
| 蜜桃橙 | `#F6B186` | 45.5% | 96.5% |
| 开心果绿 | `#AACE86` | 35.0% | 80.8% |
| 覆盆莓紫 | `#E99CDC` | 33.0% | 91.4% |
| 耳机线棋盘 | `#FFF9F1` | 5.5% | 100.0% |
| 毛线棋盘 | `#FFF5E9` | 8.6% | 100.0% |
| 页面渐变起点 | `#FFF5EF` | 6.3% | 100.0% |
| 页面渐变终点 | `#F7EFF4` | 3.2% | 96.9% |
| 模式选中底色 | `#FFD1DE` | 18.0% | 100.0% |
| 重开 | `#DDF0FC` | 12.3% | 98.8% |
| 提示 | `#FFEBBC` | 26.3% | 100.0% |
| 徽章 | `#ECE3FC` | 9.9% | 98.8% |
| 正文 | `#524051` | 22.0% | 32.2% |
| 交叉计数 | `#B74768` | 61.2% | 71.8% |

## 绘制改动

| 位置 | 变化 |
| --- | --- |
| `ensureBoardCache` | 浅暖色渐变、浅凹点阵、圆角虚线边框与毛线衬布。按材质、配色和分辨率更新缓存。 |
| `ropePaths`、`strokeRopeMaterial` | 以二次曲线为中心线，按弧长排布弯曲的捻纹。逐层收窄并偏移描边，形成圆柱暗边、柔光和高光。耳机线细纹，毛线粗捻。中段套筒和扣环共用同一曲线。 |
| `ropeLayer`、`drawRope`、`render` | 缓存各绳包围盒内的程序化绘制结果，节点变化时重绘。五层偏移投影随抬升加深，拖动时降低其他绳的色彩强度，并保持绳体不透明。 |
| `drawCrossingOverBridge` | 沿用原有高度排序。按夹角调整覆盖范围，沿上层绳投射渐淡接触阴影。复用原绳图层与一个小型离屏画布，保持纹路连续，径向蒙版柔化边缘。 |
| `drawPeg`、`drawEndpoint`、`drawPinShadow`、`drawWoodGrain` | 金属套环随线转向，同色珠面中心区分端点。木钉加入年轮和绕线圈，障碍钉使用暖铜色凹槽或木纹。 |
| `drawGuideOverlay`、`drawTutorialCrossingMarkers` | 教学引导改为手势、虚线与薄荷色箭头，弱化交叉圈。提示触发条件不变。 |
| `index.html`、`styles.css`、`main.js` | 内联 SVG 图标、柔色按钮、模式选中态、状态指示点和短屏布局。音效与材质图标通过现有状态切换。 |

所有绘制使用 Canvas 2D、内联 SVG 和 CSS，无外链、图片或字体依赖。未修改关卡、判交、物理、计分和解锁规则。

## 验收

环境为 Node.js 22.23.5、Playwright 1.66.0、Chrome 159.0.8154.59。命令在 `web/` 目录执行。

### 单元测试

`test/storage.test.js` 中三处默认值断言由 `classic` 更新为 `macaron`，覆盖新存档、拒绝锁定配色和重载。新增对两套免费配色及切回经典原色后持久化的检查。原 3 星解锁 `pastel` 和性能断言均保持原样。

```text
$ npm test
ok 22 - performance budget: heaviest level (L36, 8 ropes, 42 crossings) drag + crossing + over-pass plan stays well within 16.67ms 60fps budget
1..40
# tests 40
# suites 0
# pass 40
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 23206.514625
```

### 颜色分布与浏览器回归

`e2e/untangle.spec.mjs` 新增第 12 关默认画布像素检查。先取 RGB 最大值与最小值之差 ≥ 32 的彩色像素，排除奶白背景。再计算满足 S ≤ 50%、V ≥ 78% 的像素占比。各色相按与中心角的环形距离 < 16° 统计，只计入满足上述 S、V 条件的像素，分母均为全部彩色像素。

| 检查项 | 通过阈值 | 默认色实测 |
| --- | ---: | ---: |
| 彩色像素占棋盘 | > 9% | 14.20% |
| 低饱和、高明度占彩色像素 | > 72% | 83.73% |
| 草莓粉 345°、天蓝 204°、薄荷绿 161°、奶油黄 43°、薰衣草紫 260° | 每种 > 6% | 17.06%、21.22%、12.45%、18.95%、13.97% |

同一关切换经典原色后，低饱和、高明度占比为 39.07%。另用旧存档检查霓虹毛线、切回默认色并重载，检查第 1 关在 320×568、375×667、390×844、430×932 下的顶栏、模式栏、棋盘和底栏，均未越界。

```text
$ npm run test:e2e -- --repeat-each=3
Running 21 tests using 1 worker
  ✓   7 e2e/untangle.spec.mjs:314:1 › Default Level 12 canvas shows five bright, low-saturation macaron hues (374ms)
  ✓  14 e2e/untangle.spec.mjs:314:1 › Default Level 12 canvas shows five bright, low-saturation macaron hues (374ms)
  ✓  21 e2e/untangle.spec.mjs:314:1 › Default Level 12 canvas shows five bright, low-saturation macaron hues (373ms)
  21 passed (24.2s)
```

### 性能

原第 36 关测试对 30 帧拖动、判交和遮挡计划的平均耗时要求为 < 8 ms，本次通过。另在本机无头 Chrome 内用 366 × 488 CSS 像素棋盘、DPR 2 单独采样 `BoardRenderer.render`。每个动画帧用 `dragRopeNode` 移动第一条可拖绳的节点 10 至 `(120 + 60 sin(f/21), 180 + 20 sin(f/7))`，更新交叉后计时。每种材质预热 20 帧，记录随后 120 帧，实际交叉数为 35–43。

| 材质 | 平均绘制调用 | P95 | requestAnimationFrame 频率 |
| --- | ---: | ---: | ---: |
| 耳机线 | 0.55 ms | 1.00 ms | 60.0 fps |
| 毛线 | 0.44 ms | 0.50 ms | 60.0 fps |

绘制调用以 `performance.now()` 计时，包含提交 Canvas 指令的时间。GPU 异步合成耗时未单独测量。帧率来自本机浏览器模拟手机视口，未在实体手机上测量。
