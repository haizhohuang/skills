import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { kitScript } from "../../scripts/inline-kit.mjs";
import { RAIL_JS, STAGE_JS, articleHtml } from "../../kit/tujie.mjs";
import { statsOf } from "./fig1.mjs";
import { predictFigure } from "./fig1.mjs";
import { quantFigure } from "./fig2.mjs";
import { boolFigure } from "./fig3.mjs";
import { BoolWriter, dcQuantizer, quantIndex, quantize } from "./model.mjs";
import { scanRepo } from "../../scripts/scan-repo.mjs";
import { DETAIL_JS, REPO_MAP_JS, flowHtml, glossaryHtml, repoMapHtml, tocHtml, tourHtml } from "../../kit/repo-map.mjs";

// Build: node build.mjs [output-dir]      (LIBWEBP=/path/to/repo overrides the source checkout)
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = process.env.LIBWEBP ?? "/Users/haizhohuang/Project/webm/libwebp";
const OUT = resolve(process.argv[2] ?? HERE);
const VERSION = execFileSync("git", ["describe", "--tags", "--always"], { cwd: REPO, encoding: "utf8" }).trim();

const esc = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const evidence = [];
const covered = {};
let section = [];
const begin = (id, title) => (section = [id, title]);
const cite = (claim, file, line, kind = "源码") => evidence.push({ claim, file, line, kind });

// A quoted excerpt is read from the checkout at build time, so it cannot drift from the source.
function excerpt(file, from, to) {
  const lines = readFileSync(join(REPO, file), "utf8").split("\n").slice(from - 1, to);
  if (section.length && !(covered[file] ?? []).some((item) => item[0] === section[0])) (covered[file] ??= []).push(section);
  const indent = Math.min(...lines.filter((line) => line.trim()).map((line) => line.match(/^ */)[0].length));
  return `<pre class="ev"><code>${lines.map((line) => esc(line.slice(indent))).join("\n")}<span class="ev-src">${file} 第 ${from}${to > from ? `–${to}` : ""} 行</span></code></pre>`;
}

const prose = (html) => `<div class="prose">${html}</div>`;
const note = (kind, title, html) => `<aside class="note${kind === "pit" ? " note-pit" : ""}"><b>${title}</b>${html}</aside>`;
const shell = (title, text) => `<pre class="cmd"><b>${title}</b>${esc(text)}</pre>`;

const a = { cost: 0 };
const b = { cost: 0 };
{
  const writer = new BoolWriter();
  for (const bit of [0, 0, 0, 1, 0, 0]) a.cost += writer.put(bit, 200).cost;
  for (const bit of [0, 1, 1, 0, 0, 1, 0]) b.cost += writer.put(bit, 128).cost;
}
const yes = new BoolWriter().put(1, 200).cost;
const no = new BoolWriter().put(0, 200).cost;
const step = (quality) => dcQuantizer(quality).Q;
const sample = quantize(135, dcQuantizer(80));
cite(`布尔编码开销：p=200 时 0 花 ${no.toFixed(2)} 比特、1 花 ${yes.toFixed(2)} 比特；6 个问题共 ${a.cost.toFixed(2)} 比特`, "src/utils/bit_writer_utils.c", "109-125", "公式复算");
cite(`质量 20 / 50 / 80 对应亮度直流步长 ${step(20)} / ${step(50)} / ${step(80)}`, "src/enc/quant_enc.c", "137-146, 302-312, 390-394", "公式复算");
cite(`质量 74 与 75 的档位同为 ${quantIndex(74)}，73 为 ${quantIndex(73)}`, "src/enc/quant_enc.c", "302-312", "公式复算");

const predict = predictFigure();
const quant = quantFigure();
const bool = boolFigure();
const vStat = statsOf("V");

