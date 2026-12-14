"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/lib/format";
import { use3D } from "@/lib/hooks";
import type { StudioProduct } from "@/lib/types";
import { Dialog } from "./ui/Dialog";
import { CloseIcon, ExpandIcon, MinusIcon, PlusIcon, ResetIcon } from "./ui/icons";
import { Pic } from "./ui/Pic";

const ModelViewer = dynamic(() => import("./three/ModelViewer"), { ssr: false, loading: () => <div className="skeleton h-full" /> });
const PARTS = [["fabric", "Fabric"], ["border", "Border"], ["pallu", "Pallu"]] as const;
type Part = (typeof PARTS)[number][0];
type Zoom = { k: number; x: number; y: number };
const REST: Zoom = { k: 1, x: 50, y: 50 }, MAX = 6, STEPS = [1, 2, 3.2, 4.6, MAX];
const lim = (n: number, a = 0, b = 100) => Math.min(b, Math.max(a, n));

/** What the catalogue records about the part being looked at. Nothing is shown for details that are not on file. */
const fact = (p: StudioProduct, k: Part) => (k === "fabric" ? [p.fabric, p.weave] : k === "border" ? [p.zari, p.weave] : [p.weave, p.zari]).filter((v): v is string => Boolean(v) && !/^no /i.test(v!)).join(", ");

type Props = { p: StudioProduct; shot?: number; onShot?: (i: number) => void; className?: string; priority?: boolean; mini?: boolean };

/**
 * Inspect one saree. With a real 3D model on file it can be turned and lit; otherwise its own photographs
 * are examined at full resolution. We never show a generic model in place of the real thing.
 */
export function Inspector(props: Props) {
  const [full, setFull] = useState(false);
  return (
    <>
      <Bench {...props} onFull={props.mini ? undefined : () => setFull(true)} paused={full} />
      <Dialog open={full} onClose={() => setFull(false)} label={`${props.p.name}, full screen`} className="fade-in m-0 h-[100dvh] max-h-none w-screen max-w-none bg-[#e6e9f2]">
        <Bench {...props} className="h-full" whole onFull={() => setFull(false)} />
      </Dialog>
    </>
  );
}

