import * as k from "../../kit/iso-kit.mjs";
import { S, L, D, plateArt, knobArt, pointerArt, fitArt, figure } from "../../kit/tujie.mjs";
import { dcQuantizer, quantize } from "./model.mjs";

// Figure 2, quantization. A snap gauge: a pointer is set to the coefficient on a fine ruler,
// and a follower on a notched strip clicks into the nearest notch. The notch pitch is the
// quantizer step, and the quality knob is what swaps the strip for a coarser or finer one.

const WIDTH = 740;
const AZ = 46;
const MAX = 400;
const SCALE = 0.57;
const xOf = (value) => value * SCALE;

const PLATE = { x: -52, y: -44, w: 338, d: 88, r: 10 };
const BED = { x: -14, y: -24, w: 290, d: 48, r: 3 };
const RAIL = { x: -14, y: -19, w: 252, d: 6, r: 1 };
const RULER = { x: -14, y: -9, w: 252, d: 5, r: 0.6 };
const STRIP = { x: -14, y: 5, w: 252, d: 13, r: 1 };
const KNOB = [258, 0];
const RAIL_TOP = 7.5;
const STRIP_TOP = 5;

// One strip per quality the reader can dial, precomputed by the same port the readout uses.
const STRIPS = Object.fromEntries(
  Array.from({ length: 21 }, (_, index) => index * 5).map((quality) => [quality, dcQuantizer(quality)]),
);

