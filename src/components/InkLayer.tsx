"use client";

import { useEffect } from "react";
import { arrow, bracket, lay, loop, pace, rng, underline, type InkStroke } from "@/lib/ink";

/**
 * Draws hover and keyboard-focus states by hand.
 *
 * One listener for the whole app. Components only say what should be inked:
 *   .bracket            the typed [ ] are redrawn in pen
 *   .ink-loop           a loop is thrown around it (pills, buttons)
 *   [data-ink-line]     underlined, one stroke per line of text
 *   [data-ink-arrow]    the icon is redrawn in pen
 * Lines and arrows react to their nearest .group, or to themselves.
 */

const HOSTS = ".bracket, .ink-loop, .group";
const LIFT_MS = 45;
const MARGIN = 16;

interface Mark {
  end(): void;
}

function strokesFor(host: HTMLElement, seed: number): InkStroke[] {
  const r = rng(seed);
  const all = (sel: string) => [...(host.matches(sel) ? [host] : []), ...host.querySelectorAll<HTMLElement>(sel)];
  const out: InkStroke[] = [];

  if (host.matches(".bracket")) {
    for (const side of ["l", "r"] as const) {
      const b = host.querySelector(`.bracket-${side}`)?.getBoundingClientRect();
      if (b) out.push(bracket(b.left + b.width / 2, b.top + b.height / 2, parseFloat(getComputedStyle(host).fontSize) * 1.15, side, r));
    }
  }
  for (const el of all("[data-ink-line]")) for (const b of el.getClientRects()) if (b.width > 4) out.push(underline(b.left, b.bottom + 1.5, b.width, r));
  for (const el of host.querySelectorAll<HTMLElement>("[data-ink-arrow]")) {
    const b = el.getBoundingClientRect();
    if (b.width) out.push(...arrow(b.left + b.width / 2, b.top + b.height / 2, b.width, el.dataset.inkArrow === "e" ? "e" : "ne", r));
  }
  // The loop comes last: the arrow it surrounds should never go missing.
  if (host.matches(".ink-loop")) {
    const b = host.getBoundingClientRect();
    out.push(loop(b.left, b.top, b.width, b.height, r));
  }
  return out;
}

function mark(host: HTMLElement): Mark | null {
  const strokes = strokesFor(host, (Math.random() * 2 ** 32) | 0);
  if (!strokes.length) return null;

  const xs = strokes.flatMap((s) => s.points.map((p) => p.x));
  const ys = strokes.flatMap((s) => s.points.map((p) => p.y));
  const [x0, y0] = [Math.min(...xs) - MARGIN, Math.min(...ys) - MARGIN];
  const [w, h] = [Math.max(...xs) + MARGIN - x0, Math.max(...ys) + MARGIN - y0];
  const dpr = Math.min(3, window.devicePixelRatio || 1);

  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "ink-canvas no-print";
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  Object.assign(canvas.style, { left: `${x0}px`, top: `${y0}px`, width: `${canvas.width / dpr}px`, height: `${canvas.height / dpr}px` });
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, -x0 * dpr, -y0 * dpr);

  // Colours: blue marker for loops, black ink on white pills, otherwise the text's own.
  const root = getComputedStyle(document.documentElement);
  const own = root.getPropertyValue(host.className.includes("text-danger") ? "--danger" : "--ink").trim();
  const isLoop = host.matches(".ink-loop");
  const inner = getComputedStyle(host).color;
  const colour = (i: number) => (isLoop ? (i === strokes.length - 1 ? root.getPropertyValue("--accent").trim() : inner) : own);

  // Modal dialogs live in the top layer, so their ink has to be drawn inside them.
  (host.closest("dialog") ?? document.body).append(canvas);
  host.setAttribute("data-inked", "");

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const origin = host.getBoundingClientRect();
  const started = performance.now();
  const laid = strokes.map(() => 0);
  let frame = 0;
  let over = false;

  const tick = (now: number) => {
    if (!host.isConnected) return end();
    let t = still ? Infinity : now - started;
    strokes.forEach((s, i) => {
      if (t > 0 && laid[i] < s.points.length) {
        const to = Math.ceil(pace(Math.min(1, t / s.ms)) * s.points.length);
        ctx.fillStyle = colour(i);
        lay(ctx, s, laid[i], to);
        laid[i] = Math.max(laid[i], to);
      }
      t -= s.ms + LIFT_MS;
    });
    // Stay on the paper: follow the element if the page scrolls under the cursor.
    const b = host.getBoundingClientRect();
    canvas.style.transform = `translate(${b.left - origin.left}px, ${b.top - origin.top}px)`;
    if (!over) frame = requestAnimationFrame(tick);
  };

  function end() {
    if (over) return;
    over = true;
    cancelAnimationFrame(frame);
    host.removeAttribute("data-inked");
    canvas.style.opacity = "0";
    setTimeout(() => canvas.remove(), 180);
  }

  tick(started);
  return { end };
}

export function InkLayer() {
  useEffect(() => {
    let host: HTMLElement | null = null;
    let current: Mark | null = null;

    const show = (next: HTMLElement | null) => {
      if (next === host) return;
      current?.end();
      host = next;
      current = next ? mark(next) : null;
    };
    const find = (target: EventTarget | null) => {
      const el = target instanceof Element ? (target.closest<HTMLElement>(HOSTS) ?? target.closest<HTMLElement>("[data-ink-line]")) : null;
      return el && !el.matches(":disabled") ? el : null;
    };

    const over = (e: PointerEvent) => e.pointerType !== "touch" && show(find(e.target));
    const leave = () => show(null);
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) show(find(e.target));
    };

    document.addEventListener("pointerover", over);
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", leave);
    return () => {
      document.removeEventListener("pointerover", over);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", leave);
      show(null);
    };
  }, []);
  return null;
}
