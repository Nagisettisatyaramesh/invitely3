// POS billing, B2B / credit sales, quotations, order management, shipments, returns (incl. damaged), payments, invoices, customers.
const express = require("express");
const { q, one, all, tx } = require("../db");
const { h, pick, insert, update, range } = require("../http");
const { staff, log, assertLocation } = require("../auth");
const { createOrder, recordPayment, setOrderStatus, moveStock, post, notify, notifyCustomer, setting, PAY_ACCOUNT } = require("../services");
const { HttpError, bad, need, int, round2, isPhone, isGstin, gstIncluded } = require("../util");

const r = express.Router();

/* ---------- customers ---------- */
r.get("/customers", staff("customers.read", "pos.use"), h(async (req, res) => {
  const p = [], w = [];
  if (req.query.q) { p.push(`%${req.query.q}%`); w.push(`(c.name ILIKE $${p.length} OR c.phone ILIKE $${p.length} OR c.email ILIKE $${p.length} OR c.business_name ILIKE $${p.length})`); }
  if (req.query.type) { p.push(req.query.type); w.push(`c.type = $${p.length}`); }
  if (req.query.b2b_status) { p.push(req.query.b2b_status); w.push(`c.b2b_status = $${p.length}`); }
  res.json(await all(`SELECT c.*,
      (SELECT count(*)::int FROM orders o WHERE o.customer_id = c.id AND o.status <> 'cancelled') AS orders,
      (SELECT COALESCE(sum(total), 0) FROM orders o WHERE o.customer_id = c.id AND o.status NOT IN ('cancelled','returned')) AS spent,
      (SELECT COALESCE(sum(debit - credit), 0) FROM ledger_entries le WHERE le.account = 'receivable' AND le.party_type = 'customer' AND le.party_id = c.id) AS outstanding
    FROM customers c ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY c.id DESC LIMIT 1000`, p));
}));
r.get("/customers/:id(\\d+)", staff("customers.read", "pos.use"), h(async (req, res) => {
  const c = await one("SELECT * FROM customers WHERE id = $1", [req.params.id]);
  if (!c) throw new HttpError(404, "Customer not found");
  c.orders = await all("SELECT id, no, channel, status, payment_status, total, paid, created_at FROM orders WHERE customer_id = $1 ORDER BY id DESC", [c.id]);
  c.addresses = await all("SELECT * FROM customer_addresses WHERE customer_id = $1 ORDER BY is_default DESC, id", [c.id]);
  c.points = await all("SELECT * FROM loyalty_ledger WHERE customer_id = $1 ORDER BY id DESC LIMIT 100", [c.id]);
  c.wishlist = await all("SELECT p.id, p.name, p.sku, p.price FROM wishlists w JOIN products p ON p.id = w.product_id WHERE w.customer_id = $1", [c.id]);
  c.outstanding = (await one("SELECT COALESCE(sum(debit - credit), 0) AS v FROM ledger_entries WHERE account = 'receivable' AND party_type = 'customer' AND party_id = $1", [c.id])).v;
  c.referrals = await all("SELECT id, name, created_at FROM customers WHERE referred_by = $1", [c.id]);
  res.json(c);
}));
function cleanCustomer(b) {
  const d = pick(b, ["type", "name", "phone", "email", "business_name", "gstin", "b2b_status", "credit_limit", "tier"]);
  if (d.phone != null) { d.phone = String(d.phone).replace(/\D/g, "").slice(-10); if (!isPhone(d.phone)) throw bad("Enter a valid 10-digit mobile number"); }
  if (d.gstin) { d.gstin = String(d.gstin).toUpperCase(); if (!isGstin(d.gstin)) throw bad("GSTIN doesn't look right"); }
  return d;
}
r.post("/customers", staff("customers.write", "pos.use"), h(async (req, res) => {
  need(req.body, ["name", "phone"]);
  const d = cleanCustomer(req.body);
  if (!req.user.permissions.includes("customers.write") && !req.user.isSuper) { delete d.credit_limit; delete d.b2b_status; delete d.tier; }
  const exists = await one("SELECT * FROM customers WHERE phone = $1", [d.phone]);
  if (exists) return res.json(exists);
  const c = await one("INSERT INTO customers(type, name, phone, email, business_name, gstin, referral_code) VALUES (COALESCE($1,'retail'),$2,$3,$4,$5,$6,upper(substr(md5(random()::text), 1, 8))) RETURNING *",
    [d.type, d.name, d.phone, d.email || null, d.business_name || null, d.gstin || null]);
  await notify({ query: q }, { channel: "admin", event: "new_customer", message: `New customer: ${c.name} (${c.phone})`, payload: { id: c.id } });
  await log(req, "create", "customer", c.id);
  res.status(201).json(c);
}));
r.put("/customers/:id(\\d+)", staff("customers.write"), h(async (req, res) => {
  const before = await one("SELECT b2b_status FROM customers WHERE id = $1", [req.params.id]);
  const c = await update({ query: q }, "customers", req.params.id, cleanCustomer(req.body));
  if (before && before.b2b_status !== "approved" && c.b2b_status === "approved") {
    await q("UPDATE customers SET type = 'b2b' WHERE id = $1", [c.id]);
    await notifyCustomer({ query: q }, c, "b2b_approved", "Vastraa Villa: your retailer account is approved. Wholesale prices are now visible when you sign in.");
  }
  await log(req, "update", "customer", c.id, req.body);
  res.json(c);
}));
/** Manual loyalty points / store credit adjustment. */
r.post("/customers/:id(\\d+)/adjust", staff("customers.write"), h(async (req, res) => {
  need(req.body, ["reason"]);
  await tx(async (c) => {
    const pts = int(req.body.points), credit = round2(Number(req.body.store_credit || 0));
    if (pts) {
      const r2 = await c.query("UPDATE customers SET loyalty_points = loyalty_points + $2 WHERE id = $1 AND loyalty_points + $2 >= 0", [req.params.id, pts]);
      if (!r2.rowCount) throw bad("Not enough points");
      await c.query("INSERT INTO loyalty_ledger(customer_id, points, reason) VALUES ($1,$2,$3)", [req.params.id, pts, req.body.reason]);
    }
    if (credit) {
      const r2 = await c.query("UPDATE customers SET store_credit = store_credit + $2 WHERE id = $1 AND store_credit + $2 >= 0", [req.params.id, credit]);
      if (!r2.rowCount) throw bad("Not enough store credit");
      await post(c, { party_type: "customer", party_id: Number(req.params.id), ref_type: "store_credit", ref_id: req.params.id, narration: req.body.reason,
        lines: credit > 0 ? [{ account: "discounts", debit: credit }, { account: "store_credit", credit }] : [{ account: "store_credit", debit: -credit }, { account: "discounts", credit: -credit }] });
    }
  });
  await log(req, "adjust", "customer", req.params.id, req.body);
  res.json({ ok: true });
}));
/** Redeem loyalty points into store credit. */
r.post("/customers/:id(\\d+)/redeem", staff("pos.use", "customers.write"), h(async (req, res) => {
  const pts = int(req.body.points);
  if (!(pts > 0)) throw bad("Enter points to redeem");
  const out = await tx(async (c) => {
    const loyalty = (await setting(c, "loyalty")) || { rupee_per_point: 1 };
    const value = round2(pts * (loyalty.rupee_per_point || 1));
    const r2 = await c.query("UPDATE customers SET loyalty_points = loyalty_points - $2, store_credit = store_credit + $3 WHERE id = $1 AND loyalty_points >= $2 RETURNING store_credit", [req.params.id, pts, value]);
    if (!r2.rowCount) throw bad("Not enough points");
    await c.query("INSERT INTO loyalty_ledger(customer_id, points, reason) VALUES ($1,$2,'Redeemed to store credit')", [req.params.id, -pts]);
    await post(c, { party_type: "customer", party_id: Number(req.params.id), ref_type: "redeem", ref_id: req.params.id, narration: `Redeemed ${pts} points`,
      lines: [{ account: "discounts", debit: value }, { account: "store_credit", credit: value }] });
    return { value, store_credit: r2.rows[0].store_credit };
  });
  await log(req, "redeem", "customer", req.params.id, { points: pts });
  res.json(out);
}));

