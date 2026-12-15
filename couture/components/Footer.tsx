import Link from "next/link";
import type { Collection, Site } from "@/lib/types";
import { Newsletter } from "./Newsletter";

const Col = ({ title, links }: { title: string; links: [string, string][] }) => (
  <div>
    <h3 className="font-serif text-[1.1rem] font-semibold">{title}</h3>
    <ul className="mt-3">{links.map(([t, h]) => <li key={t}><Link href={h} className="inline-block py-1.5 text-white/85 transition-colors hover:text-white">{t}</Link></li>)}</ul>
  </div>
);

export function Footer({ site, collections, demo }: { site: Site; collections: Collection[]; demo?: boolean }) {
  const social = Object.entries(site.content.social);
  return (
    <footer className="on-dark no-print mt-6 rounded-t-[clamp(28px,4vw,56px)] bg-[linear-gradient(165deg,#a80d2b,#7a1030_55%,#5b0f26)] text-white">
      <div className="wrap pt-[clamp(56px,6vw,100px)] pb-16">
        <p className="display mb-[clamp(48px,6vw,96px)]">Woven with heritage. <span className="block">Draped for <span className="dip">today.</span></span></p>
        <div className="grid gap-x-10 gap-y-14 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="max-w-md">
            <h2 className="h2">Letters from the loom</h2>
            <p className="mt-4 text-white/85">New collections and private previews, by email.</p>
            <Newsletter />
          </div>
          <Col title="Shop" links={[["New arrivals", "/shop?sort=new"], ["All sarees", "/shop"], ["Wedding", "/shop?occasion=Wedding"], ["Best sellers", "/shop?sort=popular"], ["Lookbook", "/lookbook"]]} />
          <Col title="Collections" links={collections.slice(0, 6).map((c) => [c.title, `/collections/${c.slug}`])} />
          <Col title="Customer service" links={[["Contact", "/contact"], ["Track an order", "/track"], ["Shipping and returns", "/shipping-returns"], ["Saree care", "/care"], ["Your account", "/account"], ["Our story", "/our-story"]]} />
        </div>
        {(social.length > 0 || site.store.address) && (
          <div className="mt-14 flex flex-wrap items-end justify-between gap-6">
            {site.store.address && <address className="whitespace-pre-line not-italic text-white/85">{site.store.address}</address>}
            <ul className="flex flex-wrap gap-6">{social.map(([k, v]) => <li key={k}><a className="lnk capitalize" href={v} target="_blank" rel="noopener noreferrer">{k}</a></li>)}</ul>
          </div>
        )}
        <p aria-hidden className="mt-[clamp(64px,9vw,150px)] text-center font-serif text-[clamp(2.4rem,12.2vw,14.5rem)] leading-[0.8] font-bold tracking-[-0.05em] whitespace-nowrap text-white/12 uppercase">Vastraa Villa</p>
        <div className="mt-12 flex flex-wrap justify-between gap-x-8 gap-y-3 small text-white/85">
          <span>© {new Date().getFullYear()} {site.store.legalName ?? site.store.name}</span>
          {demo && <span>Demonstration catalogue: products, prices and photographs are samples.</span>}
          <span className="flex gap-6"><Link href="/privacy" className="hover:text-white">Privacy</Link><Link href="/terms" className="hover:text-white">Terms</Link></span>
        </div>
      </div>
    </footer>
  );
}
