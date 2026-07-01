-- Troop-owned kit inventory: a catalog of trackable shared gear (stoves,
-- tents, etc.) with brand/SKU/vendor reorder info, and per-patrol stock/
-- condition. Patrol identity is NOT a local table — it's the free-text
-- `youth_members.patrol` value from the external, read-only ROSTER db;
-- D1 has no cross-DB joins, so patrol is joined in application code
-- (src/worker/rosterdb.ts::listKnownPatrols).

PRAGMA foreign_keys = ON;

CREATE TABLE kit_items (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  description   TEXT,
  brand         TEXT,
  sku           TEXT,
  vendor        TEXT,
  reorder_url   TEXT,
  category      TEXT NOT NULL,              -- e.g. cooking, shelter, consumable
  is_consumable INTEGER NOT NULL DEFAULT 0,
  match_key     TEXT NOT NULL,              -- slug(name); dedup/autocomplete, mirrors closet_items
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_kit_items_category ON kit_items(category);

CREATE TABLE patrol_kit_stock (
  id           TEXT PRIMARY KEY,
  patrol       TEXT NOT NULL,               -- free-text patrol name, matches ROSTER's youth_members.patrol
  kit_item_id  TEXT NOT NULL REFERENCES kit_items(id) ON DELETE CASCADE,
  quantity     INTEGER NOT NULL DEFAULT 0,
  condition    TEXT NOT NULL DEFAULT 'ok' CHECK (condition IN ('ok', 'damaged', 'missing')),
  notes        TEXT,
  updated_by   TEXT NOT NULL,
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(patrol, kit_item_id)
);
CREATE INDEX idx_patrol_kit_stock_patrol ON patrol_kit_stock(patrol);
