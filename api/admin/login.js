import {
  adminCookie,
  json,
  readJson,
  signPayload,
  timingSafeEqualString
} from "../../lib/share-auth.js";

export async function POST(request) {
  const expected = process.env.ADMIN_PASSWORD;
  const secret = process.env.SHARE_COOKIE_SECRET;
  if (!expected || !secret) {
    return json({ error: "Admin login is not configured." }, 500);
  }

  const body = await readJson(request);
  const password = body && typeof body.password === "string" ? body.password : "";
  if (!timingSafeEqualString(password, expected)) {
    return json({ error: "Wrong password." }, 401);
  }

  const token = await signPayload(
    { role: "admin", exp: Date.now() + 604800 * 1000 },
    secret
  );
  return json({ ok: true }, 200, [adminCookie(token)]);
}
