// Public API for the couture storefront: searchable catalogue, product pages, collections, lookbook,
// site content, reviews, customer cancellations and invoices. Prices always come from unitPrice().
const express = require("express");
const { q, one, all, tx } = require("../db");
const { h } = require("../http");
const { customer, rateLimit, clientIp } = require("../auth");
const { unitPrice, setOrderStatus, setting, notify } = require("../services");
const { HttpError, bad, int, isPhone } = require("../util");

const r = express.Router();

const img = (x) => (!x ? null : /^(https?:|\/)/.test(x) ? x : `https://images.unsplash.com/photo-${x}`);
/** Seeded contact details contain [placeholders]; never show those to shoppers. */
const real = (v) => (typeof v === "string" && v && !/[[\]]|00000|\.example$/.test(v) ? v : null);

const SELECT = `SELECT p.*, c.slug AS category_slug, c.name AS category,
    COALESCE((SELECT sum(s.qty) FROM stock s JOIN locations l ON l.id = s.location_id WHERE s.product_id = p.id AND l.type IN ('shop','godown')), 0)::int AS stock,
    COALESCE((SELECT json_agg(json_build_object('url', m.url, 'kind', m.kind, 'label', m.label) ORDER BY m.sort, m.id) FROM product_media m WHERE m.product_id = p.id), '[]') AS media,
    COALESCE((SELECT sum(oi.qty - oi.returned_qty) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled','returned')), 0)::int AS sold,
    COALESCE((SELECT sum(oi.qty) FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE oi.product_id = p.id AND o.status NOT IN ('cancelled','returned') AND o.created_at > now() - interval '30 days'), 0)::int
      + (SELECT count(*) FROM wishlists w WHERE w.product_id = p.id AND w.created_at > now() - interval '30 days')::int AS heat,
    COALESCE((SELECT array_agg(cp.collection_id) FROM collection_products cp WHERE cp.product_id = p.id), '{}') AS collection_ids
  FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.status IN ('published','out_of_stock')`;

const occ = (p) => (p.occasions && p.occasions.length ? p.occasions : [p.occasion].filter(Boolean));

function shape(p) {
  const m = p.meta || {};
  const photos = (p.media || []).filter((x) => x.kind === "image").map((x) => ({ url: x.url, label: x.label }));
  if (!photos.length && m.photo) photos.push({ url: img(m.photo), label: null });
  return {
    id: p.id, slug: p.slug, sku: p.sku, name: p.name, category: p.category, categorySlug: p.category_slug, fabric: p.fabric, weave: p.technique, zari: p.zari,
    color: p.color, occasions: occ(p), price: p.final, mrp: p.mrp, stock: Math.max(0, p.stock),
    tags: p.tags || [], photos, focus: m.focus || "50% 40%", hue: m.base || null, hasModel: Boolean(p.model_url), demo: Boolean(m.legacy_id)
  };
}

/* The catalogue is small and read constantly: keep the priced retail list for a few seconds.
   Trade customers see their own prices, so they bypass the cache. Checkout always re-prices. */
let cache = { at: 0, rows: null, pending: null };
async function load(cust) {
  const trade = cust && cust.type === "b2b" && cust.b2b_status === "approved";
  const read = async () => {
    const rows = await all(`${SELECT} ORDER BY p.id DESC`);
    for (const p of rows) p.final = (await unitPrice({ query: q }, p, { channel: "online", customer: trade ? cust : null })).price;
    return rows;
  };
  if (trade) return read();
  if (cache.rows && Date.now() - cache.at < 5000) return cache.rows;
  cache.pending = cache.pending || read().then((rows) => { cache = { at: Date.now(), rows, pending: null }; return rows; }, (e) => { cache.pending = null; throw e; });
  return cache.pending;
}

