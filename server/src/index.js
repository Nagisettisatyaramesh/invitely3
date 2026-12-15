// Vastraa Villa server: serves the storefront, the admin panel (/admin) and the JSON API (/api).
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const path = require("path");
const express = require("express");
const { pool } = require("./db");
const { HttpError } = require("./util");
const files = require("./storage");

const ROOT = path.join(__dirname, "..", "..");
const app = express();
app.disable("x-powered-by");
const proxy = process.env.TRUST_PROXY || "loopback";
app.set("trust proxy", /^\d+$/.test(proxy) ? Number(proxy) : proxy);

// security headers
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(self), microphone=(), geolocation=()"
  });
  next();
});
app.use(express.json({ limit: "1mb", verify: (req, res, buf) => { if (req.url.startsWith("/api/pay/razorpay/webhook")) req.rawBody = buf; } }));

// Vercel pauses the server between requests, so the unpaid-order check rides along with visits instead of a timer
if (files.CLOUD) {
  let last = 0;
  app.use((req, res, next) => {
    if (Date.now() - last > 5 * 60000) {
      last = Date.now();
      require("@vercel/functions").waitUntil(require("./routes/shop").releaseUnpaid().catch((e) => console.error("Unpaid-order check:", e.message)));
    }
    next();
  });
}

// API
const api = express.Router();
api.get("/health", async (req, res) => {
  const r = await pool.query("SELECT now() AS time");
  res.json({ ok: true, db: true, time: r.rows[0].time });
});
api.use("/shop", require("./routes/shop"));
api.use("/", require("./routes/store"));
api.use("/admin", require("./routes/admin-auth"));
api.use("/admin", require("./routes/catalog"));
api.use("/admin", require("./routes/purchasing"));
api.use("/admin", require("./routes/sales"));
api.use("/admin", require("./routes/finance"));
api.use("/admin", require("./routes/site"));
api.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use("/api", api);

// static files: only the public site, admin panel and uploads — never server/, .git, .env etc.
const stat = { index: false, dotfiles: "deny", maxAge: process.env.NODE_ENV === "production" ? "1h" : 0 };
app.use("/assets", express.static(path.join(ROOT, "assets"), stat));
if (files.CLOUD) app.get("/uploads/:name", (req, res, next) => files.serve(req, res).catch(next));
else app.use("/uploads", express.static(files.DIR, { ...stat, setHeaders: (res) => res.set("Content-Security-Policy", "default-src 'none'") }));
app.use("/admin", express.static(path.join(ROOT, "admin"), { ...stat, index: "index.html" }));
app.get(["/", "/:page([a-z-]+\\.html)"], (req, res, next) => {
  const f = req.params.page || "index.html";
  res.sendFile(path.join(ROOT, f), (err) => err && next());
});
app.get("/seller", (req, res) => res.redirect("/admin/#/seller"));

// errors
app.use((err, req, res, next) => {
  if (err instanceof HttpError || err.status) return res.status(err.status || 400).json({ error: err.message });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.code === "LIMIT_FILE_SIZE") return res.status(400).json({ error: files.CLOUD ? "File is too large for this server (max 4 MB)" : "File is too large (max 40 MB)" });
  if (err.code === "23505") return res.status(409).json({ error: "That already exists: " + (err.detail || "duplicate value").replace(/^Key \((.+?)\)=\((.+?)\).*/, "$1 $2") });
  if (err.code === "23503") return res.status(400).json({ error: "This record is linked to something that doesn't exist or is still in use" });
  if (err.code === "23514") return res.status(400).json({ error: "A value is out of range: " + (err.constraint || "") });
  if (err.code === "22P02" || err.code === "22007" || err.code === "22008") return res.status(400).json({ error: "A value has the wrong format" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side" });
});
app.use((req, res) => res.status(404).send("Not found"));

const PORT = Number(process.env.PORT) || 4000;
app.listen(PORT, () => console.log(`Vastraa Villa running at http://localhost:${PORT}  (admin: http://localhost:${PORT}/admin)`));
module.exports = app;