export function figQuant() {
  const { P, height: HEIGHT } = fitArt(
    [...k.boxCorners(PLATE, -17, 0), [KNOB[0], KNOB[1], 15], [0, -16, 17]],
    WIDTH,
    { pad: 30, azimuth: AZ },
  );
  const dot = (point) => k.iso(point, P);

  function bedArt() {
    const out = [];
    out.push(S(k.slabOf(BED, 0, 4, P, 6, 0.8), { tone: "mid" }));
    out.push(L(k.sideSeam(BED, 2.2, P, 6), { tone: "faint" }));
    out.push(S(k.slabOf(RAIL, 4, RAIL_TOP - 4, P, 3, 0.4), { tone: "lo" }));
    for (const x of [RAIL.x, RAIL.x + RAIL.w - 4]) {
      out.push(S(k.slabOf({ x, y: -21, w: 4, d: 10, r: 0.8 }, RAIL_TOP, 3.4, P, 3, 0.4), { tone: "mid" }));
    }
    out.push(S(k.slabOf(RULER, 4, 0.6, P, 3), { tone: "lo", crease: "none" }));
    const ticks = k.topTicks(xOf(0), xOf(MAX), SCALE * 10, 5, RULER.y + 0.8, 4.6, [1.6, 3], P);
    out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "mid" }));
    out.push(S(k.slabOf(STRIP, 4, 1, P, 3, 0.3), { tone: "lo", crease: "none" }));
    return out.join("");
  }

  // Notches sit at every multiple of the step; the bracket in front spans the dead zone,
  // the values that click into the zero notch.
  function notchesArt(m) {
    const slots = [];
    for (let level = 0; level * m.Q <= MAX; level++) {
      const x = xOf(level * m.Q);
      slots.push(k.planOutline({ x: x - 0.8, y: 7.4, w: 1.6, d: 8.2, r: 0.4 }, STRIP_TOP, P, 2));
    }
    const [a, b] = [xOf(0), xOf(m.zthresh)];
    const y0 = STRIP.y + STRIP.d;
    const bracket = k.pathOf([k.iso([a, y0, STRIP_TOP], P), k.iso([a, y0 + 3.4, STRIP_TOP], P), k.iso([b, y0 + 3.4, STRIP_TOP], P), k.iso([b, y0, STRIP_TOP], P)]);
    return L(slots.join(""), { tone: "mid" }) + L(bracket, { tone: "green" });
  }

  function carriageArt() {
    const out = [];
    out.push(S(k.slabOf({ x: -9, y: -22, w: 18, d: 12, r: 2 }, RAIL_TOP, 4.5, P, 4, 0.5), { tone: "mid" }));
    out.push(L(k.planOutline(k.insetPlan({ x: -9, y: -22, w: 18, d: 12, r: 2 }, 2.4), RAIL_TOP + 4.5, P, 4), { tone: "faint" }));
    out.push(D([dot([-5.5, -19.5, RAIL_TOP + 4.5]), dot([5.5, -19.5, RAIL_TOP + 4.5])], { size: 0.45 }));
    out.push(knobArt(P, [0, -15.5], RAIL_TOP + 4.5, { r: 4.2, h: 3 }));
    out.push(L(k.lineOnTop([0, -10], [0, RULER.y + RULER.d], 4.7, P), { tone: "hi" }));
    return out.join("");
  }

  function followerArt() {
    const plan = { x: -6, y: 6.5, w: 12, d: 10, r: 1.6 };
    return [
      S(k.slabOf(plan, STRIP_TOP, 4, P, 4, 0.5), { tone: "hi", lit: true }),
      S(k.cylinder(0, 11.5, 1.5, STRIP_TOP + 4, 3, P, 16), { tone: "hi", lit: true, crease: "none" }),
      L(k.lineOnTop([0, STRIP.y + STRIP.d + 0.2], [0, BED.y + BED.d], 4.03, P), { tone: "lit" }),
    ].join("");
  }

  function knobArtAt() {
    const [x, y] = KNOB;
    const ticks = k.radialTicks(x, y, 9.4, 11, 5, 6, [1.5, 2.8], P);
    return [
      S(k.cylinder(x, y, 10, 4, 2, P, 48), { tone: "lo" }),
      L(ticks.minor, { tone: "lo" }),
      L(ticks.major, { tone: "mid" }),
      knobArt(P, KNOB, 6, { r: 6.4, h: 5 }),
    ].join("");
  }

  function labelArt() {
    const plan = { x: -46, y: 28, w: 40, d: 12, r: 1.5 };
    const rules = [26, 19, 31].map((length, index) => k.lineOnTop([plan.x + 5, plan.y + 3.4 + index * 3], [plan.x + 5 + length, plan.y + 3.4 + index * 3], 0.8, P)).join("");
    return [
      S(k.slabOf(plan, 0, 0.8, P, 4), { tone: "lo", crease: "none" }),
      L(k.planOutline(k.insetPlan(plan, 1.6), 0.8, P), { tone: "faint" }),
      L(rules, { tone: "lo", free: true }),
      D([dot([plan.x + 2.6, plan.y + 2.6, 0.8]), dot([plan.x + 2.6, plan.y + plan.d - 2.6, 0.8])], { size: 0.42 }),
    ].join("");
  }

  const start = { quality: 80, coeff: 135 };
  const m0 = STRIPS[start.quality];
  const r0 = quantize(start.coeff, m0);
  const svg = k.figureSvg({
    width: WIDTH,
    height: HEIGHT,
    label: "一台卡扣标尺台。上面一条细刻度的尺子，一个拖架带着指针停在某个数值上；下面一条带卡口的尺条，一个绿色的从动块咔哒一声吸进最近的卡口。右边的旋钮换尺条，卡口的间距就是量化步长。",
    body: [
      `<g class="tint">${plateArt(P, PLATE)}</g>`,
      labelArt(),
      `<g class="tint2">${bedArt()}</g>`,
      `<g data-part="notches" class="tj-fade">${notchesArt(m0)}</g>`,
      `<path data-part="input-mark" class="iso-line" data-tone="hi" data-dashed d=""/>`,
      `<g data-part="follower" transform="${k.translateAlong(P, [xOf(r0.rebuilt), 0, 0])}">${followerArt()}</g>`,
      `<g data-part="carriage" transform="${k.translateAlong(P, [xOf(start.coeff), 0, 0])}">${carriageArt()}</g>`,
      knobArtAt(),
      `<g data-part="pointer">${pointerArt(P, KNOB, 11, -Math.PI / 2 + (start.quality / 100) * Math.PI * 1.5, 6)}</g>`,
    ],
  });

  const live = `
{
  const stage = document.getElementById("quantize");
  const P = ${JSON.stringify(P)};
  const STRIPS = ${JSON.stringify(STRIPS)};
  const SCALE = ${SCALE}, MAX = ${MAX};
  const RAIL_TOP = ${RAIL_TOP};
  const KNOB = ${JSON.stringify(KNOB)};
  const quantize = (coeff, m) => {
    const value = Math.abs(coeff);
    if (!(value > m.zthresh)) return { level: 0, rebuilt: 0 };
    return { level: Math.min((value * m.iQ + m.B) >> 17, 2047), rebuilt: Math.min((value * m.iQ + m.B) >> 17, 2047) * m.Q };
  };
  const readout = stage.parentElement.querySelector("[data-readout]");
  const carriage = stage.querySelector('[data-part="carriage"]');
  const follower = stage.querySelector('[data-part="follower"]');
  const notches = stage.querySelector('[data-part="notches"]');
  const pointer = stage.querySelector('[data-part="pointer"]');
  const inputMark = stage.querySelector('[data-part="input-mark"]');
  const shown = { quality: ${start.quality} };
  const coeff = { at: ${start.coeff}, target: ${start.coeff} };
  const click = { x: ${xOf(r0.rebuilt)}, v: 0 };
  let quality = ${start.quality}, qualityTarget = quality, events = [], now = 0, said = "";
  const say = (text) => { if (text !== said) { said = text; readout.textContent = text; } };
  const markAt = (value) => {
    const x = value * SCALE;
    return pathOf([iso([x, ${STRIP.y + STRIP.d + 3.6}, 4.03], P), iso([x, ${BED.y + BED.d}, 4.03], P)]);
  };
  const setQuality = (next) => { qualityTarget = Math.min(100, Math.max(0, Math.round(next / 5) * 5)); };
  // One step changes one thing: the quality, or the number that is being stored.
  const steps = [
    () => setQuality(50),
    () => setQuality(20),
    () => { coeff.target = 30; },
    () => setQuality(80),
    () => { coeff.target = 135; },
  ];
  const reset = () => {
    coeff.at = coeff.target = ${start.coeff};
    quality = qualityTarget = shown.quality = ${start.quality};
    renderNotches(STRIPS[quality]);
    const first = STRIPS[quality];
    click.x = Math.min((${start.coeff} * first.iQ + first.B) >> 17, 2047) * first.Q * SCALE;
    click.v = 0;
    say(${JSON.stringify(`输入 ${start.coeff}，步长 ${m0.Q}，存成 ${r0.level}，还原 ${r0.rebuilt}`)});
  };
  stage.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? 20 : 5;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") setQuality(qualityTarget + step);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") setQuality(qualityTarget - step);
    else return;
    event.preventDefault();
  });
  stage.addEventListener("pointermove", (event) => {
    const box = stage.querySelector("svg").getBoundingClientRect();
    const share = clamp((event.clientX - box.left) / box.width, 0, 1);
    coeff.target = Math.round(clamp((share - 0.2) / 0.52, 0, 1) * MAX);
  });
  makeStage(stage, {
    steps,
    reset,
    standing: reset,
    step: (dt, ctx) => {
      if (qualityTarget !== shown.quality) {
        shown.quality = qualityTarget;
        quality = qualityTarget;
        renderNotches(STRIPS[quality]);
        notches.animate([{ opacity: 0.15 }, { opacity: 1 }], { duration: ctx.calm ? 0 : 380, easing: "ease-out" });
      }
      coeff.at = follow(coeff.at, coeff.target, dt, 0.22, ctx.calm);
      const m = STRIPS[quality];
      const result = quantize(Math.round(coeff.at), m);
      const settle = springTo(click, result.rebuilt * SCALE, dt, 520, 19, ctx.calm);
      carriage.setAttribute("transform", translateAlong(P, [coeff.at * SCALE, 0, 0]));
      follower.setAttribute("transform", translateAlong(P, [click.x, 0, 0]));
      inputMark.setAttribute("d", markAt(coeff.at));
      const angle = -Math.PI / 2 + (quality / 100) * Math.PI * 1.5;
      pointer.setAttribute("d", lineOnTop(KNOB, [KNOB[0] + Math.cos(angle) * 6, KNOB[1] + Math.sin(angle) * 6], 11, P));
      const input = Math.round(coeff.at);
      say("输入 " + input + "，步长 " + m.Q + "，存成 " + result.level + (result.level ? "，还原 " + result.rebuilt : "，整段归零"));
      return coeff.at !== coeff.target || !settle;
    },
  });
  function renderNotches(m) {
    const slots = [];
    for (let level = 0; level * m.Q <= MAX; level++) {
      const x = level * m.Q * SCALE;
      slots.push(planOutline({ x: x - 0.8, y: 7.4, w: 1.6, d: 8.2, r: 0.4 }, ${STRIP_TOP}, P, 2));
    }
    const y0 = ${STRIP.y + STRIP.d};
    const bracket = pathOf([iso([0, y0, ${STRIP_TOP}], P), iso([0, y0 + 3.4, ${STRIP_TOP}], P), iso([m.zthresh * SCALE, y0 + 3.4, ${STRIP_TOP}], P), iso([m.zthresh * SCALE, y0, ${STRIP_TOP}], P)]);
    notches.innerHTML = lineSvg(slots.join(""), { tone: "mid" }) + lineSvg(bracket, { tone: "green" });
  }
}
`;

  return {
    id: "quantize",
    hint: "左右移动鼠标改数值，按 ← → 调质量",
    title: "卡扣标尺台：只在固定的卡口上落户",
    fig: "图 2",
    label: "量化",
    readout: `输入 ${start.coeff}，步长 ${m0.Q}，存成 ${r0.level}，还原 ${r0.rebuilt}`,
    keys: [
      { mark: "lit", label: "从动块：真正存进文件的数值，只能停在卡口上" },
      { mark: "dashed", label: "虚线：原来的数值所在的位置" },
    ],
    caption: "旋钮转到不同的质量，下面尺条的卡口间距就变了：间距是量化步长，质量越低间距越大。绿色括号标出的是零头区间，落进去的数值直接记成 0。图中的步长和读数都是按 libwebp 的亮度直流系数那一路计算的。",
    svg,
    live,
  };
}

export function quantFigure() {
  const parts = figQuant();
  return { html: figure(parts), live: parts.live };
}
