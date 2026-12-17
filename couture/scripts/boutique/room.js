// The boutique: a panelled room, lit shelves of folded silk, hanging sarees, two chairs and a table. Sizes are in metres.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { folds, rand, rug, saree, silkMaterial, stone, wood } from "./textures.js";

const W = 8.4, H = 3.5, BACK = -4.2, FRONT = 8.5, MID = (FRONT + BACK) / 2, LONG = FRONT - BACK;
const SILKS = ["#a80f22", "#c8321b", "#d9741a", "#e0a322", "#0e6b52", "#0b4a5e", "#1c3f94", "#4b1d6e", "#8e1650", "#c22a6a", "#e9d7b0", "#6d1020", "#2f7d4a", "#b5541c", "#134b7f", "#d8b25a"];
const WARM = "#ffd3a6";

/** a hanging length with pleats; `gather` pulls it in to one side like a tied curtain */
export function drape(w, h, { pleats = 7, depth = 0.07, seed = 1, gather = 0, side = 1, flare = 0.15, nx = 150, ny = 70 } = {}) {
  const g = new THREE.PlaneGeometry(w, h, nx, ny), p = g.attributes.position, r = rand(seed), a = [r() * 6, r() * 6, r() * 6];
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5, v = 0.5 - p.getY(i) / h; // v: 0 at the rod, 1 at the hem
    const f = u * Math.PI * 2 * pleats + Math.sin(u * 5 + a[0]) * 0.9 + Math.sin(v * 2.4 + a[1]) * 0.35;
    const amp = depth * (0.75 + flare * v * 2 + 0.25 * Math.sin(u * 9 + a[2]));
    const t = gather * Math.exp(-(((v - 0.6) / 0.3) ** 2)), k = 1 - t * 0.62;
    p.setXYZ(i, ((u - 0.5) * k - side * t * 0.3) * w + Math.cos(f) * amp * 0.45, p.getY(i), Math.sin(f) * amp + Math.sin(f * 2 + a[0]) * amp * 0.22 + Math.sin(v * 5 + a[2] + u * 2) * 0.015);
  }
  g.computeVertexNormals(); return g;
}

