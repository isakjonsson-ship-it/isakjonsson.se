const SITE_ORIGIN = "https://isakjonsson.se";
export const DEFAULT_SHARE_REDIRECT = "/?share=1";

function hasControlChars(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

function hasEncodedSlashOrBackslash(value) {
  return /%(?:2f|5c)/i.test(value);
}

function hasEncodedControl(value) {
  return /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value);
}

function hasScheme(value) {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) || value.includes("://");
}

function splitTarget(value) {
  const hashIndex = value.indexOf("#");
  const beforeHash = hashIndex === -1 ? value : value.slice(0, hashIndex);
  const hash = hashIndex === -1 ? "" : value.slice(hashIndex);
  const queryIndex = beforeHash.indexOf("?");
  if (queryIndex === -1) {
    return { path: beforeHash, search: "", hash };
  }
  return {
    path: beforeHash.slice(0, queryIndex),
    search: beforeHash.slice(queryIndex),
    hash
  };
}

function decodeOnce(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function pathIsSafe(path) {
  if (!path.startsWith("/work/")) return false;
  if (path.includes("\\") || path.includes("..") || path.includes("//")) return false;
  if (hasControlChars(path) || hasEncodedSlashOrBackslash(path) || hasEncodedControl(path)) {
    return false;
  }
  if (hasScheme(path) || path.startsWith("//")) return false;

  const decoded = decodeOnce(path);
  if (decoded == null) return false;
  if (!decoded.startsWith("/work/")) return false;
  if (decoded.includes("\\") || decoded.includes("..") || decoded.includes("//")) return false;
  if (hasControlChars(decoded) || hasScheme(decoded)) return false;
  return true;
}

function suffixIsTrivialSafe(value) {
  if (!value) return true;
  if (hasControlChars(value) || hasEncodedControl(value)) return false;
  if (value.includes("\\") || value.includes("..") || value.includes("//")) return false;
  if (hasEncodedSlashOrBackslash(value) || hasScheme(value)) return false;
  const decoded = decodeOnce(value);
  if (decoded == null) return false;
  if (hasControlChars(decoded)) return false;
  if (decoded.includes("\\") || decoded.includes("..") || decoded.includes("//")) return false;
  if (hasScheme(decoded)) return false;
  return true;
}

export function safeShareTarget(raw) {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;
  if (hasControlChars(value) || hasEncodedControl(value)) return null;
  if (value.includes("\\")) return null;

  const parts = splitTarget(value);
  if (hasEncodedSlashOrBackslash(parts.path)) return null;
  if (hasScheme(parts.path) || parts.path.startsWith("//")) return null;
  if (!pathIsSafe(parts.path)) return null;
  if (parts.path.includes("..")) return null;

  let parsed;
  try {
    parsed = new URL(value, SITE_ORIGIN);
  } catch {
    return null;
  }

  if (parsed.origin !== SITE_ORIGIN) return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.protocol !== "https:") return null;
  if (!pathIsSafe(parsed.pathname)) return null;

  const search = suffixIsTrivialSafe(parts.search) && suffixIsTrivialSafe(parsed.search)
    ? parsed.search
    : "";
  const hash = suffixIsTrivialSafe(parts.hash) && suffixIsTrivialSafe(parsed.hash)
    ? parsed.hash
    : "";

  return parsed.pathname + search + hash;
}

export function shareVisitPath(safeTarget) {
  if (!safeTarget) return DEFAULT_SHARE_REDIRECT;
  const url = new URL(safeTarget, SITE_ORIGIN);
  url.searchParams.set("share", "1");
  return url.pathname + url.search + url.hash;
}

export function shareRedirectFromRequest(request) {
  const to = new URL(request.url).searchParams.get("to");
  return shareVisitPath(safeShareTarget(to));
}
