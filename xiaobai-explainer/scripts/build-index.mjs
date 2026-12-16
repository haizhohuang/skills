#!/usr/bin/env node
// Verify the outputs named in manifest.json and write the index.html hub.
//
// Usage: node build-index.mjs <run-dir>
//
// A run explains a topic through one or more features. Every feature the user asked for must
// end in two HTML files: its deck and its term deck. Each must exist, not be a stub and be a
// real document. A feature that failed or was never run counts the same as one whose files
// are missing: the run has not produced what was asked for. When the manifest names an
// inventory (the directories, tools and documented features of a repository), every name in
// it must belong to a feature, so nothing in the repository is silently left out. The index is
// written in every case, so a partial run still has an honest entry page that says what is
// missing and why. The question-and-answer deck that closes the run is held to the same
// standard for its one HTML file. No report page may show a code location such as
// "source/encoder/entropy.cpp:2880" or "第 123 行": the brief keeps those for checking, and a
// reader cannot open the repository from a slide.
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const TEXT = {
  zh: {
    title: "像素风讲解",
    status: { ok: "已生成", problem: "有问题", failed: "未生成", skipped: "未要求", pending: "未运行" },
    use: "要讲给别人听时，用这一套。方向键翻页。",
    qaTitle: "常见问答",
    qaUse: "想快速找到常见问题的答案时，看这一套：十个常见问题，每个问题配几张回答，并指向讲得更深的那套幻灯片。",
    open: "打开",
    termsLink: "术语幻灯片",
    summary: "内容",
    termsSummary: "术语幻灯片",
    verified: "验证",
    missing: "没做到的",
    covers: "覆盖范围",
    none: "无",
    notVerified: "未验证",
    meta: (m) => `生成于 ${new Date(m.createdAt).toLocaleString("zh-CN")} · 语料：${m.corpus ?? "无（按主题调研）"}`,
    footer: "由 xiaobai-explainer 汇总 · pixel-deck",
    toc: ["功能", "状态", "幻灯片", "术语幻灯片", "覆盖范围"],
    details: "每一项的细节",
    runProblems: "整个运行的问题",
    missingFile: "文件不存在",
    tooSmall: (n) => `文件只有 ${n} 字节，疑似空壳`,
    notHtml: "文件不是完整的 HTML 文档（缺少 <html> 或 <body>）",
    codeLocation: (n, example) => `页面上有 ${n} 处代码位置标注，例如「${example}」；报告里不写文件名和行号`,
    noTermsFile: "清单里没有登记术语幻灯片的文件名",
    noQaFile: "清单里没有登记问答幻灯片的文件名",
    mainPrefix: "主产物：",
    termsPrefix: "术语幻灯片：",
    notRun: "这一项没有运行，没有生成 HTML",
    failedHtml: "这一项失败了，没有生成 HTML",
    extraMissing: "附加文件不存在",
    noFeatures: "清单里没有登记任何功能：先把仓库的功能逐个登记进来（init-run.mjs --feature），再制作",
    noCovers: "没有登记覆盖范围（covers）：写明它解释仓库里的哪些目录、工具或头文件",
    uncovered: (n) => `清单里的 ${n} 没有归到任何功能`,
    uncoveredSkipped: (n) => `清单里的 ${n} 只归到「未要求」的功能`,
  },
  en: {
    title: "Pixel-art explainer",
    status: { ok: "Ready", problem: "Problem", failed: "Not produced", skipped: "Not requested", pending: "Never run" },
    use: "Present with this deck; arrow keys move between slides.",
    qaTitle: "Common questions",
    qaUse: "To find an answer quickly, start here: ten common questions, each answered over a few slides that point to the deck explaining it in depth.",
    open: "Open",
    termsLink: "Term deck",
    summary: "What it holds",
    termsSummary: "Term deck",
    verified: "How it was checked",
    missing: "Not done",
    covers: "Covers",
    none: "none",
    notVerified: "not verified",
    meta: (m) => `Created ${new Date(m.createdAt).toLocaleString("en")} · corpus: ${m.corpus ?? "none (researched from the topic)"}`,
    footer: "Assembled by xiaobai-explainer · pixel-deck",
    toc: ["Feature", "Status", "Deck", "Term deck", "Covers"],
    details: "Details of each item",
    runProblems: "Problems of the whole run",
    missingFile: "the file does not exist",
    tooSmall: (n) => `the file is only ${n} bytes`,
    notHtml: "the file is not a complete HTML document (<html> or <body> is missing)",
    codeLocation: (n, example) => `the page shows ${n} code location(s), for example "${example}"; reports carry no file names or line numbers`,
    noTermsFile: "the manifest names no term deck file",
    noQaFile: "the manifest names no Q&A deck file",
    mainPrefix: "deck: ",
    termsPrefix: "term deck: ",
    notRun: "this item was never run, so it produced no HTML",
    failedHtml: "this item failed, so it produced no HTML",
    extraMissing: "a linked extra file does not exist",
    noFeatures: "no feature is registered: register every feature of the repository first (init-run.mjs --feature), then build",
    noCovers: "no coverage recorded (covers): name the directories, tools or headers it explains",
    uncovered: (n) => `${n} from the inventory belongs to no feature`,
    uncoveredSkipped: (n) => `${n} from the inventory belongs only to a feature that was not requested`,
  },
};

