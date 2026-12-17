#!/usr/bin/env node
// Structural + screenshot gate for one xiaobai-explainer dual-track run.
// Usage: node validate-run.mjs <run-dir> [--no-shoot]
//
// Required: feature-map.html + its deck AND deep-dive.html + its deck.
// The feature map must carry a feature-directions section with at least one
// data-feature-direction row. By default this also runs pixel-deck's own
// shoot.mjs for both decks. Exit 0 only if every required gate passes.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const noShoot = args.includes("--no-shoot");
const positional = args.filter((a) => !a.startsWith("--"));
const runDir = positional[0] ? resolve(positional[0]) : null;
if (!runDir || args.includes("--help")) {
  console.log("usage: node validate-run.mjs <run-dir> [--no-shoot]");
  process.exit(runDir ? 0 : 2);
}

const tracks = [
  {
    id: "featureMap", label: "功能方向篇", html: "feature-map.html", deck: "feature-map-pixel-deck.html",
    shots: "shots/feature-map", sibling: "deep-dive.html", trackId: "feature-map", featureDirections: true,
  },
  {
    id: "deepDive", label: "深挖篇", html: "deep-dive.html", deck: "deep-dive-pixel-deck.html",
    shots: "shots/deep-dive", sibling: "feature-map.html", trackId: "deep-dive", featureDirections: false,
  },
];

