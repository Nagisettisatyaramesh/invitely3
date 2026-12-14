"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { inr } from "@/lib/format";
import { useLines, useShop } from "@/lib/shop";
import type { Product } from "@/lib/types";
import { Dialog } from "./ui/Dialog";
import { CloseIcon } from "./ui/icons";
import { Photo } from "./ui/Photo";

export type BagLine = { p: Product; qty: number };

/** Bag contents with live price and stock. Quantities above what is left are brought down, and gone sarees dropped, with a note. */
export function useBag() {
  const shop = useShop(), { items, error } = useLines(shop.bag.map((l) => l.id));
  const lines: BagLine[] | undefined = items && shop.bag.flatMap((l) => { const p = items.find((x) => x.id === l.id); return p ? [{ p, qty: l.qty }] : []; });
  const { setQty, remove, say, bag } = shop;
  useEffect(() => {
    if (!items || error) return;
    for (const l of bag) {
      const p = items.find((x) => x.id === l.id);
      if (!p) remove(l.id);
      else if (p.stock > 0 && l.qty > p.stock) {
        setQty(l.id, p.stock);
        say(`Only ${p.stock} of ${p.name} ${p.stock === 1 ? "is" : "are"} left, so your bag was updated.`);
      }
    }
  }, [items, error, bag, setQty, remove, say]);
  const live = lines?.filter((l) => l.p.stock > 0);
  return { lines, error, ready: shop.ready, total: live?.reduce((s, l) => s + l.p.price * l.qty, 0) ?? 0, blocked: Boolean(lines?.some((l) => l.p.stock < 1)) };
}

export function Qty({ value, max, name, onChange }: { value: number; max: number; name: string; onChange: (n: number) => void }) {
  const b = "grid size-11 place-items-center text-lg disabled:opacity-35";
  return (
    <div className="inline-flex items-center rounded-full border border-line bg-white px-1" role="group" aria-label={`Quantity of ${name}`}>
      <button className={b} disabled={value <= 1} onClick={() => onChange(value - 1)} aria-label="One fewer">−</button>
      <span className="min-w-6 text-center num" aria-live="polite">{value}</span>
      <button className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="One more">+</button>
    </div>
  );
}

export function LineItem({ p, qty }: BagLine) {
  const { setQty, remove, wish, toggleWish } = useShop();
  return (
    <li className="grid grid-cols-[104px_1fr] gap-5 border-b border-line py-6">
      <Link href={`/saree/${p.slug}`} tabIndex={-1} aria-hidden><Photo src={p.photos[0]?.url} alt="" focus={p.focus.split(" ")[0] + " 25%"} sizes="104px" className="aspect-[3/4]" /></Link>
      <div className="flex min-w-0 flex-col">
        <div className="flex justify-between gap-4"><Link href={`/saree/${p.slug}`} className="leading-snug hover:text-rose-ink">{p.name}</Link><span className="num">{inr(p.price * qty)}</span></div>
        <p className="small text-soft">{[p.fabric, p.color].filter(Boolean).join(", ")}</p>
        {p.stock < 1 ? <p className="err mt-2">Sold out. Please remove it to continue.</p> : <div className="mt-3"><Qty value={qty} max={p.stock} name={p.name} onChange={(n) => setQty(p.id, n)} /></div>}
        <div className="mt-auto flex gap-5 pt-2 small">
          <button className="lnk" onClick={() => remove(p.id)}>Remove<span className="sr-only"> {p.name}</span></button>
          {!wish.includes(p.id) && <button className="lnk" onClick={() => { toggleWish(p); remove(p.id); }}>Save for later<span className="sr-only">, {p.name}</span></button>}
        </div>
      </div>
    </li>
  );
}

export function BagDrawer({ freeAbove }: { freeAbove: number | null }) {
  const { panel, open, count } = useShop(), path = usePathname(), { lines, total, error, blocked } = useBag();
  useEffect(() => open(null), [path, open]);
  const left = freeAbove ? freeAbove - total : 0;
  return (
    <Dialog open={panel === "bag"} onClose={() => open(null)} label="Shopping bag" className="drawer">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between px-6 pt-5 pb-3"><h2 className="h3">Your bag</h2><button className="-mr-2 grid size-11 place-items-center" onClick={() => open(null)} aria-label="Close bag"><CloseIcon /></button></div>
        {count === 0 ? (
          <div className="flex flex-1 flex-col justify-center px-6 pb-24">
            <p className="h2">Nothing here yet.</p>
            <p className="mt-3 text-soft">Sarees you add will wait for you here.</p>
            <Link href="/shop" className="btn mt-7 self-start" onClick={() => open(null)}>Browse sarees</Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 overflow-y-auto overscroll-contain px-6">
              {error ? <li className="py-6" role="alert">{error}</li> : lines ? lines.map((l) => <LineItem key={l.p.id} {...l} />) : <li className="skeleton my-6 h-36" />}
            </ul>
            <div className="border-t border-line px-6 pt-4 pb-6">
              {freeAbove && lines ? <p className="small text-soft">{left > 0 ? `Add ${inr(left)} more for complimentary shipping.` : "Shipping is complimentary on this order."}</p> : null}
              <div className="mt-2 flex items-baseline justify-between"><span>Subtotal, including GST</span><span className="h3 num">{inr(total)}</span></div>
              <Link href="/checkout" aria-disabled={blocked} className={`btn mt-4 w-full ${blocked ? "pointer-events-none opacity-50" : ""}`} onClick={() => open(null)}>Checkout</Link>
              <Link href="/bag" className="lnk mt-2" onClick={() => open(null)}>View bag and shipping</Link>
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function Toast() {
  const { note } = useShop();
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-14 z-50 flex justify-center" role="status" aria-live="polite">
      {note && <div key={note.key} className="fade-in pointer-events-auto flex max-w-xl items-center gap-5 rounded-[28px] bg-night px-7 py-3.5 text-cream">{note.text}{note.action && <button className="lnk shrink-0" onClick={note.action.run}>{note.action.label}</button>}</div>}
    </div>
  );
}
