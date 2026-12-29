import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_SHARE_REDIRECT,
  safeShareTarget,
  shareRedirectFromRequest,
  shareVisitPath
} from "../lib/share-target.js";

test("safeShareTarget accepts same-site /work/ paths", function () {
  assert.equal(safeShareTarget("/work/strawberry-check-in/"), "/work/strawberry-check-in/");
  assert.equal(safeShareTarget("/work/vend-menu-component"), "/work/vend-menu-component");
  assert.equal(safeShareTarget("/work/"), "/work/");
  assert.equal(
    safeShareTarget("  /work/strawberry-check-in/  "),
    "/work/strawberry-check-in/"
  );
});

test("safeShareTarget keeps trivially safe query and hash", function () {
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?utm=share"),
    "/work/strawberry-check-in/?utm=share"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/#case"),
    "/work/strawberry-check-in/#case"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?utm=share#case"),
    "/work/strawberry-check-in/?utm=share#case"
  );
});

test("safeShareTarget drops unsafe query and hash but keeps the path", function () {
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?next=https://evil.example"),
    "/work/strawberry-check-in/"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?next=//evil.example"),
    "/work/strawberry-check-in/"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?next=%2f%2fevil"),
    "/work/strawberry-check-in/"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/?x=.."),
    "/work/strawberry-check-in/"
  );
  assert.equal(
    safeShareTarget("/work/strawberry-check-in/#https://evil.example"),
    "/work/strawberry-check-in/"
  );
});

test("safeShareTarget rejects missing, empty, and non-work paths", function () {
  assert.equal(safeShareTarget(null), null);
  assert.equal(safeShareTarget(undefined), null);
  assert.equal(safeShareTarget(""), null);
  assert.equal(safeShareTarget("   "), null);
  assert.equal(safeShareTarget("/"), null);
  assert.equal(safeShareTarget("/work"), null);
  assert.equal(safeShareTarget("/admin/"), null);
  assert.equal(safeShareTarget("/locked/"), null);
  assert.equal(safeShareTarget("work/strawberry-check-in/"), null);
  assert.equal(safeShareTarget("/WORK/strawberry-check-in/"), null);
});

test("safeShareTarget rejects schemes and protocol-relative URLs", function () {
  assert.equal(safeShareTarget("https://evil.example/work/x"), null);
  assert.equal(safeShareTarget("http://isakjonsson.se/work/x"), null);
  assert.equal(safeShareTarget("https://isakjonsson.se/work/strawberry-check-in/"), null);
  assert.equal(safeShareTarget("//evil.example/work/x"), null);
  assert.equal(safeShareTarget("javascript:alert(1)"), null);
  assert.equal(safeShareTarget("/work/foo:bar"), "/work/foo:bar");
});

test("safeShareTarget rejects backslashes and encoded slashes", function () {
  assert.equal(safeShareTarget("/\\evil.example"), null);
  assert.equal(safeShareTarget("/work/\\evil"), null);
  assert.equal(safeShareTarget("\\work\\strawberry-check-in\\"), null);
  assert.equal(safeShareTarget("/work/%2f%2fevil.example"), null);
  assert.equal(safeShareTarget("/work/%2F%2Fevil.example"), null);
  assert.equal(safeShareTarget("/work/%5cevil"), null);
  assert.equal(safeShareTarget("/work/%5Cevil"), null);
  assert.equal(safeShareTarget("/work/foo%2fbar"), null);
});

test("safeShareTarget rejects control characters", function () {
  assert.equal(safeShareTarget("/work/foo\nbar"), null);
  assert.equal(safeShareTarget("/work/foo\rbar"), null);
  assert.equal(safeShareTarget("/work/foo\tbar"), null);
  assert.equal(safeShareTarget("/work/foo\0bar"), null);
  assert.equal(safeShareTarget("/work/foo\u007fbar"), null);
  assert.equal(safeShareTarget("/work/foo%0d%0aLocation:%20https://evil.example"), null);
  assert.equal(safeShareTarget("/work/foo%00"), null);
});

test("safeShareTarget rejects path traversal", function () {
  assert.equal(safeShareTarget("/work/../admin/"), null);
  assert.equal(safeShareTarget("/work/foo/../../admin"), null);
  assert.equal(safeShareTarget("/work/%2e%2e/admin/"), null);
  assert.equal(safeShareTarget("/work/%2e%2e/%2e%2e/admin/"), null);
  assert.equal(safeShareTarget("/work/..%2fadmin"), null);
  assert.equal(safeShareTarget("/work/%2e%2e%2fadmin"), null);
  assert.equal(safeShareTarget("/work/foo/../../../etc/passwd"), null);
});

test("shareVisitPath adds share=1 and falls back without a target", function () {
  assert.equal(shareVisitPath(null), DEFAULT_SHARE_REDIRECT);
  assert.equal(shareVisitPath("/work/strawberry-check-in/"), "/work/strawberry-check-in/?share=1");
  assert.equal(
    shareVisitPath("/work/strawberry-check-in/?utm=share#case"),
    "/work/strawberry-check-in/?utm=share&share=1#case"
  );
});

test("shareRedirectFromRequest reads the to param", function () {
  assert.equal(
    shareRedirectFromRequest(new Request("https://isakjonsson.se/s/abcd1234")),
    "/?share=1"
  );
  assert.equal(
    shareRedirectFromRequest(
      new Request("https://isakjonsson.se/s/abcd1234?to=/work/strawberry-check-in/")
    ),
    "/work/strawberry-check-in/?share=1"
  );
  assert.equal(
    shareRedirectFromRequest(
      new Request("https://isakjonsson.se/s/abcd1234?to=https://evil.example/")
    ),
    "/?share=1"
  );
});
