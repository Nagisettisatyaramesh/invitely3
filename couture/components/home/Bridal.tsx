"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { cx } from "@/lib/format";
import type { Product } from "@/lib/types";
import { AddButton, Price, WishButton } from "../product";
import { Photo } from "../ui/Photo";
import { Arrows } from "../ui/Rail";

/** Wedding sarees under temple arches, turning around the one in the middle. */
export function Bridal({ sarees }: { sarees: Product[] }) {
  const [at, set] = useState(0), from = useRef<number | null>(null), n = sarees.length, p = sarees[at];
  if (n < 3) return null;
  const go = (d: number) => set((at + d + n) % n);
  const end = (x: number) => {
    if (from.current !== null && Math.abs(x - from.current) > 40) go(x < from.current ? 1 : -1);
    from.current = null;
  };
  return (
    <section id="bridal" className="sec overflow-x-clip pt-0 text-center" aria-labelledby="bridal-t">
      <div className="wrap"><h2 id="bridal-t" className="h1">The bridal <span className="dip">edit.</span></h2><p className="mt-3 text-soft">For the ceremony, and every evening around it.</p></div>
      <div className="relative mt-10 h-[clamp(330px,36vw,500px)] touch-pan-y select-none" onPointerDown={(e) => (from.current = e.clientX)} onPointerUp={(e) => end(e.clientX)} onPointerCancel={() => (from.current = null)} onDragStart={(e) => e.preventDefault()}>
        {sarees.map((s, i) => {
          let o = i - at;
          if (o > n / 2) o -= n;
          if (o < -n / 2) o += n;
          const a = Math.abs(o);
          return (
            <button key={s.id} onClick={() => o && set(i)} tabIndex={a > 2 ? -1 : 0} aria-hidden={a > 2 || undefined} aria-current={!o || undefined} aria-label={s.name}
              className={cx("absolute top-0 left-1/2 aspect-[3/4.2] h-full rounded-t-full rounded-b-[22px] p-1.5 transition-[transform,opacity] duration-800 ease-silk", !o && "bg-white shadow-[0_30px_50px_-30px_rgb(29_27_32/0.6),inset_0_0_0_2px_var(--color-gold)]")}
              style={{ transform: `translateX(calc(-50% + ${o * 62}%)) translateY(${a * a * 2.2}%) rotate(${o * 5}deg) scale(${1 - a * 0.14})`, zIndex: 10 - a, opacity: a > 3 ? 0 : a > 2 ? 0.5 : 1 }}>
              <Photo src={s.photos[0]?.url} alt="" focus={s.focus.split(" ")[0] + " 30%"} sizes="(min-width:768px) 28vw, 64vw" className="h-full !rounded-t-full !rounded-b-[18px]" />
            </button>
          );
        })}
      </div>
      <div key={p.id} className="wrap fade-in mt-8" aria-live="polite">
        <h3 className="h2"><Link href={`/saree/${p.slug}`} className="hover:text-rose-ink">{p.name}</Link></h3>
        <Price p={p} className="mt-2 block text-[1.1rem]" />
      </div>
      <div className="wrap mt-5 flex flex-wrap items-center justify-center gap-3"><Arrows onGo={go} what="wedding saree" /><AddButton key={p.id} p={p} className="btn" /><WishButton p={p} className="size-[50px]! rounded-full bg-white" /></div>
      <Link href="/shop?occasion=Wedding" className="lnk mt-5">See all wedding sarees</Link>
    </section>
  );
}
