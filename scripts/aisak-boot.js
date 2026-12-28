/* Decide Ask AI-me visibility before first paint when the unlock cookie
   is already present. Always re-check /api/case-access so a revoked
   share link cannot leave the button on screen. */
(function () {
  "use strict";

  function hasUnlockCookie() {
    return document.cookie.split(";").some(function (part) {
      return part.trim() === "ij_unlocked=1";
    });
  }

  function grant() {
    document.documentElement.classList.add("is-aisak");
  }

  function clearUnlockCookie() {
    var secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = "ij_unlocked=; Path=/; Max-Age=0; SameSite=Lax" + secure;
  }

  function revoke() {
    document.documentElement.classList.remove("is-aisak");
    clearUnlockCookie();
    window.dispatchEvent(new Event("aisak-access-lost"));
  }

  function fallbackLocal() {
    var host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") grant();
  }

  function verify() {
    fetch("/api/case-access", { credentials: "same-origin" })
      .then(function (response) {
        return response.json().then(function (data) {
          return { ok: response.ok, data: data };
        });
      })
      .then(function (result) {
        if (result.ok && result.data && result.data.access) {
          grant();
          return;
        }
        if (result.ok && result.data && result.data.access === false) {
          revoke();
          return;
        }
        if (!result.ok) fallbackLocal();
      })
      .catch(fallbackLocal);
  }

  if (hasUnlockCookie()) grant();
  verify();
})();
