---
name: xiaobai-explainer
description: 把一个技术主题（可以带一个代码仓库或文件夹）做成四份互相补充的 HTML 讲解，并生成一个汇总入口页：结论先行的一页式讲解页（由 archify 生成）、一台会动、带实时读数的等轴测机器图（由 anatomy 生成，把机制造成一台可以操作的小机器）、像素风动画幻灯片（由 pixel-deck 生成，另附每页 PNG 和 PDF）、以图为主的一页图解（由 visual-explainer 生成，每张图讲一个论点）。四个子 skill（archify、anatomy、pixel-deck、visual-explainer）随本 skill 一起分发，四份产物按 pixel-deck、archify、visual-explainer、anatomy 的顺序由四个子 agent 逐个制作，每一份都是 HTML 页面，每完成一份就输出它的结果；它们讲的是同一套经过取证的事实。只要用户想把一个系统、模块、协议或代码库「讲清楚」「图解」「做成页面」「做成会动的图」「做成幻灯片」，尤其是想要其中两种以上的形式、说「四份都要」「讲解、机器图、幻灯片、图解一起做」，或提到 xiaobai-explainer 时，就用这个 skill，即使用户没有点名任何子 skill。用户只要其中一种、两种或三种产物时（例如「做一套像素风幻灯片」「把这个机制画成会动的图」「做一张图解」），同样用这个 skill，并只做点名的那几路。不用于与代码、系统无关的写作任务。
compatibility: 四个子 skill 位于本 skill 的 sub-skills/ 下，随本 skill 一起分发，不需要另外安装。每次使用前会用 git 联网核对四个子 skill 是否为网上最新的版本，所以需要 git、npm 和网络；连不上时继续使用本地版本。宿主需要能派发子 agent；不能派发时，由你按同样的顺序亲自执行每一路。运行环境：Node 20.10 或更高版本，以及 Chrome/Chromium（archify 的门禁、anatomy 的截图与线条检查、pixel-deck 的截图和 PDF、visual-explainer 的浏览器检查都要用到）。visual-explainer 的浏览器检查需要软件包 playwright-core，第 0 步会在它缺少时安装。
---

# 四合一讲解：一页、一台机器、一套幻灯片、一张图解

同一个主题，读者有四种不同的需要。想弄明白「结论是什么、为什么」的人要一页文字；想亲眼看机制怎样运转的人要一台会动的机器；要讲给别人听的人需要一套幻灯片；想用眼睛扫一遍就懂的人，要一张以图为主的图解。这个 skill 默认一次把四份都做出来，并让它们讲同一套事实；用户只要其中一两种时，就只做点名的那几路。

做法分四步：你先取证，写一份共享简报；再按 pixel-deck、archify、visual-explainer、anatomy 的顺序，把简报逐个交给四个子 agent，各自用 `sub-skills/` 里对应的 skill 去做，每份完成就输出它的结果；最后你核对、汇总成一个入口页并交付。

| 分支 | 用的 skill | 回答的问题 | 产物 |
|---|---|---|---|
| 分支（按调用顺序） | 用的 skill | 回答的问题 | 产物 |
|---|---|---|---|
| `pixel-deck` | `sub-skills/pixel-deck` | 怎么一步步讲给别人听 | `<slug>-pixel-deck.html`：动画幻灯片（另有每页 PNG、`deck.pdf`） |
| `archify` | `sub-skills/archify` | 结论是什么，为什么 | `<slug>-archify.html`：结论先行的一页式讲解 |
| `visual-explainer` | `sub-skills/visual-explainer` | 各个环节怎样串起来，差别在哪里 | `<slug>-visual-explainer.html`：以图为主的一页图解，文字只作说明 |
| `anatomy` | `sub-skills/anatomy` | 机制怎样运转 | `<slug>-anatomy.html`：一台会动、带实时读数的等轴测机器 |

## 先定范围

输入是一个主题，加一个可选的仓库或文件夹路径。有路径时，四份产物都从这份真实代码里取证；没有路径时，四份产物都依据你查到的公开资料，所以简报里的每条结论更要写明出处。

用户给了主题就直接开始。只有在「讲哪个机制」真的拿不准时才问一句，并给出你的建议。子 agent 不能替你向用户提问，所以凡是会让人停下来发问的判断，比如讲哪一块、哪一个机制做成机器，都要在动手前由你定好。

用户点名了只要哪几种产物时，只做那几路。例如「做一套幻灯片」只派发 pixel-deck，「要讲解页和机器图」派发 archify 和 anatomy，「做一张图解」只派发 visual-explainer；没有点名的分支在清单里标成 `skipped`，汇总页上显示「未要求」。用户没有说明时，四路都做。

