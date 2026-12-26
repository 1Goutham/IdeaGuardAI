/**
 * Hand-drawn strokes.
 *
 * A stroke is a path a hand would make: it drifts, its pressure varies, it
 * eases in and tapers out. It is laid down as thousands of tiny dabs that
 * catch or skip on a fixed paper grain, which is what makes a drawn line look
 * drawn rather than like a wobbly vector. No springs, no overshoot.
 */

export interface InkPoint {
  x: number;
  y: number;
  /** Pressure, 0..1. */
  p: number;
}

export interface InkStroke {
  points: InkPoint[];
  /** Nib width in px at full pressure. */
  width: number;
  /** How long the hand takes, in ms. */
  ms: number;
}

export type Rng = () => number;

/** Small seeded generator, so a stroke can be reproduced in tests. */
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (r: Rng, a: number, b: number) => a + (b - a) * r();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Smooth 1D noise in -1..1. `wave` is the distance between bumps. */
function drift(r: Rng, wave: number): (d: number) => number {
  const v = Array.from({ length: 64 }, () => r() * 2 - 1);
  return (d) => {
    const x = d / wave;
    const i = Math.floor(x);
    return v[i & 63] + (v[(i + 1) & 63] - v[i & 63]) * smooth(x - i);
  };
}

type XY = [number, number];

