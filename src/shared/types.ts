import type { EventType } from "./constants.ts";
// Foundational role types come from the shared kit so every troop10rwc app
// agrees on Role / Position / LEADER_POSITIONS. The kit's Identity is the raw
// verified Access subject ({email, name}); scoutpack's User layers the
// resolved role + roster/override context on top.
import {
  LEADER_POSITIONS as KIT_LEADER_POSITIONS,
  type Identity as KitIdentity,
  type Position,
  type Role,
} from "@troop10rwc/shared";

export type { Role, Position };
export const LEADER_POSITIONS = KIT_LEADER_POSITIONS;

// Role resolution has three layers, highest precedence first:
//   1. An explicit OVERRIDE in scoutpack's member_roles table (Position above).
//   2. The member's POSITIONS in the external roster DB (BSA titles), matched
//      by email. Holding any LEADER_ROSTER_POSITION confers leader.
//   3. The Cloudflare Access LEADER_GROUP claim (bootstrap fallback).
// See src/worker/roster.ts (resolution) and src/worker/rosterdb.ts (roster DB).

// Display-ordered Position values, including `scout` as the force-revoke value.
// The kit's LEADER_POSITIONS covers the five leadership values; appending
// `scout` keeps the UI's option order stable.
export const POSITIONS = [...LEADER_POSITIONS, "scout"] as const satisfies readonly Position[];

export const POSITION_LABELS: Record<Position, string> = {
  scoutmaster: "Scoutmaster",
  assistant_scoutmaster: "Assistant Scoutmaster",
  crew_advisor: "Crew Advisor",
  assistant_crew_advisor: "Assistant Crew Advisor",
  senior_patrol_leader: "Senior Patrol Leader",
  scout: "Scout",
};

// BSA position titles (as stored in roster-db's `positions` JSON arrays) that
// confer leader access. Matched case-insensitively. Troop Admin is included as
// it designates elevated app administration.
export const LEADER_ROSTER_POSITIONS = [
  "Scoutmaster",
  "Assistant Scoutmaster",
  "Crew Advisor",
  "Assistant Crew Advisor",
  "Senior Patrol Leader",
  "Troop Admin",
] as const;

// The resolved app-level user: the kit's Identity (verified Access subject —
// email + name) extended with the effective role and the inputs that produced
// it (manual override + roster-derived positions). This is what `c.var.user`
// carries and what handlers reason about.
export interface User extends KitIdentity {
  role: Role;
  // Manual override from member_roles, if any (null => no override row).
  override: Position | null;
  // Raw BSA titles from the roster DB for this member (empty if not on roster).
  rosterPositions: string[];
  // Patrol name from roster-db (youth_members.patrol), null for adults/unassigned.
  // Read-only here — patrol is edited in the separate roster app, not scoutpack.
  patrol: string | null;
}

// A row in the roster-management UI: one known member, their roster-derived
// positions, and any manual override.
export interface RosterMember {
  email: string;
  name: string;                // full name from roster-db ("" if not on roster)
  override: Position | null;   // explicit member_roles override (null => none)
  rosterPositions: string[];   // BSA titles from roster-db
  patrol: string | null;       // roster-db patrol, read-only display
  role: Role;                  // effective capability after all layers
  updated_by: string | null;
  updated_at: string | null;
}

export interface Scout {
  id: string;
  account_id: string;
  display_name: string;
  created_at: string;
}

export interface Me {
  email: string;
  name: string;
  role: Role;
  override: Position | null;
  rosterPositions: string[];
  patrol: string | null;
  scouts: Scout[];
}

export interface ClosetItem {
  id: string;
  scout_id: string;
  name: string;
  description: string | null;
  brand: string | null;
  category: string;
  weight_grams: number | null;
  quantity: number;
  is_worn: 0 | 1;
  is_consumable: 0 | 1;
  is_favorite: 0 | 1;
  link_url: string | null;
  image_key: string | null; // R2 object key for the item photo, if any
  sort_order: number;
  match_key: string;
  created_at: string;
  updated_at: string;
}

// A single row parsed from an external (LighterPack) CSV, ready to preview
// before importing into the closet. `duplicate` is true when an item with the
// same match_key already exists in the closet or appeared earlier in the CSV.
export interface ImportPreviewItem {
  name: string;
  category: string;
  description: string | null;
  weight_grams: number | null;
  quantity: number;
  is_worn: boolean;
  is_consumable: boolean;
  match_key: string;
  duplicate: boolean;
}

// ---------- recommended gear (leader-curated catalog) ----------

// A "set" is one gear need (e.g. "Backpacking sleeping bag") that groups 1-3
// product picks. `is_active` soft-archives without breaking template/packing
// references to its id. Template lines link to a set; the scout picks one of its
// products. A 1-pick set behaves like the old single-product recommendation.
export interface RecommendationSet {
  id: string;
  name: string;
  category: string;
  description: string | null; // "how to choose" guidance
  match_key: string;
  is_active: 0 | 1;
  sort_order: number;
  updated_by: string;
  updated_at: string;
  created_at: string;
}

// One product "pick" inside a set. `pick_label` is the "best for" tag (Budget /
// Most durable / Lightweight); `rationale` is the one-line why.
export interface RecommendedGear {
  id: string;
  set_id: string | null;
  name: string;
  category: string;
  description: string | null;
  brand: string | null;
  weight_grams: number | null;
  pick_label: string | null;
  rationale: string | null;
  match_key: string;
  is_active: 0 | 1;
  sort_order: number;
  updated_by: string;
  updated_at: string;
  created_at: string;
}

