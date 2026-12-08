import * as k from "../../kit/iso-kit.mjs";
import { S, L, D, byDepth, plateArt, postArt, knobArt, tileArt, fitArt, figure } from "../../kit/tujie.mjs";

// Figure 1, prediction. The machine is a tiling bench with two squeegees: one copies the row
// above downwards, one copies the column to the left acrossways. Wherever the copy is wrong,
// a patch has to be sent instead.

const WIDTH = 740;
const AZ = 58;
const T = 16;
const G = 1.6;
const KNOWN = 7;
const PRED = 4;

export const TOP = [196, 186, 74, 62, 80, 142];
export const LEFT = [190, 160, 140, 120, 100, 90];
export const CORNER = 196;
export const TRUE = [
  [196, 186, 74, 62, 80, 142],
  [196, 186, 88, 62, 80, 142],
  [196, 186, 74, 62, 62, 142],
  [196, 208, 74, 62, 80, 142],
  [196, 186, 74, 71, 80, 126],
  [196, 186, 74, 62, 80, 142],
];

export const MODES = [
  { id: "V", name: "抄上边" },
  { id: "H", name: "抄左边" },
  { id: "DC", name: "填平均值" },
  { id: "TM", name: "斜着修正" },
];

// src/dsp/enc.c: VerticalPred and HorizontalPred copy a border, DCMode averages both,
// TrueMotion offsets the top row by the left column. Six by six stands in for sixteen by sixteen.
export function predicted(id) {
  const dc = Math.floor((TOP.reduce((a, b) => a + b, 0) + LEFT.reduce((a, b) => a + b, 0) + 6) / 12);
  return TRUE.map((_, y) => TRUE[y].map((_, x) => {
    if (id === "V") return TOP[x];
    if (id === "H") return LEFT[y];
    if (id === "DC") return dc;
    return Math.min(255, Math.max(0, LEFT[y] + TOP[x] - CORNER));
  }));
}

export function statsOf(id) {
  const grid = predicted(id);
  let count = 0;
  let total = 0;
  grid.forEach((row, y) => row.forEach((value, x) => {
    const residual = TRUE[y][x] - value;
    if (residual) count++;
    total += Math.abs(residual);
  }));
  return { count, total };
}

const DRAWN = ["V", "H", "DC"];
export const BEST = DRAWN.reduce((best, id) => (statsOf(id).total < statsOf(best).total ? id : best), "V");

const PLATE = { x: -46, y: -46, w: 196, d: 196, r: 10 };
const BED = { x: -0.8, y: -0.8, w: T * 6 + 1.6, d: T * 6 + 1.6, r: 2.4 };
const V_PARK = -18;
const H_PARK = -18.5;
const SWEEP_END = 86;
const POST_TOP = 13.6;
const RAIL_LOW = 5;
const RAIL_HIGH = 9.4;

