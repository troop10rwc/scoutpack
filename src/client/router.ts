import { useEffect, useState } from "react";

// Hash-based router. Routes:
//   #/                  dashboard
//   #/closet            closet for active scout
//   #/wishlist          wishlist for active scout
//   #/event/:eventId    packing list for an event
//   #/templates         leader-only template editor
//   #/recommended       leader-only recommended-gear catalog editor
//   #/roster            leader-only roster / role editor
//   #/patrol-gear       patrol's shared kit (scout: own patrol; leader: any)
//   #/kit-inventory     leader-only kit catalog (brand/SKU/vendor)
//   #/quartermaster     leader-only cross-patrol kit rollup

export type Route =
  | { kind: "dashboard" }
  | { kind: "closet" }
  | { kind: "wishlist" }
  | { kind: "event"; eventId: string }
  | { kind: "templates" }
  | { kind: "recommended" }
  | { kind: "roster" }
  | { kind: "patrol_gear" }
  | { kind: "kit_inventory" }
  | { kind: "quartermaster" };

function parse(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/";
  if (path === "/" || path === "") return { kind: "dashboard" };
  if (path === "/closet") return { kind: "closet" };
  if (path === "/wishlist") return { kind: "wishlist" };
  if (path === "/templates") return { kind: "templates" };
  if (path === "/recommended") return { kind: "recommended" };
  if (path === "/roster") return { kind: "roster" };
  if (path === "/patrol-gear") return { kind: "patrol_gear" };
  if (path === "/kit-inventory") return { kind: "kit_inventory" };
  if (path === "/quartermaster") return { kind: "quartermaster" };
  const m = /^\/event\/([^/]+)/.exec(path);
  if (m) return { kind: "event", eventId: decodeURIComponent(m[1]) };
  return { kind: "dashboard" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parse(window.location.hash));
  useEffect(() => {
    const handler = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);
  return route;
}

export function navigate(path: string) {
  window.location.hash = path;
}
