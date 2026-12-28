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

export async function lookupShareLink(linkId) {
  const configEnv = supabaseConfig();
  if (!configEnv) return { ok: false, expired: false };
  const response = await fetch(
    configEnv.url +
      "/rest/v1/share_links?id=eq." +
      encodeURIComponent(linkId) +
      "&select=id,revoked_at,expires_at",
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

export async function readCaseAccess(request) {
  if (isOpenCaseEnvironment()) {
    return { ok: true, expired: false, open: true, linkId: null };
  }

  const secret = process.env.SHARE_COOKIE_SECRET;
  const cookie = readCookie(request.headers.get("cookie"), "ij_access");
  const envReady = Boolean(secret && supabaseConfig());

  if (!envReady) {
    return { ok: false, expired: Boolean(cookie), open: false, linkId: null };
  }
  if (!cookie) {
    return { ok: false, expired: false, open: false, linkId: null };
  }

  const payload = await verifyToken(cookie, secret);
  if (!payload || !payload.linkId) {
    return { ok: false, expired: false, open: false, linkId: null };
  }
  if (!(payload.exp > Date.now())) {
    return { ok: false, expired: true, open: false, linkId: payload.linkId };
  }

  try {
    const result = await lookupShareLink(payload.linkId);
    if (!result.ok) {
      return {
        ok: false,
        expired: result.expired || true,
        open: false,
        linkId: payload.linkId
      };
    }
    return { ok: true, expired: false, open: false, linkId: payload.linkId };
  } catch {
    return { ok: false, expired: false, open: false, linkId: payload.linkId };
  }
}

export function isAisakExperimentRequest(request) {
  const referer = request.headers.get("referer") || "";
  if (!referer) return false;
  try {
    const path = new URL(referer).pathname.replace(/\/+$/, "") || "/";
    return path === "/experiments/aisak";
  } catch {
    return false;
  }
}

export async function canUsePortfolioAisak(request) {
  if (isAisakExperimentRequest(request)) return true;
  const access = await readCaseAccess(request);
  return access.ok;
}
