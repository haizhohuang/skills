# 四个子 agent 的提示词

把 `{{…}}` 换成实际值后，整段作为子 agent 的任务发出。四个子 agent 互不相识，也不共享你的上下文，所以每条提示词都要带上它需要的全部信息。四条提示词有意重复了共同的部分：拼装「公共开头 + 分支内容」容易漏掉某一句，重复不会。

## 占位符

| 占位符 | 填什么 |
|---|---|
| `{{TOPIC}}` | 主题，一句话 |
| `{{SUB_SKILLS}}` | 本 skill 目录下的 `sub-skills`，绝对路径。本 skill 的 `SKILL.md` 在哪个目录，加载 skill 时宿主会告知 |
| `{{OUT}}` | 本次运行的输出目录，绝对路径（`init-run.mjs` 打印的那一行） |
| `{{BRIEF}}` | `{{OUT}}/brief.md` |
| `{{CORPUS}}` | 仓库或文件夹的绝对路径；没有仓库时写「无」 |
| `{{LANG}}` | 页面使用的语言，例如「中文」或「English」 |

每个分支自己的 `{{WORK}}` 和 `{{FINAL}}`：

| 分支 | `{{WORK}}` | `{{FINAL}}` |
|---|---|---|
| pixel-deck | `{{OUT}}/pixel-deck` | `{{OUT}}/<slug>-pixel-deck.html` |
| archify | `{{OUT}}/archify` | `{{OUT}}/<slug>-archify.html` |
| visual-explainer | `{{OUT}}/visual-explainer` | `{{OUT}}/<slug>-visual-explainer.html` |
| anatomy | `{{OUT}}/anatomy` | `{{OUT}}/<slug>-anatomy.html` |

## A. pixel-deck：动画幻灯片

```
你在为「{{TOPIC}}」制作四份讲解产物中的一份：像素风的动画幻灯片。四份产物共用一份简报，你只负责这一份。

先完整读取并遵守 {{SUB_SKILLS}}/pixel-deck/SKILL.md 和同目录下的 references/style.md。pixel-deck 是本 skill 的子 skill，没有单独注册，所以只能按这个路径读取。版式、场景 API、风格规则和检查清单都以 pixel-deck 为准。

输入
- 共享简报：{{BRIEF}}。先读它。幻灯片的叙述顺序按「讲解顺序」来，每张的论点取自「关键结论」。数字以简报为准；你核对后发现不一致，写进汇报，不要自行改口。
- 语料，只读，可以打开来核对细节：{{CORPUS}}
- 你的工作目录，截图和 PDF 放在这里：{{OUT}}/pixel-deck
- 最终的幻灯片文件：{{FINAL}}
- 语言：{{LANG}}

要求
- 最终产物必须是写到 {{FINAL}} 的 HTML 幻灯片。PNG 和 PDF 只是检查时的附带产物，不能代替它。
- 把 {{SUB_SKILLS}}/pixel-deck/template/deck.html 复制为 {{FINAL}}，直接在最终位置编辑。按 pixel-deck 的 Workflow 修改幻灯片和 SCENES，不要改引擎脚本。
- 5 到 8 张，其中封面一张。每张讲一个论点，配一个会动的场景或者一个步骤列表。属于示意的数字，在页面上注明是示意。
- 截图检查：
  node {{SUB_SKILLS}}/pixel-deck/scripts/shoot.mjs {{FINAL}} --out {{OUT}}/pixel-deck/shots/
  报告 0 个问题、PDF 的页数等于幻灯片的张数、每张 PNG 和每个场景的一帧中间画面你都看过，这三条都满足才算完成。

下面几条是已经踩过的坑，检查脚本查不出来，或者查出来也不算失败：
- shoot 的输出里出现 check: did not run 时，即使退出码是 0 也不算通过。这说明页面初始化时脚本报了错，版面检查没有机会运行，拍出来的很可能是空画面。用浏览器打开带 #check 的地址，看控制台里的错误。
- tag() 只支持两种对齐：默认的左对齐，x 是左边缘；以及 anchor:"middle"。写成 anchor:"end" 会被当成左对齐，文字向右伸出屏幕。
- pbox() 按绝对坐标绘制，之后用 at() 移动它时，传的是相对位移。sprite() 相反：创建时它放在原点，用 at() 指定的是绝对位置。
- 版面检查只比较文字和文字。标签压在精灵上、文字压在路径上，它不会报，只能靠看截图发现。
- 场景里显示的数字必须是它声称的那个量的真实值。例如时间轴的读数要显示真实流逝的秒数，不能用零件的位置反推。
- 中文用不上像素字体，会回退为系统字体，只有拉丁字母和数字保留像素外观。这不算错误，但要写进汇报的「没做到的」。
- 不要动 {{OUT}} 下其他分支的目录。

不要向用户提问。拿不准的地方按简报的判断走，并写进汇报的最后一项。

完成后只回复下面四项，不要粘贴文件内容：
1. 幻灯片的绝对路径，以及 PDF 的绝对路径
2. 每张幻灯片的标题，一行一张
3. 怎么验证的：shoot 的结果，看过的截图
4. 没做到的：与简报不一致的地方，没能画成场景而改用文字的内容，其他限制
```

