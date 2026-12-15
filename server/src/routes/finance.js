// Offers & pricing, delivery zones, GST, accounting, reports, dashboard, marketplace administration.
const express = require("express");
const { q, one, all, tx } = require("../db");
const { h, pick, insert, update, crud, range } = require("../http");
const { staff, log } = require("../auth");
const { post, notify } = require("../services");
const { HttpError, bad, need, int, round2 } = require("../util");

const r = express.Router();

/* ---------- offers & pricing ---------- */
const upper = (d) => { if (d.code) d.code = String(d.code).trim().toUpperCase(); };
r.use("/coupons", crud("coupons", { fields: ["code", "description", "kind", "value", "max_discount", "min_order", "first_order_only", "referral", "starts_on", "ends_on", "usage_limit", "active"],
  read: ["offers.write", "sales.read"], write: ["offers.write"], search: ["code", "description"], entity: "coupon", validate: async (d) => upper(d) }));
r.use("/discounts", crud("discounts", { fields: ["name", "scope", "product_id", "category_id", "kind", "value", "min_cart", "starts_on", "ends_on", "active"],
  read: ["offers.write", "sales.read"], write: ["offers.write"], search: ["name"], entity: "discount" }));
r.use("/gift-vouchers", crud("gift_vouchers", { fields: ["code", "amount", "balance", "expires_on", "active"], read: ["offers.write", "pos.use"], write: ["offers.write"], search: ["code"],
  entity: "gift_voucher", validate: async (d, isNew) => {
    if (isNew) {
      d.code = d.code ? String(d.code).toUpperCase() : "GV" + Math.random().toString(36).slice(2, 10).toUpperCase();
      if (!(Number(d.amount) > 0)) throw bad("Voucher amount is required");
      if (d.balance == null) d.balance = d.amount;
    }
  } }));
r.get("/gift-vouchers/check/:code", staff("pos.use", "offers.write"), h(async (req, res) => {
  const v = await one("SELECT code, balance, expires_on, active FROM gift_vouchers WHERE upper(code) = upper($1)", [req.params.code]);
  if (!v || !v.active || (v.expires_on && v.expires_on < new Date().toISOString().slice(0, 10))) throw new HttpError(404, "Voucher not found or expired");
  res.json(v);
}));

r.get("/price-lists", staff("offers.write", "products.read"), h(async (req, res) => {
  res.json(await all(`SELECT pl.*, l.name AS location, (SELECT count(*)::int FROM price_list_items WHERE price_list_id = pl.id) AS items
    FROM price_lists pl LEFT JOIN locations l ON l.id = pl.location_id ORDER BY pl.id DESC`));
}));
r.get("/price-lists/:id(\\d+)", staff("offers.write", "products.read"), h(async (req, res) => {
  const pl = await one("SELECT * FROM price_lists WHERE id = $1", [req.params.id]);
  if (!pl) throw new HttpError(404, "Price list not found");
  pl.items = await all("SELECT i.*, p.name, p.sku, p.price AS base_price, p.mrp FROM price_list_items i JOIN products p ON p.id = i.product_id WHERE i.price_list_id = $1 ORDER BY p.name", [pl.id]);
  res.json(pl);
}));
async function savePriceList(req, id) {
  return tx(async (c) => {
    const d = pick(req.body, ["name", "type", "location_id", "starts_on", "ends_on", "active"]);
    const pl = id ? await update(c, "price_lists", id, d) : await insert(c, "price_lists", d);
    if (Array.isArray(req.body.items)) {
      await c.query("DELETE FROM price_list_items WHERE price_list_id = $1", [pl.id]);
      for (const i of req.body.items) if (Number(i.price) >= 0) await c.query("INSERT INTO price_list_items VALUES ($1,$2,$3)", [pl.id, i.product_id, round2(Number(i.price))]);
    }
    // percentage rule: e.g. festival 15% off a category
    if (req.body.apply_percent && req.body.apply_category_id !== undefined) {
      const pct = Number(req.body.apply_percent);
      await c.query(`INSERT INTO price_list_items SELECT $1, id, round(price * (1 - $2 / 100.0), 0) FROM products
        WHERE ($3::int IS NULL OR category_id = $3) AND status IN ('published','out_of_stock') ON CONFLICT (price_list_id, product_id) DO UPDATE SET price = EXCLUDED.price`,
        [pl.id, pct, req.body.apply_category_id || null]);
    }
    return pl;
  });
}
r.post("/price-lists", staff("offers.write"), h(async (req, res) => {
  need(req.body, ["name", "type"]);
  const x = await savePriceList(req);
  await log(req, "create", "price_list", x.id);
  res.status(201).json(x);
}));
r.put("/price-lists/:id(\\d+)", staff("offers.write"), h(async (req, res) => {
  const x = await savePriceList(req, req.params.id);
  await log(req, "update", "price_list", x.id);
  res.json(x);
}));

