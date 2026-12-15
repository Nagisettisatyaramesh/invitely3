// Core business logic shared by online checkout, POS, B2B sales, purchasing and returns.
// Every function that changes data takes a transaction client `c` (see db.tx).
const { round2, gstIncluded, bad, HttpError } = require("./util");

/* ------------------------------------------------------------------ settings */
async function setting(c, key) {
  const r = await c.query("SELECT value FROM settings WHERE key = $1", [key]);
  return r.rows[0] ? r.rows[0].value : null;
}

/* ------------------------------------------------------------------ stock */
/** Change stock at one location and record the movement. Throws if it would go negative. */
async function moveStock(c, { product_id, location_id, qty, type, ref_type, ref_id, note, user_id }) {
  await c.query("INSERT INTO stock(product_id, location_id, qty) VALUES ($1,$2,0) ON CONFLICT DO NOTHING", [product_id, location_id]);
  const cur = (await c.query("SELECT s.qty, p.name, p.sku FROM stock s JOIN products p ON p.id = s.product_id WHERE s.product_id = $1 AND s.location_id = $2 FOR UPDATE OF s",
    [product_id, location_id])).rows[0];
  const balance = cur.qty + qty;
  if (balance < 0) throw new HttpError(409, `Not enough stock for ${cur.name} (${cur.sku}): ${cur.qty} available`);
  await c.query("UPDATE stock SET qty = $3 WHERE product_id = $1 AND location_id = $2", [product_id, location_id, balance]);
  await c.query(`INSERT INTO stock_movements(product_id, location_id, qty_change, balance, type, ref_type, ref_id, note, user_id)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [product_id, location_id, qty, balance, type, ref_type || null, ref_id == null ? null : String(ref_id), note || null, user_id || null]);
  await syncProductStatus(c, product_id);
  if (qty < 0) await checkLowStock(c, product_id, location_id, balance);
  return balance;
}

/** Published ⇄ out_of_stock follows sellable stock (shop + godown). Drafts and archived items are left alone. */
async function syncProductStatus(c, product_id) {
  const r = (await c.query(`SELECT p.status, COALESCE(sum(s.qty) FILTER (WHERE l.type IN ('shop','godown')), 0)::int AS qty
      FROM products p LEFT JOIN stock s ON s.product_id = p.id LEFT JOIN locations l ON l.id = s.location_id
      WHERE p.id = $1 GROUP BY p.status`, [product_id])).rows[0];
  if (!r) return;
  if (r.status === "published" && r.qty === 0) await c.query("UPDATE products SET status = 'out_of_stock', updated_at = now() WHERE id = $1", [product_id]);
  if (r.status === "out_of_stock" && r.qty > 0) await c.query("UPDATE products SET status = 'published', updated_at = now() WHERE id = $1", [product_id]);
}

async function checkLowStock(c, product_id, location_id, balance) {
  const r = (await c.query(`SELECT s.reorder_level, p.name, p.sku, l.name AS loc, l.type FROM stock s JOIN products p ON p.id = s.product_id
      JOIN locations l ON l.id = s.location_id WHERE s.product_id = $1 AND s.location_id = $2`, [product_id, location_id])).rows[0];
  if (!r || !["shop", "godown"].includes(r.type)) return;
  if (balance === 0) await notify(c, { channel: "admin", event: "out_of_stock", message: `${r.name} (${r.sku}) is out of stock at ${r.loc}.`, payload: { product_id, location_id } });
  else if (balance <= r.reorder_level) await notify(c, { channel: "admin", event: "low_stock", message: `${r.name} (${r.sku}) is low at ${r.loc}: ${balance} left.`, payload: { product_id, location_id } });
}

/* ------------------------------------------------------------------ ledger */
const PAY_ACCOUNT = { cash: "cash", upi: "bank", card: "bank", wallet: "bank", netbanking: "bank", razorpay: "bank", bank: "bank", cheque: "bank", cod: "cash", store_credit: "store_credit", voucher: "gift_vouchers" };

/** Post a balanced journal entry. lines: [{account, debit?, credit?}] */
async function post(c, { lines, party_type, party_id, ref_type, ref_id, narration, date }) {
  const dr = round2(lines.reduce((s, l) => s + (l.debit || 0), 0));
  const cr = round2(lines.reduce((s, l) => s + (l.credit || 0), 0));
  if (Math.abs(dr - cr) > 0.01) throw new Error(`Unbalanced journal ${ref_type} ${ref_id}: Dr ${dr} ≠ Cr ${cr}`);
  for (const l of lines) {
    if (!round2(l.debit || 0) && !round2(l.credit || 0)) continue;
    await c.query(`INSERT INTO ledger_entries(entry_date, account, debit, credit, party_type, party_id, ref_type, ref_id, narration)
                   VALUES (COALESCE($1::date, current_date),$2,$3,$4,$5,$6,$7,$8,$9)`,
      [date || null, l.account, round2(l.debit || 0), round2(l.credit || 0), l.party ? party_type : null, l.party ? party_id : null, ref_type, String(ref_id), narration]);
  }
}

/* ------------------------------------------------------------------ notifications */
/** Queue a notification. Without provider keys messages are stored with status 'logged' (development). */
async function notify(c, { channel, recipient, event, message, payload }) {
  const providers = { sms: process.env.SMS_API_KEY, whatsapp: process.env.WHATSAPP_API_KEY, email: process.env.SMTP_URL, push: process.env.PUSH_KEY };
  const status = channel === "admin" ? "queued" : providers[channel] ? "queued" : "logged";
  await c.query("INSERT INTO notifications(channel, recipient, event, message, payload, status) VALUES ($1,$2,$3,$4,$5,$6)",
    [channel, recipient || null, event, message, payload || null, status]);
}
async function notifyCustomer(c, customer, event, message, payload) {
  if (!customer) return;
  await notify(c, { channel: "sms", recipient: customer.phone, event, message, payload });
  await notify(c, { channel: "whatsapp", recipient: customer.phone, event, message, payload });
  if (customer.email) await notify(c, { channel: "email", recipient: customer.email, event, message, payload });
}

/* ------------------------------------------------------------------ pricing */
const today = () => new Date().toISOString().slice(0, 10);
const activeOn = (alias) => `${alias}.active AND (${alias}.starts_on IS NULL OR ${alias}.starts_on <= current_date) AND (${alias}.ends_on IS NULL OR ${alias}.ends_on >= current_date)`;

/** Unit price for a product on a channel: price list (festival/branch/wholesale) beats base price; product/category discounts then apply. */
async function unitPrice(c, p, { channel, location_id, customer }) {
  let price = p.price;
  const lists = (await c.query(`SELECT pl.type, pli.price FROM price_list_items pli JOIN price_lists pl ON pl.id = pli.price_list_id
      WHERE pli.product_id = $1 AND ${activeOn("pl")} AND (pl.location_id IS NULL OR pl.location_id = $2)`, [p.id, location_id])).rows;
  const isB2B = channel === "b2b" || (customer && customer.type === "b2b" && customer.b2b_status === "approved");
  if (isB2B) {
    const w = lists.find((l) => l.type === "wholesale");
    return { price: w ? w.price : p.wholesale_price || p.price, discount_name: "Wholesale" };
  }
  const special = lists.filter((l) => l.type !== "wholesale").sort((a, b) => a.price - b.price)[0];
  if (special && special.price < price) price = special.price;
  const d = (await c.query(`SELECT name, kind, value FROM discounts d WHERE ${activeOn("d")}
      AND ((scope = 'product' AND product_id = $1) OR (scope = 'category' AND category_id IN ($2, $3)))`, [p.id, p.category_id, p.subcategory_id || 0])).rows;
  let best = price, name = null;
  for (const x of d) {
    const v = x.kind === "percent" ? round2(price * (1 - x.value / 100)) : round2(price - x.value);
    if (v < best) { best = Math.max(v, 0); name = x.name; }
  }
  return { price: best, discount_name: name };
}

async function shippingQuote(c, pincode, subtotal, method = "std") {
  const zones = (await c.query("SELECT * FROM shipping_zones ORDER BY sort")).rows;
  const z = zones.find((z) => z.pincode_prefixes.some((pre) => String(pincode || "").startsWith(pre))) || zones.find((z) => !z.pincode_prefixes.length) || zones[zones.length - 1];
  if (!z) return { zone: null, rate: 0, eta_days: 5 };
  const rate = method === "exp" ? z.express_rate ?? z.standard_rate : z.free_above != null && subtotal >= z.free_above ? 0 : z.standard_rate;
  return { zone: z.name, rate, eta_days: method === "exp" ? Math.max(1, z.eta_days - 2) : z.eta_days, free_above: z.free_above };
}

/** Validates a coupon for a cart; returns { coupon, discount } or throws. */
async function applyCoupon(c, code, subtotal, customer) {
  const cp = (await c.query(`SELECT * FROM coupons cp WHERE upper(code) = upper($1) AND ${activeOn("cp")}`, [code])).rows[0];
  if (!cp) throw bad("That coupon code isn't valid.");
  if (cp.usage_limit != null && cp.used_count >= cp.usage_limit) throw bad("This coupon has been fully used.");
  if (subtotal < cp.min_order) throw bad(`This coupon needs an order of at least ₹${cp.min_order.toLocaleString("en-IN")}.`);
  if (cp.first_order_only && customer) {
    const n = (await c.query("SELECT count(*)::int n FROM orders WHERE customer_id = $1 AND status <> 'cancelled'", [customer.id])).rows[0].n;
    if (n) throw bad("This coupon is for your first order only.");
  }
  let discount = cp.kind === "percent" ? round2((subtotal * cp.value) / 100) : cp.value;
  if (cp.max_discount != null) discount = Math.min(discount, cp.max_discount);
  return { coupon: cp, discount: Math.min(round2(discount), subtotal) };
}

/** Best active cart-level discount. */
async function cartDiscount(c, subtotal) {
  const d = (await c.query(`SELECT * FROM discounts d WHERE scope = 'cart' AND ${activeOn("d")} AND min_cart <= $1`, [subtotal])).rows;
  let best = { amount: 0, name: null };
  for (const x of d) {
    const a = x.kind === "percent" ? round2((subtotal * x.value) / 100) : x.value;
    if (a > best.amount) best = { amount: Math.min(a, subtotal), name: x.name };
  }
  return best;
}

/* ------------------------------------------------------------------ orders */
/**
 * Create an order (online, POS, B2B or exhibition), reserve stock, raise the GST invoice, record payments and post the ledger.
 * input: { channel, customer_id, location_id, items: [{product_id, qty, price?}], coupon, payments: [{mode, amount, reference}],
 *          ship: {name, phone, line1, line2, city, state, pincode, method}, gstin, notes, user_id, manual_discount, voucher_code, status }
 */
async function createOrder(c, input) {
  const { channel, items, user_id } = input;
  if (!Array.isArray(items) || !items.length) throw bad("Add at least one item");
  const customer = input.customer_id ? (await c.query("SELECT * FROM customers WHERE id = $1", [input.customer_id])).rows[0] : null;
  if (input.customer_id && !customer) throw bad("Customer not found");
  if (channel === "b2b" && (!customer || customer.type !== "b2b" || customer.b2b_status !== "approved")) throw bad("B2B sales need an approved retailer account");
  const location_id = input.location_id || (await c.query("SELECT id FROM locations WHERE code = 'SHOP'")).rows[0].id;
  const store = await setting(c, "store");

  // The website sells shop + godown stock together, so bring any shortfall over from the godown first.
  if (channel === "online") {
    const want = new Map();
    for (const it of items) want.set(Number(it.product_id), (want.get(Number(it.product_id)) || 0) + Math.max(0, Math.trunc(Number(it.qty)) || 0));
    for (const [pid, qty] of [...want].sort((a, b) => a[0] - b[0])) {
      const rows = (await c.query("SELECT s.location_id, s.qty FROM stock s JOIN locations l ON l.id = s.location_id WHERE s.product_id = $1 AND (l.id = $2 OR l.type IN ('shop','godown')) FOR UPDATE OF s", [pid, location_id])).rows;
      let short = qty - (rows.find((x) => x.location_id === location_id) || { qty: 0 }).qty;
      if (short <= 0 || rows.reduce((t, x) => t + x.qty, 0) < qty) continue; // moveStock reports a real shortage
      for (const x of rows.filter((x) => x.location_id !== location_id && x.qty > 0)) {
        const n = Math.min(short, x.qty);
        if (n <= 0) break;
        await moveStock(c, { product_id: pid, location_id: x.location_id, qty: -n, type: "transfer_out", ref_type: "online", note: "Moved to shop for an online order" });
        await moveStock(c, { product_id: pid, location_id, qty: n, type: "transfer_in", ref_type: "online", note: "Received for an online order" });
        short -= n;
      }
    }
  }

  // lines
  const lines = [];
  for (const it of items) {
    const qty = Math.trunc(Number(it.qty));
    if (!(qty > 0)) throw bad("Quantity must be at least 1");
    const p = (await c.query("SELECT * FROM products WHERE id = $1", [it.product_id])).rows[0];
    if (!p) throw bad(`Product ${it.product_id} not found`);
    if (channel === "online" && !["published"].includes(p.status)) throw bad(`${p.name} is not available online`);
    let { price } = await unitPrice(c, p, { channel, location_id, customer });
    // staff may override the unit price at POS / B2B (recorded on the line)
    if (it.price != null && channel !== "online") {
      const v = round2(Number(it.price));
      if (!(v >= 0)) throw bad("Invalid price");
      price = v;
    }
    lines.push({ p, qty, price, gross: round2(price * qty) });
  }
  const subtotal = round2(lines.reduce((s, l) => s + l.gross, 0));

  // order-level discounts: coupon (online / POS), automatic cart discount, manual POS discount
  let discount = 0, coupon_code = null, coupon_id = null;
  if (input.coupon) {
    const r = await applyCoupon(c, input.coupon, subtotal, customer);
    discount += r.discount; coupon_code = r.coupon.code; coupon_id = r.coupon.id;
  } else if (channel !== "b2b") {
    discount += (await cartDiscount(c, subtotal)).amount;
  }
  if (input.manual_discount && channel !== "online") discount += round2(Number(input.manual_discount) || 0);
  discount = Math.min(round2(discount), subtotal);

  // spread the order discount across lines (proportionally) so GST is charged on the discounted value
  let left = discount;
  lines.forEach((l, i) => {
    const share = i === lines.length - 1 ? left : round2((discount * l.gross) / subtotal);
    left = round2(left - share);
    l.total = round2(l.gross - share);
    l.tax = gstIncluded(l.total, l.p.gst_rate);
  });

  // delivery
  const ship = input.ship || {};
  let shipping = 0, cod_fee = 0;
  if (channel === "online") {
    for (const f of ["name", "phone", "line1", "city", "state", "pincode"]) if (!ship[f]) throw bad(`Delivery ${f} is required`);
    shipping = (await shippingQuote(c, ship.pincode, subtotal, ship.method)).rate;
    const pays = input.payments || [];
    if (pays.some((p) => p.mode === "cod")) {
      cod_fee = (await setting(c, "cod_fee")) ?? 49;
      const limit = (await setting(c, "cod_limit")) ?? 50000;
      if (subtotal - discount + shipping + cod_fee > limit) throw bad(`Cash on Delivery is available up to ₹${limit.toLocaleString("en-IN")}`);
    }
  }
  const goods = round2(subtotal - discount);
  const extras = round2(shipping + cod_fee);
  const extrasTax = gstIncluded(extras, 18); // delivery charges: GST 18% (inclusive)
  const tax = round2(lines.reduce((s, l) => s + l.tax, 0) + extrasTax);
  const total = round2(goods + extras);

  const no = (await c.query("SELECT next_doc_no($1) AS no", [channel === "online" ? "WEB" : channel === "b2b" ? "B2B" : "POS"])).rows[0].no;
  const order = (await c.query(`INSERT INTO orders(no, channel, customer_id, location_id, status, payment_method, subtotal, discount, shipping, cod_fee, tax, total,
      coupon_code, ship_name, ship_phone, ship_line1, ship_line2, ship_city, ship_state, ship_pincode, ship_method, gstin, notes, created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING *`,
    [no, channel, customer ? customer.id : null, location_id, input.status || (channel === "online" ? "new" : "delivered"),
     (input.payments || []).map((p) => p.mode).join("+") || null, subtotal, discount, shipping, cod_fee, tax, total, coupon_code,
     ship.name || (customer && customer.name) || null, ship.phone || (customer && customer.phone) || null, ship.line1 || null, ship.line2 || null,
     ship.city || null, ship.state || null, ship.pincode || null, ship.method || null, (input.gstin || (customer && customer.gstin) || "").toUpperCase() || null,
     input.notes || null, user_id || null])).rows[0];

  let cogs = 0;
  for (const l of lines) {
    await c.query(`INSERT INTO order_items(order_id, product_id, name, sku, hsn_code, qty, price, mrp, gst_rate, tax, total) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [order.id, l.p.id, l.p.name, l.p.sku, l.p.hsn_code, l.qty, round2(l.total / l.qty), l.p.mrp, l.p.gst_rate, l.tax, l.total]);
    await moveStock(c, { product_id: l.p.id, location_id, qty: -l.qty, type: channel === "b2b" ? "b2b_supply" : "sale", ref_type: "order", ref_id: no, user_id });
    cogs += l.p.cost_price * l.qty;
  }
  await c.query("INSERT INTO order_status_history(order_id, status, note, user_id) VALUES ($1,$2,$3,$4)", [order.id, order.status, "Order created", user_id || null]);
  if (coupon_id) await c.query("UPDATE coupons SET used_count = used_count + 1 WHERE id = $1", [coupon_id]);

  // GST invoice: intra-state → CGST + SGST, inter-state → IGST
  const pos = ship.state || store.state;
  const intra = pos.trim().toLowerCase() === String(store.state).trim().toLowerCase();
  const inv = await c.query(`INSERT INTO invoices(no, order_id, place_of_supply, taxable, cgst, sgst, igst, total) VALUES (next_doc_no('INV'),$1,$2,$3,$4,$5,$6,$7) RETURNING no`,
    [order.id, pos, round2(total - tax), intra ? round2(tax / 2) : 0, intra ? round2(tax - round2(tax / 2)) : 0, intra ? 0 : tax, total]);

  // ledger: Dr receivable / Cr sales, GST output; and cost of goods
  await post(c, { party_type: "customer", party_id: customer && customer.id, ref_type: "order", ref_id: no, narration: `Sale ${no} (${inv.rows[0].no})`,
    lines: [{ account: "receivable", debit: total, party: true }, { account: "sales", credit: round2(total - tax) }, { account: "gst_output", credit: tax }] });
  await post(c, { ref_type: "order", ref_id: no, narration: `Cost of goods ${no}`, lines: [{ account: "cogs", debit: round2(cogs) }, { account: "inventory", credit: round2(cogs) }] });

  // payments
  for (const pay of input.payments || []) {
    if (pay.mode === "cod") continue; // collected on delivery
    await recordPayment(c, { order, customer, mode: pay.mode, amount: pay.amount ?? total, reference: pay.reference, status: pay.status, user_id, voucher_code: pay.voucher_code || input.voucher_code });
  }
  const fresh = (await c.query("SELECT paid FROM orders WHERE id = $1", [order.id])).rows[0];
  if (channel === "b2b" && fresh.paid < total) {
    const due = (await c.query("SELECT COALESCE(sum(debit - credit), 0) AS due FROM ledger_entries WHERE account = 'receivable' AND party_type = 'customer' AND party_id = $1", [customer.id])).rows[0].due;
    if (due > customer.credit_limit) throw bad(`Credit limit exceeded: outstanding would be ₹${due.toLocaleString("en-IN")} (limit ₹${customer.credit_limit.toLocaleString("en-IN")})`);
  }
  if (channel !== "online" && channel !== "b2b" && fresh.paid + 0.01 < total) throw bad(`Payment short by ₹${round2(total - fresh.paid)}`);

  // loyalty points for retail customers on paid orders
  // online orders earn points on delivery (see setOrderStatus); counter sales earn them now
  if (customer && customer.type === "retail" && channel !== "online") await awardPoints(c, customer, goods, no);

  // notifications
  await notify(c, { channel: "admin", event: "new_order", message: `New ${channel} order ${no} — ₹${total.toLocaleString("en-IN")}`, payload: { order_id: order.id } });
  await notifyCustomer(c, customer, "order_placed", `Vastraa Villa: thank you! Order ${no} for ₹${total.toLocaleString("en-IN")} is confirmed.`, { order_no: no });

  return (await c.query("SELECT o.*, i.no AS invoice_no FROM orders o LEFT JOIN invoices i ON i.order_id = o.id WHERE o.id = $1", [order.id])).rows[0];
}