输出目录放在当前工作目录下的 `xiaobai-explainer/<slug>-<YYYYMMDD-HHMMSS>/`。slug 用简短的小写英文加连字符，例如 `tcp-handshake`。被分析的仓库只读：四份产物和所有中间文件都不写进去。

## 工作流

### 0. 先更新子 skill

每次使用这个 skill，先运行一次：

```bash
node <本 skill 目录>/scripts/update-sub-skills.mjs
```

四个子 skill 来自网上的仓库，各自的仓库地址、跟踪的分支和所在目录记在 `sub-skills/sources.json` 里。脚本逐个核对本地版本是不是这些分支上的最新提交；不是，就只取回对应的目录，整体替换本地那一个子 skill。它为每个子 skill 打印一行结果：

| 结果 | 含义 | 接下来怎么做 |
|---|---|---|
| 已是最新 | 本地和网上一致 | 继续 |
| 已更新 | 已替换成新版本 | 继续；交付时告诉用户这一次更新了哪些子 skill |
| 本地有改动 | 网上有更新，但这个子 skill 里有文件在本地被改过，脚本没有覆盖 | 告诉用户是哪些文件。用户同意覆盖时，加 `--force` 重跑 |
| 无法核对 | 连不上仓库或下载失败，本地文件没有动 | 告诉用户哪一个没能核对，然后继续用本地版本 |
| 依赖未就绪 | visual-explainer 检查页面用的软件包没有装上 | 照常进行；这一路的汇报里会写明浏览器检查被跳过 |

退出码是 0，表示四个都是最新、依赖也就绪；不是 0，表示至少有一项没能确认。按上表处理之后照常做后面的步骤，不要停下来等网络恢复：读者要的是讲解，用稍旧的子 skill 也做得出来。

visual-explainer 要在浏览器里检查生成的页面，这需要一个它没有自带的软件包 `playwright-core`。脚本发现它缺少时，会用 npm 把它安装到本 skill 目录下的 `node_modules/`。这个目录不要提交。

只想知道有没有更新、不改动文件时加 `--check`；只处理其中一个时加 `--only <名称>`。

子 skill 是整体替换的，所以不要直接修改 `sub-skills/` 里的文件：被改过的那一个，下次有更新时会被跳过。需要调整某一路的做法时，写进 `references/dispatch-prompts.md` 对应的提示词里。

### 1. 建目录

```bash
node <本 skill 目录>/scripts/init-run.mjs --slug <slug> --topic "<主题>" [--corpus <仓库或文件夹的绝对路径>]
```

它建好下面的骨架，写一份 `manifest.json`，并把输出目录的绝对路径打印在最后一行。之后的命令和提示词都用绝对路径：子 agent 不共享你的上下文，也不一定从同一个目录出发。

```
<输出目录>/
├── manifest.json            四路的清单与状态，按调用顺序排列，汇总页由它生成
├── brief.md                 共享简报（第 2 步写）
├── index.html               汇总入口页（第 4 步生成）
├── <slug>-pixel-deck.html         ┐
├── <slug>-archify.html            │ 四份最终产物：名字不同，
├── <slug>-visual-explainer.html    │ 放在同一层，每份都是 HTML
├── <slug>-anatomy.html            ┘
├── <slug>-archify.delivery.json   archify 的交付回执，和它的页面放在一起
├── pixel-deck/              pixel-deck 分支的工作目录（shots/）
├── archify/                 archify 分支的工作目录（草稿、receipt）
├── visual-explainer/          visual-explainer 分支的工作目录（源文件、缩略图）
└── anatomy/                 anatomy 分支的工作目录（build.mjs、截图）
```

### 2. 取证，写共享简报

四份产物要讲同一套事实，靠的是这一份 `brief.md`，四个子 agent 都以它为准。先把代码或资料读懂再写，每条结论后面跟上证据。简报包含：

| 内容 | 要求 |
|---|---|
| 主题、读者 | 读者已经懂什么、不懂什么。它决定四份产物的深浅 |
| 一句话结论 | 整篇只服务这一句 |
| 关键结论 3 到 6 条 | 每条带证据：`文件:行号`、资料的出处，或者明确写「未核实」 |
| 讲解顺序 5 到 8 步 | 幻灯片按它排，讲解页按它分面板 |
| 术语表 | 每个术语一句人话，加上源码里的名字 |
| 语料 | 有仓库就写它的路径，并写明这次只讲其中的哪一部分 |
| 四路各自的侧重 | 哪些内容适合讲，哪个机制适合做成机器，哪些适合演示，哪条流程或对比适合画成图解 |
| 没核实的 | 假设、推断、没找到证据的说法，单独列出 |

anatomy 那一路只做一个机制，所以在「关键结论」里指出最适合做成机器的那一个，以及它里面有哪些角色：谁在变，受什么控制，变了以后得到什么。机器上的读数照搬这个机制的算法，所以和这个机制有关的数字与公式要写全。