/* ---------- delivery ---------- */
r.use("/shipping-zones", crud("shipping_zones", { fields: ["name", "pincode_prefixes", "standard_rate", "express_rate", "free_above", "eta_days", "sort"], read: [], write: ["delivery.write"],
  order: "sort, id", entity: "shipping_zone", validate: async (d) => { if (typeof d.pincode_prefixes === "string") d.pincode_prefixes = d.pincode_prefixes.split(/[\s,]+/).filter(Boolean); } }));

/* ---------- accounting ---------- */
const ACCOUNTS = {
  cash: ["Cash in hand", "asset"], bank: ["Bank (UPI / card / transfers)", "asset"], receivable: ["Customers (receivable)", "asset"], inventory: ["Stock (at cost)", "asset"],
  damaged_stock: ["Damaged stock", "asset"], gst_input: ["GST input credit", "asset"],
  payable: ["Vendors (payable)", "liability"], gst_output: ["GST payable (output)", "liability"], store_credit: ["Customer store credit", "liability"],
  gift_vouchers: ["Gift vouchers outstanding", "liability"], seller_payable: ["Marketplace sellers payable", "liability"], capital: ["Owner's capital", "equity"],
  sales: ["Sales", "income"], commission: ["Marketplace commission", "income"], stock_adjustment: ["Stock adjustment", "expense"], sales_returns: ["Sales returns", "contra"],
  cogs: ["Cost of goods sold", "expense"], expenses: ["Operating expenses", "expense"], discounts: ["Loyalty & credit given", "expense"]
};
r.get("/accounts/chart", staff("accounts.read"), h(async (req, res) => res.json(ACCOUNTS)));

r.get("/accounts/ledger", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 90);
  const p = [from, to], w = ["entry_date BETWEEN $1 AND $2"];
  if (req.query.account) { p.push(req.query.account); w.push(`account = $${p.length}`); }
  if (req.query.party_type) { p.push(req.query.party_type); w.push(`party_type = $${p.length}`); }
  if (req.query.party_id) { p.push(req.query.party_id); w.push(`party_id = $${p.length}`); }
  const opening = req.query.account ? (await one("SELECT COALESCE(sum(debit - credit), 0) AS v FROM ledger_entries WHERE account = $1 AND entry_date < $2", [req.query.account, from])).v : 0;
  const rows = await all(`SELECT * FROM ledger_entries WHERE ${w.join(" AND ")} ORDER BY entry_date, id LIMIT 5000`, p);
  let bal = opening;
  for (const x of rows) x.balance = bal = round2(bal + x.debit - x.credit);
  res.json({ opening, rows, closing: bal });
}));

r.get("/accounts/cashbook", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 30);
  const opening = (await one("SELECT COALESCE(sum(debit - credit), 0) AS v FROM ledger_entries WHERE account = 'cash' AND entry_date < $1", [from])).v;
  const rows = await all("SELECT * FROM ledger_entries WHERE account = 'cash' AND entry_date BETWEEN $1 AND $2 ORDER BY entry_date, id", [from, to]);
  let bal = opening;
  for (const x of rows) x.balance = bal = round2(bal + x.debit - x.credit);
  res.json({ opening, rows, closing: bal });
}));

r.get("/accounts/trial-balance", staff("accounts.read"), h(async (req, res) => {
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const rows = await all("SELECT account, sum(debit) AS debit, sum(credit) AS credit FROM ledger_entries WHERE entry_date <= $1 GROUP BY account ORDER BY account", [to]);
  res.json(rows.map((x) => ({ ...x, name: (ACCOUNTS[x.account] || [x.account])[0], type: (ACCOUNTS[x.account] || [, "other"])[1], balance: round2(x.debit - x.credit) })));
}));

