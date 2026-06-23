// The app is mounted under this path on troop10rwc.org (same-origin tab).
// Everything — assets, API, auth, cookies — lives beneath it.
export const BASE_PATH = "/manage/gearlist";

// The shared identity service (login/logout + session issuer). On production
// the client redirects here for sign-in/out; mirrors the Worker's AUTH_ORIGIN
// var. Preview hosts (*.workers.dev) use Cloudflare Access instead.
export const AUTH_ORIGIN = "https://id.troop10rwc.org";

export const EVENT_TYPES = [
  "summer_camp",
  "car_camping",
  "backpacking",
  "day_hike",
] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  summer_camp: "Summer Camp",
  car_camping: "Car Camping",
  backpacking: "Backpacking",
  day_hike: "Day Hike",
};