/* ---------- POS & exhibition billing ---------- */
r.post("/pos/sale", staff("pos.use"), h(async (req, res) => {
  need(req.body, ["items", "payments"]);
  if (req.body.location_id) assertLocation(req, req.body.location_id);
  const loc = req.body.location_id ? await one("SELECT type FROM locations WHERE id = $1", [req.body.location_id]) : null;
  const order = await tx((c) => createOrder(c, {
    channel: loc && loc.type === "exhibition" ? "exhibition" : "pos", customer_id: req.body.customer_id || null, location_id: req.body.location_id || (req.user.scope ? req.user.scope[0] : null),
    items: req.body.items, coupon: req.body.coupon || null, payments: req.body.payments, manual_discount: req.body.manual_discount, voucher_code: req.body.voucher_code,
    gstin: req.body.gstin, notes: req.body.notes, user_id: req.user.id, status: "delivered"
  }));
  await log(req, "pos_sale", "order", order.no, { total: order.total });
  res.status(201).json(order);
}));

/* ---------- B2B / credit sales to approved retailers ---------- */
r.post("/sales/b2b", staff("sales.write"), h(async (req, res) => {
  need(req.body, ["customer_id", "items"]);
  const order = await tx((c) => createOrder(c, {
    channel: "b2b", customer_id: req.body.customer_id, location_id: req.body.location_id, items: req.body.items, payments: req.body.payments || [],
    manual_discount: req.body.manual_discount, notes: req.body.notes, user_id: req.user.id, status: req.body.status || "confirmed", ship: req.body.ship
  }));
  await log(req, "b2b_sale", "order", order.no, { total: order.total });
  res.status(201).json(order);
}));