async function pnl(from, to) {
  const s = Object.fromEntries((await all("SELECT account, sum(credit - debit) AS v FROM ledger_entries WHERE entry_date BETWEEN $1 AND $2 GROUP BY account", [from, to])).map((x) => [x.account, x.v]));
  const v = (k) => round2(s[k] || 0);
  const sales = v("sales"), returns = -v("sales_returns"), net = round2(sales - returns), cogs = -v("cogs"), gross = round2(net - cogs);
  const expenses = await all("SELECT category, sum(amount) AS amount FROM expenses WHERE spent_on BETWEEN $1 AND $2 GROUP BY category ORDER BY amount DESC", [from, to]);
  const opex = -v("expenses"), adj = -v("stock_adjustment"), loyalty = -v("discounts"), commission = v("commission");
  return { from, to, sales, returns, net_sales: net, cogs, gross_profit: gross, commission, expenses, operating_expenses: opex, stock_adjustment: adj, loyalty_cost: loyalty,
    net_profit: round2(gross + commission - opex - adj - loyalty) };
}
r.get("/accounts/pnl", staff("accounts.read"), h(async (req, res) => { const { from, to } = range(req, 365); res.json(await pnl(from, to)); }));

r.get("/accounts/balance-sheet", staff("accounts.read"), h(async (req, res) => {
  const to = req.query.to || new Date().toISOString().slice(0, 10);
  const bal = Object.fromEntries((await all("SELECT account, sum(debit - credit) AS v FROM ledger_entries WHERE entry_date <= $1 GROUP BY account", [to])).map((x) => [x.account, round2(x.v)]));
  const group = (type, sign) => Object.entries(ACCOUNTS).filter(([, [, t]]) => t === type).map(([k, [name]]) => ({ account: k, name, amount: round2(sign * (bal[k] || 0)) })).filter((x) => x.amount);
  const assets = group("asset", 1), liabilities = group("liability", -1), equity = group("equity", -1);
  const profit = round2(-["income", "expense", "contra"].flatMap((t) => Object.entries(ACCOUNTS).filter(([, [, x]]) => x === t).map(([k]) => bal[k] || 0)).reduce((a, b) => a + b, 0));
  equity.push({ account: "retained", name: "Profit to date", amount: profit });
  const sum = (a) => round2(a.reduce((s, x) => s + x.amount, 0));
  res.json({ to, assets, liabilities, equity, total_assets: sum(assets), total_liabilities_equity: round2(sum(liabilities) + sum(equity)) });
}));

/* expenses */
r.get("/accounts/expenses", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 90);
  res.json(await all("SELECT e.*, u.name AS user_name FROM expenses e LEFT JOIN users u ON u.id = e.user_id WHERE spent_on BETWEEN $1 AND $2 ORDER BY spent_on DESC, id DESC", [from, to]));
}));
r.post("/accounts/expenses", staff("accounts.write"), h(async (req, res) => {
  need(req.body, ["category", "amount", "mode"]);
  const x = await tx(async (c) => {
    const e = (await c.query("INSERT INTO expenses(spent_on, category, amount, mode, note, user_id) VALUES (COALESCE($1::date, current_date),$2,$3,$4,$5,$6) RETURNING *",
      [req.body.spent_on || null, req.body.category, round2(Number(req.body.amount)), req.body.mode, req.body.note || null, req.user.id])).rows[0];
    await post(c, { ref_type: "expense", ref_id: e.id, date: e.spent_on, narration: `${e.category}${e.note ? ": " + e.note : ""}`,
      lines: [{ account: "expenses", debit: e.amount }, { account: e.mode === "cash" ? "cash" : "bank", credit: e.amount }] });
    return e;
  });
  await log(req, "create", "expense", x.id, req.body);
  res.status(201).json(x);
}));

