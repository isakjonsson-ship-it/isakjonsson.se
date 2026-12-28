import { next, waitUntil } from "@vercel/functions";
import { readCaseAccess } from "./lib/case-access.js";
import {
  redirect,
  supabaseConfig,
  supabaseHeaders
} from "./lib/share-auth.js";

export const config = {
  matcher: ["/work/:path*", "/experiments/aisak", "/experiments/aisak/:path*"]
};

function lockedUrl(request, expired) {
  const url = new URL("/locked/", request.url);
  if (expired) url.searchParams.set("reason", "expired");
  return url;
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
  const access = await readCaseAccess(request);
  if (access.ok) {
    if (access.linkId) logPageView(request, access.linkId);
    return next();
  }
  return redirect(lockedUrl(request, access.expired).toString());
}
