// The repository overview of a page: a map of every source file grouped by architectural layer,
// a search box, a panel that explains the selected file, and the smaller pieces around them.
// The map follows the idea of Understand-Anything's dashboard: file nodes, dependency edges,
// layers, a guided tour and a lesson for each file on the tour.
const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const number = (value) => Number(value).toLocaleString("en-US");

const NODE = { width: 196, height: 26, gapX: 8, gapY: 8 };
const GUTTER = 116;
const WIDTH = 740;
const COLUMNS = Math.floor((WIDTH - GUTTER - 16) / (NODE.width + NODE.gapX));
const HEADER = 40;
// One colour per layer, in reading order. Colour here carries meaning: which layer a file is in.
const COLOURS = ["#2a6a4c", "#1f6f78", "#2f5f8f", "#5b4f8a", "#8a5a2b", "#5f6b62", "#7a6a5c", "#8c8c8c"];

// Lay each layer's files out in rows, top to bottom in reading order. With `key` given, only the
// files on the tour are placed, which keeps the first view of a large project readable.
export function repoMapLayout(files, order, layers, key) {
  const place = (onlyKey) => {
    const at = new Map();
    const bands = new Map();
    let y = 14;
    for (const layer of layers) {
      const members = order.filter((index) => files[index].layer === layer.name && (!onlyKey || key.has(files[index].path)));
      if (!members.length) continue;
      const height = HEADER + Math.ceil(members.length / COLUMNS) * (NODE.height + NODE.gapY) + 8;
      bands.set(layer.name, { y, height });
      members.forEach((index, seat) => {
        at.set(index, { x: GUTTER + 8 + (seat % COLUMNS) * (NODE.width + NODE.gapX), y: y + HEADER + Math.floor(seat / COLUMNS) * (NODE.height + NODE.gapY) });
      });
      y += height + 10;
    }
    return { at, bands, height: y + 6 };
  };
  return { brief: place(true), full: place(false) };
}

const shortName = (name) => (name.length > 24 ? name.slice(0, 23) + "…" : name);

