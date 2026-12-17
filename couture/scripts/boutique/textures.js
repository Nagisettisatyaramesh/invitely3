// Woven patterns, drawn rather than photographed. Each is painted twice: once in colour, once as a map of where the zari is.
import * as THREE from "three";
export const rand = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

function drop(c, s) {
  c.beginPath(); c.moveTo(0, -s);
  c.bezierCurveTo(s * 0.12, -s * 0.5, s * 0.78, -s * 0.25, s * 0.66, s * 0.38);
  c.bezierCurveTo(s * 0.55, s * 0.95, -s * 0.5, s * 0.95, -s * 0.6, s * 0.36);
  c.bezierCurveTo(-s * 0.68, -s * 0.1, -s * 0.2, -s * 0.35, -s * 0.42, -s * 0.72);
  c.bezierCurveTo(-s * 0.46, -s * 0.92, -s * 0.2, -s * 1.08, 0, -s); c.closePath();
}
export function paisley(c, x, y, s, gold, ground, flip = 1, turn = 0) {
  c.save(); c.translate(x, y); c.rotate(turn); c.scale(flip, 1);
  c.fillStyle = gold; drop(c, s); c.fill();
  c.fillStyle = ground; c.save(); c.translate(0, s * 0.06); drop(c, s * 0.84); c.fill(); c.restore();
  c.fillStyle = gold;
  for (let i = 0; i < 15; i++) { const a = (i / 15) * Math.PI * 2; c.beginPath(); c.arc(Math.cos(a) * s * 0.44 + s * 0.02, Math.sin(a) * s * 0.42 + s * 0.28, s * 0.052, 0, 7); c.fill(); }
  c.save(); c.translate(0, s * 0.2); drop(c, s * 0.46); c.fill(); c.fillStyle = ground; c.translate(0, s * 0.05); drop(c, s * 0.33); c.fill(); c.restore();
  flower(c, s * 0.02, s * 0.32, s * 0.17, gold); c.restore();
}
export function flower(c, x, y, s, gold, n = 8) {
  c.fillStyle = gold;
  for (let i = 0; i < n; i++) { c.save(); c.translate(x, y); c.rotate((i / n) * Math.PI * 2); c.beginPath(); c.ellipse(0, -s * 0.62, s * 0.2, s * 0.4, 0, 0, 7); c.fill(); c.restore(); }
  c.beginPath(); c.arc(x, y, s * 0.2, 0, 7); c.fill();
}
function butta(c, x, y, s, gold) {
  flower(c, x, y - s * 0.2, s * 0.62, gold, 7); c.fillRect(x - s * 0.05, y, s * 0.1, s * 0.75);
  for (const k of [-1, 1]) { c.beginPath(); c.ellipse(x + k * s * 0.24, y + s * 0.42, s * 0.11, s * 0.28, k * 0.75, 0, 7); c.fill(); }
}
/** a border running down one edge: lines, a vine of flowers, a temple edge */
function border(c, x, w, h, gold, ground, side) {
  c.save(); c.translate(x, 0); c.scale(side, 1);
  c.fillStyle = gold; c.fillRect(0, 0, w, h); c.fillStyle = ground;
  for (const [a, b] of [[0.05, 0.03], [0.12, 0.015], [0.2, 0.52], [0.78, 0.015], [0.84, 0.03]]) c.fillRect(w * a, 0, w * b, h);
  const n = Math.round(h / (w * 0.62)), st = h / n;
  for (let i = 0; i < n; i++) {
    const y = (i + 0.5) * st; flower(c, w * 0.46, y, w * 0.25, gold, 8); c.strokeStyle = gold; c.lineWidth = w * 0.025;
    c.beginPath(); c.moveTo(w * 0.24, y - st / 2); c.quadraticCurveTo(w * 0.8, y - st * 0.5, w * 0.67, y); c.quadraticCurveTo(w * 0.8, y + st * 0.5, w * 0.24, y + st / 2); c.stroke();
  }
  c.fillStyle = gold; const m = Math.round(h / (w * 0.16)), q = h / m;
  for (let i = 0; i < m; i++) { c.beginPath(); c.moveTo(w, i * q); c.lineTo(w * 1.17, (i + 0.5) * q); c.lineTo(w, (i + 1) * q); c.fill(); }
  c.restore();
}
function silk(c, w, h, o, gold, ground) {
  c.fillStyle = ground; c.fillRect(0, 0, w, h);
  const bw = w * 0.11, top = h * 0.8, p = h - top;
  if (o.kind === "stripe") for (let i = 0; i < 26; i++) { c.fillStyle = gold; c.fillRect(bw + (w - 2 * bw) * (i / 26), 0, w * 0.0035, h); }
  if (o.kind === "check") { c.fillStyle = gold; const s = w / 11; for (let x = bw; x < w - bw; x += s) c.fillRect(x, 0, w * 0.004, h); for (let y = 0; y < h; y += s) c.fillRect(0, y, w, w * 0.004); }
  const s = w * (o.butta ?? 0.045), gx = (w - 2 * bw) / (o.cols ?? 5), gy = gx * 1.05;
  for (let r = 0, y = gy / 2; y < top; y += gy, r++) for (let x = bw + (r % 2 ? gx : gx / 2); x < w - bw - gx * 0.3; x += gx) butta(c, x, y, s, gold);
  c.fillStyle = gold; c.fillRect(0, top, w, p); c.fillStyle = ground;
  for (const [a, b] of [[0.04, 0.03], [0.1, 0.12], [0.26, 0.5], [0.8, 0.04], [0.88, 0.02]]) c.fillRect(0, top + p * a, w, p * b);
  for (let i = 0; i < 22; i++) flower(c, (i + 0.5) * (w / 22), top + p * 0.16, p * 0.05, gold, 6);
  const n = Math.max(3, Math.round(w / (p * 0.4)));
  for (let i = 0; i < n; i++) paisley(c, (i + 0.5) * (w / n), top + p * 0.5, p * 0.2, gold, ground, i % 2 ? 1 : -1);
  border(c, 0, bw, h, gold, ground, 1); border(c, w, bw, h, gold, ground, -1);
}
const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.anisotropy = 16; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
/** { map, zari } for any painter(c, w, h, gold, ground) */
export function weave(w, h, paint, colour, gold = "#d9a441") {
  const a = canvas(w, h), b = canvas(w, h);
  paint(a.getContext("2d"), w, h, gold, colour); paint(b.getContext("2d"), w, h, "rgb(0,92,200)", "rgb(0,122,0)");
  const c = a.getContext("2d"); c.globalAlpha = 0.05;
  for (let y = 0; y < h; y += 2) { c.fillStyle = y % 4 ? "#000" : "#fff"; c.fillRect(0, y, w, 1); }
  return { map: tex(a, true), zari: tex(b) };
}
export const saree = (colour, o = {}) => weave(1024, 2560, (c, w, h, g, b) => silk(c, w, h, o, g, b), colour);
export const silkMaterial = ({ map, zari }, o = {}) => new THREE.MeshPhysicalMaterial({ map, metalnessMap: zari, roughnessMap: zari, metalness: 1, roughness: 1, side: THREE.DoubleSide, sheen: 0.5, sheenRoughness: 0.35, sheenColor: new THREE.Color("#ffd9b0"), ...o });

