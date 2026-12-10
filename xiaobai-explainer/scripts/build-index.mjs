#!/usr/bin/env node
// Verify the branch outputs named in manifest.json and write the index.html hub.
//
// Usage: node build-index.mjs <run-dir>
//
// Every branch except one the user did not ask for must end in two HTML files: its artifact
// and its term report. Each must exist, not be a stub and be a real document. A branch that
// failed or was never run counts the same as one whose files are missing: the run has not
// produced what was asked for. The index is written in every case, so a partial run still has
// an honest entry page that says which branch is missing and why.
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const TEXT = {
  zh: {
    title: "三合一讲解",
    status: { ok: "已生成", problem: "有问题", failed: "未生成", skipped: "未要求", pending: "未运行" },
    use: {
      archify: "想弄清结论和理由时，读这一页。",
      "pixel-deck": "要讲给别人听时，用这一套。方向键翻页；字体从 Google Fonts 加载，离线时回退为系统字体。",
      "visual-explainer": "想用眼睛扫一遍就懂时，看这一页：每张图讲一个论点，文字只作说明。字体从 Google Fonts 加载，离线时回退为系统字体。",
    },
    open: "打开",
    terms: "概念报告",
    termsLink: "概念报告",
    summary: "内容",
    termsSummary: "概念报告",
    verified: "验证",
    missing: "没做到的",
    none: "无",
    notVerified: "未验证",
    meta: (m) => `生成于 ${new Date(m.createdAt).toLocaleString("zh-CN")} · 语料：${m.corpus ?? "无（按主题调研）"}`,
    footer: "由 xiaobai-explainer 汇总 · archify · pixel-deck · visual-explainer",
    missingFile: "文件不存在",
    tooSmall: (n) => `文件只有 ${n} 字节，疑似空壳`,
    notHtml: "文件不是完整的 HTML 文档（缺少 <html> 或 <body>）",
    noTermsFile: "清单里没有登记概念报告的文件名",
    mainPrefix: "主产物：",
    termsPrefix: "概念报告：",
    notRun: "这一路没有运行，没有生成 HTML",
    failedHtml: "这一路失败了，没有生成 HTML",
    extraMissing: "附加文件不存在",
  },
  en: {
    title: "Three explanations",
    status: { ok: "Ready", problem: "Problem", failed: "Not produced", skipped: "Not requested", pending: "Never run" },
    use: {
      archify: "Read this page for the conclusion and the reasoning.",
      "pixel-deck": "Present with this deck; arrow keys move between slides. Fonts load from Google Fonts and fall back to system fonts offline.",
      "visual-explainer": "To take it in at a glance, read this page: each figure carries one claim and the words only label it. Fonts load from Google Fonts and fall back to system fonts offline.",
    },
    open: "Open",
    terms: "Term report",
    termsLink: "Term report",
    summary: "What it holds",
    termsSummary: "Term report",
    verified: "How it was checked",
    missing: "Not done",
    none: "none",
    notVerified: "not verified",
    meta: (m) => `Created ${new Date(m.createdAt).toLocaleString("en")} · corpus: ${m.corpus ?? "none (researched from the topic)"}`,
    footer: "Assembled by xiaobai-explainer · archify · pixel-deck · visual-explainer",
    missingFile: "the file does not exist",
    tooSmall: (n) => `the file is only ${n} bytes`,
    notHtml: "the file is not a complete HTML document (<html> or <body> is missing)",
    noTermsFile: "the manifest names no term report file",
    mainPrefix: "artifact: ",
    termsPrefix: "term report: ",
    notRun: "this branch was never run, so it produced no HTML",
    failedHtml: "this branch failed, so it produced no HTML",
    extraMissing: "a linked extra file does not exist",
  },
};

const dir = resolve(process.argv[2] ?? ".");
const manifestPath = join(dir, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`no manifest.json in ${dir}`);
  process.exit(2);
}
const m = JSON.parse(readFileSync(manifestPath, "utf8"));
const T = TEXT[(m.language ?? "zh-CN").toLowerCase().startsWith("zh") ? "zh" : "en"];

let failed = false;
const cards = [];
for (const b of m.branches ?? []) {
  const problems = [];
  const main = { ok: false, size: 0 };
  const terms = { ok: false, size: 0 };
  if (b.status === "ok") {
    Object.assign(main, checkHtml(b.file));
    if (b.termsFile) Object.assign(terms, checkHtml(b.termsFile));
    else terms.problems = [T.noTermsFile];
    problems.push(...main.problems.map((text) => T.mainPrefix + text), ...(terms.problems ?? []).map((text) => T.termsPrefix + text));
    if (problems.length) failed = true;
  } else if (b.status === "pending") {
    problems.push(T.notRun);
    failed = true;
  } else if (b.status !== "skipped" && b.status !== "failed") {
    problems.push(T.notRun);
    failed = true;
  } else if (b.status === "failed") {
    failed = true;
  }
  const extras = (b.extras ?? []).map((extra) => {
    const path = join(dir, extra.file);
    const present = existsSync(path);
    if (!present) console.error(`${b.id}: ${T.extraMissing}: ${extra.file}`);
    return { label: extra.label, file: extra.file, present, size: present ? statSync(path).size : 0 };
  });
  cards.push({ ...b, main, terms, problems, extras });
}

// One required HTML file: it exists, is not a stub and is a real document.
function checkHtml(name) {
  const path = join(dir, name);
  const problems = [];
  let size = 0;
  if (!existsSync(path)) problems.push(T.missingFile);
  else {
    size = statSync(path).size;
    if (size < 1024) problems.push(T.tooSmall(size));
    else if (!looksLikeHtml(path)) problems.push(T.notHtml);
  }
  return { ok: problems.length === 0, size, problems };
}

