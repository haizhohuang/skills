// Exercise the repository map of a page the way a reader would: select a file, read its panel,
// search, show every file, follow a link from the tour, and switch the level of detail.
// Usage: node scripts/trace-map.mjs <page.html> [--width <px>] [--shots <dir>] [--file <path>]
// Exit status is 1 when a step did not do what it should or the page logged an error.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromePort } from "./chrome-port.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const page = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--"));
if (!page || !existsSync(resolve(page))) {
  console.error("usage: node scripts/trace-map.mjs <page.html> [--width <px>] [--shots <dir>] [--file <path>]");
  process.exit(2);
}
const width = Number(flag("--width", "1280"));
const shots = flag("--shots", "");
const wanted = flag("--file", "");

function chromePath() {
  const direct = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"].filter(Boolean);
  for (const root of [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")]) {
    if (!existsSync(root)) continue;
    for (const dir of readdirSync(root).sort().reverse()) direct.push(join(root, dir, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"), join(root, dir, "chrome-linux64/chrome"));
  }
  return direct.find((path) => existsSync(path));
}

const binary = chromePath();
if (!binary) {
  console.error("trace-map: no Chrome found. Set CHROME_PATH.");
  process.exit(1);
}
const profile = mkdtempSync(join(tmpdir(), "tj-map-"));
const chrome = spawn(binary, ["--headless=new", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"]);
const port = await chromePort(chrome, profile);
const finish = (code) => {
  chrome.kill("SIGKILL");
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {}
  process.exit(code);
};

try {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const problems = [];
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data);
      pending.delete(data.id);
    } else if (data.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(data.params.type)) {
      problems.push(`console.${data.params.type}: ${data.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ").slice(0, 300)}`);
    } else if (data.method === "Runtime.exceptionThrown") {
      problems.push(`exception: ${(data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text).slice(0, 300)}`);
    }
  };
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const call = ++id;
      const timer = setTimeout(() => {
        pending.delete(call);
        fail(new Error(`Chrome did not answer ${method} within 60 s`));
      }, 60000);
      pending.set(call, (data) => {
        clearTimeout(timer);
        done(data);
      });
      socket.send(JSON.stringify({ id: call, method, params }));
    });
  const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const shot = async (name) => {
    if (!shots) return;
    mkdirSync(shots, { recursive: true });
    const rect = await evaluate(`(()=>{const r=document.getElementById("repo-map").getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,width:r.width,height:r.height,scale:1}})()`);
    const image = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...rect } });
    writeFileSync(join(shots, `${name}.png`), Buffer.from(image.result.data, "base64"));
  };
  const state = () => evaluate(`(()=>{
    const root = document.getElementById("repo-map");
    const panel = root.querySelector("[data-panel]");
    const name = (node) => node && node.getAttribute("aria-label");
    return {
      hasMap: !!root,
      total: JSON.parse(document.getElementById("repo-map-data").textContent).files.length,
      placed: [...root.querySelectorAll(".tj-node")].filter((node) => !node.hasAttribute("hidden")).length,
      picked: name(root.querySelector(".tj-node.is-picked")),
      links: root.querySelectorAll(".tj-link").length,
      panelTitle: panel.querySelector("h3")?.textContent || "",
      panelTags: [...panel.querySelectorAll(".tj-tags span")].map((node) => node.textContent),
      lessons: panel.querySelectorAll(".tj-lesson li").length,
      symbols: panel.querySelectorAll(".tj-symbols li").length,
      covered: [...panel.querySelectorAll(".tj-covered a")].map((node) => node.textContent),
      chips: panel.querySelectorAll(".tj-deps .tj-file").length,
      hits: root.querySelectorAll("[data-hits] .tj-hit").length,
      dimmed: root.querySelectorAll(".tj-node.is-dim").length,
      expand: root.querySelector("[data-expand]").textContent,
      height: root.querySelector(".tj-graph").getAttribute("viewBox"),
      sideways: document.documentElement.scrollWidth > innerWidth + 1,
    };
  })()`);
  let failures = 0;
  const expect = (ok, what, detail) => {
    console.log(`${ok ? "ok  " : "FAIL"}  ${what}${detail ? "  (" + detail + ")" : ""}`);
    if (!ok) failures++;
  };

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
  await send("Page.navigate", { url: pathToFileURL(resolve(page)).href });
  await sleep(900);
  await evaluate(`document.getElementById("repo-map").scrollIntoView({block:"start"})`);
  await sleep(300);
  await shot("map-at-rest");
  let seen = await state();
  expect(seen.hasMap, "the page has a repository map");
  expect(seen.placed > 0 && seen.placed < seen.total, "at rest the map shows only the files on the tour", `${seen.placed} placed`);
  expect(!seen.sideways, "the page does not scroll sideways", `${width}px wide`);

  // 1. Pick a file by clicking its node and read what the panel says about it.
  const pick = wanted || (await evaluate(`(()=>{const d=JSON.parse(document.getElementById("repo-map-data").textContent);const at=d.lessons ? Object.keys(d.lessons)[0] : 0;return d.files[at][0]})()`));
  await evaluate(`(()=>{const node=[...document.querySelectorAll("#repo-map .tj-node")].find((node)=>node.querySelector("title").textContent===${JSON.stringify(pick)});node.dispatchEvent(new MouseEvent("click",{bubbles:true}));return !!node})()`);
  await sleep(200);
  seen = await state();
  expect(seen.picked?.startsWith(pick), "clicking a file selects it", seen.picked || "nothing selected");
  expect(seen.panelTitle === pick.split("/").pop(), "the panel names the file", seen.panelTitle);
  expect(seen.lessons > 0, "the panel lists the lesson for the file", `${seen.lessons} sections`);
  expect(seen.symbols > 0, "the panel lists its functions and types", `${seen.symbols}`);
  expect(seen.chips > 0, "the panel lists its dependencies", `${seen.chips}`);
  await shot("map-file-selected");

  // 2. Search by the name of a function.
  const symbol = await evaluate(`(()=>{const d=JSON.parse(document.getElementById("repo-map-data").textContent);return d.files.flatMap((file)=>file[4]).find((symbol)=>symbol[0]===0)[1]})()`);
  await evaluate(`(()=>{const box=document.querySelector("#repo-map .tj-search");box.value=${JSON.stringify(symbol)};box.dispatchEvent(new Event("input",{bubbles:true}));return 1})()`);
  await sleep(250);
  seen = await state();
  expect(seen.hits > 0, "searching for a function offers results", `${symbol}: ${seen.hits}`);
  expect(seen.dimmed > 0, "files that do not match the search are faded", `${seen.dimmed} faded`);
  await evaluate(`document.querySelector("#repo-map [data-hits] .tj-hit").click()`);
  await sleep(200);
  seen = await state();
  expect(Boolean(seen.picked), "choosing a result selects a file", seen.picked || "nothing selected");
  await shot("map-search");
  await evaluate(`(()=>{const box=document.querySelector("#repo-map .tj-search");box.value="";box.dispatchEvent(new Event("input",{bubbles:true}));return 1})()`);

  // 3. The button switches between the files on the tour and every file. A search that matched a
  //    file outside the tour has already shown every file, so either direction is a valid change.
  const before = await state();
  await evaluate(`document.querySelector("#repo-map [data-expand]").click()`);
  await sleep(250);
  const after = await state();
  expect(after.placed !== before.placed, "the button switches between the tour's files and every file", `${before.placed} to ${after.placed}`);
  if (after.placed < before.placed) {
    await evaluate(`document.querySelector("#repo-map [data-expand]").click()`);
    await sleep(250);
  }
  await shot("map-all-files");
  await evaluate(`(()=>{const node=[...document.querySelectorAll("#repo-map .tj-node")].find((node)=>node.querySelector("title").textContent===${JSON.stringify(pick)});node.dispatchEvent(new MouseEvent("click",{bubbles:true}));return 1})()`);
  await sleep(200);
  seen = await state();
  expect(seen.links > 0, "a file with dependencies has them drawn", `${seen.links} links`);
  expect(seen.placed === seen.total, "every file is on the map in the full view", `${seen.placed} of ${seen.total}`);

  // 4. A tour step names a file; clicking the name selects it on the map.
  const chip = await evaluate(`(()=>{const named=document.querySelector(".tj-tour [data-path]");if(!named)return null;named.click();return named.dataset.path})()`);
  await sleep(400);
  seen = await state();
  expect(Boolean(chip) && seen.picked?.startsWith(chip), "a file named in the tour can be opened from there", `${chip} -> ${seen.picked}`);

  // 5. The level of detail hides the source excerpts and shows them again.
  const visibility = async (detail) => {
    await evaluate(`document.querySelector('[data-detail-button="${detail}"]').click()`);
    await sleep(100);
    return evaluate(`(()=>{const block=document.querySelector(".ev");return block ? getComputedStyle(block).display : "none"})()`);
  };
  expect((await visibility("brief")) === "none", "brief detail hides source excerpts");
  expect((await visibility("full")) !== "none", "full detail shows source excerpts");

  console.log(problems.length ? problems.join("\n") : "console: clean");
  finish(problems.length || failures ? 1 : 0);
} catch (error) {
  console.error(`trace-map: ${error.message}`);
  finish(1);
}
