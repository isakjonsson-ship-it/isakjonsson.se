/* Full-screen landing. The page itself does not scroll.
   Work and About me share one modal shell. About keeps the shared size.
   On a wide screen, Work hugs the three cases. Only a short fade moves. */
(function () {
  "use strict";

  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var dock = document.getElementById("nav");
  var buttonsShown = false;

  function showButtons() {
    if (buttonsShown) return;
    buttonsShown = true;
    document.documentElement.classList.add("buttons-ready");
    if (dock) dock.inert = false;
  }

  window.addEventListener("bayer-manta-ready", showButtons);
  window.setTimeout(showButtons, 3000);

  var mounted = null;
  if (canvas && stage && typeof window.mountBayerManta === "function") {
    var look = {};
    var src = window.mantaLanding;
    Object.keys(src).forEach(function (k) {
      if (k === "paper" || k === "ink" || k === "frame") return;
      look[k] = src[k];
    });
    mounted = window.mountBayerManta(stage, canvas, stage, { params: look });
  }
  if (!mounted || mounted.ok === false) showButtons();

  if (document.fonts && document.fonts.load) {
    document.fonts.load("600 16px \"DM Sans\"");
  }

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var desktop = window.matchMedia("(min-width: 800px)");
  /* A little past --close-ms, in case transitionend never fires. */
  var CLOSE_FALLBACK_MS = 230;
  var pending = null;

  var modals = Array.prototype.map.call(
    document.querySelectorAll("dialog.overlay"),
    function (dialog) {
      return {
        dialog: dialog,
        button: document.querySelector('[aria-controls="' + dialog.id + '"]'),
        shell: dialog.querySelector(".modal"),
        phase: "closed",
        gen: 0,
        timer: 0,
        fallback: 0
      };
    }
  );

  function safeArea() {
    var probe = document.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)";
    document.body.appendChild(probe);
    var cs = getComputedStyle(probe);
    var box = {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    };
    probe.remove();
    return box;
  }

  function roundRect(rect) {
    var top = Math.round(rect.top);
    var left = Math.round(rect.left);
    return {
      top: top,
      left: left,
      width: Math.round(rect.left + rect.width) - left,
      height: Math.round(rect.top + rect.height) - top,
      radius: rect.radius || "0px"
    };
  }

  /* Lay the three cases out at `width` and return the shell height that
     holds the header plus that one row, plus a couple of pixels of slack. */
  function workHeight(shell, width) {
    var head = shell.querySelector(".modal-head");
    var cases = shell.querySelector(".cases");
    if (!head || !cases) return 0;
    var prevWidth = shell.style.width;
    var prevHeight = shell.style.height;
    shell.style.width = width + "px";
    shell.style.height = "2400px";
    var shellCss = getComputedStyle(shell);
    var headCss = getComputedStyle(head);
    var height = (parseFloat(shellCss.borderTopWidth) || 0)
      + (parseFloat(shellCss.borderBottomWidth) || 0)
      + (parseFloat(shellCss.paddingTop) || 0)
      + (parseFloat(shellCss.paddingBottom) || 0)
      + head.getBoundingClientRect().height
      + (parseFloat(headCss.marginBottom) || 0)
      + cases.getBoundingClientRect().height;
    shell.style.width = prevWidth;
    shell.style.height = prevHeight;
    return Math.ceil(height) + 2;
  }

  function targetRect(modal) {
    if (!desktop.matches) {
      return {
        top: 0,
        left: 0,
        width: window.innerWidth,
        height: window.innerHeight,
        radius: "0px"
      };
    }
    var safe = safeArea();
    var innerW = window.innerWidth - safe.left - safe.right;
    var innerH = window.innerHeight - safe.top - safe.bottom;
    var gutterX = Math.max(48, Math.round(innerW * 0.055));
    var gutterY = Math.max(40, Math.round(innerH * 0.06));
    var width = Math.min(1320, innerW - gutterX * 2);
    var height = Math.min(860, innerH - gutterY * 2);
    if (width < 640) width = Math.max(320, innerW - 48);
    if (height < 420) height = Math.max(280, innerH - 32);
    var rect = {
      top: safe.top + Math.round((innerH - height) / 2),
      left: safe.left + Math.round((innerW - width) / 2),
      width: width,
      height: height,
      radius: "14px"
    };
    if (!modal || !modal.shell || !modal.dialog || modal.dialog.id !== "work") return rect;
    /* Same width as About. Height drops to the one row of cases. */
    var workWidth = Math.round(width);
    var fitted = workHeight(modal.shell, workWidth);
    if (fitted < 240) return rect;
    var maxH = Math.max(280, innerH - gutterY * 2);
    var nextH = Math.min(fitted, maxH);
    rect.width = workWidth;
    rect.height = nextH;
    rect.left = safe.left + Math.round((innerW - workWidth) / 2);
    rect.top = safe.top + Math.round((innerH - nextH) / 2);
    return rect;
  }

  function place(el, rect) {
    var box = roundRect(rect);
    el.style.position = "fixed";
    el.style.right = "auto";
    el.style.bottom = "auto";
    el.style.maxHeight = "none";
    el.style.maxWidth = "none";
    el.style.margin = "0";
    el.style.top = box.top + "px";
    el.style.left = box.left + "px";
    el.style.width = box.width + "px";
    el.style.height = box.height + "px";
    el.style.borderRadius = box.radius;
  }

  function focusDialog(dialog) {
    if (dialog && dialog.focus) dialog.focus({ preventScroll: true });
  }

  function anyOpen() {
    return modals.some(function (modal) { return modal.dialog.open; });
  }

  function modalById(id) {
    for (var i = 0; i < modals.length; i++) {
      if (modals[i].dialog.id === id) return modals[i];
    }
    return null;
  }

  function modalFromHash() {
    var id = (location.hash || "").replace(/^#/, "");
    if (id !== "work" && id !== "about") return null;
    return modalById(id);
  }

  function writeHash(id) {
    if (id) {
      if (location.hash === "#" + id) return;
      history.replaceState(null, "", "#" + id);
      return;
    }
    if (location.hash !== "#work" && location.hash !== "#about") return;
    history.replaceState(null, "", location.pathname + location.search);
  }

  function busyOther(modal) {
    for (var i = 0; i < modals.length; i++) {
      var other = modals[i];
      if (other === modal) continue;
      if (other.phase === "opening" || other.phase === "open" || other.phase === "closing") return other;
    }
    return null;
  }

  function finishClose(modal) {
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    if (modal.phase === "closed" && !modal.dialog.open) {
      var early = pending;
      pending = null;
      if (early) openModal(early);
      return;
    }
    modal.phase = "closed";
    if (modal.dialog.open) modal.dialog.close();
    modal.dialog.classList.remove("is-open");
    var next = pending;
    pending = null;
    if (next) openModal(next);
    else writeHash("");
  }

  function armEnd(modal) {
    var el = modal.shell;
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== "opacity") return;
      if (parseFloat(getComputedStyle(el).opacity) > 0.2) return;
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    };
    el.addEventListener("transitionend", onEnd);
    modal.fallback = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    }, CLOSE_FALLBACK_MS);
  }

  function openModal(modal, instant) {
    if (!modal || !modal.shell || !modal.button) return;
    if (modal.phase === "opening" || modal.phase === "open") return;
    if (modal.phase === "closing") {
      pending = modal;
      return;
    }
    var other = busyOther(modal);
    if (other) {
      pending = modal;
      if (other.phase !== "closing") closeModal(other);
      return;
    }
    pending = null;
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    var gen = ++modal.gen;
    modal.phase = "opening";
    modal.button.setAttribute("aria-expanded", "true");
    modal.dialog.classList.remove("is-open");
    var body = modal.shell.querySelector(".modal-body");
    if (body) body.scrollTop = 0;
    /* Show before measuring. A closed dialog is display:none, so Work
       cannot read the case row until the top layer exists. */
    if (!modal.dialog.open) modal.dialog.showModal();
    place(modal.shell, targetRect(modal));
    focusDialog(modal.dialog);
    writeHash(modal.dialog.id);
    if (instant || reduced.matches) {
      modal.dialog.classList.add("is-open");
      modal.phase = "open";
      return;
    }
    /* One painted frame at the final size, then the fade. Two frames so
       WebKit rasters the header and cases with the shell before opacity moves. */
    void modal.shell.offsetWidth;
    var reveal = function () {
      if (gen !== modal.gen || modal.phase !== "opening") return;
      modal.dialog.classList.add("is-open");
      modal.phase = "open";
    };
    requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    modal.timer = window.setTimeout(reveal, 64);
    if (document.fonts && document.fonts.ready && modal.dialog.id === "work") {
      document.fonts.ready.then(function () {
        if (modal.phase !== "open" && modal.phase !== "opening") return;
        place(modal.shell, targetRect(modal));
      });
    }
  }

  function closeModal(modal) {
    if (!modal.dialog.open || modal.phase === "closing") return;
    var revealed = modal.dialog.classList.contains("is-open");
    modal.phase = "closing";
    modal.gen += 1;
    window.clearTimeout(modal.timer);
    window.clearTimeout(modal.fallback);
    modal.button.setAttribute("aria-expanded", "false");
    modal.dialog.classList.remove("is-open");
    if (reduced.matches || !revealed) {
      finishClose(modal);
      return;
    }
    armEnd(modal);
  }

  modals.forEach(function (modal) {
    if (!modal.button || !modal.shell) return;

    modal.button.addEventListener("click", function () {
      if (modal.dialog.open) closeModal(modal);
      else openModal(modal);
    });

    modal.dialog.addEventListener("close", function () {
      modal.button.setAttribute("aria-expanded", "false");
      modal.phase = "closed";
      modal.dialog.classList.remove("is-open");
      if (!anyOpen() && !pending) {
        writeHash("");
        modal.button.focus({ preventScroll: true });
      }
    });

    modal.dialog.addEventListener("cancel", function (event) {
      event.preventDefault();
      closeModal(modal);
    });

    modal.dialog.addEventListener("click", function (event) {
      if (event.target === modal.dialog) closeModal(modal);
    });

    var closeBtn = modal.dialog.querySelector("[data-close]");
    if (closeBtn) closeBtn.addEventListener("click", function () { closeModal(modal); });
  });

  window.addEventListener("resize", function () {
    modals.forEach(function (modal) {
      if (modal.phase === "open") place(modal.shell, targetRect(modal));
    });
  });

  function blockPageScroll(event) {
    if (event.target.closest && event.target.closest(".modal-body")) return;
    event.preventDefault();
  }

  window.addEventListener("wheel", blockPageScroll, { passive: false });
  window.addEventListener("touchmove", blockPageScroll, { passive: false });

  window.addEventListener("keydown", function (event) {
    if (event.target.closest && event.target.closest("dialog")) return;
    var key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "PageDown" || key === "PageUp" || key === " " || key === "Spacebar") {
      if (event.target.closest && event.target.closest("button, a")) return;
      event.preventDefault();
    }
  });

  var fromHash = modalFromHash();
  if (fromHash) openModal(fromHash, true);
  document.documentElement.removeAttribute("data-open-modal");

  window.addEventListener("hashchange", function () {
    var next = modalFromHash();
    if (next) {
      openModal(next);
      return;
    }
    modals.forEach(function (modal) {
      if (modal.dialog.open) closeModal(modal);
    });
  });
})();
