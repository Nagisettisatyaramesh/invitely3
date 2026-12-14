"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AddressFields } from "@/components/AddressFields";
import { itemPhoto, STATUS } from "@/components/OrderView";
import { SignIn } from "@/components/SignIn";
import { Photo } from "@/components/ui/Photo";
import { call } from "@/lib/client";
import { cx, day, inr } from "@/lib/format";
import { rememberOrder } from "@/lib/pay";
import { useShop } from "@/lib/shop";
import type { Customer, Order } from "@/lib/types";

const TABS = [["orders", "Orders"], ["profile", "Profile"], ["addresses", "Addresses"]] as const;

export function Account() {
  const { user, signOut, refreshUser, say } = useShop();
  const [checked, setChecked] = useState(false), [tab, setTab] = useState<(typeof TABS)[number][0]>("orders"), [orders, setOrders] = useState<Order[]>(), [me, setMe] = useState<Customer>(), [bad, setBad] = useState(""), [adding, setAdding] = useState(false);
  useEffect(() => { refreshUser().finally(() => setChecked(true)); }, [refreshUser]);
  const uid = user?.id;
  const load = useCallback(async () => {
    try { const [m, o] = await Promise.all([call<Customer>("GET", "/me"), call<Order[]>("GET", "/me/orders")]); setMe(m); setOrders(o); } catch (x) { setBad((x as Error).message); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads account data after sign-in
  useEffect(() => { if (uid) load(); }, [uid, load]);

  if (!user)
    return checked ? (
      <div className="grid gap-12 md:grid-cols-2"><div><h1 className="display">Your account</h1><p className="lead mt-6 max-w-[38ch] text-soft">Follow your orders, keep your addresses, and carry your wishlist from one device to another.</p></div><div className="md:pt-6"><h2 className="h3 mb-5">Sign in or create an account</h2><SignIn /><p className="mt-8 text-soft">Ordered as a guest? <Link href="/track" className="text-ink underline underline-offset-4">Track an order</Link> without signing in.</p></div></div>
    ) : <div className="skeleton h-96" aria-label="Loading" />;

  const save = (fn: (f: FormData) => Promise<unknown>, ok: string) => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBad("");
    try { await fn(new FormData(e.currentTarget)); await load(); say(ok); setAdding(false); } catch (x) { setBad((x as Error).message); }
  };
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-6"><h1 className="h1">Hello, {user.name.split(" ")[0]}</h1><button className="lnk" onClick={async () => { await signOut(); setOrders(undefined); setMe(undefined); say("You are signed out."); }}>Sign out</button></div>
      <div className="mt-8 flex gap-8 border-b border-line" role="tablist" aria-label="Account">{TABS.map(([k, t]) => <button key={k} role="tab" id={`t-${k}`} aria-controls="acc" aria-selected={tab === k} onClick={() => { setTab(k); setBad(""); }} className={cx("-mb-px min-h-12 border-b-2 text-[1.06rem]", tab === k ? "border-burgundy" : "border-transparent text-soft hover:text-ink")}>{t}</button>)}</div>
      {bad && <p className="err mt-6" role="alert">{bad}</p>}
      <div id="acc" role="tabpanel" aria-labelledby={`t-${tab}`} className="pt-9">
        {tab === "orders" && (!orders ? !bad && <div className="skeleton h-40" /> : orders.length ? (
          <ul>{orders.map((o) => (
            <li key={o.no} className="border-b border-line"><Link href={`/orders/${o.no}`} onClick={() => rememberOrder(o.no, user.phone)} className="group grid grid-cols-[72px_1fr] items-center gap-6 py-6 sm:grid-cols-[72px_1fr_auto_auto]">
              <Photo src={itemPhoto(o.items[0])} alt="" focus="50% 25%" sizes="72px" className="aspect-[3/4]" />
              <div><p className="text-[1.06rem] group-hover:text-rose-ink">{o.items[0]?.name}{o.items.length > 1 && ` and ${o.items.length - 1} more`}</p><p className="small text-soft num">{o.no}, {day(o.created_at)}</p></div>
              <span className="max-sm:col-start-2">{STATUS[o.status] ?? o.status}</span><span className="num max-sm:col-start-2 max-sm:-mt-4">{inr(o.total)}</span>
            </Link></li>))}</ul>
        ) : <div><p className="h3">No orders yet.</p><Link href="/shop" className="btn mt-6">Browse sarees</Link></div>)}
        {tab === "profile" && me && (
          <div className="grid gap-12 lg:grid-cols-2">
            <form key={me.id} className="grid max-w-lg gap-4" onSubmit={save((f) => call<Customer>("PUT", "/me", { name: f.get("name"), email: f.get("email") || null }).then(refreshUser), "Your profile is saved.")}>
              <label className="field"><span>Full name</span><input name="name" className="inp" required maxLength={100} defaultValue={me.name} autoComplete="name" /></label>
              <label className="field"><span>Email</span><input name="email" type="email" className="inp" defaultValue={me.email ?? ""} autoComplete="email" /></label>
              <label className="field"><span>Mobile number (used to sign in)</span><input className="inp num bg-transparent!" value={me.phone} readOnly /></label>
              <button className="btn justify-self-start">Save</button>
            </form>
            <dl className="grid grid-cols-[auto_1fr] content-start gap-x-10 gap-y-3"><dt className="text-soft">Store credit</dt><dd className="num">{inr(me.store_credit)}</dd><dt className="text-soft">Loyalty points</dt><dd className="num">{me.loyalty_points}</dd>{me.referral_code && <><dt className="text-soft">Referral code</dt><dd className="num">{me.referral_code}</dd></>}<dt className="text-soft">With us since</dt><dd>{day(me.created_at)}</dd></dl>
          </div>
        )}
        {tab === "addresses" && me && (
          <>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{me.addresses?.map((a) => <li key={a.id} className="rounded-[20px] bg-white p-6"><p>{a.name}{a.is_default && <span className="small text-soft">, default</span>}</p><p className="mt-1 text-soft">{[a.line1, a.line2].filter(Boolean).join(", ")}<br />{a.city}, {a.state} <span className="num">{a.pincode}</span><br /><span className="num">{a.phone}</span></p><button className="lnk small mt-3" onClick={async () => { try { await call("DELETE", `/me/addresses/${a.id}`); await load(); say("Address removed."); } catch (x) { setBad((x as Error).message); } }}>Remove<span className="sr-only"> address for {a.name}, {a.city}</span></button></li>)}</ul>
            {!me.addresses?.length && !adding && <p className="text-soft">No saved addresses.</p>}
            {adding ? <form className="mt-9 max-w-2xl" onSubmit={save((f) => call("POST", "/me/addresses", { ...Object.fromEntries(f), phone: String(f.get("phone")).replace(/\D/g, "").slice(-10), is_default: f.get("is_default") === "on" }), "Address saved.")}><AddressFields v={{ name: me.name, phone: me.phone }} /><label className="mt-4 flex min-h-11 items-center gap-3"><input type="checkbox" name="is_default" className="size-5 accent-burgundy" />Use as my default address</label><div className="mt-4 flex gap-6"><button className="btn">Save address</button><button type="button" className="lnk" onClick={() => setAdding(false)}>Cancel</button></div></form>
              : <button className="btn btn-ghost mt-8" onClick={() => setAdding(true)}>Add an address</button>}
          </>
        )}
      </div>
    </>
  );
}
