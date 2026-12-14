"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { cx, inr, off } from "@/lib/format";
import { useLines, useShop } from "@/lib/shop";
import type { Product } from "@/lib/types";
import { Dialog } from "./ui/Dialog";
import { CheckIcon, CloseIcon, HeartIcon, PlusIcon } from "./ui/icons";
import { Photo } from "./ui/Photo";

export function Price({ p, className }: { p: Pick<Product, "price" | "mrp">; className?: string }) {
  const d = off(p);
  return (
    <span className={cx("num", className)}>
      <span className="mr-2.5">{inr(p.price)}</span>
      {d > 0 && <><s className="mr-2.5 text-soft"><span className="sr-only">Maximum retail price </span>{inr(p.mrp)}</s>{" "}<span className="whitespace-nowrap text-rose-ink">{d}% off</span></>}
    </span>
  );
}

export const stockNote = (p: Pick<Product, "stock">) => (p.stock < 1 ? "Sold out" : p.stock === 1 ? "One piece left" : p.stock <= 3 ? `${p.stock} pieces left` : "In stock");

export function WishButton({ p, className }: { p: Pick<Product, "id" | "name">; className?: string }) {
  const { wish, toggleWish } = useShop(), on = wish.includes(p.id);
  return (
    <button className={cx("grid size-11 place-items-center text-burgundy transition-transform duration-300 hover:scale-110", className)} aria-pressed={on} aria-label={on ? `Remove ${p.name} from wishlist` : `Save ${p.name} to wishlist`} onClick={() => toggleWish(p)}>
      <HeartIcon on={on} />
    </button>
  );
}

/**
 * Adds to the bag after confirming the live stock, so the button can honestly say it is checking, that it
 * worked, or why it did not. With `go` it continues straight to checkout (Buy now).
 */
export function AddButton({ p, qty = 1, go, className, label, icon }: { p: Product; qty?: number; go?: boolean; className?: string; label?: string; icon?: boolean }) {
  const shop = useShop(), router = useRouter(), [s, set] = useState<"" | "busy" | "done" | "sold">("");
  const live = useRef(true), t = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      clearTimeout(t.current);
    };
  }, []);
  const sold = p.stock < 1 || s === "sold", text = label ?? (go ? "Buy now" : "Add to bag");
  const run = async () => {
    if (s === "busy") return;
    set("busy");
    let next: typeof s = "";
    try {
      const [now] = await call<Product[]>("GET", `/shop/lines?ids=${p.id}`);
      if (!now || now.stock < 1) {
        next = "sold";
        shop.say(`${p.name} has just sold out.`);
      } else if (shop.add(now, qty, go)) {
        next = "done";
        if (go) router.push("/checkout");
      }
    } catch {
      shop.say("We couldn't reach the boutique. Please try again.", { label: "Try again", run });
    }
    if (!live.current) return;
    set(next);
    if (next === "done") t.current = setTimeout(() => set(""), 1800);
  };
  if (icon)
    return (
      <button className={className} disabled={sold} aria-busy={s === "busy"} onClick={run} aria-label={sold ? `${p.name} is sold out` : `${text}, ${p.name}`}>
        {sold ? <CloseIcon className="size-5" /> : s === "done" ? <CheckIcon className="fade-in size-5" /> : <PlusIcon className={cx("size-5", s === "busy" && "breathing")} />}
      </button>
    );
  return (
    <button className={className} disabled={sold} aria-busy={s === "busy"} onClick={run}>
      {sold ? "Sold out" : s === "busy" ? <span className="breathing">{go ? "One moment" : "Adding"}</span> : s === "done" && !go ? <span className="fade-in inline-flex items-center gap-2"><CheckIcon className="size-5" />Added</span> : text}
      <span className="sr-only">, {p.name}</span>
    </button>
  );
}

/** Product card. The frames of a saree's own gallery can be stepped through without leaving the grid. */
export function ProductCard({ p, sizes = "(min-width:1280px) 22vw, (min-width:768px) 30vw, 46vw", priority }: { p: Product; sizes?: string; priority?: boolean }) {
  const shop = useShop();
  const [i, setI] = useState(0);
  const many = p.photos.length > 1;
  return (
    <article className="group relative flex flex-col">
      <div className="relative">
        <Link href={`/saree/${p.slug}`} tabIndex={-1} aria-hidden className="block">
          <Photo src={p.photos[i]?.url} alt="" focus={p.focus.split(" ")[0] + " 28%"} sizes={sizes} zoom priority={priority} className={cx("aspect-[3/4]", p.stock < 1 && "opacity-70")} />
        </Link>
        <WishButton p={p} className="absolute top-1 right-1 rounded-full bg-cream/85" />
        {p.stock < 1 && <span className="absolute top-3 left-3 bg-cream px-3 py-1 small">Sold out</span>}
        {many && (
          <div className="absolute inset-x-0 bottom-0 flex gap-1 p-3" role="group" aria-label={`Photographs of ${p.name}`}>
            {p.photos.map((x, k) => <button key={k} onMouseEnter={() => setI(k)} onClick={() => setI(k)} aria-label={`Photograph ${k + 1}`} aria-pressed={k === i} className="flex h-6 flex-1 items-end"><i className={cx("block h-0.5 w-full", k === i ? "bg-cream" : "bg-cream/45")} /></button>)}
          </div>
        )}
        <div className="absolute inset-x-0 bottom-0 grid grid-cols-2 gap-px bg-cream/40 opacity-0 transition-opacity duration-400 group-focus-within:opacity-100 group-hover:opacity-100 max-md:hidden [@media(hover:none)]:hidden">
          <button className="min-h-12 bg-cream/95 hover:bg-white" onClick={() => shop.setQuick(p)} aria-label={`Quick view of ${p.name}`}>Quick view</button>
          <AddButton p={p} className="min-h-12 bg-burgundy text-cream hover:bg-wine disabled:bg-cream/95 disabled:text-soft" />
        </div>
      </div>
      <div className="pt-4">
        <h3 className="text-[1.06rem] leading-snug"><Link href={`/saree/${p.slug}`} className="hover:text-rose-ink">{p.name}</Link></h3>
        <p className="small mt-0.5 text-soft">{[p.fabric, p.weave].filter(Boolean).join(", ")}</p>
        <Price p={p} className="mt-1.5 block" />
        <p className={cx("small mt-0.5", p.stock > 0 && p.stock < 4 ? "text-rose-ink" : "text-soft")}>{stockNote(p)}</p>
        <div className="mt-1 flex flex-wrap gap-x-5 md:hidden [@media(hover:none)]:md:flex">
          {p.stock > 0 && <AddButton p={p} className="lnk small min-h-11" />}
          <button className="lnk small min-h-11" onClick={() => shop.setQuick(p)}>Quick view<span className="sr-only"> of {p.name}</span></button>
        </div>
      </div>
    </article>
  );
}

