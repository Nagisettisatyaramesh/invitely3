import type { Metadata } from "next";
import { Suspense } from "react";
import { Braid } from "@/components/home/Braid";
import { Bridal } from "@/components/home/Bridal";
import { Drape } from "@/components/home/Drape";
import { Hero } from "@/components/home/Hero";
import { Moods } from "@/components/home/Moods";
import { PickSilk } from "@/components/home/PickSilk";
import { Rack } from "@/components/home/Rack";
import { Reviews, Story } from "@/components/home/sections";
import { Stories } from "@/components/home/Stories";
import { Swag } from "@/components/home/Swag";
import { Ticker } from "@/components/home/Ticker";
import { TryLook } from "@/components/home/TryLook";
import { RecentlyViewed } from "@/components/product";
import { getHome, getListing, getSite } from "@/lib/api";
import { inr } from "@/lib/format";

const TAGLINE = "Woven in Tradition. Designed for Tomorrow.";
export async function generateMetadata(): Promise<Metadata> {
  const { content } = await getSite();
  return { alternates: { canonical: "/" }, openGraph: { title: "Vastraa Villa | The Digital Couture House", description: TAGLINE, url: "/", images: content.hero?.image ? [`${content.hero.image}${content.hero.image.includes("unsplash") ? "?w=1200&h=630&fit=crop&q=80" : ""}`] : [] } };
}

type News = [label: string, text: string, href: string];

export default async function Page() {
  const [home, site, all] = await Promise.all([getHome(), getSite(), getListing("per=48")]);
  const sarees = all?.items ?? [], marked = new Map(home.bench.map((b) => [b.id, b.inspect]));
  // sarees whose cloth has been marked up by an editor lead the line-up
  const looks = sarees.map((p) => ({ ...p, inspect: marked.get(p.id) ?? null })).sort((a, b) => Number(Boolean(b.inspect)) - Number(Boolean(a.inspect)));
  const free = site.delivery.freeAbove, note = site.content.announcement;
  const news: News[] = [
    ...(note?.text ? [["News", note.text, note.link ?? "/shop"] as News] : []),
    ["Try the look", "Full-length looks, each with its weave explained", "#look"],
    ["The rack", "Every silk, hung on one rail", "#rack"],
    ...(free ? [["Delivery", `Complimentary shipping in India above ${inr(free)}`, "/shipping-returns"] as News] : []),
    ["Bridal", "For the ceremony, and every evening around it", "#bridal"],
    ["Three silks", "Plait three sarees together before you choose", "#weave"],
    ["Our story", "How we choose each saree at the loom", "/our-story"]
  ];
  return (
    <>
      <Hero hero={site.content.hero ?? {}} tagline={TAGLINE} />
      {/* each section sits in its own boundary, so phones wake the page up in short steps rather than one long one */}
      <div className="relative z-10 -mt-[100svh]">
        <Swag words={[...new Set(sarees.map((p) => p.category))]} />
        <div className="bg-ivory">
      <Suspense><Moods /></Suspense>
      <Suspense><TryLook looks={looks} /></Suspense>
      <Suspense><PickSilk sarees={sarees} /></Suspense>
      <Suspense><Rack sarees={sarees} /></Suspense>
      <Suspense><Drape /></Suspense>
      <Suspense><Stories looks={home.lookbook} sarees={sarees} /></Suspense>
      <Suspense><Bridal sarees={home.rails.wedding} /></Suspense>
      <Suspense><Braid sarees={sarees} /></Suspense>
      <Suspense><Story story={site.content.story ?? {}} /></Suspense>
      <Suspense><Reviews items={home.reviews} /></Suspense>
      <Suspense><RecentlyViewed /></Suspense>
        </div>
      </div>
      <Ticker items={news} />
    </>
  );
}
