#!/usr/bin/env node
// Scaffold one xiaobai-explainer dual-track run from the offline templates.
// Run refresh-pixel-deck.mjs first; this script copies the currently verified
// pixel-deck template twice, once for each required track.
//
// Usage:
//   node init-run.mjs --slug x265 --topic "一个主题" [--corpus /abs/path]
// Output: prints the absolute run directory on the last line.

import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const valueOf = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  if (!v || v.startsWith("--")) throw new Error(`${name} 缺少值`);
  return v;
};

try {
  const slug = valueOf("--slug");
  const topic = valueOf("--topic");
  const corpusArg = valueOf("--corpus");
  if (!slug || !topic || args.includes("--help")) {
    console.log('usage: node init-run.mjs --slug <slug> --topic "<主题>" [--corpus <路径>]');
    process.exit(slug && topic ? 0 : 2);
  }
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(slug)) throw new Error("--slug 只能是小写英文、数字和连字符，最长 48 个字符");
  let corpus = null;
  if (corpusArg) {
    corpus = realpathSync(resolve(corpusArg));
    statSync(corpus);
  }

  const lock = JSON.parse(readFileSync(join(SKILL_DIR, "sub-skills/sources.lock.json"), "utf8"))["pixel-deck"];
  if (!lock?.commit) throw new Error("没有已验证的 pixel-deck 锁定记录；请先运行 refresh-pixel-deck.mjs");
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const runsRoot = process.env.XIAOBAI_RUN_ROOT ? resolve(process.env.XIAOBAI_RUN_ROOT) : join(process.cwd(), "xiaobai-explainer-runs");
  const runDir = join(runsRoot, `${slug}-${stamp}`);
  if (existsSync(runDir)) throw new Error(`输出目录已存在：${runDir}`);

  mkdirSync(runDir, { recursive: true });
  const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const date = now.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const reportTpl = readFileSync(join(SKILL_DIR, "templates/report.html"), "utf8");
  const briefTpl = readFileSync(join(SKILL_DIR, "templates/brief.md"), "utf8");
  const featureDirectionsTpl = readFileSync(join(SKILL_DIR, "templates/feature-directions.html"), "utf8");

  const fillReport = (vars) => {
    let html = reportTpl;
    for (const [key, value] of Object.entries(vars)) html = html.replaceAll(key, value);
    return html;
  };
  const base = {
    "{{TOPIC}}": esc(topic),
    "{{SLUG}}": esc(slug),
    "{{DATE}}": date,
    "{{CORPUS}}": esc(corpus || "未提供语料，依据公开资料"),
  };

  const featureVars = {
    ...base,
    "{{TRACK_ID}}": "feature-map",
    "{{TRACK_LABEL}}": "功能方向篇",
    "{{TITLE}}": esc(`功能方向篇：${topic}`),
    "{{SUBTITLE}}": "先看这个仓库有哪些功能方向，再看它们怎样共享一套骨架、在哪里分叉。",
    "{{DECK_FILE}}": "feature-map-pixel-deck.html",
    "{{SIBLING_FILE}}": "deep-dive.html",
    "{{SIBLING_LABEL}}": "第二篇：深挖篇",
    "{{FEATURE_DIRECTIONS_NAV}}": '      <a href="#feature-directions"><b>▦</b><span>功能方向总览</span></a>',
  };
  const deepVars = {
    ...base,
    "{{TRACK_ID}}": "deep-dive",
    "{{TRACK_LABEL}}": "深挖篇",
    "{{TITLE}}": esc(topic),
    "{{SUBTITLE}}": "从一个功能方向里收窄到一条主线：把复杂机制讲成一条能走通的路。",
    "{{DECK_FILE}}": "deep-dive-pixel-deck.html",
    "{{SIBLING_FILE}}": "feature-map.html",
    "{{SIBLING_LABEL}}": "第一篇：功能方向篇",
    "{{FEATURE_DIRECTIONS_NAV}}": "",
  };

  let featureHtml = fillReport(featureVars);
  const hookMarker = "<!-- ============ hooks ============ -->";
  if (!featureHtml.includes(hookMarker)) throw new Error("report.html 中找不到 hooks 标记，无法插入功能方向总览");
  featureHtml = featureHtml.replace(hookMarker, `${featureDirectionsTpl}\n\n    ${hookMarker}`);
  writeFileSync(join(runDir, "feature-map.html"), featureHtml);
  writeFileSync(join(runDir, "deep-dive.html"), fillReport(deepVars));

  let brief = briefTpl;
  for (const [key, value] of Object.entries({ "{{TOPIC}}": esc(topic), "{{CORPUS}}": esc(corpus || "未提供语料，依据公开资料") })) brief = brief.replaceAll(key, value);
  writeFileSync(join(runDir, "brief.md"), brief);

  const deckTemplate = join(SKILL_DIR, "sub-skills/pixel-deck/template/deck.html");
  copyFileSync(deckTemplate, join(runDir, "feature-map-pixel-deck.html"));
  copyFileSync(deckTemplate, join(runDir, "deep-dive-pixel-deck.html"));

  const manifest = {
    skill: "xiaobai-explainer",
    version: "2.1.0",
    slug,
    topic,
    corpus,
    language: "zh-CN",
    createdAt: now.toISOString(),
    status: "in_progress",
    brief: "brief.md",
    tracks: {
      featureMap: {
        label: "功能方向篇",
        html: "feature-map.html",
        deck: "feature-map-pixel-deck.html",
        shots: "shots/feature-map/",
        status: "in_progress",
      },
      deepDive: {
        label: "深挖篇",
        html: "deep-dive.html",
        deck: "deep-dive-pixel-deck.html",
        shots: "shots/deep-dive/",
        status: "in_progress",
      },
    },
    pixelDeck: {
      repo: lock.repo,
      ref: lock.ref,
      commit: lock.commit,
      commitDate: lock.commitDate || null,
      verifiedAt: now.toISOString(),
    },
    validation: { featureMap: "pending", deepDive: "pending" },
  };
  writeFileSync(join(runDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`已创建双主线运行目录：${runDir}`);
  console.log(`共用简报：${join(runDir, "brief.md")}`);
  console.log(`第一篇 功能方向篇：${join(runDir, "feature-map.html")}`);
  console.log(`  动画：${join(runDir, "feature-map-pixel-deck.html")}`);
  console.log(`第二篇 深挖篇：${join(runDir, "deep-dive.html")}`);
  console.log(`  动画：${join(runDir, "deep-dive-pixel-deck.html")}`);
  console.log("两篇的 HTML 和 deck 都必须完成并各跑一次 shoot.mjs。");
  console.log(runDir);
} catch (error) {
  console.error(`创建运行目录失败：${error.message}`);
  process.exit(1);
}
