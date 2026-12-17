#!/usr/bin/env node
// Fail-closed refresh of the vendored pixel-deck skill.
//
// The contract is deliberately stricter than "git pull":
//   * every invocation checks the upstream branch head (no stale-local fallback);
//   * the candidate is fetched into a temporary directory and validated before
//     it can replace anything;
//   * a missing/empty SKILL.md or any of the runtime files aborts the refresh;
//   * symlinks, oversized files, path escapes and non-regular files are rejected;
//   * the live directory is moved aside only after staging succeeds, and is
//     restored if the swap or final validation fails;
//   * local edits are never overwritten without an explicit --force.
//
// Usage: node refresh-pixel-deck.mjs [--check] [--force]
// Exit 0 means the installed copy is verified at the upstream head.
// Exit 1 means it could not be verified; the previous local copy is untouched
// (or restored) and the workflow must stop rather than generate from stale code.

import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SUB_DIR = join(SKILL_DIR, "sub-skills");
const TARGET = "pixel-deck";
const SOURCES = join(SUB_DIR, "sources.json");
const LOCK = join(SUB_DIR, "sources.lock.json");
const TARGET_DIR = join(SUB_DIR, TARGET);

const TRUSTED = {
  repo: "https://github.com/laulauraluo/explainer-decks.git",
  ref: "main",
  path: "skills/pixel-deck",
};
const CORE = ["SKILL.md", "references/style.md", "scripts/shoot.mjs", "template/deck.html"];
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;
const MAX_FILES = 1000;
const IGNORED = new Set([".DS_Store"]);

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith("--")));
const bad = args.filter((a) => !["--check", "--force", "--help"].includes(a));
if (flags.has("--help")) {
  console.log("usage: node refresh-pixel-deck.mjs [--check] [--force]");
  process.exit(0);
}
if (bad.length) {
  console.error(`未知参数：${bad.join(" ")}\nusage: node refresh-pixel-deck.mjs [--check] [--force]`);
  process.exit(2);
}
const CHECK = flags.has("--check");
const FORCE = flags.has("--force");

try {
  main();
} catch (error) {
  console.error(`pixel-deck 刷新失败，现有本地副本未被覆盖：${error.message}`);
  process.exit(1);
}

