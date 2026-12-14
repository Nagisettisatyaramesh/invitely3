"use client";
import Link from "next/link";
import { inr } from "@/lib/format";
import { cutOf, poster } from "@/lib/studio";
import type { Product } from "@/lib/types";
import { AddButton, WishButton } from "../product";
import { Pic } from "../ui/Pic";
import { Rail } from "../ui/Rail";

/** A hand of cards, each in the colour of its own silk. */
export function PickSilk({ sarees }: { sarees: Product[] }) {
  const cards = sarees.flatMap((p) => { const cut = cutOf(p); return cut && p.stock > 0 ? [{ p, cut }] : []; });
  if (!cards.length) return null;
  return (
    <section id="silk" className="sec overflow-x-clip pt-0" aria-label="Pick a silk">
      <Rail label="Silks, scroll sideways" what="silks" className="fan gap-[clamp(12px,1.4vw,22px)] px-[var(--gut)] pt-10 pb-16"
        head={<div><h2 className="h1">Pick a <span className="dip">silk</span></h2><p className="mt-3 text-soft">Every card takes the colour of its saree. The plus puts it in your bag.</p></div>}>
        {cards.map(({ p, cut }) => {
          const { bg, ink } = poster(p.hue), title = p.name.split(" ").slice(0, 2), long = Math.max(...title.map((w) => w.length));
          return (
            <article key={p.id} className="group relative h-[392px] w-[256px] shrink-0 snap-center overflow-hidden rounded-[26px] shadow-[0_22px_40px_-22px_rgb(29_27_32/0.6)]" style={{ background: bg, color: ink }}>
              <p aria-hidden className="absolute top-[16px] left-[18px] leading-[1.02] uppercase" style={{ fontFamily: "var(--font-poster)", fontSize: Math.min(58, 372 / long) }}>{title.map((w) => <span key={w} className="block">{w}</span>)}</p>
              <span className="absolute inset-x-0 bottom-0 top-[104px] transition-transform duration-700 ease-silk group-hover:scale-[1.05]" style={{ transformOrigin: "50% 100%" }}>
                <Pic src={cut.src} alt="" fill sizes="260px" draggable={false} className="object-contain object-bottom drop-shadow-[0_12px_18px_rgb(0_0_0/0.35)]" />
              </span>
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-28 bg-[linear-gradient(0deg,rgb(20_4_10/0.72),transparent)]" />
              <h3 className="sr-only">{p.name}</h3>
              <Link href={`/saree/${p.slug}`} draggable={false} className="absolute inset-0 rounded-[26px] focus-visible:-outline-offset-4"><span className="sr-only">View {p.name}</span></Link>
              <p className="absolute bottom-5 left-5 font-semibold text-white num">{inr(p.price)}</p>
              <WishButton p={p} className="absolute top-2.5 right-2.5 rounded-full bg-white/90" />
              <AddButton p={p} icon className="absolute right-3 bottom-3 grid size-12 place-items-center rounded-full bg-night text-white transition-colors hover:bg-crimson" />
            </article>
          );
        })}
      </Rail>
    </section>
  );
}
