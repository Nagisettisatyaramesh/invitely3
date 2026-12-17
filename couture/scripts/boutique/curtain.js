// The opening curtain, and the swag of silk that leads into the page below. Both render on nothing, so the page shows through.
import * as THREE from "three";
import { drape } from "./room.js";
import { flower, paisley, silkMaterial, weave } from "./textures.js";

const RED = "#ab0611", GOLD = "#e0a94a";
const ground = (cols) => (c, w, h, g, b) => {
  c.fillStyle = b; c.fillRect(0, 0, w, h); const s = w / cols;
  for (let r = 0, y = s / 2; y < h; y += s * 0.875, r++) for (let x = r % 2 ? s : s / 2; x < w; x += s) { flower(c, x, y - s * 0.05, s * 0.12, g, 8); c.beginPath(); c.ellipse(x, y + s * 0.09, s * 0.03, s * 0.06, 0, 0, 7); c.fill(); }
};
const pallu = (c, w, h, g, b) => {
  c.fillStyle = b; c.fillRect(0, 0, w, h); c.fillStyle = g; for (const [x, d] of [[0, 0.035], [0.78, 0.02], [0.96, 0.04]]) c.fillRect(w * x, 0, w * d, h);
  const n = 5, s = h / n;
  for (let i = 0; i < n; i++) {
    const y = (i + 0.5) * s; paisley(c, w * 0.4, y, s * 0.4, g, b, 1, -0.08);
    for (const [x, q] of [[0.1, -0.42], [0.69, -0.42], [0.1, 0.08], [0.72, 0.14], [0.14, 0.36], [0.66, 0.4]]) flower(c, w * x, y + q * s, w * 0.055, g);
    c.strokeStyle = g; c.lineWidth = w * 0.007;
    c.beginPath(); c.moveTo(w * 0.07, y - s / 2); c.bezierCurveTo(w * 0.2, y - s * 0.3, w * 0.02, y + s * 0.1, w * 0.12, y + s / 2); c.stroke();
    c.beginPath(); c.moveTo(w * 0.75, y - s / 2); c.bezierCurveTo(w * 0.62, y - s * 0.34, w * 0.8, y + s * 0.2, w * 0.7, y + s / 2); c.stroke();
    for (let k = 0; k < 9; k++) { c.beginPath(); c.arc(w * (0.2 + k * 0.055), y + s / 2 + Math.sin(k) * 4, w * 0.009, 0, 7); c.fill(); }
  }
  for (let i = 0; i < 26; i++) flower(c, w * 0.88, (i + 0.5) * (h / 26), w * 0.062, g, 6);
  const q = h / 70; for (let i = 0; i < 70; i++) { c.beginPath(); c.moveTo(w, i * q); c.lineTo(w * 0.94, (i + 0.5) * q); c.lineTo(w, (i + 1) * q); c.fill(); }
};
/** a border that runs along the cloth, with its edge at the bottom */
const band = (c, w, h, g, b) => {
  c.fillStyle = b; c.fillRect(0, 0, w, h); const m = Math.round(w / (h * 0.36)), s = w / m;
  for (let r = 0; r < 3; r++) for (let i = 0; i < m; i += 2) flower(c, (i + (r % 2) + 0.5) * s, h * (0.07 + r * 0.14), h * 0.022, g);
  c.fillStyle = g; c.fillRect(0, h * 0.5, w, h * 0.47); c.fillStyle = b;
  for (const [a, d] of [[0.52, 0.008], [0.545, 0.05], [0.615, 0.2], [0.835, 0.05], [0.905, 0.008], [0.93, 0.012], [0.97, 0.03]]) c.fillRect(0, h * a, w, h * d);
  const k = Math.round(w / (h * 0.24)), q = w / k;
  for (let i = 0; i < k; i++) {
    const x = (i + 0.5) * q; c.fillStyle = g; c.beginPath(); c.ellipse(x, h * 0.715, q * 0.36, h * 0.082, 0, 0, 7); c.fill(); c.fillStyle = b; c.beginPath(); c.ellipse(x, h * 0.715, q * 0.28, h * 0.064, 0, 0, 7); c.fill();
    flower(c, x, h * 0.715, h * 0.052, g, 8); for (const d of [-1, 1]) { c.beginPath(); c.arc(i * q, h * (0.715 + d * 0.062), h * 0.016, 0, 7); c.fill(); } flower(c, i * q, h * 0.715, h * 0.026, g, 6);
  }
  const t = Math.round(w / (h * 0.05)), z = w / t;
  for (let i = 0; i < t; i++) { flower(c, (i + 0.5) * z, h * 0.57, h * 0.017, g, 5); flower(c, (i + 0.5) * z, h * 0.86, h * 0.017, g, 5); c.beginPath(); c.moveTo(i * z, h * 0.5); c.lineTo((i + 0.5) * z, h * 0.465); c.lineTo((i + 1) * z, h * 0.5); c.fill(); }
};
const lights = () => {
  const out = [];
  for (let i = 0; i < 48; i++) { const a = (i * 2.399) % 6.283, r = Math.sqrt(i / 48); out.push({ p: [-5.2 + Math.cos(a) * r * 1.2, 3.4 + Math.sin(a) * r * 1.3, 7.1], d: [0.72, -0.45, -1], colour: "#ffe3c4", power: 5.6, angle: 0.95, size: 0 }); }
  for (let i = 0; i < 16; i++) out.push({ p: [4.6, (i / 8 - 1) * 2.2, 5.5], d: [-0.7, 0, -1], colour: "#ffb070", power: 1.4, angle: 0.95, size: 0 });
  return out;
};

