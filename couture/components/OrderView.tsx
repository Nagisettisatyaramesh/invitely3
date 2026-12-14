"use client";
import Link from "next/link";
import { useState } from "react";
import { call } from "@/lib/client";
import { cx, day, inr, photoOf } from "@/lib/format";
import { payOnline, rememberOrder, type PayConfig } from "@/lib/pay";
import { useShop } from "@/lib/shop";
import type { Order } from "@/lib/types";
import { Photo } from "./ui/Photo";

type Item = Order["items"][number] & { image?: string | null; focus?: string | null };
const STEPS = [["new", "Placed"], ["confirmed", "Confirmed"], ["packed", "Packed"], ["shipped", "Shipped"], ["delivered", "Delivered"]] as const;
export const STATUS: Record<string, string> = { new: "Placed", confirmed: "Confirmed", packed: "Packed", shipped: "On its way", delivered: "Delivered", cancelled: "Cancelled", returned: "Returned", return_requested: "Return requested" };
const PAY: Record<string, string> = { cod: "Cash on delivery", upi: "UPI", card: "Card", netbanking: "Net banking" };
export const itemPhoto = (i: Item) => i.image ?? (i.photo ? (/^(https?:|\/)/.test(i.photo) ? i.photo : photoOf(i.photo)) : null);

