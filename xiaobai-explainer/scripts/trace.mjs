// Watch a figure in real time and print every change of its readout. Nothing is paused for a
// screenshot unless --shots is given, because pausing the page makes time-based motion look
// stalled when it is not.
// Usage: node scripts/trace.mjs <page.html> [--select <css>] [--seconds <n>] [--width <px>]
//                                  [--play] [--steps [<n>]] [--shots <dir>]
//   (no mode)  only watch: the figure must not move until something is clicked
//   --play     click "播放", then watch until the playback stops by itself;
//              with --pause, also pause after the second change, check that it holds, and resume
//   --steps n  click "单步" up to n times, waiting for each step to finish before the next
// Exit status is 1 when the page logged an error or the figure did not behave as asked.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromePort } from "./chrome-port.mjs";

const args = process.argv.slice(2);
const VALUE_FLAGS = new Set(["--select", "--seconds", "--width", "--shots", "--steps"]);
const options = { select: ".iso-plate", seconds: "20", width: "1280", shots: "", steps: "30" };
const rest = [];
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  if (VALUE_FLAGS.has(arg) && args[index + 1] !== undefined && !args[index + 1].startsWith("--")) options[arg.slice(2)] = args[++index];
  else if (arg.startsWith("--")) options[arg.slice(2)] = arg === "--steps" ? options.steps : "true";
  else rest.push(arg);
}
const page = rest[0];
const wantsPlay = options.play === "true";
const wantsPause = options.pause === "true";
const wantsSteps = options.steps !== "30" || args.includes("--steps");
if (!page || !existsSync(resolve(page)) || (wantsPlay && wantsSteps)) {
  console.error("usage: node scripts/trace.mjs <page.html> [--select <css>] [--seconds <n>] [--width <px>] [--play | --steps [<n>]] [--shots <dir>]");
  process.exit(2);
}