export function repoMapHtml({ graph, lessons = {}, keyPaths = [], covered = {} }) {
  const files = graph.files;
  const key = new Set([...keyPaths, ...Object.keys(lessons)]);
  for (const file of [...files].sort((a, b) => b.importedBy.length - a.importedBy.length).slice(0, 5)) key.add(file.path);
  const colourOf = (name) => COLOURS[graph.layers.findIndex((layer) => layer.name === name) % COLOURS.length];
  // A file with a lesson comes first, then the others on the tour, then the rest, each by how many files need it.
  const rank = (file) => (key.has(file.path) ? 0 : 10000) + (lessons[file.path] ? 0 : 5000) - Math.min(file.importedBy.length, 4000);
  const order = files.map((_, index) => index).sort((a, b) => rank(files[a]) - rank(files[b]) || files[a].path.localeCompare(files[b].path));
  const layout = repoMapLayout(files, order, graph.layers, key);

  const bands = graph.layers.filter((layer) => layout.full.bands.has(layer.name)).map((layer) => {
    const style = `style="--band:${colourOf(layer.name)}"`;
    const members = layout.brief.bands.has(layer.name) ? layout.brief.at.size : 0;
    const keyCount = order.filter((index) => files[index].layer === layer.name && key.has(files[index].path)).length;
    return `<g class="tj-band" data-band="${esc(layer.name)}" data-ky="${layout.brief.bands.get(layer.name)?.y ?? ""}" data-kh="${layout.brief.bands.get(layer.name)?.height ?? ""}" data-fy="${layout.full.bands.get(layer.name).y}" data-fh="${layout.full.bands.get(layer.name).height}"${style}><rect class="tj-band-bg" x="8" width="${WIDTH - 16}" rx="10"/><text class="tj-band-name" x="22">${esc(layer.name)}</text><text class="tj-band-meta" data-role="key" x="${WIDTH - 22}" text-anchor="end">${keyCount} 个重点文件</text><text class="tj-band-meta" data-role="full" x="${WIDTH - 22}" text-anchor="end">${layer.files} 个文件，${number(layer.loc)} 行</text></g>`;
  }).join("");

  const nodes = order.map((index) => {
    const file = files[index];
    const brief = layout.brief.at.get(index);
    const full = layout.full.at.get(index);
    return `<g class="tj-node${key.has(file.path) ? "" : " is-extra"}" data-i="${index}" data-kx="${brief?.x ?? ""}" data-ky="${brief?.y ?? ""}" data-fx="${full.x}" data-fy="${full.y}"${brief ? "" : " hidden"} style="--band:${colourOf(file.layer)}" tabindex="0" role="button" aria-label="${esc(file.path)}，${esc(file.layer)}"><title>${esc(file.path)}</title><rect width="${NODE.width}" height="${NODE.height}" rx="6"/><text class="tj-node-name" x="9" y="17">${esc(shortName(file.name))}</text>${file.variants ? `<text class="tj-node-more" x="${NODE.width - 8}" y="17" text-anchor="end">+${file.variants}</text>` : ""}</g>`;
  }).join("");

  const legend = graph.layers.filter((layer) => layout.full.bands.has(layer.name)).map((layer) => `<span class="tj-key"><i class="tj-dot" style="--band:${colourOf(layer.name)}"></i>${esc(layer.name)}</span>`).join("");
  // Paths become list positions, so the page carries each dependency as a number.
  const seat = new Map(files.map((file, index) => [file.path, index]));
  const data = files.map((file) => [
    file.path, graph.layers.findIndex((layer) => layer.name === file.layer), file.loc ?? 0, file.variants ?? 0,
    (file.symbols ?? []).map((symbol) => [symbol[0] === "f" ? 0 : 1, symbol[1], symbol[2]]),
    (file.imports ?? []).filter((path) => seat.has(path)).map((path) => seat.get(path)),
    (file.importedBy ?? []).filter((path) => seat.has(path)).map((path) => seat.get(path)),
  ]);
  const taught = Object.fromEntries(Object.entries(lessons).filter(([path]) => seat.has(path)).map(([path, lesson]) => [seat.get(path), [lesson.overview ?? "", (lesson.sections ?? []).map((section) => [section.title ?? "", section.range ?? [0, 0], section.explanation ?? "", section.code ?? ""])]]));
  const linked = Object.fromEntries(Object.entries(covered).filter(([path]) => seat.has(path)).map(([path, list]) => [seat.get(path), list]));
  const payload = JSON.stringify({ files: data, layers: graph.layers.map((layer) => layer.name), lessons: taught, covered: linked, total: graph.stats.files }).replace(/</g, "\\u003c");

  return `<div class="tj-map" id="repo-map">
  <div class="tj-map-bar">
    <input class="tj-search" type="search" placeholder="搜索文件、函数或类型" aria-label="在仓库里搜索文件、函数或类型" autocomplete="off" spellcheck="false">
    <button type="button" class="tj-button" data-expand aria-pressed="false">显示全部 ${graph.stats.files} 个文件</button>
  </div>
  <ul class="tj-hits" data-hits hidden></ul>
  <svg class="tj-graph" viewBox="0 0 ${WIDTH} ${layout.brief.height}" role="group" aria-label="仓库地图：按层次分组的文件"><g data-part="bands">${bands}</g><g data-part="links"></g><g data-part="nodes">${nodes}</g></svg>
  <div class="tj-legend">${legend}<span class="tj-legend-note">点一个文件查看它的依赖：实线是它用到的，虚线是用到它的</span></div>
  <aside class="tj-panel" data-panel aria-live="polite"><p class="tj-panel-empty">点一个文件，看它的作用、逐段讲解、函数和依赖。</p></aside>
</div>
<script type="application/json" id="repo-map-data">${payload}</script>`;
}

