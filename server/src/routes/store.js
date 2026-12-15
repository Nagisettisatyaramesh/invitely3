// Public storefront API (catalogue, quotes, checkout, OTP sign-in, account, wishlist, tracking, payments) and the seller portal.
const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { q, one, all, tx } = require("../db");
const { h, pick, insert, update } = require("../http");
const { setSession, clearSession, sign, staff, customer, rateLimit, clientIp, log } = require("../auth");
const { unitPrice, shippingQuote, applyCoupon, cartDiscount, createOrder, recordPayment, notify, setting } = require("../services");
const { HttpError, bad, need, int, round2, isPhone, isPin, isGstin } = require("../util");

const r = express.Router();
const DEV = process.env.NODE_ENV !== "production";

/* ---------- catalogue ---------- */
function publicProduct(p, extra = {}) {
  const m = p.meta || {};
  return { id: m.legacy_id || p.id, pid: p.id, code: p.sku, sku: p.sku, name: p.name, cat: p.category_slug, catName: p.category, fabric: p.fabric, technique: p.technique, zari: p.zari,
    color: p.color, occasion: p.occasion, motif: m.motif || p.pattern, origin: m.origin, blurb: p.description, care: p.care, blouse: p.blouse_piece,
    mrp: p.mrp, price: extra.price ?? p.price, stock: Math.max(0, p.stock || 0), tags: p.tags || [], photo: m.photo, focus: m.focus, base: m.base, accent: m.accent, tex: m.tex,
    media: p.media || [], wholesale: extra.wholesale || false, status: p.status };
}
const PUBLIC_LIST = `SELECT p.*, c.slug AS category_slug, c.name AS category,
    COALESCE((SELECT sum(s.qty) FROM stock s JOIN locations l ON l.id = s.location_id WHERE s.product_id = p.id AND l.type IN ('shop','godown')), 0)::int AS stock,
    COALESCE((SELECT json_agg(json_build_object('url', m.url, 'kind', m.kind, 'label', m.label) ORDER BY m.sort, m.id) FROM product_media m WHERE m.product_id = p.id), '[]') AS media
  FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.status IN ('published','out_of_stock')`;

r.get("/catalog", customer(false), h(async (req, res) => {
  const rows = await all(`${PUBLIC_LIST} ORDER BY p.id`);
  const out = [];
  for (const p of rows) {
    const { price, discount_name } = await unitPrice({ query: q }, p, { channel: "online", customer: req.customer });
    out.push(publicProduct(p, { price, wholesale: discount_name === "Wholesale" }));
  }
  const categories = await all("SELECT slug, name, short_name AS short, region, description AS line, photo FROM categories WHERE parent_id IS NULL ORDER BY sort, id");
  res.json({ products: out, categories });
}));

r.get("/catalog/:sku", customer(false), h(async (req, res) => {
  const p = await one(`${PUBLIC_LIST} AND (upper(p.sku) = upper($1) OR (p.meta->>'legacy_id') = $1)`, [req.params.sku]);
  if (!p) throw new HttpError(404, "This saree isn't available");
  const { price, discount_name } = await unitPrice({ query: q }, p, { channel: "online", customer: req.customer });
  res.json(publicProduct(p, { price, wholesale: discount_name === "Wholesale" }));
}));