/* bank reconciliation: import statement lines, auto-match to bank ledger entries by amount and date (±3 days) */
r.get("/accounts/bank-reconciliation", staff("accounts.read"), h(async (req, res) => {
  const lines = await all(`SELECT b.*, le.ref_type, le.ref_id, le.narration AS ledger_narration, le.entry_date AS ledger_date FROM bank_reconciliation b
    LEFT JOIN ledger_entries le ON le.id = b.ledger_id ORDER BY b.stmt_date DESC, b.id DESC LIMIT 1000`);
  const unmatched = await all(`SELECT le.* FROM ledger_entries le WHERE le.account = 'bank' AND NOT EXISTS (SELECT 1 FROM bank_reconciliation b WHERE b.ledger_id = le.id)
    ORDER BY entry_date DESC LIMIT 300`);
  res.json({ lines, unmatched_ledger: unmatched });
}));
r.post("/accounts/bank-reconciliation/import", staff("accounts.write"), h(async (req, res) => {
  // body.lines: [{date: 'YYYY-MM-DD', description, amount}] (amount + for money in, − for money out) — or body.csv "date,description,amount"
  let lines = req.body.lines;
  if (!lines && req.body.csv) lines = String(req.body.csv).split(/\r?\n/).map((l) => l.split(",")).filter((p) => /^\d{4}-\d{2}-\d{2}$/.test((p[0] || "").trim()))
    .map((p) => ({ date: p[0].trim(), description: p.slice(1, -1).join(",").trim(), amount: Number(p[p.length - 1]) }));
  if (!Array.isArray(lines) || !lines.length) throw bad("No statement lines found (expected: date,description,amount)");
  let matched = 0;
  await tx(async (c) => {
    for (const l of lines) {
      if (!Number.isFinite(l.amount)) continue;
      const m = (await c.query(`SELECT le.id FROM ledger_entries le WHERE le.account = 'bank' AND round(le.debit - le.credit, 2) = round($1::numeric, 2)
        AND abs(le.entry_date - $2::date) <= 3 AND NOT EXISTS (SELECT 1 FROM bank_reconciliation b WHERE b.ledger_id = le.id) ORDER BY abs(le.entry_date - $2::date), le.id LIMIT 1`, [l.amount, l.date])).rows[0];
      if (m) matched++;
      await c.query("INSERT INTO bank_reconciliation(stmt_date, description, amount, ledger_id, matched) VALUES ($1,$2,$3,$4,$5)", [l.date, l.description || null, l.amount, m ? m.id : null, !!m]);
    }
  });
  await log(req, "bank_import", "bank_reconciliation", null, { lines: lines.length, matched });
  res.json({ imported: lines.length, matched });
}));
r.post("/accounts/bank-reconciliation/:id(\\d+)/match", staff("accounts.write"), h(async (req, res) => {
  await q("UPDATE bank_reconciliation SET ledger_id = $2, matched = $2 IS NOT NULL WHERE id = $1", [req.params.id, req.body.ledger_id || null]);
  res.json({ ok: true });
}));

/* ---------- GST ---------- */
r.get("/gst/summary", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 31);
  const out = await one(`SELECT COALESCE(sum(i.taxable), 0) AS taxable, COALESCE(sum(i.cgst), 0) AS cgst, COALESCE(sum(i.sgst), 0) AS sgst, COALESCE(sum(i.igst), 0) AS igst, count(*)::int AS invoices
    FROM invoices i JOIN orders o ON o.id = i.order_id WHERE o.status <> 'cancelled' AND i.invoice_date BETWEEN $1 AND $2`, [from, to]);
  const returns = await one(`SELECT COALESCE(sum(sr.amount), 0) AS amount FROM sales_returns sr WHERE sr.created_at::date BETWEEN $1 AND $2`, [from, to]);
  const returnTax = (await one("SELECT COALESCE(sum(debit), 0) AS v FROM ledger_entries WHERE account = 'gst_output' AND ref_type = 'sales_return' AND entry_date BETWEEN $1 AND $2", [from, to])).v;
  const input = await one(`SELECT COALESCE(sum(subtotal), 0) AS taxable, COALESCE(sum(tax), 0) AS tax, count(*)::int AS bills FROM purchase_bills WHERE bill_date BETWEEN $1 AND $2`, [from, to]);
  const output_tax = round2(out.cgst + out.sgst + out.igst - returnTax);
  res.json({ from, to, outward: out, returns: { ...returns, tax: returnTax }, output_tax, input, net_payable: round2(output_tax - input.tax) });
}));
/** GSTR-1 style registers: B2B (with buyer GSTIN), B2C, HSN summary. */
r.get("/gst/gstr1", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 31);
  const rows = await all(`SELECT i.no, i.invoice_date, i.place_of_supply, i.taxable, i.cgst, i.sgst, i.igst, i.total, o.gstin, o.no AS order_no, COALESCE(c.business_name, c.name, o.ship_name) AS party
    FROM invoices i JOIN orders o ON o.id = i.order_id LEFT JOIN customers c ON c.id = o.customer_id WHERE o.status <> 'cancelled' AND i.invoice_date BETWEEN $1 AND $2 ORDER BY i.invoice_date, i.no`, [from, to]);
  const hsn = await all(`SELECT oi.hsn_code, oi.gst_rate, sum(oi.qty - oi.returned_qty)::int AS qty, round(sum((oi.total - oi.tax) * (oi.qty - oi.returned_qty)::numeric / oi.qty), 2) AS taxable,
      round(sum(oi.tax * (oi.qty - oi.returned_qty)::numeric / oi.qty), 2) AS tax
    FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN invoices i ON i.order_id = o.id WHERE o.status <> 'cancelled' AND i.invoice_date BETWEEN $1 AND $2
    GROUP BY oi.hsn_code, oi.gst_rate ORDER BY oi.hsn_code`, [from, to]);
  res.json({ from, to, b2b: rows.filter((x) => x.gstin), b2c: rows.filter((x) => !x.gstin), hsn });
}));
r.get("/gst/purchases", staff("accounts.read"), h(async (req, res) => {
  const { from, to } = range(req, 31);
  res.json(await all(`SELECT b.no, b.vendor_bill_no, b.bill_date, v.name AS vendor, v.gstin, b.subtotal AS taxable, b.tax, b.total FROM purchase_bills b JOIN vendors v ON v.id = b.vendor_id
    WHERE bill_date BETWEEN $1 AND $2 ORDER BY bill_date`, [from, to]));
}));

