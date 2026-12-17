# pixel-deck 任务提示词（两篇各用一次）

把这份提示词交给一个能读写文件、能运行命令的执行者；宿主不能派发子 agent 时，由你自己照做。**不要把它发给只读的探索型 agent。** 每次执行前，主流程已经用 `refresh-pixel-deck.mjs` 核对并更新过子 skill；如果刷新失败，不要进入这里。

**两篇必须各做一套 deck，不能只做其中一篇。** 两套任务分别填写下面的占位符。

## 要填的值

| 占位符 | 功能方向篇 | 深挖篇 |
|---|---|---|
| `{{TOPIC}}` | 主题，一句话 | 主题，一句话 |
| `{{TRACK}}` | `功能方向篇` | `深挖篇` |
| `{{TRACK_FOCUS}}` | 解释仓库有哪些功能方向，以及它们如何共享骨架/分叉 | 只解释从功能方向里收窄出来的一条主线 |
| `{{RUN_DIR}}` | 本次运行目录绝对路径 | 本次运行目录绝对路径 |
| `{{BRIEF}}` | `{{RUN_DIR}}/brief.md` | `{{RUN_DIR}}/brief.md` |
| `{{REPORT}}` | `{{RUN_DIR}}/feature-map.html` | `{{RUN_DIR}}/deep-dive.html` |
| `{{DECK}}` | `{{RUN_DIR}}/feature-map-pixel-deck.html` | `{{RUN_DIR}}/deep-dive-pixel-deck.html` |
| `{{SHOTS_DIR}}` | `{{RUN_DIR}}/shots/feature-map/` | `{{RUN_DIR}}/shots/deep-dive/` |
| `{{SIBLING_REPORT}}` | `{{RUN_DIR}}/deep-dive.html` | `{{RUN_DIR}}/feature-map.html` |
| `{{SKILL_DIR}}` | 当前 xiaobai-explainer 的绝对路径 | 同左 |

## 提示词正文

```
你在为「{{TOPIC}}」的{{TRACK}}制作动画幻灯片。这不是另一篇独立综述，而是 {{REPORT}} 那份长文讲解的像素动画版本：同样的主线困惑、同样的核心抽象、同样的七步顺序和同样的事实。请先读 {{REPORT}}、{{BRIEF}} 和 {{SIBLING_REPORT}}（知道另一篇讲了什么，避免重复），再动手。

必须按顺序读取并遵守：
1. {{SKILL_DIR}}/references/explainer-contract.md（双主线讲解契约；风格、七步顺序、术语规则以它为准）
2. {{SKILL_DIR}}/sub-skills/pixel-deck/SKILL.md（这是刚刷新并校验过的子 skill，不要改它）
3. {{SKILL_DIR}}/sub-skills/pixel-deck/references/style.md

{{DECK}} 已经由 init-run 从最新 template/deck.html 复制好。编辑它，不要另起炉灶，也不要改引擎脚本。删除模板的 Sprite library / gallery 参考页。

目标
- 这篇是「{{TRACK}}」，重点是：{{TRACK_FOCUS}}。深挖篇只讲长文选定的那一条收窄主线；功能方向篇必须在靠前位置有一张真正的「功能方向地图」幻灯片，覆盖长文 feature-directions 总览里的主要方向（每个方向写清用户想做什么、代表入口/模型/执行路径），再用后续页沿长文的一条主线解释这些方向如何共享骨架、在哪里分叉。不要把它做成每个模态一张架构图。
- 用 10–16 张（深挖篇 8–14 张）幻灯片。封面之外，第一张内容页是 3–5 句的同一开场钩子；然后按：最小朴素模型 → 缺口 → 关键洞察 → 主链路 → 2–3 个关键机制 → 取舍/边界 → 回到开头的困惑 的顺序推进。
- 同一张只讲一个认知动作。标题写这一张要让读者「咦」的那句主张，不写「XX介绍」。每张配一个真的在动的场景或步骤列表；最后停在能独立说明问题的终态。
- 每讲一个核心机制，至少给出长文里的那个日常类比，并在画面或 readout 里说明它对应机制的哪一部分。每个主要部分保留「你以为 A，其实 B」的转折。不要为了少写而只留抽象标题。
- 功能方向篇的「功能方向地图」页不能只把模型名字排成一行：要显示方向之间的关系/共同骨架；不要画三张并列的模态架构图。深挖篇不要重新铺一遍全仓库功能；需要提到其他方向时，一句话指向功能方向篇。
- 完整的架构全貌只放在靠后的取舍页，而且是一张「主线 + 分叉/旁支」的图。
- 术语沿用长文的依赖顺序。新术语第一次出现时，把它的「人话定义 + 代码锚点或标注」放进可读的 readout/caption；类比可以在相邻页或标题下给。幻灯片空间有限时，可把长文里的一句话拆成两张，但不要在一个 readout 里一次丢三个新概念。不要把 T() 里的装饰字当成唯一解释。
- 所有可见文字用中文（代码标识符除外）。事实、数字和代码名字必须与 {{REPORT}} 一致；需要简化时丢细节，不要改结论。
- 页面不写代码位置（例如 source/foo.cpp:123）的逐行引用；类名、函数名、配置项名可以作为代码锚点短写，但不能用标识符替代概念。
- 系统字体：数字和字母也不例外。只改 {{DECK}} 的 head 和样式，不改引擎：
  1. 删掉 <head> 里三条 Google Fonts 的 <link>（两条 preconnect 和一条 stylesheet）。
  2. 把 <html lang="en"> 改成 <html lang="zh-CN">。
  3. 把 :root 的 --px、--label、--sans 改成同一套系统字体栈，例如：
     --px: -apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Segoe UI", Roboto, sans-serif;
     --label:（与 --px 相同）
     --sans:（与 --px 相同）
- 场景必须按这一页的论点设计：让模型所描述的对象真的移动、变化、被选择或被丢弃，不要用通用的装饰动画糊过去。不要保留模板的 gallery。
- 数字若只是示意，页面写明「示意」；代码里的真实数字与名字要准确。

验证（不是可选项）
1. 运行：
   node {{SKILL_DIR}}/sub-skills/pixel-deck/scripts/shoot.mjs {{DECK}} --out {{SHOTS_DIR}}
2. 报告 0 个版面问题、PNG 数等于幻灯片数、{{SHOTS_DIR}}/deck.pdf 存在。输出出现 `check: did not run` 时即使退出码 0 也不算过。
3. 打开并读每一张 PNG，再抽每个场景一帧中间画面。看：文字有没有压住图、标签对不对、终态能不能独立传达意思、动画是不是只在装饰。按问题修改再重拍。
4. 两篇都做完后运行：
   node {{SKILL_DIR}}/scripts/validate-run.mjs {{RUN_DIR}}
   直到它退出 0。若另一篇还没做完，校验会失败，这是预期的；最终两篇都必须通过。
5. 检查 {{REPORT}} 已经链接到了 {{DECK}} 和 {{SIBLING_REPORT}}。

不要向用户提问。拿不准时以 {{BRIEF}} 和 {{REPORT}} 为准。不要编辑 {{SKILL_DIR}}/sub-skills/ 下的任何文件。

完成后回复：
- {{DECK}} 的绝对路径、幻灯片张数、shots 路径；
- 每张幻灯片标题与它服务于哪一步；功能方向篇标出「功能方向地图」页；
- 你验证过的 shoot 结果和读过的截图；
- 任何与长文不一致、没做到或只能简化的地方。
```