/** Cart pricing: items [{sku|pid, qty}], coupon, pincode, ship (std|exp), pay. Same rules as checkout. */
async function quote(c, body, cust) {
  const lines = [];
  for (const it of body.items || []) {
    const p = (await c.query(`${PUBLIC_LIST} AND (p.id = $1 OR upper(p.sku) = upper($2))`, [int(it.pid) || 0, String(it.sku || it.code || "")])).rows[0];
    if (!p) continue;
    const { price } = await unitPrice(c, p, { channel: "online", customer: cust });
    lines.push({ pid: p.id, sku: p.sku, name: p.name, qty: Math.max(1, int(it.qty, 1)), price, mrp: p.mrp, stock: p.stock, line: round2(price * Math.max(1, int(it.qty, 1))) });
  }
  const sub = round2(lines.reduce((s, l) => s + l.line, 0));
  let disc = 0, coupon = null, coupon_error = null;
  if (body.coupon) {
    try { const r2 = await applyCoupon(c, body.coupon, sub, cust); disc = r2.discount; coupon = { code: r2.coupon.code, text: r2.coupon.description }; }
    catch (e) { coupon_error = e.message; }
  } else disc = (await cartDiscount(c, sub)).amount;
  const sq = await shippingQuote(c, body.pincode, sub, body.ship === "exp" ? "exp" : "std");
  const cod = body.pay === "cod" ? (await setting(c, "cod_fee")) ?? 49 : 0;
  return { lines, sub, disc, ship: sq.rate, cod, total: round2(sub - disc + sq.rate + cod), coupon, coupon_error, eta_days: sq.eta_days, zone: sq.zone,
    cod_limit: (await setting(c, "cod_limit")) ?? 50000, free_above: sq.free_above };
}
r.post("/quote", customer(false), h(async (req, res) => res.json(await quote({ query: q }, req.body, req.customer))));
r.get("/delivery-estimate/:pin", h(async (req, res) => {
  if (!isPin(req.params.pin)) throw bad("Enter a valid 6-digit PIN code");
  const sq = await shippingQuote({ query: q }, req.params.pin, 0, "std");
  res.json({ zone: sq.zone, eta_days: sq.eta_days, cod: true });
}));

/* ---------- customer sign-in with mobile OTP ---------- */
r.post("/auth/otp", h(async (req, res) => {
  const phone = String(req.body.phone || "").replace(/\D/g, "").slice(-10);
  if (!isPhone(phone)) throw bad("Enter a valid 10-digit mobile number");
  rateLimit(`otp:${clientIp(req)}`, 10, 15 * 60000);
  rateLimit(`otp:${phone}`, 4, 15 * 60000);
  if (!DEV && !process.env.SMS_API_KEY) throw new HttpError(503, "Sign-in codes aren't available yet. You can order as a guest, and follow your order with its number and your mobile number.");
  const code = String(crypto.randomInt(100000, 1000000));
  await q(`INSERT INTO otp_codes(phone, code_hash, expires_at, attempts) VALUES ($1,$2, now() + interval '10 minutes', 0)
    ON CONFLICT (phone) DO UPDATE SET code_hash = $2, expires_at = now() + interval '10 minutes', attempts = 0`, [phone, await bcrypt.hash(code, 8)]);
  await notify({ query: q }, { channel: "sms", recipient: phone, event: "otp", message: `${code} is your Vastraa Villa sign-in code. It expires in 10 minutes.` });
  // Without an SMS provider configured, development builds return the code so sign-in can be tested locally.
  res.json({ sent: true, dev_code: DEV && !process.env.SMS_API_KEY ? code : undefined });
}));
r.post("/auth/verify", h(async (req, res) => {
  const phone = String(req.body.phone || "").replace(/\D/g, "").slice(-10);
  const o = await one("SELECT * FROM otp_codes WHERE phone = $1", [phone]);
  if (!o || new Date(o.expires_at) < new Date()) throw bad("The code has expired — please request a new one");
  if (o.attempts >= 5) throw bad("Too many wrong attempts — please request a new code");
  if (!(await bcrypt.compare(String(req.body.code || ""), o.code_hash))) {
    await q("UPDATE otp_codes SET attempts = attempts + 1 WHERE phone = $1", [phone]);
    throw bad("That code is incorrect");
  }
  let c = await one("SELECT * FROM customers WHERE phone = $1", [phone]);
  let created = false;
  // a new number keeps its (still-valid) code until the customer has told us their name
  if (!c && !String(req.body.name || "").trim()) return res.json({ need_profile: true, phone, message: "Tell us your name to create your account" });
  await q("DELETE FROM otp_codes WHERE phone = $1", [phone]);
  if (!c) {
    const name = String(req.body.name || "").trim();
    const ref = req.body.referral ? await one("SELECT id FROM customers WHERE upper(referral_code) = upper($1)", [req.body.referral]) : null;
    const retailer = !!req.body.retailer;
    if (retailer && req.body.gstin && !isGstin(req.body.gstin)) throw bad("GSTIN doesn't look right");
    c = await one(`INSERT INTO customers(type, name, phone, email, business_name, gstin, b2b_status, referral_code, referred_by)
      VALUES ('retail',$1,$2,$3,$4,$5,$6,upper(substr(md5(random()::text), 1, 8)),$7) RETURNING *`,
      [name, phone, req.body.email || null, retailer ? req.body.business_name || null : null, retailer && req.body.gstin ? String(req.body.gstin).toUpperCase() : null,
       retailer ? "pending" : "none", ref ? ref.id : null]);
    created = true;
    await notify({ query: q }, { channel: "admin", event: retailer ? "retailer_request" : "new_customer", message: retailer ? `Retailer account request: ${req.body.business_name || name} (${phone})` : `New customer: ${name} (${phone})`, payload: { id: c.id } });
    if (ref) {
      // referral reward: both get points
      for (const id of [ref.id, c.id]) {
        await q("UPDATE customers SET loyalty_points = loyalty_points + 100 WHERE id = $1", [id]);
        await q("INSERT INTO loyalty_ledger(customer_id, points, reason, ref) VALUES ($1, 100, 'Referral bonus', $2)", [id, phone]);
      }
    }
  }
  const token = sign({ sub: c.id, typ: "customer" }, "30d");
  setSession(res, token);
  res.json({ token, customer: meOut(c), created });
}));
r.post("/auth/logout", (req, res) => { clearSession(res); res.json({ ok: true }); });

