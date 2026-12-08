import * as k from "./iso-kit.mjs";
import { REPO_CSS } from "./repo-map.mjs";

export { k };
export const S = (paths, style) => k.solidSvg(paths, style);
export const L = (d, style) => k.lineSvg(d, style);
export const D = (points, style) => k.dotsSvg(points, style);
export const byDepth = (points, P) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
export const at = (P) => (point) => k.iso(point, P);

// Fit the camera to the points by width, then make the card exactly as tall as what is drawn,
// so a long, low machine does not float in a card with empty air above and below it.
export function fitArt(points, width, { pad = 30, azimuth = 45, elevation = 30, min = 180 } = {}) {
  const probe = k.fitProjection(points, width, 4000, { pad, azimuth, elevation });
  const ys = points.map((point) => k.iso(point, probe)[1]);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  return { P: { ...probe, origin: [probe.origin[0], probe.origin[1] - (top - pad)] }, width, height: Math.max(min, Math.ceil(bottom - top + pad * 2)) };
}

const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Anatomy craft.md section 3, "Base plate on feet": halo, four feet on flanges, the slab, a groove and four screws.
export function plateArt(P, plan, { plateH = 12, footH = 5, feet = 22, screws = 10, bevel = 1.6 } = {}) {
  const dot = at(P);
  const out = [`<path class="iso-halo" d="${k.haloOf(plan, -plateH - footH, plateH, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(plan, feet), P)) {
    out.push(S(k.cylinder(x, y, 7, -plateH - footH, 1.6, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 5.4, -plateH - footH + 1.6, footH - 1.6, P, 28), { tone: "mid" }));
  }
  out.push(S(k.slabOf(plan, -plateH, plateH, P, 8, bevel), { tone: "mid" }));
  out.push(L(k.planOutline(k.insetPlan(plan, 5), 0, P), { tone: "lo" }));
  const heads = k.corners(plan, screws);
  out.push(L(heads.map(([x, y]) => k.ring(x, y, 2.2, 0, P, 16)).join(""), { tone: "lo" }));
  out.push(D(heads.map(([x, y]) => dot([x, y, 0])), { size: 0.5 }));
  return out.join("");
}

// A knurled knob sitting on a face, with a seam under its cap.
export function knobArt(P, [x, y], z, { r = 6, h = 4, tone = "mid" } = {}) {
  return [
    S(k.cylinder(x, y, r, z, h, P, 32), { tone }),
    L(k.knurl(x, y, r, z, z + h, Math.round(r * 6), P), { tone: "lo" }),
    L(k.sideArc(x, y, r, z + h - 0.5, P, 24), { tone: "faint" }),
  ].join("");
}

export function pointerArt(P, [x, y], z, angle, length, tone = "hi") {
  return L(k.lineOnTop([x, y], [x + Math.cos(angle) * length, y + Math.sin(angle) * length], z, P), { tone });
}

// A post standing on a face: collar, shaft, cap.
export function postArt(P, [x, y], z0, top, { r = 2.6, collar = 4.2, cap = 1.2 } = {}) {
  return [
    S(k.cylinder(x, y, collar, z0, 1.6, P, 20), { tone: "mid" }),
    S(k.cylinder(x, y, r, z0 + 1.6, top - z0 - 1.6 - cap, P, 20), { tone: "mid", crease: "none" }),
    S(k.cylinder(x, y, r + 0.9, top - cap, cap, P, 20), { tone: "lo" }),
  ].join("");
}

// A four-walled tray: floor first, then the far walls, then the near walls, so contents go in between.
export function trayArt(P, tray, { z = 0, floor = 1.2, wall = 7, t = 3, tone = "mid" } = {}) {
  const plan = { ...tray, r: tray.r ?? 0 };
  const far = [
    { x: plan.x, y: plan.y, w: plan.w, d: t },
    { x: plan.x, y: plan.y, w: t, d: plan.d },
  ];
  const near = [
    { x: plan.x, y: plan.y + plan.d - t, w: plan.w, d: t },
    { x: plan.x + plan.w - t, y: plan.y, w: t, d: plan.d },
  ];
  const slab = (p, h) => S(k.slabOf({ ...p, r: 0.8 }, z, h, P, 3, 0.4), { tone });
  return {
    floor: [slab(plan, floor), L(k.planOutline(k.insetPlan(plan, t + 0.6), z + floor, P, 3), { tone: "faint" })].join(""),
    far: far.map((p) => slab(p, wall)).join(""),
    near: near.map((p) => slab(p, wall)).join(""),
  };
}

// A pixel's grey, as a tile: the top carries the value, the four sides are darker mixes of it.
export function tileArt(P, plan, z, h, value, { tone = "mid", lit = false } = {}) {
  const light = (14 + (78 * value) / 255).toFixed(1);
  const body = S(k.slabOf(plan, z, h, P, 3, 0.5), { tone, crease: "none", lit });
  return `<g class="px" style="--t:hsl(150 9% ${light}%)">${body}</g>`;
}

const corner = (name, text, extra = "") => `<span class="iso-plate-corner" data-corner="${name}"${extra}>${esc(text)}</span>`;

// One figure in the article: Anatomy's framed card, a focusable stage and a replay button.
export function figure({ id = "", label, fig, title, hint, readout, keys = [], caption, svg }) {
  const marks = { raised: "raised", lit: "lit", dim: "dim", flat: "flat" };
  const legend = keys.length || caption
    ? `<figcaption class="iso-legend">${keys.length ? `<span class="iso-keys">${keys.map((key) => `<span class="iso-key"><svg class="iso-swatch" data-mark="${marks[key.mark] ?? key.mark}" viewBox="0 0 16 10" aria-hidden="true"><path d="${key.mark === "lit" ? "M2 4.5 8 1.5 14 4.5 14 6 8 9 2 6Z" : key.mark === "flat" ? "M2 6.5 8 3.5 14 6.5 8 9.5Z" : "M1.5 5h13"}"/>${key.mark === "lit" ? '<path class="iso-swatch-crease" d="M2 4.5 8 7.5 14 4.5"/>' : ""}</svg>${esc(key.label)}</span>`).join("")}</span>` : ""}${caption ? `<span class="iso-caption">${esc(caption)}</span>` : ""}</figcaption>`
    : "";
  const controls = '<div class="tj-controls"><button type="button" class="tj-button" data-step>单步</button><button type="button" class="tj-button" data-play aria-pressed="false">播放</button><span class="tj-count" data-count aria-live="polite"></span></div>';
  return `<figure class="iso-figure"><div class="iso-plate"><div class="iso-plate-corners" aria-hidden="true">${corner("fig", fig)}${title ? corner("title", title) : ""}${hint ? corner("hint", hint) : ""}${corner("readout", readout, " data-readout")}</div><div class="iso-stage"${id ? ` id="${esc(id)}" data-fig="${esc(id)}"` : ""} tabindex="0" role="group" aria-label="${esc(label)}">${svg}</div>${controls}</div>${legend}</figure>`;
}

export const CJK = '"PingFang SC","Hiragino Sans GB","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei",system-ui,sans-serif';

export const ARTICLE_CSS = `
.iso.tj[data-theme="light"]{
  --paper:#eef1ec;--card:#fbfcfa;--ink:#1b231f;--ink-soft:#58645d;--ink-faint:#8b968f;
  --green:#2a6a4c;--green-ink:#17402f;--green-wash:#d9e7db;--amber:#a8631b;--amber-wash:#f3e6d2;--code-bg:#e5eae4;
  --anatomy-page:var(--paper);--anatomy-card:var(--card);
  --anatomy-text:#58645d;--anatomy-strong:#1b231f;--anatomy-muted:#8b968f;
  --anatomy-paper:var(--card);--anatomy-face:#ffffff;--anatomy-top:#ffffff;
  --anatomy-shade-0:#d3d9d3;--anatomy-shade-1:#dde2dc;--anatomy-shade-2:#e7ebe6;--anatomy-shade-3:#f0f2ee;
  --anatomy-lit-top:#dceadf;--anatomy-lit-shade:#b9d3c0;
  --anatomy-hi:#1f2723;--anatomy-mid:#7b887f;--anatomy-lo:#a7b1a9;--anatomy-faint:#c9d0c9;--anatomy-lit:#2a6a4c;
  --anatomy-halo:#7b887f;--anatomy-halo-opacity:.3;--anatomy-dot:#28322b;
  --cjk:${CJK};
}
.iso.tj{background:var(--paper);color:var(--ink);font:17px/1.85 var(--cjk);-webkit-font-smoothing:antialiased}
.tj *{box-sizing:border-box}
.tj .rail{position:sticky;top:0;z-index:5;border-bottom:1px solid var(--green-wash);background:color-mix(in srgb,var(--paper) 90%,transparent);backdrop-filter:blur(10px)}
.tj .rail ol{list-style:none;display:flex;gap:0;margin:0 auto;padding:0 20px;max-width:800px;overflow-x:auto;scrollbar-width:none}
.tj .rail li{display:flex;align-items:center;gap:10px;white-space:nowrap;font-size:14px;line-height:46px;color:var(--ink-faint)}
.tj .rail li+li::before{content:"";width:clamp(16px,5vw,56px);height:1px;background:var(--anatomy-lo);margin-right:10px}
.tj .rail li i{font-style:normal;width:20px;height:20px;border:1px solid currentColor;border-radius:50%;font-size:11px;line-height:18px;text-align:center}
.tj .rail li[aria-current="step"]{color:var(--green-ink);font-weight:700}
.tj .page{max-width:800px;margin:0 auto;padding:52px 20px 96px}
.tj h1{margin:0 0 18px;max-width:19em;font-size:clamp(29px,5.2vw,46px);line-height:1.22;font-weight:800;letter-spacing:-.01em}
.tj h1 .u{background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 60 7' preserveAspectRatio='none'%3E%3Cpath d='M1 5.2C12 2.6 22 5.8 31 4.2 40 2.6 50 4.8 59 3' fill='none' stroke='%232a6a4c' stroke-width='2.2' stroke-linecap='round'/%3E%3C/svg%3E") left 97%/100% .17em no-repeat;padding-bottom:.04em}
.tj .deck{margin:0 0 40px;max-width:31em;font-size:19px;line-height:1.7;color:var(--ink-soft)}
.tj .prose,.tj h2,.tj .note,.tj .ev,.tj .ask{max-width:640px}
.tj p{margin:0 0 1.1em}
.tj .step{padding-top:64px;scroll-margin-top:56px}
.tj .hook{padding-top:8px}
.tj h2{margin:0 0 22px;font-size:27px;line-height:1.35;font-weight:700}
.tj h3{margin:30px 0 10px;font-size:19px;line-height:1.5;font-weight:700}
.tj .lead{font-size:18px}
.tj mark{padding:0 3px;color:inherit;background:linear-gradient(transparent 56%,var(--green-wash) 56%)}
.tj code{padding:1px 5px;border-radius:3px;background:var(--code-bg);font:500 .86em/1.5 var(--anatomy-mono)}
.tj .note{margin:24px 0;padding:14px 18px 14px 16px;border-left:3px solid var(--green);border-radius:0 8px 8px 0;background:var(--green-wash)}
.tj .note b{display:block;margin-bottom:4px;font-size:15px;color:var(--green-ink)}
.tj .note p:last-child{margin-bottom:0}
.tj .note-pit{border-left-color:var(--amber);background:var(--amber-wash)}
.tj .note-pit b{color:#6d3d0c}
.tj .ev{margin:26px 0;padding:14px 16px;border-radius:8px;background:var(--code-bg);font:13px/1.65 var(--anatomy-mono);overflow-x:auto;white-space:pre;tab-size:4}
.tj .ev-src{display:block;margin-top:10px;font-size:12px;color:var(--ink-faint);white-space:normal}
.tj .cmd{margin:26px 0;padding:14px 16px;border-radius:8px;background:var(--green-ink);color:#dfeae2;font:13px/1.7 var(--anatomy-mono);overflow-x:auto;white-space:pre;tab-size:4}
.tj .cmd b{display:block;margin-bottom:6px;font-weight:600;color:#9fc7ad}
.tj .sum{margin:6px 0 0;padding:0;list-style:none;max-width:640px}
.tj .sum li{position:relative;margin:0 0 12px;padding-left:22px}
.tj .sum li::before{content:"";position:absolute;left:2px;top:.82em;width:9px;height:9px;border-radius:50%;background:var(--green)}
.tj .ask{margin:44px 0 0;padding:20px 22px;border:1px solid var(--green);border-radius:10px;font-size:18px}
.tj .ask b{color:var(--green-ink)}
.tj .foot{margin:64px 0 0;padding-top:18px;border-top:1px solid var(--green-wash);max-width:640px;font-size:14px;line-height:1.75;color:var(--ink-soft)}
.tj figure.iso-figure{margin:34px 0 40px}
.tj .iso-plate{padding:58px 26px 56px;border-radius:12px;box-shadow:0 0 0 1px var(--anatomy-lo)}
.tj .iso-plate-corners{inset:20px 22px}
.tj .iso-plate-corner{font-size:12px;letter-spacing:0;text-transform:none;font-family:var(--cjk)}
.tj .iso-plate-corner[data-corner="fig"]{color:var(--green-ink);font-weight:700}
.tj .iso-plate-corner[data-corner="title"]{color:var(--ink);font-weight:700}
.tj .iso-plate-corner[data-corner="hint"]{color:var(--ink-faint)}
.tj .iso-plate-corner[data-corner="readout"]{font-family:var(--anatomy-mono);font-size:13px;color:var(--green-ink)}
.tj .iso-stage{position:relative;border-radius:6px;touch-action:pan-y}
.tj .iso-stage:focus-visible{outline:1px solid var(--green);outline-offset:6px}
.tj .iso-legend{margin-top:12px;font-size:14px;line-height:1.7;color:var(--ink-soft);font-family:var(--cjk)}
.tj .iso-caption{max-width:640px}
.tj .iso-key{font-size:13px}
.tj .px>.iso-solid>.iso-top{fill:var(--t)}
.tj .px>.iso-solid>.iso-shade[data-shade="0"]{fill:color-mix(in srgb,var(--t) 50%,#14201a)}
.tj .px>.iso-solid>.iso-shade[data-shade="1"]{fill:color-mix(in srgb,var(--t) 60%,#14201a)}
.tj .px>.iso-solid>.iso-shade[data-shade="2"]{fill:color-mix(in srgb,var(--t) 70%,#14201a)}
.tj .px>.iso-solid>.iso-shade[data-shade="3"]{fill:color-mix(in srgb,var(--t) 80%,#14201a)}
.tj [hidden]{display:none}
.tj .tint>.iso-solid>.iso-top{fill:var(--anatomy-shade-3)}
.tj .tint2>.iso-solid>.iso-top{fill:var(--anatomy-shade-2)}
.tj .cell{opacity:0;transition:opacity .16s linear}
.tj .cell[data-on]{opacity:1}
.tj [data-flood] .cell{transition-duration:.45s}
.tj .patch{opacity:0;transform:translate(var(--lift-x,0px),var(--lift-y,-14px));transition:opacity .16s linear,transform .55s var(--anatomy-ease)}
.tj .patch[data-on]{opacity:1;transform:translate(0,0)}
@media (prefers-reduced-motion:reduce){.tj .cell,.tj .patch{transition:none}}
.tj .tj-controls{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;margin-top:16px}
.tj .tj-button{padding:5px 18px;border:1px solid var(--green);border-radius:999px;background:var(--card);color:var(--green-ink);font:600 14px/20px var(--cjk);cursor:pointer}
.tj .tj-button:hover{background:var(--green-wash)}
.tj .tj-button:focus-visible{outline:1px solid var(--green);outline-offset:3px}
.tj .tj-button[data-play][aria-pressed="true"]{background:var(--green-ink);border-color:var(--green-ink);color:#fbfcfa}
.tj .tj-count{min-width:5.5em;text-align:center;font-size:13px;font-variant-numeric:tabular-nums;color:var(--ink-soft)}
@media (max-width:560px){
  .tj .page{padding-top:36px}
  .tj .step{padding-top:48px}
  .tj figure.iso-figure{margin-left:-8px;margin-right:-8px}
  .tj .iso-plate{padding:52px 10px 104px}
  .tj .iso-plate-corners{inset:18px 14px}
  .tj .iso-plate-corner[data-corner="title"]{max-width:52vw;overflow:hidden;text-overflow:ellipsis}
  .tj .iso-plate-corner[data-corner="hint"]{bottom:52px;max-width:100%;white-space:normal;line-height:1.5}
  .tj .iso-plate-corner[data-corner="readout"]{bottom:20px;max-width:calc(100% - 84px);text-align:right;white-space:normal;line-height:1.5}
}
`;

// The shared driver for every figure. A figure never moves until the reader asks: "step" runs
// one item of the figure's list of steps, "play" runs the rest in order and pauses on request.
export const STAGE_JS = `
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const follow = (x, target, dt, tau, calm) => {
  if (calm || Math.abs(target - x) < 1e-3) return target;
  return x + (target - x) * (1 - Math.exp(-dt / tau));
};
const springTo = (s, want, dt, stiff, drag, calm) => {
  if (calm) { s.x = want; s.v = 0; return true; }
  for (let i = 0; i < 4; i++) { s.v += ((want - s.x) * stiff - s.v * drag) * dt / 4; s.x += s.v * dt / 4; }
  if (Math.abs(want - s.x) < 5e-4 && Math.abs(s.v) < 5e-4) { s.x = want; s.v = 0; return true; }
  return false;
};
function makeStage(stage, { steps, reset, step, standing }) {
  const plate = stage.closest(".iso-plate");
  const stepButton = plate.querySelector("[data-step]");
  const playButton = plate.querySelector("[data-play]");
  const count = plate.querySelector("[data-count]");
  let frame = 0, last = 0, visible = false, playing = false, held = false, busy = false, next = 0;
  let shown = "";
  const report = () => {
    const key = busy + "/" + playing + "/" + next;
    if (key === shown) return;
    shown = key;
    count.textContent = next + " / " + steps.length + " 步";
    playButton.textContent = playing ? "暂停" : "播放";
    playButton.setAttribute("aria-pressed", String(playing));
    stage.setAttribute("data-playing", String(playing));
    if (busy) stage.setAttribute("data-busy", "");
    else stage.removeAttribute("data-busy");
  };
  const start = () => {
    const index = next++;
    // Mark the step as running before it starts, so a second click in the same frame
    // does not start the one after it.
    busy = true;
    report();
    try { steps[index](); } catch (error) { console.error(error); playing = false; busy = false; report(); return; }
    run();
  };
  // Once the last step has run, the next click begins again from the first one.
  const begin = () => {
    if (next < steps.length) return;
    next = 0;
    try { reset(); } catch (error) { console.error(error); }
  };
  const tick = (now) => {
    if (held) { frame = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
    last = now;
    try { busy = step(dt, { calm: still.matches }); } catch (error) { console.error(error); busy = false; }
    report();
    if (!busy) {
      frame = 0;
      if (playing) { if (next < steps.length) start(); else { playing = false; report(); } }
      return;
    }
    frame = visible ? requestAnimationFrame(tick) : 0;
  };
  const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
  stepButton.addEventListener("click", () => {
    playing = false;
    held = false;
    if (busy) report();
    else { begin(); start(); }
  });
  playButton.addEventListener("click", () => {
    if (playing) { playing = false; held = true; report(); return; }
    held = false;
    playing = true;
    if (busy) { report(); run(); }
    else { begin(); start(); }
  });
  // A reader who turns a knob by hand moves the figure too, so that also wakes the loop.
  for (const type of ["pointermove", "pointerdown", "keydown", "click", "focusin"]) {
    stage.addEventListener(type, () => { held = false; queueMicrotask(run); });
  }
  new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
  // A viewport notification can go missing when a host resizes the window around a screenshot.
  // If motion was interrupted while the stage is on screen, carry on with it.
  setInterval(() => {
    if (frame || document.hidden || !busy) return;
    const box = stage.getBoundingClientRect();
    if (box.bottom > -120 && box.top < innerHeight + 120 && box.right > 0 && box.left < innerWidth) { visible = true; run(); }
  }, 700);
  reset();
  // With reduced motion the figure shows its conclusion as one still picture and steps jump.
  if (still.matches && standing) { standing(); next = steps.length; }
  report();
}
`;

export const RAIL_JS = `
{
  const items = [...document.querySelectorAll("[data-station]")];
  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const item of items) item.setAttribute("aria-current", item.dataset.station === entry.target.id ? "step" : "false");
    }
  }, { rootMargin: "-45% 0px -50% 0px" });
  for (const item of items) { const mark = document.getElementById(item.dataset.station); if (mark) io.observe(mark); }
}
`;

// A self-contained article page. Stations are the true steps of the piece, in order.
export function articleHtml({ title, deck, stations = [], body, script = "", lang = "zh-CN", width = 800 }) {
  const rail = stations.length
    ? `<nav class="rail" aria-label="阅读进度"><ol>${stations.map((station, index) => `<li data-station="${esc(station.id)}"><i>${index + 1}</i>${esc(station.name)}</li>`).join("")}</ol></nav>`
    : "";
  return `<!doctype html><html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${k.ISO_CSS}${ARTICLE_CSS.replace("__WIDTH__", String(width))}${REPO_CSS}</style></head><body class="iso tj" data-theme="light">${rail}<main class="page">${body}</main><script type="module">${script.replace(/<\/(script)/gi, "<\\/$1")}</script></body></html>`;
}