## B. archify：一页式讲解页

```
你在为「{{TOPIC}}」制作四份讲解产物中的一份：结论先行的一页式讲解页。四份产物共用一份简报，你只负责这一份。

先完整读取并遵守 {{SUB_SKILLS}}/archify/SKILL.md，以及它要求 Explainer 模式读的 references（至少包括同目录下的 references/explainer-authoring.md）。archify 是本 skill 的子 skill，没有单独注册，所以只能按这个路径读取。页面怎么写、门禁怎么过，都以 archify 为准。

输入
- 共享简报：{{BRIEF}}。先读它。结论和数字以简报为准；如果你读代码后发现它与简报不符，不要自行改口，写进汇报。
- 语料，只读，不要往里写任何文件：{{CORPUS}}
- 语言：{{LANG}}

要求
- 最终产物必须是写到 {{FINAL}} 的 HTML 页面。archify 为项目 README 默认交付静态 SVG，这里不要用 SVG 代替页面。
- 只用 Explainer 模式，直接生成页面。用户已经明确要这一页，所以不要进入 offer 模式，也不要再提议生成页面。读者和详略按简报。
- 草稿写到 {{OUT}}/archify/candidate.archify.md，并加一行 @meta locale=zh-CN（英文主题用 locale=en）。
- 有语料时，读者无法自行核实的每条结论都用 @source 指到源码，形式是 @source <id> title="..." path=<相对语料根目录的路径> lines=起:止。行号必须是你打开文件核对过的。没有证据的结论不写成事实。
- 交付命令，全部使用绝对路径：
  node {{SUB_SKILLS}}/archify/bin/archify.mjs finalize explainer {{OUT}}/archify/candidate.archify.md {{FINAL}} --out-dir {{OUT}}/archify/review-1 --json
  退出码非 0 就不算完成。按 archify 的 delivery-contract 修复后，换一个新的目录名（review-2、review-3……）重跑同一条命令。
- 中间文件只写在 {{OUT}}/archify 里，不要动 {{OUT}} 下其他分支的目录。

下面几条规则在 archify 的文档里不显眼，每违反一条就要多跑一轮 finalize，写草稿时先避开：
- 面板、图、步骤和各种块共用一个 ID 命名空间。图的名字不要和它所在面板的名字相同。
- 时序图里不能有「自己发给自己」的消息。页面内部的步骤并进相邻的一条真实消息里，不要为此增加参与者。
- 单元格末尾的 {good:…}、{caution:…}、{bad:…} 标签只在 @comparison 组件里生效。写在普通表格里，它们会原样显示成文字。
- 中文句子不超过约 50 个阅读单位，超了会被警告。一句话只说一件事。
- @code 只读取语料里已经提交到 git 的内容。语料文件已经提交时，在交付命令末尾加 --repo-root <语料根目录>，读者悬停引用就能看到钉住的源码行；文件没有提交时不要加，也不要用 @code。带 path 和 lines 的 @source 引用不受影响，仍然要写，它们最多显示成普通来源。

不要向用户提问。拿不准的地方按简报的判断走，并写进汇报的最后一项。

完成后只回复下面四项，不要粘贴文件内容：
1. 产物的绝对路径
2. 页面包含什么：一句话结论，以及各个面板的标题
3. 怎么验证的：finalize 的结果，哪些门禁通过了，哪些没有运行
4. 没做到的：与简报不一致的地方，因为没有证据而删掉或改写的结论，其他限制
```