function edge(w, h, sag) {
  const g = new THREE.PlaneGeometry(w, h, 420, 60), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5, v = 0.5 - p.getY(i) / h, d = Math.max(0, Math.sin(u * Math.PI));
    p.setY(i, p.getY(i) * (0.75 + 0.25 * d) - d * (0.35 + v * 0.5) * sag * 3.2 + 0.2); p.setZ(i, Math.sin(v * 13 + Math.cos(u * 3.1) * 2.4) * 0.035 * (0.5 + d) + Math.sin(u * 19 + v * 3) * 0.018 + d * 0.12);
  }
  g.computeVertexNormals(); return g;
}
/** w × h in metres: pleated red silk, a paisley pallu down the left, a bordered swag over the top, and a hem that ripples */
export function curtain(w, h) {
  const scene = new THREE.Scene(), put = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); };
  const cloth = weave(2048, 2048, ground(7), RED, GOLD); for (const t of [cloth.map, cloth.zari]) t.repeat.set(w / 3.1, h / 3.1);
  const hem = (g, x0) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = 0.5 - p.getY(i) / h, x = p.getX(i) + x0; p.setY(i, p.getY(i) + v ** 3 * (0.2 + Math.sin((x / w) * 8.4 + 0.6) * 0.13 + Math.sin((x / w) * 3.1) * 0.1)); } g.computeVertexNormals(); return g; };
  put(hem(drape(w * 1.2, h, { pleats: Math.round(w * 1.5), depth: 0.15, seed: 4, nx: 900, ny: 120, flare: 0.3 }), 0), silkMaterial(cloth, { sheen: 0.15 }), 0, 0, 0);
  const pw = Math.min(w * 0.27, 1.5), px = -w / 2.2 + pw / 2 - 0.04; put(hem(drape(pw, h, { pleats: 1.4, depth: 0.045, seed: 8, nx: 160, ny: 120 }), px), silkMaterial(weave(1024, 3072, pallu, RED, GOLD)), px, 0, 0.3);
  put(edge(w * 1.08, 1.35, 0.2), silkMaterial(weave(4096, 1024, band, RED, GOLD)), 0, h / 2 - 0.36, 0.55);
  return { scene, lamps: lights() };
}
/** a long swag whose edges are one slow wave; components/home/Swag.tsx draws its lettering along the same curve */
export function swag(w, h) {
  const scene = new THREE.Scene(), g = new THREE.PlaneGeometry(w * 1.04, h, 700, 80), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = 0.5 - p.getY(i) / h; p.setY(i, p.getY(i) + 0.22 * h * Math.cos(u * Math.PI * 1.9 + 0.25)); p.setZ(i, Math.sin(v * 15 + Math.sin(u * 7) * 1.8) * 0.05 + Math.sin(u * 31 + v * 4) * 0.022); }
  g.computeVertexNormals(); const o = new THREE.Mesh(g, silkMaterial(weave(4096, 1024, band, RED, GOLD))); o.castShadow = o.receiveShadow = true; scene.add(o); return { scene, lamps: lights() };
}