/** `seated` puts the two women in their chairs; `narrow` draws the chairs and silks closer together, for a phone held upright */
export async function boutique({ seated = false, narrow = false } = {}) {
  // `mid` is where her shoulders are across her picture: the chair goes behind that
  const who = !seated ? [] : [
    { name: "blue", x: narrow ? -0.56 : -0.98, z: -0.5, h: 1.37, mid: 0.48, turn: 0.14 },
    { name: "red", x: narrow ? 0.56 : 1.02, z: -0.5, h: 1.345, mid: 0.52, turn: -0.14 },
  ];
  const TX = narrow && seated ? 0 : 0.02, TZ = narrow && seated ? -1.05 : -0.45; // the table, behind the two of them where space is short
  const scene = new THREE.Scene(), lamps = [], r = rand(21); scene.background = new THREE.Color("#120604");
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const add = (g, m, x = 0, y = 0, z = 0, avg = undefined, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; o.userData.avg = avg; scene.add(o); return o; };
  const lamp = (x, y, z, dx, dy, dz, colour, power, angle = 1.35, size = 0.05) => lamps.push({ p: [x, y, z], d: [dx, dy, dz], colour, power, angle, size });
  const brass = std({ color: "#b98a45", metalness: 1, roughness: 0.28 }), grain = wood(), grain2 = wood("#4a2212", "#1f0b05", 9);
  const panel = std({ map: grain, roughness: 0.42 }), frame = std({ map: grain2, roughness: 0.36 }), backing = std({ map: grain2, roughness: 0.55 });
  const box = (w, h, d, m, x, y, z, avg = "#4a2414") => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, avg);

  // floor, rug, ceiling with a lit tray
  const slab = stone(); slab.repeat.set(7, 10);
  add(new THREE.PlaneGeometry(W, LONG), std({ map: slab, roughness: 0.22 }), 0, 0, MID, "#b89a74").rotation.x = -Math.PI / 2;
  add(new THREE.BoxGeometry(4.5, 0.02, 3), std({ map: rug(), roughness: 0.95 }), 0.1, 0.01, -0.35, "#6a2a22");
  const cream = std({ color: "#e9d8bd", roughness: 0.9 }); box(W, 0.1, LONG, cream, 0, H + 0.2, MID, "#e9d8bd");
  for (const s of [-1, 1]) {
    box(1.1, 0.16, LONG, cream, s * (W / 2 - 0.55), H + 0.08, MID, "#e9d8bd"); box(0.05, 0.2, LONG, frame, s * (W / 2 - 1.1), H + 0.08, MID);
    for (let z = -3.2; z < 4; z += 1.5) lamp(s * (W / 2 - 1.2), H + 0.06, z, -s * 0.9, 0.35, 0, WARM, 1.5, 1.4, 0.3);
  }
  box(W, 0.16, 0.9, cream, 0, H + 0.08, BACK + 0.45, "#e9d8bd"); box(W, 0.2, 0.05, frame, 0, H + 0.08, BACK + 0.9);

  // panelled side walls
  for (const s of [-1, 1]) {
    box(0.1, H, LONG, panel, s * (W / 2 + 0.05), H / 2, MID);
    for (let z = BACK + 0.2; z < 5; z += 1.18) {
      box(0.05, H - 0.5, 0.09, frame, s * (W / 2 - 0.02), H / 2, z);
      for (const [y, h] of [[0.55, 0.85], [2.0, 1.75]]) add(new RoundedBoxGeometry(0.06, h, 0.92, 2, 0.02), panel, s * (W / 2 - 0.02), y, z + 0.59, "#4a2414");
    }
    box(0.1, 0.16, LONG, frame, s * (W / 2 - 0.04), 0.08, MID); box(0.12, 0.12, LONG, frame, s * (W / 2 - 0.05), H - 0.1, MID);
  }

  // cabinets with five shelves of folded sarees
  box(W, H, 0.08, panel, 0, H / 2, BACK - 0.04);
  const stacks = [], D = 0.42, Y = new THREE.Vector3(0, 1, 0);
  const cabinet = (cx, cz, n, width, rot) => {
    const g = new THREE.Group(), total = n * width; g.position.set(cx, 0, cz); g.rotation.y = rot; scene.add(g);
    const put = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.userData.avg = "#4a2414"; g.add(o); };
    put(total, 0.62, D + 0.08, frame, 0, 0.31, D / 2); put(total + 0.12, 0.05, D + 0.16, frame, 0, 0.645, D / 2); put(total + 0.12, 0.16, D + 0.12, frame, 0, 2.99, D / 2); put(total, 2.3, 0.03, backing, 0, 1.75, 0.02);
    for (let i = 0; i <= n; i++) put(0.06, 2.3, D + 0.04, frame, -total / 2 + i * width, 1.75, D / 2);
    for (let i = 0; i < n; i++) { const x = -total / 2 + (i + 0.5) * width; put(width - 0.16, 0.44, 0.02, panel, x, 0.32, D + 0.05); const k = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 10), brass); k.position.set(x, 0.44, D + 0.075); g.add(k); }
    g.updateMatrixWorld();
    for (let s = 0; s < 5; s++) {
      const y = 0.67 + s * 0.448; if (s) put(total, 0.026, D, frame, 0, y - 0.013, D / 2);
      for (let i = 0; i < n; i++) {
        const x0 = -total / 2 + (i + 0.5) * width, m = 3, w = (width - 0.14) / m - 0.02;
        for (let j = 0; j < m; j++) {
          const x = x0 + (j - (m - 1) / 2) * ((width - 0.1) / m), k = 3 + Math.floor(r() * 4), tone = Math.floor(r() * SILKS.length); let yy = y;
          for (let q = 0; q < k; q++) {
            const h = 0.045 + r() * 0.018; if (yy + h > y + 0.38) break;
            const at = new THREE.Matrix4().compose(new THREE.Vector3(x + (r() - 0.5) * 0.015, yy + h / 2, D / 2 + 0.03 + (r() - 0.5) * 0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (r() - 0.5) * 0.07, 0)), new THREE.Vector3(w * (0.95 + r() * 0.05), h, D * 0.8));
            stacks.push({ m: at.premultiply(g.matrixWorld), c: SILKS[r() > 0.5 ? (tone + q) % SILKS.length : Math.floor(r() * SILKS.length)], g: r() }); yy += h + 0.001;
          }
        }
        const a = new THREE.Vector3(x0, y + 0.4, D - 0.02).applyMatrix4(g.matrixWorld), d = new THREE.Vector3(0, -0.75, -0.45).applyAxisAngle(Y, rot);
        lamp(a.x, a.y, a.z, d.x, d.y, d.z, "#ffdcb4", 0.5, 1.3, 0.12);
      }
    }
  };
  cabinet(0, BACK, 6, (W - 1.5) / 6, 0); cabinet(-W / 2 + 0.02, -1.55, 4, 1.0, Math.PI / 2);
  const body = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 3, 0.16), new THREE.MeshPhysicalMaterial({ map: folds(), roughness: 0.42, sheen: 0.4, sheenRoughness: 0.4, sheenColor: new THREE.Color("#ffd9b0") }), stacks.length);
  const trim = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.1), std({ color: "#d6a24a", metalness: 0.85, roughness: 0.34 }), stacks.length * 2), one = new THREE.Matrix4(), col = new THREE.Color();
  stacks.forEach((s, i) => {
    body.setMatrixAt(i, s.m); body.setColorAt(i, col.set(s.c));
    for (const k of [0, 1]) trim.setMatrixAt(i * 2 + k, one.copy(s.m).multiply(new THREE.Matrix4().makeTranslation((s.g > 0.5 ? 1 : -1) * (k ? 0.33 : 0.4), 0, 0.005)).multiply(new THREE.Matrix4().makeScale(k ? 0.018 : 0.07, 1.015, 1.012)));
  });
  for (const o of [body, trim]) { o.castShadow = o.receiveShadow = true; scene.add(o); }

  // hanging sarees, each woven once and shared
  const K = { red: ["#b00d1e", {}], teal: ["#0a5a66", { cols: 6 }], gold: ["#c07a14", { kind: "stripe" }], green: ["#0c5238", {}], wine: ["#5d0c22", { kind: "check", cols: 5.5 }], blue: ["#173a8c", { cols: 6 }], rust: ["#b8401a", {}], black: ["#1a1014", { cols: 4, butta: 0.06 }], pink: ["#b01c58", { cols: 6 }], plum: ["#43185e", {}] }, cloth = {};
  const hang = (k, w, h, x, y, z, rot = 0, o = {}) => { const m = add(drape(w, h, o), (cloth[k] ??= silkMaterial(saree(...K[k]))), x, y - h / 2, z, K[k][0]); m.rotation.y = rot; return m; };
  const IN = narrow ? 0.62 : 1, RX = W / 2 - 0.55; add(new THREE.CylinderGeometry(0.014, 0.014, 4.3, 16), brass, RX, 2.5, -0.95, "#8a6a35").rotation.x = Math.PI / 2;
  for (const z of [-3.05, 1.15]) add(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 12), brass, RX, 2.98, z, undefined, false);
  ["rust", "teal", "red", "gold", "plum", "green", "pink", "blue", "wine"].forEach((k, i) => hang(k, 0.62, 2.0, RX, 2.49, -2.85 + i * 0.47, -Math.PI / 2 + 0.5 + (i % 3) * 0.08, { pleats: 5, depth: 0.045, seed: 40 + i, nx: 90, ny: 40 }));
  for (let i = 0; i < 4; i++) lamp(W / 2 - 1.5, H - 0.05, -2.8 + i * 1.2, 0.42, -0.9, 0, WARM, 6, 0.75, 0.05);
  // the silks you walk through, drawn aside like curtains
  hang("red", 1.5, 3.9, -1.95 * IN, 3.75, 3.1, 0.22, { pleats: 8, depth: 0.1, seed: 2, gather: 0.5, side: 1 });
  hang("teal", 1.1, 3.9, -2.3 * IN, 3.75, 3.75, 0.35, { pleats: 6, depth: 0.09, seed: 5 });
  hang("black", 1.3, 3.9, -1.75 * IN, 3.75, 4.5, 0.45, { pleats: 7, depth: 0.1, seed: 7, gather: 0.55, side: 1 });
  hang("rust", 1.3, 3.9, 1.95 * IN, 3.75, 3.2, -0.22, { pleats: 7, depth: 0.1, seed: 9, gather: 0.5, side: -1 });
  hang("green", 1.0, 3.9, 2.35 * IN, 3.75, 3.85, -0.35, { pleats: 6, depth: 0.09, seed: 11 });
  hang("gold", 1.3, 3.9, 1.75 * IN, 3.75, 4.6, -0.45, { pleats: 7, depth: 0.1, seed: 13, gather: 0.55, side: -1 });
  for (const s of [-1, 1]) { lamp(s * 0.5, H - 0.2, 6.3, s * 0.75, -0.75, -0.75, WARM, 16, 1.0, 0.12); lamp(s * 0.2, 1.6, 7.4, s * 0.6, 0, -1, WARM, 9, 0.9, 0.15); lamp(s * 1.2, H - 0.1, 2.4, s * 0.6, -0.8, 0.35, WARM, 5, 0.95, 0.1); }

  // pendants, sconces, downlights
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd9a0").multiplyScalar(5) });
  for (const [x, y, z] of [[-1.75, 2.45, -1.2], [-0.85, 2.72, -2.1], [0, 2.38, -2.6], [0.95, 2.66, -1.9], [1.85, 2.42, -1.1]]) {
    add(new THREE.CylinderGeometry(0.006, 0.006, H + 0.15 - y, 8), brass, x, (H + 0.15 + y) / 2, z, undefined, false); add(new THREE.CylinderGeometry(0.03, 0.055, 0.09, 20), brass, x, y + 0.13, z, undefined, false);
    add(new THREE.SphereGeometry(0.075, 24, 18), glow, x, y + 0.03, z, undefined, false).scale.y = 1.25;
    for (let i = 0; i < 8; i++) { const t = add(new THREE.TorusGeometry(0.11, 0.0035, 6, 30, Math.PI), brass, x, y + 0.02, z, undefined, false); t.rotation.set(0, (i / 8) * Math.PI * 2, Math.PI / 2); t.scale.x = 1.2; }
    lamp(x, y - 0.12, z, 0, -1, 0, WARM, 3.4, 1.45, 0.06); lamp(x, y + 0.2, z, 0, 1, 0, WARM, 1, 1.4, 0.06);
  }
  for (const [x, z, s] of [[-W / 2 + 0.06, 1.25, 1], [W / 2 - 0.06, 1.9, -1]]) {
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 20), brass, x, 2.0, z).rotation.z = Math.PI / 2; add(new THREE.CylinderGeometry(0.06, 0.085, 0.2, 24, 1, true), glow, x + s * 0.12, 2.08, z, undefined, false);
    lamp(x + s * 0.16, 2.2, z, s * 0.15, 1, 0, WARM, 2.2, 1.1, 0.04); lamp(x + s * 0.16, 1.95, z, s * 0.15, -1, 0, WARM, 2.2, 1.1, 0.04);
  }
  for (const x of [-2.6, -0.9, 0.9, 2.6]) for (const z of [-3.1, -0.6, 1.5]) { add(new THREE.CircleGeometry(0.05, 20), glow, x, H + 0.145, z, undefined, false).rotation.x = Math.PI / 2; lamp(x, H + 0.08, z, 0, -1, z < -3 ? -0.35 : 0, WARM, 5.2, 0.8, 0.04); }

  // two armchairs, a round table, flowers and three folded silks
  const velvet = new THREE.MeshPhysicalMaterial({ color: "#4a4423", roughness: 0.85, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color("#b8a860"), side: THREE.DoubleSide });
  for (const [x, z, rot, y] of [[-1.0, -1.35, 0.55, 0], [1.15, -1.4, -0.5, 0]].map((c, i) => (who[i] ? [who[i].x, who[i].z, who[i].turn, -0.07] : c))) {
    const g = new THREE.Group(), put = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true; o.userData.avg = "#3a361c"; g.add(o); };
    put(new RoundedBoxGeometry(0.66, 0.2, 0.62, 5, 0.08), velvet, 0, 0.42, 0.03);
    for (const [a, b, h] of [[0.43, 0.38, 0.58], [0.35, 0.33, 0.56]]) put(new THREE.CylinderGeometry(a, b, h, 48, 6, true, Math.PI * 0.42, Math.PI * 1.16), velvet, 0, 0.6, 0.02);
    const rim = new THREE.TorusGeometry(0.39, 0.048, 14, 48, Math.PI * 1.16); rim.rotateX(Math.PI / 2); rim.rotateY(Math.PI * 1.08); put(rim, velvet, 0, 0.885, 0.02);
    for (const a of [-1, 1]) for (const b of [-1, 1]) put(new THREE.CylinderGeometry(0.018, 0.011, 0.34, 12), brass, a * 0.25, 0.17, b * 0.23);
    g.position.set(x, y, z); g.rotation.y = rot; scene.add(g);
  }
  add(new THREE.CylinderGeometry(0.4, 0.4, 0.035, 64), std({ map: grain, roughness: 0.16 }), TX, 0.66, TZ, "#4a2414"); add(new THREE.TorusGeometry(0.4, 0.016, 12, 72), brass, TX, 0.66, TZ).rotation.x = Math.PI / 2;
  add(new THREE.CylinderGeometry(0.028, 0.045, 0.62, 20), brass, TX, 0.34, TZ); add(new THREE.CylinderGeometry(0.2, 0.23, 0.03, 40), brass, TX, 0.035, TZ);
  add(new THREE.LatheGeometry([[0.0, 0], [0.05, 0], [0.085, 0.05], [0.08, 0.1], [0.045, 0.14], [0.05, 0.16]].map(([x, y]) => new THREE.Vector2(x, y)), 40), brass, TX + 0.06, 0.678, TZ - 0.11);
  const petal = std({ color: "#fff6e4", roughness: 0.8 });
  for (let i = 0; i < 110; i++) { const a = r() * 6.28, b = Math.acos(r() * 1.15 - 0.15), R = 0.066 + r() * 0.024; add(new THREE.SphereGeometry(0.012 + r() * 0.006, 10, 8), petal, TX + 0.06 + Math.sin(b) * Math.cos(a) * R, 0.855 + Math.cos(b) * R * 0.75, TZ - 0.11 + Math.sin(b) * Math.sin(a) * R).scale.y = 0.75; }
  ["#b00d1e", "#0c5238", "#c07a14"].forEach((c, i) => {
    add(new RoundedBoxGeometry(0.3, 0.04, 0.22, 4, 0.014), new THREE.MeshPhysicalMaterial({ color: c, map: body.material.map, roughness: 0.4, sheen: 0.4 }), TX - 0.17, 0.7 + i * 0.041, TZ + 0.09).rotation.y = 0.3 + i * 0.08;
    const t = add(new RoundedBoxGeometry(0.035, 0.0415, 0.223, 2, 0.01), trim.material, TX - 0.17, 0.7 + i * 0.041, TZ + 0.09); t.rotation.y = 0.3 + i * 0.08; t.translateX(0.11);
  });

  // two women, cut from one photograph of them seated side by side in silk sarees, each in her own chair
  for (const her of who) {
    const t = await new THREE.TextureLoader().loadAsync(`/${her.name}.png`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
    const w = (her.h * t.image.width) / t.image.height, o = add(new THREE.PlaneGeometry(w, her.h), std({ color: "#2a2018", emissive: "#ffe6cc", emissiveMap: t, map: t, alphaTest: 0.5, roughness: 1, envMapIntensity: 0, side: THREE.DoubleSide }), her.x + w * (0.5 - her.mid), her.h / 2 - 0.012, her.z + 0.42); o.receiveShadow = false; o.userData.guest = true;
  }
  return { scene, lamps };
}
