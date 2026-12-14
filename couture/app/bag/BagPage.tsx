"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LineItem, useBag } from "@/components/BagDrawer";
import { CardSkeletons } from "@/components/product";
import { call } from "@/lib/client";
import { inr } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Quote } from "@/lib/types";

/** Server-priced totals: the browser's own sums are never used for money. */
export function useQuote(opts: { coupon?: string; pincode?: string; ship?: string; pay?: string }) {
  const { bag, ready, user } = useShop();
  const [q, set] = useState<Quote>(), [error, setError] = useState("");
  const key = JSON.stringify({ items: bag.map((l) => ({ pid: l.id, qty: l.qty })), ...opts });
  useEffect(() => {
    if (!ready || !bag.length) return;
    let live = true;
    call<Quote>("POST", "/quote", JSON.parse(key)).then((d) => live && (set(d), setError("")), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [key, ready, bag.length, user?.id]);
  return { q, error };
}

export function Totals({ q }: { q: Quote }) {
  const row = (a: string, b: string) => <div className="flex justify-between gap-6 py-1.5"><dt>{a}</dt><dd className="num">{b}</dd></div>;
  return (
    <dl>
      {row("Subtotal", inr(q.sub))}
      {q.disc > 0 && row(q.coupon ? `Coupon ${q.coupon.code}` : "Discount", `−${inr(q.disc)}`)}
      {row("Shipping", q.ship ? inr(q.ship) : "Complimentary")}
      {q.cod > 0 && row("Cash on delivery fee", inr(q.cod))}
      <div className="mt-3 flex items-baseline justify-between border-t border-line pt-4"><dt>Total, including GST</dt><dd className="h3 num">{inr(q.total)}</dd></div>
    </dl>
  );
}

export function Coupon({ value, onChange, q }: { value: string; onChange: (c: string) => void; q?: Quote }) {
  const [t, setT] = useState(value);
  if (value && q?.coupon) return <p className="flex items-center justify-between py-3"><span>{q.coupon.code} applied{q.coupon.text ? `: ${q.coupon.text}` : ""}</span><button type="button" className="lnk" onClick={() => { onChange(""); setT(""); }}>Remove</button></p>;
  return (
    <div className="py-3">
      <div className="flex"><label className="flex-1"><span className="sr-only">Coupon code</span><input className="inp uppercase placeholder:normal-case" placeholder="Coupon code" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onChange(t.trim().toUpperCase()); } }} /></label><button type="button" className="btn btn-ghost min-h-0! px-6!" disabled={!t.trim()} onClick={() => onChange(t.trim().toUpperCase())}>Apply</button></div>
      {value && q?.coupon_error && <p className="err mt-2" role="alert">{q.coupon_error}</p>}
    </div>
  );
}

export function BagPage() {
  const { lines, error, ready, blocked } = useBag(), { count } = useShop();
  const [coupon, setCoupon] = useState("");
  const { q } = useQuote({ coupon });
  if (ready && !count)
    return <section className="wrap py-[clamp(70px,12vw,180px)]"><h1 className="display">Your bag is empty</h1><p className="lead mt-6 max-w-[40ch] text-soft">Begin with what has just arrived, or find the weave you have always wanted.</p><div className="mt-9 flex flex-wrap gap-x-9 gap-y-3"><Link href="/shop?sort=new" className="btn">See new arrivals</Link><Link href="/collections" className="lnk self-center">Browse collections</Link></div></section>;
  return (
    <section className="wrap pt-[clamp(36px,5vw,80px)] pb-[var(--sec)]">
      <h1 className="h1">Shopping bag</h1>
      {error && <p className="err mt-6" role="alert">{error}</p>}
      {!lines ? !error && <div className="mt-10 grid grid-cols-2 gap-6 md:grid-cols-4"><CardSkeletons n={2} /></div> : (
        <div className="mt-6 grid gap-x-[clamp(40px,7vw,130px)] gap-y-10 lg:grid-cols-[1.5fr_1fr]">
          <ul>{lines.map((l) => <LineItem key={l.p.id} {...l} />)}</ul>
          <aside className="self-start rounded-[24px] bg-white p-7 lg:sticky lg:top-24" aria-label="Order summary">
            <h2 className="h3">Summary</h2>
            <Coupon value={coupon} onChange={setCoupon} q={q} />
            {q ? <Totals q={q} /> : <div className="skeleton h-32" />}
            <p className="small mt-2 text-soft">Shipping is confirmed once you enter your PIN code.</p>
            <Link href={`/checkout${coupon && q?.coupon ? `?coupon=${encodeURIComponent(coupon)}` : ""}`} aria-disabled={blocked} tabIndex={blocked ? -1 : undefined} className={`btn mt-5 w-full ${blocked ? "pointer-events-none opacity-50" : ""}`}>Checkout</Link>
            {blocked && <p className="err mt-2">Remove sold-out sarees to continue.</p>}
          </aside>
        </div>
      )}
    </section>
  );
}
