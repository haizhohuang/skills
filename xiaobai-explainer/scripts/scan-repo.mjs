// Scan a repository into a small knowledge graph: every source file, the functions and types it
// defines, and which files it depends on. Nothing here needs a model, so the result is the same
// on every run. The shape follows the one Understand-Anything uses for its graph (file nodes,
// function and class nodes, contains and imports edges, layers), reduced to what a page can show.
// Usage: node scripts/scan-repo.mjs <repo> [--out <repo-graph.json>] [--layers <layers.json>] [--changes]
//   --layers   a JSON file of [{ name, description, prefixes }] written after reading the code.
//              Directories are strong evidence but only a reader can name what a layer is for.
//              Files matching no prefix go to a layer called 其他.
//   --changes  also record which files differ from HEAD and which files depend on them.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export function scanRepo(root, { layers: given = null, changes: wantChanges = false } = {}) {
root = resolve(root);
const toPosix = (path) => path.split(sep).join("/");
// Directory patterns, first match wins. The first nine rows follow Understand-Anything's
// layer-detector; the rest are added for libraries, codecs and C projects.
const LAYER_PATTERNS = [
  [["routes", "controller", "handler", "endpoint", "api"], "接口层", "对外暴露的入口：路由、接口函数和命令"],
  [["service", "usecase", "use-case", "business"], "业务逻辑层", "把接口请求变成一串实际动作的服务代码"],
  [["model", "entity", "schema", "database", "db", "migration", "repository", "repo"], "数据层", "数据结构、存储和读写"],
  [["component", "view", "page", "screen", "layout", "widget", "ui"], "界面层", "用户直接看到的组件和页面"],
  [["middleware", "interceptor", "guard", "filter", "pipe"], "中间件层", "夹在请求和处理之间的拦截、校验和转换"],
  [["client", "integration", "external", "sdk", "vendor", "adapter"], "外部集成", "对接第三方服务和外部系统"],
  [["worker", "job", "queue", "cron", "consumer", "processor", "scheduler", "background"], "后台任务", "在请求之外运行的工作进程和定时任务"],
  [["util", "utils", "helper", "lib", "common", "shared"], "工具层", "各个模块都会用到的通用代码"],
  [["test", "tests", "spec", "__tests__", "fuzzer", "testdata"], "测试", "测试用例和测试数据"],
  [["config", "setting", "env", "cmake", "infra"], "构建配置", "编译、打包和持续集成的配置"],
  [["doc", "docs", "man"], "文档", "说明文档和使用手册"],
  [["example", "examples", "demo", "samples", "tools"], "示例与工具", "可直接运行的示例程序和辅助工具"],
  [["enc", "encoder", "codec", "compress"], "编码", "把原始数据变成压缩格式"],
  [["dec", "decoder", "decompress"], "解码", "把压缩格式还原成原始数据"],
  [["dsp", "simd", "arch"], "核心运算", "最耗时的数值运算及其在各平台上的实现"],
  [["mux", "demux", "container", "format"], "容器格式", "文件的封装、拆包和元数据"],
];

const CODE = {
  ".c": "c", ".h": "c", ".cc": "cpp", ".cpp": "cpp", ".cxx": "cpp", ".hpp": "cpp", ".hh": "cpp", ".m": "objc", ".mm": "objc",
  ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".jsx": "javascript", ".ts": "typescript", ".tsx": "typescript", ".mts": "typescript",
  ".py": "python", ".pyi": "python", ".go": "go", ".rs": "rust", ".java": "java", ".kt": "kotlin", ".rb": "ruby", ".php": "php", ".cs": "csharp", ".swift": "swift", ".scala": "scala", ".lua": "lua",
};
const DOCUMENT = new Set([".md", ".markdown", ".rst", ".txt"]);
const BUILD = new Set([".json", ".yml", ".yaml", ".xml", ".toml", ".ini", ".cfg", ".cmake", ".gradle", ".plist", ".podspec", ".ac", ".am", ".in", ".bat", ".ps1"]);
const BUILD_NAMES = /^(Makefile|makefile|CMakeLists\.txt|configure|Dockerfile|Makefile\.am|Makefile\.vc|Android\.mk|Application\.mk|.*\.mk|.*\.make|.*\.sln|.*\.vcxproj|.*\.pro|.*\.pri|.*\.pbxproj)$/;
const SCRIPT = new Set([".sh", ".bash", ".zsh", ".pl", ".rb"]);
const MAX_BYTES = 600 * 1024;