语料很大时，在这里就定下这次只讲哪一部分，并写进简报。子 agent 没法替你向用户确认范围。

### 3. 按顺序逐个制作

顺序固定为 pixel-deck、archify、visual-explainer、anatomy。每次只派发一个子 agent：等它回来，确认它的 HTML 文件已经生成，把这一份的结果输出给用户，然后才派发下一个。不要为了节省时间同时派发几个，那样结果输出的顺序就乱了，用户也没法在第一份完成时就开始看。

每一路成功后输出的是这一份的结果，不是最终答复，写明四件事：用的是哪个子 skill，HTML 文件的绝对路径，它包含什么，它是怎么验证的。某一路失败时，同样先用一两句说明失败的是哪一路、原因是什么，再继续下一路。四路都做完之后才给最终答复。

每一个子 skill 的结果都必须是一个 HTML 文件，写在它指定的最终路径上。PDF、PNG、SVG 和 Markdown 都不能代替它，它们只是检查时的附带产物。子 skill 的默认做法若不是 HTML，提示词里已经要求改成 HTML：archify 为项目 README 默认交付静态 SVG，pixel-deck 另外生成 PDF，anatomy 可以导出单独的 SVG，visual-explainer 可以另给 Markdown 伴生文件。

把 `references/dispatch-prompts.md` 里本次要做的几条提示词按上面的顺序填好。子 agent 要能读写文件、能运行命令：选宿主里的通用类型（Claude Code 里是 `general-purpose`；只读的 Explore 类型写不了文件，哪一路都做不成）。

archify 和 pixel-deck 的提示词末尾各有一小节「已经踩过的规则」：它们是子 skill 的文档里不显眼、违反了就要多跑一轮的门禁，或是检查脚本查不出来的问题。anatomy 和 visual-explainer 的提示词还没有这一节，等它们经过真实试跑后再补。以后再遇到新的，补进对应的提示词，下一次运行就不必重新摸索。

四条提示词有几处共同的设计，改动时不要丢：

- 开头给出它那个子 skill 的 `SKILL.md` 的绝对路径，让它先完整读取并遵守，再读它要求读的 references。四个子 skill 没有单独注册，不能靠名字加载，只能按路径读取。图怎么做、门禁怎么过，以那个子 skill 为准，这里不重复。
- 给它简报的路径和要点，并声明：结论和数字以简报为准；它的发现与简报冲突时不要自行改口，写进汇报。
- 给它各自的工作目录、最终 HTML 文件的绝对路径和语言，并写明其他格式不能代替 HTML。
- 声明语料只读，也不要往 `sub-skills/` 里写文件：本地改动会让那一个子 skill 在更新时被跳过。anatomy 的示例脚本默认把页面写在脚本旁边，提示词里要求把它改到最终路径。
- 结尾规定统一的汇报格式：产物路径、包含什么、怎么验证的、没做到的。
- 告诉它不要向用户提问。

宿主不能派发子 agent 时，由你自己按同样的顺序逐路执行：每一路开始前先完整读取对应的 skill，每一路做完同样先输出它的结果，并在交付时说明这次没有使用子 agent。

### 4. 收尾

1. 每一路回来后，立刻把它的汇报填进 `manifest.json` 里对应的条目：`status` 填 `ok` 或 `failed`；`summary`、`verified`、`missing` 各写一两句；`extras` 列出可以额外链接的文件，每一项写 `label` 和相对输出目录的 `file`，例如幻灯片的 PDF。`conclusion` 填简报里的一句话结论。
2. 四路都做完后，运行 `node <本 skill 目录>/scripts/build-index.mjs <输出目录>`。它是「每个子 skill 都生成了 HTML」的最后一道检查：除「未要求」的分支外，每一个分支都要以一个 HTML 文件收尾，文件存在、大小合理、是带 `<html>` 和 `<body>` 的完整文档。没运行的、失败的和产物不是 HTML 的分支都会让它以非 0 退出，并列出是哪一路。它同时写出 `index.html`。
3. 对照各路汇报和简报。把简报里的关键结论逐条在四份产物里核对：讲解页、机器图、幻灯片和图解里的数字、阈值、名称要和简报一致。两路对同一个事实给出不同的数字时，回到证据判定谁对，只让错的那一路重做，然后重新生成汇总页。能接着原来的对话让它改，就发消息；不能，就带着它的汇报新开一个子 agent。

标成 `skipped` 的分支不需要汇报，汇总页上只显示「未要求」，不算失败。

一路失败不拖累另外几路：把 `status` 填成 `failed`，在 `missing` 里写上原因和已经试过的修复，汇总页上这张卡片会显示「未生成」。自动重试一次仍然失败，就如实交付，不要无限重试，也不要用别的格式顶替它的 HTML。这时汇总脚本的退出码是 1，原因就是这一路，按实际情况说明即可。

