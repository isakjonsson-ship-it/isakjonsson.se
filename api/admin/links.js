import {
  json,
  normalizeSlug,
  randomSlug,
  readJson,
  requireAdmin,
  supabaseConfig,
  supabaseFetch
} from "../../lib/share-auth.js";

function withStats(link) {
  const clicks = Array.isArray(link.share_clicks) ? link.share_clicks.slice() : [];
  clicks.sort(function (a, b) {
    return new Date(b.clicked_at).getTime() - new Date(a.clicked_at).getTime();
  });
  return {
    id: link.id,
    slug: link.slug,
    label: link.label,
    expires_at: link.expires_at,
    revoked_at: link.revoked_at,
    created_at: link.created_at,
    click_count: clicks.length,
    last_clicked_at: clicks[0] ? clicks[0].clicked_at : null,
    clicks: clicks.slice(0, 50)
  };
}

async function listLinks() {
  const response = await supabaseFetch(
    "/rest/v1/share_links?select=id,slug,label,expires_at,revoked_at,created_at,share_clicks(id,path,clicked_at,user_agent,referer)&order=created_at.desc"
  );
  if (!response.ok) {
    const detail = await response.text();
    console.error("list links failed", response.status, detail);
    return json({ error: "Could not load share links." }, 500);
  }
  const rows = await response.json();
  return json({ links: (rows || []).map(withStats) });
}

function expiryFromBody(body) {
  if (body.expiresAt) {
    const date = new Date(body.expiresAt);
    if (!Number.isNaN(date.getTime())) return date;
  }
  const days = Number(body.expiresInDays);
  if (Number.isFinite(days) && days > 0) {
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

async function createLink(request) {
  const body = (await readJson(request)) || {};
  const label = String(body.label || "").trim();
  if (!label) return json({ error: "Label is required." }, 400);

  let slug = normalizeSlug(body.slug);
  if (!slug) slug = randomSlug();
  const expiresAt = expiryFromBody(body);

  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await supabaseFetch("/rest/v1/share_links", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        slug: slug,
        label: label,
        expires_at: expiresAt.toISOString()
      })
    });
    if (response.ok) {
      const rows = await response.json();
      return json({ link: withStats(rows[0] || { slug: slug, label: label, share_clicks: [] }) }, 201);
    }
    if (response.status === 409 && !normalizeSlug(body.slug)) {
      slug = randomSlug();
      continue;
    }
    const detail = await response.text();
    console.error("create link failed", response.status, detail);
    if (response.status === 409) return json({ error: "That slug is already in use." }, 409);
    return json({ error: "Could not create the share link." }, 500);
  }
  return json({ error: "Could not create the share link." }, 500);
}

async function revokeLink(request) {
  const body = (await readJson(request)) || {};
  if (!body.id || body.revoke !== true) {
    return json({ error: "Pass id and revoke: true." }, 400);
  }
  const response = await supabaseFetch(
    "/rest/v1/share_links?id=eq." + encodeURIComponent(body.id),
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ revoked_at: new Date().toISOString() })
    }
  );
  if (!response.ok) {
    const detail = await response.text();
    console.error("revoke link failed", response.status, detail);
    return json({ error: "Could not revoke the share link." }, 500);
  }
  const rows = await response.json();
  return json({ link: rows[0] || null });
}

export async function GET(request) {
  if (!(await requireAdmin(request))) return json({ error: "Unauthorized." }, 401);
  if (!supabaseConfig()) return json({ error: "Supabase is not configured." }, 500);
  return listLinks();
}

export async function POST(request) {
  if (!(await requireAdmin(request))) return json({ error: "Unauthorized." }, 401);
  if (!supabaseConfig()) return json({ error: "Supabase is not configured." }, 500);
  return createLink(request);
}

export async function PATCH(request) {
  if (!(await requireAdmin(request))) return json({ error: "Unauthorized." }, 401);
  if (!supabaseConfig()) return json({ error: "Supabase is not configured." }, 500);
  return revokeLink(request);
}
