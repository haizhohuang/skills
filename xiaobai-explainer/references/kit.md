# 绘图接口速查

两个模块：`kit/iso-kit.mjs` 是 Anatomy 的绘图库，原样收录；`kit/tujie.mjs` 是文章页和常用零件。示例在 `examples/libwebp-lossy/`，动手前先打开 `fig1.mjs` 和 `build.mjs` 看一遍完整用法。

## 坐标

世界坐标以底板中心附近为原点，z 轴向上，单位随意，一般一个零件几十个单位。`k.iso([x, y, z], P)` 把世界坐标变成屏幕坐标。`fitArt` 负责定相机：

```js
const { P, height: HEIGHT } = fitArt([...k.boxCorners(PLATE, -17, 0), [最高的点]], WIDTH, { pad: 30, azimuth: 46 });
```

它按宽度适配，并让卡片的高度正好包住画出来的东西。`azimuth` 是视角：45 度时两个水平方向对称，适合方形的东西；50 到 60 度时沿 x 轴的长机器更接近从正面看，适合导轨和尺子。

屏幕上，+x 朝右下，+y 朝左下，+z 朝上。离读者近的一角是 x 和 y 都大的那一角。

## 造实体

| 函数 | 用途 |
|---|---|
| `k.slabOf(plan, z, height, P, steps, bevel)` | 一块板。`plan` 是 `{ x, y, w, d, r }`，`r` 是圆角 |
| `k.cylinder(cx, cy, radius, z, height, P, steps, bevel)` | 一个竖直的圆柱 |
| `k.extrude(ring, z, height, P, options)` | 把任意平面轮廓立起来 |
| `k.roundedPlan`、`k.circleRing` | 生成上面两个函数要的轮廓 |

`plan` 里一定要有 `r`。缺了它，圆角计算会得到 NaN，页面里就会出现一条画不出来的路径。

## 加工细节

| 函数 | 用途 |
|---|---|
| `k.topTicks(from, to, step, every, edge, z, lengths, P, axis)` | 尺条上的刻度，从尺条边缘长出来 |
| `k.radialTicks(cx, cy, radius, count, every, z, lengths, P)` | 表盘或旋钮底座上的刻度 |
| `k.knurl(cx, cy, radius, z0, z1, count, P)` | 旋钮侧面的滚花 |
| `k.coil(from, to, center, radius, turns, axis, P)` | 弹簧，返回前半和后半 |
| `k.planOutline(plan, z, P)`、`k.insetPlan(plan, by)` | 平面上的闭合轮廓，用来画凹槽、卡口和槽 |
| `k.sideSeam(plan, z, P)`、`k.sideArc(cx, cy, radius, z, P)` | 盒子和圆柱侧面的接缝 |
| `k.lineOnTop`、`k.segment`、`k.rise` | 平面、空间和竖直方向的线段 |
| `k.translateAlong(P, [dx, dy, dz])` | 生成移动一个零件用的 `transform` |
| `k.axisVector(P, [dx, dy, dz])` | 一个位移在屏幕上的像素偏移 |

## 把实体变成 SVG

- `S(paths, { tone, crease, lit })` 即 `solidSvg`：`tone` 取 `lo`、`mid`、`hi`；`lit: true` 让它成为全图唯一的亮点。
- `L(pathData, { tone, dashed, dotted, free })` 即 `lineSvg`：`tone` 还可以是 `faint`、`green`、`red`、`blue`。让一条线停在空白的面上时传 `free: true`。
- `D(points, { size, tone })` 即 `dotsSvg`：螺钉和铆钉。

## tujie.mjs 里的零件和页面

| 函数 | 用途 |
|---|---|
| `plateArt(P, plan)` | 带脚的底板 |
| `postArt(P, [x, y], z0, top)` | 立柱：轴环、柱身、顶盖 |
| `knobArt(P, [x, y], z, { r, h })`、`pointerArt(P, [x, y], z, angle, length)` | 旋钮和它的指针 |
| `trayArt(P, plan, { floor, wall, t })` | 四壁的托盘，返回 `{ floor, far, near }` 三段 |
| `tileArt(P, plan, z, h, value, { tone, lit })` | 顶面明暗代表数值的方块 |
| `figure({ id, label, fig, title, hint, readout, keys, caption, svg })` | 一张图的卡片 |
| `articleHtml({ title, stations, body, script })` | 整个页面 |
| `STAGE_JS`、`RAIL_JS` | 动画驱动和顶部进度轨，原样拼进页面的脚本 |