const list = (v) => (v === undefined ? [] : [].concat(v)).flatMap((x) => String(x).split(",")).map((s) => s.trim()).filter(Boolean).slice(0, 60);
const has = (sel, v) => !sel.length || sel.some((s) => s.toLowerCase() === String(v || "").toLowerCase());
const SORTS = {
  featured: (a, b) => (b.stock > 0) - (a.stock > 0) || b.tags.includes("new") - a.tags.includes("new") || b.id - a.id,
  new: (a, b) => b.tags.includes("new") - a.tags.includes("new") || new Date(b.created_at) - new Date(a.created_at) || b.id - a.id,
  "price-asc": (a, b) => a.final - b.final, "price-desc": (a, b) => b.final - a.final,
  popular: (a, b) => b.sold - a.sold || b.heat - a.heat || b.id - a.id
};
const inCollection = (p, c) => p.collection_ids.includes(c.id) || (c.category_id && (p.category_id === c.category_id || p.subcategory_id === c.category_id));

r.get("/products", customer(false), h(async (req, res) => {
  const rows = await load(req.customer);
  const f = { category: list(req.query.category), fabric: list(req.query.fabric), color: list(req.query.color), occasion: list(req.query.occasion), weave: list(req.query.weave) };
  const words = String(req.query.q || "").toLowerCase().slice(0, 80).split(/\s+/).filter(Boolean);
  const min = Number(req.query.min) || 0, max = Number(req.query.max) || Infinity;
  const col = req.query.collection ? await one("SELECT * FROM collections WHERE slug = $1 AND active", [String(req.query.collection)]) : null;
  if (req.query.collection && !col) throw new HttpError(404, "Collection not found");
  const base = rows.filter((p) => {
    if (col && !inCollection(p, col)) return false;
    if (!words.length) return true;
    const hay = [p.name, p.category, p.fabric, p.technique, p.zari, p.color, p.sku, ...occ(p)].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w.length > 3 ? w.replace(/s$/, "") : w) || w.startsWith("saree"));
  });
  const tests = {
    category: (p) => has(f.category, p.category_slug), fabric: (p) => has(f.fabric, p.fabric), color: (p) => has(f.color, p.color), weave: (p) => has(f.weave, p.technique),
    occasion: (p) => !f.occasion.length || occ(p).some((o) => has(f.occasion, o)), price: (p) => p.final >= min && p.final <= max, stock: (p) => req.query.available !== "1" || p.stock > 0
  };
  const pass = (p, skip) => Object.entries(tests).every(([k, t]) => k === skip || t(p));
  const hits = base.filter((p) => pass(p)).sort(SORTS[req.query.sort] || SORTS.featured);
  // each facet counts what you'd get by picking that value, ignoring its own current selection
  const facet = (key, get, label = (x) => x) => {
    const m = new Map();
    for (const p of base) if (pass(p, key)) for (const v of [].concat(get(p)).filter(Boolean)) m.set(v, { value: v, label: label(v, p), count: ((m.get(v) || {}).count || 0) + 1 });
    return [...m.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  };
  const per = Math.min(48, Math.max(1, int(req.query.per, 12))), pages = Math.max(1, Math.ceil(hits.length / per)), page = Math.min(pages, Math.max(1, int(req.query.page, 1)));
  const prices = base.map((p) => p.final);
  res.json({
    items: hits.slice((page - 1) * per, page * per).map(shape), total: hits.length, page, pages,
    facets: {
      category: facet("category", (p) => p.category_slug, (v, p) => p.category), fabric: facet("fabric", (p) => p.fabric), color: facet("color", (p) => p.color),
      occasion: facet("occasion", occ), weave: facet("weave", (p) => p.technique),
      price: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : { min: 0, max: 0 }
    }
  });
}));

/** Current price and stock for a saved bag, wishlist or recently-viewed list. */
r.get("/lines", customer(false), h(async (req, res) => {
  const ids = list(req.query.ids).map(Number).filter(Boolean);
  const rows = await load(req.customer);
  res.json(ids.map((id) => rows.find((p) => p.id === id)).filter(Boolean).map(shape));
}));

