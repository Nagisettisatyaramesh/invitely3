"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cx, inr } from "@/lib/format";
import { cutOf, poster, type Cut } from "@/lib/studio";
import type { Inspect, Product } from "@/lib/types";
import { AddButton, Price, stockNote, WishButton } from "../product";
import { ChevronIcon } from "../ui/icons";
import { Pic } from "../ui/Pic";
import { Arrows } from "../ui/Rail";

type Look = Product & { inspect?: Inspect | null };
const PARTS = [["fabric", "The body"], ["border", "The border"], ["pallu", "The pallu"]] as const;
const said = (v?: string | null) => (v && !/^no /i.test(v) ? v : null);

/** The line-up: every figure is cut from that saree's own photograph. One stands forward; choosing her opens the look, with its cloth marked up. */
export function TryLook({ looks }: { looks: Look[] }) {
  const [at, set] = useState(0), [open, setOpen] = useState(false), top = useRef<HTMLDivElement>(null), was = useRef(false), swipe = useRef(0);
  const line = looks.map((p) => ({ p, cut: cutOf(p) })).filter((x): x is { p: Look; cut: Cut } => Boolean(x.cut?.full)), n = line.length;
  // focus follows the visitor into the look and back to the figure they came from
  useEffect(() => {
    if (open) top.current?.parentElement?.scrollIntoView({ block: "start" });
    if (open) top.current?.querySelector<HTMLElement>("[data-title]")?.focus({ preventScroll: true });
    else if (was.current) top.current?.querySelector<HTMLElement>("[data-front]")?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  if (!n) return null;
  const cur = line[at], go = (d: 1 | -1) => set((at + d + n) % n);
  if (open)
    return <section id="look" className="sec overflow-x-clip" aria-label="Try the look"><div ref={top}><Detail key={cur.p.id} {...cur} onClose={() => setOpen(false)} onGo={go} /></div></section>;
  return (
    <section id="look" className="sec overflow-x-clip" aria-label="Try the look">
      <div ref={top} className="wrap fade-in">
        <h2 className="h1 text-center">Try the <span className="dip">look.</span></h2>
        <p className="mt-3 text-center text-soft">{n} sarees, worn head to hem. Choose one to see how it is made.</p>
        <div className="mt-6 grid items-center gap-x-10 gap-y-6 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="relative h-[clamp(380px,62svh,700px)] touch-pan-y"
            onPointerDown={(e) => { swipe.current = e.clientX; }}
            onPointerUp={(e) => { const d = e.clientX - swipe.current; if (Math.abs(d) > 40) go(d < 0 ? 1 : -1); }}>
            {line.map(({ p, cut }, i) => {
              const o = ((i - at + n + Math.floor(n / 2)) % n) - Math.floor(n / 2), far = Math.abs(o), front = !o;
              return (
                <button key={p.id} data-front={front || undefined} tabIndex={far > 2 ? -1 : 0} aria-hidden={far > 2 || undefined} draggable={false}
                  onClick={(e) => { if (e.detail && Math.abs(e.clientX - swipe.current) > 12) return; if (front) setOpen(true); else set(i); }}
                  aria-label={front ? `${p.name}, ${inr(p.price)}. See this look` : `Bring ${p.name} forward`}
                  className={cx("absolute bottom-3 left-1/2 h-[96%] origin-bottom transition-[transform,opacity,filter] duration-800 ease-silk", far > 2 && "pointer-events-none")}
                  style={{ aspectRatio: cut.ar, zIndex: 10 - far, opacity: far > 2 ? 0 : 1, filter: far > 2 ? "blur(10px)" : "none", transform: `translateX(calc(-50% + ${o} * clamp(84px, 15vw, 224px))) scale(${[1, 0.76, 0.64][far] ?? 0.5})` }}>
                  {/* a fresh key replays the soft arrival each time someone steps forward */}
                  <span key={front ? "front" : "side"} className="step-in absolute inset-0">
                    <Pic src={cut.src} alt="" fill sizes="(min-width:768px) 40vw, 80vw" draggable={false} className="object-contain object-bottom" />
                  </span>
                  <i aria-hidden className="absolute inset-x-[8%] -bottom-2 -z-10 h-5 rounded-[50%] bg-ink/25 blur-md" />
                </button>
              );
            })}
            <Arrows onGo={go} what="look" className="absolute right-0 bottom-0 z-20 lg:hidden" />
          </div>
          <div>
            <ul className="no-bar -mx-[var(--gut)] flex gap-2 overflow-x-auto px-[var(--gut)] pb-1 lg:mx-0 lg:grid lg:gap-1.5 lg:px-0" aria-label="The looks">
              {line.map(({ p, cut }, i) => (
                <li key={p.id} className="w-[232px] shrink-0 lg:w-auto">
                  <button onClick={() => set(i)} aria-pressed={i === at} className={cx("flex w-full items-center gap-3 rounded-[16px] p-2 text-left transition-colors", i === at ? "bg-white shadow-[0_8px_24px_-12px_rgb(29_27_32/0.35)]" : "hover:bg-white/70")}>
                    <span className="relative block size-[52px] shrink-0 overflow-hidden rounded-[11px]" style={{ background: poster(p.hue).bg }}><Pic src={cut.src} alt="" fill sizes="60px" className="object-cover object-top" /></span>
                    <span className="min-w-0"><span className="block truncate leading-snug font-semibold">{p.name}</span><span className="small block text-soft num">{inr(p.price)}</span></span>
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => setOpen(true)} className="btn mt-4 w-full">See this look</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Detail({ p, cut, onClose, onGo }: { p: Look; cut: Cut; onClose: () => void; onGo: (d: 1 | -1) => void }) {
  const [part, setPart] = useState<string | null>(null);
  const b = cut.box, spots = PARTS.flatMap(([k, label]) => {
    const v = p.inspect?.[k];
    return v && b ? [{ k, label, x: ((v[0] - b[0]) / b[2]) * 100, y: ((v[1] - b[1]) / b[3]) * 100 }] : [];
  });
  const zoom = spots.find((s) => s.k === part);
  const rows = ([["Fabric", said(p.fabric), "fabric"], ["Weave", said(p.weave), "border"], ["Zari", said(p.zari), "pallu"], ["Colour", p.color, null]] as const).filter(([, v]) => v);
  return (
    <div className="wrap fade-in grid items-center gap-x-12 gap-y-10 md:grid-cols-[1.25fr_1fr]" onKeyDown={(e) => e.key === "Escape" && (part ? setPart(null) : onClose())}>
      <div className="relative h-[clamp(440px,78svh,820px)] overflow-hidden [container-type:size] rounded-[28px] bg-white">
        <div className="absolute bottom-[4%] left-1/2 -translate-x-1/2 transition-transform duration-900 ease-silk" style={{ aspectRatio: cut.ar, width: `min(92cqw, ${(91 * cut.ar).toFixed(1)}cqh)`, transform: zoom ? "scale(2.5)" : undefined, transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : "50% 50%" }}>
          <Pic src={cut.src} alt={`${p.name}, worn full length`} fill sizes="(min-width:768px) 80vw, 160vw" quality={86} className="object-contain object-bottom" />
          {!part && spots.map((s, i) => (
            <button key={s.k} onClick={() => setPart(s.k)} aria-label={`Look closely at ${s.label.toLowerCase()}`} className="group absolute grid size-11 -translate-1/2 place-items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
              <span className="size-[18px] rounded-full bg-white shadow-[0_0_0_6px_rgb(255_255_255/0.45),0_4px_14px_rgb(29_27_32/0.45)] transition-transform group-hover:scale-125" />
              <span className={cx("absolute top-1/2 -translate-y-1/2 rounded-full bg-white px-3 py-1 text-[0.85rem] font-semibold whitespace-nowrap text-ink shadow-[0_4px_14px_rgb(29_27_32/0.2)]", i % 2 ? "right-[calc(100%-4px)]" : "left-[calc(100%-4px)]")}>{s.label}</span>
            </button>
          ))}
        </div>
        <button onClick={part ? () => setPart(null) : onClose} className="absolute top-4 left-4 flex min-h-11 items-center gap-2 rounded-full bg-white px-5 shadow-[0_4px_16px_rgb(29_27_32/0.12)]"><ChevronIcon className="size-4 rotate-90" />{part ? "Step back" : "Back to all looks"}</button>
        <Arrows onGo={onGo} what="look" className="absolute right-4 bottom-4" />
      </div>
      <div>
        <h3 data-title tabIndex={-1} className="h1 outline-none">{p.name}</h3>
        <Price p={p} className="mt-4 block text-[1.25rem]" />
        {spots.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Look closely">
            {spots.map((s, i) => <button key={s.k} aria-pressed={part === s.k} onClick={() => setPart(part === s.k ? null : s.k)} className={cx("flex min-h-11 items-center gap-2 rounded-full px-4 transition-colors", part === s.k ? "bg-gold text-night" : "bg-white hover:bg-[#ffe9bd]")}><b className="num">{i + 1}</b>{s.label}</button>)}
          </div>
        )}
        <dl className="mt-6 grid gap-px overflow-hidden rounded-[18px] bg-line">
          {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 bg-white px-5 py-3.5"><dt className="text-soft">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
        </dl>
        <p className="mt-4 text-rose-ink">{stockNote(p)}</p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <AddButton p={p} className="btn" />
          <WishButton p={p} className="rounded-full bg-white" />
          <Link href={`/saree/${p.slug}`} className="lnk ml-2">View this saree</Link>
        </div>
      </div>
    </div>
  );
}