function meOut(c) {
  return pick(c, ["id", "type", "name", "phone", "email", "business_name", "gstin", "b2b_status", "loyalty_points", "store_credit", "tier", "referral_code", "created_at"]);
}
r.get("/me", customer(), h(async (req, res) => {
  const c = meOut(req.customer);
  c.addresses = await all("SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, id", [req.customer.id]);
  c.points = await all("SELECT points, reason, ref, created_at FROM loyalty_ledger WHERE customer_id = $1 ORDER BY id DESC LIMIT 50", [req.customer.id]);
  res.json(c);
}));
r.put("/me", customer(), h(async (req, res) => {
  const d = pick(req.body, ["name", "email", "business_name", "gstin"]);
  if (d.gstin) { d.gstin = String(d.gstin).toUpperCase(); if (!isGstin(d.gstin)) throw bad("GSTIN doesn't look right"); }
  if (req.body.request_retailer && req.customer.b2b_status === "none") d.b2b_status = "pending";
  res.json(meOut(await update({ query: q }, "customers", req.customer.id, d)));
}));

/* addresses */
const ADDR = ["name", "phone", "line1", "line2", "city", "state", "pincode", "is_default"];
function checkAddr(d) {
  for (const f of ["name", "phone", "line1", "city", "state", "pincode"]) if (!d[f]) throw bad(`${f} is required`);
  if (!isPhone(d.phone)) throw bad("Enter a valid 10-digit mobile number");
  if (!isPin(d.pincode)) throw bad("Enter a valid 6-digit PIN code");
}
r.post("/me/addresses", customer(), h(async (req, res) => {
  const d = pick(req.body, ADDR);
  checkAddr(d);
  const a = await tx(async (c) => {
    if (d.is_default) await c.query("UPDATE customer_addresses SET is_default = false WHERE customer_id = $1", [req.customer.id]);
    return insert(c, "customer_addresses", { ...d, customer_id: req.customer.id });
  });
  res.status(201).json(a);
}));
r.delete("/me/addresses/:id(\\d+)", customer(), h(async (req, res) => {
  await q("DELETE FROM customer_addresses WHERE id = $1 AND customer_id = $2", [req.params.id, req.customer.id]);
  res.json({ ok: true });
}));

