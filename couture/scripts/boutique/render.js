// Renders a scene by adding up many passes, each lit by a few of its lamps and seen from a slightly different point on the lens.
// Soft shadows, light bounced off the walls, depth of field and smooth edges all come out of the sum.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { rand } from "./textures.js";
import { boutique } from "./room.js";
import { curtain, swag } from "./curtain.js";

// lamps sit very close to some surfaces; keep those from burning out
THREE.ShaderChunk.lights_pars_begin = THREE.ShaderChunk.lights_pars_begin.replace("pow( lightDistance, decayExponent ), 0.01", "pow( lightDistance, decayExponent ), 0.35");
const R = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
document.body.append(R.domElement); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.NoToneMapping;
const V = (a) => new THREE.Vector3(...a), N = 4;

function bounce(scene, lamps, count) {
  const r = rand(77), ray = new THREE.Raycaster(), solid = [], out = []; scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o.isMesh && o.userData.avg && !o.isInstancedMesh && o.geometry.attributes.position.count < 12000) solid.push(o); });
  const flux = lamps.map((l) => l.power * (1 - Math.cos(l.angle))), total = flux.reduce((a, b) => a + b, 0);
  for (let i = 0; i < count; i++) {
    let t = ((i + r()) / count) * total, k = 0; while (t > flux[k] && k < flux.length - 1) t -= flux[k++];
    const l = lamps[k], d = V(l.d).normalize(), c = 1 - r() * (1 - Math.cos(l.angle)) * 0.95, s = Math.sqrt(1 - c * c), a = r() * 6.283, x = new THREE.Vector3(0.31, 0.2, 0.93).cross(d).normalize(), y = d.clone().cross(x);
    const dir = d.multiplyScalar(c).addScaledVector(x, Math.cos(a) * s).addScaledVector(y, Math.sin(a) * s).normalize(); ray.set(V(l.p), dir); const h = ray.intersectObjects(solid, false)[0]; if (!h) continue;
    const n = h.face.normal.clone().transformDirection(h.object.matrixWorld); if (n.dot(dir) > 0) n.negate();
    out.push({ p: h.point.addScaledVector(n, 0.06).toArray(), d: n.toArray(), colour: new THREE.Color(l.colour).multiply(new THREE.Color(h.object.userData.avg)), power: (total / count) * 3, angle: 1.45, size: 0 });
  }
  return out;
}

let S;
export async function setup({ what = "room", passes = 48, shadow = 512, seated = false, narrow = false, w = 10, h = 6 } = {}) {
  const room = what === "room", made = room ? await boutique({ seated, narrow }) : what === "curtain" ? curtain(w, h) : swag(w, h), r = rand(5), all = []; let list = made.lamps.slice();
  if (room) list.push(...bounce(made.scene, made.lamps, Math.max(0, passes * N - list.length)));
  while (list.length < passes * N) { const l = { ...list[Math.floor(r() * list.length)], power: 0 }; list.push(l); }
  list = list.map((l) => [r(), l]).sort((a, b) => a[0] - b[0]).map((x) => x[1]).slice(0, passes * N);
  for (const l of list) {
    const s = new THREE.SpotLight(l.colour, l.power * passes, 0, l.angle, 1, 2), j = () => (r() - 0.5) * 2 * l.size; s.position.set(l.p[0] + j(), l.p[1] + j() * 0.2, l.p[2] + j()); s.target.position.copy(s.position).add(V(l.d).normalize());
    s.castShadow = true; s.shadow.mapSize.set(shadow, shadow); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.025; s.shadow.camera.near = 0.04; s.shadow.radius = 2.4; s.shadow.autoUpdate = false; s.shadow.needsUpdate = true; s.visible = false; made.scene.add(s, s.target); all.push(s);
  }
  S = { ...made, all, passes, room }; const pm = new THREE.PMREMGenerator(R); // what the silk and brass reflect
  if (room) {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(0.1, 30, rt), few = [], hidden = []; cube.position.set(0, 1.5, 0.4);
    for (let i = 0; i < 12; i++) { const s = new THREE.PointLight("#ffd3a6", 5, 0, 2); s.position.set((i % 4) * 2 - 3, 2.6, Math.floor(i / 4) * 2.2 - 2.6); made.scene.add(s); few.push(s); }
    made.scene.traverse((o) => { if (o.userData.guest) { o.visible = false; hidden.push(o); } }); cube.update(R, made.scene); hidden.forEach((o) => (o.visible = true)); made.scene.remove(...few);
    made.scene.environment = pm.fromCubemap(rt.texture).texture; made.scene.environmentIntensity = 0.32;
  } else {
    const env = new THREE.Scene(); env.background = new THREE.Color("#1c0a08");
    for (const [x, y, z, sx, sy, k, c] of [[-4, 4, 5, 4, 2, 7, "#ffe6c8"], [5, 1, 4, 1.5, 5, 4, "#ffb878"], [0, -5, 3, 8, 1, 1.5, "#a83020"]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); }
    made.scene.environment = pm.fromScene(env, 0.02).texture; made.scene.environmentIntensity = 0.5;
  }
  return { lamps: made.lamps.length, lights: all.length };
}

