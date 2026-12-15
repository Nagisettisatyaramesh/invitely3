/* Quotations, B2B / credit sales, returns, customers & loyalty, offers & pricing, delivery zones. */
(function () {
  const { esc, inr, inr2, num, date, dt, pill, today } = VV;

  /* ================= Sales: quotations, B2B, returns ================= */
  VV.route("sales", { title: "Quotes, B2B & returns", perm: ["sales.read"], render: async (el, [tab = "quotations"]) => {
    const w = VV.can("sales.write");
    el.innerHTML = `${VV.head("Quotes, B2B & returns", "Quotations for customers, wholesale / credit sales to retailers, and all returns.",
        w ? (tab === "quotations" ? '<button class="btn primary" id="sNew">+ Quotation</button>' : tab === "b2b" ? '<button class="btn primary" id="sNew">+ B2B sale</button>' : "") : "")}
      ${VV.tabs([["quotations", "Quotations"], ["b2b", "B2B / credit sales"], ["returns", "Returns"]], tab, "sales")}<div class="card" id="sbox"></div>`;
    const box = el.querySelector("#sbox"), newBtn = el.querySelector("#sNew");
    if (tab === "quotations") {
      const rows = await VV.get("/admin/sales/quotations");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Quote", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "customer", label: "Customer", f: (r) => esc(r.customer || "—") },
        { k: "items", label: "Items", f: (r) => r.items.map((i) => `${esc(i.name)} × ${i.qty} @ ${inr(i.price)}`).join("<br>") }, VV.money("total", "Total"), { k: "valid_until", label: "Valid until", f: (r) => date(r.valid_until) },
        { k: "status", label: "Status", f: (r) => pill(r.status) + (r.order_no ? `<div class="small">${esc(r.order_no)}</div>` : "") },
        { k: "a", label: "", f: (r) => `<button class="btn sm" data-print="${r.id}">Print</button> ${w && r.status === "open" ? `<button class="btn sm primary" data-conv="${r.id}">Convert to sale</button>` : ""}` }], { empty: "No quotations yet." });
      box.querySelectorAll("[data-print]").forEach((b) => (b.onclick = () => printQuote(rows.find((r) => r.id === Number(b.dataset.print)))));
      box.querySelectorAll("[data-conv]").forEach((b) => (b.onclick = async () => {
        const qt = rows.find((r) => r.id === Number(b.dataset.conv));
        const locs = await VV.locOptions(["shop", "godown", "exhibition"]);
        VV.formModal({ title: `Convert ${qt.no} to a sale`, size: "narrow", cols: "", fields: [{ k: "location_id", label: "Sell from", type: "select", numeric: true, blank: false, options: locs },
          { k: "mode", label: "Payment now", type: "select", blank: "None — credit sale (approved retailers only)", options: [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"], ["bank", "Bank transfer"]] }, { k: "amount", label: "Amount", type: "number", value: qt.total }],
          onSave: async (v) => { const o = await VV.post(`/admin/sales/quotations/${qt.id}/convert`, { location_id: v.location_id, payments: v.mode ? [{ mode: v.mode, amount: v.amount }] : [] }); VV.toast(`Sale ${o.no} created`, "ok"); VV.refresh(); } });
      }));
      newBtn && (newBtn.onclick = () => saleDialog("quote"));
    }
    if (tab === "b2b") {
      const rows = await VV.get("/admin/orders?channel=b2b");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Order", f: (r) => `<b>${esc(r.no)}</b><div class="muted small">${esc(r.invoice_no || "")}</div>` }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "customer", label: "Retailer" },
        { k: "status", label: "Status", f: (r) => pill(r.status) }, VV.money("total", "Total"), VV.money("paid", "Paid"), { k: "due", label: "Due", cls: "num", f: (r) => (r.total - r.paid > 0.009 ? `<b style="color:var(--bad)">${inr(r.total - r.paid)}</b>` : "—") }],
        { onRow: (r) => VV.openOrder(r.id), empty: "No B2B sales yet. Approve a retailer in Customers first." });
      newBtn && (newBtn.onclick = () => saleDialog("b2b"));
    }
    if (tab === "returns") {
      const rows = await VV.get("/admin/sales/returns");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Return", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "created_at", label: "Date", f: (r) => dt(r.created_at) }, { k: "order_no", label: "Order" }, { k: "customer", label: "Customer", f: (r) => esc(r.customer || "Walk-in") },
        { k: "condition", label: "Condition", f: (r) => pill(r.condition === "damaged" ? "damaged" : "received", r.condition) }, { k: "location", label: "Stock to" }, { k: "refund_mode", label: "Refund", f: (r) => esc(r.refund_mode.replace("_", " ")) }, { k: "reason", label: "Reason" }, VV.money("amount", "Amount")],
        { onRow: (r) => VV.openOrder(r.order_id), empty: "No returns. To record one, open the order and choose Return / exchange." });
    }
  } });

  async function saleDialog(kind) {
    const custs = await VV.get(kind === "b2b" ? "/admin/customers?type=b2b&b2b_status=approved" : "/admin/customers");
    const locs = await VV.locOptions(["shop", "godown"]);
    let ed;
    const isB2B = kind === "b2b";
    VV.modal({ title: isB2B ? "B2B / credit sale" : "New quotation", size: "wide", body: `<div class="grid g3">
      ${VV.fields([{ k: "customer_id", label: isB2B ? "Retailer" : "Customer", type: "select", req: isB2B, options: custs.map((c) => [c.id, `${c.business_name || c.name} · ${c.phone}${isB2B ? ` · limit ${inr(c.credit_limit)}, due ${inr(c.outstanding)}` : ""}`]) },
        ...(isB2B ? [{ k: "location_id", label: "Supply from", type: "select", blank: false, options: locs }, { k: "notes", label: "Notes / transport" }] : [{ k: "valid_until", label: "Valid until", type: "date", value: new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10) }])])}
      <div class="span-all" id="sdItems"></div>
      ${isB2B ? '<div class="span-all callout">Prices default to each saree\'s wholesale price (or an active wholesale price list). Leave payment for later to sell on credit within the retailer\'s limit.</div>' : ""}
      ${isB2B ? `<div class="span-all grid g3">${VV.fields([{ k: "pay_mode", label: "Payment now", type: "select", blank: "None — on credit", options: [["bank", "Bank transfer"], ["upi", "UPI"], ["cash", "Cash"], ["cheque", "Cheque"]] }, { k: "pay_amount", label: "Amount", type: "number" }, { k: "pay_ref", label: "Reference" }])}</div>` : ""}</div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="sdSave">${isB2B ? "Create sale & invoice" : "Save quotation"}</button>`,
      onOpen: (m, close) => {
        ed = VV.lineEditor(m.querySelector("#sdItems"), { cols: ["qty", "cost"], costKey: "price", costLabel: isB2B ? "Wholesale price" : "Quoted price",
          mapNew: isB2B ? (p) => ({ price: p.wholesale_price || p.price, base: p.wholesale_price || p.price, hint: `retail ${inr(p.price)}` }) : null });
        m.querySelector("#sdSave").onclick = async () => {
          try {
            const h = VV.read(m, [{ k: "customer_id", label: isB2B ? "Retailer" : "Customer", type: "select", numeric: true, req: isB2B }, { k: "location_id", type: "select", numeric: true }, { k: "notes" }, { k: "valid_until" }, { k: "pay_mode" }, { k: "pay_amount", type: "number" }, { k: "pay_ref" }]);
            const items = ed.lines.map((l) => ({ product_id: l.product_id, qty: l.qty, price: isB2B ? (l.price === l.base || l.price == null ? undefined : l.price) : l.price }));
            if (isB2B) {
              const o = await VV.post("/admin/sales/b2b", { customer_id: h.customer_id, location_id: h.location_id, notes: h.notes, items,
                payments: h.pay_mode && h.pay_amount ? [{ mode: h.pay_mode === "cheque" ? "bank" : h.pay_mode, amount: h.pay_amount, reference: h.pay_ref }] : [] });
              VV.toast(`B2B sale ${o.no} · invoice ${o.invoice_no}`, "ok");
            } else {
              const q = await VV.post("/admin/sales/quotations", { customer_id: h.customer_id, valid_until: h.valid_until, items });
              VV.toast(`Quotation ${q.no} saved`, "ok");
            }
            close(); VV.refresh();
          } catch (e) { VV.fail(e); }
        };
      } });
  }
  async function printQuote(q) {
    const store = (await VV.lookup("settings")).store || {};
    VV.print(`<div class="invoice"><div class="head"><div><h1>${esc(store.name || "Vastraa Villa")}</h1><div>${esc(store.address || "")}</div><div>${esc(store.phone || "")}</div></div>
      <div style="text-align:right"><h2 style="margin:0">QUOTATION</h2><div><b>${esc(q.no)}</b></div><div>${date(q.created_at)}</div>${q.valid_until ? `<div>Valid until ${date(q.valid_until)}</div>` : ""}</div></div>
      <p><b>To:</b> ${esc(q.customer || "—")} ${esc(q.phone || "")}</p>
      <table><thead><tr><th>#</th><th>Saree</th><th class="r">Qty</th><th class="r">Price (incl. GST)</th><th class="r">Amount</th></tr></thead><tbody>${q.items.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.name)} (${esc(i.sku || "")})</td><td class="r">${i.qty}</td><td class="r">${inr2(i.price)}</td><td class="r">${inr2(i.qty * i.price)}</td></tr>`).join("")}</tbody></table>
      <p style="text-align:right;font-size:15px"><b>Total ${inr2(q.total)}</b></p><p><small>Prices include GST. Subject to stock availability.</small></p></div>`);
  }

  /* ================= Customers ================= */
  VV.route("customers", { title: "Customers", perm: ["customers.read"], render: async (el, [tab = "all"]) => {
    const w = VV.can("customers.write");
    el.innerHTML = `${VV.head("Customers", "Retail customers, retailers (B2B), loyalty points and store credit.", w ? '<button class="btn primary" id="cNew">+ Customer</button>' : "")}
      ${VV.tabs([["all", "All customers"], ["retailers", "Retailers"], ["requests", "Retailer requests"]], tab, "customers")}
      <div class="filters"><input class="inp" id="cq" placeholder="Name, mobile, email, business"><button class="btn" id="cexp">Export CSV</button></div><div class="card" id="cbox"></div>`;
    const qs = tab === "retailers" ? "type=b2b&b2b_status=approved" : tab === "requests" ? "b2b_status=pending" : "";
    let rows = [];
    const cols = [{ k: "name", label: "Customer", f: (r) => `<b>${esc(r.business_name || r.name)}</b>${r.business_name ? `<div class="muted small">${esc(r.name)}</div>` : ""}` }, { k: "phone", label: "Mobile" }, { k: "email", label: "Email" },
      { k: "type", label: "Type", f: (r) => pill(r.type === "b2b" ? "info" : "", r.type === "b2b" ? "retailer" : "retail") + (r.b2b_status === "pending" ? " " + pill("pending", "approval pending") : "") }, { k: "tier", label: "Tier" },
      { k: "orders", label: "Orders", cls: "num" }, VV.money("spent", "Spent"), { k: "loyalty_points", label: "Points", cls: "num" }, VV.money("store_credit", "Store credit"), { k: "outstanding", label: "Due", cls: "num", f: (r) => (r.outstanding > 0.009 ? `<b style="color:var(--bad)">${inr(r.outstanding)}</b>` : "—") },
      { k: "a", label: "", f: (r) => (w && r.b2b_status === "pending" ? `<button class="btn sm primary" data-appr="${r.id}">Approve</button> <button class="btn sm ghost danger" data-rej="${r.id}">Reject</button>` : "") }];
    const load = async (q = "") => {
      rows = await VV.get(`/admin/customers?${qs}&q=${encodeURIComponent(q)}`);
      el.querySelector("#cbox").innerHTML = VV.table(rows, cols, { onRow: (r) => openCustomer(r.id), empty: tab === "requests" ? "No retailer requests waiting." : "No customers yet." });
      el.querySelectorAll("[data-appr]").forEach((b) => (b.onclick = () => VV.formModal({ title: "Approve retailer", size: "narrow", cols: "", fields: [{ k: "credit_limit", label: "Credit limit (₹)", type: "number", value: 0, hint: "0 = must pay in full" }],
        onSave: async (v) => { await VV.put("/admin/customers/" + b.dataset.appr, { b2b_status: "approved", type: "b2b", credit_limit: v.credit_limit || 0 }); VV.toast("Retailer approved — they now see wholesale prices", "ok"); load(); } })));
      el.querySelectorAll("[data-rej]").forEach((b) => (b.onclick = async () => { await VV.put("/admin/customers/" + b.dataset.rej, { b2b_status: "rejected" }); load(); }));
    };
    let t;
    el.querySelector("#cq").oninput = (e) => { clearTimeout(t); t = setTimeout(() => load(e.target.value), 250); };
    el.querySelector("#cexp").onclick = () => VV.csv("customers", rows, cols.slice(0, -1).map((c) => ({ ...c, raw: (r) => r[c.k] })));
    el.querySelector("#cNew") && (el.querySelector("#cNew").onclick = () => VV.formModal({ title: "New customer", fields: CUST_FIELDS, onSave: async (v) => { await VV.post("/admin/customers", v); load(); } }));
    await load();
  } });
  const CUST_FIELDS = [{ k: "name", label: "Name", req: true }, { k: "phone", label: "Mobile", req: true, max: 10 }, { k: "email", label: "Email", type: "email" },
    { k: "type", label: "Type", type: "select", blank: false, options: [["retail", "Retail"], ["b2b", "Retailer (B2B)"]] }, { k: "business_name", label: "Business name" }, { k: "gstin", label: "GSTIN", max: 15 }];
  async function openCustomer(id) {
    const c = await VV.get("/admin/customers/" + id);
    const w = VV.can("customers.write");
    VV.modal({ title: c.business_name || c.name, size: "wide", body: `<div class="grid g3" style="align-items:start"><div class="stack">
        <dl class="kv"><dt>Name</dt><dd>${esc(c.name)}</dd><dt>Mobile</dt><dd>${esc(c.phone)}</dd><dt>Email</dt><dd>${esc(c.email || "—")}</dd><dt>Type</dt><dd>${c.type === "b2b" ? "Retailer" : "Retail"} ${c.b2b_status !== "none" ? pill(c.b2b_status) : ""}</dd>
          ${c.gstin ? `<dt>GSTIN</dt><dd class="mono">${esc(c.gstin)}</dd>` : ""}<dt>Tier</dt><dd>${esc(c.tier)}</dd><dt>Points</dt><dd>${num(c.loyalty_points)}</dd><dt>Store credit</dt><dd>${inr2(c.store_credit)}</dd>
          ${c.type === "b2b" ? `<dt>Credit limit</dt><dd>${inr(c.credit_limit)}</dd>` : ""}<dt>Outstanding</dt><dd>${inr2(c.outstanding)}</dd><dt>Referral code</dt><dd class="mono">${esc(c.referral_code || "—")}</dd><dt>Since</dt><dd>${date(c.created_at)}</dd></dl>
        ${c.addresses.length ? `<div><h3>Addresses</h3>${c.addresses.map((a) => `<p class="small">${esc(a.name)}, ${esc(a.line1)} ${esc(a.line2 || "")}, ${esc(a.city)}, ${esc(a.state)} – ${esc(a.pincode)}</p>`).join("")}</div>` : ""}
        ${c.wishlist.length ? `<div><h3>Wishlist</h3><p class="small">${c.wishlist.map((p) => esc(p.name)).join(", ")}</p></div>` : ""}
        ${c.referrals.length ? `<div><h3>Referred</h3><p class="small">${c.referrals.map((p) => esc(p.name)).join(", ")}</p></div>` : ""}</div>
      <div class="span2 stack"><h3>Purchase history</h3>${VV.table(c.orders, [{ k: "no", label: "Order" }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "channel", label: "Channel", f: (r) => pill(r.channel) }, { k: "status", label: "Status", f: (r) => pill(r.status) }, VV.money("total", "Total"), VV.money("paid", "Paid")],
          { onRow: (r) => { VV.closeModal(); VV.openOrder(r.id); }, empty: "No purchases yet." })}
        <h3>Loyalty points</h3>${VV.table(c.points, [{ k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "reason", label: "Reason" }, { k: "ref", label: "Ref" }, { k: "points", label: "Points", cls: "num", f: (r) => (r.points > 0 ? "+" : "") + r.points }], { empty: "No points yet." })}</div></div>`,
      foot: `${w ? '<button class="btn" id="cEdit">Edit</button><button class="btn" id="cAdj">Adjust points / credit</button>' : ""}${VV.can("pos.use", "customers.write") && c.loyalty_points ? '<button class="btn" id="cRed">Redeem points</button>' : ""}${c.outstanding > 0.009 && VV.can("sales.write", "accounts.write") ? '<button class="btn primary" id="cPay">Receive payment</button>' : ""}`,
      onOpen: (m, close) => {
        const $ = (s) => m.querySelector(s);
        const again = () => { close(); openCustomer(id); };
        $("#cEdit") && ($("#cEdit").onclick = () => { close(); VV.formModal({ title: "Edit customer", fields: [...CUST_FIELDS, { k: "credit_limit", label: "Credit limit", type: "number" }, { k: "b2b_status", label: "Retailer status", type: "select", blank: false, options: [["none", "Not a retailer"], ["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"]] }, { k: "tier", label: "Tier", type: "select", blank: false, options: [["Silk", "Silk"], ["Gold", "Gold"], ["Heritage", "Heritage"]] }], data: c,
          onSave: async (v) => { await VV.put("/admin/customers/" + id, v); openCustomer(id); VV.refresh(); } }); });
        $("#cAdj") && ($("#cAdj").onclick = () => VV.formModal({ title: "Adjust points / store credit", size: "narrow", cols: "", fields: [{ k: "points", label: "Points (+ add / − remove)", type: "number", value: 0 }, { k: "store_credit", label: "Store credit ₹ (+ / −)", type: "number", value: 0 }, { k: "reason", label: "Reason", req: true }],
          onSave: async (v) => { await VV.post(`/admin/customers/${id}/adjust`, v); setTimeout(again); } }));
        $("#cRed") && ($("#cRed").onclick = () => VV.formModal({ title: "Redeem points to store credit", size: "narrow", cols: "", fields: [{ k: "points", label: `Points (has ${c.loyalty_points})`, type: "number", req: true, value: c.loyalty_points }],
          onSave: async (v) => { const r = await VV.post(`/admin/customers/${id}/redeem`, v); VV.toast(`${inr2(r.value)} added to store credit`, "ok"); setTimeout(again); } }));
        $("#cPay") && ($("#cPay").onclick = () => VV.formModal({ title: "Receive payment on account", size: "narrow", cols: "", fields: [{ k: "amount", label: "Amount", type: "number", req: true, value: c.outstanding }, { k: "mode", label: "Mode", type: "select", blank: false, options: [["bank", "Bank transfer"], ["upi", "UPI"], ["cash", "Cash"], ["card", "Card"]] }, { k: "reference", label: "Reference" }],
          onSave: async (v) => { await VV.post("/admin/payments", { ...v, customer_id: id }); setTimeout(again); } }));
      } });
  }

  /* ================= Offers & pricing ================= */
  VV.route("offers", { title: "Offers & pricing", perm: ["offers.write"], render: async (el, [tab = "coupons"]) => {
    const cats = await VV.lookup("categories");
    const catOpts = cats.map((c) => [c.id, c.name]);
    el.innerHTML = `${VV.head("Offers & pricing", "Coupons, automatic discounts, festival / branch / wholesale price lists and gift vouchers.", '<button class="btn primary" id="oNew">+ New</button>')}
      ${VV.tabs([["coupons", "Coupons"], ["discounts", "Discounts"], ["price-lists", "Price lists"], ["vouchers", "Gift vouchers"]], tab, "offers")}<div class="card" id="obox"></div>`;
    const box = el.querySelector("#obox"), newBtn = el.querySelector("#oNew");
    const window_ = (r) => (r.starts_on || r.ends_on ? `${r.starts_on ? date(r.starts_on) : "…"} → ${r.ends_on ? date(r.ends_on) : "…"}` : "Always");
    if (tab === "coupons") {
      const F = [{ k: "code", label: "Code", req: true }, { k: "description", label: "Description shown to customers" }, { k: "kind", label: "Type", type: "select", blank: false, options: [["percent", "% off"], ["flat", "₹ off"]] }, { k: "value", label: "Value", type: "number", req: true },
        { k: "max_discount", label: "Maximum discount ₹", type: "number" }, { k: "min_order", label: "Minimum order ₹", type: "number", value: 0 }, { k: "usage_limit", label: "Total uses allowed", type: "number" }, { k: "starts_on", label: "Starts", type: "date" }, { k: "ends_on", label: "Ends", type: "date" },
        { k: "first_order_only", label: "First order only", type: "check" }, { k: "referral", label: "Referral coupon", type: "check" }, { k: "active", label: "Active", type: "check", value: true }];
      const rows = await VV.get("/admin/coupons");
      box.innerHTML = VV.table(rows, [{ k: "code", label: "Code", f: (r) => `<b class="mono">${esc(r.code)}</b><div class="muted small">${esc(r.description || "")}</div>` }, { k: "value", label: "Offer", f: (r) => (r.kind === "percent" ? `${r.value}%${r.max_discount ? ` up to ${inr(r.max_discount)}` : ""}` : inr(r.value)) },
        { k: "min_order", label: "Min order", cls: "num", f: (r) => inr(r.min_order) }, { k: "f", label: "Rules", f: (r) => [r.first_order_only && "first order", r.referral && "referral"].filter(Boolean).join(", ") || "—" }, { k: "w", label: "When", f: window_ },
        { k: "used_count", label: "Used", cls: "num", f: (r) => `${r.used_count}${r.usage_limit ? " / " + r.usage_limit : ""}` }, { k: "active", label: "", f: (r) => (r.active ? pill("published", "active") : pill("archived", "off")) }],
        { onRow: (r) => VV.formModal({ title: "Edit coupon", cols: "g3", size: "wide", fields: F, data: r, onSave: async (v) => { await VV.put("/admin/coupons/" + r.id, v); VV.refresh(); } }) });
      newBtn.onclick = () => VV.formModal({ title: "New coupon", cols: "g3", size: "wide", fields: F, onSave: async (v) => { await VV.post("/admin/coupons", v); VV.refresh(); } });
    }
    if (tab === "discounts") {
      const F = [{ k: "name", label: "Name", req: true }, { k: "scope", label: "Applies to", type: "select", blank: false, options: [["category", "A category"], ["product", "One product"], ["cart", "Whole cart"]] },
        { k: "category_id", label: "Category", type: "select", numeric: true, options: catOpts }, { k: "product_id", label: "Product ID", type: "number", hint: "For a single product" }, { k: "kind", label: "Type", type: "select", blank: false, options: [["percent", "% off"], ["flat", "₹ off"]] },
        { k: "value", label: "Value", type: "number", req: true }, { k: "min_cart", label: "Minimum cart ₹ (cart discounts)", type: "number", value: 0 }, { k: "starts_on", label: "Starts", type: "date" }, { k: "ends_on", label: "Ends", type: "date" }, { k: "active", label: "Active", type: "check", value: true }];
      const rows = await VV.get("/admin/discounts");
      box.innerHTML = VV.table(rows, [{ k: "name", label: "Discount", f: (r) => `<b>${esc(r.name)}</b>` }, { k: "scope", label: "Scope", f: (r) => esc(r.scope === "category" ? (cats.find((c) => c.id === r.category_id) || {}).name || "Category" : r.scope === "product" ? "Product #" + r.product_id : "Cart ≥ " + inr(r.min_cart)) },
        { k: "value", label: "Offer", f: (r) => (r.kind === "percent" ? r.value + "%" : inr(r.value)) }, { k: "w", label: "When", f: window_ }, { k: "active", label: "", f: (r) => (r.active ? pill("published", "active") : pill("archived", "off")) }],
        { onRow: (r) => VV.formModal({ title: "Edit discount", cols: "g3", size: "wide", fields: F, data: r, onSave: async (v) => { await VV.put("/admin/discounts/" + r.id, v); VV.refresh(); } }), empty: "No automatic discounts. They apply at checkout and POS without a code." });
      newBtn.onclick = () => VV.formModal({ title: "New discount", cols: "g3", size: "wide", fields: F, onSave: async (v) => { await VV.post("/admin/discounts", v); VV.refresh(); } });
    }
    if (tab === "price-lists") {
      const locs = (await VV.lookup("locations")).map((l) => [l.id, l.name]);
      const F = [{ k: "name", label: "Name", req: true, placeholder: "e.g. Diwali 2026" }, { k: "type", label: "Type", type: "select", blank: false, options: [["festival", "Festival pricing"], ["branch", "Branch pricing"], ["wholesale", "Wholesale (retailers)"]] },
        { k: "location_id", label: "Only at location", type: "select", numeric: true, blank: "All locations & online", options: locs }, { k: "starts_on", label: "Starts", type: "date" }, { k: "ends_on", label: "Ends", type: "date" }, { k: "active", label: "Active", type: "check", value: true },
        { type: "section", label: "Fill prices" }, { k: "apply_percent", label: "% off current price", type: "number", hint: "Optional: fills every product (or one category) automatically" }, { k: "apply_category_id", label: "Category", type: "select", numeric: true, blank: "All categories", options: catOpts }];
      const rows = await VV.get("/admin/price-lists");
      box.innerHTML = VV.table(rows, [{ k: "name", label: "Price list", f: (r) => `<b>${esc(r.name)}</b>` }, { k: "type", label: "Type", f: (r) => pill(r.type) }, { k: "location", label: "Where", f: (r) => esc(r.location || "Everywhere") }, { k: "w", label: "When", f: window_ },
        { k: "items", label: "Products", cls: "num" }, { k: "active", label: "", f: (r) => (r.active ? pill("published", "active") : pill("archived", "off")) }], { onRow: (r) => priceListDialog(r.id, F), empty: "No price lists. Use them for festival sales, branch-specific prices or retailer rates." });
      newBtn.onclick = () => VV.formModal({ title: "New price list", cols: "g3", size: "wide", fields: F, onSave: async (v) => { if (v.apply_percent == null) delete v.apply_category_id; else v.apply_category_id = v.apply_category_id ?? null; await VV.post("/admin/price-lists", v); VV.refresh(); } });
    }
    if (tab === "vouchers") {
      const rows = await VV.get("/admin/gift-vouchers?all=1");
      box.innerHTML = VV.table(rows, [{ k: "code", label: "Code", f: (r) => `<b class="mono">${esc(r.code)}</b>` }, VV.money("amount", "Value"), VV.money("balance", "Balance"), { k: "expires_on", label: "Expires", f: (r) => date(r.expires_on) },
        { k: "created_at", label: "Issued", f: (r) => date(r.created_at) }, { k: "active", label: "", f: (r) => (r.active ? pill("published", "active") : pill("archived", "off")) }, { k: "p", label: "", f: (r) => `<button class="btn sm" data-pv="${r.id}">Print</button>` }], { empty: "No gift vouchers issued." });
      box.querySelectorAll("[data-pv]").forEach((b) => (b.onclick = () => { const v = rows.find((r) => r.id === Number(b.dataset.pv)); VV.print(`<div style="width:150mm;border:2px solid #C3A16B;padding:12mm;font-family:Georgia,serif;text-align:center"><div style="letter-spacing:.3em;font-size:22px">VASTRAA VILLA</div><div style="margin:6mm 0;font-size:14px">GIFT VOUCHER</div><div style="font-size:40px">${inr(v.amount)}</div><div style="margin:6mm auto;width:90mm">${VV.barcodeSvg(v.code, { height: 40 })}</div>${v.expires_on ? `<div>Valid until ${date(v.expires_on)}</div>` : ""}</div>`); }));
      newBtn.onclick = () => VV.formModal({ title: "Issue gift voucher", size: "narrow", cols: "", fields: [{ k: "amount", label: "Value ₹", type: "number", req: true }, { k: "code", label: "Code", hint: "Leave empty to generate" }, { k: "expires_on", label: "Expires on", type: "date", value: new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10) }],
        extra: '<p class="muted small">Collect the voucher value from the buyer at POS (or record it in Accounts) — redemption is tracked against the balance.</p>',
        onSave: async (v) => { const g = await VV.post("/admin/gift-vouchers", v); VV.toast(`Voucher ${g.code} issued`, "ok"); VV.refresh(); } });
    }
  } });
  async function priceListDialog(id, F) {
    const pl = await VV.get("/admin/price-lists/" + id);
    let ed;
    VV.modal({ title: pl.name, size: "wide", body: `<form class="grid g3" id="plf">${VV.fields(F.filter((f) => !["apply_percent", "apply_category_id"].includes(f.k) && f.type !== "section"), pl)}</form><h3 style="margin:16px 0 8px">Prices</h3><div id="plItems"></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="plSave">Save</button>`,
      onOpen: (m, close) => {
        ed = VV.lineEditor(m.querySelector("#plItems"), { cols: ["cost"], costKey: "price", costLabel: "Price in this list", initial: pl.items.map((i) => ({ product_id: i.product_id, name: i.name, sku: i.sku, price: i.price, hint: `base ${inr(i.base_price)}` })) });
        m.querySelector("#plSave").onclick = async () => { try { const v = VV.read(m, F.filter((f) => !["apply_percent", "apply_category_id"].includes(f.k) && f.type !== "section")); await VV.put("/admin/price-lists/" + id, { ...v, items: ed.lines.map((l) => ({ product_id: l.product_id, price: l.price })) }); close(); VV.refresh(); } catch (e) { VV.fail(e); } };
      } });
  }

  /* ================= Delivery ================= */
  VV.route("delivery", { title: "Delivery", perm: ["delivery.write", "orders.write"], render: async (el) => {
    const zones = await VV.get("/admin/shipping-zones");
    const couriers = await VV.lookup("couriers");
    const F = [{ k: "name", label: "Zone name", req: true }, { k: "pincode_prefixes", label: "PIN code prefixes", hint: "e.g. 50, 51, 600 — empty = rest of India" }, { k: "standard_rate", label: "Standard rate ₹", type: "number", req: true },
      { k: "express_rate", label: "Express rate ₹", type: "number" }, { k: "free_above", label: "Free standard delivery above ₹", type: "number" }, { k: "eta_days", label: "Days to deliver", type: "number", value: 5 }, { k: "sort", label: "Match order", type: "number", value: 5, hint: "Lower is checked first" }];
    el.innerHTML = `${VV.head("Delivery", "Shipping zones and rates used at checkout; couriers for dispatch and tracking.", VV.can("delivery.write") ? '<button class="btn primary" id="zNew">+ Zone</button>' : "")}
      <div class="card">${VV.table(zones, [{ k: "name", label: "Zone", f: (r) => `<b>${esc(r.name)}</b>` }, { k: "pincode_prefixes", label: "PIN prefixes", f: (r) => esc(r.pincode_prefixes.join(", ") || "Rest of India") }, VV.money("standard_rate", "Standard"), VV.money("express_rate", "Express"),
        VV.money("free_above", "Free above"), { k: "eta_days", label: "ETA (days)", cls: "num" }], { onRow: VV.can("delivery.write") ? (r) => VV.formModal({ title: "Edit zone", fields: F, data: r, onSave: async (v) => { await VV.put("/admin/shipping-zones/" + r.id, v); VV.refresh(); } }) : null })}</div>
      <div class="card pad" style="margin-top:16px"><h3>Couriers</h3><p class="muted">When you ship an order, choose the courier and enter the AWB — the customer is sent a tracking link and the order shows it on the Track Order page.</p>
        <div class="row">${couriers.map((c) => `<span class="pill ${c.integrated ? "ok" : ""}">${esc(c.name)}${c.integrated ? " · connected" : ""}</span>`).join("")}</div>
        <p class="small muted" style="margin-bottom:0">Automatic AWB booking and live tracking need courier API keys (Shiprocket covers Delhivery, Blue Dart and DTDC) — add them to the server settings when the accounts are ready.</p></div>`;
    el.querySelector("#zNew") && (el.querySelector("#zNew").onclick = () => VV.formModal({ title: "New zone", fields: F, onSave: async (v) => { await VV.post("/admin/shipping-zones", v); VV.refresh(); } }));
  } });
})();
