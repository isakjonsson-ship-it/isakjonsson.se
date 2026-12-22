const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function bytesToBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = "";
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signPayload(payload, secret) {
  const body = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return body + "." + bytesToBase64Url(signature);
}

export async function verifyToken(token, secret) {
  if (!token || !secret) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || dot === token.length - 1) return null;
  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  try {
    const key = await hmacKey(secret);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToBytes(signature),
      encoder.encode(body)
    );
    if (!ok) return null;
    return JSON.parse(decoder.decode(base64UrlToBytes(body)));
  } catch {
    return null;
  }
}

export function readCookie(header, name) {
  if (!header) return null;
  const parts = header.split(";");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq) === name) return part.slice(eq + 1);
  }
  return null;
}

export function cookieExpires(date) {
  return new Date(date).toUTCString();
}

export function accessCookie(token, expiresAt) {
  return "ij_access=" + token + "; Path=/; Secure; HttpOnly; SameSite=Lax; Expires=" + cookieExpires(expiresAt);
}

export function unlockedCookie(expiresAt) {
  return "ij_unlocked=1; Path=/; Secure; SameSite=Lax; Expires=" + cookieExpires(expiresAt);
}

export function clearAccessCookie() {
  return "ij_access=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0";
}

export function clearUnlockedCookie() {
  return "ij_unlocked=; Path=/; Secure; SameSite=Lax; Max-Age=0";
}

export function adminCookie(token) {
  return "ij_admin=" + token + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800";
}

export function clearAdminCookie() {
  return "ij_admin=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0";
}

export function supabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

export function supabaseHeaders(key, extra) {
  return Object.assign(
    {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json"
    },
    extra || {}
  );
}

export async function supabaseFetch(path, options) {
  const config = supabaseConfig();
  if (!config) throw new Error("Missing Supabase env");
  const opts = options || {};
  return fetch(config.url + path, {
    method: opts.method || "GET",
    headers: supabaseHeaders(config.key, opts.headers),
    body: opts.body
  });
}

export function redirect(location, cookies) {
  const headers = new Headers({ Location: location });
  (cookies || []).forEach(function (cookie) {
    headers.append("Set-Cookie", cookie);
  });
  return new Response(null, { status: 302, headers });
}

export function json(data, status, cookies) {
  const headers = new Headers({ "Content-Type": "application/json; charset=utf-8" });
  (cookies || []).forEach(function (cookie) {
    headers.append("Set-Cookie", cookie);
  });
  return new Response(JSON.stringify(data), { status: status || 200, headers });
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function timingSafeEqualString(a, b) {
  const left = encoder.encode(String(a));
  const right = encoder.encode(String(b));
  const len = Math.max(left.length, right.length);
  let diff = left.length === right.length ? 0 : 1;
  for (let i = 0; i < len; i++) {
    diff |= (left[i] || 0) ^ (right[i] || 0);
  }
  return diff === 0;
}

export async function requireAdmin(request) {
  const secret = process.env.SHARE_COOKIE_SECRET;
  if (!secret) return false;
  const token = readCookie(request.headers.get("cookie"), "ij_admin");
  const payload = await verifyToken(token, secret);
  if (!payload || payload.role !== "admin") return false;
  if (!(payload.exp > Date.now())) return false;
  return true;
}

export function randomSlug() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

export function normalizeSlug(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "");
}