function Bench({ p, shot = 0, onShot, className, priority, whole, onFull, paused }: Props & { whole?: boolean; onFull?: () => void; paused?: boolean }) {
  const mode = use3D(), box = useRef<HTMLDivElement>(null), fingers = useRef(new Map<number, { x: number; y: number }>()), from = useRef({ x: 0, y: 0, d: 0, moved: false });
  const [three, setThree] = useState(true), [z, setZ] = useState<Zoom>(REST), [part, setPart] = useState<Part | null>(null), [held, setHeld] = useState(false);
  const src = p.photos[shot]?.url, can3D = Boolean(p.modelUrl) && mode !== "none" && mode !== null, in3D = can3D && three;
  const parts = shot === 0 && p.inspect ? PARTS.filter(([k]) => p.inspect![k]) : [], zoomed = z.k > 1.01;
  const reset = () => { setZ(REST); setPart(null); };
  useEffect(() => { setZ(REST); setPart(null); }, [shot]);

  const go = (k: number, at?: { x: number; y: number }) => (k <= 1.01 ? reset() : setZ((s) => ({ k: Math.min(MAX, k), x: lim(at?.x ?? s.x), y: lim(at?.y ?? s.y) })));
  const step = (d: 1 | -1) => go((d > 0 ? STEPS.find((s) => s > z.k + 0.05) : [...STEPS].reverse().find((s) => s < z.k - 0.05)) ?? (d > 0 ? MAX : 1));
  const point = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }; };

  /** Editors mark points on the whole photograph; find the same spot in the frame the shopper sees, and bring it to the middle. */
  const focusOn = (k: Part) => {
    const r = box.current!.getBoundingClientRect(), im = box.current!.querySelector("img")!, iw = im.naturalWidth || r.width, ih = im.naturalHeight || r.height;
    const fit = whole ? Math.min(r.width / iw, r.height / ih) : Math.max(r.width / iw, r.height / ih), K = 3.6;
    const pos = (v: number, side: number, size: number, anchor: number) => { const at = (((v / 100) * side * fit + ((size - side * fit) * anchor) / 100) / size) * 100; return lim((at * K - 50) / (K - 1)); };
    const [px, py] = p.inspect![k]!;
    setPart(k);
    setZ({ k: K, x: pos(px, iw, r.width, whole ? 50 : parseFloat(p.focus)), y: pos(py, ih, r.height, whole ? 50 : 30) });
  };

  const spread = () => { const [a, b] = [...fingers.current.values()]; return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e: React.PointerEvent) => {
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    from.current = { x: e.clientX, y: e.clientY, d: spread(), moved: fingers.current.size > 1 };
    setHeld(true);
    if (zoomed || fingers.current.size > 1) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const was = fingers.current.get(e.pointerId);
    if (!was) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 6) from.current.moved = true;
    if (fingers.current.size > 1) {
      const d = spread();
      if (from.current.d) setZ((s) => ({ ...s, k: lim(s.k * (d / from.current.d), 1, MAX) }));
      from.current.d = d;
    } else if (zoomed) {
      const r = box.current!.getBoundingClientRect();
      setZ((s) => ({ k: s.k, x: lim(s.x - ((e.clientX - was.x) / r.width / (s.k - 1)) * 100), y: lim(s.y - ((e.clientY - was.y) / r.height / (s.k - 1)) * 100) }));
    }
  };
  const up = (e: React.PointerEvent) => {
    const one = fingers.current.size === 1, dx = e.clientX - from.current.x, dy = e.clientY - from.current.y;
    fingers.current.delete(e.pointerId);
    setHeld(false);
    if (e.type === "pointercancel" || !one) return;
    // a tap steps in or out; a sideways swipe at rest turns to the next photograph
    if (!from.current.moved) zoomed ? reset() : go(2.6, point(e));
    else if (!zoomed && onShot && p.photos.length > 1 && Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) onShot((shot + (dx < 0 ? 1 : -1) + p.photos.length) % p.photos.length);
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const pan = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (e.key === "+" || e.key === "=") step(1);
    else if (e.key === "-") step(-1);
    else if (e.key === "0") reset();
    else if (pan && zoomed) setZ((s) => ({ ...s, x: lim(s.x + pan[0]), y: lim(s.y + pan[1]) }));
    else return;
    e.preventDefault();
  };

  const picture = src && (
    <div ref={box} tabIndex={0} role="group" aria-label={`Photograph of ${p.name}. Plus and minus zoom, arrow keys move.`} onKeyDown={keys}
      className={cx("ph h-full select-none", whole && "bg-transparent!", zoomed ? (held ? "cursor-grabbing touch-none" : "cursor-grab touch-none") : "cursor-zoom-in touch-pan-y")}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (!zoomed && fingers.current.has(e.pointerId)) { fingers.current.delete(e.pointerId); setHeld(false); } }}
      onWheel={whole ? (e) => go(z.k * (e.deltaY < 0 ? 1.18 : 0.85), zoomed ? undefined : point(e)) : undefined}>
      <Pic key={src} src={src} alt={p.photos[shot]?.label ? `${p.name}, ${p.photos[shot].label}` : p.name} fill quality={82} priority={priority} draggable={false} sizes={zoomed ? "300vw" : whole ? "100vw" : "(min-width:768px) 56vw, 100vw"}
        className={cx("fade-in", !held && "transition-transform duration-700 ease-silk", whole && "object-contain!")} style={{ objectPosition: whole ? "50% 50%" : p.focus.split(" ")[0] + " 30%", transform: `scale(${z.k})`, transformOrigin: `${z.x}% ${z.y}%` }} />
    </div>
  );
  const tool = "grid size-11 place-items-center rounded-full bg-cream/92 transition-colors hover:bg-white disabled:opacity-40";
  return (
    <div className={cx("relative overflow-hidden bg-[#e6e9f2]", className)}>
      {in3D ? !paused && <ModelViewer url={p.modelUrl!} name={p.name} fallback={picture} /> : picture}
      {can3D && (
        <div className="absolute top-3 left-3 flex gap-px">
          {([["3D", true], ["Photograph", false]] as const).map(([t, v]) => <button key={t} className={cx("min-h-11 px-4", three === v ? "bg-burgundy text-cream" : "bg-cream/92")} aria-pressed={three === v} onClick={() => setThree(v)}>{t}</button>)}
        </div>
      )}
      <div className="absolute top-3 right-3 grid gap-1.5" role="group" aria-label="Inspection tools">
        {onFull && <button className={tool} onClick={onFull} aria-label={whole ? "Close full screen" : "Full screen"}>{whole ? <CloseIcon /> : <ExpandIcon />}</button>}
        {!in3D && src && (
          <>
            <button className={tool} onClick={() => step(1)} disabled={z.k >= MAX} aria-label="Zoom in"><PlusIcon /></button>
            <button className={tool} onClick={() => step(-1)} disabled={!zoomed} aria-label="Zoom out"><MinusIcon /></button>
            {zoomed && <button className={cx(tool, "fade-in")} onClick={reset} aria-label="Show whole saree"><ResetIcon /></button>}
          </>
        )}
      </div>
      {!in3D && parts.length > 0 && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2">
          <div className="pointer-events-auto flex gap-1.5" role="group" aria-label="Look at">
            {parts.map(([k, label]) => <button key={k} aria-pressed={part === k} className={cx("min-h-11 rounded-full px-4 transition-colors", part === k ? "bg-burgundy text-cream" : "bg-cream/92 hover:bg-white")} onClick={() => (part === k ? reset() : focusOn(k))}>{label}</button>)}
          </div>
          {part && fact(p, part) && <p className="fade-in rounded-full bg-cream/92 px-4 py-2.5" role="status">{fact(p, part)}</p>}
        </div>
      )}
    </div>
  );
}