export const CardSkeletons = ({ n = 4 }: { n?: number }) => Array.from({ length: n }, (_, i) => <div key={i} aria-hidden><div className="skeleton aspect-[3/4]" /><div className="skeleton mt-4 h-5 w-3/4" /><div className="skeleton mt-2 h-4 w-1/3" /></div>);

export function QuickView() {
  const { quick: p, setQuick } = useShop(), router = useRouter();
  return (
    <Dialog open={Boolean(p)} onClose={() => setQuick(null)} label={p ? `Quick view of ${p.name}` : "Quick view"} className="fade-in m-auto w-[min(1040px,calc(100vw-32px))] max-w-none overflow-hidden rounded-[28px] bg-cream">
      {p && (
        <div className="relative grid md:grid-cols-2">
          <button className="absolute top-2 right-2 z-10 grid size-11 place-items-center rounded-full bg-cream/85" onClick={() => setQuick(null)} aria-label="Close"><CloseIcon /></button>
          <Frames key={p.id} p={p} />
          <div className="flex flex-col justify-center p-7 md:p-12">
            <h2 className="h2">{p.name}</h2>
            <Price p={p} className="mt-4 text-[1.2rem]" />
            <dl className="mt-6 grid grid-cols-[auto_1fr] gap-x-8 gap-y-2">
              {([["Weave", p.weave], ["Fabric", p.fabric], ["Zari", p.zari], ["Colour", p.color]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd>{v}</dd></div>)}
            </dl>
            <p className="mt-5 text-rose-ink">{stockNote(p)}</p>
            <div className="mt-6 flex gap-3">
              <AddButton p={p} className="btn flex-1" />
              <WishButton p={p} className="size-[50px]! rounded-full bg-ivory" />
            </div>
            <button className="lnk mt-4 self-start" onClick={() => { setQuick(null); router.push(`/saree/${p.slug}`); }}>View full details</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** The quick view's picture: step through the saree's own photographs when there are several. */
function Frames({ p }: { p: Product }) {
  const [i, set] = useState(0);
  return (
    <div className="relative">
      <Photo key={i} src={p.photos[i]?.url} alt={p.photos[i]?.label ? `${p.name}, ${p.photos[i].label}` : p.name} focus={p.focus.split(" ")[0] + " 25%"} sizes="(min-width:768px) 520px, 92vw" className="fade-in aspect-[4/5] max-md:max-h-[46vh] max-md:w-full md:h-full" />
      {p.photos.length > 1 && <div className="absolute inset-x-0 bottom-0 flex gap-1 p-3" role="group" aria-label="Photographs">{p.photos.map((_, k) => <button key={k} onClick={() => set(k)} aria-label={`Photograph ${k + 1}`} aria-pressed={k === i} className="flex h-11 flex-1 items-end"><i className={cx("block h-0.5 w-full", k === i ? "bg-cream" : "bg-cream/45")} /></button>)}</div>}
    </div>
  );
}

export function RecentlyViewed({ skip }: { skip?: number }) {
  const { recent, ready } = useShop();
  const ids = recent.filter((x) => x !== skip).slice(0, 6), { items } = useLines(ids);
  if (!ready || ids.length < 2 || !items?.length) return null;
  return (
    <section className="wrap pb-[var(--sec)]" aria-labelledby="recent">
      <h2 id="recent" className="h3">Recently viewed</h2>
      <ul className="no-bar mt-6 flex snap-x gap-4 overflow-x-auto md:gap-6">
        {items.map((p) => (
          <li key={p.id} className="w-[38vw] shrink-0 snap-start md:w-[15vw]">
            <Link href={`/saree/${p.slug}`} className="group block">
              <Photo src={p.photos[0]?.url} alt="" focus={p.focus.split(" ")[0] + " 28%"} sizes="(min-width:768px) 15vw, 38vw" zoom className="aspect-[3/4]" />
              <p className="mt-3 leading-snug">{p.name}</p>
              <p className="small text-soft num">{inr(p.price)}</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