const dir = resolve(process.argv[2] ?? ".");
// Code locations a report page must not show, such as "source/encoder/entropy.cpp:2880" or "第 123 行".
const CODE_LOCATION = /[A-Za-z0-9_./\\-]+\.(?:cpp|cc|c|h|hpp|hh|txt|rst|md|sh|py|mjs|js|cmake|json|java|rs|go|ts|yaml|yml)\s*(?::\d+|：\d+)|第\s*\d+\s*行/g;
const manifestPath = join(dir, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`no manifest.json in ${dir}`);
  process.exit(2);
}
const m = JSON.parse(readFileSync(manifestPath, "utf8"));
const T = TEXT[(m.language ?? "zh-CN").toLowerCase().startsWith("zh") ? "zh" : "en"];
const features = m.features ?? [];
const inventory = m.inventory ?? [];

let failed = false;
const runProblems = [];
const cards = [];
for (const f of features) {
  const problems = [];
  const main = { ok: false, size: 0 };
  const terms = { ok: false, size: 0 };
  if (f.status === "ok") {
    Object.assign(main, checkHtml(f.file));
    if (f.termsFile) Object.assign(terms, checkHtml(f.termsFile));
    else terms.problems = [T.noTermsFile];
    problems.push(...main.problems.map((text) => T.mainPrefix + text), ...(terms.problems ?? []).map((text) => T.termsPrefix + text));
    if (inventory.length && !(f.covers ?? []).length) problems.push(T.noCovers);
    if (problems.length) failed = true;
  } else if (f.status === "pending") {
    problems.push(T.notRun);
    failed = true;
  } else if (f.status !== "skipped" && f.status !== "failed") {
    problems.push(T.notRun);
    failed = true;
  } else if (f.status === "failed") {
    failed = true;
  }
  const extras = (f.extras ?? []).map((extra) => {
    const path = join(dir, extra.file);
    const present = existsSync(path);
    if (!present) console.error(`${f.id}: ${T.extraMissing}: ${extra.file}`);
    return { label: extra.label, file: extra.file, present, size: present ? statSync(path).size : 0 };
  });
  cards.push({ ...f, main, terms, problems, extras });
}

// The question-and-answer deck closes the run. It has one HTML file and no term deck, and it
// is judged by the same rule: present, not a stub, a real document.
if (m.qa) {
  const q = m.qa;
  const problems = [];
  const main = { ok: false, size: 0 };
  const terms = { ok: false, size: 0 };
  if (q.status === "ok") {
    if (!q.file) problems.push(T.noQaFile);
    else {
      Object.assign(main, checkHtml(q.file));
      problems.push(...main.problems.map((text) => T.mainPrefix + text));
    }
    if (problems.length) failed = true;
  } else if (q.status === "pending" || (q.status !== "skipped" && q.status !== "failed")) {
    problems.push(T.notRun);
    failed = true;
  } else if (q.status === "failed") {
    failed = true;
  }
  const extras = (q.extras ?? []).map((extra) => {
    const path = join(dir, extra.file);
    const present = existsSync(path);
    if (!present) console.error(`${q.id}: ${T.extraMissing}: ${extra.file}`);
    return { label: extra.label, file: extra.file, present, size: present ? statSync(path).size : 0 };
  });
  cards.push({ ...q, kind: "qa", title: T.qaTitle, covers: [], main, terms, problems, extras });
}

// Nothing from the inventory may fall between two features. A name that only belongs to a
// feature the user did not ask for is reported, but is not a failure.
if (m.corpus && !features.length) { runProblems.push(T.noFeatures); failed = true; }
if (inventory.length) {
  const owners = (name) => features.filter((f) => (f.covers ?? []).includes(name));
  for (const name of inventory) {
    const found = owners(name);
    if (!found.length) { runProblems.push(T.uncovered(name)); failed = true; }
    else if (found.every((f) => f.status === "skipped")) runProblems.push(T.uncoveredSkipped(name));
  }
}

