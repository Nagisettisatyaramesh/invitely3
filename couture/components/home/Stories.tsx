"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { inr } from "@/lib/format";
import { poster } from "@/lib/studio";
import type { Look, Product } from "@/lib/types";
import { AddButton, WishButton } from "../product";
import { Dialog } from "../ui/Dialog";
import { CloseIcon } from "../ui/icons";
import { Photo } from "../ui/Photo";
import { Rail } from "../ui/Rail";

type Story = { p: Product; title: string; body: string | null; image: string; focus: string | null };
const SECS = 6, pathOf = (u: string) => u.split("?")[0];

const Play = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M8 5.2v13.6L19 12z" /></svg>;
const Pause = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>;

/** Lookbook pages told as stories, each tied to the saree in the photograph. */
export function Stories({ looks, sarees }: { looks: Look[]; sarees: Product[] }) {
  const [at, set] = useState<number | null>(null);
  const told: Story[] = looks.flatMap((l) => {
    const p = sarees.find((s) => s.photos.some((f) => pathOf(f.url) === pathOf(l.image)));
    return p ? [{ p, title: l.title, body: l.body, image: l.image, focus: l.focus }] : [];
  });
  const rest = sarees.filter((p) => p.stock > 0 && p.photos[0] && !told.some((t) => t.p.id === p.id)).slice(0, Math.max(0, 9 - told.length))
    .map((p) => ({ p, title: p.name, body: [p.fabric, p.weave].filter(Boolean).join(", ") || null, image: p.photos[0].url, focus: p.focus.split(" ")[0] + " 30%" }));
  const list = [...told, ...rest];
  if (!list.length) return null;
  return (
    <section className="sec overflow-x-clip pt-0" aria-label="Silk, in motion">
      <Rail label="Stories, scroll sideways" what="stories" className="wheel gap-[clamp(10px,1.2vw,20px)] px-[var(--gut)] pt-9 pb-10"
        head={<div><h2 className="h1">Silk, <span className="dip">in motion.</span></h2><p className="mt-3 text-soft">Short stories from the lookbook. Tap one to play it.</p></div>}>
        {list.map((s, i) => (
          <button key={s.p.id} onClick={() => set(i)} className="on-dark group relative h-[clamp(340px,31vw,460px)] w-[clamp(200px,18.5vw,276px)] shrink-0 snap-center overflow-hidden rounded-[22px] bg-night text-left text-white shadow-[0_24px_40px_-24px_rgb(29_27_32/0.7)]">
            <span className="sr-only">Play story: </span>
            <Photo src={s.image} alt="" focus={s.focus} sizes="280px" zoom className="!absolute inset-0 !rounded-none" />
            <span className="absolute inset-0 bg-[linear-gradient(0deg,rgb(20_4_10/0.88),transparent_52%)]" />
            <span className="absolute top-1/2 left-1/2 grid size-14 -translate-1/2 scale-75 place-items-center rounded-full bg-gold text-night opacity-0 transition-[opacity,transform,scale] duration-400 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"><Play className="size-7" /></span>
            <span className="absolute inset-x-4 bottom-4"><span className="block text-[0.85rem] text-gold">{s.p.category}</span><span className="h3 block">{s.title}</span></span>
          </button>
        ))}
      </Rail>
      <Dialog open={at !== null} onClose={() => set(null)} label="Stories" className="on-dark fade-in m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-hidden bg-night text-white!">
        {at !== null && <Viewer list={list} at={at} set={set} />}
      </Dialog>
    </section>
  );
}