// The scan finds every file, function and dependency; notes.json holds what only a reader can
// write: the layers, the order to read them in, a lesson per file, the flows and the concepts.
const notes = JSON.parse(readFileSync(join(HERE, "notes.json"), "utf8"));
const graph = scanRepo(REPO, { layers: notes.layers });
const source = (file) => readFileSync(join(REPO, file), "utf8").split("\n");
const CODE_LINES = 18;
const lessons = Object.fromEntries(Object.entries(notes.lessons).map(([path, lesson]) => [path, {
  overview: lesson.overview,
  sections: lesson.sections.map((part) => {
    if (part.range[0] < 1 || part.range[1] > source(path).length || part.range[1] < part.range[0]) throw new Error(`${path}: lines ${part.range} do not exist`);
    return { ...part, code: source(path).slice(part.range[0] - 1, Math.min(part.range[1], part.range[0] - 1 + CODE_LINES)).join("\n") };
  }),
}]));
for (const path of Object.keys(covered)) if (!graph.files.some((file) => file.path === path)) throw new Error(`${path} is quoted but is not in the scan`);
const typesFans = graph.files.find((file) => file.path === "src/webp/types.h").importedBy.length;
const tour = notes.tour.map((step) => ({ ...step, description: step.description.replace(/\d+ 个文件依赖 types\.h/, `${typesFans} 个文件依赖 types.h`) }));
const keyPaths = [...new Set([...tour, ...notes.flows.flatMap((flow) => flow.steps), ...notes.glossary].flatMap((item) => item.files ?? []))];
const count = (value) => Number(value).toLocaleString("en-US");
const map = repoMapHtml({ graph, lessons, keyPaths, covered });

