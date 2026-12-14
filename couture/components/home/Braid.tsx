"use client";
import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { cx, inr } from "@/lib/format";
import { useOnScreen, useReducedMotion } from "@/lib/hooks";
import { useShop } from "@/lib/shop";
import { clothOf } from "@/lib/studio";
import type { Product } from "@/lib/types";
import { CheckIcon, CloseIcon } from "../ui/icons";
import { Pic } from "../ui/Pic";

const TAU = Math.PI * 2;
type Strand = { img: HTMLCanvasElement | null; grow: number; want: number };

/**
 * Choose three sarees and watch their own cloth plait together. Drawn as narrow slices on a plain 2D canvas:
 * each strand follows a wave a third of a turn behind the last, and slices are painted back to front.
 */
export function Braid({ sarees }: { sarees: Product[] }) {
  const shop = useShop(), all = sarees.filter((p) => p.stock > 0 && clothOf(p)).slice(0, 9);
  const [ids, set] = useState<(number | null)[]>([null, null, null]), [busy, setBusy] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), seen = useOnScreen(box, "100px"), reduced = useReducedMotion();
  const strands = useRef<Strand[]>([0, 1, 2].map(() => ({ img: null, grow: 0, want: 0 }))), plait = useRef(0), imgs = useRef(new Map<number, HTMLCanvasElement>());
  const got = ids.map((id) => all.find((p) => p.id === id)), chosen = got.filter((p): p is Product => Boolean(p)), total = chosen.reduce((s, p) => s + p.price, 0), full = chosen.length === 3;

  useEffect(() => {
    strands.current.forEach((s, i) => {
      const p = sarees.find((x) => x.id === ids[i]);
      s.want = p ? 1 : 0;
      if (!p) return;
      let im = imgs.current.get(p.id);
      if (!im) {
        // kept at about the size it is drawn, so fine zari stays smooth instead of shimmering
        const small = (im = document.createElement("canvas")), pic = new Image();
        small.width = 0;
        pic.onload = () => {
          small.width = 150;
          small.height = 300;
          const k = small.getContext("2d")!;
          k.imageSmoothingQuality = "high";
          k.drawImage(pic, 0, 0, 150, 300);
        };
        pic.src = clothOf(p)!.flat;
        imgs.current.set(p.id, small);
      }
      if (s.img === im) return;
      s.img = im;
      s.grow = 0;
    });
  }, [ids, sarees]);

  useEffect(() => {
    const c = cv.current, g = c?.getContext("2d");
    if (!seen || !c || !g) return;
    let raf = 0, last = performance.now(), t = last / 1000;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000), w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio, 1.5);
      last = now;
      if (!reduced) t += dt;
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      const S = strands.current, k = reduced ? 1 : 1 - Math.exp(-2.2 * dt), tied = S.every((s) => s.want) ? 1 : 0;
      plait.current += (tied - plait.current) * k;
      for (const s of S) s.grow += (s.want - s.grow) * k;
      const q = plait.current, wave = Math.max(300, w / 3.2), amp = h * (0.2 + 0.04 * q), thick = h * (0.3 - 0.03 * q), step = w < 700 ? 2 : 3;
      for (let x = 0; x < w + step; x += step) {
        const parts = S.map((s, i) => {
          const a = (x / wave) * TAU * (0.45 + 0.55 * q) + (i * TAU) / 3 - t * 0.35 * (1 - 0.35 * q);
          return { s, i, z: Math.sin(2 * a), y: h / 2 + Math.sin(a) * amp + (i - 1) * h * 0.16 * (1 - q), turn: Math.cos(a) };
        }).sort((a, b) => a.z - b.z);
        for (const { s, i, y, turn, z } of parts) {
          const reach = s.grow * (w * 1.15), im = s.img;
          if (!im?.width || x > reach) {
            g.fillStyle = "rgb(29 27 32 / 0.42)";
            g.fillRect(x, y, step, 1.2);
            continue;
          }
          const taper = Math.min(1, (reach - x) / 190), th = thick * (0.42 + 0.58 * Math.abs(turn)) * (0.12 + 0.88 * taper ** 0.7);
          // the cloth is read back and forth along its length, so it never shows a seam
          const len = im.height - 3, u = (x * 0.6 + i * 90) % (len * 2), sy = u > len ? len * 2 - u : u;
          g.save();
          g.translate(x, y);
          g.transform(0, 1, 1, 0, 0, 0);
          g.drawImage(im, 0, sy, im.width, 2, -th / 2, 0, th, step + 0.7);
          g.restore();
          const lit = turn * 0.2 + z * 0.16;
          g.fillStyle = lit > 0 ? `rgb(255 246 226 / ${lit * 0.7})` : `rgb(24 4 12 / ${-lit * 1.5})`;
          g.fillRect(x, y - th / 2, step + 0.7, th);
          g.fillStyle = "rgb(24 4 12 / 0.18)";
          g.fillRect(x, y + th / 2 - 2, step + 0.7, 2);
        }
      }
      const moving = Math.abs(tied - q) > 0.002 || S.some((s) => Math.abs(s.want - s.grow) > 0.002 || (s.img && !s.img.width));
      if (!reduced || moving) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced, ids]);

  if (all.length < 3) return null;
  const toggle = (id: number) => {
    const at = ids.indexOf(id), free = ids.indexOf(null);
    if (at >= 0) set(ids.map((x) => (x === id ? null : x)));
    else if (free >= 0) set(ids.map((x, i) => (i === free ? id : x)));
    else shop.say("Three silks make a plait. Take one out to try another.");
  };
  const addAll = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const now = await call<Product[]>("GET", `/shop/lines?ids=${chosen.map((p) => p.id).join(",")}`), gone = now.filter((p) => p.stock < 1), n = shop.addAll(now);
      if (gone.length) shop.say(`Just sold out: ${gone.map((p) => p.name).join(", ")}.`);
      else if (!n) shop.say("Every available piece of these is already in your bag.");
    } catch {
      shop.say("We couldn't reach the boutique. Please try again.", { label: "Try again", run: addAll });
    }
    setBusy(false);
  };
  return (
    <section id="weave" className="sec overflow-x-clip pt-0" aria-labelledby="braid-t">
      <div className="wrap text-center"><h2 id="braid-t" className="h1">Three silks, <span className="dip">one weave.</span></h2><p className="mx-auto mt-3 max-w-[46ch] text-soft">Choose three sarees and see their cloth together, for a trousseau, a family or a year of occasions.</p></div>
      <div ref={box} className="mt-4 h-[clamp(220px,24vw,340px)]"><canvas ref={cv} className="size-full" role="img" aria-label={chosen.length ? `Plaited from ${chosen.map((p) => p.name).join(", ")}` : "Three loose threads, waiting for silk"} /></div>
      <div className="wrap mt-4 grid items-center gap-8 md:grid-cols-[1fr_auto_1fr]">
        <ol className="grid gap-px overflow-hidden rounded-[18px] bg-line max-md:order-2" aria-live="polite">
          {got.map((p, i) => <li key={i} className="flex min-h-12 items-center justify-between gap-4 bg-white px-5">{p ? <><span>{p.name}</span><button className="-mr-3 grid size-11 place-items-center" onClick={() => toggle(p.id)} aria-label={`Take out ${p.name}`}><CloseIcon className="size-4" /></button></> : <span className="text-soft">A thread, waiting</span>}</li>)}
        </ol>
        <ul className="mx-auto flex max-w-[380px] flex-wrap justify-center gap-3" aria-label="Choose a silk">
          {all.map((p) => {
            const on = ids.includes(p.id);
            return (
              <li key={p.id}>
                <button onClick={() => toggle(p.id)} aria-pressed={on} aria-label={p.name} title={p.name} className={cx("relative block size-14 overflow-hidden rounded-full transition-[scale,box-shadow] duration-300 ease-silk hover:scale-110", on ? "shadow-[0_0_0_3px_#fff,0_0_0_6px_var(--color-crimson)]" : "shadow-[0_0_0_3px_#fff,0_6px_14px_rgb(29_27_32/0.28)]")}>
                  <Pic src={clothOf(p)!.flat} alt="" fill sizes="56px" className="object-cover" />
                  {on && <span className="absolute inset-0 grid place-items-center bg-night/45 text-white"><CheckIcon /></span>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="max-md:order-3 max-md:text-center md:text-right"><p className="text-soft">{full ? "All three" : chosen.length ? `${chosen.length} of 3 chosen` : "Choose a silk to begin"}</p><p className="h2 num">{inr(total)}</p><button className="btn mt-3" disabled={!full} aria-busy={busy} onClick={addAll}>{busy ? "Adding" : "Add all three to bag"}</button></div>
      </div>
    </section>
  );
}
