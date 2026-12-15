-- Vastraa Villa — PostgreSQL schema
-- Covers: access control, locations (shop / godown / exhibitions), catalogue, inventory, barcodes,
-- vendors & purchasing, customers (retail + B2B retailers), pricing & offers, orders / POS / invoices,
-- returns (incl. damaged), delivery, notifications, accounting ledger and marketplace settlements.
-- Money is stored as numeric(12,2) in rupees. All timestamps are timestamptz.

BEGIN;

-- ---------- document numbering ----------
CREATE TABLE IF NOT EXISTS doc_counters (
  key  text PRIMARY KEY,
  next bigint NOT NULL DEFAULT 1
);
-- next_doc_no('INV') -> 'INV-2627-000001' (financial year Apr–Mar)
CREATE OR REPLACE FUNCTION next_doc_no(p_key text) RETURNS text AS $$
DECLARE n bigint; fy text;
BEGIN
  INSERT INTO doc_counters(key, next) VALUES (p_key, 2)
  ON CONFLICT (key) DO UPDATE SET next = doc_counters.next + 1
  RETURNING next - 1 INTO n;
  fy := CASE WHEN extract(month FROM now()) >= 4
             THEN to_char(now(), 'YY') || to_char(now() + interval '1 year', 'YY')
             ELSE to_char(now() - interval '1 year', 'YY') || to_char(now(), 'YY') END;
  RETURN p_key || '-' || fy || '-' || lpad(n::text, 6, '0');
END $$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