### 5. 交付

用用户的语言回复。最终答复里仍然要列出全部四份，因为中途输出的结果可能已经被后面的内容挤出视线。先给汇总页的链接，再四份产物各一行：它是什么，适合谁看，是怎么验证的。然后单列「没做到的」：没生成的分支、只对某一条路径成立的简化、没有证据的说法。链接一律用绝对路径，路径里有空格时用 `<...>` 包住，不用 `file://`。

第 0 步更新了子 skill，或者有子 skill 没能核对、因为本地改动被跳过时，在这里交代一句。输出目录落在 git 工作树里时，提醒一句它出现在工作区改动中。archify 的 receipt 如果要求显示更新提示，在回复末尾保留一条。不要复述命令、修复轮次和检查清单，这些留在 receipt 和 `manifest.json` 里。

## 底线

- 同一套事实。四份产物可以详略不同，但不能对同一个事实给出不同的说法。发现矛盾时回到证据，而不是让某一路迁就另一路。
- 每个数字有出处。能在源码或资料里指到的才写成事实；做不到的，写明是示意、估计或未核实。
- 不碰语料，也不碰子 skill。被分析的仓库和用户给的文件夹只读；`sub-skills/` 里的文件也不改，因为子 skill 是整体替换更新的，本地改动会让它在下次更新时被跳过。你自己运行命令时也一样：先确认当前目录，再往相对路径写文件。
- 如实汇报。哪一路没生成、哪些检查没跑（例如没有 Chrome 时，archify 的浏览器门禁和 pixel-deck 的截图都跑不了），都要在汇总页和回复里说出来。
- 每一路都以 HTML 收尾。四个子 skill 的默认产物不全是 HTML，所以提示词里逐个要求了 HTML；拿不出 HTML 的那一路算失败，不用别的格式顶替。
- 不替代子 skill 的判断。图怎么做、门禁怎么过，由 archify、anatomy、pixel-deck 各自的 `SKILL.md` 决定。这里只负责分工、传递简报和汇总。

## 子 skill

`sub-skills/` 下的 archify、anatomy、pixel-deck、visual-explainer 是四个独立的 skill，原样放在这里，没有改动：

| 子 skill | 许可 | 入口 |
|---|---|---|
| `archify` | Apache-2.0，见其中的 `LICENSE` 和 `NOTICE` | `sub-skills/archify/SKILL.md` |
| `anatomy` | MIT，见其中的 `LICENSE` | `sub-skills/anatomy/SKILL.md` |
| `pixel-deck` | MIT，见其中的 `SKILL.md` | `sub-skills/pixel-deck/SKILL.md` |
| `visual-explainer` | MIT，见其中的 `SKILL.md` | `sub-skills/visual-explainer/SKILL.md` |

archify、pixel-deck 和 visual-explainer 各占所在仓库的一个子目录，anatomy 则是整个仓库就是一个 skill，所以 `sub-skills/anatomy/` 的内容就是它仓库根目录的内容。它们各自用相对路径引用自己的脚本和参考文档，所以整个子目录可以一起搬动；命令和提示词里写的都是「子目录加相对路径」。

来源记在 `sub-skills/sources.json`：每个子 skill 一项，写着仓库地址（`repo`）、跟踪的分支（`ref`）和 skill 在仓库里的目录（`path`）。每次使用本 skill 时，`scripts/update-sub-skills.mjs` 按它核对并更新（见第 0 步）；`sub-skills/sources.lock.json` 记录每个子 skill 上次同步到的提交和文件清单，用来在下一次调用时省掉没有变化的下载，也用来分辨「本地改过的文件」和「网上更新的文件」。要换成别的仓库或分支，改 `sources.json` 即可。

## 文件导览

| 文件 | 什么时候读 |
|---|---|
| `scripts/update-sub-skills.mjs` | 每次使用的第 0 步，核对并更新四个子 skill，并安装它们需要的依赖 |
| `package.json` | 本 skill 自己的依赖清单，目前只有 visual-explainer 检查页面用的 `playwright-core` |
| `scripts/update-sub-skills.selftest.sh` | 改过 `update-sub-skills.mjs` 之后运行，用临时仓库把每条路径走一遍 |
| `references/dispatch-prompts.md` | 第 3 步，发起子 agent 之前 |
| `scripts/init-run.mjs` | 第 1 步，建目录 |
| `scripts/build-index.mjs` | 第 4 步，核对产物并生成汇总页 |
| `sub-skills/sources.json` | 子 skill 的来源：仓库、分支、目录。要更换来源时改它 |
| `sub-skills/<名称>/SKILL.md` | 第 3 步填提示词时，确认子 skill 的入口和它要求的 references 还在 |