export const REPO_MAP_JS = `
{
  const root = document.getElementById("repo-map");
  if (root) {
    const DATA = JSON.parse(document.getElementById("repo-map-data").textContent);
    const FILES = DATA.files.map(([path, layer, loc, variants, symbols, imports, importedBy], index) => ({ index, path, layer, loc, variants, symbols, imports, importedBy, name: path.split("/").pop(), dir: path.split("/").slice(0, -1).join("/") }));
    const search = root.querySelector(".tj-search");
    const hits = root.querySelector("[data-hits]");
    const expand = root.querySelector("[data-expand]");
    const graph = root.querySelector(".tj-graph");
    const links = root.querySelector('[data-part="links"]');
    const panel = root.querySelector("[data-panel]");
    const nodes = [...root.querySelectorAll(".tj-node")];
    const KINDS = ["函数", "类型"];
    const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const show = (node, on) => node.toggleAttribute("hidden", !on);
    const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    let selected = -1;
    let full = false;
    let query = "";
    const nodeOf = (index) => nodes.find((node) => Number(node.dataset.i) === index);
    const centre = (index) => {
      const node = nodeOf(index);
      return node ? [Number(node.dataset.x) + 98, Number(node.dataset.y) + 13] : [0, 0];
    };
    // The brief map places only the files on the tour; the full map places every file.
    const layout = (everything) => {
      full = everything;
      let bottom = 0;
      for (const band of root.querySelectorAll(".tj-band")) {
        const y = Number(everything ? band.dataset.fy : band.dataset.ky);
        const height = Number(everything ? band.dataset.fh : band.dataset.kh);
        band.querySelector(".tj-band-bg").setAttribute("y", y);
        band.querySelector(".tj-band-bg").setAttribute("height", height);
        for (const text of band.querySelectorAll("text")) {
          text.setAttribute("y", y + 25);
          if (text.dataset.role) text.setAttribute("visibility", text.dataset.role === (everything ? "full" : "key") ? "visible" : "hidden");
        }
        if (y >= 0) bottom = Math.max(bottom, y + height);
        band.setAttribute("visibility", y >= 0 ? "visible" : "hidden");
      }
      for (const node of nodes) {
        const x = everything ? node.dataset.fx : node.dataset.kx;
        const y = everything ? node.dataset.fy : node.dataset.ky;
        if (x === "") { show(node, false); continue; }
        node.dataset.x = x;
        node.dataset.y = y;
        node.setAttribute("transform", "translate(" + x + " " + y + ")");
        show(node, true);
      }
      graph.setAttribute("viewBox", "0 0 740 " + Math.ceil(bottom + 12));
      expand.textContent = everything ? "只看重点文件" : "显示全部 " + DATA.total + " 个文件";
      expand.setAttribute("aria-pressed", String(everything));
      if (selected >= 0) draw(selected);
    };
    // Draw the selected file's dependencies and fade everything that is not next to it.
    const draw = (index) => {
      links.innerHTML = "";
      for (const node of nodes) { node.classList.remove("is-near", "is-far", "is-picked"); }
      const from = centre(index);
      const near = new Set([index]);
      for (const other of [...FILES[index].imports, ...FILES[index].importedBy]) near.add(other);
      for (const other of FILES[index].imports) {
        const to = centre(other);
        links.insertAdjacentHTML("beforeend", '<path class="tj-link" d="M' + from[0] + " " + from[1] + "C" + (from[0] + to[0]) / 2 + " " + from[1] + " " + (from[0] + to[0]) / 2 + " " + to[1] + " " + to[0] + " " + to[1] + '"/>');
      }
      for (const other of FILES[index].importedBy) {
        const to = centre(other);
        links.insertAdjacentHTML("beforeend", '<path class="tj-link is-back" d="M' + to[0] + " " + to[1] + "C" + (from[0] + to[0]) / 2 + " " + to[1] + " " + (from[0] + to[0]) / 2 + " " + from[1] + " " + from[0] + " " + from[1] + '"/>');
      }
      for (const node of nodes) node.classList.add(near.has(Number(node.dataset.i)) ? "is-near" : "is-far");
      nodeOf(index)?.classList.add("is-picked");
    };
    const chip = (index) => '<button type="button" class="tj-file" data-file="' + index + '" title="' + escape(FILES[index].path) + '">' + escape(FILES[index].name) + "</button>";
    const describe = (index) => {
      const file = FILES[index];
      const lesson = DATA.lessons[index];
      const counts = file.symbols.reduce((total, symbol) => { total[symbol[0]] = (total[symbol[0]] ?? 0) + 1; return total; }, {});
      let html = '<header class="tj-panel-head"><h3>' + escape(file.name) + "</h3><code>" + escape(file.dir) + "</code>";
      html += '<p class="tj-tags"><span>' + escape(DATA.layers[file.layer]) + "</span><span>" + file.loc.toLocaleString("en-US") + " 行</span>";
      if (counts[0]) html += "<span>函数 " + counts[0] + " 个</span>";
      if (counts[1]) html += "<span>类型 " + counts[1] + " 个</span>";
      if (file.variants) html += "<span>另有 " + file.variants + " 个平台专用版本</span>";
      html += "</p></header>";
      html += '<p class="tj-overview">' + (lesson?.[0] || "这个文件还没有讲解。可以先看它的函数和依赖。") + "</p>";
      if (lesson && lesson[1].length) {
        html += '<section class="tj-lesson"><h4>逐段讲解</h4><ol>';
        for (const [title, range, explanation, code] of lesson[1]) {
          html += "<li><b>" + escape(title || "这一段") + '</b><span class="tj-range">第 ' + range[0] + (range[1] > range[0] ? "–" + range[1] : "") + " 行</span><p>" + explanation + "</p>";
          if (code) html += "<details><summary>看这一段的代码</summary><pre>" + escape(code) + "</pre></details>";
          html += "</li>";
        }
        html += "</ol></section>";
      }
      html += '<section class="tj-deps"><h4>依赖</h4>';
      html += '<p><span class="tj-dep-name">它用到</span>' + (file.imports.length ? file.imports.map(chip).join("") : '<span class="tj-none">项目内没有别的文件</span>') + "</p>";
      html += '<p><span class="tj-dep-name">用到它的</span>' + (file.importedBy.length ? file.importedBy.map(chip).join("") : '<span class="tj-none">暂时没有</span>') + "</p></section>";
      const listed = file.symbols.slice().sort((a, b) => a[2] - b[2]);
      const limit = 14;
      html += '<section class="tj-symbols"><h4>函数与类型</h4><ul>' + listed.map((symbol, at) => "<li" + (at >= limit ? " hidden" : "") + '><span class="tj-kind' + (symbol[0] ? " tj-kind-t" : "") + '">' + KINDS[symbol[0]] + "</span>" + escape(symbol[1]) + '<code>第 ' + symbol[2] + " 行</code></li>").join("") + "</ul>";
      if (listed.length > limit) html += '<button type="button" class="tj-more" data-more>展开其余 ' + (listed.length - limit) + " 个</button>";
      html += "</section>";
      const covered = DATA.covered[index] ?? [];
      if (covered.length) html += '<section class="tj-covered"><h4>本文讲到它的地方</h4><ul>' + covered.map(([id, title]) => '<li><a href="#' + id + '">' + escape(title) + "</a></li>").join("") + "</ul></section>";
      return html;
    };
    const select = (index, scroll) => {
      selected = index;
      draw(index);
      panel.innerHTML = describe(index);
      if (scroll) panel.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    };
    const results = (needle) => {
      const out = [];
      for (const file of FILES) if (file.path.toLowerCase().includes(needle)) out.push({ index: file.index, label: file.path, kind: "文件" });
      for (const file of FILES) {
        for (const symbol of file.symbols) if (symbol[1].toLowerCase().includes(needle)) out.push({ index: file.index, label: symbol[1] + " · " + file.path + " 第 " + symbol[2] + " 行", kind: KINDS[symbol[0]] });
        if (out.length > 40) break;
      }
      return out.slice(0, 10);
    };
    const filter = () => {
      const needle = query.trim().toLowerCase();
      const matches = (file) => file.path.toLowerCase().includes(needle) || file.symbols.some((symbol) => symbol[1].toLowerCase().includes(needle));
      if (needle && !full && FILES.some((file) => matches(file) && nodeOf(file.index)?.classList.contains("is-extra"))) layout(true);
      for (const node of nodes) node.classList.toggle("is-dim", Boolean(needle) && !matches(FILES[Number(node.dataset.i)]));
      hits.innerHTML = (needle ? results(needle) : []).map((item) => '<li><button type="button" class="tj-hit" data-hit="' + item.index + '"><span class="tj-kind' + (item.kind === "类型" ? " tj-kind-t" : "") + '">' + item.kind + "</span>" + escape(item.label) + "</button></li>").join("");
      hits.toggleAttribute("hidden", !needle);
    };
    root.addEventListener("click", (event) => {
      const hit = event.target.closest("[data-hit]");
      if (hit) { select(Number(hit.dataset.hit), true); hits.toggleAttribute("hidden", true); return; }
      if (event.target.closest("[data-expand]")) { layout(!full); return; }
      const more = event.target.closest("[data-more]");
      if (more) { for (const item of panel.querySelectorAll(".tj-symbols li")) show(item, true); show(more, false); return; }
      const named = event.target.closest("[data-file]");
      if (named) { select(Number(named.dataset.file), false); return; }
      const node = event.target.closest(".tj-node");
      if (node) select(Number(node.dataset.i), false);
    });
    root.addEventListener("keydown", (event) => {
      const node = event.target.closest(".tj-node");
      if (node && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); select(Number(node.dataset.i), true); }
      if (event.target === search && event.key === "Enter") { const first = hits.querySelector("[data-hit]"); if (first) select(Number(first.dataset.hit), true); }
      if (event.key === "Escape" && event.target === search) { search.value = ""; query = ""; filter(); }
    });
    search.addEventListener("input", () => { query = search.value; filter(); });
    // A tour step, a flow or a concept card names a file; clicking the name selects it on the map.
    document.addEventListener("click", (event) => {
      const named = event.target.closest("[data-path]");
      if (!named) return;
      const index = FILES.findIndex((file) => file.path === named.dataset.path);
      if (index < 0) return;
      if (nodeOf(index)?.classList.contains("is-extra") && !full) layout(true);
      select(index, false);
      root.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    });
    layout(false);
  }
}
`;

