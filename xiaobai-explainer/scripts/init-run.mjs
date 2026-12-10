#!/usr/bin/env node
// Create the output skeleton for one xiaobai-explainer run and write its manifest.
//
// Usage: node init-run.mjs --topic "<topic>" [--slug <slug>] [--corpus <dir>] [--parent <dir>] [--language zh-CN|en]
//
// The layout of a run is decided here, once, so the three branch prompts and
// build-index.mjs never have to agree on it by hand.
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// The order the branches are run in, and the order the index page lists them.
const BRANCHES = ["pixel-deck", "archify", "visual-explainer"];
const LABELS = {
  zh: { archify: "一页式讲解", "pixel-deck": "动画幻灯片", "visual-explainer": "图解页面" },
  en: { archify: "One-page explainer", "pixel-deck": "Animated slides", "visual-explainer": "Figure-led page" },
};

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

const topic = flag("--topic");
if (!topic) {
  console.error('usage: node init-run.mjs --topic "<topic>" [--slug <slug>] [--corpus <dir>] [--parent <dir>] [--language zh-CN|en]');
  process.exit(2);
}

const language = flag("--language") ?? "zh-CN";
const labels = LABELS[language.toLowerCase().startsWith("zh") ? "zh" : "en"];

const slug = flag("--slug") ?? slugify(topic);
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  fail(`--slug must be lowercase letters, digits and single hyphens, for example tcp-handshake (got "${slug}"). Pass --slug when the topic has no latin words.`);
}

// The repository or folder being explained, when there is one. It is recorded so the
// brief, the branch prompts and the index page can all name it.
let corpus = null;
if (flag("--corpus") !== undefined) {
  corpus = resolve(flag("--corpus"));
  if (!existsSync(corpus) || !statSync(corpus).isDirectory()) fail(`--corpus is not a directory: ${corpus}`);
}

const parent = resolve(flag("--parent") ?? "xiaobai-explainer");
const out = join(parent, `${slug}-${stamp(new Date())}`);
for (const branch of BRANCHES) mkdirSync(join(out, branch), { recursive: true });

const manifest = {
  skill: "xiaobai-explainer",
  slug,
  topic,
  language,
  createdAt: new Date().toISOString(),
  corpus,
  conclusion: "",
  branches: BRANCHES.map((id) => ({
    id,
    title: labels[id],
    file: `${slug}-${id}.html`,
    // Every branch also explains the terms its artifact uses, in a second page of its own.
    termsFile: `${slug}-${id}-terms.html`,
    status: "pending",
    summary: "",
    termsSummary: "",
    verified: "",
    missing: "",
    extras: [],
  })),
};
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(out);

function slugify(text) {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return words.slice(0, 4).join("-");
}

// Local time, so the folder name reads the same as the user's clock.
function stamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function fail(message) {
  console.error(message);
  process.exit(2);
}