export function figPredict() {
  const { P, height: HEIGHT } = fitArt(
    [...k.boxCorners(PLATE, -17, 0), [38.5, V_PARK, 23.6], [H_PARK, 101.5, 20]],
    WIDTH,
    { pad: 34, azimuth: AZ },
  );
  const dot = (point) => k.iso(point, P);
  const cellPlan = (ix, iy, inset = 0) => ({ x: ix * T + inset, y: iy * T + inset, w: T - G - inset * 2, d: T - G - inset * 2, r: 1.8 - inset * 0.1 });

  function frameArt() {
    const post = (xy) => postArt(P, xy, 0, POST_TOP, { r: 2.8, collar: 5 });
    const railLR = (x) => S(k.slabOf({ x, y: -27, w: 4, d: 130, r: 1 }, RAIL_HIGH, 3, P, 3, 0.4), { tone: "mid" });
    const railBF = (y) => S(k.slabOf({ x: -27, y, w: 130, d: 4, r: 1 }, RAIL_LOW, 3, P, 3, 0.4), { tone: "mid" });
    return {
      far: [post([-27, -27]), railLR(-29), railBF(-29), post([103, -27]), post([-27, 103])].join(""),
      near: [railLR(101), railBF(101), post([103, 103])].join(""),
    };
  }

  function knownArt() {
    const tiles = [];
    for (let ix = 0; ix < 6; ix++) tiles.push({ plan: cellPlan(ix, -1), value: TOP[ix] });
    for (let iy = 0; iy < 6; iy++) tiles.push({ plan: cellPlan(-1, iy), value: LEFT[iy] });
    tiles.push({ plan: cellPlan(-1, -1), value: CORNER });
    return byDepth(tiles.map((tile) => [tile.plan.x + 7, tile.plan.y + 7, tile]), P)
      .map(([, , tile]) => tileArt(P, tile.plan, 0, KNOWN, tile.value, { tone: "hi" }))
      .join("");
  }

  function layersArt() {
    return DRAWN.map((id) => {
      const grid = predicted(id);
      const cells = [];
      const patches = [];
      for (let iy = 0; iy < 6; iy++) {
        for (let ix = 0; ix < 6; ix++) {
          const residual = TRUE[iy][ix] - grid[iy][ix];
          cells.push({ ix, iy, body: `<g class="cell" data-cell="${iy * 6 + ix}">${tileArt(P, cellPlan(ix, iy), 0, PRED, grid[iy][ix], { tone: "mid" })}</g>` });
          if (residual) {
            const lift = k.axisVector(P, [0, 0, 16]);
            patches.push({
              ix,
              iy,
              body: `<g class="patch" data-patch="${iy * 6 + ix}" style="--lift-x:${lift[0].toFixed(2)}px;--lift-y:${lift[1].toFixed(2)}px">${tileArt(P, cellPlan(ix, iy, 4.6), PRED, 1.2 + Math.abs(residual) / 6, 150, { tone: "hi", lit: true })}</g>`,
            });
          }
        }
      }
      const depth = (item) => k.depthOf([item.ix * T + 7, item.iy * T + 7, 0], P);
      const sorted = (list) => [...list].sort((a, b) => depth(a) - depth(b));
      return `<g data-layer="${id}" hidden>${sorted(cells).map((item) => item.body).join("")}${sorted(patches).map((item) => item.body).join("")}</g>`;
    }).join("");
  }

  function vbarArt() {
    const bushing = (x) => S(k.slabOf({ x, y: -4, w: 5, d: 8, r: 0.8 }, RAIL_HIGH + 3, 5.2, P, 3, 0.4), { tone: "mid" });
    return [
      bushing(-29.5),
      bushing(99.5),
      S(k.slabOf({ x: -24.5, y: -2, w: 124, d: 4, r: 0.8 }, 12.6, 3, P, 3, 0.4), { tone: "hi", crease: "lo" }),
      S(k.cylinder(38.5, 0, 1.6, 15.6, 5, P, 16), { tone: "mid", crease: "none" }),
      knobArt(P, [38.5, 0], 20.6, { r: 4.2, h: 3 }),
    ].join("");
  }

  function hbarArt() {
    const bushing = (y) => S(k.slabOf({ x: -4, y, w: 8, d: 5, r: 0.8 }, RAIL_LOW + 3, 5, P, 3, 0.4), { tone: "mid" });
    return [
      bushing(-32),
      bushing(99),
      S(k.slabOf({ x: -2, y: -27, w: 4, d: 126, r: 0.8 }, 8.2, 3, P, 3, 0.4), { tone: "hi", crease: "lo" }),
      S(k.cylinder(0, 101.5, 1.6, 13, 4, P, 16), { tone: "mid", crease: "none" }),
      knobArt(P, [0, 101.5], 17, { r: 4.2, h: 3 }),
    ].join("");
  }

  // Two rulers on the plate, one cell to a tick, so the grid has a scale.
  function rulersArt() {
    const along = { x: -16, y: 114, w: 118, d: 6, r: 0.6 };
    const across = { x: 114, y: -16, w: 6, d: 118, r: 0.6 };
    const x = k.topTicks(-16, 96, T, 6, along.y + 0.8, 0.6, [2.2, 3.8], P);
    const y = k.topTicks(-16, 96, T, 6, across.x + 0.8, 0.6, [2.2, 3.8], P, "y");
    return [
      S(k.slabOf(along, 0, 0.6, P, 3), { tone: "lo", crease: "none" }),
      S(k.slabOf(across, 0, 0.6, P, 3), { tone: "lo", crease: "none" }),
      L(x.minor + y.minor, { tone: "lo" }),
      L(x.major + y.major, { tone: "mid" }),
    ].join("");
  }

  const frame = frameArt();
  const marks = [-27, 103].flatMap((x) => [-27, 103].map((y) => dot([x, y, POST_TOP])));
  const svg = k.figureSvg({
    width: WIDTH,
    height: HEIGHT,
    label: "一方贴砖台。上边一行和左边一列是已经贴好的砖，中间六乘六是当前这块。一把刮板沿导轨移动，把上边一行的颜色刮下来；另一把把左边的颜色刮过去。刮错的格子上会落下补丁。",
    body: [
      plateArt(P, PLATE),
      rulersArt(),
      frame.far,
      L(k.planOutline(BED, 0, P), { tone: "faint" }),
      knownArt(),
      layersArt(),
      `<g data-part="hbar" transform="${k.translateAlong(P, [H_PARK, 0, 0])}">${hbarArt()}</g>`,
      `<g data-part="vbar" transform="${k.translateAlong(P, [0, V_PARK, 0])}">${vbarArt()}</g>`,
      frame.near,
      D(marks, { size: 0.5, tone: "mid" }),
    ],
  });

  const live = `
{
  const stage = document.getElementById("predict");
  const P = ${JSON.stringify(P)};
  const DRAWN = ${JSON.stringify(DRAWN)};
  const BEST = ${JSON.stringify(BEST)};
  const NAMES = ${JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode.id, mode.name])))};
  const STATS = ${JSON.stringify(Object.fromEntries(MODES.map((mode) => [mode.id, statsOf(mode.id)])))};
  const V_PARK = ${V_PARK}, H_PARK = ${H_PARK}, SWEEP_END = ${SWEEP_END};
  const cells = ${JSON.stringify(Object.fromEntries(DRAWN.map((id) => [id, [...Array(36).keys()].map((index) => (id === "H" ? (index % 6) * 16 + 5 : Math.floor(index / 6) * 16 + 5))])))};
  const readout = stage.parentElement.querySelector("[data-readout]");
  const vbar = stage.querySelector('[data-part="vbar"]');
  const hbar = stage.querySelector('[data-part="hbar"]');
  const layers = Object.fromEntries([...stage.querySelectorAll("[data-layer]")].map((layer) => [layer.dataset.layer, layer]));
  const patches = Object.fromEntries(DRAWN.map((id) => [id, [...layers[id].querySelectorAll("[data-patch]")]]));
  const v = { at: V_PARK, target: V_PARK }, h = { at: H_PARK, target: H_PARK };
  let mode = "V", painted = false, events = [], now = 0, said = "";
  const say = (text) => { if (text !== said) { said = text; readout.textContent = text; } };
  const schedule = (delay, run) => events.push({ at: now + delay, run });
  const clear = () => {
    for (const id of DRAWN) {
      layers[id].setAttribute("hidden", "");
      layers[id].removeAttribute("data-flood");
      for (const node of layers[id].querySelectorAll("[data-on]")) node.removeAttribute("data-on");
    }
    painted = false;
    v.target = V_PARK; h.target = H_PARK;
  };
  const show = (id, flood) => {
    clear();
    mode = id;
    const layer = layers[id];
    layer.removeAttribute("hidden");
    if (flood) layer.setAttribute("data-flood", "");
    else if (id === "V") v.target = SWEEP_END;
    else h.target = SWEEP_END;
    say("按「" + NAMES[id] + "」填色");
  };
  const settle = () => { painted = true; say(NAMES[mode] + "：36 格里要补 " + STATS[mode].count + " 格"); };
  const waiting = "点「单步」或「播放」开始演示";
  // One step shows one way of guessing; the last step restates the cheapest one.
  const steps = [
    () => { show("V", false); schedule(1.0, settle); },
    () => { clear(); schedule(0.35, () => show("H", false)); schedule(1.35, settle); },
    () => { clear(); schedule(0.35, () => show("DC", true)); schedule(1.3, settle); },
    () => { clear(); schedule(0.35, () => show(BEST, true)); schedule(1.0, () => say("补丁最少的是「" + NAMES[BEST] + "」")); },
  ];
  const reset = () => { now = 0; events = []; clear(); mode = "V"; v.at = V_PARK; h.at = H_PARK; say(waiting); };
  const standing = () => { reset(); show(BEST, true); settle(); };
  const pick = (next) => { events = []; show(next, false); schedule(1.0, settle); };
  stage.addEventListener("keydown", (event) => {
    const here = DRAWN.indexOf(mode);
    const to = event.key === "ArrowRight" || event.key === "ArrowUp" ? (here + 1) % DRAWN.length
      : event.key === "ArrowLeft" || event.key === "ArrowDown" ? (here + DRAWN.length - 1) % DRAWN.length : -1;
    if (to < 0) return;
    event.preventDefault();
    pick(DRAWN[to]);
  });
  stage.addEventListener("click", () => pick(DRAWN[(DRAWN.indexOf(mode) + 1) % DRAWN.length]));
  makeStage(stage, {
    steps,
    reset,
    standing,
    step: (dt, ctx) => {
      // Without motion every part of a step happens at once.
      now += ctx.calm ? 1e9 : dt;
      for (const event of events.filter((item) => item.at <= now)) { events = events.filter((item) => item !== event); event.run(); }
      v.at = follow(v.at, v.target, dt, 0.2, ctx.calm);
      h.at = follow(h.at, h.target, dt, 0.2, ctx.calm);
      vbar.setAttribute("transform", translateAlong(P, [0, v.at, 0]));
      hbar.setAttribute("transform", translateAlong(P, [h.at, 0, 0]));
      for (const id of ["V", "H"]) {
        if (layers[id].hasAttribute("hidden")) continue;
        for (const node of layers[id].querySelectorAll("[data-cell]")) {
          const limit = cells[id][Number(node.dataset.cell)];
          const on = id === "V" ? v.at >= limit : h.at >= limit;
          if (on !== node.hasAttribute("data-on")) node.toggleAttribute("data-on", on);
        }
      }
      if (painted && !layers[mode].hasAttribute("hidden")) {
        for (const node of patches[mode]) if (!node.hasAttribute("data-on")) node.setAttribute("data-on", "");
      }
      return events.length > 0 || v.at !== v.target || h.at !== h.target;
    },
  });
}
`;

  return {
    id: "predict",
    hint: "在图上点击或按 ← → 换一种猜法",
    title: "贴砖台：先照着邻居猜，猜错的才补",
    fig: "图 1",
    label: "预测",
    readout: "点「单步」或「播放」开始演示",
    keys: [
      { mark: "raised", label: "上边一行、左边一列：已经解码的邻居像素" },
      { mark: "lit", label: "补丁：猜错的格子要额外传的差值" },
    ],
    caption: "当前块的每一格都先照抄上边一行（或左边一列）。中间凹下去的 6×6 就是当前块，抄完后落到上面的绿色小块是猜错的地方。为了看得清，图中一格代表一块里的一小片，真实块是 16×16 像素。",
    svg,
    live,
  };
}

export function predictFigure() {
  const parts = figPredict();
  return { html: figure(parts), live: parts.live };
}
