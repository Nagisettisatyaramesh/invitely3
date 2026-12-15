import type { Metadata } from "next";
import { Track } from "./Track";
export const metadata: Metadata = { title: "Track an order", description: "Follow your Vastraa Villa order with its number and your mobile number.", alternates: { canonical: "/track" } };
export default function Page() { return <section className="wrap pt-[clamp(36px,5vw,80px)] pb-[var(--sec)]"><h1 className="display">Track an order</h1><p className="lead mt-5 mb-10 max-w-[44ch] text-soft">Your order number is on the confirmation page and on your invoice.</p><Track /></section>; }