/* ---------- quotations ---------- */
r.get("/sales/quotations", staff("sales.read"), h(async (req, res) => {
  res.json(await all("SELECT qt.*, c.name AS customer, c.phone, o.no AS order_no FROM quotations qt LEFT JOIN customers c ON c.id = qt.customer_id LEFT JOIN orders o ON o.id = qt.order_id ORDER BY qt.id DESC LIMIT 300"));
}));
r.post("/sales/quotations", staff("sales.write"), h(async (req, res) => {
  need(req.body, ["items"]);
  const items = [];
  for (const i of req.body.items) {
    const p = await one("SELECT id, name, sku, price FROM products WHERE id = $1", [i.product_id]);
    if (!p) throw bad("Product not found");
    items.push({ product_id: p.id, name: p.name, sku: p.sku, qty: int(i.qty) || 1, price: i.price != null ? round2(Number(i.price)) : p.price });
  }
  const total = round2(items.reduce((s, i) => s + i.qty * i.price, 0));
  const x = await one("INSERT INTO quotations(no, customer_id, items, total, valid_until, user_id) VALUES (next_doc_no('QT'),$1,$2,$3,$4,$5) RETURNING *",
    [req.body.customer_id || null, JSON.stringify(items), total, req.body.valid_until || null, req.user.id]);
  await log(req, "create", "quotation", x.no);
  res.status(201).json(x);
}));
/** Convert quotation → sales order (B2B for approved retailers, otherwise POS-style sale with given payments). */
r.post("/sales/quotations/:id(\\d+)/convert", staff("sales.write"), h(async (req, res) => {
  const order = await tx(async (c) => {
    const qt = (await c.query("SELECT * FROM quotations WHERE id = $1 FOR UPDATE", [req.params.id])).rows[0];
    if (!qt || qt.status !== "open") throw bad("Quotation is not open");
    const cust = qt.customer_id ? (await c.query("SELECT * FROM customers WHERE id = $1", [qt.customer_id])).rows[0] : null;
    const b2b = cust && cust.type === "b2b" && cust.b2b_status === "approved";
    const o = await createOrder(c, { channel: b2b ? "b2b" : "pos", customer_id: qt.customer_id, location_id: req.body.location_id, items: qt.items.map((i) => ({ product_id: i.product_id, qty: i.qty, price: i.price })),
      payments: req.body.payments || [], user_id: req.user.id, status: b2b ? "confirmed" : "delivered", notes: `From quotation ${qt.no}` });
    await c.query("UPDATE quotations SET status = 'converted', order_id = $2 WHERE id = $1", [qt.id, o.id]);
    return o;
  });
  await log(req, "convert", "quotation", req.params.id, { order: order.no });
  res.status(201).json(order);
}));
r.put("/sales/quotations/:id(\\d+)", staff("sales.write"), h(async (req, res) => {
  res.json(await update({ query: q }, "quotations", req.params.id, pick(req.body, ["status", "valid_until"])));
}));