/* ---------- reports ---------- */
const PERIOD = { day: "day", week: "week", month: "month", year: "year" };
r.get("/reports/sales", staff("reports.view"), h(async (req, res) => {
  const { from, to } = range(req, 30);
  const by = PERIOD[req.query.by] || "day";
  const p = [from, to], w = ["o.status <> 'cancelled'", "o.created_at::date BETWEEN $1 AND $2"];
  if (req.user.scope) { p.push(req.user.scope); w.push(`o.location_id = ANY($${p.length})`); }
  const where = w.join(" AND ");
  res.json({
    from, to, by,
    series: await all(`SELECT to_char(date_trunc('${by}', o.created_at), 'YYYY-MM-DD') AS period, count(*)::int AS orders, sum(o.total) AS sales, sum(o.tax) AS tax,
        sum((SELECT sum(oi.qty)::int FROM order_items oi WHERE oi.order_id = o.id)) AS pieces FROM orders o WHERE ${where} GROUP BY 1 ORDER BY 1`, p),
    by_location: await all(`SELECT l.name, count(*)::int AS orders, sum(o.total) AS sales FROM orders o JOIN locations l ON l.id = o.location_id WHERE ${where} GROUP BY l.name ORDER BY sales DESC`, p),
    by_channel: await all(`SELECT o.channel, count(*)::int AS orders, sum(o.total) AS sales FROM orders o WHERE ${where} GROUP BY o.channel ORDER BY sales DESC`, p),
    by_category: await all(`SELECT COALESCE(c.name, '—') AS name, sum(oi.qty)::int AS pieces, sum(oi.total) AS sales FROM order_items oi JOIN orders o ON o.id = oi.order_id
        JOIN products p ON p.id = oi.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE ${where} GROUP BY 1 ORDER BY sales DESC`, p),
    by_payment: await all(`SELECT pm.mode, sum(pm.amount) AS amount FROM payments pm JOIN orders o ON o.id = pm.order_id WHERE ${where} AND pm.status = 'success' GROUP BY 1 ORDER BY amount DESC`, p),
    by_staff: await all(`SELECT COALESCE(u.name, 'Online') AS name, count(*)::int AS orders, sum(o.total) AS sales FROM orders o LEFT JOIN users u ON u.id = o.created_by WHERE ${where} GROUP BY 1 ORDER BY sales DESC`, p)
  });
}));
r.get("/reports/purchases", staff("reports.view", "purchases.read"), h(async (req, res) => {
  const { from, to } = range(req, 90);
  res.json({
    register: await all(`SELECT b.no, b.vendor_bill_no, b.bill_date, v.name AS vendor, b.subtotal, b.tax, b.total, b.paid, b.status FROM purchase_bills b JOIN vendors v ON v.id = b.vendor_id
        WHERE bill_date BETWEEN $1 AND $2 ORDER BY bill_date DESC`, [from, to]),
    by_vendor: await all(`SELECT v.name, count(*)::int AS bills, sum(b.total) AS total, sum(b.total - b.paid) AS due FROM purchase_bills b JOIN vendors v ON v.id = b.vendor_id
        WHERE bill_date BETWEEN $1 AND $2 GROUP BY v.name ORDER BY total DESC`, [from, to]),
    by_item: await all(`SELECT p.name, p.sku, sum(i.qty)::int AS qty, sum(i.qty * i.unit_cost) AS value, sum(i.damaged_qty)::int AS damaged FROM goods_receipt_items i
        JOIN goods_receipts g ON g.id = i.grn_id JOIN products p ON p.id = i.product_id WHERE g.received_date BETWEEN $1 AND $2 GROUP BY p.name, p.sku ORDER BY qty DESC`, [from, to])
  });
}));
r.get("/reports/inventory", staff("reports.view", "inventory.read"), h(async (req, res) => {
  const days = int(req.query.dead_days, 90);
  res.json({
    summary: await all(`SELECT l.name AS location, l.type, count(DISTINCT s.product_id) FILTER (WHERE s.qty > 0)::int AS products, COALESCE(sum(s.qty), 0)::int AS pieces,
        COALESCE(sum(s.qty * p.cost_price), 0) AS cost_value, COALESCE(sum(s.qty * p.price), 0) AS retail_value
      FROM locations l LEFT JOIN stock s ON s.location_id = l.id LEFT JOIN products p ON p.id = s.product_id WHERE l.active GROUP BY l.id ORDER BY l.id`),
    dead_stock: await all(`SELECT p.id, p.name, p.sku, sum(s.qty)::int AS qty, sum(s.qty * p.cost_price) AS value,
        (SELECT max(m.created_at) FROM stock_movements m WHERE m.product_id = p.id AND m.type = 'sale') AS last_sold
      FROM products p JOIN stock s ON s.product_id = p.id WHERE s.qty > 0 GROUP BY p.id
      HAVING NOT EXISTS (SELECT 1 FROM stock_movements m WHERE m.product_id = p.id AND m.type IN ('sale','b2b_supply') AND m.created_at > now() - make_interval(days => $1))
      ORDER BY value DESC`, [days]),
    fast_moving: await all(`SELECT p.id, p.name, p.sku, -sum(m.qty_change)::int AS sold,
        (SELECT COALESCE(sum(qty), 0)::int FROM stock WHERE product_id = p.id) AS in_stock
      FROM stock_movements m JOIN products p ON p.id = m.product_id WHERE m.type IN ('sale','b2b_supply') AND m.created_at > now() - interval '30 days'
      GROUP BY p.id ORDER BY sold DESC LIMIT 25`)
  });
}));
r.get("/reports/customers", staff("reports.view", "customers.read"), h(async (req, res) => {
  const { from, to } = range(req, 365);
  res.json({
    top: await all(`SELECT c.id, c.name, c.phone, c.type, c.tier, count(o.id)::int AS orders, sum(o.total) AS spent, max(o.created_at) AS last_order FROM customers c JOIN orders o ON o.customer_id = c.id
        WHERE o.status NOT IN ('cancelled','returned') AND o.created_at::date BETWEEN $1 AND $2 GROUP BY c.id ORDER BY spent DESC LIMIT 50`, [from, to]),
    repeat: await all(`SELECT c.id, c.name, c.phone, count(o.id)::int AS orders, sum(o.total) AS spent FROM customers c JOIN orders o ON o.customer_id = c.id
        WHERE o.status NOT IN ('cancelled','returned') AND o.created_at::date BETWEEN $1 AND $2 GROUP BY c.id HAVING count(o.id) > 1 ORDER BY orders DESC, spent DESC`, [from, to]),
    new_per_month: await all(`SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month, count(*)::int AS customers FROM customers WHERE created_at::date BETWEEN $1 AND $2 GROUP BY 1 ORDER BY 1`, [from, to]),
    tiers: await all("SELECT tier, count(*)::int AS customers FROM customers GROUP BY tier")
  });
}));