/* wishlist (synced) */
r.get("/me/wishlist", customer(), h(async (req, res) => {
  res.json((await all("SELECT p.sku FROM wishlists w JOIN products p ON p.id = w.product_id WHERE w.customer_id = $1 ORDER BY w.created_at", [req.customer.id])).map((x) => x.sku));
}));
r.put("/me/wishlist", customer(), h(async (req, res) => {
  const skus = Array.isArray(req.body.skus) ? req.body.skus.slice(0, 200) : [];
  await tx(async (c) => {
    await c.query("DELETE FROM wishlists WHERE customer_id = $1", [req.customer.id]);
    await c.query("INSERT INTO wishlists(customer_id, product_id) SELECT $1, id FROM products WHERE sku = ANY($2) ON CONFLICT DO NOTHING", [req.customer.id, skus]);
  });
  res.json({ ok: true });
}));

/* orders */
async function customerOrder(no, where, params) {
  const o = await one(`SELECT o.id, o.no, o.channel, o.status, o.payment_status, o.payment_method, o.subtotal, o.discount, o.shipping, o.cod_fee, o.tax, o.total, o.paid, o.coupon_code,
      o.ship_name, o.ship_line1, o.ship_line2, o.ship_city, o.ship_state, o.ship_pincode, o.ship_method, o.created_at, i.no AS invoice_no
    FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.no = $1 AND ${where}`, [no, ...params]);
  if (!o) throw new HttpError(404, "We couldn't find that order");
  o.items = await all("SELECT oi.name, oi.sku, oi.qty, oi.price, oi.total, oi.returned_qty, oi.product_id, p.slug, (SELECT url FROM product_media m WHERE m.product_id = p.id AND m.kind = 'image' ORDER BY sort, id LIMIT 1) AS image, p.meta->>'photo' AS photo, p.meta->>'focus' AS focus FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE order_id = $1", [o.id]);
  o.history = await all("SELECT status, note, created_at FROM order_status_history WHERE order_id = $1 ORDER BY id", [o.id]);
  o.shipments = await all("SELECT courier, awb, tracking_url, status, events, shipped_at, delivered_at FROM shipments WHERE order_id = $1", [o.id]);
  delete o.id;
  return o;
}
r.get("/me/orders", customer(), h(async (req, res) => {
  const rows = await all("SELECT no FROM orders WHERE customer_id = $1 ORDER BY id DESC LIMIT 100", [req.customer.id]);
  const out = [];
  for (const x of rows) out.push(await customerOrder(x.no, "o.customer_id = $2", [req.customer.id]));
  res.json(out);
}));
/** Public tracking: order number + the mobile number used on it. */
r.post("/track", h(async (req, res) => {
  rateLimit(`track:${clientIp(req)}`, 30, 15 * 60000);
  const phone = String(req.body.phone || "").replace(/\D/g, "").slice(-10);
  if (!req.body.no || !isPhone(phone)) throw bad("Enter your order number and mobile number");
  res.json(await customerOrder(String(req.body.no).trim().toUpperCase(), "(o.ship_phone = $2 OR o.customer_id IN (SELECT id FROM customers WHERE phone = $2))", [phone]));
}));

