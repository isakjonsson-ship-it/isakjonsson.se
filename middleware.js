import { next, rewrite, waitUntil } from "@vercel/functions";
import { readCaseAccess } from "./lib/case-access.js";
import {
  caseMediaFileFromPath,
  isProtectedMediaPath,
  isPublicAssetPath,
  privateMediaHeaders
} from "./lib/case-media.js";
import {
  redirect,
  supabaseConfig,
  supabaseHeaders
} from "./lib/share-auth.js";

export const config = {
  matcher: [
    "/work/:path*",
    "/experiments/aisak",
    "/experiments/aisak/:path*",
    "/assets/:path*",
    "/case-media",
    "/case-media/:path*"
  ]
};

function lockedUrl(request, expired) {
  const url = new URL("/locked/", request.url);
  if (expired) url.searchParams.set("reason", "expired");
  return url;
}

function denyMedia() {
  return new Response("Forbidden", {
    status: 403,
    headers: privateMediaHeaders()
  });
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

async function gateCaseMedia(request, pathname) {
  if (isPublicAssetPath(pathname)) return next();

  const access = await readCaseAccess(request);
  if (!access.ok) return denyMedia();

  const file = caseMediaFileFromPath(pathname);
  if (!file) return denyMedia();

  const destination = "/case-media/" + file;
  if (pathname !== destination) {
    return rewrite(new URL(destination, request.url), {
      headers: privateMediaHeaders()
    });
  }
  return next({ headers: privateMediaHeaders() });
}

export default async function middleware(request) {
  const pathname = new URL(request.url).pathname;

  /* This repo has no public/ folder. Vercel serves /assets and
     /case-media as filesystem static files. Middleware runs before
     that filesystem lookup and before the CDN cache, so matching
     these paths is what keeps originals from leaking around /work. */
  if (isProtectedMediaPath(pathname) || isPublicAssetPath(pathname)) {
    return gateCaseMedia(request, pathname);
  }

  const access = await readCaseAccess(request);
  if (access.ok) {
    if (access.linkId) logPageView(request, access.linkId);
    return next();
  }
  return redirect(lockedUrl(request, access.expired).toString());
}
