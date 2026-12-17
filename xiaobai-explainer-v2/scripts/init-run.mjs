#!/usr/bin/env node
// Scaffold one xiaobai-explainer-v2 run from the offline templates.
// Run refresh-pixel-deck.mjs first; this script copies the currently verified
// pixel-deck template so the animation uses the same verified bytes.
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
  const runsRoot = process.env.XIAOBAI_V2_RUN_ROOT ? resolve(process.env.XIAOBAI_V2_RUN_ROOT) : join(process.cwd(), "xiaobai-explainer-v2-runs");
  const runDir = join(runsRoot, `${slug}-${stamp}`);
  if (existsSync(runDir)) throw new Error(`输出目录已存在：${runDir}`);

  mkdirSync(runDir, { recursive: true });
  const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const date = now.toLocaleDateString("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" });
  const vars = {
    "{{TITLE}}": esc(topic),
    "{{SUBTITLE}}": "把复杂机制讲成一条能走通的主线。先看简报，再跟着一条链走。",
    "{{TOPIC}}": esc(topic),
    "{{SLUG}}": esc(slug),
    "{{DATE}}": date,
    "{{CORPUS}}": esc(corpus || "未提供语料，依据公开资料"),
  };
  let report = readFileSync(join(SKILL_DIR, "templates/report.html"), "utf8");
  for (const [key, value] of Object.entries(vars)) report = report.replaceAll(key, value);
  writeFileSync(join(runDir, "index.html"), report);
  copyFileSync(join(SKILL_DIR, "templates/brief.md"), join(runDir, "brief.md"));
  copyFileSync(join(SKILL_DIR, "sub-skills/pixel-deck/template/deck.html"), join(runDir, "pixel-deck.html"));

  const manifest = {
    skill: "xiaobai-explainer-v2",
    version: "2.0.0",
    slug,
    topic,
    corpus,
    language: "zh-CN",
    createdAt: now.toISOString(),
    status: "in_progress",
    artifacts: { brief: "brief.md", report: "index.html", deck: "pixel-deck.html", shots: "shots/" },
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

  console.log(`已创建运行目录：${runDir}`);
  console.log(`简报：${join(runDir, "brief.md")}`);
  console.log(`长文 HTML：${join(runDir, "index.html")}`);
  console.log(`动画幻灯片：${join(runDir, "pixel-deck.html")}（随后用刚刷新过的 pixel-deck 编辑并运行 shoot.mjs）`);
  console.log(runDir);
} catch (error) {
  console.error(`创建运行目录失败：${error.message}`);
  process.exit(1);
}
