// Seeds roles/permissions, locations, the first admin, settings, shipping zones, coupons,
// sample vendors and the existing 24-saree catalogue (read from assets/js/data.js).
// Safe to re-run: existing rows are left alone (ON CONFLICT DO NOTHING).
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { Client } = require("pg");
const { PERMISSIONS, ROLES } = require("../src/permissions");
const { ean13 } = require("../src/util");

const ENV_PATH = path.join(__dirname, "..", ".env");

function loadCatalogue() {
  const src = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "data.js"), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(src, sandbox);
  return sandbox.window;
}

(async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query("BEGIN");
  try {
    // permissions & roles
    for (const [code, module, description] of PERMISSIONS)
      await db.query("INSERT INTO permissions(code, module, description) VALUES ($1,$2,$3) ON CONFLICT (code) DO UPDATE SET module = $2, description = $3", [code, module, description]);
    for (const [name, description, perms] of ROLES) {
      const { rows } = await db.query("INSERT INTO roles(name, description) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET description = $2 RETURNING id", [name, description]);
      const codes = perms === "*" ? PERMISSIONS.map((p) => p[0]) : perms;
      for (const c of codes) await db.query("INSERT INTO role_permissions VALUES ($1,$2) ON CONFLICT DO NOTHING", [rows[0].id, c]);
    }

    // locations: one shop, a godown, and the upcoming exhibitions
    const W = loadCatalogue();
    await db.query(`INSERT INTO locations(code, name, type, city, state) VALUES
      ('SHOP', 'Vastraa Villa Store', 'shop', '[City]', 'Telangana'),
      ('GODOWN', 'Main Godown', 'godown', '[City]', 'Telangana'),
      ('DAMAGED', 'Damaged goods', 'warehouse', '[City]', 'Telangana') ON CONFLICT (code) DO NOTHING`);
    const months = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
    for (const [i, x] of (W.VV_EXHIBITIONS || []).entries()) {
      const m = /(\d+)\D+(\d+)\s+(\w{3})\s+(\d{4})/.exec(x.dates);
      const d = (day) => (m ? `${m[4]}-${String(months[m[3]]).padStart(2, "0")}-${String(day).padStart(2, "0")}` : null);
      await db.query("INSERT INTO locations(code, name, type, city, starts_on, ends_on) VALUES ($1,$2,'exhibition',$3,$4,$5) ON CONFLICT (code) DO NOTHING",
        [`EXB-${String(i + 1).padStart(2, "0")}`, `Exhibition — ${x.city}`, x.city, m && d(m[1]), m && d(m[2])]);
    }
    const loc = Object.fromEntries((await db.query("SELECT code, id FROM locations")).rows.map((r) => [r.code, r.id]));

    // first super admin — password generated once and written to .env for the owner to read
    let adminPass = process.env.ADMIN_INITIAL_PASSWORD;
    if (!adminPass) {
      adminPass = crypto.randomBytes(9).toString("base64url");
      fs.appendFileSync(ENV_PATH, `\n# First admin login (change it after signing in)\nADMIN_EMAIL=admin@vastravilla.local\nADMIN_INITIAL_PASSWORD=${adminPass}\n`);
    }
    const superRole = (await db.query("SELECT id FROM roles WHERE name = 'Super Admin'")).rows[0].id;
    await db.query("INSERT INTO users(name, email, password_hash, role_id) VALUES ('Owner', 'admin@vastravilla.local', $1, $2) ON CONFLICT (email) DO NOTHING",
      [await bcrypt.hash(adminPass, 10), superRole]);

    // settings
    const settings = {
      store: { name: "Vastraa Villa", legal_name: "Vastraa Villa Saree House", gstin: process.env.STORE_GSTIN || "", state: process.env.STORE_STATE || "Telangana", address: "[Store address], [City], [State] – [PIN]", phone: "+91 00000 00000", email: "hello@vastravilla.example" },
      invoice: { prefix: "INV", terms: "Goods once sold can be exchanged within 7 days with tags intact. Subject to local jurisdiction." },
      loyalty: { points_per_100: 1, rupee_per_point: 1, tiers: { Gold: 50000, Heritage: 150000 } },
      cod_limit: 50000, cod_fee: 49, free_shipping_above: 2999
    };
    for (const [k, v] of Object.entries(settings)) await db.query("INSERT INTO settings VALUES ($1,$2) ON CONFLICT (key) DO NOTHING", [k, v]);

    // delivery zones
    const zones = (await db.query("SELECT count(*)::int n FROM shipping_zones")).rows[0].n;
    if (!zones) await db.query(`INSERT INTO shipping_zones(name, pincode_prefixes, standard_rate, express_rate, free_above, eta_days, sort) VALUES
      ('Metro cities', '{11,40,50,56,60,70}', 149, 299, 2999, 3, 1),
      ('Telangana & Andhra Pradesh', '{50,51,52,53}', 149, 299, 2999, 3, 2),
      ('Rest of India', '{}', 149, 299, 2999, 6, 9)`);

    // coupons
    await db.query(`INSERT INTO coupons(code, description, kind, value, max_discount, min_order, first_order_only) VALUES
      ('VILLA10', '10% off, up to ₹2,000', 'percent', 10, 2000, 0, false),
      ('WELCOME500', '₹500 off your first order above ₹5,000', 'flat', 500, null, 5000, true) ON CONFLICT (code) DO NOTHING`);

    // categories
    for (const [i, c] of W.VV_CATEGORIES.entries())
      await db.query("INSERT INTO categories(slug, name, short_name, region, description, photo, sort) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (slug) DO NOTHING",
        [c.slug, c.name, c.short, c.region, c.line, c.photo, i]);
    const cat = Object.fromEntries((await db.query("SELECT slug, id FROM categories")).rows.map((r) => [r.slug, r.id]));

    // sample vendors — one per weaving cluster (replace with real vendor master data)
    const regions = [...new Set(W.VV_CATEGORIES.map((c) => c.region))];
    for (const [i, r] of regions.entries())
      await db.query("INSERT INTO vendors(code, name, city, state, contact_person) VALUES ($1,$2,$3,$4,'Sample contact') ON CONFLICT (code) DO NOTHING",
        [`VEN-${String(i + 1).padStart(3, "0")}`, `Sample Weavers — ${r.split(",")[0]}`, r.split(",")[0], (r.split(",")[1] || "").trim()]);
    const vendorByCity = Object.fromEntries((await db.query("SELECT city, id FROM vendors")).rows.map((r) => [r.city, r.id]));

    // products + opening stock
    const care = "Dry clean only. Store folded in muslin, away from damp and direct sunlight; refold every few months to protect the zari.";
    for (const p of W.VV_PRODUCTS) {
      const exists = (await db.query("SELECT id FROM products WHERE sku = $1", [p.code])).rows[0];
      if (exists) continue;
      const cost = Math.round(p.price * 0.62), wholesale = Math.round(p.price * 0.82);
      const { rows } = await db.query(`INSERT INTO products(sku, barcode, name, category_id, brand, fabric, technique, zari, pattern, occasion, color, blouse_piece,
          description, care, hsn_code, gst_rate, cost_price, wholesale_price, mrp, price, status, tags, meta, vendor_id)
        VALUES ($1,$2,$3,$4,'Vastraa Villa',$5,$6,$7,$8,$9,$10,'Unstitched, 0.8 m, attached',$11,$12,$13,5,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING id`,
        [p.code, ean13(200000000000 + p.id), p.name, cat[p.cat], p.fabric, p.technique, p.zari, p.motif, p.occasion, p.color, p.blurb,
         /Cotton|Linen/.test(p.fabric) ? "Gentle hand-wash in cold water; dry in shade." : care,
         /Cotton/.test(p.fabric) ? "5208" : "5007", cost, wholesale, p.mrp, p.price, p.stock > 0 ? "published" : "out_of_stock", p.tags,
         { legacy_id: p.id, photo: p.photo, focus: p.focus, base: p.base, accent: p.accent, motif: p.motif, tex: p.tex, origin: p.origin },
         vendorByCity[p.origin.split(",")[0]] || null]);
      const id = rows[0].id;
      const stock = [[loc.SHOP, p.stock], [loc.GODOWN, p.stock > 0 ? 2 : 0]];
      for (const [l, q] of stock) {
        await db.query("INSERT INTO stock(product_id, location_id, qty, reorder_level) VALUES ($1,$2,$3,1)", [id, l, q]);
        if (q) await db.query("INSERT INTO stock_movements(product_id, location_id, qty_change, balance, type, note) VALUES ($1,$2,$3,$3,'opening','Opening stock')", [id, l, q]);
      }
      await db.query("INSERT INTO ledger_entries(account, debit, credit, ref_type, ref_id, narration) VALUES ('inventory', $1, 0, 'opening', $2, 'Opening stock value'), ('capital', 0, $1, 'opening', $2, 'Opening stock value')", [cost * (p.stock + (p.stock > 0 ? 2 : 0)), p.code]);
    }
    await require("./site-content")(db);
    await db.query("COMMIT");
    const n = (await db.query("SELECT count(*)::int n FROM products")).rows[0].n;
    console.log(`Seeded: ${n} products, ${Object.keys(loc).length} locations, ${regions.length} sample vendors.`);
    console.log("Admin login: admin@vastravilla.local — the password is in server/.env (ADMIN_INITIAL_PASSWORD).");
  } catch (e) {
    await db.query("ROLLBACK");
    console.error(e);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
