"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { photoOf } from "@/lib/format";
import { usePinProgress } from "@/lib/hooks";
import type { Site } from "@/lib/types";
import { Photo } from "../ui/Photo";
import { Pic } from "../ui/Pic";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/* the catalogue ships with this picture; once the owner picks another in the back office, theirs fills the frame instead */
const STOCK = "1618901185975";
let drawn = false; // the curtain is for arriving, not for every return to the home page

/** A silk curtain is drawn up on the shop, and scrolling walks in between the shelves. */
export function Hero({ hero, tagline }: { hero: NonNullable<Site["content"]["hero"]>; tagline: string }) {
  const box = useRef<HTMLElement>(null), back = useRef<HTMLDivElement>(null), who = useRef<HTMLDivElement>(null), copy = useRef<HTMLDivElement>(null), tag = useRef<HTMLParagraphElement>(null);
  const [curtain] = useState(!drawn), own = hero.image && !hero.image.includes(STOCK);
  useEffect(() => { drawn = true; }, []);
  usePinProgress(box, (p) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const out = clamp(p / 0.38), inn = clamp((p - 0.5) / 0.25);
    if (back.current) back.current.style.transform = `scale(${1.04 + p * 0.5})`;
    if (who.current) who.current.style.transform = `translate3d(${p * 16}%,${p * 8}%,0) scale(${1 + p * 0.42})`;
    if (copy.current) {
      copy.current.style.opacity = String(1 - out);
      copy.current.style.transform = `translateY(${-out * 60}px)`;
      copy.current.style.visibility = out === 1 ? "hidden" : "";
    }
    if (tag.current) {
      tag.current.style.opacity = String(inn);
      tag.current.style.transform = `translateY(${(1 - inn) * 40}px)`;
    }
  });
  const words = (hero.headline ?? "The Art of Being Timeless.").split(" ");
  return (
    <section id="home" ref={box} className="on-dark relative h-[170svh] bg-night text-white motion-reduce:h-auto" aria-label="Introduction">
      <div className="sticky top-0 h-[100svh] min-h-[600px] overflow-hidden">
        <div ref={back} className="absolute inset-0 scale-[1.04] will-change-transform">
          <Photo src={own ? hero.image : photoOf("1710440189404-e95fabead2a3")} alt={own ? "" : "Shelves stacked with rolled silk sarees in every colour"} focus={own ? hero.focus : "50% 66%"} focusMobile={own ? hero.focus_mobile : "60% 60%"} sizes="100vw" priority className="!absolute inset-0" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgb(42_7_18/0.86),rgb(42_7_18/0.5)_40%,transparent_72%),linear-gradient(0deg,rgb(42_7_18/0.7),transparent_45%)] max-md:bg-[linear-gradient(0deg,rgb(42_7_18/0.94)_12%,rgb(42_7_18/0.62)_44%,transparent_72%)]" />
        {!own && (
          <div ref={who} className="absolute top-[13svh] right-[7vw] bottom-[-34svh] aspect-[0.419] origin-[50%_30%] will-change-transform max-md:top-[11svh] max-md:right-[-4vw] max-md:bottom-[4svh] max-md:-z-0">
            <Pic src="/studio/look/1609748340041.webp" alt="A woman in a mint organza saree with a woven gold border" fill priority sizes="(min-width:768px) 50vh, 60vw" className="object-contain object-bottom drop-shadow-[0_30px_40px_rgb(20_2_8/0.6)]" />
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[58%] bg-[linear-gradient(0deg,rgb(42_7_18/0.95)_22%,rgb(42_7_18/0.6)_60%,transparent)] md:hidden" />
        <div ref={copy} className="wrap relative flex h-full flex-col justify-end pb-[clamp(72px,12svh,120px)] will-change-transform">
          <h1 className="display max-w-[11ch] text-balance">{words.slice(0, -1).join(" ")} <span className="dip">{words.at(-1)}</span></h1>
          <p className="lead mt-5 max-w-[44ch] text-white/90">{hero.text}</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href="#look" className="btn">Try the look</Link>
            <Link href={hero.cta_link ?? "/collections"} className="btn btn-ivory">{hero.cta ?? "Discover the Collection"}</Link>
          </div>
        </div>
        <p ref={tag} aria-hidden className="display pointer-events-none absolute inset-0 grid content-center px-[var(--gut)] text-center text-white opacity-0 [text-shadow:0_4px_40px_rgb(42_7_18/0.75)]">
          {tagline.split(/(?<=\.)\s/).map((t) => <span key={t} className="block">{t}</span>)}
        </p>
      </div>
      {curtain && <div aria-hidden><div className="curtain curtain-back" /><div className="curtain" /></div>}
    </section>
  );
}
