"use client";
import { useEffect, useState } from "react";
import { TrackForm } from "@/components/TrackForm";
import { call } from "@/lib/client";
import { day, inr } from "@/lib/format";
import { orderPhone } from "@/lib/pay";
import { useShop } from "@/lib/shop";

type Doc = {
  invoice: { no: string; invoice_date: string; place_of_supply: string; taxable: number; cgst: number; sgst: number; igst: number; total: number };
  order: { no: string; created_at: string; status: string; discount: number; shipping: number; cod_fee: number; gstin: string | null; ship_name: string; ship_line1: string; ship_line2: string | null; ship_city: string; ship_state: string; ship_pincode: string };
  items: { name: string; sku: string; hsn_code: string | null; qty: number; price: number; gst_rate: number; tax: number; total: number }[];
  store: { name: string; legal_name: string | null; address: string | null; gstin: string | null; state: string | null; phone: string | null; email: string | null };
};

export function Invoice({ no }: { no: string }) {
  const { user } = useShop(), [d, set] = useState<Doc>(), [bad, setBad] = useState<string>();
  const load = (phone?: string) => call<Doc>("POST", `/shop/orders/${no}/invoice`, { phone }).then((x) => { set(x); setBad(undefined); }, (e: Error) => setBad(e.message));
  const uid = user?.id;
  useEffect(() => { const ph = orderPhone(no); if (ph || uid) load(ph ?? undefined); else setBad(""); /* eslint-disable-next-line */ }, [no, uid]);
  if (!d) return <section className="wrap py-20"><h1 className="h1">Invoice for {no}</h1>{bad !== undefined ? <div className="mt-8"><TrackForm no={no} bad={bad} onSubmit={(_, p) => load(p)} /></div> : <div className="skeleton mt-8 h-72" />}</section>;
  const { invoice: i, order: o, store: s } = d;
  const th = "border-b border-ink py-2 font-medium", td = "border-b border-line py-3 align-top num";
  return (
    <section className="mx-auto max-w-[900px] bg-white px-6 py-12 sm:px-14 print:p-0">
      <div className="flex flex-wrap justify-between gap-8">
        <div><p className="font-serif text-2xl tracking-[0.14em] uppercase">Vastraa Villa</p><p className="small mt-3 whitespace-pre-line text-soft">{[s.legal_name, s.address, s.phone, s.email].filter(Boolean).join("\n")}</p>{s.gstin && <p className="small num">GSTIN {s.gstin}</p>}</div>
        <div className="sm:text-right"><h1 className="h2">Tax invoice</h1><p className="mt-3 num">{i.no}<br />{day(i.invoice_date)}<br />Order {o.no}</p></div>
      </div>
      {o.status === "cancelled" && <p className="err mt-6">This order was cancelled.</p>}
      <div className="mt-10"><h2 className="text-soft">Billed and shipped to</h2><address className="not-italic">{o.ship_name}<br />{[o.ship_line1, o.ship_line2].filter(Boolean).join(", ")}<br />{o.ship_city}, {o.ship_state} {o.ship_pincode}{o.gstin && <><br />GSTIN {o.gstin}</>}</address><p className="mt-2 text-soft">Place of supply: {i.place_of_supply}</p></div>
      <div className="mt-8 overflow-x-auto"><table className="w-full min-w-[560px] text-left"><thead><tr><th className={th}>Item</th><th className={th}>HSN</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Rate</th><th className={`${th} text-right`}>GST</th><th className={`${th} text-right`}>Amount</th></tr></thead>
        <tbody>{d.items.map((x) => <tr key={x.sku}><td className={td}>{x.name}<br /><span className="small text-soft">{x.sku}</span></td><td className={td}>{x.hsn_code}</td><td className={`${td} text-right`}>{x.qty}</td><td className={`${td} text-right`}>{inr(x.price)}</td><td className={`${td} text-right`}>{Number(x.gst_rate)}%</td><td className={`${td} text-right`}>{inr(x.total)}</td></tr>)}</tbody></table></div>
      <dl className="mt-6 ml-auto max-w-xs">{([["Shipping", o.shipping], ["Cash on delivery fee", o.cod_fee], ["Taxable value", i.taxable], ["CGST", i.cgst], ["SGST", i.sgst], ["IGST", i.igst]] as const).filter(([, v]) => Number(v)).map(([k, v]) => <div key={k} className="flex justify-between py-1"><dt className="text-soft">{k}</dt><dd className="num">{Number(v) < 0 ? "−" : ""}{inr(Math.abs(Number(v)))}</dd></div>)}<div className="mt-2 flex justify-between border-t border-ink pt-3"><dt>Total</dt><dd className="h3 num">{inr(i.total)}</dd></div></dl>
      <p className="small mt-10 text-soft">Rates include GST and are shown after any discount. This is a computer-generated invoice.</p>
      <button className="btn no-print mt-8" onClick={() => print()}>Print or save as PDF</button>
    </section>
  );
}
