// A small local server for the renderer. Usage: node scripts/boutique/serve.mjs <output folder> <folder holding blue.png and red.png>
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), three = path.join(here, "../../node_modules/three"), [out, art] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const page = `<!doctype html><style>body{margin:0;background:#333}</style><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module" src="/render.js"></script>`;
http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  if (q.method === "POST") { const f = fs.createWriteStream(path.join(out, path.basename(u))); q.pipe(f); f.on("finish", () => r.end("ok")); return; }
  if (u === "/") { r.setHeader("content-type", "text/html"); r.end(page); return; }
  const f = u.startsWith("/three/") ? path.join(three, path.normalize(u.slice(7)).replace(/^(\.\.[\\/])+/, "")) : path.join(u.endsWith(".png") ? art : here, path.basename(u));
  fs.readFile(f, (e, b) => { if (e) { r.statusCode = 404; r.end(); return; } r.setHeader("content-type", f.endsWith("js") ? "text/javascript" : "image/png"); r.end(b); });
}).listen(3300, "127.0.0.1", () => console.log("http://127.0.0.1:3300"));