function listFiles() {
  try {
    return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 64 << 20 }).split("\n").filter(Boolean).map(toPosix);
  } catch {
    // Without git there is no ignore file to honour, so skip the directories that are never source.
    const skip = new Set([".git", ".hg", ".svn", "node_modules", "__pycache__", ".cache", "vendor", "third_party"]);
    const out = [];
    const walk = (dir) => {
      for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
        if (skip.has(entry.name)) continue;
        const path = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path);
        else out.push(path);
      }
    };
    walk("");
    return out;
  }
}

function classify(path) {
  const ext = extname(path).toLowerCase();
  const name = basename(path);
  if (/^\.git\//.test(path)) return null;
  if (CODE[ext]) return "code";
  if (DOCUMENT.has(ext)) return "document";
  if (SCRIPT.has(ext)) return "script";
  if (BUILD.has(ext) || BUILD_NAMES.test(name)) return "build";
  return null;
}

const stripComments = (text, language) => {
  if (language === "python") return text.replace(/#[^\n]*/g, "");
  return text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "");
};

// The name of the function whose parameter list ends at the last closing parenthesis.
function nameBeforeParams(text) {
  const close = text.lastIndexOf(")");
  if (close < 0) return null;
  let level = 0;
  let open = -1;
  for (let index = close; index >= 0; index--) {
    if (text[index] === ")") level++;
    else if (text[index] === "(" && --level === 0) { open = index; break; }
  }
  if (open <= 0) return null;
  const outer = /([A-Za-z_]\w*)\s*$/.exec(text.slice(0, open))?.[1];
  const inner = text.slice(open + 1, close).trim();
  // A definition wrapped in a macro, such as WEBP_DSP_INIT_FUNC(VP8EncDspInit) { ... }, names the function inside.
  if (outer && /^[A-Z][A-Z0-9_]{3,}$/.test(outer) && /^[A-Za-z_]\w*$/.test(inner)) return inner;
  return outer ?? null;
}

// Read a C file for the places where a function or a type begins. This reads the text rather than
// parsing it, but it gives the same answer on every run and lands a reader on the right line.
function cSymbols(lines) {
  const symbols = [];
  let depth = 0;
  let pending = [];
  let opened = null;
  for (let index = 0; index < lines.length; index++) {
    const text = stripComments(lines[index], "c");
    if (!text.trim()) continue;
    if (depth === 0) pending.push(text);
    let opens = 0;
    let closes = 0;
    for (const char of text) {
      if (char === "{") opens++;
      else if (char === "}") closes++;
    }
    if (depth === 0 && opens) {
      const start = index - pending.length + 2;
      const head = pending.join(" ").replace(/\s+/g, " ");
      const body = head.slice(0, head.lastIndexOf("{")).trim();
      if (/^(?:typedef\b|struct\b|enum\b|union\b)/.test(body)) {
        opened = { line: start, name: /(?:struct|enum|union)\s+(\w+)/.exec(body)?.[1] };
        if (opened.name) symbols.push({ kind: "type", name: opened.name, line: start });
      } else {
        const name = nameBeforeParams(body);
        if (name && !/^(?:if|for|while|switch|return)$/.test(name)) symbols.push({ kind: "function", name, line: start });
      }
      pending = [];
    }
    depth += opens - closes;
    if (depth <= 0) {
      // A type that was given its name only at the end, such as typedef struct { ... } VP8Matrix;
      if (opened && !opened.name) {
        const name = /\}\s*(\w+)\s*;/.exec(text)?.[1];
        if (name) symbols.push({ kind: "type", name, line: opened.line });
      }
      opened = null;
      depth = 0;
      pending = [];
    }
  }
  if (!symbols.some((symbol) => symbol.kind === "function")) {
    // A header declares functions without defining them, and those declarations are its interface.
    const clean = stripComments(lines.join("\n"), "c");
    for (const match of clean.matchAll(/(?:^|\n)[ \t]*([A-Za-z_][\w\s*,\[\]]*?\b[A-Za-z_]\w*)\s*\([^;{}()]*\)\s*;/g)) {
      const name = nameBeforeParams(match[1]);
      if (name && !/^(?:if|for|while|switch|return)$/.test(name)) symbols.push({ kind: "function", name, line: clean.slice(0, match.index).split("\n").length });
    }
  }
  return symbols;
}