function main() {
  const source = readJSON(SOURCES);
  const lockDoc = existsSync(LOCK) ? readJSON(LOCK) : null;
  const record = lockDoc && typeof lockDoc === "object" ? lockDoc[TARGET] ?? null : null;
  const cfg = source[TARGET];
  if (!cfg) throw new Error("sub-skills/sources.json 中没有 pixel-deck 条目");
  if (Object.keys(source).length !== 1) throw new Error("v2 只允许 sub-skills/sources.json 中出现 pixel-deck 一个子 skill");
  assertTrusted(cfg, "sources.json");

  // A test-only override lets the self-test exercise a local bare repository.
  // Production invocations always use the pinned trust anchor above.
  const testMode = process.env.XIAOBAI_V2_REFRESH_TEST === "1";
  const repo = testMode && process.env.XIAOBAI_V2_REFRESH_TEST_REPO ? process.env.XIAOBAI_V2_REFRESH_TEST_REPO : cfg.repo;
  if (testMode && !process.env.XIAOBAI_V2_REFRESH_TEST_REPO) throw new Error("测试模式缺少 XIAOBAI_V2_REFRESH_TEST_REPO");

  const head = git(["ls-remote", repo, `refs/heads/${cfg.ref}`], { timeout: 45000 }).trim().split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(head)) throw new Error(`无法在 ${repo} 上确认 ${cfg.ref} 的最新提交`);

  const localState = inspectLocal(TARGET_DIR, record);
  if (record && record.commit === head && record.repo === cfg.repo && record.ref === cfg.ref && record.path === cfg.path) {
    if (localState.ok) {
      console.log(`pixel-deck 已是最新：${short(head)}（${record.commitDate || "日期未知"}），本地文件与锁定清单一致。`);
      return;
    }
    if (localState.exists && !FORCE) throw new Error(`上游仍是 ${short(head)}，但本地文件被改动或缺失：${localState.reason}；确认覆盖请显式加 --force`);
  }

  if (localState.exists && !localState.ok && !FORCE) {
    throw new Error(`本地文件与 sources.lock.json 不一致：${localState.reason}；未覆盖。确认覆盖请显式加 --force`);
  }
  if (localState.exists && !record && !FORCE) {
    throw new Error("本地像素副本存在但没有锁定清单，无法判断哪些文件是上游的；未覆盖。确认覆盖请显式加 --force");
  }

  const work = mkdtempSync(join(realTmp(), "xiaobai-v2-pixel-deck-"));
  let staging = null;
  let backup = null;
  let installed = false;
  let committed = false;
  try {
    const checkout = cloneSparse(repo, cfg.ref, cfg.path, work);
    const commit = git(["rev-parse", "HEAD"], { cwd: checkout }).trim();
    if (commit !== head) throw new Error(`分支在下载期间发生变化（期望 ${short(head)}，得到 ${short(commit)}）；请重试`);
    const commitDate = git(["log", "-1", "--format=%cI"], { cwd: checkout }).trim();
    const upstreamDir = join(checkout, cfg.path);
    if (!existsSync(upstreamDir)) throw new Error(`上游 ${short(head)} 中找不到目录 ${cfg.path}`);
    const candidate = inspectTree(upstreamDir);
    if (!candidate.ok) throw new Error(`上游候选副本未通过安全检查：${candidate.reason}`);
    assertPixelDeck(candidate.files, upstreamDir);
    verifyNewRecord(candidate.files);

    if (CHECK) {
      console.log(`pixel-deck 可更新到 ${commitShort(commit)}：候选已验证，未改动本地文件${localState.exists ? "" : "（本地副本缺失，运行可恢复）"}。`);
      process.exitCode = 1;
      return;
    }

    staging = join(SUB_DIR, `.${TARGET}.staging-${process.pid}-${Date.now()}`);
    assertSafeScratchPath(staging);
    cpSync(upstreamDir, staging, { recursive: true, dereference: false, filter: (src) => !IGNORED.has(basename(src)) });
    const staged = inspectTree(staging);
    if (!staged.ok) throw new Error(`暂存副本校验失败：${staged.reason}`);
    assertPixelDeck(staged.files, staging);
    assertSameTree(candidate.files, staged.files);

    if (existsSync(TARGET_DIR)) {
      backup = join(SUB_DIR, `.${TARGET}.previous-${process.pid}-${Date.now()}`);
      assertSafeScratchPath(backup);
      renameSync(TARGET_DIR, backup);
    }
    try {
      renameSync(staging, TARGET_DIR);
      staging = null;
      installed = true;
      const finalState = inspectTree(TARGET_DIR);
      if (!finalState.ok) throw new Error(`安装后的副本校验失败：${finalState.reason}`);
      assertPixelDeck(finalState.files, TARGET_DIR);
      assertSameTree(candidate.files, finalState.files);

      const next = {
        repo: cfg.repo,
        ref: cfg.ref,
        path: cfg.path,
        commit,
        commitDate,
        updatedAt: new Date().toISOString(),
        files: Object.fromEntries([...candidate.files.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([file, info]) => [file, info.sha256])),
      };
      writeLockAtomic(next);
      committed = true;

      if (backup && existsSync(backup)) {
        try {
          assertSafeScratchPath(backup);
          rmSync(backup, { recursive: true, force: true });
        } catch (error) {
          console.error(`pixel-deck 已更新并校验，但旧备份清理失败（不影响使用）：${error.message}`);
        }
        backup = null;
      }
      console.log(`pixel-deck 已更新并校验：${record?.commit ? short(record.commit) : "未安装"} → ${short(commit)}（${commitDate}），${candidate.files.size} 个文件。`);
    } catch (error) {
      if (committed) throw error;
      // Put the old copy back if it was moved. If no old copy existed, remove
      // only the freshly installed directory after checking its exact path.
      try {
        if (installed) {
          assertSafeScratchPath(TARGET_DIR);
          rmSync(TARGET_DIR, { recursive: true, force: true });
        }
        if (backup && existsSync(backup)) {
          assertSafeScratchPath(backup);
          renameSync(backup, TARGET_DIR);
          backup = null;
        }
      } catch (rollbackError) {
        throw new Error(`${error.message}；回滚也失败：${rollbackError.message}。旧副本保留在 ${backup || "(未知)"}`);
      }
      throw error;
    }
  } finally {
    if (staging) {
      try { assertSafeScratchPath(staging); rmSync(staging, { recursive: true, force: true }); } catch { /* never hide the primary error */ }
    }
    if (backup && existsSync(backup)) {
      try { assertSafeScratchPath(backup); rmSync(backup, { recursive: true, force: true }); } catch { /* best-effort cleanup */ }
    }
    if (work) rmSync(work, { recursive: true, force: true });
  }
}