/* ---------- dashboard ---------- */
r.get("/dashboard", staff("dashboard.view"), h(async (req, res) => {
  const p = req.user.scope ? [req.user.scope] : [];
  const loc = req.user.scope ? "AND o.location_id = ANY($1)" : "";
  const k = await one(`SELECT
      COALESCE(sum(o.total), 0) AS total_sales, count(*)::int AS total_orders,
      COALESCE(sum(o.total) FILTER (WHERE o.created_at::date = current_date), 0) AS today_sales,
      count(*) FILTER (WHERE o.created_at::date = current_date)::int AS today_orders,
      COALESCE(sum(o.total) FILTER (WHERE date_trunc('month', o.created_at) = date_trunc('month', now())), 0) AS month_sales,
      count(*) FILTER (WHERE o.status IN ('new','confirmed','packed'))::int AS pending_orders
    FROM orders o WHERE o.status NOT IN ('cancelled') ${loc}`, p);
  const month = new Date(); month.setDate(1);
  const profit = await pnl(month.toISOString().slice(0, 10), new Date().toISOString().slice(0, 10));
  const trend = await all(`SELECT to_char(d, 'YYYY-MM-DD') AS day, COALESCE((SELECT sum(total) FROM orders o WHERE o.created_at::date = d AND o.status <> 'cancelled' ${loc}), 0) AS sales
    FROM generate_series(current_date - 29, current_date, interval '1 day') d ORDER BY d`, p);
  const alerts = await one(`SELECT count(*) FILTER (WHERE s.qty = 0)::int AS out, count(*) FILTER (WHERE s.qty > 0 AND s.qty <= s.reorder_level)::int AS low, count(*) FILTER (WHERE s.qty > s.max_level)::int AS over
    FROM stock s JOIN locations l ON l.id = s.location_id JOIN products p ON p.id = s.product_id WHERE l.type IN ('shop','godown') AND p.status <> 'archived'`);
  const vendors = await all(`SELECT v.name, COALESCE(sum(oi.total), 0) AS sold, count(DISTINCT oi.order_id)::int AS orders FROM vendors v JOIN products p ON p.vendor_id = v.id
    JOIN order_items oi ON oi.product_id = p.id JOIN orders o ON o.id = oi.order_id WHERE o.status <> 'cancelled' AND o.created_at > now() - interval '90 days' GROUP BY v.name ORDER BY sold DESC LIMIT 6`);
  const customers = await one(`SELECT count(*)::int AS total, count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS new_30d,
      count(*) FILTER (WHERE type = 'b2b' AND b2b_status = 'approved')::int AS retailers, count(*) FILTER (WHERE b2b_status = 'pending')::int AS retailer_requests,
      (SELECT count(*)::int FROM (SELECT customer_id FROM orders WHERE customer_id IS NOT NULL AND status <> 'cancelled' GROUP BY customer_id HAVING count(*) > 1) x) AS repeat
    FROM customers`);
  const recent = await all(`SELECT o.id, o.no, o.channel, o.status, o.total, o.created_at, COALESCE(c.name, o.ship_name, 'Walk-in') AS customer FROM orders o LEFT JOIN customers c ON c.id = o.customer_id
    WHERE true ${loc} ORDER BY o.id DESC LIMIT 8`, p);
  const top = await all(`SELECT p.name, p.sku, sum(oi.qty)::int AS pieces, sum(oi.total) AS sales FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
    WHERE o.status <> 'cancelled' AND o.created_at > now() - interval '30 days' GROUP BY p.id ORDER BY sales DESC LIMIT 5`);
  const payables = await one("SELECT COALESCE(sum(credit - debit), 0) AS v FROM ledger_entries WHERE account = 'payable'");
  const receivables = await one("SELECT COALESCE(sum(debit - credit), 0) AS v FROM ledger_entries WHERE account = 'receivable'");
  res.json({ kpis: { ...k, month_profit: profit.net_profit, month_gross_profit: profit.gross_profit, payables: payables.v, receivables: receivables.v }, trend, alerts, vendors, customers, recent, top });
}));