const body = `
<header class="hook">
<h1>一张图是怎么被 WebP 压小的？<br>翻了翻 libwebp 的源码，<span class="u">就三步</span></h1>
<p class="deck">有损压缩说穿了就三件事：先照着邻居猜一遍，猜错的才记下来；再把记下来的数换成粗刻度；最后用一台「切纸条机」，把一个个 yes/no 问题记成比特。</p>
<p>先做个实验。</p>
<p>我随手找了一张 macOS 自带的壁纸，6016×6016。转成 PNG 存下来是 47,126,615 字节。</p>
<p>然后拿 libwebp 自带的 <code>cwebp</code> 转了两回，命令和输出原样贴在下面。</p>
${shell("在同一张图上实测，cwebp 1.6.0", "$ cwebp -lossless in.png -o lossless.webp\n  * Header size: 20704 bytes, image data size: 31373517\n\n$ cwebp -q 75 in.png -o q75.webp -print_psnr\nPSNR: B:40.13 G:42.12 R:41.02 A:99.00  Total:42.27\n\n$ ls -l lossless.webp q75.webp | awk '{print $5, $9}'\n31394246 lossless.webp\n 279772 q75.webp")}
<p>无损的 WebP 是 31,394,246 字节，比 PNG 省了三分之一。</p>
<p>有损的 WebP 是 <mark>279,772 字节，只剩原来的 0.6%</mark>。</p>
<p>于是问题来了。</p>
<p><mark>那 99% 的数据，去哪了？</mark></p>
<p>要回答这个问题，得进编码器里看一眼。libwebp 的有损编码走的是 VP8 这一路，代码在 <code>src/enc</code> 和 <code>src/dsp</code> 里，都是 C，不难读。</p>
<p>回答这个问题之前，得先知道这个仓库长什么样。所以我先画了一张仓库的地图，再挑出三个最关键的机制，每个做成一台会动的小机器。</p>
<p>每台机器都可以点「单步」一步一步地看，也可以点「播放」连续演示，中途还能暂停。</p>
<p>一篇讲不完，也容易看睡着，所以三个机制只讲亮度通道、只讲一张静止图片最基础的那条路径。色度、环路滤波这些，先都不碰。</p>
</header>
${tocHtml([
  { id: "step-overview", title: "先看全貌：仓库地图" },
  { id: "step-flow", title: "一张图在 libwebp 里的旅程" },
  { id: "step-tour", title: "读懂它的顺序" },
  { id: "step-predict", title: "第一步：先猜" },
  { id: "step-quantize", title: "第二步：再舍" },
  { id: "step-boolcode", title: "第三步：后记账" },
  { id: "step-glossary", title: "概念卡" },
  { id: "step-summary", title: "总结" },
])}
<div class="tj-detail"><b>详略</b><button type="button" data-detail-button="brief" aria-pressed="false">只看讲解</button><button type="button" data-detail-button="full" aria-pressed="true">连源码一起看</button></div>

<section class="step" id="step-overview">
${begin("step-overview", "先看全貌")}
<h2>先看全貌</h2>
${prose(`<p>进编码器之前，先看看这个仓库长什么样。</p>
<p>下面这张图是整个仓库的地图。libwebp 一共有 ${graph.stats.files} 个源文件，约 ${count(graph.stats.loc)} 行代码。每个小方块是一个文件，按它所在的层分区排放，从上往下就是建议阅读的顺序。</p>`)}
<ul class="tj-stats">
<li><b>${count(graph.stats.files)}</b> 个源文件</li>
<li><b>${count(graph.stats.symbols)}</b> 个函数和类型</li>
<li><b>${count(graph.stats.imports)}</b> 条文件依赖</li>
<li><b>${graph.layers.filter((layer) => layer.files).length}</b> 个层次</li>
</ul>
${map}
${prose(`<p>地图默认只显示下文导览涉及的文件，点右上角的按钮能看到全部。在搜索框里输入名字，可以找文件，也可以找函数和类型。点任意一个文件，下面会展开它的逐段讲解、依赖和函数列表。</p>
<p>带「+数字」的文件，表示同一个运算还有几个写给不同 CPU 的版本，这里把它们并在了一起。</p>`)}
<h3 id="step-flow">一张图在 libwebp 里的旅程</h3>
${prose(`<p>代码是按目录摆放的，图片却不是。一张图片从被读入到变成文件，会依次经过好几层。</p>
<p>下面两条路线，是从命令行工具和解码器的源码里，照着调用顺序理出来的。点每一步下面的文件名，可以回到地图上看它。</p>`)}
${flowHtml(notes.flows)}
<h3 id="step-tour">读懂它的顺序</h3>
${prose(`<p>那么问题来了：两百来个文件，从哪一个开始读？</p>
<p>答案是从对外接口开始，顺着一次调用的路线走。下面这条路线一共 ${tour.length} 站，每一站列出要读的文件。跟着它走一遍，再回来看后面三个机制，会轻松很多。</p>`)}
${tourHtml(tour)}
</section>

<section class="step" id="step-predict">
${begin("step-predict", "第一步：先猜")}
<h2>第一步：先猜</h2>
${prose(`<p>图片不是一堆互不相干的点。相邻的像素长得很像：天空挨着天空，草地挨着草地。</p>
<p>所以编码器不急着存像素。它先猜。</p>
<p>猜的依据是<b>已经处理过的邻居</b>：当前这一块上边的一行、左边的一列。</p>
<p>猜法一共四种，源码里就是四行。</p>`)}
${excerpt("src/dsp/enc.c", 349, 356)}
${prose(`<p>翻译成人话：</p>
<ul>
<li><code>DC_PRED</code>：把上边和左边求个平均，整块都填这个平均值。</li>
<li><code>V_PRED</code>：抄上边，把上边一行原样往下刷。</li>
<li><code>H_PRED</code>：抄左边，把左边一列原样往右刷。</li>
<li><code>TM_PRED</code>：以左上角那一个点为基准，做斜向修正。</li>
</ul>
<p>其中「抄上边」的实现只有一行，把上边那一行复制 16 遍。</p>`)}
${excerpt("src/dsp/enc.c", 245, 254)}
${prose(`<p>猜完还不算完。真实值和猜的值之间的差，才是需要传给解码器的。</p>`)}
${predict.html}
${prose(`<p><mark>猜得越准，要传的差值就越小，文件也就越小。</mark></p>
<p>解码器那边用不着知道「真实值」。它照同样的办法猜一遍，再把传过来的差值加上，图片就回来了。</p>
<p>那么问题来了：四种猜法，编码器怎么知道该用哪种？</p>
<p>答案是<b>都试一遍，挑最便宜的</b>。</p>`)}
${excerpt("src/enc/quant_enc.c", 996, 1008)}
${prose(`<p>每试一种，它都真的把这一块重建出来，量一下和原图差了多少（D），再估算一下要花多少比特（R）。</p>`)}
${excerpt("src/enc/quant_enc.c", 1019, 1024)}
${prose(`<p>两项加权相加，分数最低的那种胜出。</p>
<p>上图用「要补几块补丁」来代指这个分数，方便看。按「抄上边」猜，36 格里只要补 ${vStat.count} 格；照左边抄或者填平均值，36 格全都要补。</p>`)}
${note("analogy", "类比到这里为止", `<p>图里的「砖」是缩小过的示意。真实的块是 16×16 个像素，还能再切成 4×4 的小块，每个小块各自选猜法，在 <code>src/dsp/enc.c</code> 第 362 行往后。</p>
<p>「补丁」在代码里叫残差。它不是原样存下来的，要先做一次变换，这是下一步的事。</p>`)}
${note("pit", "没有邻居可抄怎么办", `<p>整张图最左上角那一块，上边和左边都没有邻居。源码的做法是填一个固定值。</p>
<p>但两个默认值并不一样：没有上边时填 127，没有左边时填 129。下面是原文，不是我抄错了。</p>`)}
${excerpt("src/dsp/enc.c", 259, 267)}
</section>

<section class="step" id="step-quantize">
${begin("step-quantize", "第二步：再舍")}
<h2>第二步：再舍</h2>
${prose(`<p>差值经过变换，变成一串系数。接下来是整条流程里最伤的一步：量化。</p>
<p>量化的做法很朴素：拿一个固定的步长去除，只留商。</p>
<p>步长是 ${step(80)}，那 135 就记成 ${sample.level}，还原的时候乘回去是 ${sample.rebuilt}。差的那 ${Math.abs(sample.lost)}，不要了。</p>
<p>步长越大，能记的数就越少，要花的比特也越少，丢掉的当然也就越多。</p>
<p>整个 libwebp 的有损编码里，真正把数据扔掉的地方只有一行。这句话不是我总结的，是源码注释自己写的。</p>`)}
${excerpt("src/enc/vp8i_enc.h", 115, 121)}
${prose(`<p><mark>按源码注释的说法，编码器里真正丢数据的地方只有这一行。</mark></p>
<p>那步长是谁定的？是你传进去的 <code>quality</code>。</p>
<p>它是 0 到 100 的一个数，编码器先把它换算成 0 到 127 的一个档位。</p>`)}
${excerpt("src/enc/quant_enc.c", 302, 312)}
${prose(`<p>然后拿档位去查表，得到步长。质量 80 对应步长 ${step(80)}，质量 50 对应 ${step(50)}，质量 20 对应 ${step(80) === step(20) ? "" : step(20)}。转一转下图右边的旋钮就能看到。</p>`)}
${quant.html}
${prose(`<p>图里绿色括号标出来的那一段，我叫它零头区间。落进去的系数不四舍五入，直接记成 0。</p>`)}
${excerpt("src/enc/quant_enc.c", 190, 196)}
${prose(`<p><mark>不到步长六成左右的系数，全都当成 0。</mark></p>
<p>人眼对细小的纹理变化本来就不太敏感，这些零头扔了也看不出来。上图的旋钮往左转，卡口变稀，丢掉的零头就肉眼可见地变多了。</p>`)}
${note("analogy", "类比到这里为止", `<p>「只在卡口上落户」这个比方只对一半。代码里并没有真的做除法，它事先算好步长的倒数，用乘法和移位来代替，为的是快。</p>
<p>另外，实际编码时亮度、色度、直流、交流各用各的步长，还会按区域的复杂程度微调。图里只画了亮度直流这一路。</p>
<p>还有一点要交代：图片在进入编码器之前，会先从 RGB 转成 YUV，入口是 <code>src/enc/picture_csp_enc.c</code> 第 323 行的 <code>WebPPictureARGBToYUVA</code>。这一步本文没有涉及，所以「只有这一行」说的是编码器本身。</p>`)}
${excerpt("src/dsp/enc.c", 685, 702)}
${prose(`<p>微调不是空话。<code>cwebp</code> 压上面那张测试图时，自己就报出了 4 个区域各用的档位：36、36、31、25。而质量 75 换算出的基准档位是 ${quantIndex(75)}。</p>`)}
${shell("同一张图，换三个质量各压一次", "$ cwebp -q 20 in.png -o q20.webp\n$ cwebp -q 80 in.png -o q80.webp\n\n$ ls -l q20.webp q75.webp q80.webp | awk '{print $5, $9}'\n 173564 q20.webp\n 279772 q75.webp\n 341042 q80.webp\n\n$ cwebp -q 75 in.png -o out.webp -print_psnr   # 输出的末尾\n   quantizer:  |      36 |      36 |      31 |      25 |")}
</section>

<section class="step" id="step-boolcode">
${begin("step-boolcode", "第三步：后记账")}
<h2>第三步：后记账</h2>
${prose(`<p>量化完的系数，最后要写成 0 和 1。</p>
<p>最直白的办法是定长编码：一个符号固定占几个比特。</p>
<p>但编码器在写之前，对每一位其实都有预判。量化之后大部分高频系数都是 0，那「下一个系数是不是 0」这个问题，答案大概率是「是」。</p>
<p><b>有把握，就能省。</b>这就是布尔算术编码干的事。</p>
<p>想象一条纸条，代表还有可能的范围。每回答一个 yes/no 问题，就在纸条上切一刀，只留下对应答案的那一段。</p>
<p>切在哪里，由这个答案出现的概率决定。</p>`)}
${bool.html}
${prose(`<p><mark>答案越大，留给它的那一段就越长，切完以后纸条缩得越少，花的比特也就越少。</mark></p>
<p>上图里的数字是照源码算的。下一位是 0 的概率为 200/255 时，来一个 0 只花 ${no.toFixed(2)} 比特；来一个 1，要花 ${yes.toFixed(2)} 比特。</p>
<p>前 6 个问题一共才花了 ${a.cost.toFixed(1)} 比特。换成每个问题固定 1 比特的写法，同样的 6 个问题要花 6 比特。</p>
<p>切这一刀的代码只有十几行。</p>`)}
${excerpt("src/utils/bit_writer_utils.c", 109, 125)}
${prose(`<p>留下的那一截如果不到 127，就先拉长到够长再切，这是最后那个 <code>if</code> 干的事。</p>
<p>拉长的时候，左边会多出已经定下来的数位。攒够 8 个，就吐出一个字节写进文件。</p>
<p>那么问题又来了：这些概率是谁定的？</p>
<p>不是写死的。编码器会先统计一遍，再按统计结果给每个问题配概率。</p>`)}
${excerpt("src/enc/frame_enc.c", 134, 139)}
${note("analogy", "类比到这里为止", `<p>纸条的比方到这里得打住了。代码里并没有一条真的纸条，只有两个整数：<code>range</code> 记着还剩多长，<code>value</code> 记着这一段从哪里开始。</p>
<p>所谓拉长是左移，吐字节是每攒够 8 位输出一次。效果和切纸条一样，但快得多。</p>`)}
${note("pit", "第一步选中的猜法，也是这样写进去的", `<p>编码器试完四种猜法，得告诉解码器它选了哪种。这同样是让「切纸条机」回答两个 yes/no 问题，连概率都写在代码里。</p>`)}
${excerpt("src/enc/tree_enc.c", 262, 268)}
</section>

<section class="step" id="step-glossary">
${begin("step-glossary", "概念卡")}
<h2>概念卡</h2>
${prose(`<p>读源码的时候，有些词会反复出现。我把它们和代码里常见的两种写法整理在这里，忘了可以回来查。</p>`)}
${glossaryHtml(notes.glossary)}
</section>

<section class="step" id="step-summary">
<h2>总结</h2>
<ul class="sum">
<li>编码器先照着上边和左边的邻居猜一遍，只传猜错的差值。四种猜法都试，挑最省的那种。</li>
<li>量化是真正丢数据的一步：按步长取整，太小的直接当 0。步长由 <code>quality</code> 决定。</li>
<li>布尔算术编码让有把握的答案少花比特，一个 yes/no 问题可以只花零点几比特。</li>
</ul>
<p class="ask">最后留个问题：<b><code>quality</code> 设成 74 和 75，压出来的文件内容会不一样吗？</b>提示：回头看质量换算档位的那段代码，或者把第二台机器的旋钮转一转。</p>
</section>

<footer class="foot">
<p>文中的行号对应 libwebp ${VERSION}，实测用的是 cwebp 1.6.0。源码摘录是构建这个页面时从仓库按行号直接读出来的；三张图里的数字由页面里的脚本按同样的公式实时计算。每条结论对应的文件和行号，都列在同目录的 <code>evidence.md</code> 里。</p>
</footer>`;