function Viewer({ list, at, set }: { list: Story[]; at: number; set: (i: number | null) => void }) {
  const s = list[at], left = useRef(SECS * 1000);
  // someone who prefers reduced motion gets a still page and turns it themselves
  const [held, setHeld] = useState(false), [still, setStill] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches), stop = held || still;
  const go = (d: 1 | -1) => set(at + d < 0 ? 0 : at + d >= list.length ? null : at + d);
  useEffect(() => { left.current = SECS * 1000; }, [at]);
  useEffect(() => {
    if (stop) return;
    const from = Date.now(), t = setTimeout(() => set(at + 1 < list.length ? at + 1 : null), left.current);
    return () => {
      clearTimeout(t);
      left.current = Math.max(400, left.current - (Date.now() - from));
    };
  }, [at, stop, list.length, set]);
  const run = stop ? "paused" : "running";
  const side = (o: Story | undefined, d: 1 | -1) => o ? (
    <button onClick={() => go(d)} aria-label={`${d < 0 ? "Previous" : "Next"}: ${o.title}`} className="relative aspect-[9/15] w-[clamp(110px,12vw,190px)] overflow-hidden rounded-[20px] opacity-60 transition-opacity hover:opacity-100 max-md:hidden">
      <Photo src={o.image} alt="" focus={o.focus} sizes="190px" className="h-full" />
      <span className="absolute inset-x-3 bottom-3 text-left text-[0.9rem] [text-shadow:0_1px_8px_#000]">{o.title}</span>
    </button>
  ) : <span className="w-[clamp(110px,12vw,190px)] max-md:hidden" />;
  return (
    <div className="relative grid h-full place-items-center" onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}>
      <div key={`glow${at}`} className="fade-in absolute inset-0" style={{ background: poster(s.p.hue).bg, maskImage: "radial-gradient(circle at 50% 50%, rgb(0 0 0 / 0.7), transparent 78%)" }} aria-hidden />
      <div className="relative flex items-center gap-[clamp(20px,5vw,90px)]">
        {side(list[at - 1], -1)}
        <div key={at} className="fade-in relative h-[100dvh] w-screen overflow-hidden bg-black md:aspect-[9/16] md:h-[min(88dvh,860px)] md:w-auto md:rounded-[28px]">
          <div className="drift absolute inset-0" style={{ "--t": `${SECS + 1}s`, animationPlayState: run } as React.CSSProperties}><Photo src={s.image} alt={s.p.name} focus={s.focus} sizes="(min-width:768px) 480px, 100vw" priority className="h-full !rounded-none" /></div>
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgb(0_0_0/0.5),transparent_20%,transparent_48%,rgb(0_0_0/0.88))]" />
          <button className="absolute inset-y-0 left-0 w-1/3" onClick={() => go(-1)} aria-label="Previous story" />
          <button className="absolute inset-y-0 right-0 w-2/3" onClick={() => go(1)} onPointerDown={() => setHeld(true)} onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)} onPointerLeave={() => setHeld(false)} aria-label="Next story" />
          <div className="absolute inset-x-4 top-4 flex gap-1" aria-hidden>
            {list.map((_, i) => (
              <i key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                <b className="block h-full origin-left bg-white" style={i < at ? undefined : i > at ? { transform: "scaleX(0)" } : { animation: `fill ${SECS}s linear both`, animationPlayState: run }} />
              </i>
            ))}
          </div>
          <div className="absolute inset-x-3 top-7 flex items-center justify-between">
            <span className="pl-1 text-[0.95rem] font-semibold">Vastraa Villa <span className="font-normal text-white/80">{s.p.category}</span></span>
            <span className="flex">
              <button className="grid size-11 place-items-center" onClick={() => setStill(!still)} aria-label={still ? "Play" : "Pause"}>{still ? <Play className="size-5" /> : <Pause className="size-5" />}</button>
              <button className="grid size-11 place-items-center" onClick={() => set(null)} aria-label="Close stories"><CloseIcon /></button>
            </span>
          </div>
          <div className="pointer-events-none absolute inset-x-5 bottom-[max(24px,env(safe-area-inset-bottom))]" aria-live="polite">
            <h3 className="h2">{s.title}</h3>
            {s.body && <p className="mt-2 text-white/85">{s.body}</p>}
            <div className="pointer-events-auto mt-4 flex items-center gap-3">
              <span className="font-semibold num">{inr(s.p.price)}</span>
              <AddButton p={s.p} className="btn min-h-11! px-5!" />
              <WishButton p={s.p} className="rounded-full bg-white/95" />
              <Link href={`/saree/${s.p.slug}`} className="lnk ml-auto">View<span className="sr-only"> {s.p.name}</span></Link>
            </div>
          </div>
        </div>
        {side(list[at + 1], 1)}
      </div>
    </div>
  );
}
