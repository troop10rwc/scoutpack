import type { KitCondition, KitItem, KitStatusRow, PatrolKitStock } from "../shared/types.ts";
import { matchKey } from "../shared/slug.ts";
import { listKnownPatrols } from "./rosterdb.ts";

// ---------- kit catalog ----------

export interface KitItemInput {
  name: string;
  description?: string | null;
  brand?: string | null;
  sku?: string | null;
  vendor?: string | null;
  reorder_url?: string | null;
  category: string;
  is_consumable?: boolean;
}

export async function listKitItems(db: D1Database): Promise<KitItem[]> {
  const { results } = await db
    .prepare(`SELECT * FROM kit_items ORDER BY category, name`)
    .all<KitItem>();
  return results ?? [];
}

export async function createKitItem(db: D1Database, input: KitItemInput): Promise<KitItem> {
  const id = crypto.randomUUID();
  const key = matchKey(input.name);
  await db
    .prepare(
      `INSERT INTO kit_items (id, name, description, brand, sku, vendor, reorder_url,
                              category, is_consumable, match_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      input.name,
      input.description ?? null,
      input.brand ?? null,
      input.sku ?? null,
      input.vendor ?? null,
      input.reorder_url ?? null,
      input.category,
      input.is_consumable ? 1 : 0,
      key,
    )
    .run();
  const row = await db.prepare(`SELECT * FROM kit_items WHERE id = ?`).bind(id).first<KitItem>();
  if (!row) throw new Error("failed to create kit item");
  return row;
}

export async function updateKitItem(
  db: D1Database,
  itemId: string,
  input: Partial<KitItemInput>,
): Promise<KitItem | null> {
  const row = await db.prepare(`SELECT * FROM kit_items WHERE id = ?`).bind(itemId).first<KitItem>();
  if (!row) return null;
  const merged: KitItem = {
    ...row,
    name: input.name ?? row.name,
    description: input.description !== undefined ? input.description : row.description,
    brand: input.brand !== undefined ? input.brand : row.brand,
    sku: input.sku !== undefined ? input.sku : row.sku,
    vendor: input.vendor !== undefined ? input.vendor : row.vendor,
    reorder_url: input.reorder_url !== undefined ? input.reorder_url : row.reorder_url,
    category: input.category ?? row.category,
    is_consumable:
      input.is_consumable !== undefined ? (input.is_consumable ? 1 : 0) : row.is_consumable,
  };
  const newKey = matchKey(merged.name);
  await db
    .prepare(
      `UPDATE kit_items
          SET name=?, description=?, brand=?, sku=?, vendor=?, reorder_url=?, category=?,
              is_consumable=?, match_key=?, updated_at=datetime('now')
        WHERE id=?`,
    )
    .bind(
      merged.name,
      merged.description,
      merged.brand,
      merged.sku,
      merged.vendor,
      merged.reorder_url,
      merged.category,
      merged.is_consumable,
      newKey,
      itemId,
    )
    .run();
  return { ...merged, match_key: newKey };
}

export async function deleteKitItem(db: D1Database, itemId: string): Promise<boolean> {
  const res = await db.prepare(`DELETE FROM kit_items WHERE id = ?`).bind(itemId).run();
  return (res.meta.changes ?? 0) > 0;
}

// ---------- per-patrol stock ----------

export interface PatrolKitStockInput {
  quantity?: number;
  condition?: KitCondition;
  notes?: string | null;
}

export async function listPatrolStock(db: D1Database, patrol: string): Promise<PatrolKitStock[]> {
  const { results } = await db
    .prepare(`SELECT * FROM patrol_kit_stock WHERE patrol = ?`)
    .bind(patrol)
    .all<PatrolKitStock>();
  return results ?? [];
}

// Upsert a patrol's stock/condition for one kit item. Returns the enriched
// status row (same shape as listPatrolKitStatus) so the client can drop the
// result straight into its table without a refetch. Null if the kit item
// doesn't exist.
export async function setPatrolStock(
  db: D1Database,
  patrol: string,
  kitItemId: string,
  input: PatrolKitStockInput,
  editorEmail: string,
): Promise<KitStatusRow | null> {
  const item = await db
    .prepare(`SELECT * FROM kit_items WHERE id = ?`)
    .bind(kitItemId)
    .first<KitItem>();
  if (!item) return null;
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO patrol_kit_stock (id, patrol, kit_item_id, quantity, condition, notes, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(patrol, kit_item_id) DO UPDATE SET
         quantity = excluded.quantity,
         condition = excluded.condition,
         notes = excluded.notes,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      patrol,
      kitItemId,
      input.quantity ?? 0,
      input.condition ?? "ok",
      input.notes ?? null,
      editorEmail,
    )
    .run();
  const row = await db
    .prepare(`SELECT * FROM patrol_kit_stock WHERE patrol = ? AND kit_item_id = ?`)
    .bind(patrol, kitItemId)
    .first<PatrolKitStock>();
  if (!row) throw new Error("failed to set patrol stock");
  return {
    patrol,
    kit_item: item,
    quantity: row.quantity,
    condition: row.condition,
    notes: row.notes,
    updated_by: row.updated_by,
    updated_at: row.updated_at,
  };
}

// Every kit item's status for one patrol. Powers the Patrol Gear page for
// both the leader editor and the scout's read-only view.
export async function listPatrolKitStatus(db: D1Database, patrol: string): Promise<KitStatusRow[]> {
  const [items, stock] = await Promise.all([listKitItems(db), listPatrolStock(db, patrol)]);
  const stockByItem = new Map(stock.map((s) => [s.kit_item_id, s]));
  return items.map((item) => {
    const s = stockByItem.get(item.id);
    return {
      patrol,
      kit_item: item,
      quantity: s?.quantity ?? 0,
      condition: s?.condition ?? "missing",
      notes: s?.notes ?? null,
      updated_by: s?.updated_by ?? null,
      updated_at: s?.updated_at ?? null,
    };
  });
}

// Every patrol x kit item, for the quartermaster cross-patrol rollup. Patrol
// identity comes from roster-db's known patrols plus any patrol that already
// has stock provisioned (covers a patrol being set up before members join).
export async function listKitStatus(db: D1Database, roster: D1Database): Promise<KitStatusRow[]> {
  const [rosterPatrols, { results: stockRows }] = await Promise.all([
    listKnownPatrols(roster),
    db.prepare(`SELECT DISTINCT patrol FROM patrol_kit_stock`).all<{ patrol: string }>(),
  ]);
  const patrols = [...new Set([...rosterPatrols, ...(stockRows ?? []).map((r) => r.patrol)])].sort();
  const rows = await Promise.all(patrols.map((patrol) => listPatrolKitStatus(db, patrol)));
  return rows.flat();
}
