// Changes the shop's name from "Vastra Villa" to "Vastraa Villa" in the stored data. Safe to run more than once.
// Usage: node db/rename-brand.js   (uses DATABASE_URL). Past orders, invoices and messages keep the name they were issued under.
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env"), quiet: true });
const { Client } = require("pg");
const COLUMNS = [["settings", "value"], ["site_content", "value"], ["products", "brand"], ["products", "description"], ["products", "meta"], ["categories", "region"], ["locations", "name"], ["vendors", "name"], ["vendors", "city"]];
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("BEGIN");
    for (const [t, k] of COLUMNS) {
      const type = (await c.query("SELECT format_type(atttypid, NULL) AS t FROM pg_attribute WHERE attrelid = to_regclass($1) AND attname = $2 AND NOT attisdropped", [t, k])).rows[0]?.t;
      if (!type) continue;
      const r = await c.query(`UPDATE ${t} SET ${k} = replace(${k}::text, 'Vastra Villa', 'Vastraa Villa')::${type} WHERE ${k}::text LIKE '%Vastra Villa%'`);
      if (r.rowCount) console.log(`${t}.${k}: ${r.rowCount} changed`);
    }
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK"); console.error("Nothing changed:", e.message); process.exitCode = 1; }
  await c.end();
})();
