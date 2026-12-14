#!/usr/bin/env node
// Create the output skeleton for one xiaobai-explainer run, write its manifest, and
// register the features the run will explain.
//
// Start a run:
//   node init-run.mjs --topic "<topic>" [--slug <slug>] [--corpus <dir>] [--parent <dir>] [--language zh-CN|en]
// Register one feature in an existing run. Repeat in the order the features will be made:
//   node init-run.mjs --run <run-dir> --feature <id> "<title>" [--covers <name>[,<name>...]]
// Record the inventory that the features together must cover (directories, tools, headers,
// documented features of the repository):
//   node init-run.mjs --run <run-dir> --inventory "<name>[,<name>...]"
// Show what a run currently holds:
//   node init-run.mjs --run <run-dir>
//
// The layout of a run is decided here, once, so the prompts and build-index.mjs never have
// to agree on it by hand. A run explains one topic. Without a repository the topic is the
// only feature; with one, every feature of the repository gets its own pair of HTML files,
// so nothing in it is left unexplained. A question-and-answer deck closes the run.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const LABELS = { zh: "动画幻灯片", en: "Animated slides" };
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const opts = parse(process.argv.slice(2));
if (opts.help) usage(0);

// Register features or an inventory in an existing run.
if (opts.run) {
  const dir = resolve(opts.run);
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) fail(`no manifest.json in ${dir}`);
  const m = JSON.parse(readFileSync(manifestPath, "utf8"));
  m.features ??= [];
  m.inventory ??= [];

  for (const f of opts.features) {
    if (!ID.test(f.id)) fail(`feature id must be lowercase letters, digits and single hyphens, for example lossy-encode (got "${f.id}")`);
    if (!f.title.trim()) fail(`feature ${f.id} needs a title`);
    if (m.features.some((x) => x.id === f.id)) fail(`feature ${f.id} is already registered`);
    mkdirSync(join(dir, "features", f.id), { recursive: true });
    m.features.push(feature(m, f.id, f.title.trim(), f.covers));
    const added = m.features[m.features.length - 1];
    console.log(`feature ${added.id}: ${added.title}`);
    console.log(`  brief:   ${join(dir, added.brief)}`);
    console.log(`  deck:    ${join(dir, added.file)}`);
    console.log(`  terms:   ${join(dir, added.termsFile)}`);
  }
  if (opts.inventory) {
    m.inventory = [...new Set(opts.inventory)];
    console.log(`inventory: ${m.inventory.length} names`);
  }
  m.qa ??= qaRecord(m);
  mkdirSync(join(dir, m.qa.dir), { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(m, null, 2)}\n`);
  if (!opts.features.length && !opts.inventory) {
    console.log(`${m.features.length} feature(s) in ${dir}`);
    for (const f of m.features) console.log(`  ${f.id.padEnd(24)} ${f.status.padEnd(8)} ${f.title}`);
    console.log(`  ${m.qa.id.padEnd(24)} ${m.qa.status.padEnd(8)} ${m.qa.title}`);
  }
  if (m.inventory.length) {
    const covered = new Set(m.features.flatMap((f) => f.covers));
    const open = m.inventory.filter((name) => !covered.has(name));
    if (open.length) console.log(`not covered by any feature yet: ${open.join(", ")}`);
  }
  process.exit(0);
}

// Start a run.
if (!opts.topic) usage(2);
const language = opts.language ?? "zh-CN";
const lang = language.toLowerCase().startsWith("zh") ? "zh" : "en";
const slug = opts.slug ?? slugify(opts.topic);
if (!ID.test(slug)) {
  fail(`--slug must be lowercase letters, digits and single hyphens, for example tcp-handshake (got "${slug}"). Pass --slug when the topic has no latin words.`);
}

// The repository or folder being explained, when there is one. It is recorded so the briefs,
// the prompts and the index page can all name it.
let corpus = null;
if (opts.corpus !== undefined) {
  corpus = resolve(opts.corpus);
  if (!existsSync(corpus) || !statSync(corpus).isDirectory()) fail(`--corpus is not a directory: ${corpus}`);
}

const parent = resolve(opts.parent ?? "xiaobai-explainer");
const out = join(parent, `${slug}-${stamp(new Date())}`);
mkdirSync(out, { recursive: true });

const m = {
  skill: "xiaobai-explainer",
  slug,
  topic: opts.topic,
  language,
  createdAt: new Date().toISOString(),
  corpus,
  conclusion: "",
  // Names in the repository that the features together must cover. build-index.mjs checks
  // that every one of them belongs to at least one feature, so nothing is silently dropped.
  inventory: [],
  features: [],
  qa: null,
};
// Without a repository there is nothing to split: the topic is the one feature.
if (!corpus) {
  mkdirSync(join(out, "features", slug), { recursive: true });
  m.features.push(feature(m, slug, opts.topic, []));
}
m.qa = qaRecord(m, lang);
mkdirSync(join(out, m.qa.dir), { recursive: true });
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(m, null, 2)}\n`);
console.log(out);
if (corpus) {
  console.error(`repository given: list its features in brief.md, then register each with`);
  console.error(`  node ${import.meta.filename} --run ${out} --feature <id> "<title>" --covers <dir-or-tool,...>`);
} else {
  console.error(`one feature (the topic itself): ${join(out, m.features[0].file)}`);
}
console.error(`then the question-and-answer deck: ${join(out, m.qa.file)} (brief: ${join(out, m.qa.brief)})`);

