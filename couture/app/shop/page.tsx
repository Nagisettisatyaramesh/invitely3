import type { Metadata } from "next";
import { Listing } from "@/components/Listing";
import { getListing } from "@/lib/api";
import { toQuery, type Search } from "@/lib/query";

function heading(s: Search) {
  const one = (k: string) => (typeof s[k] === "string" && !(s[k] as string).includes(",") ? (s[k] as string) : "");
  if (one("q")) return `“${one("q")}”`;
  const o = one("occasion");
  if (o) return { Party: "Party wear", Everyday: "Everyday elegance" }[o] ?? (o === "Wedding" ? "The wedding edit" : o);
  if (one("sort") === "new") return "New arrivals";
  if (one("sort") === "popular") return "Most loved";
  return "All sarees";
}
const INTRO: Record<string, string> = {
  "New arrivals": "The most recent pieces to reach us, newest first.",
  "The wedding edit": "For the bride, her mother, and everyone who will be in the photographs.",
  "All sarees": "Silk, organza, cotton and ikat. Filter by weave, colour or the occasion you are dressing for."
};

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const s = await searchParams, t = heading(s), only = (k: string) => Object.keys(s).length === 1 && s[k];
  return { title: t, description: INTRO[t] ?? `Shop ${t} at Vastraa Villa.`, alternates: { canonical: only("occasion") ? `/shop?occasion=${s.occasion}` : "/shop" }, robots: s.q ? { index: false } : undefined };
}

export default async function Shop({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams, d = (await getListing(toQuery(s)))!, t = heading(s);
  return (
    <>
      <header className="wrap pt-[clamp(36px,6vw,96px)] pb-[clamp(28px,4vw,64px)]">
        <h1 className="display text-[clamp(2.8rem,7.4vw,8rem)]">{t}</h1>
        <p className="lead mt-5 max-w-[48ch] text-soft">{s.q ? `${d.total} ${d.total === 1 ? "saree" : "sarees"} found.` : INTRO[t]}</p>
      </header>
      <Listing d={d} />
    </>
  );
}