/* ---------- checkout ---------- */
r.post("/checkout", customer(false), h(async (req, res) => {
  const b = req.body;
  const addr = b.address || {};
  addr.phone = String(addr.phone || "").replace(/\D/g, "").slice(-10);
  checkAddr(addr);
  if (b.gstin && !isGstin(b.gstin)) throw bad("GSTIN doesn't look right");
  if (!["upi", "card", "nb", "cod"].includes(b.pay)) throw bad("Choose a payment method");
  rateLimit(`checkout:${clientIp(req)}`, 20, 15 * 60000);
  const order = await tx(async (c) => {
    // guest checkout: find or create the customer by mobile number
    let cust = req.customer, created = false;
    if (!cust) {
      cust = (await c.query("SELECT * FROM customers WHERE phone = $1", [addr.phone])).rows[0];
      if (!cust) cust = (await c.query("INSERT INTO customers(name, phone, email, referral_code) VALUES ($1,$2,$3,upper(substr(md5(random()::text), 1, 8))) RETURNING *", [addr.name, addr.phone, b.email || null])).rows[0], created = true;
    }
    if (b.save_address && req.customer) await c.query(`INSERT INTO customer_addresses(customer_id, name, phone, line1, line2, city, state, pincode, is_default)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8, NOT EXISTS (SELECT 1 FROM customer_addresses WHERE customer_id = $1)
      WHERE NOT EXISTS (SELECT 1 FROM customer_addresses WHERE customer_id = $1 AND line1 = $4 AND pincode = $8)`,
      [cust.id, addr.name, addr.phone, addr.line1, addr.line2 || null, addr.city, addr.state, addr.pincode]);
    const items = [];
    for (const it of b.items || []) {
      const p = (await c.query("SELECT id FROM products WHERE upper(sku) = upper($1) OR id = $2", [String(it.sku || it.code || ""), int(it.pid) || 0])).rows[0];
      if (!p) throw bad("An item in your bag is no longer available");
      items.push({ product_id: p.id, qty: Math.max(1, int(it.qty, 1)) });
    }
    const pays = b.pay === "cod" ? [{ mode: "cod" }] : [];
    // store credit only for a signed-in customer — never for a guest who typed someone's number
    const store_credit = req.customer && b.use_store_credit && cust.store_credit > 0 ? cust.store_credit : 0;
    const o = await createOrder(c, { channel: "online", customer_id: cust.id, items, coupon: b.coupon || null, payments: pays, user_id: null,
      ship: { ...addr, method: b.ship === "exp" ? "exp" : "std" }, gstin: b.gstin || null, notes: b.notes || null });
    if (store_credit) await recordPayment(c, { order: o, customer: cust, mode: "store_credit", amount: Math.min(store_credit, o.total), reference: "Store credit" });
    await c.query("UPDATE orders SET payment_method = $2 WHERE id = $1", [o.id, b.pay === "nb" ? "netbanking" : b.pay]);
    return { ...(await c.query("SELECT o.*, i.no AS invoice_no FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.id = $1", [o.id])).rows[0], created };
  });
  // a guest gets a session only for an account this checkout just created; an existing number must sign in with OTP
  const token = !req.customer && order.created ? sign({ sub: order.customer_id, typ: "customer" }, "30d") : undefined;
  if (token) setSession(res, token);
  res.status(201).json({ no: order.no, total: order.total, paid: order.paid, due: round2(order.total - order.paid), pay: b.pay, invoice_no: order.invoice_no, token });
}));

/* ---------- online payments (Razorpay) ---------- */
const RZP = { key: process.env.RAZORPAY_KEY_ID, secret: process.env.RAZORPAY_KEY_SECRET };
r.get("/pay/config", (req, res) => res.json({ razorpay_key: RZP.key || null, dev_mode: !RZP.key && DEV }));

async function payableOrder(no, phone) {
  const o = await one("SELECT * FROM orders WHERE no = $1 AND channel = 'online'", [no]);
  if (!o) throw new HttpError(404, "Order not found");
  if (phone && o.ship_phone !== String(phone).replace(/\D/g, "").slice(-10)) throw new HttpError(404, "Order not found");
  if (o.payment_status === "paid") throw bad("This order is already paid");
  if (o.status === "cancelled") throw bad("This order was cancelled");
  return o;
}
r.post("/pay/razorpay/order", h(async (req, res) => {
  if (!RZP.key) throw bad("Online payments aren't configured yet");
  const o = await payableOrder(req.body.no, req.body.phone);
  const due = Math.round((o.total - o.paid) * 100);
  const rz = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Basic " + Buffer.from(`${RZP.key}:${RZP.secret}`).toString("base64") },
    body: JSON.stringify({ amount: due, currency: "INR", receipt: o.no, notes: { order_no: o.no } })
  }).then((x) => x.json());
  if (!rz.id) throw new HttpError(502, "Couldn't start the payment — please try again");
  await q("UPDATE orders SET gateway_order_id = $2 WHERE id = $1", [o.id, rz.id]);
  res.json({ key: RZP.key, razorpay_order_id: rz.id, amount: due, currency: "INR", name: "Vastraa Villa", order_no: o.no, prefill: { name: o.ship_name, contact: o.ship_phone } });
}));
/** Mark the order that owns this Razorpay order as paid. The signature only proves the two Razorpay ids belong together,
    so the gateway order must also be the one we created for this order. Safe to call twice (browser + webhook). */
