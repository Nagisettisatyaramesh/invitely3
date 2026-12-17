"use client";
import Link from "next/link";
import { useState } from "react";
import { cx } from "@/lib/format";

/** The house notice board: one running line along the foot of the window, with a pause button. */
export function Ticker({ items }: { items: [string, string, string][] }) {
  const [paused, set] = useState(false);
  const row = (copy: boolean) => (
    <ul className="flex shrink-0" aria-hidden={copy || undefined}>
      {items.map(([k, t, href]) => <li key={k} className="whitespace-nowrap"><Link href={href} tabIndex={copy ? -1 : undefined} className="flex h-9 items-center gap-2 pr-8 text-[0.85rem] hover:underline"><span aria-hidden className="text-gold">✦</span><b className="font-bold tracking-[0.06em] text-gold uppercase">{k}</b><span className="text-white/90">{t}</span></Link></li>)}
    </ul>
  );
  return (
    <aside aria-label="Around the house" className={cx("on-dark no-print fixed inset-x-0 bottom-0 z-30 flex overflow-hidden bg-burgundy text-white", paused && "paused")}>
      <div className="hold min-w-0 flex-1 overflow-hidden"><div className="run flex w-max" style={{ "--t": "70s" } as React.CSSProperties}>{row(false)}{row(true)}</div></div>
      <button onClick={() => set(!paused)} aria-pressed={paused} aria-label={paused ? "Play the moving line" : "Pause the moving line"} className="grid h-9 w-11 shrink-0 place-items-center bg-burgundy shadow-[-12px_0_14px_var(--color-burgundy)] motion-reduce:hidden">
        <svg viewBox="0 0 12 12" className="size-3" fill="currentColor" aria-hidden>{paused ? <path d="M2 1v10l9-5z" /> : <path d="M2 1h3v10H2zM7 1h3v10H7z" />}</svg>
      </button>
    </aside>
  );
}