r.get("/products/:slug", customer(false), h(async (req, res) => {
  const rows = await load(req.customer);
  const p = rows.find((x) => x.slug === req.params.slug);
  if (!p) throw new HttpError(404, "This saree isn't available");
  const m = p.meta || {};
  const score = (x) => (x.category_id === p.category_id ? 3 : 0) + occ(x).filter((o) => occ(p).includes(o)).length * 2 + (x.color === p.color ? 1 : 0) + (x.stock > 0 ? 1 : 0) - Math.abs(x.final - p.final) / Math.max(x.final, p.final, 1);
  const reviews = await all(`SELECT r.id, r.rating, r.title, r.body, r.created_at, split_part(c.name, ' ', 1) AS name FROM reviews r JOIN customers c ON c.id = r.customer_id
    WHERE r.product_id = $1 AND r.status = 'approved' ORDER BY r.id DESC LIMIT 50`, [p.id]);
  res.json({
    ...shape(p), description: p.description, care: p.care, blouse: p.blouse_piece, length: p.saree_length, origin: m.origin || null, modelUrl: p.model_url,
    inspect: m.inspect || null, videos: p.media.filter((x) => x.kind === "video").map((x) => x.url), seo: { title: p.seo_title, description: p.seo_description },
    variants: p.variant_group ? rows.filter((x) => x.variant_group === p.variant_group).map(shape) : [],
    related: rows.filter((x) => x.id !== p.id && (!p.variant_group || x.variant_group !== p.variant_group)).sort((a, b) => score(b) - score(a)).slice(0, 4).map(shape),
    reviews, rating: reviews.length ? Math.round((reviews.reduce((s, x) => s + x.rating, 0) / reviews.length) * 10) / 10 : null
  });
}));

/* ---------- editorial ---------- */
async function collections(rows, where = "active") {
  const cs = await all(`SELECT * FROM collections WHERE ${where} ORDER BY sort, id`);
  return cs.map((c) => ({ slug: c.slug, title: c.title, description: c.description, image: img(c.image), count: rows.filter((p) => inCollection(p, c)).length }));
}
const lookbook = async () => (await all(`SELECT l.id, l.title, l.body, l.image, l.focus, l.layout, c.slug AS collection, c.title AS collection_title
  FROM lookbook_entries l LEFT JOIN collections c ON c.id = l.collection_id AND c.active WHERE l.active ORDER BY l.sort, l.id`)).map((x) => ({ ...x, image: img(x.image) }));

r.get("/collections", h(async (req, res) => res.json(await collections(await load()))));
r.get("/lookbook", h(async (req, res) => res.json(await lookbook())));

