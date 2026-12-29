import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../api/s/[slug].js";

const SECRET = "test-share-secret";
const LINK_ID = "11111111-1111-4111-8111-111111111111";
const FAKE_SLUG = "testslug";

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

function cookieHeader(response) {
  return response.headers.getSetCookie ? response.headers.getSetCookie() : [];
}

test("valid slug with a safe target logs the click and redirects to the case", async function () {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async function (url, options) {
    calls.push({ url: String(url), options: options || {} });
    if (String(url).includes("/rest/v1/share_links?")) {
      return jsonResponse([
        {
          id: LINK_ID,
          slug: FAKE_SLUG,
          revoked_at: null,
          expires_at: new Date(Date.now() + 86400000).toISOString()
        }
      ]);
    }
    if (String(url).includes("/rest/v1/share_clicks")) {
      return new Response(null, { status: 201 });
    }
    throw new Error("unexpected fetch " + url);
  };

  try {
    await withEnv(
      {
        SHARE_COOKIE_SECRET: SECRET,
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role"
      },
      async function () {
        const request = new Request(
          "https://isakjonsson.se/s/" + FAKE_SLUG + "?to=/work/strawberry-check-in/",
          {
            headers: {
              "user-agent": "share-test",
              referer: "https://example.test/"
            }
          }
        );
        const response = await GET(request);
        assert.equal(response.status, 302);
        assert.equal(
          response.headers.get("location"),
          "https://isakjonsson.se/work/strawberry-check-in/?share=1"
        );

        const cookies = cookieHeader(response);
        assert.equal(cookies.some(function (cookie) { return cookie.startsWith("ij_access="); }), true);
        assert.equal(cookies.some(function (cookie) { return cookie.startsWith("ij_unlocked=1"); }), true);

        const click = calls.find(function (call) {
          return call.url.includes("/rest/v1/share_clicks");
        });
        assert.ok(click);
        assert.equal(click.options.method, "POST");
        assert.deepEqual(JSON.parse(click.options.body), {
          link_id: LINK_ID,
          path: "/s/" + FAKE_SLUG,
          user_agent: "share-test",
          referer: "https://example.test/"
        });
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("valid slug with a missing or unsafe target still redirects home", async function () {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async function (url) {
    if (String(url).includes("/rest/v1/share_links?")) {
      return jsonResponse([
        {
          id: LINK_ID,
          slug: FAKE_SLUG,
          revoked_at: null,
          expires_at: new Date(Date.now() + 86400000).toISOString()
        }
      ]);
    }
    if (String(url).includes("/rest/v1/share_clicks")) {
      return new Response(null, { status: 201 });
    }
    throw new Error("unexpected fetch " + url);
  };

  try {
    await withEnv(
      {
        SHARE_COOKIE_SECRET: SECRET,
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role"
      },
      async function () {
        const missing = await GET(new Request("https://isakjonsson.se/s/" + FAKE_SLUG));
        assert.equal(missing.headers.get("location"), "https://isakjonsson.se/?share=1");

        const unsafe = await GET(
          new Request("https://isakjonsson.se/s/" + FAKE_SLUG + "?to=https://evil.example/")
        );
        assert.equal(unsafe.headers.get("location"), "https://isakjonsson.se/?share=1");
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invalid slug ignores the target and does not log a click", async function () {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async function (url, options) {
    calls.push({ url: String(url), options: options || {} });
    if (String(url).includes("/rest/v1/share_links?")) {
      return jsonResponse([]);
    }
    throw new Error("unexpected fetch " + url);
  };

  try {
    await withEnv(
      {
        SHARE_COOKIE_SECRET: SECRET,
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role"
      },
      async function () {
        const response = await GET(
          new Request(
            "https://isakjonsson.se/s/" + FAKE_SLUG + "?to=/work/strawberry-check-in/"
          )
        );
        assert.equal(response.status, 302);
        assert.equal(
          response.headers.get("location"),
          "https://isakjonsson.se/locked/?reason=expired"
        );
        assert.equal(
          calls.some(function (call) { return call.url.includes("/rest/v1/share_clicks"); }),
          false
        );
        const cookies = cookieHeader(response);
        assert.equal(cookies.some(function (cookie) { return cookie.startsWith("ij_access=;"); }), true);
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("revoked and expired slugs ignore the target", async function () {
  const originalFetch = globalThis.fetch;
  const rows = [
    {
      id: LINK_ID,
      slug: FAKE_SLUG,
      revoked_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86400000).toISOString()
    },
    {
      id: LINK_ID,
      slug: FAKE_SLUG,
      revoked_at: null,
      expires_at: new Date(Date.now() - 1000).toISOString()
    }
  ];

  try {
    for (const row of rows) {
      const calls = [];
      globalThis.fetch = async function (url, options) {
        calls.push({ url: String(url), options: options || {} });
        if (String(url).includes("/rest/v1/share_links?")) return jsonResponse([row]);
        throw new Error("unexpected fetch " + url);
      };

      await withEnv(
        {
          SHARE_COOKIE_SECRET: SECRET,
          SUPABASE_URL: "https://example.supabase.co",
          SUPABASE_SERVICE_ROLE_KEY: "service-role"
        },
        async function () {
          const response = await GET(
            new Request(
              "https://isakjonsson.se/s/" + FAKE_SLUG + "?to=/work/strawberry-check-in/"
            )
          );
          assert.equal(
            response.headers.get("location"),
            "https://isakjonsson.se/locked/?reason=expired"
          );
          assert.equal(
            calls.some(function (call) { return call.url.includes("/rest/v1/share_clicks"); }),
            false
          );
        }
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
