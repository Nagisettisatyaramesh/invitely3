// Admin: website content, collections, lookbook, reviews, image uploads and refunds.
const express = require("express");
const multer = require("multer");
const files = require("../storage");
const { q, one, all, tx } = require("../db");
const { h, crud } = require("../http");
const { staff, log } = require("../auth");
const { post, notifyCustomer } = require("../services");
const { HttpError, bad, int } = require("../util");

const r = express.Router();
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

r.use("/site/collections", crud("collections", {
  fields: ["slug", "title", "description", "image", "category_id", "featured", "active", "sort"], read: [], write: ["site.write"], search: ["title"], order: "sort, id", entity: "collection",
  validate: (d, isNew) => {
    if (isNew && !d.title) throw bad("Title is required");
    if (isNew && !d.slug) d.slug = String(d.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (d.slug !== undefined && !SLUG.test(d.slug || "")) throw bad("Web address can only use lower-case letters, numbers and dashes");
  }
}));
r.get("/site/collections/:id(\\d+)/products", staff("site.write"), h(async (req, res) => {
  res.json((await all("SELECT product_id FROM collection_products WHERE collection_id = $1", [req.params.id])).map((x) => x.product_id));
}));
r.put("/site/collections/:id(\\d+)/products", staff("site.write"), h(async (req, res) => {
  const ids = [...new Set((req.body.product_ids || []).map(Number).filter(Boolean))];
  await tx(async (c) => {
    await c.query("DELETE FROM collection_products WHERE collection_id = $1", [req.params.id]);
    await c.query("INSERT INTO collection_products SELECT $1::int, id FROM products WHERE id = ANY($2)", [req.params.id, ids]);
  });
  await log(req, "update", "collection_products", req.params.id, { count: ids.length });
  res.json({ ok: true });
}));

r.use("/site/lookbook", crud("lookbook_entries", {
  fields: ["title", "body", "image", "focus", "layout", "collection_id", "active", "sort"], read: [], write: ["site.write"], order: "sort, id", entity: "lookbook",
  validate: (d, isNew) => { if (isNew && (!d.title || !d.image)) throw bad("Title and image are required"); }
}));

/* editable blocks: only known keys and plain text, so nothing here can inject markup */
const BLOCKS = {
  hero: ["headline", "text", "cta", "cta_link", "cta2", "cta2_link", "image", "focus", "focus_mobile"],
  announcement: ["text", "link"],
  story: ["headline", "text", "image"],
  social: ["instagram", "facebook", "youtube", "pinterest", "whatsapp"],
  policies: ["returns"]
};
r.get("/site/content", staff("site.write"), h(async (req, res) => {
  const rows = Object.fromEntries((await all("SELECT key, value FROM site_content")).map((x) => [x.key, x.value]));
  res.json(Object.fromEntries(Object.keys(BLOCKS).map((k) => [k, rows[k] || {}])));
}));
r.put("/site/content/:key", staff("site.write"), h(async (req, res) => {
  const fields = BLOCKS[req.params.key];
  if (!fields) throw new HttpError(404, "Unknown block");
  const v = {};
  for (const f of fields) if (req.body[f] != null && String(req.body[f]).trim()) v[f] = String(req.body[f]).trim().slice(0, 1200);
  for (const f of fields.filter((x) => x.endsWith("link"))) if (v[f] && !/^(\/(?!\/)|https:\/\/)/.test(v[f])) throw bad("Links must start with / or https://");
  if (req.params.key === "social") for (const x of Object.values(v)) if (!/^https:\/\//.test(x)) throw bad("Social links must start with https://");
  await q("INSERT INTO site_content(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()", [req.params.key, v]);
  await log(req, "update", "site_content", req.params.key);
  res.json(v);
}));

const TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const upload = multer({
  storage: files.storageFor(TYPES),
  limits: { fileSize: Math.min(files.LIMIT, 15 * 1024 * 1024), files: 1 },
  fileFilter: (req, f, cb) => cb(TYPES[f.mimetype] ? null : bad("Only JPG, PNG or WebP images"), Boolean(TYPES[f.mimetype]))
});
r.post("/site/upload", staff("site.write"), upload.single("file"), h(async (req, res) => {
  if (!req.file) throw bad("Choose an image");
  res.status(201).json({ url: await files.keep(req.file, TYPES) });
}));

r.get("/site/reviews", staff("site.write"), h(async (req, res) => res.json(await all(`SELECT r.*, p.name AS product, c.name AS customer, o.no AS order_no
  FROM reviews r JOIN products p ON p.id = r.product_id JOIN customers c ON c.id = r.customer_id JOIN orders o ON o.id = r.order_id ORDER BY (r.status = 'pending') DESC, r.id DESC LIMIT 500`))));
r.put("/site/reviews/:id(\\d+)", staff("site.write"), h(async (req, res) => {
  if (!["approved", "rejected"].includes(req.body.status)) throw bad("Approve or reject the review");
  const x = await one("UPDATE reviews SET status = $2 WHERE id = $1 RETURNING *", [req.params.id, req.body.status]);
  if (!x) throw new HttpError(404, "Review not found");
  await log(req, req.body.status, "review", x.id);
  res.json(x);
}));

/** Which services are configured: names only, never values. SMS/WhatsApp/email report null when a key exists, because no sender is written for a provider yet. */
r.get("/site/integrations", staff("settings.manage"), h(async (req, res) => {
  const has = (...k) => k.every((x) => Boolean(process.env[x])), sender = (k) => (has(k) ? null : false);
  res.json({ mode: process.env.NODE_ENV || "development", items: [
    { name: "Razorpay", purpose: "UPI, cards and net banking; refunds", keys: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET"], ready: has("RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET") },
    { name: "Razorpay webhook", purpose: "Confirms payments even if the customer closes the browser", keys: ["RAZORPAY_WEBHOOK_SECRET"], ready: has("RAZORPAY_WEBHOOK_SECRET") },
    { name: "SMS", purpose: "Sign-in codes and order updates. Customers can't sign in to a live site without it", keys: ["SMS_API_KEY"], ready: sender("SMS_API_KEY") },
    { name: "WhatsApp", purpose: "Order updates", keys: ["WHATSAPP_API_KEY"], ready: sender("WHATSAPP_API_KEY") },
    { name: "Email", purpose: "Order updates", keys: ["SMTP_URL"], ready: sender("SMTP_URL") }
  ] });
}));

/* ---------- refunds due on cancelled orders ---------- */
r.get("/refunds", staff("orders.write", "accounts.read"), h(async (req, res) => res.json(await all(`SELECT f.*, o.no AS order_no, o.payment_method, o.ship_name, o.ship_phone,
    (SELECT reference FROM payments p WHERE p.order_id = o.id AND p.mode = 'razorpay' AND p.status = 'success' LIMIT 1) AS gateway_payment
  FROM refunds f JOIN orders o ON o.id = f.order_id ORDER BY (f.status = 'pending') DESC, f.id DESC LIMIT 500`))));
r.post("/refunds/:id(\\d+)/process", staff("orders.write"), h(async (req, res) => {
  const out = await tx(async (c) => {
    const f = (await c.query("SELECT * FROM refunds WHERE id = $1 FOR UPDATE", [int(req.params.id)])).rows[0];
    if (!f) throw new HttpError(404, "Refund not found");
    if (f.status !== "pending") throw bad("This refund has already been processed");
    const o = (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [f.order_id])).rows[0];
    const pays = (await c.query("SELECT * FROM payments WHERE order_id = $1 AND mode = 'razorpay' AND status = 'success'", [o.id])).rows;
    let reference = String(req.body.reference || "").trim();
    if (!reference && process.env.RAZORPAY_KEY_ID && pays.length === 1 && pays[0].amount >= f.amount) {
      const x = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(pays[0].reference)}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64") },
        body: JSON.stringify({ amount: Math.round(f.amount * 100), receipt: `vv-refund-${f.id}`, notes: { order_no: o.no } })
      }).then((y) => y.json());
      if (!x.id) throw new HttpError(502, (x.error && x.error.description) || "Razorpay did not accept the refund");
      reference = x.id;
    }
    if (!reference) throw bad("Enter the bank or UPI reference of the refund you made");
    await c.query("UPDATE refunds SET status = 'processed', reference = $2, user_id = $3, processed_at = now() WHERE id = $1", [f.id, reference, req.user.id]);
    await c.query("UPDATE orders SET payment_status = 'refunded' WHERE id = $1", [o.id]);
    await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "refund", ref_id: o.no, narration: `Refund ${reference}`,
      lines: [{ account: "receivable", debit: f.amount, party: true }, { account: "bank", credit: f.amount }] });
    const cu = o.customer_id ? (await c.query("SELECT * FROM customers WHERE id = $1", [o.customer_id])).rows[0] : null;
    await notifyCustomer(c, cu, "refund_processed", `Vastraa Villa: your refund of ₹${f.amount.toLocaleString("en-IN")} for order ${o.no} has been processed.`, { order_no: o.no });
    return { ok: true, reference };
  });
  await log(req, "process", "refund", req.params.id, out);
  res.json(out);
}));

module.exports = r;