/* ---------- marketplace (admin) ---------- */
r.get("/marketplace/sellers", staff("marketplace.manage"), h(async (req, res) => {
  res.json(await all(`SELECT v.*, (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id) AS products,
      (SELECT count(*)::int FROM products p WHERE p.vendor_id = v.id AND p.status = 'pending_approval') AS pending_products,
      (SELECT u.email FROM users u WHERE u.vendor_id = v.id LIMIT 1) AS login_email
    FROM vendors v WHERE v.is_seller ORDER BY (v.seller_status = 'pending') DESC, v.id DESC`));
}));
r.put("/marketplace/sellers/:id(\\d+)", staff("marketplace.manage"), h(async (req, res) => {
  const d = pick(req.body, ["seller_status", "commission_rate"]);
  const v = await tx(async (c) => {
    const v = await update(c, "vendors", req.params.id, d);
    if (d.seller_status) await c.query("UPDATE users SET is_active = $2 WHERE vendor_id = $1", [v.id, d.seller_status === "approved"]);
    if (d.seller_status) await notify(c, { channel: "email", recipient: v.email, event: `seller_${d.seller_status}`, message: `Vastraa Villa marketplace: your seller account is ${d.seller_status}.` });
    return v;
  });
  await log(req, "update", "seller", v.id, d);
  res.json(v);
}));
r.get("/marketplace/products", staff("marketplace.manage"), h(async (req, res) => {
  res.json(await all(`SELECT p.*, v.name AS seller FROM products p JOIN vendors v ON v.id = p.vendor_id WHERE v.is_seller AND ($1::text IS NULL OR p.status = $1) ORDER BY p.id DESC`, [req.query.status || null]));
}));
r.put("/marketplace/products/:id(\\d+)", staff("marketplace.manage"), h(async (req, res) => {
  if (!["published", "draft", "archived"].includes(req.body.status)) throw bad("Approve (published) or reject (draft / archived)");
  await q("UPDATE products SET status = $2, updated_at = now() WHERE id = $1", [req.params.id, req.body.status]);
  await log(req, "approve_product", "product", req.params.id, req.body);
  res.json({ ok: true });
}));
/** Settlement for a seller and period: delivered items of their products, less commission. */
async function settlementPreview(vendor_id, from, to) {
  const v = await one("SELECT * FROM vendors WHERE id = $1 AND is_seller", [vendor_id]);
  if (!v) throw bad("Seller not found");
  const g = await one(`SELECT COALESCE(sum(oi.total * (oi.qty - oi.returned_qty)::numeric / oi.qty), 0) AS gross FROM order_items oi JOIN orders o ON o.id = oi.order_id
    JOIN products p ON p.id = oi.product_id WHERE p.vendor_id = $1 AND o.status = 'delivered' AND o.created_at::date BETWEEN $2 AND $3`, [vendor_id, from, to]);
  const gross = round2(g.gross), commission = round2((gross * v.commission_rate) / 100);
  return { vendor: v, gross, commission, payout: round2(gross - commission) };
}
r.get("/marketplace/settlements", staff("marketplace.manage"), h(async (req, res) => {
  res.json(await all("SELECT s.*, v.name AS seller FROM seller_settlements s JOIN vendors v ON v.id = s.vendor_id ORDER BY s.id DESC LIMIT 300"));
}));
r.post("/marketplace/settlements", staff("marketplace.manage"), h(async (req, res) => {
  need(req.body, ["vendor_id", "from", "to"]);
  const pv = await settlementPreview(req.body.vendor_id, req.body.from, req.body.to);
  if (req.body.preview) return res.json(pv);
  if (!(pv.gross > 0)) throw bad("No delivered sales for this seller in that period");
  const s = await tx(async (c) => {
    const s = (await c.query("INSERT INTO seller_settlements(vendor_id, period_from, period_to, gross, commission, payout) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *",
      [req.body.vendor_id, req.body.from, req.body.to, pv.gross, pv.commission, pv.payout])).rows[0];
    // seller's goods were sold by us: move their share out of sales into seller payable, keeping the commission as income
    await post(c, { party_type: "vendor", party_id: s.vendor_id, ref_type: "settlement", ref_id: s.id, narration: `Seller settlement ${s.period_from} → ${s.period_to}`,
      lines: [{ account: "sales", debit: pv.gross }, { account: "commission", credit: pv.commission }, { account: "seller_payable", credit: pv.payout, party: true }] });
    return s;
  });
  await log(req, "create", "settlement", s.id, pv);
  res.status(201).json(s);
}));
r.post("/marketplace/settlements/:id(\\d+)/pay", staff("marketplace.manage"), h(async (req, res) => {
  await tx(async (c) => {
    const s = (await c.query("UPDATE seller_settlements SET status = 'paid', paid_on = current_date, reference = $2 WHERE id = $1 AND status = 'pending' RETURNING *", [req.params.id, req.body.reference || null])).rows[0];
    if (!s) throw bad("Settlement not found or already paid");
    await post(c, { party_type: "vendor", party_id: s.vendor_id, ref_type: "settlement_payout", ref_id: s.id, narration: `Seller payout ${req.body.reference || ""}`.trim(),
      lines: [{ account: "seller_payable", debit: s.payout, party: true }, { account: "bank", credit: s.payout }] });
  });
  await log(req, "pay", "settlement", req.params.id, req.body);
  res.json({ ok: true });
}));

module.exports = r;