// One "where to buy" option for a recommended item. `price_cents` is null when
// unknown; UI formats it as dollars.
export interface RecommendedGearOption {
  id: string;
  gear_id: string;
  vendor: string;
  price_cents: number | null;
  url: string | null;
  note: string | null;
  sort_order: number;
}

// One pick (product) with its buy options — the shape the UI works with.
export interface RecommendedGearBundle {
  gear: RecommendedGear;
  options: RecommendedGearOption[];
}

// A set plus its product picks (each pick carries its own buy options). This is
// what a template line / packing row resolves to, and what the catalog editor
// edits as a unit.
export interface RecommendationSetBundle {
  set: RecommendationSet;
  picks: RecommendedGearBundle[];
}

// One scout's wishlist row: a snapshot of the chosen gear (so it survives the
// catalog being archived/edited) plus the live `gear_id` reference and the
// current buy options resolved through it (empty if the catalog row is gone).
export interface WishlistItem {
  id: string;
  scout_id: string;
  gear_id: string | null;
  name: string;
  category: string;
  description: string | null;
  brand: string | null;
  weight_grams: number | null;
  pick_label: string | null;
  match_key: string;
  note: string | null;
  created_at: string;
  options: RecommendedGearOption[];
}

export interface Template {
  id: string;
  event_type: EventType;
  name: string;
  is_active: 0 | 1;
  updated_by: string;
  updated_at: string;
}

export interface TemplateItem {
  id: string;
  template_id: string;
  name: string;
  description: string | null;
  category: string;
  default_qty: number;
  is_worn: 0 | 1;
  is_consumable: 0 | 1;
  match_key: string;
  // Explicit leader link to a recommendation set (the "suggested products" for
  // this generic line — the scout picks one), or null.
  recommendation_set_id: string | null;
  sort_order: number;
}

export interface TemplateBundle {
  template: Template;
  items: TemplateItem[];
}

export interface PackingList {
  id: string;
  scout_id: string;
  event_id: string;
  template_id: string | null;
  created_at: string;
}

export interface PackingListItem {
  id: string;
  packing_list_id: string;
  name: string;
  description: string | null;
  category: string;
  quantity: number;
  is_worn: 0 | 1;
  is_consumable: 0 | 1;
  match_key: string;
  closet_item_id: string | null;
  // Recommendation set suggestion cloned from the template item, or null.
  recommendation_set_id: string | null;
  packed: 0 | 1;
  sort_order: number;
}

// A packing-list item enriched with its resolved closet ownership — the shape
// the UI works with (and what the add/update endpoints return). For a "missing"
// row, `recommendation` carries the suggested set (its product picks + buy links).
export type PackingItemView = PackingListItem & {
  owned: boolean;
  closet_item: ClosetItem | null;
  recommendation: RecommendationSetBundle | null;
};

export interface PackingListBundle {
  list: PackingList;
  event: TroopEvent;
  items: PackingItemView[];
}

export interface TroopEvent {
  id: string;
  name: string;
  start_at: string;
  end_at: string | null;
  event_type: EventType;
}

// Richer payload returned to leaders for the "tag events" workflow. Includes
// untyped events (those whose calendar type is `day`/`overnight`/etc. and
// for which neither a leader override nor the summary heuristic produced a
// gear type) so leaders can promote them.
export interface LeaderEventRow {
  id: string;
  name: string;
  start_at: string;
  end_at: string | null;
  calendar_type: string;            // raw value from calendar-db
  gear_type: EventType | null;      // effective: override > heuristic > null
  override_set: boolean;            // true when leader explicitly tagged
}

// ---------- kit inventory (troop/patrol-owned gear) ----------

// A trackable, reorderable catalog item (stove, tent, first-aid kit, soap, …).
// Not scout-owned — see ClosetItem for that. `patrol` in PatrolKitStock below
// is free text matching roster-db's youth_members.patrol; there is no local
// patrols table.
export interface KitItem {
  id: string;
  name: string;
  description: string | null;
  brand: string | null;
  sku: string | null;
  vendor: string | null;
  reorder_url: string | null;
  category: string;
  is_consumable: 0 | 1;
  match_key: string;
  created_at: string;
  updated_at: string;
}

export type KitCondition = "ok" | "damaged" | "missing";

export interface PatrolKitStock {
  id: string;
  patrol: string;
  kit_item_id: string;
  quantity: number;
  condition: KitCondition;
  notes: string | null;
  updated_by: string;
  updated_at: string;
}

// One row per patrol x kit item (an item with no stock row reads as quantity
// 0 / condition "missing", so shortfalls are visible without every patrol
// having to be pre-provisioned). The shape both the Patrol Gear page and the
// Quartermaster rollup consume.
export interface KitStatusRow {
  patrol: string;
  kit_item: KitItem;
  quantity: number;
  condition: KitCondition;
  notes: string | null;
  updated_by: string | null;
  updated_at: string | null;
}

export interface UpcomingEvent extends TroopEvent {
  // Per requested scout: has a packing list yet? Stats if so.
  packing: {
    list_id: string;
    total: number;
    owned: number;
    packed: number;
  } | null;
}

/** One scout with gear still to pack for their next event. Returned by the
 *  read-only service-binding RPC `getGearToPackForMember` (consumed by the
 *  dashboard's "What's Next" card). */
export interface GearToPack {
  scoutName: string;
  eventTitle: string;
  remaining: number; // unpacked items on the next event's list (total - packed)
  total: number; // total items on that list
}