export const REPO_CSS = `
.tj [id]{scroll-margin-top:64px}
.tj .tj-toc{margin:0 0 40px;padding:18px 20px;border:1px solid var(--green-wash);border-radius:10px;max-width:640px}
.tj .tj-toc b{display:block;margin-bottom:6px;font-size:15px;color:var(--green-ink)}
.tj .tj-toc ol{margin:0;padding-left:22px;line-height:1.9}
.tj .tj-toc a{color:var(--ink);text-decoration:none;border-bottom:1px solid var(--green-wash)}
.tj .tj-toc a:hover{border-bottom-color:var(--green)}
.tj .tj-detail{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 12px;font-size:14px;color:var(--ink-soft)}
.tj .tj-detail button{padding:3px 12px;border:1px solid var(--anatomy-lo);border-radius:999px;background:var(--card);color:var(--ink-soft);font:500 13px/20px var(--cjk);cursor:pointer}
.tj .tj-detail button[aria-pressed="true"]{background:var(--green-ink);border-color:var(--green-ink);color:#fbfcfa}
.tj .tj-detail button:focus-visible{outline:1px solid var(--green);outline-offset:2px}
.tj .tj-stats{display:flex;flex-wrap:wrap;gap:8px 26px;margin:0 0 8px;padding:0;list-style:none;font-size:15px;color:var(--ink-soft)}
.tj .tj-stats b{color:var(--ink);font-weight:700}
.tj .tj-map{margin:30px 0 34px}
.tj .tj-map-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}
.tj .tj-search{flex:1 1 260px;min-width:0;padding:8px 14px;border:1px solid var(--anatomy-lo);border-radius:999px;background:var(--card);color:var(--ink);font:15px/22px var(--cjk)}
.tj .tj-search:focus-visible{outline:1px solid var(--green);outline-offset:2px}
.tj .tj-hits{margin:0 0 10px;padding:6px;border:1px solid var(--green-wash);border-radius:10px;background:var(--card);list-style:none;max-height:300px;overflow:auto}
.tj .tj-hit{display:block;width:100%;padding:6px 10px;border:0;border-radius:6px;background:none;color:var(--ink);font:13px/20px var(--anatomy-mono);text-align:left;cursor:pointer}
.tj .tj-hit:hover{background:var(--green-wash)}
.tj .tj-hit:focus-visible{outline:1px solid var(--green);outline-offset:-1px}
.tj .tj-graph{display:block;width:100%;height:auto;border:1px solid var(--green-wash);border-radius:12px;background:var(--card)}
.tj .tj-band-bg{fill:var(--band);fill-opacity:.07;stroke:var(--band);stroke-opacity:.45;stroke-width:1}
.tj .tj-band-name{fill:var(--band);font:700 13px var(--cjk)}
.tj .tj-band-meta{fill:var(--ink-faint);font:11px var(--cjk)}
.tj .tj-node{cursor:pointer;outline:none}
.tj .tj-node rect{fill:var(--card);stroke:var(--band);stroke-width:1.1}
.tj .tj-node-name{fill:var(--ink);font:12px var(--anatomy-mono)}
.tj .tj-node-more{fill:var(--ink-faint);font:11px var(--anatomy-mono)}
.tj .tj-node:hover rect,.tj .tj-node:focus-visible rect{stroke-width:2;fill:var(--green-wash)}
.tj .tj-node.is-picked rect{fill:var(--band);stroke-width:2}
.tj .tj-node.is-picked text{fill:#fbfcfa}
.tj .tj-node.is-far,.tj .tj-node.is-dim{opacity:.3}
.tj .tj-link{fill:none;stroke:var(--green);stroke-width:1.6;stroke-linecap:round;opacity:.9}
.tj .tj-link.is-back{stroke:var(--amber);stroke-dasharray:5 4}
.tj .tj-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin:10px 2px 0;font-size:13px;color:var(--ink-soft)}
.tj .tj-key{display:inline-flex;align-items:center;gap:6px}
.tj .tj-dot{width:10px;height:10px;border-radius:50%;background:var(--band)}
.tj .tj-legend-note{color:var(--ink-faint)}
.tj .tj-panel{margin-top:14px;padding:18px 20px;border:1px solid var(--green-wash);border-radius:12px;background:var(--card)}
.tj .tj-panel-empty{margin:0;color:var(--ink-faint)}
.tj .tj-panel h3{margin:0;font-size:19px;line-height:1.4}
.tj .tj-panel h4{margin:22px 0 8px;font-size:14px;color:var(--green-ink)}
.tj .tj-panel-head code{font:12px/1.6 var(--anatomy-mono);color:var(--ink-soft)}
.tj .tj-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}
.tj .tj-tags span{padding:1px 9px;border-radius:999px;background:var(--green-wash);font-size:12px;color:var(--green-ink)}
.tj .tj-overview{margin:12px 0 0;line-height:1.8}
.tj .tj-lesson ol{margin:0;padding:0;list-style:none}
.tj .tj-lesson li{padding:12px 0;border-top:1px solid var(--green-wash)}
.tj .tj-lesson b{font-size:15px}
.tj .tj-range{margin-left:10px;font:12px var(--anatomy-mono);color:var(--ink-faint)}
.tj .tj-lesson p{margin:6px 0 0;line-height:1.75}
.tj .tj-lesson details{margin-top:8px}
.tj .tj-lesson summary{font-size:13px;color:var(--green-ink);cursor:pointer}
.tj .tj-lesson pre{margin:8px 0 0;padding:12px 14px;border-radius:8px;background:var(--code-bg);font:12.5px/1.6 var(--anatomy-mono);overflow-x:auto}
.tj .tj-deps p{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:0 0 8px}
.tj .tj-dep-name{flex:none;width:5em;font-size:13px;color:var(--ink-soft)}
.tj .tj-file{padding:1px 10px;border:1px solid var(--anatomy-lo);border-radius:999px;background:var(--card);color:var(--ink);font:12px/20px var(--anatomy-mono);cursor:pointer}
.tj .tj-file:hover{border-color:var(--green);color:var(--green-ink)}
.tj .tj-file:focus-visible{outline:1px solid var(--green);outline-offset:2px}
.tj .tj-none{font-size:13px;color:var(--ink-faint)}
.tj .tj-symbols ul{margin:0;padding:0;list-style:none}
.tj .tj-symbols li{padding:4px 0;border-top:1px solid var(--green-wash);font:13px/1.6 var(--anatomy-mono)}
.tj .tj-symbols li:first-child{border-top:0}
.tj .tj-symbols code{float:right;font-size:12px;color:var(--ink-faint)}
.tj .tj-kind{display:inline-block;min-width:2.8em;margin-right:8px;padding:0 6px;border-radius:4px;background:var(--green-wash);color:var(--green-ink);font:11px/18px var(--cjk);text-align:center}
.tj .tj-kind-t{background:var(--amber-wash);color:#6d3d0c}
.tj .tj-more{margin-top:8px;padding:2px 10px;border:1px solid var(--anatomy-lo);border-radius:999px;background:var(--card);color:var(--green-ink);font:12px/20px var(--cjk);cursor:pointer}
.tj .tj-covered ul{margin:0;padding-left:20px;line-height:1.8}
.tj .tj-covered a{color:var(--green-ink)}
.tj .tj-flow{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px 28px;margin:24px 0;list-style:none;padding:0}
.tj .tj-flow li{position:relative;flex:1 1 170px;padding:12px 14px;border:1px solid var(--green-wash);border-radius:10px;background:var(--card)}
.tj .tj-flow li:not(:last-child)::after{content:"";position:absolute;right:-20px;top:50%;width:10px;height:10px;border-top:1.5px solid var(--green);border-right:1.5px solid var(--green);transform:translateY(-50%) rotate(45deg)}
.tj .tj-flow b{display:block;font-size:15px}
.tj .tj-flow p{margin:4px 0 8px;font-size:14px;line-height:1.65;color:var(--ink-soft)}
.tj .tj-flow .tj-file{margin:2px 4px 2px 0}
.tj .tj-tour{margin:24px 0;max-width:640px;padding:0;list-style:none;counter-reset:step}
.tj .tj-tour li{position:relative;margin:0 0 18px;padding-left:44px;counter-increment:step}
.tj .tj-tour li::before{content:counter(step);position:absolute;left:0;top:1px;width:28px;height:28px;border-radius:50%;background:var(--green);color:#fbfcfa;font:700 14px/28px var(--cjk);text-align:center}
.tj .tj-tour b{display:block;font-size:17px}
.tj .tj-tour p{margin:4px 0 8px;line-height:1.75;color:var(--ink-soft)}
.tj .tj-tour .tj-file,.tj .tj-gloss .tj-file{margin:2px 4px 2px 0}
.tj .tj-gloss{margin:24px 0;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px}
.tj .tj-gloss article{padding:14px 16px;border-left:3px solid var(--green);border-radius:0 10px 10px 0;background:var(--green-wash)}
.tj .tj-gloss article[data-kind="code"]{border-left-color:var(--amber);background:var(--amber-wash)}
.tj .tj-gloss b{display:block;font-size:16px}
.tj .tj-gloss small{display:block;margin-bottom:6px;font-size:12px;color:var(--ink-faint)}
.tj .tj-gloss p{margin:6px 0 0;font-size:15px;line-height:1.7}
.tj[data-detail="brief"] .ev,.tj[data-detail="brief"] .cmd,.tj[data-detail="brief"] .tj-lesson details,.tj[data-detail="brief"] .tj-symbols{display:none}
@media (max-width:560px){
  .tj .tj-map{overflow-x:auto}
  .tj .tj-graph{min-width:640px}
  .tj .tj-legend-note{flex-basis:100%}
  .tj .tj-flow li{flex-basis:100%}
  .tj .tj-flow li:not(:last-child)::after{display:none}
}
`;

