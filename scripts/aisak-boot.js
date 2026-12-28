/* Decide Ask AI-me visibility before first paint when the unlock cookie
   is already present. Preview and local hosts without that cookie ask
   /api/case-access, so production visitors never see a flash. */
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

  if (hasUnlockCookie()) {
    grant();
    return;
  }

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
      if (!result.ok) fallbackLocal();
    })
    .catch(fallbackLocal);

  function fallbackLocal() {
    var host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") grant();
  }
})();
