import {
  accessCookie,
  clearAccessCookie,
  clearUnlockedCookie,
  redirect,
  signPayload,
  supabaseConfig,
  supabaseFetch,
  unlockedCookie
} from "../../lib/share-auth.js";
import { shareRedirectFromRequest } from "../../lib/share-target.js";

function slugFromRequest(request) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  return parts[parts.length - 1] || "";
}

function expiredRedirect(request) {
  return redirect(new URL("/locked/?reason=expired", request.url).toString(), [
    clearAccessCookie(),
    clearUnlockedCookie()
  ]);
}

export async function GET(request) {
  const secret = process.env.SHARE_COOKIE_SECRET;
  if (!secret || !supabaseConfig()) return expiredRedirect(request);

  const slug = decodeURIComponent(slugFromRequest(request)).toLowerCase();
  if (!slug) return expiredRedirect(request);

  try {
    const lookup = await supabaseFetch(
      "/rest/v1/share_links?slug=eq." +
        encodeURIComponent(slug) +
        "&select=id,slug,revoked_at,expires_at"
    );
    if (!lookup.ok) return expiredRedirect(request);
    const rows = await lookup.json();
    const link = Array.isArray(rows) ? rows[0] : null;
    const expiresAt = link ? new Date(link.expires_at) : null;
    const valid =
      link &&
      !link.revoked_at &&
      expiresAt &&
      expiresAt.getTime() > Date.now();

    if (!valid) return expiredRedirect(request);

    await supabaseFetch("/rest/v1/share_clicks", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        link_id: link.id,
        path: "/s/" + slug,
        user_agent: request.headers.get("user-agent"),
        referer: request.headers.get("referer")
      })
    });

    const token = await signPayload(
      { linkId: link.id, slug: link.slug, exp: expiresAt.getTime() },
      secret
    );

    /* Deep links land on /work/...?share=1 so PostHog still records
       share_link_visit once, the same way the homepage does today. */
    return redirect(new URL(shareRedirectFromRequest(request), request.url).toString(), [
      accessCookie(token, expiresAt),
      unlockedCookie(expiresAt)
    ]);
  } catch {
    return expiredRedirect(request);
  }
}