/* ---------- orders (all channels) ---------- */
r.get("/orders", staff("orders.read", "sales.read"), h(async (req, res) => {
  const p = [], w = [];
  for (const k of ["channel", "status", "payment_status", "customer_id", "location_id"]) if (req.query[k]) { p.push(req.query[k]); w.push(`o.${k} = $${p.length}`); }
  if (req.user.scope) { p.push(req.user.scope); w.push(`o.location_id = ANY($${p.length})`); }
  if (req.query.q) { p.push(`%${req.query.q}%`); w.push(`(o.no ILIKE $${p.length} OR o.ship_name ILIKE $${p.length} OR o.ship_phone ILIKE $${p.length})`); }
  if (req.query.from) { p.push(req.query.from); w.push(`o.created_at >= $${p.length}::date`); }
  if (req.query.to) { p.push(req.query.to); w.push(`o.created_at < $${p.length}::date + 1`); }
  res.json(await all(`SELECT o.*, c.name AS customer, l.name AS location, i.no AS invoice_no,
      (SELECT sum(qty)::int FROM order_items WHERE order_id = o.id) AS pieces
    FROM orders o LEFT JOIN customers c ON c.id = o.customer_id JOIN locations l ON l.id = o.location_id LEFT JOIN invoices i ON i.order_id = o.id
    ${w.length ? "WHERE " + w.join(" AND ") : ""} ORDER BY o.id DESC LIMIT 1000`, p));
}));
async function orderDetail(id) {
  const o = await one(`SELECT o.*, c.name AS customer, c.phone AS customer_phone, c.email AS customer_email, c.business_name, l.name AS location, u.name AS created_by_name
    FROM orders o LEFT JOIN customers c ON c.id = o.customer_id JOIN locations l ON l.id = o.location_id LEFT JOIN users u ON u.id = o.created_by WHERE o.id = $1`, [id]);
  if (!o) throw new HttpError(404, "Order not found");
  o.items = await all("SELECT * FROM order_items WHERE order_id = $1 ORDER BY id", [id]);
  o.history = await all("SELECT h.*, u.name AS user_name FROM order_status_history h LEFT JOIN users u ON u.id = h.user_id WHERE order_id = $1 ORDER BY h.id", [id]);
  o.payments = await all("SELECT * FROM payments WHERE order_id = $1 ORDER BY id", [id]);
  o.shipments = await all("SELECT * FROM shipments WHERE order_id = $1 ORDER BY id", [id]);
  o.invoice = await one("SELECT * FROM invoices WHERE order_id = $1", [id]);
  o.returns = await all("SELECT * FROM sales_returns WHERE order_id = $1 ORDER BY id", [id]);
  return o;
}
r.get("/orders/:id(\\d+)", staff("orders.read", "sales.read"), h(async (req, res) => res.json(await orderDetail(req.params.id))));
r.put("/orders/:id(\\d+)/status", staff("orders.write"), h(async (req, res) => {
  need(req.body, ["status"]);
  await tx((c) => setOrderStatus(c, req.params.id, req.body.status, { note: req.body.note, user_id: req.user.id }));
  await log(req, "status", "order", req.params.id, req.body);
  res.json(await orderDetail(req.params.id));
}));