function assertTrusted(cfg, where) {
  for (const key of ["repo", "ref", "path"]) {
    if (typeof cfg[key] !== "string" || !cfg[key]) throw new Error(`${where} 的 ${key} 缺失`);
  }
  if (cfg.repo !== TRUSTED.repo || cfg.ref !== TRUSTED.ref || cfg.path !== TRUSTED.path) {
    throw new Error(`${where} 的 pixel-deck 来源不是已固定的可信来源 ${TRUSTED.repo}@${TRUSTED.ref}:${TRUSTED.path}`);
  }
  if (!safeRel(cfg.path)) throw new Error(`${where} 的 path 不是安全的相对路径`);
}

function inspectLocal(dir, record) {
  if (!existsSync(dir)) return { exists: false, ok: false, reason: "目录不存在" };
  const state = inspectTree(dir);
  if (!state.ok) return { exists: true, ok: false, reason: state.reason };
  if (!record || !record.files || typeof record.files !== "object") return { exists: true, ok: false, reason: "没有锁定清单" };
  for (const [rel, expected] of Object.entries(record.files)) {
    if (!safeRel(rel) || typeof expected !== "string" || !/^[0-9a-f]{64}$/.test(expected)) return { exists: true, ok: false, reason: "锁定清单格式错误" };
    if (!state.files.has(rel)) return { exists: true, ok: false, reason: `缺少 ${rel}` };
    if (state.files.get(rel).sha256 !== expected) return { exists: true, ok: false, reason: `${rel} 与锁定哈希不一致` };
  }
  for (const rel of state.files.keys()) {
    if (!(rel in record.files)) return { exists: true, ok: false, reason: `多出未锁定文件 ${rel}` };
  }
  return { exists: true, ok: true };
}

function inspectTree(dir) {
  const files = new Map();
  let total = 0;
  try {
    const root = realpathSync(dir);
    const walk = (current) => {
      for (const name of readdirSync(current).sort()) {
        if (IGNORED.has(name)) continue;
        const full = join(current, name);
        const rel = relative(dir, full).split(sep).join("/");
        if (!safeRel(rel)) throw new Error(`非法路径 ${rel}`);
        const st = lstatSync(full);
        if (st.isSymbolicLink()) throw new Error(`拒绝符号链接 ${rel}`);
        if (st.isDirectory()) { walk(full); continue; }
        if (!st.isFile()) throw new Error(`拒绝非普通文件 ${rel}`);
        if (st.size <= 0) throw new Error(`文件为空 ${rel}`);
        if (st.size > MAX_FILE_BYTES) throw new Error(`文件超过 ${MAX_FILE_BYTES} 字节 ${rel}`);
        const real = realpathSync(full);
        if (!(real === root || real.startsWith(root + sep))) throw new Error(`路径逃出根目录 ${rel}`);
        files.set(rel, { bytes: st.size, sha256: sha256(full) });
        total += st.size;
        if (files.size > MAX_FILES) throw new Error(`文件数超过 ${MAX_FILES}`);
        if (total > MAX_TOTAL_BYTES) throw new Error(`总大小超过 ${MAX_TOTAL_BYTES} 字节`);
      }
    };
    walk(dir);
    return { ok: true, files, total };
  } catch (error) {
    return { ok: false, files, total, reason: error.message };
  }
}

