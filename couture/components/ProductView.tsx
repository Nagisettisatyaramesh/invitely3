"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { cx, day } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { ProductDetail, Site } from "@/lib/types";
import { Qty } from "./BagDrawer";
import { Inspector } from "./Inspector";
import { AddButton, Price, stockNote, WishButton } from "./product";
import { StarIcon } from "./ui/icons";
import { Pic } from "./ui/Pic";

export const Stars = ({ n }: { n: number }) => <span className="inline-flex text-gold-ink" role="img" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((i) => <StarIcon key={i} on={i <= Math.round(n)} />)}</span>;

function Pin() {
  const [s, set] = useState<{ ok?: string; bad?: string; busy?: boolean }>({});
  return (
    <form className="mt-7" onSubmit={async (e) => {
      e.preventDefault();
      const pin = String(new FormData(e.currentTarget).get("pin")).trim();
      set({ busy: true });
      try {
        const d = await call<{ eta_days: number; zone: string | null }>("GET", `/delivery-estimate/${encodeURIComponent(pin)}`);
        set({ ok: `Delivered to ${pin} in about ${d.eta_days} days by standard shipping.` });
      } catch (x) { set({ bad: (x as Error).message }); }
    }}>
      <label htmlFor="pin">Check delivery to your PIN code</label>
      <div className="mt-2 flex max-w-sm gap-2"><input id="pin" name="pin" className="inp num" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} required placeholder="6 digits" title="A 6-digit PIN code" /><button className="btn btn-ghost min-h-0! px-6!" disabled={s.busy}>Check</button></div>
      <p className={cx("mt-2 min-h-6", s.bad ? "err" : "text-soft")} role="status">{s.bad ?? s.ok}</p>
    </form>
  );
}

const Fold = ({ title, open, children }: { title: string; open?: boolean; children: React.ReactNode }) => (
  <details className="group border-t border-line" open={open}>
    <summary className="flex min-h-16 list-none items-center justify-between text-[1.1rem] [&::-webkit-details-marker]:hidden">{title}<span className="text-2xl leading-none font-light transition-transform group-open:rotate-45" aria-hidden>+</span></summary>
    <div className="max-w-[58ch] pb-7 text-soft">{children}</div>
  </details>
);

