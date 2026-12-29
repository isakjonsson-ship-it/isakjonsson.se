import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../api/case-access.js";
import { publicShareLinkLabel, readCaseAccess } from "../lib/case-access.js";
import { signPayload } from "../lib/share-auth.js";

const SECRET = "test-share-secret";
const LINK_ID = "11111111-1111-4111-8111-111111111111";

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "Content-Type": "application/json" }
  });
}

async function withEnv(vars, fn) {
  const previous = {};
  Object.keys(vars).forEach(function (key) {
    previous[key] = process.env[key];
    if (vars[key] == null) delete process.env[key];
    else process.env[key] = vars[key];
  });
  try {
    return await fn();
  } finally {
    Object.keys(previous).forEach(function (key) {
      if (previous[key] == null) delete process.env[key];
      else process.env[key] = previous[key];
    });
  }
}

async function signedCookie(payload) {
  return "ij_access=" + (await signPayload(payload, SECRET));
}

test("publicShareLinkLabel trims and never invents a slug", function () {
  assert.equal(publicShareLinkLabel({ label: "  Legora  ", slug: "secret-slug" }), "Legora");
  assert.equal(publicShareLinkLabel({ label: "   " }), null);
  assert.equal(publicShareLinkLabel({ slug: "secret-slug" }), null);
});

test("valid share cookie exposes the label and not the slug", async function () {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async function () {
    return jsonResponse([
      {
        id: LINK_ID,
        label: "Mattters",
        slug: "must-not-leak",
        revoked_at: null,
        expires_at: new Date(Date.now() + 86400000).toISOString()
      }
    ]);
  };

  try {
    await withEnv(
      {
        VERCEL_ENV: "production",
        SHARE_COOKIE_SECRET: SECRET,
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role"
      },
      async function () {
        const request = new Request("https://isakjonsson.se/api/case-access", {
          headers: {
            cookie: await signedCookie({
              linkId: LINK_ID,
              slug: "must-not-leak",
              exp: Date.now() + 86400000
            })
          }
        });
        const access = await readCaseAccess(request);
        assert.equal(access.ok, true);
        assert.equal(access.label, "Mattters");

        const response = await GET(request);
        const body = await response.json();
        assert.deepEqual(body, { access: true, share_link_label: "Mattters" });
        assert.equal(JSON.stringify(body).includes("must-not-leak"), false);
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("revoked and expired links do not leak labels", async function () {
  const originalFetch = globalThis.fetch;
  const cases = [
    { revoked_at: new Date().toISOString(), expires_at: new Date(Date.now() + 86400000).toISOString() },
    { revoked_at: null, expires_at: new Date(Date.now() - 1000).toISOString() }
  ];

  try {
    for (const row of cases) {
      globalThis.fetch = async function () {
        return jsonResponse([
          {
            id: LINK_ID,
            label: "Should not leak",
            revoked_at: row.revoked_at,
            expires_at: row.expires_at
          }
        ]);
      };

      await withEnv(
        {
          VERCEL_ENV: "production",
          SHARE_COOKIE_SECRET: SECRET,
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service-role"
        },
        async function () {
          const request = new Request("https://isakjonsson.se/api/case-access", {
            headers: {
              cookie: await signedCookie({
                linkId: LINK_ID,
                exp: Date.now() + 86400000
              })
            }
          });
          const access = await readCaseAccess(request);
          assert.equal(access.ok, false);
          assert.equal(access.label, null);

          const response = await GET(request);
          const body = await response.json();
          assert.deepEqual(body, { access: false });
        }
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
