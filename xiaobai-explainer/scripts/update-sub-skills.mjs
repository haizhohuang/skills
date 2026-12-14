#!/usr/bin/env node
// Bring the sub-skills under sub-skills/ up to date with their upstream repositories.
//
// Usage: node update-sub-skills.mjs [--check] [--force] [--only <name>[,<name>...]]
//
// sub-skills/sources.json says where each sub-skill comes from: its repository, the branch
// to follow and the directory inside the repository that holds the skill.
// sub-skills/sources.lock.json records the commit and file hashes each sub-skill was last
// synced to. That record is what makes the common case cheap (one `git ls-remote` per
// sub-skill, no download when nothing changed) and what lets the script tell a file the
// user edited from a file upstream changed.
//
//   --check   report only; change nothing
//   --force   update a sub-skill even though some of its files were edited locally
//   --only    handle just the named sub-skills
//
// Exit status: 0 when every sub-skill is at its upstream head. 1 when at least one could
// not be verified or updated (no network, clone failure, local edits); that sub-skill is
// left exactly as it was, so the skill still runs with the local copy.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "sub-skills");
const SOURCES = join(ROOT, "sources.json");
const LOCK = join(ROOT, "sources.lock.json");
const SKILL_ROOT = join(ROOT, "..");
const PACKAGE = join(SKILL_ROOT, "package.json");
// ".git" matters when the whole repository is the skill (path "."): its files sit beside .git/.
const IGNORED = new Set([".DS_Store", ".git"]);

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const only = (() => {
  const i = argv.indexOf("--only");
  return i >= 0 ? String(argv[i + 1] ?? "").split(",").map((s) => s.trim()).filter(Boolean) : [];
})();
const check = flag("--check");
const force = flag("--force");
const unknown = argv.filter((a, i) => a.startsWith("--") ? !["--check", "--force", "--only"].includes(a) : i > 0 && argv[i - 1] !== "--only");
if (unknown.length || argv.includes("--help")) {
  console.error("usage: node update-sub-skills.mjs [--check] [--force] [--only <name>[,<name>...]]");
  process.exit(unknown.length ? 2 : 0);
}

if (!existsSync(SOURCES)) {
  console.error(`no sources.json in ${ROOT}`);
  process.exit(2);
}
const sources = JSON.parse(readFileSync(SOURCES, "utf8"));
const lock = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, "utf8")) : {};
const names = only.length ? [...new Set(only)] : Object.keys(sources);

let notLatest = 0;
const results = [];
for (const name of names) {
  const source = sources[name];
  if (!source) {
    console.error(`sources.json 里没有 ${name} 这一项。可用的名称：${Object.keys(sources).join("、")}`);
    process.exit(2);
  }
  try {
    results.push([name, ...sync(name, source)]);
  } catch (error) {
    const known = lock[name]?.commit ? `，本地版本是上次同步的 ${short(lock[name].commit)}` : "";
    results.push([name, "无法核对", `${error.message}；没有改动本地文件${known}`]);
    notLatest++;
  }
}

// Some sub-skills need a package they do not ship. sources.json names it under "peers".
const peers = [...new Set(names.flatMap((name) => sources[name]?.peers ?? []))];
const peer = check ? { ok: true, text: "依赖：--check 不安装" } : ensurePeers(peers);

const width = Math.max(...results.map(([name]) => name.length), 8) + 2;
for (const [name, status, detail] of results) console.log(`${name.padEnd(width)}${status.padEnd(12)}${detail}`);
if (peers.length) console.log(`${"依赖".padEnd(width)}${(peer.ok ? "已就绪" : "未就绪").padEnd(12)}${peer.text}`);
// sync() has already put the new records into `lock`; entries it did not touch were loaded
// from this same file and are written back unchanged. A record whose sub-skill is no longer
// in sources.json is dropped, whichever sub-skills this run selected.
for (const name of Object.keys(lock)) if (!sources[name]) delete lock[name];
if (!check) writeFileSync(LOCK, `${JSON.stringify(lock, null, 2)}\n`);
if (notLatest || !peer.ok) {
  console.log(check ? `\n${notLatest} 个子 skill 有更新可用，或没能核对（见上）。去掉 --check 运行即可更新。`
                    : `\n${notLatest} 个子 skill 没有确认是最新版本，或有依赖没有装好（见上）。可以继续：代码用本地版本，缺依赖的那一步检查会被跳过。网络恢复后再运行一次本脚本。`);
  process.exit(1);
}
if (check) console.log("\n所有子 skill 都与上游一致（--check：没有改动任何文件）。");
else console.log("\n所有子 skill 都与上游一致。");