async function capture(gatewayOrder, paymentId, no) {
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE gateway_order_id = $1 FOR UPDATE", [gatewayOrder])).rows[0];
    if (!o || (no && o.no !== no)) throw bad("Payment doesn't match this order");
    if ((await c.query("SELECT 1 FROM payments WHERE reference = $1", [paymentId])).rowCount) return;
    if (o.status === "cancelled") {
      if (!(await c.query("SELECT 1 FROM notifications WHERE event = 'refund_due' AND payload->>'payment_id' = $1", [paymentId])).rowCount)
        await notify(c, { channel: "admin", event: "refund_due", message: `Payment ${paymentId} arrived after order ${o.no} was cancelled — refund it in Razorpay`, payload: { order_id: o.id, payment_id: paymentId } });
      return;
    }
    const due = round2(o.total - o.paid);
    if (due > 0) await recordPayment(c, { order: o, customer: { id: o.customer_id }, mode: "razorpay", amount: due, reference: paymentId });
    if (o.status === "new") {
      await c.query("UPDATE orders SET status = 'confirmed' WHERE id = $1", [o.id]);
      await c.query("INSERT INTO order_status_history(order_id, status, note) VALUES ($1,'confirmed','Payment received')", [o.id]);
    }
  });
}
/** Razorpay server-to-server webhook: confirms payments even if the customer closed the browser. */
r.post("/pay/razorpay/webhook", h(async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new HttpError(404, "Not found");
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(req.rawBody || "").digest("hex"));
  const got = Buffer.from(String(req.headers["x-razorpay-signature"] || ""));
  if (got.length !== expected.length || !crypto.timingSafeEqual(expected, got)) throw bad("Bad signature");
  const p = req.body.payload && req.body.payload.payment && req.body.payload.payment.entity;
  if (req.body.event === "payment.captured" && p && p.order_id) {
    if (await one("SELECT 1 FROM orders WHERE gateway_order_id = $1", [p.order_id])) await capture(p.order_id, p.id);
  }
  res.json({ ok: true });
}));
r.post("/pay/razorpay/verify", h(async (req, res) => {
  if (!RZP.secret) throw bad("Online payments aren't configured yet");
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, no } = req.body;
  const expected = crypto.createHmac("sha256", RZP.secret).update(`${razorpay_order_id}|${razorpay_payment_id}`).digest("hex");
  if (!razorpay_signature || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(razorpay_signature).padEnd(expected.length).slice(0, expected.length)))) throw bad("Payment could not be verified");
  await capture(razorpay_order_id, razorpay_payment_id, no);
  res.json({ ok: true });
}));
/** Development only (no Razorpay keys): simulate a successful online payment so the full flow can be tested locally. */
r.post("/pay/dev-confirm", h(async (req, res) => {
  if (RZP.key || !DEV) throw new HttpError(404, "Not found");
  await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE no = $1 AND channel = 'online' FOR UPDATE", [req.body.no])).rows[0];
    if (!o) throw bad("Order not found");
    if (o.ship_phone !== String(req.body.phone || "").replace(/\D/g, "").slice(-10)) throw bad("Order not found");
    if (o.paid >= o.total) return;
    await recordPayment(c, { order: o, customer: { id: o.customer_id }, mode: req.body.mode === "card" ? "card" : req.body.mode === "nb" ? "netbanking" : "upi", amount: round2(o.total - o.paid), reference: "DEV-TEST" });
    await c.query("UPDATE orders SET status = 'confirmed' WHERE id = $1 AND status = 'new'", [o.id]);
    await c.query("INSERT INTO order_status_history(order_id, status, note) VALUES ($1,'confirmed','Payment received (test mode)')", [o.id]);
  });
  res.json({ ok: true, test_mode: true });
}));