// The question-and-answer deck is made last, after every feature deck and term deck, so its
// answers can point at the decks that explain each topic in depth. It has no term deck.
function qaRecord(m, lang = "zh") {
  return {
    id: "qa",
    title: lang === "zh" ? "问答幻灯片" : "Q&A deck",
    dir: "qa",
    brief: "qa/brief.md",
    file: `${m.slug}-qa-pixel-deck.html`,
    status: "pending",
    summary: "",
    verified: "",
    missing: "",
    extras: [],
  };
}

// One feature of the run. Its two HTML files are named after it; the whole-topic feature of a
// run without a repository is named after the slug alone.
function feature(m, id, title, covers) {
  const whole = m.features.length === 0 && !m.corpus;
  const base = whole ? m.slug : `${m.slug}-${id}`;
  return {
    id,
    title,
    // Directories, tools, headers or documented features this feature explains.
    covers: [...covers],
    dir: `features/${id}`,
    brief: `features/${id}/brief.md`,
    file: `${base}-pixel-deck.html`,
    // Every feature also explains the terms its deck uses, in a second deck of its own.
    termsFile: `${base}-pixel-deck-terms.html`,
    status: "pending",
    summary: "",
    termsSummary: "",
    verified: "",
    missing: "",
    extras: [],
  };
}

function parse(argv) {
  const o = { features: [], help: false };
  let current = null;
  const takes = new Set(["--topic", "--slug", "--corpus", "--parent", "--language", "--run", "--inventory"]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") { o.help = true; return o; }
    if (takes.has(a)) { o[a.slice(2)] = argv[++i]; continue; }
    if (a === "--feature") { current = { id: argv[++i], title: argv[++i] ?? "", covers: [] }; o.features.push(current); continue; }
    if (a === "--covers") {
      if (!current) fail("--covers must follow the --feature it describes");
      current.covers = String(argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
      continue;
    }
    fail(`unknown argument: ${a}`);
  }
  if (o.inventory) o.inventory = o.inventory.split(",").map((s) => s.trim()).filter(Boolean);
  for (const f of o.features) if (f.id === undefined || f.id.startsWith("--")) fail("--feature needs an id and a title");
  return o;
}

function usage(code) {
  console.error(`usage: node init-run.mjs --topic "<topic>" [--slug <slug>] [--corpus <dir>] [--parent <dir>] [--language zh-CN|en]
       node init-run.mjs --run <run-dir> --feature <id> "<title>" [--covers <name>[,<name>...]]
       node init-run.mjs --run <run-dir> --inventory "<name>[,<name>...]"
       node init-run.mjs --run <run-dir>`);
  process.exit(code);
}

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
