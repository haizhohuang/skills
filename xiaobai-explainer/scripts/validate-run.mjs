#!/usr/bin/env node
// Structural + screenshot gate for one xiaobai-explainer single-track run.
// Usage: node validate-run.mjs <run-dir> [--no-shoot]
//
// Required: manifest.mode is "feature-map" or "deep-dive", and the run has
// exactly that one report + its one deck. feature-map must carry a
// feature-directions section with at least one data-feature-direction row;
// deep-dive must record the user-specified feature and must not include that
// overview. By default this also runs pixel-deck's own shoot.mjs for the one
// required deck. Exit 0 only if every required gate passes.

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

const MODES = {
  "feature-map": {
    label: "功能方向篇", html: "feature-map.html", deck: "feature-map-pixel-deck.html",
    shots: "shots/feature-map", trackId: "feature-map",
  },
  "deep-dive": {
    label: "深挖篇", html: "deep-dive.html", deck: "deep-dive-pixel-deck.html",
    shots: "shots/deep-dive", trackId: "deep-dive",
  },
};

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

console.log(`校验单主线运行目录：${runDir}`);
if (!existsSync(runDir) || !statFile("manifest.json")) { fail("缺少 manifest.json 或运行目录不存在"); finish(); }

let manifest = null;
try { manifest = JSON.parse(read("manifest.json")); } catch (e) { fail(`manifest.json 不是合法 JSON：${e.message}`); }

let spec = null;
if (manifest) {
  check(manifest.skill === "xiaobai-explainer", "manifest.skill 不是 xiaobai-explainer");
  check(typeof manifest.topic === "string" && manifest.topic.trim().length > 0, "manifest.topic 为空");
  spec = MODES[manifest.mode] || null;
  if (!spec) fail("manifest.mode 必须是 feature-map 或 deep-dive");
  check(manifest.track && typeof manifest.track === "object" && !Array.isArray(manifest.track), "manifest 缺少单一 track 对象");
  check(!manifest.tracks, "manifest.tracks 是旧版双主线结构；单主线只允许一个 track");
  if (spec && manifest.track) {
    check(manifest.track.id === spec.trackId, `manifest.track.id 应为 ${spec.trackId}`);
    check(manifest.track.label === spec.label, `manifest.track.label 应为 ${spec.label}`);
    check(manifest.track.html === spec.html, `manifest.track.html 应为 ${spec.html}`);
    check(manifest.track.deck === spec.deck, `manifest.track.deck 应为 ${spec.deck}`);
    check(manifest.track.shots === spec.shots, `manifest.track.shots 应为 ${spec.shots}`);
  }
  if (spec) {
    if (manifest.mode === "deep-dive") {
      check(typeof manifest.feature === "string" && manifest.feature.trim().length > 0, "deep-dive 模式必须记录用户指定的功能点 manifest.feature");
    } else {
      check(!manifest.feature, "feature-map 模式不应记录 manifest.feature（没有用户指定的功能点）");
    }
  }
}
if (!spec) finish();

const otherMode = manifest.mode === "feature-map" ? "deep-dive" : "feature-map";
const otherSpec = MODES[otherMode];
check(!existsSync(join(runDir, otherSpec.html)), `单主线运行不应同时存在另一模式的 HTML：${otherSpec.html}`);
check(!existsSync(join(runDir, otherSpec.deck)), `单主线运行不应同时存在另一模式的 deck：${otherSpec.deck}`);

const brief = read("brief.md");
const report = read(spec.html);
const deckHtml = read(spec.deck);
spec.slideCount = countSlides(deckHtml);
for (const [name, text] of [["brief.md", brief], [spec.html, report], [spec.deck, deckHtml]]) {
  check(text.length > 500, `${name} 不存在或内容过短`);
  check(!/\{\{[^{}]+\}\}/.test(text), `${name} 还留着 {{...}} 模板占位符`);
  check(!/<!--\s*FILL:/i.test(text), `${name} 还留着 FILL: 占位内容`);
}

