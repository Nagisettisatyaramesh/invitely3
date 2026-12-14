import type { Product } from "./types";

/**
 * Studio artwork made from a saree's own photograph, so what is shown is always the piece being sold:
 *   cut    the model on a transparent ground     hang   the cloth folded over a hanger     cloth  a flat piece of it
 * `box` is where the cut-out sits in the original photograph (left, top, width, height in percent), so marked points still line up.
 * A saree added in the back office joins in when one of its photographs is labelled "Cutout" or "Cloth".
 */
type Art = { box: [number, number, number, number]; ar: number; cloth?: true; full?: true };
const ART: Record<string, Art> = {
  "1609748340041": { box: [26.13, 6.48, 55.4, 93.19], ar: 0.419, cloth: true, full: true },
  "1610030469668": { box: [31.33, 9.96, 39.27, 88.22], ar: 0.297, cloth: true, full: true },
  "1610030469983": { box: [29.2, 16.84, 46.8, 81.38], ar: 0.383, cloth: true, full: true },
  "1610189012906": { box: [9.2, 3.92, 58.8, 96.08], ar: 0.922, cloth: true },
  "1610189013429": { box: [12.8, 6.76, 81.27, 93.24], ar: 0.581, cloth: true },
  "1610189026205": { box: [3.93, 19.87, 92.27, 77.73], ar: 0.791, cloth: true },
  "1617627143750": { box: [26.87, 16.27, 66.33, 83.73], ar: 0.528 },
  "1618901185975": { box: [29.2, 18.0, 39.67, 77.1], ar: 0.772, cloth: true, full: true },
  "1619516388835": { box: [22.93, 23.69, 54.2, 76.31], ar: 0.474, cloth: true },
  "1641699862936": { box: [19.67, 8.4, 57.47, 91.6], ar: 0.418, cloth: true },
  "1673413349218": { box: [11.6, 8.62, 75.73, 91.38], ar: 0.553 },
  "1678705730064": { box: [19.87, 8.14, 57.73, 91.86], ar: 0.419, cloth: true },
  "1679006831648": { box: [1.2, 8.58, 98.8, 91.42], ar: 0.721, cloth: true },
  "1681220430066": { box: [21.87, 28.89, 57.07, 71.11], ar: 0.535 },
  "1692992193981": { box: [21.47, 2.53, 59.87, 97.47], ar: 0.409, cloth: true, full: true },
  "1705164454907": { box: [36.73, 9.37, 42.6, 85.67], ar: 0.421, cloth: true, full: true },
  "1727430228383": { box: [23.93, 28.13, 66.27, 67.51], ar: 0.654, cloth: true },
  "1769275061202": { box: [33.33, 29.6, 55.0, 70.4], ar: 0.521, cloth: true, full: true },
  "1770838447151": { box: [12.53, 19.38, 83.47, 80.62], ar: 0.69, cloth: true }
};
const idOf = (url?: string) => url?.match(/photo-(\d+)/)?.[1] ?? "";
const labelled = (p: Product, re: RegExp) => p.photos.find((f) => f.label && re.test(f.label))?.url;

export type Cut = { src: string; ar: number; box?: Art["box"]; full: boolean };
export function cutOf(p: Product): Cut | null {
  const own = labelled(p, /cut-?\s?out/i);
  if (own) return { src: own, ar: 0.42, full: true };
  const id = idOf(p.photos[0]?.url), a = ART[id];
  return a ? { src: `/studio/look/${id}.webp`, ar: a.ar, box: a.box, full: Boolean(a.full) } : null;
}
export function clothOf(p: Product): { flat: string; hang: string; baked: boolean } | null {
  const own = labelled(p, /cloth|fabric|pallu/i);
  if (own) return { flat: own, hang: own, baked: false };
  const id = idOf(p.photos[0]?.url);
  return ART[id]?.cloth ? { flat: `/studio/swatch/${id}.webp`, hang: `/studio/rail/${id}.webp`, baked: true } : null;
}

/** The card colour for a saree: its own catalogue colour, pushed to poster strength, with ink that stays readable on it. */
export function poster(hue: string | null): { bg: string; ink: string } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt((hue ?? "#8e0f2b").slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  if (s < 0.14 && l < 0.3) return { bg: "linear-gradient(165deg,#3a3744,#121016)", ink: "#f3b43c" };
  if (l > 0.66) return { bg: `linear-gradient(165deg,hsl(${h} 78% 78%),hsl(${h} 62% 60%))`, ink: "#2a0712" };
  const bright = h > 28 && h < 70, L = bright ? 52 : 38;
  return { bg: `linear-gradient(165deg,hsl(${h} 82% ${L + 8}%),hsl(${h} 86% ${L - 6}%))`, ink: bright ? "#2a0712" : "#fff" };
}
