"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { cx, inr } from "@/lib/format";
import { useShop } from "@/lib/shop";
import type { Collection, Listing } from "@/lib/types";
import { MegaPanel, type Menu, type MenuKey } from "./MegaMenu";
import { Dialog } from "./ui/Dialog";
import { BagIcon, ChevronIcon, CloseIcon, HeartIcon, MenuIcon, SearchIcon, UserIcon } from "./ui/icons";
import { Photo } from "./ui/Photo";

/* label, address, the home page section it belongs to, the menu it opens */
export const NAV: [string, string, string?, MenuKey?][] = [
  ["Home", "/#home", "home"],
  ["Try the Look", "/#look", "look"],
  ["Pick a Silk", "/#silk", "silk"],
  ["The Rack", "/#rack", "rack"],
  ["The Muse", "/#muse", "muse"],
  ["Bridal", "/#bridal", "bridal", "Wedding"],
  ["The Weave", "/#weave", "weave"],
  ["Collections", "/collections", undefined, "Collections"]
];
/* the phone menu has room for every door */
const DOORS: [string, string][] = [["Shop all", "/shop"], ["New Arrivals", "/shop?sort=new"], ...NAV.map(([l, h]): [string, string] => [l, h]), ["Lookbook", "/lookbook"], ["Our Story", "/our-story"]];

export const Wordmark = ({ className }: { className?: string }) => (
  <Link href="/" aria-label="Vastraa Villa, home" className={cx("font-logo py-2 text-center whitespace-nowrap leading-none max-[385px]:text-[1.08rem]!", className)}>
    Vastraa Villa
    <span aria-hidden className="mt-1 block font-sans text-[0.62rem] tracking-[0.02em] opacity-85">Digital Couture House</span>
  </Link>
);

const Count = ({ n }: { n: number }) => (n ? <span className="absolute top-1 right-0 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-gold px-1 text-[11px] font-bold leading-none text-night num">{n}</span> : null);