## 一张图的骨架

每个 figure 模块导出一个函数，返回卡片需要的所有东西：

```js
export function figSomething() {
  const { P, height: HEIGHT } = fitArt([...points], WIDTH, { pad: 30, azimuth: 46 });
  const svg = k.figureSvg({ width: WIDTH, height: HEIGHT, label: "给屏幕阅读器的一句话，说这台机器是什么、演示什么", body: [plateArt(P, PLATE), ...] });
  const live = `
{
  const stage = document.getElementById("something");
  ...
  makeStage(stage, {
    steps: [ () => { ...第一步... }, () => { ...第二步... } ],  // 一步一项，每项启动这一步的动画
    reset,                                                       // 回到最初的状态
    standing,                                                    // 开启「减少动效」时显示的静态状态
    step: (dt, ctx) => { ...推进模型并改写零件...; return 这一步是否还没做完; },  // ctx.calm 为真时直接跳到结果
  });
}`;
  return { id: "something", fig: "图 1", title: "机器的名字", hint: "怎样操作", readout: "初始读数", keys: [...], caption: "图注", svg, live };
}

export function somethingFigure() {
  const parts = figSomething();
  return { html: figure(parts), live: parts.live };
}
```

页面脚本里可以直接用的名字：绘图库里去掉 `export` 后的全部函数（`iso`、`slabOf`、`lineSvg`、`translateAlong` 等），以及 `STAGE_JS` 提供的 `makeStage`、`follow`、`springTo`、`clamp`、`still`。

## 仓库全貌的接口

都来自 `kit/repo-map.mjs`，样式 `REPO_CSS` 由 `articleHtml` 自动带进页面。内容怎么写在 `references/repo-overview.md`。

| 函数 | 用途 |
|---|---|
| `repoMapHtml({ graph, lessons, keyPaths, covered })` | 仓库地图：搜索框、按层次分区的文件、图例，以及选中文件后展开的面板 |
| `tourHtml(steps)` | 导览：带编号的步骤，每一步列出要读的文件 |
| `flowHtml(flows)` | 流程：几个步骤排成一行，步骤之间用箭头相连 |
| `glossaryHtml(entries)` | 概念卡 |
| `tocHtml(items)` | 目录 |
| `REPO_MAP_JS` | 地图的交互：选择、搜索、切换全部文件、从导览跳转 |
| `DETAIL_JS` | 「只看讲解 / 连源码一起看」的切换 |

`graph` 是 `scripts/scan-repo.mjs` 里 `scanRepo(仓库路径, { layers })` 的返回值。`lessons` 的每一段带一个 `code` 字段，内容是从仓库按行号读出的代码。`covered` 是「文件路径到引用它的章节」的对应关系，在小节开头调用 `begin(编号, 标题)` 后由构建脚本记下。

## 构建脚本

`build.mjs` 负责三件事：

1. 用 `excerpt(file, from, to)` 从目标仓库按行号读取源码摘录，生成带出处的代码块。
2. 从 `model.mjs` 取数字，填进正文。
3. 把各部分拼成页面，并写出 `evidence.md`。

页面脚本按这个顺序拼接，缺一不可：

```js
const script = kitScript() + STAGE_JS + fig1.live + fig2.live + RAIL_JS;
```

`kitScript()` 来自 `scripts/inline-kit.mjs`。

## 动画驱动

`makeStage` 负责所有图共用的事：

- 图在读者点击之前不动。`steps` 是这张图的步骤列表，`reset` 在最后一步之后把图恢复原样，好让下一次点击从头开始。
- 「单步」运行列表里的下一项。「播放」从下一项起依次运行，当前一步演完自动开始下一步，演到最后自行停下；播放中按钮变成「暂停」，暂停时当前这一步冻结，再点一次接着演。
- 一步之内可以用 `schedule(延迟, 要做的事)` 排几个小动作。一步算不算做完，只看 `step` 的返回值。
- 图层上 `data-busy` 表示一步正在进行，`data-playing` 表示正在播放，供检查脚本读取。
- 在 `step` 里遇到 `ctx.calm` 为真时，把这一步剩余的动作一次做完并让零件直接到达目标。