// One required HTML file: it exists, is not a stub, is a real document and shows no code
// location in its visible text.
function checkHtml(name) {
  const path = join(dir, name);
  const problems = [];
  let size = 0;
  if (!existsSync(path)) problems.push(T.missingFile);
  else {
    size = statSync(path).size;
    if (size < 1024) problems.push(T.tooSmall(size));
    else if (!looksLikeHtml(path)) problems.push(T.notHtml);
    else {
      const located = codeLocations(path);
      if (located.length) problems.push(T.codeLocation(located.length, located[0]));
    }
  }
  return { ok: problems.length === 0, size, problems };
}

// Code locations in the text a reader sees. Scripts and styles are left out: the scenes may
// legitimately name files, and the reader never sees that code.
function codeLocations(file) {
  const text = readFileSync(file, "utf8")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return [...new Set((text.match(CODE_LOCATION) || []).map((s) => s.trim()))];
}

writeFileSync(join(dir, "index.html"), render(m, cards, runProblems));
console.log(`index: ${join(dir, "index.html")}`);
const width = Math.max(10, ...cards.map((c) => c.id.length)) + 2;
for (const c of cards) {
  if (c.kind === "qa") {
    const state = c.status === "ok" && c.problems.length ? "problem" : c.status;
    const note = c.problems.length ? `MISSING HTML: ${c.problems.join("; ")}`
      : c.status === "ok" ? `${T.mainPrefix}${human(c.main.size)}`
      : c.status === "failed" ? (c.missing || T.failedHtml) : (c.missing || T.status[c.status] || c.status);
    console.log(`  ${c.id.padEnd(width)} ${String(state).padEnd(8)} ${note}`);
    continue;
  }
  // The printed state is the judged one: an item marked ok with a problem is not "ok".
  const state = c.status === "ok" && c.problems.length ? "problem" : c.status;
  const note = c.problems.length ? `MISSING HTML: ${c.problems.join("; ")}`
    : c.status === "ok" ? `${T.mainPrefix}${human(c.main.size)} · ${T.termsPrefix}${human(c.terms.size)}`
    : c.status === "failed" ? (c.missing || T.failedHtml) : (c.missing || T.status[c.status] || c.status);
  console.log(`  ${c.id.padEnd(width)} ${String(state).padEnd(8)} ${note}`);
}
for (const p of runProblems) console.log(`  RUN ${p}`);
process.exit(failed ? 1 : 0);

// A real page opens as a document and has a body. The body is searched well past the
// head because a page may carry large inline styles or scripts there.
function looksLikeHtml(file) {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(2 * 1024 * 1024);
    const read = readSync(fd, buffer, 0, buffer.length, 0);
    const text = buffer.subarray(0, read).toString("utf8").toLowerCase();
    const head = text.slice(0, 4096);
    return (head.includes("<html") || head.includes("<!doctype html")) && text.includes("<body");
  } finally {
    closeSync(fd);
  }
}

function human(bytes) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
}

