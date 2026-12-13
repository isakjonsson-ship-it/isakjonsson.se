/* Full-screen landing. The page itself does not scroll.
   Work and About me open one overlay at a time.
   Directions 2, 3, 5 and 8 share the buttons and retune the Work morph. */
(function () {
  "use strict";

  var hero = document.getElementById("hero");
  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var workBtn = document.getElementById("work-btn");
  var aboutBtn = document.getElementById("about-btn");
  var work = document.getElementById("work");
  var about = document.getElementById("about");
  var switcher = document.getElementById("switcher");

  if (canvas && stage && typeof window.mountBayerManta === "function") {
    window.mountBayerManta(stage, canvas, hero);
  }

  if (document.fonts && document.fonts.load) {
    [
      "500 15px Archivo",
      "600 16px \"IBM Plex Sans\"",
      "400 16px Silkscreen",
      "400 48px \"Instrument Serif\"",
      "500 12px \"IBM Plex Mono\""
    ].forEach(function (spec) { document.fonts.load(spec); });
  }

  var shell = document.getElementById("work-shell");
  var flight = document.getElementById("crop-flight");
  var flightMarks = flight.querySelectorAll("span");
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var desktopQuery = window.matchMedia("(min-width: 800px)");
  var workPhase = "closed";
  var closeTimer = 0;
  var closeFallback = 0;
  var pendingAbout = false;

  function variant() {
    var v = document.body.dataset.variant;
    return v === "2" || v === "3" || v === "5" || v === "8" ? v : "8";
  }

  function durationFor(v) {
    if (v === "5") return 620;
    if (v === "2") return 400;
    if (v === "3") return 480;
    return 440;
  }

  function easeFor(v) {
    if (v === "2") return "cubic-bezier(0.2, 0, 0, 1)";
    if (v === "3") return "cubic-bezier(0.22, 1, 0.36, 1)";
    if (v === "5") return "cubic-bezier(0.16, 1, 0.3, 1)";
    return "cubic-bezier(0.2, 0, 0, 1)";
  }

  function setVariant(v, fromUser) {
    if (v !== "2" && v !== "3" && v !== "5" && v !== "8") v = "8";
    if (fromUser && (work.open || about.open)) {
      pendingAbout = false;
      if (about.open) about.close();
      if (work.open || workPhase === "opening") finishClose();
    }
    document.documentElement.dataset.variant = v;
    document.body.dataset.variant = v;
    var buttons = switcher.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute("aria-pressed", buttons[i].getAttribute("data-v") === v ? "true" : "false");
    }
    if (fromUser) {
      var url = new URL(location.href);
      url.searchParams.set("v", v);
      history.replaceState(null, "", url);
    }
  }

  setVariant(variant(), false);

  switcher.addEventListener("click", function (event) {
    var btn = event.target.closest("button");
    if (!btn) return;
    setVariant(btn.getAttribute("data-v"), true);
  });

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
      height: Math.round(rect.top + rect.height) - top
    };
  }

  function workCellRect() {
    var b = workBtn.getBoundingClientRect();
    if (variant() !== "2") return { top: b.top, left: b.left, width: b.width, height: b.height };
    var dock = document.getElementById("nav").getBoundingClientRect();
    if (desktopQuery.matches) {
      return { top: dock.top, left: dock.left, width: b.right - dock.left, height: dock.height };
    }
    return { top: dock.top, left: dock.left, width: dock.width, height: b.bottom - dock.top };
  }

  function targetRect() {
    var margin = 20;
    var safe = safeArea();
    return {
      top: margin + safe.top,
      left: margin + safe.left,
      width: window.innerWidth - margin * 2 - safe.left - safe.right,
      height: window.innerHeight - margin * 2 - safe.top - safe.bottom
    };
  }

  function paintShell(rect, animate) {
    var v = variant();
    var motion = animate && !reduced.matches && v !== "5";
    if (!motion) shell.style.transition = "none";
    else {
      var ms = durationFor(v);
      var ease = easeFor(v);
      shell.style.transition = [
        "top " + ms + "ms " + ease,
        "left " + ms + "ms " + ease,
        "width " + ms + "ms " + ease,
        "height " + ms + "ms " + ease,
        "background-color " + ms + "ms ease",
        "border-color " + ms + "ms ease"
      ].join(", ");
    }
    var box = roundRect(rect);
    shell.style.top = box.top + "px";
    shell.style.left = box.left + "px";
    shell.style.width = box.width + "px";
    shell.style.height = box.height + "px";
    shell.style.borderRadius = "0px";
  }

  function buttonMarkPoints() {
    var nodes = workBtn.querySelectorAll(".marks i");
    var pts = [];
    for (var i = 0; i < nodes.length; i++) {
      var r = nodes[i].getBoundingClientRect();
      pts.push({ left: r.left, top: r.top });
    }
    return pts;
  }

  function restingMarkPoints() {
    var r = workBtn.getBoundingClientRect();
    var arm = 8;
    return [
      { left: r.left, top: r.top },
      { left: r.right - arm, top: r.top },
      { left: r.left, top: r.bottom - arm },
      { left: r.right - arm, top: r.bottom - arm }
    ];
  }

  function overlayMarkPoints(rect) {
    var box = roundRect(rect);
    var arm = 8;
    var gap = 5;
    var right = box.left + box.width;
    var bottom = box.top + box.height;
    return [
      { left: box.left - gap - arm, top: box.top - gap - arm },
      { left: right + gap, top: box.top - gap - arm },
      { left: box.left - gap - arm, top: bottom + gap },
      { left: right + gap, top: bottom + gap }
    ];
  }

  function placeCrops(points, animate) {
    var ms = durationFor("5");
    var ease = easeFor("5");
    for (var i = 0; i < flightMarks.length; i++) {
      var el = flightMarks[i];
      el.style.transition = animate && !reduced.matches
        ? "left " + ms + "ms " + ease + ", top " + ms + "ms " + ease
        : "none";
      el.style.left = points[i].left + "px";
      el.style.top = points[i].top + "px";
    }
  }

  function focusClose(dialog) {
    var closeBtn = dialog.querySelector("[data-close]");
    if (closeBtn) closeBtn.focus();
  }

  function finishClose() {
    window.clearTimeout(closeTimer);
    window.clearTimeout(closeFallback);
    if (workPhase === "closed" && !work.open) {
      if (pendingAbout) {
        pendingAbout = false;
        openAbout();
      }
      return;
    }
    workPhase = "closed";
    shell.classList.remove("is-open");
    shell.style.transition = "none";
    flight.classList.remove("is-live");
    document.body.classList.remove("is-morphing");
    if (work.open) work.close();
    if (pendingAbout) {
      pendingAbout = false;
      openAbout();
    }
  }

  function armEnd(el, prop, ms) {
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== prop) return;
      el.removeEventListener("transitionend", onEnd);
      finishClose();
    };
    el.addEventListener("transitionend", onEnd);
    closeFallback = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      finishClose();
    }, ms);
  }

  function openWork() {
    if (workPhase === "opening" || workPhase === "open") return;
    window.clearTimeout(closeTimer);
    window.clearTimeout(closeFallback);
    pendingAbout = false;
    if (about.open) about.close();
    var v = variant();
    workPhase = "opening";
    workBtn.setAttribute("aria-expanded", "true");

    if (v === "5") {
      var start = buttonMarkPoints();
      placeCrops(start, false);
      flight.classList.add("is-live");
      document.body.classList.add("is-morphing");
      paintShell(targetRect(), false);
      shell.classList.remove("is-open");
      if (!work.open) work.showModal();
      var revealCrops = function () {
        if (workPhase === "closing" || workPhase === "closed") return;
        shell.style.transition = "";
        void shell.offsetWidth;
        shell.classList.add("is-open");
        placeCrops(overlayMarkPoints(targetRect()), !reduced.matches);
        workPhase = "open";
      };
      if (reduced.matches) revealCrops();
      else requestAnimationFrame(function () { requestAnimationFrame(revealCrops); });
      focusClose(work);
      return;
    }

    shell.classList.remove("is-open");
    paintShell(workCellRect(), false);
    if (!work.open) work.showModal();
    void shell.offsetWidth;
    var reveal = function () {
      if (workPhase === "closing" || workPhase === "closed") return;
      paintShell(targetRect(), true);
      shell.classList.add("is-open");
      workPhase = "open";
    };
    if (reduced.matches) reveal();
    else requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    focusClose(work);
  }

  function closeWork() {
    if (!work.open || workPhase === "closing") return;
    workPhase = "closing";
    workBtn.setAttribute("aria-expanded", "false");
    var v = variant();
    if (v === "5") {
      shell.style.transition = "";
      void shell.offsetWidth;
      shell.classList.remove("is-open");
      if (reduced.matches) {
        finishClose();
        return;
      }
      placeCrops(restingMarkPoints(), true);
      armEnd(flightMarks[0], "left", durationFor("5") + 120);
      return;
    }
    shell.classList.remove("is-open");
    var run = function () {
      if (workPhase !== "closing") return;
      paintShell(workCellRect(), true);
      if (reduced.matches) {
        finishClose();
        return;
      }
      armEnd(shell, "height", durationFor(v) + 120);
    };
    if (reduced.matches) run();
    else closeTimer = window.setTimeout(run, 140);
  }

  function openAbout() {
    if (about.open) return;
    if (work.open || workPhase === "opening" || workPhase === "closing") {
      pendingAbout = true;
      if (workPhase !== "closing") closeWork();
      return;
    }
    about.showModal();
    aboutBtn.setAttribute("aria-expanded", "true");
    focusClose(about);
  }

  aboutBtn.addEventListener("click", function () {
    if (about.open) about.close();
    else openAbout();
  });

  about.addEventListener("close", function () {
    aboutBtn.setAttribute("aria-expanded", "false");
    if (!work.open) aboutBtn.focus();
  });

  about.addEventListener("click", function (event) {
    if (event.target === about) about.close();
  });

  about.querySelector("[data-close]").addEventListener("click", function () {
    about.close();
  });

  work.addEventListener("close", function () {
    workBtn.setAttribute("aria-expanded", "false");
    workPhase = "closed";
    if (!about.open && !pendingAbout) workBtn.focus();
  });

  work.addEventListener("cancel", function (event) {
    event.preventDefault();
    closeWork();
  });

  work.addEventListener("click", function (event) {
    if (event.target === work) closeWork();
  });

  work.querySelector("[data-close]").addEventListener("click", function () {
    closeWork();
  });

  workBtn.addEventListener("click", function () {
    if (work.open) closeWork();
    else openWork();
  });

  window.addEventListener("resize", function () {
    if (workPhase !== "open") return;
    var rect = targetRect();
    if (variant() === "5") {
      paintShell(rect, false);
      shell.style.transition = "";
      placeCrops(overlayMarkPoints(rect), false);
      return;
    }
    paintShell(rect, false);
  });

  function blockPageScroll(event) {
    if (event.target.closest && event.target.closest(".panel, .work-cards")) return;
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