export function ProductView({ p, delivery }: { p: ProductDetail; delivery: Site["delivery"] }) {
  const { seen } = useShop();
  const [shot, setShot] = useState(0), [qty, setQty] = useState(1), [bar, setBar] = useState(false);
  const buy = useRef<HTMLDivElement>(null);
  useEffect(() => seen(p.id), [p.id, seen]);
  useEffect(() => {
    if (!buy.current) return;
    const io = new IntersectionObserver(([e]) => setBar(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(buy.current);
    return () => io.disconnect();
  }, []);
  const spec = ([["Weave", p.weave], ["Fabric", p.fabric], ["Zari", p.zari], ["Colour", p.color], ["Saree length", p.length], ["Blouse", p.blouse], ["Origin", p.origin], ["Occasion", p.occasions.join(", ")], ["Product code", p.sku]] as const).filter(([, v]) => v);
  return (
    <>
      <div className="grid md:grid-cols-[1.28fr_1fr]">
        <div className="relative p-3 md:sticky md:top-0 md:h-screen md:pt-[calc(var(--head)+8px)] md:pl-[clamp(12px,2vw,28px)]">
          <Inspector p={p} shot={shot} onShot={setShot} priority className="h-[118vw] rounded-[24px] max-h-[76svh] md:h-full md:max-h-none" />
          {p.photos.length > 1 && (
            <ul className="no-bar flex gap-2 overflow-x-auto p-3 md:absolute md:top-28 md:left-6 md:flex-col" aria-label="Photographs">
              {p.photos.map((x, i) => <li key={i}><button onClick={() => setShot(i)} aria-pressed={i === shot} aria-label={x.label ?? `Photograph ${i + 1}`} className={cx("relative block h-20 w-15 overflow-hidden outline-burgundy", i === shot && "outline-2")}><Pic src={x.url} alt="" fill sizes="60px" className="object-cover" /></button></li>)}
            </ul>
          )}
        </div>
        <div className="px-[var(--gut)] py-10 md:px-[clamp(32px,4.6vw,88px)] md:py-[clamp(40px,9vh,110px)]">
          <nav aria-label="Breadcrumb" className="small text-soft"><Link href="/shop" className="hover:underline">Shop</Link> <span aria-hidden>/</span> <Link href={`/shop?category=${p.categorySlug}`} className="hover:underline">{p.category}</Link></nav>
          <h1 className="h1 mt-4 text-[clamp(2.4rem,4.2vw,4.4rem)]">{p.name}</h1>
          {p.rating && <a href="#reviews" className="mt-4 flex items-center gap-2"><Stars n={p.rating} /><span className="small underline underline-offset-4">{p.reviews.length} {p.reviews.length === 1 ? "review" : "reviews"}</span></a>}
          <Price p={p} className="mt-5 block text-[1.35rem]" />
          <p className="small text-soft">Inclusive of GST</p>
          {p.description && <p className="lead mt-6 max-w-[46ch]">{p.description}</p>}

          {p.variants.some((v) => v.id !== p.id) && (
            <div className="mt-8">
              <p>Colour: {p.color}</p>
              <ul className="mt-3 flex flex-wrap gap-3">
                {[p, ...p.variants.filter((v) => v.id !== p.id)].sort((a, b) => a.id - b.id).map((v) => <li key={v.id}><Link href={`/saree/${v.slug}`} scroll={false} aria-current={v.id === p.id ? "true" : undefined} aria-label={`${v.color ?? v.name}, ${stockNote(v).toLowerCase()}`} title={v.color ?? v.name} className={cx("relative block h-24 w-18 overflow-hidden outline-offset-3 outline-burgundy", v.id === p.id ? "outline-1" : "opacity-80 hover:opacity-100")}>{v.photos[0] && <Pic src={v.photos[0].url} alt="" fill sizes="72px" className="object-cover" />}</Link></li>)}
              </ul>
            </div>
          )}

          <div ref={buy} className="mt-8">
            <p className={p.stock < 4 ? "text-rose-ink" : "text-soft"}>{stockNote(p)}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              {p.stock > 1 && <Qty value={qty} max={p.stock} name={p.name} onChange={setQty} />}
              <AddButton p={p} qty={qty} className="btn min-w-48 flex-1" />
              <WishButton p={p} className="size-[50px]! rounded-full bg-white" />
            </div>
            {p.stock > 0 && <AddButton p={p} qty={qty} go className="btn btn-ghost mt-3 w-full" />}
          </div>
          <Pin />

          <div className="mt-8 border-b border-line">
            <Fold title="Weave and measurements" open><dl className="grid grid-cols-[auto_1fr] gap-x-10 gap-y-2.5">{spec.map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd className="text-ink">{v}</dd></div>)}</dl></Fold>
            {p.care && <Fold title="Care">{p.care} <Link href="/care" className="text-ink underline underline-offset-4">Read the full care guide</Link>.</Fold>}
            <Fold title="Shipping and returns">
              <p>{delivery.freeAbove ? `Standard shipping is complimentary on orders above ₹${delivery.freeAbove.toLocaleString("en-IN")}.` : "Shipping is calculated at checkout."} Enter your PIN code above for a delivery estimate.</p>
              <p className="mt-3"><Link href="/shipping-returns" className="text-ink underline underline-offset-4">Shipping, returns and refunds</Link></p>
            </Fold>
          </div>
          {p.videos.map((v) => <video key={v} src={v} controls preload="none" className="mt-8 w-full" />)}
        </div>
      </div>
      <div className={cx("fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 bg-cream px-[var(--gut)] py-3 shadow-[0_-8px_30px_rgb(37_35_35/0.1)] transition-transform duration-500 ease-silk md:hidden", bar && p.stock > 0 ? "" : "translate-y-full")} aria-hidden={!bar} inert={!bar}>
        <div className="min-w-0"><p className="truncate">{p.name}</p><Price p={{ price: p.price, mrp: p.price }} /></div>
        <AddButton p={p} qty={qty} className="btn shrink-0 px-6!" />
      </div>
    </>
  );
}

/* ---------- reviews ---------- */
export function ProductReviews({ p }: { p: ProductDetail }) {
  const { user } = useShop();
  const [open, setOpen] = useState(false), [rating, setRating] = useState(5), [s, set] = useState<{ ok?: string; bad?: string; busy?: boolean }>({});
  return (
    <section id="reviews" className="wrap border-t border-line py-[clamp(56px,7vw,110px)]" aria-labelledby="rev">
      <div className="grid gap-10 md:grid-cols-[1fr_1.6fr]">
        <div>
          <h2 id="rev" className="h2">Reviews</h2>
          <p className="mt-3 max-w-[34ch] text-soft">{p.reviews.length ? `${p.rating?.toFixed(1)} out of 5, from ${p.reviews.length} verified ${p.reviews.length === 1 ? "purchase" : "purchases"}.` : "No reviews yet. Only customers who have received this saree can write one."}</p>
          {user && !open && !s.ok && <button className="lnk mt-4" onClick={() => setOpen(true)}>Write a review</button>}
          {s.ok && <p className="mt-4" role="status">{s.ok}</p>}
        </div>
        <div>
          {open && !s.ok && (
            <form className="mb-12 grid max-w-xl gap-4" onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              set({ busy: true });
              try { set({ ok: (await call<{ message: string }>("POST", `/shop/products/${p.id}/reviews`, { rating, title: f.get("title"), body: f.get("body") })).message }); } catch (x) { set({ bad: (x as Error).message }); }
            }}>
              <fieldset><legend>Your rating</legend><div className="-ml-2 flex">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="grid size-11 cursor-pointer place-items-center text-gold-ink"><input className="peer sr-only" type="radio" name="r" checked={rating === n} onChange={() => setRating(n)} aria-label={`${n} stars`} /><span className="outline-burgundy peer-focus-visible:outline-2"><StarIcon on={n <= rating} className="size-7" /></span></label>)}</div></fieldset>
              <label className="field"><span>Title (optional)</span><input name="title" className="inp" maxLength={120} /></label>
              <label className="field"><span>Your review</span><textarea name="body" className="inp" rows={5} minLength={10} maxLength={2000} required /></label>
              {s.bad && <p className="err" role="alert">{s.bad}</p>}
              <div className="flex gap-6"><button className="btn" disabled={s.busy}>Send review</button><button type="button" className="lnk" onClick={() => setOpen(false)}>Cancel</button></div>
            </form>
          )}
          <ul className="grid gap-10">{p.reviews.map((r) => <li key={r.id}><Stars n={r.rating} />{r.title && <h3 className="h3 mt-3">{r.title}</h3>}<p className="mt-2 max-w-[60ch]">{r.body}</p><p className="small mt-2 text-soft">{r.name}, {day(r.created_at)}</p></li>)}</ul>
        </div>
      </div>
    </section>
  );
}