if (brief) {
  const required = [
    "# 侦查与主线选择", "## 结论卡", "## 模式判定与范围", "## 仓库功能方向总表",
    "## 专有名词侦查", "### 五类分流", "### 术语三问", "## 本篇主线",
    "### 主线困惑候选与选择", "## 证据与未核实",
  ];
  for (const h of required) check(brief.includes(h), `brief.md 缺少章节：${h}`);
  for (const category of ["领域概念", "仓库自造词", "框架通用词", "代码标识符", "旁支术语"]) {
    check(brief.includes(category), `brief.md 的术语分流缺少：${category}`);
  }
  check((brief.match(/### 最小术语集/g) || []).length >= 1, "brief.md 缺少「### 最小术语集」");
  check((brief.match(/### 术语依赖图/g) || []).length >= 1, "brief.md 缺少「### 术语依赖图」");
  check(brief.includes(`模式：${spec.label}（${manifest.mode}）`), `brief.md 的模式行不是 ${spec.label}（${manifest.mode}）`);
  if (manifest.mode === "deep-dive") check(brief.includes("用户指定功能点：") && !brief.includes("用户指定功能点：（未指定）"), "brief.md 没有记录用户指定的功能点");
  const dirStart = brief.indexOf("## 仓库功能方向总表");
  const dirEnd = dirStart >= 0 ? brief.indexOf("\n## ", dirStart + 1) : -1;
  const dirSection = dirStart >= 0 ? brief.slice(dirStart, dirEnd > dirStart ? dirEnd : undefined) : "";
  const dirLines = dirSection.split("\n").filter((line) => /^\s*\|/.test(line));
  check(dirLines.length >= 3, "brief.md 的「仓库功能方向总表」没有填出至少一条方向数据行（表头、分隔线之外）");
}

if (report) {
  const requiredIds = ["brief", "hooks", "step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7", "term-map", "evidence"];
  if (manifest.mode === "feature-map") requiredIds.splice(1, 0, "feature-directions");
  for (const id of requiredIds) {
    check(new RegExp(`<section\\b[^>]*\\bid=["']${id}["']`).test(report), `${spec.html} 缺少 section#${id}`);
    check(new RegExp(`data-contract=["']${id}["']`).test(report), `${spec.html} 的 #${id} 缺少 data-contract="${id}"`);
    const body = section(report, id);
    if (body) {
      const text = strip(body);
      const minimum = id === "brief" ? 220 : id === "feature-directions" ? 90 : id.startsWith("step-") ? 70 : id === "hooks" ? 70 : 80;
      check(text.length >= minimum, `${spec.html} #${id} 可见正文太短（${text.length} 字符），像是还没填`);
    }
  }
  const order = requiredIds.map((id) => report.indexOf(`id="${id}"`));
  check(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])), `${spec.html} 的讲解顺序不对：简报${manifest.mode === "feature-map" ? " → 功能方向总览" : ""} → 钩子 → 第 1–7 步 → 术语地图 → 证据`);
  check(new RegExp(`<body\\b[^>]*data-track=["']${spec.trackId}["']`).test(report), `${spec.html} 的 body 缺少 data-track="${spec.trackId}"`);
  check(hasHref(report, spec.deck), `${spec.html} 没有链接到自己的 deck：${spec.deck}`);
  check(!hasHref(report, otherSpec.html) && !hasHref(report, otherSpec.deck), `${spec.html} 不应链接另一模式的产物：${otherSpec.html} / ${otherSpec.deck}`);
  check(/<html\b/i.test(report) && /<body\b/i.test(report), `${spec.html} 不是完整 HTML 文档`);
  check(!/class=["'][^"']*\bflowmap\b/.test(["step-1", "step-2", "step-3", "step-4", "step-5", "step-6"].map((id) => section(report, id)).join("")), `${spec.html} 的架构全貌图（.flowmap）出现在第 7 步之前`);
  check(strip(section(report, "step-1")).length > 50, `${spec.html} 第 1 步开场钩子没有可见内容`);
  if (manifest.mode === "feature-map") {
    const dir = section(report, "feature-directions");
    check(dir.includes("<table") || /class=["'][^"']*\btable-scroll\b/.test(dir), `${spec.html} 的 feature-directions 缺少表格结构`);
    const dirWithoutComments = dir.replace(/<!--[\s\S]*?-->/g, "");
    check((dirWithoutComments.match(/data-feature-direction=["'][^"']+["']/g) || []).length >= 1, `${spec.html} 的 feature-directions 至少要有 1 个 data-feature-direction 行`);
  } else {
    check(!/id=["']feature-directions["']/.test(report), "deep-dive.html 不应该再放功能方向总览（那是功能方向篇的产物）");
  }
}

if (deckHtml) {
  check(/<html\b/i.test(deckHtml) && /<body\b/i.test(deckHtml), `${spec.deck} 不是完整 HTML 文档`);
  for (const marker of ['id="stage"', "function scene(", "SCENES", "pd-report"]) check(deckHtml.includes(marker), `${spec.deck} 缺少 pixel-deck 引擎标记：${marker}`);
  check(spec.slideCount >= 8, `${spec.deck} 只有 ${spec.slideCount} 张幻灯片；至少 8 张才装得下封面、钩子和主线`);
  check(!/data-scene=["']gallery["']/.test(deckHtml) && !deckHtml.includes("Sprite library"), `${spec.deck} 还留着模板的 Sprite library / gallery 参考页`);
  check(!deckHtml.includes("Deck title") && !deckHtml.includes("One idea per slide, said in the title"), `${spec.deck} 还是未改的模板`);
  check(!deckHtml.includes("fonts.googleapis.com"), `${spec.deck} 仍在加载 Google Fonts；请把三个字体变量改为同一套系统字体栈并删除字体 link`);
  check(!/https?:\/\/[^"']+\.(?:js|css)\b/i.test(deckHtml), `${spec.deck} 引用了外部 JS/CSS，不是一个可离线打开的 HTML`);
}

if (failures.length) finish();

// Run pixel-deck's own audit + screenshots for the single required deck.
let shotsOk = true;
if (noShoot) {
  warnings.push("--no-shoot：没有运行 pixel-deck 的截图与版面检查");
  shotsOk = false;
} else {
  const shoot = join(SKILL_DIR, "sub-skills/pixel-deck/scripts/shoot.mjs");
  const out = join(runDir, spec.shots);
  console.log(`\n— ${spec.label}：shoot ${spec.deck}`);
  const r = spawnSync(process.execPath, [shoot, join(runDir, spec.deck), "--out", out], { cwd: runDir, encoding: "utf8", timeout: 600000, maxBuffer: 16 << 20 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) {
    shotsOk = false;
    fail(`${spec.label} 的 pixel-deck shoot.mjs 未通过（退出码 ${r.status}）；版面检查或截图有缺失`);
  } else {
    const pngs = existsSync(out) ? readdirSync(out).filter((n) => /^slide-\d+\.png$/.test(n)).length : 0;
    check(pngs === spec.slideCount, `${spec.label} 截图数 ${pngs} 与幻灯片数 ${spec.slideCount} 不一致`);
    check(existsSync(join(out, "deck.pdf")), `${spec.label} 的 ${spec.shots}/deck.pdf 没有生成`);
    check(pngs > 0, `${spec.label} 没有生成任何 slide-NN.png`);
    spec.pngs = pngs;
  }
}

if (manifest && !failures.length) {
  const checkedAt = new Date().toISOString();
  manifest.status = shotsOk ? "ok" : "structural-only";
  manifest.track.status = "ok";
  manifest.validation = {
    report: "ok", deck: shotsOk ? "ok" : "structural-only", slideCount: spec.slideCount,
    pngs: spec.pngs ?? null, shots: spec.shots,
    checkedAt,
    pixelDeckCommit: manifest.pixelDeck?.commit || null,
  };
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
  console.log(`\n单主线${shotsOk ? "完整" : "结构"}校验通过（${spec.label}）：${spec.slideCount} 张幻灯片；一篇长文、一套 pixel-deck${shotsOk ? "、一套 PNG/PDF 与版面检查" : "（未跑 shoot，不能当作完整验收）"} 都齐了。`);
}