function jsSymbols(lines) {
  const symbols = [];
  lines.forEach((text, index) => {
    const clean = stripComments(text, "js");
    let match = clean.match(/\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/);
    if (match) symbols.push({ kind: "function", name: match[1], line: index + 1 });
    if (!match && (match = clean.match(/\bclass\s+([A-Za-z_$][\w$]*)/))) symbols.push({ kind: "type", name: match[1], line: index + 1 });
    if (!match && (match = clean.match(/^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/))) symbols.push({ kind: "function", name: match[1], line: index + 1 });
  });
  return symbols;
}

function pySymbols(lines) {
  const symbols = [];
  lines.forEach((text, index) => {
    let match = text.match(/^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/);
    if (match) symbols.push({ kind: "function", name: match[1], line: index + 1 });
    else if ((match = text.match(/^\s*class\s+([A-Za-z_]\w*)/))) symbols.push({ kind: "type", name: match[1], line: index + 1 });
  });
  return symbols;
}

function goSymbols(lines) {
  const symbols = [];
  lines.forEach((text, index) => {
    let match = text.match(/^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*\(/);
    if (match) symbols.push({ kind: "function", name: match[1], line: index + 1 });
    else if ((match = text.match(/^type\s+([A-Za-z_]\w*)\b/))) symbols.push({ kind: "type", name: match[1], line: index + 1 });
  });
  return symbols;
}

function rustSymbols(lines) {
  const symbols = [];
  lines.forEach((text, index) => {
    let match = text.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?fn\s+([a-z_]\w*)/);
    if (match) symbols.push({ kind: "function", name: match[1], line: index + 1 });
    else if ((match = text.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:struct|enum|trait)\s+([A-Z]\w*)/))) symbols.push({ kind: "type", name: match[1], line: index + 1 });
  });
  return symbols;
}

function javaSymbols(lines) {
  const symbols = [];
  lines.forEach((text, index) => {
    let match = text.match(/^\s*(?:public|private|protected|static|final|synchronized|abstract|native|\s)+[\w<>\[\],\s]+\s+([a-z_]\w*)\s*\([^;]*\)\s*(?:throws [\w, ]+)?\s*\{/);
    if (match) symbols.push({ kind: "function", name: match[1], line: index + 1 });
    else if ((match = text.match(/\b(?:class|interface|enum)\s+([A-Z]\w*)/))) symbols.push({ kind: "type", name: match[1], line: index + 1 });
  });
  return symbols;
}

const SYMBOLS = { c: cSymbols, cpp: cSymbols, objc: jsSymbols, javascript: jsSymbols, typescript: jsSymbols, python: pySymbols, go: goSymbols, rust: rustSymbols, java: javaSymbols, kotlin: javaSymbols };

function importsOf(text, file, byPath) {
  const found = new Set();
  const clean = stripComments(text, file.language);
  if (file.language === "c" || file.language === "cpp" || file.language === "objc") {
    for (const match of clean.matchAll(/#\s*include\s*"([^"]+)"/g)) {
      // A quoted include is written relative to the including file or to the root of the project.
      // When neither matches, the name alone picks the file, as a compiler's include path would.
      const here = toPosix(join(file.dir, match[1]));
      const named = [...byPath].filter((path) => path.endsWith("/" + match[1]) || path.endsWith("/" + basename(match[1])));
      const target = byPath.has(here) ? here : byPath.has(match[1]) ? match[1] : named.length === 1 ? named[0] : named.find((path) => path.startsWith(file.dir + "/"));
      if (target) found.add(target);
    }
  } else if (["javascript", "typescript"].includes(file.language)) {
    for (const match of clean.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["'](\.{1,2}\/[^"']+)["']/g)) {
      const base = toPosix(join(file.dir, match[1]));
      const target = [base, base + ".ts", base + ".tsx", base + ".js", base + ".mjs", base + ".jsx", base + "/index.ts", base + "/index.js"].find((path) => byPath.has(path));
      if (target) found.add(target);
    }
  } else if (file.language === "python") {
    for (const match of clean.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) {
      const parts = (match[1] || match[2]).split(".");
      const candidates = [];
      for (let take = parts.length; take > 0; take--) {
        const tail = parts.slice(parts.length - take).join("/");
        for (const prefix of ["", "src/", "lib/", file.dir + "/"]) candidates.push(prefix + tail + ".py", prefix + tail + "/__init__.py");
      }
      const target = candidates.find((path) => byPath.has(path));
      if (target) found.add(target);
    }
  } else if (file.language === "go") {
    for (const match of clean.matchAll(/"([^"]+)"/g)) {
      const parts = match[1].split("/");
      const tail = parts.join("/");
      const target = [...byPath].find((path) => path.endsWith(".go") && dirname(path).split("/").slice(-parts.length).join("/") === tail);
      if (target) found.add(target);
    }
  } else if (file.language === "rust") {
    for (const match of clean.matchAll(/\buse\s+crate::([\w:]+)/g)) {
      const base = "src/" + match[1].replace(/::/g, "/");
      const target = [base + ".rs", base + "/mod.rs", base + ".rs"].find((path) => byPath.has(path));
      if (target) found.add(target);
    }
  }
  return [...found].filter((path) => path !== file.path);
}