/* ---------- shipments (courier + AWB + tracking) ---------- */
const COURIERS = {
  Delhivery: "https://www.delhivery.com/track/package/{awb}",
  "Blue Dart": "https://www.bluedart.com/tracking?awb={awb}",
  DTDC: "https://www.dtdc.in/tracking.asp?awb={awb}",
  Shiprocket: "https://shiprocket.co/tracking/{awb}",
  "India Post": "https://www.indiapost.gov.in/_layouts/15/dop.portal.tracking/trackconsignment.aspx?awb={awb}",
  "Store pickup": ""
};
r.get("/couriers", staff(), h(async (req, res) => res.json(Object.keys(COURIERS).map((name) => ({ name, integrated: name === "Shiprocket" && !!process.env.SHIPROCKET_EMAIL })))));
r.post("/orders/:id(\\d+)/shipments", staff("orders.write"), h(async (req, res) => {
  need(req.body, ["courier"]);
  if (!(req.body.courier in COURIERS)) throw bad("Unknown courier");
  const s = await tx(async (c) => {
    const awb = req.body.awb ? String(req.body.awb).trim() : null;
    const url = awb && COURIERS[req.body.courier] ? COURIERS[req.body.courier].replace("{awb}", encodeURIComponent(awb)) : null;
    const s = (await c.query("INSERT INTO shipments(order_id, courier, awb, tracking_url, status, shipped_at, events) VALUES ($1,$2,$3,$4,'shipped',now(),$5) RETURNING *",
      [req.params.id, req.body.courier, awb, url, JSON.stringify([{ at: new Date(), status: "Shipped", note: `Handed to ${req.body.courier}${awb ? " · AWB " + awb : ""}` }])])).rows[0];
    const o = (await c.query("SELECT status FROM orders WHERE id = $1", [req.params.id])).rows[0];
    if (["new", "confirmed", "packed"].includes(o.status)) await setOrderStatus(c, req.params.id, "shipped", { note: `${req.body.courier}${awb ? " AWB " + awb : ""}`, user_id: req.user.id });
    return s;
  });
  await log(req, "ship", "order", req.params.id, req.body);
  res.status(201).json(s);
}));
r.post("/shipments/:id(\\d+)/events", staff("orders.write"), h(async (req, res) => {
  need(req.body, ["status"]);
  const s = await tx(async (c) => {
    const s = (await c.query("UPDATE shipments SET status = $2, events = events || $3::jsonb, delivered_at = CASE WHEN $2 = 'delivered' THEN now() ELSE delivered_at END WHERE id = $1 RETURNING *",
      [req.params.id, req.body.status, JSON.stringify([{ at: new Date(), status: req.body.status, note: req.body.note || "" }])])).rows[0];
    if (!s) throw new HttpError(404, "Shipment not found");
    if (req.body.status === "delivered") await setOrderStatus(c, s.order_id, "delivered", { note: "Delivered by courier", user_id: req.user.id });
    return s;
  });
  res.json(s);
}));

