import { useEffect, useState } from "react";
import {
  DataTable,
  EmptyState,
  Field,
  Toolbar,
  statusCell,
  type Column,
} from "@troop10rwc/ui";
import { api } from "../api.ts";
import { usePageChrome } from "../chrome.tsx";
import type { KitCondition, KitStatusRow } from "../../shared/types.ts";

const CONDITION_OPTIONS: { value: KitCondition; label: string; tone: "ok" | "warn" | "alert" }[] = [
  { value: "ok", label: "OK", tone: "ok" },
  { value: "damaged", label: "Damaged", tone: "warn" },
  { value: "missing", label: "Missing", tone: "alert" },
];

function conditionCell(condition: KitCondition) {
  const opt = CONDITION_OPTIONS.find((o) => o.value === condition);
  return statusCell(opt?.label ?? condition, opt?.tone ?? "neutral");
}

// Leaders/ASMs can view and edit any patrol's shared kit; a scout sees their
// own patrol, read-only. Patrol identity is free text from roster-db — there's
// no local patrol table, so the selector is populated from /patrols.
export function PatrolGear({ isLeader, ownPatrol }: { isLeader: boolean; ownPatrol: string | null }) {
  const [patrols, setPatrols] = useState<string[]>([]);
  const [patrol, setPatrol] = useState<string | null>(null);
  const [rows, setRows] = useState<KitStatusRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (isLeader) {
      api.listPatrols()
        .then((list) => {
          setPatrols(list);
          if (!patrol && list.length) setPatrol(list[0]);
        })
        .catch((e: Error) => setErr(e.message));
    } else {
      setPatrol(ownPatrol);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLeader, ownPatrol]);

  usePageChrome(
    { title: "Patrol Gear", subtitle: patrol ? `${patrol} · ${rows?.length ?? 0} items` : undefined },
    [patrol, rows?.length],
  );

  useEffect(() => {
    if (!patrol) {
      setRows(null);
      return;
    }
    setRows(null);
    api.patrolKitStatus(patrol)
      .then(setRows)
      .catch((e: Error) => setErr(e.message));
  }, [patrol]);

  async function commit(itemId: string, col: string, value: string | number) {
    if (!patrol) return;
    setErr(null);
    const current = (rows ?? []).find((r) => r.kit_item.id === itemId);
    if (!current) return;
    const patch =
      col === "quantity"
        ? { quantity: Number(value) || 0, condition: current.condition, notes: current.notes }
        : col === "condition"
          ? { quantity: current.quantity, condition: String(value) as KitCondition, notes: current.notes }
          : { quantity: current.quantity, condition: current.condition, notes: String(value) || null };
    try {
      const updated = await api.setPatrolKitStock(patrol, itemId, patch);
      setRows((curr) => (curr ?? []).map((r) => (r.kit_item.id === itemId ? updated : r)));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (!isLeader && !ownPatrol) {
    return <EmptyState>You're not assigned to a patrol yet.</EmptyState>;
  }
  if (err && !rows) return <EmptyState>{err}</EmptyState>;

  const columns: Column<KitStatusRow>[] = [
    { key: "name", header: "Item", render: (r) => r.kit_item.name },
    { key: "category", header: "Category", render: (r) => r.kit_item.category },
    { key: "quantity", header: "Qty", align: "right", editor: isLeader ? "number" : undefined,
      value: (r) => r.quantity, render: (r) => <span className="t10-num">{r.quantity}</span> },
    { key: "condition", header: "Condition", editor: isLeader ? "select" : undefined,
      value: (r) => r.condition,
      options: CONDITION_OPTIONS.map((o) => ({ value: o.value, label: o.label, tone: o.tone })),
      render: (r) => conditionCell(r.condition) },
    { key: "notes", header: "Notes", editor: isLeader ? "text" : undefined,
      value: (r) => r.notes ?? "", render: (r) => r.notes || <span className="t10-sub">—</span> },
  ];

  return (
    <div className="sp-page">
      {isLeader && (
        <Toolbar>
          <Field label="Patrol">
            <select value={patrol ?? ""} onChange={(e) => setPatrol(e.target.value || null)}>
              {patrols.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </Field>
        </Toolbar>
      )}

      {err && <p className="sp-error">{err}</p>}

      {!rows ? (
        <EmptyState>Loading…</EmptyState>
      ) : (
        <DataTable
          rows={rows}
          rowKey={(r) => r.kit_item.id}
          canEdit={isLeader}
          onCellCommit={commit}
          columns={columns}
          emptyLabel="No kit items in the catalog yet."
          footer={<DataTable.Stat label="Items" value={rows.length} />}
        />
      )}
    </div>
  );
}
