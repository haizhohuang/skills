// Static checks on a built page. These catch what a screenshot cannot: a remote resource that
// breaks the "opens offline" promise, a path full of NaN, a figure a screen reader cannot name.
// Usage: node scripts/check.mjs <output-dir>   (the directory holding index.html)
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir || !existsSync(join(dir, "index.html"))) {
  console.error("usage: node scripts/check.mjs <output-dir containing index.html>");
  process.exit(2);
}
const html = readFileSync(join(dir, "index.html"), "utf8");
const problems = [];
const notes = [];
const count = (pattern) => (html.match(pattern) || []).length;

if (!/<html[^>]+lang="[a-zA-Z-]+"/.test(html)) problems.push("the page does not declare its language");
if (!/<meta[^>]+charset="utf-8"/i.test(html)) problems.push("the page does not declare utf-8");
if (!/<meta[^>]+name="viewport"/i.test(html)) problems.push("the page has no viewport meta tag");
if (/<(?:script|link|img)[^>]+(?:src|href)="https?:/i.test(html) || /url\(\s*["']?https?:/i.test(html)) problems.push("the page loads a remote resource; it must open offline");
if (/@import\s+url\(/i.test(html)) problems.push("the page imports a remote stylesheet");
if (/\bNaN\b/.test(html.slice(html.indexOf("<body")))) problems.push("a path or a readout contains NaN: a table or a plan is missing a value");
// Rules the figures depend on. Editing the template once dropped a whole block of them, and the
// figures then drew everything they were meant to hide.
for (const rule of [".tj [hidden]{display:none}", ".tj .cell{opacity:0", ".tj .patch{opacity:0", ".tj .tj-button", ".tj .tj-node rect"]) {
  if (!html.includes(rule)) problems.push(`the page stylesheet is missing the rule "${rule}"`);
}
const stages = count(/class="iso-stage"/g);
const labelled = count(/class="iso-stage"[^>]*aria-label="[^"]+"/g);
if (!stages) problems.push("the page has no figure");
if (stages !== labelled) problems.push(`${stages - labelled} figure stage(s) have no aria-label`);
const readouts = count(/data-readout>/g);  // the markup only, not the script that reads it
if (stages === readouts) notes.push(`${stages} figure(s), each with a live readout`);
else problems.push(`${stages - readouts} figure stage(s) have no live readout`);
for (const match of html.matchAll(/<text[^>]*class="iso-face-text"[^>]*>([^<]*)<\/g>/g)) if (count(/class="iso-face-text"/g) > stages) problems.push("a figure carries more than one engraved label; text belongs in the caption");
if (/<mark>\s*<\/mark>/.test(html)) problems.push("an empty highlighted sentence");
// A page always offers a way around it and a choice of how much source to show.
for (const [marker, what] of [['class="tj-toc"', "a table of contents"], ["data-detail-button", "a detail switch"]]) {
  if (!html.includes(marker)) problems.push(`the page has no ${what}`);
}
const map = html.match(/<script type="application\/json" id="repo-map-data">([^<]*)<\/script>/);
if (map) {
  const data = JSON.parse(map[1]);
  notes.push(`repository map: ${data.files.length} files in ${data.layers.length} layers, ${Object.keys(data.lessons).length} files with a lesson`);
  if (!Object.keys(data.lessons).length) problems.push("the repository map has no lessons; a reader can only see names and dependencies");
  for (const [path, , , , symbols] of data.files) for (const symbol of symbols) if (!symbol[1]) problems.push(`a symbol of ${path} has no name`);
}
const countEach = (pattern) => (html.match(pattern) || []).length;
notes.push(`overview: ${countEach(/class="tj-tour"/g)} tour, ${countEach(/class="tj-flow"/g)} flow, ${countEach(/<article data-kind=/g)} concept cards`);
const evidence = join(dir, "evidence.md");
if (existsSync(evidence)) {
  const rows = readFileSync(evidence, "utf8").split("\n").filter((line) => line.startsWith("|") && !/^\|\s*-+/.test(line) && !/^\|\s*结论/.test(line)).length;
  if (!rows) problems.push("evidence.md lists no evidence rows");
  else notes.push(`evidence.md: ${rows} rows`);
} else problems.push("no evidence.md next to the page");

notes.push(`index.html: ${(statSync(join(dir, "index.html")).size / 1024).toFixed(0)} KB`);
for (const note of notes) console.log(`  ${note}`);
for (const problem of problems) console.error(`  problem: ${problem}`);
console.log(problems.length ? `check: ${problems.length} problem(s) in ${dir}` : `check: clean`);
process.exit(problems.length ? 1 : 0);
