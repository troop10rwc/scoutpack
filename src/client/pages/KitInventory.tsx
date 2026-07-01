import { useEffect, useState } from "react";
import {
  Button,
  DataTable,
  EmptyState,
  Field,
  Toolbar,
  ToolbarSpacer,
  statusCell,
  type Column,
} from "@troop10rwc/ui";
import { api, type KitItemInput } from "../api.ts";
import { usePageChrome } from "../chrome.tsx";
import type { KitItem } from "../../shared/types.ts";

// Leader-only catalog of troop-owned kit (stoves, tents, first-aid kits,
// consumables like soap). This is the reorder reference: brand/SKU/vendor let
// a leader replace a damaged or depleted item from the right source. Stock
// levels per patrol live on the Patrol Gear page, not here.
const yesNo = [
  { value: "1", label: "Yes" },
  { value: "0", label: "No" },
];

export function KitInventory() {
  const [items, setItems] = useState<KitItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("");

  usePageChrome(
    { title: "Kit Inventory", subtitle: `${items?.length ?? 0} items` },
    [items?.length],
  );

  useEffect(() => {
    api.listKitItems()
      .then(setItems)
      .catch((e: Error) => setErr(e.message));
  }, []);

  async function commit(itemId: string, col: string, value: string | number) {
    setErr(null);
    const patch: Partial<KitItemInput> =
      col === "is_consumable" ? { is_consumable: Number(value) !== 0 } : { [col]: String(value) };
    try {
      const updated = await api.updateKitItem(itemId, patch);
      setItems((curr) => (curr ?? []).map((i) => (i.id === itemId ? updated : i)));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function addItem() {
    if (!newName.trim() || !newCategory.trim()) {
      setErr("Name and category are required.");
      return;
    }
    setErr(null);
    try {
      const item = await api.createKitItem({ name: newName.trim(), category: newCategory.trim() });
      setItems((curr) => [...(curr ?? []), item]);
      setNewName("");
      setNewCategory("");
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function removeItem(itemId: string) {
    setErr(null);
    try {
      await api.deleteKitItem(itemId);
      setItems((curr) => (curr ?? []).filter((i) => i.id !== itemId));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (err && !items) return <EmptyState>{err}</EmptyState>;
  if (!items) return <EmptyState>Loading…</EmptyState>;

  const columns: Column<KitItem>[] = [
    { key: "name", header: "Name", editor: "text", value: (i) => i.name,
      render: (i) => i.name || <span className="t10-sub">unnamed</span> },
    { key: "category", header: "Category", editor: "text", value: (i) => i.category },
    { key: "brand", header: "Brand", editor: "text", value: (i) => i.brand ?? "" },
    { key: "sku", header: "SKU", editor: "text", value: (i) => i.sku ?? "" },
    { key: "vendor", header: "Vendor", editor: "text", value: (i) => i.vendor ?? "" },
    { key: "reorder_url", header: "Reorder link", editor: "text", value: (i) => i.reorder_url ?? "",
      render: (i) =>
        i.reorder_url ? (
          <a href={i.reorder_url} target="_blank" rel="noreferrer">Reorder</a>
        ) : (
          <span className="t10-sub">—</span>
        ) },
    { key: "is_consumable", header: "Consumable", editor: "select",
      value: (i) => String(i.is_consumable), options: yesNo,
      render: (i) => (i.is_consumable ? statusCell("Consumable", "neutral") : <span className="t10-sub">—</span>) },
    { key: "delete", header: "", render: (i) => (
        <Button size="sm" variant="danger" onClick={() => removeItem(i.id)}>Remove</Button>
      ) },
  ];

  return (
    <div className="sp-page">
      <p className="t10-sub sp-hint">
        Troop-owned gear tracked here, separate from each scout's personal
        closet. Set brand/SKU/vendor so a damaged or depleted item can be
        reordered from the right source. Per-patrol stock and condition are
        set on the Patrol Gear page.
      </p>

      <Toolbar>
        <Field label="Name">
          <input
            placeholder="e.g. Coleman propane stove"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
        </Field>
        <Field label="Category">
          <input
            placeholder="e.g. cooking"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
          />
        </Field>
        <ToolbarSpacer />
        <Button variant="primary" onClick={addItem}>Add item</Button>
      </Toolbar>

      {err && <p className="sp-error">{err}</p>}

      <DataTable
        rows={items}
        rowKey={(i) => i.id}
        canEdit
        onCellCommit={commit}
        columns={columns}
        emptyLabel="No kit items yet — add one above."
        footer={<DataTable.Stat label="Items" value={items.length} />}
      />
    </div>
  );
}
