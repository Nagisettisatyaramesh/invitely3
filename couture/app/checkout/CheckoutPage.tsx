"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AddressFields } from "@/components/AddressFields";
import { useBag } from "@/components/BagDrawer";
import { SignIn } from "@/components/SignIn";
import { Dialog } from "@/components/ui/Dialog";
import { CloseIcon } from "@/components/ui/icons";
import { Photo } from "@/components/ui/Photo";
import { call } from "@/lib/client";
import { cx, inr } from "@/lib/format";
import { payOnline, rememberOrder, type PayConfig } from "@/lib/pay";
import { useShop } from "@/lib/shop";
import type { Address, Customer } from "@/lib/types";
import { Coupon, Totals, useQuote } from "../bag/BagPage";

const Choice = ({ name, on, set, title, text, right, disabled }: { name: string; on: boolean; set: () => void; title: string; text?: string; right?: string; disabled?: boolean }) => (
  <label className={cx("flex min-h-[68px] items-center gap-4 rounded-2xl border px-5 py-3", on ? "border-burgundy bg-cream shadow-[inset_0_0_0_1px_var(--color-burgundy)]" : "border-line", disabled ? "opacity-55" : "cursor-pointer")}>
    <input type="radio" name={name} className="size-5 accent-burgundy" checked={on} onChange={set} disabled={disabled} />
    <span className="flex-1"><span className="block">{title}</span>{text && <span className="small block text-soft">{text}</span>}</span>{right && <span className="num">{right}</span>}
  </label>
);

