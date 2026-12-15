/* Full-screen landing. The page itself does not scroll.
   Work and About me each grow from their paper block. */
(function () {
  "use strict";

  var hero = document.getElementById("hero");
  var stage = document.getElementById("stage");
  var canvas = document.getElementById("gl");
  var dock = document.getElementById("nav");
  var workBtn = document.getElementById("work-btn");
  var aboutBtn = document.getElementById("about-btn");
  var work = document.getElementById("work");
  var about = document.getElementById("about");
  var shell = document.getElementById("work-shell");
  var panel = document.getElementById("about-panel");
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
    document.fonts.load("600 16px \"IBM Plex Sans\"");
  }

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var workPhase = "closed";
  var closeTimer = 0;
  var closeFallback = 0;
  var pendingAbout = false;
  var aboutGen = 0;
  var aboutClosing = false;
  var CLOSE_MS = 280;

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

  function buttonRect(button) {
    var r = button.getBoundingClientRect();
    return { top: r.top, left: r.left, width: r.width, height: r.height };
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
    el.style.margin = "0";
    el.style.top = box.top + "px";
    el.style.left = box.left + "px";
    el.style.width = box.width + "px";
    el.style.height = box.height + "px";
  }

  function releasePanel() {
    panel.style.transition = "";
    panel.style.position = "";
    panel.style.top = "";
    panel.style.left = "";
    panel.style.width = "";
    panel.style.height = "";
    panel.style.right = "";
    panel.style.bottom = "";
    panel.style.maxHeight = "";
    panel.style.margin = "";
    panel.classList.remove("is-spring", "is-ease");
  }

  function focusDialog(dialog) {
    if (dialog && dialog.focus) dialog.focus({ preventScroll: true });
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
    shell.classList.remove("is-open", "is-spring", "is-ease");
    shell.style.transition = "none";
    if (work.open) work.close();
    if (pendingAbout) {
      pendingAbout = false;
      openAbout();
    }
  }

  function armEnd(el, ms, done) {
    var onEnd = function (event) {
      if (event.target !== el || event.propertyName !== "height") return;
      el.removeEventListener("transitionend", onEnd);
      done();
    };
    el.addEventListener("transitionend", onEnd);
    closeFallback = window.setTimeout(function () {
      el.removeEventListener("transitionend", onEnd);
      done();
    }, ms);
  }

  function openWork() {
    if (workPhase === "opening" || workPhase === "open") return;
    window.clearTimeout(closeTimer);
    window.clearTimeout(closeFallback);
    pendingAbout = false;
    if (about.open) about.close();
    workPhase = "opening";
    workBtn.setAttribute("aria-expanded", "true");
    shell.classList.remove("is-open");
    setMotion(shell, "none");
    place(shell, buttonRect(workBtn));
    if (!work.open) work.showModal();
    void shell.offsetWidth;
    var reveal = function () {
      if (workPhase === "closing" || workPhase === "closed") return;
      setMotion(shell, "spring");
      void shell.offsetWidth;
      place(shell, targetRect());
      shell.classList.add("is-open");
      workPhase = "open";
    };
    if (reduced.matches) reveal();
    else requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    focusDialog(work);
  }

  function closeWork() {
    if (!work.open || workPhase === "closing") return;
    workPhase = "closing";
    workBtn.setAttribute("aria-expanded", "false");
    shell.classList.remove("is-open");
    setMotion(shell, "ease");
    var run = function () {
      if (workPhase !== "closing") return;
      place(shell, buttonRect(workBtn));
      if (reduced.matches) {
        finishClose();
        return;
      }
      armEnd(shell, CLOSE_MS + 120, finishClose);
    };
    if (reduced.matches) run();
    else closeTimer = window.setTimeout(run, 90);
  }

  function openAbout() {
    if (about.open) return;
    if (work.open || workPhase === "opening" || workPhase === "closing") {
      pendingAbout = true;
      if (workPhase !== "closing") closeWork();
      return;
    }
    var gen = ++aboutGen;
    aboutClosing = false;
    about.showModal();
    aboutBtn.setAttribute("aria-expanded", "true");
    var target = roundRect(panel.getBoundingClientRect());
    panel.classList.remove("is-open");
    setMotion(panel, "none");
    place(panel, buttonRect(aboutBtn));
    void panel.offsetWidth;
    var reveal = function () {
      if (gen !== aboutGen || !about.open) return;
      setMotion(panel, "spring");
      void panel.offsetWidth;
      place(panel, target);
      panel.classList.add("is-open");
    };
    if (reduced.matches) reveal();
    else requestAnimationFrame(function () { requestAnimationFrame(reveal); });
    focusDialog(about);
  }

  function closeAbout() {
    if (!about.open || aboutClosing) return;
    aboutClosing = true;
    aboutGen++;
    var back = buttonRect(aboutBtn);
    panel.classList.remove("is-open");
    setMotion(panel, "ease");
    void panel.offsetWidth;
    place(panel, back);
    var aboutTimer = 0;
    var done = function () {
      if (!aboutClosing) return;
      aboutClosing = false;
      panel.removeEventListener("transitionend", onEnd);
      window.clearTimeout(aboutTimer);
      releasePanel();
      panel.classList.remove("is-open");
      if (about.open) about.close();
    };
    var onEnd = function (event) {
      if (event.target !== panel || event.propertyName !== "height") return;
      done();
    };
    if (reduced.matches) {
      done();
      return;
    }
    panel.addEventListener("transitionend", onEnd);
    aboutTimer = window.setTimeout(done, CLOSE_MS + 120);
  }

  aboutBtn.addEventListener("click", function () {
    if (about.open) closeAbout();
    else openAbout();
  });

  about.addEventListener("close", function () {
    aboutBtn.setAttribute("aria-expanded", "false");
    releasePanel();
    panel.classList.remove("is-open");
    if (!work.open) aboutBtn.focus({ preventScroll: true });
  });

  about.addEventListener("click", function (event) {
    if (event.target === about) closeAbout();
  });

  about.querySelector("[data-close]").addEventListener("click", function () {
    closeAbout();
  });

  about.addEventListener("cancel", function (event) {
    event.preventDefault();
    closeAbout();
  });

  work.addEventListener("close", function () {
    workBtn.setAttribute("aria-expanded", "false");
    workPhase = "closed";
    if (!about.open && !pendingAbout) workBtn.focus({ preventScroll: true });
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
    if (workPhase === "open") {
      setMotion(shell, "none");
      place(shell, targetRect());
    }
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
