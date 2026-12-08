import * as k from "../../kit/iso-kit.mjs";
import { S, L, D, plateArt, knobArt, pointerArt, trayArt, fitArt, figure } from "../../kit/tujie.mjs";
import { kNorm, kNewRange } from "./model.mjs";

// Figure 3, boolean coding. The strip is the range that is still undecided. The fence stands
// where the probability says to cut, the blade cuts, one piece is kept and the other drops
// into the trough. A short kept piece is stretched to length again, and every digit that
// scrolls off the left stop waits in the rack; eight of them make one byte.

const WIDTH = 740;
const AZ = 46;
const SCALE = 0.82;
const PLATE = { x: -56, y: -44, w: 292, d: 100, r: 10 };
const TRACK = { x: -10, y: -10, w: 228, d: 20, r: 2 };
const TROUGH = { x: -10, y: 17, w: 228, d: 22 };
const RACK = { x: -44, y: -31, w: 18, d: 64, r: 1.5 };
const TRAY = { x: -48, y: 38, w: 30, d: 15 };
const SLOTS = 8;
const SLOT = (index) => ({ x: -41, y: -28 + index * 7.6, w: 12, d: 6, r: 0.6 });
const CHIP = (index) => ({ x: -44.5 + (index % 3) * 8.6, y: 41 + Math.floor(index / 3) * 6.2, w: 6.8, d: 5, r: 0.7 });
const FULL = 254 * SCALE;
const BLADE_REST = 6;
const BLADE_CUT = 3.2;
const TOUR_A = [0, 0, 0, 1, 0, 0];
const TOUR_B = [0, 1, 1, 0, 0, 1, 0];

