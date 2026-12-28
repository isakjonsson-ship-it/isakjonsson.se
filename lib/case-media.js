/* Original case images and video live in /case-media so they are not
   mixed with public landing assets. Work overview placeholders stay in
   /assets/work and are safe to serve without a share link. */

export const CASE_MEDIA_FILES = [
  "personligskylt-1.webp",
  "personligskylt-2.webp",
  "personligskylt.webp",
  "strawberry-card-sorting.webp",
  "strawberry-check-in-1.webp",
  "strawberry-check-in.webp",
  "strawberry-flow.webp",
  "strawberry-nav-thumb.webp",
  "strawberry-prototype-poster.webp",
  "strawberry-prototype.mp4",
  "vend-menu-after-dark.webp",
  "vend-menu-after-light.webp",
  "vend-menu-before-dark.webp",
  "vend-menu-before-light.webp",
  "vend-menu-figma.webp",
  "vend-menu-thumb.webp",
  "vend-menu-variants-dark.webp",
  "vend-menu-variants-light.webp",
  "vend-research-practice-1.webp",
  "vend-research-practice.webp"
];

const CASE_MEDIA_SET = new Set(CASE_MEDIA_FILES);

const PUBLIC_ASSET_FILES = new Set([
  "isak-portrait.webp",
  "strawberry-logo.svg"
]);

export function isPublicAssetPath(pathname) {
  if (pathname === "/assets/.gitkeep") return true;
  if (pathname.indexOf("/assets/work/") === 0) {
    const name = pathname.slice("/assets/work/".length);
    return Boolean(name) && name.indexOf("/") === -1 && name.indexOf("..") === -1;
  }
  if (pathname.indexOf("/assets/") !== 0) return false;
  const name = pathname.slice("/assets/".length);
  return PUBLIC_ASSET_FILES.has(name);
}

export function caseMediaFileFromPath(pathname) {
  if (!pathname) return null;
  let name = null;
  if (pathname.indexOf("/case-media/") === 0) {
    name = pathname.slice("/case-media/".length);
  } else if (pathname.indexOf("/assets/") === 0) {
    name = pathname.slice("/assets/".length);
  }
  if (!name || name.indexOf("/") !== -1 || name.indexOf("..") !== -1) return null;
  return CASE_MEDIA_SET.has(name) ? name : null;
}

export function isProtectedMediaPath(pathname) {
  if (pathname === "/case-media" || pathname.indexOf("/case-media/") === 0) return true;
  if (pathname.indexOf("/assets/") !== 0) return false;
  if (isPublicAssetPath(pathname)) return false;
  return true;
}

export function privateMediaHeaders() {
  return {
    "Cache-Control": "private, no-store",
    "CDN-Cache-Control": "no-store",
    "Vercel-CDN-Cache-Control": "no-store"
  };
}
