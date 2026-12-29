import {
  readCookie,
  supabaseConfig,
  supabaseHeaders,
  verifyToken
} from "./share-auth.js";

export function isOpenCaseEnvironment() {
  const env = process.env.VERCEL_ENV;
  return env === "preview" || env === "development" || !env;
}

export function publicShareLinkLabel(link) {
  if (!link || typeof link.label !== "string") return null;
  const label = link.label.trim();
  return label ? label.slice(0, 120) : null;
}

export async function lookupShareLink(linkId) {
  const configEnv = supabaseConfig();
  if (!configEnv) return { ok: false, expired: false };
  const response = await fetch(
    configEnv.url +
      "/rest/v1/share_links?id=eq." +
      encodeURIComponent(linkId) +
      "&select=id,label,revoked_at,expires_at",
    { headers: supabaseHeaders(configEnv.key) }
  );
  if (!response.ok) return { ok: false, expired: false };
  const rows = await response.json();
  const link = Array.isArray(rows) ? rows[0] : null;
  if (!link) return { ok: false, expired: true };
  if (link.revoked_at) return { ok: false, expired: true };
  if (!(new Date(link.expires_at).getTime() > Date.now())) {
    return { ok: false, expired: true };
  }
  return { ok: true, link };
}

async function readShareLinkFromCookie(request) {
  const secret = process.env.SHARE_COOKIE_SECRET;
  const cookie = readCookie(request.headers.get("cookie"), "ij_access");
  if (!secret || !supabaseConfig() || !cookie) {
    return { cookie: Boolean(cookie), payload: null, result: null };
  }

  const payload = await verifyToken(cookie, secret);
  if (!payload || !payload.linkId) {
    return { cookie: true, payload: null, result: null };
  }
  if (!(payload.exp > Date.now())) {
    return { cookie: true, payload: payload, result: { ok: false, expired: true } };
  }

  try {
    const result = await lookupShareLink(payload.linkId);
    return { cookie: true, payload: payload, result: result };
  } catch {
    return { cookie: true, payload: payload, result: { ok: false, expired: false } };
  }
}

export async function readCaseAccess(request) {
  const resolved = await readShareLinkFromCookie(request);
  const validLink = resolved.result && resolved.result.ok ? resolved.result.link : null;
  const label = publicShareLinkLabel(validLink);

  /* Preview and local stay open without a share cookie. If a valid
     cookie is present, still resolve the label so analytics can
     attribute the visit without exposing the slug. */
  if (isOpenCaseEnvironment()) {
    return {
      ok: true,
      expired: false,
      open: true,
      linkId: validLink ? validLink.id : null,
      label: label
    };
  }

  const secret = process.env.SHARE_COOKIE_SECRET;
  const envReady = Boolean(secret && supabaseConfig());

  if (!envReady) {
    return { ok: false, expired: resolved.cookie, open: false, linkId: null, label: null };
  }
  if (!resolved.cookie) {
    return { ok: false, expired: false, open: false, linkId: null, label: null };
  }
  if (!resolved.payload || !resolved.payload.linkId) {
    return { ok: false, expired: false, open: false, linkId: null, label: null };
  }
  if (!resolved.result || !resolved.result.ok) {
    return {
      ok: false,
      expired: Boolean(resolved.result && resolved.result.expired) || !(resolved.payload.exp > Date.now()),
      open: false,
      linkId: resolved.payload.linkId,
      label: null
    };
  }
  return {
    ok: true,
    expired: false,
    open: false,
    linkId: resolved.payload.linkId,
    label: label
  };
}

export async function canUsePortfolioAisak(request) {
  const access = await readCaseAccess(request);
  return access.ok;
}
