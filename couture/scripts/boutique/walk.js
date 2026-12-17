// The whole job, run in the renderer's page: both walks, the empty room, both curtains and the swag.
const glide = (a, b, t) => a + (b - a) * t;
async function walk(name, n, size, { z, ex, y, lx, ly, fov }) {
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), d = z[1] * (z[0] / z[1]) ** (1 - t); // every step closes the same share of the distance
    shoot({ ...size, eye: [glide(...ex, t), glide(...y, t), d], look: [glide(...lx, t), glide(...ly, t), -0.2], focus: d, fov, exposure: 1.05, guest: 0.66, lens: 0.0035 }); await save(`${name}-${String(i).padStart(2, "0")}.png`);
  }
}
window.all = async () => {
  const wide = { w: 2080, h: 1170 }, tall = { w: 1000, h: 2162 };
  await setup({ passes: 64, seated: true }); await walk("wide", 32, wide, { z: [5.2, 3.2], ex: [-0.35, 0], y: [1.4, 1.25], lx: [-0.65, 0.02], ly: [1.2, 1.08], fov: 38 });
  await setup({ passes: 64, seated: true, narrow: true }); await walk("tall", 28, tall, { z: [5.6, 5], ex: [0, 0.02], y: [1.35, 1.25], lx: [0.02, 0.04], ly: [-0.36, 0.7], fov: 46 });
  await setup({ passes: 64, seated: true, narrow: true }); await walk("mid", 24, { w: 1560, h: 1640 }, { z: [5, 4.4], ex: [0, 0.02], y: [1.35, 1.25], lx: [0.02, 0.04], ly: [0.36, 0.84], fov: 40 });
  // the same room with nobody in it: the opening picture for filmed or generated footage of two women coming in to sit down
  const still = { exposure: 1.05, lens: 0.0035, eye: [0, 1.4, 4.9], look: [0, 1.15, -0.2], focus: 4.8 };
  await setup({ passes: 64 }); shoot({ ...still, w: 1920, h: 1080 }); await save("empty-wide.png");
  await setup({ passes: 64, narrow: true }); shoot({ ...still, eye: [0, 1.4, 5.4], fov: 46, w: 1080, h: 1920 }); await save("empty-tall.png");
  await setup({ what: "curtain", passes: 32, w: 10.6, h: 6.2, shadow: 1024 }); shoot({ w: 1920, h: 1240, eye: [0, 0, 8], look: [0, 0, 0], ortho: [9.6, 6.2] }); await save("curtain-wide.png");
  await setup({ what: "curtain", passes: 32, w: 3.9, h: 7.2, shadow: 1024 }); shoot({ w: 900, h: 1851, eye: [0, 0, 8], look: [0, 0, 0], ortho: [3.5, 7.2] }); await save("curtain-tall.png");
  await setup({ what: "swag", passes: 32, w: 10, h: 1.6, shadow: 1024 }); shoot({ w: 2200, h: 528, eye: [0, 0, 8], look: [0, 0, 0], ortho: [10, 2.4] }); await save("swag.png");
};