/** Catmull-Rom through the guide points, resampled every half pixel, then given a hand. */
function draw(guide: XY[], r: Rng, width: number, o: { wander?: number; speed?: number; taper?: number } = {}): InkStroke {
  const raw: XY[] = [];
  for (let i = 0; i < guide.length - 1; i++) {
    const [a, b, c, d] = [guide[Math.max(0, i - 1)], guide[i], guide[i + 1], guide[Math.min(guide.length - 1, i + 2)]];
    for (let k = 0; k < 24; k++) {
      const t = k / 24;
      const f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      raw.push([f(0), f(1)]);
    }
  }
  raw.push(guide[guide.length - 1]);

  const at = [0];
  for (let i = 1; i < raw.length; i++) at.push(at[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const length = at[at.length - 1];
  const wander = o.wander ?? 0.6;
  const [slowX, slowY, tremorX, tremorY, press] = [drift(r, 34), drift(r, 34), drift(r, 6), drift(r, 6), drift(r, 22)];
  const taper = o.taper ?? 0.3;

  const points: InkPoint[] = [];
  let j = 0;
  const n = Math.max(2, Math.ceil(length / 0.5));
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * length;
    while (j < at.length - 2 && at[j + 1] < d) j++;
    const k = (d - at[j]) / (at[j + 1] - at[j] || 1);
    const u = d / length;
    const landing = Math.min(1, 0.55 + (d / 5) * 0.45);
    const lifting = 1 - taper * smooth(Math.max(0, (u - 0.72) / 0.28));
    points.push({
      x: raw[j][0] + (raw[j + 1][0] - raw[j][0]) * k + slowX(d) * wander + tremorX(d) * 0.14,
      y: raw[j][1] + (raw[j + 1][1] - raw[j][1]) * k + slowY(d) * wander + tremorY(d) * 0.14,
      p: Math.max(0.2, Math.min(1, (0.8 + press(d) * 0.2) * landing * lifting)),
    });
  }
  return { points, width, ms: Math.min(560, 90 + length * (o.speed ?? 1.5)) };
}

/** One quick pass under a word. Longer ones sometimes double back, like the swoosh in the logo. */
export function underline(x: number, y: number, w: number, r: Rng, width = 1.5): InkStroke {
  const rise = between(r, 0.4, 1.8);
  const bow = between(r, -1.1, 1.1);
  const guide: XY[] = [
    [x + between(r, -2.5, 1), y + rise],
    [x + w * between(r, 0.26, 0.38), y + bow * 0.8 + rise * 0.4],
    [x + w * between(r, 0.62, 0.74), y + bow - rise * 0.2],
    [x + w + between(r, 0, 4), y - rise * 0.6],
  ];
  if (w > 70 && r() < 0.4) {
    const back = between(r, 0.38, 0.6);
    guide.push([x + w * 0.86, y + between(r, 2.2, 3)], [x + w * back, y + between(r, 3.2, 4.2)]);
  }
  return draw(guide, r, width, { speed: w > 160 ? 0.9 : 1.6, wander: 0.45, taper: 0.55 });
}

/** A square bracket in one stroke: tick, corner, down, corner, tick. `cx, cy` is its middle. */
export function bracket(cx: number, cy: number, h: number, side: "l" | "r", r: Rng, width = 1.35): InkStroke {
  const s = side === "l" ? 1 : -1;
  const tick = h * between(r, 0.27, 0.36);
  const spine = cx - (s * h) / 8 + between(r, -0.4, 0.4);
  const lean = between(r, -0.5, 0.5);
  const top = cy - h / 2 + between(r, -0.6, 0.6);
  const bottom = cy + h / 2 + between(r, -0.6, 0.6);
  const guide: XY[] = [
    [spine + s * tick, top + between(r, -0.4, 0.5)],
    [spine + s * 1.1 + lean, top + between(r, -0.2, 0.3)],
    [spine + lean, top + 1.1],
    [spine + lean * 0.3 + between(r, -0.35, 0.35), cy],
    [spine - lean, bottom - 1.1],
    [spine + s * 1.1 - lean, bottom],
    [spine + s * tick * between(r, 0.95, 1.2), bottom + between(r, -0.7, 0.3)],
  ];
  return draw(guide, r, width, { speed: 5, wander: 0.22 });
}

/** A loop thrown around something. Starts top left, runs past its own beginning, never quite meets. */
export function loop(x: number, y: number, w: number, h: number, r: Rng, width = 2): InkStroke {
  const [cx, cy] = [x + w / 2, y + h / 2];
  const pad = between(r, 5.5, 7);
  const start = Math.PI * between(r, 1.18, 1.3);
  const sweep = Math.PI * 2 * between(r, 1.05, 1.11);
  const tilt = between(r, -0.02, 0.012);
  const grow = between(r, 1.5, 3.5);
  const squash = 2 / 3.1; // between an ellipse and the pill it surrounds
  const guide: XY[] = [];
  const n = 26;
  for (let i = 0; i <= n; i++) {
    const a = start + (sweep * i) / n;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const out = pad + (grow * i) / n + between(r, -0.7, 0.7);
    const px = Math.sign(c) * Math.abs(c) ** squash * (w / 2 + out);
    const py = Math.sign(s) * Math.abs(s) ** squash * (h / 2 + out);
    guide.push([cx + px - py * tilt, cy + py + px * tilt]);
  }
  return draw(guide, r, width, { speed: 1.05, wander: 0.5, taper: 0.6 });
}

/** Shaft first, then the head: two strokes with a lift between. */
export function arrow(cx: number, cy: number, size: number, dir: "ne" | "e", r: Rng, width = 1.5): InkStroke[] {
  const s = size * 0.36;
  const j = () => between(r, -0.35, 0.35);
  if (dir === "e") {
    const tip: XY = [cx + s * 1.15, cy + j()];
    return [
      draw([[cx - s * 1.15, cy + j()], [cx, cy + j() * 1.4], tip], r, width, { speed: 7, wander: 0.2 }),
      draw([[tip[0] - s * 0.75, tip[1] - s * 0.8 + j()], [tip[0] - 0.4, tip[1] - 0.4], tip, [tip[0] - 0.4, tip[1] + 0.4], [tip[0] - s * 0.8, tip[1] + s * 0.75 + j()]], r, width, { speed: 7, wander: 0.15 }),
    ];
  }
  const tip: XY = [cx + s + j(), cy - s + j()];
  return [
    draw([[cx - s, cy + s + j()], [cx + j() * 1.4, cy + j()], tip], r, width, { speed: 7, wander: 0.2 }),
    draw([[tip[0] - s * 1.45, tip[1] + j()], [tip[0] - 0.6, tip[1] - 0.1], tip, [tip[0] + 0.1, tip[1] + 0.6], [tip[0] + j(), tip[1] + s * 1.45]], r, width, { speed: 7, wander: 0.15 }),
  ];
}

/* ---- laying ink on paper ------------------------------------------------ */

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** The tooth of the paper: fine fibres plus slightly larger hollows. Fixed in place, 0..1. */
const grain = (x: number, y: number) => hash(Math.floor(x * 2), Math.floor(y * 2)) * 0.6 + hash(Math.floor(x / 1.4) + 911, Math.floor(y / 1.4) - 77) * 0.4;

/** Lays down points `from`..`to` of a stroke. Call repeatedly with growing ranges to animate. */
export function lay(ctx: CanvasRenderingContext2D, stroke: InkStroke, from: number, to: number) {
  const { points, width } = stroke;
  for (let i = Math.max(1, from); i < Math.min(points.length, to); i++) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
    const half = (width * (0.55 + 0.45 * b.p)) / 2;
    for (let o = -half; o <= half; o += 0.35) {
      // Bristles don't land in a neat row, so stagger them along the stroke.
      const slip = (hash(i, Math.round(o * 20)) - 0.5) * 1.1;
      const [x, y] = [b.x + nx * o + ny * slip, b.y + ny * o - nx * slip];
      const edge = 1 - Math.abs(o / (half + 0.2)) ** 3 * 0.7;
      const catches = b.p * 1.62 * edge - grain(x, y) * 1.05;
      if (catches <= 0) continue;
      ctx.globalAlpha = Math.min(0.62, catches * 0.95);
      ctx.fillRect(x - 0.35, y - 0.35, 0.7, 0.7);
    }
  }
  ctx.globalAlpha = 1;
}

/** A hand's pace: quick through the middle, slower where it sets down and lifts. */
export const pace = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