function chromePath() {
  const direct = [process.env.CHROME_PATH, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"].filter(Boolean);
  for (const root of [join(homedir(), "Library/Caches/ms-playwright"), join(homedir(), ".cache/ms-playwright")]) {
    if (!existsSync(root)) continue;
    for (const dir of readdirSync(root).sort().reverse()) {
      direct.push(join(root, dir, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"), join(root, dir, "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"), join(root, dir, "chrome-linux64/chrome"), join(root, dir, "chrome-linux/chrome"));
    }
  }
  for (const base of ["/usr/bin", "/usr/local/bin", "/snap/bin"]) direct.push(join(base, "chromium"), join(base, "chromium-browser"), join(base, "google-chrome"));
  return direct.find((path) => existsSync(path));
}

const binary = chromePath();
if (!binary) {
  console.error("trace: no Chrome found. Set CHROME_PATH.");
  process.exit(1);
}
const profile = mkdtempSync(join(tmpdir(), "tj-trace-"));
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
  const width = Number(options.width);
  const plate = `(()=>{const el=document.querySelector(${JSON.stringify(options.select)});if(!el)return null;return el.closest(".iso-plate")||el})()`;
  const reading = () => evaluate(`(()=>{const p=${plate};return ((p&&p.querySelector("[data-readout]"))||{}).textContent||""})()`);
  const state = () => evaluate(`(()=>{const p=${plate};const s=p&&p.querySelector(".iso-stage");return s?{busy:s.hasAttribute("data-busy"),playing:s.getAttribute("data-playing")==="true",count:((p.querySelector("[data-count]")||{}).textContent||"").trim()}:null})()`);
  const press = (selector) => evaluate(`(()=>{const b=(${plate}).querySelector(${JSON.stringify(selector)});if(!b)return false;b.click();return true})()`);
  const stamp = Date.now();
  const shot = async (name) => {
    if (!options.shots) return;
    mkdirSync(options.shots, { recursive: true });
    const rect = await evaluate(`(()=>{const r=(${plate}).getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height,scale:1}})()`);
    const image = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: rect.x, y: rect.y, width: rect.w, height: rect.h, scale: rect.scale } });
    writeFileSync(join(options.shots, `${name}.png`), Buffer.from(image.result.data, "base64"));
  };
  const at = () => `t+${((Date.now() - stamp) / 1000).toFixed(1)}s`;

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 2, mobile: width < 600 });
  await send("Page.navigate", { url: pathToFileURL(resolve(page)).href });
  await sleep(700);
  const found = await evaluate(`(()=>{const p=${plate};if(p)p.scrollIntoView({block:"center"});return !!p})()`);
  if (!found) {
    console.error(`trace: nothing matches ${options.select}`);
    finish(2);
  }
  await sleep(500);
  const sideways = await evaluate("document.documentElement.scrollWidth > innerWidth + 1");
  let failures = 0;

  // However the run continues, the figure has to stand still until something is clicked.
  const startText = await reading();
  await sleep(3200);
  const stillText = await reading();
  const after = await state();
  const movedByItself = after.busy || after.playing || stillText !== startText;
  console.log(`${at()}  ${startText}`);
  console.log(`moved by itself in ${((Date.now() - stamp) / 1000).toFixed(1)}s without a click: ${movedByItself ? "yes" : "no"} (${(after.count || "?").trim()})`);
  if (movedByItself) failures++;

  if (wantsPlay) {
    if (!(await press("[data-play]"))) {
      console.error("trace: this figure has no play button");
      finish(2);
    }
    let last = stillText;
    let changes = 0;
    let finished = false;
    while ((Date.now() - stamp) / 1000 < Number(options.seconds)) {
      await sleep(350);
      const text = await reading();
      const current = await state();
      if (text !== last) {
        last = text;
        changes++;
        console.log(`${at()}  ${text}   [${(current.count || "").trim()}]`);
        // Let the move that changed the reading get most of the way there before the shot.
        if (options.shots) {
          await sleep(650);
          await shot(`${String(changes).padStart(2, "0")}-${((Date.now() - stamp) / 1000).toFixed(1)}s`);
        }
        if (wantsPause && changes === 2) {
          await press("[data-play]");
          await sleep(250);
          const held = await state();
          const frozen = await reading();
          await sleep(2500);
          const later = await state();
          const kept = await reading();
          // A paused step is still in progress, only frozen, so only the reading and the
          // playing flag tell whether it held.
          const holds = !held.playing && !later.playing && kept === frozen;
          console.log(`pause: ${holds ? "held still for 2.5 s" : "did not hold"} (${kept})`);
          if (!holds) failures++;
          await press("[data-play]");
          last = kept;
        }
      }
      if (changes && !current.playing && !current.busy) { finished = true; break; }
    }
    console.log(`playback: ${changes} reading changes, ${finished ? "ran to the end and stopped by itself" : "still running when the time was up"}`);
    if (!changes) failures++;
  }

  if (wantsSteps) {
    let previous = (await state()).count;
    for (let index = 1; index <= Number(options.steps); index++) {
      if (!(await press("[data-step]"))) {
        console.error("trace: this figure has no step button");
        finish(2);
      }
      let current = await state();
      const limit = Date.now() + 12000;
      while (current.busy && Date.now() < limit) {
        await sleep(120);
        current = await state();
      }
      const text = await reading();
      console.log(`${at()}  after click ${index}: ${text}   [${(current.count || "").trim()}]`);
      await shot(`step-${String(index).padStart(2, "0")}`);
      const done = Number(String(current.count).split("/")[0]);
      const was = Number(String(previous).split("/")[0]);
      // After the last step the next click starts over, so the count is allowed to fall to 1.
      if (current.busy || (done !== was + 1 && !(done === 1 && was > 1))) failures++;
      previous = current.count;
      if (done === 1 && was > 1) break;
    }
    console.log(failures ? "stepping: a click did not advance exactly one step" : "stepping: every click advanced exactly one step");
  }

  console.log(sideways ? "scrolls sideways: yes" : "scrolls sideways: no");
  console.log(problems.length ? problems.join("\n") : "console: clean");
  finish(problems.length || failures ? 1 : 0);
} catch (error) {
  console.error(`trace: ${error.message}`);
  finish(1);
}