/* ---------- payments against orders / customer accounts ---------- */
r.post("/payments", staff("sales.write", "pos.use", "accounts.write"), h(async (req, res) => {
  need(req.body, ["amount", "mode"]);
  await tx(async (c) => {
    const order = req.body.order_id ? (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [req.body.order_id])).rows[0] : null;
    if (req.body.order_id && !order) throw bad("Order not found");
    const cid = order ? order.customer_id : req.body.customer_id;
    if (!order && !cid) throw bad("Choose an order or a customer");
    if (order && round2(Number(req.body.amount)) > round2(order.total - order.paid) + 0.01) throw bad(`Only ₹${round2(order.total - order.paid)} is due on this order`);
    const customer = cid ? (await c.query("SELECT * FROM customers WHERE id = $1", [cid])).rows[0] : null;
    await recordPayment(c, { order, customer, mode: req.body.mode, amount: req.body.amount, reference: req.body.reference, user_id: req.user.id, voucher_code: req.body.voucher_code });
    await notify(c, { channel: "admin", event: "payment", message: `Payment ₹${Number(req.body.amount).toLocaleString("en-IN")} (${req.body.mode}) received${order ? " for " + order.no : ""}.` });
  });
  await log(req, "payment", req.body.order_id ? "order" : "customer", req.body.order_id || req.body.customer_id, req.body);
  res.status(201).json({ ok: true });
}));

