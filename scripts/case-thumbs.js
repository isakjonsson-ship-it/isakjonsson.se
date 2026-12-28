/* Work overview cards start on pre-blurred placeholders. Original case
   media is swapped in only after /api/case-access confirms access. */
(function () {
  "use strict";

  var SELECTOR = "#work .case-thumb [data-case-src]";

  function mediaNodes() {
    return document.querySelectorAll(SELECTOR);
  }

  function unlock() {
    mediaNodes().forEach(function (el) {
      var src = el.getAttribute("data-case-src");
      if (!src) return;
      if (el.tagName === "VIDEO") {
        if (el.getAttribute("src") === src) return;
        el.setAttribute("src", src);
        if (typeof el.load === "function") el.load();
        return;
      }
      if (el.getAttribute("src") !== src) el.setAttribute("src", src);
    });
  }

  function lock() {
    mediaNodes().forEach(function (el) {
      var placeholder = el.getAttribute("data-placeholder-src");
      if (!placeholder) return;
      if (el.tagName === "VIDEO") {
        el.removeAttribute("src");
        el.setAttribute("poster", placeholder);
        if (typeof el.load === "function") el.load();
        return;
      }
      if (el.getAttribute("src") !== placeholder) el.setAttribute("src", placeholder);
    });
  }

  window.addEventListener("case-access-granted", unlock);
  window.addEventListener("case-access-lost", lock);
  window.addEventListener("aisak-access-lost", lock);

  if (document.documentElement.getAttribute("data-case-access") === "granted") {
    unlock();
  }
})();
