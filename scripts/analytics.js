// Vercel Web Analytics for this static, no-bundler site.
// Production hosts load /_vercel/insights/script.js asynchronously.
// Local and preview hosts skip the request so a missing insights route
// never logs a console error.
(function () {
  "use strict";

  var host = location.hostname;
  if (host !== "isakjonsson.se" && host !== "www.isakjonsson.se") return;

  window.va = window.va || function () {
    (window.vaq = window.vaq || []).push(arguments);
  };

  if (document.querySelector('script[src="/_vercel/insights/script.js"]')) return;

  var script = document.createElement("script");
  script.src = "/_vercel/insights/script.js";
  script.async = true;
  script.addEventListener("error", function () {});
  (document.head || document.documentElement).appendChild(script);
})();