/* ---------- newsletter ---------- */
r.post("/newsletter", h(async (req, res) => {
  const email = String(req.body.email || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw bad("Enter a valid email address");
  rateLimit(`nl:${clientIp(req)}`, 5, 60 * 60000);
  await notify({ query: q }, { channel: "admin", event: "newsletter", message: `Newsletter sign-up: ${email}`, payload: { email } });
  res.json({ ok: true });
}));

/* ---------- marketplace: seller registration & portal ---------- */
r.post("/sellers/register", h(async (req, res) => {
  need(req.body, ["business_name", "name", "email", "phone", "password"]);
  rateLimit(`seller:${clientIp(req)}`, 5, 60 * 60000);
  if (String(req.body.password).length < 10) throw bad("Use at least 10 characters for the password");
  if (req.body.gstin && !isGstin(req.body.gstin)) throw bad("GSTIN doesn't look right");
  await tx(async (c) => {
    if ((await c.query("SELECT 1 FROM users WHERE lower(email) = lower($1)", [req.body.email])).rowCount) throw bad("An account with this email already exists");
    const n = (await c.query("SELECT count(*)::int + 1 AS n FROM vendors WHERE is_seller")).rows[0].n;
    const v = (await c.query(`INSERT INTO vendors(code, name, contact_person, phone, email, gstin, pan, city, state, is_seller, seller_status, commission_rate, bank_name, bank_account, ifsc, upi_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'pending',15,$10,$11,$12,$13) RETURNING id`,
      [`SEL-${String(n).padStart(3, "0")}`, req.body.business_name, req.body.name, req.body.phone, req.body.email, req.body.gstin ? String(req.body.gstin).toUpperCase() : null,
       req.body.pan || null, req.body.city || null, req.body.state || null, req.body.bank_name || null, req.body.bank_account || null, req.body.ifsc || null, req.body.upi_id || null])).rows[0];
    const role = (await c.query("SELECT id FROM roles WHERE name = 'Seller'")).rows[0];
    await c.query("INSERT INTO users(name, email, phone, password_hash, role_id, vendor_id, is_active) VALUES ($1,$2,$3,$4,$5,$6,false)",
      [req.body.name, req.body.email, req.body.phone, await bcrypt.hash(String(req.body.password), 10), role.id, v.id]);
    await notify(c, { channel: "admin", event: "seller_request", message: `New seller application: ${req.body.business_name}`, payload: { vendor_id: v.id } });
  });
  res.status(201).json({ ok: true, message: "Thank you — we'll review your application and email you once it's approved." });
}));

const seller = [staff("seller.portal"), (req, res, next) => (req.user.vendor_id ? next() : next(new HttpError(403, "This login isn't linked to a seller account")))];
r.get("/seller/summary", ...seller, h(async (req, res) => {
  const v = await one("SELECT id, code, name, commission_rate, seller_status FROM vendors WHERE id = $1", [req.user.vendor_id]);
  const k = await one(`SELECT count(DISTINCT o.id)::int AS orders, COALESCE(sum(oi.total), 0) AS sales, COALESCE(sum(oi.qty), 0)::int AS pieces
    FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id WHERE p.vendor_id = $1 AND o.status <> 'cancelled'`, [v.id]);
  const products = await one("SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'published')::int AS live, count(*) FILTER (WHERE status = 'pending_approval')::int AS pending FROM products WHERE vendor_id = $1", [v.id]);
  const payouts = await one("SELECT COALESCE(sum(payout) FILTER (WHERE status = 'paid'), 0) AS paid, COALESCE(sum(payout) FILTER (WHERE status = 'pending'), 0) AS pending FROM seller_settlements WHERE vendor_id = $1", [v.id]);
  res.json({ seller: v, ...k, products, payouts });
}));
r.get("/seller/products", ...seller, h(async (req, res) => {
  res.json(await all(`SELECT p.id, p.sku, p.name, p.price, p.mrp, p.status, p.fabric, p.color, c.name AS category,
      COALESCE((SELECT sum(qty) FROM stock WHERE product_id = p.id), 0)::int AS stock FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.vendor_id = $1 ORDER BY p.id DESC`, [req.user.vendor_id]));
}));
r.post("/seller/products", ...seller, h(async (req, res) => {
  need(req.body, ["name", "mrp", "price", "stock"]);
  if (Number(req.body.price) > Number(req.body.mrp)) throw bad("Selling price can't be more than MRP");
  const p = await tx(async (c) => {
    const n = (await c.query("SELECT count(*)::int + 1 AS n FROM products WHERE vendor_id = $1", [req.user.vendor_id])).rows[0].n;
    const v = (await c.query("SELECT code FROM vendors WHERE id = $1", [req.user.vendor_id])).rows[0];
    const max = (await c.query("SELECT COALESCE(max(id), 0) + 1 AS n FROM products")).rows[0].n;
    const { ean13 } = require("../util");
    const p = (await c.query(`INSERT INTO products(sku, barcode, name, category_id, fabric, color, occasion, description, mrp, price, cost_price, status, vendor_id, brand)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,'pending_approval',$11,$12) RETURNING *`,
      [`${v.code}-${String(n).padStart(4, "0")}`, ean13(210000000000 + max), req.body.name, req.body.category_id || null, req.body.fabric || null, req.body.color || null, req.body.occasion || null,
       req.body.description || null, round2(Number(req.body.mrp)), round2(Number(req.body.price)), req.user.vendor_id, req.body.brand || null])).rows[0];
    const shop = (await c.query("SELECT id FROM locations WHERE code = 'SHOP'")).rows[0].id;
    const qty = int(req.body.stock);
    if (qty > 0) {
      await c.query("INSERT INTO stock(product_id, location_id, qty) VALUES ($1,$2,$3)", [p.id, shop, qty]);
      await c.query("INSERT INTO stock_movements(product_id, location_id, qty_change, balance, type, note, user_id) VALUES ($1,$2,$3,$3,'opening','Seller stock',$4)", [p.id, shop, qty, req.user.id]);
    }
    await notify(c, { channel: "admin", event: "product_approval", message: `Seller product awaiting approval: ${p.name}`, payload: { product_id: p.id } });
    return p;
  });
  await log(req, "create", "seller_product", p.id);
  res.status(201).json(p);
}));
r.put("/seller/products/:id(\\d+)/stock", ...seller, h(async (req, res) => {
  const p = await one("SELECT id FROM products WHERE id = $1 AND vendor_id = $2", [req.params.id, req.user.vendor_id]);
  if (!p) throw new HttpError(404, "Product not found");
  const { moveStock } = require("../services");
  await tx(async (c) => {
    const shop = (await c.query("SELECT id FROM locations WHERE code = 'SHOP'")).rows[0].id;
    const cur = (await c.query("SELECT qty FROM stock WHERE product_id = $1 AND location_id = $2", [p.id, shop])).rows[0];
    const change = int(req.body.stock) - (cur ? cur.qty : 0);
    if (change) await moveStock(c, { product_id: p.id, location_id: shop, qty: change, type: "adjustment", note: "Seller stock update", user_id: req.user.id });
  });
  res.json({ ok: true });
}));
r.get("/seller/orders", ...seller, h(async (req, res) => {
  res.json(await all(`SELECT o.no, o.status, o.created_at, o.ship_city, o.ship_state, oi.name, oi.sku, oi.qty, oi.total FROM order_items oi JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id WHERE p.vendor_id = $1 ORDER BY o.id DESC LIMIT 500`, [req.user.vendor_id]));
}));
r.get("/seller/settlements", ...seller, h(async (req, res) => {
  res.json(await all("SELECT * FROM seller_settlements WHERE vendor_id = $1 ORDER BY id DESC", [req.user.vendor_id]));
}));

module.exports = r;