/** Site-wide details: editable copy, delivery terms as configured, and only contact details that have really been filled in. */
r.get("/site", h(async (req, res) => {
  const db = { query: q };
  const content = Object.fromEntries((await all("SELECT key, value FROM site_content")).map((x) => [x.key, x.value]));
  for (const k of ["hero", "story"]) if (content[k]) content[k].image = img(content[k].image);
  content.social = Object.fromEntries(Object.entries(content.social || {}).filter(([, v]) => /^https:\/\//.test(v || "")));
  const store = (await setting(db, "store")) || {};
  const zones = await all("SELECT name, standard_rate, express_rate, free_above, eta_days FROM shipping_zones ORDER BY sort");
  res.json({
    content,
    store: { name: store.name || "Vastraa Villa", legalName: store.legal_name || null, address: real(store.address), phone: real(store.phone), email: real(store.email), gstin: /AAAAA0000A/.test(store.gstin || "") ? null : store.gstin || null },
    delivery: { zones, codFee: (await setting(db, "cod_fee")) ?? 49, codLimit: (await setting(db, "cod_limit")) ?? 50000, freeAbove: zones.length && zones.every((z) => z.free_above === zones[0].free_above) ? zones[0].free_above : null },
    exhibitions: await all("SELECT name, city, address, starts_on, ends_on FROM locations WHERE type = 'exhibition' AND active AND starts_on IS NOT NULL AND (ends_on IS NULL OR ends_on >= current_date) ORDER BY starts_on")
  });
}));

r.get("/home", customer(false), h(async (req, res) => {
  const rows = await load(req.customer), live = rows.filter((p) => p.stock > 0 && ((p.meta || {}).photo || p.media.some((m) => m.kind === "image"))), take = (xs) => xs.slice(0, 8).map(shape);
  const sold = live.filter((p) => p.sold > 0).sort((a, b) => b.sold - a.sold), chosen = live.filter((p) => p.tags.includes("best") && !sold.includes(p));
  // the inspection bench: sarees with a real 3D model first, then those whose fabric, border or pallu has been marked on the photograph
  const marked = (p) => Object.keys((p.meta || {}).inspect || {}).length > 0;
  const bench = [...live.filter((p) => p.model_url), ...live.filter((p) => !p.model_url && marked(p)).sort((a, b) => b.final - a.final)].slice(0, 5);
  res.json({
    collections: await collections(rows, "active AND featured"), lookbook: await lookbook(),
    rails: {
      new: take([...live].sort(SORTS.new)), best: take([...sold, ...chosen]),
      trending: take(live.filter((p) => p.heat > 0).sort((a, b) => b.heat - a.heat)), wedding: take(live.filter((p) => occ(p).includes("Wedding")).sort((a, b) => b.final - a.final))
    },
    bench: (bench.length ? bench : live.slice(0, 1)).map((p) => ({ ...shape(p), modelUrl: p.model_url, inspect: (p.meta || {}).inspect || null })),
    reviews: await all(`SELECT r.rating, r.title, r.body, split_part(c.name, ' ', 1) AS name, p.name AS product, p.slug FROM reviews r JOIN customers c ON c.id = r.customer_id JOIN products p ON p.id = r.product_id
      WHERE r.status = 'approved' AND r.rating >= 4 AND p.status IN ('published','out_of_stock') ORDER BY r.id DESC LIMIT 6`)
  });
}));

/* ---------- session and saved wishlist ---------- */
const ME = ["id", "type", "name", "phone", "email", "business_name", "gstin", "b2b_status", "loyalty_points", "store_credit", "tier", "referral_code", "created_at"];
r.get("/session", customer(false), h(async (req, res) => res.json({ customer: req.customer ? Object.fromEntries(ME.map((k) => [k, req.customer[k]])) : null })));
r.get("/wishlist", customer(), h(async (req, res) => res.json((await all("SELECT product_id FROM wishlists WHERE customer_id = $1 ORDER BY created_at", [req.customer.id])).map((x) => x.product_id))));
r.put("/wishlist", customer(), h(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.ids) ? req.body.ids : []).map(Number).filter(Number.isInteger))].slice(0, 200);
  await tx(async (c) => {
    await c.query("DELETE FROM wishlists WHERE customer_id = $1 AND product_id <> ALL($2::int[])", [req.customer.id, ids]);
    await c.query("INSERT INTO wishlists(customer_id, product_id) SELECT $1::int, id FROM products WHERE id = ANY($2::int[]) ON CONFLICT DO NOTHING", [req.customer.id, ids]);
  });
  res.json({ ok: true });
}));

/** Contact form: lands in the back office notifications. */
r.post("/contact", customer(false), h(async (req, res) => {
  const t = (k, n) => String(req.body[k] || "").trim().slice(0, n), name = t("name", 100), reply = t("reply", 120), message = t("message", 2000), order = t("order", 40);
  if (!name || message.length < 5) throw bad("Tell us your name and how we can help");
  if (!isPhone(reply.replace(/\D/g, "").slice(-10)) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reply)) throw bad("Enter a mobile number or email address we can reply to");
  rateLimit(`contact:${clientIp(req)}`, 5, 60 * 60000);
  await notify({ query: q }, { channel: "admin", event: "enquiry", message: `${name} (${reply})${order ? `, order ${order}` : ""}: ${message}`, payload: { name, reply, order } });
  res.status(201).json({ ok: true });
}));

/* ---------- reviews: only from customers whose order was delivered ---------- */
r.post("/products/:id(\\d+)/reviews", customer(), h(async (req, res) => {
  const rating = int(req.body.rating), body = String(req.body.body || "").trim(), title = String(req.body.title || "").trim().slice(0, 120) || null;
  if (rating < 1 || rating > 5) throw bad("Choose a rating from 1 to 5");
  if (body.length < 10 || body.length > 2000) throw bad("Write between 10 and 2,000 characters");
  const o = await one("SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.customer_id = $1 AND oi.product_id = $2 AND o.status = 'delivered' LIMIT 1", [req.customer.id, req.params.id]);
  if (!o) throw new HttpError(403, "You can review a saree once it has been delivered to you");
  await q(`INSERT INTO reviews(product_id, customer_id, order_id, rating, title, body) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (product_id, customer_id) DO UPDATE SET rating = $4, title = $5, body = $6, status = 'pending', created_at = now()`, [req.params.id, req.customer.id, o.id, rating, title, body]);
  await notify({ query: q }, { channel: "admin", event: "new_review", message: `New ${rating}-star review waiting for approval`, payload: { product_id: int(req.params.id) } });
  res.status(201).json({ ok: true, message: "Thank you. Your review will appear once our team has read it." });
}));

