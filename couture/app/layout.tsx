import type { Metadata, Viewport } from "next";
import { Anton, Inter_Tight, Playfair_Display } from "next/font/google";
import { BagDrawer, Toast } from "@/components/BagDrawer";
import { Footer } from "@/components/Footer";
import { Header, MobileMenu, Search } from "@/components/Header";
import { QuickView } from "@/components/product";
import { Reveals } from "@/components/ui/Reveal";
import { getCollections, getMenu, getSite } from "@/lib/api";
import { inr, SITE_URL } from "@/lib/format";
import { ShopProvider } from "@/lib/shop";
import "./globals.css";

const tight = Inter_Tight({ subsets: ["latin", "latin-ext"], variable: "--font-tight", display: "swap" });
const anton = Anton({ subsets: ["latin"], weight: "400", variable: "--font-anton", display: "swap", preload: false });
const logo = Playfair_Display({ subsets: ["latin"], weight: "500", variable: "--font-playfair", display: "swap" });

export const viewport: Viewport = { themeColor: "#5b0f26", width: "device-width", initialScale: 1 };
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Vastraa Villa | The Digital Couture House", template: "%s | Vastraa Villa" },
  description: "Silk and handloom sarees from India's weaving towns. Woven in tradition, designed for tomorrow.",
  openGraph: { siteName: "Vastraa Villa", type: "website", locale: "en_IN" },
  twitter: { card: "summary_large_image" }
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [site, collections, menu] = await Promise.all([getSite(), getCollections(), getMenu()]);
  const a = site.content.announcement, free = site.delivery.freeAbove;
  const announcement = a?.text ? { text: a.text, link: a.link } : free ? { text: `Complimentary shipping in India above ${inr(free)}`, link: "/shipping-returns" } : null;
  const org = { "@context": "https://schema.org", "@type": "Organization", name: site.store.name, url: SITE_URL, ...(site.store.email && { email: site.store.email }), ...(site.store.phone && { telephone: site.store.phone }), sameAs: Object.values(site.content.social) };
  return (
    <html lang="en-IN" className={`${tight.variable} ${anton.variable} ${logo.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(org).replace(/</g, "\\u003c") }} />
        <ShopProvider>
          <Header announcement={announcement} menu={menu} collections={collections} />
          <main id="main">{children}</main>
          <Footer site={site} collections={collections} demo={process.env.SHOW_DEMO_NOTICE !== "0"} />
          <MobileMenu collections={collections} />
          <Search collections={collections} />
          <BagDrawer freeAbove={free} />
          <QuickView />
          <Toast />
        </ShopProvider>
        <Reveals />
      </body>
    </html>
  );
}
