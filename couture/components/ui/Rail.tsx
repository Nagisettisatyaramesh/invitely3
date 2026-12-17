"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/format";
import { ChevronIcon } from "./icons";

export const Arrows = ({ onGo, what, className }: { onGo: (d: 1 | -1) => void; what: string; className?: string }) => (
  <div className={cx("flex gap-2", className)}>
    {([-1, 1] as const).map((d) => (
      <button key={d} onClick={() => onGo(d)} aria-label={`${d < 0 ? "Previous" : "Next"} ${what}`} className="grid size-11 place-items-center rounded-full bg-white text-ink shadow-[0_4px_16px_rgb(29_27_32/0.12)] transition-colors hover:bg-crimson hover:text-white">
        <ChevronIcon className={cx("size-5", d < 0 ? "rotate-90" : "-rotate-90")} />
      </button>
    ))}
  </div>
);

/** A sideways rail: native swipe on touch, drag with a mouse, arrow buttons, and an opening position in the middle of the line-up. */
export function Rail({ label, what, head, hint, className, children }: { label: string; what: string; head?: React.ReactNode; hint?: string; className?: string; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null), drag = useRef<{ x: number; left: number; moved: boolean } | null>(null), [held, setHeld] = useState(false);
  useEffect(() => {
    const t = el.current;
    if (t) t.scrollLeft = (t.scrollWidth - t.clientWidth) / 2;
  }, []);
  const go = (d: 1 | -1) => {
    const t = el.current!, w = (t.firstElementChild as HTMLElement).offsetWidth;
    t.scrollBy({ left: d * Math.max(w * 1.5, t.clientWidth * 0.4), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return (
    <>
      <div className="wrap flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        {head}
        <div className="flex items-end gap-8">{hint && <p className="max-w-[30ch] text-right text-soft max-md:hidden">{hint}</p>}<Arrows onGo={go} what={what} /></div>
      </div>
      <div ref={el} role="group" aria-label={label} tabIndex={0} className={cx("rail", held && "held", className)}
        onPointerDown={(e) => { if (e.pointerType === "mouse" && e.button === 0) drag.current = { x: e.clientX, left: el.current!.scrollLeft, moved: false }; }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (!d.moved && Math.abs(e.clientX - d.x) > 6) { d.moved = true; setHeld(true); e.currentTarget.setPointerCapture(e.pointerId); }
          if (d.moved) el.current!.scrollLeft = d.left - (e.clientX - d.x);
        }}
        onPointerUp={() => { setHeld(false); if (!drag.current?.moved) drag.current = null; }}
        onPointerCancel={() => { setHeld(false); drag.current = null; }}
        onPointerLeave={() => { if (!drag.current?.moved) drag.current = null; }}
        onClickCapture={(e) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation(); } drag.current = null; }}
        onDragStart={(e) => e.preventDefault()}>
        {children}
      </div>
    </>
  );
}