// A peer is resolved the way Node resolves it for the sub-skill that needs it: from that
// folder upward. One copy beside this skill's package.json is therefore found from any
// sub-skill, while sub-skills/ stays exactly as upstream published it. Node never looks in
// global installs, which is why "npm install -g" is not enough.
function ensurePeers(peers) {
  const require = createRequire(PACKAGE);
  const missing = peers.filter((name) => {
    try {
      require.resolve(`${name}/package.json`);
      return false;
    } catch {
      return true;
    }
  });
  if (!missing.length) return { ok: true, text: `${peers.join("、")} 可用` };
  if (!existsSync(PACKAGE)) return { ok: false, text: `${PACKAGE} 不存在，无法安装 ${missing.join("、")}` };
  for (let attempt = 1; attempt <= 2; attempt++) {
    const run = spawnSync("npm", ["install", "--prefix", SKILL_ROOT, "--no-audit", "--no-fund"], { encoding: "utf8", timeout: 300000 });
    if (run.status === 0 && !run.error) return { ok: true, text: `${missing.join("、")} 刚安装到本 skill 的 node_modules/（不要提交它）` };
    if (attempt === 2) return { ok: false, text: `安装 ${missing.join("、")} 失败：${lastLine(run.stderr || run.stdout || run.error?.message)}` };
  }
}

function lastLine(text) {
  return String(text ?? "").trim().split("\n").filter(Boolean).pop() ?? "没有错误信息";
}