writeFileSync(join(dir, "index.html"), render(m, cards));
console.log(`index: ${join(dir, "index.html")}`);
const width = Math.max(10, ...cards.map((c) => c.id.length)) + 2;
for (const c of cards) {
  // The printed state is the judged one: a branch marked ok with a problem is not "ok".
  const state = c.status === "ok" && c.problems.length ? "problem" : c.status;
  const note = c.problems.length ? `MISSING HTML: ${c.problems.join("; ")}`
    : c.status === "ok" ? `${T.mainPrefix}${human(c.main.size)} · ${T.termsPrefix}${human(c.terms.size)}` : c.status === "failed" ? (c.missing || T.failedHtml) : (c.missing || T.status[c.status] || c.status);
  console.log(`  ${c.id.padEnd(width)} ${String(state).padEnd(8)} ${note}`);
}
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

function render(m, cards) {
  // A branch marked ok whose file failed verification must not read as "ready".
  const state = (c) => (c.status === "ok" && c.problems.length ? "problem" : c.status);
  const statusLabel = (c) => T.status[state(c)] ?? esc(c.status);
  const card = (c, i) => {
    // Each file gets its own link, so a missing term report does not hide a finished artifact.
    const main = c.main.ok ? `<a class="main" href="${esc(c.file)}">${T.open} · ${human(c.main.size)}</a>` : "";
    const terms = c.terms.ok ? `<a class="main" href="${esc(c.termsFile)}">${T.termsLink} · ${human(c.terms.size)}</a>` : "";
    const extras = c.extras.map((x) => (x.present ? `<a href="${esc(x.file)}">${esc(x.label)} · ${human(x.size)}</a>` : `<s>${esc(x.label)}</s>`)).join(" ");
    const missing = c.problems.length ? c.problems.map(esc).join("；") : esc(c.missing || "");
    const none = `<span class="none">${T.none}</span>`;
    // A failed branch has no content or verification to speak of; its reason is the point.
    // A branch the user did not ask for has nothing to report at all.
    const rows = c.status === "skipped" ? "" : c.status === "failed"
      ? `<dt>${T.missing}</dt><dd>${esc(c.missing || "") || none}</dd>`
      : `<dt>${T.summary}</dt><dd>${esc(c.summary || "") || none}</dd>
         <dt>${T.termsSummary}</dt><dd>${esc(c.termsSummary || "") || none}</dd>
         <dt>${T.verified}</dt><dd>${esc(c.verified || "") || `<span class="none">${T.notVerified}</span>`}</dd>
         <dt>${T.missing}</dt><dd>${missing || none}</dd>`;
    return `<section class="card ${esc(state(c))}">
      <h2><span class="num">${i + 1}</span>${esc(c.title)}<span class="status ${esc(state(c))}">${statusLabel(c)}</span></h2>
      <p class="use">${esc(T.use[c.id] ?? "")}</p>
      <dl>
        ${rows}
      </dl>
      <p class="links">${main}${terms}${extras.length && (main || terms) ? " " : ""}${extras}</p>
    </section>`;
  };
  return `<!DOCTYPE html>
<html lang="${esc((m.language ?? "zh-CN").toLowerCase().startsWith("zh") ? "zh-CN" : "en")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(m.topic)} · ${T.title}</title>
<style>
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1f2328;--muted:#5b6470;--line:#d9d6cd;--ok:#1f7a4d;--bad:#a3271f;--pend:#8a6d1f}
@media (prefers-color-scheme:dark){:root{--bg:#16181c;--card:#1f2328;--ink:#e6e6e3;--muted:#9aa3ad;--line:#3a4047}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",Segoe UI,Roboto,sans-serif}
main{max-width:1040px;margin:0 auto;padding:40px 20px 60px}
h1{font-size:30px;line-height:1.3;margin:0 0 10px}
.lead{font-size:19px;margin:0 0 6px}
.meta{color:var(--muted);font-size:14px;margin:0 0 28px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px 20px}
h2{display:flex;align-items:center;gap:10px;font-size:19px;margin:0 0 8px}
.num{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--ink);color:var(--bg);font-size:14px}
.status{margin-left:auto;font-size:13px;padding:2px 10px;border-radius:999px;border:1px solid var(--line);white-space:nowrap}
.status.ok{color:var(--ok);border-color:var(--ok)}
.status.failed{color:var(--bad);border-color:var(--bad)}
.status.pending{color:var(--pend);border-color:var(--pend)}
.use{color:var(--muted);margin:0 0 12px}
dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:15px}
dt{color:var(--muted)}
dd{margin:0}
.none{color:var(--muted)}
.links{margin:14px 0 0;display:flex;flex-wrap:wrap;gap:8px 14px;font-size:15px}
a{color:inherit}
.main{font-weight:600}
.status.problem{color:var(--bad);border-color:var(--bad)}
.status.skipped,.status.pending{color:var(--pend);border-color:var(--pend)}
footer{color:var(--muted);font-size:13px;margin-top:28px}
</style>
</head>
<body>
<main>
<h1>${esc(m.topic)}</h1>
<p class="lead">${esc(m.conclusion || "")}</p>
<p class="meta">${esc(T.meta(m))}</p>
<div class="grid">
${cards.map(card).join("\n")}
</div>
<footer>${esc(T.footer)}</footer>
</main>
</body>
</html>
`;
}