/* ---------- orders: signed-in customer, or order number + mobile number ---------- */
async function ownOrder(req, db = { query: q }, lock = "") {
  rateLimit(`order:${clientIp(req)}`, 60, 15 * 60000);
  const no = String(req.params.no).toUpperCase(), phone = String((req.body && req.body.phone) || "").replace(/\D/g, "").slice(-10);
  const o = (await db.query(`SELECT * FROM orders WHERE no = $1 AND channel = 'online' ${lock}`, [no])).rows[0];
  if (!o || !((req.customer && o.customer_id === req.customer.id) || (isPhone(phone) && o.ship_phone === phone))) throw new HttpError(404, "We couldn't find that order");
  return o;
}
r.post("/orders/:no/cancel", customer(false), h(async (req, res) => {
  const to = req.body.refund_to === "store_credit" ? "store_credit" : "original";
  const out = await tx(async (c) => {
    const o = await ownOrder(req, c, "FOR UPDATE");
    if (!["new", "confirmed"].includes(o.status)) throw bad(o.status === "cancelled" ? "This order is already cancelled" : "This order is already being packed or shipped. Please contact us to arrange a return.");
    await setOrderStatus(c, o.id, "cancelled", { note: `Cancelled by customer${req.body.reason ? ": " + String(req.body.reason).slice(0, 200) : ""}`, refund_to: to });
    return { no: o.no, refund: o.paid, refund_to: o.paid > 0 ? to : null };
  });
  cache.at = 0;
  res.json(out);
}));
r.post("/orders/:no/invoice", customer(false), h(async (req, res) => {
  const o = await ownOrder(req);
  const inv = await one("SELECT * FROM invoices WHERE order_id = $1", [o.id]);
  if (!inv) throw new HttpError(404, "The invoice isn't ready yet");
  const store = (await setting({ query: q }, "store")) || {};
  const pickOrder = ["no", "created_at", "status", "subtotal", "discount", "shipping", "cod_fee", "tax", "total", "paid", "payment_method", "gstin", "ship_name", "ship_line1", "ship_line2", "ship_city", "ship_state", "ship_pincode"];
  res.json({
    invoice: inv, order: Object.fromEntries(pickOrder.map((k) => [k, o[k]])),
    items: await all("SELECT name, sku, hsn_code, qty, price, gst_rate, tax, total FROM order_items WHERE order_id = $1 ORDER BY id", [o.id]),
    store: { name: store.name, legal_name: store.legal_name, address: real(store.address), gstin: /AAAAA0000A/.test(store.gstin || "") ? null : store.gstin, state: store.state, phone: real(store.phone), email: real(store.email) }
  });
}));

/* ---------- release stock held by online orders that were never paid ---------- */
const HOLD_HOURS = Number(process.env.UNPAID_ORDER_HOURS || 2);
async function releaseUnpaid() {
  const rows = await all(`SELECT id, no FROM orders WHERE channel = 'online' AND status = 'new' AND paid = 0 AND payment_method IS NOT NULL AND payment_method <> 'cod'
    AND created_at < now() - make_interval(secs => $1)`, [HOLD_HOURS * 3600]);
  for (const o of rows) {
    await tx(async (c) => {
      const cur = (await c.query("SELECT status, paid FROM orders WHERE id = $1 FOR UPDATE", [o.id])).rows[0];
      if (cur.status === "new" && !cur.paid) await setOrderStatus(c, o.id, "cancelled", { note: "Payment was not completed" });
    }).catch((e) => console.error("Could not release", o.no, e.message));
  }
}
setInterval(() => releaseUnpaid().catch((e) => console.error("Unpaid-order check:", e.message)), 5 * 60000).unref();

r.releaseUnpaid = releaseUnpaid;
module.exports = r;