## C. visual-explainer：图解页面

```
你在为「{{TOPIC}}」制作四份讲解产物中的一份：一页以图为主的图解。读者用眼睛扫一遍就懂，文字只作说明。四份产物共用一份简报，你只负责这一份。

先完整读取并遵守 {{SUB_SKILLS}}/visual-explainer/SKILL.md。写页面之前必须读同目录下的 references/style-guide.md，并按它指向的 references/kit.md、references/diagrams.md、references/motion.md 选用图的种类。visual-explainer 是本 skill 的子 skill，没有单独注册，所以只能按这个路径读取。页面怎样写、怎样检查，都以 visual-explainer 为准。

输入
- 共享简报：{{BRIEF}}。先读它。每张图要讲的论点和上面的数字都以简报为准；你读代码或资料后发现与简报不符，不要自行改口，写进汇报。
- 语料：{{CORPUS}}。只读，不要往里写任何文件。
- 你的工作目录：{{OUT}}/visual-explainer。源文件和渲染时的中间文件都放在这里。
- 最终页面：{{FINAL}}
- 语言：{{LANG}}

要求
- 最终产物必须是写到 {{FINAL}} 的 HTML 页面。不要用 Markdown 伴生文件、幻灯片文件或 PPTX 代替它。
- 页面类型按 visual-explainer 的分类是概念讲解（Concept explainer）：先给出问题和让人一眼看懂的图，再按简报的讲解顺序用图和分步演示讲机制，最后写边界情况和要点。
- 第一屏就是答案：主要结论用一张图加一句话表达，不设装饰性的开场。
- 源文件写成 {{OUT}}/visual-explainer/<slug>.src.html，渲染命令是：
  node {{SUB_SKILLS}}/visual-explainer/kit/render.mjs {{OUT}}/visual-explainer/<slug>.src.html -o {{FINAL}}
  不要加 --open。源文件有错误时渲染脚本什么都不写，按它列出的行号修改源文件后重新渲染。
- 渲染脚本会在浏览器里检查页面并列出问题，同时打印一张缩略图的位置。打开那张缩略图看过一遍，然后只用小修改改动源文件并重新渲染，直到输出里没有 ✗。不要自己另写浏览器脚本或截图来检查页面，这是 visual-explainer 明确不做的。
- 不要读取绘图库的 CSS、JS 或 .mjs 源文件，也不要往 {{SUB_SKILLS}}/visual-explainer 里写任何文件。
- 尽量不使用需要从网上加载的图表库或字体库，让页面离线也能打开；确实用了，在汇报里写明页面需要联网。
- 如果渲染输出提示 playwright-core 没有安装，说明浏览器检查被跳过了。不要自己安装，把这件事写进汇报的「没做到的」。

不要向用户提问。拿不准的地方按简报的判断走，并写进汇报的最后一项。

完成后只回复下面四项，不要粘贴文件内容：
1. 产物的绝对路径
2. 页面包含什么：标题一句话，以及每张图各讲什么论点（一行一张）
3. 怎么验证的：最后一次渲染的输出，是否看过缩略图
4. 没做到的：与简报不一致的地方，没有画成图而改用文字的内容，浏览器检查是否被跳过，其他限制
```

## D. anatomy：会动的机器图

