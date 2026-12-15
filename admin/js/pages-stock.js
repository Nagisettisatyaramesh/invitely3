/* Products, inventory, barcodes & labels, vendors, purchases. */
(function () {
  const { esc, inr, inr2, num, date, dt, pill, today, daysAgo } = VV;

  /* ================= Products ================= */
  async function productFields() {
    const cats = await VV.lookup("categories"), vendors = await VV.lookup("vendors");
    const catOpts = cats.map((c) => [c.id, (c.parent_id ? "— " : "") + c.name]);
    return [
      { type: "section", label: "Basics" },
      { k: "name", label: "Product name", req: true, span: 2 }, { k: "status", label: "Status", type: "select", blank: false, options: [["draft", "Draft"], ["published", "Published"], ["out_of_stock", "Out of stock"], ["archived", "Archived"], ["pending_approval", "Pending approval"]] },
      { k: "sku", label: "SKU", hint: "Leave empty to auto-generate" }, { k: "barcode", label: "Barcode", hint: "Leave empty to auto-generate (EAN-13)" }, { k: "brand", label: "Brand" },
      { k: "category_id", label: "Category", type: "select", numeric: true, options: catOpts }, { k: "subcategory_id", label: "Subcategory", type: "select", numeric: true, options: catOpts },
      { k: "vendor_id", label: "Vendor / seller", type: "select", numeric: true, options: vendors.map((v) => [v.id, v.name]) },
      { type: "section", label: "Saree details" },
      { k: "fabric", label: "Material / fabric" }, { k: "color", label: "Colour" }, { k: "pattern", label: "Pattern / motif" }, { k: "design_type", label: "Design type", hint: "e.g. Korvai, Kadhwa, Ikat" },
      { k: "technique", label: "Weave technique" }, { k: "zari", label: "Zari" }, { k: "occasion", label: "Occasion" }, { k: "blouse_piece", label: "Blouse piece", hint: "e.g. Unstitched, 0.8 m, attached" },
      { k: "tags", label: "Tags", hint: "Comma separated" }, { k: "description", label: "Description", type: "textarea", span: true }, { k: "care", label: "Care", type: "textarea", span: true },
      { type: "section", label: "Website" },
      { k: "slug", label: "Web address", hint: "Leave empty to create it from the name" }, { k: "saree_length", label: "Saree length", hint: "e.g. 5.5 m, plus 0.8 m blouse" }, { k: "occasions", label: "Occasions", hint: "Comma separated: Wedding, Bridal, Reception, Festive, Party, Everyday" },
      { k: "variant_group", label: "Colour group", hint: "Give the same code to sarees that are colours of one design" }, { k: "seo_title", label: "Search title" }, { k: "seo_description", label: "Search description" },
      { type: "section", label: "Prices & tax" },
      { k: "cost_price", label: "Cost price", type: "number", min: 0 }, { k: "wholesale_price", label: "Wholesale price", type: "number", min: 0 }, { k: "mrp", label: "MRP", type: "number", req: true, min: 0 },
      { k: "price", label: "Retail / offer price", type: "number", req: true, min: 0 }, { k: "hsn_code", label: "HSN code", value: "5007" }, { k: "gst_rate", label: "GST %", type: "number", value: 5 }
    ];
  }
  VV.editProduct = async (p, done) => {
    const fields = await productFields();
    const locs = await VV.locOptions(["shop", "godown"]);
    const extra = p ? "" : `<div class="span-all"><h3 style="margin-top:6px">Opening stock</h3><div class="grid g3" style="margin-top:8px">${locs.map(([id, n]) => `<label class="f">${esc(n)} <input class="inp" type="number" min="0" data-open="${id}" value="0"></label>`).join("")}</div></div>`;
    VV.formModal({ title: p ? `Edit ${p.name}` : "New product", size: "wide", cols: "g3", fields, data: p || { status: "draft", gst_rate: 5, hsn_code: "5007", brand: "Vastraa Villa" }, extra,
      onSave: async (v, el) => {
        if (!v.slug) delete v.slug;
        if (v.price > v.mrp) throw new Error("Retail price can't be more than MRP");
        if (p) await VV.put("/admin/products/" + p.id, v);
        else {
          v.opening_stock = [...el.querySelectorAll("[data-open]")].map((x) => ({ location_id: Number(x.dataset.open), qty: Number(x.value) })).filter((x) => x.qty > 0);
          const np = await VV.post("/admin/products", v);
          VV.toast(`Created ${np.sku} · barcode ${np.barcode}`, "ok");
        }
        done && done();
      } });
  };
  VV.route("products", { title: "Products", perm: ["products.read"], render: async (el, [id]) => {
    const cats = await VV.lookup("categories");
    const st = { q: "", status: "", category_id: "" };
    el.innerHTML = `${VV.head("Products", "Sarees, prices, photos, video and 360° views.", VV.can("products.write") ? '<button class="btn primary" id="pNew">+ New product</button>' : "")}
      <div class="filters"><input class="inp" id="pq" placeholder="Name, SKU, barcode, colour">
        <select class="inp" id="ps"><option value="">Any status</option>${["draft", "published", "out_of_stock", "archived", "pending_approval"].map((s) => `<option value="${s}">${s.replace(/_/g, " ")}</option>`).join("")}</select>
        <select class="inp" id="pc"><option value="">All categories</option>${cats.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select>
        <button class="btn" id="pexp">Export CSV</button>${VV.can("barcodes.print") ? '<button class="btn" id="plab">Print labels for shown</button>' : ""}</div><div class="card" id="plist"></div>`;
    const cols = [{ k: "img", label: "", f: (r) => `<img class="thumb" alt="" loading="lazy" src="${esc(VV.img(r, 120))}">` },
      { k: "name", label: "Product", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.sku)} · <span class="mono">${esc(r.barcode)}</span></div>` },
      { k: "category", label: "Category" }, { k: "color", label: "Colour" }, { k: "vendor", label: "Vendor" }, VV.money("cost_price", "Cost"), VV.money("mrp", "MRP"), VV.money("price", "Price"),
      { k: "stock", label: "Stock", cls: "num", f: (r) => (r.stock ? r.stock : `<span class="pill bad">0</span>`) }, { k: "status", label: "Status", f: (r) => pill(r.status) }];
    let rows = [];
    const load = async () => {
      rows = await VV.get("/admin/products?" + new URLSearchParams(Object.entries(st).filter(([, v]) => v)));
      el.querySelector("#plist").innerHTML = VV.table(rows, cols, { onRow: (r) => openProduct(r.id, load), empty: "No products match." });
    };
    let t;
    el.querySelector("#pq").oninput = (e) => { st.q = e.target.value; clearTimeout(t); t = setTimeout(load, 250); };
    el.querySelector("#ps").onchange = (e) => { st.status = e.target.value; load(); };
    el.querySelector("#pc").onchange = (e) => { st.category_id = e.target.value; load(); };
    el.querySelector("#pexp").onclick = () => VV.csv("products", rows, [...cols.slice(1).map((c) => ({ ...c, raw: (r) => r[c.k] })), { k: "sku", label: "SKU" }, { k: "barcode", label: "Barcode" }]);
    el.querySelector("#plab") && (el.querySelector("#plab").onclick = () => VV.printLabels(rows.map((r) => r.id), 1));
    el.querySelector("#pNew") && (el.querySelector("#pNew").onclick = () => VV.editProduct(null, load));
    await load();
    if (id) openProduct(Number(id), load);
  } });

  async function openProduct(id, reload) {
    const p = await VV.get("/admin/products/" + id);
    const w = VV.can("products.write"), iw = VV.can("inventory.write");
    VV.modal({ title: p.name, size: "wide", body: `<div class="grid g3" style="align-items:start">
      <div class="stack"><img alt="" src="${esc(VV.img(p, 500))}" style="width:100%;border-radius:10px;aspect-ratio:4/5;object-fit:cover">
        <div class="card pad" style="text-align:center">${VV.barcodeSvg(p.barcode, { height: 60 })}</div>
        ${VV.can("barcodes.print") ? `<div class="row"><input class="inp" type="number" min="1" value="1" id="labN" style="width:80px"><button class="btn grow" id="labP">Print labels</button></div>` : ""}</div>
      <div class="span2 stack">
        <div class="row">${pill(p.status)} <span class="muted">${esc(p.sku)}</span><span class="grow"></span>${w ? '<button class="btn" id="pEdit">Edit details</button>' : ""}</div>
        <dl class="kv"><dt>Category</dt><dd>${esc(p.category || "—")}${p.subcategory ? " › " + esc(p.subcategory) : ""}</dd><dt>Fabric</dt><dd>${esc(p.fabric || "—")}</dd><dt>Colour</dt><dd>${esc(p.color || "—")}</dd>
          <dt>Weave / zari</dt><dd>${esc([p.technique, p.zari].filter(Boolean).join(" · ") || "—")}</dd><dt>Occasion</dt><dd>${esc(p.occasion || "—")}</dd><dt>Blouse piece</dt><dd>${esc(p.blouse_piece || "—")}</dd>
          <dt>Prices</dt><dd>Cost ${inr(p.cost_price)} · Wholesale ${inr(p.wholesale_price)} · MRP ${inr(p.mrp)} · <b>Price ${inr(p.price)}</b></dd><dt>Tax</dt><dd>HSN ${esc(p.hsn_code)} · GST ${p.gst_rate}%</dd><dt>Vendor</dt><dd>${esc(p.vendor || "—")}</dd></dl>
        <h3>Stock by location</h3>
        ${VV.table(p.stock_by_location, [{ k: "name", label: "Location" }, { k: "type", label: "Type", f: (r) => pill(r.type) }, { k: "bin", label: "Bin", f: (r) => esc(r.bin || "—") }, { k: "reorder_level", label: "Reorder at", cls: "num" }, { k: "qty", label: "Qty", cls: "num", f: (r) => `<b>${r.qty}</b>` },
          { k: "a", label: "", f: (r) => (iw ? `<button class="btn sm" data-adj="${r.location_id}">Adjust</button> <button class="btn sm ghost" data-set="${r.location_id}">Bin & levels</button>` : "") }])}
        <h3>Photos, video & 360°</h3>
        <div class="row">${p.media.map((m) => `<div style="position:relative">${m.kind === "video" ? `<video src="${esc(m.url)}" style="width:90px;height:112px;object-fit:cover;border-radius:6px" muted></video>` : `<img src="${esc(m.url)}" alt="" style="width:90px;height:112px;object-fit:cover;border-radius:6px">`}
          <span class="pill" style="position:absolute;left:4px;bottom:4px">${esc(m.kind)}</span>${w ? `<button class="icon-btn" data-rmm="${m.id}" style="position:absolute;top:0;right:0;background:#fff8" aria-label="Remove">${VV.icon("close")}</button>` : ""}</div>`).join("") || '<span class="muted small">No media uploaded — the storefront uses the catalogue photo.</span>'}</div>
        ${w ? `<div class="row"><select class="inp" id="mKind" style="width:auto"><option value="image">Photos (zoomable)</option><option value="video">Video</option><option value="360">360° frames (in order)</option></select><input type="file" id="mFile" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"><button class="btn" id="mUp">Upload</button></div>` : ""}
        ${w ? VV.productWebsitePanel(p) : ""}
        <h3>Item ledger</h3><div id="iled"><button class="btn sm" id="iledBtn">Show stock history</button></div>
      </div></div>`,
      onOpen: (el, close) => {
        const $ = (s) => el.querySelector(s);
        const again = () => { close(); openProduct(id, reload); reload && reload(); };
        $("#pEdit") && ($("#pEdit").onclick = () => { close(); VV.editProduct(p, () => { openProduct(id, reload); reload && reload(); }); });
        $("#labP") && ($("#labP").onclick = () => VV.printLabels([p.id], Number($("#labN").value) || 1));
        el.querySelectorAll("[data-adj]").forEach((b) => (b.onclick = () => VV.adjustStock(p, Number(b.dataset.adj), again)));
        el.querySelectorAll("[data-set]").forEach((b) => (b.onclick = () => {
          const s = p.stock_by_location.find((x) => x.location_id === Number(b.dataset.set));
          VV.formModal({ title: `${s.name}: bin & levels`, size: "narrow", cols: "", fields: [{ k: "bin", label: "Bin / rack location" }, { k: "reorder_level", label: "Low-stock alert at", type: "number" }, { k: "max_level", label: "Overstock above", type: "number" }], data: s,
            onSave: async (v) => { await VV.put(`/admin/inventory/stock/${p.id}/${s.location_id}`, v); setTimeout(again); } });
        }));
        el.querySelectorAll("[data-rmm]").forEach((b) => (b.onclick = async () => { await VV.del(`/admin/products/${p.id}/media/${b.dataset.rmm}`); again(); }));
        $("#mUp") && ($("#mUp").onclick = async () => {
          const files = $("#mFile").files;
          if (!files.length) return VV.toast("Choose files first");
          const fd = new FormData();
          [...files].forEach((f) => fd.append("files", f));
          fd.append("kind", $("#mKind").value);
          try { await VV.api(`/admin/products/${p.id}/media`, { method: "POST", body: fd }); VV.toast("Uploaded", "ok"); again(); } catch (e) { VV.fail(e); }
        });
        w && VV.wireProductWebsite(el, p, again);
        $("#iledBtn").onclick = async () => {
          const rows = await VV.get("/admin/inventory/item-ledger/" + p.id);
          $("#iled").innerHTML = VV.table(rows.reverse(), [{ k: "created_at", label: "When", f: (r) => dt(r.created_at) }, { k: "location", label: "Location" }, { k: "type", label: "Type", f: (r) => pill(r.type) },
            { k: "qty_change", label: "Change", cls: "num", f: (r) => (r.qty_change > 0 ? "+" : "") + r.qty_change }, { k: "balance", label: "Balance", cls: "num" }, { k: "ref_id", label: "Ref" }, { k: "user_name", label: "By" }]);
        };
      } });
  }
  VV.openProduct = openProduct;

  VV.adjustStock = (p, location_id, done) => {
    const s = p.stock_by_location ? p.stock_by_location.find((x) => x.location_id === location_id) : null;
    VV.formModal({ title: `Adjust stock — ${p.name}`, size: "narrow", cols: "", fields: [{ k: "counted", label: "Counted quantity (physical)", type: "number", req: true, value: s ? s.qty : p.qty, hint: `System shows ${s ? s.qty : p.qty}` },
      { k: "reason", label: "Reason", type: "select", req: true, options: [["Physical count", "Physical count"], ["Damaged in store", "Damaged in store"], ["Lost / theft", "Lost / theft"], ["Found", "Found"], ["Sample / display", "Sample / display"], ["Correction", "Correction"]] }],
      onSave: async (v) => { const r = await VV.post("/admin/inventory/adjust", { product_id: p.id || p.product_id, location_id, ...v }); VV.toast(`Adjusted by ${r.change > 0 ? "+" : ""}${r.change}`, "ok"); setTimeout(done); } });
  };

  /* ================= Inventory ================= */
  VV.route("inventory", { title: "Inventory", perm: ["inventory.read"], render: async (el, [tab = "stock"]) => {
    el.innerHTML = `${VV.head("Inventory", "Stock across the shop, godown and exhibitions.", VV.can("inventory.write") ? '<button class="btn primary" id="trNew">Transfer stock</button>' : "")}
      ${VV.tabs([["stock", "Stock"], ["alerts", "Alerts"], ["movements", "Movements"], ["transfers", "Transfers"]], tab, "inventory")}<div id="inv"></div>`;
    const box = el.querySelector("#inv");
    el.querySelector("#trNew") && (el.querySelector("#trNew").onclick = transferDialog);
    const locs = await VV.locOptions();
    if (tab === "stock") {
      box.innerHTML = `<div class="filters"><input class="inp" id="sq" placeholder="Search product"><select class="inp" id="sl"><option value="">All locations</option>${locs.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join("")}</select>
        <select class="inp" id="sa"><option value="">All stock</option><option value="low">Low</option><option value="out">Out of stock</option><option value="over">Overstock</option></select><button class="btn" id="sexp">Export CSV</button></div><div class="card" id="sl2"></div>`;
      const st = {};
      let rows = [];
      const cols = [{ k: "name", label: "Product", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.sku)}</div>` }, { k: "location", label: "Location" }, { k: "bin", label: "Bin" },
        { k: "qty", label: "Qty", cls: "num", f: (r) => `<b>${r.qty}</b>` }, { k: "reorder_level", label: "Reorder at", cls: "num" }, { k: "value", label: "Value at cost", cls: "num", f: (r) => inr(r.qty * r.cost_price), raw: (r) => r.qty * r.cost_price },
        { k: "alert", label: "", f: (r) => (r.qty === 0 ? pill("out", "out") : r.qty <= r.reorder_level ? pill("low", "low") : r.qty > r.max_level ? pill("over", "over") : "") },
        { k: "a", label: "", f: (r) => (VV.can("inventory.write") ? `<button class="btn sm" data-adj="${r.product_id}:${r.location_id}">Adjust</button>` : "") }];
      const load = async () => {
        rows = await VV.get("/admin/inventory/stock?" + new URLSearchParams(Object.entries(st).filter(([, v]) => v)));
        box.querySelector("#sl2").innerHTML = VV.table(rows, cols, { empty: "No stock lines." , foot: `<tfoot><tr><td>Total</td><td></td><td></td><td class="num">${num(rows.reduce((s, r) => s + r.qty, 0))}</td><td></td><td class="num">${inr(rows.reduce((s, r) => s + r.qty * r.cost_price, 0))}</td><td></td><td></td></tr></tfoot>` });
        box.querySelectorAll("[data-adj]").forEach((b) => (b.onclick = () => { const [pid, lid] = b.dataset.adj.split(":").map(Number); const r = rows.find((x) => x.product_id === pid && x.location_id === lid); VV.adjustStock({ id: pid, name: r.name, qty: r.qty }, lid, load); }));
      };
      let t;
      box.querySelector("#sq").oninput = (e) => { st.q = e.target.value; clearTimeout(t); t = setTimeout(load, 250); };
      box.querySelector("#sl").onchange = (e) => { st.location_id = e.target.value; load(); };
      box.querySelector("#sa").onchange = (e) => { st.alert = e.target.value; load(); };
      box.querySelector("#sexp").onclick = () => VV.csv("stock", rows, cols.slice(0, 6).map((c) => ({ ...c, raw: c.raw || ((r) => r[c.k]) })));
      await load();
    }
    if (tab === "alerts") {
      const rows = await VV.get("/admin/inventory/alerts");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "name", label: "Product", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.sku)}</div>` }, { k: "location", label: "Location" },
        { k: "qty", label: "Qty", cls: "num" }, { k: "reorder_level", label: "Reorder at", cls: "num" }, { k: "max_level", label: "Max", cls: "num" }, { k: "alert", label: "Alert", f: (r) => pill(r.alert) }],
        { empty: "No stock alerts — everything is within levels." })}</div>
        ${rows.some((r) => r.alert !== "over") && VV.can("purchases.write") ? `<p><button class="btn primary" id="toPR">Create purchase request for low / out items</button></p>` : ""}`;
      box.querySelector("#toPR") && (box.querySelector("#toPR").onclick = async () => {
        const items = rows.filter((r) => r.alert !== "over").map((r) => ({ product_id: r.product_id, name: r.name, qty: Math.max(1, r.max_level - r.qty) }));
        const pr = await VV.post("/admin/purchases/requests", { items, note: "From stock alerts" });
        VV.toast(`Purchase request ${pr.no} created`, "ok");
        location.hash = "#/purchases/requests";
      });
    }
    if (tab === "movements") {
      const rows = await VV.get("/admin/inventory/movements");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "created_at", label: "When", f: (r) => dt(r.created_at) }, { k: "name", label: "Product", f: (r) => `${esc(r.name)}<div class="muted small">${esc(r.sku)}</div>` },
        { k: "location", label: "Location" }, { k: "type", label: "Type", f: (r) => pill(r.type) }, { k: "qty_change", label: "Change", cls: "num", f: (r) => `<b style="color:${r.qty_change < 0 ? "var(--bad)" : "var(--ok)"}">${r.qty_change > 0 ? "+" : ""}${r.qty_change}</b>` },
        { k: "balance", label: "Balance", cls: "num" }, { k: "ref_id", label: "Reference" }, { k: "note", label: "Note" }, { k: "user_name", label: "By" }])}</div>`;
    }
    if (tab === "transfers") {
      const rows = await VV.get("/admin/inventory/transfers");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "no", label: "Transfer", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "created_at", label: "When", f: (r) => dt(r.created_at) }, { k: "from_name", label: "From" }, { k: "to_name", label: "To" },
        { k: "items", label: "Items", f: (r) => (r.items || []).map((i) => `${esc(i.name)} × ${i.qty}`).join("<br>") }, { k: "note", label: "Note" }, { k: "user_name", label: "By" }], { empty: "No transfers yet." })}</div>`;
    }
  } });

  async function transferDialog() {
    const locs = await VV.locOptions();
    const all = (await VV.lookup("locations")).filter((l) => l.active).map((l) => [l.id, l.name]);
    let ed;
    VV.modal({ title: "Transfer stock", size: "wide", body: `<div class="grid g2"><label class="f">From <select class="inp" id="tFrom">${locs.map(([i, n]) => `<option value="${i}">${esc(n)}</option>`).join("")}</select></label>
      <label class="f">To <select class="inp" id="tTo">${all.map(([i, n], k) => `<option value="${i}" ${k === 1 ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
      <label class="f span-all">Note <input class="inp" id="tNote" placeholder="e.g. Stock for Hyderabad exhibition"></label><div class="span-all" id="tItems"></div></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="tSave">Transfer</button>`,
      onOpen: (el, close) => {
        ed = VV.lineEditor(el.querySelector("#tItems"), { cols: ["qty"] });
        el.querySelector("#tSave").onclick = async () => {
          try {
            const t = await VV.post("/admin/inventory/transfers", { from_location: Number(el.querySelector("#tFrom").value), to_location: Number(el.querySelector("#tTo").value), note: el.querySelector("#tNote").value, items: ed.lines.map((l) => ({ product_id: l.product_id, qty: l.qty })) });
            VV.toast(`Transfer ${t.no} done`, "ok"); close(); VV.refresh();
          } catch (e) { VV.fail(e); }
        };
      } });
  }

  /* ================= Barcodes & labels ================= */
  VV.printLabels = async (ids, copies = 1) => {
    if (!ids.length) return VV.toast("No products selected");
    try {
      const rows = await VV.get("/admin/barcodes/labels?ids=" + ids.join(","));
      const store = (await VV.lookup("settings")).store || { name: "Vastraa Villa" };
      const one = (p) => `<div class="label"><div class="ln">${esc(store.name.toUpperCase())}</div><div class="nm">${esc(p.name)}</div><div class="muted" style="font-size:8px">${esc(p.sku)} · ${esc(p.fabric || "")} ${p.color ? "· " + esc(p.color) : ""}</div>
        <div class="bc"><div class="grow">${VV.barcodeSvg(p.barcode, { height: 46 })}</div><div class="qr">${VV.qrSvg(location.origin + "/product.html?code=" + encodeURIComponent(p.sku), 2)}</div></div>
        <div class="pr"><span>MRP ${inr(p.mrp)}<br><small>Incl. of all taxes</small></span><b>${inr(p.price)}</b></div></div>`;
      VV.print(`<div class="labels">${rows.flatMap((p) => Array(copies).fill(one(p))).join("")}</div>`);
    } catch (e) { VV.fail(e); }
  };
  VV.route("barcodes", { title: "Barcodes & labels", perm: ["barcodes.print"], render: async (el) => {
    const sel = new Map();
    el.innerHTML = `${VV.head("Barcodes & labels", "Scan or search sarees, choose copies and print price tags (63 × 38 mm, 21 per A4 sheet) with barcode and QR code.")}
      <div class="grid g2" style="align-items:start"><div class="card pad stack"><div id="bPick"></div>
        <div class="callout">Barcodes are created automatically (EAN-13) when a product is added. To use the barcode already printed on a supplier's tag, open the product and set it manually.</div>
        <div id="bManual"></div></div>
      <div class="card"><div class="card-head"><h3>Print queue</h3><div class="row"><button class="btn" id="bClear">Clear</button><button class="btn primary" id="bPrint">Print labels</button></div></div><div id="bQueue"></div></div></div>`;
    const draw = () => {
      el.querySelector("#bQueue").innerHTML = sel.size ? VV.table([...sel.values()], [{ k: "name", label: "Product", f: (r) => `${esc(r.name)}<div class="mono muted">${esc(r.barcode)}</div>` },
        { k: "copies", label: "Copies", f: (r) => `<input class="inp" type="number" min="1" value="${r.copies}" data-c="${r.id}" style="width:80px">` }, { k: "x", label: "", f: (r) => `<button class="icon-btn" data-x="${r.id}" aria-label="Remove">${VV.icon("close")}</button>` }]) : '<div class="empty">Scan or search to add sarees.</div>';
      el.querySelectorAll("[data-c]").forEach((i) => (i.oninput = () => (sel.get(Number(i.dataset.c)).copies = Math.max(1, Number(i.value) || 1))));
      el.querySelectorAll("[data-x]").forEach((b) => (b.onclick = () => { sel.delete(Number(b.dataset.x)); draw(); }));
    };
    VV.productPicker(el.querySelector("#bPick"), (p) => { const x = sel.get(p.id); if (x) x.copies++; else sel.set(p.id, { ...p, copies: 1 }); draw(); });
    el.querySelector("#bClear").onclick = () => { sel.clear(); draw(); };
    el.querySelector("#bPrint").onclick = async () => {
      if (!sel.size) return VV.toast("Add sarees first");
      const rows = await VV.get("/admin/barcodes/labels?ids=" + [...sel.keys()].join(","));
      const store = (await VV.lookup("settings")).store || { name: "Vastraa Villa" };
      const one = (p) => `<div class="label"><div class="ln">${esc(store.name.toUpperCase())}</div><div class="nm">${esc(p.name)}</div><div style="font-size:8px">${esc(p.sku)} · ${esc(p.fabric || "")}</div>
        <div class="bc"><div class="grow">${VV.barcodeSvg(p.barcode, { height: 46 })}</div><div class="qr">${VV.qrSvg(location.origin + "/product.html?code=" + encodeURIComponent(p.sku), 2)}</div></div>
        <div class="pr"><span>MRP ${inr(p.mrp)}<br><small>Incl. of all taxes</small></span><b>${inr(p.price)}</b></div></div>`;
      VV.print(`<div class="labels">${rows.flatMap((p) => Array(sel.get(p.id).copies).fill(one(p))).join("")}</div>`);
    };
    if (VV.can("products.write")) {
      el.querySelector("#bManual").innerHTML = `<h3>Set or regenerate a barcode</h3><div class="grid g2" style="margin-top:8px"><div id="bmPick" class="span-all"></div></div>`;
      VV.productPicker(el.querySelector("#bmPick"), (p) => VV.formModal({ title: `Barcode for ${p.name}`, size: "narrow", cols: "", fields: [{ k: "barcode", label: "Barcode", hint: "Leave empty to generate a new EAN-13", value: p.barcode }],
        onSave: async (v) => { const r = await VV.post("/admin/barcodes/" + p.id, v.barcode === p.barcode ? {} : v); VV.toast("Barcode " + r.barcode, "ok"); } }), { placeholder: "Search product to change its barcode…" });
    }
    draw();
  } });

  /* ================= Vendors ================= */
  const VENDOR_FIELDS = [{ k: "name", label: "Vendor name", req: true, span: 2 }, { k: "code", label: "Vendor code", hint: "Auto if empty" }, { k: "contact_person", label: "Contact person" }, { k: "phone", label: "Phone", type: "tel" }, { k: "email", label: "Email", type: "email" },
    { k: "gstin", label: "GSTIN", max: 15 }, { k: "pan", label: "PAN", max: 10 }, { k: "upi_id", label: "UPI ID" }, { k: "bank_name", label: "Bank" }, { k: "bank_account", label: "Account number" }, { k: "ifsc", label: "IFSC", max: 11 },
    { k: "address", label: "Address", span: 2 }, { k: "city", label: "City" }, { k: "state", label: "State" }, { k: "pincode", label: "PIN" }, { k: "active", label: "Active", type: "check", value: true }];
  VV.route("vendors", { title: "Vendors", perm: ["vendors.read"], render: async (el, [tab = "list", id]) => {
    el.innerHTML = `${VV.head("Vendors", "Weavers and suppliers — contacts, GST, bank details, ledgers and performance.", VV.can("vendors.write") ? '<button class="btn primary" id="vNew">+ New vendor</button>' : "")}
      ${VV.tabs([["list", "All vendors"], ["performance", "Performance"]], tab, "vendors")}<div id="vbox"></div>`;
    const box = el.querySelector("#vbox");
    el.querySelector("#vNew") && (el.querySelector("#vNew").onclick = () => VV.formModal({ title: "New vendor", cols: "g3", size: "wide", fields: VENDOR_FIELDS, onSave: async (v) => { await VV.post("/admin/vendors", v); VV.cache.vendors = null; VV.refresh(); } }));
    if (tab === "performance") {
      const rows = await VV.get("/admin/vendors/performance");
      box.innerHTML = `<div class="card">${VV.table(rows, [{ k: "name", label: "Vendor", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.code)} · ${esc(r.city || "")}</div>` }, VV.money("purchased", "Purchased (12 m)"),
        { k: "orders", label: "POs", cls: "num" }, { k: "ontime", label: "On time", cls: "num", f: (r) => (r.orders ? Math.round((r.on_time / r.orders) * 100) + "%" : "—") },
        { k: "received_qty", label: "Pcs received", cls: "num" }, { k: "damaged", label: "Damaged", cls: "num", f: (r) => (r.received_qty + r.damaged_qty ? `${r.damaged_qty} (${Math.round((r.damaged_qty / (r.received_qty + r.damaged_qty)) * 100)}%)` : "—") },
        VV.money("returned", "Returned"), VV.money("sold_value", "Sold"), VV.money("outstanding", "We owe")], { onRow: (r) => vendorLedger(r.id) })}</div>`;
      return;
    }
    const rows = await VV.get("/admin/vendors?all=1");
    box.innerHTML = `<div class="filters"><input class="inp" id="vq" placeholder="Search name, city, GSTIN"></div><div class="card" id="vl"></div>`;
    const cols = [{ k: "name", label: "Vendor", f: (r) => `<b>${esc(r.name)}</b><div class="muted small">${esc(r.code)}${r.is_seller ? " · marketplace seller" : ""}</div>` }, { k: "contact_person", label: "Contact", f: (r) => `${esc(r.contact_person || "")}<div class="muted small">${esc(r.phone || "")}</div>` },
      { k: "city", label: "City" }, { k: "gstin", label: "GSTIN", f: (r) => `<span class="mono">${esc(r.gstin || "—")}</span>` }, { k: "active", label: "", f: (r) => (r.active ? "" : pill("archived", "inactive")) }];
    const draw = (q = "") => (box.querySelector("#vl").innerHTML = VV.table(rows.filter((r) => !q || [r.name, r.city, r.gstin, r.code].join(" ").toLowerCase().includes(q.toLowerCase())), cols, { onRow: (r) => vendorLedger(r.id) }));
    box.querySelector("#vq").oninput = (e) => draw(e.target.value);
    draw();
    if (id) vendorLedger(Number(id));
  } });
  async function vendorLedger(id) {
    const d = await VV.get(`/admin/vendors/${id}/ledger`);
    const v = d.vendor;
    VV.modal({ title: v.name, size: "wide", body: `<div class="grid g3" style="align-items:start"><dl class="kv"><dt>Code</dt><dd>${esc(v.code)}</dd><dt>Contact</dt><dd>${esc(v.contact_person || "—")}<br>${esc(v.phone || "")} ${esc(v.email || "")}</dd>
        <dt>GSTIN / PAN</dt><dd class="mono">${esc(v.gstin || "—")} / ${esc(v.pan || "—")}</dd><dt>Bank</dt><dd>${esc(v.bank_name || "—")} ${esc(v.bank_account || "")} ${esc(v.ifsc || "")}</dd><dt>UPI</dt><dd>${esc(v.upi_id || "—")}</dd>
        <dt>Address</dt><dd>${esc([v.address, v.city, v.state, v.pincode].filter(Boolean).join(", ") || "—")}</dd></dl>
      <div class="span2 stack"><div class="kpis" style="grid-template-columns:repeat(2,1fr)"><div class="card kpi"><div class="k">Outstanding</div><div class="v">${inr2(d.outstanding)}</div></div><div class="card kpi ${d.overdue ? "alert" : ""}"><div class="k">Overdue</div><div class="v">${inr2(d.overdue)}</div></div></div>
        <h3>Vendor ledger</h3>${VV.table(d.ledger, [{ k: "entry_date", label: "Date", f: (r) => date(r.entry_date) }, { k: "narration", label: "Particulars" }, { k: "ref_id", label: "Ref" }, { k: "debit", label: "Paid / returned", cls: "num", f: (r) => (r.debit ? inr2(r.debit) : "") },
          { k: "credit", label: "Billed", cls: "num", f: (r) => (r.credit ? inr2(r.credit) : "") }, { k: "balance", label: "Balance", cls: "num", f: (r) => inr2(r.balance) }], { empty: "No bills or payments yet." })}</div></div>`,
      foot: `${VV.can("vendors.write") ? '<button class="btn" id="vEdit">Edit vendor</button>' : ""}${VV.can("purchases.write") ? '<button class="btn" id="vPO">New purchase order</button><button class="btn primary" id="vPay">Pay vendor</button>' : ""}`,
      onOpen: (el, close) => {
        const $ = (s) => el.querySelector(s);
        $("#vEdit") && ($("#vEdit").onclick = () => { close(); VV.formModal({ title: "Edit " + v.name, cols: "g3", size: "wide", fields: VENDOR_FIELDS, data: v, onSave: async (x) => { await VV.put("/admin/vendors/" + v.id, x); VV.cache.vendors = null; VV.refresh(); } }); });
        $("#vPO") && ($("#vPO").onclick = () => { close(); VV.newPO({ vendor_id: v.id }); });
        $("#vPay") && ($("#vPay").onclick = () => { close(); VV.payVendor(v.id); });
      } });
  }

  /* ================= Purchases ================= */
  VV.route("purchases", { title: "Purchases", perm: ["purchases.read"], render: async (el, [tab = "orders"]) => {
    const w = VV.can("purchases.write");
    const actions = { requests: "+ Purchase request", quotes: "+ Vendor quotation", orders: "+ Purchase order", receipts: "+ Goods receipt", bills: "+ Purchase bill", payments: "+ Vendor payment", returns: "+ Return to vendor" };
    el.innerHTML = `${VV.head("Purchases", "Request → quotation → purchase order → goods receipt → bill → payment.", w ? `<button class="btn primary" id="puNew">${actions[tab]}</button>` : "")}
      ${VV.tabs([["requests", "Requests"], ["quotes", "Quotations"], ["orders", "Purchase orders"], ["receipts", "Goods receipts"], ["bills", "Bills"], ["payments", "Payments"], ["returns", "Returns"]], tab, "purchases")}<div class="card" id="pubox"></div>`;
    const box = el.querySelector("#pubox");
    const newBtn = el.querySelector("#puNew");
    if (tab === "requests") {
      const rows = await VV.get("/admin/purchases/requests");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Request", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "location", label: "For" },
        { k: "items", label: "Items", f: (r) => r.items.map((i) => `${esc(i.name || "#" + i.product_id)} × ${i.qty}`).join("<br>") }, { k: "note", label: "Note" }, { k: "user_name", label: "By" }, { k: "status", label: "Status", f: (r) => pill(r.status) },
        { k: "a", label: "", f: (r) => (w && r.status === "open" ? `<button class="btn sm" data-po="${r.id}">Create PO</button>` : "") }], { empty: "No purchase requests." });
      box.querySelectorAll("[data-po]").forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.id === Number(b.dataset.po)); VV.newPO({ request_id: r.id, items: r.items.map((i) => ({ ...i, unit_cost: null })) }); }));
      newBtn && (newBtn.onclick = () => {
        let ed;
        VV.modal({ title: "New purchase request", size: "wide", body: `<label class="f">Note <input class="inp" id="prNote"></label><div id="prItems" style="margin-top:12px"></div>`, foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="prSave">Save</button>`,
          onOpen: (m, close) => { ed = VV.lineEditor(m.querySelector("#prItems"), { cols: ["qty"] });
            m.querySelector("#prSave").onclick = async () => { try { await VV.post("/admin/purchases/requests", { note: m.querySelector("#prNote").value, items: ed.lines.map((l) => ({ product_id: l.product_id, name: l.name, qty: l.qty })) }); close(); VV.refresh(); } catch (e) { VV.fail(e); } }; } });
      });
    }
    if (tab === "quotes") {
      const rows = await VV.get("/admin/purchases/quotes");
      box.innerHTML = VV.table(rows, [{ k: "id", label: "#", f: (r) => `Q-${r.id}` }, { k: "vendor", label: "Vendor" }, { k: "ref", label: "Vendor ref" }, { k: "quote_date", label: "Date", f: (r) => date(r.quote_date) }, { k: "valid_until", label: "Valid until", f: (r) => date(r.valid_until) },
        { k: "items", label: "Items", f: (r) => r.items.map((i) => `${esc(i.name || "#" + i.product_id)} × ${i.qty} @ ${inr(i.unit_cost)}`).join("<br>") }, VV.money("total", "Total"), { k: "status", label: "Status", f: (r) => pill(r.status) },
        { k: "a", label: "", f: (r) => (w && r.status === "received" ? `<button class="btn sm" data-acc="${r.id}">Accept → PO</button> <button class="btn sm ghost danger" data-rej="${r.id}">Reject</button>` : "") }], { empty: "No vendor quotations. Use them to compare prices before ordering." });
      box.querySelectorAll("[data-acc]").forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.id === Number(b.dataset.acc)); VV.newPO({ vendor_id: r.vendor_id, quote_id: r.id, request_id: r.request_id, items: r.items }); }));
      box.querySelectorAll("[data-rej]").forEach((b) => (b.onclick = async () => { await VV.put("/admin/purchases/quotes/" + b.dataset.rej, { status: "rejected" }); VV.refresh(); }));
      newBtn && (newBtn.onclick = async () => {
        const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]);
        let ed;
        VV.modal({ title: "Vendor quotation", size: "wide", body: `<div class="grid g3">${VV.fields([{ k: "vendor_id", label: "Vendor", type: "select", req: true, options: vendors }, { k: "ref", label: "Vendor's quote ref" }, { k: "valid_until", label: "Valid until", type: "date" }])}<div class="span-all" id="qItems"></div></div>`,
          foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="qSave">Save</button>`,
          onOpen: (m, close) => { ed = VV.lineEditor(m.querySelector("#qItems"), { cols: ["qty", "cost"] });
            m.querySelector("#qSave").onclick = async () => { try { const h = VV.read(m, [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true }, { k: "ref" }, { k: "valid_until" }]);
              await VV.post("/admin/purchases/quotes", { ...h, items: ed.lines.map((l) => ({ product_id: l.product_id, name: l.name, qty: l.qty, unit_cost: l.unit_cost })) }); close(); VV.refresh(); } catch (e) { VV.fail(e); } }; } });
      });
    }
    if (tab === "orders") {
      const rows = await VV.get("/admin/purchases/orders");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "PO", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "order_date", label: "Date", f: (r) => date(r.order_date) }, { k: "vendor", label: "Vendor" }, { k: "location", label: "Deliver to" },
        { k: "expected_date", label: "Expected", f: (r) => date(r.expected_date) }, VV.money("total", "Total"), { k: "status", label: "Status", f: (r) => pill(r.status) }], { onRow: (r) => openPO(r.id), empty: "No purchase orders yet." });
      newBtn && (newBtn.onclick = () => VV.newPO({}));
    }
    if (tab === "receipts") {
      const rows = await VV.get("/admin/purchases/receipts");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "GRN", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "received_date", label: "Received", f: (r) => date(r.received_date) }, { k: "vendor", label: "Vendor" }, { k: "po_no", label: "PO" }, { k: "location", label: "Into" },
        { k: "items", label: "Items", f: (r) => (r.items || []).map((i) => `${esc(i.name)} × ${i.qty}${i.damaged_qty ? ` <span class="pill bad">${i.damaged_qty} damaged</span>` : ""}`).join("<br>") },
        { k: "bill_no", label: "Bill", f: (r) => (r.bill_no ? esc(r.bill_no) : w ? `<button class="btn sm" data-bill="${r.id}">Enter bill</button>` : "—") }], { empty: "No goods received yet." });
      box.querySelectorAll("[data-bill]").forEach((b) => (b.onclick = () => billFromGRN(Number(b.dataset.bill))));
      newBtn && (newBtn.onclick = () => receiveDialog());
    }
    if (tab === "bills") {
      const rows = await VV.get("/admin/purchases/bills");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Bill", f: (r) => `<b>${esc(r.no)}</b><div class="muted small">${esc(r.vendor_bill_no || "")}</div>` }, { k: "bill_date", label: "Date", f: (r) => date(r.bill_date) }, { k: "vendor", label: "Vendor" },
        { k: "due_date", label: "Due", f: (r) => date(r.due_date) }, VV.money("subtotal", "Taxable"), VV.money("tax", "GST"), VV.money("total", "Total"), VV.money("paid", "Paid"), { k: "status", label: "Status", f: (r) => pill(r.status) },
        { k: "a", label: "", f: (r) => (w && r.status !== "paid" ? `<button class="btn sm" data-pay="${r.id}">Pay</button>` : "") }], { empty: "No purchase bills." });
      box.querySelectorAll("[data-pay]").forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.id === Number(b.dataset.pay)); VV.payVendor(r.vendor_id, r); }));
      newBtn && (newBtn.onclick = async () => {
        const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]);
        VV.formModal({ title: "Purchase bill (expenses / without goods receipt)", fields: [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true, options: vendors }, { k: "vendor_bill_no", label: "Vendor bill no." },
          { k: "bill_date", label: "Bill date", type: "date", value: today() }, { k: "due_date", label: "Due date", type: "date" }, { k: "subtotal", label: "Taxable amount", type: "number", req: true }, { k: "tax", label: "GST amount", type: "number", value: 0 },
          { k: "expense_account", label: "Book to", type: "select", blank: false, options: [["inventory", "Stock purchase"], ["expenses", "Expense (services, packing…)"]] }],
          onSave: async (v) => { await VV.post("/admin/purchases/bills", v); VV.refresh(); } });
      });
    }
    if (tab === "payments") {
      const rows = await VV.get("/admin/purchases/payments");
      box.innerHTML = VV.table(rows, [{ k: "paid_on", label: "Date", f: (r) => date(r.paid_on) }, { k: "vendor", label: "Vendor" }, { k: "bill_no", label: "Bill" }, { k: "mode", label: "Mode", f: (r) => pill(r.mode) }, { k: "reference", label: "Reference" }, VV.money("amount", "Amount")], { empty: "No vendor payments." });
      newBtn && (newBtn.onclick = () => VV.payVendor());
    }
    if (tab === "returns") {
      const rows = await VV.get("/admin/purchases/returns");
      box.innerHTML = VV.table(rows, [{ k: "no", label: "Return", f: (r) => `<b>${esc(r.no)}</b>` }, { k: "created_at", label: "Date", f: (r) => date(r.created_at) }, { k: "vendor", label: "Vendor" }, { k: "location", label: "From" }, { k: "reason", label: "Reason" },
        { k: "items", label: "Pcs", cls: "num", f: (r) => r.items.reduce((s, i) => s + i.qty, 0) }, VV.money("total", "Value incl. GST")], { empty: "No returns to vendors." });
      newBtn && (newBtn.onclick = async () => {
        const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]), locs = await VV.locOptions();
        let ed;
        VV.modal({ title: "Return to vendor", size: "wide", body: `<div class="grid g3">${VV.fields([{ k: "vendor_id", label: "Vendor", type: "select", req: true, options: vendors }, { k: "location_id", label: "From location", type: "select", req: true, blank: false, options: locs }, { k: "reason", label: "Reason", placeholder: "Defect, wrong colour…" }])}<div class="span-all" id="vrItems"></div></div>`,
          foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="vrSave">Return</button>`,
          onOpen: (m, close) => { ed = VV.lineEditor(m.querySelector("#vrItems"), { cols: ["qty", "cost"] });
            m.querySelector("#vrSave").onclick = async () => { try { const h = VV.read(m, [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true }, { k: "location_id", type: "select", numeric: true }, { k: "reason" }]);
              await VV.post("/admin/purchases/returns", { ...h, items: ed.lines.map((l) => ({ product_id: l.product_id, qty: l.qty, unit_cost: l.unit_cost })) }); close(); VV.refresh(); } catch (e) { VV.fail(e); } }; } });
      });
    }
  } });

  VV.newPO = async (pre = {}) => {
    const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]), locs = await VV.locOptions(["shop", "godown"]);
    let ed;
    const totalEl = () => document.getElementById("poTot");
    VV.modal({ title: "New purchase order", size: "wide", body: `<div class="grid g4">${VV.fields([{ k: "vendor_id", label: "Vendor", type: "select", req: true, options: vendors }, { k: "location_id", label: "Deliver to", type: "select", blank: false, options: locs },
        { k: "expected_date", label: "Expected by", type: "date" }, { k: "status", label: "Status", type: "select", blank: false, options: [["sent", "Sent to vendor"], ["draft", "Draft"]] }, { k: "notes", label: "Notes", span: true }], pre)}
      <div class="span-all" id="poItems"></div><div class="span-all right"><b id="poTot"></b></div></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="poSave">Create PO</button>`,
      onOpen: (m, close) => {
        ed = VV.lineEditor(m.querySelector("#poItems"), { cols: ["qty", "cost", "gst"], initial: (pre.items || []).map((i) => ({ product_id: i.product_id, name: i.name, qty: i.qty, unit_cost: i.unit_cost, gst_rate: 5 })),
          onChange: (lines) => { const s = lines.reduce((a, l) => a + (l.qty || 0) * (l.unit_cost || 0), 0), t = lines.reduce((a, l) => a + ((l.qty || 0) * (l.unit_cost || 0) * (l.gst_rate ?? 5)) / 100, 0); totalEl() && (totalEl().textContent = `Taxable ${inr2(s)} + GST ${inr2(t)} = ${inr2(s + t)}`); } });
        m.querySelector("#poSave").onclick = async () => {
          try {
            const h = VV.read(m, [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true }, { k: "location_id", type: "select", numeric: true }, { k: "expected_date" }, { k: "status" }, { k: "notes" }]);
            if (ed.lines.some((l) => !(l.unit_cost >= 0) || l.unit_cost === null)) throw new Error("Enter a unit cost for every item");
            const po = await VV.post("/admin/purchases/orders", { ...h, quote_id: pre.quote_id, request_id: pre.request_id, items: ed.lines.map((l) => ({ product_id: l.product_id, qty: l.qty, unit_cost: l.unit_cost, gst_rate: l.gst_rate ?? 5 })) });
            VV.toast(`Purchase order ${po.no} created`, "ok"); close(); location.hash = "#/purchases/orders"; VV.refresh();
          } catch (e) { VV.fail(e); }
        };
      } });
  };
  async function openPO(id) {
    const po = await VV.get("/admin/purchases/orders/" + id);
    const w = VV.can("purchases.write");
    VV.modal({ title: `Purchase order ${po.no}`, size: "wide", body: `<div class="row" style="margin-bottom:12px">${pill(po.status)} <span class="muted">${esc(po.vendor)} → ${esc(po.location)} · ${date(po.order_date)}${po.expected_date ? " · expected " + date(po.expected_date) : ""}</span></div>
      ${VV.table(po.items, [{ k: "name", label: "Item", f: (r) => `${esc(r.name)}<div class="muted small">${esc(r.sku)}</div>` }, { k: "qty", label: "Ordered", cls: "num" }, { k: "received_qty", label: "Received", cls: "num" }, { k: "unit_cost", label: "Unit cost", cls: "num", f: (r) => inr2(r.unit_cost) }, { k: "gst_rate", label: "GST %", cls: "num" },
        { k: "amt", label: "Amount", cls: "num", f: (r) => inr2(r.qty * r.unit_cost) }])}
      <p class="right">Taxable ${inr2(po.subtotal)} + GST ${inr2(po.tax)} = <b>${inr2(po.total)}</b></p>${po.notes ? `<p class="muted">${esc(po.notes)}</p>` : ""}`,
      foot: `<button class="btn" id="poPrint">Print PO</button>${w && po.status === "draft" ? '<button class="btn" id="poSend">Mark sent</button>' : ""}${w && ["draft", "sent"].includes(po.status) ? '<button class="btn danger" id="poCancel">Cancel PO</button>' : ""}${w && ["sent", "partial", "draft"].includes(po.status) ? '<button class="btn primary" id="poRecv">Receive goods</button>' : ""}`,
      onOpen: (m, close) => {
        const $ = (s) => m.querySelector(s);
        $("#poPrint").onclick = async () => {
          const store = (await VV.lookup("settings")).store || {};
          VV.print(`<div class="invoice"><div class="head"><div><h1>${esc(store.name || "Vastraa Villa")}</h1><div>${esc(store.address || "")}</div><div>GSTIN ${esc(store.gstin || "")}</div></div><div style="text-align:right"><h2 style="margin:0">PURCHASE ORDER</h2><div><b>${esc(po.no)}</b></div><div>${date(po.order_date)}</div></div></div>
            <div class="parties"><div><b>Vendor</b><div>${esc(po.vendor)}</div><div>${esc(po.vendor_address || "")} ${esc(po.vendor_city || "")}</div><div>GSTIN ${esc(po.vendor_gstin || "—")}</div></div><div><b>Deliver to</b><div>${esc(po.location)}</div>${po.expected_date ? `<div>By ${date(po.expected_date)}</div>` : ""}</div></div>
            <table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Unit cost</th><th class="r">GST</th><th class="r">Amount</th></tr></thead><tbody>${po.items.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.name)} (${esc(i.sku)})</td><td class="r">${i.qty}</td><td class="r">${inr2(i.unit_cost)}</td><td class="r">${i.gst_rate}%</td><td class="r">${inr2(i.qty * i.unit_cost)}</td></tr>`).join("")}</tbody></table>
            <p style="text-align:right">Taxable ${inr2(po.subtotal)} · GST ${inr2(po.tax)} · <b>Total ${inr2(po.total)}</b></p>${po.notes ? `<p>${esc(po.notes)}</p>` : ""}<p style="margin-top:40px;text-align:right">Authorised signatory</p></div>`);
        };
        $("#poSend") && ($("#poSend").onclick = async () => { await VV.put(`/admin/purchases/orders/${id}/status`, { status: "sent" }); close(); VV.refresh(); });
        $("#poCancel") && ($("#poCancel").onclick = async () => { if (await VV.confirm("Cancel this purchase order?", "It stays on record as cancelled.", "Cancel PO", true)) { await VV.put(`/admin/purchases/orders/${id}/status`, { status: "cancelled" }); VV.refresh(); } });
        $("#poRecv") && ($("#poRecv").onclick = () => { close(); receiveDialog(po); });
      } });
  }
  async function receiveDialog(po) {
    const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]), locs = await VV.locOptions(["shop", "godown"]);
    let ed;
    VV.modal({ title: po ? `Receive goods — ${po.no}` : "Goods receipt (without PO)", size: "wide", body: `<div class="grid g3">
      ${po ? "" : VV.fields([{ k: "vendor_id", label: "Vendor", type: "select", req: true, options: vendors }])}
      ${VV.fields([{ k: "location_id", label: "Receive into", type: "select", blank: false, options: locs }, { k: "received_date", label: "Received on", type: "date", value: today() }, { k: "notes", label: "Notes" }], { location_id: po && po.location_id })}
      <label class="chk span-all"><input type="checkbox" id="updCost"> Update product cost price to this purchase cost</label><div class="span-all" id="grItems" ${po ? 'data-nopick="1"' : ""}></div>
      <div class="callout span-all">Enter good pieces in Qty and damaged pieces separately — damaged pieces are not added to stock; return them to the vendor from Purchases → Returns.</div></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="grSave">Receive</button>`,
      onOpen: (m, close) => {
        const init = po ? po.items.filter((i) => i.qty > i.received_qty).map((i) => ({ product_id: i.product_id, name: i.name, sku: i.sku, qty: i.qty - i.received_qty, damaged_qty: 0, unit_cost: i.unit_cost, hint: `${i.qty - i.received_qty} pending` })) : [];
        ed = VV.lineEditor(m.querySelector("#grItems"), { cols: po ? ["qty", "damaged"] : ["qty", "damaged", "cost"], initial: init });
        m.querySelector("#grSave").onclick = async () => {
          try {
            const h = VV.read(m, [...(po ? [] : [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true }]), { k: "location_id", type: "select", numeric: true }, { k: "received_date" }, { k: "notes" }]);
            const g = await VV.post("/admin/purchases/receipts", { ...h, po_id: po && po.id, update_cost: m.querySelector("#updCost").checked, items: ed.lines.map((l) => ({ product_id: l.product_id, qty: l.qty || 0, damaged_qty: l.damaged_qty || 0, unit_cost: l.unit_cost })) });
            VV.toast(`Goods receipt ${g.no} — stock updated`, "ok");
            close();
            if (VV.can("purchases.write") && (await VV.confirm("Enter the vendor's bill now?", "You can also do it later from Purchases → Goods receipts.", "Enter bill"))) billFromGRN(g.id);
            else { location.hash = "#/purchases/receipts"; VV.refresh(); }
          } catch (e) { VV.fail(e); }
        };
      } });
  }
  function billFromGRN(grn_id) {
    VV.formModal({ title: "Purchase bill", size: "narrow", cols: "", fields: [{ k: "vendor_bill_no", label: "Vendor's bill number", req: true }, { k: "bill_date", label: "Bill date", type: "date", value: today() }, { k: "due_date", label: "Payment due", type: "date", value: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }],
      extra: '<p class="muted small">Amounts are taken from the goods receipt (received qty × cost + GST).</p>',
      onSave: async (v) => { const b = await VV.post("/admin/purchases/bills", { ...v, grn_id }); VV.toast(`Bill ${b.no}: ${inr2(b.total)}`, "ok"); location.hash = "#/purchases/bills"; VV.refresh(); } });
  }
  VV.payVendor = async (vendor_id, bill) => {
    const vendors = (await VV.lookup("vendors")).map((v) => [v.id, v.name]);
    const bills = vendor_id ? (await VV.get(`/admin/purchases/bills?vendor_id=${vendor_id}`)).filter((b) => b.status !== "paid") : [];
    VV.formModal({ title: "Pay vendor", size: "narrow", cols: "", fields: [{ k: "vendor_id", label: "Vendor", type: "select", numeric: true, req: true, options: vendors },
      { k: "bill_id", label: "Against bill", type: "select", numeric: true, blank: "On account (no specific bill)", options: bills.map((b) => [b.id, `${b.no} ${b.vendor_bill_no ? "(" + b.vendor_bill_no + ")" : ""} — due ${inr2(b.total - b.paid)}`]) },
      { k: "amount", label: "Amount", type: "number", req: true }, { k: "mode", label: "Mode", type: "select", blank: false, req: true, options: [["bank", "Bank transfer (NEFT/RTGS/IMPS)"], ["upi", "UPI"], ["cheque", "Cheque"], ["cash", "Cash"]] },
      { k: "reference", label: "UTR / cheque / reference" }, { k: "paid_on", label: "Paid on", type: "date", value: today() }],
      data: { vendor_id, bill_id: bill && bill.id, amount: bill ? Math.round((bill.total - bill.paid) * 100) / 100 : "" },
      onSave: async (v) => { await VV.post("/admin/purchases/payments", v); VV.toast("Payment recorded", "ok"); VV.refresh(); } });
  };
})();
