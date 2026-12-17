import { cx } from "@/lib/format";
import { Pic } from "./Pic";

/** Art-directed photograph: fills its (sized) parent, with separate desktop and phone focal points. */
export function Photo({ src, alt, focus = "50% 40%", focusMobile, sizes, priority, zoom, className, imgClass }: {
  src: string | null | undefined; alt: string; focus?: string | null; focusMobile?: string | null; sizes: string; priority?: boolean; zoom?: boolean; className?: string; imgClass?: string;
}) {
  return (
    <div className={cx("ph", sizes === "100vw" && "ph-full", zoom && "ph-zoom", className)}>
      {src ? (
        <Pic src={src} alt={alt} fill sizes={sizes} quality={86} priority={priority} className={cx("[object-position:var(--fm)] md:[object-position:var(--fd)]", imgClass)}
          style={{ "--fd": focus ?? "50% 40%", "--fm": focusMobile ?? focus ?? "50% 40%" } as React.CSSProperties} />
      ) : (
        <div className="absolute inset-0 grid place-items-center bg-[#e6e9f2] p-6 text-center text-soft small">Photograph coming soon</div>
      )}
    </div>
  );
}
