(function () {
  "use strict";

  var loginPanel = document.getElementById("login-panel");
  var appPanel = document.getElementById("app-panel");
  var logoutBtn = document.getElementById("logout-btn");
  var loginForm = document.getElementById("login-form");
  var createForm = document.getElementById("create-form");
  var loginError = document.getElementById("login-error");
  var createError = document.getElementById("create-error");
  var listEl = document.getElementById("link-list");
  var createdBox = document.getElementById("created");
  var createdUrl = document.getElementById("created-url");
  var copyCreated = document.getElementById("copy-created");

  function showError(el, message) {
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || "";
  }

  function shareUrl(slug) {
    var origin = location.origin;
    if (origin.indexOf("localhost") === -1 && origin.indexOf("127.0.0.1") === -1) {
      if (location.hostname === "isakjonsson.se" || location.hostname === "www.isakjonsson.se") {
        origin = "https://isakjonsson.se";
      }
    }
    return origin + "/s/" + slug;
  }

  function statusOf(link) {
    if (link.revoked_at) return "Revoked";
    if (!(new Date(link.expires_at).getTime() > Date.now())) return "Expired";
    return "Active";
  }

  function formatTime(value) {
    if (!value) return "Never";
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Never";
    return date.toLocaleString();
  }

  function setAuthed(on) {
    loginPanel.hidden = on;
    appPanel.hidden = !on;
    logoutBtn.hidden = !on;
  }

  async function api(path, options) {
    var response = await fetch(path, Object.assign({ credentials: "same-origin" }, options || {}));
    var data = null;
    try { data = await response.json(); } catch (err) { data = null; }
    return { response: response, data: data };
  }

  function renderLinks(links) {
    listEl.innerHTML = "";
    if (!links.length) {
      var empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "No share links yet.";
      listEl.appendChild(empty);
      return;
    }
    links.forEach(function (link) {
      var status = statusOf(link);
      var card = document.createElement("article");
      card.className = "link-card";

      var top = document.createElement("div");
      top.className = "link-top";
      var title = document.createElement("h3");
      title.textContent = link.label || link.slug;
      var badge = document.createElement("span");
      badge.className = "badge is-" + status.toLowerCase();
      badge.textContent = status;
      top.appendChild(title);
      top.appendChild(badge);

      var meta = document.createElement("p");
      meta.className = "meta";
      meta.textContent =
        "/s/" + link.slug +
        " · " + link.click_count + (link.click_count === 1 ? " click" : " clicks") +
        " · Last clicked " + formatTime(link.last_clicked_at) +
        " · Expires " + formatTime(link.expires_at);

      var actions = document.createElement("div");
      actions.className = "link-actions";

      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.textContent = "Copy link";
      copyBtn.addEventListener("click", function () {
        navigator.clipboard.writeText(shareUrl(link.slug)).then(function () {
          copyBtn.textContent = "Copied";
          window.setTimeout(function () { copyBtn.textContent = "Copy link"; }, 1200);
        });
      });

      var logBtn = document.createElement("button");
      logBtn.type = "button";
      logBtn.className = "ghost";
      logBtn.textContent = "Click log";

      var revokeBtn = document.createElement("button");
      revokeBtn.type = "button";
      revokeBtn.className = "ghost";
      revokeBtn.textContent = "Revoke";
      revokeBtn.disabled = status !== "Active";
      revokeBtn.addEventListener("click", async function () {
        revokeBtn.disabled = true;
        var result = await api("/api/admin/links", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: link.id, revoke: true })
        });
        if (!result.response.ok) {
          revokeBtn.disabled = false;
          return;
        }
        loadLinks();
      });

      var log = document.createElement("ul");
      log.className = "click-log";
      log.hidden = true;
      (link.clicks || []).forEach(function (click) {
        var item = document.createElement("li");
        item.textContent = formatTime(click.clicked_at) + " · " + (click.path || "");
        log.appendChild(item);
      });
      if (!(link.clicks || []).length) {
        var none = document.createElement("li");
        none.textContent = "No clicks yet.";
        log.appendChild(none);
      }
      logBtn.addEventListener("click", function () {
        log.hidden = !log.hidden;
      });

      actions.appendChild(copyBtn);
      actions.appendChild(logBtn);
      if (status === "Active") actions.appendChild(revokeBtn);

      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(actions);
      card.appendChild(log);
      listEl.appendChild(card);
    });
  }

  async function loadLinks() {
    var result = await api("/api/admin/links");
    if (result.response.status === 401) {
      setAuthed(false);
      return false;
    }
    if (!result.response.ok) {
      listEl.innerHTML = "";
      var fail = document.createElement("p");
      fail.className = "empty";
      fail.textContent = (result.data && result.data.error) || "Could not load share links.";
      listEl.appendChild(fail);
      setAuthed(true);
      return true;
    }
    setAuthed(true);
    renderLinks((result.data && result.data.links) || []);
    return true;
  }

  loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    showError(loginError, "");
    var password = loginForm.password.value;
    var result = await api("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: password })
    });
    if (!result.response.ok) {
      showError(loginError, (result.data && result.data.error) || "Could not log in.");
      return;
    }
    loginForm.reset();
    loadLinks();
  });

  createForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    showError(createError, "");
    var payload = {
      label: createForm.label.value,
      slug: createForm.slug.value,
      expiresInDays: Number(createForm.expiresInDays.value)
    };
    var result = await api("/api/admin/links", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (result.response.status === 401) {
      setAuthed(false);
      return;
    }
    if (!result.response.ok) {
      showError(createError, (result.data && result.data.error) || "Could not create the link.");
      return;
    }
    var slug = result.data && result.data.link && result.data.link.slug;
    if (slug) {
      createdBox.hidden = false;
      createdUrl.textContent = shareUrl(slug);
    }
    createForm.label.value = "";
    createForm.slug.value = "";
    loadLinks();
  });

  copyCreated.addEventListener("click", function () {
    navigator.clipboard.writeText(createdUrl.textContent).then(function () {
      copyCreated.textContent = "Copied";
      window.setTimeout(function () { copyCreated.textContent = "Copy link"; }, 1200);
    });
  });

  logoutBtn.addEventListener("click", async function () {
    await api("/api/admin/logout", { method: "POST" });
    setAuthed(false);
  });

  loadLinks();
})();
