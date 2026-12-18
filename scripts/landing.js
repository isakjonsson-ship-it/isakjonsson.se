/* Full-screen landing. The page itself does not scroll.
   Work and About me share one modal and grow from their button. */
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
  var CLOSE_MS = 280;
  var pending = null;

  var modals = Array.prototype.map.call(
    document.querySelectorAll("dialog.overlay"),
    function (dialog) {
      return {
        dialog: dialog,
        button: document.querySelector('[aria-controls="' + dialog.id + '"]'),
        shell: dialog.querySelector(".modal"),
        phase: "closed",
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

  function buttonRect(button) {
    var r = button.getBoundingClientRect();
    var radius = getComputedStyle(button).borderTopLeftRadius || "14px";
    return { top: r.top, left: r.left, width: r.width, height: r.height, radius: radius };
  }

  function targetRect() {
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
    return {
      top: safe.top + Math.round((innerH - height) / 2),
      left: safe.left + Math.round((innerW - width) / 2),
      width: width,
      height: height,
      radius: "14px"
    };
  }

  function setMotion(el, mode) {
    el.classList.remove("is-spring", "is-ease");
    if (reduced.matches || mode === "none") {
      el.style.transition = "none";
      return;
    }
    el.style.transition = "";
    el.classList.add(mode === "spring" ? "is-spring" : "is-ease");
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
    modal.shell.classList.remove("is-open", "is-spring", "is-ease");
    modal.shell.style.transition = "none";
    if (modal.dialog.open) modal.dialog.close();
    var next = pending;
    pending = null;
    if (next) openModal(next);
  }

  function armEnd(modal) {
    var el = modal.shell;
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== "height") return;
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    };
    el.addEventListener("transitionend", onEnd);
    modal.fallback = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      finishClose(modal);
    }, CLOSE_MS + 120);
  }

  function openModal(modal) {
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
    modal.phase = "opening";
    modal.button.setAttribute("aria-expanded", "true");
    modal.shell.classList.remove("is-open");
    var body = modal.shell.querySelector(".modal-body");
    if (body) body.scrollTop = 0;
    setMotion(modal.shell, "none");
    place(modal.shell, buttonRect(modal.button));
    if (!modal.dialog.open) modal.dialog.showModal();
    void modal.shell.offsetWidth;
    var reveal = function () {
      if (modal.phase === "closing" || modal.phase === "closed") return;
      setMotion(modal.shell, "spring");
      void modal.shell.offsetWidth;
      place(modal.shell, targetRect());
      modal.shell.classList.add("is-open");
      modal.phase = "open";
    };
    if (reduced.matches) reveal();
    else requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    focusDialog(modal.dialog);
  }

  function closeModal(modal) {
    if (!modal.dialog.open || modal.phase === "closing") return;
    modal.phase = "closing";
    modal.button.setAttribute("aria-expanded", "false");
    modal.shell.classList.remove("is-open");
    setMotion(modal.shell, "ease");
    var run = function () {
      if (modal.phase !== "closing") return;
      place(modal.shell, buttonRect(modal.button));
      if (reduced.matches) {
        finishClose(modal);
        return;
      }
      armEnd(modal);
    };
    if (reduced.matches) run();
    else modal.timer = window.setTimeout(run, 90);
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
      modal.shell.classList.remove("is-open", "is-spring", "is-ease");
      if (!anyOpen() && !pending) modal.button.focus({ preventScroll: true });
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
      if (modal.phase === "open") {
        setMotion(modal.shell, "none");
        place(modal.shell, targetRect());
      }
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
})();
