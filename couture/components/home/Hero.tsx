"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePinProgress } from "@/lib/hooks";
import type { Site } from "@/lib/types";
import { Photo } from "../ui/Photo";
import { Entrance } from "./Entrance";
import { Walk } from "./Walk";

const clamp = (n: number) => Math.min(1, Math.max(0, n));
/* the catalogue ships with this picture; once the owner picks another in the back office, theirs fills the frame instead */
const STOCK = "1618901185975";
/* the walk is over here; the page below then slides up over the last picture */
const ARRIVED = 0.66;
/* set in next.config.ts when the filmed entrance is in public/boutique */
const CLIP = process.env.HERO_CLIP ?? "";
let drawn = false; // the curtain is for arriving, not for every return to the home page

/** A silk curtain falls, carries the name of the house, and lifts on the boutique. Scrolling walks in past the silks, to the two women in their chairs. */
export function Hero({ hero, tagline }: { hero: NonNullable<Site["content"]["hero"]>; tagline: string }) {
  const box = useRef<HTMLElement>(null), step = useRef(0), shade = useRef<HTMLDivElement>(null), copy = useRef<HTMLDivElement>(null), one = useRef<HTMLParagraphElement>(null), two = useRef<HTMLParagraphElement>(null);
  const [curtain, setCurtain] = useState(!drawn), [arriving] = useState(curtain), own = hero.image && !hero.image.includes(STOCK);
  useEffect(() => {
    drawn = true;
    // anyone who starts using the page has seen enough of the curtain
    const done = () => setCurtain(false), on = ["wheel", "touchmove", "keydown", "pointerdown"] as const, t = setTimeout(done, 3600);
    on.forEach((e) => addEventListener(e, done, { once: true, passive: true }));
    return () => { clearTimeout(t); on.forEach((e) => removeEventListener(e, done)); };
  }, []);
  usePinProgress(box, (at) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const p = clamp(at / ARRIVED), show = (el: HTMLElement | null, v: number, y: number) => {
      if (!el) return;
      el.style.opacity = String(v);
      el.style.transform = `translateY(${y}px)`;
      el.style.visibility = v ? "" : "hidden";
    };
    step.current = p;
    const out = clamp(p / 0.26);
    show(copy.current, 1 - out, -out * 60);
    show(shade.current, 1 - out, 0);
    const a = clamp((p - 0.5) / 0.08), b = clamp((p - 0.68) / 0.07), z = clamp((p - 0.77) / 0.1);
    show(one.current, Math.min(a, 1 - b), (1 - a) * 36 - b * 36);
    show(two.current, z, (1 - z) * 36);
  });
  const words = (hero.headline ?? "The Art of Being Timeless.").split(" ");
  const aside = "display pointer-events-none absolute top-[17svh] right-[var(--gut)] w-[min(42vw,11em)] text-right text-[clamp(2rem,4.1vw,4.4rem)]! opacity-0 [filter:drop-shadow(0_1px_2px_rgb(20_2_8/0.9))_drop-shadow(0_4px_18px_rgb(20_2_8/0.85))] max-md:inset-x-[var(--gut)] max-md:top-[13svh] max-md:w-auto max-md:text-center";
  return (
    <section id="home" ref={box} className="on-dark relative h-[400svh] bg-night text-white motion-reduce:h-[200svh]" aria-label="Introduction">
      <div className="sticky top-0 h-[100svh] min-h-[560px] overflow-hidden">
        <div className={curtain ? "dolly absolute inset-0" : "absolute inset-0"}>
          {own ? <Photo src={hero.image} alt="" focus={hero.focus} focusMobile={hero.focus_mobile} sizes="100vw" priority className="!absolute inset-0" /> : CLIP ? <Entrance progress={step} wait={arriving} tall={CLIP.includes("tall")} /> : <Walk progress={step} />}
        </div>
        <div ref={shade} aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(0deg,rgb(30_4_10/0.82),rgb(30_4_10/0.32)_34%,transparent_60%),radial-gradient(70%_80%_at_0%_100%,rgb(30_4_10/0.75),transparent)]" />
        <div ref={copy} className="wrap relative flex h-full flex-col justify-end pb-[clamp(64px,10svh,104px)]">
          <p className="mb-4 w-fit rounded-full bg-white/14 px-4 py-1.5 text-[0.92rem] backdrop-blur-md">Silk and handloom, from India’s weaving towns</p>
          <h1 className="display max-w-[12ch] text-[clamp(2.6rem,4.9vw,5.4rem)]!">{words.slice(0, -1).join(" ")} <span className="dip">{words.at(-1)}</span></h1>
          <p className="lead mt-4 max-w-[42ch] text-white/90">{hero.text}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href={hero.cta_link ?? "/collections"} className="btn max-md:px-5 max-md:text-[0.94rem]">{hero.cta ?? "Discover the Collection"}</Link>
            <Link href="#rack" className="btn btn-ivory max-md:px-5 max-md:text-[0.94rem]">Browse the rack</Link>
          </div>
        </div>
        <p ref={one} aria-hidden className={aside}>Take a seat. <span className="dip">We’ll unfold the silks.</span></p>
        <p ref={two} aria-hidden className={aside}>{tagline.split(/(?<=\.)\s/).map((t, i) => <span key={t} className={i ? "dip block" : "block"}>{t}</span>)}</p>
      </div>
      {curtain && (
        <div aria-hidden className="opening">
          <i />
          <div><p className="font-logo">Vastraa Villa<span>The Digital Couture House</span></p></div>
        </div>
      )}
    </section>
  );
}
