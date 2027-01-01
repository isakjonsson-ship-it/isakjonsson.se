// PostHog for this static, no-bundler site.
// Production hosts load the official snippet asynchronously through /ingest.
// cookieless_mode "always" stores nothing in the browser; PostHog hashes
// IP + user agent + a daily salt on the server so a visitor stays one
// person across pages for that day. Local and preview hosts stay quiet
// unless ?posthog_debug=1 is set.
(function () {
  "use strict";

  var host = location.hostname;
  var debug = /(?:^|[?&])posthog_debug=1(?:&|$)/.test(location.search);
  var production = host === "isakjonsson.se" || host === "www.isakjonsson.se";
  var path = location.pathname || "/";
  var isAdmin = path === "/admin" || path.indexOf("/admin/") === 0;
  var shareLinkLabel = null;

  function applyInternalFlag() {
    var params = new URLSearchParams(location.search);
    try {
      if (params.get("ij_me") === "1") localStorage.setItem("ij_internal", "1");
      if (params.get("ij_me") === "0") localStorage.removeItem("ij_internal");
    } catch (err) {}
  }

  function isInternal() {
    try {
      return localStorage.getItem("ij_internal") === "1";
    } catch (err) {
      return false;
    }
  }

  applyInternalFlag();
  if (!production && !debug) return;

  // Official PostHog snippet. api_host is the same-origin proxy, so the
  // loader resolves array.js to /ingest/static/array.js.
  !function(t,e){var o,n,p,r;e.__SV||(window.posthog && window.posthog.__loaded)||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}p||((p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",p.onerror=function(){p=null},(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r));var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],Object.defineProperty(u,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e}}),Object.defineProperty(u.people,"toString",{configurable:!0,enumerable:!0,writable:!0,value:function(){return u.toString(1)+".people (stub)"}}),o="init capture register register_once register_for_session unregister unregister_for_session getFeatureFlag getFeatureFlagResult isFeatureEnabled reloadFeatureFlags updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures on onFeatureFlags onSessionId getSurveys getActiveMatchingSurveys renderSurvey canRenderSurvey getNextSurveyStep identify setPersonProperties group resetGroups setPersonPropertiesForFlags resetPersonPropertiesForFlags setGroupPropertiesForFlags resetGroupPropertiesForFlags reset get_distinct_id getGroups get_session_id get_session_replay_url alias set_config startSessionRecording stopSessionRecording sessionRecordingStarted captureException loadToolbar get_property getSessionProperty createPersonProfile opt_in_capturing opt_out_capturing has_opted_in_capturing has_opted_out_capturing clear_opt_in_out_capturing debug".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);

  function stripSharePath(value) {
    if (typeof value !== "string" || !value) return value;
    return value.replace(/\/s\/[^/?#]+/g, "/s");
  }

  function attachSuperProperties(props) {
    if (!props) props = {};
    // Cookieless mode keeps register() in page memory only. Stamp the
    // flags on every event so is_internal and share_link_label survive
    // full page loads even if super properties do not persist.
    if (isInternal()) props.is_internal = true;
    else delete props.is_internal;
    if (shareLinkLabel) props.share_link_label = shareLinkLabel;
    return props;
  }

  function scrubEvent(event) {
    if (!event) return event;
    var props = attachSuperProperties(event.properties || {});
    ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer", "$pathname"].forEach(function (key) {
      if (props[key]) props[key] = stripSharePath(props[key]);
    });
    if (event.$set) {
      Object.keys(event.$set).forEach(function (key) {
        if (typeof event.$set[key] === "string") event.$set[key] = stripSharePath(event.$set[key]);
      });
    }
    if (event.$set_once) {
      Object.keys(event.$set_once).forEach(function (key) {
        if (typeof event.$set_once[key] === "string") event.$set_once[key] = stripSharePath(event.$set_once[key]);
      });
    }
    event.properties = props;
    return event;
  }

  function capture(name, properties) {
    if (!window.posthog || typeof window.posthog.capture !== "function") return;
    window.posthog.capture(name, properties || {});
  }

  function bindCustomEvents() {
    if (path.indexOf("/work/") === 0) {
      capture("case_opened", { path: path });
    }

    var params = new URLSearchParams(location.search);
    if (params.get("share") === "1") {
      capture("share_link_visit", shareLinkLabel ? { share_link_label: shareLinkLabel } : {});
      params.delete("share");
      var next = location.pathname + (params.toString() ? "?" + params.toString() : "") + location.hash;
      if (window.history && history.replaceState) history.replaceState(null, "", next);
    }

    if (location.hash === "#work") capture("work_opened");
    if (location.hash === "#about") capture("about_opened");

    document.addEventListener("click", function (event) {
      var target = event.target;
      if (!target || !target.closest) return;

      var workBtn = target.closest("#work-btn");
      if (workBtn && workBtn.getAttribute("aria-expanded") !== "true") {
        capture("work_opened");
      }

      var aboutBtn = target.closest("#about-btn");
      if (aboutBtn && aboutBtn.getAttribute("aria-expanded") !== "true") {
        capture("about_opened");
      }

      var aisakTrigger = target.closest(".aisak-trigger");
      if (aisakTrigger && aisakTrigger.getAttribute("aria-expanded") !== "true") {
        capture("aisak_opened");
      }

      var starter = target.closest(".aisak-starter, .starter");
      if (starter && String(starter.getAttribute("data-prompt") || "").trim()) {
        capture("aisak_question_sent");
      }
    }, true);

    document.addEventListener("submit", function (event) {
      var form = event.target;
      if (!form || (form.id !== "aisak-composer" && form.id !== "composer")) return;
      var field = form.querySelector("textarea");
      if (field && String(field.value || "").trim()) capture("aisak_question_sent");
    }, true);

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" || event.shiftKey) return;
      var field = event.target;
      if (!field || (field.id !== "aisak-prompt" && field.id !== "prompt")) return;
      if (String(field.value || "").trim()) capture("aisak_question_sent");
    }, true);
  }

  function startPostHog() {
    var superProps = {};
    if (isInternal()) superProps.is_internal = true;
    if (shareLinkLabel) superProps.share_link_label = shareLinkLabel;

    window.posthog.init("phc_yU6PFPib4pgMdgX4HtocimR4zvRHe97ba3XrGHNoCFRZ", {
      api_host: "/ingest",
      ui_host: "https://eu.posthog.com",
      defaults: "2026-08-30",
      cookieless_mode: "always",
      persistence: "memory",
      cross_subdomain_cookie: false,
      person_profiles: "never",
      autocapture: !isAdmin,
      capture_pageview: false,
      capture_pageleave: true,
      disable_session_recording: isAdmin,
      disable_surveys: true,
      disable_surveys_automatic_display: true,
      disable_product_tours: true,
      disable_conversations: true,
      session_recording: {
        maskAllInputs: true,
        maskInputOptions: {
          password: true,
          email: true,
          text: true,
          textarea: true,
          tel: true,
          search: true,
          url: true,
          number: true,
          color: true,
          date: true,
          "datetime-local": true,
          month: true,
          time: true,
          week: true,
          range: true,
          select: true
        },
        recordHeaders: false,
        recordBody: false,
        maskCapturedNetworkRequestFn: function (request) {
          if (!request) return request;
          request.requestBody = undefined;
          request.responseBody = undefined;
          if (request.name) request.name = stripSharePath(request.name);
          return request;
        }
      },
      before_send: scrubEvent,
      loaded: function () {
        if (Object.keys(superProps).length) window.posthog.register(superProps);
        window.posthog.capture("$pageview");
        bindCustomEvents();
      }
    });
  }

  fetch("/api/case-access", { credentials: "same-origin" })
    .then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data };
      });
    })
    .then(function (result) {
      if (result.ok && result.data && typeof result.data.share_link_label === "string") {
        var label = result.data.share_link_label.trim();
        if (label) shareLinkLabel = label.slice(0, 120);
      }
    })
    .catch(function () {})
    .then(startPostHog);
})();
