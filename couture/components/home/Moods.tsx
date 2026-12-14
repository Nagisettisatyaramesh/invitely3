import Link from "next/link";
import { photoOf } from "@/lib/format";
import { Photo } from "../ui/Photo";

const MOODS = [
  ["Wedding", "Wedding", "1570212773364-e30cd076539e", "50% 30%"],
  ["Bridal", "Bridal", "1600312914724-0c318dd0eb29", "50% 35%"],
  ["Reception", "Reception", "1677691256999-45d69a11b197", "50% 30%"],
  ["Festive", "Festive", "1727430228383-aa1fb59db8bf", "60% 60%"],
  ["Party", "Party wear", "1679006831648-7c9ea12e5807", "50% 30%"],
  ["Everyday", "Everyday", "1641699862936-be9f49b1c38d", "50% 30%"]
] as const;

/** Shop by occasion, through six temple arches. */
export function Moods() {
  return (
    <section className="sec pb-0" aria-labelledby="moods">
      <div className="wrap">
        <h2 id="moods" className="h1">Six moods. <span className="dip">Timeless drapes.</span></h2>
        <ul className="mt-[clamp(32px,4vw,64px)] grid grid-cols-3 gap-x-4 gap-y-8 md:grid-cols-6 md:gap-x-[clamp(16px,2.4vw,44px)]">
          {MOODS.map(([o, label, id, f], i) => (
            <li key={o} data-rv="" style={{ "--d": `${i * 0.07}s` } as React.CSSProperties}>
              <Link href={`/shop?occasion=${o}`} className="group block text-center">
                <span className="block rounded-t-full rounded-b-[18px] p-1.5 shadow-[inset_0_0_0_1.5px_rgb(243_180_60/0.9)] transition-[translate,box-shadow] duration-500 ease-silk group-hover:-translate-y-2 group-hover:shadow-[inset_0_0_0_2.5px_var(--color-crimson)]">
                  <Photo src={photoOf(id)} alt="" focus={f} sizes="(min-width:768px) 15vw, 30vw" zoom className="aspect-[3/4.3] !rounded-t-full !rounded-b-[14px]" />
                </span>
                <span className="h3 mt-4 block group-hover:text-rose-ink">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
