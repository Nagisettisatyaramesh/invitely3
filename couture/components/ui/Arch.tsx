/* A pointed Mughal arch, drawn once in a 100 × 150 box: the window is cut with it and the gold line follows it. */
const ARCH = "M0,150 V44 C0,27 17,25 31,17 C41,11.5 47,6 50,0 C53,6 59,11.5 69,17 C83,25 100,27 100,44 V150 Z";

export const Arch = ({ children }: { children: React.ReactNode }) => (
  <span className="relative block aspect-[2/3]">
    <svg viewBox="0 0 100 150" className="absolute inset-0 size-full overflow-visible" fill="none" aria-hidden>
      <path d={ARCH} className="stroke-gold transition-[stroke] duration-500 group-hover:stroke-crimson" strokeWidth="1.1" />
    </svg>
    <span className="absolute inset-[4.5%] block" style={{ clipPath: "url(#arch)" }}>{children}</span>
  </span>
);
/** Goes once on any page that uses <Arch>. */
export const ArchDefs = () => <svg width="0" height="0" className="absolute" aria-hidden><clipPath id="arch" clipPathUnits="objectBoundingBox"><path transform="scale(0.01 0.0066667)" d={ARCH} /></clipPath></svg>;