/* ---------- sales returns: resellable → back to stock, damaged → Damaged goods location ---------- */
r.get("/sales/returns", staff("sales.read", "orders.read"), h(async (req, res) => {
  res.json(await all("SELECT sr.*, o.no AS order_no, c.name AS customer, l.name AS location FROM sales_returns sr JOIN orders o ON o.id = sr.order_id LEFT JOIN customers c ON c.id = sr.customer_id JOIN locations l ON l.id = sr.location_id ORDER BY sr.id DESC LIMIT 500"));
}));
r.post("/sales/returns", staff("sales.write", "orders.write"), h(async (req, res) => {
  need(req.body, ["order_id", "items", "condition", "refund_mode"]);
  if (!["resellable", "damaged"].includes(req.body.condition)) throw bad("Condition must be resellable or damaged");
  const sr = await tx(async (c) => {
    const o = (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [req.body.order_id])).rows[0];
    if (!o) throw bad("Order not found");
    if (o.status === "cancelled") throw bad("This order was cancelled");
    const damagedLoc = (await c.query("SELECT id FROM locations WHERE code = 'DAMAGED'")).rows[0];
    const toLoc = req.body.condition === "damaged" && damagedLoc ? damagedLoc.id : req.body.location_id || o.location_id;
    let amount = 0, tax = 0, cogs = 0;
    const lines = [];
    for (const it of req.body.items) {
      const qty = int(it.qty);
      if (!(qty > 0)) continue;
      const oi = (await c.query("SELECT * FROM order_items WHERE id = $1 AND order_id = $2 FOR UPDATE", [it.order_item_id, o.id])).rows[0];
      if (!oi) throw bad("Item is not on this order");
      if (oi.returned_qty + qty > oi.qty) throw bad(`Only ${oi.qty - oi.returned_qty} of ${oi.name} can be returned`);
      await c.query("UPDATE order_items SET returned_qty = returned_qty + $2 WHERE id = $1", [oi.id, qty]);
      const amt = round2((oi.total / oi.qty) * qty);
      amount += amt; tax += gstIncluded(amt, oi.gst_rate);
      cogs += (await c.query("SELECT cost_price FROM products WHERE id = $1", [oi.product_id])).rows[0].cost_price * qty;
      lines.push({ order_item_id: oi.id, product_id: oi.product_id, name: oi.name, qty, amount: amt });
    }
    if (!lines.length) throw bad("Choose at least one item to return");
    amount = round2(amount); tax = round2(tax);
    const sr = (await c.query(`INSERT INTO sales_returns(no, order_id, customer_id, location_id, condition, reason, refund_mode, amount, items, user_id)
      VALUES (next_doc_no('SRN'),$1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [o.id, o.customer_id, toLoc, req.body.condition, req.body.reason || null, req.body.refund_mode, amount, JSON.stringify(lines), req.user.id])).rows[0];
    for (const l of lines) await moveStock(c, { product_id: l.product_id, location_id: toLoc, qty: l.qty, type: req.body.condition === "damaged" ? "damaged_return" : "sale_return", ref_type: "sales_return", ref_id: sr.no, note: req.body.reason, user_id: req.user.id });

    // reverse the sale: Dr sales returns + GST output, Cr receivable; then settle the refund
    await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "sales_return", ref_id: sr.no, narration: `Return ${sr.no} against ${o.no} (${req.body.condition})`,
      lines: [{ account: "sales_returns", debit: round2(amount - tax) }, { account: "gst_output", debit: tax }, { account: "receivable", credit: amount, party: true }] });
    await post(c, { ref_type: "sales_return", ref_id: sr.no, narration: `Stock back ${sr.no}`, lines: [{ account: req.body.condition === "damaged" ? "damaged_stock" : "inventory", debit: round2(cogs) }, { account: "cogs", credit: round2(cogs) }] });
    const mode = req.body.refund_mode;
    if (mode === "store_credit") {
      if (!o.customer_id) throw bad("Store credit needs a customer on the order");
      await c.query("UPDATE customers SET store_credit = store_credit + $2 WHERE id = $1", [o.customer_id, amount]);
      await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "sales_return", ref_id: sr.no, narration: "Refund as store credit",
        lines: [{ account: "receivable", debit: amount, party: true }, { account: "store_credit", credit: amount }] });
    } else if (mode !== "adjust_balance") {
      const acct = mode === "cash" ? "cash" : "bank";
      await c.query("INSERT INTO payments(order_id, customer_id, amount, mode, reference, status, user_id) VALUES ($1,$2,$3,$4,$5,'refunded',$6)",
        [o.id, o.customer_id, -amount, mode === "original" ? "bank" : mode, `Refund ${sr.no}`, req.user.id]);
      await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "sales_return", ref_id: sr.no, narration: `Refund paid (${mode})`,
        lines: [{ account: "receivable", debit: amount, party: true }, { account: acct, credit: amount }] });
    }
    // loyalty points earned on the returned value are taken back
    if (o.customer_id) {
      const pts = Math.floor(amount / 100);
      if (pts) {
        await c.query("UPDATE customers SET loyalty_points = GREATEST(loyalty_points - $2, 0) WHERE id = $1", [o.customer_id, pts]);
        await c.query("INSERT INTO loyalty_ledger(customer_id, points, reason, ref) VALUES ($1,$2,'Return',$3)", [o.customer_id, -pts, sr.no]);
      }
    }
    const left = (await c.query("SELECT COALESCE(sum(qty - returned_qty), 0)::int AS n FROM order_items WHERE order_id = $1", [o.id])).rows[0].n;
    if (!left) {
      await c.query("UPDATE orders SET status = 'returned' WHERE id = $1", [o.id]);
      await c.query("INSERT INTO order_status_history(order_id, status, note, user_id) VALUES ($1,'returned',$2,$3)", [o.id, sr.no, req.user.id]);
    }
    return sr;
  });
  await log(req, "create", "sales_return", sr.no, req.body);
  res.status(201).json(sr);
}));

/* ---------- invoice (print view data) ---------- */
r.get("/invoices/:no", staff("sales.read", "orders.read", "pos.use"), h(async (req, res) => {
  const inv = await one("SELECT * FROM invoices WHERE no = $1 OR order_id = (SELECT id FROM orders WHERE no = $1)", [req.params.no]);
  if (!inv) throw new HttpError(404, "Invoice not found");
  const order = await orderDetail(inv.order_id);
  const store = (await one("SELECT value FROM settings WHERE key = 'store'")).value;
  const terms = ((await one("SELECT value FROM settings WHERE key = 'invoice'")) || { value: {} }).value.terms;
  // HSN summary for the invoice
  const hsn = {};
  for (const it of order.items) {
    const k = `${it.hsn_code}|${it.gst_rate}`;
    hsn[k] = hsn[k] || { hsn: it.hsn_code, rate: it.gst_rate, taxable: 0, tax: 0 };
    hsn[k].taxable = round2(hsn[k].taxable + it.total - it.tax); hsn[k].tax = round2(hsn[k].tax + it.tax);
  }
  res.json({ invoice: inv, order, store, terms, hsn: Object.values(hsn) });
}));

module.exports = r;
