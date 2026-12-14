import type { Metadata } from "next";
import Link from "next/link";
import { Weaving } from "@/components/home/sections";
import { SixYards } from "@/components/home/SixYards";
import { Photo } from "@/components/ui/Photo";
import { getSite } from "@/lib/api";
import { photoOf } from "@/lib/format";
export const metadata: Metadata = { title: "Our story", description: "Woven in tradition, designed for tomorrow.", alternates: { canonical: "/our-story" } };
const TOWNS = [
  ["Kanchipuram", "Heavy mulberry silk, with borders woven apart from the body and locked to it thread by thread. The technique is called korvai."],
  ["Varanasi", "Brocade on fine katan silk. In kadhwa work each motif is woven on its own, so nothing trails across the reverse."],
  ["Paithan and Yeola", "Peacocks, lotuses and vines in the pallu, built as tapestry with many small bobbins and no visible wrong side."],
  ["Pochampally", "Yarn tied and dyed to a plan before weaving. When warp and weft are both resist-dyed, it is double ikat."]
] as const;
export default async function Page() {
  const { content } = await getSite(), s = content.story ?? {};
  return (
    <>
      <header className="on-dark relative bg-burgundy text-ivory">
        <Photo src={s.image} alt="" focus="50% 62%" sizes="100vw" priority className="h-[92svh] min-h-[560px]" />
        <div className="absolute inset-0 bg-[linear-gradient(0deg,rgb(42_7_18/0.8),transparent_60%)]" />
        <h1 className="wrap display absolute inset-x-0 bottom-0 pb-12">Woven in Tradition. <span className="block">Designed for Tomorrow.</span></h1>
      </header>
      <section className="wrap sec"><p className="h2 max-w-[24em]">{s.text}</p></section>
      <SixYards />
      <section className="on-dark sec bg-burgundy text-ivory">
        <div className="wrap grid gap-12 md:grid-cols-12">
          <div className="md:col-span-5"><Photo src={photoOf("1714245145426-c8565109aa34")} alt="Handloom weaving in progress" sizes="(min-width:768px) 40vw, 92vw" className="aspect-[4/5] md:sticky md:top-28" imgClass="saturate-[0.75]" /></div>
          <div className="md:col-span-6 md:col-start-7"><h2 className="h1">Four towns, four answers to one loom</h2><dl className="mt-12 grid gap-10">{TOWNS.map(([t, d]) => <div key={t} className="border-t border-ivory/25 pt-6"><dt className="h2">{t}</dt><dd className="mt-3 max-w-[50ch] text-ivory/80">{d}</dd></div>)}</dl></div>
        </div>
      </section>
      <Weaving />
      <section className="wrap sec grid items-center gap-12 md:grid-cols-2"><Photo src={photoOf("1588140686379-1b76a52103dc")} alt="Folded silks showing their woven zari borders" sizes="(min-width:768px) 48vw, 92vw" className="aspect-[4/3]" /><div><h2 className="h1">Made to be handed down</h2><p className="lead mt-6 max-w-[40ch] text-soft">Folded in muslin, aired now and then, and kept from damp, a silk saree will outlast the person who bought it.</p><div className="mt-8 flex flex-wrap gap-x-9 gap-y-3"><Link href="/collections" className="btn">See the collections</Link><Link href="/care" className="lnk self-center">How to care for silk</Link></div></div></section>
    </>
  );
}