/** Record money received against an order (or on account for a customer). */
async function recordPayment(c, { order, customer, mode, amount, reference, status = "success", user_id, voucher_code }) {
  amount = round2(Number(amount));
  if (!(amount > 0)) throw bad("Payment amount must be more than 0");
  if (!PAY_ACCOUNT[mode]) throw bad(`Unknown payment mode ${mode}`);
  if (mode === "store_credit") {
    if (!customer) throw bad("Store credit needs a customer");
    const r = await c.query("UPDATE customers SET store_credit = store_credit - $2 WHERE id = $1 AND store_credit >= $2 RETURNING store_credit", [customer.id, amount]);
    if (!r.rowCount) throw bad("Not enough store credit");
  }
  if (mode === "voucher") {
    if (!voucher_code) throw bad("Enter the gift voucher code");
    const r = await c.query("UPDATE gift_vouchers SET balance = balance - $2 WHERE upper(code) = upper($1) AND active AND balance >= $2 AND (expires_on IS NULL OR expires_on >= current_date) RETURNING balance",
      [voucher_code, amount]);
    if (!r.rowCount) throw bad("Gift voucher is invalid, expired or has too little balance");
    reference = voucher_code;
  }
  await c.query("INSERT INTO payments(order_id, customer_id, amount, mode, reference, status, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [order ? order.id : null, customer ? customer.id : null, amount, mode, reference || null, status, user_id || null]);
  if (status !== "success") return;
  if (order) {
    const o = (await c.query("UPDATE orders SET paid = paid + $2 WHERE id = $1 RETURNING paid, total", [order.id, amount])).rows[0];
    await c.query("UPDATE orders SET payment_status = $2 WHERE id = $1", [order.id, o.paid + 0.01 >= o.total ? "paid" : "partial"]);
  }
  const ref = order ? order.no : `PAY-${customer ? customer.id : "x"}`;
  await post(c, { party_type: "customer", party_id: customer && customer.id, ref_type: "payment", ref_id: ref, narration: `Payment received (${mode}) ${reference || ""}`.trim(),
    lines: [{ account: PAY_ACCOUNT[mode], debit: amount }, { account: "receivable", credit: amount, party: true }] });
}

async function awardPoints(c, customer, spend, ref) {
  const loyalty = (await setting(c, "loyalty")) || { points_per_100: 1, tiers: {} };
  const pts = Math.floor(spend / 100) * (loyalty.points_per_100 || 1);
  if (pts > 0) {
    await c.query("UPDATE customers SET loyalty_points = loyalty_points + $2 WHERE id = $1", [customer.id, pts]);
    await c.query("INSERT INTO loyalty_ledger(customer_id, points, reason, ref) VALUES ($1,$2,'Purchase',$3)", [customer.id, pts, ref]);
  }
  const spent = (await c.query("SELECT COALESCE(sum(total), 0) AS s FROM orders WHERE customer_id = $1 AND status NOT IN ('cancelled','returned')", [customer.id])).rows[0].s;
  const tiers = loyalty.tiers || {};
  const tier = spent >= (tiers.Heritage || Infinity) ? "Heritage" : spent >= (tiers.Gold || Infinity) ? "Gold" : "Silk";
  await c.query("UPDATE customers SET tier = $2 WHERE id = $1", [customer.id, tier]);
}

/** Order status change with stock release on cancellation. */
/** refund_to (cancellations): "store_credit" (default, immediate) or "original" (queued in refunds for staff to process). */
async function setOrderStatus(c, order_id, status, { note, user_id, refund_to = "store_credit" } = {}) {
  const o = (await c.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [order_id])).rows[0];
  if (!o) throw new HttpError(404, "Order not found");
  const flow = ["new", "confirmed", "packed", "shipped", "delivered"];
  if (["cancelled", "returned"].includes(o.status)) throw bad(`Order is already ${o.status}`);
  if (status === "cancelled") {
    if (["shipped", "delivered"].includes(o.status)) throw bad("Shipped orders can't be cancelled — record a return instead");
    const items = (await c.query("SELECT * FROM order_items WHERE order_id = $1", [o.id])).rows;
    let cogs = 0;
    for (const it of items) {
      await moveStock(c, { product_id: it.product_id, location_id: o.location_id, qty: it.qty, type: "sale_return", ref_type: "cancel", ref_id: o.no, note: "Order cancelled", user_id });
      cogs += (await c.query("SELECT cost_price FROM products WHERE id = $1", [it.product_id])).rows[0].cost_price * it.qty;
    }
    await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "cancel", ref_id: o.no, narration: `Order ${o.no} cancelled`,
      lines: [{ account: "sales", debit: round2(o.total - o.tax) }, { account: "gst_output", debit: o.tax }, { account: "receivable", credit: o.total, party: true }] });
    await post(c, { ref_type: "cancel", ref_id: o.no, narration: `Stock back ${o.no}`, lines: [{ account: "inventory", debit: round2(cogs) }, { account: "cogs", credit: round2(cogs) }] });
    if (o.paid > 0 && refund_to === "original") {
      await c.query("INSERT INTO refunds(order_id, amount, reason) VALUES ($1,$2,$3)", [o.id, o.paid, note || "Order cancelled"]);
      await notify(c, { channel: "admin", event: "refund_due", message: `Refund ₹${o.paid.toLocaleString("en-IN")} for cancelled order ${o.no}`, payload: { order_id: o.id } });
    } else if (o.paid > 0 && o.customer_id) {
      // refund paid amount as store credit by default; staff can pay out cash from Accounts
      await c.query("UPDATE customers SET store_credit = store_credit + $2 WHERE id = $1", [o.customer_id, o.paid]);
      await post(c, { party_type: "customer", party_id: o.customer_id, ref_type: "cancel", ref_id: o.no, narration: `Refund to store credit ${o.no}`,
        lines: [{ account: "receivable", debit: o.paid, party: true }, { account: "store_credit", credit: o.paid }] });
      await c.query("UPDATE orders SET payment_status = 'refunded' WHERE id = $1", [o.id]);
    }
  } else if (status !== "returned") {
    if (!flow.includes(status)) throw bad("Unknown status");
    if (flow.indexOf(status) < flow.indexOf(o.status)) throw bad(`Order is already ${o.status}`);
  }
  await c.query("UPDATE orders SET status = $2 WHERE id = $1", [o.id, status]);
  if (status === "delivered" && o.payment_method === "cod" && o.paid < o.total) {
    await recordPayment(c, { order: o, customer: o.customer_id ? { id: o.customer_id } : null, mode: "cod", amount: round2(o.total - o.paid), reference: "Collected on delivery", user_id });
  }
  await c.query("INSERT INTO order_status_history(order_id, status, note, user_id) VALUES ($1,$2,$3,$4)", [o.id, status, note || null, user_id || null]);
  if (status === "delivered" && o.channel === "online" && o.customer_id) {
    const cu = (await c.query("SELECT * FROM customers WHERE id = $1", [o.customer_id])).rows[0];
    if (cu.type === "retail") await awardPoints(c, cu, round2(o.total - o.shipping - o.cod_fee), o.no);
  }
  const customer = o.customer_id ? (await c.query("SELECT * FROM customers WHERE id = $1", [o.customer_id])).rows[0] : null;
  const msg = { confirmed: "is confirmed", packed: "is packed", shipped: "has been shipped", delivered: "has been delivered", cancelled: "has been cancelled", returned: "return is complete" }[status];
  if (msg) await notifyCustomer(c, customer, `order_${status}`, `Vastraa Villa: your order ${o.no} ${msg}.`, { order_no: o.no });
}

module.exports = { setting, moveStock, syncProductStatus, post, notify, notifyCustomer, unitPrice, shippingQuote, applyCoupon, cartDiscount,
  createOrder, recordPayment, awardPoints, setOrderStatus, PAY_ACCOUNT, today };