const all = listFiles().map((path) => ({ path, category: classify(path) })).filter((entry) => entry.category);
const byPath = new Set(all.map((entry) => entry.path));
const files = [];
const documents = [];
for (const entry of all) {
  const full = join(root, entry.path);
  if (!existsSync(full) || !statSync(full).isFile()) continue;
  if (entry.category !== "code") {
    documents.push({ path: entry.path, category: entry.category });
    continue;
  }
  const language = CODE[extname(entry.path).toLowerCase()];
  const size = statSync(full).size;
  if (size > MAX_BYTES) {
    files.push({ path: entry.path, language, tooLarge: true });
    continue;
  }
  const text = readFileSync(full, "utf8");
  const lines = text.split("\n");
  const file = { path: entry.path, dir: toPosix(dirname(entry.path)), language };
  file.lines = lines.length;
  file.loc = stripComments(text, language).split("\n").filter((line) => line.trim()).length;
  file.symbols = (SYMBOLS[language] ?? (() => []))(lines).filter((symbol) => symbol.name && !/^(?:if|for|while|switch|return|sizeof)$/.test(symbol.name));
  file.imports = importsOf(text, file, byPath);
  files.push(file);
}

const isTest = (path) => /(^|\/)(tests?|fuzzer|testdata)\//.test(path) || /(^|\/)test_[^/]*\.\w+$/.test(path) || /\.(test|spec)\.\w+$/.test(path);
// One name may exist as a plain version and as several platform-specific versions; keep the plain one.
const VARIANT = /_(?:sse2|sse41|avx2|avx512|neon|msa|mips32|mips_dsp_r2|aarch64|arm|win32|x86|vsx|altivec)(?=\.\w+$)/;
const baseOf = (path) => path.replace(VARIANT, "");
const plain = new Set(files.filter((file) => !VARIANT.test(file.path)).map((file) => file.path));
const fileById = new Map();
for (const file of files) {
  const base = baseOf(file.path);
  if (base !== file.path && plain.has(base) && fileById.get(base)) file.variantOf = base;
  fileById.set(file.path, file);
}
for (const file of files) {
  file.imports = file.imports.map((path) => fileById.get(path)?.variantOf ?? path);
  file.imports = [...new Set(file.imports)];
}
const importedBy = new Map(files.map((file) => [file.path, []]));
for (const file of files) for (const target of file.imports) importedBy.get(target)?.push(file.path);
for (const file of files) {
  file.importedBy = importedBy.get(file.path);
  file.fanIn = new Set(file.importedBy).size;
  file.fanOut = new Set(file.imports).size;
}

const layers = given ? given.map((layer) => ({ name: layer.name, description: layer.description, prefixes: layer.prefixes })) : null;
const layerOf = (path) => {
  const segments = path.toLowerCase().split("/");
  segments.pop();
  if (layers) {
    const hit = layers.find((layer) => layer.prefixes.some((prefix) => path === prefix || path.startsWith(prefix)));
    if (hit) return hit.name;
    return "其他";
  }
  for (const [patterns, name] of LAYER_PATTERNS) {
    if (segments.some((segment) => patterns.includes(segment))) return name;
  }
  return "核心代码";
};
for (const file of files) {
  file.layer = layerOf(file.path);
  file.test = isTest(file.path);
}
const layerNames = [...new Set(files.map((file) => file.layer))];
const described = layers ?? LAYER_PATTERNS.map(([patterns, name, description]) => ({ name, description, prefixes: patterns.map((pattern) => pattern + "/") }));
const weight = new Map();
for (const file of files) for (const target of file.imports) {
  const other = fileById.get(target)?.layer;
  if (!other || other === file.layer) continue;
  const key = file.layer + "\u0000" + other;
  weight.set(key, (weight.get(key) ?? 0) + 1);
}
// Order layers so that a layer comes after the layers it depends on. That is the order to read them in.
const remaining = new Set(layerNames);
// Layers written after reading the code are listed in the order to read them.
const order = layers ? layers.map((layer) => layer.name) : [];
while (!layers && remaining.size) {
  const ready = [...remaining].filter((name) => ![...remaining].some((other) => other !== name && (weight.get(name + "\u0000" + other) ?? 0) > (weight.get(other + "\u0000" + name) ?? 0)));
  const pick = ready.sort((a, b) => (weight.get(b + "\u0000" + a) ?? 0) - (weight.get(a + "\u0000" + b) ?? 0))[0] ?? [...remaining][0];
  order.push(pick);
  remaining.delete(pick);
}
const describe = (name) => described.find((layer) => layer.name === name)?.description ?? (name === "其他" ? "没有归入任何一层的文件" : "项目的主体代码");