function assertPixelDeck(files, dir) {
  for (const rel of CORE) {
    if (!files.has(rel)) throw new Error(`候选副本缺少运行时文件 ${rel}（可能被上游删除或替换）`);
  }
  const skill = readFileSync(join(dir, "SKILL.md"), "utf8");
  if (!/^---\s*[\s\S]*?^name:\s*["']?pixel-deck["']?\s*$/m.test(skill.slice(0, 2000))) throw new Error("SKILL.md 不是 pixel-deck（frontmatter 中缺少 name: pixel-deck）");
  if (!skill.includes("## Workflow") || !skill.includes("shoot.mjs")) throw new Error("SKILL.md 缺少 pixel-deck 工作流说明");
  const deck = readFileSync(join(dir, "template/deck.html"), "utf8");
  for (const marker of ['id="stage"', "function scene(", "SCENES", "pd-report"]) {
    if (!deck.includes(marker)) throw new Error(`template/deck.html 缺少引擎标记 ${marker}`);
  }
  if (!/<section class="slide/.test(deck)) throw new Error("template/deck.html 没有幻灯片");
  const shoot = readFileSync(join(dir, "scripts/shoot.mjs"), "utf8");
  if (!shoot.includes("deck.pdf") || !shoot.includes("slide-")) throw new Error("scripts/shoot.mjs 不是预期的截图脚本");
  if (files.get("scripts/shoot.mjs").bytes < 1000) throw new Error("scripts/shoot.mjs 小得异常");
}

function verifyNewRecord(files) {
  if (files.size < CORE.length) throw new Error("候选副本文件数异常");
}

function assertSameTree(a, b) {
  if (a.size !== b.size) throw new Error("暂存前后文件数不一致");
  for (const [rel, info] of a) {
    if (!b.has(rel) || b.get(rel).sha256 !== info.sha256) throw new Error(`暂存前后 ${rel} 的哈希不一致`);
  }
}

function cloneSparse(repo, ref, path, work) {
  const target = join(work, "repo");
  const base = ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-c", "submodule.recurse=false", "-c", "fetch.fsckObjects=true", "-c", "transfer.fsckObjects=true"];
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "/usr/bin/false", GIT_LFS_SKIP_SMUDGE: "1" };
  let partial;
  try {
    partial = runGit([...base, "clone", "--quiet", "--depth", "1", "--single-branch", "--branch", ref, "--filter=blob:none", "--sparse", "--no-checkout", "--", repo, target], { timeout: 180000, env });
  } catch {
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
    runGit([...base, "clone", "--quiet", "--depth", "1", "--single-branch", "--branch", ref, "--no-checkout", "--", repo, target], { timeout: 180000, env });
  }
  if (!partial) { /* the successful return value is not used; keep assignment explicit for linters */ }
  runGit(["sparse-checkout", "set", "--cone", path], { cwd: target, timeout: 60000, env });
  runGit(["-c", "core.hooksPath=/dev/null", "checkout", "--quiet", "HEAD"], { cwd: target, timeout: 300000, env });
  return target;
}

function git(args, options = {}) {
  const { tries = 4, ...rest } = options;
  let last = "";
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      return runGit(args, rest);
    } catch (error) {
      last = error.message;
      if (attempt < tries) sleep([1500, 3500, 7000][attempt - 1] ?? 7000);
    }
  }
  throw new Error(last || `git ${args[0]} 失败`);
}

function runGit(args, { cwd, timeout = 60000, env = process.env } = {}) {
  const res = spawnSync("git", args, { cwd, encoding: "utf8", timeout, maxBuffer: 32 << 20, env });
  if (res.status === 0 && !res.error) return res.stdout;
  const detail = (res.stderr || res.error?.message || `git 退出码 ${res.status}`).trim().split("\n").find((line) => line && !line.startsWith("warning:")) || "没有错误信息";
  throw new Error(detail);
}

function writeLockAtomic(value) {
  const text = `${JSON.stringify({ [TARGET]: value }, null, 2)}\n`;
  const temp = join(SUB_DIR, `.sources.lock.${process.pid}.tmp`);
  try {
    writeFileSync(temp, text);
    renameSync(temp, LOCK);
  } finally {
    if (existsSync(temp)) rmSync(temp, { force: true });
  }
}

function safeRel(rel) {
  if (typeof rel !== "string" || !rel || rel.includes("\0") || rel.includes("\\")) return false;
  const parts = rel.split("/");
  return parts.every((p) => p && p !== "." && p !== ".." && p !== ".git") && !rel.startsWith("/");
}

function assertSafeScratchPath(path) {
  const resolved = resolve(path);
  if (dirname(resolved) !== resolve(SUB_DIR)) throw new Error(`拒绝操作非 sub-skills 直属路径 ${path}`);
  if (!basename(resolved).startsWith(`.${TARGET}.`)) throw new Error(`拒绝操作非 pixel-deck 临时路径 ${path}`);
}

function readJSON(path) {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { throw new Error(`无法读取 ${relative(SKILL_DIR, path)}：${error.message}`); }
}

function sha256(path) { return createHash("sha256").update(readFileSync(path)).digest("hex"); }
function short(commit) { return String(commit || "").slice(0, 10); }
function commitShort(commit) { return short(commit); }
function realTmp() { return realpathSync(tmpdir()); }
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