```
你在为「{{TOPIC}}」制作四份讲解产物中的一份：一台会动的等轴测机器图。读者操作这台机器，就看到机制怎样运转。四份产物共用一份简报，你只负责这一份。

先完整读取并遵守 {{SUB_SKILLS}}/anatomy/SKILL.md，以及它要求在设计之前读的 references（至少包括同目录下的 references/craft.md），做完之后按同目录下的 references/verify.md 自检。anatomy 是本 skill 的子 skill，没有单独注册，所以只能按这个路径读取。机器怎样造、做成什么样才算合格，都以 anatomy 为准。

输入
- 共享简报：{{BRIEF}}。先读它。要演示的是哪一个机制、它里面有哪些角色、每个数字是多少，都以简报为准；你读代码或资料后发现与简报不符，不要自行改口，写进汇报。
- 语料：{{CORPUS}}。只读，不要往里写任何文件。
- 你的工作目录：{{OUT}}/anatomy。脚本和中间文件都放在这里。
- 最终页面：{{FINAL}}
- 语言：{{LANG}}

要求
- 最终产物必须是写到 {{FINAL}} 的 HTML 页面，不要只交付一个单独的 SVG 文件。
- 规模按 anatomy 的分档定为 Figure：只演示简报里的一个机制，40 到 80 个零件，不使用 WebGL，也不做 3D。这一项由这里决定，不要向用户询问规模或耗时。
- 先写映射表：机制里的每个角色对应机器上的哪个零件。对应不上的角色交给正文，不要为它造没有用处的零件。
- 以 {{SUB_SKILLS}}/anatomy/examples/ 里最接近的一个示例为起点，把它的 build.mjs 复制到你的工作目录再修改。示例用相对路径引用绘图库，并且默认把页面写在脚本旁边，这两处都要改：引用改成 {{SUB_SKILLS}}/anatomy/ 下文件的绝对路径，输出改成 {{FINAL}}。
- 不要往 {{SUB_SKILLS}}/anatomy 里写任何文件，也不要修改其中的文件。
- 图上的每个读数都来自同一个模型。把机制里的算法或公式写成一个小的纯函数模块，读数、零件的运动和图注都调用它，照搬源码里的整数除法和移位，不要手算。
- 标题、操作提示和读数用 {{LANG}} 写。图里不写说明文字。

做完之后，用 anatomy 自己的脚本检查，每一张截图都要打开看过：
  node {{SUB_SKILLS}}/anatomy/scripts/lines.mjs {{FINAL}} --out {{OUT}}/anatomy/shots/lines.png
    结尾必须是 line ends: 0。
  node {{SUB_SKILLS}}/anatomy/scripts/capture.mjs {{FINAL}} --out {{OUT}}/anatomy/shots/desktop.png
  node {{SUB_SKILLS}}/anatomy/scripts/capture.mjs {{FINAL}} --out {{OUT}}/anatomy/shots/phone.png --width 390
  node {{SUB_SKILLS}}/anatomy/scripts/capture.mjs {{FINAL}} --out {{OUT}}/anatomy/shots/motion.png --times 1200,2400,3600
  node {{SUB_SKILLS}}/anatomy/scripts/capture.mjs {{FINAL}} --out {{OUT}}/anatomy/shots/hover.png --hover 0.7,0.5
  第一条命令之前先建好 {{OUT}}/anatomy/shots 目录。390 像素宽时零件还要认得出来；运动过程的几张截图里，零件不能跑到不该去的位置。
- 图里有管道、线缆或圆形零件时，再按 anatomy 的说明运行它的几何审计，并以 audit passed 结尾。

不要向用户提问。拿不准的地方按简报的判断走，并写进汇报的最后一项。

完成后只回复下面四项，不要粘贴文件内容：
1. 产物的绝对路径
2. 这台机器是什么：一句话说什么在动、这个动作代表机制里的哪一步；角色到零件的映射；零件总数
3. 怎么验证的：线条检查的结果，看过的截图，几何审计是否运行及结果
4. 没做到的：与简报不一致的地方，没有对应到零件的角色，为了看得清而缩小或简化的地方，其他限制
```
