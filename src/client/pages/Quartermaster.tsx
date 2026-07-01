import { useEffect, useMemo, useState } from "react";
import { DataTable, EmptyState, statusCell, type Column } from "@troop10rwc/ui";
import { api } from "../api.ts";
import { usePageChrome } from "../chrome.tsx";
import type { KitCondition, KitStatusRow } from "../../shared/types.ts";

const CONDITION_LABEL: Record<KitCondition, string> = {
  ok: "OK",
  damaged: "Damaged",
  missing: "Missing",
};
const CONDITION_TONE: Record<KitCondition, "ok" | "warn" | "alert"> = {
  ok: "ok",
  damaged: "warn",
  missing: "alert",
};

// Cross-patrol rollup: every patrol x every catalog kit item, sorted so
// shortfalls (damaged/missing) surface first. Read-only — edits happen on the
// Patrol Gear page, scoped to one patrol at a time.
export function Quartermaster() {
  const [rows, setRows] = useState<KitStatusRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.quartermasterKitStatus()
      .then(setRows)
      .catch((e: Error) => setErr(e.message));
  }, []);

  const shortfalls = useMemo(
    () => (rows ?? []).filter((r) => r.condition !== "ok").length,
    [rows],
  );

  usePageChrome(
    { title: "Quartermaster", subtitle: rows ? `${rows.length} rows · ${shortfalls} need attention` : undefined },
    [rows?.length, shortfalls],
  );

  if (err && !rows) return <EmptyState>{err}</EmptyState>;
  if (!rows) return <EmptyState>Loading…</EmptyState>;

  // Shortfalls first (damaged/missing before ok), then by patrol, then item name.
  const sorted = [...rows].sort((a, b) => {
    const severity = (r: KitStatusRow) => (r.condition === "ok" ? 1 : 0);
    return (
      severity(a) - severity(b) ||
      a.patrol.localeCompare(b.patrol) ||
      a.kit_item.name.localeCompare(b.kit_item.name)
    );
  });

  const columns: Column<KitStatusRow>[] = [
    { key: "patrol", header: "Patrol", render: (r) => r.patrol },
    { key: "name", header: "Item", render: (r) => r.kit_item.name },
    { key: "category", header: "Category", render: (r) => r.kit_item.category },
    { key: "quantity", header: "Qty", align: "right",
      render: (r) => <span className="t10-num">{r.quantity}</span> },
    { key: "condition", header: "Condition",
      render: (r) => statusCell(CONDITION_LABEL[r.condition], CONDITION_TONE[r.condition]) },
    { key: "notes", header: "Notes", render: (r) => r.notes || <span className="t10-sub">—</span> },
  ];

  return (
    <div className="sp-page">
      <p className="t10-sub sp-hint">
        Every patrol's shared kit at a glance. Damaged and missing items sort
        first — fix stock levels on that patrol's Patrol Gear page.
      </p>

      <DataTable
        rows={sorted}
        rowKey={(r) => `${r.patrol}:${r.kit_item.id}`}
        columns={columns}
        emptyLabel="No patrols or kit items yet."
        footer={
          <>
            <DataTable.Stat label="Rows" value={rows.length} />
            <DataTable.Stat label="Needs attention" value={shortfalls} alert={shortfalls > 0} />
          </>
        }
      />
    </div>
  );
}
