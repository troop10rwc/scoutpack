import type { MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import {
  d1SessionLookup,
  getAccessGroups,
  SESSION_COOKIE_NAME,
  verifyAccessJwt,
} from "@troop10rwc/worker-kit";
import type { User } from "../shared/types.ts";
import { resolveUser } from "./roster.ts";

// Auth is split by host:
//   - Production (troop10rwc.org): member sessions. The shared identity service
//     at id.troop10rwc.org (AUTH_ORIGIN) signs the user in and sets the
//     `__Secure-troop_session` cookie (scoped to troop10rwc.org), writing the
//     session to the IDDB (troop10-id) D1. We validate the cookie by looking it
//     up there via the kit's d1SessionLookup.
//   - PR previews (*.workers.dev): still behind Cloudflare Access. The session
//     cookie is domain-scoped to troop10rwc.org and never reaches preview hosts,
//     so previews keep using the Access JWT (Cf-Access-Jwt-Assertion) verified
//     against the preview Access application.
// Either path produces the same { email, name } + inLeaderGroup, which feeds the
// shared email-keyed role resolution (resolveUser). No app-level sign-in.

export interface AuthBindings {
  DB: D1Database;
  EVENTS: D1Database;
  // Externally-managed roster DB (read-only). Drives role resolution.
  ROSTER: D1Database;
  // Shared identity DB (troop10-id), owned by the auth service. Read-only:
  // the session path looks up the cookie in `sessions`/`users` here.
  IDDB: D1Database;
  // Origin of the identity service (login/logout + session issuer), e.g.
  // https://id.troop10rwc.org. Used by the production (session) path.
  AUTH_ORIGIN: string;
  // Team domain for the preview Access path's JWKS.
  CF_ACCESS_TEAM_DOMAIN: string;
  // AUD of the Access application protecting this Worker's *.workers.dev preview
  // URLs (the versions produced by `wrangler versions upload` on PR builds).
  // Only consulted on preview hosts.
  CF_ACCESS_AUD_PREVIEW?: string;
  // Access group name (custom claim) whose members are template editors. Only
  // the preview (Access) path reads it; sessions resolve leader from roster.
  LEADER_GROUP: string;
  // DEV ONLY: when "1", skip auth and treat every request as a fixed dev user.
  DEV_AUTH_BYPASS?: string;
  DEV_AUTH_EMAIL?: string;
  DEV_AUTH_ROLE?: string; // "scout" | "leader"
}

// PR previews are served from this Worker's Cloudflare Preview URLs on
// *.workers.dev; production is served from troop10rwc.org. The host decides
// which auth scheme applies.
function isPreviewHost(host: string): boolean {
  return host.endsWith(".workers.dev");
}

// Preview path: verify the Cloudflare Access JWT against the preview Access app.
async function authViaAccess(
  c: Parameters<MiddlewareHandler>[0],
  env: AuthBindings,
): Promise<{ email: string; name: string; inLeaderGroup: boolean } | null> {
  const token =
    c.req.header("Cf-Access-Jwt-Assertion") || getCookie(c, "CF_Authorization");
  if (!token) return null;
  const audience = env.CF_ACCESS_AUD_PREVIEW;
  if (!audience) return null;
  try {
    const base = await verifyAccessJwt(token, {
      teamDomain: env.CF_ACCESS_TEAM_DOMAIN,
      audience,
    });
    return { ...base, inLeaderGroup: getAccessGroups(token).includes(env.LEADER_GROUP) };
  } catch (e) {
    // Surface the verify failure to Workers logs but return a generic 401.
    console.warn("Access JWT verify failed:", (e as Error).message);
    return null;
  }
}

// Production path: validate the session cookie against the shared identity DB.
// Sessions carry no Access group claim, so leader is resolved purely from the
// roster/override layers downstream (inLeaderGroup is always false here).
async function authViaSession(
  c: Parameters<MiddlewareHandler>[0],
  env: AuthBindings,
): Promise<{ email: string; name: string; inLeaderGroup: boolean } | null> {
  const token = getCookie(c, SESSION_COOKIE_NAME);
  if (!token) return null;
  let session: Awaited<ReturnType<ReturnType<typeof d1SessionLookup>>>;
  try {
    session = await d1SessionLookup(env.IDDB)(token);
  } catch (e) {
    console.warn("session lookup failed:", (e as Error).message);
    return null;
  }
  if (!session) return null;
  // Identity stays email-keyed (accounts, member_roles, roster all match on
  // email). A session without an email can't be resolved against the roster.
  if (!session.email) {
    console.warn("session has no email; cannot resolve roster identity", { sub: session.sub });
    return null;
  }
  return { email: session.email, name: session.name ?? session.email, inLeaderGroup: false };
}

export const requireAuth: MiddlewareHandler<{
  Bindings: AuthBindings;
  Variables: { user: User };
}> = async (c, next) => {
  let base: { email: string; name: string };
  let inLeaderGroup: boolean;

  if (c.env.DEV_AUTH_BYPASS === "1") {
    base = { email: c.env.DEV_AUTH_EMAIL ?? "dev@local", name: "Dev User" };
    // DEV_AUTH_ROLE=leader stands in for a leader claim; the real role/position
    // is still resolved against roster-db + member_roles below, so a dev
    // override or roster match overrides this just like in production.
    inLeaderGroup = c.env.DEV_AUTH_ROLE === "leader";
  } else {
    const host = new URL(c.req.url).host;
    const result = isPreviewHost(host)
      ? await authViaAccess(c, c.env)
      : await authViaSession(c, c.env);
    if (!result) return c.json({ error: "unauthorized" }, 401);
    base = { email: result.email, name: result.name };
    inLeaderGroup = result.inLeaderGroup;
  }

  const user = await resolveUser(c.env.DB, c.env.ROSTER, base, inLeaderGroup);
  c.set("user", user);
  await next();
};

export function requireLeader(c: { get: (k: "user") => User }) {
  const u = c.get("user");
  if (u.role !== "leader") {
    const err = new Error("forbidden");
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
}
