/* Vastraa Villa back office — core: API client, session, router, layout and shared UI helpers. */
(function () {
  const VV = (window.VV = { routes: {}, cache: {} });

  /* ---------- formatting ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inr = (n, dec) => (n == null || n === "" ? "—" : "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: dec ? 2 : 0, maximumFractionDigits: 2 }));
  const inr2 = (n) => inr(n, true);
  const num = (n) => Number(n || 0).toLocaleString("en-IN");
  const date = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
  const dt = (d) => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
  const today = () => new Date().toISOString().slice(0, 10);
  const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const TONE = { paid: "ok", delivered: "ok", published: "ok", received: "ok", approved: "ok", accepted: "ok", converted: "ok", success: "ok", sent: "info", shipped: "info", confirmed: "info",
    packed: "info", partial: "warn", pending: "warn", new: "warn", draft: "warn", open: "warn", unpaid: "warn", pending_approval: "warn", low: "warn", queued: "warn", logged: "",
    info: "info", cancelled: "bad", returned: "bad", rejected: "bad", out_of_stock: "bad", out: "bad", refunded: "bad", archived: "", failed: "bad", damaged: "bad", over: "info" };
  const pill = (s, label) => `<span class="pill ${TONE[s] || ""}">${esc(label || String(s || "").replace(/_/g, " "))}</span>`;
  Object.assign(VV, { esc, inr, inr2, num, date, dt, today, daysAgo, pill });
  /** Product image: uploaded media first, then the catalogue photo. */
  VV.img = (p, w = 400) => p.image || (p.meta && p.meta.photo ? `https://images.unsplash.com/photo-${p.meta.photo}?w=${w}&q=60&auto=format&fit=crop` : "data:image/gif;base64,R0lGODlhAQABAAAAACw=");

  /* ---------- icons ---------- */
  const I = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', pos: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10M12 16v4"/>',
    orders: '<path d="M6 3h12l2 5H4z"/><path d="M4 8h16v12H4zM9 12h6"/>', product: '<path d="M8 3l4 3 4-3 4 4-3 3v11H7V10L4 7z"/>', stock: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
    barcode: '<path d="M4 5v14M7 5v14M10 5v14M14 5v14M17 5v14M20 5v14"/>', vendor: '<path d="M3 21V9l9-5 9 5v12"/><path d="M9 21v-6h6v6"/>', purchase: '<path d="M4 4h16v4H4zM6 8v12h12V8M10 12h4"/>',
    sales: '<path d="M4 19l5-6 4 3 7-9"/><path d="M15 7h5v5"/>', customer: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', offer: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    truck: '<path d="M2 6h12v10H2zM14 10h4l3 3v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>', money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
    gst: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h7M9 8h3"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', market: '<path d="M3 9l2-5h14l2 5"/><path d="M4 9v11h16V9M3 9h18M9 20v-6h6v6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0M16 4.5a3.5 3.5 0 0 1 0 7M22 20a7 7 0 0 0-4-6.3"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>', menu: '<path d="M3 6h18M3 12h18M3 18h18"/>', logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>', store: '<path d="M4 10v10h16V10M2 10l2-6h16l2 6z"/>', log: '<path d="M5 3h14v18H5zM9 7h6M9 11h6M9 15h4"/>'
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[n] || ""}</svg>`;
  VV.icon = icon;

  /* ---------- API ---------- */
  VV.token = localStorage.getItem("vv_admin_token");
  async function api(path, { method = "GET", body, raw } = {}) {
    const opts = { method, headers: {} };
    if (VV.token) opts.headers.Authorization = "Bearer " + VV.token;
    if (body instanceof FormData) opts.body = body;
    else if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }
    let res;
    try { res = await fetch("/api" + path, opts); } catch { throw new Error("Can't reach the server — is it running?"); }
    if (raw) return res;
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && !path.startsWith("/admin/auth/login")) { logout(true); throw new Error(data.error || "Please sign in again"); }
    if (res.status === 413) throw new Error("File is too large for this server (max 4 MB)");
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }
  VV.api = api;
  VV.get = (p) => api(p);
  VV.post = (p, body) => api(p, { method: "POST", body });
  VV.put = (p, body) => api(p, { method: "PUT", body });
  VV.del = (p) => api(p, { method: "DELETE" });

  VV.can = (...perms) => VV.user && (VV.user.role === "Super Admin" || perms.some((p) => VV.user.permissions.includes(p)));

  /* ---------- toasts, modal, confirm ---------- */
  VV.toast = (msg, tone = "") => {
    const t = document.createElement("div");
    t.className = "toast " + tone;
    t.textContent = msg;
    document.getElementById("toasts").appendChild(t);
    setTimeout(() => t.remove(), tone === "bad" ? 6000 : 3500);
  };
  VV.fail = (e) => VV.toast(e.message || String(e), "bad");

  let modalClose = null;
  VV.modal = ({ title, body, foot = "", size = "", onOpen }) => {
    const m = document.getElementById("modal");
    m.innerHTML = `<div class="dialog ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="dialog-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon("close")}</button></div>
      <div class="dialog-body">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ""}</div>`;
    m.hidden = false;
    const dlg = m.firstElementChild;
    const close = () => { m.hidden = true; m.innerHTML = ""; document.removeEventListener("keydown", onKey); modalClose = null; };
    const onKey = (e) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    m.onclick = (e) => { if (e.target === m || e.target.closest("[data-close]")) close(); };
    modalClose = close;
    onOpen && onOpen(dlg, close);
    const first = dlg.querySelector("input:not([type=hidden]), select, textarea");
    first && setTimeout(() => first.focus(), 30);
    return { el: dlg, close };
  };
  VV.closeModal = () => modalClose && modalClose();
  VV.confirm = (title, text, okLabel = "Confirm", danger) => new Promise((resolve) => {
    VV.modal({ title, size: "narrow", body: `<p style="margin:0">${text}</p>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? "danger" : "primary"}" id="cfmOk">${esc(okLabel)}</button>`,
      onOpen: (el, close) => { el.querySelector("#cfmOk").onclick = () => { close(); resolve(true); }; } });
    document.getElementById("modal").addEventListener("click", function h(e) { if (e.target.closest("[data-close]") || e.target.id === "modal") { resolve(false); this.removeEventListener("click", h); } });
  });

  /* ---------- forms ---------- */
  // field: {k, label, type, options:[[v,l]], req, hint, span, step, min, placeholder, value}
  VV.fields = (fields, data = {}) => fields.map((f) => {
    if (f.type === "section") return `<div class="span-all"><h3 style="margin-top:6px">${esc(f.label)}</h3></div>`;
    const v = data[f.k] ?? f.value ?? "";
    const id = "f_" + f.k;
    const attrs = `id="${id}" name="${f.k}" ${f.req ? "required" : ""} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""} ${f.readonly ? "readonly" : ""}`;
    let input;
    if (f.type === "select") input = `<select class="inp" ${attrs}>${f.blank !== false ? `<option value="">${esc(f.blank || "—")}</option>` : ""}${(f.options || []).map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? "selected" : ""}>${esc(ol)}</option>`).join("")}</select>`;
    else if (f.type === "textarea") input = `<textarea class="inp" ${attrs}>${esc(v)}</textarea>`;
    else if (f.type === "check") return `<label class="chk ${f.span ? "span-all" : ""}"><input type="checkbox" ${attrs} ${v === true || v === "true" ? "checked" : ""}> ${esc(f.label)}</label>`;
    else if (f.type === "multi") input = `<div class="row" id="${id}">${(f.options || []).map(([ov, ol]) => `<label class="chk"><input type="checkbox" data-multi="${f.k}" value="${esc(ov)}" ${(v || []).map(String).includes(String(ov)) ? "checked" : ""}> ${esc(ol)}</label>`).join("")}</div>`;
    else input = `<input class="inp" type="${f.type || "text"}" ${attrs} value="${esc(Array.isArray(v) ? v.join(", ") : v)}" ${f.step ? `step="${f.step}"` : f.type === "number" ? 'step="any"' : ""} ${f.min != null ? `min="${f.min}"` : ""} ${f.max ? `maxlength="${f.max}"` : ""}>`;
    return `<label class="f ${f.span === 2 ? "span2" : f.span ? "span-all" : ""}">${esc(f.label)}${f.req ? " *" : ""} ${input}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ""}</label>`;
  }).join("");
  VV.read = (root, fields) => {
    const out = {};
    for (const f of fields) {
      if (f.type === "section") continue;
      if (f.type === "multi") { out[f.k] = [...root.querySelectorAll(`[data-multi="${f.k}"]:checked`)].map((x) => (isNaN(x.value) ? x.value : Number(x.value))); continue; }
      const el = root.querySelector(`[name="${f.k}"]`);
      if (!el) continue;
      if (f.type === "check") out[f.k] = el.checked;
      else if (f.type === "number") out[f.k] = el.value === "" ? null : Number(el.value);
      else if (f.type === "select" && f.numeric) out[f.k] = el.value === "" ? null : Number(el.value);
      else out[f.k] = el.value.trim();
      if (f.req && (out[f.k] === "" || out[f.k] == null)) throw new Error(`${f.label} is required`);
    }
    return out;
  };
  /** Modal form: resolves after onSave succeeds. */
  VV.formModal = ({ title, fields, data, onSave, size, cols = "g2", saveLabel = "Save", extra = "" }) => {
    VV.modal({ title, size, body: `<form class="grid ${cols}" id="mform">${VV.fields(fields, data)}${extra}</form>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="msave">${esc(saveLabel)}</button>`,
      onOpen: (el, close) => {
        const go = async (e) => {
          e && e.preventDefault();
          const btn = el.querySelector("#msave");
          try { btn.disabled = true; await onSave(VV.read(el, fields), el); close(); } catch (err) { VV.fail(err); } finally { btn.disabled = false; }
        };
        el.querySelector("#msave").onclick = go;
        el.querySelector("#mform").onsubmit = go;
      } });
  };

  /* ---------- tables ---------- */
  // cols: [{k, label, f: (row) => html, cls, sum}]
  VV.table = (rows, cols, { onRow, empty = "Nothing here yet.", foot } = {}) => {
    if (!rows || !rows.length) return `<div class="empty">${empty}</div>`;
    const id = "t" + Math.random().toString(36).slice(2, 8);
    setTimeout(() => {
      const t = document.getElementById(id);
      if (t && onRow) t.querySelectorAll("tbody tr").forEach((tr, i) => (tr.onclick = (e) => { if (!e.target.closest("button,a,input,select")) onRow(rows[i], e); }));
    });
    const sums = cols.some((c) => c.sum) ? `<tfoot><tr>${cols.map((c, i) => `<td class="${c.cls || ""}">${c.sum ? (c.money === false ? num : inr)(rows.reduce((s, r) => s + Number(r[c.k] || 0), 0)) : i === 0 ? "Total" : ""}</td>`).join("")}</tr></tfoot>` : foot || "";
    return `<div class="table-wrap"><table class="t" id="${id}"><thead><tr>${cols.map((c) => `<th class="${c.cls || ""}">${esc(c.label)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr class="${onRow ? "click" : ""}">${cols.map((c) => `<td class="${c.cls || ""}">${c.f ? c.f(r) : esc(r[c.k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>${sums}</table></div>`;
  };
  VV.money = (k, label) => ({ k, label, cls: "num", f: (r) => inr(r[k]) });

  /** CSV export of the rows shown. */
  VV.csv = (name, rows, cols) => {
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = [cols.map((c) => cell(c.label)).join(","), ...rows.map((r) => cols.map((c) => cell(c.raw ? c.raw(r) : r[c.k])).join(","))].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv" }));
    a.download = `${name}-${today()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /* ---------- lookups (cached per session) ---------- */
  VV.lookup = async (key, force) => {
    if (VV.cache[key] && !force) return VV.cache[key];
    const paths = { locations: "/admin/locations", categories: "/admin/categories", vendors: "/admin/vendors", roles: "/admin/roles", settings: "/admin/settings", couriers: "/admin/couriers" };
    VV.cache[key] = await VV.get(paths[key]);
    return VV.cache[key];
  };
  VV.locOptions = async (types) => (await VV.lookup("locations")).filter((l) => l.active && (!types || types.includes(l.type)) && (!VV.user.locations.length || VV.user.role === "Super Admin" || VV.user.locations.includes(l.id))).map((l) => [l.id, l.name]);

  /** Product search box with dropdown. onPick(product). */
  VV.productPicker = (el, onPick, { placeholder = "Scan barcode or search product…" } = {}) => {
    el.classList.add("picker");
    el.innerHTML = `<input class="inp" placeholder="${esc(placeholder)}" autocomplete="off"><div class="picker-list" hidden></div>`;
    const inp = el.querySelector("input"), list = el.querySelector(".picker-list");
    let timer, items = [], sel = 0;
    const show = () => {
      list.hidden = !items.length;
      list.innerHTML = items.map((p, i) => `<button type="button" class="${i === sel ? "on" : ""}" data-i="${i}"><span>${esc(p.name)} <span class="muted small">${esc(p.sku)}</span></span><span class="muted small">${p.stock} in stock · ${inr(p.price)}</span></button>`).join("");
    };
    const pick = (p) => { inp.value = ""; items = []; show(); onPick(p); inp.focus(); };
    list.onmousedown = (e) => { const b = e.target.closest("button"); if (b) { e.preventDefault(); pick(items[b.dataset.i]); } };
    inp.oninput = () => {
      clearTimeout(timer);
      const v = inp.value.trim();
      if (v.length < 2) { items = []; return show(); }
      timer = setTimeout(async () => { items = (await VV.get("/admin/products?q=" + encodeURIComponent(v))).slice(0, 12); sel = 0; show(); }, 180);
    };
    inp.onkeydown = async (e) => {
      if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); show(); e.preventDefault(); }
      if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); show(); e.preventDefault(); }
      if (e.key === "Enter") {
        e.preventDefault();
        const v = inp.value.trim();
        if (items[sel] && list.hidden === false) return pick(items[sel]);
        if (v) { // barcode scanners type the code and press Enter
          try { pick(await VV.get("/admin/products/scan/" + encodeURIComponent(v))); } catch (err) { VV.fail(err); inp.select(); }
        }
      }
      if (e.key === "Escape") { items = []; show(); }
    };
    inp.onblur = () => setTimeout(() => { list.hidden = true; }, 150);
    return inp;
  };

  /** Editable item lines used by POs, quotes, transfers, returns. cols: qty, unit_cost|price, gst_rate */
  VV.lineEditor = (el, { cols = ["qty"], costKey = "unit_cost", costLabel = "Unit cost", initial = [], onChange, mapNew } = {}) => {
    const lines = initial.slice();
    el.innerHTML = `<div class="pick"></div><div class="lines" style="margin-top:10px"></div>`;
    const render = () => {
      el.querySelector(".lines").innerHTML = lines.length ? `<table class="t items-table"><thead><tr><th>Product</th>${cols.includes("qty") ? "<th>Qty</th>" : ""}${cols.includes("cost") ? `<th>${costLabel}</th>` : ""}${cols.includes("gst") ? "<th>GST %</th>" : ""}${cols.includes("damaged") ? "<th>Damaged</th>" : ""}<th></th></tr></thead><tbody>
        ${lines.map((l, i) => `<tr><td>${esc(l.name)}<div class="muted small">${esc(l.sku || "")}${l.hint ? " · " + esc(l.hint) : ""}</div></td>
          ${cols.includes("qty") ? `<td style="width:90px"><input class="inp" type="number" min="1" data-i="${i}" data-k="qty" value="${l.qty}"></td>` : ""}
          ${cols.includes("cost") ? `<td style="width:130px"><input class="inp" type="number" min="0" step="any" data-i="${i}" data-k="${costKey}" value="${l[costKey] ?? ""}"></td>` : ""}
          ${cols.includes("gst") ? `<td style="width:90px"><input class="inp" type="number" min="0" step="any" data-i="${i}" data-k="gst_rate" value="${l.gst_rate ?? 5}"></td>` : ""}
          ${cols.includes("damaged") ? `<td style="width:90px"><input class="inp" type="number" min="0" data-i="${i}" data-k="damaged_qty" value="${l.damaged_qty || 0}"></td>` : ""}
          <td style="width:40px"><button type="button" class="icon-btn" data-rm="${i}" aria-label="Remove">${icon("close")}</button></td></tr>`).join("")}</tbody></table>` : `<div class="muted small">No items yet — scan or search above.</div>`;
      el.querySelectorAll("[data-k]").forEach((x) => (x.oninput = () => { lines[x.dataset.i][x.dataset.k] = x.value === "" ? null : Number(x.value); onChange && onChange(lines); }));
      el.querySelectorAll("[data-rm]").forEach((x) => (x.onclick = () => { lines.splice(x.dataset.rm, 1); render(); onChange && onChange(lines); }));
      onChange && onChange(lines);
    };
    if (!el.dataset.nopick) VV.productPicker(el.querySelector(".pick"), (p) => {
      const ex = lines.find((l) => l.product_id === p.id);
      if (ex) ex.qty++;
      else lines.push({ product_id: p.id, name: p.name, sku: p.sku, qty: 1, unit_cost: p.cost_price, price: p.price, base: p.price, gst_rate: p.gst_rate, ...(mapNew ? mapNew(p) : {}) });
      render();
    });
    render();
    return { lines, render };
  };

  /* ---------- printing ---------- */
  VV.print = (html) => {
    const p = document.getElementById("print");
    p.innerHTML = html;
    setTimeout(() => { window.print(); }, 150);
  };

  /* ---------- session ---------- */
  function logout(expired) {
    localStorage.removeItem("vv_admin_token");
    VV.token = null; VV.user = null; VV.cache = {};
    if (expired) VV.toast("Please sign in again");
    renderLogin();
  }
  VV.logout = logout;

  function renderLogin() {
    document.getElementById("app").innerHTML = `<div class="login"><form class="login-card stack" id="loginForm">
      <div class="brand"><span class="mark">W</span><div><b>VASTRAA VILLA</b><small>Back office</small></div></div>
      <div><h1>Sign in</h1><p class="muted" style="margin:4px 0 0">Staff, cashiers and marketplace sellers.</p></div>
      <label class="f">Email <input class="inp" type="email" name="email" autocomplete="username" required></label>
      <label class="f">Password <input class="inp" type="password" name="password" autocomplete="current-password" required></label>
      <label class="f" id="otpRow" hidden>6-digit code from your authenticator app <input class="inp" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
      <button class="btn primary lg" style="width:100%">Sign in</button>
      <p class="small muted" style="text-align:center;margin:8px 0 0">Selling on Vastraa Villa? <a href="#" id="sellerReg">Apply as a seller</a></p>
    </form></div>`;
    const f = document.getElementById("loginForm");
    f.onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(f));
      try {
        const r = await VV.post("/admin/auth/login", body);
        if (r.need_otp) { document.getElementById("otpRow").hidden = false; f.otp.focus(); return VV.toast("Enter the 6-digit code from your authenticator app"); }
        VV.token = r.token; VV.user = r.user;
        localStorage.setItem("vv_admin_token", r.token);
        boot();
      } catch (err) { VV.fail(err); }
    };
    document.getElementById("sellerReg").onclick = (e) => { e.preventDefault(); VV.sellerRegister(); };
  }

  /* ---------- navigation ---------- */
  const NAV = [
    ["", [["dashboard", "Dashboard", "home", ["dashboard.view"]], ["pos", "POS billing", "pos", ["pos.use"]]]],
    ["Sell", [["orders", "Orders", "orders", ["orders.read", "sales.read"]], ["sales", "Quotes, B2B & returns", "sales", ["sales.read"]], ["customers", "Customers", "customer", ["customers.read"]],
      ["offers", "Offers & pricing", "offer", ["offers.write"]], ["delivery", "Delivery", "truck", ["delivery.write", "orders.write"]], ["refunds", "Refunds", "money", ["orders.write", "accounts.read"]]]],
    ["Website", [["website", "Website content", "store", ["site.write", "products.write"]], ["integrations", "Payments & services", "gear", ["settings.manage"]]]],
    ["Stock", [["products", "Products", "product", ["products.read"]], ["inventory", "Inventory", "stock", ["inventory.read"]], ["barcodes", "Barcodes & labels", "barcode", ["barcodes.print"]]]],
    ["Buy", [["vendors", "Vendors", "vendor", ["vendors.read"]], ["purchases", "Purchases", "purchase", ["purchases.read"]]]],
    ["Money", [["accounts", "Accounts", "money", ["accounts.read"]], ["gst", "GST", "gst", ["accounts.read"]], ["reports", "Reports", "chart", ["reports.view"]]]],
    ["Marketplace", [["marketplace", "Sellers & payouts", "market", ["marketplace.manage"]], ["seller", "My seller portal", "store", ["seller.portal"]]]],
    ["Admin", [["users", "Users & roles", "users", ["users.manage", "roles.manage"]], ["logs", "Activity log", "log", ["logs.view"]], ["settings", "Settings", "gear", ["settings.manage"]],
      ["notifications", "Notifications", "bell", []], ["account", "My account", "customer", []]]]
  ];
  VV.route = (name, def) => (VV.routes[name] = def);

  function layout() {
    const initials = VV.user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    document.getElementById("app").innerHTML = `<div class="shell">
      <aside class="side" id="side"><div class="brand"><span class="mark">W</span><div><b>VASTRAA VILLA</b><small>Back office</small></div></div>
        <nav class="nav">${NAV.map(([g, items]) => {
          const vis = items.filter(([, , , perms]) => !perms.length || VV.can(...perms)).filter(([k]) => k !== "seller" || VV.user.vendor_id);
          return vis.length ? `${g ? `<div class="nav-group">${g}</div>` : ""}${vis.map(([k, label, ic]) => `<a href="#/${k}" data-nav="${k}">${icon(ic)}${label}</a>`).join("")}` : "";
        }).join("")}
        <div class="nav-group">Site</div><a href="/" target="_blank" rel="noopener">${icon("store")}View storefront</a></nav></aside>
      <div class="main"><header class="top"><button class="icon-btn menu-btn" id="menuBtn" aria-label="Menu">${icon("menu")}</button>
        <div id="crumb" class="muted small"></div>
        <div class="who"><a class="icon-btn bell" href="#/notifications" aria-label="Notifications">${icon("bell")}<span class="dot" id="bellDot" hidden></span></a>
          <div class="avatar" title="${esc(VV.user.name)}">${esc(initials)}</div><div class="small"><b>${esc(VV.user.name)}</b><div class="muted">${esc(VV.user.role)}</div></div>
          <button class="icon-btn" id="logoutBtn" aria-label="Sign out" title="Sign out">${icon("logout")}</button></div></header>
        <main class="page" id="page"></main></div></div>`;
    document.getElementById("logoutBtn").onclick = () => logout();
    document.getElementById("menuBtn").onclick = () => document.getElementById("side").classList.toggle("open");
    pollBell();
  }
  async function pollBell() {
    try {
      const r = await VV.get("/admin/notifications/unread");
      const d = document.getElementById("bellDot");
      if (d) { d.hidden = !r.n; d.textContent = r.n > 99 ? "99+" : r.n; }
    } catch { /* ignore */ }
  }
  setInterval(() => VV.user && pollBell(), 60000);
  VV.pollBell = pollBell;

  async function router() {
    if (!VV.user) return;
    const [name, ...rest] = (location.hash.replace(/^#\/?/, "") || "").split("/");
    const fallback = VV.can("dashboard.view") ? "dashboard" : VV.can("pos.use") ? "pos" : VV.user.vendor_id ? "seller" : "account";
    const key = VV.routes[name] ? name : fallback;
    const def = VV.routes[key];
    if (def.perm && !VV.can(...def.perm)) { location.hash = "#/" + fallback; return; }
    document.querySelectorAll("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === key));
    document.getElementById("side").classList.remove("open");
    document.getElementById("crumb").textContent = def.title;
    document.title = `${def.title} · Vastraa Villa`;
    const page = document.getElementById("page");
    page.innerHTML = `<div class="empty">Loading…</div>`;
    try { await def.render(page, rest); } catch (e) { page.innerHTML = `<div class="card pad"><h3>Couldn't load this page</h3><p class="muted">${esc(e.message)}</p></div>`; }
  }
  VV.refresh = router;
  window.addEventListener("hashchange", router);

  async function boot() {
    try { VV.user = await VV.get("/admin/auth/me"); } catch { return renderLogin(); }
    layout();
    router();
  }
  VV.start = () => (VV.token ? boot() : renderLogin());

  /** Page header helper. */
  VV.head = (title, sub, actions = "") => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="row">${actions}</div></div>`;
  /** Tabs helper: tabs [[key,label]], current key, base route. */
  VV.tabs = (tabs, cur, base) => `<nav class="tabs">${tabs.map(([k, l]) => `<a href="#/${base}/${k}" class="${k === cur ? "on" : ""}">${esc(l)}</a>`).join("")}</nav>`;
  /** Date range filter. */
  VV.rangeInputs = (from, to) => `<label class="f">From <input class="inp" type="date" id="rFrom" value="${from}"></label><label class="f">To <input class="inp" type="date" id="rTo" value="${to}"></label>`;
})();