export function figBool() {
  const { P, height: HEIGHT } = fitArt(
    [...k.boxCorners(PLATE, -17, 0), [0, -22.5, 15], [-34, 0, 5], [0, 45.5, 7]],
    WIDTH,
    { pad: 30, azimuth: AZ },
  );

  const bar = (plan, z, h, style) => S(k.slabOf(plan, z, h, P, 2, 0.3), style);
  const stripStyle = { tone: "hi", lit: true, crease: "none" };

  function trackArt() {
    const ticks = k.topTicks(0, FULL, SCALE * 32, 4, TRACK.y + TRACK.d, 3, [1.6, 3], P);
    return [
      S(k.slabOf(TRACK, 0, 3, P, 6, 0.5), { tone: "lo" }),
      L(k.planOutline(k.insetPlan(TRACK, 2.6), 3, P, 6), { tone: "faint" }),
      L(ticks.minor, { tone: "lo" }),
      L(ticks.major, { tone: "mid" }),
      S(k.slabOf({ x: -17, y: -12, w: 7, d: 24, r: 1 }, 0, 9, P, 4, 0.5), { tone: "mid" }),
      S(k.slabOf({ x: 208.5, y: -12, w: 5, d: 24, r: 0.6 }, 0, 3, P, 3, 0.3), { tone: "lo", crease: "none" }),
    ].join("");
  }

  function railArt() {
    const stop = (x) => S(k.slabOf({ x, y: -27, w: 4, d: 9, r: 0.8 }, 4, 4, P, 3, 0.4), { tone: "mid" });
    return [
      S(k.slabOf({ x: -10, y: -25, w: 228, d: 5, r: 1 }, 0, 4, P, 3, 0.4), { tone: "mid" }),
      stop(-10),
      stop(214),
    ].join("");
  }

  function fenceArt(prob) {
    return [
      S(k.slabOf({ x: -7, y: -28, w: 14, d: 11, r: 1.6 }, 4, 5, P, 4, 0.5), { tone: "mid" }),
      L(k.planOutline(k.insetPlan({ x: -7, y: -28, w: 14, d: 11, r: 1.6 }, 2.6), 9, P, 4), { tone: "faint" }),
      knobArt(P, [0, -22.5], 9, { r: 4.4, h: 3.4 }),
      `<g data-part="dial">${pointerArt(P, [0, -22.5], 12.4, -Math.PI / 2 + (prob / 255) * Math.PI * 1.5, 4.4)}</g>`,
    ].join("");
  }

  function rackArt() {
    const out = [S(k.slabOf(RACK, 0, 2, P, 4, 0.4), { tone: "lo" })];
    for (let index = 0; index < SLOTS; index++) {
      out.push(L(k.planOutline(SLOT(index), 2, P, 2), { tone: "mid" }));
    }
    out.push(D([[RACK.x + 3, RACK.y + 2.6, 2], [RACK.x + RACK.w - 3, RACK.y + RACK.d - 2.6, 2]].map((point) => k.iso(point, P)), { size: 0.45 }));
    for (let index = 0; index < SLOTS; index++) {
      out.push(`<g class="digit" data-slot="${index}" hidden>${bar(k.insetPlan(SLOT(index), 1), 2, 2.4, { tone: "hi" })}</g>`);
    }
    return out.join("");
  }

  function trayBytesArt() {
    const tray = trayArt(P, TRAY, { floor: 1.2, wall: 5, t: 2.2 });
    const chips = Array.from({ length: 6 }, (_, index) => `<g class="byte" data-byte="${index}" hidden>${bar(CHIP(index), 1.2, 2.4, { tone: "hi", lit: true })}</g>`).join("");
    return tray.floor + tray.far + chips + tray.near;
  }

  function labelArt() {
    const plan = { x: 40, y: 44, w: 44, d: 9, r: 1.5 };
    const rules = [30, 22, 36].map((length, index) => k.lineOnTop([plan.x + 5, plan.y + 2.6 + index * 2.2], [plan.x + 5 + length, plan.y + 2.6 + index * 2.2], 0.8, P)).join("");
    return [
      S(k.slabOf(plan, 0, 0.8, P, 4), { tone: "lo", crease: "none" }),
      L(rules, { tone: "lo", free: true }),
    ].join("");
  }

  const trough = trayArt(P, TROUGH, { floor: 1.2, wall: 4.5, t: 2.5 });
  const svg = k.figureSvg({
    width: WIDTH,
    height: HEIGHT,
    label: "一台切纸条机。导轨上一条绿色纸条，代表还没确定的范围；带旋钮的切刀按概率停在某个位置切一刀，留下一截，另一截掉进前边的废料槽。留下的那截太短时会被拉长，左边一个八格的架子接着滚出来的数位，凑满八格吐出一个字节。",
    body: [
      `<g class="tint">${plateArt(P, PLATE)}</g>`,
      labelArt(),
      rackArt(),
      trayBytesArt(),
      railArt(),
      `<g data-part="fence" transform="${k.translateAlong(P, [0, 0, 0])}">${fenceArt(200)}</g>`,
      `<g class="tint2">${trackArt()}</g>`,
      `<g class="tint">${trough.floor + trough.far}</g>`,
      `<g data-part="heap"></g>`,
      `<g data-part="strip">${bar({ x: 0, y: -7, w: FULL, d: 14, r: 0.4 }, 3, 1.8, stripStyle)}</g>`,
      `<g data-part="clamp">${bar({ x: -3, y: -8, w: 3, d: 16, r: 0.5 }, 3, 4.5, { tone: "mid" })}</g>`,
      `<g data-part="pusher">${bar({ x: FULL, y: -8, w: 3, d: 16, r: 0.5 }, 3, 4.5, { tone: "mid" })}</g>`,
      `<g data-part="scraps"></g>`,
      trough.near,
      `<g data-part="blade" transform="${k.translateAlong(P, [0, 0, 0])}">${bar({ x: -0.8, y: -17, w: 1.6, d: 25, r: 0.2 }, BLADE_REST, 8, { tone: "hi" })}</g>`,
    ],
  });

  const live = `
{
  const stage = document.getElementById("boolcode");
  const P = ${JSON.stringify(P)};
  const SCALE = ${SCALE};
  const kNorm = ${JSON.stringify(kNorm)};
  const kNewRange = ${JSON.stringify(kNewRange)};
  const rest = (part) => stage.querySelector('[data-part="' + part + '"]');
  const fence = rest("fence"), blade = rest("blade"), strip = rest("strip"), clamp = rest("clamp"), pusher = rest("pusher");
  const scraps = rest("scraps"), heap = rest("heap"), dial = rest("dial");
  const digits = [...stage.querySelectorAll("[data-slot]")], bytes = [...stage.querySelectorAll("[data-byte]")];
  const readout = stage.parentElement.querySelector("[data-readout]");
  // src/utils/bit_writer_utils.c:109-125 and 61-84, state and all.
  const coder = { range: 254, value: 0, nb: -8, run: 0, bytes: [], spent: 0, count: 0 };
  const put = (bit, prob) => {
    const split = (coder.range * prob) >> 8, before = coder.range;
    if (bit) { coder.value += split + 1; coder.range -= split + 1; }
    else coder.range = split;
    const kept = coder.range;
    let shift = 0, byte = -1;
    if (coder.range < 127) {
      shift = kNorm[coder.range];
      coder.range = kNewRange[coder.range];
      coder.value <<= shift;
      coder.nb += shift;
      if (coder.nb > 0) {
        const s = 8 + coder.nb, bits = coder.value >> s;
        coder.value -= bits << s;
        coder.nb -= 8;
        if ((bits & 0xff) !== 0xff) {
          if (bits & 0x100 && coder.bytes.length) coder.bytes[coder.bytes.length - 1]++;
          for (; coder.run > 0; --coder.run) coder.bytes.push(bits & 0x100 ? 0x00 : 0xff);
          coder.bytes.push(bits & 0xff);
          byte = coder.bytes.length - 1;
        } else coder.run++;
      }
    }
    coder.count++;
    coder.spent += -Math.log2(kept / before);
    return { split, shift, byte, cost: -Math.log2(kept / before) };
  };
  const view = {
    lo: { at: 0, target: 0 }, len: { at: ${FULL}, target: ${FULL} },
    fence: { at: 0, target: 0 }, blade: { at: ${BLADE_REST}, target: ${BLADE_REST} },
  };
  const moving = [];
  const landed = new Map();
  let prob = 200, events = [], now = 0, said = "", last = null;
  const say = (text) => { if (text !== said) { said = text; readout.textContent = text; } };
  const schedule = (delay, run) => events.push({ at: now + delay, run });
  const show = (node, on) => node.toggleAttribute("hidden", !on);
  const barPaths = (x, w) => slabOf({ x, y: -7, w, d: 14, r: 0.4 }, 3, 1.8, P, 2, 0.3);
  // Rewrite only the paths of a solid whose shape or place changes this frame.
  const writeSolid = (node, paths) => {
    node.querySelector(".iso-fill").setAttribute("d", paths.fill);
    [...node.querySelectorAll(".iso-shade")].forEach((path, index) => path.setAttribute("d", paths.shades[index] || ""));
    node.querySelector(".iso-top").setAttribute("d", paths.top);
    node.querySelector(".iso-edge").setAttribute("d", paths.outline);
  };
  const report = (result) => {
    last = result;
    say("第 " + coder.count + " 位 = " + result.bit + "，花 " + result.cost.toFixed(2) + " 比特，累计 " + coder.spent.toFixed(1) + " 比特，" + coder.bytes.length + " 字节");
  };
  const refresh = () => {
    digits.forEach((node, index) => show(node, index < Math.max(0, coder.nb)));
    bytes.forEach((node, index) => show(node, index < Math.min(6, coder.bytes.length)));
  };
  const zero = () => {
    Object.assign(coder, { range: 254, value: 0, nb: -8, run: 0, bytes: [], spent: 0, count: 0 });
    for (const item of moving) item.node.remove();
    moving.length = 0;
    heap.innerHTML = "";
    landed.clear();
    view.lo.at = view.lo.target = 0;
    view.len.at = view.len.target = ${FULL};
    view.fence.at = view.fence.target = 0;
    view.blade.at = view.blade.target = ${BLADE_REST};
    refresh();
  };
  const setProb = (next) => {
    prob = Math.min(240, Math.max(16, next));
    const angle = -Math.PI / 2 + (prob / 255) * Math.PI * 1.5;
    dial.innerHTML = lineOnTop([0, -22.5], [Math.cos(angle) * 4.4, -22.5 + Math.sin(angle) * 4.4], 12.4, P);
  };
  const feed = (bit, probability) => {
    const result = put(bit, probability);
    result.bit = bit;
    report(result);
    const lo = view.lo.target, len = view.len.target, cut = lo + result.split * SCALE;
    view.fence.target = cut;
    schedule(0.3, () => { view.blade.target = ${BLADE_CUT}; });
    schedule(0.46, () => {
      view.blade.target = ${BLADE_REST};
      const [from, to] = bit ? [lo, lo + (result.split + 1) * SCALE] : [cut, lo + len];
      // Keeping the right piece moves the left end and shortens the strip by the same amount.
      if (bit) { view.lo.target = to; view.len.target = len - (result.split + 1) * SCALE; }
      else view.len.target = cut - lo;
      const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
      node.innerHTML = solidSvg(barPaths(from, to - from), { tone: "hi", crease: "none" });
      scraps.appendChild(node);
      moving.push({ node, from, to, age: 0 });
    });
    if (result.shift) {
      schedule(0.82, () => { view.len.target = coder.range * SCALE; });
      schedule(1.2, () => { view.lo.target = 0; });
      schedule(1.24, () => refresh());
    }
    return result.shift ? 1.75 : 1.05;
  };
  // One step answers one yes/no question. The first six answers come with the probability at
  // 200, the rest with it at 128, where every answer costs about one whole bit.
  const steps = [
    ...${JSON.stringify(TOUR_A)}.map((bit) => () => feed(bit, 200)),
    ...${JSON.stringify(TOUR_B)}.map((bit, index) => () => { if (!index) setProb(128); feed(bit, 128); }),
  ];
  const reset = () => { zero(); events = []; now = 0; setProb(200); say("纸条全长 254，等第一位进来"); };
  const standing = () => {
    zero();
    for (const bit of ${JSON.stringify(TOUR_A)}) feed(bit, 200);
    events = [];
    view.lo.at = view.lo.target; view.len.at = view.len.target; view.fence.at = view.fence.target;
    moving.length = 0;
    scraps.innerHTML = "";
    say("6 个问题共花 " + coder.spent.toFixed(2) + " 比特，还没凑出 1 个字节");
  };
  stage.addEventListener("keydown", (event) => {
    if (event.key === "0" || event.key === "1") { events = []; feed(Number(event.key), prob); }
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") setProb(prob + 8);
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") setProb(prob - 8);
    else return;
    event.preventDefault();
  });
  makeStage(stage, {
    steps,
    reset,
    standing,
    step: (dt, ctx) => {
      // Without motion every part of a step happens at once.
      now += ctx.calm ? 1e9 : dt;
      for (const event of events.filter((item) => item.at <= now)) { events = events.filter((item) => item !== event); event.run(); }
      view.lo.at = follow(view.lo.at, view.lo.target, dt, 0.16, ctx.calm);
      view.len.at = follow(view.len.at, view.len.target, dt, 0.16, ctx.calm);
      view.fence.at = follow(view.fence.at, view.fence.target, dt, 0.09, ctx.calm);
      view.blade.at = follow(view.blade.at, view.blade.target, dt, 0.05, ctx.calm);
      writeSolid(strip, barPaths(view.lo.at, Math.max(0.2, view.len.at)));
      writeSolid(clamp, slabOf({ x: view.lo.at - 3, y: -8, w: 3, d: 16, r: 0.5 }, 3, 4.5, P, 2, 0.3));
      writeSolid(pusher, slabOf({ x: view.lo.at + view.len.at, y: -8, w: 3, d: 16, r: 0.5 }, 3, 4.5, P, 2, 0.3));
      fence.setAttribute("transform", translateAlong(P, [view.fence.at, 0, 0]));
      blade.setAttribute("transform", translateAlong(P, [view.fence.at, 0, view.blade.at - ${BLADE_REST}]));
      for (const item of moving) {
        item.age = ctx.calm ? 1 : Math.min(1, item.age + dt / 0.7);
        const u = item.age * item.age * (3 - 2 * item.age);
        const lift = Math.sin(Math.PI * u) * 3.2;
        item.node.setAttribute("transform", translateAlong(P, [0, 24.5 * u, lift - 1.8 * u]));
        if (item.age >= 1 && !item.done) {
          item.done = true;
          const key = item.from + ":" + item.to;
          const level = landed.get(key) || 0;
          landed.set(key, level + 1);
          const settled = document.createElementNS("http://www.w3.org/2000/svg", "g");
          settled.setAttribute("transform", translateAlong(P, [0, 24.5, -1.8 + level * 1.8]));
          settled.innerHTML = item.node.innerHTML;
          heap.appendChild(settled);
        }
      }
      for (let index = moving.length - 1; index >= 0; index--) if (moving[index].done) { moving[index].node.remove(); moving.splice(index, 1); }
      return events.length > 0 || moving.length > 0 || view.lo.at !== view.lo.target || view.len.at !== view.len.target || view.fence.at !== view.fence.target || view.blade.at !== view.blade.target;
    },
  });
}
`;

  return {
    id: "boolcode",
    hint: "按 0 或 1 喂一位，按 ← → 调概率",
    title: "切纸条机：大概率的事，只切掉窄窄一条",
    fig: "图 3",
    label: "布尔编码",
    readout: "纸条全长 254，等第一位进来",
    keys: [
      { mark: "lit", label: "纸条：还没确定的范围，越切越短，太短就拉长再切" },
      { mark: "raised", label: "八格架子：拉长时滚出来的数位，攒满八格吐一个字节" },
    ],
    caption: "切刀停在哪儿由这一位的概率决定：下一位大概率是 0，切刀就靠右，留下左边窄窄一条；下一位是 1，就留下右边那条。留下的一截如果不到 127，会被拉长到 127 以上再切，每拉长一次左边架子多一个数位。架子上的数位和托盘里的字节，都是按 libwebp 的 VP8PutBit 原样算出来的。",
    svg,
    live,
  };
}

export function boolFigure() {
  const parts = figBool();
  return { html: figure(parts), live: parts.live };
}
