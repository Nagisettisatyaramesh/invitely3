"use client";
import { useEffect, useRef } from "react";

/* The same slow wave the silk was cut along (scripts/boutique/curtain.js), in the picture's own pixels. `y` moves it down. */
const wave = (y: number, back = false) => {
  const pts = Array.from({ length: 45 }, (_, i) => [i * 50, y - 77.4 * Math.cos((i / 44) * Math.PI * 1.9 + 0.25)]);
  return (back ? pts.reverse() : pts).map(([a, b]) => `${a},${b.toFixed(1)}`).join(" L");
};

/** A swag of bordered silk rises over the boutique and leads into the page. The weaves in the shop run along its hem as you scroll. */
export function Swag({ words }: { words: string[] }) {
  const box = useRef<SVGSVGElement>(null), text = useRef<SVGTextPathElement>(null);
  useEffect(() => {
    let raf = 0;
    const run = () => { raf = 0; if (box.current) text.current?.setAttribute("startOffset", String(Math.round((box.current.getBoundingClientRect().top / innerHeight) * 520 - 900))); };
    const on = () => (raf ||= requestAnimationFrame(run));
    run();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    addEventListener("scroll", on, { passive: true });
    return () => { removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, []);
  const line = words.map((w) => `✦  ${w}  `).join("");
  return (
    <div aria-hidden className="pointer-events-none overflow-hidden">
      <svg ref={box} viewBox="0 0 2200 640" className="relative left-1/2 -mb-px block w-[max(101%,1080px)] max-w-none -translate-x-1/2">
        <path d={`M${wave(500)} L2200,640 L0,640 Z`} fill="var(--color-ivory)" />
        <path d={`M${wave(420)} L${wave(522, true)} Z`} fill="var(--color-burgundy)" />
        <path id="hem" d={`M-400,${(490 - 77.4 * Math.cos(0.25)).toFixed(1)} L${wave(490)} L3200,420`} fill="none" />
        <text fill="#ffd98a" fontSize="37" fontWeight="600" letterSpacing="5" xmlSpace="preserve" style={{ textTransform: "uppercase" }}><textPath ref={text} href="#hem" startOffset="-600">{line.repeat(Math.ceil(170 / line.length) + 1)}</textPath></text>
        <image href="/boutique/swag.webp" width="2200" height="528" />
      </svg>
    </div>
  );
}