export function OrderView({ o, phone, cfg, reload }: { o: Order; phone: string; cfg?: PayConfig; reload: () => Promise<void> }) {
  const { say, user } = useShop();
  const [busy, setBusy] = useState(false), [cancel, setCancel] = useState(false), [to, setTo] = useState("original"), [bad, setBad] = useState("");
  const due = Number(o.total) - Number(o.paid), dead = ["cancelled", "returned"].includes(o.status), unpaid = !dead && due > 0 && o.payment_method !== "cod";
  const at = STEPS.findIndex(([k]) => k === o.status);
  const act = async (fn: () => Promise<void>) => { setBusy(true); setBad(""); try { await fn(); } catch (x) { setBad((x as Error).message); } setBusy(false); };
  return (
    <div className="grid gap-x-[clamp(40px,7vw,130px)] gap-y-12 lg:grid-cols-[1.5fr_1fr]">
      <div>
        {unpaid && (
          <div className="mb-10 bg-burgundy p-7 text-ivory on-dark">
            <h2 className="h3">{inr(due)} still to pay</h2>
            <p className="mt-2 text-ivory/85">We are holding your sarees for a short while. Orders that stay unpaid are cancelled automatically and no money is taken.</p>
            {cfg?.razorpay_key && <button className="btn btn-ivory mt-5" disabled={busy} onClick={() => act(async () => { if ((await payOnline(o.no, phone)) === "paid") say("Payment received. Thank you."); await reload(); })}>Pay now</button>}
            {cfg?.dev_mode && <button className="btn btn-ivory mt-5" disabled={busy} onClick={() => act(async () => { await call("POST", "/pay/dev-confirm", { no: o.no, phone, mode: o.payment_method === "netbanking" ? "nb" : o.payment_method }); say("Test payment recorded. No money moved."); await reload(); })}>Simulate payment (development only)</button>}
          </div>
        )}
        {dead ? <p className="lead">This order was {o.status === "returned" ? "returned" : "cancelled"}.{Number(o.paid) > 0 && " Any amount paid is being refunded."}</p> : (
          <ol className="grid grid-cols-5" aria-label="Progress">
            {STEPS.map(([k, t], i) => <li key={k} aria-current={i === at ? "step" : undefined} className={cx("border-t-2 pt-3 text-[0.78rem] sm:text-base", i <= at ? "border-burgundy" : "border-line text-soft")}>{t}</li>)}
          </ol>
        )}
        {o.shipments.map((s, i) => <p key={i} className="mt-6">Sent with {s.courier}{s.awb && <>, tracking number <span className="num">{s.awb}</span></>}. {s.tracking_url && <a className="underline underline-offset-4" href={s.tracking_url} target="_blank" rel="noopener noreferrer">Track with the courier</a>}</p>)}
        <ul className="mt-10">
          {(o.items as Item[]).map((i) => (
            <li key={i.sku} className="grid grid-cols-[84px_1fr_auto] gap-5 border-t border-line py-5">
              <Photo src={itemPhoto(i)} alt="" focus={(i.focus?.split(" ")[0] ?? "50%") + " 25%"} sizes="84px" className="aspect-[3/4]" />
              <div>{i.slug ? <Link href={`/saree/${i.slug}`} className="hover:text-rose-ink">{i.name}</Link> : i.name}<p className="small text-soft">Quantity {i.qty}</p>{o.status === "delivered" && user && i.slug && <Link href={`/saree/${i.slug}#reviews`} className="lnk small">Write a review</Link>}</div>
              <span className="num">{inr(i.total)}</span>
            </li>
          ))}
        </ul>
        {o.history.length > 0 && <details className="border-y border-line"><summary className="flex min-h-14 items-center">Order history</summary><ul className="grid gap-2 pb-5 text-soft">{o.history.map((x, i) => <li key={i}>{day(x.created_at)}: {STATUS[x.status] ?? x.status}{x.note ? `. ${x.note}` : ""}</li>)}</ul></details>}
      </div>
      <aside className="self-start rounded-[24px] bg-white p-7">
        <h2 className="h3">Details</h2>
        <address className="mt-4 not-italic">{o.ship_name}<br />{[o.ship_line1, o.ship_line2].filter(Boolean).join(", ")}<br />{o.ship_city}, {o.ship_state} <span className="num">{o.ship_pincode}</span></address>
        <dl className="mt-5 border-t border-line pt-4">
          {([["Subtotal", o.subtotal], ["Discount", -o.discount], ["Shipping", o.shipping], ["Cash on delivery fee", o.cod_fee]] as const).filter(([k, v]) => k === "Subtotal" || Number(v)).map(([k, v]) => <div key={k} className="flex justify-between py-1"><dt>{k}</dt><dd className="num">{Number(v) < 0 ? "−" : ""}{inr(Math.abs(Number(v)))}</dd></div>)}
          <div className="mt-2 flex items-baseline justify-between border-t border-line pt-3"><dt>Total, including GST</dt><dd className="h3 num">{inr(o.total)}</dd></div>
          <div className="flex justify-between py-1 text-soft"><dt>{PAY[o.payment_method ?? ""] ?? "Payment"}</dt><dd>{due <= 0 ? "Paid" : o.payment_method === "cod" ? "Due on delivery" : dead ? "Not charged" : "Awaiting payment"}</dd></div>
        </dl>
        {o.invoice_no && !unpaid && <Link href={`/invoice/${o.no}`} className="btn btn-ghost mt-5 w-full" onClick={() => rememberOrder(o.no, phone)}>View invoice</Link>}
        {["new", "confirmed"].includes(o.status) && !cancel && <button className="lnk mt-3" onClick={() => setCancel(true)}>Cancel this order</button>}
        {cancel && (
          <form className="mt-6 grid gap-3 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); act(async () => { await call("POST", `/shop/orders/${o.no}/cancel`, { phone, refund_to: to, reason: f.get("reason") }); setCancel(false); say(`Order ${o.no} is cancelled.`); await reload(); }); }}>
            <p>Cancel order {o.no}?</p>
            {Number(o.paid) > 0 && <fieldset><legend className="small text-soft">Refund {inr(o.paid)} to</legend>{[["original", "The original payment method"], ["store_credit", "Store credit, available at once"]].map(([v, t]) => <label key={v} className="flex min-h-11 items-center gap-3"><input type="radio" name="to" className="size-5 accent-burgundy" checked={to === v} onChange={() => setTo(v)} />{t}</label>)}</fieldset>}
            <label className="field"><span>Reason (optional)</span><input name="reason" className="inp" maxLength={200} /></label>
            <div className="flex flex-wrap items-center gap-5"><button className="btn" disabled={busy}>Cancel order</button><button type="button" className="lnk" onClick={() => setCancel(false)}>Keep it</button></div>
          </form>
        )}
        {bad && <p className="err mt-4" role="alert">{bad}</p>}
      </aside>
    </div>
  );
}
