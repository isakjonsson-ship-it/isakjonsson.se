import { next, waitUntil } from "@vercel/functions";
import {
  readCookie,
  redirect,
  supabaseConfig,
  supabaseHeaders,
  verifyToken
} from "./lib/share-auth.js";

export const config = {
  matcher: "/work/:path*"
};

function lockedUrl(request, expired) {
  const url = new URL("/locked/", request.url);
  if (expired) url.searchParams.set("reason", "expired");
  return url;
}

async function lookupLink(linkId) {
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

function logPageView(request, linkId) {
  const configEnv = supabaseConfig();
  if (!configEnv) return;
  const url = new URL(request.url);
  const task = fetch(configEnv.url + "/rest/v1/share_clicks", {
    method: "POST",
    headers: supabaseHeaders(configEnv.key, { Prefer: "return=minimal" }),
    body: JSON.stringify({
      link_id: linkId,
      path: url.pathname,
      user_agent: request.headers.get("user-agent"),
      referer: request.headers.get("referer")
    })
  }).catch(function () {});
  waitUntil(task);
}

export default async function middleware(request) {
  if (process.env.VERCEL_ENV === "preview" || process.env.VERCEL_ENV === "development") {
    return next();
  }

  const secret = process.env.SHARE_COOKIE_SECRET;
  const cookie = readCookie(request.headers.get("cookie"), "ij_access");
  const envReady = Boolean(secret && supabaseConfig());

  if (!envReady) {
    return redirect(lockedUrl(request, Boolean(cookie)).toString());
  }

  if (!cookie) {
    return redirect(lockedUrl(request, false).toString());
  }

  const payload = await verifyToken(cookie, secret);
  if (!payload || !payload.linkId) {
    return redirect(lockedUrl(request, false).toString());
  }
  if (!(payload.exp > Date.now())) {
    return redirect(lockedUrl(request, true).toString());
  }

  try {
    const result = await lookupLink(payload.linkId);
    if (!result.ok) {
      return redirect(lockedUrl(request, result.expired || true).toString());
    }
    logPageView(request, payload.linkId);
    return next();
  } catch {
    return redirect(lockedUrl(request, false).toString());
  }
}
