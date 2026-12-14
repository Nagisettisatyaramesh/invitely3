"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cx, inr } from "@/lib/format";
import { cutOf, type Cut } from "@/lib/studio";
import type { Inspect, Product } from "@/lib/types";
import { AddButton, Price, stockNote, WishButton } from "../product";
import { CloseIcon } from "../ui/icons";
import { Pic } from "../ui/Pic";
import { Arrows, Rail } from "../ui/Rail";

type Look = Product & { inspect?: Inspect | null };
const PARTS = [["fabric", "The body"], ["border", "The border"], ["pallu", "The pallu"]] as const;
const said = (v?: string | null) => (v && !/^no /i.test(v) ? v : null);

/** The line-up: every figure is cut from that saree's own photograph. Choosing one brings it forward, with its cloth marked up. */
export function TryLook({ looks }: { looks: Look[] }) {
  const [at, set] = useState<number | null>(null), top = useRef<HTMLDivElement>(null), was = useRef<number | null>(null);
  const line = looks.map((p) => ({ p, cut: cutOf(p) })).filter((x): x is { p: Look; cut: Cut } => Boolean(x.cut?.full));
  // focus follows the visitor into the look and back to the figure they came from
  useEffect(() => {
    if (at !== null) top.current?.querySelector<HTMLElement>("[data-title]")?.focus({ preventScroll: true });
    else if (was.current !== null) top.current?.querySelector<HTMLElement>(`[data-look="${was.current}"]`)?.focus({ preventScroll: true });
    was.current = at;
  }, [at]);
  if (!line.length) return null;
  const cur = at === null ? null : line[at];
  return (
    <section id="look" className="sec overflow-x-clip" aria-label="Try the look">
      <div ref={top}>
        {cur ? <Detail key={cur.p.id} {...cur} onClose={() => set(null)} onGo={(d) => set((at! + d + line.length) % line.length)} /> : (
          <div className="fade-in">
            <Rail label="Looks, scroll sideways" what="looks" className="step items-end gap-[clamp(8px,2vw,40px)] px-[max(var(--gut),calc(50vw-220px))] pt-8 pb-10"
              head={<div><h2 className="h1">Try the <span className="dip">look.</span></h2><p className="mt-3 text-soft">{line.length} sarees, worn head to hem. Choose one to see how it is made.</p></div>}>
              {line.map(({ p, cut }, i) => (
                <button key={p.id} data-look={i} onClick={() => set(i)} className="group relative h-[clamp(340px,62svh,640px)] shrink-0 snap-center" style={{ aspectRatio: cut.ar }} aria-label={`${p.name}, ${inr(p.price)}. See this look`}>
                  <Pic src={cut.src} alt="" fill sizes="(min-width:768px) 30vw, 60vw" draggable={false} className="object-contain object-bottom transition-transform duration-700 ease-silk group-hover:-translate-y-3" />
                  <i aria-hidden className="absolute inset-x-[8%] -bottom-2 -z-10 h-5 rounded-[50%] bg-ink/25 blur-md" />
                  <span aria-hidden className="absolute inset-x-0 -bottom-9 text-center text-[0.85rem] whitespace-nowrap text-soft opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{p.name}</span>
                </button>
              ))}
            </Rail>
          </div>
        )}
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
      <div className="relative h-[clamp(440px,78svh,820px)] overflow-hidden [container-type:size] rounded-[28px] bg-[radial-gradient(60%_55%_at_50%_42%,#fff,#e4e9f4)]">
        <div className="absolute bottom-[4%] left-1/2 -translate-x-1/2 transition-transform duration-900 ease-silk" style={{ aspectRatio: cut.ar, width: `min(92cqw, ${(91 * cut.ar).toFixed(1)}cqh)`, transform: zoom ? "scale(2.5)" : undefined, transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : "50% 50%" }}>
          <Pic src={cut.src} alt={`${p.name}, worn full length`} fill sizes="(min-width:768px) 40vw, 80vw" quality={82} className="object-contain object-bottom" />
          {!part && spots.map((s, i) => (
            <button key={s.k} onClick={() => setPart(s.k)} aria-label={`Look closely at ${s.label.toLowerCase()}`} className="group absolute grid size-11 -translate-1/2 place-items-center" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
              <span className="grid size-7 place-items-center rounded-full bg-white text-[0.8rem] font-bold text-burgundy shadow-[0_0_0_5px_rgb(255_255_255/0.4),0_4px_14px_rgb(29_27_32/0.35)] transition-transform group-hover:scale-115 num">{i + 1}</span>
            </button>
          ))}
        </div>
        <button onClick={part ? () => setPart(null) : onClose} className="absolute top-4 left-4 flex min-h-11 items-center gap-2 rounded-full bg-white px-5 shadow-[0_4px_16px_rgb(29_27_32/0.12)]"><CloseIcon className="size-4" />{part ? "Step back" : "All looks"}</button>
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
