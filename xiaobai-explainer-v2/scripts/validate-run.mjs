#!/usr/bin/env node
// Structural + screenshot gate for one xiaobai-explainer-v2 run.
// Usage: node validate-run.mjs <run-dir> [--no-shoot]
//
// It checks the long-form HTML contract, the working brief, and the animated
// deck produced through pixel-deck. By default it also runs pixel-deck's own
// shoot.mjs (layout audit + PNGs + PDF). Exit 0 only if every required gate passes.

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

console.log(`校验运行目录：${runDir}`);
if (!existsSync(runDir) || !statFile("manifest.json")) { fail("缺少 manifest.json 或运行目录不存在"); finish(); }

let manifest = null;
try { manifest = JSON.parse(read("manifest.json")); } catch (e) { fail(`manifest.json 不是合法 JSON：${e.message}`); }
if (manifest) {
  check(manifest.skill === "xiaobai-explainer-v2", "manifest.skill 不是 xiaobai-explainer-v2");
  check(typeof manifest.topic === "string" && manifest.topic.trim().length > 0, "manifest.topic 为空");
}

const brief = read("brief.md");
const report = read("index.html");
const deck = read("pixel-deck.html");

for (const [name, text] of [["brief.md", brief], ["index.html", report], ["pixel-deck.html", deck]]) {
  check(text.length > 500, `${name} 不存在或内容过短`);
  check(!/\{\{[^{}]+\}\}/.test(text), `${name} 还留着 {{...}} 模板占位符`);
  check(!/<!--\s*FILL:/i.test(text), `${name} 还留着 FILL: 占位内容`);
}

if (brief) {
  const required = ["# 侦查与主线选择", "## 结论卡", "## 入口点", "## 主链路", "## 核心抽象", "## 反直觉点", "## 可类比点", "## 依赖关系", "## 多模态分叉", "## 专有名词侦查", "### 最小术语集", "### 术语依赖图", "### 术语三问", "## 证据与未核实", "## 主线困惑候选与选择"];
  for (const h of required) check(brief.includes(h), `brief.md 缺少章节：${h}`);
  for (const category of ["领域概念", "仓库自造词", "框架通用词", "代码标识符", "旁支术语"]) {
    check(brief.includes(category), `brief.md 的术语分流缺少：${category}`);
  }
}

if (report) {
  for (const id of ["brief", "hooks", "step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7", "term-map", "evidence"]) {
    check(new RegExp(`<section\\b[^>]*\\bid=["']${id}["']`).test(report), `index.html 缺少 section#${id}`);
  }
  for (const id of ["brief", "hooks", "step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7", "term-map", "evidence"]) {
    check(new RegExp(`data-contract=["']${id}["']`).test(report), `index.html 的 #${id} 缺少 data-contract="${id}"`);
    const body = section(report, id);
    if (body) {
      const text = strip(body);
      const minimum = id === "brief" ? 220 : id.startsWith("step-") ? 70 : id === "hooks" ? 70 : 80;
      check(text.length >= minimum, `#${id} 可见正文太短（${text.length} 字符），像是还没填`);
    }
  }
  const order = ["brief", "hooks", "step-1", "step-2", "step-3", "step-4", "step-5", "step-6", "step-7", "term-map", "evidence"].map((id) => report.indexOf(`id="${id}"`));
  check(order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])), "index.html 的讲解顺序不对：必须先是简报、钩子，再按第 1–7 步推进，最后才是术语地图");
  check(report.includes('href="pixel-deck.html"'), "index.html 没有链接到 pixel-deck.html");
  check(/<html\b/i.test(report) && /<body\b/i.test(report), "index.html 不是完整 HTML 文档");
  check(!/class=["'][^"']*\bflowmap\b/.test(section(report, "step-1") + section(report, "step-2") + section(report, "step-3") + section(report, "step-4") + section(report, "step-5") + section(report, "step-6")), "架构全貌图（.flowmap）出现在第 7 步之前");
  // The 3-5 sentence hook cannot be checked semantically by a regex, so the skill's self-review section remains authoritative for style.
  const hookText = strip(section(report, "step-1"));
  check(hookText.length > 50, "第 1 步开场钩子没有可见内容");
}

const slideCount = (deck.match(/<section\b[^>]*class=["'][^"']*\bslide\b[^"']*["']/g) || []).length;
if (deck) {
  check(/<html\b/i.test(deck) && /<body\b/i.test(deck), "pixel-deck.html 不是完整 HTML 文档");
  for (const marker of ['id="stage"', "function scene(", "SCENES", "pd-report"]) check(deck.includes(marker), `pixel-deck.html 缺少 pixel-deck 引擎标记：${marker}`);
  check(slideCount >= 6, `pixel-deck.html 只有 ${slideCount} 张幻灯片；至少 6 张才装得下封面、钩子和主线`);
  check(!/data-scene=["']gallery["']/.test(deck) && !deck.includes("Sprite library"), "pixel-deck.html 还留着模板的 Sprite library / gallery 参考页");
  check(!deck.includes("Deck title") && !deck.includes("One idea per slide, said in the title"), "pixel-deck.html 还是未改的模板");
  check(!deck.includes("fonts.googleapis.com"), "pixel-deck.html 仍在加载 Google Fonts；请把三个字体变量改为同一套系统字体栈并删除字体 link");
  check(!/https?:\/\/[^"']+\.(?:js|css)\b/i.test(deck), "pixel-deck.html 引用了外部 JS/CSS，不是一个可离线打开的 HTML");
}

if (failures.length) finish();

// Run pixel-deck's own audit + screenshots. The sub-skill is copied afresh by
// refresh-pixel-deck.mjs before every invocation; never edit these files.
let shotsOk = false;
if (noShoot) {
  warnings.push("--no-shoot：没有运行 pixel-deck 的截图与版面检查");
} else {
  const shoot = join(SKILL_DIR, "sub-skills/pixel-deck/scripts/shoot.mjs");
  const out = join(runDir, "shots");
  const r = spawnSync(process.execPath, [shoot, join(runDir, "pixel-deck.html"), "--out", out], { cwd: runDir, encoding: "utf8", timeout: 600000, maxBuffer: 16 << 20 });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) fail(`pixel-deck shoot.mjs 未通过（退出码 ${r.status}）；版面检查或截图有缺失`);
  else {
    shotsOk = true;
    const pngs = existsSync(out) ? readdirSync(out).filter((n) => /^slide-\d+\.png$/.test(n)).length : 0;
    check(pngs === slideCount, `截图数 ${pngs} 与幻灯片数 ${slideCount} 不一致`);
    check(existsSync(join(out, "deck.pdf")), "shots/deck.pdf 没有生成");
    check(pngs > 0, "没有生成任何 slide-NN.png");
  }
}

if (manifest && !failures.length) {
  manifest.status = "ok";
  manifest.validation = {
    report: "ok",
    deck: shotsOk ? "ok" : "structural-only",
    slideCount,
    checkedAt: new Date().toISOString(),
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
  console.log(`\n校验通过：简报、长文 HTML 的 7 步顺序、术语地图链接、pixel-deck 的 ${slideCount} 张幻灯片${shotsOk ? "、版面检查、PNG 与 PDF" : ""} 都齐了。`);
}