// Sync one sub-skill. Returns [status label, detail]; throws when the upstream could not
// be reached or downloaded, which leaves the local copy untouched.
function sync(name, source) {
  const { repo, ref, path } = source;
  if (typeof repo !== "string" || typeof ref !== "string" || typeof path !== "string" || !repo || !ref || !path || path.startsWith("/") || path.split("/").includes("..")) {
    throw new Error(`sources.json 里 ${name} 的 repo、ref、path 写得不对`);
  }
  const dir = join(ROOT, name);
  const record = lock[name];
  const head = git(["ls-remote", repo, ref], { timeout: 30000 }).trim().split(/\s+/)[0];
  if (!head) throw new Error(`仓库 ${repo} 上找不到分支 ${ref}`);

  const local = listFiles(dir);
  const edits = record ? Object.keys(record.files ?? {}).filter((file) => local.get(file) !== record.files[file]) : [];

  // Nothing to download when the upstream head is the commit we already synced, and the
  // user has not changed any of the files that were synced.
  if (record && record.commit === head && record.repo === repo && record.path === path) {
    const note = edits.length ? `；${edits.length} 个文件在本地改过，保持不动` : "";
    return ["已是最新", `${short(head)}（${record.commitDate ?? "日期未知"}）${note}`];
  }

  const work = mkdtempSync(join(realTmp(), "xiaobai-sub-skill-"));
  try {
    const checkout = cloneSparse(repo, path, work);
    const commit = git(["rev-parse", "HEAD"], { cwd: checkout }).trim();
    const date = git(["log", "-1", "--format=%cI"], { cwd: checkout }).trim();
    const upstreamPath = join(checkout, path);
    if (!existsSync(upstreamPath)) throw new Error(`仓库 ${repo} 的 ${ref} 分支上没有目录 ${path}`);
    const upstream = listFiles(upstreamPath);

    const previous = record?.files ?? {};
    const added = [...upstream.keys()].filter((file) => !local.has(file));
    const changed = [...upstream.keys()].filter((file) => local.has(file) && local.get(file) !== upstream.get(file));
    const removed = Object.keys(previous).filter((file) => !upstream.has(file) && local.has(file));
    const kind = (n, word) => (n ? `${n} 个文件${word}` : "").trim();

    if (!added.length && !changed.length && !removed.length) {
      // Same content, but the record is missing or stale: write it so the next run needs no download.
      if (!check) lock[name] = { repo, ref, path, commit, commitDate: date, updatedAt: new Date().toISOString(), files: Object.fromEntries(upstream) };
      return ["已是最新", `${short(commit)}（${date}）${record ? "" : "，已记录当前版本"}`];
    }

    if (edits.length && !force) {
      const shown = edits.slice(0, 3).join("、") + (edits.length > 3 ? ` 等 ${edits.length} 个` : "");
      notLatest++;
      return ["本地有改动", `上游有更新（${[kind(added.length, "新增"), kind(changed.length, "修改"), kind(removed.length, "删除")].filter(Boolean).join("，")}），但本地改过 ${shown}，已跳过；确认要覆盖时加 --force`];
    }

    const summary = `${short(commit)}（${date}）`;
    if (check) {
      notLatest++;
      return ["可以更新", `${summary}：${[kind(added.length, "新增"), kind(changed.length, "修改"), kind(removed.length, "删除")].filter(Boolean).join("，")}（--check：没有改动任何文件）`];
    }

    // Stage the whole new folder first, so a failure never leaves a half-updated sub-skill.
    const staged = join(work, "__staged__");
    cpTree(upstreamPath, staged);
    // Keep what the user added: files that are neither upstream's nor ones a previous sync wrote.
    for (const file of local.keys()) {
      if (!upstream.has(file) && !previous[file]) cpFile(join(dir, file), join(staged, file));
    }
    const backup = join(ROOT, `.${name}.previous-${Date.now()}`);
    if (existsSync(dir)) renameSync(dir, backup);
    renameSync(staged, dir);
    if (existsSync(backup)) rmSync(backup, { recursive: true, force: true });
    lock[name] = { repo, ref, path, commit, commitDate: date, updatedAt: new Date().toISOString(), files: Object.fromEntries(upstream) };
    const from = record ? short(record.commit) : "未记录的版本";
    return ["已更新", `${from} → ${summary}：${[kind(added.length, "新增"), kind(changed.length, "修改"), kind(removed.length, "删除")].filter(Boolean).join("，")}`];
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// A shallow, partial clone that checks out only the skill's directory. Falls back to a
// plain shallow clone for servers that do not support partial clone. Returns the clone.
function cloneSparse(repo, path, work) {
  const target = join(work, "repo");
  try {
    git(["clone", "--quiet", "--depth", "1", "--filter=blob:none", "--sparse", "--no-checkout", repo, target], { timeout: 180000 });
    limitTo(target, path);
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    git(["clone", "--quiet", "--depth", "1", "--no-checkout", repo, target], { timeout: 180000 });
    limitTo(target, path);
  }
  git(["checkout", "--quiet", "HEAD"], { cwd: target, timeout: 300000 });
  return target;
}

// Keep only the skill's directory in the working tree. A path of "." means the whole
// repository is the skill; cone mode cannot express that as a directory ("set ." leaves
// only the top-level files), so the limit is switched off instead.
function limitTo(target, path) {
  if (path === ".") git(["sparse-checkout", "disable"], { cwd: target });
  else git(["sparse-checkout", "set", path], { cwd: target });
}

// Run git, retrying a few times: a connection to the hosting site often fails several
// times in a row before it succeeds again, so the waits grow longer. Prompts are disabled
// so a missing credential cannot hang.
function git(args, { cwd, timeout = 60000, tries = 4 } = {}) {
  let last = "";
  const step = { clone: "克隆", "ls-remote": "查询", checkout: "检出", "sparse-checkout": "设置检出范围", "rev-parse": "读取提交号", log: "读取提交日期" }[args[0]] ?? args[0];
  for (let attempt = 1; attempt <= tries; attempt++) {
    const run = spawnSync("git", args, { cwd, encoding: "utf8", timeout, maxBuffer: 32 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
    if (run.status === 0 && !run.error) return run.stdout;
    last = (run.stderr || run.error?.message || `git ${args[0]} 退出码 ${run.status}`).trim().split("\n").find((line) => line && !line.startsWith("warning:")) ?? "";
    if (attempt < tries) sleep([2000, 5000, 10000][attempt - 1] ?? 10000);
  }
  throw new Error(`${step}失败（已重试 ${tries} 次）：${last || "没有错误信息"}`);
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function realTmp() {
  // macOS reports /var/... but the real path is /private/var/...; git and rename both prefer the real one.
  // Reported as /var/... on macOS while the real location is /private/var/...; git and rename agree only on the real one.
  return realpathSync(tmpdir());
}

// Every file under `dir`, as a Map of path relative to `dir` -> sha256 (a symlink is
// hashed through its target). Empty when `dir` is missing.
function listFiles(dir) {
  const files = new Map();
  const walk = (current, prefix) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (IGNORED.has(entry.name)) continue;
      if (entry.isDirectory()) walk(join(current, entry.name), rel);
      else if (entry.isFile() || entry.isSymbolicLink()) files.set(rel, sha256(join(current, entry.name)));
    }
  };
  walk(dir, "");
  return files;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function cpTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (IGNORED.has(entry.name)) continue;
    const source = join(from, entry.name);
    const target = join(to, entry.name);
    if (entry.isDirectory()) cpTree(source, target);
    else if (entry.isSymbolicLink()) symlinkSync(readlinkSync(source), target);
    else if (entry.isFile()) cpFile(source, target);
  }
}

// copyFileSync keeps the permission bits, which matters for any executable script a sub-skill ships.
function cpFile(from, to) {
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

function short(commit) {
  return commit.slice(0, 7);
}