const failures = [];
const warnings = [];
const fail = (message) => failures.push(message);
const check = (condition, message) => { if (!condition) fail(message); };
const read = (name) => existsSync(join(runDir, name)) ? readFileSync(join(runDir, name), "utf8") : "";
const statFile = (name) => { try { return statSync(join(runDir, name)); } catch { return null; } };
const strip = (html) => html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
const section = (html, id) => {
  const m = html.match(new RegExp(`<section\\b[^>]*\\bid=["']${id}["'][^>]*>([\\s\\S]*?)<\\/section>`, "i"));
  return m ? m[1] : "";
};
const hasHref = (html, file) => new RegExp(`href=["']${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`).test(html);
const countSlides = (html) => (html.match(/<section\b[^>]*class=["'][^"']*\bslide\b[^"']*["']/g) || []).length;

console.log(`校验双主线运行目录：${runDir}`);
if (!existsSync(runDir) || !statFile("manifest.json")) { fail("缺少 manifest.json 或运行目录不存在"); finish(); }

let manifest = null;
try { manifest = JSON.parse(read("manifest.json")); } catch (e) { fail(`manifest.json 不是合法 JSON：${e.message}`); }
if (manifest) {
  check(manifest.skill === "xiaobai-explainer", "manifest.skill 不是 xiaobai-explainer");
  check(typeof manifest.topic === "string" && manifest.topic.trim().length > 0, "manifest.topic 为空");
  check(manifest.tracks && manifest.tracks.featureMap && manifest.tracks.deepDive, "manifest 缺少 featureMap / deepDive 两条 track");
  for (const track of tracks) {
    const t = manifest.tracks?.[track.id];
    if (t) {
      check(t.html === track.html, `manifest.tracks.${track.id}.html 应为 ${track.html}`);
      check(t.deck === track.deck, `manifest.tracks.${track.id}.deck 应为 ${track.deck}`);
    }
  }
}

const brief = read("brief.md");
const docs = [["brief.md", brief]];
for (const track of tracks) {
  track.report = read(track.html);
  track.deckHtml = read(track.deck);
  track.slideCount = countSlides(track.deckHtml);
  docs.push([track.html, track.report], [track.deck, track.deckHtml]);
}
for (const [name, text] of docs) {
  check(text.length > 500, `${name} 不存在或内容过短`);
  check(!/\{\{[^{}]+\}\}/.test(text), `${name} 还留着 {{...}} 模板占位符`);
  check(!/<!--\s*FILL:/i.test(text), `${name} 还留着 FILL: 占位内容`);
}

if (brief) {
  const required = [
    "# 侦查与双主线选择", "## 结论卡", "## 双主线分工", "## 仓库功能方向总表",
    "## 专有名词侦查", "### 五类分流", "### 术语三问",
    "## 第一篇：功能方向篇", "## 第二篇：深挖篇", "## 共享证据与未核实",
  ];
  for (const h of required) check(brief.includes(h), `brief.md 缺少章节：${h}`);
  for (const category of ["领域概念", "仓库自造词", "框架通用词", "代码标识符", "旁支术语"]) {
    check(brief.includes(category), `brief.md 的术语分流缺少：${category}`);
  }
  check((brief.match(/### 最小术语集/g) || []).length >= 2, "brief.md 必须给两篇各写一个「### 最小术语集」");
  check((brief.match(/### 术语依赖图/g) || []).length >= 2, "brief.md 必须给两篇各画一个「### 术语依赖图」");
  check((brief.match(/### 主线困惑候选与选择/g) || []).length >= 2, "brief.md 必须给两篇各写一个「### 主线困惑候选与选择」");
  const dirStart = brief.indexOf("## 仓库功能方向总表");
  const dirEnd = dirStart >= 0 ? brief.indexOf("\n## ", dirStart + 1) : -1;
  const dirSection = dirStart >= 0 ? brief.slice(dirStart, dirEnd > dirStart ? dirEnd : undefined) : "";
  const dirRows = dirSection.split("\n").filter((line) => /^\s*\|/.test(line)).length;
  check(dirRows >= 3, "brief.md 的「仓库功能方向总表」没有填出至少一条方向数据行（表头、分隔线之外）");
}

for (const track of tracks) {
  const report = track.report;
  if (!report) continue;
  const requiredIds = ["brief", "hooks", "step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7", "term-map", "evidence"];
  if (track.featureDirections) requiredIds.splice(1, 0, "feature-directions");
  for (const id of requiredIds) {
    check(new RegExp(`<section\\b[^>]*\\bid=["']${id}["']`).test(report), `${track.html} 缺少 section#${id}`);
    check(new RegExp(`data-contract=["']${id}["']`).test(report), `${track.html} 的 #${id} 缺少 data-contract="${id}"`);
    const body = section(report, id);
    if (body) {
      const text = strip(body);
      const minimum = id === "brief" ? 220 : id === "feature-directions" ? 90 : id.startsWith("step-") ? 70 : id === "hooks" ? 70 : 80;
      check(text.length >= minimum, `${track.html} #${id} 可见正文太短（${text.length} 字符），像是还没填`);
    }
  }
  const order = requiredIds.map((id) => report.indexOf(`id="${id}"`));
  check(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])), `${track.html} 的讲解顺序不对：简报（功能方向篇另加功能方向总览）→ 钩子 → 第 1–7 步 → 术语地图 → 证据`);
  check(new RegExp(`<body\\b[^>]*data-track=["']${track.trackId}["']`).test(report), `${track.html} 的 body 缺少 data-track="${track.trackId}"`);
  check(hasHref(report, track.deck), `${track.html} 没有链接到自己的 deck：${track.deck}`);
  check(hasHref(report, track.sibling), `${track.html} 没有链接到姊妹篇：${track.sibling}`);
  check(/<html\b/i.test(report) && /<body\b/i.test(report), `${track.html} 不是完整 HTML 文档`);
  check(!/class=["'][^"']*\bflowmap\b/.test(["step-1", "step-2", "step-3", "step-4", "step-5", "step-6"].map((id) => section(report, id)).join("")), `${track.html} 的架构全貌图（.flowmap）出现在第 7 步之前`);
  check(strip(section(report, "step-1")).length > 50, `${track.html} 第 1 步开场钩子没有可见内容`);
  if (track.featureDirections) {
    const dir = section(report, "feature-directions");
    check(dir.includes("<table") || /class=["'][^"']*\btable-scroll\b/.test(dir), `${track.html} 的 feature-directions 缺少表格结构`);
    check((report.match(/data-feature-direction=["'][^"']+["']/g) || []).length >= 1, `${track.html} 的 feature-directions 至少要有 1 个 data-feature-direction 行`);
  } else {
    check(!/id=["']feature-directions["']/.test(report), "deep-dive.html 不应该再放功能方向总览（那属于第一篇）");
  }
}

for (const track of tracks) {
  const deck = track.deckHtml;
  if (!deck) continue;
  check(/<html\b/i.test(deck) && /<body\b/i.test(deck), `${track.deck} 不是完整 HTML 文档`);
  for (const marker of ['id="stage"', "function scene(", "SCENES", "pd-report"]) check(deck.includes(marker), `${track.deck} 缺少 pixel-deck 引擎标记：${marker}`);
  check(track.slideCount >= 6, `${track.deck} 只有 ${track.slideCount} 张幻灯片；至少 6 张才装得下封面、钩子和主线`);
  check(!/data-scene=["']gallery["']/.test(deck) && !deck.includes("Sprite library"), `${track.deck} 还留着模板的 Sprite library / gallery 参考页`);
  check(!deck.includes("Deck title") && !deck.includes("One idea per slide, said in the title"), `${track.deck} 还是未改的模板`);
  check(!deck.includes("fonts.googleapis.com"), `${track.deck} 仍在加载 Google Fonts；请把三个字体变量改为同一套系统字体栈并删除字体 link`);
  check(!/https?:\/\/[^"']+\.(?:js|css)\b/i.test(deck), `${track.deck} 引用了外部 JS/CSS，不是一个可离线打开的 HTML`);
}

if (failures.length) finish();

// Run pixel-deck's own audit + screenshots for BOTH required tracks.
let shotsOk = true;
if (noShoot) {
  warnings.push("--no-shoot：没有运行两套 pixel-deck 的截图与版面检查");
  shotsOk = false;
} else {
  const shoot = join(SKILL_DIR, "sub-skills/pixel-deck/scripts/shoot.mjs");
  for (const track of tracks) {
    const out = join(runDir, track.shots);
    console.log(`\n— ${track.label}：shoot ${track.deck}`);
    const r = spawnSync(process.execPath, [shoot, join(runDir, track.deck), "--out", out], { cwd: runDir, encoding: "utf8", timeout: 600000, maxBuffer: 16 << 20 });
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.status !== 0) {
      shotsOk = false;
      fail(`${track.label} 的 pixel-deck shoot.mjs 未通过（退出码 ${r.status}）；版面检查或截图有缺失`);
      continue;
    }
    const pngs = existsSync(out) ? readdirSync(out).filter((n) => /^slide-\d+\.png$/.test(n)).length : 0;
    check(pngs === track.slideCount, `${track.label} 截图数 ${pngs} 与幻灯片数 ${track.slideCount} 不一致`);
    check(existsSync(join(out, "deck.pdf")), `${track.label} 的 ${track.shots}/deck.pdf 没有生成`);
    check(pngs > 0, `${track.label} 没有生成任何 slide-NN.png`);
    track.pngs = pngs;
  }
}

if (manifest && !failures.length) {
  const checkedAt = new Date().toISOString();
  manifest.status = shotsOk ? "ok" : "structural-only";
  manifest.validation = {
    featureMap: {
      report: "ok", deck: shotsOk ? "ok" : "structural-only", slideCount: tracks[0].slideCount,
      pngs: tracks[0].pngs ?? null, shots: tracks[0].shots,
    },
    deepDive: {
      report: "ok", deck: shotsOk ? "ok" : "structural-only", slideCount: tracks[1].slideCount,
      pngs: tracks[1].pngs ?? null, shots: tracks[1].shots,
    },
    checkedAt,
    pixelDeckCommit: manifest.pixelDeck?.commit || null,
  };
  for (const track of tracks) if (manifest.tracks?.[track.id]) manifest.tracks[track.id].status = "ok";
  writeFileSync(join(runDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

finish();

function finish() {
  for (const w of warnings) console.warn(`warning: ${w}`);
  if (failures.length) {
    console.error(`\n校验失败，共 ${failures.length} 项：`);
    for (const message of failures) console.error(`- ${message}`);
    process.exit(1);
  }
  console.log(`\n双主线${shotsOk ? "完整" : "结构"}校验通过：功能方向篇 ${tracks[0].slideCount} 张、深挖篇 ${tracks[1].slideCount} 张；两篇长文、两套 pixel-deck${shotsOk ? "、两套 PNG/PDF 与版面检查" : "（未跑 shoot，不能当作完整验收）"} 都齐了。`);
}