evidence.push({ claim: `libwebp 共 ${graph.stats.files} 个源文件（另有 ${graph.stats.variants} 个平台专用版本并入了对应文件）、${count(graph.stats.symbols)} 个函数和类型、${count(graph.stats.imports)} 条文件依赖、${count(graph.stats.loc)} 行代码`, file: "scripts/scan-repo.mjs 扫描", line: "git ls-files 列出文件，正则提取函数、类型和 #include", kind: "扫描" });
for (const layer of graph.layers) if (layer.files) evidence.push({ claim: `「${layer.name}」层有 ${layer.files} 个源文件、${count(layer.loc)} 行代码`, file: "scripts/scan-repo.mjs 扫描", line: `路径前缀 ${notes.layers.find((item) => item.name === layer.name).prefixes.join("、")}`, kind: "扫描" });
evidence.push({ claim: `types.h 被 ${typesFans} 个文件依赖，是全仓库被依赖最多的文件`, file: "scripts/scan-repo.mjs 扫描", line: "importedBy 计数", kind: "扫描" });
cite("cwebp 读入图片后调用 WebPEncode", "examples/cwebp.c", "1055, 1199");
cite("WebPEncode 是编码总入口：检查参数，转换颜色，再分析、编码、写出", "src/enc/webp_enc.c", "334-414");
cite("VP8EncLoop 先统计一遍，再逐个宏块编码", "src/enc/frame_enc.c", "759-794");
cite("初始化时按 CPU 支持的指令集替换函数指针", "src/dsp/enc.c", "805-844");
cite("ARM 平台上判断是否支持 NEON", "src/dsp/cpu.c", "216-240");
cite("解码总入口 VP8Decode 与逐行解码 ParseFrame", "src/dec/vp8_dec.c", "674-744");
cite("WebPMuxAssemble 拼装出一个 WebP 文件", "src/mux/muxedit.c", "603-658");
cite("无损编码入口 VP8LEncodeImage", "src/enc/vp8l_enc.c", "1907");
cite("一张图最多分成 4 个分段", "src/dec/common_dec.h", "48");
cite("帧内预测共四种：DC、V、H、TM", "src/dsp/enc.c", "349-356");
cite("V 预测把上边一行复制 16 遍", "src/dsp/enc.c", "245-254");
cite("没有上边时填 127，没有左边时填 129", "src/dsp/enc.c", "249-266");
cite("四种预测逐一重建，按失真和比特成本打分，留分数最低的", "src/enc/quant_enc.c", "982-1029");
cite("QUANTDIV 是量化中唯一丢数据的一行（源码注释原话）", "src/enc/vp8i_enc.h", "115-121");
cite("编码前先把图片从 RGB 转为 YUV 的入口函数", "src/enc/picture_csp_enc.c", "323");
cite("quality 换算为档位的公式", "src/enc/quant_enc.c", "302-312, 390-394");
cite("档位查表得到步长；零头区间 zthresh 的定义", "src/enc/quant_enc.c", "185-196, 226-227");
cite("量化用乘法与移位代替除法", "src/dsp/enc.c", "685-702");
cite("VP8PutBit：按概率切分 range，过短时左移并输出", "src/utils/bit_writer_utils.c", "109-125");
cite("概率由上一遍编码的统计得出", "src/enc/frame_enc.c", "134-139");
cite("预测模式用两个布尔问题写入码流", "src/enc/tree_enc.c", "262-268");
evidence.push({ claim: "测试图 6016×6016：PNG 47,126,615 字节；无损 WebP 31,394,246 字节；质量 75 有损 WebP 279,772 字节；质量 20 为 173,564 字节，质量 80 为 341,042 字节", file: "cwebp 1.6.0 实测", line: "lossless / -q 75 -print_psnr / -q 20 / -q 80", kind: "实测" });
evidence.push({ claim: "质量 75 压测试图时 cwebp 报告 4 个区域的量化档位为 36、36、31、25", file: "cwebp 1.6.0 实测", line: "-q 75 -print_psnr 输出的 quantizer 一行", kind: "实测" });
evidence.push({ claim: "质量 74 与 75 压出的文件 md5 相同", file: "cwebp 1.6.0 实测", line: "md5 均为 12885cf47817ad96f251e0f96b3bf5f2", kind: "实测" });

const script = kitScript() + STAGE_JS + predict.live + quant.live + bool.live + RAIL_JS + REPO_MAP_JS + DETAIL_JS;
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "index.html"), articleHtml({
  title: "一张图是怎么被 WebP 压小的？翻了翻 libwebp 的源码，就三步",
  stations: [
    { id: "step-overview", name: "全貌" },
    { id: "step-predict", name: "先猜" },
    { id: "step-quantize", name: "再舍" },
    { id: "step-boolcode", name: "后记账" },
  ],
  body,
  script,
}));
const rows = evidence.map((item) => `| ${item.claim} | ${item.file} | ${item.line} | ${item.kind} |`);
writeFileSync(join(OUT, "notes.json"), JSON.stringify(notes, null, 2) + "\n");
writeFileSync(join(OUT, "evidence.md"), `# 证据表\n\n基于 libwebp ${VERSION}。页面里的每条关于代码的结论都能在下表里找到出处。\n\n| 结论 | 文件 | 行 | 依据 |\n|---|---|---|---|\n${rows.join("\n")}\n`);
console.log(`wrote ${join(OUT, "index.html")} and evidence.md (${evidence.length} rows, libwebp ${VERSION})`);
