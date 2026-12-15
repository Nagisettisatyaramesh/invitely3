/* Marketplace (admin + seller portal + seller registration), users & roles, activity log, settings, notifications, my account (password, 2FA). */
(function () {
  const { esc, inr, inr2, num, date, dt, pill, today } = VV;

  /* ================= Marketplace admin ================= */
  VV.route("marketplace", { title: "Sellers & payouts", perm: ["marketplace.manage"], render: async (el, [tab = "sellers"]) => {
    el.innerHTML = `${VV.head("Marketplace", "Approve sellers and their sarees, set commission, settle and pay out.", tab === "settlements" ? '<button class="btn primary" id="stNew">+ Settlement</button>' : "")}
      ${VV.tabs([["sellers", "Sellers"], ["products", "Product approvals"], ["settlements", "Settlements & payouts"]], tab, "marketplace")}<div class="card" id="mbox"></div>`;
    const box = el.querySelector("#mbox");
    if (tab === "sellers") {
      const rows = await VV.get("/admin/marketplace/sellers");
      box.innerHTML = VV.table(rows, [{ k: "name", label: "Seller", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.code)} · ${esc(r.login_email || "")}</div>` }, { k: "contact_person", label: "Contact", f: (r) => `${esc(r.contact_person || "")}<div class="muted small">${esc(r.phone || "")}</div>` },
        { k: "gstin", label: "GSTIN", f: (r) => `<span class="mono">${esc(r.gstin || "—")}</span>` }, { k: "commission_rate", label: "Commission", cls: "num", f: (r) => r.commission_rate + "%" }, { k: "products", label: "Products", cls: "num", f: (r) => `${r.products}${r.pending_products ? ` <span class="pill warn">${r.pending_products} pending</span>` : ""}` },
        { k: "seller_status", label: "Status", f: (r) => pill(r.seller_status) }, { k: "a", label: "", f: (r) => `<button class="btn sm" data-ed="${r.id}">${r.seller_status === "pending" ? "Review" : "Edit"}</button>` }], { empty: "No sellers yet. Sellers apply from the sign-in page (Apply as a seller)." });
      box.querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => {
        const s = rows.find((r) => r.id === Number(b.dataset.ed));
        VV.formModal({ title: s.name, size: "narrow", cols: "", fields: [{ k: "seller_status", label: "Status", type: "select", blank: false, options: [["pending", "Pending review"], ["approved", "Approved — can sign in and list"], ["rejected", "Rejected"]] }, { k: "commission_rate", label: "Commission %", type: "number" }], data: s,
          extra: `<dl class="kv small" style="margin-top:12px"><dt>Bank</dt><dd>${esc(s.bank_name || "—")} ${esc(s.bank_account || "")} ${esc(s.ifsc || "")}</dd><dt>UPI</dt><dd>${esc(s.upi_id || "—")}</dd><dt>PAN</dt><dd>${esc(s.pan || "—")}</dd><dt>City</dt><dd>${esc(s.city || "—")}</dd></dl>`,
          onSave: async (v) => { await VV.put("/admin/marketplace/sellers/" + s.id, v); VV.refresh(); } });
      }));
    }
    if (tab === "products") {
      const rows = await VV.get("/admin/marketplace/products?status=pending_approval");
      box.innerHTML = VV.table(rows, [{ k: "name", label: "Saree", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.sku)} · ${esc(r.fabric || "")} ${esc(r.color || "")}</div>` }, { k: "seller", label: "Seller" }, VV.money("mrp", "MRP"), VV.money("price", "Price"),
        { k: "description", label: "Description", f: (r) => `<span class="small">${esc((r.description || "").slice(0, 120))}</span>` },
        { k: "a", label: "", f: (r) => `<button class="btn sm primary" data-ok="${r.id}">Approve</button> <button class="btn sm ghost danger" data-no="${r.id}">Reject</button>` }], { empty: "No seller products waiting for approval." });
      box.querySelectorAll("[data-ok]").forEach((b) => (b.onclick = async () => { await VV.put("/admin/marketplace/products/" + b.dataset.ok, { status: "published" }); VV.toast("Approved — now live on the store", "ok"); VV.refresh(); }));
      box.querySelectorAll("[data-no]").forEach((b) => (b.onclick = async () => { await VV.put("/admin/marketplace/products/" + b.dataset.no, { status: "archived" }); VV.refresh(); }));
    }
    if (tab === "settlements") {
      const rows = await VV.get("/admin/marketplace/settlements");
      box.innerHTML = VV.table(rows, [{ k: "id", label: "#", f: (r) => "S-" + r.id }, { k: "seller", label: "Seller" }, { k: "p", label: "Period", f: (r) => `${date(r.period_from)} – ${date(r.period_to)}` }, VV.money("gross", "Sales"), VV.money("commission", "Commission"), VV.money("payout", "Payout"),
        { k: "status", label: "Status", f: (r) => pill(r.status) + (r.reference ? `<div class="muted small">${esc(r.reference)}</div>` : "") }, { k: "a", label: "", f: (r) => (r.status === "pending" ? `<button class="btn sm primary" data-pay="${r.id}">Mark paid</button>` : "") }], { empty: "No settlements yet." });
      box.querySelectorAll("[data-pay]").forEach((b) => (b.onclick = () => VV.formModal({ title: "Pay out settlement", size: "narrow", cols: "", fields: [{ k: "reference", label: "UTR / reference", req: true }], onSave: async (v) => { await VV.post(`/admin/marketplace/settlements/${b.dataset.pay}/pay`, v); VV.refresh(); } })));
      el.querySelector("#stNew").onclick = async () => {
        const sellers = (await VV.get("/admin/marketplace/sellers")).filter((s) => s.seller_status === "approved");
        const first = new Date(); first.setDate(1); first.setMonth(first.getMonth() - 1);
        const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
        const F = [{ k: "vendor_id", label: "Seller", type: "select", numeric: true, req: true, options: sellers.map((s) => [s.id, s.name]) }, { k: "from", label: "From", type: "date", value: first.toISOString().slice(0, 10) }, { k: "to", label: "To", type: "date", value: last.toISOString().slice(0, 10) }];
        VV.formModal({ title: "New settlement", size: "narrow", cols: "", fields: F, saveLabel: "Calculate", onSave: async (v) => {
          const p = await VV.post("/admin/marketplace/settlements", { ...v, preview: true });
          setTimeout(() => VV.modal({ title: "Settlement", size: "narrow", body: `<dl class="kv"><dt>Seller</dt><dd>${esc(p.vendor.name)}</dd><dt>Delivered sales</dt><dd>${inr2(p.gross)}</dd><dt>Commission (${p.vendor.commission_rate}%)</dt><dd>− ${inr2(p.commission)}</dd><dt><b>Payout</b></dt><dd><b>${inr2(p.payout)}</b></dd></dl>`,
            foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="stOk" ${p.gross > 0 ? "" : "disabled"}>Create settlement</button>`,
            onOpen: (m, close) => (m.querySelector("#stOk").onclick = async () => { try { await VV.post("/admin/marketplace/settlements", v); close(); VV.refresh(); } catch (e) { VV.fail(e); } }) }));
        } });
      };
    }
  } });

  /* ================= Seller portal ================= */
  VV.route("seller", { title: "My seller portal", perm: ["seller.portal"], render: async (el, [tab = "overview"]) => {
    const s = await VV.get("/seller/summary");
    el.innerHTML = `${VV.head(s.seller.name, `Seller ${esc(s.seller.code)} · commission ${s.seller.commission_rate}%`, tab === "products" ? '<button class="btn primary" id="spNew">+ List a saree</button>' : "")}
      ${VV.tabs([["overview", "Overview"], ["products", "My sarees"], ["orders", "Orders"], ["settlements", "Payouts"]], tab, "seller")}<div id="sbox"></div>`;
    const box = el.querySelector("#sbox");
    if (tab === "overview") box.innerHTML = `<div class="kpis"><div class="card kpi"><div class="k">Sales</div><div class="v">${inr(s.sales)}</div><div class="s">${s.orders} orders · ${s.pieces} pcs</div></div>
      <div class="card kpi"><div class="k">Live sarees</div><div class="v">${s.products.live}</div><div class="s">${s.products.pending} awaiting approval</div></div>
      <div class="card kpi"><div class="k">Paid out</div><div class="v">${inr(s.payouts.paid)}</div></div><div class="card kpi"><div class="k">Payout pending</div><div class="v">${inr(s.payouts.pending)}</div></div></div>
      <div class="card pad"><p style="margin:0">List sarees under <b>My sarees</b>. Each listing is reviewed by Vastraa Villa before it goes live. Payouts are settled for delivered orders, less commission.</p></div>`;
    if (tab === "products") {
      const rows = await VV.get("/seller/products");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "name", label: "Saree", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.sku)}</div>` }, { k: "category", label: "Category" }, VV.money("mrp", "MRP"), VV.money("price", "Price"),
        { k: "stock", label: "Stock", cls: "num" }, { k: "status", label: "Status", f: (r) => pill(r.status) }, { k: "a", label: "", f: (r) => `<button class="btn sm" data-st="${r.id}">Update stock</button>` }], { empty: "You haven't listed any sarees yet." })}</div>`;
      box.querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => VV.formModal({ title: "Update stock", size: "narrow", cols: "", fields: [{ k: "stock", label: "Pieces available", type: "number", req: true, value: rows.find((r) => r.id === Number(b.dataset.st)).stock }],
        onSave: async (v) => { await VV.put(`/seller/products/${b.dataset.st}/stock`, v); VV.refresh(); } })));
      el.querySelector("#spNew").onclick = async () => {
        const cats = await VV.get("/admin/categories").catch(() => []);
        VV.formModal({ title: "List a saree", fields: [{ k: "name", label: "Saree name", req: true, span: true }, { k: "category_id", label: "Category", type: "select", numeric: true, options: cats.map((c) => [c.id, c.name]) }, { k: "fabric", label: "Fabric" }, { k: "color", label: "Colour" },
          { k: "occasion", label: "Occasion" }, { k: "mrp", label: "MRP ₹", type: "number", req: true }, { k: "price", label: "Selling price ₹", type: "number", req: true }, { k: "stock", label: "Pieces available", type: "number", req: true, value: 1 }, { k: "description", label: "Description", type: "textarea", span: true }],
          onSave: async (v) => { await VV.post("/seller/products", v); VV.toast("Sent for approval", "ok"); VV.refresh(); } });
      };
    }
    if (tab === "orders") {
      const rows = await VV.get("/seller/orders");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "no", label: "Order" }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "name", label: "Saree", f: (r) => `${esc(r.name)}<div class="muted small">${esc(r.sku)}</div>` }, { k: "qty", label: "Qty", cls: "num" }, VV.money("total", "Amount"),
        { k: "ship", label: "Ship to", f: (r) => esc([r.ship_city, r.ship_state].filter(Boolean).join(", ") || "In store") }, { k: "status", label: "Status", f: (r) => pill(r.status) }], { empty: "No orders yet." })}</div>`;
    }
    if (tab === "settlements") {
      const rows = await VV.get("/seller/settlements");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "p", label: "Period", f: (r) => `${date(r.period_from)} – ${date(r.period_to)}` }, VV.money("gross", "Sales"), VV.money("commission", "Commission"), VV.money("payout", "Payout"), { k: "status", label: "Status", f: (r) => pill(r.status) }, { k: "paid_on", label: "Paid on", f: (r) => date(r.paid_on) }, { k: "reference", label: "Reference" }], { empty: "No payouts yet." })}</div>`;
    }
  } });

  VV.sellerRegister = () => VV.formModal({ title: "Sell on Vastraa Villa", size: "wide", cols: "g3", saveLabel: "Submit application", fields: [
    { k: "business_name", label: "Business name", req: true }, { k: "name", label: "Your name", req: true }, { k: "phone", label: "Mobile", req: true }, { k: "email", label: "Email (your login)", type: "email", req: true }, { k: "password", label: "Password (10+ characters)", type: "password", req: true },
    { k: "gstin", label: "GSTIN" }, { k: "pan", label: "PAN" }, { k: "city", label: "City" }, { k: "state", label: "State" }, { type: "section", label: "Payout account" }, { k: "bank_name", label: "Bank" }, { k: "bank_account", label: "Account number" }, { k: "ifsc", label: "IFSC" }, { k: "upi_id", label: "UPI ID" }],
    onSave: async (v) => { const r = await VV.post("/sellers/register", v); VV.toast(r.message, "ok"); } });

  /* ================= Users, roles, branches ================= */
  VV.route("users", { title: "Users & roles", perm: ["users.manage", "roles.manage"], render: async (el, [tab = "users"]) => {
    el.innerHTML = `${VV.head("Users & roles", "Who can sign in, what they can do, and which branches they can work in.", `<button class="btn primary" id="uNew">+ ${tab === "users" ? "User" : tab === "roles" ? "Role" : "Location"}</button>`)}
      ${VV.tabs([["users", "Users"], ["roles", "Roles & permissions"], ["locations", "Branches & locations"]], tab, "users")}<div class="card" id="ubox"></div>`;
    const box = el.querySelector("#ubox"), newBtn = el.querySelector("#uNew");
    const roles = await VV.lookup("roles", true), locs = await VV.lookup("locations", true);
    if (tab === "users") {
      const rows = await VV.get("/admin/users");
      const F = (isNew) => [{ k: "name", label: "Name", req: true }, { k: "email", label: "Email (login)", type: "email", req: true }, { k: "phone", label: "Phone" },
        { k: "role_id", label: "Role", type: "select", numeric: true, req: true, options: roles.map((r) => [r.id, r.name]) }, { k: "password", label: isNew ? "Password (10+ characters)" : "New password (leave empty to keep)", type: "password", req: isNew },
        { k: "allowed_ips", label: "Allowed IP addresses", hint: "Optional — comma separated. Empty = any network." }, { k: "locations", label: "Branches", type: "multi", options: locs.map((l) => [l.id, l.name]), span: true }, { k: "is_active", label: "Active", type: "check", value: true }];
      box.innerHTML = VV.table(rows, [{ k: "name", label: "User", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.email)}</div>` }, { k: "role", label: "Role" },
        { k: "locations", label: "Branches", f: (r) => (r.locations.length ? r.locations.map((id) => esc((locs.find((l) => l.id === id) || {}).name || id)).join(", ") : '<span class="muted">All</span>') },
        { k: "totp_enabled", label: "2FA", f: (r) => (r.totp_enabled ? pill("ok", "on") : '<span class="muted small">off</span>') }, { k: "allowed_ips", label: "IP limit", f: (r) => esc((r.allowed_ips || []).join(", ") || "—") },
        { k: "last_login_at", label: "Last sign-in", f: (r) => dt(r.last_login_at) }, { k: "is_active", label: "", f: (r) => (r.is_active ? "" : pill("archived", "disabled")) }],
        { onRow: (r) => VV.formModal({ title: "Edit " + r.name, cols: "g3", size: "wide", fields: F(false), data: { ...r, allowed_ips: (r.allowed_ips || []).join(", ") },
          extra: r.totp_enabled ? '<label class="chk span-all"><input type="checkbox" name="reset_2fa"> Reset two-factor (if they lost their phone)</label>' : "",
          onSave: async (v, m) => { const rs = m.querySelector("[name=reset_2fa]"); if (!v.password) delete v.password; await VV.put("/admin/users/" + r.id, { ...v, reset_2fa: rs && rs.checked }); VV.refresh(); } }) });
      newBtn.onclick = () => VV.formModal({ title: "New user", cols: "g3", size: "wide", fields: F(true), onSave: async (v) => { await VV.post("/admin/users", v); VV.refresh(); } });
    }
    if (tab === "roles") {
      const perms = await VV.get("/admin/permissions");
      const groups = perms.reduce((g, p) => ((g[p.module] = g[p.module] || []).push(p), g), {});
      box.innerHTML = VV.table(roles, [{ k: "name", label: "Role", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.description || "")}</div>` }, { k: "users", label: "Users", cls: "num" },
        { k: "permissions", label: "Can", f: (r) => (r.name === "Super Admin" ? "Everything" : `<span class="small">${r.permissions.length} permissions</span>`) }], { onRow: (r) => roleDialog(r) });
      const roleDialog = (r) => VV.modal({ title: r ? r.name : "New role", size: "wide", body: `<div class="grid g2">${VV.fields([{ k: "name", label: "Role name", req: true }, { k: "description", label: "Description" }], r || {})}</div>
        ${r && r.name === "Super Admin" ? '<p class="callout" style="margin-top:14px">Super Admin always has every permission.</p>' : Object.entries(groups).map(([m, ps]) => `<h3 style="margin:16px 0 8px">${esc(m)}</h3><div class="perm-grid">${ps.map((p) => `<label class="chk"><input type="checkbox" data-perm="${p.code}" ${r && r.permissions.includes(p.code) ? "checked" : ""}> ${esc(p.description)}</label>`).join("")}</div>`).join("")}`,
        foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="rSave">Save role</button>`,
        onOpen: (m, close) => (m.querySelector("#rSave").onclick = async () => {
          try {
            const v = VV.read(m, [{ k: "name", label: "Role name", req: true }, { k: "description" }]);
            if (!(r && r.name === "Super Admin")) v.permissions = [...m.querySelectorAll("[data-perm]:checked")].map((x) => x.dataset.perm);
            if (r) await VV.put("/admin/roles/" + r.id, v); else await VV.post("/admin/roles", v);
            close(); VV.cache.roles = null; VV.refresh();
          } catch (e) { VV.fail(e); }
        }) });
      newBtn.onclick = () => roleDialog(null);
    }
    if (tab === "locations") {
      const F = [{ k: "code", label: "Code", req: true }, { k: "name", label: "Name", req: true }, { k: "type", label: "Type", type: "select", blank: false, options: [["shop", "Shop / branch"], ["godown", "Godown"], ["warehouse", "Warehouse"], ["exhibition", "Exhibition"]] },
        { k: "address", label: "Address", span: 2 }, { k: "city", label: "City" }, { k: "state", label: "State" }, { k: "starts_on", label: "Exhibition from", type: "date" }, { k: "ends_on", label: "Exhibition to", type: "date" }, { k: "active", label: "Active", type: "check", value: true }];
      box.innerHTML = VV.table(locs, [{ k: "name", label: "Location", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.code)}</div>` }, { k: "type", label: "Type", f: (r) => pill(r.type) }, { k: "city", label: "City" },
        { k: "d", label: "Dates", f: (r) => (r.starts_on ? `${date(r.starts_on)} – ${date(r.ends_on)}` : "") }, { k: "active", label: "", f: (r) => (r.active ? "" : pill("archived", "inactive")) }],
        { onRow: (r) => VV.formModal({ title: "Edit " + r.name, cols: "g3", size: "wide", fields: F, data: r, onSave: async (v) => { await VV.put("/admin/locations/" + r.id, v); VV.cache.locations = null; VV.refresh(); } }) });
      newBtn.onclick = () => VV.formModal({ title: "New location", cols: "g3", size: "wide", fields: F, onSave: async (v) => { await VV.post("/admin/locations", v); VV.cache.locations = null; VV.refresh(); } });
    }
  } });

  /* ================= Activity log ================= */
  VV.route("logs", { title: "Activity log", perm: ["logs.view"], render: async (el) => {
    const rows = await VV.get("/admin/logs");
    el.innerHTML = `${VV.head("Activity log", "Sign-ins and every change made by staff (last 500 entries).")}
      <div class="filters"><input class="inp" id="lq" placeholder="Filter by user, action or record"></div><div class="card" id="lbox"></div>`;
    const draw = (q = "") => (el.querySelector("#lbox").innerHTML = VV.table(rows.filter((r) => !q || [r.user_name, r.action, r.entity, r.entity_id].join(" ").toLowerCase().includes(q.toLowerCase())),
      [{ k: "created_at", label: "When", f: (r) => dt(r.created_at) }, { k: "user_name", label: "User", f: (r) => esc(r.user_name || "—") }, { k: "action", label: "Action", f: (r) => pill(r.action === "login_failed" ? "failed" : "", r.action.replace(/_/g, " ")) },
        { k: "entity", label: "Record", f: (r) => esc([r.entity, r.entity_id].filter(Boolean).join(" #")) }, { k: "details", label: "Details", f: (r) => `<span class="mono" style="font-size:11px">${esc(r.details ? JSON.stringify(r.details).slice(0, 160) : "")}</span>` }, { k: "ip", label: "IP", f: (r) => `<span class="mono">${esc(r.ip || "")}</span>` }]));
    el.querySelector("#lq").oninput = (e) => draw(e.target.value);
    draw();
  } });

  /* ================= Settings ================= */
  VV.route("settings", { title: "Settings", perm: ["settings.manage"], render: async (el) => {
    const s = await VV.lookup("settings", true);
    const store = s.store || {}, inv = s.invoice || {}, loy = s.loyalty || { tiers: {} };
    const SF = [{ k: "name", label: "Store name", req: true }, { k: "legal_name", label: "Legal name" }, { k: "gstin", label: "GSTIN" }, { k: "state", label: "State (for CGST/SGST vs IGST)", req: true }, { k: "phone", label: "Phone" }, { k: "email", label: "Email" }, { k: "address", label: "Address", span: true }];
    el.innerHTML = `${VV.head("Settings")}<div class="grid g2" style="align-items:start">
      <div class="card pad stack"><h3>Store & GST</h3><form class="grid g2" id="sf">${VV.fields(SF, store)}</form><button class="btn primary" id="sSave">Save store details</button></div>
      <div class="stack"><div class="card pad stack"><h3>Invoice</h3><label class="f">Terms printed on invoices <textarea class="inp" id="iTerms">${esc(inv.terms || "")}</textarea></label><button class="btn" id="iSave">Save</button></div>
        <div class="card pad stack"><h3>Loyalty programme</h3><div class="grid g2">${VV.fields([{ k: "points_per_100", label: "Points per ₹100 spent", type: "number" }, { k: "rupee_per_point", label: "₹ value of 1 point", type: "number" }, { k: "gold", label: "Gold tier from ₹ (lifetime)", type: "number" }, { k: "heritage", label: "Heritage tier from ₹", type: "number" }],
          { ...loy, gold: loy.tiers && loy.tiers.Gold, heritage: loy.tiers && loy.tiers.Heritage })}</div><button class="btn" id="lSave">Save</button></div>
        <div class="card pad stack"><h3>Cash on delivery</h3><div class="grid g2">${VV.fields([{ k: "cod_fee", label: "COD fee ₹", type: "number" }, { k: "cod_limit", label: "COD allowed up to ₹", type: "number" }], { cod_fee: s.cod_fee, cod_limit: s.cod_limit })}</div><button class="btn" id="cSave">Save</button></div></div></div>`;
    const save = async (key, value) => { try { await VV.put("/admin/settings/" + key, { value }); VV.cache.settings = null; VV.toast("Saved", "ok"); } catch (e) { VV.fail(e); } };
    el.querySelector("#sSave").onclick = () => { try { save("store", { ...store, ...VV.read(el.querySelector("#sf"), SF) }); } catch (e) { VV.fail(e); } };
    el.querySelector("#iSave").onclick = () => save("invoice", { ...inv, terms: el.querySelector("#iTerms").value });
    el.querySelector("#lSave").onclick = () => { const v = VV.read(el, [{ k: "points_per_100", type: "number" }, { k: "rupee_per_point", type: "number" }, { k: "gold", type: "number" }, { k: "heritage", type: "number" }]); save("loyalty", { points_per_100: v.points_per_100, rupee_per_point: v.rupee_per_point, tiers: { Gold: v.gold, Heritage: v.heritage } }); };
    el.querySelector("#cSave").onclick = async () => { const v = VV.read(el, [{ k: "cod_fee", type: "number" }, { k: "cod_limit", type: "number" }]); await save("cod_fee", v.cod_fee); await save("cod_limit", v.cod_limit); };
  } });

  /* ================= Notifications ================= */
  VV.route("notifications", { title: "Notifications", render: async (el, [tab = "admin"]) => {
    const rows = await VV.get("/admin/notifications?channel=" + tab);
    if (tab === "admin") { await VV.post("/admin/notifications/read"); VV.pollBell(); }
    el.innerHTML = `${VV.head("Notifications", "Alerts for the team, and the outbox of SMS / WhatsApp / email messages to customers.")}
      ${VV.tabs([["admin", "Team alerts"], ["sms", "SMS"], ["whatsapp", "WhatsApp"], ["email", "Email"]], tab, "notifications")}
      ${tab !== "admin" ? '<p class="callout warn">No SMS / WhatsApp / email provider is connected yet, so messages are recorded here (status “logged”) instead of being sent. Add the provider keys in the server settings to start sending.</p>' : ""}
      <div class="card">${VV.table(rows, [{ k: "created_at", label: "When", f: (r) => dt(r.created_at) }, { k: "event", label: "Event", f: (r) => pill(r.event.includes("stock") ? "low" : "", r.event.replace(/_/g, " ")) }, ...(tab !== "admin" ? [{ k: "recipient", label: "To" }] : []),
        { k: "message", label: "Message" }, ...(tab !== "admin" ? [{ k: "status", label: "Status", f: (r) => pill(r.status) }] : [{ k: "read_at", label: "", f: (r) => (r.read_at ? "" : pill("new", "new")) }])], { empty: "Nothing yet." })}</div>`;
  } });

  /* ================= My account: password & 2FA ================= */
  VV.route("account", { title: "My account", render: async (el) => {
    el.innerHTML = `${VV.head("My account", esc(VV.user.email) + " · " + esc(VV.user.role))}<div class="grid g2" style="align-items:start">
      <div class="card pad stack"><h3>Change password</h3>${VV.fields([{ k: "current", label: "Current password", type: "password" }, { k: "password", label: "New password (10+ characters)", type: "password" }, { k: "confirm", label: "Repeat new password", type: "password" }])}<button class="btn primary" id="pwSave">Change password</button></div>
      <div class="card pad stack"><h3>Two-factor sign-in</h3>${VV.user.totp_enabled ? `<p>${pill("ok", "on")} You enter a 6-digit code from your phone when signing in.</p>${VV.fields([{ k: "dpw", label: "Password to turn it off", type: "password" }])}<button class="btn danger" id="tfOff">Turn off two-factor</button>`
        : `<p class="muted">Protect your account with a code from Google Authenticator, Microsoft Authenticator or similar.</p><button class="btn primary" id="tfOn">Set up two-factor</button><div id="tfBox"></div>`}</div></div>`;
    const $ = (s) => el.querySelector(s);
    $("#pwSave").onclick = async () => {
      const v = VV.read(el, [{ k: "current", label: "Current password", req: true }, { k: "password", label: "New password", req: true }, { k: "confirm" }]);
      if (v.password !== v.confirm) return VV.toast("New passwords don't match", "bad");
      try { await VV.post("/admin/auth/password", v); VV.toast("Password changed", "ok"); el.querySelectorAll("input").forEach((i) => (i.value = "")); } catch (e) { VV.fail(e); }
    };
    $("#tfOff") && ($("#tfOff").onclick = async () => { try { await VV.post("/admin/auth/2fa/disable", { password: el.querySelector("[name=dpw]").value }); VV.user.totp_enabled = false; VV.toast("Two-factor turned off"); VV.refresh(); } catch (e) { VV.fail(e); } });
    $("#tfOn") && ($("#tfOn").onclick = async () => {
      const r = await VV.post("/admin/auth/2fa/setup");
      $("#tfBox").innerHTML = `<div class="stack" style="margin-top:12px"><p class="small">1. Scan this QR code in your authenticator app (or type the key).</p><div style="width:180px">${VV.qrSvg(r.otpauth, 4)}</div><div class="code-box">${esc(r.secret.replace(/(.{4})/g, "$1 ").trim())}</div>
        <p class="small">2. Enter the 6-digit code it shows.</p><div class="row"><input class="inp" id="tfCode" inputmode="numeric" maxlength="6" style="width:140px"><button class="btn primary" id="tfVerify">Turn on</button></div></div>`;
      $("#tfVerify").onclick = async () => { try { await VV.post("/admin/auth/2fa/enable", { otp: $("#tfCode").value }); VV.user.totp_enabled = true; VV.toast("Two-factor is on", "ok"); VV.refresh(); } catch (e) { VV.fail(e); } };
    });
  } });
})();