export function wood(base = "#5a2c17", dark = "#2d1208", seed = 3) {
  const w = 512, h = 1024, a = canvas(w, h), c = a.getContext("2d"), r = rand(seed); c.fillStyle = base; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 620; i++) {
    c.strokeStyle = r() > 0.35 ? dark : "#8a4d28"; c.globalAlpha = 0.04 + r() * 0.13; c.lineWidth = 0.6 + r() * 2.2;
    const x = r() * w, k = (r() - 0.5) * 34; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + k, h * 0.3, x - k, h * 0.6, x + k * 0.4, h); c.stroke();
  }
  return tex(a, true);
}
export function stone() {
  const w = 1024, a = canvas(w, w), c = a.getContext("2d"), r = rand(8); c.fillStyle = "#c9ad88"; c.fillRect(0, 0, w, w);
  for (let i = 0; i < 2600; i++) { c.globalAlpha = 0.035; c.fillStyle = r() > 0.5 ? "#fff0d8" : "#7a5a3c"; c.beginPath(); c.ellipse(r() * w, r() * w, 8 + r() * 70, 3 + r() * 18, r() * 3, 0, 7); c.fill(); }
  c.globalAlpha = 0.5; c.fillStyle = "#8e7253"; c.fillRect(0, 0, w, 3); c.fillRect(0, 0, 3, w); return tex(a, true);
}
export function rug() {
  const W = 1536, H = 1024, g = "#b98a52", b = "#57111f", a = canvas(W, H), c = a.getContext("2d"); c.fillStyle = b; c.fillRect(0, 0, W, H);
  for (const [i, f] of [[18, g], [26, b], [110, g], [116, "#2a0a12"], [180, g], [186, b]]) { c.fillStyle = f; c.fillRect(i, i, W - 2 * i, H - 2 * i); }
  for (let x = 76; x < W; x += 92) { flower(c, x, 68, 30, g); flower(c, x, H - 68, 30, g); }
  for (let y = 160; y < H - 120; y += 92) { flower(c, 68, y, 30, g); flower(c, W - 68, y, 30, g); }
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) paisley(c, 290 + x * 136, 300 + y * 142, 46, g, b, x % 2 ? 1 : -1);
  for (let x = 152; x < W - 120; x += 46) { flower(c, x, 148, 15, g, 6); flower(c, x, H - 148, 15, g, 6); }
  return tex(a, true);
}
export function folds() {
  const a = canvas(256, 64), c = a.getContext("2d"), g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, "#fff"); g.addColorStop(0.8, "#d8d8d8"); g.addColorStop(1, "#8a8a8a"); c.fillStyle = g; c.fillRect(0, 0, 256, 64);
  for (const y of [13, 27, 40, 52]) { c.fillStyle = "rgba(0,0,0,.5)"; c.fillRect(0, y, 256, 2.5); c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(0, y + 3, 256, 1.5); }
  return tex(a, true);
}