function esc(text) {
  return String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function render(m, cards, runProblems) {
  // An item marked ok whose file failed verification must not read as "ready".
  const state = (c) => (c.status === "ok" && c.problems.length ? "problem" : c.status);
  const statusLabel = (c) => T.status[state(c)] ?? esc(c.status);
  const covers = (c) => (c.covers ?? []).map(esc).join("、") || `<span class="none">${T.none}</span>`;
  // Each file gets its own link, so a missing term deck does not hide a finished deck.
  const link = (c, file, ok, label, size) => (ok ? `<a class="main" href="${esc(file)}">${label} · ${human(size)}</a>` : `<span class="none">—</span>`);
  const dash = `<span class="none">—</span>`;
  const tocRow = (c, i) => `<tr class="${esc(state(c))}">
      <td class="num">${i + 1}</td><td>${esc(c.title)}</td><td><span class="status ${esc(state(c))}">${statusLabel(c)}</span></td>
      <td>${link(c, c.file, c.main.ok, T.open, c.main.size)}</td><td>${c.kind === "qa" ? dash : link(c, c.termsFile, c.terms.ok, T.open, c.terms.size)}</td><td class="covers">${c.kind === "qa" ? dash : covers(c)}</td></tr>`;
  const card = (c, i) => {
    const main = link(c, c.file, c.main.ok, T.open, c.main.size);
    const terms = c.kind === "qa" ? "" : link(c, c.termsFile, c.terms.ok, T.termsLink, c.terms.size);
    const extras = c.extras.map((x) => (x.present ? `<a href="${esc(x.file)}">${esc(x.label)} · ${human(x.size)}</a>` : `<s>${esc(x.label)}</s>`)).join(" ");
    const missing = c.problems.length ? c.problems.map(esc).join("；") : esc(c.missing || "");
    const none = `<span class="none">${T.none}</span>`;
    // A failed item has no content or verification to speak of; its reason is the point.
    // An item the user did not ask for has nothing to report at all.
    const rows = c.status === "skipped" ? "" : c.status === "failed"
      ? `<dt>${T.missing}</dt><dd>${esc(c.missing || "") || none}</dd>`
      : `<dt>${T.summary}</dt><dd>${esc(c.summary || "") || none}</dd>
         ${c.kind === "qa" ? "" : `<dt>${T.termsSummary}</dt><dd>${esc(c.termsSummary || "") || none}</dd>`}
         <dt>${T.verified}</dt><dd>${esc(c.verified || "") || `<span class="none">${T.notVerified}</span>`}</dd>
         <dt>${T.missing}</dt><dd>${missing || none}</dd>`;
    return `<details class="card ${esc(state(c))}">
      <summary><span class="num">${i + 1}</span>${esc(c.title)}<span class="status ${esc(state(c))}">${statusLabel(c)}</span></summary>
      <p class="use">${esc(c.kind === "qa" ? T.qaUse : T.use)}</p>
      <dl>
        ${rows}
        ${c.kind === "qa" ? "" : `<dt>${T.covers}</dt><dd>${covers(c)}</dd>`}
      </dl>
      <p class="links">${main}${main && terms ? " " : ""}${terms}${extras.length && (main || terms) ? " " : ""}${extras}</p>
    </details>`;
  };
  const problems = runProblems.length ? `<section class="problems"><h2>${esc(T.runProblems)}</h2><ul>${runProblems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></section>` : "";
  return `<!DOCTYPE html>
<html lang="${esc((m.language ?? "zh-CN").toLowerCase().startsWith("zh") ? "zh-CN" : "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(m.topic)} · ${esc(T.title)}</title>
<style>
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1f2328;--muted:#5b6470;--line:#d9d6cd;--ok:#1f7a4d;--bad:#a3271f;--pend:#8a6d1f}
@media (prefers-color-scheme:dark){:root{--bg:#16181c;--card:#1f2328;--ink:#e6e6e3;--muted:#9aa3ad;--line:#3a4047}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",Segoe UI,Roboto,sans-serif}
main{max-width:1100px;margin:0 auto;padding:40px 20px 60px}
h1{font-size:30px;line-height:1.3;margin:0 0 10px}
.lead{font-size:19px;margin:0 0 6px}
.meta{color:var(--muted);font-size:14px;margin:0 0 28px}
table{width:100%;border-collapse:collapse;font-size:15px;background:var(--card);border:1px solid var(--line);border-radius:10px}
th,td{padding:10px 12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
th{color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:0}
td.covers{color:var(--muted);font-size:14px;min-width:180px}
h2{font-size:20px;margin:30px 0 10px}
details.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 20px;margin:0 0 10px}
summary{display:flex;align-items:center;gap:10px;font-size:19px;font-weight:600;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
.num{display:inline-grid;place-items:center;min-width:26px;height:26px;padding:0 6px;border-radius:999px;background:var(--ink);color:var(--bg);font-size:14px}
.status{margin-left:auto;font-size:13px;padding:2px 10px;border-radius:999px;border:1px solid var(--line);white-space:nowrap;font-weight:400}
.status.ok{color:var(--ok);border-color:var(--ok)}
.status.failed,.status.problem{color:var(--bad);border-color:var(--bad)}
.status.pending,.status.skipped{color:var(--pend);border-color:var(--pend)}
.use{color:var(--muted);margin:10px 0 8px}
dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:15px}
dt{color:var(--muted)}
dd{margin:0}
.none{color:var(--muted)}
.links{margin:14px 0 4px;display:flex;flex-wrap:wrap;gap:8px 14px;font-size:15px}
a{color:inherit}
.main{font-weight:600}
.problems{background:var(--card);border:1px solid var(--bad);border-radius:10px;padding:12px 20px;margin:0 0 20px}
.problems h2{margin:0 0 8px;color:var(--bad);font-size:17px}
.problems ul{margin:0;padding-left:20px}
footer{color:var(--muted);font-size:13px;margin-top:28px}
</style>
</head>
<body>
<main>
<h1>${esc(m.topic)}</h1>
<p class="lead">${esc(m.conclusion || "")}</p>
<p class="meta">${esc(T.meta(m))}</p>
${problems}
<table>
<thead><tr>${T.toc.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
<tbody>
${cards.map(tocRow).join("\n")}
</tbody>
</table>
<h2>${esc(T.details)}</h2>
${cards.map(card).join("\n")}
<footer>${esc(T.footer)}</footer>
</main>
</body>
</html>
`;
}
