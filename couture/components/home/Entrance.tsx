"use client";
import { useEffect, useRef, useState } from "react";
import { useMedia, useReducedMotion } from "@/lib/hooks";

const UPRIGHT = "(max-aspect-ratio: 4/5)";

/** The filmed entrance: once the curtain is up two women come in and sit down. Scrolling then moves closer to them. */
export function Entrance({ progress, wait, tall }: { progress: React.RefObject<number>; wait: boolean; tall: boolean }) {
  const box = useRef<HTMLDivElement>(null), film = useRef<HTMLVideoElement>(null), calm = useReducedMotion(), upright = useMedia(UPRIGHT) && tall;
  // the film is chosen in the browser, so a phone never fetches the wide one
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    const v = film.current;
    if (!v) return;
    // visitors who prefer less motion see them already seated
    const seat = () => { v.currentTime = Math.max(0, v.duration - 0.05); };
    if (calm) { if (v.readyState) seat(); else v.addEventListener("loadedmetadata", seat, { once: true }); return () => v.removeEventListener("loadedmetadata", seat); }
    const t = setTimeout(() => void v.play().catch(() => {}), wait ? 2300 : 200);
    return () => clearTimeout(t);
  }, [calm, upright, wait, ready]);
  useEffect(() => {
    if (calm) return;
    let raf = 0, at = progress.current;
    const tick = () => { raf = requestAnimationFrame(tick); at += (progress.current - at) * 0.14; if (box.current) box.current.style.transform = `scale(${(1 + at * 0.3).toFixed(4)})`; };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [calm, progress]);
  const kind = upright ? "tall" : "wide";
  return (
    <div ref={box} className="absolute inset-0 origin-[50%_62%] will-change-transform">
      <picture>
        {tall && <source media={UPRIGHT} srcSet="/boutique/empty-tall.webp" />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/boutique/empty-wide.webp" alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover" />
      </picture>
      {ready && <video key={kind} ref={film} src={`/boutique/walk-${kind}.mp4`} muted playsInline preload="auto" aria-label="Two women in silk sarees walk into a saree boutique and sit down at a small round table" className="absolute inset-0 size-full object-cover" />}
    </div>
  );
}