export function Header({ announcement, menu, collections }: { announcement: { text: string; link?: string } | null; menu: Menu; collections: Collection[] }) {
  const path = usePathname(), shop = useShop();
  const [hidden, set] = useState(false);
  const last = useRef(0), bar = useRef<HTMLElement>(null), wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [mega, setMega] = useState<MenuKey | null>(null), [shown, setShown] = useState<MenuKey>("Shop");
  const hover = (k: MenuKey | null, ms: number) => {
    clearTimeout(wait.current);
    wait.current = setTimeout(() => { if (k) setShown(k); setMega(k); }, ms);
  };
  useEffect(() => {
    if (!mega) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setMega(null);
      bar.current?.querySelector<HTMLElement>(`[data-mega="${mega}"]`)?.focus();
    };
    const out = (e: Event) => !bar.current?.contains(e.target as Node) && setMega(null);
    addEventListener("keydown", key);
    addEventListener("pointerdown", out);
    addEventListener("focusin", out);
    return () => { removeEventListener("keydown", key); removeEventListener("pointerdown", out); removeEventListener("focusin", out); };
  }, [mega]);
  useEffect(() => {
    const on = () => {
      const y = scrollY, free = path === "/" ? innerHeight * 3.2 : 12;
      set((s) => {
        const next = y > free && y > last.current + 4 ? true : y < last.current - 4 || y <= free ? false : s;
        return next;
      });
      last.current = y;
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, [path]);
  // on the home page the gold marker follows the section being read
  const [spot, setSpot] = useState("");
  useEffect(() => {
    if (path !== "/") return;
    let raf = 0;
    const look = () => {
      raf = 0;
      const line = innerHeight * 0.48, here = NAV.find(([, , id]) => { const r = id && document.getElementById(id)?.getBoundingClientRect(); return r && r.top <= line && r.bottom > line; });
      if (here) setSpot(here[2]!);
    };
    const on = () => { raf ||= requestAnimationFrame(look); };
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, [path]);
  // choosing a section whose address is already showing changes nothing for the router, so go there ourselves
  useEffect(() => {
    const again = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href*='#']");
      if (a && a.hash && a.href === location.href && !e.metaKey && !e.ctrlKey) setTimeout(() => document.getElementById(a.hash.slice(1))?.scrollIntoView(), 60);
    };
    document.addEventListener("click", again);
    return () => document.removeEventListener("click", again);
  }, []);
  const item = "relative grid size-11 place-items-center transition-opacity hover:opacity-65";

  return (
    <>
      <a href="#main" className="fixed top-2 left-2 z-[60] -translate-y-20 bg-burgundy px-4 py-3 text-cream focus:translate-y-0">Skip to content</a>
      {announcement && path !== "/" && (
        <div className="no-print on-dark bg-night px-4 py-1.5 text-center text-[0.85rem] text-white">
          {announcement.link ? <Link href={announcement.link} className="hover:underline">{announcement.text}</Link> : announcement.text}
        </div>
      )}
      <header ref={bar} onPointerLeave={(e) => e.pointerType === "mouse" && hover(null, 160)} onClick={(e) => { if ((e.target as HTMLElement).closest("a")) { clearTimeout(wait.current); setMega(null); } }} className={cx("no-print pointer-events-none inset-x-0 top-0 z-40 px-[clamp(10px,2vw,28px)] pt-3 pb-1 transition-transform duration-500 ease-silk", path === "/" ? "fixed" : "sticky", hidden && !mega && "-translate-y-[130%]")}>
        <div className={cx(path === "/" && "drop-in", "on-dark pointer-events-auto mx-auto flex h-[64px] max-w-[1400px] items-center justify-between gap-3 rounded-full bg-[linear-gradient(180deg,#7a1533,#5b0f26)] pr-2 pl-3 text-white shadow-[0_14px_34px_-14px_rgb(42_7_18/0.75),inset_0_1px_0_rgb(255_255_255/0.16)] nav:pl-7")}>
          <div className="flex items-center nav:hidden">
            <button className={item} onClick={() => shop.open("menu")} aria-label="Open menu"><MenuIcon /></button>
            <button className={cx(item, "max-[359px]:hidden")} onClick={() => shop.open("search")} aria-label="Search"><SearchIcon /></button>
          </div>
          <Wordmark className="text-[clamp(1.2rem,1.5vw,1.45rem)]" />
          <nav aria-label="Main" className="hidden items-center nav:flex">
            {NAV.map(([label, href, id, key]) => {
              const on = path === "/" ? Boolean(id) && spot === id : path === href;
              return (
                <div key={label} className="flex items-center" onPointerEnter={(e) => e.pointerType === "mouse" && hover(key ?? null, mega ? 60 : 130)}>
                  <Link href={href} aria-current={on ? "true" : undefined} className={cx("rounded-full px-[clamp(7px,0.9vw,15px)] py-2 text-[clamp(0.84rem,1.02vw,0.95rem)] whitespace-nowrap transition-colors duration-300", on ? "bg-gold font-semibold text-night" : "hover:bg-white/12")}>{label}</Link>
                  {key && (
                    <button data-mega={key} aria-expanded={mega === key} aria-controls="mega" aria-label={`${label} menu`} className="-ml-1.5 grid h-11 w-6 place-items-center" onClick={() => { clearTimeout(wait.current); setShown(key); setMega(mega === key ? null : key); }}>
                      <ChevronIcon className={cx("size-3.5 transition-transform duration-300", mega === key && "rotate-180")} />
                    </button>
                  )}
                </div>
              );
            })}
          </nav>
          <div className="flex items-center">
            <button className={cx(item, "max-nav:hidden")} onClick={() => shop.open("search")} aria-label="Search"><SearchIcon /></button>
            <Link className={cx(item, "max-nav:hidden")} href="/account" aria-label={shop.user ? "Your account" : "Sign in"}><UserIcon /></Link>
            <Link className={item} href="/wishlist" aria-label={`Wishlist, ${shop.wish.length} saved`}><HeartIcon /><Count n={shop.wish.length} /></Link>
            <button className={cx(item, "mr-1.5")} onClick={() => shop.open("bag")} aria-label={`Shopping bag, ${shop.count} items`}><BagIcon /><Count n={shop.count} /></button>
            <div className="flex items-center rounded-full bg-crimson transition-colors hover:bg-[#d91f3d] max-nav:hidden" onPointerEnter={(e) => e.pointerType === "mouse" && hover("Shop", mega ? 60 : 130)}>
              <Link href="/shop" className="flex h-11 items-center pl-5 font-semibold whitespace-nowrap">Visit the store</Link>
              <button data-mega="Shop" aria-expanded={mega === "Shop"} aria-controls="mega" aria-label="Shop menu" className="grid h-11 w-10 place-items-center" onClick={() => { clearTimeout(wait.current); setShown("Shop"); setMega(mega === "Shop" ? null : "Shop"); }}><ChevronIcon className={cx("size-4 transition-transform duration-300", mega === "Shop" && "rotate-180")} /></button>
            </div>
          </div>
        </div>
        <div id="mega" role="region" aria-label={`${shown} menu`} inert={!mega} className={cx("pointer-events-auto absolute inset-x-[clamp(10px,2vw,28px)] top-full mx-auto hidden max-h-[calc(100vh-var(--head)-16px)] max-w-[1240px] overflow-y-auto rounded-[28px] bg-white text-ink shadow-[0_30px_60px_-20px_rgb(42_7_18/0.4)] transition-[opacity,translate,visibility] duration-400 ease-silk nav:block", mega ? "visible" : "invisible -translate-y-2 opacity-0")}>
          <div key={shown} className="fade-in px-9 pt-8 pb-9" style={{ animationDuration: "0.3s" }}>{shown && <MegaPanel name={shown} menu={menu} collections={collections} />}</div>
        </div>
      </header>
    </>
  );
}

