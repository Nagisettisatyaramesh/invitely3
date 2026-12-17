"use client";
import Image, { type ImageProps } from "next/image";

/** Unsplash already resizes and converts at its edge; our own uploads go through Next's optimiser. */
const unsplash = ({ src, width, quality }: { src: string; width: number; quality?: number }) => `${src.split("?")[0]}?auto=format&fit=max&w=${width}&q=${quality ?? 86}`;

export function Pic(p: Omit<ImageProps, "loader" | "src"> & { src: string }) {
  return <Image quality={86} {...p} alt={p.alt} loader={p.src.startsWith("https://images.unsplash.com/") ? unsplash : undefined} />;
}