-- ---------- access control ----------
CREATE TABLE IF NOT EXISTS roles (
  id          serial PRIMARY KEY,
  name        text UNIQUE NOT NULL,
  description text
);
CREATE TABLE IF NOT EXISTS permissions (
  code        text PRIMARY KEY,           -- e.g. products.write
  module      text NOT NULL,
  description text
);
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id   int  REFERENCES roles(id) ON DELETE CASCADE,
  perm_code text REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_id, perm_code)
);
CREATE TABLE IF NOT EXISTS locations (
  id         serial PRIMARY KEY,
  code       text UNIQUE NOT NULL,
  name       text NOT NULL,
  type       text NOT NULL CHECK (type IN ('shop', 'godown', 'exhibition', 'warehouse')),
  address    text,
  city       text,
  state      text,
  starts_on  date,                       -- exhibitions
  ends_on    date,
  active     boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS vendors (
  id              serial PRIMARY KEY,
  code            text UNIQUE NOT NULL,
  name            text NOT NULL,
  contact_person  text,
  phone           text,
  email           text,
  gstin           text,
  pan             text,
  bank_name       text,
  bank_account    text,
  ifsc            text,
  upi_id          text,
  address         text,
  city            text,
  state           text,
  pincode         text,
  is_seller       boolean NOT NULL DEFAULT false,   -- marketplace seller with portal access
  commission_rate numeric(5,2) NOT NULL DEFAULT 0,
  seller_status   text NOT NULL DEFAULT 'none' CHECK (seller_status IN ('none', 'pending', 'approved', 'rejected')),
  active          boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
  id            serial PRIMARY KEY,
  name          text NOT NULL,
  email         text UNIQUE NOT NULL,
  phone         text,
  password_hash text NOT NULL,
  role_id       int NOT NULL REFERENCES roles(id),
  vendor_id     int REFERENCES vendors(id),        -- seller-portal users
  is_active     boolean NOT NULL DEFAULT true,
  totp_secret   text,
  totp_enabled  boolean NOT NULL DEFAULT false,
  allowed_ips   text[],                            -- null = any IP
  last_login_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS user_locations (
  user_id     int REFERENCES users(id) ON DELETE CASCADE,
  location_id int REFERENCES locations(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, location_id)
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id         bigserial PRIMARY KEY,
  user_id    int REFERENCES users(id),
  action     text NOT NULL,
  entity     text,
  entity_id  text,
  details    jsonb,
  ip         text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_logs_created ON activity_logs(created_at DESC);

-- ---------- catalogue ----------
CREATE TABLE IF NOT EXISTS categories (
  id          serial PRIMARY KEY,
  parent_id   int REFERENCES categories(id),
  slug        text UNIQUE NOT NULL,
  name        text NOT NULL,
  short_name  text,
  region      text,
  description text,
  photo       text,
  sort        int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS products (
  id              serial PRIMARY KEY,
  sku             text UNIQUE NOT NULL,
  barcode         text UNIQUE NOT NULL,
  name            text NOT NULL,
  category_id     int REFERENCES categories(id),
  subcategory_id  int REFERENCES categories(id),
  brand           text,
  fabric          text,
  technique       text,
  zari            text,
  pattern         text,
  design_type     text,
  occasion        text,
  color           text,
  blouse_piece    text,
  description     text,
  care            text,
  hsn_code        text NOT NULL DEFAULT '5007',
  gst_rate        numeric(5,2) NOT NULL DEFAULT 5,
  cost_price      numeric(12,2) NOT NULL DEFAULT 0,
  wholesale_price numeric(12,2) NOT NULL DEFAULT 0,
  mrp             numeric(12,2) NOT NULL,
  price           numeric(12,2) NOT NULL,         -- retail / offer price shown online
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'pending_approval', 'published', 'out_of_stock', 'archived')),
  tags            text[] NOT NULL DEFAULT '{}',
  meta            jsonb NOT NULL DEFAULT '{}',    -- storefront presentation: photo id, focus, colours, motif
  vendor_id       int REFERENCES vendors(id),     -- supplier, or marketplace seller
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_status ON products(status);
CREATE TABLE IF NOT EXISTS product_media (
  id         serial PRIMARY KEY,
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url        text NOT NULL,
  kind       text NOT NULL DEFAULT 'image' CHECK (kind IN ('image', 'video', '360')),
  label      text,
  sort       int NOT NULL DEFAULT 0
);

-- ---------- inventory ----------
CREATE TABLE IF NOT EXISTS stock (
  product_id    int REFERENCES products(id) ON DELETE CASCADE,
  location_id   int REFERENCES locations(id),
  qty           int NOT NULL DEFAULT 0 CHECK (qty >= 0),
  bin           text,
  reorder_level int NOT NULL DEFAULT 1,
  max_level     int NOT NULL DEFAULT 20,
  PRIMARY KEY (product_id, location_id)
);
CREATE TABLE IF NOT EXISTS stock_movements (
  id          bigserial PRIMARY KEY,
  product_id  int NOT NULL REFERENCES products(id),
  location_id int NOT NULL REFERENCES locations(id),
  qty_change  int NOT NULL,
  balance     int NOT NULL,
  type        text NOT NULL CHECK (type IN ('opening', 'purchase', 'sale', 'sale_return', 'damaged_return', 'vendor_return',
                                            'transfer_in', 'transfer_out', 'adjustment', 'b2b_supply')),
  ref_type    text,
  ref_id      text,
  note        text,
  user_id     int REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_product ON stock_movements(product_id, created_at DESC);
CREATE TABLE IF NOT EXISTS stock_transfers (
  id            serial PRIMARY KEY,
  no            text UNIQUE NOT NULL,
  from_location int NOT NULL REFERENCES locations(id),
  to_location   int NOT NULL REFERENCES locations(id),
  note          text,
  user_id       int REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS stock_transfer_items (
  transfer_id int REFERENCES stock_transfers(id) ON DELETE CASCADE,
  product_id  int REFERENCES products(id),
  qty         int NOT NULL CHECK (qty > 0)
);

-- ---------- purchasing ----------
CREATE TABLE IF NOT EXISTS purchase_requests (
  id         serial PRIMARY KEY,
  no         text UNIQUE NOT NULL,
  location_id int REFERENCES locations(id),
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ordered', 'cancelled')),
  items      jsonb NOT NULL DEFAULT '[]',          -- [{product_id, name, qty, note}]
  note       text,
  user_id    int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vendor_quotes (
  id          serial PRIMARY KEY,
  vendor_id   int NOT NULL REFERENCES vendors(id),
  request_id  int REFERENCES purchase_requests(id),
  ref         text,
  quote_date  date NOT NULL DEFAULT current_date,
  valid_until date,
  items       jsonb NOT NULL DEFAULT '[]',         -- [{product_id, name, qty, unit_cost}]
  total       numeric(12,2) NOT NULL DEFAULT 0,
  status      text NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'accepted', 'rejected')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_orders (
  id            serial PRIMARY KEY,
  no            text UNIQUE NOT NULL,
  vendor_id     int NOT NULL REFERENCES vendors(id),
  location_id   int NOT NULL REFERENCES locations(id),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'partial', 'received', 'cancelled')),
  order_date    date NOT NULL DEFAULT current_date,
  expected_date date,
  notes         text,
  subtotal      numeric(12,2) NOT NULL DEFAULT 0,
  tax           numeric(12,2) NOT NULL DEFAULT 0,
  total         numeric(12,2) NOT NULL DEFAULT 0,
  created_by    int REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_order_items (
  id           serial PRIMARY KEY,
  po_id        int NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id   int NOT NULL REFERENCES products(id),
  qty          int NOT NULL CHECK (qty > 0),
  received_qty int NOT NULL DEFAULT 0,
  unit_cost    numeric(12,2) NOT NULL,
  gst_rate     numeric(5,2) NOT NULL DEFAULT 5
);
CREATE TABLE IF NOT EXISTS goods_receipts (
  id            serial PRIMARY KEY,
  no            text UNIQUE NOT NULL,
  po_id         int REFERENCES purchase_orders(id),
  vendor_id     int NOT NULL REFERENCES vendors(id),
  location_id   int NOT NULL REFERENCES locations(id),
  received_date date NOT NULL DEFAULT current_date,
  notes         text,
  created_by    int REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS goods_receipt_items (
  grn_id      int NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  product_id  int NOT NULL REFERENCES products(id),
  qty         int NOT NULL CHECK (qty >= 0),
  damaged_qty int NOT NULL DEFAULT 0,
  unit_cost   numeric(12,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS purchase_bills (
  id             serial PRIMARY KEY,
  no             text UNIQUE NOT NULL,
  vendor_bill_no text,
  vendor_id      int NOT NULL REFERENCES vendors(id),
  po_id          int REFERENCES purchase_orders(id),
  grn_id         int REFERENCES goods_receipts(id),
  bill_date      date NOT NULL DEFAULT current_date,
  due_date       date,
  subtotal       numeric(12,2) NOT NULL DEFAULT 0,
  tax            numeric(12,2) NOT NULL DEFAULT 0,
  total          numeric(12,2) NOT NULL DEFAULT 0,
  paid           numeric(12,2) NOT NULL DEFAULT 0,
  status         text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vendor_payments (
  id        serial PRIMARY KEY,
  vendor_id int NOT NULL REFERENCES vendors(id),
  bill_id   int REFERENCES purchase_bills(id),
  amount    numeric(12,2) NOT NULL CHECK (amount > 0),
  mode      text NOT NULL CHECK (mode IN ('cash', 'upi', 'bank', 'cheque', 'card')),
  reference text,
  paid_on   date NOT NULL DEFAULT current_date,
  note      text,
  user_id   int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS vendor_returns (
  id          serial PRIMARY KEY,
  no          text UNIQUE NOT NULL,
  vendor_id   int NOT NULL REFERENCES vendors(id),
  location_id int NOT NULL REFERENCES locations(id),
  reason      text,
  items       jsonb NOT NULL DEFAULT '[]',          -- [{product_id, qty, unit_cost}]
  total       numeric(12,2) NOT NULL DEFAULT 0,
  user_id     int REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- customers (retail + B2B retailers) ----------
CREATE TABLE IF NOT EXISTS customers (
  id             serial PRIMARY KEY,
  type           text NOT NULL DEFAULT 'retail' CHECK (type IN ('retail', 'b2b')),
  name           text NOT NULL,
  phone          text UNIQUE NOT NULL,
  email          text,
  business_name  text,
  gstin          text,
  b2b_status     text NOT NULL DEFAULT 'none' CHECK (b2b_status IN ('none', 'pending', 'approved', 'rejected')),
  credit_limit   numeric(12,2) NOT NULL DEFAULT 0,
  loyalty_points int NOT NULL DEFAULT 0,
  store_credit   numeric(12,2) NOT NULL DEFAULT 0,
  tier           text NOT NULL DEFAULT 'Silk' CHECK (tier IN ('Silk', 'Gold', 'Heritage')),
  referral_code  text UNIQUE,
  referred_by    int REFERENCES customers(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS customer_addresses (
  id          serial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name        text NOT NULL,
  phone       text NOT NULL,
  line1       text NOT NULL,
  line2       text,
  city        text NOT NULL,
  state       text NOT NULL,
  pincode     text NOT NULL,
  is_default  boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS otp_codes (
  phone      text PRIMARY KEY,
  code_hash  text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS loyalty_ledger (
  id          bigserial PRIMARY KEY,
  customer_id int NOT NULL REFERENCES customers(id),
  points      int NOT NULL,
  reason      text NOT NULL,
  ref         text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wishlists (
  customer_id int REFERENCES customers(id) ON DELETE CASCADE,
  product_id  int REFERENCES products(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, product_id)
);

-- ---------- pricing & offers ----------
CREATE TABLE IF NOT EXISTS price_lists (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  type        text NOT NULL CHECK (type IN ('wholesale', 'festival', 'branch')),
  location_id int REFERENCES locations(id),
  starts_on   date,
  ends_on     date,
  active      boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS price_list_items (
  price_list_id int REFERENCES price_lists(id) ON DELETE CASCADE,
  product_id    int REFERENCES products(id) ON DELETE CASCADE,
  price         numeric(12,2) NOT NULL,
  PRIMARY KEY (price_list_id, product_id)
);
CREATE TABLE IF NOT EXISTS coupons (
  id              serial PRIMARY KEY,
  code            text UNIQUE NOT NULL,
  description     text,
  kind            text NOT NULL CHECK (kind IN ('percent', 'flat')),
  value           numeric(12,2) NOT NULL,
  max_discount    numeric(12,2),
  min_order       numeric(12,2) NOT NULL DEFAULT 0,
  first_order_only boolean NOT NULL DEFAULT false,
  referral        boolean NOT NULL DEFAULT false,
  starts_on       date,
  ends_on         date,
  usage_limit     int,
  used_count      int NOT NULL DEFAULT 0,
  active          boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS discounts (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  scope       text NOT NULL CHECK (scope IN ('product', 'category', 'cart')),
  product_id  int REFERENCES products(id),
  category_id int REFERENCES categories(id),
  kind        text NOT NULL CHECK (kind IN ('percent', 'flat')),
  value       numeric(12,2) NOT NULL,
  min_cart    numeric(12,2) NOT NULL DEFAULT 0,
  starts_on   date,
  ends_on     date,
  active      boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS gift_vouchers (
  id         serial PRIMARY KEY,
  code       text UNIQUE NOT NULL,
  amount     numeric(12,2) NOT NULL,
  balance    numeric(12,2) NOT NULL,
  expires_on date,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- orders, POS, invoices ----------
CREATE TABLE IF NOT EXISTS orders (
  id             serial PRIMARY KEY,
  no             text UNIQUE NOT NULL,
  channel        text NOT NULL CHECK (channel IN ('online', 'pos', 'b2b', 'exhibition')),
  customer_id    int REFERENCES customers(id),
  location_id    int NOT NULL REFERENCES locations(id),
  status         text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'packed', 'shipped', 'delivered', 'returned', 'cancelled')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'partial', 'paid', 'refunded')),
  payment_method text,
  subtotal       numeric(12,2) NOT NULL,       -- sum of line totals (GST inclusive)
  discount       numeric(12,2) NOT NULL DEFAULT 0,
  shipping       numeric(12,2) NOT NULL DEFAULT 0,
  cod_fee        numeric(12,2) NOT NULL DEFAULT 0,
  tax            numeric(12,2) NOT NULL DEFAULT 0,  -- GST included in total
  total          numeric(12,2) NOT NULL,
  paid           numeric(12,2) NOT NULL DEFAULT 0,
  coupon_code    text,
  ship_name      text,
  ship_phone     text,
  ship_line1     text,
  ship_line2     text,
  ship_city      text,
  ship_state     text,
  ship_pincode   text,
  ship_method    text,
  gstin          text,
  notes          text,
  created_by     int REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
CREATE TABLE IF NOT EXISTS order_items (
  id           serial PRIMARY KEY,
  order_id     int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id   int NOT NULL REFERENCES products(id),
  name         text NOT NULL,
  sku          text NOT NULL,
  hsn_code     text,
  qty          int NOT NULL CHECK (qty > 0),
  price        numeric(12,2) NOT NULL,         -- unit price incl. GST, after line discount
  mrp          numeric(12,2) NOT NULL,
  gst_rate     numeric(5,2) NOT NULL,
  tax          numeric(12,2) NOT NULL,
  total        numeric(12,2) NOT NULL,
  returned_qty int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS order_status_history (
  id         bigserial PRIMARY KEY,
  order_id   int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status     text NOT NULL,
  note       text,
  user_id    int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payments (
  id          bigserial PRIMARY KEY,
  order_id    int REFERENCES orders(id),
  customer_id int REFERENCES customers(id),
  amount      numeric(12,2) NOT NULL,
  mode        text NOT NULL CHECK (mode IN ('cash', 'upi', 'card', 'wallet', 'netbanking', 'cod', 'bank', 'store_credit', 'voucher', 'razorpay')),
  reference   text,
  status      text NOT NULL DEFAULT 'success' CHECK (status IN ('pending', 'success', 'failed', 'refunded')),
  user_id     int REFERENCES users(id),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices (
  id              serial PRIMARY KEY,
  no              text UNIQUE NOT NULL,
  order_id        int UNIQUE NOT NULL REFERENCES orders(id),
  invoice_date    date NOT NULL DEFAULT current_date,
  place_of_supply text NOT NULL,
  taxable         numeric(12,2) NOT NULL,
  cgst            numeric(12,2) NOT NULL DEFAULT 0,
  sgst            numeric(12,2) NOT NULL DEFAULT 0,
  igst            numeric(12,2) NOT NULL DEFAULT 0,
  total           numeric(12,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS quotations (
  id          serial PRIMARY KEY,
  no          text UNIQUE NOT NULL,
  customer_id int REFERENCES customers(id),
  items       jsonb NOT NULL DEFAULT '[]',     -- [{product_id, name, qty, price}]
  total       numeric(12,2) NOT NULL DEFAULT 0,
  valid_until date,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'converted', 'expired', 'cancelled')),
  order_id    int REFERENCES orders(id),
  user_id     int REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sales_returns (
  id          serial PRIMARY KEY,
  no          text UNIQUE NOT NULL,
  order_id    int NOT NULL REFERENCES orders(id),
  customer_id int REFERENCES customers(id),
  location_id int NOT NULL REFERENCES locations(id),
  condition   text NOT NULL CHECK (condition IN ('resellable', 'damaged')),
  reason      text,
  refund_mode text NOT NULL CHECK (refund_mode IN ('cash', 'upi', 'bank', 'store_credit', 'adjust_balance', 'original')),
  amount      numeric(12,2) NOT NULL,
  items       jsonb NOT NULL DEFAULT '[]',     -- [{order_item_id, product_id, qty, amount}]
  user_id     int REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- delivery ----------
CREATE TABLE IF NOT EXISTS shipping_zones (
  id               serial PRIMARY KEY,
  name             text NOT NULL,
  pincode_prefixes text[] NOT NULL DEFAULT '{}',   -- empty = rest of India
  standard_rate    numeric(12,2) NOT NULL,
  express_rate     numeric(12,2),
  free_above       numeric(12,2),
  eta_days         int NOT NULL DEFAULT 5,
  sort             int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS shipments (
  id           serial PRIMARY KEY,
  order_id     int NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  courier      text NOT NULL,
  awb          text,
  tracking_url text,
  status       text NOT NULL DEFAULT 'created',
  events       jsonb NOT NULL DEFAULT '[]',
  shipped_at   timestamptz,
  delivered_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------- notifications (outbox) ----------
CREATE TABLE IF NOT EXISTS notifications (
  id         bigserial PRIMARY KEY,
  channel    text NOT NULL CHECK (channel IN ('sms', 'email', 'whatsapp', 'push', 'admin')),
  recipient  text,
  event      text NOT NULL,
  message    text NOT NULL,
  payload    jsonb,
  status     text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed', 'logged')),
  error      text,
  read_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz
);

-- ---------- accounting ----------
CREATE TABLE IF NOT EXISTS ledger_entries (
  id          bigserial PRIMARY KEY,
  entry_date  date NOT NULL DEFAULT current_date,
  account     text NOT NULL,          -- sales, sales_returns, purchases, cash, bank, upi, card, receivable, payable,
                                      -- gst_output, gst_input, expenses, store_credit, commission, inventory
  debit       numeric(12,2) NOT NULL DEFAULT 0,
  credit      numeric(12,2) NOT NULL DEFAULT 0,
  party_type  text,                   -- customer / vendor
  party_id    int,
  ref_type    text,
  ref_id      text,
  narration   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_account_date ON ledger_entries(account, entry_date);
CREATE INDEX IF NOT EXISTS ledger_party ON ledger_entries(party_type, party_id);
CREATE TABLE IF NOT EXISTS expenses (
  id         serial PRIMARY KEY,
  spent_on   date NOT NULL DEFAULT current_date,
  category   text NOT NULL,
  amount     numeric(12,2) NOT NULL CHECK (amount > 0),
  mode       text NOT NULL,
  note       text,
  user_id    int REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bank_reconciliation (
  id          serial PRIMARY KEY,
  stmt_date   date NOT NULL,
  description text,
  amount      numeric(12,2) NOT NULL,
  ledger_id   bigint REFERENCES ledger_entries(id),
  matched     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- marketplace settlements ----------
CREATE TABLE IF NOT EXISTS seller_settlements (
  id          serial PRIMARY KEY,
  vendor_id   int NOT NULL REFERENCES vendors(id),
  period_from date NOT NULL,
  period_to   date NOT NULL,
  gross       numeric(12,2) NOT NULL,
  commission  numeric(12,2) NOT NULL,
  payout      numeric(12,2) NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_on     date,
  reference   text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

COMMIT;

-- =====================================================================
-- Couture storefront (couture/): slugs, collections, lookbook, editable
-- content, reviews, 3D models, refunds. Additive and safe to re-run.
-- =====================================================================
ALTER TABLE products ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS saree_length text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS occasions text[] NOT NULL DEFAULT '{}';
ALTER TABLE products ADD COLUMN IF NOT EXISTS variant_group text;       -- same value = colour variants of one design
ALTER TABLE products ADD COLUMN IF NOT EXISTS model_url text;           -- optional GLB of this exact saree
ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_title text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS seo_description text;

CREATE OR REPLACE FUNCTION product_slug() RETURNS trigger AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := trim(both '-' from regexp_replace(lower(NEW.name), '[^a-z0-9]+', '-', 'g')) || '-' || NEW.id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS product_slug ON products;
CREATE TRIGGER product_slug BEFORE INSERT OR UPDATE OF slug, name ON products FOR EACH ROW EXECUTE FUNCTION product_slug();
UPDATE products SET slug = NULL WHERE slug IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS products_category ON products(category_id) WHERE status IN ('published', 'out_of_stock');
CREATE INDEX IF NOT EXISTS products_variant ON products(variant_group) WHERE variant_group IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_media_product ON product_media(product_id, sort);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_product ON order_items(product_id);

CREATE TABLE IF NOT EXISTS collections (
  id          serial PRIMARY KEY,
  slug        text UNIQUE NOT NULL,
  title       text NOT NULL,
  description text,
  image       text,                                  -- URL, /uploads path or Unsplash photo id
  category_id int REFERENCES categories(id),         -- every saree of this category belongs automatically
  featured    boolean NOT NULL DEFAULT true,         -- shown on the homepage
  active      boolean NOT NULL DEFAULT true,
  sort        int NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS collection_products (
  collection_id int REFERENCES collections(id) ON DELETE CASCADE,
  product_id    int REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, product_id)
);
CREATE TABLE IF NOT EXISTS lookbook_entries (
  id              serial PRIMARY KEY,
  title           text NOT NULL,
  body            text,
  image           text NOT NULL,
  focus           text,
  layout          text NOT NULL DEFAULT 'full' CHECK (layout IN ('full', 'left', 'right')),
  collection_id   int REFERENCES collections(id) ON DELETE SET NULL,
  active          boolean NOT NULL DEFAULT true,
  sort            int NOT NULL DEFAULT 0
);
-- editable homepage copy, banners and social links; one row per block
CREATE TABLE IF NOT EXISTS site_content (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS reviews (
  id          serial PRIMARY KEY,
  product_id  int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id int NOT NULL REFERENCES customers(id),
  order_id    int NOT NULL REFERENCES orders(id),    -- only delivered purchases can be reviewed
  rating      int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title       text,
  body        text NOT NULL,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, customer_id)
);
CREATE TABLE IF NOT EXISTS refunds (
  id           serial PRIMARY KEY,
  order_id     int NOT NULL REFERENCES orders(id),
  amount       numeric(12,2) NOT NULL CHECK (amount > 0),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed')),
  reference    text,
  reason       text,
  user_id      int REFERENCES users(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS gateway_order_id text;      -- Razorpay order this order must be paid with

INSERT INTO permissions(code, module, description) SELECT 'site.write', 'Website', 'Homepage content, collections, lookbook and reviews'
  WHERE EXISTS (SELECT 1 FROM permissions) ON CONFLICT DO NOTHING;
INSERT INTO role_permissions(role_id, perm_code) SELECT r.id, 'site.write' FROM roles r
  WHERE r.name = 'Store Manager' AND EXISTS (SELECT 1 FROM permissions WHERE code = 'site.write') ON CONFLICT DO NOTHING;
