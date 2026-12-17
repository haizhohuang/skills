#!/usr/bin/env node
// Scaffold one xiaobai-explainer single-track run from the offline templates.
// Run refresh-pixel-deck.mjs first. The mode decides which HTML template is
// copied and that run has exactly one report + one pixel-deck animation:
//   feature-map -> feature-map.html + feature-map-pixel-deck.html
//   deep-dive   -> deep-dive.html   + deep-dive-pixel-deck.html
//
// Usage:
//   node init-run.mjs --slug x265 --topic "一个主题" --mode feature-map [--corpus /abs/path]
//   node init-run.mjs --slug x265 --topic "一个主题" --mode deep-dive --feature "码率控制" [--corpus /abs/path]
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
    console.log('usage: node init-run.mjs --slug <slug> --topic "<主题>" --mode <feature-map|deep-dive> [--feature "<功能点>"] [--corpus <路径>]');
    process.exit(slug && topic ? 0 : 2);
  }
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(slug)) throw new Error("--slug 只能是小写英文、数字和连字符，最长 48 个字符");
  let corpus = null;
  if (corpusArg) {
    corpus = realpathSync(resolve(corpusArg));
    statSync(corpus);
  }

  const modeArg = valueOf("--mode");
  const featureArg = valueOf("--feature");
  const mode = modeArg || (featureArg ? "deep-dive" : "feature-map");
  if (!["feature-map", "deep-dive"].includes(mode)) throw new Error("--mode 只能是 feature-map 或 deep-dive");
  const feature = featureArg ? featureArg.trim() : "";
  if (mode === "deep-dive" && !feature) throw new Error("deep-dive 模式必须用 --feature 指定用户点名的功能点");
  if (mode === "feature-map" && feature) throw new Error("feature-map 模式没有用户指定的功能点，不应传 --feature");

  const lock = JSON.parse(readFileSync(join(SKILL_DIR, "sub-skills/sources.lock.json"), "utf8"))["pixel-deck"];
  if (!lock?.commit) throw new Error("没有已验证的 pixel-deck 锁定记录；请先运行 refresh-pixel-deck.mjs");
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const runsRoot = process.env.XIAOBAI_RUN_ROOT ? resolve(process.env.XIAOBAI_RUN_ROOT) : join(process.cwd(), "xiaobai-explainer-runs");
  const runDir = join(runsRoot, `${slug}-${stamp}`);
  if (existsSync(runDir)) throw new Error(`输出目录已存在：${runDir}`);

  const track = mode === "feature-map"
    ? { id: "feature-map", label: "功能方向篇", html: "feature-map.html", deck: "feature-map-pixel-deck.html", shots: "shots/feature-map" }
    : { id: "deep-dive", label: "深挖篇", html: "deep-dive.html", deck: "deep-dive-pixel-deck.html", shots: "shots/deep-dive" };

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
    "{{TRACK_ID}}": track.id,
    "{{TRACK_LABEL}}": track.label,
    "{{DECK_FILE}}": track.deck,
  };

  let reportVars;
  if (mode === "feature-map") {
    reportVars = {
      ...base,
      "{{TITLE}}": esc(`功能方向篇：${topic}`),
      "{{SUBTITLE}}": "先看这个仓库有哪些功能方向，再看它们怎样共享一套骨架、在哪里分叉。",
      "{{FEATURE_DIRECTIONS_NAV}}": '      <a href="#feature-directions"><b>▦</b><span>功能方向总览</span></a>',
    };
  } else {
    reportVars = {
      ...base,
      "{{TITLE}}": esc(`深挖篇：${topic} · ${feature}`),
      "{{SUBTITLE}}": esc(`只追「${feature}」这一条主线：从现象走到本质。`),
      "{{FEATURE_DIRECTIONS_NAV}}": "",
    };
  }

  let reportHtml = fillReport(reportVars);
  if (mode === "feature-map") {
    const hookMarker = "<!-- ============ hooks ============ -->";
    if (!reportHtml.includes(hookMarker)) throw new Error("report.html 中找不到 hooks 标记，无法插入功能方向总览");
    reportHtml = reportHtml.replace(hookMarker, `${featureDirectionsTpl}\n\n    ${hookMarker}`);
  }
  writeFileSync(join(runDir, track.html), reportHtml);

  let brief = briefTpl;
  const briefVars = {
    "{{TOPIC}}": esc(topic),
    "{{CORPUS}}": esc(corpus || "未提供语料，依据公开资料"),
    "{{MODE_LABEL}}": track.label,
    "{{MODE_ID}}": mode,
    "{{FEATURE}}": feature ? esc(feature) : "（未指定）",
  };
  for (const [key, value] of Object.entries(briefVars)) brief = brief.replaceAll(key, value);
  writeFileSync(join(runDir, "brief.md"), brief);

  copyFileSync(join(SKILL_DIR, "sub-skills/pixel-deck/template/deck.html"), join(runDir, track.deck));

  const manifest = {
    skill: "xiaobai-explainer",
    version: "3.0.0",
    slug,
    topic,
    corpus,
    language: "zh-CN",
    createdAt: now.toISOString(),
    status: "in_progress",
    mode,
    feature: feature || null,
    brief: "brief.md",
    track: {
      id: track.id,
      label: track.label,
      html: track.html,
      deck: track.deck,
      shots: track.shots,
      status: "in_progress",
    },
    pixelDeck: {
      repo: lock.repo,
      ref: lock.ref,
      commit: lock.commit,
      commitDate: lock.commitDate || null,
      verifiedAt: now.toISOString(),
    },
    validation: { report: "pending", deck: "pending" },
  };
  writeFileSync(join(runDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  console.log(`已创建单主线运行目录：${runDir}`);
  console.log(`模式：${track.label}（${mode}）${feature ? ` · 功能点：${feature}` : " · 未指定功能点"}`);
  console.log(`简报：${join(runDir, "brief.md")}`);
  console.log(`长文 HTML：${join(runDir, track.html)}`);
  console.log(`动画：${join(runDir, track.deck)}`);
  console.log("只需完成这一篇 HTML 和这一套 deck，并运行一次 shoot.mjs。");
  console.log(runDir);
} catch (error) {
  console.error(`创建运行目录失败：${error.message}`);
  process.exit(1);
}
