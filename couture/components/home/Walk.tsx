"use client";
import { useEffect, useRef } from "react";
import { useIdle, useMedia, useReducedMotion } from "@/lib/hooks";

/* Three walks through the same boutique, drawn by scripts/boutique: `ratio` is how much nearer each step brings the chairs. */
const SETS = { wide: { n: 32, ratio: 1.0158 }, mid: { n: 24, ratio: 1.0055 }, tall: { n: 28, ratio: 1.0042 } };
/* a phone held upright, then tablets and squarish windows; anything wider gets the wide one */
const UPRIGHT = "(max-aspect-ratio: 31/50)", SQUARE = "(max-aspect-ratio: 27/20)";
/* browsers keep these for a month: raise the number whenever the pictures are drawn again */
const url = (k: string, i: number) => `/boutique/${k}-${String(i).padStart(2, "0")}.webp?v=5`;

/** The boutique. The first picture is an ordinary image; once the page is quiet the rest arrive, coarse steps first, and `progress` (0 to 1) walks through them. */
export function Walk({ progress }: { progress: React.RefObject<number> }) {
  const canvas = useRef<HTMLCanvasElement>(null), idle = useIdle(), calm = useReducedMotion(), upright = useMedia(UPRIGHT), square = useMedia(SQUARE);
  useEffect(() => {
    const el = canvas.current, c = el?.getContext("2d", { alpha: false });
    if (!el || !c || !idle || calm || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const kind = upright ? "tall" : square ? "mid" : "wide", { n, ratio } = SETS[kind], got: (HTMLImageElement | undefined)[] = [];
    let live = true, raf = 0, at = progress.current * (n - 1), was = -1, last = "";
    const order = [...new Set([8, 4, 2, 1].flatMap((s) => Array.from({ length: Math.ceil(n / s) }, (_, i) => i * s).concat(n - 1)))];
    const next = async () => {
      while (live && order.length) {
        const i = order.shift()!, im = new Image();
        im.src = url(kind, i);
        try { await im.decode(); } catch { continue; }
        got[i] = im;
        last = "";
      }
    };
    for (let k = 0; k < 4; k++) void next();
    const near = (i: number, d: 1 | -1) => { for (let k = i; k >= 0 && k < n; k += d) if (got[k]) return k; return -1; };
    const paint = (i: number, alpha: number) => {
      const im = got[i]!, s = Math.max(el.width / im.width, el.height / im.height) * ratio ** (at - i) * 1.02, w = im.width * s, h = im.height * s;
      c.globalAlpha = alpha;
      c.drawImage(im, (el.width - w) / 2, (el.height - h) / 2, w, h);
    };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // while scrolling, blend between steps; at rest, settle on one whole picture so it is perfectly sharp
      const to = progress.current * (n - 1), want = to !== was ? to : Math.round(to);
      was = to;
      at = Math.abs(want - at) < 0.01 ? want : at + (want - at) * 0.16;
      const d = Math.min(devicePixelRatio, 2), w = Math.round(el.clientWidth * d), h = Math.round(el.clientHeight * d), key = `${at.toFixed(2)} ${w} ${h}`;
      if (key === last || !got[0]) return;
      last = key;
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; c.imageSmoothingQuality = "high"; }
      // the step behind us, with the step ahead dissolving in over it
      const a = near(Math.floor(at), -1), b = near(Math.min(n - 1, Math.floor(at) + 1), 1);
      paint(a, 1);
      if (b > a) paint(b, (at - a) / (b - a));
      el.style.opacity = "1";
    };
    const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) tick(); });
    io.observe(el);
    return () => { live = false; io.disconnect(); cancelAnimationFrame(raf); };
  }, [idle, calm, upright, square, progress]);
  return (
    <>
      <picture>
        <source media={UPRIGHT} srcSet={url("tall", 0)} />
        <source media={SQUARE} srcSet={url("mid", 0)} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url("wide", 0)} alt="A wood-panelled saree boutique, its shelves full of folded silks. Two women in silk sarees and gold jewellery, one in blue and one in red, sit in velvet chairs on either side of a small round table." fetchPriority="high" className="absolute inset-0 size-full scale-[1.02] object-cover" />
      </picture>
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full opacity-0" />
    </>
  );
}
