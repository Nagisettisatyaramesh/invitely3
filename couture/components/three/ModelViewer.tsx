"use client";
import { OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Component, Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { cx } from "@/lib/format";
type Orbit = { target: THREE.Vector3; minDistance: number; maxDistance: number; update: () => void };

/** Camera presets, as a direction from the model and a distance factor. */
const VIEWS = {
  Front: { dir: [0, 0, 1], k: 1 },
  Back: { dir: [0, 0, -1], k: 1 },
  Side: { dir: [1, 0, 0.15], k: 1 },
  "Close up": { dir: [0.25, 0.1, 1], k: 0.42 }
} as const;
type View = keyof typeof VIEWS;
/** Silk looks different by day and by lamp, so the light can be changed. */
const LIGHT = {
  Daylight: { sky: "#fff6e8", floor: "#6a4a4c", hemi: 1.15, key: "#fff3e2", power: 2.4, rim: "#f0d5d0", back: 1.2 },
  Evening: { sky: "#ffd9a8", floor: "#2c1018", hemi: 0.45, key: "#ffc27d", power: 2.9, rim: "#a3475c", back: 1.6 }
} as const;
type Light = keyof typeof LIGHT;
type Shot = { name: View; n: number };

function Model({ url, view, zoom }: { url: string; view: Shot; zoom: { by: number; n: number } }) {
  const { scene } = useGLTF(url), own = useMemo(() => scene.clone(), [scene]); // two viewers may be open on one model
  const { camera, controls, invalidate, size } = useThree(), last = useRef(0);
  useEffect(() => {
    const box = new THREE.Box3().setFromObject(own), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const { dir, k } = VIEWS[view.name], fit = Math.min(1, size.width / size.height), d = (r / Math.sin(THREE.MathUtils.degToRad(17)) / Math.max(fit, 0.55)) * k;
    camera.position.copy(c).add(new THREE.Vector3(...dir).normalize().multiplyScalar(d));
    camera.near = r / 100;
    camera.far = r * 20;
    camera.updateProjectionMatrix();
    const o = controls as unknown as Orbit | null;
    if (o) {
      o.target.copy(c);
      o.minDistance = r * 0.4;
      o.maxDistance = r * 7;
      o.update();
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resizing must not throw away the visitor's view
  }, [own, view, camera, controls, invalidate]);
  useEffect(() => {
    const o = controls as unknown as Orbit | null;
    if (!o || zoom.n === last.current) return;
    last.current = zoom.n;
    const arm = camera.position.clone().sub(o.target);
    camera.position.copy(o.target).add(arm.setLength(THREE.MathUtils.clamp(arm.length() * zoom.by, o.minDistance, o.maxDistance)));
    o.update();
    invalidate();
  }, [zoom, camera, controls, invalidate]);
  return <primitive object={own} />;
}

class Catch extends Component<{ children: React.ReactNode; fallback: React.ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? this.props.fallback : this.props.children;
  }
}

/** Real 3D model of a product: drag to rotate, scroll or pinch to zoom. Renders only when something changes. */
export default function ModelViewer({ url, name, fallback }: { url: string; name: string; fallback: React.ReactNode }) {
  const [view, setView] = useState<Shot>({ name: "Front", n: 0 }), [light, setLight] = useState<Light>("Daylight"), [zoom, setZoom] = useState({ by: 1, n: 0 });
  const l = LIGHT[light], chip = "min-h-11 px-4 transition-colors", look = (v: View) => setView({ name: v, n: view.n + 1 }), by = (f: number) => setZoom({ by: f, n: zoom.n + 1 });
  return (
    <Catch fallback={fallback}>
      <div className={cx("relative h-full transition-colors duration-700", light === "Evening" ? "bg-[#4a2530]" : "bg-[#e6e9f2]")}>
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 34 }} role="img" aria-label={`3D model of ${name}. Drag to rotate.`} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}>
          <hemisphereLight args={[l.sky, l.floor, l.hemi]} />
          <ambientLight intensity={0.35} />
          <directionalLight position={[4, 5, 6]} intensity={l.power} color={l.key} />
          <directionalLight position={[-5, 2, -4]} intensity={l.back} color={l.rim} />
          <Suspense fallback={null}>
            <Model url={url} view={view} zoom={zoom} />
          </Suspense>
          <OrbitControls makeDefault enablePan={false} enableDamping dampingFactor={0.08} />
        </Canvas>
        <div className="absolute inset-x-3 bottom-3 flex flex-wrap justify-between gap-2">
          <div className="flex gap-px" role="group" aria-label="Views">
            {(Object.keys(VIEWS) as View[]).map((v) => <button key={v} aria-pressed={view.name === v} onClick={() => look(v)} className={cx(chip, "max-sm:px-3", view.name === v ? "bg-burgundy text-cream" : "bg-cream/92 hover:bg-white")}>{v}</button>)}
          </div>
          <div className="flex gap-px" role="group" aria-label="Zoom and light">
            <button className={cx(chip, "bg-cream/92 hover:bg-white")} onClick={() => by(0.75)} aria-label="Zoom in">+</button>
            <button className={cx(chip, "bg-cream/92 hover:bg-white")} onClick={() => by(1.33)} aria-label="Zoom out">−</button>
            <button className={cx(chip, "bg-cream/92 hover:bg-white")} onClick={() => look("Front")}>Reset</button>
            <button className={cx(chip, "bg-cream/92 hover:bg-white")} onClick={() => setLight(light === "Daylight" ? "Evening" : "Daylight")}>{light === "Daylight" ? "Evening light" : "Daylight"}</button>
          </div>
        </div>
      </div>
    </Catch>
  );
}
