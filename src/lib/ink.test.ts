import { describe, expect, it } from "vitest";
import { arrow, bracket, loop, pace, rng, underline } from "./ink";

describe("ink", () => {
  it("draws a different stroke every time, but the same one for the same seed", () => {
    expect(underline(0, 0, 80, rng(1))).toEqual(underline(0, 0, 80, rng(1)));
    expect(underline(0, 0, 80, rng(1)).points).not.toEqual(underline(0, 0, 80, rng(2)).points);
  });

  it("stays close to what it marks, whatever the seed", () => {
    for (let s = 0; s < 200; s++) {
      for (const p of underline(0, 0, 120, rng(s)).points) {
        expect(Math.abs(p.y)).toBeLessThan(7);
        expect(p.x).toBeGreaterThan(-6);
        expect(p.x).toBeLessThan(130);
      }
      // A loop goes around a 118×36 pill without crossing its text.
      for (const p of loop(0, 0, 118, 36, rng(s)).points) expect(p.x > 16 && p.x < 102 && p.y > 6 && p.y < 30).toBe(false);
      for (const p of bracket(0, 0, 14, "l", rng(s)).points) expect(Math.hypot(p.x, p.y)).toBeLessThan(12);
    }
  });

  it("varies pressure and lifts off lighter than it presses", () => {
    const p = underline(0, 0, 120, rng(5)).points.map((x) => x.p);
    expect(Math.max(...p) - Math.min(...p)).toBeGreaterThan(0.2);
    expect(p.at(-1)!).toBeLessThan(Math.max(...p));
  });

  it("finishes quickly and never overshoots", () => {
    const total = arrow(0, 0, 14, "ne", rng(3)).reduce((n, s) => n + s.ms, 0);
    expect(total).toBeLessThan(500);
    let last = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      expect(pace(t)).toBeGreaterThanOrEqual(last);
      expect(pace(t)).toBeLessThanOrEqual(1);
      last = pace(t);
    }
  });
});