export function MobileMenu({ collections }: { collections: Collection[] }) {
  const { panel, open, user } = useShop(), path = usePathname();
  useEffect(() => open(null), [path, open]);
  const go = () => open(null);
  return (
    <Dialog open={panel === "menu"} onClose={() => open(null)} label="Menu" className="on-dark fade-in m-0 h-[100dvh] max-h-none w-screen max-w-none overflow-y-auto bg-burgundy text-ivory">
      <div className="flex min-h-full flex-col px-[var(--gut)] pb-10">
        <div className="flex h-[var(--head)] items-center justify-between">
          <span className="font-serif text-[1.06rem] font-bold uppercase tracking-[0.08em]">Vastraa Villa</span>
          <button className="-mr-2.5 grid size-11 place-items-center" onClick={() => open(null)} aria-label="Close menu"><CloseIcon /></button>
        </div>
        <nav aria-label="Menu" className="mt-5 grid">
          {DOORS.map(([label, href], i) => (
            <Link key={label} href={href} onClick={go} className="line py-1 font-serif text-[clamp(1.7rem,7.6vw,2.6rem)] leading-[1.12] font-bold tracking-[-0.03em]"><span style={{ "--d": `${0.035 * i}s` } as React.CSSProperties}>{label}</span></Link>
          ))}
        </nav>
        <div className="mt-8 grid grid-cols-2 gap-x-5 border-t border-ivory/20 pt-5">
          {collections.map((c) => <Link key={c.slug} href={`/collections/${c.slug}`} onClick={go} className="py-2 text-ivory/85">{c.title}</Link>)}
        </div>
        <div className="mt-auto flex flex-wrap gap-x-7 pt-8">
          <button className="py-2.5" onClick={() => open("search")}>Search</button>
          <Link className="py-2.5" href="/account" onClick={go}>{user ? "Your account" : "Sign in"}</Link>
          <Link className="py-2.5" href="/wishlist" onClick={go}>Wishlist</Link>
          <button className="py-2.5" onClick={() => open("bag")}>Shopping bag</button>
        </div>
      </div>
    </Dialog>
  );
}

export function Search({ collections }: { collections: Collection[] }) {
  const { panel, open } = useShop(), router = useRouter();
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ q: string; d?: Listing; error?: string }>();
  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) return;
    let live = true;
    const t = setTimeout(() => call<Listing>("GET", `/shop/products?per=6&q=${encodeURIComponent(s)}`).then((d) => live && setRes({ q: s, d }), (e: Error) => live && setRes({ q: s, error: e.message })), 220);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);
  const close = () => open(null), has = q.trim().length > 1, d = has ? res?.d : undefined;
  return (
    <Dialog open={panel === "search"} onClose={close} label="Search" className="fade-in m-0 max-h-[100dvh] w-screen max-w-none overflow-y-auto bg-cream pb-12">
      <form className="wrap flex items-center gap-4 border-b border-line py-6" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { close(); router.push(`/shop?q=${encodeURIComponent(q.trim())}`); } }}>
        <SearchIcon className="size-7 shrink-0" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} role="searchbox" inputMode="search" enterKeyHint="search" aria-label="Search sarees" placeholder="Search by weave, colour or occasion" className="h2 w-full min-w-0 bg-transparent py-1 outline-none placeholder:text-soft/70" />
        <button type="button" className="grid size-11 shrink-0 place-items-center" onClick={close} aria-label="Close search"><CloseIcon /></button>
      </form>
      <div className="wrap pt-8">
        {!has && (
          <div className="flex flex-wrap gap-x-8 gap-y-1">
            {collections.map((c) => <Link key={c.slug} href={`/collections/${c.slug}`} onClick={close} className="h3 py-1.5 hover:text-rose-ink">{c.title}</Link>)}
          </div>
        )}
        {has && res?.error && <p role="alert">{res.error}</p>}
        {has && d && d.total === 0 && <p>Nothing matches “{res!.q}”. Try a weave such as Banarasi, or a colour.</p>}
        {d && d.total > 0 && (
          <>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-6">
              {d.items.map((p) => (
                <li key={p.id}>
                  <Link href={`/saree/${p.slug}`} onClick={close} className="group block">
                    <Photo src={p.photos[0]?.url} alt="" focus={p.focus} sizes="(min-width:1024px) 16vw, 45vw" zoom className="aspect-[3/4]" />
                    <p className="mt-2.5 leading-snug">{p.name}</p>
                    <p className="small text-soft num">{inr(p.price)}</p>
                  </Link>
                </li>
              ))}
            </ul>
            {d.total > d.items.length && <Link className="lnk mt-7" href={`/shop?q=${encodeURIComponent(res!.q)}`} onClick={close}>See all {d.total} sarees</Link>}
          </>
        )}
      </div>
    </Dialog>
  );
}