// A guided tour: an ordered list of steps, each naming the files it explains.
export function tourHtml(steps) {
  const chips = (paths) => (paths ?? []).map((path) => `<button type="button" class="tj-file" data-path="${esc(path)}" title="${esc(path)}">${esc(path.split("/").pop())}</button>`).join("");
  return `<ol class="tj-tour">${steps.map((step) => `<li><b>${esc(step.title)}</b><p>${step.description}</p>${step.files?.length ? `<div>${chips(step.files)}</div>` : ""}</li>`).join("")}</ol>`;
}

// A flow maps code onto a real process: each step says what happens and which files do it.
export function flowHtml(flows) {
  return flows.map((flow) => `<h3>${esc(flow.title)}</h3><ol class="tj-flow">${flow.steps.map((step) => `<li><b>${esc(step.title)}</b><p>${step.description}</p>${(step.files ?? []).map((path) => `<button type="button" class="tj-file" data-path="${esc(path)}" title="${esc(path)}">${esc(path.split("/").pop())}</button>`).join("")}</li>`).join("")}</ol>`).join("");
}

// Concept cards: the terms a reader meets in the article, and the patterns the code uses.
export function glossaryHtml(entries) {
  return `<div class="tj-gloss">${entries.map((entry) => `<article data-kind="${entry.kind ?? "idea"}"><b>${esc(entry.term)}</b><small>${entry.kind === "code" ? "代码里的写法" : "概念"}</small><p>${entry.description}</p>${entry.files?.length ? `<div>${entry.files.map((path) => `<button type="button" class="tj-file" data-path="${esc(path)}" title="${esc(path)}">${esc(path.split("/").pop())}</button>`).join("")}</div>` : ""}</article>`).join("")}</div>`;
}

export function tocHtml(items) {
  return `<nav class="tj-toc" aria-label="目录"><b>本文内容</b><ol>${items.map((item) => `<li><a href="#${esc(item.id)}">${esc(item.title)}</a></li>`).join("")}</ol></nav>`;
}

// Two levels of detail on one page: a reader who wants the ideas, and one who wants the source.
export const DETAIL_JS = `
{
  const buttons = [...document.querySelectorAll("[data-detail-button]")];
  const apply = (detail) => {
    document.body.setAttribute("data-detail", detail);
    for (const button of buttons) button.setAttribute("aria-pressed", String(button.dataset.detailButton === detail));
    try { localStorage.setItem("tj-detail", detail); } catch {}
  };
  let saved = "full";
  try { saved = localStorage.getItem("tj-detail") || "full"; } catch {}
  apply(saved === "brief" ? "brief" : "full");
  for (const button of buttons) button.addEventListener("click", () => apply(button.dataset.detailButton));
}
`;
