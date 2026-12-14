"use client";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/format";
import { clothOf } from "@/lib/studio";
import type { Product } from "@/lib/types";
import { AddButton, Price, stockNote, WishButton } from "../product";
import { Pic } from "../ui/Pic";
import { Arrows } from "../ui/Rail";

const Hanger = () => (
  <svg viewBox="0 0 200 92" className="block w-full" fill="none" aria-hidden>
    <path d="M100 44V33c0-7 10-8 10-17a10.5 10.5 0 0 0-21-1" stroke="#8c8f99" strokeWidth="3.6" strokeLinecap="round" />
    <path d="M100 42 14 80a5 5 0 0 0 2 9h168a5 5 0 0 0 2-9L100 42Z" stroke="#a9642f" strokeWidth="9" strokeLinejoin="round" />
    <path d="M100 41 14 79" stroke="#d9955b" strokeWidth="2.5" />
  </svg>
);

/** The rail: each saree's own cloth, folded over a hanger. Lift one out and the rest fall back out of focus. */
export function Rack({ sarees }: { sarees: Product[] }) {
  const all = sarees.flatMap((p) => { const cloth = clothOf(p); return cloth ? [{ p, cloth }] : []; });
  const kinds = [...new Set(all.map((x) => x.p.category))].map((k) => [k, all.filter((x) => x.p.category === k).length] as const).sort((a, b) => b[1] - a[1]);
  const [kind, setKind] = useState<string | null>(null), [pick, setPick] = useState<number | null>(null);
  const list = kind ? all.filter((x) => x.p.category === kind) : all, mid = (list.length - 1) / 2;
  if (all.length < 3) return null;
  const i = pick === null ? -1 : list.findIndex((x) => x.p.id === pick), cur = list[i], at = cur ? i : mid;
  const go = (d: 1 | -1) => setPick(list[((cur ? i : d > 0 ? Math.ceil(mid) - 1 : Math.floor(mid) + 1) + d + list.length) % list.length].p.id);
  const gap = list.length > 9 ? "clamp(58px, 6.1vw, 104px)" : "clamp(82px, 9.5vw, 150px)";
  return (
    <section id="rack" className="sec overflow-x-clip pt-0" aria-labelledby="rack-t" onKeyDown={(e) => { if (e.key === "Escape") setPick(null); }}>
      <div className="wrap">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5"><h2 id="rack-t" className="h1">Every silk, <span className="dip">on the rail.</span></h2><Arrows onGo={go} what="saree on the rail" /></div>
        <div className="no-bar -mx-[var(--gut)] mt-7 flex gap-2 overflow-x-auto px-[var(--gut)] pb-1" role="group" aria-label="Show on the rail">
          {[[null, all.length] as const, ...kinds].map(([k, n]) => (
            <button key={k ?? "all"} aria-pressed={kind === k} onClick={() => { setKind(k); setPick(null); }} className={cx("flex min-h-11 shrink-0 items-center gap-2 rounded-full px-5 whitespace-nowrap transition-colors", kind === k ? "bg-crimson text-white" : "bg-white hover:bg-[#ffe9bd]")}>{k ?? "All pieces"}<span className="text-[0.85rem] num">{n}</span></button>
          ))}
        </div>
      </div>
      <div className="relative mt-10 h-[clamp(320px,30vw,410px)]">
        <i aria-hidden className={cx("absolute inset-x-0 top-[26px] h-[5px] bg-[linear-gradient(#f5f6f9,#a6aab5_55%,#d5d8df)] shadow-[0_5px_7px_rgb(29_27_32/0.12)] transition-opacity duration-500", cur && "opacity-40")} />
        <ul className="absolute inset-0" aria-label="Sarees on the rail">
          {list.map(({ p, cloth }, k) => {
            const o = k - at, on = cur?.p.id === p.id, aside = cur && !on ? Math.sign(o) * 74 : 0;
            return (
              <li key={p.id} className={cx("absolute top-[9px] left-1/2 w-[clamp(138px,14vw,200px)] transition-[transform,filter,opacity] duration-800 ease-silk hover:z-40!", cur && !on && "opacity-60 blur-[3px] hover:opacity-90 hover:blur-[1px]")}
                style={{ zIndex: on ? 50 : 30 - Math.round(Math.abs(o)), transform: `translateX(calc(-50% + ${gap} * ${o.toFixed(2)} + ${aside}px)) scale(${on ? 1.16 : 1})`, transformOrigin: "50% 0" }}>
                <button onClick={() => setPick(on ? null : p.id)} aria-pressed={on} aria-label={on ? `Put ${p.name} back on the rail` : `Take out ${p.name}`} className="group block w-full rounded-xl">
                  <span key={on ? "on" : "off"} className={cx("block", on && "swing")}>
                    <Hanger />
                    <span className="relative z-10 mx-auto -mt-[13%] block w-[84%] transition-transform duration-500 group-hover:translate-y-1.5">
                      <Pic src={cloth.hang} alt="" width={420} height={640} sizes="200px" draggable={false} className={cx("aspect-[21/32] w-full drop-shadow-[0_14px_14px_rgb(29_27_32/0.22)]", !cloth.baked && "rounded-b-lg object-cover")} />
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="wrap grid min-h-[186px] place-items-center text-center" aria-live="polite">
        {cur ? (
          <div key={cur.p.id} className="fade-in">
            <h3 className="h3"><Link href={`/saree/${cur.p.slug}`} className="hover:text-rose-ink">{cur.p.name}</Link></h3>
            <p className="mt-1 text-soft">{[cur.p.fabric, cur.p.weave].filter(Boolean).join(", ")}. {stockNote(cur.p)}</p>
            <Price p={cur.p} className="mt-1 block" />
            <div className="mt-4 flex justify-center gap-3"><AddButton p={cur.p} className="btn" /><WishButton p={cur.p} className="size-[50px]! rounded-full bg-white" /></div>
          </div>
        ) : <p className="text-soft">Take a saree off the rail to see it properly. <Link href="/shop" className="lnk text-ink">See all {sarees.length} sarees</Link></p>}
      </div>
    </section>
  );
}