let changes = null;
if (wantChanges) {
  const changed = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean).map((line) => line.slice(3).trim().replace(/^"|"$/g, ""));
  const hit = new Set(changed);
  for (let grew = true; grew; ) {
    grew = false;
    for (const file of files) if (hit.has(file.path) && !file.variantOf) for (const user of file.importedBy) if (!hit.has(user)) { hit.add(user); grew = true; }
  }
  changes = { files: changed, affected: [...hit].filter((path) => !changed.includes(path)) };
}

const shown = files.filter((file) => !file.variantOf);
const graph = {
  project: root.split(sep).pop(),
  generatedAt: new Date().toISOString(),
  stats: {
    files: shown.length,
    variants: files.length - shown.length,
    documents: documents.filter((entry) => entry.category === "document").length,
    build: documents.filter((entry) => entry.category === "build" || entry.category === "script").length,
    loc: files.reduce((sum, file) => sum + (file.loc ?? 0), 0),
    symbols: files.reduce((sum, file) => sum + (file.symbols?.length ?? 0), 0),
    imports: files.reduce((sum, file) => sum + (file.imports?.length ?? 0), 0),
    languages: Object.entries(files.reduce((count, file) => ({ ...count, [file.language]: (count[file.language] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]),
  },
  layers: order.map((name) => ({
    name,
    description: describe(name),
    files: shown.filter((file) => file.layer === name && !file.test).length,
    tests: shown.filter((file) => file.layer === name && file.test).length,
    loc: files.filter((file) => file.layer === name).reduce((sum, file) => sum + (file.loc ?? 0), 0),
  })),
  files: shown.filter((file) => !file.test && !file.tooLarge).map((file) => ({
    path: file.path, name: basename(file.path), dir: file.dir, layer: file.layer, language: file.language, loc: file.loc, lines: file.lines,
    symbols: file.symbols.map((symbol) => [symbol.kind === "function" ? "f" : "t", symbol.name, symbol.line]),
    imports: file.imports.filter((path) => !fileById.get(path)?.test && !fileById.get(path)?.variantOf),
    importedBy: file.importedBy.filter((path) => !fileById.get(path)?.test && !fileById.get(path)?.variantOf),
    variants: files.filter((other) => other.variantOf === file.path).length,
  })),
  changes,
};
return graph;
}

// Run directly, the scanner writes the graph to a file and prints one line per layer.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const args = process.argv.slice(2);
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const root = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--")) ?? ".";
if (!existsSync(resolve(root))) {
  console.error("usage: node scripts/scan-repo.mjs <repo> [--out <repo-graph.json>] [--layers <layers.json>] [--changes]");
  process.exit(2);
}
const given = flag("--layers") ? JSON.parse(readFileSync(resolve(flag("--layers")), "utf8")) : null;
const layers = Array.isArray(given) ? given : given?.layers ?? null;
const graph = scanRepo(root, { layers, changes: args.includes("--changes") });
if (flag("--out")) writeFileSync(resolve(flag("--out")), JSON.stringify(graph));
const out = flag("--out") ? relative(process.cwd(), resolve(flag("--out"))) : "(not saved)";
console.log(`${graph.project}: ${graph.stats.files} source files (${graph.stats.variants} platform variants folded in), ${graph.stats.symbols} functions and types, ${graph.stats.imports} file dependencies, ${graph.stats.loc.toLocaleString("en-US")} lines of code`);
for (const layer of graph.layers) console.log(`  ${layer.name.padEnd(6)} ${String(layer.files).padStart(4)} files  ${String(layer.tests).padStart(3)} tests  ${layer.loc.toLocaleString("en-US").padStart(8)} lines   ${layer.description}`);
console.log(`wrote ${out}`);
}