export function CheckoutPage() {
  const shop = useShop(), router = useRouter(), { lines, blocked, error: bagError } = useBag();
  const [coupon, setCoupon] = useState(useSearchParams().get("coupon") ?? ""), [pin, setPin] = useState(""), [ship, setShip] = useState<"std" | "exp">("std"), [pay, setPay] = useState<"upi" | "card" | "nb" | "cod">("upi");
  const [cfg, setCfg] = useState<PayConfig>(), [me, setMe] = useState<Customer>(), [addr, setAddr] = useState<number | "new">("new"), [credit, setCredit] = useState(false);
  const [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [signin, setSignin] = useState(false), [gst, setGst] = useState(false);
  const done = useRef(false);
  const std = useQuote({ coupon, pincode: pin, ship: "std", pay }), exp = useQuote({ coupon, pincode: pin, ship: "exp", pay }), { q, error } = ship === "exp" ? exp : std;
  useEffect(() => { call<PayConfig>("GET", "/pay/config").then(setCfg, () => {}); }, []);
  const uid = shop.user?.id;
  useEffect(() => {
    if (!uid) return;
    call<Customer>("GET", "/me").then((c) => {
      setMe(c);
      const a = c.addresses?.[0];
      if (a) { setAddr(a.id); setPin(a.pincode); }
    }, () => {});
  }, [uid]);
  const online = Boolean(cfg && (cfg.razorpay_key || cfg.dev_mode)), codOk = !q || q.total <= q.cod_limit;
  const method = !online && cfg ? "cod" : pay;
  useEffect(() => { if (method !== pay) setPay(method); }, [method, pay]);

  if (shop.ready && !shop.count && !done.current)
    return <section className="wrap py-[clamp(70px,12vw,180px)]"><h1 className="h1">There is nothing to check out</h1><Link href="/shop" className="btn mt-9">Browse sarees</Link></section>;

  async function place(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), g = (k: string) => String(f.get(k) ?? "").trim();
    const saved = addr !== "new" ? me?.addresses?.find((a) => a.id === addr) : undefined;
    const address: Partial<Address> = saved ?? { name: g("name"), phone: g("phone"), line1: g("line1"), line2: g("line2") || null, city: g("city"), state: g("state"), pincode: g("pincode") };
    setBusy(true);
    setBad("");
    try {
      const o = await call<{ no: string; due: number }>("POST", "/checkout", {
        items: shop.bag.map((l) => ({ pid: l.id, qty: l.qty })), address, email: g("email") || null, coupon: q?.coupon ? coupon : null, ship, pay, gstin: gst ? g("gstin") || null : null, notes: g("notes") || null, save_address: f.get("save") === "on", use_store_credit: credit
      });
      const phone = String(address.phone).replace(/\D/g, "").slice(-10);
      done.current = true;
      rememberOrder(o.no, phone);
      shop.clear();
      if (!shop.user) shop.refreshUser();
      // the order exists from here on: whatever happens to the payment, the order page shows the true state and can retry
      if (pay !== "cod" && o.due > 0 && cfg?.razorpay_key) await payOnline(o.no, phone).catch((x: Error) => shop.say(x.message));
      router.replace(`/orders/${o.no}`);
    } catch (x) {
      setBad((x as Error).message);
      setBusy(false);
    }
  }

  const H = ({ children }: { children: React.ReactNode }) => <h2 className="h3 mb-5">{children}</h2>;
  return (
    <section className="wrap pt-[clamp(32px,4vw,64px)] pb-[var(--sec)]">
      <h1 className="h1">Checkout</h1>
      <form onSubmit={place} className="mt-9 grid gap-x-[clamp(40px,7vw,130px)] gap-y-12 lg:grid-cols-[1.45fr_1fr]">
        <div className="grid gap-12">
          <div>
            <H>Delivery address</H>
            {!shop.user && <p className="-mt-2 mb-5 text-soft">Checking out as a guest. <button type="button" className="text-ink underline underline-offset-4" onClick={() => setSignin(true)}>Sign in</button> to use a saved address.</p>}
            {me?.addresses?.length ? (
              <div className="mb-5 grid gap-2">
                {me.addresses.map((a) => <Choice key={a.id} name="addr" on={addr === a.id} set={() => { setAddr(a.id); setPin(a.pincode); }} title={`${a.name}, ${a.phone}`} text={[a.line1, a.line2, a.city, a.state, a.pincode].filter(Boolean).join(", ")} />)}
                <Choice name="addr" on={addr === "new"} set={() => setAddr("new")} title="Use a different address" />
              </div>
            ) : null}
            {addr === "new" && (
              <>
                <AddressFields key={me?.id ?? "guest"} onPin={setPin} v={me ? { name: me.name, phone: me.phone } : undefined} />
                {shop.user ? <label className="mt-4 flex min-h-11 items-center gap-3"><input type="checkbox" name="save" defaultChecked className="size-5 accent-burgundy" />Save this address to my account</label>
                  : <label className="field mt-4"><span>Email (optional, for your receipt)</span><input name="email" type="email" className="inp" autoComplete="email" /></label>}
              </>
            )}
          </div>
          <fieldset>
            <legend className="h3 mb-5">Shipping</legend>
            <div className="grid gap-2">
              <Choice name="ship" on={ship === "std"} set={() => setShip("std")} title="Standard" text={pin && std.q ? `About ${std.q.eta_days} days to ${pin}` : "Enter your PIN code for an estimate"} right={std.q ? (std.q.ship ? inr(std.q.ship) : "Complimentary") : ""} />
              <Choice name="ship" on={ship === "exp"} set={() => setShip("exp")} title="Express" text={pin && exp.q ? `About ${exp.q.eta_days} days to ${pin}` : "Enter your PIN code for an estimate"} right={exp.q ? (exp.q.ship ? inr(exp.q.ship) : "Complimentary") : ""} />
            </div>
          </fieldset>
          <fieldset>
            <legend className="h3 mb-5">Payment</legend>
            <div className="grid gap-2">
              {online && ([["upi", "UPI"], ["card", "Credit or debit card"], ["nb", "Net banking"]] as const).map(([k, t]) => <Choice key={k} name="pay" on={pay === k} set={() => setPay(k)} title={t} />)}
              <Choice name="pay" on={pay === "cod"} set={() => setPay("cod")} disabled={!codOk} title="Cash on delivery" text={q && !codOk ? `Available up to ${inr(q.cod_limit)}` : "A small handling fee applies"} />
            </div>
            <p className="small mt-3 text-soft">{cfg?.razorpay_key ? "Online payments open securely in Razorpay. We never see or store your card details." : cfg?.dev_mode ? "Development build: online payment is simulated and no money moves." : cfg ? "Online payment is not available at the moment." : ""}</p>
            {me && me.store_credit > 0 && <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-burgundy" checked={credit} onChange={(e) => setCredit(e.target.checked)} />Use my store credit of {inr(me.store_credit)}</label>}
          </fieldset>
          <div>
            <label className="field"><span>Note for us (optional)</span><textarea name="notes" className="inp" rows={2} maxLength={500} /></label>
            <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-burgundy" checked={gst} onChange={(e) => setGst(e.target.checked)} />I need a GST invoice for a business</label>
            {gst && <label className="field mt-2 max-w-sm"><span>GSTIN</span><input name="gstin" className="inp uppercase" maxLength={15} required pattern="[0-9A-Za-z]{15}" title="A 15-character GSTIN" /></label>}
          </div>
        </div>
        <aside className="self-start rounded-[24px] bg-white p-7 lg:sticky lg:top-24" aria-label="Your order">
          <h2 className="h3">Your order</h2>
          <ul className="my-4 grid gap-4">
            {lines?.map(({ p, qty }) => <li key={p.id} className="grid grid-cols-[60px_1fr_auto] gap-4"><Photo src={p.photos[0]?.url} alt="" focus={p.focus.split(" ")[0] + " 25%"} sizes="60px" className="aspect-[3/4]" /><div><p className="leading-snug">{p.name}</p><p className="small text-soft">{p.stock < 1 ? <span className="err">Sold out</span> : `Quantity ${qty}`}</p></div><span className="num">{inr(p.price * qty)}</span></li>) ?? <li className="skeleton h-20" />}
          </ul>
          <Coupon value={coupon} onChange={setCoupon} q={q} />
          {q ? <Totals q={q} /> : <div className="skeleton h-32" />}
          {(bad || error || bagError) && <p className="err mt-4" role="alert">{bad || error || bagError}</p>}
          <button className="btn mt-5 w-full" disabled={busy || blocked || !q || !cfg || (pay === "cod" && !codOk)}>{busy ? "Placing your order…" : pay === "cod" ? "Place order" : `Pay ${q ? inr(q.total) : ""}`}</button>
          {blocked && <p className="err mt-2"><Link href="/bag" className="underline">Remove sold-out sarees</Link> to continue.</p>}
          <p className="small mt-4 text-soft">By ordering you agree to our <Link href="/terms" className="underline">terms</Link> and <Link href="/shipping-returns" className="underline">returns policy</Link>.</p>
        </aside>
      </form>
      <Dialog open={signin} onClose={() => setSignin(false)} label="Sign in" className="fade-in m-auto w-[min(480px,calc(100vw-32px))] bg-cream p-8">
        <div className="mb-5 flex items-center justify-between"><h2 className="h2">Sign in</h2><button className="-mr-2 grid size-11 place-items-center" onClick={() => setSignin(false)} aria-label="Close"><CloseIcon /></button></div>
        <SignIn onDone={() => setSignin(false)} />
      </Dialog>
    </section>
  );
}
