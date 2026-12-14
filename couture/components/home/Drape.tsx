"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { photoOf } from "@/lib/format";
import { use3D, useOnScreen } from "@/lib/hooks";
import type { Dye, Live } from "../three/SilkInstallation";
import { Photo } from "../ui/Photo";

const SilkInstallation = dynamic(() => import("../three/SilkInstallation"), { ssr: false });
const DYES: (Dye & { name: string })[] = [
  { name: "Crimson", silk: "#a30f2c", shot: "#ff7a5c", edge: "#5b0f26" },
  { name: "Emerald", silk: "#0f5f4a", shot: "#9fc24f", edge: "#8e0f2b" },
  { name: "Midnight", silk: "#1f338c", shot: "#b062c4", edge: "#8e0f2b" },
  { name: "Marigold", silk: "#d9861a", shot: "#ffe08a", edge: "#8e0f2b" }
];
const LEFT = ["1570212773364-e30cd076539e", "1727430228383-aa1fb59db8bf", "1769275061202-cf3ef67d7279", "1678705730064-a7ecbab4b3fb"];
const RIGHT = ["1677691256999-45d69a11b197", "1770838447151-05a876cdee3d", "1641699862936-be9f49b1c38d", "1681220430066-75a6620c3a11"];

const Column = ({ ids, t }: { ids: string[]; t: string }) => (
  <div aria-hidden className="relative h-[clamp(460px,44vw,680px)] overflow-hidden [mask-image:linear-gradient(transparent,#000_12%,#000_88%,transparent)] max-md:hidden">
    <div className="run-y" style={{ "--t": t } as React.CSSProperties}>{[...ids, ...ids].map((id, i) => <Photo key={i} src={photoOf(id)} alt="" focus="50% 35%" sizes="18vw" className="mb-5 aspect-[4/5]" />)}</div>
  </div>
);

/** Live silk in the middle of the page: it answers the pointer, turns when dragged and can be dyed. Photographs drift past on either side. */
export function Drape() {
  const box = useRef<HTMLElement>(null), live = useRef<Live>({ p: 0.09, yaw: 0, pitch: 0, near: false }), grab = useRef<{ x: number; y: number } | null>(null);
  const mode = use3D(), near = useOnScreen(box, "200px");
  const [scrolled, setScrolled] = useState(false), [started, setStarted] = useState(false), [dye, setDye] = useState(0), [turn, setTurn] = useState("");
  useEffect(() => {
    const on = () => scrollY > 8 && setScrolled(true);
    on();
    addEventListener("scroll", on, { passive: true });
    return () => removeEventListener("scroll", on);
  }, []);
  if (near && scrolled && !started) setStarted(true);
  return (
    <section id="muse" ref={box} className="sec overflow-x-clip pt-0" aria-labelledby="drape">
      <div className="wrap grid items-center gap-[clamp(16px,2.2vw,36px)] md:grid-cols-[minmax(0,1fr)_minmax(0,3.6fr)_minmax(0,1fr)]">
        <Column ids={LEFT} t="44s" />
        <div className="text-center">
          <h2 id="drape" className="h1">Feel the <span className="dip">drape</span></h2>
          <div className="relative mt-7 aspect-[16/10] cursor-grab touch-pan-y overflow-hidden rounded-[28px] bg-[radial-gradient(70%_80%_at_50%_30%,#fff,#dde3f0)] shadow-[0_30px_60px_-34px_rgb(29_27_32/0.5)] select-none active:cursor-grabbing max-md:aspect-square"
            onPointerDown={(e) => {
              if (mode !== "full" && mode !== "still") return;
              grab.current = { x: e.clientX, y: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const g = grab.current, l = live.current;
              if (!g) return;
              l.yaw = Math.min(1.25, Math.max(-1.25, l.yaw + (e.clientX - g.x) * 0.006));
              if (e.pointerType === "mouse") l.pitch = Math.min(0.5, Math.max(-0.5, l.pitch + (e.clientY - g.y) * 0.004));
              if (mode === "still") setTurn(l.yaw.toFixed(2));
              grab.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerUp={() => (grab.current = null)} onPointerCancel={() => (grab.current = null)}>
            {mode === "none"
              ? <Photo src={photoOf("1588140686379-1b76a52103dc")} alt="Folded silks showing their woven zari borders" sizes="(min-width:768px) 60vw, 92vw" className="h-full" />
              : started && mode && <SilkInstallation live={live} dye={DYES[dye]} still={mode === "still"} stage={1} turn={turn} />}
          </div>
          {mode !== "none" && (
            <fieldset className="mt-5 flex flex-wrap items-center justify-center gap-1">
              <legend className="sr-only">Colour of the silk</legend>
              {DYES.map((d, i) => (
                <label key={d.name} className="grid size-11 place-items-center">
                  <input type="radio" name="dye" className="peer sr-only" checked={dye === i} onChange={() => setDye(i)} aria-label={d.name} />
                  <span className="size-7 rounded-full outline-offset-3 outline-ink transition-transform peer-checked:scale-110 peer-checked:outline-2 peer-focus-visible:outline-2" style={{ background: `linear-gradient(135deg, ${d.shot}, ${d.silk} 55%)` }} />
                </label>
              ))}
              <span className="ml-3 text-soft">Drag to turn the cloth</span>
            </fieldset>
          )}
          <Link href="/shop" className="btn mt-5">Shop the collection</Link>
        </div>
        <Column ids={RIGHT} t="56s" />
      </div>
    </section>
  );
}