const vertexShader = "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}", flat = { vertexShader, depthTest: false, depthWrite: false };
const sum = new FullScreenQuad(new THREE.ShaderMaterial({ ...flat, uniforms: { t: { value: null }, k: { value: 1 } }, fragmentShader: "varying vec2 v;uniform sampler2D t;uniform float k;void main(){vec4 c=texture2D(t,v);gl_FragColor=vec4(min(c.rgb,vec3(30.))*k,c.a*k);}", blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true }));
const blur = new FullScreenQuad(new THREE.ShaderMaterial({ ...flat, uniforms: { t: { value: null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } }, blending: THREE.NoBlending, fragmentShader: "varying vec2 v;uniform sampler2D t;uniform vec2 d;uniform float cut;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-14;i<=14;i++){float g=exp(-float(i*i)/70.);vec3 c=texture2D(t,v+d*float(i)).rgb;if(cut>0.)c=min(max(c-cut,0.),vec3(6.));s+=c*g;w+=g;}gl_FragColor=vec4(s/w,1.);}" }));
const grade = new FullScreenQuad(new THREE.ShaderMaterial({ ...flat, uniforms: { t: { value: null }, g: { value: null }, e: { value: 1 }, room: { value: 1 } }, blending: THREE.NoBlending, fragmentShader: `varying vec2 v;uniform sampler2D t,g;uniform float e,room;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){vec4 s=texture2D(t,v);vec3 c=s.a>.001?s.rgb/mix(s.a,1.,room):vec3(0.);c=(c+texture2D(g,v).rgb*.55*room)*e;vec2 q=v-.5;c*=mix(1.,1.-dot(q,q)*.85,room);
c=pow(aces(c),vec3(1./2.2));c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.08);float a=mix(s.a,1.,room);gl_FragColor=vec4(c*a,a);}` }));

export function shoot({ w, h, eye, look, fov = 38, focus = 3, lens = 0.012, exposure = 1, guest = 0.62, ortho = null }) {
  const opt = { type: THREE.HalfFloatType }, a = new THREE.WebGLRenderTarget(w, h, opt), b = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false }), s1 = new THREE.WebGLRenderTarget(w >> 2, h >> 2, opt), s2 = s1.clone();
  const cam = ortho ? new THREE.OrthographicCamera(-ortho[0] / 2, ortho[0] / 2, ortho[1] / 2, -ortho[1] / 2, 0.1, 40) : new THREE.PerspectiveCamera(fov, w / h, 0.05, 40), r = rand(12);
  S.scene.traverse((o) => { if (o.userData.guest) o.material.emissiveIntensity = guest; }); if (!S.room) S.scene.background = null;
  const E = V(eye), L = V(look), f = L.clone().sub(E).normalize(), right = f.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), up = right.clone().cross(f), aim = E.clone().addScaledVector(f, focus);
  const to = (q, rt, v) => { for (const [k, x] of Object.entries(v)) q.material.uniforms[k].value = x; R.setRenderTarget(rt); q.render(R); };
  R.autoClear = false; R.setClearColor(0, 0); R.setRenderTarget(b); R.clear();
  for (let i = 0; i < S.passes; i++) {
    const mine = S.all.slice(i * N, i * N + N), q = Math.sqrt((i + 0.5) / S.passes) * lens, t = i * 2.39996; mine.forEach((l) => (l.visible = true)); cam.position.copy(E);
    if (!ortho) cam.position.addScaledVector(right, Math.cos(t) * q).addScaledVector(up, Math.sin(t) * q);
    cam.lookAt(ortho ? L : aim); cam.setViewOffset(w, h, r() - 0.5, r() - 0.5, w, h); R.setRenderTarget(a); R.clear(); R.render(S.scene, cam); mine.forEach((l) => (l.visible = false)); to(sum, b, { t: a.texture, k: 1 / S.passes });
  }
  to(blur, s1, { t: b.texture, cut: 1.1, d: new THREE.Vector2(2.2 / w, 0) }); to(blur, s2, { t: s1.texture, cut: 0, d: new THREE.Vector2(0, 2.2 / h) });
  R.setPixelRatio(1); R.setRenderTarget(null); R.setSize(w, h); R.clear(); to(grade, null, { t: b.texture, g: s2.texture, e: exposure, room: S.room ? 1 : 0 }); [a, b, s1, s2].forEach((x) => x.dispose());
}
export const save = (name) => new Promise((ok) => R.domElement.toBlob(async (b) => { await fetch("/save/" + name, { method: "POST", body: b }); ok(b.size); }, "image/png"));
Object.assign(window, { setup, shoot, save, ready: true });
